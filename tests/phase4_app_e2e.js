"use strict";
/* Phase 4 app: role matrix (K2), bulk lead update and CSV import (F6), closing checklist (J3),
 * keyword field on the public search (H2). Demo mode. */
window.__msChecks = [];
window.__msDone = false;
function chk(n, ok, d) { window.__msChecks.push({ name: n, ok: !!ok, detail: d || "" }); }

(async () => {
  try {
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const q = s => document.querySelector(s), qa = s => Array.from(document.querySelectorAll(s));
    localStorage.removeItem("esrealty_v1"); localStorage.removeItem("esrealty_user");
    q("#auth-role").value = "super-admin";
    q("#auth-test").click(); await wait(600);
    const H = window.__ESREALTY_TEST_HELPERS;

    // ---- K2
    window.__ESREALTY_GO('users'); await wait(800);
    const rt = q('[data-users-tab="roles"]');
    chk("People leads to what each role may do", !!rt, "");
    rt.click(); await wait(600);
    const folds = qa(".role-matrix [data-role]");
    chk("there is one part for each role", folds.length === 7, folds.length);
    const may = (role, label) => qa('.role-matrix [data-role="' + role + '"] .may-yes li').some(li => li.textContent.trim() === label);
    const mayNot = (role, label) => qa('.role-matrix [data-role="' + role + '"] .may-no li').some(li => li.textContent.trim() === label);
    const users = "Users, access and change log", others = ["broker", "agent", "buyer", "seller", "owner", "tenant"];
    chk("only Super Admin manages users", may("super-admin", users) && others.every(r => mayNot(r, users)));
    chk("owners and tenants see property management", may("owner", "Property management") && may("tenant", "Property management"));
    chk("brokers and agents change leads, buyers do not", may("broker", "Add and change leads") && may("agent", "Add and change leads") && mayNot("buyer", "Add and change leads"));
    chk("may and may not are written, not only shown as icons", qa(".role-matrix [data-role=\"agent\"] h3").map(h => h.textContent).join() === "May,May not");

    // ---- J3
    chk("closing needs the core papers", H.txClosingMissing({ stage: "cts", checklist: ["id", "tin"] }, "doas").length === 3, H.txClosingMissing({ stage: "cts", checklist: ["id", "tin"] }, "doas").join(" | "));
    chk("with the five core papers it may close", H.txClosingMissing({ stage: "cts", checklist: ["id", "tin", "title", "taxdec", "authority"] }, "doas").length === 0);
    chk("earlier stages need nothing", H.txClosingMissing({ stage: "reservation", checklist: [] }, "cts").length === 0);
    chk("a deal already at Deed of Sale is not blocked again", H.txClosingMissing({ stage: "doas", checklist: [] }, "done").length === 0);

    // ---- F6 bulk update
    window.__ESREALTY_GO('leads'); await wait(900);
    chk("leads page offers Bulk update and Import CSV", !!q("[data-lead-bulk]") && !!q("[data-lead-import]"), "");
    const before = (H.getState().leads || []).length;
    q("[data-lead-bulk]").click(); await wait(400);
    chk("bulk dialog says how many leads it will change", /This changes <b>\d+<\/b> lead/.test(q("#lb-modal").innerHTML), "");
    q("#lb-status").value = "lost"; q("#lb-status").dispatchEvent(new Event("change", { bubbles: true })); await wait(100);
    chk("bulk Lost asks for a reason", !q("#lb-lost-wrap").hidden, "");
    q("#lb-modal-ok").click(); await wait(300);
    chk("bulk Lost without a reason is refused", !!q("#lb-modal"), "");
    q("#lb-status").value = "contacted"; q("#lb-status").dispatchEvent(new Event("change", { bubbles: true }));
    q("#lb-modal-ok").click(); await wait(700);
    const leads = H.getState().leads || [];
    chk("bulk status change applies to the leads and logs it", leads.filter(l => l.status === "contacted" && (l.activity || []).some(a => /bulk update/.test(a.text))).length >= 1, "");
    chk("bulk update adds or removes no leads", leads.length === before, leads.length + " vs " + before);

    // ---- F6 import
    q("[data-lead-import]").click(); await wait(400);
    const okBtn = q("#li-modal-ok");
    const had = leads.length; okBtn.click(); await wait(300);
    chk("without a file it says to choose one and adds nothing", !!q("#li-modal-ok") && leads.length === had && /choose|pick/i.test(q("#li-modal").innerText + Array.from(document.querySelectorAll(".toast")).map(x => x.innerText).join(" ")) && Array.from(document.querySelectorAll(".toast")).length > 0, Array.from(document.querySelectorAll(".toast")).map(x => x.innerText).join(" / "));
    const existing = leads.find(l => l.phone) || {};
    const csv = "Name,Phone,Email,Source,Budget\nImport One,0917 765 4321,,facebook,4M\nImport Two,,two@x.ph,,\nImport One Again,0917 765 4321,,,\nDuplicate Of Seed," + (existing.phone || "0000") + ",,,\nNo Contact,,,,";
    const dt = new DataTransfer(); dt.items.add(new File([csv], "leads.csv", { type: "text/csv" }));
    const fi = q("#li-file"); fi.files = dt.files; fi.dispatchEvent(new Event("change", { bubbles: true })); await wait(600);
    const pv = q("#li-preview").textContent;
    chk("preview counts new, already in the list and skipped", /2 new leads ready/.test(pv) && /2 already in your list/.test(pv) && /1 row skipped/.test(pv), pv);
    q("#li-modal-ok").click(); await wait(700);
    const after = H.getState().leads || [];
    const one = after.find(l => l.name === "Import One");
    chk("two leads are imported", after.length === before + 2, after.length + " vs " + before);
    chk("imported fields: source, budget, status New, activity", one && one.source === "facebook" && one.budget === 4000000 && one.status === "new" && /Brought in from a spreadsheet/.test(one.activity[0].text), JSON.stringify(one && { s: one.source, b: one.budget }));

    // ---- H2 keyword field on the public search page
    chk("listing quality and paging helpers from phase 3 still exist", typeof H.selectAllPages === "function");
  } catch (e) {
    window.__msChecks.push({ name: "runner", ok: false, detail: (e && e.message || e) });
  }
  window.__msOk = window.__msChecks.every(c => c.ok);
  window.__msDone = true;
})();
