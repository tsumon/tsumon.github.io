(function () {
  'use strict';
  const lab = window.AgentHarnessLab;
  const el = id => document.getElementById(id);
  const key = 'visible-llm-agent-harness-v2';
  const pretty = obj => JSON.stringify(obj, null, 2);

  const hints = {
    model: ['模型提出下一步', '输入快照只包含已经回填的消息；模型可以选择工具或结束。'],
    validate: ['校验工具请求', '检查工具注册、参数类型及实验文件路径。未校验的请求不能执行。'],
    approval: ['等待写入审批', '只批准当前这一条写入请求。连续运行也会在此停下。'],
    execute: ['执行已校验的工具', '现在才运行本地查找、写入或读取。回执尚未进入模型输入。'],
    feedback: ['将回执配对回填', '用同一个 tool_call_id 将成功或失败结果追加到消息历史。'],
    done: ['验收通过', '文件已写入，读回文本与检索来源核对一致。'],
    blocked: ['停止：未完成', '保留真实错误和已有证据，不声称任务成功。'],
    budget: ['停止：预算耗尽', '拦住下一次模型请求，未进行额外调用。'],
  };

  let timer = null;
  let state;
  let restored = false;
  let storageOK = true;
  try {
    state = lab.restore(sessionStorage.getItem(key));
    restored = Boolean(state);
  } catch {
    storageOK = false;
  }
  state = state || lab.makeState();

  function setCheckpointStatus() {
    el('checkpointStatus').textContent = !storageOK
      ? '当前浏览器无法保存检查点；可继续实验，但刷新后将重新开始。'
      : restored
        ? '已从本标签页的检查点恢复，未自动执行任何步骤。'
        : '已保存当前检查点。同一标签页刷新可恢复；不会写真实文件。';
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

  function renderMessages() {
    const list = el('messages');
    list.replaceChildren();
    for (const [index, msg] of state.messages.entries()) {
      const row = document.createElement('li');
      const head = document.createElement('strong');
      const body = document.createElement('span');
      head.textContent = (index + 1) + ' · ' + ({ user: '用户', assistant: '模型', tool: '工具' }[msg.role]);
      body.textContent = msg.tool_call
        ? msg.tool_call.name + ' → ' + msg.tool_call.id
        : typeof msg.content === 'string' ? msg.content
          : msg.name + ' · ' + msg.tool_call_id + ' · ' + (msg.content.ok ? '成功' : msg.content.code);
      row.append(head, body);
      list.append(row);
    }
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

  function render() {
    const [title, description] = hints[state.phase];
    const stopped = lab.terminal(state.phase);
    const awaiting = state.phase === 'approval';
    el('status').textContent = stopped ? title : '下一步：' + title;
    el('phaseTag').textContent = state.phase.toUpperCase();
    el('explanation').textContent = state.answer || description;
    el('status').dataset.phase = state.phase;
    const active = stopped ? 'done' : state.phase;
    for (const node of el('path').children) {
      const current = node.dataset.stage === active;
      node.classList.toggle('is-active', current);
      if (current) node.setAttribute('aria-current', 'step');
      else node.removeAttribute('aria-current');
    }
    const labels = {normal:'正常执行', invalid:'首次参数类型错误', transient:'首次检索超时', persistent:'连续检索超时', 'ack-lost':'写入成功但回执丢失'};
    el('activeScenario').textContent = labels[state.scenario];
    if (state.phase === 'feedback' && state.receipt && !state.receipt.ok) {
      el('explanation').textContent = state.receipt.message + '。下一步将真实错误与调用 ID 配对回填。';
    }
    el('callCount').textContent = state.modelCalls + ' / ' + state.budget;
    el('toolCount').textContent = state.messages.filter(m => m.role === 'tool').length;
    el('writeCount').textContent = state.writes;
    el('attemptCount').textContent = '尝试 ' + state.writeAttempts + ' 次';
    el('messageCount').textContent = state.messages.length;
    el('labStep').disabled = Boolean(timer) || stopped || awaiting;
    el('labRun').disabled = stopped || awaiting;
    el('labRun').textContent = timer ? '暂停' : '连续运行';
    el('labRun').setAttribute('aria-pressed', timer ? 'true' : 'false');
    el('approval').hidden = !awaiting;
    el('writePreview').textContent = awaiting ? state.pending.args.text : '';
    el('payload').textContent = state.events.length
      ? pretty(state.events.at(-1).payload) : '尚无事件';
    el('request').textContent = state.requests.length
      ? pretty(state.requests.at(-1)) : '尚没有模型请求';
    const file = state.files[lab.report];
    el('workspace').textContent = file ? file.text : lab.report + ' 尚不存在';
    renderMessages();
    renderTrace();
    setCheckpointStatus();
  }

  function stopRun() {
    clearTimeout(timer);
    timer = null;
  }

  function transition(action) {
    state = lab.next(state, action);
    restored = false;
    if (lab.terminal(state.phase) || state.phase === 'approval') stopRun();
    save();
    render();
    if (state.phase === 'approval') el('approve').focus();
    else if (lab.terminal(state.phase)) {
      el('status').setAttribute('tabindex', '-1');
      el('status').focus();
    }
  }

  function tick() {
    transition('step');
    if (timer) timer = setTimeout(tick, 430);
  }

  el('labReset').addEventListener('click', () => {
    stopRun();
    state = lab.makeState(el('scenario').value, Number(el('budget').value));
    restored = false;
    save();
    render();
  });
  el('labStep').addEventListener('click', () => transition('step'));
  el('labRun').addEventListener('click', () => {
    if (timer) {
      stopRun();
      render();
    } else {
      timer = setTimeout(tick, 100);
      render();
    }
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
  el('schema').textContent = pretty(lab.tools);
  el('docs').textContent = pretty(lab.docs);
  save();
  render();
})();
