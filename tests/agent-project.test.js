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
