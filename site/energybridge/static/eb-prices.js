/* EnergyBridge livepriser — elprisetjustnu.se API, kvartspriser SE1–SE4.
   Priser exkl. moms, påslag och skatter. Vid fel visas ärligt felläge,
   aldrig påhittade siffror. Attribution finns i sidfoten. */
(function () {
  "use strict";
  function stockholmToday() {
    return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Stockholm",
      year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  }
  function apiUrl(dateStr, area) {
    var p = dateStr.split("-");
    return "https://www.elprisetjustnu.se/api/v1/prices/" + p[0] + "/" + p[1] + "-" + p[2] + "_" + area + ".json";
  }
  function fetchArea(dateStr, area) {
    return fetch(apiUrl(dateStr, area)).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }).then(function (rows) {
      if (!Array.isArray(rows) || !rows.length) throw new Error("Tomt svar");
      return rows.map(function (r) {
        return { time: r.time_start, ore: r.SEK_per_kWh * 100 };
      });
    });
  }
  function hourlyMeans(points) {
    var byHour = {};
    points.forEach(function (p) {
      var h = parseInt(p.time.slice(11, 13), 10);
      (byHour[h] = byHour[h] || []).push(p.ore);
    });
    return Object.keys(byHour).map(Number).sort(function (a, b) { return a - b; })
      .map(function (h) {
        var v = byHour[h];
        return { hour: h, ore: v.reduce(function (a, b) { return a + b; }, 0) / v.length };
      });
  }
  function mean(points) {
    return points.reduce(function (a, p) { return a + p.ore; }, 0) / points.length;
  }
  function fmt(x, dec) { return x.toFixed(dec == null ? 0 : dec).replace(".", ","); }
  function el(id) { return document.getElementById(id); }
  function fail(id, msg) { var n = el(id); if (n) n.innerHTML =
    '<p class="muted">' + msg + ' Försök igen om en stund — vi visar inga påhittade priser.</p>'; }

  /* ---- Startsida: Lag 18 vs Lag 23 (SE3) + dagsmedel SE1–SE4 ---- */
  function initHome() {
    var duel = el("eb-duel"); if (!duel) return;
    var today = stockholmToday();
    var dl = el("eb-dateline");
    if (dl) dl.textContent = new Intl.DateTimeFormat("sv-SE",
      { timeZone: "Europe/Stockholm", weekday: "long", day: "numeric", month: "long", year: "numeric" })
      .format(new Date()) + " · SE1–SE4";
    Promise.all(["SE1", "SE2", "SE3", "SE4"].map(function (a) {
      return fetchArea(today, a).then(function (pts) { return { area: a, pts: pts }; })
        .catch(function () { return { area: a, pts: null }; });
    })).then(function (res) {
      var se3 = res.filter(function (r) { return r.area === "SE3"; })[0];
      if (!se3.pts) { fail("eb-duel", "Dagens priser kunde inte hämtas just nu."); }
      else {
        var hours = hourlyMeans(se3.pts);
        var h18 = hours.filter(function (h) { return h.hour === 18; })[0];
        var h23 = hours.filter(function (h) { return h.hour === 23; })[0];
        if (h18 && h23) {
          var diff = h18.ore - h23.ore, pct = Math.round(Math.abs(diff) / h18.ore * 100);
          duel.innerHTML =
            '<div class="duel-top"><span class="when">Lag 18 vs Lag 23 · <b>SE3</b> · ' + today + '</span>' +
            '<span class="pill"><span class="dot"></span>Spotpris</span></div>' +
            '<div class="teams">' +
            '<div class="team ' + (diff > 0 ? "loser" : "winner") + '"><div class="tname">Lag 18</div><div class="clock">kl 18–19</div>' +
            '<div class="price">' + fmt(h18.ore) + '</div><div class="unit">öre/kWh · timmedel</div></div>' +
            '<div class="vs">vs</div>' +
            '<div class="team ' + (diff > 0 ? "winner" : "loser") + '"><div class="tname">Lag 23</div><div class="clock">kl 23–24</div>' +
            '<div class="price">' + fmt(h23.ore) + '</div><div class="unit">öre/kWh · timmedel</div></div></div>' +
            '<p class="muted">' + (diff > 0
              ? "Möjligheten i dagens priser: kl 23–24 är " + fmt(diff) + " öre/kWh (" + pct + " %) billigare än kl 18–19 i SE3. Vänta smart. Betala mindre."
              : "I dag är kl 18–19 inte dyrare än kl 23–24 i SE3 — prisbilden varierar per dag.") +
            ' Spotpris exkl. moms, påslag och skatter.</p>';
        }
      }
      var grid = el("eb-areas");
      if (grid) grid.innerHTML = res.map(function (r) {
        return '<div class="area-cell"><div class="a">' + r.area + '</div><div class="v">' +
          (r.pts ? fmt(mean(r.pts)) : "–") + '</div><div class="u">öre/kWh dagsmedel' +
          (r.pts ? "" : " (kunde inte hämtas)") + '</div></div>';
      }).join("");
    });
  }

  /* ---- Elprissida: område, dagsmedel, staplar, kvartspristabell ---- */
  function initPrices() {
    var box = el("eb-prices"); if (!box) return;
    var select = el("eb-area"), today = stockholmToday();
    function load(area) {
      box.innerHTML = '<p class="muted">Hämtar dagens kvartspriser för ' + area + ' …</p>';
      fetchArea(today, area).then(function (pts) {
        var hours = hourlyMeans(pts);
        var cheap = hours.reduce(function (a, b) { return b.ore < a.ore ? b : a; });
        var exp = hours.reduce(function (a, b) { return b.ore > a.ore ? b : a; });
        var max = Math.max.apply(null, hours.map(function (h) { return h.ore; }));
        var bars = hours.map(function (h) {
          return '<div class="bar" style="height:' + Math.max(4, Math.round(h.ore / max * 100)) +
            '%" title="kl ' + ("0" + h.hour).slice(-2) + ": " + fmt(h.ore, 1) + ' öre/kWh"></div>';
        }).join("");
        var rows = pts.map(function (p) {
          return "<tr><td>" + p.time.slice(11, 16) + "</td><td>" + fmt(p.ore, 2) + "</td></tr>";
        }).join("");
        box.innerHTML =
          '<div class="card glass reveal"><div class="price-hero">' +
          '<div><div class="muted">Dagsmedel ' + area + " · " + today + '</div>' +
          '<div class="price-big">' + fmt(mean(pts), 1) + ' <small>öre/kWh exkl. moms</small></div></div>' +
          '<div class="stat cheap"><div class="muted">Billigaste timme</div><div class="v">kl ' +
            ("0" + cheap.hour).slice(-2) + " · " + fmt(cheap.ore, 1) + ' öre</div></div>' +
          '<div class="stat exp"><div class="muted">Dyraste timme</div><div class="v">kl ' +
            ("0" + exp.hour).slice(-2) + " · " + fmt(exp.ore, 1) + ' öre</div></div></div>' +
          '<div class="bars" role="img" aria-label="Timpriser under dygnet">' + bars + "</div>" +
          '<p class="muted">Källa: elprisetjustnu.se, ' + today + ", " + area + ", " + pts.length +
          ' kvartspunkter. Spotpris exkl. moms, påslag, elnät och energiskatt — din totalkostnad beror också på ditt avtal. <a href="jamfor.html">Räkna på ditt avtal</a>.</p></div>' +
          '<div class="card reveal"><h2>Alla kvartspriser</h2><table><thead><tr><th>Tid</th><th>öre/kWh exkl. moms</th></tr></thead><tbody>' +
          rows + "</tbody></table></div>";
      }).catch(function () {
        fail("eb-prices", "Priserna för " + area + " kunde inte hämtas just nu.");
      });
    }
    if (select) select.addEventListener("change", function () { load(select.value); });
    load(select ? select.value : "SE3");
  }

  document.addEventListener("DOMContentLoaded", function () { initHome(); initPrices(); });
})();
