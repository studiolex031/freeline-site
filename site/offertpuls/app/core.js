/* OffertPuls kärnlogik — ren logik utan DOM, testas i tests/test.js.
   Local-first MVP: data sparas i localStorage på användarens enhet. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.OffertPulsCore = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var STEPS = [0, 3, 7, 14];
  var FOLLOWUP_STEPS = [3, 7, 14];
  var STATUSES = ["skickad", "vantar", "vunnen", "forlorad"];

  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function toStr(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function todayStr(now) { return toStr(now || new Date()); }
  function parseDate(s) {
    if (!s || typeof s !== "string") return null;
    var m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return null;
    var d = new Date(+m[1], +m[2] - 1, +m[3]);
    if (d.getFullYear() !== +m[1] || d.getMonth() !== +m[2] - 1 || d.getDate() !== +m[3]) return null;
    return d;
  }
  function addDays(s, days) {
    var d = parseDate(s); if (!d) return null;
    d.setDate(d.getDate() + days); return toStr(d);
  }
  function diffDays(a, b) { /* b - a i dagar */
    var da = parseDate(a), db = parseDate(b);
    if (!da || !db) return null;
    return Math.round((db - da) / 86400000);
  }
  function isActive(o) { return o.status === "skickad" || o.status === "vantar"; }

  /* Tidslinje dag 0/3/7/14 för en offert. state: done|due|overdue|upcoming|closed */
  function timeline(o, today) {
    today = today || todayStr();
    return STEPS.map(function (step) {
      var date = addDays(o.sentDate, step);
      var sent = step === 0 ? o.sentDate : (o.stepsSent && o.stepsSent[step]) || null;
      var state;
      if (sent) state = "done";
      else if (!isActive(o)) state = "closed";
      else if (date < today) state = "overdue";
      else if (date === today) state = "due";
      else state = "upcoming";
      return { step: step, date: date, sentDate: sent, state: state };
    });
  }

  /* Nästa oskickade uppföljningssteg (3/7/14), eller null. */
  function nextStep(o, today) {
    today = today || todayStr();
    if (!isActive(o)) return null;
    for (var i = 0; i < FOLLOWUP_STEPS.length; i++) {
      var step = FOLLOWUP_STEPS[i];
      if (!(o.stepsSent && o.stepsSent[step])) {
        var date = addDays(o.sentDate, step);
        return { step: step, date: date, state: date < today ? "overdue" : date === today ? "due" : "upcoming" };
      }
    }
    return null;
  }

  /* Att göra idag: förfallna + dagens uppföljningar, äldst först, störst belopp först vid lika. */
  function dueFollowups(offers, today) {
    today = today || todayStr();
    var out = [];
    (offers || []).forEach(function (o) {
      var n = nextStep(o, today);
      if (n && n.date <= today) out.push({ offert: o, step: n.step, date: n.date, overdueDays: diffDays(n.date, today) });
    });
    out.sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      return (b.offert.amount || 0) - (a.offert.amount || 0);
    });
    return out;
  }

  function expiredActive(offers, today) {
    today = today || todayStr();
    return (offers || []).filter(function (o) {
      return isActive(o) && o.validUntil && o.validUntil < today;
    });
  }

  function firstName(customer) {
    if (!customer) return "";
    return String(customer).trim().split(/\s+/)[0];
  }
  function formatSEK(amount) {
    var n = Math.round(Number(amount) || 0);
    return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ") + " kr";
  }
  function formatDateSv(s) {
    var d = parseDate(s); if (!d) return s || "";
    var months = ["jan", "feb", "mar", "apr", "maj", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];
    return d.getDate() + " " + months[d.getMonth()] + " " + d.getFullYear();
  }

  /* Svenska mallar per steg. Appen skickar aldrig själv — användaren trycker skicka. */
  function templates(step, o, senderName) {
    var name = firstName(o.customer);
    var hej = name ? "Hej " + name + "!" : "Hej!";
    var jobb = o.job ? "offerten på " + o.job : "offerten";
    var belopp = o.amount ? " (" + formatSEK(o.amount) + ")" : "";
    var sign = senderName ? "\n\nMed vänliga hälsningar\n" + senderName : "";
    var smsSign = senderName ? " /" + senderName : "";
    var sms, subject, body;
    if (step === 3) {
      sms = hej + " Ville bara kolla att " + jobb + belopp + " kom fram ordentligt. " +
        "Hör gärna av dig om du har frågor eller vill justera något." + smsSign;
      subject = "Kom offerten fram? " + (o.job || "");
      body = hej + "\n\nJag skickade " + jobb + belopp + " för några dagar sedan och ville bara " +
        "kolla att den kom fram ordentligt.\n\nHar du frågor, eller vill du att vi justerar något " +
        "i upplägget, är det bara att höra av sig." + sign;
    } else if (step === 7) {
      sms = hej + " Hur går tankarna kring " + jobb + belopp + "? " +
        "Jag kan gärna gå igenom den tillsammans med dig, eller anpassa den om budget eller " +
        "tidsplan har ändrats. Vad passar dig bäst?" + smsSign;
      subject = "Hur går tankarna kring offerten? " + (o.job || "");
      body = hej + "\n\nHur går tankarna kring " + jobb + belopp + "?\n\n" +
        "Om det hjälper går jag gärna igenom den tillsammans med dig. Har budget eller tidsplan " +
        "ändrats kan vi titta på ett anpassat upplägg i stället — säg bara till vad som passar." + sign;
    } else if (step === 14) {
      var giltig = o.validUntil ? " Den är giltig till " + formatDateSv(o.validUntil) + "." : "";
      sms = hej + " Sista kollen från mig om " + jobb + belopp + "." + giltig + " " +
        "Vill du gå vidare, justera något, eller ska jag stänga ärendet för nu? " +
        "Ett kort svar räcker." + smsSign;
      subject = "Sista kollen om offerten " + (o.job || "");
      body = hej + "\n\nDet här är sista kollen från mig om " + jobb + belopp + "." + giltig + "\n\n" +
        "Vill du gå vidare bokar vi in det. Vill du justera något gör vi det. Och har planerna " +
        "ändrats stänger jag ärendet för nu — ett kort svar räcker, så vet jag." + sign;
    } else {
      sms = hej + " Här kommer " + jobb + belopp + ". Hör av dig om du har frågor!" + smsSign;
      subject = "Offert: " + (o.job || "");
      body = hej + "\n\nHär kommer " + jobb + belopp + ". Hör gärna av dig om du har frågor." + sign;
    }
    return { sms: sms, emailSubject: subject.trim(), emailBody: body };
  }

  function smsLink(o, text) {
    var num = String(o.phone || "").replace(/[\s-]/g, "");
    return "sms:" + num + "?&body=" + encodeURIComponent(text);
  }
  function mailLink(o, subject, body) {
    return "mailto:" + encodeURIComponent(o.email || "") +
      "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
  }

  function stats(offers) {
    var s = {
      total: 0, wonAmount: 0, waitingAmount: 0, wonCount: 0, lostCount: 0,
      activeCount: 0, decidedCount: 0, winRate: null, responseRate: null, avgResponseDays: null
    };
    var respDays = [];
    (offers || []).forEach(function (o) {
      s.total++;
      var amt = Number(o.amount) || 0;
      if (o.status === "vunnen") { s.wonAmount += amt; s.wonCount++; }
      else if (o.status === "forlorad") { s.lostCount++; }
      else if (isActive(o)) { s.waitingAmount += amt; s.activeCount++; }
      if (o.status === "vunnen" || o.status === "forlorad") {
        s.decidedCount++;
        if (o.decidedAt && o.sentDate) {
          var d = diffDays(o.sentDate, o.decidedAt);
          if (d !== null && d >= 0) respDays.push(d);
        }
      }
    });
    if (s.decidedCount > 0) s.winRate = Math.round(100 * s.wonCount / s.decidedCount);
    if (s.total > 0) s.responseRate = Math.round(100 * s.decidedCount / s.total);
    if (respDays.length) {
      s.avgResponseDays = Math.round(10 * respDays.reduce(function (a, b) { return a + b; }, 0) / respDays.length) / 10;
    }
    return s;
  }

  function validate(input) {
    var errors = [];
    if (!input.customer || !String(input.customer).trim()) errors.push("Kund saknas.");
    if (!input.job || !String(input.job).trim()) errors.push("Jobb saknas.");
    if (!(Number(input.amount) > 0)) errors.push("Belopp måste vara större än 0.");
    if (!parseDate(input.sentDate)) errors.push("Skickad-datum är ogiltigt.");
    if (input.validUntil && !parseDate(input.validUntil)) errors.push("Giltig-till-datum är ogiltigt.");
    if (input.validUntil && input.sentDate && input.validUntil < input.sentDate)
      errors.push("Giltig till kan inte vara före skickad-datum.");
    if (!input.phone && !input.email) errors.push("Ange telefon eller e-post så du kan följa upp.");
    if (input.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)) errors.push("E-postadressen ser ogiltig ut.");
    return errors;
  }

  function markStepSent(o, step, date) {
    var copy = Object.assign({}, o, { stepsSent: Object.assign({}, o.stepsSent || {}) });
    copy.stepsSent[step] = date || todayStr();
    if (copy.status === "skickad") copy.status = "vantar";
    return copy;
  }
  function markDecided(o, status, date) {
    return Object.assign({}, o, { status: status, decidedAt: date || todayStr() });
  }

  /* Demodata relativt idag så att "Att göra idag" alltid lever. Tydligt märkt i appen. */
  function demoOffers(today) {
    today = today || todayStr();
    function d(offset) { return addDays(today, offset); }
    return [
      { id: "demo1", demo: true, customer: "Anna Lindqvist", job: "badrumsrenovering", amount: 85000,
        sentDate: d(-3), validUntil: d(27), phone: "0701234567", email: "anna@exempel.se",
        status: "skickad", stepsSent: {}, createdAt: d(-3), decidedAt: null },
      { id: "demo2", demo: true, customer: "Byggfirman Norr AB", job: "takbyte villa", amount: 142000,
        sentDate: d(-9), validUntil: d(21), phone: "0709876543", email: "",
        status: "vantar", stepsSent: { 3: d(-6) }, createdAt: d(-9), decidedAt: null },
      { id: "demo3", demo: true, customer: "Mikael Sjöberg", job: "altan 24 m²", amount: 64000,
        sentDate: d(-1), validUntil: d(29), phone: "", email: "mikael@exempel.se",
        status: "skickad", stepsSent: {}, createdAt: d(-1), decidedAt: null },
      { id: "demo4", demo: true, customer: "Sara Holm", job: "köksbyte", amount: 118000,
        sentDate: d(-16), validUntil: d(14), phone: "0735551122", email: "sara@exempel.se",
        status: "vantar", stepsSent: { 3: d(-13), 7: d(-9) }, createdAt: d(-16), decidedAt: null },
      { id: "demo5", demo: true, customer: "Familjen Ek", job: "fasadmålning", amount: 47000,
        sentDate: d(-20), validUntil: d(10), phone: "0701112233", email: "",
        status: "vunnen", stepsSent: { 3: d(-17) }, createdAt: d(-20), decidedAt: d(-12) },
      { id: "demo6", demo: true, customer: "Café Lunden", job: "uteservering", amount: 38000,
        sentDate: d(-30), validUntil: d(-2), phone: "", email: "hej@cafelunden.exempel.se",
        status: "forlorad", stepsSent: { 3: d(-27), 7: d(-23), 14: d(-16) }, createdAt: d(-30), decidedAt: d(-15) }
    ];
  }

  return {
    STEPS: STEPS, FOLLOWUP_STEPS: FOLLOWUP_STEPS, STATUSES: STATUSES,
    todayStr: todayStr, parseDate: parseDate, addDays: addDays, diffDays: diffDays,
    isActive: isActive, timeline: timeline, nextStep: nextStep, dueFollowups: dueFollowups,
    expiredActive: expiredActive, firstName: firstName, formatSEK: formatSEK,
    formatDateSv: formatDateSv, templates: templates, smsLink: smsLink, mailLink: mailLink,
    stats: stats, validate: validate, markStepSent: markStepSent, markDecided: markDecided,
    demoOffers: demoOffers
  };
});
