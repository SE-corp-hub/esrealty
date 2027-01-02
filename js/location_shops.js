/* Paid Location Business Report: which shops are really there.
 *
 * The open map learns quickly that a shop opened and slowly that it closed: nearly every small shop in the
 * Philippines comes from its Facebook page, and a page stays up after the shop is gone. So a word from
 * somebody who knows the street counts for more than the map:
 *   "you"  the customer, who taps open or closed for the shops near the pin and adds the missing ones;
 *   "us"   a person of the office, who called, looked at the page or went there (kept for later orders).
 *
 * One file for every side, so the form, the quick report, the page, the PDF, the spreadsheet and the back
 * office agree. A shop is known by `id`, the first eight characters of its id on the map, which stays the
 * same from one map release to the next.
 *
 * What the count does with it (apply):
 *   a closed shop leaves the count, a missing one joins it;
 *   the usual number of similar places comes from the map too, closed shops included. When the shops here were
 *   checked and theirs were not, that number is lowered by the same share, or every spot whose shops were
 *   checked would look like a gap.
 *
 * Two kinds of business are counted differently (tools/location/loc.py):
 *   `official`  its shops come from a government licence list as well (drugstores: the FDA). A valid licence is
 *               a shop that is open, so nothing is taken off for closed ones, and "none here" is news on any map;
 *   `missed`    maps hold almost none of its shops (LPG: 4 of 198 licensed in 11 towns of Batangas), so the
 *               map cannot say there is a gap, in a town or in a city.
 *
 * And in the lighter report, sold outside the sure areas (tools/location/quick_report.js):
 *   `loose`     the map holds too few shops around the pin to compare them, so the shops of this business are
 *               shown as the map has them and held against nothing. LOOSE is the sentence that says so. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ESREALTY_LR_SHOPS = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /* Places of this map that had closed when they were looked up in the business registers of 31 cities abroad: 30%
   * on average (27% to 34%). Nobody has published the same check for the Philippines. */
  var GONE = 0.3;
  var SRC = { name: "Check of this map against the business registers of 31 cities, Mapricot", date: "2026-11" };
  var MOST = 40;          // shops one order can speak about
  var LISTED = 6;         // shops the form asks about

  function n(v) { v = Number(v); return isFinite(v) ? v : 0; }
  function nf(v) { return String(Math.round(n(v))).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function one(v) { return Math.round(v * 10) / 10; }
  function text(v, max) { return String(v == null ? "" : v).replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max); }
  function plain(v) { return String(v == null ? "" : v).toLowerCase().replace(/[^a-z0-9\u00f1]/g, ""); }

  /* ---------------- what somebody said about the shops ---------------- */
  /* [{ id, name, state }] with state "open" or "closed", and { name, state: "new", kind } for a missing one. */
  function clean(list) {
    var seen = {}, out = [];
    (Array.isArray(list) ? list : []).forEach(function (x) {
      if (!x || typeof x !== "object" || out.length >= MOST) return;
      var name = text(x.name, 60), id = /^[0-9a-f]{8}$/.test(String(x.id)) ? String(x.id) : "", key = id || "+" + plain(name);
      if (!name || seen[key]) return;
      if (x.state === "new" ? !/[a-z\u00f1]{2}/i.test(name) : !id || (x.state !== "open" && x.state !== "closed")) return;
      seen[key] = 1;
      out.push(x.state === "new" ? { name: name, state: "new", kind: text(x.kind, 40) } : { id: id, name: name, state: x.state });
    });
    return out;
  }
  function counts(list) { var c = { closed: 0, open: 0, added: 0 }; clean(list).forEach(function (x) { c[x.state === "new" ? "added" : x.state]++; }); c.all = c.closed + c.open + c.added; return c; }
  /* The same answer twice takes it back. */
  function tell(list, shop, state) {
    var had = clean(list), was = had.filter(function (x) { return x.id === shop.id; })[0], rest = had.filter(function (x) { return x.id !== shop.id; });
    return was && was.state === state ? rest : clean(rest.concat({ id: shop.id, name: shop.name, state: state }));
  }
  /* The customer's words first, then the office's, which win: they were checked. */
  function merge(you, us) {
    var by = {}, out = [];
    clean(us).forEach(function (x, i) { x.by = "us"; x.on = text((us[i] || {}).on, 10); by[x.id || "+" + plain(x.name)] = 1; out.push(x); });
    clean(you).forEach(function (x) { if (!by[x.id || "+" + plain(x.name)]) { x.by = "you"; out.push(x); } });
    return out;
  }

  /* ---------------- the count ---------------- */
  /* What `told` says about one shop of a list: by its id, or by its name when the map gave it a new id and
   * only one shop of the list has that name. */
  function wordOn(shop, told, list) {
    var hit = told.filter(function (t) { return t.id && t.id === shop.id; })[0]; if (hit) return hit;
    var name = plain(shop.name); if (!name || list.filter(function (x) { return plain(x.name) === name; }).length > 1) return null;
    return told.filter(function (t) { return t.id && t.state !== "new" && plain(t.name) === name && !list.some(function (x) { return x.id === t.id; }); })[0] || null;
  }
  /* Counts one business of the calculator's record again with what is known of its shops. `told` is merge()'s
   * list. The map's own count stays in `on_map`, so this can run twice without counting twice. */
  function apply(b, told) {
    var map = b.map_says || (b.map_says = { here: n(b.here), usual: n(b.usual), low: n(b.usual_low), high: n(b.usual_high), fewer: b.peers_with_fewer_pct, more: b.peers_with_more_pct, rivals: (b.rivals || []).slice(), dots: b.dots, near: [b.nearest, b.nearest_km, b.nearest_at] });
    told = told || [];
    var gone = [], rivals = [], sure = 0;
    map.rivals.forEach(function (x) {
      var w = wordOn(x, told, map.rivals), y = Object.assign({}, x); delete y.ok; delete y.on;
      if (w && w.state === "closed") { gone.push(Object.assign({ name: x.name, km: x.km, by: w.by || "you" }, x.id ? { id: x.id } : {}, x.at ? { at: x.at } : {}, w.on ? { on: w.on } : {})); return; }
      if (w && w.state === "open") { sure++; y.ok = w.by || "you"; if (w.on) y.on = w.on; }
      rivals.push(y);
    });
    var extra = told.filter(function (t) { return t.state === "new" && t.kind === b.name; }).map(function (t) { return { name: t.name, by: t.by || "you" }; });
    // The nearest one can stand outside the distance; it is on the list but not in the count.
    var inside = function (x) { return n(x.km) <= n(b.radius_km) + 0.0001; }, out = gone.filter(inside).length, share = map.here > 0 ? Math.min(1, (out + sure) / map.here) : 0, f = b.official ? 1 : 1 - GONE * share;
    b.here = Math.max(0, map.here - out) + extra.length;
    b.usual = one(map.usual * f); b.usual_low = Math.round(map.low * f); b.usual_high = Math.round(map.high * f);
    if (b.more_at && f < 1 || b.more_at && b.here !== map.here) {
      var at = String(b.more_at).split(" ").map(Number), k = Math.round(b.here / f);
      b.peers_with_more_pct = at[Math.min(k, at.length - 1)]; b.peers_with_fewer_pct = k > 0 ? 100 - at[Math.min(k - 1, at.length - 1)] : 0;
    } else if (map.more != null) { b.peers_with_more_pct = map.more; b.peers_with_fewer_pct = map.fewer; }
    b.rivals = rivals;
    if (map.dots != null) { var off = gone.map(function (x) { return x.at; }); b.dots = String(map.dots).split(" ").filter(function (d) { return d && off.indexOf(d) === -1; }).join(" "); }
    // The nearest one, when it closed, is the next on the list; past the end of the list it is not known.
    var by = map.near, shut = gone.some(function (x) { return x.name === map.near[0] && x.km === map.near[1]; });
    if (shut) by = rivals.length ? [rivals[0].name, rivals[0].km, rivals[0].at] : ["", null, null];
    b.nearest = by[0]; b.nearest_km = by[1]; if (by[2]) b.nearest_at = by[2]; else delete b.nearest_at;
    ["on_map", "gone", "extra", "sure", "may_close"].forEach(function (k) { delete b[k]; });
    if (gone.length || extra.length || sure) { b.on_map = map.here; if (gone.length) b.gone = gone.slice(0, 12); if (extra.length) b.extra = extra.slice(0, 12); if (sure) b.sure = sure; }
    var may = b.official ? 0 : Math.round(GONE * Math.max(0, map.here - out - sure)); if (may) b.may_close = may;
    return b;
  }

  /* ---------------- how full the map is ---------------- */
  /* Small towns are badly mapped, and so are the places like them, so "none here, and one is usual" says little
   * there. Every town centre has a pharmacy, a bakery, a hardware store, a grocery, an eatery, a salon, a water station,
   * a repair shop, a pawnshop or lender and a laundry. Looking for those ten in 33 town centres of Batangas (December
   * 2026 map), the map lacked 74 of 330: nearly all where it holds fewer than ENOUGH places of any kind within 1 km,
   * and only 3 in the 16 centres above it. Below ENOUGH the map is called thin, and a business with none on it is `unsure`,
   * never a gap: it counts for half at most, and for less the emptier the map is. */
  var ENOUGH = 175;
  function mapped(r) { var v = ((r && r.coverage) || {}).places_1km; return v == null ? null : n(v); }
  function thin(r) { var v = mapped(r); return v != null && v < ENOUGH; }
  function filled(r) { return thin(r) ? 0.5 * Math.max(0, mapped(r)) / ENOUGH : 1; }
  /* None on a thin map, and nobody has looked: a shop that somebody added or marked closed is a look. Sari-sari
   * stores have their own likely number, and a kind that similar places rarely have is told as rare. */
  function unsure(b) { return !!(b && b.unsure) && !n(b.here) && !(b.gone || []).length && b.likely == null; }
  function mark(r, list) { var is = thin(r); (list || []).forEach(function (b) { if ((b.missed || is && !b.official) && !n(b.here) && !(b.gone || []).length && b.likely == null) b.unsure = true; else delete b.unsure; }); return is; }
  /* How much "few on the map" counts for one business: nothing where maps miss the kind, less on a thin map when none is on it. */
  function counts_for(r, b) { return b && b.missed ? 0 : unsure(b) ? filled(r) : 1; }

  /* ---------------- the words ---------------- */
  /* How the count of one business reads in a sentence: from the map as it is, or with the corrections in it. */
  function shows(b, far, tail) {
    var gone = (b.gone || []).length, extra = (b.extra || []).length, how = gone && extra ? "with closed ones left out and missing ones added" : gone ? "with closed ones left out" : extra ? "with missing ones added" : "";
    if (unsure(b)) return "None is on our map within " + far + (b.missed ? ", but maps miss most shops of this kind" : ", but it misses shops here") + (tail || "");
    if (!n(b.here)) return (!gone ? (b.official ? "None is licensed or on the map within " : "None is on the map within ") + far : gone === 1 ? "The only one on the map within " + far + " has closed" : "All " + gone + " on the map within " + far + " have closed") + (tail || "");
    return (how ? "We count " : b.official ? "Licence records and the map show " : "The map shows ") + nf(b.here) + " within " + far + (how ? ", " + how : "") + (tail || "");
  }
  function names(list) { var t = list.map(function (x) { return x.name; }); return t.length < 2 ? t.join("") : t.slice(0, -1).join(", ") + " and " + t[t.length - 1]; }
  function whose(list) { var us = list.some(function (x) { return x.by === "us"; }), you = list.some(function (x) { return x.by !== "us"; }); return us && you ? "you or our office" : us ? "our office" : "you"; }
  /* What the reader should know about the shops of one business, a sentence each. In a list of businesses the
     advice (SLOW) stands once, above them or with the first, and the others are `short`. */
  var SLOW = "Maps are slow to drop a closed shop, so count on foot.", MISS = "Maps miss most shops of this kind, so count on foot.";
  var LOOSE = "Shops are not compared in this lighter report, so count on foot.";
  /* What the map holds of a business whose shops are not compared (`loose`). */
  function loose(b, far) { return (n(b.here) ? "Our map shows " + nf(b.here) : "Our map shows none") + " within " + far + ". " + LOOSE; }
  function lines(b, short) {
    var out = [], gone = b.gone || [], extra = b.extra || [], may = n(b.may_close), left = n(b.on_map != null ? b.on_map - gone.length : b.here) - n(b.sure);
    if (gone.length) out.push("Not counted, because " + whose(gone) + " said " + (gone.length === 1 ? "it has closed: " : "they have closed: ") + names(gone) + ".");
    if (extra.length) out.push("Counted, because " + whose(extra) + " added " + (extra.length === 1 ? "it: " : "them: ") + names(extra) + ".");
    if (b.official && (n(b.here) || gone.length)) out.push("Counted from " + text(b.official, 120) + ", and our map.");
    if (b.missed && n(b.here)) out.push(MISS);
    if (may && !b.likely) out.push("About " + may + " of " + (gone.length || n(b.sure) ? "the other " : "these ") + left + " may have closed" + (gone.length ? " too" : "") + "." + (short ? "" : " " + SLOW));
    return out;
  }
  function tag(x) { return x.ok === "us" ? "open, checked" + (x.on ? " " + x.on : "") : x.ok ? "open, you said" : ""; }

  /* ---------------- the shops near a pin, for the form ---------------- */
  /* The files of tools/location/snapshot.py: one for each 0.05 degree, named by its south-west corner. */
  function files(lat, lon, index) {
    var c = n(index && index.cut) || 0.05, reach = 0.01, out = [], have = (index && index.files) || [];
    [lat - reach, lat + reach].forEach(function (a) { [lon - reach, lon + reach].forEach(function (o) {
      var f = (Math.floor(a / c + 1e-9) * c).toFixed(2) + "_" + (Math.floor(o / c + 1e-9) * c).toFixed(2);
      if (out.indexOf(f) === -1 && have.indexOf(f) !== -1) out.push(f);
    }); });
    return out;
  }
  /* The nearest shops: those of the kinds asked for, inside the distance each counts, or any shop within 400 m.
   * `rows` is [id, name, latitude, longitude, kinds] and `index.kinds` is [name, km]. */
  function near(rows, index, lat, lon, keys) {
    var k = Math.cos(lat * Math.PI / 180), kinds = (index && index.kinds) || [], want = (keys || []).filter(Boolean);
    return (rows || []).map(function (x) {
      var m = Math.round(Math.hypot((x[2] - lat) * 111, (x[3] - lon) * 111 * k) * 1000), of = x[4].map(function (i) { return (kinds[i] || [])[0]; });
      var hit = want.filter(function (w) { return of.indexOf(w) !== -1 && m <= 1000 * n((kinds.filter(function (z) { return z[0] === w; })[0] || [])[1]); })[0];
      return { id: x[0], name: x[1], m: m, kind: want.length ? hit || "" : of[0] || "" };
    }).filter(function (x) { return x.kind && (want.length || x.m <= 400); }).sort(function (a, b) { return a.m - b.m; });
  }

  return { GONE: GONE, SRC: SRC, SLOW: SLOW, MISS: MISS, LOOSE: LOOSE, loose: loose, ENOUGH: ENOUGH, filled: filled, thin: thin, unsure: unsure, mark: mark, countsFor: counts_for, LISTED: LISTED, clean: clean, counts: counts, tell: tell, merge: merge, wordOn: wordOn, apply: apply, shows: shows, lines: lines, tag: tag, files: files, near: near, names: names };
});
