const {test}=require('node:test');
const assert=require('node:assert/strict');
const {create,transition:t,args}=require('../agent-mcp-catalog.js');
const run=(...ops)=>ops.reduce((s,a)=>Array.isArray(a)?t(s,...a):t(s,a),create());
const docs=s=>s.sessions.docs;
test('old cached schema can pass local checks but fail remote checks',()=>{
  const s=docs(run('upgrade','call'));
  assert.equal(s.requests,1);assert.equal(s.executions,0);
  assert.equal(s.result,'rejected');assert.equal(s.snapshot,1);assert.equal(s.plan,1);
});
test('notification invalidates only: no requests, no refreshed catalog, no execution',()=>{
  const s=docs(run('upgrade','notice','notice','call'));
  assert.equal(s.notices,2);assert.equal(s.stale,true);assert.equal(s.snapshot,1);
  assert.equal(s.lists,0);assert.equal(s.requests,0);assert.equal(s.executions,0);assert.equal(s.result,'notFresh');
});
test('failed refresh preserves previous snapshot and prevents unverified calls',()=>{
  const s=docs(run('upgrade','notice',['fail',true],'refresh','replan','call'));
  assert.equal(s.lists,1);assert.equal(s.live,2);assert.equal(s.snapshot,1);
  assert.equal(s.plan,1);assert.equal(s.stale,true);assert.equal(s.requests,0);assert.equal(s.executions,0);
});
test('refresh is not replan; replan uses new arguments; successful call is real simulated execution',()=>{
  const s=run('upgrade','notice','refresh','call');
  assert.equal(docs(s).snapshot,2);assert.equal(docs(s).plan,1);assert.equal(docs(s).result,'oldPlan');assert.equal(docs(s).requests,0);
  const planned=t(s,'replan');
  assert.deepEqual(args(docs(planned).plan),{query:'发布规则',limit:2});
  assert.equal(docs(planned).executions,0);
  const sent=docs(t(planned,'call'));
  assert.equal(sent.result,'success');assert.equal(sent.requests,1);assert.equal(sent.executions,1);
});
test('two same-name tools remain isolated, including refresh and notice state',()=>{
  const first=run('upgrade','notice','refresh',['select','repo'],'call');
  assert.deepEqual(first.sessions.repo,{live:1,snapshot:1,plan:1,stale:false,fail:false,notices:0,lists:0,requests:1,executions:1,result:'success'});
  assert.equal(first.sessions.docs.snapshot,2);assert.equal(first.sessions.docs.plan,1);assert.equal(first.sessions.docs.executions,0);
  const next=t(first,'upgrade');assert.equal(next.sessions.repo.live,2);assert.deepEqual(next.sessions.docs,first.sessions.docs);
});
test('late repeated notifications do not execute or invent a generation',()=>{
  let s=run('upgrade','refresh','replan','call','notice','notice');
  assert.equal(docs(s).stale,true);assert.equal(docs(s).executions,1);assert.equal(docs(s).snapshot,2);
  s=t(s,'call');assert.equal(docs(s).requests,1);
  s=t(s,'refresh');s=t(s,'call');assert.equal(docs(s).executions,2);
});
test('refresh can recover without a notification and reset is repeatable',()=>{
  let s=run('upgrade','call','refresh','replan','call');
  assert.equal(docs(s).requests,2);assert.equal(docs(s).executions,1);
  assert.deepEqual(t(s,'reset'),create());assert.equal(t(s,'select','bogus'),s);
});

test('simulated refresh failure is scoped to the selected connection',()=>{
  const s=run('upgrade','notice',['fail',true],'refresh',['select','repo'],'upgrade','notice','refresh');
  assert.equal(s.sessions.docs.fail,true);assert.equal(s.sessions.docs.snapshot,1);
  assert.equal(s.sessions.repo.fail,false);assert.equal(s.sessions.repo.snapshot,2);
  assert.equal(s.sessions.repo.stale,false);assert.equal(s.sessions.repo.result,'refreshed');
});
