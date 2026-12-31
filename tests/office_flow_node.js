"use strict";
/* Who has a customer, in words (js/office_flow.js), without a browser: whose turn it is, what stands on Today, the time in
   Philippine hours, and the plain checks. Run: node tests/office_flow_node.js */
const F = require("../js/office_flow.js");
let bad = 0, n = 0;
const chk = (name, ok, more) => { n++; if (!ok) bad++; console.log((ok ? "ok   " : "FAIL ") + name + (ok || more === undefined ? "" : " :: " + JSON.stringify(more))); };
const now = new Date("2026-12-31T06:00:00Z"); // 2 PM in Manila
const h = x => new Date(now.getTime() + x * 3600000).toISOString();
const office = { id: "o", role: "super-admin" }, broker = { id: "b", role: "broker" }, agent = { id: "a", role: "agent" };
const lead = more => Object.assign({ id: "l1", name: "Rhea Dizon", status: "new", fromSite: true, brokerId: "", assignedTo: "", assignedToId: "", activity: [] }, more);
const sent = lead({ flow: "sent", brokerId: "b", assignedToId: "b", assignedTo: "Marco Villanueva", sentAt: h(-1), dueAt: h(1), flowWhy: "They handle the listing" });
const lateSent = Object.assign({}, sent, { dueAt: h(-1) });
const given = lead({ flow: "given", brokerId: "b", assignedToId: "a", assignedTo: "Ana Lopez", dueAt: h(1) });
const at = (l, me) => F.where(l, me, now) || {};

/* ---- the clock ---- */
chk("a time today is only the hour", F.clock(h(1), now) === "3:00 PM", F.clock(h(1), now));
chk("tomorrow morning says so", F.clock("2027-01-01T01:00:00Z", now) === "9:00 AM tomorrow", F.clock("2027-01-01T01:00:00Z", now));
chk("half past midnight in Manila is already the next day", F.clock("2026-12-31T16:30:00Z", now) === "12:30 AM tomorrow", F.clock("2026-12-31T16:30:00Z", now));
chk("a day further away has its date", F.clock("2027-01-04T01:00:00Z", now) === "9:00 AM on Jan 4", F.clock("2027-01-04T01:00:00Z", now));
chk("nothing for no time", F.clock("", now) === "" && F.clock("what", now) === "");

/* ---- whose turn it is ---- */
chk("the office places a customer nobody handles", at(lead({ flow: "office", flowWhy: "This listing has no broker yet." }), office).kind === "place" && /This listing has no broker yet/.test(at(lead({ flow: "office", flowWhy: "This listing has no broker yet." }), office).text));
chk("an older customer without anybody is placed too, and marked as old", at(lead(), office).kind === "place" && at(lead(), office).old === true);
chk("the office waits while the broker still has time", at(sent, office).kind === "" && !at(sent, office).need && /Marco Villanueva has until 3:00 PM/.test(at(sent, office).flag), at(sent, office));
chk("the office steps in when the broker is late", at(lateSent, office).kind === "slow" && at(lateSent, office).need && at(lateSent, office).late);
chk("the late mark of the database counts even when the hours were changed", at(Object.assign({}, sent, { lateAt: h(-1) }), office).kind === "slow");
chk("the broker accepts, and reads why it is theirs", at(sent, broker).kind === "accept" && /before 3:00 PM/.test(at(sent, broker).title) && /You handle the listing they ask about\./.test(at(sent, broker).text), at(sent, broker));
const says = [...new Set([...require("fs").readFileSync(require("path").join(__dirname, "../supabase/migrations/0033_lead_flow.sql"), "utf8").matchAll(/ why := '([a-zA-Z ,]+)';/g)].map(m => m[1]))];
chk("every reason the database can give a broker is said to them, not about them", says.length >= 4 && says.filter(x => !/town rule|in turn/.test(x)).concat("lead sharing, town rule", "lead sharing, in turn").every(x => !/^Note:/.test(F.whyYou(x.charAt(0).toUpperCase() + x.slice(1)))), says.map(F.whyYou));
chk("a note somebody typed is shown as a note", F.whyYou("They want to see it soon") === "Note: They want to see it soon." && F.whyYou("") === "");
chk("too late is still welcome", /You can still take them/.test(at(lateSent, broker).text));
chk("after accepting comes the call", at(Object.assign({}, sent, { flow: "accepted" }), broker).kind === "call");
chk("the agent calls, the broker only looks on", at(given, agent).kind === "call" && at(given, broker).kind === "" && !at(given, broker).need && /With Ana Lopez/.test(at(given, broker).flag));
chk("the broker chases an agent who is late, the office does not", at(Object.assign({}, given, { dueAt: h(-1) }), broker).kind === "chase" && !at(Object.assign({}, given, { dueAt: h(-1) }), office).need);
chk("once the first step is made the usual next step takes over", F.where(Object.assign({}, given, { status: "contacted" }), agent, now) === null && !at(Object.assign({}, given, { status: "contacted", dueAt: h(-1) }), office).late);
chk("a customer who is over needs nobody", F.where(Object.assign({}, lateSent, { status: "lost" }), office, now) === null && F.where(Object.assign({}, lateSent, { status: "closed" }), broker, now) === null);
chk("the office's own customer has the usual next step", F.where(lead({ flow: "accepted", assignedToId: "o", assignedTo: "Sam" }), office, now) === null);
const returned = lead({ flow: "office", activity: [{ text: "Sent to Marco Villanueva" }, { text: "Marco Villanueva sent them back to the office: Not my town." }] });
chk("a customer who came back says who and why", at(returned, office).back === true && /Not my town/.test(at(returned, office).text) && at(returned, office).flag === "Sent back to you", at(returned, office));
chk("an earlier return does not stick once they went out again", F.sentBack(lead({ activity: returned.activity.concat([{ text: "Sent to Liza Cruz" }]) })) === "");
chk("an agent who gives them back says why to the broker", /^Ana Lopez gave them back: I cannot take them now\. Then press/.test(at(Object.assign({}, sent, { flow: "accepted", activity: [{ text: "Given to Ana Lopez" }, { text: "Ana Lopez gave them back: I cannot take them now" }] }), broker).text));
chk("the agent reads the broker's note, not the standard reason", /^Note: Call in the morning\. Then/.test(at(Object.assign({}, given, { flowWhy: "Call in the morning" }), agent).text) && !/listing/.test(at(Object.assign({}, given, { flowWhy: "They handle the listing" }), agent).text));
chk("a customer without a name reads well", /Accept this customer before/.test(at(Object.assign({}, sent, { name: "" }), broker).title), at(Object.assign({}, sent, { name: "" }), broker).title);

chk("an older customer the office already works with keeps the usual next step", F.where(lead({ status: "contacted" }), office, now) === null && F.where(lead({ nextFollowUp: "2027-01-02" }), office, now) === null);

/* ---- Today ---- */
const rows = (leads, state, me) => F.tasks({ leads, state, me, now, about: () => "House in Lipa", phone: () => "0917" });
const own = rows([returned, lateSent, sent, lead({ id: "o1" }), lead({ id: "o2" })], { role: "super-admin", brokers: [{ id: "b" }], loose: [{ id: "x", title: "Beach lot", published: true }, { id: "y", title: "Draft", published: false }] }, office);
chk("the owner's Today: who came back, who is slow, one row for the older ones, one for the listings", own.map(t => t.kind).join() === "back,slow,oldies,loose", own.map(t => t.kind));
chk("the slow one is late, the rest is for today", own.filter(t => t.level === "late").length === 1 && own[1].when === "Was due 1:00 PM", own[1]);
chk("a draft without a broker is no work yet", /Choose who handles Beach lot/.test(own[3].title), own[3]);
chk("without a broker the first thing is to let one in", rows([], { role: "super-admin", brokers: [], loose: [] }, office).map(t => t.kind).join() === "nobroker");
const brs = rows([sent, given], { role: "broker", asks: [{ id: "p", name: "Carla Santos" }], drafts: [{ id: "d", title: "Townhouse", by: "Ana" }] }, broker);
chk("the broker's Today: accept, who wants to join, what to publish", brs.map(t => t.kind).join() === "accept,join,draft" && brs[0].phone === "0917", brs);
chk("an agent without a broker is asked to choose one", rows([], { role: "agent", broker: null }, agent)[0].open.join() === "flow,broker");
chk("and then waits", rows([], { role: "agent", broker: null, ask: { name: "Marco", answered: false } }, agent)[0].level === "soon");
chk("an agent with a broker has nothing extra", rows([], { role: "agent", broker: { id: "b" } }, agent).length === 0);
const shell = require("fs").readFileSync(require("path").join(__dirname, "../js/office_shell.js"), "utf8");
const kinds = ["place", "back", "slow", "accept", "callnow", "chase", "oldies", "loose", "nobroker", "join", "draft"];
chk("every kind has its place and its picture on Today", kinds.every(k => (shell.match(new RegExp("[ {]" + k + ": ", "g")) || []).length >= 2), kinds.filter(k => (shell.match(new RegExp("[ {]" + k + ": ", "g")) || []).length < 2));

/* ---- words and numbers ---- */
chk("minutes in words", ["0.4", 1, 42, 60, 90, 900].map(F.speed).join("|") === "Under a minute|1 minute|42 minutes|1 hour|1.5 hours|15 hours", ["0.4", 1, 42, 60, 90, 900].map(F.speed));
chk("late comes first in the list of brokers", F.boardFlag({ late: 2, away_until: "2027-01-03" }, d => d, "2026-12-31").late && /2 customers waiting too long/.test(F.boardFlag({ late: 2 }, d => d, "2026-12-31").text));
chk("a licence that ran out shows", F.boardFlag({ licence_until: "2026-12-30" }, d => d, "2026-12-31").text === "Licence ran out" && F.boardFlag({ licence_until: "2026-12-31" }, d => d, "2026-12-31").text === "");
chk("the standard limits pass", F.limitsProblem(F.DEFAULTS) === null);
chk("an empty, a wild and a turned-around limit are named", F.limitsProblem(Object.assign({}, F.DEFAULTS, { accept_hours: "" })).key === "accept_hours" && F.limitsProblem(Object.assign({}, F.DEFAULTS, { quiet_days: 90 })).key === "quiet_days" && F.limitsProblem(Object.assign({}, F.DEFAULTS, { open: 18 })).key === "close");
const sql = require("fs").readFileSync(require("path").join(__dirname, "../supabase/migrations/0033_lead_flow.sql"), "utf8");
chk("the reasons are the ones the database takes", F.REASONS.every(r => sql.includes("'" + r[0] + "'")), F.REASONS.filter(r => !sql.includes("'" + r[0] + "'")));
chk("the notes the page looks for are the ones the database writes", sql.includes(" sent them back to the office") && sql.includes("Sent to "), "");

console.log((n - bad) + " of " + n + " checks passed"); process.exit(bad ? 1 : 0);
