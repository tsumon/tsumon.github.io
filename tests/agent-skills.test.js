const test=require('node:test');
const assert=require('node:assert/strict');
const s=require('../agent-skills.js');

test('description matching uses task keywords, ranking shifts across the three distinct missions', ()=>{
  assert.equal(s.matches(s.tasks[0])[0].id,'release');
  assert.equal(s.matches(s.tasks[1])[0].id,'incident');
  assert.equal(s.matches(s.tasks[2])[0].id,'docs');
  assert.equal(s.matches('随机字符 <script>')[0].score,0);
  assert.ok(s.matches('CI 清单')[0].hits.includes('ci'));
});
test('metadata is the only initial cost; selection does not activate instructions', ()=>{
  const base=s.make();
  const selected=s.choose(base,'release');
  const b=s.budget(base);
  assert.equal(b.total,b.metadata);
  assert.equal(b.instructions,0);
  assert.equal(b.resources,0);
  assert.equal(s.budget(selected).total,b.total);
  assert.equal(selected.loaded,false);
  assert.equal(base.selected,null);
});
test('instruction activation and on-demand resource loading reflect actual state and cost', ()=>{
  let state=s.choose(s.make(),'release');
  assert.equal(s.loadResource(state,'release-rules').resources.length,0);
  state=s.activate(state);
  const before=s.budget(state);
  assert.equal(before.instructions,118);
  assert.equal(before.resources,0);
  const loaded=s.loadResource(state,'release-rules');
  assert.equal(s.budget(loaded).total,before.total+82);
  assert.equal(s.budget(s.loadResource(loaded,'release-rules')).total,s.budget(loaded).total);
  assert.equal(s.loadResource(loaded,'docs-example').resources.length,1);
  assert.equal(s.budget(s.dropResource(loaded,'release-rules')).total,before.total);
  assert.ok(s.budget(loaded).total<s.budget(loaded).all);
});
test('switching skills drops prior instructions, loaded resources and write grant', ()=>{
  let state=s.loadResource(s.activate(s.choose(s.make(),'release')),'release-rules');
  state=s.permission(state,true);
  state=s.choose(state,'incident');
  assert.equal(state.loaded,false);
  assert.equal(state.allowWrite,false);
  assert.equal(state.resources.length,0);
  assert.equal(s.budget(state).total,s.budget(s.make()).metadata);
});
test('read allowed, write denied without explicit authorization even when skill suggests it', ()=>{
  let state=s.activate(s.choose(s.make(),'release'));
  assert.equal(s.requestTool(state,'read').receipt.code,'read_ok');
  state=s.requestTool(state,'write');
  assert.equal(state.receipt.code,'permission_denied');
  assert.equal(state.writes,0);
  state=s.requestTool(s.permission(state,true),'write');
  assert.equal(state.receipt.code,'write_ok');
  assert.equal(state.writes,1);
  state=s.requestTool(s.permission(state,false),'write');
  assert.equal(state.receipt.ok,false);
  assert.equal(state.writes,1);
});
test('skill guidance and runtime authorizations are distinct decisions', ()=>{
  const docs=s.activate(s.choose(s.make(),'docs'));
  assert.equal(s.catalog.find(x=>x.id==='docs').suggestsWrite,false);
  assert.equal(s.requestTool(docs,'write').receipt.code,'permission_denied');
  assert.equal(s.requestTool(s.permission(docs,true),'write').receipt.code,'write_ok');
  assert.equal(s.requestTool(s.permission(s.make(),true),'write').receipt.code,'not_loaded');
  assert.equal(s.requestTool(docs,'unknown').receipt.code,'unknown_tool');
});
test('new task resets resources, approvals and mock writes; engine remains immutable', ()=>{
  const initial=s.make('故障');
  const loaded=s.activate(s.choose(initial,'incident'));
  const written=s.requestTool(s.permission(loaded,true),'write');
  const next=s.make('文档');
  assert.equal(written.writes,1);
  assert.equal(next.writes,0);
  assert.equal(next.allowWrite,false);
  assert.equal(next.selected,null);
  assert.equal(initial.selected,null);
  assert.equal(loaded.allowWrite,false);
});
