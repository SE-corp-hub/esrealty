/* report-order (paid Location Business Report): runs the real handler from
 * supabase/functions/report-order/handler.ts against a pretend database and a pretend PayMongo,
 * so the money rules are proved without Supabase, Deno or a network:
 *   - the price comes from the server, never from the browser
 *   - only PayMongo's signed message marks an order paid, once
 *   - a late payment reopens an expired order
 *   - customer calls need the private link code; staff calls need a staff sign-in
 * Node 22.18+ loads the .ts files directly (type stripping). */
const FS = require("fs");
const PATH = require("path");
const CRYPTO = require("crypto");
const { pathToFileURL } = require("url");

const ROOT = PATH.join(__dirname, "..");
const L = (p) => FS.readFileSync(PATH.join(ROOT, p), "utf8");
const checks = [];
const c = (name, ok, detail) => checks.push({ name, ok: !!ok, detail: detail || "" });

/* ---- A pretend Supabase: just the calls the handler makes ---- */
function fakeDb() {
  const t = { report_orders: [], report_events: [], report_funnel_daily: [], site_settings: [], profiles: [], crm_leads: [], notifications: [], report_shop_checks: [], rate: {} };
  const UNIQUE = { report_orders: ["order_no", "idempotency_key", "paymongo_payment_id"], report_events: ["event_key"] };
  const field = (row, col) => col.indexOf("->>") !== -1 ? (row[col.split("->>")[0]] || {})[col.split("->>")[1]] : row[col];
  function q(table) {
    const s = { filters: [], op: "select", payload: null, limitN: null, orderBy: null, head: false, wantCount: false, returning: false };
    const api = {
      select(cols, opts) { if (s.op === "select") { s.head = !!(opts && opts.head); s.wantCount = !!(opts && opts.count); } else s.returning = true; return api; },
      insert(row) { s.op = "insert"; s.payload = row; return api; },
      update(patch) { s.op = "update"; s.payload = patch; return api; },
      eq(col, v) { s.filters.push((r) => field(r, col) === v); return api; },
      in(col, list) { s.filters.push((r) => list.indexOf(field(r, col)) !== -1); return api; },
      gte(col, v) { s.filters.push((r) => field(r, col) != null && field(r, col) >= v); return api; },
      lte(col, v) { s.filters.push((r) => field(r, col) != null && field(r, col) <= v); return api; },
      upsert(rows) { s.op = "upsert"; s.payload = rows; return api; },
      lt(col, v) { s.filters.push((r) => field(r, col) != null && field(r, col) < v); return api; },
      is(col, v) { s.filters.push((r) => (field(r, col) == null ? null : field(r, col)) === v); return api; },
      order(col, o) { s.orderBy = [col, !(o && o.ascending === false)]; return api; },
      limit(n) { s.limitN = n; return api; },
      maybeSingle() { return run().then((r) => ({ data: r.data && r.data.length ? r.data[0] : null, error: r.error })); },
      then(res, rej) { return run().then(res, rej); },
    };
    async function run() {
      const rows = t[table];
      if (s.op === "upsert") { for (const x of s.payload) { const had = rows.find((r) => r.id === x.id); if (had) Object.assign(had, x); else rows.push(Object.assign({}, x)); } return { data: null, error: null }; }
      if (s.op === "insert") {
        const row = Object.assign({}, s.payload);
        for (const u of UNIQUE[table] || []) if (row[u] != null && rows.some((r) => r[u] === row[u])) return { data: null, error: { code: "23505", message: "duplicate key " + u } };
        if (table === "report_orders") {
          for (const k of ["status", "pin_changes", "report_version", "facts", "asks"]) if (row[k] === undefined) row[k] = { status: "awaiting_payment", pin_changes: 0, report_version: 0, facts: {}, asks: [] }[k];
          row.created_at = row.created_at || new Date().toISOString();
        }
        if (table === "report_events") row.created_at = new Date().toISOString();
        rows.push(row);
        return { data: [Object.assign({}, row)], error: null };
      }
      const hit = rows.filter((r) => s.filters.every((f) => f(r)));
      if (s.op === "update") {
        for (const u of UNIQUE[table] || []) if (s.payload[u] != null && rows.some((r) => r[u] === s.payload[u] && hit.indexOf(r) === -1)) return { data: null, error: { code: "23505", message: "duplicate key " + u } };
        hit.forEach((r) => Object.assign(r, s.payload));
        return { data: hit.map((r) => Object.assign({}, r)), error: null };
      }
      if (s.head) return { data: null, count: hit.length, error: null };
      let out = hit.map((r) => Object.assign({}, r));
      if (s.orderBy) out.sort((a, b) => (a[s.orderBy[0]] > b[s.orderBy[0]] ? 1 : -1) * (s.orderBy[1] ? 1 : -1));
      if (s.limitN != null) out = out.slice(0, s.limitN);
      return { data: out, count: s.wantCount ? hit.length : undefined, error: null };
    }
    return api;
  }
  const client = {
    tables: t,
    from: (table) => q(table),
    async rpc(name, args) {
      if (name === "consume_listing_inquiry_rate_limit") { const k = args.p_request_key_hash; t.rate[k] = (t.rate[k] || 0) + 1; return { data: t.rate[k] <= args.p_limit, error: null }; }
      if (name === "report_funnel_hit") { const row = t.report_funnel_daily.find((r) => r.step === args.p_step); if (row) row.n++; else t.report_funnel_daily.push({ day: "today", step: args.p_step, n: 1 }); return { data: null, error: null }; }
      if (name === "report_notify_staff") { t.notifications.push({ title: args.p_title, body: args.p_body }); return { data: 1, error: null }; }
      if (name === "report_shops_near") return { data: t.report_shop_checks.filter((x) => Math.abs(x.lat - args.p_lat) <= 0.012 && Math.abs(x.lon - args.p_lon) <= 0.0125).map((x) => ({ id: x.id, name: x.name, state: x.state, on: x.checked_on })), error: null };
      if (name === "report_quick_again") { const o = t.report_orders.find((x) => x.id === args.p_id); o.quick_agains = (o.quick_agains || 0) + 1; if (o.quick_agains > 3) return { data: false, error: null }; o.quick_again = !!o.quick_report; o.quick_note = null; return { data: true, error: null }; }
      if (name === "report_looks_today") return { data: t.report_orders.filter((x) => x.look_asked_at).length, error: null };
      if (name === "agent_page_lookup") return { data: null, error: null };
      return { data: null, error: { message: "unknown rpc " + name } };
    },
    auth: { async getUser(token) { return token === "aaa.staff.zzz" ? { data: { user: { id: "staff-1" } }, error: null } : token === "aaa.buyer.zzz" ? { data: { user: { id: "buyer-1" } }, error: null } : { data: { user: null }, error: { message: "bad token" } }; } },
  };
  t.profiles.push({ id: "staff-1", role: "super-admin", registration_status: "approved", created_at: "2026-01-01", full_name: "Admin" });
  t.profiles.push({ id: "buyer-1", role: "buyer", registration_status: "approved", created_at: "2026-01-02", full_name: "Buyer" });
  return client;
}

/* ---- A pretend PayMongo, Resend and Semaphore ---- */
/* The areas a report can be ordered for: a wide block around Bauan in Durungao, and one spot of Lipa. */
const AREAS = { v: 1, lat0: 4, lon0: 116, step: 0.0025, towns: [["Batangas", "Bauan", [["Durungao", 13.826, 121.003, Array.from({ length: 200 }, (_, i) => [3850 + i, 1900, 250]).flat()]]], ["Batangas", "Lipa City", [["Sico", 13.94125, 121.23125, [3976, 2160, 40]]]]] };
function fakeNet() {
  const calls = [];
  // `asked`: what PayMongo answers when the server asks about a checkout ("down" when it cannot be reached).
  const net = { calls, areas: AREAS, failCheckout: false, methodsRefused: false, asked: { reference: "", payments: [] }, refuseRefund: "", noNotices: false };
  net.fetch = async (url, init) => {
    const body = init && init.body ? JSON.parse(init.body) : null;
    calls.push({ url: String(url), method: (init && init.method) || "GET", body, auth: init && init.headers && init.headers.Authorization });
    const reply = (status, obj) => new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json" } });
    if (url === "https://site.test/data/location-snapshot/sure.json") { calls.pop(); return net.areas ? reply(200, net.areas) : reply(503, {}); }
    if (/checkout_sessions\/[^/]+\/expire$/.test(url)) return reply(200, { data: { id: "cs_x" } });
    if (/checkout_sessions\/[^/]+$/.test(url)) return net.asked === "down" ? reply(500, {}) : reply(200, { data: { id: "cs_asked", type: "checkout_session", attributes: { reference_number: net.asked.reference, payments: net.asked.payments } } });
    if (/refunds$/.test(url) && net.refuseRefund) return reply(400, { errors: [{ code: net.refuseRefund }] });
    if (/refunds-api\.paymongo\.com/.test(url)) return reply(200, { data: { id: "ref_qr", attributes: { status: "pending", transfer_link: "https://transfer.paymongo.com/abc" } } });
    if (/\/v2\/checkout_sessions$/.test(url)) {
      if (net.failCheckout) return reply(500, { errors: [{ detail: "down" }] });
      if (net.methodsRefused && body.data.attributes.payment_method_types.length > 1) return reply(400, { errors: [{ detail: "payment_method_types is not allowed" }] });
      return reply(200, { data: { id: "cs_" + calls.length, type: "checkout_session", attributes: { checkout_url: "https://checkout.paymongo.com/cs_" + calls.length } } });
    }
    if (/\/v1\/refunds$/.test(url)) return reply(200, { data: { id: "ref_1", attributes: { status: "pending" } } });
    if (/resend\.com/.test(url) || /semaphore/.test(url)) return reply(200, { id: "msg" });
    if (/api\.github\.com\/repos\/.+\/dispatches$/.test(url)) return new Response(null, { status: 204 });
    return reply(404, {});
  };
  return net;
}

const WEBHOOK_SECRET = "whsk_test_secret";
function signed(bodyText, opts) {
  const o = opts || {};
  const t = String(o.t || Math.floor(Date.now() / 1000));
  const sig = CRYPTO.createHmac("sha256", o.secret || WEBHOOK_SECRET).update(t + "." + bodyText).digest("hex");
  return "t=" + t + ",te=" + (o.live ? "" : sig) + ",li=" + (o.live ? sig : "");
}
function paidEvent(orderNo, paymentId, amount) {
  return JSON.stringify({ data: { id: "evt_1", type: "event", attributes: { type: "checkout_session.payment.paid", livemode: false, data: { id: "cs_paid", type: "checkout_session", attributes: { reference_number: orderNo, payments: [{ id: paymentId, type: "payment", attributes: { amount: amount, status: "paid", source: { type: "gcash" } } }] } } } } });
}

const GOOD_ORDER = { lat: 13.826, lon: 121.003, place: { town: "Bauan", barangay: "Durungao", province: "Batangas" }, goal: { mode: "best" }, lot: { area: "300" }, contact: { email: "Ana@X.ph" }, consent: true, lang: "en", price_centavos: 100, price: 1, amount: 1 };

function goodReport(orderNo) {
  return {
    v: 1,
    about: { order_no: orderNo, made_on: "2026-12-26", map_release: "2026-11-19.0", census_year: 2024, sources: [{ name: "Overture Maps", date: "2026-11-19" }] },
    place: { lat: 13.826, lon: 121.003, barangay: "Durungao", town: "Bauan", province: "Batangas", region: "Calabarzon" },
    verdict: {
      sentence: "A small grocery with water refilling is the best-backed business here, with 12,828 people within 2 km and no water refilling station on the map.",
      reasons: [{ text: "About 29,000 people live within 3 km.", number: 29276 }, { text: "No pharmacy is mapped within 2 km; similar places have 0.6.", number: 0 }, { text: "Households here spend about P2.5 million a month on groceries within 1 km.", number: 2500000 }],
      confidence: "medium", confidence_why: "Map coverage is 204 places against 274 at similar spots.",
      score: 62, score_parts: [{ name: "People", points: 18, max: 25 }, { name: "Gap", points: 20, max: 25 }, { name: "Access", points: 12, max: 25 }, { name: "Data strength", points: 12, max: 25 }],
      ideas: [],
    },
    businesses: [{ name: "water refilling", kind: "neighbourhood", radius_km: 1, here: 0, usual: 0.7, spending_month: 2500000, note: "The nearest one is 2.9 km away." }],
    people: { rings: [{ km: 1, low: 1300, mid: 1468, high: 9100 }, { km: 0.5, low: 400, mid: 460, high: 520 }], roof_check: { roofs: 2274, people_from_roofs: 9100, people_on_map: 1468 } },
    location: { land_cover: [{ name: "trees", pct_1km: 53 }], slope_pct: 6.5, height_m: 121, buildings_1km: 2378, notes: ["The nearest road is 311 m away."] },
    checks: { avoid: ["A private pool: 239 already stand within 10 km."], land_facts: ["The slope is gentle."], visit_checklist: ["Count the shops within 500 m."], limits: ["This is a data report. It is not an appraisal, a feasibility study or legal advice."], next_step: "Visit the site on a weekday and a Sunday." },
    numbers: [1468, 12828, 29276, 138075, 465799, 204, 274, 0.6, 0.7, 2.9, 239, 311, 2274, 9100, 2500000, 53, 121, 2378],
  };
}

(async () => {
  const mod = await import(pathToFileURL(PATH.join(ROOT, "supabase/functions/report-order/handler.ts")).href);
  const logic = await import(pathToFileURL(PATH.join(ROOT, "supabase/functions/report-order/logic.ts")).href);
  const realFetch = globalThis.fetch;

  function setup(envExtra) {
    const db = fakeDb();
    const net = fakeNet();
    globalThis.fetch = net.fetch;
    const env = Object.assign({ SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "service-role-key-0123456789abcdef0123456789abcdef", PAYMONGO_SECRET_KEY: "sk_test_abc", PAYMONGO_WEBHOOK_SECRET: WEBHOOK_SECRET, SITE_URL: "https://site.test" }, envExtra || {});
    const handler = mod.makeHandler({ createClient: () => db, env: (k) => env[k] });
    let ipN = 0;
    const call = async (method, path, body, headers) => {
      const h = Object.assign({ "content-type": "application/json", "cf-connecting-ip": "10.0.0." + (headers && headers.ip ? headers.ip : ipN) }, headers || {});
      delete h.ip;
      const res = await handler(new Request("https://x.supabase.co/functions/v1/report-order" + path, { method, headers: h, body: body == null ? undefined : (typeof body === "string" ? body : JSON.stringify(body)) }));
      let j = null; try { j = await res.json(); } catch (_e) { /* none */ }
      return { status: res.status, body: j };
    };
    const on = (extra) => db.tables.site_settings.push({ key: "locationReport", value: Object.assign({ enabled: true, priceCentavos: 99900, dailyCap: 5, homePriceCentavos: (extra && extra.priceCentavos) || 99900, homeLightPriceCentavos: (extra && extra.lightPriceCentavos) || 49900 }, extra || {}), is_public: true }); // one price everywhere, so that what is not about Batangas (9d) reads the same
    return { db, net, call, on };
  }

  /* The list of areas comes from the site. It may not answer */
  {
    const down = setup(); down.on(); down.net.areas = null;
    const there = await down.call("POST", "/orders", { ...GOOD_ORDER, lat: 16.41, lon: 120.59 });
    c("when the list cannot be read, the page's own check has to do and the order goes on", there.status === 201 && down.db.tables.report_orders[0].place.town === "Bauan", JSON.stringify(there));
    down.net.areas = AREAS;
    c("and it is read again for the next order", (await down.call("POST", "/orders", { ...GOOD_ORDER, lat: 16.41, lon: 120.59 }, { ip: "9" })).status === 400);
  }

  /* 0. The browser key of the live Google list goes to a customer with a report, and to nobody else */
  {
    const KEY = "AIza" + "k".repeat(35), warned = [], realWarn = console.warn;
    const seenWith = async (key, status) => {
      const { call, on, db } = setup({ GOOGLE_MAPS_BROWSER_KEY: key }); on();
      const made = await call("POST", "/orders", GOOD_ORDER), row = db.tables.report_orders[0];
      if (status) { row.status = status; row[status === "ready" ? "report" : "quick_report"] = goodReport(row.order_no); row.paid_at = new Date().toISOString(); }
      const cfg = await call("GET", "/config"), got = await call("GET", "/orders/" + made.body.order_no, null, { "x-report-code": made.body.code });
      return { key: got.body.google_key, status: got.body.status, cfg: JSON.stringify(cfg.body) + JSON.stringify(made.body) };
    };
    const early = await seenWith(KEY), quick = await seenWith(KEY, "paid"), full = await seenWith(" " + KEY + "\n", "ready");
    c("the Google key comes with the quick and the final report, never before one", early.key === null && early.status === "awaiting_payment" && quick.key === KEY && full.key === KEY, JSON.stringify([early.key, quick.key, full.key]));
    c("the public settings and a new order never hold it", ![early, quick, full].some((x) => x.cfg.includes(KEY)));
    console.warn = (x) => warned.push(String(x));
    const desk = setup({ GOOGLE_MAPS_BROWSER_KEY: KEY }), queue = (who) => desk.call("GET", "/admin/orders", null, who && { Authorization: "Bearer aaa." + who + ".zzz" });
    const [nobody, buyer, worker] = [await queue(), await queue("buyer"), await queue("staff")];
    c("staff get the key with the queue, to try the list without an order; nobody else does", worker.body.google_key === KEY && !JSON.stringify([nobody.body, buyer.body]).includes(KEY), JSON.stringify([nobody.status, buyer.status, worker.status]));
    const wrong = await seenWith("sk_live_" + "s".repeat(30), "ready"); console.warn = realWarn;
    c("a secret pasted in its place is never sent to a browser, nor written in the log", wrong.key === null && !wrong.cfg.includes("sk_live") && warned.length >= 1 && !warned.join().includes("sk_live"), warned.join());
  }

  /* 1. Switch, config, validation */
  {
    const { call, on, db, net } = setup();
    let r = await call("GET", "/config");
    c("config: off until the owner switches it on", r.status === 200 && r.body.enabled === false && r.body.price_centavos === 99900);
    r = await call("POST", "/orders", GOOD_ORDER);
    c("orders are refused while the page is off", r.status === 403, JSON.stringify(r));
    r = await call("POST", "/orders", GOOD_ORDER, { Authorization: "Bearer aaa.staff.zzz" });
    c("staff can place a test order while the page is off", r.status === 201 && /^LR-/.test(r.body.order_no), JSON.stringify(r));
    r = await call("POST", "/orders", GOOD_ORDER, { Authorization: "Bearer aaa.buyer.zzz" });
    c("an ordinary signed-in account cannot", r.status === 403);
    on();
    r = await call("GET", "/config");
    c("config: on, with a ready-by time and the notice version", r.body.enabled === true && !!r.body.ready_by && Date.parse(r.body.pay_by) > Date.now() && Date.parse(r.body.pay_by) < Date.now() + 864e5 && r.body.notice_version === logic.PRIVACY_NOTICE_VERSION);
    for (const [name, patch, re] of [["a pin outside the Philippines", { lat: 35.6, lon: 139.7 }, /Philippines/], ["no consent", { consent: false }, /privacy/], ["no contact", { contact: {} }, /email or a mobile/], ["a bad email", { contact: { email: "nope" } }, /email/], ["an idea check with no idea", { goal: { mode: "idea", ideas: [] } }, /idea/]]) {
      r = await call("POST", "/orders", Object.assign({}, GOOD_ORDER, patch));
      c("order refused: " + name, r.status === 400 && re.test(r.body.error), JSON.stringify(r));
    }
    r = await call("POST", "/orders", "x".repeat(30000));
    c("an oversized body is refused", r.status === 413, String(r.status));
    r = await call("POST", "", {});
    c("a bare call answers 400 (health check)", r.status === 400);
    r = await call("DELETE", "/orders");
    c("other methods are refused", r.status === 405);

    /* 2. A good order */
    net.calls.length = 0;
    r = await call("POST", "/orders", GOOD_ORDER, { "idempotency-key": "k-1" });
    const order = db.tables.report_orders.find((o) => o.order_no === r.body.order_no);
    const sent = net.calls.find((x) => /checkout_sessions$/.test(x.url));
    c("a good order is saved and returns the checkout address and link code", r.status === 201 && /^https:\/\/checkout\.paymongo\.com\//.test(r.body.checkout_url) && logic.isLinkCode(r.body.code) && !!order, JSON.stringify(r));
    c("the price is the server's: an amount sent by the browser is ignored", order.price_centavos === 99900 && sent.body.data.attributes.line_items[0].amount === 99900);
    c("PayMongo gets the order number as its reference and the secret key as Basic sign-in", sent.body.data.attributes.reference_number === order.order_no && sent.auth === "Basic " + Buffer.from("sk_test_abc:").toString("base64"));
    c("the success address carries the private link", sent.body.data.attributes.success_url === "https://site.test/?lr=" + order.order_no + "." + r.body.code);
    c("only the scrambled link code is stored", order.link_hash === CRYPTO.createHash("sha256").update(r.body.code).digest("hex") && JSON.stringify(order).indexOf(r.body.code) === -1);
    c("consent is stored with its time and the notice version", !!order.consent_at && order.notice_version === logic.PRIVACY_NOTICE_VERSION && order.contact_email === "ana@x.ph");
    const again = await call("POST", "/orders", GOOD_ORDER, { "idempotency-key": "k-1" });
    c("a retried submit returns the same order", again.body.order_no === order.order_no && db.tables.report_orders.filter((o) => o.idempotency_key === "k-1").length === 1);
    const code = r.body.code, no = order.order_no;

    /* 2b. Answers changed before the payment page opened; the notes that were read; the number */
    net.failCheckout = true;
    const failed = await call("POST", "/orders", { ...GOOD_ORDER, contact: { phone: "0917 555 0101" }, noted: ["pin", "map", "<script>"] }, { "idempotency-key": "k-retry", ip: "81" });
    net.failCheckout = false;
    const later = await call("POST", "/orders", { ...GOOD_ORDER, lat: 13.9, contact: { phone: "0917 555 0101" }, goal: { mode: "idea", ideas: ["Bakery"] } }, { "idempotency-key": "k-retry", ip: "81" }), retried = db.tables.report_orders.filter((o) => o.idempotency_key === "k-retry");
    c("answers changed before paying replace the old ones on the same order", failed.status >= 500 && later.status === 201 && retried.length === 1 && retried[0].lat === 13.9 && retried[0].goal.ideas[0] === "Bakery", failed.status + " " + JSON.stringify(later));
    c("the notes the customer read are kept with the order, by their short names", (db.tables.report_events.find((e) => e.kind === "created" && e.order_id === retried[0].id) || { detail: {} }).detail.noted.join() === "pin,map");
    c("a landline, which cannot receive the link, is refused with an example", (await call("POST", "/orders", { ...GOOD_ORDER, contact: { phone: "043 723 1234" } }, { ip: "82" })).body.error.indexOf("0917 123 4567") !== -1);
    const orders = db.tables.report_orders.length, far = await call("POST", "/orders", { ...GOOD_ORDER, lat: 16.41, lon: 120.59 }, { ip: "82" });
    c("a pin where we are not sure is refused, and nothing is saved", far.status === 400 && /do not cover this spot/.test(far.body.error) && db.tables.report_orders.length === orders, JSON.stringify(far));
    const own = await call("POST", "/orders", { ...GOOD_ORDER, lat: 13.9412, lon: 121.4312, place: { barangay: "Makati", town: "Ayala", province: "X", label: "Y" }, contact: { email: "b@x.ph" } }, { ip: "82" }), bought = db.tables.report_orders.find((o) => o.order_no === own.body.order_no);
    c("the place of an order is named by the list, not by what was sent", own.status === 201 && JSON.stringify(bought.place) === JSON.stringify({ barangay: "Sico", town: "Lipa City", province: "Batangas" }), JSON.stringify(bought && bought.place));

    /* 3. The private link */
    r = await call("GET", "/orders/" + no);
    c("an order without its link code is not found", r.status === 404);
    r = await call("GET", "/orders/" + no, null, { "x-report-code": code.slice(0, -1) + (code.slice(-1) === "A" ? "B" : "A") });
    c("a wrong link code is not found", r.status === 404);
    r = await call("GET", "/orders/" + no, null, { "x-report-code": code });
    c("the right link code shows the status and no contact details", r.status === 200 && r.body.status === "awaiting_payment" && JSON.stringify(r.body).indexOf("ana@x.ph") === -1 && r.body.report === null, JSON.stringify(r.body));

    /* 4. Only the signed webhook marks it paid */
    r = await call("POST", "/orders/" + no + "/facts", { facts: { rent: "15000" }, status: "paid" }, { "x-report-code": code });
    c("a browser call cannot change the status", order.status === "awaiting_payment" && order.facts.rent === "15000");
    let ev = paidEvent(no, "pay_1", 99900);
    r = await call("POST", "/webhook/paymongo", ev, { "paymongo-signature": "t=1,te=bad,li=" });
    c("webhook: an unsigned message is refused", r.status === 401 && order.status === "awaiting_payment");
    r = await call("POST", "/webhook/paymongo", ev, { "paymongo-signature": signed(ev, { secret: "other" }) });
    c("webhook: a wrong signature is refused", r.status === 401 && order.status === "awaiting_payment");
    r = await call("POST", "/webhook/paymongo", ev, { "paymongo-signature": signed(ev, { t: Math.floor(Date.now() / 1000) - 8 * 86400 }) });
    c("webhook: a message older than a week is refused", r.status === 401 && order.status === "awaiting_payment");
    const short = paidEvent(no, "pay_short", 100);
    r = await call("POST", "/webhook/paymongo", short, { "paymongo-signature": signed(short) });
    c("webhook: a payment below the price does not mark the order paid", r.status === 200 && order.status === "awaiting_payment" && db.tables.notifications.some((n) => /below the price/.test(n.title)));
    r = await call("POST", "/webhook/paymongo", ev, { "paymongo-signature": signed(ev) });
    c("webhook: the signed message marks the order paid with a ready-by time", r.status === 200 && order.status === "paid" && order.paymongo_payment_id === "pay_1" && order.payment_method === "gcash" && !!order.ready_by, JSON.stringify(order));
    r = await call("GET", "/orders/" + no, null, { "x-report-code": code });
    c("quick: a paid order is told its quick report is coming, and none is shown yet", r.body.quick === null && r.body.quick_coming === true);
    c("quick: without the token nothing is sent to GitHub (the job's own schedule picks the order up)", !net.calls.some((x) => /api\.github\.com/.test(x.url)));
    const quickOne = goodReport(no); quickOne.about.quick = true; quickOne.about.quick_notes = ["Left out because they need a bigger lot: private pool or resort."];
    order.quick_report = quickOne; order.quick_at = new Date().toISOString();
    r = await call("GET", "/orders/" + no, null, { "x-report-code": code });
    c("quick: once the job saves it the customer reads it, while the order still waits for the checked report", r.body.status === "paid" && r.body.report === null && !!r.body.quick && r.body.quick.about.quick === true && r.body.quick_coming === false);
    c("the Google list: without its key the page gets none", r.body.google_key === null);
    /* 4b. The shops nearby: what the customer says is saved and counted again */
    const SHOP = { id: "1de5a404", name: "Ka Idro's Bakery", state: "closed" };
    r = await call("POST", "/orders/" + no + "/shops", { shops: [SHOP] });
    c("shops: a call without the link code is not found", r.status === 404);
    r = await call("POST", "/orders/" + no + "/shops", { shops: [{ id: "zz", name: "x", state: "closed" }, "junk"] }, { "x-report-code": code });
    c("shops: an answer that names no shop of the map is refused", r.status === 400);
    r = await call("POST", "/orders/" + no + "/shops", { shops: [SHOP, { name: "Aling Nena", state: "new", kind: "bakery" }] }, { "x-report-code": code });
    c("shops: a closed one and a missing one are saved, and the quick report is counted again", r.status === 200 && r.body.again === true && order.shops.length === 2 && order.quick_again === true && db.tables.report_events.some((e) => e.kind === "shops_told" && e.detail.closed === 1 && e.detail.missing === 1), JSON.stringify(r.body));
    r = await call("GET", "/orders/" + no, null, { "x-report-code": code });
    c("shops: the customer sees that it is being counted again and still reads the first one", r.body.quick_again === true && !!r.body.quick && r.body.quick_coming === false && r.body.shops.length === 2);
    r = await call("POST", "/orders/" + no + "/shops", { shops: [{ ...SHOP, state: "open" }] }, { "x-report-code": code });
    c("shops: a later answer about the same shop replaces the earlier one", order.shops.length === 2 && order.shops.find((x) => x.id === SHOP.id).state === "open");
    order.quick_again = false;
    const staff0 = { Authorization: "Bearer aaa.staff.zzz" };
    r = await call("POST", "/admin/orders/" + order.id + "/shops", { checks: [{ ...SHOP, at: "120,-150", how: "visit" }] });
    c("shops: only staff may save a check", r.status === 401 && !db.tables.report_shop_checks.length);
    r = await call("POST", "/admin/orders/" + order.id + "/shops", { checks: [{ ...SHOP }, { name: "No id", state: "closed", at: "1,1" }] }, staff0);
    c("shops: a check needs the shop's id and its place", r.status === 400);
    r = await call("POST", "/admin/orders/" + order.id + "/shops", { checks: [{ ...SHOP, at: "120,-150", how: "smoke signals" }] }, staff0);
    const kept = db.tables.report_shop_checks[0] || {}, away = Math.hypot((kept.lat - 13.826) * 111000, (kept.lon - 121.003) * 108100);
    c("shops: the office's check is kept with its place, day and person, and the order is counted again", r.status === 200 && r.body.saved === 1 && r.body.again === true && kept.state === "closed" && kept.how === "visit" && kept.checked_by === "staff-1" && /^\d{4}-\d{2}-\d{2}$/.test(kept.checked_on) && Math.abs(away - Math.hypot(120, 150)) < 3, JSON.stringify(kept));
    r = await call("GET", "/admin/orders/" + order.id, null, staff0);
    c("shops: the next order nearby starts from it", r.body.checks.length === 1 && r.body.checks[0].id === SHOP.id && r.body.checks[0].state === "closed");
    order.quick_again = false;

    /* 4c. The same report is never paid twice by accident */
    r = await call("POST", "/orders", { ...GOOD_ORDER, lat: 13.8261 }, { "idempotency-key": "k-twice", ip: "91" });
    c("twice: the same person, spot and question is asked first", r.status === 409 && r.body.twice === true && !db.tables.report_orders.some((o) => o.idempotency_key === "k-twice"), JSON.stringify(r));
    r = await call("POST", "/orders", { ...GOOD_ORDER, contact: { email: "ben@x.ph" } }, { "idempotency-key": "k-other", ip: "92" });
    const stranger = r.status;
    r = await call("POST", "/orders", { ...GOOD_ORDER, goal: { mode: "idea", ideas: ["Bakery"] } }, { "idempotency-key": "k-idea", ip: "93" });
    c("twice: another person, or another question, is a new order", stranger === 201 && r.status === 201);
    r = await call("POST", "/orders", { ...GOOD_ORDER, again: true }, { "idempotency-key": "k-again", ip: "94" });
    c("twice: and the customer may still buy it again", r.status === 201);
    const paidCount = () => (db.tables.report_funnel_daily.find((x) => x.step === "paid") || {}).n;
    r = await call("POST", "/webhook/paymongo", ev, { "paymongo-signature": signed(ev) });
    c("webhook: the same message twice changes nothing", r.status === 200 && r.body.repeated === true && paidCount() === 1 && db.tables.report_events.filter((e) => e.kind === "paid").length === 1);
    const second = paidEvent(no, "pay_2", 99900);
    r = await call("POST", "/webhook/paymongo", second, { "paymongo-signature": signed(second) });
    c("webhook: a second payment is flagged for a refund, not counted", order.paymongo_payment_id === "pay_1" && paidCount() === 1 && db.tables.notifications.some((n) => /Second payment/.test(n.title)));
    c("staff are told about the new paid order", db.tables.notifications.some((n) => /New paid location report/.test(n.title)));

    /* 5. Staff queue, publish, guard */
    r = await call("GET", "/admin/orders");
    c("the queue needs a staff sign-in", r.status === 401);
    r = await call("GET", "/admin/orders", null, { Authorization: "Bearer aaa.buyer.zzz" });
    c("an ordinary account is not staff", r.status === 401);
    r = await call("GET", "/admin/orders", null, { Authorization: "Bearer aaa.staff.zzz" });
    c("staff see the queue with contact details", r.status === 200 && r.body.orders.some((o) => o.order_no === no && o.contact_email === "ana@x.ph"));
    const staffH = { Authorization: "Bearer aaa.staff.zzz" };
    r = await call("POST", "/admin/orders/" + order.id + "/start", {}, staffH);
    c("staff start work on a paid order", r.status === 200 && order.status === "preparing");
    r = await call("POST", "/orders/" + no + "/facts", { facts: { rent: "1" } }, { "x-report-code": code });
    c("the customer cannot change facts once work has started", r.status === 409);
    const bad = goodReport(no); bad.verdict.sentence = "About 55,555 people live within 3 km.";
    r = await call("POST", "/admin/orders/" + order.id + "/publish", { report: bad }, staffH);
    c("publish: a report with a figure the calculator did not produce is refused", r.status === 422 && r.body.problems.some((p) => /55,555/.test(p.problem)) && order.status === "preparing", JSON.stringify(r.body));
    const other = goodReport("LR-ZZZZZZZZ");
    r = await call("POST", "/admin/orders/" + order.id + "/publish", { report: other }, staffH);
    c("publish: a report made for another order is refused", r.status === 422);
    r = await call("POST", "/admin/orders/" + order.id + "/check", { report: goodReport(no) }, staffH);
    c("check: a good report has no problems", r.status === 200 && r.body.ok === true, JSON.stringify(r.body));
    r = await call("POST", "/admin/orders/" + order.id + "/publish", { report: goodReport(no) }, staffH);
    c("publish: a good report makes the order ready, version 1", r.status === 200 && order.status === "ready" && order.report_version === 1 && order.checked_by === "staff-1" && !!order.delivered_at, JSON.stringify(r.body));
    r = await call("GET", "/orders/" + no, null, { "x-report-code": code });
    c("the customer now reads the report", r.body.status === "ready" && r.body.report.verdict.score === 62 && !!order.first_opened_at);
    c("quick: the checked report replaces the quick one", r.body.quick === null && r.body.quick_coming === false);
    r = await call("POST", "/admin/orders/" + order.id + "/publish", { report: quickOne }, staffH);
    c("quick: a report started from the quick one loses its not-yet-checked mark when a person publishes it", r.status === 200 && order.report.about.quick === undefined && order.report.about.quick_notes === undefined && order.report.about.version === 2, JSON.stringify(r.body));
    order.report_version = 1;
    r = await call("POST", "/admin/orders/" + order.id + "/publish", { report: goodReport(no) }, staffH);
    c("a corrected report is version 2 and is counted as delivered once", order.report_version === 2 && (db.tables.report_funnel_daily.find((x) => x.step === "delivered") || {}).n === 1);

    /* 6. After delivery */
    r = await call("POST", "/orders/" + no + "/rating", { rating: 5 }, { "x-report-code": code });
    c("a one-tap rating is saved", r.status === 200 && order.rating === 5);
    r = await call("POST", "/orders/" + no + "/question", { text: "Is a bakery also fine here?" }, { "x-report-code": code });
    const q2 = await call("POST", "/orders/" + no + "/question", { text: "And a second question?" }, { "x-report-code": code });
    c("one follow-up question, then no more", r.status === 200 && q2.status === 409 && db.tables.notifications.some((n) => /Follow-up question/.test(n.title)));
    r = await call("POST", "/orders/" + no + "/wrong", { text: "The road name is wrong." }, { "x-report-code": code });
    c("a wrong detail alerts staff", r.status === 200 && db.tables.notifications.some((n) => /Wrong detail/.test(n.title)));
    r = await call("POST", "/orders/" + no + "/broker", {}, { "x-report-code": code });
    const r2 = await call("POST", "/orders/" + no + "/broker", {}, { "x-report-code": code });
    c("talk to a broker saves one CRM lead with the order number", r.status === 200 && r2.status === 200 && db.tables.crm_leads.length === 1 && /LR-/.test(db.tables.crm_leads[0].payload.notes) && db.tables.crm_leads[0].payload.channel === "location-report-order");

    /* 7. Refund */
    net.calls.length = 0;
    r = await call("POST", "/admin/orders/" + order.id + "/refund", { reason: "Thin data at this pin" }, staffH);
    const refund = net.calls.find((x) => /refunds$/.test(x.url));
    c("refund: PayMongo gets the payment number and the full amount in centavos", r.status === 200 && refund && refund.body.data.attributes.payment_id === "pay_1" && refund.body.data.attributes.amount === 99900 && order.status === "refunded" && order.refund_id === "ref_1", JSON.stringify(r.body));
    r = await call("POST", "/admin/orders/" + order.id + "/refund", { reason: "again" }, staffH);
    c("refund: not twice", r.status === 409);

    /* 8. Lost link */
    const a = await call("POST", "/resend", { order_no: no, contact: "ana@x.ph" }, { ip: "77" });
    const b = await call("POST", "/resend", { order_no: no, contact: "wrong@x.ph" }, { ip: "77" });
    const d = await call("POST", "/resend", { order_no: "LR-NOPE0000", contact: "ana@x.ph" }, { ip: "77" });
    c("resend answers the same whether or not the details match", a.status === 200 && JSON.stringify(a.body) === JSON.stringify(b.body) && JSON.stringify(a.body) === JSON.stringify(d.body));
    const e = await call("POST", "/resend", { order_no: no, contact: "ana@x.ph" }, { ip: "77" });
    c("resend is limited to 3 an hour", e.status === 429);
  }

  /* 8b. The quick report: started on payment, switched off by the owner */
  {
    const { call, on, db, net } = setup({ GITHUB_DISPATCH_TOKEN: "github_pat_x" });
    on();
    let r = await call("GET", "/config");
    c("quick: the page is told the quick report is on by default", r.body.quick === true);
    r = await call("POST", "/orders", GOOD_ORDER);
    const order = db.tables.report_orders[0], code = r.body.code;
    const ev = paidEvent(order.order_no, "pay_q1", 99900);
    net.calls.length = 0;
    await call("POST", "/webhook/paymongo", ev, { "paymongo-signature": signed(ev) });
    const go = net.calls.find((x) => /api\.github\.com/.test(x.url));
    c("quick: with the token, a payment starts the job on the main branch at once", order.status === "paid" && !!go && go.method === "POST" && /\/repos\/SE-corp-hub\/esrealty\/actions\/workflows\/location-quick-report\.yml\/dispatches$/.test(go.url) && go.body.ref === "main" && go.auth === "Bearer github_pat_x");
    order.paid_at = new Date(Date.now() - 21 * 60 * 1000).toISOString();
    r = await call("GET", "/orders/" + order.order_no, null, { "x-report-code": code });
    c("quick: after twenty minutes without one the page stops promising it", r.body.quick_coming === false && r.body.status === "paid");
    order.paid_at = new Date().toISOString(); order.quick_note = "The data is too thin";
    r = await call("GET", "/orders/" + order.order_no, null, { "x-report-code": code });
    c("quick: an order left to a person is not promised a quick report, and the reason stays inside", r.body.quick_coming === false && r.body.quick_missed === true && JSON.stringify(r.body).indexOf("too thin") === -1);
  }
  {
    const { call, on, db, net } = setup({ GITHUB_DISPATCH_TOKEN: "github_pat_x" });
    on({ quick: false });
    let r = await call("GET", "/config");
    c("quick: the owner can switch it off", r.body.quick === false);
    r = await call("POST", "/orders", GOOD_ORDER);
    const order = db.tables.report_orders[0], code = r.body.code;
    const ev = paidEvent(order.order_no, "pay_q2", 99900);
    net.calls.length = 0;
    await call("POST", "/webhook/paymongo", ev, { "paymongo-signature": signed(ev) });
    r = await call("GET", "/orders/" + order.order_no, null, { "x-report-code": code });
    c("quick: switched off, a payment starts no job and the page promises none", order.status === "paid" && !net.calls.some((x) => /api\.github\.com/.test(x.url)) && r.body.quick_coming === false && r.body.quick_missed === false);
    const en = logic.noticeText("paid", "en", { orderNo: "LR-ABCDEFGH", link: "https://x/#/report/a", readyBy: "6 PM, Dec 28", quick: true });
    const plain = logic.noticeText("paid", "en", { orderNo: "LR-ABCDEFGH", link: "https://x/#/report/a", readyBy: "6 PM, Dec 28" });
    const sum = logic.noticeText("paid", "en", { orderNo: "LR-ABCDEFGH", link: "https://x/#/report/a", readyBy: "6 PM, Dec 28", quick: true, paid: 129900 }), suma = logic.noticeText("paid", "fil", { orderNo: "LR-ABCDEFGH", link: "https://x/#/report/a", paid: 49900 });
    c("the paid notice says what was paid, and the text message stays in plain letters", /your payment of \u20b11,299 for/.test(sum.text) && /is paid \(P1,299\)\./.test(sum.sms) && /bayad na \u20b1499 para/.test(suma.text) && /\(P499\)/.test(suma.sms) && /^[\x20-\x7e]+$/.test(sum.sms + suma.sms) && !/of undefined|\(P\)/.test(en.text + en.sms));
    c("quick: the paid notice says a quick report comes first and when the checked one is due", /quick report usually appears at the link within a few minutes/.test(en.text) && /checked by a person will be ready by 6 PM, Dec 28/.test(en.sms) && !/quick/.test(plain.text) && /It will be ready by 6 PM/.test(plain.text));
  }

  /* 9. Late payment, method fallback, PayMongo down, quote, counters, notices */
  {
    const { call, on, db, net } = setup({ RESEND_API_KEY: "re_x", SEMAPHORE_API_KEY: "sem_x" });
    on({ priceCentavos: 149900 });
    let r = await call("POST", "/orders", Object.assign({}, GOOD_ORDER, { contact: { email: "ben@x.ph", phone: "0917 123 4567" }, lang: "fil" }));
    const order = db.tables.report_orders[0], code = r.body.code;
    c("a new price in settings is used for new orders", order.price_centavos === 149900);
    order.checkout_at = new Date(Date.now() - 2 * 3600 * 1000).toISOString();
    r = await call("GET", "/orders/" + order.order_no, null, { "x-report-code": code });
    c("an unpaid order expires after one hour", r.body.status === "expired" && net.calls.some((x) => /\/expire$/.test(x.url)));
    const ev = paidEvent(order.order_no, "pay_late", 149900);
    net.calls.length = 0;
    r = await call("POST", "/webhook/paymongo", ev, { "paymongo-signature": signed(ev, { live: true }) });
    c("a late payment reopens the order: payment always wins", order.status === "paid" && order.paymongo_payment_id === "pay_late");
    const mail = net.calls.find((x) => /resend\.com/.test(x.url)), sms = net.calls.find((x) => /semaphore/.test(x.url));
    c("the paid notice goes by email and SMS, in Filipino, with the private link", mail && /Natanggap/.test(mail.body.subject) && mail.body.text.indexOf("https://site.test/#/report/" + order.order_no + "." + code) !== -1 && sms && /Bayad na/.test(sms.body.message));

    net.methodsRefused = true; net.calls.length = 0;
    r = await call("POST", "/orders", GOOD_ORDER, { ip: "5" });
    const tries = net.calls.filter((x) => /checkout_sessions$/.test(x.url));
    c("when the account lacks a method, checkout falls back to QR Ph", r.status === 201 && tries.length === 2 && tries[1].body.data.attributes.payment_method_types.join() === "qrph");
    net.methodsRefused = false; net.failCheckout = true;
    r = await call("POST", "/orders", GOOD_ORDER, { ip: "6" });
    c("when PayMongo is down the customer gets a plain message", r.status === 502 && /payment page/.test(r.body.error));
    net.failCheckout = false;

    r = await call("POST", "/study-quote", { name: "Cora", phone: "0917 555 0000", consent: true, lat: 13.8, lon: 121, place: { town: "Bauan" }, notes: "8,000 sqm" });
    c("a land use study request is saved as a CRM lead only", r.status === 201 && db.tables.crm_leads.some((l) => l.payload.channel === "land-use-study-quote"));
    await call("POST", "/hit", { step: "snapshot" }, { ip: "9" }); await call("POST", "/hit", { step: "snapshot" }, { ip: "9" });
    r = await call("POST", "/hit", { step: "paid" }, { ip: "9" });
    c("a snapshot view is counted once per visitor per day, and no other step can be pushed", (db.tables.report_funnel_daily.find((x) => x.step === "snapshot") || {}).n === 1 && r.status === 400);
    db.tables.site_settings[0].value.dailyCap = 0;
    r = await call("GET", "/config");
    c("a daily cap of 0 pauses new orders", r.body.enabled === false && r.body.paused === true);
  }

  /* 9b. Bad days: a lost message, a price change, a wrong contact, a late report, a refund that fails */
  {
    const { call, on, db, net } = setup({ RESEND_API_KEY: "re_x", SEMAPHORE_API_KEY: "sem_x" });
    on({ dailyCap: 100 });
    let n = 100, r;
    const place = async (patch, key) => { n++; r = await call("POST", "/orders", { ...GOOD_ORDER, contact: { email: "c" + n + "@x.ph" }, ...patch }, { ip: String(n), ...(key ? { "idempotency-key": key } : {}) }); return { res: r, o: db.tables.report_orders.find((x) => x.order_no === r.body.order_no), h: { "x-report-code": r.body.code } }; };
    const paidAt = (o, id, type) => ({ reference: o.order_no, payments: [{ id, type: "payment", attributes: { amount: o.price_centavos, status: "paid", source: { type: type || "gcash" } } }] });
    const pay = async (x, id, type) => { const ev = JSON.stringify({ data: { id: "evt_" + id, type: "event", attributes: { type: "checkout_session.payment.paid", livemode: false, data: { id: "cs_paid", type: "checkout_session", attributes: paidAsk(x.o, id, type) } } } }); return call("POST", "/webhook/paymongo", ev, { "paymongo-signature": signed(ev) }); };
    const paidAsk = (o, id, type) => { const a = paidAt(o, id, type); return { reference_number: a.reference, payments: a.payments }; };
    const staffH = { Authorization: "Bearer aaa.staff.zzz" }, see = async (x) => (await call("GET", "/orders/" + x.o.order_no, null, x.h)).body;

    let a = await place();
    net.asked = paidAt(a.o, "pay_lost");
    let v = await see(a);
    c("lost message: the server asks PayMongo itself, and the order is paid", v.status === "paid" && a.o.paymongo_payment_id === "pay_lost", v.status);
    a = await place(); net.asked = "down"; a.o.checkout_at = new Date(Date.now() - 2 * 3600e3).toISOString();
    v = await see(a);
    c("lost message: when PayMongo cannot be asked, the page is not told that nothing was charged", v.status !== "paid" && v.pay_asked === false, JSON.stringify([v.status, v.pay_asked]));
    r = await call("POST", "/orders/" + a.o.order_no + "/pay", {}, a.h);
    c("lost message: and no second payment page is opened", r.status === 503 && !r.body.checkout_url, JSON.stringify(r));
    net.asked = { reference: a.o.order_no, payments: [] };
    v = await see(a);
    c("not paid: said only on PayMongo's word", v.pay_asked === true && v.status !== "paid");
    net.asked = paidAt({ ...a.o, order_no: "LR-ANOTHER2" }, "pay_other");
    v = await see(a);
    c("an answer about another order never marks this one paid", v.status !== "paid" && !a.o.paymongo_payment_id);
    net.asked = paidAt(a.o, "pay_queue"); a.o.created_at = new Date().toISOString();
    r = await call("GET", "/admin/orders", null, staffH);
    c("staff open the queue: a payment nobody heard of is found", a.o.status === "paid", a.o.status);
    net.asked = { reference: "", payments: [] };

    r = await call("POST", "/orders", { ...GOOD_ORDER, contact: { email: "price@x.ph" }, price_seen: 49900 }, { ip: "60" });
    c("price: a customer who still sees the old price is told before paying", r.status === 409 && r.body.price_centavos === 99900 && !db.tables.report_orders.some((o) => o.contact_email === "price@x.ph"), JSON.stringify(r));
    a = await place({}, "k-old"); a.o.status = "expired"; db.tables.site_settings[0].value.homePriceCentavos = 129900;
    r = await call("POST", "/orders", { ...GOOD_ORDER, contact: { email: "c" + n + "@x.ph" }, price_seen: 129900 }, { "idempotency-key": "k-old", ip: "61" });
    c("price: an order that ran out opens again at today's price", r.status === 201 && !!r.body.checkout_url && a.o.price_centavos === 129900 && r.body.order_no === a.o.order_no, JSON.stringify(r)); db.tables.site_settings[0].value.homePriceCentavos = 99900;
    a = await place({}, "k-used"); await pay(a, "pay_used");
    r = await call("POST", "/orders", { ...GOOD_ORDER, lat: 13.95, contact: { email: "c" + n + "@x.ph" } }, { "idempotency-key": "k-used", ip: "62" });
    c("used: a second question after paying in another browser asks for a new key, and changes nothing", r.status === 409 && r.body.used === true && a.o.lat === GOOD_ORDER.lat, JSON.stringify(r));
    r = await call("POST", "/orders", { ...GOOD_ORDER, contact: { email: "c" + n + "@x.ph" } }, { "idempotency-key": "k-used", ip: "62" });
    c("used: the same question opens the paid order, with its link", r.body.order_no === a.o.order_no && r.body.code === a.h["x-report-code"], JSON.stringify(r));

    v = await see(a);
    c("contact: the page shows where the link went, half hidden", /^c1\*+@x\.ph$|\*\*\*@x\.ph$/.test(v.sent_to) && v.sent_to !== a.o.contact_email, v.sent_to);
    net.calls.length = 0;
    r = await call("POST", "/orders/" + a.o.order_no + "/contact", { email: "right@x.ph" }, a.h);
    const put = net.calls.find((x) => /resend/.test(x.url));
    c("contact: a wrong one is put right, and the link goes to the new one", r.status === 200 && a.o.contact_email === "right@x.ph" && put && put.body.to[0] === "right@x.ph", JSON.stringify(r));
    r = await call("POST", "/orders/" + a.o.order_no + "/contact", { email: "bad@x.ph" }, { "x-report-code": "A".repeat(43) });
    c("contact: only with the private link", r.status === 404 && a.o.contact_email === "right@x.ph");
    r = await call("POST", "/orders", { ...GOOD_ORDER, contact: { phone: "+971 50 123 4567" } }, { ip: "63" });
    c("contact: a number abroad alone cannot get the link, so an email is asked", r.status === 400 && /email/.test(r.body.error), JSON.stringify(r));

    r = await call("POST", "/orders/" + a.o.order_no + "/refund", {}, a.h);
    c("late: the money cannot be asked back while the report is on time", r.status === 409 && !a.o.asks.includes("refund"), JSON.stringify(r));
    a.o.ready_by = new Date(Date.now() - 3600e3).toISOString();
    v = await see(a);
    r = await call("POST", "/orders/" + a.o.order_no + "/refund", {}, a.h);
    c("late: the page knows, the customer asks for the promised refund, and staff are told", v.late === true && r.status === 200 && a.o.asks.includes("refund") && db.tables.notifications.some((x) => /Refund asked/.test(x.title)) && (await see(a)).refund_asked === true, JSON.stringify(r));

    net.refuseRefund = "available_balance_insufficient";
    r = await call("POST", "/admin/orders/" + a.o.id + "/refund", { reason: "late report" }, staffH);
    c("refund: PayMongo's refusal is said in plain words, and the order stays as it was", r.status === 502 && /not enough money/.test(r.body.error) && r.body.by_hand === true && a.o.status === "paid", JSON.stringify(r));
    r = await call("POST", "/admin/orders/" + a.o.id + "/refund", { reason: "late report", by_hand: true }, staffH);
    c("refund: money sent back by hand is recorded, and the request is cleared", r.status === 200 && a.o.status === "refunded" && !a.o.asks.length && !a.o.refund_id, JSON.stringify(r)); net.refuseRefund = "";
    a = await place({ contact: { email: "qr@x.ph", phone: "0917 123 4567" } }); await pay(a, "pay_qr", "qrph"); net.calls.length = 0;
    r = await call("POST", "/admin/orders/" + a.o.id + "/refund", { reason: "too thin" }, staffH);
    v = await see(a);
    const text = net.calls.find((x) => /semaphore/.test(x.url));
    c("refund: QR Ph money needs the customer's bank: the link is on the page and in the text", r.status === 200 && v.refund_state === "claim" && v.refund_link === "https://transfer.paymongo.com/abc" && /transfer\.paymongo\.com\/abc/.test(text.body.message), JSON.stringify([r, v.refund_state]));
    const ended = JSON.stringify({ data: { id: "evt_r", attributes: { type: "payment.refund.updated", livemode: false, data: { id: "ref_qr", attributes: { status: "failed", payment_id: "pay_qr" } } } } });
    r = await call("POST", "/webhook/paymongo", ended, { "paymongo-signature": "t=1,te=bad,li=" });
    c("refund: an unsigned message about a refund is refused", r.status === 401 && a.o.refund_state === "claim");
    r = await call("POST", "/webhook/paymongo", ended, { "paymongo-signature": signed(ended) });
    c("refund: not collected in three days: marked, and staff are told", a.o.refund_state === "failed" && db.tables.notifications.some((x) => /did not arrive/i.test(x.title)), JSON.stringify(r));
    r = await call("POST", "/admin/orders/" + a.o.id + "/refund", { reason: "again" }, staffH);
    c("refund: and it can be sent again", r.status === 200 && a.o.refund_state === "claim", JSON.stringify(r));

    a = await place({ contact: { email: "asks@x.ph" } }); await pay(a, "pay_asks"); a.o.status = "ready"; a.o.report = goodReport(a.o.order_no); a.o.report_version = 1;
    await call("POST", "/orders/" + a.o.order_no + "/question", { text: "Is there parking?" }, a.h);
    const waits = a.o.asks.slice(); r = await call("POST", "/admin/orders/" + a.o.id + "/answered", {}, staffH);
    c("asks: a question stays in the queue until staff mark it answered", waits.includes("question") && r.status === 200 && a.o.asks.length === 0, JSON.stringify(waits));
    net.calls.length = 0;
    r = await call("POST", "/resend", { order_no: "", contact: "asks@x.ph" }, { ip: "64" });
    c("resend: works without the order number", r.status === 200 && net.calls.some((x) => /resend/.test(x.url) && x.body.to[0] === "asks@x.ph"));
    const ghost = paidEvent("LR-GHQSTGHQ", "pay_ghost", 99900);
    r = await call("POST", "/webhook/paymongo", ghost, { "paymongo-signature": signed(ghost) });
    c("money for an order that is not there: staff are told", db.tables.notifications.some((x) => /LR-GHQSTGHQ/.test(x.title + x.body)), JSON.stringify([r, db.tables.notifications.slice(-1)]));
    const day = signed(ghost, { t: Math.floor(Date.now() / 1000) - 86400 }), kept = await logic.verifyPaymongoSignature(day, ghost, WEBHOOK_SECRET);
    c("webhook: PayMongo's own retries, up to a week later, still count", kept.ok === true);
  }
  {
    const { call, on, db } = setup(); on();
    let r = await call("GET", "/config");
    c("no email or SMS service: the page is told, so it does not promise a message", r.body.sends.email === false && r.body.sends.sms === false);
    r = await call("POST", "/orders", GOOD_ORDER); db.tables.report_orders[0].status = "paid"; db.tables.report_orders[0].paid_at = new Date().toISOString();
    await call("POST", "/resend", { contact: "ana@x.ph" }, { ip: "65" });
    c("no email or SMS service: staff are asked to send the link by hand", db.tables.notifications.some((x) => /by hand|link/i.test(x.title + x.body)), JSON.stringify(db.tables.notifications));
    const long = logic.noticeText("ready", "fil", { orderNo: "LR-ABCDEFGH", link: "https://esrealty.extraricestore.workers.dev/#/report/LR-ABCDEFGH." + "x".repeat(43) });
    c("the text message carries the whole link", long.sms.indexOf("x".repeat(43)) !== -1);
    const emo = logic.validateOrder({ ...GOOD_ORDER, contact: { email: "a@x.ph", name: "\u{1F354}".repeat(200) } });
    c("a name cut in the middle of an emoji can still be stored", emo.ok && Buffer.from(emo.order.contact_name || "", "utf8").toString("utf8") === emo.order.contact_name);
  }

  /* 9c. The lighter report: outside the sure areas, at its own price, behind its own switch */
  {
    const { call, on, db, net } = setup();
    on({ dailyCap: 100, lighter: true, lightPriceCentavos: 49900 });
    let n = 300, r;
    const AURORA = { lat: 16.27725, lon: 122.12375, place: { barangay: "Barangay 4", town: "Casiguran", province: "Aurora" } }; // far from the test's sure block
    const place = async (patch) => { n++; r = await call("POST", "/orders", { ...GOOD_ORDER, contact: { email: "l" + n + "@x.ph" }, ...patch }, { ip: String(n) }); return { res: r, o: db.tables.report_orders.find((x) => x.order_no === r.body.order_no), h: { "x-report-code": r.body.code } }; };
    const pay = async (x) => { const ev = paidEvent(x.o.order_no, "pay_" + x.o.order_no, x.o.price_centavos); return call("POST", "/webhook/paymongo", ev, { "paymongo-signature": signed(ev) }); };
    r = await call("GET", "/config");
    c("lighter: the page is told that it is on sale, and its price", r.body.lighter === true && r.body.light_price_centavos === 49900 && r.body.price_centavos === 99900, JSON.stringify(r.body));
    const lite = await place({ ...AURORA, price_seen: 49900 }), asked = net.calls.filter((x) => /\/v2\/checkout_sessions$/.test(x.url)).pop();
    c("lighter: a spot outside the sure areas is sold the lighter report at its own price", lite.res.status === 201 && lite.o.price_centavos === 49900 && lite.res.body.price_centavos === 49900 && JSON.stringify(lite.o.place) === JSON.stringify({ ...AURORA.place, report: "lighter" }), JSON.stringify([lite.res, lite.o && lite.o.place]));
    c("lighter: PayMongo is asked for that price, and the line names the lighter report", !!asked && JSON.stringify(asked.body).indexOf('"amount":49900') !== -1 && JSON.stringify(asked.body).indexOf('"amount":99900') === -1, asked && JSON.stringify(asked.body).slice(0, 400));
    r = await call("POST", "/orders", { ...GOOD_ORDER, ...AURORA, contact: { email: "seen@x.ph" }, price_seen: 99900 }, { ip: "390" });
    c("lighter: a customer who saw the full price there is shown the lighter one before paying", r.status === 409 && r.body.price_centavos === 49900 && r.body.report === "lighter" && !db.tables.report_orders.some((o) => o.contact_email === "seen@x.ph"), JSON.stringify(r));
    r = await call("POST", "/orders", { ...GOOD_ORDER, contact: { email: "seen2@x.ph" }, price_seen: 49900 }, { ip: "391" });
    c("lighter: and one who saw the lighter price at a sure spot is shown the full one", r.status === 409 && r.body.price_centavos === 99900 && r.body.report === "full", JSON.stringify(r));
    r = await call("POST", "/orders", { ...GOOD_ORDER, lat: AURORA.lat, lon: AURORA.lon, place: { town: "Casiguran", province: "Aurora" }, contact: { email: "nob@x.ph" } }, { ip: "392" });
    c("lighter: without a barangay from the list no report is sold there", r.status === 400 && /do not cover this spot/.test(r.body.error), JSON.stringify(r));
    const full = await place({ place: { ...GOOD_ORDER.place, report: "lighter" }, price_seen: 99900 });
    c("lighter: a sure spot gets the full report at the full price, whatever the browser says of it", full.res.status === 201 && full.o.price_centavos === 99900 && full.o.place.report === undefined && full.o.place.barangay === "Durungao", JSON.stringify([full.res, full.o && full.o.place]));
    await pay(lite); await pay(full);
    c("lighter: each is paid at its own price", lite.o.status === "paid" && full.o.status === "paid", lite.o.status + " " + full.o.status);
    r = await call("POST", "/orders/" + lite.o.order_no + "/facts", { pin: { lat: GOOD_ORDER.lat, lon: GOOD_ORDER.lon, place: GOOD_ORDER.place } }, lite.h);
    c("lighter: its pin cannot move into a sure area, which is the full report", r.status === 400 && /full report, and your order is for the lighter one/.test(r.body.error) && lite.o.lat === AURORA.lat && lite.o.pin_changes === 0, JSON.stringify(r));
    r = await call("POST", "/orders/" + full.o.order_no + "/facts", { pin: AURORA }, full.h);
    c("lighter: and the pin of a full report cannot move out of the sure areas", r.status === 400 && /outside the area of the full report you paid for/.test(r.body.error) && full.o.lat === GOOD_ORDER.lat && full.o.pin_changes === 0, JSON.stringify(r));
    // The owner switches the lighter report off again.
    db.tables.site_settings[0].value.lighter = false;
    r = await call("GET", "/config");
    const closed = await call("POST", "/orders", { ...GOOD_ORDER, ...AURORA, contact: { email: "late@x.ph" }, price_seen: 49900 }, { ip: "393" });
    c("lighter: switched off, the page is told so and the spot is not sold", r.body.lighter === false && closed.status === 400 && /do not cover this spot/.test(closed.body.error), JSON.stringify([r.body.lighter, closed]));
    r = await call("POST", "/orders/" + lite.o.order_no + "/facts", { pin: { lat: 16.29, lon: 122.13, place: { barangay: "Barangay 5", town: "Casiguran", province: "Aurora", report: "full" } } }, lite.h);
    c("lighter: an order paid before keeps its one pin change, and stays a lighter report", r.status === 200 && lite.o.lat === 16.29 && lite.o.pin_changes === 1 && JSON.stringify(lite.o.place) === JSON.stringify({ barangay: "Barangay 5", town: "Casiguran", province: "Aurora", report: "lighter" }) && lite.o.price_centavos === 49900, JSON.stringify([r, lite.o.place]));
    // The list of sure areas cannot be read: the price the customer saw says which report the page offered.
    const down = setup(); down.on({ lighter: true, lightPriceCentavos: 49900 }); down.net.areas = null;
    r = await down.call("POST", "/orders", { ...GOOD_ORDER, ...AURORA, price_seen: 49900 });
    const a = down.db.tables.report_orders[0];
    r = await down.call("POST", "/orders", { ...GOOD_ORDER, ...AURORA, contact: { email: "b@x.ph" }, price_seen: 99900 }, { ip: "7" });
    const b = down.db.tables.report_orders[1];
    c("lighter: when the list of sure areas cannot be read, the price the customer saw decides", !!a && a.price_centavos === 49900 && a.place.report === "lighter" && !!b && b.price_centavos === 99900 && b.place.report === undefined, JSON.stringify([a && a.place, b && b.place]));
    const same = setup(); same.on({ lighter: true, lightPriceCentavos: 99900 }); same.net.areas = null;
    await same.call("POST", "/orders", { ...GOOD_ORDER, ...AURORA, price_seen: 99900 });
    c("lighter: with one price for both, an unreadable list sells the full report as before", same.db.tables.report_orders[0].place.report === undefined && same.db.tables.report_orders[0].price_centavos === 99900);
    const offS = setup(); offS.on();
    r = await offS.call("GET", "/config");
    c("lighter: it is off until the owner turns it on", r.body.lighter === false && r.body.light_price_centavos === 49900 && (await offS.call("POST", "/orders", { ...GOOD_ORDER, ...AURORA, price_seen: 49900 })).status === 400, JSON.stringify(r.body));
  }

  /* 9d. Batangas has its own two prices (the owner, 2026-12-29) */
  {
    const { call, on, db } = setup();
    on({ dailyCap: 100, lighter: true, homePriceCentavos: undefined, homeLightPriceCentavos: undefined }); // the settings row says nothing of them: 499 and 299
    let n = 500, r;
    const AURORA = { lat: 16.27725, lon: 122.12375, place: { barangay: "Barangay 4", town: "Casiguran", province: "Aurora" } }, NASUGBU = { lat: 14.07, lon: 120.63, place: { barangay: "Wawa", town: "Nasugbu", province: "Batangas" } }; // outside the test's sure block
    const place = async (patch) => { n++; r = await call("POST", "/orders", { ...GOOD_ORDER, contact: { email: "h" + n + "@x.ph" }, ...patch }, { ip: String(n) }); return { res: r, o: db.tables.report_orders.find((x) => x.order_no === r.body.order_no), h: { "x-report-code": r.body.code } }; };
    r = await call("GET", "/config");
    c("Batangas: the page is told its two prices beside the others", r.body.home_price_centavos === 49900 && r.body.home_light_price_centavos === 29900 && r.body.price_centavos === 99900 && r.body.light_price_centavos === 49900, JSON.stringify(r.body));
    const full = await place({ price_seen: 49900, report_seen: "full" }), lite = await place({ ...NASUGBU, price_seen: 29900, report_seen: "lighter" });
    c("Batangas: the full report costs 499 there", full.res.status === 201 && full.o.price_centavos === 49900 && full.o.place.report === undefined, JSON.stringify(full.res));
    c("Batangas: and the lighter one 299", lite.res.status === 201 && lite.o.price_centavos === 29900 && lite.o.place.report === "lighter", JSON.stringify(lite.res));
    db.tables.site_settings[0].value.homeLightPriceCentavos = 49900;
    const wrong = await place({ ...NASUGBU, price_seen: 49900, report_seen: "full" });
    c("Batangas: with one price for both, a customer who was shown the other report is told before paying", wrong.res.status === 409 && wrong.res.body.report === "lighter" && wrong.res.body.price_centavos === 49900 && !wrong.o, JSON.stringify(wrong.res));
    db.tables.site_settings[0].value.homeLightPriceCentavos = 29900;
    const lie = await place({ ...AURORA, place: { ...NASUGBU.place }, price_seen: 29900, report_seen: "lighter" });
    c("Batangas: its price is not given to a pin far away that only says Batangas", lie.res.status === 409 && lie.res.body.price_centavos === 49900 && !lie.o, JSON.stringify(lie.res));
    for (const x of [full, lite]) { x.o.status = "paid"; x.o.paid_at = new Date().toISOString(); }
    r = await call("POST", "/orders/" + lite.o.order_no + "/facts", { pin: AURORA }, lite.h);
    c("Batangas: an order paid at its price cannot move its pin to where the report costs more", r.status === 400 && /another price/.test(r.body.error) && lite.o.lat === NASUGBU.lat && lite.o.pin_changes === 0, JSON.stringify(r));
    r = await call("POST", "/orders/" + lite.o.order_no + "/facts", { pin: { lat: 14.075, lon: 120.635, place: NASUGBU.place } }, lite.h);
    c("Batangas: a move inside the province is free", r.status === 200 && lite.o.lat === 14.075, JSON.stringify(r));
    const S = { lighter: true, priceCentavos: 99900, lightPriceCentavos: 49900, homePriceCentavos: 49900, homeLightPriceCentavos: 29900 }, cebu = { barangay: "Lahug", town: "Cebu City", province: "Cebu" };
    c("the rest of the country pays the full price for the full report", logic.reportFor(cebu, null, S, 10.33, 123.9).price === 99900 && logic.reportFor(null, cebu, S, 10.33, 123.9).price === 49900);
    const frame = JSON.parse(FS.readFileSync(PATH.join(__dirname, "../data/location-snapshot/areas/batangas.json"), "utf8")).towns.flatMap((t) => t[1]);
    c("every barangay of Batangas, and a pin 5 km around it, stands in the frame that gets its price", frame.length > 1000 && frame.every((b) => [[.045, 0], [-.045, 0], [0, .047], [0, -.047]].every(([y, x]) => logic.atHome({ province: "Batangas" }, b[1] + y, b[2] + x))));
    const down = setup(); down.on({ lighter: true, homePriceCentavos: 49900, homeLightPriceCentavos: 49900 }); down.net.areas = null;
    await down.call("POST", "/orders", { ...GOOD_ORDER, ...NASUGBU, price_seen: 49900, report_seen: "lighter" });
    c("Batangas: when the list of sure areas cannot be read, the report the customer was shown decides", down.db.tables.report_orders[0].place.report === "lighter" && down.db.tables.report_orders[0].price_centavos === 49900);
  }


  /* 10. Without keys */
  {
    const { call, on } = setup({ PAYMONGO_SECRET_KEY: "", PAYMONGO_WEBHOOK_SECRET: "" });
    on();
    let r = await call("GET", "/config");
    c("without a PayMongo key the page reports itself closed", r.body.enabled === false);
    r = await call("POST", "/orders", GOOD_ORDER);
    c("and an order is refused before anything is saved", r.status === 503);
    const ev = paidEvent("LR-AAAAAAAA", "pay_x", 99900);
    r = await call("POST", "/webhook/paymongo", ev, { "paymongo-signature": signed(ev, { secret: "" }) });
    c("without a webhook secret every webhook message is refused", r.status === 401);
  }

  /* 11. Pure rules */
  {
    const manila = (y, m, d, h) => Date.UTC(y, m - 1, d, h - 8);
    const s1 = logic.readySlot(manila(2026, 12, 28, 9)), s2 = logic.readySlot(manila(2026, 12, 28, 15)), s3 = logic.readySlot(manila(2026, 12, 28, 9), 14, 1);
    c("paid before 2 PM: ready by 6 PM the same day", s1.dueMs === manila(2026, 12, 28, 18));
    c("paid after 2 PM: ready by 12 noon the next day", s2.dueMs === manila(2026, 12, 29, 12));
    c("a full day moves the promise to the next day", s3.dueMs === manila(2026, 12, 29, 18));
    c("the promise says until when it holds: the cut-off, and after it midnight", logic.slotEnds(manila(2026, 12, 28, 9)) === manila(2026, 12, 28, 14) && logic.slotEnds(manila(2026, 12, 28, 14)) === manila(2026, 12, 28, 24) && logic.slotEnds(manila(2026, 12, 31, 23)) === manila(2027, 1, 1, 0));
    const body = '{"a":1}', t = String(Math.floor(Date.now() / 1000));
    const good = await logic.verifyPaymongoSignature(signed(body, { t, live: true }), body, WEBHOOK_SECRET, Number(t));
    const tampered = await logic.verifyPaymongoSignature(signed(body, { t }), body + " ", WEBHOOK_SECRET, Number(t));
    c("signature: time, a dot and the raw body, HMAC-SHA256; live and test parts both read", good.ok && good.live === true && !tampered.ok);
    const full = logic.validateOrder(Object.assign({}, GOOD_ORDER, { goal: { mode: "idea", ideas: ["Water refilling station"], about: "Purified and alkaline water, with delivery", experience: "No, this is my first", secret: "x" }, lot: { area: "200 to 500 sqm", sqm: "350", frontage: "12", road: "Barangay road", position: "Corner lot", use_now: "Empty", ground: "Flat", utilities: "Electricity, Water line", land_class: "Residential", tenure: "Mine", budget: "Under P100,000", beside: "A school gate", owner_name: "x" } }));
    c("the lot screen's answers and the business details are kept, and unknown fields are dropped", full.ok && Object.keys(full.order.lot).length === 12 && full.order.lot.utilities === "Electricity, Water line" && full.order.lot.owner_name === undefined && full.order.goal.about === "Purified and alkaline water, with delivery" && full.order.goal.experience === "No, this is my first" && full.order.goal.secret === undefined, JSON.stringify(full));
    const plain = logic.validateOrder(Object.assign({}, GOOD_ORDER, { goal: { mode: "best", ideas: ["x"], about: "y" } }));
    c("business details are not kept when the customer asked for the best business", plain.ok && plain.order.goal.about === undefined && plain.order.goal.ideas.length === 0);
    c("contact match ignores +63 / 0 and letter case", logic.contactMatches({ contact_phone: "0917 123 4567" }, "+63 917 123 4567") && logic.contactMatches({ contact_email: "a@x.ph" }, "A@X.PH") && !logic.contactMatches({ contact_phone: "0917 123 4567" }, "0917 123 4568"));
    const no = logic.orderNoFrom(new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7]));
    c("order numbers look like LR-XXXXXXXX with no 0, O, 1 or I", logic.isOrderNo(no) && !/[01OI]/.test(no.slice(3)));
  }

  /* 13. "See first": a free first result before payment */
  {
    const TEASER = { v: 1, tier: "full", mode: "best", idea: "", score: 62, people_1km: 1500, groups: null, lead: "Possible here, with care", counts: { good: 5, careful: 4, problem: 0, check: 2 }, open: [{ id: "access", q: "Can customers get there?", level: "good", a: "Yes, by the main road." }], locked: [{ id: "room", q: "Is there room for one more?" }], ranked: 6, made_on: "2026-12-30" };
    const { call, on, db, net } = setup({ RESEND_API_KEY: "re_x", SEMAPHORE_API_KEY: "sem_x", GITHUB_DISPATCH_TOKEN: "github_pat_x" });
    on({ seeFirst: true });
    const cfg = await call("GET", "/config");
    c("see first: the public settings say it is offered", cfg.body.see_first === true && cfg.body.quick === true);
    const sent = () => net.calls.filter((x) => /resend\.com|semaphore/.test(x.url)), jobs = () => net.calls.filter((x) => /dispatches$/.test(x.url)).length, pays = () => net.calls.filter((x) => /\/v2\/checkout_sessions$/.test(x.url)).length;
    const made = await call("POST", "/orders", { ...GOOD_ORDER, look: true, contact: { email: "ana@x.ph", phone: "0917 123 4567" } }, { "idempotency-key": "look-1" }), row = db.tables.report_orders[0];
    c("see first: the order is saved unpaid, with no payment page", made.status === 201 && made.body.look === true && !made.body.checkout_url && row.status === "awaiting_payment" && !!row.look_asked_at && !row.paymongo_session_id && pays() === 0, JSON.stringify(made.body));
    c("see first: the job is started and the link goes by email only, not by a paid text", jobs() === 1 && sent().length === 1 && /resend/.test(sent()[0].url) && /free first result/i.test(sent()[0].body.subject) && sent()[0].body.text.includes("You paid nothing"), JSON.stringify(sent().map((x) => x.url)));
    const key = { "x-report-code": made.body.code }, see = async () => (await call("GET", "/orders/" + made.body.order_no, null, key)).body;
    let v = await see();
    c("see first: while it is counted the page is told so, and gets no report", v.look && v.look.state === "coming" && v.look.teaser === null && v.quick === null && v.report === null && v.can_add_facts === false, JSON.stringify(v.look));
    const again = await call("POST", "/orders", { ...GOOD_ORDER, look: true, contact: { email: "ana@x.ph", phone: "0917 123 4567" } }, { "idempotency-key": "look-1" });
    c("see first: a second tap changes nothing and sends nothing", again.status === 200 && again.body.order_no === made.body.order_no && db.tables.report_orders.length === 1 && jobs() === 1 && sent().length === 1);
    // The job saved the whole report and its teaser.
    Object.assign(row, { quick_report: goodReport(row.order_no), quick_at: new Date().toISOString(), look_teaser: TEASER, quick_tries: 1, quick_claimed_at: new Date().toISOString() });
    v = await see();
    const text = JSON.stringify(v);
    c("see first: before payment only the teaser leaves the server, never the report", v.look.state === "ready" && v.look.teaser.score === 62 && v.quick === null && v.report === null && !text.includes("best-backed business") && !text.includes("The nearest one is 2.9 km away") && v.google_key == null, text.slice(0, 300));
    row.checkout_at = new Date(Date.now() - 3 * 3600000).toISOString(); row.created_at = row.checkout_at;
    c("see first: it does not lapse after an hour, because no payment page was opened", (await see()).status === "awaiting_payment");
    // Another answer: the old count was about other answers, so it is taken away and counted again. No second mail.
    const changed = await call("POST", "/orders", { ...GOOD_ORDER, look: true, lot: { area: "900" }, contact: { email: "ana@x.ph", phone: "0917 123 4567" } }, { "idempotency-key": "look-1" });
    c("see first: a changed answer is counted again on the same order", changed.status === 201 && db.tables.report_orders.length === 1 && row.quick_report === null && row.look_teaser === null && row.quick_tries === 0 && jobs() === 2 && sent().length === 1, JSON.stringify([changed.status, row.quick_tries, jobs(), sent().length]));
    Object.assign(row, { quick_report: goodReport(row.order_no), quick_at: new Date().toISOString(), look_teaser: TEASER, quick_tries: 1, quick_claimed_at: new Date().toISOString(), quick_note: null });
    // Paying: the same order gets its payment page, and the payment opens the count at once.
    const pay = await call("POST", "/orders/" + made.body.order_no + "/pay", {}, key);
    c("see first: paying opens a payment page for the same order, at the price that was shown", pay.status === 200 && /checkout\.paymongo\.com/.test(pay.body.checkout_url) && net.calls.filter((x) => /\/v2\/checkout_sessions$/.test(x.url)).pop().body.data.attributes.line_items[0].amount === row.price_centavos);
    const ev = paidEvent(made.body.order_no, "pay_look", row.price_centavos), hook = await call("POST", "/webhook/paymongo", ev, { "paymongo-signature": signed(ev) });
    v = await see();
    c("see first: once paid the whole count shows at once and is counted once more", hook.status === 200 && v.status === "paid" && v.look === null && !!v.quick && v.quick.verdict.score === 62 && row.quick_again === true && row.quick_tries === 0 && row.quick_claimed_at === null && v.quick_again === true, JSON.stringify([hook.status, v.status, row.quick_again]));
    const queue = await call("GET", "/admin/orders", null, { Authorization: "Bearer aaa.staff.zzz" });
    c("see first: staff see who asked for one, and the counter knows it", !!queue.body.orders[0].look_asked_at && queue.body.funnel.some((f) => f.step === "look" && f.n === 2), JSON.stringify(queue.body.funnel));

    // One that could not be counted: said plainly, and still for sale. Paying asks the job once more.
    const thin = await call("POST", "/orders", { ...GOOD_ORDER, look: true, lat: 13.8262, contact: { phone: "0918 555 0000" } }, { "idempotency-key": "look-2", ip: "31" }), thinRow = db.tables.report_orders.find((x) => x.order_no === thin.body.order_no);
    c("see first: with no email the link goes by text", thin.status === 201 && sent().length === 4 && /semaphore/.test(sent()[3].url) && /free first result/i.test(sent()[3].body.message), JSON.stringify(sent().map((x) => x.url)));
    thinRow.quick_note = "The data is too thin for an automatic report"; thinRow.quick_tries = 1;
    const none = (await call("GET", "/orders/" + thin.body.order_no, null, { "x-report-code": thin.body.code })).body;
    c("see first: a spot that cannot be counted is said so", none.look.state === "none" && none.quick_missed === false);
    const ev2 = paidEvent(thin.body.order_no, "pay_thin", thinRow.price_centavos); await call("POST", "/webhook/paymongo", ev2, { "paymongo-signature": signed(ev2) });
    c("see first: paying for it asks the job again, so staff hear if it fails as a paid one", thinRow.status === "paid" && thinRow.quick_note === null && thinRow.quick_tries === 0 && thinRow.quick_again === false);

    // The limits: the switch, the connection, the person, and everybody together.
    const off = setup(); off.on();
    const refused = await off.call("POST", "/orders", { ...GOOD_ORDER, look: true });
    c("see first: refused while the owner has it switched off, and nothing is saved", refused.status === 409 && refused.body.look_off === true && off.db.tables.report_orders.length === 0 && (await off.call("GET", "/config")).body.see_first === false);
    const noQuick = setup(); noQuick.on({ seeFirst: true, quick: false });
    c("see first: needs the quick report", (await noQuick.call("GET", "/config")).body.see_first === false && (await noQuick.call("POST", "/orders", { ...GOOD_ORDER, look: true })).status === 409);
    const many = setup(); many.on({ seeFirst: true });
    const codes = [];
    for (let i = 0; i < 4; i++) codes.push((await many.call("POST", "/orders", { ...GOOD_ORDER, look: true, lat: 13.826 + i * 0.002 }, { ip: String(40 + i) })).status);
    c("see first: one email or number gets three in a day", codes.join() === "201,201,201,429" && many.db.tables.report_orders.length === 3, codes.join());
    const flood = setup(); flood.on({ seeFirst: true });
    const fl = [];
    for (let i = 0; i < 7; i++) fl.push((await flood.call("POST", "/orders", { ...GOOD_ORDER, look: true, lat: 13.826 + i * 0.002, contact: { email: "p" + i + "@x.ph" } }, { ip: "50" })).status);
    c("see first: one connection gets six in an hour", fl.join() === "201,201,201,201,201,201,429", fl.join());
    const capped = setup(); capped.on({ seeFirst: true, lookCap: 2 });
    const cp = [];
    for (let i = 0; i < 3; i++) cp.push((await capped.call("POST", "/orders", { ...GOOD_ORDER, look: true, lat: 13.826 + i * 0.002, contact: { email: "q" + i + "@x.ph" } }, { ip: String(60 + i) })));
    c("see first: the daily limit holds for everybody, and paying is still open", cp.map((x) => x.status).join() === "201,201,429" && cp[2].body.look_full === true && (await capped.call("POST", "/orders", { ...GOOD_ORDER, lat: 13.83, contact: { email: "q9@x.ph" } }, { ip: "69" })).status === 201, cp.map((x) => x.status).join());

    c("see first: the same answers are the same whatever order their keys come in", logic.sameAnswers({ lat: 13.826, lon: 121.003, goal: { mode: "idea", ideas: ["a"] }, lot: { area: "300", road: "Main road" } }, { lat: "13.826", lon: 121.003, goal: { ideas: ["a"], mode: "idea" }, lot: { road: "Main road", area: "300", sqm: null } }) && !logic.sameAnswers({ lat: 13.826, lon: 121.003, goal: {}, lot: { area: "300" } }, { lat: 13.826, lon: 121.003, goal: {}, lot: { area: "900" } }));
    const lv = (o) => logic.lookView(o, true, Date.parse("2026-12-30T10:00:00Z"), 20 * 60000);
    c("see first: where the count stands, in four words", lv({ status: "paid", look_asked_at: "2026-12-30T09:59:00Z" }) === null && lv({ status: "awaiting_payment" }) === null && lv({ status: "awaiting_payment", look_asked_at: "2026-12-30T09:59:00Z" }).state === "coming" && lv({ status: "expired", look_asked_at: "2026-12-30T09:00:00Z" }).state === "late" && lv({ status: "awaiting_payment", look_asked_at: "2026-12-28T09:00:00Z" }).state === "none" && lv({ status: "awaiting_payment", look_asked_at: "2026-12-30T09:59:00Z", look_teaser: {} }).state === "ready" && logic.lookView({ status: "awaiting_payment", look_asked_at: "2026-12-30T09:59:00Z" }, false, Date.parse("2026-12-30T10:00:00Z"), 1200000).state === "none");
    const fil = logic.noticeText("look", "fil", { orderNo: "LR-AAAA2222", link: "https://site.test/x" }), en = logic.noticeText("look", "en", { orderNo: "LR-AAAA2222", link: "https://site.test/x" });
    c("see first: its notice says it is free and unchecked, in both languages, and the text is one short message", /libreng unang resulta/i.test(fil.subject) && fil.text.includes("Wala kang binayaran") && en.text.includes("not yet checked by a person") && en.sms.length <= 160 && fil.sms.length <= 160 && !/[^\x00-\x7f]/.test(en.sms + fil.sms), en.sms.length + " " + fil.sms.length);
    const m26 = L("supabase/migrations/0026_report_see_first.sql");
    c("migration 0026 keeps the new functions for the service key only", ["report_quick_skip(uuid, text)", "report_quick_waiting()", "report_quick_claim(integer)", "report_quick_save(uuid, jsonb, jsonb)", "report_looks_today()"].every((f) => m26.includes("revoke all on function public." + f + " from public, anon, authenticated")));
  }

  /* 12. Wiring */
  {
    const idx = L("supabase/functions/report-order/index.ts"), h = L("supabase/functions/report-order/handler.ts"), lg = L("supabase/functions/report-order/logic.ts");
    c("index.ts only wires Deno to the handler", /Deno\.serve\(makeHandler\(/.test(idx) && idx.split("\n").length < 12);
    c("handler and logic import nothing from outside the folder", !/from "https?:/.test(h) && !/from "\.\.\//.test(h) && !/^import /m.test(lg));
    c("the function is listed as open in supabase/config.toml", /\[functions\.report-order\]\s*\nverify_jwt = false/.test(L("supabase/config.toml")));
    c("the health check knows the function and its secrets", /name: "report-order"/.test(L("supabase/check-backend.js")) && /GITHUB_DISPATCH_TOKEN/.test(L("supabase/check-backend.js")) && /PAYMONGO_WEBHOOK_SECRET/.test(L("supabase/check-backend.js")));
    const shown = new Date(logic.PRIVACY_NOTICE_VERSION + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
    c("the notice version is the date on the privacy page, in all three functions", L("js/storefront.js").indexOf("Last updated: " + shown) !== -1 && ["listing-api", "location-report"].every((f) => L("supabase/functions/" + f + "/index.ts").indexOf('const PRIVACY_NOTICE_VERSION = "' + logic.PRIVACY_NOTICE_VERSION + '"') !== -1), shown);
    c("migration 0024 closes the tables to everyone but the service key", /revoke all on public\.report_orders from public, anon, authenticated/.test(L("supabase/migrations/0024_report_orders.sql")));
  }

  globalThis.fetch = realFetch;
  const ok = checks.every((x) => x.ok) && checks.length >= 60;
  console.log("\n[report_order_node] " + checks.length + " checks");
  checks.forEach((x) => console.log("  [" + (x.ok ? "PASS" : "FAIL") + "] " + x.name + (x.ok ? "" : "  " + x.detail)));
  console.log(ok ? "ALL PASS" : "FAILURES PRESENT");
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
