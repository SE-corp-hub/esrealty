/* Value Guide: the small sums behind the redesigned screens. Pure, no DOM, tested in tests/value_guide_studio_node.js.
 *
 * Nothing here decides a price. The price comes from computeEstimate (js/estimator.js); this file only
 *   find        finds a town, barangay or street from what a visitor types
 *   townRates   puts a barangay's BIR rate beside every other barangay of its town
 *   sizeWords   says what a lot size looks like
 *   toDial / fromDial   a slider from 20 sqm to 10 hectares that is still fine at house-lot sizes
 *   steps       splits a finished result into the steps that add up to it, to the peso
 *   changes     lists what a visitor could try in "What if", each as a change of answers
 *   short       a price the way people say it: ₱5.82 million
 *   verdict     where a price of the visitor's own sits against the estimate and its range
 *   sure        how close the estimate can be: good, fair or rough, with the reason for each part
 *   strip       places bank and Pag-IBIG prices on one line so no two dots hide each other
 *   pack / unpack   turns answers into a web address and back, accepting only known answers */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.ESREALTY_VG_TOOLS = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  /* ---- Finding a place ---- */
  var ROMAN = { "1": "I", "2": "II", "3": "III", "4": "IV", "5": "V", "6": "VI", "7": "VII", "8": "VIII", "9": "IX", "10": "X", "11": "XI", "12": "XII" };
  var SHORT = { STO: "SANTO", STA: "SANTA", ST: "STREET", RD: "ROAD", AVE: "AVENUE", POB: "POBLACION", SUBD: "SUBDIVISION", SN: "SAN", HIWAY: "HIGHWAY" };
  function plain(s) {
    return String(s == null ? "" : s).normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
  }
  function words(s) {
    return plain(s).split(" ").filter(function (w) { return w && w !== "BARANGAY" && w !== "BRGY" && w !== "BGY" && w !== "BATANGAS" && w !== "OF"; })
      .map(function (w) { return SHORT[w] || w; });
  }
  /* How well a typed word meets a word of the name: whole, the start of it, a number for its Roman numeral, or no. */
  function meets(typed, word) {
    if (typed === word || ROMAN[typed] === word || ROMAN[word] === typed) return 3;
    return typed.length > 1 && word.indexOf(typed) === 0 ? 2 : word.indexOf(typed) === 0 ? 1 : 0;
  }
  function best(typed, list) {
    var top = 0;
    for (var i = 0; i < list.length; i++) top = Math.max(top, meets(typed, list[i]) - (i ? 0.2 : 0));
    return top;
  }
  /* places: { towns: [[NAME, slug, [[BARANGAY, "street|street"], ...]], ...] } (data/vg-places.json).
     Every typed word must be found. A word met in the town name only is worth less, so "bauan" gives the town first
     and "poblacion bauan" its Poblacion barangays, and a street comes after the barangays that carry the same name. */
  function find(places, query, limit) {
    var typed = words(query);
    if (!typed.length && /\d|[a-z]/i.test(query || "")) typed = plain(query).split(" ").filter(Boolean);
    if (!typed.length || !places || !places.towns) return [];
    var out = [];
    function score(own, wider) {
      var sum = 0, met = false;
      for (var i = 0; i < typed.length; i++) {
        var a = best(typed[i], own), b = wider ? best(typed[i], wider) : 0;
        if (!a && !b) return 0;
        if (a) met = true;
        sum += Math.max(a * 3, b);
      }
      /* the closer the name is to only what was typed, the better */
      return met ? sum / typed.length + 3 / (2 + own.length) : 0;
    }
    places.towns.forEach(function (t) {
      var town = words(t[0]), s = score(town, null);
      /* "Batangas City": BATANGAS is dropped from the words, so typing it finds the city by itself */
      if (!s && /^BATANGAS/.test(plain(t[0])) && /^BATANGAS/.test(plain(query)) && plain(query).split(" ").length < 3) s = 8;
      if (s) out.push({ kind: "town", town: t[0], slug: t[1], barangay: "", street: "", score: s + 2 });
      t[2].forEach(function (b) {
        var own = words(b[0]), bs = score(own, town);
        if (bs) out.push({ kind: "barangay", town: t[0], slug: t[1], barangay: b[0], street: "", score: bs + 1 });
        if (!b[1]) return;
        var place = own.concat(town);
        b[1].split("|").forEach(function (name) {
          var ss = score(words(name), place);
          if (ss) out.push({ kind: "street", town: t[0], slug: t[1], barangay: b[0], street: name, score: ss });
        });
      });
    });
    out.sort(function (a, b) { return b.score - a.score || (a.barangay + a.street < b.barangay + b.street ? -1 : 1); });
    return out.slice(0, limit || 8);
  }

  /* ---- A barangay among its town's barangays ---- */
  function rateOf(row, cls) {
    var v = row && row.other && row.other[cls];
    v = Number(v && typeof v === "object" ? v.value : v);
    if (v > 0) return v;
    var list = [];
    Object.keys((row && row.streets) || {}).forEach(function (k) {
      var c = row.streets[k].classes && row.streets[k].classes[cls], n = c ? Number(c.value) : 0;
      if (n > 0) list.push(n);
    });
    if (!list.length) return 0;
    list.sort(function (a, b) { return a - b; });
    return list[(list.length - 1) >> 1];
  }
  function townRates(muniData, cls, barangay) {
    var rates = [];
    Object.keys((muniData && muniData.barangays) || {}).forEach(function (name) {
      var v = rateOf(muniData.barangays[name], cls);
      if (v > 0) rates.push({ name: name, rate: v });
    });
    rates.sort(function (a, b) { return b.rate - a.rate || (a.name < b.name ? -1 : 1); });
    var here = rates.filter(function (r) { return r.name === barangay; })[0] || null;
    return {
      rates: rates, count: rates.length, here: here ? here.rate : 0,
      /* equal rates share a place */
      rank: here ? rates.filter(function (r) { return r.rate > here.rate; }).length + 1 : 0,
      high: rates.length ? rates[0].rate : 0, low: rates.length ? rates[rates.length - 1].rate : 0
    };
  }

  /* ---- Sizes ---- */
  function round(v, to) { return Math.round(v / to) * to; }
  /* Slider positions 0 to 1000, 20 sqm to 100,000 sqm, each step a round number a person would say. */
  function fromDial(pos, low, high) {
    low = low || 20; high = high || 100000;
    var v = low * Math.pow(high / low, Math.max(0, Math.min(1000, Number(pos) || 0)) / 1000);
    v = v < 100 ? round(v, 5) : v < 500 ? round(v, 10) : v < 1000 ? round(v, 25) : v < 5000 ? round(v, 100) : v < 20000 ? round(v, 500) : round(v, 5000);
    return Math.max(low, Math.min(high, v));
  }
  function toDial(area, low, high) {
    low = low || 20; high = high || 100000;
    var a = Math.max(low, Math.min(high, Number(area) || low));
    return Math.round(1000 * Math.log(a / low) / Math.log(high / low));
  }
  /* 12.5 sqm: one parking space of 2.5 x 5 m. 420 sqm: a basketball court of 28 x 15 m. 7,140 sqm: a football field of 105 x 68 m. */
  function sizeWords(sqm) {
    var a = Number(sqm);
    if (!(a > 0)) return "";
    var side = Math.sqrt(a), about = "about " + Math.round(side) + " m by " + Math.round(a / Math.round(side)) + " m if square";
    var like = a < 210 ? "room for " + Math.max(1, Math.round(a / 12.5)) + " parked cars"
      : a < 378 ? "smaller than a basketball court" : a < 462 ? "the size of a basketball court"
      : a < 6000 ? (Math.round(a / 42) / 10) + " basketball courts" : (Math.round(a / 714) / 10) + " football fields";
    var ha = Math.round(a / 1000) / 10;
    return about.charAt(0).toUpperCase() + about.slice(1) + ", " + like + (a >= 10000 ? " (" + ha + (ha === 1 ? " hectare)" : " hectares)") : "") + ".";
  }

  /* ---- The steps from the BIR rate to the figure ----
     Every step runs from the running total before it to the one after, rounded to the peso, so the steps always add up
     to the result. Kinds: start, more, less, and sum (land or house subtotal, total). */
  function steps(r, say) {
    if (!r || !r.available) return [];
    var money = say.money, fmt = say.fmt, list = [], now = 0;
    function to(key, label, detail, next, kind) {
      next = Math.round(next);
      if (next === now && kind !== "start") return;
      list.push({ key: key, label: label, detail: detail, kind: kind || (next > now ? "more" : "less"), from: now, to: next, add: next - now });
      now = next;
    }
    function sum(key, label, detail) { list.push({ key: key, label: label, detail: detail || "", kind: "sum", from: 0, to: now, add: now }); }
    var pct = function (n) { return (n > 0 ? "+" : "−") + fmt(Math.abs(n)) + "%"; };

    if (r.landMethod === "time-indexed") {
      to("bir", "BIR zonal value of the land", fmt(r.area) + " sqm at " + money(r.birZonalRatePerSqm) + " per sqm", r.birZonalValue, "start");
      to("index", "Yearly change you entered", r.timeIndex ? pct(r.timeIndex.annualPct) + " a year for " + fmt(r.timeIndex.elapsedYears) + " years" : "", r.landValue);
    } else {
      to("bir", "BIR zonal value of the land", fmt(r.area) + " sqm at " + money(r.birZonalRatePerSqm) + " per sqm. This is a tax rate, not a selling price.", r.birZonalValue, "start");
      if (r.planningReference) to("street", "Typical listed street here", "Without a listed street, the " + (r.planningReference.streets === 1 ? "rate of the one listed street" : "middle rate of the " + fmt(r.planningReference.streets) + " listed streets") + " here is used", r.planningReference.ratePerSqm * r.area);
      var corner = r.corner && r.corner.applied ? 1 + r.corner.pct : 1, before = r.landBeforeAdjustments;
      to("market", "From tax rate to market level", "The step from the tax rate to what buyers pay. It is a planning factor, not a record of sales.", before / corner);
      if (corner > 1) to("corner", "Corner lot", pct(r.corner.pct * 100) + " for two road fronts", before);
      var size = Number(r.lotSizeFactor) || 1, site = r.siteAdjustment || { pct: 0 };
      to("size", "Large lot", "Bigger lots sell for less per sqm", before * size);
      to("site", "Road, flood, shape and services", "Your answers about the land come to " + pct(site.pct || 0) + (site.clamped ? ", the most this guide allows" : ""), before * size * (1 + (site.pct || 0) / 100));
      var near = r.placeCalibration;
      to("town", near ? "Check against prices nearby" : "Check for this town", near ? "Corrected from " + fmt(near.records) + " bank and Pag-IBIG " + (r.type === "vacant_lot" ? "lot" : "house") + (near.records === 1 ? " price" : " prices") + (near.level === "street" ? " on this street or subdivision" : " in this barangay") : "Corrected from bank and Pag-IBIG lot prices in the town", r.landValue);
      /* a peso of rounding belongs to the step before it, not to a step of its own */
      if (now !== r.landValue || (list.length > 1 && list[list.length - 1].key === "town" && !r.townCalibration && !near)) {
        if (list[list.length - 1].key === "town" && !r.townCalibration && !near) { list.pop(); now = list[list.length - 1].to; }
        var last = list[list.length - 1];
        last.to = r.landValue; last.add = last.to - last.from; now = r.landValue;
      }
    }
    if (r.improvement > 0) {
      sum("land", "Land", money(Math.round(r.landValue / r.area)) + " per sqm");
      var fresh = Math.round(r.gradedBuildCostPerSqm * r.floorArea * (r.floorsMultiplier || 1)), extras = r.featuresTotal || 0;
      to("house", "House at today's building cost", fmt(r.floorArea) + " sqm at " + money(r.gradedBuildCostPerSqm) + " per sqm", r.landValue + fresh);
      to("age", "Age of the house", pct(-r.depreciatedPct) + " for wear over the years", r.landValue + r.improvement - extras);
      to("extras", "Improvements", "What you ticked, at building cost", r.landValue + r.improvement);
    }
    to("owner", "Title, people living there, inheritance", pct(-(r.ownershipAdjustmentPct || 0)) + " on the total until these are settled", r.total);
    sum("total", "Your estimate", "");
    return list;
  }

  /* ---- Prices the way people say them ---- */
  function short(n) {
    n = Number(n) || 0;
    var sign = n < 0 ? "−" : "", v = Math.abs(n);
    /* three figures are enough to talk about a price, and no more than the estimate can carry */
    var to = function (x, unit) { return sign + "₱" + String(Number(x.toFixed(x >= 100 ? 0 : x >= 10 ? 1 : 2))) + " " + unit; };
    if (v >= 999500000) return to(v / 1e9, "billion");
    if (v >= 999500) return to(v / 1e6, "million");
    return sign + "₱" + round(v, v >= 100000 ? 1000 : v >= 10000 ? 100 : v >= 1000 ? 10 : 1).toLocaleString("en-US");
  }
  function verdict(price, r) {
    if (!(price > 0) || !(r && r.total > 0)) return null;
    return { pct: Math.round((price / r.total - 1) * 100), where: price < r.low ? "below" : price > r.high ? "above" : "inside" };
  }

  /* ---- How close the estimate can be ----
     Three things decide it: how exactly the place was matched, how well such properties did in the monthly check against
     bank and Pag-IBIG prices, and how much the visitor told us. The weakest of the first two sets the ceiling.
     a: the answers. say: { fmt, titleCase, house, streets } where house is the house in words and streets says what the barangay offers to pick
     ("many", "one" rate for every street, or "none").
     Each row: { key, ok, text, screen, label }; screen is the step where the visitor can better it. */
  function sure(r, a, say) {
    var rows = [], fmt = say.fmt, town = say.titleCase(r.municipality), barangay = say.titleCase(r.barangay), depth = r.source.depth, e = r.evidence || { level: "unchecked" };
    var where = depth === 1 ? 2 : depth === 2 ? 1 : 0;
    var why = a.streetSkip ? "You skipped the street" : a.allOther ? "Your street is not on the tax list" : say.streets === "none" ? "The tax list names no street in " + barangay : "";
    rows.push({ key: "place", ok: where === 2, screen: 1, label: where === 2 || say.streets === "none" ? "Change the place" : "Pick the street", at: where < 2 && say.streets === "many" ? "street" : "",
      text: where === 2 ? say.streets === "one" ? "Matched to " + barangay + ", where one rate covers every street" : "Matched to your street" + (r.streetName ? ", " + say.titleCase(r.streetName) : "")
        : where === 1 && why ? why + ", so we used " + (r.planningReference ? "the middle rate of the streets in " + barangay : say.streets === "none" ? "the rate for the whole barangay" : "the rate for other streets in " + barangay)
        : where === 0 && why ? why + ", so we used the middle rate of " + (r.planningReference ? "the streets in " + barangay : depth === 3 ? town : "the province")
        : where === 1 ? "Matched to " + barangay + ", not to a street" + (r.planningReference ? ". We used the middle rate of its listed streets" : a.allOther ? ". We used its rate for streets that are not listed" : "")
        : r.planningReference ? "Matched to " + barangay + ", not to a street. We used the middle rate of its listed streets" : "Matched to " + (depth === 3 ? town : "the province") + " only, because the tax list has no rate for this kind of land in " + barangay });
    var known = true;
    if (r.improvement > 0) {
      known = Number(a.floorArea) > 0 && !(a.assumed && a.assumed.floorArea);
      rows.push({ key: "house", ok: known, screen: 2, label: "Change the house", text: (known ? "You told us the house: " : "We guessed the house: ") + say.house });
    }
    var what = r.type === "vacant_lot" ? "lots" : "houses", off = Math.round((e.medianAbs || 0) * 100), check = 0;
    if (e.level === "checked") {
      check = off <= 20 ? 2 : off <= 35 ? 1 : 0;
      var near = r.placeCalibration;
      rows.push({ key: "check", ok: check === 2, text: (near ? "We corrected it with " + fmt(near.records) + " bank and Pag-IBIG " + (near.records === 1 ? "price" : "prices") + (near.level === "street" ? " on this street or subdivision" : " in this barangay") + ". " : "") + "Half of the " + fmt(e.records) + " " + what + " we checked " + (near ? "this way " : e.nearby === false ? "without prices nearby " : "") + "were " + (check === 2 ? "within " + off + "% of their bank or Pag-IBIG price" : "more than " + off + "% away from their bank or Pag-IBIG price") });
    } else rows.push({ key: "check", ok: false, text: e.level === "low" ? "We found too few prices of this kind of land to check it against" : "Not yet checked against real prices" });
    var skipped = ["titleStatus", "occupancy", "inheritanceStatus"].filter(function (k) { return !a[k] || a[k] === "not_sure"; }).length;
    rows.push({ key: "owner", ok: !skipped, screen: 2, label: "Answer the title questions", text: skipped ? "You skipped " + (skipped === 3 ? "the 3 questions" : skipped + " of 3 questions") + " on the title and who lives there. They can lower the price" : "You told us about the title and who lives there" });
    var level = !where || !check ? 1 : where === 2 && check === 2 && known ? 3 : 2;
    return { level: level, rows: rows };
  }

  /* ---- What if ----
     a: the answers now. Each item: { key, side: "up" | "down", label, note, set }. `down` holds what a "Not sure" answer
     may still turn out to be. Features come from the calculator's own list, at its own cost. */
  function changes(a, features) {
    var list = [], house = a.type === "house_lot";
    function add(key, side, label, note, set) { list.push({ key: key, side: side, label: label, note: note, set: set }); }
    if (a.titleStatus === "titled_previous" || a.titleStatus === "tax_declaration") add("title", "up", a.titleStatus === "titled_previous" ? "Title moved into your name" : "Land titled in your name", "Needs the deed, taxes and the Registry of Deeds", { titleStatus: "titled_self" });
    if (a.inheritanceStatus === "pending") add("estate", "up", "Estate settlement finished", "The heirs sign and the estate tax is paid", { inheritanceStatus: "settled" });
    if (a.occupancy === "informal_settlers") add("people", "up", "Informal settlers have moved", "Takes time and a lawful process", { occupancy: "empty" });
    else if (a.occupancy === "tenants" || a.occupancy === "caretaker") add("people", "up", "Empty and ready to view", "After the lease or stay ends", { occupancy: "empty" });
    if (a.rightOfWay === "Landlocked" || a.rightOfWay === "Shared right of way") add("way", "up", "Own way in from the road", "A registered right of way or a bought strip", { rightOfWay: "Direct road access" });
    if (a.utilities === "Partial" || a.utilities === "None") add("utilities", "up", "Power and water connected", "", { utilities: "Full power & water" });
    if (a.elevation === "Below road level") add("fill", "up", "Lot filled to road level", "The cost of filling is not taken off", { elevation: "At road level" });
    if (house && a.condition === "repair") add("repair", "up", "House repaired", "The cost of repairs is not taken off", { condition: "good" });
    if (house) Object.keys(features || {}).forEach(function (key) {
      if ((a.features || []).indexOf(key) === -1) add("add " + key, "up", features[key].label, "", { feature: key });
    });
    var unsure = function (v) { return !v || v === "not_sure"; };
    if (unsure(a.titleStatus)) add("title old", "down", "Title still in the previous owner's name", "", { titleStatus: "titled_previous" });
    if (unsure(a.titleStatus)) add("title none", "down", "Only a tax declaration, no title", "", { titleStatus: "tax_declaration" });
    if (unsure(a.inheritanceStatus)) add("estate open", "down", "Inherited and not yet settled", "", { inheritanceStatus: "pending" });
    if (unsure(a.occupancy)) add("people in", "down", "Tenants or family living there", "", { occupancy: "tenants" });
    if (a.floodRisk !== "Flood-prone") add("flood", "down", "Floods most years", "", { floodRisk: "Flood-prone" });
    if (a.rightOfWay !== "Shared right of way" && a.rightOfWay !== "Landlocked") add("shared", "down", "Way in shared with a neighbor", "", { rightOfWay: "Shared right of way" });
    return list;
  }
  /* The answers with some of those changes made. */
  function applied(a, picked) {
    var out = {}, k;
    for (k in a) if (Object.prototype.hasOwnProperty.call(a, k)) out[k] = a[k];
    out.features = (a.features || []).slice();
    picked.forEach(function (c) {
      Object.keys(c.set).forEach(function (key) {
        if (key === "feature") { if (out.features.indexOf(c.set.feature) === -1) out.features.push(c.set.feature); }
        else out[key] = c.set[key];
      });
    });
    return out;
  }

  /* ---- Bank prices on one line ----
     records with pricePerSqmLot; mine = the guide's own rate. Returns dots { x: 0 to 100, row, record } and how many lie
     past the end of the line. `wide` is the width of a dot in the same 0 to 100. */
  function strip(records, mine, median, wide) {
    var rates = records.map(function (r) { return Number(r.pricePerSqmLot); }).filter(function (v) { return v > 0; }).sort(function (a, b) { return a - b; });
    if (!rates.length) return null;
    var end = Math.max(mine || 0, median || 0, rates[Math.min(rates.length - 1, Math.floor(rates.length * 0.9))]) * 1.12;
    var step = Math.pow(10, Math.floor(Math.log(end) / Math.LN10));
    step = end / step > 5 ? step * 2 : end / step > 2 ? step : step / 2;
    var max = Math.ceil(end / step) * step, rows = [], dots = [], beyond = 0;
    records.slice().sort(function (a, b) { return a.pricePerSqmLot - b.pricePerSqmLot; }).forEach(function (rec) {
      var v = Number(rec.pricePerSqmLot);
      if (!(v > 0)) return;
      if (v > max) { beyond++; return; }
      var x = 100 * v / max, row = 0;
      while (rows[row] != null && x - rows[row] < (wide || 2.6)) row++;
      rows[row] = x;
      dots.push({ x: x, row: row, record: rec });
    });
    var ticks = [];
    for (var t = 0; t <= max + 1e-6; t += step) ticks.push(t);
    if (ticks.length > 6) ticks = ticks.filter(function (v, i) { return i % 2 === 0; });
    return { max: max, dots: dots, rows: rows.length, beyond: beyond, ticks: ticks, mine: mine ? 100 * Math.min(1, mine / max) : null, median: median ? 100 * Math.min(1, median / max) : null };
  }

  /* ---- Answers as an address ----
     known: the lists of allowed answers, by name. What is not on a list is left out, so a changed link can never put a
     strange word in the calculator. No name, phone or e-mail ever goes in. */
  var NAMES = { type: "type", municipalitySlug: "town", barangay: "brgy", streetKey: "street", classification: "use", purpose: "for", occupancy: "live", titleStatus: "title", inheritanceStatus: "heir",
    construction: "build", floors: "floors", ageBand: "age", condition: "cond", community: "area", floodRisk: "flood", roadAccess: "road", frontage: "front", lotShape: "shape", rightOfWay: "way", elevation: "level", utilities: "util" };
  var HOUSE = ["construction", "floors", "ageBand", "condition"];
  function pack(a, known) {
    var out = ["guide=1"], house = a.type === "house_lot";
    function put(name, v) { out.push(name + "=" + encodeURIComponent(v)); }
    Object.keys(NAMES).forEach(function (key) {
      if (!a[key] || (!house && HOUSE.indexOf(key) !== -1)) return;
      if (known[key]) { var at = known[key].indexOf(a[key]); if (at !== -1) put(NAMES[key], at); }
      else put(NAMES[key], a[key]);
    });
    if (a.area > 0) put("sqm", a.area);
    if (a.allOther) put("other", 1);
    if (a.corner) put("corner", 1);
    if (a.salePrice > 0) put("price", a.salePrice);
    if (house && Number(a.floorArea) > 0) put("floor", a.floorArea);
    if (house && a.features && a.features.length) put("extra", a.features.map(function (f) { return known.features.indexOf(f); }).filter(function (i) { return i !== -1; }).join("."));
    return out.join("&");
  }
  function unpack(query, known) {
    var q = {}, a = {};
    String(query || "").replace(/^[^?]*\?/, "").split("&").forEach(function (pair) {
      var at = pair.indexOf("="), v = at === -1 ? "" : pair.slice(at + 1);
      try { q[pair.slice(0, at === -1 ? pair.length : at)] = decodeURIComponent(v.replace(/\+/g, " ")); } catch (e) { /* a broken link part is skipped */ }
    });
    if (q.guide !== "1") return null;
    Object.keys(NAMES).forEach(function (key) {
      var v = q[NAMES[key]];
      if (v == null || v === "") return;
      if (known[key]) { if (/^\d{1,2}$/.test(v) && known[key][Number(v)] != null) a[key] = known[key][Number(v)]; }
      else if (v.length <= 120) a[key] = v;
    });
    var num = function (v, lo, hi) { v = Number(v); return isFinite(v) && v >= lo && v <= hi ? v : null; };
    var sqm = num(q.sqm, 20, 100000), floor = num(q.floor, 1, 100000), price = num(q.price, 1, 1000000000);
    if (sqm) a.area = sqm;
    if (floor) a.floorArea = String(floor);
    if (price) a.salePrice = price;
    a.allOther = q.other === "1"; a.corner = q.corner === "1";
    a.features = String(q.extra || "").split(".").filter(function (v) { return /^\d{1,2}$/.test(v); }).map(function (v) { return known.features[Number(v)]; }).filter(function (v, i, all) { return v && all.indexOf(v) === i; });
    return a.municipalitySlug && /^[a-z0-9-]{2,60}$/.test(a.municipalitySlug) && a.type ? a : null;
  }

  return { find: find, townRates: townRates, rateOf: rateOf, sizeWords: sizeWords, toDial: toDial, fromDial: fromDial, steps: steps, short: short, verdict: verdict, sure: sure, changes: changes, applied: applied, strip: strip, pack: pack, unpack: unpack };
});
