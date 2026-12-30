/* Wizard Sheets - grid editor */
(function () {
'use strict';
var API = 'https://arnav0928.pythonanywhere.com';
var $ = function (id) { return document.getElementById(id); };
var EN = window.WizSheetEngine, XF = window.WizSheetFormats;
var titleEl = $('title'), statusEl = $('status');
var DEF_COL = 100, DEF_ROW = 24, HW = 52, CH = 26, MAXR = 100000, MAXC = 702;
var LS = { get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: function (k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }, del: function (k) { try { localStorage.removeItem(k); } catch (e) {} } };
function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
var toastT;
function toast(msg, err, ms) { var t = $('toast'); t.textContent = msg; t.className = 'toast' + (err ? ' err' : ''); t.hidden = false; clearTimeout(toastT); toastT = setTimeout(function () { t.hidden = true; }, ms || 4200); }
function setStatus(txt, cls) { statusEl.textContent = txt; statusEl.className = 'status' + (cls ? ' ' + cls : ''); }
function ask(title, bodyHtml, okLabel, focusSel) {
  return new Promise(function (resolve) {
    $('mtitle').textContent = title; $('mbody').innerHTML = bodyHtml; $('mok').textContent = okLabel || 'OK'; $('modal').hidden = false;
    var f = $('mbody').querySelector(focusSel || 'input'); if (f) setTimeout(function () { f.focus(); f.select && f.select(); }, 20);
    function done(v) { $('modal').hidden = true; $('mform').onsubmit = null; $('mcancel').onclick = null; resolve(v); }
    $('mform').onsubmit = function (e) { e.preventDefault(); var o = {}; Array.prototype.forEach.call($('mbody').querySelectorAll('input,select,textarea'), function (i) { o[i.name] = i.type === 'checkbox' ? i.checked : i.value; }); done(o); };
    $('mcancel').onclick = function () { done(null); };
  });
}
document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('modal').hidden) $('mcancel').click(); });

/* ---------- account / API ---------- */
var signedIn = false;
function api(path, opts) {
  opts = opts || {}; var init = { method: opts.method || 'GET', credentials: 'include', headers: {} };
  if (init.method !== 'GET') init.headers['X-Requested-With'] = 'wizard-studio';
  if (opts.json !== undefined) { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(opts.json); }
  return fetch(API + path, init).then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, status: r.status, data: d || {} }; }); }).catch(function () { return { ok: false, status: 0, data: { error: 'offline' } }; });
}
function checkAuth() { return fetch(API + '/api/check-auth', { credentials: 'include' }).then(function (r) { return r.json().catch(function () { return {}; }); }).then(function (d) { signedIn = !!(d && d.authenticated); }).catch(function () { signedIn = false; }); }
function banner(html) { var b = $('banner'); if (!html) { b.hidden = true; b.innerHTML = ''; return; } b.innerHTML = html; b.hidden = false; }

/* ---------- state ---------- */
var book = new EN.Book(), cur = { id: null, updated: null, base: null, dirty: false, saving: false };
var sel = { r1: 0, c1: 0, r2: 0, c2: 0 }, anchor = { r: 0, c: 0 }, act = { r: 0, c: 0 };
var Z = 1, showFormulas = false, copyRect = null, clipInternal = null, editing = null, selChart = null;
var hist = { undo: [], redo: [], bytes: 0 };
function SH() { return book.sheets[book.active || 0]; }
function si() { return book.active || 0; }
function normSel() { return { r1: Math.min(anchor.r, act.r), r2: Math.max(anchor.r, act.r), c1: Math.min(anchor.c, act.c), c2: Math.max(anchor.c, act.c) }; }

/* ---------- geometry ---------- */
var geo = { colX: [], rowCust: [], rowCum: [], dirty: true, maxRows: 300 };
var mergeMap = {}, mergeList = [];
function rebuildGeo() {
  var sh = SH(), x = 0, cx = new Array(MAXC + 1);
  for (var c = 0; c <= MAXC; c++) { cx[c] = x; var w = sh.cols[c]; x += w === undefined ? DEF_COL : w; }
  geo.colX = cx;
  var keys = Object.keys(sh.rows).map(Number).filter(function (r) { return sh.rows[r] !== DEF_ROW; }).sort(function (a, b) { return a - b; });
  geo.rowCust = keys; geo.rowCum = []; var cum = 0; keys.forEach(function (r) { cum += sh.rows[r] - DEF_ROW; geo.rowCum.push(cum); });
  var ub = book.usedBounds(si()); geo.maxRows = Math.min(MAXR, Math.max(geo.maxRows, ub.r + 60, 200));
  mergeMap = {}; mergeList = [];
  sh.merges.forEach(function (m) { var ps = m.split(':'), a = EN.parseAddr(ps[0]), b = EN.parseAddr(ps[1] || ps[0]); if (!a || !b) return; var o = { r1: a.r, c1: a.c, r2: b.r, c2: b.c }; mergeList.push(o); for (var r = o.r1; r <= o.r2; r++) for (var c = o.c1; c <= o.c2; c++) mergeMap[EN.key(r, c)] = o; });
  geo.dirty = false;
}
function colX(c) { return geo.colX[Math.min(c, MAXC)]; }
function colW(c) { var w = SH().cols[c]; return w === undefined ? DEF_COL : w; }
function rowH(r) { var h = SH().rows[r]; return h === undefined ? DEF_ROW : h; }
function lowerCount(arr, v) { var lo = 0, hi = arr.length; while (lo < hi) { var m = (lo + hi) >> 1; if (arr[m] < v) lo = m + 1; else hi = m; } return lo; }
function rowY(r) { var k = lowerCount(geo.rowCust, r); return r * DEF_ROW + (k ? geo.rowCum[k - 1] : 0); }
function colAt(x) { var cx = geo.colX, lo = 0, hi = MAXC; while (lo < hi) { var m = (lo + hi + 1) >> 1; if (cx[m] <= x) lo = m; else hi = m - 1; } return lo; }
function rowAt(y) { var lo = 0, hi = geo.maxRows; while (lo < hi) { var m = (lo + hi + 1) >> 1; if (rowY(m) <= y) lo = m; else hi = m - 1; } return lo; }
function frozen() { var f = SH().freeze || { r: 0, c: 0 }; return { r: f.r | 0, c: f.c | 0 }; }
function contentW() { return colX(MAXC) * Z; }
function contentH() { return rowY(geo.maxRows) * Z; }

/* ---------- canvas ---------- */
var scroller = $('scroller'), holder = $('holder'), cv = $('grid'), ctx = cv.getContext('2d'), overlay = $('overlay');
var DPR = Math.max(1, window.devicePixelRatio || 1), VW = 800, VH = 600, drawQ = 0;
function sizeCanvas() {
  VW = scroller.clientWidth; VH = scroller.clientHeight;
  cv.width = Math.round(VW * DPR); cv.height = Math.round(VH * DPR); cv.style.width = VW + 'px'; cv.style.height = VH + 'px';
  holder.style.width = HW + contentW() + 'px'; holder.style.height = CH + contentH() + 'px';
  cv.style.marginBottom = -VH + 'px';   // keep sticky canvas from adding height
  overlay.style.marginTop = '0';
}
function requestDraw() { if (drawQ) return; drawQ = requestAnimationFrame(function () { drawQ = 0; draw(); layoutOverlay(); }); }
function scrollPos() { return { x: scroller.scrollLeft, y: scroller.scrollTop }; }
function fz() { var f = frozen(); return { w: colX(f.c) * Z, h: rowY(f.r) * Z, r: f.r, c: f.c }; }
// screen x of a cell column given scroll
function scrX(c, sp, F) { return HW + colX(c) * Z - (c >= F.c ? sp.x : 0); }
function scrY(r, sp, F) { return CH + rowY(r) * Z - (r >= F.r ? sp.y : 0); }
function cellRectScreen(r, c) { var sp = scrollPos(), F = fz(), m = mergeMap[EN.key(r, c)], r1 = r, c1 = c, r2 = r, c2 = c; if (m) { r1 = m.r1; c1 = m.c1; r2 = m.r2; c2 = m.c2; } var x = scrX(c1, sp, F), y = scrY(r1, sp, F); return { x: x, y: y, w: (colX(c2 + 1) - colX(c1)) * Z, h: (rowY(r2 + 1) - rowY(r1)) * Z }; }

var FONT = 'Arial';
function fontFor(st) { return (st.i ? 'italic ' : '') + (st.b ? 'bold ' : '') + ((st.size || 11) * Z * 96 / 72 * 0.75 + 0.0) + 'px "' + (st.font || FONT) + '", Arial, sans-serif'; }
function textFits(w) { return w; }
function wrapLines(text, maxW, font) {
  ctx.font = font; var out = [];
  String(text).split('\n').forEach(function (para) { var words = para.split(' '), line = ''; words.forEach(function (w) { var t = line ? line + ' ' + w : w; if (ctx.measureText(t).width <= maxW || !line) line = t; else { out.push(line); line = w; } }); out.push(line); });
  return out;
}
function cellDisplay(r, c) { var cell = SH().cells[EN.key(r, c)]; if (!cell) return ''; if (showFormulas && cell.f !== undefined) return '=' + cell.f; return book.display(si(), r, c); }

function draw() {
  if (geo.dirty) rebuildGeo();
  var sp = scrollPos(), F = fz(), sh = SH(), W = VW, H = VH;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.clearRect(0, 0, W, H); ctx.fillStyle = '#100e1c'; ctx.fillRect(0, 0, W, H);
  var regions = [
    { x0: HW + F.w, y0: CH + F.h, x1: W, y1: H, cs: F.c, rs: F.r, sx: true, sy: true },
    { x0: HW, y0: CH + F.h, x1: HW + F.w, y1: H, cs: 0, rs: F.r, sx: false, sy: true, ce: F.c },
    { x0: HW + F.w, y0: CH, x1: W, y1: CH + F.h, cs: F.c, rs: 0, sx: true, sy: false, re: F.r },
    { x0: HW, y0: CH, x1: HW + F.w, y1: CH + F.h, cs: 0, rs: 0, sx: false, sy: false, ce: F.c, re: F.r }
  ];
  regions.forEach(function (R) {
    if (R.x1 <= R.x0 || R.y1 <= R.y0) return;
    ctx.save(); ctx.beginPath(); ctx.rect(R.x0, R.y0, R.x1 - R.x0, R.y1 - R.y0); ctx.clip();
    var ox = R.sx ? sp.x : 0, oy = R.sy ? sp.y : 0;
    var c0 = R.sx ? colAt((ox + (R.x0 - HW)) / Z) : 0, c1 = R.sx ? Math.min(MAXC - 1, colAt((ox + (R.x1 - HW)) / Z)) : Math.max(0, (R.ce || 0) - 1);
    var r0 = R.sy ? rowAt((oy + (R.y0 - CH)) / Z) : 0, r1 = R.sy ? Math.min(geo.maxRows - 1, rowAt((oy + (R.y1 - CH)) / Z)) : Math.max(0, (R.re || 0) - 1);
    if (R.sx) c0 = Math.max(c0, R.cs); if (R.sy) r0 = Math.max(r0, R.rs);
    // merges starting before the visible range
    mergeList.forEach(function (m) { if (m.c2 >= c0 && m.c1 < c0 && m.r1 <= r1 && m.r2 >= r0) c0 = Math.max(R.sx ? R.cs : 0, Math.min(c0, m.c1)); if (m.r2 >= r0 && m.r1 < r0 && m.c1 <= c1 && m.c2 >= c0) r0 = Math.max(R.sy ? R.rs : 0, Math.min(r0, m.r1)); });
    paintCells(r0, r1, c0, c1, ox, oy, R);
    ctx.restore();
  });
  // frozen separators
  if (F.w || F.h) { ctx.strokeStyle = 'rgba(201,168,76,.7)'; ctx.lineWidth = 2; ctx.beginPath(); if (F.w) { ctx.moveTo(HW + F.w, CH); ctx.lineTo(HW + F.w, H); } if (F.h) { ctx.moveTo(HW, CH + F.h); ctx.lineTo(W, CH + F.h); } ctx.stroke(); }
  drawSelection(sp, F);
  drawHeaders(sp, F);
}
function paintCells(r0, r1, c0, c1, ox, oy, R) {
  var sh = SH(), grid = sh.grid !== false, drawn = {}, X = function (c) { return HW + colX(c) * Z - ox; }, Y = function (r) { return CH + rowY(r) * Z - oy; };
  var spX = R.sx ? 0 : 0;
  // backgrounds
  for (var r = r0; r <= r1; r++) {
    var y = Y(r), h = rowH(r) * Z; if (h <= 0) continue;
    for (var c = c0; c <= c1; c++) {
      var w = colW(c) * Z; if (w <= 0) continue; var k = EN.key(r, c), m = mergeMap[k];
      if (m && (m.r1 !== r || m.c1 !== c) && !(r === r0 && c >= c0) ) { if (!(m.r1 < r0 || m.c1 < c0) || (m.r1 !== r || m.c1 !== c)) { if (!(r === Math.max(m.r1, r0) && c === Math.max(m.c1, c0))) continue; } }
      var cell = sh.cells[k], st = cell && cell.s ? book.styles[cell.s] || {} : {}, rx = X(c), ry = y, rw = w, rh = h;
      if (m) { var mk = 'm' + m.r1 + '_' + m.c1; if (drawn[mk]) continue; drawn[mk] = 1; rx = X(m.c1); ry = Y(m.r1); rw = (colX(m.c2 + 1) - colX(m.c1)) * Z; rh = (rowY(m.r2 + 1) - rowY(m.r1)) * Z; var tl = sh.cells[EN.key(m.r1, m.c1)]; st = tl && tl.s ? book.styles[tl.s] || {} : {}; cell = tl; }
      ctx.fillStyle = st.bg || '#ffffff'; ctx.fillRect(rx, ry, rw, rh);
    }
  }
  // grid lines
  if (grid) {
    ctx.strokeStyle = '#e3e1ea'; ctx.lineWidth = 1; ctx.beginPath();
    for (var gc = c0; gc <= c1 + 1; gc++) { var gx = Math.round(X(gc)) + 0.5; ctx.moveTo(gx, CH); ctx.lineTo(gx, VH); }
    for (var gr = r0; gr <= r1 + 1; gr++) { var gy = Math.round(Y(gr)) + 0.5; ctx.moveTo(HW, gy); ctx.lineTo(VW, gy); }
    ctx.stroke();
    // hide gridlines inside merges
    mergeList.forEach(function (m) { if (m.r2 < r0 || m.r1 > r1 || m.c2 < c0 || m.c1 > c1) return; var tl = sh.cells[EN.key(m.r1, m.c1)], st = tl && tl.s ? book.styles[tl.s] || {} : {}; ctx.fillStyle = st.bg || '#ffffff'; ctx.fillRect(X(m.c1) + 1, Y(m.r1) + 1, (colX(m.c2 + 1) - colX(m.c1)) * Z - 1, (rowY(m.r2 + 1) - rowY(m.r1)) * Z - 1); });
  }
  // text + borders
  drawn = {};
  for (var rr = r0; rr <= r1; rr++) {
    for (var cc = c0; cc <= c1; cc++) {
      var k2 = EN.key(rr, cc), m2 = mergeMap[k2], cell2 = sh.cells[k2], rr1 = rr, cc1 = cc;
      if (m2) { var mk2 = 'm' + m2.r1 + '_' + m2.c1; if (drawn[mk2]) continue; drawn[mk2] = 1; rr1 = m2.r1; cc1 = m2.c1; cell2 = sh.cells[EN.key(rr1, cc1)]; }
      if (!cell2) continue;
      var st2 = cell2.s ? book.styles[cell2.s] || {} : {}, bx = X(cc1), by = Y(rr1), bw = (colX((m2 ? m2.c2 : cc1) + 1) - colX(cc1)) * Z, bh = (rowY((m2 ? m2.r2 : rr1) + 1) - rowY(rr1)) * Z;
      if (bw <= 0 || bh <= 0) continue;
      if (st2.bd) { ctx.lineWidth = 1; [['t', bx, by, bx + bw, by], ['b', bx, by + bh, bx + bw, by + bh], ['l', bx, by, bx, by + bh], ['r', bx + bw, by, bx + bw, by + bh]].forEach(function (e) { if (st2.bd[e[0]]) { ctx.strokeStyle = st2.bd[e[0]]; ctx.beginPath(); var o = 0.5; if (e[0] === 't' || e[0] === 'b') { ctx.moveTo(e[1], Math.round(e[2]) + o); ctx.lineTo(e[3], Math.round(e[4]) + o); } else { ctx.moveTo(Math.round(e[1]) + o, e[2]); ctx.lineTo(Math.round(e[3]) + o, e[4]); } ctx.stroke(); } }); }
      var txt = cellDisplay(rr1, cc1); if (txt === '') continue;
      drawText(txt, cell2, st2, rr1, cc1, bx, by, bw, bh, m2);
    }
  }
}
function drawText(txt, cell, st, r, c, x, y, w, h, merged) {
  var v = book.evalCell(si(), r, c), isNum = typeof v === 'number', isErr = EN.isErr(v), font = fontFor(st);
  ctx.font = font; ctx.fillStyle = st.color || (isErr ? '#c0392b' : '#111111');
  var al = st.al || (isNum ? 'right' : (typeof v === 'boolean' || isErr) ? 'center' : 'left'), pad = 4 * Z, tw;
  ctx.save(); ctx.beginPath();
  var clipW = w, overflowCells = 0;
  if (!st.wrap && !isNum && !isErr && !merged && al === 'left') { var cc = c + 1; while (cc < MAXC && overflowCells < 14 && !SH().cells[EN.key(r, cc)] && !mergeMap[EN.key(r, cc)]) { clipW += colW(cc) * Z; overflowCells++; cc++; if (clipW > VW) break; } }
  ctx.rect(x + 1, y + 1, clipW - 1, h - 1); ctx.clip();
  var fs = (st.size || 11) * Z * 96 / 72 * 0.75 * 1.0, lineH = fs * 1.25;
  if (st.wrap && typeof v !== 'number') {
    var lines = wrapLines(txt, w - pad * 2, font), total = lines.length * lineH, ty = st.va === 'top' ? y + 3 * Z : st.va === 'middle' ? y + (h - total) / 2 : y + h - total - 3 * Z; if (ty < y + 2) ty = y + 2 * Z;
    lines.forEach(function (ln, i) { var tw2 = ctx.measureText(ln).width, tx = al === 'center' ? x + (w - tw2) / 2 : al === 'right' ? x + w - pad - tw2 : x + pad; ctx.textBaseline = 'top'; ctx.fillText(ln, tx, ty + i * lineH); decorate(st, tx, ty + i * lineH + fs * 0.5, tw2, fs); });
  } else {
    tw = ctx.measureText(txt).width;
    if (isNum && tw > w - pad * 2 && !/^General$/i.test(st.nf || 'General') ) { txt = new Array(Math.max(2, Math.floor((w - pad) / (fs * 0.6)))).join('#'); tw = ctx.measureText(txt).width; }
    else if (isNum && tw > w - pad * 2) { var sci = Number(v).toExponential(Math.max(0, Math.floor((w - pad * 2) / (fs * 0.6)) - 7)); if (ctx.measureText(sci).width <= w - pad * 2) { txt = sci.replace('e+', 'E+').replace('e-', 'E-'); tw = ctx.measureText(txt).width; } }
    var tx2 = al === 'center' ? x + (w - tw) / 2 : al === 'right' ? x + w - pad - tw : x + pad;
    var ty2 = st.va === 'top' ? y + 3 * Z + fs * 0.5 + 0 : st.va === 'middle' || !st.va ? y + h / 2 : y + h - 3 * Z - fs * 0.35;
    if (!st.va && h > DEF_ROW * Z * 1.2) ty2 = y + h - 4 * Z - fs * 0.4;
    ctx.textBaseline = 'middle'; ctx.fillText(txt, tx2, ty2); decorate(st, tx2, ty2, tw, fs);
  }
  ctx.restore();
}
function decorate(st, x, midY, tw, fs) {
  if (!st.u && !st.s) return; ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = Math.max(1, Z); ctx.beginPath();
  if (st.u) { ctx.moveTo(x, midY + fs * 0.55); ctx.lineTo(x + tw, midY + fs * 0.55); } if (st.s) { ctx.moveTo(x, midY); ctx.lineTo(x + tw, midY); } ctx.stroke();
}
function drawSelection(sp, F) {
  var s = normSel(); sel = s;
  function paintRect(r1, c1, r2, c2, fill, stroke, lw, dash) {
    var x1 = scrX(c1, sp, F), y1 = scrY(r1, sp, F), x2 = scrX(c2 + 1, sp, F), y2 = scrY(r2 + 1, sp, F);
    // clip to the grid area, respecting frozen panes loosely
    ctx.save(); ctx.beginPath();
    var cl = { x: HW + ((c1 >= F.c || c2 < F.c) && c1 >= F.c ? F.w : 0), y: CH + (r1 >= F.r ? F.h : 0) }; ctx.rect(HW, CH, VW - HW, VH - CH); ctx.clip();
    if (fill) { ctx.fillStyle = fill; ctx.fillRect(x1, y1, x2 - x1, y2 - y1); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.setLineDash(dash || []); ctx.strokeRect(x1 + 0.5, y1 + 0.5, x2 - x1 - 1, y2 - y1 - 1); }
    ctx.restore();
  }
  // expand to include merges
  var r1 = s.r1, c1 = s.c1, r2 = s.r2, c2 = s.c2, changed = true;
  while (changed) { changed = false; mergeList.forEach(function (m) { if (m.r2 >= r1 && m.r1 <= r2 && m.c2 >= c1 && m.c1 <= c2) { if (m.r1 < r1) { r1 = m.r1; changed = true; } if (m.r2 > r2) { r2 = m.r2; changed = true; } if (m.c1 < c1) { c1 = m.c1; changed = true; } if (m.c2 > c2) { c2 = m.c2; changed = true; } } }); }
  if (copyRect && copyRect.si === si()) paintRect(copyRect.r1, copyRect.c1, copyRect.r2, copyRect.c2, null, '#e8c97a', 2, [5, 4]);
  var multi = r1 !== r2 || c1 !== c2 || (mergeMap[EN.key(act.r, act.c)] && (mergeMap[EN.key(act.r, act.c)].r2 > mergeMap[EN.key(act.r, act.c)].r1 || mergeMap[EN.key(act.r, act.c)].c2 > mergeMap[EN.key(act.r, act.c)].c1));
  if (multi) paintRect(r1, c1, r2, c2, 'rgba(201,168,76,.14)', null, 0);
  paintRect(r1, c1, r2, c2, null, '#c9a84c', 2);
  var ar = cellRectScreen(act.r, act.c);
  if (multi) { ctx.save(); ctx.beginPath(); ctx.rect(HW, CH, VW - HW, VH - CH); ctx.clip(); ctx.fillStyle = '#ffffff'; ctx.globalAlpha = 0.0; ctx.restore(); }
  // fill handle
  var hx = scrX(c2 + 1, sp, F), hy = scrY(r2 + 1, sp, F);
  if (hx > HW && hy > CH && hx < VW + 4 && hy < VH + 4 && !editing) { ctx.fillStyle = '#c9a84c'; ctx.fillRect(hx - 4, hy - 4, 7, 7); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.strokeRect(hx - 3.5, hy - 3.5, 7, 7); }
  fillHandlePos = { x: hx, y: hy };
}
var fillHandlePos = { x: -99, y: -99 };
function drawHeaders(sp, F) {
  var s = sel; ctx.fillStyle = '#171428'; ctx.fillRect(0, 0, VW, CH); ctx.fillRect(0, 0, HW, VH);
  ctx.font = '600 ' + 12 * 1 + 'px "DM Sans", Arial, sans-serif'; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
  var regions = [[F.c, 0, true], [0, F.c, false]];
  // column headers
  ctx.save(); ctx.beginPath(); ctx.rect(HW, 0, VW - HW, CH); ctx.clip();
  var c0 = colAt(sp.x / Z), c1 = Math.min(MAXC - 1, colAt((sp.x + VW) / Z));
  function colHdr(c) { var x = scrX(c, sp, F), w = colW(c) * Z; if (w <= 0) return; var on = c >= s.c1 && c <= s.c2; if (on) { ctx.fillStyle = 'rgba(201,168,76,.22)'; ctx.fillRect(x, 0, w, CH); } ctx.fillStyle = on ? '#e8c97a' : 'rgba(212,208,232,.7)'; ctx.fillText(EN.colName(c), x + w / 2, CH / 2 + 1); ctx.strokeStyle = 'rgba(255,255,255,.09)'; ctx.beginPath(); ctx.moveTo(Math.round(x + w) + 0.5, 0); ctx.lineTo(Math.round(x + w) + 0.5, CH); ctx.stroke(); }
  for (var c = c0; c <= c1; c++) { if (c >= F.c) { if (scrX(c + 1, sp, F) > HW + F.w) colHdr(c); } }
  ctx.restore(); ctx.save(); ctx.beginPath(); ctx.rect(HW, 0, F.w, CH); ctx.clip(); for (var fc = 0; fc < F.c; fc++) colHdr(fc); ctx.restore();
  // row headers
  function rowHdr(r) { var y = scrY(r, sp, F), h = rowH(r) * Z; if (h <= 0) return; var on = r >= s.r1 && r <= s.r2; if (on) { ctx.fillStyle = 'rgba(201,168,76,.22)'; ctx.fillRect(0, y, HW, h); } ctx.fillStyle = on ? '#e8c97a' : 'rgba(212,208,232,.7)'; ctx.fillText(String(r + 1), HW / 2, y + h / 2 + 1); ctx.strokeStyle = 'rgba(255,255,255,.09)'; ctx.beginPath(); ctx.moveTo(0, Math.round(y + h) + 0.5); ctx.lineTo(HW, Math.round(y + h) + 0.5); ctx.stroke(); }
  ctx.save(); ctx.beginPath(); ctx.rect(0, CH + F.h, HW, VH - CH - F.h); ctx.clip(); var r0 = rowAt(sp.y / Z), r1 = Math.min(geo.maxRows - 1, rowAt((sp.y + VH) / Z)); for (var r = Math.max(r0, F.r); r <= r1; r++) rowHdr(r); ctx.restore();
  ctx.save(); ctx.beginPath(); ctx.rect(0, CH, HW, F.h); ctx.clip(); for (var fr = 0; fr < F.r; fr++) rowHdr(fr); ctx.restore();
  ctx.fillStyle = '#171428'; ctx.fillRect(0, 0, HW, CH); ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.beginPath(); ctx.moveTo(0, CH + 0.5); ctx.lineTo(VW, CH + 0.5); ctx.moveTo(HW + 0.5, 0); ctx.lineTo(HW + 0.5, VH); ctx.stroke();
  ctx.fillStyle = 'rgba(201,168,76,.5)'; ctx.beginPath(); ctx.moveTo(HW - 6, CH - 6); ctx.lineTo(HW - 6, CH - 16); ctx.lineTo(HW - 16, CH - 6); ctx.closePath(); ctx.fill();
  ctx.textAlign = 'start';
}

/* ---------- overlay: editor, charts ---------- */
var edEl = document.createElement('textarea'); edEl.id = 'ed'; edEl.hidden = true; edEl.setAttribute('aria-label', 'Cell editor'); edEl.spellcheck = false; overlay.appendChild(edEl);
function layoutOverlay() {
  overlay.style.width = '0'; overlay.style.height = '0';
  if (editing) { var R = cellRectScreen(editing.r, editing.c); edEl.style.left = R.x + 'px'; edEl.style.top = R.y + 'px'; edEl.style.minWidth = Math.max(R.w, 40) + 'px'; edEl.style.height = Math.max(R.h, 22) + 'px'; edEl.style.fontSize = 11 * Z + 'px'; autosizeEd(); }
  layoutCharts();
}
function autosizeEd() { edEl.style.width = '0px'; var w = Math.min(Math.max(edEl.scrollWidth + 8, parseFloat(edEl.style.minWidth) || 40), VW - parseFloat(edEl.style.left) - 4); edEl.style.width = w + 'px'; edEl.style.height = Math.max(parseFloat(edEl.style.height) || 22, Math.min(edEl.scrollHeight, 200)) + 'px'; }
function beginEdit(r, c, init, keepText) {
  var m = mergeMap[EN.key(r, c)]; if (m) { r = m.r1; c = m.c1; }
  scrollIntoView(r, c);
  editing = { r: r, c: c, orig: book.raw(si(), r, c) }; edEl.hidden = false;
  var st = book.styleOf(book.cell(si(), r, c)); edEl.style.fontFamily = (st.font || 'Arial') + ', sans-serif'; edEl.style.fontWeight = st.b ? 'bold' : 'normal'; edEl.style.fontStyle = st.i ? 'italic' : 'normal';
  edEl.value = init !== undefined ? init : editing.orig; $('fx').value = edEl.value; layoutOverlay(); edEl.focus();
  if (init === undefined && !keepText) edEl.setSelectionRange(edEl.value.length, edEl.value.length);
  requestDraw();
}
function commitEdit(dr, dc) {
  if (!editing) return; var e = editing, val = edEl.value; editing = null; edEl.hidden = true;
  if (val !== e.orig) setCellText(e.r, e.c, val);
  scroller.focus({ preventScroll: true });
  if (dr || dc) move(dr, dc, false); else { syncUI(); requestDraw(); }
}
function cancelEdit() { if (!editing) return; editing = null; edEl.hidden = true; scroller.focus({ preventScroll: true }); syncUI(); requestDraw(); }
function setCellText(r, c, val) {
  snap(); if (/^=/.test(val)) { var bad = formulaError(val.slice(1)); if (bad) { toast('That formula has a problem: ' + bad, true, 5000); } }
  book.setRaw(si(), r, c, val); changed();
}
function formulaError(f) { try { EN.parse(f); return ''; } catch (e) { return (e && e.message) || 'check the syntax'; } }
edEl.addEventListener('input', function () { $('fx').value = edEl.value; autosizeEd(); });
edEl.addEventListener('keydown', function (e) {
  if (e.key === 'Enter' && !e.altKey) { e.preventDefault(); e.stopPropagation(); commitEdit(e.shiftKey ? -1 : 1, 0); }
  else if (e.key === 'Enter' && e.altKey) { var p = edEl.selectionStart; edEl.value = edEl.value.slice(0, p) + '\n' + edEl.value.slice(edEl.selectionEnd); edEl.setSelectionRange(p + 1, p + 1); e.preventDefault(); autosizeEd(); }
  else if (e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); commitEdit(0, e.shiftKey ? -1 : 1); }
  else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancelEdit(); }
  else if (e.key === 'F4' && /^=/.test(edEl.value)) { e.preventDefault(); toggleAbs(); }
  e.stopPropagation();
});
function toggleAbs() { var v = edEl.value, p = edEl.selectionStart, m, re = /\$?[A-Za-z]{1,3}\$?\d+/g; while ((m = re.exec(v))) { if (p >= m.index && p <= m.index + m[0].length) { var t = m[0], mm = /^(\$?)([A-Za-z]+)(\$?)(\d+)$/.exec(t), ca = !!mm[1], ra = !!mm[3], n; if (!ca && !ra) { ca = ra = true; } else if (ca && ra) { ca = false; } else if (!ca && ra) { ca = true; ra = false; } else { ca = false; ra = false; } n = (ca ? '$' : '') + mm[2] + (ra ? '$' : '') + mm[4]; edEl.value = v.slice(0, m.index) + n + v.slice(m.index + t.length); edEl.setSelectionRange(m.index + n.length, m.index + n.length); $('fx').value = edEl.value; return; } } }
$('fx').addEventListener('focus', function () { if (!editing) { editing = { r: act.r, c: act.c, orig: book.raw(si(), act.r, act.c), fromBar: true }; edEl.hidden = true; } });
$('fx').addEventListener('input', function () { if (editing && editing.fromBar) edEl.value = $('fx').value; });
$('fx').addEventListener('keydown', function (e) {
  if (e.key === 'Enter') { e.preventDefault(); if (editing) { edEl.value = $('fx').value; commitEdit(1, 0); } }
  else if (e.key === 'Escape') { e.preventDefault(); editing = null; $('fx').value = book.raw(si(), act.r, act.c); scroller.focus(); }
});
$('fx').addEventListener('blur', function () { if (editing && editing.fromBar) { var v = $('fx').value, e = editing; editing = null; if (v !== e.orig) { setCellText(e.r, e.c, v); } syncUI(); requestDraw(); } });

/* ---------- history / change ---------- */
function snapshot() { var o = book.toJSON(); o.active = si(); return JSON.stringify(o); }
function snap() { var s = snapshot(); if (hist.undo.length && hist.undo[hist.undo.length - 1] === s) return; hist.undo.push(s); hist.bytes += s.length; hist.redo = []; while (hist.undo.length > 80 || hist.bytes > 40e6) { hist.bytes -= hist.undo.shift().length; } updUndo(); }
function restore(s) { var o = JSON.parse(s), a = Math.min(o.active || 0, o.sheets.length - 1); book = new EN.Book(o); book.active = a; geo.dirty = true; clearSelCharts(); sizeCanvas(); markDirty(); syncUI(); renderTabs(); requestDraw(); }
function undo() { if (editing) return; if (!hist.undo.length) return; hist.redo.push(snapshot()); restore(hist.undo.pop()); updUndo(); }
function redo() { if (editing) return; if (!hist.redo.length) return; hist.undo.push(snapshot()); restore(hist.redo.pop()); updUndo(); }
function updUndo() { $('undo-btn').disabled = !hist.undo.length; $('redo-btn').disabled = !hist.redo.length; }
function changed() { book.invalidate(); geo.dirty = true; markDirty(); syncUI(); requestDraw(); updateCharts(); }
function clearSelCharts() { selChart = null; }

/* ---------- selection / navigation ---------- */
function clampRC(r, c) { return { r: Math.max(0, Math.min(MAXR - 1, r)), c: Math.max(0, Math.min(MAXC - 1, c)) }; }
function setSel(r1, c1, r2, c2) { anchor = { r: r1, c: c1 }; act = { r: r2, c: c2 }; syncUI(); requestDraw(); }
function select(r, c, ext) { var p = clampRC(r, c); if (ext) act = p; else { anchor = p; act = { r: p.r, c: p.c }; } if (act.r >= geo.maxRows - 5) { geo.maxRows = Math.min(MAXR, act.r + 60); sizeCanvas(); } scrollIntoView(act.r, act.c); syncUI(); requestDraw(); }
function scrollIntoView(r, c) {
  var F = fz(), x = colX(c) * Z, w = colW(c) * Z, y = rowY(r) * Z, h = rowH(r) * Z, sx = scroller.scrollLeft, sy = scroller.scrollTop;
  if (c >= F.c) { if (x - sx < F.w) scroller.scrollLeft = Math.max(0, x - F.w); else if (x + w - sx > VW - HW) scroller.scrollLeft = x + w - (VW - HW) + 2; }
  if (r >= F.r) { if (y - sy < F.h) scroller.scrollTop = Math.max(0, y - F.h); else if (y + h - sy > VH - CH) scroller.scrollTop = y + h - (VH - CH) + 2; }
}
function dataEdge(r, c, dr, dc) {
  var sh = SH(), has = function (rr, cc) { var x = sh.cells[EN.key(rr, cc)]; return x && (x.v !== undefined && x.v !== null && x.v !== '' || x.f !== undefined); };
  var nr = r + dr, nc = c + dc; if (nr < 0 || nc < 0 || nr >= MAXR || nc >= MAXC) return { r: r, c: c };
  var ub = book.usedBounds(si());
  if (has(r, c) && has(nr, nc)) { while (nr + dr >= 0 && nc + dc >= 0 && nr + dr < MAXR && nc + dc < MAXC && has(nr + dr, nc + dc)) { nr += dr; nc += dc; } return { r: nr, c: nc }; }
  while (nr >= 0 && nc >= 0 && nr < MAXR && nc < MAXC && !has(nr, nc)) { if ((dr > 0 && nr > ub.r) || (dc > 0 && nc > ub.c)) return { r: dr > 0 ? Math.min(ub.r, MAXR - 1) : nr, c: dc > 0 ? Math.min(ub.c, MAXC - 1) : nc }; nr += dr; nc += dc; }
  return { r: Math.max(0, Math.min(MAXR - 1, nr)), c: Math.max(0, Math.min(MAXC - 1, nc)) };
}
function move(dr, dc, ext, jump) {
  var m = mergeMap[EN.key(act.r, act.c)], r = act.r, c = act.c;
  if (m && !ext) { if (dr > 0) r = m.r2; if (dc > 0) c = m.c2; if (dr < 0) r = m.r1; if (dc < 0) c = m.c1; }
  var p = jump ? dataEdge(r, c, dr, dc) : { r: r + dr, c: c + dc };
  var n = clampRC(p.r, p.c), mm = mergeMap[EN.key(n.r, n.c)]; if (mm && !ext) { n.r = mm.r1; n.c = mm.c1; }
  select(n.r, n.c, ext);
}
function hitTest(px, py) {
  var sp = scrollPos(), F = fz(), x = px - HW, y = py - CH, lx = x < F.w && F.c > 0 ? x : x + sp.x, ly = y < F.h && F.r > 0 ? y : y + sp.y;
  return { c: colAt(lx / Z), r: rowAt(ly / Z), hx: px < HW, hy: py < CH };
}
function nearEdge(px, py) {
  var sp = scrollPos(), F = fz();
  if (py < CH && px > HW) { var lx = (px - HW < F.w ? px - HW : px - HW + sp.x) / Z, c = colAt(lx), e1 = colX(c + 1), e0 = colX(c); if (Math.abs(e1 - lx) * Z < 5) return { kind: 'col', i: c }; if (c > 0 && Math.abs(lx - e0) * Z < 5) return { kind: 'col', i: c - 1 }; }
  if (px < HW && py > CH) { var ly = (py - CH < F.h ? py - CH : py - CH + sp.y) / Z, r = rowAt(ly), f1 = rowY(r + 1), f0 = rowY(r); if (Math.abs(f1 - ly) * Z < 5) return { kind: 'row', i: r }; if (r > 0 && Math.abs(ly - f0) * Z < 5) return { kind: 'row', i: r - 1 }; }
  return null;
}
var drag = null;
function relPos(e) { var b = scroller.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; }
scroller.addEventListener('mousedown', function (e) {
  if (e.button !== 0 && e.button !== 2) return; if (e.target.closest('.chartbox') || e.target === edEl) return;
  var p = relPos(e); if (p.x >= VW || p.y >= VH) return;
  if (editing && editing.fromBar) { $('fx').blur(); }
  if (editing && !editing.fromBar) {
    var tx = edEl.value, pm = /^=/.test(tx) && /[=+\-*\/^(,;:<>&%]\s*$/.test(tx.slice(0, edEl.selectionStart)), h0 = hitTest(p.x, p.y);
    if (pm && !h0.hx && !h0.hy) { e.preventDefault(); var a = EN.addr(h0.r, h0.c), s0 = edEl.selectionStart; edEl.value = tx.slice(0, s0) + a + tx.slice(edEl.selectionEnd); edEl.setSelectionRange(s0 + a.length, s0 + a.length); $('fx').value = edEl.value; edEl.focus(); return; }
    commitEdit(0, 0);
  }
  e.preventDefault(); scroller.focus({ preventScroll: true }); hideCtx();
  if (Math.abs(p.x - fillHandlePos.x) < 6 && Math.abs(p.y - fillHandlePos.y) < 6 && e.button === 0) { drag = { kind: 'fill', s: normSel() }; return; }
  var ed = e.button === 0 && nearEdge(p.x, p.y);
  if (ed) { if (e.detail >= 2) { autofit(ed.kind, ed.i); return; } drag = { kind: ed.kind === 'col' ? 'rcol' : 'rrow', i: ed.i, start: ed.kind === 'col' ? e.clientX : e.clientY, w0: ed.kind === 'col' ? colW(ed.i) : rowH(ed.i), snapped: false }; return; }
  var h = hitTest(p.x, p.y);
  if (p.x < HW && p.y < CH) { setSel(0, 0, geo.maxRows - 1, MAXC - 1); anchor = { r: 0, c: 0 }; act = { r: Math.max(0, book.usedBounds(si()).r), c: Math.max(0, book.usedBounds(si()).c) }; syncUI(); requestDraw(); return; }
  if (e.button === 2 && inSel(h.r, h.c, h)) return;
  if (h.hy) { var ccc = h.c; if (e.shiftKey) { anchor = { r: 0, c: anchor.c }; act = { r: geo.maxRows - 1, c: ccc }; } else { anchor = { r: 0, c: ccc }; act = { r: geo.maxRows - 1, c: ccc }; } drag = { kind: 'cols' }; syncUI(); requestDraw(); return; }
  if (h.hx) { var rrr = h.r; if (e.shiftKey) { anchor = { r: anchor.r, c: 0 }; act = { r: rrr, c: MAXC - 1 }; } else { anchor = { r: rrr, c: 0 }; act = { r: rrr, c: MAXC - 1 }; } drag = { kind: 'rows' }; syncUI(); requestDraw(); return; }
  var m = mergeMap[EN.key(h.r, h.c)], rr = m ? m.r1 : h.r, cc = m ? m.c1 : h.c;
  selChart = null; markCharts();
  if (e.shiftKey) { act = { r: h.r, c: h.c }; } else { anchor = { r: rr, c: cc }; act = { r: rr, c: cc }; }
  drag = { kind: 'cells' }; syncUI(); requestDraw();
});
function inSel(r, c, h) { var s = normSel(); if (h.hy) return s.r1 === 0 && s.r2 >= geo.maxRows - 1 && c >= s.c1 && c <= s.c2; if (h.hx) return s.c1 === 0 && s.c2 >= MAXC - 1 && r >= s.r1 && r <= s.r2; return r >= s.r1 && r <= s.r2 && c >= s.c1 && c <= s.c2; }
window.addEventListener('mousemove', function (e) {
  var p = relPos(e);
  if (!drag) { var inside = p.x >= 0 && p.y >= 0 && p.x < VW && p.y < VH && e.target.closest && e.target.closest('#scroller'); if (inside && !e.target.closest('.chartbox')) { var ed = nearEdge(p.x, p.y); scroller.style.cursor = ed ? (ed.kind === 'col' ? 'col-resize' : 'row-resize') : (Math.abs(p.x - fillHandlePos.x) < 6 && Math.abs(p.y - fillHandlePos.y) < 6 ? 'crosshair' : 'cell'); } return; }
  if (drag.kind === 'cells' || drag.kind === 'cols' || drag.kind === 'rows' || drag.kind === 'fill') {
    var px = Math.max(HW + 1, Math.min(VW - 1, p.x)), py = Math.max(CH + 1, Math.min(VH - 1, p.y)), h = hitTest(px, py);
    if (drag.kind === 'cols') act = { r: geo.maxRows - 1, c: h.c }; else if (drag.kind === 'rows') act = { r: h.r, c: MAXC - 1 }; else if (drag.kind === 'cells') act = { r: h.r, c: h.c };
    else { drag.to = { r: h.r, c: h.c }; var s = drag.s; var dv = h.r > s.r2 ? h.r - s.r2 : h.r < s.r1 ? h.r - s.r1 : 0, dh = h.c > s.c2 ? h.c - s.c2 : h.c < s.c1 ? h.c - s.c1 : 0; drag.dir = Math.abs(dv) >= Math.abs(dh) ? 'v' : 'h'; drag.n = drag.dir === 'v' ? dv : dh; }
    if (p.x > VW - 24) scroller.scrollLeft += 24; if (p.x < HW + 24) scroller.scrollLeft -= 24; if (p.y > VH - 24) scroller.scrollTop += 24; if (p.y < CH + 24) scroller.scrollTop -= 24;
    if (drag.kind !== 'fill' && act.r >= geo.maxRows - 5) { geo.maxRows = Math.min(MAXR, act.r + 60); sizeCanvas(); }
    syncUI(true); requestDraw();
  } else if (drag.kind === 'rcol') { var nw = Math.max(0, Math.round(drag.w0 + (e.clientX - drag.start) / Z)); if (!drag.snapped) { snap(); drag.snapped = true; } SH().cols[drag.i] = nw; applySelCols(drag.i, nw); geo.dirty = true; rebuildGeo(); sizeCanvas(); requestDraw(); }
  else if (drag.kind === 'rrow') { var nh = Math.max(0, Math.round(drag.w0 + (e.clientY - drag.start) / Z)); if (!drag.snapped) { snap(); drag.snapped = true; } SH().rows[drag.i] = nh; geo.dirty = true; rebuildGeo(); sizeCanvas(); requestDraw(); }
});
function applySelCols(i, w) { var s = normSel(); if (s.r1 === 0 && s.r2 >= geo.maxRows - 1 && i >= s.c1 && i <= s.c2) for (var c = s.c1; c <= s.c2; c++) SH().cols[c] = w; }
window.addEventListener('mouseup', function () {
  if (!drag) return; var d = drag; drag = null;
  if (d.kind === 'fill' && d.n) doFill(d.s, d.dir, d.n);
  else if (d.kind === 'rcol' || d.kind === 'rrow') { if (d.snapped) { markDirty(); } }
  syncUI(); requestDraw();
});
scroller.addEventListener('dblclick', function (e) { if (e.target.closest('.chartbox') || e.target === edEl) return; var p = relPos(e); if (p.x < HW || p.y < CH || nearEdge(p.x, p.y)) return; var h = hitTest(p.x, p.y); beginEdit(h.r, h.c); });
scroller.addEventListener('scroll', function () { requestDraw(); }, { passive: true });
scroller.addEventListener('contextmenu', function (e) { e.preventDefault(); var p = relPos(e), h = hitTest(p.x, p.y); if (!inSel(h.r, h.c, h)) { if (h.hy) { anchor = { r: 0, c: h.c }; act = { r: geo.maxRows - 1, c: h.c }; } else if (h.hx) { anchor = { r: h.r, c: 0 }; act = { r: h.r, c: MAXC - 1 }; } else { anchor = { r: h.r, c: h.c }; act = { r: h.r, c: h.c }; } syncUI(); requestDraw(); } showCtx(e.clientX, e.clientY, h); });
// wheel zoom
scroller.addEventListener('wheel', function (e) { if (e.ctrlKey) { e.preventDefault(); setZoom(Z + (e.deltaY < 0 ? 0.1 : -0.1)); } }, { passive: false });
function setZoom(z) { Z = Math.max(0.5, Math.min(2, Math.round(z * 100) / 100)); var sel2 = $('v-zoom'); var has = Array.prototype.some.call(sel2.options, function (o) { return +o.value === Z; }); if (!has) { var o = document.createElement('option'); o.value = Z; o.textContent = Math.round(Z * 100) + '%'; sel2.appendChild(o); } sel2.value = Z; sizeCanvas(); requestDraw(); }

/* ---------- keyboard ---------- */
scroller.tabIndex = 0;
scroller.addEventListener('keydown', function (e) {
  if (editing) return; var mod = e.ctrlKey || e.metaKey, k = e.key;
  if (mod) {
    var kl = k.toLowerCase();
    if (kl === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; } if (kl === 'y') { e.preventDefault(); redo(); return; }
    if (kl === 'b') { e.preventDefault(); toggleFmt('b'); return; } if (kl === 'i') { e.preventDefault(); toggleFmt('i'); return; } if (kl === 'u') { e.preventDefault(); toggleFmt('u'); return; }
    if (kl === 'a') { e.preventDefault(); var ub = book.usedBounds(si()); setSel(0, 0, Math.max(0, ub.r), Math.max(0, ub.c)); return; }
    if (kl === 'f' || kl === 'h') { e.preventDefault(); openFind(); return; }
    if (kl === 'd') { e.preventDefault(); fillDownRight('v'); return; } if (kl === 'r') { e.preventDefault(); fillDownRight('h'); return; }
    if (k === ';') { e.preventDefault(); snap(); book.setRaw(si(), act.r, act.c, new Date().toLocaleDateString('en-US')); changed(); return; }
    if (k === 'ArrowUp') { e.preventDefault(); move(-1, 0, e.shiftKey, true); return; } if (k === 'ArrowDown') { e.preventDefault(); move(1, 0, e.shiftKey, true); return; } if (k === 'ArrowLeft') { e.preventDefault(); move(0, -1, e.shiftKey, true); return; } if (k === 'ArrowRight') { e.preventDefault(); move(0, 1, e.shiftKey, true); return; }
    if (k === 'Home') { e.preventDefault(); select(0, 0, e.shiftKey); return; }
    if (k === 'End') { e.preventDefault(); var u = book.usedBounds(si()); select(Math.max(0, u.r), Math.max(0, u.c), e.shiftKey); return; }
    return;
  }
  var pg = Math.max(1, Math.floor((VH - CH) / (DEF_ROW * Z)) - 1);
  switch (k) {
    case 'ArrowUp': e.preventDefault(); move(-1, 0, e.shiftKey); break; case 'ArrowDown': e.preventDefault(); move(1, 0, e.shiftKey); break;
    case 'ArrowLeft': e.preventDefault(); move(0, -1, e.shiftKey); break; case 'ArrowRight': e.preventDefault(); move(0, 1, e.shiftKey); break;
    case 'PageDown': e.preventDefault(); move(pg, 0, e.shiftKey); break; case 'PageUp': e.preventDefault(); move(-pg, 0, e.shiftKey); break;
    case 'Home': e.preventDefault(); select(act.r, 0, e.shiftKey); break; case 'End': e.preventDefault(); select(act.r, Math.max(0, book.usedBounds(si()).c), e.shiftKey); break;
    case 'Tab': e.preventDefault(); stepInSel(e.shiftKey ? -1 : 1, true); break; case 'Enter': e.preventDefault(); stepInSel(e.shiftKey ? -1 : 1, false); break;
    case 'F2': e.preventDefault(); beginEdit(act.r, act.c); break;
    case 'Delete': case 'Backspace': e.preventDefault(); clearSel('contents'); break;
    case 'Escape': copyRect = null; requestDraw(); break;
    case '=': if (e.altKey) { e.preventDefault(); autoSum(); } else startTyping(e); break;
    default: startTyping(e);
  }
});
function startTyping(e) { if (e.altKey || e.ctrlKey || e.metaKey || e.key.length !== 1) return; e.preventDefault(); beginEdit(act.r, act.c, e.key); }
function stepInSel(d, horiz) {
  var s = normSel(), multi = s.r1 !== s.r2 || s.c1 !== s.c2; if (!multi) { horiz ? move(0, d, false) : move(d, 0, false); return; }
  var r = act.r, c = act.c; if (horiz) { c += d; if (c > s.c2) { c = s.c1; r++; } if (c < s.c1) { c = s.c2; r--; } if (r > s.r2) r = s.r1; if (r < s.r1) r = s.r2; } else { r += d; if (r > s.r2) { r = s.r1; c++; } if (r < s.r1) { r = s.r2; c--; } if (c > s.c2) c = s.c1; if (c < s.c1) c = s.c2; }
  act = { r: r, c: c }; scrollIntoView(r, c); syncUI(); requestDraw();
}

/* ---------- cell operations ---------- */
function rangeEach(s, fn) { for (var r = s.r1; r <= s.r2; r++) for (var c = s.c1; c <= s.c2; c++) fn(r, c); }
function selBounds() { var s = normSel(), ub = book.usedBounds(si()); if (s.r2 >= geo.maxRows - 1 && s.r1 === 0) s.r2 = Math.max(0, ub.r); if (s.c2 >= MAXC - 1 && s.c1 === 0) s.c2 = Math.max(0, ub.c); return s; }
function fullSel() { var s = normSel(); return { rows: s.c1 === 0 && s.c2 >= MAXC - 1, cols: s.r1 === 0 && s.r2 >= geo.maxRows - 1, s: s }; }
function clearSel(mode) {
  var s = selBounds(); snap(); var sh = SH();
  rangeEach(s, function (r, c) { var k = EN.key(r, c), x = sh.cells[k]; if (!x) return; if (mode === 'all') delete sh.cells[k]; else if (mode === 'formats') { delete x.s; if (x.v === undefined && x.f === undefined) delete sh.cells[k]; } else { delete x.v; delete x.f; if (!x.s) delete sh.cells[k]; } });
  if (mode === 'all') { sh.merges = sh.merges.filter(function (m) { var ps = m.split(':'), a = EN.parseAddr(ps[0]), b = EN.parseAddr(ps[1]); return !(a.r >= s.r1 && b.r <= s.r2 && a.c >= s.c1 && b.c <= s.c2); }); }
  changed();
}
function getStyle(r, c) { return Object.assign({}, book.styleOf(book.cell(si(), r, c))); }
function applyStyle(patch, fnPatch) {
  var f = fullSel(), s = f.s, sh = SH(); if (f.rows || f.cols) { var ub = book.usedBounds(si()); if (f.cols) s = { r1: 0, r2: Math.min(Math.max(ub.r, 0) + 200, geo.maxRows - 1), c1: s.c1, c2: s.c2 }; if (f.rows) s = { r1: s.r1, r2: s.r2, c1: 0, c2: Math.min(Math.max(ub.c, 0) + 30, MAXC - 1) }; }
  if ((s.r2 - s.r1 + 1) * (s.c2 - s.c1 + 1) > 400000) { toast('That selection is too big to format at once.', true); return; }
  snap(); var cache = {};
  rangeEach(s, function (r, c) {
    var k = EN.key(r, c), x = sh.cells[k], old = x && x.s ? x.s : 0, id = cache[old];
    if (id === undefined) { var st = Object.assign({}, book.styles[old] || {}); var p = fnPatch ? fnPatch(st, r, c) : patch; Object.keys(p).forEach(function (kk) { if (p[kk] === null || p[kk] === false || p[kk] === '') delete st[kk]; else st[kk] = p[kk]; }); id = book.styleId(st); cache[old] = id; }
    if (id === old) return; if (!x) { if (!id) return; x = sh.cells[k] = {}; } if (id) x.s = id; else delete x.s; if (!id && x.v === undefined && x.f === undefined) delete sh.cells[k];
  });
  changed();
}
function toggleFmt(key) { var on = !getStyle(act.r, act.c)[key], p = {}; p[key] = on || null; applyStyle(p); }
function setAlign(a) { applyStyle({ al: getStyle(act.r, act.c).al === a ? null : a }); }
function setBorders(kind) {
  var s = selBounds(), color = '#000000';
  if (kind === 'none') { applyStyle(null, function (st) { delete st.bd; return {}; }); return; }
  applyStyle(null, function (st, r, c) {
    var bd = Object.assign({}, st.bd || {});
    if (kind === 'all') { bd = { t: color, r: color, b: color, l: color }; }
    else if (kind === 'outer') { if (r === s.r1) bd.t = color; if (r === s.r2) bd.b = color; if (c === s.c1) bd.l = color; if (c === s.c2) bd.r = color; }
    else if (kind === 'top' && r === s.r1) bd.t = color; else if (kind === 'bottom' && r === s.r2) bd.b = color; else if (kind === 'left' && c === s.c1) bd.l = color; else if (kind === 'right' && c === s.c2) bd.r = color;
    st.bd = bd; return {};
  });
}
function mergeSel() {
  var s = normSel(), sh = SH(), existing = sh.merges.filter(function (m) { var ps = m.split(':'), a = EN.parseAddr(ps[0]), b = EN.parseAddr(ps[1]); return a.r <= s.r2 && b.r >= s.r1 && a.c <= s.c2 && b.c >= s.c1; });
  snap();
  if (existing.length) { sh.merges = sh.merges.filter(function (m) { return existing.indexOf(m) < 0; }); changed(); return; }
  if (s.r1 === s.r2 && s.c1 === s.c2) { toast('Select two or more cells to merge.'); hist.undo.pop(); updUndo(); return; }
  var losing = 0; rangeEach(s, function (r, c) { if ((r !== s.r1 || c !== s.c1) && book.raw(si(), r, c) !== '') losing++; });
  if (losing && !confirm('Merging keeps only the top-left value. ' + losing + ' other value' + (losing > 1 ? 's' : '') + ' will be removed. Merge anyway?')) { hist.undo.pop(); updUndo(); return; }
  rangeEach(s, function (r, c) { if (r === s.r1 && c === s.c1) return; var x = sh.cells[EN.key(r, c)]; if (x) { delete x.v; delete x.f; if (!x.s) delete sh.cells[EN.key(r, c)]; } });
  sh.merges.push(EN.addr(s.r1, s.c1) + ':' + EN.addr(s.r2, s.c2)); changed();
}
function setNF(code) { if (code === 'custom') { var cur0 = getStyle(act.r, act.c).nf || 'General'; ask('Custom number format', '<p>Use codes like <code>0.00</code>, <code>#,##0</code>, <code>$#,##0.00</code>, <code>0.0%</code>, <code>yyyy-mm-dd</code>, <code>[h]:mm</code>.</p><label for="nf">Format</label><input type="text" id="nf" name="nf" value="' + esc(cur0) + '">', 'Apply', '#nf').then(function (v) { if (v && v.nf.trim()) applyStyle({ nf: v.nf.trim() === 'General' ? null : v.nf.trim() }); syncUI(); }); return; } applyStyle({ nf: code === 'General' ? null : code }); }
function decimals(d) {
  var nf = getStyle(act.r, act.c).nf || 'General', m = /^(.*?)(0+\.?(0*))(.*)$/.exec(nf), v = book.evalCell(si(), act.r, act.c);
  if (nf === 'General' || !/0/.test(nf)) { var n = typeof v === 'number' ? ((String(v).split('.')[1] || '').length) : 0; applyStyle({ nf: d > 0 ? (n + 1 > 0 ? '0.' + new Array(Math.min(n + 1, 10) + 1).join('0') : '0') : (n > 0 ? (n - 1 > 0 ? '0.' + new Array(n).join('0') : '0') : 'General') }); return; }
  var cur = (/\.(0+)/.exec(nf) || [0, ''])[1].length, nn = Math.max(0, Math.min(10, cur + d)); applyStyle({ nf: nf.replace(/\.0+/, '').replace(/0(?![^"]*"[^"]*$)/, function (z) { return z; }).replace(/(0)(?!.*0)/, nn ? '0.' + new Array(nn + 1).join('0') : '0') });
}
function autoSum() {
  var s = normSel(), sh = SH(); snap();
  if (s.r1 === s.r2 && s.c1 === s.c2) { var r = act.r, c = act.c, rr = r - 1; while (rr >= 0 && typeof book.evalCell(si(), rr, c) === 'number') rr--; if (rr < r - 1) { book.setRaw(si(), r, c, '=SUM(' + EN.addr(rr + 1, c) + ':' + EN.addr(r - 1, c) + ')'); } else { var cc = c - 1; while (cc >= 0 && typeof book.evalCell(si(), r, cc) === 'number') cc--; if (cc < c - 1) book.setRaw(si(), r, c, '=SUM(' + EN.addr(r, cc + 1) + ':' + EN.addr(r, c - 1) + ')'); else { book.setRaw(si(), r, c, '=SUM()'); changed(); beginEdit(r, c, '=SUM()'); edEl.setSelectionRange(5, 5); return; } } }
  else if (s.r1 !== s.r2 && s.r2 + 1 < MAXR) { for (var c2 = s.c1; c2 <= s.c2; c2++) book.setRaw(si(), s.r2 + 1, c2, '=SUM(' + EN.addr(s.r1, c2) + ':' + EN.addr(s.r2, c2) + ')'); }
  else { for (var r2 = s.r1; r2 <= s.r2; r2++) book.setRaw(si(), r2, s.c2 + 1, '=SUM(' + EN.addr(r2, s.c1) + ':' + EN.addr(r2, s.c2) + ')'); }
  changed();
}
/* ---------- fill ---------- */
var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
function seriesGen(vals) {   // vals: array of raw strings; returns function(i)->raw for i>=0 beyond end
  var n = vals.length, nums = vals.map(function (v) { var x = EN.parseInput(v); return typeof x.v === 'number' && !/^=/.test(v) ? x.v : null; });
  if (n && nums.every(function (x) { return x !== null; })) {
    var step = n > 1 ? (nums[n - 1] - nums[0]) / (n - 1) : 0; if (n > 1) { for (var i = 1; i < n; i++) if (Math.abs(nums[i] - nums[i - 1] - step) > 1e-9) { return function (k) { return vals[k % n]; }; } }
    var isDate = n > 1 && /\d\/\d|-\d/.test(vals[0]); if (n === 1) return function (k) { return vals[0]; };
    return function (k) { var v = nums[n - 1] + step * (k + 1); return isDate ? EN.formatValue(v, 'm/d/yyyy') : String(Math.round(v * 1e10) / 1e10); };
  }
  if (n === 1 || (n > 1)) {
    var last = vals[n - 1], lists = [MONTHS, DAYS, MONTHS.map(function (m) { return m.slice(0, 3); }), DAYS.map(function (d) { return d.slice(0, 3); })];
    for (var li = 0; li < lists.length; li++) { var L = lists[li], ix = L.map(function (x) { return x.toLowerCase(); }).indexOf(String(last).toLowerCase()); if (ix >= 0) { var st = 1; if (n > 1) { var p0 = L.map(function (x) { return x.toLowerCase(); }).indexOf(String(vals[n - 2]).toLowerCase()); if (p0 >= 0) st = ((ix - p0) % L.length + L.length) % L.length || 1; } return function (k) { return L[(ix + st * (k + 1)) % L.length]; }; } }
    var m = /^(.*?)(\d+)(\D*)$/.exec(String(last)); if (m && !/^=/.test(last)) { var num = +m[2], width = m[2].length, inc = 1; if (n > 1) { var m0 = /^(.*?)(\d+)(\D*)$/.exec(String(vals[n - 2])); if (m0 && m0[1] === m[1]) inc = num - +m0[2]; } return function (k) { var v = String(num + inc * (k + 1)); while (m[2].charAt(0) === '0' && v.length < width) v = '0' + v; return m[1] + v + m[3]; }; }
  }
  return function (k) { return vals[k % n]; };
}
function doFill(s, dir, n) {
  var sh = SH(); snap();
  var forward = n > 0, cnt = Math.abs(n);
  if (dir === 'v') {
    for (var c = s.c1; c <= s.c2; c++) {
      var src = []; for (var r = s.r1; r <= s.r2; r++) src.push(r);
      var rawv = src.map(function (r) { return book.raw(si(), r, c); }), hasF = rawv.some(function (x) { return /^=/.test(x); });
      var gen = hasF ? null : seriesGen(forward ? rawv : rawv.slice().reverse());
      for (var i = 0; i < cnt; i++) {
        var tr = forward ? s.r2 + 1 + i : s.r1 - 1 - i; if (tr < 0 || tr >= MAXR) break; var srcR = forward ? src[i % src.length] : src[src.length - 1 - (i % src.length)];
        var val = hasF ? (/^=/.test(rawv[srcR - s.r1]) ? '=' + EN.shiftFormula(rawv[srcR - s.r1].slice(1), tr - srcR, 0) : rawv[srcR - s.r1]) : gen(i);
        copyStyleTo(srcR, c, tr, c); book.setRaw(si(), tr, c, val);
      }
    }
    if (forward) setSel(s.r1, s.c1, s.r2 + cnt, s.c2); else setSel(s.r1 - cnt, s.c1, s.r2, s.c2);
  } else {
    for (var r2 = s.r1; r2 <= s.r2; r2++) {
      var rawh = []; for (var c2 = s.c1; c2 <= s.c2; c2++) rawh.push(book.raw(si(), r2, c2)); var hasF2 = rawh.some(function (x) { return /^=/.test(x); });
      var gen2 = hasF2 ? null : seriesGen(forward ? rawh : rawh.slice().reverse());
      for (var j = 0; j < cnt; j++) {
        var tc = forward ? s.c2 + 1 + j : s.c1 - 1 - j; if (tc < 0 || tc >= MAXC) break; var sc = forward ? s.c1 + (j % rawh.length) : s.c2 - (j % rawh.length);
        var val2 = hasF2 ? (/^=/.test(rawh[sc - s.c1]) ? '=' + EN.shiftFormula(rawh[sc - s.c1].slice(1), 0, tc - sc) : rawh[sc - s.c1]) : gen2(j);
        copyStyleTo(r2, sc, r2, tc); book.setRaw(si(), r2, tc, val2);
      }
    }
    if (forward) setSel(s.r1, s.c1, s.r2, s.c2 + cnt); else setSel(s.r1, s.c1 - cnt, s.r2, s.c2);
  }
  changed();
}
function copyStyleTo(r, c, r2, c2) { var x = book.cell(si(), r, c), sh = SH(), k = EN.key(r2, c2); if (x && x.s) { var t = sh.cells[k] || (sh.cells[k] = {}); t.s = x.s; } }
function fillDownRight(dir) { var s = normSel(); if (dir === 'v') { if (s.r1 === s.r2) { if (s.r1 === 0) return; doFillCopy(s.r1 - 1, s.c1, s.r1, s.c2, 'v'); return; } doFillCopy(s.r1, s.c1, s.r2, s.c2, 'v', true); } else { if (s.c1 === s.c2) { if (s.c1 === 0) return; doFillCopy(s.r1, s.c1 - 1, s.r2, s.c1, 'h'); return; } doFillCopy(s.r1, s.c1, s.r2, s.c2, 'h', true); } }
function doFillCopy(r1, c1, r2, c2, dir, keepSel) {
  snap(); var sh = SH();
  if (dir === 'v') { var srcR = r1; var tgt0 = keepSel ? r1 + 1 : r2; for (var c = c1; c <= c2; c++) { var raw = book.raw(si(), srcR, c); for (var r = tgt0; r <= (keepSel ? r2 : r2); r++) { copyStyleTo(srcR, c, r, c); book.setRaw(si(), r, c, /^=/.test(raw) ? '=' + EN.shiftFormula(raw.slice(1), r - srcR, 0) : raw); } } }
  else { var srcC = c1; var t0 = keepSel ? c1 + 1 : c2; for (var r3 = r1; r3 <= r2; r3++) { var raw2 = book.raw(si(), r3, srcC); for (var c3 = t0; c3 <= c2; c3++) { copyStyleTo(r3, srcC, r3, c3); book.setRaw(si(), r3, c3, /^=/.test(raw2) ? '=' + EN.shiftFormula(raw2.slice(1), 0, c3 - srcC) : raw2); } } }
  changed();
}
/* ---------- rows / columns ---------- */
function shiftSheetData(axis, at, delta) {
  var sh = SH(), name = sh.name, nc = {};
  Object.keys(sh.cells).forEach(function (k) { var p = k.split('_'), r = +p[0], c = +p[1], idx = axis === 'r' ? r : c; if (delta < 0 && idx >= at && idx < at - delta) return; var ni = idx >= at ? idx + delta : idx; nc[axis === 'r' ? EN.key(ni, c) : EN.key(r, ni)] = sh.cells[k]; });
  sh.cells = nc;
  book.sheets.forEach(function (s2, i) { Object.keys(s2.cells).forEach(function (k) { var x = s2.cells[k]; if (x.f !== undefined) x.f = EN.adjustFormula(x.f, axis, at, delta, name, s2.name); }); });
  var map = axis === 'r' ? sh.rows : sh.cols, nm = {}; Object.keys(map).forEach(function (k) { var i = +k; if (delta < 0 && i >= at && i < at - delta) return; nm[i >= at ? i + delta : i] = map[k]; }); if (axis === 'r') sh.rows = nm; else sh.cols = nm;
  sh.merges = sh.merges.map(function (m) { var ps = m.split(':'), a = EN.parseAddr(ps[0]), b = EN.parseAddr(ps[1]), k = axis === 'r' ? 'r' : 'c'; var lo = a[k], hi = b[k]; if (delta > 0) { if (lo >= at) lo += delta; if (hi >= at) hi += delta; } else { var d1 = at - delta - 1; if (lo >= at && hi <= d1) return null; if (lo > d1) lo += delta; else if (lo >= at) lo = at; if (hi > d1) hi += delta; else if (hi >= at) hi = at - 1; } a[k] = lo; b[k] = hi; return (a.r === b.r && a.c === b.c) ? null : EN.addr(a.r, a.c) + ':' + EN.addr(b.r, b.c); }).filter(Boolean);
  var fr = sh.freeze; if (fr && delta > 0 && at < (axis === 'r' ? fr.r : fr.c)) { fr[axis === 'r' ? 'r' : 'c'] += delta; }
}
function insertRC(axis, after) { var s = normSel(), n = axis === 'r' ? s.r2 - s.r1 + 1 : s.c2 - s.c1 + 1, at = (axis === 'r' ? s.r1 : s.c1) + (after ? n : 0); snap(); shiftSheetData(axis, at, n); changed(); if (!after) { } }
function deleteRC(axis) { var s = normSel(), n = axis === 'r' ? s.r2 - s.r1 + 1 : s.c2 - s.c1 + 1, at = axis === 'r' ? s.r1 : s.c1; snap(); shiftSheetData(axis, at, -n); changed(); }
function hideRC(axis, show) { var s = normSel(); snap(); var map = axis === 'r' ? SH().rows : SH().cols; for (var i = axis === 'r' ? s.r1 : s.c1; i <= (axis === 'r' ? s.r2 : s.c2); i++) { if (show) delete map[i]; else map[i] = 0; } if (show) { var a = (axis === 'r' ? s.r1 : s.c1) - 1, b = (axis === 'r' ? s.r2 : s.c2) + 1; if (a >= 0 && map[a] === 0) delete map[a]; if (map[b] === 0) delete map[b]; } changed(); }
function autofit(kind, i) {
  snap(); var sh = SH(), mx = 0;
  if (kind === 'col') { ctx.font = '11px Arial'; Object.keys(sh.cells).forEach(function (k) { var p = k.split('_'); if (+p[1] !== i) return; var t = book.display(si(), +p[0], i), st = book.styleOf(sh.cells[k]); ctx.font = (st.b ? 'bold ' : '') + (st.i ? 'italic ' : '') + (st.size || 11) * 96 / 72 * 0.75 + 'px ' + (st.font || 'Arial'); mx = Math.max(mx, ctx.measureText(t).width + 12); }); sh.cols[i] = Math.max(30, Math.min(500, Math.round(mx) || DEF_COL)); var s = normSel(); if (i >= s.c1 && i <= s.c2 && s.c1 !== s.c2) for (var c = s.c1; c <= s.c2; c++) sh.cols[c] = sh.cols[i]; }
  else { var lines = 1; Object.keys(sh.cells).forEach(function (k) { var p = k.split('_'); if (+p[0] !== i) return; var st = book.styleOf(sh.cells[k]); var sz = (st.size || 11); if (st.wrap) { var w = colW(+p[1]) - 8; ctx.font = sz * 96 / 72 * 0.75 + 'px ' + (st.font || 'Arial'); lines = Math.max(lines, wrapLines(book.display(si(), i, +p[1]), w, ctx.font).length) * 1; } lines = Math.max(lines, 1); mx = Math.max(mx, sz * 1.9 * 1); }); var Hh = Math.max(DEF_ROW, Math.round(Math.max(mx, DEF_ROW) * lines)); if (Hh === DEF_ROW) delete sh.rows[i]; else sh.rows[i] = Hh; }
  changed();
}
function setFreeze(r, c) { snap(); SH().freeze = { r: r, c: c }; changed(); }
/* ---------- clipboard ---------- */
function rectTSV(s) { var out = []; for (var r = s.r1; r <= s.r2; r++) { var row = []; for (var c = s.c1; c <= s.c2; c++) { var t = book.display(si(), r, c); if (/[\t\n"]/.test(t)) t = '"' + t.replace(/"/g, '""') + '"'; row.push(t); } out.push(row.join('\t')); } return out.join('\n'); }
function doCopy(e, cut) {
  var s = selBounds(), sh = SH(); if (editing) return; e.preventDefault();
  var tsv = rectTSV(s); e.clipboardData.setData('text/plain', tsv);
  var cells = []; for (var r = s.r1; r <= s.r2; r++) { var row = []; for (var c = s.c1; c <= s.c2; c++) { var x = sh.cells[EN.key(r, c)]; row.push({ raw: book.raw(si(), r, c), st: x && x.s ? Object.assign({}, book.styles[x.s]) : null }); } cells.push(row); }
  clipInternal = { tsv: tsv, cells: cells, r0: s.r1, c0: s.c1, cut: !!cut, si: si() };
  copyRect = { si: si(), r1: s.r1, c1: s.c1, r2: s.r2, c2: s.c2 }; requestDraw();
}
document.addEventListener('copy', function (e) { if (document.activeElement === scroller) doCopy(e, false); });
document.addEventListener('cut', function (e) { if (document.activeElement === scroller) doCopy(e, true); });
document.addEventListener('paste', function (e) {
  if (document.activeElement !== scroller || editing) return; e.preventDefault();
  var txt = (e.clipboardData && e.clipboardData.getData('text/plain')) || '', s = normSel(), sh = SH();
  if (!txt && !clipInternal) return; snap();
  if (clipInternal && txt.replace(/\r/g, '') === clipInternal.tsv) {
    var ci = clipInternal, h = ci.cells.length, w = ci.cells[0].length, tr = s.r1, tc = s.c1, rr = h, cc = w;
    if ((s.r2 - s.r1 + 1) % h === 0 && (s.c2 - s.c1 + 1) % w === 0 && (s.r2 > s.r1 || s.c2 > s.c1)) { rr = s.r2 - s.r1 + 1; cc = s.c2 - s.c1 + 1; }
    for (var i = 0; i < rr; i++) for (var j = 0; j < cc; j++) {
      var src = ci.cells[i % h][j % w], r = tr + i, c = tc + j; if (r >= MAXR || c >= MAXC) continue;
      var raw = src.raw; if (/^=/.test(raw)) raw = '=' + EN.shiftFormula(raw.slice(1), r - (ci.r0 + (i % h)), c - (ci.c0 + (j % w)));
      var k = EN.key(r, c); delete sh.cells[k]; if (src.st) { sh.cells[k] = { s: book.styleId(src.st) }; } book.setRaw(si(), r, c, raw);
      if (!raw && !src.st) delete sh.cells[k];
    }
    if (ci.cut && ci.si === si()) { var cs = copyRect; if (cs) { for (var r5 = cs.r1; r5 <= cs.r2; r5++) for (var c5 = cs.c1; c5 <= cs.c2; c5++) { if (r5 >= tr && r5 < tr + rr && c5 >= tc && c5 < tc + cc) continue; delete sh.cells[EN.key(r5, c5)]; } } clipInternal.cut = false; }
    copyRect = null; setSel(tr, tc, tr + rr - 1, tc + cc - 1); changed(); return;
  }
  var rows = parseTSV(txt); if (!rows.length) return;
  rows.forEach(function (row, i) { row.forEach(function (v, j) { var r = s.r1 + i, c = s.c1 + j; if (r < MAXR && c < MAXC) book.setRaw(si(), r, c, v); }); });
  setSel(s.r1, s.c1, s.r1 + rows.length - 1, s.c1 + rows[0].length - 1); changed();
});
function parseTSV(t) {
  t = t.replace(/\r\n?/g, '\n').replace(/\n$/, ''); var rows = [], row = [], cur = '', q = false;
  for (var i = 0; i < t.length; i++) { var ch = t[i]; if (q) { if (ch === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; } else if (ch === '"' && cur === '') q = true; else if (ch === '\t') { row.push(cur); cur = ''; } else if (ch === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; } else cur += ch; }
  row.push(cur); rows.push(row); return rows;
}
/* ---------- sort, dedupe, trim ---------- */
function sortSel(dir) {
  var s = selBounds(), sh = SH(); if (s.r1 === s.r2 && s.c1 === s.c2) { var ub = book.usedBounds(si()); s = { r1: 0, r2: ub.r, c1: 0, c2: ub.c }; }
  var col = act.c >= s.c1 && act.c <= s.c2 ? act.c : s.c1, first = s.r1, hdr = false;
  var h0 = book.evalCell(si(), s.r1, col), h1 = s.r1 + 1 <= s.r2 ? book.evalCell(si(), s.r1 + 1, col) : null; if (typeof h0 === 'string' && typeof h1 === 'number') hdr = true;
  if (hdr) first = s.r1 + 1; if (first >= s.r2) return; snap();
  var rows = []; for (var r = first; r <= s.r2; r++) { var row = []; for (var c = s.c1; c <= s.c2; c++) { var x = sh.cells[EN.key(r, c)]; row.push(x ? JSON.parse(JSON.stringify(x)) : null); } rows.push({ cells: row, key: book.evalCell(si(), r, col), r: r }); }
  function rank(v) { return v === '' || v === null || v === undefined ? 4 : typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : typeof v === 'boolean' ? 2 : 3; }
  rows.sort(function (a, b) { var ra = rank(a.key), rb = rank(b.key); if (ra === 4 || rb === 4) return ra === rb ? a.r - b.r : ra === 4 ? 1 : -1; if (ra !== rb) return dir * (ra - rb); var d = typeof a.key === 'string' ? a.key.toLowerCase().localeCompare(b.key.toLowerCase()) : a.key < b.key ? -1 : a.key > b.key ? 1 : 0; return d ? dir * d : a.r - b.r; });
  rows.forEach(function (row, i) { var r = first + i; row.cells.forEach(function (x, j) { var k = EN.key(r, s.c1 + j); if (x) { if (x.f !== undefined) x.f = EN.shiftFormula(x.f, r - row.r, 0); sh.cells[k] = x; } else delete sh.cells[k]; }); });
  changed(); toast('Sorted by column ' + EN.colName(col) + (dir > 0 ? ' A to Z' : ' Z to A') + (hdr ? ' (header row kept)' : '') + '. Formulas that point outside the sorted rows are not adjusted.', false, 5000);
}
function dedupe() {
  var s = selBounds(), sh = SH(); if (s.r1 === s.r2) { var ub = book.usedBounds(si()); s = { r1: 0, r2: ub.r, c1: 0, c2: ub.c }; } snap();
  var seen = {}, del = []; for (var r = s.r1; r <= s.r2; r++) { var k = []; for (var c = s.c1; c <= s.c2; c++) k.push(book.display(si(), r, c)); var kk = k.join('\u0001'); if (kk.replace(/\u0001/g, '') === '') continue; if (seen[kk]) del.push(r); else seen[kk] = 1; }
  del.reverse().forEach(function (r) { for (var c = s.c1; c <= s.c2; c++) delete sh.cells[EN.key(r, c)]; for (var rr = r + 1; rr <= s.r2; rr++) for (var c2 = s.c1; c2 <= s.c2; c2++) { var x = sh.cells[EN.key(rr, c2)]; if (x) { sh.cells[EN.key(rr - 1, c2)] = x; delete sh.cells[EN.key(rr, c2)]; } } s.r2--; });
  changed(); toast(del.length ? 'Removed ' + del.length + ' duplicate row' + (del.length > 1 ? 's' : '') + '.' : 'No duplicates found.');
}
function trimSel() { var s = selBounds(), n = 0; snap(); rangeEach(s, function (r, c) { var x = book.cell(si(), r, c); if (x && typeof x.v === 'string' && x.f === undefined) { var t = x.v.replace(/\s+/g, ' ').trim(); if (t !== x.v) { x.v = t; n++; } } }); changed(); toast(n ? 'Tidied ' + n + ' cell' + (n > 1 ? 's' : '') + '.' : 'Nothing to tidy.'); }

/* ---------- find & replace ---------- */
function openSide(title, html) { $('side-title').textContent = title; $('side-body').innerHTML = html; $('side').hidden = false; setTimeout(sizeCanvas, 0); }
function closeSide() { if (!$('side').hidden) { $('side').hidden = true; setTimeout(function () { sizeCanvas(); requestDraw(); }, 0); } }
$('side-x').onclick = closeSide;
var findState = { q: '', last: null };
function allMatches(q, cs, whole) {
  var out = [], sh = SH(), ql = cs ? q : q.toLowerCase(); if (!q) return out;
  Object.keys(sh.cells).forEach(function (k) { var p = k.split('_'), r = +p[0], c = +p[1], t = book.display(si(), r, c), tt = cs ? t : t.toLowerCase(); if (whole ? tt === ql : tt.indexOf(ql) >= 0) out.push({ r: r, c: c }); });
  out.sort(function (a, b) { return a.r - b.r || a.c - b.c; }); return out;
}
function openFind() {
  openSide('Find & replace', '<label for="fq">Find</label><input type="text" id="fq" autocomplete="off"><label for="fr">Replace with</label><input type="text" id="fr" autocomplete="off"><label class="chk"><input type="checkbox" id="fcs"> Match case</label><label class="chk"><input type="checkbox" id="fwh"> Whole cell only</label><div class="srow"><button class="btn" id="fnext" type="button">Find next</button><button class="btn" id="frep" type="button">Replace</button><button class="btn gold" id="fall" type="button">Replace all</button></div><div class="fres" id="fres"></div>');
  var q = $('fq'); var cur0 = book.display(si(), act.r, act.c); if (cur0 && cur0.length < 60) q.value = cur0; q.focus(); q.select();
  function m() { return allMatches(q.value, $('fcs').checked, $('fwh').checked); }
  function next() { var ms = m(); $('fres').textContent = ms.length ? ms.length + ' match' + (ms.length > 1 ? 'es' : '') : 'No matches'; if (!ms.length) return; var i = ms.findIndex(function (x) { return x.r > act.r || (x.r === act.r && x.c > act.c); }); if (i < 0) i = 0; select(ms[i].r, ms[i].c); }
  $('fnext').onclick = next; q.onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); next(); } };
  function repl(cell, re, rp) { var raw = book.raw(si(), cell.r, cell.c); var nr = $('fwh').checked ? rp : raw.replace(re, function () { return rp; }); book.setRaw(si(), cell.r, cell.c, nr); }
  function mkre() { return new RegExp(q.value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $('fcs').checked ? 'g' : 'gi'); }
  $('frep').onclick = function () { var ms = m(), cell = ms.filter(function (x) { return x.r === act.r && x.c === act.c; })[0]; if (cell) { snap(); repl(cell, mkre(), $('fr').value); changed(); } next(); };
  $('fall').onclick = function () { var ms = m(); if (!ms.length) { $('fres').textContent = 'No matches'; return; } snap(); var re = mkre(); ms.forEach(function (x) { repl(x, re, $('fr').value); }); changed(); $('fres').textContent = 'Replaced in ' + ms.length + ' cell' + (ms.length > 1 ? 's' : ''); };
}
/* ---------- charts ---------- */
var chartBoxes = {};
function markCharts() { Object.keys(chartBoxes).forEach(function (id) { chartBoxes[id].box.classList.toggle('on', selChart === id); }); }
function rangeFromText(t) { var ps = String(t).replace(/\$/g, '').split(':'), a = EN.parseAddr(ps[0].trim()), b = EN.parseAddr((ps[1] || ps[0]).trim()); return a && b ? { r1: Math.min(a.r, b.r), c1: Math.min(a.c, b.c), r2: Math.max(a.r, b.r), c2: Math.max(a.c, b.c) } : null; }
var PAL = ['#c9a84c', '#6c8ef5', '#e0735c', '#5cb88a', '#b07cd6', '#4cc2d1', '#d6a14e', '#9aa4b8'];
function chartData(ch) {
  var R = rangeFromText(ch.range); if (!R) return null; var sh = SH(), cats = [], series = [], hasHdr = false;
  var first = book.evalCell(si(), R.r1, R.c1 + 1); hasHdr = typeof first === 'string' && R.r2 > R.r1;
  var r0 = R.r1 + (hasHdr ? 1 : 0); for (var r = r0; r <= R.r2; r++) cats.push(String(book.display(si(), r, R.c1)));
  for (var c = R.c1 + 1; c <= R.c2; c++) { var vals = []; for (var r2 = r0; r2 <= R.r2; r2++) { var v = book.evalCell(si(), r2, c); vals.push(typeof v === 'number' ? v : 0); } series.push({ name: hasHdr ? String(book.display(si(), R.r1, c)) : 'Series ' + (c - R.c1), vals: vals }); }
  return { cats: cats, series: series };
}
function drawChart(canvas, ch, W, H) {
  var g = canvas.getContext('2d'), d = chartData(ch), dp = Math.max(1, window.devicePixelRatio || 1); canvas.width = W * dp; canvas.height = H * dp; canvas.style.width = W + 'px'; canvas.style.height = H + 'px'; g.setTransform(dp, 0, 0, dp, 0, 0);
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.font = '12px "DM Sans", Arial'; g.textBaseline = 'middle';
  if (ch.title) { g.fillStyle = '#222'; g.font = 'bold 13px "DM Sans", Arial'; g.textAlign = 'center'; g.fillText(ch.title, W / 2, 14); }
  if (!d || !d.series.length || !d.cats.length) { g.fillStyle = '#888'; g.font = '12px Arial'; g.textAlign = 'center'; g.fillText('No numbers in ' + ch.range, W / 2, H / 2); return; }
  var top = ch.title ? 30 : 12, bot = 34 + (d.series.length > 1 ? 16 : 0), left = 46, right = 12, pw = W - left - right, ph = H - top - bot;
  if (ch.type === 'pie') {
    var vals = d.series[0].vals.map(function (v) { return Math.max(0, v); }), tot = vals.reduce(function (a, b) { return a + b; }, 0) || 1, cx = W / 2 - 40, cy = top + (H - top - 10) / 2, rad = Math.max(10, Math.min(pw, H - top - 20) / 2.2), a0 = -Math.PI / 2;
    vals.forEach(function (v, i) { var a1 = a0 + v / tot * Math.PI * 2; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, rad, a0, a1); g.closePath(); g.fillStyle = PAL[i % PAL.length]; g.fill(); a0 = a1; });
    g.textAlign = 'left'; g.font = '11px Arial'; d.cats.slice(0, 10).forEach(function (cname, i) { var ly = top + 8 + i * 16; g.fillStyle = PAL[i % PAL.length]; g.fillRect(W - 120, ly - 5, 10, 10); g.fillStyle = '#333'; g.fillText(cname.slice(0, 14) + ' ' + Math.round(vals[i] / tot * 100) + '%', W - 106, ly); }); return;
  }
  var mn = 0, mx = 0; d.series.forEach(function (s) { s.vals.forEach(function (v) { mn = Math.min(mn, v); mx = Math.max(mx, v); }); }); if (mx === mn) mx = mn + 1;
  var span = mx - mn, mag = Math.pow(10, Math.floor(Math.log10(span))), stp = span / mag < 2 ? mag / 4 : span / mag < 5 ? mag / 2 : mag; mx = Math.ceil(mx / stp) * stp; mn = Math.floor(mn / stp) * stp;
  function Yv(v) { return top + ph - (v - mn) / (mx - mn) * ph; }
  g.strokeStyle = '#e3e1ea'; g.fillStyle = '#666'; g.textAlign = 'right'; g.font = '11px Arial'; for (var t = mn; t <= mx + stp / 2; t += stp) { var y = Yv(t); g.beginPath(); g.moveTo(left, y); g.lineTo(W - right, y); g.stroke(); g.fillText(String(Math.round(t * 100) / 100), left - 4, y); }
  var n = d.cats.length, bw = pw / n; g.textAlign = 'center';
  d.cats.forEach(function (cname, i) { if (n > 12 && i % Math.ceil(n / 12)) return; g.fillStyle = '#555'; g.fillText(cname.slice(0, 10), left + bw * (i + 0.5), top + ph + 12); });
  if (ch.type === 'line') { d.series.forEach(function (s, si2) { g.strokeStyle = PAL[si2 % PAL.length]; g.lineWidth = 2; g.beginPath(); s.vals.forEach(function (v, i) { var x = left + bw * (i + 0.5), y = Yv(v); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke(); g.fillStyle = PAL[si2 % PAL.length]; s.vals.forEach(function (v, i) { g.beginPath(); g.arc(left + bw * (i + 0.5), Yv(v), 3, 0, 7); g.fill(); }); }); }
  else { var ns = d.series.length, gw = bw * 0.78 / ns; d.series.forEach(function (s, si2) { g.fillStyle = PAL[si2 % PAL.length]; s.vals.forEach(function (v, i) { var x = left + bw * i + bw * 0.11 + gw * si2, y0 = Yv(0), y1 = Yv(v); g.fillRect(x, Math.min(y0, y1), Math.max(1, gw - 1), Math.abs(y1 - y0)); }); }); }
  if (d.series.length > 1) { g.textAlign = 'left'; var lx = left; d.series.forEach(function (s, i) { g.fillStyle = PAL[i % PAL.length]; g.fillRect(lx, H - 12, 10, 10); g.fillStyle = '#333'; g.fillText(s.name.slice(0, 14), lx + 14, H - 6); lx += 20 + Math.min(14, s.name.length) * 6.5; }); }
}
function updateCharts() {
  var sh = SH(), ids = {}; (sh.charts || []).forEach(function (ch) { ids[ch.id] = 1; if (!chartBoxes[ch.id]) { var box = document.createElement('div'); box.className = 'chartbox'; box.innerHTML = '<canvas></canvas><button class="cx" type="button" title="Remove chart" aria-label="Remove chart">&times;</button><span class="crs"></span>'; overlay.appendChild(box); chartBoxes[ch.id] = { box: box, cv: box.querySelector('canvas') }; wireChart(ch.id, box); } });
  Object.keys(chartBoxes).forEach(function (id) { if (!ids[id]) { chartBoxes[id].box.remove(); delete chartBoxes[id]; } });
  (sh.charts || []).forEach(function (ch) { drawChart(chartBoxes[ch.id].cv, ch, ch.w, ch.h); }); layoutCharts();
}
function layoutCharts() { var sp = scrollPos(); (SH().charts || []).forEach(function (ch) { var b = chartBoxes[ch.id]; if (!b) return; b.box.style.left = HW + ch.x * Z - sp.x + 'px'; b.box.style.top = CH + ch.y * Z - sp.y + 'px'; b.box.style.width = ch.w + 'px'; b.box.style.height = ch.h + 'px'; b.box.style.transform = 'scale(' + Z + ')'; b.box.style.transformOrigin = '0 0'; b.box.style.display = 'block'; }); Object.keys(chartBoxes).forEach(function (id) { if (!(SH().charts || []).some(function (c) { return c.id === id; })) chartBoxes[id].box.style.display = 'none'; }); }
function wireChart(id, box) {
  function find() { return SH().charts.filter(function (c) { return c.id === id; })[0]; }
  box.addEventListener('mousedown', function (e) {
    e.stopPropagation(); if (editing) commitEdit(0, 0); selChart = id; markCharts(); scroller.focus({ preventScroll: true }); var ch = find(); if (!ch || e.target.classList.contains('cx')) return;
    var resize = e.target.classList.contains('crs'), sx = e.clientX, sy = e.clientY, ox = ch.x, oy = ch.y, ow = ch.w, oh = ch.h, snapped = false;
    function mv(ev) { if (!snapped) { snap(); snapped = true; } var dx = (ev.clientX - sx) / Z, dy = (ev.clientY - sy) / Z; if (resize) { ch.w = Math.max(200, Math.round(ow + dx * Z)); ch.h = Math.max(140, Math.round(oh + dy * Z)); drawChart(chartBoxes[id].cv, ch, ch.w, ch.h); } else { ch.x = Math.max(0, Math.round(ox + dx)); ch.y = Math.max(0, Math.round(oy + dy)); } layoutCharts(); }
    function up() { window.removeEventListener('mousemove', mv); window.removeEventListener('mouseup', up); if (snapped) markDirty(); }
    window.addEventListener('mousemove', mv); window.addEventListener('mouseup', up); e.preventDefault();
  });
  box.querySelector('.cx').onclick = function () { snap(); SH().charts = SH().charts.filter(function (c) { return c.id !== id; }); selChart = null; changed(); };
  box.addEventListener('dblclick', function () { editChart(id); });
}
function editChart(id) {
  var ch = SH().charts.filter(function (c) { return c.id === id; })[0]; if (!ch) return;
  ask('Chart', '<label for="cr">Data range</label><input type="text" id="cr" name="range" value="' + esc(ch.range) + '"><label for="ct">Title</label><input type="text" id="ct" name="title" value="' + esc(ch.title || '') + '"><label for="cy">Type</label><select name="type" id="cy"><option value="bar"' + (ch.type === 'bar' ? ' selected' : '') + '>Bar</option><option value="line"' + (ch.type === 'line' ? ' selected' : '') + '>Line</option><option value="pie"' + (ch.type === 'pie' ? ' selected' : '') + '>Pie</option></select><p>The first column is the labels and each column after is one series. A header row is detected automatically.</p>', 'Update', '#cr').then(function (v) { if (!v) return; if (!rangeFromText(v.range)) { toast('That is not a valid range, like A1:C8.', true); return; } snap(); ch.range = v.range.toUpperCase(); ch.title = v.title; ch.type = v.type; changed(); });
}
function insertChart() {
  var s = selBounds(); if (s.r1 === s.r2 && s.c1 === s.c2) { var ub = book.usedBounds(si()); if (ub.r < 1 || ub.c < 1) { toast('Select the cells to chart first, labels in the first column.', true); return; } s = { r1: 0, r2: ub.r, c1: 0, c2: ub.c }; }
  snap(); var sh = SH(); sh.charts = sh.charts || []; var sp = scrollPos(), id = 'ch' + Date.now().toString(36);
  sh.charts.push({ id: id, type: 'bar', range: EN.addr(s.r1, s.c1) + ':' + EN.addr(s.r2, s.c2), title: '', x: Math.round(sp.x / Z + 60), y: Math.round(sp.y / Z + 40), w: 420, h: 280 }); selChart = id; changed(); markCharts(); toast('Chart added. Drag to move, double-click to edit.');
}
/* ---------- sheet tabs ---------- */
function validName(n, except) { n = n.trim(); if (!n) return 'Give the sheet a name.'; if (n.length > 31) return 'Sheet names can be 31 characters at most.'; if (/[\[\]:*?\/\\]/.test(n)) return 'Sheet names cannot contain [ ] : * ? / \\'; if (book.sheets.some(function (s, i) { return i !== except && s.name.toLowerCase() === n.toLowerCase(); })) return 'There is already a sheet with that name.'; return ''; }
function uniqueName(base) { var n = base, i = 2; while (book.sheets.some(function (s) { return s.name.toLowerCase() === n.toLowerCase(); })) { n = base.replace(/ ?\d*$/, '') + ' ' + i++; } return n; }
function renderTabs() {
  var box = $('stabs'), h = ''; book.sheets.forEach(function (s, i) { if (s.hidden) return; h += '<button class="stab' + (i === si() ? ' on' : '') + '" data-i="' + i + '"' + (s.tab ? ' style="border-bottom-color:' + esc(s.tab) + '"' : '') + '>' + esc(s.name) + '</button>'; }); box.innerHTML = h;
}
function switchSheet(i) { if (editing) commitEdit(0, 0); if (i === si()) return; book.active = i; selChart = null; clearChartBoxes(); anchor = { r: 0, c: 0 }; act = { r: 0, c: 0 }; copyRect = null; geo.dirty = true; geo.maxRows = 300; scroller.scrollTop = 0; scroller.scrollLeft = 0; sizeCanvas(); renderTabs(); syncUI(); updateCharts(); requestDraw(); markDirty(); }
function clearChartBoxes() { Object.keys(chartBoxes).forEach(function (id) { chartBoxes[id].box.remove(); delete chartBoxes[id]; }); }
$('stabs').addEventListener('click', function (e) { var b = e.target.closest('.stab'); if (b) switchSheet(+b.dataset.i); });
$('stabs').addEventListener('dblclick', function (e) { var b = e.target.closest('.stab'); if (b) renameSheet(+b.dataset.i); });
$('stabs').addEventListener('contextmenu', function (e) { var b = e.target.closest('.stab'); if (!b) return; e.preventDefault(); var i = +b.dataset.i; switchSheet(i); showMenu(e.clientX, e.clientY, [['Rename', function () { renameSheet(i); }], ['Duplicate', function () { dupSheet(i); }], ['Move left', function () { moveSheet(i, -1); }], ['Move right', function () { moveSheet(i, 1); }], ['Tab color\u2026', function () { tabColor(i); }], ['Hide', function () { hideSheet(i); }], ['Delete', function () { delSheet(i); }]]); });
$('sadd').onclick = function () { addSheet(); };
function addSheet() { snap(); book.sheets.push({ name: uniqueName('Sheet' + (book.sheets.length + 1)), cells: {}, cols: {}, rows: {}, merges: [], freeze: { r: 0, c: 0 }, hidden: false, grid: true, tab: '', cf: [], validation: [], charts: [] }); var i = book.sheets.length - 1; book.active = si(); switchSheetForce(i); }
function switchSheetForce(i) { book.active = i; clearChartBoxes(); selChart = null; anchor = { r: 0, c: 0 }; act = { r: 0, c: 0 }; geo.dirty = true; geo.maxRows = 300; scroller.scrollTop = 0; scroller.scrollLeft = 0; book.invalidate(); sizeCanvas(); renderTabs(); syncUI(); updateCharts(); requestDraw(); markDirty(); }
function renameSheet(i) { ask('Rename sheet', '<label for="sn">Name</label><input type="text" id="sn" name="n" maxlength="31" value="' + esc(book.sheets[i].name) + '">', 'Rename', '#sn').then(function (v) { if (!v) return; var bad = validName(v.n, i); if (bad) { toast(bad, true); return; } snap(); var old = book.sheets[i].name, nn = v.n.trim(); book.sheets.forEach(function (s) { Object.keys(s.cells).forEach(function (k) { var x = s.cells[k]; if (x.f !== undefined) x.f = EN.renameSheetInFormula(x.f, old, nn); }); }); book.sheets[i].name = nn; renderTabs(); changed(); }); }
function dupSheet(i) { snap(); var cp = JSON.parse(JSON.stringify(book.sheets[i])); cp.name = uniqueName(cp.name + ' copy'); (cp.charts || []).forEach(function (c) { c.id = 'ch' + Math.random().toString(36).slice(2, 8); }); book.sheets.splice(i + 1, 0, cp); switchSheetForce(i + 1); }
function moveSheet(i, d) { var j = i + d; if (j < 0 || j >= book.sheets.length) return; snap(); var t = book.sheets.splice(i, 1)[0]; book.sheets.splice(j, 0, t); book.active = j; renderTabs(); changed(); }
function hideSheet(i) { if (book.sheets.filter(function (s) { return !s.hidden; }).length < 2) { toast('A workbook needs at least one visible sheet.', true); return; } snap(); book.sheets[i].hidden = true; var n = book.sheets.findIndex(function (s) { return !s.hidden; }); switchSheetForce(n); }
function delSheet(i) { if (book.sheets.filter(function (s) { return !s.hidden; }).length < 2) { toast('A workbook needs at least one sheet.', true); return; } if (!confirm('Delete the sheet \u201c' + book.sheets[i].name + '\u201d? You can undo this with Ctrl+Z.')) return; snap(); book.sheets.splice(i, 1); var n = Math.min(i, book.sheets.length - 1); while (n > 0 && book.sheets[n].hidden) n--; switchSheetForce(n); }
function tabColor(i) { ask('Tab color', '<label for="tc">Color</label><input type="color" id="tc" name="c" value="' + (book.sheets[i].tab || '#c9a84c') + '"><label class="chk"><input type="checkbox" name="none"> No color</label>', 'Set').then(function (v) { if (!v) return; snap(); book.sheets[i].tab = v.none ? '' : v.c; renderTabs(); markDirty(); }); }
/* ---------- context menu ---------- */
function hideCtx() { $('ctx').hidden = true; }
function showMenu(x, y, items) {
  var m = $('ctx'); m.innerHTML = items.map(function (it, i) { return it === '-' ? '<hr>' : '<button type="button" data-i="' + i + '">' + esc(it[0]) + (it[2] ? '<kbd>' + esc(it[2]) + '</kbd>' : '') + '</button>'; }).join(''); m.hidden = false;
  var w = m.offsetWidth, h = m.offsetHeight; m.style.left = Math.min(x, innerWidth - w - 6) + 'px'; m.style.top = Math.min(y, innerHeight - h - 6) + 'px';
  m.onclick = function (e) { var b = e.target.closest('[data-i]'); if (!b) return; hideCtx(); var f = items[+b.dataset.i][1]; setTimeout(f, 0); };
}
function showCtx(x, y, h) {
  var items;
  if (h.hy) items = [['Insert column left', function () { insertRC('c', false); }], ['Insert column right', function () { insertRC('c', true); }], ['Delete column', function () { deleteRC('c'); }], '-', ['Hide column', function () { hideRC('c'); }], ['Unhide columns', function () { hideRC('c', true); }], ['Fit to content', function () { autofit('col', act.c); }], '-', ['Sort A to Z', function () { sortSel(1); }], ['Sort Z to A', function () { sortSel(-1); }]];
  else if (h.hx) items = [['Insert row above', function () { insertRC('r', false); }], ['Insert row below', function () { insertRC('r', true); }], ['Delete row', function () { deleteRC('r'); }], '-', ['Hide row', function () { hideRC('r'); }], ['Unhide rows', function () { hideRC('r', true); }], ['Fit to content', function () { autofit('row', act.r); }]];
  else items = [['Cut', function () { document.execCommand('cut'); }, 'Ctrl+X'], ['Copy', function () { document.execCommand('copy'); }, 'Ctrl+C'], ['Paste', pasteBtn, 'Ctrl+V'], '-', ['Insert row above', function () { insertRC('r', false); }], ['Insert column left', function () { insertRC('c', false); }], ['Delete row', function () { deleteRC('r'); }], ['Delete column', function () { deleteRC('c'); }], '-', ['Merge / unmerge', mergeSel], ['Clear contents', function () { clearSel('contents'); }, 'Del'], ['Clear formatting', function () { clearSel('formats'); }], '-', ['Sort A to Z', function () { sortSel(1); }], ['Sort Z to A', function () { sortSel(-1); }]];
  showMenu(x, y, items);
}
function pasteBtn() { if (navigator.clipboard && navigator.clipboard.readText) navigator.clipboard.readText().then(function (t) { var ev = new Event('paste'); ev.clipboardData = { getData: function () { return t; } }; scroller.focus(); document.dispatchEvent(ev); }).catch(function () { toast('Your browser blocked that. Press Ctrl+V to paste.'); }); else toast('Press Ctrl+V to paste.'); }
document.addEventListener('mousedown', function (e) { if (!e.target.closest('#ctx')) hideCtx(); });
/* ---------- UI sync ---------- */
var NF_LIST = ['General', '0', '#,##0.00', '$#,##0.00', '0%', '0.00%', 'm/d/yyyy', 'mmmm d, yyyy', 'yyyy-mm-dd', 'h:mm AM/PM', '@'];
function syncUI(dragging) {
  var s = normSel(); sel = s; var a = EN.addr(act.r, act.c), multi = s.r1 !== s.r2 || s.c1 !== s.c2;
  var full = (s.r1 === 0 && s.r2 >= geo.maxRows - 1) ? EN.colName(s.c1) + ':' + EN.colName(s.c2) : (s.c1 === 0 && s.c2 >= MAXC - 1) ? (s.r1 + 1) + ':' + (s.r2 + 1) : null;
  if (document.activeElement !== $('namebox')) $('namebox').value = full || (multi ? EN.addr(s.r1, s.c1) + ':' + EN.addr(s.r2, s.c2) : a);
  if (!editing && document.activeElement !== $('fx')) $('fx').value = book.raw(si(), act.r, act.c);
  var st = getStyle(act.r, act.c);
  Array.prototype.forEach.call(document.querySelectorAll('[data-fmt]'), function (b) { b.classList.toggle('on', !!st[b.dataset.fmt]); });
  Array.prototype.forEach.call(document.querySelectorAll('[data-al]'), function (b) { b.classList.toggle('on', st.al === b.dataset.al); });
  $('b-wrap').classList.toggle('on', !!st.wrap);
  $('f-font').value = st.font || 'Arial'; $('f-size').value = String(st.size || 11); $('f-nf').value = NF_LIST.indexOf(st.nf || 'General') >= 0 ? (st.nf || 'General') : 'General'; $('f-va').value = st.va || '';
  $('ca-text').style.setProperty('--c', st.color || '#000000'); $('ca-fill').style.setProperty('--c', st.bg || '#c9a84c');
  $('v-grid').classList.toggle('on', SH().grid !== false); $('v-formulas').classList.toggle('on', showFormulas);
  // stats
  var sh = SH(), n = 0, sum = 0, cnt = 0, mn = Infinity, mx = -Infinity;
  if (multi && (s.r2 - s.r1 + 1) * (s.c2 - s.c1 + 1) < 200000) { var u = book.usedBounds(si()); for (var r = s.r1; r <= Math.min(s.r2, u.r); r++) for (var c = s.c1; c <= Math.min(s.c2, u.c); c++) { var x = sh.cells[EN.key(r, c)]; if (!x) continue; var v = book.evalCell(si(), r, c); if (v === '' || v === null || v === undefined) continue; cnt++; if (typeof v === 'number') { n++; sum += v; mn = Math.min(mn, v); mx = Math.max(mx, v); } } }
  $('stat').textContent = n ? 'Sum ' + fmtN(sum) + '   Average ' + fmtN(sum / n) + '   Count ' + cnt + '   Min ' + fmtN(mn) + '   Max ' + fmtN(mx) : multi && cnt ? 'Count ' + cnt : '';
}
function fmtN(v) { return (Math.round(v * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 }); }
$('namebox').addEventListener('keydown', function (e) {
  if (e.key !== 'Enter') { if (e.key === 'Escape') { $('namebox').blur(); syncUI(); } return; } e.preventDefault(); var t = $('namebox').value.trim().replace(/\$/g, ''), R = rangeFromText(t);
  if (R && /^[A-Za-z]{1,3}\d+(:[A-Za-z]{1,3}\d+)?$/.test(t)) { setSel(R.r1, R.c1, R.r2, R.c2); scrollIntoView(R.r1, R.c1); }
  else if (/^[A-Za-z]{1,3}:[A-Za-z]{1,3}$/.test(t)) { var p = t.split(':'); setSel(0, EN.colIndex(p[0].toUpperCase()), geo.maxRows - 1, EN.colIndex(p[1].toUpperCase())); }
  else toast('Type a cell like B7 or a range like A1:C5.', true); scroller.focus();
});
/* ---------- toolbar wiring ---------- */
Array.prototype.forEach.call(document.querySelectorAll('[data-fmt]'), function (b) { b.onclick = function () { toggleFmt(b.dataset.fmt); scroller.focus(); }; });
Array.prototype.forEach.call(document.querySelectorAll('[data-al]'), function (b) { b.onclick = function () { setAlign(b.dataset.al); scroller.focus(); }; });
$('f-font').onchange = function () { applyStyle({ font: this.value === 'Arial' ? null : this.value }); scroller.focus(); };
$('f-size').onchange = function () { applyStyle({ size: +this.value === 11 ? null : +this.value }); scroller.focus(); };
$('c-text').oninput = function () { applyStyle({ color: this.value }); }; $('c-fill').oninput = function () { applyStyle({ bg: this.value }); };
$('f-border').onchange = function () { if (this.value) setBorders(this.value); this.value = ''; scroller.focus(); };
$('f-va').onchange = function () { applyStyle({ va: this.value || null }); scroller.focus(); };
$('b-wrap').onclick = function () { toggleFmt('wrap'); scroller.focus(); }; $('b-merge').onclick = mergeSel;
$('f-nf').onchange = function () { setNF(this.value); scroller.focus(); };
$('b-dec-').onclick = function () { decimals(-1); }; $('b-dec+').onclick = function () { decimals(1); };
$('b-sum').onclick = autoSum; $('f-clear').onchange = function () { if (this.value) clearSel(this.value); this.value = ''; scroller.focus(); };
$('undo-btn').onclick = undo; $('redo-btn').onclick = redo;
$('i-rowa').onclick = function () { insertRC('r', false); }; $('i-rowb').onclick = function () { insertRC('r', true); }; $('i-coll').onclick = function () { insertRC('c', false); }; $('i-colr').onclick = function () { insertRC('c', true); };
$('d-row').onclick = function () { deleteRC('r'); }; $('d-col').onclick = function () { deleteRC('c'); };
$('i-chart').onclick = insertChart; $('i-sheet').onclick = addSheet;
$('i-date').onclick = function () { var d = new Date(); snap(); book.setRaw(si(), act.r, act.c, (d.getMonth() + 1) + '/' + d.getDate() + '/' + d.getFullYear()); changed(); };
$('i-func').onclick = function () {
  var names = Object.keys(EN.FUNCTIONS || {}).sort();
  openSide('Functions', '<input type="text" id="fnq" placeholder="Search functions" autocomplete="off"><div class="fnlist" id="fnl"></div>');
  function draw() { var q = $('fnq').value.toUpperCase(); $('fnl').innerHTML = names.filter(function (n) { return !q || n.indexOf(q) >= 0; }).slice(0, 150).map(function (n) { return '<button type="button" data-fn="' + n + '">' + n + '</button>'; }).join(''); }
  draw(); $('fnq').oninput = draw; $('fnq').focus();
  $('fnl').onclick = function (e) { var b = e.target.closest('[data-fn]'); if (!b) return; beginEdit(act.r, act.c, '=' + b.dataset.fn + '('); closeSide(); };
};
$('s-asc').onclick = function () { sortSel(1); }; $('s-desc').onclick = function () { sortSel(-1); }; $('d-find').onclick = openFind; $('d-dedupe').onclick = dedupe; $('d-trim').onclick = trimSel;
$('d-csv').onclick = function () { download(new Blob([XF.bookToCsv(book, si())], { type: 'text/csv;charset=utf-8' }), fileBase() + '.csv'); toast('Saved ' + fileBase() + '.csv (this sheet only)'); };
$('v-frz').onclick = function () { setFreeze(act.r, act.c); toast(act.r || act.c ? 'Frozen above and left of ' + EN.addr(act.r, act.c) : 'Nothing to freeze, pick a cell below or right of the part to keep.'); };
$('v-frz-r').onclick = function () { setFreeze(1, frozen().c); }; $('v-frz-c').onclick = function () { setFreeze(frozen().r, 1); }; $('v-unfrz').onclick = function () { setFreeze(0, 0); };
$('v-grid').onclick = function () { snap(); SH().grid = SH().grid === false; changed(); };
$('v-formulas').onclick = function () { showFormulas = !showFormulas; syncUI(); requestDraw(); };
$('v-zoom').onchange = function () { setZoom(+this.value); };
function showTab(t) {
  if (t === 'file') { openStart('create'); return; }
  Array.prototype.forEach.call(document.querySelectorAll('#tabs [data-tab]'), function (b) { b.setAttribute('aria-selected', String(b.dataset.tab === t)); });
  Array.prototype.forEach.call(document.querySelectorAll('.tools'), function (p) { p.hidden = p.dataset.panel !== t; }); setTimeout(function () { sizeCanvas(); requestDraw(); }, 0);
}
$('tabs').addEventListener('click', function (e) { var b = e.target.closest('[data-tab]'); if (b) showTab(b.dataset.tab); });
window.addEventListener('resize', function () { sizeCanvas(); requestDraw(); });
if (window.ResizeObserver) new ResizeObserver(function () { sizeCanvas(); requestDraw(); }).observe(scroller);

/* ---------- document state / save ---------- */
var saveT, draftT, openSeq = 0, tplMode = false, tplCache = null, XL_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', ODS_MIME = 'application/vnd.oasis.opendocument.spreadsheet';
function parseBody(b) { if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { return null; } } return b && b.sheets ? b : null; }
function bodyJson() { var o = book.toJSON(); o.active = si(); return JSON.stringify(o); }
function isBlankBook() { return book.sheets.length === 1 && !Object.keys(book.sheets[0].cells).length && !(book.sheets[0].charts || []).length; }
function previewText() { var out = [], sh = book.sheets[0], ks = Object.keys(sh.cells).sort(function (a, b) { var p = a.split('_'), q = b.split('_'); return p[0] - q[0] || p[1] - q[1]; }); for (var i = 0; i < ks.length && out.join(' \u00b7 ').length < 160; i++) { var p = ks[i].split('_'), t = book.display(0, +p[0], +p[1]); if (t) out.push(t); } return out.join(' \u00b7 ').slice(0, 160); }
function draftKey() { return 'wz-sheets-draft:' + (cur.id || 'local'); }
function writeDraft() { LS.set(draftKey(), JSON.stringify({ t: Date.now(), title: titleEl.value, body: bodyJson() })); }
function markDirty() {
  cur.dirty = true; clearTimeout(draftT); draftT = setTimeout(writeDraft, 500); clearTimeout(saveT);
  if (!signedIn) { setStatus('Not signed in \u00b7 kept on this device only', 'warn'); return; }
  setStatus('Unsaved changes\u2026'); saveT = setTimeout(save, 1500);
}
function save(force) {
  if (!signedIn || cur.saving) { if (cur.saving) { clearTimeout(saveT); saveT = setTimeout(save, 800); } return Promise.resolve(); }
  if (!cur.dirty && !force) return Promise.resolve();
  if (!cur.id && isBlankBook() && (titleEl.value === 'Untitled spreadsheet' || !titleEl.value.trim())) { cur.dirty = false; setStatus('Ready'); return Promise.resolve(); }
  cur.saving = true; setStatus('Saving\u2026');
  var body = bodyJson(), title = titleEl.value.trim() || 'Untitled spreadsheet', prev = previewText();
  var req = cur.id ? api('/api/studio/docs/' + cur.id, { method: 'PUT', json: { kind: 'sheet', title: title, body: body, preview: prev, base: cur.base, force: force === 'force' } }) : api('/api/studio/docs', { method: 'POST', json: { kind: 'sheet', title: title, body: body, preview: prev } });
  return req.then(function (r) {
    cur.saving = false;
    if (r.ok) {
      if (!cur.id) { LS.del('wz-sheets-draft:local'); cur.id = r.data.id; history.replaceState(null, '', '#' + cur.id); LS.set('wz-sheets-last', cur.id); }
      cur.base = r.data.updated; cur.dirty = bodyJson() !== body || (titleEl.value.trim() !== title && !!titleEl.value.trim()); LS.del(draftKey());
      setStatus(cur.dirty ? 'Unsaved changes\u2026' : 'Saved to your account'); if (cur.dirty) { clearTimeout(saveT); saveT = setTimeout(save, 900); } if (!$('drawer').hidden) loadList();
    } else if (r.status === 409) { setStatus('Changed somewhere else', 'bad'); banner('This sheet was changed in another tab or on another device. <button id="cf-load">Load the newer version</button> <button id="cf-keep">Keep mine</button>'); $('cf-load').onclick = function () { cur.dirty = false; LS.del(draftKey()); openDoc(cur.id); }; $('cf-keep').onclick = function () { banner(null); save('force'); }; }
    else if (r.status === 401) { signedIn = false; setStatus('Signed out \u00b7 kept on this device only', 'bad'); banner('You were signed out. Your work is kept on this device. <a href="https://wizardecosystem.dev/" target="_blank" rel="noopener">Sign in</a> again, then keep editing.'); }
    else if (r.status === 0) { setStatus('Offline \u00b7 kept on this device', 'warn'); clearTimeout(saveT); saveT = setTimeout(save, 8000); }
    else { setStatus(r.data.error || 'Could not save', 'bad'); toast(r.data.error || 'Could not save to your account.', true); }
  });
}
function flush() { clearTimeout(saveT); return cur.dirty ? save() : Promise.resolve(); }
function setBook(b, title, id, updated) {
  if (editing) { editing = null; edEl.hidden = true; }
  book = b; var a = Math.min(b.active || 0, b.sheets.length - 1); book.active = a < 0 || b.sheets[a].hidden ? Math.max(0, b.sheets.findIndex(function (s) { return !s.hidden; })) : a;
  hist = { undo: [], redo: [], bytes: 0 }; updUndo(); clearChartBoxes(); selChart = null; copyRect = null; anchor = { r: 0, c: 0 }; act = { r: 0, c: 0 }; geo.dirty = true; geo.maxRows = 300; scroller.scrollTop = 0; scroller.scrollLeft = 0;
  titleEl.value = title || 'Untitled spreadsheet'; document.title = titleEl.value + ' \u00b7 Wizard Sheets'; cur = { id: id || null, updated: updated || null, base: updated || null, dirty: false, saving: false };
  history.replaceState(null, '', id ? '#' + id : location.pathname + location.search);
  sizeCanvas(); renderTabs(); syncUI(); updateCharts(); requestDraw();
}
function newBook() { var o = { v: 1, styles: [{}], sheets: [{ name: 'Sheet1' }] }; return new EN.Book(o); }
function openDoc(id) {
  var seq = ++openSeq; setStatus('Opening\u2026');
  return api('/api/studio/docs/' + encodeURIComponent(id)).then(function (r) {
    if (seq !== openSeq) return;
    if (!r.ok) { setStatus(r.status === 404 ? 'That sheet no longer exists' : 'Could not open it', 'bad'); if (r.status === 404) newSheet(true); return; }
    var o = parseBody(r.data.body); if (!o) { setStatus('That file is not a spreadsheet', 'bad'); toast('That item is not a spreadsheet.', true); return; }
    setBook(new EN.Book(o), r.data.title, r.data.id, r.data.updated); book.active = Math.min(o.active || 0, book.sheets.length - 1); renderTabs(); requestDraw(); LS.set('wz-sheets-last', r.data.id); setStatus('Saved to your account');
    var d = LS.get('wz-sheets-draft:' + r.data.id), dr = null; try { dr = d && JSON.parse(d); } catch (e) {}
    if (dr && dr.t > r.data.updated * 1000 && dr.body && dr.body !== bodyJson()) {
      banner('Found newer changes on this device that were never saved. <button id="rc-y">Restore them</button> <button id="rc-n">Discard</button>');
      $('rc-y').onclick = function () { var o2 = parseBody(dr.body); if (o2) { var t = dr.title || titleEl.value, c0 = cur; setBook(new EN.Book(o2), t, c0.id, c0.updated); banner(null); markDirty(); } };
      $('rc-n').onclick = function () { LS.del('wz-sheets-draft:' + r.data.id); banner(null); };
    } else banner(null);
  });
}
function newSheet(silent) { return flush().then(function () { banner(null); setBook(newBook(), 'Untitled spreadsheet', null, null); setStatus(signedIn ? 'Ready' : 'Not signed in \u00b7 kept on this device only', signedIn ? '' : 'warn'); closeDrawer(); if (!silent) toast('New spreadsheet'); scroller.focus(); }); }
titleEl.addEventListener('input', function () { document.title = (titleEl.value || 'Untitled spreadsheet') + ' \u00b7 Wizard Sheets'; markDirty(); });
/* ---------- drawer ---------- */
function ago(t) { var s = Date.now() / 1000 - t; if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + ' min ago'; if (s < 86400) return Math.floor(s / 3600) + ' h ago'; return new Date(t * 1000).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }); }
function itemHtml(d, del) { return '<div class="ditem' + (d.id === cur.id ? ' cur' : '') + '" data-id="' + d.id + '" tabindex="0" role="button"><div><div class="t">' + esc(d.title) + '</div><div class="p">' + esc(d.preview || 'Empty spreadsheet') + '</div><div class="w">' + ago(d.updated) + '</div></div>' + (del ? '<button class="x" data-del="' + d.id + '" aria-label="Delete ' + esc(d.title) + '" title="Delete">&times;</button>' : '') + '</div>'; }
function loadList() {
  var box = $('dlist'); if (!signedIn) { box.innerHTML = '<div class="dempty">Sign in to keep your spreadsheets in your Wizard account and open them anywhere.<br><br><a class="btn gold" href="https://wizardecosystem.dev/" target="_blank" rel="noopener">Sign in</a></div>'; return; }
  api('/api/studio/docs?kind=sheet').then(function (r) { if (!r.ok) { box.innerHTML = '<div class="dempty">Could not load your spreadsheets.</div>'; return; } var l = r.data.docs || []; box.innerHTML = l.length ? l.map(function (d) { return itemHtml(d, true); }).join('') : '<div class="dempty">No spreadsheets yet. Start typing and it will appear here.</div>'; });
}
function openDrawer() { $('drawer').hidden = false; $('scrim').hidden = false; loadList(); } function closeDrawer() { $('drawer').hidden = true; $('scrim').hidden = true; }
$('docs-btn').onclick = openDrawer; $('drawer-x').onclick = closeDrawer; $('scrim').onclick = closeDrawer; $('new-btn').onclick = function () { closeDrawer(); openStart('create'); };
function delDoc(id, after) { if (!confirm('Delete this spreadsheet? This cannot be undone.')) return; api('/api/studio/docs/' + id, { method: 'DELETE' }).then(function (r) { if (r.ok) { LS.del('wz-sheets-draft:' + id); if (id === cur.id) { setBook(newBook(), 'Untitled spreadsheet', null, null); } toast('Spreadsheet deleted'); after(); } else toast(r.data.error || 'Could not delete', true); }); }
$('dlist').addEventListener('click', function (e) { var x = e.target.closest('[data-del]'); if (x) { e.stopPropagation(); delDoc(x.dataset.del, loadList); return; } var it = e.target.closest('.ditem'); if (it) { closeDrawer(); flush().then(function () { openDoc(it.dataset.id); }); } });
/* ---------- files ---------- */
function download(blob, name) { var url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 4000); }
function fileBase() { var n = (titleEl.value || 'Untitled spreadsheet').replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 80); return n || 'Untitled spreadsheet'; }
function exportAs(kind) {
  var base = fileBase(); if (editing) commitEdit(0, 0);
  try {
    if (kind === 'xlsx') return XF.writeXlsx(book).then(function (u8) { download(new Blob([u8], { type: XL_MIME }), base + '.xlsx'); toast('Saved ' + base + '.xlsx'); });
    if (kind === 'ods') return XF.writeOds(book).then(function (u8) { download(new Blob([u8], { type: ODS_MIME }), base + '.ods'); toast('Saved ' + base + '.ods'); });
    if (kind === 'csv') { download(new Blob([XF.bookToCsv(book, si())], { type: 'text/csv;charset=utf-8' }), base + '.csv'); return toast('Saved ' + base + '.csv (this sheet only)'); }
    if (kind === 'pdf') return printSheet();
  } catch (e) { toast('Could not save: ' + (e && e.message || e), true); }
}
function openFile(file) {
  if (file.size > 40 * 1024 * 1024) { toast('That file is too large (40 MB limit).', true); return; }
  setStatus('Opening ' + file.name + '\u2026');
  file.arrayBuffer().then(function (buf) { return XF.openBuffer(file.name, new Uint8Array(buf)); }).then(function (res) { return flush().then(function () {
    setBook(res.book, res.title, null, null); res.book.active = 0; cur.dirty = true; markDirty(); closeStart(); renderTabs(); updateCharts();
    var w = (res.warnings || []).filter(Boolean); toast(w.length ? 'Opened \u201c' + res.title + '\u201d. Note: ' + w.join(' ') : 'Opened \u201c' + res.title + '\u201d', false, w.length ? 8000 : 3500);
  }); }).catch(function (err) { setStatus('Ready'); var em = err && err.message ? err.message : ''; if (!em || /zip|central directory|end of data|signature/i.test(em)) em = 'This file looks damaged, or it is not really a spreadsheet.'; toast(em, true, 8000); });
}
$('file-in').onchange = function () { var f = this.files[0]; this.value = ''; if (f) openFile(f); };
document.addEventListener('dragover', function (e) { if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') >= 0) e.preventDefault(); });
document.addEventListener('drop', function (e) { if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) { e.preventDefault(); openFile(e.dataTransfer.files[0]); } });
function printSheet() {
  var sh = SH(), ub = book.usedBounds(si()), R = ub.r, C = ub.c; if (R < 0 || C < 0) { toast('This sheet is empty.', true); return; }
  var spans = {}, skip = {}; sh.merges.forEach(function (m) { var ps = m.split(':'), a = EN.parseAddr(ps[0]), b = EN.parseAddr(ps[1]); spans[EN.key(a.r, a.c)] = [b.r - a.r + 1, b.c - a.c + 1]; for (var r = a.r; r <= b.r; r++) for (var c = a.c; c <= b.c; c++) if (r !== a.r || c !== a.c) skip[EN.key(r, c)] = 1; });
  var h = '<table><colgroup>'; for (var c = 0; c <= C; c++) h += '<col style="width:' + colW(c) * 0.75 + 'pt">'; h += '</colgroup>';
  for (var r = 0; r <= R; r++) { if (rowH(r) === 0) continue; h += '<tr style="height:' + rowH(r) * 0.75 + 'pt">'; for (var c2 = 0; c2 <= C; c2++) { var k = EN.key(r, c2); if (skip[k] || colW(c2) === 0) continue; var x = sh.cells[k], st = x && x.s ? book.styles[x.s] || {} : {}, v = book.evalCell(si(), r, c2), t = x ? book.display(si(), r, c2) : '', sp = spans[k]; var al = st.al || (typeof v === 'number' ? 'right' : 'left'); var css = 'text-align:' + al + ';vertical-align:' + (st.va === 'top' ? 'top' : st.va === 'middle' ? 'middle' : 'bottom') + ';' + (st.b ? 'font-weight:bold;' : '') + (st.i ? 'font-style:italic;' : '') + (st.u || st.s ? 'text-decoration:' + (st.u ? 'underline ' : '') + (st.s ? 'line-through' : '') + ';' : '') + (st.color ? 'color:' + st.color + ';' : '') + (st.bg ? 'background:' + st.bg + ';' : '') + (st.size ? 'font-size:' + st.size + 'pt;' : '') + (st.font ? 'font-family:' + st.font + ';' : '') + (st.wrap ? 'white-space:normal;' : 'white-space:nowrap;'); if (st.bd) ['t', 'r', 'b', 'l'].forEach(function (e) { if (st.bd[e]) css += 'border-' + { t: 'top', r: 'right', b: 'bottom', l: 'left' }[e] + ':1px solid ' + st.bd[e] + ';'; }); h += '<td style="' + css + '"' + (sp ? ' rowspan="' + sp[0] + '" colspan="' + sp[1] + '"' : '') + '>' + esc(t) + '</td>'; } h += '</tr>'; }
  h += '</table>';
  var f = document.createElement('iframe'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'; document.body.appendChild(f); var d = f.contentWindow.document; d.open();
  d.write('<!doctype html><html><head><meta charset="utf-8"><title>' + esc(titleEl.value) + '</title><style>@page{margin:12mm}body{font:10pt Arial,sans-serif;margin:0}table{border-collapse:collapse}td{padding:2px 4px;overflow:hidden;' + (sh.grid !== false ? 'border:1px solid #ddd;' : '') + '}</style></head><body>' + h + '</body></html>'); d.close();
  setTimeout(function () { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { toast('Printing was blocked by the browser.', true); } setTimeout(function () { f.remove(); }, 60000); }, 250);
}
/* ---------- start screen + templates ---------- */
var T = window.WizSheetTemplates;
function loadTemplates(force) { if (tplCache && !force) return Promise.resolve(tplCache); return api('/api/studio/templates?kind=sheet').then(function (r) { tplCache = r.ok ? (r.data.templates || []) : []; return tplCache; }); }
function openStart(view) {
  flush(); if (editing) commitEdit(0, 0); $('start').hidden = false; closeSide();
  Array.prototype.forEach.call(document.querySelectorAll('#start .srail [data-s]'), function (b) { b.classList.toggle('on', b.dataset.s === view); });
  var m = $('smain'); if (view === 'create') renderCreate(m); else if (view === 'mine') renderMine(m); else if (view === 'save') renderSave(m);
}
function closeStart() { $('start').hidden = true; setTimeout(function () { if ($('start').hidden) { sizeCanvas(); requestDraw(); scroller.focus({ preventScroll: true }); } }, 0); }
$('start-close').onclick = closeStart;
$('start').querySelector('.srail').addEventListener('click', function (e) { var b = e.target.closest('[data-s]'); if (!b) return; var v = b.dataset.s; if (v === 'close') return closeStart(); if (v === 'open') { $('file-in').click(); return; } if (v === 'print') { closeStart(); return printSheet(); } if (v === 'tplpub') { closeStart(); return publishTpl(); } openStart(v); });
function tbook(t) { if (t._book) return t._book; try { t._book = t.build ? t.build() : new EN.Book(parseBody(t.body)); } catch (e) { t._book = null; } return t._book; }
function thumb(t) { var b = tbook(t); return '<div class="tthumb">' + (b ? '<img alt="" src="' + T.thumb(b) + '">' : '') + '</div>'; }
function renderCreate(m) {
  m.innerHTML = '<h1>What shall we <em>count</em>?</h1><div class="sub">Start with an empty grid, pick a template, or open a file from your device.</div><div class="cards"><button class="bigact" data-a="blank"><b>Blank spreadsheet</b><span>Rows, columns, and you</span></button><button class="bigact" data-a="open"><b>Open a file</b><span>.xlsx, .ods or .csv from your device</span></button>' + (LS.get('wz-sheets-draft:local') && !signedIn ? '<button class="bigact" data-a="draft"><b>Continue your draft</b><span>Kept on this device</span></button>' : '') + '</div><div id="recent-box"></div><h2>Templates</h2><div class="chips" id="tchips"></div><div class="tgrid" id="tgrid"></div>';
  var cat = 'All', q = '', all = [];
  function draw() {
    $('tchips').innerHTML = ['All'].concat(T.categories).map(function (c) { return '<button class="chip' + (c === cat ? ' on' : '') + '" data-c="' + esc(c) + '">' + esc(c) + '</button>'; }).join('') + '<input type="text" id="tq" placeholder="Search templates" value="' + esc(q) + '" aria-label="Search templates">';
    var list = all.filter(function (t) { return (cat === 'All' || t.category === cat) && (!q || (t.name + ' ' + (t.description || '') + ' ' + (t.author || '')).toLowerCase().indexOf(q) >= 0); });
    $('tgrid').innerHTML = '<button class="tcard plus" data-a="newtpl"><div class="tthumb">+ Create<br>Template</div><div class="tn">Share your own</div><div class="td">Build a sheet, then publish it for everyone.</div></button>' + list.map(function (t) { return '<button class="tcard" data-t="' + esc(t.id) + '">' + thumb(t) + '<div class="tn">' + esc(t.name) + '</div><div class="td">' + esc(t.description || '') + '</div>' + (t.builtin ? '' : '<span class="tb">by ' + esc(t.author || 'a wizard') + '</span>' + (t.mine ? ' <span class="tdel" data-del="' + esc(t.id) + '" role="button" tabindex="0">Delete</span>' : '')) + '</button>'; }).join('');
    var qi = $('tq'); if (qi && q) { qi.focus(); qi.setSelectionRange(q.length, q.length); }
  }
  function load() { all = T.list.concat((tplCache || []).map(function (t) { return Object.assign({}, t, { category: t.category || 'Other' }); })); draw(); }
  load(); loadTemplates().then(function () { if (!$('start').hidden) load(); });
  m.onclick = function (e) {
    var c = e.target.closest('[data-c]'); if (c) { cat = c.dataset.c; draw(); return; }
    var d = e.target.closest('[data-del]'); if (d) { e.stopPropagation(); if (confirm('Delete this template for everyone?')) api('/api/studio/templates/' + d.dataset.del, { method: 'DELETE' }).then(function (r) { if (r.ok) { toast('Template deleted'); loadTemplates(true).then(load); } else toast(r.data.error || 'Could not delete', true); }); return; }
    var a = e.target.closest('[data-a]'); if (a) { var v = a.dataset.a; if (v === 'blank') return useTemplate(T.list[0]); if (v === 'open') return $('file-in').click(); if (v === 'draft') { var dr = null; try { dr = JSON.parse(LS.get('wz-sheets-draft:local')); } catch (x) {} var o = dr && parseBody(dr.body); if (o) { setBook(new EN.Book(o), dr.title, null, null); book.active = Math.min(o.active || 0, book.sheets.length - 1); renderTabs(); closeStart(); } return; } if (v === 'newtpl') return startTplMode(); }
    var t = e.target.closest('[data-t]'); if (t) { var tpl = all.filter(function (x) { return x.id === t.dataset.t; })[0]; if (tpl) useTemplate(tpl); return; }
    var r = e.target.closest('.ditem'); if (r) { closeStart(); openDoc(r.dataset.id); }
  };
  m.oninput = function (e) { if (e.target.id === 'tq') { q = e.target.value.trim().toLowerCase(); draw(); } };
  if (signedIn) api('/api/studio/docs?kind=sheet').then(function (r) { var l = r.ok ? (r.data.docs || []).slice(0, 6) : []; if (!l.length || $('start').hidden) return; $('recent-box').innerHTML = '<h2>Recent</h2><div class="recent">' + l.map(function (d) { return itemHtml(d, false); }).join('') + '</div>'; });
}
function useTemplate(t) {
  function go(b) { return flush().then(function () { banner(null); tplMode = false; $('tplchip').hidden = true; setBook(b, t.id === 'b-blank' ? 'Untitled spreadsheet' : t.name, null, null); LS.del('wz-sheets-draft:local'); if (t.id !== 'b-blank') { cur.dirty = true; markDirty(); } setStatus(signedIn ? (t.id === 'b-blank' ? 'Ready' : 'Unsaved changes\u2026') : 'Not signed in \u00b7 kept on this device only', signedIn ? '' : 'warn'); closeStart(); closeDrawer(); }); }
  if (t.build) return go(t.build());
  api('/api/studio/templates/' + encodeURIComponent(t.id)).then(function (r) { if (!r.ok) { toast(r.data.error || 'Could not open that template.', true); return; } var o = parseBody(r.data.body); if (!o) { toast('That template is damaged.', true); return; } var b = new EN.Book(o); b.active = Math.min(o.active || 0, b.sheets.length - 1); go(b); });
}
function startTplMode() { if (!signedIn) { toast('Sign in to share templates.', true); return; } flush().then(function () { setBook(newBook(), 'My template', null, null); tplMode = true; $('tplchip').hidden = false; closeStart(); toast('Build your sheet, then press \u201cPublish template\u201d.', false, 6500); }); }
function publishTpl() {
  if (!signedIn) { toast('Sign in to share templates.', true); return; } if (isBlankBook()) { toast('Add some content first. A template needs something to start from.', true); return; }
  var opts = T.categories.map(function (c) { return '<option>' + esc(c) + '</option>'; }).join('');
  ask('Publish as template', '<p>Everyone using Wizard Studio will be able to see and use this template. Remove any private details first.</p><label for="tn">Name</label><input type="text" id="tn" name="name" maxlength="80" value="' + esc(titleEl.value === 'Untitled spreadsheet' ? '' : titleEl.value) + '"><label for="td">Short description</label><input type="text" id="td" name="description" maxlength="200"><label for="tc2">Category</label><select name="category" id="tc2">' + opts + '</select>', 'Publish', '#tn').then(function (v) {
    if (!v) return; if (!v.name.trim()) { toast('Give the template a name.', true); return; }
    api('/api/studio/templates', { method: 'POST', json: { kind: 'sheet', name: v.name.trim(), description: v.description.trim(), category: v.category, body: bodyJson() } }).then(function (r) { if (!r.ok) { toast(r.data.error || 'Could not publish.', true, 6000); return; } toast('Published. Everyone can use \u201c' + v.name.trim() + '\u201d now.'); tplMode = false; $('tplchip').hidden = true; tplCache = null; loadTemplates(true); });
  });
}
$('tpl-pub').onclick = publishTpl;
function renderMine(m) {
  m.innerHTML = '<h1>My <em>spreadsheets</em></h1><div class="sub">Saved in your Wizard account.</div><div class="recent" id="mine-l"></div>'; var box = $('mine-l');
  if (!signedIn) { box.innerHTML = '<div class="dempty">Sign in to keep spreadsheets in your account. <a class="btn gold" href="https://wizardecosystem.dev/" target="_blank" rel="noopener">Sign in</a></div>'; return; }
  api('/api/studio/docs?kind=sheet').then(function (r) { var l = r.ok ? (r.data.docs || []) : []; box.innerHTML = l.length ? l.map(function (d) { return itemHtml(d, true); }).join('') : '<div class="dempty">No spreadsheets yet.</div>'; });
  m.onclick = function (e) { var x = e.target.closest('[data-del]'); if (x) { e.stopPropagation(); delDoc(x.dataset.del, function () { renderMine(m); }); return; } var it = e.target.closest('.ditem'); if (it) { closeStart(); openDoc(it.dataset.id); } };
}
function renderSave(m) {
  m.innerHTML = '<h1>Save a <em>copy</em></h1><div class="sub">To a file on your device. Your sheet is also kept in your account while you are signed in.</div><div class="cards"><button class="bigact" data-f="xlsx"><b>Excel workbook &middot; .xlsx</b><span>The usual choice. Opens everywhere. (Ctrl+S)</span></button><button class="bigact" data-f="ods"><b>OpenDocument &middot; .ods</b><span>The open standard. LibreOffice and friends.</span></button><button class="bigact" data-f="csv"><b>Plain table &middot; .csv</b><span>The current sheet, values only</span></button><button class="bigact" data-f="pdf"><b>PDF / Print</b><span>Opens the print window. Choose &ldquo;Save as PDF&rdquo;.</span></button></div><p class="sub" style="margin-top:18px">Charts are saved into .xlsx and .ods files too (bar, line and pie). .csv keeps the data only.</p>';
  m.onclick = function (e) { var b = e.target.closest('[data-f]'); if (b) { closeStart(); exportAs(b.dataset.f); } };
}
/* ---------- palette ---------- */
var CMDS = [['New spreadsheet', 'File', function () { openStart('create'); }], ['Templates', 'File', function () { openStart('create'); }], ['Open a file', 'File', function () { $('file-in').click(); }], ['My spreadsheets', 'File', function () { openStart('mine'); }], ['Save to device (.xlsx)', 'Ctrl+S', function () { exportAs('xlsx'); }], ['Save as .ods', 'File', function () { exportAs('ods'); }], ['Save as .csv', 'File', function () { exportAs('csv'); }], ['Print / Save as PDF', 'Ctrl+P', printSheet], ['Publish as template', 'File', publishTpl],
  ['Bold', 'Home', function () { toggleFmt('b'); }], ['Merge cells', 'Home', mergeSel], ['Wrap text', 'Home', function () { toggleFmt('wrap'); }], ['AutoSum', 'Home', autoSum], ['Format as currency', 'Home', function () { setNF('$#,##0.00'); }], ['Format as percent', 'Home', function () { setNF('0%'); }], ['Format as date', 'Home', function () { setNF('m/d/yyyy'); }],
  ['Insert chart', 'Insert', insertChart], ['Insert function', 'Insert', function () { $('i-func').click(); }], ['Insert row above', 'Insert', function () { insertRC('r', false); }], ['Insert column left', 'Insert', function () { insertRC('c', false); }], ['New sheet', 'Insert', addSheet],
  ['Sort A to Z', 'Data', function () { sortSel(1); }], ['Sort Z to A', 'Data', function () { sortSel(-1); }], ['Find & replace', 'Ctrl+F', openFind], ['Remove duplicates', 'Data', dedupe], ['Tidy spaces', 'Data', trimSel],
  ['Freeze top row', 'View', function () { setFreeze(1, frozen().c); }], ['Freeze first column', 'View', function () { setFreeze(frozen().r, 1); }], ['Freeze here', 'View', function () { $('v-frz').click(); }], ['Unfreeze', 'View', function () { setFreeze(0, 0); }], ['Toggle gridlines', 'View', function () { $('v-grid').click(); }], ['Show formulas', 'View', function () { $('v-formulas').click(); }],
  ['Home tab', 'Tabs', function () { showTab('home'); }], ['Insert tab', 'Tabs', function () { showTab('insert'); }], ['Data tab', 'Tabs', function () { showTab('data'); }], ['View tab', 'Tabs', function () { showTab('view'); }]];
var palSel = 0, palList = [];
function palDraw() { var q = $('pal-in').value.trim().toLowerCase(); palList = CMDS.filter(function (c) { return !q || (c[0] + ' ' + c[1]).toLowerCase().indexOf(q) >= 0; }); palSel = Math.min(palSel, Math.max(0, palList.length - 1)); $('pal-list').innerHTML = palList.map(function (c, i) { return '<button type="button" role="option" data-i="' + i + '" class="' + (i === palSel ? 'on' : '') + '">' + esc(c[0]) + '<span>' + esc(c[1]) + '</span></button>'; }).join('') || '<div class="dempty">Nothing like that here.</div>'; }
function openPal() { $('pal').hidden = false; $('pal-in').value = ''; palSel = 0; palDraw(); $('pal-in').focus(); } function closePal() { $('pal').hidden = true; scroller.focus({ preventScroll: true }); }
function palRun(i) { var c = palList[i]; closePal(); if (c) setTimeout(c[2], 10); }
$('pal-btn').onclick = openPal; $('pal-in').oninput = function () { palSel = 0; palDraw(); }; $('pal-list').onclick = function (e) { var b = e.target.closest('[data-i]'); if (b) palRun(+b.dataset.i); }; $('pal').onclick = function (e) { if (e.target === $('pal')) closePal(); };
$('pal-in').onkeydown = function (e) { if (e.key === 'ArrowDown') { e.preventDefault(); palSel = Math.min(palList.length - 1, palSel + 1); palDraw(); } else if (e.key === 'ArrowUp') { e.preventDefault(); palSel = Math.max(0, palSel - 1); palDraw(); } else if (e.key === 'Enter') { e.preventDefault(); palRun(palSel); } else if (e.key === 'Escape') closePal(); };
/* ---------- shortcuts / lifecycle ---------- */
$('save-btn').onclick = function () { flush(); exportAs('xlsx'); };
document.addEventListener('keydown', function (e) {
  var mod = e.ctrlKey || e.metaKey, k = (e.key || '').toLowerCase();
  if (mod && k === 's') { e.preventDefault(); flush(); exportAs('xlsx'); } else if (mod && k === 'p') { e.preventDefault(); printSheet(); } else if (mod && k === '/') { e.preventDefault(); openPal(); } else if (mod && k === 'o') { e.preventDefault(); $('file-in').click(); }
  else if (e.key === 'Escape') { if (!$('pal').hidden) closePal(); else if (!$('ctx').hidden) hideCtx(); else if (!$('side').hidden) closeSide(); else if (!$('start').hidden && $('modal').hidden) closeStart(); else if (!$('drawer').hidden) closeDrawer(); }
  else if ((e.key === 'Delete' || e.key === 'Backspace') && selChart && document.activeElement === scroller) { e.preventDefault(); var b = chartBoxes[selChart]; if (b) b.box.querySelector('.cx').click(); }
}, true);
window.addEventListener('beforeunload', function (e) { if (cur.dirty) { writeDraft(); e.preventDefault(); e.returnValue = ''; } });
document.addEventListener('visibilitychange', function () { if (document.hidden && cur.dirty) { writeDraft(); flush(); } });
window.addEventListener('online', function () { if (cur.dirty) save(); });
window.addEventListener('hashchange', function () { var id = location.hash.slice(1); if (id && id !== cur.id) flush().then(function () { openDoc(id); }); });
/* ---------- boot ---------- */
book = newBook(); book.active = 0; updUndo(); renderTabs(); sizeCanvas(); syncUI(); requestDraw();
window.__wiz = { get book() { return book; }, setSel: setSel, beginEdit: beginEdit, commitEdit: commitEdit, snap: snap, changed: changed };
checkAuth().then(function () {
  $('acct') && ($('acct').textContent = signedIn ? 'Signed in' : 'Not signed in');
  var id = location.hash.slice(1) || null;
  if (!signedIn) { setStatus('Not signed in \u00b7 kept on this device only', 'warn'); banner('You are not signed in, so spreadsheets stay on this device. <a href="https://wizardecosystem.dev/" target="_blank" rel="noopener">Sign in</a> to save them to your account. You can still save files to your device.'); }
  if (id && /^[0-9a-f]{32}$/.test(id) && signedIn) return openDoc(id);
  setStatus(signedIn ? 'Ready' : 'Not signed in \u00b7 kept on this device only', signedIn ? '' : 'warn'); openStart('create');
});
})();
