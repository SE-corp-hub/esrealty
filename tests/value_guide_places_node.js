"use strict";
/* Check against prices nearby and the residential land descent (calculation 2026.12.1). */
const assert = require("assert"), fs = require("fs"), path = require("path");
const ROOT = path.resolve(__dirname, "..");
const read = f => JSON.parse(fs.readFileSync(path.join(ROOT, f), "utf8"));
const P = require("../market-scan/comparables/places.js");
const MATCH = require("../market-scan/comparables/match.js");
const EST = require("../js/estimator.js"), core = EST.core;
const config = read("data/zonal-config.json"), CAL = read("data/calibration.json"), index = read("data/batangas-zonal.json");
let n = 0;
const test = (name, fn) => { fn(); n++; console.log("[PASS] " + name); };
const row = (project, factor, street) => ({ kind: "house_lot", place: "T|B", street: street || "", project, res: Math.log(factor) });

test("one price is not enough; two pull part of the way; many nearly all of it", () => {
  assert.strictEqual(P.factorFrom([row("a", 0.5)], ""), null);
  assert.ok(Math.abs(P.factorFrom([row("a", 0.5), row("a", 0.5)], "").factor - Math.sqrt(0.5)) < 0.001);
  const many = P.factorFrom("abcdefghi".split("").map(p => row(p, 0.5)), "").factor;
  assert.ok(many > 0.5 && many < 0.55, String(many));
});
test("a listed street uses its own prices, and gets nothing when it has none", () => {
  const rows = [row("a", 0.5, "ONE ST"), row("a", 0.5, "ONE ST"), row("b", 2, "TWO ST"), row("b", 2, "TWO ST")];
  assert.ok(P.factorFrom(rows, "ONE ST").factor < 1 && P.factorFrom(rows, "TWO ST").factor > 1);
  assert.strictEqual(P.factorFrom(rows, "THREE ST"), null);
  assert.strictEqual(P.factorFrom(rows, "ALL STREETS").level, "barangay");
});
test("factors stay inside the caps", () => {
  assert.ok(P.factorFrom(Array.from({ length: 40 }, (_, i) => row("p" + i, 0.01)), "").factor >= P.RULES.CAP[0]);
  assert.ok(P.factorFrom(Array.from({ length: 40 }, (_, i) => row("p" + i, 100)), "").factor <= P.RULES.CAP[1]);
});
test("every committed factor is inside the caps and names a real barangay", () => {
  ["house_lot", "vacant_lot"].forEach(kind => Object.entries(CAL.places[kind]).forEach(([k, v]) => {
    const [town, brgy] = k.split("|"), m = index.municipalities.find(x => x.name === town);
    assert.ok(m, k); assert.ok(read("data/bir-batangas/municipalities/" + m.slug + ".json").barangays[brgy], k);
    [v].concat(Object.values(v.streets || {})).forEach(x => assert.ok(x.factor >= 0.4 && x.factor <= 2.5 && x.records >= 1, k));
  }));
});
test("the estimator applies the same factor, on residential land by the factor method only", () => {
  const cfg = { townCalibration: { places: { month: "2026-12", house_lot: { "T|B": { factor: 0.8, records: 4, projects: 2, streets: { "ONE ST": { factor: 0.6, records: 3 } } } } } } };
  const f = (street, depth, kind, use, method) => core.placeCalibrationFor(cfg, "t", "b", street, kind || "house_lot", use || "residential", method || "factor", depth);
  assert.strictEqual(f("one st", 1).factor, 0.6);
  assert.strictEqual(f("", 2).factor, 0.8);
  assert.strictEqual(f("all streets", 1).factor, 0.8);
  [f("two st", 1), f("", 3), f("one st", 1, "vacant_lot"), f("one st", 1, null, "commercial"), f("one st", 1, null, null, "time-indexed")].forEach(x => assert.strictEqual(x, null));
});
test("the figure is land x factor, it reconciles, and skipPlaceCheck gives the plain guide", () => {
  const cfg = Object.assign({}, config, { townCalibration: CAL });
  const key = Object.keys(CAL.places.house_lot).find(k => { const [t, b] = k.split("|"), m = index.municipalities.find(x => x.name === t); return read("data/bir-batangas/municipalities/" + m.slug + ".json").barangays[b].other; });
  const [town, brgy] = key.split("|"), md = read("data/bir-batangas/municipalities/" + index.municipalities.find(x => x.name === town).slug + ".json");
  const o = { purpose: "selling", type: "house_lot", municipality: town, barangay: brgy, streetKey: "", allOther: true, classification: "RR", area: 100, floorArea: 50, landMethod: "factor", features: [], floors: "1", ageBand: "6-10", construction: "mixed_chb" };
  const a = core.computeEstimate(cfg, index, md, o), b = core.computeEstimate(cfg, index, md, Object.assign({ skipPlaceCheck: true }, o));
  assert.ok(a.placeCalibration && !b.placeCalibration);
  assert.ok(Math.abs(a.landValue - b.landValue * a.placeCalibration.factor) <= 1);
  assert.strictEqual(a.improvement, b.improvement);
  assert.ok(core.integrityCheck(a).ok);
});
test("a higher BIR rate never gives a lower residential land price", () => {
  let last = 0;
  for (let rate = 500; rate <= 40000; rate += 50) {
    const v = core.rampBandMid(config, "residential", rate) * rate;
    assert.ok(v >= last - 0.5, "drops at " + rate); last = v;
  }
  assert.strictEqual(core.rampBandMid(config, "residential", 10000), 1.4);
});
test("a barangay with listed streets but no rate for others uses its own middle street, not the town's", () => {
  let seen = 0;
  index.municipalities.forEach(m => {
    const md = read("data/bir-batangas/municipalities/" + m.slug + ".json");
    Object.entries(md.barangays).forEach(([name, b]) => {
      const rates = Object.entries(b.streets || {}).filter(([k]) => !/^all streets$/i.test(k.trim())).map(([, s]) => Number(s.classes && s.classes.RR && s.classes.RR.value)).filter(v => v > 0);
      if (!rates.length || (b.other && b.other.RR > 0)) return;
      const r = core.computeEstimate(config, index, md, { type: "vacant_lot", municipality: m.name, barangay: name, streetKey: "", classification: "RR", area: 200, landMethod: "factor", features: [] });
      assert.ok(r.planningReference.ratePerSqm >= Math.min(...rates) && r.planningReference.ratePerSqm <= Math.max(...rates), m.name + " " + name);
      seen++;
    });
  });
  assert.ok(seen >= 40, String(seen));
});
test("a subdivision listed under two names answers to either; a phase in brackets may be missing", () => {
  const bir = MATCH.loadBir(ROOT);
  assert.strictEqual(MATCH.matchAddress(bir, "Lot 10 Blk. 40 Phase 1 LUMINA HOMES SAN VICENTE, CITY OF STO. TOMAS, BATANGAS", "house_lot").streetKey, "lumina homes bria homes");
});
test("only dated bank lists feed the check, never Batangas City's proposed values, and old lists drop out", () => {
  const ref = read("data/comparables/land-references.json");
  assert.ok(P.referenceRecords(ref, "2026-12-30").length > 0);
  assert.strictEqual(P.referenceRecords(ref, "2028-12-30").length, 0, "old lists drop out");
  assert.ok(P.referenceRecords(ref, "2026-12-30").every(r => /^ref:pnb:/i.test(r.id)), "only the PNB list reaches the check");
});
test("the monthly check quoted beside a figure is the one that fits it, one estate cannot carry it", () => {
  const acc = read("data/comparables/accuracy-latest.json"), cfg = { evidence: core.evidenceContext(read("data/comparables/batangas-latest.json"), CAL, acc, null) };
  const near = core.evidenceLevel(cfg, "residential", "vacant_lot", true), not = core.evidenceLevel(cfg, "residential", "vacant_lot", false), v = acc.overall.vacant_lot;
  assert.strictEqual(near.records, v.nearby.n); assert.strictEqual(not.medianAbs, v.elsewhere.medianAbs);
  assert.strictEqual(not.inBand, Math.min(v.elsewhere.inBand, v.elsewhere.inBandByProject));
  assert.ok(/with no check against prices nearby/.test(not.text) && /checked against prices nearby/.test(near.text));
});
console.log("ALL GREEN (" + n + " checks)");
