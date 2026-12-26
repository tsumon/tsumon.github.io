/* A deterministic teaching runtime. No real model, shell, file or network I/O. */
(function (root) {
  'use strict';

  const VERSION = 3;
  const WRITE_ACTION = 'release-report-v1';
  const REPORT = 'release-note.md';
  const GOAL = '查找发布门禁，写成发布清单，并读回复核。';
  const WORKFLOW_GOAL = '查找发布规则、检查 CI 状态，依据两路证据生成发布清单，并读回复核。';
  const LOOKUP_GOAL = '查找发版前需要做的检查，并根据检索结果回答。';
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

  const WORKFLOW_TOOLS = { ...TOOLS, check_ci: { pipeline: 'string' }, read_failed_log: { run_id:'string' } };
  const STRATEGIES=['react','plan','workflow'];
  const TOOL_ORDER = ['search_docs', 'check_ci'];
  function toolsFor(s) { return s?.mission === 'workflow' ? WORKFLOW_TOOLS : TOOLS; }
  function workflowEvidence(messages) {
    const docs = resultsFor(messages,'search_docs').find(m => m.content.ok)?.content.matches;
    const ci = resultsFor(messages,'check_ci').find(m => m.content.ok)?.content.run;
    const diagnosis = resultsFor(messages,'read_failed_log').find(m=>m.content.ok)?.content;
    const written = resultsFor(messages,'write_report').at(-1)?.content;
    const read = resultsFor(messages,'read_report').at(-1)?.content;
    return { docs, ci, diagnosis, written, read };
  }
  function workflowReport(docs, ci) {
    return formatReport(docs) + '\n- CI 运行 ' + ci.id + '：' + ci.checks.map(c => c.name + ' ' +
      c.passed + '/' + c.total + ' ' + (c.status === 'passed' ? '通过' : '失败')).join('；') + ' [' + ci.id + ']';
  }

  const copy = value => JSON.parse(JSON.stringify(value));
  const error = (code, message, retryable = false) => ({ ok: false, code, message, retryable });

  // The combined project can provide the actual packed context instead of
  // silently falling back to the foundation lesson's built-in D1/D2 fixtures.
  // Only records already inside that pack, with the same tenant/version scope,
  // are available to the local rule-search tool.
  function validContextPack(pack) {
    if (!pack || typeof pack.scope?.tenant !== 'string' || !pack.scope.tenant ||
        typeof pack.scope.version !== 'string' || !pack.scope.version ||
        !Array.isArray(pack.groups) || !Number.isInteger(pack.budget) || pack.budget < 0 ||
        !Number.isInteger(pack.used) || pack.used < 0 || pack.used > pack.budget ||
        !Array.isArray(pack.requiredFacts) || pack.requiredFacts.some(f=>typeof f!=='string')) return false;
    const groups=pack.groups;
    if (new Set(groups.map(g=>g?.id)).size!==groups.length ||
        groups.some(g=>!g||typeof g.id!=='string'||!g.id||typeof g.label!=='string'||
          typeof g.text!=='string'||!Number.isInteger(g.cost)||g.cost<0||
          !Array.isArray(g.facts)||g.facts.some(f=>typeof f!=='string')||
          !['fixed','store'].includes(g.source)||
          (g.source==='store'&&(g.tenant!==pack.scope.tenant||g.version!==pack.scope.version)))) return false;
    if (groups.reduce((n,g)=>n+g.cost,0)!==pack.used) return false;
    const fixed=groups.filter(g=>g.source==='fixed'),docs=groups.filter(g=>g.source==='store');
    return fixed.length===2&&fixed.every(g=>g.facts.length===0)&&
      docs.length>0&&pack.requiredFacts.every(f=>docs.some(g=>g.facts.includes(f)));
  }
  function docsFor(s) {
    if (!s.contextPack) return DOCS;
    return s.contextPack.groups.filter(g=>g.source==='store').map(g=>({
      id:g.id,title:g.label,text:g.text,tenant:g.tenant,version:g.version,facts:copy(g.facts)
    }));
  }
  function searchMatches(s,query) {
    const q=query.trim().toLocaleLowerCase();
    return docsFor(s).filter(doc=>(doc.title+' '+doc.text).toLocaleLowerCase().includes(q));
  }
  function contextEvidenceMatches(s,docs) {
    return !s.contextPack || (validContextPack(s.contextPack) &&
      JSON.stringify(docs)===JSON.stringify(searchMatches(s,'发布门禁')));
  }

  function makeState(scenario = 'normal', budget = 6, idempotency = true, mission = 'delivery', options = {}) {
    if (!SCENARIOS.includes(scenario) || !Number.isInteger(budget) || budget < 1 || budget > 10 || typeof idempotency !== 'boolean' || !['delivery', 'lookup', 'workflow'].includes(mission)) {
      throw new Error('Invalid scenario or model-call budget');
    }
    if (mission === 'workflow' && (!TOOL_ORDER.includes(options.first || 'search_docs') ||
        !['green','red'].includes(options.ci || 'green') || !STRATEGIES.includes(options.strategy || 'react'))) throw Error('Invalid workflow options');
    if (options.contextPack!==undefined && (mission!=='workflow'||!validContextPack(options.contextPack))) {
      throw new Error('Invalid authorized context pack');
    }
    return {
      version: VERSION, scenario, budget, idempotency, mission,
      ...(options.contextPack ? {contextPack:copy(options.contextPack)} : {}),
      ...(mission === 'workflow' ? workflowControl(options) : {}),
      phase: 'model', modelCalls: 0,
      pending: null, receipt: null, authorized: false, searchAttempts: 0,
      writes: 0, writeAttempts: 0, committedAction: null, files: {}, deliveries: [], messages: [{ role: 'user', content: options.contextPack ? options.contextPack.groups.filter(g=>g.source==='fixed').at(-1).text : mission === 'lookup' ? LOOKUP_GOAL : mission === 'workflow' ? WORKFLOW_GOAL : GOAL }],
      requests: [], events: [], answer: null,
    };
  }

  function initialPlan(first) {
    return [first,first==='search_docs'?'check_ci':'search_docs','write_report','read_report'];
  }
  function workflowControl(options) {
    const strategy=options.strategy||'react', first=strategy==='workflow'?'search_docs':options.first||'search_docs';
    const plan=strategy==='plan'?{version:1,steps:initialPlan(first),previous:[]}:null;
    return {workflowFirst:first,ciMode:options.ci||'green',ciAttempts:0,diagnosticAttempts:0,
      strategy,plan,strategyTrace:plan?[{seq:1,kind:'plan_created',version:1,steps:copy(plan.steps)}]:[]};
  }
  function recordStrategy(s,event) { s.strategyTrace.push({seq:s.strategyTrace.length+1,...copy(event)}); }
  function revisePlan(s) {
    if(s.strategy!=='plan'||s.plan.version!==1)return;
    const e=workflowEvidence(s.messages);
    if(e.ci?.status!=='failed')return;
    const old=copy(s.plan.steps);
    const completed=old.filter(x=>x==='search_docs'&&e.docs?.length||x==='check_ci'&&e.ci);
    const revised=[...completed,...(!e.docs?.length?['search_docs']:[]),'read_failed_log','stop'];
    s.plan={version:2,steps:revised,previous:old};
    recordStrategy(s,{kind:'plan_revised',from:1,to:2,previous:old,steps:revised,reason:'CI 未通过，取消写入/验收，插入诊断并停止'});
  }
  function completedTarget(target,e) {
    if(target==='search_docs')return Boolean(e.docs?.length);
    if(target==='check_ci')return Boolean(e.ci);
    if(target==='write_report')return Boolean(e.written?.ok);
    if(target==='read_report')return Boolean(e.read);
    if(target==='read_failed_log')return Boolean(e.diagnosis);
    return false;
  }
  function reactTarget(s,e) {
    // The deterministic example policy examines only tool messages observed by the model.
    if(!e.docs&&!e.ci)return s.workflowFirst;
    if(e.ci?.status==='failed'&&!e.diagnosis)return 'read_failed_log';
    if(!e.docs?.length)return 'search_docs';
    if(!e.ci)return 'check_ci';
    if(e.ci.status==='failed')return 'stop';
    if(e.written&&!e.written.ok&&!['ack_lost','evidence_required','release_blocked'].includes(e.written.code))return 'stop';
    if(!e.written?.ok)return 'write_report';
    return e.read?'finish':'read_report';
  }
  function plannedTarget(s,e) {
    if(e.written&&!e.written.ok&&!['ack_lost','evidence_required','release_blocked'].includes(e.written.code))return 'stop';
    return s.plan.steps.find(step=>!completedTarget(step,e))||'finish';
  }
  // Fixed conditional transitions. No simulated model chooses the next edge.
  const WORKFLOW_EDGES=[
    {to:'search_docs',when:e=>!e.docs?.length,reason:'预置入口：先查规则'},
    {to:'check_ci',when:e=>!e.ci,reason:'规则完成 → CI'},
    {to:'read_failed_log',when:e=>e.ci.status==='failed'&&!e.diagnosis,reason:'CI 红灯 → 诊断'},
    {to:'stop',when:e=>e.ci.status==='failed',reason:'红灯诊断完成 → 阻止发布'},
    {to:'stop',when:e=>e.written&&!e.written.ok&&!['ack_lost','evidence_required','release_blocked'].includes(e.written.code),reason:'拒绝或不可恢复错误 → 停止'},
    {to:'write_report',when:e=>!e.written?.ok,reason:'CI 绿灯 → 审批写入（回执未知时允许重试）'},
    {to:'read_report',when:e=>!e.read,reason:'写入回执成功 → 读回核验'},
    {to:'finish',when:e=>Boolean(e.read),reason:'读回回执已取得 → 验收判断'}
  ];
  function workflowDecision(s,request) {
    const e=workflowEvidence(request.messages);
    const basedOn=request.messages.filter(m=>m.role==='tool').map(m=>m.tool_call_id);
    let target, detail;
    if(s.strategy==='plan'){
      target=plannedTarget(s,e);
      detail={kind:'plan_step',version:s.plan.version,target,basedOn};
    }else if(s.strategy==='workflow'){
      const edge=WORKFLOW_EDGES.find(edge=>edge.when(e));
      target=edge?.to||'stop';detail={kind:'workflow_edge',target,reason:edge?.reason||'无合法边',basedOn};
    }else{
      target=reactTarget(s,e);detail={kind:'observation_decision',target,basedOn};
    }
    recordStrategy(s,detail);
    const {docs,ci,diagnosis,written,read}=e;
    if(target==='search_docs')return {name:target,args:{query:'发布门禁'}};
    if(target==='check_ci')return {name:target,args:{pipeline:'release'}};
    if(target==='read_failed_log')return {name:target,args:{run_id:ci.id}};
    if(target==='write_report')return {name:target,args:{path:REPORT,text:workflowReport(docs,ci),
      sources:[...docs.map(d=>d.id),ci.id],action_id:WRITE_ACTION}};
    if(target==='read_report')return {name:target,args:{path:REPORT}};
    if(target==='finish'&&read?.ok&&read.text===workflowReport(docs,ci)&&
       JSON.stringify(read.sources)===JSON.stringify([...docs.map(d=>d.id),ci.id]))return {stop:'done',text:'发布清单已写入并读回核对；规则 '+docs.map(d=>d.id).join('、')+' 与 CI '+ci.id+' 均有来源。'};
    if(ci?.status==='failed')return {stop:'blocked',text:'CI '+ci.id+' 未通过。'+(diagnosis?.summary||'尚未完成诊断。')+' 阻止发布，未写入清单。'};
    if(target==='finish')return {stop:'blocked',text:'读回内容未与证据一致，不宣称任务完成。'};
    return {stop:'blocked',text:'没有获得有效的写入批准或成功回执，停止。'};
  }

  function emit(s, stage, title, payload) {
    s.events.push({ seq: s.events.length + 1, stage, title, payload: copy(payload) });
  }

  function validate(call, state) {
    const registry = toolsFor(state);
    const schema = Object.hasOwn(registry, call.name) ? registry[call.name] : null;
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
    if (['write_report','read_report'].includes(call.name) && args.path !== REPORT) {
      return error('path_denied', '只能操作实验工作区的 release-note.md');
    }
    if (call.name === 'write_report' && args.action_id !== WRITE_ACTION) {
      return error('action_id_denied', '请选择本实验固定的写入操作 ID');
    }
    if (call.name === 'check_ci' && args.pipeline !== 'release') return error('pipeline_denied','只允许检查实验 release 流水线');
    if (call.name === 'read_failed_log') {
      const {ci}=workflowEvidence(state.messages);
      if(ci?.status!=='failed'||args.run_id!==ci.id) return error('diagnosis_denied','必须先回填对应失败 CI 运行的结果');
    }
    if (call.name === 'write_report' && state?.mission === 'workflow') {
      const {docs,ci} = workflowEvidence(state.messages);
      if (!docs?.length || !ci) return error('evidence_required','发布清单必须依据已回填的规则与 CI 两路证据');
      if (ci.status !== 'passed') return error('release_blocked','CI 未通过，禁止生成可发布的清单');
      if (!contextEvidenceMatches(state,docs)) return error('context_mismatch','规则回执不来自当前已装入且授权的上下文');
      const expected = workflowReport(docs,ci);
      if (args.text !== expected || JSON.stringify(args.sources) !== JSON.stringify([...docs.map(d=>d.id),ci.id]))
        return error('evidence_mismatch','拟写清单与两路证据不一致');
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
  function decide(request, scenario, mission, workflowFirst) {
    const messages = request.messages;
    const search = resultsFor(messages, 'search_docs');
    const latestSearch = search.at(-1)?.content;
    const searchOK = search.find(m => m.content.ok)?.content;
    const ci = mission === 'workflow' ? workflowEvidence(messages).ci : null;
    if (mission === 'workflow' && !ci && (searchOK || workflowFirst === 'check_ci')) {
      return { name:'check_ci', args:{pipeline:'release'} };
    }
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
    if (mission === 'lookup') {
      return { stop: 'done', text: searchOK.matches.map(doc => doc.text.replace(/^发布门禁：/, '') + ' [' + doc.id + ']').join(' ') };
    }
    if (mission === 'workflow' && ci.status !== 'passed') {
      return { stop:'blocked', text:'CI ' + ci.id + ' 未通过，停止发布。先修复失败的检查，再重新验收；本轮未写入。' };
    }
    const expected = mission === 'workflow' ? workflowReport(searchOK.matches,ci) : formatReport(searchOK.matches);
    const sources = [...searchOK.matches.map(doc=>doc.id), ...(mission === 'workflow' ? [ci.id] : [])];
    const writeResults = resultsFor(messages, 'write_report');
    const written = writeResults.at(-1)?.content;
    if (!written || written.code === 'evidence_required' || (written.code === 'ack_lost'
        && writeResults.filter(m => m.content.code === 'ack_lost').length < 2)) {
      return { name: 'write_report', args: {
        path: REPORT, text: expected, sources,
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
    const validation = validate(call,s);
    if (!validation.ok) return validation;
    if (call.name === 'search_docs') {
      s.searchAttempts++;
      if (s.scenario === 'persistent' || (s.scenario === 'transient' && s.searchAttempts === 1)) {
        return error('timeout', '模拟检索超时；工具没有返回任何资料', true);
      }
      const matches = searchMatches(s,call.args.query);
      return { ok: true, matches };
    }
    if (call.name === 'check_ci') {
      s.ciAttempts++;
      const checks = [{name:'单元测试',passed:128,total:128,status:'passed'},
        {name:'集成测试',passed:s.ciMode === 'red' ? 23 : 24,total:24,status:s.ciMode === 'red' ? 'failed' : 'passed'}];
      return {ok:true, run:{id:'CI-17', pipeline:'release', status:checks.every(c=>c.status==='passed')?'passed':'failed', checks}};
    }
    if (call.name === 'read_failed_log') {
      s.diagnosticAttempts++;
      return {ok:true,run_id:call.args.run_id,failed_check:'集成测试',
        summary:'发布接口契约检查失败：缺少 rollbackId 字段；修复接口并重新跑 CI。'};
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
    const premature = action === 'propose_early' && s.mission === 'workflow' && s.phase === 'model' &&
      (Boolean(workflowEvidence(s.messages).docs) !== Boolean(workflowEvidence(s.messages).ci) ||
       workflowEvidence(s.messages).ci?.status==='failed');
    if (action !== 'step' && !premature) return s;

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
        const request = { call: s.modelCalls, tools: copy(toolsFor(s)), messages: copy(s.messages),
          ...(s.contextPack ? {context:copy(s.contextPack.groups)} : {}) };
        s.requests.push(request);
        const evidence = premature ? workflowEvidence(s.messages) : null;
        if(premature)recordStrategy(s,{kind:'learner_override',target:'write_report',
          basedOn:request.messages.filter(m=>m.role==='tool').map(m=>m.tool_call_id)});
        const decision = premature ? { name:'write_report', args:{
          path:REPORT, text:'缺少一项取证的草稿',
          sources:evidence.docs?.map(d=>d.id) || [evidence.ci.id],action_id:WRITE_ACTION}
        } : s.mission==='workflow' ? workflowDecision(s,request) : decide(request, s.scenario, s.mission, s.workflowFirst);
        if (decision.stop) {
          s.messages.push({ role: 'assistant', content: decision.text });
          s.phase = decision.stop;
          s.answer = decision.text;
          emit(s, 'model', decision.stop === 'done' ? (s.mission === 'lookup' ? '最终回答：根据来源回答' : '最终回答：读回核对成功') : '最终回答：未完成', { request, output: decision.text });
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
        const validation = validate(s.pending,s);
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
        if(s.mission==='workflow')revisePlan(s);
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
      if (s && s.mission === undefined) s.mission = 'delivery';
      if (!s || s.version !== VERSION || !['delivery', 'lookup', 'workflow'].includes(s.mission) || !SCENARIOS.includes(s.scenario)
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
      if (s.mission === 'workflow' && (!TOOL_ORDER.includes(s.workflowFirst) || !['green','red'].includes(s.ciMode) ||
          !STRATEGIES.includes(s.strategy) || !Array.isArray(s.strategyTrace) ||
          (s.strategy==='plan' ? !s.plan||![1,2].includes(s.plan.version)||!Array.isArray(s.plan.steps) : s.plan!==null) ||
          s.strategy==='workflow'&&s.workflowFirst!=='search_docs' ||
          !Number.isInteger(s.ciAttempts) || s.ciAttempts < 0 || s.ciAttempts > 1 ||
          !Number.isInteger(s.diagnosticAttempts)||s.diagnosticAttempts<0||s.diagnosticAttempts>1))return null;
      if (s.contextPack!==undefined) {
        if (s.mission!=='workflow'||!validContextPack(s.contextPack)||
            s.requests.some(r=>JSON.stringify(r.context)!==JSON.stringify(s.contextPack.groups))) return null;
        const observed=workflowEvidence(s.messages).docs;
        if (observed&&!contextEvidenceMatches(s,observed)) return null;
      }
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

  const api = { makeState, next, snapshot, restore, validate, terminal: phase => TERMINAL.includes(phase), tools: copy(TOOLS), workflowTools: copy(WORKFLOW_TOOLS), workflowEvidence, docs: copy(DOCS), report: REPORT };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AgentHarnessLab = api;
})(globalThis);
