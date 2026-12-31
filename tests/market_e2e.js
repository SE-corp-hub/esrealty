"use strict";
/* The Market page and what hangs on it, clicked through as the office, a broker and an agent, at computer and phone
   width: making a post (words, picture, print), asking a broker to read changed words, a customer from a pasted chat,
   the switches of the company's Facebook Page, a customer's chat, the owner's report and the contact buttons in the
   website settings. The database is the demo's; Facebook is pretended. The rules are in office_market_node,
   market_words_node, fb_chat_node and tests/db/test_market_and_chat.sql. */
window.__msChecks = [];
window.__msDone = false;
const check = (name, ok, detail = "") => window.__msChecks.push({ name, ok: !!ok, detail: String(detail).slice(0, 400) });
const wait = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, tries = 60) { for (let i = 0; i < tries; i++) { if (fn()) return true; await wait(100); } return !!fn(); }
const q = s => document.querySelector(s), qa = s => Array.from(document.querySelectorAll(s));
const seen = el => !!el && el.getClientRects().length > 0 && el.checkVisibility({ checkVisibilityCSS: true });
const phone = window.innerWidth <= 760, errors = [];
window.addEventListener("error", e => { if (e && e.error) errors.push(String(e.error.stack || e.message).slice(0, 300)); });
const S = () => window.__ESREALTY_TEST_HELPERS.getState();
const text = s => ((q(s) || {}).textContent || "").replace(/\s+/g, " ");
const tap = async (s, ms = 250) => { const el = typeof s === "string" ? q(s) : s; if (!el) throw new Error("not there: " + s); el.click(); await wait(ms); };
const type = (s, v) => { const el = q(s); el.focus(); el.value = v; el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); };
const role = async r => { const s = q("#user-role-select"); s.value = r; s.dispatchEvent(new Event("change", { bubbles: true })); await wait(500); };
const market = async tab => { await tap('#office-nav [data-office-go="listings"]', 300); await tap('.office-page[data-office-go="ads"]', 300); if (tab) await tap('[data-ads-show="' + tab + '"]', 300); };
function fits(where) {
  const small = qa("#content *").filter(e => seen(e) && Array.from(e.childNodes).some(n => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 14);
  const low = qa("#content button, #content a.btn, #content select, #content input:not([type=checkbox]):not([type=radio])").filter(e => seen(e) && e.getBoundingClientRect().height < 43.5);
  const filled = qa("#content .btn-primary").filter(seen), nameless = qa("#content input, #content select, #content textarea").filter(e => seen(e) && !e.labels.length && !e.getAttribute("aria-label"));
  check(where + ": nothing under 14px, no target under 44px, at most one filled button, every box has a name, no sideways scroll", !small.length && !low.length && !nameless.length && filled.length <= 1 && document.documentElement.scrollWidth <= window.innerWidth + 2,
    [small.length && "small: " + small[0].textContent.slice(0, 30), low.length && "low: " + (low[0].id || low[0].textContent.slice(0, 30)), nameless.length && "no name: " + nameless[0].id, filled.length > 1 && filled.map(b => b.textContent.trim()).join("|"), document.documentElement.scrollWidth].filter(Boolean).join(" / "));
}

(async () => {
  try {
    location.hash = "#/home"; window.confirm = () => true;
    let copied = ""; try { navigator.clipboard.writeText = x => { copied = String(x); return Promise.resolve(); }; } catch (e) { /* read-only: the copy checks say so */ }
    // The demo's answers, with a chat that waits and a Page that can be linked.
    const calls = [], demo0 = window.ESREALTY_MARKET.demo, now = Date.now(), at = m => new Date(now - m * 60000).toISOString();
    let page = null, waiting = [], refuse = "", world;
    window.ESREALTY_MARKET.demo = o => {
      world = demo0(o); const send = world.page_send;
      world.page_status = () => page ? { keys: { page: true, secret: true, verify: true }, page: { id: "9", name: "SEA ESTATES Page", link: "https://www.facebook.com/sea" }, missing: page.missing, problem: "" } : { keys: {}, page: null, missing: ["feed"], problem: "" };
      world.page_link = () => { calls.push(["link"]); page.missing = []; return world.page_status(); };
      world.page_send = a => { calls.push(["send", a]); if (refuse) throw new Error(refuse); waiting = []; return send.call(world, a); };
      world.chats_waiting = () => waiting;
      world.post_answer = a => { calls.push(["answer", a]); const p = S().ads.find(x => x.id === a.p_id); p.approval = a.p_yes ? "yes" : "no"; p.approval_note = a.p_note; return null; };
      return world;
    };
    await until(() => q("#auth-test") && window.__ESREALTY_TEST_HELPERS);
    ["esrealty_v1", "esrealty_user"].forEach(k => localStorage.removeItem(k));
    q("#auth-role").value = "super-admin"; q("#auth-test").click();
    await until(() => q(".office-today"));
    const photos = ["listing-1.jpg", "bt1.jpg"].map(f => new URL("assets/listings/" + f, location.href).href), base = { propertyType: "house-and-lot", dealType: "sale", status: "available", isPublished: true, city: "Lipa City", barangay: "Marawoy", province: "Batangas", lotArea: 150, floorArea: 120, bedrooms: 3, bathrooms: 2, photos, titleType: "tct", financing: ["cash"], createdAt: at(60 * 24 * 40), updatedAt: at(60 * 24 * 40), createdBy: "demo-approved-1", createdByName: "Ana Lopez" };
    S().listings = [{ ...base, id: "m1", code: "SE-201", title: "Garden home", price: 3500000 }, { ...base, id: "m2", code: "SE-202", title: "Tower Two", status: "pre-selling", price: 2000000 }, { ...base, id: "m3", code: "SE-203", title: "Not yet", isPublished: false, price: 1 }, { ...base, id: "m4", code: "SE-204", title: "Sold home", status: "sold", price: 5000000 }];
    S().ads = [];

    /* ---- 1. Making a post ---- */
    await market();
    fits("Market");
    check("what is not on the website is not offered", !!q('[data-mk-open="listing|m1"]') && !q('[data-mk-open="listing|m3"]'));
    check("services, free tools and towns are offered too", ["service|sell", "tool|value-guide"].every(k => q('[data-mk-open="' + k + '"]')) && !!q('[data-mk-open^="town|"]'));
    type("#mk-search", "value guide"); await wait(200);
    check("search finds one thing among all of them", !!q('#mk-results [data-mk-open="tool|value-guide"]') && !q('#mk-results .office-row-open[data-mk-open="listing|m1"]'), qa("#mk-results [data-mk-open]").map(b => b.getAttribute("data-mk-open")).join(" "));
    type("#mk-search", ""); await wait(200);
    await tap('[data-mk-open="listing|m2"]', 400);
    check("pre-selling that misses its papers cannot be made into a post, and says what is missing", !q("#mk-words") && /cannot be advertised yet/.test(text("#mk-results")) && /License to Sell/.test(text("#mk-results")) && /completion date/.test(text("#mk-results")));
    if (phone) await tap("[data-mk-back]");
    await tap('[data-mk-open="listing|m1"]', 400);
    const made = await until(() => q("#mk-img") && q("#mk-img").classList.contains("ok"), 150), first = (q("#mk-img") || {}).src;
    check("the picture is made", made && /^blob:/.test(first));
    fits("Making a post");
    const words = {}; for (const l of ["en", "fil", "tag"]) { await tap('[data-mk-set="lang|' + l + '"]'); words[l] = q("#mk-words").value; }
    check("three languages, the same price and code in each", new Set(Object.values(words)).size === 3 && Object.values(words).every(w => /₱3,500,000/.test(w) && /SE-201/.test(w)), words.en);
    check("on our Page the link goes in the first comment, not in the words", !/https?:/.test(q("#mk-words").value) && /https?:.*\/(listing\/m1|s\/)/.test(text("#mk-comment")), text("#mk-comment"));
    await tap('[data-mk-set="channel|facebook-group"]'); check("in a group the link stands in the words", /https?:/.test(q("#mk-words").value) && !q("#mk-comment"));
    await tap('[data-mk-set="channel|marketplace"]'); check("Marketplace gets the code, no link", !/https?:/.test(q("#mk-words").value) && /SE-201/.test(q("#mk-words").value));
    await tap('[data-mk-do="copy"]'); check("copying takes the words with the licence line", /₱3,500,000/.test(copied) && /Listed by/.test(copied), copied);
    await until(() => q("#mk-img").classList.contains("ok") && q("#mk-img").src !== first, 100);
    const one = q("#mk-img").src; await tap('[data-mk-set="size|story"]', 100); await until(() => q("#mk-img").classList.contains("ok") && q("#mk-img").src && q("#mk-img").src !== one, 100);
    check("another shape makes another picture", q("#mk-img").naturalHeight > q("#mk-img").naturalWidth, q("#mk-img").naturalWidth + "x" + q("#mk-img").naturalHeight);
    q("#mk-monthly").click(); await wait(200); check("the monthly payment is named as an example", /Example|example|Halimbawa/.test(q("#mk-words").value), q("#mk-words").value);
    await tap('[data-mk-set="channel|flyer"]', 300); check("a flyer can be printed, and says the code counts scans", !!q('[data-mk-do="print"]') && !q("#mk-words") && /counts every scan/.test(text("#mk-results")));
    fits("A flyer");
    await tap('[data-mk-set="channel|page"]');
    type("#mk-words", "Cheapest home in Lipa!"); await wait(200);
    check("the office's own words need nobody's yes", !q('[data-mk-do="ask"]') && !!q('[data-mk-do="posted"]') && !!q('[data-mk-do="ready"]'));
    await tap('[data-mk-do="ready"]'); check("the ready words come back", /₱3,500,000/.test(q("#mk-words").value));
    await tap('[data-mk-do="posted"]', 500);
    check("a post that went out is written down", S().ads.length === 1 && S().ads[0].status === "posted" && S().ads[0].channel === "page" && /Listed by/.test(S().ads[0].caption) && /Garden home/.test(text("#content")));
    fits("Your posts");
    await market("make"); check("this week counts it", /1 of 3 posted/.test(text(".mk-week")), text(".mk-week"));
    if (phone && q("[data-mk-back]") && seen(q("[data-mk-back]"))) await tap("[data-mk-back]");
    await tap('[data-mk-open="service|sell"]', 400); check("a service has its own words and address", /\/services\/sell/.test(text("#mk-results")) && q("#mk-words").value.length > 60 && !/₱/.test(q("#mk-words").value), q("#mk-words").value);

    /* ---- 2. An agent changes the words, the broker reads them ---- */
    await role("agent"); await market("make");
    check("an agent has no Our Page", !q('[data-ads-show="page"]') && !!q('[data-ads-show="chats"]'));
    if (phone && q("[data-mk-back]") && seen(q("[data-mk-back]"))) await tap("[data-mk-back]");
    await tap('[data-mk-open="listing|m1"]', 400);
    check("the ready words can go out right away", !!q('[data-mk-do="posted"]') && !q('[data-mk-do="ask"]'));
    type("#mk-words", q("#mk-words").value + "\nCheapest in Lipa, sure profit!"); await wait(200);
    check("changed words wait for the broker: no copy, no posted", !!q('[data-mk-do="ask"]') && !q('[data-mk-do="copy"]') && !q('[data-mk-do="posted"]'), text("#mk-acts"));
    await tap('[data-mk-do="ask"]', 500);
    const ask = S().ads.find(a => a.approval === "asked");
    check("the post says it waits for a yes", !!ask && /Your broker reads it first/.test(text("#content")) && !qa('[data-ad-pub="' + (ask || {}).id + '"]').some(seen), text(".office-item").slice(0, 300));
    await role("broker"); if (ask && ask.createdBy === "demo-approved-2") ask.createdBy = "demo-approved-1"; S().adPick = ask.id; await market("ads");
    if (phone && q('[data-ad-open="' + ask.id + '"]') && seen(q('[data-ad-open="' + ask.id + '"]'))) await tap('[data-ad-open="' + ask.id + '"]', 400);
    check("the broker reads the words and answers", /sure profit/.test(text("#content")) && !!q('[data-mk-post="yes|' + ask.id + '"]') && !!q('[data-mk-post="no|' + ask.id + '"]'), text("#content").slice(0, 400));
    fits("Words to read");
    await tap('[data-mk-post="yes|' + ask.id + '"]', 500); check("yes goes to the database", calls.some(c => c[0] === "answer" && c[1].p_yes === true && c[1].p_id === ask.id));

    /* ---- 3. A customer from a chat ---- */
    await role("super-admin"); await market("chats");
    fits("From a chat");
    type("#mk-chat", "Maria Dela Cruz\nActive 5m ago\nHi po, SE-201 available pa?\n0917 123 4567"); await wait(200);
    check("the name, the number and the property are read from the chat", q("#mk-name").value === "Maria Dela Cruz" && /0917 123 4567/.test(q("#mk-phone").value) && q("#mk-about").value === "m1", [q("#mk-name").value, q("#mk-phone").value, q("#mk-about").value].join());
    const before = S().leads.length; await tap('[data-mk-do="addchat"]', 600);
    check("two taps make a customer", S().leads.length === before + 1 && S().leads[0].name === "Maria Dela Cruz" && S().leads[0].listingId === "m1" && q("#mk-chat").value === "");
    await tap('[data-mk-do="addchat"]'); check("an empty chat is not saved, and says what to write", S().leads.length === before + 1 && /name or a mobile number/.test(text("#mk-chat-error")));
    await tap('[data-mk-answer="price"]'); check("a ready answer is copied with the facts of the listing", /₱3,500,000/.test(copied) && /SE-201/.test(copied), copied);

    /* ---- 4. Our Page ---- */
    await market("page"); await until(() => /not linked yet/.test(text("#mk-page")));
    fits("Our Page");
    check("not linked: it says how, and cannot be switched on", /not linked yet/.test(text("#mk-page")) && q("#mk-fb-on").disabled && /\/fb-leads$/.test(q("#mk-hook").value));
    page = { missing: ["feed"] }; await tap('[data-mk-do="pageagain"]', 500);
    check("the key works: one step is left", !!q('[data-mk-do="pagelink"]') && q("#mk-fb-on").disabled);
    await tap('[data-mk-do="pagelink"]', 500); check("linked: now it can be switched on", calls.some(c => c[0] === "link") && !q("#mk-fb-on").disabled && !q("#mk-fb-on").checked);
    q("#mk-fb-on").checked = true; q("#mk-fb-answerMinutes").value = "60"; await tap('[data-mk-do="pagesave"]', 400);
    check("switched on, with the goal", q("#mk-fb-on").checked && q("#mk-fb-answerMinutes").value === "60" && /switched on/.test(text("#mk-page")));
    fits("Our Page, linked");
    await market("make"); if (phone && seen(q("[data-mk-back]"))) await tap("[data-mk-back]");
    await tap('[data-mk-open="listing|m1"]', 400); await tap('[data-mk-set="channel|page"]', 300);
    check("now a post can go on the Page from here", !!q('[data-mk-do="page"]') && !!q("#mk-at"));

    /* ---- 5. The chat on a customer's record ---- */
    const lead = S().leads[0]; Object.assign(lead, { channel: "messenger" }); waiting = [{ lead: lead.id, name: lead.name, about: "Garden home", since: at(40), late: true }];
    await tap('#office-nav [data-office-go="leads"]', 400);
    await tap('[data-lead-open="' + lead.id + '"]', 700);
    await until(() => qa(".mk-say").length >= 3);
    check("the whole chat stands on the customer's page, and says what was automatic", qa(".mk-say").length === 3 && /Automatic/.test(text(".mk-say-auto")));
    fits("A customer with a chat");
    await tap('[data-mk-say="papers"]'); check("a ready answer goes in the box, to be read before it is sent", /TCT/.test(q("#mk-talk-text").value) && !calls.some(c => c[0] === "send"));
    refuse = "Facebook does not allow this yet."; await tap("[data-mk-talk-send]", 400);
    check("when Facebook refuses, the words stay and the reason shows", /does not allow/.test(text("#mk-talk-error")) && /TCT/.test(q("#mk-talk-text").value));
    refuse = ""; await tap("[data-mk-talk-send]", 700);
    check("an answer is sent and stands in the chat", calls.filter(c => c[0] === "send").length === 2 && calls.slice(-1)[0][1].lead === lead.id && qa(".mk-say-person").length === 1 && q("#mk-talk-text").value === "");
    await tap("[data-mk-talk-send]"); check("an empty answer is not sent", calls.filter(c => c[0] === "send").length === 2 && /Write the answer first/.test(text("#mk-talk-error")));

    /* ---- 6. The owner's report, and Market this ---- */
    await tap('#office-nav [data-office-go="listings"]', 400);
    if (!q('[data-ls-open="m1"]') && q("[data-ls-back]")) await tap("[data-ls-back]", 400);
    await tap('[data-ls-open="m1"]', 600);
    let printed = ""; window.print = () => { printed = (document.querySelector(".print-root") || document.body).textContent; };
    const owner = q('[data-fold="ls-owner"]'); if (owner) owner.open = true;
    await tap('[data-market-report="m1"]', 900);
    check("the report for the owner prints, with facts only", /What we did for your property/.test(printed || (q(".print-root") || {}).textContent || ""), (printed || "").slice(0, 200));
    await tap('[data-market-this="listing|m1"]', 700);
    check("Market this opens the post of that listing", !!q("#mk-words") && /Garden home/.test(text(".office-item, #mk-results")));

    /* ---- 7. The buttons visitors see ---- */
    window.__ESREALTY_GO("site-contact"); await wait(500);
    await tap("#edit-site-contact", 300);
    type("#sc-messenger", "https://example.com/not-a-page"); await tap("[data-site-contact-save]", 300);
    check("an address that is no Facebook Page is refused", !!q("#site-contact-modal") && /not the address of a Facebook Page/.test(text("#site-contact-modal")));
    type("#sc-messenger", "https://www.facebook.com/seaestates.ph"); type("#sc-whatsapp", "0917 123 4567"); await tap("[data-site-contact-save]", 500);
    check("the Page and WhatsApp are saved, and the Page can be tried", !q("#site-contact-modal") && S().siteContact.messenger === "https://www.facebook.com/seaestates.ph" && S().siteContact.whatsapp === "0917 123 4567" && !!q('a[href="https://m.me/seaestates.ph"]'), text("#content").slice(0, 300));
    fits("Website contact");

    check("no script error on any of these pages", !errors.length, errors.join(" || "));
  } catch (e) { check("the test ran to the end", false, (e && e.stack || e) + ""); }
  window.__msOk = window.__msChecks.every(c => c.ok); window.__msDone = true;
})();
