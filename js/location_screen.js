/* Paid Location Business Report: every answer looked at BEFORE the customer pays.
 *
 * check() reads the whole form and answers one line for each thing that was looked at:
 *   stop  the report cannot be made with this answer, so the pay button stays shut;
 *   warn  the report can be made, but it would say less or cost the customer a surprise: they tick once;
 *   ok    fine;
 *   tip   something they can still add.
 * Each line names the step that puts it right. A wrong answer found here costs one tap; found after payment it
 * costs a refund. The server repeats the checks that need no map (report-order/logic.ts, validateOrder).
 *
 * The page translates `say` with its `vars`, so every sentence here is one of the page's own (FIL). */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./location_place.js"), require("./location_land.js"), require("./location_idea.js"), require("./location_money.js"), require("./location_shops.js"));
  else root.ESREALTY_LR_SCREEN = factory(root.ESREALTY_LR_PLACE, root.ESREALTY_LR_LAND, root.ESREALTY_LR_IDEA, root.ESREALTY_LR_MONEY, root.ESREALTY_LR_SHOPS);
})(typeof self !== "undefined" ? self : this, function (PLACE, LAND, IDEA, MONEY, SHOPS) {
  "use strict";

  /* Pesos a month for each square metre: outside this a zero is missing or a year's rent was typed. Stalls in
   * Metro Manila malls ask the most, open land in the provinces the least. Our own wide limits. */
  var RENT = [5, 8000], PRICE = [50, 800000];
  var BUDGET_STEP = 0.9;       // a budget this near to the lowest published cost is let through
  var SAME_SPOT = 60, SAME_DAYS = 60;

  function n(v) { v = Number(v); return isFinite(v) ? v : 0; }
  function nf(v) { return String(Math.round(n(v))).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function metres(a, b) { return Math.hypot((a.lat - b.lat) * 111000, (a.lon - b.lon) * 111000 * Math.cos(a.lat * Math.PI / 180)); }

  /* ---------------- how to reach the customer ---------------- */
  var MAIL = ["gmail.com", "yahoo.com", "yahoo.com.ph", "outlook.com", "hotmail.com", "icloud.com", "live.com"];
  // Real names that look like a slip of the ones above.
  var REAL = MAIL.concat(["ymail.com", "mail.com", "email.com", "aol.com", "msn.com", "me.com", "gmx.com", "proton.me", "protonmail.com", "googlemail.com", "rocketmail.com", "yahoo.co.uk", "hotmail.co.uk", "live.com.ph", "outlook.ph"]);
  function apart(a, b) {
    var row = []; for (var j = 0; j <= b.length; j++) row[j] = j;
    for (var i = 1; i <= a.length; i++) { var was = row[0]; row[0] = i; for (j = 1; j <= b.length; j++) { var up = row[j]; row[j] = Math.min(up + 1, row[j - 1] + 1, was + (a[i - 1] === b[j - 1] ? 0 : 1)); was = up; } }
    return row[b.length];
  }
  /* The address the customer most likely meant, or "" when theirs looks right: "ana@gmial.com" gives "ana@gmail.com". */
  function mailMeant(email) {
    var m = /^([^\s@]+)@([^\s@]+)$/.exec(String(email || "").trim().toLowerCase()); if (!m || REAL.indexOf(m[2]) !== -1) return "";
    var best = MAIL.map(function (d) { return [apart(m[2], d), d]; }).sort(function (a, b) { return a[0] - b[0]; })[0];
    return best[0] <= 2 ? m[1] + "@" + best[1] : "";
  }
  /* A Philippine mobile number (0917 123 4567, 917..., +63 917...) or a foreign one written with its + sign. */
  function phoneOk(text) {
    var t = String(text || "").trim(), d = t.replace(/\D/g, "");
    if (/^(\d)\1+$/.test(d)) return false;
    if (/^(63|0)?9\d{9}$/.test(d)) return true;
    return t[0] === "+" && d.slice(0, 2) !== "63" && d.length >= 8 && d.length <= 15;
  }

  /* ---------------- how full the map is ---------------- */
  /* data/location-snapshot/cover.png (tools/location/cover.py): one dot for each 0.01 degree, north at the top. */
  function dot(lat, lon, c) { var x = Math.floor((lon - c.lon0) / c.step + 1e-9), y = c.rows - 1 - Math.floor((lat - c.lat0) / c.step + 1e-9); return x >= 0 && y >= 0 && x < c.cols && y < c.rows ? { x: x, y: y } : null; }
  /* The picture shows grey steps for its four answers. */
  function level(rgb) { return [[255, 0], [225, 1], [190, 2], [60, 3]].sort(function (a, b) { return Math.abs(rgb[0] - a[0]) - Math.abs(rgb[0] - b[0]); })[0][1]; }

  /* ---------------- the checks ---------------- */
  /* `env`: cover (0 to 3, null when not known), shops (how many the form listed), past (earlier orders of this
   * phone: paid, lat, lon, idea, at), now (milliseconds). */
  function check(form, env) {
    form = form || {}; env = env || {};
    var out = [], lot = form.lot || {}, p = PLACE.of(lot), place = form.place || {}, add = function (k, level, step, say, vars) { out.push({ k: k, level: level, step: step, say: say, vars: vars || {} }); };
    var idea = form.mode === "idea", list = idea && IDEA ? (form.ideas || []).filter(Boolean).map(function (t) { return { text: t, k: IDEA.classify(t) }; }) : [];

    if (form.lat == null || form.lon == null) add("pin", "stop", 1, "There is no pin yet.");
    else if (place.water) add("pin", "stop", 1, "The pin is in the water. Move it onto land.");
    else if (/^(search|list)$/.test(form.pinBy || "")) add("pin", "warn", 1, "The pin is where the search put it, often the middle of the barangay. Move it to your exact lot.");
    else add("pin", "ok", 1, "The pin is on the spot you chose.");

    if (form.way && form.way.level !== "ok") add("road", "warn", 1, "No road is near this pin on the map.");
    else if (form.way) add("road", "ok", 1, "A road is near the pin.");

    if (env.cover === 0) add("map", "warn", 1, "Almost nobody lives near this pin. A shop here would have few customers.");
    else if (env.cover === 1) add("map", "warn", 1, "Little is on the map here, so the report may say less. If it is too little, you get your money back.");
    else if (env.cover) add("map", "ok", 1, env.cover === 3 ? "The map is full here." : "The map is fairly full here.");

    if (!p.told) add("place", "stop", 2, "Tell us about the place first."); else add("place", "ok", 2, "We know what kind of place it is.");
    var room = LAND.roomOf(lot), typed = p.inside ? lot.floor : lot.sqm, exact = room && room.exact;
    if (typed && !LAND.readSize(typed)) add("size", "stop", 3, "We cannot read the size. Write it like 350 or 2 hectares.");
    else if (!room) add("size", "warn", 3, "You gave no size, so the report cannot leave out what is too big for it.");
    else add("size", "ok", 3, "We know the size.");
    // One figure against another: a slip in either shows.
    var rent = p.tenure === "rent" ? MONEY.amount(lot.rent) : 0, price = p.tenure === "buy" ? MONEY.amount(lot.price) : 0, land = LAND.sizeOf(lot), over = function (sum, size, lim) { return !size || !sum ? 0 : sum / size.lo < lim[0] ? -1 : sum / size.hi > lim[1] ? 1 : 0; };
    var r = over(rent, room, RENT), q = over(price, p.unit ? room : land, PRICE);
    if (r) add("rent", "warn", 2, r < 0 ? "The rent looks too low for this size. Is it for one month?" : "The rent looks too high for this size. Is it for one month?");
    if (q) add("price", "warn", 2, q < 0 ? "The asking price looks too low for this size. Is a zero missing?" : "The asking price looks too high for this size. Check the zeros.");
    var front = LAND.readFront ? LAND.readFront(lot.frontage) : 0;
    if (front && land && !p.unit && front > land.hi / 2) add("front", "warn", 3, "The road front is too long for this lot size. Check both.");

    if (idea && !(form.ideas || []).filter(Boolean).length) add("idea", "stop", 4, "Tell us the business idea to check.");
    list.forEach(function (x, i) {
      var key = i ? "idea2" : "idea", f = x.k.type === "business" ? LAND.fits(x.k.key, lot) : null;
      if (x.k.type === "other") add(key, "stop", 4, "\u201c{idea}\u201d is not a business we can test.", { idea: x.text });
      else if (x.k.type === "unknown") add(key, "warn", 4, "We have no figures for \u201c{idea}\u201d yet. A person will look at it, and the report still ranks other businesses.", { idea: x.text });
      else if (f.level === 0) add(key, "warn", 4, "\u201c{idea}\u201d does not fit this place. The report will say so and rank the ones that fit.", { idea: x.text });
      else add(key, "ok", 4, "We can test \u201c{idea}\u201d.", { idea: x.text });
    });
    var first = list[0] && list[0].k.type === "business" ? list[0] : null, budget = MONEY.budget(lot.budget);
    if (first && budget && budget.high) {
      var low = MONEY.start(first.k.key).reduce(function (t, o) { return Math.min(t, o.low); }, Infinity);
      if (isFinite(low) && budget.high < low * BUDGET_STEP) add("budget", "warn", 4, "Your budget is below the lowest published cost for \u201c{idea}\u201d, about \u20b1{low}.", { idea: first.text, low: nf(low) });
      else if (isFinite(low)) add("budget", "ok", 4, "Your budget can open a small one.");
    }

    var c = SHOPS.counts(form.shops);
    if (c.all) add("shops", "ok", 5, "You told us about {n} of the shops nearby.", { n: c.all }); else if (env.shops) add("shops", "tip", 5, "You can still tell us which shops near the pin have closed.");

    var now = env.now || 0, twice = form.lat == null ? null : (env.past || []).filter(function (o) { return o.paid && o.lat != null && metres(o, form) <= SAME_SPOT && now - n(o.at) < SAME_DAYS * 864e5 && String(o.idea || "") === String((list[0] || {}).text || "").toLowerCase(); })[0];
    if (twice) add("twice", "warn", 0, "You already ordered this report for this spot. See \u201cOrders on this phone\u201d first.");
    return out;
  }
  /* What the pay step needs to know: may it open, and which notes must be ticked. The tick counts for these notes
   * only, so a new one asks again. */
  function sum(rows) {
    var of = function (l) { return rows.filter(function (x) { return x.level === l; }); }, w = of("warn");
    return { stop: of("stop"), warn: w, ok: of("ok"), tip: of("tip"), key: w.map(function (x) { return x.k; }).sort().join(" ") };
  }

  return { check: check, sum: sum, mailMeant: mailMeant, phoneOk: phoneOk, dot: dot, level: level, RENT: RENT, PRICE: PRICE };
});
