(function(){
  'use strict';
  const nav=document.querySelector('.book-chapter-nav nav');
  if(!nav)return;
  const links=[...nav.querySelectorAll('a[href^="#"]')];
  const sections=links.map(a=>document.querySelector(a.getAttribute('href')));
  let pending=false,activeLink;
  function sync(){
    pending=false;
    let current=sections[0];
    const offset=window.innerWidth<650?120:132;
    for(const section of sections)if(section&&section.getBoundingClientRect().top<=offset)current=section;
    for(let i=0;i<links.length;i++){
      if(sections[i]===current){links[i].setAttribute('aria-current','location');
        if(activeLink!==links[i]&&nav.scrollWidth>nav.clientWidth){
          // Horizontal only. Never jump the entire reading position.
          nav.scrollLeft=Math.max(0,links[i].offsetLeft-nav.offsetLeft-nav.clientWidth/3);
        }
        activeLink=links[i];
      }else links[i].removeAttribute('aria-current');
    }
  }
  window.addEventListener('scroll',()=>{if(!pending){pending=true;requestAnimationFrame(sync);}}, {passive:true});
  window.addEventListener('resize',sync);
  sync();
})();
