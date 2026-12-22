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
    ALL[l.id]={noun:l.noun,wd:true,items:l.items.map((n,i)=>{const k=String(n).split('|');return {name:k[0],keys:k,rank:i,list:l.id};})};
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
  // constraint prompts judge every alias: an item qualifies if ANY of its names fits, and only the fitting names are accepted
  const view=(a,pred)=>{const ks=a.keys.filter(k=>k&&letters(k)>0&&pred(k)); return ks.length?{...a,name:ks[0],keys:ks}:null;};
  const group=(keyOf)=>{const o={}; items.forEach(a=>{const cs=new Set(); a.keys.forEach(k=>{if(k&&letters(k)>0)keyOf(k).forEach(c=>cs.add(c));}); cs.forEach(c=>{const v=view(a,k=>keyOf(k).includes(c)); if(v)(o[c]=o[c]||[]).push(v);});}); return o;};
  const by=group(k=>{const c=k.trim()[0].toUpperCase(); return /[A-Z]/.test(c)?[c]:[];});
  const ls=Object.keys(by).filter(c=>by[c].length>=6); if(ls.length) kinds.push({k:'start',w:4,ls,by});
  const len=group(k=>[String(letters(k))]);
  const ns=Object.keys(len).filter(n=>len[n].length>=6); if(ns.length) kinds.push({k:'len',w:3,ns,len});
  const end=group(k=>{const c=k.trim().slice(-1).toLowerCase(); return /[a-z]/.test(c)?[c]:[];});
  const es=Object.keys(end).filter(c=>end[c].length>=7); if(es.length) kinds.push({k:'end',w:2,es,end});
  const hasAll=group(k=>[...new Set(k.toLowerCase().replace(/[^a-z]/g,''))]); const has={};
  for(const ch of 'abcdefghijklmnopqrstuvwxyz'){const m=hasAll[ch]||[]; if(m.length>=8&&m.length<=items.length*.6) has[ch]=m;}
  if(Object.keys(has).length) kinds.push({k:'has',w:4,has});
  const multi=items.filter(a=>/[ -]/.test(a.name)), single=items.filter(a=>!/[ -]/.test(a.name));
  if(multi.length>=8&&single.length>=8) kinds.push({k:'multi',w:2,multi,single});
  const lo=items.map(a=>view(a,k=>letters(k)>=9)).filter(Boolean), sh=items.map(a=>view(a,k=>letters(k)<=5)).filter(Boolean);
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
let streak=0;
function setStreak(){const s=$('streak');if(streak>=2){s.textContent='STREAK ×'+streak;s.classList.add('on');s.classList.remove('pop');void s.offsetWidth;s.classList.add('pop');}else s.classList.remove('on');}
let dailyMode=false;
const dayKey=(d=new Date())=>d.toISOString().slice(0,10); // the Daily Dive rolls over at 00:00 UTC for everyone
const daySeed=()=>{let h=2166136261;for(const c of 'fathom'+dayKey()){h^=c.charCodeAt(0);h=Math.imul(h,16777619);}return h>>>0;};
function newDive(daily){ streak=0; lastBiome="reef";
  const seen=new Set(daily?[]:store.get('seen',[])); const rng=daily?mulberry(daySeed()):Math.random;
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
  if(!daily){const seenNow=[...seen,...out.map(p=>p.id)].slice(-250); store.set('seen',seenNow);}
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

// ---------- ambient music ----------
let amb=null, pingT=null;
function startAmbient(){
  if(muted||amb) return; try{
    ac=ac||new (window.AudioContext||window.webkitAudioContext)(); if(ac.state==='suspended') ac.resume();
    const lp=ac.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value=900; lp.Q.value=.6;
    const g=ac.createGain(); g.gain.value=.0001; g.gain.linearRampToValueAtTime(.05,ac.currentTime+2.5); lp.connect(g).connect(ac.destination);
    const oscs=[55,82.41,110.4,164.9,220.3].map((fr,i)=>{const o=ac.createOscillator(),og=ac.createGain();o.type=i%2?'triangle':'sine';o.frequency.value=fr;o.detune.value=(i-2)*7;og.gain.value=.5/(i+1.4);
      const lfo=ac.createOscillator(),lg=ac.createGain();lfo.frequency.value=.05+i*.03;lg.gain.value=og.gain.value*.6;lfo.connect(lg).connect(og.gain);lfo.start();o.connect(og).connect(lp);o.start();return [o,lfo];});
    amb={lp,g,oscs};
    pingT=setInterval(()=>{ if(!muted&&Math.random()<.7){const f=[880,1174,1318,1568][Math.floor(Math.random()*4)];tone(f,1.4,'sine',.012);tone(f,1.8,'sine',.006,.32);} },9000);
  }catch{}
}
function stopAmbient(){ if(!amb) return; const a=amb; amb=null; clearInterval(pingT);
  try{a.g.gain.cancelScheduledValues(ac.currentTime);a.g.gain.setTargetAtTime(.0001,ac.currentTime,.4);setTimeout(()=>a.oscs.forEach(([o,l])=>{try{o.stop();l.stop();}catch{}}),1500);}catch{} }

// ---------- scene: sea, cliffs, creatures ----------
const cv=$('sea'), cx=cv.getContext('2d'), gcv=$('gauge'), gx=gcv.getContext('2d'); let W=0,H=0,DPR=1;
const calm=matchMedia('(prefers-reduced-motion: reduce)').matches;
const BIOMES=[{id:'reef',from:0,name:'Sunlit reef'},{id:'kelp',from:600,name:'Kelp forest'},{id:'midnight',from:2000,name:'Midnight zone'},{id:'abyss',from:4500,name:'Abyssal plain'},{id:'hadal',from:7500,name:'Hadal trench'}];
const biomeAt=m=>{let b=BIOMES[0];for(const x of BIOMES) if(m>=x.from) b=x;return b;};
const cliffs=[...document.querySelectorAll('.cliff')];
cliffs.forEach((c,ci)=>{c.innerHTML='';BIOMES.forEach(b=>{const s=document.createElement('div');s.className='strip';s.dataset.b=b.id;s.dataset.side=ci;s.style.opacity=b.from?0:1;s.style.display=b.from?'none':'';c.appendChild(s);});});
const strips=[...document.querySelectorAll('.strip')], shade=$('shade'), hero=$('hero'), ambBox=$('amb');
let tileH=1600;
const cw0=()=>Math.round(Math.max(innerWidth<760?64:150,Math.min(innerWidth*.2,360)));
function resize(){
  DPR=Math.min(2,devicePixelRatio||1);W=innerWidth;H=innerHeight;cv.width=W*DPR;cv.height=H*DPR;cx.setTransform(DPR,0,0,DPR,0,0);gcv.width=W*DPR;gcv.height=H*DPR;gx.setTransform(DPR,0,0,DPR,0,0);hero.style.left=(cw0()+14)+'px';
  const cw=Math.round(Math.max(W<760?64:150,Math.min(W*.2,360))); tileH=Math.round(cw*1600/420);
  cliffs.forEach(c=>c.style.setProperty('--cw',cw+'px')); strips.forEach(s=>{s.style.height=(H+tileH)+'px';s.style.backgroundSize=`100% ${tileH}px`;});
}
addEventListener('resize',resize); resize();
const snow=Array.from({length:90},()=>({x:Math.random(),y:Math.random(),s:.5+Math.random()*2.2,v:.015+Math.random()*.05,hue:Math.random()}));
let depthShown=0, depthTarget=0, pulse=0, pulseColor='#fff', boost=0, trail=[], scrollX=0;
function diveNow(power){ boost=calm?0:Math.min(1.6,.5+power); hero.classList.add('diving'); setTimeout(()=>hero.classList.remove('diving'),1700); }
const lerp=(a,b,t)=>a+(b-a)*t;
const stops=[[0,[14,92,150]],[.12,[8,58,108]],[.35,[5,30,70]],[.65,[3,14,38]],[1,[1,4,14]]];
function seaColor(f){for(let i=1;i<stops.length;i++){if(f<=stops[i][0]){const a=stops[i-1],b=stops[i],t=(f-a[0])/(b[0]-a[0]);return a[1].map((v,k)=>Math.round(lerp(v,b[1][k],t)));}}return stops[4][1];}
const GAUGE_MAX=CHALLENGER;
// Real-world landmarks (metres), rounded.
const MARKS=[[0,'Surface'],[332,'Deepest scuba dive · 332 m'],[1000,'Anglerfish territory ↓'],[2250,'Sperm whale dives · 2.2 km'],[3800,'Titanic wreck · 3.8 km'],[6000,'Hadal zone · trenches'],[8336,'Deepest fish filmed · 8.3 km'],[CHALLENGER,'Challenger Deep, Mariana Trench · 10.9 km']];
const BAND_TICKS=[151,251,351,450].map(M);
const angler=new Image(); angler.src='tiers/deepcut.svg';
function drawGauge(){
  gx.clearRect(0,0,W,H); if(W<760) return; const x=W-(W>=1100?66:34), y0=H*.14, y1=H*.88, k=v=>y0+(y1-y0)*Math.min(1,v/GAUGE_MAX), wide=W>=1100;
  gx.save();gx.lineCap='round';
  gx.strokeStyle='rgba(200,235,255,.2)';gx.lineWidth=3;gx.beginPath();gx.moveTo(x,y0);gx.lineTo(x,y1);gx.stroke();
  gx.strokeStyle='rgba(169,139,255,.5)';gx.lineWidth=8;gx.beginPath();gx.moveTo(x,k(1000));gx.lineTo(x,k(4000));gx.stroke();
  if(wide&&angler.complete&&angler.naturalWidth){gx.globalAlpha=.95;gx.drawImage(angler,x+12,k(2500)-24,48,48);gx.globalAlpha=1;}
  gx.strokeStyle='rgba(120,230,255,.9)';gx.lineWidth=3;gx.beginPath();gx.moveTo(x,y0);gx.lineTo(x,k(M(depthShown)));gx.stroke();
  gx.fillStyle='rgba(255,255,255,.5)';for(const v of BAND_TICKS) gx.fillRect(x+4,k(v)-1,6,2);
  gx.font='700 10.5px FathomMono,ui-monospace,monospace';gx.textAlign='right';
  MARKS.forEach(([v,n],i)=>{const yy=k(v), last=i===MARKS.length-1;
    gx.fillStyle=last?'#ff8a8a':'rgba(200,230,255,.55)';gx.fillRect(x-7,yy-1,14,2);
    if(wide||last||i===0){const tw=gx.measureText(n).width;gx.fillStyle='rgba(3,12,30,.78)';gx.beginPath();gx.roundRect(x-14-tw-8,yy-9,tw+16,18,6);gx.fill();gx.fillStyle=last?'#ff9a9a':'rgba(205,232,255,.8)';gx.fillText(n,x-14,yy+4);}});
  const my=k(M(depthShown));gx.fillStyle='#ffd166';gx.beginPath();gx.arc(x,my,7,0,6.3);gx.fill();gx.strokeStyle='rgba(255,209,102,.4)';gx.lineWidth=2;gx.beginPath();gx.arc(x,my,12+Math.sin(performance.now()/300)*2,0,6.3);gx.stroke();
  gx.restore();
}
// drifting creatures, chosen by depth
let nextAmb=performance.now()+1500;
const AMB={ // [src,width,opacity,facing] 
  reef:[['tiers/schooler.svg',170,.55,'R'],['tiers/schooler2.svg',200,.55,'R'],['tiers/schooler3.svg',260,.5,'R'],['tiers/plankton3.svg',110,.55,'R'],['art/manta.svg',340,.32,'S']],
  kelp:[['tiers/schooler.svg',170,.5,'R'],['tiers/schooler2.svg',210,.5,'R'],['tiers/schooler3.svg',270,.45,'R'],['art/manta.svg',340,.3,'S'],['tiers/plankton2.svg',150,.5,'S'],['art/whale.svg',520,.26,'L']],
  midnight:[['tiers/plankton2.svg',150,.5,'S'],['art/jelly.svg',120,.55,'S'],['art/whale.svg',540,.26,'L'],['tiers/rare.svg',150,.5,'S'],['tiers/rare2.svg',170,.5,'S'],['tiers/rare3.svg',180,.5,'L'],['tiers/deepcut2.svg',160,.5,'S']],
  abyss:[['art/jelly.svg',120,.5,'S'],['tiers/deepcut.svg',170,.5,'R'],['tiers/deepcut3.svg',200,.5,'R'],['tiers/deepcut2.svg',170,.5,'S'],['tiers/gem2.svg',150,.5,'S'],['art/whale.svg',560,.24,'L']],
  hadal:[['tiers/gem3.svg',170,.55,'R'],['tiers/gem2.svg',150,.55,'S'],['art/jelly.svg',110,.45,'S'],['tiers/deepcut3.svg',190,.5,'R'],['tiers/gem.svg',150,.5,'S']]};
function spawnAmbient(){
  if(calm||ambBox.children.length>=3||document.hidden) return;
  const pool=AMB[biomeAt(M(depthShown)).id], [src,bw,op,face]=pool[Math.floor(Math.random()*pool.length)], img=new Image(); img.src=src; img.className='amb'; img.alt='';
  const w=bw*(.75+Math.random()*.5), big=bw>=300, dir=Math.random()<.5?1:-1, y=H*(.12+Math.random()*.7), dur=big?60+Math.random()*30:34+Math.random()*26;
  const flip=(face==='R'&&dir<0)||(face==='L'&&dir>0);
  img.style.cssText=`top:${y}px;left:0;width:${w}px;opacity:${op};--x0:${dir>0?-w-40:W+40}px;--x1:${dir>0?W+40:-w-40}px;animation-duration:${dur}s;${flip?'scale:-1 1;':''}filter:${big?'none':'drop-shadow(0 0 14px rgba(120,220,255,.45))'}`;
  img.onload=()=>ambBox.appendChild(img); img.addEventListener('animationend',()=>img.remove());
}
let lastBiome='reef';
function zoneBanner(m){const b=biomeAt(m);if(b.id===lastBiome)return;const up=BIOMES.findIndex(x=>x.id===b.id)>BIOMES.findIndex(x=>x.id===lastBiome);lastBiome=b.id;if(!up||!document.body.classList.contains('playmode')&&!document.body.classList.contains('rvmode'))return;const z=$('zb');z.querySelector('b').textContent=b.name;z.querySelector('i').textContent=zoneText(m).split(' · ')[1]||'';z.classList.remove('go');void z.offsetWidth;z.classList.add('go');try{sfx.tick&&0}catch(e){}}
const zoneText=m=>m>=10900?'Challenger Deep. Nothing is deeper':biomeAt(m).name+' · '+(m<150?'sunlight ripples overhead':m<600?'the water is still bright':m<2000?'daylight fades, the first lanterns appear':m<4500?'everything here makes its own light':m<7500?'cold, quiet, enormous':'trenches, and almost no one');
let last=performance.now(), lastTick='';
function frame(now){
  const dt=Math.min(.05,(now-last)/1000);last=now;
  depthShown+=(depthTarget-depthShown)*Math.min(1,dt*1.6);
  const f=Math.min(1,depthShown/MAXPTS), c=seaColor(f), c2=seaColor(Math.min(1,f+.2));
  const g=cx.createLinearGradient(0,0,0,H); g.addColorStop(0,`rgb(${c})`);g.addColorStop(1,`rgb(${c2})`);cx.fillStyle=g;cx.fillRect(0,0,W,H);
  const ra=Math.max(0,.16-f*.6); if(ra>0&&!calm){for(let i=0;i<5;i++){const x=W*(.1+i*.2)+Math.sin(now/3000+i)*40, rg=cx.createLinearGradient(0,0,0,H*.85);rg.addColorStop(0,`rgba(180,230,255,${ra})`);rg.addColorStop(1,'rgba(180,230,255,0)');cx.fillStyle=rg;cx.beginPath();cx.moveTo(x,0);cx.lineTo(x+60,0);cx.lineTo(x+170,H*.85);cx.lineTo(x-70,H*.85);cx.fill();}}
  for(const p of snow){p.y-=p.v*dt*(1+boost*26);if(p.y<-.02){p.y=1.02;p.x=Math.random();}
    cx.globalAlpha=.2+.35*(p.s/2.7);cx.fillStyle=f>.3&&p.hue<.35?'#7ff6e6':'#cfe9ff';cx.beginPath();cx.arc(p.x*W+Math.sin(now/1500+p.s*9)*6,p.y*H,p.s,0,6.3);cx.fill();}
  cx.globalAlpha=1;
  if(pulse>0){const rg=cx.createRadialGradient(W/2,H*.45,0,W/2,H*.45,Math.max(W,H)*.6);rg.addColorStop(0,pulseColor+'44');rg.addColorStop(1,pulseColor+'00');cx.fillStyle=rg;cx.fillRect(0,0,W,H);pulse=Math.max(0,pulse-dt*.8);}
  // trail from the krill
  if(boost>.08&&hero.offsetWidth){const r=hero.getBoundingClientRect(); if(Math.random()<boost*.9) trail.push({x:r.left+r.width*.18+(Math.random()-.5)*26,y:r.top+r.height*.5,r:2+Math.random()*4,v:60+Math.random()*90,a:.7});}
  for(let i=trail.length-1;i>=0;i--){const b=trail[i];b.y-=b.v*dt;b.a-=dt*.55;if(b.a<=0){trail.splice(i,1);continue;}
    cx.globalAlpha=b.a;cx.strokeStyle='#dff3ff';cx.lineWidth=1.4;cx.beginPath();cx.arc(b.x,b.y,b.r,0,6.3);cx.stroke();}
  cx.globalAlpha=1;
  if(boost>.25){cx.strokeStyle=`rgba(210,240,255,${Math.min(.3,boost*.25)})`;cx.lineWidth=1.5;for(let i=0;i<14;i++){const x=(i*97+now*.05)%W,y=((i*53)+now*.9*boost)%H;cx.beginPath();cx.moveTo(x,H-y);cx.lineTo(x,H-y-40*boost);cx.stroke();}}
  scrollX+=boost*dt*1100; boost=Math.max(0,boost-dt*.5);
  drawGauge();
  // cliffs scroll with depth and darken
  const mm=M(depthShown), off=(mm*.09+scrollX)%tileH, off2=(off+tileH*.43)%tileH;
  strips.forEach(s=>{const i=BIOMES.findIndex(b=>b.id===s.dataset.b), B=BIOMES[i], nx=BIOMES[i+1];
    const op=i===0?1:Math.max(0,Math.min(1,(mm-(B.from-300))/600)), covered=nx&&mm>=nx.from+300;
    if(op>0&&!s.dataset.ld&&!calm||op>0&&!s.dataset.ld){s.style.backgroundImage=`url(art/cliff-${B.id}.svg)`;s.dataset.ld=1;}
    if(!s.dataset.ld&&mm>B.from-1100){s.style.backgroundImage=`url(art/cliff-${B.id}.svg)`;s.dataset.ld=1;}
    const show=(op>0||i===0)&&!covered; if(s.dataset.vis!==(show?'1':'0')){s.style.display=show?'':'none';s.dataset.vis=show?'1':'0';}
    if(show){ if(s._op!==op){s.style.opacity=op.toFixed(3);s._op=op;} s.style.transform=`translate3d(0,${-(s.dataset.side==='1'?off2:off)}px,0)`; }});
  shade.style.opacity=(f*.4).toFixed(3);
  if(now>nextAmb){spawnAmbient();nextAmb=now+5000+Math.random()*6000;}
  if(amb) amb.lp.frequency.setTargetAtTime(950-760*f,ac.currentTime,.6);
  const m=M(depthShown); zoneBanner(m); const tt=`${m.toLocaleString()} m · ${zoneText(m)}`; if(tt!==lastTick){$('ticker').textContent=tt;lastTick=tt;}
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------- game state ----------
let dive=[], round=0, results=[], total=0, timer=null, previewT=null, deadline=0, locked=false, timerOn=false, revealAt=0, missCount=0;
const screens=['home','play','rv','end'];
function show(n){screens.forEach(s=>$(s).hidden=s!==n);document.body.classList.toggle('rvmode',n==='rv');document.body.classList.toggle('homemode',n==='home');document.body.classList.toggle('playmode',n==='play');document.body.classList.toggle('endmode',n==='end');}
const segEls=[...document.querySelectorAll('#segs .seg')];
function paintSegs(){segEls.forEach((s,i)=>{
  if(i<results.length){const t=results[i].tier;s.className='seg done';s.style.background=t?TIERS[t].color:'rgba(150,175,205,.5)';s.style.boxShadow=t?`0 0 10px ${TIERS[t].color}99`:'none';}
  else{s.className='seg'+(i===round&&dive.length&&$('end').hidden&&$('home').hidden?' cur':'');s.style.background='';s.style.boxShadow='';}});}
function dailyLabel(){const D=store.get('daily',null),t=dayKey();const s=$('dailyBtn');
  s.innerHTML=D&&D.date===t?`<b>Daily Dive</b><span>Done today · ${D.score} pts${D.streak>1?' · '+D.streak+'-day streak':''} · tap to retry</span>`:`<b>Daily Dive</b><span>Same seven clues for everyone · ${new Date().toLocaleDateString(undefined,{month:'short',day:'numeric'})}${D&&D.streak?' · streak '+D.streak:''}</span>`;}
function renderHome(){ dailyLabel();
  const st=store.get('stats',{dives:0,best:0,total:0});
  $('stats').innerHTML=st.dives?`${st.dives} dive${st.dives>1?'s':''} · deepest ${M(st.best).toLocaleString()} m · ${biomeAt(M(st.best)).name}`:'Seven clues · 25 seconds each<br>Every dive asks new questions';
  depthTarget=0; dive=[]; results=[]; round=0; paintSegs(); setDepthHud(); show('home');
}
let diveToken=null;
function start(daily){
  dailyMode=daily===true; dive=newDive(dailyMode); round=0; results=[]; total=0; depthTarget=0; sfx.start(); startAmbient();
  diveToken=null; if(API) api('/api/fathom/dive/start','POST').then(j=>{diveToken=j.token;}).catch(()=>{});
  show('play'); nextRound();
}
function setDepthHud(){ $('depth').textContent=total?`−${M(total).toLocaleString()} m`:'0 m'; $('ptsv').textContent=total; }
function nextRound(){
  if(round>=ROUNDS) return finish();
  locked=false; timerOn=false; missCount=0; const p=dive[round];
  show('play'); $('rno').textContent=`${round+1} / ${ROUNDS}`; $('prompt').textContent=p.text; $('hint').textContent='';
  const inp=$('answer'); inp.value=''; inp.disabled=false; $('go').disabled=false; inp.focus({preventScroll:true});
  setStreak(); $('card').classList.add('paused'); $('bar').style.transform='scaleX(1)'; $('ringf').style.strokeDashoffset=0; $('secs').textContent=Math.round(ROUND_MS/1000);
  clearInterval(timer); clearTimeout(previewT); previewT=setTimeout(beginTimer,2000); paintSegs(); setDepthHud();
}
function beginTimer(){ if(timerOn||locked) return; timerOn=true; $('card').classList.remove('paused'); deadline=performance.now()+ROUND_MS; clearInterval(timer); timer=setInterval(tick,100); tick(); }
function tick(){
  const left=Math.max(0,deadline-performance.now());
  $('bar').style.transform=`scaleX(${left/ROUND_MS})`; $('ringf').style.strokeDashoffset=100*(1-left/ROUND_MS); $('secs').textContent=Math.ceil(left/1000);
  document.body.classList.toggle('hurry',left<8000&&!locked);
  if(left<=3000&&left>0&&Math.floor(left/100)%10===0) sfx.tick();
  if(left<=0&&!locked) settle(null);
}
$('skip').addEventListener('click',()=>{ if(!locked) settle(null,true); });
$('answer').addEventListener('input',()=>{ beginTimer(); tone(620+Math.random()*180,.025,'square',.01); });
const ROASTS=['Bold. The chart has never heard of it.','That’s either genius or a typo.','Too clever. The chart is stumped.','Creative! Also wrong.','Not on my chart, and I looked.','Even the anglerfish are confused.'];
const WRONGFIT=['Real thing, but it doesn’t fit this clue.','Close to the topic, wrong shape for the clue.','That exists, just not here.'];
function submit(e){
  e&&e.preventDefault(); if(locked) return;
  const v=$('answer').value.trim(); if(!v) return; beginTimer();
  const p=dive[round]; const m=match(v,p.answers);
  if(m){ settle(m); return; }
  let why=ROASTS[(missCount+v.length)%ROASTS.length]; missCount++;
  if(p.fullPool&&match(v,p.fullPool)) why=WRONGFIT[(missCount)%WRONGFIT.length];
  $('hint').textContent=why; sfx.bad(); $('answer').classList.remove('shake'); void $('answer').offsetWidth; $('answer').classList.add('shake'); $('answer').select();
}
function countTo(el,from,to,ms,fmt){
  const t0=performance.now(); (function step(now){const k=Math.min(1,(now-t0)/ms),e=1-Math.pow(1-k,3);el.textContent=fmt(Math.round(from+(to-from)*e));if(k<1)requestAnimationFrame(step);})(t0);
}
const FLAV={plankton:['Everyone’s first thought. The surface is crowded.','Safe, familiar, floating.'],schooler:['Swimming with the school. Nothing wrong with that.','Respectable. A little deeper next time.'],rare:['Now we’re talking. Few people go this way.','A proper find. The light is fading.'],deepcut:['Deep cut! That’s real obscurity.','The pressure is building and you didn’t flinch.'],gem:['Trench gem. Almost nobody gets here.','Absurd. The anglerfish are taking notes.'],none:['Out of air. The dark keeps its secrets.','The clock won. Try the next clue.'],skip:['Skipping is allowed. The sea is patient.','Saving your breath. Smart.','Not every current is worth riding.']};
const TIER_ORDER=['plankton','schooler','rare','deepcut','gem'];
function settle(m,skipped){
  locked=true; clearInterval(timer); clearTimeout(previewT); document.body.classList.remove('hurry');
  $('answer').disabled=true; $('go').disabled=true;
  const p=dive[round], before=total; let r, t=null;
  if(m){ t=TIERS[m.a.tier]; r={prompt:p.text,answer:m.a.name,tier:m.a.tier,score:t.score,best:p.answers[p.answers.length-1].name};
    total+=t.score; sfx.tier(m.a.tier); pulse=m.a.tier==='gem'?1.4:m.a.tier==='deepcut'?1:.7; pulseColor=t.color;
  } else { r={prompt:p.text,answer:'',tier:null,score:0,best:''}; sfx.bad(); }
  results.push(r); streak=m?streak+1:0;
  const key=m?m.a.tier:'none', fk=skipped?'skip':key, col=t?t.color:'#8fa6bd', idx=m?TIER_ORDER.indexOf(key):-1;
  const bandNew=bandFor(total)[1]!==bandFor(before)[1]?bandFor(total):null, bottom=total>=MAXPTS;
  const rare=p.answers.slice(-3).reverse(), flav=FLAV[fk][Math.floor(Math.random()*FLAV[fk].length)];
  const flavLine=bottom?'<b>Challenger Deep.</b> The bottom of the world.':bandNew?`Entering the <b>${bandNew[1]}</b> zone. ${flav}`:flav;
  $('rv').style.setProperty('--tc',col);
  const nA=p.answers.length, ai=m?p.answers.indexOf(m.a):-1, obs=m?(nA>1?Math.round(Math.max(0,ai)/(nA-1)*100):0):0;
  const nSp=idx>=4?22:idx>=2?14:8, sparks=m&&idx>=1?Array.from({length:nSp},(_,i)=>`<i style="--a:${Math.round(i/nSp*360+Math.random()*14)}deg;--d:${95+Math.round(Math.random()*70)}px;--dl:${(Math.random()*.25).toFixed(2)}s"></i>`).join(''):'';
  const bNow=biomeAt(M(total)), pctB=Math.min(100,M(total)/CHALLENGER*100), pct0=Math.min(100,M(before)/CHALLENGER*100);
  const variant=key==='none'?'':['','2','3'][Math.floor(Math.random()*3)];
  $('rv').innerHTML=`<div class="rv-stage"><div class="rv-rays"></div><div class="rv-ring"><div class="rv-in"><img class="rv-art" src="tiers/${key}${variant}.svg" alt=""></div></div><div class="rv-spark">${sparks}</div></div>
   <div class="rv-card">
    <span class="rv-ribbon${m?'':' dim'}">${m?'◆ '+t.name+' ◆':skipped?'Skipped':'Out of air'}</span>
    <h2 class="rv-ans">${m?esc(m.a.name):skipped?'No points this round':'Time ran out'}</h2>
    ${m?`<div class="rv-stats"><div class="p"><small>POINTS</small><b id="rvP">+0</b></div><div><small>OBSCURITY</small><b>${obs}<em>%</em></b></div><div class="s"><small>SANK</small><b id="rvM">+0 m</b></div></div>`:'<div style="height:14px"></div>'}
    <div class="rv-depth"><div class="rv-dt"><div class="rv-df" id="rvF" style="width:${pct0}%"></div>${[600,2000,4500,7500].map(v=>`<i class="rv-tk" style="left:${v/CHALLENGER*100}%"></i>`).join('')}</div>
     <div class="rv-dl"><span>${bNow.name}</span><b id="rvT">${M(before).toLocaleString()} m</b></div></div>
    <p class="rv-flav">${flavLine}</p>
    <div class="gems"><h4>RAREST GEMS FOR THIS CLUE</h4><div>${rare.map(a=>`<span>${esc(a.name)}<em>+${TIERS[a.tier].score}</em></span>`).join('')}</div></div>
    <button class="cta" id="nextBtn">${round+1>=ROUNDS?'See results':'Next clue'} ▶</button>
   </div>`;
  revealAt=Date.now(); show('rv'); $('nextBtn').onclick=advance; $('nextBtn').focus({preventScroll:true});
  depthTarget=total; setDepthHud(); paintSegs();
  if(m){ setTimeout(()=>{ sfx.dive(); diveNow(t.score/100); $('rvF').style.width=pctB+'%'; countTo($('rvP'),0,t.score,900,n=>'+'+n); countTo($('rvM'),0,M(total)-M(before),1500,n=>'+'+n.toLocaleString()+' m'); countTo($('rvT'),M(before),M(total),1500,n=>n.toLocaleString()+' m'); },600); }
}
function advance(){ if(Date.now()-revealAt<500) return; round++; nextRound(); }
addEventListener('keydown',e=>{ if(e.key==='Escape'&&!locked&&!$('play').hidden){e.preventDefault();settle(null,true);return;} if(e.key==='Enter'&&!e.repeat&&!$('rv').hidden){e.preventDefault();advance();} });
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const BIOME_COL={reef:'#2fb5b0',kelp:'#2a9a6c',midnight:'#4a4ad0',abyss:'#7a66b0',hadal:'#c04a3a'};
const BAND_TIER=['plankton','schooler','rare','deepcut','gem','gem'];
function finish(){
  const bi=BANDS.indexOf(bandFor(total)), b=BANDS[bi], bt=BAND_TIER[bi], tcol=TIERS[bt].color, mt=M(total);
  const st=store.get('stats',{dives:0,best:0,total:0}), isPB=st.dives>0&&total>st.best;
  st.dives++; st.total+=total; st.best=Math.max(st.best,total); store.set('stats',st);
  const zone=biomeAt(mt).name, pct=Math.min(100,mt/CHALLENGER*100), eh=$('eh'); eh.style.setProperty('--tc',tcol);
  $('e-med').innerHTML=`<div class="rv-stage" style="--tc:${tcol}"><div class="rv-rays"></div><div class="rv-ring"><div class="rv-in"><img class="rv-art" src="tiers/${bt}.svg" alt=""></div></div></div><span class="rv-ribbon" style="--tc:${tcol}">◆ ${b[1]} ◆</span>`;
  $('e-pb').hidden=!isPB; let dl='';if(dailyMode){const D=store.get('daily',{date:'',score:0,streak:0,last:''});const today=dayKey(),y=new Date(Date.now()-864e5);
    if(D.date!==today){D.streak=(D.last===dayKey(y))?D.streak+1:1;D.last=today;D.date=today;D.score=total;}else D.score=Math.max(D.score,total);store.set('daily',D);
    dl='DAILY DIVE · '+today+(D.streak>1?' · '+D.streak+'\u2011DAY STREAK':'');}
  $('e-band').textContent=dl; $('e-band').classList.toggle('daily',!!dl); $('e-text').textContent=b[2]; $('e-depth').textContent=`${mt.toLocaleString()} m · ${zone}`;
  countTo($('e-score'),0,total,1300,n=>String(n));
  // vertical gauge (desktop) + horizontal bar (phone)
  const segs=BIOMES.map((x,i)=>{const lo=x.from/CHALLENGER*100, hi=(BIOMES[i+1]?BIOMES[i+1].from:CHALLENGER)/CHALLENGER*100; return {x,lo,hi};});
  $('eg').innerHTML=`<div class="gt">${segs.map(g=>`<i style="top:${g.lo}%;height:${g.hi-g.lo}%;background:${BIOME_COL[g.x.id]}"></i>`).join('')}<div class="gdim" style="top:${pct}%"></div></div>`+
    segs.map(g=>`<div class="gl" style="top:${(g.lo+g.hi)/2}%"><b>${({reef:'Reef',kelp:'Kelp',midnight:'Midnight',abyss:'Abyss',hadal:'Hadal'})[g.x.id]}</b>${g.x.from?(g.x.from>=1000?(g.x.from/1000)+' km':g.x.from+' m'):'0 m'}</div>`).join('')+
    `<div class="gm" id="gm" style="top:0%"><s></s><em>${mt.toLocaleString()} m</em></div>`;
  requestAnimationFrame(()=>requestAnimationFrame(()=>{const g=$('gm'); if(g) g.style.top=pct+'%';}));
  $('ehb').innerHTML=`<div class="rv-dt"><div class="rv-df" id="ehf" style="width:0"></div>${[600,2000,4500,7500].map(v=>`<i class="rv-tk" style="left:${v/CHALLENGER*100}%"></i>`).join('')}</div><div class="rv-dl"><span>${zone}</span><b>${mt.toLocaleString()} m</b></div>`;
  requestAnimationFrame(()=>requestAnimationFrame(()=>{const f=$('ehf'); if(f) f.style.width=pct+'%';}));
  $('trail').innerHTML=results.map((r,i)=>{const t=r.tier&&TIERS[r.tier];return `<div class="tr" style="--tc:${t?t.color:'#6f869c'};animation-delay:${.5+i*.08}s"><div class="ci"><img src="tiers/${r.tier||'none'}.svg" alt=""></div><small>${r.score}</small></div>`;}).join('');
  let bestI=0; results.forEach((r,i)=>{if(r.score>results[bestI].score) bestI=i;});
  $('e-list').innerHTML=results.map((r,i)=>{const t=r.tier&&TIERS[r.tier];return `<li class="${i===bestI&&r.score>0?'best':''}" style="--tc:${t?t.color:'#6f869c'}"><span class="el-n">${i+1}</span><span class="el-e"><img src="tiers/${r.tier||'none'}.svg" alt=""></span><span class="el-b"><b>${esc(r.answer||'Out of air')}${i===bestI&&r.score>0?'<span class="bc">★ BEST CATCH</span>':''}</b><small>${esc(r.prompt)}</small></span><span class="el-s" style="color:${t?t.color:'#6f869c'}">${r.score}</span></li>`;}).join('');
  show('end'); depthTarget=total; window.scrollTo(0,0); prepSubmit(); paintSegs();
}
// ---------- share image ----------
async function makeCard(){
  const W=1080,Hh=1350,c=document.createElement('canvas');c.width=W;c.height=Hh;const x=c.getContext('2d');
  try{await Promise.all([document.fonts.load('800 80px Inter'),document.fonts.load('700 30px FathomMono')]);}catch{}
  const g=x.createLinearGradient(0,0,0,Hh);g.addColorStop(0,'#0f6aa8');g.addColorStop(.35,'#073a70');g.addColorStop(.7,'#03163a');g.addColorStop(1,'#010612');x.fillStyle=g;x.fillRect(0,0,W,Hh);
  for(let i=0;i<5;i++){const rx=W*(.1+i*.2),rg=x.createLinearGradient(0,0,0,Hh*.6);rg.addColorStop(0,'rgba(180,230,255,.13)');rg.addColorStop(1,'rgba(180,230,255,0)');x.fillStyle=rg;x.beginPath();x.moveTo(rx,0);x.lineTo(rx+90,0);x.lineTo(rx+230,Hh*.6);x.lineTo(rx-90,Hh*.6);x.fill();}
  const R=mulberry(9);for(let i=0;i<70;i++){x.globalAlpha=.15+R()*.4;x.fillStyle='#cfe9ff';x.beginPath();x.arc(R()*W,R()*Hh,.8+R()*2.4,0,6.3);x.fill();}x.globalAlpha=1;
  const mt=M(total), bi=BANDS.indexOf(bandFor(total)), tcol=TIERS[BAND_TIER[bi]].color;
  x.textAlign='center';x.fillStyle='#4de3ff';x.font='700 26px FathomMono, monospace';x.fillText('T H E   R A R E - A N S W E R   D I V E',W/2,110);
  x.font='800 150px Inter, sans-serif';const tg=x.createLinearGradient(0,150,0,270);tg.addColorStop(0,'#fff');tg.addColorStop(1,'#7fd0ff');x.fillStyle=tg;x.save();x.shadowColor='rgba(60,170,255,.6)';x.shadowBlur=40;x.fillText('FATHOM',W/2+10,265);x.restore();
  // medallion
  const img=(src)=>new Promise(r=>{const i=new Image();i.onload=()=>r(i);i.onerror=()=>r(null);i.src=src;});
  const [art,...tr]=await Promise.all([img(`tiers/${BAND_TIER[bi]}.svg`),...results.map(r=>img(`tiers/${r.tier||'none'}.svg`))]);
  const cx=W/2,cy=520,rr=150;x.save();x.shadowColor=tcol;x.shadowBlur=60;x.beginPath();x.arc(cx,cy,rr+8,0,6.3);x.fillStyle=tcol;x.fill();x.restore();
  const rg2=x.createRadialGradient(cx,cy-40,10,cx,cy,rr);rg2.addColorStop(0,'#16406a');rg2.addColorStop(1,'#050f22');x.beginPath();x.arc(cx,cy,rr,0,6.3);x.fillStyle=rg2;x.fill();
  x.save();x.beginPath();x.arc(cx,cy,rr,0,6.3);x.clip();if(art)x.drawImage(art,cx-rr*1.2,cy-rr*1.2,rr*2.4,rr*2.4);x.restore();
  x.fillStyle=tcol;x.font='800 40px Inter, sans-serif';x.fillText('◆ '+BANDS[bi][1].toUpperCase()+' ◆',cx,742);
  x.fillStyle='#fff';x.font='800 210px Inter, sans-serif';x.fillText(String(total),cx,930);
  x.fillStyle='#8fb1cc';x.font='700 28px FathomMono, monospace';x.fillText('OF 700 POINTS',cx,985);
  x.fillStyle='#4de3ff';x.font='800 58px Inter, sans-serif';x.fillText(`−${mt.toLocaleString()} m`,cx,1066);
  // gauge bar
  const gx0=140,gw=W-280,gy=1112;BIOMES.forEach((bm,i)=>{const lo=bm.from/CHALLENGER,hi=(BIOMES[i+1]?BIOMES[i+1].from:CHALLENGER)/CHALLENGER;x.fillStyle=BIOME_COL[bm.id];x.globalAlpha=mt/CHALLENGER>=lo?1:.3;x.beginPath();x.roundRect(gx0+gw*lo+2,gy,gw*(hi-lo)-4,16,8);x.fill();});x.globalAlpha=1;
  const mx=gx0+gw*Math.min(1,mt/CHALLENGER);x.save();x.shadowColor='#ffd166';x.shadowBlur=24;x.fillStyle='#ffd166';x.beginPath();x.arc(mx,gy+8,15,0,6.3);x.fill();x.restore();x.strokeStyle='#fff3c4';x.lineWidth=4;x.beginPath();x.arc(mx,gy+8,15,0,6.3);x.stroke();
  // trail
  const n=results.length,sp=104,x0=W/2-(n-1)*sp/2;results.forEach((r,i)=>{const t=r.tier&&TIERS[r.tier],col=t?t.color:'#6f869c',px=x0+i*sp,py=1205;x.beginPath();x.arc(px,py,38,0,6.3);const gg=x.createRadialGradient(px,py-10,4,px,py,38);gg.addColorStop(0,'#16406a');gg.addColorStop(1,'#050f22');x.fillStyle=gg;x.fill();x.lineWidth=4;x.strokeStyle=col;x.stroke();
    x.save();x.beginPath();x.arc(px,py,35,0,6.3);x.clip();if(tr[i])x.drawImage(tr[i],px-46,py-46,92,92);x.restore();});
  x.fillStyle='#6f8aa4';x.font='700 24px FathomMono, monospace';x.fillText('wizardecosystem.dev/arcade/fathom',W/2,1300);
  return new Promise(res=>c.toBlob(res,'image/png'));
}
function shareText(){return `Fathom ${dailyMode?'Daily '+dayKey()+' ':''}🦐 ${total}/700 · ${M(total).toLocaleString()} m\n${results.map(r=>r.tier?TIERS[r.tier].emoji:'⬛').join('')}`;}
$('go').addEventListener('click',submit); $('form').addEventListener('submit',submit);
$('startBtn').onclick=()=>start(); $('dailyBtn').onclick=()=>start(true); $('again').onclick=()=>start(); $('homeBtn').onclick=renderHome;
$('share').onclick=async()=>{const t=shareText()+'\nwizardecosystem.dev/arcade/fathom';
  try{const blob=await makeCard(), file=new File([blob],'fathom-dive.png',{type:'image/png'});
    if(navigator.canShare&&navigator.canShare({files:[file]})){try{await navigator.share({files:[file],text:t});return;}catch(e){if(e.name==='AbortError')return;}}}catch{}
  try{await navigator.clipboard.writeText(t);$('share').textContent='Copied!';}catch{ prompt('Copy:',t); }setTimeout(()=>$('share').textContent='Share',1500);};
$('saveImg').onclick=async()=>{try{const blob=await makeCard(),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='fathom-dive.png';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),4000);}catch{}};
const mute=$('mute'); const paintMute=()=>mute.textContent=muted?'🔇':'🔊'; paintMute();
mute.onclick=()=>{muted=!muted;store.set('muted',muted);paintMute(); muted?stopAmbient():(!$('home').hidden?0:startAmbient());};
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
let lbPeriod='all', lbDay='';
const DAILY_START='2026-12-21';
function dayOptions(){const o=[],today=dayKey();let t=Date.parse(today+'T00:00:00Z');const s=Date.parse(DAILY_START+'T00:00:00Z');
  for(let i=0;t>=s;i++,t-=864e5){const k=new Date(t).toISOString().slice(0,10);const lab=i===0?'Today':i===1?'Yesterday':new Date(t).toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});o.push(`<option value="${k}">${lab}${i>1?'':' · '+k}</option>`);}
  return o.join('');}
function playerId(){let p=store.get('player',null);if(!p){p=Array.from(crypto.getRandomValues(new Uint8Array(18)),b=>b.toString(16).padStart(2,'0')).join('');store.set('player',p);}return p;}
async function openLb(period){
  lbPeriod=period||lbPeriod; $('lb').hidden=false;
  document.querySelectorAll('#lbTabs button').forEach(b=>b.classList.toggle('on',b.dataset.p===lbPeriod));
  const ds=$('lbDay'); ds.hidden=lbPeriod!=='daily';
  if(!ds.dataset.built||ds.dataset.built!==dayKey()){ds.innerHTML=dayOptions();ds.dataset.built=dayKey();lbDay=dayKey();}
  if(!lbDay) lbDay=dayKey(); ds.value=lbDay;
  $('lbList').innerHTML='<li class="lbmsg">Loading…</li>';
  try{
    const j=await api(lbPeriod==='daily'?'/api/fathom/daily/leaderboard?limit=50&date='+(lbDay||dayKey()):'/api/fathom/leaderboard?period='+lbPeriod+'&limit=50'); const me=(store.get('name','')||'').toLowerCase();
    $('lbList').innerHTML=j.rows.length?j.rows.map(r=>`<li class="${r.name.toLowerCase()===me?'me':''}"><span class="lr">${r.rank}</span><span class="ln">${esc(r.name)}${r.wizard?' <i title="Verified Wizard account">🧙</i>':''}</span><span class="ld">${M(r.score).toLocaleString()} m</span><span class="ls">${r.score}</span></li>`).join(''):'<li class="lbmsg">No dives yet. Be the first.</li>';
  }catch(e){ $('lbList').innerHTML='<li class="lbmsg">Couldn’t load the leaderboard right now.</li>'; }
}
document.querySelectorAll('#lbTabs button').forEach(b=>b.onclick=()=>openLb(b.dataset.p));
$('lbDay').onchange=e=>{lbDay=e.target.value;openLb('daily');};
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
    const j=await api(dailyMode?'/api/fathom/daily/score':'/api/fathom/score','POST',{token:diveToken,score:total,tiers:results.map(r=>r.tier||'none'),player:playerId(),...extra});
    submitted=true; if(!j.wizard) store.set('name',j.name);
    $('subMsg').innerHTML=`<b>${esc(j.name)}</b>${j.wizard?' 🧙':''}: ${dailyMode?(j.counted===false?`Already ranked today with ${j.best}. Replays don’t count, #${j.rank.daily}`:`#${j.rank.daily} on today’s Daily Dive`):`#${j.rank.all} all-time · #${j.rank.week} this week · #${j.rank.day} today`} <button class="lnk" id="seeLb">See leaderboard</button>`;
    $('seeLb').onclick=()=>openLb(dailyMode?'daily':'all');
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
window.__fathom={cur:()=>dive[round],force:n=>{total=n;depthTarget=n;depthShown=n;setDepthHud();},addLists,prepSubmit,newDive,match,ALL,buildFromList,mulberry}; // test hook
})();