"use strict";
/* The map of Batangas on Home and Town prices: its data is what the BIR files say, and its steps read them right. */
const { spawnSync } = require("child_process"), path = require("path");
const DATA = require("../js/batangas_map_data.js"), MAP = require("../js/batangas_map.js");
let bad = 0;
const c = (name, ok, detail) => { if (!ok) bad++; console.log((ok ? "[PASS] " : "[FAIL] ") + name + (ok || !detail ? "" : " - " + detail)); };

const check = spawnSync(process.execPath, [path.join(__dirname, "..", "tools", "batangas_map.js"), "--check"], { encoding: "utf8" });
c("js/batangas_map_data.js matches the BIR town files (else run: node tools/batangas_map.js)", check.status === 0, (check.stdout + check.stderr).trim().slice(0, 300));
c("all 34 towns, each with a shape, a place for its name and a BIR value", DATA.towns.length === 34 && DATA.towns.every((t) => /^M/.test(t.d) && t.at.length >= 2 && t.bir > 0 && t.streets > 0));
c("a value on the edge takes the higher step", MAP.step("bir", 1999) === 1 && MAP.step("bir", 2000) === 2 && MAP.step("bir", 5000) === 5 && MAP.step("bank", 30000) === 5);
c("no value is no colour", MAP.step("bir", 0) === 0 && MAP.step("bank", null) === 0);
const lipa = MAP.find("LIPA CITY"), rows = (n) => [{ town: "LIPA CITY", built: { n: n, median: 23000 } }];
c("fewer than 3 bank prices leaves the town grey", MAP.bankRow(rows(2), lipa) === null && MAP.bankRow(rows(3), lipa).median === 23000 && MAP.bankRow([], lipa) === null);
c("the map says what its colours are: a tax reference on Home, bank prices on Town prices", /BIR zonal value/.test(MAP.html("bir")) && !/BIR/.test(MAP.html("bank", rows(3))));
c("the drawing is hidden from screen readers; the list and the table say the same", /<svg[^>]*aria-hidden="true"/.test(MAP.html("bir")));
console.log(bad ? bad + " FAILED" : "ALL PASS");
process.exitCode = bad ? 1 : 0;
