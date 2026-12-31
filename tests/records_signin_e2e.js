"use strict";
/* A real sign-in (not the demo) against a small stand-in for the online records, inside a frame:
   every list arrives, a list that cannot be loaded says so and can be tried again, nothing is made up,
   and a saved record is never overwritten by an app that could not read it. Also that a pop-up form
   says what is missing at the field. */
window.__msChecks = [];
window.__msDone = false;
const check = (name, ok, detail = "") => window.__msChecks.push({ name, ok: !!ok, detail: String(detail).slice(0, 400) });
const wait = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, tries = 60) { for (let i = 0; i < tries; i++) { try { if (fn()) return true; } catch (e) { /* not there yet */ } await wait(100); } return false; }

const ME = "77777777-7777-4777-8777-777777777777", now = new Date().toISOString();
const DB = {
  profiles: [{ id: ME, full_name: "Ada Admin", role: "super-admin", registration_status: "approved", email: "ada@x.ph" }],
  app_state: [{ owner_id: ME, updated_at: "2026-12-01T00:00:00.000001+00:00", payload: { compliance: [{ id: "cmp-1", name: "Our broker licence" }, { id: "cmp-seed-prc", name: "Sample permit" }], appraisals: [{ id: "apr-1", name: "Lot in Bauan" }] } }],
  crm_leads: [{ id: "ld-1", updated_at: now, created_by: ME, payload: { id: "ld-1", name: "Real Rosa", phone: "0917 000 1111", status: "new", type: "buyer", createdAt: now } }],
  broker_transactions: [{ id: "tx-1", updated_at: now, created_by: ME, payload: { id: "tx-1", title: "House in Taal", price: 3000000, stage: "reservation", createdAt: now } }],
  listing_inquiries: [{ id: "iq-1", listing_id: "gone-1", full_name: "Asking Ana", phone: "0917 222 3333", message: "Is it still free?", status: "new", created_at: now }]
};
let failing = null, offline = false; const sent = [];
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const b64 = o => btoa(JSON.stringify(o)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
const session = () => { const exp = Math.floor(Date.now() / 1000) + 3600; return { access_token: b64({ alg: "HS256", typ: "JWT" }) + "." + b64({ sub: ME, exp, role: "authenticated", email: "ada@x.ph" }) + ".c2ln", token_type: "bearer", expires_in: 3600, expires_at: exp, refresh_token: "r", user: { id: ME, aud: "authenticated", role: "authenticated", email: "ada@x.ph", user_metadata: {}, app_metadata: {}, created_at: now } }; };
function fakeFetch(real) {
  return async function (input, init) {
    const url = String(input && input.url || input), method = String((init && init.method) || (input && input.method) || "GET").toUpperCase();
    if (!/supabase\.co/.test(url)) return real(input, init);
    if (offline) throw new TypeError("Failed to fetch");
    const u = new URL(url), name = u.pathname.replace(/^\/rest\/v1\//, "");
    if (/\/auth\/v1\/token/.test(url)) return json(session());
    if (/\/auth\/v1\/user/.test(url)) return json(session().user);
    if (/\/auth\/v1\//.test(url)) return json({});
    if (/\/functions\/v1\/listing-api/.test(url)) return json({ items: [], listings: [], total: 0 });
    if (failing && failing.test(name)) return json({ message: "upstream timeout" }, 500);
    if (/^rpc\//.test(name)) return json([]);
    const headers = new Headers((init && init.headers) || {}), one = /pgrst\.object/.test(headers.get("accept") || "");
    let rows = (DB[name] || []).filter(r => Array.from(u.searchParams).every(([k, v]) => !/^eq\./.test(v) || String(r[k]) === v.slice(3)));
    if (method === "PATCH" || method === "POST") {
      const body = JSON.parse(init.body); sent.push({ name, method, body, rows: rows.length });
      if (method === "PATCH") rows.forEach(r => Object.assign(r, body, { updated_at: new Date().toISOString() }));
      else { rows = (Array.isArray(body) ? body : [body]).map(r => Object.assign({ id: "new-" + sent.length, updated_at: new Date().toISOString() }, r)); DB[name] = (DB[name] || []).concat(rows); }
    }
    return json(one ? rows[0] || null : rows);
  };
}
let frame, W, D;
async function open() {
  if (frame) frame.remove();
  frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;inset:0;width:100%;height:100%;border:0;z-index:99999;background:#fff";
  document.body.appendChild(frame);
  const html = await (await fetch("index.html")).text();
  W = frame.contentWindow;
  D = frame.contentDocument; D.open();
  W.fetch = fakeFetch(window.fetch.bind(window));
  D.write(html); D.close();
  return until(() => W.__ESREALTY_READY && W.ESREALTY_SUPABASE, 150);
}
const q = s => D.querySelector(s), shown = el => !!el && el.getClientRects().length > 0;
const text = s => ((q(s) || {}).innerText || "").replace(/\s+/g, " ");
const S = () => W.__ESREALTY_TEST_HELPERS.getState();
const go = async (view, set) => { Object.assign(S(), set || {}); W.__ESREALTY_GO(view); await wait(350); };
const saved = () => DB.app_state[0].payload;

(async () => {
  try {
    Object.keys(localStorage).forEach(k => localStorage.removeItem(k));
    check("the app opens in the frame", await open());
    check("nobody is signed in yet, and there is no note", !shown(q("#sidebar")) && !shown(q("#records-note")));
    q("#auth-email").value = "ada@x.ph"; q("#auth-pass").value = "Test-pass-123";
    q("#auth-pass").dispatchEvent(new W.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    const form = q("#auth-pass").closest("form"); if (form) form.requestSubmit(); else q("#auth-submit").click();

    check("a typed sign-in opens Today", await until(() => shown(q("#sidebar")) && shown(q(".office-today"))), text("#content").slice(0, 200));
    await until(() => S().leads.length && (S().transactions || []).length && (S().portalInquiries || []).length);
    check("every list arrives, and nothing is made up", S().leads.map(l => l.id).join() === "ld-1" && S().transactions.map(t => t.id).join() === "tx-1" && !(S().deals || []).length && !(S().portfolioAccounts || []).length, JSON.stringify([S().leads.map(l => l.id), S().transactions.map(t => t.id), (S().deals || []).length]));
    check("the person's own permit stays, the sample goes", S().compliance.map(c => c.id).join() === "cmp-1", JSON.stringify(S().compliance));
    const t0 = performance.now(), drawn = await until(() => /Asking Ana/.test(text("#content")), 30), took = Math.round(performance.now() - t0);
    check("the page is drawn within a second of the lists arriving", drawn && took < 1000, took + " ms");
    check("a question about a listing that is not here still shows", S().portalInquiries.map(x => x.id).join() === "iq-1" && /Asking Ana/.test(text("#content")), text("#content").slice(0, 300));
    check("the bell works at once", await until(() => shown(q("#notif-wrap")), 30));
    await until(() => sent.some(x => x.name === "app_state"), 30);
    check("the account's own record is saved with what it held", saved().appraisals && saved().appraisals[0].id === "apr-1" && saved().compliance.length === 1, JSON.stringify(sent.map(x => x.name + x.method)));

    // Another device saved in between: both changes are kept.
    DB.app_state[0] = { owner_id: ME, updated_at: "2026-12-30T01:00:00+00:00", payload: Object.assign({}, saved(), { appraisals: saved().appraisals.concat({ id: "apr-2", name: "From the phone" }) }) };
    S().compliance.push({ id: "cmp-2", name: "From the computer" });
    await go("leads", { leadMode: "pipeline" });
    await until(() => (saved().compliance || []).length === 2, 40);
    check("two devices: both changes are kept", saved().appraisals.map(a => a.id).sort().join() === "apr-1,apr-2" && saved().compliance.map(c => c.id).join() === "cmp-1,cmp-2", JSON.stringify([saved().appraisals, saved().compliance]));

    // A pop-up says what is missing at the field.
    q("[data-lead-new]").click(); await until(() => shown(q("#ld-modal")));
    q("[data-lead-save]").click(); await wait(300);
    const err = q("#ld-modal .field-err.show"), foot = q("#ld-modal .modal-foot").getBoundingClientRect();
    check("a missing name is said at the field, not only in a corner", shown(err) && err.closest(".field").contains(q("#ld-name")) && q("#ld-name").getAttribute("aria-invalid") === "true", (err || {}).textContent);
    check("Save stays in view", foot.bottom <= W.innerHeight + 1 && foot.top > 0, JSON.stringify([foot.top, foot.bottom, W.innerHeight]));
    const small = Array.from(D.querySelectorAll("#ld-modal *")).filter(e => shown(e) && Array.from(e.childNodes).some(n => n.nodeType === 3 && n.textContent.trim()) && parseFloat(W.getComputedStyle(e).fontSize) < 14);
    check("no text under 14px in the form", !small.length, small.slice(0, 3).map(e => e.textContent.slice(0, 30)).join(" | "));
    check("what is asked less often is folded", shown(q("#ld-modal .form-fold > summary")) && !q("#ld-modal .form-fold").open && !!q("#ld-civil").closest(".form-fold"));

    // Without a signal the new lead waits on this device, also when the app is closed.
    q("#ld-name").value = "Offline Olive"; q("#ld-phone").value = "0917 555 6666";
    offline = true; q("[data-lead-save]").click();
    check("a lead added without a signal is kept on this device", await until(() => Object.keys(localStorage).some(k => /^esrealty_waiting_/.test(k) && /Offline Olive/.test(localStorage.getItem(k)))));
    await open();
    check("the app says it when it cannot open the records", await until(() => shown(q("#records-note")) && /still signed in/i.test(text("#records-note")), 100) && !shown(q("#sidebar")), text("#records-note"));
    offline = false; failing = /^broker_transactions/;
    const before = JSON.stringify(saved());
    q("#records-note [data-records-again]").click();
    check("Try again opens the account", await until(() => shown(q("#sidebar")), 80));
    check("and sends the lead that waited", await until(() => DB.crm_leads.some(r => /Offline Olive/.test(JSON.stringify(r))), 60) && await until(() => S().leads.some(l => l.name === "Offline Olive")));

    // One list fails: it is named, its page does not look empty, the rest works.
    check("the list that failed is named", await until(() => /could not load your sales/i.test(text("#records-note"))), text("#records-note"));
    await go("transactions");
    check("its page says so instead of looking empty", /could not load your sales/i.test(text("#content")) && !/first sale/i.test(text("#content")), text("#content").slice(0, 200));
    await go("dashboard");
    check("Today does not show numbers it cannot know", !/all caught up/i.test(text("#content")) && !shown(q(".office-figure")), text("#content").slice(0, 200));
    await go("transactions");
    failing = null; q("#content [data-records-again]").click();
    check("Try again brings it", await until(() => /House in Taal/.test(text("#content")), 60) && !shown(q("#records-note")), text("#content").slice(0, 200));
    check("nothing of the account was lost on the way", JSON.parse(before).appraisals.every(a => saved().appraisals.some(b => b.id === a.id)) && saved().compliance.length === 2);

    // The account record itself cannot be read: no page of an empty account, and no save.
    failing = /^app_state/; const held = JSON.stringify(saved()), count = sent.filter(x => x.name === "app_state").length;
    await open(); await until(() => shown(q("#records-note")), 100); await wait(900);
    check("an account that could not be read is neither opened nor saved", !shown(q("#sidebar")) && JSON.stringify(saved()) === held && sent.filter(x => x.name === "app_state").length === count);
  } catch (e) { check("no unexpected error", false, e && (e.stack || e.message)); }
  if (frame) frame.remove();
  Object.keys(localStorage).forEach(k => localStorage.removeItem(k));
  window.__msOk = window.__msChecks.every(c => c.ok);
  window.__msDone = true;
})();
