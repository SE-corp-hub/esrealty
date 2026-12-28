/* What a customer typed as a "business idea", sorted into what the report can and cannot check.
 *
 * One file for both sides, so the form and the quick report never disagree:
 *   the page loads it (window.ESREALTY_LR_IDEA) to answer while the customer types;
 *   tools/location/quick_report.js requires it to write the report.
 *
 * classify(text) returns { type, key, why }:
 *   business  a business the calculator has figures for; key is its name there
 *   unknown   reads like a business, but there are no figures for it; a person checks it
 *   other     not a business the report tests; why says which kind:
 *             home, sell, lease, develop, farming, licence, unsure
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ESREALTY_LR_IDEA = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // Not a business, or not one this report tests. Checked first. First match wins.
  var OTHER = [
    ["unsure", /^(none|nothing|n\/?a|wala|ewan|idk|any|anything|kahit ano|not sure|no idea|test|testing)\b|don'?t know|do not know|hindi ko alam|di ko alam|not sure|no idea yet|just curious|bahala/],
    ["licence", /sabong|cockpit|casino|e-?sabong|\bbingo\b|lotto|\bstl\b|jueteng|gambl|sugal|betting|firearm|\bguns?\b|\bammo|extra service|fireworks|paputok/],
    ["sell", /^(sell|selling|ibenta|ipagbili|for sale|benta)$|\b(sell|selling|ibenta|ibebenta|ipagbili|benta)\b.*\b(lot|land|property|lupa|lote)\b|\b(lot|land|property|lupa|lote)\b.*\bfor sale\b/],
    ["develop", /subdivi|town ?house|\bcondo|housing (project|development)|row ?house|lot(s)? for sale|\bdevelop(ment|er)?\b|memorial park|cemetery|sementeryo|columbar/],
    ["lease", /\b(rent out|lease|ipaupa|paupahan) (the |ang )?(land|lot|lupa|lote)\b|land lease|lot rental|cell ?(site|tower)|billboard|solar (farm|plant|power)/],
    ["farming", /^(?!.*\b(shake|juice|store|shop|resort|restaurant|eatery|suppl\w*|feeds|dealer|stall|stand|grill|house|inasal)\b).*(pigger|babuyan|\bhog|poultry|manukan|\blayers?\b|broiler|fish ?pond|palaisdaan|tilapia|bangus|\bpalay\b|rice (farm|field|land)|palayan|\bcrops?\b|plantation|orchard|mango|coconut|niyog|banana|saging|livestock|cattle|\bgoats?\b|kambing|vegetable (farm|garden)|gulayan|sugar ?cane|corn ?(farm|field)|maisan|\bducks?\b|itikan|\bfarming\b|\btanim)/],
  ];

  // A house to live in. Checked after the businesses, so "boarding house" and "home bakery" stay businesses.
  var HOME = /\b(house|home|bahay|tirahan|residen\w*|bungalow|duplex|mansion)\b|to live in|titirhan/;

  // The customer's own words, matched to a business of the calculator. First match wins, so the
  // narrow words stand before the wide ones.
  var WORDS = [
    ["car wash", /car ?wash/], ["gas station", /gas(oline)? ?station|fuel station|\bgasoline\b|\bgasolinahan/], ["water refilling", /^water$|water (refill|station|delivery|business)|refill|\btubig\b|purified|mineral water|alkaline/],
    ["milk tea/drinks", /milk ?tea|boba|juice|shake|\bbuko\b|lemonade/], ["coffee shop", /coffee|cafe|caf\u00e9|\bkape|kapihan/],
    ["pharmacy", /pharma|botika|drug ?store|mercury drug|watsons|generika|\btgp\b/], ["bakery", /bak(e|ery)|panader[iy]a|bread|tinapay|cake|pastr/],
    ["sari-sari store", /sari.?sari|^sari\b|^tindahan$/], ["food stall/street food", /street ?food|food ?(stall|cart|kiosk|stand)|fish ?ball|kwek|isaw|ihaw|siomai|takoyaki|turon|palamig|siopao|shawarma|lechon manok|(bbq|barbecue|burger|lugaw|snack) ?(stand|stall|cart)/], ["fruit/vegetable stand", /fruit|vegetable|prutas|gulay/], ["tailoring/alterations", /tailor|patahi|sewing|modista|dress ?mak|alteration/],
    ["convenience/minimart", /sari|tindahan|mini ?(mart|grocery|stop)|convenience|7.?eleven|alfamart|uncle john|^store$|variety store|general merchandise/], ["grocery/supermarket", /grocery|supermarket|talipapa|wet market|palengke|tiangge/],
    ["rice mill", /rice ?mill|kiskisan/], ["meat/frozen/rice", /\bmeat|frozen|bigas|\brice\b|karne|chicken dealer|dressed chicken/], ["LPG", /\blpg\b|gasul/], ["laundry", /laund|labada/],
    ["salon/barber", /salon|barber|parlor|\bnails?\b|lash|pagupit/], ["school supplies", /school suppl/], ["printing/computer", /print|computer|piso ?net|internet caf|photocop|xerox/],
    ["tutorial/daycare", /tutor|day ?care|review cent|learning cent/], ["storage/warehouse", /storage|warehouse|bodega/], ["dorm/apartment", /dorm|apartment|boarding|bed ?space|paupahan|upahan|for rent|rental (unit|room)|room for rent/],
    ["bar/nightlife", /\bbar\b|ktv|videoke|karaoke|\bpub\b|resto ?bar/], ["eatery/restaurant", /eatery|carinderia|karinderya|restaurant|resto|lomi|grill|kainan|barbecue|bbq|\bfood|lechon|jollibee|mcdo|mang inasal|chowking|andok|fast ?food|siomai|burger|pizza|shawarma|pares|bulalo|gotohan|turo-?turo|samgyup|fried chicken|inasal/],
    ["clothing/shoes", /cloth|ukay|boutique|shoes|apparel|rtw/], ["phones/electronics", /phone|gadget|electronic/], ["furniture/appliances", /furniture|appliance/], ["hardware", /hardware|construction suppl|lumber/],
    ["bank/lending/pawnshop", /pawn|lending|remit|\bbank\b|sanglaan|padala/], ["courier/cargo", /courier|cargo|parcel|j&t|\blbc\b/], ["pet shop/vet", /\bpets?\b|\bvet|groom/], ["dental clinic", /dent/], ["optical", /optical|\beye/],
    ["medical clinic/lab", /clinic|laborator|diagnostic|lying/], ["gym", /\bgym\b|fitness/], ["spa/massage", /\bspa\b|massage|hilot/], ["private school", /school|academy|montessori/], ["auto/motor parts", /parts|auto supply/],
    ["auto/motor repair", /repair|vulcaniz|talyer|mechanic/], ["car/motorcycle dealer", /dealer/], ["events place", /event|venue|pavilion|function hall/], ["private pool/resort", /resort|\bpool\b/],
    ["hotel/inn", /hotel|\binn\b|pension|lodge|motel/], ["vacation rental/campsite", /airbnb|staycation|glamping|camp|transient/], ["sports court/field", /court|badminton|pickleball|futsal|basketball/],
    ["amusement/attraction", /amusement|playground|theme park|water ?park/], ["hospital", /hospital/], ["funeral/memorial", /funeral|punerarya/], ["plant nursery/garden", /nursery|garden|\bplants\b|halaman/],
    ["agri supply/feeds", /agri|feeds|poultry suppl/], ["farm/agri-tourism", /farm/], ["factory/manufacturing", /factory|manufactur/],
    ["construction/contractor", /contractor|construction/], ["subdivision/real estate office", /real estate|realty|broker/],
  ];
  // Words above that name no business of the calculator: they are sent to a person.
  var NO_FIGURES = { "school supplies": 1, "rice mill": 1 };

  function tidy(text) { return String(text == null ? "" : text).toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, " ").trim(); }

  function classify(text) {
    var t = tidy(text);
    // Fewer than three letters in a row cannot name a business.
    if (!/[a-z\u00f1]{3}/.test(t)) return { type: "other", key: "", why: "unsure" };
    for (var i = 0; i < OTHER.length; i++) if (OTHER[i][1].test(t)) return { type: "other", key: "", why: OTHER[i][0] };
    for (var j = 0; j < WORDS.length; j++) {
      if (WORDS[j][1].test(t)) return NO_FIGURES[WORDS[j][0]] ? { type: "unknown", key: "", why: "" } : { type: "business", key: WORDS[j][0], why: "" };
    }
    if (HOME.test(t)) return { type: "other", key: "", why: "home" };
    // Letters with no vowel, or one letter repeated, are not words.
    if (!/[aeiou]/.test(t) || /^(.)\1+$/.test(t.replace(/\s/g, "")) || /^(asdf|qwer|zxcv|hjkl|abc|xyz)/.test(t)) return { type: "other", key: "", why: "unsure" };
    return { type: "unknown", key: "", why: "" };
  }

  // What to tell the customer, in plain words. The page translates these.
  var SAY = {
    home: "A house to live in is not a business, so we cannot test it. We can rank the best businesses for the spot instead.",
    sell: "Selling the lot is a price question, not a business. Our Value Guide estimates the price. Here we can rank the best businesses for the spot.",
    lease: "Renting out the land is not something this report can test. We can rank the best businesses for the spot instead.",
    develop: "Dividing or developing land needs a licensed planner, so this report does not cover it. We can rank the best businesses for the spot instead.",
    farming: "Farming depends on soil, water and zoning, which this report does not test. We can rank the best businesses for the spot instead.",
    licence: "This needs a special government licence, so we do not check it. We can rank the best businesses for the spot instead.",
    unsure: "Not sure yet? We can rank the best businesses for the spot instead.",
    unknown: "We have no figures for this business yet. A person will look at it for the checked report, and the report still ranks the best businesses.",
  };
  // The same, as written in the quick report about an idea that was not tested.
  var NOTE = {
    home: "is a house to live in, not a business, so it was not tested.",
    sell: "is about selling the lot, which is a price question, so it was not tested.",
    lease: "is about renting out the land, which this report does not test.",
    develop: "is land development, which needs a licensed planner, so it was not tested.",
    farming: "is farming, which depends on soil, water and zoning, so it was not tested.",
    licence: "needs a special government licence, so it was not checked.",
    unsure: "does not name a business, so it was not tested.",
  };

  // How each business of the calculator is named in a sentence.
  var NOUN = {
    "sari-sari store": "a sari-sari store", "food stall/street food": "a food stall", "fruit/vegetable stand": "a fruit and vegetable stand", "tailoring/alterations": "a tailoring shop", "convenience/minimart": "a convenience store or minimart", "grocery/supermarket": "a grocery", "meat/frozen/rice": "a meat, frozen goods or rice store",
    "water refilling": "a water refilling station", "bakery": "a bakery", "LPG": "an LPG store", "laundry": "a laundry shop", "pharmacy": "a pharmacy", "salon/barber": "a salon or barber shop",
    "printing/computer": "a printing or computer shop", "tutorial/daycare": "a tutorial or daycare centre", "dorm/apartment": "an apartment or boarding house", "eatery/restaurant": "an eatery",
    "coffee shop": "a coffee shop", "milk tea/drinks": "a milk tea or drinks shop", "bar/nightlife": "a bar", "clothing/shoes": "a clothing or shoe store", "phones/electronics": "a phone and gadget store",
    "furniture/appliances": "a furniture or appliance store", "hardware": "a hardware store", "bank/lending/pawnshop": "a pawnshop or lending office", "courier/cargo": "a courier or cargo branch",
    "dental clinic": "a dental clinic", "medical clinic/lab": "a medical clinic or laboratory", "optical": "an optical shop", "gym": "a gym", "spa/massage": "a spa or massage shop", "pet shop/vet": "a pet shop or vet clinic",
    "private school": "a private school", "car/motorcycle dealer": "a car or motorcycle dealer", "gas station": "a gas station", "car wash": "a car wash", "auto/motor repair": "a car or motorcycle repair shop",
    "auto/motor parts": "a car or motorcycle parts store", "private pool/resort": "a private pool or resort", "hotel/inn": "a hotel or inn", "vacation rental/campsite": "a vacation rental or campsite",
    "events place": "an events place", "sports court/field": "a sports court", "amusement/attraction": "an amusement place", "hospital": "a hospital", "funeral/memorial": "a funeral home or memorial park",
    "farm/agri-tourism": "a farm that takes visitors", "plant nursery/garden": "a plant nursery", "storage/warehouse": "a storage space or warehouse", "agri supply/feeds": "an agri supply or feeds store",
    "factory/manufacturing": "a small factory", "construction/contractor": "a construction or contractor office", "subdivision/real estate office": "a real estate office",
};

  /* Names for a heading or a table. The calculator's own names ("tutorial/daycare",
   * "housing+utilities") never reach the customer: title() gives "Tutorial or daycare centre" and
   * group() gives "Housing and utilities". A name the lists do not hold is tidied, not dropped. */
  var GROUP = { "durables": "Appliances and furniture", "house upkeep": "House upkeep and repairs" };
  function label(s) { s = String(s == null ? "" : s).replace(/\s*\/\s*/g, " or ").replace(/\s*\+\s*/g, " and ").trim(); return s.charAt(0).toUpperCase() + s.slice(1); }
  function nounOf(name) {
    var k = String(name == null ? "" : name).trim();
    return NOUN[k] || NOUN[k.toLowerCase()] || "";
  }
  function title(name) { var n = nounOf(name); return n ? label(n.replace(/^an? /, "")) : label(name); }
  function group(name) { var k = String(name == null ? "" : name).trim().toLowerCase(); return GROUP[k] || label(k); }

  /* The finding of each report section, as its heading. The page and the PDF both call this, so
   * the two never disagree. Every figure comes from the report record itself. */
  function nf(n) { return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function reach(km) { var m = Math.round((Number(km) || 0) * 1000); return m < 1000 ? m + " m" : (Math.round(m / 100) / 10) + " km"; }
  function heads(r) {
    r = r || {};
    var biz = r.businesses || [], top = biz[0], rings = (r.people || {}).rings || [], loc = r.location || {};
    var r1 = rings.filter(function (x) { return x.km === 1; })[0], walk = ((r.access || {}).walkers || {}).min10, near = function (v) { v = Math.round(Number(v) || 0); var p = Math.pow(10, Math.max(0, String(v).length - 2)); return nf(Math.round(v / p) * p); };
    var out = { biz: "Businesses checked at this spot", people: "People and spending nearby", place: "The land around the spot", next: "What to do next" };
    var groups = (r.about || {}).tier === "lighter" && (r.verdict || {}).groups;
    // The lighter report sorts by the people who live within a walk, and compares no shops.
    if (groups) out.biz = groups.enough.length > 1 ? "Enough people for " + groups.enough.length + " kinds of small business" : groups.enough.length ? "Enough people for one kind of small business" : groups.low.length ? "People on the low side for every small shop" : "Too few people for a small shop";
    else if (top) {
      var here = Number(top.here) || 0, usual = Number(top.usual) || 0, name = title(top.name), bare = nounOf(top.name).replace(/^an? /, "") || name;
      out.biz = here === 0 && top.unsure ? "Our map misses shops here"
        : here === 0 && usual > 0 ? "No " + bare + " within " + reach(top.radius_km)
        : here < usual ? name + ": fewer here than usual"
        : "No business has a clear gap here";
    }
    // Where the roofs say far more people than the population map, the houses are the figure to trust.
    var rc = (r.people || {}).roof_check, roofs = rc && rc.people_from_roofs > 1.5 * rc.people_on_map;
    var foot = walk == null ? "" : ", " + near(walk) + (roofs ? " people" : "") + " within a 10-minute walk";
    if (roofs) out.people = nf(rc.roofs) + " houses within 1 km" + foot;
    else if (r1) out.people = "About " + near(r1.mid) + " people within 1 km" + foot;
    else if (rings.length) out.people = "About " + nf(rings[rings.length - 1].mid) + " people within " + rings[rings.length - 1].km + " km";
    var cover = (loc.land_cover || []).slice().sort(function (a, b) { return b.pct_1km - a.pct_1km; })[0], sl = loc.slope_pct == null ? null : Number(loc.slope_pct);
    var ground = sl == null ? "" : sl < 3 ? "flat ground" : sl < 8 ? "a gentle slope" : sl < 18 ? "sloping ground" : "steep ground";
    if (cover && cover.pct_1km >= 40) out.place = "Mostly " + String(cover.name).toLowerCase() + " nearby" + (ground ? ", on " + ground : "");
    else if (cover) out.place = "Mixed land nearby" + (ground ? ", on " + ground : "");
    else if (ground) out.place = "The spot is on " + ground;
    return out;
  }
  /* How a business stands against the usual number: the same words on the page and in the PDF. */
  function gap(b) {
    var here = Number(b.here) || 0, usual = Number(b.usual) || 0;
    return here === 0 && b.unsure ? "None on our map" : here === 0 ? "None nearby" : here < usual ? "Fewer than usual" : here > Math.max(usual, Number(b.usual_high) || 0) ? "More than usual" : "About usual";
  }

  return { classify: classify, SAY: SAY, NOTE: NOTE, NOUN: NOUN, title: title, group: group, heads: heads, gap: gap };
});
