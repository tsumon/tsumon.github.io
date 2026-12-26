(function () {
  'use strict';
  const lessonParam = new URLSearchParams(location.search).get('lesson');
  if (!['loop','approval','retry'].includes(lessonParam)) return;
  for (const id of ['modeTabs','roundCaption','strategyTraceDetails','runComparison']) document.getElementById(id).hidden=true;
  const guide = window.AgentGuideEngine;
  const $ = id => document.getElementById(id);
  const key = 'visible-llm-agent-guide-v1';
  let g;
  try { g = guide.restore(sessionStorage.getItem(key)); } catch {}
  g = g?.scene===lessonParam ? g : guide.make(lessonParam);
  const diagram = $('diagram');
  const sceneMeta = {
    loop: ['第一课 / 3','模型会想，','谁来做？','给 Agent 一个任务：','发版前要做哪些检查？'],
    approval: ['第二课 / 3','它想写入，','你说了算。','继续刚才的任务：','把发布门禁写成报告。'],
    retry: ['第三课 / 3','已经写入，','却没有回信。','注入一次真实状态故障：','写入成功，回执丢失。'],
  };
  function save() { try { sessionStorage.setItem(key, JSON.stringify(g)); } catch {} }
  // This is a view of runtime facts, not an independent animation script.
  function view() {
    const r = g.runtime;
    const match = r.messages.find(m => m.role === 'tool' && m.name === 'search_docs' && m.content.ok);
    const cited = match?.content.matches.length || r.receipt?.matches?.length || 0;
    const writes = r.deliveries.length;
    const v = {
      title:'', body:'', button:'下一步', active:'model', edge:'none', route:'',
      model:'提出行动', host:'管理执行', tool:'读取真实资料', error:false,
      approve:false, artifacts:false, answer:'', outcome:false,
    };
    if (g.scene === 'loop') {
      if (g.beat === 'ready') Object.assign(v,{ title:'先从一个请求开始。',body:'模型可以提出查资料的请求，但不能自己执行它。',button:'开始演示' });
      if (g.beat === 'request') Object.assign(v,{title:'模型只是提出了请求。',body:'工具还没执行，模型也不知道任何检索结果。',button:'让框架执行',active:'host',edge:'request',route:'检索请求', model:'发出请求',host:'待校验',tool:'还未执行'});
      if (g.beat === 'tool') Object.assign(v,{title:'工具真的找到了 '+cited+' 条资料。',body:'它们还在工具回执里，模型暂时看不到。',button:'把结果送回',active:'tool',edge:'execute',route:'执行检索',model:'尚未收到结果',host:'已校验',tool:'找到 '+cited+' 条'});
      if (g.beat === 'returned') Object.assign(v,{title:'现在，模型收到真实资料。',body:'框架把回执与原调用配对，加入模型的下一轮输入。',button:'让模型回答',active:'model',edge:'return',route:'框架回填',model:'收到 '+cited+' 条',host:'回填成功',tool:'检索完成'});
      if (g.beat === 'done') Object.assign(v,{title:'它有依据了，不靠猜。',body:'答案来自刚刚回填的真实检索结果。',button:'下一课：写入审批',model:'根据资料回答',host:'任务完成',tool:'检索完成',answer:r.answer,outcome:true});
      return v;
    }
    const retry = g.scene === 'retry';
    v.model='已获得 '+cited+' 条';
    v.tool='准备写报告';
    v.host='管理写入';
    v.artifacts=writes > 0;
    if (g.beat === 'ready') Object.assign(v, retry ? {
      title:'如果做成了，却没收到回执？',
      body:g.protection ? '现在启用幂等保护，用同一次操作的回执去重。' : '这一组关闭幂等保护，看看重试会发生什么。',
      button:'开始这组实验',tool:'等待写入'
    } : {
      title:'查到资料后，还要写入。',
      body:'写入会改变状态，不能像只读检索一样直接运行。',
      button:'发出写入请求',tool:'等待写入'
    });
    if (g.beat === 'approval' || g.beat === 'retryApproval') {
      const again = g.beat === 'retryApproval';
      Object.assign(v,{
        title:again?'还是同一个操作，要重试吗？':'允许模型写入这份报告吗？',
        body:again?'重试仍需你批准；相同操作会不会重复登记，取决于幂等契约。':'写入有副作用，框架必须等待你的明确决定。',
        button:again?'批准重试':'批准写入',active:'host',edge:'approve',approve:true,
        model:again?'请求重试':'请求写入',host:'等待批准',tool:again?'等待再次执行':'尚未写入'
      });
    }
    if (g.beat === 'written') Object.assign(v,{title:'报告写好了，模型还不知情。',body:'工具执行成功，回执尚未进入模型的消息历史。',button:'把回执送回',active:'tool',edge:'execute',route:'执行写入',model:'尚未收到回执',host:'已批准',tool:'写入成功'});
    if (g.beat === 'returned') Object.assign(v,{title:'模型收到成功回执。',body:'但还需要读回文件，核对它是否真的符合预期。',button:'读回并核对',active:'model',edge:'return',route:'回执回填',model:'收到回执',host:'回填成功',tool:'已写入'});
    if (g.beat === 'lost') Object.assign(v,{title:'回执丢了，但写入成功。',body:'实验里已登记 '+writes+' 份，模型却还没收到结果。',button:'准备重试',active:'tool',edge:'return',route:'回执丢失',error:true,model:'结果未知',host:'捕获超时',tool:'已经写入'});
    if (g.beat === 'retryResult') Object.assign(v,{
      title:writes>1?'重试真的多写了一份。':'重试了，但没有再写。',
      body:writes>1?'同一个操作再次执行，实际产生了 '+writes+' 份交付。':'幂等键命中，返回原成功回执，实际仍只有 '+writes+' 份。',
      button:'回填并验收',active:'tool',edge:'execute',route:writes>1?'再次写入':'复用回执',error:writes>1,model:'等待回执',host:'已批准',tool:writes>1?'重复登记':'原回执复用'
    });
    if (g.beat === 'refused') Object.assign(v,{
      title:writes?'本次不再写入。':'你拒绝后，工具没有写入。',
      body:writes?'之前已产生的 '+writes+' 份仍保留；这次拒绝会被回填。':'框架把拒绝回填给模型，不会偷偷执行工具。',
      button:'返回拒绝结果',active:'host',edge:'return',route:'拒绝回填',model:'等待结果',host:'拒绝写入',tool:writes?'原交付保留':'零写入'
    });
    if (g.beat === 'done') {
      if (r.phase !== 'done') Object.assign(v,{title:'任务未完成。',body:'框架如实报告停止，实际交付 '+writes+' 份。',button:'再试一次',active:'model',model:'停止执行',host:'保留证据',tool:writes?'已有交付':'零写入',outcome:true});
      else if (!retry) Object.assign(v,{title:'写入并读回，才算完成。',body:'工具返回的文本与原资料相符。实际交付 '+writes+' 份。',button:'下一课：回执丢失',model:'已核对',host:'验收完成',tool:'读回一致',outcome:true});
      else if (!g.protection) Object.assign(v,{title:'读回通过，却有重复交付。',body:'相同动作实际登记 '+writes+' 份。内容正确不代表副作用只有一次。',button:'开启幂等，再试一次',active:'tool',error:true,model:'读回通过',host:'未去重',tool:'重复登记',outcome:true});
      else Object.assign(v,{title:'同样重试，只登记 '+writes+' 份。',body:'框架复用同一操作的回执，不再追加交付记录。',button:'从头再看',model:'读回通过',host:'幂等保护',tool:'读回一致',outcome:true,
        answer:Number.isInteger(g.comparison.off)&&Number.isInteger(g.comparison.on)?'这两组实测：无幂等 '+g.comparison.off+' 份，有幂等 '+g.comparison.on+' 份。':''});
    }
    return v;
  }
  function pulse(edge, error) {
    const layer = $('packetLayer');
    layer.replaceChildren();
    if (edge === 'none' || (error && edge === 'return') || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const path = diagram.querySelector('[data-route="'+edge+'"]');
    if (!path) return;
    const ns = 'http://www.w3.org/2000/svg';
    const dot = document.createElementNS(ns,'circle');
    dot.setAttribute('r','6'); dot.setAttribute('class','packet'+(error?' error':''));
    const motion = document.createElementNS(ns,'animateMotion');
    motion.setAttribute('path',path.getAttribute('d'));
    motion.setAttribute('begin','indefinite');motion.setAttribute('dur',edge==='return'?'.85s':'.55s');
    motion.setAttribute('fill','freeze');
    dot.append(motion);layer.append(dot);
    if (typeof motion.beginElement === 'function') motion.beginElement();
  }
  function render(animate = false) {
    const meta=sceneMeta[g.scene], v=view();
    $('lessonNumber').textContent=meta[0];
    $('lessonTitle').replaceChildren(document.createTextNode(meta[1]), Object.assign(document.createElement('em'),{textContent:meta[2]}));
    $('lessonTask').replaceChildren(document.createTextNode(meta[3]),Object.assign(document.createElement('q'),{textContent:meta[4]}));
    diagram.dataset.active=v.active; diagram.dataset.edge=v.edge; diagram.dataset.error=String(v.error); diagram.dataset.artifacts=String(v.artifacts);
    $('modelState').textContent=v.model; $('hostState').textContent=v.host; $('toolState').textContent=v.tool;
    $('routeLabel').hidden=!v.route; $('routeLabel').textContent=v.route;
    $('approvalNode').hidden=!v.approve;
    $('artifactRow').hidden=!v.artifacts;
    $('artifactRow').replaceChildren(...g.runtime.deliveries.map((d,i)=>{
      const part=document.createElement('i');part.className=i?'duplicate':'';part.title=d.id;return part;
    }),document.createTextNode(v.artifacts?' '+g.runtime.deliveries.length+' 份':''));
    if (animate) pulse(v.edge,v.error); else $('packetLayer').replaceChildren();
    $('beatTitle').textContent=v.title; $('beatBody').textContent=v.body;
    $('beatTitle').parentElement.classList.toggle('has-error',v.error);
    $('answerPreview').textContent=v.answer; $('answerPreview').hidden=!v.answer;
    $('lessonStep').replaceChildren(document.createTextNode(v.button),Object.assign(document.createElement('span'),{textContent:'→',ariaHidden:'true'}));
    $('lessonDeny').hidden=!v.approve;
    $('lessonReset').hidden=g.beat==='ready';
    const p=guide.progress(g);
    $('progressText').textContent=g.beat==='ready'?'准备开始':g.beat==='done'?'本课结束':'进度 '+p.index+' / '+(p.total-1);
    $('progressDots').replaceChildren(...Array.from({length:p.total},(_,i)=>Object.assign(document.createElement('i'),{className:i===p.index?'is-current':i<p.index?'is-done':''})));
    const r=g.runtime;
    $('deepSummary').textContent='真实模型请求 '+r.modelCalls+' 次 · 工具结果回填 '+r.messages.filter(m=>m.role==='tool').length+' 次 · 交付 '+r.deliveries.length+' 份。';
    $('deepMessages').textContent=JSON.stringify(r.messages,null,2);
    $('deepEvents').textContent=JSON.stringify(r.events,null,2);
  }
  function setScene(scene, protection=false) {
    g=guide.make(scene,protection,g.comparison);
    save();render();
  }
  function transition(action) {
    g=guide.next(g,action);save();render(true);
  }
  $('lessonStep').addEventListener('click',()=>{
    if(g.beat==='done'){
      if(g.runtime.phase!=='done') setScene(g.scene,g.protection);
      else if(g.scene==='loop')setScene('approval');
      else if(g.scene==='approval')setScene('retry');
      else if(!g.protection)setScene('retry',true);
      else setScene('loop');
    }else transition(['approval','retryApproval'].includes(g.beat)?'approve':'step');
  });
  $('lessonDeny').addEventListener('click',()=>{ transition('deny');$('lessonStep').focus({preventScroll:true});});
  $('lessonReset').addEventListener('click',()=>{ setScene(g.scene,g.protection);$('lessonStep').focus({preventScroll:true});});
  for(const button of document.querySelectorAll('[data-lesson]')){
    button.addEventListener('click',()=>{
      setScene(button.dataset.lesson);
      $('lab').scrollIntoView({block:'start'});
      $('lessonStep').focus({preventScroll:true});
    });
  }
  $('themeBtn').addEventListener('click',()=>{
    const theme=document.documentElement.dataset.theme==='dark'?'light':'dark';
    document.documentElement.dataset.theme=theme;
    try{localStorage.setItem('theme',theme);}catch{}
  });
  render();
})();
