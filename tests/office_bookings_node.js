"use strict";
/* The Bookings page without a browser (js/office_bookings.js): which nights clash, how a guest leaving and one arriving share a
   day, where the money of a booking goes, what to do next, and what the demo refuses. The database's own rules are
   in tests/db/test_bookings.sql. */
const B = require("../js/office_bookings.js");
let ok = 0, bad = 0;
const check = (name, pass, detail) => { if (pass) { ok++; console.log("[PASS] " + name); } else { bad++; console.log("[FAIL] " + name + " -- " + JSON.stringify(detail)); } };
const say = n => "P" + n, T = "2027-01-10";
const stay = (id, a, b, o) => Object.assign({ id, unit_id: "u1", source: "airbnb", kind: "guest", status: "booked", check_in: a, check_out: b, clean_list: [], created_at: "2027-01-01" }, o);

/* Today */
{
  const read = f => require("fs").readFileSync(require("path").join(__dirname, "../js/" + f), "utf8");
  const shell = read("office_shell.js"), mine = [...new Set([...read("office_bookings_page.js").matchAll(/(?:kind: |\bput\()"([a-z]+)", (?:level: )?"/g)].map(m => m[1]))];
  const theirs = [...shell.matchAll(/\badd\("([a-z]+)"/g)].map(m => m[1]), rank = /var RANK = \{([\s\S]*?)\}/.exec(shell)[1], icons = /var KIND_ICON = \{(.*?)\}/.exec(shell)[1];
  check("every booking task has its own place and picture on Today, shared with no other task", mine.length > 3 && mine.every(k => theirs.indexOf(k) === -1 && new RegExp("\\b" + k + ":").test(rank) && new RegExp("\\b" + k + ":").test(icons)), [mine, theirs]);
}

/* days */
check("a month ends where it should", B.addDays("2027-02-28", 1) === "2027-03-01" && B.addDays("2028-02-28", 1) === "2028-02-29" && B.addDays("2027-01-01", -1) === "2026-12-31");
check("nights are counted over a year's end", B.nights("2026-12-30", "2027-01-02") === 3);
check("one night is one night", B.span(stay("a", "2027-01-31", "2027-02-01")) === "Jan 31 to Feb 1, 1 night", B.span(stay("a", "2027-01-31", "2027-02-01")));
check("the month before January is December", B.monthEdge("2027-01", -1) === "2026-12" && B.monthEdge("2026-12", 1) === "2027-01");
check("hours read as people say them", B.clock("14:00:00") === "2 PM" && B.clock("12:00") === "12 PM" && B.clock("00:30") === "12:30 AM" && B.clock("") === "");

/* clashes */
const s1 = stay("s1", "2027-01-12", "2027-01-15"), s2 = stay("s2", "2027-01-15", "2027-01-17", { source: "booking" }), s3 = stay("s3", "2027-01-16", "2027-01-18", { source: "agoda", created_at: "2027-01-05" });
check("a guest may arrive on the day another leaves", B.clashes([s1, s2], [], T).length === 0);
check("one shared night is a clash", B.clashes([s1, s2, s3], [], T).map(c => c.a.id + c.b.id).join() === "s2s3", B.clashes([s1, s2, s3], [], T));
check("the same dates on two apps are asked about, not called two guests", B.clashes([s1, stay("x", "2027-01-12", "2027-01-15", { source: "booking" })], [], T)[0].same === true && B.clashes([s1, stay("x", "2027-01-12", "2027-01-15")], [], T)[0].same === false);
check("a clash of the past, a cancelled one, another unit and an app's own closing are none", B.clashes([stay("a", "2027-01-01", "2027-01-05"), stay("b", "2027-01-02", "2027-01-05"), s1, stay("c", "2027-01-12", "2027-01-15", { status: "ignored" }), stay("d", "2027-01-12", "2027-01-15", { unit_id: "u2" }), stay("e", "2027-01-12", "2027-01-15", { kind: "block" })], [], T).length === 0);
const lease = { id: "l1", unit_id: "u1", from: "2027-01-14", to: "2027-07-01", name: "Mario" };
check("a tenant's lease and a guest clash too", B.clashes([s1], [lease], T)[0].lease === lease && B.clashes([s1], [Object.assign({}, lease, { from: "2027-01-15" })], T).length === 0);
check("a lease without an end holds every later night", B.takenBy([], [Object.assign({}, lease, { to: "" })], "u1", "2030-01-01", "2030-01-02") === "the lease of Mario");
check("what is in the way is named", B.takenBy([s1], [], "u1", "2027-01-14", "2027-01-16") === "Airbnb, Jan 12 to Jan 15, 3 nights" && B.takenBy([s1], [], "u1", "2027-01-15", "2027-01-16") === "" && B.takenBy([s1], [], "u1", "2027-01-12", "2027-01-13", "s1") === "");

/* the calendar */
let r = B.row("u1", [s1, s2], [], T, 14);
check("leaving and arriving on one day meet in the middle of it", r.lanes === 1 && r.bars[0].at + r.bars[0].wide === r.bars[1].at, r);
r = B.row("u1", [s2, s3], [], T, 14);
check("two on one night stand on two lines", r.lanes === 2 && r.bars[0].lane !== r.bars[1].lane, r);
r = B.row("u1", [stay("a", "2027-01-05", "2027-01-12"), stay("b", "2027-01-20", "2027-01-30")], [], T, 14);
check("a bar that began earlier or ends later is cut at the edge and says so", r.bars[0].at === 1 && r.bars[0].before && !r.bars[0].after && r.bars[1].after && r.bars[1].at + r.bars[1].wide === 29, r);
check("a guest who is gone by the first night is not drawn", B.row("u1", [stay("a", "2027-01-05", "2027-01-09")], [], T, 7).bars.length === 0 && B.row("u1", [stay("a", "2027-01-05", T)], [], T, 7).bars.length === 0);
r = B.row("u1", [s1, stay("k", "2027-01-11", "2027-01-18", { kind: "block", source: "booking" })], [], T, 14);
check("days an app closed show only where nothing else explains them", r.bars.filter(b => b.kind === "block").map(b => b.from + ">" + b.to).join() === "2027-01-11>2027-01-12,2027-01-15>2027-01-18" && r.lanes === 1, r);
r = B.row("u1", [], [lease], T, 14);
check("a tenant's months are drawn as well", r.bars.length === 1 && r.bars[0].lease && r.bars[0].text === "Mario" && r.bars[0].after, r);

/* guests */
const g = (s, m) => B.groupOf(s, T, m);
check("each guest stands in one group", [g(stay("a", T, "2027-01-12")), g(stay("a", "2027-01-08", T)), g(stay("a", "2027-01-06", "2027-01-08")), g(stay("a", "2027-01-06", "2027-01-08", { cleaned_at: "x" })), g(stay("a", "2027-01-09", "2027-01-12")), g(s1), g(s1, { s1: 1 }), g(stay("a", T, "2027-01-12", { status: "cancelled" }))].join() === "in,out,clean,was,here,next,clash,off");
check("nights we closed need no cleaning, and an old stay is let go", !B.needsClean(stay("a", "2027-01-06", "2027-01-08", { kind: "hold" }), T) && !B.needsClean(stay("a", "2026-11-06", "2026-11-08"), T) && g(stay("a", "2026-11-06", "2026-11-08")) === "was");

/* money */
const unit = { price: 2000, price_weekend: 2500, fee_pct: 10, clean_cost: 500, arrive: "14:00", leave: "12:00" };
check("Friday and Saturday nights cost the weekend price", B.usualPrice(stay("a", "2027-01-14", "2027-01-18"), unit) === 2000 + 2500 + 2500 + 2000, B.usualPrice(stay("a", "2027-01-14", "2027-01-18"), unit));
check("no usual price, no suggestion", B.usualPrice(s1, null) === 0 && B.usualPrice(s1, { price: null }) === 0);
let u = B.usualShares(10000, unit, { cut_pct: 15 }, "airbnb");
check("the app's share, 12% VAT on it, and the fee on what is paid out", u.app_fee === 1500 && u.app_vat === 180 && u.manager_fee === 832, u);
check("a direct guest pays no app", JSON.stringify(B.usualShares(10000, unit, { cut_pct: 15 }, "direct")) === '{"app_fee":0,"app_vat":0,"manager_fee":1000}');
check("without a known share nothing is made up", B.usualShares(10000, { fee_pct: null }, null, "agoda").app_fee === undefined && B.usualShares(10000, { fee_pct: null }, null, "agoda").manager_fee === undefined);
const paid = { gross: "10000", app_fee: "1500", app_vat: "180", withheld: "100", clean_cost: "500", manager_fee: "822" };
let m = B.money(stay("a", "2027-01-05", "2027-01-08", paid));
check("the sum adds up, also when the server sends text", m.payout === 8220 && m.owner === 6898 && m.apps === 1780, m);
check("no amount is not zero", B.money(s1) === null && B.money(stay("a", "x", "y", { gross: 0 })).owner === 0);
const done = stay("d", "2026-12-28", "2027-01-02", Object.assign({}, paid, { payout_on: "2027-01-03", owner_paid_on: "2027-01-04" })), wait = stay("w", "2027-01-05", "2027-01-08", paid), none = stay("n", "2027-01-08", "2027-01-09", { source: "agoda" });
m = B.monthSum([done, wait, none, stay("c", "2027-01-01", "2027-01-03", { status: "cancelled", gross: 9 }), stay("h", "2027-01-01", "2027-01-03", { kind: "hold" })], "2027-01");
check("a booking counts in the month the guest leaves", m.bookings === 3 && m.gross === 20000 && m.owner === 13796 && B.monthSum([done], "2026-12").bookings === 0, m);
check("missing amounts, unchecked money and unsent shares are listed", m.missing.map(x => x.id).join() === "n" && m.waiting.map(x => x.id).join() === "w" && m.toSend.map(x => x.id).join() === "w");
check("the average leaves out nights without an amount", m.average === 20000 / 8, m.average);
let f = B.filled(["u1"], [stay("a", "2027-01-30", "2027-02-03"), stay("h", "2027-02-05", "2027-02-10", { kind: "hold" })], [Object.assign({}, lease, { from: "2027-02-20", to: "2027-05-01" })], "2027-02");
check("closed nights and a tenant's nights are not for sale", f.sold === 2 && f.open === 28 - 5 - 9 && f.pct === 14, f);
f = B.filled(["u1"], [s2, s3], [], "2027-01");
check("a night sold twice is one night", f.sold === 3, f);

/* what next */
const next = (s, o) => B.next(s, Object.assign({ today: T, unit, say }, o));
check("a booking from an app asks for the name first", next(s1).act === "edit" && /in 2 days/.test(next(s1).title), next(s1));
check("the same dates on two apps can be left out in one tap", next(s1, { clash: { a: s1, b: stay("x", "2027-01-12", "2027-01-15", { source: "booking" }), same: true } }).act === "drop");
check("a real double booking names who booked first and has no quick button", /Keep the guest who booked first, Guest from Booking.com/.test(next(s3, { clash: { a: s2, b: s3 } }).text) && !next(s3, { clash: { a: s2, b: s3 } }).act, next(s3, { clash: { a: s2, b: s3 } }));
const left = stay("a", "2027-01-08", T);
check("the guest leaves, the unit is cleaned, and who comes next is said", next(left, { after: stay("b", T, "2027-01-12") }).act === "clean" && /leaves today, by 12 PM. The next guest arrives today/.test(next(left, { after: stay("b", T, "2027-01-12") }).text));
const clean = Object.assign({}, left, { cleaned_at: "x" });
check("then the amounts, the payout, the owner, and done", next(clean).act === "money" && next(Object.assign({}, clean, paid)).act === "received" && next(Object.assign({}, clean, paid, { payout_on: T })).title === "Send the owner P6898" && next(Object.assign({}, clean, paid, { payout_on: T, owner_paid_on: T, owner_paid_ref: "GC 1" })).text === "The owner got P6898 on Jan 10, reference GC 1.");
check("a guest who is still here is not a reason to pay the owner yet", next(stay("a", "2027-01-09", "2027-01-12", Object.assign({}, paid, { payout_on: T }))).act === undefined);
check("one the app cancelled cannot be put back, one we cancelled can", !next(stay("a", T, "2027-01-12", { status: "cancelled", by_app: true })).act && next(stay("a", T, "2027-01-12", { status: "cancelled" })).act === "restore");

/* the apps */
const now = Date.parse("2027-01-10T08:00:00Z"), link = o => Object.assign({ id: "k", unit_id: "u1", source: "airbnb", state: "ok", last_ok_at: "2027-01-10T07:55:00Z", out_read_at: "2027-01-10T06:00:00Z" }, o);
check("a healthy app says when it was read", B.linkSays(link(), now).text === "Read 5 minutes ago. Airbnb also reads ours." && !B.linkSays(link(), now).bad);
check("an app that never took our calendar is told apart", /has not read our calendar yet/.test(B.linkSays(link({ out_read_at: null }), now).text) && B.linkSays(link({ out_read_at: null }), now).act === "Give it our calendar");
check("an app that stopped reading ours says since when", /has not read our calendar since 3 days/.test(B.linkSays(link({ out_read_at: "2027-01-07T06:00:00Z" }), now).text), B.linkSays(link({ out_read_at: "2027-01-07T06:00:00Z" }), now).text);
check("a broken and an empty calendar need somebody", B.linkSays(link({ state: "failing", last_error: "Not found" }), now).bad && /We changed nothing/.test(B.linkSays(link({ state: "empty" }), now).text));
let a = B.attention(B.clashes([s2, s3], [], T), [link({ state: "failing" }), link({ state: "waiting" })], () => "Main house", now);
check("double bookings come before broken links, an unfinished one is no alarm", a.length === 2 && a[0].kind === "clash" && a[0].open === "s3" && a[1].kind === "link", a);

/* the demo keeps the same rules */
const book = {}, ctx = { leases: [lease], id: () => "new" }, run = (fn, args) => B.local(book, fn, args, ctx);
check("the demo adds a booking and refuses a taken night", !run("stay_save", { p_id: "1", p: { unit_id: "u1", check_in: "2027-01-10", check_out: "2027-01-12" } }).error && /taken: a direct booking/.test(run("stay_save", { p_id: "2", p: { unit_id: "u1", check_in: "2027-01-11", check_out: "2027-01-13" } }).error.message) && /lease of Mario/.test(run("stay_save", { p_id: "3", p: { unit_id: "u1", check_in: "2027-01-13", check_out: "2027-01-15" } }).error.message));
check("a cancelled one frees its nights, and cannot come back onto a taken one", (run("stay_cancel", { p_id: "1" }), !run("stay_save", { p_id: "2", p: { unit_id: "u1", check_in: "2027-01-11", check_out: "2027-01-13" } }).error) && /taken now/.test(run("stay_restore", { p_id: "1" }).error.message));
check("money is not marked before there is an amount", /what the guest paid/.test(run("stay_money", { p_ids: ["2"], p_step: "received", p_on: T }).error.message));

/* drawing */
const P = B.painter({ esc: x => String(x).replace(/[&<>"]/g, c => "&#" + c.charCodeAt(0) + ";"), icon: () => "", say });
const html = P.calendar({ units: [{ id: "u1", name: "<b>Main", place: "Beach" }], stays: [stay("s1", "2027-01-12", "2027-01-15", { guest_name: '<img src=x onerror="1">' }), s2], leases: [lease], from: T, days: 14, today: T, can: true, clashing: { s1: 1 } });
check("a name with code in it stays a name", html.indexOf("<img") < 0 && html.indexOf("<b>Main") < 0);
check("every bar names its app, so the colour is never the only sign", /<b>Airbnb<\/b>/.test(html) && /<b>Booking.com<\/b>/.test(html) && /aria-label="Two bookings on the same nights\. /.test(html));
check("the legend lists only what is on the screen", /Tenant by the month/.test(html) && !/Agoda/.test(html));
check("nights that have passed and a viewer get no add button", !/data-bk-night/.test(P.calendar({ units: [{ id: "u1", name: "A", place: "" }], stays: [], leases: [], from: T, days: 7, today: T, can: false, clashing: {} })) && (P.calendar({ units: [{ id: "u1", name: "A", place: "" }], stays: [], leases: [], from: "2027-01-08", days: 7, today: T, can: true, clashing: {} }).match(/data-bk-night/g) || []).length === 5);
check("no long dash or arrow in what people read", !/[\u2013\u2014\u2192]/.test(html + P.sums(wait) + P.cleaning(wait, true)));
console.log("\n" + (bad ? bad + " FAILED, " : "ALL GREEN, ") + ok + " passed");
process.exit(bad ? 1 : 0);
