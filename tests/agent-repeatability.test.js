const test = require('node:test');
const assert = require('node:assert/strict');
const { preset, summarize } = require('../agent-repeatability.js');

test('same 12/16 headline hides persistent vs scattered failures', () => {
  const sticky = preset('sticky'), scattered = preset('scattered');
  for (const rows of [sticky, scattered]) {
    const one = summarize(rows, 1);
    assert.deepEqual([one.passed, one.runs, one.any, one.all, one.groups], [12, 16, 12, 12, 16]);
  }
  assert.deepEqual(summarize(sticky, 2), {passed:12, runs:16, any:18, all:18, groups:24});
  assert.deepEqual(summarize(scattered, 2), {passed:12, runs:16, any:24, all:12, groups:24});
  assert.equal(summarize(scattered, 4).any, 4);
  assert.equal(summarize(scattered, 4).all, 0);
});

test('all subsets stay within the same task; score does not depend on column order', () => {
  for (let bits=0; bits<16; bits++) {
    const row = [1,2,4,8].map(bit => Boolean(bits & bit));
    const c = row.filter(Boolean).length;
    const choose = (n,k) => k===0 ? 1 : n<k ? 0 : choose(n-1,k)+choose(n-1,k-1);
    for (let k=1; k<=4; k++) {
      const r = summarize([row], k);
      assert.equal(r.groups, choose(4,k));
      assert.equal(r.all, choose(c,k));
      assert.equal(r.any, choose(4,k)-choose(4-c,k));
      assert.deepEqual(r, summarize([[...row].reverse()], k));
    }
  }
});

test('changing one observation does not alter presets or count it twice', () => {
  const rows=preset('sticky');
  rows[3][0]=true;
  assert.deepEqual(summarize(rows,4), {passed:13, runs:16, any:4, all:3, groups:4});
  assert.equal(summarize(preset('sticky'),4).passed,12);
});

test('no silent scores for an invalid sampling request', () => {
  assert.throws(() => summarize([], 1));
  assert.throws(() => summarize([[true], [true,false]], 1));
  for (const k of [0, 5, 1.5]) assert.throws(() => summarize(preset('sticky'), k));
});
