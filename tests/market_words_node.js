/* The words of the Market page, the ready answers, reading a pasted chat, and what to post when (js/market_words.js).
 *   node tests/market_words_node.js
 */
const W = require("../js/market_words.js");
let bad = 0, n = 0;
const c = (name, ok, more) => { n++; if (!ok) bad++; console.log((ok ? "[PASS] " : "[FAIL] ") + name + (ok || !more ? "" : " — " + more)); };
const home = { kind: "listing", key: "L1", title: "House in Marawoy", town: "Lipa City", barangay: "Marawoy", type: "house-and-lot", offer: "sale", status: "available", beds: 3, baths: 2, lot: 150, floor: 120, price: "₱3,500,000", was: "₱3,900,000", code: "SE-101", titleType: "tct", pays: ["Cash", "Bank loan"] };
const lot = { kind: "listing", key: "L2", title: "Lot in Cuta", town: "Batangas City", type: "lot-only", offer: "sale", status: "available", lot: 300, code: "SE-102" };
const all = (item, o) => ["en", "fil", "tag"].map((lang) => W.words(item, Object.assign({ lang, moment: "again", channel: "facebook-group", link: "https://x.test/s/abc234" }, o)));

// Every language says the same facts, and nothing that is not on record.
c("the price, the sizes and the code are in all three languages", all(home).every((w) => ["₱3,500,000", "150 sqm", "120 sqm", "SE-101", "https://x.test/s/abc234", "Lipa City"].every((x) => w.body.includes(x))), JSON.stringify(all(home)));
c("a listing without a price never shows a made-up one", all(lot).every((w) => !/₱|\d{4,}/.test(w.body.replace(/https\S+/g, ""))), JSON.stringify(all(lot)[0]));
c("a lot has no bedrooms or floor in it", all(Object.assign({}, lot, { beds: 3, floor: 40 })).every((w) => !/bedroom|kuwarto|floor|sahig/i.test(w.body)));
c("a lower price shows the old one too", all(home, { moment: "price" }).every((w) => w.body.includes("₱3,900,000") && w.body.includes("₱3,500,000")));
c("sold: no price, no code, similar homes instead", all(home, { moment: "sold" }).every((w) => !/₱|SE-101/.test(w.body) && w.body.includes("https://")));
c("a rental says it is a month", all(Object.assign({}, home, { offer: "rent", price: "₱18,000" })).every((w) => /₱18,000 (a month|kada buwan)/.test(w.body)));
c("the monthly payment says it is an example", all(home, { monthly: { m: "₱23,000", l: "Pag-IBIG", d: 10, y: 30 } }).every((w, i) => w.body.includes("₱23,000") && [/example/i, /halimbawa/i, /example/i][i].test(w.body)));
c("a drawing is called a drawing", all(home, { drawing: true }).every((w, i) => [/artist’s drawing/, /Guhit/, /Drawing/][i].test(w.body)));
c("no slot is left open", ["again", "new", "price", "open", "reserved", "sold"].every((moment) => all(home, { moment, when: "on Saturday" }).every((w) => !/[{}]|undefined|null/.test(w.body))));

// Where the link goes.
const at = (channel) => W.words(home, { lang: "en", moment: "again", channel, link: "https://x.test/s/abc234" });
c("our Page: the link is in the first comment", !at("page").body.includes("https") && at("page").comment.includes("https://x.test/s/abc234"));
c("Marketplace: only the code", !at("marketplace").body.includes("https") && !at("marketplace").comment && at("marketplace").body.includes("SE-101"));

// The legal line.
const ready = at("viber").body, legal = "Listed by SEA ESTATES · Maria Cruz · Licensed Real Estate Broker (PRC 12345).";
c("the broker and the licence follow the words, whatever was typed", W.compose("Buy now", legal, home).includes(legal));
c("spaces do not count as changed words, a word does", !W.changed(" " + ready + "\n\n", ready) && W.changed(ready.replace("3,500,000", "3,000,000"), ready));

// Pre-selling.
const pre = { status: "pre-selling", city: "Lipa City", barangay: "Marawoy", developer: "", licenseToSell: "LTS-1", licenseToSellUntil: "2026-12-30", adApprovalNo: "", turnoverDate: "" };
c("pre-selling asks for all that is missing", W.gaps(pre, "2026-12-31").length === 4, W.gaps(pre, "2026-12-31").join());
c("and is free when all five are there", !W.gaps(Object.assign({}, pre, { developer: "ABC", licenseToSellUntil: "2027-06-30", adApprovalNo: "A-1", turnoverDate: "2028-06" }), "2026-12-31").length && !W.gaps({ status: "available" }, "2026-12-31").length);
c("pre-selling names the project, the place and the completion", all(Object.assign({}, home, { status: "pre-selling", turnover: "June 2028" })).every((w) => w.body.startsWith("House in Marawoy") && w.body.includes("June 2028")));

// Services, tools, towns, agents.
const P = require("../js/share_pages.js"), items = P.PAGES.concat(P.TOWNS.map(P.town), P.townPrices("taal"));
c("every page that can be shared has words of its own in three languages", items.every((p) => { const own = W.sayOf({ kind: p.kind, key: p.key, town: p.kind === "town" ? P.townName(p.key) : "Taal" }, "tag"); return own.length === 3 && (p.kind === "home" || own[0] !== W.SAY["home:"][2][0]); }), items.filter((p) => W.sayOf(p, "tag")[0] === W.SAY["home:"][2][0]).map((p) => p.key).join());
c("nothing promises what we cannot keep", !/guarantee|sure win|best price|last unit|limited|garantisado|siguradong|100%/i.test(JSON.stringify(W.SAY)));
c("no dashes that read like a machine", !/[—–]/.test(JSON.stringify(W.SAY)));

// Ready answers.
for (const lang of ["en", "fil", "tag"]) {
  const a = W.answers(home, lang, "https://x.test/s/abc234"), get = (id) => a.find((x) => x.id === id).text;
  c("answers, " + lang + ": five, with the price, the place, the title and the ways to pay", a.length === 5 && get("price").includes("₱3,500,000") && get("place").includes("Marawoy, Lipa City") && get("papers").includes("TCT") && get("payment").includes("Bank loan"));
  c("answers, " + lang + ": warns not to send money first", /money|pera/.test(get("payment")));
  const b = W.answers(lot, lang, ""); c("answers, " + lang + ": says so when the price or the title is not known", !/₱|TCT|undefined/.test(JSON.stringify(b)), JSON.stringify(b));
}
c("nothing claims the papers were looked at unless they were", !/looked at/.test(W.answers(home, "en")[2].text) && /looked at/.test(W.answers(Object.assign({ checked: true }, home), "en")[2].text));
c("a sold home is said to be sold", /sold/.test(W.answers(Object.assign({}, home, { status: "sold" }), "en")[0].text));

// A pasted chat.
const chat = (t) => { const r = W.readChat(t); return [r.name, r.phone, r.code].join("|"); };
[["Maria Dela Cruz\nActive 5m ago\nHi, is this available?\n0917 123 4567", "Maria Dela Cruz|0917 123 4567|"], ["hm po? ako po si jun reyes 09171234567", "Jun Reyes|0917 123 4567|"],
  ["Hello I am interested in SE 101. My name is Ana Santos, +63 917 123 4567", "Ana Santos|0917 123 4567|SE-101"], ["You sent\nGood morning po", "||"], ["Juan P. Reyes: magkano po\n+971 50 123 4567", "Juan P. Reyes|+971 50 123 4567|"],
  ["Is This Still Available\nLipa City 3,500,000", "||"], ["Si Pedro Santos po ito, 0918-555-1234", "Pedro Santos|0918 555 1234|"]].forEach((x) => c("a chat: " + JSON.stringify(x[0]).slice(0, 44), chat(x[0]) === x[1], chat(x[0])));

// What to post, and when.
const now = Date.parse("2026-12-31T04:00:00Z"), ago = (d) => new Date(now - d * 86400000).toISOString(), L = (id, o) => Object.assign({ id, title: "Home " + id, isPublished: true, status: "available", createdAt: ago(60), updatedAt: ago(40) }, o), posted = (id, d, o) => Object.assign({ listingId: id, status: "posted", postedAt: ago(d) }, o);
const S = (l, p, drops) => W.suggest([l], p || [], drops || {}, now).map((x) => x.moment).join();
c("a new listing nobody posted", S(L("a", { createdAt: ago(2) })) === "new" && S(L("a", { createdAt: ago(2) }), [posted("a", 1)]) === "");
c("a lower price, until it is posted", S(L("a"), [posted("a", 5)], { a: { on: ago(2) } }) === "price" && S(L("a"), [posted("a", 1)], { a: { on: ago(2) } }) === "");
c("nothing for 14 days", S(L("a"), [posted("a", 15)]) === "again" && S(L("a"), [posted("a", 13)]) === "" && S(L("a")) === "again");
c("sold this week, once", S(L("a", { status: "sold", updatedAt: ago(1) })) === "sold" && S(L("a", { status: "sold", updatedAt: ago(1) }), [posted("a", 0, { moment: "sold" })]) === "" && S(L("a", { status: "sold" })) === "");
c("a listing that is not on the website is left alone", S(L("a", { isPublished: false })) === "");
const w1 = W.week([L("a"), L("b"), L("c", { status: "sold" })], [posted("a", 1)], now), w2 = W.week([L("a")], [], now + 7 * 86400000);
c("the week: a listing, a service and a tip; the one not posted longest comes first", w1.map((x) => x.id).join() === "listing,service,tip" && w1[0].key === "b" && w1[0].done && !w1[1].done, JSON.stringify(w1));
c("the next week has another service", w1[1].key !== w2[1].key && w1[2].key !== w2[2].key);
c("the week starts on Monday, Philippine time", W.week([L("a")], [posted("a", 0, { postedAt: "2026-12-27T15:59:00Z" })], now)[0].done === false && W.week([L("a")], [posted("a", 0, { postedAt: "2026-12-27T16:01:00Z" })], now)[0].done === true);
c("every service and tip of the week has words", [0, 7, 14, 21, 28, 35, 42, 49, 56].every((d) => W.week([], [], now + d * 86400000).slice(1).every((x) => P.byKey(x.kind, x.key))));
console.log(bad ? bad + "/" + n + " FAILED" : "ALL GREEN (" + n + " checks)");
process.exit(bad ? 1 : 0);
