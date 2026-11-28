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
  const elo=Math.max(100,Math.min(3190,+$('pel').value||800)), plan=botPlan(elo);
  let b;
  if(Math.random()<plan.rnd){   // «зевок»: случайный легальный ход
    const ms=c.moves({verbose:true}), m=ms[Math.floor(Math.random()*ms.length)]; b=m.from+m.to;
  }else{
    busy=true; st('ИИ думает…'); let r;
    try{
      await ready;
      if(plan.uci){sf.postMessage('setoption name UCI_LimitStrength value true'); sf.postMessage('setoption name UCI_Elo value '+plan.uci)}
      else sf.postMessage('setoption name Skill Level value '+plan.skill);
      r=await evalFen(n.fen,plan.depth);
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
    const s=node.ply%2?1:-1, before=s*n.ev, after=s*node.ev, loss=before-after;
    const brill=loss<.02&&sac&&after>-.1&&before<.6;
    setNode(node,{lab:label(loss,brill)});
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
$('load').onclick=async()=>{
  const nick=$('nick').value.trim().toLowerCase(); if(!nick)return;
  $('load').disabled=true; $('glist').innerHTML=''; $('ls').textContent='Ищу…';
  try{
    const r=await fetch(`https://api.chess.com/pub/player/${encodeURIComponent(nick)}/games/archives`);
    if(!r.ok)throw new Error(r.status===404?'Ник не найден (пиши точно, как на chess.com)':'Ошибка chess.com: '+r.status);
    const urls=(await r.json()).archives.slice(-3).reverse();
    let games=[];
    for(const u of urls){ // по одному, как просит chess.com
      const g=await fetch(u); if(!g.ok)throw new Error('Ошибка chess.com: '+g.status);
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
        $('pgn').value=g.pgn; flip=b.username.toLowerCase()===nick; analyze();
      };
      $('glist').appendChild(e);
    });
    $('ls').textContent=`Найдено: ${games.length}`;
  }catch(e){$('ls').textContent=e.message}
  finally{$('load').disabled=false; $('lx').hidden=false}
};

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
// ---- старт: доска видна сразу (грузится последним, когда всё остальное уже определено) ----
if(location.protocol==='file:')st('Открой через http:// (python -m http.server), двойной клик не работает');
if(typeof Chess!=='undefined'){ newTree(new Chess().fen()); draw(0); }
else st('chess.js не загрузился (нет интернета или блокировка CDN)');
