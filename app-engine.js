// app-engine.js — Stockfish, звуки, разметка партии и перепроверка жертв

// ======== engine — Stockfish в воркере: очередь запросов, остановка поиска ========
// ---- движок ----
function nativeSf(){   // нативный Stockfish из APK (window.SF); null — тогда работает WASM
  try{ if(!window.SF||!SF.start)return null;
    const L=new Set(), o={onerror:null,postMessage:c=>SF.send(String(c)),addEventListener:(t,f)=>{if(t==='message')L.add(f)},removeEventListener:(t,f)=>{L.delete(f)}};
    window.sfOnLine=s=>{for(const f of [...L])f({data:s})};
    return SF.start()?o:null;
  }catch(e){return null}
}
let sf, ready; const NAT=nativeSf(); let THR=NAT?Math.max(1,Math.min(6,(navigator.hardwareConcurrency||4)-2)):(self.crossOriginIsolated?Math.max(1,Math.min(4,(navigator.hardwareConcurrency||2)-1)):1); try{const s=+localStorage.getItem('thr'); if(NAT&&s>=1)THR=Math.min(7,s)}catch(e){}
ready=new Promise((res,rej)=>{
  try{ sf=NAT||new Worker(ENGINE); }catch(e){ rej(new Error('Не могу запустить '+ENGINE+': '+e.message)); return; }
  sf.onerror=e=>rej(new Error('Движок не загрузился: проверь, что '+ENGINE+' и .wasm лежат рядом с index.html, и страница открыта через http://'));
  const t=setTimeout(()=>rej(new Error('Движок не отвечает (20 с)')),20000);
  const h=e=>{const l=String(e.data).trim();
    if(l==='uciok'){sf.postMessage('setoption name Threads value '+THR);sf.postMessage('setoption name Hash value 64');sf.postMessage('isready');}
    if(l==='readyok'){clearTimeout(t);sf.removeEventListener('message',h);res();}};
  sf.addEventListener('message',h);
  sf.postMessage('uci');
});
ready.then(()=>dbg('Движок готов, потоков: '+THR+' | '+(NAT?'нативный Stockfish':'WASM '+ENGINE+' isolated='+self.crossOriginIsolated+' SAB='+(typeof SharedArrayBuffer))),e=>st(e.message));
{const te=$('thr'); if(te){ te.value=THR; $('thv').textContent=THR; te.oninput=()=>{ $('thv').textContent=te.value }; te.onchange=()=>{ const v=Math.max(1,Math.min(7,+te.value||1)); te.value=v; $('thv').textContent=v; THR=v; try{localStorage.setItem('thr',v)}catch(e){} if(!running)sf.postMessage('setoption name Threads value '+v); }; }}   // если идёт анализ — применится при следующем запуске
// ======== book — названия дебютов: папка openings/ с a.tsv…e.tsv (eco, name, pgn) рядом с index.html ========
const posKey=f=>f.split(' ').slice(0,3).join(' ');   // позиция без счётчиков и en passant — так находятся и перестановки ходов
let OPN=null;
const bookOf=fen=>OPN&&OPN.get(posKey(fen));
const openingsReady=(async()=>{
  try{
    if(typeof Chess==='undefined')return;
    try{ const c=JSON.parse(localStorage.getItem('opn1')||'null'); if(c&&c.length>1000){ OPN=new Map(c); return } }catch(e){}
    const rows=[], M=new Map();
    const parts=await Promise.all([...'abcde'].map(f=>fetch('openings/'+f+'.tsv').then(r=>r.ok?r.text():null)));
    if(parts.some(p=>p===null))return;
    for(const p of parts)rows.push(...p.split('\n').slice(1));
    for(let i=0;i<rows.length;i++){
      const [eco,name,pgn]=rows[i].trim().split('\t'); if(!pgn)continue;
      const g=new Chess(); let ok=true;
      for(const s of pgn.split(/\s+/))if(!/^\d+\.+$/.test(s)&&!g.move(s,{sloppy:true})){ok=false;break}
      const k=posKey(g.fen()); if(ok&&!M.has(k))M.set(k,{eco,name});
      if(i%150===0)await new Promise(res=>setTimeout(res));   // не вешаем страницу
    }
    OPN=M; try{localStorage.setItem('opn1',JSON.stringify([...M]))}catch(e){}
  }catch(e){}
})();{ const bt=$('boot'), tm=setTimeout(()=>bt&&bt.remove(),30000);
  Promise.allSettled([ready,openingsReady]).then(()=>{ clearTimeout(tm); if(bt){ bt.classList.add('off'); setTimeout(()=>bt.remove(),400) } }); }
// ======== tablebase — эндшпиль до 7 фигур через lichess API (сами таблицы весят сотни ГБ) ========
const TB=new Map(); let tbOff=0;
async function tbProbe(fen){
  const p=fen.split(' ');
  if(p[2]!=='-'||p[0].replace(/[^a-z]/gi,'').length>7||Date.now()<tbOff)return null;   // с правами рокировки и с >7 фигурами таблиц нет
  const k=p.slice(0,4).join(' '); if(TB.has(k))return TB.get(k);
  try{
    const ac=new AbortController(), t=setTimeout(()=>ac.abort(),4000);
    const r=await fetch('https://tablebase.lichess.ovh/standard?fen='+encodeURIComponent(fen),{signal:ac.signal}); clearTimeout(t);
    if(!r.ok)throw new Error(r.status);
    const j=await r.json(), c=j.category, m=j.moves&&j.moves[0]; let res=null;
    if(c!=='unknown'){   // оценка со стороны, которая ходит; cursed-win / blessed-loss / draw — ничья
      const cp=(c==='win'||c==='maybe-win')?3000:(c==='loss'||c==='maybe-loss')?-3000:0;
      res={cp,best:m?m.uci:'',pv:m?[m.uci]:[]};
    }
    TB.set(k,res); return res;
  }catch(e){ tbOff=Date.now()+60000; return null; }   // нет сети / лимит — минуту обходимся движком
}
async function evalFen(fen,depth,tok){
  if(tok&&tok.cancel)return{cp:0,best:'',pv:[],cancelled:true};
  const t=await tbProbe(fen);
  if(t)return{...t,cancelled:!!(tok&&tok.cancel)};
  return evalEng(fen,depth,tok);
}
// Запросы к движку идут строго по очереди. tok.cancel=true (через cancelTok) обрывает поиск командой stop.
let running=null, engQ=Promise.resolve();
function evalEng(fen,depth,tok){
  const p=engQ.then(()=>{
    if(tok&&tok.cancel)return{cp:0,best:'',pv:[],cancelled:true};
    return new Promise(res=>{
      let cp=0,cp2=null,pv=[];
      const h=e=>{const l=e.data; if(typeof l!=='string')return;
        const m=l.match(/score (cp|mate) (-?\d+)/), k=l.match(/multipv (\d+)/), pi=k?+k[1]:1;
        if(m){ const v=m[1]=='cp'?+m[2]:(m[2]>0?1:-1)*(100000-Math.abs(+m[2])); if(pi===1)cp=v; else if(pi===2)cp2=v; }   // мат в N: ±(100000−N)
        const q=l.match(/ pv (.+)$/); if(q&&pi===1)pv=q[1].trim().split(' ');
        if(l.startsWith('bestmove')){sf.removeEventListener('message',h);running=null;res({cp,cp2,best:l.split(' ')[1],pv,cancelled:!!(tok&&tok.cancel)});}};
      sf.addEventListener('message',h);
      running=tok||null;
      sf.postMessage('setoption name MultiPV value 2'); sf.postMessage('position fen '+fen); sf.postMessage('go depth '+((depth||depQ())));
    });
  });
  engQ=p.catch(()=>{}); return p;
}
function cancelTok(tok){ tok.cancel=true; if(running===tok)sf.postMessage('stop'); }

// ======== sound — звуки ходов (генерируются кодом) ========
// ---- звук (генерируется кодом) ----
let ac;
function tone(f,d,t='sine',v=.15,at=0){
  const o=ac.createOscillator(),g=ac.createGain(),s=ac.currentTime+at;
  o.type=t;o.frequency.value=f;g.gain.setValueAtTime(v,s);
  g.gain.exponentialRampToValueAtTime(.001,s+d);
  o.connect(g);g.connect(ac.destination);o.start(s);o.stop(s+d);
}
function sound(i){
  if(!i||!$('snd').checked)return; ac=ac||new AudioContext();
  const m=mv[i-1],l=lab[i-1];
  if(l===L.br){[523,659,784,1047].forEach((f,k)=>tone(f,.15,'sine',.15,k*.07));return}
  if(l===L.blun){tone(140,.3,'sawtooth',.1);return}
  if(m.san.includes('#')){[392,330,262].forEach((f,k)=>tone(f,.25,'triangle',.15,k*.15));return}
  if(m.san.includes('+'))tone(700,.12,'square',.08,.05);
  if(m.captured){tone(170,.12,'square',.07);tone(1100,.05,'sine',.12);tone(600,.09,'sine',.1,.03)}
  else if(m.san[0]==='O'){tone(300,.06,'triangle');tone(380,.06,'triangle',.15,.08)}
  else tone(330,.07,'triangle');
}
function isSac(g,m){
  const pv=V[m.piece], gain=m.captured?V[m.captured]:0;
  if(pv-gain<2)return false;
  return g.moves({verbose:true}).some(x=>x.to===m.to&&x.captured&&V[x.piece]<pv);
}
// ======== analysis — разметка партии: метки ходов, анализ, перепроверка жертв (бриллианты) ========
function label(loss,brill,fen,x){   // loss — EP_loss (0…1); x={isBest,great,miss}
  const bk=fen&&bookOf(fen); if(bk)return{s:'📖',c:'#a88865',n:bk.name,book:1};   // ход приводит в позицию из дебютной книги
  x=x||{}; if(brill)return L.br; if(x.forced)return L.forced; if(x.miss)return L.miss; if(x.great)return L.great;
  if(x.isBest||loss<=0)return L.best; if(loss<=.02)return L.exc; if(loss<=.05)return L.ok;
  if(loss<=.1)return L.inac; if(loss<=.2)return L.mis; return L.blun;
}

// ---- анализ: можно прервать кнопкой «Стоп» или выбором другой партии ----
$('go').onclick=()=>{ if(job){st('Останавливаю…');stopJob();return} analyze(); };
function stopJob(){ if(!job)return Promise.resolve(); cancelTok(job.tok); return job.done; }
async function analyze(){
  const my=++epoch;
  if(job){ cancelTok(job.tok); await job.done; }   // прерываем текущий анализ и ждём, пока движок освободится
  if(my!==epoch)return;                            // пока ждали, попросили другую партию — эта уже не нужна
  const tok={cancel:false}, j={tok}; job=j;
  $('go').textContent='Стоп';
  j.done=run(tok).then(()=>{},()=>{}).then(()=>{
    if(job===j){ job=null; $('go').textContent='Разметить'; if(tok.cancel&&my===epoch)st('Остановлено'); }
  });
  return j.done;
}
async function run(tok){
  try{
    if(typeof Chess==='undefined')throw new Error('chess.js не загрузился (нет интернета или блокировка CDN)');
    st('Жду движок…'); await ready; await openingsReady; if(tok.cancel)return;
    sf.postMessage('ucinewgame');   // чистим хэш: одинаковая партия на одной глубине даёт повторяемый результат
    const raw=$('pgn').value.trim().replace(/\s+/g,' ');   // вместо PGN можно вставить FEN: позиция станет стартом
    if(/^[rnbqkpRNBQKP1-8\/]+ [wb] \S+ \S+( \d+ \d+)?$/.test(raw)){
      const f=raw.split(' ').length<6?raw+' 0 1':raw;
      if(!new Chess().validate_fen(f).valid)throw new Error('FEN не читается');
      newTree(f); syncLine(root); draw(0); await evalNode(root); if(tok.cancel)return; draw(0); st('Готово'); return;
    }
    const txt=$('pgn').value.replace(/\r/g,'')
      .replace(/\{[^}]*\}/g,' ').replace(/\[[^\]]*\]/g,' ')
      .replace(/\([^()]*\)/g,' ').replace(/\$\d+/g,'')
      .replace(/\s+/g,' ').replace(/\s*(1-0|0-1|1\/2-1\/2|\*)\s*$/,'').trim();
    const c=new Chess();
    if(!c.load_pgn(txt,{sloppy:true}))throw new Error('PGN не читается. Вставь его целиком, с заголовками [Event …] или хотя бы список ходов');
    const hist=c.history({verbose:true});
    if(!hist.length)throw new Error('В PGN нет ходов');
    const g=new Chess(); newTree(g.fen());           // новое дерево: ветки прошлой партии исчезают вместе с ней
    const chain=[root];                              // строим узлы: root → ходы партии
    for(const m of hist){ g.move(m); chain.push(mkNode(chain[chain.length-1],m,g.fen())); }
    HD=parseHead($('pgn').value,hist.length);        // ники и часы из PGN
    if(HD.clk) chain.forEach((n,k)=>{ if(k) n.clk=HD.clk[k-1]; });
    syncLine(root); draw(0); tok.live=true;   // дерево готово — теперь на доске можно ходить
    const ds=depQ()>=12?[8,depQ()]:[depQ()];   // быстрый проход (глубина 8) даёт общую картину, основной её уточняет
    for(let pi=0;pi<ds.length;pi++){
      const d=ds[pi], fin=pi===ds.length-1, sfx=ds.length>1?` · проход ${pi+1}/${ds.length}`:'';
      let prev=await evalFen(root.fen,d,tok); if(tok.cancel)return;
      setNode(root,{mate:Math.abs(prev.cp)>=10000,ev:wp(0,prev.cp),best:prev.best}); draw(pos);
      for(let i=1;i<chain.length;i++){
        const n=chain[i], m=n.mv, g2=new Chess(n.fen);
        const r=g2.in_checkmate()?{cp:-10000}:g2.game_over()?{cp:0}:await evalFen(n.fen,d,tok);
        if(tok.cancel)return;
        const eb=epOf(prev.cp), ea=epOf(-r.cp), loss=Math.max(0,eb-ea);   // EP_loss: потеря ожидаемых очков, 0…1
        const pm=chain[i-1].mv, pl=chain[i-1].lab, recap=!!(m.captured&&pm&&pm.captured&&pm.to===m.to);
        const x={isBest:prev.best===uci(m),forced:new Chess(chain[i-1].fen).moves().length===1,missMate:prev.cp>=90000&&-r.cp<90000&&prev.best!==uci(m),
          great:loss<=.01&&prev.cp2!=null&&eb-epOf(prev.cp2)>=.15&&!recap,   // единственный/сильный ход, не простое взятие обратно
          miss:i>1&&!!pl&&(pl===L.mis||pl===L.blun)&&eb>=.7&&loss>=.1&&ea<=.55};   // соперник ошибся, а ход не наказал
        const brill=fin&&depR()<=depQ()&&loss<=.02&&ea>=.45&&eb<=.85&&!!sacCandidate(i,chain);   // «!!» — только на последнем проходе или в перепроверке
        setNode(n,{lab:label(loss,brill,n.fen,x),x,loss,mate:Math.abs(r.cp)>=10000,ev:wp(i,r.cp),best:r.best,pv:r.pv});
        {const t0=performance.now(); renderMoves(); dlog('render',Math.round(performance.now()-t0)+' мс')} prev=r; st(`${i}/${chain.length-1}${sfx}`);
      }
    }
    if(depR()>depQ())await recheck(tok,chain); if(tok.cancel)return; st('Готово');
  }catch(e){ st(e.message); }
}

// ---- перепроверка жертв ----
function sacCandidate(i,ch){   // ch — цепочка узлов разметки; без неё берём fens/mv текущей линии
  const F=ch?(k=>ch[k].fen):(k=>fens[k]), m=ch?ch[i].mv:mv[i-1], g0=new Chess(F(i-1)), gi=new Chess(F(i)), me=g0.turn();
  const tb=threat(g0.board(),me), ta=threat(gi.board(),me);
  // жертва — только фигура, которая под бой попала из-за этого хода
  const fresh=s=>(s in ta)&&!((s===m.to?m.from:s) in tb);
  let c=null;
  for(const x of gi.moves({verbose:true}))
    if(x.captured && fresh(x.to) && V[x.captured]>=3 && (!c || V[x.captured]>V[c.captured])) c=x;
  if(!c) return null;
  const gc=new Chess(F(i));
  gc.move({from:c.from, to:c.to, promotion:c.promotion});
  const base=matOf(g0.board(),me), dCap=matOf(gc.board(),me)-base;
  if(dCap > -2) return null; // меньше 2 единиц — не жертва
  return {i, c, gc, base, dCap};
}
// ---- перепроверка жертв по спецификации (заменяет старую recheck) ----
async function recheck(tok,chain){
  const LOSS_CP=25, COMP_MARGIN=50, MIN_AFTER=60;
  const rd=depR(), cache=new Map();
  // Умный кэш: игнорируем счётчики полуходов и взятий на взятии, чтобы реже бить в движок
  const key=f=>f.split(' ').slice(0,4).join(' '); 
  const deep=async(f,d)=>{const k=key(f)+'@'+d; if(!cache.has(k)){const r=await evalFen(f,d,tok); if(tok.cancel)return r; cache.set(k,r)} return cache.get(k)};
  const lo=depQ(), steps=[]; for(let d=lo+4;d<rd;d+=4)steps.push(d); steps.push(rd);   // автоглубина: быстрая+4, +8, … до перепроверки

  // Собираем кандидатов через строгий предфильтр (sacCandidate)
  const cand=[];
  for(let i=1;i<chain.length;i++){
    const s=sacCandidate(i,chain);
    if(s) cand.push(s);
  }

  dlog('кандидатов на жертву после предфильтра:', cand.length, 'проверяем ходы:', cand.map(x=>x.i).join(','));

  for(let k=0; k<cand.length; k++){
    const {i, c, gc, base, dCap} = cand[k];
    if(tok.cancel)return;
    const gi=new Chess(chain[i].fen), cu=c.from+c.to+(c.promotion||'');
    const judge=async d=>{   // вердикт по ходу i на глубине d
      const rb=await deep(chain[i-1].fen,d); if(tok.cancel)return null;
      const ra=gi.game_over() ? {cp:gi.in_checkmate()?-10000:0, best:'', pv:[]} : await deep(chain[i].fen,d); if(tok.cancel)return null;
      const loss=Math.max(0,epOf(rb.cp)-epOf(-ra.cp));   // EP_loss
      const mate=Math.abs(rb.cp)>=9000 || Math.abs(ra.cp)>=9000;
      let brill=false, cpMe=null, comp=null;
      if(loss<=.02){
        if(ra.pv[0]===cu) cpMe=-ra.cp;
        else if(gc.game_over()) cpMe=gc.in_checkmate()?-10000:0;
        else { const rc=await deep(gc.fen(),d); if(tok.cancel)return null; cpMe=rc.cp; }
        comp = cpMe>=9000 || cpMe>=Math.max(rb.cp-COMP_MARGIN, MIN_AFTER);   // после взятия не хуже, чем было, и не просто «равно»
        brill = comp && epOf(-ra.cp)>=.45 && epOf(rb.cp)<=.85;   // после хода не проигрыш, до хода не выигрыш
      }
      return {rb,ra,loss,mate,brill,cpMe,comp,strong:loss<=.02};
    };
    let R=null, prevLb=null, dUsed=0;
    for(const d of steps){   // углубляемся, пока метка меняется; как только два соседних шага дали одно и то же — хватит
      st(`Перепроверка ${k+1}/${cand.length} · глубина ${d}`);
      const r=await judge(d); if(!r)return;
      R=r; dUsed=d;
      const lb=label(r.loss,r.brill,chain[i].fen,{...chain[i].x,isBest:r.rb.best===uci(chain[i].mv)});
      if(lb===prevLb)break; prevLb=lb;
    }
    const {rb,ra,loss,mate,brill,cpMe,comp,strong}=R;
    dlog(`#${i} ${chain[i].mv.san}`, {глубина:dUsed, потеря_cp: mate?'мат':rb.cp+ra.cp, сильный:strong, взятие:c?c.san:null, после_взятия:dCap, оценка_после_взятия:cpMe, компенсация:comp, бриллиант:brill});
    setNode(chain[i],{lab:label(loss, brill, chain[i].fen, {...chain[i].x, isBest:rb.best===uci(chain[i].mv)}), loss, best:ra.best, pv:ra.pv, mate:Math.abs(ra.cp)>=10000, ev:wp(i, ra.cp)});
    setNode(chain[i-1],{mate:Math.abs(rb.cp)>=10000, best:rb.best, ev:wp(i-1, rb.cp)});
    renderMoves();
  }
  draw(pos);
}
