const test = require('node:test');
const assert = require('node:assert/strict');
const J = require('../agent-journey-engine');
const lab = require('../agent-engine');

function next(s,action='step'){
  const output=J.next(s,action);
  assert.deepEqual(J.restore(JSON.stringify(output)),output);
  return output;
}
function finish(s,{deny=false,early=false}={}){
  let attempted=false;
  for(let i=0;i<60&&s.beat!=='done';i++){
    let action=s.beat==='chooseOrder'?'search_docs':s.beat==='approval'?(deny?'deny':'approve'):'step';
    const f=J.facts(s);
    if(early&&!attempted&&s.beat==='returned'&&f.missing&&f.returned===1){action='early';attempted=true;}
    s=next(s,action);
  }
  assert.equal(s.beat,'done');
  return s;
}

test('same normal task: all three modes actually read two sources, write once, verify identical reports',()=>{
 const output=J.strategies.map(strategy=>finish(J.start('normal','search_docs','ready',strategy)));
 assert.equal(new Set(output.map(s=>s.runtime.files[lab.report].text)).size,1);
 for(const s of output){
  const r=s.runtime;assert.equal(r.phase,'done');assert.equal(r.writes,1);
  assert.deepEqual(r.messages.filter(m=>m.role==='tool').map(m=>m.name),['search_docs','check_ci','write_report','read_report']);
  assert.deepEqual(r.files[lab.report].sources,['D1','D2','CI-17']);
  assert.match(r.files[lab.report].text,/128\/128/);
  assert.equal(r.requests[2].messages.filter(m=>m.role==='tool').length,2);
  assert.equal(s.comparison.normal[s.strategy].writes,1);
 }
 assert.equal(output[0].runtime.plan,null);
 assert.ok(output[0].runtime.strategyTrace.every(e=>e.kind==='observation_decision'));
 assert.equal(output[1].runtime.plan.version,1);
 assert.equal(output[1].runtime.strategyTrace[0].kind,'plan_created');
 assert.ok(output[2].runtime.strategyTrace.every(e=>e.kind==='workflow_edge'));
});

test('same red CI: actual log diagnostic and zero writes; ReAct observes, plan v2 replans, Workflow fixed red edge',()=>{
 for(const strategy of J.strategies){
  const s=finish(J.start('ci-failed','search_docs','ready',strategy));const r=s.runtime;
  assert.equal(r.phase,'blocked');assert.equal(r.writes,0);assert.equal(r.diagnosticAttempts,1);
  assert.deepEqual(r.messages.filter(m=>m.role==='tool').map(m=>m.name),['search_docs','check_ci','read_failed_log']);
  assert.equal(r.messages.find(m=>m.name==='check_ci'&&m.role==='tool').content.run.status,'failed');
  assert.match(r.answer,/rollbackId/);
  if(strategy==='plan'){
   assert.equal(r.plan.version,2);assert.deepEqual(r.plan.previous,['search_docs','check_ci','write_report','read_report']);
   assert.deepEqual(r.plan.steps,['search_docs','check_ci','read_failed_log','stop']);
   assert.ok(r.strategyTrace.some(e=>e.kind==='plan_revised'));
  } else if(strategy==='workflow'){
   assert.ok(r.strategyTrace.some(e=>e.kind==='workflow_edge'&&e.target==='read_failed_log'&&e.reason.includes('红灯')));
  } else assert.ok(r.strategyTrace.some(e=>e.kind==='observation_decision'&&e.target==='read_failed_log'));
 }
});

test('learner attempts premature write; Harness rejects before tool runs and later advances with both sources',()=>{
 for(const strategy of J.strategies){
  let s=J.start('normal','search_docs','ready',strategy);
  s=next(s);s=next(s,'search_docs');s=next(s);s=next(s);
  assert.equal(s.beat,'returned');assert.ok(J.facts(s).missing);
  s=next(s,'early');assert.equal(s.runtime.pending.name,'write_report');
  s=next(s);assert.equal(s.beat,'rejected');assert.equal(s.runtime.receipt.code,'evidence_required');
  assert.equal(s.runtime.writes,0);assert.equal(s.runtime.writeAttempts,0);
  const finished=finish(s);assert.equal(finished.runtime.writes,1);
  assert.ok(finished.runtime.strategyTrace.some(e=>e.kind==='learner_override'));
 }
});

test('write approval refusal stays zero in every mode',()=>{
 for(const strategy of J.strategies) {
  const s=finish(J.start('normal','search_docs','ready',strategy),{deny:true});
  assert.equal(s.runtime.phase,'blocked');assert.equal(s.runtime.writes,0);assert.equal(s.runtime.writeAttempts,0);
 }
});

test('lost ACK protected and unprotected actual duplicate action and unique call IDs in each strategy',()=>{
 for(const strategy of J.strategies)for(const protectedMode of [true,false]){
  const caseName=protectedMode?'ack-lost':'ack-lost-unsafe';
  const s=finish(J.start(caseName,'search_docs','ready',strategy));const r=s.runtime;
  assert.equal(r.phase,'done');assert.equal(r.writeAttempts,2);
  assert.equal(r.deliveries.length,protectedMode?1:2);
  const calls=r.messages.filter(m=>m.tool_call?.name==='write_report').map(m=>m.tool_call);
  assert.equal(calls.length,2);assert.notEqual(calls[0].id,calls[1].id);
  assert.equal(calls[0].args.action_id,calls[1].args.action_id);
  assert.equal(r.messages.filter(m=>m.role==='tool'&&m.name==='write_report')[1].content.deduplicated,protectedMode?true:undefined);
 }
});

test('CI-first ReAct really reacts to red result earlier, Workflow is fixed, Plan revisions use actual observations',()=>{
 let react=J.start('ci-failed','check_ci','ready','react');
 react=next(react);react=next(react,'check_ci');react=next(react);
 assert.equal(react.runtime.receipt.run.status,'failed');assert.equal(react.runtime.messages.filter(m=>m.role==='tool').length,0);
 react=next(react);react=next(react);assert.equal(react.runtime.pending.name,'read_failed_log');
 let workflow=J.start('ci-failed','check_ci','ready','workflow');
 workflow=next(workflow);workflow=next(workflow,'check_ci');assert.equal(workflow.runtime.pending.name,'search_docs');
 let plan=J.start('ci-failed','check_ci','ready','plan');
 plan=next(plan);plan=next(plan,'check_ci');plan=next(plan);
 assert.equal(plan.runtime.plan.version,1);
 plan=next(plan);assert.equal(plan.runtime.plan.version,2);assert.equal(plan.runtime.plan.steps[1],'search_docs');
 plan=next(plan);assert.equal(plan.runtime.pending.name,'search_docs');
});

test('checkpoint between tool execution and feedback preserves state and budget does not fake completion',()=>{
 let s=J.start();s=next(s);s=next(s,'search_docs');s=next(s);
 assert.equal(s.runtime.searchAttempts,1);const restored=J.restore(JSON.stringify(s));
 assert.equal(restored.runtime.messages.filter(m=>m.role==='tool').length,0);
 s=next(restored);assert.equal(s.runtime.searchAttempts,1);
 let r=lab.makeState('normal',1,true,'workflow',{strategy:'plan'});
 for(let i=0;i<10&&!lab.terminal(r.phase);i++)r=lab.next(r);
 assert.equal(r.phase,'budget');assert.equal(r.modelCalls,1);assert.equal(r.writes,0);
});

test('same case comparisons derive from completed executions rather than prefilled scores',()=>{
 let s=J.start();assert.deepEqual(s.comparison,{});
 s=finish(s);assert.equal(Object.keys(s.comparison.normal).length,1);
 s=finish(J.start('normal','search_docs','ready','plan',s.comparison));
 assert.deepEqual(Object.keys(s.comparison.normal).sort(),['plan','react']);
 s=finish(J.start('normal','search_docs','ready','workflow',s.comparison));
 assert.equal(Object.values(s.comparison.normal).every(x=>x.writes===1&&x.phase==='done'),true);
});
