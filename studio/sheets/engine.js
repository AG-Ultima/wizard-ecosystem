/* Wizard Sheets calculation engine: formulas, number formats, a small workbook model. No dependencies. */
(function (root) {
'use strict';
var MAXR = 100000, MAXC = 702;

/* ---------- addresses ---------- */
function colName(c) { var s = ''; c++; while (c > 0) { var m = (c - 1) % 26; s = String.fromCharCode(65 + m) + s; c = Math.floor((c - 1) / 26); } return s; }
function colIndex(s) { var n = 0; for (var i = 0; i < s.length; i++) n = n * 26 + (s.charCodeAt(i) - 64); return n - 1; }
function addr(r, c) { return colName(c) + (r + 1); }
function parseAddr(a) { var m = /^\$?([A-Za-z]{1,3})\$?(\d{1,7})$/.exec(a); return m ? { r: +m[2] - 1, c: colIndex(m[1].toUpperCase()) } : null; }
function key(r, c) { return r + '_' + c; }

/* ---------- errors ---------- */
function E(n) { return { err: n }; }
function isErr(v) { return v !== null && typeof v === 'object' && v.err !== undefined; }
var DIV0 = '#DIV/0!', VALUE = '#VALUE!', REF = '#REF!', NAME = '#NAME?', NUM = '#NUM!', NA = '#N/A', CIRC = '#CIRC!';

/* ---------- dates (Excel serials, 1900 system) ---------- */
function serialFromDate(y, m, d) { return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000); }
function dateFromSerial(n) { var t = new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 86400000); return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), wd: t.getUTCDay() }; }
function nowSerial() { var n = new Date(); return (Date.UTC(n.getFullYear(), n.getMonth(), n.getDate(), n.getHours(), n.getMinutes(), n.getSeconds()) - Date.UTC(1899, 11, 30)) / 86400000; }
var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/* ---------- number formats ---------- */
function pad(n, w) { n = String(n); while (n.length < w) n = '0' + n; return n; }
function addCommas(s) { return s.replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
function numFmt(x, sec) {   // sec: one format section, x >= 0 already
  var code = sec, pct = 0, i;
  var lit = []; code = code.replace(/"([^"]*)"|\\(.)|\[[^\]]*\]|_(.)|\*(.)/g, function (m, q, bs, us) { if (/^\[/.test(m) || /^\*/.test(m)) return ''; if (/^_/.test(m)) return ' '; lit.push(q !== undefined ? q : bs); return '\u0001' + (lit.length - 1) + '\u0002'; });
  if (/%/.test(code)) { pct = (code.match(/%/g) || []).length; x = x * Math.pow(100, pct); }
  var m = /([#0?,]*)(\.?)([#0?]*)/.exec(code.replace(/\u0001\d+\u0002/g, '\u0003').replace(/[^#0?,.\u0003]/g, function (ch) { return ch; }));
  // find the numeric pattern region
  var pm = /[#0?][#0?,]*(?:\.[#0?]*)?|\.[0#?]+/.exec(code.replace(/\u0001\d+\u0002/g, function (s) { return new Array(s.length + 1).join('\u0003'); }));
  var out;
  if (!pm) out = code;
  else {
    var pat = pm[0], dot = pat.indexOf('.'), ip = dot < 0 ? pat : pat.slice(0, dot), fp = dot < 0 ? '' : pat.slice(dot + 1), comma = ip.indexOf(',') >= 0;
    var sci = /E[+-]/i.test(code);
    var scale = (/,+$/.exec(ip) || [''])[0].length; if (scale) { x = x / Math.pow(1000, scale); }
    ip = ip.replace(/,/g, '');
    var digits = fp.length, rounded = Math.round(x * Math.pow(10, digits) + 1e-9 * (x ? 1 : 0)) / Math.pow(10, digits);
    if (!isFinite(rounded)) rounded = x;
    var s = rounded.toFixed(digits), parts = s.split('.'), ints = parts[0], fr = parts[1] || '';
    var minInt = (ip.match(/0/g) || []).length;
    if (ints === '0' && minInt === 0) ints = '';
    while (ints.length < minInt) ints = '0' + ints;
    if (comma) ints = addCommas(ints);
    var minFr = (fp.match(/0/g) || []).length; while (fr.length > minFr && /0$/.test(fr) && fp.charAt(fr.length - 1) !== '0') fr = fr.slice(0, -1);
    out = code.slice(0, pm.index) + ints + (digits && (fr.length || minFr) ? '.' + fr : (dot >= 0 && digits === 0 ? '.' : '')) + code.slice(pm.index + pm[0].length);
    if (digits === 0 && dot >= 0) out = out.replace(/\.(?=\D|$)/, '');
  }
  return out.replace(/\u0001(\d+)\u0002/g, function (_, n) { return lit[+n]; });
}
function dateFmt(n, code) {
  var d = dateFromSerial(n), frac = n - Math.floor(n), secs = Math.round(frac * 86400), hh = Math.floor(secs / 3600) % 24, mi = Math.floor(secs / 60) % 60, ss = secs % 60, ampm = /AM\/PM|A\/P/i.test(code);
  var h12 = hh % 12 || 12;
  return code.replace(/"([^"]*)"|\\(.)|\[[^\]]*\]|\u0004|\u0005|AM\/PM|A\/P|yyyy|yy|mmmm|mmm|mm|m|dddd|ddd|dd|d|hh|h|ss|s/gi, function (t, q, bs) {
    if (q !== undefined) return q; if (bs !== undefined) return bs; var l = t.toLowerCase();
    if (t === '\u0004') return pad(mi, 2); if (t === '\u0005') return String(mi);
    if (/^\[/.test(t)) return '';
    if (l === 'am/pm') return hh < 12 ? 'AM' : 'PM'; if (l === 'a/p') return hh < 12 ? 'A' : 'P';
    if (l === 'yyyy') return pad(d.y, 4); if (l === 'yy') return pad(d.y % 100, 2);
    if (l === 'mmmm') return MONTHS[d.m - 1]; if (l === 'mmm') return MONTHS[d.m - 1].slice(0, 3);
    if (l === 'mm' || l === 'm') { return l === 'mm' ? pad(d.m, 2) : String(d.m); }
    if (l === 'dddd') return DAYS[d.wd]; if (l === 'ddd') return DAYS[d.wd].slice(0, 3);
    if (l === 'dd') return pad(d.d, 2); if (l === 'd') return String(d.d);
    if (l === 'hh') return pad(ampm ? h12 : hh, 2); if (l === 'h') return String(ampm ? h12 : hh);
    if (l === 'ss') return pad(ss, 2); if (l === 's') return String(ss);
    return t;
  });
}
function fixMinutes(code) {   // mark "m" tokens that mean minutes (after h, or before s)
  function mk(m) { return m.length === 2 ? '\u0004' : '\u0005'; }
  return code.replace(/(h{1,2}[^a-zA-Z"]*)(m{1,2})(?![a-zA-Z])/gi, function (x, a, m) { return a + mk(m); }).replace(/(m{1,2})([^a-zA-Z"]*s)/gi, function (x, m, rest) { return mk(m) + rest; });
}
function isDateCode(code) { return /[ymd]|h:|:s|AM\/PM/i.test(code.replace(/"[^"]*"|\[[^\]]*\]|\\./g, '')) && !/^General$/i.test(code); }
function formatValue(v, code) {
  if (v === null || v === undefined) return '';
  if (isErr(v)) return v.err;
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  code = code || 'General';
  if (typeof v === 'string') { if (code.indexOf('@') >= 0) return code.replace(/@/g, v).replace(/"/g, ''); return v; }
  if (/^General$/i.test(code)) {
    if (v === 0) return '0'; var a = Math.abs(v);
    if (a >= 1e11 || a < 1e-9) return v.toExponential(5).replace(/\.?0+e/, 'e').replace('e+', 'E+').replace('e-', 'E-');
    var s = String(+v.toPrecision(11)); return s;
  }
  var secs = code.split(/;(?=(?:[^"]*"[^"]*")*[^"]*$)/), sec, neg = v < 0;
  if (secs.length >= 3 && v === 0) sec = secs[2]; else if (secs.length >= 2 && neg) sec = secs[1]; else sec = secs[0];
  var useAbs = secs.length >= 2 && neg;
  if (isDateCode(sec)) { return v < 0 ? '#####' : dateFmt(v, fixMinutes(sec)); }
  var body = numFmt(useAbs ? -v : Math.abs(v), sec);
  return (neg && !useAbs ? '-' : '') + body;
}

/* ---------- tokenizer ---------- */
var TOKRE = /\s*(?:("(?:[^"]|"")*")|('(?:[^']|'')+'!|[A-Za-z_][A-Za-z0-9_.]*!)?(\$?[A-Za-z]{1,3}\$?\d{1,7}(?::\$?[A-Za-z]{1,3}\$?\d{1,7})?|\$?[A-Za-z]{1,3}:\$?[A-Za-z]{1,3}|\$?\d{1,7}:\$?\d{1,7})(?![A-Za-z0-9_(])|(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?)|(#(?:DIV\/0!|VALUE!|REF!|NAME\?|NUM!|N\/A|NULL!))|([A-Za-z_][A-Za-z0-9_.]*)(?=\()|(TRUE|FALSE)(?![A-Za-z0-9_])|([A-Za-z_][A-Za-z0-9_.]*)|(<>|<=|>=|[-+*\/^&=<>%(),;:]))/y;
function tokenize(src) {
  var toks = [], pos = 0; TOKRE.lastIndex = 0;
  while (pos < src.length) {
    if (/^\s*$/.test(src.slice(pos))) break;
    TOKRE.lastIndex = pos; var m = TOKRE.exec(src);
    if (!m) throw new Error('bad token at ' + pos);
    var start = pos + (m[0].length - m[0].replace(/^\s+/, '').length); pos = TOKRE.lastIndex;
    if (m[1] !== undefined) toks.push({ t: 's', v: m[1].slice(1, -1).replace(/""/g, '"'), a: start, b: pos });
    else if (m[3] !== undefined) toks.push({ t: 'ref', sheet: m[2] ? m[2].slice(0, -1).replace(/^'|'$/g, '').replace(/''/g, "'") : null, ref: m[3], a: start, b: pos, sh: m[2] || '' });
    else if (m[4] !== undefined) toks.push({ t: 'n', v: parseFloat(m[4]), a: start, b: pos });
    else if (m[5] !== undefined) toks.push({ t: 'e', v: m[5], a: start, b: pos });
    else if (m[6] !== undefined) toks.push({ t: 'f', v: m[6].toUpperCase(), a: start, b: pos });
    else if (m[7] !== undefined) toks.push({ t: 'b', v: m[7] === 'TRUE', a: start, b: pos });
    else if (m[8] !== undefined) toks.push({ t: 'name', v: m[8], a: start, b: pos });
    else toks.push({ t: 'op', v: m[9], a: start, b: pos });
  }
  return toks;
}

/* ---------- parser (precedence climbing) ---------- */
function parse(src) {
  var toks = tokenize(src), i = 0;
  function peek() { return toks[i]; } function eat() { return toks[i++]; }
  function isOp(v) { var t = toks[i]; return t && t.t === 'op' && t.v === v; }
  var BIN = { '=': 1, '<>': 1, '<': 1, '>': 1, '<=': 1, '>=': 1, '&': 2, '+': 3, '-': 3, '*': 4, '/': 4, '^': 5 };
  function expr(min) {
    var left = unary();
    for (;;) {
      var t = peek(); if (!t || t.t !== 'op' || !BIN[t.v] || BIN[t.v] < min) break;
      eat(); var right = expr(t.v === '^' ? BIN[t.v] + 1 : BIN[t.v] + 1); left = { k: 'bin', op: t.v, l: left, r: right };
    }
    return left;
  }
  function unary() {
    if (isOp('-') || isOp('+')) { var o = eat().v; var x = unary(); return o === '-' ? { k: 'neg', x: x } : x; }
    return postfix();
  }
  function postfix() { var x = primary(); while (isOp('%')) { eat(); x = { k: 'pct', x: x }; } return x; }
  function primary() {
    var t = eat(); if (!t) throw new Error('unexpected end');
    if (t.t === 'n') return { k: 'n', v: t.v }; if (t.t === 's') return { k: 's', v: t.v }; if (t.t === 'b') return { k: 'b', v: t.v }; if (t.t === 'e') return { k: 'e', v: t.v };
    if (t.t === 'ref') return { k: 'ref', sheet: t.sheet, ref: t.ref };
    if (t.t === 'name') return { k: 'name', v: t.v };
    if (t.t === 'f') {
      if (!isOp('(')) throw new Error('( expected'); eat(); var args = [];
      if (!isOp(')')) { for (;;) { if (isOp(',') || isOp(';')) args.push({ k: 'blank' }); else args.push(expr(1)); if (isOp(',') || isOp(';')) { eat(); if (isOp(')')) { args.push({ k: 'blank' }); break; } continue; } break; } }
      if (!isOp(')')) throw new Error(') expected'); eat(); return { k: 'fn', name: t.v, args: args };
    }
    if (t.t === 'op' && t.v === '(') { var x = expr(1); if (!isOp(')')) throw new Error(') expected'); eat(); return x; }
    throw new Error('unexpected ' + t.v);
  }
  var ast = expr(1); if (i < toks.length) throw new Error('unexpected ' + toks[i].v); return ast;
}

/* ---------- reference rewriting (fill, paste, insert/delete rows) ---------- */
function rewriteRefs(src, fn) {
  var toks; try { toks = tokenize(src); } catch (e) { return src; }
  var out = '', last = 0;
  toks.forEach(function (t) { if (t.t !== 'ref') return; var r = fn(t); if (r !== undefined) { out += src.slice(last, t.a) + r; last = t.b; } });
  return out + src.slice(last);
}
function splitRef(ref) {   // -> list of parts
  return ref.split(':').map(function (p) { var m = /^(\$?)([A-Za-z]*)(\$?)(\d*)$/.exec(p); return { ca: !!m[1], col: m[2] ? colIndex(m[2].toUpperCase()) : null, ra: !!m[3], row: m[4] ? +m[4] - 1 : null }; });
}
function joinRef(parts) { return parts.map(function (p) { return (p.col === null ? '' : (p.ca ? '$' : '') + colName(p.col)) + (p.row === null ? '' : (p.ra ? '$' : '') + (p.row + 1)); }).join(':'); }
function shiftFormula(f, dr, dc) {
  return rewriteRefs(f, function (t) {
    var ps = splitRef(t.ref), bad = false;
    ps.forEach(function (p) { if (p.col !== null && !p.ca) p.col += dc; if (p.row !== null && !p.ra) p.row += dr; if ((p.col !== null && (p.col < 0 || p.col >= MAXC)) || (p.row !== null && (p.row < 0 || p.row >= MAXR))) bad = true; });
    return bad ? t.sh + '#REF!' : t.sh + joinRef(ps);
  });
}
// axis 'r'|'c', at = index, delta = +n insert / -n delete; sheetName = the sheet being changed, own = sheet that owns the formula
function adjustFormula(f, axis, at, delta, sheetName, own) {
  return rewriteRefs(f, function (t) {
    var target = t.sheet || own; if (String(target).toLowerCase() !== String(sheetName).toLowerCase()) return undefined;
    var ps = splitRef(t.ref), k = axis === 'r' ? 'row' : 'col';
    if (ps.length === 1) {
      var p = ps[0]; if (p[k] === null) return undefined;
      if (delta < 0 && p[k] >= at && p[k] < at - delta) return t.sh + '#REF!';
      if (p[k] >= at) p[k] += delta; return t.sh + joinRef(ps);
    }
    var a = ps[0], b = ps[1]; if (a[k] === null) return undefined;
    var lo = a[k], hi = b[k];
    if (delta > 0) { if (lo >= at) lo += delta; if (hi >= at) hi += delta; }
    else { var del0 = at, del1 = at - delta - 1; if (lo >= del0 && hi <= del1) return t.sh + '#REF!'; if (lo > del1) lo += delta; else if (lo >= del0) lo = del0; if (hi > del1) hi += delta; else if (hi >= del0) hi = del0 - 1; }
    a[k] = lo; b[k] = hi; return t.sh + joinRef(ps);
  });
}
function renameSheetInFormula(f, from, to) {
  return rewriteRefs(f, function (t) { if (t.sheet && t.sheet.toLowerCase() === from.toLowerCase()) return (/^[A-Za-z_][A-Za-z0-9_]*$/.test(to) ? to : "'" + to.replace(/'/g, "''") + "'") + '!' + t.ref; });
}

/* ---------- coercion ---------- */
function toNum(v) {
  if (isErr(v)) return v; if (v === null || v === undefined || v === '') return 0; if (typeof v === 'number') return v; if (typeof v === 'boolean') return v ? 1 : 0;
  var s = String(v).trim(); if (s === '') return 0; var n = Number(s.replace(/,/g, '')); if (!isNaN(n) && /^[-+]?[\d.,]+(?:e[-+]?\d+)?%?$/i.test(s.replace(/%$/, ''))) return /%$/.test(s) ? n / 100 : n; var pn = parseInput(s); if (pn && typeof pn.v === 'number') return pn.v; return E(VALUE);
}
function toStr(v) { if (isErr(v)) return v; if (v === null || v === undefined) return ''; if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE'; if (typeof v === 'number') return formatValue(v, 'General'); return String(v); }
function toBool(v) { if (isErr(v)) return v; if (typeof v === 'boolean') return v; if (typeof v === 'number') return v !== 0; if (v === null || v === '') return false; var s = String(v).toUpperCase(); if (s === 'TRUE') return true; if (s === 'FALSE') return false; return E(VALUE); }
function typeRank(v) { return typeof v === 'number' ? 1 : typeof v === 'string' ? 2 : typeof v === 'boolean' ? 3 : 0; }
function cmp(a, b) {
  if (a === null) a = typeof b === 'string' ? '' : typeof b === 'boolean' ? false : 0; if (b === null) b = typeof a === 'string' ? '' : typeof a === 'boolean' ? false : 0;
  var ra = typeRank(a), rb = typeRank(b); if (ra !== rb) return ra - rb;
  if (ra === 2) { a = a.toLowerCase(); b = b.toLowerCase(); } return a < b ? -1 : a > b ? 1 : 0;
}

/* ---------- typed input ("12%", "$5", dates) ---------- */
function parseInput(s) {
  var t = s.trim(); if (t === '') return { v: null };
  if (/^(true|false)$/i.test(t)) return { v: t.toLowerCase() === 'true' };
  var m;
  if ((m = /^([-+]?)\$\s?([\d,]*\.?\d+)$/.exec(t))) return { v: (m[1] === '-' ? -1 : 1) * parseFloat(m[2].replace(/,/g, '')), nf: '$#,##0.00' };
  if ((m = /^\(\$?([\d,]*\.?\d+)\)$/.exec(t))) return { v: -parseFloat(m[1].replace(/,/g, '')), nf: '#,##0.00' };
  if ((m = /^([-+]?[\d,]*\.?\d+(?:e[-+]?\d+)?)%$/i.exec(t)) && /\d/.test(m[1])) return { v: parseFloat(m[1].replace(/,/g, '')) / 100, nf: /\./.test(m[1]) ? '0.00%' : '0%' };
  if (/^[-+]?(\d{1,3}(,\d{3})+|\d+)(\.\d+)?(e[-+]?\d+)?$/i.test(t) || /^[-+]?\.\d+$/.test(t)) { var n = parseFloat(t.replace(/,/g, '')); return { v: n, nf: /,/.test(t) ? '#,##0' + (/\./.test(t) ? '.' + new Array(t.split('.')[1].length + 1).join('0') : '') : undefined }; }
  if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(t))) { var y = +m[3]; if (y < 100) y += y < 50 ? 2000 : 1900; if (+m[1] >= 1 && +m[1] <= 12 && +m[2] >= 1 && +m[2] <= 31) return { v: serialFromDate(y, +m[1], +m[2]), nf: 'm/d/yyyy' }; }
  if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t))) { if (+m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= 31) return { v: serialFromDate(+m[1], +m[2], +m[3]), nf: 'yyyy-mm-dd' }; }
  if ((m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?$/i.exec(t))) { var h = +m[1]; if (m[4]) { h = h % 12 + (/pm/i.test(m[4]) ? 12 : 0); } if (h < 24 && +m[2] < 60) return { v: (h * 3600 + m[2] * 60 + (+m[3] || 0)) / 86400, nf: m[4] ? 'h:mm AM/PM' : 'h:mm' }; }
  return { v: s };
}

/* ---------- workbook ---------- */
function Book(data) {
  this.sheets = []; this.styles = [{}]; this.cache = null; this.names = {}; this.asts = {};
  if (data && data.sheets) { var self = this; this.styles = (data.styles && data.styles.length ? data.styles : [{}]); data.sheets.forEach(function (s) { self.sheets.push(normSheet(s)); }); }
  if (!this.sheets.length) this.sheets.push(normSheet({ name: 'Sheet1' }));
}
function normSheet(s) { return { name: s.name || 'Sheet', cells: s.cells || {}, cols: s.cols || {}, rows: s.rows || {}, merges: s.merges || [], freeze: s.freeze || { r: 0, c: 0 }, hidden: !!s.hidden, grid: s.grid !== false, tab: s.tab || '', cf: s.cf || [], validation: s.validation || [], charts: s.charts || [] }; }
Book.prototype.toJSON = function () { return { v: 1, styles: this.styles, sheets: this.sheets }; };
Book.prototype.sheetIndex = function (name) { name = String(name).toLowerCase(); for (var i = 0; i < this.sheets.length; i++) if (this.sheets[i].name.toLowerCase() === name) return i; return -1; };
Book.prototype.cell = function (si, r, c) { return this.sheets[si].cells[key(r, c)] || null; };
Book.prototype.invalidate = function () { this.cache = null; };
Book.prototype.styleOf = function (cell) { return cell && cell.s ? this.styles[cell.s] || {} : {}; };
Book.prototype.styleId = function (st) {
  var clean = {}; Object.keys(st).sort().forEach(function (k) { var v = st[k]; if (v !== undefined && v !== null && v !== false && v !== '') clean[k] = v; });
  var j = JSON.stringify(clean); if (j === '{}') return 0;
  for (var i = 1; i < this.styles.length; i++) if (JSON.stringify(this.styles[i]) === j) return i;
  this.styles.push(clean); return this.styles.length - 1;
};
Book.prototype.setRaw = function (si, r, c, text) {   // user typed text
  var sh = this.sheets[si], k = key(r, c), old = sh.cells[k], s = old ? old.s : 0, cell = {};
  if (s) cell.s = s;
  if (typeof text === 'string' && text.charAt(0) === '=' && text.length > 1) { cell.f = text.slice(1); }
  else if (typeof text === 'string' && text.charAt(0) === "'") cell.v = text.slice(1);
  else {
    var p = typeof text === 'string' ? parseInput(text) : { v: text };
    if (p.v === null) { if (!s) { delete sh.cells[k]; this.invalidate(); return; } }
    else cell.v = p.v;
    if (p.nf && !(old && old.s && this.styles[old.s].nf)) { var st = Object.assign({}, this.styles[s] || {}, { nf: p.nf }); cell.s = this.styleId(st); }
  }
  sh.cells[k] = cell; this.invalidate();
};
Book.prototype.raw = function (si, r, c) { var x = this.cell(si, r, c); if (!x) return ''; if (x.f !== undefined) return '=' + x.f; if (x.v === null || x.v === undefined) return ''; if (typeof x.v === 'boolean') return x.v ? 'TRUE' : 'FALSE'; if (typeof x.v === 'string' && (/^[=']/.test(x.v) || (parseInput(x.v).v !== x.v && typeof parseInput(x.v).v !== 'string'))) return "'" + x.v; return String(x.v); };
Book.prototype.value = function (si, r, c) { return this.evalCell(si, r, c); };
Book.prototype.evalCell = function (si, r, c) {
  var x = this.sheets[si].cells[key(r, c)]; if (!x) return null; if (x.f === undefined) return x.v === undefined ? null : x.v;
  if (!this.cache) this.cache = {}; var ck = si + ':' + r + ':' + c, hit = this.cache[ck];
  if (hit !== undefined) { if (hit === 'busy') return E(CIRC); return hit.v; }
  this.cache[ck] = 'busy'; var v;
  try { var ast = this.asts[x.f] || (this.asts[x.f] = parse(x.f)); v = this.ev(ast, si, r, c); if (v && v.range) v = this.rangeTopLeft(v); }
  catch (e) { v = E(e && e.message === 'circ' ? CIRC : NAME === 0 ? NAME : '#NAME?'); if (/unexpected|expected|bad token/.test(e && e.message || '')) v = E('#ERROR!'); }
  if (v === undefined) v = null; this.cache[ck] = { v: v }; return v;
};
Book.prototype.display = function (si, r, c) {
  var x = this.cell(si, r, c); if (!x) return ''; var v = this.evalCell(si, r, c), st = this.styleOf(x);
  if (typeof v === 'number' && !st.nf && x.f !== undefined) { var inf = this.inferFmt(x); if (inf) return formatValue(v, inf); }
  return formatValue(v, st.nf);
};
Book.prototype.inferFmt = function () { return null; };
Book.prototype.rangeTopLeft = function (R) { return this.evalCell(R.si, R.r1, R.c1); };
Book.prototype.resolve = function (ref, sheetName, si) {
  var s2 = si; if (sheetName) { s2 = this.sheetIndex(sheetName); if (s2 < 0) return null; }
  var ps = splitRef(ref), a = ps[0], b = ps[1] || ps[0];
  var r1 = a.row === null ? 0 : a.row, r2 = b.row === null ? MAXR - 1 : b.row, c1 = a.col === null ? 0 : a.col, c2 = b.col === null ? MAXC - 1 : b.col;
  if (a.col !== null && a.row === null && b.row === null) { r1 = 0; r2 = MAXR - 1; }
  return { range: true, si: s2, r1: Math.min(r1, r2), r2: Math.max(r1, r2), c1: Math.min(c1, c2), c2: Math.max(c1, c2), single: ps.length === 1 };
};
Book.prototype.usedBounds = function (si) {
  var mr = -1, mc = -1; var cells = this.sheets[si].cells; for (var k in cells) { var p = k.split('_'); if (+p[0] > mr) mr = +p[0]; if (+p[1] > mc) mc = +p[1]; } return { r: mr, c: mc };
};
Book.prototype.rangeValues = function (R) {   // 2D array, clipped to used area
  var ub = this.usedBounds(R.si), r2 = Math.min(R.r2, ub.r), c2 = Math.min(R.c2, ub.c), out = [];
  for (var r = R.r1; r <= r2; r++) { var row = []; for (var c = R.c1; c <= c2; c++) row.push(this.evalCell(R.si, r, c)); out.push(row); }
  return out;
};
Book.prototype.ev = function (n, si, r, c) {
  var self = this;
  switch (n.k) {
    case 'n': case 's': case 'b': return n.v;
    case 'e': return E(n.v);
    case 'blank': return null;
    case 'ref': { var R = this.resolve(n.ref, n.sheet, si); if (!R) return E(REF); if (R.single) return this.evalCell(R.si, R.r1, R.c1); return R; }
    case 'name': { var nm = this.names[n.v.toLowerCase()]; if (nm) return this.ev(nm, si, r, c); return E(NAME); }
    case 'neg': { var x = this.scalar(this.ev(n.x, si, r, c)); if (isErr(x)) return x; var nx = toNum(x); return isErr(nx) ? nx : -nx; }
    case 'pct': { var y = toNum(this.scalar(this.ev(n.x, si, r, c))); return isErr(y) ? y : y / 100; }
    case 'bin': {
      var a = this.scalar(this.ev(n.l, si, r, c)); if (isErr(a)) return a; var b = this.scalar(this.ev(n.r, si, r, c)); if (isErr(b)) return b;
      var op = n.op;
      if (op === '&') return toStr(a) + toStr(b);
      if (op === '=') return cmp(a, b) === 0; if (op === '<>') return cmp(a, b) !== 0; if (op === '<') return cmp(a, b) < 0; if (op === '>') return cmp(a, b) > 0; if (op === '<=') return cmp(a, b) <= 0; if (op === '>=') return cmp(a, b) >= 0;
      var p = toNum(a), q = toNum(b); if (isErr(p)) return p; if (isErr(q)) return q;
      if (op === '+') return p + q; if (op === '-') return p - q; if (op === '*') return p * q;
      if (op === '/') return q === 0 ? E(DIV0) : p / q;
      if (op === '^') { var pw = Math.pow(p, q); return isNaN(pw) || !isFinite(pw) ? E(NUM) : pw; }
      return E(VALUE);
    }
    case 'fn': {
      var f = FN[n.name]; if (!f) return E(NAME);
      if (f.lazy) return f.lazy.call(this, n.args, si, r, c);
      var args = n.args.map(function (a) { return self.ev(a, si, r, c); });
      return f.call(this, args, { si: si, r: r, c: c });
    }
  }
  return E(VALUE);
};
Book.prototype.scalar = function (v) { if (v && v.range) { if (v.r1 === v.r2 && v.c1 === v.c2) return this.evalCell(v.si, v.r1, v.c1); return E(VALUE); } return v; };
Book.prototype.flat = function (args, opts) {    // flatten args to values; ranges: skip blanks, text kept
  var out = [], self = this; opts = opts || {};
  args.forEach(function (a) { if (a && a.range) { self.rangeValues(a).forEach(function (row) { row.forEach(function (v) { out.push({ v: v, fromRange: true }); }); }); } else out.push({ v: a, fromRange: false }); });
  return out;
};
Book.prototype.numbers = function (args) {   // for SUM-like: numbers from ranges, coerced direct args
  var out = [], self = this, err = null;
  args.forEach(function (a) {
    if (err) return;
    if (a && a.range) { self.rangeValues(a).forEach(function (row) { row.forEach(function (v) { if (isErr(v)) { err = err || v; } else if (typeof v === 'number') out.push(v); }); }); }
    else { if (isErr(a)) { err = a; return; } if (a === null) return; var n = toNum(a); if (isErr(n)) err = n; else out.push(n); }
  });
  return err ? err : out;
};

/* ---------- functions ---------- */
function num1(b, args, i, fn) { var x = toNum(b.scalar(args[i])); return isErr(x) ? x : fn(x); }
function critMatch(crit) {
  if (isErr(crit)) return function () { return false; };
  var op = '=', val = crit;
  if (typeof crit === 'string') { var m = /^(<=|>=|<>|<|>|=)(.*)$/.exec(crit); if (m) { op = m[1]; val = m[2]; } }
  var numv = typeof val === 'number' ? val : (typeof val === 'string' && val.trim() !== '' && !isNaN(Number(val)) ? Number(val) : null);
  var pdate = typeof val === 'string' ? parseInput(val) : null; if (numv === null && pdate && typeof pdate.v === 'number') numv = pdate.v;
  var re = null; if (typeof val === 'string' && numv === null && /[*?]/.test(val)) re = new RegExp('^' + val.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i');
  return function (v) {
    if (numv !== null) { var cv = typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' && !isNaN(Number(v)) ? Number(v) : null); if (cv === null) return op === '<>'; return op === '=' ? cv === numv : op === '<>' ? cv !== numv : op === '<' ? cv < numv : op === '>' ? cv > numv : op === '<=' ? cv <= numv : cv >= numv; }
    if (val === '' && op === '=') return v === null || v === ''; if (val === '' && op === '<>') return v !== null && v !== '';
    var s = v === null ? '' : toStr(v); if (typeof s !== 'string') return false;
    if (re) return op === '<>' ? !re.test(s) : re.test(s);
    var a = s.toLowerCase(), b2 = String(val).toLowerCase(); return op === '=' ? a === b2 : op === '<>' ? a !== b2 : op === '<' ? a < b2 : op === '>' ? a > b2 : op === '<=' ? a <= b2 : a >= b2;
  };
}
function aggregate(b, args, fn, emptyErr) { var n = b.numbers(args); if (isErr(n)) return n; if (!n.length && emptyErr) return E(emptyErr); return fn(n); }
function sumArr(a) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return s; }
function variance(n, sample) { if (n.length < (sample ? 2 : 1)) return E(DIV0); var m = sumArr(n) / n.length, s = 0; n.forEach(function (x) { s += (x - m) * (x - m); }); return s / (n.length - (sample ? 1 : 0)); }
function mat(b, a) { if (a && a.range) return b.rangeValues(a); return [[a]]; }
function matDims(b, a) { return a && a.range ? { rows: a.r2 - a.r1 + 1, cols: a.c2 - a.c1 + 1 } : { rows: 1, cols: 1 }; }
function lookupVal(b, a, r, c) { return b.evalCell(a.si, a.r1 + r, a.c1 + c); }
function eachPair(b, args, from, cb) {   // criteria pairs (range, criterion)...: returns array of matching row indexes
  var rng = args[from], R = rng, n = R.r2 - R.r1 + 1, cc = R.c2 - R.c1 + 1, ub = b.usedBounds(R.si);
  var ok = []; for (var i = 0; i < n * cc; i++) ok.push(true);
  for (var k = from; k + 1 < args.length; k += 2) {
    var A = args[k]; if (!(A && A.range)) return E(VALUE); var m = critMatch(b.scalar(args[k + 1]));
    for (var i2 = 0; i2 < n; i2++) for (var j = 0; j < cc; j++) { if (!ok[i2 * cc + j]) continue; if (!m(b.evalCell(A.si, A.r1 + i2, A.c1 + j))) ok[i2 * cc + j] = false; }
  }
  return { ok: ok, n: n, cc: cc };
}
var FN = {
  SUM: function (a) { return aggregate(this, a, sumArr); }, PRODUCT: function (a) { return aggregate(this, a, function (n) { return n.reduce(function (x, y) { return x * y; }, 1); }); },
  AVERAGE: function (a) { return aggregate(this, a, function (n) { return sumArr(n) / n.length; }, DIV0); }, MIN: function (a) { return aggregate(this, a, function (n) { return n.length ? Math.min.apply(null, n) : 0; }); }, MAX: function (a) { return aggregate(this, a, function (n) { return n.length ? Math.max.apply(null, n) : 0; }); },
  COUNT: function (a) { var n = 0, self = this; a.forEach(function (x) { if (x && x.range) self.rangeValues(x).forEach(function (r) { r.forEach(function (v) { if (typeof v === 'number') n++; }); }); else if (typeof x === 'number' || (typeof x === 'string' && !isErr(toNum(x)) && x.trim() !== '')) n++; }); return n; },
  COUNTA: function (a) { var n = 0; this.flat(a).forEach(function (x) { if (x.v !== null && x.v !== '') n++; else if (!x.fromRange && x.v === '') n++; }); return n; },
  COUNTBLANK: function (a) { var R = a[0]; if (!(R && R.range)) return 0; var n = 0, tot = (R.r2 - R.r1 + 1) * (R.c2 - R.c1 + 1); var self = this; self.rangeValues(R).forEach(function (r) { r.forEach(function (v) { if (v !== null && v !== '') n++; }); }); return tot - n; },
  MEDIAN: function (a) { return aggregate(this, a, function (n) { n = n.slice().sort(function (x, y) { return x - y; }); var m = n.length >> 1; return n.length % 2 ? n[m] : (n[m - 1] + n[m]) / 2; }, NUM); },
  MODE: function (a) { return aggregate(this, a, function (n) { var cnt = {}, best = null, bc = 1; n.forEach(function (x) { cnt[x] = (cnt[x] || 0) + 1; if (cnt[x] > bc) { bc = cnt[x]; best = x; } }); return best === null ? E(NA) : best; }); },
  STDEV: function (a) { return aggregate(this, a, function (n) { var v = variance(n, true); return isErr(v) ? v : Math.sqrt(v); }); }, STDEVP: function (a) { return aggregate(this, a, function (n) { var v = variance(n, false); return isErr(v) ? v : Math.sqrt(v); }); },
  VAR: function (a) { return aggregate(this, a, function (n) { return variance(n, true); }); }, VARP: function (a) { return aggregate(this, a, function (n) { return variance(n, false); }); },
  LARGE: function (a) { var n = this.numbers([a[0]]); if (isErr(n)) return n; var k = toNum(this.scalar(a[1])); n.sort(function (x, y) { return y - x; }); return k >= 1 && k <= n.length ? n[k - 1] : E(NUM); },
  SMALL: function (a) { var n = this.numbers([a[0]]); if (isErr(n)) return n; var k = toNum(this.scalar(a[1])); n.sort(function (x, y) { return x - y; }); return k >= 1 && k <= n.length ? n[k - 1] : E(NUM); },
  RANK: function (a) { var x = toNum(this.scalar(a[0])), n = this.numbers([a[1]]); if (isErr(n)) return n; var asc = a[2] !== undefined && toNum(this.scalar(a[2])) !== 0, k = 1; n.forEach(function (v) { if (asc ? v < x : v > x) k++; }); return n.indexOf(x) < 0 ? E(NA) : k; },
  SUMPRODUCT: function (a) { var self = this, ms = a.map(function (x) { return mat(self, x); }), tot = 0; var R = ms[0].length, C = ms[0][0].length; for (var i = 0; i < R; i++) for (var j = 0; j < C; j++) { var p = 1; for (var k = 0; k < ms.length; k++) { if (!ms[k][i] || ms[k][i][j] === undefined) return E(VALUE); var v = ms[k][i][j]; if (isErr(v)) return v; p *= typeof v === 'number' ? v : 0; } tot += p; } return tot; },
  ABS: function (a) { return num1(this, a, 0, Math.abs); }, SQRT: function (a) { return num1(this, a, 0, function (x) { return x < 0 ? E(NUM) : Math.sqrt(x); }); }, INT: function (a) { return num1(this, a, 0, Math.floor); },
  EXP: function (a) { return num1(this, a, 0, Math.exp); }, LN: function (a) { return num1(this, a, 0, function (x) { return x <= 0 ? E(NUM) : Math.log(x); }); }, LOG10: function (a) { return num1(this, a, 0, function (x) { return x <= 0 ? E(NUM) : Math.log10(x); }); },
  LOG: function (a) { var x = toNum(this.scalar(a[0])), b = a.length > 1 ? toNum(this.scalar(a[1])) : 10; if (isErr(x)) return x; if (isErr(b)) return b; return x <= 0 || b <= 0 || b === 1 ? E(NUM) : Math.log(x) / Math.log(b); },
  SIGN: function (a) { return num1(this, a, 0, Math.sign); }, PI: function () { return Math.PI; },
  SIN: function (a) { return num1(this, a, 0, Math.sin); }, COS: function (a) { return num1(this, a, 0, Math.cos); }, TAN: function (a) { return num1(this, a, 0, Math.tan); },
  POWER: function (a) { var x = toNum(this.scalar(a[0])), y = toNum(this.scalar(a[1])); if (isErr(x)) return x; if (isErr(y)) return y; var p = Math.pow(x, y); return isNaN(p) ? E(NUM) : p; },
  MOD: function (a) { var x = toNum(this.scalar(a[0])), y = toNum(this.scalar(a[1])); if (isErr(x)) return x; if (isErr(y)) return y; return y === 0 ? E(DIV0) : x - y * Math.floor(x / y); },
  ROUND: function (a) { return rnd(this, a, function (x, m) { return Math.sign(x) * Math.round(Math.abs(x) * m + 1e-9) / m; }); }, ROUNDUP: function (a) { return rnd(this, a, function (x, m) { return Math.sign(x) * Math.ceil(Math.abs(x) * m - 1e-9) / m; }); }, ROUNDDOWN: function (a) { return rnd(this, a, function (x, m) { return Math.sign(x) * Math.floor(Math.abs(x) * m + 1e-9) / m; }); },
  CEILING: function (a) { var x = toNum(this.scalar(a[0])), s = a.length > 1 ? toNum(this.scalar(a[1])) : 1; if (isErr(x)) return x; if (isErr(s)) return s; return s === 0 ? 0 : Math.ceil(x / s - 1e-9) * s; }, FLOOR: function (a) { var x = toNum(this.scalar(a[0])), s = a.length > 1 ? toNum(this.scalar(a[1])) : 1; if (isErr(x)) return x; if (isErr(s)) return s; return s === 0 ? E(DIV0) : Math.floor(x / s + 1e-9) * s; },
  RAND: function () { return Math.random(); }, RANDBETWEEN: function (a) { var lo = toNum(this.scalar(a[0])), hi = toNum(this.scalar(a[1])); if (isErr(lo)) return lo; if (isErr(hi)) return hi; return Math.floor(Math.random() * (hi - lo + 1)) + lo; },
  AND: function (a) { var r = true; var f = this.flat(a); for (var i = 0; i < f.length; i++) { if (f[i].v === null) continue; var x = toBool(f[i].v); if (isErr(x)) return x; if (!x) r = false; } return r; },
  OR: function (a) { var r = false; var f = this.flat(a); for (var i = 0; i < f.length; i++) { if (f[i].v === null) continue; var x = toBool(f[i].v); if (isErr(x)) return x; if (x) r = true; } return r; },
  NOT: function (a) { var x = toBool(this.scalar(a[0])); return isErr(x) ? x : !x; }, XOR: function (a) { var n = 0; var f = this.flat(a); for (var i = 0; i < f.length; i++) { var x = toBool(f[i].v); if (isErr(x)) return x; if (x) n++; } return n % 2 === 1; },
  TRUE: function () { return true; }, FALSE: function () { return false; },
  IF: { lazy: function (args, si, r, c) { var t = this.scalar(this.ev(args[0], si, r, c)); if (isErr(t)) return t; var b = toBool(t); if (isErr(b)) return b; if (b) return args.length > 1 ? this.ev(args[1], si, r, c) : true; return args.length > 2 ? this.ev(args[2], si, r, c) : false; } },
  IFERROR: { lazy: function (args, si, r, c) { var v = this.scalar(this.ev(args[0], si, r, c)); return isErr(v) ? this.ev(args[1], si, r, c) : v; } },
  IFNA: { lazy: function (args, si, r, c) { var v = this.scalar(this.ev(args[0], si, r, c)); return isErr(v) && v.err === NA ? this.ev(args[1], si, r, c) : v; } },
  IFS: { lazy: function (args, si, r, c) { for (var i = 0; i + 1 < args.length; i += 2) { var t = this.scalar(this.ev(args[i], si, r, c)); if (isErr(t)) return t; var b = toBool(t); if (isErr(b)) return b; if (b) return this.ev(args[i + 1], si, r, c); } return E(NA); } },
  SWITCH: { lazy: function (args, si, r, c) { var x = this.scalar(this.ev(args[0], si, r, c)); if (isErr(x)) return x; var i = 1; for (; i + 1 < args.length; i += 2) { if (cmp(x, this.scalar(this.ev(args[i], si, r, c))) === 0) return this.ev(args[i + 1], si, r, c); } return i < args.length ? this.ev(args[i], si, r, c) : E(NA); } },
  CHOOSE: { lazy: function (args, si, r, c) { var i = toNum(this.scalar(this.ev(args[0], si, r, c))); if (isErr(i)) return i; i = Math.floor(i); return i >= 1 && i < args.length ? this.ev(args[i], si, r, c) : E(VALUE); } },
  ISBLANK: function (a) { return this.scalar(a[0]) === null; }, ISNUMBER: function (a) { return typeof this.scalar(a[0]) === 'number'; }, ISTEXT: function (a) { return typeof this.scalar(a[0]) === 'string'; }, ISERROR: function (a) { return isErr(this.scalar(a[0])); }, ISNA: function (a) { var v = this.scalar(a[0]); return isErr(v) && v.err === NA; }, ISLOGICAL: function (a) { return typeof this.scalar(a[0]) === 'boolean'; },
  NA: function () { return E(NA); },
  LEN: function (a) { var s = toStr(this.scalar(a[0])); return isErr(s) ? s : s.length; }, UPPER: function (a) { return txt(this, a, function (s) { return s.toUpperCase(); }); }, LOWER: function (a) { return txt(this, a, function (s) { return s.toLowerCase(); }); },
  PROPER: function (a) { return txt(this, a, function (s) { return s.toLowerCase().replace(/(^|[^a-z0-9'])([a-z])/g, function (m, p, l) { return p + l.toUpperCase(); }); }); }, TRIM: function (a) { return txt(this, a, function (s) { return s.trim().replace(/ +/g, ' '); }); },
  CLEAN: function (a) { return txt(this, a, function (s) { return s.replace(/[\u0000-\u001f]/g, ''); }); },
  LEFT: function (a) { var s = toStr(this.scalar(a[0])), n = a.length > 1 ? toNum(this.scalar(a[1])) : 1; if (isErr(s)) return s; if (isErr(n)) return n; return n < 0 ? E(VALUE) : s.slice(0, n); },
  RIGHT: function (a) { var s = toStr(this.scalar(a[0])), n = a.length > 1 ? toNum(this.scalar(a[1])) : 1; if (isErr(s)) return s; if (isErr(n)) return n; return n < 0 ? E(VALUE) : n === 0 ? '' : s.slice(-n); },
  MID: function (a) { var s = toStr(this.scalar(a[0])), st = toNum(this.scalar(a[1])), n = toNum(this.scalar(a[2])); if (isErr(s)) return s; if (isErr(st)) return st; if (isErr(n)) return n; return st < 1 || n < 0 ? E(VALUE) : s.substr(st - 1, n); },
  CONCAT: function (a) { var o = ''; var f = this.flat(a); for (var i = 0; i < f.length; i++) { var s = toStr(f[i].v); if (isErr(s)) return s; o += s; } return o; },
  TEXTJOIN: function (a) { var d = toStr(this.scalar(a[0])), skip = toBool(this.scalar(a[1])), parts = []; var f = this.flat(a.slice(2)); for (var i = 0; i < f.length; i++) { var s = toStr(f[i].v); if (isErr(s)) return s; if (skip && s === '') continue; parts.push(s); } return parts.join(d); },
  SUBSTITUTE: function (a) { var s = toStr(this.scalar(a[0])), o = toStr(this.scalar(a[1])), n = toStr(this.scalar(a[2])); if (isErr(s)) return s; if (o === '') return s; if (a.length > 3) { var k = toNum(this.scalar(a[3])), idx = -1; for (var i = 0; i < k; i++) { idx = s.indexOf(o, idx + 1); if (idx < 0) return s; } return s.slice(0, idx) + n + s.slice(idx + o.length); } return s.split(o).join(n); },
  REPLACE: function (a) { var s = toStr(this.scalar(a[0])), st = toNum(this.scalar(a[1])), n = toNum(this.scalar(a[2])), t = toStr(this.scalar(a[3])); return s.slice(0, st - 1) + t + s.slice(st - 1 + n); },
  FIND: function (a) { var f = toStr(this.scalar(a[0])), s = toStr(this.scalar(a[1])), st = a.length > 2 ? toNum(this.scalar(a[2])) : 1; var i = s.indexOf(f, st - 1); return i < 0 ? E(VALUE) : i + 1; },
  SEARCH: function (a) { var f = toStr(this.scalar(a[0])).toLowerCase(), s = toStr(this.scalar(a[1])).toLowerCase(), st = a.length > 2 ? toNum(this.scalar(a[2])) : 1; var i = s.indexOf(f, st - 1); return i < 0 ? E(VALUE) : i + 1; },
  REPT: function (a) { var s = toStr(this.scalar(a[0])), n = toNum(this.scalar(a[1])); if (isErr(n)) return n; return n < 0 || n * s.length > 32000 ? E(VALUE) : new Array(Math.floor(n) + 1).join(s); },
  VALUE: function (a) { var v = this.scalar(a[0]); if (typeof v === 'number') return v; var n = toNum(v); return n; },
  TEXT: function (a) { var v = this.scalar(a[0]), f = toStr(this.scalar(a[1])); if (isErr(v)) return v; if (typeof v === 'string') { var n = toNum(v); if (!isErr(n)) v = n; } return formatValue(v, f); },
  EXACT: function (a) { return toStr(this.scalar(a[0])) === toStr(this.scalar(a[1])); },
  NUMBERVALUE: function (a) { return toNum(this.scalar(a[0])); },
  CHAR: function (a) { return num1(this, a, 0, function (x) { return String.fromCharCode(x); }); }, CODE: function (a) { var s = toStr(this.scalar(a[0])); return s ? s.charCodeAt(0) : E(VALUE); },
  TODAY: function () { return Math.floor(nowSerial()); }, NOW: function () { return nowSerial(); },
  DATE: function (a) { var y = toNum(this.scalar(a[0])), m = toNum(this.scalar(a[1])), d = toNum(this.scalar(a[2])); if (isErr(y)) return y; if (isErr(m)) return m; if (isErr(d)) return d; if (y < 100) y += 1900; return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000); },
  YEAR: function (a) { return dpart(this, a, 'y'); }, MONTH: function (a) { return dpart(this, a, 'm'); }, DAY: function (a) { return dpart(this, a, 'd'); },
  WEEKDAY: function (a) { var v = toNum(this.scalar(a[0])), t = a.length > 1 ? toNum(this.scalar(a[1])) : 1; if (isErr(v)) return v; var w = dateFromSerial(v).wd; return t === 2 ? (w + 6) % 7 + 1 : t === 3 ? (w + 6) % 7 : w + 1; },
  HOUR: function (a) { var v = toNum(this.scalar(a[0])); return isErr(v) ? v : Math.floor(Math.round((v - Math.floor(v)) * 86400) / 3600) % 24; }, MINUTE: function (a) { var v = toNum(this.scalar(a[0])); return isErr(v) ? v : Math.floor(Math.round((v - Math.floor(v)) * 86400) / 60) % 60; },
  EDATE: function (a) { var v = toNum(this.scalar(a[0])), m = toNum(this.scalar(a[1])); if (isErr(v)) return v; if (isErr(m)) return m; var d = dateFromSerial(v), t = new Date(Date.UTC(d.y, d.m - 1 + m, 1)), dim = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate(); return serialFromDate(t.getUTCFullYear(), t.getUTCMonth() + 1, Math.min(d.d, dim)); },
  EOMONTH: function (a) { var v = toNum(this.scalar(a[0])), m = toNum(this.scalar(a[1])); if (isErr(v)) return v; var d = dateFromSerial(v), t = new Date(Date.UTC(d.y, d.m + m, 0)); return serialFromDate(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()); },
  DATEDIF: function (a) { var s = toNum(this.scalar(a[0])), e = toNum(this.scalar(a[1])), u = toStr(this.scalar(a[2])).toUpperCase(); if (isErr(s)) return s; if (isErr(e)) return e; if (e < s) return E(NUM); var d1 = dateFromSerial(s), d2 = dateFromSerial(e); var months = (d2.y - d1.y) * 12 + d2.m - d1.m - (d2.d < d1.d ? 1 : 0); if (u === 'D') return e - s; if (u === 'M') return months; if (u === 'Y') return Math.floor(months / 12); if (u === 'YM') return months % 12; return E(NUM); },
  DAYS: function (a) { var e = toNum(this.scalar(a[0])), s = toNum(this.scalar(a[1])); return isErr(e) ? e : isErr(s) ? s : e - s; },
  ROW: function (a, ctx) { return a.length && a[0] && a[0].range ? a[0].r1 + 1 : ctx.r + 1; }, COLUMN: function (a, ctx) { return a.length && a[0] && a[0].range ? a[0].c1 + 1 : ctx.c + 1; },
  ROWS: function (a) { return a[0] && a[0].range ? a[0].r2 - a[0].r1 + 1 : 1; }, COLUMNS: function (a) { return a[0] && a[0].range ? a[0].c2 - a[0].c1 + 1 : 1; },
  SUMIF: function (a) { var R = a[0]; if (!(R && R.range)) return E(VALUE); var S = a[2] && a[2].range ? a[2] : R, m = critMatch(this.scalar(a[1])), t = 0; for (var r = 0; r <= R.r2 - R.r1; r++) for (var c = 0; c <= R.c2 - R.c1; c++) { if (R.r1 + r > this.usedBounds(R.si).r) break; if (m(this.evalCell(R.si, R.r1 + r, R.c1 + c))) { var v = this.evalCell(S.si, S.r1 + r, S.c1 + c); if (isErr(v)) return v; if (typeof v === 'number') t += v; } } return t; },
  COUNTIF: function (a) { var R = a[0]; if (!(R && R.range)) return E(VALUE); var m = critMatch(this.scalar(a[1])), n = 0, ub = this.usedBounds(R.si); for (var r = R.r1; r <= Math.min(R.r2, Math.max(ub.r, R.r1)); r++) for (var c = R.c1; c <= Math.min(R.c2, Math.max(ub.c, R.c1)); c++) if (m(this.evalCell(R.si, r, c))) n++; return n; },
  AVERAGEIF: function (a) { var R = a[0], S = a[2] && a[2].range ? a[2] : R, m = critMatch(this.scalar(a[1])), t = 0, n = 0; if (!(R && R.range)) return E(VALUE); var ub = this.usedBounds(R.si); for (var r = 0; r <= Math.min(R.r2, ub.r) - R.r1; r++) for (var c = 0; c <= Math.min(R.c2, ub.c) - R.c1; c++) if (m(this.evalCell(R.si, R.r1 + r, R.c1 + c))) { var v = this.evalCell(S.si, S.r1 + r, S.c1 + c); if (typeof v === 'number') { t += v; n++; } } return n ? t / n : E(DIV0); },
  SUMIFS: function (a) { return ifs(this, a, 'sum'); }, COUNTIFS: function (a) { return ifs(this, [a[0]].concat(a), 'count'); }, AVERAGEIFS: function (a) { return ifs(this, a, 'avg'); }, MAXIFS: function (a) { return ifs(this, a, 'max'); }, MINIFS: function (a) { return ifs(this, a, 'min'); },
  VLOOKUP: function (a) { return lookup(this, a, true); }, HLOOKUP: function (a) { return lookup(this, a, false); },
  XLOOKUP: function (a) { var x = this.scalar(a[0]), L = a[1], Rr = a[2]; if (isErr(x)) return x; if (!(L && L.range && Rr && Rr.range)) return E(VALUE); var vert = L.c1 === L.c2, n = vert ? L.r2 - L.r1 + 1 : L.c2 - L.c1 + 1; for (var i = 0; i < n; i++) { var v = vert ? this.evalCell(L.si, L.r1 + i, L.c1) : this.evalCell(L.si, L.r1, L.c1 + i); if (v !== null && cmp(v, x) === 0) return vert ? this.evalCell(Rr.si, Rr.r1 + i, Rr.c1) : this.evalCell(Rr.si, Rr.r1, Rr.c1 + i); } return a.length > 3 ? a[3] : E(NA); },
  MATCH: function (a) { var x = this.scalar(a[0]), L = a[1], t = a.length > 2 ? toNum(this.scalar(a[2])) : 1; if (isErr(x)) return x; if (!(L && L.range)) return E(VALUE); var vals = []; var vert = L.c1 === L.c2; var n = vert ? L.r2 - L.r1 + 1 : L.c2 - L.c1 + 1, ub = this.usedBounds(L.si); n = Math.min(n, vert ? ub.r - L.r1 + 1 : ub.c - L.c1 + 1); for (var i = 0; i < n; i++) vals.push(vert ? this.evalCell(L.si, L.r1 + i, L.c1) : this.evalCell(L.si, L.r1, L.c1 + i)); if (t === 0) { var m = typeof x === 'string' && /[*?]/.test(x) ? critMatch(x) : null; for (var j = 0; j < vals.length; j++) if (m ? m(vals[j]) : (vals[j] !== null && cmp(vals[j], x) === 0)) return j + 1; return E(NA); } var best = -1; for (var k = 0; k < vals.length; k++) { if (vals[k] === null) continue; var cc = cmp(vals[k], x); if (t > 0 ? cc <= 0 : cc >= 0) best = k; else break; } return best < 0 ? E(NA) : best + 1; },
  INDEX: function (a) { var R = a[0]; if (!(R && R.range)) return R; var r = a.length > 1 ? toNum(this.scalar(a[1])) : 0, c = a.length > 2 ? toNum(this.scalar(a[2])) : 0; if (isErr(r)) return r; if (isErr(c)) return c; var rows = R.r2 - R.r1 + 1, cols = R.c2 - R.c1 + 1; if (rows === 1 && a.length === 2) { c = r; r = 1; } else if (cols === 1 && a.length === 2) { c = 1; } if (r < 1) r = 1; if (c < 1) c = 1; if (r > rows || c > cols) return E(REF); return this.evalCell(R.si, R.r1 + r - 1, R.c1 + c - 1); },
  PMT: function (a) { var rt = toNum(this.scalar(a[0])), n = toNum(this.scalar(a[1])), pv = toNum(this.scalar(a[2])), fv = a.length > 3 ? toNum(this.scalar(a[3])) : 0; if (isErr(rt)) return rt; if (rt === 0) return -(pv + fv) / n; var p = Math.pow(1 + rt, n); return -(rt * (pv * p + fv)) / (p - 1); },
  FV: function (a) { var rt = toNum(this.scalar(a[0])), n = toNum(this.scalar(a[1])), pm = toNum(this.scalar(a[2])), pv = a.length > 3 ? toNum(this.scalar(a[3])) : 0; if (rt === 0) return -(pv + pm * n); var p = Math.pow(1 + rt, n); return -(pv * p + pm * (p - 1) / rt); },
  PV: function (a) { var rt = toNum(this.scalar(a[0])), n = toNum(this.scalar(a[1])), pm = toNum(this.scalar(a[2])); if (rt === 0) return -pm * n; return -pm * (1 - Math.pow(1 + rt, -n)) / rt; },
  NPV: function (a) { var rt = toNum(this.scalar(a[0])), n = this.numbers(a.slice(1)); if (isErr(n)) return n; var t = 0; n.forEach(function (x, i) { t += x / Math.pow(1 + rt, i + 1); }); return t; },
  TRANSPOSE: function (a) { return a[0]; }
};
function rnd(b, a, fn) { var x = toNum(b.scalar(a[0])), d = a.length > 1 ? toNum(b.scalar(a[1])) : 0; if (isErr(x)) return x; if (isErr(d)) return d; var m = Math.pow(10, d); return fn(x, m); }
function txt(b, a, fn) { var s = toStr(b.scalar(a[0])); return isErr(s) ? s : fn(s); }
function dpart(b, a, p) { var v = b.scalar(a[0]); if (typeof v === 'string') { var pi = parseInput(v); if (typeof pi.v === 'number') v = pi.v; } v = toNum(v); if (isErr(v)) return v; return dateFromSerial(v)[p]; }
function ifs(b, a, mode) {
  var S = a[0]; if (!(S && S.range)) return E(VALUE);
  var res = eachPair(b, a, mode === 'count' ? 1 : 1, null); if (isErr(res)) return res;
  var vals = [], cc = res.cc; for (var i = 0; i < res.n; i++) for (var j = 0; j < cc; j++) if (res.ok[i * cc + j]) { var v = mode === 'count' ? 1 : b.evalCell(S.si, S.r1 + i, S.c1 + j); if (isErr(v)) return v; if (mode === 'count' || typeof v === 'number') vals.push(v); }
  if (mode === 'count') return vals.length; if (mode === 'sum') return sumArr(vals); if (mode === 'avg') return vals.length ? sumArr(vals) / vals.length : E(DIV0); if (mode === 'max') return vals.length ? Math.max.apply(null, vals) : 0; return vals.length ? Math.min.apply(null, vals) : 0;
}
function lookup(b, a, vert) {
  var x = b.scalar(a[0]), T = a[1], idx = toNum(b.scalar(a[2])), approx = a.length > 3 ? toBool(b.scalar(a[3])) : true; if (isErr(x)) return x; if (isErr(idx)) return idx; if (!(T && T.range)) return E(VALUE);
  var n = vert ? T.r2 - T.r1 + 1 : T.c2 - T.c1 + 1, ub = b.usedBounds(T.si); n = Math.min(n, vert ? ub.r - T.r1 + 1 : ub.c - T.c1 + 1); var span = vert ? T.c2 - T.c1 + 1 : T.r2 - T.r1 + 1; if (idx < 1 || idx > span) return E(REF);
  var at = function (i, k) { return vert ? b.evalCell(T.si, T.r1 + i, T.c1 + k) : b.evalCell(T.si, T.r1 + k, T.c1 + i); }, hit = -1;
  if (approx) { for (var i = 0; i < n; i++) { var v = at(i, 0); if (v === null) continue; if (cmp(v, x) <= 0) hit = i; else break; } }
  else { var m = typeof x === 'string' && /[*?]/.test(x) ? critMatch(x) : null; for (var j = 0; j < n; j++) { var w = at(j, 0); if (m ? m(w) : (w !== null && cmp(w, x) === 0)) { hit = j; break; } } }
  return hit < 0 ? E(NA) : at(hit, idx - 1);
}

root.WizSheetEngine = { Book: Book, parse: parse, tokenize: tokenize, shiftFormula: shiftFormula, adjustFormula: adjustFormula, renameSheetInFormula: renameSheetInFormula, formatValue: formatValue, parseInput: parseInput, colName: colName, colIndex: colIndex, addr: addr, parseAddr: parseAddr, key: key, isErr: isErr, serialFromDate: serialFromDate, dateFromSerial: dateFromSerial, isDateCode: isDateCode, fixMinutes: fixMinutes, MAXR: MAXR, MAXC: MAXC, FUNCTIONS: Object.keys(FN) };
if (typeof module !== 'undefined' && module.exports) module.exports = root.WizSheetEngine;
})(typeof window !== 'undefined' ? window : globalThis);
