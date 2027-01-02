/* The page of a private link (connect.html): a client connects their own booking app, without an account.
 *
 * The manager makes the link in Bookings > Apps (js/office_bookings_page.js). Its code stands behind the #, so no server
 * log and no chat preview holds it. Every press goes to the edge function bookings-sync (.../client), and the database
 * decides what the link opens (supabase/migrations/0031_client_links.sql). Nothing is kept in this browser.
 *
 * connect.html#try=airbnb,agoda shows the same page without a server: nothing is sent or saved. The manager can look at
 * it before sending, and the tests use it. */
(function () {
  "use strict";
  var API = "https://hdkmvwxgjgzbuycjrbyq.supabase.co/functions/v1/bookings-sync";   // the same project as js/supabase-config.js
  /* get: where the app keeps its link. give: where it takes ours. site: only addresses we are sure of. */
  var ANY = { get: ["Sign in and open the calendar of your listing.", "Look for calendar sync, export or iCal.", "Copy the link that you find there."], give: ["In the same place look for import, or for the link of another calendar.", "Paste our link there and save."] };
  var APPS = {
    airbnb: { name: "Airbnb", site: "airbnb.com", get: ["Open airbnb.com, sign in and press Calendar.", "Choose your listing, then press Availability.", "Under Connect calendars press Connect to another website. Copy the Airbnb calendar link."],
      give: ["Go back to the same place in Airbnb.", "Paste our link in the calendar address field.", "Write a name you will know, then press Add calendar."] },
    booking: { name: "Booking.com", site: "admin.booking.com", get: ["Open admin.booking.com and sign in.", "Press Rates & Availability, then the calendar, then Sync calendars.", "Add a connection and copy the export link. If it asks what to share, choose booked dates only."],
      give: ["Go back to Sync calendars in Booking.com.", "Paste our link where it asks for the other calendar.", "Give it a name and save."] },
    agoda: { name: "Agoda", site: "ycs.agoda.com", get: ["Open ycs.agoda.com and sign in.", "Press Calendar, then Calendar connections.", "Find your room and press Copy calendar link."],
      give: ["Go back to Calendar connections in Agoda.", "Paste our link where it asks for another calendar.", "Give it a name and save."] },
    trip: { name: "Trip.com" }, klook: { name: "Klook" }, traveloka: { name: "Traveloka" }, vrbo: { name: "Vrbo", site: "vrbo.com" }, expedia: { name: "Expedia", site: "expediapartnercentral.com" },
    other: { name: "Google Calendar", say: "your other calendar", site: "calendar.google.com", get: ["Open calendar.google.com on a computer and go to the settings of your calendar.", "Find Integrate calendar.", "Copy the secret address in iCal format."], give: ["In Google Calendar press the plus beside Other calendars, then From URL.", "Paste our link and press Add calendar."] }
  };
  var page = document.getElementById("page"), view = null, code = "", trying = null, busy = false, later = {}, given = {}, note = "", asking = false;

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; }); }
  function app(id) { var a = APPS[id] || {}; return { id: id, name: a.name || "your app", say: a.say || a.name || "your app", site: a.site || "", get: a.get || ANY.get, give: a.give || ANY.give }; }
  function list(names) { return names.length < 2 ? names.join("") : names.slice(0, -1).join(", ") + " and " + names[names.length - 1]; }
  function named(apps) { return list(apps.map(function (a) { return app(a.source).say; })); }
  function day(iso) { try { return new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "Asia/Manila" }); } catch (e) { return ""; } }
  function who() { return view.manager + (view.office ? " of " + view.office : ""); }
  function mark(ok) { return '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ok ? '<path d="M5 12.5l4.5 4.5L19 7.5"/>' : '<path d="M7 7l10 10M17 7L7 17"/>') + "</svg>"; }
  function steps(all) { return '<ol class="do">' + all.map(function (s) { return "<li>" + esc(s) + "</li>"; }).join("") + "</ol>"; }

  /* ---------------- asking ---------------- */
  function pretend(what, p) {
    var t = trying, a = t.apps.filter(function (x) { return x.source === p.source; })[0];
    if (what === "allow") { if (p.name.length < 2) return { error: "Write your name" }; t.state = "open"; t.apps.forEach(function (x) { x.ours = "example"; }); }
    if (what === "link") { if (!/^https:\/\/[^/]+\../.test(p.url)) return { error: "Paste the whole link. It starts with https://" }; a.state = "ok"; return Object.assign({ found: 4 }, t); }
    if (what === "given") a.given = true;
    if (what === "stop") { t.state = "stopped"; t.stopped = new Date().toISOString(); }
    return t;
  }
  async function ask(what, p) {
    p = p || {};
    if (trying) return JSON.parse(JSON.stringify(pretend(what, p)));
    try {
      var r = await fetch(API + "/client", { method: "POST", credentials: "omit", referrerPolicy: "no-referrer", headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.assign({}, p, { token: code, do: what })) });
      var j = null; try { j = await r.json(); } catch (e) { j = null; }
      if (j && (j.state || j.error) && (r.ok || r.status === 400 || j.state === "none")) return j;
      return { error: "Something is not working here. Try again in a few minutes.", down: true };
    } catch (e) { return { error: "There is no answer. Check your internet connection and try again.", down: true }; }
  }

  /* ---------------- which screen ---------------- */
  /* One app after the other: first its link to us, then ours to it. What the client puts off waits on the last screen. */
  function next() {
    for (var i = 0; i < view.apps.length; i++) {
      var a = view.apps[i];
      if (a.state !== "ok" && !later[a.source]) return { get: a };
      if (a.state === "ok" && !a.given && !given[a.source] && a.ours) return { give: a };
    }
    return null;
  }
  function top(title, say, at) {
    var n = view && view.apps ? 1 + view.apps.length * 2 : 0;
    return (trying ? '<p class="look">This is only a look with made-up names. Nothing is sent or saved.</p>' : "") +
      (at ? '<p class="step">Step ' + at + " of " + n + '</p><ol class="bar" aria-hidden="true">' + Array.from({ length: n }, function (x, i) { return "<li" + (i < at ? ' class="is-done"' : "") + "></li>"; }).join("") + "</ol>" : "") +
      (note ? '<p class="good" role="status">' + mark(true) + "<span>" + esc(note) + "</span></p>" : "") +
      '<h1 tabindex="-1">' + esc(title) + "</h1>" + (say ? '<p class="say">' + esc(say) + "</p>" : "");
  }
  function draw(html, quiet) {
    page.innerHTML = '<div class="screen">' + html + "</div>";
    if (!quiet) { window.scrollTo(0, 0); var h = page.querySelector("h1"); if (h) h.focus({ preventScroll: true }); }
    note = "";
  }
  function show() {
    asking = false;
    if (!view || view.state === "none") return draw(top("This link is not complete", "Open the link from the message again, or copy all of it. If it still does not open, ask for a new one in the chat."));
    if (view.state === "old") return draw(top("This link has stopped working", "It worked for 7 days. Ask " + view.manager + " for a new one."));
    if (view.state === "cancelled") return draw(top("This link was cancelled", "Ask " + view.manager + " for a new one."));
    if (view.state === "stopped") return draw(top("The connection is stopped", who() + " no longer gets your calendar for " + view.unit + ", since " + day(view.stopped) + ". To connect it again, ask for a new link.") + '<p class="say">You can also take our calendar out of your app. It no longer gives any dates.</p>');
    if (view.state === "ask") return allowScreen();
    var n = view.state === "open" ? next() : null;
    if (n && n.get) return getScreen(n.get);
    if (n && n.give) return giveScreen(n.give);
    doneScreen();
  }
  function at(a, give) { return 2 + view.apps.indexOf(a) * 2 + (give ? 1 : 0); }

  function allowScreen() {
    var two = view.apps.map(function (a) { return app(a.source).name; }), other = two[1] || "Other apps";
    function week(cls) { return "<div>" + [0, 0, 1, 1, 1, 0, 0].map(function (x) { return "<i" + (x ? ' class="' + cls + '"' : "") + "></i>"; }).join("") + "</div>"; }
    draw(top("Connect your booking calendar", who() + " looks after " + view.unit + " and asks for your " + named(view.apps) + " calendar.", 1) +
      '<div class="nights"><b aria-hidden="true">' + esc(two[0]) + "</b>" + week("is-sold") + '<b aria-hidden="true">' + esc(other) + "</b>" + week("is-shut") + "<p>A night that is sold in one place closes in the others.</p></div>" +
      '<ul class="facts"><li>' + mark(true) + "<span>We read which nights are taken, and what the app writes beside them, such as a booking number.</span></li><li>" + mark(true) + "<span>You can stop it on this page at any time.</span></li>" +
      '<li class="is-no">' + mark(false) + "<span>We never ask for your password. We cannot see your messages or your earnings, or change your listing.</span></li></ul>" +
      '<form novalidate><p class="words">' + esc(view.words) + '</p><div class="field"><label for="c-name">Your name</label><input id="c-name" autocomplete="name" maxlength="120" enterkeyhint="done"><p class="wrong" role="alert"></p><p class="hint">We keep your name, the day and the sentence above.</p></div><button class="btn is-main" type="submit">I allow this</button></form>' +
      "<details><summary>What we keep, and who sees it</summary><p>We keep your name, the day, the sentence and the calendar link that you paste. From the calendar we read the taken nights and what the app writes beside them, such as a booking number or the last digits of a guest's mobile number.</p><p>" + esc(view.manager) + " sees that, and the other apps get only the nights. When you stop, we delete the calendar link at once and your name a year later. The bookings that were already read stay in the calendar.</p></details>");
    on(page.querySelector("form"), "submit", function (e) {
      e.preventDefault();
      var name = page.querySelector("#c-name").value.trim();
      if (name.length < 2) return wrong("Write your name");
      go("allow", { name: name }, "One moment…");
    });
  }
  function getScreen(a) {
    var p = app(a.source), paste = navigator.clipboard && navigator.clipboard.readText;
    draw(top("Copy the link from " + p.say + (a.state === "bad" ? " again" : ""), a.state === "bad" ? "The link we have does not work any more." : "", at(a)) + steps(p.get) + (p.site ? '<a class="btn" href="https://' + p.site + '" target="_blank" rel="noopener noreferrer">Open ' + esc(p.site) + "</a>" : "") +
      '<form novalidate><div class="field"><label for="c-url">Paste the link here</label><div class="row"><input id="c-url" type="url" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https://" enterkeyhint="done">' + (paste ? '<button class="btn" type="button" data-paste>Paste</button>' : "") + '</div><p class="wrong" role="alert"></p></div><button class="btn is-main" type="submit">Check this link</button></form>' +
      '<button class="btn is-plain" type="button" data-later>' + (view.apps.length > 1 ? "Skip " + esc(p.say) + " for now" : "Do this later") + "</button>" +
      "<details><summary>I cannot find it</summary><p>The phone app does not always show it. Open " + esc(p.site || "the app's website") + " in Chrome or Safari instead, and ask the browser for the desktop site.</p><p>Or do it on a computer: send yourself this page's link and open it there.</p>" + '<button class="btn" type="button" data-self>Copy this page\'s link</button><p>You can also ask ' + esc(view.manager) + " in the chat.</p></details>");
    function send() {
      var url = page.querySelector("#c-url").value.trim().replace(/^webcals?:/i, "https:");
      if (!url) return wrong("Paste the link first");
      if (!/^https:\/\//i.test(url)) return wrong("Paste the whole link. It starts with https://");
      go("link", { source: a.source, url: url }, "Reading your calendar…", function (r) {
        given[a.source] = false;
        note = p.name + " works. " + (r.found ? "It has " + r.found + (r.found === 1 ? " booking or closed date" : " bookings or closed dates") + " from today on." : "It has no taken nights now.");
      });
    }
    on(page.querySelector("form"), "submit", function (e) { e.preventDefault(); send(); });
    on(page.querySelector("[data-paste]"), "click", async function () { var i = page.querySelector("#c-url"); try { i.value = (await navigator.clipboard.readText()).trim(); if (i.value) send(); else i.focus(); } catch (e) { i.focus(); } });
    on(page.querySelector("[data-later]"), "click", function () { later[a.source] = true; show(); });
    on(page.querySelector("[data-self]"), "click", function (e) { copy(location.href, e.target, null); });
  }
  function giveScreen(a) {
    var p = app(a.source);
    draw(top("Now give " + p.say + " our calendar", "Then " + p.say + " closes the nights that are sold elsewhere.", at(a, true)) +
      '<div class="field"><label for="c-ours">Our link</label><div class="row"><input id="c-ours" readonly value="' + esc(API + "/ics/" + a.ours + ".ics") + '"><button class="btn" type="button" data-copy>Copy</button></div><p class="wrong" role="alert"></p></div>' + steps(p.give) + (p.site ? '<a class="btn" href="https://' + p.site + '" target="_blank" rel="noopener noreferrer">Open ' + esc(p.site) + "</a>" : "") +
      '<button class="btn is-main" type="button">Copy our link</button><button class="btn is-plain" type="button" data-later>Do this later</button>');
    // The big button is always the next thing to do: first copy, then say that it is pasted.
    var box = page.querySelector("#c-ours"), main = page.querySelector(".is-main"), copied = false;
    async function take(b) { if (await copy(box.value, b, box) && !copied) { copied = true; main.textContent = "I pasted it"; page.querySelector(".do li").classList.add("is-now"); } }
    on(page.querySelector("[data-copy]"), "click", function (e) { take(e.target); });
    on(main, "click", function () { if (copied) go("given", { source: a.source }, "One moment…"); else take(main); });
    on(page.querySelector("[data-later]"), "click", function () { given[a.source] = true; show(); });
  }
  function doneScreen() {
    var open = view.state === "open", ok = view.apps.filter(function (a) { return a.state === "ok"; }), all = ok.length === view.apps.length && ok.every(function (a) { return a.given; });
    var rows = view.apps.map(function (a) {
      var p = app(a.source), half = a.state === "ok" && !a.given && a.ours, w = a.state === "ok" ? (half ? "We read it. It does not have our calendar yet." : "Connected") : a.state === "bad" ? "It worked before, but we cannot read it now." : "Not connected yet";
      var b = !open ? "" : a.state !== "ok" ? "Connect" : half ? "Finish" : "";
      return '<li class="' + (a.state === "ok" && !half ? "is-ok" : "") + '"><div><b>' + esc(p.name) + "</b><span>" + w + "</span></div>" + (b ? '<button class="btn" type="button" data-again="' + esc(a.source) + '" aria-label="' + b + ", " + esc(p.name) + '">' + b + "</button>" : "") + "</li>";
    }).join("");
    draw(top(!ok.length ? "Nothing is connected yet" : all ? (open ? "All done, thank you" : "Your calendar is connected") : "Almost done",
      !ok.length ? (open ? "You can do it now, or open this link again before " + day(view.until) + "." : "This link worked for 7 days. Ask " + view.manager + " for a new one.") : view.manager + " now sees which nights of " + view.unit + " are taken. " + (all ? "You have nothing more to do." : open ? "You can finish the rest now, or open this link again before " + day(view.until) + "." : "To change something, ask " + view.manager + " for a new link.")) +
      (rows ? '<ul class="apps">' + rows + "</ul>" : "") +
      (ok.length || open ? '<section class="end"><h2>Do you want to stop?</h2><div id="c-end"></div></section>' : ""));
    stopPart();
    Array.prototype.forEach.call(page.querySelectorAll("[data-again]"), function (b) {
      on(b, "click", function () { var id = b.getAttribute("data-again"), a = view.apps.filter(function (x) { return x.source === id; })[0]; later[id] = false; given[id] = false; if (a.state !== "ok") return getScreen(a); giveScreen(a); });
    });
  }
  function stopPart() {
    var box = page.querySelector("#c-end"); if (!box) return;
    var ok = view.apps.filter(function (a) { return a.state === "ok"; });
    box.innerHTML = asking ? "<p>" + esc(ok.length ? "New bookings on " + named(ok) + " will no longer reach " + view.manager + ", so the same night can be sold twice." : view.manager + " can no longer connect anything with this link.") + ' We tell them.</p><div class="row"><button class="btn is-stop" type="button" data-stop>Yes, stop it</button><button class="btn" type="button" data-keep>Keep it</button></div><p class="wrong" role="alert"></p>'
      : "<p>Keep the message with this link. You can open it at any time to stop.</p>" + '<button class="btn" type="button" data-asks>Stop the connection</button>';
    on(box.querySelector("[data-asks]"), "click", function () { asking = true; stopPart(); box.querySelector("[data-stop]").focus(); });
    on(box.querySelector("[data-keep]"), "click", function () { asking = false; stopPart(); box.querySelector("[data-asks]").focus(); });
    on(box.querySelector("[data-stop]"), "click", function () { go("stop", {}, "Stopping…"); });
  }

  /* ---------------- pressing ---------------- */
  function on(el, what, f) { if (el) el.addEventListener(what, f); }
  function wrong(text) {
    var w = page.querySelector(".wrong"), f = page.querySelector(".field"), i = f && f.querySelector("input:not([readonly])");
    if (w) w.textContent = text.replace(/([^.!?/])$/, "$1.");
    if (i) { f.classList.add("is-bad"); i.setAttribute("aria-invalid", "true"); i.focus(); }
  }
  async function go(what, p, waiting, then) {
    if (busy) return;
    var b = page.querySelector(what === "stop" ? "[data-stop]" : ".is-main"), old = b ? b.textContent : "", mine = code;
    busy = true; if (b) { b.disabled = true; b.textContent = waiting; }
    var r = await ask(what, p);
    busy = false; if (mine !== code) return;
    if (r.error) { if (b && b.isConnected) { b.disabled = false; b.textContent = old; } return wrong(r.error); }
    view = r; if (then && r.state === "open") then(r);
    show();
  }
  async function copy(text, b, box) {
    var old = b.textContent, main = b.classList.contains("is-main");
    try { await navigator.clipboard.writeText(text); if (!main) { b.textContent = "Copied"; setTimeout(function () { b.textContent = old; }, 2500); } return true; }
    catch (e) { if (box) { box.focus(); box.select(); } var w = page.querySelector(".wrong"); if (w) w.textContent = box ? "Press and hold the link, then choose Copy." : "Copy the address at the top of your browser."; return !!box; }
  }

  async function start() {
    var h = location.hash.slice(1), t = /^try=([a-z,]{1,90})$/.exec(h);
    code = h; busy = false; view = null; trying = null; later = {}; given = {}; note = "";
    if (t) { var ids = t[1].split(",").filter(function (x) { return APPS[x]; }); if (ids.length) trying = { state: "ask", manager: "Maria Santos", office: "SEA ESTATES", unit: "Sample House, Unit 1", until: new Date(Date.now() + 7 * 864e5).toISOString(), words: "I allow Maria Santos (SEA ESTATES) to read which nights are taken in " + list(ids.map(function (x) { return app(x).name; })) + " for Sample House, Unit 1, and to give our shared calendar of taken nights to the same apps, until I stop it.", apps: ids.map(function (x) { return { source: x, state: "todo", given: false }; }) }; }
    else if (!/^[0-9a-f]{64}$/.test(h)) return show();
    page.innerHTML = '<p class="wait" role="status">Opening your page…</p>';
    var r = await ask("open"); if (code !== h) return;
    if (r.error) {
      draw(top("The page did not open", r.error) + '<button class="btn is-main" type="button">Try again</button>');
      return on(page.querySelector(".is-main"), "click", start);
    }
    view = r; show();
  }
  window.addEventListener("hashchange", start);
  start();
})();
