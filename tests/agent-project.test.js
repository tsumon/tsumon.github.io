'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),p=require('../agent-project.js');
function untilDecision(config){
 let s=p.create(config);
 for(const [a,v] of [['skill','release-review'],['memory','m1'],['step'],['ci','good']])s=p.transition(s,a,v);
 assert.equal(s.phase,'decision');return s;
}
function complete(config,approval='yes',recover='retry'){
 let s=untilDecision(config);
 s=p.transition(s,'decision',s.ci==='red'?'diagnose':'continue');
 if(s.phase==='logs')return p.transition(s,'step');
 s=p.transition(s,'approve',approval);if(s.phase==='done')return s;
 s=p.transition(s,'step');if(s.phase==='recover')s=p.transition(s,'recover',recover);
 if(s.phase==='verify')s=p.transition(s,'step');return s;
}
test('wrong skills, tenant and version cannot advance',()=>{
 let s=p.create();s=p.transition(s,'skill','summarize');assert.equal(s.phase,'skill');s=p.transition(s,'skill','release-review');
 for(const id of ['m2','m3']){s=p.transition(s,'memory',id);assert.equal(s.phase,'memory');assert.equal(s.context.length,0);}
 s=p.transition(s,'memory','m1');assert.equal(s.context.length,1);assert.equal(s.phase,'discover');
});
test('MCP discovery and schema check precede actual CI call',()=>{
 let s=p.create();s=p.transition(s,'skill','release-review');s=p.transition(s,'memory','m1');
 s=p.transition(s,'step');assert.equal(s.catalog.length,4);
 s=p.transition(s,'ci','bad');assert.equal(s.phase,'ci');assert.ok(!s.messages.some(x=>x.method==='tools/call'));
 s=p.transition(s,'ci','good');assert.equal(s.ci,'green');assert.ok(s.messages.some(x=>x.method==='tools/call'));
});
test('red CI cannot continue to a write',()=>{
 let s=untilDecision({ci:'red'});s=p.transition(s,'decision','continue');assert.equal(s.phase,'decision');
 s=p.transition(s,'decision','diagnose');s=p.transition(s,'step');assert.equal(s.result.kind,'blocked');assert.equal(s.records.length,0);
 assert.ok(s.messages.some(x=>x.params?.name==='read_log'));
});
test('denied approval never saves',()=>{const s=complete({},'no');assert.equal(s.result.kind,'denied');assert.equal(s.attempts,0);assert.equal(s.records.length,0);});
test('normal approved green verifies one record',()=>{const s=complete({});assert.equal(s.result.kind,'passed');assert.equal(s.attempts,1);assert.equal(s.records.length,1);assert.equal(s.messages.at(-2).params.name,'verify_draft');});
test('lost acknowledgement preserves one record with idempotency',()=>{const s=complete({fault:'lost-ack',idempotency:true});assert.equal(s.result.kind,'passed');assert.equal(s.attempts,2);assert.equal(s.records.length,1);assert.equal(s.checkpoint.actionId,'release-report-v1');});
test('without idempotency duplicate records fail verification',()=>{const s=complete({fault:'lost-ack',idempotency:false});assert.equal(s.result.kind,'failed');assert.equal(s.attempts,2);assert.equal(s.records.length,2);});
test('tampered content fails even with one row',()=>{const s=complete({fault:'tampered'});assert.equal(s.result.kind,'failed');assert.equal(s.records.length,1);assert.match(s.result.text,/不一致/);});
test('abort unknown receipt never claims success; reset clears state',()=>{const s=complete({fault:'lost-ack'},'yes','abort');assert.equal(s.result.kind,'unknown');assert.equal(s.records.length,1);assert.equal(p.transition(s,'reset').records.length,0);});
test('never mutates previous state and out-of-phase approval is ignored',()=>{const s=p.create();assert.equal(p.transition(s,'approve','yes'),s);const next=p.transition(s,'skill','release-review');assert.equal(s.skill,null);assert.equal(next.skill,'release-review');});

test('budget blocks missing evidence before any tool calls',()=>{let s=p.create({budget:'low'});s=p.transition(s,'skill','release-review');s=p.transition(s,'memory','m1');assert.equal(s.result.kind,'blocked');assert.equal(s.records.length,0);assert.equal(s.messages.length,0);});

test('protocol responses match previously issued unique request IDs; lost ACK has no response',()=>{
 const s=complete({fault:'lost-ack'});
 const ids=new Set(), responses=new Set();
 for(const msg of s.messages){
   assert.equal(msg.jsonrpc,'2.0');
   if(msg.method==='notifications/initialized'){assert.equal(msg.id,undefined);continue;}
   if(msg.method){assert.ok(Number.isInteger(msg.id));assert.ok(!ids.has(msg.id));ids.add(msg.id);}
   else {assert.ok(ids.has(msg.id));assert.ok(!responses.has(msg.id));responses.add(msg.id);}
 }
 const saves=s.messages.filter(m=>m.params?.name==='save_draft');
 assert.equal(saves.length,2);assert.ok(!responses.has(saves[0].id));assert.ok(responses.has(saves[1].id));
 assert.deepEqual(saves[0].params.arguments,saves[1].params.arguments);
 assert.equal(p.create().draft,null);
});

test('actual selected authorized record is the same pack, rule receipt, frozen draft and readback source',()=>{
 const M=require('../agent-memory.js'),H=require('../agent-engine.js');
 let s=untilDecision({});
 assert.deepEqual(s.memoryState.groups.map(g=>g.id),['project-system','project-query','m1']);
 assert.deepEqual(s.context,s.memoryState.groups.filter(g=>g.source==='store'));
 assert.equal(s.memoryState.used,s.memoryState.groups.reduce((n,g)=>n+M.units(g.text),0));
 assert.ok(!s.memoryState.facts.includes('green'));
 assert.deepEqual(s.runtime.contextPack.groups,s.memoryState.groups);
 assert.equal(s.runtime.messages[0].content,s.memoryState.groups[1].text);
 assert(s.runtime.requests.every(r=>JSON.stringify(r.context)===JSON.stringify(s.memoryState.groups)));
 assert.deepEqual(H.workflowEvidence(s.runtime.messages).docs.map(d=>d.id),['m1']);
 s=p.transition(s,'decision','continue');
 assert.deepEqual(s.draftSources,['m1','CI-17']);
 assert(s.draft.includes(s.context[0].text));assert(!s.draft.includes('[D1]'));assert(!s.draft.includes('[D2]'));
 const draft=s.draft;
 s=p.transition(s,'approve','yes');s=p.transition(s,'step');s=p.transition(s,'step');
 assert.equal(s.result.kind,'passed');assert.equal(s.records[0].body,draft);assert.deepEqual(s.records[0].sources,s.draftSources);
 assert.deepEqual(H.workflowEvidence(s.runtime.messages).read.sources,s.draftSources);
});

test('changing authorized rule text changes real packing cost and approved draft, not a built-in fixture',()=>{
 const M=require('../agent-memory.js'),record={...p.memory[0],text:p.memory[0].text+' 灰度后再放量。'};
 const a=untilDecision({}),b=untilDecision({memoryRecords:[record]});
 assert.equal(b.memoryState.used-a.memoryState.used,M.units(record.text)-M.units(p.memory[0].text));
 const draft=p.transition(b,'decision','continue');
 assert(draft.draft.includes('灰度后再放量。'));
 assert.equal(draft.draftSources[0],record.id);
 assert(!p.transition(a,'decision','continue').draft.includes('灰度后再放量。'));
});

test('correct scope but incomplete or over-budget actual record blocks before MCP and CI',()=>{
 let s=p.create();s=p.transition(s,'skill','release-review');s=p.transition(s,'memory','m4');
 assert.equal(s.result.kind,'blocked');assert.match(s.result.text,/授权证据不足/);
 assert.deepEqual(s.memoryState.missing,['approval','rollback']);assert.equal(s.messages.length,0);
 const long={...p.memory[0],text:p.memory[0].text+'甲'.repeat(200)};
 s=p.create({memoryRecords:[long]});s=p.transition(s,'skill','release-review');s=p.transition(s,'memory','m1');
 assert.equal(s.result.kind,'blocked');assert.match(s.result.text,/预算不足/);
 assert.equal(s.context.length,0);assert.equal(s.memoryState.excluded[0].id,'m1');assert.equal(s.messages.length,0);
});

test('unauthorized records never enter packed groups, facts, rule receipts or visible rejected payload',()=>{
 let s=p.create();s=p.transition(s,'skill','release-review');
 for(const [id,reason] of [['m2','version_mismatch'],['m3','tenant_mismatch']]){
  const rejected=p.transition(s,'memory',id);
  assert.equal(rejected.phase,'memory');assert.equal(rejected.context.length,0);
  assert.deepEqual(rejected.memoryState.rejected,[{id,reason}]);
  assert(!JSON.stringify(rejected.memoryState).includes(p.memory.find(x=>x.id===id).text));
  assert.equal(rejected.messages.length,0);
 }
});

test('ACK loss restores the original authorized pack and mismatched context cannot authorize another write',()=>{
 let s=untilDecision({fault:'lost-ack'});s=p.transition(s,'decision','continue');
 s=p.transition(s,'approve','yes');s=p.transition(s,'step');
 assert.equal(s.phase,'recover');const oldPack=JSON.parse(s.checkpoint.snapshot).contextPack;
 assert.deepEqual(oldPack.groups,s.memoryState.groups);
 const good=p.transition(s,'recover','retry');assert.deepEqual(good.runtime.contextPack,oldPack);
 assert.equal(good.records.length,1);assert.deepEqual(good.records[0].sources,['m1','CI-17']);
 const changed=JSON.parse(JSON.stringify(s));changed.memoryState.groups.find(g=>g.id==='m1').text='不同的已审批文本';
 const blocked=p.transition(changed,'recover','retry');
 assert.equal(blocked.result.kind,'blocked');assert.equal(blocked.records.length,1);assert.equal(blocked.attempts,1);
});

test('readback cannot pass when only the provenance changes even if the text matches',()=>{
 let s=untilDecision({});s=p.transition(s,'decision','continue');s=p.transition(s,'approve','yes');
 s=p.transition(s,'step');assert.equal(s.phase,'verify');
 s.runtime.files['release-note.md'].sources=['D1','CI-17'];
 s=p.transition(s,'step');assert.equal(s.result.kind,'failed');assert.match(s.result.text,/来源/);
});


test('sandbox denial blocks a genuinely approved write before any tool request or side effect',()=>{
 const s=complete({fault:'sandbox-readonly'});assert.equal(s.result.kind,'blocked');assert.match(s.result.text,/运行时权限拒绝/);
 assert(s.approval&&s.approved);assert.equal(s.records.length,0);assert.equal(s.attempts,0);
 assert(!s.messages.some(m=>m.params?.name==='save_draft'));
});
test('version mutation after approval is rejected by the shared exact action contract',()=>{
 const s=complete({fault:'approval-stale'});assert.equal(s.result.kind,'blocked');assert.match(s.result.text,/审批绑定.*改变/);
 assert.equal(s.approval.target.version,'v1');assert.equal(s.target.version,'v2');assert.equal(s.records.length,0);assert.equal(s.attempts,0);
 assert(!s.messages.some(m=>m.params?.name==='save_draft'));
});
test('restoring a different approval cannot retry an existing business action',()=>{
 let s=untilDecision({fault:'lost-ack'});s=p.transition(s,'decision','continue');s=p.transition(s,'approve','yes');s=p.transition(s,'step');
 assert.equal(s.phase,'recover');assert.deepEqual(s.checkpoint.authorization,s.approval);
 const altered=JSON.parse(JSON.stringify(s));altered.checkpoint.authorization.target.branch='release';
 const blocked=p.transition(altered,'recover','retry');assert.equal(blocked.result.kind,'blocked');assert.equal(blocked.attempts,1);assert.equal(blocked.records.length,1);
});
