/* The pictures and the money side of the paid Location Business Report: the maps and photo the report
 * may carry, the traffic rows, the risk and reward calculator (js/location_money.js), and the working
 * calculator in the spreadsheet. Figures from a real place: tests/fixtures/location-full-bauan.json and
 * the sample report. No network. */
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
  const M = require("../js/location_money.js"), S = require("../js/location_scene.js"), IDEA = require("../js/location_idea.js"), X = require("../js/xlsx_lite.js");
  const g = await import(pathToFileURL(PATH.join(ROOT, "supabase/functions/report-order/logic.ts")).href);
  const { draft, whatIf } = require("../tools/location/draft_report.js");
  const sample = JSON.parse(L("data/location-snapshot/sample-report.json")), data = JSON.parse(L("tests/fixtures/location-full-bauan.json"));

  /* ---- the startup costs are published figures, each with its source ---- */
  const every = Object.keys(M.START).flatMap((k) => M.start(k).map((o) => [k, o]));
  c("every startup cost names its source and year, and runs low to high", every.length >= 40 && every.every(([, o]) => o.source && /^(read in )?20\d\d$/.test(o.year) && o.low > 0 && (o.high == null || o.high >= o.low)), every.filter(([, o]) => !(o.source && o.low > 0)).map((x) => x[0]).join(", "));
  c("a business with no published cost has none, and is not given a guess", M.start("gym").length === 0 && M.defaults({ name: "gym" }, "Calabarzon", {}).setup === 0);
  c("every business with a cost or an example price is one the calculator knows", Object.keys(M.START).concat(Object.keys(M.RUN)).every((k) => data.businesses.some((b) => b.name === k)), Object.keys(M.START).concat(Object.keys(M.RUN)).filter((k) => !data.businesses.some((b) => b.name === k)).join(", "));

  /* ---- the calculator, checked by hand ---- */
  const i = { setup: 200000, unit: "jug", monthly: false, sale: 25, goods: 20, staff: 1, wage: 600, other: 8000, rent: 5000, days: 26, aim: 24, qty: 100 };
  const bills = 5000 + 600 * 26 * 1.21 + 8000;                       // 31,876
  const m = M.money(i), t = M.targets(i), k = M.calc(i, { here: 1, radius_km: 2, spending_month: 6500000 });
  c("money at risk is setup, permits, three months of rent and three months of bills", m.total === M.near(200000 + 10000 + 15000 + 3 * bills), m.total);
  c("sales that cover the bills: bills over what each sale leaves", Math.abs(t.even - bills / (25 * 0.8 * 26)) < 1e-9, t.even);
  c("a planned month leaves sales less goods less bills", Math.abs(k.cases[1].left - (100 * 20 * 26 - bills)) < 1e-6 && Math.abs(k.cases[1].months - k.total / k.cases[1].left) < 1e-9, k.cases[1].left);
  c("three ways it can go: 30% fewer sales, as planned, 30% more", k.cases.map((x) => Math.round(x.qty)).join() === "70,100,130" && k.cases[0].left < k.cases[1].left && k.cases[1].left < k.cases[2].left);
  c("one more competitor beside one splits the buyers in three instead of two", Math.abs(k.whatif[0].qty - 100 * 2 / 3) < 1e-9 && k.keep === 67, k.whatif[0].qty);
  c("the share of nearby spending the plan needs", Math.abs(k.share - 100 * 100 * 25 * 26 / 6500000) < 1e-9, k.share);
  c("a price below the cost of goods never covers the bills", M.targets(Object.assign({}, i, { goods: 100 })).even === Infinity && M.calc(Object.assign({}, i, { goods: 100 })).cases[2].months === Infinity);
  c("with no setup cost known, the sums say they are not complete", M.calc(Object.assign({}, i, { setup: 0 })).partial === true && k.partial === false);
  c("the customer's own answers fill it in: rent, and the option that fits the budget", (() => { const d = M.defaults({ name: "water refilling", start: M.start("water refilling") }, "Calabarzon", { tenure: "Rented", rent: "\u20b115,000 a month", budget: "Over \u20b11 million" }); return d.rent === 15000 && d.option === 1 && d.wage === 600; })());
  c("budgets are read from the form's own words", JSON.stringify([M.budget("Under \u20b1100,000"), M.budget("\u20b1300,000 to \u20b11 million"), M.budget("Over \u20b11 million"), M.budget("Not sure yet")]) === '[{"low":0,"high":100000},{"low":300000,"high":1000000},{"low":1000000,"high":null},null]');

  /* ---- risks ---- */
  const calm = { verdict: { confidence: "high" }, location: { slope_pct: 2 }, traffic: { roads: [{ class: "secondary", beside: true }] } }, few = { name: "water refilling", kind: "neighbourhood", radius_km: 2, here: 0, usual: 1, usual_low: 0, usual_high: 2, spending_month: 3e7 };
  const low = M.risks(calm, few, i, { budget: "Over \u20b11 million" }), bad = M.risks({ verdict: { confidence: "low" }, location: { low_spot: true } }, Object.assign({}, few, { here: 9, spending_month: 1e5 }), i, { budget: "Under \u20b1100,000" });
  c("each risk has a level and a reason, and staying open is never called a low risk", low.rows.every((x) => /^(low|medium|high)$/.test(x.level) && x.why) && low.rows.filter((x) => x.name === "Staying open")[0].level !== "low");
  c("low ground, many rivals and a thin budget make a high risk", bad.level === "high" && bad.rows.filter((x) => x.level === "high").length >= 5, JSON.stringify(bad.rows.map((x) => x.level)));
  c("one high risk is enough to keep the whole from being called low", M.risks(Object.assign({}, calm, { location: { low_spot: true } }), few, i, { budget: "Over \u20b11 million" }).level !== "low");
  c("the five-year figure says which country it is from", low.rows.some((x) => /United States/.test(x.why) && /No Philippine figure is published/.test(x.why)));

  /* ---- maps, photo and traffic ---- */
  const maps = S.mapsOf(sample), lone = require("../tools/location/quick_report.js").quick(JSON.parse(L("tests/fixtures/location-full-noroad.json")), { order_no: "LR-TEST0001", goal: { mode: "best" }, lot: { area: "50 to 200 sqm" }, place: {} }, "2026-12-27").report, stall = lone.businesses.find((b) => b.here === 0 && b.rivals.length === 1 && b.radius_km < 1), f = S.frame(stall, S.mapsOf(lone)), on = S.rivalsOn(stall, f.half);
  c("the sample report carries a photo, four maps, a people grid and traffic", !!S.photoOf(sample) && maps.near.half_m === 1150 && maps.wide.half_m === 3300 && maps.close.half_m === 190 && maps.access.half_m >= 450 && S.peopleCells(sample.scene.people).length > 100 && sample.traffic.roads.length >= 1);
  c("a business with none in its circle is drawn far enough out to show the nearest one", on.named.length === 1 && f.half >= 1000 * stall.rivals[0].km && f.half > 2000 * stall.radius_km && Math.abs(Math.hypot(on.named[0].x, on.named[0].y) / 1000 - stall.rivals[0].km) < 0.1, JSON.stringify([stall.name, f.half, on.named]));
  c("only drawing letters pass into a map, never markup", S.safe("M0 0l5-3z") === "M0 0l5-3z" && S.safe('M0 0"/><script>') === "");
  c("only a JPEG made for the report passes as a photo", S.photoOf({ scene: { photo: { data: "https://example.com/a.jpg" } } }) === null && S.photoOf({ scene: { photo: { data: 'data:image/jpeg;base64,AA"onload=' } } }) === null);
  const rows = S.trafficRows(sample);
  c("traffic rows say whether a figure is an estimate or a count", rows.rows.filter((x) => x.road).every((x) => x.source) && rows.rows.some((x) => /Motorcycles and tricycles are not in it/.test(x.source)) && rows.rows.some((x) => !x.road && x.low === x.high));
  c("a dense city road with no published count says so, with no number", S.trafficRows({ traffic: { roads: [{ name: "Makati Avenue", class: "secondary", label: "Provincial or city main road", m: 6, basis: "none", beside: true }] } }).rows[0].text === "Not published");
  c("the customer's own count becomes an hour and a day", JSON.stringify(S.countSays({ car: 30, moto: 70, walk: 10, seconds: 900 })) === '{"car":120,"moto":280,"walk":40,"low":3300,"high":5700}' && S.countSays({ car: 5, seconds: 20 }) === null, JSON.stringify(S.countSays({ car: 30, moto: 70, walk: 10, seconds: 900 })));
  c("every business of the report is compared by cost, sales to cover bills and risk", S.sideBySide(sample, "LR-SAMPLE00", {}).length === sample.businesses.length && S.sideBySide(sample, "LR-SAMPLE00", {}).every((x) => x.cost && x.even && x.level));

  /* ---- what the function accepts ---- */
  const bad1 = clone(sample), bad2 = clone(sample), bad3 = clone(sample), bad4 = clone(sample);
  bad1.scene.maps.near.main = 'M0 0"/><script>alert(1)</script>'; bad2.scene.photo.data = "https://example.com/x.jpg"; bad3.traffic.roads[0].basis = "guess"; delete bad4.businesses[0].start[0].source;
  c("the function refuses markup in a map, a photo from elsewhere, a traffic figure with no basis and a cost with no source", [bad1, bad2, bad3, bad4].every((r) => g.validateReport(r, "LR-SAMPLE00").length > 0), [bad1, bad2, bad3, bad4].map((r) => g.validateReport(r, "LR-SAMPLE00").length).join());
  const d = draft(data, "LR-ABCDEFGH", "2026-12-27"), size = Buffer.byteLength(JSON.stringify(sample));
  c("a draft carries the pictures and the traffic, and its sources name them", !!d.scene && !!d.traffic && d.about.sources.some((s) => /Sentinel-2/.test(s.name)) && d.about.sources.some((s) => /JICA/.test(s.name)));
  c("a report with its pictures stays under the size the function takes", size > 60000 && size < g.REPORT_MAX_BYTES, size);
  const wi = whatIf(data, data.businesses.filter((b) => b.name === "water refilling")[0]);
  c("what could change is written from the calculator's figures", wi.length === 3 && wi.map((x) => x.tone).join() === "down,up,watch" && /There is 1 within 500 m\. .* about 67 of every 100/.test(wi[0].text), JSON.stringify(wi.map((x) => x.text)));
  c("no sentence on the money side promises an income", ![L("js/location_scene.js"), L("js/location_money.js")].some((s) => /you will earn|guaranteed|sure profit/i.test(s)) && /not a forecast or a promise of income/.test(L("js/location_scene.js")) && /not a forecast or a promise of income/.test(L("js/location_report_pdf.js")));

  /* ---- the spreadsheet's calculator ---- */
  const w = { ESREALTY_UTIL: { loadScriptOnce: () => Promise.resolve(X) }, ESREALTY_LR_SCENE: S, ESREALTY_LR_MONEY: M, ESREALTY_LR_IDEA: IDEA, ESREALTY_LR_DEMAND: require("../js/location_demand.js") };
  new Function("window", L("js/location_report_pdf.js"))(w);
  const file = await w.ESREALTY_LR_PDF.xlsx(sample, { lot: {} }), xml = Buffer.from(file.bytes).toString("utf8");
  c("the spreadsheet holds a working calculator: formulas with today's values", /<sheet name="Calculator"/.test(xml) && (xml.match(/<f>/g) || []).length >= 25 && /<f>B6\+B7\*B8\*26\*1\.21\+B9<\/f><v>\d/.test(xml), (xml.match(/<f>/g) || []).length);
  c("and sheets for cost and risk, startup costs, risks, demand, searches and traffic", ["Cost and risk", "Startup costs", "Risks", "Demand", "Searches", "Traffic", "Rivals"].every((n) => xml.indexOf('<sheet name="' + n + '"') !== -1));
  const text = Buffer.from(X.build([{ name: "A", headers: ["=1+1"], rows: [["=HYPERLINK(\"x\")", { sum: "1+1", now: 2 }]] }])).toString("utf8");
  c("text that looks like a formula stays text", !/<f>/.test(text) && /=HYPERLINK/.test(text));

  const ok = checks.every((x) => x.ok) && checks.length >= 30;
  console.log("\n[location_scene_node] " + checks.length + " checks");
  checks.forEach((x) => console.log("  [" + (x.ok ? "PASS" : "FAIL") + "] " + x.name + (x.ok ? "" : "  " + x.detail)));
  console.log(ok ? "ALL PASS" : "FAILURES PRESENT");
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
