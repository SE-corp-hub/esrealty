// TRIAL BRANCH ONLY. Three places after each other; one line of figures each.
"use strict";
const { calc } = require("./quick_job.js"), { quick } = require("./quick_report.js"), path = require("path"), url = require("url");
const pins = require("./pins.json"), g = Number(process.argv[2]);
const lot = (road) => ({ area: "200 to 500 sqm", sqm: "350", road });
const base = { order_no: "LR-ABCDEFGH", place: {} };
(async () => {
  const L = await import(url.pathToFileURL(path.join(__dirname, "../../supabase/functions/report-order/logic.ts")).href);
  for (let i = g; i < pins.length; i += 24) {
    const [kind, name, lat, lon] = pins[i], t = Date.now(), o = { i, kind, name, lat, lon };
    try {
      const d = await calc(lat, lon), copy = () => JSON.parse(JSON.stringify(d));
      Object.assign(o, { place: d.place, check: d.town_check, town: d.town, p1: (d.people || {})["1"], roof: (d.roof_check || {}).people_from_roofs, peers: d.peers, cov: d.coverage, neigh: d.neighbours, standing: d.standing, refund: d.refund, access: d.access && { level: d.access.level, m: d.access.road && d.access.road.m }, slope: d.near && d.near.slope_pct, shops: (d.businesses || []).reduce((s, b) => s + b.here, 0) });
      for (const [k, goal] of [["best", { mode: "best" }], ["bakery", { mode: "idea", ideas: ["bakery"] }], ["coop", { mode: "idea", ideas: ["water refilling station"] }]]) {
        let q; try { q = quick(copy(), { ...base, goal, lot: lot("Barangay road") }, "2026-12-27"); } catch (e) { o[k] = { crash: String(e.message).slice(0, 120) }; continue; }
        if (q.skip) { o[k] = { skip: q.skip }; continue; }
        const r = q.report, v = r.verdict;
        o[k] = { s: v.sentence, score: v.score, conf: v.confidence, why: String(v.confidence_why || "").slice(0, 260), top: r.businesses.slice(0, 6).map((b) => [b.name, b.here, b.usual_low, b.usual_high]), search: !!r.search, traffic: r.traffic ? (r.traffic.roads || []).length : 0, drivers: r.drivers ? (r.drivers.places || []).length : 0, econ: !!r.economy, notes: ((r.quick || {}).notes || []).map((x) => String(x).slice(0, 140)), bad: L.validateReport(r, base.order_no).length + L.numberGuard(r).length };
      }
    } catch (e) { o.error = String(e && e.message).slice(0, 160); }
    o.secs = Math.round((Date.now() - t) / 1000);
    console.log("@@" + JSON.stringify(o));
  }
})();
