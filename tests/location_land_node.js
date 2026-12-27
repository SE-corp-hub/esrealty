/* The land the customer has (js/location_land.js): sizes as people type them, the space each kind of business
 * needs, and the picture of the lot for every size from a stall to a hacienda, on a town spot, a spot with no
 * road and a farm, with every kind of road, ground and land class, and with every use tapped on and off.
 * The files in tests/fixtures come from the calculator. No network. */
const fs = require("fs"), PATH = require("path");
const ROOT = PATH.join(__dirname, "..");
const L = require("../js/location_land.js"), I = require("../js/location_idea.js"), { quick } = require("../tools/location/quick_report.js");
const at = (name) => JSON.parse(fs.readFileSync(PATH.join(ROOT, "tests/fixtures/location-full-" + name + ".json"), "utf8"));
const report = (name, lot, goal) => quick(at(name), { order_no: "LR-TEST0001", goal: goal || { mode: "best" }, lot: lot || {}, place: {} }, "2026-12-27").report;
const checks = [];
const c = (name, ok, detail) => checks.push({ name, ok: !!ok, detail: detail == null ? "" : String(typeof detail === "string" ? detail : JSON.stringify(detail)).slice(0, 400) });

/* ---- the size, as people type it ---- */
const TYPED = { "350": 350, "1,200 sqm": 1200, "1200 sq.m.": 1200, "0.8 ha": 8000, ".5 ha": 5000, "2.5 hectares": 25000, "1 ektarya": 10000, "10 x 20 m": 200, "10m x 20m": 200, "12 by 30": 360, "6": 6, "50 ha": 500000 };
c("a size is read the way people type it", Object.keys(TYPED).every((t) => L.readSize(t) === TYPED[t]), Object.keys(TYPED).filter((t) => L.readSize(t) !== TYPED[t]).map((t) => t + " " + L.readSize(t)));
c("what is not a size is not read as one", ["", null, "malaki", "0", "1", "-5", "99999 ha", "sqm"].every((t) => L.readSize(t) === 0), ["", null, "malaki", "0", "1", "-5", "99999 ha", "sqm"].map((t) => L.readSize(t)));
c("the size typed wins over the size tapped; not knowing it is an answer too", L.sizeOf({ area: "Under 50 sqm", sqm: "350" }).sqm === 350 && L.sizeOf({ area: "I don't know" }) === null && L.sizeOf({}) === null);
c("the sizes to tap leave no gap and no overlap", L.SIZES.every((s, i) => !i || s.lo === L.SIZES[i - 1].hi) && [6, 49, 50, 199, 200, 4999, 5000, 9999, 10000, 60000, 900000].every((v) => { const b = L.bandOf(v); return v >= b.lo && (v < b.hi || b === L.SIZES[L.SIZES.length - 1]); }));
c("orders saved with the sizes of before are still read", L.sizeOf({ area: "Under 200 sqm" }).hi === 200 && L.sizeOf({ area: "Over 5,000 sqm" }).lo === 5000);

/* ---- the space each business needs ---- */
const names = Object.keys(L.SPACE);
c("every kind has a smallest and a usual space, and a name for the page", names.length >= 48 && names.every((k) => L.SPACE[k][0] > 0 && L.SPACE[k][1] >= L.SPACE[k][0] && I.title(k)), names.length);
c("a business that fits a lot fits every bigger one", names.every((k) => { let was = 0; return [3, 10, 30, 80, 200, 600, 2000, 9000, 50000].every((v) => { const l = L.fits(k, { sqm: String(v) }).level, ok = l >= was; was = l; return ok; }); }));
const level = (k, v) => L.fits(k, { sqm: String(v) }).level;
c("a stall fits 6 sqm, a gas station needs 1,000, a school more than a shop", level("food stall/street food", 6) > 0 && level("gas station", 900) === 0 && level("gas station", 1200) > 0 && level("private school", 500) === 0 && level("water refilling", 30) > 0 && level("water refilling", 6) === 0);
c("with no size given nothing is ruled out", names.every((k) => L.fits(k, {}).level === null));
c("the count on the form adds up, and grows with the land", L.SIZES.every((s) => { const k = L.kinds({ area: s.label }); return k.fit.length + k.tight.length + k.no.length === k.all; }) && L.kinds({ sqm: "6" }).fit.length < L.kinds({ sqm: "60" }).fit.length && L.kinds({ sqm: "60" }).fit.length < L.kinds({ sqm: "6000" }).fit.length);

/* ---- the picture of the lot, for every mix ---- */
const sizes = L.SIZES.map((s) => ({ area: s.label })).concat(["6", "30", "120", "350", "8,000", "2.5 ha", "40 ha"].map((v) => ({ sqm: v })));
const roads = ["Main road", "Barangay road", "Narrow street or alley", "No road yet", "I don't know"], grounds = ["Flat", "Sloping", "Low, floods at times"], classes = ["Residential", "Farm land"], fronts = ["", "12", "900"];
const wrong = []; let n = 0;
const sound = (p, tag) => {
  const sum = p.blocks.reduce((t, b) => t + b.sqm, 0), say = (m) => wrong.push(tag + ": " + m);
  if (sum > p.sqm * 1.02) say("pieces add up to " + sum + " on " + p.sqm);
  if (p.blocks.some((b) => ![b.x, b.y, b.w, b.h, b.sqm].every(Number.isFinite) || !(b.w > 0 && b.h > 0 && b.sqm > 0))) say("a piece with no size");
  if (p.blocks.some((b) => b.x < -0.01 || b.y < -0.01 || b.x + b.w > p.w + 0.01 || b.y + b.h > p.d + 0.01)) say("a piece outside the lot");
  if (p.blocks.some((a, i) => p.blocks.some((b, j) => j < i && Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.01 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.01))) say("two pieces on the same ground");
  return sum;
};
for (const spot of ["bauan", "noroad", "farm"]) {
  const r = report(spot);
  for (const size of sizes) for (const road of roads) for (const ground of grounds) for (const land_class of classes) for (const frontage of fronts) {
    const lot = Object.assign({ road, ground, land_class, frontage }, size), tag = [spot, size.area || size.sqm, road, ground, land_class, frontage].join(" / "), p = L.plan(r, lot, null); n++;
    if (!p) { wrong.push(tag + ": no picture"); continue; }
    if (sound(p, tag) < p.sqm * 0.9 - 1) wrong.push(tag + ": ground left out of the picture");
    if (p.uses.some((u) => p.on.includes(u.id) && u.level === 0)) wrong.push(tag + ": a use that does not fit is drawn");
    if (road === "Narrow street or alley" && p.uses.some((u) => p.on.includes(u.id) && u.u.needs.includes("car"))) wrong.push(tag + ": a use for cars on an alley");
    if (/undefined|NaN|\[object/.test(L.head(r, lot, null) + JSON.stringify([p.uses, L.rules(r, lot)]) + p.blocks.filter((b) => b.n).map((b) => L.blockName(b, I.title) + L.blockSays(b, p, r)).join())) wrong.push(tag + ": an empty value in a sentence");
    if (!frontage && ground === "Flat") for (const on of [[], ...p.uses.map((u) => [u.id]), p.uses.map((u) => u.id)]) sound(L.plan(r, lot, { on }), tag + " tapped " + on.join("+"));
  }
}
c("every mix of size, road, ground, land class and road front gives a picture that adds up", n === 4050 && !wrong.length, n + " mixes, " + wrong.length + " wrong: " + wrong.slice(0, 3).join(" | "));

/* ---- what is offered where ---- */
const on = (spot, lot) => L.plan(report(spot, lot), lot, null).on, uses = (spot, lot) => Object.fromEntries(L.uses(report(spot, lot), lot).map((u) => [u.id, u.level]));
const big = { sqm: "8000", road: "Barangay road", land_class: "Farm land", ground: "Flat" };
c("a farm of 8,000 sqm is shown growing uses, not buildings that need approval first", on("farm", big).length >= 3 && on("farm", big).every((id) => L.useOf(id).set === "grow"), on("farm", big));
c("in the middle of a town nobody is offered chickens, a fish pond or a campsite on a small lot", ["chicken", "fish", "camp", "visit"].every((id) => uses("bauan", { sqm: "900", road: "Main road" })[id] === 0));
c("a small town lot is not given a plant nursery behind the shop, but it can be tapped", !on("bauan", { sqm: "350", road: "Main road" }).includes("nursery") && uses("bauan", { sqm: "350", road: "Main road" }).nursery > 0);
c("a gas station needs the land, a main road and 30 m of front", uses("bauan", { sqm: "1500", road: "Main road", frontage: "40" }).gas > 0 && uses("bauan", { sqm: "1500", road: "Barangay road", frontage: "40" }).gas === 0 && uses("bauan", { sqm: "1500", road: "Main road", frontage: "15" }).gas === 0 && uses("bauan", { sqm: "600", road: "Main road", frontage: "40" }).gas === 0);
c("low ground is a warning for buildings, and solar needs five hectares", L.uses(report("farm", big), Object.assign({}, big, { land_class: "Residential", ground: "Low, floods at times" })).find((u) => u.id === "rooms").why.length > 0 && uses("farm", big).solar === 0 && uses("farm", { sqm: "6 ha", road: "Barangay road", ground: "Flat" }).solar > 0);
c("far smaller than the usual one of its kind is said", /only a small one fits/i.test(L.uses(report("bauan"), { sqm: "350", road: "Main road" }).find((u) => u.id === "pool").why));

/* ---- the words ---- */
c("the heading says the size in the customer's own words", /^Your 8,000 sqm has room for /.test(L.head(report("farm", big), big)) && /^A lot of 200 to 500 sqm has room for /.test(L.head(report("bauan"), { area: "200 to 500 sqm" })) && /^Type the size of the lot/.test(L.head(report("bauan"), {})));
c("with no road the heading says the road comes first", /^Once a road reaches it, /.test(L.head(report("noroad"), { sqm: "750", road: "I don't know" })) && L.rules(report("noroad"), { sqm: "750", road: "I don't know" })[0].name === "The way in first");
const rule = (spot, lot) => L.rules(report(spot, lot), lot).map((x) => x.name).join("; ");
c("the rules follow the land: farm land, big projects, selling in pieces, small lots", /Farm land/.test(rule("farm", big)) && /Large projects; Selling it in pieces/.test(rule("farm", big)) && /Small lot/.test(rule("bauan", { sqm: "90" })) && !/Farm land|Large|pieces/.test(rule("bauan", { sqm: "90" })) && /planner|More land/.test(JSON.stringify(L.rules(report("farm"), { sqm: "20 ha" }))));
const parkR = report("farm"); parkR.location.protected = "Taal Volcano Protected Landscape";
c("a protected area is named", /Taal Volcano Protected Landscape/.test(L.rules(parkR, big).map((x) => x.text).join()));
c("every rule and every space names where it comes from", L.rules(parkR, big).every((x) => x.by) && names.every((k) => !L.SPACE[k][2] || L.BY[L.SPACE[k][2]]) && /Philippine Statistics Authority/.test(L.CROPS_BY));
c("the crops run from the most to the least left, and one that loses money is not hidden", L.CROPS.every((x, i) => !i || L.CROPS[i - 1].net >= x.net) && L.CROPS[L.CROPS.length - 1].net < 0);
const src = fs.readFileSync(PATH.join(ROOT, "js/location_land.js"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
c("it checks space and stays clear of licensed advice and of promises", !/highest and best|best use|feasibility|appraisal|you will earn|guarantee/i.test(src));

const ok = checks.every((x) => x.ok) && checks.length >= 24;
console.log("\n[location_land_node] " + checks.length + " checks");
checks.forEach((x) => console.log("  [" + (x.ok ? "PASS" : "FAIL") + "] " + x.name + (x.ok ? "" : "  " + x.detail)));
console.log(ok ? "ALL PASS" : "FAILURES PRESENT");
process.exit(ok ? 0 : 1);
