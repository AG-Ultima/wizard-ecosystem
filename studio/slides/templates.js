/* Wizard Slides: themes, layouts and built-in templates */
(function (root) {
'use strict';
var W = 1280, H = 720;
function uid() { return 'e' + Math.random().toString(36).slice(2, 9); }
var THEMES = [
  { id: 'night', name: 'Wizard Night', bg: '#12101f', fg: '#f4efe0', muted: '#b9b2cf', accent: '#c9a84c', alt: '#241f3d', hf: 'Cormorant Garamond', bf: 'DM Sans' },
  { id: 'parchment', name: 'Parchment', bg: '#f6efdc', fg: '#2a2218', muted: '#7a6b52', accent: '#a8782a', alt: '#eadfc0', hf: 'Georgia', bf: 'Georgia' },
  { id: 'paper', name: 'Clean Paper', bg: '#ffffff', fg: '#1b1b1f', muted: '#6b6b76', accent: '#3b5bdb', alt: '#eef1fb', hf: 'Arial', bf: 'Arial' },
  { id: 'midnight', name: 'Midnight Blue', bg: '#0d1b3a', fg: '#eaf0ff', muted: '#9fb3de', accent: '#5aa9ff', alt: '#16295a', hf: 'DM Sans', bf: 'DM Sans' },
  { id: 'forest', name: 'Forest', bg: '#14281f', fg: '#eaf4e6', muted: '#a5c4a0', accent: '#e0b84c', alt: '#1f3b2e', hf: 'Georgia', bf: 'DM Sans' },
  { id: 'ember', name: 'Ember', bg: '#1c0f0f', fg: '#ffeede', muted: '#d9a98d', accent: '#ff7a45', alt: '#341a17', hf: 'Cormorant Garamond', bf: 'DM Sans' },
  { id: 'slate', name: 'Slate', bg: '#2b3240', fg: '#f1f4f8', muted: '#aab4c5', accent: '#3dd6c3', alt: '#3a4355', hf: 'Trebuchet MS', bf: 'Trebuchet MS' },
  { id: 'candy', name: 'Candy', bg: '#fff4f8', fg: '#3a2140', muted: '#8a6a93', accent: '#e8458b', alt: '#ffe0ec', hf: 'Verdana', bf: 'Verdana' }
];
function theme(id) { for (var i = 0; i < THEMES.length; i++) if (THEMES[i].id === id) return THEMES[i]; return THEMES[0]; }
function paras(str, bullets) { return String(str || '').split('\n').map(function (l) { var p = { runs: l === '' ? [] : [{ t: l.replace(/^- /, '') }] }; if (bullets || /^- /.test(l)) p.bullet = true; return p; }); }
function text(role, x, y, w, h, str, o, th) {
  o = o || {}; var heading = role === 'title', muted = role === 'sub';
  var el = { id: uid(), k: 'text', role: role, x: x, y: y, w: w, h: h, f: heading ? th.hf : th.bf, sz: o.sz || (heading ? 48 : muted ? 24 : 26), c: o.c || (muted ? th.muted : th.fg), b: o.b === undefined ? heading && th.hf !== 'Cormorant Garamond' && th.hf !== 'Georgia' : o.b, al: o.al || 'l', va: o.va || (heading ? 'm' : 't'), pad: 8, text: { paras: paras(str, o.bullets) } };
  if (o.ls) el.ls = o.ls; return el;
}
function shape(role, kind, x, y, w, h, fill, o) { o = o || {}; var el = { id: uid(), k: 'shape', role: role, shape: kind, x: x, y: y, w: w, h: h, fill: fill, ln: o.ln || null, lw: o.lw || 0 }; if (o.op !== undefined) el.op = o.op; return el; }
var LAYOUTS = [
  { id: 'title', name: 'Title slide', build: function (th) { return [shape('accent', 'rect', 120, 360, 90, 6, th.accent), text('title', 110, 170, 1060, 180, 'Presentation title', { sz: 66, va: 'b' }, th), text('sub', 110, 392, 1060, 120, 'A subtitle, a name, a date', { sz: 28 }, th)]; } },
  { id: 'content', name: 'Title and content', build: function (th) { return [text('title', 80, 50, 1120, 100, 'Slide title', { sz: 44 }, th), shape('accent', 'rect', 88, 154, 70, 5, th.accent), text('body', 80, 190, 1120, 460, '- First point\n- Second point\n- Third point', { sz: 28, ls: 1.15 }, th)]; } },
  { id: 'two', name: 'Two columns', build: function (th) { return [text('title', 80, 50, 1120, 100, 'Slide title', { sz: 44 }, th), shape('accent', 'rect', 88, 154, 70, 5, th.accent), text('body', 80, 190, 540, 460, '- Left column\n- Another point', { sz: 26, ls: 1.15 }, th), text('body', 660, 190, 540, 460, '- Right column\n- Another point', { sz: 26, ls: 1.15 }, th)]; } },
  { id: 'section', name: 'Section header', build: function (th) { return [shape('accent', 'rect', 0, 0, 36, 720, th.accent), text('title', 120, 250, 1040, 140, 'Section title', { sz: 64, va: 'b' }, th), text('sub', 120, 410, 1040, 100, 'What this part is about', { sz: 26 }, th)]; } },
  { id: 'big', name: 'Big statement', build: function (th) { return [text('title', 140, 160, 1000, 400, 'One big idea, said plainly.', { sz: 60, al: 'c', va: 'm' }, th)]; } },
  { id: 'blank', name: 'Blank', build: function () { return []; } }
];
function layout(id) { for (var i = 0; i < LAYOUTS.length; i++) if (LAYOUTS[i].id === id) return LAYOUTS[i]; return LAYOUTS[5]; }
function slide(th, layoutId, strs) { var els = layout(layoutId).build(th); if (strs) { var ti = 0; els.forEach(function (e) { if (e.k === 'text' && strs[ti] !== undefined) { e.text = { paras: paras(strs[ti], /^body$/.test(e.role) && /^- /.test(strs[ti])) }; if (e.role === 'body') e.text.paras.forEach(function (p, i) { if (/^- /.test(String(strs[ti]).split('\n')[i] || '')) p.bullet = true; }); ti++; } }); } return { bg: th.bg, notes: '', els: els }; }
function deck(themeId, slides, title) { return { v: 1, w: W, h: H, theme: themeId, title: title || '', slides: slides }; }
function newDeck(themeId) { var th = theme(themeId || 'night'); return deck(th.id, [slide(th, 'title')]); }
function applyTheme(d, id) {
  var th = theme(id); d.theme = id;
  d.slides.forEach(function (s) { s.bg = th.bg; (s.els || []).forEach(function (e) { if (e.role === 'title') { e.c = th.fg; e.f = th.hf; } else if (e.role === 'body') { e.c = th.fg; e.f = th.bf; } else if (e.role === 'sub') { e.c = th.muted; e.f = th.bf; } else if (e.role === 'accent') e.fill = th.accent; else if (e.role === 'alt') e.fill = th.alt; if (e.text && e.text.paras) e.text.paras.forEach(function (p) { p.runs.forEach(function (r) { if (e.role) { delete r.c; delete r.f; } }); }); }); });
}
function mk(id, name, cat, desc, themeId, build) { return { id: id, name: name, category: cat, description: desc, builtin: true, build: function () { var th = theme(themeId), d = deck(themeId, build(th), name); d.slides.forEach(function (s) { s.bg = th.bg; }); return d; } }; }
var list = [
  { id: 'b-blank', name: 'Blank', category: 'Other', description: 'One title slide, ready to go', builtin: true, build: function () { return newDeck('night'); } },
  mk('b-pitch', 'Startup pitch', 'Pitch', 'Problem, solution, market, ask', 'night', function (th) { return [slide(th, 'title', ['Your Company', 'One line that says what you do']), slide(th, 'content', ['The problem', '- Who hurts, and how much\n- What they do today\n- Why that is not good enough']), slide(th, 'content', ['Our solution', '- What it is\n- How it works in one sentence\n- Why it is better']), slide(th, 'two', ['Market', '- Who needs this\n- How many of them', '- How big the opportunity is\n- Where we start']), slide(th, 'content', ['Traction', '- Users, revenue, pilots\n- What we learned\n- What is next']), slide(th, 'content', ['The ask', '- What we are raising\n- What it unlocks\n- Timeline']), slide(th, 'big', ['Thank you.'])]; }),
  mk('b-class', 'Class presentation', 'School', 'Intro, three points, conclusion', 'paper', function (th) { return [slide(th, 'title', ['My Topic', 'Your name \u00b7 Class \u00b7 Date']), slide(th, 'content', ['What we will cover', '- The big question\n- Three key ideas\n- What it means']), slide(th, 'section', ['Idea one', 'The first thing to know']), slide(th, 'content', ['Evidence', '- A fact or example\n- Where it comes from']), slide(th, 'two', ['Compare', '- Side A\n- What it shows', '- Side B\n- What it shows']), slide(th, 'content', ['Conclusion', '- What we learned\n- Why it matters']), slide(th, 'big', ['Questions?'])]; }),
  mk('b-book', 'Book report', 'School', 'Plot, characters, themes, verdict', 'parchment', function (th) { return [slide(th, 'title', ['Title of the Book', 'by Author \u00b7 A report by you']), slide(th, 'content', ['The story', '- Setting\n- What happens\n- How it ends']), slide(th, 'two', ['Characters', '- Main character\n- What they want', '- The other side\n- What gets in the way']), slide(th, 'content', ['Themes', '- Theme one, with a quote\n- Theme two, with a quote']), slide(th, 'big', ['Would I recommend it?'])]; }),
  mk('b-update', 'Project update', 'Work', 'Status, wins, risks, next steps', 'slate', function (th) { return [slide(th, 'title', ['Project update', 'Team \u00b7 Month']), slide(th, 'content', ['Where we are', '- Overall status\n- Milestones hit\n- Milestones ahead']), slide(th, 'two', ['Wins and risks', '- What went well\n- What we shipped', '- What worries us\n- What we need']), slide(th, 'content', ['Next steps', '- Owner and date for each\n- Decisions needed']), slide(th, 'big', ['Questions or blockers?'])]; }),
  mk('b-aboutme', 'About me', 'Personal', 'Introduce yourself in five slides', 'candy', function (th) { return [slide(th, 'title', ['Hi, I am ...', 'A few things about me']), slide(th, 'content', ['What I love', '- Hobbies\n- Favourite things\n- What I am into lately']), slide(th, 'content', ['What I am good at', '- Skill one\n- Skill two\n- Skill three']), slide(th, 'section', ['What is next', 'Goals and plans']), slide(th, 'big', ['Let us talk!'])]; }),
  mk('b-launch', 'Product launch', 'Pitch', 'Announce something new', 'ember', function (th) { return [slide(th, 'title', ['Introducing ...', 'The thing you have been waiting for']), slide(th, 'big', ['It does one thing really well.']), slide(th, 'two', ['Features', '- Feature one\n- Feature two', '- Feature three\n- Feature four']), slide(th, 'content', ['Availability', '- When\n- Where\n- How much']), slide(th, 'section', ['Get it today', 'Link goes here'])]; }),
  mk('b-forest', 'Field notes', 'Other', 'A calm layout for nature or science talks', 'forest', function (th) { return [slide(th, 'title', ['Field notes', 'What we saw, and what it means']), slide(th, 'content', ['Observations', '- What we saw\n- Where and when']), slide(th, 'content', ['What it means', '- Our reading\n- What to check next'])]; })
];
list.forEach(function (t) { t.builtin = true; });
root.WizSlideTemplates = { THEMES: THEMES, theme: theme, LAYOUTS: LAYOUTS, layout: layout, slide: slide, newDeck: newDeck, applyTheme: applyTheme, list: list, text: text, shape: shape, uid: uid, categories: ['School', 'Work', 'Pitch', 'Personal', 'Other'], W: W, H: H };
})(window);
