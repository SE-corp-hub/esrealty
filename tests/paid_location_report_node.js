/* The paid Location Business Report outside the function: the sample report, the draft tool, the
 * back-office helpers, the late-order check, and that the pages are wired into the site the way
 * the plan says (own menu link, lazy loading, off by default, nothing from another website). */
const fs = require("fs");
const PATH = require("path");
const { pathToFileURL } = require("url");
const ROOT = PATH.join(__dirname, "..");
const L = (p) => fs.readFileSync(PATH.join(ROOT, p), "utf8");
const checks = [];
const c = (name, ok, detail) => checks.push({ name, ok: !!ok, detail: detail == null ? "" : String(detail).slice(0, 300) });

(async () => {
  const g = await import(pathToFileURL(PATH.join(ROOT, "supabase/functions/report-order/logic.ts")).href);
  const RO = require("../js/report_orders.js");
  const { draft } = require("../tools/location/draft_report.js");
  const overdue = require("../tools/report_orders_overdue.js");

  /* ---- the sample report is a real, valid report ---- */
  const sample = JSON.parse(L("data/location-snapshot/sample-report.json"));
  c("the sample report passes the shape check", g.validateReport(sample, "LR-SAMPLE00").length === 0, JSON.stringify(g.validateReport(sample, "LR-SAMPLE00")));
  c("and the number guard: every figure in its sentences is the calculator's", g.numberGuard(sample).length === 0, JSON.stringify(g.numberGuard(sample)));
  c("it says it is a sample and holds no customer", !!sample.about.sample_note && !/contact|email|phone/i.test(Object.keys(sample).join(",")));

  /* ---- the draft tool ---- */
  const data = { lat: 13.826, lon: 121.003, map_release: "2026-12-16.0", place: { town: "Bauan", province: "Batangas", region: "Calabarzon" }, people: { 0.3: 340, 0.5: 460, 1: 1585 }, roof_check: { house_roofs_1km: 2274, people_from_roofs: 9096, people_on_map_1km: 1585 },
    spending_month: { groceries: { 0.5: 1051000, 1: 3623019 } },
    businesses: [{ name: "water refilling", kind: "neighbourhood", radius_km: 1, here: 0, usual: 0.7, usual_low: 0, usual_high: 1, spending_month: 31655126, nearest: "Alkawater", nearest_km: 2.9, rivals: [] }, { name: "bakery", kind: "neighbourhood", radius_km: 1, here: 1, usual: 0.2, usual_low: 0, usual_high: 0, spending_month: 31655126, rivals: [{ name: "Bakeshop", km: 0.8 }] }],
    numbers: [0, 0.7, 1, 2.9, 340, 460, 1585, 2274, 9096] };
  const d = draft(data, "LR-ABCDEFGH", "2026-12-26");
  c("a draft fills the tables from the calculator", d.people.rings.length === 3 && d.people.rings.every((x) => x.km <= 1) && d.people.rings[2].mid === 1585 && d.people.rings[2].high === 9096 && d.people.spending[0].km1 === 3623019 && d.people.spending[0].m500 === 1051000 && data.numbers.every((x) => d.numbers.includes(x)));
  c("it keeps only businesses with fewer on the map than usual, and names the nearest one", d.businesses.length === 1 && d.businesses[0].name === "water refilling" && d.businesses[0].rivals[0].km === 2.9);
  const notes = g.validateReport(d, "LR-ABCDEFGH");
  c("a draft cannot be published until every WRITE note is replaced", notes.filter((p) => /WRITE/.test(p.problem)).length >= 8, notes.length);
  c("the draft's standing limits line names what the report is not", /not an appraisal, a feasibility study or legal advice/.test(d.checks.limits[0]));

  /* ---- back-office helpers ---- */
  const now = Date.parse("2026-12-26T06:00:00Z");
  c("time left: hours, then minutes, then late", RO.timeLeft({ status: "paid", ready_by: "2026-12-26T10:00:00Z" }, now).text === "4 hours left" && RO.timeLeft({ status: "preparing", ready_by: "2026-12-26T06:45:00Z" }, now).text === "45 min left" && RO.timeLeft({ status: "paid", ready_by: "2026-12-26T05:30:00Z" }, now).late === true);
  c("a delivered or unpaid order has no clock", RO.timeLeft({ status: "ready", ready_by: "2026-12-26T05:30:00Z" }, now).text === "" && RO.timeLeft({ status: "awaiting_payment" }, now).text === "");
  const q = RO.sortQueue([{ order_no: "A", status: "ready", created_at: "2026-12-26" }, { order_no: "B", status: "paid", ready_by: "2026-12-26T10:00:00Z" }, { order_no: "C", status: "preparing", ready_by: "2026-12-26T04:00:00Z" }, { order_no: "D", status: "awaiting_payment", created_at: "2026-12-26" }]).map((o) => o.order_no).join("");
  c("the queue puts paid work first, the one due soonest on top", q === "CBDA", q);
  const asksQ = RO.sortQueue([{ order_no: "A", status: "ready", created_at: "2026-12-26" }, { order_no: "B", status: "paid", ready_by: "2026-12-26T10:00:00Z" }, { order_no: "D", status: "awaiting_payment", created_at: "2026-12-26" }, { order_no: "E", status: "ready", asks: ["question"], created_at: "2026-12-01" }, { order_no: "F", status: "refunded", refund_state: "failed", asks: [], created_at: "2026-12-02" }]).map((o) => o.order_no).join("");
  c("a customer who waits for an answer, or for a refund that failed, comes right after the paid work", asksQ === "BFEDA", asksQ);
  c("the queue says in words what a customer waits for", RO.waitsFor({ asks: ["refund", "question"] }).join() === "Wants the money back,Asked a question" && RO.waitsFor({}).length === 0);
  const paidAt = (min) => ({ status: "paid", paid_at: new Date(now - min * 60000).toISOString() });
  c("a quick report that has not come after half an hour is pointed out, once there should be one", RO.quickMissing(paidAt(31), now) && !RO.quickMissing(paidAt(29), now) && !RO.quickMissing({ ...paidAt(60), quick_note: "too thin" }, now) && !RO.quickMissing({ ...paidAt(60), quick_at: "2026-12-26T05:00:00Z" }, now));
  c("the 30-day counts add up by step", JSON.stringify(RO.funnelTotals([{ step: "paid", n: 2 }, { step: "paid", n: 1 }, { step: "snapshot", n: 9 }])) === '{"paid":3,"snapshot":9}');
  const mf = JSON.stringify(RO.makerFile({ order_no: "LR-ABCDEFGH", lat: 13.8, lon: 121, place: { town: "Bauan" }, goal: { mode: "best" }, contact_name: "Ana Reyes", contact_email: "ana@x.ph", contact_phone: "09171234567", question: "private", ready_by: "2026-12-26T10:00:00Z" }));
  c("the report maker's file holds the pin and the steps, and no contact details", /13\.8/.test(mf) && /draft_report\.js data\.json LR-ABCDEFGH/.test(mf) && !/Ana|ana@x\.ph|0917|private/.test(mf), mf);
  const form = (o) => (k) => o[k];
  c("settings: pesos become centavos", RO.settingsFromForm(form({ enabled: true, price: "1299", cap: "5", cutoff: "14", sellerName: " SEA ESTATES " })).value.priceCentavos === 129900 && RO.settingsFromForm(form({ enabled: true, price: "1299", cap: "5", cutoff: "14", sellerName: " SEA ESTATES " })).value.sellerName === "SEA ESTATES");
  c("settings: a silly price, cap or hour is refused", RO.settingsFromForm(form({ price: "5", cap: "500", cutoff: "23" })).problems.length === 3);
  // The owner's choice of 2026-12-30 for every page of the site: the seller pays the documentary stamp tax.
  const planSrc = L("js/location_plan.js"), briefSrc = L("js/location_brief.js");
  c("a buyer is told of the transfer tax only, and that the seller usually pays the stamp tax unless they agree otherwise", /var BUY_TAX = 0\.0075, STAMP_TAX = 0\.015;/.test(planSrc) && /The seller usually pays the 1\.5% documentary stamp tax\. Buyer and seller can agree otherwise\./.test(planSrc) && /The seller usually pays the 1\.5% documentary stamp tax, unless you agree otherwise\./.test(briefSrc) && !/2\.25%/.test(planSrc + briefSrc));
  const looked = { order_no: "L", status: "awaiting_payment", look_asked_at: "2026-12-26T05:00:00Z", created_at: "2026-12-26" };
  c("someone who saw the free first result and has not paid is told apart, a paid one is not", RO.sawFirst(looked) && RO.sawFirst({ ...looked, status: "expired" }) && !RO.sawFirst({ ...looked, status: "paid" }) && !RO.sawFirst({ status: "awaiting_payment" }) && !RO.sawFirst(null));
  c("staff may contact them only when they ticked that a broker may", RO.mayCall({ ...looked, broker_followup: true }) && !RO.mayCall(looked) && !RO.mayCall({ ...looked, broker_followup: "yes" }) && !RO.mayCall({ status: "awaiting_payment", broker_followup: true }));
  const lookQ = RO.sortQueue([{ order_no: "D", status: "awaiting_payment", created_at: "2026-12-26" }, looked, { order_no: "B", status: "paid", ready_by: "2026-12-26T10:00:00Z" }, { order_no: "E", status: "ready", asks: ["question"], created_at: "2026-12-01" }]).map((o) => o.order_no).join("");
  c("in the queue they come after paid work and waiting customers, before other unpaid orders", lookQ === "BELD", lookQ);
  const lookSet = (o) => RO.settingsFromForm(form({ enabled: true, price: "999", cap: "5", cutoff: "14", ...o }));
  c("settings: the free first result is on only when its box is ticked, with 40 a day unless another number is typed", lookSet({}).value.seeFirst === false && lookSet({ seeFirst: "on" }).value.seeFirst === false && lookSet({ seeFirst: true }).value.seeFirst === true && lookSet({}).value.lookCap === 40 && lookSet({ lookCap: "12" }).value.lookCap === 12 && lookSet({ lookCap: "0" }).value.lookCap === 0, JSON.stringify([lookSet({}).value.seeFirst, lookSet({}).value.lookCap]));
  c("settings: a silly number of free first results a day is refused", lookSet({ lookCap: "501" }).problems.length === 1 && lookSet({ lookCap: "-1" }).problems.length === 1 && lookSet({ lookCap: "abc" }).problems.length === 1 && lookSet({ lookCap: "40" }).problems.length === 0, JSON.stringify(lookSet({ lookCap: "abc" }).problems));
  c("settings: the switch is on only when the box is ticked", RO.settingsFromForm(form({ enabled: "on", price: "999", cap: "5", cutoff: "14" })).value.enabled === false);

  /* ---- the late-order check ---- */
  const out = [];
  let asked = "";
  const r1 = await overdue.main([], async (sql) => { asked = sql; return [{ order_no: "LR-AAAAAAAA", hours_late: 2.5, alerted: false }]; }, (s) => out.push(s));
  c("late orders: a plain run only works it out", /overdue_sweep\(true\)/.test(asked) && r1.found === 1 && r1.sent === 0);
  const r2 = await overdue.main(["--send"], async (sql) => { asked = sql; return [{ order_no: "LR-AAAAAAAA", hours_late: 2.5, alerted: true }]; }, (s) => out.push(s));
  c("late orders: --send alerts, and the log holds no order number", /overdue_sweep\(false\)/.test(asked) && r2.sent === 1 && !/LR-AAAAAAAA/.test(out.join(" ")));
  const r3 = await overdue.main(["--send"], async () => { throw new Error("function public.report_orders_overdue_sweep(boolean) does not exist"); }, (s) => out.push(s));
  c("late orders: before migration 0024 the run says so and does not fail", r3.pending === true && /apply migration 0024/.test(out.join(" ")));
  c("the hourly workflow runs the late-order check", /node tools\/report_orders_overdue\.js --send/.test(L(".github/workflows/lead-response.yml")));

  /* ---- wiring into the site ---- */
  const sf = L("js/storefront.js"), page = L("js/location_report.js"), css = L("css/location_report.css"), index = L("index.html"), app = L("js/app.js");
  c("the page code is fetched only when its routes open", /load\("js\/location_report\.js\?v=\d+", "ESREALTY_LOCATION_REPORT"\)/.test(sf) && /Promise\.all\(\[load\("js\/location_way\.js\?v=\d+", "ESREALTY_LR_WAY"\), load\("js\/location_sure\.js\?v=\d+", "ESREALTY_LR_SURE"\), load\("js\/location_find\.js\?v=\d+", "ESREALTY_LR_FIND"\)\.catch\(skip\)\]\)\.then\(function \(\) \{ return load\("js\/location_place\.js\?v=\d+", "ESREALTY_LR_PLACE"\); \}\)\.then\(function \(\) \{ return load\("js\/location_land\.js\?v=\d+", "ESREALTY_LR_LAND"\)/.test(sf) && /Promise\.all\(\[load\("js\/location_idea\.js\?v=\d+", "ESREALTY_LR_IDEA"\)\.catch\(skip\), load\("js\/location_money\.js\?v=\d+", "ESREALTY_LR_MONEY"\), load\("js\/location_demand\.js\?v=\d+", "ESREALTY_LR_DEMAND"\), load\("js\/location_shops\.js\?v=\d+", "ESREALTY_LR_SHOPS"\)\]\); \}\)\.then\(function \(\) \{ return Promise\.all\(\[load\("js\/location_plan\.js\?v=\d+", "ESREALTY_LR_PLAN"\), load\("js\/location_screen\.js\?v=\d+", "ESREALTY_LR_SCREEN"\)\]\); \}\)\.then\(brief\)\.then\(scene\)\.catch\(skip\)\.then\(page, page\)/.test(sf) && !/location_(report|report_pdf|scene|money|demand|brief|way|land|draw|find|place|plan|shops|screen)\.js|report_orders\.js/.test(index));
  c("the routes are location-report, report and report/...", /function isReportRoute\(path\) \{ return path === "location-report" \|\| path === "report" \|\| path\.indexOf\("report\/"\) === 0; \}/.test(sf));
  const services = sf.slice(sf.indexOf("var SERVICES = ["), sf.indexOf("];", sf.indexOf("var SERVICES = [")));
  c("the menu link is not one of the nine services", services.length > 100 && !/location-report/.test(services) && /tourLink\("sf-drop-cta"\) \+ reportLink\("sf-drop-cta"\)/.test(sf) && /tourLink\("sf-menu-tour"\) \+ reportLink\("sf-nav-cta"\)/.test(sf));
  c("every way in is hidden while the page is off", /function reportLink\(cls\) \{\s*if \(!lrOn\) return "";/.test(sf) && /if \(!lrOn \|\| listing\.latitude == null/.test(sf) && /if \(lrOn && \(current\.path === "home"/.test(sf));
  c("the payment return moves the private code behind the #", /q\.get\("lr"\)/.test(sf) && /q\.get\("lr_back"\)/.test(sf) && /history\.replaceState\(null, "", location\.pathname \+ \(ok\.test\(key\) \? "#\/report\/" \+ key/.test(sf));
  c("the privacy notice covers paid reports, PayMongo and the data collector", /<h2>Paid location reports<\/h2>/.test(sf) && /PayMongo on its own page/.test(sf) && /only the search area and business words/.test(sf) && /Unpaid orders are deleted after 7 days/.test(sf));
  c("the page's notice version is the function's", new RegExp('NOTICE_VERSION = "' + g.PRIVACY_NOTICE_VERSION + '"').test(page));

  // A browser that refuses storage: the site used to stop at an empty page.
  const guard = (L("index.html").match(/<script>(\["localStorage", "sessionStorage"\]\.forEach\([\s\S]*?)<\/script>/) || [])[1] || "";
  const boxes = { working: {}, refused: {} }, vm = require("vm");
  Object.defineProperty(boxes.refused, "localStorage", { configurable: true, get() { throw new Error("blocked"); } });
  boxes.working.localStorage = boxes.working.sessionStorage = { getItem: () => "kept by the browser" };
  Object.values(boxes).forEach((w) => vm.runInNewContext(guard, { window: w, Object, String }));
  const mem = boxes.refused.localStorage; mem.setItem("a", 1);
  c("a browser that refuses storage gets one that lasts until the page closes; the others keep their own", mem.getItem("a") === "1" && mem.length === 1 && mem.key(0) === "a" && mem.getItem("toString") === null && (mem.removeItem("a"), mem.getItem("a") === null) && boxes.refused.sessionStorage.getItem("a") === null && boxes.working.localStorage.getItem("a") === "kept by the browser");
  c("and it is in place before any other script of the site", guard.length > 100 && L("index.html").indexOf(guard) < L("index.html").indexOf("<script src="));

  // Every sentence the pages show has a Filipino version.
  const filBlock = page.slice(page.indexOf("var FIL = {"), page.indexOf("\n  };", page.indexOf("var FIL = {")));
  const keys = new Set([...filBlock.matchAll(/^\s*"((?:[^"\\]|\\.)+)":/gm)].map((m) => JSON.parse('"' + m[1] + '"')));
  const body = page.slice(page.indexOf("\n  };", page.indexOf("var FIL = {")));
  const used = new Set();
  for (const m of body.matchAll(/\b[ET]\(([^;]*?)(?:, \{|\)\s*[+;,)])/g)) for (const s of m[1].matchAll(/"([A-Z](?:[^"\\]|\\.){4,})"/g)) used.add(JSON.parse('"' + s[1] + '"'));
  // The calculator's own file: its sentences, the names of its boxes and what the sums are called.
  const calc = L("js/location_calc.js"), sceneCalc = L("js/location_scene.js"), MONEYJS = require("../js/location_money.js"), CALCJS = require("../js/location_calc.js");
  for (const m of (calc + sceneCalc).matchAll(/\b(?:ui\.)?[ET]\((?:[a-z][^";]*\? )?"((?:[^"\\]|\\.){4,})"(?: : "((?:[^"\\]|\\.){4,})")?/g)) [m[1], m[2]].filter(Boolean).forEach((s) => used.add(JSON.parse('"' + s + '"')));
  CALCJS.ONCE.concat(CALCJS.MONTH, CALCJS.HAVE).forEach((f) => [f[1], f[2]].filter(Boolean).forEach((s) => used.add(s)));
  Object.values(CALCJS.NEXT).forEach((x) => used.add(x));
  { const w = MONEYJS.calc({ setup: 1000, rent: 1000, staff: 1, wage: 500, other: 100, qty: 5, sale: 10, goods: 20 }, {}); w.cases.concat(w.whatif).filter((x) => x.id !== "rival").forEach((x) => used.add(x.label)); }
  [["new", 1], ["renovate", 2], ["rebuild", 3], ["", 4], ["", 5], ["", 6]].forEach(([work, reserve]) => MONEYJS.money({ setup: 1000, build: 1000, stock: 1000, signs: 1000, rent: 1000, staff: 1, wage: 500, other: 100, once: [{ name: "", pesos: 1000 }], work, reserve }).lines.forEach((x) => used.add(x.label)));
  Object.values(MONEYJS.RUN).forEach((r) => { used.add(r[0]); used.add(r[0] + "s"); });
  const missing = [...used].filter((k) => /[a-z]/i.test(k) && !keys.has(k));
  // The names of the businesses, except the few that Filipinos use in English (car wash, internet cafe).
  Object.values(require("../js/location_idea.js").NOUN).filter((x) => / (?:or|and|that) /.test(x)).forEach((x) => used.add(x));
  c("every page sentence has a Filipino version", keys.size >= 140 && used.size >= 100 && missing.length === 0, missing.join(" | "));
  const hand = L("supabase/functions/report-order/handler.ts"), rules = L("supabase/functions/report-order/logic.ts"), forCustomer = hand.slice(hand.indexOf("async function createOrder("), hand.indexOf("async function webhook("));
  const answers = [...forCustomer.matchAll(/error: "([^"]+)"[^\n]*?\}, (\d+)\)/g)].filter((m) => m[2] !== "500" && !["Not found", "Unknown step"].includes(m[1])).map((m) => m[1])
    .concat([...rules.slice(rules.indexOf("export const ABROAD")).matchAll(/(?:ok: false, error: |ABROAD = )"([^"]+)"/g)].map((m) => m[1]));
  const english = answers.filter((x) => !keys.has(x));
  c("the order server's answers to a customer have a Filipino version too", answers.length >= 30 && english.length === 0, answers.length + ": " + english.join(" | "));
  c("the report itself stays in English, and the page says so in Filipino", keys.has("The report itself is in English.") && /lang\(\) === "fil" \? ' ' \+ E\("The report itself is in English\."\)/.test(page));

  c("design: site tokens only, no new colours beyond white and the water on the maps", /--lr-water: #D3E5EC/.test(css) && (css.match(/#[0-9a-fA-F]{3,8}\b/g) || []).every((h) => /^#(fff|A39A92|D3E5EC)$/i.test(h)), [...new Set(css.match(/#[0-9a-fA-F]{3,8}\b/g) || [])].join(" "));
  const motionAt = css.indexOf("@media (prefers-reduced-motion: no-preference)"), motion = css.slice(motionAt), still = css.slice(0, motionAt);
  c("design: the rings, the dial and the bars move only when motion is allowed", motionAt > 0 && /\.lr-ring-1 \{ transition/.test(motion) && /\.lr-dial-fill \{ transition/.test(motion) && /\.lr-bar i \{ transition/.test(motion) && !/animation:/.test(still) && !/animation:[^;]*infinite/.test(css) && /prefers-reduced-motion: reduce/.test(page));
  c("design: pictures carry the numbers (step bar, score dial, icons drawn in the page)", /class="lr-steps"/.test(page) && /class="lr-dial"/.test(page) && /var ICONS = \{/.test(page) && !/<img /.test(page));
  c("design: buttons and choices are at least 44 px", /\.lr \.lr-btn \{[^}]*min-height: 48px/.test(css) && /\.lr-chips span \{[^}]*min-height: 44px/.test(css) && /\.lr summary \{ min-height: 44px/.test(css));
  c("design: keyboard focus is visible", /\.lr a:focus-visible[^{]*\{ outline: 3px solid var\(--sf-accent\)/.test(css));
  c("nothing is loaded from another website", ![page, L("js/location_report_pdf.js"), L("js/location_scene.js"), L("js/location_money.js"), L("js/report_orders.js")].some((s) => /<script[^>]+src=["']https?:|cdn\.|unpkg|jsdelivr/.test(s)));
  c("the PDF and the spreadsheet use the site's own copies of their tools", /ESREALTY_PDF_LIB\.ensure\(\)/.test(L("js/location_report_pdf.js")) && /vendor\/qrcode\/qrcode\.min\.js/.test(L("js/location_report_pdf.js")) && /js\/xlsx_lite\.js/.test(L("js/location_report_pdf.js")));

  /* ---- back office ---- */
  c("Brokerage has a Report orders tab, fetched when opened", /\["report-orders", "Report orders"\]/.test(app) && /"report-orders": "brokerage\.view"/.test(app) && /loadScriptOnce\("js\/report_orders\.js\?v=\d+", "ESREALTY_REPORT_ORDERS"\)/.test(app));
  c("the bell note for a late order opens that tab", /'admin:report-orders'/.test(L("supabase/migrations/0024_report_orders.sql")));
  // How the report is laid out (skills report-data-presentation and report-page-design).
  const pdfSrc = L("js/location_report_pdf.js"), at = (t) => pdfSrc.indexOf(t);
  c("the page and the PDF take their section headings and names from one shared file", /IDEA\.heads\(r\)/.test(page) && /I\.heads\(r\)/.test(pdfSrc) && /IDEA\.title\(name\)/.test(page) && /I\.title\(n\)/.test(pdfSrc) && !/<h2>(Best businesses here|People and spending|The location)<\/h2>/.test(page) && !/heading\("(Best businesses here|People and spending|The location)"\)/.test(pdfSrc));
  c("the page has one table that compares every business, with a caption and row and column headings", /<table class="lr-table lr-cmp"><caption>/.test(page) && /<th scope="row"><div class="lr-cmp-name">/.test(page) && (page.match(/<caption>/g) || []).length >= 3 && /lr-cmp-top/.test(css));
  c("a money column carries its unit in the heading, not in every cell", /Spent<small>\\u20b1M a month<\/small>/.test(page) && /esc\(mil\(b\.spending_month\)\)/.test(page) && /"Spent a month, P million"/.test(pdfSrc) && /"Within 500 m \(P million\)"/.test(pdfSrc));
  c("in the PDF the findings come first; what the customer told us, the limits and the sources come last", at("section(Hd.biz") > 0 && at("section(Hd.biz") < at("section(Hd.people") && at("section(Hd.people") < at("section(Hd.place") && at("section(Hd.place") < at("section(Hd.next") && at("section(Hd.next") < at('section("About this report"') && at('section("About this report"') < at('sub("What you told us")') && at('sub("What you told us")') < at('sub("Limits of this report"') && at('sub("Limits of this report"') < at('sub("Where the figures come from"'));
  c("in the PDF the pictures of the spot come before the findings, demand and traffic after people, and money after the land", at('section("See the location"') > 0 && at('section("See the location"') < at("section(Hd.biz") && at("section(Hd.people") < at("sectionTable(D.head(dRows, nice)") && at("sectionTable(D.head(dRows, nice)") < at("sectionTable(S.trafficHead(r)") && at("sectionTable(S.trafficHead(r)") < at("section(Hd.place") && at("section(Hd.place") < at("bizAll.length) moneyPart();") && at("bizAll.length) moneyPart();") < at("section(Hd.next"));
  c("a PDF table is kept on one page when it can fit, and repeats its heading row when it cannot", /need\(total <= BODY && !\(o\.flow && y - total \* 0\.35 > FOOT \+ 8\) \? total : headH \+ 80 \+ \(o\.title \? 26 : 0\)\)/.test(pdfSrc) && /if \(o\.title\) sub\(o\.title\)/.test(pdfSrc) && /if \(y - h - pair < FOOT \+ 8\) \{ newPage\(\); head\(\); \}/.test(pdfSrc));
  c("a PDF headline asks for the height its table really has, two lines of headline included", /function sectionTable\(s, cols, rows, opt\) \{ section\(s, Math\.min\(BODY - 60, table\(cols, rows, opt, "height"\)\)\)/.test(pdfSrc) && (pdfSrc.match(/sectionTable\(/g) || []).length >= 5 && /wrap\(s, B, 15, W - 2 \* M\)\.length - 1/.test(pdfSrc) && !/section\([^;\n]*\.length \* 2\d\)\);/.test(pdfSrc));
  c("the last row of a PDF table never goes to a new page alone, and the papers heading stays with its table", /var pair = ri && ri === rows\.length - 2 \? rowH\(rows\[ri \+ 1\]\) : 0;/.test(pdfSrc) && /section\("Papers to get before you spend", Math\.min\(BODY - 60, table\(papers\[0\], papers\[1\], papers\[2\], "height"\)\)\)/.test(pdfSrc));
  c("the road check never leaves the last pin's answer up, tries again after a failed load, and is asked again before payment", /if \(!wayPics\[W\.tile\(lat, lon\)\.name\]\) paintWay\(\);/.test(page) && /function \(e\) \{ delete wayPics\[name\]; throw e; \}/.test(page) && /\[data-lr-waynote\], \[data-lr-way\]"\) && !form\.way\) checkWay\(\)/.test(page));
  c("the first PDF page closes with the compare table, whole or its top rows", /compare\(Math\.min\(fits, 5, bizAll\.length - 1\)\)/.test(pdfSrc) && /All " \+ bizAll\.length \+ " businesses checked are compared on the next page\./.test(pdfSrc));
  c("a reason that is a plain fact is not marked with a tick, on the page or in the PDF", /REASON_ICON\[x\.topic\]/.test(page) && /if \(x\.topic\) page\.drawCircle/.test(pdfSrc) && sample.verdict.reasons.every((x) => ["rivals", "people", "spending", "access"].indexOf(x.topic) !== -1));
  c("each score part shows its number beside its bar", /bar\(pct\(s\.points, s\.max \|\| 1\)\) \+ '<span><b>' \+ esc\(s\.points\) \+ '<\/b> of '/.test(page));
  // The shops nearby and the check before payment.
  const oq = { shops: [{ id: "aaaaaaa2", name: "Two", state: "closed" }], quick_report: { businesses: [{ name: "bakery", rivals: [{ id: "aaaaaaa1", name: "One", km: 0.1, at: "1,1" }, { id: "aaaaaaa2", name: "Two", km: 0.3, at: "2,2" }, { id: "aaaaaaa4", name: "Four", km: 0.05, at: "5,5" }, { name: "No id", km: 0.2, at: "3,3" }] }, { name: "gym", asked: true, gone: [{ id: "aaaaaaa3", name: "Three", km: 0.4, at: "4,4", by: "us" }], rivals: [{ id: "aaaaaaa1", name: "One", km: 0.1, at: "1,1" }] }] } };
  const look = RO.shopsToCheck(oq, [{ id: "aaaaaaa3", state: "closed", on: "2026-12-20" }]);
  c("the office's list starts with the shops the customer named, then those of their business, each once, with what was found before", look.map((x) => x.id).join() === "aaaaaaa2,aaaaaaa1,aaaaaaa3,aaaaaaa4" && look[0].said === "closed" && look[2].state === "closed" && look[2].on === "2026-12-20" && RO.shopsToCheck({}, []).length === 0, JSON.stringify(look));
  c("the report maker's file carries the shops and the checks", JSON.parse(JSON.stringify(RO.makerFile({ ...oq, order_no: "LR-ABCDEFGH" }, [{ id: "aaaaaaa3" }]))).checks.length === 1 && /order\.json/.test(RO.makerFile(oq, []).steps.join()));
  c("the office is told that Google Maps and Facebook are for looking only", /for looking only: do not copy their text, photos or ratings into the report/.test(L("js/report_orders.js")));
  c("the PDF lists the competitors to tick on the visit, and the spreadsheet has their status", /sub\("Are these still open\? "/.test(pdfSrc) && /"Km", "Status", "Rating"/.test(pdfSrc));
  c("the monthly job renews the shops and the list of areas with the free numbers", /tools\/location\/sure\.py data\/location-snapshot\/sure\.json/.test(L(".github/workflows/location-snapshot.yml")) && /shops\(A, /.test(L("tools/location/snapshot.py")));
  c("only a Super Admin is shown the switch", /if \(!opts\.superAdmin\) return/.test(L("js/report_orders.js")) && /superAdmin: roleIs\("super-admin"\)/.test(app));
  c("the switch cannot be turned on without the PayMongo key and webhook secret", /s\.value\.enabled && !\(list && list\.payments_ready && list\.webhook_ready\)/.test(L("js/report_orders.js")));
  c("the browser test of the bad days runs on desktop and phone in CI", /-Test location_report_bad_days_e2e \|\|/.test(L(".github/workflows/tests.yml")) && /-Test location_report_bad_days_e2e -Mobile/.test(L(".github/workflows/tests.yml")));
  c("the browser test runs on desktop and phone in CI", /tests\/run_all\.ps1 -Test location_report_e2e \|\|/.test(L(".github/workflows/tests.yml")) && /-Test location_report_e2e -Mobile/.test(L(".github/workflows/tests.yml")));
  c("the cache version was bumped for this release", /const VERSION = "esrealty-pages-v([89]\d|\d{3,})";/.test(L("sw.js")));
  c("the function has its README with the release order", /## Release order/.test(L("supabase/functions/report-order/README.md")) && /Not confirmed without a PayMongo key/.test(L("supabase/functions/report-order/README.md")));

  const ok = checks.every((x) => x.ok) && checks.length >= 35;
  console.log("\n[paid_location_report_node] " + checks.length + " checks");
  checks.forEach((x) => console.log("  [" + (x.ok ? "PASS" : "FAIL") + "] " + x.name + (x.ok ? "" : "  " + x.detail)));
  console.log(ok ? "ALL PASS" : "FAILURES PRESENT");
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
