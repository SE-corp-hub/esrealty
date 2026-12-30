/* The map of Batangas on the public pages, drawn as a stack of cut card: every town is as many layers high as its price.
 * On Home it picks the town for the quick figure and shows how far a budget reaches; on Town prices it shows what banks
 * and Pag-IBIG ask. Shapes and BIR values come from js/batangas_map_data.js (made by tools/batangas_map.js).
 *
 * The map is a second way in, never the only one: each page has a list or a table beside it that says the same, so the
 * drawing itself is hidden from screen readers and is not in the tab order.
 *
 * A view says what the height means: { id, unit, value(town), look(town), read(town), more(town), prompt, legend }. bind() returns
 * { select, show(view) }, and show() moves the same towns to the heights of another view. */
(function (root) {
  "use strict";
  var DATA = root.ESREALTY_MAP_DATA || (typeof require === "function" ? require("./batangas_map_data.js") : { towns: [] });

  /* Five steps, light to dark. The BIR steps are round numbers near the fifths of the 34 towns. */
  var STEPS = { bir: [2000, 2500, 3500, 5000], built: [15000, 20000, 25000, 30000], vacant: [5000, 8000, 12000, 20000] };
  var MIN_PRICES = 3; // fewer bank prices than this and the town stays flat and grey: one house can swing the figure
  var TILT = 0.8, LAYER = 8.5; // the board is seen from the south, a little from above; one layer in drawing units
  /* Names drawn on the map itself. The others show when pointed at or picked: 34 names would not fit. */
  var NAMED = ["nasugbu", "calatagan", "balayan", "lemery", "lipa-city", "batangas-city", "tanauan-city", "sto-tomas-city", "san-juan", "rosario", "lobo", "bauan"];
  /* Names that sit better away from the middle of their town: [x, y, true when it stands outside the shape]. */
  var PLACED = {
    "nasugbu": [196, 146], "calatagan": [66, 400, true], "lemery": [330, 408, true], "sto-tomas-city": [800, 150, true], "tanauan-city": [622, 152],
    "balayan": [226, 298], "bauan": [484, 466], "rosario": [796, 440], "san-juan": [900, 478], "batangas-city": [640, 524]
  };

  function peso(n) { return "₱" + Math.round(n).toLocaleString("en-PH"); }
  function short(n) { return n >= 1e6 ? "₱" + (Math.round(n / 1e4) / 100) + "M" : n >= 1000 ? "₱" + (Math.round(n / 100) / 10) + "k" : "₱" + n; }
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

  /* ---- what the height can mean ---- */

  function layerKey(text) {
    return '<span class="bm-key"><svg viewBox="0 0 26 22" width="26" height="22" aria-hidden="true" focusable="false"><path d="M1 15l12 6 12-6M1 11l12 6 12-6M1 7l12-6 12 6-12 6z"/></svg>' + text + '</span>';
  }
  function swatches(kind, none) {
    var s = STEPS[kind], k = function (n) { return n / 1000 + "k"; };
    return ["under " + k(s[0]), k(s[0]), k(s[1]), k(s[2]), k(s[3]) + " up"].map(function (l, i) { return '<span><i class="bm-s' + (i + 1) + '"></i>' + l + '</span>'; }).join("") +
      (none ? '<span><i class="bm-s0"></i>' + none + '</span>' : "");
  }

  function birView() {
    return {
      id: "bir", unit: 1000,
      value: function (t) { return t.bir; },
      look: function (t) { return "bm-s" + step("bir", t.bir); },
      prompt: '<b>Tap your town</b><span>The higher the town, the higher the middle BIR zonal value of its residential land.</span>',
      read: function (t) { return '<strong>' + peso(t.bir) + '</strong><span>per sqm, middle BIR zonal value of residential land. A tax reference, not a selling price.</span>'; },
      legend: layerKey("Each layer is ₱1,000 per sqm") + swatches("bir")
    };
  }

  /* rows: X.trends().rows. kind: built (house and lot) or vacant. */
  function bankRow(rows, town, kind) {
    var row = (rows || []).filter(function (r) { return r.town === town.name; })[0], is = row && row[kind || "built"];
    return is && is.n >= MIN_PRICES ? is : null;
  }
  /* link: true adds the way to the town's row on Town prices, once a town is picked. */
  function bankView(rows, kind, link) {
    kind = kind || "built";
    var of = function (t) { return bankRow(rows, t, kind); };
    return {
      id: kind, unit: 5000,
      value: function (t) { var b = of(t); return b ? b.median : 0; },
      look: function (t) { var b = of(t); return "bm-s" + step(kind, b ? b.median : 0); },
      prompt: '<b>' + (kind === "built" ? "House and lot" : "Vacant lot") + ', by town</b><span>Tap a town to see what banks and Pag-IBIG ask there.</span>',
      more: link ? function (t) { return '<a href="#/prices?town=' + t.slug + '">Compare with other towns</a>'; } : null,
      read: function (t) {
        var b = of(t);
        return b ? '<strong>' + peso(b.median) + '</strong><span>per sqm of lot, middle of ' + b.n + ' bank prices for ' + (kind === "built" ? "a house and lot" : "a vacant lot") + '</span>'
          : '<span>Fewer than ' + MIN_PRICES + ' bank prices this month, too few to say.</span>';
      },
      legend: layerKey("Each layer is ₱5,000 per sqm") + swatches(kind, "too few prices")
    };
  }

  /* figures: { TOWN: starting figure } for one kind of property and lot size. Heights stay put while the budget moves. */
  function fitView(figures, budget) {
    var top = Math.max.apply(null, Object.keys(figures).map(function (k) { return figures[k]; }).concat(1));
    var unit = [1e5, 2e5, 5e5, 1e6, 2e6, 5e6, 1e7, 5e7, 1e8].filter(function (u) { return top / u <= 10; })[0] || top / 10;
    return {
      id: "fit", unit: unit,
      value: function (t) { return figures[t.name] || 0; },
      look: function (t) { return !figures[t.name] ? "bm-s0" : figures[t.name] <= budget ? "bm-yes" : "bm-no"; },
      prompt: '<span>Pick a town to see its starting figure.</span>',
      read: function (t) {
        var f = figures[t.name];
        return f ? '<strong>' + peso(f) + '</strong><span>' + (f <= budget ? peso(budget - f) + " under your budget" : peso(f - budget) + " over your budget") + '</span>' : '<span>No starting figure for this town.</span>';
      },
      legend: '<span><i class="bm-yes"></i>within your budget</span><span><i class="bm-no"></i>above it</span>' + layerKey("Each layer is " + short(unit))
    };
  }

  /* ---- the drawing ---- */

  /* The edges a viewer in the south can see, joined into runs: the front of a town is each run, drawn one layer high. */
  function front(d) {
    return d.split("M").filter(Boolean).map(function (part) {
      var pts = part.replace("Z", "").split("L").map(function (p) { return p.split(" ").map(Number); });
      var turn = pts.reduce(function (s, p, i) { var q = pts[(i + 1) % pts.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0);
      if (turn < 0) pts.reverse();
      var runs = [], run = null, n = pts.length, start = 0;
      for (var i = 0; i < n; i++) if (pts[(i + 1) % n][0] >= pts[i][0]) { start = i + 1; break; }
      for (var k = 0; k < n; k++) {
        var a = pts[(start + k) % n], b = pts[(start + k + 1) % n];
        if (b[0] < a[0]) { if (!run) { run = [a]; runs.push(run); } run.push(b); } else run = null;
      }
      return runs.map(function (r) {
        var there = r.map(function (p) { return p[0] + " " + p[1]; }).join("L");
        return { band: "M" + there + "L" + r.slice().reverse().map(function (p) { return p[0] + " " + (p[1] - LAYER - 0.4); }).join("L") + "Z", edge: "M" + r.map(function (p) { return p[0] + " " + (p[1] - 0.9); }).join("L") };
      });
    }).reduce(function (a, b) { return a.concat(b); }, []);
  }

  function high(view, t) { return Math.max(0, view.value(t)) / view.unit; }
  function up(n) { return "transform:translateY(" + (Math.round(-n * LAYER * 10) / 10) + "px)"; }

  /* Where each piece of a town stands when the town is n layers high. Every town has one plain layer of card under it, and
   * the pieces it does not need wait behind that one. A part layer is a whole one with its top hidden by the town's face. */
  function pose(n, count) {
    var need = Math.ceil(n - 1e-6), at = [];
    for (var k = 1; k <= count; k++) at.push(k <= need ? k : 0);
    return { layers: at, top: n + 1 };
  }

  function nameAt(t, n) {
    var p = PLACED[t.slug] || [t.at[0], t.at[1] + 5];
    return "transform:translate(" + p[0] + "px," + (Math.round((p[1] * TILT - (p[2] ? 0 : (n + 1) * LAYER * TILT) + 6) * 10) / 10) + "px)";
  }
  function dark(look) { return /bm-s5/.test(look); }

  var made = 0;
  function html(view) {
    if (!DATA.towns.length) return "";
    var id = "bm" + (++made) + "-", order = DATA.towns.slice().sort(function (a, b) { return a.z - b.z; });
    var defs = order.map(function (t) {
      var runs = front(t.d);
      return '<g id="' + id + t.slug + '"><path d="' + runs.map(function (r) { return r.band; }).join("") + '"/><path class="bm-edge" d="' + runs.map(function (r) { return r.edge; }).join("") + '"/></g>';
    }).join("") + (DATA.sea ? '<path id="' + id + 'sea" d="' + DATA.sea + '"/>' : "");
    var piece = function (t, cls, n) { return '<use href="#' + id + t.slug + '" class="' + cls + '" style="' + up(n) + '"/>'; };
    var shapes = order.map(function (t) {
      var n = high(view, t), at = pose(n, Math.max(10, Math.ceil(n)));
      return '<g class="bm-t ' + view.look(t) + '" data-bm="' + t.slug + '">' + at.layers.map(function (y) { return piece(t, "bm-layer", y); }).join("") +
        piece(t, "bm-base", 0) + '<path class="bm-town" style="' + up(at.top) + '" d="' + t.d + '"/></g>';
    }).join("");
    var names = DATA.towns.map(function (t) {
      var name = title(t.name);
      if (t.slug === "batangas-city") name = '<tspan x="0">Batangas</tspan><tspan x="0" dy="1.1em">City</tspan>';
      else if (NAMED.indexOf(t.slug) >= 0) name = name.replace(/ City$/, "");
      return '<text class="bm-name' + (NAMED.indexOf(t.slug) < 0 ? " bm-quiet" : "") + (dark(view.look(t)) && !(PLACED[t.slug] || [])[2] ? " bm-light" : "") + '" data-bm-name="' + t.slug + '" style="' + nameAt(t, high(view, t)) + '">' + name + '</text>';
    }).join("");
    return '<figure class="bm" data-bm-root="' + view.id + '"><div class="bm-stage">' +
      '<svg viewBox="-14 -46 1028 ' + (Math.round(DATA.height * TILT) + 62) + '" aria-hidden="true" focusable="false"><defs>' + defs + '</defs>' +
      '<g class="bm-land">' + (DATA.sea ? [3, 2, 1].map(function (n) { return '<use href="#' + id + 'sea" class="bm-sea bm-sea-' + n + '"/>'; }).join("") + '<path class="bm-lake" d="' + DATA.lake + '"/>' : "") + '<path class="bm-shade" d="' + order.map(function (t) { return t.d; }).join("") + '"/>' + shapes + '</g>' +
      '<g class="bm-water"><text x="510" y="226">Taal</text><text x="510" y="243">Lake</text><text x="262" y="366">Balayan Bay</text></g><g class="bm-names">' + names + '</g></svg>' +
      '<div class="bm-read" data-bm-read>' + view.prompt + '</div></div><div class="bm-legend" aria-hidden="true">' + view.legend + '</div></figure>';
  }

  var risen = false; // the arrival plays once per visit, not each time the page is drawn again
  /* onPick(town) runs when a town is tapped or clicked. opts.rise plays the arrival: the flat map tips back and the towns
   * grow, west to east. */
  function bind(figure, view, onPick, opts) {
    if (!figure) return null;
    if (figure._bm) return figure._bm;
    var read = figure.querySelector("[data-bm-read]"), legend = figure.querySelector(".bm-legend"), picked = null, over = null;
    var parts = DATA.towns.map(function (t) {
      var g = figure.querySelector('[data-bm="' + t.slug + '"]');
      return { t: t, g: g, layers: Array.prototype.slice.call(g.querySelectorAll(".bm-layer")), top: g.querySelector(".bm-town"), name: figure.querySelector('[data-bm-name="' + t.slug + '"]') };
    });
    var say = function () { var t = over || picked; read.innerHTML = t ? '<b>' + title(t.name) + '</b>' + view.read(t) + (view.more && !over ? view.more(t) : "") : view.prompt; };
    var stand = function (flat) {
      parts.forEach(function (p) {
        var n = flat ? 0 : high(view, p.t), at = pose(n, p.layers.length);
        p.layers.forEach(function (el, i) { el.setAttribute("style", up(at.layers[i])); });
        p.top.setAttribute("style", up(flat ? 1 : at.top));
        if (p.name) p.name.setAttribute("style", nameAt(p.t, n));
      });
    };
    var paint = function () {
      parts.forEach(function (p) {
        var look = view.look(p.t);
        p.g.setAttribute("class", "bm-t " + look + (p.t === picked ? " is-on" : "") + (p.t === over ? " is-over" : ""));
        p.name.classList.toggle("bm-light", dark(look) && !(PLACED[p.t.slug] || [])[2]);
        p.name.classList.toggle("is-on", p.t === picked); p.name.classList.toggle("is-over", p.t === over);
      });
    };
    var show = function (next, keepHeights) {
      view = next;
      figure.setAttribute("data-bm-root", view.id);
      if (!keepHeights) stand(false);
      paint(); say();
      if (legend.innerHTML !== view.legend) legend.innerHTML = view.legend;
    };
    var select = function (name) { picked = find(name); paint(); say(); };
    var townAt = function (event) { var el = event.target.closest && event.target.closest("[data-bm]"); return el ? find(el.getAttribute("data-bm")) : null; };
    figure.addEventListener("pointerover", function (e) { if (e.pointerType !== "mouse") return; var t = townAt(e); if (t !== over) { over = t; paint(); say(); } });
    figure.addEventListener("pointerleave", function () { if (over) { over = null; paint(); say(); } });
    figure.addEventListener("click", function (e) {
      var town = townAt(e);
      if (!town) return;
      over = null; select(town.slug);
      if (onPick) onPick(town);
    });
    if (opts && opts.rise && !risen && !(root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches)) {
      risen = true;
      figure.classList.add("is-flat");
      stand(true);
      parts.forEach(function (p) { p.g.style.setProperty("--wait", Math.round(p.t.at[0] * 0.55 + 260) + "ms"); });
      figure.getBoundingClientRect(); // the flat map is the first frame
      root.requestAnimationFrame(function () {
        figure.classList.add("is-rising"); figure.classList.remove("is-flat"); stand(false);
        root.setTimeout(function () { figure.classList.remove("is-rising"); }, 1700);
      });
    }
    return (figure._bm = { select: select, show: show, picked: function () { return picked; } });
  }

  var api = { html: html, bind: bind, step: step, title: title, find: find, peso: peso, short: short, bankRow: bankRow, birView: birView, bankView: bankView, fitView: fitView, pose: pose, STEPS: STEPS, NAMED: NAMED, MIN_PRICES: MIN_PRICES, towns: DATA.towns };
  if (typeof module === "object" && module.exports) module.exports = api; else root.ESREALTY_MAP = api;
})(typeof window !== "undefined" ? window : this);
