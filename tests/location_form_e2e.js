"use strict";
/* The paid report's form as a customer fills it, on the real lists, with the report-order function stubbed: coming back
   to kept answers, starting over, finding a barangay by typing, the model beside or above the questions, the size
   slider, the report so far (beside the form, or in a sheet on a phone), and the words in Filipino.
   What each answer does further on is in location_report_e2e. Desktop and phone widths in CI. */
window.__msChecks = [];
window.__msDone = false;
function chk(n, ok, d) { window.__msChecks.push({ name: n, ok: !!ok, detail: d == null ? "" : String(d).slice(0, 300) }); }
(async () => {
  const realFetch = window.fetch;
  try {
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const until = async (fn, ms) => { const end = Date.now() + (ms || 9000); while (Date.now() < end) { try { const v = fn(); if (v) return v; } catch (e) { /* not yet */ } await wait(50); } return null; };
    const q = s => document.querySelector(s), qa = s => Array.from(document.querySelectorAll(s)), shown = n => !!n && n.checkVisibility();
    const text = s => ((typeof s === "string" ? q(s) : s) || { textContent: "" }).textContent.replace(/\s+/g, " ").trim();
    const kept = () => JSON.parse(localStorage.getItem("esrealty_lr_form_v1") || "{}"), wide = innerWidth >= 1000;
    const pick = (name, v) => { const n = qa('[name="' + name + '"]').filter(x => x.value === v)[0]; n.checked = true; n.dispatchEvent(new Event("change", { bubbles: true })); };
    const type = (el, v) => { el.focus(); el.value = v; el.dispatchEvent(new Event("input", { bubbles: true })); };
    const key = (el, k) => { const e = new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }); el.dispatchEvent(e); return e; };
    const parts = () => qa(".lr-draw").filter(shown).map(n => n.querySelectorAll("polygon").length)[0] || 0;
    const asked = []; let release = null;
    window.fetch = function (url) {
      const p = new URL(String(url), location.href).pathname, hit = p.match(/location-snapshot\/(.+)\.json$/);
      if (hit) asked.push(hit[1]);
      if (hit && hit[1] === "areas/index") return new Promise(r => { release = r; }).then(() => realFetch.apply(window, [url]));
      if (!/\/report-order\//.test(p)) return realFetch.apply(window, arguments);
      return Promise.resolve(new Response(JSON.stringify(/\/config$/.test(p) ? { enabled: true, paused: false, price_centavos: 99900, lighter: true, light_price_centavos: 49900, home_price_centavos: 49900, home_light_price_centavos: 29900, ready_by: "2026-12-29T10:00:00.000Z", seller: { name: "SEA ESTATES", address: "Lipa City", tin: "" }, notice_version: "2026-12-26", methods: ["qrph"], quick: true } : { ok: true }), { status: 200, headers: { "Content-Type": "application/json" } }));
    };

    /* ---- coming back, and starting over ---- */
    localStorage.setItem("esrealty_lr_form_v1", JSON.stringify({ lat: 13.78875, lon: 121.00325, place: { barangay: "Barangay II", town: "Bauan", province: "Batangas" }, pinOk: true, pinBy: "list", pinSaid: false, mode: "best", ideas: ["", ""], lot: { tenure: "Mine", use_now: "Empty", work: "Build new", area: "200 to 500 sqm" }, contact: {}, key: "key-form" }));
    window.ESREALTY_STOREFRONT.refresh();
    location.hash = "#/location-report";
    await until(() => q(".lr-welcome"));
    chk("a customer who comes back is told that the answers are still here, and can go on where they stopped", /answers are still here/.test(text(".lr-welcome")) && /step=2$/.test(q(".lr-welcome a").getAttribute("href")), text(".lr-welcome"));
    q('.lr-welcome [data-lr-restart="ask"]').click();
    chk("Start over asks first there too", /This clears every answer/.test(text(".lr-welcome")) && kept().lot.tenure === "Mine", text(".lr-welcome"));
    q('.lr-welcome [data-lr-restart="yes"]').click();
    await until(() => !q(".lr-welcome") && shown(q("[data-lr-findin]")));
    chk("Start over clears every answer and opens the empty first question", !kept().lot || !kept().lot.tenure, JSON.stringify(kept().lot));

    /* ---- typing a barangay ---- */
    await until(() => q("[data-lr-findin]") && !q("[data-lr-findin]").disabled);
    const box = () => q("[data-lr-findin]"), offers = () => qa("[data-lr-foundat]").map(n => text(n));
    chk("the names are not read before somebody uses the box", asked.indexOf("find") < 0, asked.join());
    chk("the box has a label, room for a thumb, and letters a phone does not zoom in on", /Type your barangay or town/.test(text(box().closest("label"))) && box().getBoundingClientRect().height >= 44 && parseFloat(getComputedStyle(box()).fontSize) >= 16);
    chk("the lists are three boxes a thumb can use", qa(".lr-area select").length === 3 && qa(".lr-area select").every(n => n.getBoundingClientRect().height >= 44));
    chk("both prices of both reports stand in one small table", /Full report ?₱499 ?₱999 ?Lighter report ?₱299 ?₱499/.test(text(".lr-prices tbody")), text(".lr-prices tbody"));
    type(box(), "zzqx"); await wait(150);
    chk("on a slow signal it says that the names are still on their way", /Loading/.test(text("[data-lr-foundsays]")) && !!release, text("[data-lr-foundsays]"));
    release(); await until(() => asked.indexOf("find") >= 0);
    chk("the list arrives under somebody who types: its words and the cursor stay", box().value === "zzqx" && document.activeElement === box(), box().value);
    await until(() => /No barangay by that name/.test(text("[data-lr-foundsays]")), 25000);
    chk("a name nobody has says so, and points to the lists", /No barangay by that name/.test(text("[data-lr-foundsays]")) && !offers().length && asked.filter(x => x === "find").length === 1, text("[data-lr-foundsays]") + asked.join());
    type(box(), "brgy 2 bauan"); await until(() => offers().length);
    chk("the first offer is the barangay meant, and a screen reader hears which one is marked", /^Barangay II ?Bauan, Batangas$/.test(offers()[0]) && box().getAttribute("aria-expanded") === "true" && box().getAttribute("aria-activedescendant") === "lr-found-0" && q("#lr-found-0").getAttribute("aria-selected") === "true", offers()[0]);
    chk("each offer is big enough for a thumb", qa("[data-lr-foundat]").every(n => n.getBoundingClientRect().height >= 44));
    type(box(), "san"); await until(() => offers().length > 2); key(box(), "ArrowDown"); key(box(), "ArrowDown"); key(box(), "ArrowUp");
    chk("the arrow keys move the mark", box().getAttribute("aria-activedescendant") === "lr-found-1" && q("#lr-found-1").getAttribute("aria-selected") === "true");
    key(box(), "Escape"); chk("Escape closes the offers", !shown(q("[data-lr-found]")));
    const before = parts();
    type(box(), "brgy 2 bauan"); await until(() => offers().length && /^Barangay II/.test(offers()[0])); const enter = key(box(), "Enter");
    await until(() => kept().place && kept().place.barangay === "Barangay II" && kept().pinOk === true);
    chk("Enter takes the marked one and does not send the form", enter.defaultPrevented && /step=1$|location-report$/.test(location.hash) && kept().place.town === "Bauan" && kept().pinOk === true && kept().light === false && Math.abs(kept().lat - 13.788) < 0.03, JSON.stringify([kept().place, kept().pinOk, kept().light, kept().lat, kept().lon, location.hash]));
    await until(() => shown(q("[data-lr-chosen]")) && /₱499/.test(text("[data-lr-chosen]")));
    chk("the lists fold to one card: the barangay, the people around, the report and its price", /Barangay II/.test(text("[data-lr-chosen]")) && /people within a 15 minute walk/.test(text("[data-lr-chosen]")) && /Full report/.test(text("[data-lr-chosen]")) && !shown(q(".lr-area")) && !shown(box()), text("[data-lr-chosen]"));
    q("[data-lr-rearea]").click(); await until(() => shown(box()));
    chk("Change opens the box and the lists again, with the answer still in them", shown(q(".lr-area")) && q("[data-lr-area-barangay]").value === "Barangay II");
    type(box(), "durungao bauan"); await until(() => /^Durungao/.test(offers()[0] || "")); q("#lr-found-0").click();
    await until(() => kept().place.barangay === "Durungao" && /₱299/.test(text("[data-lr-chosen]")));
    chk("a tap takes an offer too, and a spot of the lighter report says so with its price", kept().light === true && /Lighter report/.test(text("[data-lr-chosen]")) && /₱299/.test(text("[data-lr-chosen]")), text("[data-lr-chosen]"));

    /* ---- the lists, one after the other (an iPhone opens a list that a script puts the focus on) ---- */
    const touch = matchMedia("(pointer: coarse)").matches, focus = HTMLSelectElement.prototype.focus; let forced = 0;
    HTMLSelectElement.prototype.focus = function () { forced++; return focus.apply(this, arguments); };
    q("[data-lr-rearea]").click(); await until(() => shown(q(".lr-area")));
    const list = k => q("[data-lr-area-" + k + "]"), use = async (k, v) => { const n = list(k); focus.call(n); n.value = v; n.dispatchEvent(new Event("change", { bubbles: true })); await wait(400); return n === list(k) && n.isConnected && document.activeElement === n && n.value === v; };
    const one = await use("province", "Aurora"), towns = list("town").options.length, two = await use("town", "Baler"), three = list("barangay").options.length;
    chk("the list in use stays in place while the next one is filled, and no script puts the focus on a list", one && two && towns > 3 && three > 3 && forced === 0 && !list("barangay").disabled && qa(".lr-area label").length === 3 && Array.from(qa(".lr-area select")).map(n => n.getAttributeNames().filter(x => /area-/.test(x))[0]).join() === "data-lr-area-province,data-lr-area-town,data-lr-area-barangay", [one, two, towns, three, forced].join());
    const back = await use("province", "Batangas");
    chk("another province empties the two after it", back && list("town").value === "" && list("barangay").disabled, list("town").value);
    q("[data-lr-your]").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); await wait(60);
    chk("a missing answer goes to its list with a keyboard, and only into view on a touch screen", touch ? forced === 0 : document.activeElement === list("town"), forced);
    HTMLSelectElement.prototype.focus = focus;
    type(box(), "durungao bauan"); await until(() => /^Durungao/.test(offers()[0] || "")); q("#lr-found-0").click(); await until(() => kept().place.barangay === "Durungao" && shown(q("[data-lr-chosen]")));

    /* ---- the model grows with the answers ---- */
    const placed = parts();
    pick("tenure", "One I plan to rent"); await wait(60);
    const rent = q('[name="rent"]'); type(rent, "15000"); rent.dispatchEvent(new Event("change", { bubbles: true }));
    chk("the rent stands beside a peso sign and gets its comma", rent.value === "15,000" && /₱/.test(text(rent.closest("label"))), rent.value);
    pick("use_now", "House"); await wait(60); const house = parts(); pick("work", "Tear it down and build"); await wait(60);
    chk("the drawing gains the place, the house and the plan as they are answered", placed > before && house > placed && parts() !== house, [before, placed, house, parts()].join());
    chk("the drawing is hidden from a screen reader and says beside it what it is", qa(".lr-draw").every(n => n.getAttribute("aria-hidden") === "true") && /A drawing of your answers, not of your real lot/.test(text("[data-lr]")));
    q("[data-lr-your]").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); await until(() => q("[data-lr-slide]"));

    /* ---- the size slider ---- */
    const slide = q("[data-lr-slide]"), seen = [];
    chk("the slider has a name and room for a thumb", slide.getAttribute("aria-label").length > 5 && slide.getBoundingClientRect().height >= 44, slide.getBoundingClientRect().height);
    for (const v of [6, 16, 30]) { slide.focus(); slide.value = v; slide.dispatchEvent(new Event("input", { bubbles: true })); seen.push([q('[name="sqm"]').value, (q('[name="area"]:checked') || {}).value, slide.getAttribute("aria-valuetext")]); }
    chk("the slider fills the exact size, taps the size card and says it in words", seen[0][0] === "100" && seen[0][1] === "50 to 200 sqm" && seen[1][0] === "600" && seen[2][0] === "1.5 hectares" && /hectare/.test(seen[2][2]), JSON.stringify(seen));
    const typed = q('[name="sqm"]'); type(typed, "200"); 
    chk("a typed size moves the slider", Number(slide.value) === 9, slide.value);
    q(".lr-kinds summary").click(); await wait(50);
    chk("the kinds that fit are lit, and every one is named behind a tap", qa(".lr-kindpics i.on").length > 3 && qa(".lr-kinds li").filter(shown).length > 40, qa(".lr-kinds li").length);
    pick("road", "Main road"); await wait(80);

    /* ---- the report so far ---- */
    if (wide) chk("beside the form stand the drawing, each answer with a way back to it, and the price", shown(q("[data-lr-side] .lr-draw")) && /Durungao, Bauan, Batangas/.test(text("[data-lr-side]")) && /200 sqm/.test(text("[data-lr-side]")) && qa('[data-lr-side] a[href$="step=1"]').length > 0 && /₱299/.test(text("[data-lr-side]")) && !shown(q("[data-lr-sheetopen]")), text("[data-lr-side]"));
    else {
      const open = q("[data-lr-sheetopen]"), r = open.getBoundingClientRect(); open.focus(); open.click(); await until(() => q("[data-lr-sheet]").open);
      chk("on a phone the same stands in a sheet, one tap from the main button", r.width >= 44 && r.height >= 44 && /Durungao, Bauan, Batangas/.test(text("[data-lr-sheet]")) && /₱299/.test(text("[data-lr-sheet]")) && !!q('[data-lr-sheet] a[href$="step=1"]'), text("[data-lr-sheet]"));
      q("[data-lr-sheetclose]").click(); chk("it closes, and the keyboard is back on its button", !q("[data-lr-sheet]").open && document.activeElement === open);
    }
    if (!wide) q("[data-lr-sheetopen]").click();
    await wait(60);
    const holder = wide ? "[data-lr-side]" : "[data-lr-sheet]";
    q(holder + ' [data-lr-restart="ask"]').click(); await wait(40);
    chk("Start over asks once more before it clears", /This clears every answer/.test(text(holder)) && kept().lot.tenure === "One I plan to rent", text(holder));
    q(holder + ' [data-lr-restart="no"]').click(); await wait(40);
    chk("and keeps the answers when told to", /Saved on this device/.test(text(holder)) && kept().lot.tenure === "One I plan to rent");
    if (!wide) q("[data-lr-sheetclose]").click();
    chk("nothing is wider than the screen", document.documentElement.scrollWidth <= innerWidth + 1, document.documentElement.scrollWidth);

    /* ---- in Filipino ---- */
    const lang = () => q("[data-sf-lang]");
    if (lang()) {
      lang().click(); await wait(200); location.hash = "#/location-report?step=1"; await until(() => q("[data-lr-findin]") && /barangay/i.test(text("[data-lr]")) && !/Type your barangay/.test(text("[data-lr]")));
      chk("the new parts are in Filipino too", !/Type your barangay|Or pick from the lists|Price of a report|people within|Your report so far|Saved on this device|A drawing of/.test(text("[data-lr]")), (text("[data-lr]").match(/Type your barangay|Or pick from the lists|Price of a report|people within|Your report so far|Saved on this device|A drawing of/) || []).join());
      lang().click(); await wait(200);
    } else chk("the page can be read in Filipino", false, "no language button");
  } catch (e) {
    chk("test ran without error", false, String(e && e.stack || e));
  } finally {
    window.fetch = realFetch; localStorage.removeItem("esrealty_lr_form_v1");
    window.__msOk = window.__msChecks.length > 0 && window.__msChecks.every(c => c.ok);
    window.__msDone = true;
  }
})();
