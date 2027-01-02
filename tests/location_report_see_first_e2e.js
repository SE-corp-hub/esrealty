"use strict";
/* "See first" in a browser (README of report-order, "A free first result before payment"), with the report-order
   function and the sure list stubbed so it runs offline: the last step of the form offers the free first result and
   keeps paying at once as a second choice, the order that is sent, the page while the count is being made, the result
   with two answers open and nine closed, paying from it, and the switch turned off while the form was open.
   With the switch off nothing of this is shown: location_report_e2e checks that. Desktop and phone widths in CI. */
window.__msChecks = [];
window.__msDone = false;
function chk(n, ok, d) { window.__msChecks.push({ name: n, ok: !!ok, detail: d == null ? "" : String(d).slice(0, 300) }); }
(async () => {
  const realFetch = window.fetch;
  const sent = [];
  try {
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const until = async (fn, ms) => { const end = Date.now() + (ms || 8000); while (Date.now() < end) { try { const v = fn(); if (v) return v; } catch (e) { /* not yet */ } await wait(80); } return null; };
    const q = s => document.querySelector(s);
    const qa = s => Array.from(document.querySelectorAll(s));
    const text = s => ((q(s) || {}).textContent || "").replace(/\s+/g, " ").trim();
    const CODE = "Cd4_".repeat(10) + "xyz", NO = "LR-TEST0003";
    // What the job cuts from the sample report for an unpaid order (tests/quick_report_node.js keeps it true).
    const teaser = await (await realFetch("tests/fixtures/location-look-teaser.json")).json();
    let look = "coming", seeFirst = true, off = false, paying = 0;
    const block = (row, rows, col, n) => [].concat(...Array.from({ length: rows }, (x, i) => [row + i, col, n]));
    const AREAS = { v: 1, release: "2026-12-16.0", made: "2026-12-28", borders: "test", lat0: 4, lon0: 116, step: 0.0025, towns: [["Batangas", "Bauan", [["Poblacion IV", 13.7925, 121.0085, block(3914, 6, 2001, 6)]]]] };
    const lot = { tenure: "Mine", use_now: "Empty", work: "Build new", area: "200 to 500 sqm", sqm: "350", road: "Barangay road" };
    const place = { barangay: "Poblacion IV", town: "Bauan", province: "Batangas" };
    const publicOrder = () => ({ order_no: NO, status: "awaiting_payment", product: "location-business-report", price_centavos: 49900, lat: 13.7925, lon: 121.0085, place, goal: { mode: "best" }, lot,
      ready_by: "2026-12-31T04:00:00.000Z", paid_at: null, created_at: "2026-12-30T08:00:00.000Z", can_change_pin: false, can_add_facts: false, question_asked: false, rating: null, contact_hint: "an***@example.com",
      report: null, report_version: 0, quick: null, quick_coming: false, quick_again: false, shops: [], google_key: null,
      look: { state: look, teaser: look === "ready" ? teaser : null, asked_at: "2026-12-30T08:00:00.000Z" } });
    window.fetch = function (url, init) {
      const u = new URL(String(url), location.href), p = u.pathname, method = (init && init.method) || "GET";
      const reply = (code, body) => Promise.resolve(new Response(JSON.stringify(body), { status: code, headers: { "Content-Type": "application/json" } }));
      const body = () => { try { return JSON.parse(init.body); } catch (e) { return {}; } };
      if (/location-snapshot\/sure\.json$/.test(p)) return reply(200, AREAS);
      if (!/\/report-order\//.test(p)) return realFetch.apply(window, arguments);
      const path = p.replace(/^.*\/report-order/, "");
      sent.push({ method, path, body: init && init.body ? body() : null, headers: (init && init.headers) || {} });
      if (path === "/config") return reply(200, { enabled: true, paused: false, price_centavos: 99900, home_price_centavos: 49900, ready_by: "2026-12-31T04:00:00.000Z", seller: { name: "SEA ESTATES", address: "Bauan, Batangas", tin: "" }, notice_version: "2026-12-26", methods: ["qrph"], quick: true, see_first: seeFirst });
      // The office switched the free first result off while this customer was filling in the form.
      if (path === "/orders" && method === "POST" && body().look && off) return reply(409, { error: "The free first result is not offered right now. You can still order the report", look_off: true });
      if (path === "/orders" && method === "POST" && body().look) return reply(201, { ok: true, order_no: NO, code: CODE, look: true, price_centavos: 49900 });
      if (path === "/orders" && method === "POST") return reply(201, { ok: true, order_no: NO, code: CODE, checkout_url: location.origin + location.pathname + "#/report/" + NO + "." + CODE, ready_by: "2026-12-31T04:00:00.000Z", price_centavos: 49900 });
      if (path === "/orders/" + NO && method === "GET") return (init.headers || {})["x-report-code"] === CODE ? reply(200, publicOrder()) : reply(404, { error: "Order not found" });
      if (path === "/orders/" + NO + "/pay") { paying += 1; return reply(200, { ok: true, checkout_url: location.origin + location.pathname + "#/report/" + NO + "." + CODE }); }
      return reply(200, { ok: true });
    };
    const fresh = key => { try { localStorage.removeItem("esrealty_lr_orders_v1"); localStorage.removeItem("esrealty_lr_mine_v1");
      localStorage.setItem("esrealty_lr_form_v1", JSON.stringify({ lat: 13.7925, lon: 121.0085, place, pinOk: true, pinBy: "list", pinSaid: true, light: false, mode: "best", ideas: ["", ""], lot, contact: {}, key })); } catch (e) { /* private mode */ } };
    const orders = () => sent.filter(s => s.path === "/orders" && s.method === "POST");
    const fill = () => { const c = q('[data-lr-pay] [name="consent"]'); if (c) c.checked = true; q('[data-lr-pay] [name="email"]').value = "ana@example.com"; };
    const noted = () => { const n = q("[data-lr-noted]"); if (n) { n.checked = true; n.dispatchEvent(new Event("change", { bubbles: true })); } };
    const submit = () => q("[data-lr-pay]").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));

    /* ---- the last step of the form: the free first result is the main button ---- */
    fresh("key-see-first");
    location.hash = "#/location-report";
    await until(() => q("[data-lr] h1"));
    location.hash = "#/location-report?step=6";
    await until(() => q("[data-lr-pay]") && q("[data-lr-paybtn]") && /See my free result/.test(text("[data-lr-paybtn]")));
    chk("the last step asks to see the result, not to pay", text("[data-lr] h1") === "Review and see your result" && text("[data-lr-paybtn]") === "See my free result" && q("[data-lr-paybtn]").type === "submit", text("[data-lr] h1") + " | " + text("[data-lr-paybtn]"));
    chk("the step bar does not call this step \"Pay\"", text(".lr-steps li.now") === "Result" && !/Pay/.test(text(".lr-steps")), text(".lr-steps"));
    const now = q("[data-lr-paynow]");
    chk("it says that nothing is paid now, and keeps paying at once as a second choice", /Nothing to pay now\./.test(text(".lr-dock")) && !!now && /Or pay ₱499 now/.test(now.textContent) && now.getBoundingClientRect().height >= 44, text(".lr-dock"));
    chk("Enter in a field can never open a payment: the only button that sends the form is the free one", !!now && now.type === "button" && qa('[data-lr-pay] button[type="submit"], [data-lr-pay] button:not([type])').length === 1 && q('[data-lr-pay] button[type="submit"]') === q("[data-lr-paybtn]"));
    chk("what happens next starts with the free first result, and says that payment is a choice", /Free first result ?in about 5 minutes, nothing to pay/.test(text(".lr-next")) && /You pay only if you want the full report/.test(text(".lr-next")), text(".lr-next").slice(0, 200));
    chk("the price of the full report is still in sight", /₱499/.test(text(".lr-order")), text(".lr-order").slice(0, 200));
    chk("the notes of the check are not headed \"before you pay\"", !q("[data-lr-checks] h2") || text("[data-lr-checks] h2") === "Read this first", text("[data-lr-checks] h2"));
    noted(); submit(); await wait(150);
    chk("the privacy box is asked for a free result too", orders().length === 0, orders().length);
    fill(); submit();
    await until(() => /^#\/report\/LR-TEST0003\./.test(location.hash));
    const first = orders()[0];
    chk("the order is sent as a free first result, with the price that was shown", !!first && first.body.look === true && first.body.price_seen === 49900 && first.body.lat === 13.7925 && first.body.contact.email === "ana@example.com" && orders().length === 1, first && JSON.stringify([first.body.look, first.body.price_seen]));
    chk("the page goes to the order, never to a payment page", /^#\/report\/LR-TEST0003\./.test(location.hash) && paying === 0, location.hash.slice(0, 30));

    /* ---- while the computer counts ---- */
    await until(() => q(".lr-first") && /Your free first result/.test(text("[data-lr] h1")));
    chk("while the count is made the page says so, and says that nothing was paid", /Your free first result/.test(text("[data-lr] h1")) && /Poblacion IV, Bauan, Batangas/.test(text(".lr-first")) && !!q(".lr-first [role=\"status\"], .lr-first .lr-quickwait, .lr-first .lr-first-wait") && !/Payment received/.test(text("[data-lr]")), text(".lr-first").slice(0, 240));
    chk("the customer can pay from the first second", !!q("[data-lr-payagain]") && /Open the full report, ₱499/.test(text("[data-lr-payagain]")) && q("[data-lr-payagain]").getBoundingClientRect().height >= 44, text("[data-lr-payagain]"));
    chk("the link of the page is offered to keep", /Keep this page/.test(text(".lr-first")) && !!q("[data-lr-copy]"), "");

    /* ---- the result: the page asks again by itself ---- */
    look = "ready";
    await until(() => q(".lr-first-open"), 16000);
    await until(() => new RegExp(teaser.score + " ?out of 100").test(text(".lr-first")), 5000);   // the number counts up
    const page = text(".lr-first");
    chk("the result arrives without a reload, with the score", !!q(".lr-first-open") && new RegExp(teaser.score + " ?out of 100").test(page) && page.indexOf(teaser.lead) !== -1, page.slice(0, 200));
    chk("it says that a computer made it and a person has not checked it", /A first count by computer from the map\. A person has not checked it yet\./.test(page));
    chk("two answers are open, in full", qa(".lr-first-open").length === 2 && teaser.open.every(x => page.indexOf(x.q) !== -1 && page.indexOf(x.a) !== -1), qa(".lr-first-open").length);
    chk("the other nine show their question and a lock, and no answer", qa(".lr-first-lock").length === 9 && teaser.locked.every(x => page.indexOf(x.q) !== -1) && qa(".lr-first-lock").every(n => n.querySelector("svg") && n.textContent.replace(/\s+/g, " ").trim().length < 60), qa(".lr-first-lock").length);
    chk("no business is named and no money figure is shown before payment", !/Water refilling|Sari-sari|Laundry|Bakery|Pharmacy/i.test(page) && !/₱[\d,]+ (a month|to open)/.test(page), page.slice(0, 120));
    chk("it lists what the full report adds, and promises no income", /In the full report/.test(page) && /A person checks it before it is final/.test(page) && /does not promise income/.test(page) && !/guarantee|sure to succeed/i.test(page));
    chk("the refund rule stands beside the button", /Full refund if the data is too thin or the report is late/.test(page));
    chk("the result does not scroll sideways", document.documentElement.scrollWidth <= innerWidth + 1, document.documentElement.scrollWidth + " of " + innerWidth);
    q("[data-lr-payagain]").click();
    await until(() => paying === 1); await wait(400);   // the page then goes where the answer says: here, to itself
    const pay = sent.filter(s => /\/pay$/.test(s.path))[0];
    chk("the button asks for the payment page of this same order, with its key", paying === 1 && !!pay && pay.headers["x-report-code"] === CODE && orders().length === 1, paying);

    /* ---- switched off while the form was open ---- */
    off = true; fresh("key-see-first-2");
    location.hash = "#/location-report?step=6";
    await until(() => q("[data-lr-pay]") && /See my free result/.test(text("[data-lr-paybtn]")));
    noted(); fill(); submit();
    await until(() => /Pay ₱499/.test(text("[data-lr-paybtn]")));
    chk("when the free first result was switched off meanwhile the page says so and offers to pay, and nothing is charged", /The free first result is not offered right now\. You can still order the report/.test(text("[data-lr-pay-status]")) && /Pay ₱499/.test(text("[data-lr-paybtn]")) && !q("[data-lr-paynow]") && /step=6/.test(location.hash) && paying === 1, text("[data-lr-pay-status]") + " | " + text("[data-lr-paybtn]"));
    chk("the answers are still in the form", q('[data-lr-pay] [name="email"]').value === "ana@example.com", q('[data-lr-pay] [name="email"]').value);
  } catch (e) {
    chk("test ran without error", false, String(e && e.stack || e));
  } finally {
    window.fetch = realFetch;
    window.__msOk = window.__msChecks.length > 0 && window.__msChecks.every(c => c.ok);
    window.__msDone = true;
  }
})();
