"use strict";
/* The pages of the people the office serves: buyer, seller, tenant and owner. Each has a short
   menu, opens on the page that is theirs, and says the first thing to know or do. A customer reads
   a listing in plain words and asks about it. Runs at computer and phone width. The words are in
   office_home_node; the amounts in pms_phone, pms_charges and pms_selfservice. */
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
const text = s => ((q(s) || {}).textContent || "").replace(/\s+/g, " ");
const role = async (r, first) => { const s = q("#user-role-select"); s.value = r; s.dispatchEvent(new Event("change", { bubbles: true })); await wait(500); await go(first); };
const go = async id => { q('#office-nav [data-office-go="' + id + '"]').click(); await wait(500); };
/* What every one of these pages must keep. */
function fits(where) {
  const inMap = e => e.closest(".leaflet-container, svg");
  const small = qa("#content *").filter(e => seen(e) && !inMap(e) && Array.from(e.childNodes).some(n => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 14);
  const low = qa("#content button, #content a.btn, #content select, #content input:not([type=checkbox]):not([type=file])").filter(e => seen(e) && !inMap(e) && e.getBoundingClientRect().height < 43.5);
  const filled = qa("#content .btn-primary").filter(seen);
  check(where + ": nothing under 14px, no target under 44px, at most one filled button, no sideways scroll", !small.length && !low.length && filled.length <= 1 && document.documentElement.scrollWidth <= innerWidth + 1,
    [small.length && "small: " + small[0].textContent.slice(0, 30), low.length && "low: " + low[0].outerHTML.slice(0, 80), filled.length > 1 && filled.map(b => b.textContent.trim()).join("|"), document.documentElement.scrollWidth].filter(Boolean).join(" / "));
}
/* The menu of each of them: these pages, in this order. On a phone up to five fit in the bar at the foot. */
function menu(who, names) {
  const have = qa("#office-nav [data-office-go]").map(b => (b.querySelector("span") || b).textContent.trim());
  check(who + ": the menu is short", have.join() === names.join(), have.join());
  if (phone) check(who + ": the bar at the foot of the phone shows", seen(q("#tabbar")) && qa("#tabbar button").filter(seen).length >= 2);
}

(async () => {
  try {
    location.hash = "#/home";
    window.confirm = () => true;
    await until(() => q("#auth-test"));
    ["esrealty_v1", "esrealty_user"].forEach(k => localStorage.removeItem(k));
    q("#auth-role").value = "buyer"; q("#auth-test").click();
    await until(() => q("#office-nav [data-office-go]"));
    await wait(500);

    /* ---- A buyer ---- */
    menu("buyer", ["My list", "Homes and lots", "Pre-selling", "Loan calculator", "My account"]);
    check("buyer: signing in opens their own list", /My list/.test(text("#content h1")), text("#content h1"));
    const base = { propertyType: "house-and-lot", dealType: "sale", status: "available", isPublished: true, city: "Lipa City", province: "Batangas", barangay: "Sabang", createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    const photo = new URL("assets/listings/listing-1.jpg", location.href).href;
    S().listings = [Object.assign({}, base, { id: "l1", ref: "SE-0012", title: "Corner home near the school", price: 5000000, lotArea: 150, floorArea: 110, bedrooms: 3, bathrooms: 2, titleNo: "T-1234", taxDecNo: "TD-777", notes: "Owner will take less", photos: [photo] }),
      Object.assign({}, base, { id: "l2", ref: "SE-0013", title: "Quiet lot", propertyType: "lot-only", price: 2000000, lotArea: 300, photos: [] })];
    await go("listings");
    await until(() => q('[data-ls-open="l1"]'));
    check("buyer: the page is called Homes and lots", /Homes and lots/.test(text("#content h1")), text("#content h1"));
    check("buyer: no staff parts on it", !q('[data-ls-tab]') && !q("#content .actions-more") && !q("[data-ls-new]"));
    check("buyer: a card says bedrooms and bathrooms in words", /3 bedrooms/.test(text('[data-ls-open="l1"]')) && /2 bathrooms/.test(text('[data-ls-open="l1"]')), text('[data-ls-open="l1"]'));
    fits("Homes and lots");
    q('[data-ls-open="l1"]').click(); await wait(500);
    const page = text("#content");
    check("buyer: a listing shows its name, place, price and facts", /Corner home near the school/.test(page) && /Sabang, Lipa City, Batangas/.test(page) && /5,000,000/.test(text(".office-price")) && /150 sqm/.test(page) && /SE-0012/.test(page), page.slice(0, 200));
    check("buyer: the title number, tax number and office notes stay in the office", !/T-1234|TD-777|Owner will take less/.test(q("#content").innerHTML));
    check("buyer: facts nobody filled in are left out", !/Parking|Association dues|Video/.test(text("#content .office-facts")), text("#content .office-facts"));
    fits("One listing");
    const save = q('#content [data-ls-fav="l1"]'); save.click(); await wait(400);
    check("buyer: Save to my list turns into Take out", /Take out of my list/.test(text('#content [data-ls-fav="l1"]')) && q('#content [data-ls-fav="l1"]').getAttribute("aria-pressed") === "true", text('#content [data-ls-fav="l1"]'));
    q("[data-ls-ask]").click(); await wait(700);
    const box = q("#ls-inq").getBoundingClientRect();
    check("buyer: Ask about it goes to the question form", box.top < innerHeight && box.bottom > 0, Math.round(box.top));
    const toastText = () => qa(".toast").map(t => t.textContent).join(" | ");
    q("#lq-name").value = ""; q("[data-ls-inquire]").click(); await wait(250);
    check("buyer: an empty form says what is missing", /name and mobile number/.test(toastText()), toastText());
    q("#lq-name").value = "Ben Buyer"; q("#lq-phone").value = "0917 000 0001"; q("[data-ls-inquire]").click(); await wait(250);
    check("buyer: the box about their details must be ticked", /Tick the box/.test(toastText()), toastText());
    q("#lq-consent").click(); q("[data-ls-inquire]").click(); await wait(400);
    check("buyer: the demo says the question was not sent", /Demo only/.test(toastText()), toastText());
    q("[data-ls-back]").click(); await wait(400);
    check("buyer: Back goes to the homes and lots", !!q('[data-ls-open="l2"]') && !q("#ls-inq"));
    await go("mine");
    check("buyer: the saved home is on their list", /Corner home near the school/.test(text('[data-home="saved"]')), text("#content").slice(0, 200));
    fits("My list");
    q('[data-home="saved"] [data-office-open]').click(); await wait(500);
    check("buyer: a tap on it opens that listing", /Corner home near the school/.test(text("#content h2")), text("#content h2"));
    await go("presell"); fits("Pre-selling");
    check("buyer: no buyer names on pre-selling", !/Reserved by|client_email/i.test(q("#content").innerHTML));
    await go("loan"); fits("Loan calculator");
    await go("account"); fits("My account");

    /* ---- A seller ---- */
    await role("seller", "mine");
    menu("seller", ["My list", "Homes and lots", "Pre-selling", "Loan calculator", "My account"]);
    check("seller: the first box asks about selling", /sell or rent out/.test(text('[data-home="sell"]')) || /sell or rent out/.test(text("#content")), text("#content").slice(0, 160));
    fits("Seller's list");

    /* ---- A tenant ---- */
    await role("tenant", "rentals");
    menu("tenant", ["My rent", "My account"]);
    check("tenant: the first box says the rent in words", /You owe|is due on|is paid|starts on/.test(text('[data-home="rent"] b')), text('[data-home="rent"]'));
    check("tenant: they can send a receipt and ask for a repair", !!q('[data-home="rent"] [data-pms-sendpay]') && /repair/i.test(text('[data-home="rent"] .office-buttons')), text('[data-home="rent"] .office-buttons'));
    check("tenant: nothing of the other tenants or the owner", !/Reports|Expenses|Payouts/.test(text("#content")));
    fits("My rent");
    q('[data-home="rent"] [data-pms-sendpay]').click(); await wait(400);
    check("tenant: the receipt form opens", seen(q("#pms-tenant-pay #pms-tp-amount")));
    q("#pms-tenant-pay .modal-head button").click(); await wait(300);
    check("tenant: and closes", !q("#pms-tenant-pay"));

    /* ---- An owner ---- */
    await role("owner", "rentals");
    menu("owner", ["My rentals", "My account"]);
    check("owner: one sentence says how it stands", /came in this month|No rent came in/.test(text("#content .hero p")), text("#content .hero p"));
    check("owner: four figures", qa("#content .office-sums > div").length === 4);
    check("owner: the tenants are listed", qa('[data-home="tenants"] li').length > 0);
    fits("My rentals");
    const fold = q('details[data-fold="own-payments"]');
    fold.querySelector("summary").click(); await wait(200);
    check("owner: a fold opens to its rows", fold.open && qa('[data-home="payments"] li').some(seen));
    fits("My rentals, payments open");

    check("no script error on any of these pages", !errors.length, errors.join(" || "));
  } catch (e) { check("the test ran to the end", false, (e && e.stack || e) + ""); }
  window.__msOk = window.__msChecks.every(c => c.ok);
  window.__msDone = true;
})();
