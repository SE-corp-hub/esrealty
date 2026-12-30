/* Paid Location Business Report: the money side. Startup costs, the risk and reward calculator and
 * the risk list, in one file for every side so they never disagree:
 *   the page and the PDF load it (window.ESREALTY_LR_MONEY);
 *   tools/location/quick_report.js and draft_report.js require it to fill `businesses[].start`.
 *
 * What is published and what is an example:
 *   START  amounts a named guide or franchise list published, each with its source and year. A
 *          business with no published figure has none here, and the report says so.
 *   RATE   what building, renovating or tearing down costs for each square metre, as published.
 *   WAGE   the highest daily minimum wage of each region, as reported on 1 May 2026.
 *   RUN    example prices and costs to start the calculator with. They are nobody's forecast: the
 *          page marks them as examples and the customer changes them.
 *   Everything else a customer may pay (first stock, signs, internet, a loan, their own pay, rows of
 *   their own) starts at nothing and is theirs to type.
 * The calculator never says what a business will earn. It answers "with these numbers, how many
 * customers cover the costs", and shows a slow, a planned and a busy month side by side. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./location_way.js"), require("./location_place.js"), require("./location_land.js"));
  else root.ESREALTY_LR_MONEY = factory(root.ESREALTY_LR_WAY, root.ESREALTY_LR_PLACE, root.ESREALTY_LR_LAND);
})(typeof self !== "undefined" ? self : this, function (WAY, PLACE, LAND) {
  "use strict";

  var SRC = {
    zcom: ["Z.com, 24 small business ideas", "2023"],
    zfran: ["Z.com franchise list", "2022"],
    seven: ["Z.com, 7-Eleven franchise", "2022"],
    max: ["Moneymax, small business ideas", "2024"],
    cafe: ["Moneymax, coffee shop guide", "2024"],
    hard: ["Moneymax, hardware store guide", "2024"],
    wash: ["Moneymax, car wash guide", "2023"],
    home: ["Home Credit, sari-sari store guide", "2026"],
    fil: ["FilipiKnow business guide", "2025"],
    street: ["FilipiKnow street food guide", "read in 2026"],
    diary: ["Business Diary Philippines", "2025"],
    pfa: ["Philippine Franchise Association, The Generics Pharmacy", "2026"],
    topf: ["TopFranchise, education franchises", "2026"],
    aedo: ["AEDO Construction cost guide", "2026"],
  };
  // [what it buys, lowest, highest (0 means "and up"), source, what is not in it]
  var START = {
    "sari-sari store": [["Small starter store", 5000, 10000, "home"], ["Well stocked store", 15000, 50000, "home"]],
    "food stall/street food": [["Street food stall", 5000, 20000, "street"], ["Barbecue or ihaw-ihaw stand", 5000, 15000, "max"]],
    "fruit/vegetable stand": [["Fruit and vegetable stand", 5000, 15000, "max"]],
    "convenience/minimart": [["Own mini grocery", 70000, 200000, "max"], ["7-Eleven franchise", 3500000, 5000000, "seven"]],
    "grocery/supermarket": [["Small grocery", 70000, 200000, "max"]],
    "meat/frozen/rice": [["Rice store", 50000, 100000, "zcom"], ["Meat shop franchise", 1500000, 2800000, "zfran"]],
    "water refilling": [["Basic station", 100000, 350000, "max"], ["Full setup", 600000, 700000, "fil"]],
    "bakery": [["Small bakery", 120000, 150000, "zcom"]],
    "laundry": [["Small laundry shop", 70000, 250000, "max"], ["Full self-service shop", 1000000, 2500000, "fil"]],
    "pharmacy": [["Franchise branch", 700000, 1500000, "pfa"]],
    "salon/barber": [["Barber shop, 2 to 3 chairs", 180000, 335000, "diary"], ["Hair salon, 60 sqm fit-out", 1460000, 2500000, "aedo", "chairs and equipment"]],
    "printing/computer": [["Printing and design shop", 15000, 50000, "zcom"], ["T-shirt printing", 80000, 200000, "max"]],
    "tutorial/daycare": [["Learning centre franchise", 350000, 700000, "topf"], ["Preschool, 150 sqm fit-out", 4100000, 7500000, "aedo", "furniture and learning materials"]],
    "dorm/apartment": [["Boarding house, 100 sqm of floor", 1800000, 2400000, "aedo", "land, permits and furniture"], ["Apartments, 100 sqm of floor", 2500000, 3500000, "aedo", "land, permits and furniture"]],
    "eatery/restaurant": [["Small eatery or carinderia", 15000, 25000, "zcom"], ["Restaurant, 50 sqm fit-out", 1000000, 1750000, "aedo", "kitchen equipment and furniture"]],
    "coffee shop": [["30 sqm shop, no kitchen", 950000, 950000, "cafe"], ["50 sqm shop, small kitchen", 1500000, 1500000, "cafe"]],
    "milk tea/drinks": [["Small drinks stall", 6000, 15000, "max"], ["Known-brand kiosk", 650000, 850000, "zfran"]],
    "clothing/shoes": [["Small boutique or ukay-ukay", 50000, 70000, "zcom"]],
    "phones/electronics": [["Phone and computer repair shop", 50000, 60000, "zcom"]],
    "hardware": [["Hardware store", 250000, 1000000, "hard"]],
    "bank/lending/pawnshop": [["Payment centre franchise", 154000, 308000, "zfran"]],
    "courier/cargo": [["Courier service", 80000, 0, "max"]],
    "dental clinic": [["3 chairs, 90 sqm fit-out", 2400000, 4400000, "aedo", "dental chairs and machines"]],
    "medical clinic/lab": [["Clinic, 100 sqm fit-out", 1000000, 3500000, "aedo", "medical equipment"]],
    "spa/massage": [["Spa franchise", 350000, 350000, "zfran"]],
    "pet shop/vet": [["Pet grooming", 30000, 50000, "zcom"], ["Vet clinic, 60 sqm fit-out", 1370000, 2400000, "aedo", "medical equipment"]],
    "private school": [["Preschool, 150 sqm fit-out", 4100000, 7500000, "aedo", "furniture and learning materials"]],
    "gas station": [["Known-brand station", 5000000, 12000000, "zfran"]],
    "car wash": [["Small car wash", 30000, 106000, "wash"]],
    "auto/motor repair": [["Motorcycle repair shop", 60000, 110000, "diary"]],
    "plant nursery/garden": [["Small plant shop", 5000, 15000, "max"]],
    "storage/warehouse": [["Steel warehouse, 100 sqm", 1400000, 2200000, "aedo", "land and permits"]],
  };

  // Pesos for each square metre of floor, lowest and highest, without land, permits, plans and equipment.
  var RATE = {
    small: [16000, 28000], shop: [27000, 38000], shell: [22000, 28000], renovate: [8000, 18000], house: [900, 1800], frame: [1500, 3000],
  };
  var RATE_SRC = "AEDO Construction cost guides, June to November 2026";
  /* What a published startup cost already holds: the whole building, the work inside one, or only the stock
   * and equipment. A cost that holds the work must not have it added again. */
  var WHOLE = /boarding house|apartments, |warehouse|known-brand station/i, INSIDE = /fit-out|sqm shop|franchise|full self-service|known-brand kiosk/i;
  function holds(o) { var t = String((o || {}).label || ""); return WHOLE.test(t) ? "building" : INSIDE.test(t) ? "fitout" : ""; }

  var WAGE = { "NCR": 695, "CAR": 505, "Ilocos": 505, "Cagayan Valley": 500, "Central Luzon": 600, "Calabarzon": 600, "Mimaropa": 455, "Bicol": 480, "Western Visayas": 550, "Central Visayas": 540, "Eastern Visayas": 470, "Zamboanga Peninsula": 464, "Northern Mindanao": 500, "Davao": 540, "Soccsksargen": 460, "Caraga": 475, "BARMM": 411, "Negros Island": 550 };
  var WAGE_SRC = "GMA News list of regional minimum wages, 1 May 2026";
  var PERMITS = 10000;
  // 26 paid days, 13th month pay and the employer's SSS, PhilHealth and Pag-IBIG shares.
  var STAFF_LOAD = 1.21;

  // [what one sale is, price, cost of goods %, staff, power, water and other bills a month, sold by the month]
  var RUN = {
    "sari-sari store": ["customer", 40, 87, 0, 2000], "food stall/street food": ["customer", 50, 55, 0, 3000], "fruit/vegetable stand": ["customer", 100, 78, 0, 1500], "tailoring/alterations": ["job", 150, 20, 0, 2500], "convenience/minimart": ["customer", 120, 82, 2, 15000], "grocery/supermarket": ["customer", 300, 85, 2, 15000],
    "meat/frozen/rice": ["customer", 250, 85, 1, 6000], "water refilling": ["jug", 25, 15, 1, 8000], "bakery": ["customer", 60, 55, 2, 12000], "LPG": ["tank", 1000, 90, 1, 5000],
    "laundry": ["load", 180, 30, 1, 5000], "pharmacy": ["customer", 200, 75, 2, 12000], "salon/barber": ["customer", 200, 10, 2, 6000], "printing/computer": ["customer", 50, 40, 1, 6000],
    "tutorial/daycare": ["session", 250, 5, 2, 10000], "dorm/apartment": ["room", 3500, 5, 0, 3000, 1], "eatery/restaurant": ["customer", 100, 50, 2, 10000], "coffee shop": ["customer", 150, 35, 3, 20000],
    "milk tea/drinks": ["cup", 100, 35, 2, 8000], "bar/nightlife": ["customer", 300, 40, 3, 20000], "clothing/shoes": ["customer", 300, 60, 1, 5000], "phones/electronics": ["customer", 500, 70, 1, 6000],
    "furniture/appliances": ["customer", 4000, 75, 2, 10000], "hardware": ["customer", 400, 78, 2, 8000], "dental clinic": ["patient", 1000, 25, 2, 15000], "medical clinic/lab": ["patient", 500, 30, 3, 20000],
    "optical": ["customer", 2500, 45, 1, 10000], "gym": ["visit", 80, 5, 2, 20000], "spa/massage": ["customer", 400, 35, 2, 12000], "pet shop/vet": ["customer", 400, 45, 2, 12000],
    "private school": ["student", 3000, 10, 6, 30000, 1], "gas station": ["customer", 400, 93, 4, 30000], "car wash": ["vehicle", 200, 10, 2, 8000], "auto/motor repair": ["customer", 300, 30, 1, 6000],
    "auto/motor parts": ["customer", 400, 70, 1, 6000], "private pool/resort": ["booking", 8000, 10, 2, 25000], "hotel/inn": ["room night", 1500, 10, 4, 40000], "vacation rental/campsite": ["night", 3000, 10, 1, 10000],
    "events place": ["event", 25000, 20, 2, 20000, 1], "sports court/field": ["hour", 300, 2, 1, 10000], "storage/warehouse": ["unit", 3000, 2, 1, 6000, 1],
  };
  // Months in which the plan aims to bring the startup money back: two years, longer for buildings.
  var AIM = { "dorm/apartment": 96, "storage/warehouse": 96, "private pool/resort": 60, "hotel/inn": 60, "vacation rental/campsite": 60, "events place": 60, "gas station": 60, "private school": 60 };
  // Who does the counting: the share of businesses still open after five years, by sector, United
  // States (no Philippine figure is published).
  var OPEN5 = { retail: 62, food: 59, service: 60, health: 65, school: 59, property: 63, fun: 59, transport: 54, maker: 60, finance: 57, all: 51 };
  var SECTOR = {
    retail: ["sari-sari store", "fruit/vegetable stand", "convenience/minimart", "grocery/supermarket", "meat/frozen/rice", "water refilling", "LPG", "pharmacy", "clothing/shoes", "phones/electronics", "furniture/appliances", "hardware", "optical", "car/motorcycle dealer", "gas station", "auto/motor parts", "plant nursery/garden", "agri supply/feeds", "bakery"],
    food: ["eatery/restaurant", "food stall/street food", "coffee shop", "milk tea/drinks", "bar/nightlife", "hotel/inn", "vacation rental/campsite", "private pool/resort"],
    service: ["laundry", "tailoring/alterations", "salon/barber", "printing/computer", "spa/massage", "pet shop/vet", "car wash", "auto/motor repair", "funeral/memorial"],
    health: ["dental clinic", "medical clinic/lab", "hospital"], school: ["tutorial/daycare", "private school"], property: ["dorm/apartment", "subdivision/real estate office", "storage/warehouse"],
    fun: ["gym", "events place", "sports court/field", "amusement/attraction", "farm/agri-tourism"], transport: ["courier/cargo"], maker: ["factory/manufacturing"], finance: ["bank/lending/pawnshop"],
  };

  function n(v) { v = Number(v); return isFinite(v) ? v : 0; }
  function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }
  function nf(v) { return String(Math.round(n(v))).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function near(v) { v = Math.round(n(v)); var a = Math.abs(v), p = a >= 1e6 ? 1e4 : a >= 1e5 ? 1e3 : a >= 1e4 ? 100 : a >= 1000 ? 10 : 1; return Math.round(v / p) * p; }

  /* The published startup costs of one business, as the report stores them. */
  function start(key) {
    return (START[key] || []).map(function (x) {
      var out = { label: x[0], low: x[1], high: x[2] || null, source: SRC[x[3]][0], year: SRC[x[3]][1] };
      if (x[4]) out.without = x[4];
      return out;
    });
  }
  function wage(region) { return WAGE[region] || 500; }
  function survive(key) {
    for (var s in SECTOR) if (SECTOR[s].indexOf(key) !== -1) return OPEN5[s];
    return OPEN5.all;
  }
  /* "₱300,000 to ₱1 million" as numbers. Null when the customer did not say. */
  function budget(text) {
    var t = String(text || "").replace(/,/g, "").toLowerCase();
    if (/under/.test(t)) return { low: 0, high: 100000 };
    if (/over/.test(t)) return { low: 1000000, high: null };
    var m = t.match(/(\d+(?:\.\d+)?)\s*(million|m\b)?\s*to\s*\D*(\d+(?:\.\d+)?)\s*(million|m\b)?/);
    return m ? { low: n(m[1]) * (m[2] ? 1e6 : 1), high: n(m[3]) * (m[4] ? 1e6 : 1) } : null;
  }
  /* The first number in "₱15,000 a month" or "15k". */
  function amount(text) { var m = /(\d[\d,]*(?:\.\d+)?)\s*(k\b|thousand|million|m\b)?/i.exec(String(text || "")); if (!m) return 0; return n(m[1].replace(/,/g, "")) * (/^k|thou/i.test(m[2] || "") ? 1e3 : /^m/i.test(m[2] || "") ? 1e6 : 1); }

  /* The building work for one business at this place: how many square metres, and what they cost. Null when
   * nothing is built or changed, or when the published startup cost holds the work already. */
  function build(key, lot, o) {
    var P = PLACE.of(lot), has = holds(o), room = LAND.floorOf(lot), land = LAND.sizeOf(lot), fit = LAND.fits(key, lot), typed = LAND.readSize((lot || {}).floor), parts = [], said = /(\d+) sqm/.exec(String((o || {}).label || ""));
    if (!P.changes) return null;
    var open = LAND.OUTDOOR.indexOf(key) !== -1, sqm = open ? 20 : said ? Number(said[1]) : fit.usual || 30, add = function (name, area, rate) { parts.push({ name: name, sqm: area, low: area * rate[0], high: area * rate[1], rate: rate }); };
    if (P.work === "renovate") {
      sqm = Math.max(4, Math.min(sqm, room ? room.sqm : sqm));
      if (!has) add("Renovation of " + nf(sqm) + " sqm", sqm, RATE.renovate);
    } else {
      if (typed) sqm = typed; else if (land) sqm = Math.max(4, Math.min(sqm, Math.round(land.sqm * 0.7)));
      if (P.work === "rebuild") { var old = LAND.readSize((lot || {}).old) || Math.min(100, land ? Math.round(land.sqm * 0.6) : 100); add("Tearing down " + nf(old) + " sqm", old, P.on === "house" ? RATE.house : RATE.frame); }
      if (has !== "building") add("Building " + nf(sqm) + " sqm", sqm, has === "fitout" ? RATE.shell : sqm <= 30 ? RATE.small : RATE.shop);
    }
    if (!parts.length) return null;
    var low = parts.reduce(function (t, x) { return t + x.low; }, 0), high = parts.reduce(function (t, x) { return t + x.high; }, 0);
    return { sqm: sqm, low: low, high: high, mid: (low + high) / 2, parts: parts, by: RATE_SRC };
  }
  /* The published options that make sense here: the price of a whole new building is no use to someone who has one. */
  function options(b, lot) { var stands = PLACE.of(lot).inside; return (b.start || []).map(function (o, i) { return { o: o, i: i }; }).filter(function (x) { return !(stands && holds(x.o) === "building"); }); }

  /* What the calculator opens with for one business of the report. `lot` holds the customer's answers;
   * `option` is the published setup they tapped, when they did. */
  function defaults(b, region, lot, option) {
    lot = lot || {};
    var key = String(b.name || ""), r = RUN[key] || ["customer", 200, 60, 1, 8000], opts = b.start || [], able = options(b, lot).map(function (x) { return x.i; }), bud = budget(lot.budget), P = PLACE.of(lot);
    // The published option that fits the customer's budget; else the smallest one.
    var fit = able.filter(function (i) { return bud && (bud.high == null || opts[i].low <= bud.high); }), pick = able.indexOf(option) !== -1 ? option : fit.length ? fit[bud.high == null ? fit.length - 1 : 0] : able.length ? able[0] : -1;
    var o = opts[pick], rent = P.tenure === "rent" ? amount(lot.rent) : 0, work = build(key, lot, o);
    var i = { option: o ? pick : -1, setup: o ? near((o.low + (o.high || o.low)) / 2) : bud ? near(bud.high ? (bud.low + bud.high) / 2 : bud.low) : 0, unit: r[0], monthly: !!r[5], sale: r[1], goods: r[2], staff: r[3], wage: wage(region), other: r[4], rent: rent, days: r[5] ? 1 : 26, aim: AIM[key] || 24, qty: 0,
      // What the customer may add. Nothing here is guessed: each stays at nothing until it is typed.
      stock: 0, signs: 0, permits: PERMITS, deposit: 3, reserve: 3, net: 0, supplies: 0, ads: 0, loan: 0, own: 0, have: 0, borrow: 0, once: [], month: [] };
    // Building work, when the place needs it. A building serves for many years, so the part of the money that
    // goes into it is given eight years to come back; on rented land all of it must be back before the lease ends.
    i.build = work ? near(work.mid) : 0; i.building = P.changes || P.unsure; i.work = P.work;
    if (i.build && i.aim < 96) i.aim = Math.round((i.aim * i.setup + 96 * i.build) / (i.setup + i.build) / 6) * 6;
    if (P.tenure === "rent" && P.lease) i.aim = Math.max(6, Math.min(i.aim, Math.round(P.lease * 12)));
    // Not a forecast: the number of sales that would bring the startup money back in the time aimed for.
    i.qty = Math.max(1, Math.ceil(targets(i).aim)); return i;
  }
  /* Rows the customer added, each { name, pesos }. */
  function added(list) { return (list || []).filter(function (x) { return n(x.pesos) > 0; }); }
  function sum(list) { return added(list).reduce(function (t, x) { return t + n(x.pesos); }, 0); }
  /* Every bill of a month, one line each. Workers count for 26 days with their 13th month and benefits. */
  function bills(i) {
    return [["rent", "Rent", n(i.rent)], ["staff", "Workers", n(i.staff) * n(i.wage) * 26 * STAFF_LOAD], ["other", "Electricity, water and other bills", n(i.other)], ["net", "Internet and phone", n(i.net)], ["supplies", "Repairs and supplies", n(i.supplies)], ["ads", "Ads and promos", n(i.ads)], ["loan", "Loan payment", n(i.loan)], ["own", "Your own pay", n(i.own)]]
      .map(function (x) { return { id: x[0], label: x[1], pesos: x[2] }; }).concat(added(i.month).map(function (x) { return { id: "more", label: x.name || "Other", pesos: n(x.pesos) }; })).filter(function (x) { return x.pesos > 0; });
  }
  function fixed(i) { return bills(i).reduce(function (t, x) { return t + x.pesos; }, 0); }
  var WORKS = { "new": "Building", renovate: "Renovation", rebuild: "Tearing down and building" };
  function monthsOf(v, usual) { return v == null ? usual : n(v); }
  var FEW = ["", "month", "two months", "three months", "four months", "five months", "six months"];
  /* " and three months of bills", for a caption under the money to open. */
  function kept(i) { var w = monthsOf(i.reserve, 3); return w > 0 ? " and " + (w === 1 ? "one month" : FEW[w] || w + " months") + " of bills" : ""; }
  /* Everything needed before and at opening: the setup, permits, the usual three months to a landlord, and
   * three months of bills in hand while customers find the place. The customer changes any of them. */
  function money(i) {
    var f = fixed(i), wait = monthsOf(i.reserve, 3), paper = i.permits == null ? (n(i.setup) || n(i.build) ? PERMITS : 0) : n(i.permits);
    var lines = [["Setup and equipment", n(i.setup)], [WORKS[i.work] || "Building work", n(i.build)], ["First stock", n(i.stock)], ["Permits and registration", paper], ["Signs and opening day", n(i.signs)], ["Rent deposit and advance", monthsOf(i.deposit, 3) * n(i.rent)]]
      .concat(added(i.once).map(function (x) { return [x.name || "Other", n(x.pesos)]; }), [["Bills for the first " + (FEW[wait] || wait + " months"), wait * f]]).filter(function (x) { return x[1] > 0; });
    return { lines: lines.map(function (x) { return { label: x[0], pesos: near(x[1]) }; }), total: near(lines.reduce(function (s, x) { return s + x[1]; }, 0)) };
  }
  /* The part of the opening money that comes from the customer's own pocket. A loan is paid back by the month,
   * inside the bills, so counting it here again would count it twice. */
  function put(i) { return Math.max(0, money(i).total - n(i.borrow)); }
  function margin(i) { return n(i.sale) * (1 - clamp(n(i.goods), 0, 100) / 100); }
  function month(i, qty) { var sales = qty * n(i.sale) * n(i.days), f = fixed(i); return { sales: sales, goods: sales * clamp(n(i.goods), 0, 100) / 100, bills: f, left: qty * margin(i) * n(i.days) - f }; }
  /* Sales a day (or a month) needed to cover the bills, to bring the money back in the time aimed for
   * (two years for most businesses), and to do it in half that time. */
  function targets(i) {
    var m = margin(i) * n(i.days), f = fixed(i), t = put(i), need = function (x) { return m > 0 ? x / m : Infinity; };
    var a = n(i.aim) || 24;
    return { even: need(f), aim: need(f + t / a), fast: need(f + 2 * t / a) };
  }
  function back(total, left) { return left > 0 ? total / left : Infinity; }
  /* The three months side by side, what each what-if does, and where the money stands at the end of the
   * line (three years for most businesses).
   * `b` is the business in the report; with it come the share of nearby spending and the effect of
   * one more competitor (buyers split evenly between the shops there are). */
  function calc(i, b) {
    b = b || {};
    var total = money(i).total, mine = put(i), have = n(i.have) + n(i.borrow), q = n(i.qty), t = targets(i), here = n(b.here), keep = (here + 1) / (here + 2);
    var span = Math.round((n(i.aim) || 24) * 1.5);  // the money line runs half as long again as the aim: three years for most
    var row = function (id, label, qty, change) { var j = change ? Object.assign({}, i, change) : i, m = month(j, qty); return { id: id, label: label, qty: qty, sales: m.sales, goods: m.goods, bills: m.bills, left: m.left, months: back(mine, m.left), end: m.left * span - mine }; };
    var sales = month(i, q).sales, spend = n(b.spending_month);
    return {
      total: total, put: mine, have: have, gap: have > 0 ? total - have : null, targets: t, plan: q, span: span, partial: !(n(i.setup) > 0),  // partial: nobody has said what the setup costs yet
      cases: [row("slow", "Slow month", q * 0.7), row("plan", "As planned", q), row("busy", "Busy month", q * 1.3)],
      whatif: [row("rival", "One more competitor opens", q * keep), row("rent", "Rent goes up 20%", q, { rent: n(i.rent) * 1.2 }), row("goods", "Supplies cost 10% more", q, { goods: clamp(n(i.goods) * 1.1, 0, 100) }), row("wage", "Wages go up 10%", q, { wage: n(i.wage) * 1.1 })].filter(function (x) { return (x.id !== "rent" || n(i.rent) > 0) && (x.id !== "wage" || n(i.staff) > 0); }),
      share: spend > 0 ? 100 * sales / spend : null, keep: Math.round(100 * keep),
    };
  }
  /* The money line of one case: minus the startup money at month 0, then what is left each month. */
  function line(total, left, months) { var out = []; for (var m = 0; m <= months; m++) out.push(left * m - total); return out; }

  /* The risks of this business at this spot, each low, medium or high with its reason. The marks
   * follow plain rules, so the page, the PDF and a person checking them get the same answer. */
  function risks(r, b, i, lot) {
    var out = [], add = function (name, level, why) { out.push({ name: name, level: level, why: why }); };
    var v = (r && r.verdict) || {}, loc = (r && r.location) || {}, tr = (r && r.traffic) || {}, c = calc(i, b), here = n(b.here), usual = n(b.usual), high = n(b.usual_high == null ? b.usual : b.usual_high);
    var way = (r && r.access) || (lot && lot.road === "No road yet") ? WAY.answer(r, lot) : null;
    if (way) add("Getting there", { good: "low", careful: "medium", check: "medium", problem: "high" }[way.level], way.text);
    if (b.likely != null) add("Competitors", "medium", "Maps miss most of them. About " + b.likely + (b.likely === 1 ? " is" : " are") + " likely within " + WAY.reach(b.radius_km) + ".");
    else if (b.loose) add("Competitors", "medium", (here ? "Our map shows " + here : "Our map shows none") + " within " + WAY.reach(b.radius_km) + ". Shops are not compared in this lighter report, so count on foot.");
    else if (b.unsure && !here) add("Competitors", "medium", "None on our map within " + WAY.reach(b.radius_km) + ", but it misses shops here. Check Google Maps first.");
    else add("Competitors", here > high ? "high" : here >= usual && here > 0 ? "medium" : "low", here + " within " + WAY.reach(b.radius_km) + ". Similar places usually have " + (b.usual_low != null && b.usual_low !== b.usual_high ? b.usual_low + " to " + b.usual_high : b.usual_high != null ? b.usual_high : usual) + ".");
    if (c.share != null) add("Buyers you need", c.share < 5 ? "low" : c.share <= 15 ? "medium" : "high", "Your plan needs " + pct(c.share) + " of what families nearby spend on this group of goods.");
    var bud = n(i.have) > 0 ? { low: 0, high: n(i.have) + n(i.borrow) } : budget(lot && lot.budget);
    if (c.partial) add("Money to start", "medium", "No startup cost is published for it. Ask a supplier for a quote first.");
    else add("Money to start", !bud ? "medium" : bud.high == null || c.total <= bud.high ? "low" : c.total <= bud.high * 1.5 ? "medium" : "high", bud ? (bud.high == null || c.total <= bud.high ? "It fits the budget you gave." : "It is above the budget you gave.") : "You did not give a budget, so compare it with what you can afford to lose.");
    var P = PLACE.of(lot), plan = c.cases[1];
    if (P.tenure === "rent") {
      var end = Math.round(P.lease * 12), late = P.lease && !c.partial && plan.months > end + 0.5;
      add("The lease", !P.lease ? "medium" : late ? "high" : P.builds ? "medium" : "low", !P.lease ? "You did not say how many years the lease runs. Spend nothing on the place before it is signed." : late ? "At this plan your money comes back after the lease ends. Ask for a longer one, or spend less." : P.builds ? "The money can come back in time, but what you build stays on the owner\u2019s land. Write in the lease who keeps it." : "The money can come back before the lease ends.");
    }
    var slow = c.cases[0];
    add("Slow months", slow.left >= 0 ? "low" : slow.left > -0.25 * fixed(i) ? "medium" : "high", slow.left >= 0 ? "Bills are still covered with 3 in 10 fewer sales." : "With 3 in 10 fewer sales the month ends short.");
    var road = (tr.roads || [])[0], kind = String(b.kind || "");
    if (road && (kind === "roadside" || kind === "town centre" || kind === "destination")) { var ok = road.beside && /^(trunk|primary|secondary|tertiary)$/.test(road["class"]), crowd = !ok && kind === "town centre" && WAY.open(WAY.of(r)) ? WAY.places(r, b).filter(function (x) { return x.crowd && x.min <= 5; })[0] : null; add("Passing customers", ok ? "low" : kind === "destination" || crowd ? "medium" : "high", ok ? "The spot is on a through road." : crowd ? "It is not on a through road, but " + crowd.name + " is a " + crowd.min + "-minute walk away." : "This business lives on people passing, and the map shows no through road at the spot."); }
    var wet = !!(loc.low_spot || loc.low_coast), steep = n(loc.slope_pct) >= 18;
    add("Rain, flood and slope", wet || steep || /flood/i.test((lot && lot.ground) || "") ? "high" : loc.water_m != null && loc.water_m <= 100 || n(loc.slope_pct) >= 8 ? "medium" : "low", wet ? "The spot is on low ground. Check the flood maps." : steep ? "The ground is steep. Ask an engineer before you build." : loc.water_m != null && loc.water_m <= 100 ? "Water is close by. Ask about flooding." : n(loc.slope_pct) >= 8 ? "The ground slopes, so building can cost more." : "Nothing on the map points to flood or slope trouble.");
    var open5 = survive(b.name);
    add("Staying open", open5 >= 55 ? "medium" : "high", "In the United States " + open5 + " in 100 shops of this group are still open after five years. No Philippine figure is published.");
    add("How sure the map is", v.confidence === "high" ? "low" : v.confidence === "medium" ? "medium" : "high", v.confidence === "low" ? "The map is thin or the comparison is rough here, so count the shops yourself." : "Small shops can be missing from the map.");
    var pts = out.reduce(function (s, x) { return s + (x.level === "high" ? 2 : x.level === "medium" ? 1 : 0); }, 0), part = pts / (2 * out.length), any = out.some(function (x) { return x.level === "high"; });
    // One high risk is enough to keep the whole from being called low.
    return { rows: out, level: part >= 0.5 ? "high" : part >= 0.2 || any ? "medium" : "low", points: pts, of: 2 * out.length };
  }
  function pct(v) { return v < 0.1 ? "under 0.1%" : v < 10 ? (Math.round(v * 10) / 10) + "%" : Math.round(v) + "%"; }

  return { kept: kept, RATE: RATE, RATE_SRC: RATE_SRC, holds: holds, build: build, options: options, STAFF_LOAD: STAFF_LOAD, PERMITS: PERMITS, start: start, wage: wage, WAGE_SRC: WAGE_SRC, budget: budget, amount: amount, defaults: defaults, money: money, put: put, bills: bills, fixed: fixed, month: month, targets: targets, calc: calc, line: line, risks: risks, survive: survive, near: near, pct: pct, START: START, SRC: SRC, RUN: RUN, WAGE: WAGE };
});
