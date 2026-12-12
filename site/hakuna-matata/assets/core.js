/* Hakuna Matata — ren logik utan DOM. Testas i Node (tests/test.js). */
(function (root) {
  'use strict';
  var STRIPE_URL = 'https://buy.stripe.com/14AdR88k01sn8f30U0g7e0N';
  var SITE_URL = 'https://freeline.se/hakuna-matata/';

  var PEPP = [
    'Allt blir bra. Inte alltid direkt — men det blir bra. ☀️',
    'Du har klarat 100 % av dina svåraste dagar hittills. 💪',
    'Det här är ett kapitel, inte hela boken. 📖',
    'Släpp det du inte kan styra. Håll fast vid det du kan. 🌿',
    'En liten sak i taget är fortfarande framåt. 🐢✨',
    'Du förtjänar samma snällhet som du ger andra. 💛',
    'Moln är tillfälliga. Himlen finns kvar bakom dem. 🌤️',
    'Idag räcker det att du försöker. Det är nog. 🌈',
    'Andas in lugn. Andas ut bekymmer. 🕊️',
    'Någonstans ler någon för att du finns. 😊',
    'Du behöver inte ha alla svar idag. Vila är också ett svar. 🌙',
    'Små steg, varma tankar, ny dag. Det räcker långt. 🌻'
  ];

  var MOODS = [
    { id: 'tungt', emoji: '😔', label: 'Tungt', reply: 'Tunga dagar är också dagar som går över. Du behöver inte lösa allt idag — bara ta nästa lilla andetag. 🌧️➡️☀️' },
    { id: 'orolig', emoji: '😟', label: 'Orolig', reply: 'Oro betyder att du bryr dig. Lägg ner axlarna, andas ut långsamt. Det mesta ordnar sig, ett steg i taget. 🌿' },
    { id: 'okej', emoji: '😐', label: 'Okej', reply: 'En helt okej dag är en bra grund. Låt oss göra den lite ljusare. ✨' },
    { id: 'bra', emoji: '🙂', label: 'Bra', reply: 'Där är den! Behåll den känslan — och skicka lite solsken vidare till någon idag. 💛' },
    { id: 'toppen', emoji: '🤩', label: 'Toppen', reply: 'Strålande! Spara energin på solväggen och dela den med en vän. 🌈' }
  ];

  var CURATED = [
    { text: 'Allt blir bra till slut. Blir det inte bra är det inte slutet ännu.', from: 'Kuraterad pepp' },
    { text: 'Du är starkare än stormen — du har redan ridit ut värre.', from: 'Kuraterad pepp' },
    { text: 'En dag i taget. En timme i taget. Ett andetag i taget.', from: 'Kuraterad pepp' },
    { text: 'Solen går upp igen, även efter den längsta natten.', from: 'Kuraterad pepp' }
  ];

  var CHALLENGE_DAYS = [
    'Skicka solsken till en vän ☀️', 'Skriv tre saker du är tacksam för 💚',
    'Andas med solen i tre varv 🌤️', 'Gå ut och känn luften i 5 minuter 🌿',
    'Säg något snällt till dig själv i spegeln 💛', 'Lyssna på ett ljudlandskap i 5 minuter 🎵',
    'Fira veckan: dela ett peppkort 🌈'
  ];

  /* Ljudlandskap: ackord (Hz), skala för meloditoner, naturlager, tempo.
     Allt syntetiseras med WebAudio — inga inspelade eller skyddade låtar. */
  var SOUNDSCAPES = {
    soluppgang: {
      name: 'Soluppgång', emoji: '🌅', free: true, nature: 'birds',
      desc: 'Varma majackord, mjuk marimba och morgonfåglar.',
      chords: [[130.81, 196.00, 246.94, 329.63], [110.00, 164.81, 261.63, 329.63],
               [87.31, 130.81, 220.00, 329.63], [98.00, 146.83, 246.94, 293.66]],
      scale: [523.25, 587.33, 659.25, 783.99, 880.00, 1046.50],
      chordSeconds: 9, noteEvery: [1.6, 3.0], padCutoff: 900, natureGain: 0.05
    },
    regnskog: {
      name: 'Regnskog', emoji: '🌿', free: false, nature: 'rain',
      desc: 'Mjukt regn, droppande klocktoner och djupa gröna ackord.',
      chords: [[73.42, 110.00, 174.61, 261.63], [65.41, 98.00, 164.81, 246.94],
               [87.31, 130.81, 174.61, 261.63], [98.00, 146.83, 220.00, 293.66]],
      scale: [587.33, 698.46, 783.99, 880.00, 1046.50, 1174.66],
      chordSeconds: 10, noteEvery: [1.2, 2.6], padCutoff: 700, natureGain: 0.09
    },
    havsbris: {
      name: 'Havsbris', emoji: '🌊', free: false, nature: 'waves',
      desc: 'Långsamma vågor, öppna ackord och sparsmakade klockor.',
      chords: [[98.00, 146.83, 220.00, 329.63], [87.31, 130.81, 196.00, 293.66],
               [110.00, 164.81, 246.94, 329.63], [82.41, 123.47, 196.00, 246.94]],
      scale: [493.88, 587.33, 659.25, 739.99, 880.00, 987.77],
      chordSeconds: 11, noteEvery: [2.2, 4.2], padCutoff: 800, natureGain: 0.12
    },
    stjarnhimmel: {
      name: 'Stjärnhimmel', emoji: '✨', free: false, nature: 'night',
      desc: 'Glesa nattackord, glittrande toner och stilla luft.',
      chords: [[110.00, 164.81, 261.63, 392.00], [87.31, 130.81, 220.00, 349.23],
               [98.00, 146.83, 246.94, 392.00], [82.41, 123.47, 196.00, 329.63]],
      scale: [659.25, 783.99, 880.00, 1046.50, 1318.51, 1567.98],
      chordSeconds: 12, noteEvery: [2.6, 5.0], padCutoff: 600, natureGain: 0.03
    }
  };

  function themeForHour(h) {
    if (h >= 5 && h < 9) return 'dawn';
    if (h >= 9 && h < 17) return 'day';
    if (h >= 17 && h < 21) return 'sunset';
    return 'night';
  }

  /* Delningslänk: payload kodas i URL-hash (base64url av UTF-8 JSON).
     Inget lagras på någon server. */
  function encodePayload(obj) {
    var json = JSON.stringify(obj);
    var b64;
    if (typeof Buffer !== 'undefined') b64 = Buffer.from(json, 'utf8').toString('base64');
    else b64 = btoa(unescape(encodeURIComponent(json)));
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function decodePayload(str) {
    try {
      var b64 = String(str).replace(/-/g, '+').replace(/_/g, '/');
      while (b64.length % 4) b64 += '=';
      var json;
      if (typeof Buffer !== 'undefined') json = Buffer.from(b64, 'base64').toString('utf8');
      else json = decodeURIComponent(escape(atob(b64)));
      var obj = JSON.parse(json);
      if (!obj || typeof obj !== 'object') return null;
      return obj;
    } catch (e) { return null; }
  }
  function cleanText(s, max) {
    return String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, max || 240);
  }
  function makeSunshine(from, msg, chain) {
    return { v: 1, type: 'sol', from: cleanText(from, 40) || 'En vän',
             msg: cleanText(msg, 240) || PEPP[0],
             chain: Math.max(1, Math.min(9999, parseInt(chain, 10) || 1)) };
  }
  function sunshineUrl(payload, base) {
    return (base || SITE_URL) + '#sol=' + encodePayload(payload);
  }
  function nextInChain(payload, from, msg) {
    return makeSunshine(from, msg || (payload && payload.msg), ((payload && payload.chain) || 1) + 1);
  }
  function makeChallenge(from) {
    return { v: 1, type: 'utmaning', from: cleanText(from, 40) || 'En vän', days: 7 };
  }
  function challengeUrl(payload, base) {
    return (base || SITE_URL) + '#utmaning=' + encodePayload(payload);
  }
  function parseHash(hash) {
    var m = String(hash || '').match(/^#(sol|utmaning)=([A-Za-z0-9_-]+)$/);
    if (!m) return null;
    var payload = decodePayload(m[2]);
    if (!payload) return null;
    if (m[1] === 'sol' && payload.type === 'sol')
      return { kind: 'sol', payload: makeSunshine(payload.from, payload.msg, payload.chain) };
    if (m[1] === 'utmaning' && payload.type === 'utmaning')
      return { kind: 'utmaning', payload: makeChallenge(payload.from) };
    return null;
  }
  function stripeUrl(medium) {
    return STRIPE_URL + '?utm_source=hakuna-matata&utm_medium=' + encodeURIComponent(medium || 'cta') +
           '&utm_campaign=plus';
  }
  /* Reverb-impuls: längd i samples för given sampleRate/sekunder. */
  function impulseLength(sampleRate, seconds) { return Math.floor(sampleRate * seconds); }
  function streakUpdate(prev, todayStr, yesterdayStr) {
    if (!prev || !prev.last) return { count: 1, last: todayStr };
    if (prev.last === todayStr) return { count: prev.count || 1, last: todayStr };
    if (prev.last === yesterdayStr) return { count: (prev.count || 0) + 1, last: todayStr };
    return { count: 1, last: todayStr };
  }

  /* Solle — Tamagotchi-logik. Mätare 0–100, sjunker långsamt över tid.
     Aldrig skuldbeläggande: låga mätare ger mjuka påminnelser, inget straff. */
  var SOLLE_ACTIONS = {
    mata:   { label: 'Mata 🍉',   delta: { mattnad: 32, gladje: 6,  renlighet: -4 }, say: 'Mums! Tack, nu orkar jag leka. 🍉' },
    lek:    { label: 'Lek 🎈',    delta: { gladje: 30, energi: -14, mattnad: -8 },  say: 'Haha! Igen, igen! 🎈' },
    klappa: { label: 'Klappa 💛', delta: { gladje: 18, energi: 4 },                 say: 'Purrr… du är bäst. 💛' },
    bada:   { label: 'Bada 🫧',   delta: { renlighet: 45, gladje: 8 },              say: 'Plask! Nu glänser manen. 🫧' },
    sov:    { label: 'Sov 🌙',    delta: { energi: 45, mattnad: -6 },               say: 'God natt… allt blir bra. 🌙' }
  };
  function solleNew(now) {
    return { mattnad: 75, gladje: 75, energi: 80, renlighet: 85,
             xp: 0, careDays: 0, lastCareDay: '', updated: now || Date.now(), born: now || Date.now() };
  }
  function clamp100(v) { return Math.max(0, Math.min(100, Math.round(v))); }
  function solleDecay(s, now) {
    var hours = Math.max(0, ((now || Date.now()) - (s.updated || now)) / 3600000);
    var out = Object.assign({}, s);
    out.mattnad = clamp100(s.mattnad - hours * 3.2);
    out.gladje = clamp100(s.gladje - hours * 2.4);
    out.energi = clamp100(s.energi - hours * 2.8);
    out.renlighet = clamp100(s.renlighet - hours * 1.6);
    out.updated = now || Date.now();
    return out;
  }
  function solleAct(s, action, todayStr) {
    var a = SOLLE_ACTIONS[action];
    if (!a) return { state: s, say: '' };
    var out = Object.assign({}, s);
    Object.keys(a.delta).forEach(function (k) { out[k] = clamp100(out[k] + a.delta[k]); });
    out.xp = (out.xp || 0) + 10;
    if (todayStr && out.lastCareDay !== todayStr) {
      out.careDays = (out.careDays || 0) + 1; out.lastCareDay = todayStr;
    }
    out.updated = Date.now();
    return { state: out, say: a.say };
  }
  function solleStage(xp) {
    if (xp >= 300) return { id: 'vuxen', label: 'Vuxen Solle', mane: 1.25 };
    if (xp >= 120) return { id: 'ungdom', label: 'Ungdoms-Solle', mane: 1.1 };
    return { id: 'unge', label: 'Solle-unge', mane: 0.92 };
  }
  function solleMood(s) {
    if (s.energi < 25) return 'somnig';
    if (s.mattnad < 25) return 'hungrig';
    if (s.gladje >= 75 && s.mattnad >= 50) return 'karleksfull';
    if (s.gladje >= 55) return 'glad';
    return 'glad';
  }
  function solleNeed(s) {
    if (s.energi < 25) return 'Solle är sömnig — en liten tupplur? 🌙';
    if (s.mattnad < 25) return 'Solle är lite hungrig. En fruktstund? 🍉';
    if (s.renlighet < 30) return 'Solle drömmer om ett bubbelbad. 🫧';
    if (s.gladje < 35) return 'Solle vill gärna klappas lite. 💛';
    return 'Solle mår bra och hälsar: allt blir bra! ☀️';
  }

  var api = { STRIPE_URL: STRIPE_URL, SITE_URL: SITE_URL, PEPP: PEPP, MOODS: MOODS,
    SOLLE_ACTIONS: SOLLE_ACTIONS, solleNew: solleNew, solleDecay: solleDecay,
    solleAct: solleAct, solleStage: solleStage, solleMood: solleMood, solleNeed: solleNeed,
    CURATED: CURATED, CHALLENGE_DAYS: CHALLENGE_DAYS, SOUNDSCAPES: SOUNDSCAPES,
    themeForHour: themeForHour, encodePayload: encodePayload, decodePayload: decodePayload,
    cleanText: cleanText, makeSunshine: makeSunshine, sunshineUrl: sunshineUrl,
    nextInChain: nextInChain, makeChallenge: makeChallenge, challengeUrl: challengeUrl,
    parseHash: parseHash, stripeUrl: stripeUrl, impulseLength: impulseLength,
    streakUpdate: streakUpdate };
  root.HakunaCore = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
