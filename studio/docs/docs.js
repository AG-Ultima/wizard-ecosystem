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
var OK_ATTR = ['href','src','alt','width','height','colspan','rowspan','start','style','align','size','color','face'];
var OK_CSS = { 'color': 1, 'background-color': 1, 'font-size': 1, 'font-family': 1, 'text-align': 1, 'font-weight': 1, 'font-style': 1, 'text-decoration': 1, 'text-decoration-line': 1, 'vertical-align': 1 };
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
    $('mform').onsubmit = function (e) { e.preventDefault(); var o = {}; Array.prototype.forEach.call($('mbody').querySelectorAll('input'), function (i) { o[i.name] = i.value; }); done(o); };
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
var saveT, draftT, openSeq = 0;
function bodyHtml() { return clean(page.innerHTML); }
function isBlank() { return !page.textContent.trim() && !page.querySelector('img,table,hr'); }
function words() { var t = page.innerText.replace(/\u00a0/g, ' ').trim(); return t ? t.split(/\s+/).length : 0; }
function updateCount() { var w = words(); $('count').textContent = w.toLocaleString() + (w === 1 ? ' word' : ' words') + ' \u00b7 ' + page.innerText.replace(/\s/g, '').length.toLocaleString() + ' characters'; }
function draftKey() { return 'wz-docs-draft:' + (cur.id || 'local'); }
function writeDraft() { LS.set(draftKey(), JSON.stringify({ t: Date.now(), title: titleEl.value, html: bodyHtml() })); }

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
    ? api('/api/studio/docs/' + cur.id, { method: 'PUT', json: { title: title, body: html, base: cur.base, force: force === 'force' } })
    : api('/api/studio/docs', { method: 'POST', json: { title: title, body: html } });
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

function setDoc(html, title, id, updated) {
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
    setDoc(r.data.body, r.data.title, r.data.id, r.data.updated); LS.set('wz-docs-last', r.data.id); setStatus('Saved to your account');
    var d = LS.get('wz-docs-draft:' + r.data.id), dr = null; try { dr = d && JSON.parse(d); } catch (e) {}
    if (dr && dr.t > r.data.updated * 1000 && dr.html && clean(dr.html) !== clean(r.data.body)) {
      banner('Found newer changes on this device that were never saved. <button id="rc-y">Restore them</button> <button id="rc-n">Discard</button>');
      $('rc-y').onclick = function () { page.innerHTML = clean(dr.html); titleEl.value = dr.title || titleEl.value; banner(null); markDirty(); };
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
$('new-btn').onclick = function () { newDoc(); };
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
$('tools').addEventListener('mousedown', function (e) { if (!e.target.closest('select, .color')) e.preventDefault(); });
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
  document.querySelectorAll('#tools [data-cmd]').forEach(function (b) { var c = b.dataset.cmd; if (/^(bold|italic|underline|strikeThrough|justify|insert)/.test(c)) { var on = false; try { on = document.queryCommandState(c); } catch (e) {} b.classList.toggle('on', on); } });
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
function insertImageFile(file) {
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
      focusEditor(); document.execCommand('insertHTML', false, '<img src="' + src + '" width="' + dw + '" height="' + dh + '" alt="">'); markDirty();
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
      setDoc(res.html, res.title, null, null); cur.dirty = true; markDirty();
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
    if (kind === 'docx') return F.htmlToDocx(html, { title: titleEl.value }).then(function (u8) { download(new Blob([u8], { type: F.DOCX_MIME }), base + '.docx'); toast('Saved ' + base + '.docx'); });
    if (kind === 'odt') return F.htmlToOdt(html, { title: titleEl.value }).then(function (u8) { download(new Blob([u8], { type: F.ODT_MIME }), base + '.odt'); toast('Saved ' + base + '.odt'); });
    if (kind === 'html') { download('<!doctype html><html><head><meta charset="utf-8"><title>' + esc(titleEl.value) + '</title><style>body{font-family:Arial,sans-serif;max-width:46em;margin:2em auto;padding:0 1em;line-height:1.4}table{border-collapse:collapse}td,th{border:1px solid #999;padding:4px 8px}blockquote{border-left:3px solid #bbb;margin-left:0;padding-left:1em;color:#555}pre{background:#f4f4f4;padding:8px}img{max-width:100%}</style></head><body>' + html + '</body></html>', base + '.html', 'text/html;charset=utf-8'); return toast('Saved ' + base + '.html'); }
    if (kind === 'txt') { download(page.innerText.replace(/\u00a0/g, ' '), base + '.txt', 'text/plain;charset=utf-8'); return toast('Saved ' + base + '.txt'); }
    if (kind === 'pdf') return printPdf(html);
  } catch (e) { toast('Could not save: ' + (e && e.message || e), true); }
}
function printPdf(html) {
  var f = document.createElement('iframe'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'; document.body.appendChild(f);
  var d = f.contentWindow.document; d.open();
  d.write('<!doctype html><html><head><meta charset="utf-8"><title>' + esc(fileBase()) + '</title><style>@page{size:letter;margin:1in}body{font-family:Arial,Helvetica,sans-serif;font-size:11pt;line-height:1.15;color:#000}p,ul,ol,pre,blockquote,table{margin:0 0 8pt}h1{font-size:20pt}h2{font-size:16pt}h3{font-size:14pt}h1,h2,h3,h4{margin:16pt 0 4pt;page-break-after:avoid}ul,ol{padding-left:36px}blockquote{margin-left:36px;padding-left:12px;border-left:3px solid #bbb;color:#555;font-style:italic}pre{font-family:"Courier New",monospace;font-size:10pt;background:#f4f4f4;padding:6px 8px;white-space:pre-wrap}table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:4px 8px;vertical-align:top}th{background:#f2f2f2;text-align:left}img{max-width:100%;height:auto}hr{border:0;border-top:1px solid #999}a{color:#0563c1}tr,img{page-break-inside:avoid}</style></head><body>' + html + '</body></html>');
  d.close();
  setTimeout(function () { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { toast('Printing is blocked here. Use your browser\u2019s Print command.', true); } setTimeout(function () { f.remove(); }, 60000); }, 350);
  toast('In the print window, choose \u201cSave as PDF\u201d.', false, 6000);
}

/* ---------- menus & shortcuts ---------- */
var fm = $('file-menu'), fb = $('file-btn');
function toggleMenu(open) { fm.hidden = !open; fb.setAttribute('aria-expanded', String(open)); }
fb.onclick = function (e) { e.stopPropagation(); toggleMenu(fm.hidden); };
document.addEventListener('click', function (e) { if (!fm.hidden && !e.target.closest('#file-menu')) toggleMenu(false); });
fm.addEventListener('click', function (e) {
  var b = e.target.closest('button[data-act]'); if (!b) return; toggleMenu(false);
  var a = b.dataset.act; if (a === 'new') newDoc(); else if (a === 'open') $('file-in').click(); else exportAs(a);
});
document.addEventListener('keydown', function (e) {
  var mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); exportAs('docx'); }
  else if (mod && e.key.toLowerCase() === 'k' && document.activeElement === page) { e.preventDefault(); doLink(); }
  else if (mod && e.key.toLowerCase() === 'o') { e.preventDefault(); $('file-in').click(); }
  else if (e.key === 'Escape') { if (!fm.hidden) toggleMenu(false); else if (!$('drawer').hidden) closeDrawer(); }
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
  var id = location.hash.slice(1) || null;
  if (signedIn) {
    if (!id) id = LS.get('wz-docs-last');
    if (id && /^[0-9a-f]{32}$/.test(id)) return openDoc(id).then(function () { if (!cur.id) { /* fell back to blank */ } });
    setStatus('Ready');
  } else {
    var d = LS.get('wz-docs-draft:local'), dr = null; try { dr = d && JSON.parse(d); } catch (e) {}
    setStatus('Not signed in \u00b7 kept on this device only', 'warn');
    banner('You are not signed in, so documents stay on this device. <a href="https://wizardecosystem.dev/" target="_blank" rel="noopener">Sign in</a> to save them to your account. You can still save files to your device.');
    if (dr && dr.html) { setDoc(dr.html, dr.title, null, null); toast('Restored your last unsaved draft from this device.'); }
  }
}).then(function () { updateCount(); syncTools(); });
})();
