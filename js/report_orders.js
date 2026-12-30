/* Back office > Brokerage > Report orders: the queue of paid Location Business Report orders.
 *
 * Staff see what is due and when, start an order, download the file the report maker needs
 * (no customer contact details in it), load the finished report, have the program check it,
 * preview it as the customer will see it, publish, refund, record the invoice number and fetch
 * the customer's private link. The Super Admin also holds the switch, the price, the daily cap
 * and the seller details here.
 *
 * Every call goes to the report-order function with the signed-in person's token; the function
 * checks the role again. The settings are one row of site_settings (key locationReport), which
 * only a Super Admin may write. This file draws inside its own box and never calls the app's
 * render, so typing in the report box is not lost when something else redraws.
 *
 * UMD: the browser gets window.ESREALTY_REPORT_ORDERS, Node gets the pure helpers for the test. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(null);
  else root.ESREALTY_REPORT_ORDERS = factory(root);
})(typeof self !== "undefined" ? self : this, function (win) {
  "use strict";

  var STATUS = { awaiting_payment: "Waiting for payment", paid: "Paid, not started", preparing: "Being prepared", ready: "Delivered", refunded: "Refunded", expired: "Not paid in time" };
  var FUNNEL = [["snapshot", "Saw the free numbers"], ["order_started", "Started an order"], ["look", "Asked for the free first result"], ["paid", "Paid"], ["delivered", "Delivered"], ["refunded", "Refunded"], ["broker_lead", "Asked for a broker"]];

  function esc(v) { return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function peso(centavos) { return "\u20b1" + new Intl.NumberFormat("en-PH", { maximumFractionDigits: 2 }).format((Number(centavos) || 0) / 100); }
  function manila(iso) {
    if (!iso) return "";
    try { return new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(iso)); } catch (e) { return String(iso); }
  }

  /* How long until the report is due, in words. Only paid orders that are not delivered have a clock. */
  function timeLeft(order, nowMs) {
    if (!order || !order.ready_by || ["paid", "preparing"].indexOf(order.status) === -1) return { text: "", late: false };
    var mins = Math.round((new Date(order.ready_by).getTime() - nowMs) / 60000), late = mins < 0, m = Math.abs(mins);
    var words = m >= 120 ? Math.round(m / 60) + " hours" : m >= 60 ? "1 hour" + (m > 60 ? " " + (m - 60) + " min" : "") : m + " min";
    return { text: late ? "Late by " + words : words + " left", late: late };
  }

  /* "See first": saw the free first result of their own spot and has not paid. Someone to follow up, but only when
   * they ticked that a broker may contact them. */
  function sawFirst(order) { return !!order && !!order.look_asked_at && (order.status === "awaiting_payment" || order.status === "expired"); }
  function mayCall(order) { return sawFirst(order) && order.broker_followup === true; }

  /* What the customer waits for, besides the report. Staff clear it with "Mark as answered", or by doing it. */
  var ASKS = { refund: "Wants the money back", wrong: "Says something is wrong", question: "Asked a question", shops: "Marked shops" };
  function waitsFor(order) { return ((order && order.asks) || []).map(function (a) { return ASKS[a] || a; }); }
  /* A paid order whose quick report should have come by now. The program that makes it may be off. */
  function quickMissing(order, nowMs) {
    return !!order && order.status === "paid" && !!order.paid_at && !order.quick_at && !order.quick_note && nowMs - new Date(order.paid_at).getTime() > 30 * 60000;
  }
  /* A refund PayMongo could not finish must be sent again: the customer still waits for the money. */
  function refundFailed(order) { return !!order && order.status === "refunded" && order.refund_state === "failed"; }
  var REFUND = { sent: "sent, waiting for the bank", claim: "the customer still has to choose where the money goes (within 3 days)", done: "arrived", failed: "did not arrive, send it again" };

  /* Paid work first (the one due soonest on top), with finished orders whose customer waits for something,
     then unpaid, then finished, newest first. */
  function sortQueue(orders) {
    var rank = function (o) { return o.status === "paid" || o.status === "preparing" ? 0 : refundFailed(o) || (o.asks || []).length ? 1 : sawFirst(o) ? 2 : o.status === "awaiting_payment" ? 3 : 4; };
    return orders.slice().sort(function (a, b) {
      var d = rank(a) - rank(b);
      if (d) return d;
      if (rank(a) === 0) return String(a.ready_by || "").localeCompare(String(b.ready_by || ""));
      return String(b.created_at || "").localeCompare(String(a.created_at || ""));
    });
  }

  function funnelTotals(rows) {
    var out = {};
    (rows || []).forEach(function (r) { out[r.step] = (out[r.step] || 0) + (Number(r.n) || 0); });
    return out;
  }

  /* A city that stands as its own province ("Cebu City, Cebu City") is named once. */
  function placeName(p) { return [p.barangay, p.town, p.province].filter(function (x, i, all) { return x && all.indexOf(x) === i; }).join(", "); }

  /* What the report maker needs, and nothing that identifies the customer. */
  function makerFile(o, checks) {
    return {
      order_no: o.order_no, lat: o.lat, lon: o.lon, place: o.place || {}, goal: o.goal || {}, lot: o.lot || {}, facts: o.facts || {}, shops: o.shops || [], checks: checks || [],
      language_of_customer: o.lang || "en", ready_by: o.ready_by || null, paid_at: o.paid_at || null,
      steps: [
        "python tools/location/loc.py data " + o.lat + " " + o.lon + " > data.json",
        "python tools/location/loc.py near " + o.lat + " " + o.lon,
        "Save this file as order.json, so the shops that were checked count: node tools/location/draft_report.js data.json " + o.order_no + " order.json > report.json",
        "Write every sentence marked WRITE, using only figures from data.json and the near output, then load report.json in Report orders.",
        "Or, when the order has a quick report, press Start from the quick report in Report orders and correct it there.",
      ],
    };
  }

  /* The quick report as the starting point of the checked one: the same record without its
     "not yet checked" mark. The person corrects it against Google Maps, then publishes. */
  function fromQuick(report) {
    var r = JSON.parse(JSON.stringify(report || {}));
    if (r.about) { delete r.about.quick; delete r.about.quick_notes; }
    return r;
  }

  /* The shops a person should call, look up or visit for one order: those the customer spoke about first, then
     the nearest competitors of the asked business and of the best ones, once each. `checks` are the office's own
     answers of the last 180 days. A shop needs its id and its place, so the answer can be kept for later orders. */
  function shopsToCheck(order, checks) {
    var r = (order && (order.quick_report || order.report)) || {}, seen = {}, out = [], word = {}, ours = {};
    ((order && order.shops) || []).forEach(function (x) { if (x.id) word[x.id] = x.state; });
    (checks || []).forEach(function (x) { ours[x.id] = x; });
    (r.businesses || []).slice().sort(function (a, b) { return (b.asked ? 1 : 0) - (a.asked ? 1 : 0); }).slice(0, 5).forEach(function (b) {
      (b.gone || []).concat(b.rivals || []).forEach(function (x) {
        if (!x.id || !x.at || seen[x.id]) return; seen[x.id] = 1;
        out.push({ id: x.id, name: x.name, km: x.km, at: x.at, kind: b.name, asked: !!b.asked, said: word[x.id] || "", state: ours[x.id] ? ours[x.id].state : "", on: ours[x.id] ? ours[x.id].on : "" });
      });
    });
    return out.sort(function (a, b) { return (b.said ? 1 : 0) - (a.said ? 1 : 0) || (b.asked ? 1 : 0) - (a.asked ? 1 : 0) || a.km - b.km; }).slice(0, 24);
  }

  function settingsFromForm(get) {
    var price = Math.round(Number(get("price")) * 100), cap = Math.round(Number(get("cap"))), cutoff = Math.round(Number(get("cutoff")));
    // The lighter report for the areas outside the sure list: its own switch and its own price (499 when left empty).
    var light = get("lightPrice") == null || get("lightPrice") === "" ? 49900 : Math.round(Number(get("lightPrice")) * 100);
    // Batangas has its own two prices (499 and 299 when left empty).
    // "See first": a free first result before payment, and the most of them in one day (40 when left empty).
    var looks = get("lookCap") == null || get("lookCap") === "" ? 40 : Math.round(Number(get("lookCap")));
    var home = get("homePrice") == null || get("homePrice") === "" ? 49900 : Math.round(Number(get("homePrice")) * 100);
    var homeLight = get("homeLightPrice") == null || get("homeLightPrice") === "" ? 29900 : Math.round(Number(get("homeLightPrice")) * 100);
    var problems = [];
    if (!(home >= 2000 && home <= 10000000)) problems.push("The Batangas price must be between \u20b120 and \u20b1100,000.");
    if (!(homeLight >= 2000 && homeLight <= 10000000)) problems.push("The Batangas price of the lighter report must be between \u20b120 and \u20b1100,000.");
    if (!(price >= 2000 && price <= 10000000)) problems.push("The price must be between \u20b120 and \u20b1100,000.");
    if (!(light >= 2000 && light <= 10000000)) problems.push("The price of the lighter report must be between \u20b120 and \u20b1100,000.");
    if (!(cap >= 0 && cap <= 200)) problems.push("The daily cap must be between 0 and 200. Use 0 to pause orders.");
    if (!(cutoff >= 6 && cutoff <= 20)) problems.push("The cut-off hour must be between 6 and 20.");
    if (!(looks >= 0 && looks <= 500)) problems.push("The free first results a day must be between 0 and 500.");
    return { problems: problems, value: { enabled: get("enabled") === true, quick: get("quick") !== false, priceCentavos: price, lighter: get("lighter") === true, lightPriceCentavos: light, seeFirst: get("seeFirst") === true, lookCap: looks, homePriceCentavos: home, homeLightPriceCentavos: homeLight, dailyCap: cap, cutoffHour: cutoff, sellerName: String(get("sellerName") || "").trim().slice(0, 160), sellerAddress: String(get("sellerAddress") || "").trim().slice(0, 240), sellerTin: String(get("sellerTin") || "").trim().slice(0, 40) } };
  }

  var pure = { STATUS: STATUS, timeLeft: timeLeft, sortQueue: sortQueue, funnelTotals: funnelTotals, waitsFor: waitsFor, quickMissing: quickMissing, sawFirst: sawFirst, mayCall: mayCall, refundFailed: refundFailed, makerFile: makerFile, fromQuick: fromQuick, shopsToCheck: shopsToCheck, settingsFromForm: settingsFromForm, peso: peso };
  if (!win) return pure;

  /* ---------------- browser part ---------------- */
  var el = null, opts = {}, list = null, listError = "", one = null, openId = "", busy = false, checked = null, draft = "", lastLoad = 0, byHand = "", refundWhy = "";

  function api() { return String(win.ESREALTY_API_BASE || "").replace(/\/listing-api\/api$/, "/report-order"); }
  function token() {
    var sb = win.ESREALTY_SUPABASE;
    if (!sb) return Promise.resolve("");
    return sb.auth.getSession().then(function (r) { return r.data && r.data.session ? r.data.session.access_token : ""; }, function () { return ""; });
  }
  function call(method, path, body) {
    return token().then(function (t) {
      if (!t) throw new Error("Sign in again to continue.");
      var h = { Accept: "application/json", Authorization: "Bearer " + t };
      if (body !== undefined) h["Content-Type"] = "application/json";
      return fetch(api() + path, { method: method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) { var e = new Error(data.error || (res.status === 404 ? "The report-order function is not deployed yet." : "The request failed (" + res.status + ").")); e.problems = data.problems; e.byHand = data.by_hand === true; e.status = res.status; throw e; }
        return data;
      });
    });
  }
  function toast(msg, kind) { if (opts.toast) opts.toast(msg, kind); }
  function alive() { return el && el.isConnected; }

  function loadList() {
    listError = ""; lastLoad = Date.now();
    return call("GET", "/admin/orders").then(function (d) { list = d; }, function (e) { listError = e.message; }).then(draw);
  }
  /* The list stands beside the open order: its row follows what was done here, without asking for the whole list. */
  function freshRow(o) {
    var row = o && ((list && list.orders) || []).filter(function (x) { return x.id === o.id; })[0];
    if (row) Object.keys(row).forEach(function (k) { if (k in o) row[k] = o[k]; });
  }
  function loadOne(id) {
    openId = id; one = null; checked = null; draft = ""; byHand = ""; refundWhy = ""; draw();
    return call("GET", "/admin/orders/" + id).then(function (d) { if (openId === id) one = d; freshRow(d.order); }, function (e) { toast(e.message, "err"); openId = ""; }).then(draw);
  }

  function ready(flag, yes, no) { return '<span class="badge ' + (flag ? "green" : "gold") + '">' + esc(flag ? yes : no) + '</span>'; }
  function stat(label, value) { return '<div class="ls-stat"><div class="ls-stat-v">' + esc(value) + '</div><div class="ls-stat-l dim">' + esc(label) + '</div></div>'; }
  function askBadges(o) { return waitsFor(o).concat(refundFailed(o) ? ["Refund did not arrive"] : []).map(function (w) { return ' <span class="badge red">' + esc(w) + '</span>'; }).join(""); }
  function badge(o) {
    var t = timeLeft(o, Date.now()), tone = o.status === "ready" ? "green" : o.status === "refunded" || o.status === "expired" || t.late ? "red" : "gold";
    return '<span class="badge ' + tone + '">' + esc(STATUS[o.status] || o.status) + '</span>';
  }
  function question(o) {
    var g = o.goal || {};
    return g.mode === "idea" ? "Idea: " + (g.ideas || []).filter(Boolean).join(", ") + (g.about ? ". Sells: " + g.about : "") + (g.experience ? ". Ran one before: " + g.experience : "") : "Best business for the spot";
  }
  function placeText(o) { var p = o.place || {}; return placeName(p) || p.label || (Number(o.lat).toFixed(4) + ", " + Number(o.lon).toFixed(4)); }

  function settingsCard(s) {
    if (!opts.superAdmin) return '<p class="dim tiny">The switch, price and seller details are set by the Super Admin.</p>';
    var f = function (id, label, value, attrs, hint) { return '<div class="field"><label for="ro-' + id + '">' + esc(label) + '</label><input class="input" id="ro-' + id + '" value="' + esc(value) + '" ' + (attrs || "") + '>' + (hint ? '<p class="dim tiny">' + esc(hint) + '</p>' : "") + '</div>'; };
    return '<div class="card card-pad mb-24"><h3>Page settings</h3>' +
      '<label class="row mt-8" style="gap:10px;align-items:center;min-height:44px"><input type="checkbox" id="ro-enabled"' + (s.enabled ? " checked" : "") + ' style="width:20px;height:20px"><span><b>The page is open to the public</b><br><span class="dim tiny">Off: only signed-in staff can place a test order. Turn it on only after the lawyer\u2019s go-ahead, with live PayMongo keys and a working notice channel.</span></span></label>' +
      '<label class="row mt-8" style="gap:10px;align-items:center;min-height:44px"><input type="checkbox" id="ro-quick"' + (s.quick !== false ? " checked" : "") + ' style="width:20px;height:20px"><span><b>Quick report a few minutes after payment</b><br><span class="dim tiny">Written automatically from the map figures and shown to the customer as not yet checked, until you publish the checked report. Off: the customer waits for the checked report only.</span></span></label>' +
      '<label class="row mt-8" style="gap:10px;align-items:center;min-height:44px"><input type="checkbox" id="ro-lighter"' + (s.lighter ? " checked" : "") + ' style="width:20px;height:20px"><span><b>Sell the lighter report outside the sure areas</b><br><span class="dim tiny">On: every barangay where people live can order. A spot outside the sure areas gets the lighter report at its own price: people, spending, way in and ground as usual, shops not compared, no score. Off: only the sure areas can order.</span></span></label>' +
      '<label class="row mt-8" style="gap:10px;align-items:center;min-height:44px"><input type="checkbox" id="ro-seeFirst"' + (s.seeFirst ? " checked" : "") + ' style="width:20px;height:20px"><span><b>Free first result before payment</b><br><span class="dim tiny">On: the form offers \u201cSee my free result\u201d first. The customer sees the score of their own spot, two of the eleven answers and how the rest came out, then pays to open the full report. Needs the quick report. No AI check is used for a free result. The link goes by email; a text is sent only when the customer gave no email.</span></span></label>' +
      '<div class="grid grid-2 mt-16">' + f("homePrice", "Full report in Batangas, pesos", ((s.homePriceCentavos || 49900) / 100), 'type="number" min="20" max="100000" step="1" inputmode="numeric"') +
      f("price", "Full report elsewhere, pesos", (s.priceCentavos / 100), 'type="number" min="20" max="100000" step="1" inputmode="numeric"') +
      f("homeLightPrice", "Lighter report in Batangas, pesos", ((s.homeLightPriceCentavos || 29900) / 100), 'type="number" min="20" max="100000" step="1" inputmode="numeric"', "Used only while the lighter report is on.") +
      f("lightPrice", "Lighter report elsewhere, pesos", ((s.lightPriceCentavos || 49900) / 100), 'type="number" min="20" max="100000" step="1" inputmode="numeric"', "Used only while the lighter report is on.") + '</div><div class="grid grid-3 mt-8">' +
      f("cap", "Orders a day", s.dailyCap, 'type="number" min="0" max="200" step="1" inputmode="numeric"', "0 pauses new orders.") +
      f("cutoff", "Same-day cut-off hour", s.cutoffHour, 'type="number" min="6" max="20" step="1" inputmode="numeric"', "Paid before this hour: ready by 6 PM. Later: 12 noon next day.") +
      f("lookCap", "Free first results a day", s.lookCap == null ? 40 : s.lookCap, 'type="number" min="0" max="500" step="1" inputmode="numeric"', "Used only while the free first result is on. Paid orders are always counted first.") + '</div>' +
      '<div class="grid grid-3 mt-8">' + f("sellerName", "Seller name on the pay page", s.sellerName, 'maxlength="160"') + f("sellerAddress", "Seller address", s.sellerAddress, 'maxlength="240"') + f("sellerTin", "TIN", s.sellerTin, 'maxlength="40"') + '</div>' +
      '<button type="button" class="btn btn-primary mt-16" data-ro-save-settings>Save settings</button> <span class="dim tiny" data-ro-settings-status role="status"></span></div>';
  }

  function listHtml() {
    if (listError) return { below: "", list: '<div class="office-clear"><b>The orders could not be loaded</b><span>' + esc(listError) + '</span><button type="button" class="btn btn-ghost" data-ro-reload>Try again</button></div>' };
    if (!list) return { below: "", list: '<div class="card card-pad" role="status">Loading the report orders\u2026</div>' };
    var s = list.settings || {}, totals = funnelTotals(list.funnel), orders = sortQueue(list.orders || []);
    var due = orders.filter(function (o) { return o.status === "paid" || o.status === "preparing"; });
    var waits = orders.filter(function (o) { return (o.asks || []).length || refundFailed(o); }).length;
    var says = [due.length ? due.length + (due.length === 1 ? " report is due" : " reports are due") : "No report is due", waits ? waits + (waits === 1 ? " customer waits" : " customers wait") + " for an answer" : ""].filter(Boolean).join(", ") + ".";
    var html = '<p class="office-tags"><span class="badge ' + (s.enabled ? "green" : "gold") + '">' + (s.enabled ? "Open to the public" : "The page is switched off") + '</span><span>' + esc(says) + '</span></p>';
    if (!orders.length) html += '<div class="office-clear"><b>No orders yet</b><span>While the page is off you can place a test order yourself: stay signed in, open the public site and go to #/location-report.</span></div>';
    else {
      var groups = [["To do", []], ["Saw the free result, not paid", []], ["Not paid yet", []], ["Finished", []]];
      orders.forEach(function (o) { groups[o.status === "paid" || o.status === "preparing" || refundFailed(o) || (o.asks || []).length ? 0 : sawFirst(o) ? 1 : o.status === "awaiting_payment" ? 2 : 3][1].push(o); });
      html += groups.map(function (g) { return g[1].length ? '<section class="office-rows"><h2>' + g[0] + ' <span>' + g[1].length + '</span></h2><ul>' + g[1].map(rowHtml).join("") + '</ul></section>' : ""; }).join("");
    }
    var setup = '<p>What works now:</p><p class="mt-8" style="display:flex;flex-wrap:wrap;gap:8px">' + ready(list.payments_ready, "PayMongo key set", "No PayMongo key") + ready(list.webhook_ready, "Webhook secret set", "No webhook secret") + ready(list.email_ready, "Email notices on", "No email service") + ready(list.sms_ready, "SMS notices on", "No SMS service") + ready(list.google_ready, "Google Maps list on", "Google Maps list off") + '</p>' +
      (list.google_key ? '<p class="mt-16"><button type="button" class="btn btn-ghost" data-ro-google>Try the Google list</button></p>' : "") +
      (!list.email_ready && !list.sms_ready ? '<p class="dim mt-8">With no email or SMS service the customer still sees the link on screen after paying. Use \u201cGet the customer\u2019s link\u201d on an order to send it by hand.</p>' : "");
    return { list: html, below: fold("visits", "Visits to the page, last 30 days", '<div class="ls-stat-row">' + FUNNEL.map(function (f) { return stat(f[1], totals[f[0]] || 0); }).join("") + '</div>') + fold("setup", "Prices, settings and connections", setup + '<div class="mt-16">' + settingsCard(s) + '</div>') };
  }
  function rowHtml(o) {
    var t = timeLeft(o, Date.now()), flags = waitsFor(o).concat(refundFailed(o) ? ["Refund did not arrive"] : [], quickMissing(o, Date.now()) ? ["No quick report yet"] : []);
    return '<li class="office-row' + (o.id === openId ? " on" : "") + '"><button type="button" class="office-row-open" data-ro-open="' + esc(o.id) + '"' + (o.id === openId ? ' aria-current="true"' : "") + '><span class="office-row-top"><b>' + esc(placeText(o)) + '</b><span' + (t.late ? ' class="office-row-flag late"' : "") + '>' + esc(t.text || (o.delivered_at ? "Sent " + manila(o.delivered_at) : "")) + '</span></span>' +
      '<span class="office-row-sub">' + esc(question(o)) + '</span><span class="office-row-sub">' + esc(o.order_no) + ', ' + esc(sawFirst(o) ? "saw the free result " + manila(o.look_asked_at) + (mayCall(o) ? ", a broker may contact them" : ", did not ask to be contacted") : String(STATUS[o.status] || o.status).toLowerCase()) + '</span>' + (flags.length ? '<span class="office-row-flag late">' + esc(flags.join(", ")) + '</span>' : "") + '</button></li>';
  }
  /* Parts that open and close. What a person opened stays open when the page is drawn again. */
  var folds = {};
  function fold(key, title, html, open) { return html ? '<details class="office-fold" data-ro-fold="' + key + '"' + ((key in folds ? folds[key] : open) ? " open" : "") + '><summary><span>' + esc(title) + '</span></summary>' + html + '</details>' : ""; }

  function detailHtml() {
    if (!one) return '<div class="card card-pad" role="status">Loading the order\u2026</div>';
    var o = one.order, t = timeLeft(o, Date.now()), paidWork = o.status === "paid" || o.status === "preparing", canReport = paidWork || o.status === "ready";
    var kv = function (k, v) { return v ? '<div><dt>' + esc(k) + '</dt><dd>' + v + '</dd></div>' : ""; };
    var pairs = function (obj) { return Object.keys(obj || {}).filter(function (k) { return obj[k] !== "" && obj[k] != null; }).map(function (k) { return esc(k) + ": " + esc(Array.isArray(obj[k]) ? obj[k].join(", ") : obj[k]); }).join("<br>"); };
    var next = refundFailed(o) ? ["The refund did not arrive", "Send it again below, under Invoice and refund."] : o.status === "paid" ? ["Start the report", "The customer paid and reads the quick report until yours is ready."] : o.status === "preparing" ? ["Load the checked report and publish it", "The steps are below."] : o.status === "ready" ? ["Nothing to do", "The customer has the report."] : mayCall(o) ? ["Follow up", "This customer saw the free first result of their spot and has not paid. They ticked that a broker may contact them."] : sawFirst(o) ? ["Nothing to do", "This customer saw the free first result and has not paid. They did not ask to be contacted, so do not call or message them."] : o.status === "awaiting_payment" ? ["Wait for the payment", "Nothing to prepare yet."] : ["Nothing to do", "This order is closed."];
    var html = '<button type="button" class="btn btn-ghost office-back" data-ro-back>Back to the orders</button>' +
      '<div class="office-item-head"><div><h2>' + esc(placeText(o)) + '</h2><p>' + esc(o.order_no) + '</p></div>' + badge(o) + '</div>' +
      '<div class="office-next"><span>Next step</span><b>' + esc((o.asks || []).length ? "Answer the customer" : next[0]) + '</b><p>' + ((o.asks || []).length ? askBadges(o) : esc(next[1])) + '</p>' +
      (t.text ? '<p class="office-row-flag' + (t.late ? " late" : "") + '">' + esc(t.text) + ', due ' + esc(manila(o.ready_by)) + '</p>' : "") +
      (quickMissing(o, Date.now()) ? '<p>No quick report after half an hour. Look at the run called \u201cLocation report - quick report\u201d on GitHub, or prepare this one by hand.</p>' : "") +
      '<div class="office-buttons">' + ((o.asks || []).length ? '<button type="button" class="btn btn-ghost" data-ro-answered>Mark as answered</button>' : "") +
      (o.status === "paid" ? '<button type="button" class="btn btn-primary" data-ro-start>Start work on it</button>' : "") +
      (canReport ? '<button type="button" class="btn btn-ghost" data-ro-maker>Download the file for the report maker</button>' : "") +
      (o.status !== "awaiting_payment" && o.status !== "expired" ? '<button type="button" class="btn btn-ghost" data-ro-link>Get the customer\u2019s link</button>' : "") + '</div>' +
      '<p data-ro-link-out role="status" style="overflow-wrap:anywhere"></p></div>' + fold("order", "About the order", '<dl class="office-facts">' +
      kv("Spot", esc(placeText(o)) + ' <a href="https://www.google.com/maps?q=' + encodeURIComponent(o.lat + "," + o.lon) + '" target="_blank" rel="noopener">Open in Google Maps</a>') +
      kv("Pin", esc(o.lat + ", " + o.lon) + (o.pin_changes ? " (changed once by the customer)" : "")) +
      kv("Question", esc(question(o))) + kv("About the lot", pairs(o.lot)) + kv("Extra answers", pairs(o.facts)) + kv("Shops, the customer says", (o.shops || []).map(function (x) { return esc(x.name) + ": " + (x.state === "new" ? "missing from the map" + (x.kind ? " (" + esc(x.kind) + ")" : "") : esc(x.state)); }).join("<br>")) + kv("Follow-up question", esc(o.question || "")) +
      kv("Customer", esc([o.contact_name, o.contact_email, o.contact_phone].filter(Boolean).join(", ")) + (o.lang === "fil" ? " (reads the pages in Filipino)" : "")) +
      kv("Broker follow-up", o.broker_followup ? "Asked for a broker to call" : "") + kv("From listing", esc(o.listing_id || "")) +
      kv("Report", (o.place || {}).report === "lighter" ? "Lighter report (outside the sure areas): no score, shops not compared" : "") +
      kv("Free first result", o.look_asked_at ? esc("Asked " + manila(o.look_asked_at) + (o.paid_at ? ", paid after it" : o.look_teaser ? ", shown to the customer" : o.quick_note ? ", could not be counted: " + o.quick_note : ", being counted")) : "") +
      kv("Paid", o.paid_at ? esc(peso(o.price_centavos) + " on " + manila(o.paid_at) + (o.payment_method ? " by " + o.payment_method : "")) : "") +
      kv("Quick report", o.quick_at ? esc("Shown to the customer since " + manila(o.quick_at) + ", marked as not yet checked") : o.quick_note ? esc("Not made: " + o.quick_note + ". Prepare this one by hand.") : "") +
      kv("Delivered", o.delivered_at ? esc(manila(o.delivered_at) + ", version " + o.report_version + (o.first_opened_at ? ", opened " + manila(o.first_opened_at) : ", not opened yet")) : "") +
      kv("Rating", o.rating ? esc(o.rating + " of 5") : "") + kv("Refund", o.refunded_at ? esc(manila(o.refunded_at) + ": " + (o.refund_reason || "") + (REFUND[o.refund_state] ? ". The money: " + REFUND[o.refund_state] : "")) + (o.refund_state === "claim" && o.refund_link ? '<br><a href="' + esc(o.refund_link) + '" target="_blank" rel="noopener">The customer\u2019s refund link</a>, if you need to send it by hand' : "") : "") + '</dl>', true);

    if (canReport) html += fold("ai", "What the AI check marked", aiHtml(o)) + fold("shops", "Shops to check", shopsHtml(o));
    if (canReport) {
      html += fold("load", o.status === "ready" ? "Publish a corrected report" : "Load the finished report", '<div>' +
        '<p class="dim mt-8">Choose report.json or paste it below. The program checks its shape and refuses any figure in a sentence that the calculator did not produce.</p>' +
        (o.quick_report && o.status !== "ready" ? '<p class="mt-8"><button type="button" class="btn btn-sm" data-ro-from-quick>Start from the quick report</button> <span class="dim tiny">The customer is reading it now. Check it against Google Maps, correct the sentences, then publish.</span></p>' : "") +
        '<input type="file" class="mt-8" accept=".json,application/json" data-ro-file aria-label="Report file">' +
        '<textarea class="input mt-8" data-ro-json rows="8" spellcheck="false" aria-label="Report JSON" style="font-family:ui-monospace,monospace;font-size:13px;width:100%"></textarea>' +
        '<div class="mt-8" style="display:flex;flex-wrap:wrap;gap:8px"><button type="button" class="btn btn-sm" data-ro-check>Check the report</button>' +
        '<button type="button" class="btn btn-sm" data-ro-preview' + (checked && checked.ok ? "" : " disabled") + '>Preview as the customer sees it</button>' +
        '<button type="button" class="btn btn-primary btn-sm" data-ro-publish' + (checked && checked.ok ? "" : " disabled") + '>' + (o.status === "ready" ? "Publish the correction" : "Publish and tell the customer") + '</button></div>' +
        '<div class="mt-8" data-ro-check-out role="status">' + checkHtml() + '</div><div data-ro-preview-out></div></div>', o.status === "preparing");
    }
    html += fold("money", "Invoice and refund", '<div class="grid grid-2 mt-8">' +
      '<div class="field"><label for="ro-invoice">Invoice or receipt number</label><input class="input" id="ro-invoice" maxlength="60" value="' + esc(o.invoice_no || "") + '"><button type="button" class="btn btn-sm mt-8" data-ro-invoice>Save the number</button></div>' +
      (canReport || refundFailed(o) ? '<div class="field"><label for="ro-refund">' + (refundFailed(o) ? "Send the refund again: reason" : "Reason for a full refund of " + esc(peso(o.price_centavos))) + '</label><input class="input" id="ro-refund" maxlength="400" value="' + esc(refundWhy) + '" placeholder="for example: data too thin for this spot">' +
        '<label class="row mt-8" style="gap:8px;align-items:center;min-height:44px"><input type="checkbox" id="ro-refund-sure"> <span>Yes, send the money back now. This cannot be undone.</span></label><button type="button" class="btn btn-sm mt-8" data-ro-refund>Refund the customer</button>' +
        (byHand ? '<div class="mt-16" role="alert"><p><b>' + esc(byHand) + '</b></p><p class="dim mt-8">You can also send the money back yourself, in the PayMongo dashboard or by bank transfer, and only record it here. The customer is told that the money was sent.</p><button type="button" class="btn btn-sm mt-8" data-ro-byhand>I sent it back by hand</button></div>' : "") + '</div>' : "") +
      '</div>', refundFailed(o) || !!byHand);
    html += fold("history", "What happened", ((one.events || []).length ? '<div class="table-wrap mt-8"><table class="data">' + one.events.map(function (e) { return '<tr><td class="dim">' + esc(manila(e.created_at)) + '</td><td>' + esc(String(e.kind).replace(/_/g, " ")) + '</td><td class="dim tiny">' + esc(e.detail && Object.keys(e.detail).length ? JSON.stringify(e.detail).slice(0, 200) : "") + '</td></tr>'; }).join("") + '</table></div>' : '<p class="dim mt-8">Nothing yet.</p>'));
    return html;
  }
  /* What the AI check left out of the counts and what it doubts (tools/location/claude_check.js), for a person to check. */
  var AI_WHY = { wrong_kind: "Another kind of business", other_town: "Branch of another town", listed_twice: "Listed twice", not_a_shop: "Not a shop" };
  var AI_DOUBT = { rules: "Local rules may limit it here", market: "A market or big store nearby may sell it", space: "The place may be too small or hard to reach", buyers: "Its buyers may not live here" };
  function aiHtml(o) {
    var ai = ((o.quick_report || {}).about || {}).ai; if (!ai) return "";
    var out = ai.left_out || [], doubts = ai.doubts || [];
    return '<div><p class="dim">Claude read ' + esc(ai.read) + ' shop names of the quick report. ' + (out.length ? "These entries are not in its counts. If one belongs there, correct the count before you publish." : "It left none out.") + '</p>' +
      (out.length ? '<div class="table-wrap mt-8"><table class="data"><tr><th>Shop</th><th>Left out of</th><th>Why</th></tr>' + out.map(function (x) { return '<tr><td>' + esc(x.name) + '</td><td>' + esc(x.kind) + '</td><td>' + esc(AI_WHY[x.why] || x.why) + '</td></tr>'; }).join("") + '</table></div>' : "") +
      (doubts.length ? '<h4 class="mt-16">Doubts about the first businesses</h4><ul class="mt-8">' + doubts.map(function (x) { return '<li><b>' + esc(x.name) + '</b>: ' + esc(AI_DOUBT[x.why] || x.why) + '</li>'; }).join("") + '</ul>' : "") + '</div>';
  }

  /* Call, look at the page or go there, then mark what you found. Saving counts this order's quick report again,
     and every later order nearby starts from it for 180 days. */
  function shopsHtml(o) {
    var rows = shopsToCheck(o, one.checks), p = o.place || {}, area = placeName(p);
    if (!rows.length) return "";
    var link = function (x) { var q = encodeURIComponent([x.name, area].filter(Boolean).join(", ")); return '<a href="https://www.google.com/maps/search/?api=1&query=' + q + '" target="_blank" rel="noopener">Google Maps</a>, <a href="https://www.facebook.com/search/pages/?q=' + encodeURIComponent([x.name, p.town].filter(Boolean).join(" ")) + '" target="_blank" rel="noopener">Facebook</a>'; };
    var pick = function (x) { return '<select class="input" data-ro-shop="' + esc(x.id) + '" aria-label="' + esc(x.name) + '" style="min-height:44px">' + [["", "Not checked"], ["open", "Open"], ["closed", "Closed"]].map(function (s) { return '<option value="' + s[0] + '"' + (x.state === s[0] ? " selected" : "") + '>' + s[1] + '</option>'; }).join("") + '</select>'; };
    return '<div><p class="dim">Maps are slow to drop a closed shop. Call, look at the page or go there, then mark what you found. Google Maps and Facebook are for looking only: do not copy their text, photos or ratings into the report.</p>' +
      '<div class="table-wrap mt-8"><table class="data"><tr><th>Shop</th><th>Away</th><th>Customer says</th><th>Look it up</th><th>What you found</th></tr>' +
      rows.map(function (x) { return '<tr><td><b>' + esc(x.name) + '</b><br><span class="dim tiny">' + esc(x.kind) + '</span></td><td>' + esc(Math.round(Number(x.km) * 1000)) + ' m</td><td>' + esc(x.said ? x.said.charAt(0).toUpperCase() + x.said.slice(1) : "") + '</td><td>' + link(x) + '</td><td>' + pick(x) + (x.on ? '<br><span class="dim tiny">checked ' + esc(x.on) + '</span>' : "") + '</td></tr>'; }).join("") + '</table></div>' +
      '<div class="mt-16" style="display:flex;flex-wrap:wrap;gap:8px;align-items:center"><label for="ro-how">How did you check?</label><select class="input" id="ro-how" style="min-height:44px;width:auto"><option value="visit">Went there</option><option value="call">Called</option><option value="page">Looked at its page</option><option value="map">Looked at Google Maps</option></select><button type="button" class="btn btn-ghost" data-ro-shops>Save what I found</button></div></div>';
  }
  function checkHtml() {
    if (!checked) return "";
    if (checked.ok) return '<p><span class="badge green">The report passes</span> You can preview and publish it.</p>';
    return '<p><span class="badge red">' + checked.problems.length + ' to fix</span></p><ul class="mt-8">' + checked.problems.slice(0, 60).map(function (p) { return '<li><b>' + esc(p.where) + '</b>: ' + esc(p.problem) + '</li>'; }).join("") + '</ul>';
  }

  function draw() {
    if (!alive()) return;
    var side = el.querySelector(".office-list"), top = side ? side.scrollTop : 0, page = listHtml();
    el.innerHTML = '<div class="office-clients">' + (openId ? '<div class="office-split has-pick"><div class="office-list">' + page.list + '</div><section class="office-item" aria-label="The order">' + detailHtml() + '</section></div>' : page.list + '<div class="office-below">' + page.below + '</div>') + '</div>';
    if (openId) el.querySelector(".office-list").scrollTop = top;
    var box = el.querySelector("[data-ro-json]");
    if (box && draft) box.value = draft; // the pasted report survives a redraw
  }
  function parsed() {
    var box = el.querySelector("[data-ro-json]"), text = box ? box.value.trim() : "";
    if (!text) { toast("Choose the report file or paste the report first.", "err"); return null; }
    try { return JSON.parse(text); } catch (e) { toast("That is not valid JSON: " + e.message, "err"); return null; }
  }
  function act(path, body, done) {
    if (busy) return;
    busy = true;
    call("POST", "/admin/orders/" + openId + path, body).then(done, function (e) {
      if (e.problems) { checked = { ok: false, problems: e.problems }; draw(); }
      if (e.byHand) { byHand = e.message; draw(); }
      toast(e.message, "err");
    }).then(function () { busy = false; });
  }
  function download(name, text) {
    var url = URL.createObjectURL(new Blob([text], { type: "application/json" })), a = document.createElement("a");
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  /* The live Google list for any town and shop, without an order: the same box and frame a customer gets, so it
     shows whether the key works and how full Google is there. Each try is one list of Google's free monthly amount.
     It has a window of its own, because the queue behind it is drawn again often. */
  var TRY = [["Bauan town", 13.7925, 121.0085], ["San Nicolas town", 13.9284, 120.951], ["Lipa City", 13.9411, 121.1631], ["Batangas City", 13.7565, 121.0583]];
  function tryGoogle() {
    var util = win.ESREALTY_UTIL, key = list && list.google_key; if (!key) return;
    util.loadScriptOnce("js/location_google.js?v=3", "ESREALTY_LR_GOOGLE").then(function () {
      if (!document.querySelector('link[href^="css/location_report.css"]')) { var l = document.createElement("link"); l.rel = "stylesheet"; l.href = "css/location_report.css?v=25"; document.head.appendChild(l); }
      var say = function (text, v) { return text.replace(/\{(\w+)\}/g, function (_m, k) { return v && v[k]; }); };
      var page = win.ESREALTY_LR_GOOGLE.page({ E: function (x, v) { return esc(say(x, v)); }, T: say, nice: function (n) { return n; }, lang: function () { return "en"; }, reach: function (km) { return km + " km"; } });
      var box = document.createElement("dialog");
      box.className = "card card-pad"; box.setAttribute("aria-labelledby", "ro-try-title"); box.setAttribute("data-ro-try", "");
      box.style.cssText = "width:min(640px,calc(100vw - 24px));max-height:calc(100dvh - 24px);overflow:auto;margin:auto;background:#FFFFFF";
      box.innerHTML = '<div class="row spread"><h3 id="ro-try-title">Try the Google list</h3><button type="button" class="btn btn-ghost btn-sm" data-ro-try-close>Close</button></div>' +
        '<p class="dim mt-8">What a customer sees under the competitor map, for shops within 1 km. Nothing is saved.</p>' +
        '<form class="mt-16" style="display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end"><div class="field" style="flex:1 1 180px;margin:0"><label for="ro-try-town">Place</label><select class="input" id="ro-try-town" style="min-height:44px">' + TRY.map(function (x, i) { return '<option value="' + i + '">' + esc(x[0]) + '</option>'; }).join("") + '</select></div>' +
        '<div class="field" style="flex:1 1 180px;margin:0"><label for="ro-try-shop">Shop</label><input class="input" id="ro-try-shop" value="bakery" maxlength="60" required style="min-height:44px"></div><button type="submit" class="btn btn-primary" style="min-height:44px">Show the list</button></form>' +
        '<div class="sf-site lr" style="min-height:0;padding:0;margin-top:16px;background:none" data-ro-try-list></div>';
      box.addEventListener("submit", function (ev) {
        ev.preventDefault();
        var at = TRY[Number(box.querySelector("#ro-try-town").value)] || TRY[0], shop = box.querySelector("#ro-try-shop").value.trim(); if (!shop) return;
        box.querySelector("[data-ro-try-list]").innerHTML = page.box(true);
        page.bind(box, { place: { lat: at[1], lon: at[2] }, businesses: [{ name: shop, radius_km: 1 }] }, key);
      });
      box.addEventListener("click", function (ev) { if (ev.target.closest("[data-ro-try-close]")) box.close(); });
      box.addEventListener("close", function () { box.remove(); });
      document.body.appendChild(box); box.showModal();
    }, function () { toast("The Google list could not be loaded. Try again.", "err"); });
  }

  function onClick(ev) {
    var t = ev.target.closest("button"); if (!t || !alive() || !el.contains(t)) return;
    var has = function (name) { return t.hasAttribute(name); };
    if (has("data-ro-reload")) { list = null; draw(); loadList(); }
    else if (has("data-ro-google")) tryGoogle();
    else if (has("data-ro-open")) loadOne(t.getAttribute("data-ro-open"));
    else if (has("data-ro-back")) { openId = ""; one = null; list = null; draw(); loadList(); }
    else if (has("data-ro-save-settings")) {
      var v = function (id) { var n = el.querySelector("#ro-" + id); return n ? (n.type === "checkbox" ? n.checked : n.value) : ""; };
      var s = settingsFromForm(v), out = el.querySelector("[data-ro-settings-status]");
      if (s.problems.length) { out.textContent = s.problems.join(" "); return; }
      if (s.value.enabled && !(list && list.payments_ready && list.webhook_ready)) { out.textContent = "Add the PayMongo key and the webhook secret before opening the page to the public."; return; }
      var sb = win.ESREALTY_SUPABASE;
      if (!sb) { out.textContent = "The database is not connected."; return; }
      t.disabled = true;
      sb.from("site_settings").upsert({ key: "locationReport", value: s.value, is_public: true }, { onConflict: "key" }).then(function (r) {
        t.disabled = false;
        if (r.error) { out.textContent = "Not saved: " + r.error.message; return; }
        toast(s.value.enabled ? "Saved. The page is open to the public." + (list && !list.email_ready && !list.sms_ready ? " There is no email or text service yet, so you must send every customer their link by hand." : "") : "Saved. The page is switched off.", "ok");
        list = null; draw(); loadList();
      });
    }
    else if (has("data-ro-start")) act("/start", {}, function () { toast("Marked as being prepared.", "ok"); loadOne(openId); });
    else if (has("data-ro-from-quick")) {
      var qb = el.querySelector("[data-ro-json]");
      draft = JSON.stringify(fromQuick(one.order.quick_report), null, 1); checked = null;
      if (qb) qb.value = draft;
      var qo = el.querySelector("[data-ro-check-out]"); if (qo) qo.innerHTML = "";
      el.querySelectorAll("[data-ro-preview],[data-ro-publish]").forEach(function (b) { b.disabled = true; });
    }
    else if (has("data-ro-shops")) {
      var known = {}; shopsToCheck(one.order, one.checks).forEach(function (x) { known[x.id] = x; });
      // Only what changed: an answer from last month keeps its own date.
      var found = Array.prototype.map.call(el.querySelectorAll("[data-ro-shop]"), function (n) { var x = known[n.getAttribute("data-ro-shop")]; return n.value && n.value !== x.state ? { id: x.id, name: x.name, at: x.at, state: n.value, how: el.querySelector("#ro-how").value } : null; }).filter(Boolean);
      if (!found.length) { toast("Mark at least one shop as open or closed first.", "err"); return; }
      act("/shops", { checks: found }, function (d) { toast("Saved " + d.saved + (d.saved === 1 ? " shop." : " shops.") + (d.again ? " The quick report is being counted again." : ""), "ok"); loadOne(openId); });
    }
    else if (has("data-ro-maker")) download(one.order.order_no + "-for-the-report-maker.json", JSON.stringify(makerFile(one.order, one.checks), null, 1));
    else if (has("data-ro-link")) act("/link", {}, function (d) { var out = el.querySelector("[data-ro-link-out]"); if (out) out.textContent = d.link; });
    else if (has("data-ro-check")) { var r = parsed(); if (r) act("/check", { report: r }, function (d) { checked = { ok: !!d.ok, problems: d.problems || [] }; draw(); }); }
    else if (has("data-ro-preview")) {
      var rep = parsed(); if (!rep) return;
      var out2 = el.querySelector("[data-ro-preview-out]");
      // The same shared files the public page loads, so the preview shows the maps and the calculator too.
      var load = win.ESREALTY_UTIL.loadScriptOnce, skip = function () {};
      load("js/location_way.js?v=1", "ESREALTY_LR_WAY").then(function () { return load("js/location_place.js?v=1", "ESREALTY_LR_PLACE"); }).then(function () { return load("js/location_land.js?v=2", "ESREALTY_LR_LAND"); }).then(function () { return Promise.all([load("js/location_idea.js?v=5", "ESREALTY_LR_IDEA").catch(skip), load("js/location_money.js?v=6", "ESREALTY_LR_MONEY"), load("js/location_demand.js?v=4", "ESREALTY_LR_DEMAND"), load("js/location_shops.js?v=3", "ESREALTY_LR_SHOPS")]); }).then(function () { return Promise.all([load("js/location_plan.js?v=3", "ESREALTY_LR_PLAN"), load("js/location_screen.js?v=4", "ESREALTY_LR_SCREEN")]); }).then(function () { return Promise.all([load("js/location_brief.js?v=11", "ESREALTY_LR_BRIEF"), load("js/location_info.js?v=4", "ESREALTY_LR_INFO"), load("js/location_shop.js?v=1", "ESREALTY_LR_SHOP").catch(skip).then(function () { return load("js/location_calc.js?v=3", "ESREALTY_LR_CALC"); })]); }).then(function () { return load("js/location_scene.js?v=13", "ESREALTY_LR_SCENE"); }).catch(skip).then(function () { return load("js/location_report.js?v=25", "ESREALTY_LOCATION_REPORT"); }).then(function (LR) {
        LR = LR || win.ESREALTY_LOCATION_REPORT;
        if (out2 && LR && LR.preview) out2.innerHTML = '<div class="sf-site mt-16" style="border:1px solid var(--border);border-radius:12px;min-height:0">' + LR.preview(rep) + '</div>';
      });
    }
    else if (has("data-ro-publish")) { var rp = parsed(); if (rp) act("/publish", { report: rp }, function (d) { toast("Published, version " + d.version + (d.notified && (d.notified.email || d.notified.sms) ? ". The customer was told." : ". No notice went out, so send the link by hand."), "ok"); loadOne(openId); }); }
    else if (has("data-ro-invoice")) act("/invoice", { invoice_no: el.querySelector("#ro-invoice").value }, function () { toast("Invoice number saved.", "ok"); });
    else if (has("data-ro-answered")) act("/answered", {}, function () { toast("Marked as answered.", "ok"); loadOne(openId); });
    else if (has("data-ro-refund") || has("data-ro-byhand")) {
      var hand = has("data-ro-byhand"), reason = el.querySelector("#ro-refund").value.trim();
      if (reason.length < 3) { toast("Give the reason for the refund.", "err"); return; }
      if (!el.querySelector("#ro-refund-sure").checked) { toast("Tick the box to confirm the refund.", "err"); return; }
      refundWhy = reason;
      act("/refund", { reason: reason, by_hand: hand }, function (d) {
        var told = d.notified && (d.notified.email || d.notified.sms);
        toast(d.repeated ? "This order was already refunded." : (d.claim ? "Refund made. The customer must open a link and choose where the money goes, within 3 days." : hand ? "Recorded as refunded." : "Refunded.") + (told ? " The customer was told." : " No notice went out, so tell the customer yourself" + (d.claim ? " and send the refund link." : ".")), "ok");
        loadOne(openId);
      });
    }
  }
  function onChange(ev) {
    var t = ev.target;
    if (!alive() || !el.contains(t)) return;
    if (t.matches("[data-ro-file]") && t.files && t.files[0]) {
      if (t.files[0].size > 900000) { toast("That file is too large for a report.", "err"); return; }
      t.files[0].text().then(function (text) { var box = el.querySelector("[data-ro-json]"); if (box) box.value = text; draft = text; checked = null; var out = el.querySelector("[data-ro-check-out]"); if (out) out.innerHTML = ""; });
    }
  }
  function onInput(ev) {
    // An edited report must be checked again before it can be published.
    if (!alive() || !ev.target.matches || !ev.target.matches("[data-ro-json]")) return;
    draft = ev.target.value;
    if (checked) { checked = null; el.querySelectorAll("[data-ro-preview],[data-ro-publish]").forEach(function (b) { b.disabled = true; }); var out = el.querySelector("[data-ro-check-out]"); if (out) out.innerHTML = ""; }
  }

  var hooked = false;
  return Object.assign({
    /* The orders for the Today list: the same list, without drawing it. */
    peek: function () { return call("GET", "/admin/orders"); },
    html: function () { return '<div data-ro-root><div class="card card-pad" role="status">Loading the report orders\u2026</div></div>'; },
    bind: function (host, options) {
      var next = host && host.querySelector("[data-ro-root]");
      if (!next) return;
      opts = options || {};
      if (!hooked) { hooked = true; document.addEventListener("click", onClick); document.addEventListener("change", onChange); document.addEventListener("input", onInput); document.addEventListener("toggle", function (ev) { var k = ev.target && ev.target.getAttribute && ev.target.getAttribute("data-ro-fold"); if (k) folds[k] = ev.target.open; }, true); }
      el = next;
      if (openId && one) { draw(); return; }
      if (list || listError) draw();
      // The app redraws often; ask the server again only when the list is older than half a minute.
      if (!list || Date.now() - lastLoad > 30000) loadList();
    },
  }, pure);
});
