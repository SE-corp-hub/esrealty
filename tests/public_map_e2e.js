"use strict";
/* The map of Batangas in the browser: a tap on Home picks the town for the quick figure, the list and the map agree both
 * ways, and on Town prices a tap marks the town's row. */
window.__msChecks = []; window.__msDone = false;
(async () => {
  const c = (name, ok, detail) => window.__msChecks.push({ name, ok: !!ok, detail: String(detail || "") });
  const q = (s) => document.querySelector(s), wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (f, ms) => { for (let t = 0; t < ms; t += 100) { if (f()) return true; await wait(100); } return !!f(); };
  const tap = (el) => el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  try {
    location.hash = "#/home";
    c("home shows the map with 34 towns", await until(() => document.querySelectorAll(".sf-hero-map [data-bm]").length === 34, 8000));
    const town = () => q(".sf-quick [data-quick-muni]");
    await until(() => town().options.length > 30, 8000);
    tap(q('.sf-hero-map [data-bm="lipa-city"]'));
    c("a tap picks the town in the list", await until(() => /lipa/i.test(town().value), 3000), town().value);
    c("and the figure appears", await until(() => /₱[\d,]{6,}/.test(q(".sf-quick-figure").textContent), 8000), q(".sf-quick-figure").textContent);
    c("the map names the town and says it is a tax reference", /Lipa City/.test(q("[data-bm-read]").textContent) && /tax reference/i.test(q("[data-bm-read]").textContent), q("[data-bm-read]").textContent);
    const list = town(); // asked for again: the figure may redraw the card
    list.value = Array.from(list.options).find((o) => /^bauan$/i.test(o.text.trim())).value;
    list.dispatchEvent(new Event("change", { bubbles: true }));
    c("the list marks the town on the map", await until(() => q('.sf-hero-map [data-bm="bauan"]').classList.contains("is-on") && document.querySelectorAll(".sf-hero-map path.is-on").length === 1, 3000), town().value + " / " + Array.from(document.querySelectorAll(".sf-hero-map path.is-on")).map((e) => e.dataset.bm));
    const box = q(".sf-hero-map svg").getBoundingClientRect();
    c("the map stays inside the page", box.left >= -1 && box.right <= innerWidth + 1, box.left + " to " + box.right);

    location.hash = "#/prices";
    c("Town prices shows the bank map", await until(() => q('[data-bm-root="bank"]'), 8000));
    tap(q('[data-bm-root="bank"] [data-bm="lipa-city"]'));
    c("a tap marks the row of that town", await until(() => { const r = q("tr.is-on"); return r && /Lipa/.test(r.textContent); }, 3000));
  } catch (e) { c("runner", false, e && e.message); }
  window.__msOk = window.__msChecks.every((x) => x.ok); window.__msDone = true;
})();
