/* Valpklocka kärnlogik — ren logik utan DOM, testas i tests/test.js.
   Local-first MVP: data sparas i localStorage på användarens enhet.
   Intervallen är allmänna riktlinjer för rumsrenhetsträning, inte
   veterinärmedicinsk rådgivning. Varje valp är olika. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ValpklockaCore = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var EVENT_TYPES = ["kiss", "bajs", "olycka", "mat", "somn_start", "somn_slut", "lek"];
  var EVENT_LABELS = {
    kiss: "Kiss ute", bajs: "Bajs ute", olycka: "Olycka inne", mat: "Mat",
    somn_start: "Sömn start", somn_slut: "Sömn slut", lek: "Lek"
  };
  /* Triggermoment: efter dessa behöver valpen oftast ut inom kort. */
  var TRIGGER_TYPES = ["somn_slut", "mat", "lek"];
  var RELIEF_TYPES = ["kiss", "bajs"]; /* genomförd rastning ute */

  var DEFAULT_SETTINGS = {
    triggerDelayMin: 15,     /* rastning inom ca 15 min efter triggermoment */
    nightEnabled: true,
    nightStart: "23:00",
    nightEnd: "06:00",
    nightFactor: 2,          /* nattintervall = 2 × dagintervall … */
    nightMinMin: 120         /* … men minst 2 timmar */
  };

  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function toDate(v) {
    if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
    if (typeof v === "number" || typeof v === "string") {
      var d = new Date(v);
      return isNaN(d.getTime()) ? null : d;
    }
    return null;
  }
  function dayStr(d) {
    d = toDate(d); if (!d) return null;
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }
  function formatClock(v) {
    var d = toDate(v); if (!d) return "";
    return pad(d.getHours()) + ":" + pad(d.getMinutes());
  }

  /* --- Ålder → intervall (riktlinjer, minuter mellan rastningar dagtid) --- */
  function intervalForAge(ageWeeks) {
    var w = Number(ageWeeks);
    if (!isFinite(w) || w < 0) return 60;
    if (w < 8) return 45;
    if (w <= 10) return 60;    /* 8–10 veckor: ca 60 min */
    if (w <= 14) return 90;    /* 11–14 veckor: ca 90 min */
    if (w <= 20) return 120;   /* 15–20 veckor: ca 2 timmar */
    if (w <= 26) return 150;   /* äldre valp: längre */
    if (w <= 39) return 180;
    return 240;
  }
  function ageLabel(ageWeeks) {
    var w = Number(ageWeeks);
    if (w < 8) return "Under 8 veckor";
    if (w <= 10) return "8–10 veckor";
    if (w <= 14) return "11–14 veckor";
    if (w <= 20) return "15–20 veckor";
    if (w <= 26) return "21–26 veckor";
    if (w <= 39) return "27–39 veckor";
    return "40 veckor och äldre";
  }

  /* --- Nattläge --- */
  function parseClock(s) {
    if (typeof s !== "string") return null;
    var m = s.match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return null;
    var h = +m[1], min = +m[2];
    if (h > 23 || min > 59) return null;
    return h * 60 + min;
  }
  function settingsWith(settings) {
    var out = {}, k;
    for (k in DEFAULT_SETTINGS) out[k] = DEFAULT_SETTINGS[k];
    if (settings) for (k in settings) if (settings[k] !== undefined) out[k] = settings[k];
    return out;
  }
  /* Är tidpunkten inom nattperioden? Hanterar period över midnatt (23–06). */
  function isNight(v, settings) {
    var s = settingsWith(settings);
    if (!s.nightEnabled) return false;
    var d = toDate(v); if (!d) return false;
    var start = parseClock(s.nightStart), end = parseClock(s.nightEnd);
    if (start === null || end === null || start === end) return false;
    var t = d.getHours() * 60 + d.getMinutes();
    if (start < end) return t >= start && t < end;      /* t.ex. 01:00–05:00 */
    return t >= start || t < end;                        /* över midnatt */
  }
  function nightIntervalForAge(ageWeeks, settings) {
    var s = settingsWith(settings);
    return Math.max(intervalForAge(ageWeeks) * (Number(s.nightFactor) || 2),
      Number(s.nightMinMin) || 120);
  }
  /* Intervall som gäller vid en tidpunkt (natt = glesare). */
  function intervalAt(ageWeeks, v, settings) {
    return isNight(v, settings)
      ? nightIntervalForAge(ageWeeks, settings)
      : intervalForAge(ageWeeks);
  }

  /* --- Händelser --- */
  function sortedEvents(events) {
    return (events || []).filter(function (e) { return e && EVENT_TYPES.indexOf(e.type) >= 0 && toDate(e.ts); })
      .slice().sort(function (a, b) { return toDate(a.ts) - toDate(b.ts); });
  }
  function lastEventOf(events, types) {
    var list = sortedEvents(events), found = null;
    list.forEach(function (e) { if (types.indexOf(e.type) >= 0) found = e; });
    return found;
  }
  function isTrigger(type) { return TRIGGER_TYPES.indexOf(type) >= 0; }
  function isRelief(type) { return RELIEF_TYPES.indexOf(type) >= 0; }

  /*
   * Nästa rastning.
   * Kandidater:
   *  1. Senaste kiss/bajs ute + intervall (nattintervall om senaste
   *     rastningen eller nu är på natten).
   *  2. Senaste triggermoment (sömn slut/mat/lek) efter senaste
   *     rastningen + triggerDelayMin (standard 15 min).
   * Den tidigaste kandidaten vinner. Finns ingen rastning loggad än
   * räknas intervallet från nu, så appen alltid visar en tid.
   * Returnerar {dueAt: Date, reason: "intervall"|"trigger"|"start",
   *   triggerType, intervalMin, night, overdueMin, minutesLeft}
   */
  function nextWalk(state, now) {
    now = toDate(now) || new Date();
    state = state || {};
    var settings = settingsWith(state.settings);
    var ageWeeks = state.puppy ? state.puppy.ageWeeks : 10;
    var events = sortedEvents(state.events);
    var lastRelief = lastEventOf(events, RELIEF_TYPES);
    var night = isNight(now, settings) ||
      (lastRelief ? isNight(lastRelief.ts, settings) : false);
    var intervalMin = night
      ? nightIntervalForAge(ageWeeks, settings)
      : intervalForAge(ageWeeks);

    var candidates = [];
    if (lastRelief) {
      candidates.push({
        dueAt: new Date(toDate(lastRelief.ts).getTime() + intervalMin * 60000),
        reason: "intervall", triggerType: null
      });
    } else {
      candidates.push({
        dueAt: new Date(now.getTime() + intervalMin * 60000),
        reason: "start", triggerType: null
      });
    }
    var trigger = lastEventOf(events, TRIGGER_TYPES);
    if (trigger && (!lastRelief || toDate(trigger.ts) > toDate(lastRelief.ts))) {
      var delay = Number(settings.triggerDelayMin);
      if (!isFinite(delay) || delay < 0) delay = DEFAULT_SETTINGS.triggerDelayMin;
      candidates.push({
        dueAt: new Date(toDate(trigger.ts).getTime() + delay * 60000),
        reason: "trigger", triggerType: trigger.type
      });
    }
    /* Tidigast vinner; vid lika tid vinner triggern (mer informativt skäl). */
    candidates.sort(function (a, b) {
      return (a.dueAt - b.dueAt) ||
        ((b.reason === "trigger") - (a.reason === "trigger"));
    });
    var best = candidates[0];
    var diffMin = Math.round((best.dueAt - now) / 60000);
    return {
      dueAt: best.dueAt,
      reason: best.reason,
      triggerType: best.triggerType,
      intervalMin: intervalMin,
      night: night,
      minutesLeft: diffMin,
      overdueMin: diffMin < 0 ? -diffMin : 0,
      lastReliefAt: lastRelief ? toDate(lastRelief.ts) : null
    };
  }

  /* Påminnelseläge: upcoming | soon (≤10 min) | due (nu) | overdue.
     quiet = nattläge → tystare påminnelse i appen. */
  function reminderState(state, now) {
    now = toDate(now) || new Date();
    var next = nextWalk(state, now);
    var level = "upcoming";
    if (next.minutesLeft < 0) level = "overdue";
    else if (next.minutesLeft === 0) level = "due";
    else if (next.minutesLeft <= 10) level = "soon";
    return {
      level: level, next: next,
      quiet: isNight(now, state && state.settings),
      minutesLeft: next.minutesLeft, overdueMin: next.overdueMin
    };
  }

  /* --- Rotation i hushållet --- */
  function currentPerson(state) {
    var people = (state && state.people) || [];
    if (!people.length) return null;
    var i = ((state.currentIndex || 0) % people.length + people.length) % people.length;
    return people[i];
  }
  function advanceRotation(state) {
    var people = (state && state.people) || [];
    if (!people.length) return 0;
    return ((state.currentIndex || 0) + 1) % people.length;
  }
  /* Byt ansvarig med ett tryck (index eller person-id). Returnerar nytt index. */
  function switchResponsible(state, who) {
    var people = (state && state.people) || [];
    if (!people.length) return 0;
    if (typeof who === "number") {
      return ((who % people.length) + people.length) % people.length;
    }
    for (var i = 0; i < people.length; i++) {
      if (people[i].id === who || people[i].name === who) return i;
    }
    return state.currentIndex || 0;
  }

  /*
   * Logga en händelse. Returnerar ett nytt state (ändrar inte indata).
   * Efter genomförd rastning (kiss/bajs ute) går turen till nästa person
   * — men kiss + bajs inom 15 minuter räknas som samma rastning, så
   * rotationen flyttas bara en gång per utevistelse.
   */
  function logEvent(state, type, now, id) {
    now = toDate(now) || new Date();
    var next = JSON.parse(JSON.stringify(state || {}));
    next.events = sortedEvents(next.events);
    next.people = next.people || [];
    next.currentIndex = next.currentIndex || 0;
    if (EVENT_TYPES.indexOf(type) < 0) return next;
    var person = currentPerson(next);
    var prevRelief = lastEventOf(next.events, RELIEF_TYPES);
    next.events.push({
      id: id || ("e" + now.getTime() + "-" + next.events.length),
      type: type, ts: now.toISOString(),
      personId: person ? person.id : null
    });
    if (isRelief(type)) {
      var sameOuting = prevRelief &&
        (now - toDate(prevRelief.ts)) <= 15 * 60000 &&
        (now - toDate(prevRelief.ts)) >= 0;
      if (!sameOuting) next.currentIndex = advanceRotation(next);
    }
    return next;
  }

  /* --- Mönster / statistik --- */
  function countsOnDay(events, day) {
    var counts = { kiss: 0, bajs: 0, olycka: 0, mat: 0, somn_start: 0, somn_slut: 0, lek: 0, total: 0 };
    sortedEvents(events).forEach(function (e) {
      if (dayStr(e.ts) === day) { counts[e.type]++; counts.total++; }
    });
    return counts;
  }
  function countsToday(events, now) {
    return countsOnDay(events, dayStr(toDate(now) || new Date()));
  }
  /* Olyckor per dag, senaste N dagarna (äldst först, i dag sist). */
  function accidentsPerDay(events, now, days) {
    now = toDate(now) || new Date();
    days = days || 7;
    var out = [];
    for (var i = days - 1; i >= 0; i--) {
      var d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      var key = dayStr(d);
      out.push({ date: key, count: countsOnDay(events, key).olycka });
    }
    return out;
  }
  /*
   * Längsta torra period i minuter: längsta gapet mellan två
   * urineringar (kiss ute eller olycka inne), inklusive perioden
   * från senaste urineringen fram till nu.
   */
  function longestDryPeriodMin(events, now) {
    now = toDate(now) || new Date();
    var times = sortedEvents(events)
      .filter(function (e) { return e.type === "kiss" || e.type === "olycka"; })
      .map(function (e) { return toDate(e.ts).getTime(); });
    if (!times.length) return 0;
    var best = 0;
    for (var i = 1; i < times.length; i++) {
      best = Math.max(best, times[i] - times[i - 1]);
    }
    best = Math.max(best, now.getTime() - times[times.length - 1]);
    return Math.round(best / 60000);
  }
  /*
   * Streak: antal sammanhängande dagar utan olycka, räknat bakåt
   * från i dag. Olycka i dag → 0. Räknar inte längre bak än första
   * loggade dagen, så en tom logg inte ger oändlig streak.
   */
  function dryStreakDays(events, now) {
    now = toDate(now) || new Date();
    var list = sortedEvents(events);
    if (!list.length) return 0;
    var firstDay = dayStr(list[0].ts);
    var streak = 0;
    for (var i = 0; i < 366; i++) {
      var d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      var key = dayStr(d);
      if (key < firstDay) break;
      if (countsOnDay(list, key).olycka > 0) break;
      streak++;
    }
    return streak;
  }
  function todayTimeline(events, now) {
    var key = dayStr(toDate(now) || new Date());
    return sortedEvents(events).filter(function (e) { return dayStr(e.ts) === key; });
  }
  function stats(state, now) {
    now = toDate(now) || new Date();
    var events = (state && state.events) || [];
    return {
      today: countsToday(events, now),
      accidents7: accidentsPerDay(events, now, 7),
      longestDryMin: longestDryPeriodMin(events, now),
      dryStreakDays: dryStreakDays(events, now),
      timeline: todayTimeline(events, now)
    };
  }

  /* --- Formatering --- */
  function formatDurationMin(min) {
    min = Math.round(Number(min) || 0);
    if (min < 60) return min + " min";
    var h = Math.floor(min / 60), m = min % 60;
    return m ? h + " h " + m + " min" : h + " h";
  }
  function formatCountdown(minutesLeft) {
    var m = Math.round(Number(minutesLeft) || 0);
    if (m > 0) return "om " + formatDurationMin(m);
    if (m === 0) return "nu";
    return formatDurationMin(-m) + " sen";
  }

  /* --- Validering av onboarding --- */
  function validateSetup(input) {
    input = input || {};
    var errors = [];
    var name = String(input.name || "").trim();
    if (!name) errors.push("Valpens namn saknas.");
    var age = Number(input.ageWeeks);
    if (!isFinite(age) || age < 4 || age > 104) {
      errors.push("Åldern ska vara mellan 4 och 104 veckor.");
    }
    var people = (input.people || [])
      .map(function (p) { return String((p && p.name) || p || "").trim(); })
      .filter(Boolean);
    if (!people.length) errors.push("Lägg till minst en person i hushållet.");
    var seen = {}, dup = false;
    people.forEach(function (p) {
      var k = p.toLowerCase();
      if (seen[k]) dup = true;
      seen[k] = true;
    });
    if (dup) errors.push("Två personer har samma namn — lägg till en initial så ni kan skiljas åt.");
    return { ok: errors.length === 0, errors: errors, name: name, ageWeeks: age, people: people };
  }
  function makeState(input, now) {
    var v = validateSetup(input);
    if (!v.ok) return null;
    return {
      puppy: { name: v.name, ageWeeks: v.ageWeeks },
      people: v.people.map(function (name, i) { return { id: "p" + (i + 1), name: name }; }),
      currentIndex: 0,
      events: [],
      settings: settingsWith(input.settings),
      demo: false,
      createdAt: (toDate(now) || new Date()).toISOString()
    };
  }

  /*
   * Demodata: valpen Milo, 10 veckor, två personer.
   * Senaste kiss för 48 minuter sedan → nästa rastning om ca 12 min
   * (intervall 60 min). Olyckor för 3 och 5 dagar sedan, torra dagar
   * sedan dess → streak att visa upp. Tydligt märkt demo: true.
   */
  function demoState(now) {
    now = toDate(now) || new Date();
    function ago(min) { return new Date(now.getTime() - min * 60000).toISOString(); }
    var ev = [], n = 0;
    function add(type, minAgo, personId) {
      ev.push({ id: "demo" + (++n), type: type, ts: ago(minAgo), personId: personId || "p1" });
    }
    /* Tidigare dagar: tät logg som en riktig valpvecka, olyckor som
       sedan upphört (för 5 och 3 dagar sedan). */
    var steps = [170, 140, 205, 155, 190, 150, 215, 165];
    var cursor = 5 * 1440 + 420, si = 0;
    while (cursor > 400) {
      add("kiss", cursor, si % 2 ? "p2" : "p1");
      if (si % 4 === 3) add("bajs", cursor - 2, si % 2 ? "p2" : "p1");
      cursor -= steps[si % steps.length]; si++;
    }
    add("olycka", 5 * 1440 + 180);
    add("olycka", 3 * 1440 + 240, "p2");
    /* I dag (relativt nu, så demon alltid känns levande). */
    add("somn_slut", 330); add("kiss", 322); add("mat", 300);
    add("kiss", 268, "p2"); add("bajs", 266, "p2"); add("lek", 230);
    add("kiss", 205); add("somn_start", 190); add("somn_slut", 118);
    add("kiss", 110, "p2"); add("mat", 95); add("kiss", 48);
    return {
      puppy: { name: "Milo", ageWeeks: 10 },
      people: [{ id: "p1", name: "Anna" }, { id: "p2", name: "Erik" }],
      currentIndex: 1, /* Erik tar nästa */
      events: sortedEvents(ev),
      settings: settingsWith(),
      demo: true,
      createdAt: now.toISOString()
    };
  }

  return {
    EVENT_TYPES: EVENT_TYPES, EVENT_LABELS: EVENT_LABELS,
    TRIGGER_TYPES: TRIGGER_TYPES, RELIEF_TYPES: RELIEF_TYPES,
    DEFAULT_SETTINGS: DEFAULT_SETTINGS,
    intervalForAge: intervalForAge, ageLabel: ageLabel,
    isNight: isNight, nightIntervalForAge: nightIntervalForAge, intervalAt: intervalAt,
    sortedEvents: sortedEvents, lastEventOf: lastEventOf,
    isTrigger: isTrigger, isRelief: isRelief,
    nextWalk: nextWalk, reminderState: reminderState,
    currentPerson: currentPerson, advanceRotation: advanceRotation,
    switchResponsible: switchResponsible, logEvent: logEvent,
    countsToday: countsToday, countsOnDay: countsOnDay,
    accidentsPerDay: accidentsPerDay, longestDryPeriodMin: longestDryPeriodMin,
    dryStreakDays: dryStreakDays, todayTimeline: todayTimeline, stats: stats,
    formatClock: formatClock, formatDurationMin: formatDurationMin,
    formatCountdown: formatCountdown, dayStr: dayStr,
    validateSetup: validateSetup, makeState: makeState, demoState: demoState,
    settingsWith: settingsWith
  };
});
