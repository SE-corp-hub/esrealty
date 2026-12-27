/* How customers get to the spot, in words (js/location_way.js): one case for each kind of access, what the
 * customer says about the road against what the map shows, the places nearby, the people within a walk, the
 * points for the score, and the pin check of step 1 on the real road pictures of the country
 * (data/location-snapshot/ways). The road network itself is tested in tests/location_access.py. No network. */
const fs = require("fs"), PATH = require("path"), ZLIB = require("zlib");
const ROOT = PATH.join(__dirname, "..");
const W = require("../js/location_way.js");
const at = (name) => JSON.parse(fs.readFileSync(PATH.join(ROOT, "tests/fixtures/location-full-" + name + ".json"), "utf8"));
const checks = [];
const c = (name, ok, detail) => checks.push({ name, ok: !!ok, detail: detail == null ? "" : String(typeof detail === "string" ? detail : JSON.stringify(detail)).slice(0, 400) });

/* ---- one case for each kind of access ---- */
const road = (more) => Object.assign({ m: 12, name: "Mabini Street", class: "residential", label: "Neighbourhood street" }, more);
const main = (more) => Object.assign({ name: "National Highway", label: "National road", class: "primary", m: 500, min: 2, steps: [{ name: "Mabini Street", m: 500 }] }, more);
const CASES = {
  "a street near a main road": [{ level: "road", road: road(), main: main() }, "good", /^Yes, by Mabini Street, 500 m from National Highway\.$/],
  "on a main road": [{ level: "road", road: road({ name: "National Highway", class: "primary" }), main: main({ m: 0, steps: [] }) }, "good", /a main road\.$/],
  "a street with no name": [{ level: "road", road: road({ name: "" }), main: main() }, "good", /^Yes, by a neighbourhood street/],
  "set back": [{ level: "setback", road: road({ m: 90 }), main: main() }, "careful", /stands 90 m back from Mabini Street/],
  "a dirt track": [{ level: "track", road: road({ name: "", class: "track", label: "Dirt track" }), main: main() }, "careful", /dirt track/],
  "a footpath": [{ level: "path", road: road({ m: 300 }), path_m: 5 }, "problem", /Only a footpath/],
  "off the road": [{ level: "off", road: road({ m: 312 }), main: main() }, "problem", /The nearest is 312 m away\.$/],
  "a river in between": [{ level: "off", road: road({ m: 350 }), blocked: { m: 100, what: "a river" }, main: main() }, "problem", /with a river in between/],
  "no road for more than 400 m": [{ level: "none", road: road({ m: 1200 }) }, "problem", /nearest is 1\.2 km away/],
  "no road at all": [{ level: "none" }, "problem", /No road is on the map near the spot/],
  "a private street": [{ level: "road", road: road({ private: true }), main: main() }, "careful", /Mabini Street as private/],
  "a dead end": [{ level: "road", road: road(), dead_end: { behind_m: 120 }, main: main() }, "careful", /ends just past it/],
  "a road the map shows cut off": [{ level: "road", road: road(), cut_off: { km: 2 } }, "careful", /no link from this road to a main road/],
  "an island with no cars": [{ level: "path", road: road({ class: "pedestrian" }), no_cars: true }, "careful", /on foot or by motorcycle/],
};
const LEVELS = ["good", "careful", "problem", "check"], LOTS = [{}, { road: "Main road" }, { road: "Barangay road" }, { road: "Narrow street or alley" }, { road: "No road yet" }, { road: "I don't know" }];
for (const name of Object.keys(CASES)) {
  const [access, level, words] = CASES[name], r = { access }, a = W.answer(r, {});
  c(name + ": the mark and the words", a.level === level && words.test(a.text), a);
  const texts = LOTS.flatMap((lot) => [W.answer(r, lot).text, W.head(r)].concat(W.watch(r, lot), W.fix(r, lot), W.tiles(r).flatMap((t) => [t.big, t.says]), W.steps(r).map((x) => x.name)));
  c(name + ": no empty value in any sentence, whatever the customer says about the road", texts.every((t) => t && !/undefined|NaN|null|\[object/.test(t)) && LOTS.every((lot) => LEVELS.includes(W.answer(r, lot).level) && W.points(access, lot) >= 0 && W.points(access, lot) <= 25), texts.filter((t) => !t || /undefined|NaN|null/.test(t)).slice(0, 3));
}
c("no way in means steps to get one, and never when a road is there", W.fix({ access: CASES["off the road"][0] }, {}).length === 4 && /up to about \u20b14\.7 million/.test(W.fix({ access: CASES["off the road"][0] }, {}).join(" ")) && W.fix({ access: CASES["a street near a main road"][0] }, {}).length === 0);
c("a customer who says there is no road is believed over the map", W.noRoad(CASES["a street near a main road"][0], { road: "No road yet" }) && W.answer({ access: CASES["a street near a main road"][0] }, { road: "No road yet" }).level === "problem");
c("a customer who says there is one is asked to check the pin, not refused", !W.noRoad(CASES["off the road"][0], { road: "Barangay road" }) && /Check that the pin sits on the lot/.test(W.answer({ access: CASES["off the road"][0] }, { road: "Barangay road" }).text));
c("an old report with no road figures still answers", W.answer({}, {}).level === "check" && W.tiles({}).length === 0 && W.steps({}).length === 0 && W.fix({}, {}).length === 0 && W.passing({}) === "" && W.lively({}) === null);

/* ---- the points ---- */
const p = (name, lot) => W.points(CASES[name][0], lot || {});
c("a main road earns the most and no road the least", p("on a main road") === 25 && p("on a main road") > p("a street near a main road") && p("a street near a main road") > p("set back") && p("set back") > p("a dirt track") && p("a dirt track") > p("off the road") && p("off the road") > p("no road at all"));
c("a gate, a dead end and a cut-off road each cost points", ["a private street", "a dead end", "a road the map shows cut off"].every((k) => p(k) < p("a street near a main road")));
c("crowd makers within five minutes on foot add up to six points", W.points(Object.assign({}, CASES["a street near a main road"][0], { near: [1, 2, 3, 4].map((x) => ({ kind: "school", min: x })) }), {}) === p("a street near a main road") + 6);

/* ---- real places ---- */
const town = at("bauan"), off = at("noroad"), farm = at("farm");
c("the town spot is on a named road, the old sample pin on none, the farm on a private street", town.access.level === "road" && town.access.road.name === "Binay Street" && off.access.level === "off" && off.access.road.m === 312 && farm.access.road.private === true);
const near = W.places(town, { name: "eatery/restaurant" });
c("the places within a walk are numbered nearest first, each with who it brings", near.length >= 8 && near.every((x, i) => x.n === i + 1 && x.brings && x.min <= 10 && (!i || near[i - 1].m <= x.m)));
c("a food place is a rival to an eatery and helps a hardware store", near.some((x) => x.kind === "food" && x.same) && !W.places(town, { name: "hardware" }).some((x) => x.same));
c("the shops within 500 m are set against places with as many people", W.lively(town).level === 2 && /317 shops and places/.test(W.lively(town).text) && /^One shop or place stands/.test(W.lively(off).text), W.lively(off));
c("who passes is a rounded number of the people within 1 km", /^About 2,300 of the 23,000 people within 1 km pass/.test(W.passing(town)), W.passing(town));

/* ---- enough people within a walk ---- */
const ring = (mid, km) => ({ people: { rings: [{ km: 0.5, mid: mid / 4 }, { km: 1, mid }] }, neighbours: { here: 5, usual_high: 20 } });
const shop = { radius_km: 1, people_low: 3000, people_typical: 8000 };
c("few, some and enough people are told apart by what the same shops have around them", W.enough(ring(1000), shop).level === 0 && W.enough(ring(4000), shop).level === 1 && W.enough(ring(9000), shop).level === 2 && W.enough(ring(9000), { radius_km: 1 }) === null);
c("among a hundred shops the people who live there never rule a shop out", W.enough(Object.assign(ring(1000), { neighbours: { here: 300, usual_high: 100 } }), shop).level === 1);
c("new subdivisions: when the roofs show far more homes, the middle of the two counts is used", Math.round(W.within({ people: { rings: [{ km: 1, mid: 1000 }], roof_check: { people_from_roofs: 5000 } } }, 1)) === 3000);

/* ---- the pin check of step 1, on the real road pictures ---- */
function png(file) {
  const b = fs.readFileSync(file); let i = 8, w = 0, h = 0, depth = 0; const pal = [], data = [];
  while (i < b.length) { const n = b.readUInt32BE(i), t = b.toString("latin1", i + 4, i + 8), d = b.subarray(i + 8, i + 8 + n); if (t === "IHDR") { w = d.readUInt32BE(0); h = d.readUInt32BE(4); depth = d[8]; } else if (t === "PLTE") for (let k = 0; k < n; k += 3) pal.push(d[k]); else if (t === "IDAT") data.push(d); i += 12 + n; }
  const raw = ZLIB.inflateSync(Buffer.concat(data)), row = Math.ceil(w * depth / 8), px = Buffer.alloc(row * h);
  for (let y = 0; y < h; y++) { const f = raw[y * (row + 1)]; for (let x = 0; x < row; x++) { const l = x ? px[y * row + x - 1] : 0, u = y ? px[(y - 1) * row + x] : 0, ul = x && y ? px[(y - 1) * row + x - 1] : 0, e = l + u - ul, pa = Math.abs(e - l), pb = Math.abs(e - u), pc = Math.abs(e - ul); px[y * row + x] = raw[y * (row + 1) + 1 + x] + [0, l, u, (l + u) >> 1, pa <= pb && pa <= pc ? l : pb <= pc ? u : ul][f]; } }
  return { w, h, at: (x, y) => W.shade(pal[(px[y * row + (x * depth >> 3)] >> (8 - depth - (x * depth) % 8)) & ((1 << depth) - 1)]) };
}
const dir = PATH.join(ROOT, "data/location-snapshot/ways"), files = fs.readdirSync(dir).filter((f) => /\.png$/.test(f));
const ask = (lat, lon) => { const f = PATH.join(dir, W.tile(lat, lon).name + ".png"); return fs.existsSync(f) ? W.check(png(f).at, lat, lon) : { level: "none", road: null }; };
const PINS = [["Bauan town", 13.7925, 121.0085, "ok"], ["Lipa centre", 13.9411, 121.1631, "ok"], ["Makati", 14.5547, 121.0244, "ok"], ["the old sample pin", 13.826, 121.003, "far"], ["Taal lake", 13.98, 121.02, "none"], ["the open sea off Batangas", 13.5, 120.75, "none"], ["the Sierra Madre", 16.6, 122.1, "none"]];
c("the road pictures cover the country and stay small enough for a phone", files.length >= 280 && files.every((f) => /^\d+\.\d_\d+\.\d\.png$/.test(f)) && files.every((f) => fs.statSync(PATH.join(dir, f)).size < 200 * 1024), files.length);
const got = PINS.map((x) => [x[0], ask(x[1], x[2]), x[3]]);
c("each known pin gets the right answer before anyone pays", got.every((x) => x[1].level === x[2]), got.map((x) => x[0] + " " + x[1].level).join(", "));
const move = got[3][1].road;
c("the move button would put the pin beside the nearest road", !!move && move.m > 130 && move.m < 500 && ask(move.lat, move.lon).level === "ok", move);

const ok = checks.every((x) => x.ok) && checks.length >= 45;
console.log("\n[location_way_node] " + checks.length + " checks");
checks.forEach((x) => console.log("  [" + (x.ok ? "PASS" : "FAIL") + "] " + x.name + (x.ok ? "" : "  " + x.detail)));
console.log(ok ? "ALL PASS" : "FAILURES PRESENT");
process.exit(ok ? 0 : 1);
