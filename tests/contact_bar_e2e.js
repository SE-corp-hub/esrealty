"use strict";
/* Asking about a property on a phone: the bar, the panels, the short form, a sold property, homes kept on the phone, and
   the pages with an address of their own. The listing API is stubbed. Run at a phone size (430 wide) and a computer size. */
window.__msChecks = []; window.__msDone = false;
function chk(n, ok, d) { window.__msChecks.push({ name: n, ok: !!ok, detail: d || "" }); }
(async () => {
  const realFetch = window.fetch;
  try {
    const wait = ms => new Promise(r => setTimeout(r, ms)), q = s => document.querySelector(s), phone = innerWidth < 900;
    const till = async (f, ms) => { for (let t = 0; t < (ms || 5000); t += 80) { const v = f(); if (v) return v; await wait(80); } return f(); };
    const seen = el => !!el && el.getClientRects().length > 0;
    const base = { offer_type: "sale", property_type: "house-and-lot", status: "available", city: "Lipa City", barangay: "Sabang", province: "Batangas", bedrooms: 3, images: [], description: "Corner lot.", details: {} };
    const A = { ...base, id: "ask-1", code: "SE-501", title: "House in Sabang", price: 4500000, display_price: 4500000, details: { contact: { name: "Broker Alpha", role: "broker", call: "0917 555 0001" } } };
    const B = { ...base, id: "ask-2", code: "SE-502", title: "Lot without a price", price: 0, display_price: 0 };
    const sent = []; let failNext = false;
    const answer = (x, s) => Promise.resolve(new Response(JSON.stringify(x), { status: s || 200, headers: { "Content-Type": "application/json" } }));
    window.fetch = function (url, o) {
      const u = String(url), at = u.split("/listing-api/api")[1];
      if (at === undefined) return realFetch.apply(this, arguments);
      const path = at.split("?")[0];
      if (o && o.method === "POST") {
        const body = JSON.parse(o.body); sent.push([path, body]);
        if (/inquiries$/.test(path) && failNext) { failNext = false; return answer({ error: "Too many inquiries." }, 429); }
        return answer(/inquiries$/.test(path) ? { id: "x", handled_by: "Broker Alpha" } : { ok: true }, 201);
      }
      if (path === "/site-settings") return answer({ data: { phone: "0905 307 9119", viber: "0905 307 9119", messenger: "seaestates.ph", hours: "Monday to Saturday, 9 AM to 6 PM" } });
      if (path === "/listings/ask-1" || path === "/listings/SE-501") return answer({ data: A });
      if (path === "/listings/ask-2") return answer({ data: B });
      if (path === "/listings/ask-old/similar") return answer({ data: { id: "ask-old", code: "SE-499", state: "sold", title: "Sold house", city: "Lipa City", offer_type: "sale", similar: [A, B] } });
      if (/^\/listings\/[^/]+(\/similar)?$/.test(path)) return answer({ error: "Listing not found" }, 404);
      if (path === "/listings") return answer({ data: [A, B], total: 2, page: 1, total_pages: 1 });
      return answer({ data: [], total: 0 });
    };
    localStorage.removeItem("esrealty_sf_saved"); window.ESREALTY_SF_EXTRAS.setLang("en");
    window.ESREALTY_STOREFRONT.mount({ host: q(".sf-site") ? q(".sf-site").parentElement : document.body });
    location.hash = "#/listing/ask-1";
    const where = phone ? ".cb" : ".cb-ways";
    await till(() => seen(q(where + " [data-cb=call]")) && /555 0001/.test(q(where + " [data-cb=call]").getAttribute("aria-label")));
    const bar = q(where), kinds = [...bar.querySelectorAll("[data-cb]")].map(b => b.dataset.cb);
    chk("message, call, see it and more are in reach", kinds.join() === "messenger,call,viewing,more" && seen(bar), kinds.join());
    chk("each is big enough to tap", [...bar.querySelectorAll("[data-cb]")].every(b => b.getBoundingClientRect().height >= 44));
    if (phone) chk("the bar stands at the bottom without scrolling", Math.abs(bar.getBoundingClientRect().bottom - innerHeight) < 2, bar.getBoundingClientRect().bottom + " of " + innerHeight);
    const orange = [...document.querySelectorAll(".sf-detail button, .sf-detail a, .cb a, .cb button")].filter(b => seen(b) && getComputedStyle(b).backgroundColor === "rgb(180, 82, 31)");
    chk("only one orange button at a time", orange.length === 1, orange.map(b => b.className + " " + b.textContent).join(" | "));
    chk("call goes to the broker who handles it", q(where + " [data-cb=call]").getAttribute("href") === "tel:+639175550001", q(where + " [data-cb=call]").href);
    const chat = new URL(q(where + " [data-cb=messenger]").href);
    chk("the chat names the property, its code and its link", chat.host === "m.me" && /SE-501, House in Sabang/.test(chat.searchParams.get("text")) && /\/listing\/ask-1/.test(chat.searchParams.get("text")) && /^SE-501/.test(chat.searchParams.get("ref")), chat.href);
    chk("the code is on the page", /SE-501/.test((q(".cb-code") || {}).textContent || ""));
    chk("opening the page was counted once", sent.filter(x => x[0] === "/taps" && x[1].place === "listing:ask-1" && x[1].kind === "open").length === 1);

    q(where + " [data-cb=more]").focus(); q(where + " [data-cb=more]").click(); await wait(250);
    chk("more ways: Viber, a call back, the code, send it on", !!q(".ssh[open]") && ["viber", "ask", "code", "share"].every(k => q('.ssh [data-cb="' + k + '"]')), q(".ssh") ? q(".ssh").textContent : "none");
    chk("no WhatsApp when the office has set none", !q(".ssh [data-cb=whatsapp]"));
    q(".ssh [data-ssh-close]").click(); await wait(80);
    chk("closing gives the focus back", !q(".ssh") && document.activeElement === q(where + " [data-cb=more]"));

    q(where + " [data-cb=viewing]").click(); await wait(250);
    const f = q(".cb-form");
    chk("see it: a day, an hour, a name and a mobile number", !!f && f.querySelectorAll("[name=day]").length === 8 && f.phone.getAttribute("inputmode") === "tel" && !f.querySelector("[name=email]"));
    chk("the words are readable", f && [...f.querySelectorAll("label:not(.cb-day), .cb-day span, legend")].every(x => parseFloat(getComputedStyle(x).fontSize) >= 15), f && [...f.querySelectorAll("label:not(.cb-day)")].map(x => getComputedStyle(x).fontSize).join());
    f.querySelector("[type=submit]").click(); await wait(60);
    chk("an empty form says what is missing and sends nothing", f.querySelectorAll(".sf-field-err").length === 3 && !sent.some(x => /inquiries/.test(x[0])));
    f.full_name.value = "Ana Cruz"; f.phone.value = "0917 111 2222"; f.consent.checked = true; f.querySelectorAll("[name=day]")[2].checked = true; f.video.checked = true;
    failNext = true; f.querySelector("[type=submit]").click(); await wait(200);
    chk("when it fails the answers stay", /still here/.test(f.querySelector(".sf-form-status").textContent) && f.full_name.value === "Ana Cruz");
    f.querySelector("[type=submit]").click(); await till(() => /Thank you/.test(q(".ssh").textContent));
    const got = sent.filter(x => x[0] === "/listings/ask-1/inquiries").pop()[1];
    chk("it sends the day, the hour and the video wish", /^\d{4}-\d\d-\d\d$/.test(got.viewing.date) && got.viewing.time === "10:00" && got.viewing.video === true && got.consent === true, JSON.stringify(got));
    chk("then it says who calls and when, and offers the chat", /Broker Alpha will call you to confirm the time/.test(q(".ssh").textContent) && /Monday to Saturday/.test(q(".ssh").textContent) && !!q(".ssh [data-cb=messenger]"));
    q(".ssh [data-ssh-close]").click();

    const page = q("[data-sf-inquiry]");
    chk("the form on the page is short too", [...page.querySelectorAll("input, textarea")].map(x => x.name).join() === "full_name,phone,message,consent", [...page.querySelectorAll("input, textarea")].map(x => x.name).join());
    q("[data-sf-save]").click(); await wait(60);
    chk("a home is kept without an account", JSON.parse(localStorage.getItem("esrealty_sf_saved"))[0].id === "ask-1" && q("[data-sf-save]").getAttribute("aria-pressed") === "true" && !!q(".sf-saved-link") && location.hash === "#/listing/ask-1");
    q("[data-sf-share]").click(); await wait(200);
    const fb = q('.ssh a[href*="facebook.com/sharer"]');
    if (fb) chk("sharing sends the real address, not the home page", /u=http[^&]*%2Flisting%2Fask-1$/.test(fb.href), fb.href);
    if (window.SEA_SHEET) window.SEA_SHEET.close();

    location.hash = "#/listing/ask-2"; await till(() => /Lot without/.test((q("h1") || {}).textContent));
    chk("no price reads as a question, never as zero", /Ask for the price/.test(q(".sf-detail").textContent) && !/₱0/.test(q(".sf-detail").textContent));
    chk("without a broker's number the office is called", q(where + " [data-cb=call]").getAttribute("href") === "tel:+639053079119");

    location.hash = "#/listing/ask-old"; await till(() => q(".sf-gone"));
    chk("a sold property says so and shows homes like it", /^Sold$/.test(q(".sf-gone-state").textContent.trim()) && document.querySelectorAll(".sf-gone .sf-property-card").length === 2, (q(".sf-gone") || {}).textContent);
    chk("with the same buttons, asking for one like it", seen(q(where + " [data-cb=messenger]")) && /one like it/.test(new URL(q(where + " [data-cb=messenger]").href).searchParams.get("text")) && !q(where + " [data-cb=viewing]"));
    location.hash = "#/listing/never-was"; await till(() => q(".sf-empty"));
    chk("a wrong address is explained", /cannot find this property/i.test(q(".sf-detail").textContent) && !q(".cb"), q(".sf-detail").textContent);

    location.hash = "#/saved"; await till(() => /House in Sabang/.test((q(".sf-saved-page") || {}).textContent || ""));
    chk("the saved page lists it with today's price", /₱4,500,000/.test(q(".sf-saved-page").textContent));
    q("[data-sf-save]").click(); await wait(60);
    chk("and lets it go", !q(".sf-saved-link") && JSON.parse(localStorage.getItem("esrealty_sf_saved")).length === 0);

    history.replaceState(null, "", "/services/buy"); window.ESREALTY_STOREFRONT.refresh(); await till(() => /Find a home/.test((q("h1") || {}).textContent));
    chk("a service opens at its own address", q("select[name=message] option:checked").dataset.service === "buy" && /\/services\/buy$/.test((q("link[rel=canonical]") || {}).href || ""), (q("link[rel=canonical]") || {}).href);
    history.replaceState(null, "", "/town-prices/taal"); window.ESREALTY_STOREFRONT.refresh(); await till(() => q(".sf-prices-table"));
    chk("so does the price of one town", /Taal/.test((q(".sf-prices-table .is-on") || {}).textContent || "") || !q(".sf-prices-table [data-town=Taal]"), (q(".sf-prices-table .is-on") || {}).textContent);
    history.replaceState(null, "", "/index.html");
    window.ESREALTY_SF_EXTRAS.setLang("fil"); location.hash = "#/listing/ask-1"; await wait(100); window.ESREALTY_STOREFRONT.refresh(); await till(() => /Tumawag/.test((q(where) || {}).textContent || ""));
    chk("in Filipino the bar and the chat are Filipino", /Tumawag/.test(q(where).textContent) && /Magandang araw po/.test(new URL(q(where + " [data-cb=messenger]").href).searchParams.get("text")));
    chk("no sideways scroll", document.documentElement.scrollWidth <= innerWidth + 1, document.documentElement.scrollWidth + " > " + innerWidth);
    window.ESREALTY_SF_EXTRAS.setLang("en"); localStorage.removeItem("esrealty_came");
  } catch (e) { chk("ran to the end", false, e.stack || e.message); }
  window.fetch = realFetch;
  window.__msOk = window.__msChecks.every(c => c.ok);
  window.__msDone = true;
})();
