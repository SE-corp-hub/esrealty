/* Paid Location Business Report: the customer's place as a small paper model, drawn while the form is filled.
 *
 * Every answer puts one thing on the model: the barangay sets the pin and the houses around, whose it is puts up a
 * sign, what is there and what must be built stand on the lot, the size and the front give it its shape, then the
 * road, the corner, the ground, the wires and the water. It asks nothing and shows nothing that was not answered.
 *
 * It is a picture of the answers, not of the lot: the page says so under it. The two drawings that are to scale are
 * the lot beside a parked car and the lot on the map (js/location_report.js).
 *
 * scene(lot, o) gives { svg, parts }. `parts` names what stands on the model, so the page can move only what is new.
 * o: placed (a barangay is chosen), was (the parts of the drawing before), idea (the picture of the business asked
 * about), icon (name to path, for the signs). Colours are classes (css/location_report.css), so the file holds none. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./location_place.js"), require("./location_land.js"));
  else root.ESREALTY_LR_DRAW = factory(root.ESREALTY_LR_PLACE, root.ESREALTY_LR_LAND);
})(typeof self !== "undefined" ? self : this, function (PLACE, LAND) {
  "use strict";

  var W = 400, H = 220, C = 0.866;
  var ROAD = { "Main road": 34, "Barangay road": 22, "Narrow street or alley": 9 };
  var SIGN = { "Mine": "key", "Rented": "doc", "One I plan to rent": "calendar", "One I plan to buy": "wallet" };
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function f1(v) { return (Math.round(v * 10) / 10).toString(); }

  /* The lot in dots: w along the road, d away from it. A bigger lot is drawn bigger, but far less than it is. */
  function shape(lot) {
    var z = LAND.sizeOf(lot), sqm = z ? z.sqm : 0, front = LAND.readFront((lot || {}).frontage), ratio = 1;
    if (sqm && front) ratio = clamp(front * front / sqm, 0.35, 2.6); // front by depth
    var sum = sqm ? clamp(96 + 21 * Math.log(sqm / 20), 96, 236) : 156, w = sum * ratio / (1 + ratio);
    return { w: w, d: sum - w, sqm: sqm, m: sqm ? Math.sqrt(sqm / (w * (sum - w))) : 0.2, known: !!sqm };
  }
  function scene(lot, o) {
    lot = lot || {}; o = o || {};
    var p = PLACE.of(lot), s = shape(lot), w = s.w, d = s.d, road = ROAD[lot.road] || 0, parts = [], out = "", was = o.was || null;
    // The middle of the lot stands a little above the middle of the picture; the road runs in front of it.
    var ox = W / 2 - (w + d) / 2 * C, oy = H / 2 + 14 - (w - d) / 4;
    function P(x, y, z) { return f1(ox + (x + y) * C) + "," + f1(oy + (x - y) / 2 - (z || 0)); }
    function poly(cls, pts) { return '<polygon class="' + cls + '" points="' + pts.join(" ") + '"/>'; }
    function flat(cls, x, y, a, b) { return poly(cls, [P(x, y), P(x + a, y), P(x + a, y + b), P(x, y + b)]); }
    function line(cls, a, b) { a = a.split(","); b = b.split(","); return '<line class="' + cls + '" x1="' + a[0] + '" y1="' + a[1] + '" x2="' + b[0] + '" y2="' + b[1] + '"/>'; }
    // Two faces and the top of a block; `c` is the look: "" paper, "far" the neighbours, "ours" what is new.
    function box(c, x, y, a, b, h) {
      return poly("lr-dw-front " + c, [P(x, y), P(x + a, y), P(x + a, y, h), P(x, y, h)]) + poly("lr-dw-side " + c, [P(x + a, y), P(x + a, y + b), P(x + a, y + b, h), P(x + a, y, h)]) + poly("lr-dw-top " + c, [P(x, y, h), P(x + a, y, h), P(x + a, y + b, h), P(x, y + b, h)]);
    }
    function gable(c, x, y, a, b, h, r) {
      var m = y + b / 2;
      return poly("lr-dw-side " + c, [P(x + a, y), P(x + a, y + b), P(x + a, y + b, h), P(x + a, m, h + r), P(x + a, y, h)]) + poly("lr-dw-front " + c, [P(x, y), P(x + a, y), P(x + a, y, h), P(x, y, h)]) + poly("lr-dw-roof " + c, [P(x - 1.5, y - 2, h - 1), P(x + a + 1.5, y - 2, h - 1), P(x + a + 1.5, m, h + r), P(x - 1.5, m, h + r)]);
    }
    function frame(x, y, a, b, h, floors) {
      var t = poly("lr-dw-glass", [P(x, y), P(x + a, y), P(x + a, y, h), P(x, y, h)]) + poly("lr-dw-glass", [P(x + a, y), P(x + a, y + b), P(x + a, y + b, h), P(x + a, y, h)]) + poly("lr-dw-glass", [P(x, y, h), P(x + a, y, h), P(x + a, y + b, h), P(x, y + b, h)]);
      for (var i = 1; i < floors; i++) t += '<polyline class="lr-dw-plan" points="' + [P(x, y, h * i / floors), P(x + a, y, h * i / floors), P(x + a, y + b, h * i / floors)].join(" ") + '"/>';
      return t;
    }
    function door(x, y, a, h) { return poly("lr-dw-door", [P(x, y), P(x + a, y), P(x + a, y, h), P(x, y, h)]); }
    function awning(x, y, a, h) { return poly("lr-dw-awning", [P(x, y, h), P(x + a, y, h), P(x + a, y - 5, h - 5), P(x, y - 5, h - 5)]); }
    function tree(x, y, r) { var c = P(x, y).split(","), cx = Number(c[0]), cy = Number(c[1]); return '<line class="lr-dw-trunk" x1="' + cx + '" y1="' + cy + '" x2="' + cx + '" y2="' + f1(cy - r) + '"/><circle class="lr-dw-leaf" cx="' + cx + '" cy="' + f1(cy - r * 1.7) + '" r="' + f1(r) + '"/>'; }
    function car(x, y, turn) { var a = turn ? 7 : 15, b = turn ? 15 : 7; return box("lr-dw-car", x, y, a, b, 4) + box("lr-dw-car", x + a * 0.22, y + b * 0.14, a * 0.52, b * 0.72, 7); }
    /* One part of the model. Only one that was not there before is marked, so it alone moves into place. */
    function part(key, how, html) {
      if (!html) return;
      parts.push(key); out += '<g class="lr-dw' + (was && was.indexOf(key) === -1 ? " lr-dw-new lr-dw-" + how : "") + '">' + html + '</g>';
    }

    var gap = 8, blocked = lot.position === "Behind other lots", front = -gap - road - (blocked ? 34 : 0);
    if (road) part("road " + lot.road, "slide", flat("lr-dw-road", -220, front, w + 440, road) + (road > 30 ? line("lr-dw-lane", P(-220, front + road / 2), P(w + 220, front + road / 2)) : ""));
    else if (lot.road === "No road yet") part("no road", "fade", line("lr-dw-path", P(w / 2, -4), P(w / 2 - 14, -90)));
    if (lot.position === "Corner lot") part("corner", "slide", flat("lr-dw-road", w + gap, -200, 20, d + 400));
    if (blocked) part("way in", "fade", flat("lr-dw-road", w / 2 - 5, -gap - 34, 10, 36));

    // The houses around come with the barangay. A farm has trees around it instead.
    if (o.placed) {
      var far = p.on === "farm" ? tree(w * 0.2, d + 40, 8) + tree(w * 0.55, d + 44, 9) + tree(w * 0.9, d + 38, 8) : box("lr-dw-far", w * 0.02, d + 14, 30, 22, 15) + box("lr-dw-far", w * 0.02 + 40, d + 14, 26, 22, 24) + (w > 90 ? box("lr-dw-far", w * 0.02 + 76, d + 14, 28, 22, 13) : "");
      part("around " + (p.on === "farm" ? "farm" : "town"), "rise", far + (p.on === "farm" ? tree(-34, d * 0.7, 8) : box("lr-dw-far", -44, d * 0.45, 26, 30, 16)));
      if (blocked) part("lots in front", "rise", box("lr-dw-far", w / 2 - 44, -gap - 32, 32, 24, 10) + box("lr-dw-far", w / 2 + 12, -gap - 32, 32, 24, 10));
    }

    if (!p.unit) part("lot " + Math.round(w) + "x" + Math.round(d) + (s.known ? "" : " open"), "fade", flat("lr-dw-lot" + (s.known ? "" : " lr-dw-guess"), 0, 0, w, d));
    if (/flood/i.test(lot.ground || "")) part("water", "fade", poly("lr-dw-water", [P(0, 0), P(w * 0.62, 0), P(w * 0.5, d * 0.22), P(w * 0.24, d * 0.3), P(0, d * 0.5)]));
    if (lot.ground === "Sloping") part("slope", "fade", [0.28, 0.5, 0.72].map(function (k) { return '<polyline class="lr-dw-hill" points="' + [P(0, d * k), P(w * 0.35, d * (k + 0.07)), P(w * 0.7, d * (k - 0.03)), P(w, d * (k + 0.05))].join(" ") + '"/>'; }).join(""));

    // What stands on it. A building takes about half of the lot, and less of a very big one.
    var share = s.sqm > 1500 ? Math.max(0.16, 0.56 * Math.sqrt(1500 / s.sqm)) : 0.56, a = Math.max(26, w * share), b = Math.max(22, d * share), x = (w - a) / 2, y = Math.max(6, (d - b) / 2), up = p.on === "building" ? 34 : 17;
    if (p.on === "unit") {
      var n = 32, ux = w / 2 - n * 1.5, uy = d / 2 - 16, h = p.up ? 44 : 30, lift = p.up ? 24 : 0;
      part("building with units", "rise", box("", ux, uy, n * 3, 34, h) + [0, 2].map(function (i) { return door(ux + n * i + 9, uy, 13, 15); }).join("") + (p.up ? door(ux + n + 9, uy, 13, 15) : ""));
      part("unit " + (p.up ? "up" : "down"), "rise", poly("lr-dw-unit", [P(ux + n, uy, lift), P(ux + n * 2, uy, lift), P(ux + n * 2, uy, lift + 20), P(ux + n, uy, lift + 20)]) + awning(ux + n, uy, n, lift + 20));
      if (p.changes) part("fit out", "rise", frame(ux + n, uy, n, 0, lift + 20, 2));
    } else if (p.stands) {
      var gone = p.work === "rebuild", body = p.on === "house" ? gable("", x, y, a, b, up, 13) + door(x + a * 0.58, y, 8, 11) : box("", x, y, a, b, up) + [0.12, 0.42, 0.72].map(function (k) { return door(x + a * k, y, a * 0.16, 11); }).join("") + poly("lr-dw-strip", [P(x, y, 17), P(x + a, y, 17), P(x + a, y, 19), P(x, y, 19)]);
      part((p.on === "house" ? "house" : "building") + (gone ? " going" : ""), "rise", gone ? '<g class="lr-dw-gone">' + body + '</g>' : body);
      if (p.work === "asis") part("sign over the door", "fade", awning(x + a * 0.1, y, a * 0.8, 16));
      if (p.work === "renovate") part("scaffold", "rise", [0.15, 0.4, 0.65, 0.9].map(function (k) { return line("lr-dw-pole", P(x + a * k, y - 4), P(x + a * k, y - 4, up + 5)); }).join("") + [0.45, 0.9].map(function (k) { return line("lr-dw-pole", P(x + a * 0.08, y - 4, up * k), P(x + a * 0.97, y - 4, up * k)); }).join(""));
    } else if (p.on === "farm") {
      var rows = ""; for (var i = 1; i < 6; i++) rows += line("lr-dw-crop", P(w * 0.08, d * (0.12 + i * 0.135)), P(w * 0.62, d * (0.12 + i * 0.135)));
      part("farm", "fade", rows + tree(w * 0.8, d * 0.8, 9) + tree(w * 0.84, d * 0.5, 8));
    } else if (p.on === "land" && !p.builds) part("grass", "fade", tree(w * 0.16, d * 0.84, 8) + (w > 70 ? tree(w * 0.86, d * 0.78, 6) : ""));
    if (p.builds) {
      var plan = LAND.readSize(lot.floor), floors = 2;
      if (plan && s.sqm) { floors = clamp(Math.ceil(plan / (s.sqm * 0.75)), 1, 4); var k = clamp(Math.sqrt(plan / floors / s.sqm), 0.2, 0.86); a = Math.max(20, w * k); b = Math.max(18, d * k); x = (w - a) / 2; y = Math.max(5, (d - b) / 2); }
      part("to build " + Math.round(a) + "x" + floors, "rise", frame(x, y, a, b, 17 * floors, floors));
    }
    if (p.open) part("stall", "rise", box("lr-dw-ours", w * 0.5 - 13, d * 0.3, 26, 14, 9) + line("lr-dw-pole", P(w * 0.5 - 13, d * 0.3), P(w * 0.5 - 13, d * 0.3, 24)) + line("lr-dw-pole", P(w * 0.5 + 13, d * 0.3), P(w * 0.5 + 13, d * 0.3, 24)) + poly("lr-dw-awning", [P(w * 0.5 - 16, d * 0.3 - 5, 21), P(w * 0.5 + 16, d * 0.3 - 5, 21), P(w * 0.5 + 16, d * 0.3 + 18, 27), P(w * 0.5 - 16, d * 0.3 + 18, 27)]));

    var util = String(lot.utilities || "");
    if (/Electricity/.test(util)) part("wires", "rise", line("lr-dw-post", P(w + 4, d * 0.5), P(w + 4, d * 0.5, 46)) + line("lr-dw-post", P(w + 4, d * 0.5 - 7, 42), P(w + 4, d * 0.5 + 7, 42)) + line("lr-dw-wire", P(w + 4, d * 0.5, 42), P(w * 0.5, d * 0.5, 22)));
    if (/Internet/.test(util)) { var q = P(w + 4, d * 0.5, 56).split(","); part("signal", "fade", [4, 8, 12].map(function (r) { return '<path class="lr-dw-wave" d="M' + f1(q[0] - r) + ' ' + q[1] + 'a' + r + ' ' + r + ' 0 0 1 ' + 2 * r + ' 0"/>'; }).join("")); }
    if (/Water/.test(util)) { var t = P(w * 0.92, d * 0.08, 6).split(","); part("tap", "fade", '<circle class="lr-dw-tapring" cx="' + t[0] + '" cy="' + t[1] + '" r="9"/><path class="lr-dw-drop" d="M' + t[0] + ' ' + f1(t[1] - 5.5) + 'c2.600 3.200 3.800 4.900 3.800 6.700a3.800 3.800 0 0 1-7.600 0c0-1.800 1.200-3.500 3.800-6.700z"/>'); }

    if (road > 9) part("traffic " + lot.road, "drive", car(w * 0.72, front + (road > 30 ? 4 : 7)) + (road > 30 ? car(w * 0.12, front + 22) : ""));
    if (SIGN[lot.tenure] && o.icon) {
      var g = P(-2, d * 0.06).split(","), gx = Number(g[0]), gy = Number(g[1]);
      part("sign " + lot.tenure, "rise", '<line class="lr-dw-post" x1="' + gx + '" y1="' + gy + '" x2="' + gx + '" y2="' + f1(gy - 20) + '"/><rect class="lr-dw-board" x="' + f1(gx - 14) + '" y="' + f1(gy - 46) + '" width="28" height="28" rx="6"/><g class="lr-dw-boardicon" transform="translate(' + f1(gx - 9) + ' ' + f1(gy - 41) + ') scale(.75)">' + o.icon(SIGN[lot.tenure]) + '</g>');
    }
    if (o.idea && o.icon) {
      var e = P(w * 0.98, 2).split(","), ex = Number(e[0]), ey = Number(e[1]);
      part("idea " + o.idea, "rise", '<line class="lr-dw-post" x1="' + ex + '" y1="' + ey + '" x2="' + ex + '" y2="' + f1(ey - 16) + '"/><rect class="lr-dw-board lr-dw-shop" x="' + f1(ex - 14) + '" y="' + f1(ey - 42) + '" width="28" height="28" rx="6"/><g class="lr-dw-boardicon" transform="translate(' + f1(ex - 9) + ' ' + f1(ey - 37) + ') scale(.75)">' + o.icon(o.idea) + '</g>');
    }
    if (o.placed) {
      var tall = p.on === "unit" ? 56 : p.builds || p.on === "building" ? 48 : p.stands ? 38 : p.open ? 36 : 6, m = P(w / 2, d / 2, tall).split(",");
      part("pin", "drop", '<path class="lr-dw-pin" transform="translate(' + f1(m[0] - 11) + ' ' + f1(m[1] - 30) + ') scale(.92)" d="M12 1C5.900 1 1 5.800 1 11.700 1 19.600 12 33 12 33s11-13.400 11-21.300C23 5.800 18.100 1 12 1z"/><circle class="lr-dw-pineye" cx="' + m[0] + '" cy="' + f1(m[1] - 19) + '" r="3.700"/>');
    }
    return { svg: '<svg class="lr-draw" viewBox="44 18 312 186" aria-hidden="true" focusable="false">' + out + '</svg>', parts: parts };
  }
  return { scene: scene, shape: shape };
});
