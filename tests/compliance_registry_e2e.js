(async function () {
  var log = [], checks = [], ok;
  window.__msLog = log; window.confirm = () => true;
  setTimeout(function(){ log.push("WD"); window.__msDone = true; }, 90000);
  var wait = ms => new Promise(r => setTimeout(r, ms));
  function has(sel){ return !!document.querySelector(sel); }
  function txt(sel){ const el = document.querySelector(sel); return el ? el.textContent : ""; }
  try {
    localStorage.removeItem("esrealty_v1"); localStorage.removeItem("esrealty_user");
    document.querySelector("#auth-role").value = "super-admin";
    document.querySelector("#auth-test").click(); await wait(600);
    var go = async id => { document.querySelector('.office-nav-item[data-office-go="people"]').click(); await wait(500); document.querySelector('.office-page[data-office-go="' + id + '"]').click(); await wait(800); };
    var rows = () => Array.prototype.slice.call(document.querySelectorAll("[data-permit-open]")), rowOf = t => rows().find(r => r.textContent.indexOf(t) >= 0), item = () => txt(".office-item").replace(/\s+/g, " ");
    var openRow = async t => { rowOf(t).click(); await wait(400); };
    var day = n => { var d = new Date(Date.now() + n * 86400000); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); };
    await go("permits");
    checks.push({ name: "the page lists the licences and permits", ok: rows().length >= 5 && !!rowOf("PRC Real Estate Broker License") && !!rowOf("Buyer Protection Bond"), detail: "rows=" + rows().length });
    checks.push({ name: "sample rows say they are examples, and never warn", ok: rows().every(r => /Example/.test(r.textContent)) && !/Ran out \d+ day/.test(txt("#permit-results")), detail: txt("#permit-results").replace(/\s+/g, " ").slice(0, 160) });
    await openRow("Buyer Protection Bond");
    checks.push({ name: "an example offers to put in the real one", ok: /This is only an example/.test(item()) && has(".office-item [data-comp-edit]"), detail: item().slice(0, 160) });

    var fill = async (name, number, until) => { document.querySelector("#cmp-name").value = name; document.querySelector("#cmp-number").value = number; document.querySelector("#cmp-expires").value = until; document.querySelector("[data-comp-save]").click(); await wait(800); };
    document.querySelector("[data-comp-add]").click(); await wait(500);
    checks.push({ name: "add modal opens", ok: has("#cmp-modal") && has("#cmp-name"), detail: "modal" });
    document.querySelector("#cmp-type").value = "bir_reg";
    await fill("BIR COR, Test Branch", "COR-9999", day(500));
    checks.push({ name: "the added one opens, good for now", ok: !!rowOf("BIR COR, Test Branch") && /COR-9999/.test(item()) && /Nothing to do yet/.test(item()), detail: item().slice(0, 160) });
    document.querySelector("[data-comp-add]").click(); await wait(400);
    await fill("Mayor's permit, Test Branch", "MP-1", day(30));
    checks.push({ name: "30 days left is under Renew within 60 days, with the next step", ok: /30 days left/.test(rowOf("Mayor's permit, Test Branch").textContent) && /Renew it before/.test(item()) && /Renew within 60 days/.test(txt("#permit-results")), detail: item().slice(0, 160) });
    document.querySelector("[data-comp-add]").click(); await wait(400);
    await fill("Bond, Test Branch", "B-1", day(-4));
    var first = rows()[0].textContent;
    checks.push({ name: "one that ran out says so", ok: /Ran out 4 days ago/.test(rowOf("Bond, Test Branch").textContent) && /Renew it now/.test(item()), detail: first });

    // Today asks for the two that need work, and not for the examples.
    document.querySelector('.office-nav-item[data-office-go="today"]').click(); await wait(700);
    var today = txt("#content");
    checks.push({ name: "Today asks for the two that need renewing, not the good one", ok: /Bond, Test Branch/.test(today) && /Mayor's permit, Test Branch/.test(today) && !/BIR COR, Test Branch/.test(today), detail: today.replace(/\s+/g, " ").slice(0, 200) });

    await go("permits"); await openRow("Bond, Test Branch");
    document.querySelector(".office-next [data-comp-edit]").click(); await wait(400);
    checks.push({ name: "I have the new one opens it with its number", ok: has("#cmp-modal") && document.querySelector("#cmp-number").value === "B-1", detail: "" });
    document.querySelector("#cmp-expires").value = day(365); document.querySelector("[data-comp-save]").click(); await wait(800);
    checks.push({ name: "with a new end date it is good again", ok: !/Ran out/.test(rowOf("Bond, Test Branch").textContent) && /Nothing to do yet/.test(item()), detail: item().slice(0, 120) });
    // The test driver says yes to the question by itself (cdp_driver_runner.js).
    document.querySelector(".office-item [data-comp-del]").click(); await wait(900);
    checks.push({ name: "deleting takes it off the list", ok: !rowOf("Bond, Test Branch"), detail: rows().length });
    document.querySelector('#nav [data-view="leads"]').click(); await wait(900);
    var addLead = document.querySelector("[data-lead-new]");
    log.push("leadNew=" + !!addLead);
    checks.push({ name: "canonical source vocabulary (whatsapp/viber/google/site)", ok: !!addLead, detail: "open lead editor to check source options" });
    if (addLead) {
      addLead.click(); await wait(600);
      var srcSel = document.querySelector("#ld-source");
      var opts = srcSel ? Array.prototype.slice.call(srcSel.options).map(o => o.value) : [];
      log.push("sources=" + opts.join(","));
      checks.push({ name: "source vocabulary includes new canonical sources", ok: ["whatsapp", "viber", "google", "site"].every(s => opts.indexOf(s) >= 0), detail: opts.join(",") });
      document.querySelector("[data-lead-cancel]").click(); await wait(300);
    }
    ok = checks.every(c => c.ok) && checks.length > 8;
  } catch (e) { log.push("ERR:" + e.message); ok = false; }
  window.__msChecks = checks; window.__msOk = ok; window.__msDone = true;
})();