/* Paid Location Business Report: the areas a customer can choose.
 *
 * data/location-snapshot/sure.json (made by tools/location/sure.py with every monthly map) lists the barangays where
 * the automatic report comes out "fairly sure", the best grade it gives before a person has checked it, and the
 * dots of about 280 m in them where that holds. The drop-downs and the map of step 1 read it here. The server asks the
 * same before it takes an order (sureAt in report-order/logic.ts); a test compares the two. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ESREALTY_LR_SURE = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var WIDE = 1e5; // a row and a column as one number

  function dot(d, lat, lon) { return [Math.floor((lat - d.lat0) / d.step + 1e-9), Math.floor((lon - d.lon0) / d.step + 1e-9)]; }
  /* The file, ready to be asked. A town is [province, town, barangays], a barangay [name, lat, lon, runs], and the
   * runs are row, first column and length, one after the other. */
  function open(d) {
    var a = { d: d, by: new Map(), n: 0, provinces: [] };
    d.towns.forEach(function (t) {
      if (a.provinces.indexOf(t[0]) === -1) a.provinces.push(t[0]);
      t[2].forEach(function (b) { a.n++; for (var i = 0; i < b[3].length; i += 3) for (var c = 0; c < b[3][i + 2]; c++) { var k = b[3][i] * WIDE + b[3][i + 1] + c; if (!a.by.has(k)) a.by.set(k, [t, b]); } });
    });
    return a;
  }
  function has(a, row, col) { return a.by.has(row * WIDE + col); }
  function towns(a, province) { return a.d.towns.filter(function (t) { return t[0] === province; }).map(function (t) { return t[1]; }); }
  function barangays(a, province, town) { var t = a.d.towns.filter(function (x) { return x[0] === province && x[1] === town; })[0]; return t ? t[2] : []; }
  function find(a, p) { return p && p.barangay ? barangays(a, p.province, p.town).filter(function (b) { return b[0] === p.barangay; })[0] : null; }
  /* The place a pin stands in, or null where we are not sure. `chosen` is what the customer picked: it stays while
   * the pin is in that barangay or one dot from it, since the dots know its border only roughly. */
  function at(a, lat, lon, chosen) {
    var p = dot(a.d, lat, lon), hit = a.by.get(p[0] * WIDE + p[1]); if (!hit) return null;
    var mine = find(a, chosen), r = mine ? mine[3] : [];
    for (var i = 0; i < r.length; i += 3) if (Math.abs(r[i] - p[0]) <= 1 && p[1] >= r[i + 1] - 1 && p[1] <= r[i + 1] + r[i + 2]) return { barangay: mine[0], town: chosen.town, province: chosen.province };
    return { barangay: hit[1][0], town: hit[0][1], province: hit[0][0] };
  }

  /* The dots of one square of the map (256 px at zoom `z`) that are not covered, as rectangles x, y, w, h: the page lays
   * grey over them. Neighbours in a row are one rectangle. */
  function grey(a, z, tx, ty) {
    var d = a.d, n = 256 * Math.pow(2, z), out = [], X = function (lon) { return Math.round((lon + 180) / 360 * n) - tx * 256; };
    var Y = function (lat) { var s = Math.sin(lat * Math.PI / 180); return Math.round((0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n) - ty * 256; };
    var lonOf = function (x) { return x / n * 360 - 180; }, latOf = function (y) { return Math.atan(Math.sinh(Math.PI * (1 - 2 * y / n))) * 180 / Math.PI; };
    var low = dot(d, latOf((ty + 1) * 256), lonOf(tx * 256)), high = dot(d, latOf(ty * 256), lonOf((tx + 1) * 256));
    for (var i = low[0]; i <= high[0]; i++) for (var j = low[1]; j <= high[1]; j++) {
      if (has(a, i, j)) continue;
      var from = j; while (j < high[1] && !has(a, i, j + 1)) j++;
      var x = X(d.lon0 + from * d.step), y = Y(d.lat0 + (i + 1) * d.step); out.push([x, y, X(d.lon0 + (j + 1) * d.step) - x, Y(d.lat0 + i * d.step) - y]);
    }
    return out;
  }

  return { open: open, has: has, towns: towns, barangays: barangays, at: at, grey: grey };
});
