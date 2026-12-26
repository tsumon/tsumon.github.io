(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./agent-durable.js'):root.AgentDurable);if(typeof module==='object'&&module.exports)module.exports=api;else{root.AgentStream=api;if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',api.mount);else api.mount();}})(typeof globalThis!=='undefined'?globalThis:this,function(D){'use strict';
function transmit(events,{now=Infinity,disconnectAt=null,reconnectAt=null,dedup=true}={}){
 const emitted=events.filter(e=>e.t<=now).sort((a,b)=>a.seq-b.seq),delivery=[];
 const disconnected=disconnectAt!==null&&disconnectAt<=now;
 const reconnected=disconnected&&reconnectAt!==null&&reconnectAt>disconnectAt&&reconnectAt<=now;
 function send(event,arrival,kind){delivery.push({event,arrival,kind});}
 const first=disconnected?emitted.filter(e=>e.t<disconnectAt):emitted;
 first.forEach(e=>send(e,e.t,'live'));
 const confirmed=first.reduce((n,e)=>Math.max(n,e.seq),0);let cursor=null;
 if(reconnected){
   // Simulate a client with its last acknowledgement not durable: exclusive replay from seq-1.
   cursor=Math.max(0,confirmed-1);
   emitted.filter(e=>e.seq>cursor&&e.t<=reconnectAt).forEach(e=>send(e,reconnectAt,'replay'));
   emitted.filter(e=>e.t>reconnectAt).forEach(e=>send(e,e.t,'live'));
 }
 const seen=new Set(),visible=[];let duplicates=0;
 for(const item of delivery){const duplicate=seen.has(item.event.seq);if(duplicate)duplicates++;seen.add(item.event.seq);if(!duplicate||!dedup)visible.push({...item,duplicate});}
 return {emitted,delivery,visible,duplicates,cursor,confirmed,seenCount:seen.size,missed:emitted.filter(e=>!seen.has(e.seq)).length,connected:!disconnected||reconnected,reconnected};
}
function simulate(config){return D.simulate(config);}
function mount(){const $=id=>document.getElementById('stream-'+id);if(!$('disconnect')||!D)return;const section=$('disconnect').closest('#stream-lab');if(section.dataset.mounted)return;section.dataset.mounted='1';const make=(tag,cls,txt)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(txt!=null)el.textContent=txt;return el;};
 const labels={start:'开始',complete:'完成',checkpoint:'检查点',crash:'故障',restore:'恢复',deduplicate:'幂等复用',cancel:'取消',blocked:'阻断',done:'结束',commit:'业务提交',write_effect:'业务提交',effect:'业务效果',write:'写入',approval:'审批'};const nodeLabels={rules:'规则',ci:'CI',join:'合流',approval:'审批',write:'写入',readback:'读回',runtime:'运行框架',server:'服务端'};
 function desc(e){return `${nodeLabels[e.node]||e.node||'运行框架'} · ${labels[e.type]||e.type}`;}
 function currentLedger(sim,now){return sim.events.filter(e=>e.t<=now&&e.type==='commit').length;}
 function draw(track,points,arrival,key,label){track.replaceChildren();const groups=new Map();for(const p of points){const t=arrival(p);if(!groups.has(t))groups.set(t,[]);groups.get(t).push(p);}for(const [t,items]of groups){const marker=make('span','stream-mark',String(items.length));marker.style.left=`${t/key*100}%`;marker.title=items.map(p=>label(p)).join('；');marker.setAttribute('aria-label',`t=${t}，${items.length}条：${marker.title}`);track.append(marker);}}
 function update(){let now=+$('now').value,disconnect=+$('disconnect').value,reconnect=+$('reconnect').value;if(reconnect<=disconnect){reconnect=disconnect+1;$('reconnect').value=reconnect;}const useCancel=$('cancel-on').checked;const cancel=+$('cancel').value;$('cancel').disabled=!useCancel;
 const sim=simulate({checkpointEvery:2,crashAt:null,cancelAt:useCancel?cancel:null,approved:true,ciGreen:true,idempotency:true});const max=Math.max(16,...sim.events.map(e=>e.t),reconnect,now,cancel);const model=transmit(sim.events,{now,disconnectAt:disconnect,reconnectAt:reconnect,dedup:$('dedup').checked});
 for(const [id,n] of [['now',now],['disconnect',disconnect],['reconnect',reconnect],['cancel',cancel]])$(id+'-value').textContent=n;
 $('server-count').textContent=String(model.emitted.length);$('client-count').textContent=String(model.visible.length);$('duplicate-count').textContent=String(model.duplicates);$('missed-count').textContent=String(model.missed);$('cursor').textContent=model.cursor===null?'尚未重连':`after=${model.cursor} · 重连前收到#${model.confirmed}`;$('connection').textContent=model.connected?(model.reconnected?'已重连':'在线'):'客户端已断线';$('connection').dataset.offline=String(!model.connected);
 const last=sim.events.at(-1);$('server-status').textContent=last&&now>=last.t?({done:'已读回验收',blocked:'已阻断',cancelled:'已取消'})[sim.actualEndState.status]||sim.actualEndState.status:'服务端仍在推进';$('server-ledger').textContent=String(currentLedger(sim,now));
 const cut=$('cut');cut.style.left=`${disconnect/max*100}%`;cut.style.width=`${(reconnect-disconnect)/max*100}%`;const cursor=$('current');cursor.style.left=`${now/max*100}%`;draw($('server-track'),model.emitted,e=>e.t,max,desc);draw($('client-track'),model.visible,p=>p.arrival,max,p=>`${p.kind==='replay'?'补发':'实时'} ${desc(p.event)}${p.duplicate?'（重复）':''}`);$('max').textContent=`t=${max}`;
 const list=$('latest');list.replaceChildren();for(const item of model.visible.slice(-5)){const e=item.event;list.append(make('li','',`#${e.seq} · t=${item.arrival} · ${item.kind==='replay'?'补发':'实时'} · ${desc(e)}${item.duplicate?' · 重复':''}`));}if(!model.visible.length)list.append(make('li','','客户端尚未收到事件。'));
 const ledger=$('ledger');ledger.textContent=now>=last.t?JSON.stringify(sim.ledger,null,2):'运行未结束；当前显示的提交计数取自已发生业务事件，不预读最终账本。';$('explanation').textContent=!model.connected?'客户端断线不代表后台取消；上方服务端事件可继续出现。':model.reconnected?'恢复后从游标补发，可能重复递送。按事件 seq 去重只影响客户端显示，不改服务端业务状态。':'连接正常；服务端产生一个事件，客户端可以随后收到。';if(useCancel&&now>=cancel)$('explanation').textContent+=' 取消只阻止后续执行；已经提交的业务效果不会因此自动回滚。';}
 for(const id of ['now','disconnect','reconnect','cancel'])$(id).addEventListener('input',update);for(const id of ['cancel-on','dedup'])$(id).addEventListener('change',update);$('reset').addEventListener('click',()=>{for(const [id,v]of [['now',10],['disconnect',3],['reconnect',8],['cancel',6]])$(id).value=v;$('cancel-on').checked=false;$('dedup').checked=true;update();});update();}
return {transmit,simulate,mount};});
