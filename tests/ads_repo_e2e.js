(async function () {
  var log = [], checks = [], ok;
  window.__msLog = log; window.confirm = () => true;
  setTimeout(function(){ log.push("WD"); window.__msDone = true; }, 90000);
  var wait = ms => new Promise(r => setTimeout(r, ms));
  function has(sel){ return !!document.querySelector(sel); }
  function txt(sel){ const el = document.querySelector(sel); return el ? el.textContent : ""; }
  function stored(){ try { return JSON.parse(localStorage.getItem("esrealty_v1") || "{}") || {}; } catch(e){ return {}; } }
  function lsAdsTab(){ return document.querySelector('.office-page[data-office-go="ads"]'); }
  function lsCatTab(){ return document.querySelector('.office-page[data-office-go="listings"]'); }
  try {
    localStorage.removeItem("esrealty_v1"); localStorage.removeItem("esrealty_user");
    document.querySelector("#auth-role").value = "super-admin";
    document.querySelector("#auth-test").click(); await wait(600);
    window.__ESREALTY_GO('listings'); await wait(900);
    checks.push({ name: "Market is a page beside Listings", ok: !!lsAdsTab() && !!lsCatTab(), detail: "" });
    var lsNew = document.querySelector("[data-ls-new]");
    log.push("lsNew=" + !!lsNew);
    checks.push({ name: "can add a listing (UI)", ok: !!lsNew, detail: lsNew ? "add button" : "missing" });
    if (lsNew) {
      lsNew.click(); await wait(600);
      checks.push({ name: "listing editor opens", ok: has("#ls-modal") && has("#ls-title"), detail: "editor" });
      document.querySelector("#ls-title").value = "Azumi Cascadia 3BR House & Lot — Silang, Cavite";
      document.querySelector("#ls-m-city").value = "Lipa"; // the town is always chosen on purpose
      document.querySelector("#ls-price").value = "5600000"; document.querySelector("#ls-published").checked = false;
      document.querySelector("[data-ls-save]").click(); await wait(1200);
      log.push("cards after add=" + document.querySelectorAll("[data-ls-open]").length + " stored=" + (stored().listings || []).length);
      checks.push({ name: "listing created and persisted", ok: (stored().listings || []).length >= 1, detail: "saved locally+cloud" });
    }
    var adsFresh = lsAdsTab();
    log.push("adsFresh=" + !!adsFresh);
    checks.push({ name: "Market is still there after adding a listing", ok: !!adsFresh, detail: adsFresh ? "tab" : "missing" });
    if (adsFresh) adsFresh.click(); await wait(900);
    checks.push({ name: "Market opens on what can be shared: listings, services and tools", ok: /No listing is on the website yet/.test(txt("#content")) && /Services/.test(txt("#content")) && has('[data-mk-open^="service|"]'), detail: txt("#content").slice(0, 300) });
    document.querySelector('[data-ads-show="ads"]').click(); await wait(400);
    checks.push({ name: "no posts yet: it says what to do", ok: /No posts yet/.test(txt("#content")) && has("[data-ad-pick]"), detail: "empty + make a post" });
    document.querySelector('[data-ads-show="from"]').click(); await wait(500);
    checks.push({ name: "where the leads come from is a table", ok: /Where your leads come from/.test(txt("#content")) && !!document.querySelector("#content table.data"), detail: "sample leads" });
    checks.push({ name: "it shows how long the first answer took, in words", ok: /First answer after/.test(txt("#content")) && /\d+ (minute|hour|day)s?/.test(txt("#content table.data")), detail: txt("#content table.data").slice(0, 200) });
    document.querySelector('[data-ads-show="ads"]').click(); await wait(500);
    window.__ESREALTY_TEST_HELPERS.getState().listings.forEach(l => { l.isPublished = true; }); // now on the website
    document.querySelector("[data-ad-pick]").click(); await wait(500);
    var pickRow = document.querySelector('[data-mk-open^="listing|"]');
    checks.push({ name: "Make a post lists the created listing", ok: !!pickRow, detail: txt("#content").slice(0, 200) });
    pickRow.click(); await wait(700);
    checks.push({ name: "the words are ready, with a picture to download", ok: has("#mk-words") && /Azumi Cascadia|house and lot/i.test(document.querySelector("#mk-words").value) && has('[data-mk-do="save"]'), detail: (document.querySelector("#mk-words") || {}).value });
    var taglish = document.querySelector("#mk-words").value;
    document.querySelector('[data-mk-set="lang|en"]').click(); await wait(300);
    checks.push({ name: "another language writes the words again", ok: document.querySelector("#mk-words").value !== taglish && document.querySelector("#mk-words").value.length > 40, detail: document.querySelector("#mk-words").value.slice(0, 120) });
    document.querySelector("[data-mk-rows], .mk-more").click(); await wait(300);
    document.querySelector('[data-mk-set="channel|lamudi"]').click(); await wait(300);
    document.querySelector('[data-mk-do="later"]').click(); await wait(900);
    checks.push({ name: "kept for later: the words to copy, then I posted it", ok: /Not posted yet/.test(txt("#content")) && has("[data-ad-pub]") && has("[data-ad-copy]") && document.querySelectorAll("#content .btn-primary").length === 1, detail: txt("#content").slice(0, 300) });
    document.querySelector("[data-ad-pub]").click(); await wait(900);
    var stLive = stored();
    var pubAd = (stLive.ads || [])[0] || {};
    log.push("afterPublish status=" + pubAd.status + " posted=" + /Posted/.test(txt("#content")) + " disclosure=" + /Listed by/.test(String(pubAd.caption || "")));
    checks.push({ name: "publish appends legal disclosure + goes live", ok: pubAd.status === "posted" && /Posted/.test(txt(".office-list")) && /Listed by/.test(String(pubAd.caption || "")), detail: "live + disclosure appended to caption" });
    checks.push({ name: "ads persist to localStorage", ok: Array.isArray(stLive.ads) && (stLive.ads || []).length >= 1, detail: "ads array saved" });
    var catalogTab = lsCatTab();
    if (catalogTab) catalogTab.click(); await wait(800);
    var firstCard = document.querySelector("[data-ls-open]");
    var wid = firstCard ? firstCard.getAttribute("data-ls-open") : "";
    log.push("catalog cards=" + document.querySelectorAll("[data-ls-open]").length + " wid=" + wid);
    checks.push({ name: "catalog shows created listing", ok: !!firstCard, detail: "first card" });
    if (firstCard) {
      firstCard.click(); await wait(1000);
      var detailTxt = txt("#content");
      checks.push({ name: "the broker line is in what visitors read", ok: /What visitors read/.test(detailTxt) && /Listed by/.test(detailTxt), detail: "brokerage disclosure line" });
      checks.push({ name: "copy-ad button in detail", ok: has("[data-ls-ad-copy]"), detail: "copy button" });
      if (has("[data-ls-ad-copy]")) { document.querySelector("[data-ls-ad-copy]").click(); await wait(500); checks.push({ name: "copy-ad works", ok: /copied|Azumi Cascadia/i.test(document.body.textContent), detail: "toast or fallback caption shown" }); }
      // The WhatsApp button is for buyers: the office sees its own page for the listing.
      var asRole = async function (r) { var s = document.querySelector("#user-role-select"); s.value = r; s.dispatchEvent(new Event("change", { bubbles: true })); await wait(700); };
      await asRole("buyer");
      window.__ESREALTY_GO('listings'); await wait(700);
      var buyerCard = document.querySelector('[data-ls-open="' + wid + '"]'); if (buyerCard) { buyerCard.click(); await wait(800); }
      var wa = document.querySelector('[data-listing-contact="whatsapp"]');
      checks.push({ name: "click-to-chat whatsapp button", ok: !!wa && (wa.getAttribute("href") || "").indexOf("wa.me/639171234567") >= 0, detail: wa ? wa.getAttribute("href").slice(0, 60) : "missing" });
      if (wa) { wa.click(); await wait(900); }
      await asRole("super-admin");
      var st = stored();
      var taps = st.listingStats && st.listingStats[wid] ? st.listingStats[wid].waTaps : 0;
      var liveAd = (st.ads || []).find(a => a.listingId === wid && a.status !== "draft");
      log.push("waTaps=" + taps + " adInquiries=" + (liveAd ? liveAd.perfInquiries : "no-ad"));
      checks.push({ name: "a WhatsApp tap is counted on the listing and credits no ad", ok: taps === 1 && !!liveAd && !Number(liveAd.perfInquiries), detail: "waTaps=" + taps + " adInquiries=" + (liveAd ? liveAd.perfInquiries : "-") });
    }
    window.__ESREALTY_GO('listings'); await wait(700);
    var backPerf = document.querySelector("[data-ls-back]");
    if (backPerf) { backPerf.click(); await wait(600); }
    var perfTab = lsAdsTab();
    if (perfTab) perfTab.click(); await wait(800);
    checks.push({ name: "ad perf button present", ok: has("[data-ad-perf]"), detail: "log perf" });
    checks.push({ name: "ad sync button present", ok: has("[data-ad-sync]"), detail: "sync seam" });
    if (has("[data-ad-perf]")) {
      document.querySelector("[data-ad-perf]").click(); await wait(500);
      checks.push({ name: "ad perf modal opens", ok: has("#ad-perf-modal") && has("#ad-perf-views"), detail: "modal" });
      document.querySelector("#ad-perf-views").value = "120";
      document.querySelector("#ad-perf-inquiries").value = "6";
      document.querySelector("[data-ad-perf-save]").click(); await wait(700);
      var stPerf = stored();
      var perfAd = (stPerf.ads || []).find(a => a.listingId === wid && a.status !== "draft") || {};
      log.push("perfViews=" + perfAd.perfViews + " perfInquiries=" + perfAd.perfInquiries);
      checks.push({ name: "ad perf saved to repo", ok: Number(perfAd.perfViews) === 120 && Number(perfAd.perfInquiries) === 6, detail: "views=" + perfAd.perfViews + " inq=" + perfAd.perfInquiries });
      checks.push({ name: "the ad shows how it did", ok: /Saw it\s*120/.test(txt(".office-item")) && /Asked about it\s*6\s*5% of those who saw it/.test(txt(".office-item")), detail: txt(".office-item").slice(0, 300) });
      document.querySelector('[data-ads-show="from"]').click(); await wait(500);
      checks.push({ name: "what each post brought is a table", ok: has("[data-ad-roi] table") && /Lamudi/.test(txt("[data-ad-roi]")), detail: txt("[data-ad-roi]").slice(0, 200) });
    }
    var leadCountBefore = (stored().leads || []).length;
    window.__ESREALTY_GO('leads'); await wait(900);
    var leadNew = document.querySelector("[data-lead-new]");
    checks.push({ name: "add lead button available in CRM", ok: !!leadNew, detail: leadNew ? "button" : "missing" });
    if (leadNew) {
      leadNew.click(); await wait(600);
      checks.push({ name: "lead editor opens", ok: has("#ld-modal") && has("#ld-name"), detail: "editor" });
      document.querySelector("#ld-name").value = "Duplicate Prospect";
      document.querySelector("#ld-email").value = "maria.santos@example.com";
      document.querySelector("[data-lead-save]").click(); await wait(900);
      var afterDup = stored();
      var dupCount = (afterDup.leads || []).length;
      log.push("dedupe count before=" + leadCountBefore + " after=" + dupCount + " toast=" + /Duplicate contact/.test(document.body.textContent));
      checks.push({ name: "duplicate email blocked", ok: /Duplicate contact/.test(document.body.textContent) && dupCount === leadCountBefore, detail: "blocked, count=" + dupCount });
      checks.push({ name: "dedupe leaves lead count unchanged", ok: dupCount === leadCountBefore, detail: "count=" + dupCount });
      leadNew = document.querySelector("[data-lead-new]");
      if (leadNew) leadNew.click(); await wait(600);
      document.querySelector("#ld-name").value = "Ad Prospect";
      document.querySelector("#ld-email").value = "ad.prospect@esrealty.ph";
      document.querySelector("#ld-phone").value = "+63 900 111 2222";
      var lsSel = document.querySelector("#ld-listing");
      if (lsSel) lsSel.value = wid;
      document.querySelector("#ld-source").value = "referral";
      document.querySelector("[data-lead-save]").click(); await wait(900);
      checks.push({ name: "a friend's referral credits no ad, also when the listing has one", ok: /Ad Prospect/.test(((stored().leads || [])[0] || {}).name) && !stored().leads[0].adId, detail: "adId=" + ((stored().leads[0] || {}).adId || "-") });
      if (!has("[data-lead-edit]")) { document.querySelector('[data-lead-open="' + stored().leads[0].id + '"]').click(); await wait(600); }
      document.querySelector("[data-lead-edit]").click(); await wait(600);
      document.querySelector("#ld-source").value = "lamudi";
      document.querySelector("[data-lead-save]").click(); await wait(900);
      var stProspect = stored();
      var newLead = (stProspect.leads || []).find(l => l.name === "Ad Prospect") || {};
      var prosLiveAd = (stProspect.ads || []).find(a => a.listingId === wid && a.status !== "draft");
      log.push("adProspect adId=" + newLead.adId + " liveAd=" + (prosLiveAd ? prosLiveAd.id : "none"));
      checks.push({ name: "once the source is Lamudi, the Lamudi ad of that listing is credited", ok: !!newLead.adId && !!prosLiveAd && newLead.adId === prosLiveAd.id, detail: "adId=" + (newLead.adId || "-") });
      window.__ESREALTY_GO('listings'); await wait(800);
      var backBtn = document.querySelector("[data-ls-back]");
      if (backBtn) backBtn.click(); await wait(600);
      var adsTab2 = lsAdsTab();
      if (adsTab2) adsTab2.click(); await wait(900);
      if (!has("#content table.data")) { document.querySelector('[data-ads-show="from"]').click(); await wait(500); }
      var funnelTxt = txt("#content");
      var badg2 = Array.prototype.slice.call(document.querySelectorAll("#content td .badge.blue")).map(b => b.textContent);
      log.push("funnelBadges=" + badg2.join("|") + " leads=" + (stored().leads || []).length);
      checks.push({ name: "funnel shows per-ad channel row", ok: badg2.indexOf("Lamudi") >= 0, detail: "badge=" + badg2.join("|") });
      checks.push({ name: "funnel avg first response persists", ok: /First answer after/.test(funnelTxt), detail: "column header present" });
    }
    // Phase 0.3 acceptance: pre-selling listings always carry the DHSUD footer on copy/publish
    window.__ESREALTY_GO('listings'); await wait(800);
    var catPs = lsCatTab();
    if (catPs) catPs.click(); await wait(800);
    var lsNewPs = document.querySelector("[data-ls-new]");
    if (lsNewPs) {
      lsNewPs.click(); await wait(600);
      document.querySelector("#ls-title").value = "Vista Verde Townhouse - Pre-Selling (Tagaytay)";
      document.querySelector("#ls-m-city").value = "Lipa"; // the town is always chosen on purpose
      document.querySelector("#ls-price").value = "4800000";
      var stPs = document.querySelector("#ls-ed-status");
      if (stPs) stPs.value = "pre-selling";
      var ltsPs = document.querySelector("#ls-lts");
      if (ltsPs) ltsPs.value = "LTS-6622-01";
      document.querySelector("#ls-adok").value = "AD-2026-77"; document.querySelector("#ls-brgy").value = "Marawoy"; document.querySelector("#ls-developer").value = "Vista Homes"; document.querySelector("#ls-turnover").value = "2099-06-30";
      document.querySelector("#ls-lts-until").value = "2099-12-31";
      var furnPs = document.querySelector("#ls-ed-furnishing");
      if (furnPs) furnPs.value = "full";
      var petPs = document.querySelector("#ls-ed-pet");
      if (petPs) petPs.value = "yes";
      document.querySelector("[data-ls-save]").click(); await wait(1200);
    }
    var psCard = document.querySelector("[data-ls-open]");
    var psRec = (stored().listings || []).find(l => /Vista Verde Townhouse/.test(l.title || ""));
    var psWid = psCard ? psCard.getAttribute("data-ls-open") : (psRec ? psRec.id : "");
    log.push("presellWid=" + psWid + " stored=" + JSON.stringify(psRec ? { status: psRec.status, furnishing: psRec.furnishing, petFriendly: psRec.petFriendly, licenseToSell: psRec.licenseToSell } : null));
    checks.push({ name: "listing editor fields save (no filter-id shadow)", ok: !!psRec && psRec.status === "pre-selling" && psRec.licenseToSell === "LTS-6622-01" && psRec.furnishing === "full" && psRec.petFriendly === "yes", detail: psRec ? "status/furnishing/pet/LTS persisted" : "listing missing" });
    if (psWid) {
      var psOpen = document.querySelector('[data-ls-open="' + psWid + '"]') || psCard;
      if (psOpen) { psOpen.click(); await wait(1000); }
      var psDet = txt("#content");
      checks.push({ name: "pre-selling detail shows DHSUD LTS row", ok: /License to Sell/i.test(psDet) && /LTS-6622-01/.test(psDet), detail: "LTS row on detail" });
      checks.push({ name: "pre-selling disclosure carries DHSUD footer", ok: /DHSUD License-to-Sell LTS-6622-01/.test(psDet) && /Pre-selling shown for information only; not an offer to sell/.test(psDet), detail: "DHSUD + disclaimer in disclosure" });
      var backPs2 = document.querySelector("[data-ls-back]");
      if (backPs2) backPs2.click(); await wait(600);
      window.__ESREALTY_TEST_HELPERS.getState().listings.forEach(l => { l.isPublished = true; }); // now on the website
      var adsPsTab = lsAdsTab();
      if (adsPsTab) adsPsTab.click(); await wait(800);
      if (!has('[data-mk-open="listing|' + psWid + '"]')) { document.querySelector('[data-ads-show="make"]').click(); await wait(400); }
      document.querySelector('[data-mk-open="listing|' + psWid + '"]').click(); await wait(700);
      if (has('[data-mk-set="channel|facebook-group"]')) { document.querySelector('[data-mk-set="channel|facebook-group"]').click(); await wait(300); }
      if (has('[data-mk-do="posted"]')) { document.querySelector('[data-mk-do="posted"]').click(); await wait(900); } else log.push("presellAd=" + txt("#mk-results").slice(0, 300));
      var psAd = (stored().ads || []).find(a => String(a.listingId) === String(psWid) && a.status === "posted");
      log.push("presellAdPosted=" + (psAd ? psAd.caption.slice(0, 120) : "none"));
      checks.push({ name: "pre-selling publish appends DHSUD footer", ok: !!psAd && /DHSUD License-to-Sell LTS-6622-01/.test(String(psAd.caption || "")) && /not an offer to sell/.test(String(psAd.caption || "")), detail: psAd ? "published caption carries DHSUD footer" : "no posted ad" });
    }
    window.__ESREALTY_GO('admin'); await wait(900);
    var adminAds = Array.prototype.slice.call(document.querySelectorAll("[data-admin-tab]")).find(t => t.getAttribute("data-admin-tab") === "ads");
    checks.push({ name: "admin ads tab present", ok: !!adminAds, detail: adminAds ? "tab" : "missing" });
    if (adminAds) { adminAds.click(); await wait(900); checks.push({ name: "the Market page opens from the brokerage screen too", ok: /What it brought/.test(txt("#admin-body")), detail: "admin ads body" });
      document.querySelector('[data-ads-show="from"]').click(); await wait(500);
      var admBody = txt("#admin-body");
      checks.push({ name: "and has both tables", ok: /Where your leads come from/.test(admBody) && /What each post brought/.test(admBody) && /Cost for each question/.test(admBody), detail: "roi card" }); }
    ok = checks.every(c => c.ok) && checks.length > 8;
  } catch (e) { log.push("ERR:" + e.message); ok = false; }
  window.__msChecks = checks; window.__msOk = ok; window.__msDone = true;
})();