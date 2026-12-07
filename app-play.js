// app-play.js — бот, навигация и ходы на доске, партии с chess.com, старт

// ======== bot — «Доиграть с ИИ»: бот выбранного цвета ========
// ---- «Доиграть с ИИ»: бот играет выбранным цветом из текущей позиции, его ходы могут создавать ветки ----
const BOT_DEPTH=12;   // глубина поиска бота
function botMark(){ $('pbw').classList.toggle('on',botSide==='w'); $('pbb').classList.toggle('on',botSide==='b'); }
function botStop(){ botSide=null; $('pc').style.display='none'; $('pa').style.display=''; botMark(); }
function botPick(s){
  if(botSide===s){botStop();return}   // нажали выбранную часть ещё раз — выключить
  botSide=s; botMark();
  flip=s==='w'; if(fens.length)draw(pos);   // бот белыми — я чёрными, доска чёрными вниз (и наоборот)
  botTurn();
}
function botPlan(elo){ // шкала бота: 100…1320 — своя (мелкий поиск, низкий Skill Level, случайные ходы), 1320…3190 — UCI_Elo движка
  if(elo>=1320)return {uci:elo<3190?elo:0, depth:BOT_DEPTH, skill:20, rnd:0};
  const t=(elo-100)/1220;   // 0…1
  return {uci:0, depth:1+Math.round(t*3), skill:Math.round(t*6), rnd:.45*(1-t)};   // чем слабее, тем мельче поиск и чаще случайный ход
}
async function botTurn(){
  if(!botSide||busy||job)return;
  const n=cur, g0=epoch, c=new Chess(n.fen);
  if(c.turn()!==botSide)return;
  if(c.game_over()){st('Партия окончена');return}
  const raw=Math.max(100,Math.min(3190,+$('pel').value||800)), elo=raw<=300?Math.round(100+(raw-100)*1700/200):Math.round(1800+(raw-300)*1390/2890), plan=botPlan(elo);
  let b;
  if(Math.random()<plan.rnd){   // «зевок»: случайный легальный ход
    const ms=c.moves({verbose:true}), m=ms[Math.floor(Math.random()*ms.length)]; b=m.from+m.to;
  }else{
    busy=true; st('ИИ думает…'); let r;
    try{
      await ready;
      if(plan.uci){sf.postMessage('setoption name UCI_LimitStrength value true'); sf.postMessage('setoption name UCI_Elo value '+plan.uci)}
      else sf.postMessage('setoption name Skill Level value '+plan.skill);
      r=await evalEng(n.fen,plan.depth);   // бот играет движком, без таблиц: иначе слабый бот в эндшпиле играл бы идеально
    }catch(e){st(e.message);return}
    finally{ if(sf){sf.postMessage('setoption name UCI_LimitStrength value false'); sf.postMessage('setoption name Skill Level value 20')} busy=false }   // анализ после бота снова на полной силе
    if(g0!==epoch||!botSide||cur!==n)return;   // за время поиска сменили партию, режим или позицию — не ходим
    b=r.best; if(!b||b==='(none)')return;
  }
  await playMove(b.slice(0,2),b.slice(2,4));
}
$('pa').onclick=()=>{ $('pa').style.display='none'; $('pc').style.display='inline-flex'; renderMoves() };
$('pel').oninput=()=>{ $('pev').textContent=$('pel').value };
$('pbw').onclick=()=>botPick('w'); $('pbb').onclick=()=>botPick('b'); $('px').onclick=botStop;

// ======== play — навигация, клавиши, ходы на доске (ветки) ========
function nav(i){ if(i<0||i>=fens.length||ev[i]===undefined)return; goNode(lineNodes[i]); }
$('b0').onclick=()=>nav(0); $('b1').onclick=()=>nav(pos-1);
$('b2').onclick=()=>nav(pos+1); $('b3').onclick=()=>nav(fens.length-1);
$('bf').onclick=()=>{flip=!flip;if(fens.length)draw(pos)};

onkeydown=e=>{ if(e.target.tagName==='TEXTAREA'||e.target.type==='text'||e.target.type==='range'||e.target.type==='number')return; if(e.target.type==='radio'&&e.key.startsWith('Arrow'))e.preventDefault();
  if(e.key==='ArrowLeft')nav(pos-1); if(e.key==='ArrowRight')nav(pos+1);
  if(e.key==='Home')nav(0); if(e.key==='End')nav(fens.length-1);
  if((e.key==='ArrowUp'||e.key==='ArrowDown')&&cur.kids.length>1){ e.preventDefault();
    const k=cur.kids.length; cur.sel=(cur.sel+(e.key==='ArrowDown'?1:k-1))%k; syncLine(cur); draw(pos); } };

// ---- ходы на доске: сыграл не то, что в партии, — появляется плашка с веткой ----
async function evalNode(n){
  const g=new Chess(n.fen);
  if(g.game_over()){setNode(n,{mate:g.in_checkmate(),ev:wp(n.ply,g.in_checkmate()?-10000:0),best:''});return}
  const r=await evalFen(n.fen); setNode(n,{mate:Math.abs(r.cp)>=10000,ev:wp(n.ply,r.cp),best:r.best,pv:r.pv});
}

function autoHint(){ // для режима «Лучший»: досчитать позицию, если её ещё не считали
  if(busy||job||!fens[pos])return;
  if(document.querySelector('input[name=ar]:checked').value!=='next'||best[pos]!==undefined)return;
  const n=cur, g0=epoch; busy=true;
  evalNode(n).catch(()=>{setNode(n,{best:''})}).then(()=>{busy=false; if(g0===epoch)draw(pos)});
}
async function playMove(from,to,promo='q'){
  const n=cur, g0=epoch;
  let node=n.kids.find(k=>k.mv.from===from&&k.mv.to===to&&(!k.mv.promotion||k.mv.promotion===promo));
  if(node&&node.lab){goNode(node);return}                 // этот ход уже есть в партии или ветке — просто переходим
  if(!node){
    const c=new Chess(n.fen), m=c.move({from,to,promotion:promo}); if(!m)return;
    const hadKids=n.kids.length>0;                         // дальше уже были ходы → это ветка, ей нужна плашка
    node=mkNode(n,m,c.fen());
    if(hadKids){node.col=PAL[colN++%PAL.length]; node.z=++zTop}
  }
  node.lab={s:'…',c:'#888',n:'считаю…',tmp:1};
  n.sel=n.kids.indexOf(node); sel=null; syncLine(node);
  const sac=!!sacCandidate(node.ply);                      // строгий предфильтр жертвы, пока fens/mv ещё этой линии
  busy=true;
  try{
    renderMoves(); draw(node.ply); sound(node.ply); st('Думаю…');
    if(n.best===undefined)await evalNode(n);
    await evalNode(node);
    if(g0!==epoch)return;                                  // за это время открыли другую партию
    const s=pw(node.ply)?1:-1, eb=(s*n.ev+1)/2, ea=(s*node.ev+1)/2, loss=Math.max(0,eb-ea);   // EP_loss, 0…1
    const brill=loss<=.02&&sac&&ea>=.45&&eb<=.85;
    setNode(node,{lab:label(loss,brill,node.fen,{isBest:n.best===uci(node.mv)})});
    renderMoves(); draw(pos);
    if(cur===node&&(node.lab===L.br||node.lab===L.blun))sound(node.ply);
    st('');
  }catch(e){st(e.message); if(node.lab&&node.lab.tmp){setNode(node,{lab:L.ok});renderMoves()}}
  finally{busy=false}
}

// ======== games — загрузка партий с chess.com ========
// ---- загрузка партий с chess.com ----
try{$('nick').value=localStorage.getItem('nick')||''}catch(e){}
$('nick').onkeydown=e=>{if(e.key==='Enter')$('load').click()};
// fetch с повторами: сеть/chess.com иногда отвечает «failed to fetch» или 429 — пробуем сами до 6 раз с паузами
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function fget(u,what){
  for(let k=1;k<=6;k++){
    try{ const c=new AbortController(),t=setTimeout(()=>c.abort(),10000); const r=await fetch(u,{signal:c.signal}); clearTimeout(t);
      if(r.ok||(r.status>=400&&r.status<500&&r.status!==429))return r; }catch(e){}
    $('ls').textContent=`${what}: повтор ${k}/6…`; await sleep(Math.min(300*2**k,4000));
  }
  throw new Error('Нет связи с chess.com — попробуй позже');
}
$('load').onclick=async()=>{
  const nick=$('nick').value.trim().toLowerCase(); if(!nick)return;
  $('load').disabled=true; $('glist').innerHTML=''; $('ls').textContent='Ищу…';
  try{
    const r=await fget(`https://api.chess.com/pub/player/${encodeURIComponent(nick)}/games/archives`,'Ищу');
    if(!r.ok)throw new Error(r.status===404?'Ник не найден (пиши точно, как на chess.com)':'Ошибка chess.com: '+r.status);
    const urls=(await r.json()).archives.slice(-3).reverse();
    let games=[];
    for(const u of urls){ // по одному, как просит chess.com
      const g=await fget(u,'Архив'); if(!g.ok)throw new Error('Ошибка chess.com: '+g.status);
      games=games.concat(((await g.json()).games||[]).reverse());
      if(games.length>=30)break;
    }
    games=games.filter(g=>g.pgn&&g.rules==='chess').slice(0,30);
    if(!games.length)throw new Error('Партий не нашлось');
    try{localStorage.setItem('nick',nick)}catch(e){}
    games.forEach(g=>{
      const w=g.white,b=g.black,res=w.result==='win'?'1-0':b.result==='win'?'0-1':'½-½';
      const e=document.createElement('div');
      e.className='gi';
      e.textContent=`${new Date(g.end_time*1000).toLocaleDateString('ru')} · ${g.time_class} · ${w.username} (${w.rating}) — ${b.username} (${b.rating}) · ${res}`;
      e.onclick=()=>{ // если анализ ещё идёт — analyze() сам прервёт его и начнёт эту партию
        $('pgn').value=g.pgn; flip=b.username.toLowerCase()===nick; if($('optAuto').checked)$('lx').click(); analyze();
      };
      $('glist').appendChild(e);
    });
    $('ls').textContent=`Найдено: ${games.length}`;
  }catch(e){$('ls').textContent=e.message}
  finally{$('load').disabled=false; $('lx').hidden=false}
};
// ======== header — ники, взятые фигуры, точность, часы; счётчик ходов ========
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function parseHead(t,n){   // заголовки [White "…"], TimeControl и пометки {[%clk 0:02:59.9]} — по одной на ход
  const H={}, clk=[];
  t.replace(/\[(\w+)\s+"([^"]*)"\]/g,(m,k,v)=>{H[k]=v});
  t.replace(/\[%clk\s+(\d+):(\d+):(\d+(?:\.\d+)?)\]/g,(m,h,mi,s)=>{clk.push(+h*3600+ +mi*60+ +s)});
  const tc=(H.TimeControl||'').match(/^(\d+)(?:\+(\d+))?$/);   // «180+2»; «1/86400» (по переписке) не подходит — тогда базы нет
  return {w:H.White||'Белые',b:H.Black||'Чёрные',we:H.WhiteElo,be:H.BlackElo,res:H.Result||'*',
    base:tc?+tc[1]:null,inc:tc&&tc[2]?+tc[2]:0,clk:clk.length&&clk.length>=n?clk.slice(0,n):null};
}
function fmtT(t){ if(t==null)return '—'; t=Math.max(0,t); const h=Math.floor(t/3600), m=Math.floor(t/60)%60, s=t%60;
  return (h?h+':'+String(m).padStart(2,'0'):m)+':'+(t<20&&!h?s.toFixed(1).padStart(4,'0'):String(Math.floor(s)).padStart(2,'0')); }
function capOf(){ const a={w:[],b:[]}; for(let x=cur;x&&x.parent;x=x.parent)if(x.mv.captured)a[pw(x.ply)?'w':'b'].push(x.mv.captured); return a; }
function accOf(c){   // точность хода 103.1668·e^(−4.354·EP_loss) − 3.1669, среднее с весом = волатильность оценок в окне ±2 хода; книжные ходы не считаются
  const xs=[]; for(let x=root.kids[0];x;x=x.kids[0])xs.push(x);
  let s=0,ws=0;
  xs.forEach((x,i)=>{
    if(x.loss===undefined||(x.lab&&x.lab.book)||(pw(x.ply)?'w':'b')!==c)return;
    const a=Math.max(0,Math.min(100,103.1668*Math.exp(-4.354*x.loss)-3.1669));
    const e=xs.slice(Math.max(0,i-2),i+3).filter(y=>y.ev!==undefined).map(y=>(y.ev+1)*50), mu=e.reduce((p,q)=>p+q,0)/(e.length||1);
    const wt=Math.max(.5,Math.min(12,Math.sqrt(e.reduce((p,q)=>p+(q-mu)**2,0)/(e.length||1))));
    s+=a*wt; ws+=wt;
  });
  return ws?s/ws:null;
}
function clockOf(c){
  const path=[]; for(let x=cur;x&&x.parent;x=x.parent)path.unshift(x);
  let k=0,last=null; for(const x of path)if((pw(x.ply)?'w':'b')===c&&x.clk!==undefined){k++;last=x}
  const left=last?last.clk:HD.base; if(left==null)return null;
  return {left,used:HD.base==null?null:HD.base+k*HD.inc-left};   // потрачено = база + прибавки − осталось
}
function hdrHtml(c){
  const nm=HD?(c==='w'?HD.w:HD.b):(c==='w'?'Белые':'Чёрные'), el=HD?(c==='w'?HD.we:HD.be):'';
  const cp=capOf()[c].sort((a,b)=>VAL[b]-VAL[a]), d=cur?matOf(new Chess(cur.fen).board(),c):0, a=root?accOf(c):null;
  let ck=''; if(HD&&HD.clk){ const q=clockOf(c), u=document.querySelector('input[name=ck]:checked').value==='used';
    ck=`<span class="ck ${c}">${fmtT(q&&(u?q.used:q.left))}</span>`; }
  return `<div class=pi><span class="nk ${c}">${esc(nm)}${el?`<i>${esc(el)}</i>`:''}</span></div><div class=pr><div class=cp>`
    +(cp.length?`<span class="g ${c==='w'?'cb':'cw'}">${cp.map(t=>G[t]+'\uFE0E').join('')}</span>`:'')+(d>0?`<b>+${d}</b>`:'')
    +`</div>${a==null?'':`<span class=ac title="Точность">${a.toFixed(1)}%</span>`}${ck}</div>`;
}
// ---- полоса ходов (настройка «Ходы: Полоса»): по центру текущий ход, полосу крутят пальцем или колесом ----
let ribUser=false;
function drawRib(){
  const r=$('rib'); if(!r||!document.body.classList.contains('rib')||!lineNodes.length)return;
  const key=lineNodes.map(n=>n.id+(n.lab?n.lab.s:'')).join(',');
  if(r.dataset.k!==key){
    r.dataset.k=key; r.replaceChildren();
    for(const n of lineNodes){
      const e=document.createElement('span'); e.className='rc'; e.dataset.p=n.ply;
      if(n.parent){ const l=n.lab; e.innerHTML=(pw(n.ply)?Math.ceil((n.ply+P0)/2)+'. ':(n===lineNodes[1]?(n.ply+P0)/2+'… ':''))+n.mv.san+(l&&l.s?` <b style="color:${l.c}">${l.s}</b>`:''); }
      else e.textContent='Старт';
      e.onclick=()=>ribGo(n.ply); r.appendChild(e);
    }
  }
  let on=null; for(const e of r.children){ const f=+e.dataset.p===pos; e.classList.toggle('on',f); if(f)on=e; }
  if(on&&!ribUser)r.scrollLeft=on.offsetLeft+on.offsetWidth/2-r.clientWidth/2;
}
function ribGo(p){ const n=lineNodes[p]; if(!n||n.ev===undefined||n===cur)return; markPath(n); sel=null; syncLine(n); draw(n.ply); }   // как goNode, но без звука
$('rib').onscroll=()=>{   // ход, оказавшийся по центру, становится текущим
  const r=$('rib'), c=r.scrollLeft+r.clientWidth/2; let b=null,bd=1e9;
  for(const e of r.children){ const d=Math.abs(e.offsetLeft+e.offsetWidth/2-c); if(d<bd){bd=d;b=e} }
  if(!b||+b.dataset.p===pos)return;
  ribUser=true; try{ ribGo(+b.dataset.p) } finally{ ribUser=false }
};
function drawHdr(){
  if(BLD)return;
  const b=$('bar').getBoundingClientRect(), k=$('bcol').getBoundingClientRect();   // ники уезжают влево над шкалу, если она в одном ряду с доской
  $('bcol').style.setProperty('--bw',(b.top<k.bottom&&b.bottom>k.top&&b.left<k.left?k.left-b.left:0)+'px');
  $('pT').innerHTML=hdrHtml(flip?'w':'b'); $('pB').innerHTML=hdrHtml(flip?'b':'w'); drawRib();
}
// ======== balls — шарики ходов вместо табло: площадь = потеря (с авто-коэффициентом k), матовые, проминаются и сохраняют вмятины ========
const BAL={cv:$('cnt').appendChild(document.createElement('canvas')),W:0,H:0,dpr:1,list:[],map:new Map(),raf:0,t:0,run:0,ph:false,sig:'',hov:null,curN:null};
BAL.cx=BAL.cv.getContext('2d');
const BAL_CLICK=5, BAL_RMAX=.15, BK=16, BP=new Float32Array(BK*2);   // BAL_CLICK — шарики мельче не кликаются; BAL_RMAX — радиус самого крупного шарика партии, доля высоты поля; BK — точек контура
const balRGB=h=>{ h=/^#[0-9a-f]{6}$/i.test(h||'')?h:'#9a9894'; return [0,2,4].map(i=>Math.round(parseInt(h.slice(1+i,3+i),16)*.9+14)) };   // чуть приглушаем: матовость
const balC=(c,a)=>`rgba(${c[0]},${c[1]},${c[2]},${a})`;
const balLvl=()=>{ const c=document.body.classList; return c.contains('fx-off')?0:c.contains('fx-light')?1:2 };   // 2 — физика и вмятины, 1 — плавный сдвиг, 0 — плоско
function balLoss(n){   // потеря хода в ожидаемых очках 0…1, как в playMove
  const p=n.parent; if(!p||p.ev===undefined||n.ev===undefined)return null;
  const s=pw(n.ply)?1:-1; return Math.max(0,(s*p.ev+1)/2-(s*n.ev+1)/2);
}
function balWake(ph){ if(ph){BAL.ph=true; BAL.run=0} if(!BAL.raf)BAL.raf=requestAnimationFrame(balTick) }   // ph — запустить физику, иначе только перерисовать
function balDent(b,ang,depth){   // вмятина со стороны ang глубиной depth (доля радиуса); остаётся навсегда, пока шарик не поедет
  depth=Math.min(.4,depth);
  for(let k=0;k<BK;k++){
    const d0=((k*6.2832/BK-ang)%6.2832+6.2832)%6.2832, d=d0>3.1416?6.2832-d0:d0;
    if(d<1.05){ const w=Math.cos(d*1.5), v=depth*w*w; if(v>b.dr[k])b.dr[k]=v; b.tc[k]=1 }
  }
}
function ballSet(){   // шарики = ходы текущей линии; если ничего не изменилось, физика не запускается и положения не трогаются
  if(!BAL.W||!BAL.H||!lineNodes.length||!root)return;
  let mx=0; for(let x=root.kids[0];x;x=x.kids[0]){ const l=balLoss(x); if(l!==null&&l>mx)mx=l }   // самая большая потеря в партии
  const k=1/Math.max(.12,mx);   // k — множитель размера для этой партии: самый крупный шарик всегда одного размера
  const W=BAL.W, H=BAL.H, mid=H/2, Rmax=H*BAL_RMAX, Rmin=Math.max(3,Rmax*.22), pl=10, iw=Math.max(1,W-18), n1=Math.max(1,lineNodes.length-1), items=[];
  let bc=null, sig=W+'x'+H+'f'+(flip?1:0)+'n'+n1+'k'+Math.round(k*100);
  for(let i=1;i<lineNodes.length;i++){
    const n=lineNodes[i]; if(n.col)bc=n.col;
    if(!n.lab||n.lab.tmp)continue; const ls=balLoss(n); if(ls===null)continue;
    items.push({n,ls,i,bc}); sig+='|'+n.id+':'+Math.round(ls*500)+(bc||'');
  }
  if(sig===BAL.sig)return; BAL.sig=sig;
  const keep=new Set();
  for(const {n,ls,i,bc} of items){
    keep.add(n.id);
    const top=pw(n.ply)===!!flip, sd=top?-1:1, tx=pl+(i-.5)/n1*iw;   // сверху те, кто сверху на доске
    const tr=Math.sqrt(Rmin*Rmin+(Rmax*Rmax-Rmin*Rmin)*Math.min(1.3,ls*k));   // площадь = минимум + доля от k·потери: мелкие не пропадают, крупные не гигантские
    let b=BAL.map.get(n.id);
    if(!b){ b={n,x:tx+(Math.random()-.5)*6,y:mid+sd*(tr+2),vx:(Math.random()-.5)*60,vy:sd*(40+Math.random()*80),r:0,al:0,top,jx:Math.random(),jy:Math.random(),dr:new Float32Array(BK),tc:new Uint8Array(BK)}; BAL.map.set(n.id,b); BAL.list.push(b) }   // новый вылетает от линии
    else if(b.top!==top){ b.top=top; b.y=H-b.y; b.vy=-b.vy }
    const q=tr*.88, lo=top?q:mid+q+1, hi=top?mid-q-1:H-q, near=top?hi:lo, far=top?lo:hi;
    b.n=n; b.tx=tx; b.tr=tr; b.ta=1; b.rgb=balRGB(n.lab.c); b.brgb=bc?balRGB(bc):null;
    b.hx=Math.max(q,Math.min(W-q,tx+(b.jx-.5)*Math.min(28,iw/n1*3+6)));   // «дом» шарика: случайная точка своей зоны, ближе к линии чаще
    b.hy=near+(far-near)*.65*b.jy*b.jy;
  }
  for(const b of BAL.list)if(!keep.has(b.n.id)){ b.ta=0; b.tr=0 }
  BAL.list.sort((a,b)=>a.tx-b.tx); balWake(true);
}
function balStep(dt,lvl){
  const W=BAL.W, H=BAL.H, mid=H/2, L=BAL.list; let aw=false, rmax=0, mv=0;
  const e=lvl===0?1:1-Math.exp(-dt*12), fr0=5+BAL.run*5;   // трение растёт со временем: движение гарантированно затухает
  for(const b of L){
    const dr=b.tr-b.r, da=b.ta-b.al; b.r+=dr*e; b.al+=da*e;
    if(Math.abs(dr)>.02||Math.abs(da)>.01)aw=true; else{ b.r=b.tr; b.al=b.ta }
    if(b.r>rmax)rmax=b.r;
    const sd=b.top?-1:1, q=b.r*.88, xLo=q, xHi=W-q, yLo=b.top?q:mid+q+1, yHi=b.top?mid-q-1:H-q;   // границы зоны — стены, линия тоже стена
    if(lvl===2){
      b.vx+=(b.hx-b.x)*40*dt; b.vy+=(b.hy-b.y)*6*dt;   // по горизонтали держит сильнее
      const f=Math.exp(-dt*fr0*(1+3*Math.abs(b.y-b.hy)/(H/2))); b.vx*=f; b.vy*=f;
      const sp=Math.hypot(b.vx,b.vy); if(sp>260){ b.vx*=260/sp; b.vy*=260/sp }
      b.x+=b.vx*dt; b.y+=b.vy*dt;
      if(b.x<=xLo){ b.x=xLo; balDent(b,Math.PI,.12+Math.min(.2,Math.abs(b.vx)/500)); b.vx=Math.abs(b.vx)*.2 }   // у стены шарик приплюснут
      else if(b.x>=xHi){ b.x=xHi; balDent(b,0,.12+Math.min(.2,Math.abs(b.vx)/500)); b.vx=-Math.abs(b.vx)*.2 }
      if(b.y<=yLo){ b.y=yLo; balDent(b,-Math.PI/2,.12+Math.min(.2,Math.abs(b.vy)/500)); b.vy=Math.abs(b.vy)*.2 }
      else if(b.y>=yHi){ b.y=yHi; balDent(b,Math.PI/2,.12+Math.min(.2,Math.abs(b.vy)/500)); b.vy=-Math.abs(b.vy)*.2 }
      mv=Math.max(mv,Math.abs(b.vx)+Math.abs(b.vy));
    }else if(lvl===1){
      b.x+=(b.hx-b.x)*e; b.y+=(b.hy-b.y)*e;
      if(Math.abs(b.hx-b.x)>.2||Math.abs(b.hy-b.y)>.2)aw=true;
    }else{ b.x=b.tx; b.y=mid+sd*b.r }
  }
  if(lvl===2){
    for(let i=0;i<L.length;i++){   // мягкие столкновения: половину перекрытия выталкиваем, остальное — вмятины, они остаются
      const a=L[i]; if(a.al<.3)continue;
      for(let j=i+1;j<L.length&&L[j].tx-a.tx<2*rmax+30;j++){
        const c=L[j]; if(c.al<.3||c.top!==a.top)continue;
        let dx=c.x-a.x, dy=c.y-a.y, d=Math.hypot(dx,dy); const m=a.r+c.r; if(d>=m)continue;
        if(d<.01){dx=.01;dy=0;d=.01}
        const o=m-d, nx=dx/d, ny=dy/d; a.x-=nx*o*.25; a.y-=ny*o*.25; c.x+=nx*o*.25; c.y+=ny*o*.25;
        balDent(a,Math.atan2(ny,nx),o*.5*(c.r/m)/a.r); balDent(c,Math.atan2(-ny,-nx),o*.5*(a.r/m)/c.r);
        const rv=(c.vx-a.vx)*nx+(c.vy-a.vy)*ny;
        if(rv<0){ a.vx+=nx*rv*.5; a.vy+=ny*rv*.5; c.vx-=nx*rv*.5; c.vy-=ny*rv*.5 }
      }
    }
    for(const b of L){   // пока шарик едет, вмятины без контакта потихоньку расправляются; остановился — остаются как есть
      if(Math.abs(b.vx)+Math.abs(b.vy)>25)for(let k=0;k<BK;k++)if(!b.tc[k])b.dr[k]*=Math.exp(-dt*1.2);
      b.tc.fill(0);
    }
    BAL.run+=dt;
    if(mv>3&&BAL.run<6)aw=true;
    else if(!aw)for(const b of L){ b.vx=b.vy=0 }   // остановились: фиксируем, дальше не считаем
  }
  const kp=L.filter(b=>b.ta>0||b.al>.01);   // погасшие убираем
  if(kp.length!==L.length){ for(const b of L)if(!(b.ta>0||b.al>.01))BAL.map.delete(b.n.id); BAL.list=kp }
  return aw;
}
function balPath(cx,b,R){   // гладкий замкнутый контур из BK точек с вмятинами
  for(let k=0;k<BK;k++){ const a=k*6.2832/BK, rr=R*(1-b.dr[k]); BP[2*k]=Math.cos(a)*rr; BP[2*k+1]=Math.sin(a)*rr }
  cx.beginPath(); cx.moveTo((BP[0]+BP[2*BK-2])/2,(BP[1]+BP[2*BK-1])/2);
  for(let k=0;k<BK;k++){ const n=(k+1)%BK; cx.quadraticCurveTo(BP[2*k],BP[2*k+1],(BP[2*k]+BP[2*n])/2,(BP[2*k+1]+BP[2*n+1])/2) }
  cx.closePath();
}
function balDraw(lvl){
  const cx=BAL.cx, W=BAL.W, H=BAL.H; cx.setTransform(BAL.dpr,0,0,BAL.dpr,0,0); cx.clearRect(0,0,W,H);
  cx.strokeStyle='rgba(128,128,128,.6)'; cx.setLineDash([4,4]); cx.beginPath(); cx.moveTo(0,H/2); cx.lineTo(W,H/2); cx.stroke(); cx.setLineDash([]);   // продолжение средней линии графика
  for(const b of BAL.list){
    if(b.al<.02||b.r<.3)continue;
    const cur=b.n===BAL.curN, hv=b===BAL.hov, R=b.r*(cur?1.1:1), c=b.rgb, up=cur?60:hv?28:0, lt=c.map(v=>Math.min(255,v+14+up)), dk=c.map(v=>Math.round(v*.88));
    cx.save(); cx.translate(b.x,b.y); cx.globalAlpha=b.al;
    if(lvl===2)balPath(cx,b,R); else{ cx.beginPath(); cx.arc(0,0,R,0,6.2832) }
    if(lvl){ const g=cx.createRadialGradient(-R*.15,-R*.18,0,0,0,R); g.addColorStop(0,balC(lt,1)); g.addColorStop(.7,balC(up?lt:c,1)); g.addColorStop(1,balC(up?c:dk,1)); cx.fillStyle=g }   // матовая заливка, без блика, края чёткие
    else cx.fillStyle=balC(up?lt:c,1);
    cx.fill();
    if(cur){ cx.strokeStyle='rgba(255,255,255,.75)'; cx.lineWidth=1.5; cx.stroke() }   // текущий ход: ярче и с чёткой светлой кромкой
    if(b.brgb){ if(lvl){ const g=cx.createRadialGradient(0,0,0,0,0,R*.5); g.addColorStop(0,balC(b.brgb,.9)); g.addColorStop(1,balC(b.brgb,0)); cx.fillStyle=g; cx.beginPath(); cx.arc(0,0,R*.5,0,6.2832); cx.fill() }   // оттенок цвета ветви в центре
      else{ cx.fillStyle=balC(b.brgb,1); cx.beginPath(); cx.arc(0,0,R*.3,0,6.2832); cx.fill() } }
    cx.restore();
  }
  cx.globalAlpha=1;
}
function balTick(now){
  BAL.raf=0; const dt=Math.min(.033,(now-(BAL.t||now))/1000)||.016; BAL.t=now;
  const lvl=balLvl(); let aw=false;
  if(BAL.ph){ aw=balStep(dt,lvl); if(!aw)BAL.ph=false }
  balDraw(lvl); if(aw)BAL.raf=requestAnimationFrame(balTick); else BAL.t=0;
}
function balAt(e){   // ближайший кликабельный шарик под пальцем/курсором
  const r=BAL.cv.getBoundingClientRect(), x=e.clientX-r.left, y=e.clientY-r.top; let best=null, bd=1e9;
  for(const b of BAL.list){ if(b.ta<1||b.tr<BAL_CLICK)continue; const R=b.r+2, q=(b.x-x)**2+(b.y-y)**2; if(q<R*R&&q<bd){bd=q;best=b} }
  return best;
}
BAL.cv.onclick=e=>{ const b=balAt(e); if(b)goNode(b.n) };
BAL.cv.onpointermove=e=>{ const h=balAt(e); if(h!==BAL.hov){ BAL.hov=h; BAL.cv.style.cursor=h?'pointer':''; balWake(false) } };
BAL.cv.onpointerleave=()=>{ if(BAL.hov){BAL.hov=null; BAL.cv.style.cursor=''; balWake(false)} };
function ballMark(){ BAL.curN=cur; ballSet(); balWake(false) }   // зовётся из drawGraph: текущий ход светится, линия могла смениться
function drawCounts(){ ballSet() }
new ResizeObserver(()=>{
  const c=$('cnt'), W=c.clientWidth, H=c.clientHeight;
  if(BAL.W&&BAL.H&&W&&H)for(const b of BAL.list){ b.x*=W/BAL.W; b.y*=H/BAL.H }   // старые положения подгоняем под новый размер
  BAL.dpr=Math.min(2,window.devicePixelRatio||1); BAL.W=W; BAL.H=H;
  BAL.cv.width=Math.round(W*BAL.dpr); BAL.cv.height=Math.round(H*BAL.dpr); ballSet(); balWake(false);
}).observe($('cnt'));
document.querySelectorAll('input[name=fxm]').forEach(r=>r.addEventListener('change',()=>setTimeout(()=>{ BAL.sig=''; ballSet() },0)));
// ======== export — PGN (если есть ветки — выбор линии по цвету плашки) и FEN ========
async function dl(name,txt){   // копируем в буфер обмена (на телефоне файл неудобен); если буфер недоступен — скачиваем файл
  try{ await navigator.clipboard.writeText(txt); st('Скопировано в буфер: '+name); return }catch(e){}
  try{ const t=document.createElement('textarea'); t.value=txt; t.style.cssText='position:fixed;opacity:0'; document.body.appendChild(t); t.select(); const ok=document.execCommand('copy'); t.remove(); if(ok){ st('Скопировано в буфер: '+name); return } }catch(e){}
  const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([txt],{type:'text/plain'})); a.download=name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
function lineFrom(n){ const p=[]; for(let x=n;x;x=x.parent)p.unshift(x); for(let x=n;x.kids.length;){x=x.kids[0];p.push(x)} return p.slice(1); }   // от корня через n и дальше по основному продолжению
function pgnOf(nodes,res){
  const h=HD||{}, d=new Date().toISOString().slice(0,10).replace(/-/g,'.');
  let s=`[Event "Разбор"]\n[Site "?"]\n[Date "${d}"]\n[White "${h.w||'?'}"]\n[Black "${h.b||'?'}"]\n[Result "${res}"]\n`+(P0||root.fen!==new Chess().fen()?`[SetUp "1"]\n[FEN "${root.fen}"]\n`:'')+'\n';
  nodes.forEach((n,i)=>{ if(pw(n.ply))s+=Math.ceil((n.ply+P0)/2)+'. '; else if(!i)s+=Math.ceil((n.ply+P0)/2)+'... '; s+=n.mv.san+' '; });
  return s+res+'\n';
}
function exReset(){ $('ex').style.display=''; $('exc').style.display='none'; $('exv').replaceChildren(); $('exg').style.display=$('exf').style.display=''; }
$('ex').onclick=()=>{ $('ex').style.display='none'; $('exc').style.display='inline-flex'; };
$('exx').onclick=exReset;
$('exf').onclick=()=>{ dl('position.fen',cur.fen+'\n'); exReset(); };
$('exg').onclick=()=>{
  const main=root.kids[0]; if(!main){exReset();return}
  const bs=[]; (function walk(n){ n.kids.forEach((k,j)=>{ if(j&&k.col&&k.lab&&!k.lab.tmp)bs.push(k); walk(k); }); })(root);
  if(!bs.length){ dl('game.pgn',pgnOf(lineFrom(main),(HD&&HD.res)||'*')); exReset(); return; }
  $('exg').style.display=$('exf').style.display='none';   // ветки есть — выбираем линию: основная или цветная
  const mk=(txt,col,nodes,res)=>{ const b=document.createElement('button'); b.textContent=txt; b.style.background=col; b.onclick=()=>{ dl('game.pgn',pgnOf(nodes,res)); exReset(); }; $('exv').appendChild(b); };
  mk('Партия','#6b6a67',lineFrom(main),(HD&&HD.res)||'*'); bs.forEach(k=>mk(k.mv.san,k.col,lineFrom(k),'*'));
};
// настройки «игра с ботом» и «экспорт»: прячут свои кнопки
for(const [id,cls] of [['optBot','nobot'],['optExp','noexp'],['optBld','nobld']]){
  try{ $(id).checked=localStorage.getItem(id)!=='0' }catch(e){}
  const ap=()=>document.body.classList.toggle(cls,!$(id).checked); ap();
  $(id).onchange=()=>{ try{localStorage.setItem(id,$(id).checked?'1':'0')}catch(e){} ap(); if(id==='optBot')botStop(); else if(id==='optBld'){ if(BLD)$('bdx').click() } else exReset(); };
}
// настройка «отладка»: по умолчанию выкл; включение показывает последний отчёт движка, выключение убирает его
try{ $('dbg').checked=localStorage.getItem('dbg')==='1' }catch(e){}
if($('dbg').checked&&dbgMsg)st(dbgMsg);
$('dbg').onchange=()=>{ const on=$('dbg').checked; try{localStorage.setItem('dbg',on?'1':'0')}catch(e){} if(on&&dbgMsg)st(dbgMsg); else if(!on&&$('st').textContent===dbgMsg)st(''); };
try{ $('optAuto').checked=localStorage.getItem('optAuto')!=='0' }catch(e){}
$('optAuto').onchange=()=>{ try{localStorage.setItem('optAuto',$('optAuto').checked?'1':'0')}catch(e){} };
try{ $('optSize').checked=localStorage.getItem('optSize')==='1' }catch(e){}
const apSz=()=>document.body.classList.toggle('sz',$('optSize').checked); apSz();   // галочка «менять размеры»: по умолчанию выкл
$('optSize').onchange=()=>{ try{localStorage.setItem('optSize',$('optSize').checked?'1':'0')}catch(e){} apSz() };
// полоса ходов: пока крутишь (колесо/палец/ползунок), выбранный ход меняется сразу — тот, что ближе к центру
{ const sd=$('side'); let until=0,raf=0; const now=()=>performance.now(), rib=()=>document.body.classList.contains('rib');
  Object.defineProperty(window,'rsc',{get:()=>now()<until});   // «идёт прокрутка»: по состоянию ввода, а не по таймеру между событиями — быстрый свайп не срывается
  const pick=()=>{ raf=0;
    const mid=sd.getBoundingClientRect().left+sd.clientWidth/2; let best=null,bd=1e9;
    for(const el of $('moves').querySelectorAll('.ch')){ const r=el.getBoundingClientRect(); if(r.width<2)continue; const d=Math.abs(r.left+r.width/2-mid); if(d<bd){bd=d;best=el} }
    if(best&&!best.classList.contains('on'))best.click(); };
  sd.addEventListener('wheel',()=>{if(rib())until=Math.max(until,now()+500)},{passive:true});
  sd.addEventListener('touchmove',()=>{if(rib())until=Infinity},{passive:true});
  for(const ev of ['touchend','touchcancel'])sd.addEventListener(ev,()=>{if(until===Infinity)until=now()+900},{passive:true});   // инерция после отпускания
  sd.addEventListener('pointerdown',e=>{if(rib()&&e.target===sd)until=Infinity});   // перетаскивание полосы прокрутки
  addEventListener('pointerup',()=>{if(until===Infinity&&rib())until=now()+300});
  sd.addEventListener('scroll',()=>{ if(window.rsc&&rib()&&!raf)raf=requestAnimationFrame(pick) }); }
// ======== main — старт страницы ========
$('pgn').oninput=()=>{flip=false};

// ---- очистка и настройки ----
$('clr').onclick=()=>{ $('pgn').value=''; $('pgn').focus() };   // только поле PGN
$('bc').onclick=async()=>{   // крестик у навигации: ходы, доска и поле PGN
  ++epoch;                                      // ответы движка и бота по старой партии больше не нужны
  if(job){ cancelTok(job.tok); await job.done }  // прерываем анализ
  $('pgn').value=''; sel=null;
  newTree(new Chess().fen()); draw(0); st('');
};
$('lx').onclick=()=>{ $('glist').innerHTML=''; $('ls').textContent=''; $('lx').hidden=true };   // закрыть список партий
try{ $('promo').checked=localStorage.getItem('promo')!=='0' }catch(e){}
$('promo').onchange=()=>{ try{localStorage.setItem('promo',$('promo').checked?'1':'0')}catch(e){} };
// ---- вид ходов: список или полоса ----
try{ document.querySelector('input[name=mvw][value='+(localStorage.getItem('mvw')||'list')+']').checked=true }catch(e){}
const mvwApply=()=>{ const v=document.querySelector('input[name=mvw]:checked').value; try{localStorage.setItem('mvw',v)}catch(e){} document.body.classList.toggle('rib',v==='rib'); $('rib').dataset.k=''; const sd=$('side'); sd.scrollLeft=0; sd.scrollTop=0; $('moves').replaceChildren(); $('fl').replaceChildren(); renderMoves(); if(root&&typeof pos==='number')draw(pos); };
document.querySelectorAll('input[name=mvw]').forEach(x=>x.onchange=mvwApply); mvwApply();
// ---- старт: доска видна сразу (грузится последним, когда всё остальное уже определено) ----
if(location.protocol==='file:')st('Открой через http:// (python -m http.server), двойной клик не работает');
if(typeof Chess!=='undefined'){ newTree(new Chess().fen()); draw(0); }
else st('chess.js не загрузился (нет интернета или блокировка CDN)');
// высота счётчика = высота графика (юзер тянет угол #gr — счётчик растёт следом)
{
  const sync=()=>{
    const g=document.getElementById('gr');
    const c=document.getElementById('cnt');
    if(!g||!c)return;
    const h=g.getBoundingClientRect().height;
    if(h>0) c.style.height=h+'px';
  };
  if(window.ResizeObserver) new ResizeObserver(sync).observe(document.getElementById('gr'));
  sync();
  addEventListener('load',sync);
}
// ======== build — режим «Построение»: фигуры ставятся и двигаются как угодно, за доской — удаляются ========
const BTY=['k','q','r','b','n','p'];
function bTray(){
  const top=flip?'w':'b', h=c=>'<div class=tray>'+BTY.map(t=>`<span class="pc ${c==='w'?'pw':'pb'}" data-t="${t}" data-c="${c}">${G[t]}\uFE0E</span>`).join('')+'</div>';
  $('pT').innerHTML=h(top); $('pB').innerHTML=h(top==='w'?'b':'w');
}
function bDraw(){
  if(!CELL.length)buildBoard();
  for(let r=0;r<8;r++)for(let f=0;f<8;f++){
    const R=flip?7-r:r, F=flip?7-f:f, p=BLD.b[R][F], k=r*8+f, C=CELL[k];
    C.sig='b'; C.h=null; C.z=null; GH[k].className='e'; GM[k].className='e';
    C.el.className='sq '+((R+F)%2?'d':'l');
    C.el.innerHTML=p?`<span class="pc ${p.color==='w'?'pw':'pb'}">${G[p.type]}\uFE0E</span>`:'';
  }
  $('gH').style.display='none'; $('gM').style.display='none'; $('ov').innerHTML='';
  $('bdt').textContent='Ход: '+(BLD.turn==='w'?'белых':'чёрных'); bTray();
}
function bFen(){
  const is=(r,f,t,c)=>{const p=BLD.b[r][f]; return !!p&&p.type===t&&p.color===c};
  const rows=BLD.b.map(row=>{ let s='',n=0; for(const p of row){ if(!p)n++; else{ if(n){s+=n;n=0} s+=p.color==='w'?p.type.toUpperCase():p.type } } return s+(n||'') });
  let cs=''; if(is(7,4,'k','w')){ if(is(7,7,'r','w'))cs+='K'; if(is(7,0,'r','w'))cs+='Q' }
  if(is(0,4,'k','b')){ if(is(0,7,'r','b'))cs+='k'; if(is(0,0,'r','b'))cs+='q' }
  return rows.join('/')+' '+BLD.turn+' '+(cs||'-')+' - 0 1';
}
function bOff(){ BLD=null; document.body.classList.remove('bld'); $('bdc').style.display='none'; $('bdb').style.display=''; }
$('bdb').onclick=()=>{
  botStop();
  const g=cur&&cur.fen?new Chess(cur.fen):null;
  BLD={b:g?g.board().map(r=>r.map(p=>p&&{type:p.type,color:p.color})):Array.from({length:8},()=>Array(8).fill(null)), turn:g?g.turn():'w'};
  document.body.classList.add('bld'); $('bdb').style.display='none'; $('bdc').style.display='inline-flex'; bDraw();
};
$('bde').onclick=()=>{ if(BLD){BLD.b=Array.from({length:8},()=>Array(8).fill(null)); bDraw()} };
$('bds').onclick=()=>{ if(BLD){BLD.b=new Chess().board().map(r=>r.map(p=>p&&{type:p.type,color:p.color})); BLD.turn='w'; bDraw()} };
$('bdt').onclick=()=>{ if(BLD){BLD.turn=BLD.turn==='w'?'b':'w'; bDraw()} };
$('bdx').onclick=()=>{ bOff(); if(fens.length)draw(pos); else{ CELL.forEach(C=>{C.sig='';C.el.innerHTML=''}); $('pT').innerHTML=$('pB').innerHTML='' } };
$('bdok').onclick=()=>{
  const all=BLD.b.flat().filter(Boolean), kw=all.filter(p=>p.type==='k'&&p.color==='w').length, kb=all.filter(p=>p.type==='k'&&p.color==='b').length;
  if(kw!==1||kb!==1){st('Нужно ровно по одному королю каждого цвета');return}
  if(BLD.b[0].concat(BLD.b[7]).some(p=>p&&p.type==='p')){st('Пешки не могут стоять на 1-й и 8-й линиях');return}
  const f=bFen(); if(!new Chess().validate_fen(f).valid){st('Позиция не читается');return}
  $('pgn').value=f; bOff(); analyze();
};
$('bf').addEventListener('click',()=>{ if(BLD)bDraw() });
{ // перетаскивание: из лотка или с доски; отпустил за доской — фигура удалена
  let drag=null;
  const sqAt=(x,y)=>{ const r=$('board').getBoundingClientRect(); if(x<r.left||x>=r.right||y<r.top||y>=r.bottom)return null;
    const f=Math.floor((x-r.left)/r.width*8), q=Math.floor((y-r.top)/r.height*8); return [flip?7-q:q, flip?7-f:f] };
  const mvD=e=>{ drag.el.style.left=e.clientX+'px'; drag.el.style.top=e.clientY+'px' };
  document.addEventListener('pointerdown',e=>{
    if(!BLD)return; let t,c;
    const tp=e.target.closest('.tray .pc');
    if(tp){t=tp.dataset.t; c=tp.dataset.c}
    else if(e.target.closest('#board')){ const s=sqAt(e.clientX,e.clientY), p=s&&BLD.b[s[0]][s[1]]; if(!p)return; t=p.type; c=p.color; BLD.b[s[0]][s[1]]=null; bDraw() }
    else return;
    e.preventDefault();
    const el=document.createElement('span'); el.className='pc bdrag '+(c==='w'?'pw':'pb'); el.textContent=G[t]+'\uFE0E';
    el.style.fontSize=($('board').clientWidth/8*.85)+'px'; document.body.appendChild(el); drag={el,t,c}; mvD(e);
  });
  document.addEventListener('pointermove',e=>{ if(drag)mvD(e) });
  const end=e=>{ if(!drag)return; const s=sqAt(e.clientX,e.clientY); if(s&&e.type==='pointerup')BLD.b[s[0]][s[1]]={type:drag.t,color:drag.c}; drag.el.remove(); drag=null; bDraw() };
  document.addEventListener('pointerup',end); document.addEventListener('pointercancel',end);
}
try{ screen.orientation&&screen.orientation.lock&&screen.orientation.lock('portrait').catch(()=>{}) }catch(e){}