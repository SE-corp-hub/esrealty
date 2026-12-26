#!/usr/bin/env node
/* The quick Location Business Report: written by rule from the calculator's figures a few minutes
 * after a customer pays, with no person in the loop. The order page shows it marked "not yet
 * checked" until the report a person checked replaces it.
 *
 *   python tools/location/loc.py full 13.826 121.003 > full.json
 *   node tools/location/quick_report.js full.json order.json > report.json
 *
 * order.json holds what the customer told us: { order_no, goal, lot, place }.
 *
 * Every sentence is filled from figures in the record, so the report passes the same checks as a
 * published one (supabase/functions/report-order/logic.ts). Nothing here judges: a business ranks
 * by the share of similar places that have more of it than this spot, and that share is weighed
 * down when the business depends on things the figures do not see (passing traffic, visitors).
 * When the figures are too thin to say anything, quick() answers { skip } and a person decides. */
"use strict";
const fs = require("fs");
const { draft, entry } = require("./draft_report.js");

// How each business of the calculator is named in a sentence.
const NOUN = {
  "sari-sari store": "a sari-sari store", "convenience/minimart": "a convenience store or minimart", "grocery/supermarket": "a grocery", "meat/frozen/rice": "a meat, frozen goods or rice store",
  "water refilling": "a water refilling station", "bakery": "a bakery", "LPG": "an LPG store", "laundry": "a laundry shop", "pharmacy": "a pharmacy", "salon/barber": "a salon or barber shop",
  "printing/computer": "a printing or computer shop", "tutorial/daycare": "a tutorial or daycare centre", "dorm/apartment": "an apartment or boarding house", "eatery/restaurant": "an eatery",
  "coffee shop": "a coffee shop", "milk tea/drinks": "a milk tea or drinks shop", "bar/nightlife": "a bar", "clothing/shoes": "a clothing or shoe store", "phones/electronics": "a phone and gadget store",
  "furniture/appliances": "a furniture or appliance store", "hardware": "a hardware store", "bank/lending/pawnshop": "a pawnshop or lending office", "courier/cargo": "a courier or cargo branch",
  "dental clinic": "a dental clinic", "medical clinic/lab": "a medical clinic or laboratory", "optical": "an optical shop", "gym": "a gym", "spa/massage": "a spa or massage shop", "pet shop/vet": "a pet shop or vet clinic",
  "private school": "a private school", "car/motorcycle dealer": "a car or motorcycle dealer", "gas station": "a gas station", "car wash": "a car wash", "auto/motor repair": "a car or motorcycle repair shop",
  "auto/motor parts": "a car or motorcycle parts store", "private pool/resort": "a private pool or resort", "hotel/inn": "a hotel or inn", "vacation rental/campsite": "a vacation rental or campsite",
  "events place": "an events place", "sports court/field": "a sports court", "amusement/attraction": "an amusement place", "hospital": "a hospital", "funeral/memorial": "a funeral home or memorial park",
  "farm/agri-tourism": "a farm that takes visitors", "plant nursery/garden": "a plant nursery", "storage/warehouse": "a storage space or warehouse", "agri supply/feeds": "an agri supply or feeds store",
  "factory/manufacturing": "a small factory", "construction/contractor": "a construction or contractor office", "subdivision/real estate office": "a real estate office",
};
const noun = (name) => NOUN[name] || "a " + String(name).replace(/\//g, " or ");
const bare = (name) => noun(name).replace(/^an? /, "");
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// The customer's own words for an idea, matched to a business of the calculator. First match wins.
const IDEA_WORDS = [
  ["car wash", /car ?wash/], ["gas station", /gas(oline)? ?station|fuel station/], ["water refilling", /water|tubig|refill/], ["milk tea/drinks", /milk ?tea|boba|juice|shake/],
  ["coffee shop", /coffee|cafe|caf\u00e9|kape/], ["convenience/minimart", /sari|tindahan|mini ?(mart|grocery)|convenience/], ["grocery/supermarket", /grocery|supermarket/],
  ["meat/frozen/rice", /meat|frozen|bigas|rice/], ["bakery", /bak(e|ery)|panaderia|bread|tinapay/], ["LPG", /\blpg\b|gasul/], ["laundry", /laund|labada/], ["pharmacy", /pharma|botika|drug ?store/],
  ["salon/barber", /salon|barber|parlor|nail/], ["printing/computer", /print|computer|piso ?net|internet caf/], ["tutorial/daycare", /tutor|day ?care|review cent/],
  ["dorm/apartment", /dorm|apartment|boarding|bed ?space|paupahan|for rent/], ["bar/nightlife", /\bbar\b|ktv|videoke|karaoke|\bpub\b/], ["eatery/restaurant", /eatery|carinderia|karinderya|restaurant|resto|lomi|grill|kainan|barbecue|bbq|food/],
  ["clothing/shoes", /cloth|ukay|boutique|shoes|apparel/], ["phones/electronics", /phone|gadget|electronic/], ["furniture/appliances", /furniture|appliance/], ["hardware", /hardware|construction suppl/],
  ["bank/lending/pawnshop", /pawn|lending|remit|\bbank\b/], ["courier/cargo", /courier|cargo|parcel|j&t|\blbc\b/], ["dental clinic", /dent/], ["optical", /optical|eye/], ["medical clinic/lab", /clinic|laborator|diagnostic|lying/],
  ["gym", /\bgym\b|fitness/], ["spa/massage", /\bspa\b|massage/], ["pet shop/vet", /\bpets?\b|\bvet|groom/], ["private school", /school|academy/], ["auto/motor parts", /parts|auto supply/],
  ["auto/motor repair", /repair|vulcaniz|talyer|mechanic/], ["car/motorcycle dealer", /dealer/], ["events place", /event|venue|pavilion|function hall/], ["private pool/resort", /resort|pool/],
  ["hotel/inn", /hotel|\binn\b|pension|lodge/], ["vacation rental/campsite", /airbnb|staycation|glamping|camp/], ["sports court/field", /court|badminton|pickleball|futsal|basketball/],
  ["amusement/attraction", /amusement|playground|theme park/], ["hospital", /hospital/], ["funeral/memorial", /funeral|memorial/], ["plant nursery/garden", /nursery|garden|plants/],
  ["farm/agri-tourism", /farm/], ["storage/warehouse", /storage|warehouse|bodega/], ["agri supply/feeds", /agri|feeds|poultry suppl/], ["factory/manufacturing", /factory|manufactur/],
  ["construction/contractor", /contractor|construction/], ["subdivision/real estate office", /subdivision|real estate|realty/],
];
function matchIdea(text) {
  const t = String(text || "").toLowerCase();
  const hit = IDEA_WORDS.find((x) => x[1].test(t));
  return hit ? hit[0] : "";
}

const GROUP = { "housing+utilities": "housing and utilities", "phone+internet": "phone and internet", "alcohol+tobacco": "alcohol and tobacco", "hotels+resorts": "hotels and resorts" };
const SIDE = { N: "north", NE: "north-east", E: "east", SE: "south-east", S: "south", SW: "south-west", W: "west", NW: "north-west" };
const ROAD = { motorway: "Expressway", trunk: "Main road", primary: "Main road", secondary: "Main road", tertiary: "Local main road", residential: "Residential street", living_street: "Residential street", unclassified: "Small road", service: "Service road" };
const THROUGH = ["trunk", "primary", "secondary", "tertiary"];
const KIND_NOTE = {
  "neighbourhood": "It serves the houses around it, so a street inside the neighbourhood is enough.",
  "town centre": "It needs people walking past, such as near a market, a school gate or a terminal.",
  "roadside": "It needs a lot on a through road, where vehicles can pull over.",
  "destination": "Buyers travel for it, so the road and the parking matter more than the houses nearby.",
  "land-based": "It needs land more than a shop front.",
  "business buyers": "It sells to other businesses, so the firms nearby matter more than the houses.",
};
const NEXT = {
  "neighbourhood": "Walk the streets around the lot and count the shops that already sell this. Then ask three households where they buy it now.",
  "town centre": "Stand at the lot at 7 AM and at 5 PM and count the people who walk past. This business needs that walk-by traffic.",
  "roadside": "Count the vehicles that pass the lot in ten minutes at 7 AM and at 5 PM, and check that they can pull over safely.",
  "destination": "Ask two businesses of this kind nearby where their customers come from, and how full they are on weekdays.",
};
const nf = (n) => Math.round(n).toLocaleString("en-US");
const money = (v) => (v >= 1e6 ? "\u20b1" + (v / 1e6).toFixed(1) + " million" : "\u20b1" + nf(v));
const inTen = (pct) => Math.max(1, Math.min(9, Math.round(pct / 10)));
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

// What the lot allows, from the customer's answers and the roads on the map.
function lotFit(lot, near) {
  const road = lot.road || "", size = lot.area || "";
  const mapThrough = (near.roads || []).some((r) => THROUGH.indexOf(r.class) !== -1 && r.m <= 60);
  const onMain = road === "Main road" || ((!road || road === "I don't know") && mapThrough);
  const small = size === "Under 200 sqm" || size === "200 to 500 sqm";
  return { onMain, small, mapThrough, weight: { "neighbourhood": 1, "town centre": onMain ? 1 : 0.5, "roadside": onMain ? 1 : 0, "destination": small ? 0 : 0.5, "land-based": small ? 0 : 0.5, "business buyers": small ? 0 : 0.5 } };
}

function accessPoints(lot, near) {
  let pts = 4;
  for (const r of near.roads || []) {
    const cls = THROUGH.indexOf(r.class) !== -1 ? (r.class === "tertiary" ? 22 : 25) : r.class === "motorway" ? 10 : r.class === "service" ? 10 : 15;
    const reach = r.m <= 30 ? 1 : r.m <= 100 ? 0.85 : r.m <= 250 ? 0.7 : 0.6;
    pts = Math.max(pts, cls * reach);
  }
  // The customer stands on the lot; the pin can be a few metres off and small roads are often unmapped.
  if (lot.road === "Main road") pts = Math.max(pts, 20);
  else if (lot.road === "Barangay road") pts = Math.max(pts, 14);
  else if (lot.road === "Narrow street or alley") pts = Math.min(pts, 10);
  else if (lot.road === "No road yet") pts = Math.min(pts, 5);
  return Math.round(pts);
}

function quick(d, order, today) {
  order = order || {};
  const lot = order.lot || {}, goal = order.goal || {}, near = d.near || {};
  if ((d.refund || []).length) return { skip: "The data is too thin for an automatic report: " + d.refund.join("; ") };
  const r = draft(d, order.order_no, today);
  if (!r.place.town) r.place.town = (order.place || {}).town || "";
  if (!r.place.barangay) r.place.barangay = (order.place || {}).barangay || "";
  if (!r.place.province) r.place.province = (order.place || {}).province || "";
  if (!r.place.town) return { skip: "The town of this pin is not on the map" };
  if (r.people.rings.length < 2) return { skip: "No people figures for this pin" };

  const fit = lotFit(lot, near), all = d.businesses || [], notes = [];
  const more = (b) => Number(b.peers_with_more_pct) || 0;
  const score = (b) => more(b) * (fit.weight[b.kind] != null ? fit.weight[b.kind] : 0.5);
  const open = all.filter((b) => b.usual >= 0.5 && b.here < b.usual && more(b) >= 35);
  const ranked = open.filter((b) => score(b) > 0).sort((a, b) => score(b) - score(a) || (b.spending_month || 0) - (a.spending_month || 0)).slice(0, 8);
  if (!ranked.length) return { skip: "No business stands out on the figures here" };
  const left = open.filter((b) => score(b) === 0);
  const needRoad = left.filter((b) => b.kind === "roadside").slice(0, 3).map((b) => bare(b.name));
  const needLand = left.filter((b) => b.kind === "destination" || b.kind === "land-based").slice(0, 3).map((b) => bare(b.name));
  if (needRoad.length) notes.push("Left out because they need a lot on a through road: " + needRoad.join(", ") + ".");
  if (needLand.length) notes.push("Left out because they need a bigger lot: " + needLand.join(", ") + ".");

  const gapLine = (b) => (b.here === 0 ? "None is on the map within " + b.radius_km + " km" : "The map shows " + nf(b.here) + " within " + b.radius_km + " km") + ", and about " + inTen(more(b)) + " in 10 similar places have more.";
  r.businesses = ranked.map((b) => entry(b, gapLine(b) + (KIND_NOTE[b.kind] ? " " + KIND_NOTE[b.kind] : "")));

  // The customer's own ideas, each against the same figures.
  const ideas = [];
  for (const text of (goal.mode === "idea" ? goal.ideas || [] : []).slice(0, 2)) {
    const key = matchIdea(text), b = key && all.find((x) => x.name === key);
    if (!b || !(b.usual > 0 || b.here > 0)) { notes.push("Your idea \u201c" + String(text).slice(0, 80) + "\u201d needs a person to check it. It will be in the checked report."); continue; }
    const call = b.here > b.usual_high || more(b) < 30 ? "not_backed" : more(b) >= 60 && score(b) > 0 ? "go" : "test";
    ideas.push({ name: String(text).slice(0, 80), call, key,
      why: (b.here === 0 ? "None is on the map within " + b.radius_km + " km." : "The map already shows " + nf(b.here) + " within " + b.radius_km + " km.") + " Similar places usually have " + nf(b.usual_low) + " to " + nf(b.usual_high) + ", and about " + inTen(more(b)) + " in 10 have more than this spot." + (score(b) === 0 ? " " + KIND_NOTE[b.kind] : ""),
      would_change: call === "not_backed" ? "Proof that buyers will come from farther away, such as orders or bookings from other towns." : "A count of the same shops on the ground. Small shops are often missing from the map." });
  }

  // The verdict: the customer's idea when it was asked and matched, else the best-backed business.
  const top = ranked[0], idea = ideas[0], subject = idea ? all.find((x) => x.name === idea.key) : top;
  const p1 = r.people.rings.find((x) => x.km === 1), p3 = r.people.rings.find((x) => x.km === 3) || r.people.rings[r.people.rings.length - 1];
  const rc = r.people.roof_check, roofsLead = !!(rc && rc.people_from_roofs > 1.5 * rc.people_on_map);
  if (rc) rc.note = roofsLead ? "Trust the roofs. The population map is older than many of the houses here, so the true figure is nearer the high end." : "The two counts are close, so the population map can be trusted here.";
  const spendOf = (b) => (b.spending_month > 0 && b.spending_group ? "Households within " + b.radius_km + " km spend about " + money(b.spending_month) + " a month on " + (GROUP[b.spending_group] || b.spending_group) + "." : "");
  const groceries = r.people.spending.find((x) => x.group === "groceries");
  r.verdict.sentence = !idea ? cap(noun(top.name)) + " is the best-backed business at this spot."
    : idea.call === "go" ? cap(noun(subject.name)) + " is a good fit at this spot on the map figures."
    : idea.call === "test" ? cap(noun(subject.name)) + " is worth a small test at this spot."
    : cap(noun(subject.name)) + " is not backed by the figures at this spot. " + cap(noun(top.name)) + " is better backed.";
  r.verdict.reasons = [
    { text: subject.here === 0 ? "No " + bare(subject.name) + " is on the map within " + subject.radius_km + " km" + (subject.nearest_km != null ? ", and the nearest one is " + subject.nearest_km + " km away." : ".")
      : "For " + noun(subject.name) + ", the map shows " + nf(subject.here) + " within " + subject.radius_km + " km. Similar places usually have " + nf(subject.usual_low) + " to " + nf(subject.usual_high) + "." },
    { text: roofsLead ? nf(rc.roofs) + " house-size roofs stand within 1 km, which is about " + nf(rc.people_from_roofs) + " people." : "About " + nf(p1 ? p1.mid : p3.mid) + " people live within " + (p1 ? 1 : p3.km) + " km, and " + nf(p3.mid) + " within " + p3.km + " km." },
    { text: spendOf(subject) || (groceries ? "Households within 3 km spend about " + money(groceries.km3) + " a month on groceries." : "About " + inTen(more(subject)) + " in 10 similar places have more of this business than this spot.") },
  ];
  if (ideas.length) r.verdict.ideas = ideas.map((x) => ({ name: x.name, call: x.call, why: x.why, would_change: x.would_change }));

  // The score: four parts of 25, each from figures in this record.
  const near1 = p1 ? (rc && rc.people_from_roofs > p1.mid ? (p1.mid + rc.people_from_roofs) / 2 : p1.mid) : 0;
  const cov = d.coverage || {}, tol = (d.peers || {}).tolerance;
  const parts = [
    Math.round(12.5 * Math.min(1, Math.sqrt(near1 / 8000)) + 12.5 * Math.min(1, Math.sqrt(p3.mid / 50000))),
    Math.round(25 * ranked.slice(0, 3).reduce((s, b) => s + more(b), 0) / (100 * Math.min(3, ranked.length))),
    accessPoints(lot, near),
    // Five points are held back until a person has checked the report.
    clamp(Math.round(15 * (cov.usual > 0 ? Math.min(1, cov.here / cov.usual) : 0.5) + (tol <= 1.25 ? 10 : tol <= 1.5 ? 8 : tol <= 2 ? 5 : 2) - 5), 0, 20),
  ];
  r.verdict.score_parts = ["People", "Gap", "Access", "Data"].map((name, i) => ({ name, points: parts[i], max: 25 }));
  r.verdict.score = parts.reduce((a, b) => a + b, 0);
  r.verdict.confidence = parts[3] >= 12 ? "medium" : "low";
  r.verdict.confidence_why = "The map holds " + nf(cov.here || 0) + " places within 3 km of this pin" + (cov.usual > 0 ? ". Similar places usually show about " + nf(cov.usual) + (cov.here < cov.usual ? ", so some small shops may be missing from it" : "") : "") + ".";

  // The location: tiles, ground cover, neighbours and notes, from the `near` facts.
  const roads = (near.roads || []).slice(0, 3).map((x) => ({ name: x.name || (ROAD[x.class] || "Road") + " (no name on the map)", m: x.m }));
  const safe = /school|college|university|church|worship|market|mall|hospital|government|terminal|transit/;
  const seen = {}, neighbours = [];
  const add = (name, m, side, kind) => { const k = name.toLowerCase(); if (name && !seen[k] && neighbours.length < 6) { seen[k] = 1; neighbours.push({ name, m, side: SIDE[side] || "", kind }); } };
  (near.land_use || []).forEach((x) => add(x.name, x.m, x.side, String(x.kind || "").replace(/_/g, " ")));
  (near.places || []).filter((x) => safe.test(x.kind || "")).forEach((x) => add(x.name, x.m, x.side, String(x.kind || "").replace(/_/g, " ")));
  const water = (near.water || [])[0];
  if (water) add(cap(String(water.name)), water.m, water.side, "water");
  neighbours.sort((a, b) => a.m - b.m);
  const locNotes = [];
  const sides = Object.keys(near.by_side || {}), total = sides.reduce((s, k) => s + near.by_side[k], 0);
  if (sides.length && near.by_side[sides[0]] >= 0.4 * total && total >= 20) locNotes.push("Most of the nearby buildings stand to the " + SIDE[sides[0]] + ".");
  if (roads.length) locNotes.push(roads[0].m > 60 ? "The nearest road on the map is " + roads[0].m + " m away, so check how the lot itself is reached." : "The map shows a road beside the pin: " + roads[0].name + ".");
  else locNotes.push("No road is on the map near the pin, so check how the lot itself is reached.");
  if (lot.road === "Main road" && !fit.mapThrough) locNotes.push("You said the lot is on a main road. The map does not show one beside the pin, so check that the pin sits on the lot.");
  r.location = { land_cover: Object.keys(near.cover || {}).map((name) => ({ name, pct_1km: near.cover[name] })).sort((a, b) => b.pct_1km - a.pct_1km), roads, neighbours, notes: locNotes };
  for (const k of ["slope_pct", "height_m", "buildings_1km"]) if (near[k] != null) r.location[k] = near[k];

  const facts = [];
  if (near.height_m != null && near.slope_pct != null) facts.push("The pin is " + nf(near.height_m) + " m above sea level, and the ground slopes about " + near.slope_pct + "% on average within 1 km.");
  const lc = r.location.land_cover;
  if (lc.length >= 2) facts.push(lc[0].pct_1km + "% of the ground within 1 km is " + lc[0].name + " and " + lc[1].pct_1km + "% is " + lc[1].name + ".");
  if (water) facts.push("Water (" + String(water.name) + ") is " + water.m + " m to the " + SIDE[water.side] + ". Ask about flooding in the rainy season.");
  if (near.low_spot) facts.push("The pin sits on low ground compared with the land around it. Check the flood maps.");
  if (near.low_coast) facts.push("The pin is close to sea level near the coast. Check the storm surge maps.");
  if (lot.ground === "Low, floods at times") facts.push("You said the lot is low and floods at times. Ask the barangay how high the water gets before you build.");
  if (lot.land_class === "Farm land") facts.push("You said the tax declaration lists this as farm land. Ask the municipal office what may be built on it.");
  facts.push("The title, the tax declaration and the zoning of the lot were not checked.");
  const crowded = all.filter((b) => (b.kind === "neighbourhood" || b.kind === "town centre") && b.usual >= 0.5 && b.here >= 1 && b.here > b.usual_high).sort((a, b) => more(a) - more(b)).slice(0, 3);
  r.checks.avoid = crowded.map((b) => cap(noun(b.name)) + ": the map already shows " + nf(b.here) + " within " + b.radius_km + " km, more than the usual " + nf(b.usual_low) + " to " + nf(b.usual_high) + ".");
  r.checks.land_facts = facts;
  r.checks.next_step = NEXT[subject.kind] || "Visit the lot and check the rivals on the ground before you spend.";

  delete r.about.census_year;
  // The page and the PDF mark a report with this flag as "not yet checked". Publishing removes it.
  r.about.quick = true;
  if (notes.length) r.about.quick_notes = notes.slice(0, 5);
  return { report: r };
}

module.exports = { quick, matchIdea, lotFit, accessPoints, NOUN };
if (require.main === module) {
  const [file, orderFile] = process.argv.slice(2);
  if (!file || !orderFile) { console.error("Use: node tools/location/quick_report.js full.json order.json"); process.exit(2); }
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
  const out = quick(JSON.parse(fs.readFileSync(file, "utf8")), JSON.parse(fs.readFileSync(orderFile, "utf8")), today);
  if (out.skip) { console.error(out.skip); process.exit(3); }
  process.stdout.write(JSON.stringify(out.report, null, 1) + "\n");
}
