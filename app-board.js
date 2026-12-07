// app-board.js — доска, режим мата, подписи и шкала оценки, пузырьки

// ======== board — геометрия (бьют/висят), отрисовка доски, режим мата, стрелки, выбор фигуры, клик ========
function attacks(bd,r,f,by){
  let cnt=0,minv=1e9;
  const add=t=>{cnt++;minv=Math.min(minv,VAL[t])};
  const at=(y,x)=>y>=0&&y<8&&x>=0&&x<8?bd[y][x]:null;
  const pr=by==='w'?r+1:r-1;
  for(const d of[-1,1]){const p=at(pr,f+d);if(p&&p.color===by&&p.type==='p')add('p')}
  for(const[a,b]of[[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]]){const p=at(r+a,f+b);if(p&&p.color===by&&p.type==='n')add('n')}
  for(const[a,b]of[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]){
    const k=at(r+a,f+b); if(k&&k.color===by&&k.type==='k')add('k');
    for(let y=r+a,x=f+b;y>=0&&y<8&&x>=0&&x<8;y+=a,x+=b){
      const q=bd[y][x]; if(!q)continue;
      if(q.color===by&&(q.type==='q'||q.type===(a&&b?'b':'r')))add(q.type);
      break;
    }
  }
  return{cnt,minv};
}
function threat(bd,col){ // фигуры стороны col под угрозой: бьют и не защищены, либо бьёт более дешёвая
  const o=col==='w'?'b':'w', out={};
  for(let r=0;r<8;r++)for(let f=0;f<8;f++){
    const p=bd[r][f]; if(!p||p.color!==col||p.type==='k')continue;
    const a=attacks(bd,r,f,o); if(!a.cnt)continue;
    if(!attacks(bd,r,f,col).cnt||a.minv<VAL[p.type])out['abcdefgh'[f]+(8-r)]=p.type;
  }
  return out;
}
function matOf(bd,col){let s=0;for(const row of bd)for(const p of row)if(p)s+=(p.color===col?1:-1)*V[p.type];return s}

// ---- лопание взятой фигуры: пузырь (белая) или капля нефти (чёрная) разлетается ОТ клетки, где стояла бьющая фигура ----
let lastDraw=-9;
function pop(m){
  const bw=$('bw'), s=bw.clientWidth/8; if(!s)return;
  const old=$('fx'); if(old)old.remove();
  const cs=m.flags.includes('e')?m.to[0]+m.from[1]:m.to;   // при взятии на проходе пешка стояла не на m.to
  const xy=q=>{const fi='abcdefgh'.indexOf(q[0]),r0=8-(+q[1]);return[(flip?7-fi:fi)+.5,(flip?7-r0:r0)+.5]};
  const [cx,cy]=xy(cs),[ax,ay]=xy(m.from);
  let dx=cx-ax,dy=cy-ay; const ln=Math.hypot(dx,dy)||1; dx/=ln; dy/=ln;
  const ang=Math.atan2(dy,dx), white=m.color==='b';   // съели фигуру цвета, противоположного ходившему
  const fx=document.createElement('div'); fx.id='fx';
  const gx=document.createElement('div'); gx.className='gx'; fx.appendChild(gx);
  const mk=(par,css)=>{const e=document.createElement('div'); e.style.cssText=css; par.appendChild(e); return e};
  const X=cx*s, Y=cy*s, A=(el,k,o)=>el.animate(k,Object.assign({fill:'forwards',easing:'cubic-bezier(.15,.7,.3,1)'},o));
  // призрак фигуры: растягивается вдоль удара и исчезает
  const gh=mk(fx,`left:${X-s/2}px;top:${Y-s/2}px;width:${s}px;height:${s}px;font-size:${s*.85}px`); gh.className='gh';
  gh.innerHTML=`<span class="pc ${white?'pw':'pb'}" style="animation:none">${G[m.captured]}\uFE0E</span>`;
  A(gh,[{transform:'translate(0,0) scale(1)',opacity:1,offset:0},{transform:`translate(${dx*s*.04}px,${dy*s*.04}px) scale(1.12)`,opacity:1,offset:.25},
        {transform:`translate(${dx*s*.3}px,${dy*s*.3}px) rotate(${ang}rad) scale(1.7,.35) rotate(${-ang}rad)`,opacity:0,offset:1}],{duration:540});
  // кольцо-всплеск
  const rg=mk(fx,`left:${X-s*.4+dx*s*.1}px;top:${Y-s*.4+dy*s*.1}px;width:${s*.8}px;height:${s*.8}px;border-radius:50%;border:${Math.max(2,s*.04)}px solid ${white?'rgba(255,255,255,.9)':'rgba(0,0,0,.85)'}`);
  rg.className='fp';
  A(rg,[{transform:'scale(.5)',opacity:.9},{transform:'scale(1.7)',opacity:0}],{duration:420});
  // капли — веер ±55° в сторону от бьющей
  const lt=document.body.classList.contains('fx-light'), n=lt?(white?8:10):(white?18:22);
  for(let k=0;k<n;k++){
    const a=ang+(Math.random()-.5)*1.9, d=(.55+Math.random()*1.4)*s, sz=(.08+Math.random()*(white?.13:.19))*s, t=650+Math.random()*600;
    const css=`left:${X+dx*s*.2-sz/2}px;top:${Y+dy*s*.2-sz/2}px;width:${sz}px;height:${sz}px;`+(white
      ?'background:radial-gradient(circle at 30% 30%,#fff,rgba(190,235,255,.35) 60%,rgba(255,170,230,.4));box-shadow:0 0 0 1px rgba(255,255,255,.85)':'background:#02060a');
    const e=mk(white?fx:gx,css); e.className='fp';
    A(e,[{transform:'translate(0,0) scale(1)',opacity:1,offset:0},{opacity:1,offset:.65},{transform:`translate(${Math.cos(a)*d}px,${Math.sin(a)*d}px) scale(${white?.55:.3})`,opacity:0,offset:1}],{duration:t});
  }
  bw.appendChild(fx); setTimeout(()=>{if(fx.isConnected)fx.remove()},1400);
}

// ---- отрисовка ----
const CELL=[], GH=[], GM=[]; let finT=0;
function buildBoard(){   // 64 клетки создаём один раз; тёмный слой (gD) статичен: чётность r+f не зависит от переворота
  let gd=''; const fr=document.createDocumentFragment(), fh=document.createDocumentFragment(), fm=document.createDocumentFragment();
  for(let r=0;r<8;r++)for(let f=0;f<8;f++){
    const el=document.createElement('div'); fr.appendChild(el); CELL.push({el,sig:'',h:null,z:null});
    const a=document.createElement('i'),b=document.createElement('i'); a.className=b.className='e'; fh.appendChild(a); fm.appendChild(b); GH.push(a); GM.push(b);
    gd+=`<i${(r+f)%2?'':' class=e'}></i>`;
  }
  $('board').appendChild(fr); $('gH').appendChild(fh); $('gM').appendChild(fm); $('gD').innerHTML=gd;
}
function draw(i){
  if(BLD)return;
  pos=i; cur=lineNodes[i]||cur; const c=new Chess(fens[i]), bd=c.board(), m=i?mv[i-1]:null, lb=i?lab[i-1]:null;
  const hm=document.querySelector('input[name=hg]:checked').value, me=flip?'b':'w', hs={}, mz=mateZone(bd,me,fens[i]);
  if(hm!=='off'){ if(hm!=='opp')for(const s in threat(bd,me))hs[s]=' hg'; if(hm!=='my')for(const s in threat(bd,me==='w'?'b':'w'))hs[s]=' ho'; }
  if(!CELL.length)buildBoard();
  for(let r=0;r<8;r++)for(let f=0;f<8;f++){   // трогаем только клетки, у которых что-то изменилось (обычно 2–4 за ход)
    const R=flip?7-r:r, F=flip?7-f:f, sq='abcdefgh'[F]+(8-R), p=bd[R][F], k=r*8+f, C=CELL[k];
    const bad=lb&&lb.s&&m&&sq===m.to, sig=(p?p.type+p.color:'-')+'|'+(m&&sq===m.to?1:0)+'|'+(hs[sq]||'')+'|'+(bad?lb.s+lb.c:'')+'|'+(flip?1:0);
    if(C.sig!==sig){
      C.sig=sig; C.el.className='sq '+((R+F)%2?'d':'l')+(hs[sq]||'');
      C.el.innerHTML=(p?`<span class="pc ${p.color==='w'?'pw':'pb'}${m&&sq===m.to?' mv':''}">${G[p.type]}\uFE0E</span>`:'')
        +(bad?`<i class="bd" style="background:${lb.c}">${lb.s}</i>`:'')+(f===0?`<b class="co r">${8-R}</b>`:'')+(r===7?`<b class="co f">${'abcdefgh'[F]}</b>`:'');
    }
    const a=!!(m&&(sq===m.from||sq===m.to)), z=!!(mz&&mz.cells[sq]);
    if(C.h!==a){C.h=a; GH[k].className=a?'':'e'}
    if(C.z!==z){C.z=z; GM[k].className=z?'':'e'}
  }
  const lite=window.rsc;   // идёт прокрутка полосы — тяжёлое пропускаем и доделываем после остановки
  if(lite){clearTimeout(finT); finT=setTimeout(function f(){ if(window.rsc)finT=setTimeout(f,120); else draw(pos) },150)}
  $('gH').style.display=m?'':'none'; $('gM').style.display=mz?'':'none';
  if(m&&m.captured&&i===lastDraw+1&&!window.rsc&&!document.body.classList.contains('fx-off'))pop(m);
  lastDraw=i;
  if(lite)$('ov').innerHTML=zoneSvg(mz); else drawArrows(i,mz);
  updateBar(i); drawGraph(); drawHdr();
  let cap=i?`${Math.ceil((i+P0)/2)}${pw(i)?'.':'...'} ${m.san} — ${lb.n}`:'Начальная позиция';
  if(!lite&&lb&&lb.bad&&best[i-1]){
    const e=explain(i);
    if(e)cap+='. Лучше было '+e;
  }
  $('cap').textContent=cap;
  document.querySelectorAll('.ch.on').forEach(x=>x.classList.remove('on'));
  const ce=$('n'+cur.id); if(ce){ce.classList.add('on');const sd=$('side'),a=ce.getBoundingClientRect(),b=sd.getBoundingClientRect(),t=b.top+$('ctl').offsetHeight;if(a.top<t)sd.scrollTop-=t-a.top;else if(a.bottom>b.bottom)sd.scrollTop+=a.bottom-b.bottom}
  if(ce&&document.body.classList.contains('rib')){const sd=$('side'),a=ce.getBoundingClientRect(),b=sd.getBoundingClientRect(); if(a.left<b.left+40)sd.scrollLeft-=b.left+40-a.left; else if(a.right>b.right-40)sd.scrollLeft+=a.right-(b.right-40)}
  if(!lite){drawSel(); autoHint()}
}

// ---- режим «Мат»: зона 3×3 / 5×5 вокруг короля соперника (соперник — сторона сверху) ----
// Тёмным закрашены поля зоны, которые бьют мои фигуры; светлые — ещё не перекрыты. Тёмный король — он под шахом.
function mateZone(bd,me,fen){
  const n=+document.querySelector('input[name=mt]:checked').value||0; if(!n)return null;
  const opp=me==='w'?'b':'w'; let kr=-1,kf=-1;
  for(let r=0;r<8;r++)for(let f=0;f<8;f++){const p=bd[r][f];if(p&&p.type==='k'&&p.color===opp){kr=r;kf=f}}
  if(kr<0)return null;
  const rad=(n-1)/2, ra=Math.max(0,kr-rad), rb=Math.min(7,kr+rad), fa=Math.max(0,kf-rad), fb=Math.min(7,kf+rad);
  const bd2=bd.map(row=>row.slice()); bd2[kr][kf]=null;   // без короля: поля за ним на линии шаха тоже считаются битыми
  const cells={};
  for(let r=ra;r<=rb;r++)for(let f=fa;f<=fb;f++){
    const p=bd[r][f], own=p&&p.color===opp&&p.type!=='k';   // фигуры самого короля не красим
    cells['abcdefgh'[f]+(8-r)]=!own&&attacks(bd2,r,f,me).cnt>0;
  }
  const q=fen.split(' '); q[1]=opp; q[3]='-';   // ходы короля — по правилам, как будто ходит он
  const fl=new Chess(q.join(' ')).moves({square:'abcdefgh'[kf]+(8-kr),verbose:true}).filter(x=>!/[kq]/.test(x.flags)).map(x=>({to:x.to,cap:!!x.captured}));
  return {cells,fl,fa,fb,ra,rb};
}
function zoneSvg(mz){ // рамка зоны на оверлее
  if(!mz)return '';
  const X=flip?7-mz.fb:mz.fa, Y=flip?7-mz.rb:mz.ra;
  const xy=s=>{const fi='abcdefgh'.indexOf(s[0]),r0=8-(+s[1]);return[flip?7-fi:fi,flip?7-r0:r0]};
  let h='<defs><radialGradient id="bb" cx=".35" cy=".3" r=".75"><stop offset="0" stop-color="#fff" stop-opacity=".95"/><stop offset=".4" stop-color="#9ff5c8" stop-opacity=".4"/><stop offset="1" stop-color="#2ecf8a" stop-opacity=".6"/></radialGradient><radialGradient id="bbc" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#9ff5c8" stop-opacity=".04"/><stop offset=".7" stop-color="#9ff5c8" stop-opacity=".12"/><stop offset="1" stop-color="#2ecf8a" stop-opacity=".5"/></radialGradient></defs>';
  for(const q of mz.fl){const [x,y]=xy(q.to);   // зелёное — куда король реально может сходить
    h+=q.cap?`<circle cx="${x+.5}" cy="${y+.5}" r=".43" fill="url(#bbc)" stroke="rgba(130,255,195,.9)" stroke-width=".05"/><circle cx="${x+.28}" cy="${y+.27}" r=".07" fill="#fff" opacity=".85"/>`:`<circle cx="${x+.5}" cy="${y+.5}" r=".2" fill="url(#bb)" stroke="rgba(255,255,255,.85)" stroke-width=".03"/><circle cx="${x+.43}" cy="${y+.42}" r=".05" fill="#fff" opacity=".9"/>`}
  return h;
}

// ---- стрелки ----
function arrow(u,col){
  const p=[u.slice(0,2),u.slice(2,4)].map(s=>{const fi='abcdefgh'.indexOf(s[0]),r0=8-(+s[1]);return[(flip?7-fi:fi)+.5,(flip?7-r0:r0)+.5]});
  const [x1,y1]=p[0],[x2,y2]=p[1],len=Math.hypot(x2-x1,y2-y1),ux=(x2-x1)/len,uy=(y2-y1)/len,hl=.4,hw=.24;
  const bx=x2-ux*hl,by=y2-uy*hl;
  return `<line x1="${x1}" y1="${y1}" x2="${bx}" y2="${by}" stroke="${col}" stroke-width=".17" stroke-linecap="round"/>`
   +`<polygon points="${x2},${y2} ${bx-uy*hw},${by+ux*hw} ${bx+uy*hw},${by-ux*hw}" fill="${col}"/>`;
}
function drawArrows(i,mz){
  const l0=lab[i-1]; if(l0&&l0.tmp){$('ov').innerHTML=zoneSvg(mz);return}
  const mode=document.querySelector('input[name=ar]:checked').value;
  let s='';
  if(mode==='next'&&best[i])s=arrow(best[i],'#2f7de1');
  if(mode==='better'&&i>0){
    const m=mv[i-1],l=lab[i-1],b=best[i-1];
    if(l&&l!==L.best&&l!==L.great&&l!==L.br&&!l.book&&b&&b!==m.from+m.to+(m.promotion||''))s=arrow(b,'#2e9e5b');
  }
  $('ov').innerHTML=zoneSvg(mz)+`<g opacity=".85">${s}</g>`;
}

function drawSel(){
  if(!sel||selPos!==pos||!fens[pos])return;
  const g=new Chess(fens[pos]); if(!g.get(sel))return;
  const xy=s=>{const fi='abcdefgh'.indexOf(s[0]),r0=8-(+s[1]);return[flip?7-fi:fi,flip?7-r0:r0]};
  const [sx,sy]=xy(sel);
  let h=`<rect x="${sx}" y="${sy}" width="1" height="1" fill="rgba(40,40,40,.35)"/>`;
  for(const m of g.moves({square:sel,verbose:true})){
    const [x,y]=xy(m.to);
    h+=m.captured?`<circle cx="${x+.5}" cy="${y+.5}" r=".43" fill="none" stroke="rgba(30,30,30,.45)" stroke-width=".09"/>`
                 :`<circle cx="${x+.5}" cy="${y+.5}" r=".16" fill="rgba(30,30,30,.4)"/>`;
  }
  $('ov').insertAdjacentHTML('beforeend',h);
}
// превращение пешки: спрашиваем фигуру (настройка «выбор фигуры») или сразу ферзь.
// Promise: 'q'|'r'|'b'|'n' — выбор; undefined — это не превращение; null — отменили (клик мимо / Esc)
function pickPromo(from,to,c){
  const p=c.get(from);
  if(!(p&&p.type==='p'&&(to[1]==='8'||to[1]==='1')))return Promise.resolve(undefined);
  if(!$('promo').checked)return Promise.resolve('q');
  return new Promise(res=>{
    const bw=$('bw'), s=bw.clientWidth/8, fi='abcdefgh'.indexOf(to[0]), x=flip?7-fi:fi, top=(flip?7-(8-+to[1]):8-+to[1])===0;
    const v=document.createElement('div'), m=document.createElement('div');
    const esc=e=>{if(e.key==='Escape')done(null)};
    const done=r=>{v.remove(); m.remove(); document.removeEventListener('keydown',esc); res(r)};
    const st=`pc ${p.color==='w'?'pw':'pb'}`;
    v.id='pmv'; v.onclick=()=>done(null);
    m.id='pm'; m.style.cssText=`left:${x*s}px;top:${top?0:4*s}px;width:${s}px;height:${4*s}px;flex-direction:${top?'column':'column-reverse'}`;
    m.innerHTML=['q','r','b','n'].map(t=>`<button data-p="${t}" style="font-size:${s*.85}px"><span style="${st}">${G[t]}\uFE0E</span></button>`).join('');
    m.onclick=e=>{const b=e.target.closest('button'); if(b)done(b.dataset.p)};
    bw.append(v,m); document.addEventListener('keydown',esc);
  });
}
$('board').onclick=e=>{
  if(BLD||busy||(job&&!job.tok.live))return;
  const r=$('board').getBoundingClientRect();
  const col=Math.min(7,Math.max(0,Math.floor((e.clientX-r.left)/r.width*8)));
  const row=Math.min(7,Math.max(0,Math.floor((e.clientY-r.top)/r.height*8)));
  const sq='abcdefgh'[flip?7-col:col]+(8-(flip?7-row:row));
  const c=new Chess(fens[pos]), p=c.get(sq);
  if(selPos!==pos)sel=null;
  if(sel&&sel!==sq&&c.moves({square:sel,verbose:true}).some(x=>x.to===sq)){const f=sel;sel=null;pickPromo(f,sq,c).then(pr=>pr===null?draw(pos):playMove(f,sq,pr).then(botTurn));return}
  sel=(p&&p.color===c.turn()&&sel!==sq)?sq:null; selPos=pos;
  draw(pos);
};

// ======== advice — подписи преимущества, шкала оценки, «Лучше было…» словами ========
const ADVA=new Map();
function cpFromEv(e){
  if(e>=0.999)return 10000;
  if(e<=-0.999)return -10000;
  return (1/0.00368208)*Math.log((1+e)/(1-e));
}
function adviceOf(fen){
  if(ADVA.has(fen))return ADVA.get(fen);
  const g=new Chess(fen), bd=g.board(), res={w:[],b:[]};
  const NM={p:'пешка',n:'конь',b:'слон',r:'ладья',q:'ферзь'};
  const CAST={w:['K','Q'],b:['k','q']};
  const cast=fen.split(' ')[2]||'-';
  const openF=[];
  for(let f=0;f<8;f++){let occ=false;for(let r=0;r<8;r++){const p=bd[r][f];if(p&&p.type==='p'){occ=true;break}}if(!occ)openF.push(f)}
  const centerSq=[[4,3],[4,4],[3,3],[3,4]];
  for(const col of ['w','b']){
    const opp=col==='w'?'b':'w', list=res[col], add=(wt,txt)=>list.push({wt,txt});
    const diff=matOf(bd,col);
    if(diff>=1){
      const cnt={},cntO={};
      for(const row of bd)for(const p of row){if(!p)continue;const m=p.color===col?cnt:cntO;m[p.type]=(m[p.type]||0)+1}
      const parts=[];
      for(const t of ['q','r','b','n','p']){
        const d=(cnt[t]||0)-(cntO[t]||0);
        if(d===1)parts.push('+1 '+NM[t]);
        else if(d>1)parts.push('+'+d+' '+(t==='p'?'пешки':NM[t]));
      }
      add(3+diff,'Материал: '+parts.join(', '));
    }
    let bs=0; for(const row of bd)for(const p of row)if(p&&p.color===col&&p.type==='b')bs++;
    if(bs>=2)add(1.6,'Пара слонов');
    const pass=[];
    for(let r=0;r<8;r++)for(let f=0;f<8;f++){
      const p=bd[r][f]; if(!p||p.color!==col||p.type!=='p')continue;
      const dir=col==='w'?-1:1; let blocked=false;
      for(let y=r+dir;y>=0&&y<8&&!blocked;y+=dir)for(let x=f-1;x<=f+1;x++){
        if(x<0||x>7)continue; const q=bd[y][x];
        if(q&&q.type==='p'&&q.color===opp){blocked=true;break}
      }
      if(!blocked)pass.push('abcdefgh'[f]+(8-r));
    }
    if(pass.length)add(1.4+0.25*pass.length,'Проходная пешка '+pass.slice(0,3).join(', ')+(pass.length>3?'…':''));
    const pf={}; for(let r=0;r<8;r++)for(let f=0;f<8;f++){const p=bd[r][f];if(p&&p.color===opp&&p.type==='p')pf[f]=(pf[f]||0)+1}
    let dbl=false,iso=false;
    for(const f in pf){const k=+f;if(pf[k]>1)dbl=true;if(!(pf[k-1]||0)&&!(pf[k+1]||0))iso=true}
    if(dbl)add(0.9,'У соперника сдвоенные пешки');
    if(iso)add(0.9,'У соперника изолированные пешки');
    const kp=(()=>{for(let r=0;r<8;r++)for(let f=0;f<8;f++){const p=bd[r][f];if(p&&p.type==='k'&&p.color===opp)return[r,f]}})();
    const home=kp&&kp[0]===(opp==='w'?7:0)&&kp[1]===4;   // король ещё на стартовой клетке; ушёл (рокировка, эндшпиль) — молчим
    if(home&&!CAST[opp].some(x=>cast.includes(x)))add(1.1,'Король соперника без права рокировки');
    let rookOpen=false;
    for(let r=0;r<8&&!rookOpen;r++)for(let f=0;f<8;f++){const p=bd[r][f];if(p&&p.color===col&&p.type==='r'&&openF.includes(f)){rookOpen=true;break}}
    if(rookOpen)add(0.9,'Ладья на открытой линии');
    for(let r=2;r<=5;r++)for(let f=2;f<=5;f++){
      const p=bd[r][f]; if(!p||p.color!==col||p.type!=='n')continue;
      const pd=col==='w'?1:-1, opd=opp==='w'?1:-1;
      const defByPawn=(r+pd>=0&&r+pd<8)&&[f-1,f+1].some(x=>x>=0&&x<8&&bd[r+pd][x]&&bd[r+pd][x].type==='p'&&bd[r+pd][x].color===col);
      const atkByPawn=(r+opd>=0&&r+opd<8)&&[f-1,f+1].some(x=>x>=0&&x<8&&bd[r+opd][x]&&bd[r+opd][x].type==='p'&&bd[r+opd][x].color===opp);
      if(defByPawn&&!atkByPawn){add(0.8,`Конь на форпосте ${'abcdefgh'[f]+(8-r)}`);r=8;break}
    }
    const th=threat(bd,opp), tv=Object.values(th);
    if(tv.length){
      const nm={p:'пешку',n:'коня',b:'слона',r:'ладью',q:'ферзя'};
      add(1.6+0.25*tv.length,'Нападает на '+[...new Set(tv.map(t=>nm[t]))].join(', '));
    }
    let cPawn=0,cFig=0;
    for(const [r,f] of centerSq){const p=bd[r][f];if(p&&p.color===col){if(p.type==='p')cPawn++;else cFig++}}
    if(cPawn>=2)add(1.0,'Пешечный центр');
    else if(cFig>=2)add(0.6,'Фигуры в центре');
    if(g.turn()===opp&&g.in_check())add(2.2,'Соперник под шахом');
    list.sort((a,b)=>b.wt-a.wt);
    if(list.length>6)list.length=6;
  }
  ADVA.set(fen,res); return res;
}
function advText(A,cpW,e,mate){ // одна короткая строка про сторону с большим перевесом (без цифр и материала)
  if(mate)return 'МАТ';
  if(Math.abs(cpW)<30)return '';
  const w=e>=0, other=new Set((w?A.b:A.w).map(x=>x.txt));
  const why=(w?A.w:A.b).filter(x=>!other.has(x.txt)&&!x.txt.startsWith('Материал')).slice(0,2).map(x=>x.txt);
  return why.join(', ');
}
function updateBar(i){
  const fill=$('fill'), t=$('advT'), lw=$('evW'), lb=$('evB'), up=flip;
  // ориентация шкалы зависит только от стороны, а не от наличия оценки у позиции
  fill.style.top=up?'0':'auto'; fill.style.bottom=up?'auto':'0'; fill.classList.toggle('up',up);
  lw.style.top=up?'0':'auto'; lw.style.bottom=up?'auto':'0';   // большие цифры — у края своей стороны
  lb.style.top=up?'auto':'0'; lb.style.bottom=up?'0':'auto';
  if(ev[i]===undefined){barLabels();return}   // оценки ещё нет — оставляем прошлое значение
  const e=Math.max(-1,Math.min(1,ev[i]||0)), h=((e+1)/2)*100, cpW=cpFromEv(e);
  const h0=barH; barH=h; bubbleTo(h0,h);   // линию ведут капли (bubbleFrame); без них — обычная анимация высоты
  const f=fens[i]; BAR.txt=!!f;
  t.textContent=f?advText(adviceOf(f),cpW,e,lineNodes[i]&&lineNodes[i].mate):'';
  barLabels();
}
const BAR={txt:false};
// числа и комментарий — только когда им хватает места на своей стороне; считаем по текущей (бегущей) высоте линии
function barLabels(){
  const H=$('bar').clientHeight, L=BUB.act?BUB.L:barH; if(L===null||!H)return;
  const lw=$('evW'), lb=$('evB'), t=$('advT'), rw=H*L/100, rb=H-rw, T=barH;   // T — итоговая оценка: число у выигрывающей стороны, при 40–60% у обеих
  const nh=(parseFloat(getComputedStyle(lw).fontSize)||0)+6, okW=T>=40&&rw>=nh, okB=T<=60&&rb>=nh;
  const nn=v=>{v=Math.round(v);return v>=100?'00':String(v)};   // 100 пишем как «00», чтобы цифры занимали всю ширину шкалы
  if(okW)lw.textContent=nn(L); if(okB)lb.textContent=nn(100-L);   // у гаснущего числа текст не трогаем
  lw.classList.toggle('show',okW); lb.classList.toggle('show',okB);
  const wBig=L>=50, R=wBig?rw:rb, th=t.offsetHeight+8, num=(wBig?okW:okB)?nh:0;   // комментарий — по центру большей стороны, не задевая её число
  t.style.transition=BUB.act?'opacity .15s':'';
  t.style.top=(wBig?(flip?rw/2:H-rw/2):(flip?H-rb/2:rb/2))+'px';
  t.style.opacity=BAR.txt&&R>=th+2*num?1:0;
}
// ---- «Лучше было …» словами ----
function compMaterial(fen, line, col, base, n=6){
  const g=new Chess(fen);
  for(const u of line.slice(0,n)){
    if(!g.move({from:u.slice(0,2),to:u.slice(2,4),promotion:u[4]}))break;
    // Как только материал вернулся к исходному или стал лучше — выходим сразу (обычно 2-4 полухода)
    if(matOf(g.board(),col) - base >= 0) return true;
  }
  return false;
}

function explain(i){
  const b=best[i-1]; if(!b)return null;
  const c=new Chess(fens[i-1]), pl=mv[i-1], me=c.turn(), op=me==='w'?'b':'w', bd0=c.board();
  const x=c.move({from:b.slice(0,2),to:b.slice(2,4),promotion:b[4]}); if(!x)return null;
  const bd1=c.board(), castle=x.san[0]==='O', n=N[x.piece];
  let who;
  if(castle)who='рокировкой';
  else if(x.from===pl.from)who=(n.f?'этой же ':'этим же ')+n.i;
  else if(x.piece===pl.piece)who=(n.f?'другой ':'другим ')+n.i;
  else who=n.i;
  const tb=threat(bd0,me), ta=threat(bd1,me), saved=[];
  for(const s in tb){const cur=s===x.from?x.to:s; if(!(cur in ta))saved.push(tb[s]);}
  const ob=threat(bd0,op), oa=threat(bd1,op), nt=[];
  for(const s in oa)if(!(s in ob))nt.push(oa[s]);
  const top=a=>a.sort((p,q)=>VAL[q]-VAL[p])[0], parts=[];
  if(c.in_checkmate())parts.push('с матом');
  else{
    if(x.captured)parts.push('со взятием '+N[x.captured].g);
    if(c.in_check())parts.push('с шахом');
    if(saved.length&&nt.length)parts.push('для защиты '+N[top(saved)].g+' и нападения на '+N[top(nt)].a);
    else if(saved.length)parts.push('для защиты '+N[top(saved)].g);
    else if(nt.length)parts.push('для нападения на '+N[top(nt)].a);
  }
  return who+(castle?'':' '+x.to)+(parts.length?' '+parts.join(', '):'');
}


// ======== bubbles — капли на шкале оценки: перетягивание линии ========
// Оценка выросла у стороны — от её дальнего края вылетают капли с «весом» (сумма весов = сдвиг оценки в %).
// Капли одной стороны сливаются друг с другом; долетев до линии, капля притягивается к ней и вливается в неё.
// Каждая влитая капля толкает линию (вес/TAU %/с) в течение TAU секунд. Толчки белых и чёрных вычитаются:
// у кого больше в деле, туда линия и едет; кончились капли одной стороны — линия разгоняется.
// Новая оценка не сбрасывает анимацию, а добавляет свои капли. Итог всегда равен оценке (сумма весов).
const BUB={drops:[],push:[],raf:0,last:0,w:0,h:0,iw:1,ih:1,dpr:1,sc:1,cv:$('bubc'),cx:null,off:null,octx:null,img:null,fw:null,fb:null,
  L:null,T:null,v:0,act:false,age:0,fs:false};
BUB.cx=BUB.cv.getContext('2d');
const BUB_TAU=.45, BUB_CAP=7, BUB_LA=.38, BUB_LS=2.5;   // время толчка, дальность притяжения (px), «поле» линии
const BUB_COL={ // b — заливка, r — обод: [r,g,b,alpha]; белая сторона светлая, значит её капли серо-синие; чёрная тёмная — капли светлые
  w:{b:[70,84,110,.34],r:[50,62,88,.85]},
  b:{b:[236,236,230,.42],r:[255,255,255,.95]}};
function bubbleResize(){
  const bar=$('bar'); BUB.dpr=window.devicePixelRatio||1;
  BUB.w=bar.clientWidth; BUB.h=bar.clientHeight;
  BUB.cv.width=Math.round(BUB.w*BUB.dpr); BUB.cv.height=Math.round(BUB.h*BUB.dpr);
  const sc=BUB.sc=Math.min(2,Math.ceil(BUB.dpr)), iw=BUB.iw=Math.max(1,BUB.w*sc), ih=BUB.ih=Math.max(1,BUB.h*sc);
  BUB.off=document.createElement('canvas'); BUB.off.width=iw; BUB.off.height=ih; BUB.octx=BUB.off.getContext('2d');
  BUB.img=BUB.octx.createImageData(iw,ih); BUB.fw=new Float32Array(iw*ih); BUB.fb=new Float32Array(iw*ih);
  BUB.pr=null; BUB.rx0=new Int16Array(ih); BUB.rx1=new Int16Array(ih); BUB.px0=new Int16Array(ih).fill(32767); BUB.px1=new Int16Array(ih).fill(-1);
}
new ResizeObserver(()=>{bubbleResize();barLabels()}).observe($('bar'));
bubbleResize();

const bubbleLy=()=>BUB.h*(flip?BUB.L/100:1-BUB.L/100);   // где линия, px от верха шкалы
function bubbleStop(){ BUB.pr=null; BUB.drops=[];BUB.push=[];BUB.v=0;BUB.act=false;BUB.L=BUB.T;BUB.cx.clearRect(0,0,BUB.w,BUB.h);$('fill').style.transition='' }
function addPush(sgn,w){ BUB.push.push({s:sgn*w/BUB_TAU,left:BUB_TAU}) }

// h0→h1 — доля белых на шкале (%) до и после. Зовётся из updateBar при каждой новой оценке.
function bubbleTo(h0,h1){
  const fl=$('fill'), d=h1-h0;
  anim = $('bubs').checked && !window.rsc &&
         !matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(!BUB.w||!BUB.h)bubbleResize();
  BUB.T=h1;
  if(!anim||!BUB.w||!BUB.h||(!BUB.act&&Math.abs(d)<.4)){bubbleStop(); fl.style.height=h1+'%'; return}
  if(!d)return;
  if(BUB.act&&BUB.fs!==flip){BUB.drops=[]; BUB.push=[]; BUB.v=0; BUB.act=false}   // доску перевернули посреди анимации — начинаем заново
  if(!BUB.act){BUB.act=true; BUB.fs=flip; BUB.L=h0; BUB.v=0; BUB.age=0; fl.style.transition='top .3s,bottom .3s'}   // высоту ведём сами
  const sgn=d>0?1:-1, side=d>0?'w':'b', tot=Math.abs(d);
  if(tot<.4)addPush(sgn,tot);
  else{
    const W=BUB.w, H=BUB.h, n=Math.max(3,Math.min(36,Math.round(tot*.8)+2)), fromBottom=(side==='w')!==flip;
    const ws=Array.from({length:n},()=>.6+Math.random()*.8), sum=ws.reduce((a,b)=>a+b,0);
    for(const q of ws){
      const w=q/sum*tot, r=Math.max(1.6,Math.min(W*.3,8,1.4+2.2*Math.sqrt(w)));
      if(BUB.drops.length>=140){addPush(sgn,w);continue}   // капель слишком много — вес идёт сразу толчком
      BUB.drops.push({side,sgn,w,r,x:r+1+Math.random()*Math.max(0,W-2*r-2),y:fromBottom?H+r:-r,dir:fromBottom?-1:1,
        vy:H*(1.2+Math.random()*.7)*(1+tot/60),delay:Math.random()*.3,st:0});   // st: 0 летит, 1 притянуло, 2 вливается
    }
  }
  if(!BUB.raf){BUB.last=performance.now(); BUB.raf=requestAnimationFrame(bubbleFrame)}
}
// «капля» поля: плавный купол радиусом 2.2r (порог рисования .5 даёт круг радиуса r); близкие капли сливаются
function blob(F,w,h,cx,cy,r,RX0,RX1){
  const R=r*2.2, R2=R*R, x0=Math.max(0,Math.floor(cx-R)), x1=Math.min(w-1,Math.ceil(cx+R)), y0=Math.max(0,Math.floor(cy-R)), y1=Math.min(h-1,Math.ceil(cy+R));
  for(let y=y0;y<=y1;y++){const dy=y+.5-cy; if(x0<RX0[y])RX0[y]=x0; if(x1>RX1[y])RX1[y]=x1; for(let x=x0;x<=x1;x++){const dx=x+.5-cx, d2=dx*dx+dy*dy; if(d2<R2){const u=1-d2/R2; F[y*w+x]+=u*u*u}}}
}
function bubbleFrame(now){
  const dt=Math.min(.064,(now-BUB.last)/1000)||.016, W=BUB.w, H=BUB.h, fl=$('fill'); BUB.last=now; BUB.age+=dt;
  if(BUB.fs!==flip){BUB.fs=flip; BUB.drops=[]; BUB.push=[]; BUB.v=0; BUB.L=BUB.T}   // доску перевернули — доигрывать нечего
  // 1) линия: сумма толчков (белые +, чёрные −) со сглаживанием
  let vt=0; for(const p of BUB.push){const a=Math.min(dt,p.left); vt+=p.s*a/dt; p.left-=a}
  BUB.push=BUB.push.filter(p=>p.left>1e-6);
  BUB.v+=(vt-BUB.v)*Math.min(1,dt*10);
  BUB.L=Math.max(0,Math.min(100,BUB.L+BUB.v*dt)); fl.style.height=BUB.L+'%'; barLabels();
  const ly=bubbleLy();
  // 2) капли: полёт → притяжение → вливание; слияние своих
  const ds=BUB.drops;
  for(const b of ds){
    if(b.delay>0){b.delay-=dt;continue}
    if(b.st<2){
      b.y+=b.dir*b.vy*dt;
      let gap=-b.dir*(b.y-ly)-b.r;   // зазор между краем капли и линией
      if(b.st===0&&gap<BUB_CAP)b.st=1;
      if(b.st===1)b.vy+=2200*dt;     // притяжение к линии
      if(gap<=0){b.st=2; addPush(b.sgn,b.w)}
    }else{
      b.r*=Math.exp(-9*dt); b.y=ly-b.dir*b.r*.4;   // тает, оставаясь у линии
      if(b.r<.5)b.dead=true;
    }
  }
  for(let i=0;i<ds.length;i++){const a=ds[i]; if(a.dead||a.delay>0||a.st>1)continue;
    for(let j=i+1;j<ds.length;j++){const c=ds[j]; if(c.dead||c.delay>0||c.st>1||c.side!==a.side)continue;
      const dx=a.x-c.x, dy=a.y-c.y, rr=(a.r+c.r)*.8;
      if(dx*dx+dy*dy<rr*rr){   // слились: площадь и вес складываются, скорость — по массе
        const va=a.r*a.r, vc=c.r*c.r, v=va+vc;
        a.x=(a.x*va+c.x*vc)/v; a.y=(a.y*va+c.y*vc)/v; a.vy=(a.vy*va+c.vy*vc)/v;
        a.r=Math.min(11,W*.45,Math.sqrt(v)); a.w+=c.w; a.st=Math.max(a.st,c.st); c.dead=true;
      }}}
  BUB.drops=ds.filter(b=>!b.dead);
  // 3) рисуем: поле капель + «поле» линии (оно тянет к себе края капель — получается перемычка)
  const sc=BUB.sc, w=BUB.iw, h=BUB.ih, Fw=BUB.fw, Fb=BUB.fb, D=BUB.img.data, RX0=BUB.rx0, RX1=BUB.rx1, PX0=BUB.px0, PX1=BUB.px1;
  for(let y=0;y<h;y++)if(PX1[y]>=PX0[y]){const s=y*w; Fw.fill(0,s+PX0[y],s+PX1[y]+1); Fb.fill(0,s+PX0[y],s+PX1[y]+1)}   // чистим поле только там, где капли были в прошлом кадре
  RX0.fill(32767); RX1.fill(-1);
  for(const b of BUB.drops)if(b.delay<=0)blob(b.side==='w'?Fw:Fb,w,h,b.x*sc,b.y*sc,b.r*sc,RX0,RX1);
  // считаем только строки/столбцы, где есть капли сейчас или были в прошлом кадре (вне капель поле линии < порога — там ничего не рисуется)
  let top=h,bot=-1,dx0=w,dx1=-1;
  for(let y=0;y<h;y++){
    const a=Math.max(0,Math.min(RX0[y],PX0[y])), z=Math.min(w-1,Math.max(RX1[y],PX1[y])); PX0[y]=RX0[y]; PX1[y]=RX1[y];
    if(z<a)continue;
    if(y<top)top=y; bot=y; if(a<dx0)dx0=a; if(z>dx1)dx1=z;
    const yy=(y+.5)/sc, white=flip?yy<ly:yy>=ly, F=white?Fw:Fb, C=white?BUB_COL.w:BUB_COL.b, lf=BUB_LA*Math.exp(-Math.abs(yy-ly)/BUB_LS);
    for(let x=a,i=y*w+a;x<=z;x++,i++){
      const f=F[i]+lf, o=i<<2;
      if(f<=.42){D[o+3]=0;continue}
      let s=(f-.42)/.16; s=s>=1?1:s*s*(3-2*s);          // край с плавным краем
      let e=(f-.5)/.32; e=e<=0?0:e>=1?1:e*e*(3-2*e); e=1-e;   // обод ближе к краю
      D[o]=C.b[0]+(C.r[0]-C.b[0])*e; D[o+1]=C.b[1]+(C.r[1]-C.b[1])*e; D[o+2]=C.b[2]+(C.r[2]-C.b[2])*e;
      D[o+3]=s*(C.b[3]+(C.r[3]-C.b[3])*e)*255;
    }
  }
  if(bot>=0)BUB.octx.putImageData(BUB.img,0,0,dx0,top,dx1-dx0+1,bot-top+1);   // только изменившийся прямоугольник
  const cx=BUB.cx; cx.setTransform(BUB.dpr,0,0,BUB.dpr,0,0);
  if(bot>=0){   // на экран — тоже только изменившаяся область (с запасом, по целым css-пикселям)
    const R=BUB.pr, ux0=Math.floor((R?Math.min(R[0],dx0):dx0)/sc)-1, uy0=Math.floor((R?Math.min(R[1],top):top)/sc)-1, ux1=Math.ceil((R?Math.max(R[2],dx1+1):dx1+1)/sc)+1, uy1=Math.ceil((R?Math.max(R[3],bot+1):bot+1)/sc)+1;
    BUB.pr=[dx0,top,dx1+1,bot+1]; BUB.ud=[Math.max(0,ux0),Math.max(0,uy0),Math.min(W,ux1),Math.min(H,uy1)];
  }else if(BUB.pr){BUB.ud=[0,0,W,H]; BUB.pr=null}   // капель нет — стираем всё
  if(BUB.ud){const [a,b,c,d]=BUB.ud; cx.clearRect(a,b,c-a,d-b); if(bot>=0)cx.drawImage(BUB.off,a*sc,b*sc,(c-a)*sc,(d-b)*sc,a,b,c-a,d-b); BUB.ud=null}
  cx.fillStyle='rgba(255,255,255,.85)';
  for(const b of BUB.drops)if(b.delay<=0&&b.st<2&&b.r>=2.3){cx.beginPath(); cx.arc(b.x-b.r*.38,b.y-b.r*.38,Math.max(.7,b.r*.2),0,6.2832); cx.fill()}   // блик
  // 4) всё влилось и линия остановилась — ставим ровно на оценку
  if((!BUB.drops.length&&!BUB.push.length&&Math.abs(BUB.v)<.05)||BUB.age>8){
    bubbleStop(); fl.style.height=BUB.T+'%'; BUB.raf=0; barLabels(); return;
  }
  BUB.raf=requestAnimationFrame(bubbleFrame);
}