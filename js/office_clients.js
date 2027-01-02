/* The Clients pages of the staff back office (redesign step 2, 2026-12-30): what to do next with a
 * lead, how the list is sorted and grouped, and the drawing of the list-and-item pages (Leads,
 * Inquiries, Sales scripts). No records are kept here: js/app.js hands in plain rows, so the rules
 * can be tested without a browser (tests/office_clients_node.js). Taps use the data-lead-* and
 * data-pb-* names that js/app.js already listens to. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ESREALTY_CLIENTS = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var OPEN = ["new", "contacted", "site-visit", "offer", "negotiation"];
  var STAGE = { "new": "New", contacted: "Contacted", "site-visit": "Viewing", offer: "Offer made", negotiation: "Agreeing the price", closed: "Won", lost: "Lost" };
  var SHOWS = [["open", "All open"], ["todo", "To do now"], ["closed", "Won"], ["lost", "Lost"]];

  function isOpen(l) { return OPEN.indexOf(l.status) >= 0; }
  function days(n) { return n === 1 ? "1 day" : n + " days"; }

  /* row: {id, name, want, money, status, due (days to the follow-up date, minus is late, null is none),
   * resting (follow-up put off), updated, who, request ("call" or "report": a Value Guide request), flow: whose turn it is
   * ({need, late, flag}, js/office_flow.js) or null} */
  function needsYou(r) {
    if (!isOpen(r)) return false;
    if (r.flow) return !!r.flow.need;
    if (r.request) return true;
    if (r.resting) return false;
    return r.status === "new" || (r.due != null && r.due <= 0);
  }
  /* The one line under a name that says why it is worth a look. */
  function flag(r) {
    if (!isOpen(r)) return { text: "", late: false };
    if (r.flow && r.flow.flag) return { text: r.flow.flag, late: !!r.flow.late };
    if (r.request) return { text: r.request === "report" ? "Report to send" : "Call to confirm the request", late: false };
    if (r.resting) return { text: "Resting for now", late: false };
    if (r.due != null && r.due < 0) return { text: "Follow-up " + days(-r.due) + " late", late: true };
    if (r.due === 0) return { text: "Follow up today", late: false };
    if (r.status === "new") return { text: "Not called yet", late: false };
    if (!r.who) return { text: "Nobody has this lead", late: false };
    return { text: "", late: false };
  }
  function urgency(r) { return !needsYou(r) ? 1e6 : r.flow ? (r.flow.late ? -1e6 : -0.5) : r.due != null && r.due <= 0 ? r.due : r.request ? 1 : 2; }
  function sortRows(rows) {
    return rows.slice().sort(function (a, b) { return urgency(a) - urgency(b) || String(b.updated || "").localeCompare(String(a.updated || "")); });
  }
  function counts(rows) {
    return { open: rows.filter(isOpen).length, todo: rows.filter(needsYou).length, closed: rows.filter(function (r) { return r.status === "closed"; }).length, lost: rows.filter(function (r) { return r.status === "lost"; }).length };
  }
  /* The rows to show, in groups with a heading. Words typed in the search box look through every stage. */
  function groups(rows, show, searching) {
    var sorted = sortRows(rows), by = function (ids) {
      return ids.map(function (s) { return { id: s, title: STAGE[s], rows: sorted.filter(function (r) { return r.status === s; }) }; }).filter(function (g) { return g.rows.length; });
    };
    if (searching) return by(OPEN.concat("closed", "lost"));
    if (show === "todo") { var todo = sorted.filter(needsYou); return todo.length ? [{ id: "todo", title: "To do now", rows: todo }] : []; }
    if (show === "closed" || show === "lost") return by([show]);
    return by(OPEN);
  }

  /* What to do next, in the order a person would do it. l: {status, phone, email, service, viewing
   * (the next booked viewing in words), viewingPast, convertedTo, canSell, lostWhy}. main is the one
   * filled button, other the quiet one beside it. */
  function nextStep(l) {
    var call = l.phone ? { act: "call", label: "Call now" } : l.email ? { act: "email", label: "Write an email" } : { act: "edit", label: "Add a phone or email" };
    switch (l.status) {
      case "new": return { title: l.phone ? "Call for the first time" : l.email ? "Write to them for the first time" : "Find out how to reach them", main: call, other: l.phone || l.email ? { act: "advance", label: l.phone ? "I have called" : "I have written" } : null };
      case "contacted": if (l.service) return { title: "Do the service they asked for", main: { act: "served", label: "The service is done" }, other: { act: "visit", label: "Book a viewing" } };
        return { title: "Book a viewing", main: { act: "visit", label: "Book a viewing" }, other: { act: "advance", label: "It is booked already" } };
      case "site-visit": if (l.viewing) return { title: "Viewing on " + l.viewing, main: call.act === "edit" ? null : call, other: { act: "advance", label: "They made an offer" } };
        return { title: l.viewingPast ? "Ask how the viewing went" : "Set the day of the viewing", main: l.viewingPast ? call : { act: "visit", label: "Set the day" }, other: { act: "advance", label: "They made an offer" } };
      case "offer": return { title: "Take the offer to the owner", main: { act: "advance", label: "The owner has answered" }, other: null };
      case "negotiation": return { title: "Agree the price and the terms", main: { act: "won", label: "Mark as won" }, other: null };
      case "closed": return l.convertedTo ? { title: "Won. The sale is under " + l.convertedTo, main: null, other: null } : l.canSell ? { title: "Won. Start the sale papers", main: { act: "sale", label: "Make it a sale" }, other: null } : { title: "Won", main: null, other: null };
      case "lost": return { title: "Lost" + (l.lostWhy ? ": " + l.lostWhy : ""), main: null, other: { act: "reopen", label: "Open it again" } };
    }
    return { title: "Choose a stage", main: null, other: null };
  }

  /* ---------------- drawing ---------------- */
  function painter(h) {
    var esc = h.esc, icon = h.icon, SHOWN = 40;

    /* A list on the left and the picked item on the right. A narrow screen shows one of them. */
    function split(list, item, picked, label) {
      return '<div class="office-split' + (picked ? " has-pick" : "") + '"><div class="office-list" tabindex="-1">' + list + '</div><section class="office-item" aria-label="' + esc(label) + '">' + item + "</section></div>";
    }
    function empty(title, text, button) {
      return '<div class="office-clear"><b>' + esc(title) + "</b><span>" + esc(text) + "</span>" + (button || "") + "</div>";
    }
    function shows(now, n) {
      return '<div class="office-shows" role="group" aria-label="Which leads to show">' + SHOWS.map(function (s) {
        return '<button type="button" class="office-show' + (now === s[0] ? " active" : "") + '" data-lead-show="' + s[0] + '" aria-pressed="' + (now === s[0]) + '">' + s[1] + " <span>" + n[s[0]] + "</span></button>";
      }).join("") + "</div>";
    }
    function leadRow(r, here) {
      var f = flag(r);
      return '<li class="office-row' + (r.id === here ? " on" : "") + '"><button type="button" class="office-row-open" data-lead-open="' + esc(r.id) + '"' + (r.id === here ? ' aria-current="true"' : "") + ">" +
        '<span class="office-row-top"><b>' + esc(r.name) + "</b>" + (r.money ? "<span>" + esc(r.money) + "</span>" : "") + "</span>" +
        (r.want ? '<span class="office-row-sub">' + esc(r.want) + "</span>" : "") +
        (f.text ? '<span class="office-row-flag' + (f.late ? " late" : "") + '">' + esc(f.text) + "</span>" : "") + "</button>" +
        (r.tel ? '<a class="office-task-call office-row-call" data-lead-contact="call" href="tel:' + esc(r.tel) + '" aria-label="' + esc("Call " + r.name) + '">' + icon("phone", 18) + "</a>" : "") + "</li>";
    }
    function leadList(gs, here, all) {
      return gs.map(function (g) {
        var some = all[g.id] ? g.rows : g.rows.slice(0, SHOWN);
        return '<section class="office-rows" data-stage="' + g.id + '"><h2>' + esc(g.title) + " <span>" + g.rows.length + "</span></h2><ul>" + some.map(function (r) { return leadRow(r, here); }).join("") + "</ul>" +
          (g.rows.length > some.length ? '<button type="button" class="office-more" data-lead-show-more="' + esc(g.id) + '">Show ' + (g.rows.length - some.length) + " more</button>" : "") + "</section>";
      }).join("");
    }

    var ACT = { advance: "data-lead-advance", visit: "data-lead-visit", edit: "data-lead-edit", served: "data-lead-transact", won: "data-lead-advance", sale: "data-tx-convert" };
    function stepButton(b, l, cls) {
      if (!b) return "";
      if (b.act === "call") return '<a class="btn ' + cls + '" data-lead-contact="call" href="tel:' + esc(l.tel) + '">' + icon("phone", 16) + " " + esc(b.label) + "</a>";
      if (b.act === "email") return '<a class="btn ' + cls + '" data-lead-contact="email" href="' + esc(l.mailUrl) + '" target="_blank" rel="noopener">' + icon("mail", 16) + " " + esc(b.label) + "</a>";
      if (b.act === "reopen") return '<button type="button" class="btn ' + cls + '" data-lead-stage="' + esc(l.id) + '" data-to="contacted">' + esc(b.label) + "</button>";
      return '<button type="button" class="btn ' + cls + '" ' + ACT[b.act] + '="' + esc(l.id) + '">' + esc(b.label) + "</button>";
    }
    /* quiet: another card on the page already holds the one filled button. */
    function nextBox(l, can, quiet) {
      var s = nextStep(l), f = flag(l.row), open = isOpen(l);
      return '<div class="office-next" data-lead-next><span>Next step</span><b>' + esc(s.title) + "</b>" + (f.text && (f.late || l.row.due === 0) ? '<p class="office-row-flag' + (f.late ? " late" : "") + '">' + esc(f.text) + "</p>" : "") +
        (can && (s.main || s.other) ? '<div class="office-buttons">' + stepButton(s.main, l, quiet ? "btn-ghost" : "btn-primary") + stepButton(s.other, l, "btn-ghost") + "</div>" : "") +
        (can && open ? '<div class="office-when-row"><label for="lead-follow-date">Follow up on</label><input class="input" type="date" id="lead-follow-date" data-lead-follow="' + esc(l.id) + '" value="' + esc(l.followDate) + '">' +
          [[1, "Tomorrow"], [3, "In 3 days"], [7, "In a week"]].map(function (d) { return '<button type="button" class="office-chip" data-lead-follow-in="' + d[0] + '" data-id="' + esc(l.id) + '">' + d[1] + "</button>"; }).join("") +
          (l.followNote ? '<p class="dim">' + esc(l.followNote) + "</p>" : "") + "</div>" : "") + "</div>";
    }
    function stagePick(l, can) {
      var ids = OPEN.concat("closed", "lost");
      if (!can) return '<span class="office-stage">' + esc(STAGE[l.status] || l.status) + "</span>";
      return '<label class="office-stage-pick"><span>Stage</span><select class="input" data-lead-stage-pick="' + esc(l.id) + '">' + ids.map(function (s) { return '<option value="' + s + '"' + (s === l.status ? " selected" : "") + ">" + esc(STAGE[s]) + "</option>"; }).join("") + "</select></label>";
    }
    /* rows: [label, html]; an empty value is left out, so the list holds only what is known. */
    function facts(rows) {
      var known = rows.filter(function (r) { return r[1]; });
      return known.length ? '<dl class="office-facts">' + known.map(function (r) { return "<div><dt>" + esc(r[0]) + "</dt><dd>" + r[1] + "</dd></div>"; }).join("") + "</dl>" : "";
    }
    function fold(title, html, open, attr) {
      return html ? '<details class="office-fold"' + (attr ? " " + attr : "") + (open ? " open" : "") + "><summary><span>" + esc(title) + "</span></summary>" + html + "</details>" : "";
    }

    function inquiry(x) {
      return '<li class="office-ask" data-inquiry="' + esc(x.id) + '"><div class="office-row-top"><b>' + esc(x.name) + "</b><span>" + esc(x.when) + "</span></div>" +
        '<p class="office-row-sub">' + esc(x.about) + "</p>" + (x.message ? '<p class="office-said">' + esc(x.message) + "</p>" : "") +
        '<div class="office-buttons">' + (x.done ? (x.leadId ? '<button type="button" class="btn btn-ghost" data-office-open="lead|' + esc(x.leadId) + '">Open the lead</button>' : "") + '<span class="office-done">' + icon("check", 16) + " " + esc(x.done) + "</span>"
          : '<button type="button" class="btn btn-ghost" data-inq-convert="' + esc(x.id) + '">' + icon("plus", 16) + " Make it a lead</button>") +
        (x.tel ? '<a class="btn btn-ghost" href="tel:' + esc(x.tel) + '">' + icon("phone", 16) + " Call " + esc(x.phone) + "</a>" : "") +
        (x.email ? '<a class="btn btn-ghost" href="mailto:' + esc(x.email) + '">' + icon("mail", 16) + " Email</a>" : "") + "</div>" +
        (x.tel || x.email ? "" : '<p class="office-row-flag">No phone or email was left.</p>') + "</li>";
    }
    function inquiries(list) {
      var fresh = list.filter(function (x) { return !x.done; }), done = list.filter(function (x) { return x.done; });
      if (!list.length) return empty("No inquiries yet", "When a visitor asks about one of your listings, the question shows here.");
      return (fresh.length ? '<section class="office-rows"><h2>Waiting for you <span>' + fresh.length + '</span></h2><ul>' + fresh.map(inquiry).join("") + "</ul></section>" : empty("Nothing is waiting", "Every inquiry is already in Leads.")) +
        (done.length ? fold("Already in Leads (" + done.length + ")", '<div class="office-rows"><ul>' + done.map(inquiry).join("") + "</ul></div>", !fresh.length) : "");
    }

    function scriptRow(s, here) {
      return '<li class="office-row' + (s.id === here ? " on" : "") + '"><button type="button" class="office-row-open" data-script-open="' + esc(s.id) + '"' + (s.id === here ? ' aria-current="true"' : "") + '><span class="office-row-top"><b>' + esc(s.title) + "</b></span>" +
        '<span class="office-row-sub">' + esc([s.type, s.who].filter(Boolean).join(", ")) + "</span>" + (s.status !== "active" ? '<span class="office-row-flag">' + (s.status === "archived" ? "Put away" : "Draft") + "</span>" : "") + "</button></li>";
    }
    function scriptList(list, here) {
      var order = [], by = {};
      list.forEach(function (s) { if (!by[s.stage]) { by[s.stage] = []; order.push(s.stage); } by[s.stage].push(s); });
      return order.map(function (st) { return '<section class="office-rows"><h2>' + esc(st) + " <span>" + by[st].length + "</span></h2><ul>" + by[st].map(function (s) { return scriptRow(s, here); }).join("") + "</ul></section>"; }).join("");
    }
    /* parts: [key, heading, text] */
    function script(s, write) {
      return '<button type="button" class="btn btn-ghost office-back" data-script-back>' + icon("back", 16) + " Back to the scripts</button>" +
        '<div class="office-item-head"><div><h2>' + esc(s.title) + "</h2><p>" + esc([s.stage, s.type, s.who].filter(Boolean).join(", ")) + "</p></div>" + (write ? '<button type="button" class="btn btn-ghost" data-pb-edit="' + esc(s.id) + '">' + icon("edit", 16) + " Edit</button>" : "") + "</div>" +
        (s.summary ? '<p class="office-lead-in">' + esc(s.summary) + "</p>" : "") +
        (s.parts.length ? s.parts.map(function (p) {
          return '<section class="office-script"><div class="office-row-top"><h3>' + esc(p[1]) + '</h3><button type="button" class="office-chip" data-script-copy="' + esc(p[0]) + '" data-id="' + esc(s.id) + '" aria-label="' + esc("Copy: " + p[1]) + '">' + icon("copy", 15) + " Copy</button></div><p>" + esc(p[2]).replace(/\n/g, "<br>") + "</p></section>";
        }).join("") : '<p class="dim">Nothing is written yet.</p>') +
        (write ? fold("Copy, order or remove this script", '<div class="office-buttons">' +
          '<button type="button" class="btn btn-ghost" data-pb-duplicate="' + esc(s.id) + '">Make a copy</button><button type="button" class="btn btn-ghost" data-pb-id="' + esc(s.id) + '" data-pb-move="-1">Move up</button><button type="button" class="btn btn-ghost" data-pb-id="' + esc(s.id) + '" data-pb-move="1">Move down</button>' +
          '<button type="button" class="btn btn-ghost" data-pb-archive="' + esc(s.id) + '">' + (s.status === "archived" ? "Bring it back" : "Put it away") + '</button><button type="button" class="btn btn-ghost" data-pb-delete="' + esc(s.id) + '">Delete</button></div>') : "");
    }
    return { split: split, empty: empty, shows: shows, leadList: leadList, nextBox: nextBox, stagePick: stagePick, facts: facts, fold: fold, inquiries: inquiries, scriptList: scriptList, script: script };
  }

  return { OPEN: OPEN, STAGE: STAGE, SHOWS: SHOWS, isOpen: isOpen, needsYou: needsYou, flag: flag, sortRows: sortRows, counts: counts, groups: groups, nextStep: nextStep, painter: painter };
});
