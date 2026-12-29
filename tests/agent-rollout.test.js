'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {replay} = require('../agent-rollout.js');

test('only new runs follow the entry version: checkpoints keep their original data', () => {
  const s = replay({step: 1});
  assert.deepEqual(s.runs.map(r => [r.id, r.build, r.checkpoint]), [
    ['A', 'v1', {listId: 'A'}], ['B', 'v2', {list: {id: 'B'}}]
  ]);
  assert.equal(s.entry, 'v2');
  assert.equal(replay({step: 3}).entry, 'v1');
  assert.deepEqual(replay({step: 3}).runs[1].checkpoint, s.runs[1].checkpoint);
});

test('entry-following leaves both callbacks blocked even with both readers online', () => {
  const s = replay({step: 4, route: 'entry', retire: 'drain'});
  assert.deepEqual(s.runs.map(r => [r.attempts[0].worker,r.status]), [
    ['v2','incompatible'], ['v1','incompatible']
  ]);
  assert.deepEqual(s.writes, []);
  assert.deepEqual(s.online, ['v1','v2']);
});

test('pinning alone cannot wake a removed worker', () => {
  const s = replay({step: 4, route: 'pinned', retire: 'cut'});
  assert.deepEqual(s.runs.map(r => r.status), ['offline','offline']);
  assert.deepEqual(s.writes, []);
  assert.deepEqual(s.online, ['v1']);
});

test('retire only after the last owned checkpoint completes', () => {
  const settings = {route: 'pinned', retire: 'drain'};
  const run = step => replay({...settings, step});
  assert.deepEqual(run(1).online, ['v1','v2']);
  assert.deepEqual(run(2).online, ['v2']);
  assert.deepEqual(run(2).writes, ['A']);
  assert.deepEqual(run(3).online, ['v1','v2']);
  assert.deepEqual(run(4).online, ['v1']);
  assert.deepEqual(run(4).writes, ['A','B']);
});

test('recovery deliberately reloads the compatible readers; replay is idempotent', () => {
  for (const route of ['entry','pinned']) for (const retire of ['drain','cut']) {
    const blocked = replay({route, retire, step: 4});
    const end = replay({route, retire, step: 5});
    assert.deepEqual(end.writes, ['A','B']);
    assert.equal(end.duplicateReceipts, blocked.writes.length);
    assert.deepEqual(end.runs.map(r => r.status), ['saved','saved']);
    assert.deepEqual(end.online, ['v1']);
    for (const r of end.runs) assert.equal(r.attempts.at(-1).worker, r.build);
  }
});

test('scrubbing and changing strategies never carry state across experiments', () => {
  const a = replay({step: 0}); const end = replay({step: 5,route:'pinned'});
  assert.equal(a.runs.length, 1); assert.deepEqual(a.writes, []);
  end.runs[0].checkpoint.listId = 'unrelated';
  assert.equal(replay({step: 0}).runs[0].checkpoint.listId, 'A');
  for (const step of [-1,6,1.5,NaN]) assert.throws(() => replay({step}), RangeError);
  assert.throws(() => replay({route:'any'}), RangeError);
  assert.throws(() => replay({retire:'any'}), RangeError);
});