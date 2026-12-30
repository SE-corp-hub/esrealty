/* The quick Location Business Report: the report written by rule a few minutes after payment
 * (tools/location/quick_report.js) and the job that makes and saves it (tools/location/quick_job.js).
 * Runs on the calculator's real record for a test pin in Bauan, Batangas
 * town (tests/fixtures/location-full-bauan.json, from `loc.py full 13.7925 121.0085`), for a pin no road
 * reaches (location-full-noroad.json, 13.826 121.003) and for a farm (location-full-farm.json,
 * 13.8168 121.0045). The long map lines in them are cut short. No network. */
const fs = require("fs");
const PATH = require("path");
const { pathToFileURL } = require("url");
const ROOT = PATH.join(__dirname, "..");
const L = (p) => fs.readFileSync(PATH.join(ROOT, p), "utf8");
const checks = [];
const c = (name, ok, detail) => checks.push({ name, ok: !!ok, detail: detail == null ? "" : String(detail).slice(0, 400) });

(async () => {
  const { quick, matchIdea, NOUN } = require("../tools/location/quick_report.js");
  const LAND = require("../js/location_land.js"), job = require("../tools/location/quick_job.js");
  const logic = await import(pathToFileURL(PATH.join(ROOT, "supabase/functions/report-order/logic.ts")).href);
  const at = (name) => JSON.parse(L("tests/fixtures/location-full-" + name + ".json"));
  const data = () => at("bauan");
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
  c("only people within a walk are in the table: 300 m, 500 m and 1 km", r.people.rings.map((x) => x.km).join() === "0.3,0.5,1" && r.people.roof_check.note.length > 20 && r.businesses.every((x) => x.radius_km <= 1));
  c("the location has its ground cover, slope, roads and neighbours", r.location.land_cover.length >= 3 && r.location.slope_pct === 6 && r.location.height_m === 24 && r.location.roads[0].m === 3 && r.location.neighbours.some((n) => n.name === "Bauan Public Market"));
  c("an unlabelled place on the map is not named as a neighbour", !r.location.neighbours.some((n) => /real estate service|sport/.test(n.kind)));
  c("the limits still say what the report is not", r.checks.limits.some((s) => /not an appraisal, a feasibility study or legal advice/.test(s)) && r.checks.land_facts.some((s) => /were not checked/.test(s)));

  /* 2. The customer's idea and lot */
  const calls = r.verdict.ideas || [];
  c("the customer's idea is checked against the same figures", calls.length === 1 && calls[0].name === "Water refilling station" && calls[0].call === "test" && /already shows 1 within 500 m/.test(calls[0].why));
  /* A kind that maps miss (LPG) and one counted from a licence list (drugstores) */
  const ask = (name, change) => { const d = data(); change(d.businesses); const q = quick(d, { order_no: NO, goal: { mode: "idea", ideas: [name] }, lot: small, place: { town: "Bauan" } }, "2026-12-28"); return { r: q.report, i: q.report.verdict.ideas[0], bad: problems(q.report) }; };
  const gas = (here) => ask("LPG store", (all) => Object.assign(all.find((x) => x.name === "LPG"), { missed: true, here, rivals: [] }));
  c("a kind that maps miss is never refused or backed on the map's count: it is a test, and the reader is told why", (() => { const none = gas(0), some = gas(3), plain = ask("LPG store", (all) => Object.assign(all.find((x) => x.name === "LPG"), { here: 3 }));
    return none.i.call === "test" && /^None is on our map within .+, but maps miss most shops of this kind\. Check Google Maps first\./.test(none.i.why) && some.i.call === "test" && /^Our map shows 3 within .+, but maps miss most shops of this kind/.test(some.i.why) && !/Similar places usually/.test(some.i.why)
      && plain.i.call === "not_backed" && !none.bad.length && !some.bad.length && some.r.businesses.find((x) => x.asked).missed === true && !some.r.checks.avoid.some((t) => /LPG/i.test(t)); })(), JSON.stringify([gas(0).i, gas(3).i, gas(3).bad]));
  c("a count from a licence list says so, in the verdict and on the business", (() => { const q = ask("Pharmacy", (all) => Object.assign(all.find((x) => x.name === "pharmacy"), { official: "the FDA's list of licensed drugstores, December 2026" })), b = q.r.businesses.find((x) => x.asked);
    return /^Licence records and the map already show 11 within/.test(q.i.why) && b.official === "the FDA's list of licensed drugstores, December 2026" && b.may_close == null && !q.bad.length && /licence records and the map show 11/.test(q.r.verdict.reasons[0].text); })());
  c("the verdict answers the customer's question", /^A water refilling station is worth a small test/.test(r.verdict.sentence) && /the map shows 1 within 500 m/.test(r.verdict.reasons[0].text) && /About 5,900 people live within 500 m/.test(r.verdict.reasons[1].text));
  c("an idea that is not a business is not tested, and the customer is told why", (r.about.quick_notes || []).some((s) => /piggery/.test(s) && /farming/.test(s) && /not tested/.test(s)));
  const junk = quick(data(), { ...idea, goal: { mode: "idea", ideas: ["junk shop"] } }, "2026-12-26").report;
  c("a business with no figures is left to a person, and the report still ranks the best ones", (junk.about.quick_notes || []).some((s) => /junk shop/.test(s) && /checked report/.test(s)) && !junk.verdict.ideas && junk.businesses.length >= 1 && problems(junk).length === 0);
  const kinds = r.businesses.map((b) => b.kind);
  c("a small lot off the main road is not offered roadside or destination businesses", kinds.indexOf("roadside") === -1 && kinds.indexOf("destination") === -1 && kinds.indexOf("land-based") === -1 && (r.about.quick_notes || []).some((s) => /through road/.test(s)), kinds.join(","));
  c("what the customer said about the lot reaches the facts", r.checks.land_facts.some((s) => /floods at times/.test(s)) && r.checks.land_facts.some((s) => /farm land/.test(s)));
  const b = quick(data(), best, "2026-12-26").report;
  c("without an idea the verdict names the best-backed business", /is the best-backed business at this spot\.$/.test(b.verdict.sentence) && !b.verdict.ideas && problems(b).length === 0, b.verdict.sentence);
  c("businesses come best first, each with a reason from the figures", b.businesses.length >= 3 && b.businesses.length <= 8 && b.businesses.every((x) => /similar places have more/.test(x.note)));
  const main = quick(at("farm"), { order_no: NO, goal: { mode: "best" }, lot: { area: "1,000 to 5,000 sqm", road: "Main road" }, place: {} }, "2026-12-26").report;
  c("a large lot on a main road is offered roadside businesses too", main.businesses.some((x) => x.kind === "roadside") && problems(main).length === 0);
  const acc = (road) => quick(data(), { order_no: NO, goal: { mode: "best" }, lot: { area: "I don't know", road }, place: {} }, "2026-12-26").report.verdict.score_parts[2].points;
  c("the road the customer names moves the easy-to-reach part", acc("Main road") >= 20 && acc("No road yet") <= 5 && acc("Barangay road") >= 14 && acc("Main road") > acc("Narrow street or alley"));
  c("a main road the map does not show is pointed out", main.location.notes.some((s) => /check that the pin sits on the lot/.test(s)));

  const every = at("farm").businesses.map((x) => x.name), unbacked = [];
  for (const d of ["farm", "noroad", "bauan"]) for (const name of every) {
    const x = quick(at(d), { order_no: NO, goal: { mode: "idea", ideas: ["sari-sari store", name] }, lot: small, place: {} }, "2026-12-26");
    if (x.report && problems(x.report).length) unbacked.push(d + " " + name + " " + JSON.stringify(problems(x.report)[0]));
  }
  c("whatever is asked as the second idea, every figure in its sentence is backed, in a town, on a farm and with no road", every.length >= 40 && unbacked.length === 0, unbacked.slice(0, 3).join(" | "));

  /* 3. When no quick report is made */
  const thin = data(); thin.refund = ["Map coverage is under half of what similar places show"];
  c("thin data is left to a person, with the reason", /too thin/.test(quick(thin, best, "2026-12-26").skip || "") && /under half/.test(quick(thin, best, "2026-12-26").skip));
  const flat = data(); flat.businesses.forEach((x) => { x.here = x.usual_high + 1; x.peers_with_more_pct = 5; });
  const fr = quick(flat, best, "2026-12-26").report;
  c("when no business stands out the report says so, and shows the nearest to a gap", !!fr && /^No business clearly stands out at this spot\. Every kind the map counts is at or above its usual number\./.test(fr.verdict.sentence) && fr.businesses.length >= 1 && fr.businesses.length <= 3 && problems(fr).length === 0, fr && fr.verdict.sentence);
  c("and the gap part of the score is small", fr.verdict.score_parts[1].points <= 3, fr.verdict.score_parts[1].points);
  const nofit = data(); nofit.businesses.forEach((x) => { x.kind = "roadside"; });
  c("a lot that fits no business the map counts is left to a person", /fits this lot/.test(quick(nofit, best, "2026-12-26").skip || ""));

  /* 3b. Places unlike the test town */
  const stay = (d, n) => d.businesses.forEach((x) => { if (x.name === "hotel/inn") { x.here = n; x.usual_high = 20; } });
  const isle = data(); stay(isle, 700); isle.people["10"] = 150000;
  const ir = quick(isle, best, "2026-12-26").report;
  c("a visitor area is named, with low confidence", (ir.about.quick_notes || []).some((s) => /visitor area/.test(s)) && ir.verdict.confidence === "low" && /Visitors are not counted/.test(ir.verdict.confidence_why) && problems(ir).length === 0);
  c("and nothing is listed as crowded there", ir.checks.avoid.length === 0, ir.checks.avoid.join(" | "));
  const hub = data(); hub.coverage = { here: 11351, usual: 2497.5 }; hub.numbers.push(11351, 2498);
  const hr = quick(hub, best, "2026-12-26").report;
  c("a busy centre is named: buyers from outside are not counted", (hr.about.quick_notes || []).some((s) => /busy centre/.test(s)) && hr.verdict.confidence === "low" && hr.checks.avoid.length === 0 && problems(hr).length === 0);
  // The same centre held against other busy centres of the country: their buyers come from outside too, so the count stands.
  const like = data(); like.coverage = { ...like.coverage, here: 11351, usual: 9800 }; like.peers = { count: 900, tolerance: 1.5, same_area: false, country: true, centre: true, towns: 12 }; like.numbers.push(11351, 9800);
  const lr = quick(like, best, "2026-12-26").report;
  c("a busy centre compared with other busy centres is sure of the count, and still says whose buyers are not in it", lr.verdict.confidence === "medium" && (lr.about.quick_notes || []).some((s) => /compared with other busy centres of the country.*not counted/.test(s)) && /Buyers from outside the area are not counted/.test(lr.verdict.confidence_why) && problems(lr).length === 0, lr.verdict.confidence + " " + JSON.stringify(problems(lr)));
  const wide = data(); wide.coverage = { ...wide.coverage, usual: wide.coverage.here }; wide.peers = { count: 400, tolerance: 2, same_area: false, country: true, centre: false, towns: 9 };
  const wr = quick(wide, best, "2026-12-26").report; wide.peers.tolerance = 3; const loose = quick(wide, best, "2026-12-26").report;
  c("a spot with too few similar places nearby is compared with the whole country, and says so", wr.verdict.confidence === "medium" && (wr.about.quick_notes || []).some((s) => /similar places in the whole country/.test(s)) && problems(wr).length === 0, wr.verdict.confidence_why);
  c("but a loose match there is not called sure", loose.verdict.confidence === "low", loose.verdict.confidence);
  const hi = quick(hub, { ...best, goal: { mode: "idea", ideas: ["coffee shop"] } }, "2026-12-26").report;
  hub.businesses.forEach((x) => { if (x.name === "coffee shop") { x.here = 482; x.usual_low = 350; x.usual_high = 400; x.peers_with_more_pct = 3; } }); hub.numbers.push(482, 350, 400);
  const hc = quick(hub, { ...best, goal: { mode: "idea", ideas: ["coffee shop"] } }, "2026-12-26").report;
  c("in a busy centre a crowded count does not sink the customer's idea: the call is to test it on the ground", !!hi && hc.verdict.ideas[0].call === "test" && /needs a check on the ground/.test(hc.verdict.sentence) && /Buyers from outside/.test(hc.verdict.ideas[0].why) && problems(hc).length === 0, hc.verdict.sentence + " " + JSON.stringify(problems(hc)));
  const alone = data(); alone.peers.same_area = true;
  const ar = quick(alone, best, "2026-12-26").report;
  c("a spot with no similar places away from it gets no best-backed claim", /^No business clearly stands out/.test(ar.verdict.sentence) && ar.verdict.confidence === "low" && /comparison is rough/.test(ar.verdict.confidence_why) && (ar.about.quick_notes || []).some((s) => /own surroundings/.test(s)) && ar.checks.avoid.length === 0 && problems(ar).length === 0, ar.verdict.sentence);
  // Big businesses are kept apart from the small ones, and the land size decides what is offered.
  c("small businesses are ranked; the big kinds are listed on their own", r.businesses.every((x) => x.size !== "bigger") && r.bigger.some((x) => x.name === "private school") && !r.businesses.some((x) => /dealer|school|gas station|hotel/.test(x.name)));
  const school = (lot) => quick(data(), { ...best, goal: { mode: "idea", ideas: ["private school"] }, lot }, "2026-12-26").report;
  c("an idea too big for the lot is told how much land it needs", /needs more land than this lot has/.test(school(small).verdict.sentence) && school(small).verdict.ideas[0].call === "not_backed" && /at least 1,000 sqm/.test(school(small).verdict.ideas[0].why) && problems(school(small)).length === 0);
  c("the same idea on a big lot is not refused for its size", !/more land/.test(JSON.stringify(school({ area: "5,000 sqm to 1 hectare", road: "Main road" }).verdict)));
  const stall = quick(data(), { ...best, lot: { area: "Under 50 sqm", sqm: "6", road: "Main road" } }, "2026-12-26").report;
  c("a 6 sqm stall is only offered what fits in it", stall.businesses.length >= 1 && stall.businesses.every((x) => LAND.fits(x.name, { sqm: "6", area: "Under 50 sqm" }).level > 0), stall.businesses.map((x) => x.name).join());

  /* 3c. Every kind of spot and lot: with a road, with none, a farm, and each size of land */
  const off = quick(at("noroad"), { order_no: NO, goal: { mode: "best" }, lot: { area: "200 to 500 sqm", road: "I don't know" }, place: {} }, "2026-12-26").report;
  c("a pin no road reaches is told so first, before any business", /^No road reaches this spot on the map/.test(off.verdict.sentence) && off.verdict.reasons[0].topic === "access" && /312 m away/.test(off.verdict.reasons[0].text) && off.verdict.score_parts[2].points <= 5 && problems(off).length === 0, off.verdict.sentence);
  const said = quick(at("noroad"), { order_no: NO, goal: { mode: "best" }, lot: { area: "200 to 500 sqm", road: "Barangay road" }, place: {} }, "2026-12-26").report;
  c("when the customer says there is a road, the map's distance is still shown", !/^No road/.test(said.verdict.sentence) && said.location.notes.some((x) => /nearest road on the map is 312 m away/.test(x)));
  const farm = quick(at("farm"), { order_no: NO, goal: { mode: "best" }, lot: { area: "5,000 sqm to 1 hectare", sqm: "8000", road: "Barangay road", land_class: "Farm land" }, place: {} }, "2026-12-26").report;
  c("a farm with few people nearby is told so, and pointed to what the land has room for", /Too few people live within a walk/.test(farm.verdict.sentence) && /room for uses that need land/.test(farm.verdict.sentence) && farm.verdict.score < 50, farm.verdict.sentence);
  const areas = LAND.SIZES.map((x) => x.label).concat("I don't know"), ways = ["Main road", "Barangay road", "Narrow street or alley", "No road yet", "I don't know"], classes = ["Residential", "Commercial", "Farm land", "I don't know"], wrongs = [];
  let tried = 0;
  for (const spot of ["bauan", "noroad", "farm"]) for (const area of areas) for (const road of ways) for (const land_class of classes) for (const goal of [{ mode: "best" }, { mode: "idea", ideas: ["Water refilling station"] }]) {
    const lot = { area, road, land_class }, one = quick(at(spot), { order_no: NO, goal, lot, place: {} }, "2026-12-26"); tried++;
    const bad = !one.report ? ["skipped: " + one.skip] : problems(one.report).map((x) => x.where + " " + x.problem).concat(/undefined|NaN|\[object/.test(JSON.stringify({ v: one.report.verdict, b: one.report.businesses.map((x) => x.note), c: one.report.checks, n: one.report.about.quick_notes }) + LAND.head(one.report, lot)) ? ["an empty value in a sentence"] : [], one.report.businesses.some((x) => x.radius_km > 1) ? ["a circle wider than 1 km"] : [], one.report.businesses.some((x) => !x.asked && LAND.fits(x.name, lot).level === 0) ? ["a business too big for the lot"] : []);
    if (bad.length) wrongs.push([spot, area, road, land_class, goal.mode, bad[0]].join(" / "));
  }
  c("every mix of spot, land size, road, land class and question makes a report that passes", tried === 1080 && wrongs.length === 0, tried + " tried, " + wrongs.length + " wrong: " + wrongs.slice(0, 3).join(" | "));
  const hill = data(); hill.near.slope_pct = 29; hill.near.water = [{ m: 100, side: "SW", name: "swimming_pool" }]; hill.near.low_coast = false; hill.near.height_m = 7; hill.near.cover = { "built-up": 57, water: 28, trees: 15 };
  const hf = quick(hill, best, "2026-12-26").report.checks.land_facts;
  c("steep ground and low ground near open water are pointed out", hf.some((s) => /steep/.test(s) && /landslide/.test(s)) && hf.some((s) => /storm surge/.test(s)));
  c("a swimming pool is not called water", !hf.some((s) => /pool/i.test(s)) && !JSON.stringify(quick(hill, best, "2026-12-26").report.location.neighbours).match(/pool/i));
  const town = data(); town.roof_check = { house_roofs_1km: 4539, people_from_roofs: 19064, people_on_map_1km: 57604 };
  const tr = quick(town, best, "2026-12-26").report;
  c("a roof count far below the population map is not called close", !tr.people.roof_check || /far below/.test(tr.people.roof_check.note), tr.people.roof_check && tr.people.roof_check.note);
  const guess = data(); guess.place.town_from = "nearest town centre";
  c("a town named from the nearest town centre is said to be so", quick(guess, { ...best, place: {} }, "2026-12-26").report.location.notes.some((s) => /nearest town centre/.test(s)));
  const claim = data(); claim.place = { ...claim.place, barangay: "", town: "Delineation of a Boundary Claim", province: "Delineation of a Boundary Claim", town_from: "nearest town centre" };
  const named = quick(claim, { ...best, place: { barangay: "Santa Ana", town: "Pateros", province: "Metro Manila" } }, "2026-12-26").report;
  c("the place the customer picked from the list names the report, not a wrong name on the map", named.place.town === "Pateros" && named.place.barangay === "Santa Ana" && named.place.province === "Metro Manila" && named.place.region === claim.place.region && !/Delineation|nearest town centre/.test(JSON.stringify(named)));
  const rich = data(); rich.businesses.forEach((x) => { if (x.name === "water refilling") x.spending_month = 1291700000; }); if (Array.isArray(rich.numbers)) rich.numbers.push(1291700000);
  const rr = quick(rich, idea, "2026-12-26").report;
  c("large sums are written in billions, and the number check reads them", JSON.stringify(rr.verdict.reasons).indexOf("1.3 billion") !== -1 && problems(rr).length === 0, JSON.stringify(problems(rr)));
  const lost = data(); lost.place.town = "";
  c("a pin with no town on the map is left to a person", /town/.test(quick(lost, { order_no: NO, goal: {}, lot: {}, place: {} }, "2026-12-26").skip || ""));

  /* 4. Words */
  const loc = L("tools/location/loc.py");
  const names = Array.from(loc.matchAll(/^"([^"]+)":\("/gm)).map((m) => m[1]);
  c("every business of the calculator has a name for a sentence", names.length >= 50 && names.every((n) => !!NOUN[n]), names.filter((n) => !NOUN[n]).join(","));
  const picks = /var IDEA_PICKS = (\[\[[\s\S]+?\]\])[;,]/.exec(L("js/location_report.js"));
  const pickList = picks ? JSON.parse(picks[1]).map((p) => p[0]) : [];
  c("every quick pick on the goal screen is matched to a business", pickList.length >= 6 && pickList.every((p) => names.indexOf(matchIdea(p)) !== -1), pickList.filter((p) => names.indexOf(matchIdea(p)) === -1).join(","));
  c("Tagalog and everyday words are matched too", matchIdea("Botika sa kanto") === "pharmacy" && matchIdea("karinderya") === "eatery/restaurant" && matchIdea("paupahan") === "dorm/apartment" && matchIdea("piggery") === "" && matchIdea("panaderya") === "bakery" && matchIdea("boarding house") === "dorm/apartment" && matchIdea("home bakery") === "bakery");
  const IDEA = require("../js/location_idea.js");
  const why = (t) => { const k = IDEA.classify(t); return k.type === "other" ? k.why : k.type === "business" ? k.key : k.type; };
  const sorted = { "house": "home", "bahay": "home", "sell the lot": "sell", "subdivision": "develop", "townhouse": "develop", "rent out the land": "lease", "cell tower": "lease", "piggery": "farming", "rice farm": "farming", "fishpond": "farming",
    "sabong": "licence", "casino": "licence", "asdf": "unsure", "123": "unsure", "?": "unsure", "hindi ko alam": "unsure", "junk shop": "unknown", "online selling": "unknown", "waterpark": "amusement/attraction", "mango shake": "milk tea/drinks",
    "rice": "meat/frozen/rice", "price check": "unknown", "farm resort": "private pool/resort", "Mercury Drug": "pharmacy", "7-eleven": "convenience/minimart", "house for rent": "dorm/apartment", "KTV": "bar/nightlife", "gym": "gym" };
  const wrong = Object.keys(sorted).filter((t) => why(t) !== sorted[t]);
  c("answers that are not a business are sorted from those that are", wrong.length === 0, wrong.map((t) => t + " -> " + why(t)).join(", "));
  c("each kind of answer has a plain sentence for the form and for the report", ["home", "sell", "lease", "develop", "farming", "licence", "unsure"].every((k) => IDEA.SAY[k] && IDEA.NOTE[k]) && !!IDEA.SAY.unknown && !/appraisal|feasibility study|highest and best use/i.test(JSON.stringify([IDEA.SAY, IDEA.NOTE])));
  // Presentation: the customer never reads the calculator's own names, and every section heading states its finding.
  const idSrc = L("js/location_idea.js"), fnNames = Array.from(idSrc.matchAll(/function ([A-Za-z_]\w*)\(/g)).map((m) => m[1]);
  c("no helper in the shared names file is declared twice (a second one silently replaces the first)", new Set(fnNames).size === fnNames.length, fnNames.filter((n, i) => fnNames.indexOf(n) !== i).join(","));
  c("every business of the calculator has a name for a heading, with no code marks in it", names.every((n) => /^[A-Z][A-Za-z ,\-]+$/.test(IDEA.title(n)) && !/[\/+]/.test(IDEA.title(n))) && IDEA.title("tutorial/daycare") === "Tutorial or daycare centre" && IDEA.title("LPG") === "LPG store" && IDEA.title("A name a person wrote") === "A name a person wrote", names.filter((n) => !/^[A-Z][A-Za-z ,\-]+$/.test(IDEA.title(n))).join(","));
  const plainRep = quick(data(), best, "2026-12-26").report;
  c("every spending group and ground cover has a plain name", plainRep.people.spending.length > 5 && plainRep.people.spending.concat(plainRep.location.land_cover.map((x) => ({ group: x.name }))).every((x) => !/[\/+]/.test(IDEA.group(x.group)) && /^[A-Z]/.test(IDEA.group(x.group))) && IDEA.group("housing+utilities") === "Housing and utilities" && IDEA.group("durables") === "Appliances and furniture");
  const hd = IDEA.heads(plainRep), three = plainRep.verdict.reasons.map((x) => x.topic);
  c("each section heading of a report states its finding, from the report's own figures", /within \d+ km$|fewer here than usual$|^No business has a clear gap here$/.test(hd.biz) && /^(About )?[\d,]+ (people|houses) within 1 km, [\d,]+ (people )?within a 10-minute walk$/.test(hd.people) && /nearby|ground|slope/.test(hd.place) && hd.next === "What to do next", JSON.stringify(hd));
  c("a heading never claims a gap the figures do not show", IDEA.heads({ businesses: [{ name: "bakery", here: 4, usual: 2, usual_low: 1, usual_high: 3, radius_km: 2 }] }).biz === "No business has a clear gap here" && IDEA.heads({ businesses: [{ name: "bakery", here: 0, usual: 2, radius_km: 2 }] }).biz === "No bakery within 2 km" && IDEA.heads({}).biz === "Businesses checked at this spot");
  c("each reason names its subject, so a plain fact is not marked with a tick", three[0] === "rivals" && three[1] === "people" && ["spending", "rivals"].indexOf(three[2]) !== -1 && problems(plainRep).length === 0, three.join(","));
  const tall = at("farm"); tall.near.cover = { "built-up": 81, trees: 17, bare: 2 }; tall.near.slope_pct = 19;
  const tallRep = quick(tall, best, "2026-12-26").report, slopeHill = at("farm"); slopeHill.near.slope_pct = 19;
  const hillRep = quick(slopeHill, best, "2026-12-26").report;
  c("a steep reading in a built-up centre is left out and said to be left out; a real hill keeps it", tallRep.location.slope_pct === undefined && tallRep.checks.land_facts.some((x) => /slope is not shown/.test(x)) && !tallRep.checks.land_facts.some((x) => /is steep/.test(x)) && !/steep|slope/.test(IDEA.heads(tallRep).place) && problems(tallRep).length === 0
    && hillRep.location.slope_pct === 19 && hillRep.checks.land_facts.some((x) => /is steep/.test(x)) && /steep ground/.test(IDEA.heads(hillRep).place), IDEA.heads(tallRep).place + " | " + IDEA.heads(hillRep).place);
  const page = L("js/location_report.js");
  c("the form uses the same sorter as the report", /loadScriptOnce\("js\/location_idea\.js\?v=\d+", "ESREALTY_LR_IDEA"\)/.test(page) && /require\("\.\.\/\.\.\/js\/location_idea\.js"\)/.test(L("tools/location/quick_report.js")));
  c("each sentence of the sorter has a Filipino version on the page", Object.keys(IDEA.SAY).every((k) => page.indexOf(JSON.stringify(IDEA.SAY[k]) + ":") !== -1), Object.keys(IDEA.SAY).filter((k) => page.indexOf(JSON.stringify(IDEA.SAY[k]) + ":") === -1).join(","));
  c("the server refuses an idea that has no word in it", !logic.validateOrder({ lat: 13.826, lon: 121.003, place: {}, goal: { mode: "idea", ideas: ["123", "?"] }, lot: { area: "Under 200 sqm", road: "Main road" }, contact: { name: "Ana", email: "ana@example.com" }, consent: true }).ok);
  c("the calculator gives the location facts as data", /def near_data\(lat,lon\):/.test(loc) && /a\[1\] in \("data","full"\)/.test(loc) && /"peers_with_more_pct"/.test(loc));
  c("similar places are taken away from the pin, and the record says when none exist", /far=np\.hypot\(.*\)>5/.test(loc) && /"same_area":same/.test(loc) && data().peers.same_area === false);
  c("too few similar places nearby, or a busy centre: the whole country is asked before the report is refused", /if \(few or \(T\[c,c\]>=500 and T\[c,c\]>=2\*usual\)\) and os\.path\.exists\(COUNTRY\)/.test(loc) && /same=few and not wide/.test(loc) && fs.existsSync(PATH.join(ROOT, "data/location-snapshot/country.npz")));
  c("a town with no outline on the map is named from the nearest town centre", /town_from/.test(loc) && /type=division\//.test(loc));
  c("pools and fountains are not counted as water", /"swimming_pool","fountain"/.test(loc));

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
  /* "See first": an unpaid order that asked for a free first result. No Claude, and a teaser saved beside the report. */
  f = fake([{ ...row, look: true }]); f.deps.ai = { used: true }; t = await job.main(["--run"], f.deps);
  const lookSave = f.sql.find((q) => /report_quick_save/.test(q)) || "", lookParts = lookSave.match(/decode\('([A-Za-z0-9+/=]+)', 'base64'\)/g) || [];
  const lookUnpack = (x) => JSON.parse(Buffer.from(/'([A-Za-z0-9+/=]+)'/.exec(x)[1], "base64").toString("utf8")), tease = lookParts.length === 2 ? lookUnpack(lookParts[1]) : null, lookWhole = lookParts.length ? lookUnpack(lookParts[0]) : null;
  c("job: a free first result is saved with its teaser, and Claude is not asked", t.made === 1 && t.looks === 1 && !!tease && !f.lines.some((x) => /Claude check/.test(x)) && /free first result/.test(f.lines.join(" ")), f.lines.join(" | "));
  const lookTold = JSON.stringify(tease || {});
  c("job: the teaser holds the score, two answers and the titles of the rest, in a small space", !!tease && tease.v === 1 && tease.score === lookWhole.verdict.score && tease.open.length === 2 && tease.open.every((x) => x.a && x.level) && tease.locked.length >= 8 && tease.locked.every((x) => x.q && !x.a && !x.level) && lookTold.length < 3000, lookTold.slice(0, 300));
  c("job: no shop, competitor count or money figure of the report is in the teaser", !!tease && !(lookWhole.businesses || []).some((b) => (b.rivals || []).some((r) => r.name && lookTold.includes(r.name))) && !(lookWhole.verdict.reasons || []).some((r) => r.topic !== "people" && lookTold.includes(r.text)) && !lookTold.includes(lookWhole.verdict.sentence) && !/\u20b1/.test(lookTold));
  f = fake([row]); f.deps.ai = { used: true }; t = await job.main(["--run"], f.deps);
  c("job: a paid order still gets the Claude check and no teaser", t.made === 1 && t.looks === 0 && f.lines.some((x) => /Claude check/.test(x)) && ((f.sql.find((q) => /report_quick_save/.test(q)) || "").match(/decode\(/g) || []).length === 1, f.lines.join(" | "));
  const TEASE = require("../tools/location/look_teaser.js");
  const bestTease = TEASE.teaser(quick(data(), { ...idea, goal: { mode: "best" } }, "2026-12-26").report, { order_no: NO, goal: { mode: "best" }, lot: small });
  c("job: when the customer asked which business is best, no business name leaves before payment", bestTease.mode === "best" && bestTease.idea === "" && bestTease.ranked > 1 && !/refill|hardware|bakery|laundry|pharmac|sari/i.test(JSON.stringify(bestTease)), JSON.stringify(bestTease).slice(0, 400));
  // The browser test of the free first result shows this program's own teaser of the sample report, not a hand-made one.
  const shownTease = JSON.parse(fs.readFileSync(PATH.join(__dirname, "fixtures", "location-look-teaser.json"), "utf8")), sampleReport = JSON.parse(fs.readFileSync(PATH.join(__dirname, "..", "data", "location-snapshot", "sample-report.json"), "utf8"));
  c("the teaser of the browser test is the one cut from the sample report", JSON.stringify(shownTease) === JSON.stringify(TEASE.teaser(sampleReport, { order_no: "LR-TEST0003", goal: { mode: "best" }, lot: { tenure: "Mine", use_now: "Empty", work: "Build new", area: "200 to 500 sqm", sqm: "350", road: "Barangay road" } })));
  c("job: a report with nothing to read still gives a teaser that can be shown", (() => { const e = TEASE.teaser({}, {}); return e.v === 1 && e.score === null && e.open.length === 0 && e.counts === null; })());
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
  f = fake([row]); { const real = f.deps.run; let first = true; f.deps.run = (q) => { if (/report_quick_save/.test(q) && first) { first = false; f.sql.push(q); return Promise.reject(new Error("the query is too large")); } return real(q); }; }
  t = await job.main(["--run"], f.deps);
  const sizes = f.sql.filter((q) => /report_quick_save/.test(q)).map((q) => q.length);
  c("job: when the database will not take the pictures, the report is saved without them", t.made === 1 && t.failed === 0 && sizes.length === 2 && sizes[1] < sizes[0] - 10000, sizes.join());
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
  c("the job is handed no contact details", /returns table\(id uuid, order_no text, lat double precision, lon double precision, place jsonb, goal jsonb, lot jsonb, tries smallint, shops jsonb, checks jsonb\)/.test(mig));

  /* The shops the customer and the office spoke about (js/location_shops.js) */
  const bakery = (more) => { const f = data(), rows = f.businesses.find((x) => x.name === "bakery").rivals; return quick(f, { order_no: NO, goal: { mode: "idea", ideas: ["bakery"] }, lot: { ...small, road: "Main road", use_now: "Empty", work: "Build new", tenure: "Mine" }, place: { town: "Bauan" }, ...more(rows) }, "2026-12-27").report; };
  const word = (state, n) => (rows) => rows.slice(0, n).map((x) => ({ id: x.id, name: x.name, state })), bak = (rep) => rep.businesses.find((x) => x.name === "bakery");
  const plain = bakery(() => ({})), one = bakery((rows) => ({ shops: word("closed", 1)(rows) })), allShut = bakery((rows) => ({ shops: word("closed", 9)(rows) })), seen = bakery((rows) => ({ checks: word("open", 9)(rows).map((x) => ({ ...x, on: "2026-12-20" })) }));
  const mixed = bakery((rows) => ({ shops: [...word("closed", 1)(rows), { name: "Aling Nena Bakery", state: "new", kind: "bakery" }], checks: [{ id: rows[0].id, name: rows[0].name, state: "open", on: "2026-12-20" }] }));
  c("nothing said: the report counts the map, and says how many may have closed", bak(plain).here === 4 && bak(plain).may_close === 1 && !plain.about.shops && plain.checks.limits.some((s) => /31 cities abroad about 3 in 10/.test(s)) && plain.about.sources.some((s) => /Mapricot/.test(s.name)));
  c("a shop the customer called closed is left out of the count and the sentence says so", bak(one).here === 3 && bak(one).on_map === 4 && bak(one).gone.length === 1 && /We count 3 within 500 m, with closed ones left out/.test(one.verdict.ideas[0].why) && one.about.shops.you === 1 && one.about.quick_notes.some((s) => /what you told us about the shops/.test(s)), JSON.stringify(one.verdict.ideas));
  c("when the customer's word changes the answer, the report says it rests on it", plain.verdict.ideas[0].call === "not_backed" && allShut.verdict.ideas[0].call !== "not_backed" && /All 4 on the map within 500 m have closed/.test(allShut.verdict.ideas[0].why) && /rests on what you told us/.test(allShut.verdict.ideas[0].why));
  c("shops the office found open are marked with the day, and nothing rests on the customer's word", bak(seen).here === 4 && bak(seen).rivals.every((x) => x.ok === "us" && x.on === "2026-12-20") && bak(seen).may_close === undefined && !(seen.about.quick_notes || []).some((s) => /what you told us/.test(s)));
  c("the office's check wins, and a missing shop joins the count", bak(mixed).here === 5 && !bak(mixed).gone && bak(mixed).extra[0].name === "Aling Nena Bakery");
  c("each of them passes the checks of a published report", [plain, one, allShut, seen, mixed].every((x) => problems(x).length === 0), JSON.stringify([one, allShut, mixed].map(problems)));
  const badRow = JSON.parse(JSON.stringify(one)); bak(badRow).here = 9;
  c("a count above what the map and the added shops hold is refused", problems(badRow).some((x) => /Is more than the map/.test(x.problem)));
  let handed = null; const saw = await job.main(["--run"], { today: "2026-12-27", out: () => {}, calc: async () => data(), check: async (rep) => { handed = rep; return []; }, run: async (sql) => (/report_quick_claim/.test(sql) ? [{ id: "0a000000-0000-0000-0000-000000000001", order_no: NO, lat: 13.7925, lon: 121.0085, tries: 1, goal: { mode: "idea", ideas: ["bakery"] }, lot: small, place: { town: "Bauan" }, shops: word("closed", 1)(data().businesses.find((x) => x.name === "bakery").rivals), checks: [] }] : [{ ok: true }]) });
  c("the job hands the shops and the checks to the report", saw.made === 1 && bak(handed).here === 3);

  /* 7. A map that misses shops. In San Nicolas (Batangas) our map holds 43 places within 1 km
   * and no laundry, where Google Maps lists some. None on such a map is not a gap. */
  const SHOPS = require("../js/location_shops.js"), DEMAND = require("../js/location_demand.js"), MONEY = require("../js/location_money.js"), INFO = require("../js/location_info.js"), BRIEF = require("../js/location_brief.js");
  const NONE = ["tutorial/daycare", "hardware", "clothing/shoes"];
  const filledTo = (places) => { const d = data(); if (places != null) { d.coverage = { ...d.coverage, places_1km: places }; d.numbers.push(places); } for (const x of d.businesses) if (NONE.includes(x.name)) { x.here = 0; x.rivals = []; x.dots = ""; x.peers_with_more_pct = 90; } return d; };
  const bizRow = (x, name) => x.businesses.find((b) => b.name === name), rank = (x, name) => x.businesses.findIndex((b) => b.name === name);
  const fullMap = quick(filledTo(500), best, "2026-12-27").report, thinMap = quick(filledTo(50), best, "2026-12-27").report, oldRec = quick(filledTo(null), best, "2026-12-27").report;
  c("a town the map holds well is told as before, and so is a record made before this rule", NONE.includes(fullMap.businesses[0].name) && /best-backed business/.test(fullMap.verdict.sentence) && !/"unsure"/.test(JSON.stringify(fullMap)) && JSON.stringify(oldRec.businesses) === JSON.stringify(fullMap.businesses) && oldRec.verdict.score === fullMap.verdict.score, fullMap.verdict.sentence);
  const marked = thinMap.businesses.filter((b) => b.unsure);
  c("on a thin map none here is marked, and only where the map shows none", marked.length >= 1 && thinMap.businesses.every((b) => !!b.unsure === (b.here === 0 && b.likely == null)));
  const shown = thinMap.businesses.map((b, i) => (!b.unsure && b.here < b.usual_low ? i : -1)).filter((i) => i >= 0), blank = thinMap.businesses.map((b, i) => (b.unsure ? i : -1)).filter((i) => i >= 0);
  c("those businesses fall down the list, and one the map does show leads it", NONE.includes(fullMap.businesses[0].name) && !thinMap.businesses[0].unsure && blank[0] > 0 && NONE.every((n) => { const was = rank(fullMap, n), is = rank(thinMap, n); return was === -1 || is === -1 || is > was; }) && shown.length > 0, thinMap.businesses.map((b) => b.name + ":" + b.here).join(", "));
  c("and score lower, with less sureness", thinMap.verdict.score < fullMap.verdict.score && thinMap.verdict.confidence === "low" && /only 50, too few to be sure that a shop is not there/.test(thinMap.verdict.confidence_why));
  const every0 = filledTo(50); every0.businesses.forEach((x) => { x.here = 0; x.rivals = []; x.dots = ""; });
  const bare0 = quick(every0, best, "2026-12-27").report;
  c("where the map shows none of anything, nothing is called a gap or best backed", /^Our map misses shops here, so no business can be called a gap yet\./.test(bare0.verdict.sentence) && /misses shops here\. Check Google Maps/.test(bare0.verdict.reasons[0].text) && !/only one on the map/.test(JSON.stringify(bare0.what_if)) && /may already be open/.test(bare0.what_if[0].text), bare0.verdict.sentence);
  const asked0 = quick(every0, { ...best, goal: { mode: "idea", ideas: ["hardware store"] } }, "2026-12-27").report;
  c("an idea is never a clear yes on a map that misses shops", asked0.verdict.ideas[0].call !== "go" && /misses shops here\. Check Google Maps first\./.test(asked0.verdict.ideas[0].why), JSON.stringify(asked0.verdict.ideas));
  c("each of them passes the checks of a published report, every figure backed", [fullMap, thinMap, bare0, asked0].every((x) => problems(x).length === 0), JSON.stringify([fullMap, thinMap, bare0, asked0].map(problems)).slice(0, 300));
  const u0 = bare0.businesses.find((b) => b.unsure), i0 = MONEY.defaults(u0, small, {}), q0 = BRIEF.questions(bare0, u0, i0, small, {}).find((x) => x.id === "room");
  const nice = JSON.stringify([IDEA.gap(u0), IDEA.heads(bare0).biz, q0, DEMAND.signs(bare0, u0, i0).room, MONEY.risks(bare0, u0, i0, small).rows.find((x) => x.name === "Competitors"), INFO.ranking(bare0, 3)[0].says]);
  c("the page, the PDF, the questions, the signs and the risks say the same", IDEA.gap(u0) === "None on our map" && IDEA.heads(bare0).biz === "Our map misses shops here" && q0.level === "check" && /Check Google Maps first/.test(q0.a) && MONEY.risks(bare0, u0, i0, small).rows.find((x) => x.name === "Competitors").level === "medium" && INFO.ranking(bare0, 3)[0].says === "None on our map", nice);
  const looked = filledTo(50), one0 = looked.businesses.find((x) => x.name === "hardware");
  const added = quick(looked, { ...best, shops: [{ name: "Aling Nena Hardware", state: "new", kind: "hardware" }] }, "2026-12-27").report;
  c("a shop that somebody adds counts, and takes the mark away", one0.here === 1 && !one0.unsure && !(bizRow(added, "hardware") || {}).unsure);
  const badMark = JSON.parse(JSON.stringify(thinMap)); badMark.businesses.find((b) => b.here > 0).unsure = true;
  const badCover = JSON.parse(JSON.stringify(thinMap)); badCover.coverage.places_1km = "50";
  c("the function refuses the mark on a business that is on the map, and a broken fill figure", problems(badMark).some((x) => /unsure/.test(x.where)) && problems(badCover).some((x) => x.where === "coverage"));
  c("the line is 175 places within 1 km, and none counts for half at most below it", SHOPS.thin({ coverage: { places_1km: 174 } }) && !SHOPS.thin({ coverage: { places_1km: 175 } }) && !SHOPS.thin({}) && SHOPS.filled({ coverage: { places_1km: 500 } }) === 1 && SHOPS.filled({ coverage: { places_1km: 174 } }) < 0.5 && SHOPS.filled({ coverage: { places_1km: 0 } }) === 0);

  const ok = checks.every((x) => x.ok) && checks.length >= 40;
  console.log("\n[quick_report_node] " + checks.length + " checks");
  checks.forEach((x) => console.log("  [" + (x.ok ? "PASS" : "FAIL") + "] " + x.name + (x.ok ? "" : "  " + x.detail)));
  console.log(ok ? "ALL PASS" : "FAILURES PRESENT");
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
