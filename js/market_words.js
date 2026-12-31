/* The words of the Market page (marketing plan, step 3; Facebook-to-chat plan, step 3), without any page: what to say
 * about each listing, service, free tool, town and agent, in English, Filipino and Taglish, for each moment; the ready
 * answers to the five questions people ask; and reading a name and a mobile number out of a pasted chat.
 *
 * Only facts from the record are used. A fact that is missing is left out or asked for, never guessed. The line with the
 * broker's name and licence is added by compose() and is not part of what staff type, so nobody can drop it by accident.
 * Node loads this file for tests/market_words_node.js. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./share_pages.js"));
  else root.SEA_MARKET_WORDS = factory(root.SEA_SHARE_PAGES);
})(typeof self !== "undefined" ? self : this, function (PAGES) {
  "use strict";
  var LANGS = [["en", "English"], ["fil", "Filipino"], ["tag", "Taglish"]];

  /* Where a piece goes. link: "in" the words, in the first "comment" (Pages may be limited in link posts), or only the
   * short "code" (places that hide or refuse links). size: the picture that suits it. The ids are the words of
   * listing-api/market.ts, so a customer record says the same thing. */
  var CHANNELS = [
    { id: "page", label: "Our Facebook Page", link: "comment", size: "square" }, { id: "facebook-group", label: "Facebook group", link: "in", size: "square" }, { id: "marketplace", label: "Facebook Marketplace", link: "code", size: "square" },
    { id: "facebook", label: "My own Facebook", link: "in", size: "square" }, { id: "messenger", label: "Messenger", link: "in", size: "square" }, { id: "viber", label: "Viber", link: "in", size: "square" }, { id: "whatsapp", label: "WhatsApp", link: "in", size: "square" },
    { id: "instagram", label: "Instagram", link: "code", size: "square" }, { id: "tiktok", label: "TikTok", link: "code", size: "story" }, { id: "google", label: "Google business profile", link: "in", size: "wide" },
    { id: "lamudi", label: "Lamudi", link: "code", size: "square", photos: true }, { id: "dotproperty", label: "Dot Property", link: "code", size: "square", photos: true }, { id: "site", label: "Another website", link: "in", size: "wide", photos: true }
  ];
  var PRINTS = [{ id: "flyer", label: "Flyer", note: "One A4 page" }, { id: "card", label: "Window card", note: "Half a page, big words" }, { id: "signboard", label: "Signboard", note: "A large file for the printer’s shop" }];
  function channel(id) { return CHANNELS.concat(PRINTS).filter(function (c) { return c.id === id; })[0] || null; }

  var MOMENTS = [["again", "Just remind people"], ["new", "Newly listed"], ["price", "Lower price"], ["open", "Open for viewing"], ["reserved", "Reserved"], ["sold", "Sold"]];
  function presell(l) { return l.status === "pre-selling" || ["pre-selling", "preselling", "pre-sell"].indexOf(l.rfo) >= 0; }
  /* Which moments fit a thing. A sold home is not offered as if it were free. */
  function momentsOf(item) {
    if (item.kind !== "listing") return [];
    var only = item.status === "sold" ? ["sold"] : item.status === "reserved" ? ["reserved"] : ["again", "new"].concat(item.was ? ["price"] : [], ["open"]);
    return MOMENTS.filter(function (m) { return only.indexOf(m[0]) >= 0; });
  }

  /* What pre-selling needs before any ad; the database asks for the same (listing_ad_gaps, migration 0034). */
  function gaps(l, today) {
    if (!presell(l)) return [];
    var no = function (v) { return !String(v || "").trim(); };
    return [no(l.developer) && "the name of the developer", (no(l.city) || no((l.address || "") + (l.barangay || ""))) && "the exact place",
      (no(l.licenseToSell) || String(l.licenseToSellUntil || "") < today) && "a License to Sell that is still good", no(l.adApprovalNo) && "the approval number of the ad", no(l.turnoverDate) && "the completion date"].filter(Boolean);
  }

  /* ---------------- a listing in words ---------------- */
  var KINDS = { "house-and-lot": ["house and lot", "bahay at lupa"], condominium: ["condo", "condo"], "lot-only": ["lot", "lote"], townhouse: ["townhouse", "townhouse"], shophouse: ["shophouse", "shophouse"],
    commercial: ["commercial property", "puwestong pangnegosyo"], industrial: ["industrial property", "ari-ariang pang-industriya"], agricultural: ["farm land", "lupang sakahan"], foreclosed: ["bank-owned property", "ari-ariang hawak ng bangko"] };
  function num(v) { var n = Number(v); return isFinite(n) && n > 0 ? n : 0; }
  function sqm(v) { return num(v).toLocaleString("en-US") + " sqm"; }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function what(item, lang) {
    var land = ["lot-only", "agricultural"].indexOf(item.type) >= 0, k = (KINDS[item.type] || ["property", "ari-arian"])[lang === "fil" || (land && lang === "tag") ? 1 : 0];
    if (land) return !item.lot ? k : lang === "en" ? sqm(item.lot) + " " + k : k + " na " + sqm(item.lot);
    return !item.beds ? k : lang === "fil" ? k + " na may " + item.beds + " kuwarto" : item.beds + "-bedroom " + k;
  }
  function facts(item, lang) {
    var fil = lang === "fil", many = function (n, one, more) { return n + " " + (n === 1 ? one : more); }, land = ["lot-only", "agricultural"].indexOf(item.type) >= 0;
    return [item.lot ? (fil ? "Lote " : "Lot ") + sqm(item.lot) : "", item.floor && !land ? (fil ? "Sahig " : "Floor ") + sqm(item.floor) : "", item.beds && !land ? (fil ? item.beds + " kuwarto" : many(item.beds, "bedroom", "bedrooms")) : "",
      item.baths && !land ? (fil ? item.baths + " banyo" : many(item.baths, "bathroom", "bathrooms")) : ""].filter(Boolean);
  }

  var HEADS = {
    en: { again: ["{What} for sale in {town}", "{What} for rent in {town}"], new: ["New: {what} for sale in {town}", "New: {what} for rent in {town}"], price: ["Lower price: {what} in {town}", "Lower rent: {what} in {town}"],
      open: ["Open for viewing{when}: {what} in {town}", "Open for viewing{when}: {what} in {town}"], reserved: ["Reserved: {what} in {town}", "Reserved: {what} in {town}"], sold: ["Sold: {what} in {town}", "Rented: {what} in {town}"] },
    fil: { again: ["Ipinagbibili: {what} sa {town}", "Paupahan sa {town}: {what}"], new: ["Bago: ipinagbibiling {what} sa {town}", "Bagong paupahan sa {town}: {what}"], price: ["Mas mababa na ang presyo: {what} sa {town}", "Mas mababa na ang upa: {what} sa {town}"],
      open: ["Puwedeng tingnan{when}: {what} sa {town}", "Puwedeng tingnan{when}: {what} sa {town}"], reserved: ["Nakareserba na: {what} sa {town}", "Nakareserba na: {what} sa {town}"], sold: ["Nabili na: {what} sa {town}", "May umuupa na: {what} sa {town}"] },
    tag: { again: ["For sale: {what} sa {town}", "For rent: {what} sa {town}"], new: ["Bagong listing: {what} sa {town}", "Bagong for rent: {what} sa {town}"], price: ["Bumaba ang price: {what} sa {town}", "Bumaba ang rent: {what} sa {town}"],
      open: ["Open for viewing{when}: {what} sa {town}", "Open for viewing{when}: {what} sa {town}"], reserved: ["Reserved na: {what} sa {town}", "Reserved na: {what} sa {town}"], sold: ["Sold na: {what} sa {town}", "May umuupa na: {what} sa {town}"] }
  };
  function head(item, lang, moment, when) {
    if (item.kind !== "listing") return say(item, lang)[0];
    // Pre-selling names the project and its completion date, as the rules ask.
    if (presell(item) && ["again", "new"].indexOf(moment) >= 0) return item.title + (item.town ? (lang === "en" ? ", " : " sa ") + item.town : "") + (item.turnover ? (lang === "en" ? ". Completion " : lang === "fil" ? ". Matatapos sa " : ". Target completion ") + item.turnover : "");
    var w = what(item, lang);
    return HEADS[lang][moment][item.offer === "rent" ? 1 : 0].replace("{What}", cap(w)).replace("{what}", w).replace("{town}", item.town || "Batangas").replace("{when}", when ? " " + when : "");
  }

  /* Short words for on the picture. */
  var TAGS = { en: { again: ["For sale", "For rent"], "new": ["New, for sale", "New, for rent"], price: ["Lower price", "Lower rent"], open: ["Open for viewing", "Open for viewing"], reserved: ["Reserved", "Reserved"], sold: ["Sold", "Rented"], photo: "Actual photo", drawing: "Artist’s drawing", scan: "Scan for photos, map and price", scan2: "Scan to open", ask: "Ask for the price", month: "About {m} a month", example: "Example: {l}, {d}% down, {y} years. The lender decides.", code: "Code" },
    fil: { again: ["Ipinagbibili", "Paupahan"], "new": ["Bago, ipinagbibili", "Bago, paupahan"], price: ["Mas mababa na ang presyo", "Mas mababa na ang upa"], open: ["Puwedeng tingnan", "Puwedeng tingnan"], reserved: ["Nakareserba na", "Nakareserba na"], sold: ["Nabili na", "May umuupa na"], photo: "Aktuwal na larawan", drawing: "Guhit lamang", scan: "I-scan para sa mga litrato, mapa at presyo", scan2: "I-scan para buksan", ask: "Itanong ang presyo", month: "Mga {m} kada buwan", example: "Halimbawa: {l}, {d}% na paunang bayad, {y} taon. Ang nagpapautang ang nagpapasya.", code: "Code" },
    tag: { again: ["For sale", "For rent"], "new": ["Bagong listing, for sale", "Bagong listing, for rent"], price: ["Bumaba ang price", "Bumaba ang rent"], open: ["Open for viewing", "Open for viewing"], reserved: ["Reserved na", "Reserved na"], sold: ["Sold na", "May umuupa na"], photo: "Actual photo", drawing: "Drawing lang", scan: "I-scan para sa photos, map at price", scan2: "I-scan para buksan", ask: "Message for the price", month: "Mga {m} a month", example: "Example: {l}, {d}% down, {y} years. Ang lender ang magde-decide.", code: "Code" } };
  function onPicture(item, o) {
    var t = TAGS[o.lang], rent = item.offer === "rent" ? 1 : 0, over = o.moment === "sold" || o.moment === "reserved";
    if (item.kind !== "listing") { var s = say(item, o.lang); return { title: s[0], text: s[1], next: s[2], scan: t.scan2 }; }
    return { tag: (t[o.moment || "again"] || t.again)[rent] + (o.when && o.moment === "open" ? " " + o.when : ""), title: presell(item) ? item.title : cap(what(item, o.lang)), place: [item.barangay, item.town].filter(Boolean).join(", "), facts: over || ["lot-only", "agricultural"].indexOf(item.type) >= 0 ? [] : facts(item, o.lang),
      price: over ? "" : item.price ? item.price + (rent ? " " + T[o.lang].rent : "") : t.ask, was: !over && o.moment === "price" && item.was ? item.was : "", month: !over && o.monthly ? fill(t.month, o.monthly) : "", example: !over && o.monthly ? fill(t.example, o.monthly) : "",
      code: over ? "" : item.code || "", codeWord: t.code, label: o.drawing === true ? t.drawing : o.drawing === false ? t.photo : "", scan: t.scan, sign: t.again[rent], turnover: presell(item) ? item.turnover : "" };
  }

  var T = {
    en: { price: "Price", rent: "a month", was: "was", month: "About {m} a month with {l}: {d}% down, {y} years. An example only. The lender decides.", ask: "Ask us for the price", link: "Photos and map: ", code: "Send us a message with the code {c} and we answer about this one.", nocode: "Send us a message to ask or to book a viewing.", over: "Do you have a house or lot to sell or rent out? Ask us.", similar: "Similar homes: ", first: "Photos, price and map: ", more: "More here: ", drawing: "The picture is an artist’s drawing." },
    fil: { price: "Presyo", rent: "kada buwan", was: "dati", month: "Mga {m} kada buwan sa {l}: {d}% na paunang bayad, {y} taon. Halimbawa lamang. Ang nagpapautang ang nagpapasya.", ask: "Magtanong tungkol sa presyo", link: "Mga litrato at mapa: ", code: "Mag-message at banggitin ang code na {c} para ito ang sagutin namin.", nocode: "Mag-message para magtanong o para makabisita.", over: "May bahay o lote ba kayong ibebenta o pauupahan? Magtanong sa amin.", similar: "Mga katulad nito: ", first: "Mga litrato, presyo at mapa: ", more: "Tingnan dito: ", drawing: "Guhit lamang ang larawan." },
    tag: { price: "Price", rent: "a month", was: "dati", month: "Mga {m} a month sa {l}: {d}% down, {y} years. Example lang ito. Ang lender ang magde-decide.", ask: "Message us for the price", link: "Photos at map: ", code: "Message niyo kami, sabihin lang ang code {c} para ito ang masagot namin.", nocode: "Message niyo kami para magtanong o mag-book ng viewing.", over: "May bahay o lote ba kayong ibebenta o ipapa-rent? Message niyo kami.", similar: "Mga katulad nito: ", first: "Photos, price at map: ", more: "Tingnan dito: ", drawing: "Drawing lang ang picture." }
  };
  function fill(t, o) { return t.replace(/\{(\w)\}/g, function (all, k) { return o[k]; }); }

  /* ---------------- services, tools, towns, agents ---------------- */
  // [first line, what we do, what to do next] for each language.
  var SAY = {
    "service:buy": [["Buying a lot? Look at these first", "Is the name on the title the name of the seller? Are the taxes paid? Is there a road to it? We look for homes and lots that fit your budget and check the papers with you.", "Tell us the town and your budget."],
      ["Bibili ka ng lupa? Ito ang dapat tingnan muna", "Nasa pangalan ba ng nagbebenta ang titulo? Bayad ba ang buwis? May daan ba papasok? Hahanapan ka namin ng bahay o lote na kaya ng budget, at sabay nating titingnan ang mga papeles.", "Sabihin lang ang bayan at ang budget."],
      ["Bibili ka ng lupa? Ito ang i-check muna", "Nasa pangalan ba ng seller ang title? Bayad ba ang tax? May daan ba papasok? Hahanapan ka namin ng bahay o lote na pasok sa budget, at iche-check natin ang papers.", "Message niyo kami ng bayan at budget."]],
    "service:sell": [["How much is your land worth today?", "Start with a free guide price, then a selling plan with a licensed broker. You decide before any work begins.", "Ask us about your property."],
      ["Magkano na ang lupa ninyo ngayon?", "Magsimula sa libreng tantiya ng halaga, saka plano ng pagbebenta kasama ang lisensyadong broker. Kayo ang magpapasya bago kami magsimula.", "Magtanong tungkol sa inyong ari-arian."],
      ["Magkano na ang lupa ninyo ngayon?", "Start sa free na tantiya, tapos selling plan kasama ang licensed broker. Kayo ang magde-decide bago kami magsimula.", "Message niyo kami tungkol sa property ninyo."]],
    "service:rent": [["A place for rent, or a place to rent?", "Owners: we help find a tenant, check them and prepare the lease. Tenants: tell us the town and the rent you can pay.", "Send us a message."],
      ["May pauupahan ka, o naghahanap ng mauupahan?", "Sa may-ari: tutulong kaming humanap ng uupa, kilalanin sila at ihanda ang kontrata. Sa uupa: sabihin ang bayan at ang kayang upa.", "Mag-message sa amin."],
      ["May ipapa-rent ka, o naghahanap ng mare-rent?", "Sa owner: tutulong kaming humanap ng tenant, i-check sila at ihanda ang contract. Sa tenant: sabihin lang ang bayan at budget.", "Message niyo kami."]],
    "service:pre-selling": [["Are you a developer with a new project?", "We help prepare, price and launch it, with the papers it needs before it is advertised.", "Tell us about the project."],
      ["May bagong proyekto ba kayong itatayo?", "Tutulong kami sa paghahanda, pagpepresyo at paglulunsad, kasama ang mga papeles na kailangan bago ito i-advertise.", "Ikuwento ang proyekto sa amin."],
      ["Developer ka ba na may bagong project?", "Tutulong kami mag-prepare, mag-price at mag-launch, kasama ang papers na kailangan bago i-advertise.", "Message niyo kami tungkol sa project."]],
    "service:appraisal": [["Need a value for a loan or an estate?", "Banks, courts and the BIR may ask for an appraisal. Start with a free guide price, then ask us for a professional one.", "Tell us where the property is."],
      ["Kailangan ba ng halaga para sa utang o sa mana?", "Maaaring humingi ng appraisal ang bangko, korte o BIR. Magsimula sa libreng tantiya, saka humingi sa amin ng propesyonal na pagtatasa.", "Sabihin kung nasaan ang ari-arian."],
      ["Kailangan ng value para sa loan o sa estate?", "Puwedeng humingi ng appraisal ang bank, court o BIR. Start sa free na tantiya, tapos magpa-appraise sa amin.", "Message niyo kami kung nasaan ang property."]],
    "service:broker": [["Ask a licensed broker, free", "Selling, buying or renting out: ask first, decide later. You do not have to list with us.", "Send us your question."],
      ["Magtanong sa lisensyadong broker, libre", "Magbebenta, bibili o magpapaupa: magtanong muna bago magpasya. Hindi kailangang sa amin i-list.", "Ipadala ang tanong ninyo."],
      ["Magtanong sa licensed broker, free", "Magbebenta, bibili o magpapa-rent: magtanong muna bago mag-decide. Hindi kailangang sa amin i-list.", "Message niyo kami ng tanong."]],
    "service:manage": [["Living abroad? We look after your rental", "Rent, tenants and repairs, with a report to you.", "Tell us where the property is."],
      ["Nasa abroad ka? Kami ang bahala sa paupahan mo", "Upa, mga umuupa at pagpapaayos, may ulat sa iyo.", "Sabihin kung nasaan ang paupahan."],
      ["Nasa abroad ka? Kami ang bahala sa paupahan mo", "Rent, tenants at repairs, may report sa iyo.", "Message niyo kami kung nasaan ang property."]],
    "service:title": [["Is the title still in your parents’ name?", "We help check the title and move the papers through the offices, one step at a time.", "Tell us what stage yours is at."],
      ["Nasa pangalan pa ba ng magulang ang titulo?", "Tutulong kaming tingnan ang titulo at ilakad ang mga papeles sa mga opisina, isa-isang hakbang.", "Sabihin kung nasaang yugto na ang inyo."],
      ["Nasa pangalan pa ba ng parents ang title?", "Tutulong kaming i-check ang title at ilakad ang papers sa mga office, step by step.", "Message niyo kami kung nasaang stage na."]],
    "service:finance": [["How much a month for this home?", "Bank, Pag-IBIG or straight to the developer: we go through the ways to pay with you, and which papers to prepare.", "Tell us what you are planning."],
      ["Magkano ang hulog sa bahay na gusto mo?", "Bangko, Pag-IBIG o diretso sa developer: sabay nating titingnan ang mga paraan ng pagbabayad at ang mga papeles na ihahanda.", "Ikuwento ang plano sa amin."],
      ["Magkano ang hulog sa bahay na gusto mo?", "Bank, Pag-IBIG o in-house: titingnan natin ang options at ang papers na ihahanda.", "Message niyo kami ng plano ninyo."]],
    "tool:services": [["Nine ways we help with property in Batangas", "Buying, selling, renting, pre-selling, appraisal, a licensed broker, looking after a property, title papers and financing.", "See them all on our website."],
      ["Siyam na paraan para matulungan kayo sa ari-arian", "Pagbili, pagbenta, pagpapaupa, pre-selling, appraisal, lisensyadong broker, pangangalaga, titulo at pagbabayad.", "Tingnan lahat sa aming website."],
      ["Nine ways para matulungan kayo sa property", "Buy, sell, rent, pre-selling, appraisal, licensed broker, property management, title at financing.", "Tingnan lahat sa website namin."]],
    "tool:value-guide": [["Free: find out what your lot may be worth", "A guide price in a few minutes. It shows the BIR value and our planning estimate, and how each was worked out. It is not an appraisal.", "Try it now, no sign-up."],
      ["Libre: alamin ang halaga ng lote mo", "Tantiyang halaga sa loob ng ilang minuto. Makikita ang halaga ng BIR at ang aming tantiya, at kung paano ito kinuha. Hindi ito appraisal.", "Subukan ngayon, walang sign-up."],
      ["Free: alamin ang value ng lote mo", "Guide price in a few minutes. Makikita ang BIR value at ang estimate namin, at kung paano ito nakuha. Hindi ito appraisal.", "Try niyo na, walang sign-up."]],
    "tool:town-prices": [["What a lot costs in every town of Batangas", "The middle price of a square metre in each town, from what banks and Pag-IBIG are selling. New every month.", "Find your town on the map."],
      ["Presyo ng lote sa bawat bayan ng Batangas", "Ang gitnang presyo ng bawat metro kuwadrado sa bawat bayan, mula sa ibinebenta ng mga bangko at Pag-IBIG. Bago kada buwan.", "Hanapin ang bayan mo sa mapa."],
      ["Presyo ng lote sa bawat bayan ng Batangas", "Middle price per square metre sa bawat bayan, galing sa binebenta ng mga bank at Pag-IBIG. Updated every month.", "Hanapin ang town mo sa map."]],
    "tool:agents": [["Talking to an agent? Check the licence first", "See the agents of SEA ESTATES by town, with the licence we checked.", "Find one near you."],
      ["May kausap kang ahente? Tingnan muna ang lisensya", "Makikita ang mga ahente ng SEA ESTATES sa bawat bayan, kasama ang lisensyang sinuri namin.", "Humanap ng malapit sa iyo."],
      ["May kausap kang agent? I-check muna ang license", "Makikita ang agents ng SEA ESTATES per town, kasama ang license na na-check namin.", "Humanap ng malapit sa iyo."]],
    "tool:location-report": [["What business suits your spot?", "A report on one lot: the people nearby, the rivals, and the businesses the area supports.", "See how it works."],
      ["Anong negosyo ang bagay sa puwesto mo?", "Ulat tungkol sa isang lote: mga tao sa paligid, mga kakumpitensya, at mga negosyong kaya ng lugar.", "Tingnan kung paano."],
      ["Anong negosyo ang bagay sa pwesto mo?", "Report sa isang lot: mga tao sa paligid, competitors, at mga business na kaya ng area.", "Tingnan kung paano."]],
    "home:": [["Homes and land in Batangas", "Look at houses and lots for sale and rent, check what your own property may be worth, and talk to a licensed broker.", "Open our website."],
      ["Mga bahay at lupa sa Batangas", "Tingnan ang mga ipinagbibili at paupahan, alamin ang tantiyang halaga ng sarili ninyong ari-arian, at makipag-usap sa lisensyadong broker.", "Buksan ang aming website."],
      ["Mga bahay at lote sa Batangas", "Tingnan ang for sale at for rent, alamin ang value ng sarili ninyong property, at makausap ang licensed broker.", "Bisitahin ang website namin."]]
  };
  function say(item, lang) {
    var i = lang === "en" ? 0 : lang === "fil" ? 1 : 2, m = String(item.key || "").match(/^town-prices\.(.+)$/), t = item.town || "";
    if (m) return [["What a lot costs in " + t, "The middle price of a square metre in " + t + ", next to the other towns. From what banks and Pag-IBIG are selling.", "See it on the map."],
      ["Presyo ng lote sa " + t, "Ang gitnang presyo ng bawat metro kuwadrado sa " + t + ", katabi ng ibang bayan. Mula sa ibinebenta ng mga bangko at Pag-IBIG.", "Tingnan sa mapa."],
      ["Presyo ng lote sa " + t, "Middle price per square metre sa " + t + ", compared sa ibang bayan. Galing sa binebenta ng mga bank at Pag-IBIG.", "Tingnan sa map."]][i];
    if (item.kind === "town") return [["Looking for a home in " + t + "?", "Houses, lots and other property in " + t + ", with photos, prices and a free Value Guide.", "See what is on the list."],
      ["Naghahanap ng bahay sa " + t + "?", "Mga bahay, lote at iba pa sa " + t + ", may mga litrato, presyo at libreng tantiya ng halaga.", "Tingnan ang listahan."],
      ["Naghahanap ng bahay sa " + t + "?", "Houses, lots at iba pa sa " + t + ", may photos, prices at free Value Guide.", "Tingnan ang listings."]][i];
    if (item.kind === "agent") return [["Meet " + item.title + (t ? ", your agent in " + t : ""), "See the homes on their page, their licence, and when they can show you around.", "Send a message from the page."],
      ["Kilalanin si " + item.title + (t ? ", ahente ninyo sa " + t : ""), "Makikita sa pahina ang mga bahay, ang lisensya at kung kailan kayo puwedeng samahan.", "Mag-message mula sa pahina."],
      ["Meet " + item.title + (t ? ", agent niyo sa " + t : ""), "Makikita sa page ang listings, ang license at kung kailan kayo puwedeng samahan.", "Message lang mula sa page."]][i];
    return (SAY[item.kind + ":" + (item.key || "")] || SAY["home:"])[i];
  }

  function tags(item) {
    var t = String(item.town || "").replace(/[^A-Za-z]/g, "");
    return ["#BatangasRealEstate"].concat(t && t !== "Batangas" ? ["#" + t] : [], item.kind === "listing" && ["again", "new", "price", "open"].indexOf(item.moment || "again") >= 0 ? [item.offer === "rent" ? "#ForRent" : "#ForSale"] : []).join(" ");
  }

  /* The words of one piece. o: { lang, moment, channel, when, monthly: {m, l, d, y}, drawing }. body is what staff may
   * change; legal and tags always follow it; comment is the first comment, where the link goes on a Page. */
  function words(item, o) {
    var t = T[o.lang], place = channel(o.channel) || CHANNELS[0], lines, over = o.moment === "sold" || o.moment === "reserved", link = o.link || "";
    if (item.kind === "listing") {
      lines = [head(item, o.lang, o.moment, o.when)];
      if (!over) {
        var f = facts(item, o.lang);
        if (f.length) lines.push(f.join(", "));
        lines.push(item.price ? t.price + ": " + item.price + (item.offer === "rent" ? " " + t.rent : "") + (o.moment === "price" && item.was ? " (" + t.was + " " + item.was + ")" : "") : t.ask);
        if (o.monthly) lines.push(fill(t.month, o.monthly));
        if (o.drawing) lines.push(t.drawing);
        lines.push("", item.code ? fill(t.code, { c: item.code }) : t.nocode);
      } else lines.push("", t.over);
      if (link && place.link === "in") lines.push((over ? t.similar : t.link) + link);
    } else {
      var s = say(item, o.lang);
      lines = [s[0], "", s[1], s[2] + (link && place.link === "in" ? " " + link : "")];
    }
    return { body: lines.join("\n"), comment: link && place.link === "comment" ? (over ? t.similar : item.kind === "listing" ? t.first : t.more) + link : "" };
  }
  function compose(body, legal, item) { return [String(body || "").trim(), legal, tags(item)].filter(Boolean).join("\n\n"); }
  /* Did somebody change the ready words? Spaces and empty lines do not count. */
  function changed(body, ready) { var n = function (s) { return String(s || "").replace(/\s+/g, " ").trim(); }; return n(body) !== n(ready); }

  /* ---------------- ready answers ---------------- */
  var TITLES = { tct: ["Transfer Certificate of Title (TCT)", "Transfer Certificate of Title (TCT)"], cct: ["Condominium Certificate of Title (CCT)", "Condominium Certificate of Title (CCT)"], none: ["There is no title yet", "Wala pang titulo"] };
  /* item: the listing as above plus financing (words), titleType, checked, exact place. */
  function answers(item, lang, link) {
    var en = lang === "en", fil = lang === "fil", say3 = function (a, b, c) { return en ? a : fil ? b : c; }, ttl = TITLES[item.titleType], over = item.status === "sold" ? say3("It is sold already.", "Nabili na po ito.", "Sold na po ito.") : item.status === "reserved" ? say3("It is reserved right now. We can tell you if it becomes free again.", "Nakareserba po ito ngayon. Sasabihan namin kayo kung maging bakante ulit.", "Reserved po ito ngayon. Sasabihan namin kayo kung maging available ulit.") : "";
    var see = link ? "\n" + say3("Photos and map: ", "Mga litrato at mapa: ", "Photos at map: ") + link : "", name = item.title + (item.code ? " (" + item.code + ")" : "");
    var price = over || (item.price ? say3("The price is ", "Ang presyo po ay ", "Ang price po ay ") + item.price + (item.offer === "rent" ? " " + T[lang].rent : "") + "." : say3("The price is not written yet. We ask the owner and tell you as soon as we know.", "Wala pa pong nakasulat na presyo. Itatanong namin sa may-ari at sasabihan namin kayo agad.", "Wala pa pong nakasulat na price. Itatanong namin sa owner at babalikan namin kayo agad."));
    var f = facts(item, lang);
    return [
      { id: "price", title: "How much is it?", text: name + "\n" + price + (f.length ? "\n" + f.join(", ") + "." : "") + see },
      { id: "place", title: "Where is it?", text: say3("It is in ", "Nasa ", "Nasa ") + ([item.barangay, item.town].filter(Boolean).join(", ") || "Batangas") + (en ? "." : " po ito.") + " " + say3("We show you the exact spot at the viewing.", "Ituturo namin ang eksaktong puwesto kapag bumisita kayo.", "Ituturo namin ang exact spot sa viewing.") + see },
      { id: "papers", title: "Are the papers in order?", text: (ttl ? say3("Title: ", "Titulo: ", "Title: ") + ttl[en ? 0 : 1] + "." : say3("We ask the owner about the title and tell you.", "Itatanong namin sa may-ari ang tungkol sa titulo at sasabihin sa inyo.", "Itatanong namin sa owner ang title at babalikan namin kayo.")) + (item.checked ? " " + say3("Our office has looked at the papers.", "Natingnan na ng aming opisina ang mga papeles.", "Na-check na ng office namin ang papers.") : "") + " " +
        say3("You can see copies at the viewing, and you may have them checked at the Registry of Deeds.", "Makikita ninyo ang mga kopya sa pagbisita, at puwede ninyong ipasuri sa Registry of Deeds.", "Makikita niyo ang copies sa viewing, at puwede niyong ipa-check sa Registry of Deeds.") },
      { id: "payment", title: "How can I pay?", text: (item.offer === "rent" ? say3("We tell you the deposit and advance before you sign anything.", "Sasabihin namin ang deposito at paunang upa bago kayo pumirma.", "Sasabihin namin ang deposit at advance bago kayo pumirma.") : item.pays && item.pays.length ? say3("The buyer can pay by: ", "Puwedeng bayaran sa: ", "Puwedeng bayaran through: ") + item.pays.join(", ") + "." : say3("Tell us how you plan to pay, and we ask the owner.", "Sabihin kung paano ninyo balak magbayad at itatanong namin sa may-ari.", "Sabihin niyo kung paano kayo magbabayad at itatanong namin sa owner.")) +
        " " + say3("Please do not send any money before you have seen the place and the papers.", "Huwag po munang magpadala ng pera hangga’t hindi pa nakikita ang lugar at ang mga papeles.", "Huwag po munang mag-send ng money hangga’t hindi pa nakikita ang place at papers.") },
      { id: "viewing", title: "Can I see it?", text: over && item.status === "sold" ? over + " " + say3("Tell us what you are looking for and we find something similar.", "Sabihin ang hinahanap ninyo at hahanapan namin kayo ng katulad.", "Sabihin niyo ang hanap niyo at maghahanap kami ng similar.") : (over ? over + " " : "") + say3("Yes. Which day suits you, morning or afternoon? Please send your name and mobile number so we can meet you there.", "Opo. Anong araw po kayo puwede, umaga o hapon? Pakipadala ang pangalan at mobile number ninyo para masalubong namin kayo.", "Yes po. Anong day kayo puwede, morning o afternoon? Pa-send po ng name at mobile number para ma-meet namin kayo doon.") }
    ];
  }

  /* ---------------- a pasted chat ---------------- */
  var NOT_NAMES = /^(hi|hello|good|yes|no|ok|okay|you|sent|active|seen|today|yesterday|is|this|still|available|how|much|magkano|saan|pwede|puwede|interested|marketplace|facebook|messenger|viber|location|price|hm|po|opo|salamat|thanks|thank|sir|maam|ma'am|mam|enter|message|view|details|mark|as|pending|sold|monday|tuesday|wednesday|thursday|friday|saturday|sunday)$/i;
  function looksLikeName(line) {
    var w = String(line || "").replace(/[·•|:].*$/, "").trim().split(/\s+/);
    if (w.length < 2 || w.length > 5 || !w.every(function (x) { return /^[A-ZÑ][A-Za-zÀ-ÿñÑ'’.-]*$/.test(x) || /^(de|dela|del|la|los|jr\.?|sr\.?|ii|iii)$/i.test(x); }) || w.some(function (x) { return NOT_NAMES.test(x); })) return "";
    return w.join(" ");
  }
  function readChat(text) {
    var src = String(text || "").slice(0, 8000), m = src.match(/(?:\+?63|\b0)[\s-]?9\d{2}[\s.-]?\d{3}[\s.-]?\d{4}(?!\d)/), d = m ? m[0].replace(/\D/g, "").slice(-10) : "", abroad = !m && src.match(/\+\d[\d\s-]{8,16}\d/);
    var phone = d ? "0" + d.slice(0, 3) + " " + d.slice(3, 6) + " " + d.slice(6) : abroad ? abroad[0].replace(/\s+/g, " ").trim() : "";
    var lines = src.split(/\n+/).map(function (l) { return l.trim(); }).filter(Boolean), name = "";
    // "My name is ana santos" counts in small letters too; after "I am" and "si" only capitals do ("I am interested" is no name).
    var INTRO = /\b(my name is|name\s*:|ako (?:po )?(?:ay )?si|(?:ang )?(?:pangalan|ngalan) ko(?: po)?(?: ay)?|pangalan\s*:|this is|i am|i'm|i’m|si)\s+([^\n,.!?\d]{2,60})/gi, hit;
    while (!name && (hit = INTRO.exec(src))) {
      var sure = !/^(this is|i am|i'm|i’m|si)$/i.test(hit[1]), keep = [];
      hit[2].trim().split(/\s+/).slice(0, 5).every(function (x) { var ok = !NOT_NAMES.test(x) && !/^(and|at|from|taga|ito|here|from|with|na|ang|my|ko|number)$/i.test(x) && (sure ? /^[A-Za-zÀ-ÿñÑ'’-]+$/.test(x) : /^[A-ZÑ]/.test(x) || (keep.length > 0 && /^(de|dela|del|la|los)$/i.test(x))); if (ok) keep.push(sure ? x.replace(/^[a-zñ]/, function (c) { return c.toUpperCase(); }) : x); return ok; });
      name = keep.join(" ");
    }
    for (var i = 0; !name && i < Math.min(lines.length, 12); i++) name = looksLikeName(lines[i]);
    var code = src.match(/\bSE[\s-]?(\d{3,6})\b/i);
    return { name: name, phone: phone, code: code ? "SE-" + code[1] : "", words: src.trim() };
  }

  /* ---------------- what to post, and when ---------------- */
  var SERVICES = ["sell", "buy", "title", "finance", "manage", "appraisal", "rent", "broker"]; // pre-selling is for developers, not for a weekly post
  var TIPS = ["value-guide", "town-prices.lipa-city", "town-prices", "town-prices.batangas-city", "agents"], DAY = 86400000;
  function ph(t) { return new Date(t + 8 * 3600000).toISOString().slice(0, 10); }
  function weekStart(now) { var d = Math.floor((now + 8 * 3600000) / DAY); return d - (d + 3) % 7; } // Monday, in days since 1970
  function when(p) { return Date.parse(p.postedAt || p.updatedAt || p.createdAt || "") || 0; }
  function lastPost(posts, id, moment) { return posts.reduce(function (m, p) { return p.status === "posted" && p.listingId === id && (!moment || p.moment === moment) ? Math.max(m, when(p)) : m; }, 0); }

  /* One suggestion for each listing at most: something happened in the last 7 days that nobody posted about, or nothing
   * was posted for 14 days. drops: {listing id: {from, on}} from the database. */
  function suggest(listings, posts, drops, now) {
    var out = [];
    listings.forEach(function (l) {
      var soon = function (iso) { var t = Date.parse(iso || ""); return t && now - t < 7 * DAY ? t : 0; }, title = l.title || "A listing", sold = l.status === "sold", held = l.status === "reserved", t, drop = drops && drops[l.id], add = function (moment, words, detail, rank) { out.push({ id: l.id, moment: moment, title: words, detail: detail, rank: rank }); };
      if (sold || held) { if (soon(l.updatedAt) && !lastPost(posts, l.id, l.status)) add(l.status, "Say that " + title + (held ? " is reserved" : l.dealType === "rent" ? " is rented" : " is sold"), "People stop asking about it, and other owners see that you close.", 3); return; }
      if (!l.isPublished || gaps(l, ph(now)).length) return;
      if (drop && soon(drop.on) && lastPost(posts, l.id) < Date.parse(drop.on)) return add("price", "Post the lower price of " + title, "It went down this week and nobody has posted it yet.", 1);
      if (soon(l.publishedAt || l.createdAt) && !lastPost(posts, l.id)) return add("new", "Post your new listing: " + title, "New on the website and not posted yet.", 0);
      t = lastPost(posts, l.id);
      if (!t || now - t > 14 * DAY) add("again", "Post " + title + (t ? " again" : ""), t ? "The last post was " + Math.floor((now - t) / DAY) + " days ago." : "Nobody has posted it yet.", 2);
    });
    return out.sort(function (a, b) { return a.rank - b.rank; });
  }
  /* Three posts a week: a listing, a service and a useful tip. */
  function week(listings, posts, now) {
    var from = weekStart(now), n = Math.floor((from + 3) / 7), inWeek = function (p) { return p.status === "posted" && Math.floor((when(p) + 8 * 3600000) / DAY) >= from; };
    var live = listings.filter(function (l) { return l.isPublished && !gaps(l, ph(now)).length && ["sold", "reserved"].indexOf(l.status) < 0; }).sort(function (a, b) { return lastPost(posts, a.id) - lastPost(posts, b.id); });
    var done = function (kinds) { return posts.some(function (p) { return inWeek(p) && kinds.indexOf(p.kind || "listing") >= 0; }); };
    return [{ id: "listing", label: "A listing", kind: "listing", key: live[0] ? live[0].id : "", done: done(["listing"]) }, { id: "service", label: "A service", kind: "service", key: SERVICES[n % SERVICES.length], done: done(["service"]) },
      { id: "tip", label: "A useful tip", kind: "tool", key: TIPS[n % TIPS.length], done: done(["tool", "town", "home"]) }];
  }

  return { LANGS: LANGS, CHANNELS: CHANNELS, PRINTS: PRINTS, MOMENTS: MOMENTS, SAY: SAY, channel: channel, momentsOf: momentsOf, presell: presell, gaps: gaps, what: what, facts: facts, head: head, words: words, compose: compose, changed: changed,
    tags: tags, answers: answers, onPicture: onPicture, readChat: readChat, suggest: suggest, week: week, today: ph, sayOf: say, pages: PAGES };
});
