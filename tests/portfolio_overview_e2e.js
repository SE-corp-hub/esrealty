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
    document.querySelector('[data-view="portfolio"]').click();
    await wait(700);
    var html = document.querySelector("#content").textContent;
    var figures = {};
    Array.prototype.forEach.call(document.querySelectorAll("#content .office-sums > div, #content .office-facts > div, #content .office-lines li"), function (d) {
      var k = d.querySelector("dt, b, span"), v = d.querySelector("dd") || d.querySelector(":scope > b"), n = d.querySelector("p");
      if (k && v) figures[k.textContent.trim()] = v.textContent.trim() + (n ? " | " + n.textContent.trim() : "");
    });
    var all = JSON.stringify(figures);
    check("what it is worth is marked as an estimate", /^\u20B1[\d,]+ \| 2 properties, an estimate$/.test(figures["What it is worth"] || ""), all);
    check("the cash is what the cash book holds", figures["Cash you have"] === "\u20B12,500,000 | In 1 account", all);
    check("worth after the loans is an estimate too", / \| An estimate$/.test(figures["Worth after the loans"] || ""), all);
    check("money still to come from pre-selling buyers", /still owe you \u20B1190,000/.test(html), html.slice(0, 600));
    check("the next payments are listed with their dates", /Equity 2 of 24Due [A-Z][a-z]{2} \d/.test(html), "sched");
    check("each account shows its balance", /Cash on HandStarted with \u20B12,500,000/.test(html), "account");
    check("nothing is being built, and it says so", /Nothing is being built\./.test(html), "building");
    check("sold before they are built", figures["Units sold before they are built"] === "\u20B118,150,000" || /Units sold before they are built\u20B118,150,000/.test(html), all);
    check("profit still expected is an estimate, profit made is not", /Profit still expected, an estimate/.test(html) && /Profit already made\u20B10/.test(html), "profit");
    check("nothing late is announced on a fresh start", !/late/i.test(html), "clean");
    check("no horizontal scroll", document.documentElement.scrollWidth <= window.innerWidth + 2, "sw=" + document.documentElement.scrollWidth + " vw=" + window.innerWidth);
  } catch (e) {
    window.__msErr = String(e && e.stack || e);
  }
  window.__msChecks = checks;
  window.__msOk = !window.__msErr && checks.length > 0 && checks.every(function (c) { return c.ok; });
  window.__msDone = true;
})();