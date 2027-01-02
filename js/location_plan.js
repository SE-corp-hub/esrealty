/* Paid Location Business Report: from the place the customer has to the day the shop opens.
 *
 * Reads the three answers of js/location_place.js and gives the page, the PDF and the spreadsheet the same
 *   ways()   what opening costs when the place is used as it is, renovated, or built new, side by side;
 *   steps()  what to do before opening, in order, with the cost and the time of each;
 *   watch()  what goes wrong most with this kind of place;
 *   head()   the finding, as the heading of the section.
 *
 * It compares costs. It never says which use of a property is best: that advice belongs to a licensed
 * professional (RA 9646). The laws named here are things to ask about, not legal advice. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./location_money.js"), require("./location_place.js"), require("./location_land.js"), require("./location_way.js"));
  else root.ESREALTY_LR_PLAN = factory(root.ESREALTY_LR_MONEY, root.ESREALTY_LR_PLACE, root.ESREALTY_LR_LAND, root.ESREALTY_LR_WAY);
})(typeof self !== "undefined" ? self : this, function (MONEY, PLACE, LAND, WAY) {
  "use strict";

  // What a buyer usually pays on top of the price: the transfer tax, up to 0.75%, and the registration fees.
  // The 1.5% documentary stamp tax is the seller's on every page of this site (the owner's choice, 2026-12-30);
  // buyer and seller can agree otherwise, and the text says so.
  var BUY_TAX = 0.0075, STAMP_TAX = 0.015;
  var SRC = {
    build: MONEY.RATE_SRC,
    law: "National Building Code (PD 1096), sections 301 and 309; Joint Memorandum Circular 2018-01 on building permits",
    lease: "Civil Code, Article 1678",
    buy: "Local Government Code, transfer tax; BIR documentary stamp tax, usually paid by the seller",
  };
  function nf(v) { return String(Math.round(Number(v) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function peso(v) { v = MONEY.near(v); return "\u20b1" + (v >= 1e6 ? Math.round(v / 1e4) / 100 + " million" : nf(v)); }
  function span(lo, hi) { return MONEY.near(lo) === MONEY.near(hi) ? "about " + peso(lo) : peso(lo) + " to " + peso(hi); }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  var WAY_NAME = { open: "Keep it open", "new": "Build new", asis: "Use it as it is", renovate: "Renovate it", rebuild: "Tear down, build new" };
  var WAY_VALUE = { open: "No building", "new": "Build new", asis: "Use it as it is", renovate: "Renovate it", rebuild: "Tear it down and build" };
  function worksOf(p) { return p.bare ? ["open", "new"] : p.unit ? ["asis", "renovate"] : p.stands ? ["asis", "renovate", "rebuild"] : []; }
  /* What it takes to open this business each way. The range is the building work; setup, permits, rent and
   * three months of bills are the same figures as in the calculator. */
  function ways(b, region, lot, i) {
    var p = PLACE.of(lot); if (!b) return [];
    return worksOf(p).map(function (w) {
      var l = Object.assign({}, lot, { work: WAY_VALUE[w] }), fit = LAND.fits(b.name, l), mine = w === p.work, d = MONEY.defaults(b, region, l, i && i.option), k = MONEY.build(b.name, l, (b.start || [])[d.option]);
      // The customer's own figures for the rest, so only the building work differs between the rows.
      if (i) ["setup", "rent", "staff", "wage", "other"].forEach(function (q) { if (!(q === "setup" && d.option !== i.option)) d[q] = i[q]; });
      if (mine && i) d.build = i.build;
      var out = { id: w, name: WAY_NAME[w], mine: mine, total: MONEY.money(d).total, work: d.build, low: k ? k.low : 0, high: k ? k.high : 0, partial: !(d.setup > 0) };
      if (fit.level === 0) out.no = noSay(fit); return out;
    });
  }
  /* Why a business is not possible in a place, in a few words. */
  function noSay(fit) { return fit.why === "building" ? "It needs a building" : fit.why === "ground" ? "It needs open ground" : fit.why === "front" ? "It needs " + fit.front + " m of road front" : "It needs at least " + LAND.say(fit.least); }

  /* The steps before opening day, in order. `cost` and `time` are left out when nobody publishes them. */
  function steps(b, lot, i) {
    var p = PLACE.of(lot), out = [], add = function (id, name, text, cost, time) { out.push({ id: id, name: name, text: text, cost: cost || "", time: time || "" }); };
    var price = MONEY.amount((lot || {}).price), o = ((b || {}).start || [])[i ? i.option : -1], k = b && MONEY.build(b.name, lot, o), rent = i ? Number(i.rent) || 0 : 0;
    if (p.tenure === "buy") add("buy", "Check the papers, then buy", "See the title, the tax declaration and the zoning before you pay anything. The buyer usually pays the transfer tax, up to 0.75% of the price, and the registration fees. The seller usually pays the 1.5% documentary stamp tax. Buyer and seller can agree otherwise.", price ? peso(price) + ", and up to " + peso(price * BUY_TAX) + " in transfer tax, plus registration fees" : "", "");
    else if (p.tenure === "rent" && !p.signed) add("lease", "Sign a written lease", "Get the years, the rent, its yearly rise" + (p.changes ? " and the owner\u2019s consent to build" : "") + " in writing, signed before a notary.", rent ? "About " + peso(3 * rent) + ", three months of rent" : "Usually three months of rent", "");
    else if (p.signed && p.changes) add("consent", "Ask the owner for a written yes", "You need consent before you " + (p.work === "renovate" ? "change the space" : "build") + ". Settle who keeps the work when the lease ends.", "", "");
    else if (!p.tenure) add("choose", "Choose the place", "Compare two or three places like this one. Ask each owner for the price or the rent, and the years.", "", "");
    if (p.changes || p.unsure) add("plans", p.unsure ? "Decide if you need to build" : "Get plans and three quotes", p.unsure ? "Walk through with a contractor. Ask for the price of using it as it is, and of the changes you want." : "A licensed architect or engineer draws and signs the plans. Ask three contractors for a written price.", "", "");
    if (p.changes) {
      add("permit", p.work === "rebuild" ? "Get the demolition and building permits" : "Get the building permit", "Ask the building office at the city or town hall. No work starts before it is released.", "Fees by floor area", "2 to 8 weeks is usual");
      add("work", p.work === "renovate" ? "Renovate" : p.work === "rebuild" ? "Tear down and build" : "Build", "Pay by finished part, never all at once. Keep 15% more than the quote for surprises.", k ? span(k.low, k.high) : "Already inside the published startup cost", "Ask the contractor for a date in the contract");
      add("use", "Get the certificate of occupancy", "The building office and the fire bureau check the finished work. You may not open without it.", "", "About 8 working days when papers are complete");
    } else if (p.on === "house") add("use", "Change the use of the house", "A house may not be used as a shop until the building office gives a certificate for the new use.", "\u20b15 for each sqm, more if it needs changes", "");
    add("business", "Get the business permits", "Business name, barangay clearance, mayor\u2019s permit and BIR registration." + (p.unit ? " Ask the building\u2019s manager for its own rules too." : ""), "About " + peso(MONEY.PERMITS), "About 2 to 3 weeks");
    add("open", "Open with cash in hand", "Keep " + (!i || !i.reserve || i.reserve === 3 ? "three months" : i.reserve + (i.reserve === 1 ? " month" : " months")) + " of bills in cash while customers find you.", i ? "About " + peso(((i && i.reserve) || 3) * MONEY.fixed(i)) : "", "");
    return out.map(function (x, n) { x.n = n + 1; return x; });
  }

  /* What to watch with this kind of place. `level`: "problem" stops the plan, "careful" needs an answer first. */
  function watch(r, b, lot, i) {
    var p = PLACE.of(lot), out = [], add = function (level, name, text, by) { out.push({ level: level, name: name, text: text, by: by || "" }); }, c = i && b ? MONEY.calc(i, b) : null, fit = b ? LAND.fits(b.name, lot) : {}, town = (r && r.place && r.place.town) || "the town";
    if (fit.level === 0) add("problem", "This place does not suit the business", noSay(fit) + (fit.why === "building" ? ", and you chose to build none." : fit.why === "ground" ? ", and this is a space inside a building." : fit.why === "front" ? ", more than yours." : ", more than you have."));
    if (p.tenure === "rent") {
      if (p.lease && c && !c.partial && c.cases[1].months > p.lease * 12 + 0.5) add("problem", "The lease ends too soon", "Your plan needs more than " + leaseSay(p.lease) + " to bring the money back. Ask for a longer lease or spend less on the place.");
      else if (!p.lease) add("careful", "Ask how long the lease runs", "Do not " + (p.changes ? "build or renovate" : "buy equipment") + " before the years are in writing.");
      if (p.builds) add("careful", "You would build on someone else\u2019s land", "When the lease ends the law gives you half of what the work is worth, or the right to remove it. A clear line in the lease is safer.", SRC.lease);
      else if (p.work === "renovate") add("careful", "The work may stay with the owner", "Agree in writing what you may take with you, and ask for a few rent-free weeks while you renovate.", SRC.lease);
      if (i && !(Number(i.rent) > 0)) add("careful", "The rent is counted as zero", "You gave no rent. Ask for it and type it in the calculator, because it changes every figure.");
    }
    if (p.tenure === "own") add("careful", "Your place is not free", "No rent is counted because you own it. Ask what it would rent for: the business should earn more than that.");
    if (p.tenure === "buy") add("careful", "The price of the property is extra", "It is not in the startup money, because you keep the property. Have the title checked before you pay a deposit.", SRC.buy);
    if (p.on === "house" && p.work !== "rebuild") add("careful", "A house is not yet a shop", "Floors of a house are made for light loads. Ask an engineer before you bring in water tanks, stock shelves or machines. In a subdivision, ask the homeowners\u2019 rules first.", SRC.law);
    if (p.up) add("careful", "People passing will not see you", "An upper floor suits clinics, salons, classes and offices more than shops that live on passers-by. Ask for a sign at street level.");
    if (p.unit && !p.up) add("careful", "The building sets rules", "Ask about opening hours, signs, water, exhaust, parking and shared bills before you sign.");
    if (p.work === "rebuild") add("careful", "Tearing down closes other doors", "Compare it with renovating first. When the frame is sound, renovating is often the cheaper way.", SRC.build);
    if (p.on === "farm" && p.work !== "open") add("careful", "Farm land needs approval first", "Building on it needs a conversion order from the Department of Agrarian Reform. Ask before you pay for plans.", "DAR");
    if (p.open) add("careful", "A stall or a container still needs permits", "Ask the building office and the barangay of " + town + " what may stand on the lot, and for how long.", SRC.law);
    if (p.unsure) add("careful", "The cost of building is not counted yet", "Building new usually costs \u20b1" + nf(MONEY.RATE.shop[0]) + " to \u20b1" + nf(MONEY.RATE.shop[1]) + " for each square metre, and renovating \u20b1" + nf(MONEY.RATE.renovate[0]) + " to \u20b1" + nf(MONEY.RATE.renovate[1]) + ".", SRC.build);
    return out.sort(function (x, y) { return (y.level === "problem") - (x.level === "problem"); });
  }
  function leaseSay(y) { return y < 1 ? Math.round(y * 12) + " months" : nf(Math.floor(y)) === String(y) ? y + (y === 1 ? " year" : " years") : Math.round(y * 12) + " months"; }

  /* The finding: the place and the cost of getting it ready. */
  function head(b, lot, i) {
    var p = PLACE.of(lot), t = PLACE.thing(lot), k = i && Number(i.build) > 0 ? "about " + peso(i.build) : "";
    if (!p.told) return "From your place to opening day";
    if (p.work === "new") return "Building on " + t.replace(/^a /, "a ") + (k ? " adds " + k : " comes first");
    if (p.work === "renovate") return "Renovating " + t + (k ? " adds " + k : " is already in the startup cost");
    if (p.work === "rebuild") return "Tearing down and building new" + (k ? " adds " + k : " comes first");
    if (p.work === "asis") return cap(t) + ", ready to use: no building cost";
    if (p.work === "open") return cap(t) + ", kept open: no building cost";
    return cap(t) + ": decide first if you need to build";
  }
  /* The place in four short facts for the tiles: whose, what, the size, the work. */
  function facts(lot) {
    var p = PLACE.of(lot), L = PLACE.labels(lot), size = LAND.roomText(lot), T = { own: "You own it", rent: p.signed ? "You rent it" : "To rent", buy: "To buy" };
    if (!p.on) return [];
    return [["key", T[p.tenure] || "Not chosen yet", p.tenure === "rent" ? (p.lease ? leaseSay(p.lease) + " of lease" : "lease not given") : p.tenure === "buy" ? (MONEY.amount(lot.price) ? peso(MONEY.amount(lot.price)) + " asked" : "price not given") : p.tenure === "own" ? "no rent counted" : "compare a few places"],
      [{ land: "land", farm: "leaf", house: "home", building: "building", unit: "shop" }[p.on], L[1] || "", size ? (p.inside ? size + " of floor" : size) : p.inside && lot.area ? "on " + lot.area : ""],
      [{ "new": "hammer", rebuild: "hammer", renovate: "brush", asis: "check", open: "cart" }[p.work] || "search", { "new": "Build new", rebuild: "Tear down, build new", renovate: "Renovate", asis: "Use as it is", open: "Keep it open" }[p.work] || "Build or not: to decide", ""]];
  }
  return { ways: ways, steps: steps, watch: watch, head: head, facts: facts, noSay: noSay, peso: peso, span: span, SRC: SRC, BUY_TAX: BUY_TAX, STAMP_TAX: STAMP_TAX };
});
