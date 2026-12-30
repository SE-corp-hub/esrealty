/* Value Guide studio: what a visitor sees and touches around the calculator (js/estimator.js).
 *
 *   While answering   the panel beside the form (a bar at the bottom on phones): the drawn model, a figure that moves
 *                     with every answer, how closely the place is matched, and the answers so far. Also the parts of
 *                     the form itself: the finder, the place card, the size dials and the picture cards.
 *   On the result     the dark answer panel, the steps that add up to the figure, "What if", what the seller keeps and
 *                     the buyer pays, bank prices on one line, saved guides and the link to share.
 *
 * It never computes a price. Every figure comes from host.compute(), which is the calculator's own computeEstimate, so
 * the live figure, the "What if" figure and the report cannot disagree. Answers are kept on the visitor's device only.
 *
 * estimator.js makes one studio with create(host) and calls frame() on every render. */
(function (root) {
  "use strict";
  var DRAW = root.ESREALTY_VG_DRAW, T = root.ESREALTY_VG_TOOLS;
  var SAVED = "esrealty_vg_saved_v1", DRAFT = "esrealty_vg_draft_v1", MAX_SAVED = 6;
  var SHAPES = {
    lot: '<path d="M12 4 21 9.500 12 15 3 9.500Z"/><path d="M3 14.500 12 20l9-5.500"/>',
    house: '<path d="M3.500 11.500 12 4.500l8.500 7"/><path d="M6 10v9.500h12V10"/><path d="M10 19.500V14h4v5.500"/>',
    residential: '<path d="M3.500 11.500 12 4.500l8.500 7"/><path d="M6 10v9.500h12V10"/>',
    commercial: '<path d="M4 9.500 5.500 5h13L20 9.500"/><path d="M4 9.500a2.700 2.700 0 0 0 5.300 0 2.700 2.700 0 0 0 5.400 0 2.700 2.700 0 0 0 5.300 0"/><path d="M5.500 12.500v7h13v-7"/>',
    industrial: '<path d="M4 19.500V10l5 3.500V10l5 3.500V5h5v14.500Z"/><path d="M8 16.500h0M12 16.500h0M16 16.500h0"/>',
    agricultural: '<path d="M12 20V9"/><path d="M12 13c-4 0-6-2-6-6 4 0 6 2 6 6Z"/><path d="M12 11c0-4 2-6 6-6 0 4-2 6-6 6Z"/><path d="M4 20h16"/>',
    floors1: '<path d="M4 20h16"/><path d="M6 20v-6h12v6"/>', floors2: '<path d="M4 20h16"/><path d="M6 20V9h12v11M6 14.500h12"/>', floors3plus: '<path d="M4 20h16"/><path d="M6 20V4h12v16M6 9.300h12M6 14.600h12"/>',
    wood_prefab: '<path d="M4 7h16M4 12h16M4 17h16"/><path d="M9 7v5M15 12v5M8 17v3M16 4v3"/>', mixed_chb: '<path d="M4 6h16v12H4zM4 12h16M12 6v6M8 12v6M16 12v6"/>', rca_steel: '<path d="M6 4h12M6 20h12M12 4v16M8 4v2M16 4v2M8 18v2M16 18v2"/>',
    wall_gate: '<path d="M3 20V8M21 20V8M3 11h5M16 11h5M3 16h5M16 16h5"/><path d="M8 20V9.500h8V20M12 9.500V20"/>', patio: '<path d="M3 9 12 5l9 4Z"/><path d="M5.500 9v11M18.500 9v11M9 20v-5h6v5"/>',
    garden: '<path d="M12 20v-6"/><circle cx="12" cy="9" r="5"/><path d="M5 20h14"/>', dirty_kitchen: '<path d="M4 10h16v4a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5Z"/><path d="M9 4v3M12 3v4M15 4v3"/>',
    water_tank: '<rect x="7" y="4" width="10" height="10" rx="2"/><path d="M8 14v6M16 14v6M7 8h10"/>', cctv: '<path d="M4 7l11-2 2 5-11 3Z"/><path d="M9 12.500V17H4M17 7.500l3 .500"/>',
    solar: '<path d="M6 6h12l3 11H3Z"/><path d="M4.700 11.500h14.600M12 6v11M9 20h6"/>', pool: '<path d="M8 16V6a2 2 0 0 1 4 0M16 16V6a2 2 0 0 1 4 0M8 10h8"/><path d="M3 19c1.500 0 1.500-1 3-1s1.500 1 3 1 1.500-1 3-1 1.500 1 3 1 1.500-1 3-1 1.500 1 3 1"/>',
    search: '<circle cx="11" cy="11" r="6.500"/><path d="m16 16 4.500 4.500"/>', save: '<path d="M7 4h10v16l-5-4-5 4Z"/>', link: '<path d="M10 14a4 4 0 0 0 5.700 0l3-3a4 4 0 0 0-5.700-5.700l-1 1"/><path d="M14 10a4 4 0 0 0-5.700 0l-3 3A4 4 0 0 0 11 18.700l1-1"/>', edit: '<path d="M4 20h4L19 9l-4-4L4 16Z"/>'
  };
  function icon(name) {
    return '<svg class="vgs-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.600" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + (SHAPES[name] || "") + "</svg>";
  }
  function read(key) { try { return JSON.parse(localStorage.getItem(key) || "null"); } catch (e) { return null; } }
  function write(key, value) { try { if (value == null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; } }
  function still() { return !root.matchMedia || root.matchMedia("(prefers-reduced-motion: reduce)").matches; }
  function touch() { return !!root.matchMedia && root.matchMedia("(pointer: coarse)").matches; }

  /* Moves the reader on to a question. On a phone a list or a keyboard opens as soon as a script puts the focus in the
     field, so there the focus goes to the question's own words: nothing opens until the reader taps it. */
  function moveTo(field, keepPlace) {
    if (!field) return;
    var at = field;
    if (touch() && field.matches("select, textarea, input:not([type=radio]):not([type=checkbox]):not([type=range])")) {
      var box = field.closest(".sf-est-field, form");
      at = box && box.querySelector(".sf-est-label, h3") || field.closest("label") || box;
      if (at && !at.hasAttribute("tabindex")) at.setAttribute("tabindex", "-1");
    }
    if (at) at.focus({ preventScroll: true });
    if (!keepPlace) field.scrollIntoView({ block: "center", behavior: still() ? "auto" : "smooth" });
  }
  /* An open list of places or streets has to be seen: above the keyboard and the bar at the bottom, below the site's header. */
  function showList(input, list) {
    function look() {
      if (!input.isConnected || !list.firstChild) return;
      var eye = root.visualViewport ? root.visualViewport.height : innerHeight, bar = document.querySelector(".vgs-bar"), top = bar && bar.offsetParent !== null ? bar.getBoundingClientRect().top : eye;
      var over = list.getBoundingClientRect().bottom + 12 - (top > eye / 2 ? Math.min(eye, top) : eye), room = input.getBoundingClientRect().top - 130;
      if (over > 0 && room > 0) root.scrollBy({ top: Math.min(over, room), behavior: still() ? "auto" : "smooth" });
    }
    look();
    if (touch()) setTimeout(look, 450); /* once more when the keyboard has come up */
  }

  function create(host) {
    var est = host.est, esc = host.esc, money = host.money, fmt = host.fmt, titleCase = host.titleCase;
    var rail = null, was = [], shown = null, lastTotal = null, why = "", moves = {}, timer = 0, tween = 0, places = null, placesWait = null, sheetFrom = null;
    var wi = null, loan = { lender: "pagibig", down: 10 }, opened = "", watching = null;

    function signed(n) { return (n > 0 ? "+" : n < 0 ? "−" : "") + money(Math.abs(n)); }
    function place(a) { return [a.barangay ? titleCase(a.barangay) : "", a.municipality ? titleCase(a.municipality) : ""].filter(Boolean).join(", "); }
    function streetName() { return host.shownStreet(); }
    function useNow() { return host.useOf(est.classification) || "residential"; }
    function answersForDrawing(o) {
      var a = {};
      for (var k in o) a[k] = o[k];
      a.placed = !!est.barangay; a.use = useNow();
      return a;
    }
    function known() {
      return Object.assign({ type: ["vacant_lot", "house_lot"], classification: ["RR", "CR", "I", "A50"], features: Object.keys(host.config().features || {}),
        occupancy: ["empty", "caretaker", "tenants", "informal_settlers", "not_sure"], titleStatus: ["titled_self", "titled_previous", "tax_declaration", "not_sure"], inheritanceStatus: ["not_inherited", "settled", "pending", "not_sure"],
        construction: ["wood_prefab", "mixed_chb", "rca_steel"], floors: ["1", "2", "3plus"], ageBand: ["0-5", "6-10", "11-20", "21-30", "31plus"], condition: ["unknown", "new", "good", "repair"], purpose: host.config().purposes || [] }, host.choices);
    }

    /* ================= The form ================= */

    function typeCards() {
      return '<div class="sf-est-field sf-est-span2"><span class="sf-est-label">What are you valuing?</span><div class="sf-est-chips vgs-types" data-chip-group data-t="type">' +
        [["vacant_lot", "Vacant lot", "Land with nothing built on it", "lot"], ["house_lot", "House & lot", "Land with a house on it", "house"]].map(function (t) {
          var on = est.type === t[0];
          return '<button type="button" class="sf-est-chip vgs-type' + (on ? " active" : "") + '" data-val="' + t[0] + '" aria-pressed="' + on + '">' + icon(t[3]) + '<span><b>' + esc(t[1]) + '</b><small>' + t[2] + '</small></span><i aria-hidden="true">✓</i></button>';
        }).join("") + "</div></div>";
    }

    function finder() {
      var now = est.barangay ? [streetName(), place(est)].filter(Boolean).join(", ") : "";
      return '<div class="sf-est-field sf-est-span2 vgs-find"><label class="sf-est-label" for="vgs-find">Where is it?</label><span>Type the barangay, street or town.</span>' +
        '<div class="vgs-find-box">' + icon("search") + '<input id="vgs-find" data-vg-find type="search" autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="vgs-find-list" placeholder="Poblacion 1 Bauan" value="' + esc(now) + '"></div>' +
        '<div id="vgs-find-list" class="vgs-find-list" role="listbox" aria-label="Places found" data-vg-found></div></div>';
    }

    /* The barangay's own rate among all the barangays of its town, as one bar each. */
    function placeCard() {
      if (!est.barangay || !est.muniData) return "";
      var t = T.townRates(est.muniData, est.classification || "RR", est.barangay), town = titleCase(est.municipality), name = titleCase(est.barangay);
      var base = host.rateFor(est.classification || "RR"), use = useNow();
      if (!base) return "";
      var level = base.depth === 1 ? "on " + (streetName() ? esc(streetName()) : "every street in " + esc(name)) : base.depth === 2 ? "in " + esc(name) : "in the middle of " + (base.depth === 3 ? esc(town) : "the province") + ", because " + esc(name) + " has no " + use + " rate";
      var out = '<div class="vgs-place sf-est-span2" data-vg-place><p class="vgs-place-rate"><b>' + money(base.value) + "</b> per sqm <span>The government's tax rate (BIR) for " + use + " land " + level + ". Land sells for a different price.</span></p>";
      if (t.rank && t.count > 2 && base.depth <= 2) {
        var top = t.high;
        out += '<div class="vgs-ranks" aria-hidden="true">' + t.rates.map(function (r) {
          return '<i' + (r.name === est.barangay ? ' class="on"' : "") + ' style="height:' + Math.max(6, Math.round(100 * r.rate / top)) + '%" title="' + esc(titleCase(r.name) + ": " + money(r.rate) + " per sqm") + '"></i>';
        }).join("") + '</div><p class="vgs-place-rank">' + (t.rank === 1 ? "The highest" : t.here === t.low ? "The lowest" : "Number " + t.rank) + " of " + t.count + " barangays in " + esc(town) + ", where rates run from " + money(t.low) + " to " + money(t.high) + ".</p>";
      }
      return out + "</div>";
    }

    /* Which street? It has to be answered, so each way of answering is one tap: the streets of the barangay (all in view
       when they are few, a search box when they are many), "not on the list", and "skip". */
    var FEW_STREETS = 6;
    function street() {
      var s = host.streets(), town = titleCase(est.municipality), barangay = titleCase(est.barangay), base = est.barangay && est.muniData ? host.rateFor(est.classification || "RR") : null;
      var open = '<div class="sf-est-field sf-est-span2 sf-est-street-field" data-vg-street role="group" aria-labelledby="vgs-street-label"><span class="sf-est-label" id="vgs-street-label">Which street?</span>';
      var usual = base && base.depth === 2 ? "the usual rate in " + barangay : base && base.depth === 4 ? "the middle rate of the province" : base && s.kind === "many" && s.list.some(function (x) { return x.rate > 0; }) ? "the middle rate of the streets in " + barangay : "the middle rate of " + (town || "the town");
      if (s.kind === "one") return open + '<p class="vgs-street-now"><i aria-hidden="true">✓</i><span>One rate covers every street in ' + esc(barangay) + ", so there is nothing to pick.</span></p></div>";
      if (s.kind === "none") return open + '<p class="vgs-street-now"><i aria-hidden="true">✓</i><span>The tax list names no street in ' + esc(barangay) + ", so there is nothing to pick. We use " + esc(usual) + ".</span></p></div>";
      function pick(attr, on, name, small, quiet) { return '<button type="button" class="vgs-pick' + (quiet ? " quiet" : "") + '" ' + attr + ' aria-pressed="' + !!on + '"' + (est.barangay ? "" : " disabled") + "><b>" + esc(name) + "</b>" + (small ? "<small>" + small + "</small>" : "") + "</button>"; }
      var few = s.kind && s.list.length <= FEW_STREETS, now = !est.allOther && est.streetKey ? s.list.filter(function (x) { return x.key === est.streetKey; })[0] : null;
      var out = open + "<span>" + (!est.barangay ? "Choose the barangay first." : few ? "Pick the one your property is on. It sets the land rate." : "Type it, then pick it from the list. It sets the land rate.") + "</span>" + '<p class="vgs-street-ask">Please pick one of these to go on.</p>';
      if (few) out += '<div class="vgs-picks">' + s.list.map(function (x) { return pick('data-est-street="' + esc(x.key) + '"', now === x, x.name, x.rate ? money(x.rate) + " per sqm" : "no rate for this kind of land"); }).join("") + "</div>";
      else out += '<div class="sf-est-street-input-wrap"><input data-est-street-q type="search" placeholder="Type your street" autocomplete="off" role="combobox" aria-autocomplete="list" aria-controls="sf-est-street-options" aria-expanded="false" aria-label="Search the BIR street list" value="' + esc(now ? now.name : "") + '"' + (est.barangay ? "" : " disabled") + "></div>" +
        '<div id="sf-est-street-options" class="sf-est-street-list" data-est-street-list role="listbox" aria-label="BIR streets"></div>';
      if (now && !few) out += '<p class="vgs-street-now" data-vg-street-now><i aria-hidden="true">✓</i><span>' + esc(now.name) + (now.rate ? ", " + money(now.rate) + " per sqm" : "") + "</span></p>";
      out += '<div class="vgs-picks">' + pick("data-est-street-fallback", est.allOther, "My street is not on the list", "", true) + pick("data-est-street-skip", est.streetSkip, "I don't know, skip this", "", true) + "</div>";
      if (est.allOther || est.streetSkip) out += '<p class="vgs-street-now" data-vg-street-now><i aria-hidden="true">✓</i><span>We will use ' + esc(usual) + ". " + (est.streetSkip ? "You can come back and pick the street for a closer figure." : "It is less exact than a listed street.") + "</span></p>";
      return out + "</div>";
    }

    function classCards() {
      var about = { RR: "Homes and home lots", CR: "Shops, offices, rentals", I: "Factories, warehouses", A50: "Farm and idle land" };
      return '<div class="sf-est-field sf-est-span2"><span class="sf-est-label" id="vgs-class-label">What kind of land is it?</span><span>Most homes are Residential. The other kinds have their own BIR rates.</span>' +
        '<div class="vgs-classes" role="radiogroup" aria-labelledby="vgs-class-label">' + [["RR", "Residential", "residential"], ["CR", "Commercial", "commercial"], ["I", "Industrial", "industrial"], ["A50", "Agricultural", "agricultural"]].map(function (c) {
          var on = (est.classification || "RR") === c[0], base = est.barangay && est.muniData ? host.rateFor(c[0]) : null;
          var line = !base ? about[c[0]] : money(base.value) + " per sqm" + (base.depth === 3 ? ", town middle" : base.depth === 4 ? ", province middle" : "");
          return '<label class="vgs-class' + (on ? " on" : "") + '"><input type="radio" name="vgs-class" value="' + c[0] + '" data-est-class' + (on ? " checked" : "") + ">" + icon(c[2]) + "<span><b>" + c[1] + "</b><small>" + line + "</small></span></label>";
        }).join("") + "</div></div>";
    }

    /* A number box and a slider for the same answer. The slider moves by round sizes; the box takes any number. */
    function dial(kind, value, low, high) {
      return '<input type="range" class="vgs-dial" data-vg-dial="' + kind + '" data-low="' + low + '" data-high="' + high + '" min="0" max="1000" step="1" value="' + (value > 0 ? T.toDial(value, low, high) : 0) + '" style="--at:' + (value > 0 ? T.toDial(value, low, high) / 10 : 0) + '%" aria-label="' + (kind === "area" ? "Lot size" : "House size") + ' slider" aria-valuetext="' + (value > 0 ? fmt(value) + " sqm" : "Not set") + '">';
    }
    function lotArea() {
      return '<div class="sf-est-field sf-est-span2 vgs-size"><label class="sf-est-label" for="vgs-area">How many sqm is the lot?</label>' +
        '<div class="vgs-size-row"><input id="vgs-area" data-est-area type="number" min="20" max="100000" step="1" inputmode="decimal" placeholder="e.g. 200" value="' + esc(est.area != null ? est.area : "") + '">' + dial("area", est.area, 20, 100000) + "</div>" +
        '<p class="vgs-size-words" data-vg-words="area">' + esc(T.sizeWords(est.area) || "You can find it on the title or tax declaration.") + "</p></div>";
    }

    function suggested(key) { return est.assumed[key] ? ' <em class="sf-est-suggested" data-est-suggested="' + key + '">Suggested</em>' : ""; }
    function cards(key, list) {
      return '<div class="sf-est-chips vgs-cards" data-chip-group data-t="' + key + '">' + list.map(function (c) {
        var on = est[key] === c.value;
        return '<button type="button" class="sf-est-chip vgs-card' + (on ? " active" : "") + '" data-val="' + esc(c.value) + '" aria-pressed="' + on + '">' + (c.icon ? icon(c.icon) : "") + "<span><b>" + esc(c.label) + "</b>" + (c.note ? "<small>" + esc(c.note) + "</small>" : "") + '</span><i aria-hidden="true">✓</i></button>';
      }).join("") + "</div>";
    }
    function house() {
      var cfg = host.config(), size = Number(est.floorArea) > 0 ? Number(est.floorArea) : 0;
      return '<section class="vgs-block"><h4 class="vgs-block-title">The house</h4><div class="sf-est-fields">' +
        '<div class="sf-est-field sf-est-span2 vgs-size"><label class="sf-est-label" for="vgs-floor">How many sqm is the house?' + suggested("floorArea") + "</label><span>Count every floor. " + (est.assumed.floorArea ? "This is typical for a " + fmt(est.area || 0) + " sqm lot." : "Leave it blank for a typical size.") + "</span>" +
        '<div class="vgs-size-row"><input id="vgs-floor" data-est-floor type="number" min="0" max="100000" step="0.01" inputmode="decimal" placeholder="' + fmt(host.typicalFloor(est.area)) + ' sqm" value="' + esc(est.floorArea) + '">' + dial("floor", size || host.typicalFloor(est.area), 20, 1500) + "</div></div>" +
        '<div class="sf-est-field sf-est-span2"><span class="sf-est-label">How many floors?</span>' + cards("floors", (cfg.floors || []).map(function (f) { return { value: f.key, label: f.label, icon: "floors" + f.key }; })) + "</div>" +
        '<div class="sf-est-field sf-est-span2"><span class="sf-est-label">What is it built of?</span>' + cards("construction", ["wood_prefab", "mixed_chb", "rca_steel"].map(function (k) { return { value: k, label: { wood_prefab: "Wood or pre-fab", mixed_chb: "Hollow blocks", rca_steel: "Concrete and steel" }[k], note: "About " + money(cfg.construction[k].costPerSqm) + " per sqm", icon: k }; })) + "</div>" +
        '<div class="sf-est-field sf-est-span2"><span class="sf-est-label">How old is it?' + suggested("ageBand") + "</span>" + cards("ageBand", (cfg.ageBands || []).map(function (b) { return { value: b.key, label: b.label }; })) + "</div>" +
        '<div class="sf-est-field sf-est-span2"><span class="sf-est-label">What shape is it in?</span>' + cards("condition", [["unknown", "Not sure"], ["new", "Like new"], ["good", "Good"], ["repair", "Needs repairs"]].map(function (c) { return { value: c[0], label: c[1] }; })) + "</div>" +
        '<div class="sf-est-field sf-est-span2"><span class="sf-est-label">What else does it have?</span><span>Tick what applies. Each one adds what it costs to build.</span><div class="sf-est-feat-grid">' + Object.keys(cfg.features || {}).map(function (k) {
          var f = cfg.features[k], on = est.features.indexOf(k) !== -1;
          return '<label class="sf-est-feat vgs-feat' + (on ? " on" : "") + '"><input type="checkbox" data-est-feature="' + esc(k) + '"' + (on ? " checked" : "") + ">" + icon(k) + "<span><b>" + esc(f.label) + "</b><small>+" + money(f.cost) + "</small></span></label>";
        }).join("") + "</div></div></div></section>";
    }

    /* Step 2 is already filled in, so a reader in a hurry can go straight to the estimate. */
    function hurry() { return '<div class="vgs-hurry"><p>In a hurry? You can come back to these later.</p><button type="button" class="vgs-btn" data-vg-do="next">See my estimate now</button></div>'; }

    /* Saved answers, offered before anything is typed. Nothing is filled in until the visitor asks for it. */
    function welcome() {
      if (est.screen !== 1 || est.municipality) return "";
      var draft = read(DRAFT), saved = read(SAVED) || [], out = "";
      if (draft && draft.q && draft.label) out += '<div class="vgs-resume" data-vg-resume><p><b>Carry on where you stopped?</b><span>' + esc(draft.label) + '</span></p><div><button type="button" class="vgs-btn vgs-btn-main" data-vg-do="resume">Use these answers</button><button type="button" class="vgs-btn" data-vg-do="forget">Start fresh</button></div></div>';
      if (saved.length) out += '<details class="vgs-kept"><summary>Your saved guides (' + saved.length + ")</summary>" + savedTable(saved) + "</details>";
      return out;
    }

    /* ================= The panel beside the form ================= */

    function buildRail() {
      var el = document.createElement("aside");
      el.className = "vgs-rail"; el.setAttribute("data-vg-rail", ""); el.setAttribute("aria-label", "Your guide so far");
      el.innerHTML = '<button type="button" class="vgs-bar" data-vg-do="sheet" aria-expanded="false" aria-controls="vgs-panel"><span class="vgs-bar-scene" data-vg-scene></span><span class="vgs-bar-text"><b data-vg-figure></b><small data-vg-why></small></span><span class="vgs-bar-open">See all</span></button>' +
        '<div class="vgs-panel" id="vgs-panel"><button type="button" class="vgs-sheet-close" data-vg-do="sheet-close">Close</button><div class="vgs-scene" data-vg-scene></div><p class="vgs-scene-note">Drawn from your answers, not a photo.</p>' +
        '<div class="vgs-live"><p class="vgs-live-label" data-vg-label></p><p class="vgs-live-value"><strong data-vg-figure></strong></p><p class="vgs-live-why" data-vg-why></p><p class="vgs-live-range" data-vg-range></p></div>' +
        '<div class="vgs-match" data-vg-match></div><div class="vgs-on" data-vg-on></div><dl class="vgs-answers" data-vg-answers></dl><p class="vgs-foot" data-vg-foot></p></div>' +
        '<p class="vgs-hear" role="status" aria-live="polite" data-vg-hear></p>';
      el.addEventListener("click", onClick);
      return el;
    }

    /* What the panel says now. The figure is the same sum the report will print, so it does not jump at the end. */
    function noFigure() {
      if (est.landMethod === "time-indexed") return { figure: "", label: "The time scenario needs its numbers", why: "Fill in the yearly change and the dates, or go back to the factor-based guide.", level: 0 };
      return { figure: "", label: "No BIR rate for this choice", why: "Try another kind of land.", level: 0 };
    }
    function view() {
      if (!est.municipality) return { figure: "", label: "Your estimate appears here", why: "Choose the place to begin.", level: 0 };
      if (!est.muniData && est.placeFailed) return { waiting: true, figure: "", label: "The BIR list for " + titleCase(est.municipality) + " did not load", why: "Check your signal, then tap Retry.", level: 0 };
      if (!est.muniData) return { waiting: true, figure: "…", label: "Reading the BIR list for " + titleCase(est.municipality), why: "", level: 0 };
      var o = host.previewOpts(), r;
      if (!(o.area >= 20 && o.area <= 100000)) {
        r = host.compute(Object.assign({}, o, { area: 200, type: "vacant_lot" }));
        if (!r) return noFigure();
        return { figure: money(Math.round(r.landPerSqm / 10) * 10), unit: "per sqm", label: "Land in " + (place(est) || titleCase(est.municipality)), why: "Add the lot area to see the whole figure.", level: est.barangay ? r.source.depth : 3 };
      }
      r = host.compute(o);
      if (!r) return noFigure();
      var typical = !est.barangay, to = function (n) { return typical ? Math.round(n / 10000) * 10000 : n; };
      return { total: to(r.total), figure: money(to(r.total)), low: to(r.low), high: to(r.high), label: typical ? "First figure, a typical barangay in " + titleCase(est.municipality) : "Your estimate so far", level: typical ? 3 : r.source.depth, result: r };
    }

    function countUp(from, to, nodes) {
      cancelAnimationFrame(tween);
      if (still() || !from || !to || from === to) { nodes.forEach(function (n) { n.textContent = money(to); }); return; }
      var t0 = 0;
      tween = requestAnimationFrame(function tick(t) {
        t0 = t0 || t;
        var p = Math.min(1, (t - t0) / 420), e = 1 - Math.pow(1 - p, 3), v = money(p === 1 ? to : Math.round(from + (to - from) * e));
        nodes.forEach(function (n) { n.textContent = v; });
        if (p < 1) tween = requestAnimationFrame(tick);
      });
    }

    function answerRows() {
      var rows = [], house = est.type === "house_lot", later = est.screen === 1;
      function row(label, text, go) { rows.push("<div><dt>" + label + "</dt><dd>" + (text ? esc(text) : '<span class="vgs-none">Not yet</span>') + "</dd>" + (go && go !== est.screen ? '<button type="button" class="vgs-edit" data-vg-go="' + go + '" aria-label="Change ' + label.toLowerCase() + '">Change</button>' : "") + "</div>"); }
      row("Place", [streetName(), place(est)].filter(Boolean).join(", "), 1);
      row("Property", (house ? "House and lot" : "Vacant lot") + (est.area > 0 ? ", " + fmt(est.area) + " sqm" : "") + (est.corner ? ", corner" : ""), 1);
      if (house) row("House", later ? "" : [Number(est.floorArea) > 0 ? fmt(est.floorArea) + " sqm" : "", host.labelFor("floors", est.floors), host.labelFor("ageBands", est.ageBand)].filter(Boolean).join(", "));
      var owner = [est.titleStatus, est.occupancy, est.inheritanceStatus].filter(function (v) { return v && v !== "not_sure"; }).length;
      row("Ownership", owner ? owner + " of 3 answered" : "");
      return rows.join("");
    }

    function refresh() {
      clearTimeout(timer); timer = 0;
      if (!rail || !rail.isConnected || est.screen > 2) return;
      var v = view(), all = function (sel) { return Array.prototype.slice.call(rail.querySelectorAll(sel)); };
      var picture = DRAW.scene(answersForDrawing(host.previewOpts()), was);
      if (picture.parts.join("|") !== was.join("|") || !rail.querySelector("[data-vg-scene] svg")) all("[data-vg-scene]").forEach(function (n) { n.innerHTML = picture.svg; });
      was = picture.parts;
      var unit = v.unit ? ' <small>' + v.unit + "</small>" : "";
      if (v.total && lastTotal && v.total !== lastTotal) countUp(lastTotal, v.total, all("[data-vg-figure]"));
      else { cancelAnimationFrame(tween); all("[data-vg-figure]").forEach(function (n) { n.innerHTML = v.figure ? esc(v.figure) + unit : ""; }); }
      var move = v.total && lastTotal && why ? v.total - lastTotal : null, note = v.why || "";
      if (move != null) note = move ? '<b class="' + (move > 0 ? "up" : "down") + '">' + signed(move) + "</b> " + esc(why) : esc(why) + ": no change to the figure";
      else if (!note && shown && v.total) note = "";
      if (note !== null && (move != null || v.why || !v.total)) all("[data-vg-why]").forEach(function (n) { n.innerHTML = move != null ? note : esc(note); });
      else if (v.total && !lastTotal) all("[data-vg-why]").forEach(function (n) { n.textContent = est.screen === 1 ? "It moves with every answer." : ""; });
      rail.querySelector("[data-vg-label]").textContent = v.label;
      rail.querySelector("[data-vg-range]").innerHTML = v.total ? "From " + T.short(v.low) + " to " + T.short(v.high) : "";
      var say = ["", "your street", "the barangay", "the town only", "the province only"][v.level] || "";
      rail.querySelector("[data-vg-match]").innerHTML = '<p>' + (say ? "Matched to <b>" + say + "</b>" : "No place chosen yet") + '</p><span class="vgs-match-bar" aria-hidden="true">' + [3, 2, 1].map(function (d) { return "<i" + (v.level && v.level <= d ? ' class="on"' : "") + "></i>"; }).join("") + "</span>";
      rail.querySelector("[data-vg-answers]").innerHTML = answerRows();
      rail.querySelector("[data-vg-on]").innerHTML = est.barangay && est.area >= 20 ? '<button type="button" class="vgs-btn vgs-btn-main" data-vg-do="next">' + (est.screen === 2 ? "See my estimate" : est.type === "house_lot" ? "Next: the house" : "Next: the details") + "</button>" : "";
      rail.querySelector("[data-vg-foot]").innerHTML = est.municipality ? 'Kept on this device only. <button type="button" class="vgs-link" data-vg-do="reset">Start over</button>' : "";
      if (v.total !== shown || move != null) {
        shown = v.total;
        clearTimeout(rail._hear);
        rail._hear = setTimeout(function () { var h = rail.querySelector("[data-vg-hear]"); if (h) h.textContent = v.total ? v.label + ": " + v.figure : ""; }, 900);
      }
      if (v.total) lastTotal = v.total; else if (!est.municipality) lastTotal = null;
      if (!v.waiting) { why = ""; moves = {}; } /* the reason waits for the figure it explains */
      keepDraft();
    }
    /* Several answers given at once (or a slider still moving) make one change of the figure, so it gets one reason. */
    function later(reason, of) {
      if (reason) { moves[of || reason] = reason; var all = Object.keys(moves); why = all.length > 1 ? all.length + " changes" : reason; }
      clearTimeout(timer); timer = setTimeout(refresh, 90);
    }

    function keepDraft() {
      if (!est.municipality || !est.municipalitySlug) return;
      write(DRAFT, { q: T.pack(est, known()), label: summary(est), at: new Date().toISOString().slice(0, 10) });
    }
    function summary(a) {
      return (a.type === "house_lot" ? "House and lot" : "Vacant lot") + (a.area > 0 ? ", " + fmt(a.area) + " sqm" : "") + " in " + (place(a) || "Batangas");
    }

    function sheet(open) {
      var bar = rail.querySelector(".vgs-bar");
      rail.classList.toggle("vgs-open", open);
      document.body.classList.toggle("vgs-sheet-open", open);
      bar.setAttribute("aria-expanded", open ? "true" : "false");
      if (open) { sheetFrom = document.activeElement; rail.querySelector(".vgs-sheet-close").focus({ preventScroll: true }); }
      else if (sheetFrom) { bar.focus({ preventScroll: true }); sheetFrom = null; }
    }

    /* ================= Putting a screen in the card ================= */

    /* A control is found again after its screen was drawn anew, so a keyboard user stays where they were. */
    function nameOf(el, main) {
      if (!el || !main || !main.contains(el)) return "";
      var group = el.closest("[data-t]"), v = el.getAttribute("data-val");
      if (group && v != null) return '[data-t="' + group.getAttribute("data-t") + '"] [data-val="' + v + '"]';
      if (el.tagName === "SELECT") {
        var mark = Array.prototype.filter.call(el.attributes, function (a) { return /^data-est-/.test(a.name); })[0];
        return mark ? "select[" + mark.name + '="' + mark.value + '"]' : "";
      }
      if (el.closest("[data-vg-street]")) return "[data-vg-street]";
      if (el.hasAttribute("data-est-class")) return '[data-est-class][value="' + el.value + '"]';
      return "";
    }
    /* A list the reader is using stays where it is while the screen is drawn anew around it. Put a new list in its place
       and an iPhone opens it a second time (the owner met this on 2026-12-29); a computer loses the letters typed so far. */
    function drawAround(main, body, select, name) {
      var fresh = document.createElement("div"), kept = [], next = [], n;
      fresh.innerHTML = body;
      var twin = fresh.querySelector(name);
      if (!twin) return false;
      for (n = select; n !== main; n = n.parentNode) kept.unshift(n);
      for (n = twin; n !== fresh; n = n.parentNode) next.unshift(n);
      if (kept.length !== next.length || kept.some(function (k, i) { return k.tagName !== next[i].tagName; })) return false;
      kept.forEach(function (k, i) {
        var t = next[i], old = k.parentNode, now = t.parentNode;
        while (old.firstChild !== k) old.removeChild(old.firstChild);
        while (k.nextSibling) old.removeChild(k.nextSibling);
        while (now.firstChild !== t) old.insertBefore(now.firstChild, k);
        while (t.nextSibling) old.appendChild(t.nextSibling);
        Array.prototype.slice.call(k.attributes).forEach(function (a) { if (!t.hasAttribute(a.name)) k.removeAttribute(a.name); });
        Array.prototype.slice.call(t.attributes).forEach(function (a) { if (k.getAttribute(a.name) !== a.value) k.setAttribute(a.name, a.value); });
      });
      var names = function (list) { return Array.prototype.map.call(list.options, function (o) { return o.value + "|" + o.text; }).join("\n"); }, value = twin.value;
      if (names(select) !== names(twin)) { select.textContent = ""; while (twin.firstChild) select.appendChild(twin.firstChild); }
      select.value = value;
      return true;
    }
    /* What the visitor just touched stays under the finger, whatever comes or goes above it. */
    var touched = null;
    function steady(find, change) {
      var at = find(), top = at && at.getBoundingClientRect().top;
      change();
      at = at && find();
      var moved = at && at.getClientRects().length ? at.getBoundingClientRect().top - top : 0;
      if (Math.abs(moved) > 1) root.scrollBy({ top: moved, behavior: "instant" });
    }
    function frame(card, progress, body) {
      var main = card.querySelector("[data-vg-main]"), step = main && main.querySelector("[data-est-screen]"), name = nameOf(touched && touched.isConnected ? touched : document.activeElement, main);
      touched = null;
      if (!name || !step || step.getAttribute("data-est-screen") !== String(est.screen)) draw(card, progress, body);
      else steady(function () { return main.querySelector(name); }, function () { draw(card, progress, body); });
      if (est.screen < 3) refresh(); else { clearTimeout(timer); if (est.screen === 4) result(card); }
    }
    function draw(card, progress, body) {
      var main = card.querySelector("[data-vg-main]");
      if (!main) {
        card.innerHTML = '<div data-vg-top></div><div class="vgs-layout"><div class="vgs-main" data-vg-main></div></div>';
        main = card.querySelector("[data-vg-main]");
        if (!rail) rail = buildRail(); else { was = []; rail.querySelectorAll("[data-vg-scene]").forEach(function (n) { n.innerHTML = ""; }); }
        card.querySelector(".vgs-layout").appendChild(rail);
        listen(card); watch(card);
      }
      var asking = est.screen < 3, from = document.activeElement, held = nameOf(from, main), list = !!held && from.tagName === "SELECT";
      card.querySelector("[data-vg-top]").innerHTML = progress + welcome();
      if (list && drawAround(main, body, from, held)) held = ""; else main.innerHTML = body;
      card.classList.toggle("vgs-asking", asking);
      card.classList.toggle("vgs-done", est.screen === 4);
      rail.hidden = !asking;
      if (!asking && rail.classList.contains("vgs-open")) { sheetFrom = null; sheet(false); }
      seen(card);
      if (held && !(list && touch())) { var again = main.querySelector(held); if (again) again.focus({ preventScroll: true }); }
    }
    /* While the form is on screen its bar takes the place of the site's own bar at the bottom of a phone. */
    function watch(card) {
      if (watching) watching.disconnect();
      if (!root.IntersectionObserver) return;
      watching = new IntersectionObserver(function (e) { card._seen = e[e.length - 1].isIntersecting; seen(card); }, { rootMargin: "0px 0px -120px 0px" });
      watching.observe(card);
    }
    function seen(card) { document.body.classList.toggle("vgs-in-view", !!card._seen && est.screen < 3 && card.isConnected); }

    /* ================= Finding a place ================= */

    function loadPlaces() {
      if (places) return Promise.resolve(places);
      if (!placesWait) placesWait = fetch("data/vg-places.json").then(function (r) { if (!r.ok) throw new Error("places"); return r.json(); }).then(function (d) { places = d; return d; }).catch(function () { placesWait = null; return null; });
      return placesWait;
    }
    function showFound(input) {
      var list = input.closest(".vgs-find").querySelector("[data-vg-found]"), typed = input.value.trim();
      if (!typed) { closeFound(input); return; }
      loadPlaces().then(function (p) {
        if (input.value.trim() !== typed || !input.isConnected) return;
        var hits = p ? T.find(p, typed, 8) : [];
        input._hits = hits;
        list.innerHTML = hits.length ? hits.map(function (h, i) {
          var name = h.street || h.barangay || h.town, under = h.kind === "town" ? "Town or city, choose the barangay next" : h.kind === "street" ? "Street in " + titleCase(h.barangay) + ", " + titleCase(h.town) : "Barangay in " + titleCase(h.town);
          return '<div id="vgs-found-' + i + '" class="vgs-found" role="option" aria-selected="false" data-vg-hit="' + i + '"><b>' + esc(titleCase(name)) + "</b> <small>" + esc(under) + "</small></div>";
        }).join("") : '<p class="vgs-found-none">' + (p ? "No place by that name on the BIR lists for Batangas. Try the town, then choose the barangay." : "The list of places did not load. Choose from the list below.") + "</p>";
        if (!p) { var lists = host.getCard().querySelector(".vgs-lists"); if (lists) lists.open = true; }
        input.setAttribute("aria-expanded", "true"); input.removeAttribute("aria-activedescendant");
        showList(input, list);
      });
    }
    /* Back in the box with half a name typed: show what it finds again. The place already chosen needs no list. */
    function lookAgain(input) {
      if (input.value.trim() && input.value !== input.defaultValue && !input.closest(".vgs-find").querySelector("[data-vg-found]").firstChild) showFound(input);
    }
    function closeFound(input) {
      var list = input.closest(".vgs-find").querySelector("[data-vg-found]");
      list.innerHTML = ""; input._hits = null;
      input.setAttribute("aria-expanded", "false"); input.removeAttribute("aria-activedescendant");
    }
    function takeFound(input, i) {
      var hit = (input._hits || [])[i];
      if (!hit) return;
      closeFound(input);
      why = titleCase(hit.street || hit.barangay || hit.town);
      host.choosePlace(hit).then(function () {
        var card = host.getCard(), next = card && (hit.kind === "town" ? card.querySelector("[data-est-barangay]") : host.needsStreet() ? card.querySelector("[data-vg-street] :is(input, button)") : est.area > 0 ? card.querySelector("[data-vg-find]") : card.querySelector("[data-est-area]"));
        moveTo(next, !touch() && hit.kind !== "town" && est.area > 0);
      });
    }
    function findKeys(e, input) {
      var opts = Array.prototype.slice.call(input.closest(".vgs-find").querySelectorAll("[data-vg-hit]")), at = opts.findIndex(function (o) { return o.getAttribute("aria-selected") === "true"; });
      if (e.key === "Escape") { if (opts.length) { e.preventDefault(); closeFound(input); } return; }
      if (!opts.length) { if (e.key === "ArrowDown") { e.preventDefault(); lookAgain(input); } return; }
      if (e.key === "Enter") { e.preventDefault(); takeFound(input, Math.max(0, at)); return; }
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      e.preventDefault();
      at = e.key === "ArrowDown" ? (at + 1) % opts.length : (at <= 0 ? opts.length : at) - 1;
      opts.forEach(function (o, i) { o.setAttribute("aria-selected", i === at ? "true" : "false"); });
      input.setAttribute("aria-activedescendant", opts[at].id);
      opts[at].scrollIntoView({ block: "nearest" });
    }

    /* ================= Listening ================= */

    function reasonFor(el) {
      var text = function (n) { return n ? n.textContent.replace("✓", "").trim() : ""; }, group = el.closest("[data-t]");
      if (el.hasAttribute("data-est-feature")) return (el.checked ? "" : "Without ") + text(el.closest("label").querySelector("b"));
      if (el.hasAttribute("data-est-area")) return "Lot of " + fmt(est.area || 0) + " sqm";
      if (el.hasAttribute("data-est-floor")) return "House of " + fmt(Number(est.floorArea) || host.typicalFloor(est.area)) + " sqm";
      if (el.hasAttribute("data-est-class")) return text(el.closest("label").querySelector("b")) + " land";
      if (el.hasAttribute("data-est-corner")) return el.checked ? "Corner lot" : "Not a corner lot";
      if (el.hasAttribute("data-est-barangay") || el.hasAttribute("data-est-muni")) return titleCase(el.value);
      if (el.tagName === "SELECT") return text(el.options[el.selectedIndex]);
      if (el.hasAttribute("data-est-ownership")) return text(el.querySelector("b"));
      if (el.hasAttribute("data-est-street")) return titleCase(text(el.querySelector("b")) || text(el));
      if (el.hasAttribute("data-est-street-skip")) return "Street skipped";
      if (el.hasAttribute("data-est-street-fallback")) return "Street not on the list";
      if (group && ["purpose", "stage"].indexOf(group.getAttribute("data-t")) === -1) return el.getAttribute("data-val") === "" ? "Not sure" : text(el.querySelector("b")) || text(el).replace(/\s*\([+−][^)]*\)$/, "");
      return "";
    }
    function listen(card) {
      /* In the capture phase, so the reason is known before the calculator draws its screen anew. */
      card.addEventListener("click", function (e) {
        var el = e.target.closest("[data-val], [data-est-ownership], [data-est-street], [data-est-street-fallback], [data-est-street-skip]");
        if (el) touched = el;
        if (el && est.screen < 3) later(reasonFor(el));
      }, true);
      card.addEventListener("change", function (e) {
        if (e.target.matches("select")) touched = e.target;
        if (est.screen < 3 && e.target.matches("select, [data-est-feature], [data-est-corner], [data-est-class]")) later(reasonFor(e.target));
      }, true);
      card.addEventListener("change", function (e) {
        if (e.target.matches("[data-est-class]")) card.querySelectorAll(".vgs-class").forEach(function (l) { l.classList.toggle("on", l.contains(e.target)); });
        if (e.target.matches("[data-est-feature]")) e.target.closest("label").classList.toggle("on", e.target.checked);
      });
      card.addEventListener("input", function (e) {
        var el = e.target, kind = el.getAttribute("data-vg-dial");
        if (kind === "area" || kind === "floor") {
          var sqm = T.fromDial(el.value, Number(el.getAttribute("data-low")), Number(el.getAttribute("data-high"))), box = card.querySelector(kind === "area" ? "[data-est-area]" : "[data-est-floor]");
          el.style.setProperty("--at", el.value / 10 + "%"); el.setAttribute("aria-valuetext", fmt(sqm) + " sqm");
          box.value = sqm; box.dispatchEvent(new Event("input", { bubbles: true }));
          return;
        }
        if (el.matches("[data-est-area], [data-est-floor]")) {
          var which = el.hasAttribute("data-est-area") ? "area" : "floor", slide = card.querySelector('[data-vg-dial="' + which + '"]'), n = Number(el.value);
          if (slide && slide !== document.activeElement) { slide.value = n > 0 ? T.toDial(n, Number(slide.getAttribute("data-low")), Number(slide.getAttribute("data-high"))) : 0; slide.style.setProperty("--at", slide.value / 10 + "%"); slide.setAttribute("aria-valuetext", n > 0 ? fmt(n) + " sqm" : "Not set"); }
          var words = card.querySelector('[data-vg-words="' + which + '"]');
          if (words) words.textContent = T.sizeWords(n) || "You can find it on the title or tax declaration.";
          setTimeout(function () { later(reasonFor(el), which); }, 0);
        }
        if (el.matches("[data-vg-find]")) showFound(el);
        if (el.matches("input[data-est-time]")) setTimeout(function () { later("Time scenario", "time"); }, 0);
        if (el.matches("[data-wi-area], [data-wi-floor]")) moveWhatIf(card);
        if (el.matches("[data-vg-price], [data-vg-down]")) moveMoney(card);
      });
      card.addEventListener("focusin", function (e) { if (e.target.matches("[data-vg-find]")) { loadPlaces(); e.target.select(); } });
      card.addEventListener("focusout", function (e) { if (e.target.matches("[data-vg-find]")) { var input = e.target; setTimeout(function () { if (input.isConnected && document.activeElement !== input) closeFound(input); }, 160); } });
      card.addEventListener("keydown", function (e) {
        if (e.target.matches("[data-vg-find]")) findKeys(e, e.target);
        else if (e.key === "Escape" && rail.classList.contains("vgs-open")) { e.preventDefault(); sheet(false); }
      });
      card.addEventListener("mousedown", function (e) { if (e.target.closest("[data-vg-hit]")) e.preventDefault(); });
      card.addEventListener("click", function (e) { if (!rail.contains(e.target)) onClick(e); });
    }

    function onClick(e) {
      if (e.target.matches("[data-vg-find]")) { lookAgain(e.target); return; }
      if (e.target === rail && rail.classList.contains("vgs-open")) { sheet(false); return; }
      var hit = e.target.closest("[data-vg-hit]"), go = e.target.closest("[data-vg-go]"), act = e.target.closest("[data-vg-do]"), pick = e.target.closest("[data-wi]"), lender = e.target.closest("[data-vg-lender]");
      if (hit) { takeFound(host.getCard().querySelector("[data-vg-find]"), Number(hit.getAttribute("data-vg-hit"))); return; }
      if (go) { if (rail.classList.contains("vgs-open")) { sheetFrom = null; sheet(false); } host.go(Number(go.getAttribute("data-vg-go"))); return; }
      if (pick) { toggleWhatIf(pick); return; }
      if (lender) { loan = { lender: lender.getAttribute("data-vg-lender"), down: 0 }; host.getCard().querySelectorAll("[data-vg-lender]").forEach(function (b) { var on = b === lender; b.classList.toggle("active", on); b.setAttribute("aria-pressed", on); }); var l = lenderNow(); loan.down = l.downPct; host.getCard().querySelector("[data-vg-down]").value = l.downPct; moveMoney(host.getCard()); return; }
      if (!act) return;
      var what = act.getAttribute("data-vg-do");
      if (what === "sheet") sheet(!rail.classList.contains("vgs-open"));
      else if (what === "sheet-close") sheet(false);
      else if (what === "reset") {
        /* asks once more in the same place; the answers are the visitor's work */
        if (!act.hasAttribute("data-sure")) { act.setAttribute("data-sure", ""); act.textContent = "Clear all answers?"; return; }
        write(DRAFT, null); lastTotal = null; shown = null; was = [];
        if (rail.classList.contains("vgs-open")) { sheetFrom = null; sheet(false); }
        host.reset();
      }
      else if (what === "next") { if (rail.classList.contains("vgs-open")) { sheetFrom = null; sheet(false); } var on = host.getCard().querySelector("[data-est-next]"); if (on) on.click(); }
      else if (what === "forget") { write(DRAFT, null); host.renderLayout(); }
      else if (what === "resume") { var d = read(DRAFT), a = d && T.unpack("?" + d.q, known()); if (a) host.restore(a, false); }
      else if (what === "save") saveGuide(act);
      else if (what === "share") share(act);
      else if (what === "open") { var g = (read(SAVED) || [])[Number(act.getAttribute("data-at"))], b = g && T.unpack("?" + g.q, known()); if (b) host.restore(b, true); }
      else if (what === "drop") { var list = read(SAVED) || []; list.splice(Number(act.getAttribute("data-at")), 1); write(SAVED, list); redrawSaved(); }
      else if (what === "wi-reset") { wi = null; redrawWhatIf(); }
      else if (what === "wi-use") { var now = whatIfAnswers(); host.adopt(now); }
    }

    /* ================= The result ================= */

    /* What the figure is, in the reader's own words. */
    function level(r) { return T.sure(r, est, { fmt: fmt, titleCase: titleCase, house: "", streets: "" }).level; }
    function asks(r) {
      /* a figure that is often far off is not said as a price it could sell for */
      return level(r) === 1 ? "A rough first idea of the value" : r.purpose === "Selling" || r.purpose === "I received an offer" ? "Your property could sell for about" : r.purpose === "Buying" ? "This property could sell for about" : "This property could be worth about";
    }
    function range(r) {
      var e = r.evidence || {}, what = r.type === "vacant_lot" ? "lots" : "homes";
      return '<p class="sf-est-scenario-range">Plan for anywhere from <b>' + T.short(r.low) + "</b> to <b>" + T.short(r.high) + "</b>.</p>" +
        '<p class="vgs-hero-note">' + (e.level === "checked" && e.inBand > 0 ? "About " + Math.min(9, Math.round(e.inBand * 10)) + " in 10 bank and Pag-IBIG " + what + " we checked were priced inside this range. " : "") + "This is a planning guide, not an appraisal or an offer.</p>";
    }
    /* Three prices to remember, on one line and in words. What each is called depends on what the reader is doing. */
    function three(r) {
      var rough = level(r) === 1, sells = r.purpose === "Selling" || r.purpose === "I received an offer", buys = r.purpose === "Buying", own = r.salePrice > 0 ? T.verdict(r.salePrice, r) : null;
      var list = [
        { k: "low", v: r.low, name: sells ? "Think twice below" : buys ? "A low price" : "Low end", note: sells ? "The low end of the range" : buys ? "Ask why it is this low" : "Plan for this to be careful" },
        { k: "mid", v: r.total, name: rough ? "Rough estimate" : sells || buys ? "Expect about" : "Middle", note: rough ? "It could be far off" : "Our estimate" },
        sells ? { k: "ask", v: r.recommendedAskingPrice, name: "Ask for about", note: "Leaves room to bargain" } : { k: "high", v: r.high, name: buys ? "High from here" : "High end", note: buys ? "Look for a clear reason to pay more" : "Only if everything goes well" }];
      var marks = [r.low, r.high, r.total, list[2].v].concat(own ? [r.salePrice] : []), lo = Math.min.apply(null, marks), hi = Math.max.apply(null, marks), pad = (hi - lo) * 0.04 || 1;
      lo -= pad; hi += pad;
      var at = function (v) { return (100 * (v - lo) / (hi - lo)).toFixed(2); };
      var says = own ? '<p class="vgs-own"><i aria-hidden="true"></i><span>' + (buys ? "The price of " : r.purpose === "I received an offer" ? "The offer of " : "Your price of ") + "<b>" + T.short(r.salePrice) + "</b> is " + (own.pct >= 100 ? "about " + fmt(Math.round(own.pct / 10 + 10) / 10) + " times" : own.pct ? Math.abs(own.pct) + "% " + (own.pct > 0 ? "above" : "below") : "right at") + " our estimate" + (own.where === "inside" ? ", inside the range." : ", " + own.where + " the whole range.") + "</span></p>" : "";
      return '<div class="vgs-prices">' + says + '<div class="vgs-gauge-track" aria-hidden="true"><i class="vgs-gauge-band" style="left:' + at(r.low) + "%;right:" + (100 - at(r.high)).toFixed(2) + '%"></i>' +
        list.map(function (x) { return '<i class="vgs-mark-' + x.k + '" style="left:' + at(x.v) + '%"></i>'; }).join("") + (own ? '<i class="vgs-mark-own" style="left:' + at(r.salePrice) + '%"></i>' : "") + "</div>" +
        '<dl class="vgs-three">' + list.map(function (x) { return '<div class="vgs-three-' + x.k + '"><dt><i class="vgs-mark-' + x.k + '" aria-hidden="true"></i>' + x.name + "</dt><dd><b>" + T.short(x.v) + "</b><small>" + x.note + "</small></dd></div>"; }).join("") + "</dl></div>";
    }
    function heroPicture() { return '<div class="vgs-hero-scene" aria-hidden="true">' + DRAW.scene(answersForDrawing(host.currentOpts())).svg + "</div>"; }
    function calculating() { return '<div class="vgs-calc-scene" aria-hidden="true">' + DRAW.scene(answersForDrawing(host.currentOpts()), []).svg + "</div>"; }

    function actions() {
      return '<div class="vgs-actions"><button type="button" class="vgs-btn" data-vg-do="save">' + icon("save") + '<span>Save</span></button><button type="button" class="vgs-btn" data-vg-do="share">' + icon("link") + '<span>Copy link</span></button><button type="button" class="vgs-btn" data-est-edit="2">' + icon("edit") + "<span>Change answers</span></button></div>";
    }
    /* ---- How close it is ---- */
    function sure(r, warning) {
      var house = r.improvement > 0 ? fmt(r.floorArea) + " sqm, " + String(host.labelFor("ageBands", est.ageBand)).toLowerCase() + " old" : "";
      var s = T.sure(r, est, { fmt: fmt, titleCase: titleCase, house: house, streets: host.streets().kind });
      var title = ["", "Only a rough first idea", "Good enough to plan with", "A close estimate"][s.level];
      var next = s.level === 1 ? "Talk to a broker before you agree on a price." : s.level === 2 ? "We are fairly sure, not certain. Better answers bring it closer." : "The place, the property and the price check all agree well.";
      return '<section class="vgs-section vgs-sure" data-vg-sure="' + s.level + '"><div class="vgs-sure-head"><div class="vgs-meter" aria-hidden="true">' + [1, 2, 3].map(function (n) { return "<i" + (n <= s.level ? ' class="on"' : "") + "></i>"; }).join("") + "</div><h4>" + title + "</h4><p>" + next + "</p></div>" + warning +
        '<ul class="vgs-checks">' + s.rows.map(function (x) {
          return '<li class="' + (x.ok ? "ok" : "no") + '"><i aria-hidden="true">' + (x.ok ? "✓" : "!") + "</i><span>" + '<span class="vgs-hear">' + (x.ok ? "Good: " : "Could be better: ") + "</span>" + esc(x.text) + ".</span>" + (x.screen ? '<button type="button" class="vgs-link" data-est-edit="' + x.screen + '"' + (x.at ? ' data-est-at="' + x.at + '"' : "") + ' aria-label="' + esc(x.label) + '">' + (x.ok ? "Change" : "Improve") + "</button>" : "") + "</li>";
        }).join("") + "</ul>" + (r.validity ? '<p class="vgs-small">Good until ' + esc(host.shortDate(r.validity.reviewAfter)) + ". After that, open it again for new prices.</p>" : "") + "</section>";
    }

    /* ---- Where the money is ---- */
    /* parts: [{ name, value, tone }]. One bar, the parts named and priced under it. */
    function stack(parts) {
      var sum = parts.reduce(function (a, p) { return a + Math.max(0, p.value); }, 0) || 1;
      return '<div class="vgs-stack" aria-hidden="true">' + parts.filter(function (p) { return p.value > 0; }).map(function (p) { return '<i class="' + p.tone + '" style="flex-grow:' + (1000 * p.value / sum).toFixed(2) + '"></i>'; }).join("") + "</div>";
    }
    function built(r) {
      var list = T.steps(r, { money: money, fmt: fmt }), top = 0;
      list.forEach(function (s) { top = Math.max(top, s.to, s.from); });
      if (!top) return "";
      var at = function (v) { return (100 * v / top).toFixed(2); };
      var perSqm = Math.round(r.landValue / r.area), whole = r.landValue + r.improvement, share = Math.round(100 * r.landValue / whole), less = whole - r.total;
      var title = !(r.improvement > 0) ? "The land comes to " + money(perSqm) + " per sqm" : share >= 50 ? "The land is " + share + "% of the value" : "The house is " + (100 - share) + "% of the value";
      var picture = r.improvement > 0
        ? stack([{ value: r.landValue, tone: "ink" }, { value: r.improvement, tone: "accent" }]) + '<dl class="vgs-parts"><div><dt><i class="ink" aria-hidden="true"></i>Land, ' + fmt(r.area) + " sqm</dt><dd>" + money(r.landValue) + "<small>" + money(perSqm) + ' per sqm</small></dd></div><div><dt><i class="accent" aria-hidden="true"></i>House, ' + fmt(r.floorArea) + " sqm</dt><dd>" + money(r.improvement) + "<small>Building cost, less its age</small></dd></div>" +
          (less > 0 ? '<div><dt>Until the title and who lives there are settled</dt><dd>' + signed(-less) + "</dd></div>" : "") + "</dl>"
        : '<ul class="vgs-two">' + [["Government tax rate (BIR)", r.birZonalRatePerSqm, "ink"], ["Our estimate for the land", perSqm, "accent"]].map(function (x) { return "<li><span>" + x[0] + "</span><b>" + money(x[1]) + '</b><i class="' + x[2] + '" aria-hidden="true" style="width:' + Math.max(2, 100 * x[1] / Math.max(perSqm, r.birZonalRatePerSqm)).toFixed(1) + '%"></i></li>'; }).join("") + "</ul>";
      return '<section class="vgs-section" id="vgs-built"><h4>' + title + "</h4><p>We start from the government's tax rate for the land and step it up to what land sells for" + (r.improvement > 0 ? ", then add what the house would cost to build, less its age" : "") + ".</p>" + picture +
        '<details class="vgs-fold"><summary>See every step</summary><ol class="vgs-steps" data-vg-grow>' + list.map(function (s) {
        var from = Math.min(s.from, s.to), wide = Math.max(0.6, at(Math.abs(s.to - s.from)));
        if (s.kind === "sum") { from = 0; wide = at(s.to); }
        return '<li class="vgs-step-' + s.kind + (s.key === "total" ? " vgs-step-total" : "") + '"><span class="vgs-step-name"><b>' + esc(s.label) + "</b>" + (s.detail ? "<small>" + esc(s.detail) + "</small>" : "") + '</span><span class="vgs-step-line" aria-hidden="true"><i style="left:' + at(from) + "%;width:" + wide + '%"></i></span><span class="vgs-step-amount">' + (s.kind === "more" || s.kind === "less" ? signed(s.add) : money(s.to)) + "</span></li>";
      }).join("") + "</ol></details></section>";
    }

    /* ---- What if ---- */
    function whatIfState() {
      var base = host.currentOpts();
      if (!wi || wi.of !== est.result) wi = { of: est.result, picked: {}, area: base.area, floor: est.result.floorArea || 0, all: T.changes(base, host.config().features) };
      return wi;
    }
    function whatIfAnswers() {
      var s = whatIfState(), base = host.currentOpts(), out = T.applied(base, s.all.filter(function (c) { return s.picked[c.key]; }));
      out.area = s.area;
      if (base.type === "house_lot") out.floorArea = s.floor;
      return out;
    }
    function effect(c) {
      var base = host.currentOpts(), r = host.compute(T.applied(base, [c]));
      return r ? r.total - est.result.total : 0;
    }
    /* The three changes that matter most each way, in order of what they do. The rest, and other sizes, are a tap away. */
    function whatIf(open) {
      var s = whatIfState(), r = est.result, house = r.type === "house_lot", rows = s.all.map(function (c) { return { c: c, effect: effect(c) }; }).filter(function (x) { return x.effect; });
      rows.sort(function (a, b) { return Math.abs(b.effect) - Math.abs(a.effect); });
      var most = rows.length ? Math.abs(rows[0].effect) : 1;
      function item(x) {
        var on = !!s.picked[x.c.key];
        return '<button type="button" class="vgs-wi' + (on ? " on" : "") + '" data-wi="' + esc(x.c.key) + '" aria-pressed="' + on + '"><i aria-hidden="true"></i><span><b>' + esc(x.c.label) + "</b>" + (x.c.note ? "<small>" + esc(x.c.note) + "</small>" : "") + '<u aria-hidden="true" class="' + (x.effect > 0 ? "up" : "down") + '" style="width:' + Math.max(2, 100 * Math.abs(x.effect) / most).toFixed(1) + '%"></u></span><em>' + signed(x.effect) + "</em></button>";
      }
      function group(title, note, list) { return list.length ? '<div class="vgs-wi-group"><h5>' + title + "</h5>" + (note ? "<p>" + note + "</p>" : "") + '<div class="vgs-wi-list">' + list.map(item).join("") + "</div></div>" : ""; }
      var up = rows.filter(function (x) { return x.effect > 0; }), down = rows.filter(function (x) { return x.effect < 0; }), built = "Improvements count at what they cost to build. A buyer may pay less.", adds = up.slice(0, 3).some(function (x) { return x.c.set.feature; });
      var more = up.length > 3 || down.length > 3;
      return '<section class="vgs-section vgs-whatif" id="vgs-whatif" data-vg-whatif><h4>What could ' + (up.length ? "raise or lower it" : "lower it") + "</h4><p>Tap any of these to see the new figure. Your estimate stays as it is.</p>" +
        '<div class="vgs-wi-score" data-wi-score></div><div class="vgs-wi-cols">' + group("Would raise it", adds ? built : "", up.slice(0, 3)) + group("Would lower it", "What a buyer may find when checking the papers and the lot.", down.slice(0, 3)) + "</div>" +
        '<details class="vgs-fold"' + (open ? " open" : "") + "><summary>" + (more ? "More changes, and other sizes" : "Try another size") + '</summary><div class="vgs-wi-more"><div class="vgs-wi-group"><h5>Another size</h5><label class="vgs-wi-size"><span>Lot size <b data-wi-area-text></b></span><input type="range" class="vgs-dial" data-wi-area min="0" max="1000" value="' + T.toDial(s.area) + '" aria-label="Lot size to try"></label>' +
        (house ? '<label class="vgs-wi-size"><span>House size <b data-wi-floor-text></b></span><input type="range" class="vgs-dial" data-wi-floor min="0" max="1000" value="' + T.toDial(s.floor, 20, 1500) + '" aria-label="House size to try"></label>' : "") + "</div>" +
        '<div class="vgs-wi-cols">' + group("Would also raise it", adds ? "" : built, up.slice(3)) + group("Would also lower it", "", down.slice(3)) + "</div></div></details></section>";
    }
    function score(card) {
      var box = card.querySelector("[data-wi-score]"), s = whatIfState(), r = est.result;
      if (!box) return;
      var n = host.compute(whatIfAnswers()), now = n ? n.total : r.total, diff = now - r.total, changed = diff !== 0 || s.area !== r.area || Object.keys(s.picked).some(function (k) { return s.picked[k]; });
      box.classList.toggle("on", changed);
      box.innerHTML = '<div><p class="vgs-wi-label">' + (changed ? "With your changes" : "Your estimate now") + '</p><p class="vgs-wi-figure" role="status">' + money(now) + '</p></div><p class="vgs-wi-diff">' + (changed ? (diff ? '<b>' + signed(diff) + "</b> against your estimate" : "No change to the figure") : "") + "</p>" +
        '<div class="vgs-wi-buttons"' + (changed ? "" : " hidden") + '><button type="button" class="vgs-btn vgs-btn-main" data-vg-do="wi-use">Use these answers</button><button type="button" class="vgs-btn" data-vg-do="wi-reset">Undo</button></div>';
      [["area", s.area, 20, 100000], ["floor", s.floor, 20, 1500]].forEach(function (d) {
        var t = card.querySelector("[data-wi-" + d[0] + "-text]"), i = card.querySelector("[data-wi-" + d[0] + "]");
        if (t) { t.textContent = fmt(d[1]) + " sqm"; i.style.setProperty("--at", i.value / 10 + "%"); i.setAttribute("aria-valuetext", fmt(d[1]) + " sqm"); }
      });
    }
    function moveWhatIf(card) {
      var s = whatIfState(), a = card.querySelector("[data-wi-area]"), f = card.querySelector("[data-wi-floor]");
      /* the slider moves by round sizes; back at the start it gives the exact size again */
      if (a) s.area = Number(a.value) === T.toDial(est.result.area) ? est.result.area : T.fromDial(a.value);
      if (f) s.floor = Number(f.value) === T.toDial(est.result.floorArea, 20, 1500) ? est.result.floorArea : T.fromDial(f.value, 20, 1500);
      steady(function () { return a || f; }, function () { score(card); });
    }
    function toggleWhatIf(btn) {
      var s = whatIfState(), key = btn.getAttribute("data-wi"), c = s.all.filter(function (x) { return x.key === key; })[0];
      if (!c) return;
      s.picked[key] = !s.picked[key];
      /* two answers to the same question cannot both be true */
      if (s.picked[key]) s.all.forEach(function (o) { if (o !== c && !o.set.feature && Object.keys(o.set)[0] === Object.keys(c.set)[0]) s.picked[o.key] = false; });
      host.getCard().querySelectorAll("[data-wi]").forEach(function (b) { var on = !!s.picked[b.getAttribute("data-wi")]; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on ? "true" : "false"); });
      steady(function () { return btn; }, function () { score(host.getCard()); });
    }
    function redrawWhatIf() { var old = host.getCard().querySelector("[data-vg-whatif]"); if (old) { old.outerHTML = whatIf(old.querySelector("details").open); score(host.getCard()); } }

    /* ---- What is left, what it costs ---- */
    function lenders() { return (root.ESREALTY_SF_EXTRAS && root.ESREALTY_SF_EXTRAS.LENDERS) || []; }
    function lenderNow() { return lenders().filter(function (l) { return l.id === loan.lender; })[0] || lenders()[0]; }
    function priceStep(total) { return total < 2000000 ? 10000 : total < 10000000 ? 50000 : 100000; }
    /* The reader's own side first; the other side and the loan are folded. The loan comes first for a reader who borrows. */
    function moneyPanel(r) {
      if (r.purpose === "Estate" || host.costs(r, r.total).quotationRequired) return "";
      var step = priceStep(r.total), lo = Math.floor(r.total * 0.6 / step) * step, hi = Math.ceil(r.total * 1.5 / step) * step, start = r.salePrice > 0 ? r.salePrice : r.total, borrows = r.purpose === "Loan" && lenders().length;
      lo = Math.min(lo, start); hi = start > hi ? Math.ceil(start * 1.2 / step) * step : hi;
      var loanBox = !lenders().length ? "" : '<details class="vgs-fold"' + (borrows ? " open" : "") + "><summary>" + (r.purpose === "Buying" || borrows ? "What a loan would cost each month" : "What a buyer would pay each month on a loan") + '</summary><div class="vgs-loan"><div class="sf-est-chips">' + lenders().map(function (l) { var on = l.id === loan.lender; return '<button type="button" class="sf-est-chip' + (on ? " active" : "") + '" data-vg-lender="' + l.id + '" aria-pressed="' + on + '"><span>' + esc(l.label) + '</span><i aria-hidden="true">✓</i></button>'; }).join("") + '</div><label class="vgs-wi-size"><span>Down payment <b data-vg-down-text></b></span><input type="range" class="vgs-dial" data-vg-down min="0" max="60" step="5" value="' + loan.down + '" aria-label="Down payment"></label><div data-vg-loan></div></div></details>';
      return '<div class="vgs-money" data-vg-money data-start="' + start + '"><label class="vgs-money-price"><span>' + (r.purpose === "Buying" ? "If you buy it for" : "If it sells for") + '</span><output data-vg-price-text></output><input type="range" class="vgs-dial" data-vg-price min="' + lo + '" max="' + hi + '" step="any" data-step="' + step + '" value="' + start + '" aria-label="Selling price to try"></label>' +
        (borrows ? loanBox : "") + '<div data-vg-money-body></div><details class="vgs-fold"><summary>' + (r.purpose === "Buying" ? "What the seller keeps" : "What the buyer pays") + "</summary><div data-vg-money-other></div></details>" + (borrows ? "" : loanBox) + "</div>";
    }
    function moveMoney(card) {
      var box = card.querySelector("[data-vg-money]");
      if (!box) return;
      var r = est.result, buys = r.purpose === "Buying", input = box.querySelector("[data-vg-price]"), step = Number(input.getAttribute("data-step")), start = Number(box.getAttribute("data-start")), raw = Number(input.value);
      var price = Math.abs(raw - start) < step / 2 ? start : Math.round(raw / step) * step, t = host.costs(r, price);
      function table(kind, rows, first, end, endLabel, endTone) {
        rows = rows.filter(function (x) { return x.value; });
        var bar = (endTone ? [{ value: end, tone: endTone }] : [{ value: price, tone: "ink" }]).concat(rows.map(function (x) { return { value: Math.abs(x.value), tone: x.tone }; }));
        var dot = function (tone) { return tone ? '<i class="' + tone + '" aria-hidden="true"></i>' : ""; };
        return stack(bar) + '<div class="vgs-ledger" data-vg-side="' + kind + '"><dl>' + (kind === "seller" && !buys ? "" : "<div><dt>" + dot(first) + "Price</dt><dd>" + money(price) + "</dd></div>") + rows.map(function (x) { return "<div><dt>" + dot(x.tone) + x.name + "</dt><dd>" + signed(x.value) + "</dd></div>"; }).join("") + '<div class="end"><dt>' + dot(endTone) + endLabel + "</dt><dd>" + money(end) + "</dd></div></dl></div>";
      }
      var sells = table("seller", [{ name: "Capital gains tax, 6%", value: -t.cgt, tone: "accent" }, { name: "Documentary stamp tax, 1.5%", value: -t.dst, tone: "deep" }, { name: "Broker, " + fmt(t.brokerPct * 100) + "%", value: -t.broker, tone: "light" }, { name: "Notary, as quoted", value: -t.notarial, tone: "tan" }], "", t.projectedNetProceeds, buys ? "The seller keeps" : "You keep", "ink");
      var pays = table("buyer", [{ name: "Transfer tax", value: t.transfer, tone: "accent" }, { name: "Registration", value: t.registration, tone: "tan" }], "ink", t.buyerTotal, buys ? "You pay in all" : "The buyer pays in all", "");
      box.querySelector("[data-vg-price-text]").textContent = money(price);
      input.style.setProperty("--at", 100 * (raw - input.min) / (input.max - input.min) + "%"); input.setAttribute("aria-valuetext", money(price));
      box.querySelector("[data-vg-money-body]").innerHTML = buys ? pays : sells;
      box.querySelector("[data-vg-money-other]").innerHTML = buys ? sells : pays;
      var title = buys ? "You would pay about " + T.short(t.buyerTotal) + " in all" : "You would keep about " + T.short(t.projectedNetProceeds), line = buys ? "The price plus the taxes and fees a buyer usually pays. Move the price to see." : "What is left after the two taxes a seller usually pays and the broker's fee. Move the price to see.";
      var out = box.querySelector("[data-vg-loan]"), l = lenderNow();
      if (out && l) {
        loan.down = Number(box.querySelector("[data-vg-down]").value);
        var down = box.querySelector("[data-vg-down]"), p = root.ESREALTY_SF_EXTRAS.payment(price, loan.down, l.rate, l.years, l.id);
        down.style.setProperty("--at", loan.down / 0.6 + "%"); down.setAttribute("aria-valuetext", loan.down + "%");
        box.querySelector("[data-vg-down-text]").textContent = loan.down + "%, " + money(p.downPayment);
        out.innerHTML = '<p class="vgs-loan-month"><b>' + money(p.monthly) + "</b> a month for " + l.years + " years</p><p>At an example rate of " + fmt(l.rate) + "% a year on a loan of " + money(p.loan) + ". The lender sets the real rate and approves the loan." + (p.capped ? " Pag-IBIG lends up to " + money(l.maxLoan) + ", so the rest is added to the down payment." : "") + "</p>";
        if (r.purpose === "Loan") { title = "A loan on it could cost about " + T.short(p.monthly) + " a month"; line = "An example, not an offer. Your bank or Pag-IBIG decides how much it lends."; }
      }
      card.querySelector("[data-vg-money-title]").textContent = title;
      card.querySelector("[data-vg-money-line]").textContent = line;
    }

    /* ---- Bank prices on one line ---- */
    function marketRows(r) {
      var n = host.bank(r, 400);
      if (!n) return null;
      var vacant = r.type === "vacant_lot", rows = n.records.filter(function (x) { return (x.kind === "vacant_lot") === vacant && x.kind !== "industrial_lot"; });
      return rows.length >= 3 ? { n: n, rows: rows, vacant: vacant } : null;
    }
    function market(r) {
      var m = marketRows(r);
      if (!m) return "";
      var s = T.strip(m.rows, m.n.subjectPricePerSqm, m.n.medianPricePerSqm, 1.7), town = esc(titleCase(r.municipality)), high = Math.min(s.rows, 7);
      var dots = s.dots.map(function (d) {
        var x = d.record, here = x.barangay && String(x.barangay).toUpperCase() === String(r.barangay).toUpperCase();
        return '<i class="vgs-dot' + (here ? " here" : "") + '" style="left:' + d.x.toFixed(2) + "%;bottom:" + (Math.min(d.row, 6) * 13) + 'px" data-tip="' + esc(money(x.pricePerSqmLot) + " per sqm. " + money(x.price) + ", " + fmt(x.lotArea) + " sqm lot" + (x.barangay ? ", " + titleCase(x.barangay) : "")) + '"></i>';
      }).join("");
      var off = m.n.subjectVsMedian != null ? Math.round(m.n.subjectVsMedian * 100) : null;
      var title = off == null ? "What banks and Pag-IBIG ask in " + town : off ? "Our estimate is " + fmt(Math.abs(off)) + "% " + (off > 0 ? "above" : "below") + " the middle bank price in " + town : "Our estimate matches the middle bank price in " + town;
      return '<section class="vgs-section" id="vgs-market" data-vg-market><h4>' + title + "</h4><p>Each dot is one of " + fmt(m.rows.length) + " " + (m.vacant ? "lots" : "homes") + " a bank or Pag-IBIG is selling there this month, by price per sqm of lot" + (m.vacant ? "" : ", house included") + ".</p>" +
        '<div class="vgs-strip" aria-hidden="true"><div class="vgs-strip-plot" style="height:' + (high * 13 + 10) + 'px">' + (s.median != null ? '<i class="vgs-strip-mid" style="left:' + s.median.toFixed(2) + '%"></i>' : "") + (s.mine != null ? '<i class="vgs-strip-mine" style="left:' + s.mine.toFixed(2) + '%"></i>' : "") + dots + '<span class="vgs-tip" hidden></span></div><div class="vgs-strip-axis">' + s.ticks.map(function (t) { return '<span style="left:' + (100 * t / s.max).toFixed(2) + '%">' + (t ? "₱" + fmt(t / 1000) + "k" : "₱0") + "</span>"; }).join("") + "</div></div>" +
        '<ul class="vgs-strip-key"><li class="mine"><span>Our estimate</span><b>' + money(m.n.subjectPricePerSqm) + "</b></li>" + (m.n.medianPricePerSqm ? '<li class="mid"><span>Middle bank price</span><b>' + money(m.n.medianPricePerSqm) + "</b></li>" : "") + (m.n.inBarangay ? '<li class="here"><span>In ' + esc(titleCase(r.barangay)) + "</span><b>" + m.n.inBarangay + "</b></li>" : "") + (s.beyond ? "<li><span>Past the end of the line</span><b>" + s.beyond + "</b></li>" : "") + "</ul>" +
        '<p class="vgs-small">These are asking prices for properties sold as they are, not finished sales, so they often sit low. They do not change your estimate.</p></section>';
    }

    /* ---- Saved guides ---- */
    function savedTable(list) {
      if (!list.length) return "";
      var top = Math.max.apply(null, list.map(function (g) { return g.high || g.total; }));
      return '<ul class="vgs-saved-list">' + list.map(function (g, i) {
        return '<li><span class="vgs-saved-name"><b>' + esc(g.label) + "</b><small>Saved " + esc(g.at) + ", " + money(g.perSqm) + ' per sqm of lot</small></span><span class="vgs-saved-bar" aria-hidden="true"><i style="left:' + (100 * g.low / top).toFixed(1) + "%;width:" + (100 * (g.high - g.low) / top).toFixed(1) + '%"></i><u style="left:' + (100 * g.total / top).toFixed(1) + '%"></u></span><span class="vgs-saved-sum">' + money(g.total) + '</span><span class="vgs-saved-do"><button type="button" class="vgs-link" data-vg-do="open" data-at="' + i + '" aria-label="Open ' + esc(g.label) + '">Open</button><button type="button" class="vgs-link" data-vg-do="drop" data-at="' + i + '" aria-label="Remove ' + esc(g.label) + '">Remove</button></span></li>';
      }).join("") + '</ul><p class="vgs-small">Kept on this device only. Anyone who uses this browser can see them.</p>';
    }
    function savedSection() {
      var list = read(SAVED) || [];
      return '<section class="vgs-section" id="vgs-saved" data-vg-saved' + (list.length ? "" : " hidden") + "><h4>Your saved guides</h4><p>The bar is the range and the mark is the estimate.</p>" + savedTable(list) + "</section>";
    }
    function redrawSaved() {
      var s = host.getCard().querySelector("[data-vg-saved]"), k = host.getCard().querySelector(".vgs-kept");
      if (s) s.outerHTML = savedSection();
      else if (k) host.renderLayout();
    }
    function tell(btn, text) {
      var s = btn.querySelector("span"), old = s.getAttribute("data-old") || s.textContent;
      s.setAttribute("data-old", old); s.textContent = text;
      clearTimeout(btn._t); btn._t = setTimeout(function () { s.textContent = old; }, 2600);
    }
    function saveGuide(btn) {
      var r = est.result, list = read(SAVED) || [], q = T.pack(est, known());
      if (!r || !r.available) return;
      list = list.filter(function (g) { return g.q !== q; });
      list.unshift({ q: q, label: summary(est), at: host.today(), total: r.total, low: r.low, high: r.high, perSqm: r.perSqm });
      tell(btn, write(SAVED, list.slice(0, MAX_SAVED)) ? "Saved on this device" : "This browser cannot save");
      redrawSaved();
    }
    /* A price the visitor asks or was offered is between them and the other side, so a link to share leaves it out. */
    function shareLink() { return location.origin + location.pathname + "#/home?" + T.pack(Object.assign({}, est, { salePrice: null }), known()); }
    function share(btn) {
      var link = shareLink();
      function byHand() {
        var t = document.createElement("textarea");
        t.value = link; t.style.position = "fixed"; t.style.opacity = "0"; document.body.appendChild(t); t.select();
        var ok = false; try { ok = document.execCommand("copy"); } catch (e) { /* an old browser */ }
        t.remove(); btn.focus({ preventScroll: true }); tell(btn, ok ? "Link copied" : "Could not copy");
      }
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(link).then(function () { tell(btn, "Link copied"); }, byHand); else byHand();
    }
    /* A shared link: #/home?guide=1&town=... It fills the answers in and works the figure out again from today's data. */
    function openLink() {
      if (typeof location === "undefined" || opened === location.hash || !/[?&]guide=1(&|$)/.test(location.hash)) return;
      opened = location.hash;
      var a = T.unpack(location.hash, known());
      if (a) host.restore(a, true);
    }

    /* After the result is in the page: fill the moving parts, and let the bars grow when they come into view. */
    function result(card) {
      if (!est.result || !est.result.available) return;
      score(card); moveMoney(card); keepDraft();
      var plot = card.querySelector(".vgs-strip-plot");
      if (plot) {
        var tip = plot.querySelector(".vgs-tip");
        plot.addEventListener("pointermove", function (e) {
          /* the nearest dot within reach, so a finger does not have to hit 11 pixels */
          var best = null, near = 26, box = plot.getBoundingClientRect();
          plot.querySelectorAll(".vgs-dot").forEach(function (d) { var b = d.getBoundingClientRect(), far = Math.hypot(b.left + b.width / 2 - e.clientX, b.top + b.height / 2 - e.clientY); if (far < near) { near = far; best = d; } });
          plot.querySelectorAll(".vgs-dot.lit").forEach(function (d) { d.classList.remove("lit"); });
          tip.hidden = !best;
          if (!best) return;
          best.classList.add("lit"); tip.textContent = best.getAttribute("data-tip");
          var x = best.getBoundingClientRect().left + 5 - box.left, half = tip.offsetWidth / 2;
          tip.style.left = Math.max(half, Math.min(box.width - half, x)) + "px"; tip.style.bottom = parseFloat(best.style.bottom) + 18 + "px";
        });
        plot.addEventListener("pointerleave", function () { tip.hidden = true; });
      }
      card.querySelectorAll("[data-vg-grow]").forEach(function (el) {
        if (still() || !root.IntersectionObserver) return;
        el.classList.add("vgs-wait");
        var io = new IntersectionObserver(function (e) { if (e[0].isIntersecting) { io.disconnect(); el.classList.remove("vgs-wait"); el.classList.add("vgs-grow"); } }, { threshold: 0.15 });
        io.observe(el);
      });
    }

    return { frame: frame, typeCards: typeCards, finder: finder, placeCard: placeCard, street: street, classCards: classCards, lotArea: lotArea, house: house, calculating: calculating, hurry: hurry, short: T.short, asks: asks, range: range, three: three, heroPicture: heroPicture, actions: actions, sure: sure, built: built, whatIf: whatIf, moneyPanel: moneyPanel, market: market, savedSection: savedSection, openLink: openLink, refresh: refresh, moveTo: moveTo, showList: showList, steady: steady };
  }

  root.ESREALTY_VG_STUDIO = { create: create };
})(typeof window !== "undefined" ? window : globalThis);
