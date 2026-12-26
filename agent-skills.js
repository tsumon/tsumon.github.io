/* Deterministic educational model of progressive Skill disclosure. No network,
 * actual SKILL.md loading, commands, model calls, or tool execution. */
(function (root) {
  'use strict';
  const catalog = [
    { id:'release', name:'release-review', title:'发布检查',
      description:'检查发布规则、CI、门禁，生成发布清单。适合版本发布前的验收。',
      words:['发布','ci','门禁','清单'], metadata:30, instructions:118,
      body:'先找到发布规则，再核对 CI；若失败就报告阻塞。准备清单后，仅在运行框架授权时保存草稿。',
      resources:[
        {id:'release-rules', label:'references/release-rules.md', tokens:82, text:'示例规则：CI 全绿、人工复核完成，才允许发布。'},
        {id:'release-format', label:'assets/checklist.md', tokens:57, text:'示例模板：来源证据、通过项、失败项、下一步。'}],
      suggestsWrite:true },
    { id:'incident', name:'incident-notes', title:'故障复盘',
      description:'整理故障、超时、日志和复盘，按症状、证据、修复、验收形成摘要。',
      words:['故障','超时','日志','复盘'], metadata:27, instructions:104,
      body:'先描述症状，再从给定记录中定位证据，提出修复和验证步骤。不要把推测写成已发生的事故。',
      resources:[
        {id:'incident-template', label:'references/incident-template.md', tokens:68, text:'示例复盘格式：症状、影响、证据、建议修复、验证。'},
        {id:'incident-glossary', label:'references/error-glossary.md', tokens:44, text:'示例术语：连接超时、执行超时、未知回执。'}],
      suggestsWrite:true },
    { id:'docs', name:'docs-explainer', title:'文档释义',
      description:'阅读技术文档，解释术语、概念、原理与使用场景。',
      words:['文档','术语','概念','原理'], metadata:24, instructions:92,
      body:'给出一句定义，再用示例解释术语。说明适用场景和局限，引用对应文档。',
      resources:[
        {id:'docs-example', label:'references/explanation-example.md', tokens:61, text:'示例：先定义，再举一例，最后点明限制。'},
        {id:'docs-style', label:'assets/style-guide.md', tokens:39, text:'示例写作要求：句子简短，术语首次出现时定义。'}],
      suggestsWrite:false }
  ];
  const tasks = ['检查发布规则和 CI，生成发布清单','整理故障超时和日志，形成复盘','阅读技术文档，解释一个概念'];
  const find = id => catalog.find(s=>s.id===id);
  const clean = q => String(q ?? '').trim().toLowerCase();
  const copy = s => ({ ...s, resources:[...s.resources], receipt:s.receipt ? {...s.receipt} : null });
  function matches(query) {
    const q=clean(query);
    return catalog.map(s=>{
      const hits=s.words.filter(word=>q.includes(word));
      return {id:s.id,hits,score:hits.length};
    }).sort((a,b)=>b.score-a.score || catalog.findIndex(s=>s.id===a.id)-catalog.findIndex(s=>s.id===b.id));
  }
  function make(query=tasks[0]) {
    return {query:String(query), selected:null, loaded:false, resources:[], allowWrite:false, receipt:null, writes:0};
  }
  function choose(s,id) {
    if(!find(id)) return copy(s);
    if(s.selected===id) return copy(s);
    return {...copy(s),selected:id,loaded:false,resources:[],allowWrite:false,receipt:null};
  }
  function activate(s) {
    if(!find(s.selected)) return copy(s);
    return {...copy(s),loaded:true};
  }
  function loadResource(s,id) {
    const skill=find(s.selected);
    if(!s.loaded || !skill?.resources.some(r=>r.id===id) || s.resources.includes(id)) return copy(s);
    return {...copy(s),resources:[...s.resources,id]};
  }
  function dropResource(s,id) {
    return {...copy(s),resources:s.resources.filter(r=>r!==id)};
  }
  function budget(s) {
    const skill=find(s.selected);
    const metadata=catalog.reduce((a,x)=>a+x.metadata,0);
    const instructions=s.loaded&&skill ? skill.instructions : 0;
    const resources=s.loaded&&skill ? skill.resources.filter(r=>s.resources.includes(r.id)).reduce((a,r)=>a+r.tokens,0) : 0;
    const all=catalog.reduce((sum,x)=>sum+x.metadata+x.instructions+x.resources.reduce((a,r)=>a+r.tokens,0),0);
    return {metadata,instructions,resources,total:metadata+instructions+resources,all,avoided:all-metadata-instructions-resources};
  }
  function permission(s,allow) { return {...copy(s),allowWrite:allow===true,receipt:null}; }
  function requestTool(s,tool) {
    if(!['read','write'].includes(tool)) return {...copy(s),receipt:{ok:false,code:'unknown_tool',message:'未知工具：请求被框架拒绝。'}};
    if(!s.loaded || !find(s.selected)) return {...copy(s),receipt:{ok:false,code:'not_loaded',message:'先激活技能，再试工具请求。'}};
    // Skill contents are guidance, not authorization; runtime policy decides.
    if(tool==='write' && !s.allowWrite) return {...copy(s),receipt:{ok:false,code:'permission_denied',message:'运行框架拒绝写入，模拟草稿数不变。'}};
    if(tool==='read') return {...copy(s),receipt:{ok:true,code:'read_ok',message:'只读工具返回示例证据，没有写入。'}};
    return {...copy(s),writes:s.writes+1,receipt:{ok:true,code:'write_ok',message:'运行框架已授权：仅在模拟状态中增加一份草稿。'}};
  }
  const api={catalog,tasks,matches,make,choose,activate,loadResource,dropResource,budget,permission,requestTool};
  if(typeof module!=='undefined'&&module.exports) module.exports=api;
  else if(root) root.AgentSkillsLab=api;
  if(typeof document==='undefined') return;
  function init(){
    const section=document.getElementById('skills');
    if(!section || section.dataset.skillMounted) return;
    section.dataset.skillMounted='1';
    const el=id=>document.getElementById('skill-'+id);
    const input=el('task'), results=el('matches'), resourceList=el('resources');
    let s=make(input.value);
    function button(text,press,cls='skill-action'){
      const b=document.createElement('button'); b.type='button'; b.className=cls; b.textContent=text; b.addEventListener('click',press); return b;
    }
    function label(parent,tag,cls,value){
      const node=document.createElement(tag);node.className=cls; node.textContent=value;parent.append(node);return node;
    }
    function stateChange(fn,focusId){
      s=fn(s);render();
      if(focusId){const target=el(focusId);if(target&&!target.disabled)target.focus();}
    }
    function renderMatches(){
      results.replaceChildren();
      const list=matches(s.query), best=list[0]?.score||0;
      el('match-status').textContent=best ? '描述命中 '+best+' 个关键词。选择后才加载指令。' : '未命中已有描述。可修改任务，也可显式选择技能。';
      for(const item of list){
        const skill=find(item.id);
        const b=button('',()=>stateChange(x=>choose(x,item.id),'activate'),'skill-choice');
        b.dataset.skillId=skill.id;
        b.setAttribute('aria-pressed',String(s.selected===item.id));
        if(best>0 && item.score===best) b.classList.add('skill-match-top');
        const row=document.createElement('span');row.className='skill-choice-head';b.append(row);
        label(row,'code','skill-choice-name',skill.name);
        label(row,'span','skill-choice-score',item.score+' 词命中');
        label(b,'span','skill-choice-description',skill.description);
        label(b,'span','skill-choice-hits',item.hits.length?'命中 '+item.hits.join(' / '):'无关键词命中');
        results.append(b);
      }
    }
    function render(){
      const skill=find(s.selected), b=budget(s);
      renderMatches();
      el('selected-name').textContent=skill?.name||'尚未选择';
      el('activate').disabled=!skill||s.loaded;
      el('activate').textContent=s.loaded?'已加载 SKILL.md':'加载完整指令';
      el('layer-meta').dataset.ready='true';
      el('layer-body').dataset.ready=String(s.loaded);
      el('layer-assets').dataset.ready=String(s.resources.length>0);
      el('body-preview').textContent=s.loaded ? skill.body : skill?'完整指令尚未进入上下文。点击加载查看。':'先从左侧选择一个技能。';
      resourceList.replaceChildren();
      if(skill && s.loaded){
        for(const resource of skill.resources){
          const loaded=s.resources.includes(resource.id);
          const row=document.createElement('div');row.className='skill-resource';row.dataset.loaded=String(loaded);
          const body=document.createElement('div');row.append(body);
          label(body,'code','skill-resource-file',resource.label);
          label(body,'span','skill-resource-info',loaded?resource.text:'按需加载 · '+resource.tokens+' 示例 token');
          row.append(button(loaded?'移出':'读取',()=>{
            stateChange(x=>loaded?dropResource(x,resource.id):loadResource(x,resource.id));
            const next=resourceList.querySelector('[data-resource-focus="'+resource.id+'"]');next?.focus();
          }));
          row.lastElementChild.dataset.resourceFocus=resource.id;
          row.lastElementChild.setAttribute('aria-label',(loaded?'移出 ':'读取 ')+resource.label);
          resourceList.append(row);
        }
      } else label(resourceList,'p','skill-resource-placeholder','指令激活之后才展示可选资源；不是启动时全部塞入上下文。');
      el('current').textContent=String(b.total);el('all').textContent=String(b.all);
      el('budget-meta').style.width=String(b.metadata/b.all*100)+'%';
      el('budget-body').style.width=String(b.instructions/b.all*100)+'%';
      el('budget-resources').style.width=String(b.resources/b.all*100)+'%';
      el('budget-bar').setAttribute('aria-label','按需加载 '+b.total+'，全量加载 '+b.all+' 示例 token');
      el('count-meta').textContent=String(b.metadata);el('count-body').textContent=String(b.instructions);el('count-assets').textContent=String(b.resources);
      el('saved').textContent='比全量少 '+b.avoided+' 示例 token';
      el('write-allow').checked=s.allowWrite;
      el('permission-active').textContent=skill&&s.loaded
        ? skill.name+(skill.suggestsWrite?' · 指引建议生成草稿':' · 指引只建议解释文档')
        : '先在上个实验激活技能，才能试工具请求。';
      el('result').textContent=s.receipt?.message||'尝试一次写入，观察运行框架是否允许。';
      el('result').dataset.status=s.receipt?s.receipt.ok?'success':'error':'idle';
      el('writes').textContent=String(s.writes);
      el('read').disabled=!s.loaded;el('write').disabled=!s.loaded;
    }
    input.addEventListener('input',()=>{
      // A different task must not inherit an old skill, resources, or grants.
      s=make(input.value);render();
    });
    for(const b of section.querySelectorAll('[data-skill-task]')){
      b.addEventListener('click',()=>{
        input.value=tasks[+b.dataset.skillTask];s=make(input.value);render();input.focus();
      });
    }
    el('activate').addEventListener('click',()=>{stateChange(activate);resourceList.querySelector('button')?.focus();});
    el('reset').addEventListener('click',()=>{input.value=tasks[0];s=make(input.value);render();input.focus();});
    el('write-allow').addEventListener('change',e=>stateChange(x=>permission(x,e.target.checked)));
    el('read').addEventListener('click',()=>stateChange(x=>requestTool(x,'read')));
    el('write').addEventListener('click',()=>stateChange(x=>requestTool(x,'write')));
    render();
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',init);
  else init();
})(typeof globalThis!=='undefined'?globalThis:this);
