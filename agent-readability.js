(function(){
 'use strict';
 // Copy buttons live inside the collapsed details, never clutter the main path.
 const root=document.getElementById('agent-book');if(!root)return;
 let serial=0;
 function addCopy(pre){
  if(pre.dataset.copyMounted||!pre.closest('details'))return;pre.dataset.copyMounted='true';
  const row=document.createElement('div');row.className='raw-copy-row';
  const button=document.createElement('button');button.className='raw-copy';button.type='button';button.textContent='复制';
  const status=document.createElement('span');status.className='raw-copy-status';status.setAttribute('role','status');
  if(!pre.id)pre.id='raw-code-'+(++serial);
  button.dataset.copyTarget=pre.id;button.setAttribute('aria-label','复制原始内容');
  button.addEventListener('click',async()=>{
   const text=pre.textContent;status.textContent='';
   if(!text){status.textContent='暂无可复制内容';return;}
   try{
    if(!navigator.clipboard?.writeText)throw Error('clipboard unavailable');
    await navigator.clipboard.writeText(text);
    status.textContent='已复制';
   }catch(_){
    // Offline/file pages can lack the clipboard API. Select the actual source
    // for manual copying instead of falsely reporting a successful write.
    const selection=window.getSelection(),range=document.createRange();
    range.selectNodeContents(pre);selection?.removeAllRanges();selection?.addRange(range);
    status.textContent='已选中，按 Ctrl/Cmd+C 复制';
   }
  });
  row.append(status,button);pre.before(row);
 }
 function scan(node){if(node.nodeType!==1)return;if(node.matches('pre'))addCopy(node);node.querySelectorAll('pre').forEach(addCopy);}
 scan(root);
 // Dynamic evidence in a collapsed chapter is also copyable when inspected.
 const observer=new MutationObserver(records=>{for(const record of records)for(const node of record.addedNodes)scan(node);});
 observer.observe(root,{childList:true,subtree:true});
})();
