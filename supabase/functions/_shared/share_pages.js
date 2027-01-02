/* Every page of the public site that can be shared by itself, with its own address, words and picture (marketing plan,
 * step 2). One list for three places: the site's Worker writes the words into the page so Facebook, Messenger and Viber
 * show them (worker/index.js), the website opens the right page from the address (js/storefront.js), and the Market page
 * offers them to staff (js/office_market.js). Listings and agents have their own pages and are not in it.
 *
 * kind and key are what a shared link remembers (share_links, migration 0034). Pictures: assets/share/<pic>.jpg, made by
 * tools/share-pictures.js. A picture never shows a price that changes with the month. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SEA_SHARE_PAGES = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var TOWNS = ["agoncillo", "alitagtag", "balayan", "balete", "batangas-city", "bauan", "calaca", "calatagan",
    "cuenca", "ibaan", "laurel", "lemery", "lian", "lipa-city", "lobo", "mabini", "malvar", "mataas-na-kahoy", "nasugbu",
    "padre-garcia", "rosario", "san-jose", "san-juan", "san-luis", "san-nicolas", "san-pascual", "sta-teresita",
    "sto-tomas-city", "taal", "talisay", "tanauan-city", "taysan", "tingloy", "tuy"];
  var NAMES = { "sto-tomas-city": "Sto. Tomas City", "sta-teresita": "Sta. Teresita", "mataas-na-kahoy": "Mataas na Kahoy" };
  function townName(slug) { return NAMES[slug] || String(slug || "").split("-").map(function (w) { return w.charAt(0).toUpperCase() + w.slice(1); }).join(" "); }

  var service = function (key, title, text) { return { kind: "service", key: key, path: "/services/" + key, route: "property-value?service=" + key, title: title, text: text, pic: "service-" + key }; };
  var PAGES = [
    { kind: "home", key: "", path: "/", route: "home", title: "SEA ESTATES: homes, land and free property values in Batangas", text: "Look at houses and lots for sale and rent, check what your own property may be worth, and talk to a licensed broker.", pic: "home" },
    { kind: "tool", key: "services", path: "/services", route: "property-value", title: "Nine ways we help with property in Batangas", text: "Buying, selling, renting, pre-selling, appraisal, a licensed broker, looking after a property, title papers and financing.", pic: "services" },
    service("buy", "Buying a property in Batangas", "Tell us the town and your budget. We look for homes and lots that fit, arrange the viewings and check the papers with you."),
    service("sell", "Sell your house or lot in Batangas", "Start with what it may be worth, then a selling plan with a licensed broker. You decide before any work begins."),
    service("rent", "Rent out your property in Batangas", "We help find a tenant, check them, and prepare the lease. Looking for a place to rent? Tell us that too."),
    service("pre-selling", "Pre-selling and developer projects", "Prepare, price and launch a project, with the papers it needs before it is advertised."),
    service("appraisal", "Property appraisal in Batangas", "For a bank, an estate or a sale. Start with a free guide price, then ask for a professional valuation."),
    service("broker", "Talk to a licensed broker", "Ask about selling, buying or marketing a property. A licensed broker answers. You do not have to list with us."),
    service("manage", "Let us look after your property", "Rent, tenants and repairs, for owners who live far away or are busy."),
    service("title", "Title and property papers", "We help check a title and move the papers through the offices. Tell us what stage yours is at."),
    service("finance", "Paying for a home: bank, Pag-IBIG or developer", "Tell us what you are planning and we go through the ways to pay with you."),
    { kind: "tool", key: "value-guide", path: "/value-guide", route: "home?section=estimator", title: "What is your property in Batangas worth?", text: "A free guide price in a few minutes. It shows the BIR value and our planning estimate, and how each was worked out.", pic: "value-guide" },
    { kind: "tool", key: "town-prices", path: "/town-prices", route: "prices", title: "What property costs in every town of Batangas", text: "The middle price of a square metre of lot in each town, from what banks and Pag-IBIG are selling. New every month.", pic: "town-prices" },
    { kind: "tool", key: "agents", path: "/agents", route: "agents", title: "Find an agent you can check", text: "Agents of SEA ESTATES in Batangas, by town, with the licence we checked. You can check any agent's licence too.", pic: "agents" },
    // Shared only while the report is open to visitors (report-order/config).
    { kind: "tool", key: "location-report", path: "/location-report", route: "location-report", title: "Is this a good spot for a business?", text: "A report on one lot: the people nearby, the rivals, and the businesses the area supports.", pic: "location-report", whenOpen: true }
  ];

  function town(slug) {
    return { kind: "town", key: slug, path: "/homes/" + slug, route: "", title: "Property in " + townName(slug) + ", Batangas", text: "Houses, lots and other property in " + townName(slug) + ", with photos, prices and a free Value Guide.", pic: "town-" + slug };
  }
  function townPrices(slug) {
    return { kind: "tool", key: "town-prices." + slug, path: "/town-prices/" + slug, route: "prices?town=" + encodeURIComponent(townName(slug)), title: "What property costs in " + townName(slug) + ", Batangas", text: "The middle price of a square metre of lot in " + townName(slug) + ", next to the other towns. From banks and Pag-IBIG, new every month.", pic: "town-" + slug };
  }
  /* The land from the air behind each page's pictures (assets/land/README.md); a town shows itself. */
  var LAND = { home: "batangas", services: "batangas", "service-buy": "lipa-city", "service-sell": "nasugbu", "service-rent": "batangas-city", "service-pre-selling": "sto-tomas-city", "service-appraisal": "talisay", "service-broker": "mabini",
    "service-manage": "san-juan", "service-title": "rosario", "service-finance": "tanauan-city", "value-guide": "taal", "town-prices": "flat", agents: "san-nicolas", "location-report": "bauan" };
  function landOf(page) {
    var m = String((page && page.key) || "").match(/^town-prices\.([a-z-]+)$/), name = m ? m[1] : page && page.kind === "town" ? page.key : LAND[page && page.pic] || "batangas";
    return name === "flat" ? "/assets/land/flat.webp" : "/assets/land/towns/" + name + ".webp";
  }
  function clean(path) { return String(path || "").replace(/\/+$/, "") || "/"; }

  /* The page behind an address, or nothing. Listings and agents are not here. */
  function byPath(path) {
    var p = clean(path), m = p.match(/^\/town-prices\/([a-z-]+)$/), h = p.match(/^\/homes\/([a-z-]+)$/);
    if (m) return TOWNS.indexOf(m[1]) >= 0 ? townPrices(m[1]) : null;
    if (h) return TOWNS.indexOf(h[1]) >= 0 ? town(h[1]) : null;
    return PAGES.filter(function (x) { return x.path === p; })[0] || null;
  }
  /* The page behind what a link remembers. */
  function byKey(kind, key) {
    var m = String(key || "").match(/^town-prices\.([a-z-]+)$/);
    if (kind === "town") return TOWNS.indexOf(key) >= 0 ? town(key) : null;
    if (kind === "tool" && m) return TOWNS.indexOf(m[1]) >= 0 ? townPrices(m[1]) : null;
    return PAGES.filter(function (x) { return x.kind === kind && x.key === String(key || ""); })[0] || null;
  }
  /* Where any shared link goes: these pages, a listing or an agent. */
  function pathOf(kind, key) {
    if (kind === "listing" || kind === "agent") return key ? "/" + (kind === "listing" ? "listing" : "agents") + "/" + encodeURIComponent(key) : "/";
    var page = byKey(kind, key);
    return page ? page.path : "/";
  }
  /* What is counted for a page (page_taps.place), from the page the visitor is on: path is the hash route. */
  function placeOf(path, params) {
    var get = function (k) { return String((params && params.get && params.get(k)) || ""); }, m = String(path || "").match(/^(listing|agents)\/([^/?#]+)$/), key;
    if (m) { try { key = decodeURIComponent(m[2]); } catch (e) { key = m[2]; } return (m[1] === "listing" ? "listing:" : "agent:") + key; }
    if (path === "property-value") return get("service") && byKey("service", get("service")) ? "service:" + get("service") : "tool:services";
    if (path === "prices") return "tool:town-prices";
    if (path === "agents") return "tool:agents";
    if (path === "location-report") return "tool:location-report";
    if (path === "home" || path === "") return get("section") === "estimator" ? "tool:value-guide" : "home";
    return "";
  }
  return { PAGES: PAGES, TOWNS: TOWNS, townName: townName, town: town, townPrices: townPrices, byPath: byPath, byKey: byKey, pathOf: pathOf, landOf: landOf, placeOf: placeOf };
});
