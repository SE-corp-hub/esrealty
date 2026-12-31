"use strict";
/* An agent's public page (#/agents/<slug>), drawn by js/agent_page.js over the land of js/agent_land.js:
   the opening, the listings, the viewing planner, both languages and the licence check.
   The listing API is stubbed, so this runs offline. Desktop and phone widths in CI. */
window.__msChecks = [];
window.__msDone = false;
function chk(n, ok, d) { window.__msChecks.push({ name: n, ok: !!ok, detail: d || "" }); }
(async () => {
  const realFetch = window.fetch;
  const sent = [];
  let answer = { id: "lead-1", message: "Sent", ref: "SEA-4F2K" };
  try {
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const until = async (f, ms) => { const end = Date.now() + (ms || 6000); while (Date.now() < end && !f()) await wait(80); };
    const q = s => document.querySelector(s);
    const qa = s => Array.from(document.querySelectorAll(s));
    const PAGE = {
      slug: "maria-santos", name: "Maria Santos Dela Cruz", role: "salesperson", role_label: "PRC-accredited real estate salesperson",
      licence: { no: "0012345", valid_until: "2027-08-31", checked_on: "2026-10-12" },
      broker: { name: "Alfredo B. Reyes", licence_no: "0004321" },
      pitch: "Lots and homes in Lipa and Malvar, with the title checked before you pay a reservation.",
      bio: "I grew up in Lipa.\n\nMost of my clients are families buying their first lot.", bio_lang: "en",
      photo: "", towns: ["lipa-city", "malvar"], needs: ["buy", "lots"], languages: ["filipino", "english"],
      contacts: { call: "+639171234567", viber: "+639171234567", whatsapp: "+639181112222", messenger: "maria.santos" },
      sections: ["listings", "about", "video"], accent: "sea", reply: "within 30 minutes", listing_count: 7,
      listings: [
        { id: "L1", title: "Corner lot in Sabang", property_type: "lot", offer_type: "sale", price: 2850000, barangay: "Sabang", city: "Lipa City", lot_size_sqm: 300, image: "" },
        { id: "L2", title: "Two-storey house", property_type: "house-and-lot", offer_type: "sale", price: 4600000, city: "Lipa City", latitude: 13.9411, longitude: 121.1631, floor_area_sqm: 120, image: "" },
        { id: "L3", title: "Furnished 2-bedroom house", property_type: "house-and-lot", offer_type: "rent", rent: 18000, city: "Lipa City", image: "" },
        { id: "L4", title: "Condominium by the station", property_type: "condominium", offer_type: "sale", status: "pre-selling", price: 3950000, city: "Lipa City", image: "" },
        { id: "L5", title: "Shop space", property_type: "commercial", offer_type: "rent", status: "rfo", rent: 45000, city: "Malvar", image: "" }
      ]
    };
    window.fetch = function (url, init) {
      const u = String(url);
      const reply = (status, body) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));
      if (/\/agents\/maria-santos$/.test(u)) return reply(200, { data: PAGE });
      if (/\/agents\/maria-santos\/taps$/.test(u)) { sent.push({ kind: "tap", body: JSON.parse(init.body) }); return reply(202, { ok: true }); }
      if (/\/agents\/maria-santos\/inquiries$/.test(u)) { sent.push({ kind: "message", body: JSON.parse(init.body), key: (init.headers || {})["Idempotency-Key"] }); return reply(201, answer); }
      if (/\/agents\/[^/]+$/.test(u)) return reply(404, { error: "Agent not found" });
      return realFetch.apply(this, arguments);
    };
    // Contact links would leave the page; keep the test here (the page's own handler still runs).
    document.addEventListener("click", e => { const a = e.target.closest && e.target.closest("a[data-ag-tap]"); if (a) e.preventDefault(); }, true);

    location.hash = "#/agents/maria-santos"; await wait(1600);
    const root = q(".ag");
    chk("the agent's page is drawn", !!root && /Maria Santos Dela Cruz/.test((q(".ag h1") || {}).textContent || ""));
    chk("the header says whose page it is, with SEA ESTATES", !!q(".ag-brand") && /Maria Santos Dela Cruz\s*with SEA ESTATES/.test(q(".ag-brand").textContent));
    chk("the role and towns are in plain words", /PRC-accredited real estate salesperson in Lipa City and Malvar, Batangas/.test((q(".ag-role") || {}).textContent || ""));
    const card = q(".ag-card");
    chk("the licence card shows the office's check and its date", !!card && /Licence checked by SEA ESTATES on 12 Oct 2026/.test(card.textContent));
    chk("and the licence number, valid-until month and supervising broker",
      !!card && /0012345/.test(card.textContent) && /Aug 2027/.test(card.textContent) && /Alfredo B\. Reyes, licence no\. 0004321/.test(card.textContent));
    chk("nothing claims to be verified yet (Phase 3)", !/verified/i.test(root ? root.textContent : ""));
    const actions = q(".ag-actions"), direct = q(".ag-direct");
    chk("the opening has one main action and the first two ways to reach the agent",
      !!actions && /Plan a viewing/.test(q(".ag-actions .ag-btn-primary").textContent) && qa(".ag-actions a").length === 2 && /Viber/.test(actions.textContent) && /Call 0917 123 4567/.test(actions.textContent), (actions || {}).textContent);
    chk("every way to reach the agent is beside the form: Viber, call, WhatsApp, Messenger and saving the number",
      !!direct && !!direct.querySelector('a[href^="viber://"]') && !!direct.querySelector('a[href="tel:+639171234567"]') && !!direct.querySelector('a[href="https://wa.me/639181112222"]') && !!direct.querySelector('a[href="https://m.me/maria.santos"]') && !!direct.querySelector("[data-ag-save]"));
    const strip = (q(".ag-stats") || {}).textContent || "";
    chk("the strip shows the licence, the broker, the reply time and the active listings", /No\. 0012345/.test(strip) && /Aug 2027/.test(strip) && /Alfredo B\. Reyes/.test(strip) && /Replies within 30 minutes/.test(strip) && /7 active listings/.test(strip), strip);
    chk("the page title names the agent", /^Maria Santos Dela Cruz, PRC-accredited real estate salesperson \| SEA ESTATES$/.test(document.title), document.title);
    chk("the chosen accent colour is used", getComputedStyle(q(".ag-mark")).backgroundColor === "rgb(14, 95, 99)", getComputedStyle(q(".ag-mark")).backgroundColor);

    // How the office checked the licence.
    q("[data-ag-pass]").click(); await wait(200);
    const box = q(".ag-checks");
    chk("the licence check opens in a window that says what our office looked at", box.open && /12 Oct 2026/.test(box.textContent) && /PRC/.test(box.textContent) && !!box.querySelector(".ag-card"));
    q("[data-ag-pass-close]").click(); await wait(100);
    chk("and closes again", !box.open);

    // The land and the listings on it.
    chk("the agent's towns stand on the land, each with its number of listings", qa("[data-ag-town]").length === 2 && /Lipa City\s*4 listings/.test(q('[data-ag-town="lipa-city"]').textContent) && /Malvar\s*1 listing$/.test(q('[data-ag-town="malvar"]').textContent.trim()), qa("[data-ag-town]").map(b => b.textContent).join(" / "));
    q('[data-ag-town="malvar"]').click(); await wait(100);
    chk("a town can be picked", q('[data-ag-town="malvar"]').getAttribute("aria-pressed") === "true" && q('[data-ag-town="lipa-city"]').getAttribute("aria-pressed") === "false");
    chk("the land's source is credited", /Copernicus/.test((q(".ag-credit") || {}).textContent || ""));
    chk("up to three listings are visited on the land", qa(".ag-spot").length === 3 && /Two-storey house/.test(q(".ag-spots").textContent));

    // Every listing, and filters.
    chk("every listing has a card below", qa(".ag-card-home").length === 5);
    const pills = qa(".ag-card-home").map(c => c.querySelector("h3").textContent + "=" + c.querySelector(".ag-pill").textContent).join("; ");
    chk("each card says the stage: pre-selling, ready to move in, for sale or for rent", /by the station=Pre-selling/.test(pills) && /Shop space=For rent, ready to move in/.test(pills) && /Corner lot in Sabang=For sale/.test(pills), pills);
    chk("and how many more there are", /Showing 5 of 7/i.test(q(".ag-grid").textContent), q(".ag-grid-head").textContent);
    const shown = () => qa(".ag-card-home").filter(c => !c.hidden).length;
    const rentBtn = q('[data-ag-filter="rent"]');
    rentBtn.click(); await wait(100);
    chk("a filter shows only that kind and says it is on", shown() === 2 && rentBtn.getAttribute("aria-pressed") === "true" && q('[data-ag-filter="all"]').getAttribute("aria-pressed") === "false");
    q('[data-ag-filter="pre"]').click(); await wait(100);
    chk("pre-selling can be filtered", shown() === 1);
    q('[data-ag-filter="all"]').click(); await wait(100);
    chk("All shows every listing again", shown() === 5);
    chk("filters are buttons with a pressed state, not tabs", qa("[data-ag-filter]").every(b => b.tagName === "BUTTON" && b.hasAttribute("aria-pressed")) && !q('.ag [role="tab"]'));

    // About.
    const about = q(".ag-about");
    chk("about shows the bio and the fixed lists in words", !!about && /I grew up in Lipa\./.test(about.textContent) && /Lipa City, Malvar/.test(about.textContent) && /Buying a home, Lots and farm land/.test(about.textContent));
    chk("the footer carries the licence line and the scam warning", /supervised by Alfredo B\. Reyes/.test((q(".ag-footer") || {}).textContent || "") && /SEA ESTATES never asks you to pay into a personal account\./.test((q(".ag-footer") || {}).textContent || ""));

    // A tap is counted.
    q('.ag-actions a[data-ag-tap="viber"]').click(); await until(() => sent.length);
    chk("a Viber tap is counted", sent.some(s => s.kind === "tap" && s.body.kind === "viber"), JSON.stringify(sent));

    // Ask about a listing, then the form.
    q('[data-ag-ask="L1"]').click(); await wait(400);
    let form = q("[data-ag-form]");
    chk("Ask about this fills in the listing", form.listing_id.value === "L1" && !q("[data-ag-about]").hidden && /Corner lot in Sabang/.test(q("[data-ag-about]").textContent));
    chk("a day and an hour are already picked, and written out", qa('[data-ag-day][aria-pressed="true"]').length === 1 && qa('[data-ag-hour][aria-pressed="true"]').length === 1 && /, 10 AM$/.test(q("[data-ag-sum]").textContent), q("[data-ag-sum]").textContent);
    q(".ag-send").click(); await wait(200);
    chk("sending an empty form marks each problem beside its field",
      form.full_name.getAttribute("aria-invalid") === "true" && form.phone.getAttribute("aria-invalid") === "true" && form.consent.getAttribute("aria-invalid") === "true"
      && !!q("#ag-err-phone") && /Check the 3 highlighted fields/.test(q(".ag-status").textContent), q(".ag-status").textContent);
    chk("errors are tied to their fields for screen readers", /ag-err-phone/.test(form.phone.getAttribute("aria-describedby") || "") && /ag-phone-hint/.test(form.phone.getAttribute("aria-describedby") || ""));
    chk("the consent box starts unticked", form.consent.checked === false);
    form.full_name.value = "Ana Cruz"; form.phone.value = "0917 12"; form.consent.checked = true;
    q(".ag-send").click(); await wait(200);
    chk("a short phone number is refused with an example", /0917 123 4567/.test((q("#ag-err-phone") || {}).textContent || "") && !sent.some(s => s.kind === "message"));
    form.phone.value = "0917 222 3333";

    // Filipino: the page is drawn again, and what was chosen and typed stays.
    const day3 = qa("[data-ag-day]")[3].getAttribute("data-ag-day");
    qa("[data-ag-day]")[3].click(); q('[data-ag-hour="14"]').click(); q('[data-ag-lang="fil"]').click(); await wait(300);
    form = q("[data-ag-form]");
    chk("FIL puts the page in Filipino", q(".ag").getAttribute("lang") === "fil" && /Magplano ng viewing/.test(q(".ag-actions").textContent) && q('[data-ag-lang="fil"]').getAttribute("aria-pressed") === "true", q(".ag-actions").textContent);
    chk("and keeps the name, the phone, the listing, the day and the hour", form.full_name.value === "Ana Cruz" && form.phone.value === "0917 222 3333" && form.consent.checked && form.listing_id.value === "L1"
      && q('[data-ag-day="' + day3 + '"]').getAttribute("aria-pressed") === "true" && q('[data-ag-hour="14"]').getAttribute("aria-pressed") === "true");
    q('[data-ag-lang="en"]').click(); await wait(300); form = q("[data-ag-form]");
    chk("EN brings the English back", q(".ag").getAttribute("lang") === "en" && /Plan a viewing/.test(q(".ag-actions").textContent));

    // A video viewing, from abroad.
    q('[data-ag-how="video"]').click(); form.zone.value = "Asia/Dubai"; form.zone.dispatchEvent(new Event("change", { bubbles: true })); q('[data-ag-hour="20"]').click(); await wait(100);
    chk("someone abroad reads the hour in their own place too", /4 PM/.test(q("[data-ag-there]").textContent), q("[data-ag-there]").textContent);
    q(".ag-send").click(); await until(() => q(".ag-sent"));
    const msg = sent.find(s => s.kind === "message");
    chk("the message is sent with consent, the listing, the viewing and a resend key",
      !!msg && msg.body.consent === true && msg.body.full_name === "Ana Cruz" && msg.body.listing_id === "L1" && msg.body.section === "listing" && msg.body.want === "viewing" && !!msg.key && msg.body.website === ""
      && msg.body.viewing.date === day3 && msg.body.viewing.time === "20:00" && msg.body.viewing.place === "Dubai" && msg.body.viewing.video === true, JSON.stringify(msg));
    chk("the visitor is told it was sent, for when, and when to expect a reply", !!q(".ag-sent") && /Sent to Maria/.test(q(".ag-sent").textContent) && /8 PM/.test(q(".ag-sent").textContent) && /usually within 30 minutes/.test(q(".ag-sent").textContent), (q(".ag-sent") || {}).textContent);
    chk("with a reference to quote", /SEA-4F2K/.test(q(".ag-sent").textContent));

    // Only a question, about a listing another person handles.
    answer = { id: "lead-2", message: "Sent", ref: "SEA-9QPL", answered_by: "Beatriz Lim" }; sent.length = 0;
    location.hash = "#/home"; await wait(500); location.hash = "#/agents/maria-santos"; await wait(1200);
    q('[data-ag-how="ask"]').click(); await wait(100); form = q("[data-ag-form]");
    chk("Just ask hides the day and the hour and opens the message", q("[data-ag-when]").hidden && q(".ag-more").open && /Maria/.test(q(".ag-send").textContent), q(".ag-send").textContent);
    form.full_name.value = "Ana Cruz"; form.phone.value = "+971 50 123 4567"; form.consent.checked = true; q(".ag-send").click(); await wait(200);
    chk("a question needs a message", !!q("#ag-err-message") && !sent.length);
    form.message.value = "Is the title clean?"; q(".ag-send").click(); await until(() => q(".ag-sent"));
    const ask = sent.find(s => s.kind === "message");
    chk("a question is sent without a viewing", !!ask && ask.body.want === "question" && !ask.body.viewing && ask.body.message === "Is the title clean?", JSON.stringify(ask));
    chk("when another person handles it, the visitor reads who will answer", /Beatriz Lim/.test(q(".ag-sent").textContent) && /SEA-9QPL/.test(q(".ag-sent").textContent), q(".ag-sent").textContent);

    chk("no sideways scroll", document.documentElement.scrollWidth <= window.innerWidth + 2, document.documentElement.scrollWidth + " > " + window.innerWidth);
    const phone = matchMedia("(max-width: 760px)").matches;
    const bar = q(".ag-phonebar");
    chk(phone ? "on a phone, the contact bar is fixed at the bottom" : "on a computer, there is no phone bar",
      phone ? getComputedStyle(bar).position === "fixed" && getComputedStyle(bar).display === "flex" : getComputedStyle(bar).display === "none");
    const small = qa(".ag button, .ag a.ag-btn, .ag input:not([type=hidden]), .ag select").filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.height < 44 && !e.closest(".ag-trap") && e.type !== "checkbox"; });
    chk("buttons and fields are at least 44 px tall", small.length === 0, small.map(e => e.className || e.name).join(", "));

    // A device that draws slowly (no graphics chip): the land stops gliding, so taps are not kept waiting.
    { const raf = window.requestAnimationFrame; let drawn = 0;
      window.requestAnimationFrame = f => setTimeout(() => { drawn++; f(performance.now()); }, 140);
      location.hash = "#/home"; await wait(400); location.hash = "#/agents/maria-santos"; await until(() => q(".ag canvas") && drawn > 4, 15000);
      const settle = async () => { for (let n = -1, i = 0; n !== drawn && i < 12; i++) { n = drawn; await wait(1200); } };
      await settle(); const n = drawn; q('[data-ag-town="malvar"]').click(); await settle();
      chk("on a slow device each view of the land is drawn at once, without the glide", !!q(".ag canvas") && drawn > n && drawn - n <= 4, drawn - n + " drawings");
      window.requestAnimationFrame = raf; }

    // A photo that is gone.
    PAGE.cover = "https://photos.invalid/gone.jpg"; location.hash = "#/home"; await wait(400); location.hash = "#/agents/maria-santos";
    await until(() => q(".ag-hero-bare")); const view = q(".ag-hero-view");
    chk("a photo that does not load gives way to the land of the town", !!view && /assets\/land\/towns\/lipa-city\.webp$/.test(view.src) && view.alt === "", view && view.src);
    PAGE.cover = "";

    // An agent page that is not public.
    location.hash = "#/agents/nobody"; await wait(1200);
    chk("an unknown or unpublished agent shows a plain message, not an error", /This agent page is not available/.test(document.body.textContent) && !q(".ag"));

    // Signed in: the public page still shows, with a way back to the office.
    window.fetch = realFetch;
    localStorage.removeItem("esrealty_v1"); localStorage.removeItem("esrealty_user");
    location.hash = "";
    await wait(300);
    q("#auth-role").value = "agent";
    q("#auth-test").click(); await wait(800);
    window.fetch = function (url) {
      if (/\/agents\/maria-santos$/.test(String(url))) return Promise.resolve(new Response(JSON.stringify({ data: PAGE }), { status: 200, headers: { "Content-Type": "application/json" } }));
      return realFetch.apply(this, arguments);
    };
    location.hash = "#/agents/maria-santos"; await wait(1500);
    chk("signed in, an agent link still opens the public page", !!q(".ag") && /Maria Santos Dela Cruz/.test(q(".ag h1").textContent));
    chk("with a bar back to the office, and the office menus out of the way",
      !!q("#office-bar") && q("#sidebar").classList.contains("hidden") && (!q("#tabbar") || q("#tabbar").classList.contains("hidden")));
    q("[data-office-back]").click(); await wait(900);
    chk("Back to the office returns to the office", !q("#office-bar") && !q("#sidebar").classList.contains("hidden") && !q(".ag") && !location.hash, location.hash);
  } catch (e) {
    chk("test ran without error", false, String(e && e.stack || e));
  } finally {
    window.fetch = realFetch;
    window.__msOk = window.__msChecks.length > 0 && window.__msChecks.every(c => c.ok);
    window.__msDone = true;
  }
})();
