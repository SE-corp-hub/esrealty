/* The Properties and Money pages of the staff back office (redesign step 3, 2026-12-30).
 *
 * What can be worked out without the app: the next step of a sale, a commission or a listing,
 * which group a record belongs to, and how a row, a step bar or a set of figures looks. js/app.js
 * passes the records in and does what a tap asks for. The list with the picked item beside it, the
 * folds and the empty boxes are drawn by js/office_clients.js, so every page looks the same.
 *
 * UMD: the browser gets window.ESREALTY_RECORDS, Node gets the same object for the test. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ESREALTY_RECORDS = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  function plural(n, one, many) { return n + " " + (n === 1 ? one : many || one + "s"); }

  /* ---------------- a sale ---------------- */
  var STEPS = [["reservation", "Reserved"], ["cts", "Contract to Sell"], ["doas", "Deed of Sale"], ["done", "Finished"]];
  // A rental goes through the same four steps under its own names: no contract to sell, no deed.
  var RENT_STEPS = { reservation: "Agreed", cts: "Lease signed", doas: "Moved in", done: "Finished" };
  function stepName(stage, rent) { var s = STEPS[stepAt(stage)]; return rent ? RENT_STEPS[s[0]] : s[1]; }
  function stepAt(stage) { for (var i = 0; i < STEPS.length; i++) if (STEPS[i][0] === stage) return i; return 0; }

  /* What to do next on a sale. s: {stage, papers: names still missing for the deed, paid: the
     commission came in, voided}. act says which button does it. */
  function saleNext(s) {
    if (s.voided) return { title: "This sale is cancelled", text: "It is out of every total. Bring it back to go on with it.", act: "restore", label: "Bring it back" };
    if (s.noPrice && s.stage !== "done") return s.rent ? { title: "Add the monthly rent", text: "The commission is worked out from it.", act: "edit", label: "Add the rent" }
      : { title: "Add the price", text: "The payments, the taxes and the commission are worked out from it.", act: "edit", label: "Add the price" };
    if (s.rent && s.stage === "cts") return { title: "Give the keys", text: "The lease is signed. Move the tenant in.", act: "advance", label: "They moved in" };
    if (s.rent && s.stage === "doas") return { title: "Close the rental", text: "Keep it under Rentals too if the office looks after the place.", act: "advance", label: "The rental is finished" };
    if (s.rent && s.stage !== "done") return { title: "Sign the lease", text: "The tenant and the owner agreed. Write the terms and sign.", act: "advance", label: "The lease is signed" };
    if (s.stage === "cts" && s.papers.length) return { title: "Get " + plural(s.papers.length, "more paper") + " for the deed", text: "Tick each one when you have it.", papers: true };
    if (s.stage === "cts") return { title: "Sign the Deed of Absolute Sale", text: "Every paper it needs is ticked.", act: "advance", label: "The deed is signed" };
    if (s.stage === "doas") return { title: "Pay the taxes and move the title", text: "Finish when the buyer has the title and the keys.", act: "advance", label: "The sale is finished" };
    if (s.stage === "done") return s.paid ? { title: "Finished, and the commission is in" } : { title: "Collect the commission", act: "paid", label: "The commission is in" };
    return { title: "Sign the Contract to Sell", text: "The buyer has reserved. Agree the terms and sign.", act: "advance", label: "The contract is signed" };
  }
  function saleFlag(s) {
    if (s.voided) return "Cancelled";
    if (s.rent && s.stage !== "done") return stepName(s.stage, true);
    if (s.stage === "cts") return s.papers.length ? plural(s.papers.length, "paper") + " still needed" : "Ready for the deed";
    if (s.stage === "done") return s.paid ? "" : "Commission not in yet";
    return "";
  }
  var SALE_SHOWS = [["open", "In progress"], ["done", "Finished"], ["void", "Cancelled"]];
  function saleShow(s) { return s.voided ? "void" : s.stage === "done" ? "done" : "open"; }
  function saleGroups(rows, show) {
    var list = rows.filter(function (r) { return saleShow(r) === show; });
    if (show !== "open") return list.length ? [{ id: show, title: show === "done" ? "Finished" : "Cancelled", rows: list }] : [];
    return STEPS.slice(0, 3).map(function (st) { return { id: st[0], title: st[1], rows: list.filter(function (r) { return r.stage === st[0] && !r.rent; }) }; }).concat({ id: "rent", title: "Rentals", rows: list.filter(function (r) { return r.rent; }) }).filter(function (g) { return g.rows.length; });
  }

  /* ---------------- a commission ---------------- */
  var PAY = [["pending", "To approve"], ["approved", "To pay"], ["paid", "Paid"]];
  function payGroups(rows) {
    return PAY.map(function (p) { return { id: p[0], title: p[1], rows: rows.filter(function (r) { return r.status === p[0]; }) }; }).filter(function (g) { return g.rows.length; });
  }
  function payNext(status, may) {
    if (status === "paid") return { title: "Paid", undo: "approved", undoLabel: "It was not paid yet" };
    if (status === "approved") return { title: "Pay each person", text: "The amounts are below, after tax.", to: may ? "paid" : "", label: "Everyone is paid", undo: "pending", undoLabel: "Take back the approval" };
    return { title: may ? "Check the shares, then approve" : "Waiting for approval", to: may ? "approved" : "", label: "Approve" };
  }

  /* ---------------- a listing ---------------- */
  var LOOK_AFTER = 75; // the days after which the server's own reminder goes out
  var LISTING_SHOWS = [["all", "All"], ["live", "On the website"], ["draft", "Not on the website"], ["look", "Needs a look"], ["gone", "Sold"]];
  /* l: {status, live, idle: days since it was last saved, autoOff, photo, price, mine} */
  function listingLook(l) {
    if (l.status === "sold") return "";
    if (l.autoOff) return "Taken off after 90 days without a change";
    if (l.live && (l.status === "available" || l.status === "rfo") && l.idle >= LOOK_AFTER) return "Not changed for " + l.idle + " days";
    if (!l.price) return "No price yet";
    if (!l.photo) return "No photo yet";
    return "";
  }
  function listingIn(l, show) {
    if (show === "live") return l.live && l.status !== "sold";
    if (show === "draft") return !l.live && l.status !== "sold";
    if (show === "look") return !!listingLook(l);
    if (show === "gone") return l.status === "sold";
    return true;
  }
  function listingCounts(rows) {
    var n = {};
    LISTING_SHOWS.forEach(function (s) { n[s[0]] = rows.filter(function (r) { return listingIn(r, s[0]); }).length; });
    return n;
  }
  function listingNext(l) {
    var why = listingLook(l);
    if (l.status === "sold") return { title: "Sold" };
    if (!l.price) return { title: "Add the price", text: "Visitors skip a listing with no price.", act: "edit", label: "Add the price" };
    if (!l.photo) return { title: "Add photos", text: "A listing with photos gets opened far more often.", act: "edit", label: "Add photos" };
    if (l.autoOff) return { title: "Ask the owner if it is still for sale", text: why + ".", act: "publish", label: "Yes, put it back on the website" };
    if (!l.live) return { title: "Put it on the website", text: "Only you and the office can see it now.", act: "publish", label: "Put it on the website" };
    if (why) return { title: "Ask the owner if it is still for sale", text: why + ".", act: "fresh", label: "Yes, it is still for sale" };
    if (l.status === "reserved") return { title: "Reserved. Follow the sale", text: "Mark it sold when the deed is signed." };
    return { title: "Share it", text: "It is on the website. A post brings more people to it.", act: "ad", label: "Copy a post to share" };
  }

  /* ---------------- a unit of a pre-selling project ---------------- */
  var UNIT_SHOWS = [["", "All"], ["available", "Free"], ["reserved", "Reserved"], ["sold", "Sold"], ["blocked", "Held back"]];
  function unitState(s) { for (var i = 1; i < UNIT_SHOWS.length; i++) if (UNIT_SHOWS[i][0] === s) return UNIT_SHOWS[i][1]; return "Free"; }
  /* u: {status, payments: how many are planned, due: {what, amount, days} the next one not paid, papers: names not ticked, sale: it has a record in Sales} */
  function unitNext(u) {
    if (u.status === "blocked") return { title: "Held back from selling", act: "available", label: "Open it for sale" };
    if (u.status !== "reserved" && u.status !== "sold") return { title: "Free to sell", text: "Reserve it when a buyer pays the reservation fee.", act: "reserve", label: "Reserve it for a buyer" };
    if (!u.payments) return { title: "Plan the payments", text: "Set the down payment and the loan once. Each due date is then worked out.", act: "plan", label: "Plan the payments" };
    if (u.due) return { title: (u.due.days < 0 ? "Collect " : "Next payment: ") + u.due.amount, text: u.due.what + (u.due.days < 0 ? ", late by " + plural(-u.due.days, "day") : u.due.days === 0 ? ", due today" : ", due in " + plural(u.due.days, "day")) + ".", act: "paid", label: "It is paid", late: u.due.days < 0 };
    if (u.status === "reserved") return { title: "Everything is paid", text: "Mark the unit as sold.", act: "sold", label: "Mark it as sold" };
    if (!u.sale && u.papers.length) return { title: "Get the next paper: " + u.papers[0], text: "Tick it below when it is signed." };
    return { title: "Sold and paid" };
  }
  function unitFlag(u) {
    if (u.status !== "reserved" && u.status !== "sold") return "";
    if (!u.payments) return "No payment plan yet";
    return u.due && u.due.days < 0 ? "Payment late by " + plural(-u.due.days, "day") : "";
  }

  /* ---------------- rentals ---------------- */
  function late(days) { return days > 0 ? "late by " + plural(days, "day") : "due today"; }
  /* A lease and its money. r: {name, sent: words for what the tenant says they paid, late: words for what is overdue,
     bills: how many, days: how late the oldest is, state: from the ledger, due: words, dueOn: words, nextOn: words} */
  var RENT_GROUPS = [["check", "To check"], ["late", "Late"], ["due", "Due this month"], ["ok", "Paid up"]];
  function rentIn(r) { return r.sent ? "check" : r.late ? "late" : r.state === "due" ? "due" : "ok"; }
  function rentFlag(r) { var g = rentIn(r); return g === "check" ? "Says " + r.sent + " was sent" : g === "late" ? late(r.days).replace(/^l/, "L").replace(/^d/, "D") : g === "due" ? "Due " + r.dueOn : ""; }
  function rentNext(r) {
    var g = rentIn(r);
    if (g === "check") return { title: "Check the " + r.sent + " from " + r.name, text: "Look for the money in the account first.", act: "confirm", label: "The money came in" };
    if (g === "late") return { title: "Collect " + r.late, text: plural(r.bills, "unpaid bill") + ", the oldest " + late(r.days) + ".", act: "paid", label: "It is paid" };
    if (g === "due") return { title: r.due + " is due on " + r.dueOn, act: "paid", label: "It is paid" };
    return { title: "Paid up", text: r.nextOn ? "The next rent is due on " + r.nextOn + "." : "" };
  }
  /* A unit. u: {used, cap, fixing, listing: "", "draft" or "live", canList, late: words, days: until the lease ends or null,
     night: rented by the night (js/office_bookings_page.js home()), or null} */
  function homeFlag(u) {
    if (u.late) return "Owes " + u.late;
    if (u.night) return "";
    if (u.used && u.days != null) return "Lease ends in " + plural(u.days, "day");
    if (!u.used) return u.fixing ? "Being fixed" : "Empty";
    return u.used < u.cap ? "Room for " + (u.cap - u.used) + " more" : "";
  }
  function homeNext(u) {
    if (u.late) return { title: "Collect " + u.late, act: "rent", label: "Open the rent" };
    if (u.used && u.days != null) return { title: "The lease ends in " + plural(u.days, "day"), text: "Ask the tenant if they will stay, then write the new dates.", act: "renew", label: "Change the lease" };
    if (u.used) return { title: "Rented and paid up" };
    if (u.night) return { title: u.night.guest ? "A guest is here until " + u.night.until : u.night.closed ? "Closed until " + u.night.until : u.night.next ? "The next guest arrives " + u.night.nextOn : "Rented by the night", text: u.night.guest && u.night.next ? "The next one arrives " + u.night.nextOn + "." : "", act: "nights", label: "Open its calendar" };
    if (u.fixing) return { title: "Being fixed", text: "Set it to vacant when the work is done.", act: "unit", label: "Change the unit" };
    if (u.listing === "draft") return { title: "Put its listing on the website", text: "The listing is written but nobody can see it yet.", act: "listing", label: "Open the listing" };
    if (u.listing || !u.canList) return { title: "Waiting for a tenant", text: u.listing ? "It is on the website." : "", act: "lease", label: "A tenant is moving in" };
    return { title: "Find a tenant", text: "Make a listing from this unit. You check it before anyone sees it.", act: "list", label: "List it for rent" };
  }
  /* A repair. m: {status, tenant: a tenant asked for it, vendor} */
  var REPAIR_GROUPS = [["asked", "Asked by tenants"], ["open", "To do"], ["doing", "Being fixed"], ["done", "Finished"]];
  function repairIn(m) { return m.status === "completed" || m.status === "closed" ? "done" : m.status === "in progress" ? "doing" : m.tenant ? "asked" : "open"; }
  function repairNext(m) {
    var g = repairIn(m);
    if (g === "done") return { title: m.status === "closed" ? "Closed" : "Finished" };
    if (g === "doing") return { title: (m.vendor || "Someone") + " is on it", text: "When it is fixed, write what it cost.", act: "fixed", label: "It is fixed" };
    return { title: m.vendor ? "Ask " + m.vendor + " to come" : "Send someone to fix it", text: m.tenant ? "The tenant then sees \u201cBeing fixed\u201d in their portal." : "", act: "doing", label: "Someone is on it" };
  }
  /* An ad. a: {draft, channel: words, views, asked, days: since its numbers were last written, or null} */
  var AD_GROUPS = [["wait", "Waiting"], ["draft", "Not posted yet"], ["out", "Posted"]];
  function adIn(a) { return a.wait ? "wait" : a.draft ? "draft" : "out"; }
  function adFlag(a) { return a.draft ? "" : a.days == null && !a.views && !a.asked ? "No numbers yet" : a.days > 7 ? "Numbers are " + plural(a.days, "day") + " old" : ""; }
  function adNext(a) {
    if (a.draft) return { title: "Post it on " + a.channel, text: "Copy the words, post them there with the photos, then come back and press \u201cI posted it\u201d.", act: "posted", label: "I posted it" };
    var old = adFlag(a);
    if (old) return { title: a.days > 7 ? "Bring its numbers up to date" : "Write down how it is doing", text: "Look on " + a.channel + " for how many saw it and how many asked.", act: "numbers", label: a.days > 7 ? "Change the numbers" : "Add the numbers" };
    if (a.views >= 100 && !a.asked) return { title: "Many saw it, nobody asked", text: "Try another first photo, or say the price and the town in the first line.", act: "numbers", label: "Change the numbers" };
    return { title: "It is running", text: "Look at its numbers again next week." };
  }
  /* "3 open, 1 reserved, 2 sold" from {available, rfo, "pre-selling", reserved, sold} */
  function stockWords(n) {
    var open = (n.available || 0) + (n.rfo || 0) + (n["pre-selling"] || 0);
    return [open ? open + " open" : "", n.reserved ? n.reserved + " reserved" : "", n.sold ? n.sold + " sold" : ""].filter(Boolean).join(", ");
  }
  function grouped(rows, groups, where) {
    return groups.map(function (g) { return { id: g[0], title: g[1], rows: rows.filter(function (r) { return where(r) === g[0]; }) }; }).filter(function (g) { return g.rows.length; });
  }

  /* ---------------- time in words ---------------- */
  function minutes(m) {
    m = Math.round(Number(m));
    if (!isFinite(m) || m < 0) return "";
    if (m < 60) return plural(m, "minute");
    if (m < 60 * 36) return plural(Math.round(m / 60), "hour");
    return plural(Math.round(m / 1440), "day");
  }

  /* ---------------- drawing ---------------- */
  function painter(h) {
    var esc = h.esc, icon = h.icon, SHOWN = 40;

    /* rows: {id, title, side, sub, flag, late, photo, photoIcon}. o: {open: the attribute a tap
       carries, here, all: groups shown in full, more: the attribute of "Show more", pick: the
       attribute of a tick box, picked} */
    function row(r, o) {
      var on = r.id === o.here;
      return '<li class="office-row' + (on ? " on" : "") + '">' +
        (o.pick ? '<label class="office-tick"><input type="checkbox" aria-label="' + esc("Choose " + r.title) + '" ' + o.pick + '="' + esc(r.id) + '"' + (o.picked.indexOf(r.id) >= 0 ? " checked" : "") + "></label>" : "") +
        '<button type="button" class="office-row-open' + (r.photoIcon ? " has-photo" : "") + '" ' + o.open + '="' + esc(r.id) + '"' + (on ? ' aria-current="true"' : "") + ">" +
        (r.photoIcon ? '<span class="office-photo">' + icon(r.photoIcon, 22) + (r.photo || "") + "</span>" : "") +
        '<span class="office-row-text"><span class="office-row-top"><b>' + esc(r.title) + "</b>" + (r.side ? "<span>" + esc(r.side) + "</span>" : "") + "</span>" +
        (r.sub ? '<span class="office-row-sub">' + esc(r.sub) + "</span>" : "") +
        (r.flag ? '<span class="office-row-flag' + (r.late ? " late" : "") + '">' + esc(r.flag) + "</span>" : "") + "</span></button></li>";
    }
    function rowList(groups, o) {
      return groups.map(function (g) {
        var some = o.all && o.all[g.id] || !o.more ? g.rows : g.rows.slice(0, SHOWN);
        return '<section class="office-rows" data-group="' + esc(g.id) + '">' + (g.title ? "<h2>" + esc(g.title) + " <span>" + g.rows.length + "</span></h2>" : "") + "<ul>" + some.map(function (r) { return row(r, o); }).join("") + "</ul>" +
          (g.rows.length > some.length ? '<button type="button" class="office-more" ' + o.more + '="' + esc(g.id) + '">Show ' + (g.rows.length - some.length) + " more</button>" : "") + "</section>";
      }).join("");
    }
    /* list: [[id, label, count]]; a group with nothing in it is left out unless it is open. */
    function shows(label, attr, now, list) {
      return '<div class="office-shows" role="group" aria-label="' + esc(label) + '">' + list.filter(function (s) { return s[2] !== 0 || s[0] === now || s[3]; }).map(function (s) {
        return '<button type="button" class="office-show' + (now === s[0] ? " active" : "") + '" ' + attr + '="' + esc(s[0]) + '" aria-pressed="' + (now === s[0]) + '">' + esc(s[1]) + (s[2] == null ? "" : " <span>" + esc(s[2]) + "</span>") + "</button>";
      }).join("") + "</div>";
    }
    /* A bar of steps: done, now, still to come. Read out as a list. */
    function steps(names, at) {
      return '<ol class="office-steps">' + names.map(function (n, i) {
        return '<li class="' + (i < at ? "is-done" : i === at ? "is-now" : "") + '"' + (i === at ? ' aria-current="step"' : "") + "><i>" + (i < at ? icon("check", 14) : i + 1) + "</i><span>" + esc(n) + "</span></li>";
      }).join("") + "</ol>";
    }
    /* figures: [label, value, note, late] */
    function figures(list) {
      return '<dl class="office-sums">' + list.map(function (f) {
        return "<div" + (f[3] ? ' class="late"' : "") + "><dt>" + esc(f[0]) + "</dt><dd>" + f[1] + "</dd>" + (f[2] ? "<p>" + esc(f[2]) + "</p>" : "") + "</div>";
      }).join("") + "</dl>";
    }
    /* The box that says what to do next. n: {title, text, late, label}; inner and buttons are ready HTML. */
    function next(n, buttons, inner) {
      return '<div class="office-next' + (n.late ? " late" : "") + '" data-next><span>' + esc(n.label || "Next step") + '</span><b>' + esc(n.title) + "</b>" + (n.text ? "<p>" + esc(n.text) + "</p>" : "") + (inner || "") + (buttons ? '<div class="office-buttons">' + buttons + "</div>" : "") + "</div>";
    }
    /* Shares of one amount as a bar with its list below. parts: {name, note, value, amount}. */
    function shares(parts, total) {
      return '<div class="office-share-bar" aria-hidden="true">' + parts.map(function (p, i) { return p.value > 0 ? '<i class="s' + i + '" style="flex:' + p.value + ' 0 0"></i>' : ""; }).join("") + "</div>" +
        '<ul class="office-shares">' + parts.map(function (p, i) {
          return '<li><i class="s' + i + '"></i><div><b>' + esc(p.name) + "</b><span>" + esc(p.note) + "</span></div><b>" + esc(p.amount) + "</b></li>";
        }).join("") + (total ? '<li class="sum"><i></i><div><b>' + esc(total[0]) + "</b></div><b>" + esc(total[1]) + "</b></li>" : "") + "</ul>";
    }
    return { row: row, rowList: rowList, shows: shows, steps: steps, figures: figures, next: next, shares: shares };
  }

  /* What the server holds wins. A field only this device knows stays, and so does a row that never reached the server;
   * a row the server once gave out (its id is a server id) and no longer has is gone. */
  function fromServer(here, there) {
    var mine = {}, has = {};
    (here || []).forEach(function (r) { if (r && r.id) mine[r.id] = r; });
    var out = (there || []).map(function (r) { has[r.id] = 1; return Object.assign({}, mine[r.id], r); });
    return out.concat((here || []).filter(function (r) { return r && r.id && !has[r.id] && !/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(r.id); }));
  }

  return { fromServer: fromServer, STEPS: STEPS, stepAt: stepAt, stepName: stepName, saleNext: saleNext, saleFlag: saleFlag, SALE_SHOWS: SALE_SHOWS, saleShow: saleShow, saleGroups: saleGroups,
    payGroups: payGroups, payNext: payNext, LISTING_SHOWS: LISTING_SHOWS, listingLook: listingLook, listingIn: listingIn, listingCounts: listingCounts, listingNext: listingNext,
    RENT_GROUPS: RENT_GROUPS, rentIn: rentIn, rentFlag: rentFlag, rentNext: rentNext, homeFlag: homeFlag, homeNext: homeNext, REPAIR_GROUPS: REPAIR_GROUPS, repairIn: repairIn, repairNext: repairNext, grouped: grouped, AD_GROUPS: AD_GROUPS, adIn: adIn, adFlag: adFlag, adNext: adNext, stockWords: stockWords,
    UNIT_SHOWS: UNIT_SHOWS, unitState: unitState, unitNext: unitNext, unitFlag: unitFlag, minutes: minutes, plural: plural, painter: painter };
});
