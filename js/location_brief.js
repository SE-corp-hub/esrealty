/* Paid Location Business Report: the report in one minute.
 *
 * Eleven plain questions a buyer of a business spot must answer, each with a mark and one short answer
 * taken from the report's own figures, so the page, the PDF and the spreadsheet say the same:
 *   good      the figures back it            careful  the figures are mixed
 *   problem   the figures are against it     check    no map can answer it: the customer checks
 * Also here: what the malls, factories and other market drivers nearby do for a business, the state of
 * the economy in plain words, the papers to get before spending, and other things to check.
 *
 * The way in comes first: nothing else matters if customers cannot reach the spot. Customers are counted
 * within 1 km or less, because the report is for micro businesses.
 *
 * Why these eleven: each has a study behind it (WHY). Why the limits between marks sit where they do: they
 * are the ones the score, the risk list and the signs of demand already use. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./location_money.js"), require("./location_demand.js"), require("./location_idea.js"), require("./location_way.js"), require("./location_land.js"), require("./location_place.js"), require("./location_plan.js"));
  else root.ESREALTY_LR_BRIEF = factory(root.ESREALTY_LR_MONEY, root.ESREALTY_LR_DEMAND, root.ESREALTY_LR_IDEA, root.ESREALTY_LR_WAY, root.ESREALTY_LR_LAND, root.ESREALTY_LR_PLACE, root.ESREALTY_LR_PLAN);
})(typeof self !== "undefined" ? self : this, function (MONEY, DEMAND, IDEA, WAY, LAND, PLACE, PLAN) {
  "use strict";
  var MARK = { good: "Good", careful: "Careful", problem: "Problem", check: "You check" };

  function n(v) { v = Number(v); return isFinite(v) ? v : 0; }
  function nf(v) { return String(Math.round(n(v))).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function near(v) { v = n(v); return nf(v >= 10000 ? Math.round(v / 1000) * 1000 : v >= 1000 ? Math.round(v / 100) * 100 : Math.round(v / 10) * 10); }
  function peso(v) { v = n(v); return "\u20b1" + (v >= 1e6 ? (Math.round(v / 1e5) / 10) + " million" : nf(v >= 1e4 ? Math.round(v / 1000) * 1000 : v)); }
  function km(v) { return n(v) + " km"; }
  function month(t) { var m = /^(\d{4})-(\d{2})/.exec(t || ""); return m ? "January February March April May June July August September October November December".split(" ")[m[2] - 1] + " " + m[1] : ""; }
  function area(t) { return t === "NCR" ? "Metro Manila" : t; }
  function name(b) { return IDEA ? IDEA.title(b.name) : b.name; }

  // With its article: "a water refilling station".
  function a(b) { var k = String((b && b.name) || ""); return (IDEA && (IDEA.NOUN[k] || IDEA.NOUN[k.toLowerCase()])) || name(b || { name: "this business" }).toLowerCase(); }

  /* ---------------- what drives the market ---------------- */
  // For each kind: its name, who it brings, and the groups of goods those people buy close by.
  var DRIVER = {
    mall: { label: "Mall or big supermarket", icon: "shop", brings: "Shoppers every day, most on weekends", buys: ["health", "phone+internet", "personal care", "transport", "education", "recreation"], rival: ["groceries", "clothing", "durables", "house upkeep", "eating out"] },
    factory: { label: "Factory or industrial site", icon: "building", brings: "Workers who eat, ride, rent and buy close by, most at shift changes", buys: ["eating out", "groceries", "personal care", "transport", "health", "phone+internet", "housing+utilities", "hotels+resorts"], rival: [] },
    market: { label: "Public market", icon: "shop", brings: "Daily food buyers, most early in the morning", buys: ["eating out", "clothing", "durables", "house upkeep", "personal care", "phone+internet"], rival: ["groceries"] },
    port: { label: "Port, pier or airport", icon: "road", brings: "Travellers, drivers and cargo workers", buys: ["eating out", "groceries", "transport", "hotels+resorts"], rival: [] },
    terminal: { label: "Terminal or station", icon: "road", brings: "Commuters, most in the rush hours", buys: ["eating out", "groceries", "phone+internet", "personal care"], rival: [] },
    hospital: { label: "Hospital", icon: "plus", brings: "Patients, families and staff, day and night", buys: ["health", "eating out", "groceries", "hotels+resorts"], rival: [] },
    college: { label: "College or university", icon: "school", brings: "Students on school days, few in the long break", buys: ["eating out", "phone+internet", "education", "personal care", "recreation", "groceries", "hotels+resorts"], rival: [] },
    government: { label: "Government office", icon: "building", brings: "People with papers to file, on weekdays", buys: ["eating out", "phone+internet"], rival: [] },
    visitors: { label: "Beach or visitor place", icon: "pin", brings: "Visitors, most on weekends and in the dry months", buys: ["eating out", "hotels+resorts", "recreation", "groceries", "personal care"], rival: [] },
  };
  /* Customers walk, so a big place helps a small shop only within 1 km. A study of closed chain stores in the
   * United States found the effect strongest within a quarter mile. Farther ones, up to 5 km, give jobs and
   * wages to the people who live here, and a mall there still takes shoppers. */
  var WALK = 1, REACH = 5;
  function effect(kind, away, b) {
    var d = DRIVER[kind], g = b && b.group; if (!d || !g) return "";
    if (d.rival.indexOf(g) !== -1 && away <= REACH) return "rival";
    return d.buys.indexOf(g) === -1 ? "" : away <= WALK ? "helps" : "far";
  }
  var EFFECT = { helps: "Helps you", rival: "Sells the same goods", far: "Too far to walk from" };
  /* The ten that matter most, nearest first: the big employers, stores, markets and stations, then the rest. */
  function drivers(r, b) {
    var all = (((r && r.drivers) || {}).places || []).filter(function (x) { return DRIVER[x.kind]; }).map(function (x) {
      var e = effect(x.kind, n(x.km), b), d = DRIVER[x.kind];
      return { name: x.name, kind: x.kind, label: d.label, icon: d.icon, brings: d.brings, km: n(x.km), side: x.side, at: x.at, ha: x.ha, effect: e, says: EFFECT[e] || "" };
    });
    var pick = leading(all, 99).slice(0, 10);
    return pick.sort(function (x, y) { return x.km - y.km; }).map(function (x, i) { x.n = i + 1; return x; });
  }
  /* Where the numbered places stand on a round map of 5 km. Near places get more room (the distance is drawn
   * as its square root), and places that would cover each other are moved apart a little. 0,0 is the pin, 1 the edge. */
  function layout(list, gap) {
    var P = list.map(function (x) { var m = /^(-?\d+),(-?\d+)$/.exec(x.at || ""), dx = m ? Number(m[1]) : 0, dy = m ? Number(m[2]) : 0, d = Math.hypot(dx, dy) || 1, r = Math.min(1, Math.sqrt(x.km / REACH)); return { n: x.n, x: (dx / d) * r, y: (dy / d) * r, km: x.km }; });
    for (var t = 0; t < 60; t++) for (var a = 0; a < P.length; a++) for (var b = -1; b < a; b++) {
      var q = b < 0 ? { x: 0, y: 0 } : P[b], dx = P[a].x - q.x, dy = P[a].y - q.y, d = Math.hypot(dx, dy) || 0.001; if (d >= gap) continue;
      var k = (gap - d) / d / (b < 0 ? 1 : 2) * 0.5; P[a].x += (dx || 0.01) * k; P[a].y += (dy || 0.01) * k; if (b >= 0) { q.x -= (dx || 0.01) * k; q.y -= (dy || 0.01) * k; }
    }
    P.forEach(function (p) { var d = Math.hypot(p.x, p.y); if (d > 1) { p.x /= d; p.y /= d; } });
    return P;
  }
  var RINGS = [1, 3, 5].map(function (k) { return { km: k, r: Math.sqrt(k / REACH) }; });
  // Within reach, the big employers and stores first, then whatever is nearest. Offices of government do not count as a draw.
  function leading(all, most) {
    var big = all.filter(function (x) { return x.kind !== "government" && x.km <= most; }), first = function (x) { return /^(mall|factory|market|port|terminal)$/.test(x.kind); };
    return big.filter(first).concat(big.filter(function (x) { return !first(x); }));
  }
  function driverHead(r) {
    var all = drivers(r), pick = [];
    leading(all, REACH).forEach(function (x) { if (pick.length < 2 && !pick.some(function (p) { return p.kind === x.kind; })) pick.push(x); });
    if (!(r && r.drivers)) return "Big places around";
    if (!pick.length) return "No mall, factory or terminal within " + REACH + " km";
    return pick.map(function (x) { return x.name; }).join(" and ") + (pick.length > 1 ? " are within " : " is within ") + Math.max(1, Math.ceil(Math.max.apply(null, pick.map(function (x) { return x.km; })))) + " km";
  }
  function driverNote(r) {
    var h = ((r && r.drivers) || {}).industrial_ha || {}, five = n(h["5"]);
    return five >= 5 ? "Industrial land on the map: " + nf(five) + " hectares within 5 km. More industry means more wages in the houses around you." : "";
  }

  /* ---------------- the eleven questions ---------------- */
  function part(r, key) { var p = (((r && r.verdict) || {}).score_parts || []).filter(function (x) { return x.name === key; })[0]; return p ? n(p.points) / (n(p.max) || 1) : null; }
  function risk(rows, key) { return rows.filter(function (x) { return x.name === key; })[0] || null; }
  var FROM = { low: "good", medium: "careful", high: "problem" };
  /* `i` holds the calculator's figures for the business, `lot` and `goal` what the customer told us. */
  function questions(r, b, i, lot, goal) {
    r = r || {}; lot = lot || {}; goal = goal || {};
    // `so`: what the answer means, for the panel that already draws its figures (js/location_info.js).
    var out = [], add = function (id, q, level, says, to, so) { out.push({ id: id, n: out.length + 1, q: q, level: level, mark: MARK[level], a: says, to: to, so: so || says }); };
    var loc = r.location || {}, rings = (r.people || {}).rings || [], r1 = rings.filter(function (x) { return x.km === 1; })[0], rc = (r.people || {}).roof_check, way = WAY.answer(r, lot), acc = WAY.of(r);
    var s = DEMAND.signs(r, b, i), c = MONEY.calc(i, b), rows = MONEY.risks(r, b, i, lot).rows, pl = PLACE.of(lot), x, y;

    add("access", "Can customers get there?", way.level, way.text, acc ? "way" : "traffic", way.level === "good" ? "Customers can walk or drive to your door." : "");

    var want = [s.search.level, s.money.level].filter(function (v) { return v != null; }), avg = want.reduce(function (t, v) { return t + v; }, 0) / (want.length || 1);
    add("want", "Do people want it?", !want.length ? "check" : avg >= 1.5 ? "good" : avg >= 0.75 || DEMAND.outside(r) ? "careful" : "problem",  // buyers from outside are in no figure
      [s.search.n != null ? nf(s.search.n) + " Google searches a month in " + r.search.area : "", b.spending_month && b.size !== "bigger" ? peso(b.spending_month) + " a month spent within " + WAY.reach(b.radius_km) + " on " + (b.group && IDEA ? IDEA.group(b.group).toLowerCase() : "this group of goods") + (n(b.here) > 1 && s.money.level !== 2 ? ", shared by " + nf(b.here) + " shops" : "") : ""].filter(Boolean).join(", ") + (s.search.n != null || (b.spending_month && b.size !== "bigger") ? "." : "No figure is published for it. Ask ten people nearby."), "demand",
      !want.length || DEMAND.outside(r) ? "" : s.search.n != null && b.spending_month && b.size !== "bigger" ? (avg >= 1.5 ? "People look for it, and families nearby pay for it." : avg >= 0.75 ? "Some people look for it. The signs are not strong." : "Few people look for it, and little is spent on it here.") :
        s.search.n == null && b.spending_month && b.size !== "bigger" ? (avg >= 1.5 ? "Families nearby pay for it already." : avg >= 0.75 ? "Families nearby pay for it, but the share left for one more shop is small." : "Little is left for one more shop.") : "");

    // Against what shops of this kind usually have around them; for a bigger business, whose buyers travel, no walk can tell.
    x = part(r, "People"); var e1 = WAY.enough(r, b), roofs = rc && rc.people_from_roofs > 1.5 * rc.people_on_map, foot = acc && acc.walkers;
    add("people", "Are enough customers close by?", b.size === "bigger" ? "check" : e1 ? ["problem", "careful", "good"][e1.level] : x == null ? "check" : x >= 0.7 ? "good" : x >= 0.4 ? "careful" : "problem",
      e1 && b.size !== "bigger" ? DEMAND.peopleSay(b, e1) : (roofs ? "About " + nf(rc.roofs) + " houses within 1 km" : r1 ? "About " + near(r1.mid) + " people live within 1 km" : "No people figure") + (foot ? ", " + near(foot.min10) + (roofs ? " people" : "") + " within a 10-minute walk." : ".") + (b.size === "bigger" ? " Its buyers also travel from farther away." : ""), "people",
      e1 && b.size !== "bigger" ? "" : b.size === "bigger" ? "Its buyers also travel from farther away." : x == null ? "" : x >= 0.7 ? "Enough people for a business of this kind." : x >= 0.4 ? "Fewer people than this kind of business usually needs." : "Too few people for this kind of business.");

    add("room", "Is there room for one more?", s.room.level == null ? "check" : ["problem", "careful", "good"][s.room.level],
      b.likely != null || b.loose ? s.room.text : b.unsure && !n(b.here) ? "None on our map within " + WAY.reach(b.radius_km) + ", but it misses shops here. Check Google Maps first." : (n(b.here) ? nf(b.here) + (n(b.here) === 1 ? " is" : " are") + " within " + WAY.reach(b.radius_km) : "None on the map within " + WAY.reach(b.radius_km)) + ". Similar places have " + (b.usual_low != null && b.usual_low !== b.usual_high ? b.usual_low + " to " + b.usual_high : "about " + Math.max(n(b.usual_high), Math.round(n(b.usual)))) + "." + (b.gone ? " Closed ones are left out." : "") + (n(b.may_close) ? " About " + nf(b.may_close) + " may have closed, so count on foot." : ""), "map",
      b.loose ? "" : b.unsure && !n(b.here) ? "Our map misses shops here. Check Google Maps first." : b.likely != null || b.gone || n(b.may_close) ? "" : (n(b.here) < (b.usual_low != null ? b.usual_low : Math.round(n(b.usual))) ? "Fewer than similar places have." : n(b.here) <= Math.max(n(b.usual_high), Math.round(n(b.usual))) ? "In line with similar places." : "More than similar places have, so buyers are shared.") + (n(b.here) ? "" : " Walk around to be sure."));

    // A through road at the spot, or crowd makers people walk from. Shops nearby bring people too.
    var N = WAY.places(r, b).filter(function (q) { return q.crowd; }), life = WAY.lively(r), D = acc ? N.map(function (q) { return { name: q.name, km: q.m / 1000 }; }) : leading(drivers(r), WALK), by = D, road = ((r.traffic || {}).roads || [])[0], through = road && road.beside && /^(trunk|primary|secondary|tertiary)$/.test(road["class"]);
    var draw = acc && !WAY.open(acc) && !acc.no_cars ? "problem" : through || by.length >= 2 || (life && life.level === 2) ? "good" : by.length || (life && life.level === 1 && life.here >= 5) ? "careful" : "problem";
    var comes = (pl.up ? "You are on an upper floor, so people passing will not see you. " : "") +
      (through ? "A through road at the spot" : road ? "No through road at the spot" : "No road figure for the spot") + (by.length ? (through ? ", and " : ", but ") + by[0].name + " is " + WAY.reach(by[0].km) + " away." : ". No school, market or terminal within a 10-minute walk.");
    add("crowd", "What brings people here?", pl.up && draw === "good" ? "careful" : draw, comes + (life && life.here >= 5 ? " " + nf(life.here) + " shops and places are within 500 m." : ""), acc ? "way" : r.drivers ? "drivers" : "traffic", comes);

    x = risk(rows, "Money to start"); var told = i.have > 0 || !!MONEY.budget(lot.budget), extra = pl.tenure === "buy" ? " The price of the property is extra." : pl.unsure ? " Building work is not counted yet." : "";
    add("start", "Can you afford to open?", c.partial || !told ? "check" : FROM[x.level],
      c.partial ? "No startup cost is published for it. Ask a supplier for a quote." : "About " + peso(c.total) + " to open" + (n(i.build) > 0 ? ", building work included" : "") + (!told ? ". Compare it with your budget." : x.level === "low" ? ", inside your budget." : ", above your budget.") + extra, n(i.build) > 0 || pl.unsure ? "yours" : "money",
      c.partial ? "" : (!told ? "Compare it with your budget." : x.level === "low" ? "Inside your budget." : "Above your budget.") + extra);

    x = risk(rows, "Slow months"); y = MONEY.targets(i).even;
    add("bills", "Can it pay its own bills?", c.partial && !isFinite(y) ? "check" : FROM[x.level],
      isFinite(y) ? "It needs about " + nf(Math.ceil(y)) + " " + (i.unit || "sale") + (Math.ceil(y) === 1 ? "" : "s") + (i.monthly ? " a month" : " a day") + " to pay the bills." : "Each sale costs more than it brings. Change the price or the supplies.", "money", isFinite(y) && !(c.partial) ? x.why : "");

    // Size first: a business that does not fit the lot is out whatever else is true.
    x = risk(rows, "Rain, flood and slope"); var vol = loc.volcano, danger = vol && vol.km <= 6, ash = vol && vol.km <= 14, space = LAND.fits(b.name, lot), small = space.level === 0, tight = space.level === 1;
    var place = pl.inside ? "space" : "lot";
    add("land", pl.inside ? "Does the place suit it?" : "Does the land suit it?", danger || small ? "problem" : FROM[x.level] === "good" && (ash || tight) ? "careful" : FROM[x.level],
      small ? PLAN.noSay(space) + (space.why === "building" ? ", and you chose to build none." : space.why === "ground" ? ", and this is a space inside a building." : ", more than your " + place + " has.") :
      (tight ? "A tight fit: it usually takes about " + LAND.say(space.usual) + ". " : space.level === 2 ? "Your " + place + " has room for it. " : "") + (danger || ash ? vol.name + " volcano is " + km(vol.km) + " away. Get the PHIVOLCS certificate first." : x.why), small || (tight && FROM[x.level] === "good" && !ash && !danger) ? "land" : "place");

    var farm = lot.land_class === "Farm land" || (pl.on === "farm" && !pl.open), rent = pl.tenure === "rent", home = pl.on === "house" && pl.work !== "rebuild";
    var park = loc["protected"];
    add("allowed", "Is it allowed there?", park ? "problem" : farm || home ? "careful" : "check",
      park ? "The map puts the spot inside " + park + ". Ask the environment office first." : farm ? "Farm land needs approval before you build. Ask the town hall first." : home ? "A house needs a certificate for the new use before it can be a shop. Ask the building office." : "We cannot see papers. Ask for the title and the zoning" + (rent ? ", and a written lease." : "."), "papers");

    var e = r.economy || {}, g = e.region, t = e.town, dear = e.prices && e.prices.pct > 4;
    add("economy", "Is the economy helping?", !g && !t ? "check" : (g ? g.growth >= g.country : true) && (!t || t.growth == null || t.growth >= 0.8) && !dear ? "good" : "careful",
      g ? area(g.name) + " grew " + g.growth + "% in " + g.year + (e.prices ? (g.growth >= g.country && dear ? ", but" : ", and") + " prices are up " + e.prices.pct + "%." : ".") : t && t.growth != null ? t.name + " grows " + t.growth + "% a year." : "No figure for this place yet.", "economy");

    var first = /first|^no/i.test(goal.experience || ""), done = /^yes/i.test(goal.experience || "");
    add("ready", "Are you ready to run it?", first ? "careful" : done ? "good" : "check",
      (first ? "Your first one. Work in one for a month before you spend" : done ? "You have run one before. Keep a sales book from day one" : "Learn the work first") + ", and keep three months of bills in cash.", "next");
    return out;
  }
  function count(list) { var c = { good: 0, careful: 0, problem: 0, check: 0 }; list.forEach(function (x) { c[x.level]++; }); return c; }
  /* The count of each answer in words, those that are there: [["good", "6 good"], ...]. */
  function tallies(c) {
    return [["good", "good"], ["careful", "to be careful with"], ["problem", c.problem === 1 ? "problem" : "problems"], ["check", "for you to check"]].filter(function (x) { return c[x[0]]; }).map(function (x) { return [x[0], c[x[0]] + " " + x[1]]; });
  }
  function tally(list) { return tallies(count(list)).map(function (x) { return x[1]; }).join(", "); }
  var STRONG = { access: "customers can get there", want: "people want it", people: "enough people live close by", room: "there is room for one more", crowd: "people already pass or come here", start: "it fits your budget", bills: "slow months still pay the bills", land: "the land suits it", economy: "the area is growing", ready: "you know the work" };
  var WEAK = { access: "how customers get there", want: "weak signs that people want one more", people: "few people live close by", room: "there are already many", crowd: "few people pass the spot", start: "it costs more than your budget", bills: "slow months do not pay the bills", land: "if the place suits it", allowed: "what is allowed at this place", economy: "prices are rising fast", ready: "it is your first one" };
  /* A good answer in a few words. */
  function strong(x) { var t = STRONG[x.id] || x.q; return t.charAt(0).toUpperCase() + t.slice(1); }
  /* One line: the best point and the first thing to watch. */
  function short(list) {
    var good = list.filter(function (x) { return x.level === "good" && STRONG[x.id]; })[0], bad = list.filter(function (x) { return x.level === "problem"; })[0] || list.filter(function (x) { return x.level === "careful" && x.id !== "economy"; })[0] || list.filter(function (x) { return x.level === "careful"; })[0];
    return [good ? "Best point: " + STRONG[good.id] + "." : "", bad ? "Watch first: " + WEAK[bad.id] + "." : ""].filter(Boolean).join(" ");
  }
  function lead(list) { var c = count(list); return c.problem >= 3 ? "Not yet: " + c.problem + " problems to solve" : c.problem ? (c.problem === 1 ? "One problem" : "Two problems") + " to solve first" : c.good >= 6 ? "Looks good on most points" : "Possible here, with care"; }

  /* What each question rests on. */
  var WHY = {
    access: ["Nobody buys from a shop they cannot reach.", "Overture Maps road network; Civil Code, Articles 649 to 651, right of way"],
    want: ["Money and searches show real demand before you spend.", "University of Minnesota Extension, market area analysis; Google Trends research (Choi and Varian, 2012)"],
    people: ["A small shop lives on the people who can walk to it. In Metro Manila three in four walks are 680 m or shorter.", "Tolentino and Sigua (2022), walking in Metro Manila; University of Minnesota Extension, people needed for each business"],
    room: ["Each extra shop shares the same buyers.", "Bresnahan and Reiss (1991), entry and market size"],
    crowd: ["Busy neighbours bring buyers. Shops that sell different things earn more side by side, and when a chain store closed, shops within a mile fell about 3%.", "Yoshimura and others (2021), shops in clusters; Shoag and Veuger, Shops and the City, United States; Moretti (2010): one factory job brings about 1.6 local service jobs"],
    start: ["Running out of cash closes more shops than bad ideas.", "JPMorgan Chase Institute (2016): half of small firms hold under 27 days of cash"],
    bills: ["A loss is the first reason small firms close: 41% of closures.", "McKenzie and Paffhausen, World Bank (2017), 14,000 small firms in 12 countries"],
    land: ["Flood, slope and volcanoes stop a business that was doing well.", "PHIVOLCS and PAGASA; about 20 typhoons a year, 8 or 9 cross the country"],
    allowed: ["A business in the wrong zone gets no mayor\u2019s permit.", "Local Government Code; World Bank Enterprise Survey 2023: 9.4% of firms name permits as their biggest problem"],
    economy: ["Buyers cut back when prices rise faster than pay.", "PSA and Bangko Sentral ng Pilipinas, 2025 and 2026"],
    ready: ["Owners who know the trade and keep books survive more.", "Azoulay and others (2018): work in the same trade doubles the chance of top success; McKenzie and Woodruff (2015): 26 good habits"],
  };

  /* ---------------- the economy ---------------- */
  function economyHead(r) {
    var e = (r && r.economy) || {}, g = e.region, t = e.town;
    if (g) return area(g.name) + (g.growth > g.country ? " grew faster than the country" : g.growth === g.country ? " grew as fast as the country" : " grew slower than the country");
    return t && t.growth != null ? t.name + " grows " + t.growth + "% a year" : "The economy around the spot";
  }
  function economy(r) {
    var e = (r && r.economy) || {}, out = [], add = function (big, label, means) { out.push({ big: big, label: label, means: means }); }, t = e.town;
    if (t) add(nf(t.people_2024), "people in " + t.name + ", 2024 census", t.growth != null ? (t.growth >= 0.8 ? "Growing " + t.growth + "% a year, as fast as the country or faster (0.8%)." : t.growth >= 0 ? "Growing " + t.growth + "% a year, slower than the country (0.8%)." : "Losing people: " + t.growth + "% a year.") : "Its border or count changed since 2020, so growth is not shown.");
    if (e.region) add(e.region.growth + "%", "growth of " + area(e.region.name) + ", " + e.region.year, "The whole country grew " + e.region.country + "%.");
    if (e.prices) add(e.prices.pct + "%", "rise in prices in a year, " + (e.prices.where === "the Philippines" ? "" : area(e.prices.where) + ", ") + month(e.prices.month), "The goal is " + e.prices.target + ". Ask for fresh quotes, and expect buyers to spend with care.");
    if (e.loans) add(e.loans.pct + "%", "central bank rate, " + month(e.loans.since), "It was " + e.loans.was + "% before April. Bank loans cost more than this, so borrow little.");
    if (e.country) add(e.country.pct + "%", "growth of the country, " + e.country.span, "A slow year. Family spending rose " + e.country.spending + "%.");
    if (e.jobs) add(e.jobs.pct + "%", "without work, " + month(e.jobs.month), "It was " + e.jobs.before + "% a year before.");
    return out;
  }

  /* ---------------- papers, and other things to check ---------------- */
  var SECTOR = [
    [/pharmac/i, "FDA licence", "Food and Drug Administration", "A pharmacy may not open without it, and it needs a registered pharmacist."],
    [/water refill/i, "Drinking water permit", "City or town health office", "The water is tested in an accredited laboratory, and the permit is renewed each year."],
    [/clinic|dental|laborator|hospital/i, "Health facility licence", "Department of Health, and PRC for each professional", "Needed before the first patient."],
    [/gas station|LPG/i, "Fuel or LPG permit", "Department of Energy and the fire bureau", "It sets the distance from houses."],
    [/restaurant|eatery|food stall|fast food|bakery|coffee|milk tea|catering|meat|frozen/i, "Sanitary permit and health cards", "City or town health office", "Every person who handles food needs a card."],
    [/hotel|resort|inn|lodging|pool/i, "Tourism accreditation", "Department of Tourism", "Asked for by booking partners and many towns."],
    [/school|daycare|tutorial/i, "School or daycare permit", "DepEd, or the town\u2019s social welfare office for daycare", "Needed once you teach or care for children as a school."],
  ];
  function papers(r, b, lot) {
    lot = lot || {}; var rows = [], add = function (what, where, cost, why) { rows.push({ what: what, where: where, cost: cost, why: why }); };
    add("Certified copy of the title", "Registry of Deeds, or online at the LRA", "Ask for the fee", "Shows the real owner, loans on the land and claims.");
    if (WAY.noRoad(WAY.of(r), lot)) add("Written right of way", "The owner of the land between, then a notary and the Registry of Deeds", "The price you agree on", "Without it the owner can close the way in (Civil Code, Article 649).");
    add("Zoning certificate", "Planning office at the city or town hall", "Ask for the fee", "Says if this business may open on this lot.");
    var p = PLACE.of(lot);
    if (lot.land_class === "Farm land" || (p.on === "farm" && !p.open)) add("Land conversion order", "Department of Agrarian Reform", "Months, so start here", "Farm land may not be built on without it.");
    if (p.tenure === "rent") add("Written lease, signed before a notary", "You and the owner", "Notary fee", "Fixes the rent, its yearly rise and who keeps what you build.");
    if (p.tenure === "rent" && p.changes) add("Owner\u2019s written consent to the work", "The owner", "Free", "Without it the owner can stop the work or end the lease.");
    if (p.unit) add("Approval of the building\u2019s manager", "The manager\u2019s office", "Often a bond for the work", "Sets the hours, signs, water, exhaust and how you may fit out the unit.");
    if (p.tenure === "buy") add("Deed of sale and a new title", "Notary, BIR, treasurer, then the Registry of Deeds", "Transfer tax, up to 0.75% of the price, and registration fees", "The property is yours only when the title carries your name. The seller usually pays the 1.5% documentary stamp tax, unless you agree otherwise.");
    if (p.work === "rebuild") add("Demolition permit", "Building office at the city or town hall", "\u20b13 for each sqm of floor", "Tearing down without it is fined up to \u20b110,000.");
    if (p.changes) add("Building permit", "Building office at the city or town hall", "Fees by floor area, 2 to 8 weeks is usual", "Plans must be signed by a licensed architect or engineer.");
    if (p.changes || p.on === "house") add(p.on === "house" && p.work !== "rebuild" ? "Certificate for the new use" : "Certificate of occupancy", "Building office and the fire bureau", p.on === "house" && p.work !== "rebuild" ? "\u20b15 for each sqm changed" : "About 8 working days when complete", p.on === "house" && p.work !== "rebuild" ? "A house may not be used as a shop without it (National Building Code, section 309)." : "You may not open before the finished work passes.");
    add("Hazard certificate", "PHIVOLCS, online", "\u20b1100 to \u20b1500, 3 to 20 days", "Says if a fault or a volcano is a danger at the lot.");
    add("Business name", "DTI, online", "\u20b1230 to \u20b12,030, same day", "Your name is yours for five years.");
    add("Barangay clearance and mayor\u2019s permit", "Barangay hall, then the city or town hall", "About 10 days", "Comes with the zoning, sanitary and fire checks.");
    add("BIR registration", "BIR office of the town", "A few days", "Lets you give receipts.");
    var x = SECTOR.filter(function (q) { return b && q[0].test(b.name + " " + name(b)); })[0];
    if (x) add(x[1], x[2], "Ask for the fee", x[3]);
    add("Small business certificate (BMBE)", "Negosyo Center of the DTI", "Free, about 15 working days, good for 2 years", "No income tax for a business with up to \u20b13 million in assets, land not counted.");
    return rows;
  }
  function others(r, i) {
    var town = String(((r && r.place) || {}).town || "the town").replace(/ \(.*$/, ""); // "Manila (Sampaloc)"
    return [
      { name: "Power cuts", ask: "Ask the neighbours how often the power goes out.", why: "Firms name electricity as their biggest problem more than anything else (18.1%)." },
      { name: "Water and internet", ask: "Open a tap and test your phone signal at the lot.", why: "No open map shows either." },
      { name: "Jeepney and tricycle routes", ask: "Ask a driver which routes pass, until what hour, and the fare from the town.", why: "No open map shows them, and most buyers have no car." },
      { name: "Sellers not on any map", ask: "Count stalls, carts and home sellers within 500 m.", why: "34.1% of firms compete with unregistered sellers." },
      { name: "What opens next", ask: "Ask the planning office of " + town + " which malls, roads and subdivisions are approved.", why: "One new store can change a street in a year." },
      { name: "Parking and stopping", ask: "Check that a tricycle and a car can stop in front.", why: "Buyers pass by a shop where they cannot stop." },
      { name: "Safety", ask: "Ask the barangay about theft and late hours.", why: "5.5% of firms name crime as their biggest problem." },
      { name: "Workers", ask: "Ask two shops nearby what they pay and how long workers stay.", why: i && n(i.wage) ? "The calculator uses \u20b1" + nf(i.wage) + " a day, the region\u2019s minimum." : "Pay is one of the largest bills." },
      { name: "Typhoons and quiet months", ask: "Ask which months are slow, and plan cash for them.", why: "The peak is July to October. School breaks empty a street too." },
    ];
  }
  return { MARK: MARK, a: a, WHY: WHY, DRIVER: DRIVER, WALK: WALK, questions: questions, count: count, tallies: tallies, strong: strong, tally: tally, short: short, lead: lead, drivers: drivers, layout: layout, RINGS: RINGS, driverHead: driverHead, driverNote: driverNote, effect: effect, economy: economy, economyHead: economyHead, papers: papers, others: others };
});
