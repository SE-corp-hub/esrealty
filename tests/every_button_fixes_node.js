/* The sums and words corrected when every button and every flow of the back office was walked on
 * 31 Dec 2026: the appraisal (js/core.js), the cash book with reversed lines (js/portfolio_ledger.js),
 * the investment check's fields (js/office_invest.js), the list of towns (js/data.js) and the change
 * log (js/audit_view.js). The screens are in tests/every_button_fixes_e2e.js. */
const path = require("path"), fs = require("fs"), vm = require("vm");
const root = path.join(__dirname, ".."), read = f => fs.readFileSync(path.join(root, f), "utf8");
let bad = 0, n = 0;
const ok = (name, pass, detail) => { n++; if (!pass) bad++; console.log((pass ? "[PASS] " : "[FAIL] ") + name + (pass ? "" : "  " + JSON.stringify(detail))); };

// The browser files share one window.
const win = { localStorage: { getItem: () => null, setItem() {} } };
win.window = win; win.globalThis = win;
const ctx = vm.createContext(Object.assign(win, { console, module: undefined }));
["js/data.js", "js/core.js"].forEach(f => vm.runInContext(read(f), ctx, { filename: f }));
const shared = Object.values(ctx.ESREALTY).concat(ctx.ESREALTY), C = shared.find(v => v && typeof v.appraisalCompute === "function"), D = shared.find(v => v && typeof v.citiesFor === "function");
const L = require(path.join(root, "js/portfolio_ledger.js")), I = require(path.join(root, "js/office_invest.js"));

// Money.
ok("a minus stands before the peso sign", C.money(-550000) === "−₱550,000" && C.money(550000) === "₱550,000", C.money(-550000));
ok("a few centavos below nothing are nothing", C.money(-0.2) === "₱0" && C.money(0) === "₱0", C.money(-0.2));

// Appraisal: the average of the homes nearby.
const home = (id, price, lot, floor, more) => Object.assign({ id, address: id, price, lotArea: lot, floorArea: floor || 0, transactionType: "Arm’s-length Sale" }, more || {});
const raw = (type, more) => ({ property: Object.assign({ propertyType: type, lotArea: 200, city: "Lipa" }, more || {}), building: { constructionType: "CHB / Masonry" } });
const job = (comps, cost) => ({ comparables: comps, adjustments: [], cost: Object.assign({ bldgArea: 0, rcnPerSqm: 25000, softCostsPct: 10 }, cost || {}), income: {} });
const two = [home("a", 4000000, 200), home("b", 4200000, 200)];
const plain = C.appraisalCompute(job(two), raw("Vacant Lot")), withNew = C.appraisalCompute(job(two.concat(home("new", 0, 200))), raw("Vacant Lot"));
ok("a home with no price yet does not pull the average down", plain.sales.indicated === 4100000 && withNew.sales.indicated === 4100000, [plain.sales.indicated, withNew.sales.indicated]);

// Appraisal: the cost way never counts a house twice.
const housed = [home("a", 6000000, 200, 120)];
const noFloor = C.appraisalCompute(job(housed), raw("House & Lot")), noLand = C.appraisalCompute(job(housed, { bldgArea: 120 }), raw("House & Lot")), full = C.appraisalCompute(job(housed, { bldgArea: 120, landValuePerSqm: 15000 }), raw("House & Lot"));
ok("a house without a floor area gives no cost figure, and says why", noFloor.cost.need === "floor" && noFloor.cost.indicated === 0, noFloor.cost);
ok("homes sold with their houses do not stand for bare land", noLand.cost.need === "land" && noLand.cost.indicated === 0, noLand.cost);
ok("with the price of bare land the sum is land plus house", !full.cost.need && full.cost.indicated === 200 * 15000 + 120 * 25000 * 1.1, full.cost.indicated);
ok("a bare lot still takes its price from bare lots nearby", !plain.cost.need && plain.cost.indicated > 0, plain.cost);

// Appraisal: the suggested changes.
const sug = (p, c) => C.appraisalSuggestAdjustments(raw("Vacant Lot", p), Object.assign({ city: "Lipa", lotArea: 200, saleDate: "2026-12-01" }, c), "2026-12-31", 0, 0);
ok("a bigger lot is worth less a square metre", sug({ lotArea: 400 }, { lotArea: 200 }).Size.value < 0 && sug({ lotArea: 200 }, { lotArea: 400 }).Size.value > 0, sug({ lotArea: 400 }, {}).Size);
ok("an asking price comes down a little, a forced sale goes up", sug({}, { transactionType: "Listing" })["Conditions of Sale"].value === -1 && sug({}, { transactionType: "Auction" })["Conditions of Sale"].value === 5);
const road = "Road Right-of-Way & Access";
ok("a road width that was not typed changes nothing", sug({ roadWidth: 0 }, {})[road].value === 0, sug({ roadWidth: 0 }, {})[road]);
ok("no road of its own still counts, and a narrow one too", sug({ roadType: "No road" }, {})[road].value === -25 && sug({ roadWidth: 4 }, {})[road].value === -6);

// Appraisal: what is printed.
const told = C.appraisalNarrative(raw("House & Lot", { barangay: "Sabang", province: "Batangas", zoning: "Residential", roadType: "Provincial Road", roadWidth: 8, floodRisk: "Low" }), full);
ok("the market part says only what was typed or compared", /a house and lot in Sabang, Lipa, Batangas/.test(told) && /provincial road 8 metres wide/.test(told) && /One property nearby was compared/.test(told), told);
ok("and never a score nobody typed", !/\/100|\/10 |score|momentum|growth/i.test(told), told);
const draft = C.appraisalReconcileDraft(full, job(housed));
ok("the first draft of the reasons is plain words", /The homes nearby give ₱6,000,000/.test(draft) && /The cost to build gives/.test(draft) && /The rent was not used/.test(draft) && !/labeled|advisory/i.test(draft), draft);

// The cash book: a reversed line and its reversal count for nothing.
const line = (id, amount, more) => Object.assign({ id, direction: "out", amount, status: "posted", entryDate: "2026-12-01", accountId: "acc" }, more || {});
const kept = L.standing([line("1", 100), line("2", 200), line("3", 200, { direction: "in", reversalOf: "2" }), line("4", 50, { status: "draft" })]).map(e => e.id).join();
ok("only lines that stand are counted", kept === "1", kept);

// Investment check: the whole price typed where one square metre is asked.
const deal = (type, price) => ({ property: {}, purchase: {}, development: { devType: type, floorArea: 100 }, sales: { saleMode: "sell", sellPricePerSqm: price }, financing: {}, location: {}, building: {} });
const says = d => (I.errors(6, d) || []).map(e => e[1]).join(" ");
ok("the whole price is caught at the field", /whole price/.test(says(deal("Townhouse", 6500000))) && !/whole price/.test(says(deal("Townhouse", 65000))), says(deal("Townhouse", 6500000)));

// Towns.
const same = x => x.toLowerCase().normalize("NFD").replace(/[^a-z ]/g, "").replace(/\bcity( of)?\b/g, "").replace(/^sto /, "santo ").replace(/^sta /, "santa ").replace(/ /g, "");
const twice = [];
D.regionNames().forEach(r => D.provincesFor(r).forEach(p => { const seen = {}; D.citiesFor(r, p).forEach(c => { if (seen[same(c)]) twice.push(p + ": " + c); seen[same(c)] = 1; }); }));
ok("no town is listed twice under two spellings", twice.length === 0, twice);

console.log(bad ? bad + " of " + n + " FAILED" : "ALL " + n + " PASSED");
process.exit(bad ? 1 : 0);
