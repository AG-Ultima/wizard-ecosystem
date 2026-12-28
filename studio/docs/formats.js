/* Wizard Docs: file formats.  Reads and writes .docx and .odt (and reads .html/.txt/.fodt) with no server.
   Everything goes through one small intermediate model ("IR") so Word and OpenDocument stay in step.
   Needs JSZip (vendor/jszip.min.js). Works in a browser and in Node with jsdom (used by the tests). */
(function (root) {
'use strict';

var DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
var ODT_MIME = 'application/vnd.oasis.opendocument.text';
var PAGE_W_PX = 624;          // 6.5 in of text width at 96 dpi (US Letter, 1 in margins)

function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
// characters XML 1.0 can't hold would corrupt the file
function xs(s) { return esc(String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')); }

/* ------------------------------------------------------------------ small helpers */
var NAMED = { black: '000000', white: 'ffffff', red: 'ff0000', green: '008000', blue: '0000ff', yellow: 'ffff00', orange: 'ffa500', purple: '800080', gray: '808080', grey: '808080' };
function parseColor(c) {
  if (!c) return null; c = String(c).trim().toLowerCase();
  if (!c || c === 'transparent' || c === 'inherit' || c === 'initial' || c === 'currentcolor' || c === 'auto' || c === 'windowtext') return null;
  if (NAMED[c]) return NAMED[c];
  var m = c.match(/^#([0-9a-f]{3})$/); if (m) return m[1].split('').map(function (x) { return x + x; }).join('');
  m = c.match(/^#([0-9a-f]{6})$/); if (m) return m[1];
  m = c.match(/^rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)(?:[ ,/]+([\d.]+%?))?\s*\)/);
  if (m) { if (m[4] !== undefined && parseFloat(m[4]) === 0) return null; return [m[1], m[2], m[3]].map(function (n) { return Math.min(255, +n).toString(16).padStart(2, '0'); }).join(''); }
  return null;
}
function parsePt(v) {              // CSS length -> points
  if (!v) return null; var m = String(v).trim().match(/^(-?[\d.]+)\s*(pt|px|em|rem|%)?$/i); if (!m) return null;
  var n = parseFloat(m[1]), u = (m[2] || 'px').toLowerCase();
  if (u === 'pt') return n; if (u === 'px') return n * 0.75; if (u === 'em' || u === 'rem') return n * 11; return null;
}
function cleanFont(f) {
  if (!f) return null; var first = String(f).split(',')[0].replace(/["']/g, '').trim(); var l = first.toLowerCase();
  if (!first || l === 'inherit') return null;
  if (l === 'sans-serif' || l === 'system-ui' || l === 'ui-sans-serif' || l === 'helvetica' || l === '-apple-system') return 'Arial';
  if (l === 'serif' || l === 'ui-serif') return 'Times New Roman';
  if (l === 'monospace' || l === 'ui-monospace') return 'Courier New';
  return first;
}
var PAGES = { letter: [8.5, 11], a4: [8.2677, 11.6929], legal: [8.5, 14] };
function normMeta(m) {
  m = m && typeof m === 'object' ? m : {};
  var mg = m.margins || {}, num = function (v, d, lo, hi) { v = parseFloat(v); return isNaN(v) ? d : Math.max(lo, Math.min(hi, v)); };
  function hf(x) { return x && typeof x.text === 'string' && x.text.trim() ? { text: x.text.slice(0, 200), align: /^(left|center|right)$/.test(x.align) ? x.align : 'left' } : null; }
  return {
    page: PAGES[m.page] ? m.page : 'letter', orient: m.orient === 'landscape' ? 'landscape' : 'portrait',
    margins: { t: num(mg.t, 1, 0.2, 3), r: num(mg.r, 1, 0.2, 3), b: num(mg.b, 1, 0.2, 3), l: num(mg.l, 1, 0.2, 3) },
    font: typeof m.font === 'string' && m.font.trim() ? m.font.replace(/["'<>&;]/g, '').slice(0, 60) : 'Arial',
    size: num(m.size, 11, 6, 72), lh: num(m.lh, 1.15, 1, 4), pa: num(m.pa, 6, 0, 72),
    header: hf(m.header), footer: hf(m.footer)
  };
}
function pageDims(M) { var d = PAGES[M.page]; return M.orient === 'landscape' ? [d[1], d[0]] : [d[0], d[1]]; }
function paraProps(n) {
  var o = {}, lh = (sty(n, 'line-height') || '').trim();
  if (/^[\d.]+$/.test(lh) && +lh >= 0.5 && +lh <= 5) o.lh = +lh; else if (/^[\d.]+%$/.test(lh)) o.lh = parseFloat(lh) / 100;
  var mt = parsePt(sty(n, 'margin-top')), mb = parsePt(sty(n, 'margin-bottom')), ti = parsePt(sty(n, 'text-indent')), ml = parsePt(sty(n, 'margin-left'));
  if (mt !== null && sty(n, 'margin-top')) o.mt = Math.round(mt * 10) / 10; if (mb !== null && sty(n, 'margin-bottom')) o.mb = Math.round(mb * 10) / 10;
  if (ti !== null && sty(n, 'text-indent')) o.ti = Math.round(ti * 10) / 10; if (ml !== null && sty(n, 'margin-left')) o.ml = Math.round(ml * 10) / 10;
  return o;
}
function b64ToBytes(b64) { var s = atob(b64), n = s.length, u = new Uint8Array(n); for (var i = 0; i < n; i++) u[i] = s.charCodeAt(i); return u; }
function bytesToB64(u) { var s = '', ch = 0x8000; for (var i = 0; i < u.length; i += ch) s += String.fromCharCode.apply(null, u.subarray(i, i + ch)); return btoa(s); }
function dataUri(u8, mime) { return 'data:' + mime + ';base64,' + bytesToB64(u8); }

// natural size of PNG / JPEG / GIF without loading them
function imgSize(u) {
  try {
    if (u[0] === 0x89 && u[1] === 0x50) return { w: (u[16] << 24 | u[17] << 16 | u[18] << 8 | u[19]) >>> 0, h: (u[20] << 24 | u[21] << 16 | u[22] << 8 | u[23]) >>> 0 };
    if (u[0] === 0x47 && u[1] === 0x49) return { w: u[6] | u[7] << 8, h: u[8] | u[9] << 8 };
    if (u[0] === 0xFF && u[1] === 0xD8) {
      var i = 2;
      while (i < u.length) {
        if (u[i] !== 0xFF) { i++; continue; }
        var mk = u[i + 1];
        if (mk >= 0xC0 && mk <= 0xCF && mk !== 0xC4 && mk !== 0xC8 && mk !== 0xCC) return { h: u[i + 5] << 8 | u[i + 6], w: u[i + 7] << 8 | u[i + 8] };
        i += 2 + (u[i + 2] << 8 | u[i + 3]);
      }
    }
  } catch (e) {}
  return null;
}
var MIME_EXT = { 'image/png': 'png', 'image/jpeg': 'jpeg', 'image/jpg': 'jpeg', 'image/gif': 'gif' };
var EXT_MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', svg: 'image/svg+xml', bmp: 'image/bmp', webp: 'image/webp' };

/* ------------------------------------------------------------------ HTML -> IR */
var BLOCK = /^(P|DIV|H[1-6]|BLOCKQUOTE|PRE|UL|OL|TABLE|HR|LI|TD|TH|TR|TBODY|THEAD|TFOOT|FIGURE|SECTION|ARTICLE|HEADER|FOOTER)$/;
function parseHtml(html) { return new DOMParser().parseFromString('<!doctype html><html><body>' + html + '</body></html>', 'text/html'); }
function sty(el, p) { try { return el.style ? el.style.getPropertyValue(p) : ''; } catch (e) { return ''; } }
function alignOf(el) {
  var a = (sty(el, 'text-align') || (el.getAttribute && el.getAttribute('align')) || '').toLowerCase();
  return a === 'center' || a === 'right' || a === 'justify' ? a : null;
}
function newP(kind, align, pp) { var p = { t: 'p', kind: kind || 'p', align: align || null, runs: [] }; if (pp) for (var k in pp) p[k] = pp[k]; return p; }
function hasBlockChild(n) { for (var c = n.firstChild; c; c = c.nextSibling) if (c.nodeType === 1 && BLOCK.test(c.tagName)) return true; return false; }

function addText(p, text, fmt) {
  if (!fmt.pre) text = text.replace(/[ \t\r\n\f]+/g, ' ');
  if (!text) return;
  if (fmt.pre) {
    var parts = text.replace(/\r/g, '').split('\n');
    parts.forEach(function (ln, i) { if (i) p.runs.push({ br: true }); if (ln) p.runs.push(Object.assign({ text: ln }, fmt)); });
    return;
  }
  var last = p.runs[p.runs.length - 1];
  if (!p.runs.length || (last && last.br)) text = text.replace(/^ /, '');       // no leading blank at line start
  if (text) p.runs.push(Object.assign({ text: text }, fmt));
}
function inline(n, p, fmt) {
  var tag = n.tagName, f = Object.assign({}, fmt);
  if (tag === 'BR') { p.runs.push({ br: true }); return; }
  if (tag === 'IMG') {
    var m = /^data:(image\/[\w+.-]+);base64,(.+)$/i.exec(n.getAttribute('src') || '');
    if (m && MIME_EXT[m[1].toLowerCase()]) {
      try {
        var bytes = b64ToBytes(m[2]), nat = imgSize(bytes) || { w: 300, h: 200 };
        var w = parseFloat(n.getAttribute('width') || sty(n, 'width')) || nat.w, h = parseFloat(n.getAttribute('height') || sty(n, 'height')) || 0;
        if (!h) h = w * nat.h / nat.w;
        if (w > PAGE_W_PX) { h = h * PAGE_W_PX / w; w = PAGE_W_PX; }
        p.runs.push({ img: { bytes: bytes, mime: m[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : m[1].toLowerCase(), w: Math.max(1, w), h: Math.max(1, h), alt: n.getAttribute('alt') || '' }, link: f.link });
        return;
      } catch (e) {}
    }
    var alt = n.getAttribute('alt'); if (alt) addText(p, '[' + alt + ']', f);
    return;
  }
  if (tag === 'B' || tag === 'STRONG') f.b = true;
  else if (tag === 'I' || tag === 'EM' || tag === 'CITE') f.i = true;
  else if (tag === 'U' || tag === 'INS') f.u = true;
  else if (tag === 'S' || tag === 'STRIKE' || tag === 'DEL') f.s = true;
  else if (tag === 'SUP') { f.sup = true; f.sub = false; }
  else if (tag === 'SUB') { f.sub = true; f.sup = false; }
  else if (tag === 'CODE' || tag === 'KBD' || tag === 'SAMP' || tag === 'TT') f.font = 'Courier New';
  else if (tag === 'A') { var h2 = n.getAttribute('href') || ''; if (/^(https?:|mailto:|tel:)/i.test(h2)) f.link = h2; }
  else if (tag === 'FONT') {
    if (n.getAttribute('face')) f.font = cleanFont(n.getAttribute('face'));
    var fc = parseColor(n.getAttribute('color')); if (fc) f.color = fc;
    var sz = { 1: 8, 2: 10, 3: 12, 4: 14, 5: 18, 6: 24, 7: 36 }[n.getAttribute('size')]; if (sz) f.size = sz;
  }
  var fw = sty(n, 'font-weight'); if (fw) f.b = fw === 'bold' || fw === 'bolder' || parseInt(fw, 10) >= 600;
  var fs = sty(n, 'font-style'); if (fs) f.i = fs === 'italic' || fs === 'oblique';
  var td = (sty(n, 'text-decoration') || sty(n, 'text-decoration-line') || '').toLowerCase();
  if (td) { if (td.indexOf('underline') >= 0) f.u = true; if (td.indexOf('line-through') >= 0) f.s = true; if (td === 'none') { f.u = false; f.s = false; } }
  var col = parseColor(sty(n, 'color')); if (col) f.color = col;
  var bg = parseColor(sty(n, 'background-color') || sty(n, 'background')); if (bg) f.bg = bg;
  var psz = parsePt(sty(n, 'font-size')); if (psz) f.size = Math.round(psz * 2) / 2;
  var ff = cleanFont(sty(n, 'font-family')); if (ff) f.font = ff;
  var va = sty(n, 'vertical-align'); if (va === 'super') { f.sup = true; f.sub = false; } else if (va === 'sub') { f.sub = true; f.sup = false; }
  walkInline(n, p, f);
}
function walkInline(parent, p, fmt) {
  for (var c = parent.firstChild; c; c = c.nextSibling) {
    if (c.nodeType === 3) addText(p, c.nodeValue, fmt);
    else if (c.nodeType === 1) { if (BLOCK.test(c.tagName)) blockEl(c, [], fmt, {}); else inline(c, p, fmt); }
  }
}
function blocksOf(parent, fmt, ctx) {
  var out = [], cur = null;
  function flush() { if (cur) { if (cur.runs.length) out.push(cur); cur = null; } }
  for (var n = parent.firstChild; n; n = n.nextSibling) {
    if (n.nodeType === 3) {
      if (!cur) { if (!n.nodeValue.trim()) continue; cur = newP(ctx.kind, ctx.align, ctx.pp); }
      addText(cur, n.nodeValue, fmt);
    } else if (n.nodeType === 1) {
      if (BLOCK.test(n.tagName)) { flush(); blockEl(n, out, fmt, ctx); }
      else { if (!cur) cur = newP(ctx.kind, ctx.align, ctx.pp); inline(n, cur, fmt); }
    }
  }
  flush(); return out;
}
function blockEl(n, out, fmt, ctx) {
  var tag = n.tagName, al = alignOf(n) || ctx.align;
  var pp = Object.assign({}, ctx.pp, paraProps(n));
  if (/^H[1-6]$/.test(tag)) {
    var p = newP('h' + tag[1], al, pp); walkInline(n, p, fmt); if (p.runs.length) out.push(p); return;
  }
  if (tag === 'P' || tag === 'DIV' || tag === 'FIGURE' || tag === 'SECTION' || tag === 'ARTICLE' || tag === 'HEADER' || tag === 'FOOTER') {
    if (hasBlockChild(n)) { blocksOf(n, fmt, { kind: ctx.kind, align: al, pp: pp }).forEach(function (b) { out.push(b); }); return; }
    var q = newP(ctx.kind, al, pp); walkInline(n, q, fmt);
    if (q.runs.length === 1 && q.runs[0].br) q.runs = [];                  // <p><br></p> is just an empty line
    if (q.runs.length) out.push(q); else if (tag === 'P') out.push(q);      // an empty <p> is a blank line
    return;
  }
  if (tag === 'BLOCKQUOTE') { blocksOf(n, fmt, { kind: 'quote', align: al, pp: pp }).forEach(function (b) { out.push(b); }); return; }
  if (tag === 'PRE') { var c = newP('code', al, pp); walkInline(n, c, Object.assign({}, fmt, { pre: true })); out.push(c); return; }
  if (tag === 'HR') { out.push(n.getAttribute('data-pb') ? { t: 'pb' } : { t: 'hr' }); return; }
  if (tag === 'UL' || tag === 'OL') { out.push(listOf(n, fmt)); return; }
  if (tag === 'TABLE') { var t = tableOf(n, fmt); if (t) out.push(t); return; }
  if (tag === 'LI') { blocksOf(n, fmt, ctx).forEach(function (b) { out.push(b); }); return; }
  blocksOf(n, fmt, ctx).forEach(function (b) { out.push(b); });         // TBODY, TR, etc. outside a table
}
function listOf(n, fmt) {
  var L = { t: 'list', ordered: n.tagName === 'OL', start: parseInt(n.getAttribute('start'), 10) || 1, items: [] };
  for (var li = n.firstChild; li; li = li.nextSibling) {
    if (li.nodeType !== 1 || li.tagName !== 'LI') continue;
    var item = { blocks: [], subs: [] }, shell = li.cloneNode(true);
    for (var c = shell.firstChild; c;) { var nx = c.nextSibling; if (c.nodeType === 1 && (c.tagName === 'UL' || c.tagName === 'OL')) { item.subs.push(listOf(c, fmt)); shell.removeChild(c); } c = nx; }
    item.blocks = blocksOf(shell, fmt, { align: alignOf(li), pp: (function () { var q = paraProps(li); delete q.ml; delete q.ti; return q; })() });
    if (!item.blocks.length) item.blocks.push(newP());
    L.items.push(item);
  }
  return L;
}
function tableOf(n, fmt) {
  var rows = [];
  (function collect(el) {
    for (var c = el.firstChild; c; c = c.nextSibling) {
      if (c.nodeType !== 1) continue;
      if (c.tagName === 'TR') {
        var cells = [];
        for (var d = c.firstChild; d; d = d.nextSibling) {
          if (d.nodeType === 1 && (d.tagName === 'TD' || d.tagName === 'TH')) {
            var bl = blocksOf(d, d.tagName === 'TH' ? Object.assign({}, fmt, { b: true }) : fmt, { align: alignOf(d) });
            if (!bl.length) bl.push(newP());
            cells.push({ head: d.tagName === 'TH', colspan: Math.max(1, parseInt(d.getAttribute('colspan'), 10) || 1), rowspan: Math.max(1, parseInt(d.getAttribute('rowspan'), 10) || 1), bg: parseColor(sty(d, 'background-color')), blocks: bl });
          }
        }
        rows.push({ cells: cells, head: c.parentNode.tagName === 'THEAD' });
      } else if (/^(THEAD|TBODY|TFOOT)$/.test(c.tagName)) collect(c);
    }
  })(n);
  rows = rows.filter(function (r) { return r.cells.length; });
  return rows.length ? { t: 'table', rows: rows } : null;
}
function htmlToIR(html) {
  var doc = parseHtml(html || ''), ir = blocksOf(doc.body, {}, {}), out = [], pending = false;
  ir.forEach(function (b) {             // a page break becomes "break before" on the next paragraph
    if (b.t === 'pb') { pending = true; return; }
    if (pending) { if (b.t === 'p') b.pbb = true; else out.push({ t: 'p', kind: 'p', align: null, runs: [], pbb: true }); pending = false; }
    out.push(b);
  });
  if (pending) out.push({ t: 'p', kind: 'p', align: null, runs: [], pbb: true });
  return out;
}

// lay a table out on a grid: each row becomes [{cell, span, vcont}], so rowspans/colspans work in both formats
function gridOf(tbl) {
  var occ = [], grid = [], ncols = 0;
  tbl.rows.forEach(function (row, r) {
    var out = [], col = 0; occ[r] = occ[r] || [];
    function skipOcc() { while (occ[r][col]) { out.push({ cell: null, span: 1, vcont: true, src: occ[r][col] }); col++; } }
    row.cells.forEach(function (cell) {
      skipOcc();
      out.push({ cell: cell, span: cell.colspan, vcont: false, row: row });
      for (var k = 0; k < cell.rowspan; k++) { occ[r + k] = occ[r + k] || []; for (var j = 0; j < cell.colspan; j++) if (k || j) occ[r + k][col + j] = cell; }
      for (var j2 = 1; j2 < cell.colspan; j2++) out.push({ cell: null, span: 1, hcover: true });
      col += cell.colspan;
    });
    skipOcc(); ncols = Math.max(ncols, col); grid.push({ items: out, head: row.head || row.cells.every(function (c) { return c.head; }) });
  });
  return { rows: grid, ncols: ncols || 1 };
}
function isEmptyRun(r) { return false; }

/* ------------------------------------------------------------------ DOCX writer */
var W_NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
var XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

function docxRunXml(r, x, force) {
  if (r.br) return '<w:r><w:br/></w:r>';
  if (r.img) return docxImage(r.img, x);
  var rp = '';
  if (r.link) rp += '<w:rStyle w:val="Hyperlink"/>';
  if (r.font) rp += '<w:rFonts w:ascii="' + xs(r.font) + '" w:hAnsi="' + xs(r.font) + '" w:cs="' + xs(r.font) + '"/>';
  if (r.b || (force && force.b)) rp += '<w:b/><w:bCs/>';
  if (r.i) rp += '<w:i/><w:iCs/>';
  if (r.s) rp += '<w:strike/>';
  if (r.color) rp += '<w:color w:val="' + r.color + '"/>';
  if (r.size) rp += '<w:sz w:val="' + Math.round(r.size * 2) + '"/><w:szCs w:val="' + Math.round(r.size * 2) + '"/>';
  if (r.u) rp += '<w:u w:val="single"/>';
  if (r.bg) rp += '<w:shd w:val="clear" w:color="auto" w:fill="' + r.bg + '"/>';
  if (r.sup) rp += '<w:vertAlign w:val="superscript"/>'; else if (r.sub) rp += '<w:vertAlign w:val="subscript"/>';
  var pr = rp ? '<w:rPr>' + rp + '</w:rPr>' : '';
  var out = r.text.split('\t').map(function (seg, i) {
    return (i ? '<w:r>' + pr + '<w:tab/></w:r>' : '') + (seg ? '<w:r>' + pr + '<w:t xml:space="preserve">' + xs(seg) + '</w:t></w:r>' : '');
  }).join('');
  return out;
}
function docxImage(im, x) {
  var ext = MIME_EXT[im.mime], n = ++x.imgN, name = 'image' + n + '.' + ext, rid = 'rId' + (++x.rid);
  x.media.push({ name: name, bytes: im.bytes, ext: ext }); x.rels.push('<Relationship Id="' + rid + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/' + name + '"/>');
  var cx = Math.round(im.w * 9525), cy = Math.round(im.h * 9525);
  return '<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="' + cx + '" cy="' + cy + '"/><wp:docPr id="' + n + '" name="Picture ' + n + '" descr="' + xs(im.alt || '') + '"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="' + n + '" name="' + name + '"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="' + rid + '"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>';
}
function docxRuns(runs, x, force) {
  var out = '', i = 0;
  while (i < runs.length) {
    var r = runs[i];
    if (r.link) {                                  // group consecutive runs of one link
      var j = i, inner = '';
      while (j < runs.length && runs[j].link === r.link) { inner += docxRunXml(runs[j], x, force); j++; }
      var rid = 'rId' + (++x.rid);
      x.rels.push('<Relationship Id="' + rid + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="' + xs(r.link) + '" TargetMode="External"/>');
      out += '<w:hyperlink r:id="' + rid + '" w:history="1">' + inner + '</w:hyperlink>'; i = j;
    } else { out += docxRunXml(r, x, force); i++; }
  }
  return out;
}
var DOCX_STYLE = { p: null, h1: 'Heading1', h2: 'Heading2', h3: 'Heading3', h4: 'Heading4', h5: 'Heading5', h6: 'Heading6', quote: 'Quote', code: 'Code' };
function docxPara(b, x, o) {
  o = o || {};
  var pp = '', st = o.list ? 'ListParagraph' : DOCX_STYLE[b.kind];
  if (st) pp += '<w:pStyle w:val="' + st + '"/>';
  if (b.pbb) pp += '<w:pageBreakBefore/>';
  if (o.list) pp += '<w:numPr><w:ilvl w:val="' + o.list.lvl + '"/><w:numId w:val="' + o.list.numId + '"/></w:numPr>';
  var sp = '';
  if (b.mt !== undefined) sp += ' w:before="' + Math.round(b.mt * 20) + '"'; if (b.mb !== undefined) sp += ' w:after="' + Math.round(b.mb * 20) + '"';
  if (b.lh) sp += ' w:line="' + Math.round(b.lh * 240) + '" w:lineRule="auto"';
  if (sp) pp += '<w:spacing' + sp + '/>';
  if (!o.list && (b.ml !== undefined || b.ti !== undefined)) {
    var ind = ''; if (b.ml) ind += ' w:left="' + Math.round(b.ml * 20) + '"';
    if (b.ti > 0) ind += ' w:firstLine="' + Math.round(b.ti * 20) + '"'; else if (b.ti < 0) ind += ' w:hanging="' + Math.round(-b.ti * 20) + '"';
    if (ind) pp += '<w:ind' + ind + '/>';
  }
  var jc = { center: 'center', right: 'right', justify: 'both' }[b.align]; if (jc) pp += '<w:jc w:val="' + jc + '"/>';
  return '<w:p>' + (pp ? '<w:pPr>' + pp + '</w:pPr>' : '') + docxRuns(b.runs, x, o.force) + '</w:p>';
}
function docxBlocks(blocks, x, o) { return blocks.map(function (b) { return docxBlock(b, x, o); }).join(''); }
function docxBlock(b, x, o) {
  if (b.t === 'p') return docxPara(b, x, o);
  if (b.t === 'hr') return '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="999999"/></w:pBdr></w:pPr></w:p>';
  if (b.t === 'list') return docxList(b, x, 0, null);
  if (b.t === 'table') return docxTable(b, x);
  return '';
}
function docxList(L, x, lvl, parent) {
  var kind = L.ordered ? 'ol' : 'ul', numId;
  if (parent && parent.kind === kind) numId = parent.numId;
  else {
    numId = ++x.numN;
    x.nums.push('<w:num w:numId="' + numId + '"><w:abstractNumId w:val="' + (L.ordered ? 1 : 0) + '"/>' +
      (L.ordered ? '<w:lvlOverride w:ilvl="' + Math.min(lvl, 8) + '"><w:startOverride w:val="' + (L.start || 1) + '"/></w:lvlOverride>' : '') + '</w:num>');
  }
  var out = '';
  L.items.forEach(function (it) {
    it.blocks.forEach(function (bl, i) {
      if (bl.t === 'p' && i === 0) out += docxPara(bl, x, { list: { lvl: Math.min(lvl, 8), numId: numId } });
      else out += docxBlock(bl, x, null);
    });
    it.subs.forEach(function (s) { out += docxList(s, x, lvl + 1, { kind: kind, numId: numId }); });
  });
  return out;
}
function docxTable(t, x) {
  var g = gridOf(t), total = 9360, cw = Math.floor(total / g.ncols), out = '<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="' + total + '" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblLook w:val="04A0" w:firstRow="1" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/></w:tblPr><w:tblGrid>';
  for (var c = 0; c < g.ncols; c++) out += '<w:gridCol w:w="' + cw + '"/>';
  out += '</w:tblGrid>';
  g.rows.forEach(function (row) {
    out += '<w:tr>' + (row.head ? '<w:trPr><w:tblHeader/></w:trPr>' : '');
    row.items.forEach(function (it) {
      if (it.hcover) return;
      var pr = '<w:tcW w:w="' + (cw * it.span) + '" w:type="dxa"/>';
      if (it.span > 1) pr += '<w:gridSpan w:val="' + it.span + '"/>';
      if (it.vcont) { out += '<w:tc><w:tcPr>' + pr + '<w:vMerge/></w:tcPr><w:p/></w:tc>'; return; }
      var cell = it.cell; if (cell.rowspan > 1) pr += '<w:vMerge w:val="restart"/>';
      var fill = cell.bg || (cell.head ? 'F2F2F2' : null); if (fill) pr += '<w:shd w:val="clear" w:color="auto" w:fill="' + fill + '"/>';
      var body = docxBlocks(cell.blocks, x, null); if (!/<\/w:p>$|<w:p\/>$/.test(body)) body += '<w:p/>';
      out += '<w:tc><w:tcPr>' + pr + '</w:tcPr>' + body + '</w:tc>';
    });
    out += '</w:tr>';
  });
  return out + '</w:tbl><w:p/>';
}
function docxStyles(M) {
  function head(id, name, sz, before) {
    return '<w:style w:type="paragraph" w:styleId="' + id + '"><w:name w:val="' + name + '"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="9"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="' + before + '" w:after="80"/><w:outlineLvl w:val="' + (+id.slice(-1) - 1) + '"/></w:pPr><w:rPr><w:b/><w:bCs/><w:sz w:val="' + sz + '"/><w:szCs w:val="' + sz + '"/></w:rPr></w:style>';
  }
  return XML_HEAD + '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="' + xs(M.font) + '" w:hAnsi="' + xs(M.font) + '" w:eastAsia="' + xs(M.font) + '" w:cs="' + xs(M.font) + '"/><w:sz w:val="' + Math.round(M.size * 2) + '"/><w:szCs w:val="' + Math.round(M.size * 2) + '"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="' + Math.round(M.pa * 20) + '" w:line="' + Math.round(M.lh * 240) + '" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
    '<w:style w:type="character" w:default="1" w:styleId="DefaultParagraphFont"><w:name w:val="Default Paragraph Font"/><w:uiPriority w:val="1"/><w:semiHidden/></w:style>' +
    head('Heading1', 'heading 1', 40, 360) + head('Heading2', 'heading 2', 32, 280) + head('Heading3', 'heading 3', 28, 240) +
    head('Heading4', 'heading 4', 24, 200) + head('Heading5', 'heading 5', 22, 200) + head('Heading6', 'heading 6', 20, 200) +
    '<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:pBdr><w:left w:val="single" w:sz="18" w:space="10" w:color="BBBBBB"/></w:pBdr><w:ind w:left="720"/></w:pPr><w:rPr><w:i/><w:iCs/><w:color w:val="555555"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Code"><w:name w:val="Code"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:shd w:val="clear" w:color="auto" w:fill="F4F4F4"/><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:rPr><w:rFonts w:ascii="Courier New" w:hAnsi="Courier New" w:cs="Courier New"/><w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="60"/><w:ind w:left="720"/><w:contextualSpacing/></w:pPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Header"><w:name w:val="header"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Footer"><w:name w:val="footer"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:style>' +
    '<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:uiPriority w:val="99"/><w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr></w:style>' +
    '<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:uiPriority w:val="99"/><w:semiHidden/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>' +
    '<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:basedOn w:val="TableNormal"/><w:uiPriority w:val="39"/><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="999999"/><w:left w:val="single" w:sz="4" w:space="0" w:color="999999"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="999999"/><w:right w:val="single" w:sz="4" w:space="0" w:color="999999"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="999999"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="999999"/></w:tblBorders></w:tblPr></w:style>' +
    '</w:styles>';
}
function docxNumbering(nums) {
  function abs(id, bullet) {
    var s = '<w:abstractNum w:abstractNumId="' + id + '"><w:multiLevelType w:val="hybridMultilevel"/>';
    for (var i = 0; i < 9; i++) {
      var fmt = bullet ? 'bullet' : ['decimal', 'lowerLetter', 'lowerRoman'][i % 3], txt = bullet ? ['\u2022', '\u25E6', '\u25AA'][i % 3] : '%' + (i + 1) + '.';
      s += '<w:lvl w:ilvl="' + i + '"><w:start w:val="1"/><w:numFmt w:val="' + fmt + '"/><w:lvlText w:val="' + txt + '"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="' + (720 * (i + 1)) + '" w:hanging="360"/></w:pPr>' + (bullet ? '<w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial" w:hint="default"/></w:rPr>' : '') + '</w:lvl>';
    }
    return s + '</w:abstractNum>';
  }
  return XML_HEAD + '<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' + abs(0, true) + abs(1, false) + nums.join('') + '</w:numbering>';
}
function htmlToDocx(html, opts) {
  opts = opts || {};
  var M = normMeta(opts.meta), x = { rid: 10, imgN: 0, media: [], rels: [], nums: [], numN: 0 }, ir = htmlToIR(html);
  var body = docxBlocks(ir, x, null) || '<w:p/>';
  var dims = pageDims(M), tw = function (v) { return Math.round(v * 1440); }, hfRefs = '', hfParts = [];
  [['header', M.header, 'hdr'], ['footer', M.footer, 'ftr']].forEach(function (h) {
    if (!h[1]) return;
    var rid = 'rId' + (++x.rid), name = h[0] + '1.xml', parts = h[1].text.split('{page}'), runs = '';
    parts.forEach(function (t, i) { if (t) runs += '<w:r><w:t xml:space="preserve">' + xs(t) + '</w:t></w:r>'; if (i < parts.length - 1) runs += '<w:fldSimple w:instr=" PAGE "><w:r><w:t>1</w:t></w:r></w:fldSimple>'; });
    hfParts.push({ name: name, type: h[0], xml: XML_HEAD + '<w:' + h[2] + ' ' + W_NS + '><w:p><w:pPr><w:pStyle w:val="' + (h[0] === 'header' ? 'Header' : 'Footer') + '"/>' + (h[1].align !== 'left' ? '<w:jc w:val="' + h[1].align + '"/>' : '') + '</w:pPr>' + runs + '</w:p></w:' + h[2] + '>' });
    x.rels.push('<Relationship Id="' + rid + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/' + h[0] + '" Target="' + name + '"/>');
    hfRefs += '<w:' + h[0] + 'Reference w:type="default" r:id="' + rid + '"/>';
  });
  var sect = '<w:sectPr>' + hfRefs + '<w:pgSz w:w="' + tw(dims[0]) + '" w:h="' + tw(dims[1]) + '"' + (M.orient === 'landscape' ? ' w:orient="landscape"' : '') + '/><w:pgMar w:top="' + tw(M.margins.t) + '" w:right="' + tw(M.margins.r) + '" w:bottom="' + tw(M.margins.b) + '" w:left="' + tw(M.margins.l) + '" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr>';
  var zip = new root.JSZip();
  zip.file('[Content_Types].xml', XML_HEAD + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="gif" ContentType="image/gif"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' + (M.header ? '<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>' : '') + (M.footer ? '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>' : '') + '</Types>');
  zip.file('_rels/.rels', XML_HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>');
  zip.file('docProps/core.xml', XML_HEAD + '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>' + xs(opts.title || '') + '</dc:title><dc:creator>Wizard Docs</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">' + new Date().toISOString().replace(/\.\d+Z$/, 'Z') + '</dcterms:created></cp:coreProperties>');
  zip.file('word/document.xml', XML_HEAD + '<w:document ' + W_NS + '><w:body>' + body + sect + '</w:body></w:document>');
  zip.file('word/styles.xml', docxStyles(M));
  hfParts.forEach(function (h) { zip.file('word/' + h.name, h.xml); });
  zip.file('word/numbering.xml', docxNumbering(x.nums));
  zip.file('word/_rels/document.xml.rels', XML_HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>' + x.rels.join('') + '</Relationships>');
  x.media.forEach(function (m) { zip.file('word/media/' + m.name, m.bytes); });
  return zip.generateAsync({ type: opts.type || 'uint8array', mimeType: DOCX_MIME, compression: 'DEFLATE' });
}

/* ------------------------------------------------------------------ ODT writer */
var ODF_NS = 'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" xmlns:loext="urn:org:documentfoundation:names:experimental:office:xmlns:loext:1.0" office:version="1.3"';
var ODF_HEADS = { p: 'Standard', h1: 'Heading_20_1', h2: 'Heading_20_2', h3: 'Heading_20_3', h4: 'Heading_20_4', h5: 'Heading_20_5', h6: 'Heading_20_6', quote: 'Quotations', code: 'Preformatted_20_Text' };
function odStyles() {
  this.auto = []; this.map = {}; this.fonts = {}; this.n = { P: 0, T: 0, Tb: 0 };
}
odStyles.prototype.font = function (f) { this.fonts[f] = 1; return f; };
odStyles.prototype.para = function (b) {
  var kind = b.kind, align = b.align, pr = '';
  if (align) pr += ' fo:text-align="' + { center: 'center', right: 'end', justify: 'justify' }[align] + '"';
  if (b.lh) pr += ' fo:line-height="' + Math.round(b.lh * 100) + '%"';
  if (b.mt !== undefined) pr += ' fo:margin-top="' + (b.mt / 72).toFixed(4) + 'in"';
  if (b.mb !== undefined) pr += ' fo:margin-bottom="' + (b.mb / 72).toFixed(4) + 'in"';
  if (b.ml !== undefined) pr += ' fo:margin-left="' + (b.ml / 72).toFixed(4) + 'in"';
  if (b.ti !== undefined) pr += ' fo:text-indent="' + (b.ti / 72).toFixed(4) + 'in"';
  if (b.pbb) pr += ' fo:break-before="page"';
  if (!pr) return ODF_HEADS[kind] || 'Standard';
  var key = 'P|' + kind + '|' + pr; if (this.map[key]) return this.map[key];
  var name = 'P' + (++this.n.P); this.map[key] = name;
  this.auto.push('<style:style style:name="' + name + '" style:family="paragraph" style:parent-style-name="' + (ODF_HEADS[kind] || 'Standard') + '"><style:paragraph-properties' + pr + '/></style:style>');
  return name;
};
odStyles.prototype.text = function (r, force) {
  var props = '';
  if (r.b || (force && force.b)) props += ' fo:font-weight="bold" style:font-weight-asian="bold" style:font-weight-complex="bold"';
  if (r.i) props += ' fo:font-style="italic" style:font-style-asian="italic" style:font-style-complex="italic"';
  if (r.u) props += ' style:text-underline-style="solid" style:text-underline-width="auto" style:text-underline-color="font-color"';
  if (r.s) props += ' style:text-line-through-style="solid"';
  if (r.color) props += ' fo:color="#' + r.color + '"';
  if (r.bg) props += ' fo:background-color="#' + r.bg + '"';
  if (r.size) props += ' fo:font-size="' + r.size + 'pt" style:font-size-asian="' + r.size + 'pt" style:font-size-complex="' + r.size + 'pt"';
  if (r.font) props += ' style:font-name="' + xs(this.font(r.font)) + '"';
  if (r.sup) props += ' style:text-position="super 58%"'; else if (r.sub) props += ' style:text-position="sub 58%"';
  if (!props) return null;
  if (this.map['T|' + props]) return this.map['T|' + props];
  var name = 'T' + (++this.n.T); this.map['T|' + props] = name;
  this.auto.push('<style:style style:name="' + name + '" style:family="text"><style:text-properties' + props + '/></style:style>');
  return name;
};
function odtRuns(runs, S, x, force) {
  var out = '', i = 0;
  function one(r) {
    if (r.br) return '<text:line-break/>';
    if (r.img) {
      var n = ++x.imgN, ext = MIME_EXT[r.img.mime], href = 'Pictures/img' + n + '.' + ext;
      x.media.push({ name: href, bytes: r.img.bytes, mime: r.img.mime });
      return '<draw:frame draw:style-name="fr1" draw:name="Image' + n + '" text:anchor-type="as-char" svg:width="' + (r.img.w / 96).toFixed(4) + 'in" svg:height="' + (r.img.h / 96).toFixed(4) + 'in" draw:z-index="0"><draw:image xlink:href="' + href + '" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/></draw:frame>';
    }
    var txt = xs(r.text).replace(/\t/g, '<text:tab/>').replace(/ {2,}/g, function (m) { return ' <text:s text:c="' + (m.length - 1) + '"/>'; }).replace(/^ /, '<text:s/>');
    var st = S.text(r, force);
    return st ? '<text:span text:style-name="' + st + '">' + txt + '</text:span>' : txt;
  }
  while (i < runs.length) {
    var r = runs[i];
    if (r.link) {
      var j = i, inner = '';
      while (j < runs.length && runs[j].link === r.link) { inner += one(runs[j]); j++; }
      out += '<text:a xlink:type="simple" xlink:href="' + xs(r.link) + '" text:style-name="Internet_20_link" text:visited-style-name="Visited_20_Internet_20_Link">' + inner + '</text:a>'; i = j;
    } else { out += one(r); i++; }
  }
  return out;
}
function odtBlocks(blocks, S, x, force) { return blocks.map(function (b) { return odtBlock(b, S, x, force); }).join(''); }
function odtBlock(b, S, x, force) {
  if (b.t === 'p') {
    var st = S.para(b), inner = odtRuns(b.runs, S, x, force);
    var hm = /^h([1-6])$/.exec(b.kind);
    return hm ? '<text:h text:style-name="' + st + '" text:outline-level="' + hm[1] + '">' + inner + '</text:h>' : '<text:p text:style-name="' + st + '">' + inner + '</text:p>';
  }
  if (b.t === 'hr') return '<text:p text:style-name="HR"/>';
  if (b.t === 'list') return odtList(b, S, x);
  if (b.t === 'table') return odtTable(b, S, x);
  return '';
}
function odtList(L, S, x) {
  var out = '<text:list text:style-name="' + (L.ordered ? 'LNum' : 'LBul') + '"' + (L.ordered && L.start > 1 ? '' : '') + '>';
  L.items.forEach(function (it, idx) {
    out += '<text:list-item' + (L.ordered && L.start > 1 && idx === 0 ? ' text:start-value="' + L.start + '"' : '') + '>';
    it.blocks.forEach(function (bl) { out += odtBlock(bl, S, x, null); });
    it.subs.forEach(function (s) { out += odtList(s, S, x); });
    out += '</text:list-item>';
  });
  return out + '</text:list>';
}
function odtTable(t, S, x) {
  var g = gridOf(t), tn = ++x.tblN, w = 6.5, cw = (w / g.ncols).toFixed(4);
  x.autoTbl.push('<style:style style:name="Tbl' + tn + '" style:family="table"><style:table-properties style:width="' + w + 'in" table:align="margins"/></style:style><style:style style:name="Tbl' + tn + 'C" style:family="table-column"><style:table-column-properties style:column-width="' + cw + 'in"/></style:style>');
  var out = '<table:table table:name="Table' + tn + '" table:style-name="Tbl' + tn + '"><table:table-column table:style-name="Tbl' + tn + 'C" table:number-columns-repeated="' + g.ncols + '"/>';
  var inHead = false;
  g.rows.forEach(function (row, ri) {
    if (row.head && !inHead) { out += '<table:table-header-rows>'; inHead = true; }
    if (!row.head && inHead) { out += '</table:table-header-rows>'; inHead = false; }
    out += '<table:table-row>';
    row.items.forEach(function (it) {
      if (it.hcover) { out += '<table:covered-table-cell/>'; return; }
      if (it.vcont) { out += '<table:covered-table-cell' + (it.span > 1 ? ' table:number-columns-repeated="' + it.span + '"' : '') + '/>'; return; }
      var cell = it.cell, key = 'TC|' + (cell.bg || (cell.head ? 'F2F2F2' : '')), name = S.map[key];
      if (!name) { name = 'TC' + (++S.n.Tb); S.map[key] = name; var bg = cell.bg || (cell.head ? 'F2F2F2' : null); x.autoTbl.push('<style:style style:name="' + name + '" style:family="table-cell"><style:table-cell-properties fo:padding="0.04in" fo:border="0.5pt solid #999999"' + (bg ? ' fo:background-color="#' + bg + '"' : '') + '/></style:style>'); }
      out += '<table:table-cell table:style-name="' + name + '" office:value-type="string"' + (it.span > 1 ? ' table:number-columns-spanned="' + it.span + '"' : '') + (cell.rowspan > 1 ? ' table:number-rows-spanned="' + cell.rowspan + '"' : '') + '>' + odtBlocks(cell.blocks, S, x, null) + '</table:table-cell>';
    });
    out += '</table:table-row>';
  });
  if (inHead) out += '</table:table-header-rows>';
  return out + '</table:table><text:p text:style-name="Standard"/>';
}
function odtListStyles() {
  var b = '', n = '';
  for (var i = 1; i <= 10; i++) {
    var ml = (0.5 * i).toFixed(2) + 'in';
    var lp = '<style:list-level-properties text:list-level-position-and-space-mode="label-alignment"><style:list-level-label-alignment text:label-followed-by="listtab" text:list-tab-stop-position="' + ml + '" fo:text-indent="-0.25in" fo:margin-left="' + ml + '"/></style:list-level-properties>';
    b += '<text:list-level-style-bullet text:level="' + i + '" text:style-name="Bullet_20_Symbols" text:bullet-char="' + ['\u2022', '\u25E6', '\u25AA'][(i - 1) % 3] + '">' + lp + '</text:list-level-style-bullet>';
    n += '<text:list-level-style-number text:level="' + i + '" text:style-name="Numbering_20_Symbols" style:num-suffix="." style:num-format="' + ['1', 'a', 'i'][(i - 1) % 3] + '">' + lp + '</text:list-level-style-number>';
  }
  return '<text:list-style style:name="LBul">' + b + '</text:list-style><text:list-style style:name="LNum">' + n + '</text:list-style>';
}
function odHf(h, tag) {
  if (!h) return '';
  var parts = h.text.split('{page}'), inner = parts.map(function (t, i) { return xs(t).replace(/ {2,}/g, function (m) { return ' <text:s text:c="' + (m.length - 1) + '"/>'; }) + (i < parts.length - 1 ? '<text:page-number text:select-page="current">1</text:page-number>' : ''); }).join('');
  return '<style:' + tag + '><text:p text:style-name="' + { left: 'HdrL', center: 'HdrC', right: 'HdrR' }[h.align] + '">' + inner + '</text:p></style:' + tag + '>';
}
function htmlToOdt(html, opts) {
  opts = opts || {};
  var M = normMeta(opts.meta), S = new odStyles(), x = { imgN: 0, media: [], tblN: 0, autoTbl: [] }, ir = htmlToIR(html);
  var body = odtBlocks(ir, S, x, null) || '<text:p text:style-name="Standard"/>';
  S.fonts[M.font] = 1; S.fonts['Courier New'] = 1;
  var faces = Object.keys(S.fonts).map(function (f) { return '<style:font-face style:name="' + xs(f) + '" svg:font-family="\'' + xs(f) + '\'"/>'; }).join('');
  var hs = [[20, 18, 12], [16, 14, 10], [14, 12, 8], [12, 11, 6], [11, 11, 6], [10, 11, 6]], headStyles = '';
  hs.forEach(function (h, i) { headStyles += '<style:style style:name="Heading_20_' + (i + 1) + '" style:display-name="Heading ' + (i + 1) + '" style:family="paragraph" style:parent-style-name="Heading" style:next-style-name="Standard" style:default-outline-level="' + (i + 1) + '" style:class="text"><style:paragraph-properties fo:margin-top="' + (h[0] / 72 * 1.2).toFixed(3) + 'in" fo:margin-bottom="0.055in" fo:keep-with-next="always"/><style:text-properties fo:font-size="' + h[0] + 'pt" fo:font-weight="bold" style:font-weight-asian="bold" style:font-weight-complex="bold"/></style:style>'; });
  var content = XML_HEAD + '<office:document-content ' + ODF_NS + '><office:font-face-decls>' + faces + '</office:font-face-decls><office:automatic-styles>' + S.auto.join('') + x.autoTbl.join('') +
    '<style:style style:name="fr1" style:family="graphic" style:parent-style-name="Graphics"><style:graphic-properties style:wrap="none" style:vertical-pos="top" style:vertical-rel="baseline" style:horizontal-pos="center" style:horizontal-rel="paragraph"/></style:style>' +
    '<style:style style:name="HR" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:margin-top="0.1in" fo:margin-bottom="0.1in" fo:border-bottom="0.75pt solid #999999" fo:padding="0in"/></style:style>' +
    '</office:automatic-styles><office:body><office:text>' + body + '</office:text></office:body></office:document-content>';
  var styles = XML_HEAD + '<office:document-styles ' + ODF_NS + '><office:font-face-decls>' + faces + '</office:font-face-decls><office:styles>' +
    '<style:default-style style:family="paragraph"><style:paragraph-properties fo:orphans="2" fo:widows="2" style:writing-mode="page"/><style:text-properties style:font-name="' + xs(M.font) + '" fo:font-size="' + M.size + 'pt" fo:language="en" fo:country="US"/></style:default-style>' +
    '<style:style style:name="Standard" style:family="paragraph" style:class="text"><style:paragraph-properties fo:margin-top="0in" fo:margin-bottom="' + (M.pa / 72).toFixed(4) + 'in" fo:line-height="' + Math.round(M.lh * 100) + '%"/></style:style>' +
    '<style:style style:name="Heading" style:family="paragraph" style:parent-style-name="Standard" style:next-style-name="Text_20_body" style:class="text"><style:paragraph-properties fo:keep-with-next="always"/></style:style>' +
    '<style:style style:name="Text_20_body" style:display-name="Text body" style:family="paragraph" style:parent-style-name="Standard" style:class="text"/>' + headStyles +
    '<style:style style:name="Quotations" style:family="paragraph" style:parent-style-name="Standard" style:class="html"><style:paragraph-properties fo:margin-left="0.5in" fo:margin-right="0in" fo:text-indent="0in" fo:border-left="2.25pt solid #bbbbbb" fo:padding-left="0.1in" fo:padding-top="0in" fo:padding-bottom="0in" fo:padding-right="0in"/><style:text-properties fo:font-style="italic" fo:color="#555555"/></style:style>' +
    '<style:style style:name="Preformatted_20_Text" style:display-name="Preformatted Text" style:family="paragraph" style:parent-style-name="Standard" style:class="html"><style:paragraph-properties fo:margin-top="0in" fo:margin-bottom="0in" fo:background-color="#f4f4f4"/><style:text-properties style:font-name="Courier New" fo:font-size="10pt"/></style:style>' +
    '<style:style style:name="Graphics" style:family="graphic"><style:graphic-properties text:anchor-type="as-char" svg:x="0in" svg:y="0in" style:wrap="none"/></style:style>' +
    '<style:style style:name="Internet_20_link" style:display-name="Internet link" style:family="text"><style:text-properties fo:color="#0563c1" style:text-underline-style="solid" style:text-underline-width="auto" style:text-underline-color="font-color"/></style:style>' +
    '<style:style style:name="Visited_20_Internet_20_Link" style:display-name="Visited Internet Link" style:family="text"><style:text-properties fo:color="#0563c1" style:text-underline-style="solid" style:text-underline-width="auto" style:text-underline-color="font-color"/></style:style>' +
    '<style:style style:name="Bullet_20_Symbols" style:display-name="Bullet Symbols" style:family="text"/><style:style style:name="Numbering_20_Symbols" style:display-name="Numbering Symbols" style:family="text"/>' +
    odtListStyles() + '</office:styles><office:automatic-styles><style:page-layout style:name="pm1"><style:page-layout-properties fo:page-width="' + pageDims(M)[0].toFixed(4) + 'in" fo:page-height="' + pageDims(M)[1].toFixed(4) + 'in" style:print-orientation="' + M.orient + '" fo:margin-top="' + M.margins.t + 'in" fo:margin-bottom="' + M.margins.b + 'in" fo:margin-left="' + M.margins.l + 'in" fo:margin-right="' + M.margins.r + 'in"/>' + '</style:page-layout>' + ['HdrL', 'HdrC', 'HdrR'].map(function (n, i) { return '<style:style style:name="' + n + '" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:margin-bottom="0in" fo:line-height="100%" fo:text-align="' + ['start', 'center', 'end'][i] + '"/></style:style>'; }).join('') + '</office:automatic-styles><office:master-styles><style:master-page style:name="Standard" style:page-layout-name="pm1">' + odHf(M.header, 'header') + odHf(M.footer, 'footer') + '</style:master-page></office:master-styles></office:document-styles>';
  var manifest = XML_HEAD + '<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.3"><manifest:file-entry manifest:full-path="/" manifest:version="1.3" manifest:media-type="' + ODT_MIME + '"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/><manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/><manifest:file-entry manifest:full-path="meta.xml" manifest:media-type="text/xml"/>' +
    x.media.map(function (m) { return '<manifest:file-entry manifest:full-path="' + m.name + '" manifest:media-type="' + m.mime + '"/>'; }).join('') + '</manifest:manifest>';
  var zip = new root.JSZip();
  zip.file('mimetype', ODT_MIME, { compression: 'STORE' });
  zip.file('META-INF/manifest.xml', manifest);
  zip.file('meta.xml', XML_HEAD + '<office:document-meta ' + ODF_NS + '><office:meta><dc:title>' + xs(opts.title || '') + '</dc:title><meta:generator>Wizard Docs</meta:generator><meta:creation-date>' + new Date().toISOString().replace(/\.\d+Z$/, '') + '</meta:creation-date></office:meta></office:document-meta>');
  zip.file('styles.xml', styles); zip.file('content.xml', content);
  x.media.forEach(function (m) { zip.file(m.name, m.bytes); });
  return zip.generateAsync({ type: opts.type || 'uint8array', mimeType: ODT_MIME, compression: 'DEFLATE' });
}

/* ------------------------------------------------------------------ shared HTML output for the readers */
function runsHtml(runs) {
  // merge neighbours with identical formatting, then nest tags
  var merged = [];
  runs.forEach(function (r) {
    var last = merged[merged.length - 1];
    if (last && r.text !== undefined && last.text !== undefined && sameFmt(last, r)) last.text += r.text; else merged.push(Object.assign({}, r));
  });
  var out = '', i = 0;
  function one(r) {
    if (r.br) return '<br>';
    if (r.img) return '<img src="' + r.img.src + '" width="' + Math.round(r.img.w) + '" height="' + Math.round(r.img.h) + '" alt="' + esc(r.img.alt || '') + '">';
    var h = esc(r.text).replace(/\t/g, '&emsp;').replace(/ {2,}/g, function (m) { return ' ' + '&nbsp;'.repeat(m.length - 1); });
    var css = '';
    if (r.color) css += 'color:#' + r.color + ';'; if (r.bg) css += 'background-color:#' + r.bg + ';';
    if (r.size) css += 'font-size:' + r.size + 'pt;'; if (r.font) css += 'font-family:\'' + r.font.replace(/['"<>&;]/g, '') + '\';';
    if (css) h = '<span style="' + css + '">' + h + '</span>';
    if (r.sup) h = '<sup>' + h + '</sup>'; else if (r.sub) h = '<sub>' + h + '</sub>';
    if (r.s) h = '<s>' + h + '</s>'; if (r.u && !r.link) h = '<u>' + h + '</u>'; if (r.i) h = '<em>' + h + '</em>'; if (r.b) h = '<strong>' + h + '</strong>';
    return h;
  }
  while (i < merged.length) {
    var r = merged[i];
    if (r.link) { var j = i, inner = ''; while (j < merged.length && merged[j].link === r.link) { inner += one(merged[j]); j++; } out += '<a href="' + esc(r.link) + '">' + inner + '</a>'; i = j; }
    else { out += one(r); i++; }
  }
  return out;
}
function sameFmt(a, b) { return ['b', 'i', 'u', 's', 'sup', 'sub', 'color', 'bg', 'size', 'font', 'link'].every(function (k) { return (a[k] || null) === (b[k] || null); }); }
function ppCss(pp) {
  if (!pp) return '';
  var c = '';
  if (pp.lh) c += 'line-height:' + pp.lh + ';'; if (pp.mt !== undefined) c += 'margin-top:' + pp.mt + 'pt;'; if (pp.mb !== undefined) c += 'margin-bottom:' + pp.mb + 'pt;';
  if (pp.ml !== undefined) c += 'margin-left:' + pp.ml + 'pt;'; if (pp.ti !== undefined) c += 'text-indent:' + pp.ti + 'pt;';
  return c;
}
function pHtml(kind, align, runs, pp) {
  var inner = runsHtml(runs), st = (align || (pp && ppCss(pp))) ? ' style="' + (align ? 'text-align:' + align + ';' : '') + ppCss(pp) + '"' : '';
  if (pp && pp.pb) st = st; 
  if (kind === 'code') return '<pre' + st + '>' + inner + '</pre>';
  if (/^h[1-6]$/.test(kind)) return '<' + kind + st + '>' + inner + '</' + kind + '>';
  if (kind === 'quote') return '<blockquote><p' + st + '>' + inner + '</p></blockquote>';
  if (!runs.length) return '<p' + st + '><br></p>';
  return '<p' + st + '>' + inner + '</p>';
}
function safeUrl(u) { u = String(u || '').trim(); return /^(https?:|mailto:|tel:)/i.test(u) ? u : null; }
function mergeQuotes(html) { return html.replace(/<\/blockquote><blockquote>/g, ''); }
function listHtml(L) {
  var tag = L.ordered ? 'ol' : 'ul';
  return '<' + tag + (L.ordered && L.start > 1 ? ' start="' + L.start + '"' : '') + '>' + L.items.map(function (it) {
    return '<li>' + it.html + it.subs.map(listHtml).join('') + '</li>';
  }).join('') + '</' + tag + '>';
}

/* ------------------------------------------------------------------ DOCX reader */
function xml(str) { var d = new DOMParser().parseFromString(str, 'application/xml'); if (d.getElementsByTagName('parsererror').length) throw new Error('This file looks damaged (its XML could not be read).'); return d; }
function kids(el, name) { var o = []; if (!el) return o; for (var c = el.firstChild; c; c = c.nextSibling) if (c.nodeType === 1 && (!name || c.localName === name)) o.push(c); return o; }
function kid(el, name) { if (!el) return null; for (var c = el.firstChild; c; c = c.nextSibling) if (c.nodeType === 1 && c.localName === name) return c; return null; }
function wval(el, name) { var k = kid(el, name); return k ? (k.getAttribute('w:val')) : null; }
function wtoggle(rPr, name) { var k = kid(rPr, name); if (!k) return undefined; var v = k.getAttribute('w:val'); return !(v === '0' || v === 'false' || v === 'off'); }
function dpart(zip, path) { var f = zip.file(path); return f ? f.async('string') : Promise.resolve(null); }

function docxRunProps(rPr, out) {
  if (!rPr) return out;
  var b = wtoggle(rPr, 'b'), i = wtoggle(rPr, 'i'), s = wtoggle(rPr, 'strike'), u = kid(rPr, 'u');
  if (b !== undefined) out.b = b; if (i !== undefined) out.i = i; if (s !== undefined) out.s = s;
  if (u) { var uv = u.getAttribute('w:val'); out.u = !(uv === 'none'); }
  var col = kid(rPr, 'color'); if (col) { var c = parseColor('#' + (col.getAttribute('w:val') || '')); if (c) out.color = c; }
  var shd = kid(rPr, 'shd'); if (shd) { var f = shd.getAttribute('w:fill'); if (f && f !== 'auto') { var c2 = parseColor('#' + f); if (c2) out.bg = c2; } }
  var hl = kid(rPr, 'highlight'); if (hl) { var hv = hl.getAttribute('w:val'); var hm = { yellow: 'ffff00', green: '00ff00', cyan: '00ffff', magenta: 'ff00ff', red: 'ff0000', blue: '0000ff', lightGray: 'd3d3d3' }[hv]; if (hm) out.bg = hm; }
  var sz = kid(rPr, 'sz'); if (sz) { var n = parseInt(sz.getAttribute('w:val'), 10); if (n) out.size = n / 2; }
  var rf = kid(rPr, 'rFonts'); if (rf) { var fn = rf.getAttribute('w:ascii') || rf.getAttribute('w:hAnsi'); if (fn) out.font = fn; }
  var va = wval(rPr, 'vertAlign'); if (va === 'superscript') out.sup = true; else if (va === 'subscript') out.sub = true;
  return out;
}
function docxToHtml(buf) {
  var JSZ = root.JSZip, S = { styles: {}, def: {}, nums: {}, abs: {}, rels: {}, warn: {} };
  return JSZ.loadAsync(buf).then(function (zip) {
    return Promise.all([dpart(zip, 'word/document.xml'), dpart(zip, 'word/styles.xml'), dpart(zip, 'word/numbering.xml'), dpart(zip, 'word/_rels/document.xml.rels'), dpart(zip, 'word/footnotes.xml'), dpart(zip, 'word/endnotes.xml'), dpart(zip, 'word/comments.xml'), docxHf(zip)]).then(function (p) {
      if (!p[0]) throw new Error('This does not look like a Word document (no document body found).');
      var doc = xml(p[0]);
      if (p[1]) readStyles(xml(p[1]), S);
      S.meta = docxMeta(S, kid(doc.documentElement, 'body'), p[7]);
      if (p[2]) readNumbering(xml(p[2]), S);
      if (p[3]) kids(xml(p[3]).documentElement, 'Relationship').forEach(function (r) { S.rels[r.getAttribute('Id')] = { target: r.getAttribute('Target'), mode: r.getAttribute('TargetMode') }; });
      var body = kid(doc.documentElement, 'body'), imgs = {}, need = [];
      // pre-load every picture so the (synchronous) conversion below can inline them
      Object.keys(S.rels).forEach(function (id) {
        var t = S.rels[id].target; if (S.rels[id].mode === 'External' || !/\.(png|jpe?g|gif|bmp|svg|webp)$/i.test(t)) return;
        var path = t.charAt(0) === '/' ? t.slice(1) : 'word/' + t.replace(/^\.\//, ''); var f = zip.file(path);
        if (f) need.push(f.async('uint8array').then(function (u8) { imgs[id] = { u8: u8, mime: EXT_MIME[t.split('.').pop().toLowerCase()] || 'image/png' }; }));
      });
      S.imgs = imgs;
      S.fn = {}; S.notes = [];
      [p[4], p[5]].forEach(function (src, k) { if (!src) return; kids(xml(src).documentElement).forEach(function (f) { var id = f.getAttribute('w:id'); if (f.localName === 'footnote' || f.localName === 'endnote') S.fn[(k ? 'e' : 'f') + id] = f.textContent.replace(/\s+/g, ' ').trim(); }); });
      if (p[6] && /<w:comment[ >]/.test(p[6])) S.warn['Comments are not shown.'] = 1;
      if (/<w:ins |<w:del /.test(p[0])) S.warn['Tracked changes were accepted.'] = 1;
      return Promise.all(need).then(function () {
        var html = docBlocks(body, S);
        if (S.notes.length) html += '<hr>' + S.notes.map(function (t, i) { return '<p><sup>' + (i + 1) + '</sup> ' + esc(t) + '</p>'; }).join('');
        return { html: html, meta: S.meta, warnings: Object.keys(S.warn) };
      });
    });
  });
}
function docxHf(zip) {
  var o = {}, names = Object.keys(zip.files).filter(function (n) { return /^word\/(header|footer)\d*\.xml$/.test(n); });
  return Promise.all(names.map(function (n) { return zip.file(n).async('string').then(function (t) { o[n.slice(5)] = t; }); })).then(function () { return Promise.all([dpart(zip, 'word/_rels/document.xml.rels')]).then(function (r) { o._rels = r[0]; return o; }); });
}
function hfFrom(x) {
  if (!x) return null;
  var d = xml(x), txt = '', al = 'left', first = true;
  kids(d.documentElement, 'p').forEach(function (p) {
    if (!txt.trim() || first) { var jc = wval(kid(p, 'pPr'), 'jc'); if (jc) al = jcMap(jc) === 'justify' ? 'left' : (jcMap(jc) || 'left'); }
    var t = '';
    (function walk(n) { kids(n).forEach(function (c) {
      var nm = c.localName;
      if (nm === 't') t += c.textContent; else if (nm === 'tab') t += ' '; else if (nm === 'fldSimple' && /PAGE/.test(c.getAttribute('w:instr') || '')) t += '{page}';
      else if (nm === 'instrText' && /\bPAGE\b/.test(c.textContent)) t += '{page}';
      else if (nm === 'fldChar' || nm === 'instrText') { }
      else if (nm !== 'rPr' && nm !== 'pPr') walk(c);
    }); })(p);
    t = t.replace(/\{page\}(\s*\{page\})+/g, '{page}');
    if (t.trim()) { txt += (txt ? ' ' : '') + t.trim(); first = false; }
  });
  return txt.trim() ? { text: txt, align: al } : null;
}
function docxMeta(S, body, hfs) {
  var m = { margins: {} }, sp = null;
  kids(body, 'sectPr').forEach(function (x) { sp = x; });
  if (!sp) kids(body, 'p').forEach(function (p) { var pp = kid(p, 'pPr'); if (pp && kid(pp, 'sectPr')) sp = kid(pp, 'sectPr'); });
  if (sp) {
    var sz = kid(sp, 'pgSz'), mg = kid(sp, 'pgMar');
    if (sz) {
      var w = parseInt(sz.getAttribute('w:w'), 10) / 1440, h = parseInt(sz.getAttribute('w:h'), 10) / 1440, land = sz.getAttribute('w:orient') === 'landscape' || w > h;
      var a = Math.min(w, h), b = Math.max(w, h), best = null, bd = 9;
      Object.keys(PAGES).forEach(function (k) { var dd = Math.abs(PAGES[k][0] - a) + Math.abs(PAGES[k][1] - b); if (dd < bd) { bd = dd; best = k; } });
      if (best && bd < 0.3) m.page = best; m.orient = land ? 'landscape' : 'portrait';
    }
    if (mg) ['top:t', 'right:r', 'bottom:b', 'left:l'].forEach(function (z) { z = z.split(':'); var v = parseInt(mg.getAttribute('w:' + z[0]), 10); if (!isNaN(v)) m.margins[z[1]] = v / 1440; });
    var rels = {}; if (hfs && hfs._rels) kids(xml(hfs._rels).documentElement, 'Relationship').forEach(function (r) { rels[r.getAttribute('Id')] = r.getAttribute('Target'); });
    ['header', 'footer'].forEach(function (k) {
      var refs = kids(sp, k + 'Reference'), ref = refs.filter(function (r) { return r.getAttribute('w:type') === 'default'; })[0] || refs[0];
      if (ref && hfs && rels[ref.getAttribute('r:id')]) m[k] = hfFrom(hfs[rels[ref.getAttribute('r:id')].replace(/^\.?\//, '')]);
    });
  }
  var nm = S.styles['Normal'] || S.styles['Standard'], chain = nm ? [nm] : [];
  var d = Object.assign({}, S.def); if (nm && nm.rPr) docxRunProps(nm.rPr, d);
  if (d.font) m.font = d.font; if (d.size) m.size = d.size;
  m.lh = 1; m.pa = 0;
  var dd = null; // default paragraph spacing: docDefaults then Normal
  [S.defP, nm && nm.pPr].forEach(function (pr) { var s2 = pr && kid(pr, 'spacing'); if (s2) { var ln = s2.getAttribute('w:line'); if (ln && (s2.getAttribute('w:lineRule') || 'auto') === 'auto') m.lh = Math.round(parseInt(ln, 10) / 240 * 100) / 100; var af = s2.getAttribute('w:after'); if (af) m.pa = parseInt(af, 10) / 20; } });
  S.def.size = m.size || S.def.size;
  return m;
}
function readStyles(sd, S) {
  var dd = kid(sd.documentElement, 'docDefaults');
  if (dd) { var rp = kid(kid(dd, 'rPrDefault'), 'rPr'); if (rp) { S.def = docxRunProps(rp, {}); } var pd = kid(kid(dd, 'pPrDefault'), 'pPr'); if (pd) S.defP = pd; }
  kids(sd.documentElement, 'style').forEach(function (st) {
    var id = st.getAttribute('w:styleId'), nm = kid(st, 'name');
    S.styles[id] = { id: id, type: st.getAttribute('w:type'), name: nm ? (nm.getAttribute('w:val') || '') : '', based: wval(st, 'basedOn'), pPr: kid(st, 'pPr'), rPr: kid(st, 'rPr') };
  });
}
function readNumbering(nd, S) {
  kids(nd.documentElement, 'abstractNum').forEach(function (a) {
    var lv = {}; kids(a, 'lvl').forEach(function (l) { lv[l.getAttribute('w:ilvl')] = { fmt: wval(l, 'numFmt'), start: parseInt(wval(l, 'start'), 10) || 1 }; });
    S.abs[a.getAttribute('w:abstractNumId')] = lv;
  });
  kids(nd.documentElement, 'num').forEach(function (n) {
    var ov = {}; kids(n, 'lvlOverride').forEach(function (o) { var so = wval(o, 'startOverride'); if (so) ov[o.getAttribute('w:ilvl')] = parseInt(so, 10); });
    S.nums[n.getAttribute('w:numId')] = { abs: wval(n, 'abstractNumId'), ov: ov };
  });
}
function styleChain(S, id) { var out = [], seen = {}; while (id && S.styles[id] && !seen[id]) { seen[id] = 1; out.push(S.styles[id]); id = S.styles[id].based; } return out; }
function paraInfo(pPr, S) {
  var info = { kind: 'p', align: null, num: null, fmt: {}, ilvl: 0 }, sid = wval(pPr, 'pStyle'), chain = styleChain(S, sid);
  for (var i = 0; i < chain.length; i++) {
    var nm = (chain[i].name || chain[i].id || '').toLowerCase(), m = /^heading\s*([1-6])$/.exec(nm.replace(/\s+/g, ' '));
    if (m) { info.kind = 'h' + m[1]; break; }
    if (nm === 'title') { info.kind = 'h1'; break; }
    if (nm === 'subtitle') { info.kind = 'h2'; break; }
    if (/^(quote|intense quote|block text|block quotation|quotations)$/.test(nm)) { info.kind = 'quote'; break; }
    if (/^(code|source code|preformatted text|html preformatted|macro text|plain text)$/.test(nm)) { info.kind = 'code'; break; }
  }
  var styled = info.kind === 'p' || info.kind === 'quote' || info.kind === 'code';
  for (var k = chain.length - 1; k >= 0; k--) {          // base styles first, most specific last
    var sp = chain[k].pPr;
    if (sp) {
      var jc = wval(sp, 'jc'); if (jc) info.align = jcMap(jc);
      var np = kid(sp, 'numPr'); if (np) info.num = { id: wval(np, 'numId'), lvl: parseInt(wval(np, 'ilvl'), 10) || (info.num ? info.num.lvl : 0) };
    }
    if (styled && info.kind === 'p' && chain[k].rPr) { var f = {}; docxRunProps(chain[k].rPr, f); delete f.size; delete f.font; Object.assign(info.fmt, f); }
  }
  if (pPr) {
    var jc2 = wval(pPr, 'jc'); if (jc2) info.align = jcMap(jc2);
    var np2 = kid(pPr, 'numPr'); if (np2) { var id2 = wval(np2, 'numId'); info.num = id2 ? { id: id2, lvl: parseInt(wval(np2, 'ilvl'), 10) || 0 } : null; }
  }
  var pp = {}, M = S.meta || {};
  for (var q = chain.length - 1; q >= -1; q--) {
    var pr = q >= 0 ? chain[q].pPr : pPr; if (!pr) continue;
    var sp2 = kid(pr, 'spacing'), ind = kid(pr, 'ind');
    if (sp2) {
      var ln = sp2.getAttribute('w:line'), lr = sp2.getAttribute('w:lineRule') || 'auto', bf = sp2.getAttribute('w:before'), af = sp2.getAttribute('w:after');
      if (ln && lr === 'auto') pp.lh = Math.round(parseInt(ln, 10) / 240 * 100) / 100;
      if (bf !== null && bf !== '') pp.mt = parseInt(bf, 10) / 20; if (af !== null && af !== '') pp.mb = parseInt(af, 10) / 20;
    }
    if (ind) {
      var lf = ind.getAttribute('w:left') || ind.getAttribute('w:start'), fl = ind.getAttribute('w:firstLine'), hg = ind.getAttribute('w:hanging');
      if (lf) pp.ml = parseInt(lf, 10) / 20; if (fl) pp.ti = parseInt(fl, 10) / 20; if (hg) pp.ti = -parseInt(hg, 10) / 20;
    }
  }
  if (pPr && kid(pPr, 'pageBreakBefore')) pp.pb = true;
  if (pp.lh === M.lh) delete pp.lh; if (pp.mb === M.pa) delete pp.mb; if (pp.mt === 0) delete pp.mt;
  if (!pp.ml) delete pp.ml; if (!pp.ti) delete pp.ti;
  info.pp = info.kind === 'p' ? pp : (pp.pb ? { pb: true } : {});
  if (info.num && (info.num.id === '0' || !S.nums[info.num.id])) info.num = null;
  if (info.kind !== 'p' && /^h/.test(info.kind)) info.num = null;
  return info;
}
function pbWrap(pp, h) { return pp && pp.pb ? '<hr data-pb="1">' + h : h; }
function jcMap(v) { return { center: 'center', right: 'right', end: 'right', both: 'justify', distribute: 'justify' }[v] || null; }
function docRuns(par, S, base, runs) {
  kids(par).forEach(function (c) {
    var n = c.localName;
    if (n === 'r') runRuns(c, S, base, runs);
    else if (n === 'hyperlink') {
      var rid = c.getAttributeNS ? (c.getAttribute('r:id') || '') : '', href = rid && S.rels[rid] && S.rels[rid].mode === 'External' ? safeUrl(S.rels[rid].target) : null;
      var sub = []; docRuns(c, S, base, sub); sub.forEach(function (r) { if (href) r.link = href; runs.push(r); });
    }
    else if (n === 'ins' || n === 'smartTag' || n === 'sdt' || n === 'fldSimple' || n === 'customXml') docRuns(n === 'sdt' ? (kid(c, 'sdtContent') || c) : c, S, base, runs);
    else if (n === 'del') { /* deleted text is dropped */ }
  });
}
function runRuns(r, S, base, runs) {
  var rPr = kid(r, 'rPr'), fmt = Object.assign({}, base), rs = rPr && wval(rPr, 'rStyle');
  if (rs) styleChain(S, rs).reverse().forEach(function (st) { if (st.rPr && !/^hyperlink$/i.test(st.name)) { var f = {}; docxRunProps(st.rPr, f); delete f.size; delete f.font; Object.assign(fmt, f); } });
  docxRunProps(rPr, fmt);
  // ignore sizes that are just the document default (Word writes them on every run)
  if (fmt.size && S.def.size && fmt.size === S.def.size) delete fmt.size;
  kids(r).forEach(function (c) {
    var n = c.localName;
    if (n === 't') runs.push(Object.assign({ text: c.textContent }, fmt));
    else if (n === 'tab') runs.push(Object.assign({ text: '\t' }, fmt));
    else if (n === 'br' || n === 'cr') { if (c.getAttribute('w:type') !== 'page') runs.push({ br: true }); else runs.push({ pb: true }); }
    else if (n === 'noBreakHyphen') runs.push(Object.assign({ text: '\u2011' }, fmt));
    else if (n === 'footnoteReference' || n === 'endnoteReference') { var nt = S.fn[(n === 'footnoteReference' ? 'f' : 'e') + c.getAttribute('w:id')]; if (nt) { S.notes.push(nt); runs.push(Object.assign({}, fmt, { text: String(S.notes.length), sup: true })); } }
    else if (n === 'sym') { /* symbol glyphs are font-specific: skipped */ }
    else if (n === 'drawing' || n === 'pict') picture(c, S, runs, fmt);
    else if (n === 'AlternateContent') { var ch = kid(c, 'Choice'); if (ch) kids(ch).forEach(function (d) { if (d.localName === 'drawing' || d.localName === 'pict') picture(d, S, runs, fmt); }); }
  });
}
function picture(d, S, runs, fmt) {
  var blips = d.getElementsByTagName('a:blip'), v = d.getElementsByTagName('v:imagedata');
  var rid = blips.length ? blips[0].getAttribute('r:embed') : (v.length ? v[0].getAttribute('r:id') : null), im = rid && S.imgs[rid];
  if (!im) { S.warn['Some drawings and shapes could not be shown.'] = 1; return; }
  var ext = d.getElementsByTagName('wp:extent')[0], w = 0, h = 0;
  if (ext) { w = parseInt(ext.getAttribute('cx'), 10) / 9525; h = parseInt(ext.getAttribute('cy'), 10) / 9525; }
  if (!w || !h) { var nat = imgSize(im.u8) || { w: 300, h: 200 }; w = nat.w; h = nat.h; }
  if (w > PAGE_W_PX) { h = h * PAGE_W_PX / w; w = PAGE_W_PX; }
  var dp = d.getElementsByTagName('wp:docPr')[0];
  runs.push({ img: { src: dataUri(im.u8, im.mime), w: w, h: h, alt: dp ? (dp.getAttribute('descr') || '') : '' }, link: fmt.link });
}
function docBlocks(parent, S) {
  var out = '', listStack = null;
  function closeLists() { if (listStack && listStack.length) { out += listHtml(listStack[0].list); } listStack = null; }
  kids(parent).forEach(function (el) {
    var n = el.localName;
    if (n === 'p') {
      var pPr = kid(el, 'pPr'), info = paraInfo(pPr, S), runs = [];
      docRuns(el, S, info.fmt, runs);
      if (info.num) { listItem(info, runs); return; }
      closeLists();
      if (!runs.length && pPr && kid(kid(pPr, 'pBdr'), 'bottom') && wval(kid(pPr, 'pBdr'), 'bottom') !== 'nil') { out += '<hr>'; return; }
      var hasPb = runs.some(function (r) { return r.pb; }); runs = runs.filter(function (r) { return !r.pb; });
      var ipp = S.inCell ? {} : info.pp; info.pp = ipp;
      out += (hasPb ? '<hr data-pb="1">' : '') + pbWrap(info.pp, pHtml(info.kind, info.align, runs, info.pp)).replace(/^(<hr data-pb="1">)(<hr data-pb="1">)/, '$1');
    } else if (n === 'tbl') { closeLists(); out += tableHtml(el, S); }
    else if (n === 'sdt') { closeLists(); out += docBlocks(kid(el, 'sdtContent') || el, S); }
    else if (n === 'ins') { closeLists(); out += docBlocks(el, S); }
  });
  closeLists();
  return mergeQuotes(out);
  function listItem(info, runs) {
    var num = S.nums[info.num.id], lv = S.abs[num.abs] && S.abs[num.abs][String(info.num.lvl)] || { fmt: 'decimal', start: 1 };
    var ordered = lv.fmt !== 'bullet' && lv.fmt !== 'none', html = pHtml('p', info.align, runs).replace(/^<p( style="[^"]*")?>/, '').replace(/<\/p>$/, '');
    if (!runs.length) html = '<br>';
    var key = info.num.id;
    if (listStack && info.num.lvl === 0 && listStack[0].key !== key) closeLists();
    if (!listStack) listStack = [];
    var depth = Math.min(info.num.lvl, listStack.length);
    while (listStack.length > depth + 1) listStack.pop();
    if (listStack.length === depth + 1 && listStack[depth].ordered !== ordered) { if (depth === 0) { closeLists(); listStack = []; } else listStack.pop(); }
    if (listStack.length === depth) {
      var L = { t: 'list', ordered: ordered, start: ordered ? ((num.ov[String(info.num.lvl)] || lv.start || 1)) : 1, items: [] };
      if (depth === 0) { S.cnt = S.cnt || {}; if (ordered && S.cnt[key] && !num.ov[String(info.num.lvl)]) L.start = S.cnt[key] + 1; }
      else { var parent = listStack[depth - 1].list; parent.items[parent.items.length - 1].subs.push(L); }
      listStack.push({ list: L, ordered: ordered, key: key });
    }
    var top = listStack[depth]; top.list.items.push({ html: html, subs: [] });
    if (depth === 0) { S.cnt = S.cnt || {}; S.cnt[key] = (top.list.start || 1) + top.list.items.length - 1; }
  }
}
function tableHtml(tbl, S) {
  var rows = [], vm = {};
  kids(tbl, 'tr').forEach(function (tr, ri) {
    var head = !!kid(kid(tr, 'trPr'), 'tblHeader'), col = 0, cells = [];
    kids(tr, 'tc').forEach(function (tc) {
      var pr = kid(tc, 'tcPr'), span = parseInt(wval(pr, 'gridSpan'), 10) || 1, vmv = pr && kid(pr, 'vMerge');
      if (vmv) {
        var v = vmv.getAttribute('w:val');
        if (v !== 'restart' && vm[col]) { vm[col].rowspan++; col += span; return; }
      }
      var cell = { colspan: span, rowspan: 1, head: head, html: (S.inCell = true, (function(h){ S.inCell = false; return h; })(docBlocks(tc, S))), bg: null };
      var sh = pr && kid(pr, 'shd'); if (sh) { var f = sh.getAttribute('w:fill'); var c = f && f !== 'auto' && parseColor('#' + f); if (c && c !== 'ffffff') cell.bg = c; }
      if (vmv) vm[col] = cell; else delete vm[col];
      cells.push(cell); col += span;
    });
    rows.push({ cells: cells, head: head });
  });
  return '<table><tbody>' + rows.map(function (r) {
    return '<tr>' + r.cells.map(function (c) {
      var tag = c.head ? 'th' : 'td';
      return '<' + tag + (c.colspan > 1 ? ' colspan="' + c.colspan + '"' : '') + (c.rowspan > 1 ? ' rowspan="' + c.rowspan + '"' : '') + (c.bg ? ' style="background-color:#' + c.bg + '"' : '') + '>' + (c.html || '<p><br></p>') + '</' + tag + '>';
    }).join('') + '</tr>';
  }).join('') + '</tbody></table>';
}

/* ------------------------------------------------------------------ ODT reader */
function oa(el, name) { return el.getAttribute(name); }
function cssLen(v) {       // ODF length -> px
  var m = String(v || '').match(/^(-?[\d.]+)(in|cm|mm|pt|px|pc)?$/); if (!m) return 0; var n = parseFloat(m[1]);
  return { in: 96, cm: 37.795, mm: 3.7795, pt: 1.3333, px: 1, pc: 16 }[m[2] || 'px'] * n;
}
function odtToHtml(buf) {
  return root.JSZip.loadAsync(buf).then(function (zip) {
    return Promise.all([dpart(zip, 'content.xml'), dpart(zip, 'styles.xml')]).then(function (p) {
      if (!p[0]) throw new Error('This does not look like an OpenDocument text file (no content found).');
      var cx = xml(p[0]), sx = p[1] ? xml(p[1]) : null;
      return odfConvert(cx, sx, function (path) { var f = zip.file(path); return f ? f.async('uint8array') : Promise.resolve(null); });
    });
  });
}
function fodtToHtml(text) { var d = xml(text); return odfConvert(d, d, function () { return Promise.resolve(null); }); }

function odfConvert(cx, sx, loadBin) {
  var S = { styles: {}, fonts: {}, lists: {}, warn: {}, notes: [], imgs: {}, pend: [] };
  [sx, cx].forEach(function (d) {
    if (!d) return;
    var root_ = d.documentElement;
    kids(kid(root_, 'font-face-decls'), 'font-face').forEach(function (f) { var fam = oa(f, 'svg:font-family'); if (fam) S.fonts[oa(f, 'style:name')] = fam.replace(/["']/g, '').split(',')[0].trim(); });
    [kid(root_, 'styles'), kid(root_, 'automatic-styles')].forEach(function (sec) {
      kids(sec, 'style').forEach(function (st) { S.styles[(oa(st, 'style:family') || '') + '|' + oa(st, 'style:name')] = { el: st, fam: oa(st, 'style:family'), parent: oa(st, 'style:parent-style-name'), disp: oa(st, 'style:display-name') || oa(st, 'style:name'), level: oa(st, 'style:default-outline-level') }; });
      kids(sec, 'list-style').forEach(function (ls) { S.lists[oa(ls, 'style:name')] = ls; });
    });
  });
  S.meta = odfMeta(S, sx || cx, cx);
  var body = kid(kid(cx.documentElement, 'body'), 'text');
  if (!body) throw new Error('This OpenDocument file has no text content (is it a spreadsheet or presentation?).');
  // pictures: collect every href, load, then convert synchronously
  var hrefs = {}; Array.prototype.forEach.call(cx.getElementsByTagName('draw:image'), function (im) { var h = oa(im, 'xlink:href'); if (h && !/^(https?:|data:)/i.test(h)) hrefs[h.replace(/^\.\//, '')] = 1; });
  return Promise.all(Object.keys(hrefs).map(function (h) { return loadBin(h).then(function (u8) { if (u8) S.imgs[h] = { u8: u8, mime: EXT_MIME[h.split('.').pop().toLowerCase()] || 'image/png' }; }); })).then(function () {
    var html = odfBlocks(body, S, { list: null });
    if (S.notes.length) html += '<hr>' + S.notes.map(function (t, i) { return '<p><sup>' + (i + 1) + '</sup> ' + esc(t) + '</p>'; }).join('');
    return { html: mergeQuotes(html), meta: S.meta, warnings: Object.keys(S.warn) };
  });
}
function inLen(v) { var px = cssLen(v); return px ? px / 96 : null; }
function odfHf(el) {
  if (!el) return null;
  var txt = '', al = 'left';
  kids(el).forEach(function (p) {
    if (p.localName !== 'p') return;
    var t = '';
    (function walk(n) { for (var c = n.firstChild; c; c = c.nextSibling) { if (c.nodeType === 3) t += c.nodeValue; else if (c.nodeType === 1) { if (c.localName === 'page-number') t += '{page}'; else if (c.localName === 's') t += ' '.repeat(parseInt(oa(c, 'text:c'), 10) || 1); else if (c.localName === 'tab') t += ' '; else walk(c); } } })(p);
    if (t.trim() && !txt) { txt = t.trim(); var nm = oa(p, 'text:style-name'); p.__al = nm; }
  });
  return txt ? { text: txt, align: 'left', _p: kids(el, 'p')[0] } : null;
}
function odfMeta(S, sx, cx) {
  var m = { margins: {} }, root_ = sx.documentElement, auto = kid(root_, 'automatic-styles'), mst = kid(root_, 'master-styles');
  var mp = mst && kids(mst, 'master-page')[0], lname = mp && oa(mp, 'style:page-layout-name'), pl = null;
  kids(auto, 'page-layout').forEach(function (l) { if (!lname || oa(l, 'style:name') === lname) pl = pl || l; });
  var lp = pl && kid(pl, 'page-layout-properties');
  if (lp) {
    var w = inLen(oa(lp, 'fo:page-width')), h = inLen(oa(lp, 'fo:page-height'));
    if (w && h) { var a = Math.min(w, h), b = Math.max(w, h), best = null, bd = 9; Object.keys(PAGES).forEach(function (k) { var dd = Math.abs(PAGES[k][0] - a) + Math.abs(PAGES[k][1] - b); if (dd < bd) { bd = dd; best = k; } }); if (best && bd < 0.3) m.page = best; m.orient = w > h ? 'landscape' : 'portrait'; }
    [['top', 't'], ['right', 'r'], ['bottom', 'b'], ['left', 'l']].forEach(function (z) { var v = inLen(oa(lp, 'fo:margin-' + z[0])); if (v !== null) m.margins[z[1]] = v; });
  }
  [['header', mp && kid(mp, 'header')], ['footer', mp && kid(mp, 'footer')]].forEach(function (z) {
    var hf = odfHf(z[1]); if (!hf) return;
    var st = hf._p && S.styles['paragraph|' + oa(hf._p, 'text:style-name')], pr = st && kid(st.el, 'paragraph-properties'), ta = pr && oa(pr, 'fo:text-align');
    if (!ta && st && st.parent) { var ps = S.styles['paragraph|' + st.parent], pr2 = ps && kid(ps.el, 'paragraph-properties'); ta = pr2 && oa(pr2, 'fo:text-align'); }
    hf.align = ta === 'center' ? 'center' : (ta === 'end' || ta === 'right') ? 'right' : 'left'; delete hf._p; m[z[0]] = hf;
  });
  var dp = null, dt = null; [kid(root_, 'styles')].forEach(function (sec) { kids(sec, 'default-style').forEach(function (d) { if (oa(d, 'style:family') === 'paragraph') { dp = kid(d, 'paragraph-properties'); dt = kid(d, 'text-properties'); } }); });
  var std = S.styles['paragraph|Standard'], sp = std && kid(std.el, 'paragraph-properties'), stp = std && kid(std.el, 'text-properties');
  var tp = {}; if (dt) odfTextProps({ children: [dt], firstChild: dt, localName: 'x', nodeType: 1, getElementsByTagName: function () { return []; } }, S, tp);
  [dt, stp].forEach(function (t) { if (t) { var f = {}; var fake = {}; var fs = oa(t, 'fo:font-size'); if (fs && /pt$/.test(fs)) tp.size = parseFloat(fs); var fn = oa(t, 'style:font-name') || oa(t, 'fo:font-family'); if (fn) tp.font = (S.fonts[fn] || fn).replace(/["']/g, ''); } });
  if (tp.font) m.font = tp.font; if (tp.size) m.size = tp.size;
  m.lh = 1; m.pa = 0;
  [dp, sp].forEach(function (pr) { if (!pr) return; var lh = oa(pr, 'fo:line-height'); if (lh && /%$/.test(lh)) m.lh = parseFloat(lh) / 100; var mb = oa(pr, 'fo:margin-bottom'); if (mb) { var v = inLen(mb); if (v !== null) m.pa = Math.round(v * 72 * 10) / 10; } });
  S.defSize = m.size;
  return m;
}
function odfStyleChain(S, fam, name) { var out = [], seen = {}; while (name && S.styles[fam + '|' + name] && !seen[name]) { seen[name] = 1; var st = S.styles[fam + '|' + name]; out.push(st); name = st.parent; } return out; }
function odfTextProps(el, S, out) {
  var tp = kid(el, 'text-properties'); if (!tp) return out;
  var fw = oa(tp, 'fo:font-weight'); if (fw) out.b = fw === 'bold' || parseInt(fw, 10) >= 600;
  var fi = oa(tp, 'fo:font-style'); if (fi) out.i = fi === 'italic' || fi === 'oblique';
  var us = oa(tp, 'style:text-underline-style'); if (us) out.u = us !== 'none';
  var ls = oa(tp, 'style:text-line-through-style'); if (ls) out.s = ls !== 'none';
  var c = oa(tp, 'fo:color'); if (c) { var cc = parseColor(c); if (cc) out.color = cc; }
  var bg = oa(tp, 'fo:background-color'); if (bg) { var bb = parseColor(bg); if (bb) out.bg = bb; else if (bg === 'transparent') delete out.bg; }
  var fs = oa(tp, 'fo:font-size'); if (fs && /pt$/.test(fs)) { out.size = parseFloat(fs); if (S.defSize && out.size === S.defSize) delete out.size; }
  var fn = oa(tp, 'style:font-name') || oa(tp, 'fo:font-family'); if (fn) out.font = (S.fonts[fn] || fn).replace(/["']/g, '');
  var tpos = oa(tp, 'style:text-position'); if (tpos) { var pv = tpos.split(' ')[0]; if (pv === 'super' || /^[1-9]/.test(pv)) { out.sup = true; out.sub = false; } else if (pv === 'sub' || /^-/.test(pv)) { out.sub = true; out.sup = false; } else if (pv === '0%') { out.sup = false; out.sub = false; } }
  return out;
}
function odfParaInfo(S, name, defKind) {
  var info = { kind: defKind || 'p', align: null, fmt: {} }, chain = odfStyleChain(S, 'paragraph', name);
  for (var i = 0; i < chain.length; i++) {
    var nm = (chain[i].disp || '').toLowerCase().replace(/_20_/g, ' ');
    if (info.kind === 'p') {
      var m = /^heading\s*([1-6])$/.exec(nm); if (m) { info.kind = 'h' + m[1]; }
      else if (nm === 'title') info.kind = 'h1'; else if (nm === 'subtitle') info.kind = 'h2';
      else if (/^(quotations|quotation|block quotation|quote|intense quote)$/.test(nm)) info.kind = 'quote';
      else if (/^(preformatted text|source code|code)$/.test(nm)) info.kind = 'code';
    }
  }
  info.pp = {}; var M = S.meta || {};
  for (var k = chain.length - 1; k >= 0; k--) {
    var pp = kid(chain[k].el, 'paragraph-properties');
    if (pp) {
      var lh = oa(pp, 'fo:line-height'); if (lh && /%$/.test(lh)) info.pp.lh = Math.round(parseFloat(lh)) / 100;
      var qt = oa(pp, 'fo:margin-top'); if (qt) info.pp.mt = Math.round((inLen(qt) || 0) * 720) / 10; var qb = oa(pp, 'fo:margin-bottom'); if (qb) info.pp.mb = Math.round((inLen(qb) || 0) * 720) / 10;
      var ql = oa(pp, 'fo:margin-left'); if (ql) info.pp.ml = Math.round((inLen(ql) || 0) * 720) / 10; var qi = oa(pp, 'fo:text-indent'); if (qi) info.pp.ti = Math.round((inLen(qi) || 0) * 720) / 10;
      if (oa(pp, 'fo:break-before') === 'page') info.pp.pb = true; else if (oa(pp, 'fo:break-before') === 'auto') delete info.pp.pb; var ta = oa(pp, 'fo:text-align'); if (ta) info.align = { center: 'center', end: 'right', right: 'right', justify: 'justify', start: null, left: null }[ta] || null; }
    if (info.kind === 'p' && !/^h/.test(info.kind)) { var f = {}; odfTextProps(chain[k].el, S, f); delete f.size; delete f.font; Object.assign(info.fmt, f); }
  }
  if (info.pp.lh === M.lh) delete info.pp.lh; if (info.pp.mb === M.pa) delete info.pp.mb; if (!info.pp.mt) delete info.pp.mt; if (!info.pp.ml) delete info.pp.ml; if (!info.pp.ti) delete info.pp.ti;
  if (info.kind !== 'p') info.pp = info.pp.pb ? { pb: true } : {};
  return info;
}
function odfRuns(parent, S, fmt, runs, link) {
  for (var c = parent.firstChild; c; c = c.nextSibling) {
    if (c.nodeType === 3) { if (c.nodeValue) runs.push(Object.assign({ text: c.nodeValue.replace(/[\r\n]+/g, ' ') }, fmt, link ? { link: link } : {})); continue; }
    if (c.nodeType !== 1) continue;
    var n = c.localName;
    if (n === 's') runs.push(Object.assign({ text: ' '.repeat(parseInt(oa(c, 'text:c'), 10) || 1) }, fmt, link ? { link: link } : {}));
    else if (n === 'tab') runs.push(Object.assign({ text: '\t' }, fmt));
    else if (n === 'line-break') runs.push({ br: true });
    else if (n === 'span') { var f2 = Object.assign({}, fmt); odfStyleChain(S, 'text', oa(c, 'text:style-name')).reverse().forEach(function (st) { if (!/^(internet link|visited internet link)$/i.test(st.disp || '')) odfTextProps(st.el, S, f2); }); odfRuns(c, S, f2, runs, link); }
    else if (n === 'a') { var href = safeUrl(oa(c, 'xlink:href')) || null; var f3 = Object.assign({}, fmt); odfStyleChain(S, 'text', oa(c, 'text:style-name')).reverse().forEach(function (st) { if (st.disp !== 'Internet link') odfTextProps(st.el, S, f3); }); odfRuns(c, S, f3, runs, href || link); }
    else if (n === 'frame') {
      var im = kid(c, 'image'), href2 = im && oa(im, 'xlink:href');
      if (href2) { var key = href2.replace(/^\.\//, ''), data = S.imgs[key], w = cssLen(oa(c, 'svg:width')), h = cssLen(oa(c, 'svg:height'));
        if (data) { if (!w || !h) { var nat = imgSize(data.u8) || { w: 300, h: 200 }; w = nat.w; h = nat.h; } if (w > PAGE_W_PX) { h = h * PAGE_W_PX / w; w = PAGE_W_PX; } runs.push({ img: { src: dataUri(data.u8, data.mime), w: w, h: h, alt: '' }, link: link }); }
        else if (/^data:image\//i.test(href2)) runs.push({ img: { src: href2, w: w || 300, h: h || 200, alt: '' } });
        else S.warn['Some pictures could not be shown.'] = 1; }
      else S.warn['Text boxes and drawings are not shown.'] = 1;
    }
    else if (n === 'note') { var nb = kid(c, 'note-body'); S.notes.push(nb ? nb.textContent.trim() : ''); runs.push(Object.assign({ text: String(S.notes.length), sup: true }, fmt)); }
    else if (n === 'soft-page-break' || n === 'bookmark' || n === 'bookmark-start' || n === 'bookmark-end' || n === 'annotation' || n === 'annotation-end' || n === 'tracked-changes' || n === 'change-start' || n === 'change-end' || n === 'change') { if (n === 'annotation') S.warn['Comments are not shown.'] = 1; }
    else odfRuns(c, S, fmt, runs, link);                     // fields, ruby, hidden wrappers: keep their text
  }
}
function odfBlocks(parent, S, ctx) {
  var out = '', all = kids(parent);
  all.forEach(function (el, idx) { out += odfBlockEl(el, S, ctx, idx === all.length - 1 && all.length > 1); });
  return out;
}
function odfBlockEl(el, S, ctx, lastInCell) {
  var n = el.localName;
  if (n === 'p' || n === 'h') {
    var info = odfParaInfo(S, oa(el, 'text:style-name'), n === 'h' ? 'h' + Math.min(6, parseInt(oa(el, 'text:outline-level'), 10) || 1) : 'p');
    if (n === 'h' && !/^h/.test(info.kind)) info.kind = 'h1';
    var runs = []; odfRuns(el, S, info.fmt, runs);
    var pst = odfStyleChain(S, 'paragraph', oa(el, 'text:style-name'))[0], pp = pst && kid(pst.el, 'paragraph-properties');
    if (!runs.length && pp && oa(pp, 'fo:border-bottom') && oa(pp, 'fo:border-bottom') !== 'none') return '<hr>';
    if (ctx.cell && lastInCell && !runs.length && info.kind === 'p') return '';      // spacer paragraph after a nested table
    var ipp = (ctx.list || ctx.cell) ? {} : info.pp;
    return pbWrap(ipp, pHtml(info.kind, info.align, runs, ipp));
  }
  if (n === 'list') return odfList(el, S, ctx.list);
  if (n === 'table') return odfTable(el, S);
  if (n === 'section' || n === 'index-body' || n === 'table-of-content' || n === 'alphabetical-index' || n === 'index-title') return odfBlocks(el, S, ctx);
  return '';
}
function odfList(el, S, inherited) {
  var styleName = oa(el, 'text:style-name') || inherited, level = 1, p = el.parentNode;
  while (p && p.localName !== 'text' && p.localName !== 'table-cell') { if (p.localName === 'list') level++; p = p.parentNode; }
  var ls = S.lists[styleName], lvl = ls && kids(ls).filter(function (k) { return oa(k, 'text:level') === String(level); })[0];
  var ordered = lvl ? lvl.localName === 'list-level-style-number' : false;
  var start = 1; if (ordered && lvl) { var sv = parseInt(oa(lvl, 'text:start-value'), 10); if (sv) start = sv; }
  var items = kids(el).filter(function (k) { return k.localName === 'list-item' || k.localName === 'list-header'; });
  if (items.length && oa(items[0], 'text:start-value')) start = parseInt(oa(items[0], 'text:start-value'), 10) || start;
  var li = items.map(function (it) {
    var inner = '', subs = '';
    kids(it).forEach(function (k) {
      if (k.localName === 'list') subs += odfList(k, S, styleName);
      else inner += odfBlockEl(k, S, { list: styleName }, false);
    });
    var m = /^<p>([\s\S]*)<\/p>$/.exec(inner); if (m && inner.indexOf('</p><p') < 0) inner = m[1];   // tight single paragraph
    return '<li>' + inner + subs + '</li>';
  }).join('');
  var tag = ordered ? 'ol' : 'ul';
  return '<' + tag + (ordered && start > 1 ? ' start="' + start + '"' : '') + '>' + li + '</' + tag + '>';
}
function odfTable(tbl, S) {
  var rows = [];
  (function collect(el, head) {
    kids(el).forEach(function (c) {
      if (c.localName === 'table-header-rows') collect(c, true);
      else if (c.localName === 'table-row-group' || c.localName === 'table-rows') collect(c, head);
      else if (c.localName === 'table-row') {
        var cells = [], rrep = Math.min(parseInt(oa(c, 'table:number-rows-repeated'), 10) || 1, 50);
        kids(c).forEach(function (tc) {
          if (tc.localName !== 'table-cell') return;                    // covered cells are implied by colspan/rowspan
          var span = parseInt(oa(tc, 'table:number-columns-spanned'), 10) || 1, rs = parseInt(oa(tc, 'table:number-rows-spanned'), 10) || 1;
          var rep = Math.min(parseInt(oa(tc, 'table:number-columns-repeated'), 10) || 1, 50);
          var cell = { colspan: span, rowspan: rs, head: !!head, html: odfBlocks(tc, S, { list: null, cell: true }), bg: null };
          var cst = S.styles['table-cell|' + oa(tc, 'table:style-name')], cp = cst && kid(cst.el, 'table-cell-properties'), bg = cp && oa(cp, 'fo:background-color');
          if (bg) { var bc = parseColor(bg); if (bc && bc !== 'ffffff') cell.bg = bc; }
          for (var r2 = 0; r2 < rep; r2++) cells.push(cell);
        });
        var blank = cells.every(function (cc) { return !cc.html; });
        if (!(blank && rrep > 1)) for (var rr = 0; rr < rrep; rr++) rows.push({ cells: cells, head: !!head });
      }
    });
  })(tbl, false);
  return '<table><tbody>' + rows.map(function (r) {
    return '<tr>' + r.cells.map(function (c) {
      var tag = c.head ? 'th' : 'td';
      return '<' + tag + (c.colspan > 1 ? ' colspan="' + c.colspan + '"' : '') + (c.rowspan > 1 ? ' rowspan="' + c.rowspan + '"' : '') + (c.bg ? ' style="background-color:#' + c.bg + '"' : '') + '>' + (c.html || '<p><br></p>') + '</' + tag + '>';
    }).join('') + '</tr>';
  }).join('') + '</tbody></table>';
}

/* ------------------------------------------------------------------ opening any file */
function textToHtml(t) {
  return t.replace(/\r\n?/g, '\n').split('\n').map(function (l) { return l ? '<p>' + esc(l).replace(/\t/g, '&emsp;') + '</p>' : '<p><br></p>'; }).join('');
}
function detect(name, u8) {
  var ext = (String(name || '').split('.').pop() || '').toLowerCase();
  if (u8.length > 3 && u8[0] === 0x50 && u8[1] === 0x4B) return 'zip';          // docx / odt / ott / dotx ...
  if (u8.length > 7 && u8[0] === 0xD0 && u8[1] === 0xCF && u8[2] === 0x11) return 'doc-binary';
  if (u8.length > 4 && String.fromCharCode(u8[0], u8[1], u8[2], u8[3], u8[4]) === '{\\rtf') return 'rtf';
  if (u8.length > 4 && String.fromCharCode(u8[0], u8[1], u8[2], u8[3]) === '%PDF') return 'pdf';
  if (/^(html?|xhtml)$/.test(ext)) return 'html';
  if (/^(fodt|xml)$/.test(ext)) return 'fodt-or-xml';
  return 'text';
}
function openBuffer(name, buf) {
  var u8 = new Uint8Array(buf), kind = detect(name, u8), title = String(name || '').replace(/\.[^.]+$/, '') || 'Untitled document';
  function done(r) { r.title = title; return r; }
  if (kind === 'zip') {
    return root.JSZip.loadAsync(u8).then(function (zip) {
      var mt = zip.file('mimetype');
      return (mt ? mt.async('string') : Promise.resolve('')).then(function (m) {
        if (zip.file('word/document.xml')) return docxToHtml(u8).then(done);
        if (zip.file('content.xml') && (/opendocument\.text/.test(m) || !m)) return odtToHtml(u8).then(done);
        if (/opendocument\.(spreadsheet|presentation)/.test(m)) throw new Error('That is a spreadsheet or presentation, not a text document. Open it in Wizard Sheets or Wizard Slides.');
        if (zip.file('xl/workbook.xml') || zip.file('ppt/presentation.xml')) throw new Error('That is an Excel or PowerPoint file, not a text document.');
        throw new Error('This archive is not a Word or OpenDocument text file.');
      });
    });
  }
  if (kind === 'doc-binary') return Promise.reject(new Error('This is an old Word 97-2003 (.doc) file. Open it in LibreOffice and save it as .docx or .odt first.'));
  if (kind === 'rtf') return Promise.reject(new Error('Rich Text (.rtf) files are not supported yet. Save the file as .docx or .odt and open that.'));
  if (kind === 'pdf') return Promise.reject(new Error('PDF files cannot be edited as text documents.'));
  var text = new TextDecoder('utf-8').decode(u8).replace(/^\uFEFF/, '');
  if (kind === 'fodt-or-xml') {
    if (/<office:document[\s>]/.test(text.slice(0, 4000)) || /office:mimetype="application\/vnd\.oasis\.opendocument\.text"/.test(text.slice(0, 4000))) return fodtToHtml(text).then(done);
    return Promise.resolve(done({ html: '<pre>' + esc(text) + '</pre>', warnings: ['Opened as plain text.'] }));
  }
  if (kind === 'html') return Promise.resolve(done({ html: text, meta: null, warnings: [] }));
  return Promise.resolve(done({ html: textToHtml(text), warnings: [] }));
}

root.WizFormats = { normMeta: normMeta, pageDims: pageDims, htmlToDocx: htmlToDocx, htmlToOdt: htmlToOdt, docxToHtml: docxToHtml, odtToHtml: odtToHtml, openBuffer: openBuffer, htmlToIR: htmlToIR, textToHtml: textToHtml, DOCX_MIME: DOCX_MIME, ODT_MIME: ODT_MIME };
if (typeof module !== 'undefined' && module.exports) module.exports = root.WizFormats;
})(typeof window !== 'undefined' ? window : globalThis);
