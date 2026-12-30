/* Office Value Guide: its questions, its words and how the page looks.
 *
 * One page. The questions are on the left, the figure on the right moves with every answer (on a phone it stays at the
 * top), and why it says so is underneath. Nothing is priced here: js/value_guide_flow.js works out the figure, on top of
 * the same calculator the website uses. js/app.js feeds the page and does the taps. */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.ESREALTY_OFFICE_GUIDE = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  var N = function (v) { v = Number(v); return isFinite(v) ? v : 0; };
  function list(words) { return words.length < 2 ? words.join("") : words.slice(0, -1).join(", ") + " and " + words[words.length - 1]; }

  /* The ten questions of value_guide_flow.js, asked the way a person would. Its own names stay in the printed report. */
  var ASKS = {
    lotShape: ["Shape of the lot", { "0": "Square or a box", "-150": "A little uneven", "-300": "Uneven", "-500": "Very uneven, or cut like a pie" }],
    terrain: ["Is it flat?", { "0": "Flat", "-700": "It slopes" }],
    elevation: ["Beside the road, it is", { "0": "Level with the road", "-700": "Lower than the road" }],
    frontage: ["Width at the road", { "-100": "Narrow, about 6 m", "0": "Normal, about 12 m", "150": "Wide, about 20 m" }],
    roadAccess: ["The road to it", { "-200": "Rough, or no real road", "0": "Normal", "50": "Paved barangay road", "200": "Paved and wide, straight to the highway" }],
    floodRisk: ["Does it flood?", { "0": "Not that we know", "-150": "In heavy rain", "-300": "Every rainy season", "-500": "Often" }],
    utilities: ["Water, power and drains", { "0": "What is there now", "50": "Paved way in, with drains", "200": "A new road or project is coming" }],
    titleDoc: ["The title", { titled_self: "Clean, in the owner’s name", titled_previous: "In an earlier owner’s name", tax_declaration: "Tax declaration only" }],
    inheritance: ["Was it inherited?", { settled: "No, or already settled", pending: "Yes, and not settled yet" }],
    ownership: ["Who is living there?", { empty: "The owner, or nobody", caretaker: "A caretaker", tenants: "Tenants", informal_settlers: "Informal settlers" }]
  };
  var LAND = { RR: "Homes", CR: "Shops and offices", I: "Factories and warehouses", A50: "Farm" };
  var BUILT = { wood_prefab: "Wood or prefab", mixed_chb: "Hollow blocks", rca_steel: "Reinforced concrete or steel" };
  var AGES = { "0-5": "5 years or newer", "6-10": "6 to 10 years", "11-20": "11 to 20 years", "21-30": "21 to 30 years", "31plus": "Over 30 years" };
  var SALES = [["private-resale", "The owner"], ["developer", "A developer"], ["unknown", "I do not know"]];
  var STAGES = [["just_checking", "Only checking the value"], ["ready_to_sell", "Getting ready to sell"], ["already_listed", "Already for sale"], ["have_a_buyer", "Has a buyer"]];
  var SURE = ["", ["Only a rough first idea", "Check it against real sales before anyone agrees on a price."], ["Good enough to plan with", "We are fairly sure, not certain."], ["A close estimate", "The place, the property and the price check all agree well."]];

  /* What must be answered before there is a figure. The street can be skipped, but on purpose. */
  function missing(f) {
    return [[f.municipality, "the town"], [f.barangay, "the barangay"], [!f.barangay || f.streetKey || f.allOther || f.streetSkip, "the street"], [f.classification, "the kind of land"], [N(f.area) > 0, "the lot size"]].filter(function (x) { return !x[0]; }).map(function (x) { return x[1]; });
  }
  function answered(f, questions) { return questions.filter(function (q) { return f[q.input] != null && f[q.input] !== ""; }).length; }
  function share(bp) { return bp ? (bp > 0 ? "+" : "−") + Math.abs(bp / 100) + "%" : ""; }
  /* Why there is no figure, in words anyone can act on. */
  function noFigure(reason) {
    if (reason === "no-data") return "The government has no rate for this kind of land here, and we do not guess. Try another kind of land.";
    if (reason === "municipality-not-found") return "We do not have the government rates for this town yet.";
    if (reason === "integrity-fail") return "Our own check of the sum did not add up, so we do not show it. Tell us what you typed.";
    if (reason === "connection") return "The price list did not load. Check your internet, then change any answer to try again.";
    return "One of the answers does not fit. Look through them once more.";
  }

  function painter(h) {
    var esc = h.esc, T = h.tools;
    function option(v, label, now) { return '<option value="' + esc(v) + '"' + (String(v) === String(now == null ? "" : now) ? " selected" : "") + ">" + esc(label) + "</option>"; }
    function pick(key, label, options, now, first, hint) {
      return '<div class="field"><label for="vg-' + key + '">' + label + '</label><select class="input" id="vg-' + key + '" data-vg-set="' + key + '">' + (first ? option("", first, now) : "") + options.map(function (o) { return option(o[0], o[1], now); }).join("") + "</select>" + (hint ? '<p class="field-hint">' + hint + "</p>" : "") + "</div>";
    }
    function num(key, label, now, hint, ph) { return '<div class="field"><label for="vg-' + key + '">' + label + '</label><input class="input input-num" type="text" inputmode="decimal" id="vg-' + key + '" data-vg-set="' + key + '" value="' + esc(now || "") + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : "") + ">" + (hint ? '<p class="field-hint">' + hint + "</p>" : "") + "</div>"; }
    function text(key, label, now, ph) { return '<div class="field"><label for="vg-' + key + '">' + label + '</label><input class="input" type="text" id="vg-' + key + '" data-vg-set="' + key + '" value="' + esc(now || "") + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : "") + "></div>"; }
    function tick(on, attr, label) { return '<button type="button" class="btn btn-ghost opt' + (on ? " on" : "") + '" aria-pressed="' + !!on + '" ' + attr + ">" + label + "</button>"; }

    /* ---- the questions ---- */
    /* The town, the barangay and the street. Only the lists after the one just used are ever redrawn. */
    function lists(d) {
      var f = d.form, all = d.barangayOptions || [];
      return pick("barangay", "Barangay", all.map(function (b) { return [b, h.title(b)]; }), f.barangay, f.municipality ? (all.length ? "Choose" : "Loading") : "Choose the town first") + '<div data-guide-street>' + street(d) + "</div>";
    }
    function street(d) {
      var f = d.form, streets = d.streetOptions || [];
      if (!f.barangay) return "";
      if (!streets.length) return '<div class="field"><label>Street</label><p class="office-lead-in">' + (d.streetOther ? "The tax list has one rate for this whole barangay, so there is no street to choose." : "The tax list names no street here.") + "</p></div>";
      var now = f.streetKey || (f.allOther ? "_other" : f.streetSkip ? "_skip" : "");
      return pick("streetKey", "Street", [["_other", "It is not on this list"], ["_skip", "I do not know, skip it"]].concat(streets.map(function (s) { return [s.key, h.title(s.name)]; })), now, "Choose");
    }
    function house(d, config) {
      var f = d.form;
      if (f.type !== "house_lot") return "";
      return '<h2>What is the house like?</h2><div class="office-pair">' + num("floorArea", "Floor area, sqm", f.floorArea, "Empty means 60% of the lot.") +
        pick("floors", "Floors", (config.floors || []).map(function (x) { return [x.key, x.label]; }), f.floors) +
        pick("construction", "Built of", Object.keys(config.construction || {}).map(function (k) { return [k, BUILT[k] || config.construction[k].label]; }), f.construction) +
        pick("ageBand", "How old", (config.ageBands || []).map(function (x) { return [x.key, AGES[x.key] || x.label]; }), f.ageBand) + "</div>" +
        "<h3>What else is there?</h3>" + '<div class="office-opts">' + Object.keys(config.features || {}).map(function (k) { return tick(f.features.indexOf(k) >= 0, 'data-vg-feature="' + esc(k) + '"', esc(config.features[k].label) + ", " + h.money(config.features[k].cost)); }).join("") + "</div>";
    }
    function asks(d, flow) {
      var f = d.form;
      return "<p>Each answer moves the price of the land by the share beside it. Leave what you do not know.</p>" + '<div class="office-pair">' + flow.QUESTIONS.map(function (q) {
        var factor = flow.FACTORS.filter(function (x) { return x.id === q.factorId; })[0], say = ASKS[q.factorId === "infrastructure" ? "utilities" : q.factorId] || [q.label, {}];
        return pick(q.input, say[0], factor.options.map(function (o) { return [o.value, (say[1][o.value] || o.label) + (o.bp ? " (" + share(o.bp) + ")" : "")]; }), f[q.input], "Not sure");
      }).join("") + "</div>";
    }
    function form(d, ref, flow) {
      var f = d.form, config = ref.config, n = answered(f, flow.QUESTIONS);
      return '<form class="office-calc-form office-form" data-guide-form novalidate><h2>Where is it?</h2>' +
        '<div class="guide-find"><div class="field"><label for="vg-find">Type the barangay, street or town</label><input class="input" id="vg-find" type="search" autocomplete="off" data-guide-find placeholder="Poblacion 1 Bauan" aria-describedby="vg-found"></div><div id="vg-found" class="guide-found" data-guide-found aria-live="polite"></div></div>' +
        '<div class="office-pair" data-guide-place>' + place(d, ref) + "</div>" +
        '<h2>What is it?</h2><div class="office-opts" role="group" aria-label="What is it?">' + tick(f.type !== "house_lot", 'data-vg-type="vacant_lot"', "A lot with nothing on it") + tick(f.type === "house_lot", 'data-vg-type="house_lot"', "A house and lot") + "</div>" +
        '<div class="office-pair">' + num("area", "Lot size, sqm", f.area) + pick("classification", "The land is for", flow.CLASSIFICATIONS.map(function (c) { return [c.value, LAND[c.value] || c.label]; }), f.classification) + "</div>" +
        '<div class="office-opts">' + tick(f.corner, 'data-vg-check="corner"', "It is on a corner (" + share(250) + ")") + "</div>" +
        "<div data-guide-house>" + house(d, config) + "</div>" +
        h.fold("The lot and its papers" + (n ? ", " + n + " of " + flow.QUESTIONS.length + " answered" : ""), asks(d, flow), n > 0, "data-guide-asks") +
        h.fold("A price, to see the taxes", "<p>The taxes go in the PDF. The price never changes our figure.</p>" + '<div class="office-pair">' + num("salePrice", "Price asked or offered, pesos", f.salePrice) + pick("saleContext", "Who is selling", SALES, f.saleContext) + (f.saleContext === "developer" ? num("developerFees", "Other charges the developer quoted, pesos", f.developerFees) : "") + "</div>", !!f.salePrice, "data-guide-price") +
        h.fold("Names on the PDF", '<div class="office-pair">' + text("preparedFor", "Prepared for", d.preparedFor, "Maria Santos") + text("preparedBy", "Prepared by", d.preparedBy) + pick("purpose", "What it is for", (config.purposes || []).map(function (p) { return [p, p]; }), f.purpose) + (f.purpose === "Selling" ? pick("saleStage", "Where they are now", STAGES, f.saleStage, "Not asked") : "") + "</div>", !!d.preparedFor, "data-guide-names") + "</form>";
    }
    function place(d, ref) { return pick("municipality", "Town or city", ref.municipalities.map(function (m) { return [m.name, h.title(m.name)]; }).sort(function (a, b) { return a[1] < b[1] ? -1 : 1; }), d.form.municipality, "Choose") + '<div class="guide-lists" data-guide-lists>' + lists(d) + "</div>"; }

    /* ---- the figure ---- */
    function ok(r) { return !!(r && r.available && r.integrity && r.integrity.ok); }
    function top(d) {
      var need = missing(d.form), r = d.result;
      if (need.length) return "<span>It is worth about</span><b>Not yet</b><em>Still to choose: " + list(need) + ".</em>";
      if (d.error) return "<span>It is worth about</span><b>No figure</b><em>" + noFigure(d.error) + "</em>";
      if (!r) return "<span>It is worth about</span><b>One moment</b><em>Reading the price list.</em>";
      return '<span>It is worth about</span><b data-guide-total="' + r.total + '">' + T.short(r.total) + "</b><em>Most likely between " + T.short(r.low) + " and " + T.short(r.high) + ".</em>";
    }
    function more(d, sending) {
      var r = d.result;
      if (missing(d.form).length || d.error || !ok(r)) return '<p class="dim">The figure moves with every answer. It is an estimate to plan with, not an appraisal.</p>';
      return h.facts([["The land", h.money(r.landValue)], ["The house", r.improvement > 0 ? h.money(r.improvement) : ""], ["A sqm of land", h.money(Math.round(r.landValue / r.area))], ["Ask for about", h.money(r.recommendedAskingPrice)], ["The government’s tax value", h.money(r.birZonalValue)]]) +
        '<div class="office-buttons"><button type="button" class="btn ' + (sending ? "btn-ghost" : "btn-primary") + '" data-vg-pdf>' + h.icon("download", 16) + ' Download the PDF</button></div><p class="dim guide-note">An estimate to plan with, not an appraisal. ' + (d.fromLead ? "" : "Nothing is sent to anyone.") + "</p>";
    }

    /* ---- why it says so ---- */
    function sureness(d) {
      var f = d.form, r = d.result, age = AGES[f.ageBand] || "";
      var a = { allOther: f.allOther, streetSkip: f.streetSkip, floorArea: f.floorArea, titleStatus: f.titled, occupancy: f.occupancy, inheritanceStatus: f.estate_settled };
      return T.sure(r, a, { fmt: h.n, titleCase: h.title, house: r.improvement > 0 ? h.n(r.floorArea) + " sqm, " + (f.ageBand === "0-5" ? age.toLowerCase() : age.toLowerCase() + " old") : "", streets: (d.streetOptions || []).length ? "many" : d.streetOther ? "none" : "" });
    }
    function moved(d, flow) {
      var r = d.result, rows = [];
      ((r.referenceModel || {}).sections || []).forEach(function (s) {
        if (!s.assessed || !s.bp) return;
        var q = flow.QUESTIONS.filter(function (x) { return x.factorId === s.id; })[0], f = flow.FACTORS.filter(function (x) { return x.id === s.id; })[0], say = q && ASKS[s.id === "infrastructure" ? "utilities" : s.id];
        var o = q ? d.form[q.input] : "";
        rows.push([s.id === "cornerExposure" ? "It is on a corner" : s.id === "zonalRecency" ? "The government’s list is a few years old" : say ? say[0].replace("?", "") + ": " + String(say[1][o] || "").replace(/^./, function (c) { return c.toLowerCase(); }) : f.label, share(s.bp)]);
      });
      return rows;
    }
    function lines(rows) { return '<ul class="office-ranks">' + rows.map(function (x) { return "<li><div><b>" + x[0] + "</b>" + (x[2] ? "<span>" + x[2] + "</span>" : "") + "</div><b>" + x[1] + "</b></li>"; }).join("") + "</ul>"; }
    function why(d, flow, x) {
      var r = d.result;
      if (missing(d.form).length || d.error || !ok(r)) return "";
      var s = sureness(d), t = SURE[s.level], rows = moved(d, flow), net = (r.referenceModel || {}).net || 0, near = r.comparableSummary, ads = d.comparables || [];
      var watch = [r.hazard && r.hazard.taalZone ? "<span data-vg-hazard>It may be in the Taal danger zone.</span> Check it on " + '<a href="' + esc(r.hazard.url) + '" target="_blank" rel="noopener">HazardHunterPH</a>.' : "", (r.referenceModel || {}).netClamped ? "The lot has many problems. We take off 15% at most, so the real price may be lower still." : ""].filter(Boolean);
      return '<section data-guide-sure="' + s.level + '" data-vg-evidence="' + esc((r.evidence || {}).level || "") + '"><h2>' + t[0] + "</h2><p>" + t[1] + (r.validity ? ' <span data-vg-valid>Look again after ' + esc(h.day(r.validity.reviewAfter)) + ".</span>" : "") + '</p><ul class="guide-sure">' +
        s.rows.map(function (q) { return '<li class="' + (q.ok ? "is-ok" : "is-no") + '">' + h.icon(q.ok ? "check" : "alert", 18) + "<span>" + esc(q.text) + ".</span></li>"; }).join("") + watch.map(function (w) { return '<li class="is-no">' + h.icon("alert", 18) + "<span>" + w + "</span></li>"; }).join("") + "</ul></section>" +
        h.fold("How we got it", "<p>We start from the government’s tax rate for the land, " + h.money(r.birZonalRatePerSqm) + " a sqm, and step it up to what land sells for" + (r.improvement > 0 ? ". Then we add what the house would cost to build, less its age" : "") + ".</p>" +
          lines([["The land", h.money(r.landValue), h.n(r.area) + " sqm at " + h.money(Math.round(r.landValue / r.area)) + " a sqm"]].concat(r.improvement > 0 ? [["The house", h.money(r.improvement), h.n(r.floorArea) + " sqm" + (r.depreciatedPct > 0 ? ", " + Math.round(r.depreciatedPct) + "% off for its age" : "")]] : []).concat([["All together", h.money(r.total), "Most likely between " + h.money(r.low) + " and " + h.money(r.high)]])) +
          "<p>The government’s tax value, " + h.money(r.birZonalValue) + ", is used for taxes. It is not what the property sells for.</p>" +
          (rows.length ? "<h3>What your answers did to the land price</h3>" + lines(rows.concat([["Together", share(Math.round(net * 10000)) || "No change"]])) : "")) +
        h.fold("Our own homes and lots for sale near it", ads.length ? "<p>" + (ads.length === 1 ? "One is" : ads.length + " are") + " for sale in this town" + (near && near.medianPricePerSqm ? ", most near " + h.money(near.medianPricePerSqm) + " a sqm" : "") + ". These are asking prices, and they do not change our figure.</p>" + lines(((near && near.records) || ads).slice(0, 8).map(function (a) { return [esc(a.title || a.id || "Listing"), h.money(a.price)]; })) : "<p>" + (d.comparables ? "We have none in this town yet." : "Looking.") + "</p>") +
        h.fold("The full method, for an appraiser", '<div data-vg-reference-status><p><b>Government list:</b> ' + esc(x.status.label) + ". In force since " + esc(x.status.scheduleEffectiveDate || "a date we do not have") + ". Last checked: " + esc(x.status.successfullyVerifiedOn || "not yet") + ".</p></div><p><b>Checked against sales:</b> " + esc((r.evidence || {}).text || "Not yet.") + "</p>" + (r.trend ? "<p data-vg-trend><b>Prices in this town:</b> " + esc(r.trend.text) + "</p>" : "") + '<div class="guide-method">' + flow.reportSections(r, x.est, ads) + "</div><p>Figures " + esc(r.dataVersion) + ", method " + esc(r.calculationVersion) + ".</p>");
    }

    /* ---- opened from a customer's request ---- */
    function request(l, x) {
      if (!l) return "";
      var step = x.sent ? "The report was sent." : !x.verified ? "Call them first, then press Called and confirmed on their page." : x.pdfDone ? "The PDF is on your device. Attach it to the email and send it." : "Check the answers, then download the PDF.";
      return '<div class="office-now guide-request" data-vg-lead-finish="' + esc(l.id) + '"><b>For ' + esc(l.name || "this customer") + "</b><p>" + step + '</p><div class="office-buttons">' + x.mail +
        (x.verified && !x.sent && x.canEdit ? '<button type="button" class="btn btn-ghost" data-vg-finish-sent="' + esc(l.id) + '">' + h.icon("check", 16) + " I sent it</button>" : "") + '<button type="button" class="btn btn-ghost" data-vg-back-lead="' + esc(l.id) + '">Back to their page</button></div></div>';
    }
    /* Our figures beside what the closed ones really sold for. */
    function ledger(acc) {
      var p = function (v) { return (v < 0 ? "−" : "+") + Math.abs(Math.round(v * 100)) + "%"; };
      return h.fold("How close were we?", acc.n ? "<p>" + (acc.n === 1 ? "One sale has" : acc.n + " sales have") + " a final price. We were usually " + Math.round(acc.medianAbs * 100) + "% away.</p>" + '<ul class="office-ranks">' + acc.rows.slice(0, 30).map(function (r) { return "<li><div><b>" + esc(r.name) + "</b><span>We said " + h.money(r.guide) + ". It sold for " + h.money(r.price) + ".</span></div><b>" + p(r.error) + "</b></li>"; }).join("") + "</ul>"
        : "<p>No sale has a final price yet. When a client who came from the Value Guide closes, type the final price on their page, and it shows here.</p>", false, "data-vg-ledger");
    }
    function found(hits, ready) {
      return hits.length ? hits.map(function (x, i) { return '<button type="button" class="guide-hit" data-guide-hit="' + i + '"><b>' + esc(h.title(x.street || x.barangay || x.town)) + "</b><span>" + (x.kind === "town" ? "Town or city" : x.kind === "street" ? "Street in " + esc(h.title(x.barangay) + ", " + h.title(x.town)) : "Barangay in " + esc(h.title(x.town))) + "</span></button>"; }).join("")
        : "<p>" + (ready ? "No place by that name on the Batangas lists. Try the town, then choose the barangay." : "The list of places did not load. Choose from the lists below.") + "</p>";
    }
    return { form: form, place: place, lists: lists, street: street, house: house, top: top, more: more, why: why, request: request, ledger: ledger, found: found };
  }
  return { ASKS: ASKS, LAND: LAND, BUILT: BUILT, AGES: AGES, SALES: SALES, STAGES: STAGES, missing: missing, answered: answered, noFigure: noFigure, share: share, painter: painter };
});
