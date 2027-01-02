#!/usr/bin/env node
/* Turns the calculator's figures into the first draft of a Location Business Report record.
 *
 *   python tools/location/loc.py data 13.826 121.003 census=94016 grow=1.08 > data.json
 *   node tools/location/draft_report.js data.json LR-ABCDEFGH [order.json] > report.json
 *
 * order.json may hold { shops, checks }: what the customer said of the shops nearby, and the office's own checks.
 *
 * Every table (people, spending, businesses, rivals) and the list of calculator numbers is filled
 * from data.json. The sentences are left as "WRITE: ..." notes for the person who makes the report:
 * the verdict, three reasons, the score, the notes and the checks. The back office refuses a report
 * that still holds a WRITE note, or a figure the calculator did not produce.
 *
 * The businesses come out best-backed first: fewest on the map against the usual number for places
 * with the same number of people, among the kinds with household spending in reach. */
"use strict";
const fs = require("fs");
const MONEY = require("../../js/location_money.js");
const WAY = require("../../js/location_way.js");
const SHOPS = require("../../js/location_shops.js");
const { searchFor } = require("./search_demand.js");
const { economyFor, volcanoFor } = require("./economy.js");

// One business of the calculator as a row of the report. `at` and `dots` say where the competitors
// stand (metres east and south of the pin, as text), for the map of competitors; `start` holds the
// published startup costs, each with its source.
function entry(b, note) {
  const out = { name: b.name, kind: b.kind, radius_km: b.radius_km, here: b.here, usual: b.usual, usual_low: b.usual_low, usual_high: b.usual_high, spending_month: b.spending_month || 0 };
  if (b.size) out.size = b.size;
  // How many people the shops of this kind usually have within the same distance, and the likely number of
  // sari-sari stores, which maps miss.
  for (const k of ["people_low", "people_typical", "people_here", "likely"]) if (b[k] != null) out[k] = b[k];
  if (b.spending_group) out.group = b.spending_group;
  const rivals = (b.rivals || []).map((r) => { const o = { name: r.name, km: r.km }; for (const k of ["at", "id", "ok", "on"]) if (r[k]) o[k] = r[k]; return o; });
  // Shops left out as closed, added by name or confirmed open, and how many of the rest may have closed.
  for (const k of ["on_map", "gone", "extra", "sure", "may_close"]) if (b[k] != null) out[k] = b[k];
  // Counted from a licence list as well, or a kind that maps miss (js/location_shops.js).
  for (const k of ["official", "missed", "loose"]) if (b[k]) out[k] = b[k];
  if (!rivals.length && b.nearest) rivals.push(b.nearest_at ? { name: b.nearest, km: b.nearest_km, at: b.nearest_at } : { name: b.nearest, km: b.nearest_km });
  if (rivals.length) out.rivals = rivals;
  if (b.dots) out.dots = b.dots;
  // None on a map that misses shops here: said as such everywhere, and never called a gap.
  if (SHOPS.unsure(b)) out.unsure = true;
  const start = MONEY.start(b.name);
  if (start.length) out.start = start;
  out.note = note;
  return out;
}

// The pictures and the traffic of `loc.py full`, as the report holds them. A part the calculator could
// not read is absent, and the page leaves its section out.
function sceneParts(d) {
  const s = d.scene || {}, out = {};
  if (s.photo || s.maps || s.people) { out.scene = {}; for (const k of ["photo", "maps", "people"]) if (s[k]) out.scene[k] = s[k]; }
  if (s.traffic && ((s.traffic.roads || []).length || (s.traffic.draws || []).length)) out.traffic = s.traffic;
  if (s.drivers && (s.drivers.places || []).length) out.drivers = s.drivers;
  // How customers get there, how lively the spot is, and what the pin stands on.
  if (d.access) out.access = d.access;
  if (d.neighbours) out.neighbours = d.neighbours;
  // How full the map is right around the pin (js/location_shops.js, thin).
  if ((d.coverage || {}).places_1km != null) out.coverage = { places_1km: d.coverage.places_1km };
  if (d.standing && Object.keys(d.standing).length) out.standing = d.standing;
  return out;
}

// What could change at this spot: each line is filled from the calculator's figures. What a slow month,
// higher rent or dearer supplies would do is worked out by the calculator on the page.
function whatIf(d, b) {
  const out = [], near = d.near || {}, rc = d.roof_check || {}, hh = d.household || {}, here = Number(b.here) || 0;
  const keep = Math.round((100 * (here + 1)) / (here + 2));
  if (keep >= 95) out.push({ name: "A new competitor opens", tone: "watch", text: "There are already " + here.toLocaleString("en-US") + " within " + WAY.reach(b.radius_km) + ", so one more changes little. What matters here is being better or nearer than the shops on your own street." });
  else out.push({ name: "A new competitor opens", tone: "down", pct: keep, of: 100, text: SHOPS.unsure(b) ? "None is on our map, but one may already be open. With one other shop and buyers split evenly, you would keep about " + keep + " of every 100 customers." : here === 0 ? "You would be the only one on the map now. With one more shop and buyers split evenly, you would keep about " + keep + " of every 100 customers." : (here === 1 ? "There is 1" : "There are " + here) + " within " + WAY.reach(b.radius_km) + ". With one more and buyers split evenly, you would keep about " + keep + " of every 100 customers." });
  if (b.spending_group && b.spending_month > 0 && hh.spend_year && d.people) {
    const at = Number(d.people[String(b.radius_km)]) || 0, per100 = at > 0 ? Math.round(((b.spending_month / at) * hh.people * 100) / 1000) * 1000 : 0;
    const more = rc.people_from_roofs > 1.5 * rc.people_on_map_1km;
    if (per100) out.push({ name: "More families move in", tone: "up", pesos: per100, of: 100, text: "Every 100 new families add about \u20b1" + per100.toLocaleString("en-US") + " a month to what is spent on this group of goods." + (more ? " The roofs already show more homes than the population map does." : "") });
  }
  const water = (near.water || [])[0], low = near.low_spot || near.low_coast;
  if (low || (water && water.m <= 300) || near.slope_pct != null) {
    out.push({ name: "A long rainy season", tone: low || (water && water.m <= 100) ? "down" : "watch",
      text: low ? "The spot is on low ground compared with the land around it, so ask how high the water gets before you build." : water && water.m <= 300 ? "Water is " + water.m + " m away. Ask the neighbours if it has ever overflowed, and keep stock off the floor." : "The map shows no water close by and the spot is not on low ground. Drainage at the lot still needs a look." });
  }
  return out;
}

// What the customer said of the shops nearby and what the office checked goes into every count first, so the
// ranking, the sentences and the tables all start from the same numbers (js/location_shops.js).
function count(d, order) {
  const told = SHOPS.merge(order.shops || [], order.checks || []);
  for (const b of d.businesses || []) SHOPS.apply(b, told);
  SHOPS.mark(d, d.businesses);
  return told;
}

function draft(d, orderNo, today, order) {
  const told = count(d, order || {}), by = (who) => told.filter((x) => x.by === who).length;
  const people = d.people || {}, roofs = d.roof_check || {}, spend = d.spending_month || {};
  const rings = [0.3, 0.5, 1].filter((km) => people[km] != null).map((km) => {
    const mid = Math.round(people[km]);
    // The population map has been up to about 15% off the census in the towns checked; within
    // 1 km the count of house roofs is the high end when it says more people live there.
    const high = Math.round(Math.max(mid * 1.15, km === 1 && roofs.people_from_roofs ? roofs.people_from_roofs : 0));
    return { km, low: Math.round(mid * 0.85), mid, high };
  });
  // On a map that misses shops, none here counts only as far as the map is filled.
  const gap = (b) => (b.usual > 0 ? (b.usual - b.here) / b.usual : b.here === 0 ? 0 : -1) * SHOPS.countsFor(d, b);
  const businesses = (d.businesses || []).filter((b) => b.size !== "bigger" && b.usual >= 0.5 && b.here < b.usual).sort((a, b) => gap(b) - gap(a) || b.spending_month - a.spending_month).slice(0, 8)
    .map((b) => entry(b, "WRITE: one or two sentences on why this fits, using only figures from this record."));
  const thin = "Maps are slow to drop a closed shop. In a check of 31 cities abroad about 3 in 10 of the places on this map had closed, and nobody has published such a check for the Philippines.";
  const parts = sceneParts(d), sources = [{ name: "Overture Maps places, buildings and roads (OpenStreetMap contributors and others)", date: d.map_release }, { name: "Meta population map" }, { name: "PSA Family Income and Expenditure Survey", date: "2023" }, { name: "PSA census of population" }, { name: "ESA WorldCover land cover", date: "2021" }];
  if (parts.scene && parts.scene.photo) sources.push({ name: "Copernicus Sentinel-2 satellite photos", date: parts.scene.photo.from + " to " + parts.scene.photo.to });
  if (parts.traffic && (parts.traffic.roads || []).some((x) => x.basis === "counts")) sources.push({ name: "JICA and DPWH traffic count survey, 65 places", date: "2019" });
  if (parts.traffic && (parts.traffic.roads || []).some((x) => x.basis === "counted")) sources.push({ name: "MMDA average daily traffic", date: "2023" });
  // What the province types into Google. Absent when the place is not in the table yet.
  const search = searchFor(d.place);
  if (search) { parts.search = search; sources.push({ name: "Google Ads keyword figures, searches a month in " + search.area, date: search.as_of }); }
  // The growth of the town and region, prices, loans and jobs; and the nearest active volcano.
  const eco = economyFor(d, today), volcano = volcanoFor(d);
  if (eco) { parts.economy = eco.economy; sources.push(...eco.sources.filter((x) => sources.length < 19)); }
  if (parts.access) sources.push({ name: "Overture Maps road network, measured along the roads", date: d.map_release });
  if (volcano) sources.push({ name: "PHIVOLCS list of active volcanoes" });
  if (sources.length < 20) sources.push({ name: SHOPS.SRC.name, date: SHOPS.SRC.date });
  return {
    v: 1,
    about: { order_no: orderNo, made_on: today, map_release: d.map_release, census_year: 2024, version: 1,
      ...(told.length ? { shops: { you: by("you"), us: by("us") } } : {}), sources },
    place: { lat: d.lat, lon: d.lon, barangay: (d.place || {}).barangay || "", town: (d.place || {}).town || "", province: (d.place || {}).province || "", region: (d.place || {}).region || "" },
    verdict: {
      sentence: "WRITE: the answer in one sentence.",
      reasons: [{ topic: "rivals", text: "WRITE: reason one, about competitors, with its number." }, { topic: "people", text: "WRITE: reason two, about the people nearby, with its number." }, { topic: "spending", text: "WRITE: reason three, about spending, with its number." }],
      confidence: "medium", confidence_why: "WRITE: why this confidence, for example map coverage here against the usual.",
      score: 0, score_parts: [{ name: "People", points: 0, max: 25 }, { name: "Gap", points: 0, max: 25 }, { name: "Access", points: 0, max: 25 }, { name: "Data", points: 0, max: 25 }],
    },
    businesses,
    // Bigger businesses are not ranked: buyers travel to them. Their count shows on "What your lot has room for".
    bigger: (d.businesses || []).filter((b) => b.size === "bigger").map((b) => ({ name: b.name, here: b.here, usual_low: b.usual_low, usual_high: b.usual_high })),
    people: {
      rings,
      roof_check: roofs.house_roofs_1km != null ? { roofs: roofs.house_roofs_1km, people_from_roofs: roofs.people_from_roofs, people_on_map: roofs.people_on_map_1km, note: "WRITE: which of the two figures to trust here, and why." } : undefined,
      spending: Object.keys(spend).map((group) => ({ group, m500: spend[group]["0.5"], km1: spend[group]["1"] })),
    },
    ...parts,
    what_if: (d.businesses || []).length ? whatIf(d, (businesses[0] && d.businesses.find((x) => x.name === businesses[0].name)) || d.businesses[0]) : [],
    location: { notes: ["WRITE: how the lot is reached, land cover, slope and what is beside it, from `access` and `near`."], ...(volcano ? { volcano } : {}) },
    checks: {
      avoid: ["WRITE: a business the figures do not back, and the figure that says so."],
      land_facts: ["WRITE: facts about the land only. Do not recommend a land use."],
      visit_checklist: ["Count the shops open within 500 m at 7 AM and at 5 PM.", "Ride a tricycle from the main road to the lot. Note the time, the fare, and if the driver knows the place.", "Measure the road frontage and the road width.", "Ask the barangay hall which new subdivisions or roads are planned.", "Check the tax declaration and the zoning certificate at the municipal hall."],
      limits: ["This is a data report made from maps and public statistics. It is not an appraisal, a feasibility study or legal advice, and it does not promise income.", "Shops that are not on the map are not counted" + (told.length ? ", except those you added" : "") + ". Check the rivals on the ground before you spend.",
        thin + (told.length ? " Where shops here were checked, the usual number is lowered to match, because the shops of the similar places were not." : "")],
      next_step: "WRITE: the one thing to do next.",
    },
    // 300 m and 500 m are how the distances of the businesses are written in a sentence.
    numbers: (d.numbers || []).concat([300, 500, 31]),
  };
}

module.exports = { draft, entry, whatIf, count };
if (require.main === module) {
  const [file, orderNo, orderFile] = process.argv.slice(2);
  if (!file || !/^LR-[A-Z0-9]{8}$/.test(orderNo || "")) { console.error("Use: node tools/location/draft_report.js data.json LR-XXXXXXXX [order.json]"); process.exit(2); }
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
  process.stdout.write(JSON.stringify(draft(JSON.parse(fs.readFileSync(file, "utf8")), orderNo, today, orderFile ? JSON.parse(fs.readFileSync(orderFile, "utf8")) : {}), null, 1) + "\n");
}
