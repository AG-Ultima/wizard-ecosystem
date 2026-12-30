/* Wizard Sheets file formats: .xlsx, .ods, .csv. Own readers and writers (JSZip + DOM/regex-free XML helpers). */
(function (root) {
'use strict';
var EN = root.WizSheetEngine || (typeof require !== 'undefined' ? require('./engine.js') : null);
var JSZipRef = root.JSZip || (typeof require !== 'undefined' ? require('jszip') : null);
var DP = root.DOMParser || (typeof require !== 'undefined' ? new (require('jsdom').JSDOM)('').window.DOMParser : null);
var DEF_COL = 100, DEF_ROW = 24;

function xs(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ''); }
function xml(t) { var d = new DP().parseFromString(t, 'application/xml'); if (d.getElementsByTagName('parsererror').length) throw new Error('bad xml'); return d; }
function kids(el, name) { var o = []; if (!el) return o; for (var c = el.firstChild; c; c = c.nextSibling) if (c.nodeType === 1 && (!name || c.localName === name)) o.push(c); return o; }
function kid(el, name) { return kids(el, name)[0] || null; }
function at(el, n) { return el ? (el.getAttribute(n) === null ? '' : el.getAttribute(n)) : ''; }
function hasAt(el, n) { return el && el.getAttribute(n) !== null; }
function round(n, d) { var m = Math.pow(10, d); return Math.round(n * m) / m; }
function px2chars(px) { return round(Math.max(1, (px - 5) / 7), 2); }
function chars2px(ch) { return Math.round(ch * 7 + 5); }

/* ---------- colors ---------- */
var INDEXED = ['000000', 'FFFFFF', 'FF0000', '00FF00', '0000FF', 'FFFF00', 'FF00FF', '00FFFF', '000000', 'FFFFFF', 'FF0000', '00FF00', '0000FF', 'FFFF00', 'FF00FF', '00FFFF', '800000', '008000', '000080', '808000', '800080', '008080', 'C0C0C0', '808080', '9999FF', '993366', 'FFFFCC', 'CCFFFF', '660066', 'FF8080', '0066CC', 'CCCCFF', '000080', 'FF00FF', 'FFFF00', '00FFFF', '800080', '800000', '008080', '0000FF', '00CCFF', 'CCFFFF', 'CCFFCC', 'FFFF99', '99CCFF', 'FF99CC', 'CC99FF', 'FFCC99', '3366FF', '33CCCC', '99CC00', 'FFCC00', 'FF9900', 'FF6600', '666699', '969696', '003366', '339966', '003300', '333300', '993300', '993366', '333399', '333333'];
var THEME = ['FFFFFF', '000000', 'E7E6E6', '44546A', '4472C4', 'ED7D31', 'A5A5A5', 'FFC000', '5B9BD5', '70AD47'];
function tint(hex, t) { if (!t) return hex; var c = [0, 2, 4].map(function (i) { var v = parseInt(hex.substr(i, 2), 16); return Math.round(t < 0 ? v * (1 + t) : v + (255 - v) * t); }); return c.map(function (v) { return ('0' + Math.max(0, Math.min(255, v)).toString(16)).slice(-2); }).join('').toUpperCase(); }
function colorOf(el, theme) {
  if (!el) return null; var rgb = at(el, 'rgb'), th = at(el, 'theme'), ix = at(el, 'indexed'), ti = parseFloat(at(el, 'tint')) || 0;
  if (rgb) return '#' + rgb.slice(-6).toLowerCase(); if (th !== '') { var base = (theme && theme[+th]) || THEME[+th] || '000000'; return '#' + tint(base, ti).toLowerCase(); }
  if (ix !== '') { var v = INDEXED[+ix]; return v ? '#' + v.toLowerCase() : null; } return null;
}
function hexRgb(c) { return 'FF' + String(c || '#000000').replace('#', '').toUpperCase(); }

/* ---------- number format ids ---------- */
var BUILTIN_NF = { 0: 'General', 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%', 11: '0.00E+00', 14: 'm/d/yyyy', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy', 18: 'h:mm AM/PM', 19: 'h:mm:ss AM/PM', 20: 'h:mm', 21: 'h:mm:ss', 22: 'm/d/yyyy h:mm', 37: '#,##0 ;(#,##0)', 38: '#,##0 ;[Red](#,##0)', 39: '#,##0.00;(#,##0.00)', 40: '#,##0.00;[Red](#,##0.00)', 45: 'mm:ss', 46: '[h]:mm:ss', 47: 'mmss.0', 48: '##0.0E+0', 49: '@' };
var BUILTIN_ID = {}; Object.keys(BUILTIN_NF).forEach(function (k) { BUILTIN_ID[BUILTIN_NF[k]] = +k; });

/* ================= XLSX WRITE ================= */

/* ================= CHARTS (shared helpers) ================= */
function chartModel(book, si, ch) {
  var m = /^\$?([A-Za-z]{1,3})\$?(\d+)(?::\$?([A-Za-z]{1,3})\$?(\d+))?$/.exec(String(ch.range || '').trim()); if (!m) return null;
  var c1 = EN.colIndex(m[1].toUpperCase()), r1 = +m[2] - 1, c2 = m[3] ? EN.colIndex(m[3].toUpperCase()) : c1, r2 = m[4] ? +m[4] - 1 : r1;
  if (r2 < r1) { var t = r1; r1 = r2; r2 = t; } if (c2 < c1) { var t2 = c1; c1 = c2; c2 = t2; }
  var first = book.evalCell(si, r1, c1 + 1), hdr = typeof first === 'string' && r2 > r1, r0 = r1 + (hdr ? 1 : 0), series = [];
  for (var c = c1 + 1; c <= c2; c++) series.push({ c: c, name: hdr ? String(book.display(si, r1, c)) : 'Series ' + (c - c1) });
  return { c1: c1, r1: r1, r2: r2, c2: c2, r0: r0, hdr: hdr, series: series, name: book.sheets[si].name };
}
function qsheet(n) { return /^[A-Za-z_][A-Za-z0-9_]*$/.test(n) ? n : "'" + n.replace(/'/g, "''") + "'"; }
function absRef(sheet, c1, r1, c2, r2) { return qsheet(sheet) + '!$' + EN.colName(c1) + '$' + (r1 + 1) + (c1 === c2 && r1 === r2 ? '' : ':$' + EN.colName(c2) + '$' + (r2 + 1)); }
var CH_COLORS = ['C9A84C', '6C8EF5', 'E0735C', '5CB88A', 'B07CD6', '4CC2D1', 'D6A14E', '9AA4B8'];
function chartXml(book, si, ch) {
  var M = chartModel(book, si, ch); if (!M || !M.series.length) return null;
  var n = M.r2 - M.r0 + 1; if (n < 1) return null;
  var cat = '<c:cat><c:strRef><c:f>' + xs(absRef(M.name, M.c1, M.r0, M.c1, M.r2)) + '</c:f><c:strCache><c:ptCount val="' + n + '"/>';
  for (var r = M.r0; r <= M.r2; r++) cat += '<c:pt idx="' + (r - M.r0) + '"><c:v>' + xs(book.display(si, r, M.c1)) + '</c:v></c:pt>'; cat += '</c:strCache></c:strRef></c:cat>';
  var pie = ch.type === 'pie', series = pie ? M.series.slice(0, 1) : M.series;
  var sers = series.map(function (S, i) {
    var col = CH_COLORS[i % CH_COLORS.length], v = '<c:val><c:numRef><c:f>' + xs(absRef(M.name, S.c, M.r0, S.c, M.r2)) + '</c:f><c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="' + n + '"/>';
    for (var r = M.r0; r <= M.r2; r++) { var x = book.evalCell(si, r, S.c); v += '<c:pt idx="' + (r - M.r0) + '"><c:v>' + (typeof x === 'number' && isFinite(x) ? x : 0) + '</c:v></c:pt>'; } v += '</c:numCache></c:numRef></c:val>';
    var tx = M.hdr ? '<c:tx><c:strRef><c:f>' + xs(absRef(M.name, S.c, M.r1, S.c, M.r1)) + '</c:f><c:strCache><c:ptCount val="1"/><c:pt idx="0"><c:v>' + xs(S.name) + '</c:v></c:pt></c:strCache></c:strRef></c:tx>' : '<c:tx><c:v>' + xs(S.name) + '</c:v></c:tx>';
    if (pie) { var dpts = ''; for (var k = 0; k < n; k++) dpts += '<c:dPt><c:idx val="' + k + '"/><c:bubble3D val="0"/><c:spPr><a:solidFill><a:srgbClr val="' + CH_COLORS[k % CH_COLORS.length] + '"/></a:solidFill></c:spPr></c:dPt>'; return '<c:ser><c:idx val="' + i + '"/><c:order val="' + i + '"/>' + tx + dpts + cat + v + '</c:ser>'; }
    var sp = '<c:spPr>' + (ch.type === 'line' ? '<a:ln w="28575"><a:solidFill><a:srgbClr val="' + col + '"/></a:solidFill></a:ln>' : '<a:solidFill><a:srgbClr val="' + col + '"/></a:solidFill>') + '</c:spPr>';
    return '<c:ser><c:idx val="' + i + '"/><c:order val="' + i + '"/>' + tx + sp + (ch.type === 'line' ? '<c:marker><c:symbol val="circle"/><c:size val="5"/></c:marker>' : '<c:invertIfNegative val="0"/>') + cat + v + (ch.type === 'line' ? '<c:smooth val="0"/>' : '') + '</c:ser>';
  }).join('');
  var axes = '<c:axId val="111111"/><c:axId val="222222"/>', plot;
  if (pie) plot = '<c:pieChart><c:varyColors val="1"/>' + sers + '<c:firstSliceAng val="0"/></c:pieChart>';
  else if (ch.type === 'line') plot = '<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>' + sers + '<c:marker val="1"/>' + axes + '</c:lineChart>';
  else plot = '<c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:varyColors val="0"/>' + sers + '<c:gapWidth val="80"/>' + axes + '</c:barChart>';
  var ax = pie ? '' : '<c:catAx><c:axId val="111111"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/><c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="222222"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx><c:valAx><c:axId val="222222"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="l"/><c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="D9D9D9"/></a:solidFill></a:ln></c:spPr></c:majorGridlines><c:numFmt formatCode="General" sourceLinked="1"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="111111"/><c:crosses val="autoZero"/><c:crossBetween val="between"/></c:valAx>';
  var title = ch.title ? '<c:title><c:tx><c:rich><a:bodyPr/><a:p><a:r><a:rPr lang="en-US" sz="1300" b="1"/><a:t>' + xs(ch.title) + '</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/>' : '<c:autoTitleDeleted val="1"/>';
  var legend = (series.length > 1 || pie) ? '<c:legend><c:legendPos val="' + (pie ? 'r' : 'b') + '"/><c:overlay val="0"/></c:legend>' : '';
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><c:roundedCorners val="0"/><c:chart>' + title + '<c:plotArea><c:layout/>' + plot + ax + '</c:plotArea>' + legend + '<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart></c:chartSpace>';
}
function pxToAnchor(sh, x, y) {
  var c = 0, acc = 0; for (; c < 700; c++) { var w = sh.cols[c] === undefined ? DEF_COL : sh.cols[c]; if (acc + w > x) break; acc += w; }
  var r = 0, ra = 0; for (; r < 100000; r++) { var h = sh.rows[r] === undefined ? DEF_ROW : sh.rows[r]; if (ra + h > y) break; ra += h; }
  return { c: c, co: Math.round((x - acc) * 9525), r: r, ro: Math.round((y - ra) * 9525) };
}
function writeXlsx(book) {
  var Z = new JSZipRef(), sst = [], sstMap = {}, fonts = [], fills = [], borders = [], numfmts = [], xfs = [], fontMap = {}, fillMap = {}, borderMap = {}, nfMap = {}, xfMap = {};
  function sidx(s) { if (sstMap[s] === undefined) { sstMap[s] = sst.length; sst.push(s); } return sstMap[s]; }
  function addTo(list, map, xmlStr) { if (map[xmlStr] === undefined) { map[xmlStr] = list.length; list.push(xmlStr); } return map[xmlStr]; }
  function fontXml(st) { return '<font>' + (st.b ? '<b/>' : '') + (st.i ? '<i/>' : '') + (st.s ? '<strike/>' : '') + (st.u ? '<u/>' : '') + '<sz val="' + (st.size || 11) + '"/><color rgb="' + hexRgb(st.color || '#000000') + '"/><name val="' + xs(st.font || 'Arial') + '"/><family val="2"/></font>'; }
  addTo(fonts, fontMap, fontXml({})); fills.push('<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'); fillMap['<fill><patternFill patternType="none"/></fill>'] = 0; fillMap['<fill><patternFill patternType="gray125"/></fill>'] = 1;
  addTo(borders, borderMap, '<border><left/><right/><top/><bottom/><diagonal/></border>');
  xfs.push('<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'); xfMap['{}'] = 0;
  function xfFor(si) {
    var st = book.styles[si] || {}, j = JSON.stringify(st); if (xfMap[j] !== undefined) return xfMap[j];
    var f = addTo(fonts, fontMap, fontXml(st)), fl = 0, bd = 0, nf = 0;
    if (st.bg) fl = addTo(fills, fillMap, '<fill><patternFill patternType="solid"><fgColor rgb="' + hexRgb(st.bg) + '"/><bgColor indexed="64"/></patternFill></fill>');
    if (st.bd) { var bx = '<border>' + [['l', 'left'], ['r', 'right'], ['t', 'top'], ['b', 'bottom']].map(function (p) { var c = st.bd[p[0]]; return c ? '<' + p[1] + ' style="thin"><color rgb="' + hexRgb(c) + '"/></' + p[1] + '>' : '<' + p[1] + '/>'; }).join('') + '<diagonal/></border>'; bd = addTo(borders, borderMap, bx); }
    if (st.nf && !/^General$/i.test(st.nf)) { if (BUILTIN_ID[st.nf] !== undefined) nf = BUILTIN_ID[st.nf]; else { if (nfMap[st.nf] === undefined) { nfMap[st.nf] = 164 + numfmts.length; numfmts.push(st.nf); } nf = nfMap[st.nf]; } }
    var al = (st.al || st.va || st.wrap) ? '<alignment' + (st.al ? ' horizontal="' + st.al + '"' : '') + (st.va ? ' vertical="' + ({ top: 'top', middle: 'center', bottom: 'bottom' }[st.va]) + '"' : '') + (st.wrap ? ' wrapText="1"' : '') + '/>' : '';
    var xf = '<xf numFmtId="' + nf + '" fontId="' + f + '" fillId="' + fl + '" borderId="' + bd + '" xfId="0"' + (nf ? ' applyNumberFormat="1"' : '') + (f ? ' applyFont="1"' : '') + (fl ? ' applyFill="1"' : '') + (bd ? ' applyBorder="1"' : '') + (al ? ' applyAlignment="1">' + al + '</xf>' : '/>');
    xfs.push(xf); xfMap[j] = xfs.length - 1; return xfMap[j];
  }
  var sheetXmls = [], drawings = [];
  book.sheets.forEach(function (sh, si) {
    var rows = {}, maxR = -1, maxC = -1, cells = sh.cells;
    Object.keys(cells).forEach(function (k) { var p = k.split('_'), r = +p[0], c = +p[1]; (rows[r] = rows[r] || []).push(c); if (r > maxR) maxR = r; if (c > maxC) maxC = c; });
    Object.keys(sh.rows).forEach(function (r) { if (!rows[r]) rows[r] = []; if (+r > maxR) maxR = +r; });
    var out = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">';
    out += '<dimension ref="A1:' + EN.addr(Math.max(maxR, 0), Math.max(maxC, 0)) + '"/>';
    var fr = sh.freeze || { r: 0, c: 0 };
    out += '<sheetViews><sheetView workbookViewId="0"' + (si === (book.active || 0) ? ' tabSelected="1"' : '') + (sh.grid === false ? ' showGridLines="0"' : '') + '>' + (fr.r || fr.c ? '<pane' + (fr.c ? ' xSplit="' + fr.c + '"' : '') + (fr.r ? ' ySplit="' + fr.r + '"' : '') + ' topLeftCell="' + EN.addr(fr.r, fr.c) + '" activePane="' + (fr.r && fr.c ? 'bottomRight' : fr.r ? 'bottomLeft' : 'topRight') + '" state="frozen"/>' : '') + '</sheetView></sheetViews>';
    out += '<sheetFormatPr defaultRowHeight="' + DEF_ROW * 0.75 + '" customHeight="1" defaultColWidth="' + px2chars(DEF_COL) + '"/>';
    var colKeys = Object.keys(sh.cols).map(Number).sort(function (a, b) { return a - b; });
    if (colKeys.length) out += '<cols>' + colKeys.map(function (c) { return '<col min="' + (c + 1) + '" max="' + (c + 1) + '" width="' + px2chars(sh.cols[c]) + '" customWidth="1"/>'; }).join('') + '</cols>';
    out += '<sheetData>';
    Object.keys(rows).map(Number).sort(function (a, b) { return a - b; }).forEach(function (r) {
      var ht = sh.rows[r]; out += '<row r="' + (r + 1) + '"' + (ht ? ' ht="' + round(ht * 0.75, 2) + '" customHeight="1"' : '') + '>';
      rows[r].sort(function (a, b) { return a - b; }).forEach(function (c) {
        var cell = cells[EN.key(r, c)], s = cell.s ? xfFor(cell.s) : 0, ref = EN.addr(r, c), a = ' r="' + ref + '"' + (s ? ' s="' + s + '"' : '');
        var v = book.evalCell(si, r, c), isF = cell.f !== undefined;
        if (EN.isErr(v)) out += '<c' + a + ' t="e">' + (isF ? '<f>' + xs(cell.f) + '</f>' : '') + '<v>' + xs(v.err) + '</v></c>';
        else if (typeof v === 'number') out += '<c' + a + '>' + (isF ? '<f>' + xs(cell.f) + '</f>' : '') + '<v>' + (isFinite(v) ? v : 0) + '</v></c>';
        else if (typeof v === 'boolean') out += '<c' + a + ' t="b">' + (isF ? '<f>' + xs(cell.f) + '</f>' : '') + '<v>' + (v ? 1 : 0) + '</v></c>';
        else if (typeof v === 'string') out += isF ? '<c' + a + ' t="str"><f>' + xs(cell.f) + '</f><v>' + xs(v) + '</v></c>' : '<c' + a + ' t="s"><v>' + sidx(v) + '</v></c>';
        else out += '<c' + a + '>' + (isF ? '<f>' + xs(cell.f) + '</f>' : '') + '</c>';
      });
      out += '</row>';
    });
    out += '</sheetData>';
    if (sh.merges && sh.merges.length) out += '<mergeCells count="' + sh.merges.length + '">' + sh.merges.map(function (m) { return '<mergeCell ref="' + m + '"/>'; }).join('') + '</mergeCells>';
    out += '<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>';
    var chs = (sh.charts || []).map(function (ch) { return { ch: ch, xml: chartXml(book, si, ch) }; }).filter(function (o) { return o.xml; });
    if (chs.length) { out += '<drawing r:id="rId1"/>'; drawings.push({ si: si, items: chs }); }
    out += '</worksheet>';
    sheetXmls.push(out);
  });
  var sty = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">';
  if (numfmts.length) sty += '<numFmts count="' + numfmts.length + '">' + numfmts.map(function (c, i) { return '<numFmt numFmtId="' + (164 + i) + '" formatCode="' + xs(c) + '"/>'; }).join('') + '</numFmts>';
  sty += '<fonts count="' + fonts.length + '">' + fonts.join('') + '</fonts><fills count="' + fills.length + '">' + fills.join('') + '</fills><borders count="' + borders.length + '">' + borders.join('') + '</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="' + xfs.length + '">' + xfs.join('') + '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  var ct = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' + book.sheets.map(function (s, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join('') + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>';
  var chartN = 0, extraCt = '';
  drawings.forEach(function (D, di) {
    var dn = di + 1, sh = book.sheets[D.si], dx = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart">', drels = '';
    D.items.forEach(function (it, ii) {
      chartN++; var A = pxToAnchor(sh, it.ch.x || 0, it.ch.y || 0); Z.file('xl/charts/chart' + chartN + '.xml', it.xml);
      extraCt += '<Override PartName="/xl/charts/chart' + chartN + '.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>';
      drels += '<Relationship Id="rId' + (ii + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart' + chartN + '.xml"/>';
      dx += '<xdr:oneCellAnchor><xdr:from><xdr:col>' + A.c + '</xdr:col><xdr:colOff>' + A.co + '</xdr:colOff><xdr:row>' + A.r + '</xdr:row><xdr:rowOff>' + A.ro + '</xdr:rowOff></xdr:from><xdr:ext cx="' + Math.round((it.ch.w || 420) * 9525) + '" cy="' + Math.round((it.ch.h || 280) * 9525) + '"/><xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="' + (ii + 2) + '" name="Chart ' + (ii + 1) + '"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart r:id="rId' + (ii + 1) + '"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:oneCellAnchor>';
    });
    Z.file('xl/drawings/drawing' + dn + '.xml', dx + '</xdr:wsDr>');
    Z.file('xl/drawings/_rels/drawing' + dn + '.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + drels + '</Relationships>');
    Z.file('xl/worksheets/_rels/sheet' + (D.si + 1) + '.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing' + dn + '.xml"/></Relationships>');
    extraCt += '<Override PartName="/xl/drawings/drawing' + dn + '.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>';
  });
  ct = ct.replace('</Types>', extraCt + '</Types>');
  Z.file('[Content_Types].xml', ct);
  Z.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
  Z.file('xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView activeTab="' + (book.active || 0) + '"/></bookViews><sheets>' + book.sheets.map(function (s, i) { return '<sheet name="' + xs(s.name) + '" sheetId="' + (i + 1) + '"' + (s.hidden ? ' state="hidden"' : '') + ' r:id="rId' + (i + 1) + '"/>'; }).join('') + '</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>');
  var n = book.sheets.length;
  Z.file('xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + book.sheets.map(function (s, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join('') + '<Relationship Id="rId' + (n + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId' + (n + 2) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>');
  Z.file('xl/styles.xml', sty);
  Z.file('xl/sharedStrings.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="' + sst.length + '" uniqueCount="' + sst.length + '">' + sst.map(function (s) { return '<si><t xml:space="preserve">' + xs(s) + '</t></si>'; }).join('') + '</sst>');
  sheetXmls.forEach(function (x, i) { Z.file('xl/worksheets/sheet' + (i + 1) + '.xml', x); });
  return Z.generateAsync({ type: 'uint8array', compression: 'DEFLATE', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

/* ================= XLSX READ ================= */

function deepEls(el, name) { return Array.prototype.slice.call(el.getElementsByTagNameNS('*', name)); }
function loadCharts(get, sheetPath) {
  var dir = sheetPath.replace(/[^\/]*$/, ''), file = sheetPath.replace(/^.*\//, '');
  return get(dir + '_rels/' + file + '.rels').then(function (rx) {
    if (!rx) return [];
    var dTarget = null; kids(xml(rx).documentElement, 'Relationship').forEach(function (r) { if (/\/drawing$/.test(at(r, 'Type'))) dTarget = at(r, 'Target'); });
    if (!dTarget) return [];
    var dPath = resolvePath(dir, dTarget), dDir = dPath.replace(/[^\/]*$/, ''), dFile = dPath.replace(/^.*\//, '');
    return Promise.all([get(dPath), get(dDir + '_rels/' + dFile + '.rels')]).then(function (p) {
      if (!p[0]) return []; var rmap = {}; if (p[1]) kids(xml(p[1]).documentElement, 'Relationship').forEach(function (r) { rmap[at(r, 'Id')] = at(r, 'Target'); });
      var anchors = kids(xml(p[0]).documentElement).filter(function (a) { return /Anchor$/.test(a.localName); });
      var jobs = anchors.map(function (a) {
        var ch = deepEls(a, 'chart').filter(function (e) { return e.namespaceURI && /drawingml\/2006\/chart/.test(e.namespaceURI); })[0]; if (!ch) return Promise.resolve({ pic: deepEls(a, 'pic').length > 0 });
        var rid = ch.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') || ch.getAttribute('r:id'), tg = rmap[rid]; if (!tg) return Promise.resolve(null);
        var from = kid(a, 'from'), to = kid(a, 'to'), ext = kid(a, 'ext'), num = function (e, n) { var x = e && kid(e, n); return x ? (+x.textContent || 0) : 0; };
        var anc = { c: num(from, 'col'), r: num(from, 'row'), co: num(from, 'colOff'), ro: num(from, 'rowOff'), tc: to ? num(to, 'col') : null, tr: to ? num(to, 'row') : null, tco: num(to, 'colOff'), tro: num(to, 'rowOff'), w: ext ? (+at(ext, 'cx') || 0) : 0, h: ext ? (+at(ext, 'cy') || 0) : 0 };
        return get(resolvePath(dDir, tg)).then(function (cx) { return cx ? { anc: anc, chart: parseChartXml(cx) } : null; });
      });
      return Promise.all(jobs);
    });
  }).catch(function () { return []; });
}
function resolvePath(dir, target) { if (/^\//.test(target)) return target.slice(1); var parts = (dir + target).split('/'), out = []; parts.forEach(function (x) { if (x === '..') out.pop(); else if (x && x !== '.') out.push(x); }); return out.join('/'); }
function parseChartXml(txt) {
  var d = xml(txt).documentElement, type = null, kinds = { barChart: 'bar', bar3DChart: 'bar', lineChart: 'line', line3DChart: 'line', areaChart: 'line', pieChart: 'pie', pie3DChart: 'pie', doughnutChart: 'pie', scatterChart: 'line' }, found = null;
  Object.keys(kinds).forEach(function (k) { if (!found) { var e = deepEls(d, k)[0]; if (e) { found = e; type = kinds[k]; } } });
  if (!found) return null;
  var sers = kids(found, 'ser').map(function (se) { var f = function (p) { var e = kid(se, p), fe = e && deepEls(e, 'f')[0]; return fe ? fe.textContent : null; }; return { cat: f('cat') || f('xVal'), val: f('val') || f('yVal'), tx: f('tx') }; });
  var title = ''; var te = kid(kid(d, 'chart'), 'title'); if (te) title = deepEls(te, 't').map(function (x) { return x.textContent; }).join('');
  return { type: type, sers: sers, title: title };
}
function parseRef(f) { if (!f) return null; var m = /^(?:'((?:[^']|'')+)'|([^!']+))!\$?([A-Z]{1,3})\$?(\d+)(?::\$?([A-Z]{1,3})\$?(\d+))?$/.exec(f.trim()); if (!m) return null; return { sheet: (m[1] ? m[1].replace(/''/g, "'") : m[2]), c1: EN.colIndex(m[3]), r1: +m[4] - 1, c2: EN.colIndex(m[5] || m[3]), r2: +(m[6] || m[4]) - 1 }; }
function chartFromParsed(ch, anc, sh) {
  if (!ch || !ch.sers.length) return null; var refs = ch.sers.map(function (s) { var pr = function (x) { return x && typeof x === 'object' ? x : parseRef(x); }; return { cat: pr(s.cat), val: pr(s.val), tx: pr(s.tx) }; });
  if (refs.some(function (r) { return !r.val || r.val.c1 !== r.val.c2; })) return null; var name = refs[0].val.sheet; if (name && name.toLowerCase() !== sh.name.toLowerCase()) return null;
  var cat = refs[0].cat, minC = Infinity, maxC = -1, r0 = refs[0].val.r1, r2 = refs[0].val.r2, hdr = false;
  refs.forEach(function (r) { minC = Math.min(minC, r.val.c1); maxC = Math.max(maxC, r.val.c1); if (r.tx && r.tx.r1 === r0 - 1) hdr = true; });
  var c1 = minC; if (cat && cat.c1 === cat.c2 && cat.c1 === minC - 1) c1 = cat.c1; else if (cat && cat.c1 !== minC - 1) return null; else if (!cat) return null;
  var colPx = function (c) { return sh.cols[c] === undefined ? DEF_COL : sh.cols[c]; }, rowPx = function (r) { return sh.rows[r] === undefined ? DEF_ROW : sh.rows[r]; };
  if (anc.px) return { id: 'ch' + Math.random().toString(36).slice(2, 8), type: ch.type, range: EN.addr(hdr ? r0 - 1 : r0, c1) + ':' + EN.addr(r2, maxC), title: ch.title || '', x: Math.round(anc.px.x), y: Math.round(anc.px.y), w: Math.max(200, Math.round(anc.px.w)), h: Math.max(140, Math.round(anc.px.h)) };
  var x = 0, y = 0, i; for (i = 0; i < anc.c; i++) x += colPx(i); x += anc.co / 9525; for (i = 0; i < anc.r; i++) y += rowPx(i); y += anc.ro / 9525;
  var w = anc.w / 9525, h = anc.h / 9525; if (anc.tc !== null) { var x2 = 0, y2 = 0; for (i = 0; i < anc.tc; i++) x2 += colPx(i); x2 += anc.tco / 9525; for (i = 0; i < anc.tr; i++) y2 += rowPx(i); y2 += anc.tro / 9525; w = x2 - x; h = y2 - y; }
  return { id: 'ch' + Math.random().toString(36).slice(2, 8), type: ch.type, range: EN.addr(hdr ? r0 - 1 : r0, c1) + ':' + EN.addr(r2, maxC), title: ch.title || '', x: Math.round(x), y: Math.round(y), w: Math.max(200, Math.round(w) || 420), h: Math.max(140, Math.round(h) || 280) };
}
function readXlsx(zip) {
  function get(n) { var f = zip.file(n); return f ? f.async('string') : Promise.resolve(null); }
  return Promise.all([get('xl/workbook.xml'), get('xl/_rels/workbook.xml.rels'), get('xl/sharedStrings.xml'), get('xl/styles.xml'), get('xl/theme/theme1.xml')]).then(function (p) {
    if (!p[0]) throw new Error('This does not look like a spreadsheet file.');
    var wb = xml(p[0]), rels = {}; if (p[1]) kids(xml(p[1]).documentElement, 'Relationship').forEach(function (r) { rels[at(r, 'Id')] = at(r, 'Target'); });
    var sst = []; if (p[2]) kids(xml(p[2]).documentElement, 'si').forEach(function (si) { var t = ''; (function walk(n) { kids(n).forEach(function (c) { if (c.localName === 't') t += c.textContent; else if (c.localName !== 'rPh' && c.localName !== 'phoneticPr') walk(c); }); })(si); sst.push(t); });
    var theme = null; if (p[4]) { try { var th = xml(p[4]), cs = th.getElementsByTagName('a:clrScheme')[0] || th.getElementsByTagNameNS('*', 'clrScheme')[0]; if (cs) { var names = ['lt1', 'dk1', 'lt2', 'dk2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6']; theme = names.map(function (nm, i) { var e = kids(cs).filter(function (x) { return x.localName === nm; })[0], c = e && kids(e)[0]; return c ? (at(c, 'val') !== 'windowText' && at(c, 'val') !== 'window' ? at(c, 'val') : at(c, 'lastClr')) || THEME[i] : THEME[i]; }); } } catch (e) { theme = null; } }
    var book = new EN.Book({ sheets: [{ name: 'x' }] }); book.sheets = []; book.styles = [{}]; var warn = {};
    // styles
    var xfsList = [], defFont = { name: 'Arial', sz: 11 };
    if (p[3]) {
      var sd = xml(p[3]).documentElement, nfs = {}; kids(kid(sd, 'numFmts'), 'numFmt').forEach(function (n) { nfs[at(n, 'numFmtId')] = at(n, 'formatCode'); });
      var fonts = kids(kid(sd, 'fonts'), 'font').map(function (f) { var u = kid(f, 'u'); return { b: !!kid(f, 'b') && at(kid(f, 'b'), 'val') !== '0', i: !!kid(f, 'i') && at(kid(f, 'i'), 'val') !== '0', s: !!kid(f, 'strike'), u: !!u && at(u, 'val') !== 'none', color: colorOf(kid(f, 'color'), theme), name: at(kid(f, 'name'), 'val'), sz: parseFloat(at(kid(f, 'sz'), 'val')) || 11 }; });
      if (fonts[0]) defFont = fonts[0];
      var fills = kids(kid(sd, 'fills'), 'fill').map(function (f) { var pf = kid(f, 'patternFill'); return pf && at(pf, 'patternType') === 'solid' ? colorOf(kid(pf, 'fgColor'), theme) : null; });
      var borders = kids(kid(sd, 'borders'), 'border').map(function (b) { var o = {}; [['left', 'l'], ['right', 'r'], ['top', 't'], ['bottom', 'b']].forEach(function (z) { var e = kid(b, z[0]); if (e && at(e, 'style')) o[z[1]] = colorOf(kid(e, 'color'), theme) || '#000000'; }); return Object.keys(o).length ? o : null; });
      xfsList = kids(kid(sd, 'cellXfs'), 'xf').map(function (x) {
        var f = fonts[+at(x, 'fontId')] || defFont, st = {}, al = kid(x, 'alignment'), nid = at(x, 'numFmtId'), code = nfs[nid] !== undefined ? nfs[nid] : BUILTIN_NF[nid];
        if (f.b) st.b = true; if (f.i) st.i = true; if (f.u) st.u = true; if (f.s) st.s = true; if (f.color && f.color !== '#000000') st.color = f.color;
        if (f.name && f.name !== defFont.name) st.font = f.name; if (f.sz && f.sz !== defFont.sz) st.size = f.sz;
        var fl = fills[+at(x, 'fillId')]; if (fl) st.bg = fl; var bd = borders[+at(x, 'borderId')]; if (bd) st.bd = bd;
        if (code && !/^General$/i.test(code)) st.nf = code;
        if (al) { var h = at(al, 'horizontal'), v = at(al, 'vertical'); if (h === 'left' || h === 'center' || h === 'right') st.al = h; if (v === 'top') st.va = 'top'; else if (v === 'center') st.va = 'middle'; if (at(al, 'wrapText') === '1') st.wrap = true; }
        return book.styleId(st);
      });
    }
    var date1904 = (function () { var pr = kid(wb.documentElement, 'workbookPr'); return pr && /^(1|true)$/.test(at(pr, 'date1904')); })();
    var sheetEls = kids(kid(wb.documentElement, 'sheets'), 'sheet'), jobs = sheetEls.map(function (se) {
      var rid = se.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') || se.getAttribute('r:id'), target = rels[rid] || ''; target = target.replace(/^\/?(xl\/)?/, 'xl/');
      return get(target).then(function (t) { return loadCharts(get, target).then(function (cs) { return { el: se, xml: t, charts: cs }; }); });
    });
    return Promise.all(jobs).then(function (list) {
      var activeTab = 0; var bv = kid(kid(wb.documentElement, 'bookViews'), 'workbookView'); if (bv) activeTab = +at(bv, 'activeTab') || 0;
      list.forEach(function (j) {
        var sh = { name: at(j.el, 'name') || 'Sheet', hidden: /hidden/i.test(at(j.el, 'state')), cells: {}, cols: {}, rows: {}, merges: [], freeze: { r: 0, c: 0 } };
        if (!j.xml) { book.sheets.push(sh); return; }
        var skippedCharts = 0, hasPic = false; sh.charts = [];
        var d = xml(j.xml).documentElement, sv = kid(kid(d, 'sheetViews'), 'sheetView');
        if (sv) { if (at(sv, 'showGridLines') === '0') sh.grid = false; var pane = kid(sv, 'pane'); if (pane && at(pane, 'state') === 'frozen') sh.freeze = { r: +at(pane, 'ySplit') || 0, c: +at(pane, 'xSplit') || 0 }; }
        kids(kid(d, 'cols'), 'col').forEach(function (c) { var mn = +at(c, 'min'), mx = Math.min(+at(c, 'max'), mn + 200), w = parseFloat(at(c, 'width')); if (at(c, 'hidden') === '1') w = 0; if (isNaN(w)) return; for (var i = mn; i <= mx; i++) sh.cols[i - 1] = w === 0 ? 0 : chars2px(w); });
        var shared = {};
        kids(kid(d, 'sheetData'), 'row').forEach(function (row) {
          var r = +at(row, 'r') - 1; if (hasAt(row, 'ht') && at(row, 'customHeight') !== '0') sh.rows[r] = Math.round(parseFloat(at(row, 'ht')) / 0.75); if (at(row, 'hidden') === '1') sh.rows[r] = 0;
          var cc = 0;
          kids(row, 'c').forEach(function (c) {
            var a = EN.parseAddr(at(c, 'r')), col = a ? a.c : cc, rr = a ? a.r : r; cc = col + 1; var t = at(c, 't'), vEl = kid(c, 'v'), fEl = kid(c, 'f'), raw = vEl ? vEl.textContent : '', cell = {}, si = +at(c, 's');
            if (si && xfsList[si]) cell.s = xfsList[si];
            if (fEl) {
              var ft = at(fEl, 'type') || at(fEl, 't'), f = fEl.textContent;
              if (ft === 'shared') { var id = at(fEl, 'si'); if (f) shared[id] = { f: f, r: rr, c: col }; else if (shared[id]) f = EN.shiftFormula(shared[id].f, rr - shared[id].r, col - shared[id].c); }
              if (f) cell.f = f.replace(/^=/, '');
            }
            if (cell.f === undefined) {
              if (t === 's') cell.v = sst[+raw] === undefined ? '' : sst[+raw]; else if (t === 'inlineStr') cell.v = kids(kid(c, 'is')).map(function (x) { return x.textContent; }).join(''); else if (t === 'str') cell.v = raw; else if (t === 'b') cell.v = raw === '1'; else if (t === 'e') cell.v = raw; else if (raw !== '') { var n = parseFloat(raw); cell.v = date1904 && cell.s && EN.isDateCode(book.styles[cell.s].nf || '') ? n + 1462 : n; }
              if (t === 'e') { cell.v = raw; cell.f = undefined; delete cell.f; }
            }
            if (cell.v === undefined && cell.f === undefined && !cell.s) return;
            if (cell.v === undefined) delete cell.v; sh.cells[EN.key(rr, col)] = cell;
          });
        });
        kids(kid(d, 'mergeCells'), 'mergeCell').forEach(function (m) { sh.merges.push(at(m, 'ref')); });
        (j.charts || []).forEach(function (o) { if (!o) { skippedCharts++; return; } if (o.pic) { hasPic = true; return; } var c = chartFromParsed(o.chart, o.anc, sh); if (c) sh.charts.push(c); else skippedCharts++; });
        if (skippedCharts) warn['Some charts could not be shown (only simple bar, line and pie charts on this sheet\u2019s own data are supported).'] = 1;
        if (hasPic || kid(d, 'legacyDrawing') || (kid(d, 'drawing') && !(j.charts || []).length)) warn['Pictures and comments are not shown yet.'] = 1;
        if (kid(d, 'conditionalFormatting')) warn['Conditional formatting is not shown yet.'] = 1;
        book.sheets.push(sh);
      });
      book.active = Math.min(activeTab, Math.max(0, book.sheets.length - 1)); if (!book.sheets.length) book.sheets.push({ name: 'Sheet1', cells: {}, cols: {}, rows: {}, merges: [], freeze: { r: 0, c: 0 } });
      book.sheets = book.sheets.map(function (s) { return Object.assign({ grid: true, hidden: false, tab: '', cf: [], validation: [] }, s); });
      return { book: book, warnings: Object.keys(warn) };
    });
  });
}

/* ================= CSV ================= */
function parseCsv(text, delim) {
  text = text.replace(/^\uFEFF/, ''); if (!delim) { var first = text.split(/\r?\n/)[0] || ''; var cnt = { ',': 0, ';': 0, '\t': 0 }; first.replace(/[,;\t]/g, function (m) { cnt[m]++; return m; }); delim = cnt['\t'] > cnt[','] && cnt['\t'] >= cnt[';'] ? '\t' : cnt[';'] > cnt[','] ? ';' : ','; }
  var rows = [], row = [], cell = '', q = false, i = 0, n = text.length;
  for (; i < n; i++) { var ch = text[i]; if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; } else if (ch === '"' && cell === '') q = true; else if (ch === delim) { row.push(cell); cell = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; } else cell += ch; }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); } return rows;
}
function csvToBook(text, name) {
  var rows = parseCsv(text), book = new EN.Book({ sheets: [{ name: name || 'Sheet1' }] });
  rows.slice(0, 100000).forEach(function (r, i) { r.slice(0, 700).forEach(function (v, j) { if (v !== '') book.setRaw(0, i, j, v); }); });
  return book;
}
function bookToCsv(book, si) {
  var sh = book.sheets[si || 0], ub = book.usedBounds(si || 0), lines = [];
  for (var r = 0; r <= ub.r; r++) { var row = []; for (var c = 0; c <= ub.c; c++) { var s = book.display(si || 0, r, c); row.push(/[",\r\n]/.test(s) || /^\s|\s$/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s); } lines.push(row.join(',')); }
  return '\uFEFF' + lines.join('\r\n');
}


/* ================= ODS ================= */
var NS = 'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:number="urn:oasis:names:tc:opendocument:xmlns:datastyle:1.0" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" xmlns:of="urn:oasis:names:tc:opendocument:xmlns:of:1.2" xmlns:config="urn:oasis:names:tc:opendocument:xmlns:config:1.0" xmlns:calcext="urn:org:documentfoundation:names:experimental:calc:xmlns:calcext:1.0"';
function ctext(t) { return t === '' ? '' : '<number:text>' + xs(t) + '</number:text>'; }
function odfNumberStyle(code, name) {
  var sec = code.split(/;(?=(?:[^"]*"[^"]*")*[^"]*$)/)[0];
  if (EN.isDateCode(sec)) {
    var c = EN.fixMinutes(sec), ampm = /AM\/PM|A\/P/i.test(c), body = '', isTime = /h|\u0004|\u0005|s/i.test(c.replace(/"[^"]*"/g, '')) && !/[ymd]/i.test(c.replace(/"[^"]*"/g, '')), has = /[ymd]/i.test(c.replace(/"[^"]*"/g, ''));
    var last = 0, re = /"([^"]*)"|\\(.)|\[[^\]]*\]|\u0004|\u0005|AM\/PM|A\/P|yyyy|yy|mmmm|mmm|mm|m|dddd|ddd|dd|d|hh|h|ss|s/gi, m, lit = '';
    function flush() { body += ctext(lit); lit = ''; }
    while ((m = re.exec(c))) {
      lit += c.slice(last, m.index); last = re.lastIndex; var t = m[0], l = t.toLowerCase();
      if (m[1] !== undefined) { lit += m[1]; continue; } if (m[2] !== undefined) { lit += m[2]; continue; } if (/^\[/.test(t)) continue;
      flush();
      if (l === 'yyyy') body += '<number:year number:style="long"/>'; else if (l === 'yy') body += '<number:year/>';
      else if (l === 'mmmm') body += '<number:month number:textual="true" number:style="long"/>'; else if (l === 'mmm') body += '<number:month number:textual="true"/>'; else if (l === 'mm') body += '<number:month number:style="long"/>'; else if (l === 'm') body += '<number:month/>';
      else if (l === 'dddd') body += '<number:day-of-week number:style="long"/>'; else if (l === 'ddd') body += '<number:day-of-week/>'; else if (l === 'dd') body += '<number:day number:style="long"/>'; else if (l === 'd') body += '<number:day/>';
      else if (l === 'hh') body += '<number:hours number:style="long"/>'; else if (l === 'h') body += '<number:hours/>'; else if (t === '\u0004') body += '<number:minutes number:style="long"/>'; else if (t === '\u0005') body += '<number:minutes/>';
      else if (l === 'ss') body += '<number:seconds number:style="long"/>'; else if (l === 's') body += '<number:seconds/>'; else if (l === 'am/pm' || l === 'a/p') body += '<number:am-pm/>';
    }
    lit += c.slice(last); flush();
    return '<number:' + (isTime ? 'time' : 'date') + '-style style:name="' + name + '">' + body + '</number:' + (isTime ? 'time' : 'date') + '-style>';
  }
  var raw = sec.replace(/"([^"]*)"|\\(.)|\[[^\]]*\]|_.|\*./g, function (m, q, b) { return q !== undefined ? '\u0001' + q + '\u0002' : b !== undefined ? '\u0001' + b + '\u0002' : ''; });
  var pm = /[#0?][#0?,]*(?:\.[#0?]*)?|\.[0#?]+/.exec(raw.replace(/\u0001[^\u0002]*\u0002/g, function (s) { return new Array(s.length + 1).join('\u0003'); }));
  if (!pm || /E[+-]/i.test(raw)) return null;
  var pct = /%/.test(raw), pat = pm[0], dot = pat.indexOf('.'), ip = dot < 0 ? pat : pat.slice(0, dot), fp = dot < 0 ? '' : pat.slice(dot + 1);
  var pre = raw.slice(0, pm.index).replace(/%/g, '').replace(/\u0001([^\u0002]*)\u0002/g, '$1'), suf = raw.slice(pm.index + pm[0].length).replace(/%/g, '').replace(/\u0001([^\u0002]*)\u0002/g, '$1');
  var num = '<number:number number:decimal-places="' + fp.length + '" loext:min-decimal-places="' + (fp.match(/0/g) || []).length + '" number:min-integer-digits="' + (ip.match(/0/g) || []).length + '"' + (ip.indexOf(',') >= 0 ? ' number:grouping="true"' : '') + '/>';
  var tag = pct ? 'percentage-style' : 'number-style';
  return '<number:' + tag + ' style:name="' + name + '">' + ctext(pre) + num + ctext(suf) + (pct ? '<number:text>%</number:text>' : '') + '</number:' + tag + '>';
}
function toOdfFormula(f, own) {
  var toks; try { toks = EN.tokenize(f); } catch (e) { return 'of:=' + f; }
  var out = '';
  toks.forEach(function (t) {
    if (t.t === 's') out += '"' + t.v.replace(/"/g, '""') + '"';
    else if (t.t === 'ref') { var sh = t.sheet ? '$' + (/[^A-Za-z0-9_]/.test(t.sheet) ? "'" + t.sheet.replace(/'/g, "''") + "'" : t.sheet) : ''; var ps = t.ref.split(':'); out += '[' + sh + '.' + ps[0] + (ps[1] ? ':.' + ps[1] : '') + ']'; }
    else if (t.t === 'n') out += String(t.v); else if (t.t === 'b') out += t.v ? 'TRUE()' : 'FALSE()'; else if (t.t === 'f') out += t.v; else if (t.t === 'op') out += t.v === ',' ? ';' : t.v; else out += t.v;
    if (t.t === 'f') { /* '(' follows as op */ }
  });
  return 'of:=' + out;
}
function fromOdfFormula(f) {
  f = f.replace(/^(of:|oooc:|msoxl:)?=/, '');
  var out = '', i = 0, n = f.length;
  while (i < n) {
    var ch = f[i];
    if (ch === '"') { var j = i + 1; while (j < n) { if (f[j] === '"') { if (f[j + 1] === '"') { j += 2; continue; } break; } j++; } out += f.slice(i, j + 1); i = j + 1; }
    else if (ch === '[') {
      var e = f.indexOf(']', i), body = f.slice(i + 1, e), m = /^(\$?(?:'(?:[^']|'')*'|[^.]*))?\.(\$?[A-Za-z]+\$?\d+)(?::(?:(?:\$?(?:'(?:[^']|'')*'|[^.]*))?\.)?(\$?[A-Za-z]+\$?\d+))?$/.exec(body);
      if (!m) { out += '#REF!'; i = e + 1; continue; }
      var sh = m[1] ? m[1].replace(/^\$/, '') : ''; if (sh && /^'/.test(sh) === false && /[^A-Za-z0-9_]/.test(sh)) sh = "'" + sh + "'";
      out += (sh ? sh + '!' : '') + m[2] + (m[3] ? ':' + m[3] : ''); i = e + 1;
    }
    else if (ch === ';') { out += ','; i++; }
    else { out += ch; i++; }
  }
  return out.replace(/\b(TRUE|FALSE)\(\)/g, '$1');
}
function lenToPx(v) { var m = /^(-?[\d.]+)(in|cm|mm|pt|px)$/.exec(String(v || '').trim()); if (!m) return null; var n = parseFloat(m[1]); return { in: n * 96, cm: n * 96 / 2.54, mm: n * 96 / 25.4, pt: n * 96 / 72, px: n }[m[2]]; }

function writeOds(book) {
  var odsCharts = 0, odsObjs = []; function si_(sh) { return book.sheets.indexOf(sh); }
  var Z = new JSZipRef(), auto = '', numStyles = [], nsMap = {}, cellStyles = {}, cellStyleXml = [], colStyles = {}, rowStyles = {};
  function nsFor(code) { if (!code || /^General$/i.test(code)) return null; if (nsMap[code] !== undefined) return nsMap[code]; var nm = 'N' + (numStyles.length + 100), x = odfNumberStyle(code, nm); nsMap[code] = x ? nm : null; if (x) numStyles.push(x); return nsMap[code]; }
  function cellStyle(si) {
    if (!si) return null; if (cellStyles[si]) return cellStyles[si]; var st = book.styles[si] || {}, name = 'ce' + si, nf = nsFor(st.nf);
    var cp = '', pp = '', tp = '';
    if (st.bg) cp += ' fo:background-color="' + st.bg + '"'; if (st.wrap) cp += ' fo:wrap-option="wrap"'; if (st.va) cp += ' style:vertical-align="' + ({ top: 'top', middle: 'middle', bottom: 'bottom' }[st.va]) + '"';
    if (st.bd) [['l', 'left'], ['r', 'right'], ['t', 'top'], ['b', 'bottom']].forEach(function (p) { if (st.bd[p[0]]) cp += ' fo:border-' + p[1] + '="0.74pt solid ' + st.bd[p[0]] + '"'; });
    if (st.al) pp = '<style:paragraph-properties fo:text-align="' + ({ left: 'start', center: 'center', right: 'end' }[st.al]) + '"/>';
    if (st.b) tp += ' fo:font-weight="bold"'; if (st.i) tp += ' fo:font-style="italic"'; if (st.u) tp += ' style:text-underline-style="solid" style:text-underline-width="auto" style:text-underline-color="font-color"'; if (st.s) tp += ' style:text-line-through-style="solid"'; if (st.color) tp += ' fo:color="' + st.color + '"'; if (st.font) tp += ' style:font-name="' + xs(st.font) + '" fo:font-family="' + xs(st.font) + '"'; if (st.size) tp += ' fo:font-size="' + st.size + 'pt"';
    cellStyleXml.push('<style:style style:name="' + name + '" style:family="table-cell" style:parent-style-name="Default"' + (nf ? ' style:data-style-name="' + nf + '"' : '') + '>' + (cp ? '<style:table-cell-properties' + cp + '/>' : '') + pp + (tp ? '<style:text-properties' + tp + '/>' : '') + '</style:style>');
    cellStyles[si] = name; return name;
  }
  var body = '', tn = 0;
  book.sheets.forEach(function (sh, si) {
    var ub = book.usedBounds(si), maxC = Math.max(ub.c, 0), maxR = ub.r;
    Object.keys(sh.rows).forEach(function (r) { if (+r > maxR) maxR = +r; });
    var merges = {}, covered = {};
    sh.merges.forEach(function (m) { var ps = m.split(':'), a = EN.parseAddr(ps[0]), b = EN.parseAddr(ps[1] || ps[0]); if (!a || !b) return; merges[EN.key(a.r, a.c)] = { rows: b.r - a.r + 1, cols: b.c - a.c + 1 }; for (var r = a.r; r <= b.r; r++) for (var c = a.c; c <= b.c; c++) if (r !== a.r || c !== a.c) covered[EN.key(r, c)] = 1; if (b.c > maxC) maxC = b.c; if (b.r > maxR) maxR = b.r; });
    body += '<table:table table:name="' + xs(sh.name) + '"' + (sh.hidden ? ' table:display="false"' : '') + '>';
    var shapes = '';
    (sh.charts || []).forEach(function (ch) {
      var M = chartModel(book, si_(sh), ch); if (!M || !M.series.length || M.r2 < M.r0) return; odsCharts++;
      var nm = 'Object ' + odsCharts, q = function (c, r) { var n = M.name; return (/^[A-Za-z_][A-Za-z0-9_]*$/.test(n) ? n : "'" + n.replace(/'/g, "''") + "'") + '.' + EN.addr(r, c); };
      var cls = ch.type === 'line' ? 'chart:line' : ch.type === 'pie' ? 'chart:circle' : 'chart:bar', W = round((ch.w || 420) / 96 * 2.54, 3), H = round((ch.h || 280) / 96 * 2.54, 3), ser = ch.type === 'pie' ? M.series.slice(0, 1) : M.series;
      var serI = 0, cx = '<?xml version="1.0" encoding="UTF-8"?><office:document-content ' + NS + ' xmlns:chart="urn:oasis:names:tc:opendocument:xmlns:chart:1.0" office:version="1.3"><office:automatic-styles/><office:body><office:chart><chart:chart svg:width="' + W + 'cm" svg:height="' + H + 'cm" chart:class="' + cls + '">' + (ch.title ? '<chart:title><text:p>' + xs(ch.title) + '</text:p></chart:title>' : '') + (ser.length > 1 || ch.type === 'pie' ? '<chart:legend chart:legend-position="' + (ch.type === 'pie' ? 'end' : 'bottom') + '"/>' : '') + '<chart:plot-area chart:data-source-has-labels="' + (M.hdr ? 'both' : 'first-column') + '" table:cell-range-address="' + xs(q(M.c1, M.r1) + ':' + q(ser[ser.length - 1].c, M.r2)) + '">';
      if (ch.type !== 'pie') cx += '<chart:axis chart:dimension="x" chart:name="primary-x"/><chart:axis chart:dimension="y" chart:name="primary-y"><chart:grid chart:class="major"/></chart:axis>';
      ser.forEach(function (S, i) { cx += '<chart:series chart:values-cell-range-address="' + xs(q(S.c, M.r0) + ':' + q(S.c, M.r2)) + '"' + (M.hdr ? ' chart:label-cell-address="' + xs(q(S.c, M.r1)) + '"' : '') + ' chart:class="' + cls + '"><chart:domain table:cell-range-address="' + xs(q(M.c1, M.r0) + ':' + q(M.c1, M.r2)) + '"/></chart:series>'; });
      var lt = '<table:table table:name="local-table"><table:table-header-columns><table:table-column/></table:table-header-columns><table:table-columns><table:table-column table:number-columns-repeated="' + ser.length + '"/></table:table-columns><table:table-header-rows><table:table-row><table:table-cell/>' + ser.map(function (S) { return '<table:table-cell office:value-type="string"><text:p>' + xs(S.name) + '</text:p></table:table-cell>'; }).join('') + '</table:table-row></table:table-header-rows><table:table-rows>';
      for (var rr = M.r0; rr <= M.r2; rr++) { lt += '<table:table-row><table:table-cell office:value-type="string"><text:p>' + xs(book.display(si_(sh), rr, M.c1)) + '</text:p></table:table-cell>' + ser.map(function (S) { var x = book.evalCell(si_(sh), rr, S.c), nv = typeof x === 'number' && isFinite(x) ? x : 0; return '<table:table-cell office:value-type="float" office:value="' + nv + '"><text:p>' + nv + '</text:p></table:table-cell>'; }).join('') + '</table:table-row>'; }
      lt += '</table:table-rows></table:table>';
      cx += '</chart:plot-area>' + lt + '</chart:chart></office:chart></office:body></office:document-content>';
      var sty = ''; ser.forEach(function (S, i) { sty += '<style:style style:name="ser' + i + '" style:family="chart"><style:chart-properties/><style:graphic-properties draw:stroke="' + (ch.type === 'line' ? 'solid' : 'none') + '" svg:stroke-color="#' + CH_COLORS[i % CH_COLORS.length] + '" draw:fill="solid" draw:fill-color="#' + CH_COLORS[i % CH_COLORS.length] + '"/></style:style>'; });
      if (ch.type === 'pie') { sty = ''; for (var pk = 0; pk <= M.r2 - M.r0; pk++) sty += '<style:style style:name="pt' + pk + '" style:family="chart"><style:graphic-properties draw:fill="solid" draw:fill-color="#' + CH_COLORS[pk % CH_COLORS.length] + '"/></style:style>'; }
      cx = cx.replace('<office:automatic-styles/>', '<office:automatic-styles>' + sty + '</office:automatic-styles>');
      if (ch.type === 'pie') { var pts = ''; for (var pj = 0; pj <= M.r2 - M.r0; pj++) pts += '<chart:data-point chart:repeated="1" chart:style-name="pt' + pj + '"/>'; cx = cx.replace('<chart:domain', pts.replace(/^/, '<chart:domain').slice(0, 0) + '<chart:domain'); cx = cx.replace(/(<chart:series [^>]*>)(<chart:domain [^>]*\/>)/, '$1$2' + pts); }
      else cx = cx.replace(/<chart:series /g, function () { return '<chart:series chart:style-name="ser' + (serI++) + '" '; });
      odsObjs.push({ name: nm, xml: cx });
      shapes += '<draw:frame draw:z-index="' + odsCharts + '" svg:width="' + W + 'cm" svg:height="' + H + 'cm" svg:x="' + round((ch.x || 0) / 96 * 2.54, 3) + 'cm" svg:y="' + round((ch.y || 0) / 96 * 2.54, 3) + 'cm"><draw:object xlink:href="./' + nm + '" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/></draw:frame>';
    });
    if (shapes) body += '<table:shapes>' + shapes + '</table:shapes>';
    for (var c = 0; c <= maxC; c++) { var w = sh.cols[c] === undefined ? DEF_COL : sh.cols[c]; var cs = colStyles[w] || (colStyles[w] = 'co' + Object.keys(colStyles).length); body += '<table:table-column table:style-name="' + cs + '"' + (w === 0 ? ' table:visibility="collapse"' : '') + '/>'; }
    for (var r = 0; r <= maxR; r++) {
      var h = sh.rows[r] === undefined ? DEF_ROW : sh.rows[r], rs = rowStyles[h] || (rowStyles[h] = 'ro' + Object.keys(rowStyles).length);
      body += '<table:table-row table:style-name="' + rs + '">';
      for (var cc = 0; cc <= maxC; cc++) {
        var k = EN.key(r, cc);
        if (covered[k]) { body += '<table:covered-table-cell/>'; continue; }
        var cell = sh.cells[k]; if (!cell) { body += merges[k] ? '<table:table-cell table:number-columns-spanned="' + merges[k].cols + '" table:number-rows-spanned="' + merges[k].rows + '"/>' : '<table:table-cell/>'; continue; }
        var v = book.evalCell(si, r, cc), st = book.styles[cell.s || 0] || {}, sn = cellStyle(cell.s), a = (sn ? ' table:style-name="' + sn + '"' : '') + (cell.f !== undefined ? ' table:formula="' + xs(toOdfFormula(cell.f)) + '"' : '');
        if (merges[k]) a += ' table:number-columns-spanned="' + merges[k].cols + '" table:number-rows-spanned="' + merges[k].rows + '"';
        var disp = book.display(si, r, cc);
        if (EN.isErr(v)) body += '<table:table-cell' + a + ' office:value-type="string" office:string-value="' + xs(v.err) + '" calcext:value-type="error"><text:p>' + xs(v.err) + '</text:p></table:table-cell>';
        else if (typeof v === 'number') { var vt = 'float', va = ' office:value="' + v + '"'; if (st.nf && EN.isDateCode(st.nf)) { var isT = !/[ymd]/i.test(st.nf.replace(/"[^"]*"/g, '')); if (isT) { vt = 'time'; var sec = Math.round(v * 86400); va = ' office:time-value="PT' + pad2(Math.floor(sec / 3600)) + 'H' + pad2(Math.floor(sec / 60) % 60) + 'M' + pad2(sec % 60) + 'S"'; } else { vt = 'date'; var dd = EN.dateFromSerial(v), fr = v - Math.floor(v); va = ' office:date-value="' + dd.y + '-' + pad2(dd.m) + '-' + pad2(dd.d) + (fr ? 'T' + (function (s) { return pad2(Math.floor(s / 3600)) + ':' + pad2(Math.floor(s / 60) % 60) + ':' + pad2(s % 60); })(Math.round(fr * 86400)) : '') + '"'; } } else if (/%/.test(st.nf || '')) vt = 'percentage'; body += '<table:table-cell' + a + ' office:value-type="' + vt + '"' + va + '><text:p>' + xs(disp) + '</text:p></table:table-cell>'; }
        else if (typeof v === 'boolean') body += '<table:table-cell' + a + ' office:value-type="boolean" office:boolean-value="' + v + '"><text:p>' + (v ? 'TRUE' : 'FALSE') + '</text:p></table:table-cell>';
        else if (typeof v === 'string') body += '<table:table-cell' + a + ' office:value-type="string"' + (cell.f !== undefined ? ' office:string-value="' + xs(v) + '"' : '') + '>' + v.split('\n').map(function (ln) { return '<text:p>' + xs(ln) + '</text:p>'; }).join('') + '</table:table-cell>';
        else body += '<table:table-cell' + a + '/>';
      }
      body += '</table:table-row>';
    }
    body += '</table:table>'; tn++;
  });
  var as = '';
  Object.keys(colStyles).forEach(function (w) { as += '<style:style style:name="' + colStyles[w] + '" style:family="table-column"><style:table-column-properties style:column-width="' + round(w / 96, 4) + 'in"/></style:style>'; });
  Object.keys(rowStyles).forEach(function (h) { as += '<style:style style:name="' + rowStyles[h] + '" style:family="table-row"><style:table-row-properties style:row-height="' + round(h / 96, 4) + 'in" style:use-optimal-row-height="false"/></style:style>'; });
  var content = '<?xml version="1.0" encoding="UTF-8"?><office:document-content ' + NS + ' xmlns:loext="urn:org:documentfoundation:names:experimental:office:xmlns:loext:1.0" office:version="1.3"><office:font-face-decls/><office:automatic-styles>' + numStyles.join('') + as + cellStyleXml.join('') + '</office:automatic-styles><office:body><office:spreadsheet>' + body + '</office:spreadsheet></office:body></office:document-content>';
  var styles = '<?xml version="1.0" encoding="UTF-8"?><office:document-styles ' + NS + ' office:version="1.3"><office:styles><style:default-style style:family="table-cell"><style:text-properties style:font-name="Arial" fo:font-size="11pt"/></style:default-style><style:style style:name="Default" style:family="table-cell"/></office:styles></office:document-styles>';
  var sets = '<?xml version="1.0" encoding="UTF-8"?><office:document-settings ' + NS + ' office:version="1.3"><office:settings><config:config-item-set config:name="ooo:view-settings"><config:config-item-map-indexed config:name="Views"><config:config-item-map-entry><config:config-item config:name="ActiveTable" config:type="string">' + xs(book.sheets[book.active || 0].name) + '</config:config-item>' + '<config:config-item-map-named config:name="Tables">' + book.sheets.map(function (sh) { var f = sh.freeze || { r: 0, c: 0 }; return '<config:config-item-map-entry config:name="' + xs(sh.name) + '"><config:config-item config:name="HorizontalSplitMode" config:type="short">' + (f.c ? 2 : 0) + '</config:config-item><config:config-item config:name="VerticalSplitMode" config:type="short">' + (f.r ? 2 : 0) + '</config:config-item><config:config-item config:name="HorizontalSplitPosition" config:type="int">' + f.c + '</config:config-item><config:config-item config:name="VerticalSplitPosition" config:type="int">' + f.r + '</config:config-item><config:config-item config:name="ActiveSplitRange" config:type="short">' + (f.r && f.c ? 3 : f.r ? 2 : 1) + '</config:config-item><config:config-item config:name="PositionRight" config:type="int">' + f.c + '</config:config-item><config:config-item config:name="PositionBottom" config:type="int">' + f.r + '</config:config-item><config:config-item config:name="ShowGrid" config:type="boolean">' + (sh.grid === false ? 'false' : 'true') + '</config:config-item></config:config-item-map-entry>'; }).join('') + '</config:config-item-map-named></config:config-item-map-entry></config:config-item-map-indexed></config:config-item-set></office:settings></office:document-settings>';
  Z.file('mimetype', 'application/vnd.oasis.opendocument.spreadsheet', { compression: 'STORE' });
  Z.file('META-INF/manifest.xml', '<?xml version="1.0" encoding="UTF-8"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.3"><manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.spreadsheet"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/><manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/><manifest:file-entry manifest:full-path="settings.xml" manifest:media-type="text/xml"/>' + odsObjs.map(function (o) { return '<manifest:file-entry manifest:full-path="' + o.name + '/" manifest:media-type="application/vnd.oasis.opendocument.chart"/><manifest:file-entry manifest:full-path="' + o.name + '/content.xml" manifest:media-type="text/xml"/>'; }).join('') + '</manifest:manifest>');
  odsObjs.forEach(function (o) { Z.file(o.name + '/content.xml', o.xml); });
  Z.file('content.xml', content); Z.file('styles.xml', styles); Z.file('settings.xml', sets);
  return Z.generateAsync({ type: 'uint8array', compression: 'DEFLATE', mimeType: 'application/vnd.oasis.opendocument.spreadsheet' });
}
function pad2(n) { return n < 10 ? '0' + n : String(n); }

function odfFmtFrom(el) {   // number style element -> format code
  var name = el.localName, code = '', pre = '', pos = 'pre', hasNum = false, pct = false, isDate = name === 'date-style' || name === 'time-style';
  var parts = '';
  kids(el).forEach(function (c) {
    var n = c.localName, st = at(c, 'number:style') === 'long';
    if (n === 'text') { var t = c.textContent; parts += /^[A-Za-z]+$/.test(t) || /[#0?.,"\\]/.test(t) ? '"' + t.replace(/"/g, '') + '"' : t; return; }
    if (n === 'currency-symbol') { parts += c.textContent === '$' ? '$' : '"' + c.textContent + '"'; return; }
    if (n === 'number') { hasNum = true; var dec = +at(c, 'number:decimal-places') || 0, mn = at(c, 'loext:min-decimal-places'), minInt = Math.max(1, +at(c, 'number:min-integer-digits') || 1), grp = at(c, 'number:grouping') === 'true'; var mdp = mn === '' ? dec : +mn; var ip = grp ? '#,##' + new Array(Math.max(1, minInt)).join('#').replace(/#/g, '#').slice(0, 0) + '0' : new Array(minInt + 1).join('0'); if (grp && minInt > 1) ip = '#,' + new Array(minInt + 1).join('0'); parts += ip + (dec ? '.' + new Array(mdp + 1).join('0') + new Array(dec - mdp + 1).join('#') : ''); return; }
    if (n === 'year') parts += st ? 'yyyy' : 'yy'; else if (n === 'month') parts += at(c, 'number:textual') === 'true' ? (st ? 'mmmm' : 'mmm') : (st ? 'mm' : 'm'); else if (n === 'day') parts += st ? 'dd' : 'd'; else if (n === 'day-of-week') parts += st ? 'dddd' : 'ddd';
    else if (n === 'hours') parts += st ? 'hh' : 'h'; else if (n === 'minutes') parts += st ? 'mm' : 'm'; else if (n === 'seconds') parts += st ? 'ss' : 's'; else if (n === 'am-pm') parts += 'AM/PM';
    else if (n === 'scientific-number') { hasNum = true; parts += '0.00E+00'; }
  });
  if (name === 'percentage-style' && !/%/.test(parts)) parts += '%';
  return parts || 'General';
}

function parseOdsRef(str) {
  if (!str) return null; var parts = String(str).trim().split(':'), out = [], sheet = null;
  for (var i = 0; i < parts.length; i++) { var pt = parts[i].replace(/^\$/, ''), dot = pt.lastIndexOf('.'); if (dot < 0) return null; var sn = pt.slice(0, dot).replace(/^'|'$/g, '').replace(/''/g, "'").replace(/^\$/, ''), cm = /^\$?([A-Z]{1,3})\$?(\d+)$/.exec(pt.slice(dot + 1)); if (!cm) return null; if (sn) sheet = sn; out.push({ c: EN.colIndex(cm[1]), r: +cm[2] - 1 }); }
  var a = out[0], b = out[1] || out[0]; return { sheet: sheet, c1: a.c, r1: a.r, c2: b.c, r2: b.r };
}
function parseOdsChart(txt) {
  var d = xml(txt).documentElement, ce = deepEls(d, 'chart').filter(function (e) { return /xmlns:chart/.test(e.namespaceURI || ''); })[0]; if (!ce) return null; var cls = at(ce, 'chart:class') || '', type = /bar/.test(cls) ? 'bar' : /line|area|scatter/.test(cls) ? 'line' : /circle|ring/.test(cls) ? 'pie' : null; if (!type) return null;
  var tt = deepEls(ce, 'title')[0], title = tt ? deepEls(tt, 'p').map(function (x) { return x.textContent; }).join(' ') : '';
  var sers = deepEls(ce, 'series').map(function (se) { var dom = deepEls(se, 'domain')[0]; return { val: parseOdsRef(at(se, 'chart:values-cell-range-address')), tx: parseOdsRef(at(se, 'chart:label-cell-address')), cat: dom ? parseOdsRef(at(dom, 'table:cell-range-address')) : null }; });
  if (!sers.length || sers.some(function (x) { return !x.val; })) return null;
  var pa = deepEls(ce, 'plot-area')[0], plot = pa ? parseOdsRef(at(pa, 'table:cell-range-address')) : null, lab = pa ? at(pa, 'chart:data-source-has-labels') : '';
  if (plot && /both|column|first-column/.test(lab)) sers.forEach(function (x) { if (!x.cat) x.cat = { sheet: plot.sheet, c1: plot.c1, c2: plot.c1, r1: x.val.r1, r2: x.val.r2 }; });
  sers.forEach(function (x) { x.val.sheet = x.val.sheet || ''; }); return { type: type, sers: sers, title: title };
}
function readOds(zip) {
  var f = zip.file('content.xml'); if (!f) throw new Error('This does not look like an OpenDocument spreadsheet.');
  var sf = zip.file('styles.xml'), setf = zip.file('settings.xml');
  return Promise.all([f.async('string'), sf ? sf.async('string') : null, setf ? setf.async('string') : null]).then(function (p) {
    var objs = {}, re = /xlink:href="\.?\/?(Object [^"\/]+)"/g, m, jobs = [];
    while ((m = re.exec(p[0]))) { (function (n) { var ff = zip.file(n + '/content.xml'); if (ff && !(n in objs)) { objs[n] = null; jobs.push(ff.async('string').then(function (t) { objs[n] = t; })); } })(m[1]); }
    return Promise.all(jobs).then(function () { p.objs = objs; return p; });
  }).then(function (p) {
    var cx = xml(p[0]).documentElement, sx = p[1] ? xml(p[1]).documentElement : null, book = new EN.Book({ sheets: [{ name: 'x' }] }), warn = {};
    book.sheets = []; var nfs = {}, styleEls = {}, cellSt = {}, colW = {}, rowH = {};
    [cx, sx].forEach(function (root_) { if (!root_) return; [kid(root_, 'automatic-styles'), kid(root_, 'styles')].forEach(function (sec) { kids(sec).forEach(function (e) { var nm = at(e, 'style:name'); if (/-style$/.test(e.localName) && e.namespaceURI && /datastyle/.test(e.namespaceURI)) nfs[nm] = odfFmtFrom(e); else if (e.localName === 'style') styleEls[at(e, 'style:name') + '|' + at(e, 'style:family')] = e; }); }); });
    function styleToObj(name, depth) {
      var el = styleEls[name + '|table-cell']; if (!el) return {}; var key2 = name; if (cellSt[key2]) return cellSt[key2];
      var parent = at(el, 'style:parent-style-name'), st = parent && parent !== name && !depth ? Object.assign({}, styleToObj(parent, 1)) : {};
      var cp = kid(el, 'table-cell-properties'), pp = kid(el, 'paragraph-properties'), tp = kid(el, 'text-properties'), dn = at(el, 'style:data-style-name');
      if (dn && nfs[dn] && nfs[dn] !== 'General') st.nf = nfs[dn];
      if (cp) { var bg = at(cp, 'fo:background-color'); if (bg && bg !== 'transparent') st.bg = bg; if (at(cp, 'fo:wrap-option') === 'wrap') st.wrap = true; var va = at(cp, 'style:vertical-align'); if (va === 'top' || va === 'middle') st.va = va; var bd = {}; [['left', 'l'], ['right', 'r'], ['top', 't'], ['bottom', 'b']].forEach(function (z) { var b = at(cp, 'fo:border-' + z[0]) || at(cp, 'fo:border'); var m = /#[0-9a-fA-F]{6}/.exec(b || ''); if (b && b !== 'none' && m) bd[z[1]] = m[0].toLowerCase(); }); if (Object.keys(bd).length) st.bd = bd; }
      if (pp) { var ta = at(pp, 'fo:text-align'); if (ta === 'center') st.al = 'center'; else if (ta === 'end' || ta === 'right') st.al = 'right'; else if (ta === 'start' || ta === 'left') st.al = 'left'; }
      if (tp) { if (at(tp, 'fo:font-weight') === 'bold') st.b = true; if (at(tp, 'fo:font-style') === 'italic') st.i = true; if (at(tp, 'style:text-underline-style') && at(tp, 'style:text-underline-style') !== 'none') st.u = true; if (at(tp, 'style:text-line-through-style') && at(tp, 'style:text-line-through-style') !== 'none') st.s = true; var col = at(tp, 'fo:color'); if (col && col !== '#000000') st.color = col.toLowerCase(); var fn = at(tp, 'style:font-name') || at(tp, 'fo:font-family'); if (fn && !/^(Arial|Liberation Sans)$/.test(fn)) st.font = fn.replace(/['"]/g, ''); var fs = at(tp, 'fo:font-size'); if (/pt$/.test(fs) && parseFloat(fs) !== 10 && parseFloat(fs) !== 11) st.size = parseFloat(fs); }
      cellSt[key2] = st; return st;
    }
    var body = kid(kid(cx, 'body'), 'spreadsheet'), tables = kids(body, 'table');
    tables.forEach(function (t) {
      var sh = { name: at(t, 'table:name') || 'Sheet', hidden: at(t, 'table:display') === 'false', cells: {}, cols: {}, rows: {}, merges: [], freeze: { r: 0, c: 0 }, grid: true }, colI = 0, rowI = 0, MAXROW = 100000;
      sh.charts = []; var odsSkipped = 0, odsPics = 0;
      kids(kid(t, 'shapes'), 'frame').forEach(function (fr) {
        var ob = kid(fr, 'object'); if (!ob) { odsPics++; return; }
        var href = (at(ob, 'xlink:href') || '').replace(/^\.?\//, ''), ct = p.objs[href]; if (!ct) { odsSkipped++; return; }
        var c = parseOdsChart(ct), px = { x: lenToPx(at(fr, 'svg:x')) || 0, y: lenToPx(at(fr, 'svg:y')) || 0, w: lenToPx(at(fr, 'svg:width')) || 420, h: lenToPx(at(fr, 'svg:height')) || 280 };
        var res = c ? chartFromParsed(c, { px: px }, sh) : null; if (res) sh.charts.push(res); else odsSkipped++;
      });
      if (odsSkipped) warn['Some charts could not be shown (only simple bar, line and pie charts on this sheet\u2019s own data are supported).'] = 1;
      if (odsPics) warn['Pictures are not shown yet.'] = 1;
      (function walk(parent) {
        kids(parent).forEach(function (el) {
          var n = el.localName;
          if (n === 'table-column') { var rep = +at(el, 'table:number-columns-repeated') || 1; if (rep > 60) { colI += rep; return; } var sn = at(el, 'table:style-name'), cs = styleEls[sn + '|table-column'], w = cs && kid(cs, 'table-column-properties') ? lenToPx(at(kid(cs, 'table-column-properties'), 'style:column-width')) : null; for (var i = 0; i < rep; i++) { if (at(el, 'table:visibility') === 'collapse' || at(el, 'table:visibility') === 'collapse') sh.cols[colI] = 0; else if (w) sh.cols[colI] = Math.round(w); colI++; } }
          else if (n === 'table-column-group' || n === 'table-columns' || n === 'table-header-columns') walk(el);
          else if (n === 'table-row-group' || n === 'table-rows' || n === 'table-header-rows') walk(el);
          else if (n === 'table-row') {
            var rr = +at(el, 'table:number-rows-repeated') || 1, rs = at(el, 'table:style-name'), rse = styleEls[rs + '|table-row'], rp = rse && kid(rse, 'table-row-properties'), rh = rp ? lenToPx(at(rp, 'style:row-height')) : null;
            var cellsList = []; var cI = 0, has = false;
            kids(el).forEach(function (ce) {
              if (ce.localName !== 'table-cell' && ce.localName !== 'covered-table-cell') return;
              var rep = +at(ce, 'table:number-columns-repeated') || 1;
              if (ce.localName === 'covered-table-cell') { cI += rep; return; }
              kids(ce, 'frame').forEach(function (fr) { (sh._cf = sh._cf || []).push({ fr: fr, r: rowI, c: cI }); });
              var vt = at(ce, 'office:value-type') || at(ce, 'calcext:value-type'), cell = {}, fo = at(ce, 'table:formula'), sn = at(ce, 'table:style-name'), val = null;
              if (sn) { var obj = styleToObj(sn, 0); if (Object.keys(obj).length) cell.s = book.styleId(obj); }
              var txt = kids(ce, 'p').map(function (pp) { return (function w(x) { var s2 = ''; for (var c = x.firstChild; c; c = c.nextSibling) { if (c.nodeType === 3) s2 += c.nodeValue; else if (c.localName === 's') s2 += new Array((+at(c, 'text:c') || 1) + 1).join(' '); else if (c.localName === 'tab') s2 += '\t'; else if (c.localName === 'line-break') s2 += '\n'; else s2 += w(c); } return s2; })(pp); }).join('\n');
              if (vt === 'float' || vt === 'percentage' || vt === 'currency') val = parseFloat(at(ce, 'office:value'));
              else if (vt === 'date') { var dv = at(ce, 'office:date-value'), m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}):(\d{2}))?/.exec(dv); if (m) val = EN.serialFromDate(+m[1], +m[2], +m[3]) + (m[4] ? (m[4] * 3600 + m[5] * 60 + +m[6]) / 86400 : 0); if (!(cell.s && book.styles[cell.s].nf)) cell.s = book.styleId(Object.assign({}, book.styles[cell.s || 0], { nf: m && m[4] ? 'm/d/yyyy h:mm' : 'm/d/yyyy' })); }
              else if (vt === 'time') { var tm = /PT(\d+)H(\d+)M(\d+(?:\.\d+)?)S/.exec(at(ce, 'office:time-value')); if (tm) val = (+tm[1] * 3600 + +tm[2] * 60 + parseFloat(tm[3])) / 86400; if (!(cell.s && book.styles[cell.s].nf)) cell.s = book.styleId(Object.assign({}, book.styles[cell.s || 0], { nf: 'h:mm:ss' })); }
              else if (vt === 'boolean') val = at(ce, 'office:boolean-value') === 'true';
              else if (vt === 'string') val = hasAt(ce, 'office:string-value') ? at(ce, 'office:string-value') : txt;
              else if (txt) val = txt;
              if (fo) cell.f = fromOdfFormula(fo); else if (val !== null) cell.v = val;
              if (fo && vt === 'string' && /^Err:|^#/.test(txt)) { /* keep formula */ }
              var cs2 = +at(ce, 'table:number-columns-spanned') || 1, rs2 = +at(ce, 'table:number-rows-spanned') || 1;
              if ((cs2 > 1 || rs2 > 1) && Object.keys(cell).length >= 0) cell.__span = [rs2, cs2];
              if (cell.v !== undefined || cell.f !== undefined || cell.s || cell.__span) { has = true; for (var k = 0; k < Math.min(rep, cell.f !== undefined || cell.v !== undefined ? 200 : (cell.s ? 200 : 1)); k++) cellsList.push({ c: cI + k, cell: k ? Object.assign({}, cell, { __span: undefined }) : cell }); }
              cI += rep;
            });
            var cap = Math.min(rr, has ? 200 : 1);
            if (rowI < MAXROW) for (var q = 0; q < cap; q++) { cellsList.forEach(function (x) { var cc = Object.assign({}, x.cell); var sp = cc.__span; delete cc.__span; if (!cc.f && cc.v === undefined && !cc.s && !sp) return; sh.cells[EN.key(rowI + q, x.c)] = cc; if (sp && q === 0) sh.merges.push(EN.addr(rowI, x.c) + ':' + EN.addr(rowI + sp[0] - 1, x.c + sp[1] - 1)); }); if (rh && Math.abs(rh - 24) > 0.5) sh.rows[rowI + q] = Math.round(rh); }
            if (rh && rr > 200 && Math.abs(rh - 24) > 0.5) { /* ignore huge blank repeats */ }
            rowI += rr;
          }
        });
      })(t);
      book.sheets.push(sh);
    });
    // settings: freeze, active sheet, grid
    if (p[2]) { try { var st = xml(p[2]).documentElement; (function walk(e) { kids(e).forEach(function (c) { if (c.localName === 'config-item-map-entry' && at(c, 'config:name')) { var sh = book.sheets.filter(function (s) { return s.name === at(c, 'config:name'); })[0]; if (sh && kids(c, 'config-item').length) { var g = {}; kids(c, 'config-item').forEach(function (i) { g[at(i, 'config:name')] = i.textContent; }); if (+g.HorizontalSplitMode === 2 || +g.VerticalSplitMode === 2) sh.freeze = { r: +g.VerticalSplitMode === 2 ? +g.VerticalSplitPosition || 0 : 0, c: +g.HorizontalSplitMode === 2 ? +g.HorizontalSplitPosition || 0 : 0 }; if (g.ShowGrid === 'false') sh.grid = false; } } else if (c.localName === 'config-item' && at(c, 'config:name') === 'ActiveTable') { var ix = book.sheets.map(function (s) { return s.name; }).indexOf(c.textContent); if (ix >= 0) book.active = ix; } walk(c); }); })(st); } catch (e) { } }
    if (!book.sheets.length) book.sheets.push({ name: 'Sheet1', cells: {}, cols: {}, rows: {}, merges: [], freeze: { r: 0, c: 0 } });
    book.sheets = book.sheets.map(function (s) { return Object.assign({ grid: true, hidden: false, tab: '', cf: [], validation: [] }, s); });
    book.sheets.forEach(function (sh) {
      (sh._cf || []).forEach(function (o) {
        var ob = kid(o.fr, 'object'); if (!ob) { warn['Pictures are not shown yet.'] = 1; return; }
        var ct = p.objs[(at(ob, 'xlink:href') || '').replace(/^\.?\//, '')], c = ct ? parseOdsChart(ct) : null, E = 9525;
        var res = c ? chartFromParsed(c, { c: o.c, r: o.r, co: (lenToPx(at(o.fr, 'svg:x')) || 0) * E, ro: (lenToPx(at(o.fr, 'svg:y')) || 0) * E, w: (lenToPx(at(o.fr, 'svg:width')) || 420) * E, h: (lenToPx(at(o.fr, 'svg:height')) || 280) * E, tc: null }, sh) : null;
        if (res) { sh.charts = sh.charts || []; sh.charts.push(res); } else warn['Some charts could not be shown (only simple bar, line and pie charts on this sheet\u2019s own data are supported).'] = 1;
      }); delete sh._cf;
    });
    if (Array.prototype.some.call(cx.getElementsByTagName('draw:image'), function (im) { var fr = im.parentNode; return !(fr && fr.getElementsByTagName('draw:object').length); })) warn['Pictures are not shown yet.'] = 1;
    if (cx.getElementsByTagName('calcext:conditional-formats').length) warn['Conditional formatting is not shown yet.'] = 1;
    return { book: book, warnings: Object.keys(warn) };
  });
}

/* ---------- open any ---------- */
function openBuffer(name, buf) {
  var lower = String(name || '').toLowerCase(), isZip = buf.length > 3 && buf[0] === 0x50 && buf[1] === 0x4b;
  if (!isZip) {
    var head = new TextDecoder('utf-8').decode(buf.slice(0, 600));
    if (/^\s*<\?xml|^\s*<office:document/i.test(head)) throw new Error('Flat OpenDocument (.fods) files are not supported yet. Save as .ods or .xlsx.');
    if (buf.length > 4 && buf[0] === 0xd0 && buf[1] === 0xcf) throw new Error('This is an old Excel file (.xls). Open it in Excel or LibreOffice and save it as .xlsx, then try again.');
    return Promise.resolve({ book: csvToBook(new TextDecoder('utf-8').decode(buf), 'Sheet1'), warnings: [], title: String(name || '').replace(/\.[^.]*$/, '') });
  }
  return JSZipRef.loadAsync(buf).then(function (zip) {
    var title = String(name || '').replace(/\.[^.]*$/, '');
    if (zip.file('xl/workbook.xml')) return readXlsx(zip).then(function (r) { r.title = title; return r; });
    if (zip.file('content.xml')) return zip.file('mimetype') ? zip.file('mimetype').async('string').then(function (mt) { if (/text|presentation/.test(mt)) throw new Error('That is an OpenDocument ' + (/text/.test(mt) ? 'text' : 'presentation') + ' file, not a spreadsheet.'); return readOds(zip); }).then(function (r) { r.title = title; return r; }) : readOds(zip).then(function (r) { r.title = title; return r; });
    if (zip.file('word/document.xml')) throw new Error('That is a Word file. Open it in Wizard Docs.');
    if (zip.file('ppt/presentation.xml')) throw new Error('That is a PowerPoint file, not a spreadsheet.');
    throw new Error('This does not look like a spreadsheet file.');
  }, function () { throw new Error('This file looks damaged, or it is not really a spreadsheet.'); });
}

root.WizSheetFormats = { writeOds: writeOds, readOds: readOds, openBuffer: openBuffer, toOdfFormula: toOdfFormula, fromOdfFormula: fromOdfFormula, writeXlsx: writeXlsx, readXlsx: readXlsx, csvToBook: csvToBook, bookToCsv: bookToCsv, parseCsv: parseCsv, _: { xs: xs, xml: xml, kids: kids, kid: kid, at: at, hasAt: hasAt, colorOf: colorOf, hexRgb: hexRgb, px2chars: px2chars, chars2px: chars2px, BUILTIN_NF: BUILTIN_NF, BUILTIN_ID: BUILTIN_ID, DEF_COL: DEF_COL, DEF_ROW: DEF_ROW, round: round, THEME: THEME } };
if (typeof module !== 'undefined' && module.exports) module.exports = root.WizSheetFormats;
})(typeof window !== 'undefined' ? window : globalThis);
