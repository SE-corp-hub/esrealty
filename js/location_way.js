/* Paid Location Business Report: how customers get to the spot.
 *
 * Reads `report.access`, which tools/location/access.py works out on the road network: the nearest road a
 * car can use, the way in from the main road, who can walk there, and the places within a walk that bring
 * people. This file puts it into plain words, once, so the page, the PDF, the spreadsheet and the quick
 * report say the same. The levels:
 *   road     a road at the lot (40 m or less from its middle)     setback  behind the first row of lots (120 m)
 *   track    only a dirt track                                    path     only a footpath
 *   off      no road: the nearest is up to 400 m away             none     nothing within 400 m
 * It also reads the country's road pictures (data/location-snapshot/ways, made by ways.py), so the pin step of
 * the page can tell a customer before they pay that a pin has no road. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ESREALTY_LR_WAY = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  // Two-lane concrete farm road, the average the Department of Agriculture gave in November 2025: about
  // \u20b115 million a kilometre. A narrow or gravel road costs far less, so it is always "up to".
  var ROAD_COST = 15000, ROAD_COST_SRC = "Department of Agriculture average for farm-to-market roads, 2025";

  function n(v) { v = Number(v); return isFinite(v) ? v : 0; }
  function nf(v) { return String(Math.round(n(v))).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function low(s) { s = String(s || ""); return s.charAt(0).toLowerCase() + s.slice(1); }
  /* "300 m", "1 km", "1.3 km": how every distance of the report is written. */
  function dist(m) { m = n(m); return m < 1000 ? nf(m) + " m" : (Math.round(m / 100) / 10) + " km"; }
  function reach(km) { return dist(Math.round(n(km) * 1000)); }
  function of(r) { return (r && r.access) || null; }
  function roadName(x) { return x ? x.name || "a " + low(x.label || "road") : "a road"; }
  function open(a) { return !!a && (a.level === "road" || a.level === "setback"); }

  /* What the customer said about the road, against what the map shows. */
  var SAID = { "Main road": 1, "Barangay road": 1, "Narrow street or alley": 1 };
  function clash(a, lot) {
    var said = (lot && lot.road) || ""; if (!a) return "";
    if (SAID[said] && (a.level === "off" || a.level === "none")) return "map";      // the customer has a road, the map has none
    if (said === "Main road" && open(a) && !/^(trunk|primary|secondary|tertiary)$/.test((a.road || {})["class"])) return "small";
    if (said === "No road yet" && open(a)) return "said";                            // the map has a road, the customer has none
    return "";
  }
  /* True when nobody can reach the spot by road: the map shows none and the customer does not say otherwise. */
  function noRoad(a, lot) {
    var said = (lot && lot.road) || ""; if (said === "No road yet") return true;
    return !!a && !SAID[said] && !a.no_cars && (a.level === "off" || a.level === "none" || a.level === "path");
  }

  /* The question "Can customers get there?": a mark and one short answer. */
  function answer(r, lot) {
    var a = of(r), d = (a && a.road) || {}, c = clash(a, lot), from = town(a);
    if (!a) return (lot && lot.road) === "No road yet" ? { level: "problem", text: "You said there is no road yet. Settle the way in before anything else." } : { level: "check", text: "No road figure for this spot. Check that a tricycle and a car can reach it." };
    if (c === "map") return { level: "check", text: "You said the lot is on a road. The map shows none nearer than " + dist(d.m) + ". Check that the pin sits on the lot." };
    if (c === "said") return { level: "problem", text: "You said there is no road yet. The map shows one " + dist(d.m) + " away: ask who owns the land between." };
    if (a.no_cars && (a.level === "road" || a.level === "setback" || a.level === "path" || a.level === "track")) return { level: "careful", text: "Only on foot or by motorcycle. The map shows no roads for cars here." };
    if (a.level === "none") return { level: "problem", text: d.m ? "No road on the map. The nearest is " + dist(d.m) + " away." : "No road is on the map near the spot." };
    if (a.level === "off") return { level: "problem", text: "No road reaches the pin. The nearest is " + dist(d.m) + " away" + (a.blocked ? ", with " + a.blocked.what + " in between." : ".") };
    if (a.level === "path") return { level: "problem", text: "Only a footpath reaches it. " + (d.m ? "The nearest road is " + dist(d.m) + " away." : "") };
    if (a.level === "track") return { level: "careful", text: "Only a dirt track reaches it, so rain can cut it off." };
    var bad = d.private ? "The map marks " + (d.name || "the road") + " as private, so ask who may enter." : a.cut_off ? "The map shows no link from this road to a main road. Drive it once to check." : a.level === "setback" ? "It stands " + dist(d.m) + " back from " + roadName(d) + ", so people cannot see it from the road." : a.dead_end ? "Yes, but the road ends just past it, so only people who live there pass." : "";
    if (bad) return { level: "careful", text: bad };
    var main = a.main && a.main.m === 0;
    return { level: "good", text: main ? "Yes. It is on " + roadName(d) + ", a main road." : "Yes, by " + roadName(d) + (a.main ? ", " + dist(a.main.m) + " from " + (a.main.name && a.main.name !== d.name ? a.main.name : "the main road") : "") + (from && !a.main ? ", " + from : "") + "." };
  }
  function town(a) { var t = (a && a.town) || {}; return t.min ? t.min + " minutes from " + t.name + " centre" : ""; }

  /* The finding of the section, as its heading. */
  function head(r) {
    var a = of(r), d = (a && a.road) || {}; if (!a) return "How customers get there";
    if (a.no_cars && a.level !== "off" && a.level !== "none") return "Customers come on foot: no roads for cars here";
    if (a.level === "none") return d.m ? "No road reaches this spot: the nearest is " + dist(d.m) + " away" : "No road is on the map here";
    if (a.level === "off") return "No road reaches this pin: the nearest is " + dist(d.m) + " away";
    if (a.level === "path") return "Only a footpath reaches this spot";
    if (a.level === "track") return "Only a dirt track reaches this spot";
    if (a.level === "setback") return "Set back " + dist(d.m) + " from " + roadName(d);
    if (a.main && a.main.m === 0) return "On " + (d.name || "a main road") + (d.name ? ", a main road" : "");
    if (a.main) return "On " + roadName(d) + ", " + dist(a.main.m) + " from the main road";
    return "On " + roadName(d);
  }

  /* Up to four figures, each a number and what it means. */
  function tiles(r) {
    var a = of(r), out = [], d = (a && a.road) || {}, w = (a && a.walkers) || {}; if (!a) return out;
    out.push({ icon: "road", big: a.level === "road" ? "At the road" : dist(d.m), says: a.level === "road" ? (d.name ? low(d.label) + ", " + d.name : low(d.label)) : "to the nearest road" + (d.name ? ", " + d.name : "") });
    if (a.main && a.main.m > 0) out.push(a.main.m < 400 ? { icon: "car", big: dist(a.main.m), says: "from " + (a.main.name || "the main road") + ", the main road" } : { icon: "car", big: "About " + a.main.min + " min", says: "from " + (a.main.name || "the main road") + ", " + dist(a.main.m) });
    if (a.town && a.town.min) out.push({ icon: "building", big: "About " + a.town.min + " min", says: "from " + a.town.name + " centre, " + dist(a.town.m) });
    if (w.min10 != null) out.push({ icon: "walk", big: nf(two(w.min10)), says: "people live within a 10-minute walk" });
    return out;
  }
  /* The turns from the main road to the spot. */
  function steps(r) {
    var a = of(r), m = a && a.main; if (!m || !(m.m > 0)) return [];
    return (m.steps || []).map(function (x) { return { name: x.plain ? x.label + " (no name on the map)" : x.name, m: x.m }; });
  }
  /* What to watch on the way, worst first. Each line is one sentence. */
  function watch(r, lot) {
    var a = of(r), out = [], d = (a && a.road) || {}, s = (r && r.standing) || {}, c = clash(a, lot); if (!a) return out;
    if (c === "map") out.push("You said the lot is on a road, but the map shows none nearer than " + dist(d.m) + ". The pin may be off the lot, or the road is too new for the map.");
    if (c === "small") out.push("You said the lot is on a main road. The map shows " + roadName(d) + " there, a " + low(d.label) + ". Check that the pin sits on the lot.");
    if (a.blocked) out.push("A nearer way, " + dist(a.blocked.m) + " from the pin, is cut off by " + a.blocked.what + ".");
    if (d.private) out.push("The map marks this road as private or gated. Outside customers may be stopped at the gate.");
    else if (a.main && a.main.private_m) out.push("Part of the way in (" + dist(a.main.private_m) + ") is marked as private. Ask if customers may pass.");
    if (a.dead_end) out.push("The road ends within " + dist(a.dead_end.behind_m) + " past the spot. Nobody passes on the way to somewhere else.");
    if (a.cut_off) out.push("The map shows no link from this road to a main road. Either the link is missing from the map or people come by boat or on foot.");
    if (a.main && a.main.rough_m) out.push(dist(a.main.rough_m) + " of the way in is not paved. Go there after rain.");
    else if (d.surface === "rough" && a.level !== "track") out.push("The road at the spot is not paved. Go there after rain.");
    if (a.no_cars) out.push("Goods must be carried in by hand, motorcycle or boat, which adds to your costs.");
    if (s.island) out.push("The spot is on a small island (" + s.island.km + " km long). Your customers are the people on it and its visitors.");
    if (s.inside) out.push("The pin is inside " + (s.inside.name ? s.inside.name + ", " : "") + (/^[aeiou]/.test(s.inside.kind) ? "an " : /land$/.test(s.inside.kind) ? "" : "a ") + s.inside.kind + ". Ask who may allow a business there.");
    return out;
  }
  /* What to do when no road reaches the lot, with the most a new one could cost. */
  function fix(r, lot) {
    var a = of(r), d = (a && a.road) || {}; if (!noRoad(a, lot)) return [];
    var m = a && open(a) ? 0 : n(d.m), out = ["Check the pin first. Move it to the gate of the lot and see if a road is there."];
    out.push("Ask the neighbours for a written right of way. The law lets a lot with no way out ask for one, for a fair price (Civil Code, Article 649).");
    if (m >= 30 && m <= 3000) out.push("Get a quote for the road. " + dist(m) + " of new two-lane concrete could cost up to about " + peso(m * ROAD_COST) + ". A narrow or gravel road costs far less.");
    out.push("Do not pay for the business before the way in is settled in writing.");
    return out;
  }
  function peso(v) { v = n(v); return "\u20b1" + (v >= 1e6 ? (Math.round(v / 1e5) / 10) + " million" : nf(Math.round(v / 1e4) * 1e4)); }

  /* ---------------- the places within a walk ---------------- */
  var KIND = {
    mall: { label: "Mall or department store", icon: "shop", brings: "Shoppers every day, most on weekends" },
    market: { label: "Market", icon: "shop", brings: "Daily food buyers, most early in the morning" },
    school: { label: "School", icon: "school", brings: "Children and parents at 7 AM and 4 PM" },
    college: { label: "College", icon: "school", brings: "Students on school days" },
    terminal: { label: "Terminal or station", icon: "road", brings: "Commuters in the rush hours" },
    hospital: { label: "Hospital", icon: "plus", brings: "Patients, families and staff, day and night" },
    church: { label: "Church", icon: "building", brings: "Crowds on Sundays and at events" },
    hall: { label: "Government or barangay hall", icon: "building", brings: "People with papers to file, on weekdays" },
    grocery: { label: "Grocery or convenience store", icon: "shop", brings: "Daily shoppers" },
    food: { label: "Food place", icon: "shop", brings: "People who eat out, noon and evening" },
    bank: { label: "Bank or pawnshop", icon: "wallet", brings: "People with cash in hand, most on paydays" },
    gas: { label: "Gas station", icon: "car", brings: "Drivers who stop" },
    health: { label: "Clinic or pharmacy", icon: "plus", brings: "Patients and people who buy medicine" },
  };
  // The businesses that sell the same as a nearby place. For everyone else that place only brings people.
  var SAME = {
    mall: ["clothing/shoes", "phones/electronics", "furniture/appliances", "grocery/supermarket"], market: ["meat/frozen/rice", "grocery/supermarket", "sari-sari store"], school: ["private school"], college: ["private school"],
    grocery: ["sari-sari store", "convenience/minimart", "grocery/supermarket", "meat/frozen/rice"], food: ["eatery/restaurant", "coffee shop", "milk tea/drinks", "bakery", "bar/nightlife"],
    bank: ["bank/lending/pawnshop"], gas: ["gas station"], health: ["pharmacy", "dental clinic", "medical clinic/lab", "optical"], hospital: ["medical clinic/lab", "hospital"],
  };
  var CROWD = /^(mall|market|school|college|terminal|hospital|church|hall)$/;
  function places(r, b) {
    var a = of(r);
    return ((a && a.near) || []).filter(function (x) { return KIND[x.kind]; }).map(function (x, i) {
      var k = KIND[x.kind], same = !!b && (SAME[x.kind] || []).indexOf(b.name) !== -1;
      return { n: i + 1, name: x.name, kind: x.kind, label: k.label, icon: k.icon, brings: k.brings, m: x.m, min: x.min, at: x.at, crowd: CROWD.test(x.kind), same: same, says: same ? "Sells the same" : "Brings people" };
    });
  }
  /* How lively the spot is: the shops and places within 500 m, against places with as many people. */
  function lively(r) {
    var q = r && r.neighbours; if (!q) return null;
    var here = n(q.here), lo = n(q.usual_low), hi = n(q.usual_high), level = here > hi ? 2 : here >= lo && here > 0 ? 1 : 0;
    return { level: level, here: here, text: (here ? (here === 1 ? "One shop or place stands" : nf(here) + " shops and places stand") + " within 500 m. " : "No shop or place is on the map within 500 m. ") + "Areas with as many people usually have " + (lo === hi ? nf(hi) : nf(lo) + " to " + nf(hi)) + "." + (here > hi ? " A busy spot brings people who came for something else." : here < lo || !here ? " Few neighbours means few people passing." : "") };
  }
  /* Who already passes the spot on the way to the town centre or the main road, from the houses within 1 km. */
  function passing(r) {
    var p = of(r) && of(r).pass; if (!p || !(p.of > 0)) return "";
    var to = p.to === "town" ? "the town centre" : "the main road";
    return p.people < 50 ? "Almost nobody within 1 km has to pass this spot on the way to " + to + "." : "About " + nf(two(p.people)) + " of the " + nf(two(p.of)) + " people within 1 km pass this spot on the shortest way to " + to + ".";
  }
  function two(v) { v = Math.round(n(v)); var p = Math.pow(10, Math.max(0, String(v).length - 2)); return Math.round(v / p) * p; }

  /* ---------------- the people within a walk ---------------- */
  /* People within `km` of the spot. Where the roofs show far more homes than the population map (new
   * subdivisions), the middle of the two is used, at every distance. */
  function within(r, km) {
    var p = (r && r.people) || {}, rings = p.rings || [], at = rings.filter(function (x) { return x.km === km; })[0], one = rings.filter(function (x) { return x.km === 1; })[0], rc = p.roof_check;
    if (!at) return null;
    return at.mid * (rc && one && one.mid > 0 && rc.people_from_roofs > 1.5 * one.mid ? (one.mid + rc.people_from_roofs) / 2 / one.mid : 1);
  }
  /* Enough people for this business? 2: as many as the middle shop of its kind has around it. 1: as many as
   * three in four of them have. 0: fewer. Null when too few such shops are on the map to tell. */
  function enough(r, b) {
    var v = b && within(r, Number(b.radius_km)); if (v == null || !(b.people_typical > 0)) return null;
    // Among a hundred shops or more, workers and shoppers buy too, so the people who live there never rule a shop out.
    var q = (r && r.neighbours) || {}, busy = n(q.here) >= 100 && n(q.here) > n(q.usual_high) && v < n(b.people_low);
    return { busy: busy, people: v, level: v >= b.people_typical ? 2 : v >= n(b.people_low) || busy ? 1 : 0, typical: b.people_typical, low: b.people_low, km: Number(b.radius_km) };
  }

  /* ---------------- points for the score ---------------- */
  /* 25 for a spot on a main road that anyone can reach, down to 1 for a spot no road comes near. */
  function points(a, lot) {
    var said = (lot && lot.road) || "", p = 12;
    if (a) {
      var c = (a.road || {})["class"], on = /^(trunk|primary|secondary)$/.test(c) ? 25 : c === "tertiary" ? 22 : /^(service|unknown)$/.test(c) ? 11 : 15;
      p = a.level === "road" ? on : a.level === "setback" ? on * 0.75 : a.level === "track" ? 7 : a.level === "path" ? (a.no_cars ? 12 : 5) : a.level === "off" ? 4 : 1;
      if (open(a)) {
        if ((a.road || {}).private) p -= 5;
        if (a.dead_end) p -= 3;
        if (a.cut_off) p -= 3;
        // Places that bring people, within five minutes on foot: two points each, six at most.
        p += Math.min(6, 2 * (a.near || []).filter(function (x) { return CROWD.test(x.kind) && x.min <= 5; }).length);
      }
    }
    // The customer stands on the lot; the pin can be a few metres off and small roads are often not on the map.
    if (said === "Main road") p = Math.max(p, 20);
    else if (said === "Barangay road") p = Math.max(p, 14);
    else if (said === "Narrow street or alley") p = Math.min(Math.max(p, 8), 12);
    else if (said === "No road yet") p = Math.min(p, 4);
    return Math.max(0, Math.min(25, Math.round(p)));
  }

  /* ---------------- the pin check of step 1 ---------------- */
  var D = 0.5, STEP = 0.0005, EDGE = 0.01, SIZE = 1040, NEAR = 130, FAR = 1000;
  /* The road picture that holds a pin, and the dot of the pin in it. */
  function tile(lat, lon) {
    var la = Math.floor(lat / D) * D, lo = Math.floor(lon / D) * D;
    return { name: la.toFixed(1) + "_" + lo.toFixed(1), x: Math.floor((lon - (lo - EDGE)) / STEP), y: Math.floor((la + D + EDGE - lat) / STEP), la: la, lo: lo };
  }
  // The four greys of the picture, darkest for a main road, as 0 no way, 1 a path or track, 2 a road, 3 a main road.
  function shade(red) { return red > 227 ? 0 : red > 160 ? 1 : red > 70 ? 2 : 3; }
  /* The nearest dot of at least `least` around the pin: metres and its place. `at(x, y)` answers a dot. */
  function nearest(at, t, lat, least) {
    var sx = STEP * 111320 * Math.cos(lat * Math.PI / 180), sy = STEP * 110900, k = Math.ceil(FAR / sx), best = null;
    for (var j = -k; j <= k; j++) for (var i = -k; i <= k; i++) {
      var x = t.x + i, y = t.y + j; if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) continue;
      var m = Math.hypot(i * sx, j * sy); if (m > FAR || (best && m >= best.m)) continue;
      if (at(x, y) >= least) best = { m: m, lat: t.la + D + EDGE - (y + 0.5) * STEP, lon: t.lo - EDGE + (x + 0.5) * STEP };
    }
    return best;
  }
  /* What step 1 says about a pin: ok, far (a road, but not near), path (only a path near) or none within 1 km. */
  function check(at, lat, lon) {
    var t = tile(lat, lon), road = nearest(at, t, lat, 2), path = nearest(at, t, lat, 1);
    if (road && road.m <= NEAR) return { level: "ok", road: road };
    if (path && path.m <= NEAR) return { level: "path", road: road };
    return road ? { level: "far", road: road } : { level: "none", road: null };
  }

  return { ROAD_COST: ROAD_COST, ROAD_COST_SRC: ROAD_COST_SRC, SIZE: SIZE, KIND: KIND, dist: dist, reach: reach, of: of, open: open, noRoad: noRoad, clash: clash, answer: answer, head: head, tiles: tiles, steps: steps, watch: watch, fix: fix, places: places, lively: lively, passing: passing, points: points, tile: tile, shade: shade, nearest: nearest, check: check, roadName: roadName, peso: peso, within: within, enough: enough, two: two };
});
