/* The Bookings page (2026-12-31): fetches the records, draws the four parts and does what a tap asks for.
 *
 * What is worked out lives in js/office_bookings.js and the rules are kept by the database
 * (supabase/migrations/0030_bookings.sql). js/app.js hands over what it knows in `app` and asks this file for the
 * other pages: which unit has a guest tonight, what is waiting on Today, the owner's share.
 *
 * A signed-in account's bookings are kept here and never in the saved state; the demo keeps its own in the browser.
 * The calendar link of an app is sent once and never read back: whoever has it can see that calendar. */
(function (root) {
  "use strict";
  var B = root.ESREALTY_BOOKINGS;
  var LINK_COLS = "id,book_id,unit_id,source,out_token,cut_pct,state,last_read_at,last_ok_at,fail_count,last_error,out_read_at,created_at", INVITE_COLS = "id,book_id,unit_id,apps,token,made_at,until,opened_at,allowed_at,client_name,stopped_at,cancelled_at", PAGE = 1000;

  root.ESREALTY_BOOKINGS_PAGE = function (app) {
    var data = { of: "", at: 0, off: false, units: [], links: [], stays: [] }, ui = { from: "", month: "", q: "", more: {} }, turn = 0, bound = false, busy = false;
    var esc = app.esc, icon = app.icon, say = app.money;
    function $(s) { return document.querySelector(s); }
    function st() { return app.state(); }
    function today() { return app.today(); }
    function key() { var me = app.me(); return me ? String(me.id || "demo") + "|" + me.role + "|" + (app.book() || "") : ""; }

    /* ---------------- the records ---------------- */
    function records() {
      if (!app.real()) { var s = st(); if (!s.bookings) s.bookings = { units: [], links: [], stays: [] }; return s.bookings; }
      return data.of === key() ? data : { units: [], links: [], stays: [], off: false, late: true };
    }
    function missing(e) { return /does not exist|schema cache|PGRST20|could not find|42P01|42883/i.test(String((e && (e.code + " " + e.message)) || "")); }
    async function every(table, cols, book, more) {
      var out = [];
      for (var from = 0; from < 20 * PAGE; from += PAGE) {
        var q = app.sb().from(table).select(cols).eq("book_id", book);
        if (more) q = more(q);
        var r = await q.range(from, from + PAGE - 1);
        if (r.error) throw r.error;
        out = out.concat(r.data || []);
        if ((r.data || []).length < PAGE) break;
      }
      return out;
    }
    async function load() {
      if (!app.real()) return true;
      var who = key(), me = app.me(), mine = ++turn, next = { of: who, at: Date.now(), off: false, units: [], links: [], stays: [] }, book = app.book();
      try {
        if (me.role === "owner") {
          var o = await app.sb().rpc("pms_owner_stays");
          if (o.error) throw o.error;
          next.stays = (o.data && o.data.stays) || [];
          next.units = ((o.data && o.data.units) || []).map(function (id) { return { unit_id: id, active: true }; });
        } else if (book) {
          var since = B.monthEdge(B.monthOf(today()), -13) + "-01";
          var got = await Promise.all([
            every("booking_units", "unit_id,book_id,active,price,price_weekend,clean_cost,fee_pct,arrive,leave", book, function (q) { return q.order("unit_id"); }),
            every("booking_links", LINK_COLS, book, function (q) { return q.is("removed_at", null).order("created_at"); }),
            every("pms_stays", "*", book, function (q) { return q.gte("check_out", since).order("check_in", { ascending: false }).order("id"); }),
            // The private links for clients came with a later database update (0031). Without it the rest works as before.
            Promise.all([every("booking_invites", INVITE_COLS, book, function (q) { return q.is("cancelled_at", null).order("made_at"); }), every("booking_links", "id,invite_id", book, function (q) { return q.is("removed_at", null).not("invite_id", "is", null).order("id"); })])
              .catch(function (e) { if (!missing(e)) throw e; return null; })]);
          next.units = got[0]; next.links = got[1]; next.stays = got[2]; next.invites = got[3] && got[3][0]; next.by = got[3] && got[3][1];
        }
      } catch (e) { if (!missing(e)) throw e; next.off = true; }
      // A newer reading, another account or another book was asked for meanwhile: that one counts.
      if (mine === turn && who === key()) data = next;
      return true;
    }

    /* ---------------- units, leases and places from Rentals ---------------- */
    function unitRec(id) { return app.units().filter(function (u) { return u.id === id; })[0] || null; }
    function setup(id) { return records().units.filter(function (u) { return u.unit_id === id && u.active !== false; })[0] || null; }
    function nightly() { return records().units.filter(function (u) { return u.active !== false && unitRec(u.unit_id); }).map(function (u) { var r = unitRec(u.unit_id); return { id: r.id, name: app.door(r), place: app.home(r.property_id), property_id: r.property_id, set: u }; }).sort(function (a, b) { return a.place.localeCompare(b.place) || a.name.localeCompare(b.name, undefined, { numeric: true }); }); }
    function unitName(id) { var u = unitRec(id); return u ? app.home(u.property_id) + ", " + app.door(u) : "A unit that was archived"; }
    function leases(unit) {
      return app.leases().filter(function (l) { return l.unit_id && l.start && (!unit || l.unit_id === unit); }).map(function (l) {
        var end = String(l.end || "").slice(0, 10), off = String(l.terminated_on || "").slice(0, 10);
        if (l.status === "terminated") { end = off && (!end || off < end) ? off : end; if (!end) return null; }
        return { id: l.id, unit_id: l.unit_id, from: String(l.start).slice(0, 10), to: end ? B.addDays(end, 1) : "", name: app.tenant(l) };
      }).filter(function (l) { return l && (!l.to || l.to > l.from); });
    }
    function stays() { return records().stays; }
    function clashes() { return B.clashes(stays(), leases(), today()); }
    function clashMap(list) { var m = {}; list.forEach(function (c) { m[c.a.id] = c; if (c.b) m[c.b.id] = c; }); return m; }
    function ownersShare(s) { var m = B.money(s); return m ? m.owner : 0; }

    /* ---------------- asking the server ---------------- */
    function newId() { return root.crypto && crypto.randomUUID ? crypto.randomUUID() : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, function (c) { return (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16); }); }
    async function ask(fn, args) {
      if (!app.real()) { var me = app.me(); return B.local(records(), fn, args, { leases: leases(), me: (me && me.name) || "", id: newId }); }
      try { return await app.sb().rpc(fn, args); } catch (e) { return { error: { message: String((e && e.message) || e) } }; }
    }
    function trouble(e) { return e && e.code === "22023" || e && e.code === "42501" ? e.message + (/[.?!]$/.test(e.message) ? "" : ".") : app.friendly(String((e && e.message) || e)); }
    /* One change: the button waits, the server answers, the page is drawn again with what the server holds. */
    async function change(btn, fn, args, done, field) {
      if (busy) return null;
      if (!app.can()) { app.toast("You can look at these bookings but not change them", "err"); return null; }
      busy = true; if (btn) btn.disabled = true;
      var r = await ask(fn, args);
      busy = false; if (btn && btn.isConnected) btn.disabled = false;
      if (r.error) { if (field && document.getElementById(field)) app.wrong(field, trouble(r.error)); else app.toast(trouble(r.error), "err"); return null; }
      if (done) app.toast(done, "ok");
      try { await load(); } catch (e) { app.toast("It is saved, but the list could not be read again. Check your connection.", "err"); }
      return { data: r.data };
    }
    function redraw() { app.save(); app.render(); }

    /* ---------------- the page ---------------- */
    var TABS = [["cal", "Calendar"], ["guests", "Guests"], ["money", "Money"], ["apps", "Apps"]];
    function tab() { var t = st().bkTab; return TABS.some(function (x) { return x[0] === t; }) ? t : "cal"; }
    function paint() { return B.painter({ esc: esc, icon: icon, say: say }); }
    function btn(cls, attr, words, ic) { return paint().btn(cls, attr, words, ic); }
    function hero(buttons) { return '<div class="office-clients office-bookings"><div class="hero"><div><h1>Bookings</h1><p>Guests who stay by the night, from every app in one calendar.</p></div>' + (buttons ? '<div class="actions">' + buttons + "</div>" : "") + "</div>"; }

    function render() {
      var d = records(), can = app.can(), C = app.clients();
      if (d.off) return hero("") + C.empty("Bookings is not switched on yet", "The office has to finish one database update first. Your rentals keep working as before.", "") + "</div>";
      if (d.late) return hero("") + '<div class="office-empty" role="status"><h2>Getting your bookings…</h2></div></div>';
      if (app.real() && Date.now() - data.at > 120000) { data.at = Date.now(); load().then(function () { if (st().view === "bookings" && !app.inUse()) app.render(); }).catch(function () { /* the last reading stays on screen */ }); }
      var units = nightly();
      if (!units.length) {
        var any = app.units().length;
        return hero("") + app.bookBar() + C.empty("Rent a unit by the night", any ? "Choose the unit and its price. Then connect Airbnb, Booking.com, Agoda or another app." : "First add the building and its units in Rentals.", !can ? "" : any ? btn("btn-primary", "data-bk-setup", "Choose a unit", "plus") : '<button type="button" class="btn btn-primary" data-office-open="page|rentals">Open Rentals</button>') + "</div>";
      }
      var t = tab(), clash = clashes(), todo = guestRows(clash).filter(function (g) { return ["clash", "in", "out", "clean"].indexOf(g.id) >= 0; }).reduce(function (n, g) { return n + g.rows.length; }, 0);
      var bad = units.reduce(function (n, u) { return n + appRows(u.id).filter(function (r) { return r.bad; }).length; }, 0), alerts = t === "cal" ? B.attention(clash, d.links, unitName, Date.now()) : [];
      var html = hero(!can ? "" : btn(t === "cal" && !alerts.length ? "btn-primary" : "btn-ghost", 'data-bk-add=""', "Add a booking", "plus") +
        app.more(btn("btn-ghost", "data-bk-hold", "Close some nights", "calendar") + btn("btn-ghost", "data-bk-setup", "Rent another unit by the night", "home") + btn("btn-ghost", 'data-bk-connect=""', "Connect an app", "link") + (clientsCan() ? btn("btn-ghost", 'data-bk-invite=""', "My client will connect it", "users") : ""))) + app.bookBar();
      html += '<div class="office-shows" role="group" aria-label="Parts of Bookings">' + TABS.map(function (x) {
        var n = x[0] === "guests" ? todo : x[0] === "apps" ? bad : 0;
        return '<button type="button" class="office-show' + (t === x[0] ? " active" : "") + '" data-bk-tab="' + x[0] + '" aria-pressed="' + (t === x[0]) + '">' + x[1] + (n ? " <span>" + n + "</span>" : "") + "</button>";
      }).join("") + "</div>";
      return html + (t === "guests" ? guestsHTML() : t === "money" ? moneyHTML(units) : t === "apps" ? appsHTML(units) : calHTML(units, alerts, clash)) + "</div>";
    }

    /* ---- Calendar ---- */
    function narrow() { return root.matchMedia("(max-width: 760px)").matches; }
    function days() { return narrow() ? 7 : 14; }
    function calHTML(units, alerts, clash) {
      var t = today(), ids = {}, live = stays().filter(function (s) { return B.live(s) && s.kind === "guest"; });
      units.forEach(function (u) { ids[u.id] = 1; });
      var mine = live.filter(function (s) { return ids[s.unit_id]; }), clean = mine.filter(function (s) { return B.needsClean(s, t); }).length;
      var lets = leases(), empty = units.filter(function (u) { return !B.tonight(stays(), u.id, t) && !B.takenBy([], lets, u.id, t, B.addDays(t, 1)); }).length;
      if (!ui.from) ui.from = t;
      return paint().alerts(alerts, app.can()) + app.records().figures([
        ["Arriving today", String(mine.filter(function (s) { return s.check_in === t; }).length)], ["Leaving today", String(mine.filter(function (s) { return s.check_out === t; }).length)],
        ["To clean", String(clean), "", clean > 0 && mine.some(function (s) { return B.needsClean(s, t) && s.check_out < t; })], ["Empty tonight", empty + " of " + units.length]]) +
        paint().calendar({ units: units, stays: stays(), leases: lets, from: ui.from, days: days(), today: t, can: app.can(), clashing: clashMap(clash) });
    }

    /* ---- Guests ---- */
    function guestRows(clash) {
      var t = today(), at = clashMap(clash), old = B.addDays(t, -60), q = ui.q.toLowerCase().trim();
      var rows = stays().filter(function (s) { return s.kind !== "block" && (s.check_out >= old || s.id === st().bkPick || q); }).map(function (s) {
        var g = B.groupOf(s, t, at), n = B.plural(B.nights(s.check_in, s.check_out), "night");
        return { id: s.id, g: g, s: s, title: B.who(s), side: s.kind === "hold" ? "" : B.appName(s.source), sub: unitName(s.unit_id) + ". " + B.dayWords(s.check_in) + " to " + B.dayWords(s.check_out) + ", " + n, flag: B.flag(s, g, t), late: g === "clash" || (g === "clean" && s.check_out < t) };
      }).filter(function (r) { return !q || (r.title + " " + r.side + " " + r.sub + " " + (r.s.guest_phone || "") + " " + (r.s.ext_ref || "")).toLowerCase().indexOf(q) >= 0; });
      return B.GROUPS.map(function (g) { return { id: g[0], title: g[1], rows: rows.filter(function (r) { return r.g === g[0]; }).sort(function (a, b) { return B.sortIn(g[0], a.s, b.s); }) }; }).filter(function (g) { return g.rows.length; });
    }
    function guestsHTML() {
      var C = app.clients(), groups = guestRows(clashes()), rows = groups.reduce(function (a, g) { return a.concat(g.rows); }, []), seek = stays().length > 6 || ui.q;
      var search = seek ? '<div class="field office-seek"><label for="bk-search">Search</label><input class="input" id="bk-search" type="search" enterkeyhint="search" placeholder="Guest, unit or booking number" value="' + esc(ui.q) + '"></div>' : "";
      if (!rows.length) return search + '<div id="bk-list">' + (ui.q ? C.empty("Nothing matches", "Try another name or unit.", "") : C.empty("No guests yet", "Bookings from connected apps show here by themselves. Add the ones you took by phone or Facebook.", app.can() ? btn("btn-primary", 'data-bk-connect=""', "Connect an app", "link") : "")) + "</div>";
      var mine = rows.filter(function (r) { return r.id === st().bkPick; })[0], here = mine || rows[0];
      return search + '<div id="bk-list">' + C.split(app.records().rowList(groups, { open: "data-bk-row", here: here.id, more: "data-bk-more", all: ui.more }), stayHTML(here.id), !!mine, here.title) + "</div>";
    }
    function stayHTML(id) {
      var s = stays().filter(function (x) { return x.id === id; })[0]; if (!s) return "";
      var C = app.clients(), P = paint(), t = today(), can = app.can(), clash = clashMap(clashes())[id], set = setup(s.unit_id) || {}, guest = s.kind === "guest", on = s.status === "booked", eid = esc(s.id);
      var others = stays().filter(function (x) { return x.unit_id === s.unit_id && x.id !== id && x.kind === "guest" && x.status === "booked"; });
      var after = others.filter(function (x) { return x.check_in >= s.check_out && x.check_out > t; }).sort(function (a, b) { return a.check_in < b.check_in ? -1 : 1; })[0];
      var n = B.next(s, { today: t, clash: clash, unit: set, say: say, after: after, dirty: others.some(function (x) { return x.check_out <= s.check_in && B.needsClean(x, t); }) }), fromApp = !!s.ext_uid;
      var act = { edit: 'data-bk-edit="' + eid + '"', money: 'data-bk-money="' + eid + '"', clean: 'data-bk-clean="1"', received: 'data-bk-received="' + eid + '"', owner: 'data-bk-send="' + eid + '"', drop: 'data-bk-drop="' + eid + '"', restore: 'data-bk-restore="' + eid + '"' }[n.act];
      var html = '<button type="button" class="btn btn-ghost office-back' + (ui.back ? " is-kept" : "") + '" data-bk-back>' + icon("back", 16) + (ui.back === "cal" ? " Back to the calendar" : ui.back === "money" ? " Back to the money" : " Back to the guests") + "</button>" +
        '<div class="office-item-head"><div><h2>' + esc(B.who(s)) + "</h2><p>" + esc(unitName(s.unit_id)) + "</p></div></div>" +
        '<div class="office-tags">' + (s.kind === "hold" ? "" : "<span>" + esc(B.appName(s.source)) + "</span>") + "<span>" + esc(B.span(s)) + "</span></div>" +
        app.records().next(n, can && act ? btn("btn-primary", act, n.label) : "").replace('class="office-next"', 'class="office-next' + (n.late ? " late" : "") + '"') +
        C.facts([["Phone", app.call(s.guest_phone)], ["People", s.guests ? esc(String(s.guests)) : ""], ["Arrives", esc(B.dayWords(s.check_in, t) + (guest && set.arrive ? ", from " + B.clock(set.arrive) : ""))], ["Leaves", esc(B.dayWords(s.check_out, t) + (guest && set.leave ? ", by " + B.clock(set.leave) : ""))],
          ["Booking number", s.ext_ref ? esc(s.ext_ref) : ""], ["From " + B.appName(s.source), s.ext_note ? esc(s.ext_note) : ""], ["Notes", s.notes && s.kind !== "hold" ? esc(s.notes) : ""]]);
      if (guest && on) {
        html += app.fold("bk-clean", s.cleaned_at ? "Cleaning, done" : "Cleaning", P.cleaning(s, can), n.act === "clean");
        html += app.fold("bk-money", "The money", P.sums(s) + (B.has(s.gross) && s.payout_on ? '<p class="office-done">' + icon("check", 16) + " Came in " + esc(B.dayWords(s.payout_on)) + "</p>" : "") + (B.has(s.gross) && s.owner_paid_on ? '<p class="office-done">' + icon("check", 16) + " Sent to the owner " + esc(B.dayWords(s.owner_paid_on) + (s.owner_paid_ref ? ", reference " + s.owner_paid_ref : "")) + "</p>" : "") +
          (can ? '<div class="office-buttons">' + (n.act === "money" ? "" : btn("btn-ghost", 'data-bk-money="' + eid + '"', B.has(s.gross) ? "Change the amounts" : "Write the amounts", "edit")) + (s.payout_on ? btn("btn-ghost", 'data-bk-unmark="received"', "The money did not come in") : B.has(s.gross) && n.act !== "received" ? btn("btn-ghost", 'data-bk-received="' + eid + '"', "The money came in", "check") : "") + (s.owner_paid_on ? btn("btn-ghost", 'data-bk-unmark="owner"', "It was not sent to the owner") : "") + "</div>" : ""), B.has(s.gross) || n.act === "money");
      }
      if (can && on) html += '<div class="office-buttons">' + btn("btn-ghost", 'data-bk-edit="' + eid + '"', "Change", "edit") + (guest && s.kind !== "hold" && n.act !== "drop" ? btn("btn-ghost", 'data-bk-drop="' + eid + '"', fromApp ? "Leave this one out" : "Cancel this booking", "archive") : "") + "</div>" +
        (fromApp ? '<p class="office-hint">To cancel or move it, do it in ' + esc(B.appName(s.source)) + ". It follows here by itself.</p>" : "");
      return html;
    }

    /* ---- Money ---- */
    function moneyHTML(units) {
      var month = ui.month || (ui.month = B.monthOf(today())), all = stays(), t = B.monthSum(all, month), C = app.clients(), R = app.records(), can = app.can(), CH = app.charts(), now = B.monthOf(today());
      var fill = B.filled(units.map(function (u) { return u.id; }), all, leases(), month), short = function (n) { return say(Math.round(n)); };
      var head = '<div class="bk-bar-top"><div class="bk-steps">' + btn("btn-ghost", 'data-bk-month="-1" aria-label="Earlier month"', "", "back") + "<h2>" + esc(B.monthName(month)) + "</h2>" + btn("btn-ghost bk-fwd", 'data-bk-month="1" aria-label="Later month"', "", "back") + "</div>" + (month === now ? "" : btn("btn-ghost", "data-bk-thismonth", "This month")) + (t.bookings ? btn("btn-ghost", "data-bk-csv", "Download as a file", "download") : "") + '</div><p class="office-hint">A booking counts in the month its guest leaves.</p>';
      if (!t.bookings) return head + C.empty("No guest leaves in " + B.monthName(month), "Choose another month.", "");
      var html = head;
      if (t.missing.length) html += '<section class="office-next bk-missing"><b>' + (t.missing.length === 1 ? "1 booking has" : t.missing.length + " bookings have") + " no amount yet</b><p>The apps' calendars do not say what the guest paid. Until you write it, the totals below are too low.</p><ul class=\"office-bills\">" + t.missing.slice(0, 5).map(function (s, i) {
        return "<li><div><b>" + esc(B.who(s)) + "</b><span>" + esc(unitName(s.unit_id) + ". " + B.span(s)) + "</span></div>" + (can ? btn(i ? "btn-ghost" : "btn-primary", 'data-bk-money="' + esc(s.id) + '" aria-label="' + esc("Write the amounts for " + B.who(s)) + '"', "Write the amounts") : "") + "</li>";
      }).join("") + "</ul>" + (t.missing.length > 5 ? "<p>And " + (t.missing.length - 5) + " more, in Guests.</p>" : "") + "</section>";
      html += R.figures([["Guests paid", say(t.gross), B.plural(t.bookings, "booking")], ["For the owners", say(t.owner), t.waiting.length ? "Payment not checked for " + t.waiting.length : ""], ["Nights with a guest", fill.pct + "%", fill.sold + " of the " + fill.open + " nights in " + B.monthName(month).split(" ")[0]], ["Average for a night", t.average ? short(t.average) : "None yet"]]);
      var parts = [["The apps", t.apps, "bk-c1"], ["Cleaning", t.clean, "bk-c2"], ["Your fee", t.fee, "bk-c3"], ["The owners", t.owner, "bk-c4"]].filter(function (p) { return p[1] > 0; }), apps = Object.keys(t.byApp).map(function (k) { return t.byApp[k]; }).sort(function (a, b) { return b.gross - a.gross || b.nights - a.nights; });
      if (t.priced) html += '<div class="bd-cards" data-sheet="bookings">' + CH.card({ id: "bk-split", title: "Where the guests' money goes", body: CH.split(parts.map(function (p) { return { name: p[0], value: p[1], c: p[2], side: say(p[1]), note: Math.round(p[1] / Math.max(1, parts.reduce(function (a, x) { return a + x[1]; }, 0)) * 100) + "%" }; }), say) }) +
        CH.card({ id: "bk-apps", title: "Which app brings the most", body: CH.bars(apps.map(function (a) { return { name: B.appName(a.id), value: a.gross, side: say(a.gross), note: B.plural(a.nights, "night") + (a.apps ? ". It kept " + say(a.apps) : ""), c: "bk-" + B.app(a.id).c }; }), say), heads: ["App", "Bookings", "Nights", "Guests paid", "The app kept"], rows: apps.map(function (a) { return [B.appName(a.id), String(a.bookings), String(a.nights), say(a.gross), say(a.apps)]; }) }) + "</div>";
      return html + sendHTML(t, can);
    }
    /* What each owner should still get for this month, with one button for each. */
    function sendHTML(t, can) {
      var by = {};
      t.toSend.forEach(function (s) { var u = unitRec(s.unit_id), o = u ? app.ownerOf(u.property_id) : null, k = o ? o.id : ""; by[k] = by[k] || { id: k, name: o ? o.name : "No owner written yet", stays: [], sum: 0, wait: 0 }; by[k].stays.push(s); by[k].sum += ownersShare(s); if (!s.payout_on) by[k].wait++; });
      var list = Object.keys(by).map(function (k) { return by[k]; }).filter(function (o) { return o.sum > 0; }).sort(function (a, b) { return b.sum - a.sum; }), sent = t.priced - t.toSend.length;
      if (!list.length) return sent ? '<p class="office-done">' + icon("check", 16) + " Every owner has their share of this month.</p>" : "";
      return "<h2 class=\"bk-h\">To send to the owners</h2><ul class=\"office-bills\">" + list.map(function (o) {
        return "<li><div><b>" + esc(o.name) + "</b><span>" + esc(B.plural(o.stays.length, "booking") + (o.wait ? ". Not checked yet if the money came in for " + o.wait : "")) + "</span></div><b>" + esc(say(o.sum)) + "</b>" + (can ? '<div class="office-buttons">' + btn("btn-ghost", 'data-bk-sendall="' + esc(o.id) + '" aria-label="' + esc("Sent to " + o.name) + '"', "It was sent", "check") + "</div>" : "") + "</li>";
      }).join("") + "</ul>";
    }

    /* ---- Apps ---- */
    /* The lines of one unit: its connected apps, then what a client was asked to connect. An app that the client was asked
       for is told once, in the client's line. */
    function appRows(unit) {
      var d = records(), now = Date.now(), links = d.links.filter(function (l) { return l.unit_id === unit; }), sent = B.invites(d.invites, links, unit, now);
      var rows = links.filter(function (l) { return !(sent && l.state === "waiting" && sent.left.indexOf(l.source) >= 0); }).map(function (l) { return { link: l, bad: B.linkSays(l, now).bad }; });
      if (sent) rows.push({ bad: sent.over });
      rows.sent = sent; return rows;
    }
    function appsHTML(units) {
      var d = records(), can = app.can(), P = paint(), now = Date.now(), first = !d.links.length && !(d.invites || []).length;
      return '<p class="bk-say">Each app gives us its calendar link and gets ours back. We read them every 15 minutes. The apps read ours when they like, mostly within a few hours, so a double booking can still happen. Then you get an alert here.</p>' + units.map(function (u, i) {
        var rows = appRows(u.id), s = u.set, sent = rows.sent;
        var set = [B.has(s.price) ? say(B.num(s.price)) + " a night" : "", B.has(s.price_weekend) ? say(B.num(s.price_weekend)) + " on Friday and Saturday" : "", B.has(s.clean_cost) ? "cleaning " + say(B.num(s.clean_cost)) : "", B.has(s.fee_pct) ? "your fee " + B.num(s.fee_pct) + "%" : "", "arrive from " + B.clock(s.arrive) + ", leave by " + B.clock(s.leave)].filter(Boolean).join(", ");
        return '<section class="bk-card" id="bk-unit-' + esc(u.id) + '"><header><div><h2>' + esc(u.name) + "</h2><p>" + esc(u.place) + ". " + esc(set) + ".</p></div>" + (can ? btn("btn-ghost", 'data-bk-set="' + esc(u.id) + '" aria-label="' + esc("Change the price of " + u.name) + '"', "Change", "edit") : "") + "</header>" +
          (rows.length ? '<ul class="bk-apps">' + rows.map(function (r) { return r.link ? P.linkRow(r.link, now, can) : P.inviteRow(sent, can); }).join("") + "</ul>" : '<p class="dim">' + (can ? "No app connected yet." : "Only the broker sees the connected apps.") + "</p>") + (can ? '<div class="office-buttons">' + btn(first && !i ? "btn-primary" : "btn-ghost", 'data-bk-connect="' + esc(u.id) + '" aria-label="' + esc("Connect an app to " + u.name) + '"', "Connect an app", "link") +
            (clientsCan() && !(sent && !sent.over) ? btn("btn-ghost", 'data-bk-invite="' + esc(u.id) + '" aria-label="' + esc("My client will connect " + u.name) + '"', "My client will connect it", "users") : "") + "</div>" : "") + "</section>";
      }).join("");
    }

    /* ---------------- pop-up forms ---------------- */
    function field(label, inner, hint, half) { return '<div class="field' + (half ? "" : " col-full") + '"><label>' + esc(label) + "</label>" + inner + (hint ? '<div class="field-hint">' + hint + "</div>" : "") + "</div>"; }
    function text(id, v, more) { return '<input class="input" id="' + id + '" autocomplete="off" value="' + esc(v == null ? "" : v) + '"' + (more ? " " + more : "") + ">"; }
    function amount(id, v) { return '<input class="input input-num" id="' + id + '" type="text" inputmode="decimal" autocomplete="off" value="' + (B.has(v) ? esc(app.number(v)) : "") + '" placeholder="0">'; }
    function day(id, v, min) { return '<input class="input" id="' + id + '" type="date" value="' + esc(v || "") + '"' + (min ? ' min="' + min + '"' : "") + ">"; }
    function pick(id, options, v) { return '<select class="input" id="' + id + '">' + options.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === v ? " selected" : "") + ">" + esc(o[1]) + "</option>"; }).join("") + "</select>"; }
    function val(id) { var e = document.getElementById(id); return e ? e.value.trim() : ""; }
    function cash(id) { var v = val(id).replace(/[^\d.]/g, ""); return v === "" ? "" : Number(v); }
    function close() { var m = $("#bk-modal"); if (m) m.remove(); }
    function form(title, body, save, words, note) {
      close();
      var ov = document.createElement("div");
      ov.className = "modal-overlay"; ov.id = "bk-modal";
      ov.innerHTML = '<div class="modal-card bk-form"><div class="modal-head"><h3>' + esc(title) + '</h3><button type="button" class="icon-btn" data-bk-close title="Close">&times;</button></div><div class="modal-body">' + body + '</div><div class="modal-foot">' + (note || "") + '<button type="button" class="btn btn-ghost" data-bk-close>Cancel</button>' + (save ? '<button type="button" class="btn btn-primary" data-bk-save>' + esc(words || "Save") + "</button>" : "") + "</div></div>";
      document.body.appendChild(ov);
      ov.addEventListener("click", function (e) { if (e.target === ov || e.target.closest("[data-bk-close]")) close(); });
      if (save) ov.querySelector("[data-bk-save]").addEventListener("click", function (e) { save(e.currentTarget); });
      return ov;
    }
    function unitOptions(first) { return (first ? [["", first]] : []).concat(nightly().map(function (u) { return [u.id, u.place + ", " + u.name]; })); }

    /* Add or change a booking. A booking that an app sent keeps its dates: they change in that app. */
    function stayForm(id, seed) {
      var s = id ? stays().filter(function (x) { return x.id === id; })[0] : Object.assign({ source: "direct" }, seed), hold = s.kind === "hold", fixed = !!id && !!s.ext_uid && records().links.some(function (l) { return l.id === s.link_id; }), sources = [["direct", "Directly with us"]].concat(B.APPS.map(function (a) { return [a.id, a.name]; }));
      var body = fixed ? '<p class="col-full">' + esc(unitName(s.unit_id) + ". " + B.span(s) + ". The dates change in " + B.appName(s.source) + " only.") + "</p>"
        : (id ? '<p class="col-full">' + esc(unitName(s.unit_id)) + "</p>" : field("Unit", pick("bk-unit", unitOptions(nightly().length > 1 ? "Choose the unit" : ""), s.unit_id || (nightly()[0] && nightly().length === 1 ? nightly()[0].id : "")))) +
          field(hold ? "Closed from" : "They arrive", day("bk-in", s.check_in), "", true) + field(hold ? "Open again on" : "They leave", day("bk-out", s.check_out, s.check_in ? B.addDays(s.check_in, 1) : ""), "", true);
      if (hold) body += field("Why", text("bk-notes", s.notes, 'maxlength="200" placeholder="Repairs, own use"'));
      else body += (fixed ? "" : field("Where the booking came from", pick("bk-source", sources, s.source))) + field("Guest's name", text("bk-name", s.guest_name, 'maxlength="120"'), "", true) + field("Mobile number", text("bk-phone", s.guest_phone, 'type="tel" inputmode="tel" maxlength="60"'), "", true) +
        field("How many people", text("bk-guests", s.guests, 'type="number" min="1" max="99" inputmode="numeric"'), "", true) + (id ? "" : field("What the guest pays in all", amount("bk-gross", s.gross), "You can write this later.", true)) + field("Notes", '<textarea class="input" id="bk-notes" rows="2" maxlength="2000">' + esc(s.notes || "") + "</textarea>");
      var fresh = id || newId(), ov = form(id ? (hold ? "Change the closed nights" : "Change the booking") : hold ? "Close some nights" : "Add a booking", body, async function (b) {
        var p = {}, unit = id ? s.unit_id : val("bk-unit"), from = fixed ? s.check_in : val("bk-in"), to = fixed ? s.check_out : val("bk-out");
        if (!unit) return app.wrong("bk-unit", "Choose the unit");
        if (!from) return app.wrong("bk-in", hold ? "Choose the first night" : "Choose the day they arrive");
        if (!to) return app.wrong("bk-out", hold ? "Choose the day it opens again" : "Choose the day they leave");
        if (to <= from) return app.wrong("bk-out", "This must be after " + B.dayWords(from));
        if (!id) p.unit_id = unit;
        if (!fixed) { p.check_in = from; p.check_out = to; p.kind = hold ? "hold" : s.kind || "guest"; if (!hold) p.source = val("bk-source"); }
        p.notes = val("bk-notes");
        if (!hold) {
          p.guest_name = val("bk-name"); p.guest_phone = val("bk-phone"); p.guests = val("bk-guests");
          if (!id) {
            var g = cash("bk-gross"), set = setup(unit) || {};
            if (g !== "") Object.assign(p, { gross: g }, B.usualShares(g, set, records().links.filter(function (l) { return l.unit_id === unit && l.source === p.source; })[0], p.source));
          }
        }
        var r = await change(b, "stay_save", { p_id: fresh, p: p }, id ? "Saved" : hold ? "Those nights are closed" : "Booking added", fixed ? "" : "bk-in");
        if (!r) return;
        close(); if (tab() === "guests" || tab() === "cal" && !id) { if (tab() === "guests") st().bkPick = fresh; }
        if (!id && tab() === "cal" && (from < ui.from || from >= B.addDays(ui.from, days()))) ui.from = from;
        redraw();
      }, id ? "Save" : hold ? "Close these nights" : "Add the booking");
      var a = ov.querySelector("#bk-in"), z = ov.querySelector("#bk-out");
      if (a) a.addEventListener("change", function () { if (!a.value) return; z.min = B.addDays(a.value, 1); if (!z.value || z.value <= a.value) z.value = B.addDays(a.value, 1); });
    }

    function moneyForm(id) {
      var s = stays().filter(function (x) { return x.id === id; })[0]; if (!s) return;
      var set = setup(s.unit_id) || {}, link = records().links.filter(function (l) { return l.unit_id === s.unit_id && l.source === s.source; })[0], direct = s.source === "direct", name = B.appName(s.source), usual = B.usualPrice(s, set), touched = {};
      var body = '<p class="col-full">' + esc(B.who(s) + ". " + unitName(s.unit_id) + ". " + B.span(s)) + ".</p>" +
        field("What the guest paid in all", amount("bk-gross", s.gross), usual ? 'Your usual price is ' + esc(say(usual)) + '. <button type="button" class="office-chip" data-bk-usual>Use it</button>' : direct ? "" : "Look in " + esc(name) + ", in the booking or the payout.") +
        (direct ? "" : field("What " + name + " kept", amount("bk-fee", s.app_fee), "", true) + field("VAT on that", amount("bk-vat", s.app_vat), "Often 12% of what the app kept.", true) + field("Tax withheld", amount("bk-wht", s.withheld), "Only when the app shows it.", true)) +
        field("Cleaning", amount("bk-cost", B.has(s.clean_cost) ? s.clean_cost : set.clean_cost), "", true) + field("Your fee", amount("bk-mine", s.manager_fee), B.has(set.fee_pct) ? B.num(set.fee_pct) + "% of what is paid out" : "", true) + '<p class="col-full bk-left" id="bk-left" role="status"></p>';
      var ov = form("The money of this booking", body, async function (b) {
        if (cash("bk-gross") === "") return app.wrong("bk-gross", "Write what the guest paid");
        var p = { gross: cash("bk-gross"), clean_cost: cash("bk-cost"), manager_fee: cash("bk-mine") };
        if (!direct) { p.app_fee = cash("bk-fee"); p.app_vat = cash("bk-vat"); p.withheld = cash("bk-wht"); }
        if (B.num(p.app_fee) + B.num(p.app_vat) + B.num(p.withheld) > p.gross) return app.wrong("bk-fee", "The app cannot keep more than the guest paid");
        if (await change(b, "stay_save", { p_id: id, p: p }, "Saved", "bk-gross")) { close(); redraw(); }
      });
      function put(f, v) { var e = ov.querySelector("#" + f); if (e && !touched[f] && v !== undefined) e.value = app.number(v); }
      function left() {
        var g = cash("bk-gross"), el = ov.querySelector("#bk-left");
        if (g === "") { el.textContent = ""; return; }
        el.textContent = "For the owner: " + say(B.money({ gross: g, app_fee: cash("bk-fee"), app_vat: cash("bk-vat"), withheld: cash("bk-wht"), clean_cost: cash("bk-cost"), manager_fee: cash("bk-mine") }).owner);
      }
      ["fee", "vat", "wht", "cost", "mine"].forEach(function (k) { if (B.has(s[{ fee: "app_fee", vat: "app_vat", wht: "withheld", cost: "clean_cost", mine: "manager_fee" }[k]])) touched["bk-" + k] = 1; });
      /* The other amounts follow the first one until somebody types them. */
      function follow(f) {
        if (f === "bk-gross") { var u = B.usualShares(B.num(cash("bk-gross")), set, link, s.source); put("bk-fee", u.app_fee); }
        if ((f === "bk-fee" || f === "bk-gross") && !direct && cash("bk-fee") !== "") put("bk-vat", Math.round(B.num(cash("bk-fee")) * B.VAT) / 100);
        if (B.has(set.fee_pct)) put("bk-mine", Math.max(0, Math.round((B.num(cash("bk-gross")) - B.num(cash("bk-fee")) - B.num(cash("bk-vat")) - B.num(cash("bk-wht"))) * B.num(set.fee_pct)) / 100));
        left();
      }
      ov.addEventListener("input", function (e) { if (e.target.id && e.target.id !== "bk-gross") touched[e.target.id] = 1; follow(e.target.id); });
      ov.addEventListener("click", function (e) { if (e.target.closest("[data-bk-usual]")) { ov.querySelector("#bk-gross").value = app.number(usual); follow("bk-gross"); } });
      left();
    }

    function setForm(unit) {
      var s = unit ? records().units.filter(function (u) { return u.unit_id === unit; })[0] || {} : {}, on = {};
      nightly().forEach(function (u) { on[u.id] = 1; });
      var free = app.units().filter(function (u) { return !on[u.id]; });
      if (!unit && !free.length) { app.toast("Every unit is already rented by the night. Add a unit in Rentals first.", "err"); return; }
      var body = (unit ? '<p class="col-full">' + esc(unitName(unit)) + "</p>" : field("Unit", pick("bk-unit", (free.length > 1 ? [["", "Choose the unit"]] : []).concat(free.map(function (u) { return [u.id, unitName(u.id)]; })), ""))) +
        field("Usual price for a night", amount("bk-price", s.price), "", true) + field("Friday and Saturday nights", amount("bk-weekend", s.price_weekend), "Leave it empty if it is the same.", true) + field("Cleaning after each stay", amount("bk-cost", s.clean_cost), "", true) + field("Your fee, in percent", text("bk-pct", s.fee_pct, 'inputmode="decimal" placeholder="0"'), "Of what is paid out for a booking.", true) +
        field("Guests can come in from", '<input class="input" id="bk-arrive" type="time" value="' + esc(String(s.arrive || "14:00").slice(0, 5)) + '">', "", true) + field("Guests must leave by", '<input class="input" id="bk-leave" type="time" value="' + esc(String(s.leave || "12:00").slice(0, 5)) + '">', "", true);
      var ov = form(unit ? "Price and times" : "Rent a unit by the night", body, async function (b) {
        var id = unit || val("bk-unit"), pct = val("bk-pct").replace(/[^\d.]/g, "");
        if (!id) return app.wrong("bk-unit", "Choose the unit");
        if (Number(pct) > 100) return app.wrong("bk-pct", "Write a number from 0 to 100");
        if (!(await change(b, "booking_unit_save", { p_unit: id, p: { active: true, price: cash("bk-price"), price_weekend: cash("bk-weekend"), clean_cost: cash("bk-cost"), fee_pct: pct, arrive: val("bk-arrive"), leave: val("bk-leave") } }, "Saved", "bk-price"))) return;
        close(); if (!unit) st().bkTab = "apps"; redraw();
      }, "Save", unit && !records().links.some(function (l) { return l.unit_id === unit; }) ? '<button type="button" class="btn btn-ghost bk-foot-left" data-bk-stop>Stop renting it by the night</button>' : "");
      var stop = ov.querySelector("[data-bk-stop]");
      if (stop) stop.addEventListener("click", async function () {
        if (stays().some(function (x) { return x.unit_id === unit && B.live(x) && x.check_out > today(); })) { app.wrong("bk-price", "This unit still has bookings. Finish or cancel them first."); return; }
        if (await change(stop, "booking_unit_save", { p_unit: unit, p: { active: false } }, "Taken out of the calendar. Its past bookings are kept.")) { close(); redraw(); }
      });
    }

    /* Connect an app: choose it, then three short steps with both links on one screen. */
    function connectForm(unit) {
      var units = nightly(), body = (unit ? '<p class="col-full">' + esc(unitName(unit)) + "</p>" : field("Unit", pick("bk-unit", unitOptions(units.length > 1 ? "Choose the unit" : ""), ""))) +
        field("App", pick("bk-app", [["", "Choose the app"]].concat(B.APPS.map(function (a) { return [a.id, a.name]; })), "")) + field("How much the app keeps, in percent", text("bk-cut", "", 'inputmode="decimal" placeholder="15"'), "You find it in your agreement with the app. It fills in the money for you. You can leave it empty.");
      form("Connect an app", body, async function (b) {
        var id = unit || val("bk-unit"), source = val("bk-app"), cut = val("bk-cut").replace(/[^\d.]/g, "");
        if (!id) return app.wrong("bk-unit", "Choose the unit");
        if (!source) return app.wrong("bk-app", "Choose the app");
        if (Number(cut) > 100) return app.wrong("bk-cut", "Write a number from 0 to 100");
        var p = { unit_id: id, source: source }; if (cut) p.cut_pct = cut;
        var r = await change(b, "booking_link_save", { p_id: null, p: p }, "", "bk-app");
        if (!r) return;
        st().bkTab = "apps"; redraw(); linkForm(String(r.data));
      }, "Next");
    }
    /* ---- The client connects it: a private link to connect.html, without an account and without their password ---- */
    function clientsCan() { return !app.real() || Array.isArray(records().invites); }
    function inviteUrl(i) { return new URL("connect.html", document.baseURI).href + "#" + (i.token || "try=" + i.apps.join(",")); }
    function inviteForm(unit) {
      var links = records().links, units = nightly();
      function left(id) { return B.APPS.filter(function (a) { return !links.some(function (l) { return l.unit_id === id && l.source === a.id && (l.state === "ok" || l.state === "new"); }); }); }
      function ticks(id) { return left(id).map(function (a) { return '<li><label><input type="checkbox" name="bk-client-app" value="' + a.id + '"' + (a.id === "airbnb" ? " checked" : "") + "> <span>" + esc(a.name) + "</span></label></li>"; }).join(""); }
      var ov = form("My client will connect it", '<p class="col-full">For an account that belongs to your client. They get a private link, open it on a phone, and connect their own app. Never ask for their password.</p>' +
        (unit ? '<p class="col-full"><b>' + esc(unitName(unit)) + "</b></p>" : field("Unit", pick("bk-unit", unitOptions(units.length > 1 ? "Choose the unit" : ""), ""))) +
        '<fieldset class="col-full bk-which"><legend>Which apps does your client use?</legend><ul class="bk-ticks" id="bk-client-apps" tabindex="-1">' + ticks(unit || (units.length === 1 ? units[0].id : "")) + "</ul></fieldset>", async function (b) {
        var id = unit || val("bk-unit"), apps = Array.prototype.map.call(ov.querySelectorAll('[name="bk-client-app"]:checked'), function (x) { return x.value; });
        if (!id) return app.wrong("bk-unit", "Choose the unit");
        if (!apps.length) return app.wrong("bk-client-apps", "Choose at least one app");
        var r = await change(b, "booking_invite_make", { p_unit: id, p_apps: apps }, "", "bk-client-apps");
        if (!r) return;
        st().bkTab = "apps"; redraw(); sentForm(r.data.id);
      }, "Make the link");
      var u = ov.querySelector("#bk-unit"); if (u) u.addEventListener("change", function () { ov.querySelector("#bk-client-apps").innerHTML = ticks(u.value); });
    }
    /* The message to send, for a new link and for sending it once more. */
    function sentForm(id) {
      var i = (records().invites || []).filter(function (x) { return x.id === id; })[0]; if (!i) return;
      var me = app.me() || {}, words = B.inviteWords({ me: (me.name || "") + (me.name && me.role === "super-admin" ? " of SEA ESTATES" : ""), apps: i.apps, unit: unitName(i.unit_id), url: inviteUrl(i), until: i.until });
      var ov = form("Send this to your client", field("The message", '<textarea class="input" id="bk-client-words" rows="9">' + esc(words) + "</textarea>", "Send it by Messenger, Viber, text or email. You can change the words, but keep the link whole.") +
        '<p class="col-full">Only this unit opens with it. You get an alert when your client is done.</p><div class="col-full office-buttons">' + (navigator.share ? '<button type="button" class="btn btn-ghost" data-bk-share>Share…</button>' : "") +
        '<a class="btn btn-ghost" data-bk-mail href="#">Write an email</a><a class="btn btn-ghost" href="' + esc(new URL("connect.html", document.baseURI).href + "#try=" + i.apps.join(",")) + '" target="_blank" rel="noopener">See what your client sees</a></div>', async function () {
        var box = ov.querySelector("#bk-client-words");
        try { await navigator.clipboard.writeText(box.value); app.toast("Copied. Now paste it in the chat with your client", "ok"); } catch (x) { box.focus(); box.select(); app.toast("Press and hold the message to copy it", "err"); }
      }, "Copy the message", '<button type="button" class="btn btn-ghost bk-foot-left" data-bk-cancel>Cancel the link</button>');
      var end = ov.querySelector(".modal-foot [data-bk-close]"); if (end) end.textContent = "Close";
      ov.addEventListener("click", async function (e) {
        var box = ov.querySelector("#bk-client-words"), m = e.target.closest("[data-bk-mail]");
        if (m) m.href = "mailto:?subject=" + encodeURIComponent("Connect your booking calendar for " + unitName(i.unit_id)) + "&body=" + encodeURIComponent(box.value);
        if (e.target.closest("[data-bk-share]")) try { await navigator.share({ text: box.value }); } catch (x) { /* closed without sending */ }
        var c = e.target.closest("[data-bk-cancel]");
        if (c && await app.confirm({ title: "Cancel this link?", message: "Your client can no longer connect anything with it. You can make a new one.", confirmLabel: "Cancel the link", danger: true }) && await change(c, "booking_invite_cancel", { p_id: id }, "The link no longer works")) { close(); redraw(); }
      });
    }
    /* Who allowed an app, for the app's own form. */
    function allowed(l) {
      var b = (records().by || []).filter(function (x) { return x.id === l.id; })[0], i = b && (records().invites || []).filter(function (x) { return x.id === b.invite_id; })[0];
      return i && i.allowed_at ? '<p class="col-full">' + esc((i.client_name || "Your client") + " connected this and allowed it on " + B.dayWords(B.manila(i.allowed_at), today()) + ". They can stop it with their link.") + "</p>" : "";
    }
    function outUrl(l) { return app.base() + "/functions/v1/bookings-sync/ics/" + l.out_token + ".ics"; }
    function linkForm(id) {
      var l = records().links.filter(function (x) { return x.id === id; })[0]; if (!l) return;
      var a = B.app(l.source), name = B.appName(l.source), w = B.linkSays(l, Date.now()), waiting = l.state === "waiting";
      var body = '<p class="col-full">' + esc(unitName(l.unit_id)) + ".</p>" + (waiting ? "" : '<p class="col-full bk-link-now' + (w.bad ? " late" : "") + '">' + esc(w.text) + "</p>") + allowed(l) + (l.state === "empty" ? '<div class="col-full office-buttons">' + '<button type="button" class="btn btn-ghost" data-bk-emptied>They are really gone, free the nights</button></div>' : "") +
        '<ol class="bk-steps3 col-full"><li><b>Open the calendar in ' + esc(name) + "</b><p>" + esc(a.where.join(" ")) + (a.note ? " " + esc(a.note) : "") + '</p></li><li><b>Give ' + esc(name) + " our calendar</b><p>Copy this link and paste it there. Then " + esc(name) + ' closes the nights that are sold elsewhere.</p><div class="bk-copy"><input class="input" id="bk-out-url" readonly value="' + esc(outUrl(l)) + '" aria-label="Our calendar link"><button type="button" class="btn btn-ghost" data-bk-copy>' + icon("link", 16) + ' Copy</button></div></li><li><b>Paste the link from ' + esc(name) + ' here</b><div class="field"><label for="bk-url" class="sr-only">Link from ' + esc(name) + '</label><input class="input" id="bk-url" type="url" inputmode="url" autocomplete="off" placeholder="https://"><div class="field-hint">' + (waiting ? "Whoever has this link can see that calendar. We keep it hidden." : "We have one already. Paste a new one only if it changed.") + "</div></div></li></ol>" +
        field("How much " + name + " keeps, in percent", text("bk-cut", l.cut_pct, 'inputmode="decimal" placeholder="15"'));
      var ov = form(name, body, async function (b) {
        var p = { cut_pct: val("bk-cut").replace(/[^\d.]/g, "") }, url = val("bk-url");
        if (Number(p.cut_pct) > 100) return app.wrong("bk-cut", "Write a number from 0 to 100");
        if (waiting && !url) return app.wrong("bk-url", "Paste the link from " + name + ", or press Cancel and finish later");
        if (url) p.url = url;
        if (!(await change(b, "booking_link_save", { p_id: id, p: p }, url ? "" : "Saved", "bk-url"))) return;
        if (!url) { close(); redraw(); return; }
        await check(b, id, name);
      }, waiting ? "Save and read it now" : "Save", '<button type="button" class="btn btn-ghost bk-foot-left" data-bk-unlink>Disconnect</button>' + (waiting ? "" : '<button type="button" class="btn btn-ghost" data-bk-check>Read it now</button>'));
      ov.addEventListener("click", async function (e) {
        if (e.target.closest("[data-bk-copy]")) {
          var box = ov.querySelector("#bk-out-url");
          try { await navigator.clipboard.writeText(box.value); app.toast("Copied. Now paste it in " + name, "ok"); } catch (x) { box.focus(); box.select(); app.toast("Press and hold the link to copy it", "err"); }
        }
        var c = e.target.closest("[data-bk-check]"); if (c) check(c, id, name);
        var g = e.target.closest("[data-bk-emptied]");
        if (g && await app.confirm({ title: "Free those nights?", message: "Every coming booking from " + name + " for this unit is taken off the calendar. Do this only if " + name + " really shows none.", confirmLabel: "Free the nights", danger: true }) && await change(g, "booking_link_emptied", { p_id: id }, "Those nights are free again")) { close(); redraw(); }
        var u = e.target.closest("[data-bk-unlink]");
        if (u && await app.confirm({ title: "Disconnect " + name + "?", message: "New bookings from " + name + " no longer come in, and " + name + " no longer sees ours. The bookings you have stay here.", confirmLabel: "Disconnect", danger: true }) && await change(u, "booking_link_remove", { p_id: id }, name + " is disconnected")) { close(); redraw(); }
      });
    }
    /* Reads one app's calendar now and says what was found. */
    async function check(b, id, name) {
      if (!app.real()) { var l = records().links.filter(function (x) { return x.id === id; })[0]; l.state = "ok"; l.last_ok_at = l.last_read_at = new Date().toISOString(); close(); app.toast("The demo does not read real calendars.", "ok"); redraw(); return; }
      if (b) { b.disabled = true; b.textContent = "Reading…"; }
      var out = null, why = "";
      try {
        var s = await app.sb().auth.getSession(), t = s.data && s.data.session ? s.data.session.access_token : "";
        var r = await fetch(app.base() + "/functions/v1/bookings-sync/sync", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + t }, body: JSON.stringify({ link: id }) });
        var j = await r.json();
        if (!r.ok) why = r.status === 404 ? "The calendar reader is not switched on yet." : "It could not be read just now. We try again within 15 minutes.";
        else out = (j.results || [])[0] || { wait: true };
      } catch (e) { why = "It could not be read just now. We try again within 15 minutes."; }
      try { await load(); } catch (e) { /* the page keeps the last reading */ }
      if (out && out.error) { redraw(); if ($("#bk-modal")) { linkForm(id); app.wrong("bk-url", out.error.replace(/\.?$/, ".")); } else app.toast(out.error, "err"); return; }
      close(); redraw();
      var bits = out ? [out.new ? B.plural(out.new, "new booking") : "", out.moved ? out.moved + " moved" : "", out.gone ? out.gone + " cancelled" : ""].filter(Boolean) : [];
      app.toast(why || (out.wait ? "It was read a moment ago. Nothing new." : out.empty ? name + " shows no bookings now. We changed nothing." : name + " is read. " + (bits.length ? bits.join(", ") + "." : "Nothing new.") + (out.clash ? " Two bookings share a night, look at the calendar." : "")), why || (out && out.clash) ? "err" : "ok");
    }

    /* Sent to the owner: one booking or all of one owner's in the month. */
    function sendForm(list, name) {
      var sum = list.reduce(function (a, s) { return a + ownersShare(s); }, 0);
      form("Sent to the owner", '<p class="col-full"><b>' + esc(say(sum)) + "</b> to " + esc(name) + " for " + B.plural(list.length, "booking") + ".</p>" + field("When", day("bk-when", today()), "", true) + field("Reference number", text("bk-ref", "", 'maxlength="120"'), "From the bank or GCash. You can leave it empty.", true), async function (b) {
        if (!val("bk-when")) return app.wrong("bk-when", "Choose the day");
        for (var i = 0; i < list.length; i += 200) if (!(await change(b, "stay_money", { p_ids: list.slice(i, i + 200).map(function (s) { return s.id; }), p_step: "owner", p_on: val("bk-when"), p_ref: val("bk-ref") }, i ? "" : "Written down. The owner sees it in My rentals.", "bk-when"))) return;
        close(); redraw();
      }, "It was sent");
    }
    function csv() {
      var month = ui.month, rows = stays().filter(function (s) { return s.kind === "guest" && s.status === "booked" && B.monthOf(s.check_out) === month; }).sort(function (a, b) { return a.check_out < b.check_out ? -1 : 1; });
      app.csv("bookings-" + month + ".csv", [["Unit", "Guest", "From", "Arrives", "Leaves", "Nights", "Guest paid", "App kept", "VAT on that", "Tax withheld", "Paid out", "Cleaning", "Your fee", "For the owner", "Money came in", "Sent to the owner", "Reference"]].concat(rows.map(function (s) {
        var m = B.money(s) || {}; return [unitName(s.unit_id), B.who(s), B.appName(s.source), s.check_in, s.check_out, B.nights(s.check_in, s.check_out), m.gross, m.cut, m.vat, m.withheld, m.payout, m.clean, m.fee, m.owner, s.payout_on, s.owner_paid_on, s.owner_paid_ref];
      })));
    }

    /* ---------------- taps ---------------- */
    function open(id, from) { var s = st(); s.bkTab = "guests"; s.bkPick = id; ui.back = from || ""; ui.at = 0; ui.q = ""; redraw(); root.scrollTo(0, 0); }
    function step(n) { ui.from = B.addDays(ui.from || today(), n); swap(); }
    /* The calendar and the money pages redraw in place, so the page does not jump. */
    function swap() { var top = root.scrollY; app.render(); root.scrollTo(0, top); }
    function by(id) { return stays().filter(function (s) { return s.id === id; })[0]; }
    async function click(e) {
      var t = e.target.closest && e.target.closest("button, [data-bk-night]"); if (!t || !t.attributes || t.closest("#bk-modal")) return;
      function a(n) { return t.hasAttribute("data-bk-" + n) ? t.getAttribute("data-bk-" + n) : null; }
      var v;
      if ((v = a("tab")) !== null) { st().bkTab = v; st().bkPick = ""; ui.back = ""; ui.q = ""; redraw(); var on = $('[data-bk-tab="' + v + '"]'); if (on) on.focus({ preventScroll: true }); }
      else if ((v = a("open")) !== null) open(v, tab());
      else if ((v = a("unit")) !== null) { st().bkTab = "apps"; redraw(); var c = document.getElementById("bk-unit-" + v); if (c) c.scrollIntoView({ block: "center" }); }
      else if ((v = a("night")) !== null) { var b = v.split("|"); stayForm("", { unit_id: b[0], check_in: b[1], check_out: B.addDays(b[1], 1) }); }
      else if (a("add") !== null) stayForm("", {});
      else if (a("hold") !== null) stayForm("", { kind: "hold" });
      else if (a("setup") !== null) setForm("");
      else if ((v = a("set")) !== null) setForm(v);
      else if ((v = a("connect")) !== null) connectForm(v);
      else if ((v = a("link")) !== null) linkForm(v);
      else if ((v = a("invite")) !== null) inviteForm(v);
      else if ((v = a("sent")) !== null) sentForm(v);
      else if ((v = a("move")) !== null) { step(Number(v) * days()); var again = $('[data-bk-move="' + v + '"]'); if (again) again.focus({ preventScroll: true }); }
      else if (a("now") !== null) { ui.from = today(); swap(); }
      else if ((v = a("month")) !== null) { ui.month = B.monthEdge(ui.month, Number(v)); swap(); var m = $('[data-bk-month="' + v + '"]'); if (m) m.focus({ preventScroll: true }); }
      else if (a("thismonth") !== null) { ui.month = B.monthOf(today()); swap(); }
      else if (a("csv") !== null) csv();
      else if ((v = a("row")) !== null) { st().bkPick = v; ui.back = ""; ui.at = root.scrollY; app.pick("#bk-list", "bookings", function () { return listHTML(); }); }
      else if ((v = a("more")) !== null) { ui.more[v] = true; app.swap("#bk-list", "bookings", listHTML()); }
      else if (a("back") !== null) { var to = ui.back; ui.back = ""; st().bkPick = ""; if (to && to !== "guests") st().bkTab = to; redraw(); root.scrollTo(0, to ? 0 : ui.at || 0); }
      else if ((v = a("edit")) !== null) stayForm(v);
      else if ((v = a("money")) !== null) { if (tab() === "guests") st().bkPick = v; moneyForm(v); }
      else if ((v = a("received")) !== null) { st().bkPick = v; if (await change(t, "stay_money", { p_ids: [v], p_step: "received", p_on: today(), p_ref: null }, "The money is in")) redraw(); }
      else if ((v = a("unmark")) !== null) { v = await change(t, "stay_money", { p_ids: [pickedId()], p_step: v, p_on: null, p_ref: null }, "Taken back"); if (v) redraw(); }
      else if ((v = a("send")) !== null) { var s = by(v), u = unitRec(s.unit_id), o = u && app.ownerOf(u.property_id); st().bkPick = v; sendForm([s], o ? o.name : "the owner"); }
      else if ((v = a("sendall")) !== null) { var list = B.monthSum(stays(), ui.month).toSend.filter(function (x) { var u = unitRec(x.unit_id), o = u && app.ownerOf(u.property_id); return (o ? o.id : "") === v; }), who = list.length && unitRec(list[0].unit_id) && app.ownerOf(unitRec(list[0].unit_id).property_id); sendForm(list, who ? who.name : "the owner"); }
      else if ((v = a("clean")) !== null) { var id = pickedId(); st().bkPick = id; ticking++; if (await change(t, "stay_clean", { p_id: id, p_done: v === "1", p_list: ticks(), p_note: val("bk-clean-note") }, v === "1" ? "Marked as clean" : "Marked as not clean")) redraw(); }
      else if ((v = a("drop")) !== null) {
        var x = by(v), hold = x.kind === "hold", apps = !!x.ext_uid, name = B.appName(x.source);
        if (!hold && !await app.confirm({ title: apps ? "Leave this one out?" : "Cancel this booking?", message: apps ? "Its nights open again in our calendar. The booking in " + name + " is not cancelled. Do this when the same guest is here twice." : B.who(x) + ", " + B.span(x) + ". Its nights open again on every app.", confirmLabel: apps ? "Leave it out" : "Cancel the booking", cancelLabel: "Keep it", danger: true })) return;
        if (await change(t, "stay_cancel", { p_id: v }, hold ? "Those nights are open again" : apps ? "Left out" : "Cancelled")) { st().bkPick = v; redraw(); }
      }
      else if ((v = a("restore")) !== null) { st().bkPick = v; if (await change(t, "stay_restore", { p_id: v }, "It is back")) redraw(); }
    }
    function listHTML() { var el = document.createElement("div"); el.innerHTML = guestsHTML(); return el.querySelector("#bk-list").innerHTML; }
    function pickedId() { var on = $("#bk-list .office-row.on [data-bk-row]"); return st().bkPick || (on ? on.getAttribute("data-bk-row") : ""); }
    function ticks() { return Array.prototype.map.call(document.querySelectorAll("[data-bk-tick]:checked"), function (x) { return x.getAttribute("data-bk-tick"); }); }
    var ticking = 0;
    function bind() {
      if (bound) return; bound = true;
      document.addEventListener("click", function (e) { if (st().view === "bookings") click(e); });
      document.addEventListener("input", function (e) { if (e.target.id === "bk-search") { ui.q = e.target.value; app.swap("#bk-list", "bookings", listHTML()); } });
      document.addEventListener("change", function (e) {
        if (e.target.id === "bk-date" && e.target.value) { ui.from = e.target.value; swap(); }
        // Each tick and the note are kept as they are made, so a phone that locks loses nothing.
        if (st().view === "bookings" && (e.target.hasAttribute && e.target.hasAttribute("data-bk-tick") || e.target.id === "bk-clean-note")) {
          var id = pickedId(), s = by(id), list = ticks(), note = val("bk-clean-note"), mine = ++ticking;
          if (!s) return;
          s.clean_list = list; s.clean_note = note;
          setTimeout(async function () { if (mine !== ticking) return; var r = await ask("stay_clean", { p_id: id, p_done: !!s.cleaned_at, p_list: list, p_note: note }); if (r.error) app.toast(trouble(r.error), "err"); else if (!app.real()) app.save(); }, 500);
        }
      });
      root.matchMedia("(max-width: 760px)").addEventListener("change", function () { if (st().view === "bookings" && tab() === "cal" && !app.inUse()) app.render(); });
    }

    /* ---------------- for the other pages ---------------- */
    /* What Today should say about bookings. More than three of a kind become one line. */
    function tasks() {
      var out = [], t = today(), d = records(); if (d.off || d.late) return out;
      var clash = clashes(), seen = clashMap(clash);
      function put(kind, level, list, one, many) { if (list.length > 3) out.push(Object.assign({ kind: kind, level: level, open: ["bookings", kind === "app" ? "apps" : kind === "clash" ? "cal" : "guests"] }, many(list.length))); else list.forEach(function (x) { out.push(Object.assign({ kind: kind, level: level }, one(x))); }); }
      put("clash", "late", clash, function (c) { return { title: c.same ? "Check two bookings with the same dates" : c.lease ? "A guest and a tenant have the same nights" : "Two bookings on the same nights", detail: unitName(c.unit_id) + ". " + B.span(c.a), open: ["bookings", "guests", c.b && c.b.created_at > c.a.created_at ? c.b.id : c.a.id] }; }, function (n) { return { title: n + " double bookings to solve", detail: "Open the calendar" }; });
      put("app", "late", d.links.filter(function (l) { return l.state === "failing" && l.fail_count >= 3 || l.state === "empty"; }), function (l) { return { title: l.state === "empty" ? B.appName(l.source) + " shows no bookings any more" : "We cannot read " + B.appName(l.source), detail: unitName(l.unit_id), open: ["bookings", "apps"] }; }, function (n) { return { title: n + " app calendars need a look", detail: "New bookings there do not come in" }; });
      var mine = stays().filter(function (s) { return s.kind === "guest" && s.status === "booked" && !seen[s.id]; });
      put("arrive", "today", mine.filter(function (s) { return s.check_in === t; }), function (s) { var u = setup(s.unit_id); return { title: B.who(s) + " arrives", detail: unitName(s.unit_id), when: u && u.arrive ? "From " + B.clock(u.arrive) : "Today", phone: s.guest_phone || "", open: ["bookings", "guests", s.id] }; }, function (n) { return { title: n + " guests arrive", detail: "See who and where", when: "Today" }; });
      put("clean", "today", mine.filter(function (s) { return B.needsClean(s, t); }), function (s) { return { title: "Clean " + unitName(s.unit_id), detail: s.check_out === t ? "The guest leaves today" : "The guest left " + B.dayWords(s.check_out), open: ["bookings", "guests", s.id] }; }, function (n) { return { title: n + " units to clean", detail: "See which ones" }; });
      var last = B.monthSum(stays(), B.monthEdge(B.monthOf(t), -1)), owed = last.toSend.reduce(function (a, s) { return a + Math.max(0, ownersShare(s)); }, 0);
      if (owed > 0) out.push({ kind: "share", level: "soon", title: "Send the owners their share", detail: say(owed) + " for " + B.monthName(B.monthEdge(B.monthOf(t), -1)), open: ["bookings", "money", B.monthEdge(B.monthOf(t), -1)] });
      return out;
    }
    /* One unit, for the Units list: null when it is not rented by the night. */
    function home(id) {
      var set = setup(id); if (!set && app.me() && app.me().role !== "owner") return null;
      var t = today(), now = B.tonight(stays(), id, t), next = stays().filter(function (s) { return s.unit_id === id && s.status === "booked" && s.kind === "guest" && s.check_in > t; }).sort(function (a, b) { return a.check_in < b.check_in ? -1 : 1; })[0];
      if (!set && !now && !next) return null;
      return { price: set && B.has(set.price) ? B.num(set.price) : null, guest: now && now.kind === "guest" ? now : null, closed: !!now && now.kind === "hold", next: next || null, until: now ? B.dayWords(now.check_out) : "", nextOn: next ? B.dayWords(next.check_in) : "" };
    }
    /* Money of these units: what was paid out by the apps and guests, and what cleaning and the manager's fee took. Counted on the day it came in. */
    function moneyFor(ids) {
      var o = { in: 0, clean: 0, fee: 0, sent: 0, rows: [] };
      stays().forEach(function (s) {
        var m = s.kind === "guest" && s.status === "booked" && s.payout_on && ids.indexOf(s.unit_id) >= 0 ? B.money(s) : null; if (!m) return;
        o.in += m.payout; o.clean += m.clean; o.fee += m.fee; if (s.owner_paid_on) o.sent += m.owner; o.rows.push({ s: s, m: m, on: s.payout_on });
      });
      return o;
    }
    /* Why a lease cannot start: nights that guests or our own closing already hold. */
    function inLease(unit, from, to) { return B.takenBy(stays().filter(function (s) { return s.check_out > today(); }), [], unit, from, to || "9999-12-31"); }
    function guestsOf(ids) { return stays().filter(function (s) { return s.kind === "guest" && s.status === "booked" && ids.indexOf(s.unit_id) >= 0; }); }
    /* The owner's page: nights and money, never who the guest is. */
    function ownerRows(list) {
      var t = today();
      return list.slice().sort(function (a, b) { return a.check_in < b.check_in ? 1 : -1; }).map(function (s) {
        var m = B.money(s);
        return { title: B.appName(s.source) + ", " + B.dayWords(s.check_in, t).replace(/^Today, /, "") + " to " + B.dayWords(s.check_out), side: m ? say(m.owner) : "", sub: [unitName(s.unit_id), B.plural(B.nights(s.check_in, s.check_out), "night"), m ? "guest paid " + say(m.gross) : ""].filter(Boolean).join(", "), flag: s.owner_paid_on ? "Sent to you " + B.dayWords(s.owner_paid_on) + (s.owner_paid_ref ? ", reference " + s.owner_paid_ref : "") : s.check_out > t ? (s.check_in <= t ? "Staying now" : "Coming") : m ? "Not sent yet" : "The amount is being checked" };
      });
    }
    function go(part, id) { var s = st(); s.bkTab = part || "cal"; s.bkPick = part === "guests" ? id || "" : ""; if (part === "money" && id) ui.month = id; ui.back = ""; ui.q = ""; ui.from = today(); }
    /* For the search box: guests of the last year with their unit and dates. */
    function found() { return stays().filter(function (s) { return s.kind === "guest" && s.status === "booked" && (s.guest_name || s.ext_ref); }).map(function (s) { return { id: s.id, title: B.who(s), sub: unitName(s.unit_id) + ", " + B.dayWords(s.check_in) + " to " + B.dayWords(s.check_out), more: [B.appName(s.source), s.ext_ref].join(" "), phone: s.guest_phone || "" }; }); }

    return { load: load, render: render, bind: bind, tasks: tasks, home: home, moneyFor: moneyFor, inLease: inLease, guestsOf: guestsOf, go: go, found: found, ownerRows: ownerRows, nightly: nightly, unitName: unitName, stayWords: function (s) { return B.appName(s.source) + ", " + B.span(s); }, add: function () { stayForm("", {}); }, after: function (day) { return day ? B.addDays(day, 1) : ""; } };
  };
})(window);
