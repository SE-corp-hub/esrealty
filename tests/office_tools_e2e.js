"use strict";
/* The Tools and Office pages of the back office: the Investment check from an empty start to the
   result, the Value Guide, and every other page of the two areas. Runs at computer and phone width.
   The rules and words are in office_tools_node; Market search, Appraisal, People and the change log
   have their own tests. */
window.__msChecks = [];
window.__msDone = false;
const check = (name, ok, detail = "") => window.__msChecks.push({ name, ok: !!ok, detail: String(detail) });
const wait = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, tries = 60) { for (let i = 0; i < tries; i++) { if (fn()) return true; await wait(100); } return !!fn(); }
const q = s => document.querySelector(s), qa = s => Array.from(document.querySelectorAll(s));
const seen = el => !!el && el.getClientRects().length > 0 && el.checkVisibility({ checkVisibilityCSS: true });
const errors = [];
window.addEventListener("error", e => { if (e && e.error) errors.push(String(e.error.stack || e.message).slice(0, 300)); });
const S = () => window.__ESREALTY_TEST_HELPERS.getState();
const text = s => ((q(s) || {}).textContent || "").replace(/\s+/g, " ");
const area = async id => { q('#office-nav [data-office-go="' + id + '"]').click(); await wait(400); };
const page = async id => { q('.office-page[data-office-go="' + id + '"]').click(); await wait(500); };
const type = (k, v) => { const e = q('[data-g="' + k + '"]'); if (!e) return check("the box " + k + " is there", false); e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); };
/* What every one of these pages must keep. The map's own credit line is not ours to size. */
function fits(where) {
  const small = qa("#content *").filter(e => seen(e) && !e.closest(".leaflet-container, svg") && Array.from(e.childNodes).some(n => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 14);
  const low = qa("#content button, #content a.btn, #content select").filter(e => seen(e) && !e.closest(".leaflet-container") && e.getBoundingClientRect().height < 43.5);
  const filled = qa("#content .btn-primary").filter(seen);
  check(where + ": nothing under 14px, no target under 44px, at most one filled button, no sideways scroll", !small.length && !low.length && filled.length <= 1 && document.documentElement.scrollWidth <= window.innerWidth + 2,
    [small.length && "small: " + small[0].textContent.slice(0, 30), low.length && "low: " + low[0].textContent.slice(0, 30), filled.length > 1 && filled.map(b => b.textContent.trim()).join("|"), document.documentElement.scrollWidth].filter(Boolean).join(" / "));
}

(async () => {
  try {
    location.hash = "#/home";
    window.confirm = () => true;
    await until(() => q("#auth-test"));
    ["esrealty_v1", "esrealty_user", "esrealty_office_menu"].forEach(k => localStorage.removeItem(k));
    q("#auth-role").value = "super-admin"; q("#auth-test").click();
    await until(() => q(".office-today"));

    /* ---- Investment check: from empty to an answer ---- */
    await area("value-guide"); await page("invest");
    if (q("[data-invest-new]")) { q("[data-invest-new]").click(); await wait(400); }
    check("a new check starts empty", !!q('[data-g="property.name"]') && q('[data-g="property.name"]').value === "" && /Not yet/.test(text(".office-calc")), text(".office-calc").slice(0, 120));
    check("nothing is marked wrong before anything was tried", !qa("#content .field-err").some(e => seen(e) && e.textContent.trim()));
    fits("Investment check, step 1");
    const next = async () => { const b = qa("#content .btn-primary").find(x => seen(x) && /Next|result/i.test(x.textContent)); if (b) b.click(); await wait(500); };
    await next();
    check("Next says what is missing and stays", !!q('[data-g="property.name"]') && /Give it a name/.test(text("#content")), "");
    type("property.name", "Test lot"); type("property.lotArea", "500"); await next();
    check("step 2 asks where it is", /Where is it\?/.test(text("#content")));
    const pick = async (id, v) => { const e = q(id); e.value = v; e.dispatchEvent(new Event("change", { bubbles: true })); await wait(250); };
    await pick("#wz-region", Array.from(q("#wz-region").options).find(o => /IV-A/.test(o.value)).value); await pick("#wz-province", "Batangas"); await pick("#wz-city", Array.from(q("#wz-city").options).find(o => /Bauan/i.test(o.value)).value);
    fits("Investment check, step 2");
    await next();
    type("purchase.price", "3000000"); await next();
    type("financing.type", "Cash"); await wait(300);
    check("cash asks nothing about a loan", !q('[data-g="financing.loanPct"]') && !!q('[data-g="financing.type"]'));
    await next();
    type("development.devType", "Townhouse"); await wait(400);
    check("choosing a plan fills in a usual size and cost", Number((q('[data-g="development.floorArea"]') || {}).value.replace(/,/g, "")) > 0 && Number((q('[data-g="development.constCostPerSqm"]') || {}).value.replace(/,/g, "")) > 0);
    fits("Investment check, step 5");
    await next();
    type("sales.sellPricePerSqm", "60000"); await wait(400);
    check("the answer moves beside the form", /You would (earn|lose)/.test(text(".office-calc")), text(".office-calc").slice(0, 160));
    fits("Investment check, step 6");
    await next(); await next();
    await until(() => q(".invest-answer"), 30);
    const answer = text(".invest-answer");
    check("the result opens with one plain answer", /You would (earn|lose) ?₱/.test(answer), answer.slice(0, 160));
    fits("Investment check, result");
    for (const part of ["money", "scenarios", "place", "feasibility", "details"]) { const b = q('[data-dtab="' + part + '"]'); if (!b) { check("the result has the part " + part, false); continue; } b.click(); await wait(450); fits("Investment check, " + part); }
    q('[data-dtab="overview"]').click(); await wait(300);
    const kept = (S().deals || []).length;
    q("#save-deal").click(); await wait(500); q("#save-deal").click(); await wait(500);
    check("saving twice keeps one", (S().deals || []).length === kept + 1, kept + " to " + (S().deals || []).length);
    q('.office-part[data-office-go="invest:2"]').click(); await wait(500);
    q('[data-invest-ask="offer"]').click(); await wait(200);
    check("a question gets an answer from the numbers", /Start at ₱/.test(text("#chat-log .is-a")), text("#chat-log").slice(0, 160));
    fits("Ask about it");
    q('.office-part[data-office-go="invest:3"]').click(); await wait(500);
    check("seven things to print or download", qa("[data-report]").length === 7);
    fits("Print or save");

    /* ---- the other tools ---- */
    await page("value-guide"); await until(() => q("[data-guide-form]")); fits("Value Guide");
    await page("loan");
    check("the loan page answers at once", /₱[\d,]+/.test(text("#content")));
    fits("Loan calculator");
    await page("market"); fits("Market search");
    q('[data-market-show="prices"]').click(); await until(() => q("[data-idx-city]"), 40); fits("Prices by city");
    q('[data-market-show="stores"]').click(); await wait(400); fits("Stores");
    await page("appraisal"); fits("Appraisal");

    /* ---- Office ---- */
    await area("people");
    const pages = qa(".office-page").map(b => b.getAttribute("data-office-go"));
    check("Office has its eight pages", pages.join() === "people,sharing,notice,permits,results,website,log,account", pages.join());
    for (const id of pages) {
      await page(id); await wait(300);
      const parts = qa(".office-part").map(b => b.getAttribute("data-office-go"));
      for (const part of parts.length ? parts : [id]) { if (parts.length) { q('.office-part[data-office-go="' + part + '"]').click(); await wait(500); } fits("Office, " + part); }
    }
    check("a Super Admin sees no page of their own to edit", !q(".site-editor"));
    await page("people");
    q("[data-cloud-user-new], .office-more-menu summary") && q("[data-cloud-user-new]").click(); await wait(300);
    const words = text("#cu-modal");
    check("adding a person asks in plain words", /What they may do here/.test(words) && !/Supabase|server/i.test(words), words.slice(0, 160));
    q("[data-cloud-user-save]").click(); await wait(200);
    check("and says what is missing", /Type their full name/.test(text("#cu-modal")));
    q("[data-cloud-user-cancel]").click(); await wait(200);
    check("no script errors on the way", !errors.length, errors.join(" || "));
  } catch (e) { check("runner", false, e && e.stack ? e.stack.slice(0, 400) : e); }
  window.__msOk = window.__msChecks.length > 20 && window.__msChecks.every(c => c.ok);
  window.__msDone = true;
})();
