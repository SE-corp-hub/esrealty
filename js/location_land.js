/* Paid Location Business Report: the size of the land and what it has room for.
 *
 * One file for every side, so the form, the quick report, the page, the PDF and the spreadsheet agree:
 *   the form asks the size right after the pin and shows only the businesses that fit it;
 *   tools/location/quick_report.js leaves out what the lot is too small for;
 *   the report draws the lot to scale with small shops in front and larger uses behind.
 *
 * This is a check of space, not advice on the use of the land. Advice on the best use of a lot is the
 * work of a licensed professional (RA 9646), so nothing here says what the owner should do: the customer
 * taps the uses, the picture shows whether they fit, and every use names what to check first.
 *
 * Sizes are square metres of the lot, smallest and usual. `by` names the published source of the usual
 * size; "" is our own estimate and the page says so. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./location_way.js"), require("./location_place.js"));
  else root.ESREALTY_LR_LAND = factory(root.ESREALTY_LR_WAY, root.ESREALTY_LR_PLACE);
})(typeof self !== "undefined" ? self : this, function (WAY, PLACE) {
  "use strict";

  var HA = 10000, COURT = 420;   // a basketball court is 28 by 15 m (FIBA)

  /* ---------------- how big the lot is ---------------- */
  var SIZES = [
    { label: "Under 50 sqm", lo: 4, hi: 50 }, { label: "50 to 200 sqm", lo: 50, hi: 200 }, { label: "200 to 500 sqm", lo: 200, hi: 500 }, { label: "500 to 1,000 sqm", lo: 500, hi: 1000 },
    { label: "1,000 to 5,000 sqm", lo: 1000, hi: 5000 }, { label: "5,000 sqm to 1 hectare", lo: 5000, hi: HA }, { label: "1 to 5 hectares", lo: HA, hi: 5 * HA }, { label: "Over 5 hectares", lo: 5 * HA, hi: 15 * HA },
  ];
  // Sizes that older orders were saved with.
  var OLD = [{ label: "Under 200 sqm", lo: 20, hi: 200 }, { label: "Over 5,000 sqm", lo: 5000, hi: 3 * HA }];
  var UNKNOWN = "I don't know";
  function nf(n) { return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function num(t) { return Number(String(t).replace(/,/g, "")); }
  /* The size as people type it: 350, "1,200 sqm", "0.8 ha", "2.5 hectares", "10 x 20 m". 0 when it cannot be read. */
  function readSize(text) {
    var t = String(text == null ? "" : text).toLowerCase().replace(/\s+/g, " ").trim(), m, v = 0;
    if (/^[^\d]*$/.test(t) || /-\s*\d/.test(t)) return 0;
    if ((m = /(\d[\d,]*\.?\d*)\s*(?:m|meters?|metres?)?\s*(?:x|\u00d7|by|\*)\s*(\d[\d,]*\.?\d*)/.exec(t))) v = num(m[1]) * num(m[2]);
    else if ((m = /(\d[\d,]*\.?\d*|\.\d+)\s*(ha\b|has\b|hec|ektarya)/.exec(t))) v = num(m[1]) * HA;
    else if ((m = /(\d[\d,]*\.?\d*)/.exec(t))) v = num(m[1]);
    return v >= 2 && v <= 1000 * HA ? Math.round(v) : 0;
  }
  function readFront(text) { var m = /(\d[\d,]*\.?\d*)/.exec(String(text == null ? "" : text)), v = m ? num(m[1]) : 0; return v >= 1 && v <= 2000 ? v : 0; }
  function bandOf(sqm) { return SIZES.filter(function (s, i) { return sqm < s.hi || i === SIZES.length - 1; })[0]; }
  /* { sqm, lo, hi, exact } or null when the customer does not know. The size typed wins over the size tapped. */
  function sizeOf(lot) {
    lot = lot || {};
    var v = readSize(lot.sqm), b;
    if (v) return { sqm: v, lo: v, hi: v, exact: true };
    b = SIZES.concat(OLD).filter(function (s) { return s.label === lot.area; })[0];
    return b ? { sqm: Math.round((b.lo + b.hi) / 2), lo: b.lo, hi: b.hi, exact: false } : null;
  }
  function say(sqm) { return sqm >= HA ? (Math.round(sqm / 1000) / 10) + (Math.round(sqm / 1000) === 10 ? " hectare" : " hectares") : nf(sqm) + " sqm"; }
  /* For a size that is only worked out: two digits, so nobody reads it as measured. */
  function round(v) { var p = v < 100 ? 1 : Math.pow(10, String(Math.round(v)).length - 2); return Math.round(v / p) * p; }
  /* The floor inside a house, a building or a unit, for a business that goes into it. */
  var FLOORS = [{ label: "Under 15 sqm", lo: 3, hi: 15 }, { label: "15 to 30 sqm", lo: 15, hi: 30 }, { label: "30 to 60 sqm", lo: 30, hi: 60 }, { label: "60 to 120 sqm", lo: 60, hi: 120 }, { label: "120 to 300 sqm", lo: 120, hi: 300 }, { label: "Over 300 sqm", lo: 300, hi: 1500 }];
  function floorBand(sqm) { return FLOORS.filter(function (s, i) { return sqm < s.hi || i === FLOORS.length - 1; })[0]; }
  function floorOf(lot) {
    lot = lot || {}; if (!PLACE.of(lot).inside) return null;
    var v = readSize(lot.floor), b; if (v) return { sqm: v, lo: v, hi: v, exact: true };
    b = FLOORS.filter(function (s) { return s.label === lot.floor_area; })[0];
    return b ? { sqm: b.label === "Over 300 sqm" ? 500 : Math.round((b.lo + b.hi) / 2), lo: b.lo, hi: b.hi, exact: false } : null;
  }
  /* The size that decides what fits: the floor when the business goes inside, else the land. */
  function roomOf(lot) { return floorOf(lot) || (PLACE.of(lot).unit ? null : sizeOf(lot)); }
  function roomText(lot) { var f = floorOf(lot); return f ? (f.exact ? say(f.sqm) : lot.floor_area) : PLACE.of(lot).unit ? "" : sizeText(lot); }
  /* The size in the customer's own words: "350 sqm" when typed, "200 to 500 sqm" when tapped. */
  function sizeText(lot) { var s = sizeOf(lot); return !s ? "" : s.exact ? say(s.sqm) : (lot || {}).area; }
  /* Something to picture it by. */
  function like(sqm) {
    if (sqm < 12) return "a parking space for one car";
    if (sqm < 60) return "a few parking spaces";
    if (sqm < 150) return "a small house lot";
    if (sqm < 300) return "half a basketball court";
    if (sqm < 640) return "one basketball court";
    return nf(sqm / COURT) + " basketball courts";
  }

  /* ---------------- the space each business needs ---------------- */
  var BY = {
    aedo: "AEDO Construction, shop fit-outs, 2026", epm: "EasyPropertyMatch, space planning", caltex: "Caltex, service station lots", deped: "DepEd, smallest school site", court: "FIBA and USA Pickleball, court sizes",
    seven: "7-Eleven franchise guide", resort: "two working resorts for sale, Lamudi, 2026",
  };
  // name: [smallest, usual, source of the usual size, needs a road a car can use]
  var SPACE = {
    "sari-sari store": [4, 10, "aedo"], "food stall/street food": [3, 6, ""], "fruit/vegetable stand": [3, 10, ""], "tailoring/alterations": [8, 20, ""], "convenience/minimart": [60, 120, "seven"], "grocery/supermarket": [200, 800, ""],
    "meat/frozen/rice": [12, 30, ""], "water refilling": [15, 20, "aedo"], "bakery": [25, 60, ""], "LPG": [15, 40, ""], "laundry": [30, 50, "aedo"], "pharmacy": [15, 40, "aedo"], "salon/barber": [15, 60, "aedo"], "printing/computer": [10, 30, ""],
    "tutorial/daycare": [30, 80, ""], "dorm/apartment": [80, 200, "aedo"], "eatery/restaurant": [15, 50, "aedo"], "coffee shop": [15, 50, "epm"], "milk tea/drinks": [6, 25, ""], "bar/nightlife": [50, 150, ""], "clothing/shoes": [12, 40, ""],
    "phones/electronics": [8, 25, ""], "furniture/appliances": [60, 200, ""], "hardware": [40, 150, ""], "bank/lending/pawnshop": [15, 40, ""], "courier/cargo": [12, 30, ""], "dental clinic": [25, 90, "aedo"], "medical clinic/lab": [30, 100, "aedo"],
    "optical": [15, 40, ""], "gym": [70, 200, ""], "spa/massage": [30, 100, ""], "pet shop/vet": [20, 60, "aedo"], "private school": [1000, 5000, "deped", 1], "car/motorcycle dealer": [120, 1000, "", 1], "gas station": [1000, 1000, "caltex", 1],
    "car wash": [80, 270, "aedo", 1], "auto/motor repair": [30, 150, ""], "auto/motor parts": [15, 50, ""], "private pool/resort": [300, 2600, "resort", 1], "hotel/inn": [300, 1000, "", 1], "vacation rental/campsite": [200, 2000, ""],
    "events place": [400, 2000, "", 1], "sports court/field": [170, 600, "court"], "amusement/attraction": [500, 3000, "", 1], "hospital": [1000, 5000, "", 1], "funeral/memorial": [300, 1000, "", 1], "farm/agri-tourism": [3000, 10000, "", 1],
    "plant nursery/garden": [80, 500, ""], "storage/warehouse": [100, 500, "aedo", 1], "agri supply/feeds": [20, 60, ""], "factory/manufacturing": [200, 1000, "", 1], "construction/contractor": [30, 200, ""], "subdivision/real estate office": [15, 30, ""],
  };
  var GAS_FRONT = 30;   // metres of road front a service station asks for (Caltex)
  // Uses that need open ground, so a unit inside a building cannot hold them.
  var OUTDOOR = ["car wash", "sports court/field", "plant nursery/garden", "private pool/resort", "farm/agri-tourism", "gas station", "car/motorcycle dealer", "amusement/attraction"];
  // What can open on bare land from a stall, a cart, a container, a tent or an open yard.
  var NO_BUILDING = ["sari-sari store", "food stall/street food", "fruit/vegetable stand", "milk tea/drinks", "coffee shop", "phones/electronics", "car wash", "sports court/field", "plant nursery/garden", "farm/agri-tourism", "vacation rental/campsite", "amusement/attraction", "car/motorcycle dealer", "events place"];
  /* Buyers come to these on purpose, so an upper floor does not hide them. */
  var UPSTAIRS = ["tailoring/alterations", "salon/barber", "printing/computer", "tutorial/daycare", "dorm/apartment", "dental clinic", "medical clinic/lab", "optical", "gym", "spa/massage", "private school", "construction/contractor", "subdivision/real estate office"];
  // A house or a building that is already there takes these with less than a new one on bare land would.
  var INDOORS = { "vacation rental/campsite": [30, 80], "dorm/apartment": [40, 120], "events place": [100, 300], "hotel/inn": [100, 400], "private school": [150, 600] };
  /* Whether a business fits the place: level 2 room to spare, 1 a tight fit, 0 not possible, null when nobody
   * knows. `why` names the reason when it is not the size: "ground" (it needs open land), "building" (it
   * needs one, and the customer builds none) or "front" (the road front is too short). */
  function fits(name, lot) {
    var P = PLACE.of(lot), out = OUTDOOR.indexOf(name) !== -1, n = SPACE[name], front = readFront((lot || {}).frontage), within = P.inside && !out;
    if (!n) return { level: null, least: 0, usual: 0 };
    if (within && INDOORS[name]) n = INDOORS[name].concat(["", n[3]]);
    var s = within ? floorOf(lot) || (P.unit ? null : sizeOf(lot)) : sizeOf(lot), ans = { level: null, least: n[0], usual: n[1], by: BY[n[2]] || "", car: !!n[3], floor: within };
    if (s) ans.level = s.hi < n[0] ? 0 : s.sqm >= n[1] ? 2 : 1;
    if (P.unit && out) { ans.level = 0; ans.why = "ground"; }
    else if (P.open && NO_BUILDING.indexOf(name) === -1) { ans.level = 0; ans.why = "building"; }
    else if (name === "gas station" && front && front < GAS_FRONT) { ans.level = 0; ans.front = GAS_FRONT; ans.why = "front"; }
    return ans;
  }
  /* Every business of the calculator, sorted into what fits and what does not. */
  function kinds(lot) {
    var out = { fit: [], tight: [], no: [], all: Object.keys(SPACE).length, known: !!roomOf(lot) };
    Object.keys(SPACE).forEach(function (k) { var l = fits(k, lot).level; (l === 0 ? out.no : l === 1 ? out.tight : out.fit).push(k); });
    var need = function (a, b) { return SPACE[a][0] - SPACE[b][0]; };
    out.no.sort(need); return out;
  }

  /* ---------------- uses that need land ---------------- */
  /* set: what it does to the land. "build" puts up a building, "open" leaves most of it open, "grow" is farming.
   * needs: car (a road a car can use), flat, dry, people (it lives on the people around it), main (a main road).
   * A `fill` use takes whatever land is left. `key` is its name in the calculator, which finds its count on the map and its Google searches. */
  var USES = [
    { id: "rooms", name: "Rooms for rent", say: "rooms for rent", key: "dorm/apartment", set: "build", least: 100, block: 200, cars: 2, needs: ["dry", "people"], about: "Six rooms of 12 to 16 sqm, with toilets and a hallway", first: "Ask what a room rents for within 1 km, and how many are empty." },
    { id: "wash", name: "Car wash", say: "a car wash", key: "car wash", set: "build", least: 150, block: 270, cars: 0, needs: ["car", "people"], about: "Three bays, a paved yard and a small office", first: "Check the water supply, and where the used water will go." },
    { id: "court", name: "Sports court", say: "a sports court", key: "sports court/field", set: "open", least: 170, block: 600, cars: 4, needs: ["flat", "people"], about: "One basketball court with space around it. A pickleball court needs about 170 sqm", first: "Ask three teams or schools nearby what they pay for a court now." },
    { id: "storage", name: "Storage space", say: "a storage space", key: "storage/warehouse", set: "build", least: 100, block: 500, cars: 2, needs: ["car", "dry", "flat"], about: "One simple warehouse with a truck yard", first: "Ask online sellers, traders and movers nearby how they store goods now." },
    { id: "nursery", name: "Plant nursery", say: "a plant nursery", key: "plant nursery/garden", set: "grow", least: 80, block: 500, cars: 2, needs: [], about: "Benches, a shade net and a water tank", first: "Start with a few plants that already sell in the town." },
    { id: "pool", name: "Private pool and rooms", say: "a private pool with rooms", key: "private pool/resort", set: "build", least: 300, block: 2600, cars: 10, needs: ["car", "dry"], about: "A pool, a few rooms, a covered area and parking", first: "Ask two pool resorts nearby how many days a month they are booked." },
    { id: "events", name: "Events place", say: "an events place", key: "events place", set: "build", least: 400, block: 2000, cars: 20, needs: ["car", "flat"], about: "A covered hall, a garden and parking for guests", first: "Ask the town about noise and closing hours, and two caterers how many events they serve." },
    { id: "camp", name: "Campsite", say: "a campsite", key: "vacation rental/campsite", set: "open", least: 400, block: 2000, cars: 5, needs: ["dry", "quiet"], about: "Tent spots, toilets, a wash area and a covered place to eat", first: "Try it with a few tents on one weekend before you build." },
    { id: "visit", name: "Farm that takes visitors", say: "a farm that takes visitors", key: "farm/agri-tourism", set: "open", least: 3000, block: 5000, cars: 10, needs: ["car", "quiet"], about: "A working garden or farm with a reception, toilets, a place to eat and parking", first: "Read what the Department of Tourism asks of a farm site before you spend." },
    { id: "gas", name: "Gas station", say: "a gas station", key: "gas station", set: "build", least: 1000, block: 1000, cars: 0, needs: ["car", "flat", "main", "front"], about: "The fuel company asks for about 1,000 sqm and 30 m of road front", first: "Send the lot to a fuel company. It checks the traffic itself." },
    { id: "chicken", name: "Free-range chicken", say: "free-range chicken", key: "", set: "grow", least: 100, block: 500, cars: 0, needs: ["far"], about: "At least 2 sqm for each bird, so 500 sqm holds about 250", first: "Ask the town how far it must be from houses and water." },
    { id: "fish", name: "Fish pond", say: "a fish pond", key: "", set: "grow", least: 300, block: 2000, cars: 0, needs: ["flat", "water"], about: "A pond with a safe water supply", first: "Test the soil for holding water, and ask where the water will come from." },
    { id: "veg", name: "Vegetables", say: "vegetables", key: "", set: "grow", least: 300, block: 1000, cars: 0, needs: ["flat"], fill: true, about: "Eggplant, string beans, ampalaya or tomato", first: "Ask the town agriculturist for a soil test and what grows well there." },
    { id: "fruit", name: "Fruit trees", say: "fruit trees", key: "", set: "grow", least: 1000, block: 5000, cars: 0, needs: [], fill: true, about: "Calamansi bears in about three years, mango in seven or more", first: "Ask the town agriculturist which trees suit the soil and the wind." },
    { id: "rice", name: "Rice", say: "rice", key: "", set: "grow", least: 5000, block: 10000, cars: 0, needs: ["flat"], fill: true, about: "Needs flat land and water for two crops a year", first: "Ask the irrigation office if water reaches the lot." },
    { id: "solar", name: "Land lease for solar", say: "solar panels", key: "", set: "open", least: 5 * HA, block: 5 * HA, cars: 0, needs: ["flat", "dry"], about: "About one hectare for each megawatt", first: "Ask the power company how far the nearest strong line is." },
  ];
  /* What farms earn for each hectare in a year after costs, country averages. Not a promise: prices and weather swing. */
  var CROPS = [
    { name: "Red onion", net: 451901, year: 2021 }, { name: "String beans", net: 229990, year: 2021 }, { name: "Tilapia pond", net: 220032, year: 2021 }, { name: "Eggplant", net: 211220, year: 2021 }, { name: "Watermelon", net: 171661, year: 2021 }, { name: "Ampalaya", net: 144863, year: 2021 },
    { name: "Papaya", net: 126887, year: 2021 }, { name: "Tomato", net: 119648, year: 2021 }, { name: "Sweet potato", net: 95406, year: 2021 }, { name: "Calamansi", net: 91091, year: 2021 }, { name: "Mango", net: 77555, year: 2021 }, { name: "Rice", net: 36211, year: 2024 }, { name: "Coffee", net: -7140, year: 2021 },
  ];
  var CROPS_BY = "Philippine Statistics Authority, average farm costs and returns, 2021, and 2024 for rice";

  /* What the report and the customer say about the land, in one place. */
  function land(r, lot) {
    lot = lot || {}; var loc = (r && r.location) || {}, cover = {}, ring = (((r && r.people) || {}).rings || []).filter(function (x) { return x.km === 1; })[0];
    (loc.land_cover || []).forEach(function (x) { cover[x.name] = Number(x.pct_1km) || 0; });
    // Houses and shops all around: by the ground cover, the people within a walk, or the shops within 500 m.
    var acc = WAY.of(r), town = (cover["built-up"] || 0) >= 40 || (ring && Number(ring.mid) >= 8000) || Number(((r && r.neighbours) || {}).here) >= 100;
    return { size: sizeOf(lot), open: PLACE.of(lot).open, front: readFront(lot.frontage), town: !!town, park: loc["protected"] || "", farm: lot.land_class === "Farm land", floods: /flood/i.test(lot.ground || "") || !!loc.low_spot || !!loc.low_coast, steep: !town && Number(loc.slope_pct) >= 18, slope: lot.ground === "Sloping", water: loc.water_m,
      noRoad: WAY.noRoad(acc, lot), alley: lot.road === "Narrow street or alley" || !!(acc && acc.no_cars), main: lot.road === "Main road" || ((!lot.road || lot.road === UNKNOWN) && /^(trunk|primary|secondary|tertiary)$/.test(((acc || {}).road || {})["class"] || "") && acc.level === "road"), people: ring ? Number(ring.mid) || 0 : null };
  }
  /* One use against the lot: level 2 fits, 1 fits with something to settle first, 0 does not fit. */
  function check(u, L, r) {
    var s = L.size, why = [], has = function (k) { return u.needs.indexOf(k) !== -1; };
    if (!s) return { level: null, why: "" };
    if (s.hi < u.least) return { level: 0, why: "Needs at least " + say(u.least) };
    if (L.open && u.set === "build" && NO_BUILDING.indexOf(u.key) === -1) return { level: 0, why: "Needs a building, and you chose to build none" };
    if (has("main") && !L.main) return { level: 0, why: "Needs a main road" };
    if (has("front") && L.front && L.front < GAS_FRONT) return { level: 0, why: "Needs " + GAS_FRONT + " m of road front" };
    if (has("car") && L.alley) return { level: 0, why: "Needs a road a car can use" };
    if (has("quiet") && L.town) return { level: 0, why: "Needs a quiet place outside the town" };
    if (u.set === "grow" && u.id !== "nursery" && L.town && s.sqm < 5000) return { level: 0, why: "Too close to houses and shops" };
    if (has("car") && L.noRoad) why.push("needs the way in first");
    if (L.farm && u.set !== "grow") why.push("needs approval to build on farm land");
    if (has("dry") && L.floods) why.push("the ground may flood");
    if (has("flat") && (L.steep || L.slope)) why.push("needs flat ground");
    if (has("people") && L.people != null && L.people < 2000) why.push("few people live nearby");
    if (u.set === "grow" && u.id !== "nursery" && L.town) why.push("houses and shops are all around");
    else if (has("far") && (L.town || (L.people || 0) > 3000)) why.push("houses are close");
    if (has("water") && !(L.water != null && L.water <= 500)) why.push("needs a sure water supply");
    var n = nearby(r, u); if (n && n.here > n.usual_high && n.here > 1) why.push(nf(n.here) + " are already within 1 km");
    // Far smaller than the usual one of its kind: it can be done, as a small one.
    if (!u.fill && (s.lo < u.least || s.sqm < u.block * 0.4)) why.push("only a small one fits");
    return { level: why.length ? 1 : 2, why: why.length ? why[0].charAt(0).toUpperCase() + why[0].slice(1) + (why[1] ? ", and " + why[1] : "") : "" };
  }
  /* How many of the same kind the map shows within 1 km, and its Google searches in the province. */
  function nearby(r, u) { return u.key ? ((r && r.bigger) || []).concat((r && r.businesses) || []).filter(function (b) { return b.name === u.key; })[0] || null : null; }
  function searches(r, u) { var w = u.key && (((r && r.search) || {}).rows || []).filter(function (x) { return x.name === u.key; })[0]; return w ? Number(w.n) || null : null; }
  /* Every use with its answer, the ones that fit first. In a town buildings come first, outside it open land does. */
  function uses(r, lot) {
    var L = land(r, lot), rows = USES.map(function (u) { var c = check(u, L, r), b = nearby(r, u); return { u: u, id: u.id, name: u.name, set: u.set, level: c.level, why: c.why, here: b ? Number(b.here) || 0 : null, searches: searches(r, u), space: L.size ? Math.min(u.block, Math.max(u.least, L.size.sqm)) : u.block }; });
    // The customer's own idea first, then the uses that are also among the best three of the report.
    var top = ((r && r.businesses) || []).map(function (b) { return b.name; }), own = ((r && r.businesses) || []).filter(function (b) { return b.asked; }).map(function (b) { return b.name; });
    var lead = function (x) { var at = x.u.key ? top.indexOf(x.u.key) : -1; return (x.level || 0) * 100 + (x.level && own.indexOf(x.u.key) !== -1 ? 200 : at !== -1 && at < 3 ? 40 : 0) + (L.farm ? (x.set === "grow" ? 30 : 0) : L.town ? (x.set === "build" ? 20 : x.set === "grow" ? -30 : 0) : x.set === "open" ? 10 : 0) + Math.min(20, 4 * Math.log(1 + (x.searches || 0)) / Math.LN10) - (x.u.fill ? 15 : 0); };
    return rows.sort(function (a, b) { return lead(b) - lead(a); });
  }

  /* ---------------- the lot, drawn to scale ---------------- */
  var CAR = 25;   // one parking slot of 2.5 by 5 m (National Building Code) and the space to turn into it
  /* The small shops of the front: the best ranked of the report that fit, up to three and up to half of the lot.
   * Where few people live within a walk there is one at most. */
  function shops(r, lot) {
    var s = sizeOf(lot), out = [], taken = 0, P = PLACE.of(lot), f; if (!s) return out;
    // A house or a building that stays: the business goes into it, so it stands in the picture as it is.
    if (P.inside) { f = floorOf(lot); return [{ id: "have", set: "shop", sqm: Math.round(Math.min(f ? f.sqm : 100, s.sqm * 0.7)) }]; }
    var all = ((r && r.businesses) || []).filter(function (b) { return b.size !== "bigger" && fits(b.name, lot).level && !USES.some(function (u) { return u.key === b.name; }); });
    all.sort(function (a, b) { return (b.asked ? 1 : 0) - (a.asked ? 1 : 0); });
    var good = all.filter(function (b) { var e = WAY.enough(r, b); return !(e && e.level === 0); }), room = Math.max(4, s.sqm * (s.sqm < 200 ? 0.85 : 0.5)), most = s.sqm < 60 ? 1 : 3;
    if (!good.length) { good = all.slice(0, 1); most = 1; }
    good.forEach(function (b) {
      var n = SPACE[b.name], v = Math.floor(Math.min(n[1], room - taken)); if (out.length >= most || (v < n[0] && out.length)) return;
      v = Math.max(v, Math.min(n[0], s.sqm)); taken += v; out.push({ id: "shop", key: b.name, set: "shop", sqm: v });
    });
    return out;
  }
  function asked(r, key) { return !!key && ((r && r.businesses) || []).some(function (b) { return b.asked && b.name === key; }); }
  /* The uses switched on: the customer's own taps, else the first that fit until most of the land is taken. */
  function picked(r, lot, mine) {
    var s = sizeOf(lot); if (!s) return [];
    var L = land(r, lot), rows = uses(r, lot).filter(function (x) { return x.level > 0; });
    if (mine && Array.isArray(mine.on)) return rows.filter(function (x) { return mine.on.indexOf(x.id) !== -1; }).map(function (x) { return x.id; });
    var left = s.sqm - shops(r, lot).reduce(function (t, x) { return t + x.sqm + (s.sqm >= 200 ? CAR : 0); }, 0), on = [], best = rows.filter(function (x) { return x.level === 2; }), most = s.sqm < 1000 ? 1 : 4;
    if (!best.length) best = rows; else best = rows.filter(function (x) { return x.level === 2 || asked(r, x.u.key); });
    // Behind the shops of a small town lot nobody sees a plant nursery, so it is only offered there.
    best.filter(function (x) { return !x.u.fill && !(L.town && s.sqm < 1000 && x.set === "grow" && !asked(r, x.u.key)); }).forEach(function (x) {
      var need = x.u.block + x.u.cars * CAR, snug = !on.length && s.sqm < 1000 && left * 0.85 >= x.u.least * 1.3;
      if (on.length < most && s.sqm >= 150 && (need <= left * 0.95 || snug)) { on.push(x.id); left -= Math.min(need, left); }
    });
    var fill = left >= 1000 && best.filter(function (x) { return x.u.fill; })[0]; if (fill) on.push(fill.id);
    return on;
  }
  /* Rectangles that share an area in proportion to their size, as near to squares as they go. */
  function tile(items, x, y, w, h, out) {
    items = items.slice().sort(function (a, b) { return (b.draw || b.sqm) - (a.draw || a.sqm); });
    var size = function (i) { return i.draw || i.sqm; }, total = items.reduce(function (t, i) { return t + size(i); }, 0); if (!(total > 0) || !(w > 0) || !(h > 0)) return out;
    var k = (w * h) / total;
    while (items.length) {
      var side = Math.min(w, h), row = [], area = 0, worst = Infinity;
      while (items.length) {
        var a = area + size(items[0]) * k, hi = Math.max.apply(null, row.concat([items[0]]).map(function (i) { return size(i) * k; })), lo = size(items[0]) * k, len = a / side, q = Math.max(hi / len / len, len * len / lo);
        if (row.length && q > worst) break;
        worst = q; area = a; row.push(items.shift());
      }
      var thick = area / side, at = 0;
      row.forEach(function (i) { var l = (size(i) * k) / thick; out.push(Object.assign({}, i, w >= h ? { x: x, y: y + at, w: thick, h: l } : { x: x + at, y: y, w: l, h: thick })); at += l; });
      if (w >= h) { x += thick; w -= thick; } else { y += thick; h -= thick; }
    }
    return out;
  }
  /* The whole plan. x runs along the road, y goes back from it, both in metres. */
  function plan(r, lot, mine) {
    lot = lot || {}; if (mine && mine.sqm) lot = Object.assign({}, lot, { sqm: mine.sqm, frontage: mine.front || lot.frontage || "" });
    var s = sizeOf(lot); if (!s || PLACE.of(lot).unit) return null;
    var sqm = s.sqm, L = land(r, lot), front = L.front, w = front && sqm / front / front <= 9 && front * front / sqm <= 9 ? front : 0, given = !!w;
    if (!w) w = Math.sqrt(sqm / 1.5);
    var d = sqm / w, S = shops(r, lot), on = picked(r, lot, mine), rows = uses(r, lot), U = USES.filter(function (u) { return on.indexOf(u.id) !== -1; }), out = [], n = 0;
    var cars = sqm < 100 || L.alley ? 0 : Math.max(sqm >= 200 ? S.length : 0, 0) + U.reduce(function (t, u) { return t + u.cars; }, 0); cars = Math.min(cars, Math.floor(sqm * 0.25 / CAR), Math.floor((sqm - S.reduce(function (t, x) { return t + x.sqm; }, 0)) * 0.6 / CAR));
    var solid = U.filter(function (u) { return !u.fill; }), fill = U.filter(function (u) { return u.fill; }), used = S.reduce(function (t, x) { return t + x.sqm; }, 0) + cars * CAR;
    // The smaller of the two: what the use usually takes, or a fair share of what is left.
    var free = Math.max(0, sqm - used), want = solid.reduce(function (t, u) { return t + u.block; }, 0), over = want > free ? free / want : 1, tight = [];
    var B = solid.map(function (u) { var v = Math.floor(u.block * over); if (v < u.least) tight.push(u.id); return { id: u.id, set: u.set, sqm: v }; }).filter(function (x) { return x.sqm >= 1; });
    free -= B.reduce(function (t, x) { return t + x.sqm; }, 0);
    // A way in for a car to the uses behind the shops.
    var drive = B.length + fill.length && sqm >= 1000 && d >= 25 && !L.alley ? Math.min(free * 0.5, (sqm >= 5000 ? 6 : 4) * d * 0.8) : 0; free -= drive;
    fill.forEach(function (u) { var v = Math.floor(free / fill.length * 0.95); if (v < u.least) tight.push(u.id); if (v >= 1) B.push({ id: u.id, set: u.set, sqm: v }); }); if (fill.length) free *= 0.05;
    if (free >= Math.max(1, sqm * 0.02)) B.push({ id: "left", set: "left", sqm: Math.round(free) });
    // The front strip is never drawn thinner than a tenth of the lot, so a shop on a large farm can still be seen.
    var F = S.slice(); if (cars) F.push({ id: "cars", set: "cars", sqm: cars * CAR, cars: cars });
    var fsum = F.reduce(function (t, x) { return t + x.sqm; }, 0), deep = fsum ? Math.min(d, Math.max(fsum / w, B.length ? 0 : d)) : 0, thick = fsum && B.length && deep < d * 0.1; if (thick) deep = d * 0.1;
    // Nor is any piece drawn smaller than an eighth of the front or a fiftieth of the land behind.
    var least = fsum / 8, fdraw = F.reduce(function (t, i) { return t + Math.max(i.sqm, least); }, 0); if (F.some(function (i) { return i.sqm < least; })) thick = true;
    B.forEach(function (i) { if (i.sqm < sqm * 0.02 && B.length > 1) { i.draw = sqm * 0.02; if (i.id !== "left") thick = true; } });
    // Side by side along the road, or in rows when the front is too deep for that to look like shops.
    if (F.length > 1 && deep > 1.6 * w * least / (fdraw || 1) * F.length) { F.forEach(function (i) { i.draw = Math.max(i.sqm, least); }); tile(F, 0, 0, w, deep, out); }
    else { var x = 0; F.forEach(function (i) { var iw = fsum ? w * Math.max(i.sqm, least) / fdraw : 0; out.push(Object.assign({}, i, { x: x, y: 0, w: iw, h: deep })); x += iw; }); }
    var side = drive ? Math.min(w * 0.12, drive / Math.max(1, d - deep)) : 0;
    if (drive) out.push({ id: "drive", set: "cars", sqm: Math.round(drive), x: w - side, y: deep, w: side, h: d - deep });
    tile(B, 0, deep, w - side, d - deep, out);
    out.forEach(function (b) { if (b.id !== "drive") b.n = ++n; });
    var land0 = B.filter(function (x) { return x.id === "left"; })[0];
    return { sqm: sqm, exact: s.exact, w: w, d: d, given: given, front: front, blocks: out, cars: cars, shops: S, on: on, uses: rows, tight: tight, thick: thick, left: land0 ? land0.sqm : 0, used: Math.round(100 * (1 - (land0 ? land0.sqm : 0) / sqm)), land: L, badFront: !!front && !given };
  }
  function useOf(id) { return USES.filter(function (u) { return u.id === id; })[0]; }
  /* The words for each piece of the picture; `nice` turns the calculator's name of a business into plain words. */
  function blockName(b, nice) { return b.id === "have" ? "The building you have" : b.set === "shop" ? nice(b.key) : b.id === "cars" ? "Parking for " + b.cars + (b.cars === 1 ? " car" : " cars") : b.id === "left" ? "Left open" : useOf(b.id).name; }
  function blockSays(b, p, r) {
    if (b.id === "have") return "The business goes in here. The size is a guess when it has more than one floor.";
    if (b.set === "shop") { var all = (r.businesses || []), at = all.map(function (x) { return x.name; }).indexOf(b.key); return all[at] && all[at].asked ? "Your idea." : at < 3 ? "Number " + (at + 1) + " in this report." : "Also ranked in this report."; }
    if (b.id === "cars") return "One slot is 2.5 by 5 m, with space to turn.";
    if (b.id === "left") return "For trees, a water tank and room to grow.";
    var u = useOf(b.id), x = p.uses.filter(function (q) { return q.id === b.id; })[0], place = (r.search || {}).area;
    return u.about + "." + (x.here != null ? " " + (x.here ? nf(x.here) + " on the map within 1 km" : "None on the map within 1 km") + (x.searches ? ", " + nf(x.searches) + " searches a month in " + place : "") + "." : "") + (x.why ? " " + x.why + "." : "") + (p.tight.indexOf(b.id) !== -1 ? " Too little space left for it. Take another use off." : "");
  }
  /* A round length for the scale bar of the picture. */
  function bar(w) { var v = w / 4, p = Math.pow(10, Math.floor(Math.log(v) / Math.LN10)), m = v / p; return Math.max(1, (m >= 5 ? 5 : m >= 2 ? 2 : 1) * p); }

  /* What the law asks of a larger or special lot. Each is a thing to ask, not a ruling. */
  function rules(r, lot) {
    var L = land(r, lot), s = L.size, out = [], add = function (name, text, by) { out.push({ name: name, text: text, by: by }); };
    if (!s) return out;
    if (L.noRoad) add("The way in first", "None of this works before customers can reach the lot. Settle the right of way before you plan the rest.", "Civil Code, Articles 649 to 651");
    if (L.park) add("Protected area", "The map puts the spot inside " + L.park + ". Ask the environment office what is allowed before you spend anything.", "Protected areas law, RA 7586 and RA 11038");
    if (L.farm) add("Farm land", "Building needs a conversion order from the Department of Agrarian Reform. The rules changed in 2026, so ask what applies now. Farming needs no conversion.", "DAR; Department of Agriculture circular 32, 2026");
    if (L.water != null && L.water <= 100) add("Water beside the lot", "Keep a strip by the water clear: 3 m in towns, 20 m on farm land, 40 m on forest land.", "Water Code, Article 51");
    if (L.steep) add("Steep ground", "Land of 18% slope or more is usually public forest land unless it was released. Check the title and the land class.", "Revised Forestry Code, section 15");
    if (s.sqm >= 5000) add("Large projects", "Ask the environment office if the project needs an environmental certificate before any earthwork.", "EMB, Department of Environment and Natural Resources");
    if (s.sqm >= 1000) add("Selling it in pieces", "Splitting land and selling the lots needs a licence to sell. Renting out space does not.", "PD 957; Department of Human Settlements and Urban Development");
    if (s.sqm >= 5 * HA) add("More land than small businesses use", "A lot this large can hold a whole project. Plan it with a licensed planner before you build the first part.", "RA 10587, environmental planners");
    if (s.sqm < 200 && !L.farm) add("Small lot", "A building usually may not cover the whole lot. Ask the building office how much must stay open.", "National Building Code, Rule 8");
    return out;
  }

  /* The finding, as the heading of the section. */
  function list(a) { return a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]; }
  function head(r, lot, mine) {
    var p = plan(r, lot, mine); if (!p) return "Type the size of the lot to see what fits";
    var U = p.on.map(function (id) { return USES.filter(function (u) { return u.id === id; })[0].say; }), n = p.shops.length;
    if (n && p.shops[0].id === "have") U.unshift("the building you have"); else if (n) U.unshift(n === 1 ? "a small shop" : (n === 2 ? "two" : "three") + " small shops");
    if (p.land.noRoad) return "Once a road reaches it, " + (p.exact ? "your " + say(p.sqm) : "this lot") + " could hold " + (list(U) || "one very small stall");
    return (p.exact ? "Your " + say(p.sqm) + (p.sqm >= HA && Math.round(p.sqm / 1000) !== 10 ? " have" : " has") : /^\d/.test(lot.area) ? "A lot of " + lot.area + " has" : "A lot " + lot.area.toLowerCase() + " has") + " room for " + (list(U) || "one very small stall");
  }
  /* The finding about the floor inside, for a business that goes into a space that is there. */
  function floorHead(lot) {
    var f = floorOf(lot), k = kinds(lot); if (!f) return "Type the floor size to see what fits";
    return "Your " + (f.exact ? say(f.sqm) : "space of " + lot.floor_area.replace(/^(Under|Over)/, function (x) { return x.toLowerCase(); })) + " has room for " + (k.fit.length + k.tight.length) + " of " + k.all + " kinds of business";
  }
  /* Every business of the report against that floor, for the bars: what it usually takes, and if it fits. */
  function floorRows(r, lot) {
    return ((r && r.businesses) || []).filter(function (b) { return SPACE[b.name]; }).map(function (b) { var f = fits(b.name, lot); return { key: b.name, asked: !!b.asked, least: f.least, usual: f.usual, level: f.level, why: f.why || "" }; });
  }
  return { FLOORS: FLOORS, floorOf: floorOf, floorBand: floorBand, floorHead: floorHead, floorRows: floorRows, roomOf: roomOf, roomText: roomText, OUTDOOR: OUTDOOR, NO_BUILDING: NO_BUILDING, UPSTAIRS: UPSTAIRS, SIZES: SIZES, UNKNOWN: UNKNOWN, SPACE: SPACE, BY: BY, USES: USES, CROPS: CROPS, CROPS_BY: CROPS_BY, readSize: readSize, readFront: readFront, sizeOf: sizeOf, sizeText: sizeText, round: round, bandOf: bandOf, say: say, like: like, fits: fits, kinds: kinds, land: land, uses: uses, picked: picked, shops: shops, plan: plan, bar: bar, rules: rules, head: head, useOf: useOf, blockName: blockName, blockSays: blockSays };
});
