#!/usr/bin/env node
/* The quick Location Business Report: written by rule from the calculator's figures a few minutes
 * after a customer pays, with no person in the loop. The order page shows it marked "not yet
 * checked" until the report a person checked replaces it.
 *
 *   python tools/location/loc.py full 13.826 121.003 > full.json
 *   node tools/location/quick_report.js full.json order.json > report.json
 *
 * order.json holds what the customer told us: { order_no, goal, lot, place, shops }, and `checks`, the shops
 * near this pin that somebody of the office already checked.
 *
 * Every sentence is filled from figures in the record, so the report passes the same checks as a
 * published one (supabase/functions/report-order/logic.ts). Nothing here judges. Only micro businesses
 * are ranked, and customers are counted within 1 km or less. A business ranks by two things: the share
 * of similar places that have more of it than this spot, and the people within a walk against the number
 * the shops of its kind usually have around them. It is weighed down when it depends on things the
 * figures do not see (passing traffic, visitors). A spot no road reaches says so before anything else.
 * When the figures are too thin to say anything, quick() answers { skip } and a person decides.
 *
 * The lighter report (order.tier "lighter"): for a spot outside the sure areas, where the map holds too few shops to
 * compare them. Everything that does not need the shop map stays as it is (people, spending, way in, ground, costs,
 * plan). A business is sorted by the people within a walk only: enough, on the low side, too few. Shops are counted
 * where a government list holds them (drugstores) and shown where the map has some; nothing is called a gap, no
 * business is called the best, and there is no score. The customer gets a count sheet to fill in on foot.
 *
 * When Claude read the shop list first (claude_check.js), the record holds `ai`, and a business can hold a `doubt`.
 * A doubt moves the business down and is said in one of the fixed sentences of DOUBT; it never moves one up. */
"use strict";
const fs = require("fs");
const { draft, entry, whatIf } = require("./draft_report.js");
const { volcanoFor } = require("./economy.js");
const IDEA = require("../../js/location_idea.js");
const WAY = require("../../js/location_way.js");
const LAND = require("../../js/location_land.js");
const PLACE = require("../../js/location_place.js");
const SHOPS = require("../../js/location_shops.js");

// How each business of the calculator is named in a sentence: shared with the form.
const NOUN = IDEA.NOUN;
const noun = (name) => NOUN[name] || "a " + String(name).replace(/\//g, " or ");
const bare = (name) => noun(name).replace(/^an? /, "");
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// The customer's own words for an idea are sorted by js/location_idea.js, which the form uses too.
const matchIdea = (text) => { const c = IDEA.classify(text); return c.type === "business" ? c.key : ""; };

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
// What can speak against a business here (claude_check.js picks the word, the sentence is ours).
const DOUBT = {
  rules: "Ask the town hall about it first. There can be limits on this business near homes, schools or churches.",
  market: "A market or a big store nearby may sell this already. Look inside before you plan it.",
  space: "This place may be too small or too hard to reach for it. Measure before you plan it.",
  buyers: "The people it needs may not be the ones who live here. Ask a few of them first.",
};
const nf = (n) => Math.round(n).toLocaleString("en-US");
const money = (v) => (v >= 1e9 ? "\u20b1" + (v / 1e9).toFixed(1) + " billion" : v >= 1e6 ? "\u20b1" + (v / 1e6).toFixed(1) + " million" : "\u20b1" + nf(v));
const inTen = (pct) => Math.max(1, Math.min(9, Math.round(pct / 10)));
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

// Businesses that live on visitors as much as on the people who live nearby.
const VISITOR_TRADE = ["eatery/restaurant", "coffee shop", "milk tea/drinks", "bar/nightlife", "spa/massage", "laundry", "convenience/minimart", "hotel/inn", "private pool/resort", "vacation rental/campsite"];
const LODGING = ["hotel/inn", "private pool/resort", "vacation rental/campsite"];

// What the road in front allows, from the customer's answers and the roads on the map. Whether the lot is
// big enough is LAND.fits: each business has the space it needs (js/location_land.js).
function lotFit(lot, near) {
  const road = lot.road || "";
  const mapThrough = (near.roads || []).some((r) => THROUGH.indexOf(r.class) !== -1 && r.m <= 60);
  const onMain = road === "Main road" || ((!road || road === "I don't know") && mapThrough);
  return { onMain, mapThrough, weight: { "neighbourhood": 1, "town centre": onMain ? 1 : 0.5, "roadside": onMain ? 1 : 0, "destination": 0.5, "land-based": 0.5, "business buyers": 0.5 } };
}

// With the way in measured (access.py) its own rule counts; without it, the nearest roads do.
function accessPoints(lot, near, access) {
  if (access) return WAY.points(access, lot);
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
  // The shop map cannot carry a comparison here (loc.py, `light`): only the lighter report can be made.
  // The order service marks the order's place when the pin is outside the sure areas (reportFor in logic.ts).
  const lighter = order.tier === "lighter" || (order.place || {}).report === "lighter";
  if ((d.light || []).length && !lighter) return { skip: "The data is too thin for an automatic report: " + d.light.join("; ") };
  // The lighter report holds every business against the people around the shops of its kind in the thinly mapped places
  // of the whole country (need.json, which the calculator writes into the record), also where the map around the pin is
  // full: the region's own figures come from the shops of its busiest centres and set the bar too high for a town.
  if (lighter) for (const b of d.businesses || []) if (b.country_typical > 0) { b.people_low = b.country_low; b.people_typical = b.country_typical; }
  const r = draft(d, order.order_no, today, order);
  // The customer picked the place from PSA's list of names (sure.json). The map's own names can be wrong near a border.
  const picked = order.place || {};
  if (picked.town) Object.assign(r.place, { barangay: picked.barangay || "", town: picked.town, province: picked.province || "" });
  if (!r.place.town) return { skip: "The town of this pin is not on the map" };
  if (r.people.rings.length < 2) return { skip: "No people figures for this pin" };

  const fit = lotFit(lot, near), all = d.businesses || [], notes = [], access = d.access || null;
  const noRoad = WAY.noRoad(access, lot);
  // The people within the distance each business draws from, and whether that is enough for one of its kind.
  for (const b of all) { const v = WAY.within(r, b.radius_km); if (v != null) b.people_here = WAY.two(v); }
  const enough = (b) => { const e = WAY.enough(r, b); return e ? e.level : 1; };
  const share = (b) => { const e = WAY.enough(r, b); return e ? Math.min(1, e.people / e.typical) : 0.5; };
  const micro = all.filter((b) => b.size !== "bigger");
  const more = (b) => Number(b.peers_with_more_pct) || 0;
  // Too small a place leaves a business out; a tight fit counts a little less. So does an upper floor, for a
  // business that lives on people passing.
  const room = (b) => LAND.fits(b.name, lot), tooBig = (b) => room(b).level === 0;
  const place = PLACE.of(lot), hidden = (b) => place.up && LAND.UPSTAIRS.indexOf(b.name) === -1;
  // Farm supplies need farms around: left out where nearly all the ground is built up.
  const noFarms = ((near.cover || {})["built-up"] || 0) >= 70;
  const weight = (b) => (tooBig(b) || (noFarms && b.name === "agri supply/feeds") ? 0 : (fit.weight[b.kind] != null ? fit.weight[b.kind] : 0.5) * (room(b).level === 1 ? 0.85 : 1) * (hidden(b) ? 0.5 : 1) * (DOUBT[b.doubt] ? 0.6 : 1));
  // On a map that misses shops, "none here" is weak news: its part of the score counts only as far as the map is
  // filled, so those businesses drop behind the ones the map does show (js/location_shops.js, unsure).
  const unsure = SHOPS.unsure, filled = SHOPS.filled(d), thinMap = SHOPS.thin(d), room1 = (b) => more(b) * SHOPS.countsFor(d, b);
  const score = (b) => (0.6 * room1(b) + 40 * share(b)) * weight(b);
  const usualRange = (b) => (b.usual_low === b.usual_high ? nf(b.usual_low) : nf(b.usual_low) + " to " + nf(b.usual_high));
  const byScore = (a, b) => score(b) - score(a) || (b.spending_month || 0) - (a.spending_month || 0);
  const open = micro.filter((b) => b.usual >= 0.5 && b.here < b.usual && more(b) >= 35);
  let ranked = open.filter((b) => score(b) > 0 && enough(b) > 0).sort(byScore).slice(0, 8);
  // A clear gap: fewer here than three in four similar places have, or more than half of them have
  // more, or none here where close to half of them have one.
  const clear = (b) => !unsure(b) && !b.missed && !DOUBT[b.doubt] && (b.here < b.usual_low || more(b) >= 55 || (b.here === 0 && more(b) >= 45));
  // Where nothing passes the rule (a city centre, a visitor town), the report still shows the three
  // businesses nearest to a gap, those least above their usual number, and says that none stands out.
  // sameArea: the similar places share this pin's own shops (the busiest spot of its area, a small island).
  // country: they are taken from the whole country; centre: this is a busy centre held against other busy centres, whose
  // buyers come from outside as well, so the count of shops is a fair comparison (Country in loc.py).
  const none = !ranked.length;
  const above = (b) => b.here / (b.usual_high + 0.5);
  // One or two lines are too few to compare, so those nearest to a gap also fill a short list up to three.
  if (ranked.length < 3) ranked = ranked.concat(micro.filter((b) => ranked.indexOf(b) === -1 && b.usual >= 0.5 && weight(b) > 0 && enough(b) > 0).sort((a, b) => above(a) - above(b) || more(b) - more(a)).slice(0, 3 - ranked.length));
  // A quiet place: too few people within a walk for any shop that lives on neighbours. The report still
  // lists the five that come nearest to enough, and says so first.
  const quiet = !ranked.length, near0 = (b) => Math.min(1, b.people_here / b.people_low) * weight(b) * (b.likely != null || b.usual >= 0.5 ? 1 : 0.5);
  if (quiet) ranked = micro.filter((b) => weight(b) > 0 && b.people_low > 0 && b.people_here != null).sort((a, b) => near0(b) - near0(a)).slice(0, 5);
  else if (ranked.length < 3) ranked = ranked.concat(micro.filter((b) => ranked.indexOf(b) === -1 && weight(b) > 0 && b.people_low > 0 && b.people_here != null).sort((a, b) => near0(b) - near0(a)).slice(0, 3 - ranked.length));
  // The lighter report sorts by people alone: the kinds with enough people first, each by how far above its usual
  // number of people the spot is, then those on the low side.
  const level = (b) => { const e = WAY.enough(r, b); return e ? e.level : null; }, over = (b) => { const e = WAY.enough(r, b); return e ? (e.people / e.typical) * weight(b) : 0; };
  const light = lighter ? micro.filter((b) => weight(b) > 0 && level(b) != null).sort((a, b) => level(b) - level(a) || over(b) - over(a) || (b.spending_month || 0) - (a.spending_month || 0)) : [];
  const inGroup = (n) => light.filter((b) => level(b) === n);
  if (lighter) ranked = (inGroup(2).length + inGroup(1).length ? light.filter((b) => level(b) > 0) : light).slice(0, 8);
  if (!ranked.length) return { skip: "No business the map counts fits this lot" };
  const sameArea = !!(d.peers || {}).same_area, country = !!(d.peers || {}).country, centres = !!(d.peers || {}).centre;
  const stands = !lighter && !none && !sameArea && clear(ranked[0]);

  // A visitor area: many places to stay within 1 km, far more than similar places have or four or more for
  // every thousand people who live there. Visitors are not in the people count.
  const stay = all.filter((b) => LODGING.indexOf(b.name) !== -1);
  const stayHere = stay.reduce((n, b) => n + b.here, 0), stayUsual = stay.reduce((n, b) => n + b.usual_high, 0);
  const reach = Number((d.people || {})["1"]) || 0;
  const visitors = stayHere >= 12 && (stayHere > 2 * stayUsual || (reach > 0 && stayHere >= 4 * reach / 1000)) && stayHere >= 3 * reach / 1000;
  // A centre: at least twice the shops of places with the same number of people. Buyers come from outside.
  const cov0 = d.coverage || {}, centre = !visitors && cov0.usual > 0 && cov0.here >= 2 * cov0.usual && cov0.here >= 500;

  const left = open.filter((b) => score(b) === 0);
  // Many shops within 500 m bring people from farther than a walk. They are not counted.
  const lively = !centre && !centres && !visitors && (d.neighbours || {}).here >= 100 && d.neighbours.here > d.neighbours.usual_high;
  const needRoad = left.filter((b) => b.kind === "roadside" && !tooBig(b)).slice(0, 3).map((b) => bare(b.name));
  const outFor = (why) => left.filter((b) => tooBig(b) && (room(b).why || "") === why).slice(0, 3).map((b) => bare(b.name));
  const needLand = outFor("").concat(outFor("front")), needGround = outFor("ground"), needWalls = outFor("building");
  // The customer's word counts at once, and is named as such until somebody checked it.
  const yourWord = (b) => (b.gone || []).concat(b.extra || []).some((x) => x.by === "you");
  if (all.some(yourWord)) notes.push("The counts use what you told us about the shops nearby. A person checks it for the final report.");
  if (visitors) notes.push("This is a visitor area. Visitors are not in the people count, so businesses that serve them can do better than the figures say.");
  if (centre) notes.push("This is a busy centre. Buyers come here from beyond the people who live nearby, so the figures understate demand.");
  if (centres) notes.push("This is a busy centre, so it is compared with other busy centres of the country. Buyers also come from beyond the people who live nearby. They are not counted.");
  else if (country) notes.push("Few places nearby are like this spot, so it is compared with similar places in the whole country.");
  if (lively) notes.push("The spot is among many shops, so people also come from farther than 1 km. They are not counted.");
  if (sameArea) notes.push("Few places in this part of the country are like this spot, so it is compared with its own surroundings. Read the usual range as a rough guide.");
  if (needRoad.length) notes.push("Left out because they need a lot on a through road: " + needRoad.join(", ") + ".");
  if (needLand.length) notes.push("Left out because they need a bigger " + (place.inside ? "space" : "lot") + ": " + needLand.slice(0, 3).join(", ") + ".");
  if (needGround.length) notes.push("Left out because they need open ground: " + needGround.join(", ") + ".");
  if (needWalls.length) notes.push("Left out because they need a building: " + needWalls.join(", ") + ".");
  if (place.up) notes.push("The place is on an upper floor, so businesses that live on people passing count for less.");
  const size = place.unit ? null : LAND.sizeOf(lot);
  if (size && size.sqm >= 1000 && !noRoad && !place.inside) notes.push("Small shops use only the front of a lot this big. The report also shows what the rest has room for.");

  const far = (b) => WAY.reach(b.radius_km);
  // The two people figures are rounded here, so they join the list of figures a sentence may use.
  const peopleLine = (b) => {
    if (!b.people_typical || b.people_here == null) return "";
    r.numbers.push(b.people_here, b.people_typical);
    return "About " + nf(b.people_here) + " people live within " + far(b) + ". " + (b.likely != null ? "The country has about one " + bare(b.name) + " for every " + nf(b.people_typical) + " people." : "One of this kind usually has about " + nf(b.people_typical) + " around it.");
  };
  const likely = (b) => (b.likely >= 1 ? " Maps miss most of them: about " + nf(b.likely) + (b.likely === 1 ? " is" : " are") + " likely within " + far(b) + ", so count on foot." : "");
  const gapLine = (b) => SHOPS.shows(b, far(b)) + (unsure(b) ? ". Check Google Maps first." : b.likely != null ? "." + likely(b) : quiet && b.usual < 0.5 ? ", and similar places rarely have one." : more(b) < 10 ? ", and few similar places have more." : ", and about " + inTen(more(b)) + " in 10 similar places have more.") + (peopleLine(b) ? " " + peopleLine(b) : "");
  // The lighter report: the people first, then what is known of the shops, and never a comparison the map cannot carry.
  // A kind is `counted` when a government list holds its shops and the similar places are a fair match.
  const counted = (b) => !!b.official && !(d.light || []).length && !sameArea;
  const shopLine = (b) => (b.likely != null ? likely(b).trim() : SHOPS.shows(b, far(b), ".") + (counted(b) ? " Similar places usually have " + usualRange(b) + "." : thinMap && b.here > 0 && !b.official ? " It misses shops here, so there may be more." : ""));
  const lightLine = (b) => { const n = level(b); return (n === 2 ? "Enough people live within a walk for it. " : n === 1 ? "The people within a walk are on the low side for it. " : n === 0 ? "Too few people live within a walk for it. " : "") + (peopleLine(b) ? peopleLine(b) + " " : "") + shopLine(b); };
  // `loose` on a row: its shops are shown as the map has them and compared with nothing (js/location_shops.js).
  if (lighter) for (const b of all) if (!counted(b) && b.likely == null) b.loose = true;
  r.businesses = ranked.map((b) => entry(b, (lighter ? lightLine(b) : gapLine(b)) + (DOUBT[b.doubt] ? " " + DOUBT[b.doubt] : "") + (KIND_NOTE[b.kind] ? " " + KIND_NOTE[b.kind] : "")));

  // The customer's own ideas, each against the same figures.
  const ideas = [];
  for (const text of (goal.mode === "idea" ? goal.ideas || [] : []).slice(0, 2)) {
    const kind = IDEA.classify(text), said = "Your idea \u201c" + String(text).slice(0, 80) + "\u201d ";
    if (kind.type === "other") { notes.push(said + IDEA.NOTE[kind.why]); continue; }
    const key = kind.key, b = key && all.find((x) => x.name === key);
    if (!b || !(b.usual > 0 || b.here > 0 || b.people_typical > 0)) { notes.push(said + "needs a person to check it. It will be in the checked report."); continue; }
    // Where buyers come from outside (a visitor area, a busy centre) or the comparison is weak, a
    // crowded count does not settle the idea, so the call is to test it on the ground.
    // A bigger business (a resort, a hotel) draws buyers from far away, and this report counts a walk.
    const bigger = b.size === "bigger", rare = b.usual < 0.5 && b.here <= b.usual_high;
    // In the lighter report the people decide first, so a weak comparison of shops does not make an idea "outside".
    const outside = ((!lighter && (sameArea || centre)) || bigger || (visitors && VISITOR_TRADE.indexOf(b.name) !== -1)) && !tooBig(b);
    const big = tooBig(b), takes = room(b);
    if (big && !/ground|building/.test(takes.why || "")) r.numbers.push(takes.least, takes.usual, (LAND.roomOf(lot) || { sqm: 0 }).sqm);
    // What keeps it out of this place: the size, the road front, no open ground, or no building.
    const outBy = !big ? null : takes.why === "ground" ? [" It needs open ground, and this is a space inside a building.", "A lot of its own, of about " + nf(takes.usual) + " sqm."] : takes.why === "building" ? [" It needs a building, and you chose to build none.", "A building on the lot, or a place that already has one."]
      : takes.why === "front" ? [" It needs a longer road front than this lot has.", "A lot with a longer front on the road."] : takes.floor ? [" It needs at least " + nf(takes.least) + " sqm of floor, more than this place has.", "A bigger space, of about " + nf(takes.usual) + " sqm."] : [" It needs at least " + nf(takes.least) + " sqm of land, more than this lot has.", "A bigger lot, of about " + nf(takes.usual) + " sqm."];
    if (big && takes.why === "ground") r.numbers.push(takes.usual);
    const call = big ? "not_backed" : outside ? (noRoad ? "not_backed" : "test") : enough(b) === 0 ? "not_backed" : b.missed || (lighter && !counted(b)) ? "test" : b.here > b.usual_high || (more(b) < 30 && !rare) ? "not_backed" : more(b) >= 60 && score(b) > 0 && !noRoad && !unsure(b) && !DOUBT[b.doubt] ? "go" : "test";
    ideas.push({ name: String(text).slice(0, 80), call, key, outside, big, why0: takes.why || (takes.floor ? "floor" : ""), few: enough(b) === 0,
      why: lighter && !counted(b) ? (noRoad ? "No road reaches the spot yet. " : "") + (bigger ? shopLine(b) + " Its buyers also travel from farther than 1 km, and this report counts only the people within a walk." : lightLine(b) + (outside ? " Visitors are not in these figures, so they cannot settle it here." : "")) + (big ? outBy[0] : "")
        : (noRoad ? "No road reaches the spot yet. " : "") + (b.here === 0 || b.gone || b.extra ? SHOPS.shows(b, far(b), ".") : b.missed ? "Our map shows " + nf(b.here) + " within " + far(b) + ", but maps miss most shops of this kind, so it cannot say how many there are. Count on foot." : (b.official ? "Licence records and the map already show " : "The map already shows ") + nf(b.here) + " within " + far(b) + ".") + (unsure(b) ? " Check Google Maps first." : b.missed ? "" : b.likely != null ? likely(b) : rare ? " Similar places rarely have one." : " Similar places usually have " + usualRange(b) + (more(b) < 10 ? ", and few have more than this spot." : ", and about " + inTen(more(b)) + " in 10 have more than this spot.")) + (enough(b) === 0 && !bigger ? " " + peopleLine(b) : "") + (big ? outBy[0] : bigger ? " Its buyers also travel from farther than 1 km, and this report counts only the people within a walk." : outside ? (visitors ? " Visitors are not in these figures, so they cannot settle it here." : centre ? " Buyers from outside the area are not in these figures, so they cannot settle it here." : " Few places are like this spot, so these figures cannot settle it here.") : score(b) === 0 ? " " + KIND_NOTE[b.kind] : "") + (yourWord(b) && call !== "not_backed" ? " This rests on what you told us about the shops nearby, so look again before you spend." : ""),
      would_change: big ? outBy[1] : noRoad ? "A written right of way and a road that a tricycle can use." : call === "not_backed" ? "Proof that buyers will come from farther away, such as orders or bookings from other towns." : outside || lighter ? "A count of the same shops nearby, and of how busy they are, on a weekday and on a weekend." : "A count of the same shops on the ground. Small shops are often missing from the map." });
  }

  // The verdict: the customer's idea when it was asked and matched, else the best-backed business.
  const top = ranked[0], idea = ideas[0], subject = idea ? all.find((x) => x.name === idea.key) : top;
  const p1 = r.people.rings.find((x) => x.km === 1), walk = (access || {}).walkers || {};
  const rc = r.people.roof_check, roofsLead = !!(rc && rc.people_from_roofs > 1.5 * rc.people_on_map), roofsLow = !!(rc && rc.people_on_map > 2 * rc.people_from_roofs);
  if (rc) rc.note = roofsLead ? "Trust the roofs. The population map is older than many of the houses here, so the true figure is nearer the high end."
    : roofsLow ? "The roof count is far below the population map. In a busy centre the map can count shops and offices as homes, so read the people figure as the high end."
    : "The two counts are close, so the population map can be trusted here.";
  const spendOf = (b) => (b.size !== "bigger" && b.spending_month > 0 && b.spending_group ? "Households within " + far(b) + " spend about " + money(b.spending_month) + " a month on " + (GROUP[b.spending_group] || b.spending_group) + "." : "");
  const groceries = r.people.spending.find((x) => x.group === "groceries");
  // A big lot does not live on the shop in front: say that the rest of it has room for uses that need land.
  const roomy = !place.inside && (LAND.sizeOf(lot) || {}).sqm >= 1000 && LAND.uses(r, lot).some((u) => u.level > 0 && u.set !== "shop");
  r.verdict.sentence = noRoad ? "No road reaches this spot" + (lot.road === "No road yet" ? "" : " on the map") + ", so customers cannot get there yet. Settle the way in before you plan " + noun(subject.name) + "."
    : quiet && !idea && !visitors && !centre ? (enough(top) > 0 ? "Few people live within a walk of this spot. " + cap(noun(top.name)) + " needs the fewest customers" + (roomy ? ", and the rest of the lot has room for more." : ".") : "Too few people live within a walk of this spot for a small shop. " + (roomy ? "The lot has room for uses that need land instead." : cap(noun(top.name)) + " comes nearest to enough."))
    : !idea ? (stands ? cap(noun(top.name)) + " is the best-backed business at this spot." : (unsure(top) && !none ? "Our map misses shops here, so no business can be called a gap yet. " + cap(noun(top.name)) + " comes first on the people nearby." : "No business clearly stands out at this spot. " + (none ? "Every kind the map counts is at or above its usual number. " : "") + cap(noun(top.name)) + " is the nearest to a gap."))
    : idea.call === "go" ? cap(noun(subject.name)) + " is a good fit at this spot on the map figures."
    : idea.call === "test" && idea.outside ? cap(noun(subject.name)) + " needs a check on the ground at this spot. The map figures cannot settle it here."
    : idea.call === "test" ? cap(noun(subject.name)) + " is worth a small test at this spot."
    : cap(noun(subject.name)) + (idea.big ? { ground: " needs open ground, and this is a space inside a building.", building: " needs a building, and you chose to build none.", front: " needs a longer road front than this lot has.", floor: " needs more space than this place has." }[idea.why0] || " needs more land than this lot has." : idea.few ? " has too few people within a walk of this spot." : " is not backed by the figures at this spot.") + (stands && top.name !== subject.name ? " " + cap(noun(top.name)) + " is better backed." : "");
  // Each reason names its subject (`topic`), so the page can mark it for what it is about
  // (competitors, people, spending) instead of a tick on every line.
  if (lighter && !noRoad) {
    const E2 = inGroup(2), L1 = inGroup(1), kinds = (n) => (n === 1 ? "one kind" : nf(n) + " kinds"), sub = idea && subject, n = sub ? level(sub) : null;
    r.numbers.push(E2.length, L1.length);
    r.verdict.sentence = sub && idea.big ? r.verdict.sentence
      : sub && counted(sub) && !idea.few ? r.verdict.sentence
      : sub && idea.outside ? cap(noun(sub.name)) + " needs a check on the ground at this spot. " + (sub.size === "bigger" ? "Its buyers come from farther than a walk, and this report counts only the people nearby." : "Visitors are not in the people count, so the figures cannot settle it here.")
      : sub && n === 2 ? cap(noun(sub.name)) + " has enough people within a walk of this spot." + (counted(sub) ? "" : " The shops like it nearby are not counted here, so count them on foot.")
      : sub && n === 1 ? "The people within a walk of this spot are on the low side for " + noun(sub.name) + "."
      : sub ? cap(noun(sub.name)) + " has too few people within a walk of this spot."
      : (E2.length >= 2 ? "Enough people live within a walk of this spot for " + kinds(E2.length) + " of small business" + (L1.length ? ", and they are on the low side for " + nf(L1.length) + " more." : ".")
        : E2.length === 1 ? "Few people live within a walk of this spot. They are enough for " + noun(E2[0].name) + (L1.length ? ", and on the low side for " + kinds(L1.length) + " more." : " only.")
        : L1.length ? "Few people live within a walk of this spot. They are on the low side for every small shop, and " + noun(L1[0].name) + " comes nearest to enough."
        : "Too few people live within a walk of this spot for a small shop." + (roomy ? " The lot has room for uses that need land instead." : ""))
        // The count is of the people who live here. Where visitors fill the streets, the reader hears that first.
        + (visitors ? " This is a visitor area, and visitors are not counted." : "");
  }
  const mapHas = (d.coverage || {}).places_1km > 1 ? "only " + nf(d.coverage.places_1km) + " places" : (d.coverage || {}).places_1km === 1 ? "only one place" : "no place";
  // The lighter report without an idea speaks of the spot, not of the first business on its list.
  const general = lighter && !idea;
  r.verdict.reasons = [
    { topic: "rivals", text: unsure(subject) ? "Our map shows no " + bare(subject.name) + " within " + far(subject) + (subject.missed ? ", but maps miss most shops of this kind." : ", but it misses shops here.") + " Check Google Maps before you count on that." : subject.missed ? "For " + noun(subject.name) + ", our map shows " + nf(subject.here) + " within " + far(subject) + ", but maps miss most shops of this kind. Count on foot." : (subject.here === 0 && !subject.gone ? "No " + bare(subject.name) + " is on the map within " + far(subject) + (subject.nearest_km > 0 ? ", and the nearest one is " + subject.nearest_km + " km away." : ".")
      : (subject.gone || subject.extra ? cap(bare(subject.name)) + ": " + SHOPS.shows(subject, far(subject), ".").replace(/^[A-Z]/, (c) => c.toLowerCase()) : "For " + noun(subject.name) + (subject.official ? ", licence records and the map show " : ", the map shows ") + nf(subject.here) + " within " + far(subject) + ".") + (subject.likely != null ? "" : " Similar places usually have " + usualRange(subject) + ".")) + (subject.likely != null ? likely(subject) : "") },
    { topic: "people", text: (general ? "" : peopleLine(subject)) || (roofsLead ? nf(rc.roofs) + " house-size roofs stand within 1 km, which is about " + nf(rc.people_from_roofs) + " people."
      : roofsLow && p1 ? "The population map shows about " + nf(p1.mid) + " people within 1 km. The roof count suggests fewer, about " + nf(rc.people_from_roofs) + "."
      : "About " + nf(p1.mid) + " people live within 1 km" + (walk.min10 != null ? ", and " + nf(walk.min10) + " of them within a 10-minute walk." : ".")) },
    { topic: spendOf(subject) || groceries ? "spending" : "rivals", text: (general ? "" : spendOf(subject)) || (groceries ? "Households within 1 km spend about " + money(groceries.km1) + " a month on groceries." : (more(subject) < 10 ? "Few" : "About " + inTen(more(subject)) + " in 10") + " similar places have more of this business than this spot.") },
  ];
  // Nothing else matters while nobody can reach the spot, so the way in is the first reason.
  // The lighter report says what it knows of the shops, and why it does not compare them.
  if (lighter && !counted(subject)) r.verdict.reasons[0] = { topic: "rivals", text: (idea ? shopLine(subject) + " " : "") + (thinMap ? "Our map holds " + mapHas + " of any kind within 1 km of this spot, too few to compare the shops." : "The shops here cannot be compared with those of similar places, so they are not counted.") + (idea ? "" : " Count them on foot with the sheet in this report.") };
  if (noRoad) r.verdict.reasons = [{ topic: "access", text: access && !WAY.open(access) ? (access.road && access.road.m < 1000 ? "The nearest road on the map is " + nf(access.road.m) + " m away, to the " + SIDE[access.road.side] + "." : "No road is on the map near the pin.") : "You said there is no road to the lot yet." }].concat(r.verdict.reasons.slice(0, 2));
  if (ideas.length) r.verdict.ideas = ideas.map((x) => ({ name: x.name, call: x.call, why: x.why, would_change: x.would_change }));

  // The score: four parts of 25, each from figures in this record.
  const near1 = p1 ? (rc && (rc.people_from_roofs > p1.mid || roofsLow) ? (p1.mid + rc.people_from_roofs) / 2 : p1.mid) : 0;
  const cov = d.coverage || {}, tol = (d.peers || {}).tolerance;
  const parts = [
    // Half for the people who can walk here in ten minutes, half for everyone within 1 km.
    Math.round(12.5 * Math.min(1, Math.sqrt((walk.min10 != null ? walk.min10 : near1 / 3) / 4000)) + 12.5 * Math.min(1, Math.sqrt(near1 / 12000))),
    quiet ? 0 : Math.round(25 * ranked.slice(0, 3).reduce((s, b) => s + room1(b), 0) / (100 * Math.min(3, ranked.length))),
    accessPoints(lot, near, access),
    // Five points are held back until a person has checked the report.
    clamp(Math.round(15 * Math.min(thinMap ? cov.places_1km / SHOPS.ENOUGH : 1, cov.usual > 0 ? cov.here / cov.usual : 0.5) + (sameArea ? 0 : tol <= 1.25 ? 10 : tol <= 1.5 ? 8 : tol <= 2 ? 5 : 2) - 5), 0, 20),
  ];
  r.verdict.score_parts = ["People", "Gap", "Access", "Data"].map((name, i) => ({ name, points: parts[i], max: 25 }));
  r.verdict.score = parts.reduce((a, b) => a + b, 0);
  r.verdict.confidence = parts[3] >= 12 && !visitors && !centre && !sameArea && !thinMap && !(country && tol > 2) ? "medium" : "low";
  r.verdict.confidence_why = "The map holds " + nf(cov.here || 0) + " places in the area around this pin" + (cov.usual > 0 ? ". Similar areas usually show about " + nf(cov.usual) + (cov.here < cov.usual ? ", so some small shops may be missing from it" : "") : "") + "."
    + (thinMap ? " Within 1 km it has only " + nf(d.coverage.places_1km) + ", too few to be sure that a shop is not there." : "")
    + (sameArea ? " Few places are like this spot, so the comparison is rough." : tol >= 2 ? " The similar places are a loose match, so the usual range is rough." : "")
    + (visitors ? " Visitors are not counted." : centre || centres ? " Buyers from outside the area are not counted." : "");

  if (lighter) {
    // No score: three of its four parts would rest on the shop map. The groups and the count sheet stand in its place.
    delete r.verdict.score; delete r.verdict.score_parts;
    r.about.tier = "lighter";
    r.verdict.confidence = "low";
    r.verdict.confidence_why = "This is the lighter report. It sorts businesses by the people who live within a walk, and it does not compare the shops nearby. " + (thinMap ? "Our map holds " + mapHas + " within 1 km of this pin, too few for that." : "The map around this pin cannot be held against similar places.") + (visitors ? " Visitors are not counted." : centre || centres ? " Buyers from outside the area are not counted." : "");
    r.verdict.groups = { enough: inGroup(2).map((b) => b.name), low: inGroup(1).map((b) => b.name), few: inGroup(0).map((b) => b.name) };
    // The count sheet: every kind with enough people or nearly, the distance to walk, and what is known of its shops.
    r.count_sheet = light.filter((b) => level(b) > 0).map((b) => ({ name: b.name, radius_km: b.radius_km, level: level(b), people_here: b.people_here, people_typical: b.people_typical, here: b.here, from: b.official ? "list" : b.likely != null ? "likely" : b.here > 0 ? "map" : "none", ...(b.likely != null ? { likely: b.likely } : {}) }));
  }
  // The location: tiles, ground cover, neighbours and notes, from the `near` facts.
  const roads = (near.roads || []).slice(0, 3).map((x) => ({ name: x.name || (ROAD[x.class] || "Road") + " (no name on the map)", m: x.m }));
  const safe = /school|college|university|church|worship|market|mall|hospital|government|terminal|transit/;
  const seen = {}, neighbours = [];
  const add = (name, m, side, kind) => { const k = name.toLowerCase(); if (name && !seen[k] && neighbours.length < 6) { seen[k] = 1; neighbours.push({ name, m, side: SIDE[side] || "", kind }); } };
  // Some map names come in other alphabets only: the kind of place stands in for them.
  const latin = (x) => (/[A-Za-z]{2}/.test(x.name || "") ? x.name : cap(String(x.kind || "").replace(/_/g, " ")));
  const park = (near.land_use || []).find((x) => /national_park|protected|nature_reserve/.test(x.kind || "") && x.m <= 50);
  (near.land_use || []).forEach((x) => add(latin(x), x.m, x.side, String(x.kind || "").replace(/_/g, " ")));
  (near.places || []).filter((x) => safe.test(x.kind || "")).forEach((x) => add(x.name, x.m, x.side, String(x.kind || "").replace(/_/g, " ")));
  const water = (near.water || []).filter((x) => !/pool|fountain/i.test(String(x.name)))[0];
  if (water) add(cap(String(water.name)), water.m, water.side, "water");
  neighbours.sort((a, b) => a.m - b.m);
  const locNotes = [];
  if ((d.place || {}).town_from && !picked.town) locNotes.push("The map has no outline for this town, so its name comes from the " + d.place.town_from + ". Check that it is the right town.");
  const sides = Object.keys(near.by_side || {}), total = sides.reduce((s, k) => s + near.by_side[k], 0);
  if (sides.length && near.by_side[sides[0]] >= 0.4 * total && total >= 20) locNotes.push("Most of the nearby buildings stand to the " + SIDE[sides[0]] + ".");
  if (access) locNotes.push(WAY.open(access) ? "The map shows a road at the pin: " + (access.road.name || access.road.label.toLowerCase()) + "." : access.road && access.road.m < 1000 ? "The nearest road on the map is " + nf(access.road.m) + " m away, so check how the lot itself is reached." : "No road is on the map near the pin, so check how the lot itself is reached.");
  else if (roads.length) locNotes.push(roads[0].m > 60 ? "The nearest road on the map is " + roads[0].m + " m away, so check how the lot itself is reached." : "The map shows a road beside the pin: " + roads[0].name + ".");
  else locNotes.push("No road is on the map near the pin, so check how the lot itself is reached.");
  if (lot.road === "Main road" && !fit.mapThrough) locNotes.push("You said the lot is on a main road. The map does not show one beside the pin, so check that the pin sits on the lot.");
  r.location = { land_cover: Object.keys(near.cover || {}).map((name) => ({ name, pct_1km: near.cover[name] })).sort((a, b) => b.pct_1km - a.pct_1km), roads, neighbours, notes: locNotes };
  // In a built-up centre the height map reads tall buildings as slope (Makati's centre came out
  // steep), so a high slope there is left out of the report and said to be left out.
  const slopeOff = near.slope_pct >= 12 && ((near.cover || {})["built-up"] || 0) >= 60;
  // For the risk list: low ground, and how near the water is.
  if (near.low_spot) r.location.low_spot = true;
  if (near.low_coast) r.location.low_coast = true;
  if (water) r.location.water_m = water.m;
  if (park) r.location["protected"] = /[A-Za-z]{2}/.test(park.name || "") ? park.name : "a protected area";
  const volcano = volcanoFor(d);
  if (volcano) r.location.volcano = volcano;
  for (const k of ["slope_pct", "height_m", "buildings_1km"]) if (near[k] != null && !(k === "slope_pct" && slopeOff)) r.location[k] = near[k];

  const facts = [];
  if (near.height_m != null && slopeOff) facts.push("The pin is " + nf(near.height_m) + " m above sea level. The slope is not shown, because in a built-up centre the height map reads tall buildings as slope.");
  else if (near.height_m != null && near.slope_pct != null) facts.push("The pin is " + nf(near.height_m) + " m above sea level, and the ground slopes about " + near.slope_pct + "% on average within 1 km.");
  const lc = r.location.land_cover;
  if (lc.length >= 2) facts.push(lc[0].pct_1km + "% of the ground within 1 km is " + lc[0].name + " and " + lc[1].pct_1km + "% is " + lc[1].name + ".");
  if (near.slope_pct >= 18 && !slopeOff) facts.push("The ground around the pin is steep. Building on a slope costs more, so check the landslide map and ask an engineer before you build.");
  if (water) facts.push("Water (" + String(water.name).replace(/_/g, " ") + ") is " + water.m + " m to the " + SIDE[water.side] + ". Ask about flooding in the rainy season.");
  if (near.low_spot) facts.push("The pin sits on low ground compared with the land around it. Check the flood maps.");
  if (near.low_coast) facts.push("The pin is close to sea level near the coast. Check the storm surge maps.");
  else if (near.height_m != null && near.height_m < 10 && (near.cover || {}).water >= 15) facts.push("The pin is on low ground near open water. Check the storm surge and flood maps.");
  if (park) facts.push("The map puts the spot inside " + r.location["protected"] + ". Ask the environment office what is allowed there.");
  if (lot.ground === "Low, floods at times") facts.push("You said the lot is low and floods at times. Ask the barangay how high the water gets before you build.");
  if (lot.land_class === "Farm land") facts.push("You said the tax declaration lists this as farm land. Ask the municipal office what may be built on it.");
  facts.push("The title, the tax declaration and the zoning of the lot were not checked.");
  // Nothing is called crowded where the comparison is weak or buyers come from outside.
  const crowded = sameArea || centre || visitors ? [] : all.filter((b) => !b.missed && (!lighter || counted(b)) && (b.kind === "neighbourhood" || b.kind === "town centre") && b.usual >= 0.5 && b.here >= 1 && b.here > b.usual_high).sort((a, b) => more(a) - more(b)).slice(0, 3);
  r.checks.avoid = crowded.map((b) => cap(noun(b.name)) + ": " + (b.gone || b.extra ? "there are " : b.official ? "licence records and the map already show " : "the map already shows ") + nf(b.here) + " within " + far(b) + ", more than the usual " + usualRange(b) + ".");
  r.checks.land_facts = facts;
  if (noRoad) r.checks.visit_checklist.unshift("Walk from the nearest road to the lot. Ask who owns the land between, and if they would sign a right of way.");
  if (lighter) r.checks.limits.splice(1, 0, "This is the lighter report. It sorts businesses by the people who live within a walk. It does not compare the shops nearby, names no gap and gives no score, because " + (thinMap ? "our map holds too few shops in this area." : "the shops on our map here cannot be held against similar places."));
  if (lighter) r.checks.visit_checklist.unshift("Fill in the count sheet of this report: walk the distance given for each business and count the shops that are open.");
  r.checks.next_step = noRoad ? "Settle the way in first. Check the pin, then ask the owner of the land between the road and the lot for a written right of way." : lighter && !idea ? "Walk the streets around the lot with the count sheet and count the open shops of each kind. Enough people and few shops is the sign to look for." : NEXT[subject.kind] || "Visit the lot and check the rivals on the ground before you spend.";

  r.what_if = whatIf(d, subject);
  // The customer's own idea joins the table when it is not among the ranked ones, so the map of
  // competitors, the startup costs and the calculator can show it too.
  if (idea) {
    const row = r.businesses.find((b) => b.name === subject.name);
    if (row) row.asked = true; else r.businesses.push({ ...entry(subject, idea.why), asked: true });
  }

  // What Claude marked: said among the limits, listed for the office, and counted under "left out".
  if (d.ai) {
    const n = d.ai.left_out.length;
    r.about.ai = d.ai;
    r.numbers.push(d.ai.read, n);
    r.checks.limits.push("An AI (Claude) read the " + nf(d.ai.read) + " shop names behind the counts" + (n ? " and left out " + nf(n) + (n === 1 ? " entry" : " entries") + " that the map lists under the wrong business, in the wrong town or twice" : " and found none to leave out") + ". It can be wrong too, so a person checks the list again.");
    r.about.sources = r.about.sources.slice(0, 19).concat({ name: "Claude, an AI by Anthropic: check of the shop names" });
    if (n) notes.unshift("Left out of the counts by an AI check: " + nf(n) + (n === 1 ? " entry" : " entries") + " that the map lists under the wrong business, in the wrong town or twice.");
  }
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
