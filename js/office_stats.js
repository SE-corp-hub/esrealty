/* The numbers behind the charts of the back office (Today, Results, 2026-12-30).
 *
 * Sums only: which months and days count, what the same days before were, and what belongs to which
 * town. js/app.js passes plain rows in ({ on: "2026-12-30", value }) and js/office_charts.js draws
 * what comes out. A row without a readable date is left out of the months and counted in `undated`,
 * so a chart can say what it does not show.
 *
 * UMD: the browser gets window.ESREALTY_STATS, Node gets the same object for the test. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ESREALTY_STATS = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  function two(n) { return String(n).padStart(2, "0"); }
  function parts(day) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(day || "")); return m && +m[2] >= 1 && +m[2] <= 12 ? [+m[1], +m[2], +m[3]] : null; }
  function daysIn(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
  function shift(y, m, by) { var n = y * 12 + (m - 1) + by; return [Math.floor(n / 12), n % 12 + 1]; }

  /* The last n months, the current one last. */
  function months(today, n) {
    var p = parts(today), out = [];
    for (var i = n - 1; i >= 0; i--) {
      var s = shift(p[0], p[1], -i);
      out.push({ key: s[0] + "-" + two(s[1]), label: MONTHS[s[1] - 1].slice(0, 3), long: MONTHS[s[1] - 1] + " " + s[0], now: i === 0 });
    }
    return out;
  }

  /* What a choice of time means. The time before is as long and stops at the same day, so a month that has
   * just begun is not set against a whole one. */
  var SPANS = [["month", "This month", 1, "this month", "on the same days last month"], ["quarter", "3 months", 3, "in the last 3 months", "in the 3 months before"], ["year", "12 months", 12, "in the last 12 months", "in the 12 months before"]];
  function span(kind, today) {
    var s = SPANS.filter(function (x) { return x[0] === kind; })[0] || SPANS[0], p = parts(today), a = shift(p[0], p[1], 1 - s[2]), b = shift(a[0], a[1], -s[2]), e = shift(p[0], p[1], -s[2]);
    return { id: s[0], label: s[1], words: s[3], before: s[4], months: s[2],
      from: a[0] + "-" + two(a[1]) + "-01", to: String(today).slice(0, 10),
      wasFrom: b[0] + "-" + two(b[1]) + "-01", wasTo: e[0] + "-" + two(e[1]) + "-" + two(Math.min(p[2], daysIn(e[0], e[1]))) };
  }

  function val(r) { var n = r.value === undefined ? 1 : Number(r.value); return isFinite(n) ? n : 0; }
  function sum(rows) { return (rows || []).reduce(function (a, r) { return a + val(r); }, 0); }
  function within(rows, from, to) { return (rows || []).filter(function (r) { var d = String(r.on || "").slice(0, 10); return parts(d) && d >= from && d <= to; }); }

  /* One value for each of the months. */
  function monthly(rows, list) {
    var at = {}; list.forEach(function (m, i) { at[m.key] = i; });
    var out = list.map(function () { return 0; });
    (rows || []).forEach(function (r) { var i = at[String(r.on || "").slice(0, 7)]; if (i !== undefined) out[i] += val(r); });
    return out;
  }
  function undated(rows) { return (rows || []).filter(function (r) { return !parts(r.on); }).length; }

  /* A figure for a time, what it was before, and the words for the difference. */
  function figure(rows, sp, say) {
    var now = sum(within(rows, sp.from, sp.to)), was = sum(within(rows, sp.wasFrom, sp.wasTo));
    return { now: now, was: was, trend: !was ? "" : now > was ? "up" : now < was ? "down" : "same", words: against(now, was, sp, say) };
  }
  function against(now, was, sp, say) {
    say = say || String;
    if (!was) return "None " + sp.before + (now ? "" : " either");
    if (now === was) return "As much as " + sp.before;
    return say(Math.abs(now - was)) + (now > was ? " more than " : " less than ") + sp.before;
  }

  /* Rows of the same name added up, the largest first. What is past `cap` becomes one row. */
  function ranked(rows, nameOf, cap, rest) {
    var by = {}, order = [];
    (rows || []).forEach(function (r) { var k = String(nameOf(r) || "").trim() || "Not written"; if (!by[k]) { by[k] = { name: k, value: 0, n: 0 }; order.push(by[k]); } by[k].value += val(r); by[k].n++; });
    order.sort(function (a, b) { return b.value - a.value || b.n - a.n || a.name.localeCompare(b.name); });
    if (cap && order.length > cap) {
      var tail = order.slice(cap - 1);
      order = order.slice(0, cap - 1).concat({ name: tail.length + " " + (rest || "others"), value: tail.reduce(function (a, x) { return a + x.value; }, 0), n: tail.reduce(function (a, x) { return a + x.n; }, 0), rest: true });
    }
    return order;
  }

  /* ---- towns ---- */
  function plain(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\bsto\b\.?/g, "santo").replace(/\bsta\b\.?/g, "santa").replace(/mataas na kahoy/g, "mataasnakahoy").replace(/[^a-z0-9]+/g, " ").trim(); }
  /* place: { city, province, text }. towns: [{ name, slug }]. The town a record is in, "" when it is somewhere else, or null
   * when nothing is written. "Batangas" alone is the province, and San Jose or San Juan of another province is not ours. */
  function townOf(place, towns) {
    var city = plain(place.city), prov = plain(place.province), text = plain(place.text), hay = city || text;
    if (!hay) return null;
    if (prov && prov.indexOf("batangas") < 0) return "";
    var hit = "", size = 0;
    (towns || []).forEach(function (t) {
      var full = plain(t.name), short = full.replace(/ city$/, "");
      [full].concat(short !== full && short !== "batangas" ? [short] : []).forEach(function (w) {
        if (w.length <= size || (" " + hay + " ").indexOf(" " + w + " ") < 0) return;
        // A saint's name or a common word in free text needs the province beside it.
        if (!city && !prov && /^(san |santo |santa |rosario$|taal$|lian$|tuy$)/.test(w) && (" " + hay + " ").indexOf(" batangas ") < 0) return;
        hit = t.slug; size = w.length;
      });
    });
    if (hit) return hit;
    return city === "batangas" ? "batangas-city" : city || / (cavite|laguna|quezon|manila|makati|taguig|pasig|rizal|cebu|davao|bulacan|pampanga|antipolo|bgc) /.test(" " + text + " ") ? "" : null;
  }
  /* rows with .town as townOf gives it. */
  function byTown(rows) {
    var out = { at: {}, elsewhere: 0, unknown: 0, total: 0 };
    (rows || []).forEach(function (r) { var v = val(r); out.total += v; if (r.town) out.at[r.town] = (out.at[r.town] || 0) + v; else if (r.town === "") out.elsewhere += v; else out.unknown += v; });
    return out;
  }

  /* ---- words and scales ---- */
  function short(n) {
    var a = Math.abs(n), s = n < 0 ? "-" : "", one = function (x) { return String(Math.round(x * 10) / 10); };
    if (a >= 1e9) return s + one(a / 1e9) + "B";
    if (a >= 999500) return s + (a >= 1e8 ? Math.round(a / 1e6) : one(a / 1e6)) + "M";
    if (a >= 1000) return s + (a >= 1e5 ? Math.round(a / 1e3) : one(a / 1e3)) + "k";
    return s + String(Math.round(a * 100) / 100);
  }
  /* The lines of a chart: at most four round steps that hold the largest value. whole: a count, so no half steps. */
  function ticks(max, whole) {
    if (!(max > 0)) return [0, 1];
    var raw = max / 3, pow = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10)), step = [1, 2, 2.5, 5, 10].map(function (x) { return x * pow; }).filter(function (x) { return x >= raw - 1e-9; })[0];
    if (whole) step = Math.max(1, Math.ceil(step));
    var out = [0]; while (out[out.length - 1] < max - 1e-9) out.push(Math.round((out[out.length - 1] + step) * 1e6) / 1e6);
    return out;
  }

  return { SPANS: SPANS, months: months, span: span, sum: sum, within: within, monthly: monthly, undated: undated, figure: figure, against: against, ranked: ranked, townOf: townOf, byTown: byTown, short: short, ticks: ticks };
});
