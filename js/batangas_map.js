/* The map of Batangas on the public pages: on Home it picks the town for the quick figure, on Town prices it shows what
 * banks and Pag-IBIG ask. Shapes and BIR values come from js/batangas_map_data.js (made by tools/batangas_map.js).
 *
 * The map is a second way in, never the only one: Home has the town list beside it and Town prices has the table below it,
 * so the drawing itself is hidden from screen readers and is not in the tab order. */
(function (root) {
  "use strict";
  var DATA = root.ESREALTY_MAP_DATA || (typeof require === "function" ? require("./batangas_map_data.js") : { towns: [] });

  /* Five steps, light to dark. The BIR steps are round numbers near the fifths of the 34 towns. */
  var STEPS = { bir: [2000, 2500, 3500, 5000], bank: [15000, 20000, 25000, 30000] };
  var MIN_PRICES = 3; // fewer bank prices than this and the town stays grey: one house can swing the figure
  /* Names drawn on the map itself. The others show when pointed at or picked: 34 names would not fit. */
  var NAMED = ["nasugbu", "calatagan", "balayan", "lemery", "lipa-city", "batangas-city", "tanauan-city", "sto-tomas-city", "san-juan", "rosario", "lobo", "bauan"];

  /* Names that sit better away from the middle of their town: [x, y, true when it stands outside the shape]. */
  var PLACED = {
    "nasugbu": [196, 153], "calatagan": [66, 392, true], "lemery": [348, 388, true], "sto-tomas-city": [798, 158, true], "tanauan-city": [622, 160],
    "balayan": [236, 318], "bauan": [484, 470], "rosario": [796, 446], "san-juan": [900, 484], "batangas-city": [640, 530]
  };

  function peso(n) { return "₱" + Math.round(n).toLocaleString("en-PH"); }
  function title(name) {
    return String(name).toLowerCase().replace(/(^|[\s.])([a-zñ])/g, function (m, a, b) { return a + b.toUpperCase(); }).replace(" Na ", " na ");
  }
  function step(kind, value) {
    if (!(value > 0)) return 0;
    var at = 1;
    STEPS[kind].forEach(function (edge) { if (value >= edge) at++; });
    return at;
  }
  function find(name) {
    var key = String(name || "").toUpperCase();
    return DATA.towns.filter(function (t) { return t.name === key || t.slug === name; })[0] || null;
  }

  /* rows: X.trends().rows, only for the bank map. */
  function bankRow(rows, town) {
    var row = (rows || []).filter(function (r) { return r.town === town.name; })[0];
    return row && row.built && row.built.n >= MIN_PRICES ? row.built : null;
  }

  function legend(kind) {
    var s = STEPS[kind], short = function (n) { return n >= 1000 ? n / 1000 + "k" : String(n); };
    var labels = ["under " + short(s[0]), short(s[0]), short(s[1]), short(s[2]), short(s[3]) + " up"];
    return '<div class="bm-legend" aria-hidden="true"><b>₱ per sqm</b>' + labels.map(function (l, i) { return '<span><i class="bm-s' + (i + 1) + '"></i>' + l + '</span>'; }).join("") +
      (kind === "bank" ? '<span><i class="bm-s0"></i>too few</span>' : "") + '</div>';
  }

  function readout(kind, town, rows) {
    if (!town) {
      return kind === "bank" ? '<b>House and lot, by town</b><span>Tap a town to see its price.</span>'
        : '<b>Tap your town</b><span>Colour shows the middle BIR zonal value of residential land.</span>';
    }
    if (kind === "bank") {
      var b = bankRow(rows, town);
      return '<b>' + title(town.name) + '</b>' + (b ? '<strong>' + peso(b.median) + '</strong><span>per sqm of lot, middle of ' + b.n + ' bank and Pag-IBIG prices</span>' : '<span>Fewer than ' + MIN_PRICES + ' bank prices this month.</span>');
    }
    return '<b>' + title(town.name) + '</b><strong>' + peso(town.bir) + '</strong><span>per sqm, middle BIR zonal value of residential land. A tax reference, not a selling price.</span>';
  }

  function html(kind, rows) {
    if (!DATA.towns.length) return "";
    var shapes = DATA.towns.map(function (t, i) {
      var b = kind === "bank" ? bankRow(rows, t) : null;
      return '<path class="bm-town bm-s' + step(kind, kind === "bank" ? (b ? b.median : 0) : t.bir) + '" data-bm="' + t.slug + '" style="--at:' + Math.round(t.at[0] / 10) + '" d="' + t.d + '"/>';
    }).join("");
    var names = DATA.towns.map(function (t) {
      var b = kind === "bank" ? bankRow(rows, t) : null, s = step(kind, kind === "bank" ? (b ? b.median : 0) : t.bir);
      var at = PLACED[t.slug] || [t.at[0], t.at[1] + 7], name = title(t.name);
      if (t.slug === "batangas-city") name = '<tspan x="' + at[0] + '">Batangas</tspan><tspan x="' + at[0] + '" dy="1.15em">City</tspan>';
      else if (NAMED.indexOf(t.slug) >= 0) name = name.replace(/ City$/, "");
      return '<text class="bm-name' + (NAMED.indexOf(t.slug) < 0 ? ' bm-quiet' : '') + (s >= 4 && !at[2] ? ' bm-light' : '') + '" data-bm-name="' + t.slug + '" x="' + at[0] + '" y="' + at[1] + '">' + name + '</text>';
    }).join("");
    return '<figure class="bm" data-bm-root="' + kind + '"><div class="bm-stage">' +
      '<svg viewBox="-14 -14 ' + (DATA.width + 28) + ' ' + (DATA.height + 28) + '" aria-hidden="true" focusable="false">' +
      '<g class="bm-towns">' + shapes + '</g><g class="bm-names">' + names + '</g>' +
      '<g class="bm-water"><text x="545" y="300">Taal</text><text x="545" y="321">Lake</text><text x="296" y="436">Balayan Bay</text></g></svg>' +
      '<div class="bm-read" data-bm-read>' + readout(kind, null) + '</div></div>' + legend(kind) + '</figure>';
  }

  /* onPick(town) runs when a town is tapped or clicked. Returns { select } so the page can mark the town chosen elsewhere. */
  function bind(figure, rows, onPick) {
    if (!figure || figure._bm) return figure && figure._bm;
    var kind = figure.getAttribute("data-bm-root"), read = figure.querySelector("[data-bm-read]"), picked = null;
    var show = function (town) {
      read.innerHTML = readout(kind, town, rows);
      Array.prototype.forEach.call(figure.querySelectorAll(".is-over"), function (el) { el.classList.remove("is-over"); });
      if (town) mark(town, "is-over");
    };
    var mark = function (town, cls) {
      Array.prototype.forEach.call(figure.querySelectorAll('[data-bm="' + town.slug + '"],[data-bm-name="' + town.slug + '"]'), function (el) {
        el.classList.add(cls);
        if (cls === "is-on" && el.hasAttribute("data-bm")) el.parentNode.appendChild(el); // on top, so its outline is whole
      });
    };
    var townAt = function (event) { var el = event.target.closest && event.target.closest("[data-bm]"); return el ? find(el.getAttribute("data-bm")) : null; };
    var select = function (name) {
      Array.prototype.forEach.call(figure.querySelectorAll(".is-on"), function (el) { el.classList.remove("is-on"); });
      picked = find(name);
      if (picked) mark(picked, "is-on");
      show(picked);
    };
    figure.addEventListener("pointerover", function (e) { if (e.pointerType === "mouse") show(townAt(e) || picked); });
    figure.addEventListener("pointerleave", function () { show(picked); });
    figure.addEventListener("click", function (e) {
      var town = townAt(e);
      if (!town) return;
      select(town.slug);
      if (onPick) onPick(town);
    });
    return (figure._bm = { select: select });
  }

  var api = { html: html, bind: bind, step: step, title: title, find: find, bankRow: bankRow, STEPS: STEPS, NAMED: NAMED, MIN_PRICES: MIN_PRICES };
  if (typeof module === "object" && module.exports) module.exports = api; else root.ESREALTY_MAP = api;
})(typeof window !== "undefined" ? window : this);
