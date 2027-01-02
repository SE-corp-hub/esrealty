"use strict";
/* Agent websites, Phases 2 and 3 in the back office, in demo mode so this runs offline:
   the Verified checks in the licence check, an agent on each side of a deal with the client's say,
   review links from closed deals, Reviews under Website, town rules in Lead routing, and a
   one-time reply to a review in My website. Desktop and phone widths in CI. */
window.__msChecks = [];
window.__msDone = false;
function chk(n, ok, d) { window.__msChecks.push({ name: n, ok: !!ok, detail: d || "" }); }
(async () => {
  try {
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const q = s => document.querySelector(s);
    const qa = s => Array.from(document.querySelectorAll(s));
    const text = s => ((q(s) || {}).textContent || "").replace(/\s+/g, " ");
    const signIn = async role => {
      localStorage.removeItem("esrealty_v1"); localStorage.removeItem("esrealty_user");
      location.hash = "";
      q("#auth-role").value = role;
      q("#auth-test").click(); await wait(900);
    };
    const go = async view => { window.__ESREALTY_GO(view); await wait(900); };
    const tab = async name => { (q('[data-users-tab="' + name + '"]') || q('.office-page[data-office-go="' + ({ routing: "sharing", reviews: "website" })[name] + '"]')).click(); await wait(700); };

    // Sign-up: brokers and agents give their licence number; agents also name their broker.
    localStorage.removeItem("esrealty_v1"); localStorage.removeItem("esrealty_user");
    q("#auth-tab-register").click(); await wait(200);
    chk("sign-up asks no licence number until a broker or agent role is chosen", q("#auth-prc-field").style.display === "none" && q("#auth-broker-field").style.display === "none");
    q("#auth-request-role").value = "agent"; q("#auth-request-role").dispatchEvent(new Event("change")); await wait(100);
    chk("an agent is asked for the licence number and supervising broker", q("#auth-prc-field").style.display === "" && q("#auth-broker-field").style.display === "");
    q("#auth-request-role").value = "broker"; q("#auth-request-role").dispatchEvent(new Event("change")); await wait(100);
    chk("a broker only for the licence number", q("#auth-prc-field").style.display === "" && q("#auth-broker-field").style.display === "none");
    q("#auth-tab-login").click(); await wait(200);
    chk("the fields hide again on Login", q("#auth-prc-field").style.display === "none");

    // An agent replies once to a published review.
    await signIn("agent");
    await go("website");
    chk("My website lists the agent's published reviews", /Client reviews/.test(text(".site-reviews")) && /asking price was too high/.test(text(".site-reviews")));
    const replyBtn = q("[data-site-reply]");
    q(".site-reviews textarea").value = "Salamat po, Jun!";
    replyBtn.click(); await wait(600);
    chk("a reply is posted once and can no longer be edited", /Your reply: Salamat po, Jun!/.test(text(".site-reviews")) && !q("[data-site-reply]") && !q(".site-reviews textarea"));
    chk("the editor explains when the record and reviews show", /closed deals that name you, and reviews our office published/.test(text(".site-editor")));
    chk("This month shows the typical first reply, or when it will show", /Typical first reply \(90 days\)\s*Shows after 5 leads/.test(text(".site-month")));
    // Publish (demo), then download the QR code for print.
    const callBox = q("#site-c-call"); callBox.value = "0917 123 4567"; callBox.dispatchEvent(new Event("input", { bubbles: true })); await wait(100);
    q("[data-site-publish]").click(); await wait(900);
    chk("the page address is the Worker's /agents/ link", /\/agents\/[a-z0-9-]+$/.test(text("[data-site-address]")) && !/#\/agents/.test(text("[data-site-address]")), text("[data-site-address]"));
    const downloads = [];
    const realClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () { if (this.download) downloads.push({ name: this.download, href: this.href }); else realClick.call(this); };
    q("[data-site-qr]").click(); await wait(1500);
    HTMLAnchorElement.prototype.click = realClick;
    chk("Download QR saves a PNG named after the page", downloads.length === 1 && /-qr\.png$/.test(downloads[0].name) && /^blob:/.test(downloads[0].href), JSON.stringify(downloads));
    chk("the QR library loads only when asked", !!window.qrcode && !!document.querySelector('script[src^="vendor/qrcode/qrcode.min.js"]'));
    // Filipino.
    q("#language-toggle").click(); await wait(600);
    chk("in Filipino, My page reads Aking pahina", /Aking pahina/.test(text(".site-editor h1")) && /I-download ang QR/.test(text(".site-editor")) && /Opisina/.test(text("#topbar-title")), text("#topbar-title"));
    q("#language-toggle").click(); await wait(600);
    chk("and back in English", /^My page$/.test(text(".site-editor h1").trim()));

    // A Super Admin records the Verified checks.
    await signIn("super-admin");
    await go("users");
    await tab("approved");
    const openPerson = async id => { const row = q('[data-person-open="' + id + '"]'); if (row) row.click(); await wait(400); };
    await openPerson("demo-approved-1");
    q('[data-licence-check="demo-approved-1"]').click(); await wait(300);
    chk("the licence check offers the two Verified checks, unticked", !!q("#lc-id") && !!q("#lc-phone") && !q("#lc-id").checked && !q("#lc-phone").checked && /Do not keep a copy of the ID/.test(text("#lc-modal")));
    const nextYear = new Date().getFullYear() + 1; // a date in this year is written without its year
    q("#lc-no").value = "0012345"; q("#lc-name").value = "Ana M. Lopez"; q("#lc-until").value = nextYear + "-08-31";
    const bk = q("#lc-broker"); if (bk) bk.checked = true;
    q("#lc-id").checked = true;
    q("[data-lc-save]").click(); await wait(700);
    const card = () => q(".office-item");
    chk("one check alone does not make Verified", new RegExp("Good until .*" + nextYear).test(text("[data-licence-chip]")) && !card().querySelector("[data-verified-chip]"));
    q('[data-licence-check="demo-approved-1"]').click(); await wait(300);
    chk("the ID check stays ticked when the box opens again", q("#lc-id").checked === true);
    q("#lc-phone").checked = true;
    q("[data-lc-save]").click(); await wait(700);
    chk("both checks show Verified on the account", !!card().querySelector("[data-verified-chip]"));

    await tab("pending");
    const withNumber = qa("[data-person-open]").map(x => x.getAttribute("data-person-open"));
    let given = "";
    for (const id of withNumber) { await openPerson(id); given = given || text("[data-signup-prc]"); }
    chk("a pending broker's sign-up licence number shows on their page", given === "0098765", given);

    // Reviews: the published rule, then publish one.
    await tab("reviews"); { const r = qa(".office-part").find(b => /^Reviews/.test(b.textContent.trim())); if (r) { r.click(); await wait(600); } }
    chk("Reviews shows the published rule", /Our review rule/.test(text("#reviews")) && /never decline a review because it is critical/.test(text("#reviews")));
    chk("a sent review waits for a Super Admin", /Waiting for you/.test(text("#reviews")) && qa('[data-review-moderate="approved"]').length === 1 && !/On the website/.test(text("#reviews")));
    q('[data-review-moderate="approved"]').click(); await wait(700);
    chk("publishing moves it to Published", /No review is waiting/.test(text("#reviews")) && /On the website \(1\)/.test(text("#reviews")) && !!q('[data-review-moderate="rejected"]'));

    // Lead routing: a town rule.
    await tab("routing");
    chk("Lead routing has town rules for Value Guide requests", /One town, its own people/.test(text("#routing")) && !q(".rt-town-list"));
    q("#rt-town").value = "lipa-city"; q("#rt-town").dispatchEvent(new Event("change", { bubbles: true }));
    const person = q('[data-rt-town-person][value="demo-approved-2"]');
    person.checked = true;
    q("[data-rt-town-set]").click(); await wait(500);
    chk("a town rule lists the town and its people", /Lipa City\s*Marco Villanueva/.test(text(".rt-town-list")), text(".rt-town-list"));
    q("#rt-enabled").checked = true;
    q("[data-routing-save]").click(); await wait(700);
    chk("saving keeps the rule, even with no broker ticked", /Lipa City\s*Marco Villanueva/.test(text(".rt-town-list")) && q("#rt-enabled").checked);
    q("#rt-town").value = "lipa-city"; q("#rt-town").dispatchEvent(new Event("change", { bubbles: true })); await wait(100);
    chk("choosing a town ticks the people already set for it", q('[data-rt-town-person][value="demo-approved-2"]').checked === true);
    q('[data-rt-town-remove="lipa-city"]').click(); await wait(400);
    chk("a rule can be removed", !q(".rt-town-list"));

    // A deal with an agent on each side and the client's say, then a review link once it closes.
    await go("transactions");
    q('[data-tx-open="tx-seed-2"]').click(); await wait(700);
    q("[data-tx-edit]").click(); await wait(400);
    chk("the deal form names a buyer's agent and a seller's agent from the team", !!q("#tx-buyer-agent") && !!q('#tx-buyer-agent option[value="demo-approved-1"]') && !!q('#tx-seller-agent option[value="demo-approved-2"]'));
    chk("the client's choices start unticked", q("#tx-show-deal").checked === false && q("#tx-show-price").checked === false);
    chk("a deal is a sale or a rental", !!q('#tx-kind option[value="rental"]') && q("#tx-kind").value === "sale");
    q("#tx-buyer-agent").value = "demo-approved-1"; q("#tx-seller-agent").value = "demo-approved-2";
    q("#tx-show-deal").checked = false; q("#tx-show-price").checked = true;
    q("[data-tx-save]").click(); await wait(700);
    chk("the deal shows both agents, counted but not listed (price alone is not enough)",
      /Buyer's agent\s*Ana Lopez/.test(text(".office-item")) && /Seller's agent\s*Marco Villanueva/.test(text(".office-item")) && /Counted, not listed/.test(text(".office-item")), text(".office-item").slice(0, 400));
    chk("an open deal has no review link", !q("[data-tx-review]"));
    ["title", "taxdec", "authority"].forEach(k => { const box = q('[data-tx-chk="tx-seed-2"][data-chk-key="' + k + '"]'); if (box && !box.checked) box.click(); });
    await wait(300);
    q("[data-tx-advance]").click(); await wait(700);
    const links = qa("[data-tx-review]");
    chk("a closed deal offers a review link for each agent on it", links.length === 2 && /Review link for Ana Lopez/.test(links[0].textContent), links.map(l => l.textContent).join(" | "));
    links[0].click(); await wait(500);
    chk("the review link is shown to copy, and says it works once for 30 days", /#\/review\/[0-9a-z]{64}$/.test((q("#rv-link") || {}).value || "") && /works once, for 30 days/.test(text("#rv-modal")));
    q("[data-rv-close]").click(); await wait(200);
    q("[data-tx-edit]").click(); await wait(400);
    q("#tx-kind").value = "rental";
    q("[data-tx-save]").click(); await wait(700);
    chk("a rental says so and names the tenant's and landlord's agents", /Rental/.test(text(".office-item")) && /Tenant's agent\s*Ana Lopez/.test(text(".office-item")) && /Landlord's agent\s*Marco Villanueva/.test(text(".office-item")));
    chk("no sideways scroll", document.documentElement.scrollWidth <= window.innerWidth + 2, document.documentElement.scrollWidth + " > " + window.innerWidth);
  } catch (e) {
    chk("test ran without error", false, String(e && e.stack || e));
  } finally {
    window.__msOk = window.__msChecks.length > 0 && window.__msChecks.every(c => c.ok);
    window.__msDone = true;
  }
})();
