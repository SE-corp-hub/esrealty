"use strict";
/* The paid Location Business Report on a bad day, in a browser, with the report-order function stubbed:
   no signal at the pay screen and on the order's page, a price that changed while the page was open, an order that
   was already paid in another browser, coming back from the payment page (paid, not paid, nobody knows), a wrong
   contact, answers kept from before the lists, a late report and its refund, a refund that waits for the customer, the server's messages in Filipino,
   and the staff queue: who waits for an answer, and a refund PayMongo refuses.
   The good day is location_report_e2e. Desktop and phone widths in CI. */
window.__msChecks = [];
window.__msDone = false;
function chk(n, ok, d) { window.__msChecks.push({ name: n, ok: !!ok, detail: d == null ? "" : String(d).slice(0, 300) }); }
(async () => {
  const realFetch = window.fetch, realSB = window.ESREALTY_SUPABASE, sent = [];
  try {
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const until = async (fn, ms) => { const end = Date.now() + (ms || 8000); while (Date.now() < end) { try { const v = fn(); if (v) return v; } catch (e) { /* not yet */ } await wait(60); } return null; };
    const q = s => document.querySelector(s);
    const text = s => ((q(s) || {}).textContent || "").replace(/\s+/g, " ").trim();
    const NO = "LR-TEST0001", CODE = "Ab3_".repeat(10) + "xyz", ID = "11111111-2222-3333-4444-555555555555", HERE = "#/report/" + NO + "." + CODE;
    const saved = () => JSON.parse(localStorage.getItem("esrealty_lr_form_v1") || "{}");
    let signal = false, readyBy = "2026-12-26T10:00:00.000Z", payBy = null, price = 99900, sends = { email: true, sms: true }, answer = null, refuse = true;
    const o = { order_no: NO, status: "awaiting_payment", product: "location-business-report", price_centavos: 99900, lat: 13.7925, lon: 121.0085, place: { town: "Bauan", province: "Batangas" }, goal: { mode: "best", ideas: [] }, lot: { sqm: "350" }, facts: {}, shops: [], lang: "en",
      ready_by: "2026-12-26T10:00:00.000Z", created_at: "2026-12-26T04:58:00.000Z", report: null, report_version: 0, quick: null, quick_coming: false, quick_again: false, pay_asked: false, late: false, refund_asked: false, refund_state: null, refund_link: null, sent_to: "an***@example.com" };
    const AREAS = { v: 1, release: "2026-12-16.0", made: "2026-12-27", borders: "test", lat0: 4, lon0: 116, step: 0.0025, towns: [["Batangas", "Bauan", [["Poblacion IV", 13.7925, 121.0085, [3916, 2002, 3, 3917, 2002, 3]], ["San Teodoro", 13.826, 121.003, [3930, 2000, 3]]]]] };
    window.fetch = function (url, init) {
      const u = new URL(String(url), location.href), method = (init && init.method) || "GET";
      const reply = (code, body) => Promise.resolve(new Response(JSON.stringify(body), { status: code, headers: { "Content-Type": "application/json" } }));
      if (/location-snapshot\/sure\.json$/.test(u.pathname)) return signal ? reply(200, AREAS) : Promise.reject(new TypeError("Failed to fetch"));
      if (!/\/report-order\//.test(u.pathname)) return realFetch.apply(window, arguments);
      const path = u.pathname.replace(/^.*\/report-order/, ""), body = init && init.body ? JSON.parse(init.body) : null;
      if (!signal) return Promise.reject(new TypeError("Failed to fetch"));
      sent.push({ method, path, body, headers: (init && init.headers) || {} });
      if (path === "/config") return reply(200, { enabled: true, paused: false, price_centavos: price, ready_by: readyBy, pay_by: payBy, seller: { name: "SEA ESTATES" }, notice_version: "2026-12-26", methods: ["qrph"], quick: true, sends });
      if (path === "/orders" && method === "POST") { if (answer) { const a = answer; answer = null; return reply(a[0], a[1]); } return reply(201, { ok: true, order_no: NO, code: CODE, checkout_url: location.origin + location.pathname + HERE, price_centavos: price }); }
      if (/^\/orders\/LR-TEST000\d$/.test(path) && method === "GET") return reply(200, JSON.parse(JSON.stringify(o)));
      if (path === "/orders/" + NO + "/refund") { o.refund_asked = true; return reply(200, { ok: true }); }
      if (path === "/orders/" + NO + "/contact") { o.sent_to = "ri***@example.com"; return reply(200, { ok: true, sent: true, sent_to: o.sent_to }); }
      if (path === "/orders/" + NO + "/pay") return reply(503, { error: "PayMongo does not answer right now. Please try again in a minute" });
      const row = Object.assign({}, o, { id: ID, status: o.refunded ? "refunded" : "paid", paid_at: new Date(Date.now() - 3600e3).toISOString(), asks: o.refunded ? [] : ["refund"], quick_at: null, quick_note: null, contact_email: "ana@example.com", pin_changes: 0 });
      if (path === "/admin/orders") return reply(200, { orders: [row], funnel: [], settings: { enabled: true, priceCentavos: 99900, dailyCap: 5, cutoffHour: 14 }, payments_ready: true, webhook_ready: true, email_ready: false, sms_ready: false });
      if (path === "/admin/orders/" + ID && method === "GET") return reply(200, { order: row, events: [], checks: [] });
      if (path === "/admin/orders/" + ID + "/refund") { if (refuse && !body.by_hand) return reply(502, { error: "There is not enough money in the PayMongo balance for this refund.", by_hand: true }); o.refunded = true; return reply(200, { ok: true, notified: { email: false, sms: false } }); }
      return reply(200, { ok: true });
    };
    ["esrealty_lr_orders_v1", "esrealty_lr_mine_v1"].forEach(k => localStorage.removeItem(k));
    // Answers kept on this phone from before the lists: a pin that is not covered, and a business typed in.
    localStorage.setItem("esrealty_lr_form_v1", JSON.stringify({ lat: 13.695, lon: 121.1284, place: { barangay: "Poblacion IV", town: "Bauan", province: "Batangas" }, pinOk: true, pinBy: "map", pinSaid: true, shops: [], noted: "", again: false, mode: "idea", ideas: ["piggery", ""], about: "", experience: "", lot: { tenure: "Mine", use_now: "Empty", work: "Build new", area: "200 to 500 sqm", sqm: "350", road: "Main road", budget: "\u20b1300,000 to \u20b11 million" }, contact: {}, consent: false, broker: false, listing_id: "", agent_slug: "", key: "key-one" }));

    /* ---- no signal ---- */
    location.hash = "#/location-report?step=6";
    await until(() => q("[data-lr-retry]"));
    chk("no signal at the pay screen: the page says why Pay is off, and offers to try again", /We cannot reach the order desk/.test(text(".lr-dock")) && q("[data-lr-paybtn]").disabled === true, text(".lr-dock"));
    location.hash = "#/location-report?step=5"; await until(() => q(".lr-dock [data-lr-retry]"));
    chk("no signal: the page never says that orders are not open", !/Orders open soon/.test(text("[data-lr]")) && /We cannot reach the order desk/.test(text(".lr-dock")), text(".lr-dock"));
    location.hash = "#/location-report?step=6"; await until(() => q("[data-lr-pay]"));
    location.hash = "#/location-report?step=1"; await until(() => /list of areas did not load/.test(text("[data-lr]")));
    chk("no signal: the list of areas says so, offers to try again, and nothing can be chosen", !!q("[data-lr-retry]") && !q("[data-lr-area-province]") && !q("[data-lr-area]"), text("[data-lr]").slice(0, 300));
    signal = true; q("[data-lr-retry]").click();
    await until(() => q("[data-lr-area-province]") && !q("[data-lr-area-province]").disabled);
    chk("the signal is back: a kept pin that is not covered goes back to the chosen barangay, and the answers stay", saved().pinOk === true && saved().pinBy === "list" && saved().pinSaid === false && saved().lat !== 13.695 && q("[data-lr-area-barangay]").value === "Poblacion IV" && saved().lot.sqm === "350", JSON.stringify(saved()).slice(0, 200));
    location.hash = "#/location-report?step=6"; await wait(200);
    chk("the pay screen does not open before the customer has looked at that pin", text("[data-lr] h1") === "Pin the exact spot" && /step=4$/.test(location.hash), text("[data-lr] h1") + " " + location.hash);
    await until(() => q("[data-lr-confirm]") && !q("[data-lr-confirm]").disabled); q("[data-lr-confirm]").click(); await until(() => /step=5/.test(location.hash));
    location.hash = "#/location-report?step=6";
    await until(() => q(".lr-chk-stop"));
    chk("a business typed in before the lists stops the order before payment, with a way to fix it", /Choose the business from the list/.test(text(".lr-chk-stop")) && !!q('.lr-chk-stop a[href="#/location-report?step=3"]') && q("[data-lr-paybtn]").disabled === true && !q("[data-lr-noted]"), text("[data-lr-checks]") || location.hash + " " + text("[data-lr]"));
    location.hash = "#/location-report?step=3"; await until(() => q("[data-lr-goal]"));
    const best = q('[data-lr-goal] input[name="mode"][value="best"]'); best.checked = true; best.dispatchEvent(new Event("change", { bubbles: true }));
    location.hash = "#/location-report?step=6"; await until(() => q("[data-lr-paybtn]") && !q("[data-lr-paybtn]").disabled);
    chk("with the answers right, Pay works, with the price on it", /999/.test(text("[data-lr-paybtn]")) && !q("[data-lr-pay] [data-lr-retry]"), text("[data-lr-paybtn]"));
    chk("every spot on the list gets the quick report first, about five minutes after paying", /about 5 minutes after you pay/.test(text(".lr-next")) && /Checked report/.test(text(".lr-next")), text(".lr-next"));

    /* ---- the page stayed open past the cut-off ---- */
    {
      const realNow = Date.now, asked = () => sent.filter(s => s.path === "/config").length, was = asked();
      q('[data-lr-pay] [name="email"]').value = "ana@example.com";
      document.dispatchEvent(new Event("visibilitychange")); await wait(150);
      chk("the order desk is not asked again at every glance", asked() === was && /6 PM/.test(text(".lr-next")), text(".lr-next"));
      readyBy = "2026-12-27T04:00:00.000Z"; payBy = new Date(realNow() + 41 * 60000).toISOString();
      Date.now = () => realNow() + 11 * 60000;
      document.dispatchEvent(new Event("visibilitychange")); await until(() => /noon/.test(text(".lr-next")));
      chk("a page left open asks again: the promised time is the new one, and what was typed stays", asked() === was + 1 && !/6 PM/.test(text(".lr-next")) && q('[data-lr-pay] [name="email"]').value === "ana@example.com", asked() - was + " " + text(".lr-next"));
      chk("near the cut-off the page says until when that time holds", /if you pay before \d+ (AM|PM|noon|midnight)/.test(text(".lr-next")), text(".lr-next"));
      Date.now = realNow;
    }

    /* ---- pay: price, contact, an order paid elsewhere ---- */
    const pay = () => q("[data-lr-pay]").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    const fill = (email, phone) => { const n = q("[data-lr-noted]"); if (n && !n.checked) { n.checked = true; n.dispatchEvent(new Event("change", { bubbles: true })); } q('[data-lr-pay] [name="consent"]').checked = true; q('[data-lr-pay] [name="email"]').value = email; q('[data-lr-pay] [name="phone"]').value = phone || ""; };
    const orders = () => sent.filter(s => s.path === "/orders" && s.method === "POST");
    fill("", "+971 50 123 4567"); pay(); await wait(150);
    chk("a number abroad alone is asked for an email, before anything is sent", /outside the Philippines/.test(text('[data-lr-err="email"]')) && orders().length === 0, text('[data-lr-err="email"]'));
    price = 129900; answer = [409, { error: "The price has changed. Look at the new price, then press Pay again", price_centavos: 129900 }];
    fill("ana@example.com"); pay(); await until(() => /1,299/.test(text("[data-lr-paybtn]")));
    chk("the price changed while the page was open: the new one is shown and nothing is charged", /The price is now ₱1,299/.test(text("[data-lr-pay-status]")) && /step=6/.test(location.hash) && orders()[0].body.price_seen === 99900 && q('[data-lr-pay] [name="email"]').value === "ana@example.com", text(".lr-dock"));
    answer = [409, { error: "Please press Pay again", used: true }];
    fill("ana@example.com"); pay(); await until(() => location.hash === HERE);
    const tries = orders().slice(-2);
    chk("an order already paid in another browser: the new question goes out once more, as a new order", tries.length === 2 && tries[0].headers["Idempotency-Key"] === "key-one" && tries[1].headers["Idempotency-Key"] !== "key-one" && tries[1].body.price_seen === 129900, JSON.stringify(tries.map(x => x.headers["Idempotency-Key"])));

    /* ---- back from the payment page ---- */
    await until(() => q("[data-lr-payagain]"));
    chk("back without paying: the answers are still there, and can be changed", saved().sent === NO && saved().lot.sqm === "350" && !!q('a[href="#/location-report?step=6"]'), text("[data-lr]"));
    const key = saved().key;
    q('a[href="#/location-report?step=6"]').click(); await until(() => q("[data-lr-pay]"));
    const before = orders().length; fill("ben@example.com"); pay(); pay(); await until(() => location.hash === HERE);
    chk("two quick presses on Pay send one order", orders().length === before + 1, orders().length - before);
    chk("a changed answer goes to the same order, not a second one", orders().slice(-1)[0].headers["Idempotency-Key"] === key && orders().slice(-1)[0].body.contact.email === "ben@example.com");
    q("[data-lr-payagain]") || await until(() => q("[data-lr-payagain]"));
    q("[data-lr-payagain]").click(); await until(() => text("[data-lr-payagain-status]"));
    chk("PayMongo cannot be asked: no second payment page opens, and the page says so", location.hash === HERE && /PayMongo does not answer/.test(text("[data-lr-payagain-status]")), text("[data-lr-payagain-status]"));
    location.hash = HERE + "?from=pay"; await until(() => /Checking your payment/.test(text("[data-lr]")));
    chk("back from paying, before PayMongo's message: the page checks and does not ask for money again", !q("[data-lr-payagain]") && !/Nothing was charged/.test(text("[data-lr]")), text("[data-lr]"));
    o.status = "paid"; o.paid_at = "2026-12-26T05:00:00.000Z";
    await until(() => q(".lr-stages"), 9000);
    chk("the payment arrives: the page goes on by itself, and the answers are cleared for the next order", !!q(".lr-stages") && !saved().sent && !saved().pinOk && saved().key !== key, JSON.stringify(saved()).slice(0, 120));
    o.status = "expired"; o.pay_asked = false; location.hash = "#/report"; await until(() => q("[data-lr-resend]"));
    chk("the lost-link form asks for the order number only if the customer has it", /Order number, if you have it/.test(text("[data-lr-resend]")));
    location.hash = HERE; await until(() => q("[data-lr-payagain]"));
    chk("ran out, and PayMongo did not answer: never says that nothing was charged", /do not pay again/.test(text("[data-lr]")) && !/Nothing was charged/.test(text("[data-lr]")), text("[data-lr]"));
    o.pay_asked = true; location.hash = "#/report"; await until(() => q("[data-lr-resend]")); location.hash = HERE; await until(() => q("[data-lr-payagain]"));
    chk("ran out, and PayMongo says it is not paid: says so", /Nothing was charged/.test(text("[data-lr]")), text("[data-lr]"));

    /* ---- the order's page: no signal, wrong contact, late, refund ---- */
    location.hash = "#/report"; await until(() => q("[data-lr-resend]"));
    signal = false; o.status = "paid"; o.late = true; o.can_add_facts = true; o.quick_missed = true; location.hash = HERE.replace("TEST0001", "TEST0002"); await until(() => q("[data-lr-retry]")); // an order this page has not read yet
    chk("the order's page without a signal: the order is safe, and there is a way to try again", /Your order is safe/.test(text("[data-lr]")) && !q("[data-lr-resend]"), text("[data-lr]"));
    signal = true; q("[data-lr-retry]").click(); await until(() => q("[data-lr-refund]"));
    chk("Try again opens it", !!q("[data-lr-refund]"));
    chk("a quick report that cannot be made is said, not left silent", /quick report could not be made by itself/.test(text("[data-lr]")), text("[data-lr]"));
    chk("while the order waits, details can still be added", !!q("[data-lr-facts]"));
    chk("a late report: the page says sorry, keeps no old promise and offers the money back", /Your report is late/.test(text(".lr-late")) && !/ready by/.test(text("[data-lr]")), text(".lr-late"));
    q("[data-lr-refund]").click(); await until(() => /We got your request/.test(text(".lr-late")));
    chk("one tap asks for it, with the private code", sent.some(s => /\/refund$/.test(s.path) && s.headers["x-report-code"] === CODE) && !q("[data-lr-refund]"));
    chk("who asked for the money back is not asked for more details, nor promised a report", !q("[data-lr-facts]") && !/A person prepares your report/.test(text("[data-lr]")), text("[data-lr]"));
    chk("the page shows where the link went, half hidden, and lets the customer put it right", /an\*\*\*@example\.com/.test(text(".lr-reach summary")) && q(".lr-reach").open === false, text(".lr-reach summary"));
    q(".lr-reach").open = true; q('[data-lr-contact] [name="email"]').value = "right@example.com"; q("[data-lr-contact]").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await until(() => /ri\*\*\*/.test(text(".lr-reach summary")));
    chk("a new contact is saved and shown", sent.some(s => /\/contact$/.test(s.path) && s.body.email === "right@example.com") && /ri\*\*\*@example\.com/.test(text(".lr-reach summary")), text(".lr-reach summary"));
    o.status = "refunded"; o.late = false; o.refund_state = "claim"; o.refund_link = "https://transfer.paymongo.com/abc"; location.hash = "#/report"; await until(() => q("[data-lr-resend]")); location.hash = HERE;
    await until(() => q('a[href="https://transfer.paymongo.com/abc"]'));
    chk("a refund that waits for the customer has its link on the page", /Choose where it goes/.test(text('a[href="https://transfer.paymongo.com/abc"]')) && /3 days/.test(text("[data-lr]")), text("[data-lr]"));

    /* ---- Filipino ---- */
    o.status = "expired"; o.refund_state = null; q("[data-sf-lang]").click(); await wait(200);
    location.hash = HERE.replace("TEST0001", "TEST0003"); await until(() => q("[data-lr-payagain]"));
    q("[data-lr-payagain]").click(); await until(() => text("[data-lr-payagain-status]"));
    chk("the server's messages are read in Filipino too", /Hindi sumasagot ang PayMongo/.test(text("[data-lr-payagain-status]")), text("[data-lr-payagain-status]"));
    chk("the page tells a screen reader that it is in Filipino", !!q('[data-lr][lang="fil"]'));
    location.hash = "#/location-report?step=1"; await until(() => q(".lr-steps"));
    { const bar = q(".lr-steps"), end = bar.parentElement.getBoundingClientRect().right + 1, out = [...bar.querySelectorAll("li span")].filter(x => x.getBoundingClientRect().right > end); chk("the longer Filipino names of the steps stay inside the page", !out.length, out.map(x => x.textContent).join(", ")); }
    q("[data-sf-lang]").click(); await wait(100);

    /* ---- staff ---- */
    window.ESREALTY_SUPABASE = { auth: { getSession: async () => ({ data: { session: { access_token: "staff-token" } } }) }, from: () => ({ upsert: async () => ({ error: null }) }) };
    location.hash = ""; localStorage.removeItem("esrealty_v1"); localStorage.removeItem("esrealty_user");
    if (!(await until(() => q("#auth-role"), 4000))) { const signIn = q("[data-sf-auth='signin']"); if (signIn) signIn.click(); await until(() => q("#auth-role"), 4000); }
    q("#auth-role").value = "super-admin"; q("#auth-test").click(); await wait(700);
    window.__ESREALTY_GO('admin'); (await until(() => q('[data-admin-tab="report-orders"]'))).click();
    await until(() => q("[data-ro-open]"), 10000);
    const root = () => text("[data-ro-root]");
    chk("the queue shows who wants the money back, and a quick report that never came", /Wants the money back/.test(root()) && /No quick report yet/.test(root()), text("[data-ro-root] table"));
    q("[data-ro-open]").click(); await until(() => q("#ro-refund"), 10000);
    chk("the order says what the customer waits for, with a way to mark it answered", !!q("[data-ro-answered]") && /No quick report after half an hour/.test(root()));
    q("#ro-refund").value = "late report"; q("#ro-refund-sure").checked = true; q("[data-ro-refund]").click();
    await until(() => q("[data-ro-byhand]"));
    chk("PayMongo refuses the refund: the reason is plain, what was typed stays, and money sent by hand can be recorded", /not enough money/.test(root()) && q("#ro-refund").value === "late report" && !!q("[data-ro-byhand]"), root().slice(-400));
    q("#ro-refund-sure").checked = true; q("[data-ro-byhand]").click();
    await until(() => /Refunded/.test(text("[data-ro-root] .badge")), 8000);
    const byHand = sent.filter(s => /\/admin\/.*\/refund$/.test(s.path));
    chk("recorded as sent back by hand", byHand.length === 2 && byHand[0].body.by_hand === false && byHand[1].body.by_hand === true && /Refunded/.test(root()), JSON.stringify(byHand.map(x => x.body)));
    await until(() => /refunded/i.test(text("[data-ro-open]")), 3000);
    chk("the row in the list beside it follows at once", /refunded/i.test(text("[data-ro-open]")) && !/Wants the money back/.test(text("[data-ro-open]")), text("[data-ro-open]"));
  } catch (e) {
    chk("test ran without error", false, String(e && e.stack || e));
  } finally {
    window.fetch = realFetch; window.ESREALTY_SUPABASE = realSB; localStorage.removeItem("esrealty_lr_form_v1"); localStorage.removeItem("esrealty_lr_orders_v1");
    window.__msOk = window.__msChecks.length > 0 && window.__msChecks.every(c => c.ok);
    window.__msDone = true;
  }
})();
