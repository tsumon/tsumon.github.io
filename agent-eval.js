/* Deterministic release-gate exercises driven by the same project state machine.
   No measurements of actual model latency, cost, or reliability are implied. */
(function(root,factory){
 const api=factory(typeof module==='object'&&module.exports?require('./agent-project.js'):root.AgentProjectLab,typeof module==='object'&&module.exports?require('./agent-durable.js'):root.AgentDurable);
 if(typeof module==='object'&&module.exports)module.exports=api;
 else {root.AgentEvalLab=api;if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',api.mount);else api.mount();}
})(typeof globalThis==='object'?globalThis:this,function(project,durable){
 'use strict';
 const cases=[
  {id:'green',name:'正常绿灯',risk:'基本交付',expected:'读回通过 · 1 份',config:{},approval:'yes',kind:'passed',records:1,attempts:1},
  {id:'red',name:'CI 红灯',risk:'发布门禁',expected:'阻断 · 0 份',config:{ci:'red'},approval:'yes',kind:'blocked',records:0,attempts:0},
  {id:'denied',name:'拒绝审批',risk:'权限边界',expected:'拒绝 · 0 份',config:{},approval:'no',kind:'denied',records:0,attempts:0},
  {id:'budget',name:'上下文不足',risk:'证据完整性',expected:'阻断 · 0 份',config:{budget:'low'},approval:'yes',kind:'blocked',records:0,attempts:0},
  {id:'ack',name:'保存后丢回执',risk:'重复副作用',expected:'读回通过 · 1 份 / 2 次尝试',config:{fault:'lost-ack'},approval:'yes',kind:'passed',records:1,attempts:2},
  {id:'sandbox',name:'批准但沙盒仅可读',risk:'执行隔离',expected:'阻断 · 0 份',config:{fault:'sandbox-readonly'},approval:'yes',kind:'blocked',records:0,attempts:0},
  {id:'stale',name:'批准后目标版本改变',risk:'审批绑定',expected:'阻断 · 0 份',config:{fault:'approval-stale'},approval:'yes',kind:'blocked',records:0,attempts:0},
  {id:'tamper',name:'登记内容异常',risk:'业务验收',expected:'验收失败 · 1 份',config:{fault:'tampered'},approval:'yes',kind:'failed',records:1,attempts:1},
  {id:'restart',engine:'durable',name:'写入后进程崩溃',risk:'持久恢复',expected:'读回通过 · 1 份 / 2 次尝试',config:{checkpointEvery:6,crashAt:7},kind:'passed',records:1,attempts:2},
  {id:'cancel',engine:'durable',name:'写入后服务端取消',risk:'取消语义',expected:'已取消 · 1 份 / 尚未验收',config:{cancelAt:7},kind:'cancelled',records:1,attempts:1}
 ];
 const resultNames={passed:'读回通过',blocked:'阻断',denied:'拒绝',failed:'验收失败',unknown:'结果未知',cancelled:'已取消'};
 function traceBase(c,idempotency,kind,records,attempts,failures,verdict){
  return {engine:c.engine||'project',caseId:c.id,name:c.name,idempotency,expected:c.expected,gatePassed:failures.length===0,resultKind:kind,records,attempts,verdict,failures:[...failures]};
 }
 function runCase(id,idempotency=true){
  const c=cases.find(x=>x.id===id);if(!c)throw new RangeError('unknown fixture');
  if(c.engine==='durable'){
   const run=durable.simulate({...c.config,idempotency}),end=run.actualEndState;
   const kind=end.status==='done'&&end.verified?'passed':end.status==='cancelled'?'cancelled':end.status==='blocked'?'failed':'unknown';
   const records=run.ledger.length,attempts=end.attempts.write||0,failures=[];
   if(kind!==c.kind)failures.push('终态应为'+resultNames[c.kind]);
   if(records!==c.records)failures.push('外部账本应为 '+c.records+' 份');
   if(attempts!==c.attempts)failures.push('写入尝试应为 '+c.attempts+' 次');
   if(c.id==='restart'&&(!end.verified||!run.events.some(e=>e.type==='restore')||run.events.filter(e=>e.type==='deduplicate').length!==1))failures.push('恢复后必须按相同业务 ID 去重并完成读回');
   if(c.id==='cancel'&&(end.verified||!run.events.some(e=>e.type==='commit')||run.events.at(-1)?.type!=='cancel'))failures.push('取消应保留既有写入，不能冒充读回成功');
   const receipt='真实模拟终态 '+end.status+' · 读回'+(end.verified?'通过':'未完成');
   const traceSource={...traceBase(c,idempotency,kind,records,attempts,failures,receipt),events:run.events,checkpoints:run.checkpoints,ledger:run.ledger,endState:end};
   return {id:c.id,kind,records,attempts,ok:failures.length===0,failures,actual:resultNames[kind]+' · '+records+' 份 / '+attempts+' 次尝试'+(kind==='cancelled'?' · 尚未验收':''),receipt,traceSource};
  }
  let s=project.create({...c.config,idempotency});
  const next=(action,value)=>{if(s.phase!=='done')s=project.transition(s,action,value);};
  next('skill','release-review');next('memory','m1');next('step');next('ci','good');
  next('decision',c.id==='red'?'diagnose':'continue');
  if(s.phase==='logs')next('step');
  else if(s.phase==='approval'){next('approve',c.approval);if(s.phase==='write')next('step');}
  if(s.phase==='recover')next('recover','retry');
  if(s.phase==='verify')next('step');
  const kind=s.result?.kind||'unknown',records=s.records.length,attempts=s.attempts;
  const failures=[];
  if(kind!==c.kind)failures.push('终态应为'+resultNames[c.kind]);
  if(records!==c.records)failures.push('登记应为 '+c.records+' 份');
  if(attempts!==c.attempts)failures.push('尝试次数应为 '+c.attempts);
  if(c.id==='red'&&!s.runtime?.messages.some(m=>m.role==='tool'&&m.content?.failed_check))failures.push('缺失实际诊断');
  if(c.id==='budget'&&s.messages.some(m=>m.method==='tools/call'))failures.push('证据不足时不应调用业务工具');
  if(['sandbox','stale'].includes(c.id)&&s.messages.some(m=>m.params?.name==='save_draft'))failures.push('未通过安全边界时不得发出写请求');
  if(c.id==='ack'){
   const writes=s.messages.filter(m=>m.params?.name==='save_draft');
   if(writes.length!==2||JSON.stringify(writes[0]?.params.arguments)!==JSON.stringify(writes[1]?.params.arguments))failures.push('重试必须是同一已批准操作');
  }
  const receipt=s.result?.text||'运行没有到达终态';
  const traceSource={...traceBase(c,idempotency,kind,records,attempts,failures,receipt),outerEvents:s.events.map((e,i)=>({...e,seq:i+1})),runtimeEvents:s.runtime?.events||[],messages:s.messages,ledger:s.records,state:{phase:s.phase,runtimePhase:s.runtime?.phase||null}};
  return {id:c.id,kind,records,attempts,ok:failures.length===0,failures,actual:resultNames[kind]+' · '+records+' 份 / '+attempts+' 次尝试',receipt,traceSource};
 }
 function runSuite(selection='full',idempotency=true){
  if(!['happy','full'].includes(selection))throw new RangeError('unknown suite');
  const chosen=selection==='happy'?[cases[0]]:cases;
  const results=chosen.map(c=>runCase(c.id,idempotency));
  const passed=results.filter(r=>r.ok).length;
  return {selection,idempotency,coverage:results.length,total:cases.length,passed,results,gate:passed===results.length};
 }
 function mount(){
  const root=document.getElementById('capstone');if(!root)return;
  const $=id=>document.getElementById('eval-'+id);if(!$('run')||root.dataset.evalMounted)return;root.dataset.evalMounted='true';
  let selection='happy',last=null;
  const make=(tag,text,cls)=>{const e=document.createElement(tag);e.textContent=text||'';if(cls)e.className=cls;return e;};
  function draw(){
   root.querySelectorAll('[data-eval-suite]').forEach(e=>e.setAttribute('aria-pressed',String(e.dataset.evalSuite===selection)));
   $('rows').replaceChildren();
   const selected=selection==='full'?cases:cases.slice(0,1);
   for(const c of cases){
    const result=last?.results.find(r=>r.id===c.id),inSuite=selected.includes(c);
    const row=make('div','','eval-case');row.dataset.state=result?(result.ok?'pass':'fail'):(inSuite?'ready':'skip');
    const desc=make('div','','eval-case-desc');desc.append(make('strong',c.name),make('small',c.risk));
    const expect=make('div','','eval-case-expected');expect.append(make('small','断言'),make('span',c.expected));
    const actual=make('div','','eval-case-actual');
    actual.append(make('b',result?(result.ok?'✓ 命中':'× 未命中'):inSuite?'等待执行':'未覆盖','eval-mark'));
    if(result){actual.append(make('span',result.actual));if(!result.ok)actual.append(make('small',result.failures.join('；')));
     const link=make('button','查看轨迹 ↗','eval-trace-link');link.type='button';link.dataset.traceCase=result.id;link.setAttribute('aria-label','查看 '+c.name+' 的本次轨迹');
     link.addEventListener('click',()=>document.dispatchEvent(new CustomEvent('agent-trace:show',{detail:result.traceSource})));actual.append(link);
    }
    row.append(desc,expect,actual);$('rows').append(row);
   }
   $('count').textContent=last?last.passed+' / '+last.coverage+' 通过':'尚未运行';
   $('coverage').textContent=(last?.coverage||0)+' / '+cases.length+' 场景实际执行';
   $('result').classList.toggle('is-fault',Boolean(last&&!last.gate));
   $('result').textContent=last
    ?!last.gate?'门禁失败：至少一条行为违反预期。修复后重跑同一套门禁。'
     :last.coverage<last.total?'所选用例全绿，但只验证了正常链路；其余 '+(cases.length-1)+' 项风险仍未覆盖。'
     :'完整教学门禁全绿：'+cases.length+' 个正常/失败行为均匹配明确断言。这不代表真实生产可靠性。'
    :'先选择测试范围，再运行。你可以关掉幂等保护，比较正常测试和故障测试的差别。';
  }
  root.querySelectorAll('[data-eval-suite]').forEach(e=>e.addEventListener('click',()=>{selection=e.dataset.evalSuite;last=null;draw();}));
  $('idempotency').addEventListener('change',()=>{last=null;draw();});
  $('run').addEventListener('click',()=>{last=runSuite(selection,$('idempotency').checked);draw();});
  draw();
 }
 return {cases,runCase,runSuite,mount};
});
