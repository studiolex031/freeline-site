/* StjärnKnuff — kärnlogik: betygskalkylator, ärliga mallar, påminnelser,
   statistik, demodata och lokal QR-generator. Ingen extern tjänst.
   ÄRLIGHET: mallarna ber ALLA kunder om ett ärligt omdöme. Ingen filtrering
   av missnöjda (review gating), ingen belöning, ingen uppmaning om visst betyg. */
(function (root) {
  'use strict';

  var STRIPE_LINK = 'https://buy.stripe.com/5kQ7sK57O4Ezanb1Y4g7e0S';
  var PRICE_KR = 49;
  var REMINDER_DAYS = 3;
  var DAY_MS = 24 * 60 * 60 * 1000;

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n)); }

  /* ---------- Betygskalkylator ----------
     Hur många nya omdömen med snitt `newAvg` (standard 5) behövs för att
     nå målbetyget? Löser (A*N + newAvg*x) / (N + x) >= T.
     Returnerar {possible, needed, projected, note}.
     Omöjligt ärligt: mål >= newAvg när nuvarande < mål kan aldrig nås
     exakt (snittet närmar sig newAvg men når det inte) — utom om N=0. */
  function neededReviews(currentAvg, count, target, newAvg) {
    var A = Number(currentAvg), N = Math.floor(Number(count));
    var T = Number(target), V = newAvg == null ? 5 : Number(newAvg);
    if (!isFinite(A) || !isFinite(N) || !isFinite(T) || !isFinite(V) ||
        A < 0 || A > 5 || N < 0 || T <= 0 || T > 5 || V <= 0 || V > 5) {
      return { possible: false, needed: null, projected: null,
               note: 'Kontrollera siffrorna: betyg mellan 0 och 5, antal minst 0.' };
    }
    if (N === 0) {
      if (V >= T) return { possible: true, needed: 1, projected: V,
        note: 'Du har inga omdömen ännu — det första sätter betyget.' };
      return { possible: false, needed: null, projected: V,
        note: 'Med nya omdömen på ' + fmt(V) + ' i snitt går målet ' + fmt(T) + ' inte att nå.' };
    }
    if (A >= T) {
      return { possible: true, needed: 0, projected: A,
               note: 'Du är redan på eller över målet. Fortsätt be alla kunder, så håller det sig.' };
    }
    if (V <= T) {
      return { possible: false, needed: null, projected: null,
        note: 'Omöjligt med nya omdömen på ' + fmt(V) + ' i snitt: snittet kan närma sig ' +
              fmt(V) + ' men aldrig nå ' + fmt(T) + '. Sänk målet lite eller sikta på nöjdare kunder — inte på att välja vilka som får tycka till.' };
    }
    var exact = N * (T - A) / (V - T);
    var needed = Math.ceil(exact - 1e-9);
    var projected = (A * N + V * needed) / (N + needed);
    return { possible: true, needed: needed, projected: projected,
             note: 'Uppskattning: Google avrundar betyget till en decimal, så det kan slå om något tidigare eller senare.' };
  }

  function projectedRating(currentAvg, count, added, newAvg) {
    var A = Number(currentAvg), N = Number(count), x = Number(added);
    var V = newAvg == null ? 5 : Number(newAvg);
    if (N + x <= 0) return null;
    return (A * N + V * x) / (N + x);
  }

  function fmt(n) {
    if (n == null || !isFinite(n)) return '–';
    return (Math.round(n * 10) / 10).toFixed(1).replace('.', ',');
  }

  /* ---------- URL-validering för Google-omdömeslänk ---------- */
  function validateReviewUrl(url) {
    var u = String(url || '').trim();
    if (!u) return { ok: false, error: 'Klistra in din Google-omdömeslänk.' };
    var parsed;
    try { parsed = new URL(u); } catch (e) {
      return { ok: false, error: 'Det där ser inte ut som en giltig länk. Den ska börja med https://' };
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { ok: false, error: 'Länken ska börja med https://' };
    }
    if (!parsed.hostname || parsed.hostname.indexOf('.') === -1) {
      return { ok: false, error: 'Länken saknar en giltig adress (t.ex. g.page eller google.com).' };
    }
    return { ok: true, url: u };
  }

  /* ---------- Ärliga mallar (alla kunder, ingen belöning) ---------- */
  function firstName(name) {
    var n = String(name || '').trim();
    return n ? n.split(/\s+/)[0] : '';
  }

  function smsTemplate(customerName, companyName, reviewUrl) {
    var hej = firstName(customerName) ? 'Hej ' + firstName(customerName) + '!' : 'Hej!';
    var foretag = String(companyName || '').trim() || 'oss';
    return hej + ' Tack för att du valde ' + foretag + '. ' +
      'Vill du berätta hur vi gjorde ifrån oss? Ett ärligt omdöme hjälper oss att bli bättre ' +
      'och hjälper andra att välja rätt: ' + String(reviewUrl || '').trim() +
      ' Tack på förhand! / ' + foretag;
  }

  function emailTemplate(customerName, companyName, reviewUrl) {
    var hej = firstName(customerName) ? 'Hej ' + firstName(customerName) + ',' : 'Hej,';
    var foretag = String(companyName || '').trim() || 'oss';
    return {
      subject: 'Tack för förtroendet — berätta gärna hur vi gjorde ifrån oss',
      body: hej + '\n\n' +
        'Tack för att du valde ' + foretag + '. Vi hoppas att allt blev som du tänkt dig.\n\n' +
        'Vill du berätta hur vi gjorde ifrån oss? Ett ärligt omdöme på Google hjälper oss ' +
        'att bli bättre och hjälper andra att välja rätt:\n' +
        String(reviewUrl || '').trim() + '\n\n' +
        'Vi frågar alla våra kunder, oavsett hur det gick — det är så omdömena blir ' +
        'att lita på. Tack för din tid!\n\n' +
        'Vänliga hälsningar\n' + foretag
    };
  }

  function reminderTemplate(customerName, companyName, reviewUrl) {
    var hej = firstName(customerName) ? 'Hej ' + firstName(customerName) + '!' : 'Hej!';
    var foretag = String(companyName || '').trim() || 'oss';
    return hej + ' En liten påminnelse från ' + foretag + ': ' +
      'om du har en minut över får du gärna berätta hur vi gjorde ifrån oss här: ' +
      String(reviewUrl || '').trim() +
      ' Ärligt är bäst — tack! / ' + foretag;
  }

  function smsHref(phone, body) {
    var p = String(phone || '').replace(/[\s()-]/g, '');
    return 'sms:' + p + '?&body=' + encodeURIComponent(body || '');
  }
  function mailtoHref(email, subject, body) {
    return 'mailto:' + String(email || '').trim() +
      '?subject=' + encodeURIComponent(subject || '') +
      '&body=' + encodeURIComponent(body || '');
  }
  function looksLikeEmail(s) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(s || '').trim()); }
  function looksLikePhone(s) { return /^[+\d][\d\s()-]{5,}$/.test(String(s || '').trim()); }

  /* ---------- Förfrågningar, påminnelser, statistik ----------
     request: {id, name, contact, channel:'sms'|'mejl', sentAt, remindedAt, respondedAt} */
  function isDueForReminder(req, now) {
    if (!req || req.respondedAt) return false;
    var base = req.remindedAt || req.sentAt;
    if (!base) return false;
    return (now - base) >= REMINDER_DAYS * DAY_MS;
  }

  function dueForReminder(requests, now) {
    return (requests || []).filter(function (r) { return isDueForReminder(r, now); })
      .sort(function (a, b) { return (a.remindedAt || a.sentAt) - (b.remindedAt || b.sentAt); });
  }

  function stats(requests) {
    var list = requests || [];
    var sent = list.length;
    var reminders = list.filter(function (r) { return !!r.remindedAt; }).length;
    var responded = list.filter(function (r) { return !!r.respondedAt; }).length;
    return {
      sent: sent,
      reminders: reminders,
      responded: responded,
      responseRate: sent ? responded / sent : null
    };
  }

  function daysAgo(ts, now) {
    if (!ts) return null;
    return Math.floor((now - ts) / DAY_MS);
  }

  /* ---------- Demodata (tydligt märkt exempel) ---------- */
  function demoData(now) {
    var t = now || Date.now();
    function req(id, name, contact, channel, sentDaysAgo, remindedDaysAgo, respondedDaysAgo) {
      return {
        id: id, name: name, contact: contact, channel: channel,
        sentAt: t - sentDaysAgo * DAY_MS,
        remindedAt: remindedDaysAgo == null ? null : t - remindedDaysAgo * DAY_MS,
        respondedAt: respondedDaysAgo == null ? null : t - respondedDaysAgo * DAY_MS
      };
    }
    return {
      profile: {
        company: 'Exempel: Lindqvist Rör & Värme',
        reviewUrl: 'https://g.page/r/exempel-lindqvist/review'
      },
      requests: [
        req('demo-1', 'Anna Exempel', '070-000 00 01', 'sms', 6, null, 5),
        req('demo-2', 'Björn Exempel', 'bjorn@exempel.se', 'mejl', 5, null, null),
        req('demo-3', 'Cecilia Exempel', '070-000 00 03', 'sms', 4, null, null),
        req('demo-4', 'David Exempel', '070-000 00 04', 'sms', 1, null, null),
        req('demo-5', 'Elin Exempel', 'elin@exempel.se', 'mejl', 9, 6, null),
        req('demo-6', 'Farid Exempel', '070-000 00 06', 'sms', 8, null, 7)
      ]
    };
  }

  /* QR-implementationen nedan är återanvänd från Förrådsradar
     (~/workspace/freeline/forradsradar-build/site/forradsradar/app/core.js),
     samma FreeLine-projekt. */
  /* ================================================================
     QR-generator: byte-läge, EC-nivå M, version 1–6, fast mask 0
     (masken kodas i formatinformationen, så koden är giltig och
     läsbar av vanliga skannrar). Ingen extern tjänst.
     ================================================================ */
  var QR_TABLE = {
    // version: [totalt antal kodord, EC-kodord per block, antal block, datakodord totalt]
    1: [26, 10, 1, 16],
    2: [44, 16, 1, 28],
    3: [70, 26, 1, 44],
    4: [100, 18, 2, 64],
    5: [134, 24, 2, 86],
    6: [172, 16, 4, 108]
  };
  var QR_ALIGN = { 1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34] };
  var QR_REMAINDER = { 1: 0, 2: 7, 3: 7, 4: 7, 5: 7, 6: 7 };

  // GF(256) med primitivt polynom 0x11d
  var GF_EXP = new Array(512), GF_LOG = new Array(256);
  (function () {
    var x = 1;
    for (var i = 0; i < 255; i++) {
      GF_EXP[i] = x; GF_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (var j = 255; j < 512; j++) GF_EXP[j] = GF_EXP[j - 255];
  })();
  function gfMul(a, b) {
    if (!a || !b) return 0;
    return GF_EXP[GF_LOG[a] + GF_LOG[b]];
  }
  function rsDivisor(degree) {
    var result = new Array(degree - 1).fill(0);
    result.push(1);
    var root = 1;
    for (var i = 0; i < degree; i++) {
      for (var j = 0; j < result.length; j++) {
        result[j] = gfMul(result[j], root);
        if (j + 1 < result.length) result[j] ^= result[j + 1];
      }
      root = gfMul(root, 0x02);
    }
    return result;
  }
  function rsRemainder(data, ecLength) {
    var divisor = rsDivisor(ecLength);
    var result = new Array(ecLength).fill(0);
    data.forEach(function (byte) {
      var factor = byte ^ result.shift();
      result.push(0);
      for (var i = 0; i < ecLength; i++) {
        result[i] ^= gfMul(divisor[i], factor);
      }
    });
    return result;
  }

  function utf8Bytes(text) {
    var bytes = [];
    var encoded = unescape(encodeURIComponent(String(text)));
    for (var i = 0; i < encoded.length; i++) bytes.push(encoded.charCodeAt(i));
    return bytes;
  }

  function qrDataCodewords(text, version) {
    var bytes = utf8Bytes(text);
    var capacity = QR_TABLE[version][3];
    var bits = [];
    function push(value, length) {
      for (var i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
    }
    push(0x4, 4);            // byte-läge 0100
    push(bytes.length, 8);   // teckenantal (version 1–9)
    bytes.forEach(function (b) { push(b, 8); });
    var capacityBits = capacity * 8;
    if (bits.length > capacityBits) throw new Error('Texten är för lång för QR-version ' + version);
    var terminator = Math.min(4, capacityBits - bits.length);
    for (var t = 0; t < terminator; t++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);
    var pads = [0xec, 0x11], padIndex = 0;
    while (bits.length < capacityBits) { push(pads[padIndex % 2], 8); padIndex++; }
    var codewords = [];
    for (var i = 0; i < bits.length; i += 8) {
      var byte = 0;
      for (var j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
      codewords.push(byte);
    }
    return codewords;
  }

  function qrFinalCodewords(text, version) {
    var spec = QR_TABLE[version];
    var ecPerBlock = spec[1], blockCount = spec[2];
    var data = qrDataCodewords(text, version);
    var perBlock = Math.floor(data.length / blockCount);
    var blocks = [], ecBlocks = [];
    for (var b = 0; b < blockCount; b++) {
      var block = data.slice(b * perBlock, (b + 1) * perBlock);
      blocks.push(block);
      ecBlocks.push(rsRemainder(block, ecPerBlock));
    }
    var out = [];
    for (var i = 0; i < perBlock; i++) {
      for (var k = 0; k < blockCount; k++) out.push(blocks[k][i]);
    }
    for (var e = 0; e < ecPerBlock; e++) {
      for (var m = 0; m < blockCount; m++) out.push(ecBlocks[m][e]);
    }
    return out;
  }

  function qrChooseVersion(text) {
    var byteLength = utf8Bytes(text).length;
    for (var v = 1; v <= 6; v++) {
      if (4 + 8 + byteLength * 8 <= QR_TABLE[v][3] * 8) return v;
    }
    throw new Error('Texten är för lång för den inbyggda QR-generatorn (max version 6-M).');
  }

  function qrMatrix(text) {
    var version = qrChooseVersion(text);
    var size = version * 4 + 17;
    var modules = [], reserved = [];
    for (var y = 0; y < size; y++) {
      modules.push(new Array(size).fill(false));
      reserved.push(new Array(size).fill(false));
    }
    function set(x, y, value) {
      if (x >= 0 && x < size && y >= 0 && y < size) {
        modules[y][x] = !!value;
        reserved[y][x] = true;
      }
    }
    function finder(cx, cy) {
      for (var dy = -4; dy <= 4; dy++) {
        for (var dx = -4; dx <= 4; dx++) {
          var x = cx + dx, y = cy + dy;
          if (x < 0 || x >= size || y < 0 || y >= size) continue;
          var dist = Math.max(Math.abs(dx + 0.5), Math.abs(dy + 0.5));
          // Chebyshev-avstånd från centrum (3,3) i 7x7-mönstret + separator
          var ax = Math.abs(dx), ay = Math.abs(dy);
          var ring = Math.max(ax, ay);
          set(x, y, ring !== 2 && ring !== 4);
          void dist;
        }
      }
    }
    // Finder-mönster med centrum i (3,3), (size-4,3), (3,size-4)
    finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
    // Timing
    for (var i = 8; i < size - 8; i++) {
      set(i, 6, i % 2 === 0);
      set(6, i, i % 2 === 0);
    }
    // Alignment
    var centers = QR_ALIGN[version];
    centers.forEach(function (cy) {
      centers.forEach(function (cx) {
        var overlapsFinder =
          (cx <= 8 && cy <= 8) || (cx >= size - 9 && cy <= 8) || (cx <= 8 && cy >= size - 9);
        if (overlapsFinder) return;
        for (var dy = -2; dy <= 2; dy++) {
          for (var dx = -2; dx <= 2; dx++) {
            set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
          }
        }
      });
    });
    // Reservera formatinformation + mörk modul
    for (var f = 0; f < 9; f++) {
      if (!reserved[8][f]) set(f, 8, false);
      if (!reserved[f][8]) set(8, f, false);
    }
    for (var g = 0; g < 8; g++) {
      if (!reserved[8][size - 1 - g]) set(size - 1 - g, 8, false);
      if (!reserved[size - 1 - g][8]) set(8, size - 1 - g, false);
    }
    set(8, size - 8, true); // dark module

    // Databitar + remainder
    var codewords = qrFinalCodewords(text, version);
    var bits = [];
    codewords.forEach(function (byte) {
      for (var b = 7; b >= 0; b--) bits.push((byte >>> b) & 1);
    });
    for (var r = 0; r < QR_REMAINDER[version]; r++) bits.push(0);

    // Placera i sicksack från nedre högra hörnet, mask 0: (rad+kolumn) jämnt → invertera
    var bitIndex = 0, upward = true;
    for (var col = size - 1; col > 0; col -= 2) {
      if (col === 6) col = 5;
      for (var step = 0; step < size; step++) {
        var row = upward ? size - 1 - step : step;
        for (var c = 0; c < 2; c++) {
          var x = col - c;
          if (reserved[row][x]) continue;
          var bit = bitIndex < bits.length ? bits[bitIndex++] : 0;
          if ((row + x) % 2 === 0) bit ^= 1; // mask 0
          modules[row][x] = bit === 1;
          reserved[row][x] = true;
        }
      }
      upward = !upward;
    }

    // Formatinformation: EC-nivå M = 00, mask 0 = 000 → data 00000
    var formatData = 0; // (ecBits << 3) | mask, M=0b00, mask=0
    var rem = formatData;
    for (var k = 0; k < 10; k++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    var formatBits = ((formatData << 10) | rem) ^ 0x5412;
    function formatBit(i) { return ((formatBits >>> i) & 1) === 1; }
    // Första kopian (runt övre vänstra finder)
    var positions1 = [
      [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
      [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]
    ];
    positions1.forEach(function (pos, idx) {
      modules[pos[1]][pos[0]] = formatBit(idx);
    });
    // Andra kopian (delad längs övre högra + nedre vänstra)
    for (var a = 0; a < 8; a++) modules[8][size - 1 - a] = formatBit(a);
    for (var b2 = 0; b2 < 7; b2++) modules[size - 7 + b2][8] = formatBit(8 + b2);
    modules[size - 8][8] = true; // dark module

    return { version: version, size: size, modules: modules };
  }

  function qrSvg(text, moduleSize) {
    var qr = qrMatrix(text);
    var quiet = 2;
    var dim = (qr.size + quiet * 2) * (moduleSize || 4);
    var rects = '';
    for (var y = 0; y < qr.size; y++) {
      for (var x = 0; x < qr.size; x++) {
        if (qr.modules[y][x]) {
          rects += '<rect x="' + (x + quiet) + '" y="' + (y + quiet) + '" width="1" height="1"/>';
        }
      }
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' +
      (qr.size + quiet * 2) + ' ' + (qr.size + quiet * 2) +
      '" width="' + dim + '" height="' + dim + '" role="img" aria-label="QR-kod">' +
      '<rect width="100%" height="100%" fill="#ffffff"/><g fill="#141b3d">' + rects + '</g></svg>';
  }

  var api = {
    STRIPE_LINK: STRIPE_LINK,
    PRICE_KR: PRICE_KR,
    REMINDER_DAYS: REMINDER_DAYS,
    escapeHtml: escapeHtml,
    clamp: clamp,
    neededReviews: neededReviews,
    projectedRating: projectedRating,
    fmt: fmt,
    validateReviewUrl: validateReviewUrl,
    smsTemplate: smsTemplate,
    emailTemplate: emailTemplate,
    reminderTemplate: reminderTemplate,
    smsHref: smsHref,
    mailtoHref: mailtoHref,
    looksLikeEmail: looksLikeEmail,
    looksLikePhone: looksLikePhone,
    isDueForReminder: isDueForReminder,
    dueForReminder: dueForReminder,
    stats: stats,
    daysAgo: daysAgo,
    demoData: demoData,
    qrMatrix: qrMatrix,
    qrSvg: qrSvg,
    _qrFinalCodewords: qrFinalCodewords,
    _qrChooseVersion: qrChooseVersion
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.StjarnknuffCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
