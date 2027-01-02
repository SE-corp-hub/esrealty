/* Two parts of Home that show how the figures work:
 *   the story: an example home whose value is built up, layer by layer, as the visitor scrolls past the words;
 *   the budget map: slide a budget and see in which towns a typical home could start within it.
 * Both take their numbers from js/estimator.js (sample, startingFigures) and never work out a price themselves. The words
 * say everything the drawings show, so both drawings are hidden from screen readers.
 *
 * With a mouse the story has one picture, pinned beside the words: pinned() turns the scroll position into one number p, and
 * paint(p) draws that moment, forwards or backwards. On phones and touch tablets every step has a picture of its own, in the
 * page itself, built once when it comes into view: iPhone Safari shakes a pinned box that is redrawn while the page scrolls.
 * With reduced motion p stays at the finished picture. */
(function (root) {
  "use strict";
  var MAP = root.ESREALTY_MAP;
  function guide() { return root.ESREALTY_EST || {}; } // loads after this file

  function peso(n) { return "₱" + Math.round(n).toLocaleString("en-PH"); }
  function near(n) { return Math.round(n / 1e4) * 1e4; }
  function short(n) { return n >= 1e6 ? "₱" + (Math.round(n / 1e4) / 100).toFixed(2) + "M" : "₱" + Math.round(n / 1000) + "k"; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function still() { return !!(root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches); }
  function out(t) { return 1 - Math.pow(1 - clamp(t, 0, 1), 3); }

  /* =============================== the story =============================== */

  var STEPS = [
    ["bir", "Start with the tax value of the street", "The BIR publishes a zonal value for land on every street. It is a tax reference, not a selling price."],
    ["land", "Bring the land up to the market", "Homes usually sell above their tax value, so our market factors lift the land. We check them every month against bank and Pag-IBIG prices."],
    ["house", "Add the house", "Floor area, materials and age set what the house is worth today."],
    ["range", "Get a range, not one number", "No two homes sell the same. Your guide shows a planning range and what pushes the price up or down."],
    ["check", "See how often it holds", "Every month we compare the guide with homes that banks and Pag-IBIG are selling, and show how it did."]
  ];

  var TOUCH = root.matchMedia ? root.matchMedia("(max-width: 860px), (hover: none) and (pointer: coarse)") : null;
  /* Where each step's own picture is cut: [top, height] of the 480 wide scene, and where its build starts. It ends at the step. */
  var SHOTS = [[88, 264, -0.8], [38, 314, 0.3], [0, 352, 1.3], [0, 352, 2.35], [74, 196, 3.35]];

  /* One picture of the story. With no step it holds everything, for the pinned one; a step's own holds what that step needs. */
  function stageHtml(at) {
    var all = at === undefined, box = all ? "" : ' style="aspect-ratio:480/' + SHOTS[at][1] + '"';
    return '<div class="sf-stage"' + (all ? "" : ' data-at="' + at + '"') + ' aria-hidden="true">' +
      (at ? "" : '<div class="sf-stage-top"><span class="sf-sample-tag">Example report</span><span>150 sqm house &amp; lot, Lipa City</span></div>') +
      '<div class="sf-stage-fig"><span data-stage="label">Estimated property value</span><strong data-stage="figure">₱ —</strong>' + (all || at < 2 ? '<p data-stage="key">Each layer is ₱200,000 of land</p>' : "") + '</div>' +
      '<div class="sf-stage-scene" data-stage="scene"' + box + '></div>' +
      (all || at === 3 ? '<div class="sf-stage-range" data-stage="range"><div class="sf-stage-bar"><i data-stage="bar"></i><b data-stage="dot"></b></div><p><span data-sample="low">—</span><span>Planning range</span><span data-sample="high">—</span></p></div>' : "") +
      (all || at === 2 ? '<dl class="sf-stage-sum"><div data-part="land"><dt>Land</dt><dd data-sample="land">—</dd></div><div data-part="house"><dt>House</dt><dd data-sample="house">—</dd></div><div data-part="total"><dt>Together</dt><dd data-sample="value">—</dd></div></dl>' : "") +
      '</div>';
  }
  function sampleHtml(at) {
    return at ? '<div class="sf-guide-sample">' + stageHtml(at) + '</div>'
      : '<figure class="sf-guide-sample" aria-labelledby="sf-sample-cap">' + stageHtml(at) + '<figcaption id="sf-sample-cap">Example only, at a typical barangay of Lipa City. Your street and house change the figures.</figcaption></figure>';
  }
  function storyHtml() {
    var flow = !!(TOUCH && TOUCH.matches);
    return '<section class="sf-section sf-guide-summary" id="sf-guide-summary"><div class="' + (flow ? "sf-flow" : "sf-story") + '">' +
      '<div class="sf-story-head"><h2>How your value is built.</h2><p class="sf-guide-lede">Three short questions, then one clear page with every number explained. Here is an example, piece by piece.</p></div>' +
      (flow ? "" : sampleHtml()) +
      '<div class="sf-story-steps">' + STEPS.map(function (s, i) { return '<div class="sf-story-step" data-step="' + s[0] + '"><div><h3>' + s[1] + '</h3><p>' + s[2] + '</p><p class="sf-story-eg" data-say="' + s[0] + '"></p></div>' + (flow ? sampleHtml(i) : "") + '</div>'; }).join("") +
      '<div class="sf-guide-cta"><a class="sf-hero-btn" href="#sf-estimator" data-est-services>Start My Value Guide</a><span>Free, about 2 minutes</span></div></div>' +
      '</div></section>';
  }

  /* The scene, drawn from above and to one side at a true scale: 15 units are one metre. The lot is 10 by 15 m. */
  var U = 15, THICK = 8, PESOS = 200000, W = 10, D = 15;
  function at(x, y, z) { return [240 + (x - y) * U * 0.866 + 32, 132 + (x + y) * U * 0.5 - (z || 0)]; }
  function poly(points, cls) { return '<path class="' + cls + '" d="M' + points.map(function (p) { return p.map(function (n) { return Math.round(n * 10) / 10; }).join(" "); }).join("L") + 'Z"/>'; }
  function box(x0, y0, x1, y1, z0, z1, cls) {
    return poly([at(x0, y1, z0), at(x1, y1, z0), at(x1, y1, z1), at(x0, y1, z1)], cls + " st-left") +
      poly([at(x1, y0, z0), at(x1, y1, z0), at(x1, y1, z1), at(x1, y0, z1)], cls + " st-right") +
      poly([at(x0, y0, z1), at(x1, y0, z1), at(x1, y1, z1), at(x0, y1, z1)], cls + " st-top");
  }
  function scene(r, step) { // step: only what that one shows
    var all = step === undefined, lines = "", k, layers = [], low = r.bir / PESOS, count = Math.ceil((step === 0 ? r.bir : r.land) / PESOS - 1e-6);
    for (k = 1; k < W; k++) lines += "M" + at(k, 0).join(" ") + "L" + at(k, D).join(" ");
    for (k = 1; k < D; k++) lines += "M" + at(0, k).join(" ") + "L" + at(W, k).join(" ");
    for (k = 0; k < count; k++) {
      var h = Math.min(1, r.land / PESOS - k) * THICK;
      layers.push('<g data-piece="' + (k < low - 1e-6 ? "bir" : "land") + '"><g transform="translate(0 ' + -k * THICK + ')">' + box(0, 0, W, D, 0, h, k < low - 1e-6 ? "st-bir" : "st-land") + '<path class="st-grid" transform="translate(0 ' + -h + ')" d="' + lines + '"/></g></g>');
    }
    /* The house: 7 m wide and as long as its floor area asks for, on two floors once it would not fit on one. */
    var top = r.land / PESOS * THICK, floors = r.floor > 80 ? 2 : 1, x0 = 1.5, x1 = 8.5, long = clamp(r.floor / floors / (x1 - x0), 6, 11.5), y0 = 1.2, y1 = y0 + long, storey = 34, wall = storey * floors, peak = 28, e = 0.55, mid = (x0 + x1) / 2;
    var L = function (x, y, z) { return at(x, y, top + z); }, front = function (a, b, z0, z1) { return [L(a, y1, z0), L(b, y1, z0), L(b, y1, z1), L(a, y1, z1)]; }, side = function (a, b, z0, z1) { return [L(x1, a, z0), L(x1, b, z0), L(x1, b, z1), L(x1, a, z1)]; };
    var piece = function (s) { return '<g data-piece="house">' + s + '</g>'; };
    var walls = poly(front(x0, x1, 0, wall), "st-wall st-left") + poly(side(y0, y1, 0, wall), "st-wall st-right") + poly([L(x0, y1, wall), L(x1, y1, wall), L(mid, y1, wall + peak)], "st-wall st-left"), open = poly(front(x0 + 2.75, x0 + 4.25, 0, 26), "st-door");
    for (k = 0; k < floors; k++) {
      var up = k * storey;
      open += poly(front(x0 + 0.7, x0 + 2.1, up + 11, up + 26), "st-glass") + poly(front(x0 + 4.9, x0 + 6.3, up + 11, up + 26), "st-glass") + (k ? poly(front(x0 + 2.8, x0 + 4.2, up + 11, up + 26), "st-glass") + poly(front(x0, x1, up - 1.5, up + 1.5), "st-band") + poly(side(y0, y1, up - 1.5, up + 1.5), "st-band") : "") +
        [0.18, 0.5, 0.82].map(function (f) { var c = y0 + long * f; return poly(side(c - 0.8, c + 0.8, up + 11, up + 26), "st-glass"); }).join("");
    }
    var drop = peak / (mid - x0) * e, ridge = wall + peak + 3, eave = wall - drop + 3;
    var roof = poly([L(x0 - e, y0 - e, eave), L(x0 - e, y1 + e, eave), L(mid, y1 + e, ridge), L(mid, y0 - e, ridge)], "st-roof-far") +
      poly([L(x1 + e, y0 - e, eave), L(x1 + e, y1 + e, eave), L(mid, y1 + e, ridge), L(mid, y0 - e, ridge)], "st-roof") +
      poly([L(x0 - e, y1 + e, eave), L(mid, y1 + e, ridge), L(x1 + e, y1 + e, eave), L(x1 + e, y1 + e, eave - 4), L(mid, y1 + e, ridge - 5), L(x0 - e, y1 + e, eave - 4)], "st-trim");
    var path = poly([L(x0 + 2.75, y1, 0), L(x0 + 4.25, y1, 0), L(x0 + 4.25, D, 0), L(x0 + 2.75, D, 0)], "st-path");
    var tree = function (x, y, s) { var g = L(x, y, 0); return '<path class="st-trunk" d="M' + g[0] + ' ' + g[1] + 'v-' + 14 * s + '"/><circle class="st-leaf" cx="' + g[0] + '" cy="' + (g[1] - 22 * s) + '" r="' + 11 * s + '"/><circle class="st-leaf st-leaf-lit" cx="' + (g[0] - 3 * s) + '" cy="' + (g[1] - 26 * s) + '" r="' + 6.5 * s + '"/>'; };
    var homes = "";
    if (all || step === 4) for (k = 0; k < 100; k++) homes += '<path data-home transform="translate(' + (20 + (k % 20) * 22.2) + ' ' + (90 + Math.floor(k / 20) * 36) + ')" d="M0 8.5L8.5 0L17 8.5V20H0Z"/>';
    var svg = '<svg viewBox="0 ' + (all ? "0 480 352" : SHOTS[step][0] + " 480 " + SHOTS[step][1]) + '" focusable="false">';
    if (step === 4) return svg + '<g class="st-homes" data-stage="homes">' + homes + '</g></svg>';
    return svg + '<g data-stage="home"><path class="st-shade" d="M' + [at(0, D, -12), at(W, D, -12), at(W, 0, -12), at(W + 1.2, 0.6, -12), at(W + 1.2, D + 1.2, -12), at(0.6, D + 1.2, -12)].map(function (p) { return p.join(" "); }).join("L") + 'Z"/>' +
      layers.join("") + (step < 2 ? "" : piece(path) + piece(tree(0.75, 13.2, 1)) + piece(walls) + piece(open) + piece(roof) + piece(tree(9.2, 13.6, 0.8))) + '</g>' +
      (all ? '<g class="st-homes" data-stage="homes">' + homes + '</g>' : "") + '</svg>';
  }

  /* The picture when step number p has reached the reading line: 0 is the first step, 4 the last. The pieces follow the
   * scroll, the figure does not count along: wherever the visitor stops, what is written is true. */
  function moment(r, p) {
    var s = { laid: clamp((p + 0.8) / 0.8, 0, 1), lifted: clamp((p - 0.3) / 0.6, 0, 1), built: clamp((p - 1.3) / 0.6, 0, 1), bar: out((p - 2.35) / 0.55),
      homes: clamp((p - 3.15) / 0.3, 0, 1), filled: Math.round(clamp((p - 3.35) / 0.6, 0, 1) * r.inBand), land: clamp(p * 2, 0, 1), house: clamp((p - 1.5) * 3, 0, 1) };
    var say = p < 0.25 ? ["BIR zonal value", peso(r.bir)] : p < 1.25 ? ["Land at its market level", peso(r.land)] : p < 2.35 ? ["Land and house together", peso(r.total)]
      : p < 3.25 || !r.records ? ["Planning range", short(r.low) + " to " + short(r.high)] : ["Priced inside the guide’s range", r.inBand + " of every 100 homes"];
    s.label = say[0]; s.figure = say[1];
    return s;
  }

  var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  var leave = null; // stops the listeners of the last drawn page
  var seen = {};    // the steps whose own picture was built already: a page drawn again does not play them twice

  /* Draws one picture and gives back paint(p). Only what changed is written, so a picture at rest is left alone. */
  function picture(stage, r, at) {
    var hold = function (name) { return stage.querySelector('[data-stage="' + name + '"]'); }, part = function (name) { return stage.querySelector('[data-part="' + name + '"]'); };
    hold("scene").innerHTML = scene(r, at);
    var was = new Map(), put = function (el, name, value) {
      if (!el) return;
      var old = was.get(el); if (!old) was.set(el, old = {});
      if (old[name] === value) return;
      old[name] = value;
      if (name === "text") el.textContent = value; else if (name === "data-p" || el.ownerSVGElement) el.setAttribute(name, value); else el.style[name] = value;
    };
    var label = hold("label"), figure = hold("figure"), key = hold("key"), home = hold("home"), homes = hold("homes"), range = hold("range"), bar = hold("bar"), dot = hold("dot"), land = part("land"), house = part("house"), total = part("total");
    var each = homes ? homes.querySelectorAll("[data-home]") : [], pieces = {}; ["bir", "land", "house"].forEach(function (k) { pieces[k] = Array.prototype.slice.call(stage.querySelectorAll('[data-piece="' + k + '"]')); });
    if (bar) dot.style.left = bar.style.transformOrigin = ((r.total - r.low) / (r.high - r.low) * 100).toFixed(1) + "%";
    /* Pieces come down one after another within their step's share of the build. */
    var lay = function (list, t, from) {
      var gap = 0.65 / Math.max(1, list.length - 1 || 1);
      list.forEach(function (g, i) {
        var own = clamp((t - (list.length > 1 ? i * gap : 0)) / 0.35, 0, 1);
        put(g, "transform", "translate(0 " + (-(1 - out(own)) * from).toFixed(1) + ")");
        put(g, "opacity", Math.min(1, own * 2.2).toFixed(2));
      });
    };
    var words = at === undefined ? null : moment(r, at); // a step's own picture says its figure from the start
    return function (p) {
      var s = moment(r, p), i;
      lay(pieces.bir, s.laid, 46); lay(pieces.land, s.lifted, 60); lay(pieces.house, s.built, 90);
      put(label, "text", (words || s).label); put(figure, "text", (words || s).figure);
      if (at === undefined) { put(home, "opacity", (1 - s.homes).toFixed(2)); put(homes, "opacity", s.homes.toFixed(2)); put(key, "opacity", (1 - s.homes).toFixed(2)); }
      for (i = 0; i < each.length; i++) put(each[i], "class", i < s.filled ? "is-in" : "");
      put(range, "opacity", Math.min(1, s.bar * 3).toFixed(2)); put(bar, "transform", "scaleX(" + s.bar.toFixed(3) + ")");
      put(land, "opacity", s.land.toFixed(2)); put(house, "opacity", s.house.toFixed(2)); put(total, "opacity", s.house.toFixed(2));
      put(stage, "data-p", p.toFixed(2));
    };
  }

  /* One picture beside the words, held in place and built up by the scroll. */
  function pinned(section, r) {
    var stage = section.querySelector(".sf-stage"), paint = picture(stage, r), steps = Array.prototype.slice.call(section.querySelectorAll(".sf-story-step"));
    if (!r.records) stage.querySelector('[data-stage="homes"]').textContent = "";
    if (still()) { section.classList.add("is-still"); paint(3); return; }
    var now = null, frame = 0;
    var aim = function () {
      var line = root.innerHeight * 0.52, mids = steps.map(function (el) { var b = el.getBoundingClientRect(); return b.top + Math.min(b.height, 260) / 2; });
      for (var i = 0; i < mids.length - 1; i++) if (line < mids[i + 1]) return Math.max(-1, i + (line - mids[i]) / (mids[i + 1] - mids[i]));
      return mids.length - 1;
    };
    var tick = function () {
      frame = 0;
      if (!stage.isConnected) return;
      var want = aim();
      now = now === null || Math.abs(want - now) > 2.5 ? want : now + (want - now) * 0.22; // follows the scroll, without the jumps of a wheel
      if (Math.abs(want - now) < 0.004) now = want;
      paint(now);
      var on = clamp(Math.round(want), 0, steps.length - 1);
      steps.forEach(function (el, i) { el.classList.toggle("is-now", i === on); });
      if (now !== want) frame = root.requestAnimationFrame(tick);
    };
    var ask = function () { if (!frame) frame = root.requestAnimationFrame(tick); };
    section.classList.add("is-live");
    root.addEventListener("scroll", ask, { passive: true }); root.addEventListener("resize", ask);
    tick();
    return function () { root.removeEventListener("scroll", ask); root.removeEventListener("resize", ask); if (frame) root.cancelAnimationFrame(frame); };
  }

  /* A picture in every step. Each is built once, when it comes into view, and then stays as it is. */
  function flowing(section, r) {
    var watch = null, stages = Array.prototype.slice.call(section.querySelectorAll(".sf-stage"));
    var build = function (at, paint, stage) {
      var from = SHOTS[at][2], start = 0;
      seen[at] = true;
      root.requestAnimationFrame(function step(t) {
        if (!stage.isConnected) return;
        start = start || t;
        var done = Math.min(1, (t - start) / 1100);
        paint(from + (at - from) * done);
        if (done < 1) root.requestAnimationFrame(step);
      });
    };
    var ready = stages.map(function (stage) {
      var at = Number(stage.getAttribute("data-at")), paint = picture(stage, r, at), rest = seen[at] || still() || !root.IntersectionObserver;
      if (at === 4 && !r.records) { stage.parentNode.hidden = true; rest = true; }
      paint(rest ? at : SHOTS[at][2]);
      return rest ? null : function () { build(at, paint, stage); };
    });
    if (!ready.some(Boolean)) return;
    watch = new root.IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) { watch.unobserve(e.target); ready[stages.indexOf(e.target)](); } });
    }, { threshold: 0.4 });
    stages.forEach(function (stage, i) { if (ready[i]) watch.observe(stage); });
    return function () { watch.disconnect(); };
  }

  function story(section) {
    if (leave) { leave(); leave = null; }
    if (!section || !section.querySelector(".sf-stage") || !guide().sample) return;
    var gone = function () { Array.prototype.forEach.call(section.querySelectorAll(".sf-guide-sample"), function (el) { el.hidden = true; }); };
    /* A window made narrow, or a tablet given a mouse: the story is set out again the other way. */
    var turn = function () { if (!section || !section.isConnected) return; var box = root.document.createElement("div"); box.innerHTML = storyHtml(); var next = box.firstChild; section.parentNode.replaceChild(next, section); story(next); };
    var stop = null, listen = TOUCH && TOUCH.addEventListener;
    if (listen) TOUCH.addEventListener("change", turn);
    leave = function () { if (listen) TOUCH.removeEventListener("change", turn); if (stop) stop(); section = null; };
    guide().sample().then(function (e) {
      if (!section || !section.isConnected) return;
      if (!e || e.available === false || !(e.marketGuideEstimate > 0)) { gone(); return; }
      var ev = e.evidence || {}, month = /^(\d{4})-(\d{2})/.exec(ev.month || "");
      var r = { rate: e.birZonalRatePerSqm, area: e.area, bir: e.birZonalRatePerSqm * e.area, land: near(e.landValue), total: near(e.marketGuideEstimate), low: near(e.low), high: near(e.high), floor: e.floorArea, records: ev.level === "checked" && ev.inBand > 0 ? ev.records : 0, inBand: Math.round((ev.inBand || 0) * 100) };
      var set = function (k, v) { section.querySelector('[data-sample="' + k + '"]').textContent = v; };
      set("value", peso(r.total)); set("land", peso(r.land)); set("house", peso(r.total - r.land)); set("low", peso(r.low)); set("high", peso(r.high));
      var say = {
        bir: "Here: " + peso(r.rate) + " per sqm, so " + peso(r.bir) + " for " + r.area + " sqm.",
        land: "Here: " + peso(r.land) + " for the land.",
        house: "Here: a " + Math.round(r.floor) + " sqm house, 6 to 10 years old, adds " + peso(r.total - r.land) + ".",
        range: "Here: " + peso(r.low) + " to " + peso(r.high) + ".",
        check: r.records ? (month ? "In " + MONTHS[month[2] - 1] + " " + month[1] + ": " : "Latest check: ") + r.inBand + " of every 100 homes were priced inside the range, out of " + r.records + " checked." : ""
      };
      Object.keys(say).forEach(function (k) { section.querySelector('[data-say="' + k + '"]').textContent = say[k]; });
      stop = (section.querySelector(".sf-flow") ? flowing : pinned)(section, r);
    }).catch(function () { if (section) gone(); });
  }

  /* =============================== the budget map =============================== */

  function climb(spans) { // [from, to, step] in thousands of pesos: small steps where the towns are, larger ones above
    var list = [];
    spans.forEach(function (s) { for (var n = s[0]; n <= s[1]; n += s[2]) list.push(n * 1000); });
    return list;
  }
  var MONEY = { house_lot: climb([[1000, 5000, 100], [5500, 10000, 500], [12000, 20000, 2000]]), vacant_lot: climb([[50, 2000, 50], [2250, 5000, 250], [6000, 10000, 1000]]) };
  var AREAS = [100, 150, 250, 500];
  var want = { type: "house_lot", area: 150, budget: { house_lot: 3e6, vacant_lot: 6e5 } }; // kept while the visitor moves between pages

  function budgetHtml() {
    if (!MAP || !guide().startingFigures) return "";
    var pick = function (name, value, label, on) { return '<label><input type="radio" name="' + name + '" value="' + value + '"' + (on ? " checked" : "") + '><span>' + label + '</span></label>'; };
    return '<section class="sf-section sf-budget" id="sf-budget"><div class="sf-budget-grid">' +
      '<div class="sf-budget-copy"><h2>See where your budget reaches.</h2><p class="sf-guide-lede">Slide your budget. The towns where a typical home could start within it light up.</p></div>' +
      '<div class="sf-budget-map">' + MAP.html(MAP.fitView({}, 0)) + '</div>' +
      '<form class="sf-budget-form" data-budget>' +
      '<div class="sf-budget-money"><label for="sf-budget-range">Your budget</label><output for="sf-budget-range" data-budget-out>—</output></div>' +
      '<div class="sf-budget-slide"><div class="sf-budget-ticks" data-budget-ticks aria-hidden="true"></div><input type="range" id="sf-budget-range" min="0" step="1"></div>' +
      '<fieldset class="sf-choice"><legend>Property</legend><div>' + pick("budget-type", "house_lot", "House &amp; lot", want.type === "house_lot") + pick("budget-type", "vacant_lot", "Lot only", want.type === "vacant_lot") + '</div></fieldset>' +
      '<fieldset class="sf-choice"><legend>Lot size, sqm</legend><div>' + AREAS.map(function (a) { return pick("budget-area", a, a, want.area === a); }).join("") + '</div></fieldset>' +
      '<div class="sf-budget-answer"><p class="sf-budget-count" data-budget-count></p><ul data-budget-near></ul></div>' +
      '<p class="sf-visually-hidden" role="status" data-budget-say></p>' +
      '<details class="sf-budget-all"><summary>All 34 towns, lowest first</summary><ol data-budget-all></ol></details>' +
      '<p class="sf-budget-note">Value Guide starting figures for a typical barangay in each town, not asking prices. A street can be far above or below.</p>' +
      '<a class="sf-outline-btn" href="#/property-value?service=broker&amp;go=form">Ask us to look for one</a>' +
      '</form></div></section>';
  }

  function budget(section) {
    var form = section && section.querySelector("[data-budget]");
    if (!form) return;
    var get = function (name) { return form.querySelector("[data-budget-" + name + "]"); };
    var slider = form.querySelector('input[type="range"]'), ticks = get("ticks"), near4 = get("near"), figures = null, order = [], seen = false, saying = 0, asked = 0;
    var view = function () { return MAP.fitView(seen && figures ? figures : {}, want.budget[want.type]); };
    var map = MAP.bind(section.querySelector(".sf-budget-map .bm"), view());
    ticks.innerHTML = MAP.towns.map(function (t) { return '<i data-tick="' + t.name + '"></i>'; }).join("");
    var place = function (n) { // where an amount falls on the slider, 0 to 1
      var list = MONEY[want.type], i = 1;
      if (n <= list[0]) return 0;
      while (i < list.length && n > list[i]) i++;
      return i === list.length ? 1 : (i - 1 + (n - list[i - 1]) / (list[i] - list[i - 1])) / (list.length - 1);
    };
    var draw = function (all) {
      var money = want.budget[want.type];
      slider.max = MONEY[want.type].length - 1; slider.value = MONEY[want.type].indexOf(money); slider.setAttribute("aria-valuetext", peso(money));
      slider.style.setProperty("--fill", (place(money) * 100).toFixed(2) + "%");
      get("out").textContent = peso(money);
      if (!figures) return;
      var fit = order.filter(function (t) { return figures[t.name] <= money; });
      map.show(view(), !all);
      if (all) {
        order.forEach(function (t) { ticks.querySelector('[data-tick="' + t.name + '"]').style.transform = "translateX(" + (place(figures[t.name]) * 100).toFixed(2) + "cqw)"; });
        get("all").innerHTML = order.map(function (t) { return '<li><span>' + MAP.title(t.name) + '</span><b>' + peso(figures[t.name]) + '</b></li>'; }).join("");
      }
      order.forEach(function (t) { ticks.querySelector('[data-tick="' + t.name + '"]').classList.toggle("is-in", figures[t.name] <= money); });
      get("count").innerHTML = fit.length ? '<b>' + (fit.length === order.length ? "All " + order.length : fit.length + " of " + order.length) + '</b> towns start within ' + peso(money)
        : '<b>No town</b> starts within ' + peso(money) + '. The lowest is ' + MAP.title(order[0].name) + ', at ' + peso(figures[order[0].name]) + '.';
      near4.innerHTML = fit.slice(-4).reverse().map(function (t) { return '<li><button type="button" data-budget-town="' + t.slug + '"><span>' + MAP.title(t.name) + '</span><b>' + peso(figures[t.name]) + '</b></button></li>'; }).join("");
      clearTimeout(saying); // read out once the slider rests
      saying = setTimeout(function () { get("say").textContent = get("count").textContent + (fit.length ? ". Closest to your budget: " + fit.slice(-4).reverse().map(function (t) { return MAP.title(t.name) + ", " + peso(figures[t.name]); }).join("; ") : ""); }, 700);
    };
    var load = function () {
      var id = ++asked;
      guide().startingFigures(MAP.towns, want.type, want.area).then(function (f) {
        if (id !== asked || !section.isConnected) return;
        figures = f; order = MAP.towns.filter(function (t) { return f[t.name]; }).sort(function (a, b) { return f[a.name] - f[b.name] || (a.name < b.name ? -1 : 1); });
        draw(true);
      }).catch(function () { section.hidden = true; }); // the guide's data did not load: no map of nothing
    };
    slider.addEventListener("input", function () { want.budget[want.type] = MONEY[want.type][Number(slider.value)]; draw(false); });
    form.addEventListener("change", function (event) {
      if (event.target.name === "budget-type") want.type = event.target.value;
      else if (event.target.name === "budget-area") want.area = Number(event.target.value);
      else return;
      load();
    });
    form.addEventListener("submit", function (event) { event.preventDefault(); });
    near4.addEventListener("click", function (event) { var b = event.target.closest("[data-budget-town]"); if (b) map.select(b.getAttribute("data-budget-town")); });
    draw(false); load();
    /* The towns stand up when the visitor gets here, once. */
    var show = function () { seen = true; draw(true); };
    if (still() || !root.IntersectionObserver) show();
    else {
      var watch = new root.IntersectionObserver(function (entries) { if (entries.some(function (e) { return e.isIntersecting; })) { watch.disconnect(); show(); } }, { threshold: 0.35 });
      watch.observe(section.querySelector(".bm-stage"));
    }
  }

  root.ESREALTY_HOME = {
    storyHtml: storyHtml, budgetHtml: budgetHtml, moment: moment,
    bind: function (host) { story(host.querySelector(".sf-guide-summary")); budget(host.querySelector(".sf-budget")); }
  };
})(window);
