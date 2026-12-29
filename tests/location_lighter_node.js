/* The lighter Location Business Report, for a spot outside the sure areas (README of report-order, "The lighter
 * report"): the country table of people (need.json), the lists of every barangay where people live (areas/), which
 * report a pin gets and its price (reportFor), the report itself (tools/location/quick_report.js on the calculator's
 * real record for Balete town, Batangas: tests/fixtures/location-full-lighter.json, from `loc.py full 14.01625
 * 121.09625`, its long map lines cut short), what the function lets through, and the words of the form. No network. */
const FS = require("fs"), PATH = require("path"), { pathToFileURL } = require("url");
const ROOT = PATH.join(__dirname, ".."), L = (p) => FS.readFileSync(PATH.join(ROOT, p), "utf8"), J = (p) => JSON.parse(L(p));
const checks = [], c = (name, ok, detail) => checks.push({ name, ok: !!ok, detail: detail == null ? "" : String(detail).slice(0, 500) });

(async () => {
  const S = require("../js/location_sure.js"), SCREEN = require("../js/location_screen.js"), INFO = require("../js/location_info.js"), WAY = require("../js/location_way.js");
  const { quick } = require("../tools/location/quick_report.js");
  const logic = await import(pathToFileURL(PATH.join(ROOT, "supabase/functions/report-order/logic.ts")).href);
  const DIR = "data/location-snapshot/", sure = J(DIR + "sure.json"), a = S.open(sure), need = J(DIR + "need.json"), index = J(DIR + "areas/index.json");
  const page = L("js/location_report.js"), loc = L("tools/location/loc.py"), surePy = L("tools/location/sure.py"), handler = L("supabase/functions/report-order/handler.ts"), office = L("js/report_orders.js");

  /* 1. The country table of people: what the shops of each kind have around them in thinly mapped places */
  const kinds = Object.entries(need.kinds);
  c("the table says its map, its line for a thin map, and holds most kinds of business", need.v === 1 && /^\d{4}-\d\d-\d\d/.test(need.release) && need.thin_under === 175 && kinds.length >= 40, kinds.length);
  c("each kind rests on a hundred shops or more, and its low line is not above its middle", kinds.every(([k, v]) => v.length === 3 && (k === "sari-sari store" || v[0] >= 100) && v[1] > 0 && v[1] <= v[2]), JSON.stringify(kinds.find(([k, v]) => !(v.length === 3 && (k === "sari-sari store" || v[0] >= 100) && v[1] > 0 && v[1] <= v[2]))));
  c("a sari-sari store keeps the country's one for every 87 people", JSON.stringify(need.kinds["sari-sari store"]) === "[0,87,87]" && /ONE_FOR=87/.test(loc));
  c("the three programs agree on what a thin map is", /THIN=175/.test(loc) && /ENOUGH\s*=\s*175/.test(surePy) && /NEED_FROM\s*=\s*100/.test(surePy), (surePy.match(/ENOUGH\s*=\s*\d+/) || [""])[0]);
  c("the calculator reads the table where the map is thin, and writes the country's figures into every record", /thin=needs if out\["coverage"\]\["places_1km"\]<THIN else None/.test(loc) && /"country_low":rounded\(needs\[b\]\[1\]\),"country_typical":rounded\(needs\[b\]\[2\]\)/.test(loc) && /out\["coverage"\]\["thin_rule"\]=True/.test(loc));
  // The calculator hands its reader of the map (`table`) to scene.py; a local of that name once took its place, and every record lost what brings people there.
  c("the country's figures do not take the name of the map reader that the scene is handed", !/^\s+table\s*=/m.test(loc) && /scene\.scene\([^\n]*,table,homes,/.test(loc) && !(J("tests/fixtures/location-full-lighter.json").scene.missing || []).length && !!J("tests/fixtures/location-full-lighter.json").scene.drivers);
  c("a thin shop map alone no longer stops the calculator: those two rules are told apart from the refund rules", /out\["refund"\]=bad/.test(loc) && /if light: out\["light"\]=light/.test(loc) && (loc.match(/light\.append\(/g) || []).length === 2, (loc.match(/light\.append\(/g) || []).length);

  /* 2. The lists of every barangay where people live */
  const files = FS.readdirSync(PATH.join(ROOT, DIR, "areas")).filter((f) => f !== "index.json"), rows = [], bad = [];
  let bytes = 0, biggest = 0;
  for (const [name, slug, n, full] of index.provinces) {
    const raw = L(DIR + "areas/" + slug + ".json"), d = JSON.parse(raw); bytes += raw.length; biggest = Math.max(biggest, raw.length);
    let count = 0, fullHere = 0;
    if (d.province !== name || d.v !== 1) bad.push("name " + slug);
    d.towns.forEach(([town, all]) => all.forEach((b) => { count++; if (b[6] > 0) fullHere++; rows.push({ province: name, town, b }); }));
    if (count !== n || fullHere !== full) bad.push("count " + slug);
  }
  c("the index names every province file, with its counts", index.v === 1 && files.length === index.provinces.length && !bad.length && index.kinds >= 30 && index.release === need.release, bad.slice(0, 3).join() + " " + files.length + "/" + index.provinces.length);
  c("the lists are light enough for a phone: one small file a province", bytes < 2600000 && biggest < 200000 && L(DIR + "areas/index.json").length < 8000, bytes + " " + biggest);
  c("most of the country is on them", rows.length > 35000 && index.provinces.length >= 80, rows.length);
  const shape = (x) => x.b.length === 7 && typeof x.b[0] === "string" && x.b[0] && x.b[1] > 4.2 && x.b[1] < 21.3 && x.b[2] > 116.5 && x.b[2] < 127.2 && x.b[3] > 0 && Number.isInteger(x.b[4]) && Number.isInteger(x.b[5]) && x.b[4] >= 0 && x.b[5] >= 0 && x.b[4] + x.b[5] <= index.kinds && [0, 1, 2].includes(x.b[6]);
  c("every row has a name, a pin inside the country, people, and the kinds with enough of them", rows.every(shape), JSON.stringify(rows.find((x) => !shape(x))));
  c("names read as people say them, and none is on a town's list twice", rows.every((x) => ![x.province, x.town, x.b[0]].some((n) => /^City of|\(Pob\.?\)|\(Not a Province\)|\s{2}|[<>]/.test(n))) && new Set(rows.map((x) => [x.province, x.town, x.b[0]].join("|"))).size === rows.length, rows.length - new Set(rows.map((x) => [x.province, x.town, x.b[0]].join("|"))).size);
  c("provinces, towns and barangays stand in order", index.provinces.map((p) => p[0]).join("|") === index.provinces.map((p) => p[0]).sort().join("|") && index.provinces.every(([, slug]) => { const t = J(DIR + "areas/" + slug + ".json").towns.map((x) => x[0]); return t.join("|") === t.slice().sort().join("|"); }));
  // The sure list and these lists are one list seen twice.
  const by = new Map(rows.map((x) => [[x.province, x.town, x.b[0]].join("|"), x.b])); let off = 0, sureN = 0;
  sure.towns.forEach(([province, town, all]) => all.forEach((b) => { sureN++; const w = by.get([province, town, b[0]].join("|")); if (!w || w[6] !== (b[4] === 1 ? 1 : 2) || w[1] !== b[1] || w[2] !== b[2]) off++; }));
  c("every barangay of the sure list is there, marked for the full report, with the same pin", off === 0 && sureN === rows.filter((x) => x.b[6] > 0).length, off + " of " + sureN);
  const lite = rows.filter((x) => x.b[6] === 0), onSure = lite.filter((x) => S.at(a, x.b[1], x.b[2])).length;
  c("a barangay marked for the lighter report starts at a spot outside the sure areas, but for a few at a border", onSure < lite.length / 100, onSure + " of " + lite.length);
  c("the monthly job writes both with the sure list, and commits the folder", /need\.json/.test(surePy) && /index\.json/.test(surePy) && /git add data\/location-snapshot/.test(L(".github/workflows/location-snapshot.yml")) && /location_lighter_node/.test(L(".github/workflows/location-snapshot.yml")));

  /* 3. Which report a pin gets, and its price */
  const on = { lighter: true, priceCentavos: 99900, lightPriceCentavos: 49900, homePriceCentavos: 39900, homeLightPriceCentavos: 29900 }, offS = { ...on, lighter: false }, chosen = { province: "Batangas", town: "Balete", barangay: "Poblacion", report: "full", junk: "x" };
  const at = [13.79, 121.0], cavite = { ...chosen, province: "Cavite", town: "Alfonso" }, inSure = logic.reportFor({ barangay: "Aplaya", town: "Bauan", province: "Cavite" }, chosen, on, ...at), out = logic.reportFor(null, cavite, on, ...at);
  c("Batangas has its own two prices", logic.reportFor({ barangay: "Aplaya", town: "Bauan", province: "Batangas" }, chosen, on, ...at).price === 39900 && logic.reportFor(null, chosen, on, ...at).price === 29900 && /home_price_centavos: s\.homePriceCentavos/.test(handler) && /f\("homePrice", "Full report in Batangas, pesos"/.test(office) && /f\("homeLightPrice", "Lighter report in Batangas, pesos"/.test(office));
  c("a pin on the sure list gets the full report at its price, whatever was chosen", inSure.tier === "full" && inSure.price === 99900 && inSure.place.barangay === "Aplaya" && inSure.place.report === undefined);
  c("any other pin gets the lighter report at its own price, marked on the order's place", out.tier === "lighter" && out.price === 49900 && out.place.report === "lighter" && out.place.barangay === "Poblacion" && out.place.junk === undefined, JSON.stringify(out));
  c("switched off, or with no barangay chosen, no report is sold there", logic.reportFor(null, chosen, offS, ...at) === null && logic.reportFor(null, { province: "Batangas", town: "Balete" }, on, ...at) === null && logic.reportFor(null, null, on, ...at) === null);
  c("a customer cannot mark the place themselves", logic.cleanPlace({ town: "Balete", report: "lighter" }).report === undefined && logic.DEFAULT_LIGHT_PRICE_CENTAVOS === 49900);
  c("the function keeps the switch off until the owner turns it on, and never charges the wrong price", /lighter: v\.lighter === true/.test(handler) && /light_price_centavos: s\.lightPriceCentavos/.test(handler) && /seen !== price\) \|\| \(body\.report_seen != null && body\.report_seen !== covered\.tier\)\) return json\(\{ error: "The price has changed[^"]*", price_centavos: price, report: covered\.tier \}, 409\)/.test(handler) && /price_centavos: price, \.\.\.v\.order/.test(handler));
  c("a paid pin cannot move from one report's area into the other's", /covered\.tier !== was/.test(handler) && /your order is for the lighter one/.test(handler));
  c("a paid lighter order keeps its one pin change when the switch has been turned off since", /s = was === "lighter" \? \{ \.\.\.now, lighter: true \} : now/.test(handler) && /function lighterOn\(\) \{ return !!\(config && config\.lighter\) \|\| \(!!swap && !!order && \(order\.place \|\| \{\}\)\.report === "lighter"\); \}/.test(page));
  c("the back office has the switch and the second price", /id="ro-lighter"/.test(office) && /f\("lightPrice", "Lighter report elsewhere, pesos"/.test(office) && /lighter: get\("lighter"\) === true, lightPriceCentavos: light/.test(office) && /Lighter report \(outside the sure areas\)/.test(office));

  /* 4. The report */
  const NO = "LR-TESTQ234", rec = () => J("tests/fixtures/location-full-lighter.json"), lot = { area: "200 to 500 sqm", sqm: "350", frontage: "12", road: "Barangay road", position: "Middle of the block" };
  const place = { barangay: "Poblacion", town: "Balete", province: "Batangas", report: "lighter" };
  const order = (ideas, p) => ({ order_no: NO, goal: ideas ? { mode: "idea", ideas } : { mode: "best", ideas: [] }, lot, place: p || place });
  const problems = (r) => [...logic.validateReport(r, NO), ...logic.numberGuard(r)];
  const d0 = rec(), q = quick(rec(), order(), "2026-12-28"), r = q.report || { verdict: {}, about: {}, businesses: [], checks: {} };
  c("the record is of a thin spot: few places on the map, the country's figures in use, no refund rule", d0.coverage.places_1km < 175 && d0.coverage.thin_rule === true && !(d0.refund || []).length && d0.businesses.filter((b) => b.country_typical > 0).length >= 30, d0.coverage.places_1km);
  c("a lighter report is made, and passes every check a published report must pass", !q.skip && problems(r).length === 0, q.skip || JSON.stringify(problems(r).slice(0, 3)));
  c("it carries no score, says it is the lighter report, and is never more than less sure", r.verdict.score === undefined && r.verdict.score_parts === undefined && r.about.tier === "lighter" && r.verdict.confidence === "low" && /lighter report/.test(r.verdict.confidence_why));
  const g = r.verdict.groups || { enough: [], low: [], few: [] }, all = g.enough.concat(g.low, g.few);
  c("every micro business stands in one of three groups: enough people, on the low side, too few", g.enough.length >= 3 && all.length >= 25 && new Set(all).size === all.length && g.enough[0] === "sari-sari store", [g.enough.length, g.low.length, g.few.length].join());
  c("the answer speaks of people, and counts the groups right", new RegExp("^Enough people live within a walk of this spot for " + g.enough.length + " kinds of small business").test(r.verdict.sentence) && (!g.low.length || r.verdict.sentence.includes("low side for " + g.low.length + " more")), r.verdict.sentence);
  const sheet = r.count_sheet || [], byName = (n) => r.businesses.find((b) => b.name === n) || {};
  c("the count sheet lists every kind with enough people or nearly, the walk, the people and what is known of the shops", sheet.length === g.enough.length + g.low.length && sheet.every((x) => x.radius_km > 0 && x.radius_km <= 1 && x.people_here >= 0 && x.people_typical > 0 && ["list", "likely", "map", "none"].includes(x.from)) && sheet.find((x) => x.name === "sari-sari store").from === "likely" && sheet.find((x) => x.name === "pharmacy").from === "list", sheet.length);
  c("a level on the sheet is the same level the page works out", sheet.every((x) => { const b = d0.businesses.find((y) => y.name === x.name), e = WAY.enough(r, Object.assign({}, b, { people_low: x.name === "sari-sari store" ? b.people_low : b.country_low, people_typical: x.people_typical })); return e && e.level === x.level; }));
  const loose = r.businesses.filter((b) => b.loose), text = JSON.stringify([r.verdict, r.businesses.map((b) => b.note), r.checks]);
  c("shops are shown as the map has them and compared with nothing, but for the kinds on a licence list", loose.length >= 3 && !byName("pharmacy").loose && !byName("sari-sari store").loose && loose.every((b) => !/Similar places/.test(b.note)), loose.length);
  c("it names no gap and no best business", !/\bgap\b|best business|better backed|out of 100/i.test(text.replace(/names no gap and gives no score/g, "")), (text.match(/[^.]*(\bgap\b|best business|better backed)[^.]*/i) || [""])[0]);
  c("the limits say what was left out, and the checklist starts with the count sheet", r.checks.limits.some((x) => /lighter report/.test(x) && /no score/.test(x)) && /count sheet/.test(r.checks.visit_checklist[0]) && /count sheet/.test(r.checks.next_step), r.checks.next_step);
  // The country's figures, not the region's, set the bar.
  const high = rec(); high.businesses.forEach((b) => { if (b.country_typical > 0) { b.people_low = 900000; b.people_typical = 990000; } });
  c("the bar is the country's thinly mapped places, also where the region's own figures are higher", JSON.stringify(quick(high, order(), "2026-12-28").report.verdict.groups) === JSON.stringify(g));
  const bare = rec(); bare.businesses.forEach((b) => { delete b.country_low; delete b.country_typical; });
  c("an older record without those figures still gives a report", !quick(bare, order(), "2026-12-28").skip);
  // The customer's own idea.
  const idea = (name) => { const o = quick(rec(), order([name]), "2026-12-28"); return o.skip ? { skip: o.skip, v: {}, i: {} } : { r: o.report, v: o.report.verdict, i: (o.report.verdict.ideas || [])[0] || {}, p: problems(o.report) }; };
  const stand = idea("fruit and vegetable stand"), hard = idea("hardware"), drug = idea("pharmacy");
  c("an idea with enough people is worth a test, and the reader is told to count the shops", stand.i.call === "test" && /has enough people within a walk/.test(stand.v.sentence) && /count them on foot/.test(stand.v.sentence) && !stand.p.length, stand.v.sentence + " " + JSON.stringify(stand.p));
  c("an idea with people on the low side says so", /on the low side for a hardware store/.test(hard.v.sentence) && hard.i.call === "test" && !hard.p.length, hard.v.sentence);
  c("a drugstore is still counted from the licence list, and too many of them still says no", drug.i.call === "not_backed" && /Licence records/.test(drug.i.why) && /not backed by the figures/.test(drug.v.sentence) && !drug.p.length, drug.v.sentence + " | " + drug.i.why);
  const few = rec(); Object.keys(few.people).forEach((k) => { few.people[k] = Math.round(few.people[k] / 40); }); Object.keys(few.roof_check).forEach((k) => { few.roof_check[k] = Math.round(few.roof_check[k] / 40); });
  const fq = quick(few, order(["bakery"]), "2026-12-28"), fv = (fq.report || { verdict: {} }).verdict;
  c("with a fortieth of the people a bakery has too few, and the answer is no", !fq.skip && /too few people within a walk/.test(fv.sentence) && fv.ideas[0].call === "not_backed", fq.skip || fv.sentence);
  // The two reports stay apart.
  const fullOrder = order(null, { barangay: "Poblacion", town: "Balete", province: "Batangas" }), marked = rec(); marked.light = ["Map coverage is under half of what similar places show"];
  c("a full order on a record the shop map cannot carry is still handed to a person", /too thin for an automatic report/.test(quick(marked, fullOrder, "2026-12-28").skip || "") && !quick(marked, order(), "2026-12-28").skip);
  const full = quick(rec(), fullOrder, "2026-12-28").report;
  c("a full order keeps its score and has none of the lighter parts", full.verdict.score >= 0 && full.verdict.score_parts.length === 4 && full.about.tier === undefined && full.verdict.groups === undefined && full.count_sheet === undefined && !full.businesses.some((b) => b.loose));
  // The report the browser test shows (tests/location_report_lighter_e2e.js) is this program's own, not a hand-made one.
  const shown = quick(rec(), { order_no: "LR-TEST0002", goal: { mode: "best", ideas: [] }, lot: Object.assign({ tenure: "Mine", use_now: "Empty", work: "Build new" }, lot), place }, "2026-12-28").report;
  c("the lighter report of the browser test is the quick report of this record", JSON.stringify(shown) === JSON.stringify(J("tests/fixtures/location-report-lighter.json")) && /location_report_lighter_e2e/.test(L(".github/workflows/tests.yml")));
  const stopped = rec(); stopped.refund = ["No road or path is on the map within 1.5 km of the pin"];
  c("a refund rule stops the lighter report too", /No road or path/.test(quick(stopped, order(), "2026-12-28").skip || ""));

  /* 5. What the function lets through */
  const copy = (x) => JSON.parse(JSON.stringify(x)), says = (rep, re) => logic.validateReport(rep, NO).some((p) => re.test(p.where + " " + p.problem));
  const withScore = copy(r); withScore.verdict.score = 61; const noGroups = copy(r); delete noGroups.verdict.groups; const sure2 = copy(r); sure2.verdict.confidence = "medium";
  c("a lighter report with a score, without its groups, or that calls itself sure is refused", says(withScore, /no score/) && says(noGroups, /verdict\.groups/) && says(sure2, /confidence/));
  const fGroups = copy(full); fGroups.verdict.groups = g; const fSheet = copy(full); fSheet.count_sheet = sheet; const fLoose = copy(full); fLoose.businesses[0].loose = true; const fTier = copy(full); fTier.about.tier = "light";
  c("a full report with groups, a count sheet, a loose row or an unknown kind of report is refused", says(fGroups, /groups/) && says(fSheet, /count_sheet/) && says(fLoose, /loose/) && says(fTier, /about\.tier/));
  const badSheet = copy(r); badSheet.count_sheet[0].from = "guess";
  c("a count sheet row that does not say where its count comes from is refused", says(badSheet, /count_sheet/));

  /* 6. The page's pictures read the same record */
  const rank = INFO.ranking(r, 3);
  c("the ranking shows people, not shops: who lives within the walk against what one shop usually has", rank.length >= 3 && rank.every((x) => x.fill > 0 && x.fill <= 1 && /people within /.test(x.says) && / people, usual /.test(x.short)) && /one store for every 87/.test(rank[0].says), JSON.stringify(rank[0]));
  const lo = r.businesses.find((b) => b.loose), room = INFO.panels ? null : null; void room; void lo;
  c("the full report's ranking still shows the shops", INFO.ranking(full, 3).every((x) => x.fill === null && !x.short && !/people within/.test(x.says)));

  /* 7. Before paying: the check, and the words of the form */
  const formOk = { lat: 14.01, lon: 121.09, pinBy: "map", lot: { tenure: "Mine", use_now: "Empty", work: "Build new", area: "200 to 500 sqm", road: "Barangay road" }, mode: "best", ideas: [] };
  // A sheet of 34 rows once left its heading alone on a page and went to the next one.
  c("the count sheet in the PDF measures itself first, so its heading and rows share a page", /table\(cols, rows, opt, "height"\) \+ over/.test(L("js/location_report_pdf.js")) && /if \(fits\) need\(fits\)/.test(L("js/location_report_pdf.js")));
  const sum = (env) => SCREEN.sum(SCREEN.check(formOk, Object.assign({ past: [], now: 1 }, env)));
  c("outside the sure areas an order is stopped, unless the lighter report is sold there", sum({ sure: false }).stop.some((x) => x.k === "pin") && !sum({ sure: false, light: true }).stop.length);
  c("the customer ticks that they know it is the lighter report, and the order carries the tick", sum({ sure: false, light: true }).warn.some((x) => x.k === "light" && /lighter report/.test(x.say)) && !sum({ sure: true, light: false }).warn.some((x) => x.k === "light") && logic.cleanNoted(["light"]).join() === "light");
  c("the form reads the wide lists only while the lighter report is on sale", /WIDE_URL = "data\/location-snapshot\/areas\/"/.test(page) && /function lighterOn\(\) \{ return !!\(config && config\.lighter\)/.test(page) && /function wideOn\(\) \{ return lighterOn\(\) && wide\.state === "ready"; \}/.test(page) && /if \(!wideOn\(\)\) return areas \? SURE\.towns\(areas, province\) : \[\];/.test(page));
  c("the price shown, the price sent and the pin's report are one thing", /function priceText\(\) \{ return peso\(config \? priceNow\(\) : 99900\); \}/.test(page) && /price_seen: priceNow\(\)/.test(page) && /function priceKey\(\) \{ var k = \(lightNow\(\) \? "light_" : ""\) \+ "price_centavos"; return isHome\(form\.place\) && config\["home_" \+ k\] \? "home_" \+ k : k; \}/.test(page) && /price_seen: priceNow\(\), report_seen: lightNow\(\) \? "lighter" : "full"/.test(page));
  c("a pin stays within reach of the barangay it is named after, and a paid order's own spot is known without a list", /var REACH = 5000;/.test(page) && /<= REACH\) return \{ barangay: b\[0\]/.test(page) && /o\.report === "lighter" && o\.barangay \?/.test(page));
  const fil = ["In the lighter report", "Full report", "Lighter report", "Full report, {price}", "Lighter report, {price}", "Location Business Report, lighter", "Grey: lighter report",
    "Every barangay where people live is on the list. Where our map knows the shops well you get the full report, elsewhere the lighter one.",
    "The full report covers only part of {place}, and the pin starts there. Move the map a little until it sits on the exact spot. In the grey you get the lighter report.",
    "We put the pin where most people of {place} live. Move the map until it sits on the exact spot.", "This spot is too far from the barangay you chose. Choose its own barangay from the list.",
    "That spot is far from the barangay you chose. Choose its own barangay from the list first.", "Choose the barangay from the list first.",
    "This spot gets the lighter report, and your order is for the full one. Move the pin out of the grey.", "This spot gets the full report, and your order is for the lighter one. Move the pin into the grey, nearer the first spot.", "The new spot has another price. Choose a spot in the same province as the first one.", "{home} in Batangas. {price} for a full report anywhere else in the country.",
    "This spot gets the lighter report, at {price}. Press Pay to go on.", "This spot gets the full report, at {price}. Press Pay to go on.", "people within 1 km of where most of {place} lives",
    "kind of small business with enough people there", "kinds of small business with enough people there", "One more is on the low side.", "{n} more are on the low side.", "Our map of shops is thin here",
    "So this spot gets the lighter report. It sorts businesses by the people who live within a walk, and it does not compare the shops nearby.", "Counted where most of the barangay lives. Your report counts from your pin.",
    "Businesses sorted by the people nearby", "A count sheet for the shops, to fill in on foot", "Your own idea, held against the people nearby",
    "Left out: a score, a best business, and a comparison of the shops nearby. Our map of shops is too thin here for those.",
    "This spot gets the lighter report. It sorts businesses by the people nearby and does not compare the shops.", "Full refund if no report can be made for this spot or the report is late."];
  const said = (s) => page.split('"' + s + '"').length - 1, missing = fil.filter((s) => !page.includes('"' + s + '": "'));
  c("every sentence of the lighter form is there in Filipino", !missing.length, missing.join(" | "));
  c("and each of them is used by the form or its check", fil.every((s) => said(s) >= 2 || L("js/location_screen.js").includes('"' + s + '"')), fil.filter((s) => said(s) < 2 && !L("js/location_screen.js").includes('"' + s + '"')).join(" | "));
  c("the report page never claims an appraisal, a feasibility study or a best use in its lighter words", !/highest and best|feasibility study\b(?! or legal)|appraisal(?!, a feasibility)/i.test(fil.join(" ")));

  const ok = checks.every((x) => x.ok) && checks.length >= 45;
  console.log("\n[location_lighter_node] " + checks.length + " checks");
  checks.forEach((x) => console.log("  [" + (x.ok ? "PASS" : "FAIL") + "] " + x.name + (x.ok ? "" : "  " + x.detail)));
  console.log(ok ? "ALL PASS" : "FAILURES PRESENT");
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
