/* Paid Location Business Report: finding a barangay by typing it.
 *
 * A shortcut beside the three lists of the form's first step, never a free text: it only offers what is on them. While
 * the lighter report is sold the names come from data/location-snapshot/find.json (made with the lists by
 * tools/location/sure.py), read when the box is first used; else from the areas of js/location_sure.js.
 *
 * open(provinces) takes [[province, [[town, "barangay|barangay"]]]]. search(a, text) gives the best few, each
 * { province, town, barangay }, a town itself without a barangay. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ESREALTY_LR_FIND = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var ROMAN = { i: "1", ii: "2", iii: "3", iv: "4", v: "5", vi: "6", vii: "7", viii: "8", ix: "9", x: "10", xi: "11", xii: "12" };
  var SHORT = { sto: "santo", sta: "santa", sn: "san", brgy: "barangay", bgy: "barangay", pob: "poblacion", gen: "general", mt: "mount" };
  /* "Sto. Niño, Brgy. IV" and "santo nino 4" become the same words. */
  function words(text) {
    return String(text == null ? "" : text).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[^a-z0-9]+/).filter(Boolean).map(function (w) { return SHORT[w] || ROMAN[w] || w; });
  }
  function plain(list) { return list.filter(function (w) { return w !== "barangay" && w !== "city" && w !== "of"; }); }
  function open(provinces) {
    var rows = [];
    provinces.forEach(function (p) {
      var pw = words(p[0]);
      p[1].forEach(function (t) {
        var tw = words(t[0]); rows.push({ province: p[0], town: t[0], barangay: "", name: tw, rest: pw });
        String(t[1]).split("|").forEach(function (b) { if (b) rows.push({ province: p[0], town: t[0], barangay: b, name: words(b), rest: tw.concat(pw) }); });
      });
    });
    return rows;
  }
  /* Every word typed must start a word of the place. The name itself counts first, then a whole word, then a town
   * before the barangays that share its name. */
  function search(rows, text, most) {
    var got = look(rows, words(text), most);
    return got.length ? got : look(rows, words(text).filter(function (w) { return w !== "poblacion"; }), most); // many lists leave that word out
  }
  function look(rows, typed, most) {
    var q = plain(typed), hits = []; if (!q.length) q = typed; if (!q.length || q.join("").length < 2) return [];
    rows.forEach(function (r, at) {
      var score = 0, own = 0;
      for (var i = 0; i < q.length; i++) {
        var best = 0; r.name.forEach(function (w, k) { var s = w === q[i] ? 6 : w.indexOf(q[i]) === 0 ? 4 : 0; if (s && k === i) s += 2; if (s > best) best = s; });
        if (best) own++; else r.rest.forEach(function (w) { var s = w === q[i] ? 3 : w.indexOf(q[i]) === 0 ? 2 : 0; if (s > best) best = s; });
        if (!best) return; score += best;
      }
      if (!own) return; // a town by its own name, a barangay by its own name: not every barangay of the town
      if (r.name.length === own) score += 3; if (!r.barangay) score += 2;
      hits.push([score, at, r]);
    });
    // Two places of the same name: the one in Batangas first, where most customers are.
    hits.sort(function (a, b) { return b[0] - a[0] || (b[2].province === "Batangas") - (a[2].province === "Batangas") || a[1] - b[1]; });
    return hits.slice(0, most || 7).map(function (h) { return { province: h[2].province, town: h[2].town, barangay: h[2].barangay }; });
  }
  return { open: open, search: search, words: words };
});
