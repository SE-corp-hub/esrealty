"use strict";
/* The every-role upgrade of 31 Dec 2026. Each role's first page explains itself in three steps
   until the person hides the card, and My account brings it back. A rental is added in guided
   steps that open one after the other with the last answer already picked. A lease says how the
   tenant pays: the tenant reads it on their page and in every reminder. My page (brokers and
   agents) puts its checklist to work and can be saved where the form ends. A lead that looks
   like many others names three of them, not all. Runs at computer and phone width. */
window.__msChecks = [];
window.__msDone = false;
const check = (name, ok, detail = "") => window.__msChecks.push({ name, ok: !!ok, detail: String(detail) });
const wait = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, tries = 60) { for (let i = 0; i < tries; i++) { if (fn()) return true; await wait(100); } return !!fn(); }
const q = s => document.querySelector(s);
const qa = s => Array.from(document.querySelectorAll(s));
const seen = el => !!el && el.getClientRects().length > 0;
const errors = [];
window.addEventListener("error", e => { if (e && e.error) errors.push(String(e.error.stack || e.message).slice(0, 300)); });
const S = () => window.__ESREALTY_TEST_HELPERS.getState();
const setVal = (sel, v) => { const el = q(sel); el.value = v; el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); };
const role = async r => { const s = q("#user-role-select"); s.value = r; s.dispatchEvent(new Event("change", { bubbles: true })); await wait(600); };
const first = async () => { q("#office-nav [data-office-go]").click(); await wait(500); };
const modalText = () => ((q("#pms-modal") || {}).textContent || "").replace(/\s+/g, " ");
const noSideways = () => document.documentElement.scrollWidth <= window.innerWidth + 1;

(async () => {
  try {
    location.hash = "#/home";
    window.confirm = () => true;
    await until(() => q("#auth-test"));
    localStorage.removeItem("esrealty_v1"); localStorage.removeItem("esrealty_user");
    Object.keys(localStorage).filter(k => /^esrealty_howto_/.test(k)).forEach(k => localStorage.removeItem(k));
    q("#auth-role").value = "super-admin";
    q("#auth-test").click();
    await until(() => q("#content") && q("#content").children.length > 0);
    await wait(500);

    // 1. Every role's first page explains itself in three steps.
    for (const r of ["super-admin", "broker", "agent", "buyer", "seller", "owner", "tenant"]) {
      await role(r); await first();
      const card = q("#content [data-howto]");
      const low = card ? qa("[data-howto] button").filter(b => seen(b) && b.getBoundingClientRect().height < 43.5) : [];
      const small = card ? qa("[data-howto] *").filter(e => seen(e) && Array.from(e.childNodes).some(n => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 14) : [];
      check(r + ": the first page has the three steps, readable and easy to press", !!card && qa("[data-howto] ol > li").length === 3 && !low.length && !small.length && noSideways(),
        [!card && "no card", low.length && "low: " + low[0].textContent, small.length && "small: " + small[0].textContent.slice(0, 30), document.documentElement.scrollWidth].filter(Boolean).join("; "));
    }
    // On Today the card is one line, so the first thing to do stays on the first screen.
    await role("super-admin"); await first();
    const line = q("#content details[data-howto]");
    check("staff: on Today the steps are one line until opened", !!line && !line.open && line.getBoundingClientRect().height < 70, line ? line.getBoundingClientRect().height : "no line");
    if (line) { line.querySelector("summary").click(); await wait(200); }
    check("staff: opened, it shows the steps and the way to hide it", !!line && line.open && seen(line.querySelector("[data-howto-close]")) && qa("details[data-howto] ol > li").every(seen));
    await role("tenant"); await first();
    // The tenant's amount and the owner's money boxes stay before the card.
    const before = (a, b) => !!(a && b) && !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    check("tenant: what they owe comes before the card", before(q('#content [data-home="rent"]'), q("#content [data-howto]")));
    await role("owner"); await first();
    check("owner: the money boxes come before the card", before(q("#content .office-figures, #content .office-stats, #content [data-home='figures']") || q("#content .hero + *"), q("#content [data-howto]")));

    // A step's link opens its page; hiding sticks; My account brings the card back.
    await role("buyer"); await first();
    q("[data-howto] [data-office-open]").click(); await wait(500);
    check("buyer: the step's link opens Homes and lots", /Homes and lots/.test((q("#content h1") || {}).textContent || ""));
    await first();
    q("[data-howto-close]").click(); await wait(300);
    check("buyer: Got it hides the card", !q("[data-howto]"));
    await first();
    check("buyer: it stays hidden on the next visit of the page", !q("[data-howto]"));
    q('#office-nav [data-office-go="account"]').click(); await wait(500);
    const again = q("#content [data-howto-show]");
    check("buyer: My account offers to show it again", seen(again));
    if (again) { again.click(); await wait(500); }
    check("buyer: the card is back on the first page", !!q("#content [data-howto]") && /My list/.test((q("#content h1") || {}).textContent || ""));

    // 2. A rental in guided steps.
    await role("super-admin");
    window.__ESREALTY_GO("pms"); await wait(700);
    const P = S().pms, n0 = { u: P.units.length, t: P.tenants.length, l: P.leases.length, o: P.owners.length, p: P.properties.length };
    const home = P.properties.find(p => !p.archived);
    check("rentals: More offers a rental step by step", !!q("[data-pms-guide]"));
    q("[data-pms-guide]").click(); await wait(300);
    check("guide: it first asks what is already in the records", /Add a rental/.test(modalText()) && !!q("#pms-guide-prop") && !!q("#pms-guide-owner") && !!q("#pms-guide-tenant"));
    setVal("#pms-guide-prop", home.id);
    check("guide: with a known building the owner is not asked, the unit is", q("#pms-guide-owner-wrap").classList.contains("hidden") && !q("#pms-guide-unit-wrap").classList.contains("hidden"));
    q('[data-pms-save="guide"]').click(); await wait(400);
    check("guide: three steps are left, the unit first", /step 1 of 3/.test(modalText()) && qa("#pms-modal .office-guide-steps li").map(x => x.textContent.replace(/\d/g, "").trim()).join(",") === "Unit,Tenant,Lease" && q("#pms-unit-prop").value === home.id, modalText().slice(0, 120));
    q('[data-pms-save="unit"]').click(); await wait(400);
    check("guide: a mistake keeps the step open", /step 1 of 3/.test(modalText()) && P.units.length === n0.u);
    setVal("#pms-unit-no", "G-77"); setVal("#pms-unit-rent", "8800");
    q('[data-pms-save="unit"]').click(); await wait(900);
    const unit = P.units.find(u => u.unit_number === "G-77");
    check("guide: the unit is saved and the tenant step opens", !!unit && /step 2 of 3/.test(modalText()) && !!q("#pms-ten-name"), modalText().slice(0, 120));
    setVal("#pms-ten-name", "Guided Tenant"); setVal("#pms-ten-email", "guided.tenant@example.com"); setVal("#pms-ten-phone", "0917 555 0101");
    q('[data-pms-save="tenant"]').click();
    await until(() => /step 3 of 3/.test(modalText()), 80);
    const tenant = P.tenants.find(t => t.name === "Guided Tenant");
    check("guide: the lease step opens with the new unit and tenant picked, and the unit's rent", !!tenant && !!unit && (q("#pms-lease-unit") || {}).value === unit.id && (q("#pms-lease-tenant") || {}).value === tenant.id && /8,?800/.test((q("#pms-lease-rent") || {}).value || ""),
      [(q("#pms-lease-unit") || {}).value, (q("#pms-lease-tenant") || {}).value, (q("#pms-lease-rent") || {}).value].join("|"));
    const L = window.ESPMSLEDGER, today = L.today(), y = Number(today.slice(0, 4));
    setVal("#pms-lease-start", (y - 1) + today.slice(4)); setVal("#pms-lease-end", (y + 1) + today.slice(4));
    setVal("#pms-lease-payhow", "GCash 0917 555 0000, Maria Santos.");
    q('[data-pms-save="lease"]').click();
    await until(() => P.leases.length > n0.l && !q("#pms-modal"), 80);
    const lease = P.leases.find(l => tenant && l.tenant_id === tenant.id);
    check("guide: the lease is saved with how the tenant pays, nothing else was added", !!lease && lease.unit_id === unit.id && lease.pay_how === "GCash 0917 555 0000, Maria Santos." && P.owners.length === n0.o && P.properties.length === n0.p && P.units.length === n0.u + 1 && P.tenants.length === n0.t + 1 && P.leases.length === n0.l + 1);
    await until(() => !qa(".modal-overlay").some(seen), 30);
    qa(".modal-overlay button").filter(b => seen(b) && /Done|Close/.test(b.textContent)).forEach(b => b.click()); await wait(300);
    check("guide: it ends on the Rent list", S().pmsTab === "rent" && /Guided Tenant/.test(q("#content").textContent));

    // The reminder tells the tenant how to pay.
    const row = qa('[data-pms-row="rent"]').find(r => /Guided Tenant/.test(r.textContent));
    if (row) { row.click(); await wait(500); }
    const sms = qa('#content a[href^="sms:"]').map(a => decodeURIComponent(a.getAttribute("href")))[0] || "";
    check("reminder: it says how to pay, once", /You can pay by GCash 0917 555 0000, Maria Santos\. If you have already paid/.test(sms), sms.slice(-220));

    // Stopping in the middle keeps what was saved.
    q("[data-pms-guide]").click(); await wait(300);
    setVal("#pms-guide-prop", home.id);
    q('[data-pms-save="guide"]').click(); await wait(400);
    setVal("#pms-unit-no", "G-78");
    q('[data-pms-save="unit"]').click(); await wait(900);
    check("guide: after the first save Cancel reads Stop here", /Stop here/.test((qa("#pms-modal .modal-foot [data-pms-cancel]")[0] || {}).textContent || ""));
    qa("#pms-modal .modal-foot [data-pms-cancel]")[0].click(); await wait(300);
    check("guide: stopping closes it and keeps the unit", !q("#pms-modal") && P.units.some(u => u.unit_number === "G-78"));
    q('[data-pms-new="unit"]').click(); await wait(300);
    check("after a stop, an ordinary form is ordinary again", /Add a unit/.test(modalText()) && !q("#pms-modal .office-guide-steps"));
    q("#pms-modal [data-pms-cancel]").click(); await wait(200);

    // The property form keeps the rare boxes folded.
    q('[data-pms-new="property"]').click(); await wait(300);
    const fold = q("#pms-prop-price") && q("#pms-prop-price").closest("details");
    check("property form: selling price, amenities and notes are folded", !!fold && !fold.open && fold.contains(q("#pms-prop-amen")) && !fold.contains(q("#pms-prop-title")));
    q("#pms-modal [data-pms-cancel]").click(); await wait(200);

    // 3. The tenant reads how to pay.
    const mine = P.tenants.find(t => /tenant/i.test(t.email || "") && P.leases.some(l => l.tenant_id === t.id && !l.archived)) || P.tenants.find(t => P.leases.some(l => l.tenant_id === t.id && !l.archived));
    await role("tenant"); await first();
    const shown = q("#content [data-lease]"), shownLease = shown && P.leases.find(l => l.id === shown.getAttribute("data-lease"));
    check("tenant: without a note on the lease there is no empty How to pay", !!shownLease && !shownLease.pay_how ? !q('#content [data-home="pay"]') : true);
    if (shownLease) shownLease.pay_how = "BDO 0012 3456 7890, SEA ESTATES";
    q('#office-nav [data-office-go="account"]').click(); await wait(400); await first();
    check("tenant: How to pay shows what the office typed", /How to pay\s*BDO 0012 3456 7890, SEA ESTATES/.test(((q('#content [data-home="pay"]') || {}).textContent || "").replace(/\s+/g, " ")) && noSideways(), mine ? mine.email : "no tenant");

    // 4. My page, for an agent.
    await role("agent");
    q('#office-nav [data-office-go="website"]') ? q('#office-nav [data-office-go="website"]').click() : window.__ESREALTY_GO("website");
    await until(() => q(".site-editor"), 80); await wait(300);
    const ready = q(".site-ready-card");
    check("my page: each point of the checklist is a button", !!ready && qa("[data-site-ready] [data-site-go]").length === 5);
    check("my page: on a narrow screen the checklist comes first", window.innerWidth > 1100 || (ready.getBoundingClientRect().top < q(".site-form .card").getBoundingClientRect().top));
    const towns = q('[data-site-fold="towns"]');
    check("my page: the towns are folded and say none is picked", !!towns && !towns.open && /None picked yet/.test(towns.textContent));
    q('[data-site-go="Towns you cover"]').click(); await wait(500);
    check("my page: the checklist opens the towns", towns.open);
    const lipa = q('[data-site-list="Towns you cover"][value="lipa-city"]');
    lipa.checked = true; lipa.dispatchEvent(new Event("change", { bubbles: true })); await wait(200);
    check("my page: a picked town shows on the fold and ticks the list", /Lipa City/.test((q("[data-site-picked]") || {}).textContent || "") && /Change/.test((q("[data-site-choose]") || {}).textContent || "") && /1 of 5 done/.test(q("[data-site-ready-count]").textContent));
    check("my page: the photo is chosen with a button", !!q(".site-photo-pick #site-photo-file") && q(".site-photo-pick").getBoundingClientRect().height >= 43.5);
    const end = q(".site-end");
    check("my page: save and publish are also where the form ends", !!end && !!end.querySelector("[data-site-save]") && !!end.querySelector("[data-site-publish]") && !end.querySelector(".btn-primary"));
    const lowSite = qa(".site-editor button, .site-editor summary, .site-editor label.btn").filter(e => seen(e) && !e.closest("[inert]") && e.getBoundingClientRect().height < 43.5);
    check("my page: nothing to press is under 44px, no sideways scroll", !lowSite.length && noSideways(), lowSite.length ? lowSite[0].outerHTML.slice(0, 90) : "");
    check("my page: dates are in words", !/\d{4}-\d{2}-\d{2}/.test((qa(".site-form .card")[1] || {}).textContent || ""));

    // 5. A lead that looks like many others names three of them.
    await role("super-admin");
    window.__ESREALTY_GO("leads"); await wait(700);
    const leads = S().leads, base = leads.find(l => l.phone) || leads[0], now = new Date().toISOString();
    base.phone = "0917 555 0199";
    for (let i = 0; i < 5; i++) leads.push({ id: "dup-" + i, ref: "LD-9" + i, name: "Same Person " + i, phone: "0917-555-0199", email: "", source: "website", status: "new", type: base.type || "buyer", createdAt: now, activity: [{ date: now, text: "Lead created" }], createdBy: base.createdBy || "", assignedTo: base.assignedTo || "" });
    window.__ESREALTY_GO("leads"); await wait(700);
    const opener = q('[data-lead-open="dup-0"]');
    if (opener) { opener.click(); await wait(700); }
    const banner = q("[data-lead-dup-banner]");
    check("lead: the note names three people and counts the rest", !!banner && /and 2 more/.test(banner.textContent) && qa("[data-lead-dup-banner] [data-lead-open]").length === 3, banner ? banner.textContent.slice(0, 200) : "no banner");

    check("no error on any of these pages", !errors.length, errors.join(" | "));
  } catch (e) {
    check("runner", false, e && e.stack ? e.stack : String(e));
  }
  window.__msOk = window.__msChecks.every(c => c.ok);
  window.__msDone = true;
})();
