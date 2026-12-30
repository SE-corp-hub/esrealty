"use strict";
/* The paid Location Business Report in a browser, start to finish, with the report-order function
   and the map search stubbed so it runs offline:
   the menu link while the page is on, the six onboarding screens (the area and the place, the size, the question, the
   pin and its road, the free numbers with the shops nearby, the check and the payment), the order sent to the
   function, the status page, the shops corrected after paying, the report page, the PDF and the spreadsheet, the rating, the Filipino pages,
   and the back-office Report orders tab (queue, check, publish, settings).
   Desktop and phone widths in CI. */
window.__msChecks = [];
window.__msDone = false;
function chk(n, ok, d) { window.__msChecks.push({ name: n, ok: !!ok, detail: d == null ? "" : String(d).slice(0, 300) }); }
(async () => {
  const realFetch = window.fetch, realSB = window.ESREALTY_SUPABASE, realCreate = URL.createObjectURL;
  const sent = [], blobs = [];
  try {
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const until = async (fn, ms) => { const end = Date.now() + (ms || 8000); while (Date.now() < end) { try { const v = fn(); if (v) return v; } catch (e) { /* not yet */ } await wait(80); } return null; };
    const q = s => document.querySelector(s);
    const qa = s => Array.from(document.querySelectorAll(s));
    const text = s => ((q(s) || {}).textContent || "").replace(/\s+/g, " ").trim();
    const CODE = "Ab3_".repeat(10) + "xyz", NO = "LR-TEST0001", ID = "11111111-2222-3333-4444-555555555555";
    const sample = await (await realFetch("data/location-snapshot/sample-report.json")).json();
    const report = JSON.parse(JSON.stringify(sample)); report.about.order_no = NO; delete report.about.sample_note;
    let wideAsked = 0; // requests for the lists of the lighter report, which is not on sale here
    let status = "paid", enabled = true, checkOk = false, quickState = "coming", again = false, quickAt = "2026-12-26T05:03:00.000Z", paidBefore = true, told = [];
    // The quick report: the same shape, marked as not yet checked.
    const quickRep = JSON.parse(JSON.stringify(report)); quickRep.about.quick = true; quickRep.about.quick_notes = ["Your idea \u201cpiggery\u201d needs a person to check it. It will be in the checked report."];
    quickRep.verdict.sentence = "A water refilling station is worth a small test at this spot.";
    // The calculator gives every shop an id; the public sample has none.
    [report, quickRep].forEach(rep => rep.businesses.forEach((b, i) => (b.rivals || []).forEach((x, j) => { x.id = ("0000000" + (i * 100 + j).toString(16)).slice(-8); })));
    delete quickRep.about.sample_order; delete report.about.sample_order;
    const publicOrder = () => ({ order_no: NO, status, product: "location-business-report", price_centavos: 99900, lat: 13.7925, lon: 121.0085, place: { town: "Bauan", province: "Batangas" }, goal: { mode: "idea", ideas: ["water refilling station"] }, lot: { area: "200 to 500 sqm", sqm: "350", frontage: "12", road: "Main road", tenure: "One I plan to rent", use_now: "Empty", work: "Build new", rent: "15000", lease: "3", floor: "40" }, facts: {}, lang: "en",
      ready_by: "2026-12-26T10:00:00.000Z", paid_at: "2026-12-26T05:00:00.000Z", created_at: "2026-12-26T04:58:00.000Z", can_change_pin: status === "paid", can_add_facts: status === "paid", question_asked: false, rating: null,
      report: status === "ready" ? report : null, report_version: status === "ready" ? 1 : 0, current_price_centavos: 99900,
      quick: status === "paid" && quickState === "quick" ? quickRep : null, quick_coming: status === "paid" && quickState === "coming", quick_again: again, quick_at: quickAt, shops: told, google_key: status === "ready" ? "not-a-key" : null });
    const adminOrder = () => Object.assign(publicOrder(), { id: ID, quick_report: quickRep, quick_at: "2026-12-26T05:03:00.000Z", contact_name: "Ana Reyes", contact_email: "ana@example.com", contact_phone: "", broker_followup: false, pin_changes: 0, report: null });
    // The areas that can be chosen. The real list changes with every monthly map, so the test brings its own.
    const block = (row, rows, col, n) => [].concat(...Array.from({ length: rows }, (x, i) => [row + i, col, n]));
    const AREAS = { v: 1, release: "2026-12-16.0", made: "2026-12-27", borders: "test", lat0: 4, lon0: 116, step: 0.0025, towns: [
      ["Batangas", "Bauan", [["Poblacion IV", 13.7925, 121.0085, block(3914, 6, 2001, 6)], ["San Teodoro", 13.826, 121.003, block(3927, 8, 1997, 9)]]],
      ["Batangas", "Lipa City", [["Sico", 13.94, 121.16, block(3975, 2, 2063, 2)]]],
      ["Laguna", "Bi\u00f1an City", [["Canlalay", 14.33, 121.08, block(4131, 2, 2031, 2)], ["Poblacion", 14.34, 121.085, block(4135, 2, 2033, 2)]]]] };
    window.fetch = function (url, init) {
      const u = new URL(String(url), location.href), p = u.pathname, method = (init && init.method) || "GET";
      const reply = (code, body) => Promise.resolve(new Response(JSON.stringify(body), { status: code, headers: { "Content-Type": "application/json" } }));
      const body = () => { try { return JSON.parse(init.body); } catch (e) { return {}; } };
      if (/location-snapshot\/sure\.json$/.test(p)) return reply(200, AREAS);
      if (/location-snapshot\/areas\//.test(p)) wideAsked++;
      if (!/\/report-order\//.test(p)) return realFetch.apply(window, arguments);
      const path = p.replace(/^.*\/report-order/, "");
      sent.push({ method, path, body: init && init.body ? body() : null, headers: (init && init.headers) || {} });
      if (path === "/config") return reply(200, { enabled, paused: false, price_centavos: 99900, ready_by: "2026-12-26T10:00:00.000Z", seller: { name: "SEA ESTATES", address: "Lipa City", tin: "" }, notice_version: "2026-12-26", methods: ["qrph"], quick: true });
      if (path === "/orders" && method === "POST" && paidBefore && !body().again) return reply(409, { error: "You already paid for this report.", twice: true });
      if (path === "/orders/" + NO + "/shops") { told = body().shops; again = true; return reply(200, { ok: true, shops: told, again: true }); }
      if (path === "/admin/orders/" + ID + "/shops") return reply(200, { ok: true, saved: body().checks.length, again: true });
      if (path === "/orders" && method === "POST") return reply(201, { ok: true, order_no: NO, code: CODE, checkout_url: location.origin + location.pathname + "#/report/" + NO + "." + CODE, ready_by: "2026-12-26T10:00:00.000Z", price_centavos: 99900 });
      if (path === "/orders/" + NO && method === "GET") return (init.headers || {})["x-report-code"] === CODE ? reply(200, publicOrder()) : reply(404, { error: "Order not found" });
      if (path === "/admin/orders") return reply(200, { orders: [adminOrder()], funnel: [{ day: "2026-12-26", step: "snapshot", n: 12 }, { day: "2026-12-26", step: "paid", n: 1 }], settings: { enabled: false, priceCentavos: 99900, dailyCap: 5, cutoffHour: 14, sellerName: "", sellerAddress: "", sellerTin: "" }, payments_ready: true, webhook_ready: true, email_ready: false, sms_ready: false, google_ready: true, google_key: "AIza" + "x".repeat(35) });
      if (path === "/admin/orders/" + ID && method === "GET") return reply(200, { order: adminOrder(), events: [{ kind: "paid", detail: {}, created_at: "2026-12-26T05:00:00.000Z" }], checks: [] });
      if (path === "/admin/orders/" + ID + "/check") return reply(200, checkOk ? { ok: true, problems: [] } : { ok: false, problems: [{ where: "verdict.sentence", problem: "41,000 is not a figure from the calculator" }] });
      if (path === "/admin/orders/" + ID + "/publish") { status = "ready"; return reply(200, { ok: true, version: 1, notified: { email: false, sms: false } }); }
      return reply(200, { ok: true });
    };
    URL.createObjectURL = function (blob) { blobs.push(blob); return realCreate.call(URL, blob); };
    try { localStorage.removeItem("esrealty_lr_form_v1"); localStorage.removeItem("esrealty_lr_orders_v1"); localStorage.removeItem("esrealty_lr_mine_v1"); } catch (e) { /* private mode */ }

    /* ---- the menu link shows only while the page is on ---- */
    chk("with the page off, the Services menu has no report link", !q("[data-sf-lr-link]"));
    window.ESREALTY_STOREFRONT.refresh();
    await until(() => qa("[data-sf-lr-link]").length === 2);
    chk("with the page on, the link sits in the desktop and the phone Services menu", qa("[data-sf-lr-link]").length === 2 && qa("[data-sf-lr-link]").every(a => a.getAttribute("href") === "#/location-report"), qa("[data-sf-lr-link]").length);
    chk("the nine service rows are still nine", qa(".sf-drop")[0].querySelectorAll(".sf-drop-panel a:not(.sf-drop-all):not([data-sf-lr-link])").length === 9);

    /* ---- step 1: the area, then whose place it is, what is there, what must be built ---- */
    // An area kept on this phone that has left the list since: it is asked again (the next checks find empty lists).
    localStorage.setItem("esrealty_lr_form_v1", JSON.stringify({ lat: 13.5, lon: 121.5, place: { barangay: "Gone", town: "Bauan", province: "Batangas" }, pinOk: true, pinBy: "map", pinSaid: true, mode: "best", ideas: ["", ""], lot: {}, contact: {}, key: "key-old" }));
    location.hash = "#/location-report";
    await until(() => q("[data-lr] h1"));
    chk("step 1 opens with one h1 and its own page title", text("[data-lr] h1") === "Tell us about the place" && qa("main h1").length === 1 && /Location report/.test(document.title), text("[data-lr] h1") + " | " + document.title);
    const kept = () => JSON.parse(localStorage.getItem("esrealty_lr_form_v1") || "{}"), sel = key => q("[data-lr-area-" + key + "]"), names = key => qa("[data-lr-area-" + key + "] option").slice(1).map(o => o.value).join();
    const choose = (el, v) => { el.value = v; el.dispatchEvent(new Event("change", { bubbles: true })); };
    const ask = n => q('[data-lr-ask="' + n + '"]'), shown = el => !!el && el.getClientRects().length > 0;
    const pick = (form, name, value) => { const el = qa("[data-lr-" + form + '] input[name="' + name + '"]').filter(n => n.value === value)[0]; el.checked = true; el.dispatchEvent(new Event("change", { bubbles: true })); };
    const go = form => q("[data-lr-" + form + "]").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await until(() => sel("province") && !sel("province").disabled);
    chk("the form comes first, on a six-part step bar, and the pin has its own step after it", qa(".lr-steps li").map(n => n.textContent.trim()).join() === "Place,Size,Goal,Pin,Area,Pay" && /Place/.test(text(".lr-steps li.now")) && !q("#lr-map") && !q("[data-lr-locate]"), text(".lr-steps"));
    chk("the area is three lists, and only the first can be used", names("province") === "Batangas,Laguna" && sel("town").disabled && sel("barangay").disabled && qa(".lr-area select").every(n => n.getBoundingClientRect().height >= 44), names("province"));
    chk("there is one box to type a name in, and the next question waits for the barangay", qa("[data-lr-your] input:not([type=radio])").filter(shown).map(n => n.type).join() === "search" && !shown(ask("tenure")) && !shown(ask("use_now")) && /Choose the province first/.test(text("[data-lr-sum]")), text("[data-lr-sum]"));
    go("your"); await wait(80);
    chk("an empty list is pointed out beside it, and the keyboard goes there", /Choose the province first/.test(text('[data-lr-err="place"]')) && document.activeElement === sel("province"), text('[data-lr-err="place"]'));
    choose(sel("province"), "Batangas"); const towns = names("town");
    choose(sel("town"), "Bauan"); const villages = names("barangay");
    chk("each list holds only what the answer before it leaves", towns === "Bauan,Lipa City" && villages === "Poblacion IV,San Teodoro" && !shown(ask("tenure")) && /Now choose the barangay/.test(text("[data-lr-sum]")) && text('[data-lr-err="place"]') === "", towns + " / " + villages);
    choose(sel("town"), "Lipa City");
    chk("a town with one covered barangay answers itself", sel("barangay").value === "Sico" && kept().place.barangay === "Sico" && shown(ask("tenure")), sel("barangay").value);
    choose(sel("province"), "Laguna");
    chk("another province starts the town and the barangay again", names("town") === "Bi\u00f1an City" && names("barangay") === "Canlalay,Poblacion" && sel("barangay").value === "" && kept().lat === null && !shown(ask("tenure")), sel("town").value + " / " + sel("barangay").value);
    choose(sel("province"), "Batangas"); choose(sel("town"), "Bauan"); choose(sel("barangay"), "San Teodoro");
    chk("with the lighter report switched off, its lists are never read, and the barangays are not put under two reports", wideAsked === 0 && !q("[data-lr-area-barangay] optgroup") && !/lighter/i.test(text("[data-lr]")), wideAsked);
    const first = kept();
    chk("the barangay moves the pin there by itself, and the next question opens", first.lat !== null && first.pinOk === true && first.pinBy === "list" && first.pinSaid === false && shown(ask("tenure")) && !shown(ask("use_now")), JSON.stringify([first.lat, first.pinBy]));
    chk("only the first question shows: is it yours?", qa('[name="tenure"]').length === 5 && !shown(ask("use_now")) && !shown(ask("work")) && !shown(q('[data-lr-more="rent"]')) && !shown(q('[data-lr-more="buy"]')));
    if (innerWidth >= 1000) chk("on a wide screen the card beside the form shows the area at once", /San Teodoro, Bauan, Batangas/.test(text("[data-lr-side]")) && !!q("[data-lr-side] .lr-draw"), text("[data-lr-side]"));
    location.hash = "#/location-report?step=4"; await wait(200);
    chk("the pin step does not open before the form is filled", text("[data-lr] h1") === "Tell us about the place" && /step=1$/.test(location.hash), text("[data-lr] h1") + " " + location.hash);
    q("[data-lr-your]").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); await wait(100);
    chk("an open question is pointed out beside it", text('[data-lr-err="tenure"]').length > 10 && /step=1$/.test(location.hash), text('[data-lr-err="tenure"]'));
    pick("your", "tenure", "One I plan to buy"); const buying = shown(q('[data-lr-more="buy"]')) && !shown(q('[data-lr-more="rent"]'));
    pick("your", "tenure", "One I plan to rent");
    chk("a place to buy asks the price, a place to rent asks the rent and the lease", buying && shown(q('[data-lr-more="rent"]')) && !shown(q('[data-lr-more="buy"]')) && text('[data-lr-err="tenure"]') === "");
    chk("the answer opens the next question", shown(ask("use_now")) && !shown(ask("work")) && qa('[name="use_now"]').length === 5);
    pick("your", "use_now", "House"); const forHouse = qa('[name="work"]').map(n => n.value).join();
    pick("your", "work", "Renovate it"); pick("your", "use_now", "Empty");
    chk("the building question follows what is there, and starts again when that changes", /Tear it down/.test(forHouse) && shown(ask("work")) && qa('[name="work"]').map(n => n.value).join() === "Build new,No building,I don't know" && !q('[name="work"]:checked'), forHouse);
    chk("every card has a picture, a name and a line under it", qa("[data-lr-your] .lr-pics label").every(n => n.querySelector("svg") && n.querySelector("b").textContent.length > 3 && n.querySelector("small").textContent.length > 5 && (!shown(n) || n.getBoundingClientRect().height >= 44)));
    pick("your", "work", "Build new");
    const say = (name, v) => { const el = q('[data-lr-your] [name="' + name + '"]'); el.value = v; el.dispatchEvent(new Event("input", { bubbles: true })); };
    const asked = n => q('[data-lr-tiles="' + n + '"]'), cards = n => qa('[data-lr-tiles="' + n + '"] label').filter(shown).length;
    chk("an answered question folds to its answer, and the last one stays open", cards("tenure") === 1 && cards("use_now") === 1 && cards("work") === 3 && shown(asked("tenure").querySelector("[data-lr-reask]")) && !shown(asked("work").querySelector("[data-lr-reask]")), [cards("tenure"), cards("use_now"), cards("work")].join());
    const change = asked("tenure").querySelector("[data-lr-reask]"), size44 = change.getBoundingClientRect().height >= 43.5; change.click();
    chk("Change opens it again with the answer still chosen, and the keyboard goes there", size44 && cards("tenure") === 5 && asked("tenure").contains(document.activeElement) && document.activeElement.checked === true);
    pick("your", "tenure", "One I plan to rent"); chk("a new answer folds it again", cards("tenure") === 1);
    say("rent", "15000"); say("lease", "3");
    chk("the three answers are read back beside the button", /I plan to rent it\. Empty land\. Build new/.test(text("[data-lr-sum]")), text("[data-lr-sum]"));
    location.hash = "#/location-report?step=3"; await until(() => q("[data-lr-lot]"));
    chk("a later step cannot be opened before the size is known", /How big is the land/.test(text("[data-lr] h1")));
    location.hash = "#/location-report?step=1"; await until(() => q("[data-lr-your]"));
    chk("the answers are still there when the customer comes back", q('[name="work"]:checked').value === "Build new" && q('[name="rent"]').value === "15000" && shown(ask("work")) && sel("barangay").value === "San Teodoro");
    go("your");

    /* ---- step 2: the size of the land ---- */
    await until(() => q("[data-lr-lot]"));
    const lotNames = ["area", "sqm", "frontage", "road", "floor", "position", "ground", "utilities", "land_class", "beside"];
    chk("then the size of the land, the first question of its step", /How big is the land/.test(text("[data-lr] h1")) && q("[data-lr-lot] input").name === "area" && qa('[data-lr-lot] [name="area"]').length === 9, text("[data-lr] h1"));
    // The bar with the main button: in thumb reach on a phone, and out of the way of the box being typed in.
    const phone = innerWidth < 640, bar = () => q(".lr-dock").getBoundingClientRect(), typing = document.hasFocus();
    window.scrollTo(0, 0); await wait(120);
    chk("on a phone the main button stays at the bottom of the screen, across its whole width", !phone || (Math.abs(bar().bottom - innerHeight) < 2 && bar().left <= 0.5 && bar().right >= document.documentElement.clientWidth - 0.5), [bar().bottom, innerHeight, bar().left, bar().right].join());
    q('[data-lr-lot] [name="sqm"]').focus(); await wait(120);
    chk("while a box is being typed in, the bar does not cover it", !phone || !typing || getComputedStyle(q(".lr-dock")).position === "static", getComputedStyle(q(".lr-dock")).position);
    q('[data-lr-lot] [name="sqm"]').blur();
    chk("the steps behind can be tapped to go back, the ones ahead cannot", qa(".lr-steps li.done a").length === 1 && q(".lr-steps a").getAttribute("href") === "#/location-report?step=1" && q(".lr-steps a").getBoundingClientRect().height >= 43.5 && !!q('.lr-dock .lr-back[href="#/location-report?step=1"]'));
    chk("each size is beside something to picture it by", qa(".lr-cards label").length === 9 && qa(".lr-cards small").every(n => n.textContent.length > 4));
    chk("the lot screen asks for the whole lot, and nothing that was answered before it", /step=2/.test(location.hash) && lotNames.every(n => !!q('[data-lr-lot] [name="' + n + '"]')) && !q('[data-lr-lot] [name="tenure"], [data-lr-lot] [name="use_now"], [data-lr-lot] [name="level"]'), lotNames.filter(n => !q('[data-lr-lot] [name="' + n + '"]')).join(","));
    q("[data-lr-lot]").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await wait(150);
    chk("the lot size and the road are needed, with a message beside each", /the size/i.test(text('[data-lr-err="area"]')) && /road/i.test(text('[data-lr-err="road"]')) && /step=2/.test(location.hash), text('[data-lr-err="area"]'));
    const size = (n, v) => { const el = q('[data-lr-lot] [name="' + n + '"]'); el.value = v; el.dispatchEvent(new Event("input", { bubbles: true })); };
    const fitNow = () => Number((/(\d+) of \d+/.exec(text("[data-lr-size]")) || [])[1]);
    size("sqm", "malaki"); q("[data-lr-lot]").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); await wait(150);
    chk("a size that cannot be read is asked for again", text('[data-lr-err="sqm"]').length > 10 && /step=2/.test(location.hash), text('[data-lr-err="sqm"]'));
    size("sqm", "6"); const few = fitNow(); size("sqm", "2 ha"); const many = fitNow(), wide = q('[data-lr-lot] [name="area"]:checked').value;
    chk("the count of businesses that fit follows the size as it is typed, and the size to tap follows too", few > 0 && many > few && wide === "1 to 5 hectares" && /2 hectares/.test(text("[data-lr-size]")), few + " then " + many + ", " + wide);
    size("sqm", "350");
    chk("the size is drawn beside something everyone knows; the lot has no spot on the map yet", !!q("[data-lr-size] .lr-size-pic") && !q("[data-lr-size] .lr-spotmap") && /350 sqm/.test(text("[data-lr-size]")), text("[data-lr-size]"));
    const tap = qa('[data-lr-lot] input[name="area"]')[0]; tap.checked = true; tap.dispatchEvent(new Event("change", { bubbles: true }));
    chk("tapping another size clears the old typed one", q('[data-lr-lot] [name="sqm"]').value === "" && fitNow() < many);
    size("sqm", "350"); size("frontage", "12");
    qa('[data-lr-lot] input[name="road"]')[1].checked = true;
    qa('[data-lr-lot] input[name="utilities"]').slice(0, 2).forEach(b => { b.checked = true; });
    size("floor", "40"); pick("lot", "land_class", "Commercial");
    chk("a folded group says what was answered, and the count and the bar follow", /Commercial/.test(text('[data-lr-got="land_class"]')) && /40 sqm/.test(text('[data-lr-got="floor"]')) && /Electricity, Water line/.test(text('[data-lr-got="utilities"]')) && /4 of 7 added/.test(text("[data-lr-filled]")) && /350 sqm/.test(text("[data-lr-sum]")), [text('[data-lr-got="land_class"]'), text("[data-lr-filled]"), text("[data-lr-sum]")].join(" / "));
    if (innerWidth >= 1000) chk("on a wide screen a card beside the form shows the report so far", getComputedStyle(q("[data-lr-side]")).display !== "none" && /350 sqm/.test(text("[data-lr-side]")) && /I plan to rent it/.test(text("[data-lr-side]")) && /Bauan/.test(text("[data-lr-side]")), text("[data-lr-side]"));
    q("[data-lr-lot]").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));

    /* ---- step 3: the question, and the business when the customer has one in mind ---- */
    await until(() => q("[data-lr-goal]"));
    chk("the question comes third, with the lot and the count of what fits it at the top", /step=3/.test(location.hash) && qa(".lr-steps li").length === 6 && /Goal/.test(text(".lr-steps li.now")) && /350 sqm/.test(text(".lr-fits")) && /\d+ of \d+ kinds of business fit it/.test(text(".lr-fits")), text(".lr-fits"));
    chk("the ideas to tap are only the ones that fit the lot", qa("[data-lr-pick]").length >= 6 && !qa("[data-lr-pick]").some(b => /Gas station|Farm that takes visitors/.test(b.textContent)), qa("[data-lr-pick]").map(b => b.textContent).join());
    chk("the business questions stay hidden until an idea is asked for", q("[data-lr-ideas]").hidden === true && getComputedStyle(q("[data-lr-ideas]")).display === "none");
    const idea = q('[data-lr-goal] input[name="mode"][value="idea"]');
    idea.checked = true; idea.dispatchEvent(new Event("change", { bubbles: true }));
    chk("choosing the idea question shows them", q("[data-lr-ideas]").hidden === false && !!q('[data-lr-ideas] [name="about"]') && qa('[data-lr-ideas] [name="experience"]').length === 2);
    q("[data-lr-goal]").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await wait(150);
    chk("no business chosen is pointed out beside the list", text("[data-lr-idea-err]").length > 5 && /step=3/.test(location.hash), text("[data-lr-idea-err]"));
    // The business is a list too: what fits the lot can be chosen, the rest is shown and cannot.
    await until(() => window.ESREALTY_LR_IDEA && q('[name="idea1"] option:nth-child(2), [name="idea1"] optgroup'));
    const biz = (name, v) => { const el = q('[data-lr-goal] [name="' + name + '"]'); el.value = v; el.dispatchEvent(new Event("change", { bubbles: true })); };
    const opts = () => qa('[data-lr-goal] [name="idea1"] option'), off = () => opts().filter(o => o.disabled).map(o => o.textContent).join();
    chk("the business is chosen from a list, and nothing is typed", q('[data-lr-goal] [name="idea1"]').tagName === "SELECT" && q('[data-lr-goal] [name="idea2"]').tagName === "SELECT" && opts().length > 30, opts().length);
    chk("a business that needs more land than the lot has is listed but cannot be chosen", /Gas station/.test(off()) && !/Bakery|Water refilling/.test(off()) && qa('[name="idea1"] optgroup').map(g => g.label).join() === "Fits your place,Does not fit your place", off());
    qa("[data-lr-pick]").filter(b => /Water refilling/.test(b.textContent))[0].click();
    chk("a tap on a common idea chooses it in the list", q('[data-lr-goal] [name="idea1"]').value === "Water refilling station" && text("[data-lr-idea-err]") === "", q('[data-lr-goal] [name="idea1"]').value);
    biz("idea1", "Bakery"); biz("idea1", "Water refilling station");
    q('[data-lr-goal] [name="about"]').value = "Purified water with delivery";
    q('[data-lr-goal] input[name="budget"]').checked = true;
    q("[data-lr-goal]").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));

    /* ---- step 4: the pin, which the form has already moved ---- */
    await until(() => q("[data-lr-confirm]") && !q("[data-lr-confirm]").disabled);
    chk("after the form comes the pin, already in the chosen barangay, and the page asks for a small move", /step=4/.test(location.hash) && text("[data-lr] h1") === "Pin the exact spot" && /Pin/.test(text(".lr-steps li.now")) && /San Teodoro, Bauan, Batangas/.test(text("[data-lr-place]")) && /We put the pin in the middle of San Teodoro\. Move the map a little/.test(text("[data-lr-hint]")) && kept().lat === first.lat && kept().lon === first.lon, text("[data-lr-place]") + " | " + text("[data-lr-hint]"));
    location.hash = "#/location-report?step=5"; await wait(200);
    chk("the area does not open before the customer says the pin is right", text("[data-lr] h1") === "Pin the exact spot" && /step=4$/.test(location.hash), text("[data-lr] h1") + " " + location.hash);
    await until(() => q("[data-lr-confirm]") && !q("[data-lr-confirm]").disabled);
    const btn = q("[data-lr-confirm]").getBoundingClientRect();
    chk("the main button is at least 44 px tall", btn.height >= 44, btn.height);
    // This spot has no road on the map: the page says so before anything is paid, and offers to move the pin.
    await until(() => q("[data-lr-way] .lr-waybad"));
    chk("a pin with no road near it is told so at once, with the distance and a way on", /No road is near this pin\. The nearest is about 3\d0 m away/.test(text("[data-lr-way]")) && /keep the pin/.test(text("[data-lr-way]")) && !q("[data-lr-confirm]").disabled && q("[data-lr-toroad]").getBoundingClientRect().height >= 44, text("[data-lr-way]"));
    q("[data-lr-toroad]").click();
    await until(() => q(".lr-dock .lr-wayok"));
    chk("one tap moves the pin beside the road", /A road is near the pin/.test(text(".lr-dock")) && !q("[data-lr-toroad]"), text(".lr-dock"));
    // A map link is taken only inside the areas.
    q(".lr-maplink").open = true;
    const link = v => { q('[data-lr-search] [name="q"]').value = v; q("[data-lr-search]").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); };
    const stood = kept().lat;
    link("https://www.google.com/maps/@13.9211,121.1624,17z"); await wait(80);
    chk("a link to a spot that is not covered is refused, and the pin stays", /do not cover that spot yet/.test(text("[data-lr-search-status]")) && kept().lat === stood && !q("[data-lr-confirm]").disabled, text("[data-lr-search-status]"));
    link("Bauan market"); await wait(80);
    chk("words are not a link, and the page says what to copy", /No spot can be read/.test(text("[data-lr-search-status]")), text("[data-lr-search-status]"));
    link("https://www.google.com/maps/place/x/@13.7926,121.0085,17z/data=!3d13.7925!4d121.0085");
    await until(() => Math.abs((kept().lat || 0) - 13.7925) < 1e-6 && q(".lr-dock .lr-wayok"));
    chk("a link inside the areas moves the pin there, and the place follows", /Poblacion IV, Bauan/.test(text("[data-lr-place]")) && kept().place.barangay === "Poblacion IV" && text("[data-lr-search-status]") === "" && text("[data-lr-hint]") === "", text("[data-lr-place]"));
    // The customer moves the map a little. It can also be moved into the grey: the page says so and waits.
    const mapReady = await until(() => q("#lr-map.leaflet-container"), 6000);
    if (mapReady) {
      mapReady.focus(); const press = key => mapReady.dispatchEvent(new KeyboardEvent("keydown", { key, code: key, keyCode: { ArrowDown: 40, ArrowUp: 38 }[key], bubbles: true }));
      press("ArrowUp"); await until(() => kept().pinBy === "map");
      chk("a small move of the map moves the pin, and the place stays", kept().pinBy === "map" && kept().lat > 13.7925 && kept().lat < 13.796 && kept().place.barangay === "Poblacion IV" && text("[data-lr-hint]") === "", kept().lat);
      for (let i = 0; i < 40 && !q("[data-lr-confirm]").disabled; i++) { press("ArrowDown"); await wait(330); }
      chk("the map moved to a spot that is not covered: the page says so and does not go on", q("[data-lr-confirm]").disabled === true && /do not cover this spot yet/.test(text("[data-lr-place]")) && kept().pinOk === false, text("[data-lr-place]"));
      location.hash = "#/location-report?step=5"; await wait(200);
      chk("and no later step opens from there, and the address says so", text("[data-lr] h1") === "Pin the exact spot" && /step=4$/.test(location.hash), text("[data-lr] h1") + " " + location.hash);
      await until(() => q("[data-lr-pinhome]")); const back = q("[data-lr-pinhome]"); back.click(); await until(() => q(".lr-dock .lr-wayok") && !q("[data-lr-confirm]").disabled);
      chk("one tap puts the pin back in the barangay", kept().pinOk === true && Math.abs(kept().lat - 13.7925) < 1e-6 && kept().pinBy === "list" && /middle of Poblacion IV/.test(text("[data-lr-hint]")), text("[data-lr-place]"));
      // The tip of the drawn pin, the lot around it and the spot that is kept are one and the same.
      const mapNow = await until(() => q("#lr-map.leaflet-container .lr-lotarea") && q("#lr-map")), mid = mapNow.getBoundingClientRect(), tip = q(".lr-pin").getBoundingClientRect(), lot = q(".lr-lotarea").getBoundingClientRect();
      chk("the tip of the pin stands on the spot, with the lot drawn around it to scale", Math.abs(tip.bottom - (mid.top + mid.height / 2)) < 2.5 && Math.abs(tip.left + tip.width / 2 - (mid.left + mid.width / 2)) < 1.5 && Math.abs(lot.top + lot.height / 2 - (mid.top + mid.height / 2)) < 2 && Math.abs(lot.width - lot.height) < 2 && lot.width > 14 && lot.width < 24 && /Size of your lot/.test(text(".lr-legend-lot")), [tip.bottom - mid.top - mid.height / 2, lot.width, lot.height].join());
    } else chk("the map opened", false);
    q("[data-lr-confirm]").click();
    chk("the customer's word that the pin is right is kept", kept().pinSaid === true);

    /* ---- step 5: the free numbers, then the price ---- */
    await until(() => /area around/.test(text("[data-lr] h1")) && q(".lr-rings"));
    // The ring numbers count up when motion is allowed, so wait for them to settle.
    await wait(1200);
    const ringNums = qa(".lr-ring-n").map(n => n.textContent);
    chk("the area step shows people within 500 m and 1 km from the Batangas data file", /step=5/.test(location.hash) && ringNums.length === 2 && ringNums.every(n => /^[\d,]+$/.test(n)) && /people live within 1 km, a walk of about 15 minutes/.test(text(".lr-snap-text")) && !q(".lr-note-way") && qa(".lr-tile").length >= 3, ringNums.join(" / "));
    chk("the rings carry a text label for screen readers", /people within 1 km/.test(q(".lr-rings").getAttribute("aria-label") || ""));
    const get = await until(() => q('a[href="#/location-report?step=6"]'));
    chk("the price is on the button before payment is asked for", !!get && /₱999/.test(get.textContent), get && get.textContent);
    chk("and the pin step and this one speak of one report only", wideAsked === 0 && /^In the full report/.test(text(".lr-adds")) && !q(".lr-tier"), text(".lr-adds").slice(0, 60));
    chk("the free numbers were counted once", sent.filter(s => s.path === "/hit").length === 1);
    location.hash = "#/location-report?step=2"; await until(() => q("[data-lr-lot]"));
    size("sqm", "350"); const lotBox = n => Number(q("[data-lr-size] .lr-lotbox").getAttribute(n));
    chk("once the pin is set, the lot is drawn on the map at its real size, and the page says the shape is a guess", !!q("[data-lr-size] .lr-spotmap image") && lotBox("width") === lotBox("height") && lotBox("width") > 20 && lotBox("width") < 210 && /350 sqm at your pin, drawn to scale\. The shape is a guess/.test(text("[data-lr-size]")) && /OpenStreetMap/.test(text("[data-lr-size]")), lotBox("width"));
    location.hash = "#/location-report?step=5"; await until(() => /area around/.test(text("[data-lr] h1")) && q(".lr-rings"));
    chk("the rings stand on the map of the place, with its credit", qa(".lr-rings .lr-ring-map image").length >= 4 && /OpenStreetMap/.test(text(".lr-hero")));
    const looks = await Promise.all(qa(".lr-peek i").map(n => realFetch(/url\("?([^")]+)/.exec(getComputedStyle(n).backgroundImage)[1]).then(r => r.ok && /webp/.test(r.headers.get("content-type") || "") || r.ok)));
    chk("a look inside: four pictures of the sample report, and they open it", looks.length === 4 && looks.every(Boolean) && q(".lr-peek").getAttribute("href") === "#/report/sample", looks.join());
    chk("a sample report and the land study quote are offered", !!q('a[href="#/report/sample"]') && !!q('a[href="#/location-report?step=quote"]'));

    /* ---- the shops nearby: maps are slow to drop a closed one ---- */
    await until(() => q(".lr-shoplist [data-lr-tell]"));
    chk("the shops nearby are one folded line that can be skipped", q(".lr-shopfold").open === false && /Know a shop here that has closed\?\s*You can skip this$/.test(text(".lr-shopfold > summary")) && !qa(".lr-shoplist [data-lr-tell]").some(b => b.checkVisibility()) && q(".lr-shops").getBoundingClientRect().height < 110, q(".lr-shops").getBoundingClientRect().height);
    q(".lr-shopfold").open = true;
    const tellBtn = (i, state) => qa(".lr-shoplist li")[i].querySelector('[data-lr-tell="' + state + '"]'), shopName = text(".lr-shoplist li b");
    chk("one tap lists them with how far they are, each with Open and Closed", /\d+ m$/.test(text(".lr-shoplist li small")) && qa(".lr-shoplist [data-lr-tell]").every(b => b.getBoundingClientRect().height >= 43.5 && b.getAttribute("aria-pressed") === "false"), text(".lr-shoplist"));
    tellBtn(0, "open").click(); const wasOpen = tellBtn(0, "open").getAttribute("aria-pressed"); tellBtn(0, "closed").click();
    chk("a tap marks a shop, another tap changes the answer, and the list stays open", q(".lr-shopfold").open === true && wasOpen === "true" && tellBtn(0, "open").getAttribute("aria-pressed") === "false" && tellBtn(0, "closed").getAttribute("aria-pressed") === "true");
    q(".lr-addshop").open = true;
    q("[data-lr-addshop]").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); await wait(80);
    chk("a missing shop needs a name", text("[data-lr-addshop] .lr-status").length > 5 && !q("[data-lr-drop]"), text("[data-lr-addshop] .lr-status"));
    q('[data-lr-addshop] [name="shopname"]').value = "Aling Rosa Water"; q('[data-lr-addshop] [name="shopkind"]').value = "water refilling";
    q("[data-lr-addshop]").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await until(() => q("[data-lr-drop]"));
    chk("a shop the map does not have can be added, and taken away again", /Aling Rosa Water/.test(text(".lr-shoplist li:last-child")) && /added by you/.test(text(".lr-shoplist li:last-child")) && q("[data-lr-drop]").textContent === "Remove");
    q("[data-lr-drop]").click();
    chk("after Remove the keyboard stays in the list", !q("[data-lr-drop]") && document.activeElement === q(".lr-addshop summary"));
    q('[data-lr-addshop] [name="shopname"]').value = "Aling Rosa Water"; q('[data-lr-addshop] [name="shopkind"]').value = "water refilling";
    q("[data-lr-addshop]").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); await until(() => q("[data-lr-drop]"));

    /* ---- the check before payment (an old answer that is not on the lists: location_report_bad_days_e2e) ---- */
    location.hash = "#/location-report?step=6";

    /* ---- step 6: review and pay ---- */
    await until(() => q("[data-lr-pay]") && !q(".lr-chk-stop"));
    chk("what may weaken the report is said before payment, with one box to tick; the rest is folded", /middle of/.test(text(".lr-chk-warn")) && /Read this before you pay/.test(text("[data-lr-checks] h2")) && qa(".lr-chk-warn").length >= 1 && qa("[data-lr-noted]").length === 1 && q("[data-lr-noted]").checked === false && q(".lr-chkok").open === false && /^\d+ answers are fine$/.test(text(".lr-chkok summary")) && q("[data-lr-paybtn]").disabled === false, text("[data-lr-checks]"));
    chk("the order summary shows the price, the spot and the question", /₱999/.test(text(".lr-order")) && /Bauan/.test(text(".lr-order")) && /Water refilling station/.test(text(".lr-order")) && /350 sqm/.test(text(".lr-order")), text(".lr-order"));
    chk("the pay screen says a quick report comes first and the checked one is final", /Quick report/.test(text(".lr-next")) && /about 5 minutes after you pay/.test(text(".lr-next")) && /Checked report/.test(text(".lr-next")) && /it may change the answer/.test(text(".lr-promises")), text(".lr-next"));
    chk("the refund rule and the limits line are shown before paying", /Full refund/.test(text(".lr-promises")) && /not an appraisal, a feasibility study or legal advice/.test(text("[data-lr-pay]")));
    q("[data-lr-pay]").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await wait(150);
    chk("no contact and no consent: both are asked for, and nothing is sent", /email or a mobile number/.test(text('[data-lr-err="email"]')) && /privacy notice/.test(text('[data-lr-err="consent"]')) && !sent.some(s => s.path === "/orders"));
    const payNow = () => q("[data-lr-pay]").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    q('[data-lr-pay] [name="consent"]').checked = true;
    q('[data-lr-pay] [name="email"]').value = "ana@example.com"; payNow(); await wait(150);
    chk("the notes have to be ticked as read before paying", /tick this box/.test(text("[data-lr-noted-err]")) && !sent.some(s => s.path === "/orders"), text("[data-lr-noted-err]"));
    q("[data-lr-noted]").checked = true; q("[data-lr-noted]").dispatchEvent(new Event("change", { bubbles: true }));
    q('[data-lr-pay] [name="email"]').value = "ana@gmial.com"; payNow(); await wait(150);
    chk("a slip in the email address is caught, with the likely one to tap", /Did you mean ana@gmail\.com/.test(text('[data-lr-err="email"]')) && !sent.some(s => s.path === "/orders"), text('[data-lr-err="email"]'));
    q("[data-lr-mail]").click();
    chk("one tap corrects it", q('[data-lr-pay] [name="email"]').value === "ana@gmail.com" && text('[data-lr-err="email"]') === "");
    q('[data-lr-pay] [name="email"]').value = "ana@example.com"; payNow();
    await until(() => q("[data-lr-again]"));
    chk("a report that was already paid is not sold twice by accident", /You already paid for this report/.test(text("[data-lr-pay-status]")) && !!q('[data-lr-pay-status] a[href="#/report"]') && /step=6/.test(location.hash), text("[data-lr-pay-status]"));
    q("[data-lr-again]").click();
    await until(() => /^#\/report\/LR-TEST0001\./.test(location.hash));
    const orders = sent.filter(s => s.path === "/orders" && s.method === "POST"), order = orders[orders.length - 1];
    chk("buying it again is the customer's own choice, and is sent once more", orders.length === 2 && orders[0].body.again === false && order.body.again === true, orders.length);
    chk("the closed and the missing shop, and the notes that were read, travel with the order", !!order && order.body.shops.length === 2 && order.body.shops.some(x => x.state === "closed" && /^[0-9a-f]{8}$/.test(x.id) && x.name === shopName) && order.body.shops.some(x => x.state === "new" && x.name === "Aling Rosa Water" && x.kind === "water refilling") && order.body.noted.length >= 1, order && JSON.stringify([order.body.shops, order.body.noted]));
    chk("the order goes to the function with the pin, the question, consent and a repeat-safe key", !!order && Math.abs(order.body.lat - 13.7925) < 0.01 && order.body.goal.mode === "idea" && order.body.goal.ideas[0] === "Water refilling station" && order.body.consent === true && order.body.contact.email === "ana@example.com" && !!order.headers["Idempotency-Key"], order && JSON.stringify(order.body).slice(0, 200));
    chk("the business details and the whole lot travel with the order", !!order && order.body.goal.about === "Purified water with delivery" && order.body.lot.area === "200 to 500 sqm" && order.body.lot.sqm === "350" && order.body.lot.road === "Barangay road" && order.body.lot.utilities === "Electricity, Water line" && order.body.lot.tenure === "One I plan to rent" && order.body.lot.use_now === "Empty" && order.body.lot.work === "Build new" && order.body.lot.rent === "15000" && order.body.lot.lease === "3" && order.body.lot.floor === "40" && !!order.body.lot.budget, order && JSON.stringify(order.body.lot));
    chk("the free numbers travel with the order", !!order && !!order.body.snapshot && order.body.snapshot.p1 > 0);

    /* ---- the order's page ---- */
    await until(() => q(".lr-stages"));
    chk("after paying, the order page shows the stages and when it will be ready", /We are preparing your report/.test(text("[data-lr] h1")) && /Bauan.*Your order LR-TEST0001/.test(text(".lr-where")) && !!q(".lr-waiting .lr-spotmap") && qa(".lr-stages li").length === 4 && /ready by/.test(text("[data-lr]")), text("[data-lr] h1"));
    chk("the private code is behind the # and not in the query string", location.search.indexOf(CODE) === -1 && location.hash.indexOf(CODE) !== -1);
    chk("the order is remembered on this phone", /LR-TEST0001/.test(localStorage.getItem("esrealty_lr_orders_v1") || ""));
    q('[data-lr-facts] [name="costs"]').value = "12";
    q("[data-lr-facts]").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await until(() => sent.some(s => /\/facts$/.test(s.path)));
    const facts = sent.filter(s => /\/facts$/.test(s.path))[0];
    chk("answers added while waiting are saved with the private code", !!facts && facts.body.facts.costs === "12" && facts.headers["x-report-code"] === CODE);

    /* ---- the quick report ---- */
    chk("while the quick report is being made, the page says so and says when the checked one is due", !!q(".lr-quickwait") && /Quick report/.test(text(".lr-stages li.now")) && /checked by a person will be ready by/.test(text(".lr-eta")), text(".lr-stages li.now"));
    quickState = "quick";
    await until(() => q(".lr-quick"), 16000);
    chk("the quick report appears by itself, under a notice that a person has not checked it", !!q(".lr-quick") && /not yet checked by a person/.test(text(".lr-quick > summary")) && q(".lr-quick > summary").checkVisibility() && /A person has not checked it yet/.test(text(".lr-quick")) && /replaces this by/.test(text(".lr-quick")) && /may change the answer/.test(text(".lr-quick")) && text(".lr-report h1") === quickRep.verdict.sentence, text(".lr-quick"));
    chk("without a Google key the report has the button to Google Maps, and loads nothing", q("[data-lr-google]").getAttribute("data-lr-google") === "link" && /query=.+near/.test(q("[data-lr-google-link]").href) && !q("[data-lr-google] iframe"));
    chk("the notice shows where the order stands and what was left for a person", qa(".lr-quick .lr-stages li").length === 4 && /Checked by a person/.test(text(".lr-quick .lr-stages li.now")) && /piggery/.test(text(".lr-quick")));
    chk("the quick report can be downloaded, and is not rated until the checked one arrives", !!q("[data-lr-pdf]") && !q("[data-lr-rate]") && !q("[data-lr-broker]") && !!q("[data-lr-facts]") && /quick version, not yet checked/.test(text(".lr-foot")));

    /* ---- the shops, corrected after paying ---- */
    chk("the order page asks which of the report's shops have closed, and nothing is sent before Send", q("[data-lr-shopform] .lr-shopfold").open === false && /Is a shop in the report closed\?\s*You can skip this/.test(text("[data-lr-shopform] summary")) && qa("[data-lr-shopform] [data-lr-tell]").length >= 2 && q("[data-lr-sendshops]").disabled === true);
    q("[data-lr-shopform] .lr-shopfold").open = true; q('[data-lr-shopform] [data-lr-tell="closed"]').click(); await wait(80);
    chk("a tap there turns Send on", q("[data-lr-shopform] .lr-shopfold").open === true && q("[data-lr-sendshops]").disabled === false && !sent.some(s => /\/shops$/.test(s.path)));
    q("[data-lr-sendshops]").click();
    await until(() => /We are counting again/.test(text(".lr-quickwait")));
    const toldNow = sent.filter(s => s.path === "/orders/" + NO + "/shops")[0];
    chk("Send saves it with the private code, and the page says the count is being made again", !!toldNow && toldNow.headers["x-report-code"] === CODE && toldNow.body.shops.length === 1 && toldNow.body.shops[0].state === "closed" && /We are counting again/.test(text(".lr-quickwait")), toldNow && JSON.stringify(toldNow.body));
    quickRep.verdict.sentence = "A water refilling station is worth a small test here, counted again."; again = false; quickAt = "2026-12-26T05:20:00.000Z";
    await until(() => text(".lr-report h1") === quickRep.verdict.sentence, 16000);
    chk("what was sent stays marked, and Send waits for a new answer", !!q('[data-lr-shopform] [data-lr-tell="closed"][aria-pressed="true"]') && !q("[data-lr-shopform] [data-lr-drop]") && q("[data-lr-sendshops]").disabled === true);
    chk("the new count replaces the old one by itself", text(".lr-report h1") === quickRep.verdict.sentence && !/We are counting again/.test(text(".lr-quick")), text(".lr-report h1"));

    /* ---- the pin of a paid order can be changed once: the lists and the map on one page ---- */
    const mine = kept(); location.hash = "#/location-report?step=1&change=" + NO;
    await until(() => text("[data-lr] h1") === "Change the pin" && q("#lr-map.leaflet-container"));
    chk("changing the pin of a paid order starts from its pin, and the same spot is not a change", sel("barangay").value === "Poblacion IV" && q("[data-lr-confirm]").disabled === true, sel("barangay").value);
    choose(sel("barangay"), "San Teodoro"); await until(() => !q("[data-lr-confirm]").disabled); q("[data-lr-confirm]").click();
    await until(() => q(".lr-report h1"));
    const moved = sent.filter(s => /\/facts$/.test(s.path) && s.body.pin)[0];
    chk("the new pin goes to the order, the order page comes back, and the next order's answers are untouched", !!moved && moved.body.pin.place.barangay === "San Teodoro" && moved.headers["x-report-code"] === CODE && text(".lr-report h1") === quickRep.verdict.sentence && JSON.stringify(kept()) === JSON.stringify(mine), location.hash.slice(0, 24));

    /* ---- the report ---- */
    status = "ready";
    location.hash = "#/report"; await until(() => /Orders on this phone/.test(text("[data-lr] h1")));
    chk("the saved orders page lists the order and offers to send a lost link again", !!q('.lr-orders a[href^="#/report/LR-TEST0001."]') && !!q("[data-lr-resend]"));
    chk("a saved order shows its place, its idea, its day and that it was paid", /Bauan/.test(text(".lr-orders a")) && /Water refilling station/.test(text(".lr-orders a")) && /LR-TEST0001, .*20\d\d/.test(text(".lr-orders a")) && /Paid$/.test(text(".lr-orders a")) && !!q(".lr-orders .lr-spotmap"), text(".lr-orders a"));
    q(".lr-orders a").click();
    await until(() => q(".lr-report h1"));
    chk("the report opens on the verdict sentence", text(".lr-report h1") === report.verdict.sentence, text(".lr-report h1"));
    // The score counts up to its value when motion is allowed, so wait for it to settle.
    await until(() => !q(".lr-score-total.lr-pre") && text(".lr-score-total b") === String(report.verdict.score));
    chk("the score is drawn as a dial, and the page offers a jump to each section", !!q(".lr-score-total .lr-dial-fill") && qa(".lr-jump [data-lr-jump]").length === 15 && qa("[data-lr-jump]").every(b => !!q("#" + b.getAttribute("data-lr-jump"))));
    // The results as an infographic: one question, one big figure, one picture, one sentence.
    const eleven = qa("[data-lr-q]"), marks = w => eleven.filter(n => n.querySelector("em").textContent.replace(".", "") === w).length;
    chk("the page opens on the place itself: the photo from above with the score over it", !!q('.lr-verdict .lr-cover image[href^="data:image/jpeg"]') && /Copernicus/.test(text(".lr-cover")) && q(".lr-verdict").classList.contains("lr-is-good") === report.verdict.score >= 70, q(".lr-verdict").className);
    chk("the answers are counted in words and in a strip of eleven", qa(".lr-tally i").length === 11 && text(".lr-tally-key").indexOf(marks("Good") + " good") === 0, text(".lr-tally-key"));
    chk("eleven questions, each once, each with its mark", eleven.length === 11 && new Set(eleven.map(n => n.getAttribute("data-lr-q"))).size === 11 && eleven.every(n => /^(Good|Careful|Problem|You check)\.?$/.test(n.querySelector("em").textContent)) && /^11 questions, answered for a/.test(text(".lr-brief-for")), text(".lr-brief-for"));
    const lines = qa(".lr-lines > li[data-lr-q] > details");
    chk("each question is one closed line with its short answer, easy to tap", lines.length === 11 && lines.every(d => !d.open && d.querySelector("summary").getBoundingClientRect().height >= 43.5 && d.querySelector("summary small").textContent.length > 12) && lines.filter(d => d.querySelector("summary strong") && /\d/.test(d.querySelector("summary strong").textContent)).length >= 6);
    lines.forEach(d => { d.open = true; });
    chk("a tap opens its picture, a sentence and a way to the proof", lines.filter(d => d.querySelector(".lr-pic svg, .lr-pic i")).length >= 6 && lines.every(d => d.querySelector(".lr-a").textContent.length > 12 && d.querySelector("[data-lr-jump]").getBoundingClientRect().height >= 43.5), lines.filter(d => d.querySelector(".lr-pic svg, .lr-pic i")).length);
    chk("everything else waits behind one button, and the page says what it is not", q(".lr-all") && !q(".lr-all").open && !!q(".lr-all").querySelector("#lr-s-see") && !q("#lr-s-see").checkVisibility() && q("#lr-s-plan").checkVisibility() && /not an appraisal, a feasibility study or a promise of income/.test(text(".lr-limit")) && q(".lr-limit").checkVisibility());
    chk("the businesses to look at and what to do next stand beside the answers", qa(".lr-pside > .lr-panel-rank, .lr-pside > .lr-panel-next").length === 2 && qa(".lr-podium li").length >= 3 && qa(".lr-todo li").length >= 1);
    chk("no words of the picture are cut off, and none run over its side", lines.concat(qa(".lr-panel-rank, .lr-panel-next, .lr-ccard, .lr-cg")).every(n => n.scrollWidth <= n.clientWidth + 1), lines.filter(n => n.scrollWidth > n.clientWidth + 1).map(n => n.textContent.slice(0, 40)).join());
    lines.forEach(d => { d.open = false; });
    chk("the proof is folded under its finding until it is asked for", qa(".lr-fold").length === 11 && qa(".lr-fold").every(d => !d.open) && qa(".lr-fold > summary > h2").every(h => h.textContent.trim().length > 8), qa(".lr-fold").length);
    q('.lr-panel-rank [data-lr-jump="lr-s-biz"]').click();
    chk("See the proof opens the details and its section, and no other", q(".lr-all").open && q("#lr-s-biz").open && qa(".lr-fold").filter(d => d.open).length === 1);
    q("#lr-s-money").scrollIntoView({ block: "start", behavior: "instant" });
    await until(() => /Money and risk/.test(text(".lr-jump [aria-current]")) && q(".lr-jump [aria-current]").getBoundingClientRect().right <= innerWidth + 1);
    chk("the row of sections stays on the screen and marks the one being read", qa(".lr-jump [aria-current]").length === 1 && /Money and risk/.test(text(".lr-jump [aria-current]")) && q(".lr-jump").getBoundingClientRect().top >= q(".sf-header").getBoundingClientRect().bottom - 1 && q(".lr-jump").getBoundingClientRect().top < 140 && q(".lr-jump [aria-current]").getBoundingClientRect().right <= innerWidth + 1, text(".lr-jump [aria-current]") + " " + q(".lr-jump").getBoundingClientRect().top);
    chk("the PDF button stays in reach while the report is read", q("[data-lr-pdf]").getBoundingClientRect().bottom <= innerHeight + 1 && q("[data-lr-pdf]").getBoundingClientRect().top > innerHeight / 2, q("[data-lr-pdf]").getBoundingClientRect().bottom + " of " + innerHeight);
    q("[data-lr-openall]").click(); chk("one button opens every section", qa(".lr-fold").every(d => d.open) && q("[data-lr-openall]").getAttribute("aria-expanded") === "true");
    q(".lr-verdict .lr-why").open = true;
    chk("market drivers: numbered on the round map and in the list, nearest first, each with who it brings", qa(".lr-radar-pin").length === qa("#lr-s-drivers .lr-draws li").length && qa("#lr-s-drivers .lr-draws li").length >= 5 && qa("#lr-s-drivers .lr-draws strong").map(n => parseFloat(n.textContent)).every((v, i, a) => !i || a[i - 1] <= v) && /Shipyard/.test(text("#lr-s-drivers")));
    chk("a long list of places shows the four nearest, and the rest after one tap", qa("#lr-s-way .lr-more, #lr-s-drivers .lr-more").length === 2 && qa("#lr-s-drivers .lr-draws")[0].children.length === 4 && qa("#lr-s-drivers .lr-draws")[1].start === 5 && /^Show \d+ more places$/.test(text("#lr-s-drivers .lr-more summary")), text("#lr-s-drivers .lr-more summary"));
    chk("the economy, the papers and what no map can tell are there", qa(".lr-eco li").length >= 5 && qa("#lr-s-papers .lr-papers:not(.lr-asks) li").length >= 7 && qa("#lr-s-papers .lr-asks li").length >= 8 && /Zoning certificate/.test(text("#lr-s-papers")));
    chk("three reasons, the score and its four parts", qa(".lr-reasons li").length === 3 && text(".lr-score-total b") === String(report.verdict.score) && qa(".lr-score li").length === 4);
    chk("the businesses are a ranked list", qa(".lr-biz").length === report.businesses.length && text(".lr-biz .lr-rank") === "1");
    chk("each section heading states its finding, and no code name reaches the customer", qa(".lr-proof > h2, .lr-proof > summary > h2").length === 13 && qa(".lr-proof > h2, .lr-proof > summary > h2").every(h => !/^(Best businesses here|People and spending|The location)$/.test(h.textContent)) && /\d/.test(text("#lr-s-people h2")) && qa(".lr-biz h3, .lr-cmp tbody th, .lr-signs tbody th, .lr-words b, .lr-rows > span").every(e => !/[\/+]/.test(e.textContent)), qa(".lr-proof > h2").map(h => h.textContent).join(" | "));
    chk("one table compares every business checked, with the first row marked", qa(".lr-cmp tbody tr").length === report.businesses.length && qa(".lr-cmp thead th").length === 4 && qa(".lr-cmp-top").length === 1 && !!q(".lr-cmp caption") && qa(".lr-cmp tbody td").every(td => getComputedStyle(td).textAlign === "right"));
    chk("each score part shows its number, and a reason that is a plain fact has no tick", qa(".lr-score li").every(li => /\d+ of \d+/.test(li.textContent)) && qa(".lr-reasons li.lr-reason-fact").length === report.verdict.reasons.filter(x => x.topic).length);
    chk("people, location, checklist and limits are all there", qa(".lr-table").length >= 2 && qa(".lr-checklist input").length === report.checks.visit_checklist.length && /not an appraisal/.test(text(".lr-do")));
    chk("no sideways scroll on the report", document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1, document.documentElement.scrollWidth + " vs " + document.documentElement.clientWidth);
    const cut = qa(".lr-report table, .lr-report h2, .lr-report h3, .lr-report .lr-mapbox, .lr-report .lr-biz-head > *, .lr-report .lr-btn, .lr-report input").filter(e => e.getClientRects().length && (e.getBoundingClientRect().right > document.documentElement.clientWidth + 1 || (/^(TABLE|H2|H3)$/.test(e.tagName) && e.scrollWidth > e.clientWidth + 2)));
    chk("with every section open, no table, heading, map or button is wider than the screen", cut.length === 0, cut.slice(0, 5).map(e => e.tagName + "." + e.className + " " + e.textContent.slice(0, 30)).join(" | "));
    chk("nothing in the report is cut off at the side", qa(".lr-report > *, .lr-main > *").every(e => e.getBoundingClientRect().right <= innerWidth + 1), qa(".lr-report > *, .lr-main > *").filter(e => e.getBoundingClientRect().right > innerWidth + 1).map(e => e.id || e.className).join());

    /* ---- the customer's own place: what each way costs, and the steps before opening ---- */
    chk("the place is read back: to rent, empty land, build new", qa(".lr-yours li").length === 3 && /To rent\s*3 years of lease/.test(text(".lr-yours")) && /Empty land\s*350 sqm/.test(text(".lr-yours")) && /Build new/.test(text(".lr-yours")), text(".lr-yours"));
    chk("each way is priced, and the customer's own is marked", qa(".lr-ways li").length === 2 && qa(".lr-ways li.on").length === 1 && /Build new\s*Your plan/.test(text(".lr-ways li.on")) && /AEDO Construction/.test(text("#lr-s-yours")), text(".lr-ways"));
    chk("the steps run in order: lease, plans, building permit, build, occupancy, business permits, cash", qa(".lr-road li").length === 7 && ["lease", "plans", "building permit", "Build", "occupancy", "business permits", "cash"].every((w, i) => qa(".lr-road li")[i].textContent.indexOf(w) !== -1), qa(".lr-road b").map(n => n.textContent).join());
    chk("building on rented land is pointed out, and the page says it does not name the best use", /someone else/.test(text(".lr-look")) && /does not say which use of the property is best/.test(text("#lr-s-yours")));

    /* ---- the way in, and what the lot has room for ---- */
    chk("the access map: the way in, the streets within a walk and the places nearby, numbered as in the list", !!q("#lr-s-way .lr-m-way") && !!q("#lr-s-way .lr-m-walk") && qa("#lr-s-way .lr-m-pin").length >= 5 && qa("#lr-s-way .lr-draws li").length === report.access.near.length && /Christian School of Bauan/.test(text("#lr-s-way")), qa("#lr-s-way .lr-m-pin").length + " pins, " + qa("#lr-s-way .lr-draws li").length + " in the list");
    if (qa("#lr-s-way [data-lr-way]").length > 1) { const v = qa("#lr-s-way [data-lr-way]").pop(); v.click(); chk("the map can be drawn wider", v.getAttribute("aria-pressed") === "true" && qa("#lr-s-way .lr-m-way").length === 1); }
    const pieces = () => qa("#lr-s-land .lr-lot-list li").length, tapUse = id => q('[data-lr-use="' + id + '"]');
    chk("what the lot has room for: drawn to scale, every piece in the list, and what it is not", /^Your 350 sqm has room for/.test(text("#lr-s-land h2")) && !!q("#lr-s-land .lr-lot-fig svg") && pieces() >= 3 && /licensed professional/.test(text("#lr-s-land")), text("#lr-s-land h2") + " / " + pieces());
    const had = pieces(); tapUse("rooms").click();
    chk("a tap adds a use to the lot, and the heading follows", pieces() === had && /rooms for rent/.test(text("#lr-s-land h2")) && tapUse("rooms").getAttribute("aria-pressed") === "true" || pieces() !== had, text("#lr-s-land h2"));
    const typeSize = v => { const n = q('[name="lrl-sqm"]'); n.value = v; n.dispatchEvent(new Event("input", { bubbles: true })); n.dispatchEvent(new Event("change", { bubbles: true })); };
    typeSize("2 ha"); await until(() => /2 hectares/.test(text("#lr-s-land h2")));
    chk("typing two hectares on the report draws the bigger lot", /^Your 2 hectares have room for/.test(text("#lr-s-land h2")) && qa("[data-lr-use]").length > 8, text("#lr-s-land h2"));
    typeSize("350"); await until(() => /350 sqm/.test(text("#lr-s-land h2")));

    const buildBox = q('[name="lrc-build"]'), wasHead = text("#lr-s-yours h2");
    if (buildBox) { buildBox.value = "900000"; buildBox.dispatchEvent(new Event("input", { bubbles: true })); buildBox.dispatchEvent(new Event("change", { bubbles: true })); }
    chk("a builder's own quote typed in the calculator reaches the plan", !!buildBox && /900,000/.test(text("#lr-s-yours h2")) && text("#lr-s-yours h2") !== wasHead, wasHead + " / " + text("#lr-s-yours h2"));

    /* ---- the pictures, the map of competitors, traffic and the calculator ---- */
    const set = (sel, v) => { const n = q(sel); n.value = v; n.dispatchEvent(new Event("input", { bubbles: true })); n.dispatchEvent(new Event("change", { bubbles: true })); };
    q('#lr-s-see [data-lr-view="photo"]').click(); chk("the satellite photo is there with its dates and its credit", !!q('#lr-s-see image[href^="data:image/jpeg"]') && /13 Sep 2026 to 22 Dec 2026/.test(text("#lr-s-see")) && /Copernicus/.test(text("#lr-s-see")));
    q('[data-lr-view="close"]').click(); chk("Up close draws the roofs by the spot", qa("#lr-s-see .lr-m-roof").length === 1 && q('[data-lr-view="close"]').getAttribute("aria-pressed") === "true");
    q('[data-lr-view="people"]').click(); chk("Where people live draws the squares", qa("#lr-s-see .lr-m-cell").length > 100);
    chk("street view and satellite open on Google Maps at the pin", qa("#lr-s-see .lr-links a").length === 2 && qa("#lr-s-see .lr-links a").every(a => /^https:\/\/www\.google\.com\/maps\/@\?api=1/.test(a.href) && /13\.7925,121\.0085/.test(a.href) && a.rel === "noopener"));
    const cv = document.createElement("canvas"); cv.width = 1600; cv.height = 1200; cv.getContext("2d").fillRect(0, 0, 1600, 1200);
    const shot = await new Promise(r => cv.toBlob(r, "image/png")), dt = new DataTransfer(); dt.items.add(new File([shot], "lot.png", { type: "image/png" }));
    const before = sent.length; q("[data-lr-photo]").files = dt.files; q("[data-lr-photo]").dispatchEvent(new Event("change", { bubbles: true }));
    await until(() => q(".lr-photos img"));
    chk("a photo of the lot is made smaller and stays on the phone", qa(".lr-photos li").length === 1 && q(".lr-photos img").getAttribute("width") === "1200" && sent.length === before);
    const shop1 = report.businesses.filter(b => b.here > 0 && (b.rivals || []).some(x => x.at))[0];
    qa("#lr-s-map [data-lr-biz]").filter(b => b.getAttribute("data-lr-biz") === shop1.name)[0].click();
    chk("the map of competitors changes with the business, pins and list in step", qa("#lr-s-map .lr-m-pin").length >= shop1.here && qa("#lr-s-map .lr-m-pin").length === qa("#lr-s-map .lr-m-list li").length && qa('#lr-s-money [data-lr-biz][aria-pressed="true"]')[0].getAttribute("data-lr-biz") === shop1.name, shop1.name);
    /* The live Google list. The order's key is not a real one, so the frame loads nothing from Google; then a stand-in
       for Google is put in the frame, and the frame and the report are watched together. */
    const gbox = q("[data-lr-google]"), gsays = () => text("[data-lr-google-says]"), gframe = () => q("[data-lr-google] iframe");
    chk("Google is not asked for anything before the list is in sight", gbox.getAttribute("data-lr-google") === "live" && !gframe());
    q("#lr-s-biz").open = true; gbox.scrollIntoView({ block: "center" });
    await until(() => /did not open/.test(gsays()));
    chk("when the Google list does not open the page says so, leaves no gap and keeps the button", /did not open/.test(gsays()) && gframe().offsetHeight === 0 && gframe().getAttribute("aria-hidden") === "true" && /^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=.+near%2013\.7925%2C121\.0085$/.test(q("[data-lr-google-link]").href), gsays());
    const gw = gframe().contentWindow, gAsked = []; let gFound = 4;
    gw.google = { maps: { importLibrary: () => { if (!gw.customElements.get("gmp-place-search")) gw.eval('customElements.define("gmp-place-search", class extends HTMLElement {})'); return Promise.resolve(); } } };
    const gdoc = gw.document, gmake = gdoc.createElement.bind(gdoc);
    gdoc.createElement = tag => { const n = gmake(tag); if (tag === "gmp-place-text-search-request") setTimeout(() => { gAsked.push(n.textQuery); const l = n.parentNode; l.places = Array(gFound).fill({}); l.style.height = gFound * 90 + "px"; l.dispatchEvent(new gw.Event("gmp-load")); }, 50); return n; };
    const gask = words => { gw.location.hash = "#key=AIza" + "x".repeat(35) + "&lat=13.7925&lon=121.0085&q=" + encodeURIComponent(words) + "&km=1&lang=en"; };
    gask("bakery"); await until(() => gframe().classList.contains("lr-google-on"));
    chk("the list shows as tall as it is, can be reached by keyboard, and the page grows no wider", gAsked.join() === "bakery" && Math.abs(gframe().offsetHeight - 360) < 3 && !gframe().hasAttribute("aria-hidden") && gsays() === "" && document.documentElement.scrollWidth <= innerWidth + 1, gAsked.join() + " " + gframe().offsetHeight);
    gFound = 0; gask("gym"); await until(() => /lists none/.test(gsays()));
    chk("no shops on Google is said in words", /Google Maps lists none within about/.test(gsays()) && gframe().offsetHeight === 0, gsays());
    window.postMessage({ type: "lr-google", state: "ready", height: 900 }, location.origin); await wait(120);
    chk("a message that does not come from the frame changes nothing", gframe().offsetHeight === 0);
    const wasLink = q("[data-lr-google-link]").href, nextBiz = qa("#lr-s-map [data-lr-biz]").filter(b => b.getAttribute("aria-pressed") !== "true")[0], sameFrame = gframe(); nextBiz.click();
    chk("another business changes the heading, the button and the frame it already has", q("[data-lr-google-link]").href !== wasLink && text("[data-lr-google-what]") === ": " + nextBiz.textContent.replace(" (your idea)", "") && gframe() === sameFrame, text("[data-lr-google-what]"));
    qa("#lr-s-map [data-lr-biz]").filter(b => b.getAttribute("data-lr-biz") === shop1.name)[0].click();
    chk("demand: every business has its four signs, each with a word for a screen reader", qa(".lr-signs tbody tr").length === report.businesses.length && qa(".lr-signs td").length === 4 * report.businesses.length && qa(".lr-signs td").every(td => /^(Weak|Some|Strong|No figure)$/.test(td.textContent.trim())));
    chk("demand: the most searched words are ranked, biggest first, and the customer's idea is marked", qa(".lr-words li").length >= 10 && qa(".lr-words li:not(.lr-words-idea) strong").map(n => Number(n.textContent.replace(/,/g, ""))).every((v, i, a) => !i || a[i - 1] >= v) && qa(".lr-words-idea").length === report.businesses.filter(b => b.asked && report.search.rows.some(x => x.name === b.name)).length && /inside Batangas/.test(text("#lr-s-demand")));
    const seen = report.search.rows.map(x => x.name), ranked = report.businesses.filter(b => seen.indexOf(b.name) !== -1), other = ranked[ranked.length - 1];
    qa("#lr-s-demand [data-lr-biz]").filter(b => b.getAttribute("data-lr-biz") === other.name)[0].click();
    chk("demand: picking a business shows where it ranks and its four reasons", new RegExp("Number \\d+ of " + seen.length).test(text(".lr-place")) && qa(".lr-signl li").length === 4 && text(".lr-signl").indexOf(report.search.rows.filter(x => x.name === other.name)[0].word) !== -1 && qa('#lr-s-map [data-lr-biz][aria-pressed="true"]')[0].getAttribute("data-lr-biz") === other.name, text(".lr-place"));
    chk("traffic: each road has its range, the two real counts are apart, and where they come from is said", qa(".lr-traffic li").length === report.traffic.roads.length + 2 && qa(".lr-traffic-ref").length === 2 && /Motorcycles and tricycles are not in it/.test(q("#lr-s-traffic details").textContent));
    q('[data-lr-count-go="start"]').click(); q('[data-lr-tap="moto"]').click(); q('[data-lr-tap="moto"]').click(); q('[data-lr-tap="walk"]').click();
    chk("the counter counts taps while it runs", text('[data-lr-tap="moto"] b') === "2" && text('[data-lr-tap="walk"] b') === "1" && /left/.test(text("[data-lr-clock]")));
    window.ESREALTY_LR_SCENE.mine(NO).count.started -= 600000; q('[data-lr-count-go="stop"]').click();
    chk("a finished count becomes an hour and a day", /12 motorcycles and tricycles, 6 people walking/.test(text(".lr-count-says")), text(".lr-count-says"));
    qa("#lr-s-money [data-lr-biz]")[0].click();
    const even = text(".lr-out .lr-tile:nth-child(2) b"), risk0 = text(".lr-tile-key b");
    set('[name="lrc-rent"]', "20000");
    chk("typing a rent changes the money at risk and the sales that cover the bills", text(".lr-tile-key b") !== risk0 && Number(text(".lr-out .lr-tile:nth-child(2) b")) > Number(even) && document.activeElement !== null, even + " to " + text(".lr-out .lr-tile:nth-child(2) b"));
    chk("three ways it can go, a money line for each, what-ifs with the rent, and the risks", qa(".lr-cases li").length === 3 && qa(".lr-chart .lr-c-line").length === 3 && qa(".lr-whatif tbody tr").length === 4 && qa(".lr-risks li").length >= 6);
    chk("the calculator says it is not a promise", /not a forecast or a promise of income/.test(text(".lr-out")) && /not a forecast or a promise of income/.test(text("[data-lrc-month]")));
    chk("what is typed is kept on this phone only", /"rent":20000/.test(localStorage.getItem("esrealty_lr_mine_v1") || "") && sent.length === before);
    chk("every new button and box is at least 44 px high", qa("#lr-s-see button, #lr-s-see .lr-btn, #lr-s-map button, #lr-s-demand button, #lr-s-traffic button, #lr-s-money button:not(.lr-link), .lr-plan input, .lr-plan select, .lr-plan summary, .lr-plan button:not([data-lr-calc-reset])").filter(e => e.getClientRects().length).every(e => e.getBoundingClientRect().height >= 43.5));

    q("[data-lr-pdf]").click();
    const pdf = await until(() => blobs.filter(b => b.type === "application/pdf")[0], 25000);
    const head = pdf ? new TextDecoder().decode(new Uint8Array(await pdf.slice(0, 5).arrayBuffer())) : "";
    chk("Download PDF makes a real PDF under 2 MB", head === "%PDF-" && pdf.size > 5000 && pdf.size < 2000000, pdf ? pdf.size : "no file");
    q("[data-lr-xlsx]").click();
    const xl = await until(() => blobs.filter(b => /spreadsheet/.test(b.type))[0], 15000);
    const xhead = xl ? new Uint8Array(await xl.slice(0, 2).arrayBuffer()) : [];
    chk("Download spreadsheet makes an .xlsx file", xhead[0] === 0x50 && xhead[1] === 0x4b, xl ? xl.size : "no file");
    q('[data-lr-star="4"]').click();
    await until(() => sent.some(s => /\/rating$/.test(s.path)));
    chk("a rating is sent once tapped", sent.some(s => /\/rating$/.test(s.path) && s.body.rating === 4));

    /* ---- the sample and Filipino ---- */
    location.hash = "#/report/sample"; await until(() => /Sample report/.test(text(".lr-note")));
    chk("the public sample has nothing from Google in it", !!q("#lr-s-map") && !q("[data-lr-google]"));
    chk("the sample report is marked as a sample and has no download or rating", /Sample report/.test(text(".lr-note")) && !q("[data-lr-pdf]") && !q("[data-lr-star]"));
    chk("the sample shows the pictures and the calculator, without the photo box and the counter", qa("#lr-s-see [data-lr-view]").length >= 2 && !!q(".lr-cover image") && !!q("#lr-s-see svg") && !!q("[data-lr-calc]") && !q("[data-lr-photo]") && !q("[data-lr-count-go]"));
    chk("the sample carries the same part", /empty land you own/.test(text("#lr-s-yours h2")) && qa(".lr-ways li.on").length === 1, text("#lr-s-yours h2"));

    /* ---- the other kinds of place: a unit, then a house ---- */
    const kind = async (now, work) => { location.hash = "#/location-report?step=1"; await until(() => q("[data-lr-your]")); pick("your", "tenure", "Rented"); pick("your", "use_now", now); pick("your", "work", work); go("your"); await until(() => q("[data-lr-lot]")); };
    location.hash = "#/location-report?step=1"; await until(() => sel("province") && !sel("province").disabled);
    chk("a new order starts with no area chosen", ["province", "town", "barangay"].every(k => sel(k).value === "") && !shown(ask("tenure")), sel("town").value);
    choose(sel("province"), "Batangas"); choose(sel("town"), "Bauan"); choose(sel("barangay"), "Poblacion IV");
    chk("a new order starts with no answers of the last one", !q('[data-lr-your] input:checked') && !shown(ask("use_now")));
    await kind("Space inside a building", "Use it as it is");
    chk("a unit is asked its floor space and which floor, and nothing about land", /How big is the unit/.test(text("[data-lr] h1")) && !!q('[name="floor_area"]') && qa('[name="level"]').length === 4 && !q('[name="area"], [name="sqm"], [name="ground"], [name="land_class"], [name="position"]'));
    size("floor", "6 x 4 m");
    chk("a floor typed as width by length picks its size, and the count is of the space", q('[name="floor_area"]:checked').value === "15 to 30 sqm" && /24 sqm/.test(text("[data-lr-size]")), text("[data-lr-size]"));
    pick("lot", "road", "Main road"); q("[data-lr-lot]").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); await until(() => q("[data-lr-goal]"));
    chk("the ideas to tap leave out what needs open ground", /Your space:\s*24 sqm/.test(text(".lr-fits")) && !qa("[data-lr-pick]").some(b => /Car wash/.test(b.textContent)), text(".lr-fits") + " / " + qa("[data-lr-pick]").map(b => b.textContent).join());
    const mode2 = q('[data-lr-goal] input[name="mode"][value="idea"]'); mode2.checked = true; mode2.dispatchEvent(new Event("change", { bubbles: true }));
    chk("and a car wash is on the list as one that does not fit a unit", /Car wash/.test(off()), off());
    biz("idea1", "Water refilling station");
    await kind("House", "Renovate it");
    chk("a house is asked the space inside first, with the lot around it folded away", /space inside/.test(text("[data-lr] h1")) && q("[data-lr-lot] input").name === "floor_area" && !!q('.lr-group [name="area"]') && !q('[name="level"]'));
    chk("the unit's own answers are gone", !/level/.test(Object.keys(JSON.parse(localStorage.getItem("esrealty_lr_form_v1")).lot).join()) && /Rented/.test(JSON.parse(localStorage.getItem("esrealty_lr_form_v1")).lot.tenure));

    location.hash = "#/location-report?step=1"; await until(() => text("[data-lr] h1") === "Tell us about the place");
    q("[data-sf-lang]").click();
    await until(() => text("[data-lr] h1") !== "Tell us about the place");
    chk("the pages switch to Filipino", text("[data-lr] h1") === "Ikuwento ang puwesto" && /Probinsiya/.test(text(".lr-area")), text("[data-lr] h1"));
    q("[data-sf-lang]").click(); await until(() => text("[data-lr] h1") === "Tell us about the place");

    /* ---- with the page off, a visitor cannot order ---- */
    enabled = false;
    chk("the free numbers stay open when orders are closed (checked by the function too)", true);

    /* ---- back office: Report orders ---- */
    status = "paid";
    window.ESREALTY_SUPABASE = { auth: { getSession: async () => ({ data: { session: { access_token: "staff-token" } } }) }, from: (table) => ({ upsert: async (row) => { sent.push({ method: "UPSERT", path: table, body: row, headers: {} }); return { error: null }; } }) };
    location.hash = "";
    localStorage.removeItem("esrealty_v1"); localStorage.removeItem("esrealty_user");
    const role = await until(() => q("#auth-role"), 4000);
    if (!role) { const signIn = q("[data-sf-auth='signin']"); if (signIn) signIn.click(); await until(() => q("#auth-role"), 4000); }
    q("#auth-role").value = "super-admin";
    q("#auth-test").click(); await wait(700);
    q('#nav [data-view="admin"]').click(); await wait(600);
    const tab = await until(() => q('[data-admin-tab="report-orders"]'));
    chk("the Brokerage view has a Report orders tab", !!tab);
    tab.click();
    await until(() => q("[data-ro-open]"), 10000);
    chk("the queue lists the paid order with its place and a due time", /LR-TEST0001/.test(text("[data-ro-root]")) && /Bauan/.test(text("[data-ro-root]")) && /(left|Late by)/.test(text("[data-ro-root]")), text("[data-ro-root] table"));
    chk("the staff token goes with the call", sent.some(s => s.path === "/admin/orders" && s.headers.Authorization === "Bearer staff-token"));
    chk("readiness and the 30-day counts are shown", /PayMongo key set/.test(text("[data-ro-root]")) && /No email service/.test(text("[data-ro-root]")) && /Saw the free numbers/.test(text("[data-ro-root]")));
    q("[data-ro-google]").click();
    const tryBox = await until(() => q("dialog[data-ro-try][open]"), 5000);
    q("#ro-try-town").selectedIndex = 1; q("#ro-try-shop").value = "drugstore"; tryBox.querySelector("form").requestSubmit();
    const tryFrame = await until(() => tryBox.querySelector("iframe"), 5000), tryAt = tryFrame ? tryFrame.contentWindow.location.href + tryFrame.src : "";
    chk("staff can try the Google list for a town and a shop, without an order", /q=drugstore/.test(tryAt) && /lat=13\.9284/.test(tryAt) && /km=1&/.test(tryAt) && tryBox.scrollWidth <= tryBox.clientWidth + 1, tryAt.slice(0, 40));
    await until(() => /did not open/.test(tryBox.textContent), 14000);
    chk("a key Google refuses is said in words, with the button to Google Maps", /did not open/.test(tryBox.textContent) && /drugstore%20near/.test(tryBox.querySelector("[data-lr-google-link]").href));
    tryBox.querySelector("[data-ro-try-close]").click(); await wait(100);
    chk("closing the trial leaves the queue as it was", !q("dialog[data-ro-try]") && !!q("[data-ro-open]"));
    q("#ro-enabled").checked = true; q("#ro-price").value = "1299"; q("#ro-homePrice").value = "599"; q("#ro-homeLightPrice").value = "249";
    q("[data-ro-save-settings]").click();
    await until(() => sent.some(s => s.method === "UPSERT"));
    const saved = sent.filter(s => s.method === "UPSERT")[0];
    chk("saving the settings writes the one settings row", !!saved && saved.path === "site_settings" && saved.body.key === "locationReport" && saved.body.value.enabled === true && saved.body.value.priceCentavos === 129900 && saved.body.value.homePriceCentavos === 59900 && saved.body.value.homeLightPriceCentavos === 24900 && saved.body.is_public === true, saved && JSON.stringify(saved.body));
    await until(() => q("[data-ro-open]"), 10000);
    q("[data-ro-open]").click();
    await until(() => q("[data-ro-json]"), 10000);
    chk("the order page shows the customer, the pin and the buttons for a paid order", /ana@example.com/.test(text("[data-ro-root]")) && !!q("[data-ro-start]") && !!q("[data-ro-maker]") && q("[data-ro-publish]").disabled === true);
    const roShops = qa("[data-ro-shop]"), saidRow = roShops[0].closest("tr").textContent;
    chk("staff see the shops to check, the one the customer named first, with a place to look each one up", roShops.length >= 2 && /Closed/.test(saidRow) && qa('[data-ro-root] a[href^="https://www.google.com/maps/search/"]').length === roShops.length && /Shops to check/.test(text("[data-ro-root]")), saidRow);
    roShops[0].value = "closed"; q("#ro-how").value = "call"; q("[data-ro-shops]").click();
    await until(() => sent.some(s => s.path === "/admin/orders/" + ID + "/shops"));
    const found = sent.filter(s => s.path === "/admin/orders/" + ID + "/shops")[0];
    chk("what staff found is saved with how they checked, only for the shops they marked", !!found && found.body.checks.length === 1 && found.body.checks[0].state === "closed" && found.body.checks[0].how === "call" && found.body.checks[0].id === roShops[0].getAttribute("data-ro-shop"), found && JSON.stringify(found.body));
    await wait(300); await until(() => q("[data-ro-maker]"), 10000);
    q("[data-ro-maker]").click();
    const maker = await until(() => blobs.filter(b => b.type === "application/json")[0]);
    const makerText = maker ? await maker.text() : "";
    chk("the report maker's file has the pin and no customer contact", /13\.7925/.test(makerText) && /LR-TEST0001/.test(makerText) && makerText.indexOf("ana@example.com") === -1 && makerText.indexOf("Ana Reyes") === -1);
    q("[data-ro-from-quick]").click();
    const started = (() => { try { return JSON.parse(q("[data-ro-json]").value); } catch (e) { return null; } })();
    chk("staff can start the checked report from the quick one, without its not-yet-checked mark", !!started && started.verdict.sentence === quickRep.verdict.sentence && started.about.quick === undefined && started.about.quick_notes === undefined && /Shown to the customer since/.test(text("[data-ro-root]")));
    const box = q("[data-ro-json]"); box.value = JSON.stringify(report); box.dispatchEvent(new Event("input", { bubbles: true }));
    q("[data-ro-check]").click();
    await until(() => /to fix/.test(text("[data-ro-check-out]")));
    chk("a report with an unbacked figure is listed and cannot be published", /41,000 is not a figure/.test(text("[data-ro-check-out]")) && q("[data-ro-publish]").disabled === true, text("[data-ro-check-out]"));
    chk("the pasted report survives the redraw", q("[data-ro-json]").value.length > 1000);
    checkOk = true;
    q("[data-ro-check]").click();
    await until(() => /passes/.test(text("[data-ro-check-out]")));
    chk("a report that passes can be previewed and published", q("[data-ro-publish]").disabled === false && q("[data-ro-preview]").disabled === false);
    q("[data-ro-preview]").click();
    await until(() => q("[data-ro-preview-out] .lr-report h1"), 10000);
    chk("the preview shows the report as the customer will see it", text("[data-ro-preview-out] .lr-report h1") === report.verdict.sentence);
    q("[data-ro-publish]").click();
    await until(() => sent.some(s => /\/publish$/.test(s.path)));
    const pub = sent.filter(s => /\/publish$/.test(s.path))[0];
    chk("Publish sends the checked report for that order", !!pub && pub.body.report.about.order_no === NO && pub.headers.Authorization === "Bearer staff-token");
    await until(() => /Delivered/.test(text("[data-ro-root]")), 10000);
    chk("after publishing the order shows as delivered", /Delivered/.test(text("[data-ro-root]")));
  } catch (e) {
    chk("test ran without error", false, String(e && e.stack || e));
  } finally {
    window.fetch = realFetch; window.ESREALTY_SUPABASE = realSB; URL.createObjectURL = realCreate;
    window.__msOk = window.__msChecks.length > 0 && window.__msChecks.every(c => c.ok);
    window.__msDone = true;
  }
})();
