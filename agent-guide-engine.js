/* Guided lessons drive the same deterministic Agent Harness used by the full workbench. */
(function (root) {
  'use strict';
  const runtime = typeof module !== 'undefined' && module.exports ? require('./agent-engine.js') : root.AgentHarnessLab;
  const clone = o => JSON.parse(JSON.stringify(o));
  const scenes = ['loop', 'approval', 'retry'];
  const beats = {
    loop: ['ready','request','tool','returned','done'],
    approval: ['ready','approval','written','returned','refused','done'],
    retry: ['ready','approval','lost','retryApproval','retryResult','refused','done'],
  };
  function advance(s, count) {
    for (let i = 0; i < count; i++) {
      if (s.phase === 'approval' || runtime.terminal(s.phase)) throw Error('Unexpected boundary');
      s = runtime.next(s);
    }
    return s;
  }
  function prime(s) {
    // Execute and return the actual read-only lookup, not a forged tool message.
    const started = advance(s, 4);
    if (started.phase !== 'model' || !started.messages.at(-1)?.content?.ok) throw Error('Missing real lookup');
    return started;
  }
  function make(scene = 'loop', protection = false, comparison = {}) {
    if (!scenes.includes(scene)) throw Error('Unknown lesson');
    let state = runtime.makeState(scene === 'retry' ? 'ack-lost' : 'normal', 6,
      scene === 'retry' ? protection : true, scene === 'loop' ? 'lookup' : 'delivery');
    if (scene !== 'loop') state = prime(state);
    return { scene, beat: 'ready', protection, comparison: clone(comparison), runtime: state };
  }
  function next(input, action = 'step') {
    const g = clone(input);
    let r = g.runtime;
    if (g.beat === 'done') return g;
    if (g.beat === 'approval' || g.beat === 'retryApproval') {
      if (!['approve','deny'].includes(action)) return g;
      r = runtime.next(r, action);
      if (action === 'deny') {
        g.beat = 'refused';
      } else {
        r = advance(r, 1);
        g.beat = g.scene === 'retry'
          ? g.beat === 'approval' ? 'lost' : 'retryResult'
          : 'written';
      }
    } else if (action === 'step') {
      if (g.scene === 'loop') {
        const count = g.beat === 'request' ? 2 : 1;
        r = advance(r, count);
        g.beat = ({ready:'request', request:'tool', tool:'returned', returned:'done'})[g.beat];
      } else if (g.beat === 'ready') {
        r = advance(r, 2);
        g.beat = 'approval';
      } else if (g.beat === 'written') {
        r = advance(r, 1);
        g.beat = 'returned';
      } else if (g.beat === 'lost') {
        r = advance(r, 3);
        g.beat = 'retryApproval';
      } else if (g.beat === 'refused') {
        r = advance(r, 2);
        g.beat = 'done';
      } else if (g.beat === 'returned' || g.beat === 'retryResult') {
        // Return any outstanding write result, then request/validate/read/return.
        // The final model call checks the actual readback before saying done.
        if (g.beat === 'retryResult') r = advance(r, 1);
        r = advance(r, 5);
        g.beat = 'done';
      }
    }
    g.runtime = r;
    if (g.scene === 'retry' && g.beat === 'done' && r.phase === 'done' && r.writeAttempts === 2) {
      g.comparison[g.protection ? 'on' : 'off'] = r.deliveries.length;
    }
    return g;
  }
  function restore(raw) {
    try {
      const g = JSON.parse(raw);
      if (!g || !scenes.includes(g.scene) || !beats[g.scene].includes(g.beat) ||
          typeof g.protection !== 'boolean' || !g.comparison || typeof g.comparison !== 'object') return null;
      const r = runtime.restore(JSON.stringify(g.runtime));
      if (!r || r.mission !== (g.scene === 'loop' ? 'lookup' : 'delivery') ||
          r.scenario !== (g.scene === 'retry' ? 'ack-lost' : 'normal') ||
          r.idempotency !== (g.scene === 'retry' ? g.protection : true)) return null;
      const expected = g.beat === 'done' ? ['done','blocked','budget'] : ({
        ready:['model'], request:['validate'], tool:['feedback'], returned:['model'],
        approval:['approval'], written:['feedback'], lost:['feedback'], retryApproval:['approval'],
        retryResult:['feedback'], refused:['feedback']
      })[g.beat];
      if (!expected.includes(r.phase)) return null;
      g.runtime = r;
      return g;
    } catch { return null; }
  }
  function progress(g) {
    const sequence = g.scene === 'loop' ? ['ready','request','tool','returned','done']
      : g.scene === 'approval' ? ['ready','approval','written','returned','done']
        : ['ready','approval','lost','retryApproval','retryResult','done'];
    const current = g.beat === 'refused' ? Math.max(1, g.scene === 'retry' && g.runtime.writes > 0 ? 3 : 1)
      : sequence.indexOf(g.beat);
    return {index:current, total:sequence.length};
  }
  const api = { make,next,restore,progress };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AgentGuideEngine = api;
})(globalThis);
