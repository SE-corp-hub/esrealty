/* Paid Location Business Report: the signs that people want a business at this spot.
 *
 * Four signs, each strong, some or weak, by plain rules, so the page, the PDF, the spreadsheet and a
 * person checking them get the same answer:
 *   search   how often its word is typed into Google in the province, against every other word measured
 *   money    what families in reach spend on its group of goods, shared between the shops there are,
 *            against what the calculator's plan sells
 *   room     how many there are against similar places (the "threshold" method of the University of
 *            Minnesota Extension: people for each business)
 *   near     the customers at hand: for a neighbourhood shop, the people within a walk against the number
 *            shops of its kind usually have around them; for the others, a through road or crowd makers
 * Customers are counted within 1 km or less.
 * A sign with no figure is left out, never guessed. The overall word is their plain average.
 *
 * The search figures come from tools/location/search_demand.js and sit in report.search. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./location_way.js"));
  else root.ESREALTY_LR_DEMAND = factory(root.ESREALTY_LR_WAY);
})(typeof self !== "undefined" ? self : this, function (WAY) {
  "use strict";
  var SIGNS = [["search", "Searches"], ["money", "Money"], ["room", "Room"], ["near", "People"]], WORD = ["Weak", "Some", "Strong"];

  function n(v) { v = Number(v); return isFinite(v) ? v : 0; }
  function nf(v) { return String(Math.round(n(v))).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function short(v) { return v >= 1e6 ? "\u20b1" + (Math.round(v / 1e5) / 10) + " million" : "\u20b1" + nf(v); }
  function list(r) { return ((r && r.search) || {}).rows || []; }
  function month(r) { var m = /^(\d{4})-(\d{2})$/.exec(((r && r.search) || {}).as_of || ""); return m ? "January February March April May June July August September October November December".split(" ")[m[2] - 1] + " " + m[1] : ""; }

  /* Where one business stands among every word measured. Equal figures share a place, because Google
   * rounds them. */
  function rank(r, name) {
    var all = list(r), row = all.filter(function (x) { return x.name === name; })[0]; if (!row) return null;
    var above = all.filter(function (x) { return x.n > row.n; }).length, same = all.filter(function (x) { return x.n === row.n; }).length;
    return { row: row, place: above + 1, of: all.length, tie: same > 1, level: above < all.length / 3 ? 2 : above < all.length * 2 / 3 ? 1 : 0 };
  }

  /* The signs for one business. `i` holds the calculator's figures for it (see js/location_money.js). */
  function signs(r, b, i) {
    var out = {}, kind = String(b.kind || ""), here = n(b.here), usual = n(b.usual), lo = n(b.usual_low == null ? usual : b.usual_low), hi = n(b.usual_high == null ? usual : b.usual_high), s = (r && r.search) || {};
    var k = rank(r, b.name), walk = kind === "neighbourhood";
    if (k) {
      // People walk to a neighbourhood shop without searching, so few searches say nothing against it.
      out.search = { level: walk && k.level === 0 ? null : k.level, n: k.row.n, rank: k,
        text: nf(k.row.n) + " searches a month for \u201c" + k.row.word + "\u201d in " + s.area + ", number " + k.place + " of " + k.of + (k.tie ? " (shared)" : "") + "." + (k.row.town != null && s.town ? " " + nf(k.row.town) + " of them in " + s.town + "." : "") + (walk && k.level === 0 ? " People walk to this kind of shop, so few search for it." : "") };
    } else out.search = { level: null, text: list(r).length ? "This word is not measured yet for " + s.area + "." : "Search figures for " + (((r && r.place) || {}).province || "this province") + " are not in yet." };
    var spend = n(b.spending_month), plan = i ? n(i.qty) * n(i.sale) * n(i.days) : 0, each = spend / (here + 1);
    // A resort or a hotel lives on people who travel, so what the neighbours spend says nothing about it.
    out.money = b.size === "bigger" ? { level: null, text: "Its buyers also come from farther than 1 km, so nearby spending says little." } : spend > 0 && plan > 0 ? { level: each >= 20 * plan ? 2 : each >= 3 * plan ? 1 : 0, each: each, text: "Families within " + WAY.reach(b.radius_km) + " spend about " + short(spend) + " a month on this group of goods. " + (here === 0 && b.unsure ? "Other shops may share it. With none, " : here === 0 ? "No other shop on the map shares it, and " : here === 1 ? "Shared with one other shop, " : "Shared with the " + nf(here) + " shops there are, ") + (each >= 20 * plan ? "that is far more than your plan needs." : each >= 3 * plan ? "that covers your plan, but other goods are in it too." : "that is thin for one more shop.") }
      : { level: null, text: "No household spending figure fits this business." };
    var more = Math.round(usual) - here;
    out.room = b.likely != null ? { level: null, text: "Maps miss most of them. About " + nf(b.likely) + (b.likely === 1 ? " is" : " are") + " likely within " + WAY.reach(b.radius_km) + ", so count on foot." }
      : b.loose ? { level: null, text: (here ? "Our map shows " + nf(here) : "Our map shows none") + " within " + WAY.reach(b.radius_km) + ". Shops are not compared in this lighter report, so count on foot." }
      : here === 0 && b.unsure ? { level: null, text: "Our map misses shops here, so it cannot say. Check Google Maps first." }
      : usual < 0.5 && here === 0 ? { level: null, text: "Similar places rarely have one, so the map cannot say." }
      : { level: here < lo || (more >= 1 && here < 0.6 * usual) ? 2 : here <= hi ? 1 : 0, more: Math.max(0, more),
        text: here > hi ? "Already more here (" + nf(here) + ") than similar places usually have (" + nf(lo) + " to " + nf(hi) + ")." : more >= 1 ? "Similar places with as many people have about " + nf(usual) + ". Here there " + (here === 1 ? "is 1" : here ? "are " + nf(here) : "are none") + ", so there is room for about " + nf(more) + " more." : "About as many here (" + nf(here) + ") as in similar places." };
    out.near = near(r, b, kind);
    var known = SIGNS.map(function (x) { return out[x[0]].level; }).filter(function (v) { return v != null; }), avg = known.reduce(function (t, v) { return t + v; }, 0) / (known.length || 1);
    out.average = avg; out.known = known.length;
    // Two signs are too few to call it strong. In a busy centre or a visitor area buyers come from outside
    // and are in none of these figures, so they cannot make a business weak there.
    out.level = known.length < 2 ? null : avg >= 1.5 ? (known.length > 2 ? 2 : 1) : avg >= 0.9 || outside(r) ? 1 : 0;
    return out;
  }
  function outside(r) { return (((r && r.about) || {}).quick_notes || []).some(function (t) { return /busy centre|visitor area/i.test(t); }); }
  /* "About 1,500 people live within 500 m. One of this kind usually has about 3,300 around it." */
  function peopleSay(b, e) {
    return "About " + nf(WAY.two(e.people)) + " people live within " + WAY.reach(e.km) + ". " + (b.likely != null ? "The country has about one of these for every " + nf(e.typical) + " people." : "One of this kind usually has about " + nf(e.typical) + " around it.") + (e.busy ? " Workers and shoppers also come here and are not counted." : "");
  }
  function near(r, b, kind) {
    var a = WAY.of(r), roads = ((r && r.traffic) || {}).roads || [];
    if (kind === "neighbourhood" || kind === "land-based") {
      var e = WAY.enough(r, b), ppl = WAY.within(r, 1);
      if (e) return { level: e.level, text: peopleSay(b, e) };
      if (ppl == null) return { level: null, text: "No people figure for this spot." };
      return { level: ppl >= 5000 ? 2 : ppl >= 1500 ? 1 : 0, text: "About " + nf(WAY.two(ppl)) + " people live within 1 km, and this shop serves the houses around it." };
    }
    if (["town centre", "roadside", "destination"].indexOf(kind) === -1) return { level: null, text: "Its buyers are other businesses, so passers-by matter less." };
    // Crowd makers within five minutes on foot (a school, a market, a terminal) work like a through road.
    var by = WAY.places(r, b).filter(function (x) { return x.crowd && x.min <= 5; });
    if (a && WAY.open(a) && by.length >= 2) return { level: 2, text: by[0].name + " and " + by[1].name + " bring people within a five-minute walk." };
    if (a && !WAY.open(a) && !a.no_cars) return { level: 0, text: "It needs people passing, and no road reaches the spot on the map." };
    if (!roads.length) return { level: null, text: "No road on the map to judge the passers-by." };
    var through = roads.filter(function (x) { return /^(trunk|primary|secondary|tertiary)$/.test(x["class"]); }).sort(function (a, b) { return a.m - b.m; })[0], at = through && (through.beside || through.m <= 60);
    return { level: at ? 2 : through && through.m <= 500 ? 1 : 0, text: at ? "The spot is on a through road, where people pass." : through && through.m <= 500 ? "A through road is " + nf(through.m) + " m away." : "It needs people passing, and the nearest through road is " + (through ? (through.m < 1000 ? nf(through.m) + " m" : (Math.round(through.m / 100) / 10) + " km") + " away." : "not close.") };
  }
  /* Every business of the report with its signs. `inputs(b)` answers the calculator's figures for it. */
  function table(r, inputs) { return ((r && r.businesses) || []).map(function (b) { return { b: b, name: b.name, asked: !!b.asked, s: signs(r, b, inputs(b)) }; }); }
  /* The finding of the section, as its heading. */
  function head(rows, nice) {
    var idea = rows.filter(function (x) { return x.asked; })[0], best = rows.filter(function (x) { return x.s.level != null; }).sort(function (a, b) { return b.s.level - a.s.level || b.s.average - a.s.average; })[0];
    if (idea && idea.s.level != null) return "Your idea shows " + ["weak", "some", "strong"][idea.s.level] + " signs of demand";
    if (!best) return "Signs of demand";
    // The report's own first pick is named when it is strong, so the report does not seem to change its mind.
    if (rows[0].s.level === 2) return nice(rows[0].name) + " shows strong signs of demand";
    return best.s.level === 0 ? "No business shows strong signs of demand" : best.s.level === 2 ? nice(best.name) + " shows the strongest signs of demand" : nice(best.name) + " shows the best signs of demand, but not strong ones";
  }
  /* The most searched words, ready to draw: the first `most`, then the businesses in `keep` that stand
   * lower. One word far above the rest would flatten the others, and so would two or three that stand up there
   * together (restaurant and hotel in Batangas), so every bar before the first big drop is cut and marked as cut. */
  function top(r, most, keep) {
    var all = list(r), rows = all.slice(0, most), lead = 0, i;
    for (i = 1; i <= 3 && i < all.length; i++) if (all[i - 1].n > 3 * all[i].n) { lead = i; break; }
    var full = lead ? all[lead].n * 1.25 : all.length ? all[0].n : 1;
    all.slice(most).forEach(function (x) { if ((keep || []).indexOf(x.name) !== -1) rows.push(x); });
    return rows.map(function (x) { var at = all.indexOf(x); return { row: x, place: rank(r, x.name).place, part: Math.max(0.012, Math.min(1, x.n / full)), cut: at < lead, low: at >= most }; });
  }
  /* The line under the list that says which bars were cut. */
  function cutNote(rows) {
    var n = (rows || []).filter(function (x) { return x.cut; }).length;
    return n === 1 ? "The first bar is cut short to fit." : n ? "The first " + n + " bars are cut short to fit." : "";
  }
  function note(r) {
    var s = (r && r.search) || {};
    return "Google searches a month made inside " + s.area + ", the average of the 12 months to " + month(r) + ", from the Google Ads keyword figures. They cover the whole province, not only the streets around the spot, and some people look for a place elsewhere. Google rounds them.";
  }
  return { SIGNS: SIGNS, WORD: WORD, rank: rank, signs: signs, table: table, head: head, top: top, cutNote: cutNote, note: note, peopleSay: peopleSay, outside: outside, month: month, list: list };
});
