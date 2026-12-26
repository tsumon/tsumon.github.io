(function () {
  'use strict';
  const lab = window.AgentHarnessLab;
  const el = id => document.getElementById(id);
  const key = 'visible-llm-agent-harness-v2'; // Keep the old storage key for migrated checkpoints.
  const pretty = obj => JSON.stringify(obj, null, 2);
  const labels = { normal: '正常执行', invalid: '首次参数类型错误', transient: '首次检索超时',
    persistent: '连续检索超时', 'ack-lost': '写入成功但回执丢失' };
  const hints = {
    model: ['模型提出下一步', '只读已回填的消息；提出工具请求，或决定结束。'],
    validate: ['校验工具请求', '核对工具注册、Schema 与路径权限。未通过则直接回填错误。'],
    approval: ['等待写入审批', '只有批准本次写入，Host 才会派发执行。'],
    execute: ['执行已校验的工具', '现在才真正运行。工具回执尚未进入模型输入。'],
    feedback: ['将回执配对回填', '通过 tool_call_id 配对成功或失败结果，追加到消息历史。'],
    done: ['验收通过', '文件已写入，读回文本与检索来源核对一致。'],
    blocked: ['停止：未完成', '保留真实错误与已有证据，不声称成功。'],
    budget: ['停止：预算耗尽', '拦住下一次模型请求。未读回验收则报告未完成。'],
  };
  const roles = {
    model: ['MODEL · 模型', '预测下一步行动，不拥有文件或工具的执行权。'],
    validate: ['HOST · 校验', 'Host 按工具注册、类型与路径检查输入。拒绝非法请求，不运行工具。'],
    approval: ['HUMAN · 审批', '对写入等有副作用的动作，用户可以批准，也可以拒绝；模型不能替用户批准。'],
    execute: ['TOOL · 执行', '运行本地确定性读写或检索。返回独立回执，失败也是真实结果。'],
    feedback: ['HOST · 回填', '把工具回执和请求的 tool_call_id 配对，再追加到消息历史。'],
    state: ['STATE · 状态', '消息、虚拟文件、交付登记与检查点由运行框架管理；下一次模型只读消息快照。'],
    done: ['FINAL · 完成', '模型用读回证据确认内容。幂等、预算与有副作用的操作另有运行框架契约。'],
  };
  let timer = null;
  let state;
  let restored = false;
  let storageOK = true;
  let inspected = null;
  let pulseSeq = 0;
  const comparisonKey = 'visible-llm-harness-compare-v1';
  let comparison = {};
  try {
    const saved = JSON.parse(sessionStorage.getItem(comparisonKey) || '{}');
    for (const mode of ['on', 'off']) {
      const entry = saved?.[mode];
      if (entry?.attempts === 2 && Number.isInteger(entry.writes) && entry.writes >= 1 && entry.writes <= 2 &&
          (mode === 'off' || entry.writes === 1)) comparison[mode] = entry;
    }
  } catch { /* Comparison is optional; the experiment still works. */ }
  try {
    state = lab.restore(sessionStorage.getItem(key));
    restored = Boolean(state);
  } catch {
    storageOK = false;
  }
  state = state || lab.makeState();

  function setCheckpointStatus() {
    el('checkpointStatus').textContent = !storageOK
      ? '浏览器无法保存检查点；可继续运行，刷新会重新开始。'
      : restored
        ? '已从本标签页的检查点恢复，未自动执行任何步骤。'
        : '已保存检查点 · 刷新可恢复 · 不写真实文件';
    el('labReload').disabled = !storageOK;
  }

  function save() {
    try {
      sessionStorage.setItem(key, lab.snapshot(state));
      storageOK = true;
    } catch {
      storageOK = false;
    }
    setCheckpointStatus();
  }

  const stageFor = phase => lab.terminal(phase) ? 'done' : phase;
  const eventStage = event => {
    if (!event) return null;
    if (event.stage === 'budget' || (event.stage === 'model' && typeof event.payload.output === 'string')) return 'done';
    return event.stage;
  };
  function eventEdges(e) {
    if (!e) return [];
    switch (e.stage) {
      case 'model': return [typeof e.payload.output === 'string' ? 'model-done' : 'model-validate'];
      case 'validate': return [e.payload.result?.ok === false ? 'validate-feedback'
        : e.payload.name === 'write_report' ? 'validate-approval' : 'validate-execute'];
      case 'approval': return [e.payload.ok === false ? 'approval-feedback' : 'approval-execute'];
      case 'execute': return ['execute-feedback'];
      case 'feedback': return ['feedback-state', 'state-model'];
      case 'budget': return ['model-done'];
      default: return [];
    }
  }

  function eventError(e) {
    if (!e) return false;
    return e.stage === 'budget' || e.payload.result?.ok === false || e.payload.ok === false ||
      e.payload.content?.ok === false || (eventStage(e) === 'done' && e.title.includes('未完成'));
  }

  function selectedEvent() {
    if (inspected?.type === 'event') return state.events.find(x => x.seq === inspected.seq);
    if (inspected?.type === 'node') {
      if (inspected.stage === 'state') return null;
      return state.events.findLast(e => eventStage(e) === inspected.stage);
    }
    return state.events.at(-1);
  }

  function renderGraph() {
    const current = stageFor(state.phase);
    const visibleEvent = selectedEvent();
    const latest = state.events.at(-1);
    const visited = new Set(state.events.flatMap(eventEdges));
    const activeEdges = new Set(eventEdges(latest));
    const selectedEdges = new Set(eventEdges(visibleEvent));
    for (const edge of el('path').querySelectorAll('[data-edge]')) {
      const name = edge.dataset.edge;
      edge.classList.toggle('is-seen', visited.has(name));
      edge.classList.toggle('is-live', activeEdges.has(name));
      edge.classList.toggle('is-error', activeEdges.has(name) && eventError(latest));
      edge.classList.toggle('is-review', Boolean(inspected) && selectedEdges.has(name));
    }
    for (const node of el('path').querySelectorAll('[data-stage]')) {
      const stage = node.dataset.stage;
      const active = stage === current;
      const reviewed = inspected?.type === 'node' ? stage === inspected.stage : Boolean(inspected) && stage === eventStage(visibleEvent);
      node.classList.toggle('is-active', active);
      node.classList.toggle('is-inspected', reviewed);
      node.classList.toggle('is-seen', stage === 'state'
        ? state.events.some(e => e.stage === 'feedback')
        : state.events.some(e => eventStage(e) === stage));
      node.classList.toggle('has-error', (stage === 'feedback' && state.receipt?.ok === false)
        || (stage === 'done' && (state.phase === 'blocked' || state.phase === 'budget' || state.writes > 1)));
      node.setAttribute('aria-pressed', String(reviewed));
      if (active) node.setAttribute('aria-current', 'step');
      else node.removeAttribute('aria-current');
    }
    const pending = state.pending;
    const lastValidation = state.events.findLast(e => e.stage === 'validate');
    const lastApproval = state.events.findLast(e => e.stage === 'approval');
    el('nodeModel').textContent = state.modelCalls ? '请求 ' + state.modelCalls + ' / ' + state.budget : '提出调用';
    el('nodeValidate').textContent = lastValidation?.payload.result?.ok === false ? '校验失败'
      : lastValidation ? '校验通过' : 'Schema / 权限';
    el('nodeApproval').textContent = state.phase === 'approval' ? '待你决定' : lastApproval?.payload.ok === false ? '已拒绝'
      : lastApproval ? '本次已批准' : '写入才需要';
    el('nodeExecute').textContent = state.phase === 'execute' ? (pending?.name === 'search_docs' ? '准备检索' : pending?.name === 'write_report' ? '准备写入' : '准备读取')
      : state.receipt?.code === 'ack_lost' ? '回执丢失'
      : state.receipt?.ok === false ? '收到错误'
      : state.events.some(e => e.stage === 'execute') ? '已执行' : '待本地执行';
    el('nodeFeedback').textContent = state.phase === 'feedback' ? '等待回填'
      : state.messages.some(m => m.role === 'tool') ? state.messages.filter(m => m.role === 'tool').length + ' 条回填' : '配对调用 ID';
    el('nodeState').textContent = state.messages.length + ' 条消息';
    el('nodeDone').textContent = state.phase === 'done' ? (state.writes > 1 ? '重复交付' : '内容已核对')
      : lab.terminal(state.phase) ? '未完成' : '待读回确认';
    animatePackets(latest);
  }

  function animatePackets(event) {
    const layer = el('flowPackets');
    if (!event) {
      pulseSeq = 0;
      layer.replaceChildren();
      return;
    }
    if (pulseSeq === event.seq) return;
    pulseSeq = event.seq;
    layer.replaceChildren();
    if (restored || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ns = 'http://www.w3.org/2000/svg';
    for (const [index, name] of eventEdges(event).entries()) {
      const path = el('path').querySelector('[data-edge="' + name + '"]');
      const packet = document.createElementNS(ns, 'circle');
      packet.setAttribute('r', '7');
      packet.setAttribute('opacity', '0');
      if (eventError(event)) packet.classList.add('is-error');
      const motion = document.createElementNS(ns, 'animateMotion');
      motion.setAttribute('path', path.getAttribute('d'));
      motion.setAttribute('dur', '.55s');
      motion.setAttribute('begin', 'indefinite');
      motion.setAttribute('fill', 'freeze');
      const show = document.createElementNS(ns, 'animate');
      show.setAttribute('attributeName', 'opacity');
      show.setAttribute('values', '0;1;1;0');
      show.setAttribute('keyTimes', '0;.12;.82;1');
      show.setAttribute('dur', '.55s');
      show.setAttribute('begin', 'indefinite');
      show.setAttribute('fill', 'freeze');
      packet.append(motion, show);
      layer.append(packet);
      if (typeof motion.beginElementAt === 'function') {
        motion.beginElementAt(index * 0.28);
        show.beginElementAt(index * 0.28);
      }
    }
  }

  function renderMessages() {
    const list = el('messages');
    list.replaceChildren();
    state.messages.forEach((msg, index) => {
      const row = document.createElement('li');
      const head = document.createElement('strong');
      const body = document.createElement('span');
      head.textContent = (index + 1) + ' · ' + ({ user: '用户', assistant: '模型', tool: '工具' }[msg.role]);
      body.textContent = msg.tool_call ? msg.tool_call.name + ' → ' + msg.tool_call.id
        : typeof msg.content === 'string' ? msg.content
          : msg.name + ' · ' + msg.tool_call_id + ' · ' + (msg.content.ok ? '成功' : msg.content.code);
      row.append(head, body);
      list.append(row);
    });
  }

  function renderTrace() {
    const list = el('trace');
    list.replaceChildren();
    for (const event of state.events) {
      const row = document.createElement('li');
      const label = document.createElement('span');
      label.textContent = String(event.seq).padStart(2, '0') + ' · ' + event.title;
      const detail = document.createElement('details');
      const summary = document.createElement('summary');
      const data = document.createElement('pre');
      summary.textContent = '输入 / 输出';
      data.textContent = pretty(event.payload);
      detail.append(summary, data);
      row.append(label, detail);
      list.append(row);
    }
  }

  function toolLabel(name) {
    return {search_docs: '检索', write_report: '写入', read_report: '读回'}[name] || name || '工具';
  }
  function eventShort(e) {
    switch (e.stage) {
      case 'model': return typeof e.payload.output === 'string' ? '最终回答' : '请求' + toolLabel(e.payload.output.name);
      case 'validate': return e.payload.result?.ok === false ? '参数错误' : '校验通过';
      case 'approval': return e.payload.ok === false ? '拒绝写入' : '批准写入';
      case 'execute': return e.payload.result.code === 'ack_lost' ? '回执丢失'
        : e.payload.result.deduplicated ? '复用回执'
        : e.payload.result.ok ? toolLabel(e.payload.call.name) + '成功' : '执行失败';
      case 'feedback': return e.payload.content.ok ? '回填成功' : '回填错误';
      default: return '预算拦截';
    }
  }
  function renderTimeline() {
    const grid = el('timeline');
    grid.replaceChildren();
    if (!state.events.length) {
      const p = document.createElement('p');
      p.className = 'timeline-empty';
      p.textContent = '启动实验，模型请求和工具执行会出现在不同轨道。';
      grid.append(p);
      return;
    }
    for (const e of state.events) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'timeline-event ' + e.stage + (eventError(e) ? ' error' : '');
      button.style.gridColumn = String(e.seq);
      button.style.gridRow = e.stage === 'model' ? '1' : e.stage === 'execute' ? '3' : '2';
      button.dataset.seq = String(e.seq);
      button.setAttribute('aria-label', '事件 ' + e.seq + '：' + e.title);
      button.title = e.title;
      const seq = document.createElement('span');
      seq.textContent = String(e.seq).padStart(2, '0');
      const label = document.createElement('span');
      label.textContent = eventShort(e);
      button.append(seq, label);
      grid.append(button);
    }
    el('timelineScroll').scrollLeft = el('timelineScroll').scrollWidth;
  }

  function callSummary(call) {
    if (!call) return '暂无调用';
    const args = call.args || {};
    const target = 'query' in args ? 'query: ' + JSON.stringify(args.query)
      : 'path: ' + (args.path || '未指定');
    return call.name + ' · ' + call.id + '\n' + target +
      (args.action_id ? '\naction: ' + args.action_id : '');
  }
  function receiptSummary(result) {
    if (!result) return '无回执';
    if (!result.ok) return 'ERROR · ' + result.code + '\n' + result.message;
    if (result.matches) return 'OK · ' + result.matches.length + ' 份来源\n' + result.matches.map(x => x.id + ' ' + x.title).join(' / ');
    if (result.written) return 'OK · ' + (result.deduplicated ? '原回执复用，未重写' : '新登记 ' + (result.delivery_id || 'delivery-1')) +
      '\n' + result.action_id;
    if (result.text) return 'OK · 读回 ' + result.path + '\n' + result.text.split('\n')[0] + '（' + result.sources.length + ' 条来源）';
    return 'OK';
  }
  function eventPackets(e) {
    if (!e) return ['用户任务 · 1 条消息', '等待第一个模型请求'];
    switch (e.stage) {
      case 'model':
        return ['模型请求 #' + e.payload.request.call + '\n' + e.payload.request.messages.length + ' 条消息；含 ' +
          e.payload.request.messages.filter(m => m.role === 'tool').length + ' 条工具结果',
          typeof e.payload.output === 'string' ? e.payload.output : callSummary(e.payload.output)];
      case 'validate':
        return [callSummary(e.payload.call || e.payload), e.payload.result ? receiptSummary(e.payload.result)
          : e.payload.name === 'write_report' ? 'Schema / 路径通过\n等待人工批准' : 'Schema / 路径通过\n允许只读'];
      case 'approval':
        return [e.payload.ok === false ? '该写入请求等待人工决定' : callSummary(e.payload),
          e.payload.ok === false ? receiptSummary(e.payload) : '用户批准当前请求\n可执行，不等于写入已完成'];
      case 'execute':
        return [callSummary(e.payload.call), receiptSummary(e.payload.result)];
      case 'feedback':
        return ['tool_call_id: ' + e.payload.tool_call_id + '\n' + receiptSummary(e.payload.content),
          'role: tool\n结果已进入消息历史'];
      case 'budget':
        return ['已用 ' + e.payload.used + ' 次，限额 ' + e.payload.limit + ' 次', 'STOP · 未发起额外模型请求'];
      default: return ['—', '—'];
    }
  }

  function renderSelection() {
    const e = selectedEvent();
    const stage = inspected?.type === 'node' ? inspected.stage : eventStage(e);
    const stateView = stage === 'state';
    const isConcept = inspected?.type === 'node' && !e;
    el('backLive').hidden = !inspected;
    el('inspectTitle').textContent = inspected?.type === 'node'
      ? roles[stage][0] : e?.title || '等待执行';
    el('inspectSeq').textContent = e ? '事件 ' + String(e.seq).padStart(2, '0') : '概念';
    const packets = stateView
      ? ['消息 ' + state.messages.length + ' 条 · 虚拟文件 ' + Object.keys(state.files).length + ' 个',
        '交付登记 ' + state.deliveries.length + ' 份\n保存阶段 ' + state.phase.toUpperCase()]
      : isConcept ? [roles[stage][1], '这个节点尚未执行。按下一步观察。'] : eventPackets(e);
    el('inputSummary').textContent = packets[0];
    el('outputSummary').textContent = packets[1];
    const mobile = el('mobileEventTitle');
    mobile.textContent = inspected?.type === 'node' ? roles[stage][0]
      : e ? eventShort(e) : '下一步：模型提出调用';
    el('mobileEventDetail').textContent = inspected?.type === 'node' ? roles[stage][1]
      : e?.payload.result?.code === 'ack_lost' ? '模型未收到回执；实际已登记 ' + state.writes + ' 份。'
        : e ? e.title : '点下一步，观察真实请求如何传递。';
    mobile.closest('.mobile-observation').classList.toggle('has-error', eventError(e));
    el('payload').textContent = e ? pretty(e.payload)
      : stateView ? pretty({ phase: state.phase, messages: state.messages, deliveries: state.deliveries }) : '尚无事件';
    for (const button of el('timeline').querySelectorAll('button[data-seq]')) {
      button.setAttribute('aria-pressed', String(Number(button.dataset.seq) === e?.seq));
    }
    renderGraph();
  }

  function renderReceipt() {
    const label = el('receiptLabel');
    const box = el('receiptIndicator');
    let kind = '', text = '尚无回执';
    if (state.phase === 'feedback' && state.receipt) {
      kind = state.receipt.ok ? 'is-pending' : 'is-error';
      text = (state.receipt.ok ? '工具已执行' : state.receipt.code === 'ack_lost' ? '回执丢失，实际状态见交付' : '错误已捕获') + ' · 尚未回填';
    } else if (state.phase === 'approval') {
      kind = 'is-pending';
      text = '等待审批 · 尚未写入本次请求';
    } else if (state.pending) {
      text = '请求存在 · 尚未执行本次工具';
    } else if (state.messages.some(m => m.role === 'tool')) {
      const latest = state.messages.findLast(m => m.role === 'tool');
      kind = latest.content.ok ? 'is-ok' : 'is-error';
      text = (latest.content.ok ? '成功' : latest.content.code) + ' · 已回填 ' + latest.tool_call_id;
    }
    box.className = 'receipt-indicator ' + kind;
    label.textContent = text;
  }

  function renderDelivery() {
    el('deliveryCount').textContent = state.deliveries.length + ' 份';
    const container = el('deliverySlips');
    container.replaceChildren();
    if (!state.deliveries.length) {
      const empty = document.createElement('span');
      empty.className = 'empty-slip';
      empty.textContent = '还没有生成';
      container.append(empty);
    } else {
      for (const [index, item] of state.deliveries.entries()) {
        const slip = document.createElement('span');
        slip.className = 'delivery-slip' + (state.deliveries.slice(0, index).some(d => d.action_id === item.action_id) ? ' is-duplicate' : '');
        slip.textContent = (index + 1 > 1 ? '重复 · ' : '已登记 · ') + item.id;
        slip.title = item.action_id;
        container.append(slip);
      }
    }
    const view = el('outcome');
    view.hidden = !(state.writes > 1 || lab.terminal(state.phase));
    view.classList.toggle('is-duplicate', state.writes > 1 || state.phase !== 'done');
    view.textContent = state.writes > 1
      ? '内容可能正确，但同一操作已有 ' + state.writes + ' 份交付登记。幂等缺失导致重复副作用。'
      : state.phase === 'done' && state.scenario === 'ack-lost'
        ? '两次执行尝试，只登记一份交付。幂等键命中，复用了原成功回执。'
        : state.phase === 'done' ? '目标已读回复核 · 交付 ' + state.writes + ' 份。'
          : '本轮未完成 · 保留实际交付 ' + state.writes + ' 份，不伪造成功。';
  }

  function renderComparison() {
    const active = state.scenario === 'ack-lost';
    el('compareBoard').hidden = !active;
    if (!active) return;
    if (state.phase === 'done' && state.writeAttempts === 2) {
      const key = state.idempotency ? 'on' : 'off';
      comparison[key] = { attempts: state.writeAttempts, writes: state.deliveries.length };
      try { sessionStorage.setItem(comparisonKey, JSON.stringify(comparison)); } catch {}
    }
    for (const mode of ['off', 'on']) {
      const prefix = mode === 'off' ? 'compareOff' : 'compareOn';
      const result = comparison[mode];
      el(prefix + 'Value').textContent = result ? result.writes + ' 份' : '—';
      el(prefix + 'Desc').textContent = result ? result.attempts + ' 次尝试 · 已完成读回' : '尚未完成此组';
      const bars = el(prefix + 'Bars');
      bars.replaceChildren();
      if (result) {
        for (let i = 0; i < result.writes; i++) {
          const bar = document.createElement('i');
          bar.classList.toggle('is-extra', i > 0);
          bars.append(bar);
        }
      }
    }
    el('compareConclusion').textContent = comparison.off && comparison.on
      ? '两组都尝试 2 次，关闭保护实际登记 ' + comparison.off.writes + ' 份，开启保护 ' + comparison.on.writes +
        ' 份。读回成功只证明内容一致，幂等契约阻止了重复副作用。'
      : '完成两组，亲眼比较同一操作的实际交付份数。';
  }

  function renderPrediction() {
    const isChallenge = state.scenario === 'ack-lost';
    el('predictionPanel').hidden = !isChallenge;
    for (const radio of el('predictions').querySelectorAll('input')) {
      radio.checked = state.prediction === Number(radio.value);
      radio.disabled = state.events.length > 0;
    }
    let text = Number.isInteger(state.prediction) ? '已记录预测' : '';
    if (isChallenge && lab.terminal(state.phase) && state.writeAttempts === 2 && Number.isInteger(state.prediction)) {
      text = (state.prediction === state.writes ? '预测正确！' : '预测与实际不同。') + ' 实际登记 ' + state.writes + ' 份。';
    } else if (isChallenge && lab.terminal(state.phase) && state.writeAttempts < 2) {
      text = '本轮没有完成两次写入尝试，实际登记 ' + state.writes + ' 份。';
    }
    el('predictionResult').textContent = text;
  }

  function controlsChanged() {
    const dirty = el('scenario').value !== state.scenario || Number(el('budget').value) !== state.budget ||
      el('protectionOn').checked !== state.idempotency;
    el('settingsHint').textContent = dirty ? '设置待应用，按设置重开。' : '';
  }

  function render() {
    const stopped = lab.terminal(state.phase);
    const awaiting = state.phase === 'approval';
    const [title, description] = hints[state.phase];
    const duplicate = state.writes > 1;
    el('status').textContent = state.phase === 'done' && duplicate ? '内容核对通过 · 重复交付'
      : stopped ? title : '下一步：' + title;
    el('phaseTag').textContent = state.phase.toUpperCase();
    el('status').dataset.phase = state.phase;
    el('explanation').textContent = state.phase === 'feedback' && state.receipt && !state.receipt.ok
      ? state.receipt.message + '。下一步配对回填真实错误。' : state.answer || description;
    if (state.phase === 'done' && duplicate) el('explanation').textContent += ' 但是内容验收未检查副作用的唯一性。';
    const runtime = el('status').closest('.runtime-status');
    runtime.classList.toggle('is-alert', duplicate || state.phase === 'blocked' || state.phase === 'budget' || state.receipt?.ok === false);
    runtime.classList.toggle('is-ok', state.phase === 'done' && !duplicate);
    el('activeScenario').textContent = labels[state.scenario];
    el('activePolicy').textContent = state.idempotency ? '幂等开启' : '幂等关闭';
    el('activePolicy').classList.toggle('is-off', !state.idempotency);
    el('callCount').textContent = state.modelCalls + ' / ' + state.budget;
    el('toolCount').textContent = state.messages.filter(m => m.role === 'tool').length;
    el('writeCount').textContent = state.writes;
    el('writeCount').closest('.harness-stats').classList.toggle('has-duplicate', duplicate);
    el('attemptCount').textContent = '尝试 ' + state.writeAttempts + ' 次';
    el('messageCount').textContent = state.messages.length;
    el('budgetMeter').replaceChildren(...Array.from({length: state.budget}, (_, i) => {
      const span = document.createElement('i');
      span.className = i < state.modelCalls ? 'used' : '';
      return span;
    }));
    el('labStep').disabled = Boolean(timer) || stopped || awaiting;
    el('labRun').disabled = stopped || awaiting;
    el('labRun').textContent = timer ? '暂停' : '连续运行';
    el('labRun').setAttribute('aria-pressed', timer ? 'true' : 'false');
    el('approval').hidden = !awaiting;
    el('writePreview').textContent = awaiting ? state.pending.args.text : '';
    el('request').textContent = state.requests.length ? pretty(state.requests.at(-1)) : '尚没有模型请求';
    const file = state.files[lab.report];
    el('workspace').textContent = file ? file.text : lab.report + ' 尚不存在';
    renderMessages();
    renderTrace();
    renderTimeline();
    renderSelection();
    renderReceipt();
    renderDelivery();
    renderPrediction();
    renderComparison();
    controlsChanged();
    setCheckpointStatus();
  }

  function stopRun() {
    clearTimeout(timer);
    timer = null;
  }

  function transition(action) {
    state = lab.next(state, action);
    inspected = null;
    restored = false;
    if (lab.terminal(state.phase) || state.phase === 'approval') stopRun();
    save();
    render();
    if (state.phase === 'approval') el('approve').focus();
    else if (lab.terminal(state.phase)) {
      el('status').setAttribute('tabindex', '-1');
      el('status').focus({preventScroll: true});
    }
  }

  function tick() {
    transition('step');
    if (timer) timer = setTimeout(tick, 540);
  }

  function reset() {
    stopRun();
    state = lab.makeState(el('scenario').value, Number(el('budget').value), el('protectionOn').checked);
    inspected = null;
    restored = false;
    save();
    render();
  }

  el('labReset').addEventListener('click', reset);
  el('compareBoard').addEventListener('click', event => {
    const button = event.target.closest('[data-run-policy]');
    if (!button) return;
    el('scenario').value = 'ack-lost';
    el('budget').value = '6';
    el('protectionOn').checked = button.dataset.runPolicy === 'on';
    el('protectionOff').checked = !el('protectionOn').checked;
    reset();
    el('predictions').querySelector('input').focus();
  });
  el('quickFault').addEventListener('click', () => {
    el('scenario').value = 'ack-lost';
    el('budget').value = '6';
    reset();
    el('predictions').querySelector('input').focus();
  });
  for (const node of el('path').querySelectorAll('[data-stage]')) {
    node.addEventListener('click', () => {
      inspected = { type: 'node', stage: node.dataset.stage };
      renderSelection();
    });
  }
  el('timeline').addEventListener('click', event => {
    const button = event.target.closest('[data-seq]');
    if (!button) return;
    inspected = { type: 'event', seq: Number(button.dataset.seq) };
    renderSelection();
  });
  el('inspectJump').addEventListener('click', () => {
    el('labInspector').scrollIntoView({block:'start'});
    el('status').setAttribute('tabindex','-1');
    el('status').focus({preventScroll:true});
  });
  el('backLive').addEventListener('click', () => {
    inspected = null;
    renderSelection();
    el('path').querySelector('[aria-current="step"]').focus({preventScroll:true});
  });
  el('predictions').addEventListener('change', event => {
    if (!state.events.length && event.target.name === 'prediction') {
      state.prediction = Number(event.target.value);
      save();
      renderPrediction();
    }
  });
  for (const input of [el('scenario'), el('budget'), el('protectionOn'), el('protectionOff')]) {
    input.addEventListener('change', controlsChanged);
  }
  el('labStep').addEventListener('click', () => transition('step'));
  el('labRun').addEventListener('click', () => {
    if (timer) { stopRun(); render(); }
    else { timer = setTimeout(tick, 100); render(); }
  });
  el('approve').addEventListener('click', () => {
    transition('approve');
    el('labStep').focus();
  });
  el('deny').addEventListener('click', () => {
    transition('deny');
    el('labStep').focus();
  });
  el('labReload').addEventListener('click', () => {
    stopRun();
    save();
    if (storageOK) location.reload();
    else render();
  });
  el('scenario').value = state.scenario;
  el('budget').value = String(state.budget);
  el('protectionOn').checked = state.idempotency;
  el('protectionOff').checked = !state.idempotency;
  el('schema').textContent = pretty(lab.tools);
  el('docs').textContent = pretty(lab.docs);
  save();
  render();
})();
