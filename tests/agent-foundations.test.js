const test=require('node:test');
const assert=require('node:assert/strict');
const lab=require('../agent-foundations.js');

test('editable schema probe separates proposal, validation, actual execution and feedback',()=>{
 let s=lab.startedProbe(lab.probe());
 assert.equal(s.messages.filter(m=>m.role==='tool').length,0);
 s=lab.probeNext(s);assert.equal(s.phase,'validated');assert.equal(s.receipt,null);
 s=lab.probeNext(s);assert.equal(s.phase,'executed');assert.equal(s.receipt.matches.length,2);
 assert.equal(s.messages.filter(m=>m.role==='tool').length,0);
 s=lab.probeNext(s);assert.equal(s.phase,'returned');
 assert.equal(s.messages.at(-1).tool_call_id,s.call.id);
});
test('bad type, unregistered tool and traversal are all rejected before execution',()=>{
 for(const [tool,arg,type,error] of [['search_docs','42','number','schema_error'],['not_registered','发布','string','unknown_tool'],['read_report','../private.txt','string','path_denied']]){
  let s=lab.probeNext(lab.startedProbe(lab.probe(tool,arg,type)));
  assert.equal(s.phase,'rejected');assert.equal(s.receipt.code,error);
  s=lab.probeNext(s);assert.equal(s.phase,'returned');assert.equal(s.messages.at(-1).content.code,error);
 }
});
test('changing query really changes fixture output, legal report read is virtual',()=>{
 let s=lab.probeNext(lab.probeNext(lab.startedProbe(lab.probe('search_docs','贡献'))));assert.equal(s.receipt.matches.length,1);
 s=lab.probeNext(lab.probeNext(lab.startedProbe(lab.probe('search_docs','不存在'))));assert.deepEqual(s.receipt.matches,[]);
 s=lab.probeNext(lab.probeNext(lab.startedProbe(lab.probe('read_report','release-note.md'))));assert.equal(s.receipt.path,'release-note.md');
});
function full(s,approve=true){
 for(let i=0;i<30&&!['done','blocked','budget'].includes(s.phase);i++)s=s.phase==='approval'?lab.harnessChoose(s,approve?'approve':'deny'):lab.harnessAdvance(s);
 return s;
}
test('milestones stop at real approval; refusal produces zero writes',()=>{
 let s=lab.harnessAdvance(lab.harnessStart());
 assert.equal(s.phase,'approval');assert.equal(s.writes,0);
 s=lab.harnessChoose(s,'deny');assert.equal(s.receipt.code,'approval_denied');
 assert.equal(full(s).writes,0);
});
test('ack loss protected and unprotected both really perform, checkpoint roundtrip does not duplicate',()=>{
 for(const protectedMode of [false,true]){
  let s=lab.harnessAdvance(lab.harnessStart('ack-lost',6,protectedMode));
  s=lab.harnessChoose(s,'approve');assert.equal(s.receipt.code,'ack_lost');assert.equal(s.writes,1);
  const restored=lab.harnessRestore(s);assert.deepEqual(restored,s);
  s=full(restored);assert.equal(s.phase,'done');assert.equal(s.writeAttempts,2);
  assert.equal(s.deliveries.length,protectedMode?1:2);
 }
});
test('budget and search failure affect actual runtime stop rather than promising success',()=>{
 let s=full(lab.harnessStart('ack-lost',2,true));assert.equal(s.phase,'budget');assert.equal(s.modelCalls,2);
 s=full(lab.harnessStart('persistent',6,true));assert.equal(s.phase,'blocked');assert.equal(s.searchAttempts,2);assert.equal(s.writes,0);
});
test('recap answers distinguish seven responsibilities',()=>{
 for(const item of lab.recap)assert.equal(lab.checkRecap(item.id,item.answer).correct,true);
 assert.equal(lab.checkRecap('lost-ack','memory').correct,false);
});
