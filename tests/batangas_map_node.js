"use strict";
/* The map of Batangas on Home and Town prices: its data is what the BIR files say, and its steps read them right. */
const { spawnSync } = require("child_process"), path = require("path");
const DATA = require("../js/batangas_map_data.js"), MAP = require("../js/batangas_map.js");
let bad = 0;
const c = (name, ok, detail) => { if (!ok) bad++; console.log((ok ? "[PASS] " : "[FAIL] ") + name + (ok || !detail ? "" : " - " + detail)); };

const check = spawnSync(process.execPath, [path.join(__dirname, "..", "tools", "batangas_map.js"), "--check"], { encoding: "utf8" });
c("js/batangas_map_data.js matches the BIR town files (else run: node tools/batangas_map.js)", check.status === 0, (check.stdout + check.stderr).trim().slice(0, 300));
c("all 34 towns, each with a shape, a place for its name and a BIR value", DATA.towns.length === 34 && DATA.towns.every((t) => /^M/.test(t.d) && t.at.length >= 2 && t.bir > 0 && t.streets > 0));
c("a value on the edge takes the higher step", MAP.step("bir", 1999) === 1 && MAP.step("bir", 2000) === 2 && MAP.step("bir", 5000) === 5 && MAP.step("built", 30000) === 5);
c("no value is no colour", MAP.step("bir", 0) === 0 && MAP.step("built", null) === 0);
const lipa = MAP.find("LIPA CITY"), rows = (n) => [{ town: "LIPA CITY", built: { n: n, median: 23000 } }];
c("fewer than 3 bank prices leaves the town grey", MAP.bankRow(rows(2), lipa) === null && MAP.bankRow(rows(3), lipa).median === 23000 && MAP.bankRow([], lipa) === null);
c("the map says what its colours are: a tax reference on Home, bank prices on Town prices", /BIR zonal value/.test(MAP.html(MAP.birView())) && !/BIR/.test(MAP.html(MAP.bankView(rows(3)))));
c("the drawing is hidden from screen readers; the list and the table say the same", /<svg[^>]*aria-hidden="true"/.test(MAP.html(MAP.birView())));
/* The height of a town can be counted: one layer for each step of price, and the last one cut by the top face. */
c("4,300 at 1,000 a layer is five layers with the top at 4.3, on one plain layer", JSON.stringify(MAP.pose(4.3, 7)) === '{"layers":[1,2,3,4,5,0,0],"top":5.3}', JSON.stringify(MAP.pose(4.3, 7)));
c("a round figure needs no extra layer, and nothing is no layer", MAP.pose(5, 7).layers.filter(Boolean).length === 5 && MAP.pose(0, 7).layers.every((n) => n === 0) && MAP.pose(0, 7).top === 1);
c("a town behind another is drawn first", new Set(DATA.towns.map((t) => t.z)).size === 34 && MAP.find("tanauan-city").z < MAP.find("lipa-city").z && MAP.find("lipa-city").z < MAP.find("batangas-city").z);
const fit = MAP.fitView({ "LIPA CITY": 4000000, "BAUAN": 2500000 }, 3000000);
c("the budget map lights the towns that fit, and only those", fit.look(MAP.find("bauan")) === "bm-yes" && fit.look(lipa) === "bm-no" && fit.look(MAP.find("lobo")) === "bm-s0" && /1,000,000 over/.test(fit.read(lipa)) && /500,000 under/.test(fit.read(MAP.find("bauan"))));
console.log(bad ? bad + " FAILED" : "ALL PASS");
process.exitCode = bad ? 1 : 0;
