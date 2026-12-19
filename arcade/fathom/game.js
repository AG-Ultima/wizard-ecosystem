(() => {
'use strict';
const $ = id => document.getElementById(id);
const ROUNDS = 7, ROUND_MS = 25000;
// A perfect dive (7 x 100 = 700 points) reaches Challenger Deep, the deepest point of the Mariana Trench: 10,935 m.
const CHALLENGER=10935, MAXPTS=700, M=sc=>Math.round(sc*CHALLENGER/MAXPTS);
const TIERS = {
  plankton:{name:'Plankton',score:10,emoji:'🫧',color:'#8fa3c4',blurb:'The answer everyone blurts out.'},
  schooler:{name:'Schooler',score:30,emoji:'🐟',color:'#4de3ff',blurb:'Swims with the school.'},
  rare:{name:'Rare',score:60,emoji:'🦑',color:'#ff6b6b',blurb:'An uncommon pull.'},
  deepcut:{name:'Deep Cut',score:85,emoji:'🏮',color:'#a98bff',blurb:'True obscurity.'},
  gem:{name:'Trench Gem',score:100,emoji:'🌟',color:'#ffd166',blurb:'Bottom of the ocean. Absurd.'}
};
const BANDS=[[0,'Plankton','Plenty of ocean left down there.'],[151,'Schooler','Swimming with the school.'],[251,'Rare','Below the thermocline. Nice.'],[351,'Deep Cut','Seriously deep dive.'],[450,'Trench Dweller','Absurd. Almost no one goes here.'],[700,'Challenger Deep','A perfect dive. You hit the deepest point on Earth.']];
const bandFor = s => [...BANDS].reverse().find(b => s >= b[0]);

// ---------- matching (adapted from OpenKrillion, MIT; see LICENSE-OpenKrillion-MIT.txt) ----------
const norm = v => String(v).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/&/g,'and').replace(/[^a-z0-9]/g,'');
function dist(a,b,limit){
  if (Math.abs(a.length-b.length)>limit) return limit+1;
  let row=Array.from({length:b.length+1},(_,i)=>i);
  for (let i=1;i<=a.length;i++){const next=[i];
    for (let j=1;j<=b.length;j++) next[j]=Math.min(next[j-1]+1,row[j]+1,row[j-1]+(a[i-1]===b[j-1]?0:1));
    if (Math.min(...next)>limit) return limit+1; row=next;}
  return row[b.length];
}
function match(input, answers){
  const key=norm(input); if(!key||key.length>120) return null;
  const entries=answers.flatMap(a=>a.keys.map(w=>({a,k:norm(w)})));
  const ex=entries.find(e=>e.k===key); if(ex) return {a:ex.a,fixed:false};
  const allow=key.length<5?0:key.length<9?1:2;
  const c=entries.map(e=>({...e,d:dist(key,e.k,allow)})).filter(e=>e.d<=allow).sort((x,y)=>x.d-y.d);
  if(c.length&&(!c[1]||c[0].d<c[1].d||c[0].a===c[1].a)) return {a:c[0].a,fixed:true};
  return null;
}

// ---------- prompt generation: endless variety ----------
const ALL = {};
for (const [id,l] of Object.entries(LISTS)) {
  const items = l.items.split(',').map((s,i)=>{const p=s.split('|');return {name:p[0],keys:p,rank:i,list:id};});
  ALL[id]={noun:l.noun,items};
}
function addLists(arr){
  for(const l of arr||[]){
    if(!l||!l.id||!Array.isArray(l.items)||l.items.length<20) continue;
    ALL[l.id]={noun:l.noun,wd:true,items:l.items.map((n,i)=>({name:n,keys:[n],rank:i,list:l.id}))};
  }
}
const tierAt = p => p<.18?'plankton':p<.42?'schooler':p<.68?'rare':p<.9?'deepcut':'gem';
function assign(set){ // tier by position inside the matching set
  const n=set.length; return set.map((a,i)=>({...a,tier:tierAt(n<2?0:i/(n-1))}));
}
const art = noun => /^[aeiou]/i.test(noun)?'an':'a';
const letters = s => s.replace(/[^a-z]/gi,'').length;
function buildFromList(id, rng){
  const {noun,items}=ALL[id];
  const kinds=[];
  kinds.push({k:'plain',w:items.length>=40?3:1});
  const by={}; items.forEach(a=>{const c=a.name[0].toUpperCase(); (by[c]=by[c]||[]).push(a);});
  const ls=Object.keys(by).filter(c=>by[c].length>=6&&/[A-Z]/.test(c)); if(ls.length) kinds.push({k:'start',w:4,ls,by});
  const len={}; items.forEach(a=>{const n=letters(a.name);(len[n]=len[n]||[]).push(a);});
  const ns=Object.keys(len).filter(n=>len[n].length>=6); if(ns.length) kinds.push({k:'len',w:3,ns,len});
  const end={}; items.forEach(a=>{const c=a.name.slice(-1).toLowerCase(); (end[c]=end[c]||[]).push(a);});
  const es=Object.keys(end).filter(c=>end[c].length>=7&&/[a-z]/.test(c)); if(es.length) kinds.push({k:'end',w:2,es,end});
  const has={}; for(const ch of 'abcdefghijklmnopqrstuvwxyz'){const m=items.filter(a=>a.name.toLowerCase().includes(ch)); if(m.length>=8&&m.length<=items.length*.6) has[ch]=m;}
  if(Object.keys(has).length) kinds.push({k:'has',w:4,has});
  const multi=items.filter(a=>/[ -]/.test(a.name)), single=items.filter(a=>!/[ -]/.test(a.name));
  if(multi.length>=8&&single.length>=8) kinds.push({k:'multi',w:2,multi,single});
  const lo=items.filter(a=>letters(a.name)>=9), sh=items.filter(a=>letters(a.name)<=5);
  if(lo.length>=8) kinds.push({k:'long',w:2,lo}); if(sh.length>=8) kinds.push({k:'short',w:2,sh});
  const tot=kinds.reduce((s,k)=>s+k.w,0); let r=rng()*tot, kind=kinds[0];
  for(const k of kinds){ if((r-=k.w)<0){kind=k;break;} }
  const pick=a=>a[Math.floor(rng()*a.length)];
  if(kind.k==='plain') return {id:`${id}`,text:`Name ${art(noun)} ${noun}`,answers:assign(items)};
  if(kind.k==='start'){const c=pick(kind.ls); return {id:`${id}-s${c}`,text:`Name ${art(noun)} ${noun} that starts with the letter ${c}`,answers:assign(kind.by[c]),fullPool:items};}
  if(kind.k==='len'){const n=pick(kind.ns); return {id:`${id}-n${n}`,text:`Name ${art(noun)} ${noun} with exactly ${n} letters in its name`,answers:assign(kind.len[n]),fullPool:items};}
  if(kind.k==='has'){const c=pick(Object.keys(kind.has)); return {id:`${id}-h${c}`,text:`Name ${art(noun)} ${noun} with the letter ${c.toUpperCase()} in its name`,answers:assign(kind.has[c]),fullPool:items};}
  if(kind.k==='multi'){const two=rng()<.5; return {id:`${id}-${two?'m':'o'}`,text:two?`Name ${art(noun)} ${noun} that is more than one word`:`Name ${art(noun)} ${noun} that is a single word`,answers:assign(two?kind.multi:kind.single),fullPool:items};}
  if(kind.k==='long') return {id:`${id}-L`,text:`Name ${art(noun)} ${noun} with 9 or more letters`,answers:assign(kind.lo),fullPool:items};
  if(kind.k==='short') return {id:`${id}-S`,text:`Name ${art(noun)} ${noun} with 5 or fewer letters`,answers:assign(kind.sh),fullPool:items};
  const c=pick(kind.es); return {id:`${id}-e${c}`,text:`Name ${art(noun)} ${noun} whose name ends in the letter ${c.toUpperCase()}`,answers:assign(kind.end[c]),fullPool:items};
}
function buildHand(i){
  const [text,rows]=HAND[i]; const items=rows.map((r,k)=>({name:r[0],keys:[r[0],...(r[1]?r[1].split('|'):[])],rank:k}));
  return {id:`h${i}`,text,answers:assign(items)};
}
function mulberry(a){return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
const store = {get(k,d){try{const v=localStorage.getItem('fathom.'+k);return v?JSON.parse(v):d;}catch{return d;}},set(k,v){try{localStorage.setItem('fathom.'+k,JSON.stringify(v));}catch{}}};
function newDive(){
  const seen=new Set(store.get('seen',[])); const rng=Math.random;
  const out=[], used=new Set(), usedLists=new Set();
  let guard=0;
  while(out.length<ROUNDS && guard++<400){
    const hand = rng()<0.3;
    let p;
    if(hand) p=buildHand(Math.floor(rng()*HAND.length));
    else {
      let ids=Object.keys(ALL).filter(x=>!usedLists.has(ALL[x].noun));
      const wd=ids.filter(x=>ALL[x].wd); if(wd.length&&rng()<.5) ids=wd;
      p=buildFromList(ids[Math.floor(rng()*ids.length)],rng);
    }
    if(used.has(p.id)||(seen.has(p.id)&&guard<300)) continue;
    used.add(p.id); if(!hand) usedLists.add(ALL[p.id.split('-')[0]].noun); out.push(p);
  }
  // easiest-first ordering so the dive deepens
  const seenNow=[...seen,...out.map(p=>p.id)].slice(-250); store.set('seen',seenNow);
  return out;
}

// ---------- audio ----------
let ac=null, muted=store.get('muted',false);
function tone(f,d=.12,type='sine',v=.06,delay=0){ if(muted) return; try{ac=ac||new (window.AudioContext||window.webkitAudioContext)();
  const o=ac.createOscillator(),g=ac.createGain(),t=ac.currentTime+delay; o.type=type;o.frequency.setValueAtTime(f,t);
  g.gain.setValueAtTime(v,t);g.gain.exponentialRampToValueAtTime(.0001,t+d);o.connect(g).connect(ac.destination);o.start(t);o.stop(t+d);}catch{} }
const sfx={
  tick:()=>tone(900,.04,'square',.02), start:()=>{tone(392,.1);tone(587,.14,'sine',.06,.1)},
  bad:()=>{tone(160,.18,'sawtooth',.05)},
  dive:()=>{ if(muted) return; try{ac=ac||new (window.AudioContext||window.webkitAudioContext)();const o=ac.createOscillator(),g=ac.createGain(),t=ac.currentTime;o.type='sine';o.frequency.setValueAtTime(520,t);o.frequency.exponentialRampToValueAtTime(110,t+1.1);g.gain.setValueAtTime(.001,t);g.gain.linearRampToValueAtTime(.07,t+.15);g.gain.exponentialRampToValueAtTime(.0001,t+1.2);o.connect(g).connect(ac.destination);o.start(t);o.stop(t+1.25);}catch{} },
  tier:t=>{const n={plankton:[440],schooler:[440,554],rare:[392,494,587],deepcut:[330,415,494,659],gem:[523,659,784,1047,1319]}[t]; n.forEach((f,i)=>tone(f,.22,'triangle',.07,i*.09));}
};

// ---------- ocean canvas ----------
const cv=$('sea'), cx=cv.getContext('2d'); let W=0,H=0,DPR=1;
function resize(){DPR=Math.min(2,devicePixelRatio||1);W=innerWidth;H=innerHeight;cv.width=W*DPR;cv.height=H*DPR;cx.setTransform(DPR,0,0,DPR,0,0);}
addEventListener('resize',resize); resize();
const snow=Array.from({length:70},()=>({x:Math.random(),y:Math.random(),s:.5+Math.random()*2,v:.02+Math.random()*.06}));
let depthShown=0, depthTarget=0, pulse=0, pulseColor='#fff', krillY=0, boost=0, trail=[];
const calm=matchMedia('(prefers-reduced-motion: reduce)').matches;
function diveNow(power){ boost=calm?0:Math.min(1.6,.5+power); }
const lerp=(a,b,t)=>a+(b-a)*t;
const stops=[[0,[27,107,158]],[.2,[12,65,112]],[.5,[7,30,66]],[.8,[5,12,34]],[1,[2,4,12]]];
function seaColor(f){for(let i=1;i<stops.length;i++){if(f<=stops[i][0]){const a=stops[i-1],b=stops[i],t=(f-a[0])/(b[0]-a[0]);return a[1].map((v,k)=>Math.round(lerp(v,b[1][k],t)));}}return stops[4][1];}
const GAUGE_MAX=CHALLENGER;
// Real-world landmarks (metres). Sources: Guinness/NOAA/Titanic expedition figures, rounded.
const MARKS=[[0,'Surface'],[332,'Deepest scuba dive · 332 m'],[1000,'Anglerfish territory ↓'],[2250,'Sperm whale dives · 2.2 km'],[3800,'Titanic wreck · 3.8 km'],[6000,'Hadal zone · trenches'],[8336,'Deepest fish filmed · 8.3 km'],[CHALLENGER,'Challenger Deep, Mariana Trench · 10.9 km']];
const BAND_TICKS=[151,251,351,450].map(M);
const angler=new Image(); angler.src='tiers/deepcut.svg';
function drawGauge(){
  if(W<560) return; const x=W-(W>=900?66:34), y0=H*.1, y1=H*.9, k=v=>y0+(y1-y0)*Math.min(1,v/GAUGE_MAX), wide=W>=900;
  cx.save();cx.lineCap='round';
  cx.strokeStyle='rgba(200,235,255,.2)';cx.lineWidth=3;cx.beginPath();cx.moveTo(x,y0);cx.lineTo(x,y1);cx.stroke();
  // anglerfish habitat band
  cx.strokeStyle='rgba(169,139,255,.55)';cx.lineWidth=8;cx.beginPath();cx.moveTo(x,k(1000));cx.lineTo(x,k(4000));cx.stroke();
  if(wide&&angler.complete&&angler.naturalWidth){cx.globalAlpha=.95;cx.drawImage(angler,x+12,k(2500)-22,44,44);cx.globalAlpha=1;}
  // the part you can reach this game
  cx.strokeStyle='rgba(120,230,255,.85)';cx.lineWidth=3;cx.beginPath();cx.moveTo(x,y0);cx.lineTo(x,k(M(depthShown)));cx.stroke();
  // game zone ticks
  cx.fillStyle='rgba(255,255,255,.5)';for(const v of BAND_TICKS) cx.fillRect(x+4,k(v)-1,6,2);
  // landmarks
  cx.font='11px system-ui,sans-serif';cx.textAlign='right';
  MARKS.forEach(([v,n],i)=>{const yy=k(v), last=i===MARKS.length-1;
    cx.fillStyle=last?'#ff8a8a':'rgba(200,230,255,.55)';cx.fillRect(x-7,yy-1,14,2);
    if(wide||last||i===0) cx.fillText(n,x-14,yy+4);});
  const my=k(M(depthShown));cx.fillStyle='#ffd166';cx.beginPath();cx.arc(x,my,7,0,6.3);cx.fill();cx.strokeStyle='rgba(255,209,102,.4)';cx.lineWidth=2;cx.beginPath();cx.arc(x,my,12+Math.sin(performance.now()/300)*2,0,6.3);cx.stroke();
  cx.restore();
}
let last=performance.now();
function frame(now){
  const dt=Math.min(.05,(now-last)/1000);last=now;
  depthShown+=(depthTarget-depthShown)*Math.min(1,dt*1.6);
  const f=Math.min(1,depthShown/700), c=seaColor(f), c2=seaColor(Math.min(1,f+.18));
  const g=cx.createLinearGradient(0,0,0,H); g.addColorStop(0,`rgb(${c})`);g.addColorStop(1,`rgb(${c2})`);cx.fillStyle=g;cx.fillRect(0,0,W,H);
  // light rays fade with depth
  const ra=Math.max(0,.16-f*.3); if(ra>0){for(let i=0;i<5;i++){const x=W*(.1+i*.2)+Math.sin(now/3000+i)*40;cx.fillStyle=`rgba(180,230,255,${ra})`;cx.beginPath();cx.moveTo(x,0);cx.lineTo(x+60,0);cx.lineTo(x+150,H*.8);cx.lineTo(x-60,H*.8);cx.fill();}}
  for(const p of snow){p.y-=p.v*dt*(1+(depthTarget-depthShown)/40+boost*26);if(p.y<-.02){p.y=1.02;p.x=Math.random();}
    cx.globalAlpha=.25+.3*(p.s/2.5);cx.fillStyle='#cfe9ff';cx.beginPath();cx.arc(p.x*W+Math.sin(now/1500+p.s*9)*6,p.y*H,p.s,0,6.3);cx.fill();}
  cx.globalAlpha=1;
  // glow on tier reveal
  if(pulse>0){const rg=cx.createRadialGradient(W/2,H*.5,0,W/2,H*.5,Math.max(W,H)*.6);rg.addColorStop(0,pulseColor+'55');rg.addColorStop(1,pulseColor+'00');cx.fillStyle=rg;cx.fillRect(0,0,W,H);pulse=Math.max(0,pulse-dt*.9);}
  // trail of bubbles while diving
  if(boost>.08&&Math.random()<boost*.9) trail.push({x:W*.5+(Math.random()-.5)*26,y:krillY-6,r:2+Math.random()*4,v:60+Math.random()*90,a:.7});
  for(let i=trail.length-1;i>=0;i--){const b=trail[i];b.y-=b.v*dt;b.a-=dt*.55;if(b.a<=0){trail.splice(i,1);continue;}
    cx.globalAlpha=b.a;cx.strokeStyle='#dff3ff';cx.lineWidth=1.4;cx.beginPath();cx.arc(b.x,b.y,b.r,0,6.3);cx.stroke();}
  cx.globalAlpha=1;
  // streaks
  if(boost>.25){cx.strokeStyle=`rgba(210,240,255,${Math.min(.35,boost*.3)})`;cx.lineWidth=1.5;for(let i=0;i<14;i++){const x=(i*97+now*.05)%W,y=((i*53)+now*.9*boost)%H;cx.beginPath();cx.moveTo(x,H-y);cx.lineTo(x,H-y-40*boost);cx.stroke();}}
  boost=Math.max(0,boost-dt*.5);
  // depth gauge (right edge)
  drawGauge();
  // krill
  krillY=lerp(krillY,H*(.14+Math.min(f,1)*.6),Math.min(1,dt*2));
  cx.font=`${Math.round(Math.min(W,H)*.07)+10}px serif`;cx.textAlign='center';cx.globalAlpha=.9;
  cx.save();cx.translate(W*.5+Math.sin(now/900)*16,krillY+Math.sin(now/600)*6);cx.rotate(boost*.35);cx.fillText('🦐',0,0);cx.restore();cx.globalAlpha=1;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------- game state ----------
let dive=[], round=0, results=[], total=0, timer=null, deadline=0, locked=false, practiceNote='';
const screens=['home','play','end'];
function show(n){screens.forEach(s=>$(s).hidden=s!==n);}
function renderHome(){
  const st=store.get('stats',{dives:0,best:0,total:0});
  $('stats').textContent=st.dives?`${st.dives} dive${st.dives>1?'s':''} · deepest ${M(st.best).toLocaleString()} m`:'Seven prompts. 25 seconds each. Rare answers sink deeper.';
  depthTarget=0; krillY=H*.14; show('home');
}
let diveToken=null;
function start(){
  dive=newDive(); round=0; results=[]; total=0; depthTarget=0; sfx.start();
  diveToken=null; if(API) api('/api/fathom/dive/start','POST').then(j=>{diveToken=j.token;}).catch(()=>{});
  show('play'); nextRound();
}
function setDepthHud(){ $('depth').textContent=`${M(total).toLocaleString()} m`; $('pts').textContent=`${total}`; }
function nextRound(){
  if(round>=ROUNDS) return finish();
  locked=false; const p=dive[round];
  $('rno').textContent=`${round+1} / ${ROUNDS}`; $('prompt').textContent=p.text;
  $('reveal').className='reveal'; $('reveal').innerHTML=''; $('hint').textContent='';
  const inp=$('answer'); inp.value=''; inp.disabled=false; $('go').disabled=false; inp.focus({preventScroll:true});
  $('card').classList.remove('out'); setDepthHud();
  deadline=performance.now()+ROUND_MS; clearInterval(timer);
  timer=setInterval(tick,100); tick();
}
function tick(){
  const left=Math.max(0,deadline-performance.now());
  $('bar').style.transform=`scaleX(${left/ROUND_MS})`; $('secs').textContent=Math.ceil(left/1000);
  document.body.classList.toggle('hurry',left<5000&&!locked);
  if(left<=3000&&left>0&&Math.floor(left/100)%10===0) sfx.tick();
  if(left<=0&&!locked) settle(null);
}
function submit(e){
  e&&e.preventDefault(); if(locked) return;
  const v=$('answer').value.trim(); if(!v) return;
  const p=dive[round]; const m=match(v,p.answers);
  if(m){ settle(m); return; }
  // not a match: tell them why, let them retry
  const inPool=(p.fullPool||p.answers.length&&[]);
  let why='Not on my chart — try another.';
  if(p.fullPool){const g=match(v,p.fullPool); if(g) why='Real one, but it doesn’t fit this prompt.';}
  $('hint').textContent=why; sfx.bad(); $('answer').classList.remove('shake'); void $('answer').offsetWidth; $('answer').classList.add('shake');
  $('answer').select();
}
function countTo(el,from,to,ms,suffix){
  const t0=performance.now(); (function step(now){const k=Math.min(1,(now-t0)/ms),e=1-Math.pow(1-k,3);el.textContent=Math.round(from+(to-from)*e).toLocaleString()+suffix;if(k<1)requestAnimationFrame(step);})(t0);
}
function settle(m){
  locked=true; clearInterval(timer); document.body.classList.remove('hurry');
  $('answer').disabled=true; $('go').disabled=true; $('hint').textContent='';
  $('card').classList.add('out');
  const p=dive[round], before=total; let r, t=null;
  if(m){ t=TIERS[m.a.tier]; r={prompt:p.text,answer:m.a.name,tier:m.a.tier,score:t.score,best:p.answers[p.answers.length-1].name};
    total+=t.score; sfx.tier(m.a.tier); pulse=m.a.tier==='gem'?1.4:m.a.tier==='deepcut'?1:.7; pulseColor=t.color;
  } else { r={prompt:p.text,answer:'',tier:null,score:0,best:''}; sfx.bad(); }
  const bandNew=bandFor(total)[1]!==bandFor(before)[1]?bandFor(total):null;
  const bottom=total>=MAXPTS;
  $('reveal').innerHTML=`<div class="rv-card"><img class="rv-img" src="tiers/${m?m.a.tier:'none'}.svg" alt="">
    <div class="rv-t"><div class="rv-tier" style="color:${t?t.color:'#8aa'}">${t?t.name:'Out of air'}</div>
    ${m?`<div class="rv-ans">${esc(m.a.name)}${m.fixed?' <small>(corrected)</small>':''}</div>`:'<div class="rv-ans">Time ran out</div>'}
    <div class="rv-dep"><span class="rv-pts">${m?'+'+t.score:'+0'}</span><span class="rv-m" id="rvM">${M(before).toLocaleString()} m</span></div>
    <div class="rv-blurb">${bottom?'<b>Challenger Deep.</b> The bottom of the world.':bandNew?`Entering the <b>${bandNew[1]}</b> zone`:(t?t.blurb:'No dive this round.')}</div></div></div>`;
  results.push(r); depthTarget=total; setDepthHud(); $('reveal').className='reveal on';
  if(m){ setTimeout(()=>{ sfx.dive(); diveNow(t.score/100); countTo($('rvM'),M(before),M(total),1500,' m'); },650); }
  setTimeout(()=>{round++;nextRound();}, m?3300:2200);
}
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function finish(){
  const b=bandFor(total); const st=store.get('stats',{dives:0,best:0,total:0});
  st.dives++; st.total+=total; st.best=Math.max(st.best,total); store.set('stats',st);
  $('e-score').textContent=total; $('e-depth').textContent=`${M(total).toLocaleString()} m`; $('e-band').textContent=b[1]; $('e-text').textContent=b[2];
  $('e-list').innerHTML=results.map((r,i)=>{const t=r.tier&&TIERS[r.tier];return `<li><span class="el-n">${i+1}</span><span class="el-e"><img src="tiers/${r.tier||'none'}.svg" alt=""></span><span class="el-b"><b>${esc(r.answer||'—')}</b><small>${esc(r.prompt)}</small></span><span class="el-s">${r.score}</span></li>`;}).join('');
  show('end'); depthTarget=total; window.scrollTo(0,0); prepSubmit();
}
function shareText(){return `Fathom 🦐 ${total}/700 · ${M(total).toLocaleString()} m\n${results.map(r=>r.tier?TIERS[r.tier].emoji:'⬛').join('')}`;}
$('go').addEventListener('click',submit); $('form').addEventListener('submit',submit);
$('startBtn').onclick=start; $('again').onclick=start; $('homeBtn').onclick=renderHome;
$('share').onclick=async()=>{const t=shareText();try{await navigator.clipboard.writeText(t);$('share').textContent='Copied!';}catch{ prompt('Copy:',t); }setTimeout(()=>$('share').textContent='Share',1500);};
const mute=$('mute'); const paintMute=()=>mute.textContent=muted?'🔇':'🔊'; paintMute();
mute.onclick=()=>{muted=!muted;store.set('muted',muted);paintMute();};
addEventListener('keydown',e=>{if(e.key==='Enter'&&!$('end').hidden&&document.activeElement===document.body)start();});
// ---------- online: Wikidata lists + leaderboard ----------
const API=(window.FATHOM_API||'').replace(/\/$/,''), WIZ=(window.FATHOM_WIZ_API||'').replace(/\/$/,'');
async function api(path,method='GET',body){
  const r=await fetch(API+path,{method,credentials:'include',headers:body?{'content-type':'application/json'}:{},body:body?JSON.stringify(body):undefined});
  const j=await r.json().catch(()=>({})); if(!r.ok) throw Object.assign(new Error(j.error||('HTTP '+r.status)),{status:r.status,data:j}); return j;
}
if(API){
}
fetch('wikidata-lists.json').then(r=>r.ok?r.json():null).then(j=>{ if(j&&j.lists) addLists(j.lists); }).catch(()=>{});
document.querySelectorAll('.lbBtn').forEach(b=>{ b.hidden=!API; b.onclick=()=>openLb(); });
let lbPeriod='all';
function playerId(){let p=store.get('player',null);if(!p){p=Array.from(crypto.getRandomValues(new Uint8Array(18)),b=>b.toString(16).padStart(2,'0')).join('');store.set('player',p);}return p;}
async function openLb(period){
  lbPeriod=period||lbPeriod; $('lb').hidden=false;
  document.querySelectorAll('#lbTabs button').forEach(b=>b.classList.toggle('on',b.dataset.p===lbPeriod));
  $('lbList').innerHTML='<li class="lbmsg">Loading…</li>';
  try{
    const j=await api('/api/fathom/leaderboard?period='+lbPeriod+'&limit=50'); const me=(store.get('name','')||'').toLowerCase();
    $('lbList').innerHTML=j.rows.length?j.rows.map(r=>`<li class="${r.name.toLowerCase()===me?'me':''}"><span class="lr">${r.rank}</span><span class="ln">${esc(r.name)}${r.wizard?' <i title="Verified Wizard account">🧙</i>':''}</span><span class="ld">${M(r.score).toLocaleString()} m</span><span class="ls">${r.score}</span></li>`).join(''):'<li class="lbmsg">No dives yet. Be the first.</li>';
  }catch(e){ $('lbList').innerHTML='<li class="lbmsg">Couldn’t load the leaderboard right now.</li>'; }
}
document.querySelectorAll('#lbTabs button').forEach(b=>b.onclick=()=>openLb(b.dataset.p));
$('lbClose').onclick=()=>{$('lb').hidden=true;}; $('lb').addEventListener('click',e=>{if(e.target===$('lb'))$('lb').hidden=true;});
addEventListener('keydown',e=>{if(e.key==='Escape')$('lb').hidden=true;});
let submitted=false;
function prepSubmit(){
  submitted=false; const box=$('submitBox'); box.hidden=!API||!diveToken; $('subMsg').textContent=''; $('subBtn').disabled=false; $('wizBtn').disabled=false; $('wizBtn').textContent='🧙 Use my Wizard account instead';
  if(API) api('/api/fathom/me').then(m=>{ if(m.authenticated) $('wizBtn').textContent='🧙 Submit as '+m.name; }).catch(()=>{});
  $('subName').value=store.get('name',''); if(API&&!diveToken) return;
}
async function sendScore(extra){
  if(submitted) return; const btn=[$('subBtn'),$('wizBtn')]; btn.forEach(b=>b.disabled=true); $('subMsg').textContent='Sending…';
  try{
    const j=await api('/api/fathom/score','POST',{token:diveToken,score:total,tiers:results.map(r=>r.tier||'none'),player:playerId(),...extra});
    submitted=true; if(!j.wizard) store.set('name',j.name);
    $('subMsg').innerHTML=`<b>${esc(j.name)}</b>${j.wizard?' 🧙':''}: #${j.rank.all} all-time · #${j.rank.week} this week · #${j.rank.day} today <button class="lnk" id="seeLb">See leaderboard</button>`;
    $('seeLb').onclick=()=>openLb('all');
  }catch(e){ btn.forEach(b=>b.disabled=false); $('subMsg').textContent=e.message==='too fast'?'That dive was too quick to count.':e.message||'Couldn’t submit. Try again.'; }
}
$('subBtn').onclick=()=>{ const n=$('subName').value.trim(); if(n.length<2){$('subMsg').textContent='Pick a name (2 to 20 characters).';return;} sendScore({name:n}); };
$('subName').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();$('subBtn').click();}});
$('wizBtn').onclick=async()=>{
  $('subMsg').textContent='Checking your Wizard account…';
  try{
    const me=await api('/api/fathom/me');
    if(!me.authenticated){ $('subMsg').innerHTML='Sign in at <a href="https://wizardecosystem.dev" target="_blank" rel="noopener">wizardecosystem.dev</a> first, then press this again.'; return; }
    sendScore({wizard:true});
  }catch(e){ $('subMsg').textContent='Couldn’t reach your Wizard account. Use a name instead.'; }
};
renderHome();
window.__fathom={force:n=>{total=n;depthTarget=n;depthShown=n;setDepthHud();},addLists,prepSubmit,newDive,match,ALL,buildFromList,mulberry}; // test hook
})();
