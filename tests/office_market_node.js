/* The rules of the Market page (js/office_market.js): what a post waits for, what Today says, what each place brought and
 * the report for an owner.
 *   node tests/office_market_node.js
 */
const fs = require("fs"), path = require("path");
const M = require("../js/office_market.js"), W = require("../js/market_words.js");
const read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
let bad = 0, n = 0;
const c = (name, ok, more) => { n++; if (!ok) bad++; console.log((ok ? "[PASS] " : "[FAIL] ") + name + (ok || !more ? "" : " — " + more)); };
const DAY = 864e5, now = Date.parse("2026-12-31T04:00:00Z"), ago = (d) => new Date(now - d * DAY).toISOString();
const office = { me: "o", office: true }, broker = { me: "b", broker: true }, agent = { me: "a" };
const post = (o) => Object.assign({ id: "p", createdBy: "a", listingId: "L1", listingTitle: "Corner home", status: "draft", approval: "", page_state: "" }, o);

// 1. Whose turn is it.
const asked = post({ approval: "asked" });
c("the broker and the office are asked to read changed words", M.flag(asked, broker).text === "Waiting for your yes" && M.flag(asked, office).text === "Waiting for your yes" && M.next(asked, broker, "Ana").act === "yes");
c("the agent who changed them is told to wait, and gets no button", M.flag(asked, agent).text === "Waiting for a yes" && M.next(asked, agent).act === "");
c("a broker does not answer their own words", M.next(post({ approval: "asked", createdBy: "b" }), broker).act === "");
c("a no carries the reason and asks for other words", /too cheap/.test(M.next(post({ approval: "no", approval_note: "too cheap" }), agent).text) && M.flag(post({ approval: "no" }), agent).late === true);
c("only the office puts a post on the company Page", M.next(post({ page_state: "asked" }), office, "Ana").act === "page" && M.next(post({ page_state: "asked" }), broker).act === "" && M.next(post({ page_state: "failed", page_error: "Token ended" }), office).text === "Token ended");
c("an ordinary post waits for nobody", M.flag(post({}), office) === null && M.next(post({}), office) === null && !M.waits(post({})) && M.waits(asked));

// 2. Today.
const home = (o) => Object.assign({ id: "L1", title: "Corner home", isPublished: true, status: "available", dealType: "sale", price: 1, createdAt: ago(40), updatedAt: ago(40) }, o);
const today = (o) => M.tasks(Object.assign({ listings: [], posts: [], drops: {}, chats: [], who: agent, now, ago: () => "2 hours ago" }, o));
c("a chat that waits comes first, with the property and how long", (() => { const t = today({ chats: [{ name: "Maria", about: "SE-101", since: ago(0), late: true, lead: "ld" }], listings: [home()] })[0]; return t.kind === "chat" && t.level === "late" && /Maria/.test(t.title) && /SE-101/.test(t.detail) && t.open.join() === "lead,ld"; })());
c("never more than two ideas for posts", today({ listings: [1, 2, 3, 4].map((x) => home({ id: "L" + x })) }).length === 2);
c("a listing nobody has posted is not posted “again”", today({ listings: [home()] })[0].title === "Post Corner home", JSON.stringify(today({ listings: [home()] })[0]));
c("a lower price is the first idea after a new listing", today({ listings: [home()], drops: { L1: { from: 2, to: 1, on: ago(1).slice(0, 10) } } })[0].open[1] === "listing|L1|price");
c("a home that is not on the website gives no idea", today({ listings: [home({ isPublished: false })] }).length === 0);
c("pre-selling that may not be advertised gives no idea, and is not the post of the week", today({ listings: [home({ status: "pre-selling" })] }).length === 0 && W.week([home({ status: "pre-selling" })], [], now)[0].key === "");
c("an agent is not told to put posts on the Page", today({ posts: [post({ page_state: "asked", status: "posted", postedAt: ago(1) })] }).length === 0 && today({ who: office, posts: [post({ page_state: "asked" })] })[0].title === "Put a post on our Facebook Page");
c("every task opens something", today({ who: office, posts: [asked, post({ id: "q", page_state: "failed" })], listings: [home()] }).every((t) => t.open.length === 2 && t.open[1]));

// 3. What it brought.
const links = [{ post: "p", channel: "page", visits: 10, contacts: 2, leads: 1 }, { post: "p", channel: "page", visits: 5, contacts: 0, leads: 0, viewings: 1 }, { post: "", channel: "viber", visits: 3, leads: 0 }, { post: "", channel: "tiktok", visits: 0, leads: 0 }, { post: "", channel: "gone-place", visits: 1 }];
c("a post adds up all its links", M.broughtBy(links, "p").visits === 15 && M.broughtBy(links, "p").viewings === 1);
c("places: the one with leads first, empty ones left out, an unknown one kept", M.places(links).map((p) => p.id).join() === "page,viber,other", JSON.stringify(M.places(links)));
c("the answer time turns red only over the goal", M.weekFigures({ answerMinutes: 20 }, 30)[3][3] === false && M.weekFigures({ answerMinutes: 95 }, 30)[3][3] === true && M.weekFigures({ answerMinutes: 95 }, 30)[3][1] === "1.6 hours" && M.weekFigures({}, 30)[3][1] === "None yet");
c("nobody opened it: no share out of nothing", M.weekFigures({ fbOpens: 0, fbContacts: 0 })[1][2] === "");

// 4. The owner's report.
const esc = (s) => String(s).replace(/[&<>"]/g, (x) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[x]);
const o = { esc, day: (d) => String(d).slice(0, 10), money: (v) => "₱" + v, price: "₱5", today: "2026-12-31", start: "2026-10-03", came: M.CAME, old: (x) => x, legal: "Listed by SEA ESTATES" };
const rep = M.reportHtml({ code: "SE-101", days: [["2026-12-01", 4], ["2026-12-02", 3]], taps: { call: 2, messenger: 1, form: 1, viewing: 1 }, came: { page: 5, viber: 1 }, questions: 1, viewings: 0, posts: [{ at: "2026-12-01", channel: "page", by: "Ana" }], prices: [{ on: "2026-12-10", from: 9, to: 5 }] }, { title: "<b>Home</b>", city: "Lipa City" }, o);
c("the report counts openings and taps", /<b>7<\/b><span>times the page was opened/.test(rep) && /<b>5<\/b><span>taps to call, write or book/.test(rep));
c("one person is a person", /person asked about it/.test(rep) && !/people asked about it/.test(rep));
c("a title cannot put code in the page", !/<b>Home<\/b>/.test(rep) && /&lt;b&gt;Home/.test(rep));
c("it shows where it was posted, where visitors came from and the price change", /Our Facebook Page/.test(rep) && /Price changes/.test(rep) && /₱9 to ₱5/.test(rep));
c("an empty report says so instead of drawing an empty chart", (() => { const r = M.reportHtml({}, { title: "Home" }, o); return /Nobody has opened it yet/.test(r) && !/<svg/.test(r) && !/undefined|NaN/.test(r); })());

// 5. The same names on the page, in the words and on the server.
const names = Object.fromEntries([...read("supabase/functions/listing-api/market.ts").match(/CAME: Record<string, string> = \{([\s\S]*?)\};/)[1].matchAll(/"?([a-z-]+)"?: "([^"]+)"/g)].map((m) => [m[1], m[2]]));
c("where people came from has the same names on the page and on the server", Object.keys(names).length > 8 && Object.keys(names).join() === Object.keys(M.CAME).join() && Object.keys(names).every((k) => k === "other" || M.CAME[k].toLowerCase() === names[k].toLowerCase()), JSON.stringify([names, M.CAME]));
c("the server knows every place a post can go to", W.CHANNELS.every((x) => names[x.id]), W.CHANNELS.filter((x) => !names[x.id]).map((x) => x.id).join());
c("the page is loaded before the app and kept for offline use", (() => { const h = read("index.html"), at = (f) => h.indexOf("js/" + f + ".js"); return at("market_words") > 0 && at("market_words") < at("office_market") && at("market_kit") < at("office_market") && at("office_market") < at("app.min") && ["js/market_words.js", "js/market_kit.js", "js/office_market.js", "css/office_market.css"].every((f) => read("sw.js").includes(f)); })());

console.log(bad ? bad + " FAILED of " + n : "ALL GREEN (" + n + " checks)");
process.exit(bad ? 1 : 0);
