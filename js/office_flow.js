/* Who has a customer, and what happens next (2026-12-31): the office manages brokers, each broker manages their own
 * agents, and a customer who writes on the website goes to the broker who handles the listing.
 *
 * The database decides where a customer goes and who may move them (supabase/migrations/0033_lead_flow.sql). This file
 * says it in words: the box on a customer, the rows on Today, the Brokers page of the office, the My team page of a
 * broker, and who handles a listing. Before that migration is applied nothing here shows and the app works as before.
 *
 * The first half is plain rules (Node gets them for the test); page(app) draws and answers taps. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ESREALTY_FLOW = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var ZONE = "Asia/Manila", OVER = ["closed", "lost"], CLOCKED = ["sent", "accepted", "given"];
  /* Why somebody sends a customer back. The words the next person reads are the database's (lead_return). */
  var REASONS = [["area", "Not my town or kind of property"], ["busy", "I cannot take them now"], ["listing", "The listing is not mine or is gone"], ["not_real", "Not a real customer"], ["other", "Something else"]];
  var LIMITS = [["accept_hours", "Hours a broker has to accept", 0.25, 48], ["call_hours", "Hours to make the first call", 0.25, 48], ["open", "The day starts at (hour, 0 to 23)", 0, 23], ["close", "The day ends at (hour, 1 to 24)", 1, 24], ["quiet_days", "Days without a step before the broker is asked", 1, 60]];
  var DEFAULTS = { accept_hours: 2, call_hours: 2, open: 8, close: 18, quiet_days: 7 };

  function plural(n, one, many) { return n + " " + (n === 1 ? one : many || one + "s"); }
  function some(n, one) { return Number(n) ? plural(Number(n), one) : "No " + one + "s"; }
  function first(name) { return String(name || "").trim().split(/\s+/)[0] || "They"; }
  function dayOf(d) { return new Date(d.getTime() + 8 * 3600000).toISOString().slice(0, 10); }
  /* "4:10 PM", "9:00 AM tomorrow", "9:00 AM on Jan 4", in Philippine time whatever clock the phone is on. */
  function clock(iso, now) {
    var d = new Date(iso), n = now || new Date();
    if (!iso || isNaN(d)) return "";
    var t = d.toLocaleTimeString("en-US", { timeZone: ZONE, hour: "numeric", minute: "2-digit" }), days = Math.round((Date.parse(dayOf(d)) - Date.parse(dayOf(n))) / 86400000);
    return days === 0 ? t : days === 1 ? t + " tomorrow" : days === -1 ? t + " yesterday" : t + " on " + d.toLocaleDateString("en-US", { timeZone: ZONE, month: "short", day: "numeric" });
  }
  function past(l, now) { return !!l.lateAt || (!!l.dueAt && new Date(l.dueAt) <= (now || new Date())); }
  function isOver(l) { return OVER.indexOf(l.status) >= 0; }
  /* The last time the office got this customer back, in the words of the database's own note on the customer. */
  function sentBack(l) {
    var a = (l.activity || []).filter(function (x) { return x && /^(Sent to |Given to |Assigned to |Taken |Accepted )| (sent|gave) them back/.test(String(x.text || "")); }).pop();
    return a && / (sent|gave) them back/.test(a.text) ? stop(a.text) : "";
  }
  function stop(t) { return String(t || "").trim().replace(/([^.!?])$/, "$1."); }

  /* The database's reason, said to the person who has them. Anything else is a note somebody typed for them. */
  function whyYou(t) {
    t = String(t || "").trim().replace(/\.$/, "");
    if (!t) return "";
    if (/^They handle the listing$/i.test(t)) return "You handle the listing they ask about.";
    if (/with them already$/i.test(t)) return "They are your customer from before.";
    if (/^Lead sharing, town rule$/i.test(t)) return "You take customers from their town.";
    if (/^Lead sharing/i.test(t)) return "It is your turn for a new customer.";
    if (/^From the page of /i.test(t)) return "They came " + t.charAt(0).toLowerCase() + t.slice(1) + ".";
    return "Note: " + t + ".";
  }

  /* Only what somebody typed: the standard reasons are for the broker who still has to say yes. */
  function typed(t) { t = whyYou(t); return /^Note: /.test(t) ? t : ""; }

  /* Where one customer is, for the person looking. me: {id, role}. Answers
   *   kind   what this person should do: "place" (choose a broker), "slow" (a broker is late), "accept", "call",
   *          "chase" (an agent is late), or "" when somebody else has the next step
   *   need   it counts as "needs you"
   *   late   past the time limit
   *   flag   the short line under the name in a list
   *   title, text   the box on the customer */
  function where(l, me, now) {
    if (!l || isOver(l)) return null;
    // The first step ends the clock; the database writes the same down when the customer is saved.
    var flow = (l.flow === "accepted" || l.flow === "given") && (l.status || "new") !== "new" ? "working" : l.flow;
    var who = first(l.name) === "They" ? "this customer" : first(l.name), has = l.assignedTo || "", mine = !!me.id && l.assignedToId === me.id, late = CLOCKED.indexOf(flow) >= 0 && past(l, now);
    var by = l.dueAt ? clock(l.dueAt, now) : "", box = function (o) { return Object.assign({ kind: "", need: false, late: late, flag: "", title: "", text: "", who: who }, o); };
    if (me.role === "super-admin") {
      // An older one the office started on itself (a call made, a date set) keeps the usual next step.
      if (flow === "office" || (!flow && !l.brokerId && !l.assignedToId && !has && (l.status || "new") === "new" && !l.nextFollowUp)) {
        var back = sentBack(l), old = !flow;
        return box({ kind: "place", need: true, back: !!back, old: old, late: false, flag: back ? "Sent back to you" : "No broker yet",
          title: back ? "Send " + who + " to another broker" : "Send " + who + " to a broker",
          text: stop(back || l.flowWhy || "Nobody handles them yet") + (l.sentAt ? " Waiting since " + clock(l.sentAt, now) + "." : "") });
      }
      if (mine) return null;
      if (flow === "sent") return box(late ? { kind: "slow", need: true, flag: has + " has not accepted", title: has + " has not accepted " + who + " yet", text: (by ? "They had until " + by + ". " : "") + "Call them, or send " + who + " to another broker." }
        : { flag: has + " has until " + by, title: "Waiting for " + has, text: "They have until " + by + " to accept. You are told if they do not." });
      if (flow === "accepted" || flow === "given") return box({ late: late, flag: late ? has + " has not called yet" : "With " + has, title: "With " + has, text: late ? "The first call was due " + by + ". " + (flow === "given" ? "Their broker was told." : "They were reminded.") : "They call " + who + " before " + by + "." });
      if (l.brokerId || l.assignedToId) return box({ late: false, flag: "With " + (has || "their broker"), title: "With " + (has || "their broker"), text: "They work with " + who + ". You only step in when you want to." });
      return null;
    }
    if (flow === "sent" && (mine || l.brokerId === me.id)) return box({ kind: "accept", need: true, flag: late ? "Accept now, it was due " + by : "Accept before " + by,
      title: late ? "Accept " + who + " now" : "Accept " + who + " before " + by, text: (late ? "It was due " + by + " and our office was told. You can still take them." : "After that our office is told and may send them to another broker.") + " " + whyYou(l.flowWhy) });
    if (flow === "accepted" && mine) return box({ kind: "call", need: true, flag: late ? "Call now, it was due " + by : "Call before " + by, title: late ? "Call " + who + " now" : "Call " + who + " before " + by, text: [sentBack(l), "Then press I have called."].filter(Boolean).join(" ") });
    if (flow === "given" && mine) return box({ kind: "call", need: true, flag: late ? "Call now, it was due " + by : "Call before " + by, title: late ? "Call " + who + " now" : "Call " + who + " before " + by, text: [typed(l.flowWhy), late ? "Your broker was told." : "", "Then press I have called."].filter(Boolean).join(" ") });
    if (flow === "given" && me.role === "broker") return box(late ? { kind: "chase", need: true, flag: has + " has not called", title: has + " has not called " + who + " yet", text: "It was due " + by + ". Call " + who + " yourself, or give them to another agent." }
      : { flag: "With " + has + ", call before " + by, title: "With " + has, text: "They call " + who + " before " + by + ". You are told if they do not." });
    if (me.role === "broker" && has && !mine) return box({ late: false, flag: "With " + has, title: "With " + has, text: "" });
    return null;
  }

  /* The rows on Today. x: {leads, state, now, name(l), about(l), phone(l)}. The old customers without a broker and the
   * listings without one are one row each: they are work for once, not for every day. */
  function tasks(x) {
    var out = [], s = x.state || {}, me = x.me, old = [], now = x.now || new Date();
    (x.leads || []).forEach(function (l) {
      var w = where(l, me, now); if (!w || !w.need) return;
      if (w.kind === "place" && w.old) { old.push(l); return; }
      out.push({ kind: { place: w.back ? "back" : "place", slow: "slow", accept: "accept", call: "callnow", chase: "chase" }[w.kind], level: w.late ? "late" : "today", title: w.title,
        detail: w.kind === "place" ? w.text : [x.about ? x.about(l) : "", w.kind === "slow" || w.kind === "chase" ? "" : w.kind === "accept" ? "new customer from the website" : ""].filter(Boolean).join(", "),
        when: w.kind === "place" ? "" : w.late ? "Was due " + clock(l.dueAt, now) : "Before " + clock(l.dueAt, now), order: Date.parse(l.dueAt || l.sentAt || "") || 0, open: ["lead", l.id], phone: w.kind === "slow" || w.kind === "place" ? "" : x.phone ? x.phone(l) : "", lead: l.id });
    });
    if (me.role === "super-admin") {
      if (old.length) out.push({ kind: "oldies", level: "today", title: "Send " + plural(old.length, "older customer") + " to a broker", detail: "They wrote before every customer had a broker", open: ["flow", "old"] });
      var loose = (s.loose || []).filter(function (l) { return l.published; });
      if (loose.length) out.push({ kind: "loose", level: "today", title: "Choose who handles " + (loose.length === 1 ? loose[0].title || "one listing" : loose.length + " listings"), detail: "Until then, questions about " + (loose.length === 1 ? "it" : "them") + " wait for you", open: ["flow", "loose"] });
      if (s.brokers && !s.brokers.length) out.push({ kind: "nobroker", level: "today", title: "Let in your first broker", detail: "Until then every customer waits for you", open: ["people", "pending"] });
    }
    if (me.role === "broker") {
      (s.asks || []).forEach(function (a) { out.push({ kind: "join", level: "today", title: "Does " + a.name + " work with you?", detail: "They asked to join your team", open: ["page", "team"], phone: a.phone || "" }); });
      (s.drafts || []).forEach(function (d) { out.push({ kind: "draft", level: "today", title: "Look at " + (d.title || "a listing") + " and publish it", detail: "From " + d.by, open: ["listing", d.id] }); });
    }
    if (me.role === "agent" && s.role === "agent" && !s.broker) out.push(s.ask && !s.ask.answered ? { kind: "join", level: "soon", title: "Waiting for " + s.ask.name, detail: "They have to say that you work with them", open: ["flow", "broker"] }
      : { kind: "join", level: "today", title: "Choose the broker you work with", detail: "You get no customers from the website until a broker takes you in", open: ["flow", "broker"] });
    return out;
  }
  /* Minutes in office hours, in words. */
  function speed(m) { m = Number(m); return m < 1 ? "Under a minute" : m < 60 ? plural(Math.round(m), "minute") : plural(m < 600 ? Math.round(m / 6) / 10 : Math.round(m / 60), "hour"); }
  /* The line of one broker or agent in a list. */
  function boardFlag(b, day, today) {
    if (b.late) return { text: plural(b.late, "customer") + " waiting too long", late: true };
    if (b.away_until) return { text: "Away until " + day(b.away_until), late: false };
    if (b.licence_until && b.licence_until < today) return { text: "Licence ran out", late: true };
    if (b.waiting) return { text: plural(b.waiting, "customer") + " waiting for a call", late: false };
    return { text: "", late: false };
  }
  function limitsProblem(v) {
    for (var i = 0; i < LIMITS.length; i++) { var x = LIMITS[i], n = Number(v[x[0]]); if (v[x[0]] === "" || !isFinite(n) || n < x[2] || n > x[3]) return { key: x[0], text: "Type a number from " + x[2] + " to " + x[3] + "." }; }
    return Number(v.close) <= Number(v.open) ? { key: "close", text: "The day has to end after it starts." } : null;
  }

  /* ---------------- the pages ---------------- */
  function page(app) {
    var data = { of: "", s: null, off: false, error: "" }, board = { of: "", rows: null, days: 30, busy: false, error: "" }, past_ = {}, bound = false, going = {};
    var esc = app.esc, icon = app.icon;
    function $(s, at) { return (at || document).querySelector(s); }
    function me() { var u = app.me() || {}; return { id: String(u.id || ""), role: u.role || "", name: u.name || "" }; }
    function who() { var m = me(); return m.role ? (m.id || "demo") + "|" + m.role : ""; }
    function missing(e) { return /does not exist|schema cache|PGRST20|could not find|42883/i.test(String((e && ((e.code || "") + " " + (e.message || e))) || "")); }
    function say(e) { return esc(app.friendly(String((e && e.message) || e))); }
    /* The database knows these rules and answered for this person. */
    function on() { return data.of === who() && !!data.s && !!data.s.role; }
    function st() { return on() ? data.s : {}; }
    function office() { return me().role === "super-admin"; }
    function brokers(but) { return (st().brokers || []).filter(function (b) { return b.id !== but; }); }
    function team() { return st().team || []; }
    function lead(id) { return app.leads().filter(function (l) { return l.id === id; })[0] || null; }

    async function load() {
      if (["super-admin", "broker", "agent"].indexOf(me().role) < 0) return true;
      var mine = who();
      try {
        var got = await app.call("lead_flow_state");
        if (who() === mine) data = { of: mine, s: got || {}, off: false, error: "" };
      } catch (e) {
        if (who() !== mine) return true;
        if (missing(e)) { data = { of: mine, s: null, off: true, error: "" }; return true; } // before migration 0033
        data.error = String((e && e.message) || e); throw e;
      }
      return true;
    }
    async function again(boardToo) {
      try { await load(); } catch (e) { /* what was there stays */ }
      if (boardToo) { board.of = ""; }
      app.render({ keepScroll: true });
    }
    async function act(fn, args, said, after) {
      if (going[fn]) return null;
      going[fn] = true;
      try { var got = await app.call(fn, args); if (said) app.toast(esc(typeof said === "function" ? said(got) : said)); if (after) await after(got); return got == null ? true : got; }
      catch (e) { app.toast("Not done: " + say(e), "err"); return null; }
      finally { going[fn] = false; }
    }

    /* ---------- a window with a choice in it ---------- */
    function ask(o) {
      return new Promise(function (resolve) {
        var back = document.activeElement, ov = document.createElement("div");
        ov.className = "modal-overlay"; ov.id = "fl-modal";
        ov.innerHTML = '<div class="modal-card flow-form" role="dialog" aria-modal="true" aria-labelledby="fl-title"><div class="modal-head"><h3 id="fl-title">' + esc(o.title) + '</h3><button class="icon-btn" data-fl-cancel aria-label="Close">&times;</button></div>' +
          '<div class="modal-body">' + o.body + '<p class="lc-error" role="alert" data-fl-error></p></div><div class="modal-foot"><button class="btn btn-ghost" data-fl-cancel>' + esc(o.no || "Cancel") + '</button><button class="btn btn-primary" data-fl-ok>' + esc(o.yes) + "</button></div></div>";
        document.body.appendChild(ov);
        function done(v) { document.removeEventListener("keydown", key, true); ov.remove(); try { if (back && document.contains(back)) back.focus({ preventScroll: true }); } catch (e) { /* gone */ } resolve(v); }
        function key(e) { if (e.key === "Escape") { e.stopPropagation(); done(null); } }
        document.addEventListener("keydown", key, true);
        ov.addEventListener("click", async function (e) {
          if (e.target === ov || e.target.closest("[data-fl-cancel]")) { done(null); return; }
          var ok = e.target.closest("[data-fl-ok]"); if (!ok) return;
          var err = $("[data-fl-error]", ov), v;
          err.textContent = "";
          try { v = o.read(ov); } catch (x) { err.textContent = x.message; if (x.at && $(x.at, ov)) $(x.at, ov).focus(); return; }
          ok.disabled = true;
          try { done(await o.send(v)); } catch (x) { ok.disabled = false; err.textContent = app.friendly(String((x && x.message) || x)); }
        });
        if (o.ready) o.ready(ov);
        var f = $(o.focus || ".modal-body .input, .modal-body input", ov); if (f) f.focus();
      });
    }
    function wrong(text, at) { var e = new Error(text); e.at = at; return e; }
    function options(list, chosen, none) { return (none ? '<option value="">' + esc(none) + "</option>" : "") + list.map(function (b) { return '<option value="' + esc(b.id) + '"' + (b.id === chosen ? " selected" : "") + ">" + esc(b.name + (b.away_until ? " (away until " + app.day(b.away_until) + ")" : b.note ? " (" + b.note + ")" : "")) + "</option>"; }).join(""); }
    function noteField(hint) { return '<div class="field"><label for="fl-note">Note for them, if any</label><input class="input" id="fl-note" maxlength="250" autocomplete="off" placeholder="' + esc(hint) + '"></div>'; }

    /* ---------- moving a customer ---------- */
    function put(row) { app.putLead(row); }
    async function send(id) {
      var l = lead(id); if (!l) return;
      var list = office() ? brokers(l.brokerId) : team().filter(function (a) { return a.id !== l.assignedToId; });
      if (!list.length) { app.toast(office() ? (brokers().length ? "There is no other broker yet. Let one in under Office, People." : "No broker can sign in yet. Let one in under Office, People.") : "Nobody works under you yet. Ask an agent to join on the My team page.", "info"); return; }
      var name = l.name || "this customer", pick = l.firstChoice && list.some(function (a) { return a.id === l.firstChoice; }) ? l.firstChoice : list.length === 1 ? list[0].id : "";
      await ask({ title: office() ? "Send " + name + " to a broker" : "Give " + name + " to an agent", yes: office() ? "Send them" : "Give them", focus: "#fl-to",
        body: "<p>" + esc(office() ? "The broker is told right away and accepts them, or sends them back to you." : "They are told right away and get " + hours("call_hours") + " to call. You still see everything.") + '</p><div class="field"><label for="fl-to">' + (office() ? "Broker" : "Agent") + '</label><select class="input" id="fl-to">' +
          options(list.map(function (a) { return a.id === l.firstChoice ? Object.assign({}, a, { note: "it came from their page or listing" }) : a; }), pick, "Choose") + "</select></div>" + noteField(office() ? "e.g. They want to see the house this Saturday" : "e.g. Call in the morning"),
        read: function (ov) { var to = $("#fl-to", ov).value; if (!to) throw wrong(office() ? "Choose a broker first." : "Choose an agent first.", "#fl-to"); return { p_lead: l.id, p_to: to, p_note: $("#fl-note", ov).value.trim() }; },
        send: async function (v) { var row = await app.call("lead_send", v); put(row); app.toast(esc(name + " is with " + (list.filter(function (a) { return a.id === v.p_to; })[0] || {}).name + " now.")); app.redraw(); return true; } });
    }
    async function take(id, call) {
      var row = await act("lead_accept", { p_lead: id }, function () { return "They are yours. Call them now."; });
      if (!row) { again(); return; }
      put(row); app.redraw();
      var l = lead(id), tel = call && l ? app.tel(l) : ""; if (tel) location.href = "tel:" + tel;
    }
    async function mineNow(id) {
      var row = await act("lead_send", { p_lead: id, p_to: me().id, p_note: "" }, office() ? "This customer is yours now. No broker is asked." : "They are back with you.");
      if (row) { put(row); app.redraw(); } else again();
    }
    async function giveBack(id) {
      var l = lead(id); if (!l) return;
      var name = l.name || "this customer", up = me().role === "agent" && st().broker, to = up ? st().broker.name : "our office";
      await ask({ title: "Send " + name + " back?", yes: "Send them back", focus: 'input[name="fl-why"]',
        body: "<p>" + esc("They go back to " + to + " with your reason, so somebody else can help them.") + '</p><fieldset class="flow-why"><legend>Why?</legend>' + REASONS.map(function (r) { return '<label class="site-check"><input type="radio" name="fl-why" value="' + r[0] + '"> <span>' + esc(r[1]) + (r[0] === "not_real" ? ' <span class="dim">(they are marked as lost and stay with you)</span>' : "") + "</span></label>"; }).join("") + "</fieldset>" +
          '<div class="field"><label for="fl-note">In a few words</label><input class="input" id="fl-note" maxlength="250" autocomplete="off"></div>',
        read: function (ov) {
          var r = $('input[name="fl-why"]:checked', ov), n = $("#fl-note", ov).value.trim();
          if (!r) throw wrong("Choose a reason first.", 'input[name="fl-why"]');
          if (r.value === "other" && !n) throw wrong("Write the reason in a few words.", "#fl-note");
          return { p_lead: l.id, p_reason: r.value, p_note: n };
        },
        send: async function (v) {
          var row = await app.call("lead_return", v);
          if (v.p_reason === "not_real") put(row); else app.dropLead(l.id, row);
          app.toast(esc(v.p_reason === "not_real" ? name + " is marked as not a real customer." : name + " is back with " + to + ".")); app.redraw(); return true;
        } });
    }
    /* Many at once. ids: which customers are ticked at the start. */
    async function sendMany(ids) {
      var m = me(), list = office() ? brokers() : team(), rows = app.leads().filter(function (l) { return ids.indexOf(l.id) >= 0; });
      if (!rows.length) { app.toast("Everybody has a broker now."); return false; }
      if (rows.length === 1) return send(rows[0].id);
      if (!list.length) { app.toast(office() ? "No broker can sign in yet. Let one in under Office, People." : "Nobody works under you yet.", "info"); return false; }
      return ask({ title: "Send " + plural(rows.length, "customer") + (office() ? " to a broker" : " to an agent"), yes: "Send the ticked ones", focus: "#fl-to",
        body: "<p>" + esc((office() ? "The broker" : "The agent") + " gets one alert for all of them, and a full day to start. Untick the ones that go to somebody else, then come back for them.") + '</p><div class="field"><label for="fl-to">' + (office() ? "Broker" : "Agent") + '</label><select class="input" id="fl-to">' + options(list, list.length === 1 ? list[0].id : "", "Choose") + "</select></div>" + ticks(rows.map(function (l) { return [l.id, l.name || "No name yet", app.about(l)]; })) + noteField("e.g. Please start with the newest"),
        ready: tickAll,
        read: function (ov) { var to = $("#fl-to", ov).value, got = ticked(ov); if (!to) throw wrong(office() ? "Choose a broker first." : "Choose an agent first.", "#fl-to"); if (!got.length) throw wrong("Tick at least one customer."); return { p_leads: got, p_to: to, p_note: $("#fl-note", ov).value.trim() }; },
        send: async function (v) { var got = await app.call("lead_send_many", v); (got || []).forEach(put); app.toast(esc(plural(v.p_leads.length, "customer is", "customers are") + " with " + (v.p_to === m.id ? "you" : (list.filter(function (b) { return b.id === v.p_to; })[0] || {}).name) + " now.")); app.redraw(); return true; } });
    }
    function ticks(rows) {
      return (rows.length > 1 ? '<label class="site-check flow-all"><input type="checkbox" data-fl-all checked> <b>All ' + rows.length + "</b></label>" : "") + '<div class="site-tick-list flow-ticks">' + rows.map(function (r) { return '<label class="site-check"><input type="checkbox" data-fl-one value="' + esc(r[0]) + '" checked> <span>' + esc(r[1]) + (r[2] ? ' <span class="dim">' + esc(r[2]) + "</span>" : "") + "</span></label>"; }).join("") + "</div>";
    }
    function ticked(ov) { return Array.prototype.map.call(ov.querySelectorAll("[data-fl-one]:checked"), function (x) { return x.value; }); }
    function tickAll(ov) {
      var all = $("[data-fl-all]", ov); if (!all) return;
      ov.addEventListener("change", function (e) {
        var each = ov.querySelectorAll("[data-fl-one]");
        if (e.target === all) each.forEach(function (x) { x.checked = all.checked; });
        else if (e.target.hasAttribute("data-fl-one")) all.checked = ticked(ov).length === each.length;
      });
    }
    function oldOnes() { return app.leads().filter(function (l) { var w = where(l, me()); return w && w.kind === "place" && w.old; }).map(function (l) { return l.id; }); }
    function hours(k) { var n = Number((st().cfg || DEFAULTS)[k]); return plural(n, "office hour"); }

    /* The box on top of a customer: whose turn it is, and the buttons for it. */
    function leadBox(l) {
      if (!on()) return "";
      var w = where(l, me()), id = esc(l.id), tel = app.tel(l);
      var b = function (attr, words, cls, ic) { return '<button type="button" class="btn ' + (cls || "btn-ghost") + '" ' + attr + '="' + id + '">' + (ic ? icon(ic, 16) + " " : "") + esc(words) + "</button>"; };
      var same = office() && st().same && st().same[l.id] ? '<p class="office-hint" data-flow-same>' + esc(st().same[l.id]) + "</p>" : "";
      if (!w) return same;
      var R = app.records(), btn = "", m = me(), mine = l.assignedToId === m.id;
      if (office()) {
        if (w.kind === "place") btn = b("data-flow-send", "Send to a broker", "btn-primary", "share") + b("data-flow-mine", "Keep this one myself");
        else btn = (w.kind === "slow" ? phoneOf(l.brokerId) : "") + b("data-flow-send", w.kind === "slow" ? "Send to another broker" : "Move to another broker", w.kind === "slow" ? "btn-primary" : "btn-ghost", "share");
      } else if (w.kind === "accept") btn = b(tel ? "data-flow-take-call" : "data-flow-take", tel ? "Accept and call" : "Accept", "btn-primary", tel ? "phone" : "check") + (team().length ? b("data-flow-send", "Give to an agent", "", "users") : "") + b("data-flow-back", "Send back");
      else if (w.kind === "call") btn = (tel ? '<a class="btn btn-primary" data-lead-contact="call" href="tel:' + esc(tel) + '">' + icon("phone", 16) + " Call now</a>" : "") + b("data-lead-advance", "I have called", tel ? "" : "btn-primary") + (m.role === "broker" && team().length ? b("data-flow-send", "Give to an agent", "", "users") : "") + b("data-flow-back", m.role === "agent" ? "Give them back" : "Send back");
      else if (m.role === "broker" && !mine) btn = b("data-flow-mine", "Take them myself", w.kind === "chase" ? "btn-primary" : "") + (team().length > 1 ? b("data-flow-send", "Give to another agent", "", "users") : "");
      return R.next({ title: w.title, text: w.text, late: w.late && w.need, label: w.kind ? "" : "Who has them" }, btn) + same;
    }
    function phoneOf(broker) { var r = brokers().filter(function (x) { return x.id === broker; })[0] || {}, t = String(r.phone || "").replace(/[^\d+]/g, ""); return t.length >= 7 ? '<a class="btn btn-ghost" href="tel:' + esc(t) + '">' + icon("phone", 16) + " Call " + esc(first(r.name)) + "</a>" : ""; }
    /* The box already says the next step, so the usual "Next step" stays away until the first call is made. */
    function quiet(l) { var w = on() ? where(l, me()) : null; return !!w && (w.kind === "accept" || w.kind === "call" || w.kind === "place" || (office() && l.brokerId && l.assignedToId !== me().id)); }
    /* Buttons for later: a customer who is being worked with can still change hands. */
    function moreButtons(l) {
      if (!on() || isOver(l)) return "";
      var w = where(l, me()), id = esc(l.id), m = me();
      if (w && (w.kind || (office() && w.title))) return "";
      if (m.role === "broker" && l.brokerId === m.id && l.assignedToId === m.id && l.flow !== "sent") return (team().length ? '<button type="button" class="btn btn-ghost" data-flow-send="' + id + '">' + icon("users", 15) + " Give to an agent</button>" : "") + (l.fromSite ? '<button type="button" class="btn btn-ghost" data-flow-back="' + id + '">Send back to the office</button>' : "");
      if (m.role === "agent" && l.assignedToId === m.id && st().broker) return '<button type="button" class="btn btn-ghost" data-flow-back="' + id + '">Give them back to ' + esc(first(st().broker.name)) + "</button>";
      if (office() && !l.brokerId && brokers().length) return '<button type="button" class="btn btn-ghost" data-flow-send="' + id + '">' + icon("share", 15) + " Send to a broker</button>";
      return "";
    }
    /* Who had this customer, step by step. Fetched when the fold is opened. */
    var SAID = { arrived: function () { return "Wrote on the website"; }, sent: function (h) { return "Sent to " + (h.to || "a broker"); }, given: function (h) { return "Given to " + (h.to || "an agent"); }, accepted: function (h) { return (h.to || h.who || "The broker") + " accepted"; }, returned: function (h) { return (h.who || "Somebody") + " sent them back"; }, taken: function (h) { return (h.to || h.who || "Somebody") + " took them"; },
      late: function (h) { return (h.to || "The broker") + " did not accept in time"; }, not_called: function (h) { return (h.to || "They") + " did not call in time"; }, called: function (h) { return (h.who || h.to || "Somebody") + " called"; }, not_real: function (h) { return (h.who || "Somebody") + " marked them as not a real customer"; }, same_customer: function () { return "The same customer wrote before"; } };
    function history(l) { return on() && l.flow ? app.clients().fold("Who had this customer", '<div data-flow-history="' + esc(l.id) + '">' + historyRows(l.id) + "</div>", false, 'data-fold="flow-history"') : ""; }
    function historyRows(id) {
      var h = past_[id]; if (!h) return '<p class="dim" role="status">Getting the list…</p>';
      if (h.error) return '<p class="dim">' + esc(h.error) + "</p>";
      return h.rows.length ? '<ol class="flow-steps">' + h.rows.map(function (x) { return "<li><time>" + esc(clock(x.at)) + "</time><div><b>" + esc((SAID[x.kind] || SAID.arrived)(x)) + "</b>" + (x.note ? "<span>" + esc(x.note) + "</span>" : "") + "</div></li>"; }).join("") + "</ol>" : '<p class="dim">Nothing yet.</p>';
    }
    async function openHistory(id) {
      try { past_[id] = { rows: (await app.call("lead_history", { p_lead: id })) || [] }; } catch (e) { past_[id] = { error: app.friendly(String((e && e.message) || e)), rows: [] }; }
      var box = $('[data-flow-history="' + CSS.escape(id) + '"]'); if (box) box.innerHTML = historyRows(id);
    }

    /* ---------- listings ---------- */
    function handles(l) { return on() ? l.brokerName || (office() && l.brokerId ? (brokers().filter(function (b) { return b.id === l.brokerId; })[0] || {}).name || "" : "") : ""; }
    function looseIds() { return (st().loose || []).map(function (l) { return l.id; }); }
    async function handle(ids) {
      if (!office()) return false;
      var known = app.listings(), rows = ids.map(function (id) { return known.filter(function (l) { return l.id === id; })[0] || (st().loose || []).filter(function (l) { return l.id === id; })[0]; }).filter(Boolean), list = brokers();
      if (!rows.length) { app.toast("Every listing has a broker."); return false; }
      if (!list.length) { app.toast("No broker can sign in yet. Let one in under Office, People.", "info"); return false; }
      var now = rows.length === 1 ? rows[0].brokerId || "" : "";
      return ask({ title: rows.length === 1 ? "Who handles " + (rows[0].title || "this listing") + "?" : "Who handles these " + rows.length + " listings?", yes: "Save", focus: "#fl-to",
        body: "<p>Questions about " + (rows.length === 1 ? "it" : "them") + " go to this broker by themselves, right away. Customers who wait for " + (rows.length === 1 ? "it" : "them") + ' now go along.</p><div class="field"><label for="fl-to">Broker</label><select class="input" id="fl-to">' + options(list, now || (list.length === 1 ? list[0].id : ""), "Choose") + "</select></div>" + (rows.length > 1 ? ticks(rows.map(function (l) { return [l.id, l.title || "No title yet", l.city || ""]; })) : ""), ready: tickAll,
        read: function (ov) { var to = $("#fl-to", ov).value, got = rows.length > 1 ? ticked(ov) : [rows[0].id]; if (!to) throw wrong("Choose a broker first.", "#fl-to"); if (!got.length) throw wrong("Tick at least one listing."); return { p_listings: got, p_broker: to }; },
        send: async function (v) {
          var got = (await app.call("listing_set_broker", v)) || {}, name = (list.filter(function (b) { return b.id === v.p_broker; })[0] || {}).name || "They";
          app.toast(esc(name + " handles " + (v.p_listings.length === 1 ? "it" : v.p_listings.length + " listings") + " now." + (Number(got.customers) ? " " + plural(Number(got.customers), "waiting customer") + " went along." : "")));
          await app.listingsAgain(got.customers); await again(); return true;
        } });
    }
    function listingFacts(l) { return on() ? [["Handled by", esc(handles(l) || "Nobody yet, questions wait at our office")]] : []; }
    function listingButtons(l) { return on() && office() ? '<button type="button" class="btn btn-ghost" data-flow-handle="' + esc(l.id) + '">' + icon("share", 15) + (handles(l) ? " Change the broker" : " Choose the broker") + "</button>" : ""; }
    /* On top of the Listings page of the office. */
    function looseBanner() {
      var n = on() && office() ? looseIds().length : 0;
      return n ? '<div class="notice-banner flow-banner" data-flow-loose-box>' + icon("info", 15) + " <span>" + plural(n, "listing has", "listings have") + " no broker, so questions about " + (n === 1 ? "it" : "them") + ' wait for you.</span><button type="button" class="btn btn-ghost" data-flow-loose>Choose the broker</button></div>' : "";
    }
    function oldBanner() {
      var n = on() && office() ? oldOnes().length : 0;
      return n ? '<div class="notice-banner flow-banner" data-flow-old-box>' + icon("info", 15) + " <span>" + plural(n, "older customer has", "older customers have") + ' no broker.</span><button type="button" class="btn btn-ghost" data-flow-old>Send them to a broker</button></div>' : "";
    }

    /* ---------- the Brokers page (office) and the My team page (broker) ---------- */
    async function loadBoard() {
      var mine = who(), days = board.days; if (board.busy) return;
      board.busy = true;
      try { var got = await app.call("broker_board", { p_days: days }); if (who() === mine && board.days === days) { board.rows = Array.isArray(got) ? got : []; board.of = mine; board.error = ""; } }
      catch (e) { board.of = mine; board.rows = []; board.error = missing(e) ? "off" : app.friendly(String((e && e.message) || e)); }
      board.busy = false;
      if (board.days !== days) return loadBoard();
      app.render({ keepScroll: true });
    }
    function rows() { if (board.of !== who() && !board.busy && !app.busy()) setTimeout(loadBoard, 0); return board.of === who() ? board.rows || [] : null; }
    function today() { return dayOf(new Date()); }
    function sumBox(r, agent) {
      var R = app.records(), m = app.results(r.id, board.days);
      return R.figures([["First call", r.called ? speed(r.first_call) : "None yet", r.called ? "Usually, in office hours" : "In " + board.days + " days"], ["New customers", app.number(r.got), Number(r.returned) ? plural(Number(r.returned), "was", "were") + " sent back" : ""], ["Too late", app.number(r.missed), "Not accepted or called in time"], ["Open customers", app.number(r.open), Number(r.waiting) ? plural(Number(r.waiting), "waits", "wait") + " for a call" : ""],
        ["Closed sales", app.number(m.sales), m.worth ? app.money(m.worth) : ""], [agent ? "Viewings" : "Commission earned", agent ? app.number(m.views) : m.fee ? app.money(m.fee) : "None yet", agent ? "" : plural(m.views, "viewing")]]);
    }
    function spans() { return app.records().shows("How far back to count", "data-flow-days", String(board.days), [["30", "30 days"], ["90", "3 months"], ["365", "A year"]]); }
    function brokerItem(r) {
      var P = app.clients(), R = app.records(), id = esc(r.id), who1 = first(r.name), tel = String(r.phone || "").replace(/[^\d+]/g, ""), out = r.licence_until && r.licence_until < today(), btn = "", next = null;
      var call = tel.length >= 7 ? '<a class="btn btn-ghost" href="tel:' + esc(tel) + '">' + icon("phone", 15) + " Call " + esc(who1) + "</a>" : "", see = '<button type="button" class="btn ' + (r.late ? "btn-primary" : "btn-ghost") + '" data-flow-leads="' + esc(r.name) + '" data-id="' + id + '">' + icon("users", 15) + " See their customers</button>";
      if (r.late) next = { title: plural(Number(r.late), "customer of " + who1 + " waits", "customers of " + who1 + " wait") + " too long", text: "Call " + who1 + ", or send them to another broker.", late: true };
      else if (out) next = { title: "The licence of " + who1 + " ran out", text: "Look for the renewal on the PRC website, then write down the new date." };
      else if (r.away_until) next = { title: who1 + " is away until " + app.day(r.away_until), text: "Questions about their listings come to you until then." };
      if (out && !r.late) btn = '<button type="button" class="btn btn-primary" data-licence-check="' + id + '">' + icon("shield", 15) + " Write down the check</button>";
      return '<button type="button" class="btn btn-ghost office-back" data-flow-list>' + icon("back", 16) + ' Back to the brokers</button><div class="office-item-head"><div><h2>' + esc(r.name) + "</h2><p>" + esc(some(r.agents, "agent") + ", " + some(r.listings, "listing").toLowerCase() + " on the website") + "</p></div></div>" +
        (next ? R.next(next, r.late ? see + call : btn) : "") + sumBox(r) +
        P.facts([["Phone", r.phone ? '<a href="tel:' + esc(tel) + '">' + esc(app.phone(r.phone)) + "</a>" : ""], ["Licence", r.licence_until ? (out ? "Ran out on " : "Good until ") + esc(app.day(r.licence_until)) : "Not checked yet"], ["Waiting to be published", Number(r.drafts) ? plural(Number(r.drafts), "listing") : ""], ["With us since", r.since ? esc(app.day(String(r.since).slice(0, 10))) : ""]]) +
        '<div class="office-buttons">' + (r.late ? "" : see + call) + '<button type="button" class="btn btn-ghost" data-office-open="' + esc("people|approved|" + r.name) + '">' + icon("key", 15) + ' Open them in People</button><button type="button" class="btn btn-ghost" data-flow-away="' + id + '">' + icon("calendar", 15) + (r.away_until ? " They are back" : " Mark them as away") + "</button></div>";
    }
    /* The rows next to one broker or one agent. */
    function brokersSplit() {
      var list = rows() || [], P = app.clients(), mine = list.filter(function (r) { return r.id === app.state().brokerPick; })[0], here = mine || list[0]; if (!here) return "";
      return P.split(app.records().rowList([{ id: "brokers", rows: list.map(function (r) { return boardRow(r, some(r.agents, "agent") + ", " + some(r.listings, "listing").toLowerCase()); }) }], { open: "data-flow-broker", here: here.id }), brokerItem(here), !!mine, here.name);
    }
    function teamSplit() {
      var list = rows() || [], P = app.clients(), mine = list.filter(function (r) { return r.id === app.state().teamPick; })[0], here = mine || list[0]; if (!here) return "";
      return P.split(app.records().rowList([{ id: "team", rows: list.map(function (r) { return boardRow(r, r.called ? "First call in " + speed(r.first_call).toLowerCase() : "No calls yet"); }) }], { open: "data-flow-agent", here: here.id }), agentItem(here), !!mine, here.name);
    }
    function boardRow(r, sub) { var f = boardFlag(r, app.day, today()); return { id: r.id, title: r.name, side: Number(r.open) ? plural(Number(r.open), "customer") : "", sub: sub, flag: f.text, late: f.late }; }
    function renderBrokers() {
      var P = app.clients(), head = '<div class="hero"><div><h1>Brokers</h1><p>Who has your customers, how fast each broker calls, and what they sold.</p></div></div>', list = rows(), body;
      if (data.off || board.error === "off") body = P.empty("This page is not switched on yet", app.notReady("The list of brokers", "migration 0033"), "");
      else if (board.error) body = P.empty("The list could not load", "Check your internet, then try again.", '<button type="button" class="btn btn-ghost" data-flow-again>' + icon("refresh", 15) + " Try again</button>");
      else if (!list) body = '<p class="dim" role="status">Getting the list…</p>';
      else if (!list.length) body = P.empty("No brokers yet", "Let in your first broker. From then on, questions about their listings go to them by themselves.", '<button type="button" class="btn btn-primary" data-office-go="people">Open People</button>');
      else body = spans() + '<div id="broker-results">' + brokersSplit() + "</div>";
      return '<section class="office-clients office-flow">' + head + body + "</section>";
    }

    function renderTeam() {
      var P = app.clients(), R = app.records(), s = st(), head = '<div class="hero"><div><h1>My team</h1><p>Your agents, who has which customer, and how customers reach you.</p></div></div>';
      if (data.off) return '<section class="office-clients office-flow">' + head + P.empty("This page is not switched on yet", app.notReady("Your team page", "migration 0033"), "") + "</section>";
      if (!on()) return '<section class="office-clients office-flow">' + head + '<p class="dim" role="status">Getting your team…</p></section>';
      var html = "", list = rows(), desk = s.desk || {};
      html += (s.asks || []).map(function (a) {
        var id = esc(a.id);
        return R.next({ title: "Does " + a.name + " work with you?", text: "They asked to join your team. Say yes only if you know them: visitors will see your name as their broker." },
          '<button type="button" class="btn btn-primary" data-flow-in="' + id + '">' + icon("check", 15) + " Yes, let them in</button>" + '<button type="button" class="btn btn-ghost" data-flow-not="' + id + '">No, they do not</button>', P.facts([["Phone", a.phone ? esc(app.phone(a.phone)) : ""], ["Email", esc(a.email || "")], ["Licence number they gave", esc(a.prc || "")]]));
      }).join("");
      if ((s.drafts || []).length) html += '<section class="office-rows"><h2>Waiting for you to publish <span>' + s.drafts.length + "</span></h2><ul>" + s.drafts.map(function (d) { return '<li class="office-row"><button type="button" class="office-row-open" data-office-open="' + esc("listing|" + d.id) + '"><span class="office-row-top"><b>' + esc(d.title || "No title yet") + '</b></span><span class="office-row-sub">From ' + esc(d.by) + "</span></button></li>"; }).join("") + "</ul></section>";
      if (board.error && board.error !== "off") html += P.empty("The numbers of your team could not load", "Check your internet, then try again.", '<button type="button" class="btn btn-ghost" data-flow-again>' + icon("refresh", 15) + " Try again</button>");
      else if (!s.team.length) html += P.empty("Nobody works under you yet", "Send your agents the link below. They make an account, and you let them in here.", "");
      else if (!list) html += '<p class="dim" role="status">Getting the numbers…</p>';
      else if (list.length) html += spans() + '<div id="team-results">' + teamSplit() + "</div>";
      html += P.fold("Send this link to an agent who works with you", '<p>They choose their password, and you let them in here. Our office does not have to do anything.</p><div class="bk-copy"><input class="input" id="flow-link" readonly value="' + esc(app.joinUrl(desk.join_code)) + '" aria-label="Link for your agents"><button type="button" class="btn btn-ghost" data-flow-copy>' + icon("copy", 15) + " Copy</button></div>", !s.team.length, 'data-fold="flow-join"');
      html += P.fold("How customers reach your team", '<div class="office-form flow-desk"><fieldset class="flow-why"><legend>When a customer comes in from the website</legend>' + [["me", "They come to me first", "I accept, then call or give them to an agent."], ["writer", "The agent who wrote the listing gets them right away", "The others come to me."], ["turns", "My agents take turns", "Each new customer goes to the next agent."]].map(function (o) {
        return '<label class="office-switch-row"><input type="radio" name="flow-give" value="' + o[0] + '"' + ((desk.give || "me") === o[0] ? " checked" : "") + "><span><b>" + esc(o[1]) + "</b><span>" + esc(o[2]) + "</span></span></label>"; }).join("") + "</fieldset>" +
        '<label class="office-switch-row"><input type="checkbox" id="flow-publish"' + (desk.agents_publish ? " checked" : "") + "><span><b>My agents put listings on the website themselves</b><span>Off: a new listing waits here until you have looked at it.</span></span></label>" +
        '<div class="field"><label for="flow-away">I am away until</label><input class="input" type="date" id="flow-away" min="' + today() + '" value="' + esc(desk.away_until || "") + '"><span class="field-hint">Until that day is over, new customers go to our office. Leave it empty when you are here.</span></div>' +
        '<div class="office-buttons office-save"><button type="button" class="btn btn-primary" data-flow-desk>' + icon("check", 15) + " Save</button></div></div>", false, 'data-fold="flow-desk"');
      return '<section class="office-clients office-flow">' + head + html + "</section>";
    }
    function agentItem(r) {
      var P = app.clients(), R = app.records(), id = esc(r.id), who1 = first(r.name), tel = String(r.phone || "").replace(/[^\d+]/g, ""), call = tel.length >= 7 ? '<a class="btn btn-ghost" href="tel:' + esc(tel) + '">' + icon("phone", 15) + " Call " + esc(who1) + "</a>" : "", see = '<button type="button" class="btn ' + (r.late && !(st().asks || []).length ? "btn-primary" : "btn-ghost") + '" data-flow-leads="' + esc(r.name) + '" data-id="' + id + '">' + icon("users", 15) + " See their customers</button>";
      return '<button type="button" class="btn btn-ghost office-back" data-flow-list>' + icon("back", 16) + ' Back to my team</button><div class="office-item-head"><div><h2>' + esc(r.name) + "</h2><p>" + esc(some(r.listings, "listing") + " on the website") + "</p></div></div>" +
        (r.late ? R.next({ title: plural(Number(r.late), "customer of " + who1 + " waits", "customers of " + who1 + " wait") + " too long", text: "Call " + who1 + ", or give them to somebody else.", late: true }, see + call) : "") + sumBox(r, true) +
        P.facts([["Phone", r.phone ? '<a href="tel:' + esc(tel) + '">' + esc(app.phone(r.phone)) + "</a>" : ""], ["Licence", r.licence_until ? (r.licence_until < today() ? "Ran out on " : "Good until ") + esc(app.day(r.licence_until)) : "Not checked yet"], ["Waiting to be published", Number(r.drafts) ? plural(Number(r.drafts), "listing") : ""]]) +
        '<div class="office-buttons">' + (r.late ? "" : see + call) + '<button type="button" class="btn btn-ghost danger" data-flow-off="' + id + '">' + esc(who1) + " left my team</button></div>";
    }

    /* ---------- the time limits, on the Lead sharing page of the office ---------- */
    function limits() {
      if (!on() || !office()) return "";
      var c = Object.assign({}, DEFAULTS, st().cfg);
      return '<section class="office-form flow-limits"><h2>Time limits</h2><p>Only the hours of the day you set here count, on Philippine time. A customer who writes at night is due the next morning.</p><div class="grid grid-2">' + LIMITS.map(function (x) {
        return '<div class="field"><label for="fl-' + x[0] + '">' + esc(x[1]) + '</label><input class="input input-num" id="fl-' + x[0] + '" type="number" inputmode="decimal" min="' + x[2] + '" max="' + x[3] + '" step="' + (x[0].indexOf("hours") > 0 ? "0.25" : "1") + '" value="' + esc(c[x[0]]) + '"></div>'; }).join("") +
        '</div><div class="office-buttons office-save"><button type="button" class="btn btn-ghost" data-flow-limits>' + icon("check", 15) + " Save the time limits</button></div></section>";
    }
    async function saveLimits() {
      var v = {}; LIMITS.forEach(function (x) { v[x[0]] = $("#fl-" + x[0]).value.trim(); });
      var p = limitsProblem(v); if (p) { app.fieldError("fl-" + p.key, p.text); return; }
      LIMITS.forEach(function (x) { v[x[0]] = Number(v[x[0]]); });
      try { await app.setting("leadFlow", v); data.s.cfg = v; app.toast("Saved. The new limits count for customers from now on."); } catch (e) { app.toast("Not saved: " + say(e), "err"); }
    }

    /* ---------- an agent who has no broker ---------- */
    async function chooseBroker() {
      var list; try { list = (await app.call("brokers_to_join", { p_code: null })) || []; } catch (e) { app.toast("Could not open this: " + say(e), "err"); return; }
      if (!list.length) { app.toast("No broker can take you in yet. Call our office.", "info"); return; }
      var a = st().ask;
      await ask({ title: "Which broker do you work with?", yes: "Ask them", focus: "#fl-to", body: "<p>" + esc(a && !a.answered ? "You asked " + a.name + " already. Choose another one only if that was a mistake." : "They say yes or no on their My team page. After that you get customers and your listings go on the website.") + '</p><div class="field"><label for="fl-to">Broker</label><select class="input" id="fl-to">' + options(list, a ? a.broker : "", "Choose") + "</select></div>",
        read: function (ov) { var to = $("#fl-to", ov).value; if (!to) throw wrong("Choose a broker first.", "#fl-to"); return { p_broker: to }; },
        send: async function (v) { await app.call("team_ask", v); app.toast("Asked. You see here when they answer."); await again(); return true; } });
    }

    async function letIn(id, yes) {
      var a = (st().asks || []).filter(function (x) { return x.id === id; })[0]; if (!a) return;
      var note = "";
      if (!yes) { note = await app.confirm({ title: first(a.name) + " does not work with you?", message: "They are not let in, and our office is told.", danger: true, requireReason: true, reasonLabel: "What should our office know?", confirmLabel: "They do not", cancelLabel: "Go back" }); if (!note) return; }
      if (await act("broker_let_in", { p_user: id, p_yes: yes, p_note: String(note) }, yes ? first(a.name) + " can sign in now and is on your team." : "Our office was told.")) { await app.teamAgain(); await again(true); }
    }
    async function leftTeam(id) {
      var r = (board.rows || []).filter(function (x) { return x.id === id; })[0]; if (!r) return;
      var note = await app.confirm({ title: r.name + " left your team?", message: "Their open customers and their listings stay with you. They keep their account, and our office is told to find them another broker or end their access.", danger: true, requireReason: true, reasonLabel: "What should our office know?", confirmLabel: "They left", cancelLabel: "Go back" });
      if (!note) return;
      if (await act("broker_let_go", { p_agent: id, p_note: String(note) }, first(r.name) + " is not on your team any more.")) { app.state().teamPick = null; await app.teamAgain(true); await again(true); }
    }
    async function saveDesk() {
      var g = $('input[name="flow-give"]:checked'), away = $("#flow-away").value;
      if (away && away < today()) { app.fieldError("flow-away", "Choose today or a later day."); return; }
      var got = await act("desk_save", { p: { give: g ? g.value : "me", agents_publish: String($("#flow-publish").checked), away_until: away } }, away ? "Saved. New customers go to our office until " + app.day(away) + "." : "Saved");
      if (got) { if (got.broker_id) data.s.desk = got; app.render({ keepScroll: true }); }
    }
    async function away(id) {
      var r = (board.rows || []).filter(function (x) { return x.id === id; })[0]; if (!r) return;
      if (r.away_until) { if (await act("desk_save", { p: { away_until: "" }, p_broker: id }, first(r.name) + " gets their customers again.")) await again(true); return; }
      await ask({ title: "Until when is " + r.name + " away?", yes: "Save", focus: "#fl-day", body: "<p>New questions about their listings come to you until that day is over. The customers they have now stay with them.</p><div class=\"field\"><label for=\"fl-day\">Last day away</label><input class=\"input\" type=\"date\" id=\"fl-day\" min=\"" + today() + '"></div>',
        read: function (ov) { var d = $("#fl-day", ov).value; if (!d) throw wrong("Choose a day first.", "#fl-day"); return { p: { away_until: d }, p_broker: id }; },
        send: async function (v) { await app.call("desk_save", v); app.toast(esc(first(r.name) + " is away until " + app.day(v.p.away_until) + ".")); await again(true); return true; } });
    }

    /* "flow|old", "flow|loose", "flow|broker" from a row on Today. */
    function open(what) { if (what === "old") sendMany(oldOnes()); else if (what === "loose") handle(looseIds()); else if (what === "broker") chooseBroker(); }
    function bind() {
      if (bound) return; bound = true;
      document.addEventListener("click", function (e) {
        if (!e.target.closest) return;
        var hit = function (a) { var t = e.target.closest("[" + a + "]"); return t ? t.getAttribute(a) : null; }, v;
        if ((v = hit("data-flow-send")) != null) send(v);
        else if ((v = hit("data-flow-take-call")) != null) take(v, true);
        else if ((v = hit("data-flow-take")) != null) take(v, false);
        else if ((v = hit("data-flow-mine")) != null) mineNow(v);
        else if ((v = hit("data-flow-back")) != null) giveBack(v);
        else if (e.target.closest("[data-flow-old]")) sendMany(oldOnes());
        else if (e.target.closest("[data-flow-loose]")) handle(looseIds());
        else if ((v = hit("data-flow-handle")) != null) handle([v]);
        else if ((v = hit("data-flow-broker")) != null) { app.state().brokerPick = v; app.pick("#broker-results", "brokers", brokersSplit); }
        else if ((v = hit("data-flow-agent")) != null) { app.state().teamPick = v; app.pick("#team-results", "team", teamSplit); }
        else if (e.target.closest("[data-flow-list]")) { app.state().brokerPick = app.state().teamPick = null; app.save(); app.render(); }
        else if ((v = hit("data-flow-days")) != null) { board.days = Number(v) || 30; board.of = ""; app.render({ keepScroll: true }); }
        else if (e.target.closest("[data-flow-again]")) again(true);
        else if ((v = hit("data-flow-leads")) != null) app.seeLeads(v);
        else if ((v = hit("data-flow-in")) != null) letIn(v, true);
        else if ((v = hit("data-flow-not")) != null) letIn(v, false);
        else if ((v = hit("data-flow-off")) != null) leftTeam(v);
        else if (e.target.closest("[data-flow-desk]")) saveDesk();
        else if ((v = hit("data-flow-away")) != null) away(v);
        else if (e.target.closest("[data-flow-limits]")) saveLimits();
        else if (e.target.closest("[data-flow-copy]")) app.copy($("#flow-link").value, "Link copied");
      });
      document.addEventListener("toggle", function (e) { var h = e.target && e.target.open && e.target.querySelector && e.target.querySelector(":scope > [data-flow-history]"); if (h) openHistory(h.getAttribute("data-flow-history")); }, true);
    }
    return { load: load, again: again, bind: bind, on: on, open: open, state: st, sendMany: sendMany, handle: handle, leadBox: leadBox, quiet: quiet, moreButtons: moreButtons, history: history, limits: limits, listingFacts: listingFacts, listingButtons: listingButtons, looseBanner: looseBanner, oldBanner: oldBanner, handles: handles,
      renderBrokers: renderBrokers, renderTeam: renderTeam, brokers: brokers, team: team,
      /* What a lead means for the person looking, or null when the old rules hold. */
      where: function (l) { return on() ? where(l, me()) : null; },
      /* The customers whose next step is this person's own: the office does not chase the customers of its brokers. */
      own: function (l) { if (!on()) return true; var m = me(); if (m.role === "super-admin") return !l.brokerId || l.brokerId === m.id || l.assignedToId === m.id; return m.role !== "broker" || !l.flow || l.assignedToId === m.id; },
      tasks: function () { return on() ? tasks({ leads: app.leads(), state: st(), me: me(), about: app.about, phone: app.tel }) : []; } };
  }

  /* Answers for the demo account, kept in memory. A test may lay other answers in api.seed first. */
  function demo(app) {
    var day = function (n) { return dayOf(new Date(Date.now() + n * 86400000)); };
    var s = api.seed || {}, desk = { broker_id: "demo-approved-2", away_until: null, give: "me", agents_publish: false, join_code: "demo123456" }, away = {}, cfg = s.cfg || DEFAULTS;
    var brokers = s.brokers || [{ id: "demo-approved-2", name: "Marco Villanueva" }], team = s.team || [{ id: "demo-approved-1", name: "Ana Lopez" }], asks = s.asks || [], loose = s.loose || [], drafts = s.drafts || [];
    var nameOf = function (id) { return ((brokers.concat(team).filter(function (x) { return x.id === id; })[0]) || {}).name || (app.me() || {}).name || "You"; };
    var row = function (l, more) { var m = Object.assign({ brokerId: l.brokerId, fromSite: l.fromSite, flow: l.flow, flowWhy: l.flowWhy, firstChoice: l.firstChoice, sentAt: l.sentAt, dueAt: l.dueAt, acceptedAt: l.acceptedAt, lateAt: "", assignedToId: l.assignedToId, assignedTo: l.assignedTo }, more), p = Object.assign({}, l, m, { activity: (l.activity || []).concat(more.said ? [{ date: new Date().toISOString(), text: more.said }] : []) });
      delete p.said; return { id: l.id, payload: p, assigned_to_id: m.assignedToId, created_by: l.createdBy, updated_at: new Date().toISOString(), broker_id: m.brokerId, from_site: m.fromSite, flow: m.flow, flow_why: m.flowWhy, first_choice: m.firstChoice, sent_at: m.sentAt, due_at: m.dueAt, accepted_at: m.acceptedAt, late_at: null }; };
    var get = function (id) { return app.leads().filter(function (l) { return l.id === id; })[0]; }, soon = function () { return new Date(Date.now() + 2 * 3600000).toISOString(); }, now = function () { return new Date().toISOString(); };
    var move = function (id, to, note) { var isBroker = brokers.some(function (b) { return b.id === to; }), l = get(id), mine = app.me() || {}, self = to === String(mine.id || "");
      return row(l, { assignedToId: to, assignedTo: nameOf(to), brokerId: isBroker ? to : self && mine.role === "super-admin" ? "" : l.brokerId || "demo-approved-2", flow: isBroker && mine.role === "super-admin" ? "sent" : self ? "accepted" : "given", flowWhy: note || "", sentAt: now(), dueAt: soon(), said: (isBroker ? "Sent to " : "Given to ") + nameOf(to) }); };
    var numbers = function (p, i) { var r = Object.assign({ id: p.id, name: p.name, phone: "0917 555 02" + (10 + i), since: day(-200) + "T00:00:00Z", away_until: away[p.id] || null, licence_until: day(120), agents: team.length, waiting: 0, late: 0, open: 4, got: 6, returned: 1, missed: 0, first_call: 42, called: 5, listings: 3, drafts: 0 }, (s.board || {})[p.id]); r.missed = Math.max(r.missed, r.late); return r; };
    return {
      lead_flow_state: function () { var r = (app.me() || {}).role; return r === "super-admin" ? { role: r, cfg: cfg, brokers: brokers.map(function (b) { return Object.assign({ away_until: away[b.id] || null }, b); }), loose: loose, same: s.same || {}, asks: s.waiting || {} } : r === "broker" ? { role: r, cfg: cfg, desk: desk, team: team, asks: asks, drafts: drafts } : r === "agent" ? { role: r, cfg: cfg, broker: s.alone ? null : { id: "demo-approved-2", name: "Marco Villanueva", phone: "" }, publish: false, ask: s.ask || null } : {}; },
      broker_board: function () { return ((app.me() || {}).role === "super-admin" ? brokers : team).map(numbers); },
      lead_send: function (a) { return move(a.p_lead, a.p_to, a.p_note); },
      lead_send_many: function (a) { return a.p_leads.map(function (id) { return move(id, a.p_to, a.p_note); }); },
      lead_accept: function (a) { var l = get(a.p_lead); return row(l, { flow: "accepted", acceptedAt: now(), dueAt: soon(), said: "Accepted by " + l.assignedTo }); },
      lead_return: function (a) { var l = get(a.p_lead); return a.p_reason === "not_real" ? row(l, { status: "lost", lostReason: "not-real", flow: "working", dueAt: "" }) : row(l, { flow: "office", assignedTo: "", assignedToId: "", brokerId: "", dueAt: "", said: "sent back" }); },
      lead_history: function () { return s.history || []; },
      listing_set_broker: function (a) { loose = loose.filter(function (l) { return a.p_listings.indexOf(l.id) < 0; }); app.listings().forEach(function (l) { if (a.p_listings.indexOf(l.id) >= 0) { l.brokerId = a.p_broker; l.brokerName = nameOf(a.p_broker); } }); return { listings: a.p_listings.length, customers: 0 }; },
      desk_save: function (a) { if (a.p_broker) { away[a.p_broker] = a.p.away_until || null; return {}; } desk = Object.assign({}, desk, a.p, { agents_publish: String(a.p.agents_publish) === "true", away_until: a.p.away_until || null }); return desk; },
      brokers_to_join: function () { return brokers; }, team_ask: function (a) { s.ask = { broker: a.p_broker, name: nameOf(a.p_broker), answered: false }; },
      broker_let_in: function (a) { var x = asks.filter(function (y) { return y.id === a.p_user; })[0]; asks = asks.filter(function (y) { return y.id !== a.p_user; }); if (a.p_yes && x) team = team.concat([{ id: x.id, name: x.name }]); },
      broker_let_go: function (a) { team = team.filter(function (x) { return x.id !== a.p_agent; }); }
    };
  }
  var api = { REASONS: REASONS, LIMITS: LIMITS, DEFAULTS: DEFAULTS, clock: clock, whyYou: whyYou, where: where, tasks: tasks, sentBack: sentBack, speed: speed, boardFlag: boardFlag, limitsProblem: limitsProblem, page: page, demo: demo, seed: null };
  return api;
});
