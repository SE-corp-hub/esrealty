/* The words and pages of the people the office serves (js/office_home.js): a tenant's rent, an owner's
 * rentals, a buyer's or seller's list, and the short menu each of them gets. No browser. */
const fs = require("fs"), path = require("path");
const H = require(path.join(__dirname, "..", "js", "office_home.js")), O = require(path.join(__dirname, "..", "js", "office_shell.js"));
let n = 0, bad = 0;
const ok = (name, good, detail) => { n++; if (!good) bad++; console.log((good ? "[PASS] " : "[FAIL] ") + name + (good || detail == null ? "" : ": " + JSON.stringify(detail))); };
const same = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), a);
const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8"), app = read("js/app.js");

// A tenant's rent, in one sentence.
same("one late bill", H.rentWords({ state: "late", owes: "₱5,000", since: "5 Dec", days: 25 }), { late: true, title: "You owe ₱5,000", text: "It was due on 5 Dec, 25 days ago." });
same("several late bills name the oldest", H.rentWords({ state: "late", owes: "₱9,000", since: "5 Nov", days: 1, many: true }).text, "The oldest was due on 5 Nov, 1 day ago.");
same("rent that is coming", H.rentWords({ state: "due", amount: "₱5,000", on: "5 Jan" }).title, "₱5,000 is due on 5 Jan");
same("rent that is paid", H.rentWords({ state: "paid", on: "5 Feb" }), { title: "Your rent is paid", text: "The next rent is due on 5 Feb." });
same("a lease that has not started", H.rentWords({ state: "upcoming", starts: "1 Feb", on: "1 Feb" }).title, "Your lease starts on 1 Feb");
ok("money still owed on an ended lease is said", H.rentWords({ state: "ended", owes: "₱2,000" }).late === true && !H.rentWords({ state: "ended" }).late);

// Payments and repairs.
same("payments in words", [{ status: "submitted" }, { status: "rejected", reason: "The photo is blurred" }, { status: "rejected" }, { status: "paid" }].map(H.paymentWords), ["The office is checking it", "Not accepted: The photo is blurred", "Not accepted", ""]);
same("repairs in words", ["open", "in progress", "completed", "closed", undefined].map(H.repairWords), ["The office has it", "Being fixed", "Fixed", "Closed", "The office has it"]);
same("which repairs are still open", ["open", "in progress", "completed", "closed"].map(H.repairOpen), [true, true, false, false]);

// An owner's month.
same("a quiet month", H.ownerWords({ month: "₱20,000" }), "₱20,000 came in this month.");
same("a busy one", H.ownerWords({ month: "", late: 1, empty: 2, repairs: 1 }), "No rent came in yet this month. 1 tenant is late. 2 units are empty. 1 repair is open.");

// A buyer's list holds only what is theirs.
const units = [{ id: "a", status: "reserved", reserved_by: "me" }, { id: "b", status: "sold", client_email: "Me@Example.com" }, { id: "c", status: "available", client_email: "me@example.com" }, { id: "d", status: "reserved", reserved_by: "other" }, { id: "e", status: "blocked", reserved_by: "me" }];
same("only reserved and sold units of this person", H.mineOnly(units, "me", "me@example.com").map(u => u.id), ["a", "b"]);
same("nobody's units without an account", H.mineOnly(units.concat({ id: "f", status: "reserved", client_email: "" }), "", "").map(u => u.id), []);
ok("an unknown answer still reads as waiting", H.askWords("what") === H.askWords("new") && /answered/.test(H.askWords("contacted")));

// Drawing.
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const D = H.painter({ esc, icon: () => "" }), evil = '<img src=x onerror="1">', office = { phone: "0917 000 0000", tel: "+639170000000", email: "office@example.com" };
const primary = html => (html.match(/btn-primary/g) || []).length;
const drawn = D.mine({ units: [{ title: evil, side: evil, sub: evil, flag: evil, open: evil }], saved: [], asks: [{ title: evil }], contact: { phone: evil, tel: evil, email: evil } }) +
  D.tenant({ leases: [{ id: evil, place: evil, words: { title: evil, text: evil }, bills: [{ name: evil, due: evil, amount: evil }, { name: evil, due: evil, amount: evil }], sent: evil, facts: "", send: true }], payments: [], repairs: [], past: [], contact: office }) +
  D.owner({ words: evil, figures: "", tenants: [{ title: evil }], homes: [], payments: [], repairs: [], spent: [], papers: [], paidTo: evil, contact: office, folds: {} });
ok("words people typed are never run as code", drawn.indexOf("<img") < 0);
const empty = D.mine({ units: [], saved: [], asks: [], contact: office });
ok("an empty list says what to do first, with one main button", /press Save to my list/.test(empty) && primary(empty) === 1);
ok("while the list is fetched it does not say it is empty", /One moment/.test(D.mine({ units: [], saved: [], asks: [], contact: office, looking: true })) && !/Nothing here yet/.test(D.mine({ units: [], saved: [], asks: [], contact: office, looking: true })));
ok("a seller is asked about selling, a buyer is not", /sell or rent out/.test(D.mine({ units: [], saved: [], asks: [], contact: office, seller: true })) && !/sell or rent out/.test(empty));
const lease = (id, main) => ({ id, place: "Unit " + id, words: { title: "Paid", text: "" }, bills: [{ name: "Rent", due: "5 Jan", amount: "₱1" }], facts: "", send: true, main });
const two = D.tenant({ leases: [lease("1", true), lease("2", false)], payments: [], repairs: [], past: [], contact: office });
ok("two leases still have one main button, and one bill is not repeated as a list", primary(two) === 1 && !/data-home="bills"/.test(two));
ok("a tenant without a lease is told who adds it", /The office adds it/.test(D.tenant({ leases: [], payments: [], repairs: [], past: [], contact: office })));
const many = D.rows("Paid", Array.from({ length: 9 }, (_, i) => ({ title: "P" + i })), 6, "payments");
ok("older rows are folded and counted", /Show 3 older/.test(many) && !/Show 1 older/.test(D.rows("Paid", Array.from({ length: 7 }, (_, i) => ({ title: "P" + i })), 6, "payments")));
ok("no contact details still tells them whom to ask", /Ask our office\./.test(D.help({}, "Questions?")) && /Call <a href="tel:\+639170000000"/.test(D.help(office, "Questions?")));

// The short menus.
const pages = role => O.menuFor(() => true, role).map(a => a.pages.map(p => p.id).join("+"));
same("a buyer's menu", pages("buyer"), ["mine", "listings", "presell", "loan", "account"]);
same("a seller has the same one", pages("seller"), pages("buyer"));
same("an owner's menu", pages("owner"), ["rentals", "account"]);
same("a tenant's menu", pages("tenant"), ["rentals", "account"]);
ok("every name in it has a Filipino one", ["buyer", "seller", "owner", "tenant"].every(r => O.OWN[r].every(a => a.fil && a.pages.every(p => p.fil))));
ok("the names on the phone's bar are short", ["buyer", "seller", "owner", "tenant"].every(r => O.OWN[r].every(a => (a.short || a.label).length <= 12)), O.OWN.buyer.map(a => a.short || a.label));

// The check of 31 Dec 2026: what each person is told must be true and the same on every page.
const sentBox = D.tenant({ leases: [Object.assign(lease("s", true), { sent: "₱5,000" })], payments: [], repairs: [], past: [], contact: office });
ok("a sent payment is not said to be taken off already", /comes off what you owe when they confirm it/.test(sentBox) && !/already left out/.test(sentBox));
ok("Today takes late rent from the Rent list, charges included", /input\.rent = pmsRentRows\(\)\.filter\(r => r\.late\)/.test(app));
ok("a lease that ends soon counts the days to its real end", /officeDaysTo\(l\.end\)/.test(app) && !/l\.end_date/.test(app));
ok("the owner's late figure and the tenants table use one sum", (app.match(/pmsLateOwed\(/g) || []).length >= 5);
ok("leaving a broker's rentals goes back to the company's", /pmsViewBook && !pmsLeavingBook && currentUser && state && state\.view !== "pms"/.test(app));
ok("a reminder for several late bills names the whole amount", /pmsReminderLinks\(first, pmsReminderAllText\(l, row\.owed\)\)/.test(app));
ok("a new rental property starts as for rent", /"pms-prop-status", PROPERTY_STATUSES\.map\(s => \[s\.value, s\.label\]\), d\.status \|\| "for rent"\)/.test(app));
ok("a draft listing cannot be saved for later", /row\.live \|\| lsFav\(l\.id\) \? '<button type="button" class="btn btn-ghost" data-ls-fav=/.test(app));
ok("on a phone a row's buttons go under its words", /@media \(max-width: 560px\) \{\s*\.office-home \.office-row \{ flex-wrap: wrap; \}/.test(read("css/office.css")));
const alerts = read("supabase/migrations/0028_rental_alerts.sql");
ok("the tenant and the owner are told what the office did", /create trigger pms_payments_notices after insert or update/.test(alerts) && /create trigger pms_maintenance_notices after update/.test(alerts) && /Your payment was not accepted/.test(alerts) && /Rent came in/.test(alerts));

// The every-role upgrade of 31 Dec 2026.
const payBox = D.tenant({ leases: [Object.assign(lease("p", true), { pay: "GCash 0917 <b>x</b>" })], payments: [], repairs: [], past: [], contact: office });
ok("a tenant reads how to pay, written safely", /data-home="pay"><b>How to pay<\/b> GCash 0917 &lt;b&gt;x&lt;\/b&gt;/.test(payBox));
ok("no note on the lease, no empty How to pay", !/data-home="pay"/.test(sentBox));
const guided = D.tenant({ guide: "<i id=g></i>", leases: [lease("g", true)], payments: [], repairs: [], past: [], contact: office });
ok("the tenant's steps card comes after what they owe", guided.indexOf('data-home="rent"') > 0 && guided.indexOf('data-home="rent"') < guided.indexOf("<i id=g>"));
ok("a buyer's steps card comes right under the title", /<\/div><i id=g><\/i>/.test(D.mine({ guide: "<i id=g></i>", units: [], saved: [], asks: [], contact: office })));
ok("each of the seven roles has three steps of its own", ["super-admin", "broker", "agent", "buyer", "seller", "owner", "tenant"].every(r => new RegExp('(?:"' + r + '"|\\b' + r + '): \\["[^"]+", \\[\\[').test(app)) && /function howtoCard\(folded\)/.test(app));
ok("hiding the card is kept on the device, not in the account's records", /localStorage\.setItem\(howtoKey\(\), "1"\)/.test(app) && !/state\.howto/.test(app));
ok("a reminder says how the tenant pays", (app.match(/pmsPayHowSays\(/g) || []).length >= 3);
ok("a rental is added step by step with the same forms", /function pmsGuideStart\(\)/.test(app) && /function savePmsFormNow\(kind\)/.test(app) && /data-pms-guide/.test(app));
ok("the step strip has its green outside the page too", /\.office-guide-steps \{ --green: #0e7a45;/.test(read("css/office.css")));
ok("printed statements use plain words", /<h1>Rent statement<\/h1>/.test(app) && !/Tenant Payable|Work Order|Occupancy %|>Arrears</.test(app));

// Shipped, and the old pages are gone.
ok("index.html and the offline copy both have the file", /js\/office_home\.js" defer/.test(read("index.html")) && /"\.\/js\/office_home\.js"/.test(read("sw.js")));
ok("the old portals and the old menu are gone", !/My Buyer Portal|Tenant Portal|Owner Portal/.test(app) && !/id="nav"/.test(read("index.html")) && !/esrealty_office_menu/.test(app));
ok("a buyer is not sent other buyers' names", /psCanManage\(\) \? "\*" : "id,project_id,unit_no,tower,floor,unit_type,price,total_contract_price,status,reserved_by,reserved_at"/.test(app));
console.log(bad ? bad + " of " + n + " FAILED" : "ALL " + n + " PASSED");
process.exit(bad ? 1 : 0);
