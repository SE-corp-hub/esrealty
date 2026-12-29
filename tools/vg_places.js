#!/usr/bin/env node
/* The list behind the Value Guide's "type your barangay, street or town" box: data/vg-places.json, read from the BIR
 * town files (data/bir-batangas/municipalities). Make it again whenever those files change:
 *   node tools/vg_places.js          writes the file
 *   node tools/vg_places.js --check  says whether the file still matches (tests/value_guide_studio_node.js does this too) */
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, ".."), dir = path.join(root, "data/bir-batangas/municipalities"), out = path.join(root, "data/vg-places.json");

function build() {
  const towns = fs.readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => {
    const d = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
    const rows = Object.keys(d.barangays).sort().map((b) => {
      const streets = Object.keys(d.barangays[b].streets || {}).filter((k) => k !== "all streets" && k.indexOf("|") === -1).sort();
      return streets.length ? [b, streets.join("|")] : [b];
    });
    return [d.name, d.slug, rows];
  }).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  return "{\"towns\":[\n" + towns.map((t) => JSON.stringify(t)).join(",\n") + "\n]}\n";
}
module.exports = { build, out };
if (require.main === module) {
  const made = build();
  if (process.argv.includes("--check")) {
    const same = fs.existsSync(out) && fs.readFileSync(out, "utf8") === made;
    console.log(same ? "data/vg-places.json matches the BIR town files" : "data/vg-places.json is out of date: run node tools/vg_places.js");
    process.exit(same ? 0 : 1);
  }
  fs.writeFileSync(out, made);
  console.log("wrote data/vg-places.json, " + Math.round(made.length / 1024) + " KB");
}
