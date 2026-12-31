const test = require('node:test');
const assert = require('node:assert/strict');
const { replay } = require('../agent-memory-clock.js');

test('a future handoff can be announced before it takes effect', () => {
  const tuesday = replay(2, 2);
  assert.equal(tuesday.latest.team, '橙组');
  assert.equal(tuesday.applicable.team, '蓝组');
  assert.equal(tuesday.rows.find(x => x.id === 'notice').status, 'future');
  assert.equal(replay(5, 2).applicable.team, '橙组');
});

test('a late-arriving copy does not make old instructions current', () => {
  const friday = replay(5, 5);
  assert.equal(friday.latest.id, 'copy');
  assert.equal(friday.applicable.id, 'notice');
  assert.equal(friday.rows.find(x => x.id === 'copy').status, 'copy');
});

test('the same Friday, viewed before and after the Saturday correction', () => {
  assert.equal(replay(5, 5).applicable.team, '橙组');
  const corrected = replay(5, 6);
  assert.equal(corrected.applicable.team, '蓝组');
  assert.equal(corrected.rows.find(x => x.id === 'notice').status, 'superseded');
  assert.equal(corrected.rows.find(x => x.id === 'amend').status, 'future');
  assert.equal(replay(6, 6).applicable.id, 'amend');
  assert.equal(replay(5, 5).applicable.id, 'notice'); // no history rewrite
});

test('nothing learned yet is not a blue or orange assignment', () => {
  const empty = replay(5,0);
  assert.equal(empty.latest, null);
  assert.equal(empty.applicable, null);
  assert.equal(empty.rows.length, 0);
  assert.equal(replay(5,5).rows.some(x=>x.id==='amend'),false);
});

test('all 42 date combinations match the independent duty calendar', () => {
  const calendars = [
    '------', 'BBBBBB', 'BBBBOO', 'BBBBOO', 'BBBBOO', 'BBBBOO', 'BBBBBO'
  ];
  const latestPerDay = '-BOOBBO';
  const team = x => x === 'B' ? '蓝组' : x === 'O' ? '橙组' : null;
  for (let known=0; known<=6; known++) for (let target=1; target<=6; target++) {
    const state=replay(target,known);
    assert.equal(state.applicable?.team ?? null, team(calendars[known][target-1]));
    assert.equal(state.latest?.team ?? null, team(latestPerDay[known]));
    assert.ok(state.rows.every(e => e.seen<=known));
  }
});

test('invalid input is not silently interpreted as a real date', () => {
  for(const [a,b] of [[0,3],[7,1],[1,-1],[1,7],[1,1.5],[NaN,0],['5',5]]) {
    assert.throws(()=>replay(a,b), RangeError);
  }
});
