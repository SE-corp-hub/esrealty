"use strict";
/* The budget map on Home prices all 34 towns without loading their files: each figure must be the one the quick card and
 * the full guide give for that town. */
const fs = require("fs"), path = require("path"), root = path.join(__dirname, "..");
const J = (f) => JSON.parse(fs.readFileSync(path.join(root, f), "utf8"));
const EST = require("../js/estimator.js"), MAP = require("../js/batangas_map_data.js");
const config = J("data/zonal-config.json"), index = J("data/batangas-zonal.json");
let bad = 0;
const c = (name, ok, detail) => { if (!ok) bad++; console.log((ok ? "[PASS] " : "[FAIL] ") + name + (ok || !detail ? "" : " - " + detail)); };
const files = {}; MAP.towns.forEach((t) => { files[t.name] = J("data/bir-batangas/municipalities/" + t.slug + ".json"); });

[["house_lot", 100], ["house_lot", 150], ["house_lot", 500], ["vacant_lot", 150], ["vacant_lot", 250]].forEach(([type, area]) => {
  const fast = EST.townFigures(config, index, MAP.towns, type, area), wrong = [];
  MAP.towns.forEach((t) => {
    const file = files[t.name], typical = EST.core.typicalBarangay(file, "RR");
    const full = EST.core.computeEstimate(config, index, file, Object.assign(EST.startingOptions(t.name, type, area), { barangay: typical.name, allOther: true }));
    if (Math.round(full.marketGuideEstimate / 1e4) * 1e4 !== fast[t.name]) wrong.push(t.slug + " " + fast[t.name] + " not " + full.marketGuideEstimate);
  });
  c(type + ", " + area + " sqm: all 34 towns match the full guide", Object.keys(fast).length === 34 && !wrong.length, wrong.join("; "));
});
console.log(bad ? bad + " FAILED" : "ALL PASS");
process.exitCode = bad ? 1 : 0;
