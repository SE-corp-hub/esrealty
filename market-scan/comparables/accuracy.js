#!/usr/bin/env node
"use strict";
/* Monthly accuracy report: the Value Guide against this month's bank listings.
 *
 *   node market-scan/comparables/accuracy.js [--report /tmp/report.json] [--today YYYY-MM-DD]
 *
 * Runs every house-and-lot, townhouse and vacant-lot record in
 * data/comparables/batangas-latest.json through the public estimator (same
 * inputs a visitor would give: location, lot, floor; unknown age = 6-10 years)
 * and writes data/comparables/accuracy-latest.json, plus one summary line in
 * that month's history.json entry.
 *
 * How to read it. Bank prices are "as is, where is" and usually sit BELOW
 * resale asking prices, so a model aimed at resale should come out somewhat
 * above them: +0% to +25% is the expected place. The headline figure is the
 * PROJECT-WEIGHTED median - the median of each project's (or barangay's) median
 * error - because one subdivision can supply half the records (47 Plantacion
 * Meridienne lots in Oct 2026) and would otherwise decide the answer alone.
 *
 * Fair test. The guide corrects its land from bank prices in the same barangay
 * (places.js), so each price is LEFT OUT of its own correction before the guide
 * is compared with it. "nearby" is the result where other prices were found
 * nearby; "elsewhere" is the guide with no such help, on every price, which is
 * what to expect in a barangay where no bank is selling.
 *
 * Nothing here changes a price. Problems go to the run report, and the monthly
 * workflow raises them in its issue for a person to review (plan stage F). */

const fs = require("fs"), path = require("path");
const ROOT = path.resolve(__dirname, "../..");
const { projectKey, distinctive } = require("./match.js");
const places = require("./places.js");
const args = process.argv.slice(2);
const arg = (k, d) => { const i = args.indexOf("--" + k); return i >= 0 ? args[i + 1] : d; };

/* Alert bands for the project-weighted median error (model / bank price - 1),
   only checked when a kind has enough projects to mean something. */
const BANDS = { house_lot: [-0.15, 0.35], vacant_lot: [-0.15, 0.35] };
const MIN_CLUSTERS = 5;
const SHIFT_ALERT = 0.15; /* month-over-month move in a headline figure */
/* The guide aims at a likely sale price, taken as the bank or Pag-IBIG price x
   (1 + BANK_GAP), the same lift calibrate.js and fit-model.js use. */
const BANK_GAP = 0.10;
const SIZE_BANDS = [[30, "under 30 sqm"], [50, "30-49 sqm"], [80, "50-79 sqm"], [150, "80-149 sqm"], [null, "150 sqm and up"]];
const sizeBand = floor => { let i = 0; while (i < SIZE_BANDS.length - 1 && !(SIZE_BANDS[i][0] > floor)) i++; return SIZE_BANDS[i][1]; };

const median = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const r3 = x => x == null ? null : Math.round(x * 1000) / 1000;

function loadEstimator(root) {
  if (typeof global.fetch !== "function" || !global.__comparablesFetchShim) {
    global.fetch = u => {
      const p = path.join(root, String(u).split("?")[0]);
      return Promise.resolve({ ok: fs.existsSync(p), json: () => Promise.resolve(JSON.parse(fs.readFileSync(p, "utf8"))) });
    };
    global.__comparablesFetchShim = true;
  }
  return require(path.join(root, "js/estimator.js"));
}

function summarise(rows) {
  const clusters = {};
  rows.forEach(x => { (clusters[x.cluster] = clusters[x.cluster] || []).push(x.err); });
  const cm = Object.values(clusters).map(median);
  /* likelySale: error against price x (1 + BANK_GAP), the figure the guide aims
     at; inBand: share of likely sale prices inside the guide's own range, which is
     drawn around that same figure; within20:
     share of records within 20% of the likely sale price */
  const ls = rows.map(x => x.model / (x.r.price * (1 + BANK_GAP)) - 1);
  const inside = x => x.low != null && x.r.price * (1 + BANK_GAP) >= x.low && x.r.price * (1 + BANK_GAP) <= x.high;
  /* the same share with every development counted once, so 45 lots of one estate cannot carry it */
  const shares = Object.values(rows.reduce((m, x) => { (m[x.cluster] = m[x.cluster] || []).push(inside(x) ? 1 : 0); return m; }, {})).map(v => v.reduce((a, b) => a + b, 0) / v.length);
  return { n: rows.length, projects: cm.length, projectWeightedMedian: r3(median(cm)), median: r3(median(rows.map(x => x.err))), medianAbs: r3(median(rows.map(x => Math.abs(x.err)))),
    likelySale: { median: r3(median(ls)), medianAbs: r3(median(ls.map(Math.abs))), within20: r3(ls.filter(v => Math.abs(v) <= 0.20).length / (ls.length || 1)) },
    inBand: r3(rows.filter(inside).length / (rows.length || 1)), inBandByProject: r3(shares.reduce((a, b) => a + b, 0) / (shares.length || 1)) };
}

async function accuracy(opts) {
  const root = opts.root || ROOT;
  const dir = opts.dir || path.join(root, "data/comparables");
  const snap = require("./evidence.js").readEvidence(dir);   /* today's list plus the prices kept from earlier lists */
  const EST = loadEstimator(root);
  const rows = [], skipped = [];
  const known = [...new Set(snap.records.map(r => distinctive(r.project || "").join(" ")).filter(Boolean))];
  for (const r of snap.records) {
    if (["vacant_lot", "house_lot", "townhouse"].indexOf(r.kind) < 0) continue;
    const type = r.kind === "vacant_lot" ? "vacant_lot" : "house_lot";
    const e = await EST.estimate({
      skipPlaceCheck: true, purpose: "selling", type, municipality: r.municipality, barangay: r.barangay,
      streetKey: r.streetKey || "", allOther: !r.streetKey, classification: "RR", area: r.lotArea,
      saleContext: "private-resale", landMethod: "factor", features: [],
      floorArea: r.floorArea || 0, construction: "mixed_chb", floors: "1", ageBand: "6-10"
    });
    if (!e || e.available === false || !(e.total > 0)) { skipped.push({ id: r.id, reason: (e && e.reason) || "no estimate" }); continue; }
    rows.push({ r, e, kind: type, cluster: type + "|" + r.municipality + "|" + projectKey(r, known) });
  }
  const cfg = (await EST.loadData()).config, refFile = path.join(dir, "land-references.json"), refRows = [];
  const today = opts.today || new Date().toISOString().slice(0, 10);
  if (fs.existsSync(refFile)) for (const r of places.referenceRecords(JSON.parse(fs.readFileSync(refFile, "utf8")), today)) {
    const e = await EST.estimate({ skipPlaceCheck: true, purpose: "selling", type: "vacant_lot", municipality: r.municipality, barangay: r.barangay, streetKey: r.streetKey || "", classification: "RR", area: r.lotArea, saleContext: "private-resale", landMethod: "factor", features: [] });
    if (e && e.total > 0) refRows.push({ r, e, kind: "vacant_lot", cluster: "vacant_lot|" + r.municipality + "|" + projectKey(r, known) });
  }
  /* opts.skipNearby: the guide without the nearby check, for tests of the arithmetic */
  const used = !opts.skipNearby && !!(cfg.townCalibration && cfg.townCalibration.places);
  /* the correction is measured on land before the town factor, which it replaces */
  const landOf = x => x.e.landValue / (x.e.townCalibration ? x.e.townCalibration.factor : 1);
  const evidence = rows.concat(refRows).filter(x => x.e.source.depth <= 2 && (x.r.matchLevel === "street" || x.r.matchLevel === "barangay")).map(x => ({ x, kind: x.kind, place: places.placeKey(x.r), street: x.r.streetKey || "", project: x.cluster, n: x.r.n || 1, res: places.residual(x.r.price, landOf(x), x.e.improvement) }));
  const mine = new Map(evidence.map(v => [v.x, v]));
  rows.forEach(x => {
    const me = mine.get(x), near = used && me ? places.factorFrom(evidence.filter(o => o !== me && o.kind === me.kind && o.place === me.place), me.street) : null;
    x.plain = { r: x.r, cluster: x.cluster, model: x.e.total, low: x.e.low, high: x.e.high, err: x.e.total / x.r.price - 1 };
    x.nearby = !!near;
    x.model = near ? Math.round(landOf(x) * near.factor) + x.e.improvement : x.e.total;
    const rng = EST.core.rangeFactors(cfg, x.kind, "residential", x.e.source.depth, x.nearby);
    x.low = Math.round(x.model * rng.lowFactor); x.high = Math.round(x.model * rng.highFactor);
    x.err = x.model / x.r.price - 1;
  });

  const byKind = {}, byTown = {}, bySource = {}, clusters = {};
  rows.forEach(x => {
    (byKind[x.kind] = byKind[x.kind] || []).push(x);
    (byTown[x.r.municipality + "|" + x.kind] = byTown[x.r.municipality + "|" + x.kind] || []).push(x);
    (bySource[x.r.source] = bySource[x.r.source] || []).push(x);
    (clusters[x.cluster] = clusters[x.cluster] || []).push(x);
  });
  const bySize = {};
  (byKind.house_lot || []).forEach(x => { const k = sizeBand(x.r.floorArea || 0); (bySize[k] = bySize[k] || []).push(x); });
  const report = {
    note: "Value Guide vs the bank and Pag-IBIG prices seen in the last 183 days, today's list included (market-scan/comparables/accuracy.js). error = guide / bank price - 1. Bank 'as is' prices usually sit below resale, so +0% to +25% is expected; the guide aims at a likely sale price, taken as the bank price x 1.10 (likelySale). Headline = project-weighted median. inBand = share of likely sale prices (bank price x 1.10) inside the guide's own range. Every price is left out of its own check against prices nearby; nearby = places where other prices were found, elsewhere = the guide without that check. Report only: nothing here changes a price.",
    generatedOn: today,
    snapshotMonth: snap.month,
    /* how many prices stand behind this report: today's list plus the ones kept from earlier lists */
    evidence: snap.evidence || { records: snap.records.length, listedNow: snap.records.length, noLongerListed: 0 },
    calculationVersion: null,
    overall: Object.fromEntries(Object.keys(byKind).sort().map(k => [k, Object.assign(summarise(byKind[k]), used ? { nearby: summarise(byKind[k].filter(x => x.nearby)), elsewhere: summarise(byKind[k].map(x => x.plain)) } : {})])),
    byTown: Object.keys(byTown).sort().map(k => { const [town, kind] = k.split("|"); return Object.assign({ town, kind }, summarise(byTown[k])); }),
    bySource: Object.fromEntries(Object.keys(bySource).sort().map(k => [k, summarise(bySource[k])])),
    bySize: SIZE_BANDS.map(b => b[1]).filter(k => bySize[k]).map(k => Object.assign({ band: k }, summarise(bySize[k]))),
    projects: Object.keys(clusters).map(k => {
      const xs = clusters[k], [kind, town, name] = k.split("|");
      return { kind, town, name, n: xs.length, birRate: xs[0].r.birRate, matchLevel: xs[0].r.matchLevel, medianError: r3(median(xs.map(x => x.err))) };
    }).sort((a, b) => a.medianError - b.medianError),
    skipped
  };
  /* the estimator's own version, so a jump can be tied to a model change */
  try { report.calculationVersion = JSON.parse(fs.readFileSync(path.join(root, "data/zonal-config.json"), "utf8")).calculationVersion || null; } catch (e) { /* optional */ }

  /* problems: out of band, or a big move since last month */
  const problems = [];
  const historyFile = path.join(dir, "history.json");
  const history = fs.existsSync(historyFile) ? JSON.parse(fs.readFileSync(historyFile, "utf8")) : { months: [] };
  const prior = history.months.filter(m => m.month !== snap.month && m.accuracy).slice(-1)[0];
  Object.keys(report.overall).forEach(k => {
    const o = report.overall[k], band = BANDS[k];
    if (!band || o.projects < MIN_CLUSTERS) return;
    const pct = v => (v >= 0 ? "+" : "") + Math.round(v * 100) + "%";
    if (o.projectWeightedMedian < band[0] || o.projectWeightedMedian > band[1]) {
      problems.push("accuracy: " + k + " guide vs bank prices " + pct(o.projectWeightedMedian) + " (project-weighted, " + o.projects + " projects) is outside " + pct(band[0]) + " to " + pct(band[1]) + " - review the factors for this kind");
    }
    const was = prior && prior.accuracy[k];
    if (was != null && Math.abs(o.projectWeightedMedian - was) > SHIFT_ALERT) {
      problems.push("accuracy: " + k + " moved from " + pct(was) + " last month to " + pct(o.projectWeightedMedian) + " - check whether the data or the model changed (calculation " + (report.calculationVersion || "?") + ")");
    }
  });

  fs.writeFileSync(path.join(dir, "accuracy-latest.json"), JSON.stringify(report, null, 1) + "\n");
  const entry = history.months.find(m => m.month === snap.month);
  if (entry) {
    entry.accuracy = Object.fromEntries(Object.keys(report.overall).map(k => [k, report.overall[k].projectWeightedMedian]));
    entry.accuracyCalculationVersion = report.calculationVersion;
    fs.writeFileSync(historyFile, JSON.stringify(history, null, 1) + "\n");
  }
  return { report, problems };
}

if (require.main === module) {
  accuracy({ today: arg("today") }).then(({ report, problems }) => {
    const pct = v => v == null ? "-" : (v >= 0 ? "+" : "") + (v * 100).toFixed(1) + "%";
    Object.keys(report.overall).forEach(k => {
      const o = report.overall[k];
      console.log(k.padEnd(11) + " n=" + o.n + " projects=" + o.projects + "  project-weighted " + pct(o.projectWeightedMedian) + "  plain median " + pct(o.median) + "  median |error| " + pct(o.medianAbs) + "  within 20% of likely sale " + pct(o.likelySale.within20) + "  in range " + pct(o.inBand));
      ["nearby", "elsewhere"].forEach(w => { const q = o[w]; if (q && q.n) console.log("  " + w.padEnd(9) + " n=" + q.n + " projects=" + q.projects + "  project-weighted " + pct(q.projectWeightedMedian) + "  median |error| " + pct(q.medianAbs) + "  likely-sale |error| " + pct(q.likelySale.medianAbs) + "  within 20% " + pct(q.likelySale.within20) + "  in range " + pct(q.inBand)); });
    });
    problems.forEach(p => console.log("PROBLEM " + p));
    const reportFile = arg("report");
    if (reportFile) {
      let run = { ok: true, problems: [] };
      try { run = JSON.parse(fs.readFileSync(reportFile, "utf8")); } catch (e) { /* build report missing: start one */ }
      run.problems = (run.problems || []).concat(problems);
      run.accuracy = report.overall;
      fs.writeFileSync(reportFile, JSON.stringify(run, null, 2));
    }
  }).catch(e => { console.error(e.stack || e); process.exit(1); });
}

module.exports = { accuracy, loadEstimator, BANDS, MIN_CLUSTERS, SHIFT_ALERT, BANK_GAP };
