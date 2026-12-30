"use strict";
/* The redesigned Value Guide on the home page, driven the way a visitor does it (phone and computer):
 *   1) typing finds the place, with the keyboard alone
 *   2) the live figure is the figure of the report, from the first step on
 *   3) every answer moves the panel and says why; on a phone it is a bar that opens a sheet
 *   4) the result: steps that add up, What if, what the seller keeps, saved guides, a link to share
 *   5) answers are kept on this device, offered again, and cleared when asked
 *   6) a street without its own rate does not lose the chosen classification */
window.__msChecks = [];
window.__msDone = false;
const check = (name, ok, detail = "") => window.__msChecks.push({ name, ok: !!ok, detail: String(detail) });
const q = s => document.querySelector(s), qa = s => [...document.querySelectorAll(s)];
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, ms = 9000) => { const end = Date.now() + ms; while (Date.now() < end) { let v; try { v = f(); } catch (e) { v = null; } if (v) return v; await wait(50); } return null; };
const type = (el, v) => { el.focus(); el.value = v; el.dispatchEvent(new Event("input", { bubbles: true })); };
const key = (el, k) => el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
const pesos = s => Number(String(s).replace(/[^0-9]/g, ""));
const phone = innerWidth < 1000;
const figure = () => q(phone ? ".vgs-bar [data-vg-figure]" : ".vgs-panel [data-vg-figure]").textContent;
const why = () => q(phone ? ".vgs-bar [data-vg-why]" : ".vgs-panel [data-vg-why]").textContent;
const settled = async () => { let a = "", b = figure(); while (a !== b) { await wait(260); a = b; b = figure(); } await wait(200); return pesos(figure()); };
const screen = n => until(() => q(`[data-est-screen="${n}"]`), 15000);
const sideways = () => document.documentElement.scrollWidth <= innerWidth + 1;

(async () => {
  try {
    ["esrealty_vg_draft_v1", "esrealty_vg_saved_v1"].forEach(k => localStorage.removeItem(k));
    location.hash = "#/home";
    await screen(1); const api = window.ESREALTY_EST, state = api._state(); await api.loadData(); api.debug.render(1); await wait(300);

    /* 1) the place, by keyboard */
    let box = q("[data-vg-find]");
    check("the finder is named and says it is a list to pick from", box && box.getAttribute("role") === "combobox" && !!(box.getAttribute("aria-label") || q(`label[for="${box.id}"]`)));
    type(box, "poblacion 1 bauan");
    await until(() => q("[data-vg-hit]"));
    check("typing finds Poblacion I, Bauan first", /Poblacion I\b/.test(q("[data-vg-hit]").textContent) && /Bauan/.test(q("[data-vg-hit]").textContent), q("[data-vg-hit]") && q("[data-vg-hit]").textContent);
    key(box, "ArrowDown");
    check("the arrow key marks a place for a screen reader", q('[data-vg-hit][aria-selected="true"]') && box.getAttribute("aria-activedescendant") === q('[data-vg-hit][aria-selected="true"]').id);
    key(box, "Enter");
    await until(() => state.barangay && state.muniData);
    check("Enter puts town and barangay in the answers and in the lists below", state.municipality === "BAUAN" && state.barangay === "POBLACION I" && q("[data-est-muni]").value === "BAUAN" && q("[data-est-barangay]").value === "POBLACION I", state.barangay);
    /* on a touch screen the question gets the focus, not its box: a keyboard would come up by itself (value_guide_lists_e2e) */
    const atStreet = () => document.activeElement && document.activeElement.matches(matchMedia("(pointer: coarse)").matches ? "#vgs-street-label" : "[data-est-street-q]");
    await until(atStreet);
    check("the cursor moves on to the street", atStreet(), document.activeElement.outerHTML.slice(0, 80));
    check("the place card shows the BIR rate and the barangay's place in its town", /₱5,000/.test(q(".vgs-place").textContent) && /of \d+ barangays in Bauan/.test(q(".vgs-place").textContent), q(".vgs-place") && q(".vgs-place").textContent.slice(0, 160));
    type(q("[data-vg-find]"), "zzzzqx"); await until(() => q(".vgs-found-none"));
    check("an unknown place gets a plain answer", /No place by that name/.test((q(".vgs-found-none") || {}).textContent)); key(q("[data-vg-find]"), "Escape"); type(q("[data-vg-find]"), "");

    check("with the place found, the two lists stay folded and hold the same answer", !q(".vgs-lists").open && q("[data-est-muni]").value === "BAUAN");
    q("[data-est-barangay]").value = ""; state.barangay = ""; api.debug.render(1); await wait(100);
    check("a town without its barangay opens the lists by itself", q(".vgs-lists").open);
    state.barangay = "POBLACION I"; api.debug.render(1); await wait(100);

    /* the street has to be answered, and nobody is stopped by it */
    const go = async (town, barangay) => { const m = q("[data-est-muni]"); if (state.municipality !== town) { m.value = town; m.dispatchEvent(new Event("change", { bubbles: true })); await until(() => state.municipality === town && state.muniData); await wait(60); } const b = q("[data-est-barangay]"); b.value = barangay; b.dispatchEvent(new Event("change", { bubbles: true })); await wait(60); };
    const keepArea = state.area; state.area = 200; await go("BAUAN", "ALAGAO"); q("[data-est-next]").click(); await wait(80);
    check("without a street the form stays, says so at the street, and puts the cursor there", state.screen === 1 && q(".vgs-street-ask").checkVisibility() && document.activeElement.closest("[data-vg-street]") && /Pick your street/.test(q("[data-est-next-hint]").textContent), q("[data-est-next-hint]") && q("[data-est-next-hint]").textContent);
    check("a barangay with few streets shows them all with their rates", qa("[data-est-street]").length === 2 && qa("[data-est-street]").every(b => /₱[\d,]+ per sqm/.test(b.textContent)) && !q("[data-est-street-q]"));
    q('[data-est-street="kalumala ville subdivision"]').click();
    check("a street answers it", state.streetKey === "kalumala ville subdivision" && !state.allOther && !state.streetSkip && !q(".vgs-street-ask").checkVisibility());
    q("[data-est-street-fallback]").click();
    check("so does a street that is not listed, and the page says which rate it uses", state.allOther && !state.streetKey && !state.streetSkip && /usual rate in Alagao/.test(q("[data-vg-street-now]").textContent) && q("[data-est-street-fallback]").getAttribute("aria-pressed") === "true");
    q("[data-est-street-skip]").click();
    check("so does skipping it, and only one answer holds", state.streetSkip && !state.allOther && !state.streetKey && qa("[data-vg-street] [aria-pressed=true]").length === 1 && /come back/.test(q("[data-vg-street-now]").textContent));
    await go("BAUAN", "POBLACION I"); check("another barangay asks again", !state.streetSkip && !state.streetKey && !state.allOther);
    await go("LOBO", "APAR"); check("one rate for every street is filled in, with nothing to pick", state.streetKey === "all streets" && !qa("[data-vg-street] button, [data-vg-street] input").length && /One rate covers every street in Apar/.test(q("[data-vg-street]").textContent) && !/All Streets/i.test(q("[data-vg-find]").value), q("[data-vg-street]").textContent + q("[data-vg-find]").value);
    await go("BALETE", "SOLIS"); q("[data-est-next]").click(); await wait(80);
    check("a barangay with no street on the tax list does not ask", state.screen === 2 && !state.streetKey, state.screen); api.debug.render(1); await wait(60);
    await go("BAUAN", "POBLACION I"); q("[data-est-street-skip]").click(); state.area = keepArea; api.debug.render(1); await wait(100);

    /* 2) size by box and by slider, and the live figure */
    q('[data-t="type"] [data-val="house_lot"]').click(); await wait(150);
    type(q("[data-est-area]"), "200"); await wait(200);
    check("the slider and the words follow the box", Number(q('[data-vg-dial="area"]').value) > 100 && /14 m by 14 m/.test(q('[data-vg-words="area"]').textContent));
    const first = await settled();
    check("a figure shows before the last step", first > 1000000, first);
    const dial = q('[data-vg-dial="area"]'); dial.focus(); dial.value = 330; dial.dispatchEvent(new Event("input", { bubbles: true })); dial.blur();
    const moved = await settled();
    check("the slider moves the box and the figure", Number(q("[data-est-area]").value) === state.area && state.area > 100 && state.area !== 200 && moved !== first, state.area + " " + moved);
    type(q("[data-est-area]"), "200"); await wait(150);
    check("the same answer gives the same figure again", (await settled()) === first);

    /* classification: rates on the cards */
    check("each kind of land shows its own rate", qa(".vgs-class").length === 4 && /₱7,000/.test(q('[data-est-class][value="CR"]').closest("label").textContent));
    q('[data-est-class][value="CR"]').click(); await wait(100); const shop = await settled();
    check("commercial land moves the figure up and says why", shop > first && /Commercial land/.test(why()) && /\+₱/.test(why()), why());
    q('[data-est-class][value="RR"]').click(); await settled();

    /* 3) the panel, and the sheet on a phone */
    if (phone) {
      check("on a phone the figure sits in a bar and the sheet is closed", q(".vgs-bar").getAttribute("aria-expanded") === "false" && getComputedStyle(q(".vgs-panel")).visibility === "hidden" || getComputedStyle(q(".vgs-panel")).display === "none");
      q(".vgs-bar").focus(); q(".vgs-bar").click(); await wait(450);
      check("the bar opens the sheet and focus goes in", q(".vgs-bar").getAttribute("aria-expanded") === "true" && document.activeElement.matches(".vgs-sheet-close"));
      key(document.activeElement, "Escape"); await wait(400);
      check("Escape closes it and focus comes back", q(".vgs-bar").getAttribute("aria-expanded") === "false" && document.activeElement.matches(".vgs-bar"));
    } else {
      check("on a computer the panel stands beside the form", q(".vgs-panel").getBoundingClientRect().left > q("[data-est-area]").getBoundingClientRect().right && getComputedStyle(q(".vgs-bar")).display === "none");
    }
    check("the panel lists the answers so far", /Poblacion I, Bauan/.test(q("[data-vg-answers]").textContent) && /200 sqm/.test(q("[data-vg-answers]").textContent));
    check("no sideways scroll on the first step", sideways(), document.documentElement.scrollWidth);

    q("[data-est-next]").click(); await screen(2); await wait(200);
    check("the figure is the same on the next step", (await settled()) === first, first + " then " + figure());
    check("the second step says it is already filled in, and offers the estimate right away", /filled in typical answers/.test(q('[data-est-screen="2"] .sf-est-step-subtitle').textContent) && qa('[data-vg-do="next"]').some(b => /See my estimate/.test(b.textContent) && b.getClientRects().length));
    check("the title questions are three rows that show they are not answered", qa(".vgs-ask").length === 3 && qa(".vgs-ask-now").every(n => /Not answered/.test(n.textContent)) && !q(".vgs-ask[open]"));
    const parts = () => q("[data-vg-scene] svg").outerHTML.length, bare = parts();
    q('[data-est-feature="pool"]').click(); await wait(150); const pool = await settled();
    check("a pool adds its cost, says so, and is drawn", pool === first + 500000 && /\+₱500,000/.test(why()) && /pool/i.test(why()) && parts() > bare, (pool - first) + " " + why());
    q('[data-est-ownership="titleStatus"][data-val="tax_declaration"]').click(); await wait(150); const tax = await settled();
    check("a tax declaration lowers it, and an answer stays marked", tax < pool && /−₱/.test(why()) && q('[data-est-ownership="titleStatus"][data-val="tax_declaration"]').getAttribute("aria-pressed") === "true", why());
    check("its row shows the answer", /tax declaration/.test(q('[data-own-now="titleStatus"]').textContent) && !/tax declaration/.test(q('[data-own-now="occupancy"]').textContent));
    type(q("[data-est-floor]"), "120"); await wait(150); const live = await settled();
    check("no sideways scroll on the second step", sideways(), document.documentElement.scrollWidth);

    /* 4) the result */
    qa('[data-vg-do="next"]').find(b => b.getClientRects().length).click(); await screen(4); await wait(300);
    const total = state.result.total;
    check("the live figure is the figure of the report", live === total && pesos(q(".sf-est-result-value").textContent) === total, live + " " + total);
    const say = n => window.ESREALTY_VG_TOOLS.short(n), rr = state.result, seen = el => !!el && el.checkVisibility();
    check("the answer is said in words: the range and three prices", [rr.low, rr.high].every(v => q(".sf-est-scenario-range").textContent.includes(say(v))) && qa(".vgs-three dd b").map(b => b.textContent).join("|") === [rr.low, rr.total, rr.recommendedAskingPrice].map(say).join("|") && /Ask for about/.test(q(".vgs-three").textContent), q(".vgs-three").textContent);
    check("how sure it is stands under the answer, with what would make it better", q("[data-vg-sure]").getAttribute("data-vg-sure") === "2" && /You skipped the street, so we used/.test(q("[data-vg-sure]").textContent) && !!q('[data-vg-sure] [data-est-at="street"]') && /You skipped 2 of 3/.test(q("[data-vg-sure]").textContent) && qa("[data-vg-sure] [data-est-edit]").length === 3, q("[data-vg-sure]").textContent.slice(0, 260));
    check("the headings alone tell what was found", qa('[data-est-screen="4"] h4').filter(seen).every(h => h.textContent.trim().length > 8) && /% of the value/.test(q("#vgs-built h4").textContent) && /You would keep about ₱/.test(q("#vgs-decision h4").textContent), qa('[data-est-screen="4"] h4').filter(seen).map(h => h.textContent).join(" / "));
    check("steps, sources and the long report wait in folds", !seen(q(".vgs-steps")) && !seen(q(".sf-est-report")) && !seen(q(".sf-est-result-sources")) && qa(".vgs-fold").length >= 5 && !q(".vgs-fold[open]"));
    check("at first only the three largest changes each way are shown", qa("[data-wi]").filter(seen).length <= 6 && qa("[data-wi]").length > 6);
    check("nothing scrolls sideways on the result", sideways(), document.documentElement.scrollWidth);
    const step = li => { const t = li.querySelector(".vgs-step-amount").textContent; return (/−/.test(t) ? -1 : 1) * pesos(t); };
    check("the steps add up to the figure", qa(".vgs-steps li").filter(li => !li.matches(".vgs-step-sum")).reduce((a, li) => a + step(li), 0) === total && step(q(".vgs-step-total")) === total);

    const wiFigure = () => pesos(q(".vgs-wi-figure").textContent);
    check("What if starts from the guide", wiFigure() === total && q(".vgs-wi-buttons").hidden);
    const patio = qa("[data-wi]").find(b => /patio/i.test(b.textContent)), add = pesos(patio.querySelector("em").textContent);
    patio.click(); await wait(80);
    check("a switch moves the figure by what it says and leaves the guide alone", Math.abs(wiFigure() - total - add) <= 1 && patio.getAttribute("aria-pressed") === "true" && state.result.total === total && !state.features.includes("covered_patio"), wiFigure() + " " + total + " " + add);
    q('[data-vg-do="wi-reset"]').click(); await wait(80);
    check("Reset goes back", wiFigure() === total && !q('[data-wi][aria-pressed="true"]'));
    qa("[data-wi]").find(b => /titled in your name/i.test(b.textContent)).click(); await wait(80); const better = wiFigure();
    q('[data-vg-do="wi-use"]').click(); await wait(300); await screen(4); await wait(300);
    check("Use these answers makes it the guide", state.titleStatus === "titled_self" && state.result.total === better && better > total, state.result.total + " " + better);

    /* what the seller keeps, the loan */
    const money = () => q("[data-vg-money-body]").textContent, keeps = () => pesos(q('[data-vg-side="seller"] .end dd').textContent), pays = () => pesos(q('[data-vg-side="buyer"] .end dd').textContent), k0 = keeps(), b0 = pays(), price = q("[data-vg-price]");
    check("the seller keeps less and the buyer pays more than the price", k0 < better && b0 > better, k0 + " " + b0 + " " + money().slice(0, 60));
    price.value = Number(price.max); price.dispatchEvent(new Event("input", { bubbles: true })); await wait(60);
    check("a higher price moves both, and not the guide", keeps() > k0 && pays() > b0 && state.result.total === better);
    check("the heading follows the price", q("#vgs-decision h4").textContent === "You would keep about " + say(keeps()), q("#vgs-decision h4").textContent);
    const monthly = () => pesos(q(".vgs-loan-month b").textContent), m0 = monthly(), down = q("[data-vg-down]");
    down.value = 50; down.dispatchEvent(new Event("input", { bubbles: true })); await wait(60);
    check("half down makes the monthly smaller", monthly() < m0 && /50%/.test(q("[data-vg-down-text]").textContent), monthly() + " " + m0);
    check("the loan is called an example", /example rate/.test(q("[data-vg-loan]").textContent));
    if (q("[data-vg-market]")) check("bank prices are called asking prices, not sales", /not finished sales/.test(q("[data-vg-market]").textContent) && qa(".vgs-dot").length >= 3);

    /* saved guides */
    q('[data-vg-do="save"]').click(); await wait(100);
    check("a saved guide is listed with its figure", qa("[data-vg-saved] li").length === 1 && pesos(q("[data-vg-saved] .vgs-saved-sum").textContent) === better);
    q('[data-vg-do="save"]').click(); await wait(100);
    check("saving the same guide twice keeps one", qa("[data-vg-saved] li").length === 1);

    /* an offer: said in words beside the estimate */
    state.purpose = "I received an offer"; state.result.purpose = state.purpose; state.result.salePrice = Math.round(better * 0.9); api.debug.render(4); await wait(200);
    check("an offer is placed against the estimate in one sentence", /The offer of ₱[\d.]+ million is 10% below our estimate, inside the range/.test(q(".vgs-own").textContent), q(".vgs-own") && q(".vgs-own").textContent);
    state.purpose = "Selling"; state.result.purpose = "Selling"; state.result.salePrice = null; api.debug.render(4); await wait(200);

    /* no figure to give: plain words and one thing to do, no code words */
    const had = state.result, plain = ["no-data", "municipality-not-found", "integrity-fail", "connection", "time-evidence-unavailable", "time-integrity-fail", "invalid-type", "", "anything"].every(reason => {
      state.result = { available: false, reason }; api.debug.render(4);
      const box = q(".sf-est-unavail"), text = box.textContent;
      return text.length < 330 && !/invalid|unsupported|median|classification|reconciled|numeric|—|←/.test(text) && box.querySelectorAll(".vgs-btn-main").length === 1 && !!q("[data-est-prev]") && (reason === "connection") === !!q("[data-est-calc-retry]");
    });
    state.result = had; api.debug.render(4); await wait(200);
    check("with no figure to give, it says why and what to do in plain words", plain);

    /* a link to share: no price, same figure */
    let copied = ""; state.salePrice = 5000000;
    try { Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: t => { copied = t; return Promise.resolve(); } } }); } catch (e) { /* read below */ }
    q('[data-vg-do="share"]').click(); await wait(200); state.salePrice = null;
    check("the link holds the answers and not the visitor's price", /#\/home\?guide=1&/.test(copied) && /town=bauan/.test(copied) && !/price=/.test(copied), copied);
    check("the button says the link was copied", /Link copied/.test(q('[data-vg-do="share"]').textContent));

    /* 5) kept answers */
    q("[data-est-edit]").click(); await until(() => state.screen < 3); api.debug.render(1); await wait(200);
    const reset = q('[data-vg-do="reset"]'); reset.click();
    check("Start over asks once more first", state.municipality === "BAUAN" && /Clear all/.test(reset.textContent)); reset.click(); await wait(300);
    check("then it clears the answers", !state.municipality && state.screen === 1 && !state.features.length, state.municipality);
    check("the saved guide is still offered", !!q(".vgs-kept") && /Your saved guides \(1\)/.test(q(".vgs-kept").textContent));
    q(".vgs-kept summary").click(); q('.vgs-kept [data-vg-do="open"]').click(); await screen(4); await wait(300);
    check("opening it gives the same figure", state.result && state.result.total === better, state.result && state.result.total);

    const draft = JSON.parse(localStorage.getItem("esrealty_vg_draft_v1") || "null");
    check("the last answers are kept on this device", draft && /guide=1/.test(draft.q) && !/name=|phone=|email=/.test(draft.q), draft && draft.q);

    location.hash = "#/properties"; await wait(700); location.hash = copied.slice(copied.indexOf("#")); await wait(400);
    const shared = await until(() => q('[data-est-screen="4"]') && state.result && state.result.total === better && q(".sf-est-result-value"), 15000);
    check("the shared link opens the same guide", !!shared && pesos(q(".sf-est-result-value").textContent) === better, state.screen + " " + (state.result && state.result.total));

    /* 6) a street of the list that has no rate for the chosen kind of land */
    const muni = state.muniData, spot = Object.keys(muni.barangays).map(b => [b, Object.keys(muni.barangays[b].streets || {}).find(s => s !== "all streets" && s.indexOf("|") === -1 && !(muni.barangays[b].streets[s].classes || {}).I)]).find(x => x[1]);
    Object.assign(state, { barangay: spot[0], classification: "I", classificationUse: "industrial", streetKey: "", streetLabel: "", allOther: false }); api.debug.render(1); await wait(200);
    const street = q("[data-est-street-q]"); if (street) type(street, muni.barangays[spot[0]].streets[spot[1]].name || spot[1]); await wait(250);
    const option = qa("[data-est-street]").find(b => b.getAttribute("data-est-street") === spot[1]); if (option) option.click(); await wait(250);
    check("choosing a street never changes the kind of land", !!option && state.classification === "I" && q("[data-est-class]:checked") && q("[data-est-class]:checked").value === "I", spot.join(" / ") + " " + state.classification);
  } catch (e) { check("runner", false, e && e.stack ? e.stack : e); }
  ["esrealty_vg_draft_v1", "esrealty_vg_saved_v1"].forEach(k => localStorage.removeItem(k));
  window.__msOk = window.__msChecks.every(c => c.ok);
  window.__msDone = true;
})();
