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
    c("the list marks the town on the map", await until(() => q('.sf-hero-map [data-bm="bauan"]').classList.contains("is-on") && document.querySelectorAll(".sf-hero-map [data-bm].is-on").length === 1, 3000), town().value + " / " + Array.from(document.querySelectorAll(".sf-hero-map [data-bm].is-on")).map((e) => e.dataset.bm));
    const box = q(".sf-hero-map svg").getBoundingClientRect();
    c("the map stays inside the page", box.left >= -1 && box.right <= innerWidth + 1, box.left + " to " + box.right);

    /* The switch trades the tax value for bank prices, and the towns change height. */
    const height = (slug, root) => { const m = /translateY\((-?[\d.]+)px\)/.exec(q(root + ' [data-bm="' + slug + '"] .bm-town').getAttribute("style")); return m ? -m[1] : 0; };
    const before = height("lipa-city", ".sf-hero-map");
    q('[data-hero-view="bank"]').click();
    c("the switch shows bank prices", await until(() => q(".sf-hero-map .bm").dataset.bmRoot === "built" && height("lipa-city", ".sf-hero-map") !== before, 8000), before + " to " + height("lipa-city", ".sf-hero-map"));
    c("the chosen town stays chosen and leads to Town prices", q('.sf-hero-map [data-bm="bauan"]').classList.contains("is-on") && q("[data-bm-read] a").getAttribute("href") === "#/prices?town=bauan");
    q('[data-hero-view="bir"]').click();
    c("and back to the tax value", height("lipa-city", ".sf-hero-map") === before && /tax reference/i.test(q("[data-bm-read]").textContent));

    location.hash = "#/prices?town=lipa-city";
    c("Town prices opens on the town that was asked for", await until(() => { const r = q("tr.is-on"); return r && /Lipa/.test(r.textContent) && q('.sf-prices-map [data-bm="lipa-city"].is-on'); }, 8000));
    const lead = () => q(".sf-prices-table tbody tr").dataset.town, column = () => Array.from(document.querySelectorAll(".sf-prices-table tbody tr:not(.is-thin) .sf-price-cell b")).map((e) => Number(e.textContent.replace(/\D/g, "")));
    const falls = (list) => list.length > 2 && list.every((n, i) => !i || n <= list[i - 1]);
    c("the towns are ranked by price", falls(column()), column().join());
    q('[data-price-kind="vacant"]').click();
    c("the switch ranks vacant lots, on the map too", await until(() => q(".sf-prices-map .bm").dataset.bmRoot === "vacant" && falls(column()), 3000), column().join());
    c("the town stays marked", q('tr[data-town="LIPA CITY"]').classList.contains("is-on"));
    q('[data-price-sort="name"]').click();
    const names = Array.from(document.querySelectorAll(".sf-prices-table tbody tr")).map((r) => r.dataset.town);
    c("sorting by name", names.join() === names.slice().sort((a, b) => a.localeCompare(b)).join(), names.join());
    q('[data-price-kind="built"]').click();
    tap(q('.sf-prices-map [data-bm="bauan"]'));
    c("a tap on the map marks the row of that town", await until(() => { const r = q("tr.is-on"); return r && /Bauan/.test(r.textContent); }, 3000));
    q('[data-price-town="LIPA CITY"]').click();
    c("a town pressed in the table is marked on the map", q('.sf-prices-map [data-bm="lipa-city"]').classList.contains("is-on"));
    c("the page does not run off the side", document.documentElement.scrollWidth <= innerWidth + 1, document.documentElement.scrollWidth);
  } catch (e) { c("runner", false, e && e.message); }
  window.__msOk = window.__msChecks.every((x) => x.ok); window.__msDone = true;
})();
