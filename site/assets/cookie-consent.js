/* FreeLine cookie consent — Paket A (2026-12-23).
 * Statistics (Google Analytics, PostHog EU cookieless, GoatCounter) load
 * ONLY after statistics consent. Before a choice, and after rejection or
 * withdrawal, measurement calls are dropped — never queued or stored.
 * GA is enabled per page via data-ga-id (only pages that already had GA).
 * PostHog/GoatCounter are enabled per page via data-stats (only pages
 * that already had them). No new measurement is added anywhere.
 * Consent choice: first-party cookie fl_cookie_consent, 6 months,
 * SameSite=Lax, Secure on https, path=/. Value: version, choice, timestamp.
 */
(function () {
  'use strict';
  var script = document.currentScript;
  var GA_ID = (script && script.getAttribute('data-ga-id')) || '';
  var STATS = ((script && script.getAttribute('data-stats')) || '').split(',');
  var HAS_GC = STATS.indexOf('goatcounter') !== -1;
  var COOKIE = 'fl_cookie_consent';
  var LANG = (document.documentElement.getAttribute('lang') || 'sv').indexOf('en') === 0 ? 'en' : 'sv';
  var POLICY_URL = LANG === 'en' ? '/integritet/en/' : '/integritet/';

  var T = LANG === 'en' ? {
    title: 'Your cookie choice',
    text: 'We use necessary cookies to make FreeLine work. If you accept statistics, we use Google Analytics, PostHog (EU, without cookies) and GoatCounter to see which products and offers lead to trials, so we can improve our services. You can change or withdraw your choice at any time via Cookie settings.',
    accept: 'Accept statistics', reject: 'Necessary only', settings: 'Settings',
    settingsTitle: 'Cookie settings',
    settingsIntro: 'Choose what may be used. You can change or withdraw your choice at any time via Cookie settings in the footer.',
    necessary: 'Necessary', necessaryText: 'Required for security, forms, payment and remembering your cookie choice.', alwaysOn: 'Always on',
    statistics: 'Statistics', statisticsText: 'Google Analytics, PostHog (EU, cookieless — no cookies, no person profiles, no recording) and GoatCounter help us understand visits, clicks and which offers lead to trials.',
    marketing: 'Marketing', marketingText: 'Not used right now. No advertising pixels are loaded on this website.', off: 'Off',
    save: 'Save choice', close: 'Close cookie settings',
    footerSettings: 'Cookie settings', footerPolicy: 'Privacy and cookies'
  } : {
    title: 'Ditt val om cookies',
    text: 'Vi använder nödvändiga cookies för att FreeLine ska fungera. Om du accepterar statistik använder vi Google Analytics, PostHog (EU, utan cookies) och GoatCounter för att se vilka produkter och erbjudanden som leder till provperioder, så att vi kan förbättra tjänsterna. Du kan ändra eller återkalla valet när som helst via Cookieinställningar.',
    accept: 'Acceptera statistik', reject: 'Endast nödvändiga', settings: 'Inställningar',
    settingsTitle: 'Cookieinställningar',
    settingsIntro: 'Välj vad som får användas. Du kan ändra eller återkalla valet när som helst via Cookieinställningar i sidfoten.',
    necessary: 'Nödvändiga', necessaryText: 'Krävs för säkerhet, formulär, betalning och för att komma ihåg ditt cookieval.', alwaysOn: 'Alltid på',
    statistics: 'Statistik', statisticsText: 'Google Analytics, PostHog (EU, utan cookies — inga personprofiler, ingen inspelning) och GoatCounter hjälper oss att förstå besök, klick och vilka erbjudanden som leder till provperioder.',
    marketing: 'Marknadsföring', marketingText: 'Används inte just nu. Inga annonspixlar laddas på den här webbplatsen.', off: 'Av',
    save: 'Spara val', close: 'Stäng cookieinställningar',
    footerSettings: 'Cookieinställningar', footerPolicy: 'Integritet och cookies'
  };

  function readChoice() {
    var m = document.cookie.match(new RegExp('(?:^|; )' + COOKIE + '=([^;]*)'));
    if (!m) return null;
    try {
      var parts = {};
      decodeURIComponent(m[1]).split('.').forEach(function (p) {
        var i = p.indexOf('='); if (i > 0) parts[p.slice(0, i)] = p.slice(i + 1);
      });
      if (parts.v !== '1' || (parts.stats !== '0' && parts.stats !== '1')) return null;
      return parts.stats === '1';
    } catch (e) { return null; }
  }
  function writeChoice(stats) {
    var val = 'v=1.stats=' + (stats ? '1' : '0') + '.ts=' + Math.floor(Date.now() / 1000);
    var exp = new Date(Date.now() + 182 * 24 * 3600 * 1000).toUTCString();
    document.cookie = COOKIE + '=' + encodeURIComponent(val) + '; expires=' + exp +
      '; path=/; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : '');
  }
  function deleteGaCookies() {
    var names = document.cookie.split(';').map(function (c) { return c.trim().split('=')[0]; })
      .filter(function (n) { return n === '_ga' || n.indexOf('_ga_') === 0; });
    var host = location.hostname;
    var domains = ['', host, '.' + host];
    var parts = host.split('.');
    if (parts.length > 2) domains.push('.' + parts.slice(-2).join('.'));
    names.forEach(function (n) {
      domains.forEach(function (d) {
        document.cookie = n + '=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/' + (d ? '; domain=' + d : '');
      });
    });
  }
  function deleteCpa() {
    try {
      sessionStorage.removeItem('cpa_checkout');
      sessionStorage.removeItem('cpa_tack_done');
    } catch (e) {}
  }

  var choice = readChoice();
  var gaLoaded = false, gcLoaded = false, gcOriginal = null;
  window.dataLayer = window.dataLayer || [];
  function rawGtag() { window.dataLayer.push(arguments); }
  /* Drop every measurement call until statistics consent exists. */
  window.gtag = function () {
    if (choice !== true) return;
    rawGtag.apply(null, arguments);
  };

  function loadGA() {
    if (!GA_ID) return;
    window['ga-disable-' + GA_ID] = false;
    if (!gaLoaded) {
      gaLoaded = true;
      rawGtag('consent', 'default', {
        analytics_storage: 'denied', ad_storage: 'denied',
        ad_user_data: 'denied', ad_personalization: 'denied'
      });
      rawGtag('consent', 'update', {
        analytics_storage: 'granted', ad_storage: 'denied',
        ad_user_data: 'denied', ad_personalization: 'denied'
      });
      rawGtag('js', new Date());
      rawGtag('config', GA_ID);
      var s = document.createElement('script');
      s.async = true;
      s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(GA_ID);
      document.head.appendChild(s);
    } else {
      rawGtag('consent', 'update', {
        analytics_storage: 'granted', ad_storage: 'denied',
        ad_user_data: 'denied', ad_personalization: 'denied'
      });
      rawGtag('event', 'page_view', { page_location: location.href, page_title: document.title });
    }
  }
  function stopGA() {
    if (GA_ID) {
      window['ga-disable-' + GA_ID] = true;
      if (gaLoaded) rawGtag('consent', 'update', {
        analytics_storage: 'denied', ad_storage: 'denied',
        ad_user_data: 'denied', ad_personalization: 'denied'
      });
    }
    deleteGaCookies();
  }
  function loadGC() {
    if (!HAS_GC) return;
    if (gcOriginal) { window.goatcounter = gcOriginal; gcOriginal = null; return; }
    if (gcLoaded) return;
    gcLoaded = true;
    var s = document.createElement('script');
    s.async = true;
    s.setAttribute('data-goatcounter', 'https://fjordtone.goatcounter.com/count');
    s.src = 'https://gc.zgo.at/count.js';
    document.head.appendChild(s);
  }
  function stopGC() {
    if (window.goatcounter && window.goatcounter.count && !gcOriginal) {
      gcOriginal = window.goatcounter;
    }
    window.goatcounter = { count: function () {} };
  }
  function notify() {
    try {
      window.dispatchEvent(new CustomEvent('fl-consent-change', { detail: { stats: choice === true } }));
    } catch (e) {}
  }

  if (choice === true) { loadGA(); loadGC(); }
  else {
    /* Attribution storage from before the banner must not be used
       before consent; GA cookies are deleted on rejection/withdrawal. */
    deleteCpa();
    if (choice === false) { if (GA_ID) window['ga-disable-' + GA_ID] = true; deleteGaCookies(); }
  }

  var CSS = ''
    + '.cc-banner{position:fixed;left:14px;right:14px;bottom:14px;z-index:2147483000;max-width:1060px;margin:0 auto;background:#f8fafc;color:#0f172a;border-radius:22px;border-top:4px solid #a78bfa;padding:20px;box-shadow:0 24px 70px rgba(0,0,0,.42);font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;text-align:left}'
    + '.cc-banner h2{margin:0 0 8px;font-size:21px;letter-spacing:-.02em;color:#0f172a}'
    + '.cc-banner p{margin:0;color:#334155;line-height:1.55;font-size:15px}'
    + '.cc-actions{display:flex;flex-direction:column;gap:9px;margin-top:16px}'
    + '.cc-row{display:grid;grid-template-columns:1fr 1fr;gap:9px}'
    + '.cc-btn{min-height:50px;border-radius:14px;border:2px solid #0f172a;background:#0f172a;color:#fff;font:inherit;font-weight:800;cursor:pointer;padding:12px}'
    + '.cc-btn.secondary{background:#fff;color:#0f172a}'
    + '.cc-link{border:0;background:transparent;color:#0f172a;font:inherit;font-weight:800;text-decoration:underline;text-underline-offset:4px;cursor:pointer;padding:7px}'
    + '.cc-backdrop{position:fixed;inset:0;z-index:2147483001;background:rgba(2,6,23,.68);display:grid;align-items:end;padding:14px}'
    + '.cc-modal{width:min(620px,100%);max-height:88vh;overflow:auto;margin:0 auto;background:#f8fafc;color:#0f172a;border-radius:24px;padding:22px;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;text-align:left}'
    + '.cc-modal h2{font-size:25px;margin:0 0 8px;letter-spacing:-.03em;color:#0f172a}'
    + '.cc-modal p{color:#475569;line-height:1.55}'
    + '.cc-head{display:flex;justify-content:space-between;gap:16px;align-items:flex-start}'
    + '.cc-close{border:1px solid #cbd5e1;background:#fff;border-radius:999px;width:42px;height:42px;font-size:22px;cursor:pointer;flex:0 0 auto}'
    + '.cc-cat{display:grid;grid-template-columns:1fr auto;gap:16px;align-items:center;border:1px solid #e2e8f0;background:#fff;border-radius:16px;padding:16px;margin-top:12px}'
    + '.cc-cat b{display:block;margin-bottom:5px}.cc-cat span{color:#64748b;line-height:1.45}'
    + '.cc-always{font-size:12px;font-weight:900;text-transform:uppercase;letter-spacing:.06em;color:#0369a1;background:#e0f2fe;border-radius:999px;padding:7px 9px;white-space:nowrap}'
    + '.cc-switch{position:relative;width:56px;height:32px;flex:0 0 auto}'
    + '.cc-switch input{position:absolute;opacity:0;inset:0;cursor:pointer;margin:0}'
    + '.cc-track{position:absolute;inset:0;background:#cbd5e1;border-radius:999px;transition:.2s;pointer-events:none}'
    + '.cc-track:after{content:"";position:absolute;width:26px;height:26px;left:3px;top:3px;background:#fff;border-radius:50%;box-shadow:0 2px 8px rgba(0,0,0,.25);transition:.2s}'
    + '.cc-switch input:checked+.cc-track{background:#0284c7}'
    + '.cc-switch input:checked+.cc-track:after{transform:translateX(24px)}'
    + '.cc-modal-actions{display:grid;grid-template-columns:1fr;gap:9px;margin-top:18px}'
    + '.cc-banner button:focus-visible,.cc-modal button:focus-visible,.cc-switch input:focus-visible+.cc-track{outline:3px solid #38bdf8;outline-offset:3px}'
    + '.cc-footer-links{display:inline-flex;flex-wrap:wrap;gap:8px 18px;margin:10px 18px;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;font-size:14px}'
    + '.cc-footer-links button,.cc-footer-links a{background:none;border:0;padding:0;font:inherit;font-weight:700;color:inherit;text-decoration:underline;text-underline-offset:4px;cursor:pointer}'
    + '@media(min-width:760px){.cc-banner{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:22px;align-items:center}.cc-actions{margin-top:0;min-width:330px}.cc-backdrop{align-items:center}.cc-modal-actions{grid-template-columns:1fr 1fr 1fr}}'
    + '@media(max-width:420px){.cc-btn{padding:11px 8px;font-size:14px}}'
    + '@media(prefers-reduced-motion:reduce){.cc-track,.cc-track:after{transition:none}}';

  var bannerEl = null, modalEl = null, lastFocus = null;
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function removeBanner() { if (bannerEl) { bannerEl.remove(); bannerEl = null; } }
  function closeModal() {
    if (modalEl) { modalEl.remove(); modalEl = null; }
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  function setChoice(stats) {
    choice = !!stats;
    writeChoice(choice);
    removeBanner();
    closeModal();
    if (choice) { loadGA(); loadGC(); }
    else { stopGA(); stopGC(); deleteCpa(); }
    notify();
  }
  function openSettings() {
    lastFocus = document.activeElement;
    closeModal();
    var backdrop = el('div', 'cc-backdrop');
    var modal = el('section', 'cc-modal');
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'cc-settings-title');
    var head = el('div', 'cc-head');
    var headText = el('div');
    var h = el('h2', null, T.settingsTitle); h.id = 'cc-settings-title';
    headText.appendChild(h);
    headText.appendChild(el('p', null, T.settingsIntro));
    var close = el('button', 'cc-close', '×');
    close.type = 'button'; close.setAttribute('aria-label', T.close);
    close.addEventListener('click', closeModal);
    head.appendChild(headText); head.appendChild(close);
    modal.appendChild(head);
    function category(name, text, right) {
      var c = el('div', 'cc-cat');
      var d = el('div');
      d.appendChild(el('b', null, name));
      d.appendChild(el('span', null, text));
      c.appendChild(d); c.appendChild(right);
      return c;
    }
    modal.appendChild(category(T.necessary, T.necessaryText, el('span', 'cc-always', T.alwaysOn)));
    var label = el('label', 'cc-switch');
    var input = document.createElement('input');
    input.type = 'checkbox'; input.checked = choice === true;
    input.setAttribute('aria-label', T.statistics);
    label.appendChild(input);
    label.appendChild(el('span', 'cc-track'));
    modal.appendChild(category(T.statistics, T.statisticsText, label));
    modal.appendChild(category(T.marketing, T.marketingText, el('span', 'cc-always', T.off)));
    var actions = el('div', 'cc-modal-actions');
    var save = el('button', 'cc-btn', T.save); save.type = 'button';
    save.addEventListener('click', function () { setChoice(input.checked); });
    var accept = el('button', 'cc-btn secondary', T.accept); accept.type = 'button';
    accept.addEventListener('click', function () { setChoice(true); });
    var reject = el('button', 'cc-btn secondary', T.reject); reject.type = 'button';
    reject.addEventListener('click', function () { setChoice(false); });
    actions.appendChild(save); actions.appendChild(accept); actions.appendChild(reject);
    modal.appendChild(actions);
    backdrop.appendChild(modal);
    backdrop.addEventListener('click', function (e) { if (e.target === backdrop) closeModal(); });
    document.body.appendChild(backdrop);
    modalEl = backdrop;
    input.focus();
  }
  function showBanner() {
    if (choice !== null || bannerEl) return;
    var banner = el('section', 'cc-banner');
    banner.setAttribute('role', 'region');
    banner.setAttribute('aria-labelledby', 'cc-banner-title');
    var textWrap = el('div');
    var h = el('h2', null, T.title); h.id = 'cc-banner-title';
    textWrap.appendChild(h);
    textWrap.appendChild(el('p', null, T.text));
    var actions = el('div', 'cc-actions');
    var row = el('div', 'cc-row');
    var accept = el('button', 'cc-btn', T.accept); accept.type = 'button';
    accept.addEventListener('click', function () { setChoice(true); });
    var reject = el('button', 'cc-btn secondary', T.reject); reject.type = 'button';
    reject.addEventListener('click', function () { setChoice(false); });
    row.appendChild(accept); row.appendChild(reject);
    var settings = el('button', 'cc-link', T.settings); settings.type = 'button';
    settings.addEventListener('click', openSettings);
    actions.appendChild(row); actions.appendChild(settings);
    banner.appendChild(textWrap); banner.appendChild(actions);
    document.body.appendChild(banner);
    bannerEl = banner;
  }
  function injectFooterLinks() {
    var existing = document.querySelectorAll('[data-cc-settings]');
    for (var i = 0; i < existing.length; i++) {
      existing[i].addEventListener('click', openSettings);
    }
    if (document.querySelector('.cc-footer-links')) return;
    var wrap = el('span', 'cc-footer-links');
    var btn = el('button', null, T.footerSettings); btn.type = 'button';
    btn.addEventListener('click', openSettings);
    var a = el('a', null, T.footerPolicy);
    a.href = POLICY_URL;
    wrap.appendChild(btn); wrap.appendChild(a);
    var footer = document.querySelector('footer');
    if (footer) footer.appendChild(wrap);
    else {
      var f = el('footer');
      f.appendChild(wrap);
      document.body.appendChild(f);
    }
  }
  function init() {
    var style = el('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    injectFooterLinks();
    showBanner();
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && modalEl) closeModal();
    });
  }
  window.CookieConsent = {
    openSettings: openSettings,
    getChoice: function () { return choice; },
    setChoice: setChoice
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
