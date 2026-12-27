/* The place the customer has (js/location_place.js) and what the report makes of it (js/location_plan.js):
 * owned, rented, to rent, to buy or just looking; empty land, a farm, a house, a building or a unit inside
 * one; to build, to renovate, to tear down, to keep as it is or not decided. Every mix is run with every
 * size and every business, through the calculator, the ten questions, the papers, the page's own sections and
 * the automatic report at three real pins (tests/fixtures). No network. */
"use strict";
const fs = require("fs"), PATH = require("path"), { pathToFileURL } = require("url");
const ROOT = PATH.join(__dirname, "..");
const P = require("../js/location_place.js"), L = require("../js/location_land.js"), M = require("../js/location_money.js"), N = require("../js/location_plan.js"), B = require("../js/location_brief.js"), S = require("../js/location_scene.js"), I = require("../js/location_idea.js"), { quick } = require("../tools/location/quick_report.js");
const at = (name) => JSON.parse(fs.readFileSync(PATH.join(ROOT, "tests/fixtures/location-full-" + name + ".json"), "utf8"));
const report = (name, lot, goal) => quick(at(name), { order_no: "LR-TEST2345", goal: goal || { mode: "best" }, lot: lot || {}, place: {} }, "2026-12-27").report;
const checks = [];
const c = (name, ok, detail) => checks.push({ name, ok: !!ok, detail: detail == null ? "" : String(typeof detail === "string" ? detail : JSON.stringify(detail)).slice(0, 500) });

(async () => {
  const g = await import(pathToFileURL(PATH.join(ROOT, "supabase/functions/report-order/logic.ts")).href);
  /* Every answer to the three questions, in every mix that the form allows. */
  const mixes = [];
  P.TENURE.forEach((t) => P.NOW.forEach((w) => P.works(w.v).forEach((k) => mixes.push({ tenure: t.v, use_now: w.v, work: k.v }))));
  const FLOOR = L.FLOORS.map((f) => ({ floor_area: f.label })).concat([{ floor_area: P.UNKNOWN }, { floor_area: "30 to 60 sqm", floor: "5 x 8 m" }]);
  const LAND = L.SIZES.map((s) => ({ area: s.label })).concat([{ area: P.UNKNOWN }, { area: "200 to 500 sqm", sqm: "350", floor: "40", old: "80 sqm" }]);
  const sized = (mix) => (P.of(mix).inside ? FLOOR : LAND).map((z) => Object.assign({ road: "Barangay road" }, mix, z));
  const wrong = [], say = (lot, m) => wrong.push([lot.tenure, lot.use_now, lot.work, lot.floor_area || lot.area].join(" / ") + ": " + m);
  const BROKEN = /undefined|NaN|Infinity|\bnull\b|\[object|  |\.\.|,\.| ,/, LICENSED = /highest and best|best use|feasibility|appraisal|you will earn|guarantee/i;
  const words = (lot, list, tag) => list.filter((t) => t !== "" && t != null).forEach((t) => { if (typeof t !== "string") say(lot, tag + " is not text"); else if (BROKEN.test(t) || LICENSED.test(t)) say(lot, tag + ": " + t); });
  const tally = (name, from) => c(name, wrong.length === from, wrong.slice(from, from + 6).join(" || "));

  /* ---- the questions ---- */
  c("five ways to have the place, five kinds of place, and answers about building that fit each", P.TENURE.length === 5 && P.NOW.length === 5 && mixes.length === 85, mixes.length);
  c("every card has a picture, a name and a line under it, in few words", P.TENURE.concat(P.NOW, ...P.NOW.map((w) => P.works(w.v))).every((o) => o.i && o.t && o.s && o.t.length <= 22 && o.s.length <= 34));
  c("empty land cannot be renovated, and a unit cannot be torn down", !P.works("Empty").some((w) => /Renovate|Tear/.test(w.v)) && !P.works("Space inside a building").some((w) => /Tear|Build new/.test(w.v)) && P.works("House").length === 4 && P.works("").length === 0);
  let from = wrong.length;
  mixes.forEach((m) => {
    const p = P.of(m), q = P.asks(m);
    if (!p.told || !p.on) say(m, "three answers, but not counted as told");
    if (q[0] !== (p.inside ? "floor_area" : "area") || q[1] !== "road" || new Set(q).size !== q.length) say(m, "the size and the road do not come first: " + q);
    if (p.unit && q.some((k) => ["area", "sqm", "ground", "position", "land_class"].indexOf(k) !== -1)) say(m, "a unit is asked about land");
    if (p.builds !== (q.indexOf("floor") !== -1 && !p.inside)) say(m, "the floor to build is asked at the wrong time");
    if (P.labels(m).length !== 3) say(m, "not three names");
    words(m, P.labels(m).concat(P.thing(m), P.does(m)), "name");
  });
  tally("each mix is told apart, and asks only what fits it, the size first", from);

  /* ---- an old answer never reaches the report ---- */
  const full = { rent: "15,000", lease: "3", price: "2.5 million", area: "200 to 500 sqm", sqm: "350", floor_area: "30 to 60 sqm", floor: "40", old: "80", level: "Upper floor", frontage: "12", road: "Main road", position: "Corner lot", ground: "Flat", utilities: "Water line", land_class: "Commercial", beside: "a school", budget: "Over \u20b11 million" };
  from = wrong.length;
  mixes.forEach((m) => {
    const lot = P.clean(Object.assign({}, full, m)), p = P.of(lot);
    if (JSON.stringify(P.clean(lot)) !== JSON.stringify(lot)) say(m, "cleaning twice changes it");
    if (!!lot.rent !== (p.tenure === "rent") || !!lot.lease !== (p.tenure === "rent") || !!lot.price !== (p.tenure === "buy")) say(m, "rent, lease or price kept by mistake");
    if (!!lot.level !== p.unit || !!lot.old !== (p.work === "rebuild") || (p.unit && (lot.area || lot.ground))) say(m, "an answer about another kind of place is kept");
    if (JSON.stringify(g.cleanLot(lot)) !== JSON.stringify(Object.fromEntries(g.LOT_KEYS.filter((k) => lot[k]).map((k) => [k, lot[k]]))) || Object.keys(lot).some((k) => g.LOT_KEYS.indexOf(k) === -1)) say(m, "the server drops an answer");
  });
  tally("changing an answer drops what no longer applies, and the server keeps the rest", from);
  c("a word that does not fit the place is not taken", P.of({ use_now: "Empty", work: "Renovate it" }).work === "" && P.clean({ use_now: "Empty", work: "Renovate it" }).work === undefined && P.of({ tenure: "Mine", use_now: "Empty" }).told === false);
  c("years of a lease are read the way people type them", JSON.stringify(["3", "3 years", "18 months", "1.5", "6 buwan", "", "matagal", "0"].map(P.years)) === "[3,3,1.5,1.5,0.5,0,0,0]", JSON.stringify(["3", "3 years", "18 months", "1.5", "6 buwan", "", "matagal", "0"].map(P.years)));
  c("orders of before, with no answer about building, are still read", (() => { const old = { area: "200 to 500 sqm", sqm: "350", use_now: "Empty", tenure: "Mine", road: "Main road" }, p = P.of(old); return p.on === "land" && !p.inside && !p.told && L.fits("coffee shop", old).level === 2 && L.fits("coffee shop", {}).level === null; })());

  /* ---- which size counts ---- */
  const inHouse = { use_now: "House", work: "Use it as it is" };
  c("inside a house the floor counts, not the lot around it", L.fits("furniture/appliances", { ...inHouse, floor_area: "15 to 30 sqm", area: "1,000 to 5,000 sqm" }).level === 0 && L.fits("furniture/appliances", { area: "1,000 to 5,000 sqm" }).level === 2);
  c("a use of open ground goes on the lot around a building, never inside a unit", L.fits("car wash", { ...inHouse, floor_area: "15 to 30 sqm", area: "1,000 to 5,000 sqm" }).level === 2 && L.fits("car wash", { use_now: "Space inside a building", floor_area: "Over 300 sqm" }).why === "ground");
  c("with no building, only what can stand in the open is left", (() => { const k = L.kinds({ use_now: "Empty", work: "No building", area: "1,000 to 5,000 sqm" }); return k.no.indexOf("hospital") !== -1 && k.no.indexOf("dental clinic") !== -1 && k.fit.indexOf("food stall/street food") !== -1; })());
  c("the floor sizes to tap leave no gap", L.FLOORS.every((f, i) => !i || f.lo === L.FLOORS[i - 1].hi) && [5, 15, 29, 30, 119, 300, 900].every((v) => { const b = L.floorBand(v); return v >= b.lo && (v < b.hi || b === L.FLOORS[L.FLOORS.length - 1]); }));

  /* ---- the money and the steps: every mix, every size, every business ---- */
  const base = report("bauan", { area: "200 to 500 sqm", road: "Main road" }), kinds = Object.keys(L.SPACE), leases = ["", "6 months", "10"];
  const like = base.businesses[0], biz = (k) => base.businesses.find((b) => b.name === k) || Object.assign({}, like, { name: k, start: (M.START[k] ? M.start(k) : undefined), asked: false });
  let n = 0; from = wrong.length;
  mixes.forEach((m, mi) => sized(m).forEach((lot, zi) => kinds.forEach((k, ki) => {
    if ((mi + zi + ki) % 3) return;                               // a third of them each way: every pair still meets
    n++;
    lot = Object.assign({}, lot, { rent: "15,000", lease: leases[(mi + ki) % 3], price: "2.5 million", level: ki % 2 ? "Upper floor" : "Ground floor, facing the street", budget: "\u20b1300,000 to \u20b11 million" }); lot = P.clean(lot);
    const b = biz(k), p = P.of(lot), i = M.defaults(b, "Calabarzon", lot), cost = M.money(i), calc = M.calc(i, b), ways = N.ways(b, "Calabarzon", lot, i), steps = N.steps(b, lot, i), look = N.watch(base, b, lot, i), names = steps.map((s) => s.name).join("|");
    if (![cost.total, i.setup, i.build, i.rent, i.aim].every((v) => Number.isFinite(v) && v >= 0)) say(lot, k + " has a figure that is not one: " + JSON.stringify(i));
    if (cost.lines.reduce((t, x) => t + x.pesos, 0) - cost.total > 5000 || cost.total < cost.lines.reduce((t, x) => t + x.pesos, 0) - 5000) say(lot, k + " parts and total differ");
    if (i.build > 0 && !p.changes) say(lot, k + " pays for building that nobody asked for");
    if ((i.rent > 0) !== (p.tenure === "rent")) say(lot, k + " has the wrong rent: " + i.rent);
    if (calc.cases.some((x) => Number.isNaN(x.left) || Number.isNaN(x.months))) say(lot, k + " has a month with no figure");
    const mine = ways.filter((w) => w.mine);
    if (ways.length && mine.length !== (p.unsure ? 0 : 1)) say(lot, k + " marks " + mine.length + " ways as the plan");
    if (ways.some((w) => !w.no && !(w.total > 0)) || ways.some((w) => w.low > w.high)) say(lot, k + " has a way with no cost");
    if (mine[0] && !mine[0].no && Math.abs(mine[0].total - cost.total) > 1000) say(lot, k + ": the plan says " + mine[0].total + ", the calculator " + cost.total);
    const asis = ways.find((w) => /as it is/.test(w.name)); if (asis && !asis.no && ways.some((w) => !w.no && w.total < asis.total - 1000)) say(lot, k + ": changing the place costs less than leaving it");
    if (steps.some((s, x) => s.n !== x + 1) || !/Open with cash in hand$/.test(names)) say(lot, k + " steps out of order: " + names);
    if (/building permit/i.test(names) !== p.changes) say(lot, k + " building permit: " + names);
    if (/lease/i.test(names) !== (p.tenure === "rent" && !p.signed) || /then buy/i.test(names) !== (p.tenure === "buy")) say(lot, k + " lease or sale: " + names);
    if (look.some((x, y) => y && x.level === "problem" && look[y - 1].level !== "problem")) say(lot, k + " problems do not come first");
    if ((L.fits(k, lot).level === 0) !== look.some((x) => /does not suit/.test(x.name))) say(lot, k + " does not fit, and it is not said");
    words(lot, [N.head(b, lot, i)].concat(...N.facts(lot), ...ways.map((w) => [w.name, w.no]), ...steps.map((s) => [s.name, s.text, s.cost, s.time]), ...look.map((x) => [x.name, x.text, x.by]), ...M.risks(base, b, i, lot).rows.map((x) => [x.name, x.why])), k);
  })));
  tally("money, ways, steps and warnings hold in every mix", from); c("that is more than ten thousand mixes", n > 10000, n);
  const lotOf = (x) => Object.assign({ road: "Main road" }, x), wr = biz("water refilling"), pay = (lot) => { const i = M.defaults(wr, "Calabarzon", lot); return { i, ways: N.ways(wr, "Calabarzon", lot, i), look: N.watch(base, wr, lot, i).map((x) => x.name).join("|") }; };
  const reno = pay(lotOf({ tenure: "One I plan to rent", rent: "18,000", lease: "3", use_now: "House", work: "Renovate it", floor_area: "60 to 120 sqm", floor: "80" }));
  c("renovating costs the published rate for the floor the business uses", reno.i.build > 0 && reno.ways[1].mine && reno.ways[1].low >= 15 * M.RATE.renovate[0] && reno.ways[1].high <= 80 * M.RATE.renovate[1] * 1.05, JSON.stringify(reno.ways));
  c("a lease shorter than the money needs is called a problem", /The lease ends too soon/.test(pay(lotOf({ tenure: "One I plan to rent", rent: "18,000", lease: "3 months", use_now: "House", work: "Renovate it", floor_area: "60 to 120 sqm" })).look));
  c("building on rented land warns who keeps the building", /someone else/.test(pay(lotOf({ tenure: "Rented", rent: "5,000", lease: "10", use_now: "Empty", work: "Build new", area: "200 to 500 sqm" })).look));
  c("a house used as a shop is told about loads and the new use, a farm about the conversion order", /A house is not yet a shop/.test(reno.look) && /Farm land needs approval first/.test(pay(lotOf({ tenure: "Mine", use_now: "Farm or trees", work: "Build new", area: "1 to 5 hectares" })).look));
  c("the price of a place to buy is shown apart, not inside the startup money", (() => { const a = pay(lotOf({ tenure: "One I plan to buy", price: "4.5 million", use_now: "Empty", work: "Build new", area: "200 to 500 sqm" })), b = pay(lotOf({ tenure: "Mine", use_now: "Empty", work: "Build new", area: "200 to 500 sqm" })); return M.money(a.i).total === M.money(b.i).total && /price of the property is extra/.test(a.look); })());
  c("every building rate runs low to high and names its source and year", Object.keys(M.RATE).every((k) => M.RATE[k][0] > 0 && M.RATE[k][1] > M.RATE[k][0]) && /2026/.test(M.RATE_SRC));

  /* ---- the ten questions, the papers and the page's own sections ---- */
  const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;"), page = S.page({ esc, ico: () => "<svg></svg>", bar: () => '<span class="lr-bar"></span>', nice: (k) => I.title(k) });
  const plain = (h) => h.replace(/<(style|svg)[\s\S]*?<\/\1>/g, " ").replace(/<[^>]+>/g, "\n").replace(/&\w+;/g, "'").split("\n").map((t) => t.trim()).filter(Boolean);
  from = wrong.length; let drawn = 0;
  mixes.forEach((m, mi) => sized(m).forEach((lot, zi) => {
    if ((mi + zi) % 2) return;
    lot = P.clean(Object.assign({}, lot, { rent: "15,000", price: "2.5 million", lease: "3", level: "Upper floor", budget: "Below \u20b1300,000" })); const r = JSON.parse(JSON.stringify(base)); r.businesses[0].asked = true;
    const no = "LR-MIX" + mi + "x" + zi, b = S.bizOf ? S.bizOf(r, no) || r.businesses[0] : r.businesses[0], i = M.defaults(b, "Calabarzon", lot), q = B.questions(r, b, i, lot, { mode: "best" }), papers = B.papers(r, b, lot), p = P.of(lot);
    if (q.length < 10 || q.some((x) => !x.mark || !x.a)) say(lot, "a question has no answer");
    words(lot, [].concat(...q.map((x) => [x.q, x.mark, x.a]), ...papers.map((x) => [x.what, x.where, x.why, x.cost])), "questions");
    if (p.inside !== q.some((x) => x.q === "Does the place suit it?")) say(lot, "asks about the land when the floor counts, or the other way round");
    if (p.up !== q.some((x) => /You are on an upper floor/.test(x.a))) say(lot, "an upper floor is not said");
    const list = papers.map((x) => x.what).join("|");
    if (/building permit/i.test(list) !== p.changes) say(lot, "building permit in the papers: " + list);
    if (/deed of sale/i.test(list) !== (p.tenure === "buy")) say(lot, "deed of sale in the papers: " + list);
    const yours = page.yours(r, no, lot), land = page.land(r, no, lot); drawn++;
    if (!/id="lr-s-yours"/.test(yours)) say(lot, "no plan on the page");
    if (P.of(lot).unit && L.floorOf(lot) && !/lr-floor/.test(land)) say(lot, "no picture of the floor");
    words(lot, plain(yours).concat(plain(land)), "page");
  }));
  tally("the ten questions, the papers and the page read well in every mix", from); c("the page was drawn for each mix", drawn > 300, drawn);

  /* ---- the automatic report, at a town, a farm and a pin with no road ---- */
  from = wrong.length; let made = 0; const ideas = ["Water refilling station", "Car wash", "Gas station", "Private school", "Dental clinic"];
  mixes.forEach((m, mi) => ["bauan", "farm", "noroad"].forEach((pin, pi) => {
    const zs = sized(m), lot = P.clean(Object.assign({}, zs[(mi + pi) % zs.length], { rent: "15,000", lease: "3", price: "2.5 million", level: mi % 2 ? "Upper floor" : "Ground floor, inside" })), goal = (mi + pi) % 3 === 0 ? { mode: "best" } : { mode: "idea", ideas: [ideas[(mi + pi) % ideas.length], ""] };
    const out = quick(at(pin), { order_no: "LR-TEST2345", goal, lot, place: {} }, "2026-12-27"); if (!out.report) { if (!/No business the map counts fits this lot/.test(out.skip || "")) say(lot, pin + " no report: " + out.skip); return; }
    made++; const r = out.report, bad = g.validateReport(r, "LR-TEST2345"), p = P.of(lot);
    if (bad.length) say(lot, pin + " refused by the server: " + bad.join("; "));
    if (r.businesses.some((b) => !b.asked && L.fits(b.name, lot).level === 0)) say(lot, pin + " ranks a business that does not fit");
    if (p.inside && /of land, more than|bigger lot/.test(JSON.stringify([r.verdict, r.about.quick_notes || []]))) say(lot, pin + " talks about land inside a building: " + r.verdict.sentence);
    words(lot, [r.verdict.sentence].concat(r.verdict.reasons.map((x) => x.text), r.about.quick_notes || [], r.checks.land_facts), pin);
  }));
  tally("the automatic report holds in every mix, and never ranks what does not fit", from); c("it was written at three pins for each mix", made >= 240, made);
  const wash = report("bauan", { tenure: "Rented", use_now: "Space inside a building", work: "Use it as it is", floor_area: "30 to 60 sqm", road: "Main road" }, { mode: "idea", ideas: ["Car wash"] });
  c("a car wash inside a unit is told it needs open ground", /needs open ground, and this is a space inside a building/.test(wash.verdict.sentence), wash.verdict.sentence);
  const up = (level) => report("bauan", { tenure: "Rented", use_now: "Space inside a building", work: "Use it as it is", floor_area: "120 to 300 sqm", level, road: "Main road" });
  c("an upper floor puts businesses that live on people passing lower", (up("Upper floor").about.quick_notes || []).some((t) => /upper floor/.test(t)) && !(up("Ground floor, facing the street").about.quick_notes || []).some((t) => /upper floor/.test(t)), JSON.stringify([up("Upper floor").businesses.map((b) => b.name), up("Ground floor, facing the street").businesses.map((b) => b.name)]));

  const ok = checks.every((x) => x.ok) && checks.length >= 26;
  console.log("\n[location_place_node] " + checks.length + " checks, " + n + " mixes of place, size and business");
  checks.forEach((x) => console.log("  [" + (x.ok ? "PASS" : "FAIL") + "] " + x.name + (x.ok ? "" : "  " + x.detail)));
  console.log(ok ? "ALL PASS" : "FAILURES PRESENT");
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
