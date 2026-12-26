/*! wizard-status.js - one script tag makes any Wizard app react properly when the server is switched off,
 *  in maintenance, or has one area paused. No dependencies.
 *
 *  <script src="https://wizardecosystem.dev/wizard-status.js" defer></script>
 *  optional: data-api="https://arnav0928.pythonanywhere.com"  data-announcements="1" (shows the Broadcast banner)
 */
(function () {
  'use strict';
  if (window.__wizardStatus) return;
  window.__wizardStatus = true;
  var tag = document.currentScript;
  var API = (tag && tag.dataset.api) || 'https://arnav0928.pythonanywhere.com';
  var origFetch = window.fetch.bind(window), overlay = null, poll = null, feat = null, featTimer = null;

  function css() {
    if (document.getElementById('wzs-css')) return;
    var s = document.createElement('style'); s.id = 'wzs-css';
    s.textContent = '#wzs{position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;padding:20px;overflow:hidden;background:radial-gradient(ellipse at 50% 30%,rgba(60,36,110,.55),transparent 60%),radial-gradient(ellipse at 80% 90%,rgba(120,70,20,.25),transparent 55%),#05030d;font-family:"DM Sans",system-ui,sans-serif;color:#e6e2f5;animation:wzsf .5s ease}' +
      '@keyframes wzsf{from{opacity:0}}@keyframes wzst{0%,100%{opacity:.25}50%{opacity:1}}@keyframes wzsb{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}@keyframes wzsg{0%,100%{opacity:.55}50%{opacity:.95}}' +
      '#wzs .st{position:absolute;inset:0;pointer-events:none}#wzs .st i{position:absolute;width:2px;height:2px;border-radius:50%;background:#f3e3b0;animation:wzst 3.2s ease-in-out infinite}' +
      '#wzs .c{position:relative;max-width:440px;text-align:center;background:linear-gradient(180deg,rgba(24,18,46,.92),rgba(12,9,26,.94));border:1px solid rgba(201,168,76,.38);border-radius:26px;padding:34px 32px 28px;box-shadow:0 0 0 6px rgba(201,168,76,.05),0 30px 100px rgba(0,0,0,.75),0 0 80px rgba(124,92,191,.18)}' +
      '#wzs .c:before{content:"";position:absolute;left:50%;top:-1px;width:120px;height:1px;transform:translateX(-50%);background:linear-gradient(90deg,transparent,#e8c97a,transparent)}' +
      '#wzs .i{width:84px;height:84px;margin:0 auto 10px;animation:wzsb 5s ease-in-out infinite;filter:drop-shadow(0 0 18px rgba(232,201,122,.35))}' +
      '#wzs .e{font-size:11px;letter-spacing:.24em;text-transform:uppercase;color:#c9a84c;margin-bottom:10px}' +
      '#wzs h2{font-family:"Cormorant Garamond",Georgia,serif;font-style:italic;font-weight:500;font-size:34px;line-height:1.08;margin-bottom:12px;color:#f6efd8}' +
      '#wzs p{color:rgba(230,226,245,.68);line-height:1.55;margin-bottom:6px}' +
      '#wzs .r{margin:14px 0 2px;padding:10px 14px;border-radius:12px;background:rgba(201,168,76,.07);border:1px dashed rgba(201,168,76,.35);color:#f0d48a;font-family:"Cormorant Garamond",Georgia,serif;font-style:italic;font-size:18px;line-height:1.35}' +
      '#wzs .r b{display:block;font:500 10.5px "DM Sans",system-ui,sans-serif;font-style:normal;letter-spacing:.2em;text-transform:uppercase;color:rgba(201,168,76,.7);margin-top:4px}' +
      '#wzs button{margin-top:18px;border:1px solid rgba(201,168,76,.55);background:linear-gradient(180deg,rgba(201,168,76,.16),rgba(201,168,76,.05));color:#f0d48a;border-radius:999px;padding:10px 26px;font:inherit;font-weight:600;letter-spacing:.02em;cursor:pointer;transition:background .2s,transform .2s}#wzs button:hover{background:rgba(201,168,76,.22);transform:translateY(-1px)}#wzs button:focus-visible{outline:2px solid #e8c97a;outline-offset:3px}' +
      '#wzs small{display:block;margin-top:16px;color:rgba(230,226,245,.4);font-size:12px}' +
      '#wzf{position:fixed;left:50%;bottom:22px;transform:translateX(-50%);z-index:2147482000;background:linear-gradient(180deg,#1b1536,#120e26);border:1px solid rgba(201,168,76,.5);color:#f6efd8;border-radius:14px;padding:11px 18px;font:500 13.5px "DM Sans",system-ui,sans-serif;box-shadow:0 14px 40px rgba(0,0,0,.6),0 0 30px rgba(124,92,191,.2);max-width:92vw}#wzf b{color:#e8c97a;font-weight:600}' +
      '#wza{position:fixed;top:0;left:0;right:0;z-index:2147481000;background:linear-gradient(90deg,#15112b,#241a45 50%,#15112b);color:#efe8d0;text-align:center;padding:9px 44px;font:500 13.5px/1.45 "DM Sans",system-ui,sans-serif;border-bottom:1px solid rgba(201,168,76,.45);box-shadow:0 8px 30px rgba(0,0,0,.45)}' +
      '#wza em{font-style:normal;font-size:10.5px;letter-spacing:.2em;text-transform:uppercase;color:#c9a84c;margin-right:10px}' +
      '#wza button{position:absolute;right:10px;top:50%;transform:translateY(-50%);background:none;border:0;color:rgba(239,232,208,.7);font-size:18px;cursor:pointer}#wza button:hover{color:#f0d48a}' +
      '@media (prefers-reduced-motion:reduce){#wzs *,#wzs{animation:none!important}}';
    document.head.appendChild(s);
  }
  function esc(t) { var d = document.createElement('div'); d.textContent = t == null ? '' : String(t); return d.innerHTML; }

  function showOverlay(kind, d) {
    css();
    var off = kind === 'paused', sus = kind === 'suspended';
    var moon = '<svg class="i" viewBox="0 0 84 84" aria-hidden="true"><defs><linearGradient id="wzg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f6e7b4"/><stop offset="1" stop-color="#c9a84c"/></linearGradient></defs>' +
      (off ? '<path d="M54 12a30 30 0 1 0 18 52A25 25 0 0 1 54 12z" fill="url(#wzg)"/><path d="M66 18l1.6 4.2 4.2 1.6-4.2 1.6L66 29.6l-1.6-4.2-4.2-1.6 4.2-1.6z" fill="#f6e7b4"/><circle cx="72" cy="40" r="1.6" fill="#f6e7b4"/><circle cx="58" cy="8" r="1.2" fill="#f6e7b4"/>' :
        '<path d="M16 68L58 26" stroke="url(#wzg)" stroke-width="5" stroke-linecap="round"/><path d="M58 26l6-6" stroke="#fff6d8" stroke-width="5" stroke-linecap="round"/><path d="M64 8l2.4 6.2L72.6 16.6l-6.2 2.4L64 25.2l-2.4-6.2-6.2-2.4 6.2-2.4z" fill="#f6e7b4"/><path d="M28 14l1.4 3.6 3.6 1.4-3.6 1.4L28 24l-1.4-3.6-3.6-1.4 3.6-1.4z" fill="#c9a84c"/><circle cx="72" cy="48" r="2" fill="#f6e7b4"/><circle cx="40" cy="12" r="1.4" fill="#c9a84c"/>') + '</svg>';
    var stars = ''; for (var k = 0; k < 36; k++) stars += '<i style="left:' + ((k * 37 + 11) % 100) + '%;top:' + ((k * 53 + 7) % 100) + '%;animation-delay:' + ((k % 9) * .35) + 's"></i>';
    var html = '<div class="st" aria-hidden="true">' + stars + '</div><div class="c">' + moon +
      '<div class="e">' + (sus ? 'The door is sealed' : off ? 'The lamps are out' : 'Mending in progress') + '</div>' +
      '<h2>' + (sus ? 'This account is resting' : off ? 'The tower is closed for now' : 'The wizard is mending a spell') + '</h2>' +
      '<p>' + (sus ? 'An administrator has suspended this account' + (d.until ? ' until ' + new Date(d.until * 1000).toLocaleString() : '') + '. Your data is untouched.' : off ? 'Every spell has been put to sleep. Nothing is lost, and everything wakes together when the wizard returns.' : 'A few enchantments are being tended to. It won\u2019t take long.') + '</p>' +
      (d.reason ? '<div class="r">\u201c' + esc(d.reason) + '\u201d<b>A note from the wizard</b></div>' : '') +
      (sus ? '<button id="wzs-r">Back to the homepage</button><small>Think this is a mistake? Write to ag@wizardecosystem.dev.</small></div>' : '<button id="wzs-r">Knock again</button><small>The door opens by itself the moment the spells wake.</small></div>');
    if (!overlay) { overlay = document.createElement('div'); overlay.id = 'wzs'; overlay.setAttribute('role', 'alertdialog'); (document.body||document.documentElement).appendChild(overlay); }
    overlay.innerHTML = html;
    overlay.querySelector('#wzs-r').onclick = function () { if (sus) location.href = 'https://wizardecosystem.dev/'; else location.reload(); };
    if (!sus && !poll) poll = setInterval(function () {
      origFetch(API + '/api/announcement', {cache: 'no-store'}).then(function (r) { if (r.ok) location.reload(); }).catch(function () {});
    }, 20000);
  }
  function showFeature(d) {
    css();
    if (!feat) { feat = document.createElement('div'); feat.id = 'wzf'; (document.body||document.documentElement).appendChild(feat); }
    feat.innerHTML = '<b>\u263e Resting</b> &nbsp;' + esc(d.error || 'This spell is resting for a while. Try again soon.');
    clearTimeout(featTimer); featTimer = setTimeout(function () { if (feat) { feat.remove(); feat = null; } }, 7000);
  }

  window.fetch = function () {
    return origFetch.apply(null, arguments).then(function (res) {
      if (res.status === 503 && /json/.test(res.headers.get('content-type') || '')) {
        res.clone().json().then(function (d) {
          if (!d || !d.status) return;
          if (d.status === 'paused') showOverlay('paused', d);
          else if (d.status === 'maintenance') showOverlay('maintenance', d);
          else if (d.status === 'feature_paused') showFeature(d);
        }).catch(function () {});
      }
      else if ((res.status === 403 || res.status === 401) && /json/.test(res.headers.get('content-type') || '')) {
        res.clone().json().then(function (d) { if (d && (d.status === 'suspended' || d.suspended)) showOverlay('suspended', d); }).catch(function () {});
      }
      return res;
    });
  };

  if (tag && tag.dataset.announcements === '1') {
    var closed = ''; try { closed = sessionStorage.getItem('wzs-ann') || ''; } catch (e) {}
    window.fetch(API + '/api/announcement').then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
      if (!d || !d.announcement || closed === d.announcement) return;
      css(); var b = document.createElement('div'); b.id = 'wza';
      b.innerHTML = '<em>\u2726 From the wizard</em>' + esc(d.announcement) + '<button aria-label="Dismiss">\u00d7</button>';
      (document.body||document.documentElement).appendChild(b);
      // push the page (and anything pinned to the top) down so the bar covers nothing
      var h = b.offsetHeight, moved = [];
      try {
        document.body.style.paddingTop = (parseFloat(getComputedStyle(document.body).paddingTop) + h) + 'px';
        Array.prototype.forEach.call(document.body.querySelectorAll('*'), function (el) {
          if (el === b || el.closest('#wzs,#wzf')) return;
          var cs = getComputedStyle(el);
          if ((cs.position === 'fixed' || cs.position === 'sticky') && parseFloat(cs.top) === 0) { moved.push([el, el.style.top]); el.style.top = h + 'px'; }
        });
      } catch (e) {}
      var undo = function () { b.remove(); try { document.body.style.paddingTop = ''; moved.forEach(function (m) { m[0].style.top = m[1]; }); } catch (e) {} };
      b.querySelector('button').onclick = function () { undo(); try { sessionStorage.setItem('wzs-ann', d.announcement); } catch (e) {} };
    }).catch(function () {});
  }
})();
