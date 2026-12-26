const test = require('node:test');
const assert = require('node:assert/strict');
const g = require('../agent-guide-engine.js');

function step(s, action = 'step') {
  const next = g.next(s, action);
  assert.deepEqual(g.restore(JSON.stringify(next)), next);
  return next;
}
function finish(s, approve=true) {
  for(let i=0;i<15&&s.beat!=='done';i++) s=step(s,
    ['approval','retryApproval'].includes(s.beat)?approve?'approve':'deny':'step');
  assert.equal(s.beat,'done');
  return s;
}
test('four learner-clicks expose request, execution without feedback, real feedback, actual grounded answer', () => {
  let s=g.make('loop');
  assert.equal(s.runtime.mission,'lookup');
  assert.equal(s.runtime.messages.length,1);
  s=step(s); assert.equal(s.beat,'request'); assert.equal(s.runtime.searchAttempts,0);
  s=step(s); assert.equal(s.beat,'tool'); assert.equal(s.runtime.receipt.matches.length,2);
  assert.equal(s.runtime.messages.filter(m=>m.role==='tool').length,0);
  s=step(s); assert.equal(s.beat,'returned'); assert.equal(s.runtime.messages.at(-1).role,'tool');
  s=step(s); assert.equal(s.beat,'done'); assert.equal(s.runtime.phase,'done');
  assert.match(s.runtime.answer,/\[D1\]/); assert.match(s.runtime.answer,/\[D2\]/);
  assert.equal(s.runtime.writes,0); assert.equal(s.runtime.modelCalls,2);
});

test('approval lesson runs true lookup before write, cannot skip approval, refuses with zero writes', () => {
  let s=step(g.make('approval'));
  assert.equal(s.beat,'approval');
  assert.equal(s.runtime.searchAttempts,1);
  assert.equal(s.runtime.writes,0);
  assert.deepEqual(g.next(s),s);
  s=step(s,'deny'); assert.equal(s.beat,'refused');
  s=step(s); assert.equal(s.runtime.phase,'blocked'); assert.equal(s.runtime.writes,0);
});

test('approved write does not claim success until actual readback', () => {
  let s=step(g.make('approval'));
  s=step(s,'approve'); assert.equal(s.beat,'written'); assert.equal(s.runtime.writes,1);
  assert.equal(s.runtime.messages.some(m=>m.role==='tool'&&m.name==='write_report'),false);
  s=step(s); assert.equal(s.beat,'returned'); assert.equal(s.runtime.messages.at(-1).name,'write_report');
  s=step(s); assert.equal(s.runtime.phase,'done');
  assert.ok(s.runtime.messages.some(m=>m.role==='tool'&&m.name==='read_report'&&m.content.ok));
});

test('guided retry genuinely duplicates without protection, deduplicates with protection', () => {
  let s=step(g.make('retry'));
  s=step(s,'approve'); assert.equal(s.beat,'lost'); assert.equal(s.runtime.receipt.code,'ack_lost');
  assert.equal(s.runtime.writes,1);
  s=step(s); assert.equal(s.beat,'retryApproval'); assert.deepEqual(g.next(s),s);
  s=step(s,'approve'); assert.equal(s.runtime.deliveries.length,2);
  s=step(s); assert.equal(s.runtime.phase,'done'); assert.equal(s.comparison.off,2);
  const safe=finish(g.make('retry',true,s.comparison));
  assert.equal(safe.runtime.writeAttempts,2); assert.equal(safe.runtime.deliveries.length,1);
  assert.deepEqual(safe.comparison,{off:2,on:1});
});

test('denying a retry preserves the prior delivery, never fabricates a new one', () => {
  let s=step(g.make('retry'));
  s=step(s,'approve');
  s=step(s);
  s=step(s,'deny');
  s=step(s);
  assert.equal(s.runtime.phase,'blocked');
  assert.equal(s.runtime.writes,1);
  assert.equal(s.comparison.off,undefined);
});
