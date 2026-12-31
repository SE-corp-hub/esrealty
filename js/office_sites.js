/* The Agent websites page (2026-12-31): every agent's public page, whether visitors can see it, and what to do next.
 *
 * The office sees everybody; a broker sees their own team, says who works under them, and can take a page down.
 * What may be shown or changed is decided by the database (supabase/migrations/0032_agent_sites_gaps.sql); this file
 * says it in words. The same rows are used by People, Listings and Today.
 *
 * The first half is plain rules (Node gets them for the test); page(app) draws and answers taps. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ESREALTY_SITES = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var SHOWS = [["you", "Needs you"], ["live", "Visitors see it"], ["hidden", "Hidden"], ["off", "Not made yet"], ["all", "Everyone"]];
  var SOON = 30;

  function plural(n, one, many) { return n + " " + (n === 1 ? one : many || one + "s"); }
  function first(name) { return String(name || "").trim().split(/\s+/)[0] || "They"; }
  function out(r) { return r.licence_days != null && r.licence_days < 0; }
  function ending(r) { return r.licence_days != null && r.licence_days >= 0 && r.licence_days <= SOON; }
  function inDays(n) { return n === 0 ? "today" : n === 1 ? "tomorrow" : "in " + n + " days"; }

  /* Why a page is hidden. The database writes it to the agent; here somebody else reads it. */
  function because(r) { return (r.why || []).join(" ").replace(/\bYour\b/g, "Their").replace(/\byour\b/g, "their").replace(/\byou work under them\b/g, first(r.name) + " works under them").replace(/ Call us to put it back\./, ""); }

  /* The one next step for a page. office: the person looking is the Super Admin; otherwise the agent's broker.
   * wait: somebody else has to act, so it does not count as "needs you". day(iso) writes a date. */
  function next(r, office, day) {
    var who = first(r.name), say = day || String;
    if (office && r.asked_at) return { act: "licence", title: "Check " + who + "’s licence", text: "They asked for it" + (r.ask && r.ask.licence_no ? " and typed number " + r.ask.licence_no : "") + ". Compare it with the PRC record.", kind: "ask" };
    if (!office && r.role === "agent" && r.licence_no && !r.broker_ok) return { act: "confirm", title: "Does " + r.name + " work under you?", text: "Their website needs your yes. Visitors see your name on it as their broker.", kind: "confirm" };
    if (r.state === "held") return r.can_release ? { act: "release", wait: true, title: "This page was taken down", text: r.held_note || "Put it back when it is right again." } : { act: "", wait: true, title: "Our office took this page down", text: r.held_note || "Ask our office to put it back." };
    if (office && r.role === "agent" && !r.broker_id) return { act: "people", title: "Choose the broker " + who + " works under", text: "An agent’s website needs a licensed broker.", kind: "broker" };
    if (out(r)) return office ? { act: "licence", title: who + "’s licence ran out", text: "Their page is hidden. Look for the renewal on the PRC website, then write down the new date.", kind: "late" }
      : { act: "", wait: true, title: who + "’s licence ran out", text: "Ask them to send the renewal to our office. Their page is hidden until then." };
    if (ending(r)) return office ? { act: "licence", title: who + "’s licence ends " + inDays(r.licence_days), text: "Ask them for the renewal, then write down the new date.", kind: "soon" }
      : { act: "", wait: true, title: who + "’s licence ends " + inDays(r.licence_days), text: "Remind them to send the renewal to our office, or their page is hidden after " + say(r.licence_until) + "." };
    if (r.role === "agent" && r.licence_no && !r.broker_ok) return { act: "", wait: true, title: "Waiting for " + (r.broker || "their broker"), text: "They still have to say that " + who + " works under them." };
    if (r.state === "hidden" && r.broker_id && /supervising broker/i.test((r.why || []).join(" "))) return office
      ? { act: "licence-broker", title: (r.broker || "Their broker") + " needs a licence check", text: who + "’s page stays hidden until the licence of their broker is on record.", kind: "wait-broker" }
      : { act: "mine", title: "Your own licence check comes first", text: who + "’s page stays hidden until your licence is on record. Ask for the check under My page.", kind: "wait-broker" };
    if (r.state === "hidden") return { act: "", wait: true, title: "Visitors cannot see this page", text: because(r) };
    if (r.state === "off") return { act: "", wait: true, title: r.has_draft ? who + " started a page and has not published it" : who + " has no page yet", text: r.licence_no ? "They make it themselves under My page." : "They ask for a licence check under My page first." };
    return null;
  }
  function flag(r, office) {
    if (office && r.asked_at) return { text: "Asks for a licence check", late: false };
    if (!office && r.role === "agent" && r.licence_no && !r.broker_ok) return { text: "Waiting for your answer", late: false };
    if (r.state === "held") return { text: "Taken down", late: false };
    if (out(r)) return { text: "Licence ran out", late: true };
    if (ending(r)) return { text: "Licence ends " + inDays(r.licence_days), late: false };
    if (r.state === "hidden") return { text: r.role === "agent" && !r.broker_id ? "No broker chosen" : r.role === "agent" && !r.broker_ok ? "Broker has not said yes" : "Hidden from visitors", late: false };
    if (r.state === "off") return { text: r.has_draft ? "Started, not published" : "", late: false };
    return { text: "", late: false };
  }
  function needsYou(r, office) { var n = next(r, office); return !!(n && !n.wait); }
  function isIn(r, show, office) {
    return show === "all" || (show === "you" ? needsYou(r, office) : show === "hidden" ? r.state === "hidden" || r.state === "held" : r.state === show);
  }
  function stateWords(r) { return { live: "Visitors can see it", hidden: "Hidden from visitors", held: "Taken down", off: "Not made yet" }[r.state] || ""; }

  /* What Today lists. */
  function tasks(rows, office) {
    return rows.map(function (r) {
      var n = next(r, office);
      if (!n || n.wait || (n.kind === "late" && r.state === "off")) return null;
      return { id: r.agent_id, title: n.title, detail: n.kind === "ask" ? "They asked for it on their page" : n.kind === "confirm" ? "Their website waits for your yes" : n.kind === "wait-broker" ? n.text : n.kind === "broker" ? "Their website needs one" : "Their website needs the new date", soon: n.kind === "soon" || n.kind === "broker" };
    }).filter(function (t, i, all) { return t && all.findIndex(function (x) { return x && x.title === t.title; }) === i; });
  }
  /* On whose pages a listing can go: the owner's broker and that broker's team. A company listing can go on any page. */
  function team(rows, ownerId) {
    var o = rows.filter(function (r) { return r.agent_id === ownerId; })[0];
    if (!o) return rows.slice();
    var lead = o.role === "broker" ? o.agent_id : o.broker_id;
    return rows.filter(function (r) { return r.agent_id !== ownerId && !!lead && (r.agent_id === lead || r.broker_id === lead); });
  }

  /* ---------------- the page ---------------- */
  function page(app) {
    var data = { of: "", rows: [], off: false, error: "", at: 0, loading: false }, ui = { q: "" }, bound = false;
    var esc = app.esc, icon = app.icon;
    function $(s, at) { return (at || document).querySelector(s); }
    function st() { return app.state(); }
    function office() { return app.office(); }
    function rows() { var me = app.me() || {}; return data.of !== who() ? [] : office() ? data.rows : data.rows.filter(function (r) { return r.agent_id !== me.id && r.role === "agent"; }); }
    function who() { var me = app.me(); return me ? String(me.id || "demo") + "|" + me.role : ""; }
    function find(id) { return data.of === who() ? data.rows.filter(function (r) { return String(r.agent_id) === String(id); })[0] || null : null; }
    function missing(e) { return /does not exist|schema cache|PGRST20|could not find|42883/i.test(String((e && ((e.code || "") + " " + (e.message || e))) || "")); }

    async function load() {
      if (!app.may()) return true;
      var mine = who(); data.loading = true;
      try {
        var got = await app.call("agent_sites_list");
        if (who() !== mine) return true;
        data = { of: mine, rows: Array.isArray(got) ? got : [], off: false, error: "", at: Date.now(), loading: false };
      } catch (e) {
        data.loading = false;
        if (who() !== mine) return true;
        // Before migration 0032 the page says so and everything else works as before.
        if (missing(e)) { data = { of: mine, rows: [], off: true, error: "", at: Date.now(), loading: false }; return true; }
        data.error = app.friendly(String((e && e.message) || e)); throw e;
      }
      return true;
    }
    async function again() { try { await load(); } catch (e) { app.toast(esc(data.error), "err"); } app.render({ keepScroll: true }); }

    function url(r) { return r.slug ? app.pageUrl(r.slug) : ""; }
    function photo(r) { return /^https:\/\//.test(r.photo || "") ? '<img src="' + esc(r.photo) + '" alt="" loading="lazy" onerror="this.remove()">' : ""; }

    /* One page: what to do, how it does, and what can be changed. inside: drawn inside the person's own record. */
    function box(r, inside) {
      var P = app.clients(), R = app.records(), id = esc(r.agent_id), n = next(r, office(), app.day), me = first(r.name), btn = "";
      var b = function (attr, words, cls, ic) { return '<button type="button" class="btn ' + (cls || "btn-ghost") + '" ' + attr + '="' + id + '">' + (ic ? icon(ic, 15) + " " : "") + esc(words) + "</button>"; };
      if (n) {
        if (n.act === "licence" && !inside) btn = b("data-licence-check", r.licence_no ? "Write down the new check" : "Write down the check", "btn-primary", "shield");
        else if (n.act === "licence-broker") btn = '<button type="button" class="btn btn-primary" data-licence-check="' + esc(r.broker_id) + '">' + icon("shield", 15) + " Write down the check</button>";
        else if (n.act === "mine") btn = '<button type="button" class="btn btn-primary" data-office-go="website">' + icon("shield", 15) + " Open My page</button>";
        else if (n.act === "confirm") btn = b("data-site-yes", "Yes, they are on my team", "btn-primary", "check") + b("data-site-no", "No, they are not");
        else if (n.act === "release") btn = b("data-site-release", "Put it back", "btn-primary", "refresh");
        else if (n.act === "people" && !inside) btn = '<button type="button" class="btn btn-primary" data-office-open="' + esc("people|approved|" + r.name) + '">' + icon("users", 15) + " Open them in People</button>";
      }
      var html = n && !(inside && (n.act === "licence" || n.act === "people")) ? R.next(n, btn) : "";
      if (r.published_at) html += R.figures([["Page views", app.number(r.views), "In the last 30 days"], ["Taps to contact", app.number(r.taps), "Call, chat or save"], ["Messages", app.number(r.messages), "Sent from the page"], ["Listings shown", app.number(r.listings), ""]]);
      html += P.facts([["Website", r.slug && r.state === "live" ? '<a href="' + esc(url(r)) + '" target="_blank" rel="noopener">' + esc(url(r).replace(/^https?:\/\//, "")) + "</a>" : esc(stateWords(r))],
        ["Hidden because", r.state === "hidden" && !(n && n.title === "Visitors cannot see this page") ? esc(because(r)) : ""],
        ["Broker", r.role === "agent" ? esc(r.broker || "Nobody yet") + (r.broker && r.licence_no ? (r.broker_ok ? ", confirmed" : ", has not said yes yet") : "") : ""],
        ["Licence", inside ? "" : r.licence_until ? (out(r) ? "Ran out on " : "Good until ") + esc(app.day(r.licence_until)) : "Not checked yet"]]);
      var more = (r.slug && r.state === "live" ? '<a class="btn btn-ghost" href="' + esc(url(r)) + '" target="_blank" rel="noopener">' + icon("eye", 15) + " Open the page</a>" + '<button type="button" class="btn btn-ghost" data-market-this="agent|' + esc(r.slug) + '">' + icon("target", 15) + " Market this</button>" + b("data-site-link", "Copy the link", "", "link") : "") +
        (!inside && office() && !(n && n.act === "licence") ? b("data-licence-check", r.licence_no ? "Update the licence check" : "Write down the licence check", "", "shield") : "") +
        (r.published_at && r.state !== "held" ? b("data-site-hold", "Take the page down", "btn-ghost danger", "x") : "");
      if (!office() && r.role === "agent" && r.licence_no && r.broker_ok) more += b("data-site-no", me + " left my team");
      return html + (more ? '<div class="office-buttons">' + more + "</div>" : "");
    }
    function item(r) {
      return '<button type="button" class="btn btn-ghost office-back" data-site-back>' + icon("back", 16) + ' Back to the list</button><div class="office-item-head"><div><h2>' + esc(r.name) + "</h2><p>" + esc(app.role(r.role).replace(/\s*\(.*\)/, "") + (r.broker ? ", under " + r.broker : "")) + "</p></div>" +
        '<span class="site-face">' + icon("users", 22) + photo(r) + "</span></div>" + box(r, false);
    }
    function shown() {
      var show = st().sitesShow, all = rows(), has = SHOWS.filter(function (s) { return s[0] === show && (s[0] === "all" || all.some(function (r) { return isIn(r, s[0], office()); })); }).length;
      return has ? show : all.some(function (r) { return needsYou(r, office()); }) ? "you" : "all";
    }
    function results() {
      var P = app.clients(), R = app.records(), show = shown(), all = rows();
      if (data.off) return P.empty("This page is not switched on yet", app.notReady("The list of agent websites", "migration 0032"), "");
      if (data.of !== who() && !data.error) return '<p class="dim" role="status">Getting the list…</p>';
      if (data.error && !all.length) return P.empty("The list could not load", "Check your internet, then try again.", '<button type="button" class="btn btn-ghost" data-site-again>' + icon("refresh", 15) + " Try again</button>");
      if (!all.length) return office() ? P.empty("No brokers or agents yet", "People you let in as a broker or an agent show here.", '<button type="button" class="btn btn-ghost" data-office-go="people">Open People</button>') : P.empty("Nobody works under you yet", "Ask our office to add your agents. Each one gets a page of their own.", "");
      var list = all.filter(function (r) { return isIn(r, show, office()) && (!ui.q || (r.name + " " + (r.broker || "")).toLowerCase().indexOf(ui.q) >= 0); });
      if (!list.length) return P.empty("Nobody matches", "Try a shorter name, or choose Everyone.", "");
      var mine = list.filter(function (r) { return r.agent_id === st().sitePick; })[0], here = mine || list[0];
      return P.split(R.rowList([{ id: "sites", rows: list.map(function (r) { var f = flag(r, office()); return { id: r.agent_id, title: r.name, side: r.state === "live" ? "Live" : "", sub: app.role(r.role).replace(/\s*\(.*\)/, "") + (r.state === "live" ? ", " + plural(Number(r.views), "view") + " in 30 days" : ""), flag: f.text, late: f.late, photo: photo(r), photoIcon: "users" }; }) }],
        { open: "data-site-open", here: here.agent_id }), item(here), !!mine, here.name);
    }
    function render() {
      var all = rows(), n = function (s) { return all.filter(function (r) { return isIn(r, s, office()); }).length; };
      if (data.of !== who() && !data.loading && !app.busy()) setTimeout(function () { again(); }, 0);
      return '<section class="office-clients office-sites"><div class="hero"><div><h1>Agent websites</h1><p>' + (office() ? "Every broker and agent can have a page of their own. See who is live, who is hidden and why." : "The pages of the people who work under you.") + "</p></div></div>" +
        (all.length ? app.records().shows("Which pages to show", "data-sites-show", shown(), SHOWS.map(function (s) { return [s[0], s[1], n(s[0])]; })) : "") +
        (all.length > 6 || ui.q ? '<div class="office-look"><label class="field"><span>Search</span><input class="input" id="sites-search" type="search" placeholder="Name or broker" autocomplete="off" value="' + esc(ui.q) + '"></label></div>' : "") +
        '<div id="sites-results">' + results() + "</div></section>";
    }

    /* ---------------- what a tap does ---------------- */
    async function act(fn, args, said) {
      try { await app.call(fn, args); app.toast(esc(said)); await again(); }
      catch (e) { app.toast("Not saved: " + esc(app.friendly(String((e && e.message) || e))), "err"); }
    }
    async function answer(id, yes) {
      var r = find(id); if (!r) return;
      if (!yes && !(await app.confirm({ title: first(r.name) + " does not work under you?", message: "Their website is hidden, and our office is told so it can choose the right broker.", danger: true, confirmLabel: "They are not on my team", cancelLabel: "Go back" }))) return;
      await act("agent_broker_confirm", { p_agent: id, p_yes: yes }, yes ? "Thank you. " + r.name + " is confirmed." : "Our office was told.");
    }
    async function hold(id) {
      var r = find(id); if (!r) return;
      var why = await app.confirm({ title: "Take down the page of " + r.name + "?", message: "Visitors stop seeing it right away. Nothing is deleted, and you can put it back.", danger: true, requireReason: true, reasonLabel: "Why? They will read this", confirmLabel: "Take it down", cancelLabel: "Leave it up" });
      if (why) await act("agent_site_hold", { p_agent: id, p_note: String(why) }, "The page is down. " + first(r.name) + " was told why.");
    }

    /* Whose access ends, and who takes over the clients who are still waiting. Answers true once it is done. null: the
       database does not know this yet (before migration 0032), so the caller does it the old way. */
    async function stop(u, people) {
      var work;
      try { work = await app.call("admin_open_work", { p_user: u.id }); } catch (e) { if (missing(e)) return null; app.toast("Could not look up what they are working on: " + esc(app.friendly(String((e && e.message) || e))), "err"); return false; }
      work = work || {};
      var name = u.full_name || u.email || "This person", leads = Number(work.leads) || 0, homes = Number(work.listings) || 0, agents = Number(work.agents) || 0;
      // The agents of a broker always need somebody to work under, and an agent cannot lead them (migration 0033).
      var lead = app.flowOn() && agents > 0, must = leads > 0 || lead;
      var pool = people.filter(function (x) { return x.id !== u.id && x.registration_status === "approved" && (lead ? ["super-admin", "broker"] : ["super-admin", "broker", "agent"]).indexOf(x.role) >= 0; })
        .sort(function (a, b) { return (b.id === u.broker) - (a.id === u.broker) || String(a.full_name || a.email).localeCompare(String(b.full_name || b.email)); });
      var ov = document.createElement("div"), waiting = [lead ? plural(agents, "agent") : "", leads ? plural(leads, "open client") : "", homes ? plural(homes, "listing") + " on the website" : ""].filter(Boolean).join(" and ").replace(/ and (?=.* and )/, ", ");
      ov.className = "modal-overlay"; ov.id = "sa-modal";
      ov.innerHTML = '<div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="sa-title"><div class="modal-head"><h3 id="sa-title">Take away the access of ' + esc(name) + '?</h3><button class="icon-btn" data-sa-cancel aria-label="Close">&times;</button></div>' +
        '<div class="modal-body"><p>' + esc(first(name)) + " can no longer sign in" + (u.role === "broker" || u.role === "agent" ? ", and their website stops showing" : "") + ". Their records stay, and you can let them back in later.</p>" +
        (waiting ? '<div class="field"><label for="sa-to">Who takes over their ' + esc(waiting) + '?</label><select class="input" id="sa-to"><option value="">' + (must ? "Choose a person" : "Nobody for now") + "</option>" +
          pool.map(function (x) { return '<option value="' + esc(x.id) + '"' + (leads && x.id === u.broker ? " selected" : "") + ">" + esc((x.full_name || x.email) + " (" + app.role(x.role) + ")") + "</option>"; }).join("") + "</select>" +
          (lead ? '<span class="field-hint">Their agents, the customers of the whole team and the listings they handle go to this person.</span>' : leads ? '<span class="field-hint">Their clients are still waiting for an answer, so somebody has to take them.</span>' : "") + "</div>" : "") +
        (homes ? '<label class="site-check"><input type="checkbox" id="sa-homes" checked> Give them the ' + (homes === 1 ? "listing" : homes + " listings") + " too</label>" : "") +
        (agents && !lead ? '<div class="notice-banner">' + icon("alert", 14) + " <span>" + esc(plural(agents, "agent works", "agents work")) + " under " + esc(first(name)) + ". Choose another broker for " + (agents === 1 ? "them" : "each") + " in People, or their " + (agents === 1 ? "website stays" : "websites stay") + " hidden.</span></div>" : "") +
        '<p class="lc-error" role="alert" data-sa-error></p></div><div class="modal-foot"><button class="btn btn-ghost" data-sa-cancel>Keep access</button><button class="btn btn-danger" data-sa-ok>Take away access</button></div></div>';
      document.body.appendChild(ov);
      return new Promise(function (resolve) {
        function done(v) { document.removeEventListener("keydown", key, true); ov.remove(); resolve(v); }
        function key(e) { if (e.key === "Escape") { e.stopPropagation(); done(false); } }
        document.addEventListener("keydown", key, true);
        ($("#sa-to", ov) || $("[data-sa-cancel].btn", ov)).focus();
        ov.addEventListener("click", async function (e) {
          if (e.target === ov || e.target.closest("[data-sa-cancel]")) { done(false); return; }
          var ok = e.target.closest("[data-sa-ok]"); if (!ok) return;
          var to = ($("#sa-to", ov) || {}).value || "", err = $("[data-sa-error]", ov), take = pool.filter(function (x) { return x.id === to; })[0];
          if (must && !to) { err.textContent = "Choose who takes over first."; $("#sa-to", ov).focus(); return; }
          ok.disabled = true; err.textContent = "";
          try {
            var got = (await app.call("admin_stop_access", { p_user: u.id, p_to: to || null, p_listings: !!(to && $("#sa-homes", ov) && $("#sa-homes", ov).checked) })) || {};
            var moved = [lead && take ? plural(agents, "agent") : "", Number(got.leads) ? plural(Number(got.leads), "client") : "", Number(got.listings) ? plural(Number(got.listings), "listing") : ""].filter(Boolean).join(" and ").replace(/ and (?=.* and )/, ", ");
            app.toast(esc(name) + " can no longer sign in." + (moved && take ? " " + esc(moved + " went to " + (take.full_name || take.email)) + "." : ""));
            done(true);
          } catch (x) { ok.disabled = false; err.textContent = app.friendly(String((x && x.message) || x)); }
        });
      });
    }

    /* On whose pages a listing shows. l: {id, title, owner}. */
    function mayShow(l) { return data.of === who() && !data.off && (office() || data.rows.some(function (r) { return r.agent_id === l.owner; })) && team(data.rows, l.owner).length > 0; }
    async function pages(l) {
      var list = team(data.rows, l.owner), on;
      try { on = (await app.call("listing_shown_on", { p_listing: l.id })) || []; } catch (e) { app.toast("Could not open this: " + esc(app.friendly(String((e && e.message) || e))), "err"); return; }
      var ov = document.createElement("div"); ov.className = "modal-overlay"; ov.id = "lp-modal";
      ov.innerHTML = '<div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="lp-title"><div class="modal-head"><h3 id="lp-title">Whose pages show this listing?</h3><button class="icon-btn" data-lp-cancel aria-label="Close">&times;</button></div>' +
        '<div class="modal-body"><p>' + esc(l.title || "This listing") + " is always on the page of the person it belongs to. Tick who else may show it. A question about it still goes to the broker who handles it.</p>" +
        '<div class="site-tick-list">' + list.map(function (r) { return '<label class="site-check"><input type="checkbox" value="' + esc(r.agent_id) + '"' + (on.indexOf(r.agent_id) >= 0 ? " checked" : "") + "> <span>" + esc(r.name) + (r.state === "live" ? "" : ' <span class="dim">(' + esc(stateWords(r).toLowerCase()) + ")</span>") + "</span></label>"; }).join("") + "</div>" +
        '<p class="lc-error" role="alert" data-lp-error></p></div><div class="modal-foot"><button class="btn btn-ghost" data-lp-cancel>Cancel</button><button class="btn btn-primary" data-lp-ok>' + icon("check", 15) + " Save</button></div></div>";
      document.body.appendChild(ov);
      ov.addEventListener("click", async function (e) {
        if (e.target === ov || e.target.closest("[data-lp-cancel]")) { ov.remove(); return; }
        var ok = e.target.closest("[data-lp-ok]"); if (!ok) return;
        var now = Array.prototype.map.call(ov.querySelectorAll("input:checked"), function (x) { return x.value; }), known = list.map(function (r) { return r.agent_id; });
        var change = now.filter(function (x) { return on.indexOf(x) < 0; }).map(function (x) { return [x, true]; }).concat(on.filter(function (x) { return known.indexOf(x) >= 0 && now.indexOf(x) < 0; }).map(function (x) { return [x, false]; }));
        ok.disabled = true;
        try {
          for (var i = 0; i < change.length; i++) await app.call("listing_show_on", { p_listing: l.id, p_agent: change[i][0], p_on: change[i][1] });
          ov.remove(); app.toast(!change.length ? "Nothing changed" : now.length ? "Saved. It shows on " + plural(now.length, "more page") + "." : "Saved. It shows on its own page only."); if (change.length) again();
        } catch (x) { ok.disabled = false; $("[data-lp-error]", ov).textContent = app.friendly(String((x && x.message) || x)); }
      });
    }
    /* The office gives a listing to another broker or agent for good. */
    async function handOver(l) {
      var list = data.rows.filter(function (r) { return r.agent_id !== l.owner; });
      if (!list.length) { app.toast("There is nobody to give it to yet", "err"); return; }
      var to = await app.confirm({ title: "Give this listing to somebody else?", message: (l.title || "This listing") + " moves to the person you choose. They can change it, and questions about it go to them or their broker.", confirmLabel: "Give it to them", cancelLabel: "Leave it", pick: { label: "Who handles it from now on", options: list.map(function (r) { return [r.agent_id, r.name + (r.role === "agent" ? " (agent" + (r.broker ? ", under " + r.broker : "") + ")" : " (broker)")]; }) } });
      if (!to) return;
      try { await app.call("listing_hand_over", { p_listing: l.id, p_to: to }); app.toast("The listing is with " + esc((find(to) || {}).name || "them") + " now."); await app.listingsAgain(); await again(); }
      catch (e) { app.toast("Not moved: " + esc(app.friendly(String((e && e.message) || e))), "err"); }
    }

    function pick(id) { st().sitePick = id; app.pick("#sites-results", "sites", results); }
    function bind() {
      if (bound) return; bound = true;
      document.addEventListener("click", function (e) {
        var hit = function (a) { var t = e.target.closest("[" + a + "]"); return t ? t.getAttribute(a) : null; }, v;
        if (!e.target.closest) return;
        if ((v = hit("data-sites-show")) != null) { st().sitesShow = v; st().sitePick = null; app.save(); app.render(); }
        else if ((v = hit("data-site-open")) != null) pick(v);
        else if (e.target.closest("[data-site-back]")) { st().sitePick = null; app.save(); app.render(); }
        else if (e.target.closest("[data-site-again]")) again();
        else if ((v = hit("data-site-yes")) != null) answer(v, true);
        else if ((v = hit("data-site-no")) != null) answer(v, false);
        else if ((v = hit("data-site-hold")) != null) hold(v);
        else if ((v = hit("data-site-release")) != null) act("agent_site_release", { p_agent: v }, "The page is back.");
        else if ((v = hit("data-site-link")) != null) app.copy(url(find(v) || {}), "Link copied");
      });
      document.addEventListener("input", function (e) {
        if (!e.target || e.target.id !== "sites-search") return;
        ui.q = e.target.value.trim().toLowerCase(); st().sitePick = null; app.swap("#sites-results", "sites", results());
      });
    }
    return { load: load, again: again, render: render, bind: bind, find: find, box: function (id) { var r = find(id); return r ? box(r, true) : ""; }, stop: stop, mayShow: mayShow, pages: pages, handOver: handOver,
      tasks: function () { return data.off ? [] : tasks(rows(), office()); }, off: function () { return data.off; }, live: function () { return data.of === who() ? data.rows.filter(function (r) { return r.state === "live"; }) : []; } };
  }

  /* Answers for the demo account, kept in memory. */
  function demo() {
    var day = function (n) { return new Date(Date.now() + n * 86400000 + 8 * 3600000).toISOString().slice(0, 10); };
    var base = { role: "agent", broker_id: "demo-approved-2", broker: "Marco Villanueva", slug: null, published_at: null, photo: "", why: [], held_note: null, can_release: false, asked_at: null, ask: null, broker_ok: true, has_draft: false, views: 0, taps: 0, messages: 0, listings: 0 };
    var make = function (x) { return Object.assign({}, base, x); }, on = {};
    var all = [
      make({ agent_id: "demo-approved-1", name: "Ana Lopez", state: "off", licence_no: null, licence_until: null, licence_days: null, asked_at: new Date().toISOString(), ask: { licence_no: "0041772", prc_name: "Ana Rosario Lopez", valid_until: day(400) }, broker_ok: false, has_draft: true }),
      make({ agent_id: "demo-approved-2", name: "Marco Villanueva", role: "broker", broker_id: null, broker: null, state: "live", slug: "marco-villanueva", published_at: new Date(Date.now() - 40 * 86400000).toISOString(), licence_no: "0012345", licence_until: day(21), licence_days: 21, views: 118, taps: 17, messages: 5, listings: 4 }),
      make({ agent_id: "demo-site-3", name: "Joel Ramos", state: "off", licence_no: "0038120", licence_until: day(260), licence_days: 260, broker_ok: false, has_draft: true, listings: 1 })
    ];
    var at = function (id) { return all.filter(function (r) { return r.agent_id === id; })[0] || {}; };
    return {
      agent_sites_list: function () { return JSON.parse(JSON.stringify(all)); },
      agent_broker_confirm: function (a) { at(a.p_agent).broker_ok = !!a.p_yes; },
      agent_site_hold: function (a) { Object.assign(at(a.p_agent), { state: "held", held_note: a.p_note, can_release: true }); },
      agent_site_release: function (a) { Object.assign(at(a.p_agent), { state: "live", held_note: null, can_release: false }); },
      agent_licence_saved: function (id, row) { Object.assign(at(id), { licence_no: row.licence_no, licence_until: row.valid_until, licence_days: Math.round((new Date(row.valid_until) - new Date(day(0))) / 86400000), asked_at: null, ask: null, broker_ok: at(id).role !== "agent" || !!row.broker_accepted }); },
      admin_open_work: function () { return { leads: 0, listings: 0, agents: 0 }; },
      admin_stop_access: function () { return { leads: 0, listings: 0, agents: 0 }; },
      listing_shown_on: function () { return []; }, listing_show_on: function () { return null; }, listing_hand_over: function () { return null; }
    };
  }

  return { SHOWS: SHOWS, next: next, flag: flag, needsYou: needsYou, isIn: isIn, stateWords: stateWords, tasks: tasks, team: team, page: page, demo: demo };
});
