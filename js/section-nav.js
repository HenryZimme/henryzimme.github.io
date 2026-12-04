/* shared section nav: appears once the page header scrolls away, highlights the active section.
   markup: <nav aria-label="Page sections" id="section-nav" hidden><a href="#id" data-section="id">Label</a>...</nav>
   inside the primary nav. The header is #sec-top (or the element named by data-head on the nav).
   A first link with href="#main" scrolls to the real page top. */
(function(){
  const nav=document.getElementById('section-nav'); if(!nav) return;
  document.documentElement.classList.add('has-section-nav');
  nav.hidden=false;
  const links=[...nav.querySelectorAll('a[data-section]')];
  const targets=links.map(a=>document.getElementById(a.dataset.section)).filter(Boolean);
  const head=document.getElementById(nav.dataset.head || 'sec-top');
  const setVisible=()=>{
    const bottom = head ? head.getBoundingClientRect().bottom : 800;
    nav.dataset.visible = bottom < 80 ? 'true' : 'false';
  };
  const setActive=()=>{
    let active=null, bestDist=Infinity;
    const probe=120;
    for(const t of targets){
      const r=t.getBoundingClientRect();
      if(r.top<=probe){ const d=probe-r.top; if(d<bestDist){bestDist=d; active=t.id;} }
    }
    if(!active && targets[0]) active=targets[0].id;
    links.forEach(a=>{
      if(a.dataset.section===active) a.setAttribute('aria-current','true');
      else a.removeAttribute('aria-current');
    });
  };
  setVisible(); setActive();
  addEventListener('scroll', ()=>{ setVisible(); setActive(); }, {passive:true});
  if(links[0] && links[0].getAttribute('href')==='#main'){
    links[0].addEventListener('click',e=>{
      e.preventDefault();
      scrollTo({top:0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
      history.replaceState(null,'',location.pathname);
    });
  }
})();
