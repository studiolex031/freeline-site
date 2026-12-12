/* Förrådsradar — ren logik (delas av appen och Node-testerna).
   Ingen DOM, ingen lagring här: bara sök, nummer, parsning, statistik,
   demodata och en liten lokal QR-generator (byte-läge, felkorrigering M,
   version 1–6 — räcker gott för etikett-URL:er). Ingen extern tjänst/CDN. */
(function (root) {
  'use strict';

  var STRIPE_LINK = 'https://buy.stripe.com/8x2cN46bS3Av52RauAg7e0P';
  var PRICE_KR = 39;
  var APP_URL = 'https://freeline.se/forradsradar/app/';
  var PLACES = ['Förrådet', 'Vinden', 'Källaren', 'Garaget'];

  /* ---------- text ---------- */
  function normalize(s) {
    return String(s == null ? '' : s)
      .toLowerCase()
      .replace(/[åäàáâã]/g, 'a')
      .replace(/[öøòóôõ]/g, 'o')
      .replace(/[éèêë]/g, 'e')
      .replace(/[üùúû]/g, 'u')
      .replace(/ß/g, 'ss')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /* Markera träff i originaltexten även när sökningen skett normaliserad
     (åäö-okänsligt). Normaliseringen är tecken-för-tecken för svenska
     tecken, så index i normaliserad text motsvarar index i originalet
     så länge inga extra mellanslag kollapsats före träffen. */
  function highlight(text, query) {
    var raw = String(text == null ? '' : text);
    var q = normalize(query);
    if (!q) return escapeHtml(raw);
    var folded = raw.toLowerCase()
      .replace(/[åäàáâã]/g, 'a').replace(/[öøòóôõ]/g, 'o')
      .replace(/[éèêë]/g, 'e').replace(/[üùúû]/g, 'u');
    var i = folded.indexOf(q);
    if (i < 0) return escapeHtml(raw);
    return escapeHtml(raw.slice(0, i)) + '<mark>' +
      escapeHtml(raw.slice(i, i + q.length)) + '</mark>' +
      escapeHtml(raw.slice(i + q.length));
  }

  /* ---------- lådnummer ---------- */
  function formatBoxNumber(n) {
    var s = String(Math.max(1, Math.floor(n)));
    while (s.length < 3) s = '0' + s;
    return 'L-' + s;
  }

  function boxNumberValue(number) {
    var m = /^L-(\d+)$/i.exec(String(number || '').trim());
    return m ? parseInt(m[1], 10) : 0;
  }

  function nextBoxNumber(boxes) {
    var max = 0;
    (boxes || []).forEach(function (b) {
      var v = boxNumberValue(b && b.number);
      if (v > max) max = v;
    });
    return formatBoxNumber(max + 1);
  }

  function boxUrl(number) {
    return APP_URL + '?lada=' + encodeURIComponent(String(number || ''));
  }

  /* ---------- innehåll / taggar ---------- */
  function parseList(text) {
    var seen = {}, out = [];
    String(text == null ? '' : text)
      .split(/[\n,;]+/)
      .forEach(function (part) {
        var item = part.replace(/^\s*[-•*]\s*/, '').trim();
        if (!item) return;
        var key = normalize(item);
        if (seen[key]) return;
        seen[key] = true;
        out.push(item);
      });
    return out;
  }

  function makeItems(text) {
    return parseList(text).map(function (name) { return { name: name, out: false }; });
  }

  function itemsToText(items) {
    return (items || []).map(function (i) { return i.name; }).join('\n');
  }

  /* Slå av/på "uthämtad" för en sak. Returnerar NY låda (ändrar inte originalet). */
  function toggleItemOut(box, itemName, now) {
    var copy = JSON.parse(JSON.stringify(box));
    var target = normalize(itemName);
    copy.items = (copy.items || []).map(function (item) {
      if (normalize(item.name) === target) {
        return { name: item.name, out: !item.out };
      }
      return item;
    });
    copy.lastOpenedAt = now || Date.now();
    return copy;
  }

  function moveBox(box, place, now) {
    var copy = JSON.parse(JSON.stringify(box));
    copy.place = String(place || '').trim() || copy.place;
    copy.lastOpenedAt = now || Date.now();
    return copy;
  }

  /* ---------- sök ---------- */
  function searchBoxes(boxes, query, placeFilter) {
    var q = normalize(query);
    var place = placeFilter && placeFilter !== 'Alla' ? normalize(placeFilter) : '';
    var results = [];
    (boxes || []).forEach(function (box) {
      if (place && normalize(box.place) !== place) return;
      if (!q) {
        results.push({ box: box, score: 0, matchedItems: [], matchedIn: [] });
        return;
      }
      var score = 0, matchedIn = [], matchedItems = [];
      if (normalize(box.number).indexOf(q) >= 0) { score += 50; matchedIn.push('nummer'); }
      if (normalize(box.name).indexOf(q) >= 0) { score += 40; matchedIn.push('namn'); }
      if (normalize(box.place).indexOf(q) >= 0) { score += 20; matchedIn.push('plats'); }
      (box.tags || []).forEach(function (tag) {
        if (normalize(tag).indexOf(q) >= 0) { score += 15; if (matchedIn.indexOf('tagg') < 0) matchedIn.push('tagg'); }
      });
      (box.items || []).forEach(function (item) {
        if (normalize(item.name).indexOf(q) >= 0) {
          score += 30;
          matchedItems.push(item.name);
          if (matchedIn.indexOf('sak') < 0) matchedIn.push('sak');
        }
      });
      if (normalize(box.note).indexOf(q) >= 0) { score += 5; matchedIn.push('anteckning'); }
      if (score > 0) results.push({ box: box, score: score, matchedItems: matchedItems, matchedIn: matchedIn });
    });
    results.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return boxNumberValue(a.box.number) - boxNumberValue(b.box.number);
    });
    return results;
  }

  /* ---------- statistik ---------- */
  var DAY = 24 * 60 * 60 * 1000;
  function stats(boxes, now) {
    now = now || Date.now();
    var list = boxes || [];
    var perPlace = {}, itemCount = 0, outCount = 0;
    list.forEach(function (box) {
      perPlace[box.place] = (perPlace[box.place] || 0) + 1;
      (box.items || []).forEach(function (item) {
        itemCount++;
        if (item.out) outCount++;
      });
    });
    var recent = list.slice().sort(function (a, b) {
      return (b.createdAt || 0) - (a.createdAt || 0);
    }).slice(0, 3);
    var forgotten = list.filter(function (box) {
      var last = box.lastOpenedAt || box.createdAt || 0;
      return now - last > 180 * DAY;
    }).sort(function (a, b) {
      return (a.lastOpenedAt || a.createdAt || 0) - (b.lastOpenedAt || b.createdAt || 0);
    });
    return {
      boxCount: list.length,
      itemCount: itemCount,
      outCount: outCount,
      perPlace: perPlace,
      recent: recent,
      forgotten: forgotten
    };
  }

  function daysSince(ts, now) {
    if (!ts) return null;
    return Math.max(0, Math.floor(((now || Date.now()) - ts) / DAY));
  }

  /* ---------- demodata ---------- */
  function demoData(now) {
    now = now || Date.now();
    function box(number, name, place, items, tags, note, createdDaysAgo, openedDaysAgo) {
      return {
        id: 'demo-' + number,
        number: number,
        name: name,
        place: place,
        items: items.map(function (n) {
          var out = /\*$/.test(n);
          return { name: n.replace(/\*$/, ''), out: out };
        }),
        tags: tags,
        note: note,
        photo: null,
        demo: true,
        createdAt: now - createdDaysAgo * DAY,
        lastOpenedAt: now - openedDaysAgo * DAY
      };
    }
    return [
      box('L-001', 'Verktyg', 'Garaget',
        ['Borrmaskin', 'Skruvdragare', 'Hammare', 'Vattenpass', 'Skruv i sortimentlåda'],
        ['verktyg', 'renovering'], 'Borrmaskinen lånades ut i våras — kolla att laddaren är med.', 320, 12),
      box('L-002', 'Bebiskläder 0–6 mån', 'Vinden',
        ['Bodyar', 'Sparkdräkter', 'Mössor', 'Små strumpor', 'Babynest'],
        ['barn', 'kläder'], 'Sorterat efter storlek, minsta överst.', 410, 240),
      box('L-003', 'Sladdar och laddare', 'Förrådet',
        ['HDMI-sladd', 'USB-C-laddare', 'Förlängningssladd 5 m', 'Nätverkskabel', 'Adapter EU–UK'],
        ['elektronik', 'sladdar'], 'Den låda alla letar i. Nu sökbar.', 200, 30),
      box('L-004', 'Camping', 'Garaget',
        ['Tält 4-personers', 'Liggunderlag', 'Stormkök', 'Pannlampa*', 'Sovsäck'],
        ['utomhus', 'sommar'], 'Pannlampan är uthämtad till bilen.', 280, 95),
      box('L-005', 'Böcker och album', 'Källaren',
        ['Fotoalbum 2015–2019', 'Kokböcker', 'Barnböcker', 'Inramade foton'],
        ['minnen'], 'Står torrt, på hyllan längst in.', 500, 310),
      box('L-006', 'Vinterkläder', 'Vinden',
        ['Skidbyxor', 'Tjocka vantar', 'Ylletröjor', 'Mössor och halsdukar'],
        ['kläder', 'vinter'], '', 365, 200),
      box('L-007', 'Julpynt', 'Förrådet',
        ['Julgransfot', 'Julgranskulor', 'Ljusslinga', 'Adventsljusstake', 'Julstjärna', 'Paketsnören'],
        ['jul', 'säsong'], 'Julgransfoten ligger i botten, under kulorna.', 340, 20),
      box('L-008', 'Diverse (på riktigt)', 'Källaren',
        ['Reservnycklar', 'Tejp och buntband', 'Batterier AA', 'Säkringar'],
        ['diverse'], 'Ja, en låda får heta diverse. Nu vet vi ändå vad som finns i den.', 150, 60)
    ];
  }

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
      '<rect width="100%" height="100%" fill="#ffffff"/><g fill="#101a14">' + rects + '</g></svg>';
  }

  var api = {
    STRIPE_LINK: STRIPE_LINK,
    PRICE_KR: PRICE_KR,
    APP_URL: APP_URL,
    PLACES: PLACES,
    normalize: normalize,
    escapeHtml: escapeHtml,
    highlight: highlight,
    formatBoxNumber: formatBoxNumber,
    boxNumberValue: boxNumberValue,
    nextBoxNumber: nextBoxNumber,
    boxUrl: boxUrl,
    parseList: parseList,
    makeItems: makeItems,
    itemsToText: itemsToText,
    toggleItemOut: toggleItemOut,
    moveBox: moveBox,
    searchBoxes: searchBoxes,
    stats: stats,
    daysSince: daysSince,
    demoData: demoData,
    qrMatrix: qrMatrix,
    qrSvg: qrSvg,
    _qrFinalCodewords: qrFinalCodewords,
    _qrChooseVersion: qrChooseVersion
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ForradsradarCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
