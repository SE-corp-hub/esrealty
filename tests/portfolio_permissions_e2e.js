(async function () {
  var wait = function (ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); };
  var checks = [];
  var check = function (name, ok, detail) { checks.push({ name: name, ok: !!ok, detail: detail || "" }); };
  var setRole = async function (role) {
    var sel = document.querySelector("#user-role-select");
    if (sel) { sel.value = role; sel.dispatchEvent(new Event("change", { bubbles: true })); }
    await wait(500);
  };
  var inMenu = function () { return window.__ESREALTY_MENU().indexOf("portfolio") >= 0; };
  try {
    localStorage.removeItem("esrealty_v1");
    localStorage.removeItem("esrealty_user");
    document.querySelector("#auth-role").value = "super-admin";
    document.querySelector("#auth-test").click();
    await wait(700);

    check("My investments is in the super admin's menu", inMenu());
    window.__ESREALTY_GO("portfolio");
    await wait(600);
    check("portfolio view renders for super-admin", /My investments/.test(((document.querySelector("#content h1") || {}).textContent || "")), ((document.querySelector("#content h1") || {}).textContent || ""));
    check("no read-only banner for super-admin", !document.querySelector(".pf-ro-banner"), document.querySelector(".pf-ro-banner") ? "banner" : "none");
    check("overview write button present", !!document.querySelector("[data-pf-new-acc]"), "new-acc");
    document.querySelector('[data-ptab="ledger"]').click();
    await wait(400);
    check("ledger write buttons present", !!document.querySelector("[data-pf-new-entry]") && !!document.querySelector("[data-pf-migrate-presell]"), "buttons");
    check("no owner-only labels for super-admin", !/owner only/.test(document.querySelector("#content").textContent), "labels");

    await setRole("broker");
    check("My investments is not in the menu of the broker", !inMenu());
    check("broker is not left on portfolio view", !/My investments|^Portfolio/.test(((document.querySelector("#content h1") || {}).textContent || "")), ((document.querySelector("#content h1") || {}).textContent || ""));
    check("broker never renders portfolio content", !document.querySelector(".pf-ledger-shell") && !document.querySelector(".pf-perm-denied"), "content");
    check("broker lands on an allowed view", !!document.querySelector("#topbar-title") && document.querySelector("#topbar-title").textContent.length > 0, document.querySelector("#topbar-title").textContent);

    await setRole("buyer");
    check("My investments is not in the menu of the buyer", !inMenu());
    check("buyer is not on portfolio view", !/My investments|^Portfolio/.test(((document.querySelector("#content h1") || {}).textContent || "")), ((document.querySelector("#content h1") || {}).textContent || ""));

    await setRole("owner");
    check("My investments is not in the menu of the owner", !inMenu());
    check("owner is not on portfolio view", !/My investments|^Portfolio/.test(((document.querySelector("#content h1") || {}).textContent || "")), ((document.querySelector("#content h1") || {}).textContent || ""));

    await setRole("super-admin");
    check("My investments is back in the super admin's menu", inMenu());
    check("no horizontal overflow", document.documentElement.scrollWidth <= window.innerWidth + 2, "sw=" + document.documentElement.scrollWidth + " vw=" + window.innerWidth);
  } catch (error) {
    window.__msErr = String(error && error.stack || error);
  }
  window.__msChecks = checks;
  window.__msLog = checks.map(function (item) { return (item.ok ? "PASS " : "FAIL ") + item.name + " :: " + item.detail; });
  window.__msOk = !window.__msErr && checks.length > 0 && checks.every(function (item) { return item.ok; });
  window.__msDone = true;
})();