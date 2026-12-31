/* Wizard Slides - editor */
(function () {
'use strict';
var API = 'https://arnav0928.pythonanywhere.com';
var $ = function (id) { return document.getElementById(id); };
var DF = window.WizDeckFormats, TP = window.WizSlideTemplates;
var titleEl = $('title'), statusEl = $('status');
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
var deck = TP.newDeck('night'), cur = { id: null, updated: null, base: null, dirty: false, saving: false };
var si = 0, sel = [], Zm = 'fit', Z = 0.6, editing = null, clip = null, hist = { undo: [], redo: [] }, showNotes = true, showRail = true;
var FONTS = ['Arial', 'Georgia', 'Times New Roman', 'Verdana', 'Trebuchet MS', 'Courier New', 'DM Sans', 'Cormorant Garamond'];
function SL() { return deck.slides[si]; }
function byId(id) { var els = SL().els; for (var i = 0; i < els.length; i++) if (els[i].id === id) return els[i]; return null; }
function selEls() { return sel.map(byId).filter(Boolean); }
function clone(o) { if (Array.isArray(o)) return o.map(clone); if (o && typeof o === 'object') { var r = {}; for (var k in o) r[k] = clone(o[k]); return r; } return o; }

/* ---------- rendering ---------- */
var PX = 96 / 72;
function fam(f) { return "'" + String(f).replace(/'/g, '') + "', Arial, sans-serif"; }
function runCss(r, el) {
  var s = ''; if (r.f && r.f !== el.f) s += 'font-family:' + fam(r.f) + ';'; if (r.sz && r.sz !== el.sz) s += 'font-size:' + (r.sz * PX) + 'px;'; if (r.c && r.c !== el.c) s += 'color:' + r.c + ';';
  if (r.b !== undefined && !!r.b !== !!el.b) s += 'font-weight:' + (r.b ? 700 : 400) + ';'; if (r.i !== undefined && !!r.i !== !!el.i) s += 'font-style:' + (r.i ? 'italic' : 'normal') + ';';
  var td = []; if (r.u && !el.u) td.push('underline'); if (r.s && !el.s) td.push('line-through'); if (td.length) s += 'text-decoration:' + td.join(' ') + ';'; return s;
}
function textHtml(el) {
  var paras = el.text && el.text.paras ? el.text.paras : [], allB = paras.length && paras.every(function (p) { return p.bullet; }), out = '';
  paras.forEach(function (p) {
    var inner = (p.runs || []).map(function (r) { if (r.t === '\n') return '<br>'; var css = runCss(r, el); return css ? '<span style="' + css + '">' + esc(r.t) + '</span>' : esc(r.t); }).join('');
    out += '<div' + (!allB && p.bullet ? ' class="b"' : '') + (p.al && p.al !== el.al ? ' style="text-align:' + ({ l: 'left', c: 'center', r: 'right', j: 'justify' }[p.al]) + '"' : '') + (p.lvl ? ' data-l="' + p.lvl + '"' : '') + '>' + (inner || '<br>') + '</div>';
  });
  return { html: out || '<div><br></div>', allB: !!allB, empty: !paras.some(function (p) { return (p.runs || []).some(function (r) { return r.t; }); }) };
}
function svgShape(el) {
  var w = Math.max(1, el.w), h = Math.max(1, el.h), lw = el.ln && el.lw > 0 ? el.lw : 0, o = lw / 2, fill = el.fill ? el.fill : 'none', st = lw ? ' stroke="' + el.ln + '" stroke-width="' + lw + '" stroke-linejoin="round"' + (el.dash ? ' stroke-dasharray="' + lw * 3 + ' ' + lw * 2 + '"' : '') : '', op = el.op !== undefined && el.op < 1 ? ' fill-opacity="' + el.op + '"' : '', body = '', f = ' fill="' + fill + '"' + op + st;
  var iw = w - lw, ih = h - lw, k = el.shape || 'rect';
  function poly(pts) { return '<polygon points="' + pts.map(function (p) { return (o + p[0] * iw).toFixed(1) + ',' + (o + p[1] * ih).toFixed(1); }).join(' ') + '"' + f + '/>'; }
  if (k === 'rect') body = '<rect x="' + o + '" y="' + o + '" width="' + iw + '" height="' + ih + '"' + f + '/>';
  else if (k === 'round') { var rr = Math.min(iw, ih) * 0.18; body = '<rect x="' + o + '" y="' + o + '" width="' + iw + '" height="' + ih + '" rx="' + rr + '"' + f + '/>'; }
  else if (k === 'ellipse') body = '<ellipse cx="' + w / 2 + '" cy="' + h / 2 + '" rx="' + iw / 2 + '" ry="' + ih / 2 + '"' + f + '/>';
  else if (k === 'triangle') body = poly([[0.5, 0], [1, 1], [0, 1]]);
  else if (k === 'diamond') body = poly([[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]]);
  else if (k === 'hexagon') body = poly([[0.25, 0], [0.75, 0], [1, 0.5], [0.75, 1], [0.25, 1], [0, 0.5]]);
  else if (k === 'arrow') body = poly([[0, 0.3], [0.6, 0.3], [0.6, 0], [1, 0.5], [0.6, 1], [0.6, 0.7], [0, 0.7]]);
  else if (k === 'star') { var pts = []; for (var i = 0; i < 10; i++) { var a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 0.2 : 0.5; pts.push([0.5 + Math.cos(a) * r / 0.5 * 0.5 * 1.0, 0.5 + Math.sin(a) * r / 0.5 * 0.5 * 1.0]); } body = poly(pts); }
  else if (k === 'heart') body = '<path d="M' + w / 2 + ',' + h * 0.92 + ' C' + w * 0.05 + ',' + h * 0.55 + ' ' + w * 0.05 + ',' + h * 0.1 + ' ' + w * 0.3 + ',' + h * 0.1 + ' C' + w * 0.42 + ',' + h * 0.1 + ' ' + w / 2 + ',' + h * 0.22 + ' ' + w / 2 + ',' + h * 0.3 + ' C' + w / 2 + ',' + h * 0.22 + ' ' + w * 0.58 + ',' + h * 0.1 + ' ' + w * 0.7 + ',' + h * 0.1 + ' C' + w * 0.95 + ',' + h * 0.1 + ' ' + w * 0.95 + ',' + h * 0.55 + ' ' + w / 2 + ',' + h * 0.92 + ' Z"' + f + '/>';
  else if (k === 'speech') { var r2 = Math.min(iw, ih * 0.8) * 0.15, bh = ih * 0.8 + o; body = '<path d="M' + (o + r2) + ',' + o + ' H' + (w - o - r2) + ' Q' + (w - o) + ',' + o + ' ' + (w - o) + ',' + (o + r2) + ' V' + (bh - r2) + ' Q' + (w - o) + ',' + bh + ' ' + (w - o - r2) + ',' + bh + ' H' + w * 0.42 + ' L' + w * 0.2 + ',' + (h - o) + ' L' + w * 0.26 + ',' + bh + ' H' + (o + r2) + ' Q' + o + ',' + bh + ' ' + o + ',' + (bh - r2) + ' V' + (o + r2) + ' Q' + o + ',' + o + ' ' + (o + r2) + ',' + o + ' Z"' + f + '/>'; }
  else if (k === 'line') { var c = el.ln || '#000', lwd = el.lw || 3, x1 = el.flipH ? w : 0, x2 = el.flipH ? 0 : w, y1 = el.flipV ? h : 0, y2 = el.flipV ? 0 : h, ay = h < 12 ? 6 : 0; var ang = Math.atan2(y2 - y1, x2 - x1), hs = Math.max(10, lwd * 3.5); body = '<line x1="' + x1 + '" y1="' + (y1 + ay) + '" x2="' + x2 + '" y2="' + (y2 + ay) + '" stroke="' + c + '" stroke-width="' + lwd + '" stroke-linecap="round"' + (el.dash ? ' stroke-dasharray="' + lwd * 3 + ' ' + lwd * 2 + '"' : '') + '/>'; if (el.arrowEnd) body += '<polygon points="' + [[0, 0], [-hs, hs * 0.45], [-hs, -hs * 0.45]].map(function (p) { return (x2 + p[0] * Math.cos(ang) - p[1] * Math.sin(ang)).toFixed(1) + ',' + (y2 + ay + p[0] * Math.sin(ang) + p[1] * Math.cos(ang)).toFixed(1); }).join(' ') + '" fill="' + c + '"/>'; }
  else body = '<rect x="' + o + '" y="' + o + '" width="' + iw + '" height="' + ih + '"' + f + '/>';
  return '<svg width="' + w + '" height="' + (k === 'line' && h < 12 ? 12 : h) + '" viewBox="0 0 ' + w + ' ' + (k === 'line' && h < 12 ? 12 : h) + '" style="position:absolute;left:0;top:0;overflow:visible" aria-hidden="true">' + body + '</svg>';
}
function renderEl(el, ph) {
  var d = document.createElement('div'), isLine = el.shape === 'line', h = isLine && el.h < 12 ? 12 : el.h, y = isLine && el.h < 12 ? el.y - 6 : el.y;
  d.className = 'el ' + (el.k === 'text' ? 'text-el' : el.k); d.dataset.id = el.id; d.style.cssText = 'left:' + el.x + 'px;top:' + y + 'px;width:' + el.w + 'px;height:' + h + 'px;' + (el.rot ? 'transform:rotate(' + el.rot + 'deg);' : '');
  if (el.k === 'image') { var img = new Image(); img.src = el.src; img.draggable = false; img.alt = el.alt || ''; img.style.cssText = 'width:100%;height:100%;object-fit:fill;display:block;' + (el.shape === 'ellipse' ? 'border-radius:50%;' : el.shape === 'round' ? 'border-radius:' + Math.min(el.w, el.h) * 0.12 + 'px;' : '') + (el.ln && el.lw ? 'box-shadow:inset 0 0 0 ' + el.lw + 'px ' + el.ln + ';' : ''); d.appendChild(img); return d; }
  var html = ''; if (el.k !== 'text' || el.fill || (el.ln && el.lw)) html += svgShape(el); else if (isLine) html += svgShape(el);
  if (!isLine) {
    var t = textHtml(el), pad = el.pad === undefined ? 10 : el.pad, jc = el.va === 'm' ? 'center' : el.va === 'b' ? 'flex-end' : 'flex-start';
    var st = 'position:absolute;inset:0;padding:' + pad / 2 + 'px ' + pad + 'px;justify-content:' + jc + ';font-family:' + fam(el.f || 'Arial') + ';font-size:' + (el.sz || 18) * PX + 'px;color:' + (el.c || '#000') + ';text-align:' + ({ l: 'left', c: 'center', r: 'right', j: 'justify' }[el.al || 'l']) + ';line-height:' + (el.ls || 1.2) + ';' + (el.b ? 'font-weight:700;' : '') + (el.i ? 'font-style:italic;' : '') + ((el.u || el.s) ? 'text-decoration:' + (el.u ? 'underline ' : '') + (el.s ? 'line-through' : '') + ';' : '');
    html += '<div class="tx' + (t.allB ? ' bul' : '') + '" style="' + st + '"' + (ph && t.empty ? ' data-ph="' + (el.role === 'title' ? 'Click to add a title' : el.role === 'sub' ? 'Click to add a subtitle' : el.role === 'body' ? 'Click to add text' : 'Type here') + '"' : '') + '>' + t.html + '</div>'; if (ph && t.empty) d.classList.add('empty');
  }
  d.innerHTML = html; return d;
}
function renderSlide(slide, d, ph) { var s = document.createElement('div'); s.className = 'slide'; s.style.cssText = 'width:' + d.w + 'px;height:' + d.h + 'px;background:' + (slide.bg || '#fff') + ';'; (slide.els || []).forEach(function (el) { s.appendChild(renderEl(el, ph)); }); return s; }

/* ---------- stage ---------- */
var stageWrap = $('stagewrap'), stageBox = $('stagebox'), stage = $('stage');
function fitZoom() { var cw = stageWrap.clientWidth - 36, ch = stageWrap.clientHeight - 36; return Math.max(0.1, Math.min(cw / deck.w, ch / deck.h, 1.6)); }
function layoutStage() { Z = Zm === 'fit' ? fitZoom() : +Zm; stageBox.style.width = deck.w * Z + 'px'; stageBox.style.height = deck.h * Z + 'px'; stage.style.width = deck.w + 'px'; stage.style.height = deck.h + 'px'; stage.style.transform = 'scale(' + Z + ')'; }
var stageEls = {};
function drawStage() {
  if (editing) return;
  layoutStage(); var s = SL(); stage.innerHTML = ''; stage.style.background = s.bg || '#fff'; stageEls = {};
  s.els.forEach(function (el) { var d = renderEl(el, true); stage.appendChild(d); stageEls[el.id] = d; });
  paintSel(); $('slstat').textContent = 'Slide ' + (si + 1) + ' of ' + deck.slides.length; syncUI();
}
var HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
function paintSel() {
  Array.prototype.forEach.call(stage.querySelectorAll('.hdl,.abadge'), function (h) { h.remove(); });
  var ord = 0; SL().els.forEach(function (e) { if (e.anim && e.anim.t && e.anim.t !== 'none' && stageEls[e.id]) { ord++; var bd = document.createElement('div'); bd.className = 'abadge'; bd.textContent = ord; bd.title = 'Animation ' + ord; bd.style.cssText = 'transform:scale(' + 1 / Z + ');transform-origin:0 0;margin:' + (-12 / Z) + 'px 0 0 ' + (-12 / Z) + 'px'; stageEls[e.id].appendChild(bd); } });
  Object.keys(stageEls).forEach(function (id) { stageEls[id].classList.remove('sel', 'multi'); });
  sel = sel.filter(function (id) { return byId(id); });
  sel.forEach(function (id) {
    var d = stageEls[id], el = byId(id); if (!d) return; d.classList.add('sel'); if (sel.length > 1) d.classList.add('multi');
    if (sel.length === 1 && !editing) { var hs = el.shape === 'line' ? ['nw', 'se'] : HANDLES, w = el.w, h = d.offsetHeight; if (el.shape !== 'line' || true) { var rh = document.createElement('div'); rh.className = 'hdl rot'; rh.dataset.h = 'rot'; rh.title = 'Rotate (hold Shift for 15\u00b0 steps)'; rh.style.cssText = 'left:' + w / 2 + 'px;top:' + (-26 / Z) + 'px;transform:scale(' + 1 / Z + ');transform-origin:0 0;margin:' + (-6 / Z) + 'px 0 0 ' + (-6 / Z) + 'px;'; d.appendChild(rh); }
    hs.forEach(function (hd) { var x = /w/.test(hd) ? 0 : /e/.test(hd) ? w : w / 2, y = /n/.test(hd) ? 0 : /s/.test(hd) ? h : h / 2; var e = document.createElement('div'); e.className = 'hdl ' + hd; e.dataset.h = hd; e.style.cssText = 'left:' + x + 'px;top:' + y + 'px;transform:scale(' + 1 / Z + ');transform-origin:0 0;margin:' + (-6 / Z) + 'px 0 0 ' + (-6 / Z) + 'px;'; d.appendChild(e); }); }
  });
  syncUI();
}
function selectIds(ids) { sel = ids.slice(); paintSel(); }
/* thumbnails */
var thumbT;
function drawRail() {
  var rail = $('rail'), h = '';
  deck.slides.forEach(function (s, i) { h += '<div class="thumb' + (i === si ? ' on' : '') + '" data-i="' + i + '" draggable="true" tabindex="0" role="button" aria-label="Slide ' + (i + 1) + '"><span class="n">' + (i + 1) + '</span><div class="pv"></div></div>'; });
  h += '<button class="btn ghost radd" id="rail-add" type="button">+ New slide</button>'; rail.innerHTML = h;
  Array.prototype.forEach.call(rail.querySelectorAll('.pv'), function (pv, i) { pv.appendChild(miniSlide(deck.slides[i], pv.clientWidth || 148)); });
  var on = rail.querySelector('.thumb.on'); if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest' });
}
function miniSlide(slide, w) { var wrap = document.createElement('div'), s = renderSlide(slide, deck, false), k = w / deck.w; wrap.style.cssText = 'position:absolute;left:0;top:0;transform-origin:0 0;transform:scale(' + k + ')'; wrap.appendChild(s); return wrap; }
function refreshThumb(i) { var pv = $('rail').querySelectorAll('.pv')[i]; if (!pv) return; pv.innerHTML = ''; pv.appendChild(miniSlide(deck.slides[i], pv.clientWidth || 148)); }
function thumbSoon() { clearTimeout(thumbT); thumbT = setTimeout(function () { refreshThumb(si); }, 250); }
/* ---------- history / change ---------- */
function snapObj() { return { d: clone(deck), si: si }; }
var snaps = [], redos = [];
function snap() { snaps.push(snapObj()); if (snaps.length > 60) snaps.shift(); redos = []; updUndo(); }
function undo() { if (editing || !snaps.length) return; redos.push(snapObj()); var s = snaps.pop(); deck = s.d; si = Math.min(s.si, deck.slides.length - 1); sel = []; afterRestore(); }
function redo() { if (editing || !redos.length) return; snaps.push(snapObj()); var s = redos.pop(); deck = s.d; si = Math.min(s.si, deck.slides.length - 1); sel = []; afterRestore(); }
function afterRestore() { updUndo(); drawStage(); drawRail(); $('notes').value = SL().notes || ''; markDirty(); }
function updUndo() { $('undo-btn').disabled = !snaps.length; $('redo-btn').disabled = !redos.length; }
function changed(full) { drawStage(); thumbSoon(); markDirty(); if (full) drawRail(); }
function coords(e) { var r = stage.getBoundingClientRect(); return { x: (e.clientX - r.left) / Z, y: (e.clientY - r.top) / Z }; }

/* ---------- text editing ---------- */
function parseTx(tx, el) {
  var paras = [], curP = null; function newP(node) { curP = { runs: [] }; if (node && node.nodeType === 1) { if (node.classList.contains('b') || tx.classList.contains('bul')) curP.bullet = true; var ta = node.style.textAlign; if (ta && ta !== ({ l: 'left', c: 'center', r: 'right', j: 'justify' }[el.al || 'l'])) curP.al = { left: 'l', center: 'c', right: 'r', justify: 'j', start: 'l', end: 'r' }[ta] || 'l'; } else if (tx.classList.contains('bul')) curP.bullet = true; paras.push(curP); }
  function props(n) { var o = {}; for (var x = n; x && x !== tx; x = x.parentNode) { if (x.nodeType !== 1) continue; var t = x.tagName, s = x.style; if ((t === 'B' || t === 'STRONG' || s.fontWeight === 'bold' || +s.fontWeight >= 600) && o.b === undefined) o.b = true; if ((t === 'I' || t === 'EM' || s.fontStyle === 'italic') && o.i === undefined) o.i = true; var td = s.textDecorationLine || s.textDecoration || ''; if ((t === 'U' || /underline/.test(td)) && o.u === undefined) o.u = true; if ((t === 'S' || t === 'STRIKE' || /line-through/.test(td)) && o.s === undefined) o.s = true; if (s.color && o.c === undefined) o.c = cssHex(s.color); else if (t === 'FONT' && x.getAttribute('color') && o.c === undefined) o.c = cssHex(x.getAttribute('color')); if (s.fontSize && o.sz === undefined) o.sz = Math.round(parseFloat(s.fontSize) / PX * 10) / 10; if (s.fontFamily && o.f === undefined) o.f = s.fontFamily.split(',')[0].replace(/['"]/g, '').trim(); } return o; }
  function push(text, n) { if (!text) return; if (!curP) newP(null); var o = props(n), r = { t: text }; ['b', 'i', 'u', 's'].forEach(function (k) { if (o[k] && !el[k]) r[k] = true; }); if (o.c && o.c !== (el.c || '').toLowerCase()) r.c = o.c; if (o.sz && o.sz !== el.sz) r.sz = o.sz; if (o.f && o.f !== el.f) r.f = o.f; var last = curP.runs[curP.runs.length - 1]; if (last && last.t !== '\n' && JSON.stringify(Object.assign({}, last, { t: '' })) === JSON.stringify(Object.assign({}, r, { t: '' }))) last.t += text; else curP.runs.push(r); }
  function walk(n) { for (var c = n.firstChild; c; c = c.nextSibling) { if (c.nodeType === 3) push(c.nodeValue.replace(/\u200b/g, ''), c); else if (c.nodeType === 1) { if (c.tagName === 'BR') { if (c.parentNode === tx || (c.parentNode.tagName === 'DIV' && c.parentNode.parentNode === tx && c.parentNode.childNodes.length === 1)) { if (!curP) newP(null); } else push('\n', c); } else if (/^(DIV|P|LI)$/.test(c.tagName) && (c.parentNode === tx || /^(DIV|P)$/.test(c.parentNode.tagName) && c.parentNode.parentNode === tx)) { newP(c); walk(c); } else walk(c); } } }
  var blocks = Array.prototype.some.call(tx.childNodes, function (n) { return n.nodeType === 1 && /^(DIV|P)$/.test(n.tagName); });
  if (!blocks) { newP(null); walk(tx); } else walk(tx);
  paras.forEach(function (p) { if (p.runs.length && p.runs[p.runs.length - 1].t === '\n' && p.runs.length > 1) p.runs.pop(); });
  return paras.length ? paras : [{ runs: [] }];
}
function cssHex(c) { var m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(c); if (m) return '#' + [m[1], m[2], m[3]].map(function (v) { var x = (+v).toString(16); return x.length < 2 ? '0' + x : x; }).join(''); return /^#/.test(c) ? c.toLowerCase() : c; }
function beginEdit(id, endCaret) {
  var el = byId(id); if (!el || el.k === 'image' || el.shape === 'line') return; if (editing) commitEdit();
  snap(); var d = stageEls[id], tx = d && d.querySelector('.tx'); if (!tx) { snaps.pop(); return; }
  editing = { id: id, orig: JSON.stringify(el.text || null) }; sel = [id]; paintSel(); d.classList.add('editing'); d.classList.remove('empty'); if (el.k === 'text') d.style.overflow = 'visible';
  tx.removeAttribute('data-ph'); tx.contentEditable = 'true'; tx.spellcheck = true; try { document.execCommand('defaultParagraphSeparator', false, 'div'); document.execCommand('styleWithCSS', false, true); } catch (e) {} tx.focus();
  var r = document.createRange(); r.selectNodeContents(tx); if (!endCaret) { r.collapse(false); } var s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
  tx.addEventListener('keydown', editKeys); tx.addEventListener('blur', onEditBlur); tx.addEventListener('paste', pastePlain);
  syncUI();
}
function pastePlain(e) { e.preventDefault(); var t = (e.clipboardData || window.clipboardData).getData('text/plain'); document.execCommand('insertText', false, t); }
function editKeys(e) {
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); commitEdit(); stageWrap.focus(); }
  e.stopPropagation(); if ((e.ctrlKey || e.metaKey) && /^[bBiIuU]$/.test(e.key)) return;
  if ((e.ctrlKey || e.metaKey) && /^[sSpP/]$/.test(e.key)) { e.stopPropagation = function () {}; }
}
var commitLock = false;
function onEditBlur(e) { setTimeout(function () { if (!editing) return; var tx = e.target; if (document.activeElement === tx || tx.contains(document.activeElement)) return; commitEdit(); }, 0); }
function commitEdit() {
  if (!editing || commitLock) return; commitLock = true; var id = editing.id, el = byId(id), d = stageEls[id], tx = d && d.querySelector('.tx');
  if (el && tx) { var paras = parseTx(tx, el); var nt = { paras: paras }; var has = paras.some(function (p) { return p.runs.length; }); if (el.role === 'title' || el.role === 'body' || el.role === 'sub' || has || el.text) { el.text = nt; } if (has && tx.classList.contains('bul') === false && paras.every(function (p) { return p.bullet; })) { } }
  var changedText = el && JSON.stringify(el.text || null) !== editing.orig; if (!changedText) { snaps.pop(); updUndo(); }
  editing = null; commitLock = false; if (el && el.k === 'text' && !has_(el) && !el.role && !el.fill && !(el.ln && el.lw)) { var idx = SL().els.indexOf(el); if (idx >= 0) { if (changedText || true) SL().els.splice(idx, 1); sel = []; } }
  drawStage(); thumbSoon(); if (changedText) markDirty();
}
function has_(el) { return el.text && el.text.paras.some(function (p) { return p.runs.some(function (r) { return r.t; }); }); }
/* ---------- pointer interaction ---------- */
var drag = null, guides = [];
function clearGuides() { guides.forEach(function (g) { g.remove(); }); guides = []; }
function addGuide(v, x) { var g = document.createElement('div'); g.className = 'guide'; g.style.cssText = v ? 'left:' + x + 'px;top:0;width:' + 1 / Z + 'px;height:100%' : 'top:' + x + 'px;left:0;height:' + 1 / Z + 'px;width:100%'; stage.appendChild(g); guides.push(g); }
function snapMove(dx, dy, ids, start) {
  var others = SL().els.filter(function (e) { return ids.indexOf(e.id) < 0; }), vx = [0, deck.w / 2, deck.w], hy = [0, deck.h / 2, deck.h]; others.forEach(function (e) { vx.push(e.x, e.x + e.w / 2, e.x + e.w); hy.push(e.y, e.y + e.h / 2, e.y + e.h); });
  var b = { x: Infinity, y: Infinity, x2: -Infinity, y2: -Infinity }; ids.forEach(function (id) { var s = start[id]; b.x = Math.min(b.x, s.x + dx); b.y = Math.min(b.y, s.y + dy); b.x2 = Math.max(b.x2, s.x + s.w + dx); b.y2 = Math.max(b.y2, s.y + s.h + dy); });
  var th = 6 / Z, ox = 0, oy = 0, gx = null, gy = null, bx = [b.x, (b.x + b.x2) / 2, b.x2], by = [b.y, (b.y + b.y2) / 2, b.y2], best = th;
  bx.forEach(function (px) { vx.forEach(function (l) { var d = l - px; if (Math.abs(d) < best) { best = Math.abs(d); ox = d; gx = l; } }); }); best = th;
  by.forEach(function (py) { hy.forEach(function (l) { var d = l - py; if (Math.abs(d) < best) { best = Math.abs(d); oy = d; gy = l; } }); });
  clearGuides(); if (gx !== null) addGuide(true, gx); if (gy !== null) addGuide(false, gy); return { dx: dx + ox, dy: dy + oy };
}
stageWrap.addEventListener('mousedown', function (e) {
  if (e.button !== 0 && e.button !== 2) return; var t = e.target;
  if (editing) { if (t.closest && t.closest('.el.editing')) return; commitEdit(); }
  if (e.button === 2) { var de = t.closest && t.closest('.el'); if (de && sel.indexOf(de.dataset.id) < 0) selectIds([de.dataset.id]); return; }
  var hd = t.closest && t.closest('.hdl');
  if (hd && hd.dataset.h === 'rot') { var re = byId(sel[0]); if (!re) return; e.preventDefault(); var cd = stageEls[re.id], rc = cd.getBoundingClientRect(); hd.classList.add('drag'); drag = { kind: 'rotate', id: re.id, c: { x: rc.left + rc.width / 2, y: rc.top + rc.height / 2 }, snapped: false, was: re.rot || 0 }; return; }
  if (hd) { var el = byId(sel[0]); if (!el) return; e.preventDefault(); drag = { kind: 'resize', hd: hd.dataset.h, id: el.id, s: { x: el.x, y: el.y, w: el.w, h: el.h }, p: coords(e), snapped: false, aspect: el.k === 'image' }; return; }
  var de2 = t.closest && t.closest('.el');
  if (de2) {
    e.preventDefault(); stageWrap.focus({ preventScroll: true }); var id = de2.dataset.id;
    if (e.shiftKey) { var i = sel.indexOf(id); if (i >= 0) sel.splice(i, 1); else sel.push(id); paintSel(); return; }
    if (sel.indexOf(id) < 0) selectIds([id]);
    var start = {}; selEls().forEach(function (x) { start[x.id] = { x: x.x, y: x.y, w: x.w, h: x.h }; }); drag = { kind: 'move', start: start, p: coords(e), snapped: false, ids: sel.slice(), moved: false, clickId: id }; return;
  }
  if (t === stageWrap || t === stageBox || t === stage || (t.closest && t.closest('#stage'))) { e.preventDefault(); stageWrap.focus({ preventScroll: true }); var p = coords(e); if (!e.shiftKey) selectIds([]); var mq = document.createElement('div'); mq.className = 'marq'; stage.appendChild(mq); drag = { kind: 'marq', p: p, mq: mq, base: e.shiftKey ? sel.slice() : [] }; }
});
window.addEventListener('mousemove', function (e) {
  if (!drag) return; var p = coords(e);
  if (drag.kind === 'move') {
    var dx = p.x - drag.p.x, dy = p.y - drag.p.y; if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 3 / Z) return; if (!drag.snapped) { snap(); drag.snapped = true; } drag.moved = true;
    var r = e.altKey ? { dx: dx, dy: dy } : snapMove(dx, dy, drag.ids, drag.start); if (e.shiftKey && !e.altKey) { if (Math.abs(dx) > Math.abs(dy)) r.dy = 0; else r.dx = 0; }
    drag.ids.forEach(function (id) { var el = byId(id), s = drag.start[id]; el.x = Math.round(s.x + r.dx); el.y = Math.round(s.y + r.dy); var d = stageEls[id]; d.style.left = el.x + 'px'; d.style.top = (el.shape === 'line' && el.h < 12 ? el.y - 6 : el.y) + 'px'; });
  } else if (drag.kind === 'rotate') {
    if (!drag.snapped) { snap(); drag.snapped = true; } var re2 = byId(drag.id), ang = Math.atan2(e.clientY - drag.c.y, e.clientX - drag.c.x) * 180 / Math.PI + 90; if (e.shiftKey) ang = Math.round(ang / 15) * 15; ang = ((ang % 360) + 360) % 360; re2.rot = Math.round(ang * 10) / 10; if (re2.rot === 360) re2.rot = 0; stageEls[re2.id].style.transform = 'rotate(' + re2.rot + 'deg)'; $('stat').textContent = Math.round(re2.rot) + '\u00b0'; $('a-rot').value = Math.round(re2.rot);
  } else if (drag.kind === 'resize') {
    if (!drag.snapped) { snap(); drag.snapped = true; } var el = byId(drag.id), s = drag.s, dx2 = p.x - drag.p.x, dy2 = p.y - drag.p.y, x = s.x, y = s.y, w = s.w, h = s.h, hd = drag.hd, keep = (e.shiftKey ? !drag.aspect : drag.aspect) && el.shape !== 'line'; if (el.rot && el.shape !== 'line') { var th = el.rot * Math.PI / 180, ox = dx2, oy = dy2; dx2 = ox * Math.cos(th) + oy * Math.sin(th); dy2 = -ox * Math.sin(th) + oy * Math.cos(th); }
    if (/e/.test(hd)) w = s.w + dx2; if (/s/.test(hd)) h = s.h + dy2; if (/w/.test(hd)) { w = s.w - dx2; x = s.x + dx2; } if (/n/.test(hd)) { h = s.h - dy2; y = s.y + dy2; }
    if (keep && s.w && s.h) { var ratio = s.w / s.h; if (hd.length === 2) { if (Math.abs(w - s.w) / s.w > Math.abs(h - s.h) / s.h) h = w / ratio; else w = h * ratio; if (/n/.test(hd)) y = s.y + s.h - h; if (/w/.test(hd)) x = s.x + s.w - w; } }
    if (el.shape === 'line') { if (w < 0) { x += w; w = -w; el.flipH = !s.flipH; } else el.flipH = s.flipH || false; if (h < 0) { y += h; h = -h; el.flipV = !s.flipV; } else el.flipV = s.flipV || false; }
    else { if (w < 12) { if (/w/.test(hd)) x = s.x + s.w - 12; w = 12; } if (h < 12) { if (/n/.test(hd)) y = s.y + s.h - 12; h = 12; } }
    if (el.rot && el.shape !== 'line') { var th2 = el.rot * Math.PI / 180, ux = x + w / 2 - (s.x + s.w / 2), uy = y + h / 2 - (s.y + s.h / 2), ncx = s.x + s.w / 2 + ux * Math.cos(th2) - uy * Math.sin(th2), ncy = s.y + s.h / 2 + ux * Math.sin(th2) + uy * Math.cos(th2); x = ncx - w / 2; y = ncy - h / 2; }
    el.x = Math.round(x); el.y = Math.round(y); el.w = Math.round(w); el.h = Math.round(h); var d = stageEls[el.id], nd = renderEl(el, true); d.replaceWith(nd); stageEls[el.id] = nd; paintSel();
  } else if (drag.kind === 'marq') {
    var x1 = Math.min(drag.p.x, p.x), y1 = Math.min(drag.p.y, p.y), x2 = Math.max(drag.p.x, p.x), y2 = Math.max(drag.p.y, p.y); drag.mq.style.cssText = 'left:' + x1 + 'px;top:' + y1 + 'px;width:' + (x2 - x1) + 'px;height:' + (y2 - y1) + 'px';
    var ids = drag.base.slice(); SL().els.forEach(function (el) { if (el.x < x2 && el.x + el.w > x1 && el.y < y2 && el.y + el.h > y1 && ids.indexOf(el.id) < 0) ids.push(el.id); }); sel = ids; Object.keys(stageEls).forEach(function (id) { stageEls[id].classList.toggle('sel', sel.indexOf(id) >= 0); stageEls[id].classList.toggle('multi', sel.length > 1); });
  }
});
window.addEventListener('mouseup', function () {
  if (!drag) return; var d = drag; drag = null; clearGuides();
  if (d.kind === 'marq') { d.mq.remove(); paintSel(); return; }
  if (d.kind === 'move' && !d.moved && sel.length > 1 && d.clickId) { selectIds([d.clickId]); }
  if (d.kind === 'move' && d.moved) { paintSel(); changed(); } if ((d.kind === 'resize' || d.kind === 'rotate') && d.snapped) { changed(); }
});
stageWrap.addEventListener('dblclick', function (e) { var de = e.target.closest && e.target.closest('.el'); if (de && !editing) { var el = byId(de.dataset.id); if (el && el.k !== 'image' && el.shape !== 'line') beginEdit(de.dataset.id); } else if (!de && !editing && e.target.closest('#stage')) { var p = coords(e); addText(p.x - 200, p.y - 30); } });
stageWrap.addEventListener('contextmenu', function (e) { e.preventDefault(); var de = e.target.closest && e.target.closest('.el'); showMenu(e.clientX, e.clientY, de ? [['Cut', function () { cutSel(); }, 'Ctrl+X'], ['Copy', function () { copySel(); }, 'Ctrl+C'], ['Paste', function () { pasteSel(); }, 'Ctrl+V'], ['Duplicate', dupSel, 'Ctrl+D'], '-', ['Bring to front', function () { arrange('front'); }], ['Send to back', function () { arrange('back'); }], '-', ['Delete', delSel, 'Del']] : [['Paste', function () { pasteSel(); }, 'Ctrl+V'], ['New text box here', function () { var p = coords(e); addText(p.x - 200, p.y - 30); }], ['New slide', function () { addSlide('content'); }]]); });
/* ---------- keyboard ---------- */
stageWrap.addEventListener('keydown', function (e) {
  if (editing) return; var mod = e.ctrlKey || e.metaKey, k = e.key, kl = k.toLowerCase();
  if (mod) { if (kl === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); } else if (kl === 'y') { e.preventDefault(); redo(); } else if (kl === 'c') { e.preventDefault(); copySel(); } else if (kl === 'x') { e.preventDefault(); cutSel(); } else if (kl === 'v') { /* paste event handles it */ } else if (kl === 'd') { e.preventDefault(); dupSel(); } else if (kl === 'a') { e.preventDefault(); selectIds(SL().els.map(function (x) { return x.id; })); } else if (kl === 'b') { e.preventDefault(); toggleFmt('b'); } else if (kl === 'i') { e.preventDefault(); toggleFmt('i'); } else if (kl === 'u') { e.preventDefault(); toggleFmt('u'); } else if (kl === 'm') { e.preventDefault(); addSlide('content'); } return; }
  if (k === 'Delete' || k === 'Backspace') { if (sel.length) { e.preventDefault(); delSel(); } else if (k === 'Delete') { e.preventDefault(); delSlide(si); } return; }
  if (k === 'Enter' || k === 'F2') { if (sel.length === 1) { e.preventDefault(); beginEdit(sel[0], true); } return; }
  if (k === 'Escape') { selectIds([]); return; }
  if (k === 'Tab') { e.preventDefault(); var els = SL().els; if (!els.length) return; var i = sel.length ? els.findIndex(function (x) { return x.id === sel[0]; }) : -1; i = (i + (e.shiftKey ? -1 : 1) + els.length) % els.length; selectIds([els[i].id]); return; }
  if (/^Arrow/.test(k)) { e.preventDefault(); if (!sel.length) { if (k === 'ArrowUp' || k === 'ArrowLeft') gotoSlide(si - 1); else if (k === 'ArrowDown' || k === 'ArrowRight') gotoSlide(si + 1); return; } var st = e.shiftKey ? 10 : 1, dx = k === 'ArrowLeft' ? -st : k === 'ArrowRight' ? st : 0, dy = k === 'ArrowUp' ? -st : k === 'ArrowDown' ? st : 0; snapMaybe(); selEls().forEach(function (el) { el.x += dx; el.y += dy; }); nudgeT = setTimeout(function () { changed(); }, 0); return; }
  if (k === 'PageDown') { e.preventDefault(); gotoSlide(si + 1); } else if (k === 'PageUp') { e.preventDefault(); gotoSlide(si - 1); } else if (k === 'F5') { e.preventDefault(); startPresent(e.shiftKey ? si : 0); }
  else if (k.length === 1 && sel.length === 1 && !e.altKey) { var el1 = byId(sel[0]); if (el1 && el1.k !== 'image' && el1.shape !== 'line') { e.preventDefault(); beginEdit(sel[0], true); document.execCommand('insertText', false, k); } }
});
var nudgeT = 0, lastNudge = 0;
function snapMaybe() { var now = Date.now(); if (now - lastNudge > 700) snap(); lastNudge = now; clearTimeout(nudgeT); }
document.addEventListener('keydown', function (e) { if (e.key === 'F5' && !editing) { e.preventDefault(); startPresent(e.shiftKey ? si : 0); } });
/* ---------- clipboard ---------- */
function copySel() { var els = selEls(); if (!els.length) return; clip = { els: clone(els), at: 0 }; try { navigator.clipboard && navigator.clipboard.writeText(els.map(function (e) { return e.text ? e.text.paras.map(function (p) { return p.runs.map(function (r) { return r.t; }).join(''); }).join('\n') : ''; }).join('\n').trim()); } catch (x) {} toast('Copied'); }
function cutSel() { copySel(); delSel(); }
function pasteSel() { if (!clip) return; snap(); clip.at += 1; var ids = []; clip.els.forEach(function (e) { var n = clone(e); n.id = TP.uid(); n.x += 24 * clip.at; n.y += 24 * clip.at; SL().els.push(n); ids.push(n.id); }); sel = ids; changed(true); }
function dupSel() { var els = selEls(); if (!els.length) return; snap(); var ids = []; els.forEach(function (e) { var n = clone(e); n.id = TP.uid(); n.x += 24; n.y += 24; SL().els.push(n); ids.push(n.id); }); sel = ids; changed(); }
function delSel() { if (!sel.length) return; snap(); var del = sel.slice(); SL().els = SL().els.filter(function (e) { return del.indexOf(e.id) < 0; }); sel = []; changed(); }
function arrange(dir) { var els = selEls(); if (!els.length) return; snap(); var all = SL().els, keep = all.filter(function (e) { return sel.indexOf(e.id) < 0; }); SL().els = dir === 'front' ? keep.concat(els) : els.concat(keep); changed(); }
document.addEventListener('paste', function (e) {
  if (editing || !e.clipboardData) return; var tgt = document.activeElement; if (tgt && /^(INPUT|TEXTAREA|SELECT)$/.test(tgt.tagName)) return; if (!$('start').hidden || !$('modal').hidden) return;
  var items = e.clipboardData.items || [], img = null; for (var i = 0; i < items.length; i++) if (/^image\//.test(items[i].type)) img = items[i].getAsFile();
  if (img) { e.preventDefault(); addImageFile(img); return; } if (clip && (!e.clipboardData.getData('text/plain') || sameClip(e.clipboardData.getData('text/plain')))) { e.preventDefault(); pasteSel(); return; }
  var t = e.clipboardData.getData('text/plain'); if (t && t.trim()) { e.preventDefault(); snap(); var th = TP.theme(deck.theme); var el = TP.text('', Math.round(deck.w / 2 - 300), Math.round(deck.h / 2 - 60), 600, 120, t.trim().replace(/\r/g, ''), { sz: 28 }, th); el.role = ''; SL().els.push(el); selectIds([el.id]); changed(); }
});
function sameClip(t) { var s = clip.els.map(function (e) { return e.text ? e.text.paras.map(function (p) { return p.runs.map(function (r) { return r.t; }).join(''); }).join('\n') : ''; }).join('\n').trim(); return t.trim() === s; }

/* ---------- slide operations ---------- */
function gotoSlide(i, keepSel) { if (editing) commitEdit(); i = Math.max(0, Math.min(deck.slides.length - 1, i)); si = i; if (!keepSel) sel = []; drawStage(); drawRail(); $('notes').value = SL().notes || ''; }
function addSlide(layoutId, after) { snap(); var th = TP.theme(deck.theme), s = TP.slide(th, layoutId || 'content'); var at = after === undefined ? si + 1 : after; deck.slides.splice(at, 0, s); si = at; sel = []; drawStage(); drawRail(); $('notes').value = ''; markDirty(); }
function dupSlide(i) { snap(); var c = clone(deck.slides[i]); c.els.forEach(function (e) { e.id = TP.uid(); }); deck.slides.splice(i + 1, 0, c); si = i + 1; sel = []; drawStage(); drawRail(); $('notes').value = c.notes || ''; markDirty(); }
function delSlide(i) { if (deck.slides.length < 2) { toast('A presentation needs at least one slide.'); return; } snap(); deck.slides.splice(i, 1); si = Math.min(si, deck.slides.length - 1); sel = []; drawStage(); drawRail(); $('notes').value = SL().notes || ''; markDirty(); }
function moveSlide(i, j) { if (j < 0 || j >= deck.slides.length || i === j) return; snap(); var s = deck.slides.splice(i, 1)[0]; deck.slides.splice(j, 0, s); si = j; drawStage(); drawRail(); markDirty(); }
function applyLayout(id) {
  snap(); var th = TP.theme(deck.theme), old = SL(), texts = old.els.filter(function (e) { return e.k === 'text' && e.text; }), others = old.els.filter(function (e) { return e.k === 'image' || (e.k === 'shape' && !e.role) || (e.k === 'text' && !e.text); });
  var s = TP.slide(th, id), i = 0; s.els.forEach(function (e) { if (e.k === 'text' && texts[i]) { e.text = clone(texts[i].text); i++; } }); var extra = texts.slice(i).concat([]); extra.forEach(function (e) { others.push(e); }); s.els = s.els.concat(others); s.bg = old.bg; s.notes = old.notes; deck.slides[si] = s; sel = []; drawStage(); drawRail(); markDirty();
}
$('rail').addEventListener('click', function (e) { if (e.target.closest('#rail-add')) { addSlide('content'); return; } var t = e.target.closest('.thumb'); if (t) gotoSlide(+t.dataset.i); });
$('rail').addEventListener('keydown', function (e) { var t = e.target.closest('.thumb'); if (!t) return; if (e.key === 'Enter') gotoSlide(+t.dataset.i); else if (e.key === 'Delete') delSlide(+t.dataset.i); });
$('rail').addEventListener('contextmenu', function (e) { var t = e.target.closest('.thumb'); if (!t) return; e.preventDefault(); var i = +t.dataset.i; gotoSlide(i); showMenu(e.clientX, e.clientY, [['New slide after', function () { addSlide('content', i + 1); }], ['Duplicate slide', function () { dupSlide(i); }], ['Move up', function () { moveSlide(i, i - 1); }], ['Move down', function () { moveSlide(i, i + 1); }], '-', ['Delete slide', function () { delSlide(i); }]]); });
var dragFrom = null;
$('rail').addEventListener('dragstart', function (e) { var t = e.target.closest('.thumb'); if (!t) return; dragFrom = +t.dataset.i; e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', 'slide'); } catch (x) {} });
$('rail').addEventListener('dragover', function (e) { var t = e.target.closest('.thumb'); if (dragFrom === null || !t) return; e.preventDefault(); Array.prototype.forEach.call($('rail').querySelectorAll('.drop'), function (x) { x.classList.remove('drop'); }); t.classList.add('drop'); });
$('rail').addEventListener('drop', function (e) { var t = e.target.closest('.thumb'); if (dragFrom === null || !t) return; e.preventDefault(); var to = +t.dataset.i, from = dragFrom; dragFrom = null; moveSlide(from, to); });
$('rail').addEventListener('dragend', function () { dragFrom = null; Array.prototype.forEach.call($('rail').querySelectorAll('.drop'), function (x) { x.classList.remove('drop'); }); });
$('notes').addEventListener('input', function () { SL().notes = this.value; markDirty(); });
$('notes').addEventListener('focus', function () { if (editing) commitEdit(); });
/* ---------- inserting ---------- */
function addText(x, y) { snap(); var th = TP.theme(deck.theme), el = TP.text('', Math.round(Math.max(0, x)), Math.round(Math.max(0, y)), 400, 70, '', { sz: 28 }, th); el.role = ''; el.pad = 8; SL().els.push(el); sel = [el.id]; drawStage(); setTimeout(function () { beginEdit(el.id, true); }, 0); markDirty(); }
function addShape(kind) {
  snap(); var th = TP.theme(deck.theme), w = kind === 'line' ? 400 : 260, h = kind === 'line' ? 0 : 180, el = { id: TP.uid(), k: 'shape', shape: kind, x: Math.round(deck.w / 2 - w / 2), y: Math.round(deck.h / 2 - h / 2), w: w, h: h, fill: kind === 'line' ? null : th.accent, ln: kind === 'line' ? th.fg : null, lw: kind === 'line' ? 4 : 0, f: th.bf, sz: 24, c: th.bg, al: 'c', va: 'm', pad: 10 };
  if (kind === 'arrow') el.h = 140; if (kind === 'ellipse' || kind === 'star' || kind === 'heart') el.w = el.h = 200; SL().els.push(el); selectIds([el.id]); changed();
}
function addImageData(src, w, h, opt) {
  snap(); var mw = deck.w * 0.7, mh = deck.h * 0.7, k = Math.min(mw / w, mh / h, 1); var ew = Math.round(w * k), eh = Math.round(h * k), el = { id: TP.uid(), k: 'image', x: Math.round((deck.w - ew) / 2), y: Math.round((deck.h - eh) / 2), w: ew, h: eh, src: src }; if (opt && opt.alt) el.alt = opt.alt; SL().els.push(el); if (opt && opt.credit) { var cr = TP.text('', 24, deck.h - 44, 520, 30, opt.credit, { sz: 10, c: '#9a9a9a' }, TP.theme(deck.theme)); cr.role = ''; SL().els.push(cr); } selectIds([el.id]); changed(); checkSize();
}
function addImageFile(file, opt) {
  if (!/^image\//.test(file.type)) { toast('That is not a picture.', true); return; } if (file.size > 25 * 1024 * 1024) { toast('That picture is too large (25 MB limit).', true); return; }
  var fr = new FileReader(); fr.onload = function () { var im = new Image(); im.onload = function () { var w = im.naturalWidth, h = im.naturalHeight, src = fr.result, big = Math.max(w, h) > 1600 || file.size > 1500000;
    if (big && file.type !== 'image/svg+xml' && file.type !== 'image/gif') { var k = Math.min(1, 1600 / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k); var g = c.getContext('2d'); if (file.type !== 'image/png') { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); } g.drawImage(im, 0, 0, c.width, c.height); src = file.type === 'image/png' ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.86); if (file.type === 'image/png' && src.length > 2500000) src = c.toDataURL('image/jpeg', 0.86); }
    addImageData(src, w, h, opt); }; im.onerror = function () { toast('Could not read that picture.', true); }; im.src = fr.result; }; fr.readAsDataURL(file);
}
function checkSize() { var n = JSON.stringify(deck).length; if (n > 7400000) toast('This deck is getting large (' + (n / 1e6).toFixed(1) + ' MB). The limit for saving to your account is 8 MB. Remove some pictures soon.', true, 8000); }
$('img-in').onchange = function () { var f = this.files[0]; this.value = ''; if (f) addImageFile(f); };
$('i-img').onclick = function () { $('img-in').click(); };
$('i-text').onclick = function () { addText(deck.w / 2 - 200, deck.h / 2 - 35); };
$('i-shape').onchange = function () { if (this.value) addShape(this.value); this.value = ''; stageWrap.focus(); };
$('i-url').onclick = function () { ask('Picture from the web', '<p>Paste a link to a picture. It is copied into your deck, so it keeps working if the original disappears.</p><label for="iu">Address</label><input type="url" id="iu" name="u" placeholder="https://\u2026">', 'Add picture', '#iu').then(function (v) { if (!v || !v.u.trim()) return; var u = v.u.trim(); if (!/^https?:\/\//i.test(u)) { toast('That needs to start with https://', true); return; } fetch(u).then(function (r) { if (!r.ok) throw 0; return r.blob(); }).then(function (b) { addImageFile(new File([b], 'web', { type: b.type || 'image/png' })); }).catch(function () { toast('That site would not let us copy the picture. Save it to your device and use \u201cPicture from device\u201d.', true, 7000); }); }); };
$('i-num').onclick = function () { snap(); var th = TP.theme(deck.theme), el = TP.text('', deck.w - 150, deck.h - 60, 110, 40, String(si + 1), { sz: 16, al: 'r', va: 'm', c: th.muted }, th); el.role = ''; SL().els.push(el); selectIds([el.id]); changed(); };
/* ---------- formatting ---------- */
var FC = { b: 'bold', i: 'italic', u: 'underline', s: 'strikeThrough' };
function targets() { return selEls().filter(function (e) { return e.k !== 'image'; }); }
function stripRun(el, k) { if (el.text) el.text.paras.forEach(function (p) { p.runs.forEach(function (r) { delete r[k]; }); }); }
function applyProp(k, v, noStrip) { if (editing) commitEdit(); var ts = targets(); if (!ts.length) return; snap(); ts.forEach(function (e) { if (v === null) delete e[k]; else e[k] = v; if (!noStrip) stripRun(e, k); }); changed(); }
function toggleFmt(k) {
  if (editing) { document.execCommand(FC[k], false, null); syncUI(); return; }
  var ts = targets(); if (!ts.length) return; var on = !ts.every(function (e) { return e[k]; }); snap(); ts.forEach(function (e) { e[k] = on || undefined; if (!on) delete e[k]; stripRun(e, k); }); changed();
}
Array.prototype.forEach.call(document.querySelectorAll('[data-fmt]'), function (b) { b.onmousedown = function (e) { e.preventDefault(); }; b.onclick = function () { toggleFmt(b.dataset.fmt); }; });
Array.prototype.forEach.call(document.querySelectorAll('[data-al]'), function (b) { b.onmousedown = function (e) { e.preventDefault(); }; b.onclick = function () { if (editing) { var id = editing.id; commitEdit(); selectIds([id]); } var ts = targets(); if (!ts.length) return; snap(); ts.forEach(function (e) { e.al = b.dataset.al; if (e.text) e.text.paras.forEach(function (p) { delete p.al; }); }); changed(); }; });
$('f-font').onchange = function () { applyProp('f', this.value); stageWrap.focus(); }; $('f-size').onchange = function () { applyProp('sz', +this.value); stageWrap.focus(); };
$('f-va').onchange = function () { applyProp('va', this.value, true); stageWrap.focus(); }; $('f-ls').onchange = function () { applyProp('ls', +this.value === 1 ? null : +this.value, true); stageWrap.focus(); };
$('b-bul').onmousedown = function (e) { e.preventDefault(); };
$('b-bul').onclick = function () { if (editing) { var id = editing.id, tx = stageEls[id].querySelector('.tx'); tx.classList.toggle('bul'); return; } var ts = targets(); if (!ts.length) return; var on = !ts.every(function (e) { return e.text && e.text.paras.length && e.text.paras.every(function (p) { return p.bullet; }); }); snap(); ts.forEach(function (e) { if (!e.text) e.text = { paras: [{ runs: [] }] }; e.text.paras.forEach(function (p) { if (on) p.bullet = true; else delete p.bullet; }); }); changed(); };
var heldSel = null;
$('c-text').parentNode.addEventListener('mousedown', function () { if (editing) { var s = window.getSelection(); heldSel = s.rangeCount ? s.getRangeAt(0).cloneRange() : null; holdEdit = true; } });
var holdEdit = false;
$('c-text').addEventListener('input', function () { var v = this.value; if (editing && heldSel) { var tx = stageEls[editing.id].querySelector('.tx'); tx.focus(); var s = window.getSelection(); s.removeAllRanges(); s.addRange(heldSel); if (heldSel.collapsed) { var el = byId(editing.id); commitEdit(); applyColor(v, el.id); return; } document.execCommand('foreColor', false, v); heldSel = window.getSelection().rangeCount ? window.getSelection().getRangeAt(0).cloneRange() : heldSel; } else if (!editing) applyProp('c', v); $('ca-text').style.setProperty('--c', v); });
function applyColor(v, id) { selectIds([id]); applyProp('c', v); }
$('c-text').addEventListener('change', function () { holdEdit = false; });
$('c-fill').addEventListener('input', function () { applyProp('fill', this.value, true); }); $('c-nofill').onclick = function () { applyProp('fill', null, true); };
$('c-ln').addEventListener('input', function () { var v = this.value, ts = selEls(); if (!ts.length) return; snap(); ts.forEach(function (e) { e.ln = v; if (!(e.lw > 0)) e.lw = 3; }); changed(); });
$('f-lw').onchange = function () { var v = +this.value, ts = selEls(); if (!ts.length) return; snap(); ts.forEach(function (e) { e.lw = v; if (v && !e.ln) e.ln = TP.theme(deck.theme).accent; }); changed(); stageWrap.focus(); };
$('a-front').onclick = function () { arrange('front'); }; $('a-back').onclick = function () { arrange('back'); }; $('a-dup').onclick = dupSel; $('a-del').onclick = delSel;
$('s-new').onclick = function () { addSlide(layoutGuess()); }; $('s-dup').onclick = function () { dupSlide(si); }; $('s-del').onclick = function () { delSlide(si); }; $('undo-btn').onclick = undo; $('redo-btn').onclick = redo;
function layoutGuess() { var s = SL(); return s.els.filter(function (e) { return e.role === 'body'; }).length ? 'content' : 'content'; }
$('s-layout').onclick = function () {
  var th = TP.theme(deck.theme); openSide('Layout', '<div class="sub" style="margin-bottom:8px">Change this slide</div><div class="layouts" id="lay-a"></div><div class="sub" style="margin:16px 0 8px">Or add a new slide</div><div class="layouts" id="lay-b"></div>');
  ['lay-a', 'lay-b'].forEach(function (id) { var box = $(id); TP.LAYOUTS.forEach(function (L) { var b = document.createElement('button'); b.type = 'button'; b.dataset.l = L.id; b.innerHTML = '<div class="lp"></div><div class="tn">' + esc(L.name) + '</div>'; box.appendChild(b); b.querySelector('.lp').appendChild(miniSlide(TP.slide(th, L.id), 148)); }); box.onclick = function (e) { var b = e.target.closest('[data-l]'); if (!b) return; if (id === 'lay-a') applyLayout(b.dataset.l); else addSlide(b.dataset.l); }; });
};
$('d-themes').onclick = function () {
  openSide('Themes', '<div class="sub" style="margin-bottom:8px">Colours and fonts for every slide. Anything you coloured by hand stays as it is.</div><div class="themes" id="th-grid"></div>');
  $('th-grid').innerHTML = TP.THEMES.map(function (t) { return '<button type="button" data-t="' + t.id + '" class="' + (deck.theme === t.id ? 'on' : '') + '"><div class="tp" style="background:' + t.bg + '"><div style="position:absolute;left:10px;top:12px;font:italic 20px ' + fam(t.hf) + ';color:' + t.fg + '">Aa</div><div style="position:absolute;left:10px;bottom:10px;width:44px;height:5px;background:' + t.accent + '"></div><div style="position:absolute;right:10px;top:12px;width:30px;height:30px;border-radius:50%;background:' + t.alt + '"></div></div><div class="tn">' + esc(t.name) + '</div></button>'; }).join('');
  $('th-grid').onclick = function (e) { var b = e.target.closest('[data-t]'); if (!b) return; snap(); TP.applyTheme(deck, b.dataset.t); drawStage(); drawRail(); markDirty(); Array.prototype.forEach.call($('th-grid').children, function (x) { x.classList.toggle('on', x === b); }); };
};
$('c-bg').addEventListener('input', function () { snapMaybe(); SL().bg = this.value; stage.style.background = this.value; thumbSoon(); markDirty(); }); $('d-bgall').onclick = function () { snap(); var c = SL().bg; deck.slides.forEach(function (s) { s.bg = c; }); drawRail(); markDirty(); toast('Background applied to all slides.'); };
$('d-size').onchange = function () { var p = this.value.split('x'), nw = +p[0], nh = +p[1]; if (nw === deck.w && nh === deck.h) return; snap(); var kx = nw / deck.w, ky = nh / deck.h; deck.slides.forEach(function (s) { s.els.forEach(function (e) { e.x = Math.round(e.x * kx); e.w = Math.round(e.w * kx); e.y = Math.round(e.y * ky); e.h = Math.round(e.h * ky); }); }); deck.w = nw; deck.h = nh; drawStage(); drawRail(); markDirty(); };
/* ---------- side panel, menu ---------- */
function openSide(title, html) { $('side-title').textContent = title; $('side-body').innerHTML = html; $('side').hidden = false; document.body.classList.add('side-open'); setTimeout(function () { drawStage(); }, 0); }
function closeSide() { if (!$('side').hidden) { $('side').hidden = true; document.body.classList.remove('side-open'); setTimeout(drawStage, 0); } }
$('side-x').onclick = closeSide;
function hideCtx() { $('ctx').hidden = true; }
function showMenu(x, y, items) { var m = $('ctx'); m.innerHTML = items.map(function (it, i) { return it === '-' ? '<hr>' : '<button type="button" data-i="' + i + '">' + esc(it[0]) + (it[2] ? '<kbd>' + esc(it[2]) + '</kbd>' : '') + '</button>'; }).join(''); m.hidden = false; var w = m.offsetWidth, h = m.offsetHeight; m.style.left = Math.min(x, innerWidth - w - 6) + 'px'; m.style.top = Math.min(y, innerHeight - h - 6) + 'px'; m.onclick = function (e) { var b = e.target.closest('[data-i]'); if (!b) return; hideCtx(); var f = items[+b.dataset.i][1]; setTimeout(f, 0); }; }
document.addEventListener('mousedown', function (e) { if (!e.target.closest('#ctx')) hideCtx(); });
/* ---------- sync UI ---------- */
function syncUI() {
  var ts = targets(), e0 = ts[0]; Array.prototype.forEach.call(document.querySelectorAll('[data-fmt]'), function (b) { b.classList.toggle('on', !!(e0 && ts.every(function (x) { return x[b.dataset.fmt]; }))); });
  Array.prototype.forEach.call(document.querySelectorAll('[data-al]'), function (b) { b.classList.toggle('on', !!(e0 && (e0.al || 'l') === b.dataset.al)); });
  if (e0) { $('f-font').value = FONTS.indexOf(e0.f) >= 0 ? e0.f : 'Arial'; var sz = String(Math.round(e0.sz || 18)); if (!Array.prototype.some.call($('f-size').options, function (o) { return o.value === sz; })) { var o = document.createElement('option'); o.value = o.textContent = sz; $('f-size').appendChild(o); } $('f-size').value = sz; $('f-va').value = e0.va || 't'; $('ca-text').style.setProperty('--c', e0.c || '#000'); $('ca-fill').style.setProperty('--c', e0.fill || 'transparent'); $('c-text').value = hex7(e0.c); if (e0.fill) $('c-fill').value = hex7(e0.fill); $('f-ls').value = String(e0.ls || 1) === '1.15' ? '1.15' : String(e0.ls || 1); }
  var any = selEls(); if (any[0]) { $('f-lw').value = String(any[0].lw > 0 ? (['1', '2', '4', '8'].indexOf(String(any[0].lw)) >= 0 ? any[0].lw : '2') : 0); }
  $('b-bul').classList.toggle('on', !!(e0 && e0.text && e0.text.paras.every(function (p) { return p.bullet; }))); $('c-bg').value = hex7(SL().bg); $('ca-bg').style.setProperty('--c', SL().bg || '#fff'); $('d-size').value = deck.w + 'x' + deck.h;
  $('stat').textContent = sel.length > 1 ? sel.length + ' selected' : ''; if (typeof syncAnim === 'function') syncAnim();
}
function hex7(c) { return /^#[0-9a-f]{6}$/i.test(c || '') ? c : '#000000'; }
function showTab(t) { if (t === 'file') { openStart('create'); return; } Array.prototype.forEach.call(document.querySelectorAll('#tabs [data-tab]'), function (b) { b.setAttribute('aria-selected', String(b.dataset.tab === t)); }); Array.prototype.forEach.call(document.querySelectorAll('.tools'), function (p) { p.hidden = p.dataset.panel !== t; }); setTimeout(drawStage, 0); }
$('tabs').addEventListener('click', function (e) { var b = e.target.closest('[data-tab]'); if (b) showTab(b.dataset.tab); });
$('v-notes').onclick = function () { showNotes = !showNotes; $('notes-box').hidden = !showNotes; setTimeout(drawStage, 0); }; $('v-rail').onclick = function () { showRail = !showRail; $('rail').hidden = !showRail; setTimeout(drawStage, 0); };
$('v-zoom').onchange = function () { Zm = this.value; drawStage(); }; window.addEventListener('resize', function () { if (!editing) drawStage(); });
if (window.ResizeObserver) new ResizeObserver(function () { if (!editing && Zm === 'fit') { layoutStage(); paintSel(); } }).observe(stageWrap);
$('present-btn').onclick = function () { startPresent(0); }; $('v-present').onclick = function () { startPresent(0); }; $('v-here').onclick = function () { startPresent(si); };
/* ---------- rotation ---------- */
function normRot(d) { d = ((d % 360) + 360) % 360; return Math.round(d * 10) / 10; }
function rotBy(d) { var els = selEls(); if (!els.length) return; snap(); els.forEach(function (e) { e.rot = normRot((e.rot || 0) + d); }); changed(); }
$('a-rotl').onclick = function () { rotBy(-90); }; $('a-rotr').onclick = function () { rotBy(90); };
$('a-rot').onchange = function () { var v = parseFloat(this.value), els = selEls(); if (isNaN(v) || !els.length) return; snap(); els.forEach(function (e) { e.rot = normRot(v); }); changed(); };
/* ---------- animations: editing ---------- */
function nearest(sel, v) { var best = null, bd = Infinity; Array.prototype.forEach.call(sel.options, function (o) { var d = Math.abs(+o.value - v); if (d < bd) { bd = d; best = o.value; } }); return best; }
function syncAnim() {
  var e1 = selEls()[0], tr = SL().trans || { t: 'none' };
  $('a-rot').value = e1 ? Math.round(e1.rot || 0) : 0; ['a-rot', 'a-rotl', 'a-rotr'].forEach(function (id) { $(id).disabled = !e1; });
  $('t-type').value = tr.t || 'none'; $('t-dir').value = tr.dir || 'r'; $('t-dur').value = nearest($('t-dur'), tr.dur || 700); $('t-dir').disabled = ['push', 'wipe', 'cover'].indexOf(tr.t) < 0; $('t-dur').disabled = !tr.t || tr.t === 'none'; $('t-all').disabled = !tr.t || tr.t === 'none';
  var an = e1 && e1.anim && e1.anim.t !== 'none' ? e1.anim : null; $('n-type').disabled = !e1; $('n-type').value = an ? an.t : 'none'; $('n-dir').value = an && an.dir ? an.dir : 'l'; $('n-st').value = an ? an.st || 'click' : 'click'; $('n-dur').value = nearest($('n-dur'), an ? an.dur || 500 : 500);
  $('n-dir').disabled = !an || (an.t !== 'fly' && an.t !== 'wipe'); $('n-st').disabled = !an; $('n-dur').disabled = !an || an.t === 'appear';
}
function setTrans(p) {
  snap(); var tr = Object.assign({ t: 'fade', dir: 'r', dur: 700 }, SL().trans || {}, p); if (tr.t === 'none') delete SL().trans; else SL().trans = tr; changed(); toast(tr.t === 'none' ? 'Transition removed' : 'Transition set. Use \u201cPreview slide\u201d to see it.', false, 2200);
}
$('t-type').onchange = function () { setTrans({ t: this.value }); }; $('t-dir').onchange = function () { setTrans({ dir: this.value }); }; $('t-dur').onchange = function () { setTrans({ dur: +this.value }); };
$('t-all').onclick = function () { var tr = SL().trans; if (!tr) return; snap(); deck.slides.forEach(function (s) { s.trans = Object.assign({}, tr); }); changed(); toast('Applied to all ' + deck.slides.length + ' slides'); };
function setAnim(p) {
  var els = selEls(); if (!els.length) return; snap();
  els.forEach(function (e) { if (p.t === 'none') { delete e.anim; return; } e.anim = Object.assign({ t: 'fade', dir: 'l', st: 'click', dur: 500 }, e.anim || {}, p); if (e.anim.t === 'fly' && !p.dir && !(e.anim.dir)) e.anim.dir = 'l'; });
  changed();
}
$('n-type').onchange = function () { setAnim({ t: this.value }); }; $('n-dir').onchange = function () { setAnim({ dir: this.value }); }; $('n-st').onchange = function () { setAnim({ st: this.value }); }; $('n-dur').onchange = function () { setAnim({ dur: +this.value }); };
$('n-prev').onclick = function () { startPresent(si); };
/* ---------- present (with transitions and animations) ---------- */
var pres = null;
function animFrames(e, a) {
  var d = a.dir || 'l', t = a.t;
  if (t === 'fade') return [{ opacity: 0 }, { opacity: 1 }];
  if (t === 'appear') return [{ opacity: 0 }, { opacity: 1 }];
  if (t === 'zoom') return [{ scale: '0.1', opacity: 0 }, { scale: '1', opacity: 1 }];
  if (t === 'fly') { var from = d === 'l' ? -(e.x + e.w + 20) + 'px 0px' : d === 'r' ? (deck.w - e.x + 20) + 'px 0px' : d === 't' ? '0px ' + -(e.y + e.h + 20) + 'px' : '0px ' + (deck.h - e.y + 20) + 'px'; return [{ translate: from }, { translate: '0px 0px' }]; }
  if (t === 'wipe') return [{ clipPath: d === 'l' ? 'inset(0 100% 0 0)' : d === 'r' ? 'inset(0 0 0 100%)' : d === 't' ? 'inset(0 0 100% 0)' : 'inset(100% 0 0 0)' }, { clipPath: 'inset(0 0 0 0)' }];
  return [{ opacity: 0 }, { opacity: 1 }];
}
function buildSteps(sl, st) {
  var steps = [], cur = null, nodes = {}; Array.prototype.forEach.call(st.querySelectorAll('.el'), function (n) { nodes[n.dataset.id] = n; });
  sl.els.forEach(function (e) {
    var a = e.anim; if (!a || !a.t || a.t === 'none' || !nodes[e.id]) return; var n = nodes[e.id]; n.style.visibility = 'hidden'; var item = { n: n, e: e, a: a, delay: 0 }, k = a.st || 'click', dur = a.t === 'appear' ? 1 : (a.dur || 500);
    if (k === 'click' || !cur) { cur = { auto: k !== 'click', items: [item], end: dur }; steps.push(cur); }
    else if (k === 'with') { item.delay = cur.items[cur.items.length - 1].delay; cur.items.push(item); cur.end = Math.max(cur.end, item.delay + dur); }
    else { item.delay = cur.end; cur.items.push(item); cur.end += dur; }
  });
  return steps;
}
function playStep(step) { step.items.forEach(function (it) { it.n.style.visibility = ''; try { var an = it.n.animate(animFrames(it.e, it.a), { duration: it.a.t === 'appear' ? 1 : (it.a.dur || 500), delay: it.delay, easing: 'ease-out', fill: 'backwards' }); pres.anims.push(an); } catch (x) {} }); }
function startPresent(from) {
  if (editing) commitEdit(); if ($('start').hidden === false) return; var ov = document.createElement('div'); ov.className = 'present'; ov.tabIndex = -1; document.body.appendChild(ov); pres = { ov: ov, i: from || 0, hideT: 0, steps: [], step: 0, anims: [] };
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function finishAnims() { var a = pres.anims; pres.anims = []; a.forEach(function (x) { try { x.finish(); } catch (e) {} }); }
  function show(useTrans) {
    finishAnims(); var sl = deck.slides[pres.i], k = Math.min(innerWidth / deck.w, innerHeight / deck.h), st = document.createElement('div'), pw = document.createElement('div'); st.className = 'stage'; st.style.cssText = 'width:' + deck.w + 'px;height:' + deck.h + 'px;transform:scale(' + k + ');left:' + (innerWidth - deck.w * k) / 2 + 'px;top:' + (innerHeight - deck.h * k) / 2 + 'px'; pw.className = 'pw';
    st.appendChild(renderSlide(sl, deck, false)); pw.appendChild(st); var olds = Array.prototype.slice.call(ov.querySelectorAll('.pw')), oldpn = ov.querySelector('.pn'); if (oldpn) oldpn.remove(); ov.insertBefore(pw, ov.firstChild); ov.style.background = ''; 
    var pn = document.createElement('div'); pn.className = 'pn'; pn.textContent = (pres.i + 1) + ' / ' + deck.slides.length; ov.appendChild(pn);
    pres.steps = useTrans === false ? [] : buildSteps(sl, st); pres.step = 0;
    var tr = useTrans && !reduce && sl.trans && sl.trans.t && sl.trans.t !== 'none' ? sl.trans : null, W = innerWidth, H = innerHeight, dur = tr ? tr.dur || 700 : 0, opts = { duration: dur, easing: 'ease-in-out', fill: 'both' }, d = tr && tr.dir || 'r';
    function after() { olds.forEach(function (o) { o.remove(); }); if (pres && pres.steps[0] && pres.steps[0].auto && pres.step === 0) { pres.step = 1; playStep(pres.steps[0]); } }
    if (!tr) { after(); return; }
    var vec = d === 'r' ? [W, 0] : d === 'l' ? [-W, 0] : d === 't' ? [0, -H] : [0, H], a1;
    if (tr.t === 'fade') a1 = pw.animate([{ opacity: 0 }, { opacity: 1 }], opts);
    else if (tr.t === 'zoom') a1 = pw.animate([{ scale: '0.5', opacity: 0 }, { scale: '1', opacity: 1 }], opts);
    else if (tr.t === 'wipe') a1 = pw.animate([{ clipPath: d === 'l' ? 'inset(0 100% 0 0)' : d === 'r' ? 'inset(0 0 0 100%)' : d === 't' ? 'inset(0 0 100% 0)' : 'inset(100% 0 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], opts);
    else if (tr.t === 'cover') a1 = pw.animate([{ translate: vec[0] + 'px ' + vec[1] + 'px' }, { translate: '0px 0px' }], opts);
    else { a1 = pw.animate([{ translate: vec[0] + 'px ' + vec[1] + 'px' }, { translate: '0px 0px' }], opts); olds.forEach(function (o) { pres.anims.push(o.animate([{ translate: '0px 0px' }, { translate: -vec[0] + 'px ' + -vec[1] + 'px' }], opts)); }); }
    pres.anims.push(a1); a1.finished.then(function () { if (pres) after(); }).catch(function () { if (pres) after(); });
  }
  pres.show = show;
  pres.go = function (dir) {
    if (pres.anims.length && dir > 0) { finishAnims(); }
    if (dir > 0 && pres.step < pres.steps.length) { playStep(pres.steps[pres.step++]); return; }
    var n = pres.i + dir; if (n >= deck.slides.length) { endPresent(); return; } if (n < 0) return; pres.i = n; show(dir > 0);
  };
  show(true); ov.focus(); try { ov.requestFullscreen && ov.requestFullscreen().catch(function () {}); } catch (e) {}
  ov.addEventListener('click', function () { pres.go(1); }); ov.addEventListener('contextmenu', function (e) { e.preventDefault(); pres.go(-1); });
  ov.addEventListener('mousemove', function () { ov.classList.add('show'); clearTimeout(pres.hideT); pres.hideT = setTimeout(function () { ov.classList.remove('show'); }, 1800); });
  var tx = 0; ov.addEventListener('touchstart', function (e) { tx = e.touches[0].clientX; }, { passive: true }); ov.addEventListener('touchend', function (e) { var dx = e.changedTouches[0].clientX - tx; if (Math.abs(dx) > 40) pres.go(dx < 0 ? 1 : -1); else pres.go(1); });
  pres.key = function (e) { var k = e.key; if (k === 'Escape') { endPresent(); } else if (/^(ArrowRight|ArrowDown|PageDown| |Enter|n|N)$/.test(k)) { e.preventDefault(); pres.go(1); } else if (/^(ArrowLeft|ArrowUp|PageUp|Backspace|p|P)$/.test(k)) { e.preventDefault(); pres.go(-1); } else if (k === 'Home') { pres.i = 0; show(false); } else if (k === 'End') { pres.i = deck.slides.length - 1; show(false); } else if (k === 'b' || k === 'B' || k === '.') { var f = ov.querySelector('.pw'); if (f) f.style.visibility = f.style.visibility === 'hidden' ? '' : 'hidden'; ov.style.background = f && f.style.visibility === 'hidden' ? '#000' : ''; } e.stopPropagation(); };
  document.addEventListener('keydown', pres.key, true); pres.resize = function () { show(false); }; window.addEventListener('resize', pres.resize); pres.fs = function () { if (!document.fullscreenElement && pres && pres.entered) endPresent(); pres && (pres.entered = !!document.fullscreenElement); }; document.addEventListener('fullscreenchange', pres.fs);
}
function endPresent() { if (!pres) return; var p = pres; pres = null; document.removeEventListener('keydown', p.key, true); window.removeEventListener('resize', p.resize); document.removeEventListener('fullscreenchange', p.fs); try { if (document.fullscreenElement) document.exitFullscreen(); } catch (e) {} p.ov.remove(); gotoSlide(p.i); stageWrap.focus(); }
/* ---------- photos from Unsplash ---------- */
var web = { q: '', page: 1, pages: 1, busy: false, items: {} };
$('i-web').onclick = function () {
  openSide('Photos from Unsplash', '<form id="web-form"><input type="text" id="web-q" placeholder="Search free photos" autocomplete="off" aria-label="Search photos"></form><label style="display:flex;gap:8px;align-items:center;margin-top:10px"><input type="checkbox" id="web-cap" checked> Add a photo credit on the slide</label><div class="note" id="web-note"></div><div class="photos" id="web-grid"></div><button class="btn" id="web-more" type="button" style="margin-top:8px;width:100%" hidden>More photos</button><div class="note">Photos are free to use from <a href="https://unsplash.com/?utm_source=wizard_studio&utm_medium=referral" target="_blank" rel="noopener" style="color:var(--gold-light)">Unsplash</a>. Keeping the credit is kind to the photographer.</div>');
  $('web-form').onsubmit = function (e) { e.preventDefault(); webSearch($('web-q').value.trim(), 1); };
  $('web-more').onclick = function () { webSearch(web.q, web.page + 1); };
  $('web-grid').addEventListener('click', function (e) { var b = e.target.closest('[data-pid]'); if (b) webInsert(web.items[b.dataset.pid]); });
  $('web-q').focus(); webSearch('', 1);
};
function webSearch(q, pg) {
  if (web.busy) return; web.busy = true; web.q = q; web.page = pg;
  var note = $('web-note'); note.textContent = 'Searching\u2026'; if (pg === 1) { $('web-grid').innerHTML = ''; web.items = {}; }
  api('/api/studio/images/search?q=' + encodeURIComponent(q) + '&page=' + pg).then(function (r) {
    web.busy = false; if (!$('web-note')) return;
    if (!r.ok) { note.textContent = r.data.setup ? 'Photo search is not set up on the server yet (it needs an Unsplash key).' : r.status === 401 ? 'Sign in to search photos.' : (r.data.error || 'Could not search photos.'); return; }
    var items = r.data.results || []; web.pages = r.data.total_pages || 1;
    note.textContent = items.length || pg > 1 ? '' : 'No photos found. Try another word.';
    $('web-grid').insertAdjacentHTML('beforeend', items.map(function (p) { web.items[p.id] = p; return '<button type="button" class="photo" data-pid="' + esc(p.id) + '" style="aspect-ratio:' + p.width + '/' + p.height + ';background:' + esc(p.color || '#222') + '" title="' + esc(p.alt) + '"><img loading="lazy" src="' + esc(p.thumb) + '" alt="' + esc(p.alt) + '"><span>' + esc(p.author) + '</span></button>'; }).join(''));
    $('web-more').hidden = web.page >= web.pages;
  });
}
function webInsert(p) {
  if (!p) return; var note = $('web-note'); note.textContent = 'Adding the photo\u2026';
  fetch(API + '/api/studio/images/fetch', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'wizard-studio' }, body: JSON.stringify({ url: p.regular, download: p.download }) })
    .then(function (r) { if (!r.ok) return r.json().catch(function () { return {}; }).then(function (d) { throw new Error(d.error || 'Could not add that photo.'); }); return r.blob(); })
    .then(function (blob) { if ($('web-note')) note.textContent = ''; addImageFile(new File([blob], 'photo.jpg', { type: blob.type || 'image/jpeg' }), { alt: p.alt, credit: $('web-cap') && $('web-cap').checked ? 'Photo by ' + p.author + ' on Unsplash' : '' }); toast('Photo added'); })
    .catch(function (err) { if ($('web-note')) note.textContent = err.message || 'Could not add that photo.'; });
}
/* ---------- save / open ---------- */
var saveT, draftT, openSeq = 0, tplMode = false, tplCache = null;
function parseBody(b) { if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { return null; } } return b && b.slides && b.slides.length ? b : null; }
function bodyJson() { return JSON.stringify(deck); }
function elText(el) { var out = []; if (el.text && el.text.paras) el.text.paras.forEach(function (p) { var s = (p.runs || []).map(function (r) { return r.t || ''; }).join(''); if (s) out.push(s); }); return out.join(' '); }
function isBlankDeck() { return deck.slides.length === 1 && deck.slides[0].els.every(function (e) { return e.k === 'text' && !elText(e); }); }
function previewText() { var out = []; for (var i = 0; i < deck.slides.length && out.join(' \u00b7 ').length < 160; i++) deck.slides[i].els.forEach(function (e) { var t = e.k === 'text' ? elText(e) : ''; if (t) out.push(t); }); return out.join(' \u00b7 ').slice(0, 160); }
function draftKey() { return 'wz-slides-draft:' + (cur.id || 'local'); }
function writeDraft() { LS.set(draftKey(), JSON.stringify({ t: Date.now(), title: titleEl.value, body: bodyJson() })); }
function markDirty() {
  cur.dirty = true; clearTimeout(draftT); draftT = setTimeout(writeDraft, 500); clearTimeout(saveT);
  if (!signedIn) { setStatus('Not signed in \u00b7 kept on this device only', 'warn'); return; }
  setStatus('Unsaved changes\u2026'); saveT = setTimeout(save, 1500);
}
function save(force) {
  if (!signedIn || cur.saving) { if (cur.saving) { clearTimeout(saveT); saveT = setTimeout(save, 800); } return Promise.resolve(); }
  if (!cur.dirty && !force) return Promise.resolve();
  if (!cur.id && isBlankDeck() && (titleEl.value === 'Untitled presentation' || !titleEl.value.trim())) { cur.dirty = false; setStatus('Ready'); return Promise.resolve(); }
  cur.saving = true; setStatus('Saving\u2026');
  var body = bodyJson(), title = titleEl.value.trim() || 'Untitled presentation', prev = previewText();
  var req = cur.id ? api('/api/studio/docs/' + cur.id, { method: 'PUT', json: { kind: 'slides', title: title, body: body, preview: prev, base: cur.base, force: force === 'force' } }) : api('/api/studio/docs', { method: 'POST', json: { kind: 'slides', title: title, body: body, preview: prev } });
  return req.then(function (r) {
    cur.saving = false;
    if (r.ok) {
      if (!cur.id) { LS.del('wz-slides-draft:local'); cur.id = r.data.id; history.replaceState(null, '', '#' + cur.id); LS.set('wz-slides-last', cur.id); }
      cur.base = r.data.updated; cur.dirty = bodyJson() !== body || (titleEl.value.trim() !== title && !!titleEl.value.trim()); LS.del(draftKey());
      setStatus(cur.dirty ? 'Unsaved changes\u2026' : 'Saved to your account'); if (cur.dirty) { clearTimeout(saveT); saveT = setTimeout(save, 900); } if (!$('drawer').hidden) loadList();
    } else if (r.status === 409) { setStatus('Changed somewhere else', 'bad'); banner('This deck was changed in another tab or on another device. <button id="cf-load">Load the newer version</button> <button id="cf-keep">Keep mine</button>'); $('cf-load').onclick = function () { cur.dirty = false; LS.del(draftKey()); openDoc(cur.id); }; $('cf-keep').onclick = function () { banner(null); save('force'); }; }
    else if (r.status === 401) { signedIn = false; setStatus('Signed out \u00b7 kept on this device only', 'bad'); banner('You were signed out. Your work is kept on this device. <a href="https://wizardecosystem.dev/" target="_blank" rel="noopener">Sign in</a> again, then keep editing.'); }
    else if (r.status === 0) { setStatus('Offline \u00b7 kept on this device', 'warn'); clearTimeout(saveT); saveT = setTimeout(save, 8000); }
    else { setStatus(r.data.error || 'Could not save', 'bad'); toast(r.data.error || 'Could not save to your account.', true); }
  });
}
function flush() { clearTimeout(saveT); return cur.dirty ? save() : Promise.resolve(); }
function setDeck(d, title, id, updated) {
  if (typeof endPresent === 'function') endPresent();
  editing = null; deck = d; si = 0; sel = []; snaps = []; redos = []; updUndo();
  titleEl.value = title || 'Untitled presentation'; document.title = titleEl.value + ' \u00b7 Wizard Slides';
  cur = { id: id || null, updated: updated || null, base: updated || null, dirty: false, saving: false };
  history.replaceState(null, '', id ? '#' + id : location.pathname + location.search);
  $('notes').value = SL().notes || ''; layoutStage(); drawStage(); drawRail(); syncUI();
}
function blankDeck() { return TP.newDeck('night'); }
function openDoc(id) {
  var seq = ++openSeq; setStatus('Opening\u2026');
  return api('/api/studio/docs/' + encodeURIComponent(id)).then(function (r) {
    if (seq !== openSeq) return;
    if (!r.ok) { setStatus(r.status === 404 ? 'That deck no longer exists' : 'Could not open it', 'bad'); if (r.status === 404) newDeck(true); return; }
    var o = parseBody(r.data.body); if (!o) { setStatus('That file is not a presentation', 'bad'); toast('That item is not a presentation.', true); return; }
    setDeck(o, r.data.title, r.data.id, r.data.updated); LS.set('wz-slides-last', r.data.id); setStatus('Saved to your account');
    var d = LS.get('wz-slides-draft:' + r.data.id), dr = null; try { dr = d && JSON.parse(d); } catch (e) {}
    if (dr && dr.t > r.data.updated * 1000 && dr.body && dr.body !== bodyJson()) {
      banner('Found newer changes on this device that were never saved. <button id="rc-y">Restore them</button> <button id="rc-n">Discard</button>');
      $('rc-y').onclick = function () { var o2 = parseBody(dr.body); if (o2) { var t = dr.title || titleEl.value, c0 = cur; setDeck(o2, t, c0.id, c0.updated); banner(null); markDirty(); } };
      $('rc-n').onclick = function () { LS.del('wz-slides-draft:' + r.data.id); banner(null); };
    } else banner(null);
  });
}
function newDeck(silent) { return flush().then(function () { banner(null); setDeck(blankDeck(), 'Untitled presentation', null, null); setStatus(signedIn ? 'Ready' : 'Not signed in \u00b7 kept on this device only', signedIn ? '' : 'warn'); closeDrawer(); if (!silent) toast('New presentation'); }); }
titleEl.addEventListener('input', function () { document.title = (titleEl.value || 'Untitled presentation') + ' \u00b7 Wizard Slides'; markDirty(); });
/* ---------- drawer ---------- */
function ago(t) { var s = Date.now() / 1000 - t; if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + ' min ago'; if (s < 86400) return Math.floor(s / 3600) + ' h ago'; return new Date(t * 1000).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }); }
function itemHtml(d, del) { return '<div class="ditem' + (d.id === cur.id ? ' cur' : '') + '" data-id="' + d.id + '" tabindex="0" role="button"><div><div class="t">' + esc(d.title) + '</div><div class="p">' + esc(d.preview || 'Empty presentation') + '</div><div class="w">' + ago(d.updated) + '</div></div>' + (del ? '<button class="x" data-del="' + d.id + '" aria-label="Delete ' + esc(d.title) + '" title="Delete">&times;</button>' : '') + '</div>'; }
function loadList() {
  var box = $('dlist'); if (!signedIn) { box.innerHTML = '<div class="dempty">Sign in to keep presentations in your account.<br><a class="btn gold" href="https://wizardecosystem.dev/" target="_blank" rel="noopener" style="margin-top:10px">Sign in</a></div>'; return; }
  api('/api/studio/docs?kind=slides').then(function (r) { if (!r.ok) { box.innerHTML = '<div class="dempty">Could not load your presentations.</div>'; return; } var l = r.data.docs || []; box.innerHTML = l.length ? l.map(function (d) { return itemHtml(d, true); }).join('') : '<div class="dempty">No presentations yet. Start making one and it will appear here.</div>'; });
}
function openDrawer() { $('drawer').hidden = false; $('scrim').hidden = false; loadList(); } function closeDrawer() { $('drawer').hidden = true; $('scrim').hidden = true; }
$('docs-btn').onclick = openDrawer; $('drawer-x').onclick = closeDrawer; $('scrim').onclick = closeDrawer; $('new-btn').onclick = function () { closeDrawer(); openStart('create'); };
function delDoc(id, after) { if (!confirm('Delete this presentation? This cannot be undone.')) return; api('/api/studio/docs/' + id, { method: 'DELETE' }).then(function (r) { if (r.ok) { LS.del('wz-slides-draft:' + id); if (id === cur.id) setDeck(blankDeck(), 'Untitled presentation', null, null); toast('Presentation deleted'); after(); } else toast(r.data.error || 'Could not delete', true); }); }
$('dlist').addEventListener('click', function (e) { var x = e.target.closest('[data-del]'); if (x) { e.stopPropagation(); delDoc(x.dataset.del, loadList); return; } var it = e.target.closest('.ditem'); if (it) { closeDrawer(); flush().then(function () { openDoc(it.dataset.id); }); } });
/* ---------- export / open files ---------- */
var PPTX_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation', ODP_MIME = 'application/vnd.oasis.opendocument.presentation';
function download(blob, name) { var url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 4000); }
function fileBase() { var n = (titleEl.value || 'Untitled presentation').replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 80); return n || 'Untitled presentation'; }
function exportAs(kind) {
  if (editing) commitEdit(); if (kind === 'pdf') return printDeck();
  var base = fileBase(), d = JSON.parse(JSON.stringify(deck)); d.title = titleEl.value || base; setStatus('Preparing ' + kind + '\u2026');
  var p = kind === 'odp' ? DF.writeOdp(d) : DF.writePptx(d);
  return Promise.resolve(p).then(function (u8) { download(new Blob([u8], { type: kind === 'odp' ? ODP_MIME : PPTX_MIME }), base + '.' + kind); toast('Saved ' + base + '.' + kind); setStatus(cur.dirty ? 'Unsaved changes\u2026' : (cur.id ? 'Saved to your account' : 'Ready')); }).catch(function (err) { setStatus('Ready'); toast('Could not create the file: ' + (err && err.message || err), true, 7000); });
}
function openFile(file) {
  if (file.size > 60 * 1024 * 1024) { toast('That file is too large (60 MB limit).', true); return; }
  setStatus('Opening ' + file.name + '\u2026');
  file.arrayBuffer().then(function (buf) { return DF.openBuffer(file.name, new Uint8Array(buf)); }).then(function (res) { return flush().then(function () {
    setDeck(res.deck, res.title, null, null); cur.dirty = true; markDirty(); closeStart(); checkSize();
    var w = (res.warnings || []).filter(Boolean); toast(w.length ? 'Opened \u201c' + res.title + '\u201d. Note: ' + w.join(' ') : 'Opened \u201c' + res.title + '\u201d', false, w.length ? 9000 : 3500);
  }); }).catch(function (err) { setStatus('Ready'); var em = err && err.message ? err.message : ''; if (!em || /zip|central directory|end of data|signature/i.test(em)) em = 'This file looks damaged, or it is not really a presentation.'; toast(em, true, 8000); });
}
$('file-in').onchange = function () { var f = this.files[0]; this.value = ''; if (f) openFile(f); };
document.addEventListener('dragover', function (e) { if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') >= 0) e.preventDefault(); });
document.addEventListener('drop', function (e) { var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (f && /\.(pptx|potx|odp|otp)$/i.test(f.name)) { e.preventDefault(); openFile(f); } });
function printDeck() {
  if (editing) commitEdit();
  var pages = deck.slides.map(function (s) { var el = renderSlide(s, deck, false); return '<div class="page">' + el.outerHTML + '</div>'; }).join('');
  var f = document.createElement('iframe'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'; document.body.appendChild(f); var d = f.contentWindow.document; d.open();
  var css = new URL('slides.css?v=3', location.href).href;
  d.write('<!doctype html><html><head><meta charset="utf-8"><title>' + esc(titleEl.value) + '</title><link rel="stylesheet" href="' + css + '"><style>@page{size:' + deck.w + 'px ' + deck.h + 'px;margin:0}html,body{margin:0;padding:0;background:#fff}.page{width:' + deck.w + 'px;height:' + deck.h + 'px;overflow:hidden;page-break-after:always;break-after:page;position:relative}.page:last-child{page-break-after:auto;break-after:auto}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}</style></head><body>' + pages + '</body></html>'); d.close();
  var fired = false; function go() { if (fired) return; fired = true; try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { toast('Printing was blocked by the browser.', true); } setTimeout(function () { f.remove(); }, 60000); }
  var lk = d.querySelector('link'); if (lk) { lk.onload = function () { setTimeout(go, 150); }; lk.onerror = go; } setTimeout(go, 2500);
}
/* ---------- start screen + templates ---------- */
function loadTemplates(force) { if (tplCache && !force) return Promise.resolve(tplCache); return api('/api/studio/templates?kind=slides').then(function (r) { tplCache = r.ok ? (r.data.templates || []) : []; return tplCache; }); }
function openStart(view) {
  flush(); if (editing) commitEdit(); $('start').hidden = false; closeSide(); hideCtx();
  Array.prototype.forEach.call(document.querySelectorAll('#start .srail [data-s]'), function (b) { b.classList.toggle('on', b.dataset.s === view); });
  var m = $('smain'); if (view === 'create') renderCreate(m); else if (view === 'mine') renderMine(m); else if (view === 'save') renderSave(m);
}
function closeStart() { $('start').hidden = true; setTimeout(function () { if ($('start').hidden) { layoutStage(); drawStage(); drawRail(); $('stagewrap').focus({ preventScroll: true }); } }, 0); }
$('start-close').onclick = closeStart;
$('start').querySelector('.srail').addEventListener('click', function (e) { var b = e.target.closest('[data-s]'); if (!b) return; var v = b.dataset.s; if (v === 'close') return closeStart(); if (v === 'open') { $('file-in').click(); return; } if (v === 'print') { closeStart(); return printDeck(); } if (v === 'tplpub') { closeStart(); return publishTpl(); } openStart(v); });
function tdeck(t) { if (t._deck) return t._deck; try { t._deck = t.build ? t.build() : parseBody(t.body); } catch (e) { t._deck = null; } return t._deck; }
function fitThumbs(root) {
  Array.prototype.forEach.call(root.querySelectorAll('.tthumb[data-tid]'), function (box) {
    if (box.dataset.done) return; var t = (box._t), d = t && tdeck(t); if (!d) return; var w = box.clientWidth; if (!w) return; box.dataset.done = '1';
    box.style.height = Math.round(w * d.h / d.w) + 'px'; var k = w / d.w, wrap = document.createElement('div'); wrap.className = 'mini'; wrap.style.cssText = 'transform:scale(' + k + ')'; wrap.appendChild(renderSlide(d.slides[0], d, false)); box.appendChild(wrap);
  });
}
function renderCreate(m) {
  m.innerHTML = '<h1>What shall we <em>present</em>?</h1><div class="sub">Start with an empty deck, pick a template, or open a .pptx or .odp from your device.</div><div class="cards"><button class="bigact" data-a="blank"><b>Blank presentation</b><span>A title slide and a clear stage</span></button><button class="bigact" data-a="open"><b>Open a file</b><span>.pptx or .odp from your device</span></button>' + (LS.get('wz-slides-draft:local') && !signedIn ? '<button class="bigact" data-a="draft"><b>Continue your draft</b><span>Kept on this device</span></button>' : '') + '</div><div id="recent-box"></div><h2>Templates</h2><div class="chips" id="tchips"></div><div class="tgrid" id="tgrid"></div>';
  var cat = 'All', q = '', all = [];
  function draw() {
    $('tchips').innerHTML = ['All'].concat(TP.categories).map(function (c) { return '<button class="chip' + (c === cat ? ' on' : '') + '" data-c="' + esc(c) + '">' + esc(c) + '</button>'; }).join('') + '<input type="text" id="tq" placeholder="Search templates" value="' + esc(q) + '" aria-label="Search templates">';
    var list = all.filter(function (t) { return (cat === 'All' || t.category === cat) && (!q || (t.name + ' ' + (t.description || '') + ' ' + (t.author || '')).toLowerCase().indexOf(q) >= 0); });
    $('tgrid').innerHTML = '<button class="tcard plus" data-a="newtpl"><div class="tthumb" style="height:96px">+ Create<br>Template</div><div class="tn">Share your own</div><div class="td">Build a deck, then publish it for everyone.</div></button>' + list.map(function (t) { return '<button class="tcard" data-t="' + esc(t.id) + '"><div class="tthumb" data-tid="' + esc(t.id) + '"></div><div class="tn">' + esc(t.name) + '</div><div class="td">' + esc(t.description || '') + '</div>' + (t.builtin ? '' : '<span class="tb">by ' + esc(t.author || 'a wizard') + '</span>' + (t.mine ? ' <span class="tdel" data-del="' + esc(t.id) + '" role="button" tabindex="0">Delete</span>' : '')) + '</button>'; }).join('');
    Array.prototype.forEach.call($('tgrid').querySelectorAll('.tthumb[data-tid]'), function (b) { b._t = all.filter(function (x) { return x.id === b.dataset.tid; })[0]; });
    fitThumbs($('tgrid'));
    var qi = $('tq'); if (qi && q) { qi.focus(); qi.setSelectionRange(q.length, q.length); }
  }
  function load() { all = TP.list.concat((tplCache || []).map(function (t) { return Object.assign({}, t, { category: t.category || 'Other' }); })); draw(); }
  load(); loadTemplates().then(function () { if (!$('start').hidden) load(); });
  m.onclick = function (e) {
    var c = e.target.closest('[data-c]'); if (c) { cat = c.dataset.c; draw(); return; }
    var d = e.target.closest('[data-del]'); if (d && d.classList.contains('tdel')) { e.stopPropagation(); if (confirm('Delete this template for everyone?')) api('/api/studio/templates/' + d.dataset.del, { method: 'DELETE' }).then(function (r) { if (r.ok) { toast('Template deleted'); loadTemplates(true).then(load); } else toast(r.data.error || 'Could not delete', true); }); return; }
    var a = e.target.closest('[data-a]'); if (a) { var v = a.dataset.a; if (v === 'blank') return useTemplate(TP.list[0]); if (v === 'open') return $('file-in').click(); if (v === 'draft') { var dr = null; try { dr = JSON.parse(LS.get('wz-slides-draft:local')); } catch (x) {} var o = dr && parseBody(dr.body); if (o) { setDeck(o, dr.title, null, null); closeStart(); } return; } if (v === 'newtpl') return startTplMode(); }
    var t = e.target.closest('[data-t]'); if (t) { var tpl = all.filter(function (x) { return x.id === t.dataset.t; })[0]; if (tpl) useTemplate(tpl); return; }
    var r = e.target.closest('.ditem'); if (r) { closeStart(); openDoc(r.dataset.id); }
  };
  m.oninput = function (e) { if (e.target.id === 'tq') { q = e.target.value.trim().toLowerCase(); draw(); } };
  if (signedIn) api('/api/studio/docs?kind=slides').then(function (r) { var l = r.ok ? (r.data.docs || []).slice(0, 6) : []; if (!l.length || $('start').hidden) return; $('recent-box').innerHTML = '<h2>Recent</h2><div class="recent">' + l.map(function (d) { return itemHtml(d, false); }).join('') + '</div>'; });
}
function useTemplate(t) {
  function go(d) { return flush().then(function () { banner(null); tplMode = false; $('tplchip').hidden = true; setDeck(d, t.id === 'b-blank' ? 'Untitled presentation' : t.name, null, null); LS.del('wz-slides-draft:local'); if (t.id !== 'b-blank') { cur.dirty = true; markDirty(); } setStatus(signedIn ? (t.id === 'b-blank' ? 'Ready' : 'Unsaved changes\u2026') : 'Not signed in \u00b7 kept on this device only', signedIn ? '' : 'warn'); closeStart(); closeDrawer(); }); }
  if (t.build) return go(t.build());
  api('/api/studio/templates/' + encodeURIComponent(t.id)).then(function (r) { if (!r.ok) { toast(r.data.error || 'Could not open that template.', true); return; } var o = parseBody(r.data.body); if (!o) { toast('That template is damaged.', true); return; } go(o); });
}
function startTplMode() { if (!signedIn) { toast('Sign in to share templates.', true); return; } flush().then(function () { setDeck(blankDeck(), 'My template', null, null); tplMode = true; $('tplchip').hidden = false; closeStart(); toast('Build your deck, then press \u201cPublish template\u201d.', false, 6500); }); }
function publishTpl() {
  if (!signedIn) { toast('Sign in to share templates.', true); return; } if (isBlankDeck()) { toast('Add some content first. A template needs something to start from.', true); return; }
  var opts = TP.categories.map(function (c) { return '<option>' + esc(c) + '</option>'; }).join('');
  ask('Publish as template', '<p>Everyone using Wizard Studio will be able to see and use this template. Remove any private details first.</p><label for="tn">Name</label><input type="text" id="tn" name="name" maxlength="80" value="' + esc(titleEl.value === 'Untitled presentation' ? '' : titleEl.value) + '"><label for="td">Short description</label><input type="text" id="td" name="description" maxlength="200"><label for="tc2">Category</label><select name="category" id="tc2">' + opts + '</select>', 'Publish', '#tn').then(function (v) {
    if (!v) return; if (!v.name.trim()) { toast('Give the template a name.', true); return; }
    api('/api/studio/templates', { method: 'POST', json: { kind: 'slides', name: v.name.trim(), description: v.description.trim(), category: v.category, body: bodyJson() } }).then(function (r) { if (!r.ok) { toast(r.data.error || 'Could not publish.', true, 6000); return; } toast('Published. Everyone can use \u201c' + v.name.trim() + '\u201d now.'); tplMode = false; $('tplchip').hidden = true; tplCache = null; loadTemplates(true); });
  });
}
$('tpl-pub').onclick = publishTpl;
function renderMine(m) {
  m.innerHTML = '<h1>My <em>decks</em></h1><div class="sub">Saved in your Wizard account.</div><div class="recent" id="mine-l"></div>'; var box = $('mine-l');
  if (!signedIn) { box.innerHTML = '<div class="dempty">Sign in to keep presentations in your account. <a class="btn gold" href="https://wizardecosystem.dev/" target="_blank" rel="noopener">Sign in</a></div>'; return; }
  api('/api/studio/docs?kind=slides').then(function (r) { var l = r.ok ? (r.data.docs || []) : []; box.innerHTML = l.length ? l.map(function (d) { return itemHtml(d, true); }).join('') : '<div class="dempty">No presentations yet.</div>'; });
  m.onclick = function (e) { var x = e.target.closest('[data-del]'); if (x) { e.stopPropagation(); delDoc(x.dataset.del, function () { renderMine(m); }); return; } var it = e.target.closest('.ditem'); if (it) { closeStart(); openDoc(it.dataset.id); } };
}
function renderSave(m) {
  m.innerHTML = '<h1>Save a <em>copy</em></h1><div class="sub">To a file on your device. Your deck is also kept in your account while you are signed in.</div><div class="cards"><button class="bigact" data-f="pptx"><b>PowerPoint &middot; .pptx</b><span>The usual choice. Opens everywhere. (Ctrl+S)</span></button><button class="bigact" data-f="odp"><b>OpenDocument &middot; .odp</b><span>The open standard. LibreOffice and friends.</span></button><button class="bigact" data-f="pdf"><b>PDF / Print</b><span>Opens the print window. Choose &ldquo;Save as PDF&rdquo;.</span></button></div><p class="sub" style="margin-top:18px">Text, shapes, pictures and speaker notes are saved. There are no transitions or animations.</p>';
  m.onclick = function (e) { var b = e.target.closest('[data-f]'); if (b) { closeStart(); exportAs(b.dataset.f); } };
}
/* ---------- palette ---------- */
var CMDS = [['New presentation', 'File', function () { openStart('create'); }], ['Templates', 'File', function () { openStart('create'); }], ['Open a file', 'File', function () { $('file-in').click(); }], ['My decks', 'File', function () { openStart('mine'); }], ['Save to device (.pptx)', 'Ctrl+S', function () { exportAs('pptx'); }], ['Save as .odp', 'File', function () { exportAs('odp'); }], ['Print / Save as PDF', 'Ctrl+P', printDeck], ['Publish as template', 'File', publishTpl],
  ['Present from start', 'View', function () { startPresent(0); }], ['Present from this slide', 'View', function () { startPresent(si); }],
  ['New slide', 'Home', function () { addSlide('content', si); }], ['Duplicate slide', 'Home', function () { $('s-dup').click(); }], ['Delete slide', 'Home', function () { $('s-del').click(); }], ['Slide layout', 'Home', function () { $('s-layout').click(); }], ['Bold', 'Home', function () { toggleFmt('b'); }], ['Italic', 'Home', function () { toggleFmt('i'); }],
  ['Insert text box', 'Insert', function () { $('i-text').click(); }], ['Insert shape', 'Insert', function () { $('i-shape').click(); }], ['Insert picture', 'Insert', function () { $('i-img').click(); }], ['Insert picture from link', 'Insert', function () { $('i-url').click(); }], ['Insert slide number', 'Insert', function () { $('i-num').click(); }],
  ['Themes', 'Design', function () { $('d-themes').click(); }], ['Slide size', 'Design', function () { $('d-size').click(); }], ['Toggle speaker notes', 'View', function () { $('v-notes').click(); }], ['Toggle slide strip', 'View', function () { $('v-rail').click(); }],
  ['Photos from Unsplash', 'Insert', function () { $('i-web').click(); }], ['Rotate right 90\u00b0', 'Home', function () { rotBy(90); }], ['Rotate left 90\u00b0', 'Home', function () { rotBy(-90); }], ['Animate tab', 'Tabs', function () { showTab('animate'); }], ['Apply transition to all slides', 'Animate', function () { $('t-all').click(); }], ['Preview slide with animations', 'Animate', function () { startPresent(si); }],
  ['Undo', 'Ctrl+Z', undo], ['Redo', 'Ctrl+Y', redo],
  ['Home tab', 'Tabs', function () { showTab('home'); }], ['Insert tab', 'Tabs', function () { showTab('insert'); }], ['Design tab', 'Tabs', function () { showTab('design'); }], ['View tab', 'Tabs', function () { showTab('view'); }]];
var palSel = 0, palList = [];
function palDraw() { var q = $('pal-in').value.trim().toLowerCase(); palList = CMDS.filter(function (c) { return !q || (c[0] + ' ' + c[1]).toLowerCase().indexOf(q) >= 0; }); palSel = Math.min(palSel, Math.max(0, palList.length - 1)); $('pal-list').innerHTML = palList.map(function (c, i) { return '<button type="button" role="option" data-i="' + i + '" class="' + (i === palSel ? 'on' : '') + '">' + esc(c[0]) + '<span>' + esc(c[1]) + '</span></button>'; }).join('') || '<div class="dempty">Nothing like that here.</div>'; }
function openPal() { $('pal').hidden = false; $('pal-in').value = ''; palSel = 0; palDraw(); $('pal-in').focus(); } function closePal() { $('pal').hidden = true; $('stagewrap').focus({ preventScroll: true }); }
function palRun(i) { var c = palList[i]; closePal(); if (c) setTimeout(c[2], 10); }
$('pal-btn').onclick = openPal; $('pal-in').oninput = function () { palSel = 0; palDraw(); }; $('pal-list').onclick = function (e) { var b = e.target.closest('[data-i]'); if (b) palRun(+b.dataset.i); }; $('pal').onclick = function (e) { if (e.target === $('pal')) closePal(); };
$('pal-in').onkeydown = function (e) { if (e.key === 'ArrowDown') { e.preventDefault(); palSel = Math.min(palList.length - 1, palSel + 1); palDraw(); } else if (e.key === 'ArrowUp') { e.preventDefault(); palSel = Math.max(0, palSel - 1); palDraw(); } else if (e.key === 'Enter') { e.preventDefault(); palRun(palSel); } else if (e.key === 'Escape') closePal(); };
/* ---------- shortcuts / lifecycle ---------- */
$('save-btn').onclick = function () { flush(); exportAs('pptx'); };
document.addEventListener('keydown', function (e) {
  var mod = e.ctrlKey || e.metaKey, k = (e.key || '').toLowerCase();
  if (mod && k === 's') { e.preventDefault(); flush(); exportAs('pptx'); } else if (mod && k === 'p') { e.preventDefault(); printDeck(); } else if (mod && k === '/') { e.preventDefault(); openPal(); } else if (mod && k === 'o') { e.preventDefault(); $('file-in').click(); }
  else if (e.key === 'Escape') { if (!$('pal').hidden) closePal(); else if (!$('ctx').hidden) hideCtx(); else if (!$('side').hidden) closeSide(); else if (!$('start').hidden && $('modal').hidden) closeStart(); else if (!$('drawer').hidden) closeDrawer(); }
}, true);
window.addEventListener('beforeunload', function (e) { if (cur.dirty) { writeDraft(); e.preventDefault(); e.returnValue = ''; } });
document.addEventListener('visibilitychange', function () { if (document.hidden && cur.dirty) { writeDraft(); flush(); } });
window.addEventListener('online', function () { if (cur.dirty) save(); });
window.addEventListener('hashchange', function () { var id = location.hash.slice(1); if (id && id !== cur.id) flush().then(function () { openDoc(id); }); });
window.addEventListener('resize', function () { if ($('start').hidden) { layoutStage(); drawStage(); } });
/* ---------- boot ---------- */
layoutStage(); drawStage(); drawRail(); updUndo(); syncUI(); $('notes').value = SL().notes || '';
window.__wiz = { get deck() { return deck; }, get cur() { return cur; }, get sel() { return sel; }, get si() { return si; }, setSel: function (s) { sel = s; paintSel(); }, beginEdit: beginEdit, commitEdit: commitEdit, snap: snap, changed: changed };
checkAuth().then(function () {
  var id = location.hash.slice(1) || null;
  if (!signedIn) { setStatus('Not signed in \u00b7 kept on this device only', 'warn'); banner('You are not signed in, so presentations stay on this device. <a href="https://wizardecosystem.dev/" target="_blank" rel="noopener">Sign in</a> to save them to your account. You can still save files to your device.'); }
  if (id && /^[0-9a-f]{32}$/.test(id) && signedIn) return openDoc(id);
  setStatus(signedIn ? 'Ready' : 'Not signed in \u00b7 kept on this device only', signedIn ? '' : 'warn'); openStart('create');
});
})();
