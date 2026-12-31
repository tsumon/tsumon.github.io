// Same four fictional receipts for both readers. No clock, network or model calls.
(function(root, factory) {
  const api=factory();
  if (typeof module==='object' && module.exports) module.exports=api;
  else if (document.readyState==='loading') document.addEventListener('DOMContentLoaded',api.mount);
  else api.mount();
})(typeof globalThis!=='undefined'?globalThis:this, function() {
  'use strict';
  const days=['尚未收件','周一','周二','周三','周四','周五','周六'];
  const receipts=[
    {id:'base',  seen:1, from:1, series:'initial', rev:1, team:'蓝组', label:'原值班表'},
    {id:'notice',seen:2, from:5, series:'handoff', rev:1, team:'橙组', label:'换班预告'},
    {id:'copy',  seen:4, from:1, series:'initial', rev:1, team:'蓝组', label:'原表副本'},
    {id:'amend', seen:6, from:6, series:'handoff', rev:2, team:'橙组', label:'交接更正'}
  ];
  function replay(target,known) {
    if(!Number.isInteger(target)||target<1||target>6||!Number.isInteger(known)||known<0||known>6)
      throw new RangeError('查询日为 1–6，收件截止日为 0–6。');
    const rows=receipts.filter(r=>r.seen<=known).map(r=>({...r}));
    const versions=new Set(),current=new Map();
    for(const row of rows){
      const key=row.series+':'+row.rev;
      if(versions.has(key)){row.status='copy';continue;}
      versions.add(key);
      if(!current.has(row.series)||row.rev>current.get(row.series).rev)current.set(row.series,row);
    }
    let applicable=null;
    for(const row of rows) {
      if(row.status==='copy')continue;
      if(current.get(row.series)!==row)row.status='superseded';
      else if(row.from>target)row.status='future';
      else {row.status='older';if(!applicable||row.from>applicable.from)applicable=row;}
    }
    if(applicable) applicable.status='chosen';
    return {rows,latest:rows.at(-1)??null,applicable};
  }
  function mount(){
    const lab=document.getElementById('memory-clock');
    if(!lab||lab.dataset.ready)return;lab.dataset.ready='1';
    const el=id=>lab.querySelector('#clock-'+id);
    const node=(tag,cls='',text='')=>{const n=document.createElement(tag);if(cls)n.className=cls;n.textContent=text;return n;};
    const target=el('target'),known=el('known'),day=d=>days[d];
    const pos=d=>100*(d-.5)/6;
    const status={copy:'旧表副本，不另算一版',superseded:'已被后来的更正替代',future:'对所问日期尚未生效',older:'当日已有更新的安排',chosen:'当日采用的依据'};
    function paint(){
      const q=+target.value,k=+known.value,{rows,latest,applicable}=replay(q,k);
      for(const [input,n,out] of [[target,q,'target-day'],[known,k,'known-day']]){
        el(out).textContent=day(n);input.setAttribute('aria-valuetext',day(n));
      }
      const name=r=>r?r.team:'不知道';
      el('naive').textContent=name(latest);el('answer').textContent=name(applicable);
      el('naive-src').textContent=latest?day(latest.seen)+'收到 · '+latest.label:'还没有收到记录';
      el('answer-src').textContent=applicable?applicable.label+' · '+day(applicable.from)+'起生效':'没有可用的值班表';
      const list=el('rows'); list.replaceChildren();
      for(const r of rows){
        const li=node('li','mc-row'),head=node('div','mc-head');
        head.append(node('b','',r.label+' · '+r.team),node('small','',day(r.seen)+'收 · '+day(r.from)+'起'));
        const track=node('div','mc-track');track.setAttribute('aria-hidden','true');
        const line=node('span','mc-line'),received=node('span','mc-dot'),effect=node('span','mc-diamond');
        line.style.left=Math.min(pos(r.from),pos(r.seen))+'%';
        line.style.width=Math.abs(pos(r.from)-pos(r.seen))+'%';
        received.style.left=pos(r.seen)+'%';effect.style.left=pos(r.from)+'%';
        track.append(line,received,effect);
        li.append(head,track,node('small','mc-reason',status[r.status]));
        li.dataset.status=r.status;list.append(li);
      }
      if(!rows.length)list.append(node('li','mc-empty','收件箱为空。把收件截止日向右拨一天。'));
      let reason;
      if(!latest)reason='没有记录，就不能猜是哪组值班。';
      else if(latest.status==='copy'&&latest.team!==applicable?.team)reason='最后收到的是周一旧表的副本。它到得晚，并没有改掉换班预告。';
      else if(latest.id==='amend'&&q===5)reason='周六的更正说，交接推迟到周六。回看周五应答蓝组；周五当时却只能依据预告答橙组。';
      else if(latest.status==='future')reason='对你所问的日期，这项安排还未生效。预告一次换班，不等于已经换班。';
      else if(latest.status==='copy')reason='这次两边答案相同，但重传的旧表不是一条新安排。把所问日期拨到周五再看。';
      else reason='两种读法在这一天一致。试试固定所问日期，只改变收件截止日。';
      if(q>k&&latest)reason+=' 问的是未来日期：这只是当时已知的排班。';
      el('why').textContent=reason;
    }
    target.addEventListener('input',paint);known.addEventListener('input',paint);
    el('friday').addEventListener('click',()=>{target.value='5';known.value='5';paint();});
    const reveal=()=>{if(location.hash==='#memory-clock')lab.open=true;};
    const fold=()=>{el('fold').textContent=lab.open?'收起值班表':'展开值班表';};
    lab.addEventListener('toggle',fold);window.addEventListener('hashchange',reveal);
    reveal();fold();paint();
  }
  return {replay,mount};
});
