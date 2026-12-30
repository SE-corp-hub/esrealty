"use strict";
/* The redesigned Value Guide screens: the place list, the finder, the sliders, the steps that add up to the figure,
   "What if", the bank price line, and answers kept in an address (js/value_guide_tools.js, js/value_guide_draw.js,
   data/vg-places.json). None of these may change the figure: that is still computeEstimate, checked in the older suites. */
const assert = require("assert"), fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, "..");
const at = p => path.join(ROOT, p), text = p => fs.readFileSync(at(p), "utf8"), read = p => JSON.parse(text(p));
const EST = require("../js/estimator.js"), T = require("../js/value_guide_tools.js"), PLACES = require("../tools/vg_places.js");
require("../js/value_guide_draw.js");
const DRAW = globalThis.ESREALTY_VG_DRAW;
const config = read("data/zonal-config.json"), index = read("data/batangas-zonal.json"), places = read("data/vg-places.json");
const money = n => "₱" + Math.round(n).toLocaleString("en-US"), fmt = n => Number(n).toLocaleString("en-US");
let count = 0;
const check = (name, fn) => { fn(); count++; console.log("[PASS] " + name); };

/* ---- The list of places ---- */
check("the place list matches the BIR town files (else run: node tools/vg_places.js)", () => assert.equal(text("data/vg-places.json"), PLACES.build()));
check("every town of the calculator is on the list, by the same slug", () => {
  assert.deepEqual(places.towns.map(t => t[1]).sort(), index.municipalities.map(m => m.slug).sort());
});
check("every barangay and street on the list is one the calculator has", () => {
  places.towns.forEach(t => {
    const md = read("data/bir-batangas/municipalities/" + t[1] + ".json");
    t[2].forEach(b => { assert.ok(md.barangays[b[0]], t[0] + " " + b[0]); (b[1] || "").split("|").filter(Boolean).forEach(s => assert.ok(md.barangays[b[0]].streets[s], t[0] + " " + b[0] + " " + s)); });
  });
});

/* ---- Typing a place ---- */
const first = q => { const h = T.find(places, q, 8)[0]; return h ? [h.kind, h.slug, h.barangay || "", h.street || ""].join(" ").trim() : ""; };
check("a town's name gives the town first", () => {
  assert.equal(first("bauan"), "town bauan"); assert.equal(first("lipa"), "town lipa-city"); assert.equal(first("Batangas City"), "town batangas-city");
});
check("numbers, Roman numerals, short forms and word order all find the barangay", () => {
  ["poblacion 1 bauan", "Poblacion I Bauan", "bauan pob 1", "brgy. poblacion 1, bauan, batangas", "poblacion 1 bau"].forEach(q => assert.equal(first(q), "barangay bauan POBLACION I", q));
});
check("a name that is not there gives nothing, and so do blanks", () => {
  ["zzqx", "makati", "", "   ", "??"].forEach(q => assert.equal(T.find(places, q, 8).length, 0, q));
});
check("no more than the asked number of places comes back", () => assert.equal(T.find(places, "san", 5).length, 5));

/* ---- Sliders ---- */
check("a slider covers the whole allowed range, goes up only, and comes back to where it was", () => {
  [[20, 100000], [20, 1500]].forEach(r => {
    let last = 0;
    for (let p = 0; p <= 1000; p++) { const v = T.fromDial(p, r[0], r[1]); assert.ok(v >= last && v >= r[0] && v <= r[1]); last = v; }
    assert.equal(T.fromDial(0, r[0], r[1]), r[0]); assert.equal(T.fromDial(1000, r[0], r[1]), r[1]);
  });
  [100, 120, 200, 300, 500, 1000].forEach(v => assert.equal(T.fromDial(T.toDial(v)), v, v + " sqm"));
});
check("size words are right", () => {
  assert.match(T.sizeWords(200), /14 m by 14 m if square, room for 16 parked cars/); assert.match(T.sizeWords(420), /basketball court/);
  assert.match(T.sizeWords(10000), /\(1 hectare\)/); assert.match(T.sizeWords(25000), /\(2\.5 hectares\)/); assert.equal(T.sizeWords(0), ""); assert.equal(T.sizeWords("x"), "");
});

/* ---- The steps ---- */
const SITE = { floodRisk: ["No flooding", "Flood-prone"], rightOfWay: ["Direct road access", "Shared right of way", "Landlocked"], elevation: ["At road level", "Below road level"], utilities: ["Full power & water", "Partial", "None"] };
check("the steps add up to the figure, to the peso, for every kind of property", () => {
  let cases = 0;
  ["bauan", "lipa-city", "nasugbu", "batangas-city", "agoncillo"].forEach((slug, n) => {
    const md = read("data/bir-batangas/municipalities/" + slug + ".json"), names = Object.keys(md.barangays);
    [0, 0.4, 0.8].forEach(f => {
      const barangay = names[Math.floor(names.length * f)], streets = Object.keys(md.barangays[barangay].streets || {});
      ["RR", "CR", "A50", "I"].forEach((classification, c) => ["vacant_lot", "house_lot"].forEach((type, h) => [57, 200, 1350, 24000].forEach((area, k) => {
        const i = n + c + h + k, r = EST.core.computeEstimate(config, index, md, {
          municipality: md.name, barangay, streetKey: i % 2 ? streets[0] || "" : "", classification, type, area, corner: i % 3 === 0, landMethod: "factor", saleContext: "private-resale",
          floorArea: 60 + 35 * k, floors: ["1", "2", "3plus"][i % 3], ageBand: ["0-5", "11-20", "31plus"][i % 3], construction: ["wood_prefab", "mixed_chb", "rca_steel"][i % 3], condition: ["unknown", "new", "repair"][i % 3],
          features: i % 2 ? Object.keys(config.features).slice(0, 1 + k) : [], titleStatus: ["not_sure", "tax_declaration", "titled_self"][i % 3], occupancy: ["tenants", "not_sure"][i % 2], inheritanceStatus: ["not_sure", "pending"][k % 2],
          floodRisk: SITE.floodRisk[i % 2], rightOfWay: SITE.rightOfWay[i % 3], elevation: SITE.elevation[k % 2], utilities: SITE.utilities[i % 3] });
        if (!r.available) return;
        cases++;
        const list = T.steps(r, { money, fmt }), where = [slug, barangay, classification, type, area].join(" ");
        assert.equal(list[list.length - 1].key, "total", where); assert.equal(list[list.length - 1].to, r.total, where);
        let now = 0; list.forEach(s => { if (s.kind === "sum") assert.equal(s.to, now, where + " " + s.key); else { assert.equal(s.from, now, where + " " + s.key); assert.equal(s.add, s.to - s.from); now = s.to; } });
        assert.equal(list.filter(s => s.kind !== "sum").reduce((a, s) => a + s.add, 0), r.total, where);
        assert.equal(list[0].to, Math.round(r.birZonalValue), where + " starts at the BIR value");
        const land = list.find(s => s.key === "land"); if (land) assert.equal(land.to, r.landValue, where + " land");
      })));
    });
  });
  assert.ok(cases > 200, cases + " cases"); console.log("       " + cases + " cases");
});

/* ---- The words on the result ---- */
check("prices are said the way people say them, and never lose more than half a percent", () => {
  [[0, "₱0"], [850400, "₱850,000"], [999600, "₱1 million"], [5823160, "₱5.82 million"], [6000000, "₱6 million"], [12345678, "₱12.3 million"], [123456789, "₱123 million"], [1200000000, "₱1.2 billion"], [-582316, "−₱582,000"]].forEach(x => assert.equal(T.short(x[0]), x[1]));
  for (let v = 1000; v < 4e9; v *= 1.037) { const m = /^₱([\d.,]+)( million| billion)?$/.exec(T.short(v)); assert.ok(m, T.short(v)); assert.ok(Math.abs(Number(m[1].replace(/,/g, "")) * ({ " million": 1e6, " billion": 1e9 }[m[2]] || 1) / v - 1) < 0.0051, v + " " + T.short(v)); }
});
check("a price of the reader's own is placed against the range, with no price it says nothing", () => {
  const r = { total: 1000, low: 850, high: 1260 };
  assert.deepEqual(T.verdict(900, r), { pct: -10, where: "inside" }); assert.equal(T.verdict(849, r).where, "below"); assert.equal(T.verdict(1261, r).where, "above"); assert.equal(T.verdict(0, r), null); assert.equal(T.verdict(null, r), null);
});
check("how sure we are follows the weakest part, and never says close without a street, a check and a known house", () => {
  const say = { fmt, titleCase: s => s, house: "150 sqm" }, good = { titleStatus: "titled_self", occupancy: "empty", inheritanceStatus: "not_inherited", floorArea: 150, assumed: {} };
  const r = (depth, level, medianAbs, type) => ({ source: { depth }, evidence: { level, medianAbs, records: 411 }, municipality: "BAUAN", barangay: "POBLACION I", type: type || "house_lot", improvement: type ? 0 : 1 });
  const at = (x, a) => T.sure(x, a || good, say);
  assert.equal(at(r(1, "checked", 0.14)).level, 3); assert.ok(at(r(1, "checked", 0.14)).rows.every(x => x.ok));
  assert.equal(at(r(2, "checked", 0.14)).level, 2); assert.equal(at(r(3, "checked", 0.14)).level, 1); assert.equal(at(r(4, "checked", 0.14)).level, 1);
  assert.equal(at(r(1, "checked", 0.46, "vacant_lot")).level, 1, "lots that are often far off"); assert.equal(at(r(1, "checked", 0.3)).level, 2);
  ["low", "unmeasured", "unchecked"].forEach(l => assert.equal(at(r(1, l, null)).level, 1, l));
  const guessed = at(r(1, "checked", 0.14), Object.assign({}, good, { assumed: { floorArea: true } }));
  assert.equal(guessed.level, 2); assert.match(guessed.rows.find(x => x.key === "house").text, /^We guessed the house/);
  assert.match(at(r(1, "checked", 0.46, "vacant_lot")).rows.find(x => x.key === "check").text, /more than 46% away/);
  assert.match(at(r(2, "checked", 0.14), { assumed: {} }).rows.find(x => x.key === "owner").text, /the 3 questions/);
});

check("the street line says what was done when there is no street, and offers to pick one only where there is one", () => {
  const say = streets => ({ fmt, titleCase: s => s, house: "", streets }), r = (depth, planning) => ({ source: { depth }, evidence: { level: "checked", medianAbs: 0.14, records: 9 }, municipality: "BAUAN", barangay: "ALAGAO", type: "house_lot", improvement: 0, streetName: "ALL STREETS", planningReference: planning || null });
  const line = (x, a, s) => T.sure(x, a, say(s)).rows[0];
  assert.deepEqual([line(r(2), { streetSkip: true }, "many").text, line(r(2), { streetSkip: true }, "many").at], ["You skipped the street, so we used the rate for other streets in ALAGAO", "street"]);
  assert.match(line(r(2, {}), { allOther: true }, "many").text, /^Your street is not on the tax list, so we used the middle rate of the streets in ALAGAO/);
  assert.match(line(r(3), { streetSkip: true }, "many").text, /^You skipped the street, so we used the middle rate of BAUAN/);
  assert.deepEqual([line(r(3), {}, "none").text, line(r(3), {}, "none").at], ["The tax list names no street in ALAGAO, so we used the middle rate of BAUAN", ""]);
  assert.deepEqual([line(r(1), {}, "one").text, line(r(1), {}, "one").ok, line(r(1), {}, "one").at], ["Matched to ALAGAO, where one rate covers every street", true, ""]);
  assert.match(line(r(3), {}, "many").text, /has no rate for this kind of land in ALAGAO/, "a picked street without a rate for the kind of land");
});

/* ---- What if ---- */
const answers = { type: "house_lot", area: 200, features: ["solar"], titleStatus: "not_sure", inheritanceStatus: "pending", occupancy: "tenants", floodRisk: "No flooding", rightOfWay: "Shared right of way", elevation: "Below road level", utilities: "Partial", condition: "repair" };
check("What if offers only changes that are not already the answer", () => {
  const list = T.changes(answers, config.features), keys = list.map(c => c.key);
  assert.equal(new Set(keys).size, keys.length);
  assert.ok(!keys.includes("add solar") && keys.includes("estate") && !keys.includes("estate open") && keys.includes("title none") && !keys.includes("shared"));
  list.forEach(c => Object.keys(c.set).forEach(k => { if (k !== "feature") assert.notEqual(answers[k], c.set[k], c.key); }));
  assert.equal(T.changes(Object.assign({}, answers, { type: "vacant_lot" }), config.features).filter(c => c.set.feature || c.key === "repair").length, 0);
});
check("trying a change leaves the real answers alone", () => {
  const before = JSON.stringify(answers), list = T.changes(answers, config.features), out = T.applied(answers, [list.find(c => c.key === "add pool"), list.find(c => c.key === "way")]);
  assert.equal(JSON.stringify(answers), before); assert.deepEqual(out.features, ["solar", "pool"]); assert.equal(out.rightOfWay, "Direct road access");
});

/* ---- Bank prices on one line ---- */
check("no two dots of a row touch, and far prices are counted, not hidden", () => {
  const rec = [10000, 10100, 10150, 20000, 24000, 24010, 30000, 31000, 32000, 33000, 900000].map(v => ({ pricePerSqmLot: v })), s = T.strip(rec, 26000, 24000, 2);
  assert.equal(s.beyond, 1); assert.equal(s.dots.length, 10);
  s.dots.forEach((a, i) => s.dots.slice(i + 1).forEach(b => assert.ok(a.row !== b.row || Math.abs(a.x - b.x) >= 2)));
  assert.ok(s.dots.every(d => d.x > 0 && d.x <= 100) && s.mine > s.median); assert.equal(T.strip([], 1, 1), null);
});

/* ---- Answers in an address ---- */
const known = { type: ["vacant_lot", "house_lot"], classification: ["RR", "CR", "I", "A50"], features: Object.keys(config.features), titleStatus: ["titled_self", "titled_previous", "tax_declaration", "not_sure"], occupancy: ["empty", "caretaker", "tenants", "informal_settlers", "not_sure"], inheritanceStatus: ["not_inherited", "settled", "pending", "not_sure"], ageBand: ["0-5", "6-10"], floors: ["1", "2", "3plus"], construction: ["mixed_chb"], condition: ["unknown", "repair"], floodRisk: ["No flooding", "Flood-prone"], purpose: ["Selling", "Buying"] };
const packed = { type: "house_lot", municipalitySlug: "bauan", barangay: "POBLACION I", streetKey: "san antonio st.", classification: "CR", purpose: "Selling", titleStatus: "tax_declaration", occupancy: "tenants", inheritanceStatus: "not_sure", ageBand: "6-10", floors: "2", construction: "mixed_chb", condition: "repair", floodRisk: "Flood-prone", area: 212.5, floorArea: "140", corner: true, features: ["pool", "solar"], salePrice: 5000000 };
check("answers come back the same from an address", () => {
  const back = T.unpack("#/home?" + T.pack(packed, known), known);
  Object.keys(packed).forEach(k => assert.deepEqual(k === "features" ? back[k].slice().sort() : back[k], packed[k], k)); assert.equal(back.allOther, false);
});
check("no name, phone or e-mail can travel in an address", () => {
  const q = T.pack(Object.assign({ name: "Ana", phone: "09170000000", email: "a@b.ph", notes: "x", leadName: "Ana" }, packed), known);
  assert.ok(!/Ana|0917|b\.ph|notes/.test(q), q);
});
check("a changed or broken address never puts a strange answer in", () => {
  assert.equal(T.unpack("#/home?town=bauan&type=0", known), null, "needs the guide mark");
  assert.equal(T.unpack("#/home?guide=1&town=../../x&type=0", known), null, "town must look like a town");
  assert.equal(T.unpack("#/home?guide=1&town=bauan", known), null, "type is needed");
  const odd = T.unpack("#/home?guide=1&town=bauan&type=1&use=99&title=<b>&sqm=-5&floor=abc&price=1e99&extra=0.77.x.0&live=%E0%A4%A&__proto__=1&road=anything", Object.assign({ roadAccess: ["Barangay road"] }, known));
  assert.equal(odd.type, "house_lot"); assert.deepEqual(odd.features, [known.features[0]]);
  ["classification", "titleStatus", "area", "floorArea", "salePrice", "occupancy", "roadAccess"].forEach(k => assert.equal(odd[k], undefined, k));
});

/* ---- The drawing ---- */
check("the drawing follows the answers and never prints a word a visitor typed", () => {
  const bare = DRAW.scene({ type: "vacant_lot" }, []), full = DRAW.scene({ type: "house_lot", placed: true, use: "residential", area: 200, floorArea: 150, floors: "2", features: ["pool", "solar", "wall_gate"], floodRisk: "Flood-prone", corner: true, barangay: "<script>" }, []);
  assert.ok(full.parts.length > bare.parts.length); assert.ok(/^<svg/.test(full.svg) && !/NaN|undefined|<script/.test(bare.svg + full.svg));
});

/* ---- Served and kept ready ---- */
check("the new files are on the page, in the right order, and in the offline list", () => {
  const html = text("index.html"), sw = text("sw.js"), files = ["js/value_guide_draw.js", "js/value_guide_tools.js", "js/value_guide_studio.js", "js/estimator.js"];
  files.reduce((last, f) => { const i = html.indexOf('src="' + f); assert.ok(i > last, f); return i; }, -1);
  files.concat("css/value_guide.css").forEach(f => assert.ok(sw.includes(f), f + " in sw.js")); assert.ok(html.includes("css/value_guide.css"));
});
check("the screens use the storefront's own colours of text and accent, one font, and stop moving when asked", () => {
  const css = text("css/value_guide.css");
  assert.ok(/prefers-reduced-motion/.test(css)); assert.ok(!/backdrop-filter|text-transform:\s*uppercase/.test(css)); assert.ok(!/font-family:(?!\s*(?:var\(--sf-font\)|inherit))/.test(css));
});
console.log(count + " checks passed");
