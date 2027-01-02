/* The demand side of the paid Location Business Report: the table of Google searches and its lookup
 * (tools/location/search_demand.js), and the four signs of demand (js/location_demand.js) on the page's
 * own rules. No network. */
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
  const K = require("../tools/location/search_demand.js"), D = require("../js/location_demand.js"), S = require("../js/location_scene.js"), IDEA = require("../js/location_idea.js");
  const { quick } = require("../tools/location/quick_report.js");
  const g = await import(pathToFileURL(PATH.join(ROOT, "supabase/functions/report-order/logic.ts")).href);
  const sample = JSON.parse(L("data/location-snapshot/sample-report.json")), data = JSON.parse(L("tests/fixtures/location-full-bauan.json"));

  /* ---- the table and its word lists ---- */
  const rows = K.table(), words = [K.WORDS, K.OTHER].flatMap((s) => Object.values(s).flat());
  c("every line of the table has a place, a month, a word on the lists and a count", rows.length > 200 && rows.every((x) => x.place && /^(province|city)$/.test(x.level) && /^20\d\d-\d\d$/.test(x.as_of) && words.includes(x.word) && Number.isInteger(x.n) && x.n >= 0), rows.filter((x) => !words.includes(x.word)).map((x) => x.word));
  c("no place and word is in the table twice", new Set(rows.map((x) => x.level + x.place + x.word)).size === rows.length);
  c("a word belongs to one business only, and none is a word that means something else", new Set(words).size === words.length && !words.some((w) => K.LEFT_OUT.includes(w)));
  c("every business with a search word is one the calculator knows", Object.keys(K.WORDS).every((k) => data.businesses.some((b) => b.name === k)), Object.keys(K.WORDS).filter((k) => !data.businesses.some((b) => b.name === k)));
  c("a new province is asked in one run of 50 words, each business first", K.ask().length === 50 && Object.values(K.WORDS).every((w) => K.ask().includes(w[0])));
  c("what is still to measure leaves out what is in the table", (() => { const m = K.missing("Batangas"); return m.length <= 50 && !m.includes("hotel") && m.every((w) => !rows.some((x) => x.level === "province" && x.place === "Batangas" && x.word === w)); })());

  /* ---- the block of one place ---- */
  const b = K.searchFor({ province: "Batangas", town: "Bauan" }), lipa = K.searchFor({ province: "batangas ", town: "Lipa City" });
  c("a place in the table gets its ranked businesses, biggest first", b.area === "Batangas" && b.rows.length >= 50 && b.rows.every((x, i) => !i || b.rows[i - 1].n >= x.n) && b.rows[0].n === 27100 && b.rows.slice(0, 2).map((x) => x.name).join() === "eatery/restaurant,hotel/inn", b.rows.slice(0, 3).map((x) => x.name + " " + x.n).join());
  c("a business counts by its most searched word, and the others are kept beside it, never added up", (() => { const x = b.rows.find((q) => q.name === "salon/barber"); return x.more.length >= 1 && x.more.every((m) => m[1] <= x.n); })());
  c("a measured city adds its own figures; a town that is not measured adds none", lipa.town && lipa.rows.some((x) => x.town > 0) && !b.town && !b.rows.some((x) => x.town));
  c("a province with no figures gets no block, rather than a guess", K.searchFor({ province: "Aklan", town: "Malay" }) === null && K.searchFor({}) === null && K.searchFor(null) === null);
  c("too few words to rank make no block", K.searchFor({ province: "X" }, [{ place: "X", level: "province", as_of: "2026-11", word: "hotel", n: 10, trend: "" }]) === null);
  const got = K.read([{ keyword: "Hotel ", location_name: "Laguna,Calabarzon,Philippines", google_search_volume: 500 }, { keyword: "gym", location: "Lipa City,Calabarzon,Philippines", avgMonthlySearches: "" }], "2026-12");
  c("a downloaded result is read with its month, and a word with no figure is dropped", got.length === 1 && got[0].place === "Laguna" && got[0].level === "province" && got[0].word === "hotel" && got[0].n === 500 && got[0].as_of === "2026-12", JSON.stringify(got));
  c("a newer figure replaces the older one and nothing else moves", (() => { const m = K.merge(rows, [{ place: "Batangas", level: "province", as_of: "2027-01", word: "hotel", n: 30000, trend: "" }]); return m.length === rows.length && m.find((x) => x.word === "hotel" && x.place === "Batangas").n === 30000; })());
  c("the table is written back the way it was read", K.write(rows) === L("tools/location/search_words.csv"));

  /* ---- the four signs, checked by hand ---- */
  const r = { place: { province: "X" }, search: { area: "X", as_of: "2026-11", rows: ["a", "b", "c", "d", "e", "f"].map((n, i) => ({ name: n, word: n + " shop", n: [900, 500, 500, 90, 20, 10][i] })) }, people: { rings: [{ km: 1, low: 3000, mid: 4000, high: 7000 }], roof_check: { people_from_roofs: 7000 } }, traffic: { roads: [{ "class": "secondary", m: 300 }] } };
  const biz = (o) => Object.assign({ name: "a", kind: "town centre", radius_km: 2, here: 1, usual: 4, usual_low: 2, usual_high: 6, spending_month: 4000000 }, o), plan = { qty: 100, sale: 25, days: 26 };   // the plan sells 65,000 a month
  const s = D.signs(r, biz({}), plan);
  c("equal counts share a place", D.rank(r, "b").place === 2 && D.rank(r, "c").place === 2 && D.rank(r, "d").place === 4 && D.rank(r, "b").tie && !D.rank(r, "a").tie && D.rank(r, "zz") === null);
  c("searches: the top third is strong, the middle some, the last weak", ["a", "b", "d", "e", "f"].map((n) => D.rank(r, n).level).join() === "2,2,1,0,0", ["a", "b", "d", "e", "f"].map((n) => D.rank(r, n).level).join());
  c("money: spending shared with the shops there are, against the plan", s.money.each === 2000000 && s.money.level === 2 && D.signs(r, biz({ here: 9 }), plan).money.level === 1 && D.signs(r, biz({ here: 99 }), plan).money.level === 0 && D.signs(r, biz({ spending_month: 0 }), plan).money.level === null, s.money.each);
  c("room: fewer than similar places is strong, inside the range is some, more is weak", s.room.level === 2 && s.room.more === 3 && D.signs(r, biz({ here: 4 }), plan).room.level === 1 && D.signs(r, biz({ here: 8 }), plan).room.level === 0);
  c("people: a through road for a town shop, homes for a neighbourhood shop", s.near.level === 1 && D.signs(r, biz({ kind: "neighbourhood" }), plan).near.level === 2 && /5,500 people/.test(D.signs(r, biz({ kind: "neighbourhood" }), plan).near.text) && D.signs(Object.assign({}, r, { traffic: { roads: [{ "class": "residential", m: 5 }] } }), biz({}), plan).near.level === 0);
  c("few searches do not count against a shop people walk to", D.signs(r, biz({ name: "f", kind: "neighbourhood" }), plan).search.level === null && D.signs(r, biz({ name: "f" }), plan).search.level === 0);
  c("the overall word is the plain average of the signs that have a figure", s.average === 7 / 4 && s.level === 2 && s.known === 4);
  c("one sign alone gives no word, and two are never called strong", (() => { const e = { place: {}, people: {}, traffic: {} }, one = D.signs(e, biz({ spending_month: 0 }), plan), two = D.signs(e, biz({}), plan); return one.known === 1 && one.level === null && two.known === 2 && two.average === 2 && two.level === 1; })());
  c("in a busy centre the figures cannot make a business weak, and the page says why", (() => { const q = Object.assign({}, r, { about: { quick_notes: ["This is a busy centre."] } }), w = biz({ name: "f", here: 99 }); return D.signs(r, w, plan).level === 0 && D.signs(q, w, plan).level === 1 && D.outside(q) && /Buyers from outside the area/.test(L("js/location_scene.js")) && /Buyers from outside the area/.test(L("js/location_report_pdf.js")); })());
  c("no search figures: the sign says so and names the province", D.signs({ place: { province: "Aklan" } }, biz({}), plan).search.level === null && /for Aklan are not in yet/.test(D.signs({ place: { province: "Aklan" } }, biz({}), plan).search.text));

  /* ---- the report ---- */
  const top = D.top(sample, 10, ["water refilling"]), t = S.demandRows(sample, "x", {});
  c("the list holds the ten biggest, then the customer's idea in its true place", top.length === 11 && top[10].low && top[10].row.name === "water refilling" && top[10].place > 11 && top.slice(0, 10).every((x) => !x.low));
  c("two words far above the rest have their bars cut, and the page and the PDF say so", top[0].cut && top[1].cut && top[0].part === 1 && top[1].part === 1 && top.slice(2).every((x) => !x.cut && x.part < 1) && D.cutNote(top) === "The first 2 bars are cut short to fit." && /DEMAND\.cutNote\(top\)/.test(L("js/location_scene.js")) && /D\.cutNote\(words\)/.test(L("js/location_report_pdf.js")), JSON.stringify(top.slice(0, 3).map((x) => [x.row.name, x.cut, x.part])));
  const one = JSON.parse(JSON.stringify(sample)); one.search.rows[0].n = 90000; const top1 = D.top(one, 10, []);
  const level = JSON.parse(JSON.stringify(sample)); level.search.rows.forEach((x, i) => { x.n = 1000 - i; }); const top0 = D.top(level, 10, []);
  c("one word far above has only its own bar cut, and a list with no big drop has none", top1[0].cut && !top1[1].cut && top1[1].part < 1 && D.cutNote(top1) === "The first bar is cut short to fit." && top0.every((x) => !x.cut) && top0[0].part === 1 && D.cutNote(top0) === "");
  c("every business of the sample has its signs, and the heading speaks of the best or of the idea", t.length === sample.businesses.length && t.every((x) => x.s.known >= 1) && /signs of demand/.test(D.head(t, IDEA.title)) && D.head([{ name: "a", asked: true, s: { level: 0 } }], IDEA.title) === "Your idea shows weak signs of demand" && D.head([{ name: "laundry", s: { level: 2, average: 1.5 } }, { name: "gym", s: { level: 2, average: 2 } }], IDEA.title) === "Laundry shop shows strong signs of demand" && /^No business/.test(D.head([{ name: "gym", s: { level: 0, average: 0 } }], IDEA.title)), D.head(t, IDEA.title));
  c("the source line says what the figures are: inside the province, 12 months, rounded, Google Ads", /inside Batangas, the average of the 12 months to November 2026, from the Google Ads keyword figures\. They cover the whole province/.test(D.note(sample)));
  const order = { order_no: "LR-ABCDEFGH", goal: { mode: "idea", ideas: ["Water refilling station"] }, lot: {}, place: { town: "Bauan", province: "Batangas" } }, q = quick(data, order, "2026-12-27"), rep = q.report || q;
  c("the quick report carries the searches and names their source and month", rep.search && rep.search.area === "Batangas" && rep.about.sources.some((x) => /Google Ads keyword figures/.test(x.name) && x.date === rep.search.as_of));
  const far = clone(data); far.place.province = "Aklan";
  c("a quick report of a province not measured has no search block and still passes the check", (() => { const z = quick(far, order, "2026-12-27"), y = z.report || z; return !y.search && !y.about.sources.some((x) => /Google Ads/.test(x.name)) && g.validateReport(y, "LR-ABCDEFGH", { quick: true }).filter((p) => /search/.test(JSON.stringify(p))).length === 0; })());
  const bad = [(x) => { x.search.as_of = "last month"; }, (x) => { x.search.rows = []; }, (x) => { x.search.rows[0].n = "many"; }, (x) => { delete x.search.rows[1].word; }, (x) => { delete x.search.area; }].map((f) => { const x = clone(sample); f(x); return g.validateReport(x, "LR-SAMPLE00").length; });
  c("the function takes the sample's searches and refuses a broken block", g.validateReport(sample, "LR-SAMPLE00").length === 0 && bad.every((n) => n > 0), JSON.stringify(g.validateReport(sample, "LR-SAMPLE00")) + bad.join());
  c("no sentence on demand promises customers or sales", !/guarantee|you will (sell|earn|get)|sure to/i.test(L("js/location_demand.js")));

  const ok = checks.every((x) => x.ok) && checks.length >= 30;
  console.log("\n[location_demand_node] " + checks.length + " checks");
  checks.forEach((x) => console.log("  [" + (x.ok ? "PASS" : "FAIL") + "] " + x.name + (x.ok ? "" : "  " + x.detail)));
  console.log(ok ? "ALL PASS" : "FAILURES PRESENT");
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
