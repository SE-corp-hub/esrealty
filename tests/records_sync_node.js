/* Keeping a signed-in person's records right (js/records_sync.js): no samples in a real account, two
 * devices at once, and changes that were not sent yet. Also that js/app.js keeps to it. No browser. */
const fs = require("fs"), path = require("path");
const R = require(path.join(__dirname, "..", "js", "records_sync.js"));
let n = 0, bad = 0;
const ok = (name, good, detail) => { n++; if (!good) bad++; console.log((good ? "[PASS] " : "[FAIL] ") + name + (good || detail == null ? "" : ": " + JSON.stringify(detail))); };
const same = (name, a, b) => ok(name, R.same(a, b), a);
const app = fs.readFileSync(path.join(__dirname, "..", "js", "app.js"), "utf8");

// Samples of the demo that older versions saved into real accounts.
const acacia = name => ({ id: "d-seed-1", data: { property: { name } } });
const st = R.dropSamples({ leads: [{ id: "lead-seed-1" }, { id: "lead-9" }], compliance: [{ id: "cmp-seed-prc" }, { id: "cmp-1" }], transactions: [{ id: "tx-seed-a" }], deals: [acacia("Acacia Heights Residential Lot"), { id: "d-seed-2", data: { property: { name: "My own lot in Lipa" } } }, { id: "d-5" }], users: [{ id: "u-anna" }, { id: "u-77" }], presellUnits: [{ id: "psu-psp-seed-1-1206" }, { id: "3f2a" }], ads: [{ id: "ad-1" }] });
same("samples go, the person's own records stay", [st.leads, st.compliance, st.transactions, st.deals.map(d => d.id), st.users, st.presellUnits, st.ads], [[{ id: "lead-9" }], [{ id: "cmp-1" }], [], ["d-seed-2", "d-5"], [{ id: "u-77" }], [{ id: "3f2a" }], [{ id: "ad-1" }]]);
ok("an empty account is fine", !!R.dropSamples({}) && R.dropSamples(null) === null);

// The database gives keys back in its own order.
ok("the order of the parts does not count", R.same({ a: 1, b: [{ x: 1, y: 2 }] }, { b: [{ y: 2, x: 1 }], a: 1 }) && !R.same({ a: 1 }, { a: 2 }) && R.same({ a: 1, b: undefined }, { a: 1 }));

// Two devices.
const base = { deals: [{ id: "a", v: 1 }, { id: "b", v: 1 }, { id: "c", v: 1 }], approvals: { t1: "ok" }, view: "dashboard", leads: [{ id: "l1" }] };
const mine = { deals: [{ id: "n", v: 1 }, { id: "a", v: 2 }, { id: "b", v: 1 }], approvals: { t1: "ok", t2: "ok" }, view: "leads", leads: [{ id: "l1" }, { id: "l2" }] };
const theirs = { deals: [{ id: "m", v: 1 }, { id: "a", v: 1 }, { id: "b", v: 9 }, { id: "c", v: 1 }], approvals: { t1: "no" }, view: "deal", leads: [], appraisals: [{ id: "z" }] };
const m = R.mergeState(base, mine, theirs);
same("both devices' work is kept: new ones, changed ones, removed ones", m.deals.slice().sort((x, y) => x.id < y.id ? -1 : 1), [{ id: "a", v: 2 }, { id: "b", v: 9 }, { id: "m", v: 1 }, { id: "n", v: 1 }]);
same("inside one record too", m.approvals, { t1: "no", t2: "ok" });
ok("the page and the lists with a table of their own stay as they are here", m.view === "leads" && m.leads.length === 2);
same("what only the other device has arrives", m.appraisals, [{ id: "z" }]);
same("the same thing changed on both: this device wins", R.merge(1, 2, 3), 2);
same("nothing changed here: theirs", R.merge([1], [1], [1, 2]), [1, 2]);

// A fresh list beside what is here.
const now = Date.parse("2026-12-30T06:00:00Z"), at = s => new Date(now - s * 1000).toISOString();
const k = R.keepNewer([{ id: "1", updatedAt: at(5), who: "me" }, { id: "2", updatedAt: at(500), who: "me" }, { id: "gone", createdAt: at(4000) }, { id: "fresh", createdAt: at(10) }],
  [{ id: "1", updatedAt: at(60) }, { id: "2", updatedAt: at(60) }, { id: "3", updatedAt: at(60) }], { 3: { id: "3", who: "waiting" }, 4: { id: "4", who: "waiting" } }, now);
same("newer here, waiting and just added are kept; removed elsewhere is gone", [k.list.map(x => x.id + (x.who || "")), Object.keys(k.kept).sort()], [["4waiting", "fresh", "1me", "2", "3waiting"], ["1", "3", "4", "fresh"]]);

// Words.
same("which list a page needs", [["leads"], ["pms"], ["admin", "commission"], ["admin", "compliance"], ["settings"]].map(x => R.jobOf(x[0], x[1])), ["leads", "rentals", "commission", "", ""]);
same("what could not be loaded, by name", [R.trouble(["leads"]), R.trouble(["leads", "sales", "rentals"]), R.trouble([])], ["We could not load your leads.", "We could not load your leads, sales and rentals.", "We could not load your records."]);

// The app keeps to it.
const body = name => { const i = app.indexOf("function " + name + "("); return app.slice(i, app.indexOf("\n  }", i)); };
ok("samples are made only where mayHaveSamples says so", ["ensureLeads", "ensureDeals", "ensureBrokerage"].every(f => /mayHaveSamples\(\)/.test(body(f))) && !/IS_LOCAL_DEV \|\| \(currentUser && currentUser\.demo\)/.test(app), ["ensureLeads", "ensureDeals", "ensureBrokerage"].filter(f => !/mayHaveSamples\(\)/.test(body(f))));
ok("a real account never has samples", /return currentUser \? !!currentUser\.demo \|\| \(IS_LOCAL_DEV && !currentUser\.id\) : IS_LOCAL_DEV;/.test(body("mayHaveSamples")));
ok("nothing is saved before the account was read", /if \(accountStateOf !== ownerId\) return;/.test(body("save")));
ok("a save names the version it changes", /\.eq\("updated_at", accountStateSeen\)/.test(body("putAccountState")) && !/from\("app_state"\)\s*\.upsert/.test(app));
ok("signing in and opening the app again fetch the records the same way", (app.match(/loadMyRecords\(\)/g) || []).length >= 3 && !/await loadBrokerTeam\(\);\s*await loadCloudListings/.test(app));
console.log((n - bad) + "/" + n + " passed");
if (bad) process.exit(1);
