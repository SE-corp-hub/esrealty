/* The areas a customer can choose (data/location-snapshot/sure.json, js/location_sure.js), and the same question on the
 * server (sureAt in report-order/logic.ts). No network. */
const FS = require("fs"), PATH = require("path"), { pathToFileURL } = require("url");
const ROOT = PATH.join(__dirname, ".."), L = (p) => FS.readFileSync(PATH.join(ROOT, p), "utf8");
const S = require("../js/location_sure.js"), raw = L("data/location-snapshot/sure.json"), d = JSON.parse(raw), a = S.open(d);
const checks = [], c = (name, ok, detail) => checks.push({ name, ok: !!ok, detail: detail == null ? "" : String(detail).slice(0, 400) });
const each = []; d.towns.forEach(([province, town, all]) => all.forEach((b) => each.push({ province, town, barangay: b[0], lat: b[1], lon: b[2], runs: b[3] })));

/* 1. The file */
c("the file is there, light enough for a phone, and says its map and its borders", raw.length < 400000 && /^\d{4}-\d\d-\d\d/.test(d.release) && /PSGC/.test(d.borders) && d.v === 1, raw.length);
c("it holds a real part of the country: many barangays, towns and provinces", each.length > 800 && d.towns.length > 80 && a.provinces.length > 15, [each.length, d.towns.length, a.provinces.length].join());
c("no town and no barangay is on a list twice", new Set(d.towns.map((t) => t[0] + "|" + t[1])).size === d.towns.length && new Set(each.map((x) => [x.province, x.town, x.barangay].join("|"))).size === each.length);
c("names read as people say them", each.every((x) => ![x.province, x.town, x.barangay].some((n) => !n || /^City of|\(Pob\.?\)|\(Not a Province\)|NCR|\s{2}|[<>]/.test(n))), JSON.stringify(each.filter((x) => /^City of|\(Pob\.?\)|\(Not a Province\)|NCR/.test(x.province + "|" + x.town + "|" + x.barangay))[0]));
const part = []; d.towns.forEach((t) => t[2].forEach((b) => { if (b.length > 4) part.push(b); }));
c("a barangay that is sure only in part says so, and the others say nothing", d.towns.every((t) => t[2].every((b) => b.length === 4 || (b.length === 5 && b[4] === 1))) && part.length > 100 && part.length < each.length / 2, part.length);
c("every barangay has spots, inside the country", each.every((x) => x.runs.length >= 3 && x.runs.length % 3 === 0 && x.lat > 4.2 && x.lat < 21.3 && x.lon > 116.5 && x.lon < 127.2));

/* 2. Choosing from the lists */
const lost = each.filter((x) => { const p = S.at(a, x.lat, x.lon, x); return !p || p.barangay !== x.barangay || p.town !== x.town; });
c("the middle of every barangay on the list can be chosen, under its own name", !lost.length, JSON.stringify(lost[0]));
c("the lists follow each other: provinces, their towns, their barangays", a.provinces.every((p) => S.towns(a, p).length && S.towns(a, p).every((t) => S.barangays(a, p, t).length)) && !S.towns(a, "Atlantis").length && !S.barangays(a, a.provinces[0], "Atlantis").length);

/* 3. A pin */
const pt = { v: 1, lat0: 13, lon0: 121, step: 0.0025, towns: [["Batangas", "Bauan", [["Aplaya", 13.00125, 121.00125, [0, 0, 2, 1, 0, 1]], ["Bolo", 13.00625, 121.01125, [0, 2, 3, 2, 4, 1]]]]] }, b = S.open(pt), on = (row, col) => [13 + (row + 0.5) * 0.0025, 121 + (col + 0.5) * 0.0025], name = (row, col, chosen) => (S.at(b, ...on(row, col), chosen) || {}).barangay || null;
const Aplaya = { province: "Batangas", town: "Bauan", barangay: "Aplaya" };
c("a spot has the name of its barangay, and one that is not on the list has none", name(0, 0) === "Aplaya" && name(0, 4) === "Bolo" && name(1, 1) === null && name(5, 5) === null && S.at(b, 14, 122) === null && S.at(b, -5, 0) === null);
c("the chosen barangay stays one dot past its border, and no farther", name(0, 2, Aplaya) === "Aplaya" && name(0, 3, Aplaya) === "Bolo" && name(1, 1, Aplaya) === null && name(0, 2, { barangay: "Gone", town: "Bauan", province: "Batangas" }) === "Bolo");

/* 4. The grey on the map covers what cannot be chosen, and nothing else */
const px = (lat, lon, z) => { const n = 256 * 2 ** z, s = Math.sin(lat * Math.PI / 180); return [(lon + 180) / 360 * n, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n]; };
let wrong = 0, looked = 0;
[each[0], each[each.length >> 1], each[each.length - 1]].forEach((x) => [12, 14, 16].forEach((z) => { for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) {
  const row = Math.floor((x.lat - d.lat0) / d.step) + i, col = Math.floor((x.lon - d.lon0) / d.step) + j, p = px(d.lat0 + (row + 0.5) * d.step, d.lon0 + (col + 0.5) * d.step, z), tx = Math.floor(p[0] / 256), ty = Math.floor(p[1] / 256);
  const hit = S.grey(a, z, tx, ty).some((r) => p[0] - tx * 256 >= r[0] && p[0] - tx * 256 < r[0] + r[2] && p[1] - ty * 256 >= r[1] && p[1] - ty * 256 < r[1] + r[3]); looked++; if (hit === S.has(a, row, col)) wrong++;
} }));
c("the grey covers every spot that cannot be chosen and no other", wrong === 0 && looked === 1521, wrong + " of " + looked);

/* 5. The page, the monthly job and the server use the same list */
const page = L("js/location_report.js"), wf = L(".github/workflows/location-snapshot.yml");
c("the page offers only the list, and asks nobody for the name of a place", /data\/location-snapshot\/sure\.json/.test(page) && /data-lr-area-/.test(page) && !/nominatim/.test(page) && !/idea1" maxlength/.test(page));
c("the monthly job makes the list again and checks it before it is saved", /tools\/location\/sure\.py data\/location-snapshot\/sure\.json/.test(wf) && wf.indexOf("tests/location_sure_node.js") > wf.indexOf("sure.py") && wf.indexOf("tests/location_sure_node.js") < wf.indexOf("git commit"));
import(pathToFileURL(PATH.join(ROOT, "supabase/functions/report-order/logic.ts")).href).then((m) => {
  let apart = "", n = 0, yes = 0;
  const seed = (() => { let v = 7; return () => (v = (v * 16807) % 2147483647) / 2147483647; })();
  for (let i = 0; i < 1500; i++) { const x = each[Math.floor(seed() * each.length)], y = each[Math.floor(seed() * each.length)], lat = x.lat + (seed() - 0.5) * 0.02, lon = x.lon + (seed() - 0.5) * 0.02, chosen = i % 3 ? x : i % 2 ? y : undefined; const one = JSON.stringify(S.at(a, lat, lon, chosen)), two = JSON.stringify(m.sureAt(d, lat, lon, chosen)); n++; if (one !== "null") yes++; if (one !== two && !apart) apart = [lat, lon, one, two].join(" "); }
  c("the server and the page give the same answer (" + n + " pins, " + yes + " on the list)", !apart && yes > 200 && yes < n - 200, apart);
  const ok = checks.every((x) => x.ok);
  console.log("\n[location_sure_node] " + checks.length + " checks");
  checks.forEach((x) => console.log("  [" + (x.ok ? "PASS" : "FAIL") + "] " + x.name + (x.ok ? "" : "  " + x.detail)));
  console.log(ok ? "ALL PASS" : "FAILURES PRESENT");
  process.exit(ok ? 0 : 1);
});
