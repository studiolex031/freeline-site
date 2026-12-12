/* BetaldSnällt core — ren logik, testbar i Node och webbläsare. */
(function (root) {
  'use strict';

  var STRIPE_LINK = 'https://buy.stripe.com/9B600i1VCdb53YN8msg7e0Q';

  /* Påminnelsetrappan: offset = dagar i förhållande till förfallodagen. */
  var DEFAULT_STEPS = [
    { key: 'fore',     offset: -3, label: 'Mjuk påminnelse före förfallo', short: 'Före förfallo' },
    { key: 'forfallo', offset: 0,  label: 'Vänlig påminnelse på förfallodagen', short: 'Förfallodagen' },
    { key: 'bestamd',  offset: 7,  label: 'Bestämd påminnelse', short: '+7 dagar' },
    { key: 'sista',    offset: 14, label: 'Sista påminnelsen före inkasso', short: '+14 dagar' }
  ];

  var TONES = ['mjuk', 'neutral', 'bestamd'];

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  /* 'YYYY-MM-DD' -> millisekunder UTC midnatt. Ogiltigt -> NaN. */
  function parseDate(s) {
    if (!s || typeof s !== 'string') return NaN;
    var m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return NaN;
    return Date.UTC(+m[1], +m[2] - 1, +m[3]);
  }

  function toISODate(ms) {
    var d = new Date(ms);
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  }

  function todayISO(now) {
    var d = now ? new Date(now) : new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function addDays(iso, days) {
    return toISODate(parseDate(iso) + days * 86400000);
  }

  /* Hela dagar från a till b (b - a). */
  function diffDays(a, b) {
    return Math.round((parseDate(b) - parseDate(a)) / 86400000);
  }

  var MONTHS = ['januari','februari','mars','april','maj','juni','juli',
                'augusti','september','oktober','november','december'];

  function formatDateSv(iso) {
    var ms = parseDate(iso);
    if (isNaN(ms)) return iso || '';
    var d = new Date(ms);
    return d.getUTCDate() + ' ' + MONTHS[d.getUTCMonth()] + ' ' + d.getUTCFullYear();
  }

  function formatKr(amount) {
    var n = Math.round(Number(amount) || 0);
    var s = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    return (n < 0 ? '−' : '') + s + ' kr';
  }

  function remaining(inv) {
    return Math.max(0, (Number(inv.amount) || 0) - (Number(inv.paidAmount) || 0));
  }

  function isPaid(inv) {
    return !!inv.paidAt || remaining(inv) <= 0;
  }

  /* Dagar kvar till förfallo (negativt = försenad). */
  function daysLeft(inv, today) {
    return diffDays(today, inv.due);
  }

  function statusFor(inv, today) {
    if (isPaid(inv)) return 'betald';
    var left = daysLeft(inv, today);
    if (left < 0) return 'forsenad';
    if (left <= 3) return 'forfaller-snart';
    return 'skickad';
  }

  var STATUS_LABELS = {
    'skickad': 'Skickad',
    'forfaller-snart': 'Förfaller snart',
    'forsenad': 'Försenad',
    'betald': 'Betald'
  };

  function stepsWithSettings(settings) {
    var offsets = (settings && settings.offsets) || {};
    return DEFAULT_STEPS.map(function (s) {
      var o = offsets[s.key];
      return { key: s.key, label: s.label, short: s.short,
               offset: (typeof o === 'number' && isFinite(o)) ? o : s.offset };
    }).sort(function (a, b) { return a.offset - b.offset; });
  }

  function sentKeys(inv) {
    return (inv.sent || []).map(function (s) { return s.step; });
  }

  /*
   * Vilket trappsteg bör skickas i dag? Det högsta steget vars dag har
   * passerats och som ännu inte loggats som skickat. Null om inget,
   * om fakturan är betald eller om den är snoozad förbi i dag.
   */
  function dueStep(inv, today, settings) {
    if (isPaid(inv)) return null;
    if (inv.snoozeUntil && diffDays(today, inv.snoozeUntil) > 0) return null;
    var past = -daysLeft(inv, today); /* dagar efter förfallo */
    var sent = sentKeys(inv);
    var due = null;
    stepsWithSettings(settings).forEach(function (s) {
      if (past >= s.offset && sent.indexOf(s.key) === -1) due = s;
    });
    return due;
  }

  /* Nästa kommande steg (för visning), eller null. */
  function nextStep(inv, today, settings) {
    if (isPaid(inv)) return null;
    var past = -daysLeft(inv, today);
    var sent = sentKeys(inv);
    var found = null;
    stepsWithSettings(settings).forEach(function (s) {
      if (!found && past < s.offset && sent.indexOf(s.key) === -1) found = s;
    });
    return found;
  }

  function firstName(customer) {
    return String(customer || '').trim().split(/\s+/)[0] || '';
  }

  /*
   * Färdig svensk påminnelse. stepKey: fore|forfallo|bestamd|sista.
   * tone: mjuk|neutral|bestamd. Returnerar {subject, body}.
   */
  function template(stepKey, tone, inv, today) {
    if (TONES.indexOf(tone) === -1) tone = 'neutral';
    var name = firstName(inv.customer);
    var amount = formatKr(remaining(inv));
    var nr = inv.number ? 'faktura ' + inv.number : 'fakturan';
    var due = formatDateSv(inv.due);
    var late = Math.max(0, -daysLeft(inv, today));
    var greet = name ? 'Hej ' + name + '!' : 'Hej!';
    var subject, lines;

    if (stepKey === 'fore') {
      subject = 'Snart förfaller ' + nr + ' (' + amount + ')';
      lines = [
        greet, '',
        'En liten förvarning bara: ' + nr + ' på ' + amount +
          ' förfaller den ' + due + '.',
        tone === 'mjuk'
          ? 'Ingen stress alls — jag ville bara flagga i god tid så den inte drunknar i inkorgen.'
          : 'Jag flaggar i god tid så den inte drunknar i inkorgen.',
        '',
        'Hör gärna av dig om något ser fel ut.',
        '', 'Tack på förhand!'
      ];
    } else if (stepKey === 'forfallo') {
      subject = 'Påminnelse: ' + nr + ' förfaller i dag (' + amount + ')';
      lines = [
        greet, '',
        nr.charAt(0).toUpperCase() + nr.slice(1) + ' på ' + amount +
          ' förfaller i dag, den ' + due + '.',
        tone === 'mjuk'
          ? 'Det är säkert redan på gång — det här är bara en vänlig knuff ifall den glidit undan.'
          : 'Det här är en vänlig påminnelse ifall den glidit undan.',
        '',
        'Har du redan betalat kan du bortse från det här mejlet.',
        '', 'Tack!'
      ];
    } else if (stepKey === 'bestamd') {
      subject = 'Förfallen faktura: ' + nr + ' (' + amount + ')';
      lines = [
        greet, '',
        nr.charAt(0).toUpperCase() + nr.slice(1) + ' på ' + amount +
          ' förföll den ' + due + ' och är nu ' + late + ' dagar försenad.',
        tone === 'bestamd'
          ? 'Jag behöver betalningen omgående, eller besked om när den kommer.'
          : 'Kan du betala den nu, eller höra av dig om när betalningen kommer?',
        '',
        'Har betalningen redan gått iväg, bortse gärna från påminnelsen.',
        '', tone === 'mjuk' ? 'Tack för hjälpen!' : 'Tack på förhand.'
      ];
    } else { /* sista */
      subject = 'Sista påminnelsen: ' + nr + ' (' + amount + ')';
      lines = [
        greet, '',
        nr.charAt(0).toUpperCase() + nr.slice(1) + ' på ' + amount +
          ' förföll den ' + due + ' och är nu ' + late + ' dagar försenad.',
        'Det här är min sista påminnelse. Betalas den inte inom kort behöver jag ' +
          'lämna ärendet vidare, och det vill jag helst undvika — relationen ' +
          'med dig är viktigare än så.',
        '',
        tone === 'mjuk'
          ? 'Hör av dig så hittar vi en lösning tillsammans.'
          : 'Hör av dig omgående om betalningen, eller om det är något som hindrar den.',
        '', 'Tack.'
      ];
    }
    return { subject: subject, body: lines.join('\n') };
  }

  function stats(invoices, today) {
    var outstanding = 0, overdue = 0, paidThisMonth = 0;
    var payDays = [];
    var month = today.slice(0, 7);
    invoices.forEach(function (inv) {
      if (isPaid(inv)) {
        if (inv.paidAt && inv.paidAt.slice(0, 7) === month) {
          paidThisMonth += Number(inv.amount) || 0;
        }
        if (inv.paidAt && inv.issued) {
          payDays.push(diffDays(inv.issued, inv.paidAt));
        }
      } else {
        outstanding += remaining(inv);
        if (daysLeft(inv, today) < 0) overdue += remaining(inv);
      }
    });
    var avg = payDays.length
      ? Math.round(payDays.reduce(function (a, b) { return a + b; }, 0) / payDays.length)
      : null;
    return {
      outstanding: outstanding,
      overdue: overdue,
      paidThisMonth: paidThisMonth,
      avgDaysToPay: avg,
      openCount: invoices.filter(function (i) { return !isPaid(i); }).length
    };
  }

  function demoData(today) {
    function inv(id, customer, amount, number, dueOff, issuedOff, extra) {
      var base = {
        id: id, customer: customer, amount: amount, number: number,
        due: addDays(today, dueOff), issued: addDays(today, issuedOff),
        email: '', phone: '', note: '', paidAmount: 0, paidAt: null,
        sent: [], snoozeUntil: null
      };
      Object.keys(extra || {}).forEach(function (k) { base[k] = extra[k]; });
      return base;
    }
    return [
      inv('demo-1', 'Anna Lindqvist, Café Solen', 12500, '1042', -12, -42,
        { email: 'anna@cafesolen.se', note: 'Catering till personalfesten',
          sent: [{ step: 'fore', at: addDays(today, -15), channel: 'mejl' },
                 { step: 'forfallo', at: addDays(today, -12), channel: 'mejl' }] }),
      inv('demo-2', 'Bygg & Bo AB', 48000, '1043', -2, -32,
        { email: 'ekonomi@byggochbo.se', note: 'Etapp 2, badrumsrenovering' }),
      inv('demo-3', 'Mikael Strand', 6800, '1044', 1, -29,
        { phone: '070-123 45 67', note: 'Fotografering, halvdag' }),
      inv('demo-4', 'Studio Nord', 25000, '1045', 9, -21,
        { email: 'hej@studionord.se', note: 'Webbplats, delbetalning 1 av 2',
          paidAmount: 10000 }),
      inv('demo-5', 'Elin Fors', 9200, '1039', -20, -50,
        { paidAmount: 9200, paidAt: addDays(today, -6), note: 'Logotyp och visitkort' }),
      inv('demo-6', 'Fastighets AB Tornet', 31500, '1040', -25, -55,
        { paidAmount: 31500, paidAt: addDays(today, -18), note: 'Månadsavtal, städning' })
    ];
  }

  var api = {
    STRIPE_LINK: STRIPE_LINK,
    DEFAULT_STEPS: DEFAULT_STEPS,
    TONES: TONES,
    STATUS_LABELS: STATUS_LABELS,
    parseDate: parseDate, toISODate: toISODate, todayISO: todayISO,
    addDays: addDays, diffDays: diffDays,
    formatDateSv: formatDateSv, formatKr: formatKr,
    remaining: remaining, isPaid: isPaid, daysLeft: daysLeft,
    statusFor: statusFor, stepsWithSettings: stepsWithSettings,
    dueStep: dueStep, nextStep: nextStep,
    template: template, stats: stats, demoData: demoData
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.BetaldCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
