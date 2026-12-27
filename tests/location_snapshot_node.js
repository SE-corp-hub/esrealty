/* The free location snapshot (data/location-snapshot/batangas.json, built by
 * tools/location/snapshot.py) and the calculator copy (tools/location/loc.py).
 * The page reads this file directly, so its shape and size are locked here; the monthly job
 * runs this test before it commits a new file. */
const FS = require("fs");
const PATH = require("path");
const ZLIB = require("zlib");
const ROOT = PATH.join(__dirname, "..");
const L = (p) => FS.readFileSync(PATH.join(ROOT, p), "utf8");
const checks = [];
const c = (name, ok, detail) => checks.push({ name, ok: !!ok, detail: detail || "" });

const raw = L("data/location-snapshot/batangas.json");
const d = JSON.parse(raw);
const COLS = ["i", "j", "p05", "p1", "b1", "u1", "roofs", "trees", "crops", "built", "grass", "s"];
c("version 1 for Batangas, with its map release and the day it was made", d.v === 1 && d.province === "Batangas" && /^\d{4}-\d{2}-\d{2}/.test(d.release) && /^\d{4}-\d{2}-\d{2}$/.test(d.made));
c("the columns are the ones the page reads", JSON.stringify(d.cols) === JSON.stringify(COLS), JSON.stringify(d.cols));
c("the grid origin and step are set", d.lat0 > 13 && d.lat0 < 14 && d.lon0 > 120 && d.lon0 < 121 && d.step === 0.005);
c("between 8,000 and 14,000 squares (Batangas is about 3,100 sq km)", d.cells.length > 8000 && d.cells.length < 14000, String(d.cells.length));
const bad = d.cells.filter((x) => !Array.isArray(x) || x.length !== COLS.length || x.slice(0, 11).some((n) => !Number.isInteger(n) || n < 0) || "swf".indexOf(x[11]) === -1 || x[11].length !== 1);
c("every square holds whole, non-negative numbers and a data strength", bad.length === 0, JSON.stringify(bad[0]));
c("people within 1 km are never fewer than within 500 m", d.cells.every((x) => x[3] >= x[2]));
c("land cover shares stay within 100%", d.cells.every((x) => x[7] + x[8] + x[9] + x[10] <= 101));
const keys = new Set(d.cells.map((x) => x[0] + "," + x[1]));
c("no square is listed twice", keys.size === d.cells.length);
const at = (lat, lon) => { const i = Math.round((lat - d.lat0) / d.step), j = Math.round((lon - d.lon0) / d.step); return d.cells.find((x) => x[0] === i && x[1] === j); };
const lipa = at(13.9411, 121.1631), bauan = at(13.826, 121.003), sea = at(13.60, 120.80);
c("Lipa city centre is dense and well mapped", lipa && lipa[3] > 30000 && lipa[2] > 8000 && lipa[4] > 500 && lipa[9] > 40, JSON.stringify(lipa));
c("the rural Bauan test pin is thinly built", bauan && bauan[3] > 500 && bauan[3] < 6000 && bauan[4] < 20 && bauan[9] < 20, JSON.stringify(bauan));
c("open sea has no square", !sea);
c("34 cities and towns, each with a centre", d.towns.length === 34 && d.towns.every((t) => typeof t[0] === "string" && t[1] > 13 && t[2] > 120), String(d.towns.length));
c("about a thousand barangays, each with its town", d.barangays.length > 900 && d.barangays.length < 1500 && d.barangays.every((b) => b.length === 4 && typeof b[1] === "string" && b[2] > 13 && b[3] > 120) && d.barangays.some((b) => b[0] === "Durungao" && b[1] === "Bauan"), String(d.barangays.length));
const gz = ZLIB.gzipSync(raw).length;
c("the file stays under 400 KB when compressed (it is read on a phone)", gz < 400 * 1024, gz + " bytes");
c("and under 1 MB as stored", raw.length < 1024 * 1024, raw.length + " bytes");

// The shops people can mark as closed, in small files by place.
const ix = JSON.parse(L("data/location-snapshot/shops/index.json")), dir = PATH.join(ROOT, "data/location-snapshot/shops"), names = FS.readdirSync(dir).filter((f) => f !== "index.json").map((f) => f.replace(".json", ""));
const all = names.map((f) => JSON.parse(FS.readFileSync(PATH.join(dir, f + ".json"), "utf8")));
c("the shop files are those of the index, from the same map as the free numbers", names.sort().join() === ix.files.slice().sort().join() && ix.release === d.release && ix.cut === 0.05, names.length + " " + ix.files.length + " " + ix.release + " " + d.release);
c("every shop has an id, a name, a place in its own file and its kinds", all.every((rows, i) => rows.every((x) => /^[0-9a-f]{8}$/.test(x[0]) && x[1] && x[1].length <= 60 && (Math.floor(x[2] / ix.cut + 1e-9) * ix.cut).toFixed(2) + "_" + (Math.floor(x[3] / ix.cut + 1e-9) * ix.cut).toFixed(2) === names[i] && x[4].length && x[4].every((k) => ix.kinds[k]))));
c("more than 10,000 shops, and no file is heavy for a phone", all.reduce((n, r) => n + r.length, 0) > 10000 && all.every((r) => JSON.stringify(r).length < 200000), String(all.reduce((n, r) => n + r.length, 0)));

const loc = L("tools/location/loc.py"), snap = L("tools/location/snapshot.py"), wf = L(".github/workflows/location-snapshot.yml");
c("the calculator copy prints its figures as one record", /elif a\[1\] in \("data","full"\): print\(json\.dumps\(data\(/.test(loc));
c("with the roof check", /out\["roof_check"\]=\{"house_roofs_1km"/.test(loc));
c("and the four refund rules", ["The pin is in the sea", "outside the Philippines", "Fewer than 25 similar places", "under half of what similar places show", "by more than 25%"].every((s) => loc.indexOf(s) !== -1));
c("and the flat list of figures the number guard reads", /out\["numbers"\]=sorted\(set\(nums\)\)/.test(loc));
c("the calculator can be imported without running a command", /if __name__!="__main__" or len\(a\)<2: pass/.test(loc));
c("the snapshot script uses the calculator, not its own formulas", /^import loc$/m.test(snap) && /loc\.Area\(/.test(snap));
c("the monthly job builds, tests, then commits", wf.indexOf("tools/location/snapshot.py Batangas") < wf.indexOf("node tests/location_snapshot_node.js") && wf.indexOf("node tests/location_snapshot_node.js") < wf.indexOf("git commit"));
c("the data folder is covered by the site's cache rule", /^\/data\/\*/m.test(L("_headers")));

const ok = checks.every((x) => x.ok) && checks.length >= 20;
console.log("\n[location_snapshot_node] " + checks.length + " checks");
checks.forEach((x) => console.log("  [" + (x.ok ? "PASS" : "FAIL") + "] " + x.name + (x.ok ? "" : "  " + x.detail)));
console.log(ok ? "ALL PASS" : "FAILURES PRESENT");
process.exit(ok ? 0 : 1);
