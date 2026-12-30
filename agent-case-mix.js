/* A teaching fixture, not production traffic. One block is twenty synthetic cases. */
(function(factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', api.mount);
  else api.mount();
})(function() {
  'use strict';
  const groups = ['routine', 'recovery'];
  const oldBlock = {routine:18, recovery:10};
  const newBlocks = {both:{routine:19, recovery:12}, weak:{routine:19, recovery:8}};

  function observed(block, hardShare) {
    const hard = hardShare/10;
    return Object.fromEntries(groups.map(key => {
      const n = key === 'recovery' ? hard : 10-hard;
      return [key,{passed:n*block[key],total:n*20}];
    }));
  }
  function standardise(source, reference) {
    return Object.fromEntries(groups.map(key => {
      const total = reference[key].total;
      return [key, {passed:source[key].passed*total/source[key].total, total}];
    }));
  }
  const rate = cell => 100*cell.passed/cell.total;
  function headline(row) {
    const a = row.routine, b = row.recovery;
    return rate({passed:a.passed+b.passed,total:a.total+b.total});
  }
  function compare(kind, hardShare, basis) {
    if (!Object.hasOwn(newBlocks,kind) || !Number.isInteger(hardShare) ||
        hardShare<10 || hardShare>90 || hardShare%10 || !['traffic','reference'].includes(basis))
      throw new RangeError('unknown fixture, mix or comparison basis');
    const old = observed(oldBlock,20);
    const next = observed(newBlocks[kind], hardShare);
    const shown = basis === 'reference' ? standardise(next,old) : next;
    const oldRate = headline(old), newRate = headline(shown);
    return {observed:{old,next},display:{old,next:shown},oldRate,newRate,delta:newRate-oldRate,
      byGroup:Object.fromEntries(groups.map(g=>[g,rate(next[g])-rate(old[g])]))};
  }
  const signed = n => n>0 ? '+'+n : n<0 ? '−'+Math.abs(n) : '0';

  function mount() {
    const lab = document.getElementById('case-mix');
    if (!lab || lab.dataset.ready) return;
    lab.dataset.ready='1';
    const get = id => lab.querySelector('#mix-'+id);
    const nodes = {};
    const make = (tag,cls) => {const el=document.createElement(tag);if(cls)el.className=cls;return el;};
    for (const [k,title] of [['old','旧版'],['next','新版']]) {
      const row=make('div','mix-row'), heading=make('p','mix-heading');
      const name=make('strong'), score=make('b'); name.textContent=title; heading.append(name,score);
      const bar=make('div','mix-bar'), note=make('p','mix-note'); bar.setAttribute('aria-hidden','true');
      const parts={}; for (const g of groups) {
        const segment=make('span','mix-segment mix-'+g), filled=make('i');
        segment.append(filled); bar.append(segment); parts[g]={segment,filled};
      }
      row.append(heading,bar,note);get('rows').append(row);nodes[k]={score,note,parts};
    }
    const scenario=get('mode'), slider=get('share'), ref=get('reference');
    function paint() {
      const share=Number(slider.value), s=compare(scenario.value,share,ref.checked?'reference':'traffic');
      get('share-value').textContent=share+'%';
      slider.setAttribute('aria-valuetext',share+'% 的新版请求是异常恢复');
      for (const [key,ui] of Object.entries(nodes)) {
        const row=s.display[key];ui.score.textContent=headline(row)+'%';
        for(const g of groups) {
          const c=row[g];ui.parts[g].segment.style.width=(c.total/2)+'%';
          ui.parts[g].filled.style.width=rate(c)+'%';
        }
        const fmt=c=>c.passed+'/'+c.total;
        ui.note.textContent=(ref.checked && key==='next'?'折算：':'样本：')+
          '常规 '+fmt(row.routine)+' 通过；异常 '+fmt(row.recovery)+' 通过。';
      }
      const delta='新版总通过率'+(s.delta===0?'不变':s.delta>0?'高 '+s.delta+' 个百分点':'低 '+(-s.delta)+' 个百分点');
      const segment='常规 '+signed(s.byGroup.routine)+'，异常恢复 '+signed(s.byGroup.recovery)+' 个百分点。';
      let why;
      if(s.byGroup.recovery<0) why=s.delta>0?'总分更高，异常恢复却变差了。给这类任务单设验收线。':'异常恢复确有退步，不能只用流量变化解释。';
      else if(ref.checked) why='用相同配比再算，两类任务的进步反映到了总分。';
      else if(s.delta<0) why='两类任务都进步了，但新版接到更多难题，拉低了总分。';
      else why='两类任务都进步了。试着把新版异常流量拉到 80%，看看总分。';
      get('result').textContent=delta+'。'+segment+' '+why;
      get('scale').textContent=ref.checked?'同一把尺：都按旧版的 160 个常规、40 个异常折算。':'各看各的：每条带子代表该版本收到的 200 个请求。';
    }
    scenario.addEventListener('change',()=>{slider.value=scenario.value==='both'?'80':'10';ref.checked=false;paint();});
    slider.addEventListener('input',paint);ref.addEventListener('change',paint);
    const reveal=()=>{if(location.hash==='#case-mix')lab.open=true;};
    const labelFold=()=>{get('fold').textContent=lab.open?'收起实验':'展开流量对照实验';};
    lab.addEventListener('toggle',labelFold);
    window.addEventListener('hashchange',reveal);reveal();labelFold();paint();
  }
  return {compare,mount};
});
