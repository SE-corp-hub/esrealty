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
  function stepAt(stage) { for (var i = 0; i < STEPS.length; i++) if (STEPS[i][0] === stage) return i; return 0; }

  /* What to do next on a sale. s: {stage, papers: names still missing for the deed, paid: the
     commission came in, voided}. act says which button does it. */
  function saleNext(s) {
    if (s.voided) return { title: "This sale is cancelled", text: "It is out of every total. Bring it back to go on with it.", act: "restore", label: "Bring it back" };
    if (s.stage === "cts" && s.papers.length) return { title: "Get " + plural(s.papers.length, "more paper") + " for the deed", text: "Tick each one when you have it.", papers: true };
    if (s.stage === "cts") return { title: "Sign the Deed of Absolute Sale", text: "Every paper it needs is ticked.", act: "advance", label: "The deed is signed" };
    if (s.stage === "doas") return { title: "Pay the taxes and move the title", text: "Finish when the buyer has the title and the keys.", act: "advance", label: "The sale is finished" };
    if (s.stage === "done") return s.paid ? { title: "Finished, and the commission is in" } : { title: "Collect the commission", act: "paid", label: "The commission is in" };
    return { title: "Sign the Contract to Sell", text: "The buyer has reserved. Agree the terms and sign.", act: "advance", label: "The contract is signed" };
  }
  function saleFlag(s) {
    if (s.voided) return "Cancelled";
    if (s.stage === "cts") return s.papers.length ? plural(s.papers.length, "paper") + " still needed" : "Ready for the deed";
    if (s.stage === "done") return s.paid ? "" : "Commission not in yet";
    return "";
  }
  var SALE_SHOWS = [["open", "In progress"], ["done", "Finished"], ["void", "Cancelled"]];
  function saleShow(s) { return s.voided ? "void" : s.stage === "done" ? "done" : "open"; }
  function saleGroups(rows, show) {
    var list = rows.filter(function (r) { return saleShow(r) === show; });
    if (show !== "open") return list.length ? [{ id: show, title: show === "done" ? "Finished" : "Cancelled", rows: list }] : [];
    return STEPS.slice(0, 3).map(function (st) { return { id: st[0], title: st[1], rows: list.filter(function (r) { return r.stage === st[0]; }) }; }).filter(function (g) { return g.rows.length; });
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
    /* The box that says what to do next. n: {title, text}; inner and buttons are ready HTML. */
    function next(n, buttons, inner) {
      return '<div class="office-next" data-next><span>Next step</span><b>' + esc(n.title) + "</b>" + (n.text ? "<p>" + esc(n.text) + "</p>" : "") + (inner || "") + (buttons ? '<div class="office-buttons">' + buttons + "</div>" : "") + "</div>";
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

  return { STEPS: STEPS, stepAt: stepAt, saleNext: saleNext, saleFlag: saleFlag, SALE_SHOWS: SALE_SHOWS, saleShow: saleShow, saleGroups: saleGroups,
    payGroups: payGroups, payNext: payNext, LISTING_SHOWS: LISTING_SHOWS, listingLook: listingLook, listingIn: listingIn, listingCounts: listingCounts, listingNext: listingNext,
    UNIT_SHOWS: UNIT_SHOWS, unitState: unitState, unitNext: unitNext, unitFlag: unitFlag, minutes: minutes, plural: plural, painter: painter };
});
