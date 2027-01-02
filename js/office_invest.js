/* The Investment check of the back office: seven short steps with the answer beside them, one page
 * for the result, a few questions, and the papers to print. The sums are ESREALTY.core's and are not
 * touched here; this file holds the words, what is still missing, and how the pages look. UMD: the
 * browser gets window.ESREALTY_OFFICE_INVEST, Node gets module.exports (tests/office_invest_node.js). */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ESREALTY_OFFICE_INVEST = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /* [short name, the question, what to know] */
  var STEPS = [
    ["Lot", "What are you buying?", "Its size matters most."],
    ["Place", "Where is it?", "The town sets the land price we compare with."],
    ["Price", "What will it cost to buy?", "Type what the seller asks. Usual fees are filled in."],
    ["Pay", "How will you pay for it?", "Cash or a loan."],
    ["Build", "What will you build?", "Choose a plan and the usual size and cost are filled in. Change what you know."],
    ["Earn", "How will it earn?", "Sell it, rent it out, or both."],
    ["Compare", "What did others sell for?", "You can skip this. It goes in the printed summary."]
  ];
  var PLANS = { "Vacant Lot": "Keep it as land", "Townhouse": "Townhouses", "Apartment": "Apartments for rent", "Shophouse": "Shophouses", "Commercial": "Shops for rent", "Warehouse": "A warehouse", "Mixed Use": "Homes and shops together", "Subdivision": "Lots for sale", "Subdivision + Shophouse": "Lots for sale and shophouses" };
  /* What each plan asks for. The names are the fields of the record. */
  var ASKS = {
    "Vacant Lot": [], "Townhouse": ["units", "floorArea", "constCostPerSqm", "buildMonths"], "Apartment": ["units", "floors", "floorArea", "constCostPerSqm", "buildMonths"],
    "Shophouse": ["units", "floors", "floorArea", "constCostPerSqm", "buildMonths"], "Commercial": ["floors", "floorArea", "constCostPerSqm", "buildMonths"], "Warehouse": ["floors", "floorArea", "constCostPerSqm", "buildMonths"],
    "Mixed Use": ["mixResPct", "floorArea", "constCostPerSqm", "buildMonths"], "Subdivision": ["lots", "lotSqm", "roadPct", "openSpacePct", "lotDevCostPerSqm", "buildMonths"],
    "Subdivision + Shophouse": ["lots", "lotSqm", "shophouseLots", "floorArea", "roadPct", "openSpacePct", "lotDevCostPerSqm", "constCostPerSqm", "buildMonths"]
  };
  var ASK_WORDS = { units: "How many units", floors: "Floors", floorArea: "Floor area to build, sqm", constCostPerSqm: "Cost to build, pesos a sqm", buildMonths: "Months to build", lots: "How many lots", lotSqm: "Size of one lot, sqm", shophouseLots: "Lots kept for shophouses", roadPct: "Roads, % of the land", openSpacePct: "Parks, % of the land", lotDevCostPerSqm: "Cost to develop, pesos a sqm", mixResPct: "Homes, % of the floor area" };
  /* The ready-made plans the sums compare with yours. */
  var IDEAS = {
    buyhold: ["Buy the land and keep it", "Sell it after 10 years."], develop_sell: ["Build townhouses and sell them", ""], apartment: ["Build apartments and rent them out", ""], shophouse: ["Build shophouses and sell them", ""],
    subdivide: ["Split it into lots and sell them", ""], subdivide_shophouse: ["Split it, and build a few shophouses", ""], raw_land: ["Sell the land again soon", "In about 2 years."], commercial: ["Build shops and rent them out", ""], mixed: ["Build homes over shops and rent them out", ""]
  };
  var MODES = [["sell", "Sell it"], ["rent", "Rent it out"], ["hybrid", "Sell some, rent some"]];
  var PAY = [["Cash", "Cash"], ["Bank Loan", "Bank loan"], ["Pag-IBIG", "Pag-IBIG loan"], ["Private Investor", "Private lender"], ["Joint Venture", "A partner"], ["Seller Financing", "The seller lets you pay over time"]];
  var RISKS = {
    Flood: ["Floods", "Check the flood map, and ask the neighbours before you pay."], Earthquake: ["Earthquakes", "Have an engineer design it to the building code."],
    Legal: ["The papers", "Ask for the title and the tax declaration, then check them at the Registry of Deeds."], Market: ["The selling price", "See if it still earns when you sell for 15% less."],
    Construction: ["The building cost", "Agree on one full price with the builder, and keep 10% aside."], Financing: ["The loan", "Compare lenders, and ask for a fixed rate."],
    Vacancy: ["Empty units", "Look for renters before the building is done."], Economic: ["Land prices", "They may rise slower than you typed."], Political: ["Local rules", "Ask the city hall what is planned for the area."]
  };
  var LEVELS = { low: "Low", medium: "Some", high: "High" };

  function N(v) { var n = typeof v === "number" ? v : parseFloat(String(v == null ? "" : v).replace(/,/g, "")); return isFinite(n) ? n : 0; }
  function list(a) { return a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]; }
  function some(n, one, many) { return n + " " + (n === 1 ? one : many || one + "s"); }

  /* What is still missing in a step: [field, what to say, short name for the answer box]. */
  function errors(step, d) {
    var p = d.property || {}, dev = d.development || {}, s = d.sales || {}, out = [];
    if (step === 1) {
      if (!String(p.name || "").trim()) out.push(["property.name", "Give it a name, so you can find it again", ""]);
      if (!(N(p.lotArea) > 0)) out.push(["property.lotArea", "Type the size of the lot", "the lot size"]);
    }
    if (step === 2 && !String(p.city || "").trim() && !(N(p.lat) && N(p.lng))) out.push(["property.city", "Choose the town, or drop a pin on the map", "the town"]);
    if (step === 3 && !(N((d.purchase || {}).price) > 0)) out.push(["purchase.price", "Type the asking price", "the asking price"]);
    if (step === 5) {
      if (dev.devType === "Subdivision") { if (!(N(dev.lots) > 0)) out.push(["development.lots", "Type how many lots", "how many lots"]); }
      else if (dev.devType !== "Vacant Lot" && !(N(dev.floorArea) > 0)) out.push(["development.floorArea", "Type the floor area to build", "the floor area"]);
    }
    if (step === 6) {
      if (s.saleMode !== "sell" && dev.devType !== "Vacant Lot" && !(N(s.rentalRatePerSqm) > 0)) out.push(["sales.rentalRatePerSqm", "Type the rent", "the rent"]);
      if (!(N(s.sellPricePerSqm) > 0)) out.push(["sales.sellPricePerSqm", s.saleMode === "rent" ? "Type what it could sell for one day" : "Type the selling price", "the selling price"]);
      // The whole price typed where one square metre is asked gives an answer in the hundreds of millions.
      else if (N(s.sellPricePerSqm) > (dev.devType === "Vacant Lot" || dev.devType === "Subdivision" ? 3e6 : 1e6)) out.push(["sales.sellPricePerSqm", "This looks like the whole price. Type the price of one square metre", "the selling price of one square metre"]);
      if (s.saleMode !== "sell" && N(s.rentalRatePerSqm) > 2e4) out.push(["sales.rentalRatePerSqm", "This looks like the rent of the whole place. Type the rent of one square metre", "the rent of one square metre"]);
    }
    return out;
  }
  /* The first step that still lacks something, or 0. */
  function stopsAt(d) { for (var i = 1; i <= STEPS.length; i++) if (errors(i, d).length) return i; return 0; }
  function missing(d) { var out = []; for (var i = 1; i <= STEPS.length; i++) errors(i, d).forEach(function (e) { if (e[2]) out.push(e[2]); }); return out; }
  function done(d, seen) { return STEPS.map(function (s, i) { return i === STEPS.length - 1 ? (d.comparables || []).some(function (c) { return N(c.price) > 0; }) : i < seen && !errors(i + 1, d).length; }); }

  /* f: {missing, mode, profit, roi, spend, rent (a year, after costs)}, h: {money, pct} */
  function answer(f, h) {
    if (f.missing.length) return { state: "wait", top: "What you would earn", big: "Not yet", say: "Still to type: " + list(f.missing) + "." };
    var ahead = f.profit >= 0;
    if (f.mode === "rent") return { state: f.rent > 0 ? ahead ? "good" : "thin" : "bad", top: "Rent left each year, after costs", big: h.money(f.rent), say: "If you sold it at your price, you would be " + h.money(Math.abs(f.profit)) + (ahead ? " ahead." : " short.") };
    return { state: !ahead ? "bad" : f.roi < 0.08 ? "thin" : "good", top: ahead ? "You would earn" : "You would lose", big: h.money(Math.abs(f.profit)),
      say: h.pct(Math.abs(f.roi)) + (ahead ? " on top of" : " of") + " the " + h.money(f.spend) + " you spend." + (f.mode === "hybrid" && f.rent > 0 ? " Plus " + h.money(f.rent) + " a year in rent while you keep it." : "") };
  }
  /* f: {roi, irr, place, demand, safe, high: [names], fees (share), rentRate, mode, short} */
  function signs(f, h) {
    var good = [], bad = [];
    if (f.roi >= 0.15) good.push("You would earn " + h.pct(f.roi) + " on what you spend. 8% is the least to look for.");
    if (f.irr >= 0.12) good.push("That is about " + h.pct(f.irr) + " a year.");
    if (f.place >= 65) good.push("The place scores " + f.place + " of 100.");
    if (f.safe >= 70) good.push("Few things look risky.");
    if (f.roi < 0.08) bad.push((f.roi < 0 ? "You would not get back what you spend." : "You would earn " + h.pct(f.roi) + ", less than the 8% to look for.") + " Offer less, or bring the building cost down.");
    if (f.mode === "rent" && f.rentRate < 0.05) bad.push("The rent is small for what you build: " + h.pct(f.rentRate) + " a year.");
    if (f.demand < 50) bad.push("Few buyers or renters are likely here.");
    if (f.high.length) bad.push("High risk: " + list(f.high.map(function (n) { return (RISKS[n] || [n])[0].toLowerCase(); })) + ".");
    if (f.fees > 0.06) bad.push("The fees to buy are " + h.pct(f.fees) + " of the cost. That is a lot.");
    if (f.short > 0) bad.push("This kind of lender usually lends " + h.money(f.short) + " less than you want to borrow.");
    return { good: good, bad: bad };
  }

  /* Questions staff may ask, and the words that lead to each. Answers come from the sums, not from AI. */
  var ASK = [
    ["earn", "What would I earn?", /earn|profit|roi|return|kita|tubo|gain/i], ["cash", "How much cash do I need?", /cash|equity|down|puhunan|pera|loan|month|utang/i],
    ["risk", "What could go wrong?", /risk|wrong|danger|problem|flood|baha|delikado/i], ["offer", "What should I offer?", /offer|price|negotiat|tawad|presyo|magkano/i],
    ["place", "Is the place good?", /place|location|area|town|lugar/i], ["buy", "Should I buy it?", /buy|grade|recommend|should|worth|bili/i]
  ];
  var LV = { low: 0, medium: 1, high: 2 };
  function topic(q) { var hit = ASK.filter(function (a) { return a[2].test(q); })[0]; return hit ? hit[0] : ""; }
  /* f: the facts of answer() and signs(), plus {name, cash, loan, monthly, offer, most, risks, grade, pass} */
  function reply(q, f, h) {
    if (!f) return "Put in the numbers first. Then I can answer.";
    if (f.missing.length) return "I still need " + list(f.missing) + ".";
    var t = topic(q), a = answer(f, h);
    if (t === "earn") return a.top + " " + a.big + ". " + a.say;
    if (t === "cash") return "You need " + h.money(f.cash) + " of your own" + (f.toBuy > 0 && f.cash - f.toBuy > 1 ? ": " + h.money(f.toBuy) + " to buy it and " + h.money(f.cash - f.toBuy) + " to build." : ".") + (f.loan > 0 ? " The loan is " + h.money(f.loan) + ", at " + h.money(f.monthly) + " a month." : " There is no loan.");
    if (t === "risk") {
      var top = f.risks.slice().sort(function (x, y) { return LV[y.level] - LV[x.level]; }), first = top.filter(function (r) { return r.level === top[0].level; }).slice(0, 3);
      return (top[0].level === "low" ? "Nothing stands out. Still check " : "Watch ") + list(first.map(function (r) { return (RISKS[r.name] || [r.name])[0].toLowerCase(); })) + ". " + first.map(function (r) { return (RISKS[r.name] || ["", r.mitigation])[1]; }).join(" ");
    }
    if (t === "offer") return "Start at " + h.money(f.offer) + (f.most > 0 ? ", and do not pay more than " + h.money(f.most) + ". That limit comes from our own price list for the town, which is only a rough guide." : ".");
    if (t === "place") return "It scores " + f.place + " of 100 for the place, and " + f.demand + " for buyers and renters. 60 is average.";
    if (t === "buy") return (f.pass ? "It is worth a closer look, grade " + f.grade + ". Check the title, the zone and the flood map before you pay." : "Not at this price, grade " + f.grade + ". " + (signs(f, h).bad[0] || ""));
    return "I can answer these: " + ASK.map(function (x) { return x[1].replace("?", "").toLowerCase(); }).join(", ") + ".";
  }

  var PAPERS = [
    ["summary", "Everything on this property", "What you typed, the costs, the result, the risks and the homes compared.", "print", "Print or save as PDF"],
    ["exec", "One page", "The result and the main figures.", "print", "Print or save as PDF"],
    ["feas", "Costs and other plans", "What it costs to build, beside nine other ways to use the lot.", "print", "Print or save as PDF"],
    ["bank", "For the bank", "The loan and the first five years of payments.", "download", "Download for Excel"],
    ["fin", "All the figures", "The result, the costs and the money year by year.", "download", "Download for Excel"],
    ["budget", "Building costs", "One line for each cost.", "download", "Download a CSV"],
    ["amort", "Every loan payment", "Month by month until it is paid.", "download", "Download a CSV"]
  ];
  var PARTS = [["overview", "Summary"], ["money", "The money"], ["scenarios", "Other plans"], ["place", "Place and risks"], ["feasibility", "Units on the lot"], ["details", "Your numbers"]];
  /* The ten old tabs live in these six. */
  var OLD_PARTS = { ai: "place", location: "place", risk: "place", returns: "money", development: "money", financing: "money" };
  function part(tab) { var t = OLD_PARTS[tab] || tab; return PARTS.some(function (x) { return x[0] === t; }) ? t : "overview"; }

  /* h: {esc, icon, money, pct, n (thousands), num, D, fold, facts, empty, more, regions, pinMap, plotMap} */
  function painter(h) {
    var esc = h.esc, icon = h.icon, D = h.D;
    function field(label, input, hint, wide) { return '<div class="field' + (wide ? " is-wide" : "") + '"><label>' + label + "</label>" + input + (hint ? '<div class="field-hint">' + hint + "</div>" : "") + "</div>"; }
    /* An amount nobody typed is left empty. A percentage of 0 is an answer, so it shows. */
    function num(path, v, o) { o = o || {}; return '<input class="input input-num" data-g="' + path + '" value="' + (N(v) || o.zero ? esc(h.n(N(v))) : "") + '" inputmode="decimal" autocomplete="off"' + (o.ph ? ' placeholder="' + esc(o.ph) + '"' : "") + ">"; }
    function pct(path, v) { return num(path, v, { zero: true }); }
    function txt(path, v, ph) { return '<input class="input" data-g="' + path + '" value="' + esc(v == null ? "" : v) + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : "") + ">"; }
    function options(items, now) { return items.map(function (o) { var v = Array.isArray(o) ? o[0] : o, l = Array.isArray(o) ? o[1] : o; return '<option value="' + esc(v) + '"' + (v === (now == null ? "" : now) ? " selected" : "") + ">" + esc(l) + "</option>"; }).join(""); }
    function pick(path, now, items, id) { return '<select class="input"' + (id ? ' id="' + id + '"' : "") + ' data-g="' + path + '">' + options(items, now) + "</select>"; }
    function pair(html) { return '<div class="office-pair">' + html + "</div>"; }
    function tick(attr, key, on, label) { return '<button type="button" class="opt' + (on ? " on" : "") + '" ' + attr + '="' + esc(key) + '" aria-pressed="' + !!on + '">' + esc(label || key) + "</button>"; }
    /* rows: [title, small words, amount, key, is it the total] */
    function lines(rows) { return '<ul class="office-ranks">' + rows.filter(Boolean).map(function (r) { return "<li" + (r[3] ? ' data-line="' + r[3] + '"' : "") + (r[4] ? ' class="sum"' : "") + "><div><b>" + r[0] + "</b>" + (r[1] ? "<span>" + r[1] + "</span>" : "") + "</div><b>" + r[2] + "</b></li>"; }).join("") + "</ul>"; }
    function costs(rows) { return lines(rows.filter(function (r) { return r[4] || Math.round(r[5]) !== 0; }).map(function (r) { return [r[0], r[1], h.money(r[5]), r[3], r[4]]; })); }
    function plan(type) { return PLANS[type] || type || ""; }
    function place(p) { return [p.barangay, p.city, p.province].filter(Boolean).join(", "); }

    /* ---- the seven steps ---- */
    var body = {
      1: function (d) {
        var p = d.property, built = h.hasBuilding(p.propertyType);
        return pair(field("Name", txt("property.name", p.name, "Lot in Poblacion, Bauan")) + field("Kind of property", pick("property.propertyType", p.propertyType, D.PROPERTY_TYPES)) + field("Lot, sqm", num("property.lotArea", p.lotArea))) +
          (built ? h.fold("The building on it", "<p>This goes in the printed summary. It does not change the result.</p>" +
            pair(field("Kind of building", pick("property.structureType", p.structureType, h.BUILDINGS)) + field("Year built", num("property.yearBuilt", p.yearBuilt)) + field("Floors", num("property.floors", p.floors)) + field("Floor area, sqm", num("property.existingFloorArea", p.existingFloorArea)) +
              field("Condition", pick("property.condition", p.condition, h.CONDITIONS)) + field("Worth of the building, pesos", num("property.improvementValue", p.improvementValue)) + field("Does it earn rent now?", pick("property.incomeGenerating", p.incomeGenerating, ["No", "Yes"])) +
              (p.incomeGenerating === "Yes" ? field("Rent a month, pesos", num("property.monthlyIncome", p.monthlyIncome)) : "")) +
            (p.structureType === "Mixed Use" ? '<div class="office-opts" role="group" aria-label="What is in the building">' + h.MIXES.map(function (s) { return tick("data-struct", s, (p.structures || []).indexOf(s) >= 0); }).join("") + "</div>" : ""), true) : "") +
          h.fold("The road, the zone and floods", pair(field("Width at the road, metres", num("property.frontage", p.frontage)) + field("Depth, metres", num("property.depth", p.depth)) + field("Road width, metres", num("property.roadWidth", p.roadWidth)) +
            field("Kind of road", pick("property.roadType", p.roadType, ["National Highway", "Provincial Road", "City / Municipal Road", "Barangay Road", "Private Road"])) + field("Zone", pick("property.zoning", p.zoning, ["Residential", "Commercial", "Industrial", "Agricultural", "Mixed"])) +
            field("Used now as", pick("property.landUse", p.landUse, ["Residential", "Commercial", "Industrial", "Agricultural", "Mixed"])) + field("Does it flood?", pick("property.floodRisk", p.floodRisk, [["None", "Never"], ["Low", "Rarely"], ["Medium", "Sometimes"], ["High", "Often"]]))) +
            '<div class="office-opts" role="group" aria-label="What is already connected">' + D.UTILITIES.map(function (u) { return tick("data-util", u, (p.utilities || {})[u]); }).join("") + "</div>");
      },
      2: function (d) {
        var p = d.property, loc = d.location, counts = loc.nearbyCounts || {}, kinds = Object.keys(counts), none = kinds.filter(function (k) { return !counts[k]; }), at = loc.analysis && loc.analysis.analyzedAt;
        var scores = [["accessibilityScore", "Easy to reach"], ["trafficScore", "Traffic"], ["populationScore", "People living near"], ["futureDevScore", "Growth to come"], ["competitionScore", "Rivals"], ["commercialGrowthScore", "Shops opening"]];
        return pair(field("Region", h.regionPick(p.region)) + field("Province", h.provincePick(p.region, p.province)) + field("City or town", h.cityPick(p.region, p.province, p.city)) + field("Barangay", txt("property.barangay", p.barangay)) + field("Street and number", txt("property.address", p.address))) +
          h.pinMap("wz-map", p.lat, p.lng) +
          '<div class="office-buttons"><button type="button" class="btn btn-ghost" id="wz-ai-loc">' + icon("search", 15) + ' Look around this place</button></div><p class="dim" id="wz-ai-loc-status" role="status">' + (at ? lookedWords(loc.analysis.typesFound) : "Drop a pin first. This counts the schools, shops and rides within 1 km.") + "</p>" +
          (kinds.length ? '<ul class="invest-near">' + kinds.map(function (k) { return '<li class="nc-card"><span>' + esc(NEAR[k] || k) + "</span><b>" + counts[k] + "</b></li>"; }).join("") + "</ul>" + (none.length ? "<p>Not on the free map within 1 km: " + esc(list(none.map(function (k) { return (NEAR[k] || k).toLowerCase(); }))) + ". It can miss some, so ask there.</p>" : "")
            : h.fold("Tick what is near, if you know the place", '<div class="office-opts" role="group" aria-label="What is near">' + D.NEARBY_TYPES.map(function (n) { return tick("data-near", n, (loc.nearby || {})[n], NEAR[n]); }).join("") + "</div>")) +
          h.fold("Scores for this place, out of 100", "<p>Look around this place fills these in. 60 is average.</p>" + pair(scores.map(function (s) { return field(s[1], pct("location." + s[0], loc[s[0]])); }).join(""))) +
          h.fold("Title and exact corners", pair(field("Kind of title", pick("property.titleKind", p.titleKind, [["", "Choose"], ["TCT", "TCT, for land"], ["OCT", "OCT, the first title"], ["CCT", "CCT, for a condo"], ["Tax Declaration", "Tax declaration only"]].concat(p.titleKind && ["TCT", "OCT", "CCT", "Tax Declaration"].indexOf(p.titleKind) < 0 ? [p.titleKind] : []))) +
            field("Title number", txt("property.titleNo", p.titleNo, "T-123456")) + field("Lot number", txt("property.lotNo", p.lotNo)) + field("Survey number", txt("property.surveyNo", p.surveyNo)) + field("Registry of Deeds", txt("property.registryDeeds", p.registryDeeds))) + h.plotMap("wz-plot", p.landPolygon, p.plotArea), !!(p.landPolygon && p.landPolygon.length), "data-wz-plot");
      },
      3: function (d) {
        var b = d.purchase;
        return pair(field("Asking price, pesos", num("purchase.price", b.price)) + field("Price you may agree on", num("purchase.negotiatedPrice", b.negotiatedPrice), "Leave it empty to use the asking price.") +
          field("Who is selling?", pick("purchase.sellerType", b.sellerType, [["Owner", "The owner"], ["Broker", "A broker"], ["Developer", "A developer"], ["Bank Foreclosed", "A bank, foreclosed"], ["Auction", "An auction"]]))) + '<div data-invest-note></div>' +
          h.fold("Fees to buy", "<p>Usual amounts are filled in. Type the real ones when you have them.</p>" + pair(field("Taxes", num("purchase.taxes", b.taxes)) + field("Transfer fees", num("purchase.transferFees", b.transferFees)) + field("Lawyer", num("purchase.legalFees", b.legalFees)) + field("Survey", num("purchase.surveyCost", b.surveyCost)) + field("Other", num("purchase.miscCost", b.miscCost))));
      },
      4: function (d) {
        var f = d.financing, cash = f.type === "Cash";
        return pair(field("How", pick("financing.type", f.type, PAY)) + (cash ? "" : field("Loan, % of the price", pct("financing.loanPct", f.loanPct)) + field("Interest a year, %", pct("financing.interestRate", f.interestRate)) + field("Years to pay", num("financing.years", f.years)))) + '<div data-invest-note></div>';
      },
      5: function (d) {
        var dev = d.development, asks = ASKS[dev.devType] || ASKS.Townhouse;
        return pair(field("The plan", pick("development.devType", dev.devType, D.DEV_TYPES.map(function (t) { return [t, plan(t)]; }))) + asks.map(function (k) { return field(ASK_WORDS[k], /Pct$/.test(k) ? pct("development." + k, dev[k]) : num("development." + k, dev[k])); }).join("")) +
          (asks.length ? "" : "<p>There is no building, so only the cost to buy and the fees count.</p>") + '<div data-invest-note></div>' +
          h.fold("Other costs", pair((asks.length ? field("Roads, drains and land work, %", pct("development.siteDevPct", dev.siteDevPct), "Of the building cost.") + field("Architect and engineer, %", pct("development.profFeesPct", dev.profFeesPct), "Of the building cost.") : "") + field("Permits, pesos", num("development.permits", dev.permits)) + field("Kept aside for surprises, %", pct("development.contingencyPct", dev.contingencyPct)) +
            field("Pool, gate and the like, pesos", num("development.amenities", dev.amenities)) + field("Ads and selling, pesos", num("development.marketing", dev.marketing)) + field("Cost each month while you build", num("development.carryingMonthly", dev.carryingMonthly), "Property tax, guard, insurance and power."))) +
          h.fold("Check it against your budget", pair(field("Your budget, pesos", num("development.projectBudget", dev.projectBudget))) + "<div data-invest-budget></div>");
      },
      6: function (d) {
        var s = d.sales, dev = d.development, land = dev.devType === "Vacant Lot", rents = s.saleMode !== "sell" && !land, sells = s.saleMode !== "rent", both = dev.devType === "Subdivision + Shophouse";
        var priced = dev.devType === "Vacant Lot" ? "Selling price of the land, a sqm" : dev.devType === "Subdivision" ? "Selling price of the lots, a sqm" : both ? "Selling price of the shophouses, a sqm" : "Selling price, a sqm of floor";
        return pair(field("How", pick("sales.saleMode", s.saleMode, land ? MODES.filter(function (m) { return m[0] === "sell" || m[0] === s.saleMode; }) : MODES)) +
          (rents ? field("Rent a month, a sqm", num("sales.rentalRatePerSqm", s.rentalRatePerSqm)) : "") +
          field(sells ? priced : "What it could sell for one day, a sqm", num("sales.sellPricePerSqm", s.sellPricePerSqm), sells ? "" : "To see where you stand if you sell.") +
          (both ? field("Selling price of the lots, a sqm", num("sales.landSellPricePerSqm", s.landSellPricePerSqm)) : "") + (sells && !land ? field(dev.devType === "Subdivision" ? "Lots for sale" : "Units for sale", num("sales.units", s.units)) : "")) + '<div data-invest-note></div>' +
          (land ? "" : h.fold(rents ? "Empty units and running costs" : "Floor area you can sell", pair((dev.devType === "Subdivision" ? "" : field("Floor area you can sell, %", pct("sales.saleablePct", s.saleablePct), "Halls and stairs cannot be sold.")) + (rents ? field("Floor area you can rent out, %", pct("sales.leasablePct", s.leasablePct)) + field("Rented on average, %", pct("sales.occupancyPct", s.occupancyPct)) + field("Running costs, % of the rent", pct("sales.opCostPct", s.opCostPct)) : "")))) +
          h.fold("Taxes and fees when you sell", "<p>Usual rates are filled in. They are worked out on the highest of your price, the market value and the BIR value.</p>" +
            pair(field("Capital gains tax, %", pct("sales.cgtPct", s.cgtPct), "The seller usually pays.") + field("Documentary stamp tax, %", pct("sales.dstPct", s.dstPct), "The seller usually pays, unless you agree otherwise.") + field("Transfer tax, %", pct("sales.transferTaxPct", s.transferTaxPct == null || s.transferTaxPct === "" ? h.transferTax(d.property) : s.transferTaxPct), "0.75 in Metro Manila, 0.5 elsewhere.") +
              field("Registration, %", pct("sales.registrationFeePct", s.registrationFeePct)) + field("Notary, %", pct("sales.notarialFeePct", s.notarialFeePct)) + field("Broker, %", pct("sales.brokerPct", s.brokerPct)) + field("VAT, %", pct("sales.vatPct", s.vatPct)) + field("Other selling costs, %", pct("sales.sellingCostPct", s.sellingCostPct))) +
            "<h3>If you know the exact amount</h3><p>An amount here is used in place of the percentage.</p>" + pair([["cgtAmount", "Capital gains tax"], ["dstAmount", "Documentary stamp tax"], ["transferTaxAmount", "Transfer tax"], ["registrationFeeAmount", "Registration"], ["notarialFeeAmount", "Notary"]].map(function (x) { return field(x[1] + ", pesos", num("sales." + x[0], s[x[0]])); }).join(""))) +
          h.fold("How long you keep it", pair(field("Years", num("sales.holdYears", s.holdYears)) + field("Price rise a year, %", pct("sales.appreciationRate", s.appreciationRate)) + field("What your money could earn elsewhere, %", pct("sales.discountRate", s.discountRate), "To compare money now with money later."))) +
          h.fold("Slide to try other numbers", '<div class="office-pair">' + (rents ? slide("Rent a month, a sqm", "sales.rentalRatePerSqm", 0, 1500, 10) + slide("Rented on average, %", "sales.occupancyPct", 0, 100, 5) : "") + slide(sells ? priced : "Price if you sell, a sqm", "sales.sellPricePerSqm", 1000, 300000, 1000) + slide("Price rise a year, %", "sales.appreciationRate", 0, 15, 0.5) + slide("Years you keep it", "sales.holdYears", 1, 20, 1) + "</div>");
      },
      7: function (d, x) {
        var comps = d.comparables || [];
        return (comps.length ? comps.map(function (c, i) { return comp(c, i, x.openComp); }).join("") : "") +
          '<div class="office-buttons"><button type="button" class="btn btn-ghost" id="wz-add-comp">' + icon("plus", 15) + " Add one</button></div>" +
          (x.saved.length ? h.fold("Use one you saved before", '<div class="field"><label for="wz-comp-sug">From your investments and appraisals</label><select class="input" id="wz-comp-sug"><option value="">Choose</option>' + x.saved.map(function (s) { return '<option value="' + esc(s.id) + '">' + esc(s.label) + "</option>"; }).join("") + '</select></div><div class="office-buttons"><button type="button" class="btn btn-ghost" id="wz-add-sug">Add this one</button></div>') : "");
      }
    };
    function slide(label, path, min, max, step) {
      var id = "wz-sl-" + path.replace(/\./g, "-");
      return '<div class="field"><label for="' + id + '">' + label + ' <span class="dim" id="' + id + '-val"></span></label><input class="wslider" type="range" min="' + min + '" max="' + max + '" step="' + step + '" id="' + id + '" data-sl="' + path + '"></div>';
    }
    function comp(c, i, open) {
      var at = ' data-wc-i="' + i + '"', T = function (k, label, ph) { return field(label, '<input class="input" data-wc="' + k + '"' + at + ' value="' + esc(c[k] || "") + '"' + (ph ? ' placeholder="' + ph + '"' : "") + ">"); };
      var V = function (k, label) { return field(label, '<input class="input input-num" inputmode="decimal" autocomplete="off" data-wc="' + k + '"' + at + ' value="' + (N(c[k]) ? esc(h.n(N(c[k]))) : "") + '">'); };
      var S = function (k, label, items) { return field(label, '<select class="input" data-wc="' + k + '"' + at + ">" + options(items, c[k]) + "</select>"); }, area = N(c.lotArea) || N(c.floorArea), rent = c.type === "Rental";
      return '<details class="office-fold comp-card" data-comp="' + i + '"' + (open === i || !N(c.price) ? " open" : "") + "><summary><span>" + (i + 1) + ". " + esc(c.address || c.city || "No address yet") + "</span><em>" + (N(c.price) ? h.money(N(c.price)) + (rent ? " a month" : "") + (area ? ", " + h.money(Math.round(N(c.price) / area)) + " a sqm" : "") : "No price yet") + "</em></summary>" +
        pair(S("type", "Sold or rented", [["Sale", "Sold or for sale"], ["Rental", "Rented"]]) + V("price", rent ? "Rent a month, pesos" : "Price, pesos") + T("address", "Address", "Near the city hall") + T("city", "City or town") + V("lotArea", "Lot, sqm") + V("floorArea", "Floor area, sqm") +
          S("propertyType", "Kind of property", [["", "Choose"]].concat(D.PROPERTY_TYPES)) + S("improvement", "Building on it", [["None", "None"]].concat(h.BUILDINGS)) + field("When", '<input class="input" type="date" data-wc="date"' + at + ' value="' + esc(c.date || "") + '">') + T("source", "Who told you", "A broker, a listing")) +
        field("Notes", '<textarea class="input" rows="2" data-wc="note"' + at + ">" + esc(c.note || "") + "</textarea>") + '<div class="office-buttons"><button type="button" class="btn btn-ghost danger" data-wc-rm="' + i + '">Delete this one</button></div></details>';
    }

    /* The box that stays in sight while the numbers go in. */
    function box(f) {
      var a = answer(f, h);
      return { top: "<span>" + a.top + "</span><b>" + a.big + "</b><em>" + a.say + "</em>",
        more: (f.missing.length ? "" : h.facts([["You spend", h.money(f.spend)], ["Your own cash, all of it", h.money(f.cash)], ["Loan each month", f.loan > 0 ? h.money(f.monthly) : ""], ["It sells for", f.mode === "rent" ? "" : h.money(f.sells)], ["Grade", f.grade]]) +
          (f.short > 0 ? '<div class="office-now is-late"><b>The loan may be too big</b><p>This kind of lender usually lends up to ' + h.money(f.most_loan) + ", " + h.money(f.short) + " less than you want.</p></div>" : "") + '<div class="office-buttons"><button type="button" class="btn btn-ghost" data-invest-result>See the full result</button></div>') +
          '<p class="dim">Simple sums on what you typed. It is an estimate, not advice.</p>' };
    }
    /* One line under the fields of a step, worked out from them. */
    function note(step, d, m) {
      var a = m.acquisition, dev = d.development, area = N(d.property.lotArea);
      if (step === 3) return N(d.purchase.price) > 0 ? lines([["Price and fees together", h.money(a.totalFees) + " of it is fees", h.money(a.acquisitionCost), "buy"], area > 0 ? ["That is, for the land", "", h.money(Math.round(a.negotiated / area)) + " a sqm", "psm"] : null]) : "";
      if (step === 4) return a.landCost > 0 && a.loanAmount > 0 ? lines([["You borrow", "", h.money(a.loanAmount), "loan"], ["You pay each month", "", h.money(a.monthly), "monthly"], ["Interest, all in", "", h.money(a.totalInterest), "interest"]]) : a.landCost > 0 ? "<p>No loan, so there is no interest to pay.</p>" : "";
      if (step === 5) {
        var units = Math.floor(N(dev.units)), floor = N(dev.floorArea);
        return m.development.total > 0 ? lines([["To build, with every cost", "", h.money(m.development.total + m.financingCost), "build"], dev.devType === "Townhouse" && units > 0 ? ["For one unit", "Building only", h.money(Math.round(m.development.construction / units)), "unit"] : null, area > 0 && floor > 0 ? ["Floor area for each sqm of lot", "Ask the city hall how much is allowed", (Math.round(floor / area * 100) / 100) + " sqm", "far"] : null]) : "";
      }
      if (step === 6) return m.returns.grossRevenue > 0 && d.sales.saleMode !== "rent" ? lines([["All sales together", "", h.money(m.returns.grossRevenue), "sales"], ["Taxes and fees of the sale", "", h.money(m.returns.sellingCosts), "selling"]]) : "";
      return "";
    }
    function budget(d, m) {
      var all = m.acquisition.acquisitionCost + m.development.total + m.financingCost, own = N(d.development.projectBudget);
      return lines([["Buying and building together", "", h.money(all), "all"], own > 0 ? [own >= all ? "Left over" : "You are short by", "", h.money(Math.abs(own - all)), "left"] : null]);
    }
    /* x: {step, seen, f, m, saved, openComp, deals, isSaved, blank} */
    function form(d, x) {
      var at = x.step - 1, s = STEPS[at], ok = done(d, x.seen), b = box(x.f), last = x.step === STEPS.length;
      return top(d, x.isSaved, h.more('<button type="button" class="btn btn-ghost" data-invest-new>Start a new one</button>' + '<button type="button" class="btn btn-ghost danger" id="wz-cancel">Throw this away</button>')) +
        '<div class="office-stepbar" aria-label="Steps">' + STEPS.map(function (y, i) { return '<button type="button" class="' + (i === at ? "active" : "") + (ok[i] ? " is-done" : "") + '" data-step="' + (i + 1) + '" aria-label="' + esc(i + 1 + ". " + y[1] + (ok[i] ? ", done" : "")) + '"' + (i === at ? ' aria-current="step"' : "") + "><i>" + (ok[i] && i !== at ? icon("check", 14) : i + 1) + "</i><span>" + y[0] + "</span></button>"; }).join("") + "</div>" +
        '<div class="office-calc" data-invest-step="' + x.step + '"><div class="office-calc-form office-form appr-body"><h2>' + s[1] + '</h2><p class="appr-say">' + s[2] + "</p>" + body[x.step](d, x) +
        '<div class="office-buttons appr-move">' + (at ? '<button type="button" class="btn btn-ghost" id="wz-prev">' + icon("back", 15) + " Back</button>" : "") + (last ? '<button type="button" class="btn btn-primary" id="wz-analyze">See the result</button>' : '<button type="button" class="btn btn-primary" id="wz-next">Next: ' + STEPS[at + 1][1] + "</button>") + "</div>" +
        (x.step === 1 && x.blank && x.deals.length ? "<h3>Or open one you saved</h3>" + deals(x.deals) : "") + "</div>" +
        '<div class="office-answer" data-answer aria-live="polite">' + b.top + '</div><div class="office-calc-more" data-answer-more>' + b.more + "</div></div>";
    }
    function top(d, isSaved, more) { var p = d.property; return '<div class="appr-top"><div><b>' + esc(p.name || "No name yet") + "</b><span>" + esc([place(p) || "", isSaved ? "Saved in My investments" : ""].filter(Boolean).join(". ") || "It is kept on this device as you type") + "</span></div>" + more + "</div>"; }
    function deals(all) { return '<ul class="office-ranks is-saved">' + all.map(function (x) { return "<li><div><b>" + esc(x.name) + "</b><span>" + esc(x.sub) + '</span></div><div class="office-buttons"><button type="button" class="btn btn-ghost" data-open-deal="' + esc(x.id) + '">Open</button></div></li>'; }).join("") + "</ul>"; }

    /* ---- the result ---- */
    function result(d, x) {
      var f = x.f, m = x.m, now = part(x.tab), stop = stopsAt(d);
      var head = top(d, x.isSaved, h.more('<button type="button" class="btn btn-ghost" id="make-appraisal">Make an appraisal of it</button><button type="button" class="btn btn-ghost" id="ds-preview">Print the summary</button><button type="button" class="btn btn-ghost" data-invest-new>Start a new one</button>'));
      if (stop) return head + h.empty("The result is not ready yet", "Still to type: " + (list(f.missing) || "a name") + ".", '<button type="button" class="btn btn-primary" data-invest-step-go="' + stop + '">Finish the numbers</button>');
      var a = answer(f, h);
      return head + '<div class="invest-answer" data-invest-verdict="' + (f.pass ? "yes" : "no") + '" data-state="' + a.state + '"><div class="office-answer"><span>' + a.top + "</span><b>" + a.big + "</b><em>" + a.say + "</em></div>" +
        '<div><b class="invest-say">' + (f.pass ? "Worth a closer look" : "Not at this price") + "</b><p>" + (f.pass ? "Check the title, the zone and the flood map before you pay anything." : (signs(f, h).bad[0] || "The place and the risks score too low together.")) + '</p><div class="office-buttons"><button type="button" class="btn btn-primary" id="save-deal">' + icon("check", 15) + (x.isSaved ? " Save the changes" : " Save it") + '</button><button type="button" class="btn btn-ghost" id="edit-deal">Change the numbers</button></div></div></div>' +
        '<div class="office-shows" role="group" aria-label="Parts of the result">' + PARTS.map(function (p) { return '<button type="button" class="office-show' + (p[0] === now ? " active" : "") + '" data-dtab="' + p[0] + '" aria-pressed="' + (p[0] === now) + '">' + p[1] + "</button>"; }).join("") + "</div>" +
        '<div data-invest-part="' + now + '">' + view[now](d, x, f, m) + "</div>";
    }
    var view = {
      overview: function (d, x, f, m) {
        var s = signs(f, h), hb = x.idea, p = d.property, bench = m.marketValuePerSqm, area = N(p.lotArea);
        return h.facts([["You spend", h.money(f.spend)], ["Your own cash, all of it", h.money(f.cash)], ["Loan each month", f.loan > 0 ? h.money(f.monthly) : ""], ["A year, if you keep it " + N(d.sales.holdYears) + (N(d.sales.holdYears) === 1 ? " year" : " years"), N(d.sales.holdYears) > 0 && isFinite(f.irr) && f.irr > -1 ? h.pct(f.irr) : ""], ["Grade", esc(f.grade) + ", " + f.total + " of 100"]]) +
          '<div class="office-two"><section>' + (s.good.length ? '<h2>What looks good</h2><ul class="office-may">' + s.good.map(function (t) { return "<li>" + icon("check", 17) + "<span>" + esc(t) + "</span></li>"; }).join("") + "</ul>" : "") +
          (s.bad.length ? '<h2>What to watch</h2><ul class="office-may is-watch">' + s.bad.map(function (t) { return "<li>" + icon("alert", 17) + "<span>" + esc(t) + "</span></li>"; }).join("") + "</ul>" : "") + "</section>" +
          "<section><h2>What to offer</h2>" + lines([["Start at", "6% under your price", h.money(f.offer), "offer"], ["Pay no more than", "92% of what the land is worth by our list", h.money(f.most), "most"], area > 0 ? ["You pay for the land", "Our list for " + esc(p.city || "this area") + " says " + h.money(Math.round(bench)), h.money(Math.round(m.acquisition.negotiated / area)) + " a sqm", "psm"] : null]) +
          '<p class="dim">Our list is a rough guide, one price for a whole town. Check nearby sales before you sign.</p></section></div>' +
          (hb && hb.devType !== d.development.devType ? '<div class="office-now"><b>Look at this plan too: ' + esc(plan(hb.devType).toLowerCase()) + "</b><p>The size of the lot and the scores for the place point to it. Compare it under Other plans.</p></div>" : "");
      },
      money: function (d, x, f, m) {
        var a = m.acquisition, v = m.development, r = m.returns, sum = 0, rent = d.sales.saleMode !== "sell" && r.noi > 0;
        return '<div class="office-two"><section><h2>What you spend</h2>' + costs([["The land", "", "", "land", 0, a.landCost], ["Fees to buy", "", "", "fees", 0, a.totalFees], ["Building", "", "", "construction", 0, v.construction], ["Roads, drains and land work", "", "", "", 0, v.siteDev], ["Architect and engineer", "", "", "", 0, v.profFees], ["Permits", "", "", "", 0, v.permits], ["Pool, gate and the like", "", "", "", 0, v.amenities], ["Kept aside for surprises", "", "", "", 0, v.contingency], ["Ads and selling", "", "", "", 0, v.marketing], ["Monthly costs while you build", "", "", "", 0, v.carrying], ["Interest while you build", "", "", "", 0, m.financingCost], ["All you spend", "", "", "spend", 1, r.investment]]) + "</section>" +
          "<section><h2>" + (d.sales.saleMode === "rent" ? "If you sold it" : "What comes in") + "</h2>" + costs([["All sales together", h.n(Math.round(r.saleableArea)) + " sqm", "", "gross", 0, r.grossRevenue], ["Capital gains tax", "", "", "", 0, -r.cgt], ["Documentary stamp tax", "", "", "", 0, -r.dst], ["Transfer tax, registration and notary", "", "", "", 0, -(r.transferTax + r.registrationFee + r.notarialFee)], ["Broker", "", "", "", 0, -r.brokerFee], ["VAT", "", "", "", 0, -r.vat], ["Other selling costs", "", "", "", 0, -r.otherSell], ["What is left", "", "", "net", 1, r.netRevenue]]) +
          (rent ? "<h2>Rent each year</h2>" + costs([["Rent paid", "", "", "", 0, r.annualRent], ["Running costs", "", "", "", 0, -r.annualOpEx], ["What is left", "", "", "noi", 1, r.noi]]) : "") +
          (a.loanAmount > 0 ? "<h2>The loan</h2>" + costs([["You borrow", "", "", "", 0, a.loanAmount], ["You pay each month", "", "", "", 0, a.monthly], ["Interest, all in", "", "", "", 0, a.totalInterest], ["Your own cash to buy it", "Down payment, fees and interest while you build", "", "", 1, a.equity]]) : "") + "</section></div>" +
          h.fold("Year by year", '<div class="table-wrap"><table class="data office-years"><thead><tr><th>Year</th><th class="num">In or out</th><th class="num">So far</th></tr></thead><tbody>' + r.cashflows.map(function (c, i) { sum += c; return "<tr><td>" + (i ? i : "Now") + '</td><td class="num">' + h.money(c) + '</td><td class="num">' + h.money(sum) + "</td></tr>"; }).join("") + "</tbody></table></div><p>The last year adds the sale, with the price rise you typed.</p>") +
          h.fold("More figures, for a bank or a partner", lines([["Return on what you spend (ROI)", "", h.pct(r.roi)], ["Return a year (IRR)", "", h.pct(r.irr)], ["Worth in today’s money (NPV)", "At " + h.pct(r.discountRate) + " a year", h.money(r.npv)], ["Years to get it back", "", r.paybackYears], ["Profit from each peso of sales", "", h.pct(r.profitMargin)], ["Rent for what you build (cap rate)", "", h.pct(r.capRate)], ["Cash back a year on your own cash", "", h.pct(r.cashOnCash)], r.breakEvenUnits ? ["Units to sell to cover the building", "", r.breakEvenUnits] : null]));
      },
      scenarios: function (d, x) {
        var all = x.ideas();
        return "<p>The same lot, price and fees, used in nine other ways. Usual building sizes are filled in, and usual prices where you typed none, so use this to compare, not to decide.</p>" +
          '<ul class="office-ranks is-saved">' + all.map(function (s, i) { var w = IDEAS[s.key] || [s.label, ""], r = s.m.returns; return '<li data-idea="' + s.key + '"><div><b>' + (i + 1) + ". " + w[0] + "</b><span>" + (r.profit >= 0 ? "Earn " : "Lose ") + h.money(Math.abs(r.profit)) + ", " + h.pct(Math.abs(r.roi)) + " of the " + h.money(r.investment) + " you spend. " + w[1] + '</span></div><div class="office-buttons"><button type="button" class="btn btn-ghost" data-invest-try="' + s.key + '">Try this plan</button></div></li>'; }).join("") + "</ul>";
      },
      place: function (d, x, f) {
        var p = d.property, near = D.NEARBY_TYPES.filter(function (n) { return (d.location.nearby || {})[n]; }), at = p.lat && p.lng ? [N(p.lat), N(p.lng)] : D.coordsFor(p.city);
        return '<div class="office-two"><section><h2>The place</h2><ul class="office-bars">' + [["Overall", f.invest], ["Easy to reach and growing", f.place], ["Buyers and renters", f.demand], ["Good for shops", f.shops]].map(function (s) { return "<li><span>" + s[0] + "</span><b>" + s[1] + '</b><i style="width:' + Math.max(2, s[1]) + '%"></i></li>'; }).join("") + '</ul><p class="dim">Out of 100, by fixed rules on what you typed. 60 is average.</p>' +
          (near.length ? "<p>Near it: " + esc(list(near.map(function (n) { return (NEAR[n] || n).toLowerCase(); }))) + ".</p>" : "") + (at ? '<iframe class="invest-map" loading="lazy" title="Map of the place" src="https://www.openstreetmap.org/export/embed.html?bbox=' + (at[1] - 0.02) + "%2C" + (at[0] - 0.02) + "%2C" + (at[1] + 0.02) + "%2C" + (at[0] + 0.02) + "&layer=mapnik&marker=" + at[0] + "%2C" + at[1] + '"></iframe>' + (p.lat ? "" : '<p class="dim">The middle of ' + esc(p.city || "the town") + ". Drop a pin in step 2 for the exact spot.</p>") : "") + "</section>" +
          "<section><h2>What could go wrong</h2>" + '<ul class="office-ranks">' + f.risks.slice().sort(function (a, b) { return LV[b.level] - LV[a.level]; }).map(function (r) { var w = RISKS[r.name] || [r.name, r.mitigation]; return "<li><div><b>" + w[0] + "</b><span>" + w[1] + '</span></div><b class="invest-lv is-' + r.level + '">' + LEVELS[r.level] + "</b></li>"; }).join("") + "</ul></section></div>";
      },
      feasibility: function (d, x) { return x.units(); },
      details: function (d) {
        var p = d.property, b = d.purchase, f = d.financing, v = d.development, s = d.sales, asks = ASKS[v.devType] || [], P = function (n) { return N(n) > 0 ? h.money(N(n)) : ""; }, Q = function (n) { return N(n) > 0 ? h.n(N(n)) : ""; }, C = function (n) { return N(n) > 0 ? N(n) + "%" : ""; };
        var group = function (step, title, rows) { return "<section><h2>" + title + "</h2>" + (h.facts(rows) || "<p>Nothing typed yet.</p>") + '<div class="office-buttons"><button type="button" class="btn btn-ghost" data-invest-step-go="' + step + '">Change</button></div></section>'; };
        return '<div class="office-two">' + group(1, "The lot", [["Kind", esc(p.propertyType)], ["Lot", Q(p.lotArea) && Q(p.lotArea) + " sqm"], ["Width at the road", Q(p.frontage) && Q(p.frontage) + " m"], ["Depth", Q(p.depth) && Q(p.depth) + " m"], ["Zone", esc(p.zoning)], ["Used now as", esc(p.landUse)]]) + group(2, "The place", [["Place", esc(place(p))], ["Address", esc(p.address)], ["Title", esc([p.titleKind, p.titleNo].filter(Boolean).join(" "))]]) +
          group(3, "The price", [["Asking price", P(b.price)], ["Price you may agree on", P(b.negotiatedPrice)], ["Taxes", P(b.taxes)], ["Transfer fees", P(b.transferFees)], ["Lawyer", P(b.legalFees)], ["Survey", P(b.surveyCost)], ["Other", P(b.miscCost)]]) + group(4, "How you pay", [["How", esc((PAY.filter(function (y) { return y[0] === f.type; })[0] || [0, f.type])[1])], ["Loan", f.type === "Cash" ? "" : C(f.loanPct)], ["Interest a year", f.type === "Cash" ? "" : C(f.interestRate)], ["Years", f.type === "Cash" ? "" : Q(f.years)]]) +
          group(5, "The plan", [["Plan", esc(plan(v.devType))]].concat(asks.map(function (k) { return [ASK_WORDS[k], Q(v[k])]; }), [["Permits", P(v.permits)], ["Kept aside", C(v.contingencyPct)], ["Your budget", P(v.projectBudget)]])) + group(6, "How it earns", [["How", (MODES.filter(function (y) { return y[0] === s.saleMode; })[0] || [0, ""])[1]], ["Selling price, a sqm", P(s.sellPricePerSqm)], ["Rent a month, a sqm", s.saleMode === "sell" ? "" : P(s.rentalRatePerSqm)], ["Units for sale", Q(s.units)], ["Years you keep it", Q(s.holdYears)], ["Price rise a year", C(s.appreciationRate)]]) + "</div>" +
          "<h2>Homes and lots compared</h2>" + ((d.comparables || []).some(function (c) { return N(c.price) > 0; }) ? lines(d.comparables.filter(function (c) { return N(c.price) > 0; }).map(function (c) { return [esc(c.address || c.city || "No address"), esc([c.type === "Rental" ? "Rented" : "Sold or for sale", N(c.lotArea) ? h.n(N(c.lotArea)) + " sqm lot" : N(c.floorArea) ? h.n(N(c.floorArea)) + " sqm floor" : "", c.source].filter(Boolean).join(", ")), h.money(N(c.price)) + (c.type === "Rental" ? " a month" : "")]; })) : "<p>None yet.</p>") + '<div class="office-buttons"><button type="button" class="btn btn-ghost" data-invest-step-go="7">Change</button></div>';
      }
    };

    function none(all, what) {
      return h.empty(all.length ? "Nothing is open" : "Nothing to show yet", all.length ? "Open one you saved, or start a new one." : "Put in the numbers of a lot or a house. " + what, '<button type="button" class="btn btn-primary" data-invest-new>' + icon("plus", 15) + " Start a new one</button>") + (all.length ? "<h2>Saved</h2>" + deals(all) : "");
    }
    function ask(d, log) {
      return '<div class="office-narrow">' + '<p>About <b>' + esc(d.property.name || "this property") + "</b>. The answers come from your numbers and fixed rules, not from AI.</p>" +
        '<div class="office-opts" id="chat-sugs">' + ASK.map(function (a) { return '<button type="button" class="opt" data-invest-ask="' + a[0] + '">' + a[1] + "</button>"; }).join("") + "</div>" +
        '<div class="invest-log" id="chat-log" role="log" aria-live="polite">' + (log || "") + "</div>" +
        '<form class="invest-ask" data-invest-form><input class="input" id="chat-in" aria-label="Your question" placeholder="Or type a question" autocomplete="off"><button class="btn btn-primary" id="chat-send">Ask</button></form></div>';
    }
    function said(q, a) { return '<div class="invest-said"><p class="is-q">' + esc(q) + '</p><p class="is-a">' + esc(a) + "</p></div>"; }
    function papers(d) {
      return "<p>For <b>" + esc(d.property.name || "this property") + "</b>" + (place(d.property) ? ", " + esc(place(d.property)) : "") + ". To save a PDF, choose Save as PDF where you pick the printer.</p>" +
        '<ul class="office-ranks is-saved">' + PAPERS.map(function (r) { return "<li><div><b>" + r[1] + "</b><span>" + r[2] + '</span></div><div class="office-buttons"><button type="button" class="btn btn-ghost" data-report="' + r[0] + '">' + icon(r[3], 15) + " " + r[4] + "</button></div></li>"; }).join("") + "</ul>";
    }
    return { form: form, box: box, note: note, budget: budget, result: result, none: none, ask: ask, said: said, papers: papers };
  }
  var NEAR = { School: "Schools", Hospital: "Hospitals", Bank: "Banks", "Convenience Store": "Convenience stores", "Gas Station": "Gas stations", Market: "Markets", Church: "Churches", Restaurant: "Places to eat", Mall: "Malls", Transit: "Stops and terminals" };
  function lookedWords(n) { return N(n) > 0 ? "Done. " + some(N(n), "kind") + " of place found within 1 km." : "Done. The free map shows nothing within 1 km of this pin."; }

  return { STEPS: STEPS, PLANS: PLANS, ASKS: ASKS, ASK_WORDS: ASK_WORDS, IDEAS: IDEAS, RISKS: RISKS, PARTS: PARTS, PAPERS: PAPERS, ASK: ASK, NEAR: NEAR, errors: errors, stopsAt: stopsAt, missing: missing, done: done, answer: answer, signs: signs, topic: topic, reply: reply, part: part, lookedWords: lookedWords, painter: painter };
});
