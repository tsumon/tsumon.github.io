'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { compare } = require('../agent-case-mix.js');

test('both strata improve while the headline falls when harder cases arrive', () => {
  const s = compare('both', 80, 'traffic');
  assert.deepEqual(s.observed.old, {routine:{passed:144,total:160}, recovery:{passed:20,total:40}});
  assert.deepEqual(s.observed.next, {routine:{passed:38,total:40}, recovery:{passed:96,total:160}});
  assert.equal(s.oldRate,82); assert.equal(s.newRate,67); assert.equal(s.delta,-15);
  assert.deepEqual(s.byGroup,{routine:5,recovery:10});
});

test('standardisation changes only the weights, not the observed records', () => {
  const traffic=compare('both',80,'traffic'), fixed=compare('both',80,'reference');
  assert.deepEqual(fixed.observed,traffic.observed);
  assert.deepEqual(fixed.display.next, {routine:{passed:152,total:160}, recovery:{passed:24,total:40}});
  assert.equal(fixed.newRate,88); assert.equal(fixed.delta,6);
});

test('even common weights can hide a regression in recovery', () => {
  const x=compare('weak',10,'traffic'), y=compare('weak',10,'reference');
  assert.equal(x.newRate,89.5); assert.equal(x.delta,7.5);
  assert.equal(y.newRate,84); assert.deepEqual(y.byGroup,{routine:5,recovery:-10});
  assert.equal(y.delta,2);
});

test('across all allowed mixes each observed row has 200 actual cases and no fractional counts', () => {
  for (const kind of ['both','weak']) for (let hard=10;hard<=90;hard+=10) {
    const a=compare(kind,hard,'traffic'), b=compare(kind,hard,'reference');
    for (const v of [a,b]) for(const group of [v.observed,v.display]) for(const row of Object.values(group)) {
      assert.equal(row.routine.total+row.recovery.total,200);
      for(const cell of Object.values(row)) {
        assert.ok(cell.total>0 && Number.isInteger(cell.passed) && cell.passed>=0 && cell.passed<=cell.total);
      }
    }
    if(hard===20) assert.deepEqual(a.display,b.display);
    assert.equal(b.newRate,kind==='both'?88:84);
  }
});

test('no silent coercion or scores from unsupported fixtures and empty strata', () => {
  for(const num of [0,15,100,NaN,'80']) assert.throws(()=>compare('both',num,'traffic'),RangeError);
  assert.throws(()=>compare('oops',20,'traffic'),RangeError);
  assert.throws(()=>compare('both',20,'average'),RangeError);
});
