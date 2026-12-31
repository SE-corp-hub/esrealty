"use strict";
/* The Properties and Money pages of the back office: Sales, Commission, Listings, Pre-selling,
   Rentals, By developer and Ads. Each is a list with the chosen item beside it (or alone on a
   phone) and says the next step. Runs at computer and phone width. The rules themselves are in
   office_records_node, the cash pages in the portfolio tests. */
window.__msChecks = [];
window.__msDone = false;
const check = (name, ok, detail = "") => window.__msChecks.push({ name, ok: !!ok, detail: String(detail) });
const wait = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, tries = 60) { for (let i = 0; i < tries; i++) { if (fn()) return true; await wait(100); } return !!fn(); }
const q = s => document.querySelector(s);
const qa = s => Array.from(document.querySelectorAll(s));
const seen = el => !!el && el.getClientRects().length > 0 && el.checkVisibility({ checkVisibilityCSS: true });
const phone = window.innerWidth <= 760;
const errors = [];
window.addEventListener("error", e => { if (e && e.error) errors.push(String(e.error.stack || e.message).slice(0, 300)); });
const S = () => window.__ESREALTY_TEST_HELPERS.getState();
const page = async (area, id) => { q('#office-nav [data-office-go="' + area + '"]').click(); await wait(250); if (id && id !== area) { q('.office-page[data-office-go="' + id + '"]').click(); await wait(400); } };
const text = s => ((q(s) || {}).textContent || "").replace(/\s+/g, " ");
const iso = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const back = async () => { const b = qa(".office-back").find(seen); if (b) { b.click(); await wait(350); } };
/* What every one of these pages must keep. */
function fits(where) {
  const small = qa("#content *").filter(e => seen(e) && Array.from(e.childNodes).some(n => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 14);
  const low = qa("#content button, #content a.btn, #content select").filter(e => seen(e) && e.getBoundingClientRect().height < 43.5);
  const filled = qa("#content .btn-primary").filter(seen);
  check(where + ": nothing under 14px, no target under 44px, at most one filled button, no sideways scroll", !small.length && !low.length && filled.length <= 1 && document.documentElement.scrollWidth <= window.innerWidth + 2,
    [small.length && "small: " + small[0].textContent.slice(0, 30), low.length && "low: " + low[0].textContent.slice(0, 30), filled.length > 1 && filled.map(b => b.textContent.trim()).join("|"), document.documentElement.scrollWidth].filter(Boolean).join(" / "));
}
async function openRow(sel, where) {
  const row = q(sel);
  if (phone) check(where + ": a phone shows the list alone", seen(q(".office-list")) && !seen(q(".office-item")));
  row.click(); await wait(400);
  check(where + (phone ? ": the item has the whole screen, with a way back" : ": the list stays beside the item"), phone ? !seen(q(".office-list")) && qa(".office-back").some(seen) : seen(q(".office-list")) && seen(q(".office-item")));
  check(where + ": it says the next step", !!text("[data-next] b"), text("[data-next]"));
}

(async () => {
  try {
    location.hash = "#/home";
    window.confirm = () => true;
    await until(() => q("#auth-test"));
    ["esrealty_v1", "esrealty_user"].forEach(k => localStorage.removeItem(k));
    q("#auth-role").value = "super-admin"; q("#auth-test").click();
    await until(() => q(".office-today"));
    const base = { propertyType: "house-and-lot", dealType: "sale", status: "available", isPublished: true, city: "Lipa City", province: "Batangas", lotArea: 120, floorArea: 80, photos: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), createdBy: "u-1" };
    S().listings = [Object.assign({}, base, { id: "l1", title: "Corner home", price: 5000000, developer: "Camella", photos: [new URL("assets/listings/listing-1.jpg", location.href).href] }), Object.assign({}, base, { id: "l2", title: "Quiet lot", price: 2000000, developer: "Camella", status: "sold" }), Object.assign({}, base, { id: "l3", title: "Draft home", price: 0, isPublished: false, agentName: "Ana Cruz" })];

    /* ---- Sales ---- */
    await page("sales");
    await until(() => q("[data-tx-open]"));
    fits("Sales");
    await openRow("[data-tx-open]", "Sales");
    fits("One sale");
    const tid = q('.office-item [data-tx-edit], .office-item [data-tx-advance]'); check("a sale can be changed from its page", !!tid);
    check("a sale shows its four steps", qa(".office-steps li").length === 4);
    await back();

    /* ---- Commission ---- */
    const t = S().transactions[0]; Object.assign(t, { stage: "doas", doasDate: iso(0), price: 5000000, agentName: "Ana Agent" }); delete t.commission;
    await page("sales", "commission");
    check("the three sums say what is to approve, to pay and paid", qa(".office-pay .ch-parts span").map(d => d.textContent).join() === "To approve,Approved, to pay,Paid", text(".office-pay"));
    await openRow('[data-com-open="' + t.id + '"]', "Commission");
    q('[data-payout="' + t.id + '"][data-payout-status="approved"]').click(); await wait(400);
    check("Approve moves it to To pay", /Pay each person/.test(text("[data-next]")) && !!q('[data-payout-status="paid"]'), text("[data-next]"));
    fits("One commission");
    await back();

    /* ---- Listings ---- */
    await page("listings");
    await until(() => q("[data-ls-open]"));
    check("the chips count the listings", /All 3/.test(text(".office-shows")) && /Not on the website 1/.test(text(".office-shows")) && /Sold 1/.test(text(".office-shows")), text(".office-shows"));
    fits("Listings");
    await openRow('[data-ls-open="l3"]', "Listings");
    check("a listing with no price asks for it first", /Add the price/.test(text("[data-next]")), text("[data-next]"));
    fits("One listing");
    S().listings.find(l => l.id === "l3").price = 900000; await back(); await page("listings");
    q('[data-ls-open="l1"]').click(); await wait(400);
    qa('[data-ls-set="reserved"][data-id="l1"]')[0].click(); await wait(400);
    check("Mark as reserved is saved and shown", S().listings.find(l => l.id === "l1").status === "reserved" && /Reserved/.test(text(".office-item .office-tags")), text(".office-item .office-tags"));
    await back();

    /* ---- Pre-selling ---- */
    await page("listings", "presell");
    await until(() => q("[data-ps-open]"));
    q("[data-ps-open]").click(); await wait(400);
    const free = qa("[data-ps-unit]").find(b => { const u = S().presellUnits.find(x => x.id === b.dataset.psUnit); return u && u.status === "available"; });
    check("a project lists its units", qa("[data-ps-unit]").length > 1);
    if (free) { free.click(); await wait(400); check("a free unit can be reserved", !!q("[data-ps-reserve-btn]") && /Free to sell/.test(text("[data-next]")), text("[data-next]")); }
    fits("Pre-selling");

    /* ---- Rentals ---- */
    const P = S().pms;
    P.properties.push({ id: "p9", title: "Casa Isabel", city: "Lipa City", owner_id: "", archived: false, createdAt: 1, updatedAt: 1 });
    P.units.push({ id: "u9", property_id: "p9", unit_number: "A", rent_amount: 14000, status: "occupied", capacity: 1, archived: false, createdAt: 1, updatedAt: 1 }, { id: "u10", property_id: "p9", unit_number: "B", rent_amount: 9000, status: "vacant", capacity: 1, archived: false, createdAt: 1, updatedAt: 1 });
    P.tenants.push({ id: "t9", name: "Ramon Dizon", phone: "09181234567", archived: false });
    P.leases.push({ id: "le9", unit_id: "u9", property_id: "p9", tenant_id: "t9", start: iso(-100), end: iso(260), rent: 14000, rent_type: "monthly", due_day: 1, deposit: 28000, status: "active", archived: false, createdAt: 1, updatedAt: 1 });
    P.payments.push({ id: "pay9", lease_id: "le9", unit_id: "u9", property_id: "p9", tenant_id: "t9", amount: 14000, date: iso(-1), month: iso(-100).slice(0, 7), status: "submitted", method: "GCash", archived: false, createdAt: 1, updatedAt: 1 });
    P.maintenance.push({ id: "m9", title: "Kitchen tap leaks", request: "It drips all night.", source: "tenant", tenant_id: "t9", unit_id: "u9", property_id: "p9", priority: "high", status: "open", date: iso(-2), archived: false });
    await page("listings", "rentals");
    check("the payment a tenant sent is on top", (q("#pms-list .office-rows") || {}).dataset.group === "check" && /Ramon Dizon/.test(text("#pms-list .office-rows")), text("#pms-list .office-rows"));
    fits("Rent");
    await openRow('[data-pms-row="rent"][data-id="le9"]', "Rent");
    check("each unpaid month is a line of its own", qa(".office-item [data-pms-markpaid]").length >= 2, qa(".office-item [data-pms-markpaid]").length);
    fits("One tenant's rent");
    q('[data-pms-confirm="pay9"]').click(); await wait(400);
    check("The money came in opens the payment, filled in", !!q('[data-pms-save="payment"]') && /14,?000/.test((q("#pms-pay-amount") || {}).value || ""), (q("#pms-pay-amount") || {}).value);
    q('[data-pms-save="payment"]').click(); await wait(500);
    check("saving marks it paid", P.payments.find(p => p.id === "pay9").status === "paid", P.payments.find(p => p.id === "pay9").status);
    check("and the tenant moves out of To check", !q('#pms-list [data-group="check"]') && /Collect/.test(text("[data-next]")), text("[data-next]"));
    await back();
    q('.office-show[data-pmtab="homes"]').click(); await wait(400);
    check("units stand under their building", /Casa Isabel/.test(text("#pms-list .office-list")) && !!q('[data-pms-row="homes"][data-id="u10"]'));
    await openRow('[data-pms-row="homes"][data-id="u10"]', "Units and tenants");
    check("an empty unit is offered for listing", !!q('[data-pms-list-unit="u10"]') && /Find a tenant/.test(text("[data-next]")), text("[data-next]"));
    fits("One unit");
    await back();
    q('[data-pms-row="homes"][data-id="u9"]').click(); await wait(400);
    check("a unit that owes leads to its rent", !!q('[data-next] [data-pms-row="rent"][data-id="le9"]'));
    q('[data-next] [data-pms-row="rent"]').click(); await wait(400);
    check("one tap opens that tenant's rent", S().pmsTab === "rent" && /Ramon Dizon/.test(text(".office-item h2")), text(".office-item h2"));
    await back();
    q('.office-show[data-pmtab="repairs"]').click(); await wait(400);
    check("what a tenant asked for stands on top", (q("#pms-list .office-rows") || {}).dataset.group === "asked");
    await openRow('[data-pms-row="repairs"][data-id="m9"]', "Repairs");
    check("the tenant's own words are shown", /It drips all night\./.test(text(".office-quote")));
    q('[data-pms-repair="m9:doing"]').click(); await wait(400);
    check("Someone is on it moves the repair on", P.maintenance.find(m => m.id === "m9").status === "in progress" && !!q('[data-pms-repair="m9:fixed"]'));
    q('[data-pms-repair="m9:fixed"]').click(); await wait(400);
    check("It is fixed opens the form with Completed chosen", (q("#pms-maint-status") || {}).value === "completed");
    q('[data-pms-save="maintenance"]').click(); await wait(500);
    check("and saving closes the repair with today's date", P.maintenance.find(m => m.id === "m9").status === "completed" && !!P.maintenance.find(m => m.id === "m9").completedAt);
    await back();
    q('.office-show[data-pmtab="reports"]').click(); await wait(400);
    check("Reports adds up both buildings", /Casa Isabel/.test(text("#pms-list")) && /How late the rent is/.test(text("#pms-list")));
    fits("Rental reports");
    check("the tables are still there, under More", ["properties", "units", "owners", "tenants", "leases", "payments", "maintenance", "expenses", "documents"].every(x => !!q('.actions-more-menu [data-pmtab="' + x + '"]')));

    /* ---- By developer ---- */
    await page("listings", "developers");
    check("developers first, then agents with no developer", qa("#dev-results .office-rows h2").map(h => h.textContent.replace(/ \d+$/, "")).join() === "Developers,No developer, by agent", text("#dev-results"));
    q('[data-dev-open="d:Camella"]').click(); await wait(400);
    check("a developer shows open, reserved and sold", /Still open0/.test(text(".office-item").replace(/ /g, "")) || /Reserved\s*1/.test(text(".office-item")), text(".office-item"));
    fits("By developer");
    q('#dev-results [data-office-open="listing|l1"]').click(); await wait(500);
    check("a listing opens from there", /Corner home/.test(text(".office-item h2")), text(".office-item h2"));
    await back();

    /* ---- Market ---- */
    await page("listings", "ads");
    check("Market opens on what can be shared", seen(q('[data-mk-open="listing|l1"]')) && !!q('[data-mk-open^="service|"]') && !q('[data-mk-open="listing|l3"]'), text("#content").slice(0, 200));
    fits("Market");
    q('[data-ads-show="ads"]').click(); await wait(300);
    check("no posts yet: it says what to do", /No posts yet/.test(text("#content")) && !!q("[data-ad-pick]"));
    q("[data-ad-pick]").click(); await wait(300);
    q('[data-mk-open="listing|l1"]').click(); await wait(500);
    if (phone) check("a phone shows the post alone, with a way back", !seen(q('[data-mk-open="listing|l1"]')) && seen(q("[data-mk-back]")));
    fits("Making a post");
    q('[data-mk-do="later"]').click(); await wait(600);
    if (phone) { check("a new post opens by itself", seen(q(".office-item")) && !seen(q(".office-list"))); await back(); }
    await openRow("[data-ad-open]", "Posts");
    check("the broker line is already in the words", /Listed by/.test(text(".office-words")), text(".office-words"));
    q("[data-ad-pub]").click(); await wait(400);
    check("I posted it asks for the numbers next", S().ads[0].status === "posted" && !!q("[data-next] [data-ad-perf]"), text("[data-next]"));
    fits("Posts");
    const n = S().ads.length; window.confirm = () => false; q("[data-ad-del]").click(); await wait(200);
    check("Delete asks first", S().ads.length === n);
    window.confirm = () => true;

    check("no script error on any of these pages", !errors.length, errors.join(" || "));
  } catch (e) { check("the test ran to the end", false, (e && e.stack || e) + ""); }
  window.__msOk = window.__msChecks.every(c => c.ok);
  window.__msDone = true;
})();
