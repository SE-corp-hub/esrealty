/* The paid Location Business Report as one picture (js/location_info.js): the figure, the drawing and the
 * words of each panel, for a town lot, a farm and a pin with no road, and for reports with parts missing.
 * The page and the PDF both draw from this, so a number that is wrong here is wrong in both. No network. */
"use strict";
const fs = require("fs");
const PATH = require("path");
const ROOT = PATH.join(__dirname, "..");
const L = (p) => fs.readFileSync(PATH.join(ROOT, p), "utf8");
const checks = [];
const c = (name, ok, detail) => checks.push({ name, ok: !!ok, detail: detail == null ? "" : String(detail).slice(0, 300) });
const clone = (x) => JSON.parse(JSON.stringify(x));

const I = require("../js/location_info.js"), B = require("../js/location_brief.js"), M = require("../js/location_money.js"), WAY = require("../js/location_way.js");
const { quick } = require("../tools/location/quick_report.js");
const sample = JSON.parse(L("data/location-snapshot/sample-report.json"));
const build = (f, lot) => quick(JSON.parse(L("tests/fixtures/location-full-" + f + ".json")), { order_no: "LR-TEST0001", place: {}, lot: lot || {}, goal: { mode: "best" } }, "2026-12-27").report;
const reports = { sample, farm: build("farm"), noroad: build("noroad"), town: build("bauan") };
const inputs = (r, b) => { const i = M.defaults(b, r.place.region, {}), t = M.targets(i).aim; i.qty = isFinite(t) ? Math.max(1, Math.ceil(t)) : 1; return i; };
const view = (r, k) => { const b = r.businesses[k || 0], i = inputs(r, b), q = B.questions(r, b, i, {}, {}); return { b, q, i, out: I.panels(q, r, b, i) }; };
const pic = (v, id) => (v.out.panels.find((x) => x.id === id) || {}).pic;

/* ---- every question is shown once, whatever the report holds ---- */
const lost = [], empty = [], wide = [];
let seen = 0;
const cut = (name, f) => { const r = clone(sample); f(r); return [name, r]; };
const thin = [
  cut("no way in", (r) => { delete r.access; }), cut("no people", (r) => { delete r.people; }), cut("no search", (r) => { delete r.search; }),
  cut("no houses", (r) => { if (r.people) delete r.people.roof_check; }), cut("no shops", (r) => { r.businesses.forEach((b) => { b.here = 0; b.rivals = []; }); }),
  cut("no spending", (r) => { r.businesses.forEach((b) => { delete b.spending_month; }); }), cut("no next step", (r) => { delete r.checks.next_step; }),
];
Object.entries(reports).concat(thin).forEach(([name, r]) => r.businesses.forEach((_, k) => {
  let v; try { v = view(r, k); } catch (e) { lost.push(name + "/" + k + " " + e.message); return; }
  const ids = v.out.panels.concat(v.out.rows).map((x) => x.id); seen++;
  if (ids.length !== v.q.length || new Set(ids).size !== ids.length) lost.push(name + "/" + k + " " + ids.join());
  v.out.panels.forEach((x) => {
    const all = JSON.stringify(x);
    if (!x.big || !x.head || !x.so || /undefined|NaN|Infinity|null"/.test(all.replace(/"pic":null/, ""))) empty.push(name + "/" + k + "/" + x.id + " " + all.slice(0, 160));
    const p = x.pic; if (!p) return;
    if (p.type === "count" && (p.n > 30 || p.on > p.n || p.n < 1)) wide.push(name + " " + all);
    if (p.type === "rivals" && !p.bars && Math.max(p.here, p.hi) > 14) wide.push(name + " " + all);
    if (p.type === "hundred" && (p.on < 1 || p.on > 100)) wide.push(name + " " + all);
    if (p.type === "road" && p.rows.some((y) => !(y.part > 0 && y.part <= 1))) wide.push(name + " " + all);
    if (p.type === "stack" && Math.abs(p.parts.reduce((s, y) => s + y.part, 0) - 1) > 1e-9) wide.push(name + " " + all);
  });
}));
c("each question is either a panel or a line, never both and never lost, in every report", !lost.length && seen > 40, seen + " " + lost.slice(0, 3).join(" | "));
c("each panel has its figure and its words, with nothing missing in them", !empty.length, empty.slice(0, 2).join(" | "));
c("no drawing holds more than fits a phone, and parts add up to the whole", !wide.length, wide.slice(0, 2).join(" | "));

/* ---- the numbers in the picture are the numbers of the report ---- */
const s = view(sample), one = sample.people.rings.find((x) => x.km === 1).mid;
const count = s.out.panels.find((x) => x.id === "people");
c("the people within 1 km are the report's own, rounded", count && Math.abs(Number(count.big.replace(/,/g, "")) / one - 1) < 0.06, count && count.big + " for " + one);
c("one figure stands for a round number of people, and says so", pic(s, "people").one === "One figure is " + pic(s, "people").unit.toLocaleString("en-US") + " people." && Math.abs(pic(s, "people").n * pic(s, "people").unit / one - 1) < 0.05, JSON.stringify(pic(s, "people")));
c("the people close by and those farther add up", (() => { const k = pic(s, "people").key.map((t) => Number(/^[\d,]+/.exec(t)[0].replace(/,/g, ""))); return Math.abs((k[0] + k[1]) / one - 1) < 0.06; })(), pic(s, "people").key.join(" / "));
c("the shops drawn are the shops counted, against the usual number", pic(s, "room").here === (s.b.here || 0) && pic(s, "room").hi >= pic(s, "room").lo);
const cost = M.money(s.i);
c("the bar of the money to open is cut by the calculator's own lines", pic(s, "start").parts.length === cost.lines.length && pic(s, "start").parts.every((x, k) => x.pesos === cost.lines[k].pesos) && s.out.panels.find((x) => x.id === "start").big === I.peso(cost.total));
const road = pic(s, "access");
c("the farthest road fills its line and the others are drawn to the same scale", road.rows[road.rows.length - 1].part === 1 && road.rows.every((x) => x.part === 0.12 || Math.abs(x.part - x.m / road.rows[road.rows.length - 1].m) < 1e-9), JSON.stringify(road.rows));

/* ---- a pin with no road, and houses the population map does not know ---- */
const way = WAY.of(reports.noroad), no = view(reports.noroad).out.panels.find((x) => x.id === "access");
c("a pin with no road shows how far the nearest one is, not the main road", way && no && no.head === "to the nearest road" && no.pic.rows.some((x) => x.none) && no.level === "problem", JSON.stringify(no));
const roofs = clone(sample); roofs.people.roof_check = { roofs: 900, people_from_roofs: 3600, people_on_map: 500 };
const homes = view(roofs).out.panels.find((x) => x.id === "people");
c("where the houses say more than the population map, houses are counted", homes.big === "900" && homes.head === "houses within 1 km" && homes.pic.glyph === "home");
const alone = clone(sample); alone.people.rings.forEach((x) => { x.mid = x.km === 1 ? 7 : 0; }); delete alone.people.roof_check; if (alone.access) delete alone.access.walkers;
const few = view(alone).out.panels.find((x) => x.id === "people");
c("seven people are seven figures, none within the walk", few.big === "7" && few.pic.n === 7 && few.pic.on === 0 && few.pic.one === "" && /^None within/.test(few.pic.key[0]), JSON.stringify(few.pic));

/* ---- the small rules ---- */
c("a row of figures is never longer than asked", [1, 29, 30, 31, 999, 12345, 1e6].every((n) => [10, 30].every((m) => n / I.unitFor(n, m) <= m)) && I.unitFor(30, 30) === 1 && I.unitFor(31, 30) === 2);
c("large counts are rounded to what can be read", I.near(12345) === "12,000" && I.near(2345) === "2,300" && I.near(234) === "230" && I.near(23) === "23" && I.peso(1250000) === "\u20b11.3 million" && I.peso(48600) === "\u20b149,000" && I.peso(950) === "\u20b1950");
c("the grade follows the score, with its word", I.grade(70).level === "good" && I.grade(69).level === "careful" && I.grade(50).level === "careful" && I.grade(49).level === "problem" && I.grade(undefined).level === "problem");
c("what to watch lists problems before the careful ones, and nothing else", (() => { const w = I.watch([{ level: "careful", id: 1 }, { level: "good", id: 2 }, { level: "problem", id: 3 }, { level: "check", id: 4 }]).map((x) => x.id).join(); return w === "3,1"; })());
const steps = (t) => I.todo({ checks: { next_step: t } });
c("the next step is cut into things to do, and an explanation stays with what it explains", steps("Visit the lot. This takes an hour. Ask the barangay about the P1.5 million road. Count buyers.").length === 3 && steps("Visit the lot. This takes an hour.")[0] === "Visit the lot. This takes an hour." && steps("Ask for P1.5 million.").length === 1 && steps("").length === 0 && I.todo(null).length === 0, steps("Visit the lot. This takes an hour. Ask the barangay about the P1.5 million road. Count buyers.").join(" | "));
const asked = clone(sample); asked.businesses.forEach((b, k) => { b.asked = k === asked.businesses.length - 1; });
const rank = I.ranking(asked), first = clone(asked); first.businesses.forEach((b, k) => { b.asked = k === 1; });
c("the ranking shows three, and the customer's own idea with its true place when it is lower", rank.length === 4 && rank[3].asked && rank[3].n === asked.businesses.length && rank.slice(0, 3).map((x) => x.n).join() === "1,2,3" && I.ranking(first).length === 3 && I.ranking({}).length === 0);

/* ---- the words ---- */
const said = [];
Object.values(reports).forEach((r) => r.businesses.forEach((_, k) => view(r, k).out.panels.forEach((x) => said.push(x.big, x.head, x.so, JSON.stringify(x.pic || "")))));
const words = said.join(" ");
c("no panel claims an appraisal, the best use of the land or an income", !/apprais|feasibility|highest and best|best use|you will earn|guarantee/i.test(words), (/.{30}(apprais|feasibility|highest and best|best use|you will earn|guarantee).{30}/i.exec(words) || [])[0]);
c("the sentence of a panel is short enough to read at a glance", view(sample).out.panels.every((x) => x.so.length <= 170), Math.max(...view(sample).out.panels.map((x) => x.so.length)));

for (const x of checks) console.log((x.ok ? "ok   " : "FAIL ") + x.name + (x.ok ? "" : "  [" + x.detail + "]"));
const bad = checks.filter((x) => !x.ok).length;
console.log(checks.length - bad + "/" + checks.length + " passed");
process.exit(bad ? 1 : 0);
