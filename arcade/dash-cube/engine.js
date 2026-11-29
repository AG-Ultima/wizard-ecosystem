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
   plan entries: [mode, beats]. Every mode change starts with a portal. 'flip' marks a gravity-flip stretch inside a closed section. */
const LEVELS = [
  { name:'Moonrise',   diff:'Easy',    bpm:128, speed:8.2, seed:11, hue:[262,40],  sky:['#140a30','#2a1458'], plan:[['cube',56]] },
  { name:'Gold Rush',  diff:'Easy',    bpm:132, speed:8.8, seed:29, hue:[42,262],  sky:['#1d0f2a','#4a2410'], plan:[['cube',16],['ship',16],['cube',16]] },
  { name:'Stardust',   diff:'Medium',  bpm:138, speed:9.2, seed:47, hue:[200,320], sky:['#061230','#1b2a6b'], plan:[['cube',16],['ship',16],['cube',8],['ball',16]] },
  { name:'Neon Drift', diff:'Medium',  bpm:144, speed:9.4, seed:63, hue:[165,300], sky:['#04161a','#0b4a4a'], plan:[['cube',8],['wave',16],['cube',8],['ship',16,'flip'],['cube',8]] },
  { name:'Obsidian',   diff:'Hard',    bpm:148, speed:9.6, seed:81, hue:[18,262],  sky:['#14090a','#3a1418'], plan:[['ball',16],['ufo',16],['cube',8],['spider',16],['cube',8]] },
  { name:'Voltage',    diff:'Hard',    bpm:152, speed:9.8, seed:97, hue:[55,200],  sky:['#10120a','#2d3a0e'], plan:[['cube',8,'fast'],['wave',16,'fast'],['spider',16],['ufo',16],['cube',8]] },
  { name:'Eclipse',    diff:'Harder',  bpm:156, speed:10,  seed:113, hue:[285,20], sky:['#10061a','#35104a'], plan:[['cube',8],['ship',16,'flip'],['ball',16],['wave',16],['spider',16],['ufo',8],['cube',8]] },
  { name:"Wizard's Gauntlet", diff:'Extreme', bpm:160, speed:10.4, seed:131, hue:[48,280], sky:['#0a0618','#2a1a52'], plan:[['cube',8,'fast'],['ship',16],['ball',16,'fast'],['wave',16,'flip'],['ufo',16],['spider',16],['cube',16,'fast']] }
];
LEVELS.forEach((L, i) => { L.id = i; });

/* ---------- geometry ---------- */
function build(L) {
  const r = rnd(L.seed), beat = L.speed * 60 / L.bpm;       // tiles per beat at base speed
  const obs = [], sections = [];
  const spike = (x, y = 0, f = 0) => obs.push({ t:'s', x, y, w:1, h:1, f });
  const block = (x, h, w = 1, y = 0) => obs.push({ t:'b', x, y, w, h });
  const pad = x => obs.push({ t:'pad', x, y:0, w:1, h:.3 });
  const orb = (x, y) => obs.push({ t:'orb', x:x - .5, y:y - .5, w:1, h:1 });
  const portal = (x, kind) => obs.push({ t:'p', kind, x, y:0, w:.6, h:CEIL });
  const hardness = L.id / (LEVELS.length - 1);

  /* cube patterns return the tiles they use. Ground gaps keep every jump fair. */
  const cubeP = [
    x => { spike(x); return 1; },
    x => { spike(x); spike(x + 1); return 2; },
    x => { spike(x); spike(x + 1); spike(x + 2); return 3; },
    x => { block(x, 1, 2); return 2; },
    x => { block(x, 1); spike(x + 4.6); return 5.6; },
    x => { block(x, 1, 2); block(x + 2, 2, 2); return 4; },
    x => { block(x, 1, 3); spike(x + 3.6); return 4.6; },
    x => { spike(x); block(x + 4, 1, 2); spike(x + 8.4); return 9.4; },
    x => { block(x, 1); block(x + 2, 2, 2); spike(x + 5); return 6; },
    x => { pad(x); spike(x + 3); spike(x + 4); spike(x + 5); return 7.5; },
    x => { pad(x); block(x + 4, 3, 3); return 8; },
    x => { orb(x + 3.4, 1.9); for (let i = 1; i <= 5; i++) spike(x + i); return 8; },
    x => { block(x, 1, 2); orb(x + 4.5, 2.2); spike(x + 3); spike(x + 4); spike(x + 5); spike(x + 6); return 8; }
  ];
  function genCube(x0, x1) {
    let x = x0 + beat * 3;
    const pool = Math.min(cubeP.length, 6 + Math.round(hardness * 8));
    while (x < x1 - beat * 4) {
      let k = Math.floor(r() * pool);
      if (L.id < 1 && k > 8) k = k % 9;
      const used = cubeP[k](x);
      x += Math.ceil((used + 4.4) / beat) * beat;
      x += (r() > .5 ? 2 : 3) * beat * (.5 - hardness * .12);
      x = Math.ceil(x / beat) * beat;
    }
  }
  /* tunnels: columns of blocks above and below a gap whose centre wanders within a slope limit */
  function tunnel(x0, x1, col, gap, slope, minC, maxC) {
    let c = 3.5, v = 0;
    const startX = x0 + beat * 3;
    for (let x = x0; x < x1; x += col) {
      let g = gap;
      if (x <= startX) continue;                                     // open entry: time to get into position
      if (x > startX + 4) {
        v += (r() - .5) * slope * .9; v = Math.max(-slope, Math.min(slope, v));
        const lead = x1 - x < beat * 2.5;
        if (lead) v = (3.5 - c) * .3; else if (c + v < minC || c + v > maxC) v = -v;
        c += v * col; c = Math.max(minC, Math.min(maxC, c));
      } else g = gap + 2.4 * (1 - (x - startX) / 4);
      const lo = c - g / 2, hi = c + g / 2;
      if (lo > .05) block(x, lo, col + .001, 0);
      if (CEIL - hi > .05) block(x, CEIL - hi, col + .001, hi);
    }
  }
  function waveTunnel(x0, x1, gap) {
    // path made of straight 45-degree climbs, drops and flats, one column every half tile
    let c = 3.5, dir = 0, left = 0; const col = .5, startX = x0 + beat * 3;
    for (let x = x0; x < x1; x += col) {
      let g = gap;
      if (x <= startX) continue;
      if (x <= startX + 4) g = gap + 2.4 * (1 - (x - startX) / 4);
      else {
        if (left <= 0) {
          const lead = x1 - x < beat * 3;
          const opts = lead ? [c > 3.6 ? -1 : c < 3.4 ? 1 : 0] : (c > 5.2 ? [-1, 0] : c < 1.8 ? [1, 0] : [-1, 0, 1]);
          dir = opts[Math.floor(r() * opts.length)]; left = 2 + Math.floor(r() * 4);
        }
        c += dir * col; left -= col;
        const mn = g / 2 + .05, mx = CEIL - g / 2 - .05; if (c > mx) { c = mx; left = 0; } if (c < mn) { c = mn; left = 0; }
      }
      const lo = c - g / 2, hi = c + g / 2;
      if (lo > .05) block(x, lo, col + .001, 0);
      if (CEIL - hi > .05) block(x, CEIL - hi, col + .001, hi);
    }
  }
  /* ball and spider: hazards on the floor and on the ceiling, spaced for a flip */
  function genSwitch(x0, x1, spider) {
    let x = x0 + beat * 3, side = 0;
    const gapT = spider ? 4.4 : 5.6;
    while (x < x1 - beat * 3) {
      const k = Math.floor(r() * 4), f = side;
      if (k === 0) { spike(x, f ? CEIL - 1 : 0, f); x += 1; }
      else if (k === 1) { spike(x, f ? CEIL - 1 : 0, f); spike(x + 1, f ? CEIL - 1 : 0, f); x += 2; }
      else if (k === 2) { block(x, 2, 3, f ? CEIL - 2 : 0); x += 3; }
      else { block(x, 1, 2, f ? CEIL - 1 : 0); spike(x + 2, f ? CEIL - 1 : 1, f); x += 3; if (f) {} }
      if (k === 3) { /* spike sits on the block end, so the flip must come before it */ }
      x += gapT + r() * (spider ? 2.5 : 3);
      side = r() > .5 ? 1 - side : side;
      x = Math.ceil(x / (beat / 2)) * (beat / 2);
    }
  }
  function genSection(mode, x0, x1, flip) {
    if (mode === 'cube') genCube(x0, x1);
    else if (mode === 'ship') tunnel(x0, x1, 1, 3.6 - hardness * .6, .42 + hardness * .12, 2, 5);
    else if (mode === 'ufo') tunnel(x0, x1, 1, 4.2 - hardness * .7, .34 + hardness * .2, 2.2, 4.8);
    else if (mode === 'wave') waveTunnel(x0, x1, 3.7 - hardness * .6);
    else if (mode === 'ball') genSwitch(x0, x1, false);
    else if (mode === 'spider') genSwitch(x0, x1, true);
    if (flip) {                                           // reverse gravity for the middle stretch
      const a = x0 + (x1 - x0) * .42, b = x0 + (x1 - x0) * .72;
      portal(a, 'gup'); portal(b, 'gdown');
    }
  }
  let x = 0;
  obs.push({ t:'start' });
  L.plan.forEach(([mode, beats, opt], i) => {
    const x0 = x, x1 = x + beats * beat;
    const closed = mode !== 'cube';
    sections.push({ mode, x0, x1, closed });
    if (i > 0 || mode !== 'cube') portal(x0 + 1, mode);
    if (opt === 'fast') portal(x0 + 2.2, 'fast'); else if (opt === 'slow') portal(x0 + 2.2, 'slow');
    else if (i > 0 && L.plan[i - 1][2] === 'fast') portal(x0 + 2.2, 'normal');
    genSection(mode, x0 + (i === 0 ? 0 : 2), x1, opt === 'flip');
    x = x1;
  });
  // lead-in before the first section
  const lead = beat * 6; obs.forEach(o => { if (o.t !== 'start') o.x += lead; }); sections.forEach(s => { s.x0 += lead; s.x1 += lead; });
  sections.unshift({ mode:'cube', x0:-1, x1:lead, closed:false });
  const total = x + lead + beat * 2;
  const solid = obs.filter(o => o.t !== 'start');
  // bucket by tile for fast lookups
  const buckets = new Map();
  solid.forEach(o => { for (let t = Math.floor(o.x); t <= Math.floor(o.x + o.w); t++) { let a = buckets.get(t); if (!a) buckets.set(t, a = []); a.push(o); } });
  solid.forEach((o, i) => { o.id = i; });
  return { obs:solid, buckets, sections, total, beat, L };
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

return { CEIL, LEVELS, build, newState, clone, step, sectionAt, SIZE, GROUND };
});
