/* The rules behind the Clients pages (js/office_clients.js): who needs a call today, how the list
 * is grouped, and the next step of a lead at each stage. */
const path = require("path"), fs = require("fs");
const C = require(path.join(__dirname, "..", "js", "office_clients.js"));
let bad = 0, n = 0;
const ok = (name, pass, detail) => { n++; if (!pass) bad++; console.log((pass ? "[PASS] " : "[FAIL] ") + name + (pass ? "" : "  " + JSON.stringify(detail))); };
const row = (id, status, more) => Object.assign({ id, name: id, status, due: null, resting: false, updated: "2026-12-0" + (id.length % 9), who: "Ana", tel: "", request: "" }, more || {});

// Who needs something done today.
ok("a new lead needs a call", C.needsYou(row("a", "new")));
ok("a contacted lead with no date does not", !C.needsYou(row("a", "contacted")));
ok("a follow-up for today does", C.needsYou(row("a", "contacted", { due: 0 })));
ok("a follow-up next week does not", !C.needsYou(row("a", "contacted", { due: 7 })));
ok("a late follow-up on a won lead does not", !C.needsYou(row("a", "closed", { due: -4 })));
ok("a lead put off for some days waits", !C.needsYou(row("a", "new", { resting: true, due: -4 })));
ok("a Value Guide request does, at any open stage", C.needsYou(row("a", "contacted", { request: "report" })) && C.needsYou(row("a", "new", { request: "call", resting: true })));

// The line under the name.
ok("one day late is said in the singular", C.flag(row("a", "contacted", { due: -1 })).text === "Follow-up 1 day late" && C.flag(row("a", "contacted", { due: -1 })).late, C.flag(row("a", "contacted", { due: -1 })));
ok("three days late", C.flag(row("a", "new", { due: -3 })).text === "Follow-up 3 days late");
ok("a new lead was not called yet", C.flag(row("a", "new")).text === "Not called yet");
ok("a lead with no agent says so", C.flag(row("a", "offer", { who: "" })).text === "Nobody has this lead");
ok("nothing to say about a lead that is fine", C.flag(row("a", "offer")).text === "" && C.flag(row("a", "lost", { due: -9 })).text === "");

// Groups.
const rows = [row("n1", "new"), row("c-late", "contacted", { due: -5 }), row("c-late2", "contacted", { due: -9 }), row("c", "contacted"), row("w", "closed"), row("l", "lost"), row("o", "offer")];
const g = C.groups(rows, "open");
ok("open leads stand under their stage, in the order of a sale", g.map(x => x.id).join() === "new,contacted,offer", g.map(x => x.id));
ok("the longest wait is on top", g[1].rows.map(x => x.id).join() === "c-late2,c-late,c", g[1].rows.map(x => x.id));
ok("no lead is lost between the groups", ["open", "closed", "lost"].reduce((a, s) => a + C.groups(rows, s).reduce((b, x) => b + x.rows.length, 0), 0) === rows.length);
ok("To do now holds the late ones first, then the new", C.groups(rows, "todo")[0].rows.map(x => x.id).join() === "c-late2,c-late,n1", C.groups(rows, "todo"));
ok("a search looks through won and lost too", C.groups(rows, "todo", true).map(x => x.id).join() === "new,contacted,offer,closed,lost");
ok("the counts agree with the groups", JSON.stringify(C.counts(rows)) === JSON.stringify({ open: 5, todo: 3, closed: 1, lost: 1 }), C.counts(rows));
ok("an empty list gives no groups", C.groups([], "open").length === 0 && C.groups([], "todo").length === 0);

// The next step.
const step = o => C.nextStep(Object.assign({ phone: "+639170000000", email: "" }, o));
ok("new, with a phone: call", step({ status: "new" }).main.act === "call" && step({ status: "new" }).other.act === "advance");
ok("new, with an email only: write", step({ status: "new", phone: "", email: "a@b.co" }).main.act === "email");
ok("new, with neither: ask for a way to reach them, and no way to skip it", step({ status: "new", phone: "" }).main.act === "edit" && !step({ status: "new", phone: "" }).other);
ok("contacted: book a viewing", step({ status: "contacted" }).main.act === "visit");
ok("contacted about a service: do the service", step({ status: "contacted", service: "Appraisal" }).main.act === "served");
ok("viewing booked: the date is in the title", /Sat, Jan 3/.test(step({ status: "site-visit", viewing: "Sat, Jan 3, 10:00" }).title));
ok("viewing stage without a date: set it", step({ status: "site-visit" }).main.act === "visit");
ok("viewing is over: ask how it went", step({ status: "site-visit", viewingPast: true }).main.act === "call");
ok("won: make it a sale, only for those who may", step({ status: "closed", canSell: true }).main.act === "sale" && step({ status: "closed" }).main === null);
ok("won and already a sale: nothing to press", step({ status: "closed", canSell: true, convertedTo: "TX-1" }).main === null && /TX-1/.test(step({ status: "closed", convertedTo: "TX-1" }).title));
ok("lost: says why and can be opened again", /Financing/.test(step({ status: "lost", lostWhy: "Financing fell through" }).title) && step({ status: "lost" }).other.act === "reopen");
ok("every stage has a next step in words", C.OPEN.concat("closed", "lost").every(s => step({ status: s }).title.length > 2));

// Drawing.
const P = C.painter({ esc: v => String(v == null ? "" : v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])), icon: () => "" });
const evil = '<img src=x onerror=1>"';
const html = P.leadList(C.groups([row("x1", "new", { name: evil, want: evil, money: evil, tel: "+63" })], "open"), "x1", {}) + P.nextBox({ id: evil, status: "lost", lostWhy: evil, row: row("x", "lost") }, true) +
  P.inquiries([{ id: evil, name: evil, when: evil, about: evil, message: evil, phone: evil, tel: evil, email: evil, done: "" }]) + P.scriptList([{ id: evil, title: evil, stage: evil, type: evil, who: evil, status: "draft" }], "") +
  P.script({ id: evil, title: evil, stage: evil, type: evil, who: evil, summary: evil, status: "active", parts: [[evil, evil, evil]] }, true);
ok("what a visitor typed is never drawn as markup", !/<img/.test(html) && !/="[^"]*<img/.test(html));
ok("one filled button in the next step, none when another card has it", (P.nextBox({ id: "1", status: "new", phone: "1", tel: "1", row: row("x", "new") }, true).match(/btn-primary/g) || []).length === 1 && !/btn-primary/.test(P.nextBox({ id: "1", status: "new", phone: "1", tel: "1", row: row("x", "new") }, true, true)));
ok("a person who may not edit gets no buttons", !/<button|<a /.test(P.nextBox({ id: "1", status: "contacted", row: row("x", "contacted") }, false)));
ok("empty facts are left out", (P.facts([["Phone", "1"], ["Email", ""], ["Income", null]]).match(/<dt>/g) || []).length === 1 && P.facts([["Email", ""]]) === "");
const many = Array.from({ length: 55 }, (_, i) => row("r" + i, "new"));
ok("a long group is cut, and says how many are left", /Show 15 more/.test(P.leadList(C.groups(many, "open"), "", {})) && !/more<\/button>/.test(P.leadList(C.groups(many, "open"), "", { new: true })));

// The page loads it.
const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
ok("index.html and the offline copy both have the file", /js\/office_clients\.js" defer/.test(read("index.html")) && /"\.\/js\/office_clients\.js"/.test(read("sw.js")));
console.log(bad ? bad + "/" + n + " FAILED" : "ALL " + n + " PASS");
process.exit(bad ? 1 : 0);
