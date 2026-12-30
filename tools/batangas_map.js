#!/usr/bin/env node
/* The map of Batangas on the public pages: js/batangas_map_data.js, made from the town borders in
 * tools/map-source/batangas-towns.topo.json (faeldon/philippines-json-maps, MIT licence, PSGC 3Q 2026) and the BIR town
 * files (data/bir-batangas/municipalities). Make it again whenever those files change:
 *   node tools/batangas_map.js          writes the file
 *   node tools/batangas_map.js --check  says whether the file still matches (tests/batangas_map_node.js does this too)
 *
 * For each town: its shape, where its label goes, and the middle BIR zonal value for residential (RR) land, one value per
 * street. That is a tax reference, never an estimate of what a property sells for. */
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, ".."), dir = path.join(root, "data/bir-batangas/municipalities");
const source = path.join(__dirname, "map-source/batangas-towns.topo.json"), out = path.join(root, "js/batangas_map_data.js");
const WIDTH = 1000;

const plain = (s) => String(s).toLowerCase().normalize("NFD").replace(/[^a-z ]/g, "").replace(/\bcity of\b|\bcity\b/g, "")
  .replace(/\bsanto\b/g, "sto").replace(/\bsanta\b/g, "sta").replace(/^mataas na ?kahoy$/, "mataasnakahoy").replace(/\s+/g, " ").trim();
const median = (list) => { const s = list.slice().sort((a, b) => a - b), m = s.length >> 1; return !s.length ? 0 : s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };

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
    const rings = (g.type === "Polygon" ? [g.arcs] : g.arcs).reduce((a, poly) => a.concat(poly.map(ringOf)), []).filter((r) => r.length > 3);
    const main = rings.slice().sort((a, b) => Math.abs(area(b)) - Math.abs(area(a)))[0];
    shapes[plain(g.properties.adm3_en).replace(/^mataasnakahoy$/, "mataasnakahoy")] = {
      d: rings.map((r) => "M" + r.slice(0, -1).map((p) => p.join(" ")).join("L") + "Z").join(""), at: roomiest(main)
    };
  });
  const towns = fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort().map((f) => {
    const d = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")), shape = shapes[plain(d.name)];
    if (!shape) throw new Error("No border for " + d.name + " in " + source);
    const rates = [];
    Object.values(d.barangays).forEach((b) => Object.values(b.streets || {}).forEach((s) => { const v = s.classes && s.classes.RR && Number(s.classes.RR.value); if (v > 0) rates.push(v); }));
    return { name: d.name, slug: d.slug, bir: median(rates), streets: rates.length, at: shape.at, d: shape.d };
  });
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
