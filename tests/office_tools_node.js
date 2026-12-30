/* The rules and words behind the Tools and Office pages: js/office_desk.js (people, permits, lead
 * sharing, results, loan, taxes, market search, appraisal), js/office_invest.js (the Investment
 * check) and js/office_guide.js (the office Value Guide). The sums they sit on are tested with
 * js/core.js and js/value_guide_flow.js. */
const path = require("path"), fs = require("fs");
const root = path.join(__dirname, ".."), read = f => fs.readFileSync(path.join(root, f), "utf8"), js = f => require(path.join(root, "js", f));
const D = js("office_desk.js"), I = js("office_invest.js"), G = js("office_guide.js"), FLOW = js("value_guide_flow.js");
let bad = 0, n = 0;
const ok = (name, pass, detail) => { n++; if (!pass) bad++; console.log((pass ? "[PASS] " : "[FAIL] ") + name + (pass ? "" : "  " + JSON.stringify(detail))); };
const near = (a, b) => Math.abs(a - b) < 0.01;

// People.
ok("a sign-up offers the role they asked for, never full control", D.roleToOffer({ status: "pending", wantRole: "broker", role: "buyer" }) === "broker" && D.roleToOffer({ status: "pending", wantRole: "super-admin", role: "buyer" }) === "buyer");
ok("someone already in keeps the role they have", D.roleToOffer({ status: "approved", wantRole: "broker", role: "agent" }) === "agent");
const on = o => Object.assign({ status: "approved", name: "Ana Cruz", licence: "", never: false, days: 3 }, o);
ok("the next step of a person, most important first", [["let", { status: "pending" }], ["back", { status: "rejected" }], ["licence", { licence: "late", never: true }], ["licence", { licence: "none", days: 90 }], ["password", { never: true }]].every(x => D.personNext(on(x[1])).act === x[0]));
ok("a person with nothing to do has no next step", D.personNext(on({})) === null && D.personNext(on({ licence: "ok", days: 60 })) === null);
ok("not seen for over 60 days is said", /61 days/.test(D.personFlag(on({ days: 61 })).text) && !D.personFlag(on({ days: 60 })).text);

// Licences and permits.
ok("permits: ran out, renew within 60 days, good, no end", [[-1, "late"], [0, "soon"], [60, "soon"], [61, "fine"], [null, "never"]].every(x => D.permitIn({ days: x[0] }) === x[1]));
ok("one day is said as one day", D.permitFlag({ days: -1 }) === "Ran out 1 day ago" && D.permitFlag({ days: 1 }) === "1 day left" && D.permitFlag({ days: 0 }) === "Ends today");

// Lead sharing and results.
ok("lead sharing says what happens now", /wait for you/.test(D.sharingWords(false, ["Ana"]).title) && /Nobody is ticked/.test(D.sharingWords(true, []).title) && /goes to Ana/.test(D.sharingWords(true, ["Ana"]).title) && /Ana, Ben and Cora in turn/.test(D.sharingWords(true, ["Ana", "Ben", "Cora"]).title));
ok("results in one sentence", D.resultWords({ closed: 1, active: 2, leads: 5 }) === "1 sale closed, 2 more on the way" && /No sale has closed yet, 1 sale is/.test(D.resultWords({ closed: 0, active: 1, leads: 0 })) && /5 open leads/.test(D.resultWords({ closed: 0, active: 0, leads: 5 })));
ok("who sold the most stands first", D.bestFirst([{ name: "B", worth: 1, sales: 9, won: 0, leads: 0 }, { name: "A", worth: 5, sales: 1, won: 0, leads: 0 }]).map(x => x.name).join() === "A,B");

// Loan calculator.
ok("a new kind of loan brings its rate, unless one was typed", D.loanRateFor("pagibig", 7.5, "bank") === 6.5 && D.loanRateFor("pagibig", 8.25, "bank") === 8.25 && D.loanRateFor("cash", 8.25, "bank") === 8.25);
ok("over the Pag-IBIG limit is said", D.loanFit({ kind: "pagibig", loan: D.PAGIBIG_MOST + 1, monthly: 1, income: 1e9 }).title === "Too big for Pag-IBIG" && D.loanFit({ kind: "pagibig", loan: D.PAGIBIG_MOST, monthly: 1, income: 1e9 }).ok);
ok("35% of income is the most", D.loanFit({ kind: "bank", loan: 1, monthly: 35000, income: 100000 }).ok === true && D.loanFit({ kind: "bank", loan: 1, monthly: 35001, income: 100000 }).ok === false);
ok("no income typed: no verdict, only what is needed", D.loanFit({ kind: "bank", loan: 1, monthly: 35000, income: 0 }).ok === null && near(D.loanFit({ kind: "bank", loan: 1, monthly: 35000, income: 0 }).need, 100000));
ok("cash has no loan to judge", D.loanFit({ kind: "cash", loan: 5, monthly: 1, income: 1 }) === null);
const pay = (loan, rate, years) => { const r = rate / 1200, f = Math.pow(1 + r, years * 12); return loan * r * f / (f - 1); };
ok("the largest loan is the payment sum turned around", near(D.loanFrom(pay(3000000, 7.5, 20), 7.5, 20), 3000000) && D.loanFrom(1000, 0, 1) === 12000 && D.loanFrom(0, 7, 20) === 0);
const fee = D.saleFees({ price: 5000000, type: "house-lot", metro: false, who: "std", brandNew: true, commission: 5 });
ok("taxes of a sale: who pays what", near(fee.sellerPays, 300000 + 75000 + 250000) && near(fee.buyerPays, 25000 + 12500) && near(fee.sellerKeeps, 5000000 - fee.sellerPays) && near(fee.vat, 600000));
const all = D.saleFees({ price: 5000000, type: "house-lot", metro: false, who: "buyer", brandNew: false, commission: 5 });
ok("when the buyer pays all, nothing is lost or counted twice", near(all.buyerPays, fee.sellerPays + fee.buyerPays) && all.sellerPays === 0 && all.vat === 0);
ok("no VAT under the limit", D.saleFees({ price: 3600000, type: "house-lot", brandNew: true, who: "std" }).vat === 0);

// Market search.
const city = D.cityWords([{ d: "2026-10-01", p: 9000, n: 20 }, { d: "2026-11-01", p: 10000, n: 20 }, { d: "2026-11-20", p: 9000, n: 20 }, { d: "2026-12-02", p: 11000, n: 9 }]);
ok("a city's price against about a month before", city.price === 11000 && city.was === 10000 && city.move === "10% higher than a month before" && city.few, city);
ok("one day of prices has no change to tell", D.cityWords([{ d: "2026-12-02", p: 11000, n: 12 }]).move === "");
ok("a search says how many, and which websites answered", D.searchWords(23, 40, [{ status: "ok" }, { status: "ok" }, { status: "error" }]) === "40 homes found, the first 23 are shown. 2 of 3 websites answered." && D.searchWords(0, 0, []) === "Nothing found.");

// Appraisal.
ok("made-up homes never count as done", !D.apprDone({ homes: 3, examples: 1 }).comps && D.apprDone({ homes: 3, examples: 0 }).comps && !D.apprDone({ homes: 2, examples: 0 }).comps);
ok("what stops a signature, in order", D.apprMissing({}).map(x => x[0]).join() === "setup,reconcile,report" && D.apprMissing({ name: "A", confirmed: true, signer: true, examples: 2 }).map(x => x[0]).join() === "comps" && !D.apprMissing({ name: "A", confirmed: true, signer: true }).length);

// Investment check.
const deal = o => Object.assign({ property: { name: "Lot", lotArea: 300, city: "Bauan" }, purchase: { price: 1000000 }, development: { devType: "Townhouse", floorArea: 400 }, sales: { saleMode: "sell", sellPricePerSqm: 50000 }, comparables: [] }, o);
ok("a full record lacks nothing", I.stopsAt(deal()) === 0 && !I.missing(deal()).length);
ok("a new one stops at the first step", I.stopsAt({ property: {}, purchase: {}, development: { devType: "Townhouse" }, sales: { saleMode: "sell" } }) === 1);
ok("the answer box names what is missing", I.missing(deal({ purchase: { price: 0 }, sales: { saleMode: "sell" } })).join() === "the asking price,the selling price");
ok("a pin on the map counts as a place", !I.errors(2, deal({ property: { lat: 13.7, lng: 121 } })).length && I.errors(2, deal({ property: {} })).length === 1);
ok("bare land needs no floor area, lots need a number of lots", !I.errors(5, deal({ development: { devType: "Vacant Lot" } })).length && I.errors(5, deal({ development: { devType: "Subdivision" } }))[0][0] === "development.lots");
ok("rent is asked only when it is rented", !I.errors(6, deal()).length && I.errors(6, deal({ sales: { saleMode: "rent", sellPricePerSqm: 5 } }))[0][2] === "the rent");
const h = { money: v => "P" + Math.round(v), pct: v => Math.round(v * 100) + "%" }, facts = o => Object.assign({ missing: [], mode: "sell", profit: 200, roi: 0.2, spend: 1000, rent: 0, irr: 0.15, place: 70, demand: 70, safe: 80, high: [], fees: 0.03, rentRate: 0.06, short: 0, cash: 400, toBuy: 100, loan: 600, monthly: 10, offer: 900, most: 0, risks: [{ name: "Flood", level: "high" }, { name: "Legal", level: "low" }], grade: "B", pass: true }, o);
ok("earn, earn little, lose", ["good", "thin", "bad"].join() === [I.answer(facts(), h), I.answer(facts({ profit: 50, roi: 0.05 }), h), I.answer(facts({ profit: -50, roi: -0.05 }), h)].map(x => x.state).join());
ok("a loss is written as a loss, without a minus sign", I.answer(facts({ profit: -50, roi: -0.05 }), h).top === "You would lose" && I.answer(facts({ profit: -50, roi: -0.05 }), h).big === "P50");
ok("nothing is worked out before the numbers are in", I.answer(facts({ missing: ["the lot size", "the town"] }), h).say === "Still to type: the lot size and the town.");
ok("each question finds its answer", [["What would I earn?", /You would earn P200/], ["How much cash do I need?", /P400 of your own: P100 to buy it and P300 to build\./], ["What could go wrong?", /Watch floods/], ["What should I offer?", /Start at P900/], ["Is the place good?", /70 of 100/], ["Should I buy it?", /grade B/], ["magkano ang tawad", /Start at/], ["hello", /I can answer these/]].every(x => x[1].test(I.reply(x[0], facts(), h))));
ok("the old tab names still open the right part", I.part("risk") === "place" && I.part("financing") === "money" && I.part("overview") === "overview" && I.part("nonsense") === "overview");
ok("every plan's questions have words", Object.keys(I.ASKS).every(p => I.PLANS[p] && I.ASKS[p].every(k => I.ASK_WORDS[k])));

// Value Guide.
const f = { municipality: "BAUAN", barangay: "POBLACION I", streetKey: "x", classification: "RR", area: 200 };
ok("nothing missing once the place, the land and the size are in", !G.missing(f).length);
ok("the street is asked, or skipped on purpose", G.missing(Object.assign({}, f, { streetKey: "" })).join() === "the street" && !G.missing(Object.assign({}, f, { streetKey: "", streetSkip: true })).length && !G.missing(Object.assign({}, f, { streetKey: "", allOther: true })).length);
ok("before the barangay, the street is not called missing", G.missing({}).indexOf("the street") < 0);
const word = q => G.ASKS[q.factorId === "infrastructure" ? "utilities" : q.factorId];
ok("each of the ten questions is asked in plain words", FLOW.QUESTIONS.length === 10 && FLOW.QUESTIONS.every(word));
ok("and every answer the sum knows has its own words", FLOW.QUESTIONS.every(q => FLOW.FACTORS.find(x => x.id === q.factorId).options.every(o => word(q)[1][o.value])), FLOW.QUESTIONS.map(q => [q.factorId, FLOW.FACTORS.find(x => x.id === q.factorId).options.filter(o => !word(q)[1][o.value]).map(o => o.value)]).filter(x => x[1].length));
ok("each kind of land has a plain name", FLOW.CLASSIFICATIONS.every(c => G.LAND[c.value]));
ok("shares are written as percent", G.share(250) === "+2.5%" && G.share(-1500) === "−15%" && G.share(0) === "");
ok("every reason for no figure says what to do", ["no-data", "municipality-not-found", "integrity-fail", "connection", "other"].every(r => G.noFigure(r).length > 40 && !/undefined|null|error/i.test(G.noFigure(r))));

// Shipping.
const sw = read("sw.js"), html = read("index.html"), app = read("js/app.js");
["office_desk", "office_invest", "office_guide"].forEach(x => ok("index.html and the offline copy both have " + x + ".js", new RegExp("js/" + x + "\\.js[^>]*defer").test(html) && sw.indexOf("js/" + x + ".js") >= 0));
ok("staff never see a database instruction", !/SQL Editor|supabase functions deploy|Apply database update/.test(app));

console.log(n - bad + " of " + n + " passed");
process.exit(bad ? 1 : 0);
