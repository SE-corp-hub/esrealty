"use strict";
/* The back office's new frame in the browser: six-item menu, page row, Today, search, Add, the way
   back to the old menu, and the roles that keep the old one. Runs at computer and phone width. */
window.__msChecks = [];
window.__msDone = false;
const check = (name, ok, detail = "") => window.__msChecks.push({ name, ok: !!ok, detail: String(detail) });
const wait = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, tries = 60) { for (let i = 0; i < tries; i++) { if (fn()) return true; await wait(100); } return !!fn(); }
const q = s => document.querySelector(s);
const qa = s => Array.from(document.querySelectorAll(s));
const seen = el => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
const phone = window.innerWidth <= 760;
const errors = [];
window.addEventListener("error", e => { if (e && e.error) errors.push(String(e.error.stack || e.message).slice(0, 300)); });
const role = async r => { const s = q("#user-role-select"); s.value = r; s.dispatchEvent(new Event("change", { bubbles: true })); await wait(400); };
const AREA = { "report-orders": "leads", log: "people", commission: "sales", cobroke: "sales", website: "people" };
const go = async id => { const area = AREA[id.split(":")[0]]; if (area && !q('.office-page[data-office-go="' + id.split(":")[0] + '"]')) { q('#office-nav [data-office-go="' + area + '"]').click(); await wait(250); } if (id.includes(":")) { const p = q('.office-page[data-office-go="' + id.split(":")[0] + '"]'); if (p) { p.click(); await wait(250); } } const b = qa('[data-office-go="' + id + '"]').find(seen) || q('[data-office-go="' + id + '"]'); if (b) b.click(); await wait(250); return !!b; };
const h1 = () => { const h = qa("#content h1").find(seen); return h ? h.textContent.trim() : ""; };

(async () => {
  try {
    location.hash = "#/home";
    window.confirm = () => true;
    await until(() => q("#auth-test"));
    ["esrealty_v1", "esrealty_user", "esrealty_office_menu"].forEach(k => localStorage.removeItem(k));
    check("the public site shows none of it", !document.body.classList.contains("office-new") && !seen(q("#office-tools")) && !seen(q("#office-tabs")));
    q("#auth-role").value = "super-admin";
    q("#auth-test").click();
    await until(() => q(".office-today"));
    await until(() => qa(".office-task").some(t => /Approve/.test(t.textContent)));

    /* ---- the frame ---- */
    const areas = qa("#office-nav .office-nav-item span").map(s => s.textContent.trim());
    check("six areas in the menu", areas.join() === "Today,Clients,Properties,Money,Tools,Office", areas.join());
    check("the old menu is out of sight but still there", !seen(q("#nav")) && !!q('#nav [data-view="leads"]'));
    if (phone) {
      check("bottom bar: four areas and More", qa("#tabbar .tabbar-item").map(b => b.textContent.trim()).join() === "Today,Clients,Properties,Money,More", q("#tabbar").textContent);
      q("[data-tab-more]").click(); await wait(400);
      check("More opens the drawer with all six", q("#sidebar").classList.contains("open") && qa("#office-nav .office-nav-item").every(seen));
      await go("people");
      check("a choice closes the drawer", !q("#sidebar").classList.contains("open"));
      await go("today");
    } else {
      const nav = q("#office-nav");
      check("the whole menu fits without scrolling", nav.scrollHeight <= nav.clientHeight + 1, nav.scrollHeight + " in " + nav.clientHeight);
    }

    /* ---- Today ---- */
    check("Today opens first, with the date and a count", h1() === "Today" && /thing/.test(q(".office-hero p").textContent), q(".office-hero p").textContent);
    const rows = qa(".office-task");
    check("the first thing to do is on the first screen", rows.length > 0 && rows[0].getBoundingClientRect().bottom < window.innerHeight, rows.length && rows[0].getBoundingClientRect().bottom);
    const order = qa(".office-group[data-level]").map(g => g.dataset.level).join();
    check("late, then today, then coming up", ["late,today,soon", "late,today", "today,soon"].includes(order), order);
    const waiting = qa('.office-group[data-level="late"] .office-task, .office-group[data-level="today"] .office-task').length;
    check("the menu shows the same count", q("#office-nav .office-count").textContent === String(waiting), q("#office-nav .office-count").textContent + " and " + waiting);
    check("no text on Today under 14px", qa(".office-today *").filter(e => seen(e) && Array.from(e.childNodes).some(n => n.nodeType === 3 && n.textContent.trim())).every(e => parseFloat(getComputedStyle(e).fontSize) >= 14));
    check("every button on Today is at least 44px high", qa(".office-today button, .office-today a").filter(seen).every(e => e.getBoundingClientRect().height >= 43.5));
    const lead = q('.office-task[data-lead] .office-task-open');
    const leadName = lead ? lead.querySelector("b").textContent.replace(/^(Call new lead|Call|Give) /, "").replace(/ to an agent$/, "") : "";
    if (lead) { lead.click(); await wait(400); }
    check("a lead opens from its row", !!leadName && q("#content").textContent.includes(leadName) && q("#topbar-title").textContent === "Clients", leadName);
    history.back(); await wait(600);
    check("Back returns to Today", h1() === "Today", h1());
    const rent = qa(".office-task-open").find(b => /Collect rent/.test(b.textContent));
    if (rent) { rent.click(); await wait(400); check("late rent opens the payments that are owed", h1() === "Rentals" && !!q('.office-show.active[data-pmtab="rent"]') && !!q('#pms-list [data-group="late"], #pms-list [data-group="check"]'), h1()); await go("today"); }

    /* ---- every page opens, named once, nothing pushed sideways ---- */
    const problems = []; let pages = 0;
    for (const a of qa("#office-nav [data-office-go]").map(b => b.dataset.officeGo)) {
      await go(a);
      for (const id of (qa(".office-page").map(b => b.dataset.officeGo).concat(qa(".office-page").length ? [] : [a]))) {
        await go(id);
        const parts = qa(".office-part").map(b => b.dataset.officeGo);
        for (const part of (parts.length ? parts : [id])) {
          const before = errors.length;
          if (parts.length) await go(part);
          pages++;
          const text = q("#content").innerText;
          const on = q(".office-page.active");
          if (!text.trim()) problems.push(part + ": empty");
          if (on && on.dataset.officeGo !== id) problems.push(part + ": the row marks " + on.dataset.officeGo);
          if (/\bundefined\b|\[object Object\]|\bNaN\b/.test(text)) problems.push(part + ": leaks " + RegExp.lastMatch);
          if (errors.length > before) problems.push(part + ": " + errors[errors.length - 1]);
          if (document.documentElement.scrollWidth > window.innerWidth + 2) problems.push(part + ": scrolls sideways");
          if (qa("#content [data-admin-tab], #content [data-ls-tab], #content .crm-switch").some(e => seen(e) && e.closest(".tabs-row, .crm-switch"))) problems.push(part + ": the old tab row is still there");
        }
      }
    }
    check("all " + pages + " pages open cleanly", pages >= 30 && !problems.length, problems.slice(0, 10).join(" || "));
    await go("report-orders");
    check("the page carries its own name", h1() === "Report orders", h1());
    await go("log");
    check("Change log is a page of its own", h1() === "Change log" && !seen(q(".users-directory")), h1());
    await go("commission"); await go("cobroke"); history.back(); await wait(600);
    check("Back steps between two pages of one old screen", h1() === "Commission", h1());
    await go("website:2");
    check("the site's contact details have a page", !!q("#edit-site-contact") && seen(q("#edit-site-contact")));
    q("#edit-site-contact").click(); await wait(300);
    check("and can be edited there", !!q("#site-contact-modal"));
    const cancel = q("[data-site-contact-cancel]"); if (cancel) cancel.click(); await wait(200);

    /* ---- search ---- */
    q("#office-search").click(); await wait(150);
    const input = q("#office-find-q");
    check("search opens ready to type", !!input && document.activeElement === input);
    const type = async v => { input.value = v; input.dispatchEvent(new Event("input", { bubbles: true })); await wait(60); };
    await type(leadName.split(" ")[0]);
    check("it finds the lead by first name", qa(".office-hit").some(h => h.textContent.includes(leadName)), leadName);
    await type("licen");
    check("it finds a page", qa(".office-hit").some(h => /Licences and permits/.test(h.textContent)));
    await type("zzzzz");
    check("it says so when nothing fits", /Nothing found/.test(q("#office-find-list").textContent));
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); await wait(100);
    check("Escape closes it", !q("#office-find") && !document.documentElement.classList.contains("modal-open"));
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "/", bubbles: true })); await wait(100);
    check("the / key opens it", !!q("#office-find"));
    const i2 = q("#office-find-q"); i2.value = "payouts"; i2.dispatchEvent(new Event("input", { bubbles: true }));
    i2.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); await wait(300);
    check("an old name still finds its page, and Enter opens it", h1() === "Commission" && !q("#office-find"), h1());

    /* ---- Add ---- */
    q("#office-add").click(); await wait(100);
    const adds = qa("#office-add-menu [data-office-add]").map(b => b.dataset.officeAdd).join();
    check("Add offers everything the role may add", adds === "lead,listing,sale,viewing,rent,person", adds);
    const m = q("#office-add-menu").getBoundingClientRect();
    check("the Add list stays on the screen", m.left >= 0 && m.right <= window.innerWidth && m.width > 0, m.left + " to " + m.right);
    document.body.click(); await wait(100);
    check("a tap elsewhere closes it", !seen(q("#office-add-menu")));
    for (const what of adds.split(",")) {
      q("#office-add").click(); q('[data-office-add="' + what + '"]').click(); await wait(450);
      const pop = qa(".modal-overlay:not(.hidden)").find(seen);
      check("Add " + what + " opens its form", !!pop && pop.querySelectorAll("input, select").length > 1);
      if (pop) { const x = Array.from(pop.querySelectorAll("button")).find(b => /^(cancel|close)$/i.test(b.textContent.trim())); if (x) x.click(); else pop.remove(); await wait(250); }
    }

    /* ---- one language switch covers the menu ---- */
    q("#language-toggle").click(); await wait(300);
    check("the menu turns to Filipino", /Mga kliyente/.test(q("#office-nav").textContent), q("#office-nav").textContent);
    q("#language-toggle").click(); await wait(300);

    /* ---- the way back ---- */
    await go("today");
    q("#office-switch").click(); await wait(400);
    check("Use the old menu brings it back", !document.body.classList.contains("office-new") && !q(".office-today") && qa("#nav .nav-item").length > 0 && !seen(q("#office-tools")) && /new menu/.test(q("#office-switch").textContent));
    check("and is remembered", localStorage.getItem("esrealty_office_menu") === "old");
    q("#office-switch").click(); await wait(400);
    check("and forward again", document.body.classList.contains("office-new") && !!q(".office-today"));

    /* ---- the other roles ---- */
    await role("agent");
    q("#office-add").click(); await wait(80);
    check("an agent adds only what an agent may", qa("[data-office-add]").map(b => b.dataset.officeAdd).join() === "lead,listing,viewing", qa("[data-office-add]").map(b => b.dataset.officeAdd).join());
    document.body.click();
    check("an agent's Today has no accounts or payouts", !qa(".office-task").some(t => /Approve|Renew|Collect rent/.test(t.textContent)));
    q("#office-search").click(); await wait(100);
    const i3 = q("#office-find-q"); i3.value = "people"; i3.dispatchEvent(new Event("input", { bubbles: true })); await wait(60);
    check("an agent's search does not show pages they cannot open", !qa(".office-hit").some(h => /^People/.test(h.textContent)));
    q("[data-office-find-close]").click();
    await role("broker");
    check("a broker starts from the same Today", (await go("today")) && h1() === "Today" && document.body.classList.contains("office-new"));
    for (const r of ["owner", "tenant", "buyer", "seller"]) {
      await role(r);
      check("the " + r + " keeps the old menu", !document.body.classList.contains("office-new") && !seen(q("#office-switch")) && !seen(q("#office-tools")));
    }
    check("no script errors", !errors.length, errors.slice(0, 3).join(" || "));
  } catch (e) {
    check("runner", false, e && e.stack ? e.stack : String(e));
  }
  window.__msOk = window.__msChecks.every(c => c.ok);
  window.__msDone = true;
})();
