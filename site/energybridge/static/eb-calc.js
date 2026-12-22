/* EnergyBridge besparingskalkyl — portad från eb/savings.py (samma formler).
   Priser öre/kWh exkl. moms; moms 25 % en gång på summan.
   Ingen produktdata, inga besparingslöften: användaren anger eget avtal
   och eget alternativ. Testad mot Python-facit, se tests/. */
(function (root) {
  "use strict";
  var VAT_RATE = 0.25;
  var ENERGY_TAX_RATES = [["2025-01-01", 43.9], ["2026-01-01", 36.0], ["2027-01-01", 36.2]];
  var NORTHERN_DEDUCTION_ORE = 9.6;

  function round2(x) { return Math.round((x + Number.EPSILON) * 100) / 100; }

  function energyTaxOreFor(dateStr, northernDeduction) {
    var day = dateStr || new Date().toISOString().slice(0, 10);
    var rate = ENERGY_TAX_RATES[0][1];
    ENERGY_TAX_RATES.forEach(function (r) { if (day >= r[0]) rate = r[1]; });
    if (northernDeduction) rate -= NORTHERN_DEDUCTION_ORE;
    return round2(rate);
  }

  function areaFromPostcode(postcode) {
    var pc = String(postcode || "").replace(/\D/g, "");
    if (pc.length !== 5) return null;
    var p = parseInt(pc.slice(0, 2), 10);
    if (p >= 95 && p <= 99) return "SE1";
    if (p >= 80 && p <= 94) return "SE2";
    if ((p >= 20 && p <= 29) || [30, 31, 32, 33, 34, 37].indexOf(p) >= 0) return "SE4";
    return "SE3";
  }

  function energyPriceOre(contract, spotAvgOre, spotWeightedOre) {
    if (contract.type === "fast") {
      if (contract.fixedOre == null) throw new Error("Fast avtal saknar fast pris");
      return Number(contract.fixedOre);
    }
    if (contract.type === "tim") {
      return (spotWeightedOre != null ? spotWeightedOre : spotAvgOre) + (contract.markupOre || 0);
    }
    return spotAvgOre + (contract.markupOre || 0); /* rorligt */
  }

  /* contract: {name,type,markupOre,fixedOre,monthlyFeeKr}
     customer: {annualKwh,gridMonthlyKr,gridOrePerKwh} */
  function annualCost(contract, customer, spotAvgOre, opts) {
    opts = opts || {};
    if (!(customer.annualKwh > 0)) throw new Error("Årsförbrukning måste vara > 0");
    var tax = opts.energyTaxOre != null ? opts.energyTaxOre
      : energyTaxOreFor(opts.taxDate, !!opts.northernDeduction);
    var price = energyPriceOre(contract, spotAvgOre, opts.spotWeightedOre);
    var kwh = customer.annualKwh;
    var elhandel = kwh * price / 100 + (contract.monthlyFeeKr || 0) * 12;
    var elnat = kwh * (customer.gridOrePerKwh || 0) / 100 + (customer.gridMonthlyKr || 0) * 12;
    var skatt = kwh * tax / 100;
    var subtotal = elhandel + elnat + skatt;
    var moms = subtotal * VAT_RATE;
    var total = subtotal + moms;
    return {
      name: contract.name,
      elhandelKr: round2(elhandel), elnatKr: round2(elnat),
      energiskattKr: round2(skatt), subtotalExVatKr: round2(subtotal),
      momsKr: round2(moms), totalKr: round2(total),
      monthlyKr: round2(total / 12),
      firstYearKr: round2(total + (opts.breakFeeKr || 0)),
      energyPriceOre: Math.round(price * 1000) / 1000,
      energyTaxOre: tax
    };
  }

  function compare(current, alternative, customer, spotAvgOre, opts) {
    opts = opts || {};
    var cur = annualCost(current, customer, spotAvgOre, opts);
    var altOpts = Object.assign({}, opts, { breakFeeKr: current.breakFeeKr || 0 });
    var alt = annualCost(alternative, customer, spotAvgOre, altOpts);
    return {
      current: cur, alternative: alt,
      savingKr: round2(cur.totalKr - alt.totalKr),
      savingFirstYearKr: round2(cur.totalKr - alt.firstYearKr)
    };
  }

  var api = { VAT_RATE: VAT_RATE, energyTaxOreFor: energyTaxOreFor,
    areaFromPostcode: areaFromPostcode, annualCost: annualCost, compare: compare };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.EBCalc = api;
})(typeof window !== "undefined" ? window : globalThis);
