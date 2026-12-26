/* The quick Location Business Report: the report written by rule a few minutes after payment
 * (tools/location/quick_report.js) and the job that makes and saves it (tools/location/quick_job.js).
 * Runs on the calculator's real record for a test pin in Bauan, Batangas
 * (tests/fixtures/location-full-bauan.json, from `loc.py full 13.826 121.003`). No network. */
const fs = require("fs");
const PATH = require("path");
const { pathToFileURL } = require("url");
const ROOT = PATH.join(__dirname, "..");
const L = (p) => fs.readFileSync(PATH.join(ROOT, p), "utf8");
const checks = [];
const c = (name, ok, detail) => checks.push({ name, ok: !!ok, detail: detail == null ? "" : String(detail).slice(0, 400) });

(async () => {
  const { quick, matchIdea, NOUN } = require("../tools/location/quick_report.js");
  const job = require("../tools/location/quick_job.js");
  const logic = await import(pathToFileURL(PATH.join(ROOT, "supabase/functions/report-order/logic.ts")).href);
  const data = () => JSON.parse(L("tests/fixtures/location-full-bauan.json"));
  const NO = "LR-TESTQ234";
  const small = { area: "200 to 500 sqm", sqm: "350", frontage: "12", road: "Barangay road", position: "Middle of the block", ground: "Low, floods at times", land_class: "Farm land" };
  const idea = { order_no: NO, goal: { mode: "idea", ideas: ["Water refilling station", "piggery"] }, lot: small, place: { barangay: "San Teodoro", town: "Bauan", province: "Batangas" } };
  const best = { order_no: NO, goal: { mode: "best", ideas: [] }, lot: small, place: { town: "Bauan" } };
  const problems = (r) => [...logic.validateReport(r, NO), ...logic.numberGuard(r)];

  /* 1. The report itself */
  const a = quick(data(), idea, "2026-12-26"), r = a.report;
  c("a quick report is made from the calculator's record", !!r && !a.skip, a.skip);
  c("it passes every check a published report must pass", problems(r).length === 0, JSON.stringify(problems(r)));
  c("it is marked as not yet checked", r.about.quick === true && r.about.order_no === NO);
  c("no sentence is left for a person to write", JSON.stringify(r).indexOf("WRITE") === -1);
  const parts = r.verdict.score_parts;
  c("the score is four parts of 25 that add up", parts.length === 4 && parts.every((p) => p.max === 25 && p.points >= 0 && p.points <= 25 && Number.isInteger(p.points)) && parts.reduce((s, p) => s + p.points, 0) === r.verdict.score);
  c("an unchecked report never claims high confidence, and holds points back", r.verdict.confidence !== "high" && parts[3].points <= 20);
  c("the same record gives the same report", JSON.stringify(quick(data(), idea, "2026-12-26")) === JSON.stringify(a));
  c("it uses the customer's barangay when the map has none", r.place.barangay === "San Teodoro" && r.place.town === "Bauan");
  c("the people within 1 km and 3 km are in the table", r.people.rings.some((x) => x.km === 1) && r.people.rings.some((x) => x.km === 3) && r.people.roof_check.note.length > 20);
  c("the location has its ground cover, slope, roads and neighbours", r.location.land_cover.length >= 3 && r.location.slope_pct === 6 && r.location.height_m === 121 && r.location.roads[0].m === 311 && r.location.neighbours.some((n) => n.name === "Lumina Homes Bauan" && n.side === "south-west"));
  c("an unlabelled place on the map is not named as a neighbour", !r.location.neighbours.some((n) => /real estate service|sport/.test(n.kind)));
  c("the limits still say what the report is not", r.checks.limits.some((s) => /not an appraisal, a feasibility study or legal advice/.test(s)) && r.checks.land_facts.some((s) => /were not checked/.test(s)));

  /* 2. The customer's idea and lot */
  const calls = r.verdict.ideas || [];
  c("the customer's idea is checked against the same figures", calls.length === 1 && calls[0].name === "Water refilling station" && calls[0].call === "test" && /None is on the map within 2 km/.test(calls[0].why));
  c("the verdict answers the customer's question", /^A water refilling station is worth a small test/.test(r.verdict.sentence) && /No water refilling station is on the map within 2 km/.test(r.verdict.reasons[0].text));
  c("an idea the figures cannot judge is left to a person, and the customer is told", (r.about.quick_notes || []).some((s) => /piggery/.test(s) && /checked report/.test(s)));
  const kinds = r.businesses.map((b) => b.kind);
  c("a small lot off the main road is not offered roadside or destination businesses", kinds.indexOf("roadside") === -1 && kinds.indexOf("destination") === -1 && kinds.indexOf("land-based") === -1 && (r.about.quick_notes || []).some((s) => /through road/.test(s)), kinds.join(","));
  c("what the customer said about the lot reaches the facts", r.checks.land_facts.some((s) => /floods at times/.test(s)) && r.checks.land_facts.some((s) => /farm land/.test(s)));
  const b = quick(data(), best, "2026-12-26").report;
  c("without an idea the verdict names the best-backed business", /is the best-backed business at this spot\.$/.test(b.verdict.sentence) && !b.verdict.ideas && problems(b).length === 0, b.verdict.sentence);
  c("businesses come best first, each with a reason from the figures", b.businesses.length >= 3 && b.businesses.length <= 8 && b.businesses.every((x) => /similar places have more/.test(x.note)));
  const main = quick(data(), { order_no: NO, goal: { mode: "best" }, lot: { area: "1,000 to 5,000 sqm", road: "Main road" }, place: {} }, "2026-12-26").report;
  c("a large lot on a main road is offered roadside businesses too", main.businesses.some((x) => x.kind === "roadside") && problems(main).length === 0);
  const acc = (road) => quick(data(), { order_no: NO, goal: { mode: "best" }, lot: { area: "I don't know", road }, place: {} }, "2026-12-26").report.verdict.score_parts[2].points;
  c("the road the customer names moves the easy-to-reach part", acc("Main road") >= 20 && acc("No road yet") <= 5 && acc("Barangay road") >= 14 && acc("Main road") > acc("Narrow street or alley"));
  c("a main road the map does not show is pointed out", main.location.notes.some((s) => /check that the pin sits on the lot/.test(s)));

  /* 3. When no quick report is made */
  const thin = data(); thin.refund = ["Map coverage is under half of what similar places show"];
  c("thin data is left to a person, with the reason", /too thin/.test(quick(thin, best, "2026-12-26").skip || "") && /under half/.test(quick(thin, best, "2026-12-26").skip));
  const flat = data(); flat.businesses.forEach((x) => { x.here = x.usual_high + 1; x.peers_with_more_pct = 5; });
  c("when no business stands out, none is invented", /No business stands out/.test(quick(flat, best, "2026-12-26").skip || ""));
  const lost = data(); lost.place.town = "";
  c("a pin with no town on the map is left to a person", /town/.test(quick(lost, { order_no: NO, goal: {}, lot: {}, place: {} }, "2026-12-26").skip || ""));

  /* 4. Words */
  const loc = L("tools/location/loc.py");
  const names = Array.from(loc.matchAll(/^"([^"]+)":\("/gm)).map((m) => m[1]);
  c("every business of the calculator has a name for a sentence", names.length >= 50 && names.every((n) => !!NOUN[n]), names.filter((n) => !NOUN[n]).join(","));
  const picks = /var IDEA_PICKS = (\[[^\]]+\])/.exec(L("js/location_report.js"));
  const pickList = picks ? JSON.parse(picks[1]) : [];
  c("every quick pick on the goal screen is matched to a business", pickList.length >= 6 && pickList.every((p) => names.indexOf(matchIdea(p)) !== -1), pickList.filter((p) => names.indexOf(matchIdea(p)) === -1).join(","));
  c("Tagalog and everyday words are matched too", matchIdea("Botika sa kanto") === "pharmacy" && matchIdea("karinderya") === "eatery/restaurant" && matchIdea("paupahan") === "dorm/apartment" && matchIdea("piggery") === "");
  c("the calculator gives the location facts as data", /def near_data\(lat,lon\):/.test(loc) && /a\[1\] in \("data","full"\)/.test(loc) && /"peers_with_more_pct"/.test(loc));

  /* 5. The job */
  const row = { id: "0a000000-0000-0000-0000-000000000001", order_no: NO, lat: 13.826, lon: 121.003, goal: idea.goal, lot: small, place: idea.place, tries: 1 };
  const fake = (rows, opts) => { const o = opts || {}; const sql = [], lines = []; return { sql, lines, deps: { run: async (q) => { sql.push(q); if (o.missing) throw new Error('function public.report_quick_claim(integer) does not exist'); if (/report_quick_waiting/.test(q)) return [{ n: rows.length }]; if (/report_quick_claim/.test(q)) return rows; return [{ ok: true }]; }, out: (s) => lines.push(s), calc: o.calc || (async () => data()), today: "2026-12-26", check: o.check } }; };
  let f = fake([row]);
  let t = await job.main(["--count"], f.deps);
  c("job: the first step only counts the waiting orders", t.waiting === 1 && f.sql.length === 1 && /report_quick_waiting\(\)/.test(f.sql[0]));
  f = fake([row]); t = await job.main(["--run"], f.deps);
  const save = f.sql.find((q) => /report_quick_save/.test(q)) || "";
  const b64 = (/decode\('([A-Za-z0-9+/=]+)', 'base64'\)/.exec(save) || [])[1] || "";
  const saved = b64 ? JSON.parse(Buffer.from(b64, "base64").toString("utf8")) : null;
  c("job: the report is saved for its order, packed so no text can break the statement", t.made === 1 && t.failed === 0 && save.indexOf("'" + row.id + "'::uuid") !== -1 && !!saved && saved.about.order_no === NO && saved.about.quick === true);
  const log = f.lines.join("\n");
  c("job: the public log shows counts only", /Quick reports made: 1/.test(log) && log.indexOf(NO) === -1 && log.indexOf("13.826") === -1 && !/Bauan|refill|piggery/i.test(log), log);
  f = fake([row], { calc: async () => thin }); t = await job.main(["--run"], f.deps);
  c("job: thin data is handed to a person with the reason", t.skipped === 1 && t.made === 0 && f.sql.some((q) => /report_quick_skip\('0a000000-0000-0000-0000-000000000001'::uuid, \$j\$The data is too thin/.test(q)));
  f = fake([row], { check: async () => [{ where: "verdict.sentence", problem: "x" }] }); t = await job.main(["--run"], f.deps);
  c("job: a report that fails the checks is never saved", t.skipped === 1 && !f.sql.some((q) => /report_quick_save/.test(q)) && f.sql.some((q) => /did not pass the checks/.test(q)));
  f = fake([row], { calc: async () => { throw new Error("The calculator stopped"); } }); t = await job.main(["--run"], f.deps);
  c("job: a first failure is left for the next run", t.failed === 1 && !f.sql.some((q) => /report_quick_skip|report_quick_save/.test(q)));
  f = fake([Object.assign({}, row, { tries: 2 })], { calc: async () => { throw new Error("The calculator stopped"); } }); t = await job.main(["--run"], f.deps);
  c("job: a second failure hands the order to a person", t.failed === 1 && f.sql.some((q) => /report_quick_skip/.test(q) && /failed twice/.test(q)));
  f = fake([Object.assign({}, row, { id: "x'; drop table report_orders; --" })]); t = await job.main(["--run"], f.deps);
  c("job: an order id that is not an id is never put into a statement", t.failed === 1 && f.sql.length === 1);
  f = fake([], { missing: true }); t = await job.main(["--run"], f.deps);
  const t0 = await job.main(["--count"], f.deps);
  c("job: before migration 0024 it says so and does not fail", t.made === 0 && t.failed === 0 && t0.waiting === 0 && /apply migration 0024/.test(f.lines.join(" ")));

  /* 6. The schedule */
  const wf = L(".github/workflows/location-quick-report.yml");
  c("the job runs every five minutes and can be started by hand or by a payment", /cron: "\*\/5 \* \* \* \*"/.test(wf) && /workflow_dispatch: \{\}/.test(wf));
  c("the calculator's tools are installed only when an order waits", /id: wait\s+run: node tools\/location\/quick_job\.js --count/.test(wf) && (wf.match(/if: steps\.wait\.outputs\.waiting != '0'/g) || []).length === 3 && /node tools\/location\/quick_job\.js --run/.test(wf));
  c("two runs never work on the same orders at once", /concurrency:\s+group: location-quick-report\s+cancel-in-progress: false/.test(wf));
  c("a failed run opens an issue for the owner", /Scheduled job failed: Location quick report/.test(wf));
  const mig = L("supabase/migrations/0024_report_orders.sql");
  c("only the service key may call the job's database functions", ["report_quick_waiting()", "report_quick_claim(integer)", "report_quick_save(uuid, jsonb)", "report_quick_skip(uuid, text)"].every((fn) => mig.indexOf("revoke all on function public." + fn + " from public, anon, authenticated;") !== -1));
  c("the job is handed no contact details", /returns table\(id uuid, order_no text, lat double precision, lon double precision, place jsonb, goal jsonb, lot jsonb, tries smallint\)/.test(mig));

  const ok = checks.every((x) => x.ok) && checks.length >= 40;
  console.log("\n[quick_report_node] " + checks.length + " checks");
  checks.forEach((x) => console.log("  [" + (x.ok ? "PASS" : "FAIL") + "] " + x.name + (x.ok ? "" : "  " + x.detail)));
  console.log(ok ? "ALL PASS" : "FAILURES PRESENT");
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
