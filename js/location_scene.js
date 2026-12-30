/* Paid Location Business Report: the pictures and the calculator of the report page.
 *
 *   see      the satellite photo, a close-up plan and where people live, plus the customer's own photos
 *   way      how customers get there: the access map, the way in and the places within a walk
 *   land     the lot drawn to scale, what fits on it, and uses to tap on and off
 *   map      the map of competitors, one business at a time
 *   demand   the signs that people want a business here, and what the province searches for on Google
 *   brief    the result as one picture: the panels of js/location_info.js, drawn
 *   cover    the spot from the air, at the top of the report
 *   traffic  vehicles a day on the roads by the spot, what draws people there, and a 15-minute counter
 *   money    startup cost, the risk and reward calculator, what-ifs and the risk list
 *
 * js/location_report.js calls page(ui) once and puts these parts in the report; the PDF uses the plain
 * functions at the top, so both draw the same map, the same rows and the same money line. The sums are
 * in js/location_money.js, the rules of demand in js/location_demand.js. What the customer types, counts or photographs stays on their own phone:
 * the calculator and the count in its storage, the photos only while the page is open. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./location_money.js"), null, require("./location_demand.js"), require("./location_brief.js"), require("./location_way.js"), require("./location_land.js"), require("./location_place.js"), require("./location_plan.js"), require("./location_info.js"), require("./location_calc.js"), require("./location_shop.js"));
  else root.ESREALTY_LR_SCENE = factory(root.ESREALTY_LR_MONEY, root, root.ESREALTY_LR_DEMAND, root.ESREALTY_LR_BRIEF, root.ESREALTY_LR_WAY, root.ESREALTY_LR_LAND, root.ESREALTY_LR_PLACE, root.ESREALTY_LR_PLAN, root.ESREALTY_LR_INFO, root.ESREALTY_LR_CALC, root.ESREALTY_LR_SHOP);
})(typeof self !== "undefined" ? self : this, function (MONEY, win, DEMAND, BRIEF, WAY, LAND, PLACE, PLAN, INFO, CALC, SHOP) {
  "use strict";

  /* ---------------- shared by the page and the PDF ---------------- */
  function safe(d) { d = String(d || ""); return /^[Mlz0-9 .-]*$/.test(d) ? d : ""; }
  function spot(t) { var m = /^(-?\d{1,5}),(-?\d{1,5})$/.exec(String(t || "")); return m ? [Number(m[1]), Number(m[2])] : null; }
  function photoOf(r) { var p = ((r && r.scene) || {}).photo; return p && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(String(p.data)) ? p : null; }
  function mapsOf(r) { return ((r && r.scene) || {}).maps || null; }
  /* Which of the two maps to draw for a business, and how far it reaches: its own distance, or as far
   * as the nearest one when there is none inside it. */
  function frame(b, maps) {
    if (!maps) return null;
    var far = (Number(b.radius_km) || 1) * 1000;
    if (!Number(b.here)) (b.rivals || []).forEach(function (x) { var s = spot(x.at); if (s) far = Math.max(far, Math.max(Math.abs(s[0]), Math.abs(s[1])) * 1.12); });
    var half = Math.round(far * 1.07), name = half <= ((maps.near || {}).half_m || 0) * 1.02 ? "near" : maps.wide ? "wide" : "near", m = maps[name];
    return m ? { name: name, map: m, half: Math.min(half, m.half_m) } : null;
  }
  function rivalsOn(b, half) {
    var named = [], used = {}, others = [];
    // The eight nearest get a number and a name; the rest stay small dots.
    (b.rivals || []).slice(0, 8).forEach(function (x, i) { var s = spot(x.at); if (s) { used[x.at] = 1; if (Math.abs(s[0]) <= half && Math.abs(s[1]) <= half) named.push({ n: i + 1, name: x.name, km: x.km, x: s[0], y: s[1] }); } });
    String(b.dots || "").split(" ").forEach(function (t) { var s = spot(t); if (s && !used[t] && Math.abs(s[0]) <= half && Math.abs(s[1]) <= half) others.push({ x: s[0], y: s[1] }); });
    return { named: named, others: others };
  }
  /* Place names that fit the part of the map shown and keep clear of the pins. */
  function labelsOn(m, half, clear, most, names) {
    var out = [];
    (names || m.labels || []).forEach(function (l) {
      var s = spot(l.at); if (!s || Math.abs(s[0]) > half * 0.78 || Math.abs(s[1]) > half * 0.92) return;
      var near = (clear || []).concat([{ x: 0, y: 0 }]).concat(out).some(function (c) { return Math.abs(c.x - s[0]) < half * 0.3 && Math.abs(c.y - s[1]) < half * 0.1; });
      if (!near && out.length < (most || 6)) out.push({ t: l.t, x: s[0], y: s[1] });
    });
    return out;
  }
  function peopleCells(p) {
    if (!p || !p.rows) return [];
    var c = spot(p.cell), rows = String(p.rows).split(" "), mid = (rows.length - 1) / 2, out = [];
    if (!c) return [];
    rows.forEach(function (row, j) { for (var i = 0; i < row.length; i++) { var v = Number(row[i]); if (v > 0) out.push({ x: Math.round((i - mid - 0.5) * c[0]), y: Math.round((j - mid - 0.5) * c[1]), w: c[0], h: c[1], v: v }); } });
    return out;
  }
  /* The access map: one picture of the walk around the spot and, when the main road is farther out, one of the
   * whole way in. `gap` is the piece with no road, from the spot to the nearest one. */
  var FOOT = 850, DOOR = 260;
  function wayViews(r) {
    var m = (mapsOf(r) || {}).access; if (!m) return [];
    // In a town the nearest places stand so close that their pins would hide each other: a closer picture comes first.
    var next = WAY.places(r, null).filter(function (p) { return p.m <= DOOR * 0.8; }).length >= 4 && m.half_m > DOOR * 1.6 ? [{ id: "door", half: DOOR, label: "Next door" }] : [];
    return next.concat(m.half_m > FOOT * 1.3 ? [{ id: "foot", half: FOOT, label: "Within a walk" }, { id: "whole", half: m.half_m, label: "From the main road" }] : [{ id: "foot", half: m.half_m, label: "Within a walk" }]);
  }
  function wayMap(r, b, id) {
    var m = (mapsOf(r) || {}).access, a = WAY.of(r); if (!m || !a) return null;
    var v = wayViews(r).filter(function (x) { return x.id === id; })[0] || wayViews(r)[0], half = v.half, inside = function (p) { return p && Math.abs(p[0]) <= half * 0.96 && Math.abs(p[1]) <= half * 0.96; };
    var pins = v.id !== "whole" ? WAY.places(r, b).map(function (p) { var s = spot(p.at); return inside(s) ? { n: p.n, name: p.name, x: s[0], y: s[1], same: p.same } : null; }).filter(Boolean) : [];
    var gap = spot(m.gap), town = spot(m.town), none = a.level === "off" || a.level === "none";
    // Two places in the same building would hide each other, so the later one moves aside.
    pins.forEach(function (p, i) { for (var k = 0; k < 8 && pins.slice(0, i).concat([{ x: 0, y: 0 }]).some(function (q) { return Math.hypot(q.x - p.x, q.y - p.y) < half * 0.085; }); k++) { var t = i * 2.4 + k; p.x += Math.cos(t) * half * 0.06; p.y += Math.sin(t) * half * 0.06; } });
    return { view: v, half: half, map: m, pins: pins, gap: gap && none && inside(gap) ? { x: gap[0], y: gap[1], m: (a.road || {}).m } : null, town: inside(town) && a.town && Math.hypot(town[0], town[1]) > half * 0.12 ? { t: a.town.name + " centre", x: town[0], y: town[1] } : null,
      roads: labelsOn(m, half, pins, 4, m.roads) };
  }
  function round2(v) { v = Math.round(Number(v) || 0); var p = v >= 100 ? Math.pow(10, String(v).length - 2) : 1; return Math.round(v / p) * p; }
  function nf(n) { return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function dist(m) { return m < 1000 ? nf(m) + " m" : (Math.round(m / 100) / 10) + " km"; }
  function vehicles(x) { return x.low === x.high ? nf(x.mid || x.high) : x.low > 0 ? nf(x.low) + " to " + nf(x.high) : "under " + nf(x.high); }
  /* The traffic of the report as rows: the roads of the spot, then real counts nearby to compare with. */
  function trafficRows(r) {
    var t = (r && r.traffic) || {}, rows = [], big = 0;
    (t.roads || []).forEach(function (x) {
      if (x.basis === "none") { rows.push({ road: true, name: x.name || x.label, sub: (x.name ? x.label + ", " : "") + (x.beside ? "at the spot" : dist(x.m) + " away"), low: 0, high: 0, basis: "none", text: "Not published", rush: "", source: "No count is published for city roads like these, and counts from the provinces do not fit a dense city. Count it yourself below." }); return; }
      big = Math.max(big, x.high);
      rows.push({ road: true, name: x.name || x.label, sub: (x.name ? x.label + ", " : "") + (x.beside ? "at the spot" : dist(x.m) + " away"), low: x.low, high: x.high, mid: x.mid, basis: x.basis, text: vehicles(x) + " a day",
        rush: x.basis === "class" ? "" : x.low === x.high ? nf(round2(x.mid * 0.07)) + " to " + nf(round2(x.mid * 0.12)) : nf(round2(x.low * 0.07)) + " to " + nf(round2(x.high * 0.12)),
        source: x.basis === "counted" ? "Counted by " + (x.by || "the government") + " in " + x.year + ", all vehicles." : x.basis === "counts" ? "Estimate from published counts of this kind of road, " + x.year + ". Motorcycles and tricycles are not in it." : "Usual range for this kind of road, motorcycles included. No count is published for it." });
    });
    if (rows.some(function (x) { return x.basis === "counts"; })) (t.counted_near || []).forEach(function (c) { big = Math.max(big, c.vehicles); rows.push({ road: false, name: c.place, sub: "national road, " + nf(c.km) + " km away", low: c.vehicles, high: c.vehicles, mid: c.vehicles, basis: "real", text: nf(c.vehicles) + " a day", rush: "", source: "" }); });
    return { rows: rows, top: big || 1 };
  }
  function trafficHead(r) {
    var roads = ((r && r.traffic) || {}).roads || [], main = roads.filter(function (x) { return /^(trunk|primary)$/.test(x["class"]); })[0], first = roads[0], count = first && first.basis !== "none" && first.basis !== "class";
    if (!first) return "How busy the spot is";
    if (first.beside && count) return "A busy road at the spot: about " + vehicles(first) + " vehicles a day";
    if (first.beside && /^(residential|living_street|unclassified)$/.test(first["class"])) return "A quiet street, " + (main ? dist(main.m) + " from a busy road" : "away from the busy roads");
    if (first.beside && first.basis === "none") return "On " + (first.name || "a city road") + (main && main !== first ? ", " + dist(main.m) + " from " + (main.name || "a main road") : "");
    if (first.beside) return "A local road, usually " + vehicles(first) + " vehicles a day";
    return main ? "The nearest busy road is " + dist(main.m) + " away" : "No busy road close to the spot";
  }
  /* Everything the counter needs to say about a finished count. A busy hour holds 7% to 12% of a day. */
  function countSays(c) {
    if (!c || !(c.seconds >= 60)) return null;
    var hour = function (n) { return round2((Number(n) || 0) * 3600 / c.seconds); }, v = hour(c.car) + hour(c.moto);
    return { car: hour(c.car), moto: hour(c.moto), walk: hour(c.walk), low: round2(v / 0.12), high: round2(v / 0.07) };
  }
  /* The money line of the three cases, ready to draw: months across, pesos up. */
  function moneyLines(c) {
    var ends = c.cases.map(function (x) { return x.end; }), hi = Math.max.apply(null, ends.concat([0])), lo = Math.min.apply(null, ends.concat([-c.total])), pad = (hi - lo) * 0.06 || 1;
    // A very good month would flatten the other two lines, so the top stops at three times the money put in.
    hi = Math.min(hi, 3 * c.total); return { lo: lo < -2.2 * c.total ? -2.2 * c.total : lo - pad, hi: hi + pad, span: c.span, lines: c.cases.map(function (x) { return { id: x.id, label: x.label, from: -c.total, to: x.end, back: x.months <= c.span ? x.months : null }; }) };
  }
  function peso(n) { n = Math.round(Number(n) || 0); var a = Math.abs(n), t = a >= 1e12 ? (Math.round(a / 1e10) / 100) + " trillion" : a >= 1e9 ? (Math.round(a / 1e7) / 100) + " billion" : a >= 1e6 ? (Math.round(a / 1e4) / 100) + " million" : nf(MONEY ? MONEY.near(a) : a); return (n < 0 ? "\u2212" : "") + "\u20b1" + t; }
  function months(x) { return x.months === Infinity ? "Never at this rate" : x.months > 240 ? "Over 20 years" : x.months >= 36 ? "In about " + (Math.round(x.months / 6) / 2) + " years" : "In about " + Math.max(1, Math.round(x.months)) + " months"; }
  function sold(q, i) { q = Math.ceil(q); return isFinite(q) ? nf(q) + " " + i.unit + (q === 1 ? "" : "s") + (i.monthly ? "" : " a day") : "no number of sales"; }
  function range(o) { return o.high == null ? peso(o.low) + " and up" : o.low === o.high ? "about " + peso(o.low) : peso(o.low) + " to " + peso(o.high); }
  /* Every business of the report side by side: what it costs to open, the sales that cover its bills, and its risk. */
  function sideBySide(r, no, lot) {
    return ((r && r.businesses) || []).map(function (b) {
      // What opening costs at this place: the published setups that make sense in it, each with its building work.
      var o = MONEY.options(b, lot).map(function (x) { var k = MONEY.build(b.name, lot, x.o); return { low: x.o.low + (k ? k.low : 0), high: x.o.high == null ? null : x.o.high + (k ? k.high : 0) }; }), i = inputsOf(r, no, lot, b), t = MONEY.targets(i);
      return { b: b, name: b.name, i: i, low: o.length ? Math.min.apply(null, o.map(function (x) { return x.low; })) : null, high: o.length ? Math.max.apply(null, o.map(function (x) { return x.high || x.low * 2; })) : null, open: o.some(function (x) { return x.high == null; }),
        cost: !o.length ? "No figure published" : o.length === 1 ? range(o[0]) : range({ low: Math.min.apply(null, o.map(function (x) { return x.low; })), high: Math.max.apply(null, o.map(function (x) { return x.high || x.low; })) }), even: sold(t.even, i), possible: isFinite(t.even), level: MONEY.risks(r, b, i, lot).level };
    });
  }
  /* A scale on which each step is ten times the one before: a stall of a few thousand and a station of millions fit on it. */
  function tens(rows) {
    var lo = Math.floor(Math.log10(Math.min.apply(null, rows.map(function (x) { return x.low; })))), hi = Math.ceil(Math.log10(Math.max.apply(null, rows.map(function (x) { return x.high; })))), ticks = [];
    for (var e = lo; e <= hi; e++) ticks.push(Math.pow(10, e));
    return { at: function (v) { return (Math.log10(v) - lo) / Math.max(1, hi - lo); }, ticks: ticks };
  }
  /* The businesses the calculator opens with: the report's order. */
  function firstBiz(r) { var all = (r && r.businesses) || [], asked = all.filter(function (b) { return b.asked; })[0]; return asked ? asked.name : all.length ? all[0].name : ""; }

  /* The signs of demand for every business of the report, with the calculator's figures of this phone. */
  function demandRows(r, no, lot) { return DEMAND && MONEY ? DEMAND.table(r, function (b) { return inputsOf(r, no, lot, b); }) : []; }

  /* ---------------- what the customer did on this phone ---------------- */
  var KEY = "esrealty_lr_mine_v1", photos = {}, mineNow = {};
  function readAll() { try { return JSON.parse(win.localStorage.getItem(KEY) || "{}") || {}; } catch (e) { return {}; } }
  function mine(no) {
    if (!mineNow[no]) { var all = win ? readAll() : {}; mineNow[no] = all[no] && typeof all[no] === "object" ? all[no] : {}; }
    return mineNow[no];
  }
  function keep(no) { if (!win) return; try { var all = readAll(); all[no] = mineNow[no]; var names = Object.keys(all); while (names.length > 12) delete all[names.shift()]; win.localStorage.setItem(KEY, JSON.stringify(all)); } catch (e) { /* storage is full or off: the page still works */ } }
  function photosOf(no) { return photos[no] || []; }
  /* The lot with the size typed on the report page, which wins over the one in the order. */
  function lotNow(no, lot) { var m = mine(no).land || {}, out = Object.assign({}, lot || {}); if (m.sqm) out.sqm = m.sqm; if (m.front) out.frontage = m.front; return out; }
  function bizOf(r, no) { var want = mine(no).biz || firstBiz(r), all = r.businesses || []; return all.filter(function (b) { return b.name === want; })[0] || all[0] || null; }
  function inputsOf(r, no, lot, b) {
    var typed = ((mine(no).calc || {})[b.name]) || {}, d = MONEY.defaults(b, (r.place || {}).region, lot, typed.option);
    Object.keys(typed).forEach(function (k) { if (k !== "option" && typeof d[k] === "number" && isFinite(typed[k])) d[k] = Number(typed[k]); });
    // People know what a thing costs them in pesos; the sums keep it as a share of the price.
    if (typed.cost != null && isFinite(typed.cost)) d.goods = d.sale > 0 ? Math.min(100, 100 * typed.cost / d.sale) : 0;
    ["once", "month"].forEach(function (k) { if (Array.isArray(typed[k])) d[k] = typed[k].slice(0, 8).map(function (x) { return { name: String((x || {}).name || "").slice(0, 40), pesos: Math.max(0, Number((x || {}).pesos) || 0) }; }); });
    // Until the customer types their own number of sales, it follows the other figures.
    if (typed.qty == null) { var t = MONEY.targets(d).aim; d.qty = isFinite(t) ? Math.max(1, Math.ceil(t)) : 1; }
    return d;
  }

  /* ---------------- the page ---------------- */
  function page(ui) {
    var esc = ui.esc, ico = ui.ico, nice = ui.nice, view = "photo", viewOf = "", wayNow = "foot", ticking = null;

    function mapBox(o) {
      // Streets, water and roofs are one drawing; names and pins are real text on top, so they stay readable on a phone.
      var h = o.half, m = o.map || {}, at = function (x, y) { return "left:" + (50 + 50 * x / h).toFixed(2) + "%;top:" + (50 + 50 * y / h).toFixed(2) + "%"; };
      var line = function (d, c) { return d ? '<path class="' + c + '" d="' + safe(d) + '"/>' : ""; };
      return '<div class="lr-mapbox' + (o.cls ? " " + o.cls : "") + '" role="img" aria-label="' + esc(o.say) + '"><svg viewBox="' + [-h, -h, 2 * h, 2 * h].join(" ") + '" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' +
        (o.photo ? '<image href="' + o.photo + '" x="' + -o.photoHalf + '" y="' + -o.photoHalf + '" width="' + 2 * o.photoHalf + '" height="' + 2 * o.photoHalf + '"/>' : "") +
        (o.cells || []).map(function (c) { return '<rect class="lr-m-cell" x="' + c.x + '" y="' + c.y + '" width="' + c.w + '" height="' + c.h + '" style="opacity:' + (0.08 + 0.09 * c.v).toFixed(2) + '"/>'; }).join("") +
        line(m.water, "lr-m-water") + line(m.stream, "lr-m-stream") + line(m.roofs, "lr-m-roof") + line(m.walk, "lr-m-walk") + line(m.track, "lr-m-track") + line(m.small, "lr-m-small") + line(m.mid, "lr-m-mid") + line(m.main, "lr-m-main") + line(m.way, "lr-m-way") +
        (o.gap ? '<path class="lr-m-gap" d="M0 0L' + o.gap.x + " " + o.gap.y + '"/>' : "") +
        (o.rings || []).map(function (k) { return '<circle class="lr-m-ring" r="' + k[0] + '"/>'; }).join("") + '</svg>' +
        (o.rings || []).map(function (k) { return k[0] <= h ? '<span class="lr-m-dist" style="' + at(0, -k[0]) + '">' + esc(k[1]) + '</span>' : ""; }).join("") +
        (o.labels || []).map(function (l) { return '<span class="lr-m-name" style="' + at(l.x, l.y) + '">' + esc(l.t) + '</span>'; }).join("") +
        (o.others || []).map(function (p) { return '<i class="lr-m-dot" style="' + at(p.x, p.y) + '"></i>'; }).join("") +
        (o.pins || []).slice().reverse().map(function (p) { return '<b class="lr-m-pin' + (p.same ? " lr-m-same" : "") + '" style="' + at(p.x, p.y) + '">' + p.n + '</b>'; }).join("") + (o.gap ? '<span class="lr-m-dist lr-m-none" style="' + at(o.gap.x / 2, o.gap.y / 2) + '">' + esc(o.gap.say) + '</span>' : "") +
        '<span class="lr-m-you" style="' + at(0, 0) + '">' + ico("pin") + '</span></div>';
    }
    function chips(name, list, now) { return '<div class="lr-tabs" role="group" aria-label="' + esc(name) + '">' + list.map(function (x) { return '<button type="button" ' + x[0] + ' aria-pressed="' + (x[1] === now) + '">' + esc(x[2]) + '</button>'; }).join("") + '</div>'; }
    function bizChips(r, no, what) { var b = bizOf(r, no); return (r.businesses || []).length > 1 ? chips(what, r.businesses.map(function (x) { return ['data-lr-biz="' + esc(x.name) + '"', x.name, nice(x.name) + (x.asked ? " (your idea)" : "")]; }), b && b.name) : ""; }

    /* 1. See the location */
    function seeView(r) {
      var ph = photoOf(r), maps = mapsOf(r) || {}, cells = peopleCells(((r.scene || {}).people)), out = "";
      if (view === "photo" && !ph) view = maps.close ? "close" : "people";
      if (view === "photo") out = mapBox({ half: ph.half_m, photo: ph.data, photoHalf: ph.half_m, cls: "lr-mapbox-photo", rings: [[500, "500 m"], [1000, "1 km"]], say: "Satellite photo of the area around the spot, about " + dist(2 * ph.half_m) + " across" }) +
        '<p class="lr-src">Satellite photo put together from ' + (ph.passes > 1 ? esc(ph.passes) + " clear passes" : "one clear pass") + ', ' + esc(day(ph.from)) + ' to ' + esc(day(ph.to)) + '. ' + esc(ph.credit) + '.</p>';
      else if (view === "close" && maps.close) out = mapBox({ half: maps.close.half_m, map: maps.close, rings: [[50, "50 m"], [150, "150 m"]], say: "Plan of the buildings and roads within " + maps.close.half_m + " metres of the spot" }) + '<p class="lr-src">Buildings, roads and water within ' + esc(maps.close.half_m) + ' m, from Overture Maps and OpenStreetMap contributors. New buildings can be missing.</p>';
      else if (cells.length) out = mapBox({ half: (maps.near || {}).half_m || 1150, map: { water: (maps.near || {}).water, stream: (maps.near || {}).stream, mid: (maps.near || {}).mid, main: (maps.near || {}).main }, cells: cells, labels: labelsOn(maps.near || {}, (maps.near || {}).half_m || 1150, [], 5), rings: [[500, "500 m"], [1000, "1 km"]], say: "Map of where people live within 1 kilometre. Darker squares hold more people." }) + '<p class="lr-src">Darker squares hold more people. Meta population map, about 2020.</p>';
      return out;
    }
    function day(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || "")); return m ? Number(m[3]) + " " + "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ")[m[2] - 1] + " " + m[1] : ""; }
    function see(r, no, own) {
      var maps = mapsOf(r) || {}, tabs = [];
      if (viewOf !== no) { view = maps.close ? "close" : "photo"; viewOf = no; }  // the photo is at the top of the report already
      if (photoOf(r)) tabs.push(['data-lr-view="photo"', "photo", "From above"]);
      if (maps.close) tabs.push(['data-lr-view="close"', "close", "Up close"]);
      if (peopleCells((r.scene || {}).people).length) tabs.push(['data-lr-view="people"', "people", "Where people live"]);
      if (!tabs.length) return "";
      var pin = Number((r.place || {}).lat) + "," + Number((r.place || {}).lon), pics = seeView(r); // seeView settles which picture is showing
      return '<section class="lr-proof" id="lr-s-see"><h2>See the location</h2>' + (tabs.length > 1 ? chips("Which picture", tabs, view) : "") + '<div class="lr-split"><div data-lr-see>' + pics + '</div><div>' +
        '<div class="lr-links"><a class="lr-btn lr-btn-quiet" href="https://www.google.com/maps/@?api=1&amp;map_action=pano&amp;viewpoint=' + pin + '" target="_blank" rel="noopener">See it from the street</a><a class="lr-btn lr-btn-quiet" href="https://www.google.com/maps/@?api=1&amp;map_action=map&amp;center=' + pin + '&amp;zoom=19&amp;basemap=satellite" target="_blank" rel="noopener">Zoom in on Google Maps</a></div>' +
        (own ? '<div class="lr-own"><h3>Your own photos</h3><p class="lr-fine">Add up to four photos of the lot. They stay on this phone and go into your PDF.</p><div data-lr-photos>' + photoList(no) + '</div></div>' : "") + '</div></div></section>';
    }
    function photoList(no) {
      var list = photosOf(no);
      return (list.length ? '<ul class="lr-photos">' + list.map(function (p, i) { return '<li><img src="' + p.data + '" alt="Your photo ' + (i + 1) + '" width="' + p.w + '" height="' + p.h + '"><button type="button" data-lr-photo-off="' + i + '" aria-label="Remove photo ' + (i + 1) + '">' + ico("cross") + '</button></li>'; }).join("") + '</ul>' : "") +
        (list.length < 4 ? '<label class="lr-btn lr-btn-quiet lr-file"><input type="file" accept="image/*" multiple data-lr-photo>' + (list.length ? "Add another photo" : "Add photos") + '</label>' : "") + '<p class="lr-status" data-lr-photo-status role="status"></p>';
    }

    /* 2. How customers get there: the access map, the way in, and who else brings people */
    function wayPicture(r, no) {
      var b = bizOf(r, no), w = wayMap(r, b, wayNow), a = WAY.of(r); if (!w) return "";
      var m = w.map, whole = w.view.id === "whole", say = WAY.head(r) + ". " + (w.gap ? "The nearest road is " + dist(w.gap.m) + " away. " : "") + w.pins.map(function (p) { return p.n + ", " + p.name; }).join("; ");
      return mapBox({ half: w.half, map: whole ? { water: m.water, stream: m.stream, small: m.small, mid: m.mid, main: m.main, way: m.way } : m, cls: "lr-mapbox-way", pins: w.pins, gap: w.gap ? { x: w.gap.x, y: w.gap.y, say: "No road, " + dist(w.gap.m) } : null, labels: w.roads.concat(w.town ? [w.town] : []), say: say }) +
        '<ul class="lr-key">' + (m.way ? '<li><i class="lr-key-way"></i>Way in from the main road</li>' : "") + (w.gap ? '<li><i class="lr-key-gap"></i>No road here</li>' : "") + (!whole && m.walk ? '<li><i class="lr-key-walk"></i>Within a 10-minute walk</li>' : "") + (w.pins.length ? '<li><i class="lr-key-pin"></i>Brings people</li>' : "") + (w.pins.some(function (p) { return p.same; }) ? '<li><i class="lr-key-pin lr-key-same"></i>Sells the same</li>' : "") + '</ul>';
    }
    /* The four nearest say most of it; the rest wait behind one tap. The numbers are those on the map. */
    function nearest(rows, cls) {
      var ol = function (list, start) { return '<ol class="lr-draws' + cls + '"' + (start ? ' start="' + start + '"' : "") + '>' + list.join("") + '</ol>'; }, cut = rows.length > 5 ? 4 : rows.length;
      return ol(rows.slice(0, cut)) + (rows.length > cut ? '<details class="lr-more"><summary>Show ' + (rows.length - cut) + ' more places</summary>' + ol(rows.slice(cut), cut + 1) + '</details>' : "");
    }
    function wayPlaces(r, no) {
      var b = bizOf(r, no), list = WAY.places(r, b);
      return list.length ? nearest(list.map(function (x) { return '<li' + (x.same ? ' class="lr-walk-same"' : "") + '><i>' + x.n + '</i><div><b>' + esc(x.name) + '</b><small>' + esc(x.label) + '</small><span>' + esc(x.brings) + '.</span></div><p><strong>' + esc(x.min) + ' min</strong>' + (x.same ? '<em class="lr-draw-rival">' + esc(x.says) + '</em>' : '<small>' + esc(dist(x.m)) + '</small>') + '</p></li>'; }), " lr-walks") : '<p class="lr-note">No school, market, church or shop is on the map within a 10-minute walk.</p>';
    }
    function way(r, no, lot) {
      var a = WAY.of(r); if (!a) return "";
      var views = wayViews(r), tiles = WAY.tiles(r), steps = WAY.steps(r), watch = WAY.watch(r, lot), fix = WAY.fix(r, lot), life = WAY.lively(r), pass = WAY.passing(r), main = a.main || {}, p = r.place || {};
      if (!views.some(function (v) { return v.id === wayNow; })) wayNow = views.length ? views[0].id : "foot";
      return '<section class="lr-proof" id="lr-s-way"><h2>' + esc(WAY.head(r)) + '</h2>' + (views.length > 1 ? chips("Which map", views.map(function (v) { return ['data-lr-way="' + v.id + '"', v.id, v.label]; }), wayNow) : "") + '<div class="lr-split"><div data-lr-waymap>' + wayPicture(r, no) + '</div><div>' +
        (fix.length ? '<div class="lr-fix"><h3>How to get a way in</h3><ol>' + fix.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join("") + '</ol></div>' : "") +
        '<ul class="lr-tiles">' + tiles.map(function (t) { return '<li class="lr-tile">' + ico(t.icon) + '<b>' + esc(t.big) + '</b><span>' + esc(t.says) + '</span></li>'; }).join("") + '</ul>' +
        (steps.length > 1 || main.m > 400 ? '<details><summary>The way in, road by road</summary><ol class="lr-route"><li><b>' + esc(main.name || "The main road") + '</b><span>' + esc(main.label) + '</span></li>' + steps.map(function (s) { return '<li><b>' + esc(s.name) + '</b><span>' + esc(dist(s.m)) + '</span></li>'; }).join("") + '<li><b>The spot</b><span>' + (WAY.open(a) ? "" : a.road && a.road.m ? "the last " + esc(dist(a.road.m)) + " has no road" : "") + '</span></li></ol></details>' : "") + '</div></div>' +
        '<h3>Who is within a walk, and who they bring</h3><div data-lr-walks>' + wayPlaces(r, no) + '</div>' + (life ? '<p>' + esc(life.text) + '</p>' : "") + (pass ? '<p>' + esc(pass) + '</p>' : "") +
        (watch.length ? '<h3>Check on your visit</h3><ul class="lr-icolist">' + watch.map(function (x) { return '<li>' + ico("flag") + '<span>' + esc(x) + '</span></li>'; }).join("") + '</ul>' : "") +
        '<div class="lr-links"><a class="lr-btn lr-btn-quiet" href="https://www.google.com/maps/dir/?api=1&amp;destination=' + Number(p.lat) + "," + Number(p.lon) + '" target="_blank" rel="noopener">Directions on Google Maps</a></div>' +
        '<p class="lr-src">Worked out on the road network of Overture Maps and OpenStreetMap. Walking at 75 m a minute. New roads, gates and jeepney routes can be missing.</p></section>';
    }

    /* 3. The map of competitors */
    function rivalMap(r, no) {
      var b = bizOf(r, no), f = b && frame(b, mapsOf(r)); if (!f) return "";
      var on = rivalsOn(b, f.half), here = Number(b.here) || 0, km = Number(b.radius_km), far = WAY.reach(km), shown = on.named.length + on.others.length;
      var title = here === 0 && b.unsure ? "None on our map within " + far + ". It misses shops here, so check Google Maps" : here === 0 ? "None within " + far + (b.rivals && b.rivals[0] ? ". The nearest is " + WAY.reach(b.rivals[0].km) + " away" : "") : here + " within " + far;
      return '<p class="lr-m-head"><b>' + esc(nice(b.name)) + '</b> ' + esc(title) + '.</p>' +
        mapBox({ half: f.half, map: f.map, rings: [[km * 1000, far]], pins: on.named, others: on.others, labels: labelsOn(f.map, f.half, on.named, 5, f.half < 700 ? f.map.roads : null), say: "Map of competitors. " + nice(b.name) + ": " + title }) +
        (on.named.length ? '<ol class="lr-m-list">' + on.named.map(function (x) { return '<li><b>' + x.n + '</b><span>' + esc(x.name) + '</span><small>' + esc(WAY.reach(x.km)) + '</small></li>'; }).join("") + '</ol>' : "") +
        (here > 60 ? '<p class="lr-fine">The 60 nearest are drawn. ' : shown < here ? '<p class="lr-fine">' : '<p class="lr-fine">') + (on.others.length ? "Small dots are the others. " : "") + 'Shops that are not on the map are not shown.</p><p class="lr-src">Map data: Overture Maps, OpenStreetMap contributors.</p>';
    }
    function map(r, no) {
      if (!mapsOf(r) || !(r.businesses || []).length) return "";
      return '<div class="lr-rivalmap" id="lr-s-map"><h3>Where the competitors are</h3>' + bizChips(r, no, "Business on the map") + '<div data-lr-rivalmap>' + rivalMap(r, no) + '</div></div>';
    }

    /* 3. Demand */
    function bars3(level, word) { return '<span class="lr-sig lr-sig-' + (level == null ? "none" : level) + '"><svg viewBox="0 0 20 16" aria-hidden="true">' + [0, 1, 2].map(function (k) { return '<rect x="' + (k * 7) + '" y="' + (10 - k * 5) + '" width="5" height="' + (6 + k * 5) + '" rx="1.5"' + (level != null && k <= level ? "" : ' class="off"') + '/>'; }).join("") + '</svg><span' + (word ? "" : ' class="lr-sr"') + '>' + (level == null ? "No figure" : DEMAND.WORD[level]) + '</span></span>'; }
    function demandOf(r, no, lot) {
      var b = bizOf(r, no), s = DEMAND.signs(r, b, inputsOf(r, no, lot, b)), k = s.search.rank, ICON = { search: "search", money: "wallet", room: "shop", near: "people" };
      return (k ? '<div class="lr-place"><p><b>Number ' + k.place + ' of ' + k.of + '</b> most searched in ' + esc(r.search.area) + '</p><div class="lr-place-line" aria-hidden="true"><i style="left:' + (100 * (k.place - 1) / Math.max(1, k.of - 1)).toFixed(1) + '%"></i></div><p class="lr-place-ends" aria-hidden="true"><span>Most searched</span><span>Least</span></p></div>' : "") +
        '<ul class="lr-risks lr-signl">' + DEMAND.SIGNS.map(function (x) { var q = s[x[0]]; return '<li><div>' + ico(ICON[x[0]]) + '<p><b>' + x[1] + '.</b> ' + esc(q.text) + '</p></div>' + bars3(q.level) + '</li>'; }).join("") + '</ul>';
    }
    function demand(r, no, lot) {
      var rows = demandRows(r, no, lot); if (!rows.length) return "";
      var idea = rows.filter(function (x) { return x.asked; }).map(function (x) { return x.name; }), top = DEMAND.top(r, 10, idea);
      return '<section class="lr-proof" id="lr-s-demand"><h2>' + esc(DEMAND.head(rows, nice)) + '</h2>' +
        '<table class="lr-table lr-signs"><caption>Signs of demand for each business</caption><thead><tr><th scope="col">Business</th>' + DEMAND.SIGNS.map(function (x) { return '<th scope="col">' + x[1] + '</th>'; }).join("") + '</tr></thead><tbody>' +
        rows.map(function (x) { return '<tr><th scope="row">' + esc(nice(x.name)) + '<small>' + (x.asked ? "your idea, " : "") + (x.s.level == null ? "too little to say" : DEMAND.WORD[x.s.level].toLowerCase() + '<span class="lr-wide"> demand</span>') + '</small></th>' + DEMAND.SIGNS.map(function (q) { return '<td>' + bars3(x.s[q[0]].level) + '</td>'; }).join("") + '</tr>'; }).join("") + '</tbody></table>' +
        '<p class="lr-src">Three bars are a strong sign, one bar is a weak one. Pale bars mean there is no figure.' + (DEMAND.outside(r) ? " Buyers from outside the area are in none of these figures." : "") + '</p>' +
        '<h3>Pick a business to see why</h3>' + bizChips(r, no, "Business to look at") + '<div data-lr-demand aria-live="polite">' + demandOf(r, no, lot) + '</div>' +
        (top.length ? '<h3>What people in ' + esc(r.search.area) + ' search for most</h3><ol class="lr-words" data-lr-in>' + top.map(function (x) {
          return '<li' + (idea.indexOf(x.row.name) !== -1 ? ' class="lr-words-idea"' : "") + '><i>' + x.place + '</i><div><b>' + esc(x.row.other ? x.row.name : nice(x.row.name)) + '</b><small>\u201c' + esc(x.row.word) + '\u201d</small></div><strong>' + nf(x.row.n) + '</strong><span class="lr-range' + (x.cut ? " lr-range-cut" : "") + '" aria-hidden="true"><i style="left:0;width:' + (100 * x.part).toFixed(1) + '%"></i></span></li>';
        }).join("") + '</ol><p class="lr-src">' + esc(DEMAND.note(r)) + (top[0].cut ? " The first bar is cut short to fit." : "") + '</p>' : '<p class="lr-note">Google search figures for this province are not in this report yet.</p>') + '</section>';
    }

    /* 4. Traffic */
    var DRAW = { school: "school", "market or mall": "shop", hospital: "plus", terminal: "road", church: "building", "city or town hall": "building", factory: "building" };
    function traffic(r, no, own) {
      var t = r.traffic, d = trafficRows(r); if (!t || !(d.rows.length || (t.draws || []).length)) return "";
      var pc = function (v) { return Math.max(0, Math.min(100, 100 * v / d.top)); }, rush = d.rows.filter(function (x) { return x.rush; })[0], seen = {};
      return '<section class="lr-proof" id="lr-s-traffic"><h2>' + esc(trafficHead(r)) + '</h2>' +
        (d.rows.length ? '<h3>Vehicles a day</h3><ul class="lr-traffic" data-lr-in>' + d.rows.map(function (x) {
          var a = pc(x.low), z = pc(x.high), real = x.low === x.high;
          return '<li class="' + (x.road ? "" : "lr-traffic-ref") + '"><div><b>' + esc(x.name) + '</b><small>' + esc(x.sub) + '</small></div><strong>' + esc(x.text) + '</strong>' + (x.basis === "none" ? "" : '<span class="lr-range' + (real ? " lr-range-one" : "") + '" aria-hidden="true"><i style="left:' + (real ? 0 : a).toFixed(1) + '%;width:' + Math.max(1.5, real ? z : z - a).toFixed(1) + '%"></i></span>') + '</li>';
        }).join("") + '</ul>' : "") +
        (rush ? '<div class="lr-tiles"><div class="lr-tile">' + ico("clock") + '<b>' + esc(rush.rush) + '</b><span>vehicles in the busiest hour on ' + esc(rush.name) + '</span></div>' + (t.draws_by_kind && t.draws_by_kind.school && t.draws_by_kind.school <= 30 ? '<div class="lr-tile">' + ico("school") + '<b>' + esc(t.draws_by_kind.school) + '</b><span>' + (t.draws_by_kind.school === 1 ? "school" : "schools") + ' within 1 km, busy at 7 AM and 4 PM</span></div>' : "") + '</div>' : "") +
        '<details><summary>Where these figures come from</summary><ul class="lr-plain">' + d.rows.filter(function (x) { return x.source && !seen[x.source] && (seen[x.source] = 1); }).map(function (x) { return '<li>' + esc(x.source) + '</li>'; }).join("") +
        (d.rows.some(function (x) { return x.basis === "counts"; }) ? '<li>We tested the estimate on ' + esc((t.tested || {}).counts || 65) + ' places with a real count: 7 in 10 fell inside the range shown.</li><li>The two lighter rows are real counts on national roads, for comparison.</li>' : "") + '<li>Nobody counted this exact spot. Your own count is better than any estimate.</li></ul></details>' +
        ((t.draws || []).length && !r.drivers && !r.access ? '<h3>What brings people here</h3><ul class="lr-near">' + t.draws.slice(0, 6).map(function (x) { return '<li><span>' + ico(DRAW[x.kind] || "pin") + esc(x.name) + ' <small>' + esc(x.kind) + '</small></span><b>' + esc(dist(x.m)) + '</b></li>'; }).join("") + '</ul><p class="lr-src">From the map. A few may be placed wrongly, so check them on your visit.</p>' : "") +
        (own ? '<div class="lr-count"><h3>Count it yourself in 15 minutes</h3><p class="lr-fine">Stand at the lot at a busy hour, press start, then tap once for everyone who passes.</p><div data-lr-count-box>' + counter(no) + '</div></div>' : "") + '</section>';
    }
    function counter(no) {
      var c = mine(no).count || {}, on = !!c.started, says = !on && countSays(c), left = on ? Math.max(0, 900 - Math.round((Date.now() - c.started) / 1000)) : 900;
      var b = function (k, label, icon) { return '<button type="button" data-lr-tap="' + k + '"' + (on ? "" : " disabled") + '>' + ico(icon) + '<b>' + nf(c[k] || 0) + '</b><span>' + label + '</span></button>'; };
      return '<div class="lr-taps">' + b("car", "Cars, vans, jeepneys, trucks", "car") + b("moto", "Motorcycles, tricycles", "bike") + b("walk", "People walking", "walk") + '</div>' +
        '<div class="lr-cta"><button type="button" class="lr-btn ' + (on ? "lr-btn-quiet" : "lr-btn-primary") + '" data-lr-count-go="' + (on ? "stop" : "start") + '">' + (on ? "Finish the count" : says ? "Count again" : "Start the count") + '</button><p class="lr-status" role="status" data-lr-clock>' + (on ? clock(left) + " left" : c.short ? "Count for at least one minute." : "") + '</p></div>' +
        (says ? '<div class="lr-count-says">' + ico("check") + '<p>Your count, in one hour: <b>' + nf(says.car) + '</b> cars and trucks, <b>' + nf(says.moto) + '</b> motorcycles and tricycles, <b>' + nf(says.walk) + '</b> people walking. If that was a busy hour, a whole day is about <b>' + nf(says.low) + ' to ' + nf(says.high) + '</b> vehicles. It goes into your PDF.</p></div>' : "");
    }
    function clock(s) { return Math.floor(s / 60) + ":" + ("0" + (s % 60)).slice(-2); }

    /* 5. Money: startup cost, the calculator, what-ifs, risks */
    function startChart(r, no, lot) {
      var all = sideBySide(r, no, lot), rows = all.filter(function (x) { return x.low; }), none = all.filter(function (x) { return !x.low; });
      if (!all.length) return "";
      var t = rows.length ? tens(rows) : null, last = t ? t.ticks.length - 1 : 0;
      return '<h3>Cost and risk of each business</h3><div class="lr-startc" data-lr-in><ul class="lr-startl">' + rows.concat(none).map(function (x) {
        return '<li><b>' + esc(nice(x.name)) + '</b><span>' + esc(x.cost) + '</span>' + (x.low ? '<span class="lr-range" aria-hidden="true"><i style="left:' + (100 * t.at(x.low)).toFixed(1) + '%;width:' + Math.max(2, 100 * (t.at(x.high) - t.at(x.low))).toFixed(1) + '%"></i></span>' : "") +
          '<small>' + (x.possible ? "Covers its bills at " + esc(x.even) : "The price does not cover the goods") + '</small>' + mark(x.level) + '</li>';
      }).join("") + '</ul>' + (t ? '<div class="lr-axis" aria-hidden="true">' + t.ticks.map(function (v, k) { return '<span style="left:' + (100 * k / Math.max(1, last)).toFixed(1) + '%">' + (v >= 1e6 ? "\u20b1" + v / 1e6 + "M" : v >= 1e3 ? "\u20b1" + v / 1e3 + "k" : "\u20b1" + v) + '</span>'; }).join("") + '</div>' : "") + '</div>' +
        '<p class="lr-src">Startup cost from published guides and franchise lists, smallest setup to largest' + (PLACE.of(lot).changes ? ", with the building work your place needs" : "") + '. Each step of the scale is ten times the one before. Sales and risk use the figures of the calculator.</p>';
    }
    /* The start-up calculator (js/location_calc.js draws it). It stands open in the report, right after the answer;
     * the section "What it takes to start, and what you risk" shows the longer sums from the same figures. */
    var calcPage = CALC && ui.E ? CALC.page(ui) : null, sure = false;
    function form(r, no, lot, b, open) {
      var i = inputsOf(r, no, lot, b), all = b.start || [], opts = MONEY.options(b, lot), work = MONEY.build(b.name, lot, all[i.option]), o = all[i.option], E = ui.E;
      var notes = (opts.length ? '<label class="lr-cf lr-cf-wide"><span>' + E("Start from a published example") + '</span><select name="lrOption">' + opts.map(function (x) { return '<option value="' + x.i + '"' + (x.i === i.option ? " selected" : "") + '>' + esc(x.o.label) + ", " + esc(range(x.o)) + '</option>'; }).join("") + '</select>' + (o ? '<small>' + esc(o.source) + ", " + esc(o.year) + (o.without ? ". " + E("Not in it:") + " " + esc(o.without) : "") + '</small>' : "") + '</label>' : '<p class="lr-cnote">' + E(all.length ? "The published cost is for a whole new building. You have one, so type your own price for the furniture and the equipment." : "No start-up cost is published for this business. Ask a supplier for a price and type it in.") + '</p>') +
        (work ? '<p class="lr-fine">' + work.parts.map(function (x) { return esc(x.name) + ": " + esc(range({ low: x.low, high: x.high })) + "."; }).join(" ") + ' ' + esc(work.by) + '.</p>' : i.building && MONEY.holds(o) ? '<p class="lr-fine">' + E("The published cost already holds the building work.") + '</p>' : "");
      return calcPage.groups(i, open, notes);
    }
    function typedAny(no, b) { return !!((mine(no).calc || {})[b.name]); }
    function mineSays(no, b) { return typedAny(no, b) ? ui.E("Your own figures, kept on this device.") + ' <button type="button" class="lr-link" data-lr-calc-reset>' + ui.E("Start over") + '</button>' : ui.E("These are examples. Change them to yours."); }
    function plan(r, no, lot, solo) {
      if (!MONEY || !calcPage || !(r.businesses || []).length) return "";
      var b = bizOf(r, no), E = ui.E;
      var pick = '<label class="lr-cf"><span>' + E("Your business") + '</span><select name="lrcBiz">' + r.businesses.map(function (x) { return '<option value="' + esc(x.name) + '"' + (x === b ? " selected" : "") + '>' + (ui.kind ? esc(ui.kind(x.name)) : esc(nice(x.name))) + (x.asked ? " (" + E("your idea") + ")" : "") + '</option>'; }).join("") + '</select></label><p class="lr-cmine" data-lrc-mine>' + mineSays(no, b) + '</p>';
      return '<section class="lr-plan" id="lr-s-plan"><h' + (solo ? 1 : 2) + '>' + E(solo ? "Start-up calculator" : "Work out your start") + '</h' + (solo ? 1 : 2) + '><p class="lr-lede">' + E("Type what you will spend and sell. The answer changes as you type.") + '</p>' +
        calcPage.whole({ pick: pick, form: form(r, no, lot, b, win && win.matchMedia && win.matchMedia("(min-width: 1000px)").matches ? null : {}), i: inputsOf(r, no, lot, b), b: b }) + '</section>';
    }
    /* The calculator on a page of its own: any business, no place yet. */
    function solo(r, no) {
      return plan(r, no, {}, true) + '<details class="lr-csolo"><summary>' + ui.E("See slow and busy months") + '</summary><div data-lr-answer>' + calcPage.ways(inputsOf(r, no, {}, bizOf(r, no)), bizOf(r, no)) + '</div></details>';
    }
    /* What was typed goes into every part that shows it. The box being typed in is left alone. */
    function planAgain(o, light) {
      var b = bizOf(o.r, o.no), i = inputsOf(o.r, o.no, o.lot, b), v = (mine(o.no).calc || {})[b.name] || {}, sums = calcPage.sums(i), now = o.root.ownerDocument.activeElement, q = function (sel) { return o.root.querySelector(sel); };
      Object.keys(sums).forEach(function (k) { put(o, '[data-lrc-sum="' + k + '"]', sums[k]); });
      var bars = function () { put(o, "[data-lrc-need]", calcPage.need(i, b)); put(o, "[data-lrc-month]", calcPage.month(i, b)); };
      if (SHOP) SHOP.glide(o.root, ".lr-stack i, .lr-cbar i", bars); else bars();
      if (SHOP && q("[data-lrc-scene]")) {
        var c = MONEY.calc(i, b), left = c.cases[1].left, box = q("[data-lrc-leftbox]"), rolls = shopRolls(o.root), st = calcPage.state(i, b);
        SHOP.grow(q("[data-lrc-scene]"), calcPage.shop(i, b)); SHOP.rollTo(rolls[0], c.total); SHOP.rollTo(rolls[1], left); var bar = q(".lr-cstrip"); if (bar) bar.classList.toggle("lr-clong", Math.max(Math.abs(c.total), Math.abs(left)) >= 1e9);
        box.classList.toggle("lr-cshort", left < 0); put(o, "[data-lrc-leftsays]", calcPage.leftSays(left));
        if (q("[data-lrc-state]").innerHTML !== st) put(o, "[data-lrc-state]", st);
      }
      [["qty", i.qty, v.qty], ["cost", i.sale * i.goods / 100, v.cost]].forEach(function (x) { var el = q('[name="lrc-' + x[0] + '"]'); if (el && el !== now) el.value = CALC.show(x[1]); });
      var fresh = o.root.ownerDocument.createElement("div"); fresh.innerHTML = calcPage.trial(i, b);
      var slide = q('[name="lrc-slide"]'), next = fresh.querySelector("input"), tick = q("[data-lrc-tick]"), tock = fresh.querySelector("[data-lrc-tick]");
      put(o, "[data-lrc-even]", fresh.querySelector("[data-lrc-even]").innerHTML); put(o, "[data-lrc-says]", fresh.querySelector("[data-lrc-says]").innerHTML);
      if (slide && slide !== now) { slide.max = next.max; slide.value = next.value; }
      if (slide) { slide.setAttribute("style", "--at:" + Math.min(1, i.qty / Number(slide.max)).toFixed(4)); slide.setAttribute("aria-valuetext", next.getAttribute("aria-valuetext")); }
      // The mark keeps to the scale of the slider as it stands.
      if (tick) { tick.hidden = tock.hidden; var even = MONEY.targets(i).even; if (isFinite(even)) tick.setAttribute("style", "--at:" + Math.min(1, even / Number(slide.max)).toFixed(4)); }
      if (!light) { put(o, "[data-lrc-mine]", mineSays(o.no, b)); sure = false; }
    }
    /* The two numbers under the shop, each with the way it is written. */
    function shopRolls(root) { return ["open", "left"].map(function (k) { var el = root.querySelector('[data-lrc-r="' + k + '"]'); if (el && !el.lrSay) el.lrSay = function (v) { return CALC.peso(Math.abs(v)); }; return el; }); }
    /* The shop is seen for the first time: it goes up. The small one in the bar stands in while the big one is off the screen. */
    function open(el) { if (SHOP && el.hasAttribute("data-lrc-scene")) { var all = el.closest(".lr-cstick"); shopRolls(all); SHOP.build(all); } }
    function watch(root) {
      var el = root.querySelector("[data-lrc-scene]"), strip = el && root.querySelector(".lr-cstrip"); if (!strip || !win.IntersectionObserver) return;
      new win.IntersectionObserver(function (e) { strip.classList.toggle("lr-cstuck", !e[0].isIntersecting && e[0].boundingClientRect.top < 0); }, { threshold: 0.12 }).observe(el);
    }
    /* Which box is being typed in, so that the shop can light up what it pays for. */
    function focus(t, o) { if (!SHOP) return; var m = /^lrc-(\w+)$/.exec((t && t.name) || ""), own = /^lrc[np]-(once|month)-/.exec((t && t.name) || ""); SHOP.spot(o.root, m ? m[1] : own ? "own-" + own[1] : ""); }
    function formAgain(o) {
      var open = {}, had = o.root.querySelectorAll("[data-lrc-group]"); had.forEach(function (d) { open[d.getAttribute("data-lrc-group")] = d.open; });
      put(o, "[data-lr-calc]", form(o.r, o.no, o.lot, bizOf(o.r, o.no), had.length ? open : null)); planAgain(o);
    }
    function cap(s) { s = String(s); return s.charAt(0).toUpperCase() + s.slice(1); }
    function chart(c) {
      var d = moneyLines(c), W = 640, H = 300, L = 8, R = 136, T = 14, B = 30, x = function (m) { return L + (W - L - R) * m / d.span; }, y = function (v) { return T + (H - T - B) * (d.hi - v) / (d.hi - d.lo); };
      var ends = d.lines.map(function (l) {
        // A line that leaves the picture stops at its edge.
        var k = 1, v = l.to; if (v > d.hi) k = (d.hi - l.from) / (l.to - l.from); if (v < d.lo) k = (l.from - d.lo) / (l.from - l.to); k = Math.max(0, Math.min(1, k));
        return { id: l.id, label: l.label, x: x(d.span * k), y: y(l.from + (l.to - l.from) * k), back: l.back };
      }), marks = ends.concat([{ label: "Money back", y: y(0), line: true }]).sort(function (a, b) { return a.y - b.y; }), last = -99;
      marks.forEach(function (m) { m.ly = Math.max(m.y, last + 22); last = m.ly; });
      if (last > H - B) marks.forEach(function (m) { m.ly -= last - (H - B); });
      var step = d.span > 60 ? 24 : d.span > 40 ? 12 : 6, ticks = ""; for (var m = 0; m <= d.span; m += step) ticks += '<text class="lr-c-tick" x="' + x(m).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="' + (m ? "middle" : "start") + '">' + (d.span > 60 ? m / 12 + " yr" : m) + '</text>';
      return '<figure class="lr-chart"><figcaption>Your money over ' + (d.span % 12 ? d.span + " months" : d.span / 12 + " years") + '</figcaption><svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + esc(c.cases.map(function (k) { return k.label + ": " + (k.end >= 0 ? "ahead by " : "behind by ") + peso(Math.abs(k.end)); }).join(". ")) + '">' +
        '<line class="lr-c-zero" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(0).toFixed(1) + '" y2="' + y(0).toFixed(1) + '"/>' +
        ends.map(function (l) { return '<path class="lr-c-line lr-c-' + l.id + '" d="M' + x(0).toFixed(1) + " " + y(-c.total).toFixed(1) + "L" + l.x.toFixed(1) + " " + l.y.toFixed(1) + '"/>' + (l.back ? '<circle class="lr-c-dot lr-c-' + l.id + '" cx="' + x(l.back).toFixed(1) + '" cy="' + y(0).toFixed(1) + '" r="5"/>' : ""); }).join("") +
        marks.map(function (l) { return '<text class="' + (l.line ? "lr-c-tick" : "lr-c-name") + '" x="' + (W - R + 10) + '" y="' + (l.ly + 5).toFixed(1) + '">' + l.label + '</text>'; }).join("") + ticks + '</svg><p class="lr-src">' + (d.span > 60 ? "Years" : "Months") + ' after opening. Each line starts at the money you put in.</p></figure>';
    }
    var MARK = { low: ["Low", 1], medium: ["Medium", 2], high: ["High", 3] };
    function mark(level) { var m = MARK[level]; return '<span class="lr-risk lr-risk-' + level + '"><i></i><i' + (m[1] > 1 ? "" : ' class="off"') + '></i><i' + (m[1] > 2 ? "" : ' class="off"') + '></i>' + m[0] + '</span>'; }
    function answer(r, no, lot, b) {
      var i = inputsOf(r, no, lot, b), c = MONEY.calc(i, b), m = MONEY.money(i), plan = c.cases[1], risk = MONEY.risks(r, b, i, lot), top = m.lines.reduce(function (s, x) { return Math.max(s, x.pesos); }, 1), possible = isFinite(c.targets.even);
      return '<div class="lr-out"><div class="lr-tiles lr-tiles-3"><div class="lr-tile lr-tile-key">' + ico("wallet") + '<b>' + esc(peso(m.total)) + '</b><span>' + (c.partial ? "to open, without the setup cost" : "money at risk to open") + '</span></div>' +
        '<div class="lr-tile">' + ico("check") + '<b>' + (possible ? esc(nf(Math.ceil(c.targets.even))) : "None") + '</b><span>' + (possible ? esc(i.unit) + (Math.ceil(c.targets.even) === 1 ? "" : "s") + (i.monthly ? " a month" : " a day") + ' to cover the bills' : "This price does not cover the cost of goods") + '</span></div>' +
        (c.partial ? '<div class="lr-tile">' + ico("clipboard") + '<b>Ask first</b><span>Get a supplier\u2019s quote and type it under Setup and equipment</span></div></div>' : '<div class="lr-tile">' + ico("clock") + '<b>' + esc(plan.months === Infinity ? "Never" : plan.months >= 36 ? (Math.round(plan.months / 6) / 2) + " years" : Math.max(1, Math.round(plan.months)) + " months") + '</b><span>to get your money back, if you sell ' + esc(sold(i.qty, i)) + '</span></div></div>') +
        '<h3>What the money is for</h3><div class="lr-rows">' + m.lines.map(function (x) { return '<span>' + esc(x.label) + '</span>' + ui.bar(100 * x.pesos / top) + '<b>' + esc(peso(x.pesos)) + '</b>'; }).join("") + '</div>' +
        '<h3>Three ways it can go</h3><ul class="lr-cases">' + c.cases.map(function (x) { return '<li class="lr-case-' + x.id + (x.left < 0 ? " lr-case-short" : "") + '"><h4>' + x.label + '</h4><small>' + esc(sold(x.qty, i)) + '</small><b>' + esc(peso(x.left)) + '</b><span>' + (x.left < 0 ? "short each month" : "left each month, before tax") + '</span><em>' + (c.partial ? "" : x.left > 0 ? "Money back " + esc(months(x).toLowerCase()) : "The money does not come back") + '</em></li>'; }).join("") + '</ul>' + (c.partial ? "" : chart(c)) +
        '<h3>What if\u2026</h3><table class="lr-table lr-whatif"><thead><tr><th scope="col">If this happens</th><th scope="col">Left each month</th><th scope="col">Change</th></tr></thead><tbody>' + c.whatif.map(function (x) { return '<tr><th scope="row">' + esc(x.label) + '</th><td' + (x.left < 0 ? ' class="lr-neg"' : "") + '>' + esc(peso(x.left)) + '</td><td>' + esc(peso(x.left - plan.left)) + '</td></tr>'; }).join("") + '</tbody></table>' +
        '<h3>The risks, one by one</h3><p class="lr-risk-all">' + mark(risk.level) + '<span>risk overall for ' + esc(nice(b.name).toLowerCase()) + ' at this spot</span></p><ul class="lr-risks">' + risk.rows.map(function (x) { return '<li><div><b>' + esc(x.name) + '</b><p>' + esc(x.why) + '</p></div>' + mark(x.level) + '</li>'; }).join("") + '</ul>' +
        '<p class="lr-fine">This works out your own figures. It is not a forecast or a promise of income. ' + (i.loan || i.own ? "Income tax is" : "Income tax, loan payments and your own pay are") + ' not in it.</p></div>';
    }
    function money(r, no, lot) {
      if (!MONEY || !(r.businesses || []).length) return "";
      var b = bizOf(r, no);
      return '<section class="lr-proof" id="lr-s-money"><h2>What it takes to start, and what you risk</h2>' + startChart(r, no, lot) + '<h3>Slow months, what-ifs and risks</h3><p class="lr-fine">Worked out from the figures in your calculator. <button type="button" class="lr-link" data-lr-jump="lr-s-plan">Change them</button></p>' + bizChips(r, no, "Business in the calculator") +
        '<div data-lr-answer aria-live="polite">' + answer(r, no, lot, b) + '</div></section>';
    }
    function whatIf(r) {
      var list = r.what_if || []; if (!list.length) return "";
      return '<h3>What could change at this spot</h3><ul class="lr-change">' + list.map(function (x) { return '<li class="lr-change-' + esc(x.tone) + '">' + ico(x.tone === "up" ? "people" : x.tone === "down" ? "flag" : "slope") + '<div><b>' + esc(x.name) + '</b><p>' + esc(x.text) + '</p></div></li>'; }).join("") + '</ul>';
    }

    /* 6. The report in one minute: eleven questions, each opening its proof */
    var MARKS = { good: "check", careful: "flag", problem: "cross", check: "search" };
    function questions(r, no, lot, goal) { var b = bizOf(r, no); return BRIEF && b ? BRIEF.questions(r, b, inputsOf(r, no, lot, b), lot, goal) : []; }
    /* What the lot has room for: the lot seen from above with the road at the bottom, small shops in front. */
    function landPicture(p) {
      var W = 340, H = Math.min(420, W * p.d / p.w), k = Math.min(W / p.w, H / p.d), w = p.w * k, h = p.d * k, ox = (W - w) / 2, road = 34, names = {}, m = LAND.bar(p.w), f = function (v) { return v.toFixed(1); };
      var body = p.blocks.map(function (b) {
        var x = ox + b.x * k, y = h - (b.y + b.h) * k, bw = b.w * k, bh = b.h * k, cx = x + bw / 2, cy = y + bh / 2; names[b.set] = 1;
        var out = '<rect class="lr-lot-' + b.set + (b.id === "drive" ? " lr-lot-drive" : "") + '" x="' + f(x + 1) + '" y="' + f(y + 1) + '" width="' + f(Math.max(1, bw - 2)) + '" height="' + f(Math.max(1, bh - 2)) + '" rx="2"/>';
        return b.n ? out + '<text class="lr-lot-n lr-lot-n-' + b.set + '" x="' + f(cx) + '" y="' + f(cy + 5.5) + '" text-anchor="middle">' + b.n + '</text>' : out;
      }).join("");
      return '<svg class="lr-lot" viewBox="0 0 ' + W + ' ' + f(h + road + 26) + '" role="img" aria-label="' + esc("The lot from above, " + LAND.say(p.sqm) + ": " + p.blocks.filter(function (b) { return b.n; }).map(function (b) { return b.n + " " + blockName(b) + ", about " + LAND.say(LAND.round(b.sqm)); }).join("; ")) + '">' + body +
        '<rect class="lr-lot-edge" x="' + f(ox) + '" y="0" width="' + f(w) + '" height="' + f(h) + '" rx="3"/>' +
        '<g class="lr-lot-road' + (p.land.noRoad ? " lr-lot-noroad" : "") + '"><rect x="0" y="' + f(h + 5) + '" width="' + W + '" height="' + (road - 7) + '" rx="3"/><text x="' + W / 2 + '" y="' + f(h + 24) + '" text-anchor="middle">' + (p.land.noRoad ? "No road yet" : "Road in front") + '</text></g>' +
        '<g class="lr-lot-bar"><path d="M' + f(ox) + ' ' + f(h + road + 10) + 'h' + f(m * k) + 'm0 -4v8m' + f(-m * k) + ' -8v8"/><text x="' + f(ox + m * k + 8) + '" y="' + f(h + road + 15) + '">' + nf(m) + ' m</text></g></svg>';
    }
    /* 6a. From the place the customer has to opening day: the place, what each way costs, the steps, what to watch. */
    function yours(r, no, lot) {
      var b = bizOf(r, no); if (!PLAN || !b || !PLACE.of(lot).on) return "";
      return '<section class="lr-proof" id="lr-s-yours"><h2>' + esc(PLAN.head(b, lot, inputsOf(r, no, lot, b))) + '</h2><div data-lr-yours>' + yoursBody(r, no, lot) + '</div></section>';
    }
    function yoursBody(r, no, lot) {
      var b = bizOf(r, no), i = inputsOf(r, no, lot, b), ways = PLAN.ways(b, (r.place || {}).region, lot, i), able = ways.filter(function (w) { return !w.no; }), top = able.reduce(function (t, w) { return Math.max(t, w.total); }, 1), steps = PLAN.steps(b, lot, i), look = PLAN.watch(r, b, lot, i), price = PLACE.of(lot).tenure === "buy" ? MONEY.amount(lot.price) : 0;
      return '<ul class="lr-tiles lr-tiles-3 lr-yours">' + PLAN.facts(lot).map(function (x) { return '<li class="lr-tile">' + ico(x[0]) + '<b>' + esc(x[1]) + '</b>' + (x[2] ? '<span>' + esc(x[2]) + '</span>' : "") + '</li>'; }).join("") + '</ul>' +
        (ways.length ? '<h3>What each way costs for ' + esc(BRIEF.a(b)) + '</h3><ul class="lr-ways" data-lr-in>' + ways.map(function (w) {
          return '<li' + (w.mine ? ' class="on"' : "") + '><b>' + esc(w.name) + (w.mine ? ' <em>Your plan</em>' : "") + '</b><strong>' + (w.no ? "Not possible" : esc(peso(w.total))) + '</strong>' + (w.no ? "" : ui.bar(100 * w.total / top, !w.mine)) + '<small>' + (w.no ? esc(w.no) + "." : w.work ? "Building work " + esc(peso(w.work)) + (w.low ? ", from " + esc(range({ low: w.low, high: w.high })) : "") + "." : "No building work.") + (w.partial && !w.no ? " Without the setup cost, which nobody publishes." : "") + '</small></li>';
        }).join("") + '</ul><p class="lr-src">Money to open: setup, building work, permits' + (i.rent ? ", rent deposit" : "") + MONEY.kept(i) + '.' + (price ? ' The price of the property, ' + esc(peso(price)) + ', is extra.' : "") + ' Building costs: ' + esc(MONEY.RATE_SRC) + '. Ask for three quotes.</p>' : "") +
        (steps.length ? '<h3>' + steps.length + ' steps before you open</h3><ol class="lr-road">' + steps.map(function (s) { return '<li><i>' + s.n + '</i><div><b>' + esc(s.name) + '</b><span>' + esc(s.text) + '</span>' + (s.cost || s.time ? '<small>' + [s.cost && ico("wallet") + esc(s.cost), s.time && ico("clock") + esc(s.time)].filter(Boolean).map(function (x) { return '<span>' + x + '</span>'; }).join("") + '</small>' : "") + '</div></li>'; }).join("") + '</ol>' : "") +
        (look.length ? '<h3>Settle these first</h3><ul class="lr-icolist lr-look">' + look.map(function (x) { return '<li class="lr-look-' + x.level + '">' + ico(x.level === "problem" ? "cross" : "flag") + '<span><b>' + esc(x.name) + '.</b> ' + esc(x.text) + (x.by ? ' <small>' + esc(x.by) + '</small>' : "") + '</span></li>'; }).join("") + '</ul>' : "") +
        '<p class="lr-note">This compares costs. It does not say which use of the property is best. That advice must be signed by a licensed professional.</p>';
    }
    function yoursAgain(o) {
      var b = bizOf(o.r, o.no), el = o.root.querySelector("#lr-s-yours h2"); if (!el) return;
      el.textContent = PLAN.head(b, o.lot, inputsOf(o.r, o.no, o.lot, b)); put(o, "[data-lr-yours]", yoursBody(o.r, o.no, o.lot));
    }
    /* The floor inside against what each business of the report usually takes. */
    function floorBody(r, lot) {
      var f = LAND.floorOf(lot), rows = LAND.floorRows(r, lot), k = LAND.kinds(lot), most = rows.reduce(function (t, x) { return x.why === "ground" ? t : Math.max(t, x.usual); }, f ? f.sqm : 1), scale = Math.min(most, f ? f.sqm * 3 : most), pct = function (v) { return Math.min(100, 100 * v / scale); }; if (!f) return "";
      return '<p>The line is your ' + esc(LAND.roomText(lot).replace(/^Under/, "under").replace(/^Over/, "over")) + '. A bar that stops before it fits with room to spare.</p><ul class="lr-floor" data-lr-in style="--lr-mine:' + pct(f.sqm).toFixed(1) + '%">' + rows.map(function (x) {
        return '<li><b>' + esc(nice(x.key)) + (x.asked ? ' <em>Your idea</em>' : "") + '</b>' + (x.why === "ground" ? '<span class="lr-floor-no">Needs open ground</span>' : ui.bar(pct(x.usual), x.level === 0)) + '<small class="lr-floor-' + (x.level == null ? "none" : x.level) + '">' + (x.why === "ground" ? "Not inside a building" : ["Too big, needs " + esc(LAND.say(x.least)), "Tight, usually " + esc(LAND.say(x.usual)), "Fits, usually " + esc(LAND.say(x.usual))][x.level]) + '</small></li>';
      }).join("") + '</ul>' + (k.no.length ? '<details><summary>What does not fit here</summary><ul class="lr-papers">' + k.no.map(function (q) { var w = LAND.fits(q, lot); return '<li><b>' + esc(nice(q)) + '</b><span>' + esc(PLAN.noSay(w)) + '.</span></li>'; }).join("") + '</ul></details>' : "");
    }
    function useOf(id) { return LAND.useOf(id); }
    function blockName(b) { return LAND.blockName(b, nice); }
    function landBody(r, no, lot) {
      var p = LAND.plan(r, lotNow(no, lot), mine(no).land); if (!p) return '<p class="lr-note">Type the size above, for example 350 sqm or 2 hectares. The picture and the list then show what fits.</p>';
      var blocks = p.blocks.filter(function (b) { return b.n; }), big = p.uses.filter(function (x) { return x.level > 0; }), no2 = p.uses.filter(function (x) { return x.level === 0; }), kinds = LAND.kinds(lotNow(no, lot)), rules = LAND.rules(r, lotNow(no, lot)), crops = p.sqm >= 1000 && !p.land.town;
      return '<div class="lr-lot-two"><figure class="lr-lot-fig">' + landPicture(p) + '<figcaption>' + (p.thick ? "The road and the lot are to scale. The smallest uses are drawn larger so you can see them." : "Drawn to scale.") + ' ' + (p.given ? "The width is your " + nf(p.front) + " m of road front." : p.badFront ? "The front you typed does not match the size, so the shape is only a guess." : "The shape is a guess. Type the road front to correct it.") + '</figcaption></figure>' +
        '<div><ul class="lr-tiles"><li class="lr-tile">' + ico("home") + '<b>' + (p.exact ? "" : "About ") + esc(LAND.say(p.sqm)) + '</b><span>as big as ' + esc(LAND.like(p.sqm)) + '</span></li><li class="lr-tile">' + ico("check") + '<b>' + (p.used >= 99 && p.left === 0 ? "All" : p.used + "%") + '</b><span>of the land is used in this picture</span></li></ul>' +
        '<ol class="lr-lot-list">' + blocks.map(function (b) { return '<li><i class="lr-lot-k lr-lot-k-' + b.set + '">' + b.n + '</i><div><b>' + esc(blockName(b)) + '</b><small>about ' + esc(LAND.say(LAND.round(b.sqm))) + '</small><span>' + esc(LAND.blockSays(b, p, r)) + '</span></div></li>'; }).join("") + '</ol></div></div>' +
        (big.length ? '<h3>Tap to add or take off a use</h3><div class="lr-lot-uses" role="group" aria-label="Uses of the land">' + big.map(function (x) { return '<button type="button" data-lr-use="' + x.id + '" aria-pressed="' + (p.on.indexOf(x.id) !== -1) + '">' + esc(x.name) + '</button>'; }).join("") + '</div>' : "") +
        (p.on.length ? '<h3>Check before you spend</h3><ul class="lr-icolist">' + p.on.map(function (id) { return '<li>' + ico("flag") + '<span><b>' + esc(useOf(id).name) + '.</b> ' + esc(useOf(id).first) + '</span></li>'; }).join("") + '</ul>' : "") +
        (rules.length ? '<h3>Rules for land like this</h3><ul class="lr-papers">' + rules.map(function (x) { return '<li><b>' + esc(x.name) + '</b><span>' + esc(x.text) + '</span><small>' + esc(x.by) + '</small></li>'; }).join("") + '</ul>' : "") +
        (crops ? '<details><summary>What farms earn, crop by crop</summary>' + cropTable() + '</details>' : "") +
        (no2.length || kinds.no.length ? '<details><summary>What does not fit here</summary><ul class="lr-papers">' + no2.map(function (x) { return '<li><b>' + esc(x.name) + '</b><span>' + esc(x.why) + '.</span></li>'; }).join("") + kinds.no.filter(function (k) { return !LAND.USES.some(function (u) { return u.key === k; }); }).map(function (k) { return '<li><b>' + esc(nice(k)) + '</b><span>Needs at least ' + esc(LAND.say(LAND.fits(k, lotNow(no, lot)).least)) + '.</span></li>'; }).join("") + '</ul></details>' : "");
    }
    function cropTable() {
      var top = LAND.CROPS[0].net;
      return '<table class="lr-table lr-crops"><caption>Average left after costs, for each hectare in a year</caption><thead><tr><th scope="col">Crop</th><th scope="col">Pesos a hectare</th></tr></thead><tbody>' + LAND.CROPS.map(function (c) { return '<tr><th scope="row">' + esc(c.name) + '<i style="width:' + Math.max(1, Math.round(100 * Math.max(0, c.net) / top)) + '%"></i></th><td>' + esc((c.net < 0 ? "\u2212" : "") + nf(Math.abs(c.net))) + '</td></tr>'; }).join("") + '</tbody></table><p class="lr-src">' + esc(LAND.CROPS_BY) + '. Averages of many farms, not a promise: prices, pests and typhoons change them each season.</p>';
    }
    function land(r, no, lot) {
      if (!LAND) return "";
      var m = mine(no).land || {}, l = lot || {}, size = LAND.sizeOf(l), P = PLACE.of(l), floor = P.inside ? LAND.floorOf(l) : null, note = '<p class="lr-note">This checks space only. It does not say which use of the property is best. That advice must be signed by a licensed professional. <a href="#/location-report?step=quote">Ask for a Reviewed Land Use Study</a></p>', src = '<p class="lr-src">Space needed: published shop, court, station and school sizes (AEDO, 7-Eleven, FIBA, Caltex, DepEd), and the National Building Code for parking. Where nothing is published, the size is our estimate.</p>';
      // Inside a building the floor counts. The land around a house is drawn too, when its size was given.
      if (floor && !(P.stands && size)) return '<section class="lr-proof" id="lr-s-land"><h2>' + esc(LAND.floorHead(l)) + '</h2>' + floorBody(r, l) + note + src + '</section>';
      if (P.unit) return "";
      if (floor) return '<section class="lr-proof" id="lr-s-land"><h2>' + esc(LAND.floorHead(l)) + '</h2>' + floorBody(r, l) + '<h3>The land around it</h3><div data-lr-landbody>' + landBody(r, no, lot) + '</div>' + note + src + '</section>';
      return '<section class="lr-proof" id="lr-s-land"><h2>' + esc(LAND.head(r, lotNow(no, lot), m)) + '</h2>' +
        '<div class="lr-calc-in lr-lot-in"><label><span>Size of the lot</span><input type="text" name="lrl-sqm" maxlength="40" autocomplete="off" value="' + esc(m.sqm || l.sqm || "") + '" placeholder="' + esc(size && !size.exact ? l.area : "350 sqm, or 2 hectares") + '"></label><label><span>Road front in metres</span><input type="text" inputmode="decimal" name="lrl-front" maxlength="20" autocomplete="off" value="' + esc(m.front || l.frontage || "") + '"></label></div><p class="lr-err" data-lr-landerr role="alert"></p>' +
        '<div data-lr-landbody>' + landBody(r, no, lot) + '</div>' +
        note + src + '</section>';
    }
    /* The plan again after a tap or a new size, with its heading and the question about the land. */
    function landAgain(o) {
      put(o, "[data-lr-landbody]", landBody(o.r, o.no, o.lot)); var h = o.root.querySelector("#lr-s-land h2"); if (h && !LAND.floorOf(o.lot)) h.textContent = LAND.head(o.r, lotNow(o.no, o.lot), mine(o.no).land);
    }

    /* The result as one picture (js/location_info.js): each question that has a picture is a panel with one large
     * figure, one drawing and one sentence; the others stay as a line. */
    function glyphs() { return '<svg class="lr-defs" width="0" height="0" aria-hidden="true">' + Object.keys(INFO.GLYPH).map(function (k) { return '<symbol id="lr-g-' + k + '" viewBox="0 0 24 24"><path d="' + INFO.GLYPH[k] + '"/></symbol>'; }).join("") + '</svg>'; }
    /* Rows of the same figure. `cls(k)` says how the k-th looks; the first ones settle one after the other. */
    function grid(glyph, n, cols, cls, say) {
      var rows = Math.ceil(n / cols), out = ""; for (var k = 0; k < n; k++) out += '<use href="#lr-g-' + glyph + '" x="' + (k % cols) * 28 + '" y="' + Math.floor(k / cols) * 28 + '" width="24" height="24" class="' + cls(k) + '" style="--i:' + Math.min(k, 40) + '"/>';
      return '<svg class="lr-grid" data-lr-in viewBox="-2 -2 ' + Math.min(cols, Math.max(n, cols)) * 28 + ' ' + rows * 28 + '" role="img" aria-label="' + esc(say) + '">' + out + '</svg>';
    }
    var DRAW = {
      count: function (p) {
        return grid(p.glyph, p.n, 10, function (k) { return k < p.on ? "on" : "off"; }, p.key.join("; ") || p.one) + (p.key.length ? '<ul class="lr-pkey"><li><i class="on"></i>' + esc(p.key[0]) + '</li><li><i class="off"></i>' + esc(p.key[1]) + '</li></ul>' : "") + (p.one ? '<p class="lr-one">' + esc(p.one) + '</p>' : "");
      },
      hundred: function (p) { return grid(p.glyph, 100, 20, function (k) { return k < p.on ? (p.under ? "half" : "on") : "off"; }, p.says) + '<p class="lr-one">' + esc(p.says) + '</p>'; },
      rivals: function (p) {
        var pct = function (v) { return Math.max(1.5, 100 * v / p.top).toFixed(1); }, wide = p.top > 5 ? 7 : 5;
        var here = p.bars ? '<span class="lr-rv-bar"><i style="width:' + pct(p.here) + '%"></i></span>' : p.here ? grid(p.glyph, p.here, wide, function () { return "on"; }, p.here + " here") : grid(p.glyph, 1, wide, function () { return "none"; }, "None on the map");
        var usual = p.bars ? '<span class="lr-rv-bar lr-rv-usual"><i style="margin-left:' + (100 * p.lo / p.top).toFixed(1) + '%;width:' + Math.max(1.5, 100 * (p.hi - p.lo) / p.top).toFixed(1) + '%"></i></span>' : p.hi ? grid(p.glyph, p.hi, wide, function (k) { return k < p.lo ? "off" : "line"; }, p.usual + " in similar places") : grid(p.glyph, 1, wide, function () { return "none"; }, "None in similar places");
        if (p.loose) return '<dl class="lr-rv"><dt>' + esc(p.label || "On our map") + '<b>' + esc(nf(p.here)) + '</b></dt><dd>' + here + '</dd></dl>';
        return '<dl class="lr-rv"><dt>Here<b>' + esc(nf(p.here)) + '</b></dt><dd>' + here + '</dd><dt>Similar places<b>' + esc(p.usual) + '</b></dt><dd>' + usual + '</dd></dl>';
      },
      road: function (p) {
        return '<ul class="lr-rd" data-lr-in>' + p.rows.map(function (x) { return '<li' + (x.none ? ' class="lr-rd-none"' : "") + '><span><b>' + esc(x.name) + '</b>' + (x.what ? '<small>' + esc(x.what) + '</small>' : "") + '</span><strong>' + esc(x.says) + '</strong><div class="lr-rd-run"><i class="lr-rd-you">' + ico("pin") + '</i><i class="lr-rd-way" style="flex-grow:' + x.part.toFixed(3) + '"></i><i class="lr-rd-end">' + ico(x.icon) + '</i><i style="flex-grow:' + (1 - x.part).toFixed(3) + '"></i></div></li>'; }).join("") + '</ul>';
      },
      want: function (p) {
        return (p.word ? '<p class="lr-typed">' + ico("search") + '<b>' + esc(p.word) + '</b></p>' : "") + (p.spend ? '<div class="lr-buy">' + ico(p.icon) + '<p><b>' + esc(p.spend) + '</b><span>' + esc(p.on) + '</span></p></div>' : "");
      },
      stops: function (p) {
        return p.rows.length ? '<ol class="lr-st">' + p.rows.map(function (x) { return '<li title="' + esc(x.what) + '"><i>' + ico(x.icon) + '</i><b>' + esc(x.min) + ' min</b><span>' + esc(x.name) + '</span></li>'; }).join("") + '</ol>' : "";
      },
      stack: function (p) {
        return '<div class="lr-stack" data-lr-in aria-hidden="true">' + p.parts.map(function (x, k) { return '<i class="lr-stack-' + (k + 1) + '" style="flex-grow:' + Math.max(0.02, x.part).toFixed(3) + '"></i>'; }).join("") + '</div><ul class="lr-stack-key">' + p.parts.map(function (x, k) { return '<li><i class="lr-stack-' + (k + 1) + '"></i><span>' + esc(x.name) + '</span><b>' + esc(x.says) + '</b></li>'; }).join("") + '</ul>';
      },
    };
    function rankPanel(r) {
      var top = INFO.ranking(r, 3); if (top.length < 2) return "";
      var lighter = ((r || {}).about || {}).tier === "lighter";
      return '<section class="lr-panel lr-panel-rank"><header><h3>' + (lighter ? "First by the people nearby" : top[0].unsure ? "First in the ranking" : "Best backed at this spot") + '</h3></header><ol class="lr-podium">' + top.map(function (x) {
        return '<li' + (x.n === 1 ? ' class="on"' : "") + '><i>' + x.n + '</i><div><p><b>' + esc(x.name) + '</b>' + (x.asked ? '<em>Your idea</em>' : "") + '</p><small>' + esc(x.says) + '</small><span class="lr-rv-bar lr-rv-full"><i style="width:' + (x.fill != null ? Math.max(2, 100 * x.fill) : x.here ? Math.max(2, Math.min(100, 100 * x.here / x.top)) : 0).toFixed(1) + '%"></i></span></div></li>'; }).join("") +
        '</ol><p class="lr-one">' + (lighter ? "The bar is full where as many people live within a walk as one shop of the kind usually has. The shops are not compared." : "The bar shows how full the area is already.") + '</p><button type="button" class="lr-see" data-lr-jump="lr-s-biz">Compare them all</button></section>';
    }
    /* One question is one line: its mark, the question, the short answer. A tap opens its picture. */
    function first(t) { return (/^.+?[.!?](?=\s|$)/.exec(String(t)) || [t])[0]; }
    function line(x) {
      return '<li data-lr-q="' + x.id + '"><details class="lr-line lr-q-' + x.level + '"><summary>' + ico(MARKS[x.level]) + '<span><b>' + esc(x.q) + '</b><small><em>' + esc(x.mark) + '.</em> ' + (x.big ? '<strong>' + esc(x.big) + '</strong> ' + esc(x.head) : esc(first(x.a))) + '</small></span></summary><div class="lr-lbody">' +
        (x.pic ? '<div class="lr-pic">' + DRAW[x.pic.type](x.pic) + '</div>' : "") + '<p class="lr-a">' + esc(x.big ? x.so : x.a) + '</p><button type="button" class="lr-see" data-lr-jump="lr-s-' + x.to + '" aria-label="See the proof: ' + esc(x.q) + '">See the proof</button></div></details></li>';
    }
    function nextPanel(r) {
      var list = INFO.todo(r); if (!list.length) return "";
      return '<section class="lr-panel lr-panel-next"><header><h3>Do this next</h3></header><ol class="lr-todo">' + list.map(function (t, k) { return '<li><i>' + (k + 1) + '</i><span>' + esc(t) + '</span></li>'; }).join("") + '</ol><button type="button" class="lr-see" data-lr-jump="lr-s-next">See the full checklist</button></section>';
    }
    function brief(r, no, lot, goal) {
      var l = lotNow(no, lot), q = questions(r, no, l, goal), b = bizOf(r, no); if (!q.length || !INFO) return "";
      var c = BRIEF.count(q), of = function (lv) { return q.filter(function (x) { return x.level === lv; }); }, TONE = { good: "lr-good", careful: "lr-careful", problem: "lr-problem", check: "lr-check-you" }, order = ["good", "careful", "problem", "check"];
      var I = INFO.panels(q, r, b, inputsOf(r, no, l, b)), by = {}; I.panels.concat(I.rows).forEach(function (x) { by[x.id] = x; });
      return '<section class="lr-brief" id="lr-s-brief">' + glyphs() + '<div class="lr-sum"><h2>' + esc(BRIEF.lead(q)) + '</h2><p class="lr-brief-for">' + q.length + ' questions, answered for ' + esc(BRIEF.a(b)) + '. Tap one to see why.</p>' +
        '<div class="lr-tally" data-lr-in aria-hidden="true">' + order.map(function (lv) { return of(lv).map(function () { return '<i class="' + TONE[lv] + '"></i>'; }).join(""); }).join("") + '</div>' +
        '<ul class="lr-tally-key">' + BRIEF.tallies(c).map(function (t) { return '<li class="' + TONE[t[0]] + '">' + ico(MARKS[t[0]]) + esc(t[1]) + '</li>'; }).join("") + '</ul></div>' +
        '<div class="lr-poster"><ol class="lr-lines">' + q.map(function (x) { return line(by[x.id]); }).join("") + '</ol><div class="lr-pside">' + rankPanel(r) + nextPanel(r) + '</div></div></section>';
    }
    /* The top of the report: the spot from the air, edge to edge. A report without a photo opens with its map. */
    function cover(r) {
      var ph = photoOf(r), m = (mapsOf(r) || {}).near, h = ph ? ph.half_m : m ? m.half_m : 0; if (!h) return "";
      var line = function (d, c) { return d ? '<path class="' + c + '" d="' + safe(d) + '"/>' : ""; };
      return '<div class="lr-cover' + (ph ? "" : " lr-mapbox") + '" role="img" aria-label="' + (ph ? "Satellite photo" : "Map") + ' of the spot and what is around it. The ring is 500 m away."><svg viewBox="' + [-h, -h, 2 * h, 2 * h].join(" ") + '" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' +
        (ph ? '<image href="' + ph.data + '" x="' + -h + '" y="' + -h + '" width="' + 2 * h + '" height="' + 2 * h + '"/>' : line(m.water, "lr-m-water") + line(m.stream, "lr-m-stream") + line(m.small, "lr-m-small") + line(m.mid, "lr-m-mid") + line(m.main, "lr-m-main")) + '<circle class="lr-m-ring" r="500"/></svg><span class="lr-m-you">' + ico("pin") + '</span><small>' + (ph ? esc(String(ph.credit).replace(/\.$/, "")) : "Overture Maps, OpenStreetMap contributors") + '</small></div>';
    }

    /* 7. What drives the market: malls, factories, ports and the rest, on a round map */
    function drivers(r, no) {
      if (!BRIEF || !r.drivers) return "";
      var b = bizOf(r, no), list = BRIEF.drivers(r, b), P = BRIEF.layout(list, 0.17), note = BRIEF.driverNote(r), at = function (p) { return "left:" + (50 + 46 * p.x).toFixed(1) + "%;top:" + (50 + 46 * p.y).toFixed(1) + "%"; };
      return '<section class="lr-proof" id="lr-s-drivers"><h2>' + esc(BRIEF.driverHead(r)) + '</h2>' + (list.length ? '<div class="lr-radar" role="img" aria-label="' + esc(list.map(function (x) { return x.name + ", " + x.km + " km"; }).join("; ")) + '">' +
        BRIEF.RINGS.map(function (k) { return '<i class="lr-radar-ring" style="inset:' + (50 - 46 * k.r).toFixed(1) + '%"></i><span style="top:' + (50 - 46 * k.r).toFixed(1) + '%">' + k.km + ' km</span>'; }).join("") +
        P.map(function (p, i) { return '<b class="lr-radar-pin lr-radar-' + (list[i].effect === "rival" ? "rival" : "draw") + '" style="' + at(p) + '">' + p.n + '</b>'; }).join("") + '<span class="lr-radar-you">' + ico("pin") + '</span></div>' +
        nearest(list.map(function (x) { return '<li><i>' + x.n + '</i><div><b>' + esc(x.name) + '</b><small>' + esc(x.label) + (x.ha >= 1 ? ", " + nf(x.ha) + " hectares" : "") + '</small><span>' + esc(x.brings) + '.</span></div><p><strong>' + esc(x.km) + ' km</strong>' + (x.says ? '<em class="lr-draw-' + x.effect + '">' + esc(x.says) + '</em>' : "") + '</p></li>'; }), "") : '<p class="lr-note">The map shows no mall, factory, market or terminal within 5 km.</p>') +
        (note ? '<p>' + esc(note) + '</p>' : "") + '<p class="lr-src">The marks are for ' + esc(BRIEF.a(b)) + '. From the open map; a few places may have moved or closed, so check them on your visit.</p></section>';
    }

    /* 8. The economy, and 9. papers and other checks */
    function economy(r) {
      var e = BRIEF && r.economy ? BRIEF.economy(r) : []; if (!e.length) return "";
      return '<section class="lr-proof" id="lr-s-economy"><h2>' + esc(BRIEF.economyHead(r)) + '</h2><ul class="lr-eco">' + e.map(function (x) { return '<li><b>' + esc(x.big) + '</b><div><strong>' + esc(x.label.charAt(0).toUpperCase() + x.label.slice(1)) + '</strong><span>' + esc(x.means) + '</span></div></li>'; }).join("") + '</ul><p class="lr-src">From the statistics office and the central bank. The dates are beside each figure.</p></section>';
    }
    function papers(r, no, lot) {
      var b = bizOf(r, no); if (!BRIEF || !b) return "";
      return '<section class="lr-proof" id="lr-s-papers"><h2>Papers to get before you spend</h2><ol class="lr-papers">' + BRIEF.papers(r, b, lot).map(function (x) { return '<li><b>' + esc(x.what) + '</b><span>' + esc(x.why) + '</span><small>' + esc(x.where) + '. ' + esc(x.cost) + '.</small></li>'; }).join("") + '</ol>' +
        '<h3>What no map can tell you</h3><ul class="lr-papers lr-asks">' + BRIEF.others(r, inputsOf(r, no, lot, b)).map(function (x) { return '<li><b>' + esc(x.name) + '</b><span>' + esc(x.ask) + '</span><small>' + esc(x.why) + '</small></li>'; }).join("") + '</ul><p class="lr-src">Shares of firms: World Bank Enterprise Survey, Philippines, 2023. Fees change, so ask each office.</p></section>';
    }

    /* What the customer does. Each handler answers true when the event was its own. `o` is the open
     * report: { r, no, lot, root }. */
    function put(o, sel, html) { var el = o.root.querySelector(sel); if (el) el.innerHTML = html; }
    function press(o, sel, on) { o.root.querySelectorAll(sel).forEach(function (n) { n.setAttribute("aria-pressed", on(n) ? "true" : "false"); }); }
    /* The parts written for one business follow the business picked and the figures typed. */
    function again(o, onlyBrief) {
      if (LAND && !onlyBrief) landAgain(o);
      put(o, "[data-lr-waymap]", wayPicture(o.r, o.no)); put(o, "[data-lr-walks]", wayPlaces(o.r, o.no));
      [["#lr-s-brief", brief(o.r, o.no, o.lot, o.goal)], ["#lr-s-drivers", drivers(o.r, o.no)], ["#lr-s-papers", papers(o.r, o.no, o.lot)]].forEach(function (x) {
        var el = o.root.querySelector(x[0]); if (!el || !x[1]) return;
        var box = el.ownerDocument.createElement("div"); box.innerHTML = x[1]; var now = box.firstChild, head = el.querySelector("summary h2");
        if (head) { head.innerHTML = now.querySelector("h2").innerHTML; now.removeChild(now.querySelector("h2")); while (el.lastChild !== el.querySelector("summary")) el.removeChild(el.lastChild); while (now.firstChild) el.appendChild(now.firstChild); }
        else { var was = Array.prototype.map.call(el.querySelectorAll("[data-lr-q] > details[open]"), function (d) { return d.parentNode.getAttribute("data-lr-q"); }); el.innerHTML = now.innerHTML; was.forEach(function (id) { var d = el.querySelector('[data-lr-q="' + id + '"] > details'); if (d) d.open = true; }); }
      });
    }
    function answerAgain(o) { if (o.solo) { put(o, "[data-lr-answer]", calcPage.ways(inputsOf(o.r, o.no, o.lot, bizOf(o.r, o.no)), bizOf(o.r, o.no))); return; } yoursAgain(o); put(o, "[data-lr-answer]", answer(o.r, o.no, o.lot, bizOf(o.r, o.no))); }
    function click(t, o) {
      t = t.closest("[data-lr-use],[data-lr-view],[data-lr-way],[data-lr-biz],[data-lr-count-go],[data-lr-tap],[data-lr-photo-off],[data-lr-calc-reset],[data-lrc-add],[data-lrc-off],[data-lrc-next]"); if (!t) return false;
      var my = mine(o.no);
      if (t.hasAttribute("data-lr-use")) {
        var id = t.getAttribute("data-lr-use"), l = my.land = my.land || {}, on = LAND.plan(o.r, lotNow(o.no, o.lot), l).on.slice(), at = on.indexOf(id);
        if (at === -1) on.push(id); else on.splice(at, 1);
        l.on = on; keep(o.no); landAgain(o); var same = o.root.querySelector('[data-lr-use="' + id + '"]'); if (same) same.focus({ preventScroll: true });
      }
      else if (t.hasAttribute("data-lr-view")) { view = t.getAttribute("data-lr-view"); put(o, "[data-lr-see]", seeView(o.r)); press(o, "[data-lr-view]", function (n) { return n.getAttribute("data-lr-view") === view; }); }
      else if (t.hasAttribute("data-lr-way")) { wayNow = t.getAttribute("data-lr-way"); put(o, "[data-lr-waymap]", wayPicture(o.r, o.no)); press(o, "[data-lr-way]", function (n) { return n.getAttribute("data-lr-way") === wayNow; }); }
      else if (t.hasAttribute("data-lr-biz")) pickBiz(o, t.getAttribute("data-lr-biz"));
      else if (t.hasAttribute("data-lr-tap")) { var k = t.getAttribute("data-lr-tap"); if (my.count && my.count.started) { my.count[k] = (my.count[k] || 0) + 1; t.querySelector("b").textContent = nf(my.count[k]); keep(o.no); } }
      else if (t.hasAttribute("data-lr-count-go")) { if (t.getAttribute("data-lr-count-go") === "start") { my.count = { car: 0, moto: 0, walk: 0, started: Date.now() }; keep(o.no); run(o); } else finish(o); put(o, "[data-lr-count-box]", counter(o.no)); }
      else if (t.hasAttribute("data-lr-photo-off")) { photosOf(o.no).splice(Number(t.getAttribute("data-lr-photo-off")), 1); put(o, "[data-lr-photos]", photoList(o.no)); }
      else if (t.hasAttribute("data-lr-calc-reset")) {
        // Everything typed would go, so it asks once more.
        if (!sure) { sure = true; t.textContent = ui.T("Tap again to clear your figures"); return true; }
        delete (my.calc || {})[bizOf(o.r, o.no).name]; keep(o.no); formAgain(o); settled(o); toList(o, "lrcBiz");
      }
      else if (t.hasAttribute("data-lrc-next")) {
        // On to the next group; after the last one, to the result.
        var here = t.closest("[data-lrc-group]"), then = here.nextElementSibling, to = then ? then.querySelector("summary") : o.root.querySelector("[data-lrc-result]"); here.open = false; if (then) then.open = true;
        if (!then) to.setAttribute("tabindex", "-1");
        to.focus({ preventScroll: true }); to.scrollIntoView({ block: "start", behavior: win.matchMedia && win.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      }
      else if (t.hasAttribute("data-lrc-add")) { var g = t.getAttribute("data-lrc-add"), had = own(o, g); if (had.length < CALC.MOST) had.push({ name: "", pesos: 0 }); keep(o.no); rowsAgain(o, g); var box = o.root.querySelector('[name="lrcn-' + g + '-' + (had.length - 1) + '"]'); if (box) box.focus({ preventScroll: true }); }
      else if (t.hasAttribute("data-lrc-off")) { var at2 = t.getAttribute("data-lrc-off").split("-"); own(o, at2[0]).splice(Number(at2[1]), 1); keep(o.no); rowsAgain(o, at2[0]); planAgain(o); settled(o); var add = o.root.querySelector('[data-lrc-add="' + at2[0] + '"]'); if (add) add.focus({ preventScroll: true }); }
      return true;
    }
    /* Back to a list after a redraw. Never on a touch screen: a phone opens the list by itself when a script goes to it. */
    function toList(o, name) { var list = o.root.querySelector('[name="' + name + '"]'); if (list && !(win.matchMedia && win.matchMedia("(pointer: coarse)").matches)) list.focus({ preventScroll: true }); }
    function pickBiz(o, name) {
      mine(o.no).biz = name; keep(o.no);
      var sel = o.root.querySelector('[name="lrcBiz"]'); if (sel) sel.value = name;
      if (calcPage) formAgain(o);
      var stands = SHOP && o.root.querySelector("[data-lrc-scene]"); if (stands) SHOP.build(stands, true); // another business, another shop
      if (o.solo) { answerAgain(o); return; }
      press(o, "[data-lr-biz]", function (n) { return n.getAttribute("data-lr-biz") === name; });
      put(o, "[data-lr-rivalmap]", rivalMap(o.r, o.no)); if (DEMAND && MONEY) put(o, "[data-lr-demand]", demandOf(o.r, o.no, o.lot)); if (MONEY) answerAgain(o);
      again(o);
      show(o);
    }
    /* What is typed for the business picked, and the customer's own lines in one group of it. */
    function typedNow(o) { var my = mine(o.no), b = bizOf(o.r, o.no); my.calc = my.calc || {}; return (my.calc[b.name] = my.calc[b.name] || {}); }
    function own(o, group) { var v = typedNow(o); if (!Array.isArray(v[group])) v[group] = []; return v[group]; }
    function rowsAgain(o, group) { put(o, '[data-lrc-rows="' + group + '"]', calcPage.rows(inputsOf(o.r, o.no, o.lot, bizOf(o.r, o.no)), group)); }
    /* The longer parts of the report follow once a figure is settled, not at every key. */
    function settled(o) { answerAgain(o); if (!o.solo) again(o, true); }
    function finish(o) { var c = mine(o.no).count; if (!c || !c.started) return; c.seconds = Math.min(900, Math.round((Date.now() - c.started) / 1000)); c.short = c.seconds < 60; c.on = new Date(c.started + 288e5).toISOString().slice(0, 16).replace("T", " "); delete c.started; keep(o.no); win.clearInterval(ticking); ticking = null; }
    function run(o) {
      win.clearInterval(ticking);
      ticking = win.setInterval(function () {
        var c = mine(o.no).count, el = o.root.isConnected && o.root.querySelector("[data-lr-clock]");
        if (!c || !c.started || !el) { win.clearInterval(ticking); ticking = null; return; }
        var left = 900 - Math.round((Date.now() - c.started) / 1000);
        if (left <= 0) { finish(o); put(o, "[data-lr-count-box]", counter(o.no)); } else el.textContent = clock(left) + " left";
      }, 1000);
    }
    function typed(t, o) {
      var m = /^lrc-(\w+)$/.exec(t.name || ""), b;
      if (/^lrl-/.test(t.name || "")) {
        // A size that cannot be read says so and keeps the last picture; an empty box goes back to the order's own size.
        var ln = mine(o.no).land = mine(o.no).land || {}, text = t.value.trim(), sqm = t.name === "lrl-sqm", good = sqm ? LAND.readSize(text) : LAND.readFront(text);
        put(o, "[data-lr-landerr]", text && !good && /\d/.test(text) ? (sqm ? "Write the size in sqm or hectares, for example 350 or 2 hectares." : "Write the road front in metres, for example 12.") : "");
        if (text && !good) return true;
        // Other sizes fit other uses, so the taps start again with the size.
        if (sqm) { ln.sqm = text; delete ln.on; } else ln.front = text;
        keep(o.no); landAgain(o); again(o, true); return true;
      }
      var row = /^lrc([np])-(once|month)-(\d)$/.exec(t.name || "");
      if (!(m || row) || !calcPage) return false;
      var v, val = row && row[1] === "n" ? 0 : t.type === "range" ? Number(t.value) : CALC.read(t.value);
      if (val == null) return true; // no number in it yet: the last one stands
      if (row) { var x = own(o, row[2])[Number(row[3])]; if (!x) return true; if (row[1] === "n") x.name = t.value.slice(0, 40); else x.pesos = val; }
      else {
        v = typedNow(o); var key = m[1] === "slide" ? "qty" : m[1];
        // An empty box is nothing, but a business that never opens or sells for nothing has no answer: those keep their last figure.
        if (!t.value.trim() && /^(qty|sale|days)$/.test(key)) return true;
        v[key] = key === "days" ? Math.max(1, Math.min(31, val)) : /^(deposit|reserve)$/.test(key) ? Math.min(60, val) : key === "staff" ? Math.min(500, Math.round(val)) : key === "qty" ? Math.min(1e6, val) : key === "wage" ? Math.min(1e5, val) : key === "sale" ? Math.min(1e7, val) : val;
      }
      keep(o.no); planAgain(o); return true;
    }
    /* A box that was left: its number is written with commas, and the rest of the report follows. */
    function changed(t, o) {
      if (!calcPage) return false;
      if (t.name === "lrcBiz") { pickBiz(o, t.value); return true; }
      if (t.name === "lrOption") {
        var b = bizOf(o.r, o.no), op = (b.start || [])[Number(t.value)], v = typedNow(o); v.option = Number(t.value); v.setup = MONEY.near((op.low + (op.high || op.low)) / 2); delete v.build;
        keep(o.no); formAgain(o); settled(o); toList(o, "lrOption"); return true;
      }
      var m = /^lrc-(\w+)$/.exec(t.name || "");
      if (!m && !/^lrc[np]-/.test(t.name || "")) return false;
      if (m && t.type !== "range") { var i = inputsOf(o.r, o.no, o.lot, bizOf(o.r, o.no)); t.value = CALC.show(m[1] === "cost" ? i.sale * i.goods / 100 : i[m[1]]); }
      else if (/^lrcp-/.test(t.name)) t.value = CALC.show(CALC.read(t.value) || 0);
      settled(o); return true;
    }
    /* A chosen photo is made smaller on the phone itself; the original never leaves it. */
    function picked(t, o) {
      if (!t.hasAttribute || !t.hasAttribute("data-lr-photo")) return false;
      var list = photos[o.no] = photosOf(o.no), files = Array.prototype.slice.call(t.files || [], 0, 4 - list.length), left = files.length, failed = 0;
      var done = function () { if (--left > 0) return; put(o, "[data-lr-photos]", photoList(o.no)); if (failed) put(o, "[data-lr-photo-status]", "One photo could not be read. Try a JPEG or PNG."); };
      files.forEach(function (f) {
        var url = win.URL.createObjectURL(f), im = new win.Image();
        im.onload = function () {
          var k = Math.min(1, 1200 / Math.max(im.naturalWidth, im.naturalHeight)), cv = win.document.createElement("canvas");
          cv.width = Math.max(1, Math.round(im.naturalWidth * k)); cv.height = Math.max(1, Math.round(im.naturalHeight * k));
          cv.getContext("2d").drawImage(im, 0, 0, cv.width, cv.height);
          if (list.length < 4) list.push({ data: cv.toDataURL("image/jpeg", 0.8), w: cv.width, h: cv.height });
          win.URL.revokeObjectURL(url); done();
        };
        im.onerror = function () { failed++; win.URL.revokeObjectURL(url); done(); };
        im.src = url;
      });
      return true;
    }
    /* A count that was running when the page was drawn again keeps running. */
    /* The chosen button of a sliding row is brought into sight. */
    function show(o) { o.root.querySelectorAll(".lr-tabs").forEach(function (row) { var on = row.querySelector('[aria-pressed="true"]'); if (on && row.scrollWidth > row.clientWidth) row.scrollLeft = on.offsetLeft - row.offsetLeft - (row.clientWidth - on.offsetWidth) / 2; }); }
    function bind(o) { show(o); var c = mine(o.no).count; if (c && c.started && !ticking) { if (Date.now() - c.started >= 900000) { finish(o); put(o, "[data-lr-count-box]", counter(o.no)); } else run(o); } }
    return { cover: cover, see: see, way: way, yours: yours, land: land, map: map, demand: demand, traffic: traffic, money: money, whatIf: whatIf, brief: brief, drivers: drivers, economy: economy, papers: papers, open: open, watch: watch, focus: focus, click: click, typed: typed, picked: picked, bind: bind, plan: plan, solo: solo, changed: changed };
  }

  return { page: page, safe: safe, spot: spot, photoOf: photoOf, mapsOf: mapsOf, frame: frame, rivalsOn: rivalsOn, wayMap: wayMap, wayViews: wayViews, labelsOn: labelsOn, peopleCells: peopleCells, trafficRows: trafficRows, trafficHead: trafficHead, countSays: countSays, moneyLines: moneyLines, peso: peso, months: months, sold: sold, range: range, dist: dist, demandRows: demandRows, sideBySide: sideBySide, tens: tens, firstBiz: firstBiz, mine: mine, lotNow: lotNow, photosOf: photosOf, bizOf: bizOf, inputsOf: inputsOf };
});
