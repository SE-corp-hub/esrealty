"use strict";
/* The client's page of a private link: connect.html, js/connect.js, its headers and what the manager sends.
 * What the link opens is proved in tests/db/test_client_links.sql, the service in tests/bookings_sync_node.js and the
 * page in a browser in tests/client_link_e2e.js. */
const fs = require("fs"), path = require("path");
const L = p => fs.readFileSync(path.join(__dirname, "..", p), "utf8"), B = require("../js/office_bookings.js");
let bad = 0, n = 0;
const c = (name, ok, detail) => { n++; if (!ok) bad++; console.log((ok ? "PASS " : "FAIL ") + name + (ok || detail === undefined ? "" : " :: " + JSON.stringify(detail))); };
const html = L("connect.html"), js = L("js/connect.js"), sql = L("supabase/migrations/0031_client_links.sql");

// The page ---------------------------------------------------------------------------------------
c("it talks to the same project as the rest of the site", /var API = "([^"]+)\/functions\/v1\/bookings-sync"/.exec(js)[1] === /const url = "([^"]+)"/.exec(L("js/supabase-config.js"))[1]);
c("it stands alone: only its own two files and the mark", JSON.stringify([...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(m => m[1])) === JSON.stringify(["assets/favicon.svg", "css/connect.css", "assets/favicon.svg", "./#/privacy", "js/connect.js"]) && !/<script>|<style>| on[a-z]+="| style="/.test(html + js));
c("nothing is kept in the browser and nothing else is asked", !/localStorage|sessionStorage|indexedDB|document\.cookie|sendBeacon/.test(js) && (js.match(/fetch\(/g) || []).length === 1);
c("the code goes in the body, never in an address, and is not told to other sites", /body: JSON\.stringify\(Object\.assign\(\{\}, p, \{ token: code, do: what \}\)\)/.test(js) && /referrerPolicy: "no-referrer"/.test(js) && /name="referrer" content="no-referrer"/.test(html));
c("search engines leave it out", /name="robots" content="noindex/.test(html));
c("the picture a chat app shows names no unit and no person", !/Unit|Beach/.test(html.slice(0, html.indexOf("</head>"))));
const apps = [...js.slice(js.indexOf("var APPS"), js.indexOf("var page =")).matchAll(/(?:^|[{,]) *([a-z]+): \{ name: "([^"]+)"/gm)].map(m => [m[1], m[2]]);
c("it knows every app that Bookings knows, by the same name", B.APPS.every(a => apps.some(x => x[0] === a.id && a.name.indexOf(x[1]) === 0)) && apps.length === B.APPS.length, apps);
c("so does the database", B.APPS.every(a => (sql.match(new RegExp("'" + a.id + "'", "g")) || []).length >= 2));
const said = [...js.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map(m => m[1]).join(" ");
c("no long dash or arrow in what people read", !/[\u2013\u2014\u2190-\u21FF]/.test(said));

// Its rules --------------------------------------------------------------------------------------
const at = L("_headers").split("\n"), own = []; for (let k = at.indexOf("/connect*") + 1; k < at.length && /^\s+\S/.test(at[k]); k++) own.push(at[k].trim());
const csp = own.find(x => x.startsWith("Content-Security-Policy:")) || "";
c("its own rules take the place of the site's", ["Content-Security-Policy", "Referrer-Policy"].every(k => own.indexOf("! " + k) >= 0 && own.indexOf("! " + k) < own.findIndex(x => x.startsWith(k))));
c("only our own files and our own service, no frame, no form", /default-src 'none'/.test(csp) && /script-src 'self';/.test(csp) && /connect-src https:\/\/\*\.supabase\.co;/.test(csp) && /frame-ancestors 'none'/.test(csp) && !/unsafe/.test(csp), csp);
c("the offline worker never keeps the page", /\\\/connect\(\\\.html\)\?\$/.test(L("sw.js")) && !/connect\.(html|js|css)"/.test(L("sw.js")));
c("the page itself tells what is kept, who sees it and when it goes", /What we keep, and who sees it/.test(js) && /delete the calendar link at once and your name a year later/.test(js) && /365 days/.test(sql));

// What the manager reads and sends ---------------------------------------------------------------
const now = Date.parse("2027-01-10T08:00:00Z"), inv = o => Object.assign({ id: "i1", unit_id: "u1", apps: ["airbnb", "agoda"], made_at: "2027-01-09T08:00:00Z", until: "2027-01-16T08:00:00Z" }, o), lk = o => Object.assign({ unit_id: "u1", source: "airbnb", state: "ok" }, o);
let w = B.invites([inv()], [], "u1", now);
c("sent: we wait, until a day", w && !w.over && w.names === "Airbnb, Agoda" && w.text === "Waiting for your client. The link works until Jan 16." && w.act === "Send again", w);
c("opened, and allowed, are told apart", /opened the link 2 hours ago/.test(B.invites([inv({ opened_at: "2027-01-10T06:00:00Z" })], [], "u1", now).text) && /^Ana allowed it but is not finished/.test(B.invites([inv({ opened_at: "x", allowed_at: "x", client_name: "Ana" })], [], "u1", now).text));
w = B.invites([inv()], [lk(), lk({ source: "agoda", state: "waiting" })], "u1", now);
c("a connected app speaks for itself, an unfinished one is still asked for", w && w.names === "Agoda", w);
c("all connected: nothing left to say", B.invites([inv()], [lk(), lk({ source: "agoda", state: "failing" })], "u1", now) === null);
w = B.invites([inv({ until: "2027-01-10T07:00:00Z" })], [], "u1", now);
c("after its last day a new one is offered, and two weeks later it is let go", w.over && w.act === "Make a new link" && B.invites([inv({ until: "2026-12-26T07:00:00Z" })], [], "u1", now) === null, w);
c("only the newest counts, and none that was cancelled or stopped", B.invites([inv(), inv({ id: "i2", made_at: "2027-01-10T01:00:00Z" })], [], "u1", now).id === "i2" && B.invites([inv({ stopped_at: "x" }), inv({ cancelled_at: "x" })], [], "u1", now) === null && B.invites(null, [], "u1", now) === null && B.invites([inv()], [], "u2", now) === null);
const m = B.inviteWords({ me: "Rosa Cruz", apps: ["airbnb", "booking", "other"], unit: "Beach, Unit Loft", url: "https://x/connect.html#abc", until: "2027-01-16T17:00:00Z" });
c("the message names who asks, the apps, the unit and the last day, and asks for no password", /^Hi! This is Rosa Cruz\. Please connect your Airbnb, Booking\.com and other calendar for Beach, Unit Loft/.test(m) && /\n\nhttps:\/\/x\/connect\.html#abc\n\n/.test(m) && /never give me your password/.test(m) && /until Jan 17\.$/.test(m), m);
const book = {}, run = (fn, a) => B.local(book, fn, a, { leases: [], id: () => "new" });
c("the demo makes one, puts a new one in its place and cancels it", run("booking_invite_make", { p_unit: "u1", p_apps: ["airbnb"] }).data.apps.length === 1 && run("booking_invite_make", { p_unit: "u1", p_apps: ["agoda"] }).data && book.invites.length === 1 && !!run("booking_invite_make", { p_unit: "u1", p_apps: [] }).error && run("booking_invite_cancel", { p_id: "new" }).data === null && book.invites.length === 0);

console.log(n - bad + "/" + n + " passed");
process.exit(bad ? 1 : 0);
