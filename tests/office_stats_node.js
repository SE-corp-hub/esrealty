/* The sums behind the back office charts (js/office_stats.js): months, the same days before, towns and scales. */
"use strict";
const S = require("../js/office_stats.js"), towns = require("../js/batangas_map_data.js").towns;
let bad = 0, n = 0;
const ok = (name, cond, more) => { n++; if (!cond) bad++; console.log("[" + (cond ? "PASS" : "FAIL") + "] " + name + (cond ? "" : ": " + more)); };
const same = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), JSON.stringify(a) + " is not " + JSON.stringify(b));

same("twelve months, over the new year, this one last", S.months("2027-01-15", 12).map(m => m.key), ["2026-02", "2026-03", "2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12", "2027-01"]);
const m = S.span("month", "2026-12-30");
same("this month against the same days of the last one", [m.from, m.to, m.wasFrom, m.wasTo], ["2026-12-01", "2026-12-30", "2026-11-01", "2026-11-30"]);
same("the 31st against a shorter month", [S.span("month", "2026-03-31").wasFrom, S.span("month", "2026-03-31").wasTo], ["2026-02-01", "2026-02-28"]);
const q = S.span("quarter", "2027-01-15"), y = S.span("year", "2027-01-15");
same("three months, and the three before", [q.from, q.wasFrom, q.wasTo], ["2026-11-01", "2026-08-01", "2026-10-15"]);
same("twelve months, and the twelve before", [y.from, y.wasFrom, y.wasTo], ["2026-02-01", "2025-02-01", "2026-01-15"]);
ok("a time that is not known is this month", S.span("???", "2026-12-30").id === "month");

const rows = [{ on: "2026-12-01", value: 100 }, { on: "2026-12-30T10:00:00Z", value: 50 }, { on: "2026-11-30", value: 40 }, { on: "2026-10-01", value: 7 }, { on: "", value: 9 }, { on: "soon", value: 9 }, { on: "2027-02-01", value: 1000 }];
same("each month gets its own rows, a later one is left out", S.monthly(rows, S.months("2026-12-30", 3)), [7, 40, 150]);
same("rows without a date are counted, not hidden", S.undated(rows), 2);
same("a figure and what it was", (({ now, was, trend }) => [now, was, trend])(S.figure(rows, m)), [150, 40, "up"]);
same("the difference in words", S.figure(rows, m, x => "₱" + x).words, "₱110 more than on the same days last month");
same("nothing before", S.against(3, 0, m), "None on the same days last month");
same("nothing at all", S.against(0, 0, m), "None on the same days last month either");
same("no difference", S.against(2, 2, q), "As much as in the 3 months before");
same("less", S.against(1, 4, y), "3 less than in the 12 months before");
same("rows without a value count as one", S.sum([{}, {}, { value: "x" }]), 2);

same("ranked, the largest first, and the rest as one row", S.ranked(["a", "b", "b", "c", "c", "c", "d"].map(x => ({ x })), r => r.x, 3).map(r => r.name + r.value), ["c3", "b2", "2 others2"]);
same("a row with no name says so", S.ranked([{}], () => "")[0].name, "Not written");

const at = (city, province, text) => S.townOf({ city, province, text }, towns);
same("towns however they are written", [at("Lipa", "Batangas"), at("Lipa City"), at("Santo Tomas"), at("Sto. Tomas City", "Batangas"), at("Mataasnakahoy"), at("Santa Teresita"), at("Batangas City"), at("Batangas")], ["lipa-city", "lipa-city", "sto-tomas-city", "sto-tomas-city", "mataas-na-kahoy", "sta-teresita", "batangas-city", "batangas-city"]);
same("another province is somewhere else", [at("San Juan", "Metro Manila"), at("Bacoor", "Cavite"), at("Makati"), at("", "", "Studio condo, Makati or BGC")], ["", "", "", ""]);
same("a town in free text", [at("", "", "Selling residential lot in Lipa"), at("", "", "House in San Jose, Batangas"), at("", "", "Lot in Batangas City near the port")], ["lipa-city", "san-jose", "batangas-city"]);
same("a saint alone is not enough, nor is nothing", [at("", "", "House in San Jose"), at("", "", ""), at("", "", "a farm near a road")], [null, null, null]);
ok("every town finds itself", towns.every(t => at(t.name, "Batangas") === t.slug), towns.filter(t => at(t.name, "Batangas") !== t.slug).map(t => t.name).join());
same("by town: here, elsewhere, not written", S.byTown([{ town: "taal" }, { town: "taal", value: 2 }, { town: "" }, { town: null }]), { at: { taal: 3 }, elsewhere: 1, unknown: 1, total: 5 });

same("short figures", [0, 950, 1500, 28000, 184250, 999600, 4500000, 125000000, 2.1e9].map(S.short), ["0", "950", "1.5k", "28k", "184k", "1M", "4.5M", "125M", "2.1B"]);
same("round lines that hold the largest value", [S.ticks(28000), S.ticks(3, true), S.ticks(1, true), S.ticks(0), S.ticks(10, true)], [[0, 10000, 20000, 30000], [0, 1, 2, 3], [0, 1], [0, 1], [0, 5, 10]]);
ok("never more than four lines above zero", [7, 13, 99, 101, 12345, 7.2e6].every(x => { const t = S.ticks(x); return t.length <= 5 && t[t.length - 1] >= x; }));
console.log((n - bad) + "/" + n + " passed"); process.exit(bad ? 1 : 0);
