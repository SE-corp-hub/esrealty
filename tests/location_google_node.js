/* The live Google Maps list of a paid location report (js/location_google.js in the page, google-shops.html in the
 * frame, the browser key from the order function): what is asked of Google, what is never sent or kept, and that the
 * frame's looser rules stay on the frame. The frame's own script runs here against a stand-in for Google. No network. */
"use strict";
const fs = require("fs");
const PATH = require("path");
const vm = require("vm");
const { execFileSync } = require("child_process");
const ROOT = PATH.join(__dirname, "..");
const L = (p) => fs.readFileSync(PATH.join(ROOT, p), "utf8");
const checks = [];
const c = (name, ok, detail) => checks.push({ name, ok: !!ok, detail: detail == null ? "" : String(typeof detail === "string" ? detail : JSON.stringify(detail)).slice(0, 300) });

const G = require("../js/location_google.js"), I = require("../js/location_idea.js");
const KEY = "AIza" + "x".repeat(35), SPOT = { lat: 13.7925, lon: 121.0085 };

/* ---- the words typed in Google Maps ---- */
const kinds = [...L("tools/location/loc.py").matchAll(/^"([^"]+)":\(/gm)].map((m) => m[1]);
c("every business of the calculator has one plain thing to search for", kinds.length > 45 && kinds.every((k) => { const w = G.words(k, I.title(k)); return w.length > 2 && !/\bor\b|[\/,]/.test(w); }), kinds.filter((k) => /\bor\b|[\/,]/.test(G.words(k, I.title(k)))).join());
c("no search words are left for a business that is not there", Object.keys(G.WORDS).every((k) => kinds.includes(k)), Object.keys(G.WORDS).filter((k) => !kinds.includes(k)).join());
c("the button is Google's documented search link, around the spot", G.link(SPOT, "coffee shop") === "https://www.google.com/maps/search/?api=1&query=coffee%20shop%20near%2013.7925%2C121.0085" && G.link(null, "coffee shop").endsWith("query=coffee%20shop"));
const url = G.frameUrl(KEY, SPOT, "coffee shop", 1, "fil");
c("what the frame needs is behind the #, so no server log holds the spot", /^google-shops\.html#key=/.test(url) && /&lat=13\.7925&lon=121\.0085&q=coffee%20shop&km=1&lang=fil$/.test(url), url);
c("no key, no spot or no words: no frame", !G.frameUrl("", SPOT, "x", 1) && !G.frameUrl(KEY, null, "x", 1) && !G.frameUrl(KEY, { lat: "a", lon: 1 }, "x", 1) && !G.frameUrl(KEY, SPOT, "", 1));

/* ---- the frame's script, against a stand-in ---- */
const html = L("google-shops.html"), code = html.slice(html.lastIndexOf("<script>") + 8, html.lastIndexOf("</script>"));
async function frame(hash, how) {
  const told = [], scripts = [], lists = [], on = {};
  const node = (tag) => ({ tag, kids: [], at: {}, on: {}, setAttribute(k, v) { this.at[k] = v; }, addEventListener(k, f) { this.on[k] = f; }, appendChild(k) { this.kids.push(k); }, set textContent(v) { this.kids = []; }, getBoundingClientRect: () => ({ height: 612.4 }) });
  const list = node("main"), win = { addEventListener: (k, f) => { on[k] = f; } }, places = how === "none" ? [] : [{}, {}];
  win.parent = { postMessage: (m, to) => told.push([m, to]) }; win.window = win;
  const lib = { maps: { importLibrary: async () => { win.asked = (win.asked || 0) + 1; } } };
  const sandbox = Object.assign(win, { console, URLSearchParams, Promise, parseFloat, encodeURIComponent, Object, Math, String, location: { hash, origin: "https://site.test" }, customElements: { get: () => how !== "old" },
    document: { documentElement: {}, getElementById: () => list, createElement: (t) => { const n = node(t); if (t === "gmp-place-search") { n.places = places; lists.push(n); } return n; }, head: { appendChild: (s) => { scripts.push(s.src); setImmediate(() => { if (how === "dead") return s.onerror(new Error("blocked")); win.google = lib; win.lrGoogleReady(); }); } } } });
  vm.runInNewContext(code, sandbox);
  const settle = async () => { for (let i = 0; i < 4; i++) await new Promise((r) => setImmediate(r)); };
  await settle();
  const last = () => lists[lists.length - 1];
  if (last()) last().on[how === "refused" ? "gmp-error" : "gmp-load"]();
  return { told, scripts, lists, last, on, sandbox, settle };
}
const good = "#key=" + KEY + "&lat=13.7925&lon=121.0085&q=coffee%20shop&km=1&lang=fil";
(async () => {
  let f = await frame(good);
  const rq = f.last() && f.last().kids.find((k) => k.tag === "gmp-place-text-search-request"), box = rq && rq.locationRestriction;
  c("the frame loads Google's code from Google, for the Philippines and in the reader's language", f.scripts.length === 1 && f.scripts[0].startsWith("https://maps.googleapis.com/maps/api/js?key=" + KEY + "&") && /region=PH&language=fil$/.test(f.scripts[0]), f.scripts);
  c("it asks for the business inside the report's own distance, and no more than eight", rq && rq.textQuery === "coffee shop" && rq.maxResultCount === 8 && Math.abs((box.north - box.south) * 110.574 - 2) < 0.01 && Math.abs((box.east - box.west) * 111.32 * Math.cos(13.7925 * Math.PI / 180) - 2) < 0.01, rq);
  c("Google's own element draws every shop and its credit line; the page adds none and hides none", f.last().kids.some((k) => k.tag === "gmp-place-all-content") && !/attribution/i.test(html));
  c("the report hears only the state and the height, on this site's address", f.told.length === 1 && JSON.stringify(f.told[0]) === JSON.stringify([{ type: "lr-google", state: "ready", height: 612.4 }, "https://site.test"]), f.told);
  f.sandbox.location.hash = good.replace("coffee%20shop", "bakery"); f.on.hashchange(); await f.settle();
  c("another business is asked without loading Google's code again", f.scripts.length === 1 && f.lists.length === 2 && f.last().kids[1].textQuery === "bakery");
  f.lists[0].on["gmp-load"](); c("a late answer about the business before is ignored", f.told.length === 1, f.told);
  f = await frame(good, "none"); c("no shops: it says none", f.told.length === 1 && f.told[0][0].state === "none");
  for (const how of ["refused", "dead", "old"]) { f = await frame(good, how); c("Google " + { refused: "refuses the key", dead: "cannot be reached", old: "has no such list" }[how] + ": it says so", f.told.length === 1 && f.told[0][0].state === "error", f.told); }
  const bad = { "no key": good.replace(KEY, ""), "a secret in place of the key": good.replace(KEY, "sk_live_" + "x".repeat(30)), "a script in place of the key": good.replace(KEY, encodeURIComponent('"><script src=//x>')), "a spot abroad": good.replace("121.0085", "2.35"), "a radius of 900 km": good.replace("km=1", "km=900"), "no words": good.replace("coffee%20shop", ""), "nothing at all": "" };
  for (const k of Object.keys(bad)) { f = await frame(bad[k]); c(k + ": nothing is loaded", f.scripts.length === 0 && f.lists.length === 0 && f.told.length === 1 && f.told[0][0].state === "error", f.scripts); }
  f = await frame(good.replace("coffee%20shop", encodeURIComponent("<b>caf\u00e9</b>\n" + "a".repeat(200)))); c("odd words are cleaned and cut", f.last().kids[1].textQuery.length <= 80 && !/[<>\n]/.test(f.last().kids[1].textQuery) && /caf\u00e9/.test(f.last().kids[1].textQuery), f.last().kids[1].textQuery);

  /* ---- nothing of Google's is kept ---- */
  const mod = L("js/location_google.js"), all = html + mod;
  c("nothing is saved, counted or sent on: no storage, no call of our own, and no place is read", !/localStorage|sessionStorage|indexedDB|fetch\(|XMLHttp|sendBeacon|document\.cookie/.test(all) && !/displayName|formattedAddress|\.location\.lat|fetchFields/.test(all) && (html.match(/\.places/g) || []).length === 1);
  c("the PDF, the spreadsheet, the count and the score know nothing of it", ["js/location_report_pdf.js", "tools/location/quick_report.js", "tools/location/draft_report.js", "js/location_brief.js", "js/location_scene.js", "js/location_info.js"].every((p) => !/google_key|LR_GOOGLE|location_google/.test(L(p))));
  const page = L("js/location_report.js");
  c("only a customer's own report has the list, never the public sample or the staff preview", /\(own && googleList\(\) && \(r\.businesses \|\| \[\]\)\.length \? googleList\(\)\.box\(!!o\.google_key, !!SHOPS && SHOPS\.thin\(r\), lighter\) : ""\)/.test(page) && /own = !!o;/.test(page) && !/google/i.test((page.match(/preview: function[^\n]*/) || [""])[0]));
  const said = [...mod.matchAll(/o\.[ET]\((?:live \? )?"((?:[^"\\]|\\.)*)"(?: : "((?:[^"\\]|\\.)*)")?/g)].flatMap((m) => [m[1], m[2]]).filter(Boolean);
  c("every line of it is there in Filipino", said.length >= 9 && said.every((s) => page.includes('"' + s + '": "')), said.filter((s) => !page.includes('"' + s + '": "')).join(" | "));

  /* ---- the rules of the two pages ---- */
  const H = L("_headers"), part = (path) => { const at = H.split("\n"), i = at.indexOf(path), out = []; for (let k = i + 1; k < at.length && /^\s+\S/.test(at[k]); k++) out.push(at[k].trim()); return out; };
  const own = part("/google-shops*"), csp = (own.find((x) => x.startsWith("Content-Security-Policy:")) || ""), main = part("/*").find((x) => x.startsWith("Content-Security-Policy:")) || "";
  c("the frame drops the site's rules before setting its own, or a browser would keep the stricter of the two", ["Content-Security-Policy", "X-Frame-Options"].every((k) => own.indexOf("! " + k) !== -1 && own.indexOf("! " + k) < own.findIndex((x) => x.startsWith(k + ":"))), own);
  c("only this site may show the frame, it sends no form and is not in search results", /frame-ancestors 'self'/.test(csp) && own.includes("X-Frame-Options: SAMEORIGIN") && /form-action 'none'/.test(csp) && /object-src 'none'/.test(csp) && own.includes("X-Robots-Tag: noindex") && /noindex/.test(html));
  c("Google's code may run in the frame only, and the site may frame its own page", /script-src [^;]*https:\/\/\*\.googleapis\.com/.test(csp) && !/script-src [^;]*google/.test(main) && !/unsafe-eval/.test(main) && /frame-src 'self' https:\/\/www\.google\.com/.test(main));
  c("the frame may talk to Google only", csp.replace(/^Content-Security-Policy: /, "").split(/[;\s]+/).filter((x) => /^https:/.test(x)).every((x) => /^https:\/\/(\*\.(googleapis|gstatic|google|ggpht|googleusercontent)|fonts\.(googleapis|gstatic))\.com$/.test(x)), csp);
  const sw = part("/sw.js").find((x) => x.startsWith("Content-Security-Policy:")) || "";
  c("the offline worker may fetch every host it answers for (fonts and map tiles)", part("/sw.js").includes("! Content-Security-Policy") && ["https://fonts.googleapis.com", "https://fonts.gstatic.com", "https://*.basemaps.cartocdn.com", "https://tile.openstreetmap.org", "https://*.tile.openstreetmap.org"].every((h) => (sw.match(/connect-src ([^;]*)/) || ["", ""])[1].split(" ").includes(h)), sw);

  /* ---- the key and the notice ---- */
  const files = execFileSync("git", ["-C", ROOT, "ls-files", "-z"], { maxBuffer: 1 << 26 }).toString().split("\0").filter((p) => /\.(js|ts|html|md|json|jsonc|yml|yaml|py|sql|css|txt|ps1)$|^_headers$/.test(p));
  const held = files.filter((p) => { let s = ""; try { s = L(p); } catch (_e) { return false; } return /AIza[\w-]{35}/.test(s); });
  c("no Google key is in this public repository", files.length > 200 && held.length === 0, held.join());
  const notice = L("js/storefront.js");
  c("the privacy notice says what Google receives, with Google's own policy and terms", /live list of shops from Google Maps/.test(notice) && /your internet address/.test(notice) && /https:\/\/policies\.google\.com\/privacy/.test(notice) && /https:\/\/maps\.google\.com\/help\/terms_maps/.test(notice));

  const ok = checks.every((x) => x.ok) && checks.length >= 34;
  console.log("\n[location_google_node] " + checks.length + " checks");
  checks.forEach((x) => console.log("  [" + (x.ok ? "PASS" : "FAIL") + "] " + x.name + (x.ok ? "" : "  " + x.detail)));
  console.log(ok ? "ALL PASS" : "FAILURES PRESENT");
  process.exit(ok ? 0 : 1);
})();
