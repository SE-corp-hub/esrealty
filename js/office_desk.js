/* The Tools and Office pages of the back office: who may sign in, what must be renewed, how the
 * team is doing, and the sums behind the loan page. Rules only: nothing here touches the page or
 * the records. UMD: the browser gets window.ESREALTY_OFFICE_DESK, Node gets module.exports, so the
 * words staff read are the words tests/office_tools_node.js checks. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ESREALTY_OFFICE_DESK = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  function plural(n, one, many) { return n + " " + (n === 1 ? one : many || one + "s"); }
  function first(name) { return String(name || "").trim().split(/\s+/)[0] || "this person"; }
  function list(names) { return names.length < 2 ? names.join("") : names.slice(0, -1).join(", ") + " and " + names[names.length - 1]; }

  /* ---------------- people ----------------
     p: {status, name, want, staff, licence: "" | none | late | ok, never, days} */
  var PEOPLE_SHOWS = [["pending", "Waiting"], ["approved", "Can sign in"], ["rejected", "Turned away"], ["all", "Everyone"]];
  /* What a person asked for at sign-up is offered as the first choice, but never full control. */
  var ASKABLE = ["broker", "agent", "buyer", "seller", "owner", "tenant"];
  function roleToOffer(p) { return p.status === "pending" && ASKABLE.indexOf(p.wantRole) >= 0 ? p.wantRole : p.role; }
  function personFlag(p) {
    if (p.status === "pending") return { text: p.want ? "Asks to be: " + p.want : "Asks to join", late: false };
    if (p.status === "rejected") return { text: "", late: false };
    if (p.asked) return { text: "Asks for a licence check", late: false };
    if (p.licence === "late") return { text: "Licence ran out", late: true };
    if (p.licence === "none") return { text: "Licence not checked", late: false };
    if (p.never) return { text: "Never signed in", late: false };
    if (p.days > 60) return { text: "Not seen for " + p.days + " days", late: false };
    return { text: "", late: false };
  }
  function personNext(p) {
    var who = first(p.name);
    if (p.status === "pending") return { act: "let", title: "Let " + who + " in, or say no", text: "Make sure you know this person. Then choose what they may do here." };
    if (p.status === "rejected") return { act: "back", title: who + " cannot sign in", text: "Let them back in if this was a mistake." };
    if (p.asked) return { act: "licence", title: "Check " + who + "’s licence", text: "They asked for it on their page. Look it up on the PRC website, then write down what you saw." };
    if (p.licence === "late") return { act: "licence", title: "Check " + who + "’s licence again", text: "The licence on record ran out" + (p.until ? " on " + p.until : "") + "." };
    if (p.licence === "none") return { act: "licence", title: "Check " + who + "’s licence", text: "Look it up on the PRC website, then write down what you saw. Their public page needs this." };
    if (p.never) return { act: "password", title: who + " has never signed in", text: "If they lost the first password, make a new one and give it to them." };
    if (p.days > 60) return { act: "", title: who + " was last here " + p.days + " days ago", text: "If they left the team, take away their access." };
    return null;
  }

  /* ---------------- licences and permits ----------------
     r: {days: until it runs out, null when it has no end date} */
  var PERMIT_GROUPS = [["late", "Ran out"], ["soon", "Renew within 60 days"], ["fine", "Still good"], ["never", "No end date"]];
  function permitIn(r) { return r.days == null ? "never" : r.days < 0 ? "late" : r.days <= 60 ? "soon" : "fine"; }
  function permitFlag(r) {
    var g = permitIn(r);
    if (g === "late") return "Ran out " + plural(-r.days, "day") + " ago";
    if (g === "soon") return r.days === 0 ? "Ends today" : plural(r.days, "day") + " left";
    return "";
  }
  function permitNext(r) {
    var g = permitIn(r);
    if (g === "late") return { title: "Renew it now", text: "It ran out on " + r.until + ". When you have the new one, enter its new end date." };
    if (g === "soon") return { title: r.days === 0 ? "Renew it today" : "Renew it before " + r.until, text: "When you have the new one, enter its new end date." };
    if (g === "fine") return { title: "Nothing to do yet", text: "It is good until " + r.until + ". It shows on Today 60 days before that." };
    return { title: "Nothing to do", text: "It has no end date written." };
  }

  /* ---------------- lead sharing ---------------- */
  function sharingWords(on, names) {
    if (!on) return { title: "New leads wait for you", text: "A lead with nobody on it stays unassigned until you give it to someone." };
    if (!names.length) return { title: "Nobody is ticked yet", text: "Tick at least one broker, or set a rule for a town, so new leads have somewhere to go." };
    if (names.length === 1) return { title: "Every new lead goes to " + names[0], text: "Only leads that have nobody on them. Leads you add yourself stay yours to give." };
    return { title: "New leads go to " + list(names) + " in turn", text: "Only leads that have nobody on them. Leads you add yourself stay yours to give." };
  }

  /* ---------------- results ----------------
     s: {closed, worth, active, activeWorth, leads, asked} */
  function resultWords(s) {
    if (!s.closed && !s.active) return s.leads ? "No sale yet, and " + plural(s.leads, "open lead") + " to work on" : "No sale and no open lead yet";
    if (!s.closed) return "No sale has closed yet, " + plural(s.active, "sale is", "sales are") + " on the way";
    return plural(s.closed, "sale") + " closed" + (s.active ? ", " + s.active + " more on the way" : "");
  }
  /* rows: {name, sales, worth, leads, won}: who sold the most first, then who won the most leads. */
  function bestFirst(rows) {
    return rows.slice().sort(function (a, b) { return b.worth - a.worth || b.sales - a.sales || b.won - a.won || b.leads - a.leads || String(a.name).localeCompare(String(b.name)); });
  }

  /* ---------------- loan calculator ----------------
     A buyer can usually spend about 35% of monthly income on the loan. The rates only fill the
     form in: the person types the one the lender gave. */
  var LOAN_KINDS = [["bank", "Bank loan", 7.5], ["pagibig", "Pag-IBIG loan", 6.5], ["inhouse", "Loan from the developer", 9], ["cash", "Cash, no loan", 0]];
  var PAGIBIG_MOST = 6000000;
  function loanRate(kind) { var k = LOAN_KINDS.filter(function (x) { return x[0] === kind; })[0]; return k ? k[2] : 7.5; }
  /* A new kind brings its own rate, unless the person typed one. */
  function loanRateFor(kind, now, was) { return kind === "cash" ? now : !now || now === loanRate(was) ? loanRate(kind) : now; }
  /* p: {price, loan, monthly, kind, income}: does the loan suit this family? */
  function loanFit(p) {
    if (p.kind === "cash" || !(p.loan > 0)) return null;
    if (p.kind === "pagibig" && p.loan > PAGIBIG_MOST) return { ok: false, title: "Too big for Pag-IBIG", over: PAGIBIG_MOST };
    var need = p.monthly / 0.35, can = p.income * 0.35;
    if (!(p.income > 0)) return { ok: null, title: "", need: need };
    return p.monthly <= can ? { ok: true, title: "This family can carry it", can: can, need: need } : { ok: false, title: "Too big for this income", can: can, need: need };
  }
  /* The largest loan a monthly amount can pay off. */
  function loanFrom(monthly, rate, years) {
    var n = years * 12, r = rate / 100 / 12;
    if (!(monthly > 0)) return 0;
    if (!(r > 0)) return monthly * n;
    var f = Math.pow(1 + r, n);
    return monthly * (f - 1) / (r * f);
  }

  /* ---------------- taxes and fees of a sale ----------------
     o: {price, type, metro, who: std | buyer | seller, brandNew, commission}. Same sums as before. */
  var VAT_FROM = { lot: 1919500, "house-lot": 3600000, condo: 3199200, commercial: Infinity };
  function saleFees(o) {
    var P = o.price, from = VAT_FROM[o.type] == null ? Infinity : VAT_FROM[o.type];
    var seller = [["Capital gains tax", "6%", P * 0.06], ["Documentary stamp tax", "1.5%", P * 0.015]];
    var buyer = [["Transfer tax", (o.metro ? "0.75" : "0.5") + "%", P * (o.metro ? 0.0075 : 0.005)], ["Registration", "0.25%", P * 0.0025]];
    if (o.commission > 0) seller.push(["Commission", o.commission + "%", P * o.commission / 100]);
    if (o.who === "buyer") buyer = buyer.concat(seller.splice(0));
    else if (o.who === "seller") seller = seller.concat(buyer.splice(0));
    function sum(rows) { return rows.reduce(function (t, r) { return t + r[2]; }, 0); }
    return { seller: seller, buyer: buyer, sellerPays: sum(seller), buyerPays: sum(buyer), sellerKeeps: P - sum(seller), vat: o.brandNew && P > from ? P * 0.12 : 0 };
  }

  /* ---------------- market search ----------------
     pts: one city's days, oldest first: {d, p, n}. The price now against about a month before. */
  function cityWords(pts) {
    var last = pts[pts.length - 1], from = Date.parse(last.d) - 30 * 864e5, was = null;
    pts.forEach(function (x) { if (Date.parse(x.d) <= from) was = x; });
    var pct = was && was.p > 0 ? Math.round((last.p - was.p) / was.p * 100) : null;
    return { price: last.p, count: last.n, day: last.d, was: was ? was.p : null, pct: pct, few: last.n < 10,
      move: pct === null ? "" : pct === 0 ? "About the same as a month before" : Math.abs(pct) + "% " + (pct > 0 ? "higher" : "lower") + " than a month before" };
  }
  /* sites: [{status, count}] */
  function searchWords(shown, total, sites) {
    var ok = sites.filter(function (x) { return x.status === "ok"; }).length;
    return (total ? plural(total, "home") + " found" + (shown < total ? ", the first " + shown + " are shown" : "") : "Nothing found") + (sites.length ? ". " + ok + " of " + sites.length + " websites answered" : "") + ".";
  }

  /* ---------------- appraisal ----------------
     The steps in the order an appraiser works. f: {name, place, area, homes, examples, adjusted,
     chosen, confirmed, signed, signer} */
  var APPR_STEPS = [
    ["setup", "Job", "What is it for?", "Give it a name so you can find it again. It saves by itself."],
    ["details", "Property", "The property", "What you are valuing, and where it is."],
    ["comps", "Compare", "Homes to compare", "Add three or more like this one, sold or for sale nearby."],
    ["adjust", "Adjust", "Make them alike", "Raise or lower each price for what is different from your property."],
    ["approaches", "Values", "Three ways to a value", "Use the ones that fit. Each gives its own figure."],
    ["reconcile", "Final", "Choose the final value", "You decide. The figures are only a guide."],
    ["report", "Report", "Print and sign", "The report has a cover, the homes, the sums and the signature page."]
  ];
  function apprDone(f) {
    return { setup: !!f.name, details: !!(f.place && f.area > 0), comps: f.homes >= 3 && !f.examples, adjust: f.homes > 0 && f.adjusted > 0, approaches: f.chosen > 0, reconcile: !!f.confirmed, report: !!f.signed };
  }
  function apprStatus(s) { return { Draft: "Just started", "In Progress": "In progress", "Under Review": "Being checked", Complete: "Value chosen, not signed", Certified: "Signed" }[s] || s; }
  /* What stops a signature, and the step that fixes it. */
  function apprMissing(f) {
    var out = [];
    if (!f.name) out.push(["setup", "Give it a name"]);
    if (f.examples) out.push(["comps", "Replace the made-up " + (f.examples === 1 ? "home" : "homes")]);
    if (!f.confirmed) out.push(["reconcile", "Choose the final value"]);
    if (!f.signer) out.push(["report", "Fill in the appraiser’s name, PRC number and PTR number"]);
    return out;
  }
  /* How much each way counts, by kind of property. */
  function wayWeights(type) {
    var t = String(type || "");
    if (/vacant lot|agri/i.test(t)) return { sales: "Counts most, 60 to 80%", cost: /vacant lot/i.test(t) ? "Not needed for bare land" : "Supports it, 20 to 30%", income: "Only if it is leased out" };
    if (/condo|house/i.test(t)) return { sales: "Counts most, 60 to 80%", cost: "Supports it, 20 to 30%", income: "Only if it is rented out, up to 10%" };
    if (/commercial|industrial|shop|apartment|warehouse|mixed/i.test(t)) return { sales: "Counts a lot, 50 to 60%", cost: "Supports it, 20 to 30%", income: "Counts a lot if it has tenants, 40 to 50%" };
    return { sales: "Counts most, 60 to 80%", cost: "Supports it, 20 to 30%", income: "Supports it, 10 to 20%" };
  }

  return { plural: plural, first: first, list: list, PEOPLE_SHOWS: PEOPLE_SHOWS, roleToOffer: roleToOffer, personFlag: personFlag, personNext: personNext,
    PERMIT_GROUPS: PERMIT_GROUPS, permitIn: permitIn, permitFlag: permitFlag, permitNext: permitNext, sharingWords: sharingWords, resultWords: resultWords, bestFirst: bestFirst, LOAN_KINDS: LOAN_KINDS, PAGIBIG_MOST: PAGIBIG_MOST, loanRate: loanRate, loanRateFor: loanRateFor, loanFit: loanFit, loanFrom: loanFrom, saleFees: saleFees, cityWords: cityWords, searchWords: searchWords,
    APPR_STEPS: APPR_STEPS, apprDone: apprDone, apprStatus: apprStatus, apprMissing: apprMissing, wayWeights: wayWeights };
});
