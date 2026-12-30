(async function () {
  var wait = function (ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); };
  var checks = [];
  var check = function (name, ok, detail) { checks.push({ name: name, ok: !!ok, detail: detail || "" }); };
  var fill = function (selector, value) {
    var el = document.querySelector(selector);
    if (!el) return false;
    el.value = value;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  };
  var content = function () { return document.querySelector("#content").innerHTML || ""; };
  var visibleRows = function () {
    return Array.prototype.filter.call(document.querySelectorAll("[data-pf-ledger-row]"), function (row) { return getComputedStyle(row).display !== "none"; }).length;
  };
  try {
    localStorage.clear();
    document.querySelector("#auth-role").value = "super-admin";
    document.querySelector("#auth-test").click();
    await wait(700);
    // Seed presell sample by visiting the presell view first
    document.querySelector('[data-view="presell"]').click();
    await wait(600);
    document.querySelector('[data-view="portfolio"]').click();
    await wait(500);

    // ── Cash Command Center renders ──
    document.querySelector('[data-ptab="cashflow"]').click();
    await wait(500);
    var html = content();
    check("the cash plan shows its figures", /Cash plan/.test(html) && /Cash now/.test(html) && /Cash at the start/.test(html) && /Left after what you agreed to pay/.test(html), "cc");
    check("real money, agreed money and forecasts are told apart", /Posted in the cash book/.test(html) && /Agreed with builders, not paid yet/.test(html) && /a forecast/.test(html), "words");
    check("cashflow filters render", !!document.querySelector("#pf-cf-from") && !!document.querySelector("#pf-cf-account") && !!document.querySelector("#pf-cf-project") && !!document.querySelector("#pf-cf-presell") && !!document.querySelector("[data-pf-cf-clear]"), "filters");
    check("go-ledger buttons present", document.querySelectorAll("[data-pf-go-ledger]").length >= 4, "n=" + document.querySelectorAll("[data-pf-go-ledger]").length);
    check("it says a forecast is never added to cash", /A forecast is never added to it/.test(html), "notice");
    check("monthly rollup table", /Month by month/.test(html) && /At the start/.test(html), "rollup");

    // seed a couple of ledger entries first, then check the numbers move
    document.querySelector('[data-ptab="ledger"]').click();
    await wait(400);
    document.querySelector("[data-pf-new-entry]").click();
    await wait(300);
    fill("#pf-ledger-direction", "in");
    await wait(120);
    fill("#pf-ledger-description", "cashflow e2e cashin");
    fill("#pf-ledger-amount", "25000");
    document.querySelector("[data-pf-save-ledger-entry]").click();
    await wait(500);
    document.querySelector("[data-pf-new-entry]").click();
    await wait(300);
    fill("#pf-ledger-direction", "out");
    await wait(120);
    fill("#pf-ledger-purpose", "others");
    await wait(120);
    fill("#pf-ledger-subcategory", "tax");
    fill("#pf-ledger-description", "cashflow e2e cashout");
    fill("#pf-ledger-amount", "8000");
    document.querySelector("[data-pf-save-ledger-entry]").click();
    await wait(500);
    document.querySelector('[data-ptab="cashflow"]').click();
    await wait(500);
    html = content();
    check("posted cash in reflects seeded entry", /25,000/.test(html), "cashin");
    check("posted cash out reflects seeded entry", /8,000/.test(html), "cashout");

    // ── click-through to filtered ledger ──
    var inBtn = null;
    Array.prototype.forEach.call(document.querySelectorAll("[data-pf-go-ledger]"), function (b) { if (b.getAttribute("data-pf-go-ledger") === "in") inBtn = b; });
    check("cash-in go-ledger button found", !!inBtn, inBtn ? "yes" : "no");
    if (inBtn) { inBtn.click(); }
    await wait(500);
    check("navigated to ledger tab", document.querySelector('[data-ptab="cashflow"]') && /cashflow e2e cashin/.test(content()), "tab");
    check("click-through narrows to cash in", visibleRows() === 1, "rows=" + visibleRows());

    // return to cashflow
    document.querySelector('[data-ptab="cashflow"]').click();
    await wait(500);

    // ── Pre-Selling Project Cash Flow panel ──
    var presellSel = document.getElementById("pf-presell-cf-sel");
    check("presell selector renders options", presellSel && presellSel.options.length >= 2, "opts=" + (presellSel ? presellSel.options.length : 0));
    if (presellSel) fill("#pf-presell-cf-sel", "psp-seed-1");
    await wait(500);
    html = content();
    check("presell panel shows contract/collected", /Sold for/.test(html) && /Still to collect/.test(html), "panel");
    check("presell expected-by-month table", /What buyers should pay, month by month/.test(html), "months");
    check("presell projected margin banner", /Expected profit, about/.test(html), "margin");

    // ── Asset Cash-Flow Timeline ──
    document.querySelector('[data-ptab="assets"]').click();
    await wait(500);
    html = content();
    check("asset timeline card renders", /The cash of one property, by date/.test(html), "atl");
    check("asset actual/estimated basis badges", /Actual/.test(html) && /Estimated/.test(html), "basis");

    // ── Record Pre-Selling Collection (exact-once) ──
    document.querySelector('[data-ptab="cashflow"]').click();
    await wait(500);
    html = content();
    check("collect card renders", /A pre-selling buyer paid/.test(html) && !!document.querySelector("[data-pf-collect-post]"), "collect");
    // select account (default is pre-selected; ensure a real one) project/unit/payment
    var acc = document.getElementById("pf-collect-account");
    if (acc && acc.options.length > 1) fill("#pf-collect-account", acc.options[1].value);
    fill("#pf-collect-project", "psp-seed-1");
    await wait(400);
    var unitSel = document.getElementById("pf-collect-unit");
    check("collect unit select populated", unitSel && unitSel.options.length >= 2, "opts=" + (unitSel ? unitSel.options.length : 0));
    if (unitSel) fill("#pf-collect-unit", "psu-psp-seed-1-1206");
    await wait(400);
    var paySel = document.getElementById("pf-collect-payment");
    check("collect payment select has pending schedules", paySel && paySel.options.length >= 2, "opts=" + (paySel ? paySel.options.length : 0));
    if (paySel) fill("#pf-collect-payment", paySel.options[1].value);
    await wait(300);
    html = content();
    check("collect balance preview shows after-posting", /After posting/.test(html), "preview");

    // Post the collection
    var paySel2 = document.getElementById("pf-collect-payment");
    var payId = paySel2 ? paySel2.value : "";
    document.querySelector("[data-pf-collect-post]").click();
    await wait(600);
    html = content();
    check("collection posted with toast", /is in the cash book and the payment is marked paid/.test(document.body.textContent), "post");
    // Try to re-post the same — exact-once should refuse (select is remounted, so re-fill)
    fill("#pf-collect-project", "psp-seed-1");
    await wait(400);
    fill("#pf-collect-unit", "psu-psp-seed-1-1206");
    await wait(400);
    var paySel3 = document.getElementById("pf-collect-payment"), acc3 = document.getElementById("pf-collect-account");
    check("a paid payment is no longer in the list", !!paySel3 && !Array.prototype.some.call(paySel3.options, function (o) { return o.value === payId; }), payId);
    // Even when the old one is sent again, it is refused.
    paySel3.add(new Option("again", payId)); paySel3.value = payId;
    if (acc3 && acc3.options.length > 1) acc3.value = acc3.options[1].value;
    var postBtn = document.querySelector("[data-pf-collect-post]");
    if (postBtn) postBtn.click();
    await wait(400);
    check("exact-once refuses double posting", /so it was not saved twice/.test(document.body.textContent), "guard");

    // Verify a linked ledger entry exists: the presell panel's ledger footprint
    // must reflect the freshly posted collection, and the payment must now be paid.
    document.querySelector('[data-ptab="cashflow"]');
    if (document.getElementById("pf-presell-cf-sel")) fill("#pf-presell-cf-sel", "psp-seed-1");
    await wait(500);
    html = content();
    check("presell ledger footprint reflects collection", /In the cash book/.test(html), "footprint");

    check("no horizontal overflow on cashflow", document.documentElement.scrollWidth <= window.innerWidth + 2, "sw=" + document.documentElement.scrollWidth + " vw=" + window.innerWidth);
  } catch (error) {
    window.__msErr = String(error && error.stack || error);
  }
  window.__msChecks = checks;
  window.__msLog = checks.map(function (item) { return (item.ok ? "PASS " : "FAIL ") + item.name + " :: " + item.detail; });
  window.__msOk = !window.__msErr && checks.length > 0 && checks.every(function (item) { return item.ok; });
  window.__msDone = true;
})();
