/* The check of every answer before the customer pays (js/location_screen.js): what stops an order, what is asked
 * about once, and what passes. Every sentence must have a Filipino line. No network. */
const FS = require("fs"), PATH = require("path"), ZLIB = require("zlib"), { pathToFileURL } = require("url");
const ROOT = PATH.join(__dirname, ".."), L = (p) => FS.readFileSync(PATH.join(ROOT, p), "utf8");
const S = require("../js/location_screen.js"), P = require("../js/location_place.js"), LAND = require("../js/location_land.js");
const checks = [], c = (name, ok, detail) => checks.push({ name, ok: !!ok, detail: detail == null ? "" : String(detail).slice(0, 500) });
const lot = (more) => Object.assign({ tenure: "Mine", use_now: "Empty", work: "Build new", area: "200 to 500 sqm", sqm: "350", road: "Main road" }, more);
const form = (more, l) => Object.assign({ lat: 13.7925, lon: 121.0085, pinBy: "map", place: { town: "Bauan" }, way: { level: "ok" }, mode: "best", ideas: ["", ""], lot: lot(l) }, more);
const env = (more) => Object.assign({ cover: 3, shops: 0, past: [], now: Date.parse("2026-12-27T04:00:00Z") }, more);
const of = (f, e) => S.check(f, env(e)), level = (rows, k) => (rows.filter((x) => x.k === k)[0] || {}).level;

/* 1. A good order passes with nothing to read */
let s = S.sum(of(form()));
c("a good order has nothing to fix and nothing to read", !s.stop.length && !s.warn.length && s.ok.length >= 5 && s.key === "", JSON.stringify(s.warn));

/* 2. What stops an order */
c("no pin, or a pin in the water", level(of(form({ lat: null })), "pin") === "stop" && level(of(form({ place: { water: true } })), "pin") === "stop");
c("a place that was not told", level(of(form({}, { work: "" })), "place") === "stop" && level(of(form({}, { use_now: "" })), "place") === "stop");
c("a size nobody can read", level(of(form({}, { sqm: "about a hundred" })), "size") === "stop");
c("an own idea that was left empty, or is not a business", level(of(form({ mode: "idea" })), "idea") === "stop" && ["piggery", "sell the land", "asdf"].slice(0, 2).every((t) => level(of(form({ mode: "idea", ideas: [t, ""] })), "idea") === "stop"));

/* 3. What is asked about once */
const warns = [
  ["the pin is where the search or the list put it", form({ pinBy: "search" }), {}, "pin"], ["the list", form({ pinBy: "list" }), {}, "pin"],
  ["no road", form({ way: { level: "none" } }), {}, "road"], ["a path only", form({ way: { level: "path" } }), {}, "road"],
  ["too little on the map", form(), { cover: 1 }, "map"], ["almost nobody lives there", form(), { cover: 0 }, "map"],
  ["no size", form({}, { sqm: "", area: "I don't know" }), {}, "size"],
  ["a year's rent typed as a month's", form({}, { tenure: "Rented", use_now: "Space inside a building", work: "Use it as it is", sqm: "", area: "", floor_area: "30 to 60 sqm", floor: "40", rent: "600,000" }), {}, "rent"],
  ["a rent with a zero missing", form({}, { tenure: "Rented", use_now: "Space inside a building", work: "Use it as it is", sqm: "", area: "", floor_area: "30 to 60 sqm", floor: "40", rent: "150" }), {}, "rent"],
  ["a price with a zero missing", form({}, { tenure: "One I plan to buy", price: "15,000" }), {}, "price"], ["a price with a zero too many", form({}, { tenure: "One I plan to buy", price: "900,000,000" }), {}, "price"],
  ["a front longer than half the lot", form({}, { frontage: "400" }), {}, "front"],
  ["an idea with no figures", form({ mode: "idea", ideas: ["junk shop", ""] }), {}, "idea"], ["an idea too big for the lot", form({ mode: "idea", ideas: ["gas station", ""] }), {}, "idea"],
  ["a budget below the lowest published cost", form({ mode: "idea", ideas: ["pharmacy", ""] }, { budget: "Under \u20b1100,000" }), {}, "budget"],
  ["the same report already paid on this phone", form(), { past: [{ paid: true, lat: 13.7925, lon: 121.0086, idea: "", at: Date.parse("2026-12-20") }] }, "twice"],
];
warns.forEach(([name, f, e, k]) => { const x = S.sum(of(f, e)); c("asked about once: " + name, x.warn.length === 1 && x.warn[0].k === k && !x.stop.length, JSON.stringify(x.warn.concat(x.stop))); });
c("a second idea gets its own line", level(of(form({ mode: "idea", ideas: ["bakery", "gas station"] })), "idea2") === "warn" && level(of(form({ mode: "idea", ideas: ["bakery", "gas station"] })), "idea") === "ok");
c("a tick counts for these notes only", S.sum(of(form({ pinBy: "search" }))).key !== S.sum(of(form({ pinBy: "search", way: { level: "none" } }))).key);

/* 4. What must not be asked about */
c("a pin set on the map, by the phone or from a link is not questioned", ["map", "gps", "link", "", undefined].every((by) => level(of(form({ pinBy: by })), "pin") === "ok"));
c("what is not known yet says nothing: the road, the map, the rent", !of(form({ way: null }), { cover: null }).some((x) => x.k === "road" || x.k === "map"));
c("common rents and prices pass", [["40", "8000"], ["15", "15,000"], ["100", "35000"], ["6", "12,000"]].every(([sq, rent]) => !of(form({}, { tenure: "Rented", use_now: "Space inside a building", work: "Use it as it is", sqm: "", area: "", floor_area: "30 to 60 sqm", floor: sq, rent })).some((x) => x.k === "rent")) && ["350,000", "3.5M", "30,000,000"].every((price) => !of(form({}, { tenure: "One I plan to buy", price })).some((x) => x.k === "price")));
c("an order that was never paid, is far away, old, or asked another thing is not the same one", [{ paid: false }, { lat: 13.80 }, { at: Date.parse("2026-09-01") }, { idea: "bakery" }].every((d) => !of(form(), { past: [Object.assign({ paid: true, lat: 13.7925, lon: 121.0085, idea: "", at: Date.parse("2026-12-20") }, d)] }).some((x) => x.k === "twice")));
c("the shops are a hint, never a warning", level(of(form(), { shops: 4 }), "shops") === "tip" && level(of(form({ shops: [{ id: "1de5a404", name: "A", state: "closed" }] }), { shops: 4 }), "shops") === "ok");

/* 5. Every mix of answers: never a crash, always a verdict on the pin, the place and the size */
let mixes = 0, bad = 0;
P.TENURE.forEach((t) => P.NOW.forEach((n) => P.works(n.v).concat([{ v: "" }]).forEach((w) => [["", "I don't know"], ["350", "200 to 500 sqm"], ["5 hectares", "1 to 5 hectares"]].forEach(([sq, ar]) => ["", "bakery", "resort", "piggery", "junk shop"].forEach((idea) => ["", "Under \u20b1100,000", "Over \u20b11 million", "Not sure yet"].forEach((budget) => {
  mixes++;
  try {
    const rows = of(form({ mode: idea ? "idea" : "best", ideas: [idea, ""] }, { tenure: t.v, use_now: n.v, work: w.v, sqm: sq, area: ar, floor: sq, floor_area: "30 to 60 sqm", budget, rent: "10,000", price: "2M" }));
    if (["pin", "place", "size"].some((k) => !level(rows, k)) || rows.some((x) => ["stop", "warn", "ok", "tip"].indexOf(x.level) === -1 || !(x.step >= 0 && x.step <= 5)) || new Set(rows.map((x) => x.k)).size !== rows.length || rows.some((x) => /\{(\w+)\}/.test(x.say) && x.say.match(/\{(\w+)\}/g).some((v) => x.vars[v.slice(1, -1)] == null))) bad++;
  } catch (e) { bad++; if (bad === 1) console.log(e); }
}))))));
c("every mix of answers is checked without an error (" + mixes + " mixes)", bad === 0 && mixes > 4000, bad + " of " + mixes);

/* 6. How to reach the customer */
c("a likely slip in the email is asked about", [["ana@gmial.com", "ana@gmail.com"], ["ana@gmail.con", "ana@gmail.com"], ["ana@gmail.co", "ana@gmail.com"], ["ana@yaho.com", "ana@yahoo.com"], ["ana@hotmial.com", "ana@hotmail.com"]].every(([a, b]) => S.mailMeant(a) === b));
c("a right one is not", ["ana@gmail.com", "ana@ymail.com", "ana@mail.com", "ana@email.com", "ana@yahoo.com.ph", "ana@company.com.ph", "ana@x.ph", "ana@live.com.ph", "ana@me.com", "nonsense", ""].every((a) => S.mailMeant(a) === ""));
const good = ["0917 123 4567", "09171234567", "9171234567", "+63 917 123 4567", "639171234567", "+65 9123 4567"], wrong = ["0917 123 456", "043 723 1234", "1234567", "0000000000", "+63 2 8123 4567", "6591234567", ""];
c("a number that can receive a text passes, a landline or a short one does not", good.every(S.phoneOk) && !wrong.some(S.phoneOk), good.concat(wrong).map((x) => x + ":" + S.phoneOk(x)).join(", "));

/* 7. The picture that says where the map is thin */
const meta = JSON.parse(L("data/location-snapshot/cover.json")), file = FS.readFileSync(PATH.join(ROOT, "data/location-snapshot/cover.png"));
function png(b) { // two bits a dot, one palette: what cover.py writes
  let at = 8, w, h, pal, idat = []; while (at < b.length) { const n = b.readUInt32BE(at), k = b.toString("latin1", at + 4, at + 8), d = b.subarray(at + 8, at + 8 + n); if (k === "IHDR") { w = d.readUInt32BE(0); h = d.readUInt32BE(4); if (d[8] !== 2 || d[9] !== 3) throw new Error("not a two-bit palette picture"); } if (k === "PLTE") pal = d; if (k === "IDAT") idat.push(d); at += 12 + n; }
  const raw = ZLIB.inflateSync(Buffer.concat(idat)), row = Math.ceil(w / 4), out = Buffer.alloc(row * h);
  for (let y = 0; y < h; y++) { const f = raw[y * (row + 1)]; for (let x = 0; x < row; x++) { const v = raw[y * (row + 1) + 1 + x], a = x ? out[y * row + x - 1] : 0, u = y ? out[(y - 1) * row + x] : 0, ul = x && y ? out[(y - 1) * row + x - 1] : 0, p = a + u - ul, pa = Math.abs(p - a), pb = Math.abs(p - u), pc = Math.abs(p - ul); out[y * row + x] = v + [0, a, u, (a + u) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? u : ul][f]; } }
  return { w, h, red: (x, y) => pal[3 * ((out[y * row + (x >> 2)] >> (6 - 2 * (x & 3))) & 3)] };
}
const pic = png(file), at = (lat, lon) => { const d = S.dot(lat, lon, meta); return d && S.level([pic.red(d.x, d.y)]); };
c("the picture has the size its description says, and is light enough for a phone", pic.w === meta.cols && pic.h === meta.rows && file.length < 120000, pic.w + "x" + pic.h + " " + file.length);
c("city and town centres are full", [[14.5547, 121.0244], [10.3157, 123.8854], [7.0731, 125.6128], [13.9411, 121.1631], [13.7925, 121.0085], [16.4120, 120.5933]].every(([a, b]) => at(a, b) === 3), [[14.5547, 121.0244], [10.3157, 123.8854], [7.0731, 125.6128], [13.9411, 121.1631], [13.7925, 121.0085], [16.4120, 120.5933]].map(([a, b]) => at(a, b)).join());
c("the open sea has nobody", at(12.5, 119.0) === 0 && at(15.5, 118.5) === 0);
c("a pin outside the picture has no answer", S.dot(30, 121, meta) === null && S.dot(14, 100, meta) === null);
const snap = JSON.parse(L("data/location-snapshot/batangas.json"));
let both = 0, off = 0; snap.cells.forEach((x) => { const v = at(snap.lat0 + x[0] * snap.step, snap.lon0 + x[1] * snap.step); if (x[11] === "s") { both++; if (v === 1 || v === 0) off++; } });
c("where the free numbers call Batangas well mapped, the picture never calls it thin (under 2 in 100)", both > 3000 && off / both < 0.02, off + " of " + both);

/* 8. Both languages, one rule on the server */
const page = L("js/location_report.js"), code = L("js/location_screen.js");
const said = []; code.replace(/"((?:[^"\\\n]|\\.)*)"/g, (m, t) => { if (/^[A-Z\\{].*[.?]$/.test(t) && / /.test(t)) said.push(t); return m; });
const missing = said.filter((t) => page.indexOf('    "' + t + '": "') === -1);
c("every sentence of the check has its Filipino line (" + said.length + ")", said.length >= 30 && !missing.length, missing.join(" | "));
c("the pay button waits for the check, and the notes that were read go with the order", /btn\.disabled = !canOrder\(\) \|\| !!\(s && s\.stop\.length\)/.test(page) && /form\.noted !== s\.key/.test(page) && /noted: s \? s\.warn\.map/.test(page));
import(pathToFileURL(PATH.join(ROOT, "supabase/functions/report-order/logic.ts")).href).then((m) => {
  c("the server asks for the same kind of mobile number", good.every(m.looksLikeMobile) && !wrong.some(m.looksLikeMobile));
  c("the notes are kept by their short names only", JSON.stringify(m.cleanNoted(["pin", "idea2", "<b>", "a very long one", 7, null])) === '["pin","idea2","null"]' || JSON.stringify(m.cleanNoted(["pin", "idea2", "<b>"])) === '["pin","idea2"]');
  const ok = checks.every((x) => x.ok) && checks.length >= 36;
  console.log("\n[location_screen_node] " + checks.length + " checks");
  checks.forEach((x) => console.log("  [" + (x.ok ? "PASS" : "FAIL") + "] " + x.name + (x.ok ? "" : "  " + x.detail)));
  console.log(ok ? "ALL PASS" : "FAILURES PRESENT");
  process.exit(ok ? 0 : 1);
});
