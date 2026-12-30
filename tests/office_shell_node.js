"use strict";
/* The back office's new frame (js/office_shell.js): the menu each role gets, what Today shows and in
   which order, and what a search finds. No browser. */
const fs = require("fs"), path = require("path");
const O = require("../js/office_shell.js");
const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const app = fs.readFileSync(path.join(root, "js/app.js"), "utf8");
const sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");
let bad = 0, n = 0;
const check = (name, ok, detail = "") => { n++; if (!ok) bad++; console.log("  [" + (ok ? "PASS" : "FAIL") + "] " + name + (ok ? "" : " " + detail)); };
const same = (name, a, b) => check(name, JSON.stringify(a) === JSON.stringify(b), JSON.stringify(a) + " is not " + JSON.stringify(b));

/* ---- every old screen and tab keeps a home ---- */
const parts = O.AREAS.flatMap(a => a.pages.flatMap(p => p.parts));
const oldViews = [...new Set([...html.slice(html.indexOf('id="nav"'), html.indexOf('id="office-nav"')).matchAll(/data-view="([^"]+)"/g)].map(m => m[1]))];
check("the old menu was read (" + oldViews.length + " screens)", oldViews.length >= 20);
/* "portal" is the buyer's own page, never a staff one. */
same("every screen of the old menu is in the new one", oldViews.filter(v => v !== "portal" && !parts.some(p => p.view === v)), []);
const adminTabs = [...app.slice(app.indexOf("function renderAdmin()"), app.indexOf("function renderAdmin()") + 1500).matchAll(/\["([a-z-]+)", "[A-Z]/g)].map(m => m[1]);
check("the Brokerage tabs were read", adminTabs.length >= 10, adminTabs.join());
same("every Brokerage tab is in the new menu", adminTabs.filter(t => !parts.some(p => p.key === "adminTab" && p.tabs.includes(t))), []);
const usersTabs = [...new Set([...app.matchAll(/data-users-tab="([a-z]+)"/g)].map(m => m[1]))];
same("every Users tab is in the new menu", usersTabs.filter(t => !parts.some(p => p.key === "usersTab" && p.tabs.includes(t))), []);
const ids = O.AREAS.flatMap(a => a.pages.map(p => p.id));
same("page names are used once", ids.filter((x, i) => ids.indexOf(x) !== i), []);
check("at most six areas", O.AREAS.length <= 6);
check("every label has a Filipino one", O.AREAS.every(a => a.fil && a.pages.every(p => p.fil && p.parts.every(x => !x.label || x.fil))));

/* ---- the menu by role, with the app's own permission table ---- */
const grab = (from, to) => app.slice(app.indexOf(from), app.indexOf(to, app.indexOf(from)) + to.length);
const CAPS = new Function(grab("const ROLE_CAPABILITIES = {", "\n  };") + " return ROLE_CAPABILITIES;")();
const VIEW = new Function(grab("const VIEW_CAPABILITY = {", "};") + " return VIEW_CAPABILITY;")();
const TAB = new Function("return " + grab("{ overview: \"brokerage.view\"", "}") + ";")();
const mayFor = role => part => { const can = c => CAPS[role].includes("*") || CAPS[role].includes(c); return can(VIEW[part.view] || "dashboard.view") && (part.view !== "admin" || can(TAB[part.tabs[0]] || "brokerage.view")) && (part.view !== "website" || role === "broker" || role === "agent"); };
const pagesOf = role => O.menuFor(mayFor(role)).map(a => a.id + ": " + a.pages.map(p => p.id).join(" "));
same("Super Admin sees everything", O.menuFor(mayFor("super-admin")).flatMap(a => a.pages.map(p => p.id)), ids);
same("agent menu", pagesOf("agent"), ["today: today", "clients: leads calendar inquiries", "properties: listings presell ads", "money: sales", "tools: loan invest", "office: website account"]);
same("broker menu", pagesOf("broker"), ["today: today", "clients: leads calendar inquiries report-orders", "properties: listings presell rentals developers ads", "money: sales commission cobroke", "tools: value-guide appraisal market loan invest", "office: permits results website account"]);
const agentSite = O.pageById(O.menuFor(mayFor("agent")), "website");
check("an agent's only website page is called My page", agentSite.label === "My page");
check("the Super Admin has no page of their own to edit", !O.pageById(O.menuFor(mayFor("super-admin")), "website").parts.some(p => p.view === "website") && /part\.view !== "website" \|\| roleIs\("broker"\) \|\| roleIs\("agent"\)/.test(app));
check("an agent never gets the contact details or accounts", !O.menuFor(mayFor("agent")).some(a => a.pages.some(p => p.parts.some(x => ["users", "admin", "site-contact"].includes(x.view)))));

/* ---- where am I ---- */
const all = O.menuFor(() => true), at = s => { const h = O.locate(all, s); return h ? h.area.id + "/" + h.page.id + "/" + h.index : null; };
same("leads open on the list", at({ view: "leads" }), "clients/leads/0");
same("the calendar is its own page", at({ view: "leads", leadMode: "calendar" }), "clients/calendar/0");
same("Brokerage opens on Results", at({ view: "admin" }), "office/results/0");
same("report orders belong to Clients", at({ view: "admin", adminTab: "report-orders" }), "clients/report-orders/0");
same("the second way into Ads is still Ads", at({ view: "listings", lsTab: "ads" }), "properties/ads/0");
same("approved accounts are People", at({ view: "users", usersTab: "approved" }), "office/people/0");
same("a page with parts says which", at({ view: "deal" }), "tools/invest/1");
same("an unknown screen is nowhere", at({ view: "nothing" }), null);

/* ---- what is waiting, most urgent first ---- */
const list = O.tasks({
  orders: [{ no: "LR-1", place: "Bauan", late: false, left: "3 hours left", due: 180 }, { no: "LR-2", place: "Lipa", late: true, left: "Late by 2 hours", due: -120 }],
  rent: [{ name: "Ana", owed: "P5,000", where: "Unit 1", days: 3 }, { name: "Ben", owed: "P9,000", where: "Unit 2", days: 40 }],
  permits: [{ name: "Bond", holder: "Co", days: -4 }, { name: "Permit", days: 10 }, { name: "Licence", days: 45 }],
  follow: [{ id: "a", name: "Cora", detail: "Buyer", days: -2, phone: "0917" }, { id: "b", name: "Dan", detail: "", days: 0 }],
  fresh: [{ id: "a", name: "Cora", age: 1 }, { id: "c", name: "Eli", age: 0 }, { id: "d", name: "Fe", age: 6, unassigned: true }],
  inquiries: [{ name: "Gil", about: "Lot 4", age: 1 }], accounts: [{ name: "Hana", role: "agent" }],
  payments: [{ name: "Ana", amount: "P5,000", forWhat: "for May" }], payouts: [{ title: "Lot 7" }], repairs: [{ title: "Aircon", fromTenant: false }], leases: [{ name: "Ben", days: 12 }]
});
same("the late ones, then what is due sooner", list.filter(t => t.level === "late").map(t => t.title), ["Finish report LR-2", "Collect rent from Ben", "Collect rent from Ana", "Renew Bond", "Call Cora"]);
same("then today's", list.filter(t => t.level === "today").map(t => t.title), ["Finish report LR-1", "Renew Permit", "Call Dan", "Give Fe to an agent", "Call new lead Eli", "Answer Gil", "Check the payment Ana sent", "Approve Hana"]);
same("then what is coming", list.filter(t => t.level === "soon").map(t => t.title), ["Renew Licence", "Approve the commission for Lot 7", "Repair: Aircon", "Talk to Ben about the lease"]);
check("a new lead already due for a call is listed once", list.filter(t => t.title.includes("Cora")).length === 1);
same("days are said in words", list.filter(t => t.level === "late").map(t => t.when), ["Late by 2 hours", "40 days late", "3 days late", "Expired 4 days ago", "2 days late"]);
same("the sentence on top", O.summary(list), "13 things need you today, 5 are late.");
same("one late thing", O.summary([{ level: "late" }]), "1 thing needs you today, and it is late.");
same("only later things", O.summary([{ level: "soon" }]), "Nothing is due today. 1 thing is coming up.");
same("nothing at all", O.summary(O.tasks({})), "Nothing is waiting for you.");

/* ---- search ---- */
const rows = [
  { type: "page", title: "Leads", open: ["page", "leads"] },
  { type: "lead", title: "Maria Santos", sub: "Buyer", phone: "+63 917 123 4567", open: ["lead", "1"] },
  { type: "lead", title: "Jose Marià", sub: "", phone: "", open: ["lead", "2"] },
  { type: "listing", title: "House in San Pascual", more: "LS-0042 Santos Realty", open: ["listing", "3"] }
];
const hit = q => O.find(q, rows, 5).flatMap(g => g.rows.map(r => r.title));
same("a name, the best match first", hit("maria"), ["Maria Santos", "Jose Marià"]);
same("every word must be there, in any order", hit("santos maria"), ["Maria Santos"]);
same("a phone number however it is typed", hit("0917-123"), ["Maria Santos"]);
same("a reference number", hit("ls-0042"), ["House in San Pascual"]);
same("nothing for a wrong word", hit("zzz"), []);
same("nothing for spaces", hit("   "), []);
const many = O.find("lot", Array.from({ length: 12 }, (_, i) => ({ type: "listing", title: "Lot " + i, open: [] })), 5);
same("long lists are cut and counted", [many[0].rows.length, many[0].total], [5, 12]);

/* ---- drawing is safe ---- */
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const paint = O.painter({ esc, icon: () => "", lang: "en" });
const nasty = '<img src=x onerror=1>"';
const drawn = paint.today(O.tasks({ follow: [{ id: nasty, name: nasty, detail: nasty, days: 0, phone: "+639171234567\" onclick=1" }] }), [], {}) + paint.results(nasty, O.find("img", [{ type: "lead", title: nasty, sub: nasty, open: ["lead", nasty] }], 5));
check("names from the public cannot add markup", !/<img/.test(drawn) && !/" onclick/.test(drawn), drawn.slice(0, 400));
check("seven or more waiting fold behind Show more", /Show 2 more/.test(paint.today(O.tasks({ inquiries: Array.from({ length: 8 }, (_, i) => ({ name: "N" + i, age: i })) }), [], {})));

/* ---- shipped ---- */
["css/office.css", "js/office_shell.js"].forEach(f => check(f + " is loaded and kept for offline use", html.includes(f) && sw.includes("./" + f)));
check("the shell loads before the app", html.indexOf("js/office_shell.js") < html.indexOf("js/app.min.js"));
console.log(bad ? "FAILED " + bad + " of " + n : "ALL GREEN (" + n + " checks)");
process.exit(bad ? 1 : 0);
