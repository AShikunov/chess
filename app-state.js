// app-state.js — состояние, настройки, дерево ходов, список ходов с плашками, график

// ======== core — общие помощники, константы, состояние партии ========
const $=id=>document.getElementById(id);
const st=t=>{$('st').textContent=t};
let dbgMsg='';
const dbg=t=>{dbgMsg=t; if($('dbg')&&$('dbg').checked)st(t)}, dlog=(...a)=>{if($('dbg')&&$('dbg').checked)console.log(...a)};
const ENGINE=self.crossOriginIsolated?'stockfish-19-lite.js':'stockfish-19-lite-single.js';
const V={p:1,n:3,b:3,r:5,q:9,k:0};
const G={p:'♟',n:'♞',b:'♝',r:'♜',q:'♛',k:'♚'};
const L={
 br:{s:'!!',c:'#26c2a3',n:'Бриллиантовый'}, best:{s:'★',c:'#81b64c',n:'Лучший ход'},
 ok:{s:'',c:'',n:'Нормальный ход'}, inac:{s:'?!',c:'#f7c631',n:'Неточность',bad:1},
 mis:{s:'?',c:'#e58f2a',n:'Ошибка',bad:1}, blun:{s:'??',c:'#ca3431',n:'Зевок',bad:1},
 forced:{s:'⇨',c:'#9a9a9a',n:'Форсированный ход'},exc:{s:'✓',c:'#96bc4b',n:'Отличный ход'}, great:{s:'!',c:'#5c8bb0',n:'Сильный ход'}, miss:{s:'✗',c:'#e0629c',n:'Упущенный шанс',bad:1}};const w=cp=>2/(1+Math.exp(-0.00368208*cp))-1;
const epOf=cp=>{ if(Math.abs(cp)>=10000){ const N=Math.abs(cp)>=50000?100000-Math.abs(cp):0; return cp>0?1-0.0001*N:0 } return 1/(1+Math.exp(-0.00368208*cp)) };   // Expected Points 0…1 для ходящего; мат: +M → 1−0.0001·N, −M → 0
const uci=m=>m.from+m.to+(m.promotion||'');
const wp=(i,cp)=>((i+P0)%2?-1:1)*w(cp), pw=i=>(i+P0)%2===1;   // pw — ход номер i сделали белые; P0=1, если с позиции (FEN) ходят чёрные
let P0=0,HD=null,fens=[],mv=[],ev=[0],best=[],lab=[],pvs=[],lineNodes=[],pos=0,flip=false;
let root=null,cur=null,nid=0,colN=0,zTop=0;
let sel=null,selPos=-1,busy=false,job=null,epoch=0,botSide=null,BLD=null;
const PAL=['#e5534b','#3fa7e0','#b072e8','#e0a030','#2bb39a','#e0629c','#7cc24a','#e07a3a'];
const NS='http://www.w3.org/2000/svg', RH=30, M=2, PAD=4; // RH — высота строки списка, M — поле чипа, PAD — запас плашки справа
const VAL={p:1,n:3,b:3,r:5,q:9,k:100};
const N={
 p:{g:'пешки',a:'пешку',i:'пешкой',f:1}, n:{g:'коня',a:'коня',i:'конём'},
 b:{g:'слона',a:'слона',i:'слоном'}, r:{g:'ладьи',a:'ладью',i:'ладьёй',f:1},
 q:{g:'ферзя',a:'ферзя',i:'ферзём'}, k:{g:'короля',a:'короля',i:'королём'}};
let barH=null;   // доля белых на шкале (в %) при прошлой отрисовке — по ней видно, у кого оценка выросла

// ======== settings — плашка настроек: шестерёнка, ползунок глубины, перерисовка при смене режимов ========
const setOpen=o=>{$('top').classList.toggle('open',o);$('gear').classList.toggle('on',o);$('gear').setAttribute('aria-expanded',o)};
$('gear').onclick=()=>setOpen(!$('top').classList.contains('open'));
document.addEventListener('pointerdown',e=>{if($('top').classList.contains('open')&&!e.target.closest('#sp,#gear'))setOpen(false)});
document.addEventListener('keydown',e=>{if(e.key==='Escape')setOpen(false)});
// двойной ползунок глубины: левая ручка — быстрые оценки, правая — перепроверка жертв (поровну — перепроверки нет)
const depQ=()=>Math.min(+$('dep').value,+$('dep2').value), depR=()=>Math.max(+$('dep').value,+$('dep2').value);
function depUI(){
  const lo=depQ(), hi=depR(), mn=+$('dep').min, mx=+$('dep').max, f=$('drf');
  $('dv').textContent=lo; $('dv2').textContent=hi>lo?hi:'нет';
  f.style.left=`calc(8px + (100% - 16px)*${(lo-mn)/(mx-mn)})`; f.style.width=`calc((100% - 16px)*${(hi-lo)/(mx-mn)})`;
}
$('dep').oninput=$('dep2').oninput=depUI; depUI();
document.querySelectorAll('input[name=ar],input[name=hg],input[name=mt],input[name=ck]').forEach(x=>x.onchange=()=>draw(pos));

// ======== tree — дерево ходов: основная партия и ветки ========
// ---- дерево ходов ----
// Все ходы (основная партия и ветки-«плашки») лежат в дереве root→kids. kids[0] — основное продолжение,
// kids[1..] — ветки. fens/mv/ev/best/lab/pvs — это срез текущей линии (путь от корня до конца выбранной ветки).
function mkNode(parent,m,fen){
  const n={id:++nid,parent,mv:m,fen,ply:parent?parent.ply+1:0,kids:[],sel:0,dx:0,dy:0};
  if(parent)parent.kids.push(n); return n;
}
function newTree(fen0){ botStop(); barH=null; P0=fen0.split(' ')[1]==='b'?1:0; HD=null; nid=0;colN=0;zTop=0; root=mkNode(null,null,fen0); root.ev=0; sel=null; syncLine(root); renderMoves(); }
function syncLine(n){
  const path=[]; for(let x=n;x;x=x.parent)path.unshift(x);
  for(let x=n;x.kids.length;){x=x.kids[x.sel<x.kids.length?x.sel:0];path.push(x)}
  lineNodes=path; fens=path.map(x=>x.fen); mv=path.slice(1).map(x=>x.mv);
  ev=path.map(x=>x.ev); best=path.map(x=>x.best); pvs=path.map(x=>x.pv); lab=path.slice(1).map(x=>x.lab);
  cur=n; pos=n.ply;
}
function markPath(n){ for(let x=n;x.parent;x=x.parent)x.parent.sel=x.parent.kids.indexOf(x); }
function goNode(n){ markPath(n); sel=null; syncLine(n); draw(n.ply); sound(n.ply); }
function setNode(n,o){ // пишем в узел и, если он в текущей линии, в её срез
  Object.assign(n,o); const i=n.ply;
  if(lineNodes[i]===n){ if('ev' in o)ev[i]=n.ev; if('best' in o)best[i]=n.best; if('pv' in o)pvs[i]=n.pv; if('lab' in o&&i)lab[i-1]=n.lab; }
}
function delVar(v){
  const x=v.parent, k=x.kids.indexOf(v); if(k<1)return;
  let inside=false; for(let y=cur;y;y=y.parent)if(y===v)inside=true;
  x.kids.splice(k,1); if(x.sel===k)x.sel=0; else if(x.sel>k)x.sel--;
  syncLine(inside?x:cur); renderMoves(); draw(pos);
}
function delLast(v){   // убрать последний ход ветки; остался один ход — уходит вся ветка
  let l=v; while(l.kids.length)l=l.kids[0];
  if(l===v){delVar(v);return}
  const p=l.parent; if(p.kids.length>1){st('У этого хода есть вложенные ветки — сначала убери их');return}
  p.kids.pop(); p.sel=0;
  syncLine(cur===l?p:cur); renderMoves(); draw(pos);
}
// ======== moves — список ходов: чипы и перетаскиваемые плашки веток ========
// ---- список ходов: чипы + плашки поверх них ----
function chainOf(s){const a=[];for(let x=s;x&&x.lab;x=x.kids[0])a.push(x);return a}
function mixc(hex,a){const n=parseInt(hex.slice(1),16),c=[n>>16,(n>>8)&255,n&255],b=[48,46,43];return 'rgb('+c.map((v,i)=>Math.round(b[i]+(v-b[i])*a)).join(',')+')'}
function chipEl(n,first){
  const e=document.createElement('span'); e.id='n'+n.id; e.className='ch'+(n===cur?' on':'');
  if(n.parent){const i=n.ply,l=n.lab;
    e.innerHTML=(pw(i)?Math.ceil((i+P0)/2)+'. ':(first?(i+P0)/2+'… ':''))+n.mv.san+(l.s?` <b style="color:${l.c}">${l.s}</b>`:'');
  }else e.textContent='Старт';
  e.onclick=()=>{ if(n.ev!==undefined)goNode(n) };
  const vs=n.kids.slice(1).filter(k=>k.col&&k.lab);
  if(vs.length){ // ход, с которого начинаются плашки, помечен их цветом
    const s=100/vs.length;
    e.style.backgroundImage='linear-gradient(90deg,'+vs.map((k,i)=>`${k.col} ${i*s}% ${(i+1)*s}%`).join(',')+')';
    e.style.backgroundSize='100% 3px'; e.style.backgroundRepeat='no-repeat'; e.style.backgroundPosition='bottom';
    for(const k of vs){const d=document.createElement('i');d.className='bm';d.style.background=k.col;
      d.title='Вернуть плашку на место';
      d.onclick=q=>{q.stopPropagation();k.dx=0;k.dy=0;k.free=false;k.z=++zTop;renderMoves()};
      e.appendChild(d);}
  }
  return e;
}
// chain — ходы этого уровня (kids[0]-цепочка); anchors — узлы, у которых могут быть ветки
function mount(cont,chain,anchors,first,pre){
  const els=new Map(), recs=[];
  if(pre){cont.appendChild(pre.el);els.set(pre.n,pre.el)}
  chain.forEach((n,k)=>{const e=chipEl(n,first&&k===0);cont.appendChild(e);els.set(n,e)});
  for(const x of anchors){
    if(x.kids.length<2)continue;
    const k0=x.kids[0], idx=chain.indexOf(k0), cover=idx>=0?chain.slice(idx).map(c=>els.get(c)):[];
    for(let j=1;j<x.kids.length;j++){
      const v=x.kids[j]; if(!v.lab||!v.col)continue;
      recs.push(makePlate(cont,v,j,els.get(x),els.get(k0),cover));
    }
  }
  return recs;
}
function makePlate(cont,v,j,anchorEl,firstEl,cover){
  const el=document.createElement('div'); el.className='plate';
  const svg=document.createElementNS(NS,'svg'), path=document.createElementNS(NS,'path');
  path.setAttribute('stroke',v.col); path.setAttribute('stroke-width','2'); path.setAttribute('stroke-linejoin','round');
  path.setAttribute('fill',mixc(v.col,.3)); svg.appendChild(path); el.appendChild(svg);
  const pg=document.createElement('span'); pg.className='pg'; pg.textContent='⠿'; pg.style.background=v.col;
  pg.title='Потяни, чтобы сдвинуть плашку. Двойной клик — вернуть на место';
  el.appendChild(pg);
  const chain=chainOf(v), sub=mount(el,chain,chain,true,null);   // внутри плашки та же механика: свои ветки — свои плашки
  const px=document.createElement('span'); px.className='px'; px.textContent='×'; px.title='Удалить эту ветку';
  px.onclick=q=>{q.stopPropagation();delVar(v)};
  const pu=document.createElement('span'); pu.className='px'; pu.textContent='⌫'; pu.title='Убрать последний ход ветки'; pu.onclick=q=>{q.stopPropagation();delLast(v)};
  el.appendChild(pu);
  el.appendChild(px);
  const off=(j-1)*7, put=()=>{el.style.transform=v.free?'':`translate(${(v.dx||0)+off}px,${(v.dy||0)+off}px)`};
  const front=()=>{v.z=++zTop;el.style.zIndex=2+v.z};
  path.onpointerdown=front;
  const clampFree=(x,y)=>{ // не даём утащить плашку за экран, считая от её видимого контура
    const vw=document.documentElement.clientWidth, vh=window.innerHeight;
    const L=v.L||0, Rr=v.Rr||(v.el?v.el.offsetWidth:0)||1, H=v.H||(v.el?v.el.offsetHeight:0)||1;
    const minX=scrollX-L, maxX=scrollX+vw-Rr, minY=scrollY, maxY=scrollY+vh-H;
    v.fx=Math.round(Math.min(Math.max(x,minX),Math.max(minX,maxX)));
    v.fy=Math.round(Math.min(Math.max(y,minY),Math.max(minY,maxY)));
  };
  pg.onpointerdown=q=>{
    q.preventDefault(); q.stopPropagation(); front();
    const r0=el.getBoundingClientRect(), x0=parseFloat(el.style.textIndent)||0, ox=q.pageX, oy=q.pageY;
    const fx0=v.free?v.fx:r0.left+scrollX, fy0=v.free?v.fy:r0.top+scrollY, sx=q.pageX-fx0, sy=q.pageY-fy0;
    const mm=m=>{
      if(!v.free){ // сдвинули: плашка отрывается от списка и уходит в слой #fl
        if(Math.abs(m.pageX-ox)+Math.abs(m.pageY-oy)<4)return;
        v.fx=fx0; v.fy=fy0; v.x0=x0; v.free=true; renderMoves();
      }
      clampFree(m.pageX-sx,m.pageY-sy);
      v.el.style.left=v.fx+'px'; v.el.style.top=v.fy+'px';
    };
    const up=()=>{
      removeEventListener('pointermove',mm);removeEventListener('pointerup',up);removeEventListener('pointercancel',up);
      if(!v.free)return;
      // отпустили рядом с ходом-якорем (до 60 px от ручки) — плашка пристёгивается и принимает «ступенчатую» форму
      const hd=(v.el||el).querySelector(':scope>.pg'), a=v.parent&&$('n'+v.parent.id);
      if(!hd||!a)return;
      const hr=hd.getBoundingClientRect(), ar=a.getBoundingClientRect(), hx=hr.left+hr.width/2, hy=hr.top+hr.height/2;
      const dx=Math.max(ar.left-hx,0,hx-ar.right), dy=Math.max(ar.top-hy,0,hy-ar.bottom);
      if(Math.hypot(dx,dy)<=60){
        v.free=false; v.dx=0; v.dy=0; v.fx=0; v.fy=0; renderMoves();
      }
    };
    addEventListener('pointermove',mm);addEventListener('pointerup',up);addEventListener('pointercancel',up);
  };
  pg.ondblclick=()=>{v.dx=0;v.dy=0;v.free=false;renderMoves()};
  (v.free?$('fl'):cont).appendChild(el); v.el=el;
  return {el,svg,path,v,anchorEl,firstEl,cover,sub,put};
}

// контур плашки: ряды (строки списка) в виде «ступенек»; ряды, не касающиеся друг друга, — отдельные куски
function roundPoly(p0,r){
  let p=p0.filter((q,i)=>{const a=p0[(i+p0.length-1)%p0.length];return q[0]!==a[0]||q[1]!==a[1]});
  p=p.filter((q,i)=>{const a=p[(i+p.length-1)%p.length],b=p[(i+1)%p.length];return !((a[0]===q[0]&&q[0]===b[0])||(a[1]===q[1]&&q[1]===b[1]))});
  const n=p.length; if(n<3)return ''; let d='';
  for(let i=0;i<n;i++){
    const a=p[(i+n-1)%n],q=p[i],b=p[(i+1)%n];
    const da=Math.hypot(a[0]-q[0],a[1]-q[1]),db=Math.hypot(b[0]-q[0],b[1]-q[1]),rr=Math.min(r,da/2,db/2);
    const s=[q[0]+(a[0]-q[0])/da*rr,q[1]+(a[1]-q[1])/da*rr],e=[q[0]+(b[0]-q[0])/db*rr,q[1]+(b[1]-q[1])/db*rr];
    d+=(i?'L':'M')+s[0].toFixed(1)+' '+s[1].toFixed(1)+'Q'+q[0].toFixed(1)+' '+q[1].toFixed(1)+' '+e[0].toFixed(1)+' '+e[1].toFixed(1);
  }
  return d+'Z';
}
function shapePath(lf,rt,R){
  let d='',k=0;
  while(k<R){
    let e=k; while(e+1<R&&Math.max(lf[e],lf[e+1])<Math.min(rt[e],rt[e+1])-4)e++;
    const pts=[];
    for(let r=k;r<=e;r++){pts.push([rt[r],r*RH]);pts.push([rt[r],(r+1)*RH]);}
    for(let r=e;r>=k;r--){pts.push([lf[r],(r+1)*RH]);pts.push([lf[r],r*RH]);}
    d+=roundPoly(pts,7); k=e+1;
  }
  return d;
}
function layout(recs,W){
  for(const r of recs){
    const el=r.el, v=r.v; let x0=0,y0=0;
    if(v.free){x0=v.x0||0}else if(r.firstEl){x0=r.firstEl.offsetLeft-M; y0=r.firstEl.offsetTop-M}
    else if(r.anchorEl){x0=r.anchorEl.offsetLeft+r.anchorEl.offsetWidth+M; y0=r.anchorEl.offsetTop-M}
    el.style.cssText=`left:${v.free?v.fx:0}px;top:${v.free?v.fy:y0}px;width:${W}px;text-indent:${x0}px;z-index:${2+(v.z||0)}`;
    const it=[...el.children].filter(c=>c.matches('.pg,.ch,.px')), a=it[0], b=it[it.length-1];
    const R=Math.max(1,Math.round((b.offsetTop-a.offsetTop)/RH)+1);
    const lf=[], rt=[];
    if(v.free){
      // отсоединённая плашка сохраняет ломаную «ступенчатую» форму: ряды подгоняются под содержимое
      const ex=Array.from({length:R},()=>[W,0]);
      for(const c of it){const k=Math.min(R-1,Math.max(0,Math.round((c.offsetTop-a.offsetTop)/RH))),q=ex[k];q[0]=Math.min(q[0],c.offsetLeft);q[1]=Math.max(q[1],c.offsetLeft+c.offsetWidth)}
      let Lm=W,Rm=0; for(const q of ex)if(q[1]){Lm=Math.min(Lm,q[0]);Rm=Math.max(Rm,q[1])}
      const L0=Math.max(0,Lm-M), R0=Math.min(W-1,Rm+M+PAD);
      const f0=ex[0][1]?Math.max(0,ex[0][0]-M):L0, e1=ex[R-1][1]?Math.min(W-1,ex[R-1][1]+M+PAD):R0;
      v.L=Math.min(L0,f0); v.Rr=R0; v.H=R*RH;   // границы видимого контура — для ограничения экраном
      for(let k=0;k<R;k++){lf[k]=k?L0:f0; rt[k]=k<R-1?R0:e1}
    }else{
      let xEnd=b.offsetLeft+b.offsetWidth+M+PAD;
      if(r.firstEl)for(const c of r.cover){ // последняя строка накрывает закрытые ходы целиком, а не обрезает их посередине
        const row=Math.round((c.offsetTop-r.firstEl.offsetTop)/RH);
        if(row===R-1&&c.offsetLeft-M<xEnd)xEnd=Math.max(xEnd,c.offsetLeft+c.offsetWidth+M);
      }
      xEnd=Math.min(W-1,xEnd);
      for(let k=0;k<R;k++){lf[k]=k?1:x0+1; rt[k]=k<R-1?W-1:xEnd}
    }
    r.path.setAttribute('d',shapePath(lf,rt,R));
    r.svg.setAttribute('width',W); r.svg.setAttribute('height',R*RH);
    el.style.height=R*RH+'px'; r.put();
    layout(r.sub,W);
  }
}
function renderMoves(){
  if(!root)return;
  const box=$('moves'), side=$('side'), sc=side.scrollTop;
  box.replaceChildren();
  $('fl').replaceChildren();
  const main=root.kids.length?chainOf(root.kids[0]):[];
  const pre=root.kids.length>1?{n:root,el:chipEl(root,false)}:null;
  const recs=mount(box,main,[root].concat(main),false,pre);
  layout(recs,box.clientWidth||300);
  side.scrollTop=sc; drawGraph(); drawCounts(); drawHdr();
}
let rsT; addEventListener('resize',()=>{clearTimeout(rsT);rsT=setTimeout(renderMoves,120)});
new ResizeObserver(()=>{clearTimeout(rsT);rsT=setTimeout(renderMoves,120)}).observe($('side'));

// ======== graph — график перевеса за партию (сглаженный) и ветки ========
// ---- график перевеса: партия + ветки (цветом плашек); клик — перейти в ход ----
const gPts=[]; let gSig='';// Монотонный кубический сплайн (Fritsch–Carlson): гладкая кривая через все точки без «горбов» —
// между двумя соседними значениями кривая не выходит за них. Возвращает отрезки Безье (x строго растёт).
function monoSegs(pts){
  const n=pts.length, segs=[]; if(n<2)return segs;
  const h=[], d=[], m=new Array(n);
  for(let i=0;i<n-1;i++){h[i]=(pts[i+1][0]-pts[i][0])||1e-6; d[i]=(pts[i+1][1]-pts[i][1])/h[i]}
  m[0]=d[0]; m[n-1]=d[n-2];
  for(let i=1;i<n-1;i++)m[i]=d[i-1]*d[i]<=0?0:(d[i-1]+d[i])/2;   // в экстремумах касательная горизонтальна
  for(let i=0;i<n-1;i++){
    if(d[i]===0){m[i]=m[i+1]=0;continue}
    const a=m[i]/d[i], b=m[i+1]/d[i], s=a*a+b*b;
    if(s>9){const t=3/Math.sqrt(s); m[i]=t*a*d[i]; m[i+1]=t*b*d[i]}
  }
  for(let i=0;i<n-1;i++){
    const [x0,y0]=pts[i], [x1,y1]=pts[i+1], k=h[i]/3;
    segs.push({from:pts[i],to:pts[i+1],c1:[x0+k,y0+m[i]*k],c2:[x1-k,y1-m[i+1]*k]});
  }
  return segs;
}
const fmtPt=q=>q[0].toFixed(1)+' '+q[1].toFixed(1);
const segFwd=ss=>ss.map(s=>`C${fmtPt(s.c1)} ${fmtPt(s.c2)} ${fmtPt(s.to)}`).join('');
const segBack=ss=>ss.slice().reverse().map(s=>`C${fmtPt(s.c2)} ${fmtPt(s.c1)} ${fmtPt(s.from)}`).join('');   // тот же путь задом наперёд
function drawGraph(){
  const box=$('gr'), svg=$('gsv'); if(!root||!box)return;
  const W=box.clientWidth, H=box.clientHeight; if(!W||!H)return;
  const pl=12, pr=12, pt=14, pb=14, iw=W-pl-pr, ih=H-pt-pb, ym=pt+ih/2;
  let maxP=1, sg=W+'x'+H+(flip?'f':'n')+P0; const dfs=n=>{if(n.ply>maxP)maxP=n.ply; sg+='|'+n.id+':'+(n.ev===undefined?'':Math.round(n.ev*1000))+(n.lab?n.lab.s+n.lab.c:'')+(n.col||''); n.kids.forEach(dfs)}; dfs(root); // шкала по самой длинной ветке; sg — отпечаток графика
  if(sg===gSig&&cur&&cur.ev!==undefined){ const gc=svg.querySelector('#gcur'); if(gc){ gc.setAttribute('cx',(pl+cur.ply/maxP*iw).toFixed(1)); gc.setAttribute('cy',(pt+(flip?1+cur.ev:1-cur.ev)/2*ih).toFixed(1)); if(window.ballMark)ballMark(); return } }   // ничего не изменилось — двигаем только кружок
  gSig=sg;
  const X=n=>pl+n.ply/maxP*iw, Y=n=>pt+(flip?1+n.ev:1-n.ev)/2*ih, XY=n=>[X(n),Y(n)];
  const chainFrom=k=>{const a=[];for(let x=k;x&&x.lab&&x.ev!==undefined;x=x.kids[0])a.push(x);return a};
  const lines=[];
  const add=(nodes,col,skip,par)=>{
    const ln={nodes,col,par}; lines.push(ln);
    for(let i=skip;i<nodes.length;i++){const x=nodes[i];
      for(let j=1;j<x.kids.length;j++){const k=x.kids[j];
        if(k.col&&k.lab){const c=chainFrom(k); if(c.length)add([x].concat(c),k.col,1,ln)}}}
  };
  add([root].concat(chainFrom(root.kids[0])),'#9a9894',0);
  for(const ln of lines)ln.segs=monoSegs(ln.nodes.map(XY));   // кривая каждой линии считается один раз: заливка ветки идёт ровно по ней
  let h='';
  for(const ln of lines.slice(1)){ // ветка: бледная зона между её линией и ближайшей линией-предком, которая ещё идёт на этом участке
    const a=ln.nodes, k0=a[0].ply, endP=R=>R.nodes[R.nodes.length-1].ply;
    for(let j=0;j<a.length-1;){
      let R=ln.par; while(R&&endP(R)<k0+j+1)R=R.par;   // родитель закончился — сравниваем с его источником, если тот ушёл дальше
      if(!R){j++;continue}
      let e=j+1; while(e<a.length-1&&endP(R)>=k0+e+1)e++;   // участок, где эталон один и тот же
      const i0=k0+j-R.nodes[0].ply, n=e-j;
      h+=`<path d="M${fmtPt(XY(a[j]))}${segFwd(ln.segs.slice(j,e))}L${fmtPt(XY(R.nodes[i0+n]))}${segBack(R.segs.slice(i0,i0+n))}Z" fill="${ln.col}" fill-opacity=".3"/>`;
      j=e;
    }
  }
  h+=`<line x1="0" x2="${W}" y1="${ym}" y2="${ym}" stroke="rgba(128,128,128,.6)" stroke-dasharray="4 4"/>`;
  gPts.length=0; const seen=new Set();
  lines.forEach((ln,li)=>{
    h+=`<path fill="none" stroke="${ln.col}" stroke-width="${li?2:2.5}" stroke-linejoin="round" stroke-linecap="round" d="M${fmtPt(XY(ln.nodes[0]))}${segFwd(ln.segs)}"/>`;
  });
  lines.forEach((ln,li)=>{
    ln.nodes.forEach((n,k)=>{
      if(seen.has(n))return; seen.add(n);
      const x=X(n), y=Y(n); gPts.push({x,y,n});
      const lb=n.lab, key=lb&&['!!','?','??'].includes(lb.s);   // ключевые ходы: бриллиант, ошибка, зевок
      if(key)h+=`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5" fill="${lb.c}" stroke="#222" stroke-width="1.5"><title>${Math.ceil((n.ply+P0)/2)+(pw(n.ply)?'.':'...')} ${n.mv?n.mv.san:''} ${lb.s} ${lb.n}</title></circle>`;
    });
  });
  if(cur&&cur.ev!==undefined)h+=`<circle id="gcur" cx="${X(cur).toFixed(1)}" cy="${Y(cur).toFixed(1)}" r="8" fill="none" stroke="#fff" stroke-width="2"/>`;
  svg.setAttribute('viewBox',`0 0 ${W} ${H}`); svg.innerHTML=h; if(window.ballMark)ballMark();
}
$('gsv').onclick=e=>{
  const r=$('gsv').getBoundingClientRect(), mx=e.clientX-r.left, my=e.clientY-r.top;
  let b=null,bd=1e9; for(const p of gPts){const d=(p.x-mx)**2+(p.y-my)**2; if(d<bd){bd=d;b=p}}
  if(b&&b.n.ev!==undefined)goNode(b.n);
};
new ResizeObserver(()=>drawGraph()).observe($('gr'));
