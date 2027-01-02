"use strict";
/* Who has a customer, in the back office: the owner sends customers to brokers and gives every listing a broker, a broker
   accepts, gives to an agent and leads the team, an agent calls or gives back. Runs in the demo at computer and phone
   width. The rules in words are in office_flow_node, the database's own in tests/db/test_lead_flow.sql. */
window.__msChecks = [];
window.__msDone = false;
window.__msOwnConfirm = true;
const check = (name, ok, detail = "") => window.__msChecks.push({ name, ok: !!ok, detail: String(detail) });
const wait = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, tries = 60) { for (let i = 0; i < tries; i++) { if (fn()) return true; await wait(100); } return !!fn(); }
const q = s => document.querySelector(s);
const qa = s => Array.from(document.querySelectorAll(s));
const seen = el => !!el && el.getClientRects().length > 0 && el.checkVisibility({ checkVisibilityCSS: true });
const errors = [];
window.addEventListener("error", e => { if (e && e.error) errors.push(String(e.error.stack || e.message).slice(0, 300)); });
window.addEventListener("unhandledrejection", e => { const s = String((e.reason && e.reason.stack) || e.reason); if (/office_flow|app\.(min\.)?js/.test(s)) errors.push(s.slice(0, 300)); });
const S = () => window.__ESREALTY_TEST_HELPERS.getState();
const text = s => ((q(s) || {}).textContent || "").replace(/\s+/g, " ");
const tap = async (s, ms = 300) => { const b = typeof s === "string" ? qa(s).find(seen) || q(s) : s; if (!b) throw new Error("nothing to tap: " + s); b.click(); await wait(ms); };
const put = (id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); };
const at = h => new Date(Date.now() + h * 3600000).toISOString();
const lead = id => S().leads.find(l => l.id === id);
const form = () => qa(".flow-form").pop();
const yes = () => tap(form().querySelector("[data-fl-ok]"), 400);
const officeArea = async id => { await tap(qa("#office-nav [data-office-go]").pop()); if (!q('.office-page.on[data-office-go="' + id + '"]')) await tap('.office-page[data-office-go="' + id + '"]'); };
const openLead = async id => { window.__ESREALTY_GO("leads"); await wait(300); const b = q('[data-lead-open="' + id + '"]'); if (!b) throw new Error("no row for " + id); await tap(b, 400); };
/* What every page must keep. */
function fits(where, root = "#content") {
  const small = qa(root + " *").filter(e => seen(e) && Array.from(e.childNodes).some(n => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 14);
  const low = qa(root + " button, " + root + " a.btn, " + root + " select, " + root + " input:not([type=checkbox]):not([type=radio])").filter(e => seen(e) && e.getBoundingClientRect().height < 43.5);
  const filled = qa(root + " .btn-primary").filter(seen);
  check(where + ": nothing under 14px, no target under 44px, at most one filled button, no sideways scroll", !small.length && !low.length && filled.length <= 1 && document.documentElement.scrollWidth <= window.innerWidth + 2,
    [small.length && "small: " + small[0].className + " " + small[0].textContent.slice(0, 30), low.length && "low: " + low[0].outerHTML.slice(0, 90), filled.length > 1 && filled.map(b => b.textContent.trim()).join("|"), document.documentElement.scrollWidth].filter(Boolean).join(" / "));
}
const B1 = "demo-approved-2", B2 = "br-2", A1 = "demo-approved-1", A2 = "ag-2";
const customer = (id, name, more) => Object.assign({ id, ref: "WEB-" + id, name, phone: "0917 555 01" + id.slice(-2), status: "new", priority: "warm", source: "website", propertyInterest: "Two-storey house in Lipa City", notes: "", activity: [{ date: at(-3), text: "Asked on the website: Is it still free on Saturday?" }], createdAt: at(-3), updatedAt: at(-1), fromSite: true, brokerId: "", assignedTo: "", assignedToId: "" }, more || {});
async function signIn(role, seed, leads) {
  window.ESREALTY_FLOW.seed = seed;
  sessionStorage.clear();
  q("#auth-role").value = role; q("#auth-test").click(); await wait(300);
  S().leads.splice(0, S().leads.length, ...leads); S().leadFilters = {}; S().leadDetail = null;
  window.__ESREALTY_GO("dashboard"); await until(() => q(".office-today")); await wait(400);
}

(async () => {
  try {
    location.hash = "#/home";
    await until(() => window.__ESREALTY_READY && q("#auth-test"));
    ["esrealty_v1", "esrealty_user"].forEach(k => localStorage.removeItem(k));

    /* ---------------- The owner ---------------- */
    await signIn("super-admin", {
      brokers: [{ id: B1, name: "Marco Villanueva" }, { id: B2, name: "Liza Cruz" }], team: [{ id: A1, name: "Ana Lopez" }],
      loose: [{ id: "loose-1", title: "Beach lot in Nasugbu", city: "Nasugbu", published: true }, { id: "loose-2", title: "Farm in Rosario", city: "Rosario", published: true }],
      board: { [B2]: { late: 2, open: 7, agents: 0 } },
      history: [{ kind: "arrived", at: at(-5) }, { kind: "sent", to: "Liza Cruz", at: at(-5), note: "Liza handles this listing" }, { kind: "returned", who: "Liza Cruz", at: at(-3), note: "Not my town or kind of property" }]
    }, [
      customer("c01", "Rhea Dizon", { flow: "office", flowWhy: "Liza Cruz sent them back to the office", sentAt: at(-3), activity: [{ date: at(-3), text: "Liza Cruz sent them back to the office: Not my town" }] }),
      customer("c02", "Paolo Reyes", { flow: "sent", brokerId: B2, assignedTo: "Liza Cruz", assignedToId: B2, sentAt: at(-6), dueAt: at(-2), lateAt: at(-2) }),
      customer("c03", "Tess Garcia", { flow: "accepted", brokerId: B1, assignedTo: "Marco Villanueva", assignedToId: B1, sentAt: at(-1), dueAt: at(1) }),
      customer("c04", "Old Number One"), customer("c05", "Old Number Two")
    ]);
    const today = text(".office-today");
    check("Today names the customer who came back, the slow broker, the older customers and the loose listings", /Send Rhea to another broker/.test(today) && /Liza Cruz has not accepted Paolo yet/.test(today) && /Send 2 older customers to a broker/.test(today) && /Choose who handles 2 listings/.test(today), today.slice(0, 900));
    check("a customer who is with a broker in time is not on the owner's list", !qa(".office-task").some(x => /Tess/.test(x.textContent)) && qa(".office-task").some(x => /Rhea/.test(x.textContent)), qa(".office-task").map(x => x.textContent).join(" / ").slice(0, 900));
    check("the three-step card tells the owner to watch the brokers", /Watch your brokers/.test(today), "");

    await openLead("c01");
    check("the customer says why they came back, with one button to send", /Send Rhea to another broker/.test(text("[data-next]")) && !!q('[data-flow-send="c01"]') && !!q('[data-flow-mine="c01"]'), text("[data-next]"));
    fits("A customer without a broker");
    await tap('[data-fold="flow-history"] summary', 500);
    check("who had this customer opens as a list", qa(".flow-steps li").length === 3 && /Sent to Liza Cruz/.test(text(".flow-steps")) && /Liza Cruz sent them back/.test(text(".flow-steps")), text(".flow-steps"));
    await tap('[data-flow-send="c01"]');
    fits("The form to send a customer", ".flow-form");
    await yes();
    check("the form asks for the broker first, at the field", !!form() && /Choose a broker first/.test(form().textContent), form() && form().textContent.slice(0, 300));
    put("fl-to", B1); await yes();
    check("the customer is with Marco, and the owner's part is done", !form() && lead("c01").brokerId === B1 && lead("c01").flow === "sent" && /Waiting for Marco Villanueva/.test(text("[data-next]")), JSON.stringify([lead("c01").flow, text("[data-next]")]));

    await openLead("c02");
    check("a slow broker shows in red with the way out", !!q(".office-next.late") && /has not accepted Paolo/.test(text("[data-next]")) && /Send to another broker/.test(text("[data-next]")), text("[data-next]"));

    window.__ESREALTY_GO("leads"); S().leadDetail = null; window.__ESREALTY_GO("leads"); await wait(300);
    check("the older customers are one line on top of Leads", /2 older customers have no broker/.test(text("[data-flow-old-box]")), text("#content").slice(0, 300));
    await tap("[data-flow-old]");
    check("all of them are ticked", form().querySelectorAll("[data-fl-one]:checked").length === 2 && form().querySelector("[data-fl-all]").checked, "");
    await tap(form().querySelector("[data-fl-one]")); check("untick one and All goes off", !form().querySelector("[data-fl-all]").checked, "");
    put("fl-to", B2); await yes();
    check("only the ticked one went to Liza", S().leads.filter(l => /^Old/.test(l.name) && l.brokerId === B2).length === 1, "");

    window.__ESREALTY_GO("listings"); await wait(400);
    check("Listings says which ones have no broker", /2 listings have no broker/.test(text("[data-flow-loose-box]")), text("#content").slice(0, 300));
    await tap("[data-flow-loose]"); put("fl-to", B1); await yes();
    check("after choosing the broker the line is gone", !q("[data-flow-loose-box]"), text("[data-flow-loose-box]"));

    await officeArea("brokers"); await until(() => q("[data-flow-broker]"));
    check("the Brokers page shows both brokers and who is too slow", qa("[data-flow-broker]").length === 2 && /2 customers waiting too long/.test(text("#broker-results")), text("#broker-results").slice(0, 400));
    fits("Brokers");
    await tap('[data-flow-broker="' + B2 + '"]', 400);
    check("one broker: numbers in words, the customers and the way to them", /2 customers of Liza wait too long/.test(text(".office-item")) && /First call/.test(text(".office-item")) && !!q(".office-item [data-flow-leads]"), text(".office-item").slice(0, 400));
    fits("One broker");
    await tap(".office-item [data-flow-leads]", 500);
    check("See their customers opens Leads with that broker only", S().view === "leads" && qa("[data-lead-open]").length > 0 && qa("[data-lead-open]").every(b => lead(b.getAttribute("data-lead-open")).brokerId === B2), qa("[data-lead-open]").map(b => b.getAttribute("data-lead-open")).join());
    await officeArea("sharing"); await wait(400);
    check("the time limits can be changed on Lead sharing", !!q("#fl-accept_hours") && q("#fl-accept_hours").value === "2", text("#content").slice(0, 300));
    put("fl-open", "19"); await tap("[data-flow-limits]");
    check("a day that ends before it starts is refused at the field", /The day has to end after it starts/.test(text(".flow-limits")), text(".flow-limits"));
    put("fl-open", "8"); put("fl-accept_hours", "3"); await tap("[data-flow-limits]");
    check("the limits are saved", /limits count/.test(qa(".toast").map(t => t.textContent).join(" ")), "");

    /* ---------------- A broker ---------------- */
    await signIn("broker", {
      team: [{ id: A1, name: "Ana Lopez" }, { id: A2, name: "Ben Ramos" }], asks: [{ id: "new-1", name: "Carla Santos", phone: "0918 555 0100", email: "carla@example.com", prc: "0098765" }],
      drafts: [{ id: "d-1", title: "Townhouse in Tanauan", by: "Ana Lopez" }], board: { [A1]: { late: 1, open: 5 } }
    }, [
      customer("c11", "Rhea Dizon", { flow: "sent", flowWhy: "They handle the listing", brokerId: B1, assignedTo: "Marco Villanueva", assignedToId: B1, sentAt: at(-1), dueAt: at(1) }),
      customer("c12", "Paolo Reyes", { flow: "given", brokerId: B1, assignedTo: "Ana Lopez", assignedToId: A1, sentAt: at(-6), dueAt: at(-2), lateAt: at(-2) }),
      customer("c13", "Tess Garcia", { flow: "sent", brokerId: B1, assignedTo: "Marco Villanueva", assignedToId: B1, sentAt: at(-1), dueAt: at(1) })
    ]);
    const bt = text(".office-today");
    check("the broker's Today: accept, the agent who did not call, who wants to join and what to publish", /Accept Rhea before/.test(bt) && /Ana Lopez has not called Paolo yet/.test(bt) && /Does Carla Santos work with you/.test(bt) && /Townhouse in Tanauan/.test(bt), bt.slice(0, 1200));
    await openLead("c11");
    check("the box: accept and call, give, send back, and why it came", !!q('[data-flow-take-call="c11"]') && !!q('[data-flow-send="c11"]') && !!q('[data-flow-back="c11"]') && /You handle the listing they ask about/.test(text("[data-next]")), text("[data-next]"));
    check("a broker cannot delete somebody who wrote on the website", !q('[data-lead-del="c11"]'), "");
    fits("A new customer of a broker");
    const dial = window.open; let dialled = ""; window.open = u => { dialled = String(u); return null; };
    document.addEventListener("click", e => { const a = e.target.closest && e.target.closest('a[href^="tel:"]'); if (a) { dialled = a.href; e.preventDefault(); } }, true);
    await tap('[data-flow-take-call="c11"]', 500); window.open = dial;
    check("accepted, and the next step is the call", lead("c11").flow === "accepted" && /Call Rhea before/.test(text("[data-next]")), JSON.stringify([lead("c11").flow, text("[data-next]")]));
    await tap('[data-next] [data-lead-advance="c11"]', 500);
    check("after I have called the usual next step comes back", lead("c11").status !== "new" && !/before \d/.test(text("[data-next]")), JSON.stringify([lead("c11").status, text("[data-next]")]));
    await openLead("c13"); await tap('[data-flow-send="c13"]'); put("fl-to", A2); await yes();
    check("given to an agent", lead("c13").assignedToId === A2 && lead("c13").flow === "given" && /With Ben Ramos/.test(text("[data-next]")), JSON.stringify([lead("c13").flow, text("[data-next]")]));

    await officeArea("team"); await until(() => q("[data-flow-agent]"));
    check("My team asks about Carla first and lists the agents and the drafts", /Does Carla Santos work with you/.test(text("#content")) && qa("[data-flow-agent]").length === 2 && /Waiting for you to publish/.test(text("#content")) && /1 customer waiting too long/.test(text("#team-results")), text("#content").slice(0, 500));
    check("no page of the owner is in the broker's menu", !q('.office-page[data-office-go="brokers"]'), "");
    fits("My team");
    check("the link for agents carries the broker's code", /\/\?join=demo123456$/.test((q("#flow-link") || {}).value || ""), (q("#flow-link") || {}).value);
    await tap('[data-flow-in="new-1"]', 600);
    check("Carla is on the team", !/Does Carla/.test(text("#content")) && qa("[data-flow-agent]").length === 3, text("#content").slice(0, 300));
    await tap('[data-fold="flow-desk"] summary'); q('input[name="flow-give"][value="turns"]').click(); q("#flow-publish").click(); await tap("[data-flow-desk]", 500);
    check("how customers reach the team is saved", q('input[name="flow-give"][value="turns"]').checked && q("#flow-publish").checked, "");

    /* ---------------- An agent ---------------- */
    await signIn("agent", {}, [customer("c21", "Rhea Dizon", { flow: "given", brokerId: B1, assignedTo: "Ana Lopez", assignedToId: A1, sentAt: at(-1), dueAt: at(1) })]);
    check("the agent's Today says who to call and until when", /Call Rhea before/.test(text(".office-today")), text(".office-today").slice(0, 600));
    await openLead("c21");
    check("the agent calls, or gives them back", /I have called/.test(text("[data-next]")) && /Give them back/.test(text("[data-next]")), text("[data-next]"));
    fits("A customer of an agent");
    await tap('[data-flow-back="c21"]'); await yes();
    check("a reason is needed", !!form() && /Choose a reason first/.test(form().textContent), "");
    await tap(form().querySelector('input[value="not_real"]')); await yes();
    check("not a real customer is closed, not deleted", !!lead("c21") && lead("c21").status === "lost" && lead("c21").lostReason === "not-real", JSON.stringify(lead("c21") && [lead("c21").status, lead("c21").lostReason]));

    await signIn("agent", { alone: true }, []);
    check("an agent without a broker is asked to choose one", /Choose the broker you work with/.test(text(".office-today")), text(".office-today").slice(0, 600));
    await tap(qa('.office-today [data-office-open="flow|broker"]').find(seen)); put("fl-to", B1); await yes();
    await until(() => /Waiting for Marco/.test(text(".office-today")));
    check("then Today waits for the answer", /Waiting for Marco Villanueva/.test(text(".office-today")), text(".office-today").slice(0, 600));

    check("no script errors", !errors.length, errors.join(" || "));
  } catch (e) { check("the test ran to its end", false, (e && e.stack) || e); if (errors.length) check("no script errors", false, errors.join(" || ")); }
  window.__msOk = window.__msChecks.length > 0 && window.__msChecks.every(c => c.ok);
  window.__msDone = true;
})();
