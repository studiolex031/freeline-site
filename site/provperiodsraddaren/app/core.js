/* Provperiodsräddaren — ren logik utan DOM. Testas i Node (tests/test.js)
   och används av app/index.html. All data är lokal (localStorage). */
(function (root) {
  "use strict";

  var STRIPE_URL = "https://buy.stripe.com/9B64gy7fWb2X1QFfOUg7e0M";
  var PRICE_KR = 29;

  var QUICK_SERVICES = [
    { name: "Netflix", amount: 149, category: "Streaming" },
    { name: "Spotify", amount: 119, category: "Musik" },
    { name: "YouTube Premium", amount: 139, category: "Streaming" },
    { name: "Disney+", amount: 109, category: "Streaming" },
    { name: "HBO Max", amount: 129, category: "Streaming" },
    { name: "Apple iCloud+", amount: 35, category: "Lagring" },
    { name: "ChatGPT Plus", amount: 229, category: "AI & verktyg" },
    { name: "Gymkort / träningsapp", amount: 299, category: "Hälsa" },
    { name: "Tidning / nyhetsapp", amount: 99, category: "Nyheter" },
    { name: "Spelpass", amount: 159, category: "Spel" }
  ];
  var CATEGORIES = ["Streaming", "Musik", "AI & verktyg", "Lagring", "Hälsa",
    "Nyheter", "Spel", "Mat & leverans", "Arbete", "Övrigt"];

  /* ---------- datum ---------- */
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function toISODate(d) {
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }
  function parseDate(s) { /* "YYYY-MM-DD" -> lokal Date vid midnatt, annars null */
    if (typeof s !== "string") return null;
    var m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return null;
    var d = new Date(+m[1], +m[2] - 1, +m[3]);
    if (d.getFullYear() !== +m[1] || d.getMonth() !== +m[2] - 1 || d.getDate() !== +m[3]) return null;
    return d;
  }
  function startOfDay(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
  function addDays(d, n) {
    var r = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    r.setDate(r.getDate() + n);
    return r;
  }
  function daysInMonth(y, m) { return new Date(y, m + 1, 0).getDate(); }
  /* Månadsvis förnyelse med månadsslut-klampning: 31 jan -> 28 feb,
     och med anchorDay=31 tillbaka till 31 mars. */
  function addMonthsClamped(d, months, anchorDay) {
    var day = anchorDay || d.getDate();
    var total = d.getFullYear() * 12 + d.getMonth() + months;
    var y = Math.floor(total / 12), m = total % 12;
    return new Date(y, m, Math.min(day, daysInMonth(y, m)));
  }
  function addYearsClamped(d, years, anchorDay) {
    return addMonthsClamped(d, years * 12, anchorDay);
  }
  /* Slut-/debiteringsdatum från startdatum + längd.
     length: 7/14/30 (dagar) eller "monthly"/"yearly". */
  function computeChargeDate(startISO, length) {
    var s = parseDate(startISO);
    if (!s) return null;
    if (length === "monthly") return toISODate(addMonthsClamped(s, 1));
    if (length === "yearly") return toISODate(addYearsClamped(s, 1));
    var n = parseInt(length, 10);
    if (!isFinite(n) || n <= 0) return null;
    return toISODate(addDays(s, n));
  }
  function calendarDaysLeft(chargeISO, now) {
    var c = parseDate(chargeISO);
    if (!c) return null;
    return Math.round((startOfDay(c) - startOfDay(now)) / 86400000);
  }
  function hoursLeft(chargeISO, now) {
    var c = parseDate(chargeISO);
    if (!c) return null;
    return Math.floor((c - now) / 3600000);
  }

  /* ---------- status & nedräkning ---------- */
  /* grön > 3 dagar, gul 2–3 dagar, röd 0–1 dag eller passerad */
  function statusFor(daysLeft) {
    if (daysLeft === null || daysLeft === undefined) return "green";
    if (daysLeft <= 1) return "red";
    if (daysLeft <= 3) return "yellow";
    return "green";
  }
  function countdownLabel(item, now) {
    var d = calendarDaysLeft(item.chargeDate, now);
    if (d === null) return "Datum saknas";
    if (d < 0) return d === -1 ? "Debiterades i går" : "Debiterades för " + (-d) + " dagar sedan";
    if (d === 0) return "Debiteras i dag";
    if (d === 1) return "Debiteras i morgon";
    return "Om " + d + " dagar";
  }
  function bigCountdown(item, now) {
    var d = calendarDaysLeft(item.chargeDate, now);
    if (d === null) return { value: "–", unit: "" };
    if (d < 0) return { value: String(-d), unit: d === -1 ? "dag sedan" : "dagar sedan" };
    if (d === 0) {
      var h = Math.max(0, 24 - now.getHours());
      return { value: String(h), unit: h === 1 ? "timme kvar i dag" : "timmar kvar i dag" };
    }
    return { value: String(d), unit: d === 1 ? "dag kvar" : "dagar kvar" };
  }

  /* ---------- varningar ---------- */
  function defaultSettings() {
    return { warn3: true, warn1: true, warn0: true, hour: 9 };
  }
  function settingsWith(s) {
    var d = defaultSettings(), out = {}, k;
    for (k in d) out[k] = s && s[k] !== undefined ? s[k] : d[k];
    out.hour = Math.min(23, Math.max(0, parseInt(out.hour, 10) || 0));
    return out;
  }
  /* Varningstider för en post: 3 dagar före, 1 dag före, samma morgon. */
  function warningTimes(item, settings) {
    var s = settingsWith(settings);
    var c = parseDate(item.chargeDate);
    if (!c) return [];
    var defs = [
      { key: "3d", daysBefore: 3, on: s.warn3, label: "3 dagar före debitering" },
      { key: "1d", daysBefore: 1, on: s.warn1, label: "1 dag före debitering" },
      { key: "0d", daysBefore: 0, on: s.warn0, label: "Samma morgon som debiteringen" }
    ];
    var out = [];
    defs.forEach(function (def) {
      if (!def.on) return;
      var at = addDays(c, -def.daysBefore);
      at.setHours(s.hour, 0, 0, 0);
      out.push({ key: item.id + ":" + item.chargeDate + ":" + def.key,
        itemId: item.id, kind: def.key, daysBefore: def.daysBefore,
        label: def.label, at: at });
    });
    return out;
  }
  /* Varningar som förfallit nu (tid passerad, debitering i dag eller framåt,
     inte snoozad, inte redan visad). */
  function dueWarnings(items, now, settings, notified) {
    var seen = notified || {};
    var out = [];
    (items || []).forEach(function (item) {
      if (item.snoozedUntil && new Date(item.snoozedUntil) > now) return;
      if (calendarDaysLeft(item.chargeDate, now) < 0) return;
      warningTimes(item, settings).forEach(function (w) {
        if (w.at <= now && !seen[w.key]) out.push({ warning: w, item: item });
      });
    });
    out.sort(function (a, b) { return a.warning.at - b.warning.at; });
    return out;
  }
  function nextWarning(item, now, settings) {
    var ws = warningTimes(item, settings).filter(function (w) { return w.at > now; });
    return ws.length ? ws[0] : null;
  }

  /* ---------- poster: åtgärder ---------- */
  function sortByCharge(items) {
    return (items || []).slice().sort(function (a, b) {
      if (a.chargeDate !== b.chargeDate) return a.chargeDate < b.chargeDate ? -1 : 1;
      return (b.amount || 0) - (a.amount || 0);
    });
  }
  function renewItem(item) { /* "Behåller den" -> nästa period */
    var c = parseDate(item.chargeDate);
    if (!c) return item;
    var anchor = item.anchorDay || c.getDate();
    var next = item.period === "yearly"
      ? addYearsClamped(c, 1, anchor) : addMonthsClamped(c, 1, anchor);
    var copy = Object.assign({}, item);
    copy.chargeDate = toISODate(next);
    copy.anchorDay = anchor;
    copy.type = "sub"; /* provperiod som behålls blir prenumeration */
    copy.snoozedUntil = null;
    return copy;
  }
  function yearlyValue(amount, period) {
    return (amount || 0) * (period === "yearly" ? 1 : 12);
  }
  function monthlyValue(amount, period) {
    return period === "yearly" ? (amount || 0) / 12 : (amount || 0);
  }
  function cancelEntry(item, now) { /* "Jag avbröt den" -> räddat belopp */
    return { id: "saved-" + item.id + "-" + now.getTime(), name: item.name,
      amount: item.amount, period: item.period || "monthly",
      yearly: yearlyValue(item.amount, item.period), date: toISODate(now) };
  }
  function stats(items, saved, now) {
    items = items || []; saved = saved || [];
    var sorted = sortByCharge(items);
    var monthly = items.reduce(function (sum, i) {
      return sum + monthlyValue(i.amount, i.period);
    }, 0);
    return {
      count: items.length,
      trials: items.filter(function (i) { return i.type === "trial"; }).length,
      monthlyCost: Math.round(monthly),
      yearlyCost: Math.round(monthly * 12),
      savedYearly: saved.reduce(function (s, e) { return s + (e.yearly || yearlyValue(e.amount, e.period)); }, 0),
      savedCount: saved.length,
      next: sorted.length ? sorted[0] : null,
      atRisk30: items.filter(function (i) {
        var d = calendarDaysLeft(i.chargeDate, now);
        return d !== null && d >= 0 && d <= 30;
      }).reduce(function (s, i) { return s + (i.amount || 0); }, 0)
    };
  }
  function validateItem(raw) {
    var errors = [];
    if (!raw.name || !String(raw.name).trim()) errors.push("Ange ett namn.");
    var amount = Number(String(raw.amount).replace(",", ".").replace(/\s/g, ""));
    if (!isFinite(amount) || amount <= 0) errors.push("Ange ett belopp över 0 kr.");
    if (!parseDate(raw.chargeDate)) errors.push("Ange ett giltigt debiteringsdatum.");
    if (raw.cancelUrl && !/^https?:\/\//i.test(raw.cancelUrl)) {
      errors.push("Avbryt-länken måste börja med https://");
    }
    return { ok: errors.length === 0, errors: errors, amount: amount };
  }

  /* ---------- kalender (.ics) ---------- */
  function icsEscape(s) {
    return String(s || "").replace(/\\/g, "\\\\").replace(/;/g, "\\;")
      .replace(/,/g, "\\,").replace(/\n/g, "\\n");
  }
  function icsStamp(d) {
    return d.getUTCFullYear() + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate()) +
      "T" + pad(d.getUTCHours()) + pad(d.getUTCMinutes()) + pad(d.getUTCSeconds()) + "Z";
  }
  function buildICS(item, warningAt, now) {
    var end = new Date(warningAt.getTime() + 30 * 60000);
    var title = "Provperiodsräddaren: " + item.name + " debiteras " +
      formatDate(item.chargeDate) + " (" + formatKr(item.amount) + ")";
    var desc = "Avbryt i tid om du inte vill behålla " + item.name + "." +
      (item.cancelUrl ? " Avbryt här: " + item.cancelUrl : "") +
      " Appen avbryter inget åt dig — den varnar.";
    return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Provperiodsraddaren//SV",
      "BEGIN:VEVENT",
      "UID:" + item.id + "-" + item.chargeDate + "@provperiodsraddaren",
      "DTSTAMP:" + icsStamp(now || new Date()),
      "DTSTART:" + icsStamp(warningAt),
      "DTEND:" + icsStamp(end),
      "SUMMARY:" + icsEscape(title),
      "DESCRIPTION:" + icsEscape(desc),
      "BEGIN:VALARM", "TRIGGER:PT0M", "ACTION:DISPLAY",
      "DESCRIPTION:" + icsEscape(title), "END:VALARM",
      "END:VEVENT", "END:VCALENDAR"].join("\r\n") + "\r\n";
  }

  /* ---------- formatering ---------- */
  function formatKr(n) {
    var v = Math.round(Number(n) || 0);
    return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, " ") + " kr";
  }
  var MONTHS = ["jan", "feb", "mars", "apr", "maj", "juni", "juli", "aug",
    "sep", "okt", "nov", "dec"];
  function formatDate(iso) {
    var d = parseDate(iso);
    if (!d) return iso || "";
    return d.getDate() + " " + MONTHS[d.getMonth()] + " " + d.getFullYear();
  }

  /* ---------- demodata (tydligt märkt exempel) ---------- */
  function demoData(now) {
    function inDays(n) { return toISODate(addDays(startOfDay(now), n)); }
    return {
      items: [
        { id: "demo-1", name: "StreamPlus (exempel)", amount: 149, type: "trial",
          chargeDate: inDays(1), period: "monthly", category: "Streaming",
          cancelUrl: "", note: "Gratisperioden går ut — avbryt i dag om du inte vill betala.",
          anchorDay: parseDate(inDays(1)).getDate(), snoozedUntil: null },
        { id: "demo-2", name: "Musik+ (exempel)", amount: 119, type: "sub",
          chargeDate: inDays(3), period: "monthly", category: "Musik",
          cancelUrl: "", note: "", anchorDay: parseDate(inDays(3)).getDate(), snoozedUntil: null },
        { id: "demo-3", name: "Träningsappen (exempel)", amount: 99, type: "trial",
          chargeDate: inDays(9), period: "monthly", category: "Hälsa",
          cancelUrl: "", note: "Testade i januari, använder aldrig.",
          anchorDay: parseDate(inDays(9)).getDate(), snoozedUntil: null },
        { id: "demo-4", name: "Molnlagring (exempel)", amount: 348, type: "sub",
          chargeDate: inDays(24), period: "yearly", category: "Lagring",
          cancelUrl: "", note: "", anchorDay: parseDate(inDays(24)).getDate(), snoozedUntil: null }
      ],
      saved: [
        { id: "demo-saved-1", name: "Nyhetsapp (exempel)", amount: 99,
          period: "monthly", yearly: 1188, date: inDays(-12) }
      ]
    };
  }

  var api = {
    STRIPE_URL: STRIPE_URL, PRICE_KR: PRICE_KR,
    QUICK_SERVICES: QUICK_SERVICES, CATEGORIES: CATEGORIES,
    pad: pad, toISODate: toISODate, parseDate: parseDate, startOfDay: startOfDay,
    addDays: addDays, daysInMonth: daysInMonth,
    addMonthsClamped: addMonthsClamped, addYearsClamped: addYearsClamped,
    computeChargeDate: computeChargeDate, calendarDaysLeft: calendarDaysLeft,
    hoursLeft: hoursLeft, statusFor: statusFor, countdownLabel: countdownLabel,
    bigCountdown: bigCountdown, defaultSettings: defaultSettings,
    settingsWith: settingsWith, warningTimes: warningTimes,
    dueWarnings: dueWarnings, nextWarning: nextWarning,
    sortByCharge: sortByCharge, renewItem: renewItem,
    yearlyValue: yearlyValue, monthlyValue: monthlyValue,
    cancelEntry: cancelEntry, stats: stats, validateItem: validateItem,
    buildICS: buildICS, icsEscape: icsEscape,
    formatKr: formatKr, formatDate: formatDate, demoData: demoData
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.ProvCore = api;
})(typeof window !== "undefined" ? window : globalThis);
