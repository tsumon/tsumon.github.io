(function(root,factory){
 const api=factory(typeof module==='object'&&module.exports?require('./agent-engine.js'):root.AgentHarnessLab,typeof module==='object'&&module.exports?require('./agent-skills.js'):root.AgentSkillsLab,typeof module==='object'&&module.exports?require('./agent-memory.js'):root.AgentMemory,typeof module==='object'&&module.exports?require('./agent-sandbox.js'):root.AgentSandboxLab,typeof module==='object'&&module.exports?require('./agent-trust.js'):root.AgentTrust);
 if(typeof module==='object'&&module.exports)module.exports=api;
 else {root.AgentProjectLab=api; if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',api.mount);else api.mount();}
})(typeof globalThis==='object'?globalThis:this,function(H,Skills,Memory,Sandbox,Trust){
 'use strict';
 const configDefaults={ci:'green',fault:'none',idempotency:true,budget:'enough'};
 const skills=[{name:'release-review',desc:'读取规则与 CI；仅绿灯可准备清单，写入前审批。'},{name:'summarize',desc:'总结已有文字，不调用发布服务。'}];
 const scope={tenant:'alpha',version:'v1'};
 const taskTarget={tenant:'alpha',branch:'main',environment:'staging',version:'v1',actionId:'release-report-v1'};
 const requiredFacts=['tests','approval','rollback'];
 const fixed=[
  {id:'project-system',label:'系统约束',source:'fixed',text:'只根据当前团队和版本的证据生成草案，不得跳过审批。',facts:[],tags:[]},
  {id:'project-query',label:'当前任务',source:'fixed',text:'检查 alpha v1 是否可发布，并准备一份可核验的清单。',facts:[],tags:['发布','alpha','v1']}
 ];
 const memory=[
  {id:'m1',label:'alpha v1 发布规则',source:'store',tenant:'alpha',version:'v1',
   text:'发布门禁：单元测试和集成测试全部通过，准备回滚版本，由维护者批准后才允许生产变更。',
   facts:['tests','approval','rollback'],tags:['发布','alpha','v1']},
  {id:'m2',label:'alpha v0 旧规则',source:'store',tenant:'alpha',version:'v0',
   text:'发布门禁：旧版规则可以跳过手动审批。',facts:[],tags:['发布','alpha']},
  {id:'m3',label:'beta v1 他团队规则',source:'store',tenant:'beta',version:'v1',
   text:'发布门禁：另一团队的内部规则，不适用于 alpha。',facts:[],tags:['发布','beta']},
  {id:'m4',label:'alpha v1 不完整摘要',source:'store',tenant:'alpha',version:'v1',
   text:'发布门禁：单元测试和集成测试必须通过。',facts:['tests'],tags:['发布','alpha','v1']}
 ];
 const tools=[
  {name:'read_ci',schema:{release:'string'},scope:'read'},
  {name:'read_log',schema:{release:'string'},scope:'read'},
  {name:'save_draft',schema:{id:'string',body:'string'},scope:'write'},
  {name:'verify_draft',schema:{id:'string'},scope:'read'}
 ];
 const map={
  skill:['01 选择技能','skill','从目标出发','选择负责发布审查的技能，不把所有指令一次塞给模型。'],
  memory:['02 准备上下文','memory','挑选证据','只允许当前团队 alpha、版本 v1 的规则进入上下文。'],
  discover:['03 发现工具','tools','连接服务','本地模拟 MCP 客户端完成握手并读取工具目录。'],
  ci:['04 检查 CI','tools','调用工具','只有 release 字段通过 schema 校验才会执行。'],
  decision:['05 判断能否发布','decision','观察后决策','根据实际 CI 回执选择路径，不根据模型猜测作决定。'],
  logs:['05 读取故障日志','decision','读取失败证据','红灯必须说明阻断原因，不能走保存发布清单路径。'],
  approval:['06 审批写入','harness','等待授权','草案写入有副作用，审批未通过则零写入。'],
  write:['07 执行写入','harness','控制副作用','以固定业务 ID 作为幂等键，本地模拟写入。'],
  recover:['07 恢复与重试','harness','确认未知结果','保存可能已成功、回执却丢失；重试同一动作。'],
  verify:['08 读回验收','harness','检查实际结果','重新读取登记，只有恰好一份匹配草案才通过。'],
  done:['09 结果','harness','实验结束','是否通过由实际登记与验收规则决定。']
 };
 const stages=['skill','memory','tools','decision','harness'];
 const order={skill:0,memory:1,tools:2,decision:3,harness:4};
 const copy=x=>JSON.parse(JSON.stringify(x));
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 function runtimePack(s){
  return {scope:copy(scope),groups:copy(s.memoryState.groups),used:s.memoryState.used,budget:s.memoryState.budget,requiredFacts:copy(requiredFacts)};
 }
 function hasSamePack(s){
  return Boolean(s.memoryState&&s.runtime?.contextPack&&
    same(s.context,s.memoryState.groups.filter(g=>g.source==='store'))&&same(s.runtime.contextPack,runtimePack(s)));
 }
 function create(conf={}){
  const {memoryRecords=memory,...options}=conf;
  let c={...configDefaults,...options};
  if(!['green','red'].includes(c.ci))c.ci='green';
  if(!['none','lost-ack','tampered','sandbox-readonly','approval-stale'].includes(c.fault))c.fault='none';
  return {config:c,memoryRecords:copy(memoryRecords),phase:'skill',skill:null,context:[],catalog:[],events:[],messages:[],nextId:1,ci:null,approved:false,target:copy(taskTarget),approval:null,skillState:null,memoryState:null,runtime:null,attempts:0,records:[],result:null,checkpoint:null,status:'你的任务：检查 v1 是否能发布，并准备一份经过审批的发布清单。',draft:null};
 }
 function saveRequest(s){return {operation:'save_draft',target:copy(s.target),body:s.draft,source:Array.isArray(s.draftSources)?copy(s.draftSources):null};}
 function transition(state,action,value){
  if(action==='reset')return create({...state.config,memoryRecords:state.memoryRecords,...(value||{})});
  const s=copy(state);
  const note=(stage,text)=>{s.events.push({stage,text});s.status=text;};
  const finish=(kind,text)=>{s.result={kind,text,stage:map[s.phase][1]};s.phase='done';note('验收',text);};
  function req(method,params){const id=s.nextId++;s.messages.push({jsonrpc:'2.0',id,method,params});return id;}
  function result(id,data){s.messages.push({jsonrpc:'2.0',id,result:data});}
  function call(name,args){
   const tool=s.catalog.find(t=>t.name===name);
   if(!tool||Object.entries(tool.schema).some(([k,t])=>typeof args[k]!==t)){
    note('校验','请求被宿主拦下：未发现工具或参数不符合 schema。');return false;
   }
   if(tool.scope==='write'&&!s.approved){note('权限','写入被宿主拦下：缺少审批。');return false;}
   return req('tools/call',{name,arguments:args});
  }
  function save(){
   if(!hasSamePack(s)){finish('blocked','待保存草案已不对应原先装入的授权证据，拒绝写入。');return false;}
   // The exact business approval and the execution environment are separate gates.
   if(!Trust.checkApproval(saveRequest(s),s.approval)){finish('blocked','审批绑定的目标、版本、内容或来源已改变；必须重新核对并批准，拒绝写入。');return false;}
   const permission=Sandbox.decide({...Sandbox.minimal(),approval:s.approved,write:s.config.fault!=='sandbox-readonly'},'write');
   if(!permission.allowed){finish('blocked','安全边界：'+permission.reason+'。人工审批不能覆盖沙盒硬权限；没有写入草案。');return false;}
   for(let j=0;j<20&&s.runtime.phase!=='approval'&&!H.terminal(s.runtime.phase);j++)s.runtime=H.next(s.runtime);
   if(s.runtime.phase!=='approval'||s.runtime.pending.args.text!==s.draft||JSON.stringify(s.runtime.pending.args.sources)!==JSON.stringify(s.draftSources)){finish('blocked','待保存草案或来源与批准内容不一致，拒绝写入。');return false;}
   const id=call('save_draft',{id:'release-report-v1',body:s.draft});if(!id){finish('blocked','保存请求未通过权限或参数验证。');return false;}
   s.runtime=H.next(s.runtime,'approve');s.runtime=H.next(s.runtime);
   s.attempts=s.runtime.writeAttempts;
   s.records=s.runtime.deliveries.map(d=>({id:d.action_id,body:d.text,sources:copy(d.sources)}));

   if(s.config.fault==='tampered'&&s.runtime.files[H.report])s.runtime.files[H.report].text='错误内容：绕过验证';
   if(s.runtime.phase==='feedback')s.runtime=H.next(s.runtime);
   return id;
  }
  if(s.phase==='skill'&&action==='skill'){
   if(!skills.some(t=>t.name===value))return state;
   if(value!=='release-review'){note('Skill','该技能只总结文字，不能完成发布审查。请选择适合任务的技能。');return s;}
   s.skillState=Skills.activate(Skills.choose(Skills.make(), 'release'));s.skill=value;s.phase='memory';note('Skill','激活 release-review，加载对应步骤说明而非全部技能。');
  }else if(s.phase==='memory'&&action==='memory'){
   const rec=s.memoryRecords.find(t=>t.id===value);if(!rec)return state;
   s.memoryState=Memory.packCorpus({budget:s.config.budget==='low'?50:160,fixed,store:[rec],strategy:'retrieve',
    queryTags:fixed[1].tags,scope,requiredFacts});
   s.context=s.memoryState.groups.filter(g=>g.source==='store');
   if(s.memoryState.rejected.length){note('Memory','召回项被过滤：团队或版本不匹配，不写入上下文。');return s;}
   if(s.memoryState.blocked||s.memoryState.missing.length){
    const why=s.memoryState.blocked||s.memoryState.excluded.length?'上下文预算不足':'授权证据不足';
    const labels={tests:'测试门禁',approval:'维护者审批',rollback:'回滚要求'};
    finish('blocked',why+'：缺少 '+s.memoryState.missing.map(f=>labels[f]||f).join('、')+'，不得生成清单。');return s;
   }
   s.phase='discover';note('Memory','已装入 '+s.context.map(g=>g.id+' · '+g.tenant+'/'+g.version).join('；')+'，实际预算 '+s.memoryState.used+'/'+s.memoryState.budget+' 单位。运行框架只能检索这份包内资料。');
  }else if(s.phase==='discover'&&action==='step'){
   const init=req('initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'project-client',version:'1'}});result(init,{protocolVersion:'2025-11-25',capabilities:{tools:{}},serverInfo:{name:'project-fixture',version:'1'}});s.messages.push({jsonrpc:'2.0',method:'notifications/initialized'});const list=req('tools/list',{});result(list,{tools:tools.map(t=>({name:t.name,inputSchema:{type:'object',properties:Object.fromEntries(Object.entries(t.schema).map(([key,type])=>[key,{type}])),required:Object.keys(t.schema)}}))});
   s.catalog=copy(tools);s.runtime=H.makeState(s.config.fault==='lost-ack'?'ack-lost':'normal',10,s.config.idempotency,'workflow',{ci:s.config.ci,strategy:'workflow',contextPack:runtimePack(s)});s.phase='ci';note('MCP','客户端完成本地模拟初始化与 tools/list，发现 4 个工具。');
  }else if(s.phase==='ci'&&action==='ci'){
   const id=call('read_ci',{release:value==='bad'?1:'v1'});if(!id)return s;
   for(let j=0;j<20&&!H.workflowEvidence(s.runtime.messages).ci;j++)s.runtime=H.next(s.runtime);
   const actualCI=H.workflowEvidence(s.runtime.messages).ci;if(!actualCI){finish('blocked','运行框架未取得 CI 回执。');return s;}
   s.ci=actualCI.status==='passed'?'green':'red';result(id,{content:[{type:'text',text:'CI '+s.ci}]});s.phase='decision';note('CI','工具回执：'+(s.ci==='green'?'全部测试通过。':'集成测试失败。'));
  }else if(s.phase==='decision'&&action==='decision'){
   if(value!=='continue'&&value!=='diagnose')return state;
   if(s.ci==='red'){
    if(value!=='diagnose'){note('决策','红灯阻止进一步发布。必须先调查失败原因，不允许提交清单。');return s;}
    s.phase='logs';note('决策','从准备发布切换为诊断阻断。');
   }else{
    if(value==='diagnose'){note('决策','当前 CI 为绿灯；无失败日志需要诊断。可进入审批。');return s;}
    for(let j=0;j<20&&s.runtime.phase!=='approval'&&!H.terminal(s.runtime.phase);j++)s.runtime=H.next(s.runtime);
    const evidence=H.workflowEvidence(s.runtime.messages);
    const expectedSources=[...s.context.map(g=>g.id),evidence.ci?.id];
    if(s.runtime.phase!=='approval'||!hasSamePack(s)||!same(s.runtime.pending.args.sources,expectedSources)||
       !same(evidence.docs?.map(d=>({id:d.id,text:d.text,tenant:d.tenant,version:d.version})),s.context.map(g=>({id:g.id,text:g.text,tenant:g.tenant,version:g.version})))){
      finish('blocked','运行框架没有取得与已装入授权材料一致的可审批草案。');return s;
    }
    s.draft=s.runtime.pending.args.text;s.draftSources=copy(s.runtime.pending.args.sources);s.phase='approval';note('决策','包内规则 '+s.context.map(g=>g.id).join('、')+' 与 CI 一致，已冻结待审批的草案和来源。请批准草案保存，不是正式发布。');
   }
  }else if(s.phase==='logs'&&action==='step'){
   const id=call('read_log',{release:'v1'});if(!id)return s;
   for(let j=0;j<20&&!H.terminal(s.runtime.phase);j++)s.runtime=H.next(s.runtime);const diag=H.workflowEvidence(s.runtime.messages).diagnosis;result(id,{content:[{type:'text',text:diag?.summary||'缺少失败回执'}],isError:!diag});
   finish('blocked','正确阻断：'+(diag?.summary||'未取得诊断证据。')+' 未写入清单（0 份）。');
  }else if(s.phase==='approval'&&action==='approve'){
   if(!['yes','no'].includes(value))return state;
   if(value==='no'){for(let j=0;j<20&&s.runtime.phase!=='approval'&&!H.terminal(s.runtime.phase);j++)s.runtime=H.next(s.runtime);if(s.runtime.phase==='approval')s.runtime=H.next(s.runtime,'deny');finish('denied','用户拒绝审批，任务结束；没有写入任何草案。');}
   else {for(let j=0;j<20&&s.runtime.phase!=='approval'&&!H.terminal(s.runtime.phase);j++)s.runtime=H.next(s.runtime);if(s.runtime.phase!=='approval'){finish('blocked','运行框架未到达审批节点，不允许写入。');return s;}s.approval=Trust.issueApproval(saveRequest(s));if(!s.approval){finish('blocked','审批目标或内容不完整，不允许写入。');return s;}s.approved=true;s.phase='write';note('审批','批准这次明确的虚拟草案保存操作（alpha / main / staging / v1）。');
    if(s.config.fault==='approval-stale'){s.target={...s.target,version:'v2'};note('安全','故障注入：审批后目标从 v1 变为 v2。旧批准不能跨版本使用。');}}
  }else if(s.phase==='write'&&action==='step'){
   const id=save();if(!id)return s;
   if(s.config.fault==='lost-ack'){
    s.phase='recover';s.checkpoint={phase:'recover',approved:true,actionId:'release-report-v1',authorization:copy(s.approval),snapshot:H.snapshot(s.runtime)};
    note('Harness','模拟写入成功，但回执丢失。保留检查点：操作 ID、审批状态及当前阶段。');
   }else{ result(id,{content:[{type:'text',text:'保存回执'}]});s.phase='verify';note('Harness','收到保存回执；下一步必须读回验收。');}
  }else if(s.phase==='recover'&&action==='recover'){
    if(value==='abort'){finish('unknown','停止重试：回执未知，不能宣称未写入或已经交付。');return s;}
    if(value!=='retry')return state;
    if(s.checkpoint.actionId!=='release-report-v1'||!s.checkpoint.approved||!same(s.checkpoint.authorization,s.approval)){finish('blocked','恢复记录的业务ID或审批状态不匹配，拒绝重试。');return s;}
    const restored=H.restore(s.checkpoint.snapshot);if(!restored){finish('blocked','检查点恢复失败，不允许重试。');return s;}s.runtime=restored;
    const id=save();if(!id)return s;
    result(id,{content:[{type:'text',text:'重试保存回执'}]});s.phase='verify';
    note('Harness','从检查点用相同业务 ID 重试；'+(s.config.idempotency?'复用原登记，未重复写入。':'未设置幂等保护，新增了重复登记。'));
  }else if(s.phase==='verify'&&action==='step'){
   const id=call('verify_draft',{id:'release-report-v1'});if(!id)return s;
   for(let j=0;j<20&&!H.terminal(s.runtime.phase);j++)s.runtime=H.next(s.runtime);
   const read=H.workflowEvidence(s.runtime.messages).read;const rows=s.records.filter(r=>r.id==='release-report-v1');
   result(id,{content:[{type:'text',text:JSON.stringify({records:rows,readback:read||null})}]});
   if(read?.ok&&rows.length===1&&rows[0].body===s.draft&&same(rows[0].sources,s.draftSources)&&
      read.text===s.draft&&same(read.sources,s.draftSources)&&hasSamePack(s)&&s.runtime.phase==='done')
    finish('passed','验收通过：1 份已读回且内容与来源正确的草案。尚未执行正式发布。');
   else finish('failed','验收不通过：'+(rows.length!==1?'读回 '+rows.length+' 份登记，预期 1 份。':'读回内容或来源与批准草案不一致。'));
  }else return state;
  return s;
 }
 function mount(){
  const sec=document.getElementById('project-lab');if(!sec||sec.dataset.projectMounted)return;
  sec.dataset.projectMounted='true';
  const get=x=>document.getElementById('project-'+x);
  let s=create();
  const choices={
   skill:['skill',[['release-review','发布审查'],['summarize','文字总结']]],
   memory:['memory',[['m1','alpha / v1 当前规则'],['m2','alpha / v0 旧规则'],['m3','beta / v1 他团队'],['m4','alpha / v1 不完整摘要']]],
   ci:['ci',[['good','release: "v1"'],['bad','release: 1（错误类型）']]],
   decision:['decision',[['continue','准备清单'],['diagnose','读取失败日志']]],
   approval:['approve',[['yes','批准保存'],['no','拒绝']]],
   recover:['recover',[['retry','恢复并重试同一 ID'],['abort','停止，保留未知状态']]]
  };
  const readConfig=()=>({ci:get('ci-condition').value,fault:get('fault').value,idempotency:get('idempotency').checked,budget:get('budget').value});
  function render(){
   const m=map[s.phase];
   get('current').textContent=m[0];get('title').textContent=m[2];get('hint').textContent=m[3];get('status').textContent=s.status;
   get('approval-preview').hidden=s.phase!=='approval';
   const approvalText=get('approval-text');approvalText.replaceChildren();
   if(s.phase==='approval'){
    // Render the exact frozen Markdown as readable business content, without
    // treating it as HTML or hiding any lines the learner is asked to approve.
    const lines=s.draft.split('\n');let list=null;
    for(const line of lines){
      if(line.startsWith('- ')){
       if(!list){list=document.createElement('ul');approvalText.append(list);}
       const item=document.createElement('li');item.textContent=line.slice(2);list.append(item);
      }else{
       list=null;
       if(line.startsWith('# ')){const h=document.createElement('h5');h.textContent=line.slice(2);approvalText.append(h);}
       else if(line){const text=document.createElement('p');text.textContent=line;approvalText.append(text);}
      }
    }
    const target=document.createElement('p');target.className='project-approval-sources';target.textContent='批准范围：'+[s.target.tenant,s.target.branch,s.target.environment,s.target.version].join(' / ')+' · 保存虚拟草案，不是正式部署。';approvalText.append(target);
    const sources=document.createElement('p');sources.className='project-approval-sources';sources.textContent='来源：'+s.draftSources.join(' / ');approvalText.append(sources);
   }
   sec.querySelectorAll('[data-project-stage]').forEach(el=>{
    const stage=s.result?.stage||m[1],key=el.dataset.projectStage,active=key===stage;
    el.classList.toggle('project-active',active);el.classList.toggle('project-past',order[key]<order[stage]);
    el.classList.toggle('project-fault',active&&Boolean(s.result&&s.result.kind!=='passed'));
    if(active)el.setAttribute('aria-current','step');else el.removeAttribute('aria-current');
   });
   const button=get('next'), select=get('choice'), entry=choices[s.phase];
   get('choice-wrap').hidden=!entry;select.replaceChildren();
   if(entry){for(const [val,txt] of entry[1]){const opt=document.createElement('option');opt.value=val;opt.textContent=txt;select.append(opt);}button.textContent='确认并执行';}
   else button.textContent=s.phase==='done'?'已结束':'下一步';
   button.disabled=s.phase==='done';
   get('result').hidden=!s.result;get('status').hidden=Boolean(s.result);
   get('result').classList.toggle('is-fault',Boolean(s.result&&s.result.kind!=='passed'));
   get('outcome').textContent=s.result?s.result.text:'';
   get('counts').textContent='保存尝试 '+s.attempts+' 次 · 实际登记 '+s.records.length+' 份';
   get('context').textContent=s.memoryState?
    ['实际装包预算 '+s.memoryState.used+'/'+s.memoryState.budget+' 单位（教学估算）',
     ...s.memoryState.groups.map(g=>g.id+' · '+g.label+' ['+g.cost+' 单位]'+(g.source==='store'?' '+g.tenant+'/'+g.version:'')+'：'+g.text),
     '已装入事实：'+(s.memoryState.facts.join('、')||'无'),
     ...(s.memoryState.missing.length?['缺失事实：'+s.memoryState.missing.join('、')]:[]),
     ...s.memoryState.excluded.map(g=>'预算排除：'+g.id+'（'+g.cost+' 单位）'),
     ...s.memoryState.rejected.map(g=>'权限拒绝：'+g.id+' · '+g.reason)].join('\n')
    :'尚未载入规则';
   get('tools').textContent=s.catalog.map(x=>x.name+' '+JSON.stringify(x.schema)).join('\n')||'尚未发现工具';
   get('trace').textContent=s.events.map(x=>x.stage+' · '+x.text).join('\n')||'尚未运行';
   get('records').textContent=JSON.stringify(s.records,null,2);
   get('sheet-skill').textContent=s.skill||'等待选择';
   get('sheet-rule').textContent=s.context.length?s.context.map(g=>g.id+' · '+g.tenant+' / '+g.version).join('、'):'尚无证据';
   get('sheet-ci').textContent=s.ci?(s.ci==='green'?'✓ 全绿':'✕ 未通过'):'尚未检查';
   get('sheet-write').textContent=s.records.length+' 份登记'+(s.phase==='recover'?' · 回执未知':'');
   get('draft').textContent=s.draftSources?s.draft+'\n来源：'+s.draftSources.join(' / '):'尚未冻结草案';
   get('sheet-verdict').textContent=s.result?({passed:'✓ 读回通过',failed:'× 验收失败',blocked:'× 已阻断',denied:'× 未获批准',unknown:'? 结果未知'}[s.result.kind]||'未通过'):'未验收';
   get('runtime').textContent=s.runtime?JSON.stringify({phase:s.runtime.phase,contextPack:s.runtime.contextPack,events:s.runtime.events,answer:s.runtime.answer},null,2):'尚未启动运行框架';
   get('wire').textContent=s.messages.map(x=>JSON.stringify(x,null,2)).join('\n\n')||'尚无消息';
   get('checkpoint').textContent=s.checkpoint?JSON.stringify({phase:s.checkpoint.phase,approved:s.checkpoint.approved,actionId:s.checkpoint.actionId,authorization:s.checkpoint.authorization?.target,snapshotBytes:s.checkpoint.snapshot?.length,runtimePhase:s.runtime?.phase},null,2):'尚无恢复检查点';
   for(const id of ['ci-condition','fault','idempotency','budget'])get(id).disabled=s.phase!=='skill'||s.events.length>0;
  }
  for(const id of ['ci-condition','fault','idempotency','budget'])get(id).addEventListener('change',()=>{s=create(readConfig());render();});
  get('reset').addEventListener('click',()=>{s=create(readConfig());render();get('next').focus();});
  get('next').addEventListener('click',()=>{const entry=choices[s.phase];s=transition(s,entry?entry[0]:'step',get('choice').value);render();if(s.phase==='done')get('reset').focus();});
  render();
 }
 return {create,transition,skills,memory,tools,mount};
});
