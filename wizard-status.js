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
    s.textContent = '#wzs{position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;padding:20px;background:rgba(6,4,14,.94);backdrop-filter:blur(10px);font-family:"DM Sans",system-ui,sans-serif;color:#e6e2f5;animation:wzsf .25s ease}' +
      '@keyframes wzsf{from{opacity:0}}#wzs .c{max-width:420px;text-align:center;background:#0f0c20;border:1px solid rgba(201,168,76,.35);border-radius:22px;padding:34px 30px;box-shadow:0 30px 90px rgba(0,0,0,.7)}' +
      '#wzs .i{font-size:44px;margin-bottom:6px}#wzs h2{font-family:"Cormorant Garamond",Georgia,serif;font-weight:500;font-size:30px;line-height:1.1;margin-bottom:8px}' +
      '#wzs p{color:rgba(230,226,245,.65);line-height:1.5;margin-bottom:6px}#wzs .r{color:#e8c97a;font-weight:500}' +
      '#wzs button{margin-top:16px;border:1px solid rgba(201,168,76,.5);background:transparent;color:#e8c97a;border-radius:11px;padding:9px 20px;font:inherit;font-weight:600;cursor:pointer}#wzs button:hover{background:rgba(201,168,76,.12)}' +
      '#wzs small{display:block;margin-top:14px;color:rgba(230,226,245,.4);font-size:12px}' +
      '#wzf{position:fixed;left:50%;bottom:22px;transform:translateX(-50%);z-index:2147482000;background:#15112b;border:1px solid rgba(240,168,50,.5);color:#ffe3ad;border-radius:12px;padding:10px 18px;font:500 13.5px "DM Sans",system-ui,sans-serif;box-shadow:0 14px 40px rgba(0,0,0,.6);max-width:92vw}' +
      '#wza{position:fixed;top:0;left:0;right:0;z-index:2147481000;background:linear-gradient(90deg,#3a2a0c,#2a1f09);color:#ffe3ad;text-align:center;padding:9px 40px;font:500 13.5px "DM Sans",system-ui,sans-serif;border-bottom:1px solid rgba(240,168,50,.4)}' +
      '#wza button{position:absolute;right:10px;top:50%;transform:translateY(-50%);background:none;border:0;color:inherit;font-size:18px;cursor:pointer}';
    document.head.appendChild(s);
  }
  function esc(t) { var d = document.createElement('div'); d.textContent = t == null ? '' : String(t); return d.innerHTML; }

  function showOverlay(kind, d) {
    css();
    var off = kind === 'paused';
    var html = '<div class="c"><div class="i">' + (off ? '⏻' : '🔧') + '</div><h2>' + (off ? 'Wizard Ecosystem is switched off' : 'Back soon') + '</h2>' +
      '<p>' + (off ? 'Everything is paused for a moment. Your data is safe.' : 'We are doing some maintenance.') + '</p>' +
      (d.reason ? '<p class="r">' + esc(d.reason) + '</p>' : '') +
      '<button id="wzs-r">Try again</button><small>This page checks again by itself.</small></div>';
    if (!overlay) { overlay = document.createElement('div'); overlay.id = 'wzs'; overlay.setAttribute('role', 'alertdialog'); document.body.appendChild(overlay); }
    overlay.innerHTML = html;
    overlay.querySelector('#wzs-r').onclick = function () { location.reload(); };
    if (!poll) poll = setInterval(function () {
      origFetch(API + '/api/announcement', {cache: 'no-store'}).then(function (r) { if (r.ok) location.reload(); }).catch(function () {});
    }, 20000);
  }
  function showFeature(d) {
    css();
    if (!feat) { feat = document.createElement('div'); feat.id = 'wzf'; document.body.appendChild(feat); }
    feat.textContent = '⏸ ' + (d.error || 'This part of Wizard is paused right now.');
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
      return res;
    });
  };

  if (tag && tag.dataset.announcements === '1') {
    var closed = ''; try { closed = sessionStorage.getItem('wzs-ann') || ''; } catch (e) {}
    origFetch(API + '/api/announcement').then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
      if (!d || !d.announcement || closed === d.announcement) return;
      css(); var b = document.createElement('div'); b.id = 'wza';
      b.innerHTML = esc(d.announcement) + '<button aria-label="Dismiss">×</button>';
      b.querySelector('button').onclick = function () { b.remove(); try { sessionStorage.setItem('wzs-ann', d.announcement); } catch (e) {} };
      document.body.appendChild(b);
    }).catch(function () {});
  }
})();