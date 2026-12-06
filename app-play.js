// app-play.js — бот, навигация и ходы на доске, партии с chess.com, старт

// ======== bot — «Доиграть с ИИ»: бот выбранного цвета ========
// ---- «Доиграть с ИИ»: бот играет выбранным цветом из текущей позиции, его ходы могут создавать ветки ----
const BOT_DEPTH=12;   // глубина поиска бота
function botMark(){ for(const [id,s] of [['pbw','w'],['pbb','b']]){ const b=$(id); b.style.position='relative'; b.style.zIndex=botSide===s?'2':'1'; b.style.outline=botSide===s?'2px solid #d97757':''; } }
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
  const b=$('bar').getBoundingClientRect(), k=$('bcol').getBoundingClientRect();   // ники уезжают влево над шкалу, если она в одном ряду с доской
  $('bcol').style.setProperty('--bw',(b.top<k.bottom&&b.bottom>k.top&&b.left<k.left?k.left-b.left:0)+'px');
  $('pT').innerHTML=hdrHtml(flip?'w':'b'); $('pB').innerHTML=hdrHtml(flip?'b':'w'); drawRib();
}
const CNT=[['!!','Бриллиантовые','#26c2a3'],['!','Сильные','#5c8bb0'],['★','Лучшие','#81b64c'],['✓','Отличные','#96bc4b'],['📖','Дебют','#a88865'],['','Хорошие','#9a9894'],['?!','Неточности','#f7c631'],['?','Ошибки','#e58f2a'],['✗','Упущенные','#e0629c'],['??','Зевки','#ca3431']];function drawCounts(){   // сколько ходов каждого вида у белых (слева) и у чёрных (справа), основная линия
  const el=$('cnt'); if(!el||!root)return;
  const c={w:{},b:{}};
  for(let x=root.kids[0];x;x=x.kids[0]){ if(!x.lab||x.lab.tmp)continue; const s=c[pw(x.ply)?'w':'b']; s[x.lab.s]=(s[x.lab.s]||0)+1; }
  el.innerHTML=CNT.map(([k,t,col])=>`<div title="${t}"><span>${c.w[k]||0}</span><b style="color:${col}">${k||'·'}</b><span>${c.b[k]||0}</span></div>`).join('');
}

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
for(const [id,cls] of [['optBot','nobot'],['optExp','noexp']]){
  try{ $(id).checked=localStorage.getItem(id)!=='0' }catch(e){}
  const ap=()=>document.body.classList.toggle(cls,!$(id).checked); ap();
  $(id).onchange=()=>{ try{localStorage.setItem(id,$(id).checked?'1':'0')}catch(e){} ap(); if(id==='optBot')botStop(); else exReset(); };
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