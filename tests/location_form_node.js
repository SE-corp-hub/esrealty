/* The first steps of the paid report's form: finding a barangay by its name (js/location_find.js with
 * data/location-snapshot/find.json) and the model that grows with the answers (js/location_draw.js). No network. */
const FS = require("fs"), PATH = require("path");
const ROOT = PATH.join(__dirname, ".."), L = (p) => FS.readFileSync(PATH.join(ROOT, p), "utf8");
const F = require("../js/location_find.js"), D = require("../js/location_draw.js");
const checks = [], c = (name, ok, detail) => checks.push({ name, ok: !!ok, detail: detail == null ? "" : String(detail).slice(0, 400) });

/* 1. The names file holds what the lists hold */
const raw = L("data/location-snapshot/find.json"), names = JSON.parse(raw), index = JSON.parse(L("data/location-snapshot/areas/index.json"));
const flat = (rows) => rows.map((t) => t[0] + ":" + t[1].slice().sort().join("|")).sort().join("\n");
const wrong = index.provinces.filter((p) => {
  const lists = JSON.parse(L("data/location-snapshot/areas/" + p[1] + ".json")).towns, mine = names.provinces.filter((x) => x[0] === p[0])[0];
  return !mine || flat(mine[1].map((t) => [t[0], t[1].split("|")])) !== flat(lists.map((t) => [t[0], t[1].map((b) => b[0])]));
});
c("every name of the lists is in the names file, and no other", !wrong.length && names.provinces.length === index.provinces.length && names.v === 1, wrong.map((p) => p[0]).join());
c("it is light enough for a phone", raw.length < 600000, raw.length);

/* 2. Finding */
const rows = F.open(names.provinces), first = (text) => { const x = F.search(rows, text, 7)[0]; return x ? [x.barangay, x.town, x.province].filter(Boolean).join(", ") : ""; };
c("a barangay is found by its name and its town, in any order", first("durungao bauan") === "Durungao, Bauan, Batangas" && first("Bauan Durungao") === "Durungao, Bauan, Batangas", first("durungao bauan"));
c("half a word is enough while typing", first("durun bau") === "Durungao, Bauan, Batangas", first("durun bau"));
c("short forms, accents and numerals read the same", F.words("Sto. Ni\u00f1o, Brgy. IV").join(" ") === "santo nino barangay 4" && first("brgy 2 bauan") === first("Barangay II, Bauan") && /^Barangay II, Bauan/.test(first("brgy 2 bauan")), first("brgy 2 bauan"));
c("a town is offered by its own name, without a barangay", F.search(rows, "bauan", 7).some((x) => x.town === "Bauan" && x.barangay === ""));
c("at most as many as asked, and nothing for a word nobody has", F.search(rows, "san", 7).length === 7 && !F.search(rows, "zzqx", 7).length && !F.search(rows, "", 7).length);
c("only names from the lists come back", F.search(rows, "<b>bauan", 7).every((x) => names.provinces.some((p) => p[0] === x.province && p[1].some((t) => t[0] === x.town && (!x.barangay || t[1].split("|").includes(x.barangay))))));

/* 3. The model */
const at = (lot, o) => D.scene(lot, Object.assign({ placed: true, icon: () => "" }, o)), base = { use_now: "Empty", work: "Build new", area: "200 to 500 sqm" };
c("more answers draw more parts", D.scene({}, {}).parts.length < at({}).parts.length && at({}).parts.length < at(base).parts.length && at(base).parts.length < at(Object.assign({ road: "Main road" }, base)).parts.length);
const a = at(base), b = at(Object.assign({ road: "Main road" }, base), { was: a.parts });
c("only what an answer added is marked as new", b.svg.split("lr-dw-new").length > 1 && at(base, { was: a.parts }).svg.indexOf("lr-dw-new") < 0, b.svg.split("lr-dw-new").length - 1);
const S = (sqm, frontage) => D.shape({ use_now: "Empty", sqm: String(sqm), frontage: frontage || "" });
c("a bigger lot is drawn bigger, and a wide front makes it wide", S(100).w + S(100).d < S(1000).w + S(1000).d && S(400, "40").w > S(400, "40").d && S(400, "10").w < S(400, "10").d);
const odd = [{}, base, { use_now: "House", work: "Renovate it", area: "Under 50 sqm" }, { use_now: "Shop or building", work: "Tear it down and build", area: "Over 5 hectares", road: "No road yet" }, { use_now: "Space inside a building", floor_area: "Under 20 sqm" }, { use_now: "Farm or trees", work: "No building", sqm: "8,000", frontage: "9999" }, { sqm: "<x>", road: "<y>", use_now: "<z>" }];
c("every mix of answers gives a clean drawing", odd.every((l) => { const s = at(l).svg; return /^<svg[^>]*aria-hidden="true"/.test(s) && !/NaN|undefined|Infinity|<[xyz]>/.test(s) && s.split("<g").length === s.split("</g>").length; }));
c("the drawing keeps its colours in the stylesheet", !/#[0-9a-f]{3,6}\b/i.test(L("js/location_draw.js")));

for (const x of checks) console.log("  [" + (x.ok ? "PASS" : "FAIL") + "] " + x.name + (x.ok ? "" : "  " + x.detail));
console.log("\n[location_form_node] " + checks.length + " checks");
const bad = checks.filter((x) => !x.ok).length;
console.log(bad ? "FAILURES PRESENT" : "ALL CHECKS PASSED"); process.exit(bad ? 1 : 0);
