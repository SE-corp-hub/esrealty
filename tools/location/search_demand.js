#!/usr/bin/env node
/* What people in a province type into Google, and where a business stands among it.
 *
 *   node tools/location/search_demand.js --words                          the 50 words to ask for in a new province
 *   node tools/location/search_demand.js --add result.json --month 2026-11   add a downloaded result to the table
 *   node tools/location/search_demand.js Batangas Lipa                    what the report of that place would hold
 *
 * search_words.csv holds one line per place and word: the average searches a month over 12 months, from the
 * Google Ads keyword figures. They count searches made inside the place. Google rounds them and counts close
 * spellings together, so "210" is a size, not a count. A new province costs one run of 50 words (about $0.30
 * with the Apify actor memo23/keyword-metrics: mode metrics, country ph, language en, location
 * "Batangas,Calabarzon,Philippines", includeBing false, compact true).
 *
 * A place that is not in the table gets no search figures, and the report says so. */
"use strict";
const fs = require("fs");
const path = require("path");
const TABLE = path.join(__dirname, "search_words.csv");

// The words buyers use for each business of the calculator. The first one is asked for in every place.
const WORDS = {
  "convenience/minimart": ["convenience store"], "grocery/supermarket": ["grocery", "supermarket"], "meat/frozen/rice": ["bigas", "bigasan near me", "rice store"], "sari-sari store": ["sari sari store"],
  "water refilling": ["water refilling station", "water delivery"], "bakery": ["bakery", "cake shop"], "LPG": ["lpg delivery", "gas delivery"], "laundry": ["laundry shop"], "pharmacy": ["pharmacy"],
  "salon/barber": ["barber shop", "salon", "nail salon"], "printing/computer": ["printing shop", "tarpaulin printing", "computer shop", "computer repair", "t-shirt printing", "sintra board printing", "sticker printing"],
  "tutorial/daycare": ["tutor", "daycare"], "dorm/apartment": ["boarding house", "apartment near me", "bedspace", "apartment for rent", "room for rent"], "eatery/restaurant": ["restaurant"], "coffee shop": ["coffee shop"],
  "milk tea/drinks": ["milk tea"], "bar/nightlife": ["resto bar", "bar near me"], "clothing/shoes": ["clothing store"], "phones/electronics": ["cellphone shop"], "furniture/appliances": ["furniture shop"], "hardware": ["hardware store"],
  "bank/lending/pawnshop": ["pawnshop"], "courier/cargo": ["courier service"], "dental clinic": ["dental clinic"], "medical clinic/lab": ["medical clinic", "drug test", "derma clinic", "laboratory clinic"], "optical": ["optical clinic"],
  "gym": ["gym"], "spa/massage": ["massage", "spa", "home service massage"], "pet shop/vet": ["veterinary clinic", "dog grooming"], "private school": ["private school"], "gas station": ["gas station"], "car wash": ["car wash"],
  "auto/motor repair": ["vulcanizing", "car aircon repair", "auto repair shop", "motorcycle repair"], "auto/motor parts": ["motorcycle parts"], "private pool/resort": ["private resort"], "hotel/inn": ["hotel"],
  "vacation rental/campsite": ["transient house", "camping site"], "events place": ["event venue", "wedding venue"], "sports court/field": ["badminton court"], "hospital": ["hospital"], "funeral/memorial": ["funeral services"],
  "plant nursery/garden": ["plant shop"], "storage/warehouse": ["warehouse for rent"], "agri supply/feeds": ["poultry supply"], "construction/contractor": ["contractor", "construction company"],
  "subdivision/real estate office": ["real estate", "real estate broker", "real estate agent"], "car/motorcycle dealer": ["motorcycle dealer"],
};
// Businesses and services the calculator does not count on the map, but people do search for.
const OTHER = {
  "Flower shop": ["flower shop"], "Lechon": ["lechon"], "Hollow blocks": ["hollow blocks"], "Architect": ["architect"], "Plumber": ["plumber", "septic tank cleaning"], "Lawyer": ["lawyer"], "Accountant": ["accountant"], "Notary public": ["notary public"],
  "Upholstery": ["upholstery"], "Junk shop": ["junk shop", "scrap buyer"], "Curtains and blinds": ["curtains", "window blinds"], "Island hopping tours": ["island hopping"], "Scuba diving": ["scuba diving"], "Aircon repair and cleaning": ["aircon repair", "aircon cleaning", "aircon installation"],
  "Physical therapy": ["physical therapy"], "Driving school": ["driving school"], "Waterproofing": ["waterproofing"], "Electrician": ["electrician"], "Car and van rental": ["car rental", "van for rent"], "Travel agency": ["travel agency"], "Modular cabinets": ["modular cabinet"],
  "Pest control": ["pest control", "termite control"], "Solar panel installation": ["solar panel installation"], "Appliance repair": ["washing machine repair", "tv repair", "refrigerator repair", "electric fan repair"], "Catering": ["catering services"], "Food delivery": ["food delivery"],
  "Landscaping": ["landscaping", "artificial grass"], "Locksmith": ["locksmith", "key duplication"], "Roofing": ["roofing"], "Rice mill": ["rice mill"], "Ready-mix concrete": ["ready mix concrete"], "Car tint": ["car tint"], "Gown rental": ["gown rental"], "Motorcycle rental": ["motorcycle rental"], "Towing": ["towing service"],
  "Signs and stickers": ["signage maker"], "Interior designer": ["interior designer"], "Land surveyor": ["land surveyor"], "Party needs": ["party needs", "balloon decoration"], "Glass and aluminum": ["glass and aluminum"], "Welding and steel work": ["welding shop", "steel fabrication"], "Cleaning services": ["cleaning services"], "Videoke rental": ["videoke rental"],
};
// Words left out on purpose: they mean something else to most people who type them (an app, a brand, a
// recipe, a job, a family name), so their figures would mislead.
// "bar" alone was measured at 1,300 a month in Batangas (to 2026-11) and left out: the bar exam, a chocolate bar and
// a bar of soap are typed the same way.
const LEFT_OUT = ["photo booth", "airbnb", "rice", "malabanan", "caregiver", "yaya", "insurance", "internet provider", "bar"];

const key = (s) => String(s || "").toLowerCase().replace(/\b(city|of|province)\b/g, " ").replace(/[^a-z\u00f1]+/g, " ").trim();
function table(file) {
  return fs.readFileSync(file || TABLE, "utf8").split(/\r?\n/).filter((l) => l && l[0] !== "#").slice(1).map((l) => { const c = l.split(","); return { place: c[0], level: c[1], as_of: c[2], word: c[3], n: Number(c[4]), trend: c[5] || "" }; });
}
const byWord = (rows) => { const m = {}; rows.forEach((x) => { m[x.word] = x; }); return m; };

/* The search part of a report: one row for each business or service with a figure, most searched first,
 * each under its most searched word. `more` holds its other words. Null when the place is not in the table. */
function searchFor(place, rows) {
  rows = rows || table();
  const p = place || {}, of = (name, level) => (key(name) ? rows.filter((x) => x.level === level && key(x.place) === key(name)) : []);
  let area = of(p.province, "province");
  if (!area.length && p.region === "NCR") area = of("Metro Manila", "province");
  if (!area.length) return null;
  const words = byWord(area), town = of(p.town, "city"), inTown = byWord(town), out = [];
  const put = (name, list, other) => {
    const got = list.map((w) => words[w]).filter(Boolean).sort((a, b) => b.n - a.n);
    if (!got.length) return;
    const row = { name, word: got[0].word, n: got[0].n };
    if (other) row.other = true;
    if (got.length > 1) row.more = got.slice(1).map((x) => [x.word, x.n]);
    if (inTown[row.word]) row.town = inTown[row.word].n;
    out.push(row);
  };
  Object.keys(WORDS).forEach((k) => put(k, WORDS[k]));
  Object.keys(OTHER).forEach((k) => put(k, OTHER[k], true));
  if (out.length < 10) return null;  // too few to rank anything
  out.sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
  const block = { area: area[0].place, as_of: area[0].as_of, rows: out };
  if (town.length) block.town = town[0].place;
  return block;
}

// The 50 words to ask for in a new place: the first word of every business, then the most searched services.
function ask() { return Object.keys(WORDS).map((k) => WORDS[k][0]).concat(Object.keys(OTHER).map((k) => OTHER[k][0])).slice(0, 50); }

// What is still not measured for a place already in the table: each business with no figure, all its words.
function missing(area, rows) {
  const have = byWord((rows || table()).filter((x) => x.level === "province" && key(x.place) === key(area)));
  return [].concat(...[WORDS, OTHER].map((set) => [].concat(...Object.keys(set).filter((k) => !set[k].some((w) => have[w])).map((k) => set[k])))).slice(0, 50);
}

/* Reads a downloaded result (JSON rows of either Apify keyword actor) into table rows. */
function read(list, month) {
  return list.map((x) => {
    const where = String(x.location_name || x.location || "").split(","), name = where[0].trim(), n = x.google_search_volume != null ? x.google_search_volume : x.avgMonthlySearches;
    return { place: name, level: / city$/i.test(name) ? "city" : "province", as_of: x.dataAsOf || month, word: String(x.keyword || "").toLowerCase().trim(), n: n === "" || n == null ? NaN : Number(n), trend: x.trend || x.trendDirection || "" };
  }).filter((x) => x.place && x.word && x.word.indexOf(",") === -1 && isFinite(x.n) && /^\d{4}-\d{2}$/.test(String(x.as_of)));
}
function merge(rows, fresh) {
  const id = (x) => x.level + "|" + x.place + "|" + x.word, all = new Map(rows.map((x) => [id(x), x]));
  fresh.forEach((x) => all.set(id(x), x));
  return [...all.values()].sort((a, b) => a.level.localeCompare(b.level) * -1 || a.place.localeCompare(b.place) || b.n - a.n || a.word.localeCompare(b.word));
}
const write = (rows) => "place,level,as_of,word,searches,trend\n" + rows.map((x) => [x.place, x.level, x.as_of, x.word, x.n, x.trend].join(",")).join("\n") + "\n";

module.exports = { searchFor, table, ask, missing, read, merge, write, WORDS, OTHER, LEFT_OUT };
if (require.main === module) {
  const a = process.argv.slice(2), at = (f) => a[a.indexOf(f) + 1];
  if (a.includes("--words")) console.log(ask().join("\n"));
  else if (a.includes("--missing")) console.log(missing(at("--missing")).join("\n"));
  else if (a.includes("--add")) {
    const fresh = read(JSON.parse(fs.readFileSync(at("--add"), "utf8")), a.includes("--month") ? at("--month") : "");
    if (!fresh.length) { console.error("No usable rows. Give --month YYYY-MM, the last month the figures cover."); process.exit(3); }
    const before = fs.existsSync(TABLE) ? table() : [], after = merge(before, fresh);
    fs.writeFileSync(TABLE, write(after)); console.log("Read " + fresh.length + " rows. The table went from " + before.length + " to " + after.length + ".");
  } else if (a.length) console.log(JSON.stringify(searchFor({ province: a[0], town: a[1] }), null, 1));
  else { console.error("Use: --words, --missing Batangas, --add result.json --month YYYY-MM, or a province and a town"); process.exit(2); }
}
