/* Where a visitor came from (js/came.js), the pages that can be shared (js/share_pages.js), the words of a chat
 * (js/contact_bar.js) and the homes kept on a phone (js/saved_homes.js).
 *   node tests/ask_share_node.js
 */
let bad = 0, n = 0;
const c = (name, ok, more) => { n++; if (!ok) bad++; console.log((ok ? "[PASS] " : "[FAIL] ") + name + (ok || !more ? "" : " — " + more)); };
const store = () => { const m = {}; return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; } }; };

const CAME = require("../js/came.js");
const IAB = "Mozilla/5.0 (Linux; Android 14) [FB_IAB/FB4A;FBAV/470.0]", CHROME = "Mozilla/5.0 Chrome/126";
const from = (s, b, a) => { const r = CAME.read(s, b || "", a || CHROME, "sea.example"); return r ? r.from + (r.link ? " " + r.link : "") : "nothing"; };
c("inside the Facebook app there is no page before, the app itself says it", from("", "", IAB) === "facebook");
c("Facebook in a normal browser", from("", "https://l.facebook.com/l.php?u=x") === "facebook" && from("?fbclid=abc") === "facebook");
c("a link keeps its code, whatever the capitals", from("?s=ABC234", "", IAB) === "facebook abc234");
c("a code alone is a shared link; an odd code is nothing", from("?s=abc234") === "link abc234" && from("?s=abc") === "nothing" && from("?s=<script>") === "nothing");
c("tags of a campaign win over the page before", from("?utm_source=tiktok&utm_campaign=lots", "https://google.com/") === "tiktok");
c("Google, Viber, WhatsApp and another site", from("", "https://www.google.com.ph/") === "google" && from("", "", "x Viber/21") === "viber" && from("", "https://wa.me/") === "whatsapp" && from("", "https://news.example/") === "site");
c("our own pages and typed addresses say nothing", from("", "https://sea.example/homes/taal") === "nothing" && from("") === "nothing");
const DAY = 86400000, s1 = store();
CAME.keep(s1, { from: "facebook", link: "abc234", campaign: "" }, 0);
c("it is kept for 30 days", CAME.keep(s1, null, 29 * DAY).link === "abc234" && CAME.keep(s1, null, 31 * DAY) === null);
CAME.keep(s1, { from: "facebook", link: "abc234", campaign: "" }, 0);
c("a later search on Google does not erase who shared it", CAME.keep(s1, { from: "google", link: "", campaign: "" }, DAY).link === "abc234");
c("another shared link does", CAME.keep(s1, { from: "viber", link: "def567", campaign: "" }, 2 * DAY).link === "def567");
c("a broken record does not break the page", (s1.setItem(CAME.KEY, "{"), CAME.keep(s1, null, 0) === null));

const P = require("../js/share_pages.js");
const params = (o) => new URLSearchParams(o || {});
c("nine services, each with its own address", P.PAGES.filter((x) => x.kind === "service").length === 9 && P.byPath("/services/sell/").key === "sell");
c("an address leads to its page and back", P.PAGES.concat(P.TOWNS.map(P.town), P.TOWNS.map(P.townPrices)).every((x) => P.byPath(x.path).key === x.key && P.pathOf(x.kind, x.key) === x.path));
c("an odd address is no page", !P.byPath("/services/x") && !P.byPath("/homes/manila") && !P.byPath("/town-prices/manila") && P.pathOf("service", "x") === "/");
c("a listing and an agent keep their own addresses", P.pathOf("listing", "a b") === "/listing/a%20b" && P.pathOf("agent", "maria-santos") === "/agents/maria-santos");
c("what is counted follows the page", P.placeOf("listing/L%201", params()) === "listing:L 1" && P.placeOf("property-value", params({ service: "sell" })) === "service:sell" && P.placeOf("property-value", params({ service: "zz" })) === "tool:services"
  && P.placeOf("prices", params()) === "tool:town-prices" && P.placeOf("home", params()) === "home" && P.placeOf("privacy", params()) === "");
c("titles and words fit a Facebook card", P.PAGES.concat(P.TOWNS.map(P.town)).every((x) => x.title.length <= 75 && x.text.length <= 170), P.PAGES.filter((x) => x.title.length > 75 || x.text.length > 170).map((x) => x.key).join());

const A = require("../js/contact_bar.js");
const L = { id: "L1", code: "SE-101", title: "Corner house & lot", barangay: "Sabang", city: "Lipa City", status: "available" };
const site = { messenger: "https://www.facebook.com/profile.php?id=61551234567890", whatsapp: "0917 123 4567" };
c("the chat opens with the code, the property and its link", /^Hi, I am asking about SE-101, Corner house & lot in Sabang, Lipa City\. https:\/\/\S+\/listing\/L1$/.test(A.words(L, "en")), A.words(L, "en"));
c("in Filipino too", /^Magandang araw po\. Magtatanong po ako tungkol sa SE-101/.test(A.words(L, "fil")));
c("a sold one asks for one like it", /no longer available. Do you have one like it\?$/.test(A.words({ ...L, state: "sold" }, "en")));
const m = new URL(A.messenger(site, L, "en", "abc234"));
c("Messenger opens for a Page without a username, with the property and the post", m.pathname === "/61551234567890" && m.searchParams.get("ref") === "SE-101_abc234" && /SE-101/.test(m.searchParams.get("text")), m.href);
c("no Page, no Messenger button", A.messenger({}, L, "en", "") === "" && A.whatsapp({}, L, "en") === "" && /^https:\/\/wa\.me\/639171234567\?text=/.test(A.whatsapp(site, L, "en")));
const d = A.days(Date.UTC(2026, 11, 31, 5)), late = A.days(Date.UTC(2026, 11, 31, 9));
c("days to see it start today, or tomorrow after 4 PM in the Philippines", d[0] === "2026-12-31" && d.length === 8 && late[0] === "2027-01-01", d[0] + " " + late[0]);
const X = require("../js/sf_extras.js");
c("other Facebook addresses", X.messengerLink("https://facebook.com/people/Sea-Estates/61551234567890/") === "https://m.me/61551234567890" && X.messengerLink("https://facebook.com/seaestates.ph") === "https://m.me/seaestates.ph" && X.messengerLink("https://facebook.com/groups/123456789") === "");

const src = ["contact_bar.js", "share_sheet.js"].map((f) => require("fs").readFileSync(require("path").join(__dirname, "../js", f), "utf8")).join("\n");
const said = [...src.matchAll(/T\((?:[a-z]+ \? )?"([^"]+)"(?: : "([^"]+)")?\)/g)].flatMap((x) => [x[1], x[2]]).filter(Boolean);
c("every word of the bar and the panels has its Filipino", said.length > 25 && said.every((w) => X.FIL[w]), said.filter((w) => !X.FIL[w]).join(" | "));

global.localStorage = store();
delete require.cache[require.resolve("../js/saved_homes.js")];
const S = require("../js/saved_homes.js");
c("a home is kept and let go without an account", S.toggle({ id: "L1", title: "A", display_price: 5 }) === true && S.has("L1") && S.list()[0].price === 5 && S.toggle({ id: "L1" }) === false && !S.has("L1"));
for (let i = 0; i < 60; i++) S.toggle({ id: "x" + i });
c("never more than 40", S.list().length === 40);
console.log(bad ? bad + "/" + n + " FAILED" : "ALL GREEN (" + n + " checks)");
process.exit(bad ? 1 : 0);
