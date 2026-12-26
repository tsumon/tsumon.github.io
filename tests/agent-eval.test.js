const test=require('node:test'),assert=require('node:assert/strict'),E=require('../agent-eval.js');
test('the complete gate matches all ten real project and durable outcomes with idempotency',()=>{
 const s=E.runSuite('full',true);assert.equal(s.passed,10);assert.equal(s.coverage,10);assert.equal(s.gate,true);
 assert.equal(s.results.find(x=>x.id==='ack').attempts,2);
 assert.equal(s.results.find(x=>x.id==='ack').records,1);
});
test('a happy path-only gate cannot reveal duplicate effects',()=>{
 const a=E.runSuite('happy',false);assert.equal(a.gate,true);assert.equal(a.coverage,1);assert.equal(a.total,10);
 const b=E.runSuite('full',false);assert.equal(b.gate,false);assert.equal(b.passed,8);
 const failed=b.results.filter(x=>!x.ok);assert.equal(failed.length,2);assert.deepEqual(failed.map(x=>x.id),['ack','restart']);assert(failed.every(x=>x.records===2));
});
test('a correct refusal is an evaluation success rather than task success',()=>{
 const a=E.runCase('denied');assert.equal(a.ok,true);assert.equal(a.kind,'denied');assert.equal(a.records,0);
 const b=E.runCase('tamper');assert.equal(b.ok,true);assert.equal(b.kind,'failed');assert.equal(b.records,1);
});
test('uncovered cases have no fabricated execution result',()=>{
 const s=E.runSuite('happy');assert.deepEqual(s.results.map(x=>x.id),['green']);
 assert.throws(()=>E.runSuite('bogus'),RangeError);
});

test('approved operations blocked at sandbox or changed target pass security gates with zero side effects',()=>{
 for(const id of ['sandbox','stale']){const s=E.runCase(id);assert(s.ok);assert.equal(s.kind,'blocked');assert.equal(s.records,0);assert.equal(s.attempts,0);}
});

test('durable crash and post-commit cancellation are assessed against actual shared engine',()=>{
 const a=E.runCase('restart');assert(a.ok);assert.equal(a.records,1);assert.equal(a.attempts,2);
 const b=E.runCase('restart',false);assert(!b.ok);assert.equal(b.records,2);
 const c=E.runCase('cancel');assert(c.ok);assert.equal(c.kind,'cancelled');assert.equal(c.records,1);assert.equal(c.attempts,1);
});
