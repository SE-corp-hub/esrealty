(async function () {
  var wait = function (ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); };
  var checks = [];
  function check(name, ok, detail) { checks.push({ name: name, ok: !!ok, detail: detail || "" }); }
  try {
    localStorage.removeItem("esrealty_v1");
    localStorage.removeItem("esrealty_user");
    document.querySelector("#auth-role").value = "super-admin";
    document.querySelector("#auth-test").click();
    await wait(800);
    window.__ESREALTY_GO('portfolio');
    await wait(700);
    document.querySelector('[data-ptab="ledger"]').click();
    await wait(500);

    var rowCount = function () { return document.querySelectorAll("[data-pf-ledger-row]").length; };
    var bodyText = function () { return document.body.textContent; };

    check("ledger tab renders import-presell action", !!document.querySelector("[data-pf-migrate-presell]"), "button");
    check("fresh seed ledger starts empty", rowCount() === 0, "rows=" + rowCount());

    document.querySelector("[data-pf-migrate-presell]").click();
    await wait(700);

    check("import posts exactly one collection", rowCount() === 1, "rows=" + rowCount());
    var row = document.querySelector("[data-pf-ledger-row]");
    var rowText = row ? row.textContent : "";
    var cells = row ? row.querySelectorAll("td") : [];
    check("migrated row is a posted cash-in", /Money in/.test(rowText) && /In the book/.test(rowText), "row");
    check("migrated row carries amount and label", cells.length >= 4 && cells[3].textContent.trim() === "\u20B195,000" && /pre-selling[^"]*: down payment 1/.test(row.getAttribute("data-search") || ""), cells.length >= 4 ? cells[3].textContent.trim() : "no cell");
    check("migrated row links the presell payment", cells[5].textContent.trim() !== "-" && /unit/.test(cells[5].textContent), "link");
    check("running balance after migration is 2.595M", cells.length >= 9 && cells[8].textContent.indexOf("\u20B12,595,000") >= 0, cells.length >= 9 ? cells[8].textContent : "no cell");
    check("ledger count reports one entry", document.getElementById("pf-ledger-count") && /^1 (of 1 )?records?$/.test(document.getElementById("pf-ledger-count").textContent), "count");
    check("import success toast shown", /1 payment of pre-selling units added/.test(bodyText()), "toast");
    check("audit trail records backfill event", /Brought in from Pre-selling/.test(bodyText()), "audit");

    document.querySelector('[data-ptab="overview"]').click();
    await wait(500);
    var html = document.querySelector("#content").textContent;
    var kvals = Array.prototype.map.call(document.querySelectorAll(".kpi"), function (k) {
      var label = k.querySelector(".k-label");
      var value = k.querySelector(".k-value");
      return (label ? label.textContent.trim() : "") + " = " + (value ? value.textContent.trim() : "");
    });
    var card = function (label) {
      var hit = kvals.filter(function (x) { return x.indexOf(label + " =") === 0; })[0] || "";
      return hit.slice(label.length + 3);
    };
    var over = document.querySelector("#content").textContent.replace(/\s+/g, " ");
    check("overview cash has the collection", /Cash you have\u20B12,595,000/.test(over), over.slice(0, 400));
    check("the account shows it came in", /In \u20B195,000, out \u20B10/.test(over), "in");
    check("what buyers still owe is unchanged (it was already paid)", /still owe you \u20B1190,000/.test(over), "owe");

    document.querySelector('[data-ptab="ledger"]').click();
    await wait(400);
    document.querySelector("[data-pf-migrate-presell]").click();
    await wait(700);
    check("re-import does not double count", rowCount() === 1, "rows=" + rowCount());
    check("re-import reports already in ledger", /already in the cash book/.test(bodyText()), "toast");
  } catch (e) {
    window.__msErr = String(e && e.stack || e);
  }
  window.__msChecks = checks;
  window.__msOk = !window.__msErr && checks.length > 0 && checks.every(function (c) { return c.ok; });
  window.__msDone = true;
})();