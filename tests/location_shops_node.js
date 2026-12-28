/* Which shops are really there (js/location_shops.js): what the customer and the office say about them, and what
 * that does to the counts, the usual number and the words of the report. Runs on the calculator's real record for
 * Bauan town (tests/fixtures/location-full-bauan.json) and on made-up ones. No network. */
const FS = require("fs"), PATH = require("path");
const ROOT = PATH.join(__dirname, ".."), L = (p) => FS.readFileSync(PATH.join(ROOT, p), "utf8");
const S = require("../js/location_shops.js"), I = require("../js/location_idea.js");
const checks = [], c = (name, ok, detail) => checks.push({ name, ok: !!ok, detail: detail == null ? "" : String(detail).slice(0, 400) });
const full = () => JSON.parse(L("tests/fixtures/location-full-bauan.json"));
const biz = (name) => full().businesses.find((b) => b.name === name);
const says = (b, state, how) => b.rivals.slice(0, how == null ? 99 : how).map((r) => ({ id: r.id, name: r.name, state }));

/* 1. What may be said */
c("an answer needs the shop's id, a name and open or closed", S.clean([{ id: "1de5a404", name: "A", state: "closed" }, { id: "x", name: "B", state: "closed" }, { id: "1de5a405", name: "C", state: "gone" }, { id: "1de5a406", state: "open" }, null, 7]).length === 1);
c("a missing shop needs a real name, and is listed once", S.clean([{ name: "Aling Nena Bakery", state: "new", kind: "bakery" }, { name: "aling nena  bakery!", state: "new", kind: "bakery" }, { name: "12", state: "new" }]).length === 1);
c("markup in a name is dropped", S.clean([{ name: "<img src=x onerror=alert(1)>Bakery", state: "new" }])[0].name.indexOf("<") === -1);
c("one order can speak about 40 shops at most", S.clean(Array.from({ length: 90 }, (_, i) => ({ id: (0x10000000 + i).toString(16), name: "S" + i, state: "open" }))).length === 40);
let t = S.tell([], { id: "1de5a404", name: "A" }, "closed");
c("a second tap on the same answer takes it back, the other answer replaces it", t.length === 1 && S.tell(t, { id: "1de5a404", name: "A" }, "closed").length === 0 && S.tell(t, { id: "1de5a404", name: "A" }, "open")[0].state === "open");
const both = S.merge([{ id: "1de5a404", name: "A", state: "closed" }, { id: "1de5a405", name: "B", state: "closed" }], [{ id: "1de5a404", name: "A", state: "open", on: "2026-12-20" }]);
c("the office's own check wins over the customer's word", both.length === 2 && both[0].state === "open" && both[0].by === "us" && both[0].on === "2026-12-20" && both[1].by === "you");
c("the server cleans the same way as the page", (() => { const raw = [{ id: "1de5a404", name: " A <b>", state: "closed" }, { name: "Aling Nena", state: "new", kind: "bakery" }, { name: "7", state: "new" }]; return import(require("url").pathToFileURL(PATH.join(ROOT, "supabase/functions/report-order/logic.ts")).href).then((m) => { c("page and server agree on every answer", JSON.stringify(m.cleanShops(raw)) === JSON.stringify(S.clean(raw)), JSON.stringify(m.cleanShops(raw)) + JSON.stringify(S.clean(raw))); done(); }), true; })());

/* 2. The count */
const b0 = S.apply(biz("bakery"), []);
c("nothing said: the counts stay as the map has them, and about 3 in 10 may have closed", b0.here === 4 && b0.usual === 2.7 && b0.may_close === 1 && b0.on_map === undefined && !b0.gone);
const b1 = S.apply(biz("bakery"), S.merge(says(biz("bakery"), "closed", 1), []));
c("a closed shop leaves the count, the list and the map", b1.here === 3 && b1.on_map === 4 && b1.gone.length === 1 && b1.gone[0].by === "you" && !b1.rivals.some((r) => r.id === b1.gone[0].id) && b1.dots.split(" ").indexOf(b1.gone[0].at) === -1 && b1.dots.split(" ").length === 3);
c("the next one becomes the nearest", b1.nearest === b1.rivals[0].name && b1.nearest_km === b1.rivals[0].km);
const b4 = S.apply(biz("bakery"), S.merge(says(biz("bakery"), "closed"), []));
c("all closed: none is left, and no closed shop is named as the nearest", b4.here === 0 && b4.nearest === "" && b4.nearest_km === null && b4.nearest_at === undefined && b4.may_close === undefined);
const bo = S.apply(biz("bakery"), S.merge([], says(biz("bakery"), "open")));
c("all found open: the count stays and the usual number falls by 3 in 10, because the others' shops were not checked", bo.here === 4 && bo.usual === 1.9 && bo.sure === 4 && bo.rivals.every((r) => r.ok === "us") && bo.may_close === undefined);
c("closed or open, the usual number falls the same for the same number of checked shops", b4.usual === bo.usual && b4.usual_low <= b0.usual_low && b4.usual_high <= b0.usual_high);
c("a checked spot is not a gap for being checked: fewer places have more when its shops are all open", bo.peers_with_more_pct <= biz("bakery").peers_with_more_pct && b4.peers_with_more_pct > b1.peers_with_more_pct && b1.peers_with_more_pct > biz("bakery").peers_with_more_pct);
const add = S.merge([{ name: "Aling Nena Bakery", state: "new", kind: "bakery" }], []), ba = S.apply(biz("bakery"), add), bw = S.apply(biz("hardware"), add);
c("a missing shop joins the count of its own kind only", ba.here === 5 && ba.extra[0].name === "Aling Nena Bakery" && bw.here === biz("hardware").here && !bw.extra);
const again = S.apply(S.apply(biz("bakery"), S.merge(says(biz("bakery"), "closed", 2), [])), []);
c("counting twice does not count a shop out twice, and an answer taken back is gone", again.here === 4 && again.usual === 2.7 && !again.gone && again.nearest === biz("bakery").nearest && again.dots === biz("bakery").dots);
const far = { name: "gas station", radius_km: 1, here: 0, usual: 1, usual_low: 0, usual_high: 2, rivals: [], nearest: "Far One", nearest_km: 1.4 };
c("a shop outside the distance never makes the count negative", S.apply(far, [{ id: "aaaaaaaa", name: "Far One", state: "closed", by: "you" }]).here === 0);
const renamed = biz("bakery"); const old = renamed.rivals[0].name; renamed.rivals[0].id = "ffffffff";
c("a shop that got a new id on the map is still known by its name, when only one has it", S.apply(renamed, [{ id: "1de5a404", name: old, state: "closed", by: "us" }]).here === 3);
const twin = { name: "pharmacy", radius_km: 0.5, here: 2, usual: 2, usual_low: 1, usual_high: 3, rivals: [{ id: "aaaaaaa1", name: "TGP", km: 0.1 }, { id: "aaaaaaa2", name: "TGP", km: 0.2 }] };
c("two branches with one name are never mixed up", S.apply(twin, [{ id: "bbbbbbbb", name: "TGP", state: "closed", by: "you" }]).here === 2);
// Every business of the record, with every number of closed shops.
let odd = 0;
full().businesses.forEach((b) => { for (let k = 0; k <= b.rivals.length; k++) { const x = S.apply(JSON.parse(JSON.stringify(b)), S.merge(says(b, "closed", k), [])); if (x.here !== b.here - k || x.here < 0 || x.usual > b.usual || x.usual_low > x.usual_high || x.peers_with_more_pct < 0 || x.peers_with_more_pct > 100 || x.peers_with_fewer_pct < 0 || x.peers_with_fewer_pct > 100 || x.peers_with_more_pct + x.peers_with_fewer_pct > 100) odd++; } });
c("every business of a real spot counts right for every number of closed shops", odd === 0, odd + " odd");

/* 3. The words */
c("the sentence says how the count came about", S.shows(b0, "500 m", ".") === "The map shows 4 within 500 m." && S.shows(b1, "500 m", ".") === "We count 3 within 500 m, with closed ones left out." && S.shows(b4, "500 m") === "All 4 on the map within 500 m have closed" && S.shows(ba, "500 m") === "We count 5 within 500 m, with missing ones added");
c("and none of it when the map has none", S.shows({ here: 0 }, "1 km", ".") === "None is on the map within 1 km.");

/* Two kinds that are counted differently: from a licence list as well, or a kind that maps miss */
const FDA = "the FDA's list of licensed drugstores, December 2026", full175 = { coverage: { places_1km: 400 } }, thin60 = { coverage: { places_1km: 60 } };
const ph = () => ({ name: "pharmacy", radius_km: 1, here: 6, usual: 5, usual_low: 3, usual_high: 8, official: FDA, rivals: [1, 2, 3, 4, 5, 6].map((i) => ({ id: "f000000" + i, name: "Botika " + i, km: 0.1 * i })) });
const lpg = (here) => ({ name: "LPG", radius_km: 1, here, usual: 0.2, usual_low: 0, usual_high: 1, missed: true, rivals: [] });
c("a licence is a shop that is open: nothing is taken off for closed ones, and the usual number stays", (() => { const b = S.apply(ph(), []), m = S.apply(Object.assign(ph(), { official: undefined }), []); return b.may_close == null && m.may_close === 2 && S.apply(ph(), [{ id: "f0000001", name: "Botika 1", state: "open", by: "you" }]).usual === 5; })());
c("a licensed shop the customer saw closed still leaves the count", (() => { const b = S.apply(ph(), [{ id: "f0000002", name: "Botika 2", state: "closed", by: "you" }]); return b.here === 5 && b.gone.length === 1; })());
c("the words name the list", S.shows(ph(), "1 km", ".") === "Licence records and the map show 6 within 1 km." && S.lines(S.apply(ph(), [])).join(" ") === "Counted from " + FDA + ", and our map." && S.shows(Object.assign(ph(), { here: 0 }), "1 km", ".") === "None is licensed or on the map within 1 km.");
c("on a thin map none licensed nearby is news, while a kind without a list stays unsure", (() => { const a = Object.assign(ph(), { here: 0, rivals: [] }), o = { name: "bakery", here: 0 }; S.mark(thin60, [a, o]); return !a.unsure && o.unsure === true && S.countsFor(thin60, a) === 1 && S.countsFor(thin60, o) < 0.2; })());
c("a kind that maps miss is never a gap, in a city either", (() => { const a = lpg(0), o = { name: "bakery", here: 0 }; S.mark(full175, [a, o]); return a.unsure === true && !o.unsure && S.unsure(a) && S.countsFor(full175, a) === 0 && S.countsFor(full175, o) === 1 && S.shows(a, "1 km", ".") === "None is on our map within 1 km, but maps miss most shops of this kind."; })());
c("and with one on the map the reader is still told to count on foot", (() => { const a = lpg(1); S.mark(full175, [a]); return !a.unsure && S.countsFor(full175, a) === 0 && S.lines(a).join(" ") === S.MISS && !S.lines({ name: "bakery", here: 1 }).length; })());
c("the closed ones are named, with who said so", /because you said it has closed: Ka Idro's Bakery\./.test(S.lines(b1)[0]) && /About 1 of the other 3 may have closed too/.test(S.lines(b1).join(" ")) && /because our office said/.test(S.lines(S.apply(biz("bakery"), S.merge([], says(biz("bakery"), "closed", 1)))).join(" ")));
c("in a list the advice stands once, and each business keeps its own number", S.lines(b1, true).length === S.lines(b1).length && S.lines(b1).join(" ").indexOf(S.SLOW) > 0 && S.lines(b1, true).join(" ").indexOf("slow") === -1 && /3 may have closed too\.$/.test(S.lines(b1, true).join(" ")));
c("sari-sari stores keep their own estimate and get no closed line", S.lines({ here: 0, may_close: 3, likely: 20 }).length === 0);
c("a rival found open says so", S.tag(bo.rivals[0]) === "open, checked" && S.tag({ ok: "us", on: "2026-12-20" }) === "open, checked 2026-12-20" && S.tag({ ok: "you" }) === "open, you said" && S.tag({}) === "");

/* 4. The shops near a pin, from the files of the free snapshot */
const ix = JSON.parse(L("data/location-snapshot/shops/index.json")), LAT = 13.7925, LON = 121.0085, got = S.files(LAT, LON, ix), rows = [].concat(...got.map((f) => JSON.parse(L("data/location-snapshot/shops/" + f + ".json"))));
c("the pin's own file is read, and its neighbours only near an edge", got.length >= 1 && got.length <= 4 && got.indexOf("13.75_121.00") !== -1 && S.files(13.775, 121.025, ix).length === 1 && S.files(14.6, 121.05, ix).length === 0);
const bk = S.near(rows, ix, LAT, LON, ["bakery"]), real = biz("bakery");
c("the form lists the same shops the report will count", bk.length === real.here && bk.map((x) => x.id).join() === real.rivals.map((r) => r.id).join(), JSON.stringify(bk));
c("without an idea it lists any shop within 400 m, nearest first", (() => { const a = S.near(rows, ix, LAT, LON, []); return a.length > 10 && a.every((x, i) => x.m <= 400 && (!i || x.m >= a[i - 1].m) && I.NOUN[x.kind]); })());
c("every kind in the files is a business of the calculator", ix.kinds.every((k) => I.NOUN[k[0]]), ix.kinds.filter((k) => !I.NOUN[k[0]]).map((k) => k[0]).join());
c("the report names the check of the map and its date", /31 cities/.test(S.SRC.name) && S.SRC.date === "2026-11" && S.GONE === 0.3);

function done() {
  const ok = checks.every((x) => x.ok) && checks.length >= 34;
  console.log("\n[location_shops_node] " + checks.length + " checks");
  checks.forEach((x) => console.log("  [" + (x.ok ? "PASS" : "FAIL") + "] " + x.name + (x.ok ? "" : "  " + x.detail)));
  console.log(ok ? "ALL PASS" : "FAILURES PRESENT");
  process.exit(ok ? 0 : 1);
}
