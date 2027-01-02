"use strict";
/* What was corrected on 31 Dec 2026, when every button and every flow of the back office was walked:
   an appraisal uses its own property and never the investment check that happens to be open, a signed
   one is locked, typing a cost keeps the rent, a box that asks to type a word lets the button work
   only then, units made from an investment check stay hidden until the License to Sell is written, a
   home without a price says so, an ad's words hold no page code, and minus amounts and months read
   like words. Runs at computer and phone width. The sums are in tests/every_button_fixes_node.js. */
window.__msChecks = [];
window.__msDone = false;
const check = (name, ok, detail = "") => window.__msChecks.push({ name, ok: !!ok, detail: String(detail).slice(0, 400) });
const wait = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, tries = 60) { for (let i = 0; i < tries; i++) { if (fn()) return true; await wait(100); } return !!fn(); }
const q = s => document.querySelector(s);
const qa = s => Array.from(document.querySelectorAll(s));
const seen = el => !!el && el.getClientRects().length > 0;
const errors = [];
window.addEventListener("error", e => { if (e && e.error) errors.push(String(e.error.stack || e.message).slice(0, 300)); });
const S = () => window.__ESREALTY_TEST_HELPERS.getState();
const text = () => (q("#content").innerText || "").replace(/\s+/g, " ");
const set = (el, v) => { if (typeof el === "string") el = q(el); if (el.type === "checkbox") el.checked = !!v; else el.value = v; el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); };
const role = async r => { set("#user-role-select", r); await wait(600); };
const go = async v => { window.__ESREALTY_GO(v); await wait(600); };
const step = async s => { q('#content [data-atab="' + s + '"]').click(); await wait(400); };
// The button of the pop-up on top, pressed the way a person can: only when it is not greyed out.
const box = () => qa(".modal-overlay").filter(seen).pop();
const press = async id => { const b = q(id); const can = seen(b) && !b.disabled; if (can) b.click(); await wait(500); return can; };

(async () => {
  try {
    location.hash = "#/home";
    await until(() => q("#auth-test"));
    localStorage.removeItem("esrealty_v1"); localStorage.removeItem("esrealty_user");
    window.print = () => { window.__printed = (q("#print-root") || {}).textContent || ""; };
    q("#auth-role").value = "super-admin";
    q("#auth-test").click();
    await until(() => q("#content") && q("#content").children.length > 0);
    await wait(500);

    // 1. An appraisal next to an open investment check of another property.
    await go("portfolio"); q('[data-ptab="assets"]').click(); await wait(400);
    const deal = qa("[data-open-deal]").find(x => /Tagaytay/.test(x.textContent)); deal.click(); await wait(800);
    const other = Number((S().current.property || {}).lotArea);
    await go("appraisal");
    const fresh = q("#ap-reset"); if (seen(fresh)) { fresh.click(); await wait(400); }
    set("#ap-name", "House in Sabang");
    await step("details");
    set('[data-ap-pd="propertyType"]', "House & Lot"); await wait(300);
    check("a new appraisal starts without the lot of the open investment check", other > 0 && q('[data-ap-pd="lotArea"]').value === "", other + " / " + q('[data-ap-pd="lotArea"]').value);
    check("road and floods are lists the sums can read", q('[data-ap-pd="roadType"]').tagName === "SELECT" && q('[data-ap-pd="floodRisk"]').tagName === "SELECT");
    set('[data-ap-pd="lotArea"]', "200");
    await step("comps");
    for (const price of ["5200000", "5600000"]) {
      q("#ap-add-comp").click(); await wait(300);
      const card = qa("#content [data-comp]").pop(); card.open = true;
      set(card.querySelector('[data-c="address"]'), "Home " + price); set(card.querySelector('[data-c="price"]'), price); set(card.querySelector('[data-c="lotArea"]'), "200"); set(card.querySelector('[data-c="floorArea"]'), "110");
    }
    check("a new home to compare is of the same kind", S().appraisal.comparables.every(c => c.propertyType === "House & Lot"), S().appraisal.comparables.map(c => c.propertyType).join());
    q("#ap-add-comp").click(); await wait(300);
    await step("approaches");
    const wayText = k => (q('[data-way="' + k + '"]').innerText || "").replace(/\s+/g, " ");
    check("the value is for its own 200 sqm, and the home without a price counts for nothing", /₱5,400,000/.test(wayText("sales")), wayText("sales").slice(-200));
    check("the cost way asks for the floor area first", !!q('[data-cost-need="floor"]'));
    set("#apc-bldg", "120"); await wait(200);
    check("then for the price of bare land, because the homes nearby had houses", !!q('[data-cost-need="land"]') && /No figure yet/.test(q('[data-way-value="cost"]').innerText));
    set("#api-use", true); await wait(400);
    set("#api-gpi", "300000"); set("#api-cap", "6"); set("#api-vac", "5"); set("#api-opex", "25"); await wait(200);
    check("the empty months and the costs are shown with their share", /5% off/.test(wayText("income")) && /25% off/.test(wayText("income")), wayText("income").slice(-300));
    set("#api-use", false); await wait(400);
    set("#apc-land", "15000"); await wait(200);
    check("the figure under the cost way follows what is typed", /₱6,300,000/.test(q('[data-way-value="cost"]').innerText), q('[data-way-value="cost"]').innerText);
    const inc = S().appraisal.income;
    check("typing a cost keeps the rent, the empty months and the costs", inc.gpi === 300000 && inc.vacancyPct === 5 && inc.opexPct === 25 && inc.capRate === 6, JSON.stringify(inc));
    await step("reconcile");
    set("#ap-final", "5500000"); q("#ap-confirm").click(); await wait(500);
    await step("report");
    q("#ap-preview").click(); await wait(300);
    const page = String(window.__printed || "").replace(/\s+/g, " ");
    check("the printed report has no score nobody typed", /House in Sabang/.test(page) && /200 sqm/.test(page) && !/\/100|commercial momentum|population score/i.test(page), page.slice(0, 200));
    // The empty home has to go before it can be signed off as finished work; signing asks for the licence.
    set("#apc-name", "Ana Reyes"); set("#apc-prc", "0012345"); set("#apc-ptr", "998877"); await wait(100);
    q("#ap-status-cert").click(); await wait(500);
    const open = () => qa(".appr-body input, .appr-body select, .appr-body textarea").filter(x => !x.disabled).length;
    await step("details");
    check("a signed appraisal cannot be changed", !!q("[data-appr-signed]") && open() === 0, open());
    window.__msOwnConfirm = true; // from here this test answers the pop-ups itself
    q("#ap-reopen").click(); await wait(300); await press("#cx-ok");
    check("it can be opened again, and then needs a new signature", !q("[data-appr-signed]") && open() > 5 && S().appraisal.status !== "Certified", S().appraisal.status);
    set('[data-ap-pd="propertyType"]', "Condominium Unit"); await wait(300);
    check("a condo is asked for its floor area, not for a road front", /Floor area of the unit/.test(text()) && !q('[data-ap-pd="frontage"]'));

    // 2. A box that asks to type a word. The button must stay off until then, and work after it.
    await go("settings");
    const copy = { meta: { exportedAt: "2026-12-30T04:00:00Z" }, workspace: Object.assign({}, S(), { wizardStep: 4 }) };
    const give = async t => { const dt = new DataTransfer(); dt.items.add(new File([t], "copy.json", { type: "application/json" })); const f = q("#st-restore-file"); f.files = dt.files; f.dispatchEvent(new Event("change", { bubbles: true })); await wait(700); };
    await give(JSON.stringify(copy));
    check("putting a copy back says what comes back and from which day", !!box() && /Put this copy back/.test(box().innerText) && /Dec 30, 2026/.test(box().innerText), box() ? box().innerText : "no box");
    check("the question in the pop-up is large enough to read", parseFloat(getComputedStyle(q("#cx-modal .cx-msg")).fontSize) >= 16, getComputedStyle(q("#cx-modal .cx-msg")).fontSize);
    const early = q("#cx-ok").disabled;
    set("#cx-type", "RESTORE"); await wait(150);
    const pressed = await press("#cx-ok");
    check("the button works once the word is typed, not before", early && pressed && !box() && S().wizardStep === 4, [early, pressed, S().wizardStep].join());

    // 3. Units made from an investment check.
    await go("portfolio"); q('[data-ptab="assets"]').click(); await wait(400);
    qa("[data-open-deal]").find(x => /Tagaytay/.test(x.textContent)).click(); await wait(800);
    q('[data-dtab="feasibility"]').click(); await wait(700);
    const slide = async (id, v) => { set("#" + id + "-num", v); await wait(200); };
    await slide("fz-lotW", 6); await slide("fz-setS", 2); await slide("fz-uw", 8);
    check("a unit wider than the lot is said as that, not as a loss", /No unit fits the lot yet/.test(q("#fz-verdict").textContent) && /wider than the room/.test(q("#fz-warnbox").textContent), q("#fz-verdict").textContent);
    await slide("fz-lotW", 50);
    q("#fz-push").click(); await wait(900);
    const made = (S().presellProjects || []).find(p => /^psp-fz/.test(p.id));
    check("the new project waits for its License to Sell", !!made && made.status === "draft" && /Buyers and agents do not see this project yet/.test(text()), made ? made.status : "none");
    made.lts_no = "LTS-2026-1"; await go("dashboard"); await go("presell");
    q("[data-ps-sell-project]").click(); await wait(500);
    check("with the number written it can be put on sale", made.status === "active" || S().presellProjects.find(p => p.id === made.id).status === "active");

    // 4. A listing without a price, and an ad for a home for rent.
    S().listings = [{ id: "eb-1", ref: "LST-EB1", title: "House in Sabang", propertyType: "house-and-lot", dealType: "sale", status: "available", isPublished: true, city: "Lipa", province: "Batangas", barangay: "Sabang", price: 0, rent: 0, lotArea: 200, floorArea: 120, photos: [], createdAt: new Date().toISOString() }];
    const l = S().listings[0];
    await role("buyer"); await go("listings");
    check("a buyer reads Ask for the price, and one name for saving a home", /Ask for the price/.test(text()) && !/Save for later/.test(text()) && seen(q('[aria-label="Save to my list"]')));
    await role("super-admin");
    l.dealType = "rent"; l.rent = 25000;
    await go("listings"); q('[data-ls-open="' + l.id + '"]').click(); await wait(500);
    let copied = ""; navigator.clipboard.writeText = x => { copied = String(x); return Promise.resolve(); };
    qa('[data-ls-ad-copy="' + l.id + '"]').pop().click(); await wait(400);
    check("the copied post has the rent in words and no page code", /₱25,000 a month/.test(copied) && !/[<>]|&amp;/.test(copied), copied);
    check("staff read the rent of a home as a month", /₱25,000 a month/.test(text()), text().slice(0, 300));

    // 4b. Copied posts: the broker who handles the listing and the licence are in each one, and pre-selling waits for its License to Sell.
    const H = window.__ESREALTY_TEST_HELPERS, post = async kind => { copied = ""; qa("[" + kind + '="' + l.id + '"]').pop().click(); await wait(300); return copied; };
    const showHome = async more => { Object.assign(l, more); await go("listings"); const b = q('[data-ls-open="' + l.id + '"]'); if (seen(b)) { b.click(); await wait(500); } };
    await showHome({ createdBy: "demo-approved-1", createdByName: "Ana Lopez" }); // an agent whose broker is Marco Villanueva
    const names = /Listed by .*Marco Villanueva.*Licensed Real Estate Broker \(PRC 0012345\).*Salesperson Ana Lopez/;
    const plain = await post("data-ls-ad-copy"), market = await post("data-ls-mktcopy");
    check("both kinds of post name the listing's broker, the licence and the agent", names.test(plain) && names.test(market), plain + " || " + market);
    check("the Marketplace post links to the listing and says it is for rent", market.indexOf("/listing/" + l.id) > 0 && /#ForRent/.test(market) && !/\n\n/.test(market), market);
    l.isPublished = false;
    check("a listing that is not on the website has no link in its post", H.listingMarketCopy(l).indexOf("/listing/") < 0 && names.test(H.listingMarketCopy(l)), H.listingMarketCopy(l));
    await showHome({ isPublished: true, dealType: "sale", price: 4000000, status: "pre-selling", licenseToSell: "", licenseToSellUntil: "", developer: "Vista Homes", barangay: "Marawoy", adApprovalNo: "AD-2026-77", turnoverDate: "2099-06-30" });
    const share = () => { const d = q('[data-fold="ls-share"]'); d.open = true; return d; };
    check("pre-selling without a License to Sell cannot be copied, and says why", !share().querySelector("[data-ls-ad-copy],[data-ls-mktcopy]") && /needs a License to Sell that is still good/.test(share().textContent), share().textContent);
    await showHome({ licenseToSell: "LTS-9", licenseToSellUntil: "2026-01-31" });
    check("one that has ended does not count", /a License to Sell that is still good/.test(share().textContent), share().textContent);
    S().ads = [{ id: "ad-eb", listingId: l.id, listingTitle: l.title, channel: "fb", caption: "New homes", status: "draft", createdAt: new Date().toISOString() }];
    S().lsTab = "ads"; await go("listings"); copied = "";
    q('[data-ads-show="ads"]').click(); await wait(200); q('[data-ad-copy="ad-eb"]').click(); await wait(200); q('[data-ad-pub="ad-eb"]').click(); await wait(300);
    check("nor can an ad for it be copied or marked as posted", copied === "" && S().ads[0].status === "draft" && /a License to Sell that is still good/.test(q("#toasts").textContent), copied + " " + S().ads[0].status);
    S().ads = []; S().lsTab = "catalog";
    await showHome({ licenseToSellUntil: "2099-12-31" });
    const presell = await post("data-ls-mktcopy");
    check("with a good License to Sell the post carries its number", /DHSUD License-to-Sell LTS-9 · Ad approval AD-2026-77 · Developer Vista Homes · Completion 2099-06-30\. Pre-selling shown for information only/.test(presell) && names.test(presell), presell);

    // 5. The cash plan writes months as words.
    await go("portfolio"); q('[data-ptab="cashflow"]').click(); await wait(500);
    const months = qa("#content table.data tr td:first-child").map(x => x.textContent.trim()).filter(Boolean);
    check("months are words, and no minus stands after the peso sign", !months.some(m => /^\d{4}-\d{2}$/.test(m)) && !/₱-/.test(text()), months.join());
    check("nothing is wider than the screen", document.documentElement.scrollWidth <= window.innerWidth + 1, document.documentElement.scrollWidth);
    check("no page error on the way", errors.length === 0, errors.join(" | "));
  } catch (e) {
    check("the walk reached its end", false, String(e && e.stack || e).slice(0, 400));
  }
  window.__msOk = window.__msChecks.every(c => c.ok);
  window.__msDone = true;
})();
