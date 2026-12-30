/* The charts of the back office (Today, Results, Commission, Rentals; 2026-12-30).
 *
 * Drawn in HTML so the words keep their size on a phone; only the small lines and the map are SVG.
 * One look for all: a title that says what was found, thin marks, one axis, no more than two colours
 * for two things, and "Show the numbers" under every chart with the same figures as a table. Pointing
 * at a mark or moving to it with the keyboard shows its value (tip). Sums come from js/office_stats.js,
 * styles from css/office_board.css.
 *
 * UMD: the browser gets window.ESREALTY_CHARTS, Node gets the same object for the test. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./office_stats.js"), require("./batangas_map_data.js"));
  else root.ESREALTY_CHARTS = factory(root.ESREALTY_STATS, root.ESREALTY_MAP_DATA);
})(typeof self !== "undefined" ? self : this, function (S, MAP) {
  "use strict";

  /* What a tip holds: a title and lines of name and value, in one attribute. It is written with textContent. */
  function tipText(title, lines) { return [title].concat((lines || []).map(function (l) { return l.join("\t"); })).join("\n"); }
  function pct(v, max) { return max > 0 ? Math.max(0, Math.min(100, Math.round(v / max * 1000) / 10)) : 0; }
  function townName(t) { return String(t.name).toLowerCase().replace(/(^|[ .])([a-z])/g, function (m, a, b) { return a + b.toUpperCase(); }).replace("Na Kahoy", "na Kahoy").replace(/^Lipa City$/, "Lipa").replace(/^(Tanauan|Sto\. Tomas) City$/, "$1"); }

  function painter(h) {
    var esc = h.esc;
    function table(heads, rows) {
      return '<div class="table-wrap"><table class="data"><thead><tr>' + heads.map(function (x, i) { return "<th" + (i ? ' class="num"' : "") + ">" + esc(x) + "</th>"; }).join("") + "</tr></thead><tbody>" +
        rows.map(function (r) { return "<tr>" + r.map(function (c, i) { return "<td" + (i ? ' class="num"' : "") + ">" + esc(c) + "</td>"; }).join("") + "</tr>"; }).join("") + "</tbody></table></div>";
    }
    /* o: {id, title, sub, body, heads, rows, foot} */
    function card(o) {
      return '<section class="ch" data-ch="' + esc(o.id) + '"><header><h3>' + esc(o.title) + "</h3>" + (o.sub ? "<p>" + esc(o.sub) + "</p>" : "") + "</header>" + o.body +
        (o.foot || "") + (o.rows && o.rows.length ? '<details class="ch-table"><summary>Show the numbers</summary>' + table(o.heads, o.rows) + "</details>" : "") + "</section>";
    }
    function legend(series) { return series.length > 1 ? '<ul class="ch-legend">' + series.map(function (s) { return '<li><i class="' + s.c + '"></i>' + esc(s.name) + "</li>"; }).join("") + "</ul>" : ""; }

    /* Columns, one for each month, stacked when there are two things of the same kind.
       o: {cols: [{label, long, now}], series: [{name, c, values}], say(n), whole} */
    function columns(o) {
      var totals = o.cols.map(function (_, i) { return o.series.reduce(function (a, s) { return a + s.values[i]; }, 0); }), max = Math.max.apply(null, totals.concat(0));
      var lines = S.ticks(max, o.whole), top = lines[lines.length - 1], best = totals.indexOf(max), n = o.cols.length;
      return '<div class="ch-cols" style="--n:' + n + '"><div class="ch-lines" aria-hidden="true">' + lines.map(function (v) { return '<i style="bottom:' + pct(v, top) + '%"><b>' + esc(max > 0 ? (o.axis || S.short)(v) : v ? "" : "0") + "</b></i>"; }).join("") + "</div>" +
        '<ol class="ch-plot">' + o.cols.map(function (c, i) {
          var tip = tipText(c.long, o.series.map(function (s) { return [s.name, o.say(s.values[i])]; }).concat(o.series.length > 1 ? [["Together", o.say(totals[i])]] : []));
          return '<li tabindex="0" class="' + (c.now ? "is-now" : "") + '" data-tip="' + esc(tip) + '" aria-label="' + esc(tip.replace(/\t/g, " ").replace(/\n/g, ", ")) + '"><span class="ch-stack" style="height:' + pct(totals[i], top) + '%">' +
            (max > 0 && totals[i] && (i === best || (c.now && Math.abs(i - best) > 1)) ? '<b class="ch-top">' + esc((o.axis || S.short)(totals[i])) + "</b>" : "") +
            o.series.slice().reverse().map(function (s) { return s.values[i] > 0 ? '<i class="' + s.c + '" style="flex:' + s.values[i] + ' 0 0"></i>' : ""; }).join("") + "</span><em>" + esc(c.label) + "</em></li>";
        }).join("") + "</ol></div>" + legend(o.series);
    }

    /* A small line without an axis, for a figure: where it has been, with today at the end. */
    function spark(values) {
      var max = Math.max.apply(null, values.concat(0)), n = values.length;
      if (!max) return '<span class="ch-spark is-flat" aria-hidden="true"></span>';
      var at = values.map(function (v, i) { return [Math.round(i / (n - 1) * 1000) / 10, Math.round((30 - v / max * 26) * 10) / 10]; });
      var line = "M" + at.map(function (p) { return p.join(" "); }).join("L"), end = at[n - 1];
      return '<span class="ch-spark" aria-hidden="true"><svg viewBox="0 0 100 32" preserveAspectRatio="none" focusable="false"><path class="ch-wash" d="' + line + 'L100 32L0 32Z"/><path class="ch-line" pathLength="100" d="' + line + '"/></svg><i style="top:' + Math.round(end[1] / 32 * 1000) / 10 + '%"></i></span>';
    }

    /* Bars from the largest down. rows: {name, value, note, side, open, c, muted} */
    function bars(rows, say, c) {
      var max = Math.max.apply(null, rows.map(function (r) { return r.value; }).concat(0));
      return '<ul class="ch-bars">' + rows.map(function (r) {
        var inner = "<span>" + esc(r.name) + "</span><b>" + esc(r.side !== undefined ? r.side : say(r.value)) + '</b><i class="' + (r.c || c || "c1") + (r.rest || r.muted ? " is-rest" : "") + '" style="--w:' + pct(r.value, max) + '%"></i>' + (r.note ? "<em>" + esc(r.note) + "</em>" : "");
        return "<li>" + (r.open ? '<button type="button" data-office-open="' + esc(r.open.join("|")) + '">' + inner + "</button>" : "<div>" + inner + "</div>") + "</li>";
      }).join("") + "</ul>";
    }

    /* One amount in up to six parts, with each part named under it. parts: {name, value, side, note, c} */
    function split(parts, say) {
      var total = parts.reduce(function (a, p) { return a + p.value; }, 0);
      return '<div class="ch-split" aria-hidden="true">' + (total ? parts.map(function (p) { return p.value > 0 ? '<i class="' + p.c + '" style="flex:' + p.value + ' 0 0" data-tip="' + esc(tipText(p.name, [[p.note || "", p.side || say(p.value)]])) + '"></i>' : ""; }).join("") : '<i class="is-empty" style="flex:1 0 0"></i>') + "</div>" +
        '<ul class="ch-parts">' + parts.map(function (p) { return '<li><i class="' + p.c + '"></i><span>' + esc(p.name) + "</span><b>" + esc(p.side || say(p.value)) + "</b>" + (p.note ? "<em>" + esc(p.note) + "</em>" : "") + "</li>"; }).join("") + "</ul>";
    }

    /* The road of a sale: each step with how many are there and what they are worth. steps: {name, n, worth, open} */
    function road(steps) {
      return '<ol class="ch-road">' + steps.map(function (s) {
        var inner = '<b class="ch-stop' + (s.n ? " is-on" : "") + '">' + s.n + "</b><span>" + esc(s.name) + "</span><em>" + esc(s.worth) + "</em>";
        return "<li>" + (s.open ? '<button type="button" data-office-open="' + esc(s.open.join("|")) + '">' + inner + "</button>" : "<div>" + inner + "</div>") + "</li>";
      }).join("") + "</ol>";
    }

    /* A building at night: one window for each unit. units: {name, state: full | late | empty, note} */
    var LIGHTS = [["full", "Rent is up to date"], ["late", "Rent is late"], ["empty", "Empty"]];
    function windows(units, cap) {
      var show = units.slice(0, cap || 60);
      return '<ul class="ch-windows">' + show.map(function (u) { var say = LIGHTS.filter(function (x) { return x[0] === u.state; })[0][1], tip = tipText(u.name, [[say, u.note || ""]]); return '<li tabindex="0" class="is-' + u.state + '" data-tip="' + esc(tip) + '" aria-label="' + esc(u.name + ", " + say + (u.note ? ", " + u.note : "")) + '"></li>'; }).join("") + "</ul>" +
        '<ul class="ch-legend is-windows">' + LIGHTS.map(function (x) { var n = units.filter(function (u) { return u.state === x[0]; }).length; return '<li><i class="is-' + x[0] + '"></i>' + esc(x[1]) + " <b>" + n + "</b></li>"; }).join("") + "</ul>";
    }

    /* The map of Batangas, seen from the south, with a beam of light over each town that has something.
       o: {at: {slug: n}, unit(n), say} */
    var TILT = 0.56, ROOM = 150, TALL = 128;
    function hologram(o) {
      if (!MAP || !MAP.towns || !MAP.towns.length) return "";
      var lit = MAP.towns.filter(function (t) { return o.at[t.slug] > 0; }).sort(function (a, b) { return a.at[1] - b.at[1]; }), max = Math.max.apply(null, lit.map(function (t) { return o.at[t.slug]; }).concat(1));
      var tall = Math.round(MAP.height * TILT) + ROOM + 26, named = lit.slice().sort(function (a, b) { return o.at[b.slug] - o.at[a.slug]; }).slice(0, 3);
      var high = function (t) { return Math.round(26 + (TALL - 26) * o.at[t.slug] / max); }, y = function (t) { return ROOM + t.at[1] * TILT; };
      var all = MAP.towns.map(function (t) { return t.d; }).join("");
      return '<div class="hm" style="aspect-ratio:1000/' + tall + '"><svg viewBox="0 0 1000 ' + tall + '" aria-hidden="true" focusable="false"><defs><linearGradient id="hm-beam" x1="0" y1="1" x2="0" y2="0"><stop offset="0" class="hm-b0"/><stop offset="1" class="hm-b1"/></linearGradient></defs>' +
        '<g transform="translate(0 ' + ROOM + ") scale(1 " + TILT + ')"><g class="hm-sea">' + [4, 3, 2, 1].map(function (n) { return '<path class="s' + n + '" d="' + MAP.sea + '"/>'; }).join("") + '</g><path class="hm-side" transform="translate(0 22)" d="' + all + '"/>' +
        MAP.towns.map(function (t) { var n = o.at[t.slug] || 0; return '<path class="hm-town' + (n ? " is-lit" : "") + '" data-town="' + t.slug + '" data-tip="' + esc(tipText(townName(t), [[o.unit(n), String(n || "None")]])) + '" d="' + t.d + '"/>'; }).join("") + '<path class="hm-lake" d="' + MAP.lake + '"/></g>' +
        '<g class="hm-beams">' + lit.map(function (t, i) { var top = high(t); return '<g transform="translate(' + t.at[0] + " " + Math.round(y(t)) + ')" style="--i:' + i + '"><ellipse class="hm-ring" rx="26" ry="14"/><rect class="hm-beam" x="-7" y="' + -top + '" width="14" height="' + top + '" rx="3"/><circle class="hm-tip" cy="' + -top + '" r="8"/></g>'; }).join("") + "</g></svg>" +
        lit.map(function (t) { var full = named.indexOf(t) >= 0, n = o.at[t.slug]; return '<span class="hm-tag' + (full ? " is-named" : "") + (t.at[0] > 820 ? " is-left" : "") + '" tabindex="0" style="left:' + t.at[0] / 10 + "%;top:" + Math.round((y(t) - high(t)) / tall * 1000) / 10 + '%" data-tip="' + esc(tipText(townName(t), [[o.unit(n), String(n)]])) + '" aria-label="' + esc(townName(t) + ", " + n + " " + o.unit(n)) + '"><b>' + n + "</b>" + (full ? " " + esc(townName(t)) : "") + "</span>"; }).join("") + "</div>";
    }
    function townRows(at) { return (MAP && MAP.towns || []).filter(function (t) { return at[t.slug] > 0; }).sort(function (a, b) { return at[b.slug] - at[a.slug] || a.name.localeCompare(b.name); }).map(function (t) { return [townName(t), String(at[t.slug])]; }); }

    return { card: card, table: table, columns: columns, spark: spark, bars: bars, split: split, road: road, windows: windows, hologram: hologram, townRows: townRows };
  }

  /* One tip for the whole page: it follows what is pointed at or has the keyboard. */
  function bindTips(doc) {
    var el = null, from = null;
    function hide() { if (el) el.classList.remove("is-on"); from = null; }
    function show(mark, x, y) {
      if (!el || !el.isConnected) { el = doc.createElement("div"); el.className = "ch-tip"; el.setAttribute("aria-hidden", "true"); doc.body.appendChild(el); }
      if (from !== mark) {
        from = mark; el.textContent = "";
        String(mark.getAttribute("data-tip")).split("\n").forEach(function (line, i) {
          var bits = line.split("\t"), row = doc.createElement(i ? "p" : "b");
          if (!i) row.textContent = line; else bits.forEach(function (b, k) { if (!b) return; var s = doc.createElement(k ? "b" : "span"); s.textContent = b; row.appendChild(s); });
          el.appendChild(row);
        });
      }
      el.classList.add("is-on");
      var w = el.offsetWidth, tall = el.offsetHeight, W = doc.documentElement.clientWidth;
      el.style.left = Math.max(8, Math.min(W - w - 8, x - w / 2)) + "px";
      el.style.top = (y - tall - 14 < 8 ? y + 18 : y - tall - 14) + "px";
    }
    var markOf = function (e) { return e.target && e.target.closest ? e.target.closest("[data-tip]") : null; };
    doc.addEventListener("pointermove", function (e) { var m = markOf(e); if (m) show(m, e.clientX, e.clientY); else if (from && from !== doc.activeElement) hide(); }, { passive: true });
    doc.addEventListener("pointerdown", function (e) { var m = markOf(e); if (m) show(m, e.clientX, e.clientY); else hide(); }, { passive: true });
    doc.addEventListener("focusin", function (e) { var m = markOf(e); if (!m || !m.matches(":focus-visible")) return; var r = m.getBoundingClientRect(); show(m, r.left + r.width / 2, r.top); });
    doc.addEventListener("focusout", hide);
    doc.addEventListener("scroll", hide, { passive: true, capture: true });
    doc.addEventListener("keydown", function (e) { if (e.key === "Escape") hide(); });
  }

  return { painter: painter, bindTips: bindTips, tipText: tipText, townName: townName };
});
