// The board on Today, the Results page and their charts (js/office_board.js, js/office_charts.js).
// Run: node tests/office_board_node.js
const BOARD = require("../js/office_board.js"), CH = require("../js/office_charts.js");
let failed = 0;
function check(name, ok, detail) { if (!ok) failed++; console.log("[" + (ok ? "PASS" : "FAIL") + "] " + name + (ok ? "" : " — " + detail)); }
const esc = s => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const P = BOARD.painter({ esc: esc, icon: n => "<svg data-i=" + n + "></svg>", money: n => "₱" + Number(n).toLocaleString("en-US") });
const words = html => html.replace(/<(details)[\s\S]*?<\/details>/g, " ").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

const d = () => ({
  today: "2026-12-30", span: "month", map: "",
  leads: [{ on: "2026-12-02", status: "new", source: "Facebook", town: "lipa-city" }, { on: "2026-12-05", status: "contacted", source: "Facebook", town: null }, { on: "2026-11-05", status: "lost", source: "Walk-in", lost: "Price or budget", town: "" }, { on: "2026-10-01", status: "closed", source: "Referral", town: "bauan" }],
  sales: [{ on: "2026-12-10", stage: "doas", value: 4000000, fee: 120000, unpaid: true, town: "bauan" }, { on: "2026-11-10", stage: "done", value: 2000000, fee: 60000, unpaid: false, town: "bauan" }, { on: "", stage: "cts", value: 3000000, fee: 0, unpaid: true, town: "lipa-city" }, { on: "", stage: "reservation", value: 1000000, fee: 0, unpaid: true, town: "" }],
  fees: true, pay: { pending: 120000, approved: 0, paid: 60000 },
  rent: [{ on: "2026-12-04", value: 20000 }, { on: "2026-11-04", value: 25000 }], spent: [{ on: "2026-12-08", value: 5000 }], owed: 8000, late: 1, ages: [3000, 0, 5000, 0],
  units: [{ name: "Casa, 1", state: "full", note: "Ana", town: "bauan" }, { name: "Casa, 2", state: "late", note: "Ben", town: "bauan" }, { name: "Casa, 3", state: "empty", note: "", town: "bauan" }],
  listings: [{ on: "2026-12-01", value: 5000000, status: "available", kind: "House & Lot", town: "lipa-city" }, { on: "2026-12-01", value: 1000000, status: "reserved", kind: "Lot Only", town: "" }, { on: "2026-12-01", value: 9000000, status: "sold", kind: "Lot Only", town: "bauan" }],
  inquiries: 2, looks: [{ id: "l1", title: "Corner <home>", seen: 9, asked: 1 }],
  people: [{ name: "Ana", sales: 2, worth: 6000000, leads: 3, won: 1, homes: 1 }]
});
const o = () => ({ title: "Today", date: "Wednesday, December 30", words: "3 things need you today.", levels: [1, 2, 0], look: "night", lookSwitch: true, next: { title: "Call Ana", detail: "Buyer", when: "2 days late", open: ["lead", "x1"], phone: "0917 123 4567" } });

/* the figures */
const v = P.vitals(d());
check("five figures for the office", v.map(f => f.label).join() === "New leads,1 sale closed,Commission,Rent collected,Listed now", v.map(f => f.label).join());
check("a sale counts as sold from the Deed of Sale, in the month it closed", v[1].value === "₱4,000,000" && v[1].line.length === 12 && v[1].line[11] === 4000000 && v[1].line[10] === 2000000, JSON.stringify(v[1]));
check("commission says what is not paid out, without an arrow", v[2].value === "₱120,000" && /₱120,000 not paid out yet/.test(v[2].note) && !v[2].trend, JSON.stringify(v[2]));
check("rent says what is owed", v[3].late === true && /₱8,000 still owed/.test(v[3].note), v[3].note);
check("sold homes are not counted as listed", v[4].value === "2" && v[4].parts.map(p => p[1]).join() === "1,1", JSON.stringify(v[4]));
const agent = d(); delete agent.rent; delete agent.units; agent.fees = false;
check("an agent gets no commission and no rent anywhere", !/ommission|Rent/.test(P.tiles(P.vitals(agent)) + P.deck(agent, o()) + P.todayCards(agent)) && !/Rentals/.test(P.sheet(agent, "rentals")), P.vitals(agent).map(f => f.label).join());

/* the board */
const deck = P.deck(d(), o());
check("one main button on the board, for the first thing to do", (deck.match(/btn-primary/g) || []).length === 1 && /data-office-open="lead\|x1"/.test(deck) && /tel:09171234567/.test(deck), words(deck).slice(0, 200));
check("the bar has a part for each kind of task that exists", (deck.match(/data-board-jump/g) || []).length === 2 && /data-board-jump="late"/.test(deck) && !/data-board-jump="soon"/.test(deck), "");
check("the look can be changed, and the button names the other one", /data-look="night"/.test(deck) && /data-board-look="bright"/.test(deck) && /Bright look/.test(deck), "");
check("no look button where the theme decides", !/data-board-look/.test(P.deck(d(), Object.assign(o(), { lookSwitch: false }))), "");
const bare = P.deck(null, Object.assign(o(), { next: null, levels: [0, 0, 0], gap: "Wait for it" }));
check("while records are on their way there is no figure and no light on the map", !/office-figure|class="hm-beam"|deck-bar|btn-primary/.test(bare) && /class="hm"/.test(bare) && /Wait for it/.test(bare) && /<h1>Today/.test(bare), words(bare));

const calm = P.deck(Object.assign(d(), { listings: [] }), Object.assign(o(), { next: null, levels: [0, 0, 0], adds: [["lead", "Lead"], ["listing", "Listing"], ["person", "Person"]] }));
check("with nothing to do, the board offers what to add, the first listing first", /Add your first listing/.test(calm) && /btn-primary" data-office-add="listing">Add a listing</.test(calm) && /btn-ghost" data-office-add="lead">Add a lead</.test(calm) && !/person/.test(calm), words(calm).slice(0, 300));
check("a figure that was always zero says Nothing yet", /Sales closed ₱0 Nothing yet/.test(words(P.tiles(P.vitals(Object.assign(d(), { sales: [] }))))), words(P.tiles(P.vitals(Object.assign(d(), { sales: [] })))));
check("no arrow when there was nothing before", P.vitals(Object.assign(d(), { leads: [{ on: "2026-12-02", status: "new" }] }))[0].trend === "", "");
const one = words(P.cards(Object.assign(d(), { sales: [] }), ["money"]));
check("the money chart leaves out a kind that never had a peso", /₱20,000 of rent this month/.test(one) && !/Commission/.test(one), one);

/* the map */
check("the map opens on the first list that has a town, and says what is not on it", /data-board-map="listings" aria-pressed="true"/.test(deck) && /1 listed in 1 town of Batangas\. 1 outside Batangas\./.test(words(deck)), words(deck).slice(-300));
const sales = P.map(Object.assign(d(), { map: "sales" }));
check("the map of sales counts every sale at its town", /3 sales in 2 towns of Batangas/.test(words(sales)) && /Bauan, 2 sales/.test(sales) && /Lipa, 1 sale"/.test(sales), words(sales));
const none = d(); none.listings = []; none.leads = []; none.sales = []; none.units = []; none.people = []; none.pay = { pending: 0, approved: 0, paid: 0 };
check("an empty map says what lights it up", /Each home or lot you list lights up its town/.test(words(P.map(none))) && !/class="hm-beam"/.test(P.map(none)), words(P.map(none)));
check("a picked list the person may not see is not used", /data-board-map="listings" aria-pressed="true"/.test(P.map(Object.assign({}, agent, { map: "rentals" }))), "");

/* the charts */
const T = P.todayCards(d());
check("Today's charts say what was found", /₱140,000 earned this month/.test(words(T)) && /2 sales on the way, worth ₱4,000,000/.test(words(T)) && /2 open leads, 1 not called yet/.test(words(T)) && /2 of 3 units have a tenant/.test(words(T)), words(T).slice(0, 600));
check("every chart with columns has the same numbers as a table", /<td>December 2026<\/td><td class="num">₱20,000<\/td><td class="num">₱120,000<\/td><td class="num">₱140,000<\/td>/.test(T), (T.match(/<tbody>.{0,260}/) || [""])[0]);
check("columns: twelve months, this one marked, each with a tip", (T.match(/<li tabindex="0" class="(is-now)?" data-tip/g) || []).length === 12 && /class="is-now" data-tip="December 2026\nRent collected\t₱20,000\nCommission earned\t₱120,000\nTogether\t₱140,000"/.test(T), "");
check("no charts at all for someone with no records", P.todayCards({ today: "2026-12-30", span: "month", leads: [], sales: [], listings: [], rent: [], units: [], spent: [], owed: 0, ages: [0, 0, 0, 0], fees: true, pay: { pending: 0, approved: 0, paid: 0 } }) === "", "");

/* Results */
const all = ["sales", "leads", "listings", "rentals"].map(s => P.sheet(d(), s)).join("");
check("Results: four sheets", P.sheetsOf(d()).map(s => s[0]).join() === "sales,leads,listings,rentals" && (all.match(/data-sheet=/g) || []).length === 4, "");
check("Results: sales, payouts, people, sources, reasons, visits, costs, age of the rent", /₱4,000,000 sold this month/.test(words(all)) && /₱120,000 of commission is still to go out/.test(words(all)) && /Ana sold the most/.test(words(all)) && /Most leads come from Facebook/.test(words(all)) && /1 won and 1 lost/.test(words(all)) && /₱15,000 is left after costs/.test(words(all)) && /₱8,000 of rent is late ₱5,000 of it for more than two months/.test(words(all)), words(all));
check("names are written as text, never as code", /Corner &lt;home&gt;/.test(all) && !/<home>/.test(all), "");
check("opens the first sheet that has something", P.sheetOf(Object.assign(d(), { sales: [] }), "") === "leads" && P.sheetOf(d(), "rentals") === "rentals" && P.sheetOf(agent, "rentals") === "sales", "");
const empty = P.sheet(none, "sales");
check("an empty sheet says what to do, with nothing to print", /No sale is written yet/.test(empty) && /data-office-open="page\|sales"/.test(empty) && !/data-board-print/.test(empty), words(empty));
check("a loss is said as a loss", /Costs were ₱5,000 more than the rent/.test(words(P.cards(Object.assign(d(), { spent: [{ on: "2026-12-08", value: 25000 }] }), ["left"]))), "");
check("on the Rentals page the units have no button to Rentals", !/Open Rentals/.test(P.cards(Object.assign(d(), { at: "rentals" }), ["units"])) && /Open Rentals/.test(P.cards(d(), ["units"])), "");
check("no movement or colour names leak a missing value", !/undefined|NaN|Infinity/.test(deck + T + all + sales + empty + bare), (deck + T + all).match(/.{30}(undefined|NaN|Infinity).{30}/));

/* the parts */
const C = CH.painter({ esc: esc });
check("a flat line for a figure that was always zero", /is-flat/.test(C.spark([0, 0, 0])) && !/NaN/.test(C.spark([0, 5])), "");
check("a bar of nothing is drawn empty", /is-empty/.test(C.split([{ name: "A", value: 0, c: "c1" }], String)), "");
check("town names read as people write them", ["LIPA CITY", "STO. TOMAS CITY", "BATANGAS CITY", "MATAAS NA KAHOY"].map(n => CH.townName({ name: n })).join() === "Lipa,Sto. Tomas,Batangas City,Mataas na Kahoy", ["LIPA CITY", "STO. TOMAS CITY", "BATANGAS CITY", "MATAAS NA KAHOY"].map(n => CH.townName({ name: n })).join());
console.log(failed ? failed + " FAILED" : "ALL PASS");
process.exit(failed ? 1 : 0);
