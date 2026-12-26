/* The number guard and the report shape check of the paid Location Business Report
 * (supabase/functions/report-order/logic.ts). A report whose sentences hold a figure that the
 * calculator did not produce must be refused before it reaches a paying customer. */
const PATH = require("path");
const { pathToFileURL } = require("url");
const checks = [];
const c = (name, ok, detail) => checks.push({ name, ok: !!ok, detail: detail || "" });

function report() {
  return {
    v: 1,
    about: { order_no: "LR-ABCDEFGH", made_on: "2026-12-26", map_release: "2026-11-19.0", sources: [{ name: "Overture Maps" }] },
    place: { lat: 13.826, lon: 121.003, town: "Bauan" },
    verdict: {
      sentence: "A water refilling station is the best-backed business here.",
      reasons: [{ text: "About 29,000 people live within 3 km." }, { text: "53% of the ground within 1 km is trees." }, { text: "Households spend P2.5 million a month on groceries." }],
      confidence: "medium", confidence_why: "Coverage is 204 places against 274.",
      score: 60, score_parts: [{ name: "People", points: 15, max: 25 }, { name: "Gap", points: 15, max: 25 }, { name: "Access", points: 15, max: 25 }, { name: "Data", points: 15, max: 25 }],
    },
    businesses: [{ name: "water refilling", radius_km: 2, here: 0, usual: 0.7, spending_month: 2500000 }],
    people: { rings: [{ km: 1, low: 1300, mid: 1468, high: 9100 }, { km: 3, low: 27000, mid: 29276, high: 32000 }] },
    location: { notes: [] },
    checks: { avoid: [], land_facts: [], visit_checklist: ["Count the shops within 500 m at 7 AM and 5 PM."], limits: ["It is a data report, not an appraisal."], next_step: "Visit the site." },
    numbers: [1468, 29276, 204, 274, 0.53, 2500000],
  };
}

(async () => {
  const g = await import(pathToFileURL(PATH.join(__dirname, "..", "supabase/functions/report-order/logic.ts")).href);
  const base = report();
  c("a report built from the calculator's figures passes the guard", g.numberGuard(base).length === 0, JSON.stringify(g.numberGuard(base)));
  c("and passes the shape check", g.validateReport(base, "LR-ABCDEFGH").length === 0, JSON.stringify(g.validateReport(base, "LR-ABCDEFGH")));

  let r = report(); r.verdict.sentence = "About 41,000 people live within 3 km.";
  c("an invented population is refused", g.numberGuard(r).some((p) => p.where === "verdict.sentence" && /41,000/.test(p.problem)));
  r = report(); r.verdict.reasons[1].text = "67% of the ground is trees.";
  c("an invented percentage is refused", g.numberGuard(r).length === 1);
  r = report(); r.verdict.reasons[2].text = "Households spend P3.1 million a month.";
  c("an invented amount in millions is refused", g.numberGuard(r).length === 1);
  r = report(); r.businesses[0].note = "There are 37 rivals nearby.";
  c("an invented count in a business note is refused", g.numberGuard(r).some((p) => p.where === "businesses[0].note"));
  r = report(); r.checks.avoid = ["A resort: 636 stand within 10 km."];
  c("an invented figure in the what-to-avoid list is refused", g.numberGuard(r).length === 1);

  r = report(); r.verdict.sentence = "About 29,300 people live within 3 km, and 1,468 within 1 km.";
  c("a figure rounded to the hundred, and an exact one, pass", g.numberGuard(r).length === 0, JSON.stringify(g.numberGuard(r)));
  r = report(); r.verdict.sentence = "About 31,000 people live within 3 km.";
  c("rounding that changes the figure by more than 2.5% is refused", g.numberGuard(r).length === 1);
  r = report(); r.verdict.sentence = "The 2024 census and 3 of the 5 nearest shops were checked, and the low end is 27,000.";
  c("years, small counts and figures from the report's own tables pass", g.numberGuard(r).length === 0, JSON.stringify(g.numberGuard(r)));
  c("the site-visit checklist is an instruction and is not checked", g.numberGuard(base).length === 0 && /500/.test(base.checks.visit_checklist[0]));
  c("the order's own price may be stated", (() => { const x = report(); x.verdict.confidence_why = "You paid P999 for this report."; return g.numberGuard(x, [999]).length === 0 && g.numberGuard(x).length === 1; })());

  const shape = (mut) => { const x = report(); mut(x); return g.validateReport(x, "LR-ABCDEFGH"); };
  c("shape: two reasons instead of three is refused", shape((x) => x.verdict.reasons.pop()).some((p) => p.where === "verdict.reasons"));
  c("shape: a score that is not the sum of its parts is refused", shape((x) => { x.verdict.score = 80; }).some((p) => p.where === "verdict.score"));
  c("shape: missing limits is refused", shape((x) => { x.checks.limits = []; }).some((p) => p.where === "checks.limits"));
  c("shape: a ring with low above high is refused", shape((x) => { x.people.rings[0].low = 99999; }).some((p) => /rings/.test(p.where)));
  c("shape: no calculator list is refused", shape((x) => { delete x.numbers; }).some((p) => p.where === "numbers"));
  c("shape: a report for another order is refused", g.validateReport(report(), "LR-ZZZZZZZZ").some((p) => p.where === "about.order_no"));
  c("words for licensed work are refused in sentences", shape((x) => { x.verdict.sentence = "This feasibility study shows the highest and best use."; }).some((p) => /licensed/.test(p.problem)));
  c("but the limits may say what the report is not", shape((x) => { x.checks.avoid = ["This is not an appraisal."]; }).length === 0);
  c("figures are read with commas, decimals and units", JSON.stringify(g.figuresIn("29,276 people, 2.5 million, 0.7 and 15k").map((f) => f.value * f.scale)) === "[29276,2500000,0.7,15000]");

  const ok = checks.every((x) => x.ok) && checks.length >= 20;
  console.log("\n[report_guard_node] " + checks.length + " checks");
  checks.forEach((x) => console.log("  [" + (x.ok ? "PASS" : "FAIL") + "] " + x.name + (x.ok ? "" : "  " + x.detail)));
  console.log(ok ? "ALL PASS" : "FAILURES PRESENT");
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
