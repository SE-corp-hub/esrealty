"use strict";
/* The two moving parts of Home and the photo viewer: the story ends on the figures the estimator gives, the budget map
 * agrees with the Value Guide town by town, and a property's photos open full screen and come back to the last one seen. */
window.__msChecks = []; window.__msDone = false;
(async () => {
  const c = (name, ok, detail) => window.__msChecks.push({ name, ok: !!ok, detail: String(detail === undefined ? "" : detail) });
  const q = (s) => document.querySelector(s), qa = (s) => Array.from(document.querySelectorAll(s)), wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (f, ms) => { for (let t = 0; t < ms; t += 100) { if (f()) return true; await wait(100); } return !!f(); };
  const digits = (el) => Number(((el && el.textContent) || "").replace(/\D/g, "")), near = (n) => Math.round(n / 1e4) * 1e4;
  try {
    location.hash = "#/home"; await wait(500); // the page is drawn again for the new address
    const EST = window.ESREALTY_EST, MAP = window.ESREALTY_MAP;

    /* ---- the story ---- */
    c("the story has its picture", await until(() => q(".sf-stage-scene svg") && digits(q('[data-sample="value"]')) > 0, 10000));
    const r = await EST.sample();
    const land = digits(q('[data-sample="land"]')), house = digits(q('[data-sample="house"]')), total = digits(q('[data-sample="value"]'));
    c("land and house add up to the figure of the estimator", total === near(r.marketGuideEstimate) && land === near(r.landValue) && land + house === total, land + " + " + house + " = " + total);
    const flow = !!q(".sf-flow"), whole = q('[data-at="2"]') || q(".sf-stage"), layers = (s) => whole.querySelectorAll(s).length;
    c("each layer stands for 200,000 pesos of land", layers('[data-piece="bir"], [data-piece="land"]') === Math.ceil(land / 2e5) && layers('[data-piece="bir"]') === Math.ceil(r.birZonalRatePerSqm * r.area / 2e5), layers('[data-piece="bir"], [data-piece="land"]'));
    c("the words carry the same figures for those who do not see the picture", q('[data-say="house"]').textContent.replace(/,/g, "").includes(String(house)) && q('[data-say="range"]').textContent.replace(/,/g, "").includes(String(near(r.high))) && q(".sf-stage").getAttribute("aria-hidden") === "true");
    c("the share of homes inside the range is the measured one", r.evidence.level !== "checked" || (q('[data-say="check"]').textContent.includes(Math.round(r.evidence.inBand * 100) + " of every 100") && q('[data-say="check"]').textContent.includes(String(r.evidence.records))), q('[data-say="check"]').textContent);
    const H = window.ESREALTY_HOME, eg = { bir: 6e5, land: 185e4, total: 395e4, low: 336e4, high: 498e4, records: 90, inBand: 61 };
    c("the picture at each step", H.moment(eg, 0).figure === "₱600,000" && H.moment(eg, 1).figure === "₱1,850,000" && H.moment(eg, 2).figure === "₱3,950,000" && /3\.36M to ₱4\.98M/.test(H.moment(eg, 3).figure) && /^61 of/.test(H.moment(eg, 4).figure), [0, 1, 2, 3, 4].map((p) => H.moment(eg, p).figure).join(" | "));
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches, steps = qa(".sf-story-step"), top = (el) => el.getBoundingClientRect().top + scrollY;
    c("phones and touch tablets get a picture in every step, a mouse gets the pinned one", flow === matchMedia("(max-width: 860px), (hover: none) and (pointer: coarse)").matches && qa(".sf-stage").length === (flow ? 5 : 1));
    if (flow) {
      /* An iPhone shakes a pinned box that is redrawn while the page scrolls (seen in a recording of 2027-01-01). */
      const stages = qa(".sf-stage"), said = [0, 1, 2, 3, 4].map((i) => H.moment({ bir: r.birZonalRatePerSqm * r.area, land, total, low: near(r.low), high: near(r.high), records: r.evidence.level === "checked" ? r.evidence.records : 0, inBand: Math.round(r.evidence.inBand * 100) }, i).figure);
      c("every picture says the figure of its own step before it is built", stages.every((s, i) => s.querySelector("strong").textContent === said[i]), stages.map((s) => s.querySelector("strong").textContent).join(" | "));
      c("no figure runs past its picture", stages.every((s) => s.scrollWidth <= s.clientWidth && s.querySelector("strong").scrollWidth <= s.querySelector("strong").clientWidth + 1), stages.map((s) => s.querySelector("strong").scrollWidth + "/" + s.querySelector("strong").clientWidth).join(" "));
      const pinned = qa("body *").filter((e) => /sticky|fixed/.test(getComputedStyle(e).position) && e.offsetHeight), places = stages.map(top), redrawn = [];
      const eye = new MutationObserver((l) => l.forEach((m) => redrawn.push((m.target.className.baseVal ?? m.target.className) || m.target.nodeName)));
      pinned.forEach((e) => eye.observe(e, { subtree: true, childList: true, attributes: true, characterData: true }));
      for (const s of stages) { window.scrollTo(0, top(s) - 150); await until(() => s.dataset.p === Number(s.dataset.at).toFixed(2), 4000); }
      c("each is built when it comes into view", stages.every((s, i) => s.dataset.p === i.toFixed(2)), stages.map((s) => s.dataset.p).join(" "));
      for (const s of stages.slice().reverse()) { window.scrollTo(0, top(s) - 300); await wait(60); }
      c("and stays built, in its place", stages.every((s, i) => s.dataset.p === i.toFixed(2) && Math.abs(top(s) - places[i]) < 1), stages.map((s, i) => s.dataset.p + "@" + Math.round(top(s) - places[i])).join(" "));
      c("nothing pinned is redrawn while the page scrolls", !redrawn.length && !pinned.some((e) => e.closest(".sf-guide-summary")), redrawn.length + " " + redrawn.slice(0, 3));
      eye.disconnect();
    } else if (!calm) {
      const p = () => Number(q(".sf-stage").dataset.p);
      window.scrollTo(0, top(steps[steps.length - 1]));
      const built = await until(() => p() > 3.5, 5000), late = p();
      window.scrollTo(0, top(steps[0]) - innerHeight * 0.4);
      c("scrolling builds it and scrolling back takes it apart", built && await until(() => p() < 1.5, 5000), late + " then " + p());
    }

    /* ---- the budget map ---- */
    q("#sf-budget").scrollIntoView(); await wait(300);
    const form = q("[data-budget]"), slider = form.querySelector('input[type="range"]');
    const set = (n) => { slider.value = n; slider.dispatchEvent(new Event("input", { bubbles: true })); };
    await until(() => q("[data-budget-all] li"), 8000);
    const figures = await EST.startingFigures(MAP.towns, "house_lot", 150);
    const lit = () => qa(".sf-budget-map [data-bm].bm-yes").map((g) => MAP.find(g.dataset.bm).name).sort().join();
    const due = (list, money) => MAP.towns.filter((t) => list[t.name] <= money).map((t) => t.name).sort().join();
    const money = () => digits(q("[data-budget-out]"));
    c("the towns within the budget are lit, no others", await until(() => lit() === due(figures, money()), 4000), lit());
    const some = lit().split(",").length;
    c("and counted", q("[data-budget-count]").textContent.startsWith(some + " of 34"), q("[data-budget-count]").textContent);
    set(slider.max);
    c("the largest budget reaches all 34", qa(".sf-budget-map .bm-yes[data-bm]").length === 34 && /^All 34/.test(q("[data-budget-count]").textContent), q("[data-budget-count]").textContent);
    set(0);
    c("the smallest reaches none, and says what is the lowest", lit() === "" && /lowest is/.test(q("[data-budget-count]").textContent), q("[data-budget-count]").textContent);
    c("the slider says its amount in pesos", /^₱[\d,]+$/.test(slider.getAttribute("aria-valuetext")), slider.getAttribute("aria-valuetext"));
    form.querySelector('[value="vacant_lot"]').click();
    const lots = await EST.startingFigures(MAP.towns, "vacant_lot", 150);
    c("lot only asks the guide again", await until(() => lit() === due(lots, money()) && digits(q("[data-budget-all] li b")) === Math.min(...Object.values(lots)), 4000), lit());
    c("the list has every town, lowest first", (() => { const n = qa("[data-budget-all] li b").map(digits); return n.length === 34 && n.every((v, i) => !i || v >= n[i - 1]); })());
    const nearest = q("[data-budget-near] button"); if (nearest) nearest.click();
    c("a town in the list shows on the map", nearest && q('.sf-budget-map [data-bm="' + nearest.dataset.budgetTown + '"]').classList.contains("is-on") && q(".sf-budget-map [data-bm-read]").textContent.includes("under your budget"), q(".sf-budget-map [data-bm-read]").textContent);
    form.querySelector('[value="house_lot"]').click();
    c("the page does not run off the side", document.documentElement.scrollWidth <= innerWidth + 1, document.documentElement.scrollWidth);

    /* ---- a card opens its property at once, and the photos go full screen ---- */
    const API = window.ESREALTY_LISTINGS_API, photo = (n) => ({ url: "https://example.invalid/" + n + ".jpg" });
    const home = { id: "viewer-1", title: "Photo test home", property_type: "house-and-lot", offer_type: "sale", display_price: 2500000, price: 2500000, city: "Lipa City", province: "Batangas", images: [photo(1), photo(2), photo(3)] };
    API.list = () => Promise.resolve({ data: [home], total: 1, page: 1, total_pages: 1 });
    let answer; API.get = () => new Promise((go) => { answer = go; });
    location.hash = "#/search";
    c("the card is there", await until(() => q('[data-sf-listing="viewer-1"]'), 6000));
    q('[data-sf-listing="viewer-1"]').click();
    c("its page opens before the full record arrives", await until(() => q(".sf-detail-copy h1") && /Photo test home/.test(q(".sf-detail-copy h1").textContent), 3000));
    await until(() => answer, 2000); answer({ data: Object.assign({}, home, { description: "The full record." }) });
    c("and takes the full record when it does", await until(() => /The full record/.test((q(".sf-description") || {}).textContent || ""), 3000));
    q("[data-sf-photos]").click(); await wait(200);
    const box = q("dialog.sf-viewer");
    c("the photos open full screen", box && box.open && box.getBoundingClientRect().width >= document.documentElement.clientWidth - 1 && /1 of 3/.test(q("[data-viewer-count]").textContent), box && box.getBoundingClientRect().width);
    box.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    c("the arrow key moves on", await until(() => /2 of 3/.test(q("[data-viewer-count]").textContent), 2000), q("[data-viewer-count]").textContent);
    q("[data-viewer-close]").click(); await wait(200);
    c("closing leaves the gallery on the photo last seen", !q("dialog.sf-viewer") && q(".sf-gallery [data-sf-carousel]").dataset.index === "1" && !document.documentElement.classList.contains("sf-viewer-open"), q(".sf-gallery [data-sf-carousel]").dataset.index);
  } catch (e) { c("runner", false, e && e.message); }
  window.__msOk = window.__msChecks.every((x) => x.ok); window.__msDone = true;
})();
