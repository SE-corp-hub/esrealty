"use strict";
/* Value Guide: a list opens when the visitor opens it, and never again by itself.
 *
 * The owner chose a town on an iPhone (2026-12-29) and the list opened a second time before the price moved. Every answer
 * drew the screen anew, which put a new <select> in the place of the one in use and gave it the focus, and an iPhone
 * opens a list that a script focuses. A headless Chrome has no such list to open, so this test holds the two things that
 * make it open: the <select> in use must stay the same element, and on a touch screen no script may focus a list or a
 * text box. Run it as a phone too: -Mobile -Touch. */
window.__msChecks = []; window.__msLog = []; window.__msDone = false;
const check = (name, ok, detail) => window.__msChecks.push({ name, ok: !!ok, detail: detail == null ? "" : String(detail) });
setTimeout(() => { window.__msDone = true; }, 90000);
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 12000) => { const end = Date.now() + ms; while (Date.now() < end) { if (fn()) return true; await wait(50); } return !!fn(); };
const q = s => document.querySelector(s), qa = s => Array.from(document.querySelectorAll(s));
const touch = matchMedia("(pointer: coarse)").matches, OPENS = "select, textarea, input:not([type=radio]):not([type=checkbox]):not([type=range])";
const figure = () => q(".vgs-bar [data-vg-figure]").textContent, why = () => q(".vgs-bar [data-vg-why]").textContent;
const type = (el, v) => { el.focus(); el.value = v; el.dispatchEvent(new Event("input", { bubbles: true })); };
const key = (el, k) => el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
const tap = el => { el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true })); el.click(); };

/* every focus a script gives to something that opens a list or a keyboard */
let opened = [];
const plain = HTMLElement.prototype.focus;
const asReader = fn => { const seen = opened.length; fn(); opened.length = seen; };
HTMLElement.prototype.focus = function (o) { if (this.matches(OPENS)) opened.push(this.id || Array.from(this.attributes).map(a => a.name).filter(n => /^data-/.test(n))[0]); return plain.call(this, o); };
const quiet = () => { const o = opened; opened = []; return o; };

(async () => {
  try {
    ["esrealty_vg_draft_v1", "esrealty_vg_saved_v1"].forEach(k => localStorage.removeItem(k));
    location.hash = "#/home";
    await until(() => q('[data-est-screen="1"]')); const api = window.ESREALTY_EST, state = api._state(); await api.loadData(); api.debug.render(1); await wait(300);
    asReader(() => type(q("[data-est-area]"), "200"));

    /* what a visitor does: open the list, choose, look */
    const choose = async (name, sel, value, ready) => {
      const list = q(sel); for (let d = list; d; d = d.parentElement) if (d.tagName === "DETAILS") d.open = true;
      await wait(60); list.scrollIntoView({ block: "center" }); await wait(60);
      asReader(() => list.focus()); quiet();
      const top = list.getBoundingClientRect().top;
      list.value = value; list.dispatchEvent(new Event("input", { bubbles: true })); list.dispatchEvent(new Event("change", { bubbles: true }));
      const now = q(sel); /* before anything has loaded */
      await until(ready); await wait(150);
      check(name + ": the list in use stays, so it does not open again", now === list && q(sel) === list && !quiet().length, "same now " + (now === list) + ", later " + (q(sel) === list));
      check(name + ": it holds the choice, keeps the focus and does not move", q(sel).value === value && document.activeElement === list && list.checkVisibility() && Math.abs(list.getBoundingClientRect().top - top) < 6, q(sel).value + " " + (list.getBoundingClientRect().top - top));
    };
    const bauan = () => state.municipality === "BAUAN" && state.muniData;
    let waiting = "";
    const eye = new MutationObserver(() => { const b = q("[data-est-barangay]"); if (b && b.options.length === 1 && state.municipality) waiting = b.options[0].text; }); eye.observe(q("[data-est-card], .sf-est-card"), { childList: true, subtree: true });
    await choose("town", "[data-est-muni]", "BAUAN", bauan); eye.disconnect();
    check("while a town loads its barangay list says so", /Loading the barangays/.test(waiting), waiting);
    check("the barangays of the town are in the list below, with nothing chosen for the visitor", q("[data-est-barangay]").options.length > 30 && q("[data-est-barangay]").value === "" && q(".vgs-lists").open);
    const first = figure();
    await choose("barangay", "[data-est-barangay]", "ALAGAO", () => state.barangay === "ALAGAO");
    await until(() => figure() !== first && /Alagao/.test(why()));
    check("the price moves with the choice and says why", /₱/.test(figure()) && /₱[\d,]+<?.* Alagao/.test(why()), figure() + " " + why());
    check("the lists stay open under the finger after the barangay", q(".vgs-lists").open);
    await choose("another barangay", "[data-est-barangay]", "AS-IS", () => state.barangay === "AS-IS");
    check("one choice is taken once", state.barangay === "AS-IS" && !state.streetKey && qa("[data-est-barangay]").length === 1);
    await choose("another town", "[data-est-muni]", "LOBO", () => state.municipality === "LOBO" && state.muniData);
    await until(() => /Lobo/.test(why()));
    check("a new town clears the barangay and the reason names the town", state.barangay === "" && q("[data-est-barangay]").value === "" && /Lobo/.test(why()), why());
    await choose("transaction type", "[data-est-sale-context]", "developer", () => state.saleContext === "developer");
    await choose("land method", '[data-est-time="landMethod"]', "time-indexed", () => state.landMethod === "time-indexed");
    check("a time scenario without its numbers asks for them", /yearly change/.test(why()), why());
    await choose("adjustment source", '[data-est-time="timeSource"]', "evidence", () => state.timeSource === "evidence");
    await choose("back to manual", '[data-est-time="timeSource"]', "manual", () => state.timeSource === "manual");
    const put = (k, v) => asReader(() => type(q(`[data-est-time="${k}"]`), v));
    put("timeAnnualPct", "5"); put("timeBaseDate", "2024-01-01"); put("timeTargetDate", "2026-01-01");
    check("the price comes back when the numbers are in, without leaving the page", await until(() => /₱/.test(figure()), 3000), figure());
    await choose("back to the usual method", '[data-est-time="landMethod"]', "factor", () => state.landMethod === "factor");

    /* nothing above the question may push it away: the offer to carry on goes when a town is chosen, and the rate card
       changes its height with the kind of land */
    const stays = async (name, sel, act, ready) => {
      const at = () => q(sel).getBoundingClientRect().top; q(sel).scrollIntoView({ block: "center" }); await wait(80);
      const top = at(); act(); await until(ready); await wait(150); check(name, Math.abs(at() - top) < 6, at() - top); /* Chrome's own scroll anchoring may add 3 or 4 px */
    };
    const fresh = q("[data-est-muni]"); fresh.value = ""; fresh.dispatchEvent(new Event("change", { bubbles: true }));
    localStorage.setItem("esrealty_vg_draft_v1", JSON.stringify({ q: "x=1", label: "House and lot in Alagao, Bauan", at: "2026-12-01" })); api.debug.render(1); await wait(80);
    const offer = !!q("[data-vg-resume]"), pickIn = (sel, v) => () => { const l = q(sel); asReader(() => l.focus()); l.value = v; l.dispatchEvent(new Event("change", { bubbles: true })); };
    await stays("the town list stays put when the offer above it goes", "[data-est-muni]", pickIn("[data-est-muni]", "BAUAN"), bauan);
    check("the offer was there and has gone", offer && !q("[data-vg-resume]"));
    pickIn("[data-est-barangay]", "POBLACION I")(); await wait(80);
    await stays("the kind of land stays put when the rate card above it changes", ".vgs-classes", () => q('[data-est-class][value="A50"]').click(), () => state.classification === "A50");
    q('[data-est-class][value="RR"]').click(); pickIn("[data-est-barangay]", "")(); await wait(80); quiet();

    /* no signal: say it, keep the answers, try again */
    const realFetch = window.fetch; window.fetch = (u, o) => /municipalities\/taal/.test(String(u && u.url || u)) ? Promise.reject(new Error("offline")) : realFetch.call(window, u, o);
    pickIn("[data-est-muni]", "TAAL")(); await until(() => state.placeFailed); await wait(120);
    const said = q("[data-est-barangay]").options[0].text;
    check("a town whose list does not load says so everywhere and keeps the lot size", /did not load/.test(said) && /Retry/.test(why()) && q(".sf-est-err") && q("[data-est-area]").value === "200", said + " / " + why());
    window.fetch = realFetch; const retry = qa("button").filter(b => /Retry municipality/.test(b.textContent))[0]; retry.click(); await until(() => state.muniData); await wait(100);
    check("trying again brings the barangays", state.municipality === "TAAL" && q("[data-est-barangay]").options.length > 10 && !qa("button").some(b => /Retry municipality/.test(b.textContent)) && /₱/.test(figure()));
    pickIn("[data-est-muni]", "BAUAN")(); await until(bauan); await wait(100); quiet();

    /* the button with an answer missing */
    q("[data-est-next]").click(); await wait(500);
    const box = q("[data-est-barangay]").closest(".sf-est-field"), ask = box.querySelector(".vgs-missing");
    check("a missing barangay is said at the list itself", box.classList.contains("sf-est-invalid") && ask && ask.checkVisibility() && /Choose a barangay/.test(ask.textContent) && parseFloat(getComputedStyle(ask).fontSize) >= 16, ask && ask.textContent);
    check(touch ? "on a touch screen the missing list is shown and not opened" : "with a mouse and keyboard the missing list gets the focus", touch ? !quiet().length && box.contains(document.activeElement) : document.activeElement === q("[data-est-barangay]"), document.activeElement.outerHTML.slice(0, 90));
    q("[data-est-barangay]").dispatchEvent(new Event("change", { bubbles: true })); await wait(80);
    check("the message goes away with the next choice", !q(".vgs-missing"));

    /* the finder, then the street */
    asReader(() => type(q("[data-vg-find]"), "poblacion 1 bauan")); await until(() => q("[data-vg-hit]")); quiet();
    tap(q("[data-vg-hit]")); await until(() => state.barangay === "POBLACION I"); await wait(700);
    const street = q("[data-vg-street]"), seen = street.getBoundingClientRect(), list = () => qa("[data-est-street-list] [data-est-street]").length;
    if (touch) check("a place picked from the finder leads to the street without opening its list or the keyboard", !quiet().length && !list() && street.contains(document.activeElement), document.activeElement.outerHTML.slice(0, 90));
    else check("a place picked from the finder puts the cursor in the street box, streets in view", document.activeElement === q("[data-est-street-q]") && list() > 6, list());
    check("the street question is on the screen", seen.top >= 0 && seen.top < innerHeight - 120, Math.round(seen.top));
    let sq = q("[data-est-street-q]"); asReader(() => sq.focus()); tap(sq); await wait(60);
    check("a tap opens the streets", list() > 6 && sq.getAttribute("aria-expanded") === "true", list());
    const all = list(); quiet(); tap(q("[data-est-street]")); await wait(500);
    check("a street picked closes the list and it stays closed", !!state.streetKey && !list() && q("[data-vg-street-now]"), list());
    if (touch) check("and no keyboard comes back", !quiet().length && document.activeElement !== q("[data-est-street-q]"));
    sq = q("[data-est-street-q]"); const had = state.streetKey; asReader(() => sq.focus()); tap(sq); await wait(60);
    check("a tap on the picked street shows every street again and keeps the pick", list() === all && state.streetKey === had && q('[data-est-street][aria-selected="true"]'), list() + " of " + all);
    key(sq, "Escape"); check("Escape closes the streets", !list()); key(sq, "ArrowDown"); check("the down arrow opens them again", list() === all);
    key(sq, "Escape");

    /* half a name typed, then somewhere else, then back */
    const find = q("[data-vg-find]"); asReader(() => type(find, "san pa")); await until(() => q("[data-vg-hit]")); find.blur(); await wait(260);
    check("leaving the finder closes its list", !q("[data-vg-hit]")); asReader(() => find.focus()); tap(find);
    check("a tap brings back what was found", await until(() => q("[data-vg-hit]"), 2000)); key(find, "Escape");

    /* a town from the finder, and Improve from the result */
    asReader(() => type(q("[data-vg-find]"), "lobo")); await until(() => q("[data-vg-hit]") && /Lobo/.test(q("[data-vg-hit]").textContent)); quiet();
    tap(qa("[data-vg-hit]").filter(h => /Town or city/.test(h.textContent))[0]); await until(() => state.municipality === "LOBO" && state.muniData); await wait(600);
    const br = q("[data-est-barangay]");
    check("a town from the finder shows its barangay list " + (touch ? "without opening it" : "and puts the focus there"), br.checkVisibility() && (touch ? !quiet().length : document.activeElement === br));
    asReader(() => type(q("[data-vg-find]"), "poblacion 1 bauan")); await until(() => q("[data-vg-hit]")); tap(q("[data-vg-hit]")); await until(() => state.barangay === "POBLACION I"); await wait(200);
    q("[data-est-street-skip]").click(); q("[data-est-next]").click(); await until(() => q('[data-est-screen="2"]')); q("[data-est-next]").click();
    await until(() => q('[data-est-screen="4"]'), 20000); await wait(300);
    const idea = qa("[data-wi]").filter(b => { for (let d = b; d; d = d.parentElement) if (d.tagName === "DETAILS") d.open = true; return b.checkVisibility(); })[0]; idea.id = "vg-idea";
    await stays("an answer tried in What if stays under the finger", "#vg-idea", () => idea.click(), () => idea.getAttribute("aria-pressed") === "true"); quiet();
    q('[data-est-at="street"]').click(); await wait(600);
    check("Improve goes to the street " + (touch ? "and opens nothing" : "with the cursor in it"), q("[data-vg-street]").contains(document.activeElement) && (touch ? !quiet().length : document.activeElement === q("[data-est-street-q]")));
  } catch (e) { check("the run reached its end", false, e && e.stack || e); }
  HTMLElement.prototype.focus = plain;
  window.__msOk = window.__msChecks.every(c => c.ok);
  window.__msDone = true;
})();
