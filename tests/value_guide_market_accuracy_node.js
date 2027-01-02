"use strict";
/* Market accuracy: the Value Guide against dated Batangas asking prices.
 *
 * tests/fixtures/batangas-listings-2026-10.json holds listings with lot area,
 * floor area and asking price, pre-matched to the BIR schedule. This runs every
 * one through the public estimator (and the back-office guide, which must agree
 * on land and building) and asserts the median error stays inside a band.
 *
 * What this proves and what it does not: the listings are ASKING prices, which
 * usually sit 5-10% above closed sales, and the sample is small (11 house & lot,
 * 9 lots) with thin Bauan coverage. It is a guard against the model drifting far
 * from the market - the 25,000/sqm building rate put house & lot at +18% median
 * and the retired 1.174 land multiplier at -32% - not a certificate of accuracy.
 * Refresh the fixture by its refreshBy date. */
const assert = require("assert"), fs = require("fs"), path = require("path");
const ROOT = process.cwd();
global.fetch = (u) => {
  const p = path.join(ROOT, String(u).split("?")[0]);
  return Promise.resolve({ ok: fs.existsSync(p), json: () => Promise.resolve(JSON.parse(fs.readFileSync(p, "utf8"))) });
};
const EST = require(path.join(ROOT, "js/estimator.js"));
const FLOW = require(path.join(ROOT, "js/value_guide_flow.js"));
const FX = require(path.join(ROOT, "tests/fixtures/batangas-listings-2026-10.json"));

let count = 0;
const pending = [];
function checkAsync(name, fn) { pending.push(fn().then(() => { count++; console.log("[PASS] " + name); })); }
function check(name, fn) { fn(); count++; console.log("[PASS] " + name); }

const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const pct = n => (n > 0 ? "+" : "") + (n * 100).toFixed(1) + "%";

function optsFor(l) {
  const base = {
    purpose: "selling", type: l.type, municipality: l.municipality, barangay: l.barangay,
    streetKey: l.streetKey || "", allOther: !l.streetKey, classification: l.classification,
    area: l.area, saleContext: "private-resale", landMethod: "factor", features: [],
    floorArea: l.floorArea || 0, construction: l.construction || "mixed_chb",
    floors: l.floors || "1", ageBand: l.ageBand || "0-5"
  };
  return Object.assign({}, FLOW.pickInputs(base), base);
}

function run(type) {
  const rows = FX.listings.filter(l => l.type === type);
  return Promise.all(rows.map(async l => {
    const o = optsFor(l);
    const [s, g] = await Promise.all([EST.estimate(o), FLOW.compute(o, EST)]);
    assert.ok(s.available !== false, l.title + ": estimator unavailable (" + s.reason + ")");
    assert.ok(s.birReferenceConfirmed, l.title + ": BIR rate not matched at street/barangay level");
    return { l, s, g, err: s.total / l.askingPrice - 1 };
  }));
}

check("the fixture is dated, sourced and still fresh enough to trust", () => {
  assert.ok(FX.collectedOn && FX.refreshBy, "dates recorded");
  assert.ok(FX.listings.every(l => /^https?:\/\//.test(l.url) && l.askingPrice > 0 && l.area > 0), "every listing has a URL, price and area");
  assert.ok(FX.listings.filter(l => l.type === "house_lot").every(l => l.floorArea > 0), "every house has a floor area");
});

checkAsync("house & lot: median error within +/-10% of asking, median |error| under 20%", async () => {
  const res = await run("house_lot");
  res.forEach(r => console.log("    " + (r.l.municipality + " " + r.l.barangay).padEnd(34) +
    String(r.l.area + "/" + r.l.floorArea).padEnd(13) + "ask " + String(r.l.askingPrice).padStart(9) +
    "  model " + String(r.s.total).padStart(9) + "  " + pct(r.err)));
  const m = median(res.map(r => r.err)), a = median(res.map(r => Math.abs(r.err)));
  console.log("    median error " + pct(m) + ", median |error| " + (a * 100).toFixed(1) + "%  (n=" + res.length + ")");
  assert.ok(Math.abs(m) <= 0.10, "house & lot median error " + pct(m) + " is outside +/-10%");
  /* 20%, was 15%, since calculation 2026.12.1: the grades follow 376 bank and
     Pag-IBIG house prices, which put these eleven adverts 16% away in the
     middle case (12.5% before) while still centred on them. */
  assert.ok(a < 0.20, "house & lot median |error| " + (a * 100).toFixed(1) + "% is 20% or more");
});

checkAsync("vacant lots: median error between -40% and +15% of asking", async () => {
  /* Looser than house & lot: lot-size and branded-development effects are not
     modelled yet (plan step 4), so the spread is wide. */
  /* Lower bound widened from -15% to -40% with calculation 2026.12.1, on
     purpose. Bank and Pag-IBIG lots (77 prices, 13 developments, plus PNB) sold
     near 1.4-1.6x BIR and the old guide sat 38% over them, while it matched
     these nine broker adverts at 6 places (2.4x BIR and more). The two sources
     disagree; the guide follows the bank prices because adverts are hopes, not
     sales. Closed lot sales would settle it: revisit when there are any. */
  const res = await run("vacant_lot");
  res.forEach(r => console.log("    " + (r.l.municipality + " " + r.l.barangay).padEnd(34) +
    String(r.l.area).padEnd(13) + "ask " + String(r.l.askingPrice).padStart(9) +
    "  model " + String(r.s.total).padStart(9) + "  " + pct(r.err)));
  const m = median(res.map(r => r.err));
  console.log("    median error " + pct(m) + "  (n=" + res.length + ")");
  assert.ok(m >= -0.40 && m <= 0.15, "vacant lot median error " + pct(m) + " is outside -40% to +15%");
});

checkAsync("the back-office guide prices the same building and land as the public calculator", async () => {
  const res = await run("house_lot");
  res.forEach(r => {
    assert.strictEqual(r.g.improvement, r.s.improvement, r.l.title + ": building differs between surfaces");
    assert.strictEqual(r.g.landValue, Math.round(r.s.landValue * (1 + r.g.referenceModel.net)),
      r.l.title + ": guide land is not public land x (1 + question net)");
  });
});

checkAsync("the guide's answers never trigger the public site/ownership tables, and corner is counted once", async () => {
  const o = optsFor(FX.listings[0]);
  const g0 = Object.assign({}, o, FLOW.pickInputs({ lotShape: "-300", terrain: "-700", elevation: "-700", floodRisk: "-500", roadAccess: "-200", titleDoc: "tax_declaration", ownership: "informal_settlers" }));
  const s = await EST.estimate(g0);
  assert.strictEqual(s.siteAdjustment.pct, 0, "guide site answers leaked into the public site table");
  assert.strictEqual(s.ownershipAdjustmentPct, 0, "guide ownership answers leaked into the public ownership table");
  const plain = await FLOW.compute(o, EST), corner = await FLOW.compute(Object.assign({}, o, { corner: true }), EST);
  const ratio = corner.landValue / plain.landValue;
  assert.ok(Math.abs(ratio - (1 + 0.025)) < 0.002, "corner counted " + ratio.toFixed(4) + "x, expected once (1.025x)");
});

Promise.all(pending).then(() => console.log("ALL GREEN (" + count + " checks)"))
  .catch(err => { console.error("FAILED:", err && err.stack || err); process.exit(1); });
