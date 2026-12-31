/* Bookings by the night: Airbnb, Booking.com, Agoda and the other apps beside our own guests (2026-12-31).
 *
 * What can be worked out without the app: which bookings share a night, who arrives and leaves, what is still to
 * clean, where the money of a booking goes, what to do next, and how the calendar and the other three parts look.
 * js/office_bookings_page.js fetches the records and does what a tap asks for. The database keeps the rules
 * (supabase/migrations/0030_bookings.sql); here they are only shown. Days are "2027-01-05"; the day a guest
 * leaves is free for the next one.
 *
 * UMD: the browser gets window.ESREALTY_BOOKINGS, Node gets the same object for the test. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ESREALTY_BOOKINGS = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /* id, name, colour class (four colours that stay apart for everybody, the rest share one and are named on the bar),
     where the app keeps its calendar link, and what to watch for. */
  var APPS = [
    { id: "airbnb", name: "Airbnb", c: "ka", where: ["Open Calendar and choose the listing.", "Press Availability, then Connect to another website."] },
    { id: "booking", name: "Booking.com", c: "kb", where: ["In the extranet open Rates & Availability, then the calendar.", "Press Sync calendars, then add a connection."], note: "If it asks what to share, choose booked dates only. It works for a listing with one unit." },
    { id: "agoda", name: "Agoda", c: "kc", where: ["In the partner portal open Calendar, then Calendar connections.", "Find the room, then press Copy calendar link."], note: "Agoda shows this only for a room type with one room." },
    { id: "trip", name: "Trip.com", c: "kd", where: ["Open the calendar of the listing and look for calendar sync or iCal."] },
    { id: "klook", name: "Klook", c: "kd", where: ["Look for calendar sync or iCal in the calendar settings."], note: "Not every Klook account has it. Without it, add those bookings by hand." },
    { id: "traveloka", name: "Traveloka", c: "kd", where: ["Look for calendar sync or iCal in the calendar settings."], note: "Not every Traveloka account has it. Without it, add those bookings by hand." },
    { id: "vrbo", name: "Vrbo", c: "kd", where: ["Open the calendar of the listing.", "Use Import and Export calendar."] },
    { id: "expedia", name: "Expedia", c: "kd", where: ["In Partner Central open the calendar and look for calendar sync or iCal."] },
    { id: "other", name: "Google Calendar or another app", short: "Other", c: "kd", where: ["In Google Calendar open the calendar's settings.", "Copy the secret address in iCal format."] }
  ];
  var DIRECT = { id: "direct", name: "Direct", c: "ke" };
  function app(id) { if (id === "direct") return DIRECT; for (var i = 0; i < APPS.length; i++) if (APPS[i].id === id) return APPS[i]; return APPS[APPS.length - 1]; }
  function appName(id) { var a = app(id); return a.short || a.name; }

  /* ---------------- days and words ---------------- */
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"], WEEK = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function utc(day) { var p = String(day).split("-"); return Date.UTC(+p[0], p[1] - 1, +p[2]); }
  function addDays(day, n) { var d = new Date(utc(day) + n * 86400000); return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate()); }
  function nights(a, b) { return Math.round((utc(b) - utc(a)) / 86400000); }
  function weekday(day) { return new Date(utc(day)).getUTCDay(); }
  function plural(n, one, many) { return n + " " + (n === 1 ? one : many || one + "s"); }
  function dayWords(day, today) {
    if (!day) return "";
    var p = day.split("-");
    return (today && day === today ? "Today, " : "") + MONTHS[p[1] - 1] + " " + (+p[2]) + (today && p[0] !== today.slice(0, 4) && Math.abs(nights(today, day)) > 120 ? ", " + p[0] : "");
  }
  function span(s) { return dayWords(s.check_in) + " to " + dayWords(s.check_out) + ", " + plural(nights(s.check_in, s.check_out), "night"); }
  function clock(t) { var m = /^(\d{1,2}):(\d{2})/.exec(String(t || "")); if (!m) return ""; var h = +m[1]; return (h % 12 || 12) + (m[2] === "00" ? "" : ":" + m[2]) + (h < 12 ? " AM" : " PM"); }
  function monthOf(day) { return String(day).slice(0, 7); }
  function monthName(key) { var p = key.split("-"); return LONG[p[1] - 1] + " " + p[0]; }
  function monthEdge(key, add) { var p = key.split("-"), n = +p[0] * 12 + (+p[1] - 1) + (add || 0); return Math.floor(n / 12) + "-" + pad(n % 12 + 1); }
  function num(v) { var n = Number(v); return v === null || v === undefined || v === "" || !isFinite(n) ? 0 : n; }
  function has(v) { return v !== null && v !== undefined && v !== ""; }
  function round(n) { return Math.round(n * 100) / 100; }

  /* ---------------- nights ---------------- */
  function live(s) { return s.status === "booked" && s.kind !== "block"; }
  function meet(a, b) { return a.check_in < b.check_out && a.check_out > b.check_in; }
  function who(s) { return s.kind === "hold" ? "Closed by us" : s.guest_name || (s.source === "direct" ? "Direct guest" : "Guest from " + appName(s.source)); }
  /* Leases as nights: [{id, unit_id, from, to (last night's morning after, or ""), name}] */
  function leaseMeets(l, a, b) { return l.from < b && (!l.to || l.to > a); }
  /* Every pair that shares a night from today on. same: both apps tell of the very same dates, which is mostly one booking seen twice. */
  function clashes(stays, leases, today) {
    var list = stays.filter(function (s) { return live(s) && s.check_out > today; }).sort(function (a, b) { return a.check_in < b.check_in ? -1 : a.check_in > b.check_in ? 1 : 0; }), out = [];
    list.forEach(function (a, i) {
      for (var k = i + 1; k < list.length; k++) if (list[k].unit_id === a.unit_id && meet(a, list[k])) out.push({ unit_id: a.unit_id, a: a, b: list[k], same: a.check_in === list[k].check_in && a.check_out === list[k].check_out && a.source !== list[k].source && a.kind === "guest" && list[k].kind === "guest" });
      (leases || []).forEach(function (l) { if (l.unit_id === a.unit_id && leaseMeets(l, a.check_in, a.check_out)) out.push({ unit_id: a.unit_id, a: a, lease: l }); });
    });
    return out;
  }
  function takenBy(stays, leases, unit, from, to, not) {
    var s = stays.filter(function (x) { return live(x) && x.unit_id === unit && x.id !== not && x.check_in < to && x.check_out > from; })[0];
    if (s) return (s.kind === "hold" ? "nights your office closed" : s.source === "direct" ? "a direct booking" : appName(s.source)) + ", " + span(s);
    var l = (leases || []).filter(function (x) { return x.unit_id === unit && leaseMeets(x, from, to); })[0];
    return l ? "the lease of " + l.name : "";
  }
  function tonight(stays, unit, today) { return stays.filter(function (s) { return live(s) && s.unit_id === unit && s.check_in <= today && s.check_out > today; })[0] || null; }

  /* One unit's row on the calendar: bars from the middle of the first day to the middle of the last, so that one guest can
     leave and the next arrive on the same day. Two that share a night stand on two lines. Days an app closed by itself
     are shown only where nothing else explains them. */
  function row(unit, stays, leases, from, days) {
    var end = addDays(from, days), out = [], lanes = [];
    function put(b) {
      var a = Math.max(0, nights(from, b.from) * 2 + 1), z = b.to ? Math.min(days * 2, nights(from, b.to) * 2 + 1) : days * 2;
      if (z <= a) return;
      var lane = 0;
      while (lanes[lane] > a) lane++;
      lanes[lane] = z;
      out.push(Object.assign(b, { at: a + 1, wide: z - a, lane: lane + 1, before: b.from < from, after: !b.to || b.to >= end }));
    }
    var mine = stays.filter(function (s) { return s.unit_id === unit && s.status === "booked"; }), full = [];
    leases.filter(function (l) { return l.unit_id === unit && leaseMeets(l, from, end); }).forEach(function (l) { full.push([l.from, l.to || end]); });
    mine.filter(live).forEach(function (s) { full.push([s.check_in, s.check_out]); });
    var bars = [];
    leases.forEach(function (l) { if (l.unit_id === unit && leaseMeets(l, from, end)) bars.push({ id: l.id, lease: true, from: l.from, to: l.to, c: "kt", text: l.name || "Tenant", tip: "Tenant, by the month" }); });
    mine.forEach(function (s) { if (live(s) && s.check_in < end && s.check_out > from) bars.push({ id: s.id, from: s.check_in, to: s.check_out, kind: s.kind, c: s.kind === "hold" ? "kh" : app(s.source).c, app: s.kind === "hold" ? "" : appName(s.source), text: s.kind === "hold" ? s.notes || "Closed by us" : s.guest_name || "", tip: who(s) + ", " + span(s) }); });
    mine.forEach(function (s) {
      if (s.kind !== "block" || s.check_in >= end || s.check_out <= from) return;
      var left = [[s.check_in > from ? s.check_in : from, s.check_out < end ? s.check_out : end]];
      full.forEach(function (f) { left = left.reduce(function (o, r) { if (f[0] >= r[1] || f[1] <= r[0]) return o.concat([r]); if (f[0] > r[0]) o.push([r[0], f[0]]); if (f[1] < r[1]) o.push([f[1], r[1]]); return o; }, []); });
      left.forEach(function (r) { full.push(r); bars.push({ id: s.id, from: r[0], to: r[1], kind: "block", c: "kx", app: appName(s.source), text: "closed", tip: "Closed on " + appName(s.source) + " only, " + dayWords(r[0]) + " to " + dayWords(r[1]) }); });
    });
    bars.sort(function (a, b) { return a.from < b.from ? -1 : a.from > b.from ? 1 : 0; }).forEach(put);
    return { bars: out, lanes: Math.max(1, lanes.length) };
  }

  /* ---------------- guests ---------------- */
  var GROUPS = [["clash", "Two bookings, same nights"], ["in", "Arriving today"], ["out", "Leaving today"], ["clean", "To clean"], ["here", "Staying now"], ["next", "Coming next"], ["was", "Left"], ["off", "Cancelled or left out"]];
  var CLEAN_FROM = 21; // days back that a missing "it is clean" still counts
  function needsClean(s, today) { return s.kind === "guest" && s.status === "booked" && !s.cleaned_at && s.check_out <= today && nights(s.check_out, today) <= CLEAN_FROM; }
  function groupOf(s, today, clashing) {
    if (s.status !== "booked") return "off";
    if (clashing && clashing[s.id]) return "clash";
    if (s.check_in === today) return "in";
    if (s.check_out === today) return "out";
    if (s.check_out < today) return needsClean(s, today) ? "clean" : "was";
    return s.check_in < today ? "here" : "next";
  }
  function sortIn(g, a, b) { var d = a.check_in < b.check_in ? -1 : a.check_in > b.check_in ? 1 : 0; return g === "was" || g === "off" ? -d : d; }

  /* ---------------- money ---------------- */
  /* Where the money of one booking goes. null while nobody wrote what the guest paid. */
  function money(s) {
    if (!has(s.gross)) return null;
    var m = { gross: num(s.gross), cut: num(s.app_fee), vat: num(s.app_vat), withheld: num(s.withheld), clean: num(s.clean_cost), fee: num(s.manager_fee) };
    m.apps = round(m.cut + m.vat + m.withheld); m.payout = round(m.gross - m.apps); m.owner = round(m.payout - m.clean - m.fee);
    return m;
  }
  /* What the amounts would usually be: the usual price for each night (Friday and Saturday nights may cost more), the app's
     share, the VAT the app adds to it, and the manager's fee, which is a share of what the app pays out. */
  function usualPrice(s, unit) {
    if (!unit || !num(unit.price)) return 0;
    var t = 0;
    for (var d = s.check_in; d < s.check_out; d = addDays(d, 1)) t += (weekday(d) === 5 || weekday(d) === 6) && num(unit.price_weekend) ? num(unit.price_weekend) : num(unit.price);
    return round(t);
  }
  var VAT = 12;
  function usualShares(gross, unit, link, source) {
    var o = {}, cut = link && has(link.cut_pct) && source !== "direct" ? round(gross * num(link.cut_pct) / 100) : null;
    if (source === "direct") { o.app_fee = 0; o.app_vat = 0; } else if (cut !== null) { o.app_fee = cut; o.app_vat = round(cut * VAT / 100); }
    if (unit && has(unit.fee_pct)) o.manager_fee = round((gross - num(o.app_fee) - num(o.app_vat)) * num(unit.fee_pct) / 100);
    return o;
  }
  /* A booking counts in the month its guest leaves: by then the app has paid and the unit was cleaned. */
  function monthSum(stays, key) {
    var t = { bookings: 0, nights: 0, gross: 0, apps: 0, payout: 0, clean: 0, fee: 0, owner: 0, missing: [], waiting: [], toSend: [], byApp: {}, priced: 0, pricedNights: 0 };
    stays.forEach(function (s) {
      if (s.kind !== "guest" || s.status !== "booked" || monthOf(s.check_out) !== key) return;
      var n = nights(s.check_in, s.check_out), m = money(s), a = t.byApp[s.source] = t.byApp[s.source] || { id: s.source, bookings: 0, gross: 0, apps: 0, nights: 0 };
      t.bookings++; t.nights += n; a.bookings++; a.nights += n;
      if (!m) { t.missing.push(s); return; }
      ["gross", "apps", "payout", "clean", "fee", "owner"].forEach(function (k) { t[k] = round(t[k] + m[k]); });
      a.gross = round(a.gross + m.gross); a.apps = round(a.apps + m.apps); t.priced++; t.pricedNights += n;
      if (!s.payout_on) t.waiting.push(s);
      if (!s.owner_paid_on) t.toSend.push(s);
    });
    t.average = t.pricedNights ? t.gross / t.pricedNights : 0;
    return t;
  }
  /* Nights with a guest out of the nights that could be sold: closed nights and tenants' nights are not for sale. */
  function filled(units, stays, leases, key) {
    var from = key + "-01", to = monthEdge(key, 1) + "-01", sold = 0, open = 0;
    units.forEach(function (u) {
      var mine = stays.filter(function (s) { return s.unit_id === u && live(s) && s.check_in < to && s.check_out > from; }), rent = (leases || []).filter(function (l) { return l.unit_id === u && leaseMeets(l, from, to); });
      for (var d = from; d < to; d = addDays(d, 1)) {
        var on = mine.filter(function (s) { return s.check_in <= d && s.check_out > d; });
        if (on.some(function (s) { return s.kind === "guest"; })) { sold++; open++; }
        else if (!on.length && !rent.some(function (l) { return leaseMeets(l, d, addDays(d, 1)); })) open++;
      }
    });
    return { sold: sold, open: open, pct: open ? Math.round(sold / open * 100) : 0 };
  }

  /* ---------------- what to do next ---------------- */
  /* c: {today, clash: the pair this booking is in, unit: its settings, say: money in words} */
  function next(s, c) {
    var t = c.today, m = money(s), app_ = s.source === "direct" ? "" : appName(s.source);
    if (s.status !== "booked") return s.by_app ? { title: app_ + " cancelled this booking", text: "Its nights are free again." } : { title: s.status === "ignored" ? "Left out" : "Cancelled", text: "It holds no nights and counts in no total.", act: "restore", label: "Put it back" };
    if (c.clash) {
      var o = c.clash.a.id === s.id ? c.clash.b : c.clash.a;
      if (c.clash.lease) return { title: "A tenant has these nights", text: "The lease of " + c.clash.lease.name + " covers them. Move the guest or change the lease.", late: true };
      if (c.clash.same) return { title: "Is this one guest on two apps?", text: appName(c.clash.a.source) + " and " + appName(c.clash.b.source) + " show the same dates. If it is one guest, leave this copy out. If they are two guests, cancel one in its app today.", act: "drop", label: "Same guest, leave this copy out", late: true };
      return { title: "Two bookings on the same nights", text: who(o) + " has " + span(o) + ". Keep the guest who booked first" + (s.created_at && o.created_at && s.created_at !== o.created_at ? ", " + who(s.created_at < o.created_at ? s : o) : "") + ". Call the other one, then cancel that booking" + (s.source === "direct" && o.source === "direct" ? "." : " in its app."), late: true };
    }
    if (s.kind === "hold") return s.check_out <= t ? { title: "These nights have passed" } : { title: "Closed until " + dayWords(s.check_out), text: "No app can sell these nights.", act: "drop", label: "Open these nights again" };
    if (s.check_in > t) {
      var d = nights(t, s.check_in);
      return { title: "Arrives in " + plural(d, "day"), text: !s.guest_phone && s.source !== "direct" ? "Write the guest's name and number from " + app_ + ", so everybody can help on the day." : c.unit && c.unit.arrive ? "From " + clock(c.unit.arrive) + "." : "", act: !s.guest_name ? "edit" : "", label: "Write the name and number" };
    }
    if (s.check_in === t && s.check_out > t && !m) return { title: "Arrives today" + (c.unit && c.unit.arrive ? ", from " + clock(c.unit.arrive) : ""), text: c.dirty ? "The last guest's cleaning is not ticked yet. Check the unit first." : "The unit is ready.", act: s.guest_name ? "" : "edit", label: "Write the name and number" };
    if (needsClean(s, t)) return { title: "Clean the unit", text: (s.check_out === t ? "The guest leaves today" + (c.unit && c.unit.leave ? ", by " + clock(c.unit.leave) : "") + "." : "The guest left " + dayWords(s.check_out) + ".") + (c.after ? " The next guest arrives " + (c.after.check_in === t ? "today" : dayWords(c.after.check_in)) + "." : ""), act: "clean", label: "It is clean" };
    if (!m) return { title: "Write what the guest paid", text: app_ ? "The amount is in " + app_ + ". Its calendar does not tell us." : "", act: "money", label: "Write the amounts" };
    if (!s.payout_on) return { title: app_ ? "Check that " + app_ + " paid out" : "Check that the guest paid", text: c.say(m.payout) + " should come in.", act: "received", label: "The money came in" };
    if (s.check_out > t) return { title: "Staying until " + dayWords(s.check_out), text: "The money is in." };
    if (!s.owner_paid_on && m.owner > 0) return { title: "Send the owner " + c.say(m.owner), text: "After the app, the cleaning and your fee.", act: "owner", label: "It was sent" };
    return { title: "All done", text: s.owner_paid_on ? "The owner got " + c.say(m.owner) + " on " + dayWords(s.owner_paid_on) + (s.owner_paid_ref ? ", reference " + s.owner_paid_ref : "") + "." : "" };
  }
  function flag(s, g, today) {
    if (g === "clash") return "Same nights as another booking";
    if (g === "off") return s.by_app ? "Cancelled in the app" : s.status === "ignored" ? "Left out" : "Cancelled";
    if (s.kind === "hold") return "";
    if (g === "clean") return "Not cleaned yet";
    if (g === "out") return s.cleaned_at ? "Clean" : "Clean after they leave";
    if (g === "was" && !has(s.gross)) return "No amount yet";
    if (g === "was" && !s.payout_on) return "Money not checked yet";
    if (g === "was" && !s.owner_paid_on && money(s).owner > 0) return "Owner not paid yet";
    return "";
  }

  /* ---------------- the apps ---------------- */
  function ago(iso, now) {
    var m = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
    return m < 1 ? "just now" : m < 60 ? plural(m, "minute") + " ago" : m < 2880 ? plural(Math.round(m / 60), "hour") + " ago" : plural(Math.round(m / 1440), "day") + " ago";
  }
  var QUIET = 24 * 3600000;
  /* How one connected app is doing. bad: it needs somebody. */
  function linkSays(l, now) {
    var name = appName(l.source), hears = l.out_read_at ? now - new Date(l.out_read_at).getTime() < QUIET : false;
    if (l.state === "waiting") return { text: "Not finished. Paste the link from " + name + ".", bad: true, act: "Finish" };
    if (l.state === "empty") return { text: name + " shows no bookings any more. We changed nothing.", bad: true, act: "Look", ask: true };
    if (l.state === "failing") return { text: "We cannot read it" + (l.last_error ? ": " + String(l.last_error).replace(/^./, function (c) { return c.toLowerCase(); }) : "") + (l.last_ok_at ? ". Last read " + ago(l.last_ok_at, now) + "." : "."), bad: true, act: "Fix" };
    if (l.state === "new") return { text: "Reading it for the first time.", half: true };
    return { text: "Read " + ago(l.last_ok_at, now) + ". " + (hears ? name + " also reads ours." : l.out_read_at ? name + " has not read our calendar since " + ago(l.out_read_at, now).replace(" ago", "") + "." : name + " has not read our calendar yet, so a night sold elsewhere stays open there."), half: !hears, act: hears ? "" : "Give it our calendar" };
  }
  /* A private link that a client got to connect their own app (0031_client_links.sql). Only the newest of a unit counts, and
     only while an app of it is still missing: what is connected speaks for itself. Two weeks after it stopped it goes. */
  function invites(all, links, unit, now) {
    var mine = (all || []).filter(function (i) { return i.unit_id === unit && !i.cancelled_at && !i.stopped_at; }).sort(function (a, b) { return a.made_at < b.made_at ? 1 : -1; }), i = mine[0];
    if (!i || now - new Date(i.until).getTime() > 14 * 86400000) return null;
    var left = i.apps.filter(function (s) { return !links.some(function (l) { return l.unit_id === unit && l.source === s && l.state !== "waiting"; }); });
    if (!left.length) return null;
    var over = new Date(i.until).getTime() <= now, day = dayWords(manila(i.until));
    return { id: i.id, invite: i, left: left, names: left.map(appName).join(", "), over: over, act: over ? "Make a new link" : "Send again",
      text: over ? "Your client did not finish, and the link has stopped working." : (i.allowed_at ? (i.client_name || "Your client") + " allowed it but is not finished." : i.opened_at ? "Your client opened the link " + ago(i.opened_at, now) + "." : "Waiting for your client.") + " The link works until " + day + "." };
  }
  function manila(iso) { return new Date(new Date(iso).getTime() + 8 * 3600000).toISOString().slice(0, 10); }
  function listed(names) { return names.length < 2 ? names.join("") : names.slice(0, -1).join(", ") + " and " + names[names.length - 1]; }
  /* What the manager sends. They can change every word of it. */
  function inviteWords(o) {
    return "Hi! " + (o.me ? "This is " + o.me + ". " : "") + "Please connect your " + listed(o.apps.map(appName)).replace("Other", "other") + " calendar for " + o.unit + ", so that nobody can book a night that is already taken. Open this link on your phone:\n\n" + o.url +
      "\n\nIt takes about five minutes. You do not need an account, and you never give me your password. The link works until " + dayWords(manila(o.until)) + ".";
  }
  /* What must be looked at before anything else, worst first. */
  function attention(clash, links, unitName, now) {
    var out = [];
    clash.forEach(function (c) { out.push({ id: c.a.id, kind: "clash", title: c.lease ? "A guest and a tenant have the same nights" : c.same ? "One guest on two apps, or two guests?" : "Two bookings on the same nights", text: unitName(c.unit_id) + ". " + (c.lease ? who(c.a) + ", " + span(c.a) : appOrUs(c.a) + ", " + dayWords(c.a.check_in) + " to " + dayWords(c.a.check_out) + ", and " + appOrUs(c.b) + ", " + dayWords(c.b.check_in) + " to " + dayWords(c.b.check_out)) + ".", open: c.b ? (c.b.created_at > c.a.created_at ? c.b.id : c.a.id) : c.a.id, label: "Open it" }); });
    links.forEach(function (l) { var w = linkSays(l, now); if (w.bad && l.state !== "waiting") out.push({ id: l.id, kind: "link", title: l.state === "empty" ? appName(l.source) + " shows no bookings any more" : "We cannot read " + appName(l.source), text: unitName(l.unit_id) + ". New bookings there do not reach this calendar.", link: l.id, label: w.act }); });
    return out;
  }
  function appOrUs(s) { return s.kind === "hold" ? "nights we closed" : appName(s.source); }

  /* ---------------- without a server ---------------- */
  /* The demo on this computer keeps its bookings in the browser. The same refusals as the database, in short. */
  function local(book, fn, a, c) {
    book.units = book.units || []; book.links = book.links || []; book.stays = book.stays || [];
    function find(list, id, key) { return list.filter(function (x) { return x[key || "id"] === id; })[0]; }
    function unit(id) { var u = find(book.units, id, "unit_id"); if (!u) { u = { unit_id: id, active: true, arrive: "14:00", leave: "12:00" }; book.units.push(u); } return u; }
    function no(m) { return { error: { message: m, code: "22023" } }; }
    var s, p = a.p || {}, stamp = new Date().toISOString();
    if (fn === "booking_unit_save") { s = Object.assign(unit(a.p_unit), p); return { data: s }; }
    if (fn === "stay_save") {
      s = find(book.stays, a.p_id);
      var n = Object.assign({ id: a.p_id, source: "direct", kind: "guest", status: "booked", clean_list: [], created_at: stamp }, s || {}, p);
      if (!n.check_in || !n.check_out) return no("Choose the day they arrive and the day they leave");
      if (n.check_out <= n.check_in) return no("The day they leave must be after the day they arrive");
      var by = !s || n.check_in !== s.check_in || n.check_out !== s.check_out ? takenBy(book.stays, c.leases, n.unit_id, n.check_in, n.check_out, a.p_id) : "";
      if (by) return no("Those nights are taken: " + by + ".");
      if (!s) { var u = unit(n.unit_id); if (n.kind === "guest" && !has(n.clean_cost)) n.clean_cost = u.clean_cost; book.stays.push(n); return { data: n }; }
      return { data: Object.assign(s, n) };
    }
    if (fn === "stay_cancel" || fn === "stay_restore" || fn === "stay_clean") {
      s = find(book.stays, a.p_id); if (!s) return no("That booking is gone");
      if (fn === "stay_cancel") { s.status = s.ext_uid ? "ignored" : "cancelled"; s.ended_at = stamp; }
      else if (fn === "stay_restore") { var w = takenBy(book.stays, c.leases, s.unit_id, s.check_in, s.check_out, s.id); if (w && !s.ext_uid) return no("Those nights are taken now: " + w + "."); s.status = "booked"; }
      else { s.cleaned_at = a.p_done ? s.cleaned_at || stamp : null; s.cleaned_by = a.p_done ? c.me : null; if (a.p_list) s.clean_list = a.p_list; if (a.p_note !== null) s.clean_note = a.p_note; }
      return { data: s };
    }
    if (fn === "stay_money") {
      var list = book.stays.filter(function (x) { return a.p_ids.indexOf(x.id) >= 0; });
      if (a.p_on && list.some(function (x) { return !has(x.gross); })) return no("Fill in what the guest paid first");
      list.forEach(function (x) { if (a.p_step === "received") x.payout_on = a.p_on; else { x.owner_paid_on = a.p_on; x.owner_paid_ref = a.p_on ? a.p_ref : null; } });
      return { data: list.length };
    }
    if (fn === "booking_link_save") {
      s = a.p_id ? find(book.links, a.p_id) : book.links.filter(function (l) { return l.unit_id === p.unit_id && l.source === p.source && !l.removed_at; })[0];
      if (!s) { s = { id: c.id(), unit_id: p.unit_id, source: p.source, state: "waiting", out_token: "demo-" + p.unit_id + "-" + p.source, created_at: stamp }; book.links.push(s); unit(p.unit_id); }
      if (p.url) { if (!/^https:\/\//.test(p.url)) return no("Paste the whole link. It starts with https://"); s.state = "new"; }
      if ("cut_pct" in p) s.cut_pct = p.cut_pct;
      return { data: s.id };
    }
    if (fn === "booking_link_remove") { s = find(book.links, a.p_id); if (s) s.removed_at = stamp; return { data: null }; }
    if (fn === "booking_invite_make") {
      if (!a.p_apps.length) return no("Choose the apps your client uses");
      book.invites = (book.invites || []).filter(function (i) { return i.unit_id !== a.p_unit; }); unit(a.p_unit);
      s = { id: c.id(), unit_id: a.p_unit, apps: a.p_apps, token: "", made_at: stamp, until: new Date(Date.now() + 7 * 86400000).toISOString() }; book.invites.push(s);
      return { data: s };
    }
    if (fn === "booking_invite_cancel") { book.invites = (book.invites || []).filter(function (i) { return i.id !== a.p_id; }); return { data: null }; }
    if (fn === "booking_link_emptied") { s = find(book.links, a.p_id); if (s) s.state = "ok"; return { data: 0 }; }
    return no("Not in the demo");
  }

  /* ---------------- drawing ---------------- */
  /* h: {esc, icon, say(money), figures, next, split, rowList, empty, facts, fold} from the other office pages. */
  function painter(h) {
    var esc = h.esc, icon = h.icon, say = h.say;
    function btn(cls, attr, words, ic) { return '<button type="button" class="btn ' + cls + '" ' + attr + ">" + (ic ? icon(ic, 15) + " " : "") + esc(words) + "</button>"; }

    function alerts(list, can) {
      if (!list.length) return "";
      return '<section class="bk-alerts" aria-label="Look at this first"><h2>Look at this first <span>' + list.length + "</span></h2><ul>" + list.slice(0, 4).map(function (a, i) {
        return "<li>" + icon("info", 20) + "<div><b>" + esc(a.title) + "</b><span>" + esc(a.text) + "</span></div>" + (a.link ? (can ? btn(i ? "btn-ghost" : "btn-primary", 'data-bk-link="' + esc(a.link) + '"', a.label) : "") : btn(i ? "btn-ghost" : "btn-primary", 'data-bk-open="' + esc(a.open) + '"', a.label)) + "</li>";
      }).join("") + "</ul></section>";
    }

    /* o: {units: [{id, name, place}], from, days, today, can} */
    function calendar(o) {
      var heads = [], i, end = addDays(o.from, o.days - 1);
      for (i = 0; i < o.days; i++) { var d = addDays(o.from, i), w = weekday(d); heads.push('<div class="bk-day' + (d === o.today ? " is-today" : "") + (w === 0 || w === 6 ? " is-weekend" : "") + '"><em>' + WEEK[w] + "</em><b>" + (+d.slice(8)) + "</b>" + (i === 0 || d.slice(8) === "01" ? "<i>" + MONTHS[+d.slice(5, 7) - 1] + "</i>" : "") + "</div>"); }
      var used = {};
      var rows = o.units.map(function (u) {
        var r = row(u.id, o.stays, o.leases, o.from, o.days), cells = "";
        for (var i = 0; i < o.days; i++) { var d = addDays(o.from, i), w = weekday(d); cells += '<button type="button" tabindex="-1" class="bk-cell' + (d === o.today ? " is-today" : "") + (w === 0 || w === 6 ? " is-weekend" : "") + '"' + (o.can && d >= o.today ? ' data-bk-night="' + esc(u.id) + "|" + d + '"' : " disabled") + ' aria-label="' + esc(u.name + ", " + dayWords(d) + ". Add a booking") + '" style="--at:' + (i * 2 + 1) + '"></button>'; }
        return '<div class="bk-unit" role="group" aria-label="' + esc(u.name) + '"><button type="button" class="bk-name" data-bk-unit="' + esc(u.id) + '"><b>' + esc(u.name) + "</b><span>" + esc(u.place) + '</span></button><div class="bk-line" style="--lanes:' + r.lanes + '">' + cells + r.bars.map(function (b) {
          used[b.c] = 1;
          var words = (b.app ? "<b>" + esc(b.app) + "</b>" : "") + (b.text ? " <span>" + esc(b.text) + "</span>" : "");
          var cls = "bk-bar " + b.c + (b.before ? " is-before" : "") + (b.after ? " is-after" : "") + (b.wide < 3 ? " is-short" : "") + (o.clashing[b.id] ? " is-clash" : ""), at = 'style="--at:' + b.at + ";--wide:" + b.wide + ";--lane:" + (b.lane + 1) + '" data-tip="' + esc(b.tip) + '"';
          var label = esc((o.clashing[b.id] ? "Two bookings on the same nights. " : "") + b.tip);
          return b.lease || b.kind === "block" ? '<div class="' + cls + '" ' + at + ' role="img" aria-label="' + label + '">' + words + "</div>" : '<button type="button" class="' + cls + '" ' + at + ' data-bk-open="' + esc(b.id) + '" aria-label="' + label + '">' + (o.clashing[b.id] ? icon("info", 16) : "") + words + "</button>";
        }).join("") + "</div></div>";
      }).join("");
      var legend = [["ka", "Airbnb"], ["kb", "Booking.com"], ["kc", "Agoda"], ["kd", "Other apps"], ["ke", "Direct"], ["kh", "Closed by us"], ["kx", "Closed in one app only"], ["kt", "Tenant by the month"]].filter(function (x) { return used[x[0]]; });
      var list = o.stays.filter(function (s) { return live(s) && s.check_in <= end && s.check_out >= o.from && o.units.some(function (u) { return u.id === s.unit_id; }); }).sort(function (a, b) { return a.check_in < b.check_in ? -1 : 1; });
      return '<div class="bk-bar-top"><div class="bk-steps">' + btn("btn-ghost", 'data-bk-move="-1" aria-label="Earlier"', "", "back") + "<h2>" + esc(dayWords(o.from) + " to " + dayWords(end) + ", " + end.slice(0, 4)) + "</h2>" + btn("btn-ghost bk-fwd", 'data-bk-move="1" aria-label="Later"', "", "back") + "</div>" + (o.from !== o.today ? btn("btn-ghost", "data-bk-now", "Back to today") : "") +
        '<label class="bk-jump"><span>Go to</span><input class="input" type="date" id="bk-date" value="' + esc(o.from) + '"></label></div>' +
        '<div class="bk-cal" style="--d:' + o.days + '"><div class="bk-heads"><div></div><div class="bk-line-heads">' + heads.join("") + "</div></div>" + rows + "</div>" +
        (legend.length ? '<ul class="bk-legend">' + legend.map(function (x) { return '<li><i class="' + x[0] + '"></i>' + x[1] + "</li>"; }).join("") + "</ul>" : "") +
        '<details class="ch-table bk-table"><summary>Show it as a list</summary>' + (list.length ? '<div class="table-wrap"><table class="data"><thead><tr><th>Unit</th><th>Who</th><th>From</th><th>Arrives</th><th>Leaves</th><th class="num">Nights</th></tr></thead><tbody>' + list.map(function (s) { var u = o.units.filter(function (x) { return x.id === s.unit_id; })[0]; return "<tr><td>" + esc(u.name) + "</td><td>" + esc(who(s)) + "</td><td>" + esc(s.kind === "hold" ? "" : appName(s.source)) + "</td><td>" + esc(dayWords(s.check_in)) + "</td><td>" + esc(dayWords(s.check_out)) + '</td><td class="num">' + nights(s.check_in, s.check_out) + "</td></tr>"; }).join("") + "</tbody></table></div>" : "<p>No bookings in these days.</p>") + "</details>";
    }

    /* The money of one booking as a short sum that anybody can follow. */
    function sums(s) {
      var m = money(s), a = s.source === "direct" ? "" : appName(s.source);
      if (!m) return '<p class="dim">Nobody wrote the amounts yet.</p>';
      function line(words, v, cls) { return v === null ? "" : '<li' + (cls ? ' class="' + cls + '"' : "") + "><span>" + esc(words) + "</span><b>" + (v < 0 ? "minus " : "") + esc(say(Math.abs(v))) + "</b></li>"; }
      return '<ul class="bk-sum">' + line("The guest paid", m.gross) + line((a || "The app") + " kept", m.cut ? -m.cut : null) + line("VAT on that", m.vat ? -m.vat : null) + line("Tax withheld", m.withheld ? -m.withheld : null) + (m.apps ? line("Paid out to you", m.payout, "is-sub") : "") + line("Cleaning", m.clean ? -m.clean : null) + line("Your fee", m.fee ? -m.fee : null) + line("For the owner", m.owner, "is-total") + "</ul>";
    }

    var CLEAN = ["Beds and towels", "Bathroom", "Kitchen and dishes", "Floors and trash", "Water, soap and paper refilled", "Nothing broken or missing"];
    function cleaning(s, can) {
      var done = s.clean_list || [];
      return '<ul class="bk-ticks">' + CLEAN.map(function (c) { return '<li><label><input type="checkbox" data-bk-tick="' + esc(c) + '"' + (done.indexOf(c) >= 0 ? " checked" : "") + (can ? "" : " disabled") + "> <span>" + esc(c) + "</span></label></li>"; }).join("") + "</ul>" +
        (can ? '<div class="field"><label for="bk-clean-note">Anything to fix or buy</label><textarea class="input" id="bk-clean-note" rows="2" maxlength="1000">' + esc(s.clean_note || "") + "</textarea></div>" : s.clean_note ? "<p>" + esc(s.clean_note) + "</p>" : "") +
        (s.cleaned_at ? '<p class="office-done">' + icon("check", 16) + " Clean" + (s.cleaned_by ? ", says " + esc(s.cleaned_by) : "") + "</p>" + (can ? '<div class="office-buttons">' + btn("btn-ghost", 'data-bk-clean="0"', "It is not clean yet") + "</div>" : "") : "");
    }

    /* One connected app on one unit. */
    function linkRow(l, now, can) {
      var w = linkSays(l, now), a = app(l.source);
      return '<li class="bk-app' + (w.bad ? " is-bad" : "") + '"><i class="' + a.c + '" aria-hidden="true"></i><div><b>' + esc(appName(l.source)) + '</b><span class="' + (w.bad ? "late" : "") + '">' + esc(w.text) + "</span></div>" + (can ? btn("btn-ghost", 'data-bk-link="' + esc(l.id) + '" aria-label="' + esc((w.act || "Change") + ", " + appName(l.source)) + '"', w.act || "Change") : "") + "</li>";
    }
    function inviteRow(w, can) {
      return '<li class="bk-app' + (w.over ? " is-bad" : "") + '"><i class="' + app(w.left[0]).c + '" aria-hidden="true"></i><div><b>' + esc(w.names) + '</b><span class="' + (w.over ? "late" : "") + '">' + esc(w.text) + "</span></div>" + (can ? btn("btn-ghost", 'data-bk-' + (w.over ? "invite" : "sent") + '="' + esc(w.over ? w.invite.unit_id : w.id) + '"', w.act) : "") + "</li>";
    }
    return { alerts: alerts, calendar: calendar, sums: sums, cleaning: cleaning, linkRow: linkRow, inviteRow: inviteRow, btn: btn };
  }

  return { invites: invites, inviteWords: inviteWords, manila: manila, APPS: APPS, app: app, appName: appName, addDays: addDays, nights: nights, weekday: weekday, plural: plural, dayWords: dayWords, span: span, clock: clock, monthOf: monthOf, monthName: monthName, monthEdge: monthEdge, has: has, num: num,
    live: live, who: who, clashes: clashes, takenBy: takenBy, tonight: tonight, row: row, GROUPS: GROUPS, groupOf: groupOf, sortIn: sortIn, needsClean: needsClean, money: money, usualPrice: usualPrice, usualShares: usualShares, VAT: VAT, monthSum: monthSum, filled: filled,
    next: next, flag: flag, ago: ago, linkSays: linkSays, attention: attention, local: local, painter: painter };
});
