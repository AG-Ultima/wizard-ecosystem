/* Wizard Docs editor */
(function () {
'use strict';
var API = 'https://arnav0928.pythonanywhere.com';
var $ = function (id) { return document.getElementById(id); };
var page = $('page'), titleEl = $('title'), statusEl = $('status');
var F = window.WizFormats;

/* ---------- storage helpers that never throw ---------- */
var LS = {
  get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set: function (k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } },
  del: function (k) { try { localStorage.removeItem(k); } catch (e) {} }
};

/* ---------- sanitising ---------- */
var OK_TAGS = ['p','div','br','h1','h2','h3','h4','h5','h6','blockquote','pre','code','ul','ol','li','b','strong','i','em','u','s','strike','del','sub','sup','span','a','img','table','thead','tbody','tfoot','tr','td','th','hr','font'];
var OK_ATTR = ['href','src','alt','width','height','colspan','rowspan','start','style','align','size','color','face','data-pb'];
var OK_CSS = { 'color': 1, 'background-color': 1, 'font-size': 1, 'font-family': 1, 'text-align': 1, 'font-weight': 1, 'font-style': 1, 'text-decoration': 1, 'text-decoration-line': 1, 'vertical-align': 1, 'line-height': 1, 'margin-top': 1, 'margin-bottom': 1, 'margin-left': 1, 'text-indent': 1 };
DOMPurify.addHook('afterSanitizeAttributes', function (node) {
  if (node.hasAttribute && node.hasAttribute('style')) {
    var keep = [];
    (node.getAttribute('style') || '').split(';').forEach(function (d) {
      var i = d.indexOf(':'); if (i < 0) return;
      var k = d.slice(0, i).trim().toLowerCase(), v = d.slice(i + 1).trim();
      if (OK_CSS[k] && !/url\s*\(|expression|javascript:|[<>]/i.test(v)) keep.push(k + ':' + v);
    });
    if (keep.length) node.setAttribute('style', keep.join(';')); else node.removeAttribute('style');
  }
  if (node.tagName === 'A') { node.setAttribute('rel', 'noopener noreferrer'); node.setAttribute('target', '_blank'); }
});
function clean(html) {
  return DOMPurify.sanitize(html || '', { ALLOWED_TAGS: OK_TAGS, ALLOWED_ATTR: OK_ATTR, ALLOWED_URI_REGEXP: /^(?:https?:|mailto:|tel:|data:image\/(?:png|jpe?g|gif);base64,|#)/i, KEEP_CONTENT: true });
}

/* ---------- toast / status / modal ---------- */
var toastT;
function toast(msg, err, ms) {
  var t = $('toast'); t.textContent = msg; t.className = 'toast' + (err ? ' err' : ''); t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(function () { t.hidden = true; }, ms || 4200);
}
function setStatus(txt, cls) { statusEl.textContent = txt; statusEl.className = 'status' + (cls ? ' ' + cls : ''); }
function ask(title, bodyHtml, okLabel, focusSel) {
  return new Promise(function (resolve) {
    $('mtitle').textContent = title; $('mbody').innerHTML = bodyHtml; $('mok').textContent = okLabel || 'OK'; $('modal').hidden = false;
    var f = $('mbody').querySelector(focusSel || 'input'); if (f) setTimeout(function () { f.focus(); f.select && f.select(); }, 20);
    function done(v) { $('modal').hidden = true; $('mform').onsubmit = null; $('mcancel').onclick = null; resolve(v); }
    $('mform').onsubmit = function (e) { e.preventDefault(); var o = {}; Array.prototype.forEach.call($('mbody').querySelectorAll('input,select,textarea'), function (i) { o[i.name] = i.value; }); done(o); };
    $('mcancel').onclick = function () { done(null); };
  });
}
document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('modal').hidden) $('mcancel').click(); });

/* ---------- account / API ---------- */
var signedIn = false, myName = '';
function api(path, opts) {
  opts = opts || {}; var init = { method: opts.method || 'GET', credentials: 'include', headers: {} };
  if (init.method !== 'GET') init.headers['X-Requested-With'] = 'wizard-studio';
  if (opts.json !== undefined) { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(opts.json); }
  return fetch(API + path, init).then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, status: r.status, data: d || {} }; }); })
    .catch(function () { return { ok: false, status: 0, data: { error: 'offline' } }; });
}
function checkAuth() {
  return fetch(API + '/api/check-auth', { credentials: 'include' }).then(function (r) { return r.json().catch(function () { return {}; }); })
    .then(function (d) { signedIn = !!(d && d.authenticated); var u = d && (d.user || {}); myName = (u.first_name || d.first_name || '') ; }).catch(function () { signedIn = false; });
}

/* ---------- document state ---------- */
var cur = { id: null, updated: null, dirty: false, saving: false, base: null };
var meta = F.normMeta({});
function parseMeta(v) { if (typeof v === 'string') { try { v = JSON.parse(v); } catch (e) { v = null; } } return F.normMeta(v); }
function applyMeta() {
  var d = F.pageDims(meta), st = $('sheet').style, m = meta.margins;
  st.setProperty('--pw', Math.round(d[0] * 96) + 'px'); st.setProperty('--ph', Math.round(d[1] * 96) + 'px');
  st.setProperty('--pt', m.t * 96 + 'px'); st.setProperty('--pr', m.r * 96 + 'px'); st.setProperty('--pb', m.b * 96 + 'px'); st.setProperty('--pl', m.l * 96 + 'px');
  st.setProperty('--f', "'" + meta.font + "'"); st.setProperty('--s', meta.size + 'pt'); st.setProperty('--lh', String(meta.lh)); st.setProperty('--pa', meta.pa + 'pt');
  ['header', 'footer'].forEach(function (k) { var el = $(k === 'header' ? 'hfh' : 'hff'), h = meta[k]; el.textContent = h ? h.text.replace(/\{page\}/g, '1') : ''; el.style.textAlign = h ? h.align : 'left'; });
  function setSel(id, v) { var el = $(id), val = String(v); if (!Array.prototype.some.call(el.options, function (o) { return o.value === val; })) { var o = document.createElement('option'); o.value = val; o.textContent = val; el.appendChild(o); } el.value = val; }
  setSel('m-page', meta.page); setSel('m-orient', meta.orient); setSel('m-lh', meta.lh); setSel('m-pa', meta.pa); setSel('m-font', meta.font); setSel('m-size', meta.size);
  var u = m.t === m.r && m.r === m.b && m.b === m.l; $('m-margins').value = u && /^(1|0\.5|1\.5)$/.test(String(m.t)) ? String(m.t) : 'custom';
}
function setMeta(patch) { var n = Object.assign({}, meta, patch); meta = F.normMeta(n); applyMeta(); markDirty(); }
var saveT, draftT, openSeq = 0;
function bodyHtml() { return clean(page.innerHTML); }
function isBlank() { return !page.textContent.trim() && !page.querySelector('img,table,hr'); }
function words() { var t = page.innerText.replace(/\u00a0/g, ' ').trim(); return t ? t.split(/\s+/).length : 0; }
function updateCount() { var w = words(); $('count').textContent = w.toLocaleString() + (w === 1 ? ' word' : ' words') + ' \u00b7 ' + page.innerText.replace(/\s/g, '').length.toLocaleString() + ' characters'; }
function draftKey() { return 'wz-docs-draft:' + (cur.id || 'local'); }
function writeDraft() { LS.set(draftKey(), JSON.stringify({ t: Date.now(), title: titleEl.value, html: bodyHtml(), meta: meta })); }

function markDirty() {
  cur.dirty = true; updateCount();
  clearTimeout(draftT); draftT = setTimeout(writeDraft, 400);
  clearTimeout(saveT);
  if (!signedIn) { setStatus('Not signed in \u00b7 kept on this device only', 'warn'); return; }
  setStatus('Unsaved changes\u2026'); saveT = setTimeout(save, 1300);
}
function save(force) {
  if (!signedIn || cur.saving) { if (cur.saving) { clearTimeout(saveT); saveT = setTimeout(save, 700); } return Promise.resolve(); }
  if (!cur.dirty && !force) return Promise.resolve();
  if (!cur.id && isBlank() && (titleEl.value === 'Untitled document' || !titleEl.value.trim())) { cur.dirty = false; setStatus('Ready'); return Promise.resolve(); }
  cur.saving = true; setStatus('Saving\u2026');
  var html = bodyHtml(), title = titleEl.value.trim() || 'Untitled document', snapshotDirtyAt = Date.now();
  var req = cur.id
    ? api('/api/studio/docs/' + cur.id, { method: 'PUT', json: { title: title, body: html, meta: meta, base: cur.base, force: force === 'force' } })
    : api('/api/studio/docs', { method: 'POST', json: { title: title, body: html, meta: meta } });
  return req.then(function (r) {
    cur.saving = false;
    if (r.ok) {
      if (!cur.id) { LS.del('wz-docs-draft:local'); cur.id = r.data.id; history.replaceState(null, '', '#' + cur.id); LS.set('wz-docs-last', cur.id); }
      cur.base = r.data.updated; cur.dirty = (bodyHtml() !== html) || (titleEl.value.trim() !== title && !!titleEl.value.trim());
      LS.del(draftKey()); setStatus(cur.dirty ? 'Unsaved changes\u2026' : 'Saved to your account');
      if (cur.dirty) { clearTimeout(saveT); saveT = setTimeout(save, 900); }
      if (!$('drawer').hidden) loadList();
    } else if (r.status === 409) { conflict(); }
    else if (r.status === 401) { signedIn = false; setStatus('Signed out \u00b7 kept on this device only', 'bad'); banner('You were signed out. Your work is kept on this device. <a href="https://wizardecosystem.dev/" target="_blank" rel="noopener">Sign in</a> again, then keep editing.'); }
    else if (r.status === 0) { setStatus('Offline \u00b7 kept on this device', 'warn'); clearTimeout(saveT); saveT = setTimeout(save, 8000); }
    else { setStatus(r.data.error || 'Could not save', 'bad'); toast(r.data.error || 'Could not save to your account.', true); }
  });
}
function conflict() {
  setStatus('Changed somewhere else', 'bad');
  banner('This document was changed in another tab or on another device. <button id="cf-load">Load the newer version</button> <button id="cf-keep">Keep mine</button>');
  $('cf-load').onclick = function () { cur.dirty = false; LS.del(draftKey()); openDoc(cur.id); };
  $('cf-keep').onclick = function () { banner(null); save('force'); };
}
function banner(html) { var b = $('banner'); if (!html) { b.hidden = true; b.innerHTML = ''; return; } b.innerHTML = html; b.hidden = false; }
function flush() { clearTimeout(saveT); return cur.dirty ? save() : Promise.resolve(); }

function setDoc(html, title, id, updated, m) {
  meta = F.normMeta(m); applyMeta();
  page.innerHTML = clean(html) || '<p><br></p>';
  if (!page.firstChild) page.innerHTML = '<p><br></p>';
  titleEl.value = title || 'Untitled document'; document.title = (title || 'Untitled document') + ' \u00b7 Wizard Docs';
  cur = { id: id || null, updated: updated || null, base: updated || null, dirty: false, saving: false };
  history.replaceState(null, '', id ? '#' + id : location.pathname + location.search);
  updateCount(); hideBars();
}
function openDoc(id) {
  var seq = ++openSeq; setStatus('Opening\u2026');
  return api('/api/studio/docs/' + encodeURIComponent(id)).then(function (r) {
    if (seq !== openSeq) return;
    if (!r.ok) { setStatus(r.status === 404 ? 'That document no longer exists' : 'Could not open it', 'bad'); if (r.status === 404) newDoc(true); return; }
    setDoc(r.data.body, r.data.title, r.data.id, r.data.updated, parseMeta(r.data.meta)); LS.set('wz-docs-last', r.data.id); setStatus('Saved to your account');
    var d = LS.get('wz-docs-draft:' + r.data.id), dr = null; try { dr = d && JSON.parse(d); } catch (e) {}
    if (dr && dr.t > r.data.updated * 1000 && dr.html && clean(dr.html) !== clean(r.data.body)) {
      banner('Found newer changes on this device that were never saved. <button id="rc-y">Restore them</button> <button id="rc-n">Discard</button>');
      $('rc-y').onclick = function () { page.innerHTML = clean(dr.html); if (dr.meta) { meta = F.normMeta(dr.meta); applyMeta(); } titleEl.value = dr.title || titleEl.value; banner(null); markDirty(); };
      $('rc-n').onclick = function () { LS.del('wz-docs-draft:' + r.data.id); banner(null); };
    } else banner(null);
  });
}
function newDoc(silent) {
  return flush().then(function () { banner(null); setDoc('<p><br></p>', 'Untitled document', null, null); setStatus(signedIn ? 'Ready' : 'Not signed in \u00b7 kept on this device only', signedIn ? '' : 'warn'); page.focus(); closeDrawer(); if (!silent) toast('New document'); });
}

/* ---------- drawer: my documents ---------- */
function ago(t) { var s = Date.now() / 1000 - t; if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + ' min ago'; if (s < 86400) return Math.floor(s / 3600) + ' h ago'; return new Date(t * 1000).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }); }
function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function loadList() {
  var box = $('dlist');
  if (!signedIn) { box.innerHTML = '<div class="dempty">Sign in to keep your documents in your Wizard account and open them anywhere.<br><br><a class="btn gold" href="https://wizardecosystem.dev/" target="_blank" rel="noopener">Sign in</a></div>'; return; }
  api('/api/studio/docs').then(function (r) {
    if (!r.ok) { box.innerHTML = '<div class="dempty">Could not load your documents.</div>'; return; }
    var docs = r.data.docs || [];
    box.innerHTML = docs.length ? docs.map(function (d) {
      return '<div class="ditem' + (d.id === cur.id ? ' cur' : '') + '" data-id="' + d.id + '" tabindex="0" role="button"><div><div class="t">' + esc(d.title) + '</div><div class="p">' + esc(d.preview || 'Empty document') + '</div><div class="w">' + ago(d.updated) + '</div></div><button class="x" data-del="' + d.id + '" aria-label="Delete ' + esc(d.title) + '" title="Delete">&times;</button></div>';
    }).join('') : '<div class="dempty">No documents yet. Start writing and it will appear here.</div>';
  });
}
function openDrawer() { $('drawer').hidden = false; $('scrim').hidden = false; loadList(); }
function closeDrawer() { $('drawer').hidden = true; $('scrim').hidden = true; }
$('docs-btn').onclick = openDrawer; $('drawer-x').onclick = closeDrawer; $('scrim').onclick = closeDrawer;
$('new-btn').onclick = function () { closeDrawer(); openStart('create'); };
$('dlist').addEventListener('click', function (e) {
  var del = e.target.closest('[data-del]');
  if (del) {
    e.stopPropagation(); var id = del.dataset.del;
    if (!confirm('Delete this document? This cannot be undone.')) return;
    api('/api/studio/docs/' + id, { method: 'DELETE' }).then(function (r) { if (!r.ok) { toast(r.data.error || 'Could not delete', true); return; } LS.del('wz-docs-draft:' + id); if (id === cur.id) newDoc(true); loadList(); toast('Document deleted'); });
    return;
  }
  var it = e.target.closest('.ditem'); if (!it) return;
  flush().then(function () { closeDrawer(); openDoc(it.dataset.id); });
});
$('dlist').addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.classList.contains('ditem')) e.target.click(); });

/* ---------- selection helpers ---------- */
var savedRange = null;
document.addEventListener('selectionchange', function () {
  var s = getSelection(); if (s.rangeCount && page.contains(s.anchorNode)) { savedRange = s.getRangeAt(0).cloneRange(); syncTools(); contextBars(); }
});
function focusEditor() { page.focus(); if (savedRange) { var s = getSelection(); s.removeAllRanges(); s.addRange(savedRange); } }
function exec(cmd, val) { focusEditor(); document.execCommand('styleWithCSS', false, true); var ok = document.execCommand(cmd, false, val === undefined ? null : val); markDirty(); syncTools(); return ok; }
document.execCommand('defaultParagraphSeparator', false, 'p');

/* ---------- toolbar ---------- */
Array.prototype.forEach.call(document.querySelectorAll('.tools'), function (t) { t.addEventListener('mousedown', function (e) { if (!e.target.closest('select, .color')) e.preventDefault(); }); });
$('tools').addEventListener('click', function (e) {
  var b = e.target.closest('button[data-cmd]'); if (!b) return;
  exec(b.dataset.cmd);
});
$('block').onchange = function () { var v = this.value; exec('formatBlock', v === 'blockquote' ? 'blockquote' : '<' + v + '>'); if (v === 'blockquote') fixQuote(); };
function fixQuote() { page.querySelectorAll('blockquote').forEach(function (q) { if (!q.querySelector('p,div,h1,h2,h3')) { var p = document.createElement('p'); while (q.firstChild) p.appendChild(q.firstChild); q.appendChild(p); } }); }
$('font').onchange = function () { if (this.value) exec('fontName', this.value); else exec('removeFormat'); };
$('size').onchange = function () {
  var pt = parseFloat(this.value) || 11; focusEditor();
  document.execCommand('styleWithCSS', false, false); document.execCommand('fontSize', false, '7');
  page.querySelectorAll('font[size="7"]').forEach(function (f) { var sp = document.createElement('span'); sp.style.fontSize = pt + 'pt'; while (f.firstChild) sp.appendChild(f.firstChild); f.parentNode.replaceChild(sp, f); });
  page.querySelectorAll('span[style*="xxx-large"]').forEach(function (sp) { sp.style.fontSize = pt + 'pt'; });
  markDirty();
};
$('fcolor').oninput = function () { $('fc-a').style.setProperty('--c', this.value); exec('foreColor', this.value); };
$('bcolor').oninput = function () { $('bc-a').style.setProperty('--c', this.value); exec('hiliteColor', this.value); };
function syncTools() {
  document.querySelectorAll('.tools [data-cmd]').forEach(function (b) { var c = b.dataset.cmd; if (/^(bold|italic|underline|strikeThrough|subscript|superscript|justify|insert)/.test(c)) { var on = false; try { on = document.queryCommandState(c); } catch (e) {} b.classList.toggle('on', on); } });
  var v = ''; try { v = (document.queryCommandValue('formatBlock') || '').toLowerCase().replace(/[<>]/g, ''); } catch (e) {}
  $('block').value = /^(h1|h2|h3|blockquote|pre)$/.test(v) ? v : 'p';
}

/* ---------- link ---------- */
function anchorAtSel() { var s = getSelection(); var n = s.anchorNode; while (n && n !== page) { if (n.nodeType === 1 && n.tagName === 'A') return n; n = n.parentNode; } return null; }
function doLink() {
  var a = anchorAtSel(), sel = savedRange && savedRange.toString();
  ask(a ? 'Edit link' : 'Add link', '<label for="lk">Web address</label><input type="url" id="lk" name="url" placeholder="https://" value="' + esc(a ? a.getAttribute('href') : '') + '" autocomplete="off">' + (a ? '<p style="margin-top:10px">Clear the address to remove the link.</p>' : ''), 'Apply', '#lk').then(function (v) {
    if (!v) { focusEditor(); return; }
    var url = v.url.trim();
    if (!url) { if (a) exec('unlink'); return; }
    if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) url = /@/.test(url) && !/\//.test(url) ? 'mailto:' + url : 'https://' + url;
    if (!/^(https?:|mailto:|tel:)/i.test(url)) { toast('Only web, email and phone links are allowed.', true); return; }
    focusEditor();
    if (!sel && !a) document.execCommand('insertHTML', false, '<a href="' + esc(url) + '">' + esc(url) + '</a>'); else document.execCommand('createLink', false, url);
    markDirty();
  });
}
$('link-btn').onclick = doLink;

/* ---------- image ---------- */
$('img-btn').onclick = function () { $('img-in').click(); };
$('img-in').onchange = function () { var f = this.files[0]; this.value = ''; if (f) insertImageFile(f); };
function insertImageFile(file, capHtml) {
  if (!/^image\/(png|jpeg|gif)$/.test(file.type)) { toast('Use a PNG, JPEG or GIF image.', true); return; }
  var url = URL.createObjectURL(file), im = new Image();
  im.onload = function () {
    var w = im.naturalWidth, h = im.naturalHeight, out = null;
    try {
      if (file.type !== 'image/gif' && (w > 1600 || file.size > 1.5e6)) {            // keep documents light
        var sc = Math.min(1, 1600 / w), c = document.createElement('canvas'); c.width = Math.round(w * sc); c.height = Math.round(h * sc);
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); out = c.toDataURL(file.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.86);
        if (out.length > file.size * 1.4 + 100 && file.size < 1.5e6) out = null; w = c.width; h = c.height;
      }
    } catch (e) { out = null; }
    URL.revokeObjectURL(url);
    function put(src) {
      var dw = Math.min(w, 576), dh = Math.round(h * dw / w);
      focusEditor(); document.execCommand('insertHTML', false, capHtml ? '<p style="text-align:center"><img src="' + src + '" width="' + dw + '" height="' + dh + '" alt="' + esc(capHtml.alt || '') + '"></p>' + capHtml.html : '<img src="' + src + '" width="' + dw + '" height="' + dh + '" alt="">'); markDirty();
      if (page.innerHTML.length > 7e6) toast('This document is getting very large (images). Saving to your account may fail above 8 MB.', true, 7000);
    }
    if (out) put(out); else { var r = new FileReader(); r.onload = function () { put(r.result); }; r.readAsDataURL(file); }
  };
  im.onerror = function () { URL.revokeObjectURL(url); toast('That image could not be read.', true); };
  im.src = url;
}
var selImg = null;
function hideBars() { $('imgbar').hidden = true; $('tblbar').hidden = true; if (selImg) { selImg.classList.remove('sel'); selImg = null; } }
page.addEventListener('click', function (e) {
  if (selImg) selImg.classList.remove('sel'); selImg = null; $('imgbar').hidden = true;
  if (e.target.tagName === 'IMG') {
    selImg = e.target; selImg.classList.add('sel'); var r = selImg.getBoundingClientRect(), b = $('imgbar'); b.hidden = false;
    b.style.left = Math.max(8, Math.min(innerWidth - b.offsetWidth - 8, r.left)) + 'px'; b.style.top = Math.max(60, r.top - 44) + 'px';
  }
});
$('imgbar').addEventListener('mousedown', function (e) { e.preventDefault(); });
$('imgbar').addEventListener('click', function (e) {
  var b = e.target.closest('button'); if (!b || !selImg) return;
  if (b.dataset.w === 'del') { selImg.remove(); hideBars(); markDirty(); return; }
  var nat = selImg.naturalWidth || 1, full = Math.min(nat, 624), w = Math.round(full * parseInt(b.dataset.w, 10) / 100);
  selImg.setAttribute('width', w); selImg.setAttribute('height', Math.round(w * selImg.naturalHeight / nat)); markDirty();
});

/* ---------- table ---------- */
$('tbl-btn').onclick = function () {
  ask('Insert table', '<div class="row2"><div><label for="tr">Rows</label><input type="number" id="tr" name="r" min="1" max="30" value="3"></div><div><label for="tc">Columns</label><input type="number" id="tc" name="c" min="1" max="10" value="3"></div></div>', 'Insert', '#tr').then(function (v) {
    if (!v) { focusEditor(); return; }
    var r = Math.max(1, Math.min(30, parseInt(v.r, 10) || 3)), c = Math.max(1, Math.min(10, parseInt(v.c, 10) || 3)), h = '<table><tbody>';
    for (var i = 0; i < r; i++) { h += '<tr>'; for (var j = 0; j < c; j++) h += (i === 0 ? '<th><p><br></p></th>' : '<td><p><br></p></td>'); h += '</tr>'; }
    focusEditor(); document.execCommand('insertHTML', false, h.replace('<table>', '<table data-new="1">') + '</tbody></table><p><br></p>');
    var nt = page.querySelector('table[data-new]');
    if (nt) { nt.removeAttribute('data-new'); var c0 = nt.querySelector('th p, td p'); if (c0) { var rg = document.createRange(); rg.setStart(c0, 0); rg.collapse(true); var se = getSelection(); se.removeAllRanges(); se.addRange(rg); } }
    markDirty();
  });
};
$('hr-btn').onclick = function () { focusEditor(); document.execCommand('insertHorizontalRule'); markDirty(); };
function cellAtSel() { var s = getSelection(), n = s.anchorNode; while (n && n !== page) { if (n.nodeType === 1 && (n.tagName === 'TD' || n.tagName === 'TH')) return n; n = n.parentNode; } return null; }
function contextBars() {
  var c = cellAtSel(), b = $('tblbar');
  if (!c) { b.hidden = true; return; }
  var t = c.closest('table'), r = t.getBoundingClientRect(); b.hidden = false;
  b.style.left = Math.max(8, Math.min(innerWidth - b.offsetWidth - 8, r.left)) + 'px'; b.style.top = Math.max(60, r.top - 44) + 'px';
}
$('tblbar').addEventListener('mousedown', function (e) { e.preventDefault(); });
$('tblbar').addEventListener('click', function (e) {
  var b = e.target.closest('button'); if (!b) return; var c = cellAtSel(); if (!c) return; var tr = c.parentNode, t = c.closest('table'), idx = Array.prototype.indexOf.call(tr.children, c), act = b.dataset.t;
  var complex = t.querySelector('[colspan],[rowspan]');
  function mk(tag) { var x = document.createElement(tag); x.innerHTML = '<p><br></p>'; return x; }
  if (act === 'del') { t.remove(); $('tblbar').hidden = true; }
  else if (complex && /col/.test(act)) { toast('This table has merged cells, so columns can\u2019t be changed here.', true); return; }
  else if (act === 'row+') { var nr = document.createElement('tr'); Array.prototype.forEach.call(tr.children, function (x) { nr.appendChild(mk('td')); }); tr.parentNode.insertBefore(nr, tr.nextSibling); }
  else if (act === 'row-') { if (t.rows.length < 2) t.remove(); else tr.remove(); }
  else if (act === 'col+') { Array.prototype.forEach.call(t.rows, function (r) { var x = mk(r.children[idx] && r.children[idx].tagName === 'TH' ? 'th' : 'td'); r.insertBefore(x, r.children[idx + 1] || null); }); }
  else if (act === 'col-') { if (tr.children.length < 2) t.remove(); else Array.prototype.forEach.call(t.rows, function (r) { if (r.children[idx]) r.children[idx].remove(); }); }
  markDirty();
});
document.addEventListener('scroll', function () { contextBars(); }, true);

/* ---------- paste / drop ---------- */
page.addEventListener('paste', function (e) {
  var cd = e.clipboardData; if (!cd) return;
  var files = Array.prototype.filter.call(cd.files || [], function (f) { return /^image\//.test(f.type); });
  if (files.length && !cd.getData('text/html')) { e.preventDefault(); insertImageFile(files[0]); return; }
  var html = cd.getData('text/html');
  if (html) { e.preventDefault(); focusEditor(); document.execCommand('insertHTML', false, clean(html.replace(/<!--[\s\S]*?-->/g, ''))); markDirty(); }
});
var dragN = 0;
window.addEventListener('dragenter', function (e) { if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') >= 0) { dragN++; $('drop').hidden = false; } });
window.addEventListener('dragleave', function () { dragN = Math.max(0, dragN - 1); if (!dragN) $('drop').hidden = true; });
window.addEventListener('dragover', function (e) { if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') >= 0) e.preventDefault(); });
window.addEventListener('drop', function (e) {
  dragN = 0; $('drop').hidden = true; var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (!f) return; e.preventDefault();
  if (/^image\//.test(f.type)) insertImageFile(f); else openFile(f);
});
page.addEventListener('input', markDirty);
titleEl.addEventListener('input', function () { document.title = (titleEl.value || 'Untitled document') + ' \u00b7 Wizard Docs'; markDirty(); });
titleEl.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); page.focus(); } });

/* ---------- open / save files ---------- */
function openFile(file) {
  if (file.size > 40 * 1024 * 1024) { toast('That file is too large (40 MB limit).', true); return; }
  setStatus('Opening ' + file.name + '\u2026');
  file.arrayBuffer().then(function (buf) { return F.openBuffer(file.name, buf); }).then(function (res) {
    return flush().then(function () {
      var seq = ++openSeq;
      setDoc(res.html, res.title, null, null, res.meta); cur.dirty = true; markDirty(); closeStart();
      var w = (res.warnings || []).filter(Boolean);
      toast(w.length ? 'Opened \u201c' + res.title + '\u201d. Note: ' + w.join(' ') : 'Opened \u201c' + res.title + '\u201d', false, w.length ? 8000 : 3500);
    });
  }).catch(function (err) { setStatus('Ready'); var em = err && err.message ? err.message : ''; if (!em || /zip|central directory|end of data|signature/i.test(em)) em = 'This file looks damaged, or it is not really a Word or OpenDocument file.'; toast(em, true, 8000); });
}
$('file-in').onchange = function () { var f = this.files[0]; this.value = ''; if (f) openFile(f); };
function fileBase() { var n = (titleEl.value || 'Untitled document').replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 80); return n || 'Untitled document'; }
function download(data, name, mime) {
  var blob = data instanceof Blob ? data : new Blob([data], { type: mime }), url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
}
function exportAs(kind) {
  var html = bodyHtml(), base = fileBase();
  try {
    if (kind === 'docx') return F.htmlToDocx(html, { title: titleEl.value, meta: meta }).then(function (u8) { download(new Blob([u8], { type: F.DOCX_MIME }), base + '.docx'); toast('Saved ' + base + '.docx'); });
    if (kind === 'odt') return F.htmlToOdt(html, { title: titleEl.value, meta: meta }).then(function (u8) { download(new Blob([u8], { type: F.ODT_MIME }), base + '.odt'); toast('Saved ' + base + '.odt'); });
    if (kind === 'html') { download('<!doctype html><html><head><meta charset="utf-8"><title>' + esc(titleEl.value) + '</title><style>body{font-family:Arial,sans-serif;max-width:46em;margin:2em auto;padding:0 1em;line-height:1.4}table{border-collapse:collapse}td,th{border:1px solid #999;padding:4px 8px}blockquote{border-left:3px solid #bbb;margin-left:0;padding-left:1em;color:#555}pre{background:#f4f4f4;padding:8px}img{max-width:100%}</style></head><body>' + html + '</body></html>', base + '.html', 'text/html;charset=utf-8'); return toast('Saved ' + base + '.html'); }
    if (kind === 'txt') { download(page.innerText.replace(/\u00a0/g, ' '), base + '.txt', 'text/plain;charset=utf-8'); return toast('Saved ' + base + '.txt'); }
    if (kind === 'pdf') return printPdf(html);
  } catch (e) { toast('Could not save: ' + (e && e.message || e), true); }
}
function hfCss(h, pos) {
  if (!h) return '';
  var parts = h.text.split('{page}'), c = parts.map(function (t) { return JSON.stringify(t); }).join(' counter(page) ');
  var box = { left: '-left', center: '-center', right: '-right' }[h.align] || '-left';
  return '@page{@' + pos + box + '{content:' + c + ';font:10pt ' + "'" + meta.font + "'" + ',sans-serif;color:#444;}}';
}
function printPdf(html) {
  var d0 = F.pageDims(meta), m = meta.margins, f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'; document.body.appendChild(f);
  var d = f.contentWindow.document, fam = "'" + meta.font + "'";
  var css = '@page{size:' + d0[0] + 'in ' + d0[1] + 'in;margin:' + m.t + 'in ' + m.r + 'in ' + m.b + 'in ' + m.l + 'in}' + hfCss(meta.header, 'top') + hfCss(meta.footer, 'bottom') +
    'body{margin:0;font-family:' + fam + ',Arial,sans-serif;font-size:' + meta.size + 'pt;line-height:' + meta.lh + ';color:#000}p,ul,ol,pre,blockquote,table{margin:0 0 ' + meta.pa + 'pt}h1{font-size:20pt}h2{font-size:16pt}h3{font-size:14pt}h1,h2,h3,h4{margin:16pt 0 4pt;line-height:1.2;page-break-after:avoid}ul,ol{padding-left:36px}blockquote{margin-left:36px;padding-left:12px;border-left:3px solid #bbb;color:#555;font-style:italic}pre{font-family:"Courier New",monospace;font-size:10pt;background:#f4f4f4;padding:6px 8px;white-space:pre-wrap}table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:4px 8px;vertical-align:top}th{background:#f2f2f2;text-align:left}img{max-width:100%;height:auto}hr{border:0;border-top:1px solid #999}hr[data-pb]{border:0;height:0;margin:0;break-after:page}a{color:#0563c1}tr,img{page-break-inside:avoid}';
  d.open(); d.write('<!doctype html><html><head><meta charset="utf-8"><title>' + esc(fileBase()) + '</title><style>' + css + '</style></head><body>' + html + '</body></html>'); d.close();
  setTimeout(function () { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { toast('Printing is blocked here. Use your browser\u2019s Print command.', true); } setTimeout(function () { f.remove(); }, 60000); }, 350);
  toast('In the print window, choose \u201cSave as PDF\u201d to make a PDF.', false, 6000);
}

/* ---------- menus & shortcuts ---------- */

/* ---------- tabs ---------- */
function showTab(t) {
  if (t === 'file') { openStart('create'); return; }
  Array.prototype.forEach.call(document.querySelectorAll('#tabs [data-tab]'), function (b) { b.setAttribute('aria-selected', String(b.dataset.tab === t)); });
  Array.prototype.forEach.call(document.querySelectorAll('.tools'), function (p) { p.hidden = p.dataset.panel !== t; });
}
$('tabs').addEventListener('click', function (e) { var b = e.target.closest('[data-tab]'); if (b) showTab(b.dataset.tab); });

/* ---------- Home extras ---------- */
function selBlocks() {
  focusEditor(); var s = getSelection(); if (!s.rangeCount) return [];
  var r = s.getRangeAt(0), out = [];
  page.querySelectorAll('p,h1,h2,h3,h4,h5,h6,pre,li').forEach(function (b) { if (r.intersectsNode(b) && !b.querySelector('p,h1,h2,h3,li,pre')) out.push(b); });
  if (!out.length && page.firstElementChild) out.push(page.firstElementChild);
  return out;
}
function paraStyle(fn) { selBlocks().forEach(fn); markDirty(); }
$('lh-quick').onchange = function () { var v = this.value; if (!v) return; paraStyle(function (b) { b.style.lineHeight = v; }); this.value = ''; };
$('ind-first').onclick = function () { paraStyle(function (b) { b.style.textIndent = '36pt'; b.style.marginLeft = ''; }); };
$('ind-hang').onclick = function () { paraStyle(function (b) { b.style.marginLeft = '36pt'; b.style.textIndent = '-36pt'; }); };
$('ind-none').onclick = function () { paraStyle(function (b) { b.style.textIndent = ''; b.style.marginLeft = ''; }); };

/* ---------- Layout ---------- */
$('m-page').onchange = function () { setMeta({ page: this.value }); };
$('m-orient').onchange = function () { setMeta({ orient: this.value }); };
$('m-lh').onchange = function () { setMeta({ lh: this.value }); };
$('m-pa').onchange = function () { setMeta({ pa: this.value }); };
$('m-font').onchange = function () { setMeta({ font: this.value }); };
$('m-size').onchange = function () { setMeta({ size: this.value }); };
function customMargins() {
  var m = meta.margins;
  ask('Margins', '<p>In inches.</p><div class="row2"><div><label for="mt">Top</label><input type="number" id="mt" name="t" step="0.05" min="0.2" max="3" value="' + m.t + '"></div><div><label>Bottom</label><input type="number" name="b" step="0.05" min="0.2" max="3" value="' + m.b + '"></div><div><label>Left</label><input type="number" name="l" step="0.05" min="0.2" max="3" value="' + m.l + '"></div><div><label>Right</label><input type="number" name="r" step="0.05" min="0.2" max="3" value="' + m.r + '"></div></div>', 'Apply', '#mt').then(function (v) {
    if (v) setMeta({ margins: { t: v.t, r: v.r, b: v.b, l: v.l } }); else applyMeta();
  });
}
$('m-margins').onchange = function () { if (this.value === 'custom') customMargins(); else { var n = parseFloat(this.value); setMeta({ margins: { t: n, r: n, b: n, l: n } }); } };
function openHF() {
  function row(k, h) { return '<label>' + k + ' text</label><input type="text" name="' + k + '" maxlength="200" value="' + esc(h ? h.text : '') + '" placeholder="Leave empty for none"><label>' + k + ' position</label><select name="' + k + 'a"><option value="left"' + (h && h.align === 'left' ? ' selected' : '') + '>Left</option><option value="center"' + (h && h.align === 'center' ? ' selected' : '') + '>Center</option><option value="right"' + (h && h.align === 'right' ? ' selected' : '') + '>Right</option></select>'; }
  ask('Header & footer', '<p>Type <b>{page}</b> where the page number should go, for example <b>Smith {page}</b>.</p>' + row('header', meta.header).replace(/"header"/g, '"header" id="hf1"') + row('footer', meta.footer), 'Apply', '#hf1').then(function (v) {
    if (!v) return; setMeta({ header: v.header && v.header.trim() ? { text: v.header, align: v.headera } : null, footer: v.footer && v.footer.trim() ? { text: v.footer, align: v.footera } : null });
  });
}
$('hf-btn').onclick = openHF; $('hf-btn2').onclick = openHF;

/* ---------- Insert ---------- */
$('pb-btn').onclick = function () { focusEditor(); document.execCommand('insertHTML', false, '<hr data-pb="1"><p><br></p>'); markDirty(); };
$('date-btn').onclick = function () { focusEditor(); document.execCommand('insertText', false, new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })); markDirty(); };
var SYMS = '\u00a9 \u00ae \u2122 \u00b0 \u00b1 \u00d7 \u00f7 \u2260 \u2264 \u2265 \u221e \u03c0 \u03a9 \u03bc \u2211 \u221a \u2190 \u2192 \u2191 \u2193 \u2194 \u21d2 \u2713 \u2717 \u2605 \u2606 \u2665 \u2666 \u2663 \u2660 \u00a2 \u00a3 \u20ac \u00a5 \u00a7 \u00b6 \u2020 \u2021 \u2022 \u2026 \u2013 \u2014 \u00ab \u00bb \u201c \u201d \u2018 \u2019 \u00bd \u00bc \u00be \u00b2 \u00b3 \u00e9 \u00e8 \u00e1 \u00f1 \u00fc \u00f6 \u00e7 \u00df'.split(' ');
$('symgrid').innerHTML = SYMS.map(function (c) { return '<button type="button">' + c + '</button>'; }).join('');
$('symgrid').addEventListener('mousedown', function (e) { e.preventDefault(); });
$('symgrid').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; focusEditor(); document.execCommand('insertText', false, b.textContent); markDirty(); });
$('sym-btn').onclick = function (e) { e.stopPropagation(); var g = $('symgrid'), r = this.getBoundingClientRect(); g.hidden = !g.hidden; g.style.left = Math.min(r.left, innerWidth - 320) + 'px'; g.style.top = r.bottom + 6 + 'px'; };
document.addEventListener('click', function (e) { if (!e.target.closest('#symgrid')) $('symgrid').hidden = true; });

/* ---------- side panel: web photos + shapes ---------- */
function openSide(title, html) { $('side-title').textContent = title; $('side-body').innerHTML = html; $('side').hidden = false; }
function closeSide() { $('side').hidden = true; }
$('side-x').onclick = closeSide;
var web = { q: '', page: 1, pages: 1, busy: false, items: {} };
$('web-btn').onclick = function () {
  openSide('Photos from Unsplash', '<form id="web-form"><input type="text" id="web-q" placeholder="Search free photos" autocomplete="off" aria-label="Search photos"></form><label style="display:flex;gap:8px;align-items:center;margin-top:10px"><input type="checkbox" id="web-cap" checked> Add a photo credit under the picture</label><div class="note" id="web-note"></div><div class="photos" id="web-grid"></div><button class="btn" id="web-more" type="button" style="margin-top:8px;width:100%" hidden>More photos</button><div class="note">Photos are free to use from <a href="https://unsplash.com/?utm_source=wizard_studio&utm_medium=referral" target="_blank" rel="noopener" style="color:var(--gold-light)">Unsplash</a>. Keeping the credit is kind to the photographer.</div>');
  $('web-form').onsubmit = function (e) { e.preventDefault(); webSearch($('web-q').value.trim(), 1); };
  $('web-more').onclick = function () { webSearch(web.q, web.page + 1); };
  $('web-grid').addEventListener('click', function (e) { var b = e.target.closest('[data-pid]'); if (b) webInsert(web.items[b.dataset.pid]); });
  $('web-q').focus(); webSearch('', 1);
};
function webSearch(q, pg) {
  if (web.busy) return; web.busy = true; web.q = q; web.page = pg;
  var note = $('web-note'); note.textContent = 'Searching\u2026'; if (pg === 1) { $('web-grid').innerHTML = ''; web.items = {}; }
  api('/api/studio/images/search?q=' + encodeURIComponent(q) + '&page=' + pg).then(function (r) {
    web.busy = false;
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
    .then(function (blob) {
      note.textContent = '';
      var cap = $('web-cap').checked ? { alt: p.alt, html: '<p style="text-align:center;font-size:9pt;color:#777777">Photo by <a href="' + esc(p.author_url) + '">' + esc(p.author) + '</a> on <a href="' + esc(p.link) + '">Unsplash</a></p>' } : { alt: p.alt, html: '' };
      insertImageFile(new File([blob], 'photo.jpg', { type: blob.type || 'image/jpeg' }), cap);
      toast('Photo added');
    }).catch(function (err) { note.textContent = err.message || 'Could not add that photo.'; });
}
var SHAPES = [
  ['Rectangle', 'M4 4H96V96H4Z'], ['Rounded', 'M20 4H80Q96 4 96 20V80Q96 96 80 96H20Q4 96 4 80V20Q4 4 20 4Z'], ['Ellipse', 'M50 4A46 46 0 1 1 49.9 4Z'], ['Triangle', 'M50 4L96 96H4Z'],
  ['Diamond', 'M50 4L96 50L50 96L4 50Z'], ['Hexagon', 'M27 4H73L96 50L73 96H27L4 50Z'], ['Star', (function () { var p = []; for (var i = 0; i < 10; i++) { var r = i % 2 ? 20 : 47, a = -Math.PI / 2 + i * Math.PI / 5; p.push((50 + r * Math.cos(a)).toFixed(1) + ' ' + (52 + r * Math.sin(a)).toFixed(1)); } return 'M' + p.join('L') + 'Z'; })()], ['Arrow', 'M4 34H58V8L96 50L58 92V66H4Z'],
  ['Heart', 'M50 92C8 62 2 38 20 22C33 11 46 18 50 30C54 18 67 11 80 22C98 38 92 62 50 92Z'], ['Speech', 'M10 8H90Q96 8 96 14V62Q96 68 90 68H44L20 92V68H10Q4 68 4 62V14Q4 8 10 8Z'], ['Plus', 'M36 4H64V36H96V64H64V96H36V64H4V36H36Z'], ['Line', 'M4 50H96']
];
var shapeSel = 0;
$('shape-btn').onclick = function () {
  openSide('Shapes', '<div class="shapes" id="shp">' + SHAPES.map(function (s, i) { return '<button type="button" data-i="' + i + '" class="' + (i === shapeSel ? 'on' : '') + '" title="' + s[0] + '" aria-label="' + s[0] + '"><svg viewBox="0 0 100 100"><path d="' + s[1] + '"' + (s[0] === 'Line' ? ' fill="none"' : '') + '/></svg></button>'; }).join('') + '</div>' +
    '<div class="row2"><div><label for="sh-f">Fill</label><input type="color" id="sh-f" value="#c9a84c"></div><div><label for="sh-o">Outline</label><input type="color" id="sh-o" value="#17130a"></div></div>' +
    '<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="sh-nf"> No fill</label>' +
    '<div class="row2"><div><label for="sh-w">Width (px)</label><input type="number" id="sh-w" min="20" max="620" value="200"></div><div><label for="sh-h">Height (px)</label><input type="number" id="sh-h" min="4" max="900" value="140"></div></div>' +
    '<label for="sh-lw">Outline thickness</label><input type="number" id="sh-lw" min="0" max="16" value="3">' +
    '<button class="btn gold" id="sh-add" type="button" style="margin-top:16px;width:100%">Add to page</button><div class="note">Shapes are added as pictures, so they travel in .docx and .odt files. You can resize them like any picture.</div>');
  $('shp').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; shapeSel = +b.dataset.i; Array.prototype.forEach.call($('shp').children, function (x) { x.classList.toggle('on', x === b); }); });
  $('sh-add').onclick = addShape;
};
function addShape() {
  var w = Math.max(20, Math.min(620, parseInt($('sh-w').value, 10) || 200)), h = Math.max(4, Math.min(900, parseInt($('sh-h').value, 10) || 140)), lw = Math.max(0, Math.min(16, parseFloat($('sh-lw').value) || 0)), K = 2;
  var sh = SHAPES[shapeSel], line = sh[0] === 'Line', c = document.createElement('canvas'); c.width = w * K; c.height = h * K;
  var x = c.getContext('2d'), path = new Path2D(sh[1]), P = new Path2D(), pad = lw * K / 2 + 1, m = new DOMMatrix().translate(pad, pad).scale((c.width - 2 * pad) / 100, (c.height - 2 * pad) / 100);
  P.addPath(path, m);
  if (!line && !$('sh-nf').checked) { x.fillStyle = $('sh-f').value; x.fill(P); }
  if (lw > 0 || line) { x.strokeStyle = line ? $('sh-o').value : $('sh-o').value; x.lineWidth = (line ? Math.max(lw, 2) : lw) * K; x.lineJoin = 'round'; x.lineCap = 'round'; x.stroke(P); }
  focusEditor(); document.execCommand('insertHTML', false, '<img src="' + c.toDataURL('image/png') + '" width="' + w + '" height="' + h + '" alt="' + sh[0] + ' shape">'); markDirty();
}

/* ---------- start screen / backstage ---------- */
var tplCache = null, tplMode = false;
function loadTemplates(force) {
  if (tplCache && !force) return Promise.resolve(tplCache);
  return api('/api/studio/templates').then(function (r) { tplCache = r.ok ? (r.data.templates || []) : []; return tplCache; });
}
function openStart(view) {
  flush(); $('start').hidden = false; closeSide();
  Array.prototype.forEach.call(document.querySelectorAll('#start .srail [data-s]'), function (b) { b.classList.toggle('on', b.dataset.s === view); });
  var m = $('smain');
  if (view === 'create') renderCreate(m); else if (view === 'mine') renderMine(m); else if (view === 'save') renderSave(m);
}
function closeStart() { $('start').hidden = true; setTimeout(function () { if (!$('start').hidden) return; page.focus(); }, 0); }
$('start-close').onclick = closeStart;
$('start').querySelector('.srail').addEventListener('click', function (e) {
  var b = e.target.closest('[data-s]'); if (!b) return; var v = b.dataset.s;
  if (v === 'close') return closeStart();
  if (v === 'open') { $('file-in').click(); return; }
  if (v === 'print') { closeStart(); return printPdf(bodyHtml()); }
  if (v === 'tplpub') { closeStart(); return publishTpl(); }
  openStart(v);
});
function thumb(t) {
  var m = F.normMeta(t.meta), mg = m.margins;
  return '<div class="tthumb"><div class="tp pc" style="--f:\'' + esc(m.font) + '\';--s:' + m.size + 'pt;--lh:' + m.lh + ';--pa:' + m.pa + 'pt;padding:' + mg.t * 96 + 'px ' + mg.r * 96 + 'px ' + mg.b * 96 + 'px ' + mg.l * 96 + 'px;font-family:var(--f);">' + (t.body ? clean(t.body) : '') + '</div></div>';
}
function renderCreate(m) {
  m.innerHTML = '<h1>What shall we <em>write</em>?</h1><div class="sub">Start with a blank page, pick a template, or open a file from your device.</div>' +
    '<div class="cards"><button class="bigact" data-a="blank"><b>Blank page</b><span>Just you and the page</span></button><button class="bigact" data-a="open"><b>Open a file</b><span>.docx or .odt from your device</span></button>' + (LS.get('wz-docs-draft:local') && !signedIn ? '<button class="bigact" data-a="draft"><b>Continue your draft</b><span>Kept on this device</span></button>' : '') + '</div>' +
    '<div id="recent-box"></div><h2>Templates</h2><div class="chips" id="tchips"></div><div class="tgrid" id="tgrid"></div>';
  var cat = 'All', q = '', all = [];
  function draw() {
    var cats = ['All'].concat(WizTemplates.categories);
    $('tchips').innerHTML = cats.map(function (c) { return '<button class="chip' + (c === cat ? ' on' : '') + '" data-c="' + esc(c) + '">' + esc(c) + '</button>'; }).join('') + '<input type="text" id="tq" placeholder="Search templates" value="' + esc(q) + '" aria-label="Search templates">';
    var list = all.filter(function (t) { return (cat === 'All' || t.category === cat) && (!q || (t.name + ' ' + (t.description || '') + ' ' + (t.author || '')).toLowerCase().indexOf(q) >= 0); });
    $('tgrid').innerHTML = '<button class="tcard plus" data-a="newtpl"><div class="tthumb">+ Create<br>Template</div><div class="tn">Share your own</div><div class="td">Design a page, then publish it for everyone.</div></button>' +
      list.map(function (t) { return '<button class="tcard" data-t="' + esc(t.id) + '">' + thumb(t) + '<div class="tn">' + esc(t.name) + '</div><div class="td">' + esc(t.description || '') + '</div>' + (t.builtin ? '' : '<span class="tb">by ' + esc(t.author || 'a wizard') + '</span>' + (t.mine ? ' <span class="tdel" data-del="' + esc(t.id) + '" role="button" tabindex="0">Delete</span>' : '')) + '</button>'; }).join('');
    var qi = $('tq'); if (qi && q) { qi.focus(); qi.setSelectionRange(q.length, q.length); }
  }
  function load() { all = WizTemplates.list.concat((tplCache || []).map(function (t) { return Object.assign({}, t, { meta: parseMeta(t.meta), body: t.body || '' }); })); draw(); }
  load(); loadTemplates().then(function () { if (!$('start').hidden) { load(); } });
  m.onclick = function (e) {
    var c = e.target.closest('[data-c]'); if (c) { cat = c.dataset.c; draw(); return; }
    var d = e.target.closest('[data-del]'); if (d) { e.stopPropagation(); if (confirm('Delete this template for everyone?')) api('/api/studio/templates/' + d.dataset.del, { method: 'DELETE' }).then(function (r) { if (r.ok) { toast('Template deleted'); loadTemplates(true).then(load); } else toast(r.data.error || 'Could not delete', true); }); return; }
    var a = e.target.closest('[data-a]'); if (a) {
      if (a.dataset.a === 'blank') return useTemplate(WizTemplates.list[0]);
      if (a.dataset.a === 'open') return $('file-in').click();
      if (a.dataset.a === 'draft') { var dr = null; try { dr = JSON.parse(LS.get('wz-docs-draft:local')); } catch (x) {} if (dr) { setDoc(dr.html, dr.title, null, null, dr.meta); closeStart(); } return; }
      if (a.dataset.a === 'newtpl') return startTplMode();
    }
    var t = e.target.closest('[data-t]'); if (t) { var tpl = all.filter(function (x) { return x.id === t.dataset.t; })[0]; if (tpl) useTemplate(tpl); return; }
    var r = e.target.closest('.ditem'); if (r) { closeStart(); openDoc(r.dataset.id); }
  };
  m.oninput = function (e) { if (e.target.id === 'tq') { q = e.target.value.trim().toLowerCase(); var pos = e.target.selectionStart; draw(); } };
  if (signedIn) api('/api/studio/docs').then(function (r) {
    var docs = r.ok ? (r.data.docs || []).slice(0, 6) : []; if (!docs.length || $('start').hidden) return;
    $('recent-box').innerHTML = '<h2>Recent</h2><div class="recent">' + docs.map(function (d) { return '<div class="ditem" data-id="' + d.id + '" tabindex="0" role="button"><div><div class="t">' + esc(d.title) + '</div><div class="p">' + esc(d.preview || 'Empty document') + '</div><div class="w">' + ago(d.updated) + '</div></div></div>'; }).join('') + '</div>';
  });
}
function useTemplate(t) {
  var go = function (body) {
    return flush().then(function () {
      banner(null); tplMode = false; $('tplchip').hidden = true;
      setDoc(body, t.builtin && t.id === 'b-blank' ? 'Untitled document' : t.name, null, null, t.meta); LS.del('wz-docs-draft:local');
      setStatus(signedIn ? 'Ready' : 'Not signed in \u00b7 kept on this device only', signedIn ? '' : 'warn'); closeStart(); closeDrawer();
      var f = page.querySelector('p,h1'); if (f) { var rg = document.createRange(); rg.setStart(f, 0); rg.collapse(true); var se = getSelection(); se.removeAllRanges(); se.addRange(rg); }
    });
  };
  if (t.body || t.builtin) return go(t.body);
  api('/api/studio/templates/' + encodeURIComponent(t.id)).then(function (r) { if (!r.ok) { toast(r.data.error || 'Could not open that template.', true); return; } t.meta = parseMeta(r.data.meta); go(r.data.body); });
}
function startTplMode() {
  if (!signedIn) { toast('Sign in to share templates.', true); return; }
  flush().then(function () { setDoc('<p><br></p>', 'My template', null, null, null); tplMode = true; $('tplchip').hidden = false; closeStart(); toast('Design your page, set up Layout, then press \u201cPublish template\u201d.', false, 6500); });
}
function publishTpl() {
  if (!signedIn) { toast('Sign in to share templates.', true); return; }
  if (isBlank()) { toast('Write something first. A template needs some content to start from.', true); return; }
  var opts = WizTemplates.categories.map(function (c) { return '<option>' + esc(c) + '</option>'; }).join('');
  ask('Publish as template', '<p>Everyone using Wizard Studio will be able to see and use this template. Remove any private details first.</p><label for="tn">Name</label><input type="text" id="tn" name="name" maxlength="80" value="' + esc(titleEl.value === 'Untitled document' ? '' : titleEl.value) + '"><label for="td">Short description</label><input type="text" id="td" name="description" maxlength="200"><label for="tc2">Category</label><select name="category" id="tc2">' + opts + '</select>', 'Publish', '#tn').then(function (v) {
    if (!v) return; if (!v.name.trim()) { toast('Give the template a name.', true); return; }
    api('/api/studio/templates', { method: 'POST', json: { name: v.name.trim(), description: v.description.trim(), category: v.category, meta: meta, body: bodyHtml() } }).then(function (r) {
      if (!r.ok) { toast(r.data.error || 'Could not publish.', true, 6000); return; }
      toast('Published. Everyone can use \u201c' + v.name.trim() + '\u201d now.'); tplMode = false; $('tplchip').hidden = true; tplCache = null; loadTemplates(true);
    });
  });
}
$('tpl-pub').onclick = publishTpl;
function renderMine(m) {
  m.innerHTML = '<h1>My <em>documents</em></h1><div class="sub">Saved in your Wizard account.</div><div class="recent" id="mine-l"></div>';
  var box = $('mine-l');
  if (!signedIn) { box.innerHTML = '<div class="dempty">Sign in to keep documents in your account. <a class="btn gold" href="https://wizardecosystem.dev/" target="_blank" rel="noopener">Sign in</a></div>'; return; }
  api('/api/studio/docs').then(function (r) {
    var docs = r.ok ? (r.data.docs || []) : []; box.innerHTML = docs.length ? docs.map(function (d) { return '<div class="ditem" data-id="' + d.id + '" tabindex="0" role="button"><div><div class="t">' + esc(d.title) + '</div><div class="p">' + esc(d.preview || 'Empty document') + '</div><div class="w">' + ago(d.updated) + '</div></div><button class="x" data-del2="' + d.id + '" aria-label="Delete" title="Delete">&times;</button></div>'; }).join('') : '<div class="dempty">No documents yet.</div>';
  });
  m.onclick = function (e) {
    var x = e.target.closest('[data-del2]'); if (x) { e.stopPropagation(); if (!confirm('Delete this document? This cannot be undone.')) return; var id = x.dataset.del2; api('/api/studio/docs/' + id, { method: 'DELETE' }).then(function (r) { if (r.ok) { LS.del('wz-docs-draft:' + id); if (id === cur.id) setDoc('<p><br></p>', 'Untitled document', null, null, null); renderMine(m); toast('Document deleted'); } else toast(r.data.error || 'Could not delete', true); }); return; }
    var it = e.target.closest('.ditem'); if (it) { closeStart(); openDoc(it.dataset.id); }
  };
}
function renderSave(m) {
  m.innerHTML = '<h1>Save a <em>copy</em></h1><div class="sub">To a file on your device. Your document is also kept in your account while you are signed in.</div><div class="cards">' +
    '<button class="bigact" data-f="docx"><b>Word document &middot; .docx</b><span>The usual choice. Opens everywhere. (Ctrl+S)</span></button>' +
    '<button class="bigact" data-f="odt"><b>OpenDocument &middot; .odt</b><span>The open standard. LibreOffice and friends.</span></button>' +
    '<button class="bigact" data-f="pdf"><b>PDF</b><span>Opens the print window. Choose &ldquo;Save as PDF&rdquo;.</span></button>' +
    '<button class="bigact" data-f="html"><b>Web page &middot; .html</b><span>Plain and light</span></button>' +
    '<button class="bigact" data-f="txt"><b>Plain text &middot; .txt</b><span>Words only</span></button></div>';
  m.onclick = function (e) { var b = e.target.closest('[data-f]'); if (b) { closeStart(); exportAs(b.dataset.f); } };
}

/* ---------- command palette ---------- */
var CMDS = [
  ['New document', 'File', function () { openStart('create'); }], ['Templates', 'File', function () { openStart('create'); }], ['Open a file', 'File', function () { $('file-in').click(); }],
  ['My documents', 'File', function () { openStart('mine'); }], ['Save to device (.docx)', 'Ctrl+S', function () { exportAs('docx'); }], ['Save as .odt', 'File', function () { exportAs('odt'); }],
  ['Save as PDF / Print', 'Ctrl+P', function () { printPdf(bodyHtml()); }], ['Publish as template', 'File', publishTpl],
  ['Picture from device', 'Insert', function () { $('img-btn').click(); }], ['Photo from the web (Unsplash)', 'Insert', function () { showTab('insert'); $('web-btn').click(); }], ['Shapes', 'Insert', function () { showTab('insert'); $('shape-btn').click(); }],
  ['Table', 'Insert', function () { $('tbl-btn').click(); }], ['Link', 'Insert', doLink], ['Page break', 'Insert', function () { $('pb-btn').click(); }], ['Today\u2019s date', 'Insert', function () { $('date-btn').click(); }],
  ['Margins', 'Layout', customMargins], ['Header & footer', 'Layout', openHF], ['Landscape', 'Layout', function () { setMeta({ orient: 'landscape' }); }], ['Portrait', 'Layout', function () { setMeta({ orient: 'portrait' }); }],
  ['Double spacing', 'Layout', function () { setMeta({ lh: 2 }); }], ['Single spacing', 'Layout', function () { setMeta({ lh: 1 }); }], ['Paper: Letter', 'Layout', function () { setMeta({ page: 'letter' }); }], ['Paper: A4', 'Layout', function () { setMeta({ page: 'a4' }); }],
  ['First-line indent', 'Layout', function () { $('ind-first').click(); }], ['Hanging indent', 'Layout', function () { $('ind-hang').click(); }],
  ['Home tab', 'Tabs', function () { showTab('home'); }], ['Insert tab', 'Tabs', function () { showTab('insert'); }], ['Layout tab', 'Tabs', function () { showTab('layout'); }]
];
var palSel = 0, palList = [];
function palDraw() {
  var q = $('pal-in').value.trim().toLowerCase(); palList = CMDS.filter(function (c) { return !q || (c[0] + ' ' + c[1]).toLowerCase().indexOf(q) >= 0; }); palSel = Math.min(palSel, Math.max(0, palList.length - 1));
  $('pal-list').innerHTML = palList.map(function (c, i) { return '<button type="button" role="option" data-i="' + i + '" class="' + (i === palSel ? 'on' : '') + '">' + esc(c[0]) + '<span>' + esc(c[1]) + '</span></button>'; }).join('') || '<div class="dempty">Nothing like that here.</div>';
}
function openPal() { $('pal').hidden = false; $('pal-in').value = ''; palSel = 0; palDraw(); $('pal-in').focus(); }
function closePal() { $('pal').hidden = true; }
function palRun(i) { var c = palList[i]; closePal(); if (c) setTimeout(c[2], 10); }
$('pal-btn').onclick = openPal; $('pal-in').oninput = function () { palSel = 0; palDraw(); };
$('pal-list').onclick = function (e) { var b = e.target.closest('[data-i]'); if (b) palRun(+b.dataset.i); };
$('pal').onclick = function (e) { if (e.target === $('pal')) closePal(); };
$('pal-in').onkeydown = function (e) {
  if (e.key === 'ArrowDown') { e.preventDefault(); palSel = Math.min(palList.length - 1, palSel + 1); palDraw(); } else if (e.key === 'ArrowUp') { e.preventDefault(); palSel = Math.max(0, palSel - 1); palDraw(); }
  else if (e.key === 'Enter') { e.preventDefault(); palRun(palSel); } else if (e.key === 'Escape') closePal();
};

/* ---------- shortcuts ---------- */
$('save-btn').onclick = function () { flush(); exportAs('docx'); };
document.addEventListener('keydown', function (e) {
  var mod = e.ctrlKey || e.metaKey, k = (e.key || '').toLowerCase();
  if (mod && k === 's') { e.preventDefault(); flush(); exportAs('docx'); }
  else if (mod && k === 'p') { e.preventDefault(); printPdf(bodyHtml()); }
  else if (mod && k === '/') { e.preventDefault(); openPal(); }
  else if (mod && k === 'k' && document.activeElement === page) { e.preventDefault(); doLink(); }
  else if (mod && k === 'o') { e.preventDefault(); $('file-in').click(); }
  else if (e.key === 'Escape') { if (!$('pal').hidden) closePal(); else if (!$('side').hidden) closeSide(); else if (!$('start').hidden && $('modal').hidden) closeStart(); else if (!$('drawer').hidden) closeDrawer(); }
});

page.addEventListener('keydown', function (e) {
  if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.metaKey) { if (document.queryCommandState('insertUnorderedList') || document.queryCommandState('insertOrderedList')) { e.preventDefault(); exec('indent'); } else if (cellAtSel()) { /* let Tab move on */ } }
  else if (e.key === 'Tab' && e.shiftKey && (document.queryCommandState('insertUnorderedList') || document.queryCommandState('insertOrderedList'))) { e.preventDefault(); exec('outdent'); }
});
window.addEventListener('beforeunload', function (e) { if (cur.dirty) { writeDraft(); e.preventDefault(); e.returnValue = ''; } });
document.addEventListener('visibilitychange', function () { if (document.hidden && cur.dirty) { writeDraft(); flush(); } });
window.addEventListener('online', function () { if (cur.dirty) save(); });
window.addEventListener('hashchange', function () { var id = location.hash.slice(1); if (id && id !== cur.id) flush().then(function () { openDoc(id); }); });


/* ---------- start ---------- */
checkAuth().then(function () {
  $('acct').textContent = signedIn ? 'Signed in' : 'Not signed in';
  applyMeta();
  var id = location.hash.slice(1) || null;
  if (!signedIn) {
    setStatus('Not signed in \u00b7 kept on this device only', 'warn');
    banner('You are not signed in, so documents stay on this device. <a href="https://wizardecosystem.dev/" target="_blank" rel="noopener">Sign in</a> to save them to your account. You can still save files to your device.');
  }
  if (id && /^[0-9a-f]{32}$/.test(id) && signedIn) return openDoc(id);
  setStatus(signedIn ? 'Ready' : 'Not signed in \u00b7 kept on this device only', signedIn ? '' : 'warn');
  openStart('create');
}).then(function () { updateCount(); syncTools(); });

})();
