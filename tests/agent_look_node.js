/* The agent websites' look (2026-12-31): the real land of Batangas (js/agent_land.js and assets/land/), the page and
 * directory drawn over it in English and Filipino, and the plain rules of the office's Agent websites page.
 *
 *   node tests/agent_look_node.js
 */
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const ROOT = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
const size = (p) => { try { return fs.statSync(path.join(ROOT, p)).size; } catch (e) { return 0; } };

let pass = 0, fail = 0;
const c = (name, ok, detail) => {
  if (ok) { pass++; console.log("[PASS] " + name); }
  else { fail++; console.log("[FAIL] " + name + (detail ? " — " + detail : "")); }
};

// The files are on the site, and nothing comes from elsewhere.
const index = read("index.html"), sw = read("sw.js"), css = read("css/agents.css"), landSrc = read("js/agent_land.js");
const at = (f) => index.indexOf('src="' + f);
c("the land, the page, the directory and the storefront load in that order", at("js/agent_land.js") > 0 && at("js/agent_land.js") < at("js/agent_page.js") && at("js/agent_page.js") < at("js/agent_directory.js") && at("js/agent_directory.js") < at("js/storefront.js"));
c("the service worker keeps the new files", ["js/agent_land.js", "css/agents.css"].every((f) => sw.indexOf(f) > 0));
c("the land is made from the site's own files, with its credit line", !/https?:\/\//.test(landSrc.replace(/^\s*\*.*$/gm, "")) && /Copernicus Sentinel data 2025 to 2026/.test(landSrc));
c("the land uses the copy of three.js the site already carries", /vendor\/three\/three\.min\.js/.test(landSrc) && size("vendor/three/three.min.js") > 0);

// The rules run in Node with a small stand-in for the browser.
const root = { navigator: {} }; root.window = root; root.location = { origin: "https://sea.example", pathname: "/" };
const ctx = vm.createContext(Object.assign(root, { console, Intl, Date, URLSearchParams, setTimeout, clearTimeout, localStorage: { getItem: () => null, setItem: () => {} } }));
["js/batangas_map_data.js", "js/agent_land.js", "js/agent_page.js", "js/agent_directory.js"].forEach((f) => vm.runInContext(read(f), ctx, { filename: f }));
const L = root.SEA_AGENT_LAND, P = root.SEA_AGENT_PAGE;

const slugs = L.towns();
c("all 34 towns have a picture from the air, and so has the province", slugs.length === 34 && slugs.concat("batangas").every((s) => size("assets/land/towns/" + s + ".webp") > 20000), slugs.filter((s) => !size("assets/land/towns/" + s + ".webp")).join());
c("every town the agents can choose is on the land", P.TOWNS.every((t) => L.at(t[0])), P.TOWNS.filter((t) => !L.at(t[0])).map((t) => t[0]).join());
const phone = size("assets/land/wide-m.webp") + size("assets/land/near-m.webp") + size("assets/land/height.js"), desk = size("assets/land/wide.webp") + size("assets/land/near.webp") + size("assets/land/height.js");
c("the land stays light: under 1.3 MB on a phone and 2.8 MB on a computer, before three.js", phone > 0 && phone < 1.3e6 && desk < 2.8e6, phone + " / " + desk);

// Pins stand where they should. The places are public buildings, by their usual coordinates.
const near = (lat, lng, slug) => { const p = L.spot({ latitude: lat, longitude: lng, city: "x" }), t = L.at(slug); return p && Math.hypot(p[0] - t[0], p[1] - t[1]) < 80; };
[["Lipa cathedral", 13.9414, 121.1631, "lipa-city"], ["Taal basilica", 13.8812, 120.9247, "taal"], ["Batangas City", 13.7565, 121.0583, "batangas-city"], ["Nasugbu", 14.0722, 120.6326, "nasugbu"], ["San Juan", 13.8264, 121.3961, "san-juan"]]
  .forEach((x) => c("a pin at " + x[0] + " stands on its own town", near(x[1], x[2], x[3]), JSON.stringify([L.spot({ latitude: x[1], longitude: x[2] }), L.at(x[3])])));
c("north is up and east is right", L.spot({ latitude: 14.09, longitude: 121.15 })[1] < L.spot({ latitude: 13.76, longitude: 121.06 })[1] && L.at("san-juan")[0] > L.at("nasugbu")[0]);
c("without a pin a listing stands on its town, however the town is written", ["Lipa City", "City of Lipa", "lipa"].every((x) => String(L.spot({ city: x })) === String(L.at("lipa-city"))), ["Lipa City", "City of Lipa", "lipa"].map((x) => String(L.spot({ city: x }))).join(" / "));
c("a pin outside Batangas goes to the listing's town, or nowhere", String(L.spot({ latitude: 14.6, longitude: 121, city: "Taal" })) === String(L.at("taal")) && L.spot({ latitude: 14.6, longitude: 121, city: "Quezon City" }) === null);
root.navigator.connection = { saveData: true };
c("a data saver gets the flat picture", L.lite() === true); delete root.navigator.connection;
c("a strange town name cannot reach another file", L.still("../../x") === "assets/land/towns/batangas.webp");

// English and Filipino say the same things.
const keys = (o, at) => Object.keys(o).flatMap((k) => (o[k] && typeof o[k] === "object" && !Array.isArray(o[k]) ? keys(o[k], at + k + ".") : [at + k + (Array.isArray(o[k]) ? "#" + o[k].length : "")])).sort();
const same = (W, name) => { const a = keys(W.en, ""), b = keys(W.fil, ""), odd = a.filter((k) => b.indexOf(k) < 0).concat(b.filter((k) => a.indexOf(k) < 0)); c("every sentence of " + name + " is there in both languages", a.length > 50 && !odd.length, odd.join(", ")); };
same(P.WORDS, "an agent's page"); same(root.SEA_AGENT_DIRECTORY.WORDS, "Find an agent");

// The page itself.
const person = { slug: "ana", name: "Ana Lopez", role: "salesperson", role_label: "PRC-accredited real estate salesperson", towns: ["lipa-city"], needs: ["buy", "sell"], languages: ["english"], contacts: { call: "+639171234567" }, sections: ["listings", "about"], licence: { no: "0012345", valid_until: "2027-08-31", checked_on: "2026-10-12" }, broker: { name: "Alfredo Reyes" }, listings: [] };
const en = P.html(person, { lang: "en" }), fil = P.html(person, { lang: "fil" });
c("the page says which language it is in", /lang="en"/.test(en) && /lang="fil"/.test(fil) && en !== fil);
c("an initial stays on the line of the name before it", ["Alfredo B. Reyes", "Maria D.C. Santos"].every((n) => P.html(Object.assign({}, person, { name: n }), { lang: "en" }).includes(">" + n.replace(" ", "\u00a0") + "</h1>")));
const none = P.html(Object.assign({}, person, { licence: null }), { lang: "en" });
c("the iridescent mark is only there with a licence check on record", /ag-seal/.test(en) && !/ag-seal/.test(none) && !/ag-checks/.test(none));
c("nothing is shown that is not on record: no deals, reviews or reply time", !/ag-record"|ag-reviews"|Replies/.test(en));
const evil = P.html(Object.assign({}, person, { name: '<img src=x onerror=alert(1)>', pitch: "<script>1</script>", bio: '"><b>x', cover: "javascript:alert(1)", listings: [{ id: '"><i>', title: "<svg onload=1>", city: "Lipa City", image: "javascript:1", offer_type: "sale", price: 1 }] }), { lang: "en" });
c("what people type is never run as code", !/<img src=x|<script>|<svg onload|javascript:/.test(evil));
c("a pre-selling home always says so, and the footer explains the licence to sell", (() => { const h = P.html(Object.assign({}, person, { listings: [{ id: "1", title: "Unit", status: "pre-selling", city: "Lipa City", offer_type: "sale", price: 1 }] }), { lang: "en" }); return /ag-pill[^>]*>Pre-selling</.test(h) && /DHSUD/.test(h); })());

// Styles: boxed to these pages, light, and gentle.
const loose = (css.replace(/\/\*[\s\S]*?\*\//g, "").match(/(^|[{}])\s*([^{}@]+)(?=\{)/g) || []).map((x) => x.replace(/^[{}]/, "").trim())
  .filter((sel) => sel.split(/,(?![^()]*\))/).some((s) => s.trim() && !/[.#](ag|agd|al)(\b|-)/.test(s) && !/^\s*(from|to|[\d.]+%)\s*$/.test(s)));
c("the styles touch only the agent pages", !loose.length, loose.slice(0, 6).join(" | "));
c("people who ask for less motion get none", /prefers-reduced-motion: reduce/.test(css));
c("labels are not written in capitals", !/text-transform:\s*uppercase/.test(css));

// The office's Agent websites page: one next step a person.
const S = require("../js/office_sites.js");
const row = (o) => Object.assign({ agent_id: "a", name: "Ana Lopez", role: "agent", broker_id: "b", broker: "Alfredo Reyes", broker_ok: true, licence_no: "0012345", licence_days: 200, state: "live" }, o);
c("a page in order needs nothing", S.next(row(), true) === null && S.flag(row(), true).text === "");
c("asking for a licence check comes first for the office", S.next(row({ asked_at: "2026-12-30", state: "held" }), true).act === "licence");
c("a broker is asked who works under them; the office waits for that answer", S.needsYou(row({ broker_ok: false, state: "hidden" }), false) && !S.needsYou(row({ broker_ok: false, state: "hidden" }), true));
c("a licence that ran out is the office's to renew, and the broker's to remind", S.needsYou(row({ licence_days: -1, state: "hidden" }), true) && !S.needsYou(row({ licence_days: -1, state: "hidden" }), false) && S.flag(row({ licence_days: -1, state: "hidden" }), true).late);
c("it warns 30 days before", S.next(row({ licence_days: 30 }), true).kind === "soon" && S.next(row({ licence_days: 31 }), true) === null);
const waits = row({ state: "hidden", why: ["Your supervising broker's licence check is missing or expired."] });
c("a page that waits for the broker's own licence says so to the office and to that broker", S.next(waits, true).act === "licence-broker" && /^Alfredo Reyes needs a licence check$/.test(S.next(waits, true).title) && S.next(waits, false).act === "mine" && /^Your own licence/.test(S.next(waits, false).title));
c("three pages waiting for one broker are one task on Today", S.tasks([waits, row({ agent_id: "a2", name: "Ben Uy", state: "hidden", why: waits.why })], true).length === 1);
c("reasons are written for the reader, not for the agent", S.next(row({ state: "hidden", why: ["The licence on record does not match your role. Ask our office to check it."] }), true).text === "The licence on record does not match their role. Ask our office to check it.");
const team = [row({ agent_id: "b", role: "broker", broker_id: null }), row({ agent_id: "a1" }), row({ agent_id: "a2" }), row({ agent_id: "z", broker_id: "other" })];
c("a listing can go on the pages of its owner's team, never another team's", S.team(team, "a1").map((r) => r.agent_id).join() === "b,a2" && S.team(team, "b").map((r) => r.agent_id).join() === "a1,a2");
c("Today lists only what the person looking can do", S.tasks([row({ asked_at: "x" }), row({ agent_id: "a2", broker_ok: false, state: "hidden" })], true).length === 1);

console.log(fail ? fail + " FAILED" : "ALL GREEN (" + pass + " checks)");
process.exit(fail ? 1 : 0);
