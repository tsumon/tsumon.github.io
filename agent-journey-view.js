(function(){
  'use strict';
  const query=new URLSearchParams(location.search);
  if(['loop','approval','retry'].includes(query.get('lesson')))return;
  const J=window.AgentJourneyEngine,$=id=>document.getElementById(id);
  const key='visible-llm-agent-journey-v1', resumeKey=key+'-resume';
  const names=J.names;
  const modeNames={react:'ReAct',plan:'Plan-and-Execute',workflow:'Workflow'};
  const control={react:'模型根据观察选下一步',plan:'规划器先定步骤，执行器推进',workflow:'开发者定义节点与条件边'};
  const caseNames={normal:'正常发布','ci-failed':'CI 红灯','ack-lost':'丢回执 · 幂等开启','ack-lost-unsafe':'丢回执 · 幂等关闭'};
  let s,restored=false,storageOK=true;
  try{
    s=J.restore(sessionStorage.getItem(key));
    restored=Boolean(s&&sessionStorage.getItem(resumeKey));
    sessionStorage.removeItem(resumeKey);
  }catch{storageOK=false;}
  s=s||J.start();
  let chosenRound=null;
  function save(){try{sessionStorage.setItem(key,JSON.stringify(s));storageOK=true;}catch{storageOK=false;}}
  const name=tool=>names[tool]||tool||'下一步';
  function receiptText(tool,content){
    if(!content)return '尚无回执';
    if(!content.ok)return content.message||content.code;
    if(tool==='search_docs')return content.matches.length+' 条发布规则 '+content.matches.map(x=>'['+x.id+']').join(' ');
    if(tool==='check_ci')return content.run.checks.map(c=>c.name+' '+c.passed+'/'+c.total).join(' · ')+' ['+content.run.id+']';
    if(tool==='read_failed_log')return content.summary;
    if(tool==='write_report')return content.deduplicated?'复用原成功回执，未再次写入':'已生成交付登记 '+content.delivery_id;
    if(tool==='read_report')return '已读回 '+content.path+'，来源 '+content.sources.join('、');
    return '工具已返回';
  }
  function pendingLabel(p){
    if(!p)return '';
    if(p.name==='search_docs')return p.name+'("'+p.args.query+'")';
    if(p.name==='check_ci')return p.name+'("'+p.args.pipeline+'")';
    if(p.name==='read_failed_log')return p.name+'("'+p.args.run_id+'")';
    return p.name+'("'+p.args.path+'")';
  }
  function view(){
    const r=s.runtime,f=J.facts(s),p=r.pending,last=f.last;
    const v={title:'',body:'',button:'下一步',action:'step',secondary:'',secondaryAction:'',
      active:'model',edge:'none',route:'',model:'提出行动',host:'管理执行',tool:'真实本地工具',
      error:false,answer:'',artifacts:f.writes>0,approve:false,chooseCase:false,chooseFault:false};
    if(s.beat==='ready')Object.assign(v,{
      title:s.strategy==='plan'?'先列出计划，再逐项执行。':s.strategy==='workflow'?'先定义路线，再按条件运行。':'一个任务，多轮观察与行动。',
      body:'查发布规则、检查 CI、经审批写入，最后读回核验。三种方式使用相同的证据和工具。',
      button:'开始实验'});
    if(s.beat==='chooseCase')Object.assign(v,{title:'选择这次的实验情境。',body:'同一任务、同一工具，只改变实际故障。',button:'',chooseCase:true,secondary:'返回',secondaryAction:'back'});
    if(s.beat==='chooseOrder')Object.assign(v,{
      title:s.strategy==='workflow'?'固定流程从查规则开始。':'先看哪一路证据？',
      body:s.strategy==='plan'?'选择取证顺序，确认这份计划，再启动执行器。':s.strategy==='workflow'?'此模式由预置的规则 → CI → 条件分支决定，不能任意插入节点。':'你可以决定先查规则，或先看 CI 的实际状态。',
      button:s.strategy==='workflow'?'按既定路线开始':'先查发布规则',action:'search_docs',
      secondary:s.strategy==='workflow'?'':'先看 CI',secondaryAction:'check_ci',chooseFault:true});
    if(s.beat==='request'){
      const isPremature=p.name==='write_report'&&r.strategyTrace.at(-1)?.kind==='learner_override';
      const actor=s.strategy==='workflow'?'流程':s.strategy==='plan'?'执行器':'模型';
      Object.assign(v,{title:isPremature?'尝试缺少证据的写入请求。':actor+'提出：'+name(p.name)+'。',
        body:isPremature?'运行框架会检查证据门禁，尚未执行写入。':'请求 '+pendingLabel(p)+'；工具还未执行。',
        button:p.name==='write_report'?'让框架检查': '校验并执行',active:'host',edge:'request',route:name(p.name),
        model:'已发出请求',host:'校验输入',tool:'尚未执行'});
    }
    if(s.beat==='approval')Object.assign(v,{
      title:f.writes?'是否批准同一操作的重试？':'两路证据齐全，清单等待审批。',
      body:f.writes?'沿用原 action_id。批准后，幂等契约决定是否产生重复副作用。':'运行框架已校验规则、CI 和拟写内容，只有你同意才能写入。',
      button:f.writes?'批准重试':'批准写入',action:'approve',secondary:'拒绝',secondaryAction:'deny',approve:true,
      active:'host',edge:'approve',model:'提出写入',host:'等待批准',tool:f.writes?'已有交付':'尚未写入',
      answer:'拟写依据：'+p.args.sources.join(' · ')});
    if(s.beat==='rejected')Object.assign(v,{
      title:'框架拦住了不合规的写入。',
      body:r.receipt.message+'。工具没有执行。',button:'回填错误，继续检查',
      active:'host',edge:'return',route:'拒绝回填',error:true,model:'请求不完整',host:'校验拒绝',tool:'没有执行'});
    if(s.beat==='tool'){
      const content=r.receipt,tool=p.name;
      const ciRed=tool==='check_ci'&&content.run?.status==='failed';
      const repeat=tool==='write_report'&&content.deduplicated;
      Object.assign(v,{
        title:tool==='search_docs'?'工具找到了 '+content.matches.length+' 条规则。':
          ciRed?'CI 返回了红灯。':tool==='check_ci'?'CI 的检查全部通过。':tool==='read_failed_log'?'查到了失败的具体原因。':
          tool==='write_report'?(repeat?'复用了原回执，没有再写。':f.writes>1?'再次执行，多了一份交付。':'报告真实写入了。'):'已经读回真实文件。',
        body:receiptText(tool,content)+'。结果还没回填，决策者暂时看不到。',
        button:'把结果回填',active:'tool',edge:'execute',route:name(tool),error:ciRed||f.writes>1,
        model:'尚未收到结果',host:'已校验并执行',tool:ciRed?'CI 未通过':tool==='write_report'?'交付 '+f.writes+' 份':'工具返回'});
    }
    if(s.beat==='lost')Object.assign(v,{
      title:'回执丢了，但写入已经发生。',
      body:'实验中已有 '+f.writes+' 份交付，框架尚未把故障回填。这不等于写入失败。',
      button:'回填故障，准备重试',active:'tool',edge:'return',route:'回执丢失',error:true,
      model:'结果未知',host:'捕获超时',tool:'已产生交付'});
    if(s.beat==='refused')Object.assign(v,{
      title:f.writes?'拒绝本次重试。':'拒绝写入，实际保存 0 份。',
      body:f.writes?'保留已发生的 '+f.writes+' 份，不再次执行。':'框架会将拒绝回填给决策者，不能假报交付。',
      button:'返回拒绝结果',active:'host',edge:'return',route:'拒绝回填',model:'等待结果',host:'拒绝写入',tool:'未执行本次'});
    if(s.beat==='returned'){
      Object.assign(v,{active:'model',edge:'return',route:'框架回填',model:'收到真实结果',host:'配对并回填',tool:'回执已返回'});
      if(f.ci?.status==='failed'&&!f.diagnosis){
        const planWait=s.strategy==='plan'&&f.missing;
        const reason=s.strategy==='react'?'新观察改变了下一动作。':s.strategy==='plan'?'原计划不再成立，已取消写入与验收，加入诊断。':'命中预设失败分支，必须诊断并阻断。';
        Object.assign(v,{title:'CI 未通过，下一步怎么办？',body:reason,button:planWait?'先补发布规则':'查看失败原因',
          secondary:s.strategy==='workflow'?'试着绕过':'继续写清单',secondaryAction:'early',error:true});
      }else if(f.missing){
        Object.assign(v,{
          title:'已回填 '+(f.docs?'发布规则':'CI 状态')+'，还缺另一份依据。',
          body:s.strategy==='react'?'现在根据已有观察选择下一步。':s.strategy==='plan'?'按执行计划推进尚未完成的取证。':'沿预置边进入下一项检查。',
          button:'继续'+name(f.missing),secondary:f.returned===1?(s.strategy==='workflow'?'试着绕过':'直接写清单'):'',secondaryAction:'early'});
      }else if(f.ci?.status==='failed'){
        Object.assign(v,{title:'诊断结果已回填，发布必须停止。',body:f.diagnosis.summary,
          button:'确认阻断',active:'model',error:true});
      }else if(last?.name==='read_report'){
        Object.assign(v,{title:'读回结果已经进入消息历史。',body:'对照实际文件与两路证据；只有一致才能完成验收。',button:'完成核验'});
      }else if(last?.name==='write_report'&&last.content.ok){
        Object.assign(v,{title:'写入回执已回填，还没验收。',body:'下一轮必须读回真实文件，而不是根据模型的自述判断成功。',button:'读回核验'});
      }else {
        Object.assign(v,{title:'两路证据都已回填，可以拟订清单。',body:receiptText('check_ci',{ok:true,run:f.ci})+'；已找到 '+f.docs.length+' 条发布规则。',
          button:'拟订清单'});
      }
    }
    if(s.beat==='done'){
      const blocked=r.phase!=='done';
      const others=J.strategies.filter(m=>m!==s.strategy&&!s.comparison[s.caseName]?.[m]);
      Object.assign(v,{title:blocked?(f.ci?.status==='failed'?'诊断完成，发布被正确阻断。':'任务停止，结果如实保留。'):
        f.writes>1?'读回通过，却有重复交付。':'经过多轮执行，清单已核验。',
        body:blocked?r.answer:
          '实际返回 '+f.returned+' 次工具结果，登记 '+f.writes+' 份；内容经读回确证。',
        button:others.length?'对比 '+modeNames[others[0]]:'查看对照结果',action:others.length?'mode:'+others[0]:'compare',
        active:'model',model:blocked?'如实报告停止':'已验收',host:blocked?'保留证据':'完成核对',tool:f.writes+' 份交付',
        error:blocked||f.writes>1,answer:s.strategy==='react'?'ReAct：依据每轮观察再选择行动。':
          s.strategy==='plan'?'Plan-and-Execute：计划先行，失败观察可触发计划修订。':'Workflow：实际路径由预设条件边决定。'});
    }
    return v;
  }
  function pulse(edge,error){
    const layer=$('packetLayer');layer.replaceChildren();
    if(edge==='none'||error&&edge==='return'||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const path=$('diagram').querySelector('[data-route="'+edge+'"]');if(!path)return;
    const ns='http://www.w3.org/2000/svg',dot=document.createElementNS(ns,'circle'),motion=document.createElementNS(ns,'animateMotion');
    dot.setAttribute('r','6');dot.setAttribute('class','packet'+(error?' error':''));
    motion.setAttribute('path',path.getAttribute('d'));motion.setAttribute('begin','indefinite');
    motion.setAttribute('dur',edge==='return'?'.85s':'.52s');motion.setAttribute('fill','freeze');
    dot.append(motion);layer.append(dot);if(motion.beginElement)motion.beginElement();
  }
  function graph(v,animate){
    const r=s.runtime,f=J.facts(s),d=$('diagram');
    d.hidden=s.strategy!=='react';
    $('planStage').hidden=s.strategy!=='plan';
    $('workflowStage').hidden=s.strategy!=='workflow';
    d.dataset.active=v.active;d.dataset.edge=v.edge;d.dataset.error=String(v.error);d.dataset.artifacts=String(v.artifacts);
    $('modelLabel').textContent='模型';$('modelState').textContent=v.model;$('hostState').textContent=v.host;$('toolState').textContent=v.tool;
    $('routeLabel').hidden=!v.route;$('routeLabel').textContent=v.route;$('approvalNode').hidden=!v.approve;
    $('artifactRow').hidden=!v.artifacts;
    $('artifactRow').replaceChildren(...r.deliveries.map((item,i)=>{const part=document.createElement('i');part.className=i?'duplicate':'';part.title=item.id;return part;}),document.createTextNode(' '+f.writes+' 份'));
    if(animate&&s.strategy==='react')pulse(v.edge,v.error);else $('packetLayer').replaceChildren();
    if(s.strategy==='plan'){
      const stage=$('planStage'),plan=r.plan;
      stage.dataset.focus=s.beat==='ready'||s.beat==='chooseOrder'||s.beat==='chooseCase'?'planner':'executor';
      stage.classList.toggle('is-replanned',plan.version>1);
      $('planVersion').textContent='v'+plan.version;
      $('planRevision').hidden=plan.version===1;
      $('planRevision').textContent=plan.version>1?'v1 → v2 · 取消写入和验收，插入失败诊断':'';
      $('plannerState').textContent=plan.version>1?'已根据 CI 重规划':'已给出步骤';
      $('executorState').textContent=s.beat==='approval'?'等待你批准':r.pending?name(r.pending.name):s.beat==='done'?'报告结果':'按步骤调工具';
      const firstUnfinished=f.slots.find(a=>a.status==='waiting');
      $('planList').replaceChildren(...f.slots.map(slot=>{
        const li=document.createElement('li'),icon=document.createElement('i'),span=document.createElement('span');
        const current=slot.status==='current'||!f.active&&slot===firstUnfinished;
        li.className=slot.status==='complete'?'is-done':slot.status==='failed'?'is-failed':current?'is-active':'';
        icon.textContent=slot.status==='complete'?'✓':slot.status==='failed'?'×':current?'→':'·';
        span.textContent=name(slot.name);li.append(icon,span);return li;
      }));
    }
    if(s.strategy==='workflow'){
      const stage=$('workflowStage'),last=r.strategyTrace.findLast(e=>e.kind==='workflow_edge');
      const visited=new Set(r.strategyTrace.filter(e=>e.kind==='workflow_edge').map(e=>e.target));
      const active=r.pending?.name||(s.beat==='returned'&&f.last?.name==='check_ci'?'decision':last?.target);
      const branch=f.ci?.status==='failed'?'red':f.ci?.status==='passed'?'green':'none';
      stage.dataset.branch=branch;
      for(const node of stage.querySelectorAll('[data-wf-node]')){
        const key=node.dataset.wfNode,slot=f.slots.find(x=>x.name===key);
        const completed=slot?.status==='complete'||key==='decision'&&branch!=='none';
        node.classList.toggle('complete',Boolean(completed));
        node.classList.toggle('failed',slot?.status==='failed'||key==='decision'&&branch==='red'||key==='stop'&&s.beat==='done'&&r.phase!=='done');
        node.classList.toggle('active',active===key||last?.target==='finish'&&key==='read_report');
      }
      for(const path of stage.querySelectorAll('[data-wf-edge]')){
        const key=path.dataset.wfEdge;
        const yes=key==='green'||key==='green-end',no=key==='red'||key==='red-end';
        const seen=key==='rules-ci'&&visited.has('check_ci')||key==='ci-decision'&&Boolean(f.ci)||
          key==='green'&&visited.has('write_report')||key==='green-end'&&visited.has('read_report')||
          key==='red'&&visited.has('read_failed_log')||key==='red-end'&&visited.has('stop')&&branch==='red';
        path.classList.toggle('seen',Boolean(seen));
        path.classList.toggle('selected',Boolean(seen)&&!(no&&branch==='red'));
        path.classList.toggle('blocked',Boolean(seen&&no&&branch==='red'));
      }
    }
    const trail=$('roundHistory');
    trail.hidden=s.strategy!=='react'||!f.returned;
    trail.replaceChildren(...r.messages.filter(m=>m.role==='tool').map((m,index)=>{
      const span=document.createElement('span');
      const failed=m.content.ok===false||m.name==='check_ci'&&m.content.run?.status==='failed';
      span.className=failed?'failed':'done';span.textContent=String(index+1).padStart(2,'0')+' '+name(m.name)+' '+(failed?'×':'✓');
      return span;
    }));
  }
  function renderComparison(){
    const results=s.comparison[s.caseName]||{},grid=$('comparisonGrid');
    $('runComparison').hidden=!Object.keys(results).length;
    $('compareNewCase').hidden=J.strategies.some(mode=>!results[mode]);
    grid.replaceChildren(...J.strategies.map(mode=>{
      const item=results[mode],card=document.createElement('div'),title=document.createElement('b'),line=document.createElement('span'),detail=document.createElement('span');
      card.className='comparison-record';title.textContent=modeNames[mode];
      line.textContent=item?'实际回填 '+item.toolResults+' 次 · 登记 '+item.writes+' 份':'尚未运行';
      detail.textContent=item?(item.phase==='done'?'已核验':'已阻断')+' · '+(item.planRevision?('计划 v'+item.planRevision):mode==='workflow'?'预置条件分支':'逐轮观察')+' · '+name(item.first):'';
      card.append(title,line,detail);return card;
    }));
  }
  function render(animate=false){
    const v=view(),r=s.runtime,f=J.facts(s);
    $('lessonNumber').textContent='一个完整任务';
    $('lessonTitle').replaceChildren(document.createTextNode('同一个任务，'),Object.assign(document.createElement('em'),{textContent:'三种做法。'}));
    $('lessonTask').replaceChildren(document.createTextNode('核对发布规则与 CI，'),Object.assign(document.createElement('q'),{textContent:'生成一份可核验的发布清单。'}));
    $('modeControl').textContent='控制权 · '+control[s.strategy];
    $('roundText').textContent=f.round?'第 '+f.round+' 轮 · '+name(r.pending?.name||f.last?.name):'取证 → 写入 → 核验';
    const modeAllowed=['ready','chooseOrder','chooseCase','done'].includes(s.beat);
    for(const button of $('modeTabs').querySelectorAll('[data-strategy]')){
      button.setAttribute('aria-pressed',String(button.dataset.strategy===s.strategy));
      button.disabled=!modeAllowed;
    }
    graph(v,animate);
    $('beatTitle').textContent=v.title;$('beatBody').textContent=v.body;$('beatTitle').parentElement.classList.toggle('has-error',v.error);
    $('answerPreview').hidden=!v.answer;$('answerPreview').textContent=v.answer;
    $('lessonStep').hidden=!v.button;$('lessonStep').replaceChildren(document.createTextNode(v.button),Object.assign(document.createElement('span'),{textContent:'→',ariaHidden:'true'}));
    $('lessonDeny').hidden=!v.secondary;$('lessonDeny').textContent=v.secondary;
    $('faultChoice').hidden=!v.chooseFault;$('caseOptions').hidden=!v.chooseCase;
    $('lessonReset').hidden=s.beat==='ready';
    $('reloadCheckpoint').hidden=!storageOK||!r.modelCalls||s.beat==='done';
    $('resumeStatus').hidden=!restored;$('resumeStatus').textContent=restored?'已从检查点恢复，未重跑':'';
    const completed=J.strategies.filter(mode=>s.comparison[s.caseName]?.[mode]).length;
    $('progressText').textContent=caseNames[s.caseName]+(s.beat==='done'?' · 已完成 '+completed+'/3 种模式':
      f.round?' · 已回填 '+f.returned+' 次':' · 尚未调用');
    $('progressDots').replaceChildren(...Array.from({length:Math.max(4,f.round)},(_,i)=>Object.assign(document.createElement('i'),{className:i<f.returned?'is-done':i===f.returned?'is-current':''})));
    $('miniState').hidden=!f.returned;
    $('miniStateLabel').textContent='短期状态 · '+f.returned+' 条工具消息';
    const summaries=r.messages.filter(m=>m.role==='tool').map(m=>{
      const p=document.createElement('p');p.textContent=m.tool_call_id+' · '+receiptText(m.name,m.content);return p;
    });
    $('miniStateContents').replaceChildren(...summaries);
    $('deepSummary').textContent='调度请求 '+r.modelCalls+' 次 · 结果回填 '+f.returned+' 次 · 实际交付 '+f.writes+' 份 · 预算 '+r.budget+' 步。';
    $('deepMessages').textContent=JSON.stringify(r.messages,null,2);
    $('deepEvents').textContent=JSON.stringify(r.events,null,2);
    $('strategyTrace').textContent=JSON.stringify({strategy:r.strategy,plan:r.plan,decisions:r.strategyTrace},null,2);
    renderComparison();
  }
  function restart(mode=s.strategy,caseName=s.caseName,beat='ready'){
    s=J.start(caseName,'search_docs',beat,mode,s.comparison);
    restored=false;$('miniState').open=false;save();render();
  }
  function dispatch(action){
    if(action.startsWith('mode:')){restart(action.split(':')[1]);return;}
    if(action==='newcase'){restart(s.strategy,s.caseName,'chooseCase');return;}
    if(action==='compare'){
      const target=$('comparisonTitle');
      target.focus({preventScroll:true});
      target.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
      return;
    }
    s=J.next(s,action);restored=false;save();render(true);
  }
  $('lessonStep').addEventListener('click',()=>dispatch(view().action));
  $('lessonDeny').addEventListener('click',()=>{dispatch(view().secondaryAction);if(!$('lessonStep').hidden)$('lessonStep').focus({preventScroll:true});});
  $('faultChoice').addEventListener('click',()=>{dispatch('case');$('caseOptions').querySelector('button').focus({preventScroll:true});});
  $('caseOptions').addEventListener('click',e=>{const b=e.target.closest('[data-case]');if(b){dispatch(b.dataset.case);$('lessonStep').focus({preventScroll:true});}});
  $('modeTabs').addEventListener('click',e=>{const b=e.target.closest('[data-strategy]');if(b&&!b.disabled&&b.dataset.strategy!==s.strategy)restart(b.dataset.strategy,s.caseName);});
  $('compareNewCase').addEventListener('click',()=>{
    restart(s.strategy,s.caseName,'chooseCase');
    $('lab').scrollIntoView({block:'start'});
    $('caseOptions').querySelector('button').focus({preventScroll:true});
  });
  $('lessonReset').addEventListener('click',()=>restart());
  $('reloadCheckpoint').addEventListener('click',()=>{save();if(storageOK){try{sessionStorage.setItem(resumeKey,'1');location.reload();}catch{storageOK=false;render();}}});
  for(const b of document.querySelectorAll('[data-lesson]'))b.addEventListener('click',()=>{
    const url=new URL(location.href);url.searchParams.set('lesson',b.dataset.lesson);url.hash='lab';location.assign(url);
  });
  $('themeBtn').addEventListener('click',()=>{
    const theme=document.documentElement.dataset.theme==='dark'?'light':'dark';document.documentElement.dataset.theme=theme;
    try{localStorage.setItem('theme',theme);}catch{}
  });
  render();
})();
