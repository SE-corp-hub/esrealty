"use strict";
/* The lighter Location Business Report in a browser (README of report-order, "The lighter report"), with the
   report-order function, the sure list and the lists of every barangay stubbed so it runs offline:
   the lists with every barangay under the report it gets, the pin and the report it stands in, the free facts, the
   price on every screen, the order that is sent, a price that changed, the lighter report's page with its count sheet,
   the PDF and the spreadsheet, and the one pin change of a paid order, which cannot cross into the other report.
   With the switch off nothing of this is read: location_report_e2e checks that. Desktop and phone widths in CI. */
window.__msChecks = [];
window.__msDone = false;
function chk(n, ok, d) { window.__msChecks.push({ name: n, ok: !!ok, detail: d == null ? "" : String(d).slice(0, 300) }); }
(async () => {
  const realFetch = window.fetch, realCreate = URL.createObjectURL;
  const sent = [], blobs = [], asked = [];
  try {
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const until = async (fn, ms) => { const end = Date.now() + (ms || 8000); while (Date.now() < end) { try { const v = fn(); if (v) return v; } catch (e) { /* not yet */ } await wait(80); } return null; };
    const q = s => document.querySelector(s);
    const qa = s => Array.from(document.querySelectorAll(s));
    const text = s => ((q(s) || {}).textContent || "").replace(/\s+/g, " ").trim();
    const CODE = "Ab3_".repeat(10) + "xyz", NO = "LR-TEST0002";
    // The report the calculator's quick report makes for Balete town (tests/location_lighter_node.js keeps it true).
    const report = await (await realFetch("tests/fixtures/location-report-lighter.json")).json(); delete report.about.quick; delete report.about.quick_notes;
    let status = "paid", newPrice = 59900, pinMoved = null;
    const block = (row, rows, col, n) => [].concat(...Array.from({ length: rows }, (x, i) => [row + i, col, n]));
    // The sure list: two barangays of Bauan (one of them in part) and one town of Laguna.
    const AREAS = { v: 1, release: "2026-12-16.0", made: "2026-12-28", borders: "test", lat0: 4, lon0: 116, step: 0.0025, towns: [
      ["Batangas", "Bauan", [["Poblacion IV", 13.7925, 121.0085, block(3914, 6, 2001, 6)], ["San Teodoro", 13.826, 121.003, block(3927, 8, 1997, 9), 1]]],
      ["Laguna", "Bi\u00f1an City", [["Canlalay", 14.33, 121.08, block(4131, 2, 2031, 2)]]]] };
    // Every barangay where people live: name, where the pin starts, people within 1 km, kinds with enough people and on the low side, the report.
    const INDEX = { v: 1, release: "2026-12-16.0", made: "2026-12-28", kinds: 37, provinces: [["Aurora", "aurora", 1, 0], ["Batangas", "batangas", 5, 2], ["Laguna", "laguna", 1, 1]] };
    const LISTS = {
      aurora: { v: 1, province: "Aurora", towns: [["Casiguran", [["Barangay 4", 16.27725, 122.12375, 6000, 19, 18, 0]]]] },
      batangas: { v: 1, province: "Batangas", towns: [
        ["Balete", [["Malabanan", 14.03, 121.11, 2100, 1, 1, 0], ["Poblacion", 14.01625, 121.09625, 4700, 8, 25, 0]]],
        ["Bauan", [["Durungao", 13.8, 120.97, 1500, 2, 9, 0], ["Poblacion IV", 13.7925, 121.0085, 21000, 33, 0, 2], ["San Teodoro", 13.826, 121.003, 6000, 20, 10, 1]]]] },
      laguna: { v: 1, province: "Laguna", towns: [["Bi\u00f1an City", [["Canlalay", 14.33, 121.08, 30000, 33, 0, 2]]]] } };
    const lot = { tenure: "Mine", use_now: "Empty", work: "Build new", area: "200 to 500 sqm", sqm: "350", road: "Barangay road" };
    const publicOrder = () => ({ order_no: NO, status, product: "location-business-report", price_centavos: newPrice, lat: 14.01625, lon: 121.09625, place: { barangay: "Poblacion", town: "Balete", province: "Batangas", report: "lighter" }, goal: { mode: "best", ideas: [] }, lot, facts: {}, lang: "en",
      ready_by: "2026-12-29T10:00:00.000Z", paid_at: "2026-12-28T05:00:00.000Z", created_at: "2026-12-28T04:58:00.000Z", can_change_pin: status === "paid", can_add_facts: status === "paid", question_asked: false, rating: null,
      report: status === "ready" ? report : null, report_version: status === "ready" ? 1 : 0, current_price_centavos: 99900, quick: null, quick_coming: status === "paid", quick_again: false, shops: [], google_key: null });
    window.fetch = function (url, init) {
      const u = new URL(String(url), location.href), p = u.pathname, method = (init && init.method) || "GET";
      const reply = (code, body) => Promise.resolve(new Response(JSON.stringify(body), { status: code, headers: { "Content-Type": "application/json" } }));
      const body = () => { try { return JSON.parse(init.body); } catch (e) { return {}; } };
      if (/location-snapshot\/sure\.json$/.test(p)) return reply(200, AREAS);
      const list = /location-snapshot\/areas\/([a-z-]+)\.json$/.exec(p);
      if (list) { asked.push(list[1]); return list[1] === "index" ? reply(200, INDEX) : LISTS[list[1]] ? reply(200, LISTS[list[1]]) : reply(404, {}); }
      if (!/\/report-order\//.test(p)) return realFetch.apply(window, arguments);
      const path = p.replace(/^.*\/report-order/, "");
      sent.push({ method, path, body: init && init.body ? body() : null, headers: (init && init.headers) || {} });
      if (path === "/config") return reply(200, { enabled: true, paused: false, price_centavos: 99900, lighter: true, light_price_centavos: 49900, home_price_centavos: 49900, home_light_price_centavos: 29900, ready_by: "2026-12-29T10:00:00.000Z", seller: { name: "SEA ESTATES", address: "Lipa City", tin: "" }, notice_version: "2026-12-26", methods: ["qrph"], quick: true });
      // The office changed the price of the lighter report while the customer was filling in the form.
      if (path === "/orders" && method === "POST" && body().price_seen !== newPrice) return reply(409, { error: "The price has changed. Look at the new price, then press Pay again", price_centavos: newPrice, report: "lighter" });
      if (path === "/orders" && method === "POST") return reply(201, { ok: true, order_no: NO, code: CODE, checkout_url: location.origin + location.pathname + "#/report/" + NO + "." + CODE, ready_by: "2026-12-29T10:00:00.000Z", price_centavos: newPrice });
      if (path === "/orders/" + NO && method === "GET") return (init.headers || {})["x-report-code"] === CODE ? reply(200, publicOrder()) : reply(404, { error: "Order not found" });
      if (path === "/orders/" + NO + "/facts" && body().pin) { pinMoved = body().pin; return reply(200, { ok: true }); }
      return reply(200, { ok: true });
    };
    URL.createObjectURL = function (blob) { blobs.push(blob); return realCreate.call(URL, blob); };
    // The answers of the first three steps are already on this phone; only the place is still to choose.
    try { localStorage.removeItem("esrealty_lr_orders_v1"); localStorage.removeItem("esrealty_lr_mine_v1");
      localStorage.setItem("esrealty_lr_form_v1", JSON.stringify({ lat: null, lon: null, place: {}, pinOk: false, pinBy: "", pinSaid: false, mode: "best", ideas: ["", ""], lot, contact: {}, key: "key-lighter" })); } catch (e) { /* private mode */ }

    /* ---- step 1: every barangay where people live, under the report it gets ---- */
    location.hash = "#/location-report";
    await until(() => q("[data-lr] h1"));
    const kept = () => JSON.parse(localStorage.getItem("esrealty_lr_form_v1") || "{}"), sel = key => q("[data-lr-area-" + key + "]"), names = key => qa("[data-lr-area-" + key + "] option").slice(1).map(o => o.value).join();
    const choose = async (key, v) => { await until(() => qa("[data-lr-area-" + key + "] option").some(o => o.value === v)); const el = sel(key); el.value = v; el.dispatchEvent(new Event("change", { bubbles: true })); };
    const groups = () => qa("[data-lr-area-barangay] optgroup").map(g => g.label + ": " + Array.from(g.children).map(o => o.value).join(", ")).join(" | ");
    await until(() => sel("province") && names("province").split(",").length === 3);
    chk("with the lighter report on sale, the lists hold every province where people live, not only the sure ones", names("province") === "Aurora,Batangas,Laguna" && asked.join() === "index", names("province") + " / " + asked.join());
    chk("the page says that every barangay is on the list, and that two reports are sold", /Every barangay where people live is on the list\. Where our map knows the shops well you get the full report, elsewhere the lighter one\./.test(text("[data-lr]")), text(".lr-area").slice(0, 200));
    chk("before an area is chosen the page says what Batangas and the rest of the country pay", /Batangas ?Elsewhere/.test(text(".lr-prices thead")) && /Full report ?₱499 ?₱999 ?Lighter report ?₱299 ?₱499/.test(text(".lr-prices tbody")), text(".lr-prices"));
    chk("the lists are three boxes a thumb can use", qa(".lr-area select").length === 3 && qa(".lr-area select").every(n => n.getBoundingClientRect().height >= 44));
    await choose("province", "Batangas"); await until(() => names("town") === "Balete,Bauan");
    chk("one small file a province is read, when the province is chosen", asked.join() === "index,batangas" && names("town") === "Balete,Bauan", asked.join());
    await choose("town", "Bauan"); await until(() => qa("[data-lr-area-barangay] optgroup").length === 2);
    chk("the barangays of a town stand under the report they get", groups() === "Full report: Poblacion IV, San Teodoro | Lighter report: Durungao", groups());
    await choose("province", "Aurora"); await until(() => kept().place && kept().place.barangay === "Barangay 4");
    chk("a province with one barangay answers itself, also when its list arrives late, and the spot is marked for the lighter report", sel("town").value === "Casiguran" && sel("barangay").value === "Barangay 4" && kept().light === true && kept().pinOk === true && kept().lat === 16.27725, JSON.stringify([sel("town").value, kept().light, kept().lat]));
    if (innerWidth >= 1000) chk("the lighter report costs its other price outside Batangas", /₱499/.test(text(".lr-side-price")), text(".lr-side-price"));
    await choose("province", "Batangas"); await choose("town", "Bauan"); await choose("barangay", "Poblacion IV");
    chk("a barangay of the full report is not marked", kept().light === false && kept().pinOk === true && kept().place.barangay === "Poblacion IV", JSON.stringify(kept().light));
    await choose("town", "Balete"); await until(() => groups() === "Lighter report: Malabanan, Poblacion");
    await choose("barangay", "Poblacion");
    chk("a barangay of the lighter report puts the pin where most of its people live", kept().lat === 14.01625 && kept().lon === 121.09625 && kept().light === true && kept().pinBy === "list" && kept().pinSaid === false, JSON.stringify([kept().lat, kept().lon, kept().light]));
    if (innerWidth >= 1000) chk("on a wide screen the card beside the form shows the lighter report's price", /₱299/.test(text(".lr-side-price")), text(".lr-side-price"));

    /* ---- step 4: the pin, and the report it stands in ---- */
    location.hash = "#/location-report?step=4";
    await until(() => text("[data-lr] h1") === "Pin the exact spot" && q("[data-lr-confirm]") && !q("[data-lr-confirm]").disabled);
    chk("the pin step names the place, the report and its price", /Near Poblacion, Balete, Batangas/.test(text("[data-lr-place]")) && text("[data-lr-place] .lr-tier.lr-tier-light") === "Lighter report, ₱299", text("[data-lr-place]"));
    chk("the hint says where the pin was put, and the legend what the grey means", /We put the pin where most people of Poblacion live\. Move the map until it sits on the exact spot\./.test(text("[data-lr-hint]")) && /Grey: lighter report/.test(text(".lr-legend")) && !/not covered/.test(text(".lr-legend")), text("[data-lr-hint]") + " | " + text(".lr-legend"));
    q(".lr-maplink").open = true;
    const link = v => { q('[data-lr-search] [name="q"]').value = v; q("[data-lr-search]").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); };
    link("https://www.google.com/maps/@14.5,121.5,17z"); await wait(120);
    chk("a link to a spot far from the chosen barangay is refused, and the pin stays", /That spot is far from the barangay you chose\. Choose its own barangay from the list first\./.test(text("[data-lr-search-status]")) && kept().lat === 14.01625 && !q("[data-lr-confirm]").disabled, text("[data-lr-search-status]"));
    link("https://www.google.com/maps/@14.0205,121.1,17z");
    await until(() => kept().lat === 14.0205);
    chk("a link to a spot near it moves the pin, and it is still the lighter report of that barangay", kept().light === true && kept().pinOk === true && kept().pinBy === "link" && kept().place.barangay === "Poblacion" && kept().place.town === "Balete" && /Lighter report, ₱299/.test(text("[data-lr-place]")) && text("[data-lr-search-status]") === "", text("[data-lr-place]"));
    link("https://www.google.com/maps/@13.7925,121.0085,17z");
    await until(() => kept().lat === 13.7925);
    chk("a link into a sure area is taken wherever it is, and gets the full report, at its Batangas price", kept().light === false && kept().place.barangay === "Poblacion IV" && kept().place.town === "Bauan" && text("[data-lr-place] .lr-tier") === "Full report, ₱499" && !q("[data-lr-place] .lr-tier-light"), text("[data-lr-place]"));
    link("https://www.google.com/maps/@14.33,121.08,17z");
    await until(() => kept().lat === 14.33);
    chk("a sure area outside Batangas costs the full price", kept().light === false && kept().place.province === "Laguna" && text("[data-lr-place] .lr-tier") === "Full report, ₱999", text("[data-lr-place]"));
    link("https://www.google.com/maps/@13.7925,121.0085,17z"); await until(() => kept().lat === 13.7925);
    link("https://www.google.com/maps/@13.805,121.0085,17z");
    await until(() => kept().lat === 13.805);
    chk("just outside the sure dots the same barangay gets the lighter report", kept().light === true && kept().place.barangay === "Poblacion IV" && /Lighter report, ₱299/.test(text("[data-lr-place]")), text("[data-lr-place]"));
    // The map can be moved too: within reach it follows, and the report follows the pin.
    const mapReady = await until(() => q("#lr-map.leaflet-container"), 6000);
    if (mapReady) {
      mapReady.focus(); const press = key => mapReady.dispatchEvent(new KeyboardEvent("keydown", { key, code: key, keyCode: { ArrowDown: 40, ArrowUp: 38 }[key], bubbles: true }));
      press("ArrowUp"); await until(() => kept().pinBy === "map");
      chk("a small move of the map in the grey keeps the place and the lighter report", kept().pinBy === "map" && kept().lat > 13.805 && kept().light === true && kept().pinOk === true && kept().place.barangay === "Poblacion IV", kept().lat);
    } else chk("the map opened", false);
    // Back to the spot the order is for.
    location.hash = "#/location-report?step=1"; await until(() => q("[data-lr-your]") && sel("barangay"));
    await choose("town", "Balete"); await choose("barangay", "Poblacion");
    location.hash = "#/location-report?step=4";
    await until(() => text("[data-lr] h1") === "Pin the exact spot" && q("[data-lr-confirm]") && !q("[data-lr-confirm]").disabled && kept().lat === 14.01625);
    q("[data-lr-confirm]").click();

    /* ---- step 5: what is known for free, and what the lighter report holds ---- */
    await until(() => /area around/.test(text("[data-lr] h1")) && q(".lr-tiles"));
    await wait(1200); // the numbers count up
    const tiles = text(".lr-snap");
    chk("the free look shows the people and the kinds of business with enough of them, from the list", /4,700\s*people within 1 km of where most of Poblacion lives/.test(tiles) && /8\s*kinds of small business with enough people there/.test(tiles) && /25 more are on the low side\./.test(tiles), tiles.slice(0, 260));
    chk("it says why the report is lighter, and that the report counts from the pin", /Our map of shops is thin here/.test(tiles) && /does not compare the shops nearby/.test(tiles) && /Your report counts from your pin/.test(tiles) && !q(".lr-rings"), tiles.slice(-200));
    const adds = text(".lr-adds");
    chk("the list of what is in the lighter report names what is left out", /^In the lighter report/.test(adds) && /A count sheet for the shops, to fill in on foot/.test(adds) && /Left out: a score, a best business, and a comparison of the shops nearby/.test(adds) && !q(".lr-peek"), adds.slice(0, 300));
    const get = q('a[href="#/location-report?step=6"]');
    chk("the lighter report's price is on the button", !!get && /Get the report, ₱299/.test(get.textContent) && get.getBoundingClientRect().height >= 44, get && get.textContent);
    chk("nothing on the page promises a score or a best business", !/out of 100|best business for|highest and best/i.test(text("[data-lr]").replace(/Left out: a score, a best business/, "")));
    chk("no screen of the form scrolls sideways", document.documentElement.scrollWidth <= innerWidth + 1, document.documentElement.scrollWidth + " of " + innerWidth);

    /* ---- step 6: the customer ticks that it is the lighter report, then pays its price ---- */
    location.hash = "#/location-report?step=6";
    await until(() => q("[data-lr-pay]") && !q(".lr-chk-stop") && q("[data-lr-noted]"));
    chk("before paying, the customer is told that this spot gets the lighter report", qa(".lr-chk-warn").some(n => /This spot gets the lighter report\. It sorts businesses by the people nearby and does not compare the shops\./.test(n.textContent)) && !q(".lr-chk-stop") && q("[data-lr-noted]").checked === false, text("[data-lr-checks]").slice(0, 300));
    chk("the order summary names the lighter report and its price", /Location Business Report, lighter/.test(text(".lr-order")) && /Poblacion, Balete, Batangas/.test(text(".lr-order")) && /₱299/.test(text(".lr-order")) && !/₱999/.test(text(".lr-order")) && /Pay ₱299/.test(text("[data-lr-paybtn]")), text(".lr-order") + " | " + text("[data-lr-paybtn]"));
    chk("the refund promise does not speak of thin data, which is why the report is lighter", /Full refund if no report can be made for this spot or the report is late\./.test(text(".lr-promises")) && !/too thin/.test(text(".lr-promises")), text(".lr-promises"));
    const payNow = () => q("[data-lr-pay]").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    q('[data-lr-pay] [name="consent"]').checked = true; q('[data-lr-pay] [name="email"]').value = "ana@example.com";
    payNow(); await wait(150);
    chk("the box has to be ticked before paying", /tick this box/.test(text("[data-lr-noted-err]")) && !sent.some(s => s.path === "/orders"), text("[data-lr-noted-err]"));
    q("[data-lr-noted]").checked = true; q("[data-lr-noted]").dispatchEvent(new Event("change", { bubbles: true }));
    payNow();
    await until(() => /The price is now/.test(text("[data-lr-pay-status]")));
    const first = sent.filter(s => s.path === "/orders" && s.method === "POST")[0];
    chk("the order carries the price that was shown, the place, and the tick", !!first && first.body.price_seen === 29900 && first.body.report_seen === "lighter" && first.body.noted.indexOf("light") !== -1 && first.body.place.barangay === "Poblacion" && first.body.place.town === "Balete" && first.body.lat === 14.01625 && first.body.place.report === undefined, first && JSON.stringify([first.body.price_seen, first.body.noted, first.body.place]));
    chk("a price that changed meanwhile is shown, and nothing is charged until the customer presses Pay again", /The price is now ₱599\. Press Pay to go on\./.test(text("[data-lr-pay-status]")) && /Pay ₱599/.test(text("[data-lr-paybtn]")) && /₱599/.test(text(".lr-order")) && /step=6/.test(location.hash), text("[data-lr-pay-status]") + " | " + text("[data-lr-paybtn]"));
    payNow();
    await until(() => /^#\/report\/LR-TEST0002\./.test(location.hash));
    const orders = sent.filter(s => s.path === "/orders" && s.method === "POST");
    chk("the second press sends the new price", orders.length === 2 && orders[1].body.price_seen === 59900 && orders[1].body.noted.indexOf("light") !== -1, orders.length);

    /* ---- one pin change of a paid order: within the lighter report only ---- */
    await until(() => q(".lr-stages"));
    chk("after paying, the order page opens for that place", /We are preparing your report/.test(text("[data-lr] h1")) && /Poblacion, Balete, Batangas/.test(text(".lr-where")), text(".lr-where"));
    const mine = kept(); location.hash = "#/location-report?step=1&change=" + NO;
    await until(() => text("[data-lr] h1") === "Change the pin" && q("#lr-map.leaflet-container") && sel("barangay") && sel("barangay").value === "Poblacion");
    chk("changing the pin starts from the order's own spot, which is not a change", q("[data-lr-confirm]").disabled === true && !q("[data-lr-place] .lr-tier"), text("[data-lr-place]"));
    await choose("town", "Bauan"); await choose("barangay", "Poblacion IV"); await wait(150);
    chk("the pin of a lighter order cannot move into a sure area: that is the full report, another product", /This spot gets the full report, and your order is for the lighter one\. Move the pin into the grey, nearer the first spot\./.test(text("[data-lr-place]")) && q("[data-lr-confirm]").disabled === true, text("[data-lr-place]"));
    await choose("province", "Aurora"); await until(() => /another price/.test(text("[data-lr-place]")));
    chk("nor can it leave Batangas for a province where the lighter report costs more", /The new spot has another price\. Choose a spot in the same province as the first one\./.test(text("[data-lr-place]")) && q("[data-lr-confirm]").disabled === true, text("[data-lr-place]"));
    await choose("province", "Batangas");
    await choose("town", "Balete"); await choose("barangay", "Malabanan");
    await until(() => !q("[data-lr-confirm]").disabled);
    q("[data-lr-confirm]").click();
    await until(() => pinMoved);
    chk("it can move to another spot of the lighter report, and the next order's answers are untouched", !!pinMoved && pinMoved.place.barangay === "Malabanan" && pinMoved.place.town === "Balete" && pinMoved.lat === 14.03 && JSON.stringify(kept()) === JSON.stringify(mine), JSON.stringify(pinMoved));

    /* ---- the lighter report ---- */
    status = "ready";
    location.hash = "#/report/" + NO + "." + CODE + "?again=1"; await wait(100); location.hash = "#/report/" + NO + "." + CODE;
    await until(() => q(".lr-report h1") && text(".lr-report h1") === report.verdict.sentence, 12000);
    const g = report.verdict.groups, page = text(".lr-report");
    chk("the report opens with its answer, which speaks of people", text(".lr-report h1") === report.verdict.sentence && /^Enough people live within a walk of this spot for 8 kinds of small business/.test(report.verdict.sentence), text(".lr-report h1"));
    chk("where the score would be it says Lighter report, with the people nearby, and how sure it is", text(".lr-grade") === "Lighter report" && !q(".lr-dial") && /Less sure/i.test(text(".lr-pills")) && !/out of 100/.test(page), text(".lr-pills"));
    chk("it says what was left out, once, near the top", /It does not compare the shops nearby\. Count them on foot with the sheet below\./.test(page), page.slice(0, 400));
    const heads = qa(".lr-groups .lr-group-row h3").map(n => n.textContent.replace(/\s+/g, " ").trim()).join(" | ");
    chk("the businesses stand in groups by the people nearby, each with its count", heads === "Enough people " + g.enough.length + " | People on the low side " + g.low.length && qa(".lr-group-ok .lr-chips li").length === g.enough.length && qa(".lr-group-mid .lr-chips li").length === g.low.length && !q(".lr-group-no"), heads);
    const rows = qa(".lr-sheet tbody tr");
    chk("the count sheet has a row for each of them, with the walk, the people, what is known and a box for the customer's own count", rows.length === report.count_sheet.length && rows.every(r => r.querySelector('input[type="number"]') && /Your count: /.test(r.querySelector("input").getAttribute("aria-label")) && /walk /.test(r.textContent) && /usual /.test(r.textContent)) && /Sari-sari store/.test(rows[0].textContent) && /likely/.test(rows[0].textContent) && rows.some(r => /licence list/.test(r.textContent)), rows.length + " " + (rows[0] || {}).textContent);
    chk("the sheet fits a phone: four columns, boxes a thumb can use, and the page does not scroll sideways", qa(".lr-sheet thead th").length === 4 && rows.every(r => r.querySelector("input").getBoundingClientRect().height >= 43.5) && document.documentElement.scrollWidth <= innerWidth + 1, document.documentElement.scrollWidth + " of " + innerWidth);
    chk("no table compares the shops here with the usual, and no business is called a gap or the best", !q(".lr-cmp:not(.lr-sheet)") && !/\bgap\b|best business|better backed/i.test(page.replace(/names no gap and gives no score/g, "")), (/[^.]*(\bgap\b|best business|better backed)[^.]*/i.exec(page) || [""])[0]);
    chk("the ranking shows people against what one shop usually has", /The bar is full where as many people live within a walk as one shop of the kind usually has\. The shops are not compared\./.test(page) && !/None here, usually 0/.test(page));
    chk("it still claims no appraisal, feasibility study or best use", /not an appraisal/.test(page) && !/highest and best use/i.test(page));
    q("[data-lr-pdf]").click();
    const pdf = await until(() => blobs.filter(b => b.type === "application/pdf")[0], 30000);
    const head = pdf ? new TextDecoder().decode(new Uint8Array(await pdf.slice(0, 5).arrayBuffer())) : "";
    chk("Download PDF makes a real PDF under 2 MB", head === "%PDF-" && pdf.size > 5000 && pdf.size < 2000000, pdf ? pdf.size : "no file");
    q("[data-lr-xlsx]").click();
    const xl = await until(() => blobs.filter(b => /spreadsheet/.test(b.type))[0], 15000);
    const xhead = xl ? new Uint8Array(await xl.slice(0, 2).arrayBuffer()) : [];
    chk("Download spreadsheet makes an .xlsx file", xhead[0] === 0x50 && xhead[1] === 0x4b, xl ? xl.size : "no file");
  } catch (e) {
    chk("test ran without error", false, String(e && e.stack || e));
  } finally {
    window.fetch = realFetch; URL.createObjectURL = realCreate;
    window.__msOk = window.__msChecks.length > 0 && window.__msChecks.every(c => c.ok);
    window.__msDone = true;
  }
})();
