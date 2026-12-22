/* Jämför-sidan: kopplar formuläret till EBCalc. Spotantagande kan hämtas
   som dagens dagsmedel för valt område (märkt som antagande) eller anges
   manuellt. Inga produkter visas — bara användarens egna siffror. */
(function () {
  "use strict";
  function el(id) { return document.getElementById(id); }
  function num(id, fallback) {
    var v = parseFloat(String(el(id).value).replace(",", "."));
    return isNaN(v) ? (fallback || 0) : v;
  }
  function kr(x) { return x.toLocaleString("sv-SE", { maximumFractionDigits: 0 }) + " kr"; }
  function todayStockholm() {
    return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Stockholm",
      year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  }
  function fetchSpot(area) {
    var p = todayStockholm().split("-");
    var url = "https://www.elprisetjustnu.se/api/v1/prices/" + p[0] + "/" + p[1] + "-" + p[2] + "_" + area + ".json";
    return fetch(url).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (rows) {
        var sum = rows.reduce(function (a, r) { return a + r.SEK_per_kWh * 100; }, 0);
        return sum / rows.length;
      });
  }
  function breakdown(title, b) {
    return '<div class="card reveal"><h3>' + title + '</h3><table><tbody>' +
      "<tr><td>Elhandel</td><td>" + kr(b.elhandelKr) + "</td></tr>" +
      "<tr><td>Elnät</td><td>" + kr(b.elnatKr) + "</td></tr>" +
      "<tr><td>Energiskatt (" + String(b.energyTaxOre).replace(".", ",") + " öre/kWh)</td><td>" + kr(b.energiskattKr) + "</td></tr>" +
      "<tr><td>Moms 25 %</td><td>" + kr(b.momsKr) + "</td></tr>" +
      "<tr><td><strong>Totalt per år inkl. moms</strong></td><td><strong>" + kr(b.totalKr) + "</strong></td></tr>" +
      "<tr><td>Per månad</td><td>" + kr(b.monthlyKr) + "</td></tr></tbody></table></div>";
  }
  function run(spot, spotNote) {
    var customer = { annualKwh: num("f-kwh"), gridMonthlyKr: num("f-grid-monthly"),
      gridOrePerKwh: num("f-grid-ore") };
    var current = { name: "Ditt nuvarande avtal", type: el("f-type").value,
      markupOre: num("f-markup"), fixedOre: el("f-fixed").value === "" ? null : num("f-fixed"),
      monthlyFeeKr: num("f-fee"), breakFeeKr: num("f-break") };
    var alternative = { name: "Alternativ du anger", type: el("a-type").value,
      markupOre: num("a-markup"), fixedOre: el("a-fixed").value === "" ? null : num("a-fixed"),
      monthlyFeeKr: num("a-fee") };
    var northern = el("f-northern").checked;
    var res = window.EBCalc.compare(current, alternative, customer, spot,
      { taxDate: todayStockholm(), northernDeduction: northern });
    var tax = res.current.energyTaxOre;
    var saving = res.savingKr;
    el("eb-result").innerHTML =
      '<div class="card glass reveal"><h2>' +
      (saving > 0 ? "Alternativet är " + kr(saving) + " billigare per år i den här beräkningen"
        : saving < 0 ? "Ditt nuvarande avtal är " + kr(-saving) + " billigare per år i den här beräkningen"
        : "Avtalen kostar lika mycket i den här beräkningen") + "</h2>" +
      (current.breakFeeKr ? "<p>Första året, efter brytavgift " + kr(current.breakFeeKr) +
        ": " + (res.savingFirstYearKr >= 0 ? kr(res.savingFirstYearKr) + " billigare" :
        kr(-res.savingFirstYearKr) + " dyrare") + ".</p>" : "") +
      '<p class="muted">Detta är en uppskattning utifrån siffrorna du angett — inte ett löfte. ' +
      "Spotantagande: " + spot.toFixed(1).replace(".", ",") + " öre/kWh exkl. moms (" + spotNote + "). " +
      "Energiskatt " + String(tax).replace(".", ",") + " öre/kWh exkl. moms enligt Skatteverkets sats för i år" +
      (northern ? ", inklusive avdrag 9,6 öre för vissa norra kommuner på ditt eget val — kontrollera att din kommun omfattas" :
        "; avdrag 9,6 öre i vissa norra kommuner är inte inräknat") +
      ". Avgifter antas exkl. moms; moms läggs en gång på totalsumman. Framtida spotpriser är okända.</p></div>" +
      '<div class="grid">' + breakdown("Ditt nuvarande avtal", res.current) +
      breakdown("Alternativ du anger", res.alternative) + "</div>";
    el("eb-result").scrollIntoView({ behavior: "smooth" });
  }
  document.addEventListener("DOMContentLoaded", function () {
    var form = el("eb-calc-form"); if (!form) return;
    var postcode = el("f-postcode"), area = el("f-area");
    postcode.addEventListener("change", function () {
      var guess = window.EBCalc.areaFromPostcode(postcode.value);
      if (guess) area.value = guess;
    });
    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var manual = el("f-spot").value;
      if (manual !== "") { run(num("f-spot"), "ditt eget antagande"); return; }
      el("eb-result").innerHTML = '<p class="muted">Hämtar dagens spotpris för ' + area.value + " …</p>";
      fetchSpot(area.value).then(function (spot) {
        run(spot, "dagens dagsmedel " + area.value + " från elprisetjustnu.se — ett antagande, inte ett årspris");
      }).catch(function () {
        el("eb-result").innerHTML = '<p class="muted">Spotpriset kunde inte hämtas just nu. ' +
          "Ange ett eget spotantagande i formuläret så räknar vi på det i stället — vi gissar inga priser.</p>";
      });
    });
  });
})();
