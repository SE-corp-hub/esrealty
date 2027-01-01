"use strict";
/* Bookings by the night in the back office: the calendar, guests, money and apps, each pop-up form, and what the other
   pages say about nightly guests. Runs in the demo at computer and phone width. The rules are in
   office_bookings_node, the server's own in tests/db/test_bookings.sql. */
window.__msChecks = [];
window.__msDone = false;
const check = (name, ok, detail = "") => window.__msChecks.push({ name, ok: !!ok, detail: String(detail) });
const wait = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, tries = 60) { for (let i = 0; i < tries; i++) { if (fn()) return true; await wait(100); } return !!fn(); }
const q = s => document.querySelector(s);
const qa = s => Array.from(document.querySelectorAll(s));
const seen = el => !!el && el.getClientRects().length > 0 && el.checkVisibility({ checkVisibilityCSS: true });
const phone = window.innerWidth <= 760;
const errors = [];
window.addEventListener("error", e => { if (e && e.error) errors.push(String(e.error.stack || e.message).slice(0, 300)); });
window.addEventListener("unhandledrejection", e => { const s = String((e.reason && e.reason.stack) || e.reason); if (/office_bookings/.test(s)) errors.push(s.slice(0, 300)); });
const S = () => window.__ESREALTY_TEST_HELPERS.getState();
const text = s => ((q(s) || {}).textContent || "").replace(/\s+/g, " ");
const iso = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const tap = async (s, ms = 250) => { const b = typeof s === "string" ? qa(s).find(seen) || q(s) : s; if (!b) throw new Error("nothing to tap: " + s); b.click(); await wait(ms); };
const put = (id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); };
const go = async (area, id) => { q('#office-nav [data-office-go="' + area + '"]').click(); await wait(250); if (id) { q('.office-page[data-office-go="' + id + '"]').click(); await wait(300); } };
const stayOf = id => S().bookings.stays.find(x => x.id === id);
const saveForm = () => tap("#bk-modal [data-bk-save]", 350);
/* What every part must keep. */
function fits(where, root = "#content") {
  const small = qa(root + " *").filter(e => seen(e) && Array.from(e.childNodes).some(n => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 14);
  const low = qa(root + " button, " + root + " a.btn, " + root + " select, " + root + " input:not([type=checkbox])").filter(e => seen(e) && e.getBoundingClientRect().height < 43.5);
  const filled = qa(root + " .btn-primary").filter(seen);
  check(where + ": nothing under 14px, no target under 44px, at most one filled button, no sideways scroll", !small.length && !low.length && filled.length <= 1 && document.documentElement.scrollWidth <= window.innerWidth + 2,
    [small.length && "small: " + small[0].className + " " + small[0].textContent.slice(0, 30), low.length && "low: " + low[0].outerHTML.slice(0, 90), filled.length > 1 && filled.map(b => b.textContent.trim()).join("|"), document.documentElement.scrollWidth].filter(Boolean).join(" / "));
}

(async () => {
  try {
    location.hash = "#/home";
    window.confirm = () => true;
    await until(() => window.__ESREALTY_READY && q("#auth-test"));
    ["esrealty_v1", "esrealty_user"].forEach(k => localStorage.removeItem(k));
    q("#auth-role").value = "super-admin"; q("#auth-test").click();
    await until(() => q(".office-today"));

    /* ---- Nothing yet ---- */
    await go("listings", "bookings");
    check("a new account is told how to begin, with one button", /Rent a unit by the night/.test(text("#content")) && qa("#content .btn-primary").filter(seen).length === 1, text("#content"));
    fits("Empty page");
    const P = S().pms;
    P.owners.push({ id: "o2", name: "Lorna Mendoza", createdAt: 1 });
    P.properties.push({ id: "p2", owner_id: "o2", title: "Beach House", city: "Calatagan", province: "Batangas", createdAt: 1 });
    P.units.push({ id: "u1", property_id: "p2", unit_number: "Main house", createdAt: 1 }, { id: "u2", property_id: "p2", unit_number: "Loft", createdAt: 1 });
    await tap("[data-bk-setup]");
    fits("The unit form", "#bk-modal");
    await saveForm();
    check("the form asks for what is missing, at the field", /Choose the unit/.test(text("#bk-modal .field-err")), text("#bk-modal"));
    put("bk-unit", "u1"); put("bk-price", "2,000"); put("bk-weekend", "2500"); put("bk-cost", "500"); put("bk-pct", "10"); await saveForm();
    check("the unit opens in Apps with its price in words", !q("#bk-modal") && /2,000 a night/.test(text(".bk-card")) && /your fee 10%/.test(text(".bk-card")) && /arrive from 2 PM/.test(text(".bk-card")), text(".bk-card"));

    /* ---- Connect an app ---- */
    fits("Apps");
    await tap('[data-bk-connect="u1"]');
    fits("The connect form", "#bk-modal");
    put("bk-app", "airbnb"); put("bk-cut", "15"); await saveForm();
    check("both links are on one screen, with where to click in the app", /Open the calendar in Airbnb/.test(text("#bk-modal")) && /\/functions\/v1\/bookings-sync\/ics\/.+\.ics$/.test(q("#bk-out-url").value) && !!q("#bk-url"), text("#bk-modal"));
    fits("The link form", "#bk-modal");
    put("bk-url", "airbnb.com/x"); await saveForm();
    check("a link that is not whole is refused in plain words", /starts with https/.test(text("#bk-modal .field-err")), text("#bk-modal .field-err"));
    put("bk-url", "https://www.airbnb.com/calendar/ical/1.ics?s=1"); await saveForm(); await wait(200);
    check("the app is connected, and the link itself is not kept on this side", !q("#bk-modal") && S().bookings.links[0].state === "ok" && JSON.stringify(S().bookings).indexOf("ical/1.ics") < 0, JSON.stringify(S().bookings.links));
    check("the row says when it was read and that the app has not read ours", /Read just now/.test(text(".bk-app")) && /has not read our calendar yet/.test(text(".bk-app")), text(".bk-app"));

    /* ---- The client connects it ---- */
    check("a unit offers both ways to connect an app", !!q('[data-bk-invite="u1"]') && !!q('[data-bk-connect="u1"]'));
    await tap('[data-bk-invite="u1"]');
    check("only apps that are not connected yet can be asked for", !q('[name="bk-client-app"][value="airbnb"]') && !!q('[name="bk-client-app"][value="agoda"]') && /Never ask for their password/.test(text("#bk-modal")), text("#bk-modal"));
    fits("The client form", "#bk-modal");
    await saveForm();
    check("at least one app must be chosen", /Choose at least one app/.test(text("#bk-modal .field-err")), text("#bk-modal"));
    q('[name="bk-client-app"][value="agoda"]').click(); q('[name="bk-client-app"][value="booking"]').click(); await saveForm();
    const words = (q("#bk-client-words") || {}).value || "";
    check("the message is ready, with the link, the apps, the unit and the last day", /connect your Booking\.com and Agoda calendar for Beach House, Main house/.test(words) && /\/connect\.html#\S+\n/.test(words) && /never give me your password/.test(words) && /until [A-Z][a-z]{2} \d+\.$/.test(words), words);
    check("it can be seen before it is sent", /connect\.html#try=booking,agoda$/.test((q('#bk-modal a[target="_blank"]') || {}).href), (q('#bk-modal a[target="_blank"]') || {}).href);
    fits("The message form", "#bk-modal");
    q("#bk-modal [data-bk-mail]").addEventListener("click", e => e.preventDefault()); await tap("#bk-modal [data-bk-mail]", 50);
    check("the email holds the same message", decodeURIComponent(q("#bk-modal [data-bk-mail]").href).indexOf(words.slice(0, 60)) > 0);
    await tap("#bk-modal .modal-foot [data-bk-close]");
    check("the unit says it waits for the client, and does not ask twice", /Booking\.com, Agoda ?Waiting for your client/.test(text(".bk-card")) && !q('[data-bk-invite="u1"]') && !/Apps 1/.test(text('[data-bk-tab="apps"]')), text(".bk-card"));
    fits("Apps while waiting");
    S().bookings.invites[0].until = new Date(Date.now() - 1000).toISOString(); await tap('[data-bk-tab="apps"]');
    check("after seven days it asks for a new one", /did not finish, and the link has stopped working/.test(text(".bk-app.is-bad")) && /Make a new link/.test(text(".bk-app.is-bad")) && /1/.test(text('[data-bk-tab="apps"]')), text(".bk-card"));
    S().bookings.invites[0].until = new Date(Date.now() + 86400000).toISOString(); await tap('[data-bk-tab="apps"]');
    await tap("[data-bk-sent]"); await tap("[data-bk-cancel]", 400);
    check("cancelled, it is gone and can be made again", !q("#bk-modal") && !S().bookings.invites.length && !!q('[data-bk-invite="u1"]'), text(".bk-card"));

    /* ---- Calendar ---- */
    await tap('[data-bk-tab="cal"]');
    check("the calendar shows " + (phone ? 7 : 14) + " days from today", qa(".bk-day").length === (phone ? 7 : 14) && !!q(".bk-day.is-today"), qa(".bk-day").length);
    await tap('[data-bk-night="u1|' + iso(3) + '"]');
    check("a tap on a free night opens the form with that night", q("#bk-in").value === iso(3) && q("#bk-out").value === iso(4) && q("#bk-unit").value === "u1");
    fits("The booking form", "#bk-modal");
    put("bk-name", "Tito Boy"); put("bk-phone", "0917 123 4567"); put("bk-gross", "4,000"); put("bk-in", iso(3)); put("bk-out", iso(5)); await saveForm();
    const own = S().bookings.stays[0];
    check("a direct booking is saved with the usual cleaning and fee", own && own.source === "direct" && own.gross === 4000 && String(own.clean_cost) === "500" && own.manager_fee === 400 && own.app_fee === 0, JSON.stringify(own));
    check("it stands on the calendar with its name", qa(".bk-bar").some(b => /Direct/.test(b.textContent) && /Tito Boy/.test(b.getAttribute("aria-label"))), text(".bk-cal"));
    await tap("[data-bk-add]"); put("bk-in", iso(4)); put("bk-out", iso(6)); await saveForm();
    check("a taken night is refused and the form stays open", !!q("#bk-modal") && /Those nights are taken: a direct booking/.test(text("#bk-modal .field-err")), text("#bk-modal .field-err"));
    put("bk-in", iso(5)); put("bk-out", iso(6)); put("bk-name", "Next one"); await saveForm();
    check("a guest may arrive on the day another leaves", !q("#bk-modal") && S().bookings.stays.length === 2);
    const first = q(".bk-day b").textContent; await tap('[data-bk-move="1"]');
    check("the arrow moves the days, and Today brings them back", q(".bk-day b").textContent !== first && !!q("[data-bk-now]")); await tap("[data-bk-now]");
    check("today is the first day again", q(".bk-day b").textContent === first && !q("[data-bk-now]"));

    /* What the apps send, put in by hand: a stay that ends today, one that arrives, one that clashes, one the app closed. */
    const st = (id, source, a, b, o) => Object.assign({ id, unit_id: "u1", source, kind: "guest", status: "booked", check_in: iso(a), check_out: iso(b), clean_list: [], ext_uid: id, link_id: S().bookings.links[0].id, created_at: "2026-01-0" + (1 + S().bookings.stays.length) }, o);
    S().bookings.stays.push(st("in1", "airbnb", 0, 2, { guest_name: "Ken" }), st("out1", "airbnb", -2, 0, { guest_name: "Joy", guest_phone: "09171234567" }), st("dup", "booking", 3, 5, { created_at: "2099-01-01" }), st("shut", "airbnb", 9, 11, { kind: "block" }), st("old", "agoda", -40, -36, { cleaned_at: "x", guest_name: "<b>Mia" }));
    await tap('[data-bk-tab="guests"]'); await tap('[data-bk-tab="cal"]');
    check("two bookings with the same dates are the first thing on the page, with the one filled button", /One guest on two apps, or two guests/.test(text(".bk-alerts")) && qa("#content .btn-primary").filter(seen).length === 1 && !!q(".bk-alerts .btn-primary"), text(".bk-alerts"));
    check("both bars carry the warning", qa(".bk-bar.is-clash").length === 2);
    check("the figures count who comes, who leaves and what to clean", /Arriving today1Leaving today1To clean1Empty tonight0 of 1/.test(text(".office-sums")), text(".office-sums"));
    fits("Calendar");
    if (!phone) { q(".bk-table").open = true; check("the same days can be read as a list", /Tito Boy/.test(text(".bk-table table")) && qa(".bk-table tbody tr").length === 5, text(".bk-table")); }

    /* ---- Guests ---- */
    await tap(".bk-alerts [data-bk-open]");
    check("the alert opens that booking, with a way back to the calendar", /Is this one guest on two apps/.test(text("[data-next] b")) && qa(".office-back").some(b => seen(b) && /calendar/.test(b.textContent)), text(".office-item"));
    fits("One booking");
    await tap("[data-next] [data-bk-drop]"); await until(() => stayOf("dup").status !== "booked" || S().bookings.stays[0].status !== "booked"); await wait(200); // the test runner says yes to "are you sure"
    check("the copy is left out and frees its nights", stayOf("dup").status === "ignored" && /Left out/.test(text("[data-next] b")), text("[data-next]"));
    await tap(".office-back"); check("the way back leads to the calendar, without the warning", !!q(".bk-cal") && !q(".bk-alerts"));
    await tap('[data-bk-tab="guests"]');
    check("guests stand in the order of the day", qa(".office-rows h2").map(h => h.textContent.replace(/ \d+$/, "")).join() === "Arriving today,Leaving today,Coming next,Left,Cancelled or left out", qa(".office-rows h2").map(h => h.textContent).join());
    fits("Guests");
    if (phone) { q('[data-bk-row="old"]').scrollIntoView({ block: "center" }); await wait(100); const at = window.scrollY; await tap('[data-bk-row="old"]');
      check("on a phone a guest opens at the top, and the way back returns to the same place in the list", at > 100 && q(".office-item h2").getBoundingClientRect().top > 0 && window.scrollY < 10, at + " " + window.scrollY);
      await tap(".office-back"); check("the list is where it was", Math.abs(window.scrollY - at) < 60, at + " " + window.scrollY); }
    await tap('[data-bk-row="out1"]');
    check("the leaving guest: clean the unit, and who comes next", /Clean the unit/.test(text("[data-next]")) && /next guest arrives today/.test(text("[data-next]")) && !!q('.office-item a[href^="tel:"]'), text("[data-next]"));
    q("[data-bk-tick]").click(); q("#bk-clean-note").value = "Buy a bulb"; await tap('[data-next] [data-bk-clean="1"]', 700);
    check("clean: ticks and the note are kept", !!stayOf("out1").cleaned_at && stayOf("out1").clean_list.length === 1 && stayOf("out1").clean_note === "Buy a bulb", JSON.stringify(stayOf("out1")));
    check("then it asks for the amounts", /Write what the guest paid/.test(text("[data-next]")), text("[data-next]"));
    await tap("[data-next] [data-bk-money]");
    await tap("[data-bk-usual]");
    const usual = q("#bk-gross").value; put("bk-gross", "10,000");
    check("one amount fills in the others", q("#bk-fee").value.replace(",", "") === "1500" && q("#bk-vat").value === "180" && q("#bk-mine").value === "832" && q("#bk-cost").value === "500" && Number(usual.replace(/,/g, "")) >= 4000, [q("#bk-fee").value, q("#bk-vat").value, q("#bk-mine").value, usual].join());
    check("and says what is left for the owner", /For the owner: .6,988/.test(text("#bk-left")), text("#bk-left"));
    put("bk-fee", "2000"); put("bk-gross", "10,000");
    check("an amount somebody typed is not changed again", q("#bk-fee").value.replace(",", "") === "2000" && q("#bk-vat").value === "240", [q("#bk-fee").value, q("#bk-vat").value].join());
    put("bk-fee", "20000"); await saveForm(); check("an app cannot keep more than was paid", /cannot keep more/.test(text("#bk-modal .field-err")));
    put("bk-fee", "1500"); put("bk-vat", "180"); put("bk-mine", "832"); fits("The money form", "#bk-modal"); await saveForm();
    check("next: did the money come in", /Check that Airbnb paid out/.test(text("[data-next]")) && /8,320/.test(text("[data-next]")), text("[data-next]"));
    await tap("[data-next] [data-bk-received]", 350);
    check("next: send the owner their share", /Send the owner .6,988/.test(text("[data-next]")), text("[data-next]"));
    await tap("[data-next] [data-bk-send]"); put("bk-ref", "GC 1029"); await saveForm();
    check("all done, with the day and the reference", /All done/.test(text("[data-next]")) && /GC 1029/.test(text("[data-next]")) && stayOf("out1").owner_paid_on === iso(0), text("[data-next]"));
    if (phone) await tap(".office-back");
    await tap('[data-bk-row="in1"]'); await tap('.office-item [data-bk-edit]');
    check("a booking from an app keeps its dates: they change in the app", !q("#bk-in") && /change in Airbnb only/.test(text("#bk-modal")), text("#bk-modal"));
    put("bk-guests", "3"); await saveForm(); check("its guest can be written", String(stayOf("in1").guests) === "3" && /3/.test(text(".office-facts")));
    if (phone) await tap(".office-back");
    put("bk-search", "tito"); await wait(200); check("search finds a guest and keeps the cursor", qa("#bk-list .office-row").length === 1 && /Tito Boy/.test(text("#bk-list")));
    put("bk-search", "mia"); await wait(200); check("code in a name stays a name", /<b>Mia/.test(text("#bk-list")) && !q("#bk-list .office-row-top b b"));
    put("bk-search", ""); await wait(200);

    /* ---- Close nights ---- */
    await tap('[data-bk-tab="cal"]'); q("[data-bk-hold]").click(); await wait(250);
    put("bk-in", iso(1)); put("bk-out", iso(3)); await saveForm(); check("nights with a guest cannot be closed", /taken/.test(text("#bk-modal .field-err")), text("#bk-modal .field-err"));
    put("bk-in", iso(6)); put("bk-out", iso(8)); put("bk-notes", "Paint"); await saveForm();
    check("closed nights stand on the calendar", phone || qa(".bk-bar.kh").length === 1 && /Paint/.test(text(".bk-bar.kh")), text(".bk-cal"));

    /* ---- Money ---- */
    await tap('[data-bk-tab="money"]'); await wait(200);
    const month = text(".bk-steps h2");
    /* A booking counts in the month its guest leaves: Joy leaves today, Tito Boy (4,000, of which the owner gets 3,100) in five days. */
    const both = iso(5).slice(0, 7) === iso(0).slice(0, 7), paid = both ? "14,000" : "10,000", owed = both ? "10,088" : "6,988";
    check("this month: what guests paid and what the owners get", text(".office-sums").includes("Guests paid₱" + paid) && text(".office-sums").includes("For the owners₱" + owed), text(".office-sums"));
    check("the charts have their numbers", qa(".bd-cards .ch").length === 2 && /The apps/.test(text('[data-ch="bk-split"]')) && /Airbnb/.test(text('[data-ch="bk-apps"] table')), text(".bd-cards"));
    check("every owner has their share", /Every owner has their share/.test(text("#content")) || /To send to the owners/.test(text("#content")));
    fits("Money");
    await tap('[data-bk-month="-1"]'); check("another month", text(".bk-steps h2") !== month && !!q("[data-bk-thismonth]")); await tap('[data-bk-month="-1"]');
    fits("Money of another month"); await tap("[data-bk-thismonth]");

    /* ---- The other pages ---- */
    await go("listings", "rentals"); await tap('[data-pmtab="homes"]');
    const home = qa('[data-pms-row="homes"]').find(b => b.getAttribute("data-id") === "u1");
    check("Rentals: a nightly unit has its price and its guest, and is not called empty", /2,000 a night/.test(home.textContent) && /Guest until/.test(home.textContent) && !/Empty/.test(home.textContent), home.textContent);
    await tap(home, 350); check("its next step opens the calendar", /A guest is here until/.test(text("[data-next]")) && !!q('[data-next] [data-office-open="bookings|cal"]') && !/Find a tenant/.test(text(".office-item")), text("[data-next]"));
    await tap('[data-next] [data-office-open="bookings|cal"]', 350); check("and it does", !!q(".bk-cal"));
    await go("listings", "rentals"); await tap('[data-pmtab="reports"]', 350);
    check("the reports count the guest as a unit in use", /units are in use tonight/.test(text("#content")) && /Rent and bookings/.test(text("#content")), text(".bd-cards").slice(0, 300));
    await go("today");
    check("Today says who arrives", qa(".office-task").some(t => /Ken arrives/.test(t.textContent)), text(".bd-tasks").slice(0, 400));
    const task = qa(".office-task-open").find(t => /Ken arrives/.test(t.textContent)); if (task) await tap(task, 350);
    check("and opens that guest", /Ken/.test(text(".office-item h2")) && (!phone || seen(q(".office-item"))), text(".office-item h2"));

    /* A lease on nights that guests have booked. */
    P.tenants.push({ id: "t9", name: "Mario", createdAt: 1 });
    await go("listings", "rentals"); q('[data-pms-new="lease"]').click(); await wait(300);
    put("pms-lease-unit", "u1"); put("pms-lease-tenant", "t9"); put("pms-lease-start", iso(1)); put("pms-lease-end", iso(200)); put("pms-lease-rent", "15000");
    q('#pms-modal [data-pms-save]').click(); await wait(300);
    check("a lease cannot start on nights that guests booked", !!q("#pms-modal") && /taken in Bookings/.test(text("#pms-modal .field-err")), text("#pms-modal .field-err"));
    q("#pms-modal [data-pms-cancel]").click(); await wait(150);

    /* The owner of the sample building sees nights and money only. */
    P.units.push({ id: "u7", property_id: "p-seed-1", unit_number: "9A", createdAt: 1 }); S().bookings.units.push({ unit_id: "u7", active: true });
    S().bookings.stays.push(st("own", "agoda", -5, -2, { unit_id: "u7", guest_name: "Secret Name", guest_phone: "09170000000", gross: 5000, app_fee: 900, app_vat: 108, clean_cost: 300, manager_fee: 399, payout_on: iso(0), cleaned_at: "x" }));
    const role = async r => { const s = q("#user-role-select"); if (s) { s.value = r; s.dispatchEvent(new Event("change", { bubbles: true })); await wait(500); } return !!s; };
    if (await role("owner")) {
      check("the owner sees the stay and their share, never the guest", /Agoda/.test(text("#content")) && /3,293/.test(text("#content")) && !/Secret Name|0917 000/.test(text("#content")), text("#content").slice(0, 500));
      check("a unit rented by the night is not called empty", /more units? by the night/.test(text(".office-sums")) && /1 unit by the night/.test(text("#content")), text("#content").slice(0, 400));
      check("the owner has no Bookings page", !q('[data-office-go="bookings"]'));
      fits("Owner's page");
      await role("agent"); check("an agent has no Bookings page either", !q('[data-office-go="bookings"]'));
    } else check("the role switch is there", false);
    check("no script error on any of these pages", !errors.length, errors.join(" || "));
  } catch (e) { check("the test ran to the end", false, (e && e.stack || e) + " " + errors.join(" || ") + " " + text("#content").slice(0, 300)); }
  window.__msOk = window.__msChecks.every(c => c.ok);
  window.__msDone = true;
})();
