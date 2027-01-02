"use strict";
/* The client's page of a private link (connect.html) in a real browser, at computer and phone width: allowing it, pasting
 * the app's link, giving ours back, putting things off, stopping, and every way the link or the net can fail.
 * The page stands alone, so it is opened in a frame on top of whichever page the runner loaded, with a pretend service.
 * What the real one does is proved in tests/bookings_sync_node.js and tests/db/test_client_links.sql. */
window.__msChecks = [];
window.__msDone = false;
const check = (name, ok, detail = "") => window.__msChecks.push({ name, ok: !!ok, detail: String(detail) });
(async () => {
  let frame;
  try {
    const wait = ms => new Promise(r => setTimeout(r, ms));
    frame = document.createElement("iframe"); frame.title = "client link test";
    frame.style.cssText = "position:fixed;left:0;top:0;width:100vw;height:100vh;border:0;z-index:2147483000;background:#fff";
    frame.src = "connect.html"; const loaded = new Promise(r => { frame.onload = r; }); document.body.appendChild(frame); await loaded; await wait(200);
    const w = frame.contentWindow, d = frame.contentDocument, q = s => d.querySelector(s), qa = s => Array.from(d.querySelectorAll(s));
    const text = s => ((q(s) || {}).textContent || "").replace(/\s+/g, " "), h1 = () => text("h1"), press = async (s, ms = 120) => { const b = q(s); if (!b) throw new Error("nothing to press: " + s + " on " + h1()); b.click(); await wait(ms); };
    const errors = []; w.addEventListener("error", e => errors.push(e.message)); w.addEventListener("unhandledrejection", e => errors.push(String(e.reason)));
    const fits = where => {
      const small = qa("body *").filter(e => e.offsetParent && Array.from(e.childNodes).some(n => n.nodeType === 3 && n.textContent.trim()) && parseFloat(w.getComputedStyle(e).fontSize) < 15);
      const low = qa("button, .btn, input, summary, .foot a").filter(e => e.offsetParent && e.getBoundingClientRect().height < 43.5), main = qa(".btn.is-main").filter(e => e.offsetParent);
      check(where + ": large text, large buttons, one main button, no sideways scroll", !small.length && !low.length && main.length <= 1 && d.documentElement.scrollWidth <= w.innerWidth + 1, [small.map(e => e.outerHTML.slice(0, 60)), low.map(e => e.outerHTML.slice(0, 60)), main.length, d.documentElement.scrollWidth].join(" "));
    };

    check("without a code it says the link is not complete", /not complete/.test(h1()), h1());
    const calls = []; let copied = "";
    Object.defineProperty(w.navigator, "clipboard", { configurable: true, value: { writeText: async t => { copied = t; } } });
    let V, answer = null;
    const fresh = () => ({ state: "ask", manager: "Rosa <b>Cruz</b>", office: "SEA ESTATES", unit: "Beach House, Unit Loft", until: "2027-01-07T04:00:00Z", words: "I allow Rosa to read which nights are taken, until I stop it.", apps: [{ source: "airbnb", state: "todo", given: false }, { source: "agoda", state: "todo", given: false }] });
    const app = s => V.apps.find(a => a.source === s);
    w.fetch = async (url, o) => {
      const b = JSON.parse(o.body); calls.push([url, b, o]);
      if (answer) { const a = answer; if (a.once !== false) answer = null; if (a.lost) throw new TypeError("Failed to fetch"); return new Response(a.html || JSON.stringify(a.body), { status: a.status || 200 }); }
      if (b.do === "allow") { V.state = "open"; }
      if (b.do === "link") { const a = app(b.source); a.state = "ok"; a.ours = "f".repeat(64); return new Response(JSON.stringify(Object.assign({ found: b.source === "airbnb" ? 3 : 0 }, V))); }
      if (b.do === "given") app(b.source).given = true;
      if (b.do === "stop") { V = { state: "stopped", manager: V.manager, office: V.office, unit: V.unit, stopped: "2026-12-31T04:00:00Z" }; }
      return new Response(JSON.stringify(V));
    };
    const token = "ab".repeat(32), visit = async (v, t = token) => { V = v; w.location.hash = "#x"; await wait(60); w.location.hash = "#" + t; await wait(200); };

    /* ---- Allowing ---- */
    await visit(fresh());
    check("the first screen names the manager, the unit and the apps", /Rosa <b>Cruz<\/b> of SEA ESTATES looks after Beach House, Unit Loft and asks for your Airbnb and Agoda calendar/.test(text("main")) && !q("main b b"), text("main"));
    check("it says what is read and what never is", /which nights are taken/.test(text(".facts")) && /never ask for your password/.test(text(".facts")) && /What we keep/.test(text("summary")));
    check("the code goes to our own service in the body only", calls.length === 1 && /^https:\/\/[a-z]+\.supabase\.co\/functions\/v1\/bookings-sync\/client$/.test(calls[0][0]) && calls[0][1].token === token && calls[0][1].do === "open" && calls[0][2].credentials === "omit", calls[0] && calls[0][0]);
    fits("Allow");
    await press("form .is-main");
    check("a name is asked for, at the field", /Write your name\./.test(text(".wrong")) && d.activeElement.id === "c-name" && calls.length === 1, text(".wrong"));
    q("#c-name").value = "Ana Reyes"; await press("form .is-main");
    check("then the first app opens, with where to press in it", /Copy the link from Airbnb/.test(h1()) && qa(".do li").length === 3 && /Step 2 of 5/.test(text(".step")) && calls[1][1].name === "Ana Reyes", h1());
    check("the new screen is told to a screen reader", d.activeElement === q("h1"));
    fits("Paste");

    /* ---- Pasting ---- */
    await press("form .is-main"); check("an empty box is told", /Paste the link first/.test(text(".wrong")));
    q("#c-url").value = "airbnb.com/x"; await press("form .is-main"); check("half a link never leaves the phone", /starts with https/.test(text(".wrong")) && calls.length === 2, text(".wrong"));
    answer = { status: 400, body: { error: "The app says this link is not valid any more" } }; q("#c-url").value = "https://www.airbnb.com/1.ics"; await press("form .is-main");
    check("a link that does not work is told, the box keeps it and the button is free again", /not valid any more\./.test(text(".wrong")) && /1\.ics/.test(q("#c-url").value) && !q("form .is-main").disabled && /Check this link/.test(text("form .is-main")), text(".wrong"));
    answer = { lost: true }; await press("form .is-main"); check("no internet is told in plain words", /Check your internet connection/.test(text(".wrong")), text(".wrong"));
    answer = { status: 502, html: "<html>Bad gateway" }; await press("form .is-main"); check("a fault of ours too", /not working here/.test(text(".wrong")) && !/gateway/i.test(text("main")), text(".wrong"));
    q("summary").click(); await wait(50); check("who cannot find it gets another way", /desktop site/.test(text("details")) && /on a computer/.test(text("details")));
    await press("[data-self]"); check("and can take the page to a computer", copied === w.location.href);
    q("#c-url").value = "webcal://www.airbnb.com/1.ics"; const before = calls.length; q("form .is-main").click(); q("form .is-main").click(); await wait(150);
    check("two quick taps ask once, and a webcal link is made readable", calls.length === before + 1 && calls[before][1].url === "https://www.airbnb.com/1.ics", calls.length - before);

    /* ---- Ours in return ---- */
    check("it says at once that it works, and asks for ours to be pasted there", /Airbnb works\. It has 3 bookings or closed dates/.test(text(".good")) && /Now give Airbnb our calendar/.test(h1()) && /\/bookings-sync\/ics\/f{64}\.ics$/.test(q("#c-ours").value), text("main"));
    fits("Give");
    check("the big button copies first", /Copy our link/.test(text(".is-main"))); await press(".is-main");
    check("then it asks if it is pasted", copied === q("#c-ours").value && /I pasted it/.test(text(".is-main")) && calls.length === before + 1, text(".is-main"));
    await press(".is-main");
    check("then the next app", /Copy the link from Agoda/.test(h1()) && calls[calls.length - 1][1].do === "given" && !q(".good"), h1());

    /* ---- Later, done and stopping ---- */
    await press("[data-later]");
    check("what was put off waits on the last screen, with a day", /Almost done/.test(h1()) && /Not connected yet/.test(text(".apps")) && /before January 7/.test(text(".say")), text("main"));
    fits("Last screen");
    await press("[data-again]"); q("#c-url").value = "https://www.agoda.com/1.ics"; await press("form .is-main");
    check("an empty calendar is fine", /Agoda works\. It has no taken nights now/.test(text(".good")), text(".good"));
    await press("[data-later]"); check("ours can wait too, and is not called done", /does not have our calendar yet/.test(text(".apps")) && /Almost done/.test(h1()), text(".apps"));
    await press("[data-again]"); await press(".is-main"); await press(".is-main");
    check("all done", /All done, thank you/.test(h1()) && qa(".apps .is-ok").length === 2 && !q("[data-again]"), text("main"));
    await visit(V); check("opened again it goes straight to the last screen", /All done/.test(h1()));
    await press("[data-asks]"); check("stopping says what it does, and asks once more", /same night can be sold twice/.test(text(".end")) && V.state === "open"); fits("Stop");
    await press("[data-keep]"); check("it can be kept", !!q("[data-asks]") && V.state === "open");
    await press("[data-asks]"); await press("[data-stop]"); check("stopped", /connection is stopped/.test(h1()) && /since December 31/.test(text(".say")), text("main"));

    /* ---- Links that open nothing more ---- */
    const done = (o, given) => Object.assign(fresh(), { state: "over", apps: [Object.assign({ source: "airbnb", state: "ok", given: given !== false }, o)] });
    await visit(done()); check("after seven days a connected client sees it and can still stop, no more", /Your calendar is connected/.test(h1()) && !!q("[data-asks]") && !q("[data-again]") && !q("#c-ours"), text("main"));
    await visit(Object.assign(fresh(), { state: "over", apps: [] })); check("after seven days with nothing connected: whom to ask", /Nothing is connected/.test(h1()) && /Ask Rosa/.test(text(".say")) && !q("[data-asks]"), text("main"));
    await visit(Object.assign(fresh(), { state: "open", apps: [{ source: "airbnb", state: "bad", given: true, ours: "f".repeat(64) }] })); check("a link that broke is asked for again", /Copy the link from Airbnb again/.test(h1()) && /does not work any more/.test(text(".say")), text("main"));
    await visit({ state: "old", manager: "Rosa" }); check("an old link says so and whom to ask", /stopped working/.test(h1()) && /Ask Rosa for a new one/.test(text(".say")));
    await visit({ state: "cancelled", manager: "Rosa" }); check("a cancelled one too", /was cancelled/.test(h1()) && !q("button"));
    answer = { status: 404, body: { state: "none" } }; await visit(fresh()); check("an unknown code opens nothing", /not complete/.test(h1()), h1());
    answer = { lost: true }; await visit(fresh()); check("no internet at the start: try again", /did not open/.test(h1()) && !!q(".is-main")); await press(".is-main", 200); check("and trying again opens it", /Connect your booking calendar/.test(h1()), h1());
    const asked = calls.length; await visit(fresh(), "short"); check("half a code asks nobody", /not complete/.test(h1()) && calls.length === asked);

    /* ---- Only a look ---- */
    await visit(fresh(), "try=airbnb,booking,nonsense"); check("the manager can look at it without sending anything", /only a look/.test(text(".look")) && /Airbnb and Booking\.com/.test(text(".say")), text("main"));
    q("#c-name").value = "Me"; await press("form .is-main"); q("#c-url").value = "https://a.b/c"; await press("form .is-main"); check("the look goes through the same screens and asks no server", /Now give Airbnb/.test(h1()) && calls.length === asked, h1());
    check("no errors on the page", !errors.length, errors.join(" | "));
  } catch (e) { check("the test ran to its end", false, (e && e.stack) || e); }
  if (frame) frame.remove();
  window.__msOk = window.__msChecks.length > 0 && window.__msChecks.every(c => c.ok);
  window.__msDone = true;
})();
