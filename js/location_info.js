/* Paid Location Business Report: the result as one picture.
 *
 * Turns the eleven questions of js/location_brief.js into an infographic. Each question that has a picture
 * becomes a panel: one large figure, one drawing, one sentence. The page (js/location_scene.js) and the PDF
 * (js/location_report_pdf.js) draw the same panels from the same data, so they never disagree.
 *
 * What the drawings follow, and why:
 *   - Small counts are rows of the thing itself, one figure for each. People read and remember these better
 *     than plain bars (Haroz, Kosara and Franconeri 2015). A count too large for that is a bar with its number.
 *   - The number is always written too. A grid of figures alone is read no better than a labelled bar
 *     (a randomised study of 407 readers, 2021, PMC8301663).
 *   - One message in each panel, and no picture that only decorates.
 *   - Green, terracotta and red mean good, careful and problem here and nowhere else. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./location_money.js"), require("./location_demand.js"), require("./location_idea.js"), require("./location_way.js"));
  else root.ESREALTY_LR_INFO = factory(root.ESREALTY_LR_MONEY, root.ESREALTY_LR_DEMAND, root.ESREALTY_LR_IDEA, root.ESREALTY_LR_WAY);
})(typeof self !== "undefined" ? self : this, function (MONEY, DEMAND, IDEA, WAY) {
  "use strict";
  function n(v) { v = Number(v); return isFinite(v) ? v : 0; }
  function nf(v) { return String(Math.round(n(v))).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function near(v) { v = n(v); return nf(v >= 10000 ? Math.round(v / 1000) * 1000 : v >= 1000 ? Math.round(v / 100) * 100 : v >= 100 ? Math.round(v / 10) * 10 : v); }
  function peso(v) { v = n(v); return "\u20b1" + (v >= 1e6 ? (Math.round(v / 1e5) / 10) + " million" : nf(v >= 1e4 ? Math.round(v / 1000) * 1000 : v)); }
  function title(b) { return IDEA ? IDEA.title(b.name) : b.name; }

  /* The figures of the picture rows, filled, on a square of 24. The PDF draws the same outlines. */
  var GLYPH = {
    person: "M12 1.500a4.750 4.750 0 1 1 0 9.500a4.750 4.750 0 0 1 0 -9.500zM4 22.500v-4.500a6 6 0 0 1 6 -6h4a6 6 0 0 1 6 6v4.500z",
    shop: "M4.500 2h15l2.500 6.500h-20zM3.500 10h17v12h-5.500v-7h-5v7h-6.500z",
    home: "M12 2l10.500 9h-3v11h-5.500v-7h-4v7h-5.500v-11h-3z",
  };
  /* How many people one figure stands for, so that a row is never longer than `most`. */
  function unitFor(total, most) {
    for (var p = 1; p < 1e9; p *= 10) for (var k = 0; k < 3; k++) { var u = [1, 2, 5][k] * p; if (total / u <= most) return u; }
    return 1;
  }

  /* ---------------- one picture for each question ---------------- */
  /* The way in: how far the roads are, each distance as a piece of road drawn to one scale. */
  function access(r) {
    var a = WAY.of(r), d = (a && a.road) || {}, m = a && a.main, t = a && a.town, rows = []; if (!a) return null;
    var cut = a.level === "off" || a.level === "none" || a.level === "path";
    if (cut) { if (!d.m) return null; rows.push({ icon: "road", name: "Nearest road", what: d.name || "", m: d.m, none: true }); }
    if (m && m.m > 0) rows.push({ icon: "car", name: "Main road", what: m.name || "", m: m.m });
    if (t && t.m > 0) rows.push({ icon: "building", name: "Town centre", what: t.name || "", m: t.m });
    if (!rows.length) return null;
    rows.sort(function (x, y) { return x.m - y.m; }); var far = rows[rows.length - 1].m;
    rows.forEach(function (x) { x.part = Math.max(0.12, x.m / far); x.says = WAY.dist(x.m); });
    var on = !cut && m && m.m === 0;
    return { big: cut ? WAY.dist(d.m) : on ? "On the main road" : m && m.m > 0 ? WAY.dist(m.m) : WAY.dist(t.m), head: cut ? "to the nearest road" : on ? m.name || "" : m && m.m > 0 ? "from the main road" : "from " + (t.name ? t.name + " centre" : "the town centre"), pic: { type: "road", rows: rows } };
  }
  /* What people look for, and what the families around already spend on it. */
  function want(r, b, i) {
    var s = DEMAND.signs(r, b, i).search, k = s.rank, spend = b.size !== "bigger" ? n(b.spending_month) : 0, area = ((r && r.search) || {}).area || "";
    if (s.n == null && !spend) return null;
    var on = b.group && IDEA ? IDEA.group(b.group).toLowerCase() : "this group of goods", near = "within " + WAY.reach(b.radius_km), here = n(b.here);
    if (s.n != null) return { big: nf(s.n), head: "Google searches a month in " + area, pic: { type: "want", word: k ? k.row.word : "", icon: "wallet", spend: spend ? peso(spend) : "", on: spend ? "spent on " + on + " each month, by families " + near : "" } };
    // No search figure: the money, and what is left for each shop when they share it.
    return { big: peso(spend), head: "spent on " + on + " each month, " + near, pic: here > 1 ? { type: "want", word: "", icon: "shop", spend: peso(spend / here), on: "for each of the " + nf(here) + " shops, if they all sell the same" } : null };
  }
  /* The people who live close: one figure for so many, the dark ones within a ten-minute walk. */
  function people(r) {
    var P = (r && r.people) || {}, one = (P.rings || []).filter(function (x) { return x.km === 1; })[0], half = (P.rings || []).filter(function (x) { return x.km === 0.5; })[0], rc = P.roof_check, foot = (WAY.of(r) || {}).walkers;
    // New houses the population map does not know yet: count the houses instead.
    var roofs = rc && rc.people_from_roofs > 1.5 * rc.people_on_map, homes = (WAY.of(r) || {}).homes, all = roofs ? n(rc.roofs) : one ? n(one.mid) : 0; if (!(all > 0)) return null;
    var known = roofs ? !!homes : !!(foot || half), close = roofs ? (homes ? n(homes.walk10) : 0) : foot ? n(foot.min10) : half ? n(half.mid) : 0, unit = unitFor(all, 30), what = roofs ? "houses" : "people", within = roofs || foot ? "a 10-minute walk" : "500 m"; close = Math.min(all, close);
    return { big: near(all), head: roofs ? "houses within 1 km" : "people live within 1 km",
      pic: { type: "count", glyph: roofs ? "home" : "person", n: Math.max(1, Math.round(all / unit)), on: !known ? Math.max(1, Math.round(all / unit)) : close > 0 ? Math.max(1, Math.round(close / unit)) : 0, unit: unit, one: unit === 1 ? "" : "One figure is " + nf(unit) + " " + what + ".",
        key: !known ? [] : [close > 0 ? near(close) + " within " + within : "None within " + within, near(Math.max(0, all - close)) + " farther, up to 1 km"] } };
  }
  /* The shops of the same kind: those here, and how many places like this usually have. */
  function rivalsOf(b) {
    var here = n(b.here), lo = b.usual_low != null ? n(b.usual_low) : Math.round(n(b.usual)), hi = Math.max(lo, b.usual_high != null ? n(b.usual_high) : Math.round(n(b.usual)));
    return { here: here, lo: lo, hi: hi, usual: lo === hi ? nf(hi) : nf(lo) + " to " + nf(hi), top: Math.max(here, hi, 1) };
  }
  function room(r, b) {
    var x = rivalsOf(b), big = x.here ? nf(x.here) : "None";
    // In a lighter report the shops are shown as the map has them and compared with nothing (`loose`).
    // A sari-sari store there: the likely number by the people, since maps miss most of them.
    if ((((r || {}).about) || {}).tier === "lighter" && b.likely != null) return { big: "About " + nf(b.likely), head: "likely within " + WAY.reach(b.radius_km) + ", going by the people who live there", pic: { type: "rivals", glyph: "shop", loose: true, label: "Likely", bars: n(b.likely) > 14, here: n(b.likely), lo: 0, hi: 0, usual: "", top: Math.max(n(b.likely), 1) } };
    if (b.loose) return { big: big, head: "like it on our map within " + WAY.reach(b.radius_km), pic: { type: "rivals", glyph: "shop", loose: true, bars: x.here > 14, here: x.here, lo: 0, hi: 0, usual: "", top: Math.max(x.here, 1) } };
    return { big: big, head: (x.here ? "like it" : b.unsure ? "like it on our map" : "like it on the map") + " within " + WAY.reach(b.radius_km), pic: { type: "rivals", glyph: "shop", bars: x.top > 14, here: x.here, lo: x.lo, hi: x.hi, usual: x.usual, top: x.top } };
  }
  /* Who else brings people, nearest first, one of each kind, on the minutes they are away. */
  function crowd(r, b) {
    var seen = {}, list = WAY.places(r, b).filter(function (p) { if (seen[p.kind]) return false; return (seen[p.kind] = 1); });
    var stops = list.filter(function (p) { return p.crowd; }).concat(list.filter(function (p) { return !p.crowd; })).slice(0, 4).sort(function (p, q) { return p.m - q.m; }), life = WAY.lively(r);
    if (!stops.length && !(life && life.here)) return null;
    return { big: life && life.here ? nf(life.here) : nf(stops.length), head: life && life.here ? (life.here === 1 ? "shop or place" : "shops and places") + " within 500 m" : stops.length === 1 ? "place that brings people" : "kinds of places that bring people",
      pic: { type: "stops", rows: stops.map(function (p) { return { icon: p.icon, name: p.label.replace(/ (or|and) .*$/, ""), what: p.name, min: p.min, m: p.m }; }) } };
  }
  /* The money to open, as one bar cut into what it is for. */
  function start(r, b, i) {
    var m = MONEY.money(i), partial = MONEY.calc(i, b).partial; if (partial || !(m.total > 0)) return null;
    // Five pieces at most: the four largest, and the rest of what the customer typed in one.
    var lines = m.lines, big = lines.slice().sort(function (x, y) { return y.pesos - x.pesos; }).slice(0, 4);
    if (lines.length > 5) lines = lines.filter(function (x) { return big.indexOf(x) !== -1; }).concat([{ label: "Everything else", pesos: lines.reduce(function (s, x) { return s + (big.indexOf(x) === -1 ? x.pesos : 0); }, 0) }]);
    return { big: peso(m.total), head: "to open", pic: { type: "stack", parts: lines.map(function (x) { return { name: x.label, pesos: x.pesos, says: "\u20b1" + nf(x.pesos), part: x.pesos / lines.reduce(function (s, y) { return s + y.pesos; }, 0) }; }) } };
  }
  /* The sales that pay the bills, as homes out of the hundred nearest: how many must buy, each day or month. */
  function bills(r, b, i) {
    var even = MONEY.targets(i).even; if (!isFinite(even) || !(even > 0)) return null;
    var q = Math.ceil(even), acc = WAY.of(r), rc = ((r && r.people) || {}).roof_check, walk = acc && acc.homes ? n(acc.homes.walk10) : 0, homes = walk || (rc ? n(rc.roofs) : 0), per = i.monthly ? "month" : "day";
    var out = { big: nf(q), head: (i.unit || "sale") + (q === 1 ? "" : "s") + " a " + per + " to pay the bills", pic: null }, of = homes ? 100 * q / homes : 0;
    // Homes say nothing about a business whose buyers travel, or one that lets rooms by the month.
    if (homes >= 20 && b.size !== "bigger" && !i.monthly) out.pic = { type: "hundred", glyph: "home", on: Math.max(1, Math.min(100, Math.round(of))), under: of < 0.5, over: of > 100, homes: homes,
      says: (of > 100 ? "More sales than there are homes" : of < 0.5 ? "Fewer than 1 in 100 homes" : nf(Math.max(1, Math.round(of))) + " of every 100 homes") + " " + (walk ? "within a 10-minute walk" : "within 1 km") + (of > 100 ? "." : ", if each buys once a day.") };
    return out;
  }
  var PIC = { access: access, want: want, people: people, room: room, crowd: crowd, start: start, bills: bills };

  /* The panels, in the order of the questions, and the questions that stay as a line of text. */
  function panels(list, r, b, i) {
    var out = { panels: [], rows: [] };
    (list || []).forEach(function (x) {
      var p = PIC[x.id] && b ? PIC[x.id](r, b, i) : null;
      if (p) out.panels.push({ id: x.id, q: x.q, level: x.level, mark: x.mark, a: x.a, so: x.so || x.a, to: x.to, big: p.big, head: p.head, pic: p.pic }); else out.rows.push(x);
    });
    return out;
  }
  /* The best backed businesses, and the customer's own idea when it is not among them. */
  function ranking(r, most) {
    // A lighter report ranks by the people within a walk, so its rows say those and not the shops.
    var lighter = (((r || {}).about) || {}).tier === "lighter";
    var all = ((r && r.businesses) || []).map(function (b, k) { var x = rivalsOf(b), e = lighter ? WAY.enough(r, b) : null; return { n: k + 1, name: title(b), key: b.name, asked: !!b.asked, here: x.here, usual: x.usual, top: x.top, hi: x.hi, lo: x.lo, reach: WAY.reach(b.radius_km), unsure: !!b.unsure && !x.here,
      fill: e ? Math.min(1, e.people / e.typical) : null, short: e ? nf(WAY.two(e.people)) + " people, usual " + nf(e.typical) : "",
      says: e ? nf(WAY.two(e.people)) + " people within " + WAY.reach(b.radius_km) + (b.likely != null ? ", one store for every " + nf(e.typical) : ", one usually has " + nf(e.typical)) : b.loose ? (x.here ? nf(x.here) + " on our map" : "None on our map") : b.unsure && !x.here ? "None on our map" : (x.here ? nf(x.here) + " here" : "None here") + ", usually " + x.usual }; });
    var top = all.slice(0, most || 3); return top.concat(all.slice(top.length).filter(function (x) { return x.asked; }).slice(0, 1));
  }
  /* What to watch, worst first, in the words of the questions. */
  function watch(list) { return (list || []).filter(function (x) { return x.level === "problem"; }).concat((list || []).filter(function (x) { return x.level === "careful"; })); }
  /* The next step as separate things to do. */
  function todo(r) {
    var t = String((((r || {}).checks) || {}).next_step || "").trim(); 
    // A sentence that explains the one before it stays with it.
    return (t.match(/.+?[.!?](?=\s+[A-Z]|$)/g) || (t ? [t] : [])).reduce(function (out, s) { s = s.trim(); if (out.length && /^(This|That|These|They|It|The|A|An|You|Your)\b/.test(s)) out[out.length - 1] += " " + s; else out.push(s); return out; }, []).slice(0, 4);
  }
  function grade(score) { score = n(score); return score >= 70 ? { level: "good", says: "Strong location" } : score >= 50 ? { level: "careful", says: "Fair location" } : { level: "problem", says: "Weak location" }; }

  return { GLYPH: GLYPH, unitFor: unitFor, panels: panels, ranking: ranking, rivalsOf: rivalsOf, watch: watch, todo: todo, grade: grade, near: near, peso: peso };
});
