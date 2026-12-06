// app-liquid.js — жидкие плашки: фон элементов рисуется в отдельном слое под ними (с «гуу»-фильтром),
// поэтому близкие плашки слипаются, а текст остаётся чётким. Сами элементы не трогаем, только прячем их фон.
(function(){
  // [контейнер, селектор элементов]; #rib не берём: код перебирает его children
  const CFG=[['#top','button:not(#gear)'],['#ctl','button'],['#moves',':scope > .ch'],['#glist','.gi']];
  const cache=new WeakMap(); let until=0, loop=false;
  const items=CFG.map(([sel,q])=>{
    const c=document.querySelector(sel); if(!c)return null;
    c.classList.add('lq'); if(getComputedStyle(c).position==='static')c.style.position='relative';
    const L=document.createElement('div'); L.className='lqL'; c.insertBefore(L,c.firstChild);
    const o=new MutationObserver(rs=>{ if(rs.some(r=>!(r.type==='attributes'&&(r.target.id==='top'||r.target.id==='gear'))))kick(120) });
    return {c,q,L,o,seen:new Set()};
  }).filter(Boolean);
  const OPT={subtree:true,childList:true,attributes:true,attributeFilter:['class','hidden']};
  function look(el){ // цвет и радиус берём, пока фон не спрятан; пересчёт только при смене класса
    const k=el.className.replace(/\blqk\b/,'').trim(), h=cache.get(el);
    if(h&&h.k===k)return h;
    const had=el.classList.contains('lqk'), tr=el.style.transition; el.style.transition='none'; el.classList.remove('lqk');   // без transition, иначе прочтём середину перехода
    const cs=getComputedStyle(el), v={k,bg:cs.backgroundColor,br:parseFloat(cs.borderTopLeftRadius)||0};
    if(had)el.classList.add('lqk'); getComputedStyle(el).backgroundColor; el.style.transition=tr; cache.set(el,v); return v;
  }
  function sync(it){
    const {c,q,L}=it; it.o.disconnect();
    if(L.parentNode!==c)c.insertBefore(L,c.firstChild);
    const cr=c.getBoundingClientRect(), sx=c.scrollLeft-c.clientLeft, sy=c.scrollTop-c.clientTop;
    L.style.width=c.scrollWidth+'px'; L.style.height=c.scrollHeight+'px';
    const els=[...c.querySelectorAll(q)]; let n=0;
    for(const el of els){
      const r=el.getBoundingClientRect(), cs=getComputedStyle(el);
      if(r.width<2||r.height<2||+cs.opacity<.5||cs.visibility==='hidden'){ el.classList.remove('lqk'); continue }
      const v=look(el); el.classList.add('lqk');
      let d=L.children[n++]; if(!d){d=document.createElement('div'); L.appendChild(d)}
      const st=d.style; st.left=(r.left-cr.left+sx)+'px'; st.top=(r.top-cr.top+sy)+'px';
      st.width=r.width+'px'; st.height=r.height+'px'; st.background=v.bg;
      st.borderRadius=Math.min(r.height/2,Math.max(v.br,9))+'px';
    }
    while(L.children.length>n)L.lastChild.remove();
    it.o.takeRecords(); it.o.observe(c,OPT);
  }
  function tick(){
    if(!/fx-(light|off)/.test(document.body.className))for(const it of items)sync(it);
    if(performance.now()<until)requestAnimationFrame(tick); else loop=false;
  }
  function kick(ms){ until=Math.max(until,performance.now()+ms); if(!loop){loop=true; requestAnimationFrame(tick)} }
  for(const it of items)it.o.observe(it.c,OPT);
  document.addEventListener('click',e=>{   // пересчёт только по нажатию: бот, экспорт, инверсия доски (шестерёнка не пересчитывает)
    if(e.target.closest('#pa,#ex,#bf,#pbb,#pbw,#px,#exx,#exg,#exf,#bdb,#bde,#bds,#bdt,#bdx,#bdok'))kick(500);
  },true);
  addEventListener('resize',()=>kick(200));
  const radios=[...document.querySelectorAll('input[name=fxm]')];
  const setFx=()=>{   // full — всё, light — без качания и жидких плашек, off — плоско
    const v=(radios.find(r=>r.checked)||{}).value||'full'; try{localStorage.setItem('fxm',v)}catch(e){}
    document.body.classList.remove('fx-light','fx-off'); if(v!=='full')document.body.classList.add('fx-'+v);
    if(v==='full')kick(300); else for(const it of items){it.L.replaceChildren(); it.c.querySelectorAll('.lqk').forEach(x=>x.classList.remove('lqk'))}
  };
  try{const r=radios.find(x=>x.value===localStorage.getItem('fxm')); if(r)r.checked=true}catch(e){}
  radios.forEach(x=>x.onchange=setFx); setFx();
})();
