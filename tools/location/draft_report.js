#!/usr/bin/env node
/* Turns the calculator's figures into the first draft of a Location Business Report record.
 *
 *   python tools/location/loc.py data 13.826 121.003 census=94016 grow=1.08 > data.json
 *   node tools/location/draft_report.js data.json LR-ABCDEFGH > report.json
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

// One business of the calculator as a row of the report.
function entry(b, note) {
  const out = { name: b.name, kind: b.kind, radius_km: b.radius_km, here: b.here, usual: b.usual, usual_low: b.usual_low, usual_high: b.usual_high, spending_month: b.spending_month || 0 };
  const rivals = (b.rivals || []).map((r) => ({ name: r.name, km: r.km }));
  if (!rivals.length && b.nearest) rivals.push({ name: b.nearest, km: b.nearest_km });
  if (rivals.length) out.rivals = rivals;
  out.note = note;
  return out;
}

function draft(d, orderNo, today) {
  const people = d.people || {}, roofs = d.roof_check || {}, spend = d.spending_month || {};
  const rings = [1, 2, 3, 5, 10].filter((km) => people[km] != null).map((km) => {
    const mid = Math.round(people[km]);
    // The population map has been up to about 15% off the census in the towns checked; within
    // 1 km the count of house roofs is the high end when it says more people live there.
    const high = Math.round(Math.max(mid * 1.15, km === 1 && roofs.people_from_roofs ? roofs.people_from_roofs : 0));
    return { km, low: Math.round(mid * 0.85), mid, high };
  });
  const gap = (b) => (b.usual > 0 ? (b.usual - b.here) / b.usual : b.here === 0 ? 0 : -1);
  const businesses = (d.businesses || []).filter((b) => b.usual >= 0.5 && b.here < b.usual).sort((a, b) => gap(b) - gap(a) || b.spending_month - a.spending_month).slice(0, 8)
    .map((b) => entry(b, "WRITE: one or two sentences on why this fits, using only figures from this record."));
  return {
    v: 1,
    about: { order_no: orderNo, made_on: today, map_release: d.map_release, census_year: 2024, version: 1,
      sources: [{ name: "Overture Maps places, buildings and roads", date: d.map_release }, { name: "Meta population map" }, { name: "PSA Family Income and Expenditure Survey", date: "2023" }, { name: "PSA census of population" }, { name: "ESA WorldCover land cover", date: "2021" }] },
    place: { lat: d.lat, lon: d.lon, barangay: (d.place || {}).barangay || "", town: (d.place || {}).town || "", province: (d.place || {}).province || "", region: (d.place || {}).region || "" },
    verdict: {
      sentence: "WRITE: the answer in one sentence.",
      reasons: [{ topic: "rivals", text: "WRITE: reason one, about competitors, with its number." }, { topic: "people", text: "WRITE: reason two, about the people nearby, with its number." }, { topic: "spending", text: "WRITE: reason three, about spending, with its number." }],
      confidence: "medium", confidence_why: "WRITE: why this confidence, for example map coverage here against the usual.",
      score: 0, score_parts: [{ name: "People", points: 0, max: 25 }, { name: "Gap", points: 0, max: 25 }, { name: "Access", points: 0, max: 25 }, { name: "Data", points: 0, max: 25 }],
    },
    businesses,
    people: {
      rings,
      roof_check: roofs.house_roofs_1km != null ? { roofs: roofs.house_roofs_1km, people_from_roofs: roofs.people_from_roofs, people_on_map: roofs.people_on_map_1km, note: "WRITE: which of the two figures to trust here, and why." } : undefined,
      spending: Object.keys(spend).map((group) => ({ group, km1: spend[group][1], km3: spend[group][3] })),
    },
    location: { notes: ["WRITE: land cover, slope, roads and what is beside the lot, from `loc.py near`."] },
    checks: {
      avoid: ["WRITE: a business the figures do not back, and the figure that says so."],
      land_facts: ["WRITE: facts about the land only. Do not recommend a land use."],
      visit_checklist: ["Count the shops open within 500 m at 7 AM and at 5 PM.", "Measure the road frontage and the road width.", "Ask the barangay hall which new subdivisions or roads are planned.", "Check the tax declaration and the zoning certificate at the municipal hall."],
      limits: ["This is a data report made from maps and public statistics. It is not an appraisal, a feasibility study or legal advice, and it does not promise income.", "Shops that are not on the map are not counted. Check the rivals on the ground before you spend."],
      next_step: "WRITE: the one thing to do next.",
    },
    numbers: d.numbers || [],
  };
}

module.exports = { draft, entry };
if (require.main === module) {
  const [file, orderNo] = process.argv.slice(2);
  if (!file || !/^LR-[A-Z0-9]{8}$/.test(orderNo || "")) { console.error("Use: node tools/location/draft_report.js data.json LR-XXXXXXXX"); process.exit(2); }
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
  process.stdout.write(JSON.stringify(draft(JSON.parse(fs.readFileSync(file, "utf8")), orderNo, today), null, 1) + "\n");
}
