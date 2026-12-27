/* Paid Location Business Report: what kind of place the customer has. Whose it is (owned, rented, to rent,
 * to buy), what stands there now (empty land, a house, a building, a unit inside one, a farm), and whether
 * anything must be built.
 *
 * One file for every side, so the form, the quick report, the page, the PDF and the spreadsheet agree:
 *   the form asks these three right after the pin, and then only the questions that fit the answers;
 *   js/location_land.js reads which size counts, the land or the floor inside;
 *   js/location_money.js adds the cost of building, renovating or tearing down;
 *   js/location_plan.js turns the answers into the steps before opening and what to watch.
 *
 * The values kept in an order are plain words, so an order can be read without this file. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ESREALTY_LR_PLACE = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var UNKNOWN = "I don't know";
  // v: the word kept in the order, t: what the customer reads, s: the line under it, i: its picture,
  // n: a shorter name for summaries, where the question is not beside the answer.
  var TENURE = [
    { v: "Mine", t: "I own it", s: "or my family does", i: "key" },
    { v: "Rented", t: "I rent it now", s: "I pay rent", i: "doc" },
    { v: "One I plan to rent", t: "I plan to rent it", s: "no lease signed yet", i: "calendar" },
    { v: "One I plan to buy", t: "I plan to buy it", s: "not paid yet", i: "wallet" },
    { v: UNKNOWN, t: "Just looking", s: "I am still choosing a place", i: "search" },
  ];
  var NOW = [
    { v: "Empty", t: "Empty land", s: "nothing is built on it", i: "land" },
    { v: "House", t: "A house", s: "with or without a yard", i: "home" },
    { v: "Shop or building", t: "A whole building", s: "a shop, office or warehouse", i: "building" },
    { v: "Space inside a building", t: "A unit or stall", s: "in a building, mall or market", i: "shop" },
    { v: "Farm or trees", t: "A farm", s: "crops, trees or animals", i: "leaf" },
  ];
  var BUILD = { v: "Build new", t: "Yes, build new", s: "a shop or a building", i: "hammer", n: "Build new" };
  var OPEN = { v: "No building", t: "No, keep it open", s: "a stall, cart, container or yard", i: "cart", n: "Keep it open" };
  var ASIS = { v: "Use it as it is", t: "No, use it as it is", s: "only a sign and equipment", i: "check", n: "Use it as it is" };
  var RENEW = { v: "Renovate it", t: "Renovate it", s: "change the inside, keep the walls", i: "brush" };
  var DOWN = { v: "Tear it down and build", t: "Tear down, build new", s: "clear the lot and start again", i: "hammer" };
  var FIT = { v: "Renovate it", t: "Yes, fit it out", s: "walls, floor, lights or water", i: "brush", n: "Fit it out" };
  var READY = { v: "Use it as it is", t: "No, it is ready", s: "only a sign and equipment", i: "check", n: "Ready as it is" };
  var UNSURE = { v: UNKNOWN, t: "Not sure yet", s: "the report compares the costs", i: "search", n: "Not sure yet if you build" };
  var KIND = { "Empty": "land", "Farm or trees": "farm", "House": "house", "Shop or building": "building", "Space inside a building": "unit" };
  var WORK = { "Build new": "new", "No building": "open", "Use it as it is": "asis", "Renovate it": "renovate", "Tear it down and build": "rebuild" };

  /* The answers that make sense for what stands there now. */
  function works(now) {
    var k = KIND[now];
    return k === "land" || k === "farm" ? [BUILD, OPEN, UNSURE] : k === "unit" ? [READY, FIT, UNSURE] : k ? [ASIS, RENEW, DOWN, UNSURE] : [];
  }
  /* The case in short words. `inside`: the business goes into a space that is already there, so the floor
   * counts and not the land. `told`: all three were answered. */
  function of(lot) {
    lot = lot || {};
    var on = KIND[lot.use_now] || "", list = works(lot.use_now).map(function (w) { return w.v; }), work = list.indexOf(lot.work) !== -1 ? WORK[lot.work] || "" : "", t = String(lot.tenure || "");
    var unit = on === "unit", stands = on === "house" || on === "building";
    return {
      tenure: t === "Mine" ? "own" : /rent/i.test(t) ? "rent" : /buy/i.test(t) ? "buy" : "", signed: t === "Rented", on: on, work: work, told: !!(t && on && list.indexOf(lot.work) !== -1),
      unit: unit, stands: stands, bare: on === "land" || on === "farm", inside: unit || (stands && work !== "rebuild"),
      builds: work === "new" || work === "rebuild", changes: work === "new" || work === "rebuild" || work === "renovate", open: work === "open",
      unsure: !!on && list.indexOf(lot.work) !== -1 && !work, up: /upper/i.test(lot.level || "") && unit, lease: years(lot.lease),
    };
  }
  /* "3", "3 years", "18 months", "1.5 yrs" as years. 0 when it cannot be read. */
  function years(text) {
    var m = /(\d+(?:\.\d+)?)\s*(m(?:o|on|onth)?s?\b|months?|buwan)?/i.exec(String(text == null ? "" : text)); if (!m) return 0;
    var v = Number(m[1]) / (m[2] ? 12 : 1); return v > 0 && v <= 99 ? Math.round(v * 100) / 100 : 0;
  }
  /* The questions of the size step for this case, in the order they are asked; the first two are needed. */
  function asks(lot) {
    var p = of(lot);
    if (p.unit) return ["floor_area", "road", "floor", "frontage", "level", "utilities", "beside"];
    if (p.inside) return ["floor_area", "road", "floor", "area", "sqm", "frontage", "position", "ground", "utilities", "land_class", "beside"];
    return ["area", "road", "sqm", "frontage"].concat(p.work === "rebuild" ? ["old"] : [], p.builds ? ["floor"] : [], ["position", "ground", "utilities", "land_class", "beside"]);
  }
  var ALWAYS = ["tenure", "use_now", "work", "budget"];
  /* Leaves out the answers to questions this case does not ask, so an old answer never reaches the report. */
  function clean(lot) {
    var p = of(lot), keep = ALWAYS.concat(asks(lot), p.tenure === "rent" ? ["rent", "lease"] : p.tenure === "buy" ? ["price"] : []), out = {};
    Object.keys(lot || {}).forEach(function (k) { if (keep.indexOf(k) !== -1) out[k] = lot[k]; });
    if (out.work && works(out.use_now).every(function (w) { return w.v !== out.work; })) delete out.work;
    return out;
  }
  function named(list, v) { var x = list.filter(function (o) { return o.v === v; })[0] || {}; return x.n || x.t || ""; }
  /* The three answers in the words of the form, for the form and the receipt. */
  function labels(lot) { lot = lot || {}; return [named(TENURE, lot.tenure), named(NOW, lot.use_now), named(works(lot.use_now), lot.work)].filter(Boolean); }

  /* In the report's own words: "a house you own", "land you plan to rent". */
  var THING = { land: "empty land", farm: "farm land", house: "a house", building: "a building", unit: "a unit inside a building" };
  function thing(lot) {
    var p = of(lot), t = THING[p.on] || "a place";
    return t + (p.tenure === "own" ? " you own" : p.tenure === "buy" ? " you plan to buy" : p.signed ? " you rent" : p.tenure === "rent" ? " you plan to rent" : "");
  }
  var DOES = { "new": "build on it", open: "keep it open", asis: "use it as it is", renovate: "renovate it", rebuild: "tear it down and build new" };
  function does(lot) { return DOES[of(lot).work] || ""; }

  return { UNKNOWN: UNKNOWN, TENURE: TENURE, NOW: NOW, works: works, of: of, years: years, asks: asks, clean: clean, labels: labels, thing: thing, does: does };
});
