"use strict";
/* Property Management phone screens and the remaining fixes (2026-10-17),
   on the demo sample data:
   - P1: four figures, a "needs attention" row, counts on the sections; phones
     pick the section from a list and fold the filters behind "Filters";
   - P4: every row button says what it does;
   - B25: a unit or lease whose lease has ended can be archived;
   - B26: the owner portal's net matches the reports tab;
   - P8 / B28: a tenant's page says what is owed in words, from the ledger;
   - S6: a receipt photo stored as a private file opens from a "Photo" button;
   - S8: drop-down values are escaped. */
window.__msChecks = [];
window.__msDone = false;
const check = (name, ok, detail = "") => window.__msChecks.push({ name, ok: !!ok, detail: String(detail) });
const wait = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, tries = 60) { for (let i = 0; i < tries; i++) { if (fn()) return true; await wait(100); } return !!fn(); }
const q = s => document.querySelector(s);
const qa = s => Array.from(document.querySelectorAll(s));
const phone = window.innerWidth <= 760;
const visible = el => !!el && el.offsetParent !== null && getComputedStyle(el).display !== "none";
const tab = async name => { const t = q('[data-pmtab="' + name + '"]'); if (t) t.click(); await wait(450); };
const setRole = async role => { const rs = q("#user-role-select"); if (rs) { rs.value = role; rs.dispatchEvent(new Event("change", { bubbles: true })); await wait(600); } window.__ESREALTY_GO('pms'); await wait(600); };

(async () => {
  try {
    location.hash = "#/home";
    window.confirm = () => true;
    await until(() => q("#auth-test"));
    localStorage.removeItem("esrealty_v1"); localStorage.removeItem("esrealty_user");
    q("#auth-role").value = "super-admin";
    q("#auth-test").click();
    await until(() => q("#content") && q("#content").children.length > 0);
    await wait(400);
    window.__ESREALTY_GO('pms');
    await wait(800);
    const S = window.__ESREALTY_TEST_HELPERS.getState();
    const L = window.ESPMSLEDGER;

    // P1: four parts, and the rent of each tenant first
    check("four parts, Rent first", qa(".office-show[data-pmtab]").map(b => b.dataset.pmtab).join() === "rent,homes,repairs,reports" && !!q('.office-show.active[data-pmtab="rent"]'), qa(".office-show[data-pmtab]").map(b => b.textContent).join());
    const owe = q('#pms-list [data-group="late"] .office-row');
    // The sample lease has nothing overdue for a day or two each time its start date falls just after a due day.
    const behind = S.pms.leases.some(l => !l.archived && L.ledger(l, S.pms.payments, L.today()).overdue > 0);
    check("a late tenant stands under Late, with the days", behind ? !!owe && /Late by \d+ days?/.test(owe.textContent) : !owe, (owe ? owe.textContent : "none") + " behind=" + behind);
    q('[data-pms-row="rent"]').click(); await wait(400);
    check("a tenant opens with what to do, the lease and the payments", !!q(".office-item [data-next]") && /The lease and the tenant/.test(q(".office-item").textContent) && /Paid so far/.test(q(".office-item").textContent));
    check(phone ? "phone: the tenant has the whole screen" : "desktop: the list stays beside it", phone ? !visible(q(".office-list")) && visible(q("[data-pms-back]")) : visible(q(".office-list")) && !visible(q("[data-pms-back]")));
    if (phone) { q("[data-pms-back]").click(); await wait(400); }
    // Every table is still there, under More.
    await tab("tenants");
    check("choosing a table opens it", S.pmsTab === "tenants" && /Tenants/.test(q(".office-table-title").textContent) && !!q("#pms-list table"));
    await tab("payments"); const f = q("#pms-filter-status"); f.value = "owed"; f.dispatchEvent(new Event("change", { bubbles: true })); await wait(400);
    check("the payments table can show only what is owed", S.pmsStatusFilter === "owed" && (!behind || qa("[data-pms-markpaid]").length > 0) && qa("#pms-list [data-pms-edit]").length === 0);

    // P1: filters fold on a phone, with chips for what is active
    const statusSel = q("#pms-filter-status");
    if (phone) {
      check("phone: filters folded until asked", !visible(statusSel) && visible(q("[data-pms-filters]")));
      const chip = q('[data-pms-unfilter="status"]');
      check("phone: the active filter shows as a chip", !!chip && /Owed/.test(chip.textContent), chip ? chip.textContent : "none");
      q("[data-pms-filters]").click(); await wait(150);
      check("phone: Filters opens the drop-downs", visible(q("#pms-filter-status")));
      if (chip) { q('[data-pms-unfilter="status"]').click(); await wait(400); }
      check("phone: removing the chip clears the filter", S.pmsStatusFilter === "" && !q('[data-pms-unfilter="status"]'));
    } else {
      check("desktop: filters shown inline", visible(statusSel) && !visible(q("[data-pms-filters]")));
      statusSel.value = ""; statusSel.dispatchEvent(new Event("change", { bubbles: true })); await wait(400);
    }
    check("no sideways scroll on the payments section", document.documentElement.scrollWidth <= window.innerWidth + 2, document.documentElement.scrollWidth);

    // P4: labelled row buttons
    for (const t of ["properties", "units", "owners", "tenants", "leases", "payments", "maintenance", "expenses", "documents"]) {
      await tab(t);
      const edits = qa("#pms-list [data-pms-edit]"), arch = qa("#pms-list [data-pms-archive]");
      const ok = edits.every(b => /Edit/.test(b.textContent)) && arch.every(b => /Archive|Delete/.test(b.textContent));
      if (!ok || !edits.length) check("row buttons are labelled on " + t, ok && edits.length > 0, edits.length + " edit buttons");
      if (phone && document.documentElement.scrollWidth > window.innerWidth + 2) check("no sideways scroll on " + t, false, document.documentElement.scrollWidth);
    }
    check("row buttons are labelled on every section", !window.__msChecks.some(c => /row buttons are labelled on (?!every)/.test(c.name)));

    // S8: an id with a quote stays intact in the property filter
    S.pms.properties.unshift({ id: 'p"x<1', title: "Quote Test", owner_id: "", createdAt: Date.now(), archived: false });
    await tab("units");
    const opt = qa("#pms-filter-property option").find(o => o.textContent === "Quote Test");
    check("drop-down values are escaped", !!opt && opt.value === 'p"x<1', opt ? opt.value : "missing");
    S.pms.properties.shift();

    // B26: owner portal net equals the reports tab
    await tab("reports");
    const lease = S.pms.leases.find(l => l.id === "l-seed-1");
    const propTitle = (S.pms.properties.find(p => p.id === lease.property_id) || {}).title;
    const incomeRow = qa("#pms-list tr").find(tr => tr.cells.length === 7 && tr.cells[0].textContent === propTitle);
    const reportNet = incomeRow ? incomeRow.cells[6].textContent.replace(/[^0-9-]/g, "") : "";

    // P8 / B28: what a tenant reads first
    await setRole("tenant");
    const led = L.ledger(lease, S.pms.payments.filter(p => !p.archived), L.today()), peso = v => "₱" + Number(v).toLocaleString("en-US");
    const says = q('[data-home="rent"]');
    check("tenant: the first box says what is late, in words", !!says && (led.overdue > 0 ? says.textContent.indexOf("You owe " + peso(led.overdue)) >= 0 && /due on/.test(says.textContent) : /due on|is paid/.test(says.textContent)), says ? says.textContent : "none");
    const wantRows = led.months.filter(m => m.balance > 0 && (m.due <= L.today() || m.key === L.today().slice(0, 7))).length, owedRows = qa('[data-home="bills"] li').length;
    check("tenant: several unpaid months are listed one by one", owedRows === (wantRows > 1 ? wantRows : 0), owedRows + " vs " + wantRows);
    check("tenant: statement button", !!q('.office-lease [data-pms-print="lease:l-seed-1"]'));
    check("tenant: one main button", qa("#content .btn-primary").filter(visible).length === 1);
    check("tenant: no demo wording for a linked tenant", !/demo account|test account/i.test(q("#content").textContent));
    check("tenant: no sideways scroll", document.documentElement.scrollWidth <= window.innerWidth + 2, document.documentElement.scrollWidth);

    // P8 / B26: what an owner reads first
    await setRole("owner");
    const sums = qa("#content .office-sums > *");
    check("owner: four figures", sums.length === 4, sums.length);
    check("owner: what is left matches the reports", !!reportNet && sums.some(k => k.textContent.replace(/[^0-9-]/g, "").indexOf(reportNet) >= 0), sums.map(k => k.textContent).join(" | ") + " vs " + reportNet);
    const secs = qa("#content details.office-fold[data-fold]");
    check("owner: the long lists are folded, tenants are not", secs.length >= 3 && secs.some(d => !d.open) && !!q('[data-home="tenants"]') && !q('[data-home="tenants"]').closest("details"), secs.map(d => (d.open ? "+" : "-") + d.querySelector("summary").textContent).join(" "));
    check("owner: bank account is masked", !/\b\d{8,}\b/.test(q("#content").textContent) && /account ending in \d{4}/.test(q("#content").textContent));
    check("owner: no sideways scroll", document.documentElement.scrollWidth <= window.innerWidth + 2, document.documentElement.scrollWidth);

    // S6: a receipt stored as a private file
    await setRole("super-admin");
    S.pms.payments[0].proofPath = "payments/" + S.pms.payments[0].id + "/x.jpg";
    delete S.pms.payments[0].proof;
    await tab("leases"); await tab("payments");
    const rb = qa("[data-pms-proof]").find(b => /Photo/.test(b.textContent));
    check("stored receipt photo shows a Photo button", !!rb);
    if (rb) { rb.click(); await wait(300); check("stored receipt opens a viewer", !!q("#pms-proof-view")); const c = q("[data-proof-close]"); if (c) c.click(); await wait(150); }

    // B25: ended leases don't block archiving
    lease.status = "terminated"; lease.terminated_on = "2026-01-31"; lease.end = lease.end || "2027-01-01";
    await tab("units");
    const unitId = lease.unit_id;
    const ab = q('[data-pms-archive="unit:' + unitId + '"]');
    if (ab) { ab.click(); await until(() => qa(".modal-overlay button").some(b => /^\s*Archive\s*$/.test(b.textContent)), 20); const ok = qa(".modal-overlay button").find(b => /^\s*Archive\s*$/.test(b.textContent)); if (ok) ok.click(); await wait(400); }
    const unit = S.pms.units.find(u => u.id === unitId);
    check("a unit whose lease ended can be archived", !!unit && unit.archived === true, unit ? String(unit.archived) : "no unit");
  } catch (e) {
    check("runner", false, e && e.stack ? e.stack.slice(0, 300) : e);
  }
  window.__msOk = window.__msChecks.every(c => c.ok);
  window.__msDone = true;
})();
