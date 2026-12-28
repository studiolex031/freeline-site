/* FreeLine — PostHog (EU-moln), privacy-först.
 *
 * Projekt: FreeLine (EU Cloud, projekt-ID 413378), session recording
 * avstängd även i projektinställningarna. På localhost laddas ingen SDK
 * och inga events skickas, så testtrafik inte förorenar funneldatan.
 *
 * Design: cookieless_mode "always" (Alexanders beslut 2026-12-22 för
 * cross-page-funnel): inget sparas i webbläsaren, PostHog räknar besökare
 * med en server-side hash (dagligt roterande salt, IP/UA/hostname) så
 * steget recorder → audio-studio → checkout kan sys ihop samma dag.
 * Kräver "Enable cookieless tracking" på i projektinställningarna
 * (Settings > Project > Web analytics), annars kastas events.
 * Ingen autocapture, ingen session recording, inga personprofiler,
 * DNT respekteras. GoatCounter ligger kvar som publik
 * räknare; PostHog mäter funneln (inspelning → export → CTA → checkout).
 * Inga personuppgifter i events: inga filnamn, namn eller e-post.
 *
 * Sidorna anropar window.freelineTrack(event, props) eller sätter
 * data-track="event" (+ valfri data-track-props='{"nyckel":"värde"}')
 * på knappar/länkar. Om PostHog blockeras (adblock, offline) är
 * anropen tysta no-ops — mätningen får aldrig bryta sidan.
 */
(function () {
  "use strict";

  /* Publik klientnyckel för PostHog-projektet FreeLine (EU). */
  var POSTHOG_PROJECT_KEY = "phc_xe3cWpNxzVt355xdgpvegNkLRdWUZ4Lx7dkNBRNCGPDu";

  var queue = [];
  var ready = false;

  function flush() {
    if (!ready || !consented() || !window.posthog || typeof window.posthog.capture !== "function") return;
    while (queue.length) {
      var item = queue.shift();
      try { window.posthog.capture(item[0], item[1]); } catch (e) { /* mätning får aldrig bryta sidan */ }
    }
  }

  /* Paket A: PostHog laddas/skickar bara efter statistik-samtycke.
     Före val, vid avslag och efter återkallelse kastas events tyst —
     de köas eller lagras aldrig. */
  function consented() {
    return /(?:^|; )fl_cookie_consent=v%3D1\.stats%3D1\./.test(document.cookie) ||
      /(?:^|; )fl_cookie_consent=v=1\.stats=1\./.test(document.cookie);
  }

  window.freelineTrackQueue = queue; /* synlig för test/felsökning */
  window.freelineTrack = function (event, props) {
    if (!event || typeof event !== "string") return;
    if (!consented()) return;
    queue.push([event, props || {}]);
    flush();
  };

  /* Klick-events via data-track-attribut (delegerat, funkar även för
     element som visas senare). */
  document.addEventListener("click", function (ev) {
    var el = ev.target && ev.target.closest ? ev.target.closest("[data-track]") : null;
    if (!el) return;
    var props = {};
    var raw = el.getAttribute("data-track-props");
    if (raw) {
      try { props = JSON.parse(raw); } catch (e) { props = {}; }
    }
    window.freelineTrack(el.getAttribute("data-track"), props);
  }, true);

  var isLocal = location.protocol === "file:" ||
    /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/.test(location.hostname);
  var dnt = navigator.doNotTrack === "1" || window.doNotTrack === "1";
  if (!POSTHOG_PROJECT_KEY || isLocal || dnt) return; /* köade events kastas tyst vid sidbyte */

  var sdkLoading = false;
  function loadSdk() {
  if (sdkLoading || !consented()) return;
  sdkLoading = true;
  var script = document.createElement("script");
  script.async = true;
  script.src = "https://eu-assets.i.posthog.com/static/array.js";
  script.onload = function () {
    if (!window.posthog || typeof window.posthog.init !== "function") return;
    window.posthog.init(POSTHOG_PROJECT_KEY, {
      api_host: "https://eu.i.posthog.com",
      ui_host: "https://eu.posthog.com",
      cookieless_mode: "always",
      persistence: "memory",
      person_profiles: "never",
      autocapture: false,
      capture_pageview: true,
      capture_pageleave: false,
      capture_performance: false,
      disable_session_recording: true,
      disable_surveys: true,
      respect_dnt: true,
      /* Skicka direkt i stället för batch: checkout_click måste hinna
         iväg innan webbläsaren lämnar sidan mot Stripe. Låg volym. */
      request_batching: false,
      loaded: function () {
        ready = true;
        flush();
      }
    });
  };
  script.onerror = function () { /* blockerad/offline: tyst, sidan opåverkad */ };
  document.head.appendChild(script);
  }
  window.addEventListener("fl-consent-change", function (e) {
    if (e.detail && e.detail.stats) {
      if (window.posthog && window.posthog.opt_in_capturing) {
        try { window.posthog.opt_in_capturing(); } catch (err) {}
        ready = true;
        flush();
      }
      loadSdk();
    } else {
      ready = false;
      queue.length = 0;
      if (window.posthog && window.posthog.opt_out_capturing) {
        try { window.posthog.opt_out_capturing(); } catch (err) {}
      }
    }
  });
  loadSdk();
})();
