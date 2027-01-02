/* The start-up calculator of the paid Location Business Report (js/location_calc.js, sums in
 * js/location_money.js): what the customer types reaches every sum, a loan is not counted twice, and the page
 * never promises. Run: node tests/location_calc_node.js */
"use strict";
const fs = require("fs"), path = require("path"), L = (p) => fs.readFileSync(path.join(__dirname, "..", p), "utf8");
const checks = [], c = (name, ok, detail) => { checks.push({ ok: !!ok }); console.log("  [" + (ok ? "PASS" : "FAIL") + "] " + name + (ok ? "" : "  " + (detail == null ? "" : detail))); };
(async () => {
const M = require("../js/location_money.js"), C = require("../js/location_calc.js"), X = require("../js/xlsx_lite.js");
const S = require("../js/location_scene.js");
const base = { setup: 200000, unit: "jug", sale: 25, goods: 20, staff: 1, wage: 600, other: 8000, rent: 5000, days: 26, aim: 24, qty: 200 };
const full = Object.assign({}, base, { build: 100000, stock: 20000, permits: 6000, signs: 9000, deposit: 2, reserve: 4, net: 1500, supplies: 500, ads: 1000, loan: 3000, own: 10000, once: [{ name: "Delivery bike", pesos: 60000 }, { name: "", pesos: 0 }], month: [{ name: "Fuel", pesos: 2500 }], have: 200000, borrow: 100000 });
const bills = 5000 + 600 * 26 * 1.21 + 8000 + 1500 + 500 + 1000 + 3000 + 10000 + 2500;
c("every monthly cost is in the bills, the customer's own line too", Math.abs(M.fixed(full) - bills) < 1e-6, M.fixed(full));
c("every one-time cost is in the money to open, with the months of rent and bills they chose", M.money(full).total === M.near(200000 + 100000 + 20000 + 6000 + 9000 + 60000 + 2 * 5000 + 4 * bills), M.money(full).total);
c("each line keeps its name, and an empty one is left out", M.money(full).lines.some((x) => x.label === "Delivery bike" && x.pesos === 60000) && M.money(full).lines.some((x) => x.label === "Bills for the first four months") && M.money(full).lines.every((x) => x.pesos > 0));
const k = M.calc(full, {}), left = 200 * 20 * 26 - bills;
c("the money in hand is held against the money to open", k.have === 300000 && k.gap === k.total - 300000 && M.calc(base, {}).gap === null);
c("a loan is paid back inside the bills, so it is not counted again in the time to get the money back", k.put === k.total - 100000 && Math.abs(k.cases[1].months - (k.total - 100000) / left) < 1e-6, k.cases[1].months);
c("a loan larger than the cost leaves nothing of their own to win back", M.calc(Object.assign({}, full, { borrow: 9e6 }), {}).put === 0);
c("without the added boxes the sums are what they were", M.money(base).total === M.near(200000 + 10000 + 15000 + 3 * (5000 + 600 * 26 * 1.21 + 8000)));
c("their own money typed here wins over the budget of the order", (() => { const r = (i) => M.risks({}, { name: "water refilling", here: 0, usual: 1 }, i, { budget: "Under \u20b1100,000" }).rows.filter((x) => x.name === "Money to start")[0].level; return r(base) === "high" && r(Object.assign({}, base, { have: 900000 })) === "low"; })());

c("the report's question on opening uses it too, with no budget in the order", (() => { const B = require("../js/location_brief.js"), biz = { name: "water refilling", here: 0, usual: 1 }, q = (i) => B.questions({ place: {}, businesses: [biz], location: {} }, biz, i, {}, {}).filter((x) => x.id === "start")[0].a; return /Compare it with your budget/.test(q(base)) && /above your budget/.test(q(Object.assign({}, base, { have: 1000 }))) && /inside your budget/.test(q(Object.assign({}, base, { have: 900000 }))); })());

/* ---- what a person types ---- */
c("amounts are read the way people write them", [["15000", 15000], ["15,000", 15000], ["\u20b115,000", 15000], ["15k", 15000], ["1.5 million", 1500000], ["", 0], ["12.50", 12.5]].every(([t, v]) => C.read(t) === v), ["15000", "15,000", "15k", "1.5 million", "", "12.50"].map(C.read).join());
c("one box takes a billion at most, and big sums are said in billions", C.read("999999999999") === 1e9 && C.peso(3.146e12) === "\u20b13.15 trillion" && C.peso(2.5e9) === "\u20b12.5 billion" && C.peso(1.19e6) === "\u20b11.19 million", C.peso(2.5e9));
c("words without a number change nothing", C.read("ask Mang Jun") === null);
c("a number is shown with commas and centavos only when it has them", C.show(1234567) === "1,234,567" && C.show(3.75) === "3.75" && C.show(12.5) === "12.50" && C.show(0) === "" && C.show(1.999) === "2");
c("the slider always reaches past the sales that pay the bills and past the plan", [[1, 5], [49, 68], [900, 100], [3, 0], [Infinity, 40]].every(([e, q]) => { const t = C.top({ qty: q }, e); return t >= q && (!isFinite(e) || t >= e) && t >= 10; }));

/* ---- what is typed on the page reaches the report's own figures ---- */
const r = { about: { order_no: "LR-CALC" }, place: { region: "Calabarzon" }, businesses: [{ name: "water refilling", start: M.start("water refilling") }] }, mine = S.mine("LR-CALC");
mine.calc = { "water refilling": { rent: 7000, cost: 5, own: 12000, permits: 0, month: [{ name: "Fuel", pesos: 2500 }], once: [{ name: "<b>x</b>", pesos: "900" }] } };
const i = S.inputsOf(r, "LR-CALC", {}, r.businesses[0]);
c("typed figures win over the examples, and the rest stay", i.rent === 7000 && i.own === 12000 && i.permits === 0 && i.sale === 25 && i.once[0].pesos === 900 && i.month[0].name === "Fuel");
c("the cost of one is typed in pesos and kept as a share of the price", i.goods === 20, i.goods);
mine.calc["water refilling"].sale = 50; c("another price keeps the same cost in pesos", S.inputsOf(r, "LR-CALC", {}, r.businesses[0]).goods === 10);
mine.calc["water refilling"].sale = 4; c("a price below the cost never covers the bills", M.targets(S.inputsOf(r, "LR-CALC", {}, r.businesses[0])).even === Infinity);

/* ---- how it is drawn ---- */
const esc = (t) => String(t == null ? "" : t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"), T = (t, v) => { Object.keys(v || {}).forEach((q) => { t = t.split("{" + q + "}").join(v[q]); }); return t; };
const P = C.page({ esc, ico: () => "", T, E: (t, v) => esc(T(t, v)) });
const d = (x) => Object.assign(M.defaults({ name: "water refilling", start: M.start("water refilling") }, "Calabarzon", {}), x), forms = P.groups(d(), null, "");
c("every cost to start, every bill, the sales and the money in hand have a box with a name", ["setup", "build", "stock", "permits", "signs", "deposit", "reserve", "rent", "staff", "wage", "other", "net", "supplies", "ads", "loan", "own", "qty", "sale", "cost", "days", "have", "borrow"].every((q) => forms.indexOf('name="lrc-' + q + '"') !== -1) && (forms.match(/<label class="lr-cf">/g) || []).length === 22);
c("nothing we have no figure for is filled in", ["build", "stock", "signs", "net", "supplies", "ads", "loan", "own", "have", "borrow"].every((q) => forms.indexOf('name="lrc-' + q + '" value=""') !== -1));
c("a name typed by the customer is shown as text, never as markup", /&lt;b&gt;x&lt;\/b&gt;/.test(P.rows(i, "once")) && !/<b>x/.test(P.rows(i, "once")) && !/<b>x/.test(P.need(d({ once: i.once.map((q) => ({ name: q.name, pesos: 9e6 })) }), {})));
c("short of money and enough money are said in words", /You are \u20b1[\d,]+ short/.test(P.need(d({ have: 1000 }), {})) && /You have enough, with/.test(P.need(d({ have: 9e6 }), {})) && !/short|enough/.test(P.need(d(), {})));
c("with no set-up cost typed the total says what is missing", /not in it yet/.test(P.need(d({ setup: 0 }), {})) && !/back in about/.test(P.month(d({ setup: 0 }), {})));
c("a loss is called short, a price below the cost is said, and one sale is one", /short each month/.test(P.month(d({ qty: 1 }), {})) && /does not cover what each one costs/.test(P.trial(d({ goods: 100 }), {})) && /<b>1<\/b> jug a day/.test(P.trial(d({ qty: 1 }), {})));
c("money borrowed without a payment for it is said, never hidden", /loan is not in it yet/.test(P.month(d({ borrow: 1000 }), {})) && !/loan is not/.test(P.month(d({ borrow: 1000, loan: 100 }), {})));
c("a business paid by the month asks for units a month and no days open", (() => { const g = P.groups(Object.assign(M.defaults({ name: "dorm/apartment" }, "Calabarzon", {})), null, ""); return /How many rooms a month/.test(g) && !/lrc-days/.test(g); })());
c("it says it is no forecast, and nothing in it promises", /not a forecast or a promise of income/.test(P.month(d(), {})) && !/you will earn|guaranteed|sure profit|will succeed/i.test(L("js/location_calc.js")));

/* ---- the shop that goes up from the figures (js/location_shop.js) ---- */
const SH = require("../js/location_shop.js"), keys = (i, o) => SH.parts(i, Object.assign({ even: 50, name: "Water" }, o)).map((x) => x.k), shop0 = { setup: 1000, qty: 50 };
const pairs = [["build", "roof"], ["stock", "item5"], ["signs", "flags"], ["permits", "permits"], ["rent", "key"], ["other", "bulbs"], ["net", "wifi"], ["supplies", "plant"], ["ads", "ads"], ["own", "owner"]];
c("each cost puts its own piece in the shop, and only when it is typed", pairs.every(([f, k]) => keys(shop0).indexOf(k) === -1 && keys(Object.assign({}, shop0, { [f]: 40000 })).indexOf(k) !== -1), pairs.filter(([f, k]) => keys(shop0).indexOf(k) !== -1 || keys(Object.assign({}, shop0, { [f]: 40000 })).indexOf(k) === -1).join());
c("with nothing typed there is only a plan on the ground, and nobody comes", keys({ qty: 90 }).join() === "plan");
const lights = (q, even) => keys({ setup: 1, qty: q }, { even }).indexOf("glow") !== -1, crowd = (q) => keys({ setup: 1, qty: q }).filter((k) => /^buyer/.test(k)).length;
c("the lights go on exactly when the sales pay the bills", !lights(49, 50) && lights(50, 50) && !lights(90, Infinity) && !lights(0, 0));
c("more sales, more people, never more than eight", crowd(10) < crowd(50) && crowd(50) === 4 && crowd(100) === 8 && crowd(1e6) === 8);
c("a piece never comes twice, whatever is typed", [full, base, { setup: 5e9, staff: 99, stock: 9e9, qty: 9e9, once: Array(9).fill({ name: "x", pesos: 5 }) }].every((i) => [false, true].every((rooms) => { const k = keys(i, { rooms }); return new Set(k).size === k.length && k.length < 60; })));
c("a name is shown as text, and the drawing holds no colours of its own", !/<b>/.test(SH.draw(SH.parts(shop0, { even: 5, name: "<b>x</b>" }))) && !/#[0-9a-f]{3,6}\b/i.test(L("js/location_shop.js").replace(/url\(#[^)]+\)/g, "")));
c("the state in words says the same as the lights", (() => { const i = d(), on = (q) => { const j = Object.assign({}, i, { qty: q }); return [/These sales pay the bills/.test(P.state(j, {})), P.shop(j, { name: "water refilling" }).some((x) => x.k === "glow")]; }; return [1, 40, 48, 49, 50, 60, 500].every((q) => { const r = on(q); return r[0] === r[1]; }); })());

/* ---- the spreadsheet ---- */
const w = { ESREALTY_UTIL: { loadScriptOnce: () => Promise.resolve(X) }, ESREALTY_LR_SCENE: S, ESREALTY_LR_MONEY: M, ESREALTY_LR_IDEA: require("../js/location_idea.js") };
new Function("window", L("js/location_report_pdf.js"))(w);
Object.assign(mine.calc["water refilling"], { sale: 25, borrow: 50000, have: 80000, loan: 2000, deposit: 2 });
const j = S.inputsOf(r, "LR-CALC", {}, r.businesses[0]), xml = Buffer.from((await w.ESREALTY_LR_PDF.xlsx(r, { lot: {} })).bytes).toString("utf8"), total = /<f>B2\+B11\+0\+2\*B6\+3\*B13<\/f><v>([\d.]+)/.exec(xml);
c("the spreadsheet adds up to the same money to open", total && Math.abs(M.near(Number(total[1])) - M.money(j).total) <= 1000, (total && total[1]) + " / " + M.money(j).total);
c("it takes the loan off, and lists the customer's own lines", /MAX\(0,B14-50000\)/.test(xml) && /Fuel/.test(xml) && /Your own money, pesos/.test(xml) && !/loan payments and your own pay are not/.test(xml.slice(xml.indexOf("The bills of a month"), xml.indexOf("The bills of a month") + 4000)));

const ok = checks.every((x) => x.ok) && checks.length >= 25;
console.log("\n[location_calc_node] " + checks.length + " checks"); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
