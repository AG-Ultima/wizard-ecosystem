/* Wizard Slides file formats: .pptx and .odp (own writers/readers). Deck model:
   {v:1,w:1280,h:720,slides:[{bg:'#hex',notes:'',els:[{id,k:'text'|'shape'|'image',shape,x,y,w,h,rot,fill,ln,lw,text:{paras:[{al,bullet,runs:[{t,b,i,u,s,c,sz,f}]}]},f,sz,c,b,i,u,al,va,ls,pad,src}]}]} */
(function (root) {
'use strict';
var JSZipRef = root.JSZip || (typeof require !== 'undefined' ? require('jszip') : null);
var DP = root.DOMParser || (typeof require !== 'undefined' ? new (require('jsdom').JSDOM)('').window.DOMParser : null);
var E = 9525;
function xs(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ''); }
function xml(t) { var d = new DP().parseFromString(t, 'application/xml'); if (d.getElementsByTagName('parsererror').length) throw new Error('This file has damaged XML.'); return d; }
function kids(el, name) { var o = []; if (!el) return o; for (var c = el.firstChild; c; c = c.nextSibling) if (c.nodeType === 1 && (!name || c.localName === name)) o.push(c); return o; }
function kid(el, name) { return kids(el, name)[0] || null; }
function at(el, n) { return el ? (el.getAttribute(n) === null ? '' : el.getAttribute(n)) : ''; }
function deep(el, name) { return Array.prototype.slice.call(el.getElementsByTagNameNS('*', name)); }
function hex6(c, d) { var m = /^#?([0-9a-f]{6})$/i.exec(String(c || '')); if (m) return m[1].toUpperCase(); m = /^#?([0-9a-f]{3})$/i.exec(String(c || '')); if (m) return m[1].replace(/./g, '$&$&').toUpperCase(); return d || '000000'; }
function rnd(n) { return Math.round(n); }
function b64bytes(src) { var m = /^data:([^;,]+)(;base64)?,(.*)$/s.exec(src || ''); if (!m) return null; var bin; if (m[2]) { bin = typeof atob === 'function' ? atob(m[3]) : Buffer.from(m[3], 'base64').toString('binary'); } else bin = decodeURIComponent(m[3]); var u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return { mime: m[1], bytes: u }; }
function extOf(mime) { return /png/.test(mime) ? 'png' : /jpe?g/.test(mime) ? 'jpeg' : /gif/.test(mime) ? 'gif' : /svg/.test(mime) ? 'svg' : /webp/.test(mime) ? 'webp' : 'png'; }
var DEF = { f: 'Arial', sz: 18, c: '#000000', al: 'l', va: 't' };
function eff(el, r, k) { return r && r[k] !== undefined && r[k] !== null ? r[k] : (el[k] !== undefined && el[k] !== null ? el[k] : DEF[k]); }
function newId() { return 'e' + Math.random().toString(36).slice(2, 9); }
var PRST = { rect: 'rect', round: 'roundRect', ellipse: 'ellipse', triangle: 'triangle', diamond: 'diamond', star: 'star5', arrow: 'rightArrow', hexagon: 'hexagon', speech: 'wedgeRoundRectCallout', line: 'line', heart: 'heart' };
var PRST_BACK = {}; Object.keys(PRST).forEach(function (k) { PRST_BACK[PRST[k]] = k; }); PRST_BACK.flowChartProcess = 'rect'; PRST_BACK.snip1Rect = 'rect'; PRST_BACK.leftArrow = 'arrow'; PRST_BACK.rtTriangle = 'triangle'; PRST_BACK.flowChartDecision = 'diamond'; PRST_BACK.star4 = 'star'; PRST_BACK.star6 = 'star'; PRST_BACK.octagon = 'hexagon'; PRST_BACK.pentagon = 'hexagon'; PRST_BACK.straightConnector1 = 'line'; PRST_BACK.oval = 'ellipse'; PRST_BACK.flowChartTerminator = 'round';

/* ================= PPTX WRITE ================= */
var NSP = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
var HDR = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
function runXml(el, r) {
  var sz = Math.round(eff(el, r, 'sz') * 100), b = eff(el, r, 'b'), i = eff(el, r, 'i'), u = eff(el, r, 'u'), s = eff(el, r, 's'), f = eff(el, r, 'f');
  return '<a:rPr lang="en-US" sz="' + sz + '"' + (b ? ' b="1"' : '') + (i ? ' i="1"' : '') + (u ? ' u="sng"' : '') + (s ? ' strike="sngStrike"' : '') + ' dirty="0"><a:solidFill><a:srgbClr val="' + hex6(eff(el, r, 'c')) + '"/></a:solidFill><a:latin typeface="' + xs(f) + '"/><a:cs typeface="' + xs(f) + '"/></a:rPr>';
}
function txBody(el, tag) {
  var t = el.text && el.text.paras && el.text.paras.length ? el.text.paras : [{ runs: [] }], va = el.va === 'm' ? 'ctr' : el.va === 'b' ? 'b' : 't', pad = el.pad === undefined ? 10 : el.pad, P = Math.round(pad * E);
  var body = '<' + tag + '><a:bodyPr wrap="square" lIns="' + P + '" tIns="' + Math.round(P / 2) + '" rIns="' + P + '" bIns="' + Math.round(P / 2) + '" rtlCol="0" anchor="' + va + '"><a:noAutofit/></a:bodyPr><a:lstStyle/>';
  t.forEach(function (p) {
    var al = p.al || el.al || 'l', lvl = p.lvl || 0, bullet = p.bullet, ind = 36 * E / 0.75 * 0 + 342900;
    body += '<a:p><a:pPr algn="' + ({ l: 'l', c: 'ctr', r: 'r', j: 'just' }[al] || 'l') + '"' + (bullet ? ' marL="' + (342900 + lvl * 342900) + '" indent="-342900"' : (lvl ? ' marL="' + lvl * 342900 + '"' : '')) + '>' + (el.ls && el.ls !== 1 ? '<a:lnSpc><a:spcPct val="' + Math.round(el.ls * 100000) + '"/></a:lnSpc>' : '') + (el.ps ? '<a:spcAft><a:spcPts val="' + Math.round(el.ps * 75) + '"/></a:spcAft>' : '') + (bullet ? '<a:buFont typeface="Arial"/><a:buChar char="' + (bullet === 'num' ? '•' : '•') + '"/>' : '<a:buNone/>') + '</a:pPr>';
    var runs = p.runs || [];
    runs.forEach(function (r) { if (r.t === '\n') { body += '<a:br>' + runXml(el, r) + '</a:br>'; } else if (r.t !== '') body += '<a:r>' + runXml(el, r) + '<a:t>' + xs(r.t) + '</a:t></a:r>'; });
    body += '<a:endParaRPr lang="en-US" sz="' + Math.round(eff(el, runs[runs.length - 1], 'sz') * 100) + '" dirty="0"/></a:p>';
  });
  return body + '</' + tag + '>';
}
function fillXml(c, op) { if (!c) return '<a:noFill/>'; return '<a:solidFill><a:srgbClr val="' + hex6(c) + '">' + (op !== undefined && op < 1 ? '<a:alpha val="' + Math.round(op * 100000) + '"/>' : '') + '</a:srgbClr></a:solidFill>'; }
function lnXml(el) { if (!el.ln || !(el.lw > 0)) return '<a:ln><a:noFill/></a:ln>'; return '<a:ln w="' + Math.round(el.lw * E) + '"><a:solidFill><a:srgbClr val="' + hex6(el.ln) + '"/></a:solidFill>' + (el.dash ? '<a:prstDash val="dash"/>' : '') + (el.shape === 'line' && el.arrowEnd ? '<a:tailEnd type="triangle"/>' : '') + '</a:ln>'; }
function xfrm(el) { var fl = (el.flipH ? ' flipH="1"' : '') + (el.flipV ? ' flipV="1"' : ''); return '<a:xfrm' + (el.rot ? ' rot="' + Math.round(el.rot * 60000) + '"' : '') + fl + '><a:off x="' + rnd(el.x * E) + '" y="' + rnd(el.y * E) + '"/><a:ext cx="' + Math.max(0, rnd(el.w * E)) + '" cy="' + Math.max(0, rnd(el.h * E)) + '"/></a:xfrm>'; }

var TR_MOVE = { l: 'l', r: 'r', t: 'd', b: 'u' }, TR_FROM = { l: 'l', r: 'r', d: 't', u: 'b' };
function trXml(t) {
  if (!t || !t.t || t.t === 'none') return ''; var dur = t.dur || 700, spd = dur <= 500 ? 'fast' : dur <= 1000 ? 'med' : 'slow', d = TR_MOVE[t.dir || 'r'] || 'l', inner = t.t === 'push' ? '<p:push dir="' + d + '"/>' : t.t === 'wipe' ? '<p:wipe dir="' + d + '"/>' : t.t === 'cover' ? '<p:cover dir="' + d + '"/>' : t.t === 'zoom' ? '<p:zoom dir="in"/>' : '<p:fade/>';
  return '<p:transition spd="' + spd + '">' + inner + '</p:transition>';
}
var FLY_SUB = { t: 1, r: 2, b: 4, l: 8 }, WIPE_F = { t: 'up', r: 'right', b: 'down', l: 'left' };
function animXml(sl, spids) {
  var list = (sl.els || []).filter(function (e) { return e.anim && e.anim.t && e.anim.t !== 'none' && spids[e.id]; }); if (!list.length) return { timing: '', bld: '' };
  var cid = 3, steps = [], bld = '';
  list.forEach(function (e) {
    var st = e.anim.st || 'click', dur = e.anim.dur || 500, step = steps[steps.length - 1], eff = { el: e, dur: dur, node: 'clickEffect' };
    if (st === 'click' || !step) { step = { auto: st !== 'click', inners: [], end: 0 }; steps.push(step); eff.node = st === 'click' ? 'clickEffect' : st === 'with' ? 'withEffect' : 'afterEffect'; step.inners.push({ delay: 0, effs: [eff] }); step.end = dur; }
    else if (st === 'with') { eff.node = 'withEffect'; var li = step.inners[step.inners.length - 1]; li.effs.push(eff); step.end = Math.max(step.end, li.delay + dur); }
    else { eff.node = 'afterEffect'; step.inners.push({ delay: step.end, effs: [eff] }); step.end += dur; }
  });
  function tgt(spid) { return '<p:tgtEl><p:spTgt spid="' + spid + '"/></p:tgtEl>'; }
  function anim(spid, attr, from, to, dur) { return '<p:anim calcmode="lin" valueType="num"><p:cBhvr additive="base"><p:cTn id="' + (cid++) + '" dur="' + dur + '" fill="hold"/>' + tgt(spid) + '<p:attrNameLst><p:attrName>' + attr + '</p:attrName></p:attrNameLst></p:cBhvr><p:tavLst><p:tav tm="0"><p:val><p:strVal val="' + from + '"/></p:val></p:tav><p:tav tm="100000"><p:val><p:strVal val="' + to + '"/></p:val></p:tav></p:tavLst></p:anim>'; }
  function fx(spid, filter, dur) { return '<p:animEffect transition="in" filter="' + filter + '"><p:cBhvr><p:cTn id="' + (cid++) + '" dur="' + dur + '"/>' + tgt(spid) + '</p:cBhvr></p:animEffect>'; }
  function effXml(f) {
    var a = f.el.anim, spid = spids[f.el.id], t = a.t, dir = a.dir || 'l', pid = t === 'appear' ? 1 : t === 'fly' ? 2 : t === 'zoom' ? 53 : t === 'wipe' ? 22 : 10, sub = t === 'fly' || t === 'wipe' ? (FLY_SUB[dir] || 8) : t === 'zoom' ? 16 : 0;
    var id = cid++, out = '<p:par><p:cTn id="' + id + '" presetID="' + pid + '" presetClass="entr" presetSubtype="' + sub + '" fill="hold" grpId="0" nodeType="' + f.node + '"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>';
    out += '<p:set><p:cBhvr><p:cTn id="' + (cid++) + '" dur="1" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn>' + tgt(spid) + '<p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="visible"/></p:to></p:set>';
    if (t === 'fade') out += fx(spid, 'fade', f.dur);
    else if (t === 'wipe') out += fx(spid, 'wipe(' + (WIPE_F[dir] || 'left') + ')', f.dur);
    else if (t === 'zoom') out += anim(spid, 'ppt_w', '0', '#ppt_w', f.dur) + anim(spid, 'ppt_h', '0', '#ppt_h', f.dur) + fx(spid, 'fade', f.dur);
    else if (t === 'fly') { var fxv = dir === 'l' ? '0-#ppt_w/2' : dir === 'r' ? '1+#ppt_w/2' : '#ppt_x', fyv = dir === 't' ? '0-#ppt_h/2' : dir === 'b' ? '1+#ppt_h/2' : '#ppt_y'; out += anim(spid, 'ppt_x', fxv, '#ppt_x', f.dur) + anim(spid, 'ppt_y', fyv, '#ppt_y', f.dur); }
    return out + '</p:childTnLst></p:cTn></p:par>';
  }
  var body = '';
  steps.forEach(function (stp) {
    var oid = cid++, o = '<p:par><p:cTn id="' + oid + '" fill="hold"><p:stCondLst><p:cond delay="indefinite"/>' + (stp.auto ? '<p:cond evt="onBegin" delay="0"><p:tn val="2"/></p:cond>' : '') + '</p:stCondLst><p:childTnLst>';
    stp.inners.forEach(function (inn) { var iid = cid++; o += '<p:par><p:cTn id="' + iid + '" fill="hold"><p:stCondLst><p:cond delay="' + inn.delay + '"/></p:stCondLst><p:childTnLst>' + inn.effs.map(effXml).join('') + '</p:childTnLst></p:cTn></p:par>'; });
    body += o + '</p:childTnLst></p:cTn></p:par>';
  });
  list.forEach(function (e) { if (e.k !== 'image' && e.shape !== 'line') bld += '<p:bldP spid="' + spids[e.id] + '" grpId="0"' + (e.k !== 'text' || e.fill ? ' animBg="1"' : '') + '/>'; });
  var timing = '<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst><p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>' + body + '</p:childTnLst></p:cTn><p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst><p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq></p:childTnLst></p:cTn></p:par></p:tnLst>' + (bld ? '<p:bldLst>' + bld + '</p:bldLst>' : '') + '</p:timing>';
  return { timing: timing };
}

function readAnim(sd, slide, warn) {
  var tr = deep(sd, 'transition')[0];
  if (tr) {
    var k = kids(tr)[0], nm = k ? k.localName : '', spd = at(tr, 'spd') || 'med', dur = spd === 'fast' ? 400 : spd === 'slow' ? 1200 : 700, dd = k ? (at(k, 'dir') || 'l') : 'l', from = TR_FROM[dd] || 'r';
    var map = { fade: 'fade', push: 'push', pull: 'push', wipe: 'wipe', cover: 'cover', uncover: 'cover', zoom: 'zoom', split: 'wipe', dissolve: 'fade', random: 'fade' };
    if (nm && map[nm]) slide.trans = { t: map[nm], dir: nm === 'fade' || nm === 'zoom' ? 'r' : from, dur: dur }; else if (nm) { slide.trans = { t: 'fade', dir: 'r', dur: dur }; warn['Some slide transitions were turned into fades.'] = 1; }
  }
  var tm = deep(sd, 'timing')[0]; if (!tm) return; var bySp = {}; slide.els.forEach(function (e) { if (e._spid) bySp[e._spid] = e; });
  deep(tm, 'cTn').forEach(function (c) {
    var pc = at(c, 'presetClass'); if (!pc) return; if (pc !== 'entr') { warn['Exit and emphasis animations are not kept.'] = 1; return; }
    var sp = deep(c, 'spTgt')[0]; if (!sp) return; var el = bySp[at(sp, 'spid')]; if (!el || el.anim) return;
    var pid = +at(c, 'presetID'), sub = +at(c, 'presetSubtype'), nt = at(c, 'nodeType'), dir = sub === 1 ? 't' : sub === 2 ? 'r' : sub === 4 ? 'b' : 'l', t = pid === 1 ? 'appear' : pid === 10 ? 'fade' : pid === 2 ? 'fly' : pid === 53 || pid === 16 ? 'zoom' : pid === 22 ? 'wipe' : 'fade';
    if ([1, 10, 2, 53, 16, 22].indexOf(pid) < 0) warn['Some animations were turned into simple fades.'] = 1;
    var dur = 500; deep(c, 'cTn').forEach(function (x) { var d = at(x, 'dur'); if (x !== c && d && /^\d+$/.test(d) && +d > 1 && dur === 500) dur = Math.min(5000, Math.max(100, +d)); });
    el.anim = { t: t, dir: t === 'fly' || t === 'wipe' ? dir : 'l', st: nt === 'withEffect' ? 'with' : nt === 'afterEffect' ? 'after' : 'click', dur: t === 'appear' ? 500 : dur };
  });
}
function writePptx(deck) {
  var Z = new JSZipRef(), media = 0, slideN = deck.slides.length, ct = [], W = deck.w || 1280, H = deck.h || 720;
  var hasNotes = deck.slides.some(function (s) { return s.notes && String(s.notes).trim(); });
  Z.file('_rels/.rels', HDR + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>');
  Z.file('docProps/core.xml', HDR + '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>' + xs(deck.title || 'Presentation') + '</dc:title><dc:creator>Wizard Slides</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">' + new Date().toISOString().replace(/\.\d+Z$/, 'Z') + '</dcterms:created></cp:coreProperties>');
  var themeXml = function (n) { return HDR + '<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Wizard ' + n + '"><a:themeElements><a:clrScheme name="Wizard"><a:dk1><a:srgbClr val="000000"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="2D2547"/></a:dk2><a:lt2><a:srgbClr val="F3E6B8"/></a:lt2><a:accent1><a:srgbClr val="C9A84C"/></a:accent1><a:accent2><a:srgbClr val="6C8EF5"/></a:accent2><a:accent3><a:srgbClr val="E0735C"/></a:accent3><a:accent4><a:srgbClr val="5CB88A"/></a:accent4><a:accent5><a:srgbClr val="B07CD6"/></a:accent5><a:accent6><a:srgbClr val="4CC2D1"/></a:accent6><a:hlink><a:srgbClr val="0563C1"/></a:hlink><a:folHlink><a:srgbClr val="954F72"/></a:folHlink></a:clrScheme><a:fontScheme name="Wizard"><a:majorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="Office"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="12700"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>'; };
  Z.file('ppt/theme/theme1.xml', themeXml(1));
  var emptyTree = '<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree>';
  Z.file('ppt/slideMasters/slideMaster1.xml', HDR + '<p:sldMaster ' + NSP + '><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg>' + emptyTree + '</p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle><a:lvl1pPr><a:defRPr sz="4400"/></a:lvl1pPr></p:titleStyle><p:bodyStyle><a:lvl1pPr><a:defRPr sz="1800"/></a:lvl1pPr></p:bodyStyle><p:otherStyle><a:lvl1pPr><a:defRPr sz="1800"/></a:lvl1pPr></p:otherStyle></p:txStyles></p:sldMaster>');
  Z.file('ppt/slideMasters/_rels/slideMaster1.xml.rels', HDR + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/></Relationships>');
  Z.file('ppt/slideLayouts/slideLayout1.xml', HDR + '<p:sldLayout ' + NSP + ' type="blank" preserve="1"><p:cSld name="Blank">' + emptyTree + '</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>');
  Z.file('ppt/slideLayouts/_rels/slideLayout1.xml.rels', HDR + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/></Relationships>');
  if (hasNotes) {
    Z.file('ppt/theme/theme2.xml', themeXml(2));
    Z.file('ppt/notesMasters/notesMaster1.xml', HDR + '<p:notesMaster ' + NSP + '><p:cSld>' + emptyTree.replace('</p:grpSpPr></p:spTree>', '</p:grpSpPr><p:sp><p:nvSpPr><p:cNvPr id="2" name="Notes Placeholder 1"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="685800" y="4400550"/><a:ext cx="5486400" cy="3600450"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="en-US"/></a:p></p:txBody></p:sp></p:spTree>') + '</p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/></p:notesMaster>');
    Z.file('ppt/notesMasters/_rels/notesMaster1.xml.rels', HDR + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme2.xml"/></Relationships>');
  }
  deck.slides.forEach(function (sl, si) {
    var n = si + 1, rels = '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>', rid = 1, tree = '', id = 1, spids = {};
    (sl.els || []).forEach(function (el) {
      id++; spids[el.id] = id;
      if (el.k === 'image') {
        var img = b64bytes(el.src); if (!img) { delete spids[el.id]; return; } media++; var ext = extOf(img.mime); Z.file('ppt/media/image' + media + '.' + ext, img.bytes); rid++; rels += '<Relationship Id="rId' + rid + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image' + media + '.' + ext + '"/>';
        tree += '<p:pic><p:nvPicPr><p:cNvPr id="' + id + '" name="Picture ' + id + '" descr="' + xs(el.alt || '') + '"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId' + rid + '"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>' + xfrm(el) + '<a:prstGeom prst="' + (el.shape === 'ellipse' ? 'ellipse' : el.shape === 'round' ? 'roundRect' : 'rect') + '"><a:avLst/></a:prstGeom>' + (el.ln && el.lw ? lnXml(el) : '') + '</p:spPr></p:pic>';
      } else if (el.shape === 'line') {
        tree += '<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="' + id + '" name="Line ' + id + '"/><p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr><p:spPr>' + xfrm(el) + '<a:prstGeom prst="line"><a:avLst/></a:prstGeom>' + lnXml(Object.assign({}, el, { lw: el.lw || 3, ln: el.ln || '#000000' })) + '</p:spPr></p:cxnSp>';
      } else {
        var prst = PRST[el.shape] || 'rect', isText = el.k === 'text' && !el.fill && !(el.ln && el.lw);
        tree += '<p:sp><p:nvSpPr><p:cNvPr id="' + id + '" name="' + (isText ? 'TextBox ' : 'Shape ') + id + '"/><p:cNvSpPr' + (isText ? ' txBox="1"' : '') + '/><p:nvPr/></p:nvSpPr><p:spPr>' + xfrm(el) + '<a:prstGeom prst="' + prst + '"><a:avLst/></a:prstGeom>' + fillXml(el.fill, el.op) + lnXml(el) + '</p:spPr>' + txBody(el, 'p:txBody') + '</p:sp>';
      }
    });
    var bg = sl.bg ? '<p:bg><p:bgPr><a:solidFill><a:srgbClr val="' + hex6(sl.bg, 'FFFFFF') + '"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>' : '';
    Z.file('ppt/slides/slide' + n + '.xml', HDR + '<p:sld ' + NSP + '><p:cSld>' + bg + '<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>' + tree + '</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>' + trXml(sl.trans) + animXml(sl, spids).timing + '</p:sld>');
    var notes = sl.notes && String(sl.notes).trim();
    if (notes) {
      rid++; rels += '<Relationship Id="rId' + rid + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide' + n + '.xml"/>';
      Z.file('ppt/notesSlides/notesSlide' + n + '.xml', HDR + '<p:notes ' + NSP + '><p:cSld>' + emptyTree.replace('</p:grpSpPr></p:spTree>', '</p:grpSpPr><p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image Placeholder 1"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr><p:spPr/></p:sp><p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes Placeholder 2"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>' + String(notes).split(/\r?\n/).map(function (l) { return '<a:p><a:r><a:rPr lang="en-US" dirty="0"/><a:t>' + xs(l) + '</a:t></a:r></a:p>'; }).join('') + '</p:txBody></p:sp></p:spTree>') + '</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>');
      Z.file('ppt/notesSlides/_rels/notesSlide' + n + '.xml.rels', HDR + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesMaster" Target="../notesMasters/notesMaster1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="../slides/slide' + n + '.xml"/></Relationships>');
      ct.push('<Override PartName="/ppt/notesSlides/notesSlide' + n + '.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml"/>');
    }
    Z.file('ppt/slides/_rels/slide' + n + '.xml.rels', HDR + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + rels + '</Relationships>');
    ct.push('<Override PartName="/ppt/slides/slide' + n + '.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>');
  });
  var prels = '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>', sldIds = '';
  deck.slides.forEach(function (s, i) { prels += '<Relationship Id="rId' + (i + 2) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide' + (i + 1) + '.xml"/>'; sldIds += '<p:sldId id="' + (256 + i) + '" r:id="rId' + (i + 2) + '"/>'; });
  var nmId = '';
  if (hasNotes) { prels += '<Relationship Id="rId' + (slideN + 2) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesMaster" Target="notesMasters/notesMaster1.xml"/>'; nmId = '<p:notesMasterIdLst><p:notesMasterId r:id="rId' + (slideN + 2) + '"/></p:notesMasterIdLst>'; }
  Z.file('ppt/presentation.xml', HDR + '<p:presentation ' + NSP + ' saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>' + nmId + '<p:sldIdLst>' + sldIds + '</p:sldIdLst><p:sldSz cx="' + rnd(W * E) + '" cy="' + rnd(H * E) + '"/><p:notesSz cx="6858000" cy="9144000"/><p:defaultTextStyle><a:defPPr><a:defRPr lang="en-US"/></a:defPPr></p:defaultTextStyle></p:presentation>');
  Z.file('ppt/_rels/presentation.xml.rels', HDR + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + prels + '</Relationships>');
  var exts = {}; Z.forEach && Z.forEach(function (p) { var m = /\.(png|jpeg|gif|svg|webp)$/.exec(p); if (m) exts[m[1]] = 1; });
  var defs = '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' + Object.keys(exts).map(function (e) { return '<Default Extension="' + e + '" ContentType="image/' + (e === 'svg' ? 'svg+xml' : e) + '"/>'; }).join('');
  Z.file('[Content_Types].xml', HDR + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' + defs + '<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>' + (hasNotes ? '<Override PartName="/ppt/theme/theme2.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/><Override PartName="/ppt/notesMasters/notesMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesMaster+xml"/>' : '') + ct.join('') + '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>');
  return Z.generateAsync({ type: 'uint8array', compression: 'DEFLATE', mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' });
}
/* ================= PPTX READ ================= */
var SCHEME = { tx1: 'dk1', bg1: 'lt1', tx2: 'dk2', bg2: 'lt2' };
function hsl(hex) { var r = parseInt(hex.substr(0, 2), 16) / 255, g = parseInt(hex.substr(2, 2), 16) / 255, b = parseInt(hex.substr(4, 2), 16) / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), h = 0, s = 0, l = (mx + mn) / 2; if (mx !== mn) { var d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6; } return [h, s, l]; }
function unhsl(h, s, l) { function f(p, q, t) { if (t < 0) t += 1; if (t > 1) t -= 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; } var r, g, b; if (!s) r = g = b = l; else { var q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q; r = f(p, q, h + 1 / 3); g = f(p, q, h); b = f(p, q, h - 1 / 3); } return [r, g, b].map(function (v) { var x = Math.max(0, Math.min(255, Math.round(v * 255))).toString(16); return x.length < 2 ? '0' + x : x; }).join(''); }
function pcolor(el, theme) {
  if (!el) return null; var c = kids(el)[0]; if (!c) return null, base = null; var base = null, n = c.localName;
  if (n === 'srgbClr') base = hex6(at(c, 'val')); else if (n === 'sysClr') base = hex6(at(c, 'lastClr') || '000000'); else if (n === 'schemeClr') { var v = at(c, 'val'); base = (theme && theme[SCHEME[v] || v]) || ({ dk1: '000000', lt1: 'FFFFFF', dk2: '44546A', lt2: 'E7E6E6' }[SCHEME[v] || v]) || '808080'; } else if (n === 'prstClr') base = { black: '000000', white: 'FFFFFF', red: 'FF0000', blue: '0000FF', green: '008000', yellow: 'FFFF00' }[at(c, 'val')] || '000000'; else return null;
  var mods = kids(c); if (mods.length) { var H = hsl(base), a = 1; mods.forEach(function (m) { var v = (+at(m, 'val')) / 100000; if (m.localName === 'lumMod') H[2] *= v; else if (m.localName === 'lumOff') H[2] += v; else if (m.localName === 'tint') H[2] = H[2] + (1 - H[2]) * (1 - v); else if (m.localName === 'shade') H[2] *= v; else if (m.localName === 'satMod') H[1] *= v; }); H[2] = Math.max(0, Math.min(1, H[2])); H[1] = Math.max(0, Math.min(1, H[1])); base = unhsl(H[0], H[1], H[2]).toUpperCase(); }
  return '#' + base.toLowerCase();
}
function fillOf(spPr, theme) { if (!spPr) return undefined; if (kid(spPr, 'noFill')) return null; var sf = kid(spPr, 'solidFill'); if (sf) return pcolor(sf, theme); var gf = kid(spPr, 'gradFill'); if (gf) { var gs = kid(kid(gf, 'gsLst'), 'gs'); return gs ? pcolor(gs, theme) : undefined; } return undefined; }
function readPptx(zip) {
  var warn = {}, get = function (p) { var f = zip.file(p); return f ? f.async('string') : Promise.resolve(null); }, getRels = function (p) { return get(p.replace(/[^\/]*$/, '_rels/') + p.replace(/^.*\//, '') + '.rels').then(function (t) { var m = {}; if (t) kids(xml(t).documentElement, 'Relationship').forEach(function (r) { m[at(r, 'Id')] = { type: at(r, 'Type'), target: at(r, 'Target') }; }); return m; }); };
  function res(dir, t) { if (/^\//.test(t)) return t.slice(1); var out = []; (dir + t).split('/').forEach(function (x) { if (x === '..') out.pop(); else if (x && x !== '.') out.push(x); }); return out.join('/'); }
  return get('ppt/presentation.xml').then(function (px) {
    if (!px) throw new Error('This does not look like a PowerPoint file.');
    var pd = xml(px).documentElement, sz = kid(pd, 'sldSz'), deck = { v: 1, w: Math.round((+at(sz, 'cx') || 12192000) / E), h: Math.round((+at(sz, 'cy') || 6858000) / E), slides: [] };
    return getRels('ppt/presentation.xml').then(function (prels) {
      var masterRid = kids(kid(pd, 'sldMasterIdLst'), 'sldMasterId')[0], mrel = masterRid && prels[masterRid.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id')], mPath = mrel ? res('ppt/', mrel.target) : null;
      return Promise.all([mPath ? get(mPath) : null, mPath ? getRels(mPath) : {}]).then(function (mm) {
        var master = mm[0] ? xml(mm[0]).documentElement : null, mrels = mm[1] || {}, themeP = null; Object.keys(mrels).forEach(function (k) { if (/\/theme$/.test(mrels[k].type)) themeP = res(mPath.replace(/[^\/]*$/, ''), mrels[k].target); });
        return get(themeP || 'ppt/theme/theme1.xml').then(function (tx) {
          var theme = {}, fonts = { major: 'Arial', minor: 'Arial' };
          if (tx) { var td = xml(tx).documentElement, cs = deep(td, 'clrScheme')[0]; if (cs) kids(cs).forEach(function (c) { var cc = kids(c)[0]; if (cc) theme[c.localName] = hex6(at(cc, 'val') || at(cc, 'lastClr')); }); var mj = deep(td, 'majorFont')[0], mn = deep(td, 'minorFont')[0]; if (mj && kid(mj, 'latin')) fonts.major = at(kid(mj, 'latin'), 'typeface') || 'Arial'; if (mn && kid(mn, 'latin')) fonts.minor = at(kid(mn, 'latin'), 'typeface') || 'Arial'; }
          var ids = kids(kid(pd, 'sldIdLst'), 'sldId'), paths = ids.map(function (i) { var r = prels[i.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id')]; return r ? res('ppt/', r.target) : null; }).filter(Boolean);
          var masterBg = null; if (master) { var mb = deep(master, 'bg')[0]; if (mb) masterBg = fillOf(kid(mb, 'bgPr'), theme); }
          var chain = Promise.resolve();
          paths.forEach(function (sp) { chain = chain.then(function () { return readSlide(sp); }).then(function (s) { deck.slides.push(s); }); });
          return chain.then(function () { if (!deck.slides.length) deck.slides.push({ bg: '#ffffff', notes: '', els: [] }); deck.warnings = Object.keys(warn); return deck; });
          function phLookup(layoutDoc, type, idx) { var found = null;[layoutDoc, master].forEach(function (doc) { if (found || !doc) return; deep(doc, 'sp').forEach(function (sp) { if (found) return; var ph = deep(sp, 'ph')[0]; if (!ph) return; var xf = deep(sp, 'xfrm')[0]; if (!xf) return; var t2 = at(ph, 'type') || 'body', i2 = at(ph, 'idx'); if ((idx !== '' && i2 === idx) || (idx === '' && t2 === type) || (t2 === type && type !== 'body')) { var of = kid(xf, 'off'), ex = kid(xf, 'ext'); found = { x: +at(of, 'x') / E, y: +at(of, 'y') / E, w: +at(ex, 'cx') / E, h: +at(ex, 'cy') / E, doc: doc, sp: sp }; } }); }); return found; }
          function readSlide(path) {
            return Promise.all([get(path), getRels(path)]).then(function (p) {
              var sd = xml(p[0]).documentElement, rels = p[1], dir = path.replace(/[^\/]*$/, ''), layoutP = null, notesP = null;
              Object.keys(rels).forEach(function (k) { if (/\/slideLayout$/.test(rels[k].type)) layoutP = res(dir, rels[k].target); if (/\/notesSlide$/.test(rels[k].type)) notesP = res(dir, rels[k].target); });
              return Promise.all([layoutP ? get(layoutP) : null, notesP ? get(notesP) : null]).then(function (q) {
                var layout = q[0] ? xml(q[0]).documentElement : null, slide = { bg: null, notes: '', els: [] };
                var bg = deep(sd, 'bg')[0]; if (bg) slide.bg = fillOf(kid(bg, 'bgPr'), theme); if (!slide.bg && layout) { var lb = deep(layout, 'bg')[0]; if (lb) slide.bg = fillOf(kid(lb, 'bgPr'), theme); } if (!slide.bg) slide.bg = masterBg || '#ffffff';
                if (q[1]) { var nd = xml(q[1]).documentElement; deep(nd, 'sp').forEach(function (sp) { var ph = deep(sp, 'ph')[0]; if (ph && at(ph, 'type') === 'body') slide.notes = deep(sp, 'p').map(function (pp) { return deep(pp, 't').map(function (t) { return t.textContent; }).join(''); }).join('\n').trim(); }); }
                var tree = deep(sd, 'spTree')[0], imgJobs = [];
                function walk(parent, T) {
                  kids(parent).forEach(function (n) {
                    var nm = n.localName;
                    if (nm === 'sp' || nm === 'cxnSp' || nm === 'pic') { var n0 = slide.els.length; if (nm === 'pic') pic(n, T); else shape(n, T); if (slide.els.length > n0) { var cn = deep(n, 'cNvPr')[0]; if (cn) slide.els[n0]._spid = at(cn, 'id'); } } else if (nm === 'grpSp') { var gx = kid(kid(n, 'grpSpPr'), 'xfrm'); var T2 = T; if (gx) { var off = kid(gx, 'off'), ext = kid(gx, 'ext'), co = kid(gx, 'chOff'), ce = kid(gx, 'chExt'), sx = (+at(ext, 'cx')) / ((+at(ce, 'cx')) || 1), sy = (+at(ext, 'cy')) / ((+at(ce, 'cy')) || 1); T2 = { ox: T.ox + (+at(off, 'x') - (+at(co, 'x')) * sx * 1) * T.sx / 1, oy: T.oy + (+at(off, 'y') - (+at(co, 'y')) * sy) * T.sy, sx: T.sx * sx, sy: T.sy * sy }; T2.ox = T.ox + (+at(off, 'x')) * T.sx - (+at(co, 'x')) * sx * T.sx; T2.oy = T.oy + (+at(off, 'y')) * T.sy - (+at(co, 'y')) * sy * T.sy; } walk(n, T2); }
                    else if (nm === 'graphicFrame') warn['Tables, charts and SmartArt are not shown yet.'] = 1;
                  });
                }
                function geom(n, T, phType, phIdx) {
                  var xf = deep(n, 'xfrm')[0], g; if (xf && xf.parentNode && /spPr|grpSpPr/.test(xf.parentNode.localName)) { var of = kid(xf, 'off'), ex = kid(xf, 'ext'); g = { x: (T.ox + (+at(of, 'x')) * T.sx) / E, y: (T.oy + (+at(of, 'y')) * T.sy) / E, w: (+at(ex, 'cx')) * T.sx / E, h: (+at(ex, 'cy')) * T.sy / E, rot: (+at(xf, 'rot') || 0) / 60000, flipH: at(xf, 'flipH') === '1', flipV: at(xf, 'flipV') === '1' }; }
                  else if (phType !== null) { var l = phLookup(layout, phType, phIdx); if (l) g = { x: l.x, y: l.y, w: l.w, h: l.h, rot: 0 }; } return g;
                }
                function inheritSz(n, phType, lvl) { var def = phType === 'title' || phType === 'ctrTitle' ? 44 : phType === 'subTitle' ? 24 : phType === 'body' || phType === 'obj' ? 24 : 18; var l = phLookup(layout, phType === 'ctrTitle' ? 'ctrTitle' : phType, ''); if (l && l.sp) { var d = deep(l.sp, 'defRPr')[0]; if (d && at(d, 'sz')) return +at(d, 'sz') / 100; } if (master && phType) { var tt = deep(master, phType === 'title' || phType === 'ctrTitle' ? 'titleStyle' : 'bodyStyle')[0]; var dd = tt && deep(tt, 'defRPr')[0]; if (dd && at(dd, 'sz')) return +at(dd, 'sz') / 100; } return def; }
                function shape(n, T) {
                  var spPr = kid(n, 'spPr'), ph = deep(kid(n, 'nvSpPr') || n, 'ph')[0], phType = ph ? (at(ph, 'type') || 'body') : null, g = geom(n, T, phType, ph ? at(ph, 'idx') : ''); if (!g) return;
                  var pg = spPr && kid(spPr, 'prstGeom'), prst = pg ? at(pg, 'prst') : 'rect', shapeName = PRST_BACK[prst] || 'rect'; if (pg && !PRST_BACK[prst] && prst !== 'rect') warn['Some shapes were simplified to rectangles.'] = 1;
                  var el = { id: newId(), k: 'shape', shape: shapeName, x: g.x, y: g.y, w: g.w, h: g.h, rot: g.rot || 0, flipH: g.flipH, flipV: g.flipV };
                  var st = kid(n, 'style'), fill = fillOf(spPr, theme); if (fill === undefined && st && kid(st, 'fillRef')) fill = pcolor(kid(st, 'fillRef'), theme); el.fill = fill || null;
                  var ln = spPr && kid(spPr, 'ln'); if (ln && !kid(ln, 'noFill')) { var lc = pcolor(kid(ln, 'solidFill'), theme) || (st && kid(st, 'lnRef') ? pcolor(kid(st, 'lnRef'), theme) : null); if (lc) { el.ln = lc; el.lw = (+at(ln, 'w') || 12700) / E; } if (kid(ln, 'prstDash')) el.dash = true; if (kid(ln, 'tailEnd') && at(kid(ln, 'tailEnd'), 'type') !== 'none') el.arrowEnd = true; } else if (!ln && st && kid(st, 'lnRef') && nm0(n) === 'cxnSp') { el.ln = pcolor(kid(st, 'lnRef'), theme) || '#000000'; el.lw = 2; }
                  if (nm0(n) === 'cxnSp') { el.shape = 'line'; if (!el.ln) { el.ln = '#000000'; el.lw = 2; } }
                  var tb = kid(n, 'txBody'); if (tb) readText(el, tb, phType);
                  if (!tb && !el.fill && !el.ln && el.shape !== 'line') return; if (tb && el.shape === 'rect' && !el.fill && !el.ln) el.k = 'text'; slide.els.push(el);
                }
                function nm0(n) { return n.localName; }
                function readText(el, tb, phType) {
                  var bp = kid(tb, 'bodyPr'), anc = at(bp, 'anchor'); el.va = anc === 'ctr' ? 'm' : anc === 'b' ? 'b' : 't'; if (phType === 'ctrTitle' || (phType === 'title' && !anc)) el.va = phType === 'ctrTitle' ? 'm' : el.va; var li = at(bp, 'lIns'); el.pad = li !== '' ? Math.round(+li / E) : 10;
                  var base = inheritSz(null, phType), paras = [], dflt = { f: fonts.minor, c: '#000000' }; if (phType === 'title' || phType === 'ctrTitle') dflt.f = fonts.major;
                  kids(tb, 'p').forEach(function (p) {
                    var pp = kid(p, 'pPr'), al = pp ? at(pp, 'algn') : '', para = { runs: [] }; if (al) para.al = { l: 'l', ctr: 'c', r: 'r', just: 'j' }[al] || 'l'; if (pp && kid(pp, 'buChar')) para.bullet = true; if (pp && kid(pp, 'buAutoNum')) para.bullet = 'num'; if (!para.bullet && (phType === 'body' || phType === 'obj') && !(pp && kid(pp, 'buNone'))) para.bullet = true; if (pp && at(pp, 'lvl')) para.lvl = +at(pp, 'lvl'); if (!para.al && (phType === 'ctrTitle' || phType === 'subTitle')) para.al = 'c';
                    if (pp && kid(pp, 'lnSpc') && kid(kid(pp, 'lnSpc'), 'spcPct') && !el.ls) el.ls = +at(kid(kid(pp, 'lnSpc'), 'spcPct'), 'val') / 100000;
                    kids(p).forEach(function (r) { if (r.localName === 'r' || r.localName === 'br' || r.localName === 'fld') { var rp = kid(r, 'rPr'), run = { t: r.localName === 'br' ? '\n' : (kid(r, 't') ? kid(r, 't').textContent : '') }; if (r.localName === 'fld' && !run.t) return; if (rp) { if (at(rp, 'sz')) run.sz = +at(rp, 'sz') / 100; if (at(rp, 'b') === '1') run.b = true; if (at(rp, 'i') === '1') run.i = true; if (at(rp, 'u') && at(rp, 'u') !== 'none') run.u = true; if (at(rp, 'strike') && at(rp, 'strike') !== 'noStrike') run.s = true; var c = pcolor(kid(rp, 'solidFill'), theme); if (c) run.c = c; var lat = kid(rp, 'latin'); if (lat && at(lat, 'typeface')) { var tf = at(lat, 'typeface'); run.f = tf === '+mj-lt' ? fonts.major : tf === '+mn-lt' ? fonts.minor : tf; } } if (run.t !== '' || run.t === '\n') para.runs.push(run); } });
                    paras.push(para);
                  });
                  var first = null; paras.forEach(function (p) { p.runs.forEach(function (r) { if (!first) first = r; }); });
                  el.f = (first && first.f) || dflt.f; el.sz = (first && first.sz) || base; el.c = (first && first.c) || (slide.bg && hsl(hex6(slide.bg))[2] < 0.5 ? '#ffffff' : '#000000'); if (phType !== null && !(first && first.c)) el.c = hsl(hex6(slide.bg || '#ffffff'))[2] < 0.5 ? '#ffffff' : '#000000'; if (first && first.b) el.b = true;
                  paras.forEach(function (p) { p.runs.forEach(function (r) { if (r.f === el.f) delete r.f; if (r.sz === el.sz) delete r.sz; if (r.c === el.c) delete r.c; if (el.b && r.b) delete r.b; }); });
                  el.text = { paras: paras }; var hasText = paras.some(function (p) { return p.runs.length; }); if (!hasText) delete el.text;
                }
                function pic(n, T) {
                  var bf = kid(n, 'blipFill'), blip = bf && kid(bf, 'blip'), rid = blip && (blip.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed') || at(blip, 'r:embed')), rel = rid && rels[rid], g = geom(n, T, null, ''); if (!rel || !g) return;
                  var mp = res(dir, rel.target), el = { id: newId(), k: 'image', x: g.x, y: g.y, w: g.w, h: g.h, rot: g.rot || 0, src: '' }; slide.els.push(el);
                  var f = zip.file(mp); if (!f) { slide.els.pop(); return; } var ext = (/\.(\w+)$/.exec(mp) || [0, 'png'])[1].toLowerCase(); if (/^(emf|wmf|tif|tiff|bmp)$/.test(ext)) { warn['Some pictures use a format browsers cannot show (EMF/WMF/TIFF) and were left out.'] = 1; slide.els.pop(); return; }
                  imgJobs.push(f.async('base64').then(function (b) { el.src = 'data:image/' + (ext === 'jpg' ? 'jpeg' : ext === 'svg' ? 'svg+xml' : ext) + ';base64,' + b; }));
                  var sr = kid(bf, 'srcRect'); if (sr && (at(sr, 'l') || at(sr, 't') || at(sr, 'r') || at(sr, 'b'))) warn['Cropped pictures are shown uncropped.'] = 1;
                }
                walk(tree, { ox: 0, oy: 0, sx: 1, sy: 1 }); readAnim(sd, slide, warn);
                return Promise.all(imgJobs).then(function () { slide.els = slide.els.filter(function (e) { return e.k !== 'image' || e.src; }); slide.els.forEach(function (e) { delete e._spid; }); return slide; });
              });
            });
          }
        });
      });
    });
  });
}
/* ================= ODP ================= */
var ONS = 'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" xmlns:presentation="urn:oasis:names:tc:opendocument:xmlns:presentation:1.0" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"';
var ODP_GEOM = { rect: 'rectangle', round: 'round-rectangle', ellipse: 'ellipse', triangle: 'isosceles-triangle', diamond: 'diamond', star: 'star5', arrow: 'right-arrow', hexagon: 'hexagon', speech: 'round-callout', heart: 'heart' };
var ODP_BACK = {}; Object.keys(ODP_GEOM).forEach(function (k) { ODP_BACK[ODP_GEOM[k]] = k; }); ODP_BACK['round-rectangle'] = 'round'; ODP_BACK['mso-spt1'] = 'rect'; ODP_BACK['mso-spt2'] = 'rect'; ODP_BACK['ooxml-ellipse'] = 'ellipse'; ODP_BACK['ooxml-rect'] = 'rect'; ODP_BACK['ooxml-roundRect'] = 'round'; ODP_BACK['ooxml-triangle'] = 'triangle'; ODP_BACK['ooxml-diamond'] = 'diamond';
function cm(px) { return (Math.round(px / 96 * 2.54 * 1000) / 1000) + 'cm'; }
function lenPx(v) { if (!v) return 0; var m = /^(-?[\d.]+)\s*(cm|mm|in|pt|px|pc)?$/.exec(String(v).trim()); if (!m) return 0; var n = parseFloat(m[1]); switch (m[2]) { case 'cm': return n / 2.54 * 96; case 'mm': return n / 25.4 * 96; case 'in': return n * 96; case 'pt': return n * 96 / 72; case 'pc': return n * 16; default: return n; } }
function odpPos(el) {
  if (!el.rot) return 'svg:x="' + cm(el.x) + '" svg:y="' + cm(el.y) + '" svg:width="' + cm(el.w) + '" svg:height="' + cm(el.h) + '"';
  var th = el.rot * Math.PI / 180, u = el.w / 2, v = el.h / 2, X = el.x + u - (u * Math.cos(th) - v * Math.sin(th)), Y = el.y + v - (u * Math.sin(th) + v * Math.cos(th));
  return 'svg:width="' + cm(el.w) + '" svg:height="' + cm(el.h) + '" draw:transform="rotate (' + (-th).toFixed(5) + ') translate (' + cm(X) + ' ' + cm(Y) + ')"';
}
var ODP_SIGN = -1;
function writeOdp(deck) {
  var Z = new JSZipRef(), W = deck.w || 1280, H = deck.h || 720, st = '', pages = '', sn = 0, media = 0, mani = '', needBullet = false;
  Z.file('mimetype', 'application/vnd.oasis.opendocument.presentation', { compression: 'STORE' });
  deck.slides.forEach(function (sl, si) {
    st += '<style:style style:name="dp' + si + '" style:family="drawing-page"><style:drawing-page-properties presentation:background-visible="true" presentation:background-objects-visible="true" draw:background-size="border" draw:fill="solid" draw:fill-color="#' + hex6(sl.bg, 'FFFFFF').toLowerCase() + '"/></style:style>';
    var body = '';
    (sl.els || []).forEach(function (el) {
      var g = 'gr' + (++sn), pos = odpPos(el);
      var va = el.va === 'm' ? 'middle' : el.va === 'b' ? 'bottom' : 'top', pad = cm(el.pad === undefined ? 10 : el.pad);
      var fillOn = el.k !== 'image' && el.fill, lnOn = el.ln && el.lw > 0;
      st += '<style:style style:name="' + g + '" style:family="graphic"><style:graphic-properties draw:fill="' + (fillOn ? 'solid' : 'none') + '"' + (fillOn ? ' draw:fill-color="#' + hex6(el.fill).toLowerCase() + '"' + (el.op !== undefined && el.op < 1 ? ' draw:opacity="' + Math.round(el.op * 100) + '%"' : '') : '') + ' draw:stroke="' + (lnOn ? (el.dash ? 'dash' : 'solid') : 'none') + '"' + (lnOn ? ' svg:stroke-width="' + cm(el.lw) + '" svg:stroke-color="#' + hex6(el.ln).toLowerCase() + '"' + (el.shape === 'line' && el.arrowEnd ? ' draw:marker-end="Arrow" draw:marker-end-width="0.3cm"' : '') : '') + ' draw:textarea-vertical-align="' + va + '" draw:textarea-horizontal-align="left" fo:padding-left="' + pad + '" fo:padding-right="' + pad + '" fo:padding-top="' + cm((el.pad === undefined ? 10 : el.pad) / 2) + '" fo:padding-bottom="' + cm((el.pad === undefined ? 10 : el.pad) / 2) + '" draw:auto-grow-height="false" draw:auto-grow-width="false" draw:fit-to-size="false"/></style:style>';
      function textXml() {
        var paras = el.text && el.text.paras && el.text.paras.length ? el.text.paras : [{ runs: [] }], out = '';
        paras.forEach(function (p) {
          var ps = 'P' + (++sn), al = p.al || el.al || 'l';
          st += '<style:style style:name="' + ps + '" style:family="paragraph"><style:paragraph-properties fo:text-align="' + ({ l: 'start', c: 'center', r: 'end', j: 'justify' }[al] || 'start') + '"' + (el.ls && el.ls !== 1 ? ' fo:line-height="' + Math.round(el.ls * 100) + '%"' : '') + '/></style:style>';
          var inner = (p.runs || []).map(function (r) {
            if (r.t === '\n') return '<text:line-break/>';
            var ts = 'T' + (++sn); st += '<style:style style:name="' + ts + '" style:family="text"><style:text-properties fo:font-size="' + eff(el, r, 'sz') + 'pt" fo:font-family="' + xs(eff(el, r, 'f')) + '" fo:color="#' + hex6(eff(el, r, 'c')).toLowerCase() + '"' + (eff(el, r, 'b') ? ' fo:font-weight="bold"' : '') + (eff(el, r, 'i') ? ' fo:font-style="italic"' : '') + (eff(el, r, 'u') ? ' style:text-underline-style="solid" style:text-underline-width="auto" style:text-underline-color="font-color"' : '') + (eff(el, r, 's') ? ' style:text-line-through-style="solid"' : '') + '/></style:style>';
            return '<text:span text:style-name="' + ts + '">' + xs(r.t) + '</text:span>';
          }).join('');
          if (!inner) { var es = 'T' + (++sn); st += '<style:style style:name="' + es + '" style:family="text"><style:text-properties fo:font-size="' + eff(el, null, 'sz') + 'pt"/></style:style>'; inner = '<text:span text:style-name="' + es + '"/>'; }
          var para = '<text:p text:style-name="' + ps + '">' + inner + '</text:p>';
          if (p.bullet) { needBullet = true; para = '<text:list text:style-name="WzBullet"><text:list-item>' + para + '</text:list-item></text:list>'; }
          out += para;
        });
        return out;
      }
      if (el.k === 'image') {
        var img = b64bytes(el.src); if (!img) return; media++; var ext = extOf(img.mime), nm = 'Pictures/img' + media + '.' + ext; Z.file(nm, img.bytes); mani += '<manifest:file-entry manifest:full-path="' + nm + '" manifest:media-type="image/' + (ext === 'svg' ? 'svg+xml' : ext) + '"/>';
        body += '<draw:frame draw:style-name="' + g + '" ' + pos + '><draw:image xlink:href="' + nm + '" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/></draw:frame>';
      } else if (el.shape === 'line') {
        var x1 = el.x, y1 = el.flipV ? el.y + el.h : el.y, x2 = el.x + el.w, y2 = el.flipV ? el.y : el.y + el.h; if (el.flipH) { var t = x1; x1 = x2; x2 = t; }
        body += '<draw:line draw:style-name="' + g + '" svg:x1="' + cm(x1) + '" svg:y1="' + cm(y1) + '" svg:x2="' + cm(x2) + '" svg:y2="' + cm(y2) + '"><text:p/></draw:line>';
      } else if (el.k === 'text' && (!el.shape || el.shape === 'rect')) {
        body += '<draw:frame draw:style-name="' + g + '" ' + pos + '><draw:text-box>' + textXml() + '</draw:text-box></draw:frame>';
      } else {
        body += '<draw:custom-shape draw:style-name="' + g + '" ' + pos + '>' + textXml() + '<draw:enhanced-geometry svg:viewBox="0 0 21600 21600" draw:type="' + (ODP_GEOM[el.shape] || 'rectangle') + '"/></draw:custom-shape>';
      }
    });
    var notes = sl.notes && String(sl.notes).trim(), nx = '';
    if (notes) nx = '<presentation:notes><draw:page-thumbnail draw:layer="layout" svg:width="' + cm(W) + '" svg:height="' + cm(H) + '" svg:x="0cm" svg:y="0cm" draw:page-number="' + (si + 1) + '" presentation:class="page"/><draw:frame presentation:class="notes" svg:x="1cm" svg:y="12cm" svg:width="18cm" svg:height="12cm"><draw:text-box>' + String(notes).split(/\r?\n/).map(function (l) { return '<text:p>' + xs(l) + '</text:p>'; }).join('') + '</draw:text-box></draw:frame></presentation:notes>';
    pages += '<draw:page draw:name="page' + (si + 1) + '" draw:style-name="dp' + si + '" draw:master-page-name="Default">' + body + nx + '</draw:page>';
  });
  var bul = needBullet ? '<text:list-style style:name="WzBullet"><text:list-level-style-bullet text:level="1" text:bullet-char="\u2022"><style:list-level-properties text:list-level-position-and-space-mode="label-alignment"><style:list-level-label-alignment text:label-followed-by="listtab" text:list-tab-stop-position="0.9cm" fo:text-indent="-0.9cm" fo:margin-left="0.9cm"/></style:list-level-properties></text:list-level-style-bullet></text:list-style>' : '';
  Z.file('content.xml', HDR.replace(' standalone="yes"', '') + '<office:document-content ' + ONS + ' office:version="1.3"><office:automatic-styles>' + st + bul + '</office:automatic-styles><office:body><office:presentation>' + pages + '</office:presentation></office:body></office:document-content>');
  Z.file('styles.xml', HDR.replace(' standalone="yes"', '') + '<office:document-styles ' + ONS + ' office:version="1.3"><office:styles><style:default-style style:family="graphic"/></office:styles><office:automatic-styles><style:page-layout style:name="PM1"><style:page-layout-properties fo:margin-top="0cm" fo:margin-bottom="0cm" fo:margin-left="0cm" fo:margin-right="0cm" fo:page-width="' + cm(W) + '" fo:page-height="' + cm(H) + '" style:print-orientation="landscape"/></style:page-layout></office:automatic-styles><office:master-styles><style:master-page style:name="Default" style:page-layout-name="PM1"/></office:master-styles></office:document-styles>');
  Z.file('meta.xml', HDR.replace(' standalone="yes"', '') + '<office:document-meta ' + ONS + ' xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0" office:version="1.3"><office:meta><dc:title>' + xs(deck.title || 'Presentation') + '</dc:title><meta:generator>Wizard Slides</meta:generator></office:meta></office:document-meta>');
  Z.file('META-INF/manifest.xml', '<?xml version="1.0" encoding="UTF-8"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.3"><manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.presentation"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/><manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/><manifest:file-entry manifest:full-path="meta.xml" manifest:media-type="text/xml"/>' + mani + '</manifest:manifest>');
  return Z.generateAsync({ type: 'uint8array', compression: 'DEFLATE', mimeType: 'application/vnd.oasis.opendocument.presentation' });
}
function readOdp(zip) {
  var f = zip.file('content.xml'); if (!f) throw new Error('This does not look like an OpenDocument presentation.'); var sf = zip.file('styles.xml');
  return Promise.all([f.async('string'), sf ? sf.async('string') : null]).then(function (p) {
    var cx = xml(p[0]).documentElement, sx = p[1] ? xml(p[1]).documentElement : null, warn = {}, styles = {}, fam = function (e) { return at(e, 'style:family'); };
    [sx, cx].forEach(function (r) { if (!r) return; [kid(r, 'automatic-styles'), kid(r, 'styles'), kid(r, 'master-styles')].forEach(function (sec) { kids(sec, 'style').forEach(function (s) { styles[fam(s) + '|' + at(s, 'style:name')] = s; }); }); });
    function prop(family, name, kidName, attr, d) { var seen = 0, s = styles[family + '|' + name]; while (s && seen++ < 6) { var k = kid(s, kidName); if (k && k.hasAttribute(attr)) return k.getAttribute(attr); var par = at(s, 'style:parent-style-name'); s = par ? styles[family + '|' + par] : null; } return d === undefined ? '' : d; }
    var bullets = {}; kids(kid(cx, 'automatic-styles'), 'list-style').forEach(function (l) { bullets[at(l, 'style:name')] = !!kids(l, 'list-level-style-bullet').length; });
    var W = 1280, H = 720, pl = sx && kid(kid(sx, 'automatic-styles'), 'page-layout'), plp = pl && kid(pl, 'page-layout-properties'); if (plp) { W = Math.round(lenPx(at(plp, 'fo:page-width'))) || W; H = Math.round(lenPx(at(plp, 'fo:page-height'))) || H; }
    var deck = { v: 1, w: W, h: H, slides: [] }, pagesEl = kids(kid(kid(cx, 'body'), 'presentation'), 'page'), imgJobs = [];
    pagesEl.forEach(function (pg) {
      var slide = { bg: '#ffffff', notes: '', els: [] }, bgc = prop('drawing-page', at(pg, 'draw:style-name'), 'drawing-page-properties', 'draw:fill-color'); if (bgc && prop('drawing-page', at(pg, 'draw:style-name'), 'drawing-page-properties', 'draw:fill') !== 'none') slide.bg = bgc;
      function textOf(box, el) {
        var paras = [], list = function (node, bullet, lvl) { kids(node).forEach(function (c) { if (c.localName === 'p' || c.localName === 'h') paras.push(para(c, bullet, lvl)); else if (c.localName === 'list') { var b = bullets[at(c, 'text:style-name')] !== false; kids(c, 'list-item').forEach(function (li) { list(li, b ? true : 'num', lvl + (node.localName === 'list-item' ? 1 : 0)); }); } }); };
        function para(pe, bullet, lvl) {
          var pn = at(pe, 'text:style-name'), al = prop('paragraph', pn, 'paragraph-properties', 'fo:text-align'), P = { runs: [] }; if (al) P.al = { start: 'l', left: 'l', center: 'c', end: 'r', right: 'r', justify: 'j' }[al] || 'l'; if (bullet) P.bullet = bullet; if (lvl) P.lvl = lvl;
          var lh = prop('paragraph', pn, 'paragraph-properties', 'fo:line-height'); if (/%$/.test(lh) && !el.ls) el.ls = parseFloat(lh) / 100;
          (function walk(n, inh) { for (var c = n.firstChild; c; c = c.nextSibling) { if (c.nodeType === 3) { var t = c.nodeValue; if (t) P.runs.push(Object.assign({ t: t }, inh)); } else if (c.localName === 'span') { var tn = at(c, 'text:style-name'), o = Object.assign({}, inh), sz = prop('text', tn, 'text-properties', 'fo:font-size'), fw = prop('text', tn, 'text-properties', 'fo:font-weight'), fs = prop('text', tn, 'text-properties', 'fo:font-style'), col = prop('text', tn, 'text-properties', 'fo:color'), ff = prop('text', tn, 'text-properties', 'fo:font-family') || prop('text', tn, 'text-properties', 'style:font-name'), ul = prop('text', tn, 'text-properties', 'style:text-underline-style'), lt = prop('text', tn, 'text-properties', 'style:text-line-through-style'); if (sz) o.sz = Math.round(parseFloat(sz) * (/pt$/.test(sz) ? 1 : lenPx(sz) * 0.75 / (parseFloat(sz) || 1)) * 10) / 10; if (fw === 'bold') o.b = true; if (fs === 'italic') o.i = true; if (col && col !== 'transparent') o.c = col; if (ff) o.f = ff.replace(/^'|'$/g, ''); if (ul && ul !== 'none') o.u = true; if (lt && lt !== 'none') o.s = true; walk(c, o); } else if (c.localName === 'line-break') P.runs.push({ t: '\n' }); else if (c.localName === 's') P.runs.push({ t: new Array((+at(c, 'text:c') || 1) + 1).join(' ') }); else if (c.localName === 'a') walk(c, inh); } })(pe, {});
          var base = prop('paragraph', pn, 'text-properties', 'fo:font-size'); if (base && /pt$/.test(base) && !P.runs.some(function (r) { return r.sz; })) P.runs.forEach(function (r) { r.sz = parseFloat(base); }); return P;
        }
        list(box, false, 0); var first = null; paras.forEach(function (p) { p.runs.forEach(function (r) { if (!first) first = r; }); }); if (!paras.some(function (p) { return p.runs.length; })) return false;
        el.f = (first && first.f) || 'Arial'; el.sz = (first && first.sz) || 18; el.c = (first && first.c) || (hsl(hex6(slide.bg))[2] < 0.5 ? '#ffffff' : '#000000'); if (first && first.b) el.b = true;
        paras.forEach(function (pp) { pp.runs.forEach(function (r) { if (r.f === el.f) delete r.f; if (r.sz === el.sz) delete r.sz; if (r.c === el.c) delete r.c; if (el.b && r.b) delete r.b; }); }); el.text = { paras: paras }; return true;
      }
      function gstyle(el, node) {
        var sn = at(node, 'draw:style-name'), g = function (a) { return prop('graphic', sn, 'graphic-properties', a); }, fl = g('draw:fill'), sk = g('draw:stroke');
        el.fill = fl === 'solid' ? (g('draw:fill-color') || '#cccccc') : null; if (sk && sk !== 'none') { el.ln = g('svg:stroke-color') || '#000000'; el.lw = lenPx(g('svg:stroke-width')) || 1; if (sk === 'dash') el.dash = true; } var va = g('draw:textarea-vertical-align'); el.va = va === 'middle' ? 'm' : va === 'bottom' ? 'b' : 't'; var pl2 = g('fo:padding-left'); el.pad = pl2 ? Math.round(lenPx(pl2)) : 10; var op = g('draw:opacity'); if (/%$/.test(op)) el.op = parseFloat(op) / 100; return g;
      }
      function pos(n) {
        var P = { x: lenPx(at(n, 'svg:x')), y: lenPx(at(n, 'svg:y')), w: lenPx(at(n, 'svg:width')), h: lenPx(at(n, 'svg:height')) }, tr = at(n, 'draw:transform');
        if (tr) { var m = /rotate\s*\(\s*([-+\d.eE]+)/.exec(tr), t = /translate\s*\(\s*([-+\d.eE]+)\s*([a-z]*)\s+([-+\d.eE]+)\s*([a-z]*)/.exec(tr);
          if (m || t) { var th = m ? -parseFloat(m[1]) : 0, X = t ? lenPx(t[1] + t[2]) : P.x, Y = t ? lenPx(t[3] + t[4]) : P.y, u = P.w / 2, v = P.h / 2; P.x = X + (u * Math.cos(th) - v * Math.sin(th)) - u; P.y = Y + (u * Math.sin(th) + v * Math.cos(th)) - v; var deg = th * 180 / Math.PI; deg = ((deg % 360) + 360) % 360; if (Math.abs(deg) > 0.01 && Math.abs(deg - 360) > 0.01) P.rot = Math.round(deg * 10) / 10; } }
        return P; }
      function walk(parent) {
        kids(parent).forEach(function (n) {
          var ln = n.localName; if (/^(frame|custom-shape|rect|ellipse|line|connector|g)$/.test(ln) === false) { return; }
          if (ln === 'g') { walk(n); return; }
          if (ln === 'line' || ln === 'connector') { var x1 = lenPx(at(n, 'svg:x1')), y1 = lenPx(at(n, 'svg:y1')), x2 = lenPx(at(n, 'svg:x2')), y2 = lenPx(at(n, 'svg:y2')), el0 = { id: newId(), k: 'shape', shape: 'line', x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1), flipH: x2 < x1, flipV: y2 < y1 }; gstyle(el0, n); if (!el0.ln) { el0.ln = '#000000'; el0.lw = 2; } slide.els.push(el0); return; }
          var P = pos(n), el = Object.assign({ id: newId(), k: 'shape', shape: 'rect' }, P);
          if (ln === 'frame') {
            var img = kid(n, 'image'), tb = kid(n, 'text-box'), ob = kid(n, 'object') || kid(n, 'object-ole');
            if (img) { var href = at(img, 'xlink:href'), zf = href && zip.file(href); if (zf) { var ext = (/\.(\w+)$/.exec(href) || [0, 'png'])[1].toLowerCase(); if (/^(wmf|emf|tif|tiff|bmp)$/.test(ext)) { warn['Some pictures use a format browsers cannot show and were left out.'] = 1; return; } el.k = 'image'; el.src = ''; slide.els.push(el); imgJobs.push(zf.async('base64').then(function (b) { el.src = 'data:image/' + (ext === 'jpg' ? 'jpeg' : ext === 'svg' ? 'svg+xml' : ext) + ';base64,' + b; })); } else warn['Some pictures could not be found in the file.'] = 1; return; }
            if (ob) { warn['Charts, tables and embedded objects are not shown yet.'] = 1; return; }
            if (tb) { el.k = 'text'; gstyle(el, n); if (!textOf(tb, el)) { if (!el.fill && !el.ln) return; } slide.els.push(el); return; }
            return;
          }
          var gs = gstyle(el, n); if (ln === 'ellipse') el.shape = 'ellipse'; if (ln === 'custom-shape') { var eg = kid(n, 'enhanced-geometry'), ty = eg ? at(eg, 'draw:type') : ''; el.shape = ODP_BACK[ty] || 'rect'; if (ty && !ODP_BACK[ty] && !/rectangle|^$/.test(ty)) warn['Some shapes were simplified to rectangles.'] = 1; }
          textOf(n, el); if (!el.text && !el.fill && !el.ln) return; if (el.text && !el.fill && !el.ln && el.shape === 'rect') el.k = 'text'; slide.els.push(el);
        });
      }
      walk(pg); var np = kid(pg, 'notes'); if (np) { var nb = deep(np, 'text-box')[0]; if (nb) slide.notes = deep(nb, 'p').map(function (x) { return x.textContent; }).join('\n').trim(); } deck.slides.push(slide);
    });
    return Promise.all(imgJobs).then(function () { deck.slides.forEach(function (s) { s.els = s.els.filter(function (e) { return e.k !== 'image' || e.src; }); }); if (!deck.slides.length) deck.slides.push({ bg: '#ffffff', notes: '', els: [] }); deck.warnings = Object.keys(warn); return deck; });
  });
}
/* ----- open any ----- */
function openBuffer(name, buf) {
  var bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf), title = String(name || 'Presentation').replace(/\.[^.]+$/, '') || 'Presentation';
  if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) { if (/\.ppt$/i.test(name)) return Promise.reject(new Error('That is an old .ppt file. Open it in LibreOffice or PowerPoint and save it as .pptx first.')); return Promise.reject(new Error('That does not look like a presentation. Wizard Slides opens .pptx and .odp files.')); }
  return JSZipRef.loadAsync(bytes).then(function (zip) {
    if (zip.file('ppt/presentation.xml')) return readPptx(zip).then(function (d) { return { deck: d, title: title, warnings: d.warnings }; });
    if (zip.file('content.xml')) return zip.file('mimetype') ? zip.file('mimetype').async('string').then(function (mt) { if (/spreadsheet/.test(mt)) throw new Error('That is a spreadsheet. Open it in Wizard Sheets.'); if (/text/.test(mt)) throw new Error('That is a document. Open it in Wizard Docs.'); return readOdp(zip).then(function (d) { return { deck: d, title: title, warnings: d.warnings }; }); }) : readOdp(zip).then(function (d) { return { deck: d, title: title, warnings: d.warnings }; });
    if (zip.file('xl/workbook.xml')) throw new Error('That is a spreadsheet. Open it in Wizard Sheets.'); if (zip.file('word/document.xml')) throw new Error('That is a Word document. Open it in Wizard Docs.');
    throw new Error('That does not look like a presentation. Wizard Slides opens .pptx and .odp files.');
  });
}

var api = { writeOdp: writeOdp, readOdp: readOdp, openBuffer: openBuffer, writePptx: writePptx, readPptx: readPptx, _: { xs: xs, xml: xml, kids: kids, kid: kid, at: at, deep: deep, hex6: hex6, b64bytes: b64bytes, extOf: extOf, eff: eff, newId: newId, PRST_BACK: PRST_BACK, E: E, DEF: DEF, rnd: rnd } };
root.WizDeckFormats = Object.assign(root.WizDeckFormats || {}, api);
if (typeof module !== 'undefined' && module.exports) module.exports = root.WizDeckFormats;
})(typeof window !== 'undefined' ? window : globalThis);
