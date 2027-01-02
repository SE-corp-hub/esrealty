"use strict";
/* The board on Today, the Results page, Commission and the rental reports with a year of records, in
   the browser: the figures and the map answer to the switches, each mark says its value, nothing runs
   past its card, one main button a page, print, and an empty office. Computer and phone width. */
window.__msChecks = [];
window.__msDone = false;
const check = (name, ok, detail = "") => window.__msChecks.push({ name, ok: !!ok, detail: String(detail) });
const wait = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, tries = 60) { for (let i = 0; i < tries; i++) { if (fn()) return true; await wait(100); } return !!fn(); }
const q = s => document.querySelector(s);
const qa = s => Array.from(document.querySelectorAll(s));
// What is inside a closed fold has a place on the page in some browsers, but nobody sees it.
const folded = el => { const d = el.closest("details:not([open])"); return !!d && !(el.closest("summary") && el.closest("summary").parentElement === d && !(d.parentElement && d.parentElement.closest("details:not([open])"))); };
const seen = el => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden" && !folded(el);
const text = s => { const e = q(s); return e ? e.textContent.replace(/\s+/g, " ").trim() : ""; };
const errors = [];
window.addEventListener("error", e => { if (e && e.error) errors.push(String(e.error.stack || e.message).slice(0, 300)); });
const role = async r => { const s = q("#user-role-select"); s.value = r; s.dispatchEvent(new Event("change", { bubbles: true })); await wait(400); };
const go = async (area, page) => { q('#office-nav [data-office-go="' + area + '"]').click(); await wait(250); if (page) { q('.office-page[data-office-go="' + page + '"]').click(); await wait(300); } };
const pesos = n => "₱" + Math.round(n).toLocaleString("en-US");
const tile = name => { const t = qa(".deck .office-figure").find(x => x.querySelector("span").textContent.indexOf(name) >= 0); return t ? t.querySelector("b").textContent : ""; };

function yearOfRecords() {
  const S = window.__ESREALTY_TEST_HELPERS.getState(), now = new Date(), two = n => String(n).padStart(2, "0");
  // The first of each month, so that no day is still to come.
  const at = m => new Date(now.getFullYear(), now.getMonth() - m, 1, 0, 30), day = m => { const d = at(m); return d.getFullYear() + "-" + two(d.getMonth() + 1) + "-01"; };
  const towns = ["Lipa City", "Bauan", "Nasugbu", "Batangas City"];
  S.listings = [0, 1, 2, 3, 4, 5].map(i => ({ id: "b-l" + i, ref: "SEA-" + i, title: "House " + i, propertyType: i % 2 ? "lot-only" : "house-and-lot", dealType: "sale", status: i === 5 ? "sold" : i === 4 ? "reserved" : "available", isPublished: true, city: i === 3 ? "Calamba" : towns[i % 3], province: i === 3 ? "Laguna" : "Batangas", price: 1000000 * (i + 1), photos: [], createdAt: at(i).toISOString(), updatedAt: at(0).toISOString() }));
  S.listingStats = { "b-l0": { views: 40, inquiries: 2 }, "b-l1": { views: 10, inquiries: 0 } };
  S.leads = []; S.transactions = []; S.portalInquiries = [];
  for (let m = 0; m < 12; m++) for (let j = 0; j <= m % 3; j++) S.leads.push({ id: "b-x" + m + j, ref: "LD-" + m + j, name: "Lead " + m + j, createdAt: at(m).toISOString(), updatedAt: at(m).toISOString(), type: "buyer", status: m > 2 ? (j ? "lost" : "closed") : "contacted", lostReason: "price", source: j ? "facebook" : "referral", listingId: "b-l" + j, phone: "09171234567", activity: [] });
  for (let m = 0; m < 4; m++) S.transactions.push({ id: "b-t" + m, ref: "TX-" + m, title: "House " + m, listingId: "b-l" + m, price: 1000000 * (m + 1), stage: m % 2 ? "done" : "doas", doasDate: day(m), buyerName: "Buyer " + m, sellerName: "Seller", agentName: "Ana Cruz", checklist: [], createdAt: at(m + 1).toISOString(), updatedAt: at(m).toISOString() });
  S.transactions.push({ id: "b-t9", ref: "TX-9", title: "House 9", listingId: "b-l1", price: 5000000, stage: "cts", buyerName: "Buyer 9", sellerName: "Seller", agentName: "Ana Cruz", checklist: [], createdAt: at(1).toISOString(), updatedAt: at(0).toISOString() });
  S.commission.payouts = [{ transactionId: "b-t1", status: "approved" }, { transactionId: "b-t2", status: "paid" }, { transactionId: "b-t3", status: "paid" }];
  const P = S.pms; P.payments = P.payments.slice(0, 1).map(p => Object.assign(p, { date: day(0), month: day(0).slice(0, 7), amount: 28000, status: "paid" }));
  return S;
}
// Nothing on the page may run past its card, be under 14 px, or be a target under 44 px.
function fits() {
  const bad = [], wide = document.documentElement.scrollWidth - innerWidth; if (wide > 1) bad.push("page " + wide);
  qa("#content .deck, #content .ch").filter(seen).forEach(card => { const c = card.getBoundingClientRect(); card.querySelectorAll("*").forEach(e => { if (e.closest("svg") || !seen(e) || e.closest(".table-wrap")) return; const r = e.getBoundingClientRect(); if (r.right > c.right + 1 || r.left < c.left - 1) bad.push(e.className + " " + e.textContent.slice(0, 20)); if ([...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 14) bad.push("small " + e.textContent.slice(0, 20)); }); });
  qa("#content .deck button, #content .deck a, #content .deck summary, #content .ch button, #content .ch summary, #content .bd-filters button").filter(seen).forEach(b => { if (b.getBoundingClientRect().height < 43.5) bad.push("low " + b.textContent.slice(0, 20)); });
  return bad;
}

(async () => {
  try {
    location.hash = "#/home";
    window.confirm = () => true;
    let printed = ""; window.print = () => { const p = q("#board-print"); printed = p ? p.innerHTML : ""; window.dispatchEvent(new Event("afterprint")); };
    await until(() => q("#auth-test"));
    ["esrealty_v1", "esrealty_user"].forEach(k => localStorage.removeItem(k));
    q("#auth-role").value = "super-admin"; q("#auth-test").click();
    await until(() => q(".office-today.is-board"));
    check("the board arrives once", !!q(".office-today.is-arriving"));
    const S = yearOfRecords();
    await go("leads"); await go("today");
    check("and not again when the page is opened a second time", !q(".office-today.is-arriving"));

    /* ---- Today ---- */
    const sale = m => S.transactions.find(t => t.id === "b-t" + m).price;
    check("this month: leads, what was sold, rent", tile("New leads") === "1" && tile("closed") === pesos(sale(0)) && tile("Rent") === "₱28,000", text(".deck-vitals"));
    check("homes that are listed, without the sold one", tile("Listed now") === "5", tile("Listed now"));
    q('[data-board-span="quarter"]').click(); await wait(200);
    check("three months: the figures follow the switch", tile("New leads") === "6" && tile("closed") === pesos(sale(0) + sale(1) + sale(2)) && q('[data-board-span="quarter"]').getAttribute("aria-pressed") === "true", text(".deck-vitals"));
    q('[data-board-span="month"]').click(); await wait(200);
    check("the map: homes by town, and what is not on it", /4 listed in 3 towns of Batangas\. 1 outside Batangas\./.test(text(".deck-say")) && qa(".deck .hm-beams > g").length === 3, text(".deck-say"));
    q('[data-board-map="sales"]').click(); await wait(200);
    check("the map changes to the sales", /4 sales in 3 towns/.test(text(".deck-say")) && q('[data-board-map="sales"]').getAttribute("aria-pressed") === "true", text(".deck-say"));
    check("one main button, and it opens the first thing to do", qa("#content .btn-primary").filter(seen).length === 1 && q(".deck-next .btn-primary") && q(".deck-next b").textContent === q(".office-task b").textContent, text(".deck-next"));
    check("the charts: money, sales, leads, units", qa(".bd-cards .ch").map(c => c.dataset.ch).join() === "money,road,steps,units", qa(".bd-cards .ch").map(c => c.dataset.ch).join());
    const col = q('.ch[data-ch="money"] .is-now'), box = col.getBoundingClientRect();
    col.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, clientX: box.left + 5, clientY: box.top + 5 }));
    check("a column says its month and its amounts", seen(q(".ch-tip.is-on")) && /Rent collected₱28,000/.test(text(".ch-tip")), text(".ch-tip"));
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    check("Escape closes it", !q(".ch-tip.is-on"));
    const sum = q('.ch[data-ch="money"] details'); sum.open = true;
    check("the same numbers as a table, twelve months", sum.querySelectorAll("tbody tr").length === 12 && /₱28,000/.test(sum.querySelector("tbody tr").textContent), sum.textContent.slice(0, 100));
    let bad = fits(); check("Today fits, night look", !bad.length, bad.slice(0, 4).join(" | "));
    q("[data-board-look]").click(); await wait(200);
    check("the bright look", q(".deck").dataset.look === "bright" && /Night look/.test(text(".deck-look")));
    q("#theme-toggle").click(); await go("leads"); await go("today");
    check("the dark theme takes the night look by itself", q(".deck").dataset.look === "night" && !q("[data-board-look]"));
    q("#theme-toggle").click(); await go("leads"); await go("today"); q("[data-board-look]").click(); await wait(100);
    const jump = q('[data-board-jump="today"]'); if (jump) { jump.click(); await wait(700); const top = q('.office-group[data-level="today"]').getBoundingClientRect().top; check("a part of the bar goes to its list", top > 0 && top < innerHeight - 40, top); }

    /* ---- Results ---- */
    q('.bd-cards [data-office-open="page|results"]').click(); await wait(400);
    check("Results opens on Sales", q(".bd-cards").dataset.sheet === "sales" && /4 sales closed, 1 more on the way/.test(text("[data-result]")) && /1 sale on the way, worth ₱5,000,000/.test(text('[data-ch="road"]')), text(".office-results").slice(0, 300));
    check("commission still to go out", new RegExp(pesos((sale(0) + sale(1)) * 0.03).replace(/[₱,]/g, ".") + " of commission is still to go out").test(text('[data-ch="payouts"]')), text('[data-ch="payouts"]'));
    bad = fits(); check("Sales fits", !bad.length, bad.slice(0, 4).join(" | "));
    for (const [id, has] of [["leads", "newLeads,steps,sources,lost"], ["listings", "where,kinds,looks"], ["rentals", "units,rent"]]) {
      q('[data-board-sheet="' + id + '"]').click(); await wait(250);
      const got = qa(".bd-cards .ch").map(c => c.dataset.ch).join(); bad = fits();
      if (id === "listings") check("homes by kind, in the words of the listing form", /House & Lot3₱9,000,000 in all/.test(text('[data-ch="kinds"]')) && /Lot Only2/.test(text('[data-ch="kinds"]')), text('[data-ch="kinds"]'));
      check("Results, " + id + ": its charts, and they fit", got.indexOf(has) === 0 && !bad.length, got + " " + bad.slice(0, 4).join(" | "));
    }
    q('[data-board-sheet="sales"]').click(); await wait(200); q("[data-board-print]").click();
    check("Print has the title, the charts and their numbers open", /<h1>Sales<\/h1>/.test(printed) && (printed.match(/<details class="ch-table" open/g) || []).length >= 2 && !q("#board-print"), printed.slice(0, 200));

    /* ---- Commission and the rental reports ---- */
    await go("sales", "commission");
    check("Commission: to approve, to pay and paid in one bar", qa(".office-pay .ch-split i").length === 3 && new RegExp(pesos(sale(0) * 0.03) + "1 sale").test(text(".office-pay")), text(".office-pay"));
    check("Commission by month", /of commission in 12 months/.test(text('[data-ch="earned"]')), text('[data-ch="earned"]').slice(0, 100));
    q('[data-ch="earned"]').closest("details").open = true; await wait(100);
    bad = fits(); check("Commission fits, with its months open", !bad.length, bad.slice(0, 4).join(" | "));
    await go("listings", "rentals"); q('[data-pmtab="reports"]').click(); await wait(300);
    check("Rentals, Reports: the units, the rent, what is left", /Your unit has a tenant/.test(text('[data-ch="units"]')) && !!q('[data-ch="rent"]') && !!q('[data-ch="left"]') && /How late the rent is/.test(text("#pms-list")) && !/Open Rentals/.test(text("#pms-list")), text("#pms-list").slice(0, 200));
    bad = fits(); check("the rental reports fit", !bad.length, bad.slice(0, 4).join(" | "));

    /* ---- the other users, and an office with nothing in it ---- */
    await role("broker"); await go("today");
    check("a broker has the same board", !!q(".deck .hm") && !!tile("Commission"));
    await role("agent"); await go("today");
    check("an agent sees no commission and no rent", !!q(".deck") && !/ommission|Rent collected|Rentals/.test(text(".office-today")), text(".deck-vitals"));
    S.leads = []; S.transactions = []; S.listings = []; S.portalInquiries = []; S.compliance = []; await go("leads"); await go("today");
    check("an empty office is offered a first step, without empty charts", /Add your first listing/.test(text(".deck-next")) && !q(".bd-cards") && /Nothing yet/.test(text(".deck-vitals")) && qa("#content .btn-primary").filter(seen).length === 1, text(".office-today").slice(0, 300));
    q('.deck-next [data-office-add="listing"]').click(); await wait(400);
    check("and its button opens the form", qa(".modal-overlay").some(seen));
    check("no script errors", !errors.length, errors.slice(0, 3).join(" || "));
  } catch (e) {
    check("runner", false, e && e.stack ? e.stack : String(e));
  }
  window.__msOk = window.__msChecks.every(c => c.ok);
  window.__msDone = true;
})();
