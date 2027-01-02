/* Agent websites: one drawing for an agent's public page.
 *
 * The public page (#/agents/<slug>, or /agents/<slug> through the site's Worker) and the live
 * preview in the back office's My website both call SEA_AGENT_PAGE.html() with the same data:
 * public_agent() for visitors, agent_site_open().preview for the editor. Only what the data
 * holds is drawn; an empty part is left out, never shown as a zero.
 *
 *   SEA_AGENT_PAGE.html(page, { preview, lang })   the page as HTML; the preview stands still
 *   SEA_AGENT_PAGE.bind(root, page, api)      the land, language, Share, contact buttons, the viewing form
 *   SEA_AGENT_PAGE.TOWNS / NEEDS / LANGUAGES  the fixed lists the editor offers
 *
 * Look: css/agents.css. The page opens with the agent's wide photo, or with their town seen from the air
 * when they have none. Then real land (js/agent_land.js) flies from listing to listing as the visitor scrolls.
 * The iridescent colour means one thing: our office has this licence check on record.
 */
(function () {
  "use strict";

  // The Value Guide's towns (data/batangas-zonal.json); tests/agent_page_node.js keeps them equal.
  var TOWNS = [["agoncillo", "Agoncillo"], ["alitagtag", "Alitagtag"], ["balayan", "Balayan"], ["balete", "Balete"],
    ["batangas-city", "Batangas City"], ["bauan", "Bauan"], ["calaca", "Calaca"], ["calatagan", "Calatagan"],
    ["cuenca", "Cuenca"], ["ibaan", "Ibaan"], ["laurel", "Laurel"], ["lemery", "Lemery"], ["lian", "Lian"],
    ["lipa-city", "Lipa City"], ["lobo", "Lobo"], ["mabini", "Mabini"], ["malvar", "Malvar"],
    ["mataas-na-kahoy", "Mataas na Kahoy"], ["nasugbu", "Nasugbu"], ["padre-garcia", "Padre Garcia"],
    ["rosario", "Rosario"], ["san-jose", "San Jose"], ["san-juan", "San Juan"], ["san-luis", "San Luis"],
    ["san-nicolas", "San Nicolas"], ["san-pascual", "San Pascual"], ["sta-teresita", "Sta. Teresita"],
    ["sto-tomas-city", "Sto. Tomas City"], ["taal", "Taal"], ["talisay", "Talisay"], ["tanauan-city", "Tanauan City"],
    ["taysan", "Taysan"], ["tingloy", "Tingloy"], ["tuy", "Tuy"]];
  var NEEDS = [["buy", "Buying a home"], ["sell", "Selling property"], ["rent", "Renting"], ["lots", "Lots and farm land"],
    ["commercial", "Commercial property"], ["preselling", "Pre-selling projects"], ["overseas", "Buyers working abroad"]];
  var LANGUAGES = [["english", "English"], ["filipino", "Filipino"], ["cebuano", "Cebuano"], ["ilocano", "Ilocano"],
    ["chinese", "Chinese"], ["korean", "Korean"], ["japanese", "Japanese"]];
  // Each passes 4.5:1 with white text (buttons) and on white (links).
  var ACCENTS = { rust: ["#B4521F", "#97441A"], sea: ["#0E5F63", "#0A4A4D"], forest: ["#2F6B3A", "#24542D"], ink: ["#1C1917", "#000000"] };
  var MONTHS = { en: "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" "), fil: "Ene Peb Mar Abr May Hun Hul Ago Set Okt Nob Dis".split(" ") };
  var DAYS = { en: "Sun Mon Tue Wed Thu Fri Sat".split(" "), fil: "Lin Lun Mar Miy Huw Biy Sab".split(" ") };
  var LONG = { en: "Sunday Monday Tuesday Wednesday Thursday Friday Saturday".split(" "), fil: "Linggo Lunes Martes Miyerkules Huwebes Biyernes Sabado".split(" ") };
  // Where a buyer abroad may be. The hour they pick is Philippine time; the page shows it in both places.
  var ZONES = [["Asia/Manila", "the Philippines", "Pilipinas"], ["Asia/Dubai", "Dubai"], ["Asia/Riyadh", "Riyadh"], ["Asia/Qatar", "Doha"], ["Asia/Singapore", "Singapore"], ["Asia/Hong_Kong", "Hong Kong"],
    ["Asia/Tokyo", "Tokyo"], ["Europe/London", "London"], ["Europe/Rome", "Rome"], ["America/New_York", "New York"], ["America/Los_Angeles", "Los Angeles"], ["America/Toronto", "Toronto"], ["Australia/Sydney", "Sydney"]];

  /* Every word the page says, in both languages. {n} is the agent's first name. */
  var WORDS = {
    en: {
      listings: "Listings", viewings: "Viewings", deals: "Deals", reviews: "Reviews", language: "Language", page: "On this page", share: "Share", copied: "Link copied", notCopied: "Copy the address at the top of your browser",
      book: "Plan a viewing", call: "Call", withUs: "with SEA ESTATES", inTowns: " in {t}, Batangas",
      checked: "Licence checked", how: "See how our office checked", verified: "Verified agent", verifiedHow: "Licence, ID and phone checked", pending: "Licence check pending", pendingHow: "Our office records it before the page goes live",
      no: "No. {x}", until: "Valid until {x}", broker: "Supervising broker", active: ["active listing", "active listings"], onSite: "On SEA ESTATES", deal: ["deal", "deals"], closedSince: "Closed since {x}", closed3y: "Closed in the last 3 years",
      replies: "Replies {x}", usual: "Usual first reply, last 90 days", clientReview: ["client review", "client reviews"], fromDeals: "From closed deals",
      checksH: "How our office checked {n}", close: "Close", checkLic: "Licence matched to the PRC record on {x}", checkId: "Government ID seen and phone confirmed on {x}", checkBroker: "{x} confirmed they supervise {n}", save: "Save contact",
      card: "Licence card", cardStrip: "Licence checked by SEA ESTATES on {x}", cardNone: "Licence check pending", licNo: "Licence no.", validUntil: "Valid until", photoOf: "Photo of {x}",
      whereH: "Where {n} works", whereP: "Tap a town to fly there. Keep scrolling to visit the listings.", wherePstill: "Tap a town to fly there.", listing: ["listing", "listings"], ask: "Ask about this",
      forSale: "For sale", forRent: "For rent", pre: "Pre-selling", rfo: "Ready to move in", lots: "Lots", all: "All", allH: "All listings", filter: "Show", showing: "Showing {a} of {b}.", none: "No listings of this kind right now.",
      onRequest: "Price on request", month: " a month", lotArea: " sqm lot", floorArea: " sqm floor area", sqm: " sqm",
      planH: "Pick a day and {n} will confirm it", planP: "Choose a time that suits you. {n} agrees to it or suggests another, by Viber, text or a call.", planH2: "Or reach {n} directly",
      howSee: "How would you like to see it?", visit: "Visit in person", video: "See it on video", askOnly: "Just ask a question", about: "About:", aboutOff: "Remove this property", day: "Day", other: "Another day", hour: "Time in Batangas", iAm: "I am in", there: "Where you are, that is {x}.",
      name: "Your name", phone: "Mobile number", phoneHint: "For example 0917 123 4567 or +63 917 123 4567", more: "Add a message or your email", message: "Message", messageHint: "Which property, your budget and the best time to call", email: "Email (optional)",
      agree: "I agree that {x} and SEA ESTATES may use my details to answer this request, as the {link} explains.", privacy: "privacy notice", send: "Ask for this time", sendAsk: "Send to {n}", sending: "Sending…",
      next: ["{n} agrees or suggests another time.", "You get the meeting place and who will be there.", "Nobody asks you for money before the viewing."],
      eName: "Enter your name.", ePhone: "Enter a mobile number like 0917 123 4567 or +63 917 123 4567.", eEmail: "Enter an email like name@example.com, or leave it empty.", eMessage: "Write your question.", eAgree: "Tick the box so we may answer your request.", eDate: "Choose a day from tomorrow to three months ahead.",
      e1: "Check the highlighted field.", eMany: "Check the {x} highlighted fields.", preview: "This is a preview. Messages are sent from your published page.", many: "Too many messages from this connection. Please try again in an hour, or use the buttons above.", failed: "Could not send. Check your connection and tap Send again; your message will not be sent twice.",
      sentTo: "Sent to {x}", sentWill: "{x} will reply by Viber, text or a call{y}.", usually: ", usually {x}", sentAsked: "You asked for {x}.", sentVideo: "On video.", ref: "Your reference is {x}. Say it when you call us.", handles: "{x} handles this property and has your message.",
      sellH: "Selling in one of these towns?", sellH1: "Thinking of selling?", sellP: "per sqm is the middle BIR zonal value of residential land here. A tax reference, not a selling price.", sellP1: "Get a starting price from the Value Guide, and {n} will follow up.", sellB: "Start the Value Guide with {n}",
      recordH: "Every closed deal, by month", recordH1: "Track record", recordP: "{x} closed through SEA ESTATES {y}, counted from our deal records.", since: "since {x}", in3: "in the last 3 years", asBuyer: "For the buyer", asSeller: "For the seller", asBoth: "For both sides", rental: ["Rental", "Rentals"], both: "Buyer and seller", buyer: "Buyer", seller: "Seller", notShown: "Price not shown",
      consent: "Deals shown with the client’s agreement", others: "Other deals are counted but not listed.", noneListed: "Deals are listed only when the client agrees, so these are counted but not listed.",
      sayH: "What clients say", linked: "Linked to a closed deal.", replied: "{n} replied:", sayP: "Reviews come only from clients with a closed deal, through a link from our office. Agents can reply once but cannot remove them.", client: "Client",
      aboutH: "About {n}", works: "Works in", helps: "Helps with", speaks: "Speaks", viewingsAre: "Viewings", videoToo: "In person, or on video for buyers abroad", and: " and ",
      foot: "{x}, licence no. {y}, valid until {z}", footBy: "supervised by {x}", footNo: ", licence no. {x}", dhsud: "Pre-selling listings show their DHSUD licence to sell.", warn: "SEA ESTATES never asks you to pay into a personal account.", check: "Check an agent’s licence", allHomes: "All properties"
    },
    fil: {
      listings: "Mga listing", viewings: "Viewing", deals: "Mga bentahan", reviews: "Mga review", language: "Wika", page: "Sa pahinang ito", share: "Ibahagi", copied: "Nakopya ang link", notCopied: "Kopyahin ang address sa itaas ng browser mo",
      book: "Magplano ng viewing", call: "Tawagan", withUs: "sa SEA ESTATES", inTowns: " sa {t}, Batangas",
      checked: "Sinuri ang lisensya", how: "Tingnan kung paano sinuri", verified: "Beripikadong ahente", verifiedHow: "Sinuri ang lisensya, ID at telepono", pending: "Hinihintay ang pagsuri", pendingHow: "Itinatala ito ng opisina bago mailathala ang pahina",
      no: "Blg. {x}", until: "May bisa hanggang {x}", broker: "Supervising broker", active: ["aktibong listing", "aktibong listing"], onSite: "Sa SEA ESTATES", deal: ["bentahan", "bentahan"], closedSince: "Natapos mula {x}", closed3y: "Natapos sa nakaraang 3 taon",
      replies: "Sumasagot {x}", usual: "Karaniwang unang sagot, huling 90 araw", clientReview: ["review ng kliyente", "review ng mga kliyente"], fromDeals: "Mula sa mga natapos na bentahan",
      checksH: "Paano sinuri ng opisina si {n}", close: "Isara", checkLic: "Tumugma ang lisensya sa talaan ng PRC noong {x}", checkId: "Nakita ang government ID at nakumpirma ang telepono noong {x}", checkBroker: "Kinumpirma ni {x} na siya ang supervising broker ni {n}", save: "I-save ang contact",
      card: "Kard ng lisensya", cardStrip: "Sinuri ng SEA ESTATES ang lisensya noong {x}", cardNone: "Hinihintay ang pagsuri ng lisensya", licNo: "Blg. ng lisensya", validUntil: "May bisa hanggang", photoOf: "Larawan ni {x}",
      whereH: "Kung saan nagtatrabaho si {n}", whereP: "Pindutin ang bayan para lumipad doon. Mag-scroll pa para puntahan ang mga listing.", wherePstill: "Pindutin ang bayan para lumipad doon.", listing: ["listing", "listing"], ask: "Magtanong tungkol dito",
      forSale: "Ibinebenta", forRent: "Pinauupahan", pre: "Pre-selling", rfo: "Puwede nang lipatan", lots: "Mga lote", all: "Lahat", allH: "Lahat ng listing", filter: "Ipakita", showing: "Ipinapakita ang {a} sa {b}.", none: "Wala pang ganitong listing ngayon.",
      onRequest: "Itanong ang presyo", month: " kada buwan", lotArea: " sqm na lote", floorArea: " sqm na floor area", sqm: " sqm",
      planH: "Pumili ng araw at kukumpirmahin ito ni {n}", planP: "Piliin ang oras na bagay sa iyo. Papayag si {n} o magmumungkahi ng iba, sa Viber, text o tawag.", planH2: "O kontakin agad si {n}",
      howSee: "Paano mo gustong makita?", visit: "Personal na pumunta", video: "Tingnan sa video", askOnly: "Magtanong lang", about: "Tungkol sa:", aboutOff: "Alisin ang property na ito", day: "Araw", other: "Ibang araw", hour: "Oras sa Batangas", iAm: "Nasa", there: "Diyan sa iyo, {x} iyon.",
      name: "Pangalan mo", phone: "Mobile number", phoneHint: "Halimbawa 0917 123 4567 o +63 917 123 4567", more: "Magdagdag ng mensahe o email", message: "Mensahe", messageHint: "Aling property, magkano ang budget at kailan ka puwedeng tawagan", email: "Email (hindi kailangan)",
      agree: "Pumapayag ako na gamitin ni {x} at ng SEA ESTATES ang mga detalye ko para sagutin ito, ayon sa {link}.", privacy: "privacy notice", send: "Hilingin ang oras na ito", sendAsk: "Ipadala kay {n}", sending: "Ipinapadala…",
      next: ["Papayag si {n} o magmumungkahi ng ibang oras.", "Malalaman mo ang tagpuan at kung sino ang naroon.", "Walang hihingi ng pera sa iyo bago ang viewing."],
      eName: "Ilagay ang pangalan mo.", ePhone: "Ilagay ang mobile number tulad ng 0917 123 4567 o +63 917 123 4567.", eEmail: "Ilagay ang email tulad ng name@example.com, o iwanang walang laman.", eMessage: "Isulat ang tanong mo.", eAgree: "Lagyan ng tsek para masagot namin ito.", eDate: "Pumili ng araw mula bukas hanggang tatlong buwan.",
      e1: "Tingnan ang may markang kahon.", eMany: "Tingnan ang {x} may markang kahon.", preview: "Preview lang ito. Sa nailathalang pahina ipinapadala ang mga mensahe.", many: "Maraming mensahe mula sa koneksyong ito. Subukan ulit pagkalipas ng isang oras, o gamitin ang mga button sa itaas.", failed: "Hindi naipadala. Tingnan ang koneksyon at pindutin ulit; hindi ito madodoble.",
      sentTo: "Naipadala kay {x}", sentWill: "Sasagot si {x} sa Viber, text o tawag{y}.", usually: ", karaniwang {x}", sentAsked: "Hiniling mo ang {x}.", sentVideo: "Sa video.", ref: "Ang reference mo ay {x}. Sabihin ito kapag tumawag ka sa amin.", handles: "Si {x} ang humahawak ng property na ito at nasa kanya na ang mensahe mo.",
      sellH: "Magbebenta ka ba sa isa sa mga bayang ito?", sellH1: "Balak mo bang magbenta?", sellP: "kada sqm ang gitnang BIR zonal value ng residential na lupa dito. Batayan ito ng buwis, hindi presyo ng bentahan.", sellP1: "Kumuha ng panimulang presyo sa Value Guide, at kokontakin ka ni {n}.", sellB: "Simulan ang Value Guide kasama si {n}",
      recordH: "Bawat natapos na bentahan, kada buwan", recordH1: "Mga natapos na bentahan", recordP: "{x} ang natapos sa SEA ESTATES {y}, binilang mula sa aming talaan.", since: "mula {x}", in3: "sa nakaraang 3 taon", asBuyer: "Para sa bumibili", asSeller: "Para sa nagbebenta", asBoth: "Para sa dalawa", rental: ["Paupahan", "Paupahan"], both: "Bumibili at nagbebenta", buyer: "Bumibili", seller: "Nagbebenta", notShown: "Hindi ipinapakita ang presyo",
      consent: "Mga bentahang pinayagan ng kliyente na ipakita", others: "Binilang ang ibang bentahan pero hindi nakalista.", noneListed: "Nakalista lang ang bentahan kung payag ang kliyente, kaya binilang lang ang mga ito.",
      sayH: "Sabi ng mga kliyente", linked: "Mula sa natapos na bentahan.", replied: "Sagot ni {n}:", sayP: "Galing lang ang mga review sa mga kliyenteng may natapos na bentahan, gamit ang link mula sa opisina. Isang beses puwedeng sumagot ang ahente pero hindi niya ito maaalis.", client: "Kliyente",
      aboutH: "Tungkol kay {n}", works: "Nagtatrabaho sa", helps: "Makakatulong sa", speaks: "Nagsasalita ng", viewingsAre: "Viewing", videoToo: "Personal, o sa video para sa mga nasa abroad", and: " at ",
      foot: "{x}, blg. ng lisensya {y}, may bisa hanggang {z}", footBy: "sa ilalim ni {x}", footNo: ", blg. ng lisensya {x}", dhsud: "Nakasaad sa mga pre-selling na listing ang DHSUD licence to sell.", warn: "Hindi kailanman hihingi ang SEA ESTATES ng bayad sa personal na account.", check: "Suriin ang lisensya ng ahente", allHomes: "Lahat ng property"
    }
  };
  var FIL_NEEDS = { buy: "Pagbili ng bahay", sell: "Pagbenta ng property", rent: "Pag-upa", lots: "Lote at bukid", commercial: "Commercial property", preselling: "Mga pre-selling na proyekto", overseas: "Mga bumibiling nasa abroad" };
  var FIL_LANGS = { chinese: "Tsino", korean: "Koreano", japanese: "Hapon" };
  var FIL_REPLY = { "within 30 minutes": "sa loob ng 30 minuto", "within an hour": "sa loob ng isang oras", "within 4 hours": "sa loob ng 4 na oras", "within a day": "sa loob ng isang araw", "in more than a day": "pagkalipas ng mahigit isang araw" };
  var FIL_ROLE = { "PRC-accredited real estate salesperson": "PRC-accredited na real estate salesperson" };

  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function label(list, key) { for (var i = 0; i < list.length; i++) if (list[i][0] === key) return list[i][1]; return ""; }
  function labels(list, keys) { return (keys || []).map(function (k) { return label(list, k); }).filter(Boolean); }
  function joinWords(items, and) {
    if (items.length < 2) return items.join("");
    return items.slice(0, -1).join(", ") + (and || " and ") + items[items.length - 1];
  }
  function initials(name) {
    return String(name || "").split(/\s+/).filter(Boolean).map(function (w) { return w.charAt(0); }).join("").slice(0, 2).toUpperCase() || "SE";
  }
  function firstName(name) { return String(name || "").split(/\s+/)[0] || "the agent"; }
  // "2026-10-12" → "12 Oct 2026"; "2027-08-31" with month only → "Aug 2027".
  function day(iso, lang) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ""); return m ? Number(m[3]) + " " + MONTHS[lang || "en"][Number(m[2]) - 1] + " " + m[1] : ""; }
  function month(iso, lang) { var m = /^(\d{4})-(\d{2})/.exec(iso || ""); return m ? MONTHS[lang || "en"][Number(m[2]) - 1] + " " + m[1] : ""; }
  // "+639171234567" → "0917 123 4567"; other countries stay as +digits.
  function phoneText(p) {
    var m = /^\+63(9\d{2})(\d{3})(\d{4})$/.exec(p || "");
    return m ? "0" + m[1] + " " + m[2] + " " + m[3] : String(p || "");
  }
  function money(n) { return Number(n) > 0 ? "₱" + Number(n).toLocaleString("en-PH", { maximumFractionDigits: 0 }) : ""; }
  function safeImage(url) { return /^https:\/\//.test(url || "") ? url : ""; }
  function fill(text, bag) { return String(text).replace(/\{(\w+)\}/g, function (m, k) { return bag[k] == null ? m : bag[k]; }); }
  function currentLang() { var X = window.ESREALTY_SF_EXTRAS; return X && X.lang && X.lang() === "fil" ? "fil" : "en"; }
  function land() { return window.SEA_AGENT_LAND || null; }
  function has(p, name) { return (p.sections || []).indexOf(name) >= 0; }

  /* The page's words and dates for one agent in one language: w("book"), w("until", { x: … }), w.n(3, "deal"). */
  function voice(p, lang) {
    var bag = { n: esc(firstName(p.name)) }, set = WORDS[lang] || WORDS.en;
    var w = function (key, more) { var b = Object.assign({}, bag, more || {}); return fill(set[key], b); };
    w.lang = lang; w.set = set;
    w.n = function (n, key) { return Number(n) + " " + set[key][Number(n) === 1 ? 0 : 1]; };
    w.day = function (iso) { return day(iso, lang); };
    w.month = function (iso) { return month(iso, lang); };
    w.needs = function (keys) { return lang === "fil" ? (keys || []).map(function (k) { return FIL_NEEDS[k]; }).filter(Boolean) : labels(NEEDS, keys); };
    w.langs = function (keys) { return (keys || []).map(function (k) { return (lang === "fil" && FIL_LANGS[k]) || label(LANGUAGES, k); }).filter(Boolean); };
    w.reply = function (r) { return (lang === "fil" && FIL_REPLY[r]) || r; };
    w.role = function (r) { return (lang === "fil" && FIL_ROLE[r]) || r; };
    w.join = function (items) { return joinWords(items, set.and); };
    return w;
  }

  /* ---- Listings ------------------------------------------------------------------------------ */
  function priceText(l, w) {
    var rent = l.offer_type === "rent";
    var n = Number(rent ? l.rent : l.price) || Number(l.display_price) || 0;
    return n ? money(n) + (rent ? w("month") : "") : w("onRequest");
  }
  function sizeText(l, w) {
    var num = function (n) { return Number(n).toLocaleString("en-PH"); };
    if (Number(l.lot_size_sqm) > 0) return num(l.lot_size_sqm) + w("lotArea");
    if (Number(l.floor_area_sqm) > 0) return num(l.floor_area_sqm) + w("floorArea");
    return "";
  }
  function isPre(l) { return /pre-?sell/i.test([l.status, l.property_type, l.offer_type].join(" ")); }
  function kinds(l) {
    var out = [l.offer_type === "rent" ? "rent" : "sale"];
    if (/lot|land|farm|agri/i.test(l.property_type || "") && !/house/i.test(l.property_type || "")) out.push("lot");
    if (isPre(l)) out.push("pre");
    if (l.status === "rfo") out.push("rfo");
    return out;
  }
  // The stage is written on every card: a pre-selling home is not yet built.
  function stageText(l, w) {
    var deal = l.offer_type === "rent" ? w("forRent") : w("forSale"), rfo = w("rfo");
    return isPre(l) ? w("pre") : l.status === "rfo" ? deal + ", " + rfo.charAt(0).toLowerCase() + rfo.slice(1) : deal;
  }
  var TYPES = { "house-and-lot": "House and lot", condominium: "Condominium", "lot-only": "Lot", townhouse: "Townhouse", shophouse: "Shophouse",
    commercial: "Commercial property", industrial: "Industrial property", agricultural: "Farm lot", foreclosed: "Foreclosed property" };
  function typeText(t) { return TYPES[t] || (t ? String(t).replace(/-/g, " ").replace(/^./, function (c) { return c.toUpperCase(); }) : "Property"); }

  var ICON = {
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
    chat: '<path d="M4 5h16v11H8l-4 4z"/>',
    save: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
    shield: '<path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6z"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>'
  };
  function icon(name, size) {
    var n = size || 16;
    return '<svg width="' + n + '" height="' + n + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + (n > 16 ? 2.4 : 2) + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICON[name] + "</svg>";
  }

  function contactList(p, w) {
    var c = p.contacts || {}, out = [];
    if (c.viber) out.push('<a class="ag-btn" data-ag-tap="viber" href="viber://chat?number=' + encodeURIComponent(c.viber) + '">' + icon("chat") + "Viber</a>");
    if (c.call) out.push('<a class="ag-btn" data-ag-tap="call" href="tel:' + esc(c.call) + '">' + icon("phone") + w("call") + " " + esc(phoneText(c.call)) + "</a>");
    if (c.whatsapp) out.push('<a class="ag-btn" data-ag-tap="whatsapp" href="https://wa.me/' + esc(String(c.whatsapp).replace(/\D/g, "")) + '" target="_blank" rel="noopener">' + icon("chat") + "WhatsApp</a>");
    if (c.messenger) out.push('<a class="ag-btn" data-ag-tap="messenger" href="https://m.me/' + esc(c.messenger) + '" target="_blank" rel="noopener">' + icon("chat") + "Messenger</a>");
    return out;
  }

  /* ---- The opening ---------------------------------------------------------------------------- */
  function head(p, w) {
    var links = [];
    if (spotsOf(p).length || restOf(p).length) links.push(["ag-listings", "listings"]);
    links.push(["ag-contact", "viewings"]);
    if (Number((p.record || {}).deals) > 0) links.push(["ag-record", "deals"]);
    if ((p.reviews || []).length) links.push(["ag-reviews", "reviews"]);
    return '<header class="ag-head"><div class="ag-brand"><span class="ag-mark" aria-hidden="true">' + esc(initials(p.name)) + "</span><span><b>" + esc(p.name) + '</b><a href="#/home">' + w("withUs") + "</a></span></div>" +
      '<nav aria-label="' + w("page") + '">' + links.map(function (l) { return '<button type="button" data-ag-jump="' + l[0] + '">' + w(l[1]) + "</button>"; }).join("") + "</nav>" +
      '<div class="ag-lang" role="group" aria-label="' + w("language") + '"><button type="button" data-ag-lang="en" aria-pressed="' + (w.lang === "en") + '" aria-label="English">EN</button><button type="button" data-ag-lang="fil" aria-pressed="' + (w.lang === "fil") + '" aria-label="Filipino">FIL</button></div>' +
      '<button type="button" class="ag-btn ag-btn-small" data-ag-share>' + w("share") + "</button></header>";
  }

  function strip(p, w) {
    var lic = p.licence, rec = p.record || {}, out = [];
    out.push(lic ? '<li class="ag-fact-check"><button type="button" data-ag-pass><span class="ag-seal">' + icon("check", 20) + "</span><span><b>" + (p.verified_on ? w("verified") : w("checked")) + "</b><u>" + (p.verified_on ? w("verifiedHow") : w("how")) + "</u></span></button></li>"
      : '<li class="ag-fact-pending"><b>' + w("pending") + "</b><span>" + w("pendingHow") + "</span></li>");
    var add = function (big, small) { if (out.length < 5) out.push("<li><b>" + big + "</b><span>" + small + "</span></li>"); };
    if (lic) add(w("no", { x: esc(lic.no) }), w("until", { x: esc(w.month(lic.valid_until)) }));
    if (p.role === "salesperson" && p.broker && p.broker.name) add(esc(p.broker.name), w("broker"));
    if (Number(rec.deals) > 0) add(w.n(rec.deals, "deal"), rec.window === "3y" ? w("closed3y") : w("closedSince", { x: esc(w.month(rec.since)) }));
    if (p.reply) add(w("replies", { x: esc(w.reply(p.reply)) }), w("usual"));
    if (Number(p.listing_count) > 0) add(w.n(p.listing_count, "active"), w("onSite"));
    if ((p.reviews || []).length) add(w.n(p.reviews.length, "clientReview"), w("fromDeals"));
    return '<ul class="ag-strip ag-stats" style="--n:' + out.length + '">' + out.join("") + "</ul>";
  }

  // The name is the page's headline, so its size follows its longest word and how many words it has.
  // An initial stays with the name before it, so "B." never gets a line of its own.
  function wholeName(name) { return String(name || "").trim().replace(/\s+(\S{1,3}\.)(?=\s)/g, "\u00a0$1"); }
  function nameStyle(name) {
    var words = wholeName(name).split(/[ -]+/).filter(Boolean);
    var long = Math.max.apply(null, words.map(function (x) { return x.length; }).concat([4]));
    return "--len:" + Math.min(26, long) + ";--words:" + Math.min(6, Math.max(2, words.length));
  }

  function hero(p, w) {
    var cover = safeImage(p.cover), photo = safeImage(p.photo), towns = labels(TOWNS, p.towns), L = land();
    var first = (p.towns || []).filter(function (t) { return label(TOWNS, t); })[0] || "batangas";
    var view = cover ? '<img class="ag-hero-view" src="' + esc(cover) + '" alt="' + w("photoOf", { x: esc(p.name) }) + '" fetchpriority="high">'
      : '<img class="ag-hero-view" src="' + (L ? L.still(first) : "") + '" alt="" width="1600" height="900" fetchpriority="high">' +
        (photo ? '<img class="ag-hero-face" src="' + esc(photo) + '" alt="' + w("photoOf", { x: esc(p.name) }) + '">' : "");
    var links = contactList(p, w).slice(0, 2);
    return '<section class="ag-hero ' + (cover ? "ag-hero-cover" : photo ? "ag-hero-land" : "ag-hero-land ag-hero-bare") + '">' + view +
      '<div class="ag-hello"><h1 style="' + nameStyle(p.name) + '">' + esc(wholeName(p.name)) + "</h1>" +
      '<p class="ag-role">' + esc(w.role(p.role_label)) + (towns.length ? w("inTowns", { t: esc(w.join(towns.slice(0, 2))) }) : "") + "</p>" +
      (p.pitch ? '<p class="ag-pitch">' + esc(p.pitch) + "</p>" : "") +
      '<div class="ag-actions"><button type="button" class="ag-btn ag-btn-primary" data-ag-jump="ag-contact">' + w("book") + "</button>" + links.join("") + "</div></div>" + strip(p, w) + "</section>";
  }

  /* ---- The land and the listings on it -------------------------------------------------------- */
  function shownListings(p) { return has(p, "listings") ? (p.listings || []) : []; }
  // Up to three listings are visited on the land: the agent's own picks come first in the list.
  function spotsOf(p) {
    var L = land(); if (!L) return [];
    return shownListings(p).map(function (l) { return { l: l, at: L.spot(l) }; }).filter(function (s) { return s.at; }).slice(0, 3);
  }
  // The rest get a grid of every listing, so a filter always looks through all of them.
  function restOf(p) {
    var list = shownListings(p), seen = spotsOf(p).map(function (s) { return s.l; });
    if (list.length === seen.length) return [];
    return list.filter(function (l) { return seen.indexOf(l) < 0; }).concat(seen);
  }
  function place(l) { return [l.barangay, l.city].filter(Boolean).join(", "); }
  function askButton(l, w) { return '<button type="button" class="ag-btn ag-btn-primary" data-ag-ask="' + esc(l.id) + '" data-ag-ask-title="' + esc(l.title || "") + '">' + w("ask") + "</button>"; }
  function linkTo(l, still) { return 'href="#/listing/' + encodeURIComponent(l.id) + '"' + (still ? ' tabindex="-1"' : ""); }

  function world(p, w, still) {
    var L = land(); if (!L) return "";
    var towns = (p.towns || []).filter(function (t) { return label(TOWNS, t); }), spots = spotsOf(p);
    if (!towns.length && !spots.length) return "";
    var list = shownListings(p), first = towns[0] || L.townSlug((spots[0] || { l: {} }).l.city) || "batangas";
    var count = function (slug) { return list.filter(function (l) { return L.townSlug(l.city) === slug; }).length; };
    return '<section class="ag-world" id="ag-listings" aria-labelledby="ag-where-h"><div class="ag-stage" data-ag-stage style="background-image:url(' + L.still(first) + ')"><p class="ag-credit">' + L.CREDIT + "</p></div>" +
      '<div class="ag-over"><div class="ag-sky" data-ag-view="area"><div><h2 id="ag-where-h">' + w("whereH") + "</h2><p>" + (spots.length ? w("whereP") : w("wherePstill")) + "</p></div>" +
      (towns.length ? '<div class="ag-towns">' + towns.map(function (t) { var n = count(t); return '<button type="button" data-ag-town="' + t + '" aria-pressed="false">' + esc(label(TOWNS, t)) + (n ? "<span>" + w.n(n, "listing") + "</span>" : "") + "</button>"; }).join("") + "</div>" : "") + "</div>" +
      (spots.length ? '<div class="ag-spots">' + spots.map(function (s, i) {
        var l = s.l, img = safeImage(l.image);
        return '<article class="ag-spot ag-listing" data-ag-view="' + i + '" data-ag-kinds="' + esc(kinds(l).join(" ")) + '"><div class="ag-sheet">' + (img ? '<div class="ag-listing-photo"><img src="' + esc(img) + '" alt="" loading="lazy"><span class="ag-pill">' + stageText(l, w) + "</span></div>" : "") +
          '<div class="ag-sheet-in">' + (img ? "" : '<span class="ag-pill ag-pill-line">' + stageText(l, w) + "</span>") + '<p class="ag-price">' + esc(priceText(l, w)) + "</p><h3><a " + linkTo(l, still) + ">" + esc(l.title || typeText(l.property_type)) + "</a></h3><p>" + esc([place(l), sizeText(l, w)].filter(Boolean).join(". ")) + "</p>" + askButton(l, w) + "</div></div></article>";
      }).join("") + "</div>" : "") + "</div></section>";
  }

  function grid(p, w, still) {
    var list = restOf(p); if (!list.length) return "";
    var present = {}; list.forEach(function (l) { kinds(l).forEach(function (k) { present[k] = true; }); });
    var filters = [["all", "all"], ["sale", "forSale"], ["rent", "forRent"], ["lot", "lots"], ["pre", "pre"], ["rfo", "rfo"]].filter(function (f) { return f[0] === "all" || present[f[0]]; });
    return '<section class="ag-band ag-grid"' + (land() && (spotsOf(p).length || labels(TOWNS, p.towns).length) ? "" : ' id="ag-listings"') + ' aria-labelledby="ag-all-h"><div class="ag-grid-head"><div><h2 id="ag-all-h">' + w("allH") + "</h2>" +
      (Number(p.listing_count) > list.length ? '<p class="ag-muted">' + w("showing", { a: list.length, b: Number(p.listing_count) }) + "</p>" : "") + "</div>" +
      (filters.length > 2 ? '<div class="ag-filters" role="group" aria-label="' + w("filter") + '">' + filters.map(function (f, i) { return '<button type="button" class="ag-pick" data-ag-filter="' + f[0] + '" aria-pressed="' + (i === 0) + '">' + w(f[1]) + "</button>"; }).join("") + "</div>" : "") + "</div>" +
      '<div class="ag-cards">' + list.map(function (l) {
        var img = safeImage(l.image);
        return '<article class="ag-card-home" data-ag-kinds="' + esc(kinds(l).join(" ")) + '"><a class="ag-listing-photo" ' + linkTo(l, true) + ' aria-hidden="true" tabindex="-1">' + (img ? '<img src="' + esc(img) + '" alt="" loading="lazy">' : "") + '<span class="ag-pill">' + stageText(l, w) + "</span></a>" +
          '<p class="ag-price">' + esc(priceText(l, w)) + "</p><h3><a " + linkTo(l, still) + ">" + esc(l.title || typeText(l.property_type)) + "</a></h3><p>" + esc([place(l), sizeText(l, w)].filter(Boolean).join(". ")) + "</p>" +
          '<button type="button" class="ag-text" data-ag-ask="' + esc(l.id) + '" data-ag-ask-title="' + esc(l.title || "") + '">' + w("ask") + "</button></article>";
      }).join("") + '</div><p class="ag-muted" data-ag-none hidden>' + w("none") + "</p></section>";
  }

  /* ---- Plan a viewing ------------------------------------------------------------------------- */
  function manilaDay(plus) { return new Date(Date.now() + 8 * 3600000 + (plus || 0) * 86400000).toISOString().slice(0, 10); }
  function dayParts(iso) { var d = new Date(iso + "T00:00:00Z"); return { week: d.getUTCDay(), num: d.getUTCDate(), month: d.getUTCMonth() }; }
  function hourText(h) { return (h % 12 || 12) + (h < 12 ? " AM" : " PM"); }
  function dayText(iso, w) { var d = dayParts(iso); return LONG[w.lang][d.week] + ", " + d.num + " " + MONTHS[w.lang][d.month]; }
  var HOURS = { visit: [8, 10, 14, 16], video: [7, 10, 16, 20] };
  function hourButtons(how, picked) { return HOURS[how].map(function (h) { return '<button type="button" class="ag-pick" data-ag-hour="' + h + '" aria-pressed="' + (h === picked) + '">' + hourText(h) + "</button>"; }).join(""); }

  function plan(p, w, still) {
    var hows = [["visit", "visit"]].concat(has(p, "video") ? [["video", "video"]] : [], [["ask", "askOnly"]]);
    var pic = shownListings(p).map(function (l) { return safeImage(l.image); }).filter(Boolean)[0], L = land();
    var side = pic || (L ? L.still((p.towns || []).filter(function (t) { return label(TOWNS, t); })[0]) : "");
    var days = [1, 2, 3, 4, 5, 6, 7].map(function (n) { var iso = manilaDay(n), d = dayParts(iso); return '<button type="button" class="ag-pick" data-ag-day="' + iso + '" aria-pressed="' + (n === 2) + '" aria-label="' + dayText(iso, w) + '"><small>' + DAYS[w.lang][d.week] + "</small><b>" + d.num + "</b><small>" + MONTHS[w.lang][d.month] + "</small></button>"; }).join("");
    var all = contactList(p, w);
    return '<section class="ag-plan" id="ag-contact" aria-labelledby="ag-contact-h">' + (side ? '<div class="ag-plan-photo"><img data-ag-plan-photo src="' + esc(side) + '" alt="" loading="lazy"></div>' : "") +
      '<div class="ag-plan-in"><h2 id="ag-contact-h">' + w("planH") + "</h2><p>" + w("planP") + "</p>" +
      '<form class="ag-form" data-ag-form novalidate>' +
      '<p class="ag-chosen" data-ag-about hidden><span>' + w("about") + ' <b></b></span><button type="button" data-ag-about-off aria-label="' + w("aboutOff") + '">' + icon("close", 18) + "</button></p>" +
      "<fieldset><legend>" + w("howSee") + '</legend><div class="ag-seg" style="--n:' + hows.length + '">' + hows.map(function (h, i) { return '<button type="button" class="ag-pick" data-ag-how="' + h[0] + '" aria-pressed="' + (i === 0) + '">' + w(h[1]) + "</button>"; }).join("") + "</div></fieldset>" +
      '<div data-ag-when><fieldset><legend>' + w("day") + '</legend><div class="ag-days">' + days + '<button type="button" class="ag-pick ag-pick-other" data-ag-day="other" aria-pressed="false">' + w("other") + "</button></div>" +
      '<label class="ag-field ag-otherday" data-ag-other hidden><span>' + w("other") + '</span><input class="ag-input" name="other_day" type="date" min="' + manilaDay(1) + '" max="' + manilaDay(90) + '"></label></fieldset>' +
      "<fieldset><legend>" + w("hour") + '</legend><div class="ag-hours" data-ag-hours>' + hourButtons("visit", 10) + '</div><div class="ag-zone"><label for="ag-zone">' + w("iAm") + '</label><select id="ag-zone" name="zone">' +
      ZONES.map(function (z) { return '<option value="' + z[0] + '">' + ((w.lang === "fil" && z[2]) || z[1]) + "</option>"; }).join("") + '</select><span data-ag-there aria-live="polite"></span></div></fieldset></div>' +
      '<div class="ag-two"><label class="ag-field"><span>' + w("name") + '</span><input class="ag-input" name="full_name" autocomplete="name" maxlength="160" required></label>' +
      '<div class="ag-field"><label for="ag-phone">' + w("phone") + '</label><input class="ag-input" id="ag-phone" name="phone" type="tel" inputmode="tel" autocomplete="tel" maxlength="50" required aria-describedby="ag-phone-hint"><span class="ag-hint" id="ag-phone-hint">' + w("phoneHint") + "</span></div></div>" +
      '<details class="ag-more"><summary>' + w("more") + '</summary><label class="ag-field"><span>' + w("message") + '</span><textarea class="ag-input" name="message" rows="3" maxlength="2000" placeholder="' + w("messageHint") + '"></textarea></label>' +
      '<label class="ag-field"><span>' + w("email") + '</span><input class="ag-input" name="email" type="email" autocomplete="email" maxlength="254"></label></details>' +
      '<input type="hidden" name="listing_id" value="">' +
      // Hidden from people; a bot that fills it is ignored by the server.
      '<div class="ag-trap" aria-hidden="true"><label>Website<input name="website" tabindex="-1" autocomplete="off"></label></div>' +
      '<label class="ag-consent"><input type="checkbox" name="consent"><span>' + w("agree", { x: esc(p.name), link: '<a href="#/privacy">' + w("privacy") + "</a>" }) + "</span></label>" +
      '<p class="ag-sum" data-ag-sum></p><button type="submit" class="ag-btn ag-btn-primary ag-send">' + w("send") + '</button><p class="ag-status" role="status" aria-live="polite"></p></form>' +
      '<ul class="ag-next">' + w.set.next.map(function (x) { return "<li>" + fill(x, { n: esc(firstName(p.name)) }) + "</li>"; }).join("") + "</ul>" +
      '<div class="ag-direct"><h3>' + w("planH2") + '</h3><div class="ag-direct-links">' + all.join("") + '<button type="button" class="ag-btn" data-ag-save>' + icon("save") + w("save") + "</button></div></div></div></section>";
  }

  /* ---- Selling, the record, the reviews, the person ------------------------------------------- */
  // Phase 2: sellers start the Value Guide from here, and the request goes to this agent.
  function sell(p, w, still) {
    var needs = p.needs || []; if (needs.length && needs.indexOf("sell") < 0) return "";
    var L = land(), towns = L ? (p.towns || []).filter(function (t) { return label(TOWNS, t) && L.bir(t); }).slice(0, 8) : [];
    var button = '<a class="ag-btn" data-ag-sell href="#/home?section=estimator&amp;agent=' + encodeURIComponent(p.slug || "") + '"' + (still ? ' tabindex="-1"' : "") + ">" + w("sellB") + "</a>";
    if (!towns.length) return '<section class="ag-band ag-sell" aria-labelledby="ag-sell-h"><div><h2 id="ag-sell-h">' + w("sellH1") + "</h2><p>" + w("sellP1") + "</p>" + button + "</div></section>";
    return '<section class="ag-band ag-sell ag-sell-land" aria-labelledby="ag-sell-h"><div data-ag-patch>' + L.patch(towns[0], label(TOWNS, towns[0])) + '</div><div><h2 id="ag-sell-h">' + (towns.length > 1 ? w("sellH") : w("sellH1")) + "</h2>" +
      '<div class="ag-chips-row" role="group" aria-label="' + w("works") + '">' + towns.map(function (t, i) { return '<button type="button" class="ag-pick" data-ag-bir="' + t + '" aria-pressed="' + (i === 0) + '">' + esc(label(TOWNS, t)) + "</button>"; }).join("") + "</div>" +
      '<div class="ag-fig" aria-live="polite"><b data-ag-birfig>' + money(L.bir(towns[0])) + "</b><p>" + w("sellP") + "</p></div>" + button + "</div></section>";
  }

  // Phase 3: counts from SEA ESTATES' closed deals, by side; rows only where the client agreed.
  function record(p, w) {
    var rec = p.record || {}, lang = w.lang;
    if (!(Number(rec.deals) > 0)) return "";
    var sideText = { buyer: w("buyer"), seller: w("seller"), both: w("both"), rental: w.set.rental[0] };
    var key = [["b", "asBuyer"], ["s", "asSeller"], ["x", "asBoth"], ["r", ""]], got = rec.months || [], chart = "";
    if (got.length) {
      // One dot a deal, one column a month, from the first month shown to this one.
      var idx = function (m) { return Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1; }, now = manilaDay().slice(0, 7), start = Math.min(idx(got[0][0]), idx(now) - 5), n = idx(now) - start + 1, cols = [];
      for (var i = 0; i < n; i++) cols.push(got.filter(function (g) { return idx(g[0]) === start + i; }).map(function (g) { return '<i class="ag-dot-' + g[1] + '"></i>'; }).join(""));
      var tally = key.map(function (k) { return [k[0], k[1] ? w(k[1]) : w.set.rental[1], got.filter(function (g) { return g[1] === k[0]; }).length]; }).filter(function (k) { return k[2]; });
      var from = Math.floor(start / 12) + "-" + ("0" + (start % 12 + 1)).slice(-2);
      chart = '<div class="ag-line" style="--n:' + n + '" role="img" aria-label="' + tally.map(function (k) { return esc(k[1]) + " " + k[2]; }).join(", ") + '">' + cols.map(function (c) { return "<div>" + c + "</div>"; }).join("") + "</div>" +
        '<div class="ag-axis"><span>' + month(from, lang) + "</span><span>" + month(now, lang) + '</span></div><div class="ag-key">' + tally.map(function (k) { return '<span><i class="ag-dot-' + k[0] + '"></i>' + esc(k[1]) + ", " + k[2] + "</span>"; }).join("") + "</div>";
    }
    var rows = rec.rows || [], list = rows.length ? '<h3 id="ag-record-cap">' + w("consent") + '</h3><ul class="ag-rows" aria-labelledby="ag-record-cap">' + rows.map(function (r) {
      var size = Number(r.lot_sqm) > 0 ? ", " + Number(r.lot_sqm).toLocaleString("en-PH") + w("sqm") : (Number(r.floor_sqm) > 0 ? ", " + Number(r.floor_sqm).toLocaleString("en-PH") + w("floorArea") : "");
      return "<li><span>" + esc(w.month(r.month)) + "</span><b>" + esc(typeText(r.type) + size) + "</b><span>" + esc(r.town || "") + "</span><span>" + esc(sideText[r.side] || "") + "</span><span>" + (Number(r.price) > 0 ? esc(money(r.price)) + (r.side === "rental" ? w("month") : "") : w("notShown")) + "</span></li>";
    }).join("") + "</ul>" : "";
    return '<section class="ag-band ag-record" id="ag-record" aria-labelledby="ag-record-h"><h2 id="ag-record-h">' + (chart ? w("recordH") : w("recordH1")) + "</h2><p>" + w("recordP", { x: w.n(rec.deals, "deal"), y: rec.window === "3y" ? w("in3") : w("since", { x: esc(w.month(rec.since)) }) }) + "</p>" + chart + list +
      '<p class="ag-muted">' + (rows.length ? w("others") : w("noneListed")) + "</p></section>";
  }

  // Phase 3: approved reviews from clients with a closed deal. No stars.
  function reviews(p, w) {
    var list = p.reviews || []; if (!list.length) return "";
    return '<section class="ag-band ag-reviews" id="ag-reviews" aria-labelledby="ag-reviews-h"><h2 id="ag-reviews-h">' + w("sayH") + '</h2><div class="ag-says">' + list.map(function (r, i) {
      return (i === 1 ? '<div class="ag-says-more">' : "") + '<figure class="ag-review"><blockquote>“' + esc(r.body) + "”</blockquote><figcaption><b>" + esc(r.label || w("client")) + "</b>" + [r.town, w.month(r.month)].filter(Boolean).map(function (x) { return ", " + esc(x); }).join("") + ". " + w("linked") + "</figcaption>" +
        (r.reply ? '<p class="ag-reply"><b>' + w("replied") + "</b> " + esc(r.reply) + "</p>" : "") + "</figure>" + (i && i === list.length - 1 ? "</div>" : "");
    }).join("") + '</div><p class="ag-muted">' + w("sayP") + "</p></section>";
  }

  function about(p, w) {
    var towns = labels(TOWNS, p.towns), bio = String(p.bio || "").trim(), photo = safeImage(p.cover) ? safeImage(p.photo) : "";
    if (!has(p, "about") || (!bio && !towns.length && !(p.needs || []).length)) return "";
    var facts = [["works", towns.join(", ")], ["helps", w.needs(p.needs).join(", ")], ["speaks", w.join(w.langs(p.languages))], ["viewingsAre", has(p, "video") ? w("videoToo") : ""]].filter(function (f) { return f[1]; });
    return '<section class="ag-band ag-about' + (photo ? " ag-about-photo" : "") + '" aria-labelledby="ag-about-h">' + (photo ? '<img src="' + esc(photo) + '" alt="' + w("photoOf", { x: esc(p.name) }) + '" loading="lazy">' : "") + '<div class="ag-about-text"><h2 id="ag-about-h">' + w("aboutH") + "</h2>" +
      (bio ? bio.split(/\n{2,}/).map(function (para) { return "<p" + (p.bio_lang === "fil" ? ' lang="fil"' : w.lang === "fil" ? ' lang="en"' : "") + ">" + esc(para).replace(/\n/g, "<br>") + "</p>"; }).join("") : "") + "</div>" +
      (facts.length ? "<dl>" + facts.map(function (f) { return "<div><dt>" + w(f[0]) + "</dt><dd>" + esc(f[1]) + "</dd></div>"; }).join("") + "</dl>" : "") + "</section>";
  }

  function footer(p, w) {
    var lic = p.licence, L = land(), b = p.role === "salesperson" && p.broker && p.broker.name ? p.broker : null;
    var line = (lic ? w("foot", { x: "<b>" + esc(p.name) + "</b>", y: esc(lic.no), z: esc(w.month(lic.valid_until)) }) : "<b>" + esc(p.name) + "</b>") + (b ? ", " + w("footBy", { x: "<b>" + esc(b.name) + "</b>" }) + (b.licence_no ? w("footNo", { x: esc(b.licence_no) }) : "") : "") + ".";
    return '<footer class="ag-footer"><p>' + line + (shownListings(p).some(isPre) ? " " + w("dhsud") : "") + '</p><p class="ag-warn">' + w("warn") + ' <a href="#/agents?check=1">' + w("check") + "</a></p>" +
      '<p class="ag-footer-links"><a href="#/privacy">Privacy notice</a><a href="#/home">SEA ESTATES</a><a href="#/search">' + w("allHomes") + "</a></p>" + (L ? "<small>" + L.CREDIT + ". Heights: Copernicus DEM.</small>" : "") + "</footer>";
  }

  /* The licence card, the size and shape of a real PRC card, and what our office did to check it. */
  function licenceCard(p, w) {
    var lic = p.licence, photo = safeImage(p.photo) || safeImage(p.cover), b = p.role === "salesperson" ? p.broker : null;
    return '<article class="ag-card" aria-label="' + w("card") + '">' + (lic ? '<div class="ag-card-strip">' + icon("check", 18) + "<span>" + w("cardStrip", { x: esc(w.day(lic.checked_on)) }) + "</span></div>" : '<div class="ag-card-strip ag-card-strip-pending"><span>' + w("cardNone") + "</span></div>") +
      '<div class="ag-card-body">' + (photo ? '<img class="ag-card-photo" src="' + esc(photo) + '" alt="" loading="lazy">' : '<div class="ag-card-photo ag-card-initials" aria-hidden="true">' + esc(initials(p.name)) + "</div>") +
      '<dl><div class="ag-card-wide"><dt>' + esc(w.role(p.role_label)) + '</dt><dd class="ag-card-name">' + esc(p.name) + "</dd></div>" +
      (lic ? "<div><dt>" + w("licNo") + "</dt><dd>" + esc(lic.no) + "</dd></div><div><dt>" + w("validUntil") + "</dt><dd>" + esc(w.month(lic.valid_until)) + "</dd></div>" : "") +
      (b && b.name ? '<div class="ag-card-wide"><dt>' + w("broker") + "</dt><dd>" + esc(b.name) + (b.licence_no ? w("footNo", { x: esc(b.licence_no) }) : "") + "</dd></div>" : "") + "</dl></div></article>";
  }
  function checks(p, w) {
    if (!p.licence) return "";
    var b = p.role === "salesperson" && p.broker && p.broker.confirmed && p.broker.name;
    var done = [w("checkLic", { x: esc(w.day(p.licence.checked_on)) })];
    if (p.verified_on) done.push(w("checkId", { x: esc(w.day(p.verified_on)) }));
    if (b) done.push(w("checkBroker", { x: esc(b) }));
    return '<dialog class="ag-checks" aria-labelledby="ag-checks-h"><div class="ag-checks-in"><div><h2 id="ag-checks-h">' + w("checksH") + '</h2><ul class="ag-how">' + done.map(function (x) { return "<li>" + icon("check", 20) + "<span>" + x + "</span></li>"; }).join("") + "</ul>" +
      '<button type="button" class="ag-btn" data-ag-pass-close>' + w("close") + "</button></div>" + licenceCard(p, w) + "</div></dialog>";
  }

  function html(p, opts) {
    if (opts && opts.preview && p && typeof document !== "undefined") font();
    opts = opts || {};
    if (!p) return "";
    var w = voice(p, opts.lang || currentLang()), still = !!opts.preview, accent = ACCENTS[p.accent] || ACCENTS.rust, c = p.contacts || {}, bar = [];
    if (c.call) bar.push('<a class="ag-btn" data-ag-tap="call" href="tel:' + esc(c.call) + '">' + w("call") + "</a>");
    if (c.viber) bar.push('<a class="ag-btn" data-ag-tap="viber" href="viber://chat?number=' + encodeURIComponent(c.viber) + '">Viber</a>');
    if (c.messenger) bar.push('<a class="ag-btn" data-ag-tap="messenger" href="https://m.me/' + esc(c.messenger) + '" target="_blank" rel="noopener">Messenger</a>');
    if (bar.length > 2) bar.splice(1, bar.length - 2); // three buttons fit a phone; the other ways are in "Contact"
    bar.push('<button type="button" class="ag-btn ag-btn-primary" data-ag-jump="ag-contact">' + w("book") + "</button>");
    return '<div class="sf-site ag' + (still ? " ag-still" : "") + '" lang="' + w.lang + '" style="--ag-accent:' + accent[0] + ";--ag-accent-hover:" + accent[1] + '"><div class="ag-in">' + head(p, w) +
      '<main id="ag-main">' + hero(p, w) + world(p, w, still) + grid(p, w, still) + plan(p, w, still) + sell(p, w, still) + record(p, w) + about(p, w) + reviews(p, w) + "</main>" + footer(p, w) + "</div>" +
      '<div class="ag-phonebar">' + bar.join("") + "</div>" + checks(p, w) + "</div>";
  }

  function vcard(p) {
    var c = p.contacts || {};
    var lines = ["BEGIN:VCARD", "VERSION:3.0", "FN:" + p.name, "ORG:SEA ESTATES", "TITLE:" + p.role_label];
    if (c.call) lines.push("TEL;TYPE=CELL:" + c.call);
    if (c.viber && c.viber !== c.call) lines.push("TEL;TYPE=CELL:" + c.viber);
    if (p.slug) lines.push("URL:" + pageUrl(p.slug));
    lines.push("END:VCARD");
    return lines.join("\r\n");
  }

  /* An agent page's shareable address. The site's Worker serves /agents/<slug> with the agent's
   * name and preview image for Facebook and Google, so links use that form. */
  var PATH_LINKS = true;
  function pageUrl(slug) {
    var base = location.origin + location.pathname.replace(/[^/]*$/, "");
    return base + (PATH_LINKS ? "agents/" : "#/agents/") + encodeURIComponent(slug || "");
  }

  function key() {
    try { return crypto.randomUUID(); } catch (e) { return "k-" + Date.now() + "-" + Math.random().toString(36).slice(2); }
  }

  function calm() { return !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches); }
  function small() { return window.innerWidth <= 760; }

  /* The camera over the land: the agent's towns first, then each listing as its card comes by. */
  function fly(root, p, w) {
    var L = land(), stage = root.querySelector("[data-ag-stage]"); if (!L || !stage) return;
    var towns = (p.towns || []).filter(function (t) { return label(TOWNS, t); }), spots = spotsOf(p), cur = "area", go = null, pressed = "";
    var all = towns.map(L.at).concat(spots.map(function (s) { return s.at; }));
    function area() {
      var xs = all.map(function (a) { return a[0]; }), ys = all.map(function (a) { return a[1]; }), x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
      var span = Math.max(x1 - x0, (y1 - y0) * 1.5), at = L.xz([(x0 + x1) / 2, (y0 + y1) / 2]);
      return small() ? Object.assign(at, { dist: Math.min(15, 4.6 + span / 95), az: .16, pol: 1, ox: 0, oy: -.05 }) : Object.assign(at, { dist: Math.min(8.8, 2.9 + span / 170), az: .2, pol: 1.08, ox: .02, oy: .1 });
    }
    function camera(v) {
      if (v === "area") return area();
      var at = L.xz(spots[v].at), az = [1.05, -1.2, .35][v];
      return small() ? Object.assign(at, { dist: 2.3, az: az, pol: 1.19, ox: 0, oy: -.27 }) : Object.assign(at, { dist: 1.65, az: az, pol: 1.2, ox: .17, oy: .05 });
    }
    function paint() {
      if (!go) { L.mark(stage, pressed); return; }
      go.towns(function (t) { return towns.indexOf(t.slug) < 0 ? {} : { full: 1, line: pressed === t.slug ? "#FFB27A" : "#ffffff", wide: pressed === t.slug ? 3.5 : 2, show: cur === "area" ? 1 : .55 }; }, cur === "area" ? .8 : .25);
    }
    function press(slug) { pressed = slug; root.querySelectorAll("[data-ag-town]").forEach(function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-ag-town") === slug ? "true" : "false"); }); }
    function show(v, ms) { cur = v; press(""); paint(); if (go) go.view(camera(v), String(v), ms); }
    function town(slug) { press(slug); paint(); if (go) go.view(Object.assign(area(), L.xz(L.at(slug)), { dist: small() ? 3.6 : 2.6 }), "area"); }
    root.addEventListener("click", function (e) { var b = e.target.closest && e.target.closest("[data-ag-town]"); if (b) town(b.getAttribute("data-ag-town")); });

    var watch = new IntersectionObserver(function (es) { es.forEach(function (e) { if (!e.isIntersecting) return; var v = e.target.getAttribute("data-ag-view"); v = v === "area" ? v : Number(v); if (v !== cur) show(v); }); }, { rootMargin: small() ? "-60% 0px -38% 0px" : "-48% 0px -48% 0px" });
    root.querySelectorAll(".ag-world [data-ag-view]").forEach(function (x) { watch.observe(x); });
    function flat() { L.flat(stage, { towns: towns, box: all.length ? L.box(all) : "" }); root.querySelector(".ag-world").classList.add("ag-world-flat"); paint(); }
    function start() {
      if (!stage.isConnected) return;
      L.open(stage, { reduced: calm(), small: small(), onPick: function (s) { if (cur === "area" && towns.indexOf(s) >= 0) town(s); } }).then(function (land3d) {
        go = land3d;
        go.pins(towns.map(function (t) { return { at: L.at(t), show: "area", cls: "name", html: "<span>" + esc(label(TOWNS, t)) + "</span>" }; }).concat(spots.map(function (s, i) {
          var img = safeImage(s.l.image); return { at: s.at, show: String(i), cls: "price", html: "<span>" + (img ? '<img src="' + esc(img) + '" alt="" width="46" height="46">' : "") + esc(priceText(s.l, w)) + "</span>" };
        })));
        go.jump(Object.assign(area(), { dist: area().dist * 1.9, az: -.25, pol: .62, ox: 0, oy: 0 }));
        go.show(); show(cur, 2600);
      }).catch(flat);
    }
    // The words and photos come first; the land loads when the visitor is about to reach it.
    var near = new IntersectionObserver(function (es) { if (es.some(function (e) { return e.isIntersecting; })) { near.disconnect(); start(); } }, { rootMargin: "120% 0px" });
    setTimeout(function () { near.observe(stage); }, 400);
    var wide = window.innerWidth, wait;
    window.addEventListener("resize", function again() { if (!stage.isConnected) { window.removeEventListener("resize", again); watch.disconnect(); near.disconnect(); return; } if (window.innerWidth === wide) return; wide = window.innerWidth; clearTimeout(wait); wait = setTimeout(function () { show(cur); }, 180); });
  }

  /* Pick a day and a time. For someone abroad the hour shows in both places. */
  function planner(root, p, w, carry) {
    var form = root.querySelector("[data-ag-form]"), state = (carry && carry.state) || { how: "visit", day: manilaDay(2), hour: 10 };
    if (!form) return null;
    var q = function (s) { return form.querySelector(s); }, press = function (attr, value) { form.querySelectorAll("[" + attr + "]").forEach(function (b) { b.setAttribute("aria-pressed", b.getAttribute(attr) === String(value) ? "true" : "false"); }); };
    try { var here = Intl.DateTimeFormat().resolvedOptions().timeZone; if (ZONES.some(function (z) { return z[0] === here; })) form.zone.value = here; } catch (e) { /* the list starts with the Philippines */ }
    function chosenDay() { return state.day === "other" ? form.other_day.value : state.day; }
    function when() { var d = chosenDay(); return d ? dayText(d, w) + ", " + hourText(state.hour) : ""; }
    function draw() {
      var ask = state.how === "ask"; q("[data-ag-when]").hidden = ask; root.querySelector(".ag-next").hidden = ask; q("[data-ag-other]").hidden = state.day !== "other";
      press("data-ag-how", state.how); press("data-ag-day", state.day);
      if (!ask) { if (HOURS[state.how].indexOf(state.hour) < 0) state.hour = 10; q("[data-ag-hours]").innerHTML = hourButtons(state.how, state.hour); }
      q("[data-ag-sum]").textContent = ask ? "" : when(); q(".ag-send").textContent = ask ? w("sendAsk", { n: firstName(p.name) }) : w("send");
      var d = chosenDay(), there = "";
      if (!ask && d && form.zone.value !== "Asia/Manila") {
        var at = new Date(d + "T" + ("0" + state.hour).slice(-2) + ":00:00+08:00"), say = function (z) { return new Intl.DateTimeFormat("en-GB", { timeZone: z, weekday: "long", hour: "numeric", minute: "2-digit", hour12: true }).formatToParts(at).reduce(function (o, x) { o[x.type] = x.value; return o; }, {}); };
        try { var a = say(form.zone.value), b = say("Asia/Manila"); if (a.hour + a.minute + a.dayPeriod !== b.hour + b.minute + b.dayPeriod) there = w("there", { x: LONG[w.lang][LONG.en.indexOf(a.weekday)] + ", " + a.hour + (a.minute === "00" ? "" : ":" + a.minute) + " " + String(a.dayPeriod || "").toUpperCase() }); } catch (e) { /* an old browser without this zone */ }
      }
      q("[data-ag-there]").textContent = there;
    }
    function about(id, title, img) {
      form.listing_id.value = id || ""; var line = q("[data-ag-about]"); line.hidden = !id; line.querySelector("b").textContent = title || "";
      var pic = root.querySelector("[data-ag-plan-photo]"); if (pic && img) pic.src = img;
    }
    form.addEventListener("click", function (e) {
      var b = e.target.closest("[data-ag-how],[data-ag-day],[data-ag-hour],[data-ag-about-off]"); if (!b) return;
      if (b.hasAttribute("data-ag-about-off")) { about("", ""); form.full_name.focus({ preventScroll: true }); return; }
      if (b.hasAttribute("data-ag-how")) { state.how = b.getAttribute("data-ag-how"); if (state.how === "ask") q(".ag-more").open = true; }
      else if (b.hasAttribute("data-ag-day")) state.day = b.getAttribute("data-ag-day");
      else state.hour = Number(b.getAttribute("data-ag-hour"));
      var hour = b.hasAttribute("data-ag-hour"); draw(); if (hour) q('[data-ag-hour="' + state.hour + '"]').focus({ preventScroll: true });
      if (state.day === "other" && b.hasAttribute("data-ag-day")) form.other_day.focus({ preventScroll: true });
    });
    form.addEventListener("change", function (e) { if (e.target.name === "zone" || e.target.name === "other_day") draw(); });
    if (carry) { // the other language was chosen: everything filled in so far stays
      Object.keys(carry.typed).forEach(function (n) { form[n].value = carry.typed[n]; }); form.consent.checked = carry.agreed; q(".ag-more").open = carry.more;
      about(carry.about[0], carry.about[1], carry.about[2]);
    }
    draw();
    return { form: form, about: about, state: state, when: when, day: chosenDay, zone: function () { var z = form.zone.value; return z === "Asia/Manila" ? "" : label(ZONES, z); } };
  }

  // Behaviour for a drawn page. api: { tap(slug, kind), inquire(slug, body, key) }; none in the preview.
  function bind(root, p, api, carry) {
    if (!root || !p) return;
    var preview = !api, w = voice(p, root.getAttribute("lang") === "fil" ? "fil" : "en"), plans = planner(root, p, w, carry);
    if (!preview) fly(root, p, w);
    // A photo that does not load never leaves a hole: the land of the town, or the words alone, take its place.
    root.addEventListener("error", function (e) {
      var img = e.target; if (!img || img.tagName !== "IMG") return; var L = land(), town = (p.towns || []).filter(function (t) { return label(TOWNS, t); })[0];
      if (img.classList.contains("ag-hero-view") && L && img.src.indexOf("assets/land/") < 0) { img.src = L.still(town); img.alt = ""; img.closest(".ag-hero").className = "ag-hero ag-hero-land ag-hero-bare"; }
      else if (img.hasAttribute("data-ag-plan-photo") && L && img.src.indexOf("assets/land/") < 0) img.src = L.still(town);
      else img.remove();
    }, true);
    function scrollTo(el) { el.scrollIntoView({ behavior: calm() ? "auto" : "smooth", block: "start" }); }
    function tap(kind) { if (api && p.slug) api.tap(p.slug, kind).catch(function () {}); }
    function toast(text) { var old = root.querySelector(".ag-toast"); if (old) old.remove(); var t = document.createElement("p"); t.className = "ag-toast"; t.setAttribute("role", "status"); t.textContent = text; root.appendChild(t); setTimeout(function () { t.remove(); }, 3600); }
    function speak(lang) {
      var X = window.ESREALTY_SF_EXTRAS; if (preview || lang === w.lang) return; if (X && X.setLang) X.setLang(lang);
      // The page is drawn again in the other language: what was chosen or typed and the place on the page stay.
      var f = root.querySelector("[data-ag-form]"), y = window.scrollY, box = document.createElement("div"), keep = null, pic = root.querySelector("[data-ag-plan-photo]");
      if (f && plans) {
        keep = { state: plans.state, typed: {}, agreed: f.consent.checked, more: f.querySelector(".ag-more").open, about: [f.listing_id.value, f.querySelector("[data-ag-about] b").textContent, pic && f.listing_id.value ? pic.getAttribute("src") : ""] };
        ["full_name", "phone", "email", "message", "other_day", "zone"].forEach(function (n) { keep.typed[n] = f[n].value; });
      }
      box.innerHTML = html(p, { lang: lang }); var next = box.firstElementChild; root.replaceWith(next); bind(next, p, api, keep);
      window.scrollTo(0, y); var b = next.querySelector('[data-ag-lang="' + lang + '"]'); if (b) b.focus({ preventScroll: true });
    }
    function share() {
      if (preview) return; var url = pageUrl(p.slug);
      if (navigator.share) { navigator.share({ title: p.name + ", " + p.role_label, url: url }).catch(function () {}); return; }
      (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(function () { toast(w("copied")); }).catch(function () { toast(w("notCopied")); });
    }
    var dialog = root.querySelector(".ag-checks");
    if (dialog) dialog.addEventListener("click", function (e) { if (e.target === dialog) dialog.close(); });
    root.addEventListener("click", function (e) {
      var t = e.target.closest ? e.target.closest("[data-ag-jump],[data-ag-filter],[data-ag-ask],[data-ag-save],[data-ag-tap],[data-ag-sell],[data-ag-lang],[data-ag-share],[data-ag-pass],[data-ag-pass-close],[data-ag-bir]") : null;
      if (!t || !root.contains(t)) return;
      if (t.hasAttribute("data-ag-sell")) {
        if (preview) { e.preventDefault(); return; }
        // The Value Guide names the agent while the visitor stays in it.
        if (window.ESREALTY_EST && window.ESREALTY_EST.setAgent) window.ESREALTY_EST.setAgent({ slug: p.slug, name: p.name });
        return;
      }
      if (t.hasAttribute("data-ag-jump")) {
        var spot = root.querySelector("#" + t.getAttribute("data-ag-jump")); if (spot) scrollTo(spot);
      } else if (t.hasAttribute("data-ag-lang")) speak(t.getAttribute("data-ag-lang"));
      else if (t.hasAttribute("data-ag-share")) share();
      else if (t.hasAttribute("data-ag-pass")) { if (dialog && !preview) dialog.showModal(); }
      else if (t.hasAttribute("data-ag-pass-close")) dialog.close();
      else if (t.hasAttribute("data-ag-bir")) {
        var slug = t.getAttribute("data-ag-bir"), L = land();
        root.querySelectorAll("[data-ag-bir]").forEach(function (b) { b.setAttribute("aria-pressed", b === t ? "true" : "false"); });
        root.querySelector("[data-ag-patch]").innerHTML = L.patch(slug, label(TOWNS, slug)); root.querySelector("[data-ag-birfig]").textContent = money(L.bir(slug));
      } else if (t.hasAttribute("data-ag-filter")) {
        var pick = t.getAttribute("data-ag-filter"), shown = 0;
        root.querySelectorAll("[data-ag-filter]").forEach(function (b) { b.setAttribute("aria-pressed", b === t ? "true" : "false"); });
        root.querySelectorAll(".ag-card-home").forEach(function (card) { var on = pick === "all" || card.getAttribute("data-ag-kinds").split(" ").indexOf(pick) >= 0; card.hidden = !on; if (on) shown++; });
        var none = root.querySelector("[data-ag-none]"); if (none) none.hidden = shown > 0;
      } else if (t.hasAttribute("data-ag-ask")) {
        if (plans) {
          var id = t.getAttribute("data-ag-ask"), l = (p.listings || []).filter(function (x) { return String(x.id) === id; })[0] || {};
          plans.about(id, t.getAttribute("data-ag-ask-title") || typeText(l.property_type), safeImage(l.image)); scrollTo(root.querySelector("#ag-contact"));
        }
      } else if (t.hasAttribute("data-ag-save")) {
        if (preview) return;
        var blob = new Blob([vcard(p)], { type: "text/vcard" }), a = document.createElement("a");
        a.href = URL.createObjectURL(blob); a.download = (p.slug || "agent") + ".vcf";
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000); tap("save");
      } else if (t.hasAttribute("data-ag-tap")) { if (preview) { e.preventDefault(); return; } tap(t.getAttribute("data-ag-tap")); }
    });

    if (!plans) return;
    var form = plans.form, sendKey = key();
    function fieldError(input, msg) {
      var box = input.closest(".ag-field") || input.closest(".ag-consent"), old = box.querySelector(".ag-error"); if (old) old.remove();
      input.removeAttribute("aria-invalid");
      var described = (input.getAttribute("aria-describedby") || "").split(" ").filter(function (x) { return x && x.indexOf("ag-err-") !== 0; });
      if (msg) {
        input.setAttribute("aria-invalid", "true"); var id = "ag-err-" + input.name; described.push(id);
        box.insertAdjacentHTML("beforeend", '<span class="ag-error" id="' + id + '">' + esc(msg) + "</span>");
      }
      if (described.length) input.setAttribute("aria-describedby", described.join(" ")); else input.removeAttribute("aria-describedby");
      return msg ? 1 : 0;
    }
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var status = form.querySelector(".ag-status"), ask = plans.state.how === "ask";
      if (preview) { status.textContent = w("preview"); return; }
      var name = form.full_name.value.trim(), phone = form.phone.value.trim(), email = form.email.value.trim(), message = form.message.value.trim(), digits = phone.replace(/\D/g, ""), date = plans.day(), errors = 0;
      errors += fieldError(form.other_day, !ask && plans.state.day === "other" && !(date >= manilaDay(1) && date <= manilaDay(90)) ? w("eDate") : "");
      errors += fieldError(form.full_name, name ? "" : w("eName"));
      errors += fieldError(form.phone, digits.length < 7 || /^(\d)\1+$/.test(digits) ? w("ePhone") : "");
      errors += fieldError(form.message, ask && !message && !form.listing_id.value ? w("eMessage") : "");
      errors += fieldError(form.email, email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) ? w("eEmail") : "");
      errors += fieldError(form.consent, form.consent.checked ? "" : w("eAgree"));
      if (form.querySelector(".ag-more [aria-invalid=true]")) form.querySelector(".ag-more").open = true;
      if (errors) { status.textContent = errors === 1 ? w("e1") : w("eMany", { x: errors }); (form.querySelector("[aria-invalid=true]") || form).focus(); return; }
      var button = form.querySelector(".ag-send"), text = button.textContent, asked = ask ? "" : plans.when(), video = plans.state.how === "video";
      button.disabled = true; button.textContent = w("sending"); status.textContent = "";
      api.inquire(p.slug, {
        full_name: name, phone: phone, email: email, want: ask ? "question" : "viewing", message: message,
        listing_id: form.listing_id.value, website: form.website.value, consent: true, section: form.listing_id.value ? "listing" : "contact",
        viewing: ask ? undefined : { date: date, time: ("0" + plans.state.hour).slice(-2) + ":00", place: plans.zone(), video: video }
      }, sendKey).then(function (got) {
        // Whoever handles the listing answers it, so the visitor knows who will call.
        var who = (got && got.answered_by) || p.name, own = who === p.name, first = esc(own ? firstName(p.name) : who);
        form.outerHTML = '<div class="ag-sent" role="status" tabindex="-1"><h3>' + w("sentTo", { x: first }) + "</h3>" + (own ? "" : "<p>" + w("handles", { x: esc(who) }) + "</p>") +
          (asked ? "<p>" + w("sentAsked", { x: "<b>" + esc(asked) + "</b>" }) + (video ? " " + w("sentVideo") : "") + "</p>" : "") +
          "<p>" + w("sentWill", { x: first, y: own && p.reply && !/more than a day/.test(p.reply) ? w("usually", { x: esc(w.reply(p.reply)) }) : "" }) + "</p>" +
          (got && got.ref ? '<p class="ag-ref">' + w("ref", { x: "<b>" + esc(got.ref) + "</b>" }) + "</p>" : "") + "</div>";
        // What happens next is about a viewing with this agent; it goes when somebody else answers or no time was asked.
        root.querySelectorAll(".ag-plan-in > p" + (own && asked ? "" : ", .ag-next")).forEach(function (x) { x.remove(); });
        var sent = root.querySelector(".ag-sent"); if (sent) { sent.focus({ preventScroll: true }); sent.scrollIntoView({ behavior: calm() ? "auto" : "smooth", block: "center" }); }
      }).catch(function (err) {
        button.disabled = false; button.textContent = text;
        status.textContent = err && err.status === 429 ? w("many") : (err && err.status === 400 && err.message ? err.message.charAt(0).toUpperCase() + err.message.slice(1) + "." : w("failed"));
      });
    });
  }

  /* Headlines are set in Mona Sans once it is here (Inter until then). */
  var fontReady;
  function font() {
    if (!fontReady) fontReady = new Promise(function (done) {
      var link = document.createElement("link"); link.id = "sf-agent-font"; link.rel = "stylesheet";
      link.href = "https://fonts.googleapis.com/css2?family=Mona+Sans:wdth,wght@75..125,400..700&display=swap";
      link.onload = link.onerror = done; setTimeout(done, 4000); document.head.appendChild(link);
    });
    return fontReady;
  }

  window.SEA_AGENT_PAGE = { font: font, html: html, bind: bind, TOWNS: TOWNS, NEEDS: NEEDS, LANGUAGES: LANGUAGES, ACCENTS: ACCENTS, WORDS: WORDS, phoneText: phoneText,
    labels: labels, day: day, month: month, initials: initials, firstName: firstName, icon: icon, joinWords: joinWords, pageUrl: pageUrl };
})();
