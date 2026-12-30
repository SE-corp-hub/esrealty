#!/usr/bin/env node
/* The map of Batangas on the public pages: js/batangas_map_data.js, made from the town borders in
 * tools/map-source/batangas-towns.topo.json (faeldon/philippines-json-maps, MIT licence, PSGC 3Q 2026) and the BIR town
 * files (data/bir-batangas/municipalities). Make it again whenever those files change:
 *   node tools/batangas_map.js          writes the file
 *   node tools/batangas_map.js --check  says whether the file still matches (tests/batangas_map_node.js does this too)
 *
 * For each town: its shape, where its label goes, and the middle BIR zonal value for residential (RR) land, one value per
 * street. That is a tax reference, never an estimate of what a property sells for.
 * z is the drawing order for the raised map: a town in front (south) comes after the ones it can hide.
 * typ is the town's typical barangay as the Value Guide picks it (js/estimator.js typicalBarangay): its name, its rate for
 * streets not on the BIR list, and the middle of its listed streets. The guide needs nothing else to give the town's
 * starting figure, so the budget map can work all 34 out without loading 4.5 MB of town files. */
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, ".."), dir = path.join(root, "data/bir-batangas/municipalities");
const source = path.join(__dirname, "map-source/batangas-towns.topo.json"), out = path.join(root, "js/batangas_map_data.js");
const WIDTH = 1000, ISLET = 260;
const guide = require("../js/estimator.js").core;

const plain = (s) => String(s).toLowerCase().normalize("NFD").replace(/[^a-z ]/g, "").replace(/\bcity of\b|\bcity\b/g, "")
  .replace(/\bsanto\b/g, "sto").replace(/\bsanta\b/g, "sta").replace(/^mataas na ?kahoy$/, "mataasnakahoy").replace(/\s+/g, " ").trim();
const median = (list) => { const s = list.slice().sort((a, b) => a - b), m = s.length >> 1; return !s.length ? 0 : s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };

/* Which town stands in front of which: look down columns 8 units apart, and in each one the town further south is in
 * front of its neighbour. Then number them so that every town comes after the ones behind it. */
function drawingOrder(towns, rings) {
  const n = towns.length, votes = towns.map(() => new Array(n).fill(0));
  for (let x = 4; x < WIDTH; x += 8) {
    const spans = [];
    rings.forEach((list, i) => {
      const ys = [];
      list.forEach((r) => r.forEach((p, k) => { const q = r[(k + 1) % r.length]; if ((p[0] > x) !== (q[0] > x)) ys.push(p[1] + (x - p[0]) * (q[1] - p[1]) / (q[0] - p[0])); }));
      if (ys.length) spans.push([i, ys.reduce((a, b) => a + b, 0) / ys.length]);
    });
    spans.sort((a, b) => a[1] - b[1]);
    for (let k = 1; k < spans.length; k++) { votes[spans[k - 1][0]][spans[k][0]]++; votes[spans[k][0]][spans[k - 1][0]]--; }
  }
  const left = new Set(towns.map((_, i) => i)); let z = 0;
  while (left.size) {
    const free = [...left].filter((i) => ![...left].some((j) => votes[j][i] > 0));
    const next = (free.length ? free : [...left]).sort((a, b) => towns[a].at[1] - towns[b].at[1])[0];
    towns[next].z = z++; left.delete(next);
  }
}

function build() {
  const topo = JSON.parse(fs.readFileSync(source, "utf8"));
  const [sx, sy] = topo.transform.scale, [tx, ty] = topo.transform.translate;
  const arcs = topo.arcs.map((arc) => { let x = 0, y = 0; return arc.map((d) => { x += d[0]; y += d[1]; return [x * sx + tx, y * sy + ty]; }); });
  const all = arcs.reduce((a, b) => a.concat(b), []);
  const west = Math.min(...all.map((p) => p[0])), east = Math.max(...all.map((p) => p[0]));
  const south = Math.min(...all.map((p) => p[1])), north = Math.max(...all.map((p) => p[1]));
  const squash = Math.cos(((north + south) / 2) * Math.PI / 180), k = WIDTH / ((east - west) * squash);
  const spot = ([lon, lat]) => [Math.round((lon - west) * squash * k), Math.round((north - lat) * k)];
  const ringOf = (ids) => ids.reduce((ring, id) => {
    const pts = id < 0 ? arcs[~id].slice().reverse() : arcs[id];
    return ring.concat(ring.length ? pts.slice(1) : pts);
  }, []).map(spot).filter((p, i, a) => !i || p[0] !== a[i - 1][0] || p[1] !== a[i - 1][1]);
  const area = (r) => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
  const inside = (x, y, r) => { let hit = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) hit = !hit; return hit; };
  const edge = (x, y, r) => Math.min(...r.map((p, i) => { const q = r[(i + 1) % r.length], dx = q[0] - p[0], dy = q[1] - p[1], l = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (y - p[1]) * dy) / l)); return Math.hypot(x - p[0] - t * dx, y - p[1] - t * dy); }));
  // The label sits at the roomiest spot inside the town's largest piece, not at its middle, which can fall in the sea.
  const roomiest = (r) => {
    const xs = r.map((p) => p[0]), ys = r.map((p) => p[1]); let best = [0, 0, -1];
    for (let x = Math.min(...xs); x <= Math.max(...xs); x += 4) for (let y = Math.min(...ys); y <= Math.max(...ys); y += 4) if (inside(x, y, r)) { const d = edge(x, y, r); if (d > best[2]) best = [x, y, d]; }
    return best.map(Math.round);
  };
  const shapes = {};
  Object.values(topo.objects)[0].geometries.forEach((g) => {
    const pieces = (g.type === "Polygon" ? [g.arcs] : g.arcs).reduce((a, poly) => a.concat(poly.map(ringOf)), []).filter((r) => r.length > 3);
    const main = pieces.slice().sort((a, b) => Math.abs(area(b)) - Math.abs(area(a)))[0];
    // Rocks and islets under about 0.6 sq km are left out: raised, they turn into sticks.
    const rings = pieces.filter((r) => r === main || Math.abs(area(r)) >= ISLET);
    shapes[plain(g.properties.adm3_en).replace(/^mataasnakahoy$/, "mataasnakahoy")] = {
      rings, d: rings.map((r) => "M" + r.slice(0, -1).map((p) => p.join(" ")).join("L") + "Z").join(""), at: roomiest(main)
    };
  });
  const towns = fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort().map((f) => {
    const d = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")), shape = shapes[plain(d.name)];
    if (!shape) throw new Error("No border for " + d.name + " in " + source);
    const rates = [];
    Object.values(d.barangays).forEach((b) => Object.values(b.streets || {}).forEach((s) => { const v = s.classes && s.classes.RR && Number(s.classes.RR.value); if (v > 0) rates.push(v); }));
    const typical = guide.typicalBarangay(d, "RR"), listed = Object.entries((typical && d.barangays[typical.name].streets) || {})
      .filter(([key]) => key.toUpperCase() !== "ALL STREETS").map(([, st]) => Number(st.classes && st.classes.RR && st.classes.RR.value)).filter((v) => v > 0).sort((a, b) => a - b);
    const mid = listed.length >> 1, middle = !listed.length ? 0 : listed.length % 2 ? listed[mid] : (listed[mid - 1] + listed[mid]) / 2;
    return { name: d.name, slug: d.slug, bir: median(rates), streets: rates.length, at: shape.at, typ: typical ? [typical.name, typical.rate, middle] : null, z: 0, d: shape.d };
  });
  drawingOrder(towns, towns.map((t) => shapes[plain(t.name)].rings));
  if (Object.keys(shapes).length !== towns.length) throw new Error("The borders and the BIR town files do not list the same towns");
  return "/* Made by tools/batangas_map.js: do not edit by hand. Borders: faeldon/philippines-json-maps, MIT licence. */\n" +
    "(function (root, data) { if (typeof module === \"object\" && module.exports) module.exports = data; else root.ESREALTY_MAP_DATA = data; })(typeof window !== \"undefined\" ? window : this, {\n" +
    "\"width\":" + WIDTH + ",\"height\":" + Math.round((north - south) * k) + ",\"towns\":[\n" + towns.map((t) => JSON.stringify(t)).join(",\n") + "\n]});\n";
}
module.exports = { build, out };
if (require.main === module) {
  const made = build();
  if (process.argv.includes("--check")) {
    const same = fs.existsSync(out) && fs.readFileSync(out, "utf8") === made;
    console.log(same ? "js/batangas_map_data.js matches its sources" : "js/batangas_map_data.js is out of date: run node tools/batangas_map.js");
    process.exit(same ? 0 : 1);
  }
  fs.writeFileSync(out, made);
  console.log("wrote js/batangas_map_data.js, " + Math.round(made.length / 1024) + " KB");
}
