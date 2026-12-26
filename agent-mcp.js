(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else {root.AgentMcpLab=api; if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',api.mount);else api.mount();}
})(typeof globalThis==='object'?globalThis:this,function(){
  'use strict';
  const specs={
    read:{server:'docs',tool:'search',args:{query:'发布规则'}},
    invalid:{server:'docs',tool:'search',args:{query:42}},
    timeout:{server:'docs',tool:'search',args:{query:'发布规则'}},
    failure:{server:'docs',tool:'search',args:{query:'发布规则'}},
    write:{server:'docs',tool:'save_draft',args:{title:'v1 发布清单'}},
    collision:{server:'',tool:'search',args:{query:'发布规则'}}
  };
  const schemas={
    search:{type:'object',properties:{query:{type:'string'}},required:['query']},
    save_draft:{type:'object',properties:{title:{type:'string'}},required:['title']}
  };
  const request=(id,method,params)=>({jsonrpc:'2.0',id,method,params});
  const response=(id,result)=>({jsonrpc:'2.0',id,result});
  const capabilities={tools:{listChanged:false}};
  function create(scenario='read'){
    if(!Object.hasOwn(specs,scenario))scenario='read';
    return {scenario,phase:'start',server:specs[scenario].server,active:'host',path:'',status:'模型想使用工具，但它没有直接的服务器连接。',events:[],catalog:[],output:'',writes:0,attempts:0,connected:false,listed:false,approved:false};
  }
  function toolsFor(server){
    const names=server==='docs'?['search','save_draft']:['search'];
    return names.map(name=>({name,description:name==='search'?(server==='docs'?'查找文档':'查找代码仓库'):'保存发布草案',inputSchema:schemas[name]}));
  }
  function transition(state,action='step',value=''){
    if(action==='reset')return create(state.scenario);
    if(action==='scenario')return create(value);
    if(action==='server'&&state.phase==='choose'&&state.scenario==='collision'&&['docs','repo'].includes(value))return {...state,server:value,status:'已选择 '+(value==='docs'?'文档':'仓库')+'服务器，由独立客户端路由同名工具。'};
    const s={...state,events:[...state.events],catalog:[...state.catalog]};
    const add=(direction,thing,server='docs')=>s.events.push({direction,thing,server});
    function scene(phase,active,path,status){Object.assign(s,{phase,active,path,status});}
    if(action==='approve'&&s.phase==='approval'){
      if(value!=='yes'){scene('done','host','','宿主拒绝写入，没有向服务器发送 tools/call。');s.output='审批拒绝 · 0 次写入';return s;}
      s.approved=true;scene('ready','host','host-client','已批准此次虚拟写入。宿主仍需校验参数。');return s;
    }
    if(action!=='step')return state;
    if(s.phase==='start'){
      // Two separate client connections when there is a collision.
      const servers=s.scenario==='collision'?['docs','repo']:['docs'];
      for(const server of servers)add('→',request(1,'initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'教学客户端',version:'1.0'}}),server);
      scene('initResponse','client','client-server','客户端发送 initialize，协商协议版本与能力。');
    }else if(s.phase==='initResponse'){
      for(const server of s.scenario==='collision'?['docs','repo']:['docs'])add('←',response(1,{protocolVersion:'2025-11-25',capabilities,serverInfo:{name:server,version:'1.0'}}),server);
      scene('notify','server','server-client','服务器返回工具能力；协议连接尚待客户端确认初始化完成。');
    }else if(s.phase==='notify'){
      for(const server of s.scenario==='collision'?['docs','repo']:['docs'])add('→',{jsonrpc:'2.0',method:'notifications/initialized'},server);
      s.connected=true;scene('list','client','client-server','初始化完成；客户端现在可以发现工具。');
    }else if(s.phase==='list'){
      for(const server of s.scenario==='collision'?['docs','repo']:['docs'])add('→',request(2,'tools/list',{}),server);
      scene('listResponse','client','client-server','请求工具名、用途及输入 schema。');
    }else if(s.phase==='listResponse'){
      for(const server of s.scenario==='collision'?['docs','repo']:['docs']){
        const tools=toolsFor(server);add('←',response(2,{tools}),server);
        s.catalog.push(...tools.map(t=>({server,name:t.name,description:t.description,inputSchema:t.inputSchema})));
      }
      s.listed=true;scene('choose','host','server-client','工具清单已经返回宿主。它选择工具、连接并检查参数。');
    }else if(s.phase==='choose'){
      if(!s.server){s.status='有两个同名 search。请先选一个服务器，不能仅凭工具名路由。';return s;}
      if(s.scenario==='write'){scene('approval','host','','写入有副作用，宿主持有审批控制权，不是 MCP 自动授权。');return s;}
      scene('ready','host','host-client','已明确工具所属服务器，开始校验所需参数。');
    }else if(s.phase==='ready'){
      const spec=specs[s.scenario];
      const tool=spec.tool;
      const args=spec.args;
      if(tool==='search'&&typeof args.query!=='string'){
        s.output='本地校验失败：query 必须是字符串。调用次数 0。';
        scene('done','host','','参数不符合 schema，宿主阻止请求。');return s;
      }
      if(tool==='save_draft'&&!s.approved)return state;
      add('→',request(3,'tools/call',{name:tool,arguments:args}),s.server);
      s.attempts++;
      scene('callResponse','client','client-server','客户端发送 tools/call。工具名由所选服务器解释。');
    }else if(s.phase==='callResponse'){
      if(s.scenario==='timeout'){
        s.output='超时 · 未收到响应（不能推断远端一定未执行）';
        scene('done','host','','客户端等待超时；没有伪造 JSON-RPC 返回。');
      }else{
        const failure=s.scenario==='failure';
        const body=failure?'文档索引暂时不可用':s.scenario==='write'?'草案已保存':s.server==='repo'?'找到 release.yml（仓库）':'找到 v1 发布规则（文档）';
        if(s.scenario==='write')s.writes++;
        add('←',response(3,{content:[{type:'text',text:body}],isError:failure}),s.server);
        s.output=body;
        scene('return','server','server-client',failure?'服务器工具执行失败，结果明确标记 isError。':'服务器返回实际模拟结果；客户端接收并交给宿主。');
      }
    }else if(s.phase==='return'){
      scene('done','host','client-host',s.scenario==='failure'?'宿主取得失败结果，可以按策略重试或另选工具。':'宿主把工具结果放回模型上下文。MCP 完成了通信，不替模型决定下一步。');
    }else return state;
    return s;
  }
  function mount(){
    const section=document.getElementById('mcp');if(!section||section.dataset.mcpMounted)return;
    section.dataset.mcpMounted='true';
    const get=id=>document.getElementById('mcp-'+id);
    let s=create();
    const labels={start:'开始连接',initResponse:'接收能力',notify:'确认初始化',list:'发现工具',listResponse:'查看清单',choose:'选择工具',ready:'校验并调用',callResponse:'接收结果',return:'回填模型',done:'实验结束'};
    function render(){
      get('status').textContent=s.status;
      get('step').textContent=labels[s.phase]||'等待审批';
      get('step').disabled=s.phase==='done'||s.phase==='approval'||(s.phase==='choose'&&!s.server);
      get('approval').hidden=s.phase!=='approval';
      get('choice').hidden=!(s.phase==='choose'&&s.scenario==='collision');
      get('server').value=s.server||'';
      section.querySelectorAll('[data-mcp-role]').forEach(el=>el.classList.toggle('mcp-active',el.dataset.mcpRole===s.active));
      section.querySelectorAll('[data-mcp-edge]').forEach(el=>el.classList.toggle('mcp-active',el.dataset.mcpEdge===s.path));
      get('count').textContent='连接 '+(s.connected?(s.scenario==='collision'?'2':'1'):'0')+' · 发现 '+s.catalog.length+' 工具 · 调用 '+s.attempts+' · 写入 '+s.writes;
      get('output').textContent=s.output||'暂无工具结果';
      get('catalog').textContent=s.catalog.length?s.catalog.map(t=>t.server+' / '+t.name+' — '+t.description).join('\n'):'尚未发现工具';
      get('trace').textContent=s.events.length?s.events.map(e=>e.direction+' '+e.server+'\n'+JSON.stringify(e.thing,null,2)).join('\n\n'):'尚未发出协议消息';
      get('last').textContent=s.events.length?s.events.at(-1).direction+' '+(s.events.at(-1).thing.method||'result')+' · '+s.events.at(-1).server:'还未连接';
    }
    get('scenario').addEventListener('change',e=>{s=transition(s,'scenario',e.target.value);render();});
    get('server').addEventListener('change',e=>{s=transition(s,'server',e.target.value);render();});
    get('step').addEventListener('click',()=>{s=transition(s);render();if(s.phase==='approval')get('accept').focus();else if(s.phase==='choose'&&!s.server)get('server').focus();else if(s.phase==='done')get('reset').focus();});
    get('reset').addEventListener('click',()=>{s=transition(s,'reset');render();get('step').focus();});
    for(const [id,value] of [['accept','yes'],['deny','no']])get(id).addEventListener('click',()=>{s=transition(s,'approve',value);render();get(s.phase==='done'?'reset':'step').focus();});
    render();
  }
  return {create,transition,toolsFor,mount};
});
