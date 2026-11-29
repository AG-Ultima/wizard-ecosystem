/* Dash Cube engine: levels, geometry builder and physics. No DOM, so a Node test can load it and prove each level is clearable.
   Units are tiles and seconds. y grows upward. The floor is y = 0; closed sections also have a ceiling at y = CEIL. */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.DashEngine = factory(); })(this, function () {
'use strict';
const CEIL = 7, G = 38, V0 = 13, PADV = 17, ORBV = 12.4;
const SIZE = { cube: .9, ball: .9, spider: .9, ufo: .9, ship: .8, wave: .3 };
const GROUND = { cube: 1, ball: 1, spider: 1, ufo: 1 };
const SPEEDS = { slow: .8, normal: 1, fast: 1.25 };
const rnd = s => () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);

/* ---------- levels ----------
   h: how hard the level is (0..1). rhythm: gaps between hazards in half-beats, cycled. off: where hazards sit in the beat (0 = on the beat, .5 = off-beat).
   pool: which cube patterns the level uses. plan: [mode, beats, options]; options: speed ('fast'|'slow'), flip (gravity flips), style (tunnel shape). */
const LEVELS = [
  { name:'Moonrise', secs:90, diff:'Normal', stars:2, face:'🙂', bpm:128, speed:8.4, seed:11, hue:[262,40], sky:['#140a30','#2a1458'], h:.12, rhythm:[3,4,3,5], off:0,
    pool:[0,1,2,3,4,6,9,13], plan:[['cube',112]] },
  { name:'Gold Rush', secs:110, diff:'Hard', stars:4, face:'😐', bpm:136, speed:9.4, seed:29, hue:[42,262], sky:['#1d0f2a','#4a2410'], h:.34, rhythm:[2,2,3,2], off:0,
    pool:[9,10,11,12,5,13,14,3], plan:[['cube',24],['ship',16,{style:'pillars'}],['cube',24],['ship',8,{style:'wander'}],['cube',32]] },
  { name:'Monolith', secs:125, diff:'Hard', stars:6, face:'😐', bpm:140, speed:10, seed:71, hue:[0,0], sky:['#dcdcdc','#a6a6a6'], mono:true, h:.5, rhythm:[3], off:0,
    pool:[0], plan:[['cube',100,{script:true}]] },
  { name:'Stardust', secs:150, diff:'Hard', stars:5, face:'😐', bpm:112, speed:8.6, seed:47, hue:[200,320], sky:['#061230','#1b2a6b'], h:.46, rhythm:[4,3,5,3], off:0,
    pool:[2,6,7,8,14,15,5,13], plan:[['cube',16,{speed:'slow'}],['ship',24,{style:'wander',speed:'slow'}],['cube',16],['wave',16,{speed:'slow'}],['cube',16,{speed:'fast'}],['ship',16,{style:'zigzag'}],['cube',16]] },
  { name:'Neon Drift', secs:175, loops:2, diff:'Harder', stars:7, face:'😠', bpm:144, speed:10.2, seed:63, hue:[165,300], sky:['#04161a','#0b4a4a'], h:.62, rhythm:[2,3,2,3,4], off:0,
    pool:[1,2,5,8,13,14], plan:[['cube',8],['wave',24],['cube',8],['wave',16,{flip:true}],['ship',16,{flip:true,style:'zigzag'}],['wave',24,{speed:'fast'}],['cube',8]] },
  { name:'Obsidian', secs:200, diff:'Harder', stars:8, face:'😠', bpm:118, speed:9.2, seed:81, hue:[18,262], sky:['#14090a','#3a1418'], h:.7, rhythm:[3,2,4,2], off:.5,
    pool:[0,2,7,12,14,15], plan:[['ball',16],['cube',8],['spider',16],['ufo',16,{style:'pillars'}],['ball',16],['spider',16,{speed:'fast'}],['cube',8],['ball',24]] },
  { name:'Voltage', secs:225, loops:2, diff:'Insane', stars:10, face:'😡', bpm:152, speed:10, seed:104, hue:[55,200], sky:['#10120a','#2d3a0e'], h:.8, rhythm:[1,2,1,3,1,2], off:.25,
    pool:[0,1,2,4,7,8,16], plan:[['cube',12,{speed:'fast'}],['ufo',16,{style:'wander',speed:'slow'}],['cube',12,{speed:'fast'}],['wave',16,{speed:'fast'}],['spider',16,{speed:'slow'}],['cube',16,{speed:'fast'}],['ufo',12,{style:'pillars',speed:'fast'}],['cube',12]] },
  { name:'Eclipse', secs:255, loops:2, diff:'Insane', stars:12, face:'😡', bpm:156, speed:10.6, seed:120, hue:[285,20], sky:['#10061a','#35104a'], h:.88, rhythm:[2,2,3,1,2],off:0,
    pool:[11,12,15,14,8,16], plan:[['ship',8,{flip:true}],['ufo',8,{flip:true,style:'wander'}],['cube',8],['wave',12,{flip:true}],['ball',12],['ship',12,{flip:true,style:'zigzag'}],['spider',12],['wave',12,{flip:true}],['ufo',12,{style:'pillars'}],['cube',8,{speed:'fast'}]] },
  { name:"Wizard's Gauntlet", secs:290, loops:2, diff:'Demon', stars:15, face:'💀', bpm:164, speed:11.2, seed:138, hue:[48,280], sky:['#0a0618','#2a1a52'], h:1, rhythm:[1,2,2,1,3],off:0,
    pool:[0,1,2,4,7,8,11,12,14,15,16], plan:[['cube',12,{speed:'fast'}],['ship',12,{style:'zigzag'}],['ball',12,{speed:'fast'}],['wave',16,{flip:true}],['ufo',12,{style:'pillars'}],['spider',16],['cube',12,{speed:'fast'}],['wave',12,{speed:'slow',flip:true}],['ship',12,{style:'wander',speed:'fast'}],['ball',12,{flip:true}],['spider',12,{speed:'fast'}],['ufo',12],['cube',16,{speed:'fast'}]] }
];

/* Level length: each level lists a target in seconds (secs). Loops repeat the plan, and the plan's section lengths are stretched so the run lands on the target (ignores speed portals, which shift it a little). */
LEVELS.forEach(L => {
  if (!L.secs) return;
  const base = L.plan.reduce((a, p) => a + p[1], 0), want = L.secs * L.bpm / 60;
  L.loops = L.mono ? 1 : Math.max(1, Math.round(want / (base * 1.6)));
  const f = want / (base * L.loops);
  L.plan = L.plan.map(([m, b, o]) => o ? [m, Math.max(6, Math.round(b * f)), o] : [m, Math.max(6, Math.round(b * f))]);
});
LEVELS.forEach((L, i) => { L.id = i; });

/* ---------- geometry ---------- */
function build(L) {
  const r = rnd(L.seed), beat = L.speed * 60 / L.bpm;       // tiles per beat at base speed
  const obs = [], sections = [], h = L.h;
  const spike = (x, y = 0, f = 0) => obs.push({ t:'s', x, y, w:1, h:1, f });
  const block = (x, bh, w = 1, y = 0) => obs.push({ t:'b', x, y, w, h:bh });
  const pad = x => obs.push({ t:'pad', x, y:0, w:1, h:.3 });
  const orb = (x, y) => obs.push({ t:'orb', x:x - .5, y:y - .5, w:1, h:1 });
  const portal = (x, kind) => obs.push({ t:'p', kind, x, y:0, w:.6, h:CEIL });
  const deco = (x, dh, w = 1) => obs.push({ t:'deco', x, y:0, w, h:dh });
  const half = beat / 2;

  const cubeP = [
    x => { spike(x); return 1; },                                                          // 0
    x => { spike(x); spike(x + 1); return 2; },                                            // 1
    x => { spike(x); spike(x + 1); spike(x + 2); return 3; },                              // 2
    x => { block(x, 1, 2); return 2; },                                                    // 3
    x => { block(x, 1); spike(x + 4.6); return 5.6; },                                     // 4
    x => { block(x, 1, 2); block(x + 2, 2, 2); return 4; },                                // 5
    x => { block(x, 1, 3); spike(x + 3.6); return 4.6; },                                  // 6
    x => { spike(x); block(x + 4, 1, 2); spike(x + 8.4); return 9.4; },                    // 7
    x => { block(x, 1); block(x + 2, 2, 2); spike(x + 5); return 6; },                     // 8
    x => { pad(x); spike(x + 3); spike(x + 4); spike(x + 5); return 7.5; },                // 9
    x => { pad(x); block(x + 4, 3, 3); return 8; },                                        // 10
    x => { orb(x + 3.4, 1.9); for (let i = 1; i <= 5; i++) spike(x + i); return 8; },      // 11
    x => { block(x, 1, 2); orb(x + 4.5, 2.2); for (let i = 3; i <= 6; i++) spike(x + i); return 8; }, // 12
    x => { block(x, 1, 2); block(x + 2, 2, 2); block(x + 4, 1, 2); return 6; },            // 13
    x => { block(x, 1, 5); spike(x + 2.2, 1); return 5; },                                 // 14
    x => { orb(x + 3.6, 1.9); orb(x + 7.6, 1.9); for (let i = 1; i <= 9; i++) spike(x + i); return 11; }, // 15
    x => { spike(x); spike(x + 3.4); spike(x + 6.8); return 7.8; }                         // 16
  ];

  /* Monolith: hand-placed in the style of a classic minimalist level. Calm single spikes, block stairs up to a plateau, stepping stones over spike floors. */
  function genMonolith(x0, x1) {
    let x = x0 + 14;
    const gap = g => { x += g; };
    const stairs = (n, step = 2) => { for (let i = 0; i < n; i++) block(x + i * step, i + 1, step); const w = n * step; x += w; return w; };
    const plateau = (hh, len, spikesAt) => { block(x, hh, len); spikesAt.forEach(s => spike(x + s, hh)); x += len; };
    const stones = (n, startH, spacing, w) => {
      block(x, startH, 3); x += 3;                                          // launch platform
      const endX = x + 3.4 + spacing * n + w;
      for (let i = x; i < endX; i++) spike(i);
      for (let k = 0; k < n; k++) { const fx = x + 3.4 + spacing * k, hh = startH + 1 + k; block(fx, hh, w); deco(fx + (w - 1) / 2, hh - 1 + 0.001, 1); }
      x = endX;
    };
    // intro: singles with room to breathe
    spike(x); gap(15); spike(x); gap(13); spike(x); spike(x + 1); gap(15); spike(x); spike(x + 1.6); gap(14);
    block(x, 1, 3); gap(14); spike(x); spike(x + 1); spike(x + 2); gap(15);
    // first climb
    stairs(4); plateau(4, 10, [3.5, 7]); gap(7);
    spike(x); gap(12); block(x, 1, 2); spike(x + 6); gap(15);
    stones(4, 1, 5.4, 2); gap(9);
    // second wave: tighter
    spike(x); spike(x + 1); gap(11); block(x, 1, 3); spike(x + 5); spike(x + 6); gap(15);
    stairs(5); plateau(5, 14, [3, 6.5, 10]); gap(8);
    spike(x); gap(10); spike(x); spike(x + 1); spike(x + 2); gap(13);
    stones(5, 1, 5.5, 2); gap(10);
    block(x, 1, 2); block(x + 3, 2, 2); block(x + 6, 3, 2); gap(12); spike(x); gap(11);
    stairs(3, 3); plateau(3, 12, [4, 8]); gap(8);
    stones(6, 1, 5.6, 2); gap(14);
    // act two onward: keep composing the same vocabulary, a little tighter and taller as the level goes on, until the level runs out
    let last = -1;
    while (x < x1 - 24) {
      const p = Math.min(1, (x - x0) / Math.max(1, x1 - x0));
      let m; do { m = Math.floor(r() * 6); } while (m === last); last = m;
      if (m === 0) { const n = 1 + Math.floor(r() * 3); for (let i = 0; i < n; i++) spike(x + i * (r() < .3 ? 1.6 : 1)); gap(n + 11 - p * 2); }
      else if (m === 1) { const w = 2 + Math.floor(r() * 2); block(x, 1, w); spike(x + w + 3 + r() * 2); gap(w + 14 - p * 2); }
      else if (m === 2) { const n = 3 + Math.floor(r() * 2 + p * 2), len = 8 + n * 1.6; stairs(n); plateau(n, len, len > 12 ? [3, 6.5, 10] : [3.5, 7]); gap(8); }
      else if (m === 3) { stones(4 + Math.floor(r() * 2 + p * 2), 1, 5.4 + r() * .3, 2); gap(11); }
      else if (m === 4) { block(x, 1, 2); block(x + 3, 2, 2); block(x + 6, 3, 2); gap(12); spike(x); gap(11); }
      else { spike(x); gap(10); spike(x); spike(x + 1); spike(x + 2); gap(13); }
    }
    return x;
  }
  function genCube(x0, x1, o = {}) {
    if (o.script) { genMonolith(x0, x1); return; }
    const pool = L.pool; let x = x0 + Math.max(7, beat * 1.6), k = 0;
    while (x < x1 - beat * 3) {
      const used = cubeP[pool[Math.floor(r() * pool.length)]](x);
      const minGap = 4.6 - h * 1.5, rhy = L.rhythm[k++ % L.rhythm.length] * half;
      x += used + minGap + Math.max(0, rhy - 1.2) * (1 - h * .35);
      x = Math.ceil((x - L.off * beat) / half) * half + L.off * beat;
    }
  }
  /* tunnels for ship and ufo */
  function tunnel(x0, x1, gapBase, slope, minC, maxC, style) {
    const startX = x0 + Math.max(6, beat * 1.5), gap = gapBase - h * .55;
    if (style === 'pillars') {
      for (let x = startX + 3, side = 0; x < x1 - 6; x += 5.5 - h * 1.2) {
        const c = 1.9 + r() * 3.2, g = gap + .5, w = 1.2;
        block(x, Math.max(.1, c - g / 2), w, 0); block(x, CEIL - (c + g / 2), w, c + g / 2);
        if (r() > .6 && h > .5) spike(x + w + 1.6, 0);
      }
      return;
    }
    let c = 3.5, v = 0, ph = r() * 6;
    for (let x = x0; x < x1; x += 1) {
      if (x <= startX) continue;
      let g = gap;
      if (x <= startX + 4) g = gap + 2.4 * (1 - (x - startX) / 4);
      else if (x1 - x < 5) { c += (3.5 - c) * .5; g = gap + 1.2; }
      else if (style === 'zigzag') { ph += .52; c = 3.5 + Math.sin(ph) * Math.min(maxC - 3.5, 1.6 + h * .7); }
      else { v += (r() - .5) * slope * .9; v = Math.max(-slope, Math.min(slope, v)); if (c + v < minC || c + v > maxC) v = -v; c += v; c = Math.max(minC, Math.min(maxC, c)); }
      const lo = c - g / 2, hi = c + g / 2;
      if (lo > .05) block(x, lo, 1.001, 0);
      if (CEIL - hi > .05) block(x, CEIL - hi, 1.001, hi);
    }
  }
  function waveTunnel(x0, x1) {
    const gap = 3.7 - h * .75, col = .5, startX = x0 + Math.max(6, beat * 1.5);
    let c = 3.5, dir = 0, left = 0;
    for (let x = x0; x < x1; x += col) {
      if (x <= startX) continue;
      let g = gap;
      if (x <= startX + 4) g = gap + 2.4 * (1 - (x - startX) / 4);
      else {
        if (left <= 0) {
          const lead = x1 - x < 5;
          const opts = lead ? [c > 3.6 ? -1 : c < 3.4 ? 1 : 0] : (c > 5 ? [-1, 0] : c < 2 ? [1, 0] : h > .6 ? [-1, 1, -1, 1, 0] : [-1, 0, 1]);
          dir = opts[Math.floor(r() * opts.length)]; left = 1.5 + Math.floor(r() * (h > .6 ? 3 : 4));
        }
        c += dir * col; left -= col;
        const mn = g / 2 + .05, mx = CEIL - g / 2 - .05; if (c > mx) { c = mx; left = 0; } if (c < mn) { c = mn; left = 0; }
      }
      const lo = c - g / 2, hi = c + g / 2;
      if (lo > .05) block(x, lo, col + .001, 0);
      if (CEIL - hi > .05) block(x, CEIL - hi, col + .001, hi);
    }
  }
  /* ball and spider: hazards on the floor and ceiling with spacing for the flip */
  function genSwitch(x0, x1, spider) {
    let x = x0 + Math.max(7, beat * 1.6), side = 0;
    const gapT = (spider ? 4.2 : 5.4) - h * (spider ? 1.1 : 1.5);
    while (x < x1 - beat * 2) {
      const k = Math.floor(r() * (spider ? 4 : 5)), f = side, yS = f ? CEIL - 1 : 0;
      if (k === 0) { spike(x, yS, f); x += 1; }
      else if (k === 1) { spike(x, yS, f); spike(x + 1, yS, f); x += 2; }
      else if (k === 2) { block(x, 2, 3, f ? CEIL - 2 : 0); x += 3; }
      else if (k === 3) { block(x, 1, 2, f ? CEIL - 1 : 0); spike(x + 2, f ? CEIL - 1 : 1, f); x += 3; }
      else { spike(x, 0, 0); spike(x, CEIL - 1, 1); x += 1; }                    // both surfaces at once: the flip must come before it
      x += gapT + r() * (spider ? 2 : 2.6) * (1 - h * .5);
      side = r() > .5 ? 1 - side : side;
      x = Math.ceil(x / (half / 2)) * (half / 2);
    }
  }
  function genSection(mode, x0, x1, o) {
    if (mode === 'cube') genCube(x0, x1, o);
    else if (mode === 'ship') tunnel(x0, x1, 3.7, .38 + h * .12, 2.1, 4.9, o.style || 'wander');
    else if (mode === 'ufo') tunnel(x0, x1, 4.3, .3 + h * .15, 2.3, 4.7, o.style || 'wander');
    else if (mode === 'wave') waveTunnel(x0, x1);
    else if (mode === 'ball') genSwitch(x0, x1, false);
    else if (mode === 'spider') genSwitch(x0, x1, true);
    if (o.flip) { const a = x0 + (x1 - x0) * .4, b = x0 + (x1 - x0) * .7; portal(a, 'gup'); portal(b, 'gdown'); }
  }
  let x = 0;
  const plan = Array.from({ length:L.loops || 1 }, () => L.plan).flat();
  plan.forEach(([mode, beats, o = {}], i) => {
    const x0 = x, x1 = x + beats * beat;
    sections.push({ mode, x0, x1, closed: mode !== 'cube' });
    if (i > 0 || mode !== 'cube') portal(x0 + 1, mode);
    const prev = i > 0 ? plan[i - 1][2] || {} : {};
    if (o.speed) portal(x0 + 2.4, o.speed); else if (prev.speed && prev.speed !== 'normal') portal(x0 + 2.4, 'normal');
    genSection(mode, x0 + (i === 0 ? 0 : 2), x1, o);
    x = x1;
  });
  const lead = beat * 6; obs.forEach(o => { o.x += lead; }); sections.forEach(s => { s.x0 += lead; s.x1 += lead; });
  sections.unshift({ mode:'cube', x0:-1, x1:lead, closed:false });
  const total = x + lead + beat * 2;
  const buckets = new Map();
  obs.forEach((o, i) => { o.id = i; for (let t = Math.floor(o.x); t <= Math.floor(o.x + o.w); t++) { let a = buckets.get(t); if (!a) buckets.set(t, a = []); a.push(o); } });
  return { obs, buckets, sections, total, beat, L };
}

/* ---------- state ---------- */
function newState() { return { px:0, py:0, vy:0, mode:'cube', g:1, sm:1, grounded:true, rot:0, lastOrb:-1, lastPad:-1, dead:false, won:false, t:0 }; }
const clone = s => Object.assign({}, s);
function sectionAt(lvl, px) { const S = lvl.sections; for (let i = S.length - 1; i >= 0; i--) if (px >= S[i].x0) return S[i]; return S[0]; }
function near(lvl, px) { const out = []; for (let t = Math.floor(px - 1.2); t <= Math.floor(px + 2.2); t++) { const a = lvl.buckets.get(t); if (a) for (const o of a) out.push(o); } return out; }

/* One physics step. held = button is down; press = it went down since the last step. Returns 'dead', 'win' or null. */
function step(st, lvl, dt, held, press) {
  const L = lvl.L; if (st.dead) return 'dead';
  const prevY = st.py, mode = st.mode, SZ = SIZE[mode], s = st.g, sp = L.speed * st.sm;
  st.px += sp * dt; st.t += dt;
  const sec = sectionAt(lvl, st.px), ceilOn = sec.closed;
  const nb = near(lvl, st.px), hx0 = mode === 'wave' ? st.px + .35 : st.px + .05, hx1 = mode === 'wave' ? st.px + .65 : st.px + (SZ >= .9 ? .95 : .9);

  // portals, pads and orbs act first
  for (const o of nb) {
    if (o.t === 'p') {
      if (st.px - sp * dt < o.x + o.w && hx1 >= o.x && hx0 <= o.x + o.w && !(st['p' + o.id])) {
        st['p' + o.id] = 1;
        if (o.kind === 'gup') { st.g = -1; st.vy *= .5; st.grounded = false; }
        else if (o.kind === 'gdown') { st.g = 1; st.vy *= .5; st.grounded = false; }
        else if (o.kind === 'fast') st.sm = SPEEDS.fast; else if (o.kind === 'slow') st.sm = SPEEDS.slow; else if (o.kind === 'normal') st.sm = 1;
        else { st.mode = o.kind; st.grounded = false; st.vy = Math.max(-6, Math.min(6, st.vy)); }
      }
    } else if (o.t === 'pad' && GROUND[mode] === 1 && st.lastPad !== o.id) {
      if (hx1 > o.x && hx0 < o.x + o.w && st.py < o.y + o.h + .1 && st.py + SZ > o.y && (s > 0 ? st.grounded || st.vy <= 0 : true)) { st.vy = PADV * s; st.grounded = false; st.lastPad = o.id; }
    } else if (o.t === 'orb' && press && st.lastOrb !== o.id && mode !== 'wave' && mode !== 'ship') {
      if (hx1 > o.x && hx0 < o.x + o.w && st.py < o.y + o.h && st.py + SZ > o.y) {
        st.lastOrb = o.id;
        if (mode === 'ball' || mode === 'spider') { st.g = -st.g; st.vy = 0; } else st.vy = ORBV * s;
        st.grounded = false; press = false;
      }
    }
  }
  const m = st.mode, sz = SIZE[m], g = st.g;
  // mode physics
  if (m === 'cube') {
    if (st.grounded && held) { st.vy = V0 * g; st.grounded = false; }
    st.vy -= G * g * dt;
  } else if (m === 'ufo') {
    if (press) { st.vy = 10.4 * g; st.grounded = false; }
    st.vy -= 44 * g * dt;
  } else if (m === 'ball') {
    if (press && st.grounded) { st.g = -g; st.grounded = false; st.vy = 0; }
    st.vy -= 66 * st.g * dt;
  } else if (m === 'spider') {
    if (press && st.grounded) {                               // snap to the opposite surface
      let dest = g > 0 ? (ceilOn ? CEIL - sz : st.py) : 0;
      for (const o of nb) if (o.t === 'b' && hx1 > o.x + .02 && hx0 < o.x + o.w - .02) { if (g > 0 && o.y > st.py + sz - .01) dest = Math.min(dest, o.y - sz); else if (g < 0 && o.y + o.h < st.py + .01) dest = Math.max(dest, o.y + o.h); }
      st.py = dest; st.g = -g; st.vy = 0; st.grounded = true;
    }
    st.vy -= 66 * st.g * dt;
  } else if (m === 'ship') {
    st.vy += (held ? 1 : -1) * g * 30 * dt; st.vy = Math.max(-7.4, Math.min(7.4, st.vy));
  } else if (m === 'wave') {
    st.vy = (held ? 1 : -1) * g * sp;
  }
  st.grounded = false;
  st.py += st.vy * dt;

  // block and spike collisions
  const gnd = GROUND[m] === 1, gg = st.g;
  const px0 = m === 'wave' ? st.px + .35 : st.px + .05, px1 = m === 'wave' ? st.px + .65 : st.px + (sz >= .9 ? .95 : .9);
  let landY = null;
  for (const o of nb) {
    if (o.t === 'b') {
      if (px1 > o.x + .02 && px0 < o.x + o.w - .02 && st.py < o.y + o.h - .02 && st.py + sz > o.y + .02) {
        if (m === 'wave') { st.dead = true; return 'dead'; }
        const top = o.y + o.h, prevTop = prevY + sz;
        if (st.vy <= 0 && prevY >= top - .12 && (gnd ? gg > 0 || m === 'ufo' : true)) { landY = Math.max(landY === null ? -1e9 : landY, top); if (gnd && gg > 0) st.grounded = true; if (m === 'ufo' && gg < 0) { } }
        else if (st.vy >= 0 && prevTop <= o.y + .12 && (gnd ? gg < 0 : true)) { const cy = o.y - sz; landY = landY === null ? cy : Math.min(landY, cy); if (gnd && gg < 0) st.grounded = true; }
        else { st.dead = true; return 'dead'; }
      }
    } else if (o.t === 's') {
      const sx0 = o.x + .5 - .17, sx1 = o.x + .5 + .17;
      const y0 = o.f ? o.y + o.h - .5 : o.y + .05, y1 = o.f ? o.y + o.h - .05 : o.y + .5;
      if (px1 > sx0 && px0 < sx1 && st.py < y1 && st.py + sz > y0) { st.dead = true; return 'dead'; }
    }
  }
  if (landY !== null) { st.py = landY; st.vy = 0; }
  // world floor and ceiling
  if (st.py <= 0) { st.py = 0; if (st.vy < 0) st.vy = 0; if (gnd && gg > 0) st.grounded = true; }
  if (ceilOn && st.py + sz >= CEIL) { st.py = CEIL - sz; if (st.vy > 0) st.vy = 0; if (gnd && gg < 0) st.grounded = true; }
  // rotation is cosmetic
  if (m === 'cube') { if (st.grounded) st.rot = Math.round(st.rot / (Math.PI / 2)) * (Math.PI / 2); else st.rot += 4.6 * dt * gg; }
  else if (m === 'ball') st.rot += sp * dt * 1.1 * gg;
  else if (m === 'ship') st.rot = Math.atan2(st.vy, sp) * .6;
  else if (m === 'wave') st.rot = Math.atan2(st.vy, sp);
  else st.rot = 0;
  if (st.px >= lvl.total) { st.won = true; return 'win'; }
  return null;
}

function fromObs(L, obs, total) { const buckets = new Map(); obs.forEach((o, i) => { o.id = i; for (let t = Math.floor(o.x); t <= Math.floor(o.x + o.w); t++) { let a = buckets.get(t); if (!a) buckets.set(t, a = []); a.push(o); } }); return { obs, buckets, sections:[{ mode:'cube', x0:-1, x1:total, closed:false }], total, beat:L.speed * 60 / L.bpm, L }; }
return { VERSION:"3.2", CEIL, LEVELS, build, fromObs, newState, clone, step, sectionAt, SIZE, GROUND };
});
