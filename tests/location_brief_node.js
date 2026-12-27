/* The simple side of the paid Location Business Report: the ten questions and their marks, the market
 * drivers, the economy facts, the papers (js/location_brief.js), and the tables they read
 * (tools/location/towns.csv, economy.json, volcanoes.csv). No network. */
"use strict";
const fs = require("fs");
const PATH = require("path");
const { pathToFileURL } = require("url");
const ROOT = PATH.join(__dirname, "..");
const L = (p) => fs.readFileSync(PATH.join(ROOT, p), "utf8");
const checks = [];
const c = (name, ok, detail) => checks.push({ name, ok: !!ok, detail: detail == null ? "" : String(detail).slice(0, 300) });
const clone = (x) => JSON.parse(JSON.stringify(x));

(async () => {
  const B = require("../js/location_brief.js"), M = require("../js/location_money.js"), E = require("../tools/location/economy.js");
  const { quick } = require("../tools/location/quick_report.js");
  const g = await import(pathToFileURL(PATH.join(ROOT, "supabase/functions/report-order/logic.ts")).href);
  const sample = JSON.parse(L("data/location-snapshot/sample-report.json")), data = JSON.parse(L("tests/fixtures/location-full-bauan.json"));
  const inputs = (r, b, lot) => { const i = M.defaults(b, r.place.region, lot); const t = M.targets(i).aim; i.qty = isFinite(t) ? Math.max(1, Math.ceil(t)) : 1; return i; };
  const ask = (r, name, lot, goal) => { const b = r.businesses.find((x) => x.name === name) || r.businesses[0]; return B.questions(r, b, inputs(r, b, lot || {}), lot || {}, goal || {}); };
  const level = (list, id) => list.find((x) => x.id === id).level, says = (list, id) => list.find((x) => x.id === id).a;

  /* ---- the tables ---- */
  const towns = L("tools/location/towns.csv").trim().split("\n").slice(1).map((l) => l.split(","));
  const count = (k) => towns.reduce((s, t) => s + Number(t[k]), 0), bauan = towns.find((t) => t[1] === "Bauan");
  c("every city and town of the country has its 2020 and 2024 count", towns.length === 1642 && towns.every((t) => t.length === 7 && Number(t[4]) > 0 && Number(t[5]) > 0));
  c("the towns add up to the national census within 0.01%", Math.abs(count(5) / 112729484 - 1) < 1e-4 && Math.abs(count(4) / 109033245 - 1) < 1e-4, count(4) + " " + count(5));
  c("a town whose published count is known matches it", bauan[4] === "90819" && bauan[5] === "94016");
  const regions = [...new Set(towns.map((t) => t[3]))];
  c("each of the 18 regions has its growth", regions.length === 18 && regions.every((x) => typeof E.FACTS.regions.growth[x] === "number"), regions.filter((x) => E.FACTS.regions.growth[x] == null));
  c("the nearest active volcano is found, and none is named when all are far", (() => { const t = E.volcanoFor({ lat: 13.826, lon: 121.003 }); return t.name === "Taal" && t.km > 19 && t.km < 22 && E.volcanoFor({ lat: 11.9674, lon: 121.9248 }) === null; })());

  /* ---- the economy facts ---- */
  const now = E.economyFor(data, "2026-12-27"), late = E.economyFor(data, "2027-07-01");
  c("the report holds the town, the region, prices, loans, the country and jobs, each with a source", ["town", "region", "prices", "loans", "country", "jobs"].every((k) => now.economy[k]) && now.sources.length >= 5 && now.economy.region.name === "Calabarzon");
  c("old economy figures are left out, the census stays", late.economy.town && !late.economy.prices && !late.economy.region && !late.economy.loans);
  c("a town with no safe growth says its border or count changed", /border or count changed/.test(B.economy({ economy: { town: { name: "Makati", people_2024: 309770 } } })[0].means));

  /* ---- the ten questions ---- */
  const all = ask(sample, "water refilling", { budget: "\u20b1100,000 to \u20b1300,000", tenure: "Mine" }, { experience: "No, this is my first" });
  c("there are eleven, each a question with a mark, a short answer and a section", all.length === 11 && all[0].id === "access" && all.every((x) => /\?$/.test(x.q) && B.MARK[x.level] === x.mark && x.a.length > 12 && x.a.length <= 130 && /\.$/.test(x.a) && x.to), all.filter((x) => x.a.length > 130).map((x) => x.a));
  c("each question has its reason and its source", all.every((x) => B.WHY[x.id] && B.WHY[x.id].length === 2));
  c("no answer holds an empty figure", !all.concat(ask(sample, "pharmacy"), ask(sample, "grocery/supermarket")).some((x) => /NaN|undefined|null|Infinity/.test(x.a)));
  c("the plain words stay clear of licensed work and of promises", !/appraisal|feasibility study|highest and best use|guarantee/i.test(JSON.stringify([all, B.WHY, B.papers(sample, sample.businesses[0], {}), B.others(sample, {}), B.economy(sample)])));
  c("whether it is allowed is never marked good, because nobody saw the papers", ["water refilling", "pharmacy"].every((n) => level(ask(sample, n, { land_class: "Commercial" }), "allowed") === "check") && level(ask(sample, "pharmacy", { land_class: "Farm land" }), "allowed") === "careful");
  c("money follows the budget: inside it is good, far above it is a problem, none given is for the customer", level(ask(sample, "water refilling", { budget: "Over \u20b11 million" }), "start") === "good" && level(ask(sample, "pharmacy", { budget: "Under \u20b1100,000" }), "start") === "problem" && level(ask(sample, "water refilling"), "start") === "check");
  c("experience moves the last question only", level(all, "ready") === "careful" && level(ask(sample, "water refilling", {}, { experience: "Yes" }), "ready") === "good" && level(ask(sample, "water refilling"), "ready") === "check");
  const near = clone(sample); near.location.volcano = { name: "Mayon", km: 5 };
  c("a volcano within 6 km is a problem and is named", level(ask(near, "water refilling"), "land") === "problem" && /Mayon volcano is 5 km away/.test(says(ask(near, "water refilling"), "land")));
  const full = clone(sample); Object.assign(full.businesses.find((b) => b.name === "water refilling"), { here: 9, usual: 2, usual_low: 1, usual_high: 3 });
  c("a crowded business has no room", level(ask(full, "water refilling"), "room") === "problem" && /9 are within 500 m/.test(says(ask(full, "water refilling"), "room")));
  const bare = clone(sample); ["drivers", "economy", "traffic", "search", "access"].forEach((k) => delete bare[k]); bare.businesses.forEach((b) => delete b.group);
  c("an older report without the new parts still answers all of them", (() => { const q = ask(bare, "water refilling"); return q.length === 11 && level(q, "access") === "check" && !q.some((x) => /undefined|NaN/.test(x.a)) && level(q, "economy") === "check" && B.drivers(bare).length === 0 && B.economy(bare).length === 0; })());
  c("the count adds up to eleven and the heading never says good over a problem", (() => { const n = B.count(all); const bad = B.lead(ask(full, "water refilling")); return n.good + n.careful + n.problem + n.check === 11 && /problem/i.test(bad) && !/good/i.test(bad); })(), B.lead(ask(full, "water refilling")));
  c("the short line names the best point and the first thing to watch", /^Best point: .+\. Watch first: .+\.$/.test(B.short(all)), B.short(all));

  /* ---- market drivers ---- */
  const water = sample.businesses.find((b) => b.name === "water refilling"), D = B.drivers(sample, water);
  c("at most ten places are shown, numbered from the nearest", D.length > 4 && D.length <= 10 && D.every((x, i) => x.n === i + 1 && (!i || D[i - 1].km <= x.km)));
  c("the heading names a big employer or store within 5 km, not an office", /Waltermart San Pascual and Cocochem Agro Industrial Park are within 2 km/.test(B.driverHead(sample)) && /^No mall, factory or terminal within/.test(B.driverHead({ drivers: { places: [{ kind: "government", name: "Town hall", km: 1 }] } })));
  c("a mall sells the same goods as a grocery, and helps a pharmacy only when people can walk from it", B.effect("mall", 0.8, { group: "groceries" }) === "rival" && B.effect("mall", 0.8, { group: "health" }) === "helps" && B.effect("mall", 1.4, { group: "health" }) === "far" && B.effect("factory", 3, { group: "eating out" }) === "far");
  c("numbers on the round map never cover each other", (() => { const P = B.layout(D, 0.17); return P.every((p, i) => Math.hypot(p.x, p.y) <= 1.001 && P.every((q, j) => i === j || Math.hypot(p.x - q.x, p.y - q.y) > 0.13)); })());

  /* ---- papers ---- */
  const names = (b, lot) => B.papers(sample, { name: b }, lot).map((x) => x.what).join("; ");
  c("title and zoning come first, before anything costs money", /^Certified copy of the title; Zoning certificate/.test(names("laundry", {})));
  c("farm land, a rented lot and the kind of business add their own papers", /Land conversion order/.test(names("laundry", { land_class: "Farm land" })) && /Written lease/.test(names("laundry", { tenure: "Rented" })) && /FDA licence/.test(names("pharmacy", {})) && /Drinking water permit/.test(names("water refilling", {})) && !/FDA|Drinking/.test(names("laundry", {})));

  /* ---- the quick report and the check before publishing ---- */
  const q = quick(data, { order_no: "LR-TEST0001", goal: { mode: "idea", ideas: ["Water refilling station"] }, lot: { area: "200 to 500 sqm", road: "Barangay road" }, place: { town: "Bauan", province: "Batangas" } }, "2026-12-27").report;
  c("the quick report carries the drivers, the economy, the volcano and the group of each business", q.drivers.places.length > 5 && q.economy.region && q.location.volcano.name === "Taal" && q.businesses.filter((b) => b.group).length >= 5);
  const problems = (change) => { const r = clone(q); delete r.about.quick; delete r.about.quick_notes; change(r); return g.validateReport(r, "LR-TEST0001").map((x) => x.where); };
  c("a report with the new parts passes the check", problems(() => {}).length === 0, problems(() => {}));
  c("the check stops a driver of an unknown kind, one too far, and a growth that cannot be", problems((r) => { r.drivers.places[0].kind = "casino"; }).some((w) => /^drivers/.test(w)) && problems((r) => { r.drivers.places[0].km = 40; }).some((w) => /^drivers/.test(w)) && problems((r) => { r.economy.town.growth = 44; }).includes("economy.town"));

  /* ---- wiring ---- */
  const page = L("js/location_report.js"), pdf = L("js/location_report_pdf.js"), loc = L("tools/location/loc.py");
  c("the page, the PDF and the spreadsheet read the same answers", /S\.brief\(r, no, lot/.test(page) && /BR\.questions\(r, bb, bi, lot/.test(pdf) && /name: "Questions"/.test(pdf));
  c("each town is scaled to its own census count, inside limits", /def to_census/.test(loc) && /ok=\.4<=q<=2\.5/.test(loc));

  for (const x of checks) console.log((x.ok ? "ok   " : "FAIL ") + x.name + (x.ok ? "" : "  [" + x.detail + "]"));
  const bad = checks.filter((x) => !x.ok).length;
  console.log(checks.length - bad + "/" + checks.length + " passed");
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
