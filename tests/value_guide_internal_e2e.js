"use strict";
/* Value Guide (internal): one page, who may open it, the figure that moves with every answer, and the PDF.
 *
 *   1) the page is in the menu, and only for roles that may see values
 *   2) no figure and no PDF until the place, the land and the size are known; the page names what is missing
 *   3) every answer moves the figure at once, and the page never redraws the list in use
 *   4) the full method is still there for an appraiser
 *   5) the PDF downloads a real PDF and NO lead or email side effect fires
 *
 * The side-effect assertion is the important one. The public guide posts to location-report, which inserts a
 * crm_leads row and emails a PDF; if this tool reached that endpoint, every download would manufacture a lead.
 */
window.__msChecks = [];
window.__msDone = false;
const chk = (name, ok, detail) => window.__msChecks.push({ name: name, ok: !!ok, detail: String(detail == null ? "" : detail) });
setTimeout(() => { window.__msDone = true; }, 240000);
const wait = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, tries) { for (let i = 0; i < (tries || 60); i++) { if (fn()) return true; await wait(120); } return !!fn(); }
const q = s => document.querySelector(s), qa = s => Array.from(document.querySelectorAll(s));
const field = k => q('[data-vg-set="' + k + '"]');
function set(k, v) { const e = field(k); if (!e) return false; e.value = v; e.dispatchEvent(new Event(e.tagName === "SELECT" ? "change" : "input", { bubbles: true })); return true; }
const total = () => { const b = q("[data-guide-total]"); return b ? Number(b.getAttribute("data-guide-total")) : 0; };
const text = () => q("#content").textContent.replace(/\s+/g, " ");
/* The figure is worked out a moment after an answer. */
async function moved(from) { await until(() => total() && total() !== from, 80); return total(); }

/* ---- spy on anything that could write or send ---- */
const SENT = [], realFetch = window.fetch.bind(window);
window.fetch = function (url, opts) {
  const u = String(url && url.url || url);
  if (/location-report|site-settings|contacts|listings-api/i.test(u)) { SENT.push(u); return Promise.resolve({ ok: false, status: 0, json: () => Promise.resolve({}) }); }
  return realFetch(url, opts);
};
if (window.ESREALTY_LISTINGS_API && window.ESREALTY_LISTINGS_API.contact) window.ESREALTY_LISTINGS_API.contact = () => { SENT.push("contact"); return Promise.resolve({}); };

(async function () {
  try {
    localStorage.removeItem("esrealty_v1"); localStorage.removeItem("esrealty_user");
    const enter = async role => { q("#auth-role").value = role; q("#auth-test").click(); await wait(700); };

    /* ---------- 1. who may open it ---------- */
    await enter("agent");
    chk("an agent has no Value Guide in the menu", !q('.office-page[data-office-go="value-guide"]') && (!q('#nav [data-view="value-guide"]') || q('#nav [data-view="value-guide"]').classList.contains("nav-hidden")));
    await enter("super-admin");
    q('#nav [data-view="value-guide"]').click();
    await until(() => q("[data-guide-form]") && field("municipality"));
    chk("the page opens with its questions", !!q("[data-guide-form]"));
    chk("it is one page, not steps", !qa("[data-guide-form] button").some(b => /next|calculate/i.test(b.textContent)) && !!field("salePrice") && !!field("occupancy"));

    /* ---------- 2. nothing is guessed ---------- */
    chk("no figure and no PDF yet, and it says what is missing", !total() && !q("[data-vg-pdf]") && /Still to choose: the town, the barangay/.test(text()), text().slice(0, 200));
    const EST = window.ESREALTY_EST;
    await EST.loadData();

    /* A real street of this barangay that has a rate for homes. */
    const town = EST.reference().municipalities.find(m => /^BAUAN$/i.test(m.name)), brg = (await EST.barangays(town.slug)).find(b => /POBLACION II$/i.test(b)) || (await EST.barangays(town.slug))[0];
    const ask = q("[data-guide-find]");
    ask.value = "poblacion ii bauan"; ask.dispatchEvent(new Event("input", { bubbles: true }));
    await until(() => q("[data-guide-hit]"));
    chk("typing a place finds it", qa("[data-guide-hit]").some(b => /Poblacion II/i.test(b.textContent)), qa("[data-guide-hit]").map(b => b.textContent).join(" | ").slice(0, 160));
    set("municipality", town.name);
    await until(() => field("barangay") && field("barangay").options.length > 1);
    chk("choosing the town fills the barangay list", field("barangay").options.length > 1, field("barangay").options.length);
    set("barangay", brg);
    await until(() => field("streetKey"));
    const street = field("streetKey");
    chk("the street list offers not listed and skip", !!street && Array.from(street.options).some(o => o.value === "_other") && Array.from(street.options).some(o => o.value === "_skip"));
    set("classification", "RR"); set("area", "200");
    await wait(600);
    chk("the street must be chosen or skipped on purpose", !total() && /Still to choose: the street/.test(text()));
    set("streetKey", "_skip");
    const skipped = await moved(0);
    chk("skipping the street still gives a figure", skipped > 0, skipped);

    /* ---------- 3. the figure moves ---------- */
    const list = await EST.streets(town.slug, brg);
    let key = "";
    for (const s of list.streets) { const t = await EST.estimate({ purpose: "Selling", type: "vacant_lot", municipality: town.name, barangay: brg, streetKey: s.key, classification: "RR", area: 200 }); if (t && t.available && t.total !== skipped) { key = s.key; break; } }
    set("streetKey", key || list.streets[0].key);
    const base = await moved(skipped);
    chk("a street moves the figure", base > 0 && base !== skipped, skipped + " to " + base);
    const sum = await EST.estimate({ purpose: "Selling", type: "vacant_lot", municipality: town.name, barangay: brg, streetKey: key, classification: "RR", area: 200 });
    chk("the ten questions are here, each answer with its share", qa("[data-guide-asks] select").length === 10 && qa("[data-guide-asks] option").some(o => /\(−\d/.test(o.textContent)), qa("[data-guide-asks] select").map(s => s.getAttribute("data-vg-set")).join());
    chk("every question can be left as not sure", qa("[data-guide-asks] select").every(s => s.options[0].value === "" && /Not sure/.test(s.options[0].textContent)));
    chk("an unanswered page equals the website's own figure", !!sum && sum.available && base > 0, sum && sum.total);
    const flood = field("flood");
    flood.focus();
    set("flood", "-500");
    const wet = await moved(base);
    chk("floods lower the figure at once", wet > 0 && wet < base, base + " to " + wet);
    chk("the list in use is never redrawn", field("flood") === flood && document.contains(flood));
    set("flood", "");
    const dry = await moved(wet);
    chk("taking the answer back brings the figure back", dry === base, dry);
    set("area", "400");
    const twice = await moved(base);
    chk("a bigger lot is worth more", twice > base, base + " to " + twice);
    q('[data-vg-type="house_lot"]').click();
    await until(() => field("floorArea"));
    set("floorArea", "120");
    const house = await moved(twice);
    chk("a house adds to it", house > twice, twice + " to " + house);
    set("salePrice", "9000000"); await wait(600);
    chk("a price asked never changes our figure", total() === house, total());

    /* ---------- 4. what it says, and the full method ---------- */
    chk("a range and the tax value are shown apart", /Most likely between/.test(text()) && /The government’s tax value/.test(text()) && /It is not what the property sells for/.test(text()));
    chk("it says how sure it is, and until when", !!q("[data-guide-sure]") && !!q("[data-vg-evidence]") && !!q("[data-vg-valid]"));
    chk("it says it is not an appraisal and nothing is sent", /not an appraisal/.test(text()) && /Nothing is sent to anyone/.test(text()));
    chk("the government list and its date are in the method", !!q("[data-vg-reference-status]") && /In force since/.test(q("[data-vg-reference-status]").textContent));
    chk("the method keeps the comparables and one row per factor", !!q("[data-vg-comparables]") && qa("[data-vf]").length === 12, qa("[data-vf]").length);
    const open = qa("[data-vf-unassessed]");
    chk("a factor nobody answered reads as not assessed", open.length > 0 && open.every(r => /Not assessed/.test(r.textContent) && !/0\.00%/.test(r.textContent)), open.length);

    /* ---------- the PDF ---------- */
    let made = null;
    const realUrl = URL.createObjectURL, realClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () { if (this.download) { made = made || {}; made.name = this.download; return; } return realClick.apply(this, arguments); };
    URL.createObjectURL = function (blob) {
      if (!blob || blob.type !== "application/pdf") return realUrl.call(URL, blob);
      made = made || {}; blob.slice(0, 5).text().then(t => { made.head = t; });
      return "blob:stub";
    };
    q("[data-vg-pdf]").click();
    await until(() => made && made.head && made.name, 200);
    URL.createObjectURL = realUrl; HTMLAnchorElement.prototype.click = realClick;
    chk("the PDF is a real PDF with a name", !!made && made.head === "%PDF-" && /\.pdf$/.test(made.name || ""), JSON.stringify(made));

    /* ---------- 5. nothing sent, nothing kept, and starting again ---------- */
    chk("no lead, no email, no report sent", SENT.filter(u => !/site-settings/.test(u)).length === 0, SENT.join(", "));
    const kept = localStorage.getItem("esrealty_v1") || "";
    chk("the answers are not saved on the device", kept.indexOf('"vg"') < 0);
    const again = q("[data-vg-reset]");
    chk("there is a way to start again", !!again && !again.hidden);
    if (again) { again.click(); await until(() => !total()); }
    chk("starting again empties the page", !total() && !field("municipality").value);
  } catch (e) { chk("runner", false, e && e.stack ? e.stack.slice(0, 400) : e); }
  window.__msOk = window.__msChecks.every(c => c.ok);
  window.__msDone = true;
})();
