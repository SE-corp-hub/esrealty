/* The rules behind the Properties and Money pages (js/office_records.js): the next step of a sale,
 * a commission, a listing, a pre-selling unit, a tenant's rent, a rental unit, a repair and an ad,
 * and which group each one stands in. */
const path = require("path"), fs = require("fs");
const R = require(path.join(__dirname, "..", "js", "office_records.js"));
let bad = 0, n = 0;
const ok = (name, pass, detail) => { n++; if (!pass) bad++; console.log((pass ? "[PASS] " : "[FAIL] ") + name + (pass ? "" : "  " + JSON.stringify(detail))); };
const ids = groups => groups.map(g => g.id + ":" + g.rows.map(r => r.id).join("+")).join(" ");

// Sales.
const sale = (id, stage, o) => Object.assign({ id, stage, papers: [], paid: false, voided: false }, o || {});
ok("a reserved sale goes to the contract, then the deed, then the end", ["reservation", "cts", "doas"].every(s => R.saleNext(sale("a", s)).act === "advance"));
ok("a contract with papers missing asks for them and cannot be moved", !R.saleNext(sale("a", "cts", { papers: ["Tax clearance", "Title"] })).act && /2 more papers/.test(R.saleNext(sale("a", "cts", { papers: ["Tax clearance", "Title"] })).title));
ok("a finished sale asks for the commission until it is in", R.saleNext(sale("a", "done")).act === "paid" && !R.saleNext(sale("a", "done", { paid: true })).act);
ok("a cancelled sale can only be brought back", R.saleNext(sale("a", "cts", { voided: true })).act === "restore");
const sales = [sale("r", "reservation"), sale("c", "cts"), sale("d", "done"), sale("v", "doas", { voided: true }), sale("t", "doas")];
ok("no sale is lost between the three lists", R.SALE_SHOWS.reduce((t, s) => t + R.saleGroups(sales, s[0]).reduce((x, g) => x + g.rows.length, 0), 0) === sales.length);
ok("sales in progress stand in the order of a sale", ids(R.saleGroups(sales, "open")) === "reservation:r cts:c doas:t", ids(R.saleGroups(sales, "open")));

// Commission: nobody is paid before the approval, and only a person who may approve gets the button.
ok("pending, approved, paid", R.payNext("pending", true).to === "approved" && R.payNext("approved", true).to === "paid" && !R.payNext("paid", true).to);
ok("each step can be taken back", R.payNext("approved", true).undo === "pending" && R.payNext("paid", true).undo === "approved" && !R.payNext("pending", true).undo);
ok("without the right there is no button", !R.payNext("pending", false).to && !R.payNext("approved", false).to);

// Listings.
const home = o => Object.assign({ status: "available", live: true, idle: 3, autoOff: false, photo: "x", price: 5 }, o || {});
ok("a listing without a price asks for it first, then for photos", R.listingNext(home({ price: 0, photo: "" })).label === "Add the price" && R.listingNext(home({ photo: "", live: false })).label === "Add photos");
ok("a complete draft is offered to the website", R.listingNext(home({ live: false })).act === "publish");
ok("after 75 days it asks if it is still for sale", R.listingNext(home({ idle: 75 })).act === "fresh" && R.listingNext(home({ idle: 74 })).act === "ad");
ok("one taken off by the server can go back", R.listingNext(home({ live: false, autoOff: true, idle: 91 })).act === "publish");
ok("a sold one needs nothing", !R.listingNext(home({ status: "sold", idle: 400, price: 0 })).act && !R.listingLook(home({ status: "sold", idle: 400 })));
const counts = R.listingCounts([home(), home({ live: false }), home({ status: "sold" }), home({ idle: 80 })]);
ok("the counts add up", JSON.stringify(counts) === JSON.stringify({ all: 4, live: 2, draft: 1, look: 1, gone: 1 }), counts);

// Pre-selling units.
const unit = o => Object.assign({ status: "reserved", payments: 3, due: null, papers: [], sale: false }, o || {});
ok("a free unit can be reserved", R.unitNext(unit({ status: "available" })).act === "reserve" && R.unitNext(unit({ status: "blocked" })).act === "available");
ok("a reserved one without a plan asks for the plan", R.unitNext(unit({ payments: 0 })).act === "plan" && R.unitFlag(unit({ payments: 0 })) === "No payment plan yet");
const lateUnit = unit({ due: { what: "Down payment 2", amount: "P20,000", days: -4 } });
ok("a late payment is said with its days", /Collect P20,000/.test(R.unitNext(lateUnit).title) && /late by 4 days/.test(R.unitNext(lateUnit).text) && R.unitFlag(lateUnit) === "Payment late by 4 days");
ok("all paid leads to sold", R.unitNext(unit()).act === "sold");
ok("a sold unit still asks for its papers", /Deed of sale/.test(R.unitNext(unit({ status: "sold", papers: ["Deed of sale"] })).title) && !R.unitNext(unit({ status: "sold" })).act);

// Rent.
const rent = o => Object.assign({ name: "Ana", sent: "", late: "", bills: 0, days: 0, state: "paid", due: "", dueOn: "", nextOn: "Jan 5" }, o || {});
ok("a payment the tenant sent is checked before anything else", R.rentIn(rent({ sent: "P5,000", late: "P9,000", bills: 2, days: 40 })) === "check" && R.rentNext(rent({ sent: "P5,000", late: "P9,000" })).act === "confirm");
ok("late rent says how much, how many bills and how old", /Collect P9,000/.test(R.rentNext(rent({ late: "P9,000", bills: 2, days: 40 })).title) && /2 unpaid bills, the oldest late by 40 days/.test(R.rentNext(rent({ late: "P9,000", bills: 2, days: 40 })).text), R.rentNext(rent({ late: "P9,000", bills: 2, days: 40 })).text);
ok("one bill, one day, in the singular", /1 unpaid bill, the oldest late by 1 day\./.test(R.rentNext(rent({ late: "P9,000", bills: 1, days: 1 })).text) && R.rentFlag(rent({ late: "P9,000", bills: 1, days: 1 })) === "Late by 1 day");
ok("rent due this month", R.rentIn(rent({ state: "due", due: "P5,000", dueOn: "Jan 5" })) === "due" && R.rentFlag(rent({ state: "due", dueOn: "Jan 5" })) === "Due Jan 5");
ok("paid up needs nothing but says when the next one is due", !R.rentNext(rent()).act && /Jan 5/.test(R.rentNext(rent()).text) && R.rentFlag(rent()) === "");

// Rental units.
const door = o => Object.assign({ used: 1, cap: 1, fixing: false, listing: "", canList: true, late: "", days: null }, o || {});
ok("a tenant who owes comes before a lease that ends", R.homeNext(door({ late: "P5,000", days: 12 })).act === "rent" && R.homeNext(door({ days: 12 })).act === "renew");
ok("an empty unit is listed, then put on the website, then waits", R.homeNext(door({ used: 0 })).act === "list" && R.homeNext(door({ used: 0, listing: "draft" })).act === "listing" && R.homeNext(door({ used: 0, listing: "live" })).act === "lease");
ok("a person who cannot make listings is not offered one", R.homeNext(door({ used: 0, canList: false })).act === "lease");
ok("the line under a unit", R.homeFlag(door()) === "" && R.homeFlag(door({ used: 0 })) === "Empty" && R.homeFlag(door({ used: 0, fixing: true })) === "Being fixed" && R.homeFlag(door({ used: 1, cap: 4 })) === "Room for 3 more" && R.homeFlag(door({ days: 1 })) === "Lease ends in 1 day");

// Repairs.
const fixes = [{ id: "a", status: "open", tenant: true }, { id: "b", status: "open", tenant: false }, { id: "c", status: "in progress", tenant: true }, { id: "d", status: "completed" }, { id: "e", status: "closed" }];
ok("what tenants asked for is on top, finished ones last", ids(R.grouped(fixes, R.REPAIR_GROUPS, R.repairIn)) === "asked:a open:b doing:c done:d+e", ids(R.grouped(fixes, R.REPAIR_GROUPS, R.repairIn)));
ok("asked, being fixed, finished", R.repairNext(fixes[0]).act === "doing" && R.repairNext(fixes[2]).act === "fixed" && !R.repairNext(fixes[3]).act && !R.repairNext(fixes[4]).act);

// Ads.
const ad = o => Object.assign({ draft: false, channel: "Lamudi", views: 0, asked: 0, days: null }, o || {});
ok("a new ad is copied and posted by hand", R.adNext(ad({ draft: true })).act === "posted" && /Lamudi/.test(R.adNext(ad({ draft: true })).title));
ok("a posted ad asks for its numbers, and again after a week", R.adNext(ad()).act === "numbers" && R.adFlag(ad()) === "No numbers yet" && R.adFlag(ad({ days: 9, views: 5 })) === "Numbers are 9 days old" && !R.adNext(ad({ days: 2, views: 50, asked: 1 })).act);
ok("many who saw it and nobody who asked is said", /nobody asked/.test(R.adNext(ad({ days: 1, views: 300 })).title));
ok("stock in words", R.stockWords({ available: 2, rfo: 1, reserved: 1, sold: 4 }) === "3 open, 1 reserved, 4 sold" && R.stockWords({ sold: 1 }) === "1 sold", R.stockWords({ available: 2, rfo: 1, reserved: 1, sold: 4 }));

// Rows from the server put over the ones on this device.
const sid = i => "0000000" + i + "-0000-4000-8000-000000000000";
const put = R.fromServer([{ id: sid(1), price: 1, papers: ["ID"] }, { id: sid(2), price: 2 }, { id: "psu-17", price: 3 }], [{ id: sid(1), price: 10 }, { id: sid(3), price: 30 }]);
ok("the server's figure wins, what only this device knows stays", put[0].price === 10 && put[0].papers.length === 1, put[0]);
ok("a row deleted on the server goes, one that never reached it stays", put.map(r => r.id).join() === [sid(1), sid(3), "psu-17"].join(), put.map(r => r.id));
ok("nothing to start from", R.fromServer(undefined, undefined).length === 0);

// Words and drawing.
ok("minutes in words", [[1, "1 minute"], [45, "45 minutes"], [60, "1 hour"], [600, "10 hours"], [4320, "3 days"], [-1, ""], [null, "0 minutes"]].every(x => R.minutes(x[0]) === x[1]), [1, 45, 60, 600, 4320, -1].map(R.minutes));
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]), D = R.painter({ esc, icon: () => "" });
const evil = '<img src=x onerror="1">', html = D.rowList([{ id: "g", title: evil, rows: [{ id: evil, title: evil, side: evil, sub: evil, flag: evil }] }], { open: "data-x", here: "", more: "data-more" }) + D.next({ title: evil, text: evil }, "") + D.figures([[evil, "1", evil]]) + D.shares([{ name: evil, note: evil, value: 1, amount: evil }]) + D.shows(evil, "data-y", "", [[evil, evil, 1]]);
ok("names people typed are never run as code", html.indexOf("<img") < 0);
const many = D.rowList([{ id: "g", title: "All", rows: Array.from({ length: 60 }, (_, i) => ({ id: "r" + i, title: "Row " + i })) }], { open: "data-x", here: "r3", more: "data-more", all: {} });
ok("a long group shows 40 and says how many more", (many.match(/<li /g) || []).length === 40 && /Show 20 more/.test(many) && /aria-current="true"/.test(many));

const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
ok("index.html and the offline copy both have the file", /js\/office_records\.js" defer/.test(read("index.html")) && /"\.\/js\/office_records\.js"/.test(read("sw.js")));
console.log(bad ? bad + " of " + n + " FAILED" : "ALL " + n + " PASSED");
process.exit(bad ? 1 : 0);
