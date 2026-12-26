/* Teaching-only local tool probe, runtime milestones and recap. No external I/O. */
(function(root){
  'use strict';
  const lab=typeof module!=='undefined'&&module.exports?require('./agent-engine.js'):root.AgentHarnessLab;
  const copy=value=>JSON.parse(JSON.stringify(value));
  const failure=(code,message)=>({ok:false,code,message});
  const probeTools=['search_docs','read_report','not_registered'];
  const REPORT={path:'release-note.md',text:'发布前：单元与集成测试通过，准备回滚版本。',sources:['D1','D2']};
  function probe(tool='search_docs',value='发布门禁',type='string'){
    if(!probeTools.includes(tool)||!['string','number'].includes(type))throw Error('Invalid probe settings');
    const argument=type==='number'?Number(value):String(value);
    return {phase:'proposed',call:{id:'probe-1',name:tool,args:tool==='read_report'?{path:argument}:{query:argument}},
      validation:null,receipt:null,messages:[{role:'user',content:'读取发布资料'}]};
  }
  function probeNext(input){
    const s=copy(input);
    if(s.phase==='proposed'){
      s.validation=lab.validate(s.call);
      s.phase=s.validation.ok?'validated':'rejected';
      if(!s.validation.ok)s.receipt=copy(s.validation);
      return s;
    }
    if(s.phase==='validated'){
      const v=lab.validate(s.call);
      if(!v.ok){s.validation=v;s.receipt=v;s.phase='rejected';return s;}
      if(s.call.name==='search_docs'){
        const q=s.call.args.query.trim().toLowerCase();
        s.receipt={ok:true,matches:lab.docs.filter(d=>(d.title+' '+d.text).toLowerCase().includes(q))};
      }else if(s.call.name==='read_report')s.receipt={ok:true,...copy(REPORT)};
      else s.receipt=failure('unknown_tool','工具未注册');
      s.phase='executed';
    }else if(s.phase==='executed'||s.phase==='rejected'){
      s.messages.push({role:'tool',tool_call_id:s.call.id,name:s.call.name,content:copy(s.receipt)});
      s.phase='returned';
    }
    return s;
  }
  function startedProbe(s){return {...s,messages:[...s.messages,{role:'assistant',tool_call:copy(s.call)}]};}
  function harnessStart(scenario='ack-lost',budget=6,idempotency=true){
    return lab.makeState(scenario,budget,idempotency);
  }
  function isMilestone(s){
    return lab.terminal(s.phase)||s.phase==='approval'||s.phase==='feedback'&&
      (s.pending?.name==='write_report'||!s.receipt?.ok);
  }
  function harnessAdvance(input){
    if(lab.terminal(input.phase)||input.phase==='approval')return copy(input);
    let s=input;
    // Always advance at least one engine transition, then stop at the next material boundary.
    for(let i=0;i<64;i++){s=lab.next(s);if(isMilestone(s)) return s;}
    throw Error('Runtime made no milestone progress');
  }
  function harnessChoose(input,action){
    if(input.phase!=='approval'||!['approve','deny'].includes(action))return copy(input);
    const s=lab.next(input,action);
    return action==='approve'?lab.next(s):s;
  }
  function harnessRestore(s){
    const stored=lab.snapshot(s);
    return lab.restore(stored);
  }
  function stats(s){
    return {requests:s.modelCalls,limit:s.budget,attempts:s.writeAttempts,deliveries:s.deliveries.length,
      feedback:s.messages.filter(m=>m.role==='tool').length,phase:s.phase,status:lab.terminal(s.phase)?s.phase:'running'};
  }
  const RECAP=[
    {id:'bad-arg',prompt:'模型把查询字符串错误地输出成数字 42，应该由谁拦住？',answer:'contract',explain:'Schema 校验在工具执行之前；不合规请求应产生结构化错误，不运行工具。'},
    {id:'red-ci',prompt:'CI 返回失败，需要决定是诊断、改计划还是停止。哪一层负责下一步？',answer:'decision',explain:'决策策略确定下一动作；Harness 保证后继动作受规则、预算与授权约束。'},
    {id:'lost-ack',prompt:'写入成功，但成功回执丢失。如何避免重试产生第二份交付？',answer:'harness',explain:'稳定操作 ID 与持久幂等记录属于执行契约，不是模型靠记住一句话就能保证。'},
    {id:'old-rule',prompt:'上一场会话明确要求准备回滚版本，下一场可能还需要。哪一层按相关性取回？',answer:'memory',explain:'长期记忆保存确认的事实，检索结果再进入上下文；检查点只恢复某次运行状态。'},
    {id:'external-ci',prompt:'不同服务提供查询 CI、检索文档等工具，需要标准连接和发现。哪一层帮助接入？',answer:'mcp',explain:'MCP 定义 Host/Client/Server 间的协议与工具发现/调用，不自动授予业务权限。'},
    {id:'sandbox-denied',prompt:'人工批准了草案保存，但执行环境只能读取，谁应当阻止写入？',answer:'security',explain:'沙盒硬权限是执行边界；批准只覆盖具体业务动作，不能赋予运行环境未开放的写权限。'},
    {id:'cancel-stream',prompt:'浏览器断线后重连，服务端可能已经提交草案。应重新执行写操作吗？',answer:'durable',explain:'用持久事件序号续接客户端状态，核对真实业务账本；事件重放不是再次执行工具，断线或取消也不等于回滚。'},
    {id:'queue-pressure',prompt:'任务持续到达的速度超过 Worker 处理速度，应该盲目延长队列来避免所有拒绝吗？',answer:'resources',explain:'容量与路由是资源决策。有限队列、准入和等待超时保护系统；扩大队列可能增加等待，不能凭空增加服务能力或模型正确性。'},
    {id:'release-practice',prompt:'不同 Agent 都要复用发版清单步骤、检查表和示例。哪一层更适合沉淀？',answer:'skills',explain:'Skill 将可复用的指令/资源/脚本线索按需加载，不等于一种工具或自动执行权。'},
  ];
  const layerNames={contract:'工具契约',decision:'决策范式',harness:'Harness',security:'安全边界',durable:'持久与流式',resources:'资源与容量',memory:'Memory',mcp:'MCP',skills:'Skills'};
  function checkRecap(caseId,layer){
    const item=RECAP.find(x=>x.id===caseId);
    if(!item||!Object.hasOwn(layerNames,layer))throw Error('Unknown recap choice');
    return {correct:item.answer===layer,answer:item.answer,explain:item.explain};
  }
  const api={probe,probeNext,startedProbe,harnessStart,harnessAdvance,harnessChoose,harnessRestore,stats,recap:copy(RECAP),layerNames:copy(layerNames),checkRecap};
  if(typeof module!=='undefined'&&module.exports){module.exports=api;return;}
  root.AgentFoundations=api;
  const $=id=>document.getElementById(id);
  if(!$('tool-contract'))return;
  let toolState;
  function updateProbe(){
    toolState=startedProbe(probe($('probe-tool').value,$('probe-arg').value,$('probe-type').value));
    renderProbe();
  }
  function renderProbe(){
    const s=toolState,phase=s.phase;
    $('probe-json').textContent=JSON.stringify(s.call,null,2);
    $('probe-receipt').textContent=s.receipt?JSON.stringify(s.receipt,null,2):'暂无工具回执';
    const toolLabels={search_docs:'检索资料',read_report:'读取虚拟清单',not_registered:'未注册工具'};
    const [argName,argValue]=Object.entries(s.call.args)[0];
    $('probe-summary-request').textContent=toolLabels[s.call.name]+' · '+(argName==='path'?'路径':'查询')+'：'+String(argValue??'无效数值')+'（'+($('probe-type').value==='number'?'数字':'字符串')+'）';
    const summary=$('probe-summary-receipt'),items=$('probe-summary-results');items.replaceChildren();
    summary.classList.toggle('is-fault',Boolean(s.receipt&&!s.receipt.ok));
    if(!s.receipt)summary.textContent='工具尚未执行';
    else if(!s.receipt.ok)summary.textContent='拒绝执行：'+s.receipt.message;
    else if(s.receipt.matches){
      summary.textContent='实际检索到 '+s.receipt.matches.length+' 份资料'+(s.receipt.matches.length?'：':'。');
      for(const doc of s.receipt.matches){const li=document.createElement('li');li.textContent=doc.title+'（'+doc.id+'）：'+doc.text;items.append(li);}
    }else summary.textContent=s.receipt.text||'工具已执行';
    items.hidden=!items.children.length;
    $('probe-returned').textContent=s.messages.filter(m=>m.role==='tool').length+' 条';
    const statements={
      proposed:'请求已经产生。还没有校验，更没有运行工具。',
      validated:'Schema 和路径校验通过。现在才允许执行。',
      rejected:'校验拒绝：'+(s.receipt?.message||'参数不符合契约')+'。没有运行工具。',
      executed:s.receipt?.ok?(s.receipt.matches?'工具返回 '+s.receipt.matches.length+' 份资料，尚未回填。':'虚拟清单已读取，尚未回填。'):'工具返回错误，尚未回填。',
      returned:'真实结果已与 '+s.call.id+' 配对，进入下一轮消息历史。'
    };
    $('probe-status').textContent=statements[phase];
    $('probe-status').classList.toggle('is-fault',!s.validation?.ok&&phase!=='proposed');
    $('probe-step').textContent=({proposed:'校验请求',validated:'执行工具',rejected:'回填错误',executed:'回填结果',returned:'重新开始'})[phase];
    const target={proposed:'request',validated:'validate',rejected:'validate',executed:'execute',returned:'feedback'}[phase];
    for(const node of $('probe-flow').querySelectorAll('[data-step]')){
      const stage=node.dataset.step;
      node.classList.toggle('is-current',stage===target);
      node.classList.toggle('is-fault',stage==='validate'&&s.validation?.ok===false);
      node.classList.toggle('is-complete',stage==='request'||stage==='validate'&&s.validation?.ok===true||
        stage==='execute'&&s.receipt&&s.validation.ok||stage==='feedback'&&phase==='returned');
      node.setAttribute('aria-current',stage===target?'step':'false');
    }
  }
  $('probe-tool').addEventListener('change',()=>{
    $('probe-arg').value=$('probe-tool').value==='read_report'?'release-note.md':'发布门禁';
    $('probe-type').value='string';updateProbe();
  });
  $('probe-type').addEventListener('change',()=>{if($('probe-type').value==='number')$('probe-arg').value='42';updateProbe();});
  $('probe-arg').addEventListener('input',updateProbe);
  $('probe-step').addEventListener('click',()=>{if(toolState.phase==='returned')updateProbe();else{toolState=probeNext(toolState);renderProbe();}});
  $('probe-bad-path').addEventListener('click',()=>{$('probe-tool').value='read_report';$('probe-type').value='string';$('probe-arg').value='../private.txt';updateProbe();});
  updateProbe();

  let run,settings,restored=false;
  const experimentResults={};
  function desired(){return {scenario:$('harness-fault').value,budget:Number($('harness-budget').value),idempotency:$('harness-idempotency').checked};}
  function resetHarness(){
    const o=desired();settings=o;run=harnessStart(o.scenario,o.budget,o.idempotency);restored=false;renderHarness();
  }
  function resultLabel(s){
    switch(s.phase){
      case 'approval':return '模型已提出写入请求。框架等待你的审批，尚未写入。';
      case 'feedback':
        if(s.receipt?.code==='ack_lost')return '实际写入已发生，但成功回执丢失。先恢复检查点或回填这个故障，再决定重试。';
        if(s.receipt?.code==='approval_denied')return '你拒绝了这次写入。将拒绝回填，保留实际交付数量。';
        if(s.receipt?.deduplicated)return '幂等记录命中：复用原成功回执，这次尝试没有新增交付。';
        if(!s.receipt?.ok)return '工具返回错误：'+s.receipt?.message;
        return '工具确实写入，回执尚未回填。下一步核验。';
      case 'done':return '读回与原始资料一致。模型目标完成；实际交付 '+s.deliveries.length+' 份。';
      case 'blocked':return '任务已停止，未伪造成功。实际交付 '+s.deliveries.length+' 份。';
      case 'budget':return '预算耗尽，框架没有继续发起请求。即使有文件也不能声称已验收。';
      default:return '调整变量后开始：运行框架会在审批、错误或实际写入这些关键点停下。';
    }
  }
  function renderHarness(){
    const s=run,t=stats(s);
    $('harness-budget-value').textContent=$('harness-budget').value+' 次';
    $('harness-current').textContent='当前实验：'+({'normal':'正常','ack-lost':'回执丢失','transient':'检索首次超时','persistent':'检索持续超时'}[s.scenario])+' · '+(s.idempotency?'幂等开启':'幂等关闭')+' · '+s.budget+' 次请求预算';
    const dirty=JSON.stringify(desired())!==JSON.stringify(settings);
    $('harness-dirty').hidden=!dirty;
    $('harness-requests').textContent=t.requests+' / '+t.limit;
    $('harness-attempts').textContent=t.attempts;
    $('harness-effects').textContent=t.deliveries;
    $('harness-fill').style.width=Math.round(t.requests/t.limit*100)+'%';
    $('harness-status').textContent=resultLabel(s);
    $('harness-status').classList.toggle('is-fault',s.phase==='blocked'||s.phase==='budget'||s.receipt?.ok===false||s.writes>1);
    $('harness-advance').disabled=s.phase==='approval'||lab.terminal(s.phase)||dirty;
    $('harness-advance').textContent=s.modelCalls===0?'运行到关键点':s.phase==='feedback'?'回填并继续':'继续运行';
    const approval=s.phase==='approval'&&!dirty;
    $('harness-approve').hidden=!approval;
    $('harness-deny').hidden=!approval;
    $('harness-resume').disabled=dirty||s.modelCalls===0;
    $('harness-restored').hidden=!restored;
    $('harness-restored').textContent=restored?'已序列化并恢复当前检查点；未新增任何执行或写入。':'';
    const phase=s.phase==='approval'?'approval':s.phase==='feedback'?'receipt':lab.terminal(s.phase)?'verify':'request';
    for(const node of $('harness-flow').querySelectorAll('[data-phase]')){
      node.classList.toggle('is-current',node.dataset.phase===phase);
      node.classList.toggle('is-fault',node.dataset.phase==='receipt'&&s.receipt?.ok===false||node.dataset.phase==='verify'&&s.phase!=='done'&&lab.terminal(s.phase));
    }
    $('harness-delivery-drawing').replaceChildren(...s.deliveries.map((d,i)=>{
      const slip=document.createElement('span');slip.className='delivery-stamp'+(i?' duplicate':'');slip.textContent=d.id;return slip;
    }));
    if(!s.deliveries.length)$('harness-delivery-drawing').textContent='尚无交付登记';
    $('harness-events').replaceChildren(...s.events.slice(-5).map(e=>{
      const p=document.createElement('li');p.textContent=e.seq+' · '+e.title;return p;
    }));
    if(s.phase==='done'&&s.scenario==='ack-lost'&&s.writeAttempts===2){
      const pair=experimentResults[s.budget]||={};pair[s.idempotency?'on':'off']=stats(s);
    }
    const compared=experimentResults[s.budget]||{};
    for(const mode of ['off','on']){
      const v=compared[mode];
      $('harness-compare-'+mode).textContent=v?v.attempts+' 次尝试 / '+v.deliveries+' 份交付':'尚未完成此组';
    }
    $('harness-compare-note').textContent=compared.off&&compared.on?'真实对照：两组均尝试两次，关闭幂等多登记一份。':'用相同预算分别运行开/关幂等并批准两次，完成后才显示实际对照。';
    $('harness-raw').textContent=JSON.stringify({phase:s.phase,latest:s.events.at(-1)||null,pending:s.pending,
      receipt:s.receipt,deliveries:s.deliveries},null,2);
  }
  for(const field of ['harness-fault','harness-budget','harness-idempotency'])$(field).addEventListener('input',renderHarness);
  $('harness-reset').addEventListener('click',resetHarness);
  $('harness-advance').addEventListener('click',()=>{run=harnessAdvance(run);restored=false;renderHarness();});
  for(const action of ['approve','deny'])$('harness-'+action).addEventListener('click',()=>{
    run=harnessChoose(run,action);restored=false;renderHarness();$('harness-advance').focus({preventScroll:true});
  });
  $('harness-resume').addEventListener('click',()=>{
    const recovered=harnessRestore(run);
    if(recovered){run=recovered;restored=true;renderHarness();}
  });
  resetHarness();

  let current=RECAP[0],answered=new Set();
  function nextRecap(){
    current=RECAP[(RECAP.indexOf(current)+1)%RECAP.length];
    $('recap-prompt').textContent=current.prompt;
    $('recap-feedback').textContent='选一个最直接负责这项机制的层。';
    $('recap-feedback').className='lab-result';
    for(const button of $('recap-choices').querySelectorAll('button'))button.setAttribute('aria-pressed','false');
  }
  $('recap-prompt').textContent=current.prompt;
  $('recap-choices').addEventListener('click',event=>{
    const button=event.target.closest('[data-layer]');if(!button)return;
    const result=checkRecap(current.id,button.dataset.layer);
    for(const b of $('recap-choices').querySelectorAll('button'))b.setAttribute('aria-pressed',String(b===button));
    $('recap-feedback').textContent=(result.correct?'正确。':'更准确的是 '+layerNames[result.answer]+'。')+result.explain;
    $('recap-feedback').className='lab-result '+(result.correct?'is-success':'is-fault');
    if(result.correct)answered.add(current.id);
    $('recap-progress').textContent='已答对 '+answered.size+' / '+RECAP.length+' 个场景';
  });
  $('recap-next').addEventListener('click',nextRecap);
})(globalThis);
