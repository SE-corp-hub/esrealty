/* The pages of the people the office serves: a buyer's or seller's list, an owner's rentals, a
 * tenant's rent. Words and layout only: js/app.js works out the amounts and passes them in, so
 * nothing here touches the records.
 *
 * UMD: the browser gets window.ESREALTY_OFFICE_HOME, Node gets the same object for
 * tests/office_home_node.js. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ESREALTY_OFFICE_HOME = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  function plural(n, one, many) { return n + " " + (n === 1 ? one : many || one + "s"); }

  /* ---------------- a tenant's rent ----------------
     r: {state: late | due | upcoming | ended | paid, owes: words, since: words, many: more than one bill is late, days, amount: words,
     on: words, starts: words} */
  function rentWords(r) {
    if (r.state === "late") return { late: true, title: "You owe " + r.owes, text: r.since ? (r.many ? "The oldest was due on " : "It was due on ") + r.since + (r.days > 0 ? ", " + plural(r.days, "day") + " ago." : ".") : "" };
    if (r.state === "ended") return r.owes ? { late: true, title: "You still owe " + r.owes, text: "This lease has ended." } : { title: "This lease has ended", text: "You owe nothing on it." };
    if (r.state === "upcoming") return { title: "Your lease starts on " + r.starts, text: r.on ? "The first rent is due on " + r.on + "." : "" };
    if (r.state === "due") return { title: r.amount + " is due on " + r.on, text: "Send a photo of the receipt after you pay, so the office can check it off." };
    return { title: "Your rent is paid", text: r.on ? "The next rent is due on " + r.on + "." : "" };
  }
  /* A payment, as the person who made it or the owner reads it. */
  function paymentWords(p) {
    if (p.status === "submitted") return "The office is checking it";
    if (p.status === "rejected") return "Not accepted" + (p.reason ? ": " + p.reason : "");
    if (p.status === "paid") return "";
    return p.label || "";
  }
  var FIX = { open: "The office has it", "in progress": "Being fixed", completed: "Fixed", closed: "Closed" };
  function repairWords(status) { return FIX[status] || FIX.open; }
  function repairOpen(status) { return status !== "completed" && status !== "closed"; }

  /* ---------------- an owner's rentals ----------------
     o: {month: words for the rent that came in, late: tenants behind, empty: units, repairs: open} */
  function ownerWords(o) {
    var out = [o.month ? o.month + " came in this month" : "No rent came in yet this month"];
    if (o.late) out.push(plural(o.late, "tenant is", "tenants are") + " late");
    if (o.empty) out.push(plural(o.empty, "unit is", "units are") + " empty");
    if (o.repairs) out.push(plural(o.repairs, "repair is", "repairs are") + " open");
    return out.join(". ") + ".";
  }

  /* ---------------- a buyer's or seller's list ---------------- */
  var ASKED = { "new": "Sent. Waiting for an answer", contacted: "We answered you", qualified: "Being arranged with you", converted: "An agent has your question", closed: "Closed", spam: "Closed" };
  function askWords(status) { return ASKED[status] || ASKED["new"]; }
  function unitWords(status, next) { return next ? "Next payment: " + next : status === "sold" ? "Sold to you" : "Reserved for you. Our team will call you to finish the papers"; }
  /* Only units that are really this person's: a free unit can still carry the last buyer's email. */
  function mineOnly(units, id, email) {
    var mail = String(email || "").toLowerCase();
    return (units || []).filter(function (u) {
      if (u.status !== "reserved" && u.status !== "sold") return false;
      return (id && u.reserved_by === id) || (!!mail && String(u.client_email || "").toLowerCase() === mail);
    });
  }

  /* ---------------- drawing ---------------- */
  function painter(h) {
    var esc = h.esc, icon = h.icon;

    function hero(title, text, buttons) {
      return '<div class="hero"><div><h1>' + esc(title) + "</h1><p>" + esc(text) + "</p></div>" + (buttons ? '<div class="actions">' + buttons + "</div>" : "") + "</div>";
    }
    /* r: {title, side, sub, flag, late, act: ready HTML, open: what a tap opens, photo: ready HTML,
       photoIcon}. A row without open is only read. */
    function row(r) {
      var inside = (r.photoIcon ? '<span class="office-photo">' + icon(r.photoIcon, 22) + (r.photo || "") + "</span>" : "") +
        '<span class="office-row-text"><span class="office-row-top"><b>' + esc(r.title) + "</b>" + (r.side ? "<span>" + esc(r.side) + "</span>" : "") + "</span>" +
        (r.sub ? '<span class="office-row-sub">' + esc(r.sub) + "</span>" : "") + (r.flag ? '<span class="office-row-flag' + (r.late ? " late" : "") + '">' + esc(r.flag) + "</span>" : "") + "</span>";
      return '<li class="office-row">' + (r.open ? '<button type="button" class="office-row-open' + (r.photoIcon ? " has-photo" : "") + '" data-office-open="' + esc(r.open) + '">' + inside + "</button>"
        : '<div class="office-row-read' + (r.photoIcon ? " has-photo" : "") + '">' + inside + "</div>") + (r.act ? '<span class="office-row-act">' + r.act + "</span>" : "") + "</li>";
    }
    /* The first few rows, the older ones folded. head: a heading, or "" inside a fold. */
    function rows(head, list, shown, key) {
      if (!list.length) return "";
      var some = shown && list.length > shown + 1 ? list.slice(0, shown) : list, rest = list.slice(some.length);
      return '<section class="office-rows"' + (key ? ' data-home="' + key + '"' : "") + ">" + (head ? "<h2>" + esc(head) + " <span>" + list.length + "</span></h2>" : "") + "<ul>" + some.map(row).join("") + "</ul>" +
        (rest.length ? '<details class="office-fold office-older"><summary><span>Show ' + rest.length + " older</span></summary><ul>" + rest.map(row).join("") + "</ul></details>" : "") + "</section>";
    }
    /* c: {phone, tel, email} of the office. */
    function help(c, about) {
      var by = [c.tel ? 'call <a href="tel:' + esc(c.tel) + '">' + esc(c.phone) + "</a>" : "", c.email ? 'email <a href="mailto:' + esc(c.email) + '">' + esc(c.email) + "</a>" : ""].filter(Boolean);
      return '<p class="office-help">' + esc(about) + " " + (by.length ? by.join(" or ").replace(/^./, function (x) { return x.toUpperCase(); }) : "Ask our office") + ".</p>";
    }

    /* d: {units, saved, asks: rows; seller, contact, looking: still being fetched} */
    function mine(d) {
      var none = !d.units.length && !d.saved.length && !d.asks.length, look = '<button type="button" class="btn ' + (none ? "btn-primary" : "btn-ghost") + '" data-office-go="listings">' + icon("home", 16) + " See homes and lots</button>";
      return hero("My list", "What you reserved, saved and asked about.", none ? "" : look) + (d.guide || "") +
        (d.seller ? '<div class="office-next" data-home="sell"><b>Do you want to sell or rent out a property?</b><p>Tell us where it is and what you want for it. We will talk you through the next steps.</p>' +
          (d.contact.tel || d.contact.email ? '<div class="office-buttons">' + (d.contact.tel ? '<a class="btn btn-ghost" href="tel:' + esc(d.contact.tel) + '">' + icon("phone", 16) + " Call " + esc(d.contact.phone) + "</a>" : "") + (d.contact.email ? '<a class="btn btn-ghost" href="mailto:' + esc(d.contact.email) + '">' + icon("mail", 16) + " Email us</a>" : "") + "</div>" : "") + "</div>" : "") +
        (none ? '<div class="office-clear"><b>' + (d.looking ? "Getting your list" : "Nothing here yet") + "</b><span>" + (d.looking ? "One moment." : "Open Homes and lots and press Save to my list on one you like. It then stays here.") + "</span>" + (d.looking ? "" : look) + "</div>"
          : rows("Your units", d.units, 0, "units") + rows("Saved", d.saved, 8, "saved") + rows("Questions you sent", d.asks, 5, "asks")) +
        (d.seller ? "" : help(d.contact, "Questions about a home or a unit?"));
    }

    /* d: {leases: [{id, place, words, bills, sent, facts, send, main}], payments, repairs, past: rows, contact} */
    function tenant(d) {
      return hero("My rent", "What you owe, what you paid and your repairs.") +
        (d.leases.length ? d.leases.map(function (l) {
          return '<section class="office-lease" data-lease="' + esc(l.id) + '"><h2>' + esc(l.place) + "</h2>" +
            '<div class="office-next' + (l.words.late ? " late" : "") + '" data-home="rent"><b>' + esc(l.words.title) + "</b>" + (l.words.text ? "<p>" + esc(l.words.text) + "</p>" : "") +
            (l.pay ? '<p class="office-pay" data-home="pay"><b>How to pay</b> ' + esc(l.pay) + "</p>" : "") +
            (l.sent ? '<p class="office-sent">' + icon("info", 16) + " You sent " + esc(l.sent) + ". The office is checking it. It comes off what you owe when they confirm it.</p>" : "") +
            '<div class="office-buttons">' + (l.send ? '<button type="button" class="btn ' + (l.main ? "btn-primary" : "btn-ghost") + '" data-pms-sendpay="' + esc(l.id) + '">' + icon("upload", 16) + ' I paid, send the receipt</button><button type="button" class="btn btn-ghost" data-pms-askfix="' + esc(l.id) + '">' + icon("settings", 16) + " Ask for a repair</button>" : "") +
            '<button type="button" class="btn btn-ghost" data-pms-print="lease:' + esc(l.id) + '">' + icon("print", 16) + " Print a statement</button></div></div>" +
            (l.bills.length > 1 ? '<ul class="office-lines" data-home="bills">' + l.bills.map(function (b) { return "<li><div><b>" + esc(b.name) + "</b><span>Due " + esc(b.due) + "</span></div><b>" + esc(b.amount) + "</b></li>"; }).join("") + "</ul>" : "") + l.facts + "</section>";
        }).join("") : '<div class="office-clear"><b>No lease here yet</b><span>The office adds it when your papers are signed.</span></div>') +
        (d.guide || "") + rows("What you paid", d.payments, 6, "payments") + rows("Repairs you asked for", d.repairs, 4, "repairs") + rows("Past leases", d.past, 0, "past") +
        help(d.contact, "Questions about your rent or the place?");
    }

    /* d: {words, figures: ready HTML, tenants, homes, payments, repairs, spent, papers: rows, paidTo, contact, folds: {key: open}} */
    function owner(d) {
      function fold(key, title, list, shown, open) {
        return list.length ? '<details class="office-fold" data-fold="own-' + key + '"' + ((d.folds["own-" + key] == null ? open : d.folds["own-" + key]) ? " open" : "") + "><summary><span>" + esc(title) + "</span></summary>" + rows("", list, shown, key) + "</details>" : "";
      }
      return hero("My rentals", d.words, '<button type="button" class="btn btn-ghost" data-pms-ownerstmt="mine">' + icon("print", 16) + " Monthly statement</button>") + d.figures + (d.guide || "") +
        (d.tenants.length ? rows("Your tenants", d.tenants, 0, "tenants") : (d.guests || []).length ? "" : '<div class="office-clear"><b>No tenant yet</b><span>When a unit is rented out, the tenant and the rent show here.</span></div>') +
        fold("guests", "Guests by the night (" + (d.guests || []).length + ")", d.guests || [], 6, !d.tenants.length) + fold("payments", "Rent that came in (" + d.payments.length + ")", d.payments, 6, false) + fold("repairs", "Repairs (" + d.repairs.length + ")", d.repairs, 6, d.repairs.some(function (r) { return r.open_now; })) +
        fold("spent", "What was spent (" + d.spent.length + ")", d.spent, 6, false) + fold("homes", "Your properties (" + d.homes.length + ")", d.homes, 0, false) + fold("papers", "Papers (" + d.papers.length + ")", d.papers, 0, false) +
        (d.paidTo ? '<p class="office-help">Your money is sent to ' + esc(d.paidTo) + ".</p>" : "") + help(d.contact, "Questions about a unit or a payment to you?");
    }
    return { hero: hero, row: row, rows: rows, help: help, mine: mine, tenant: tenant, owner: owner };
  }

  return { plural: plural, rentWords: rentWords, paymentWords: paymentWords, repairWords: repairWords, repairOpen: repairOpen, ownerWords: ownerWords, askWords: askWords, unitWords: unitWords, mineOnly: mineOnly, painter: painter };
});
