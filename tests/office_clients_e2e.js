"use strict";
/* The Clients pages of the back office: the list with one lead beside it (or alone on a phone), the
   next step, the follow-up date, the stage, the calendar, inquiries and the board. Runs at computer
   and phone width. Sales scripts are in playbook_e2e, report orders in location_report_e2e. */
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
const page = async id => { q('#office-nav [data-office-go="leads"]').click(); await wait(250); if (id !== "leads") { q('.office-page[data-office-go="' + id + '"]').click(); await wait(350); } };
const change = (el, v) => { el.value = v; el.dispatchEvent(new Event("change", { bubbles: true })); };
const iso = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const row = id => q('.office-list [data-lead-open="' + id + '"]');
const name = () => (q(".office-item h2") || {}).textContent;

(async () => {
  try {
    location.hash = "#/home";
    window.confirm = () => true;
    await until(() => q("#auth-test"));
    ["esrealty_v1", "esrealty_user"].forEach(k => localStorage.removeItem(k));
    q("#auth-role").value = "super-admin";
    q("#auth-test").click();
    await until(() => q(".office-today"));
    await page("leads");
    await until(() => q(".office-row"));

    /* ---- list and lead ---- */
    const groups = qa(".office-rows").map(g => g.dataset.stage);
    check("leads stand under their stage, in the order of a sale", groups.join() === ["new", "contacted", "site-visit", "offer", "negotiation"].filter(s => groups.includes(s)).join() && groups.length > 1, groups.join());
    const open = S().leads.filter(l => !/^(closed|lost)$/.test(l.status)).length;
    check("the chip counts what the list shows", qa(".office-list .office-row").length === open && q('[data-lead-show="open"] span').textContent === String(open), open);
    const lead = S().leads.find(l => l.status === "contacted" && l.phone), first = qa("[data-lead-open]")[0].dataset.leadOpen;
    if (phone) {
      check("a phone shows the list alone", seen(q(".office-list")) && !seen(q(".office-item")));
      check("each row can be called from the list", seen(q(".office-row-call")) && q(".office-row-call").getBoundingClientRect().height >= 44);
    } else check("the first lead is open beside the list", seen(q(".office-item")) && row(first).getAttribute("aria-current") === "true");
    row(lead.id).click(); await wait(350);
    check("a tap opens that lead", name() === lead.name, name());
    if (phone) check("and gives it the whole screen", !seen(q(".office-list")) && !seen(q("#lf-q")) && seen(q(".office-back")));
    else check("the list stays beside it, and marks it", seen(q(".office-list")) && row(lead.id).getAttribute("aria-current") === "true" && !seen(q(".office-back")));
    check("one filled button on the lead", qa(".office-clients .btn-primary").filter(seen).length === 1, qa(".office-clients .btn-primary").filter(seen).map(b => b.textContent.trim()).join());
    check("only known facts are listed", qa(".office-facts dd").every(d => d.textContent.trim() && !/^—$/.test(d.textContent.trim())));

    /* ---- follow-up date ---- */
    q('[data-lead-follow-in="3"]').click(); await wait(350);
    check("In 3 days sets the date", S().leads.find(l => l.id === lead.id).nextFollowUp === iso(3) && q("#lead-follow-date").value === iso(3), q("#lead-follow-date").value);
    check("it is written in the history", new RegExp("Follow-up set for " + iso(3)).test(q(".office-history").textContent));
    change(q("#lead-follow-date"), iso(-2)); await wait(350);
    check("a past date is marked late on the lead", /Follow-up 2 days late/.test(q("[data-lead-next]").textContent));
    if (phone) { q("[data-lead-back]").click(); await wait(350); }
    check("and goes to the top of its group in the list", q('.office-rows[data-stage="contacted"] [data-lead-open]').dataset.leadOpen === lead.id && /2 days late/.test(row(lead.id).textContent));
    q('[data-lead-show="todo"]').click(); await wait(300);
    check("To do now starts with it", q(".office-list [data-lead-open]").dataset.leadOpen === lead.id && qa(".office-rows").filter(seen).length >= 1);
    q('[data-lead-show="open"]').click(); await wait(300);

    /* ---- note kept while the list changes, and stage ---- */
    row(lead.id).click(); await wait(300);
    q("#lead-new-act").value = "Asked about parking"; q("[data-lead-act]").click(); await wait(350);
    check("a note is added to the history", /Asked about parking/.test(q(".office-history").textContent));
    change(q("[data-lead-stage-pick]"), "offer"); await wait(400);
    check("the stage can be set from the lead", S().leads.find(l => l.id === lead.id).status === "offer" && /Take the offer/.test(q("[data-lead-next]").textContent));
    change(q("[data-lead-stage-pick]"), "lost"); await wait(300);
    q("#lost-modal [data-lost-cancel]").click(); await wait(400);
    check("leaving the question about a lost lead changes nothing", S().leads.find(l => l.id === lead.id).status === "offer" && q("[data-lead-stage-pick]").value === "offer", q("[data-lead-stage-pick]").value);
    const fold = q('.office-item [data-fold="score"]');
    if (fold) { fold.open = true; await wait(100); q('[data-lead-follow-in="7"]').click(); await wait(350); check("what was opened stays open after a change", q('.office-item [data-fold="score"]').open); }

    /* ---- Back, search, clear ---- */
    history.back(); await wait(500);
    check("Back leaves the lead, not the page", !!q(".office-list") && (!phone || seen(q(".office-list"))) && (q("#content h1") || {}).textContent === "Leads");
    const search = q("#lf-q"); search.value = "zzzz"; search.dispatchEvent(new Event("input", { bubbles: true })); await wait(250);
    check("no match says what to do", /Nobody matches/.test(q("#lead-results").textContent) && seen(q("[data-lead-clear]")));
    q("[data-lead-clear]").click(); await wait(350);
    check("Clear brings the list back", qa(".office-list .office-row").length > 1 && q("#lf-q").value === "");
    const won = S().leads.find(l => l.status === "closed");
    if (won) { q("#lf-q").value = won.name; q("#lf-q").dispatchEvent(new Event("input", { bubbles: true })); await wait(250); check("the search finds a won lead too", !!row(won.id)); q("#lf-q").value = ""; q("#lf-q").dispatchEvent(new Event("input", { bubbles: true })); await wait(250); }

    /* ---- board ---- */
    q('[data-lead-view="board"]').click(); await wait(350);
    check("it can still be shown as a board", qa(".lead-col").length === 7);
    q(".lead-card").click(); await wait(350);
    check("a card opens the lead with a way back", seen(q("[data-lead-back]")) && !!name());
    q("[data-lead-back]").click(); await wait(300);
    check("Back returns to the board", qa(".lead-col").length === 7);
    q('[data-lead-view="list"]').click(); await wait(300);

    /* ---- calendar ---- */
    await page("calendar");
    check("the month fits the screen", !!q(".office-cal") && document.documentElement.scrollWidth <= window.innerWidth + 2 && q(".cal-grid").getBoundingClientRect().right <= window.innerWidth, document.documentElement.scrollWidth);
    check("today is picked", q(".cal-day.picked").dataset.calDay === iso(0));
    q("[data-cal-add]").click(); await wait(300);
    check("Add on this day opens with that day", q("#ce-date").value === iso(0), q("#ce-date").value);
    q("#ce-title").value = "Viewing of the corner lot"; change(q("#ce-lead"), lead.id); q("[data-cal-save]").click(); await wait(400);
    check("the event shows on its day", /Viewing of the corner lot/.test(q("[data-cal-panel]").textContent) && (phone ? seen(q(".cal-day.picked .cal-dots")) : seen(q(".cal-day.picked .cal-event"))));
    q('[data-cal-panel] [data-office-open]').click(); await wait(500);
    check("its lead is one tap away", name() === lead.name && (q("#content h1") || {}).textContent !== "Calendar", name());

    /* ---- inquiries ---- */
    const listing = (S().listings || [])[0] || {};
    S().portalInquiries = [{ id: "inq-seed-t1", listingId: listing.id || "", title: "Corner lot in Taal", full_name: "Gina <b>Cruz</b>", phone: "0917 555 0199", email: "gina@example.com", message: "Is it still available?\nCan I visit on Saturday?", status: "new", created_at: new Date().toISOString() },
      { id: "inq-seed-t2", listingId: "", title: "Studio", full_name: "Old Asker", phone: "", email: "", message: "", status: "converted", created_at: "2026-01-02T03:00:00Z" }];
    await page("inquiries");
    const ask = q('[data-inquiry="inq-seed-t1"]');
    check("an inquiry shows the whole message and how to reach the person", /Can I visit on Saturday/.test(ask.textContent) && !!ask.querySelector('a[href="tel:+639175550199"]') && !ask.querySelector("b b"), ask.textContent.slice(0, 160));
    check("those already in Leads are folded away", !seen(q('[data-inquiry="inq-seed-t2"]')));
    const before = S().leads.length, ad = { id: "ad-t1", listingId: listing.id, listingTitle: "Corner lot", channel: "lamudi", caption: "x", status: "posted", perfInquiries: 0, createdAt: new Date().toISOString() };
    S().ads = [ad].concat(S().ads || []);
    ask.querySelector("[data-inq-convert]").click(); await wait(500);
    check("Make it a lead makes one", S().leads.length === before + 1);
    check("a question from the website credits no ad", !S().leads[0].adId && !S().ads.find(a => a.id === "ad-t1").perfInquiries, S().leads[0].adId);
    S().ads = S().ads.filter(a => a.id !== "ad-t1");
    await page("inquiries");
    q('[data-inquiry="inq-seed-t1"]').closest("details").open = true; await wait(50);
    q('[data-inquiry="inq-seed-t1"] [data-office-open]').click(); await wait(500);
    check("and the inquiry then opens that lead", /Gina/.test(name() || ""), name());

    /* ---- size of text and targets ---- */
    for (const id of ["leads", "calendar", "inquiries"]) {
      await page(id);
      const small = qa("#content .office-clients *").filter(e => !e.children.length && e.textContent.trim() && seen(e) && parseFloat(getComputedStyle(e).fontSize) < 14).map(e => e.textContent.trim().slice(0, 20) + " " + getComputedStyle(e).fontSize);
      check(id + ": no text under 14 px", !small.length, small.slice(0, 6).join(" | "));
      const low = qa("#content .office-clients button, #content .office-clients a, #content .office-clients select, #content .office-clients input").filter(e => seen(e) && e.getBoundingClientRect().height < (e.classList.contains("cal-day-num") ? 32 : 43.5)).map(e => (e.textContent.trim() || e.id).slice(0, 20) + " " + Math.round(e.getBoundingClientRect().height));
      check(id + ": buttons are 44 px tall", !low.length, low.slice(0, 6).join(" | "));
    }

    /* ---- an agent sees only their own ---- */
    const s = q("#user-role-select"); s.value = "agent"; s.dispatchEvent(new Event("change", { bubbles: true })); await wait(500);
    await page("leads");
    check("an agent has the page, without the agent filter", !!q(".office-clients") && !q("#lf-agent"));
    check("no script errors", !errors.length, errors[0]);
  } catch (e) { check("runner", false, e && e.stack || e); }
  window.__msOk = window.__msChecks.length > 0 && window.__msChecks.every(c => c.ok);
  window.__msDone = true;
})();
