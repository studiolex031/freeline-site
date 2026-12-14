/* ÄtFörst – ren logik. Fungerar i webbläsaren (window.AtForstCore) och i Node (module.exports). */
(function (global) {
  'use strict';

  var STRIPE_LINK = 'https://buy.stripe.com/28E14m2ZG9YT0MBeKQg7e0R';
  var PRICE_KR_MONTH = 29;            // inkl. moms
  var PRICE_KR_YEAR = PRICE_KR_MONTH * 12; // 348
  var TRIAL_DAYS = 14;                // gratis, utan kort
  var FOOD_WASTE_KR_YEAR = 5624;      // Livsmedelsverket: matsvinn per familj och år

  var PLACES = [
    { id: 'kyl', label: 'Kyl', emoji: '🧊' },
    { id: 'frys', label: 'Frys', emoji: '❄️' },
    { id: 'skafferi', label: 'Skafferi', emoji: '🫙' }
  ];

  var DATE_TYPES = [
    { id: 'bast-fore', label: 'Bäst före' },
    { id: 'sista', label: 'Sista förbrukningsdag' }
  ];

  /* Snabbval: namn, emoji, förifyllt värde (kr), föreslagen hållbarhet (dagar), plats, datumtyp */
  var QUICK_ITEMS = [
    { name: 'Mjölk', emoji: '🥛', value: 18, days: 5, place: 'kyl', dateType: 'bast-fore' },
    { name: 'Grädde', emoji: '🍶', value: 22, days: 7, place: 'kyl', dateType: 'bast-fore' },
    { name: 'Ost', emoji: '🧀', value: 65, days: 21, place: 'kyl', dateType: 'bast-fore' },
    { name: 'Skinka', emoji: '🍖', value: 45, days: 4, place: 'kyl', dateType: 'sista' },
    { name: 'Kyckling', emoji: '🍗', value: 79, days: 2, place: 'kyl', dateType: 'sista' },
    { name: 'Köttfärs', emoji: '🥩', value: 89, days: 2, place: 'kyl', dateType: 'sista' },
    { name: 'Grönsaker', emoji: '🥦', value: 35, days: 4, place: 'kyl', dateType: 'bast-fore' },
    { name: 'Sallad', emoji: '🥬', value: 25, days: 3, place: 'kyl', dateType: 'bast-fore' },
    { name: 'Tomater', emoji: '🍅', value: 30, days: 5, place: 'kyl', dateType: 'bast-fore' },
    { name: 'Ägg', emoji: '🥚', value: 42, days: 14, place: 'kyl', dateType: 'bast-fore' },
    { name: 'Yoghurt', emoji: '🍦', value: 24, days: 10, place: 'kyl', dateType: 'bast-fore' },
    { name: 'Rester', emoji: '🍲', value: 40, days: 2, place: 'kyl', dateType: 'sista' },
    { name: 'Bröd', emoji: '🍞', value: 28, days: 4, place: 'skafferi', dateType: 'bast-fore' },
    { name: 'Julskinka', emoji: '🍖', value: 149, days: 4, place: 'kyl', dateType: 'sista' },
    { name: 'Sill', emoji: '🐟', value: 49, days: 14, place: 'kyl', dateType: 'bast-fore' },
    { name: 'Gravlax', emoji: '🐠', value: 99, days: 3, place: 'kyl', dateType: 'sista' },
    { name: 'Prinskorv', emoji: '🌭', value: 45, days: 5, place: 'kyl', dateType: 'sista' },
    { name: 'Janssons frestelse', emoji: '🥘', value: 69, days: 2, place: 'kyl', dateType: 'sista' },
    { name: 'Risgrynsgröt', emoji: '🍚', value: 35, days: 3, place: 'kyl', dateType: 'bast-fore' },
    { name: 'Frysta ärtor', emoji: '🫛', value: 26, days: 90, place: 'frys', dateType: 'bast-fore' }
  ];

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  /* Lokal ISO-datumsträng YYYY-MM-DD (utan tidszonsglidning). */
  function toISODate(d) {
    var date = (d instanceof Date) ? d : new Date(d);
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
  }

  function parseISODate(s) {
    var p = String(s || '').split('-');
    if (p.length !== 3) return null;
    var d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    return isNaN(d.getTime()) ? null : d;
  }

  function addDaysISO(iso, days) {
    var d = parseISODate(iso) || new Date();
    d.setDate(d.getDate() + Number(days || 0));
    return toISODate(d);
  }

  function todayISO(today) { return toISODate(today || new Date()); }

  /* Hela kalenderdagar kvar till utgångsdatum. 0 = går ut i dag, negativt = passerat. */
  function daysLeft(item, today) {
    var exp = parseISODate(item && item.expires);
    if (!exp) return 999;
    var now = parseISODate(todayISO(today));
    return Math.round((exp - now) / 86400000);
  }

  /* Färgstatus: röd ≤1 dag eller utgången, gul 2–3 dagar, grön >3 dagar. */
  function statusFor(days) {
    if (days < 0) return { key: 'red', label: 'Utgången', urgent: true };
    if (days <= 1) return { key: 'red', label: days === 0 ? 'Går ut i dag' : 'Går ut i morgon', urgent: true };
    if (days <= 3) return { key: 'yellow', label: days + ' dagar kvar', urgent: false };
    return { key: 'green', label: days + ' dagar kvar', urgent: false };
  }


  /* Ofta bra efter: bäst före = kvalitetskontroll, sista = säkerhetsgräns. */
  function dateAdvice(item, today) {
    var d = daysLeft(item, today);
    if (item && item.dateType === 'sista') {
      if (d < 0) return { key:'sista-passerad', title:'⛔ Sista förbrukningsdag har passerat', text:'Ät inte. Sista förbrukningsdag är en säkerhetsgräns som aldrig ska passeras – släng varan.' };
      if (d === 0) return { key:'sista-idag', title:'⛔ Sista förbrukningsdag är i dag', text:'Använd i dag eller släng. Ät aldrig efter sista förbrukningsdag.' };
      return { key:'sista', title:'⛔ Sista förbrukningsdag = säkerhetsgräns', text:'Planera att använda före datumet. Ät aldrig efter sista förbrukningsdag.' };
    }
    if (d < 0) return { key:'ofta-bra-efter', title:'👃 Ofta bra efter bäst före', text:'Bäst före handlar om kvalitet, inte säkerhet. Titta, lukta och smaka en liten bit. Ser, luktar och smakar det bra kan det ofta användas. Vid minsta tveksamhet: släng.' };
    if (d === 0) return { key:'bast-idag', title:'👃 Bäst före i dag – ofta bra efter', text:'Titta, lukta och smaka. Bäst före är en kvalitetsmärkning. Vid tveksamhet: släng.' };
    return { key:'bast-fore', title:'👃 Bäst före = titta, lukta, smaka', text:'Kvalitetsdatum. Efter datumet: titta, lukta, smaka – ofta bra efter. Vid tveksamhet: släng.' };
  }

  function countdownText(days) {
    if (days < 0) return Math.abs(days) + (Math.abs(days) === 1 ? ' dag sedan' : ' dagar sedan');
    if (days === 0) return 'I DAG';
    if (days === 1) return 'I MORGON';
    return days + ' dagar';
  }

  /* "Ät först"-sortering: minst dagar kvar först, vid lika dagar högst värde först. */
  function sortEatFirst(items, today) {
    return (items || []).slice().sort(function (a, b) {
      var da = daysLeft(a, today), db = daysLeft(b, today);
      if (da !== db) return da - db;
      return (Number(b.value) || 0) - (Number(a.value) || 0);
    });
  }

  /* "Ät detta i kväll": går ut inom 2 dagar (inklusive redan passerade, som flaggas). */
  function tonightList(items, today) {
    return sortEatFirst(items, today).filter(function (it) { return daysLeft(it, today) <= 2; });
  }

  function expiringWithin(items, days, today) {
    return sortEatFirst(items, today).filter(function (it) {
      var d = daysLeft(it, today);
      return d >= 0 && d <= days;
    });
  }

  function isSameMonth(isoDateTime, today) {
    var d = new Date(isoDateTime);
    var now = today ? new Date(today) : new Date();
    return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
  }

  /* Statistik ur varor + historik [{action:'eaten'|'thrown', value, date}] */
  function stats(items, history, today) {
    items = items || []; history = history || [];
    var savedTotal = 0, savedMonth = 0, thrownTotal = 0, thrownMonth = 0, eatenCount = 0, thrownCount = 0;
    history.forEach(function (h) {
      var v = Number(h.value) || 0;
      if (h.action === 'eaten') { savedTotal += v; eatenCount++; if (isSameMonth(h.date, today)) savedMonth += v; }
      if (h.action === 'thrown') { thrownTotal += v; thrownCount++; if (isSameMonth(h.date, today)) thrownMonth += v; }
    });
    var soon = expiringWithin(items, 3, today);
    var expired = items.filter(function (it) { return daysLeft(it, today) < 0; });
    return {
      savedTotal: savedTotal,
      savedMonth: savedMonth,
      thrownTotal: thrownTotal,
      thrownMonth: thrownMonth,
      eatenCount: eatenCount,
      thrownCount: thrownCount,
      itemCount: items.length,
      expiring3Count: soon.length,
      expiredCount: expired.length,
      valueAtRisk: soon.concat(expired).reduce(function (s, it) { return s + (Number(it.value) || 0); }, 0),
      totalValue: items.reduce(function (s, it) { return s + (Number(it.value) || 0); }, 0)
    };
  }

  /* Besparing i kalkylen: andel (0–1) av matsvinnet som räddas, minus appens årskostnad. */
  function savingsCalc(share) {
    var s = Math.min(1, Math.max(0, Number(share) || 0));
    var saved = Math.round(FOOD_WASTE_KR_YEAR * s);
    return { saved: saved, appYear: PRICE_KR_YEAR, net: saved - PRICE_KR_YEAR, waste: FOOD_WASTE_KR_YEAR };
  }

  function formatKr(n) {
    var v = Math.round(Number(n) || 0);
    return v.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' kr';
  }

  function uid(prefix) {
    return (prefix || 'id') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  }

  function makeItem(fields, today) {
    fields = fields || {};
    return {
      id: fields.id || uid('vara'),
      name: String(fields.name || 'Vara').trim() || 'Vara',
      emoji: fields.emoji || '🍽️',
      qty: Math.max(1, Number(fields.qty) || 1),
      place: fields.place || 'kyl',
      dateType: fields.dateType || 'bast-fore',
      expires: fields.expires || addDaysISO(todayISO(today), 3),
      value: Math.max(0, Math.round(Number(fields.value) || 0))
    };
  }

  /* Demodata: ca 10 varor med spridda datum relativt i dag. Tydligt märkt i appen. */
  function demoItems(today) {
    var t = todayISO(today);
    var rows = [
      ['Grädde', '🍶', 1, 'kyl', 'bast-fore', -1, 22],
      ['Kycklingfilé', '🍗', 1, 'kyl', 'sista', 0, 79],
      ['Rester: lasagne', '🍲', 1, 'kyl', 'sista', 1, 40],
      ['Skinka', '🍖', 1, 'kyl', 'sista', 2, 45],
      ['Sallad', '🥬', 1, 'kyl', 'bast-fore', 3, 25],
      ['Mjölk', '🥛', 2, 'kyl', 'bast-fore', 5, 18],
      ['Tomater', '🍅', 4, 'kyl', 'bast-fore', 6, 30],
      ['Yoghurt', '🍦', 1, 'kyl', 'bast-fore', 9, 24],
      ['Ägg', '🥚', 10, 'kyl', 'bast-fore', 13, 42],
      ['Ost', '🧀', 1, 'kyl', 'bast-fore', 20, 65],
      ['Julskinka', '🍖', 1, 'kyl', 'sista', -1, 149],
      ['Sill', '🐟', 1, 'kyl', 'bast-fore', -2, 49],
      ['Frysta ärtor', '🫛', 1, 'frys', 'bast-fore', 60, 26]
    ];
    return rows.map(function (r, i) {
      return { id: 'demo-' + (i + 1), name: r[0], emoji: r[1], qty: r[2], place: r[3],
               dateType: r[4], expires: addDaysISO(t, r[5]), value: r[6], demo: true };
    });
  }

  function demoHistory(today) {
    var now = today ? new Date(today) : new Date();
    return [
      { id: 'demo-h1', name: 'Köttfärs', emoji: '🥩', value: 89, action: 'eaten', date: now.toISOString() },
      { id: 'demo-h2', name: 'Grönsaker', emoji: '🥦', value: 35, action: 'eaten', date: now.toISOString() },
      { id: 'demo-h3', name: 'Mjölk', emoji: '🥛', value: 18, action: 'thrown', date: now.toISOString() }
    ];
  }

  /* --- Inköpslista: [{id, name, emoji, done}] --- */
  function addToShopping(list, name, emoji) {
    list = (list || []).slice();
    var clean = String(name || '').trim();
    if (!clean) return list;
    var exists = list.some(function (x) { return !x.done && x.name.toLowerCase() === clean.toLowerCase(); });
    if (exists) return list;
    list.push({ id: uid('inkop'), name: clean, emoji: emoji || '🛒', done: false });
    return list;
  }

  function toggleShopping(list, id) {
    return (list || []).map(function (x) {
      return x.id === id ? { id: x.id, name: x.name, emoji: x.emoji, done: !x.done } : x;
    });
  }

  function clearDoneShopping(list) {
    return (list || []).filter(function (x) { return !x.done; });
  }

  function shoppingText(list) {
    var open = (list || []).filter(function (x) { return !x.done; });
    if (!open.length) return 'Inköpslistan är tom.';
    return 'Inköpslista (ÄtFörst):\n' + open.map(function (x) {
      return '• ' + (x.emoji ? x.emoji + ' ' : '') + x.name;
    }).join('\n');
  }

  function filterItems(items, query, place, today) {
    var q = String(query || '').trim().toLowerCase();
    return sortEatFirst(items, today).filter(function (it) {
      if (place && place !== 'alla' && it.place !== place) return false;
      if (q && it.name.toLowerCase().indexOf(q) === -1) return false;
      return true;
    });
  }

  var api = {
    STRIPE_LINK: STRIPE_LINK, PRICE_KR_MONTH: PRICE_KR_MONTH, PRICE_KR_YEAR: PRICE_KR_YEAR,
    TRIAL_DAYS: TRIAL_DAYS, FOOD_WASTE_KR_YEAR: FOOD_WASTE_KR_YEAR,
    PLACES: PLACES, DATE_TYPES: DATE_TYPES, QUICK_ITEMS: QUICK_ITEMS,
    toISODate: toISODate, parseISODate: parseISODate, addDaysISO: addDaysISO, todayISO: todayISO,
    daysLeft: daysLeft, statusFor: statusFor, dateAdvice: dateAdvice, countdownText: countdownText,
    sortEatFirst: sortEatFirst, tonightList: tonightList, expiringWithin: expiringWithin,
    stats: stats, savingsCalc: savingsCalc, formatKr: formatKr, uid: uid, makeItem: makeItem,
    demoItems: demoItems, demoHistory: demoHistory,
    addToShopping: addToShopping, toggleShopping: toggleShopping,
    clearDoneShopping: clearDoneShopping, shoppingText: shoppingText, filterItems: filterItems
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.AtForstCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
