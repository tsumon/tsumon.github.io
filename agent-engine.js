/* A deterministic teaching runtime. No real model, shell, file or network I/O. */
(function (root) {
  'use strict';

  const VERSION = 3;
  const WRITE_ACTION = 'release-report-v1';
  const REPORT = 'release-note.md';
  const GOAL = '查找发布门禁，写成发布清单，并读回复核。';
  const DOCS = [
    { id: 'D1', title: '上线规则', text: '发布门禁：单元测试和集成测试全部通过后才可以发布。' },
    { id: 'D2', title: '上线规则补充', text: '发布门禁：准备回滚版本，人工确认后才可执行变更。' },
    { id: 'D3', title: '贡献指南', text: '先从小任务开始，保持每次代码改动聚焦。' },
  ];
  const SCENARIOS = ['normal', 'invalid', 'transient', 'persistent', 'ack-lost'];
  const STAGES = ['model', 'validate', 'approval', 'execute', 'feedback', 'done', 'blocked', 'budget'];
  const TERMINAL = ['done', 'blocked', 'budget'];
  const TOOLS = {
    search_docs: { query: 'string' },
    write_report: { path: 'string', text: 'string', sources: 'string[]', action_id: 'string' },
    read_report: { path: 'string' },
  };

  const copy = value => JSON.parse(JSON.stringify(value));
  const error = (code, message, retryable = false) => ({ ok: false, code, message, retryable });

  function makeState(scenario = 'normal', budget = 6, idempotency = true) {
    if (!SCENARIOS.includes(scenario) || !Number.isInteger(budget) || budget < 1 || budget > 10 || typeof idempotency !== 'boolean') {
      throw new Error('Invalid scenario or model-call budget');
    }
    return {
      version: VERSION, scenario, budget, idempotency, phase: 'model', modelCalls: 0,
      pending: null, receipt: null, authorized: false, searchAttempts: 0,
      writes: 0, writeAttempts: 0, committedAction: null, files: {}, deliveries: [], messages: [{ role: 'user', content: GOAL }],
      requests: [], events: [], answer: null,
    };
  }

  function emit(s, stage, title, payload) {
    s.events.push({ seq: s.events.length + 1, stage, title, payload: copy(payload) });
  }

  function validate(call) {
    const schema = Object.hasOwn(TOOLS, call.name) ? TOOLS[call.name] : null;
    if (!schema) return error('unknown_tool', '工具未注册');
    const args = call.args;
    if (!args || typeof args !== 'object' || Array.isArray(args)
        || Object.keys(args).length !== Object.keys(schema).length) {
      return error('schema_error', '参数名称或数量与 Schema 不一致');
    }
    for (const [key, type] of Object.entries(schema)) {
      const value = args[key];
      const ok = type === 'string[]'
        ? Array.isArray(value) && value.length > 0 && value.every(x => typeof x === 'string')
        : typeof value === type && value.trim().length > 0;
      if (!ok) return error('schema_error', key + ' 必须是 ' + type);
    }
    if (call.name !== 'search_docs' && args.path !== REPORT) {
      return error('path_denied', '只能操作实验工作区的 release-note.md');
    }
    if (call.name === 'write_report' && args.action_id !== WRITE_ACTION) {
      return error('action_id_denied', '请选择本实验固定的写入操作 ID');
    }
    return { ok: true };
  }

  function resultsFor(messages, name) {
    return messages.filter(m => m.role === 'tool' && m.name === name);
  }

  function formatReport(matches) {
    return ['# 发布清单', ...matches.map(doc => '- ' + doc.text + ' [' + doc.id + ']')].join('\n');
  }

  // This is the simulated model. Decisions depend on the messages it received,
  // not the runtime's private receipt or file state. This makes a missing
  // tool-result message observably change the next decision.
  function decide(request, scenario) {
    const messages = request.messages;
    const search = resultsFor(messages, 'search_docs');
    const latestSearch = search.at(-1)?.content;
    const searchOK = search.find(m => m.content.ok)?.content;
    if (!searchOK) {
      if (latestSearch && latestSearch.code !== 'schema_error'
          && (!latestSearch.retryable || search.filter(m => m.content.retryable).length >= 2)) {
        return { stop: 'blocked', text: '检索失败，未获得资料，停止，不编造发布清单。' };
      }
      const invalid = scenario === 'invalid' && search.length === 0;
      return { name: 'search_docs', args: { query: invalid ? 42 : '发布门禁' } };
    }
    if (!searchOK.matches.length) {
      return { stop: 'blocked', text: '未找到发布门禁，停止，不凭空生成清单。' };
    }
    const expected = formatReport(searchOK.matches);
    const writeResults = resultsFor(messages, 'write_report');
    const written = writeResults.at(-1)?.content;
    if (!written || (written.code === 'ack_lost'
        && writeResults.filter(m => m.content.code === 'ack_lost').length < 2)) {
      return { name: 'write_report', args: {
        path: REPORT, text: expected, sources: searchOK.matches.map(doc => doc.id),
        action_id: WRITE_ACTION,
      } };
    }
    if (!written.ok) {
      return { stop: 'blocked', text: '未取得有效的写入批准或成功回执，文件未验收，不声称任务成功。' };
    }
    const read = resultsFor(messages, 'read_report').at(-1)?.content;
    if (!read) return { name: 'read_report', args: { path: REPORT } };
    const verified = read.ok && read.text === expected;
    return verified
      ? { stop: 'done', text: '已写入并读回核对发布清单；' + REPORT + ' 含 ' + searchOK.matches.length + ' 条有来源的门禁要求。' }
      : { stop: 'blocked', text: '读回结果与预期不一致，文件未验收。' };
  }

  function perform(s, call) {
    const validation = validate(call);
    if (!validation.ok) return validation;
    if (call.name === 'search_docs') {
      s.searchAttempts++;
      if (s.scenario === 'persistent' || (s.scenario === 'transient' && s.searchAttempts === 1)) {
        return error('timeout', '模拟检索超时；工具没有返回任何资料', true);
      }
      const query = call.args.query.trim().toLocaleLowerCase();
      const matches = DOCS.filter(doc =>
        (doc.title + ' ' + doc.text).toLocaleLowerCase().includes(query));
      return { ok: true, matches };
    }
    if (call.name === 'write_report') {
      if (!s.authorized) return error('approval_required', '没有本次写入批准');
      s.writeAttempts++;
      // Tool-call IDs pair individual request/response messages. The stable
      // semantic action ID is a separate idempotency key across retries.
      if (s.idempotency && s.committedAction) {
        if (JSON.stringify(s.committedAction.args) !== JSON.stringify(call.args)) {
          return error('idempotency_conflict', '同一操作 ID 的参数发生变化');
        }
        return { ...copy(s.committedAction.receipt), deduplicated: true };
      }
      s.files[call.args.path] = { text: call.args.text, sources: copy(call.args.sources) };
      s.writes++;
      // Writing the same path updates the virtual file, but each actual
      // execution also appends a release delivery record. This observable
      // side effect is what unprotected retries can duplicate.
      const delivery = { id: 'delivery-' + s.writes, action_id: call.args.action_id,
        path: call.args.path, text: call.args.text, sources: copy(call.args.sources) };
      s.deliveries.push(delivery);
      const receipt = { ok: true, path: call.args.path, written: true,
        action_id: call.args.action_id, delivery_id: delivery.id, sources: copy(call.args.sources) };
      // The mock store atomically records content and the success receipt.
      if (s.idempotency) s.committedAction = { args: copy(call.args), receipt: copy(receipt) };
      if (s.scenario === 'ack-lost' && s.writeAttempts === 1) {
        return { ...error('ack_lost', '回执传输中断；写入结果未知，请携带同一操作 ID 查询或重试', true),
          action_id: call.args.action_id };
      }
      return receipt;
    }
    const file = s.files[call.args.path];
    return file ? { ok: true, path: call.args.path, ...copy(file) }
      : error('not_found', '实验工作区没有该文件');
  }

  function next(input, action = 'step') {
    const s = copy(input);
    if (TERMINAL.includes(s.phase)) return s;
    if (s.phase === 'approval') {
      if (action !== 'approve' && action !== 'deny') return s;
      s.authorized = action === 'approve';
      if (s.authorized) {
        emit(s, 'approval', '用户批准本次写入', s.pending);
        s.phase = 'execute';
      } else {
        s.receipt = error('approval_denied', '用户拒绝写入');
        emit(s, 'approval', '用户拒绝；未执行工具', s.receipt);
        s.phase = 'feedback';
      }
      return s;
    }
    if (action !== 'step') return s;

    switch (s.phase) {
      case 'model': {
        if (s.modelCalls >= s.budget) {
          s.phase = 'budget';
          s.answer = '模型调用预算耗尽；停止。未完成读回则不宣称任务成功。';
          emit(s, 'budget', '预算门禁拦截', { used: s.modelCalls, limit: s.budget });
          break;
        }
        // Capture actual message input before the model emits a tool request.
        s.modelCalls++;
        const request = { call: s.modelCalls, tools: copy(TOOLS), messages: copy(s.messages) };
        s.requests.push(request);
        const decision = decide(request, s.scenario);
        if (decision.stop) {
          s.messages.push({ role: 'assistant', content: decision.text });
          s.phase = decision.stop;
          s.answer = decision.text;
          emit(s, 'model', decision.stop === 'done' ? '最终回答：读回核对成功' : '最终回答：未完成', { request, output: decision.text });
        } else {
          s.pending = { id: 'call-' + s.modelCalls, name: decision.name, args: decision.args };
          s.receipt = null;
          s.authorized = false;
          s.messages.push({ role: 'assistant', tool_call: copy(s.pending) });
          s.phase = 'validate';
          emit(s, 'model', '模型提出调用（未执行）', { request, output: s.pending });
        }
        break;
      }
      case 'validate': {
        const validation = validate(s.pending);
        if (!validation.ok) {
          s.receipt = validation;
          s.phase = 'feedback';
          emit(s, 'validate', 'Schema / 工具校验失败；未执行', { call: s.pending, result: validation });
        } else {
          s.phase = s.pending.name === 'write_report' ? 'approval' : 'execute';
          emit(s, 'validate', s.phase === 'approval' ? '校验通过，等待写入审批' : '校验通过，可执行只读工具', s.pending);
        }
        break;
      }
      case 'execute': {
        s.receipt = perform(s, s.pending);
        s.authorized = false;
        s.phase = 'feedback';
        emit(s, 'execute', s.receipt.ok ? '工具执行完成（尚未回填）' : '工具执行失败（尚未回填）',
          { call: s.pending, result: s.receipt });
        break;
      }
      case 'feedback': {
        const message = { role: 'tool', tool_call_id: s.pending.id, name: s.pending.name, content: s.receipt };
        s.messages.push(message);
        emit(s, 'feedback', '配对结果进入消息历史', message);
        s.pending = null;
        s.receipt = null;
        s.authorized = false;
        s.phase = 'model';
        break;
      }
    }
    return s;
  }

  function snapshot(s) {
    return JSON.stringify(s);
  }

  function restore(serialized) {
    try {
      const s = JSON.parse(serialized);
      // Preserve checkpoints made by the earlier, always-protected lesson.
      if (s?.version === 2) {
        s.version = VERSION;
        s.idempotency = true;
        const legacy = s.files?.[REPORT];
        s.deliveries = s.writes === 1 && legacy
          ? [{ id: 'delivery-1', action_id: WRITE_ACTION, path: REPORT,
              text: legacy.text, sources: copy(legacy.sources) }] : [];
      }
      if (!s || s.version !== VERSION || !SCENARIOS.includes(s.scenario)
          || !STAGES.includes(s.phase) || !Number.isInteger(s.budget) || s.budget < 1 || s.budget > 10
          || !Number.isInteger(s.modelCalls) || s.modelCalls < 0 || s.modelCalls > s.budget
          || !Number.isInteger(s.writes) || s.writes < 0 || s.writes > 2
          || typeof s.idempotency !== 'boolean'
          || (s.idempotency && s.writes > 1)
          || !Array.isArray(s.deliveries) || s.deliveries.length !== s.writes
          || !s.deliveries.every((d, i) => d.id === 'delivery-' + (i + 1) &&
              d.action_id === WRITE_ACTION && d.path === REPORT && typeof d.text === 'string' &&
              Array.isArray(d.sources))
          || !Number.isInteger(s.writeAttempts) || s.writeAttempts < s.writes || s.writeAttempts > 2
          || Boolean(s.committedAction) !== (s.idempotency && s.writes === 1)
          || !Number.isInteger(s.searchAttempts) || s.searchAttempts < 0 || s.searchAttempts > 2
          || typeof s.authorized !== 'boolean' || !Array.isArray(s.messages)
          || s.messages[0]?.role !== 'user' || !Array.isArray(s.requests)
          || s.requests.length !== s.modelCalls || !Array.isArray(s.events)
          || !s.files || typeof s.files !== 'object' || Array.isArray(s.files)) return null;
      const active = ['validate', 'approval', 'execute', 'feedback'].includes(s.phase);
      if (active !== Boolean(s.pending) || (s.phase === 'feedback') !== Boolean(s.receipt)) return null;
      const callIds = s.messages.filter(m => m.role === 'assistant' && m.tool_call).map(m => m.tool_call.id);
      const backIds = s.messages.filter(m => m.role === 'tool').map(m => m.tool_call_id);
      if (new Set(callIds).size !== callIds.length || new Set(backIds).size !== backIds.length
          || !backIds.every(id => callIds.includes(id))
          || callIds.length - backIds.length !== (active ? 1 : 0)
          || (active && (s.pending.id !== callIds.at(-1) || backIds.includes(s.pending.id)))) return null;
      if ((s.writes > 0) !== Boolean(s.files[REPORT])
          || (s.files[REPORT] && typeof s.files[REPORT].text !== 'string')) return null;
      return s;
    } catch {
      return null;
    }
  }

  const api = { makeState, next, snapshot, restore, validate, terminal: phase => TERMINAL.includes(phase), tools: copy(TOOLS), docs: copy(DOCS), report: REPORT };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AgentHarnessLab = api;
})(globalThis);
