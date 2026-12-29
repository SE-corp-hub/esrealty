/* Value Guide: the visitor's lot and house as a small architect's model.
 *
 * Every answer puts one thing on the model: the town and barangay set the pin and the neighbours, the lot area and
 * the frontage give the lot its shape, the house takes its real share of the lot (floor area / storeys), its age and
 * build change the roof, each improvement is built, and the road, the corner, the flood and the wires follow.
 *
 * It is a picture of the answers, not of the property, and the page says so beside it. Nothing here touches a price.
 *
 * scene(a, was) -> { svg, parts }. `a` holds the calculator's own answer names (js/estimator.js, `est`) plus
 * placed (a barangay is known) and use (residential / commercial / agricultural / industrial). `was` is the parts
 * list of the drawing before, so only what is new moves. Colours are classes (css/value_guide.css). Pure: no DOM. */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.ESREALTY_VG_DRAW = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var W = 436, H = 304, C = 0.866, HALF = 118, OX = W / 2, OY = 164;
  var ROAD = { "Footpath": 9, "Barangay road": 22, "Municipal road": 30, "Highway": 46 };
  var FRONT = { "Narrow (under 8m)": 0.5, "About average (8–20m)": 0.86, "Wide (20m+)": 1.5 };
  var STOREY = 19;

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function f1(v) { return String(Math.round(v * 10) / 10); }
  function has(a, key) { return (a.features || []).indexOf(key) !== -1; }

  /* The lot in drawing units. A bigger lot is drawn bigger, but far less than it is: 20 sqm and a hectare both fit. */
  function lotShape(a) {
    var sqm = Number(a.area) > 0 ? Number(a.area) : 0;
    var sum = sqm ? clamp(118 + 23 * Math.log(sqm / 40), 104, 236) : 172;
    var ratio = FRONT[a.frontage] || 0.86, w = sum * ratio / (1 + ratio);
    return { w: w, d: sum - w, known: !!sqm, sqm: sqm };
  }
  function storeys(a) { return a.floors === "3plus" ? 3 : a.floors === "2" ? 2 : 1; }

  function scene(a, was) {
    a = a || {};
    var s = lotShape(a), w = s.w, d = s.d, parts = [], out = "";
    var blocked = a.rightOfWay === "Landlocked" || a.rightOfWay === "Shared right of way";
    var road = ROAD[a.roadAccess] || (a.placed ? 22 : 0);
    var x0 = -w / 2, y0 = -d / 2 + 14, x1 = x0 + w, y1 = y0 + d;
    var roadY = Math.max(-HALF, y0 - 8 - road - (blocked ? 34 : 0));

    function P(x, y, z) { return f1(OX + (x + y) * C) + "," + f1(OY + (x - y) / 2 - (z || 0)); }
    function poly(cls, pts) { return '<polygon class="' + cls + '" points="' + pts.join(" ") + '"/>'; }
    function flat(cls, x, y, u, v, z) { return poly(cls, [P(x, y, z), P(x + u, y, z), P(x + u, y + v, z), P(x, y + v, z)]); }
    function front(cls, x, y, u, z, h) { return poly(cls, [P(x, y, z), P(x + u, y, z), P(x + u, y, z + h), P(x, y, z + h)]); }
    function side(cls, x, y, v, z, h) { return poly(cls, [P(x, y, z), P(x, y + v, z), P(x, y + v, z + h), P(x, y, z + h)]); }
    function line(cls, p, q) { p = p.split(","); q = q.split(","); return '<line class="' + cls + '" x1="' + p[0] + '" y1="' + p[1] + '" x2="' + q[0] + '" y2="' + q[1] + '"/>'; }
    /* The two faces and the top a viewer sees. `c` is the look: far (neighbours), house, pale. */
    function box(c, x, y, u, v, h, z) {
      z = z || 0;
      return front("vg-dw-front " + c, x, y, u, z, h) + side("vg-dw-side " + c, x + u, y, v, z, h) + flat("vg-dw-top " + c, x, y, u, v, z + h);
    }
    function gable(c, x, y, u, v, z, rise, over) {
      var m = y + v / 2, o = over || 0;
      return poly("vg-dw-side " + c, [P(x + u, y, z), P(x + u, y + v, z), P(x + u, m, z + rise)]) +
        poly("vg-dw-roof-back " + c, [P(x - o, y + v + o, z - 1), P(x + u + o, y + v + o, z - 1), P(x + u + o, m, z + rise), P(x - o, m, z + rise)]) +
        poly("vg-dw-roof " + c, [P(x - o, y - o, z - 1), P(x + u + o, y - o, z - 1), P(x + u + o, m, z + rise), P(x - o, m, z + rise)]);
    }
    function tree(x, y, r) {
      var c = P(x, y).split(","), cx = Number(c[0]), cy = Number(c[1]);
      return '<ellipse class="vg-dw-shade" cx="' + f1(cx + r * 0.4) + '" cy="' + f1(cy + 1) + '" rx="' + f1(r) + '" ry="' + f1(r * 0.42) + '"/><line class="vg-dw-trunk" x1="' + cx + '" y1="' + cy + '" x2="' + cx + '" y2="' + f1(cy - r * 1.2) + '"/><circle class="vg-dw-leaf" cx="' + cx + '" cy="' + f1(cy - r * 1.75) + '" r="' + f1(r) + '"/><circle class="vg-dw-leaf-lit" cx="' + f1(cx - r * 0.3) + '" cy="' + f1(cy - r * 2.05) + '" r="' + f1(r * 0.52) + '"/>';
    }
    function car(x, y) { return box("vg-dw-car", x, y, 17, 8, 4) + box("vg-dw-car", x + 4, y + 1, 9, 6, 4, 4); }
    /* One part of the model. Only a part that was not there before is marked, so it alone moves into place. */
    function part(key, how, html) {
      if (!html) return;
      parts.push(key);
      out += '<g class="vg-dw' + (was && was.indexOf(key) === -1 ? " vg-dw-new vg-dw-" + how : "") + '">' + html + "</g>";
    }

    part("plate", "fade", flat("vg-dw-plate-shade", -HALF + 6, -HALF - 6, HALF * 2, HALF * 2, -14) +
      front("vg-dw-plate-front", -HALF, -HALF, HALF * 2, -9, 9) + side("vg-dw-plate-side", HALF, -HALF, HALF * 2, -9, 9) + flat("vg-dw-plate", -HALF, -HALF, HALF * 2, HALF * 2));

    /* Roads first: everything else stands on or beside them. */
    if (road) {
      var lanes = "";
      if (road >= 28) for (var k = -HALF + 6; k < HALF - 14; k += 26) lanes += line("vg-dw-lane", P(k, roadY + road / 2), P(k + 13, roadY + road / 2));
      part("road " + road, "fade", flat(road < 12 ? "vg-dw-path" : "vg-dw-road", -HALF, roadY, HALF * 2, Math.min(road, y0 - roadY - 2)) + lanes);
    }
    if (a.corner && x1 + 32 < HALF + 6) part("corner", "fade", flat("vg-dw-road", x1 + 8, -HALF, Math.min(22, HALF - x1 - 8), HALF * 2));
    if (a.rightOfWay === "Shared right of way") part("shared way", "fade", flat("vg-dw-road", x0 + w * 0.42, y0 - 44, 12, 46));

    /* The neighbours come with the barangay: rows of houses, trees in open land, crops beside a farm. */
    if (a.placed) {
      var back = "", farm = a.use === "agricultural", rowY = Math.min(y1 + 14, HALF - 32);
      if (y1 + 26 < HALF) {
        if (farm) back = tree(-84, rowY + 12, 9) + tree(-36, rowY + 16, 8) + tree(18, rowY + 12, 10) + tree(70, rowY + 15, 8);
        else [-104, -52, 0, 52].forEach(function (x, i) {
          if (a.community === "Open area" && i % 2) back += tree(x + 15, rowY + 12, 9);
          else back += box("vg-dw-far", x, rowY, 34, 20, a.community === "Open area" ? 13 : 14) + gable("vg-dw-far", x, rowY, 34, 20, a.community === "Open area" ? 13 : 14, 8, 1);
        });
      }
      if (x0 - 40 > -HALF) back += farm ? tree(x0 - 24, y0 + d * 0.6, 9) + tree(x0 - 30, y0 + d * 0.2, 7)
        : box("vg-dw-far", x0 - 38, y0 + d * 0.42, 26, 28, 14) + gable("vg-dw-far", x0 - 38, y0 + d * 0.42, 26, 28, 14, 9, 1) + tree(x0 - 24, y0 + 6, 7);
      part("around " + (farm ? "farm" : a.community || "town"), "rise", back);
    }

    /* The lot itself: a cut corner when it is irregular, dashed while its size is not known. */
    var plan = a.lotShape === "Irregular" ? [P(x0, y0), P(x1, y0 + d * 0.1), P(x1, y0 + d * 0.66), P(x0 + w * 0.6, y1), P(x0, y1)] : [P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)];
    part("lot " + Math.round(w) + "x" + Math.round(d) + (s.known ? "" : " open") + (a.lotShape === "Irregular" ? " cut" : ""), "fade", poly("vg-dw-lot" + (s.known ? "" : " vg-dw-guess"), plan));
    if (a.elevation === "Below road level") {
      var bank = "";
      for (var t = 0.06; t < 1; t += 0.11) bank += line("vg-dw-bank", P(x0 + w * t, y0), P(x0 + w * t, y0 + 9));
      part("below road", "fade", line("vg-dw-bank", P(x0, y0), P(x1, y0)) + bank);
    }

    var built = a.type === "house_lot", n = storeys(a);
    if (built && has(a, "wall_gate")) part("wall back", "rise", front("vg-dw-wall-in", x0, y1, w, 0, 8) + side("vg-dw-wall-in", x0, y0, d, 0, 8));
    if (built && has(a, "garden")) part("garden back", "rise", tree(x0 + w * 0.08, y1 - 7, 7) + tree(x0 + w * 0.08, y0 + d * 0.52, 6));

    if (built) {
      var floor = Number(a.floorArea) > 0 ? Number(a.floorArea) : s.sqm * 0.6 || 90, lot = s.sqm || 150;
      var share = Math.sqrt(clamp(floor / n / lot, 0.05, 0.78)), hw = Math.max(26, w * share), hd = Math.max(24, d * share);
      hw = Math.min(hw, w - 6); hd = Math.min(hd, d - 6);
      var hx = x0 + (w - hw) * 0.42, hy = y0 + (d - hd) * 0.66, hh = n * STOREY, flatRoof = a.construction === "rca_steel";
      var old = a.ageBand === "21-30" || a.ageBand === "31plus" || a.condition === "repair", c = "vg-dw-house" + (old ? " vg-dw-old" : "") + (a.construction === "wood_prefab" ? " vg-dw-wood" : "");
      var body = flat("vg-dw-shade", hx + 5, hy - 5, hw + 4, hd, 0) + box(c, hx, hy, hw, hd, hh);
      for (var level = 0; level < n; level++) {
        var z = level * STOREY + 6, win = Math.min(11, hw * 0.17);
        [0.1, 0.4, 0.72].forEach(function (at, i) {
          if (level === 0 && i === 1) return;
          body += front("vg-dw-window", hx + hw * at, hy, win, z, 8);
        });
        body += side("vg-dw-window", hx + hw, hy + hd * 0.2, Math.min(10, hd * 0.2), z, 8) + side("vg-dw-window", hx + hw, hy + hd * 0.6, Math.min(10, hd * 0.2), z, 8);
        if (level) body += line("vg-dw-floorline", P(hx, hy, level * STOREY), P(hx + hw, hy, level * STOREY)) + line("vg-dw-floorline", P(hx + hw, hy, level * STOREY), P(hx + hw, hy + hd, level * STOREY));
      }
      if (a.use === "commercial") body += front("vg-dw-door", hx + hw * 0.08, hy, hw * 0.84, 1, 10) + poly("vg-dw-awning", [P(hx + 2, hy, 15), P(hx + hw - 2, hy, 15), P(hx + hw - 2, hy - 9, 11), P(hx + 2, hy - 9, 11)]);
      else body += front("vg-dw-door", hx + hw * 0.4, hy, Math.min(9, hw * 0.18), 0, 13);
      if (a.condition === "repair") body += line("vg-dw-crack", P(hx + hw * 0.62, hy, hh - 2), P(hx + hw * 0.56, hy, hh - 9)) + line("vg-dw-crack", P(hx + hw * 0.56, hy, hh - 9), P(hx + hw * 0.61, hy, hh - 15));
      if (has(a, "dirty_kitchen")) part("dirty kitchen", "rise", hx + hw + 13 < x1 ? box("vg-dw-pale", hx + hw, hy + hd * 0.52, Math.min(16, x1 - hx - hw - 1), hd * 0.44, 11) : "");
      part("house " + n + (flatRoof ? "f" : "g") + (old ? "o" : "") + Math.round(hw) + "x" + Math.round(hd) + (a.construction || ""), "rise", body);
      var rise = clamp(hd * 0.34, 9, 20);
      part("roof " + n + (flatRoof ? "f" : "g") + Math.round(hw) + "x" + Math.round(hd), "drop", flatRoof
        ? box(c + " vg-dw-slab", hx - 2, hy - 2, hw + 4, hd + 4, 4, hh) + flat("vg-dw-deck", hx + 2, hy + 2, hw - 4, hd - 4, hh + 4)
        : gable(c, hx, hy, hw, hd, hh, rise, 3));
      if (has(a, "solar")) {
        var sun = "", rows = flatRoof ? [[0.2, 0], [0.55, 0]] : [[0.18, 0], [0.5, 0]];
        rows.forEach(function (r) {
          var sx = hx + hw * r[0], sw = hw * 0.26;
          if (flatRoof) sun += poly("vg-dw-solar", [P(sx, hy + hd * 0.25, hh + 5), P(sx + sw, hy + hd * 0.25, hh + 5), P(sx + sw, hy + hd * 0.62, hh + 12), P(sx, hy + hd * 0.62, hh + 12)]);
          else {
            var lo = 0.24, hi = 0.8, at = function (px, t) { return P(px, hy + hd / 2 * t, hh + rise * t + 1); };
            sun += poly("vg-dw-solar", [at(sx, lo), at(sx + sw, lo), at(sx + sw, hi), at(sx, hi)]) + line("vg-dw-solar-line", at(sx + sw / 2, lo), at(sx + sw / 2, hi)) + line("vg-dw-solar-line", at(sx, (lo + hi) / 2), at(sx + sw, (lo + hi) / 2));
          }
        });
        part("solar", "drop", sun);
      }
      if (has(a, "patio")) part("patio", "rise", flat("vg-dw-deck", hx, hy - 13, hw * 0.42, 13) + line("vg-dw-post", P(hx + 1, hy - 12), P(hx + 1, hy - 12, 12)) + line("vg-dw-post", P(hx + hw * 0.42 - 1, hy - 12), P(hx + hw * 0.42 - 1, hy - 12, 12)) + poly("vg-dw-awning", [P(hx - 1, hy, 15), P(hx + hw * 0.42 + 1, hy, 15), P(hx + hw * 0.42 + 1, hy - 14, 12), P(hx - 1, hy - 14, 12)]));
      if (has(a, "water_tank")) {
        var q = P(Math.min(x1 - 7, hx + hw + 8), hy + hd * 0.3).split(","), tx = Number(q[0]), ty = Number(q[1]);
        part("water tank", "rise", '<line class="vg-dw-post" x1="' + f1(tx - 5) + '" y1="' + ty + '" x2="' + f1(tx - 5) + '" y2="' + f1(ty - 14) + '"/><line class="vg-dw-post" x1="' + f1(tx + 5) + '" y1="' + ty + '" x2="' + f1(tx + 5) + '" y2="' + f1(ty - 14) + '"/><rect class="vg-dw-tank" x="' + f1(tx - 7) + '" y="' + f1(ty - 28) + '" width="14" height="15" rx="2.500"/><ellipse class="vg-dw-tank-top" cx="' + tx + '" cy="' + f1(ty - 28) + '" rx="7" ry="2.800"/>');
      }
      if (has(a, "pool")) {
        var room = hy - y0, pv = clamp(room - 8, 10, 26), pu = clamp(w * 0.4, 20, 46), px = x1 - pu - 7, py = y0 + 4;
        part("pool", "fade", flat("vg-dw-deck", px - 3, py - 2, pu + 6, pv + 4) + flat("vg-dw-water", px, py, pu, pv) + line("vg-dw-ripple", P(px + pu * 0.2, py + pv * 0.4), P(px + pu * 0.5, py + pv * 0.4)) + line("vg-dw-ripple", P(px + pu * 0.5, py + pv * 0.68), P(px + pu * 0.78, py + pv * 0.68)));
      }
      if (has(a, "garden")) part("garden front", "rise", tree(x0 + w * 0.12, y0 + 8, 6) + (has(a, "pool") ? "" : tree(x1 - 9, y0 + 9, 6)));
    } else if (a.use === "agricultural") {
      var crops = "";
      for (var i = 1; i < 8; i++) {
        var end = a.lotShape === "Irregular" && i > 5 ? 0.98 - (i / 8 - 0.62) * 1.05 : 0.93;
        if (a.lotShape !== "Irregular" || i > 1) crops += line("vg-dw-crop", P(x0 + w * 0.07, y0 + d * i / 8), P(x0 + w * end, y0 + d * i / 8));
      }
      part("crops", "fade", crops);
    } else if (s.known) {
      part("grass", "rise", tree(x0 + w * 0.2, y1 - 10, 8) + (w > 70 ? tree(x1 - 14, y0 + d * 0.5, 6) : ""));
    }
    if (a.floodRisk === "Occasional flooding" || a.floodRisk === "Flood-prone") {
      var deep = a.floodRisk === "Flood-prone";
      part("flood " + deep, "fade", deep ? poly("vg-dw-flood", [P(x0 - 6, y0 - 6), P(x1 + 6, y0 - 6), P(x1 + 6, y0 + d * 0.3), P(x0 + w * 0.6, y0 + d * 0.4), P(x0 + w * 0.3, y0 + d * 0.32), P(x0 - 6, y0 + d * 0.46)])
        : poly("vg-dw-flood", [P(x0, y0), P(x0 + w * 0.5, y0), P(x0 + w * 0.4, y0 + d * 0.13), P(x0 + w * 0.16, y0 + d * 0.18), P(x0, y0 + d * 0.24)]));
    }

    if (built && has(a, "wall_gate")) part("wall front", "rise", side("vg-dw-wall", x1, y0, d, 0, 8) + front("vg-dw-wall", x0, y0, w * 0.32, 0, 8) + front("vg-dw-wall", x0 + w * 0.58, y0, w * 0.42, 0, 8) + front("vg-dw-gate", x0 + w * 0.32, y0, w * 0.26, 0, 7));
    if (built && has(a, "cctv")) {
      var e = P(x1 - 3, y0 + 2, 24).split(","), ex = Number(e[0]), ey = Number(e[1]);
      part("cctv", "rise", line("vg-dw-post", P(x1 - 3, y0 + 2), P(x1 - 3, y0 + 2, 25)) + '<rect class="vg-dw-cam" x="' + f1(ex - 2) + '" y="' + f1(ey - 4) + '" width="11" height="6" rx="1.500"/><circle class="vg-dw-lens" cx="' + f1(ex + 8) + '" cy="' + f1(ey - 1) + '" r="1.600"/>');
    }
    if (blocked) part("lots in front " + a.rightOfWay, "rise", box("vg-dw-far", x0 + w * 0.42 - 38, y0 - 32, 32, 22, 12) + gable("vg-dw-far", x0 + w * 0.42 - 38, y0 - 32, 32, 22, 12, 8, 1) + box("vg-dw-far", x0 + w * 0.42 + (a.rightOfWay === "Landlocked" ? -2 : 18), y0 - 32, 32, 22, 12) + gable("vg-dw-far", x0 + w * 0.42 + (a.rightOfWay === "Landlocked" ? -2 : 18), y0 - 32, 32, 22, 12, 8, 1));
    if (a.utilities === "Full power & water" || a.utilities === "Partial") {
      var ux = Math.max(x0 - 7, 6 - HALF), top = P(ux, y0 + 2, 50);
      var wire = built && a.utilities !== "Partial" ? line("vg-dw-wire", top, P(hx, hy, hh)) : a.utilities !== "Partial" ? line("vg-dw-wire", top, P(x0 + w * 0.3, y0 + d * 0.3, 10)) : "";
      part("wires " + a.utilities, "rise", line("vg-dw-post", P(ux, y0 + 2), P(ux, y0 + 2, 53)) + line("vg-dw-post", P(ux - 6, y0 + 2, 49), P(ux + 6, y0 + 2, 49)) + wire);
    }
    if (a.community === "Gated community" && road) part("village gate", "rise", box("vg-dw-pale", -HALF + 8, roadY - 1, 6, 6, 26) + box("vg-dw-pale", -HALF + 8, roadY + Math.min(road, y0 - roadY - 2) - 4, 6, 6, 26) + poly("vg-dw-awning", [P(-HALF + 14, roadY, 26), P(-HALF + 14, roadY + road, 26), P(-HALF + 14, roadY + road, 20), P(-HALF + 14, roadY, 20)]));
    if (road >= 20) part("cars " + (road > 40 ? 2 : 1), "drive", car(HALF * 0.35, roadY + (road > 40 ? 5 : road / 2 - 3)) + (road > 40 ? car(-HALF * 0.5, roadY + 30) : ""));
    if (a.placed) {
      var tall = built ? hh + 24 : 8, m = P(built ? hx + hw / 2 : 0, built ? hy + hd / 2 : y0 + d / 2, tall).split(",");
      part("pin", "drop", '<path class="vg-dw-pin" transform="translate(' + f1(m[0] - 12) + " " + f1(m[1] - 33) + ')" d="M12 1C5.900 1 1 5.800 1 11.700 1 19.600 12 33 12 33s11-13.400 11-21.300C23 5.800 18.100 1 12 1z"/><circle class="vg-dw-pin-eye" cx="' + m[0] + '" cy="' + f1(m[1] - 21.4) + '" r="4"/>');
    }
    return { svg: '<svg class="vg-draw" viewBox="0 0 ' + W + " " + H + '" aria-hidden="true" focusable="false">' + out + "</svg>", parts: parts };
  }

  return { scene: scene, lotShape: lotShape };
});
