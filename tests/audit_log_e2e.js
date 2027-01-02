"use strict";
/* Change log screen (roadmap K3): Office > Change log, Super Admin only.
 * Runs in demo mode (no database), so it checks the screen itself: the page, the sentences, the
 * area filter, the CSV button, and that the people list is not shown beside the log. The read
 * the screen makes is locked in tests/audit_view_node.js. */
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
    window.__ESREALTY_GO('users'); await wait(900);

    chk("People shows who can sign in", !!q("#people-results") && qa("[data-person-open]").length > 0, qa("[data-person-open]").length);
    q('.office-page[data-office-go="log"]').click(); await wait(900);
    chk("the menu's Change log opens the log", !!q(".audit-log") && q('.office-page[data-office-go="log"]').getAttribute("aria-current") === "page", "");
    chk("the people list is not beside the log", !q("#people-results"), "");
    let rows = qa(".audit-log [data-audit-row]");
    chk("demo log shows five entries", rows.length === 5, "rows=" + rows.length);
    const text = rows.map(r => r.textContent).join("\n");
    chk("money entry reads as a sentence with pesos", /Posted ₱25,000 money in/.test(text), text.slice(0, 200));
    chk("lead status entry reads as a sentence", /Changed a lead from New to Contacted/.test(text), rows.map(r => r.textContent).join(" | ").slice(0, 400));
    chk("price change shows both prices", /Changed a listing price from ₱5,200,000 to ₱4,950,000/.test(text));
    chk("role change names the person", /role from agent to broker/.test(text));
    chk("every row says who and when", rows.every(r => r.querySelector("time").textContent.trim() !== "" && r.querySelector("div > span").textContent.trim() !== ""), "");
    chk("there are no raw event names on screen", !/lead_status|cash_posted|listing_price|role_changed/.test(text), "");
    chk("entries are newest first", /Posted/.test(rows[0].textContent) && /Created a lead/.test(rows[4].textContent), rows[0].textContent.slice(0, 60));

    // filters
    const chips = qa("[data-audit-group]");
    chk("five area filters", chips.length === 5 && chips[0].getAttribute("aria-pressed") === "true", chips.map(c => c.textContent).join());
    qa('[data-audit-group="money"]')[0].click(); await wait(700);
    rows = qa(".audit-log [data-audit-row]");
    chk("Money filter keeps only cash entries", rows.length === 1 && /Posted/.test(rows[0].textContent), "rows=" + rows.length);
    chk("the active filter is marked", q('[data-audit-group="money"]').getAttribute("aria-pressed") === "true" && q('[data-audit-group="all"]').getAttribute("aria-pressed") === "false", "");
    qa('[data-audit-group="leads"]')[0].click(); await wait(700);
    rows = qa(".audit-log [data-audit-row]");
    chk("Leads filter keeps the two lead entries", rows.length === 2, "rows=" + rows.length);
    qa('[data-audit-group="listings"]')[0].click(); await wait(700);
    chk("Listings filter keeps the price change", qa(".audit-log [data-audit-row]").length === 1, "");
    qa('[data-audit-group="all"]')[0].click(); await wait(700);
    chk("Everything shows all five again", qa(".audit-log [data-audit-row]").length === 5, "");

    // CSV
    let got = null;
    const origClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () { if (this.download) { got = { name: this.download, href: this.href }; return; } return origClick.apply(this, arguments); };
    q("[data-audit-csv]").click(); await wait(300);
    HTMLAnchorElement.prototype.click = origClick;
    const csv = got ? decodeURIComponent(got.href.replace(/^data:text\/csv;charset=utf-8,/, "")) : "";
    chk("CSV download starts with a dated file name", !!got && /^change-log-\d{4}-\d{2}-\d{2}\.csv$/.test(got.name), got && got.name);
    chk("CSV has a header and the five entries", csv.split("\r\n").filter(Boolean).length === 6 && /^"When \(UTC\)","Who","Area","What happened","Record"/.test(csv), csv.split("\r\n").length + " lines");
    chk("no more entries button when everything fits one page", !q("[data-audit-more]"), "");

    q('.office-page[data-office-go="people"]').click(); await wait(700);
    chk("back on People the log is gone and the list is back", !q(".audit-log") && !!q("#people-results"), "");
  } catch (e) {
    window.__msChecks.push({ name: "runner", ok: false, detail: (e && e.message || e) });
  }
  window.__msOk = window.__msChecks.every(c => c.ok);
  window.__msDone = true;
})();
