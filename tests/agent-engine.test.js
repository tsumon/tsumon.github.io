const test = require('node:test');
const assert = require('node:assert/strict');
const lab = require('../agent-engine.js');

function advance(s, phase, limit = 70) {
  for (let i = 0; i < limit && !phase(s); i++) {
    if (s.phase === 'approval') throw new Error('Unexpected approval boundary');
    const next = lab.next(s);
    assert.notDeepEqual(next, s, 'runtime stopped making progress');
    s = next;
  }
  assert.ok(phase(s), 'target was not reached');
  return s;
}

function finish(s, approve = true) {
  for (let i = 0; i < 70 && !lab.terminal(s.phase); i++) {
    s = lab.next(s, s.phase === 'approval' ? (approve ? 'approve' : 'deny') : 'step');
  }
  assert.ok(lab.terminal(s.phase));
  return s;
}

function toolMessages(s, tool) {
  return s.messages.filter(m => m.role === 'tool' && (!tool || m.name === tool));
}

test('normal execution proves request, write, readback and final answer', () => {
  const s = finish(lab.makeState());
  assert.equal(s.phase, 'done');
  assert.equal(s.modelCalls, 4);
  assert.equal(s.writes, 1);
  assert.equal(s.searchAttempts, 1);
  assert.deepEqual(s.files[lab.report].sources, ['D1', 'D2']);
  assert.match(s.files[lab.report].text, /单元测试和集成测试/);
  assert.match(s.files[lab.report].text, /回滚版本/);
  assert.equal(toolMessages(s, 'read_report')[0].content.text, s.files[lab.report].text);
  assert.deepEqual(
    s.messages.filter(m => m.tool_call).map(m => m.tool_call.id),
    toolMessages(s).map(m => m.tool_call_id),
  );
});

test('request, execution receipt, feedback and next frozen model input are distinct', () => {
  const initial = lab.makeState();
  let s = lab.next(initial);
  assert.equal(initial.messages.length, 1);
  assert.equal(s.phase, 'validate');
  assert.equal(s.requests[0].messages.length, 1);
  assert.equal(s.searchAttempts, 0);
  s = lab.next(s);
  assert.equal(s.phase, 'execute');
  s = lab.next(s);
  assert.equal(s.phase, 'feedback');
  assert.equal(s.receipt.ok, true);
  assert.equal(toolMessages(s).length, 0);
  s = lab.next(s);
  assert.equal(toolMessages(s).length, 1);
  s = lab.next(s);
  assert.equal(s.pending.name, 'write_report');
  assert.equal(s.requests[0].messages.length, 1);
  assert.equal(s.requests[1].messages.at(-1).role, 'tool');
  assert.equal(s.requests[1].messages.at(-1).tool_call_id, 'call-1');
});

test('wrong Schema rejected without executing; corrected call is a new model decision', () => {
  let s = lab.makeState('invalid');
  s = lab.next(lab.next(s));
  assert.equal(s.phase, 'feedback');
  assert.equal(s.receipt.code, 'schema_error');
  assert.equal(s.searchAttempts, 0);
  assert.equal(s.writes, 0);
  s = lab.next(lab.next(s));
  assert.equal(s.pending.args.query, '发布门禁');
  assert.equal(s.requests[1].messages.at(-1).content.code, 'schema_error');
  s = finish(s);
  assert.equal(s.phase, 'done');
  assert.equal(s.modelCalls, 5);
});

test('transient failure is returned as error and retried, not hidden', () => {
  const s = finish(lab.makeState('transient'));
  assert.equal(s.phase, 'done');
  assert.equal(s.searchAttempts, 2);
  assert.equal(s.modelCalls, 5);
  assert.equal(toolMessages(s, 'search_docs')[0].content.code, 'timeout');
  assert.equal(toolMessages(s, 'search_docs')[1].content.ok, true);
  assert.equal(s.requests[1].messages.at(-1).content.code, 'timeout');
});

test('persistent failure is bounded and cannot fake an output', () => {
  const s = finish(lab.makeState('persistent'));
  assert.equal(s.phase, 'blocked');
  assert.equal(s.searchAttempts, 2);
  assert.equal(s.modelCalls, 3);
  assert.deepEqual(s.files, {});
  assert.equal(s.writes, 0);
});

test('approval wait cannot be bypassed by step or refusal', () => {
  let s = advance(lab.makeState(), x => x.phase === 'approval');
  assert.equal(s.writes, 0);
  assert.deepEqual(lab.next(s), s);
  s = finish(s, false);
  assert.equal(s.phase, 'blocked');
  assert.equal(toolMessages(s, 'write_report')[0].content.code, 'approval_denied');
  assert.deepEqual(s.files, {});
  assert.equal(s.writes, 0);
});

test('budget enforced before more model calls; unverified file is not success', () => {
  const s = finish(lab.makeState('normal', 3));
  assert.equal(s.phase, 'budget');
  assert.equal(s.modelCalls, 3);
  assert.equal(s.writes, 1);
  assert.equal(toolMessages(s, 'read_report').length, 1);
  assert.match(s.answer, /停止/);
  assert.deepEqual(lab.next(s), s);
  const short = finish(lab.makeState('normal', 1));
  assert.equal(short.phase, 'budget');
  assert.equal(short.writes, 0);
});

test('checkpoint restores every stage including after write, before feedback', () => {
  let s = lab.makeState();
  for (let i = 0; i < 70 && !lab.terminal(s.phase); i++) {
    const restored = lab.restore(lab.snapshot(s));
    assert.deepEqual(restored, s);
    s = lab.next(restored, s.phase === 'approval' ? 'approve' : 'step');
    if (s.phase === 'feedback' && s.pending.name === 'write_report') {
      assert.equal(s.writes, 1);
      assert.equal(toolMessages(s, 'write_report').length, 0);
    }
  }
  assert.equal(s.phase, 'done');
  assert.equal(s.writes, 1);
  assert.deepEqual(lab.restore(lab.snapshot(s)), s);
});

test('invalid snapshots and unregistered/path-denied calls are not accepted', () => {
  assert.equal(lab.restore('not json'), null);
  assert.equal(lab.restore(JSON.stringify({ ...lab.makeState(), version: 0 })), null);
  assert.equal(lab.restore(JSON.stringify({ ...lab.makeState(), phase: 'feedback' })), null);
  assert.equal(lab.restore(JSON.stringify({ ...lab.makeState(), requests: [{ call: 1 }] })), null);
  assert.equal(lab.validate({ name: 'constructor', args: {} }).code, 'unknown_tool');
  assert.equal(lab.validate({ name: 'read_report', args: { path: '../real.txt' } }).code, 'path_denied');
});

test('readback mismatch cannot report success', () => {
  let s = advance(lab.makeState(), x => x.phase === 'approval');
  s = lab.next(s, 'approve');
  s = lab.next(s);
  // Simulate corruption of this virtual workspace after the write.
  s.files[lab.report].text = 'unexpected changes';
  s = finish(s);
  assert.equal(s.phase, 'blocked');
  assert.match(s.answer, /不一致/);
});

test('lost write acknowledgement retries the same action exactly once with a new tool-call ID', () => {
  let s = advance(lab.makeState('ack-lost'), x => x.phase === 'approval');
  s = lab.next(s, 'approve');
  s = lab.next(s);
  assert.equal(s.receipt.code, 'ack_lost');
  assert.equal(s.writes, 1);
  assert.equal(s.writeAttempts, 1);
  s = lab.restore(lab.snapshot(s));
  s = advance(s, x => x.phase === 'approval');
  const attempted = s.messages.filter(m => m.tool_call?.name === 'write_report').map(m => m.tool_call);
  assert.equal(attempted.length, 2);
  assert.notEqual(attempted[0].id, attempted[1].id);
  assert.equal(attempted[0].args.action_id, attempted[1].args.action_id);
  s = finish(s);
  assert.equal(s.phase, 'done');
  assert.equal(s.writeAttempts, 2);
  assert.equal(s.writes, 1);
  assert.equal(toolMessages(s, 'write_report')[1].content.deduplicated, true);
  assert.equal(toolMessages(s, 'read_report')[0].content.text, s.files[lab.report].text);
});

test('denying the first lost-ack scenario approval still writes nothing', () => {
  const s = finish(lab.makeState('ack-lost'), false);
  assert.equal(s.writes, 0);
  assert.equal(s.writeAttempts, 0);
  assert.deepEqual(s.files, {});
});

test('denying a retry after a committed but unacknowledged write does not claim success', () => {
  let s = advance(lab.makeState('ack-lost'), x => x.phase === 'approval');
  s = lab.next(lab.next(s, 'approve'));
  s = advance(s, x => x.phase === 'approval');
  s = finish(s, false);
  assert.equal(s.phase, 'blocked');
  assert.equal(s.writes, 1);
  assert.match(s.answer, /未验收/);
});

test('unprotected lost acknowledgement creates two actual delivery records', () => {
  let s = advance(lab.makeState('ack-lost', 6, false), x => x.phase === 'approval');
  s = lab.next(lab.next(s, 'approve'));
  assert.equal(s.receipt.code, 'ack_lost');
  assert.equal(s.deliveries.length, 1);
  s = lab.restore(lab.snapshot(s));
  s = finish(s);
  assert.equal(s.phase, 'done');
  assert.equal(s.writes, 2);
  assert.equal(s.writeAttempts, 2);
  assert.equal(s.deliveries.length, 2);
  assert.deepEqual(s.deliveries.map(d => d.id), ['delivery-1', 'delivery-2']);
  assert.equal(s.deliveries[0].action_id, s.deliveries[1].action_id);
  assert.equal(s.deliveries[0].text, s.deliveries[1].text);
  assert.equal(s.committedAction, null);
  assert.equal(toolMessages(s, 'write_report')[1].content.deduplicated, undefined);
  assert.deepEqual(lab.restore(lab.snapshot(s)), s);
});

test('protected vs unprotected write journal, first denial produces zero in both', () => {
  for (const idempotency of [true, false]) {
    const declined = finish(lab.makeState('ack-lost', 6, idempotency), false);
    assert.equal(declined.deliveries.length, 0);
    assert.equal(declined.writes, 0);
    const completed = finish(lab.makeState('ack-lost', 6, idempotency));
    assert.equal(completed.writeAttempts, 2);
    assert.equal(completed.deliveries.length, idempotency ? 1 : 2);
    assert.equal(completed.writes, completed.deliveries.length);
    assert.equal(completed.phase, 'done');
  }
});

test('legacy always-protected checkpoint migrates its delivery journal', () => {
  const s = finish(lab.makeState('ack-lost'));
  const legacy = JSON.parse(lab.snapshot(s));
  legacy.version = 2;
  delete legacy.idempotency;
  delete legacy.deliveries;
  const migrated = lab.restore(JSON.stringify(legacy));
  assert.equal(migrated.idempotency, true);
  assert.equal(migrated.phase, 'done');
  assert.equal(migrated.deliveries.length, 1);
  assert.equal(migrated.deliveries[0].text, s.files[lab.report].text);
});
