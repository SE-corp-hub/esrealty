/* Agent websites: the agent directory (#/agents), check-an-agent and a client's review form
 * (#/review/<token>). Drawn and wired like js/agent_page.js: html() gives the markup, bind() attaches
 * the page's own handlers to its root, so the storefront keeps one line per route. Every published agent
 * is loaded once; the land (js/agent_land.js), the boxes and the list then answer at once. Look: css/agents.css.
 *
 *   SEA_AGENT_DIRECTORY.use(api)                    the storefront's helpers (once, at start)
 *   SEA_AGENT_DIRECTORY.directoryHtml(view, params)  the directory; view is the storefront's loading state
 *   SEA_AGENT_DIRECTORY.reviewHtml(view, token)      the review form, or why the link does not work
 *   SEA_AGENT_DIRECTORY.bind(root)                   the land, filters, chips, Show more, retry, Viber, check, review
 *   SEA_AGENT_DIRECTORY.reset()                      a fresh load: first page of cards, review not sent
 *
 * api: { API, esc, safeImage, telHref, officePhone(), go(path), params(), setParams(query), rerender(), reload(), checkFields(form) }
 */
(function () {
  "use strict";

  var api = {};
  function esc(s) { return api.esc(s); }

  /* ---- Find an agent -----------------------------------------------------------------------
   * Published agents whose licence check holds. Measured reply time comes first (the server's order);
   * "Most deals" and "Most listings" re-sort here. A number with no record behind it is left out,
   * never shown as a zero. Nobody pays for a place. */
  var PAGE = 12;
  var showCount = PAGE, agents = [], land = null, hot = "", pick = { town: "", need: "", language: "", name: "", sort: "" };
  var SORTS = [["", "fast"], ["deals", "mostDeals"], ["listings", "mostListings"]];
  var WORDS = {
    en: {
      title: "Find an agent you can check", tap: "Tap a town to meet the agents who work there.", town: "Town", allTowns: "All of Batangas", need: "I need help with", any: "Anything", name: "Agent’s name", type: "Type a name", language: "Speaks", anyLang: "Any language", first: "First in the list",
      fast: "Fastest reply", mostDeals: "Most deals", mostListings: "Most listings", show: "Show {x}", none: "No match yet", agent: ["agent", "agents"], in: " in {t}", work: ["agent works in {t}.", "agents work in {t}."], tapFace: "Tap a face to read about them.", below: "Read about them below.", nobody: "Nobody works in {t} yet. Try the next town.",
      finding: "Finding agents…", failed: "Could not load agents.", again: "try again", checkNet: "Check your connection and {x}.", noMatch: "No agent matches these filters yet. Remove a filter or try a nearby town.", empty: "No agent page is open yet. Tell our team what you need and we will match you with an agent.", remove: "Remove filter: ", more: "Show {x} more agents", mapLabel: "Real land of Batangas. Choose a town here or in the box below.",
      checked: "Licence checked", verified: "Verified: ID and phone checked", replies: "Usually replies {x}", isNew: "New on SEA ESTATES", others: " and {x} more", website: "View website", viber: "message {x}", deal: ["deal", "deals"], since: "since {x}", in3: "in 3 years", listing: ["listing", "listings"], review: ["review", "reviews"],
      fallback: "Not finding the right person? Try a nearby town, or tell our team what you need and we will match you with an agent.", ask: "Ask our team",
      checkH: "Did someone say they work with us?", checkP: "Got a call or a Facebook message? Look them up before you pay anything.", checkLabel: "PRC licence number or phone number", checkHelp: "For example 0012345, or the number that contacted you.", check: "Check", checking: "Checking…", warn: "SEA ESTATES never asks you to pay into a personal account.", prc: "You can also check any licence on the PRC website.",
      short: "Enter a licence number or a full phone number.", miss: "No published agent matches. Call our office{x} before paying anything.", on: " on {x}", busy: "Too many checks from this connection. Try again in an hour, or call our office{x}.", noCheck: "Could not check right now. Call our office{x} before paying anything.",
      hit: "This matches a published SEA ESTATES agent. If they contacted you, check that the number is on {x}.", theirPage: "their page", ours: "Licence checked by SEA ESTATES", licNo: "Licence no.", verifiedOn: "Verified on {x}",
      howH: "How we check an agent", how1: "<b>Licence checked</b> against the PRC record before the page goes live: every agent.", how2: "<b>Verified:</b> government ID seen and phone confirmed by our office, shown when done.", how3: "<b>No agent pays to be here.</b> A measured reply time comes first, then the newest pages. When a licence ends, the page comes down until it is renewed.", how4: "Deal counts come from our own records, and reviews only from clients with a closed deal.",
      joinH: "Licensed agent?", joinP: "Get your own website and appear here, free.", join: "Join as an agent"
    },
    fil: {
      title: "Humanap ng ahenteng masusuri mo", tap: "Pindutin ang bayan para makilala ang mga ahente doon.", town: "Bayan", allTowns: "Buong Batangas", need: "Kailangan ko ng tulong sa", any: "Kahit ano", name: "Pangalan ng ahente", type: "I-type ang pangalan", language: "Nagsasalita ng", anyLang: "Kahit anong wika", first: "Una sa listahan",
      fast: "Pinakamabilis sumagot", mostDeals: "Pinakamaraming bentahan", mostListings: "Pinakamaraming listing", show: "Ipakita ang {x}", none: "Wala pang tugma", agent: ["ahente", "ahente"], in: " sa {t}", work: ["ahente ang nagtatrabaho sa {t}.", "ahente ang nagtatrabaho sa {t}."], tapFace: "Pindutin ang mukha para makilala siya.", below: "Basahin ang tungkol sa kanila sa ibaba.", nobody: "Wala pang nagtatrabaho sa {t}. Subukan ang katabing bayan.",
      finding: "Hinahanap ang mga ahente…", failed: "Hindi makuha ang mga ahente.", again: "subukan ulit", checkNet: "Tingnan ang koneksyon at {x}.", noMatch: "Wala pang ahenteng tugma. Mag-alis ng filter o subukan ang katabing bayan.", empty: "Wala pang bukas na pahina ng ahente. Sabihin sa aming team ang kailangan mo at hahanapan ka namin ng ahente.", remove: "Alisin ang filter: ", more: "Magpakita pa ng {x} ahente", mapLabel: "Totoong lupa ng Batangas. Pumili ng bayan dito o sa kahon sa ibaba.",
      checked: "Sinuri ang lisensya", verified: "Beripikado: sinuri ang ID at telepono", replies: "Karaniwang sumasagot {x}", isNew: "Bago sa SEA ESTATES", others: " at {x} pa", website: "Tingnan ang website", viber: "i-message si {x}", deal: ["bentahan", "bentahan"], since: "mula {x}", in3: "sa 3 taon", listing: ["listing", "listing"], review: ["review", "review"],
      fallback: "Hindi mo makita ang tamang tao? Subukan ang katabing bayan, o sabihin sa aming team ang kailangan mo at hahanapan ka namin ng ahente.", ask: "Magtanong sa team",
      checkH: "May nagsabi bang ahente namin siya?", checkP: "May tumawag o nag-message sa Facebook? Hanapin muna siya bago ka magbayad.", checkLabel: "Blg. ng PRC licence o numero ng telepono", checkHelp: "Halimbawa 0012345, o ang numerong kumontak sa iyo.", check: "Suriin", checking: "Sinusuri…", warn: "Hindi kailanman hihingi ang SEA ESTATES ng bayad sa personal na account.", prc: "Puwede mo ring suriin ang lisensya sa website ng PRC.",
      short: "Ilagay ang blg. ng lisensya o buong numero ng telepono.", miss: "Walang tugmang ahente. Tawagan ang opisina namin{x} bago magbayad.", on: " sa {x}", busy: "Maraming pagsuri mula sa koneksyong ito. Subukan ulit pagkalipas ng isang oras, o tawagan ang opisina{x}.", noCheck: "Hindi masuri ngayon. Tawagan ang opisina namin{x} bago magbayad.",
      hit: "Tugma ito sa isang ahente ng SEA ESTATES. Kung kinontak ka niya, tingnan kung ang numero ay nasa {x}.", theirPage: "pahina niya", ours: "Sinuri ng SEA ESTATES ang lisensya", licNo: "Blg. ng lisensya", verifiedOn: "Beripikado noong {x}",
      howH: "Paano namin sinusuri ang ahente", how1: "<b>Sinuri ang lisensya</b> sa talaan ng PRC bago mailathala ang pahina: lahat ng ahente.", how2: "<b>Beripikado:</b> nakita ang government ID at nakumpirma ang telepono, ipinapakita kapag tapos na.", how3: "<b>Walang ahenteng nagbabayad para mapunta rito.</b> Una ang may nasukat na bilis ng sagot, saka ang mga bagong pahina. Kapag natapos ang lisensya, tinatanggal ang pahina hanggang ma-renew.", how4: "Galing sa aming talaan ang bilang ng bentahan, at ang mga review ay sa mga kliyenteng may natapos na bentahan lang.",
      joinH: "Lisensyadong ahente?", joinP: "Magkaroon ng sariling website at lumabas dito, libre.", join: "Sumali bilang ahente"
    }
  };
  var FIL = { buy: "Pagbili ng bahay", sell: "Pagbenta ng property", rent: "Pag-upa", lots: "Lote at bukid", commercial: "Commercial property", preselling: "Mga pre-selling na proyekto", overseas: "Mga bumibiling nasa abroad", chinese: "Tsino", korean: "Koreano", japanese: "Hapon" };
  var FIL_REPLY = { "within 30 minutes": "sa loob ng 30 minuto", "within an hour": "sa loob ng isang oras", "within 4 hours": "sa loob ng 4 na oras", "within a day": "sa loob ng isang araw", "in more than a day": "pagkalipas ng mahigit isang araw" };

  function fil() { var X = window.ESREALTY_SF_EXTRAS; return !!(X && X.lang && X.lang() === "fil"); }
  function w(key, bag) { return String(WORDS[fil() ? "fil" : "en"][key]).replace(/\{(\w+)\}/g, function (m, k) { return bag && bag[k] != null ? bag[k] : m; }); }
  function many(n, key, bag) { var set = WORDS[fil() ? "fil" : "en"][key][Number(n) === 1 ? 0 : 1]; return Number(n) + " " + set.replace("{t}", (bag || {}).t || ""); }
  function lists() {
    var P = window.SEA_AGENT_PAGE, put = function (list) { return fil() ? list.map(function (x) { return [x[0], FIL[x[0]] || x[1]]; }) : list; };
    return { town: P.TOWNS, need: put(P.NEEDS), language: put(P.LANGUAGES) };
  }
  function townName(slug) { return window.SEA_AGENT_PAGE.labels(window.SEA_AGENT_PAGE.TOWNS, [slug])[0] || ""; }
  function L() { return window.SEA_AGENT_LAND || null; }
  function small() { return window.innerWidth <= 760; }
  function calm() { return !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches); }
  function plain(s) { return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); }

  function options(list, picked, any) {
    return '<option value="">' + esc(any) + "</option>" + list.map(function (x) { return '<option value="' + esc(x[0]) + '"' + (x[0] === picked ? " selected" : "") + ">" + esc(x[1]) + "</option>"; }).join("");
  }
  function fits(a, but) {
    return (but === "town" || !pick.town || (a.towns || []).indexOf(pick.town) >= 0) && (!pick.need || (a.needs || []).indexOf(pick.need) >= 0) && (!pick.language || (a.languages || []).indexOf(pick.language) >= 0) &&
      (!pick.name || plain(pick.name).split(/\s+/).every(function (part) { return plain(a.name).indexOf(part) >= 0; }));
  }
  function inTown(slug) { return agents.filter(function (a) { return (a.towns || []).indexOf(slug) >= 0 && fits(a, "town"); }); }
  function found() {
    var got = agents.filter(function (a) { return fits(a); });
    if (pick.sort === "deals") got.sort(function (a, b) { return (Number(b.deals) || 0) - (Number(a.deals) || 0); });
    if (pick.sort === "listings") got.sort(function (a, b) { return (Number(b.listing_count) || 0) - (Number(a.listing_count) || 0); });
    return got;
  }

  function face(a) {
    var P = window.SEA_AGENT_PAGE, photo = api.safeImage(a.photo), land3d = L();
    if (photo) return '<img src="' + esc(photo) + '" alt="" width="480" height="552" loading="lazy">';
    // No photo yet: their town from the air, with their initials.
    return '<span class="agd-initials"' + (land3d ? ' style="background-image:url(' + land3d.still((a.towns || [])[0]) + ')"' : "") + "><b>" + esc(P.initials(a.name)) + "</b></span>";
  }
  function card(a) {
    var P = window.SEA_AGENT_PAGE, lang = fil() ? "fil" : "en", towns = P.labels(P.TOWNS, (a.towns || []).slice().sort(function (x, y) { return (y === pick.town) - (x === pick.town); })), href = "#/agents/" + encodeURIComponent(a.slug), nums = [];
    if (Number(a.deals) > 0) nums.push(many(a.deals, "deal") + " " + (a.deals_window === "3y" ? w("in3") : w("since", { x: esc(P.month(a.deals_since, lang)) })));
    if (Number(a.listing_count) > 0) nums.push(many(a.listing_count, "listing"));
    if (Number(a.review_count) > 0) nums.push(many(a.review_count, "review"));
    return '<li class="agd-card" data-agd-agent="' + esc(a.slug) + '"><a class="agd-photo" href="' + href + '" tabindex="-1" aria-hidden="true">' + face(a) + '<span class="agd-ok">' + P.icon("check") + w("checked") + (a.licence_checked_on ? " " + esc(P.day(a.licence_checked_on, fil() ? "fil" : "en")) : "") + "</span></a>" +
      '<h3><a href="' + href + '">' + esc(a.name) + "</a></h3><p>" + esc(a.role_label) + (towns.length ? w("in", { t: esc(P.joinWords(towns.slice(0, 2), towns.length > 2 ? ", " : fil() ? " at " : "")) }) + (towns.length > 2 ? w("others", { x: towns.length - 2 }) : "") : "") + "</p>" +
      (a.verified_on ? '<p class="agd-ver">' + P.icon("shield") + w("verified") + "</p>" : "") +
      '<p class="agd-fast">' + (a.reply ? w("replies", { x: esc((fil() && FIL_REPLY[a.reply]) || a.reply) }) : w("isNew")) + "</p>" + (nums.length ? '<p class="agd-nums">' + nums.join(", ") + "</p>" : "") +
      '<div class="agd-acts"><a class="agd-btn agd-btn-small agd-go" href="' + href + '">' + w("website") + '<span class="sr-only">: ' + esc(a.name) + "</span></a>" +
      (a.viber ? '<a class="agd-btn agd-btn-small" href="viber://chat?number=' + encodeURIComponent(a.viber) + '" data-agd-viber="' + esc(a.slug) + '">Viber<span class="sr-only">: ' + w("viber", { x: esc(a.name) }) + "</span></a>" : "") + "</div></li>";
  }

  /* The parts that change with every choice. */
  function parts(view) {
    var got = found(), t = townName(pick.town), more = got.length - showCount, out = {};
    out.status = view.loading ? w("finding") : view.error ? w("failed") : many(got.length, "agent") + w("in", { t: esc(t || "Batangas") });
    out.tell = view.loading || !agents.length || !t ? w("tap") : got.length ? many(got.length, "work", { t: esc(t) }) + " " + (land ? w("tapFace") : w("below")) : w("nobody", { t: esc(t) });
    out.button = got.length || view.loading ? w("show", { x: view.loading ? WORDS[fil() ? "fil" : "en"].agent[1] : many(got.length, "agent") }) : w("none");
    out.chips = [["town", t], ["need", label("need")], ["language", label("language")], ["name", pick.name]].filter(function (c) { return c[1]; }).map(function (c) {
      return '<button type="button" class="agd-chip" data-agd-remove="' + c[0] + '"><span class="sr-only">' + w("remove") + "</span>" + esc(c[1]) + window.SEA_AGENT_PAGE.icon("close") + "</button>";
    }).join("");
    out.list = view.loading ? '<li class="agd-empty" aria-busy="true">' + w("finding") + "</li>"
      : view.error ? '<li class="agd-empty">' + w("failed") + " " + w("checkNet", { x: '<button type="button" class="agd-link" data-agd-retry>' + w("again") + "</button>" }) + "</li>"
      : got.length ? got.slice(0, showCount).map(card).join("") : '<li class="agd-empty">' + (agents.length ? w("noMatch") : w("empty")) + "</li>";
    out.more = more > 0 && !view.loading ? '<button type="button" class="agd-btn agd-more" data-agd-more>' + w("more", { x: Math.min(PAGE, more) }) + "</button>" : "";
    return out;
  }
  function label(name) { var l = lists()[name], v = pick[name]; for (var i = 0; i < l.length; i++) if (l[i][0] === v) return l[i][1]; return ""; }

  function directoryHtml(view, params) {
    var P = window.SEA_AGENT_PAGE, map = L(); if (!P) return '<section class="sf-section"><p>Loading…</p></section>';
    agents = view.result && Array.isArray(view.result.data) ? view.result.data : [];
    ["town", "need", "language", "sort", "name"].forEach(function (k) { pick[k] = String(params.get(k) || "").slice(0, 60); });
    if (!townName(pick.town)) pick.town = "";
    ["need", "language"].forEach(function (k) { if (!label(k)) pick[k] = ""; });
    var x = parts(view), l = lists();
    return '<div class="agd"' + (fil() ? ' lang="fil"' : "") + '><div class="agd-page"><section class="agd-find"><div class="agd-stage" data-agd-stage role="group" aria-label="' + w("mapLabel") + '"' + (map ? ' style="background-image:url(' + map.still("batangas") + ')"' : "") + ">" + (map ? '<p class="agd-credit">' + map.CREDIT + "</p>" : "") + "</div>" +
      '<div class="agd-top"><h1>' + w("title") + '</h1><p data-agd-tell aria-live="polite">' + x.tell + "</p></div>" +
      '<form class="agd-filters" data-agd-filters aria-label="' + w("title") + '"><label><span>' + w("town") + '</span><select name="town">' + options(l.town, pick.town, w("allTowns")) + "</select></label>" +
      "<label><span>" + w("need") + '</span><select name="need">' + options(l.need, pick.need, w("any")) + "</select></label>" +
      "<label><span>" + w("name") + '</span><input name="name" autocomplete="off" maxlength="60" placeholder="' + w("type") + '" value="' + esc(pick.name) + '"></label>' +
      '<button type="submit" class="agd-btn agd-btn-primary" data-agd-show>' + x.button + "</button></form></section>" +
      '<section class="agd-band agd-people" id="agd-people" aria-labelledby="agd-count"><div class="agd-count"><h2 class="agd-status" id="agd-count" role="status">' + x.status + '</h2><div class="agd-chips" data-agd-chips>' + x.chips + "</div>" +
      '<label>' + w("language") + '<select name="language" data-agd-pick>' + options(l.language, pick.language, w("anyLang")) + "</select></label><label>" + w("first") + '<select name="sort" data-agd-pick>' + SORTS.map(function (s) { return '<option value="' + s[0] + '"' + (s[0] === pick.sort ? " selected" : "") + ">" + w(s[1]) + "</option>"; }).join("") + "</select></label></div>" +
      '<ul class="agd-list" data-agd-list>' + x.list + '</ul><div data-agd-moreslot>' + x.more + "</div>" +
      '<div class="agd-fallback"><p>' + w("fallback") + '</p><a class="agd-btn" href="#/property-value?service=broker&amp;go=form">' + w("ask") + "</a></div></section>" +
      '<section class="agd-band agd-check" id="agd-check" aria-labelledby="agd-check-h"><div><h2 id="agd-check-h">' + w("checkH") + "</h2><p>" + w("checkP") + "</p>" +
      '<form class="agd-check-form" data-agd-check novalidate><label for="agd-q">' + w("checkLabel") + '</label><div><input id="agd-q" name="q" inputmode="tel" autocomplete="off" maxlength="40" aria-describedby="agd-q-help"><button type="submit" class="agd-btn agd-btn-primary">' + w("check") + "</button></div></form>" +
      '<p class="agd-help" id="agd-q-help">' + w("checkHelp") + '</p><p class="agd-warn"><b>' + w("warn") + "</b> " + w("prc") + '</p></div><div class="agd-check-result" role="status" aria-live="polite"></div></section>' +
      '<section class="agd-band agd-aside" aria-labelledby="agd-how-h"><div><h2 id="agd-how-h">' + w("howH") + "</h2><ul>" + ["how1", "how2", "how3", "how4"].map(function (k) { return "<li>" + P.icon("check", 20) + "<span>" + w(k) + "</span></li>"; }).join("") + "</ul></div>" +
      '<div class="agd-join"><h3>' + w("joinH") + "</h3><p>" + w("joinP") + '</p><button type="button" class="agd-btn" data-sf-auth="signup-agent">' + w("join") + "</button></div></section></div></div>";
  }

  /* A choice was made: the words, the list, the land and the address follow. The page itself stays. */
  function redraw(root, view) {
    var x = parts(view || {}), put = function (sel, html) { var e = root.querySelector(sel); if (e && e.innerHTML !== html) e.innerHTML = html; };
    put("[data-agd-tell]", x.tell); put(".agd-status", x.status); put("[data-agd-chips]", x.chips); put("[data-agd-list]", x.list); put("[data-agd-moreslot]", x.more); put("[data-agd-show]", x.button);
    root.querySelectorAll("select").forEach(function (s) { if (s.value !== pick[s.name]) s.value = pick[s.name]; });
    var q = new URLSearchParams(); ["town", "need", "language", "name", "sort"].forEach(function (k) { if (pick[k]) q.set(k, pick[k]); });
    api.setParams(q.toString()); point(root);
  }
  function choose(root, name, value) { pick[name] = value; showCount = PAGE; redraw(root); }

  /* ---- The land ---- */
  function paint() {
    if (land) land.towns(function (t) {
      if (pick.town === t.slug) return { full: 1, line: "#ffffff", wide: 3 };
      if (hot === t.slug) return { line: "#ffffff", wide: 2, show: .95 };
      return !pick.town && inTown(t.slug).length ? { line: "#ffffff", wide: 1.4, show: .5 } : {};
    }, pick.town ? .75 : 0);
  }
  function point(root) {
    var map = L(), stage = root.querySelector("[data-agd-stage]"); if (!map || !stage) return;
    if (!land) { // no 3D: the flat map to choose from, then the picked town from the air
      var flat = stage.querySelector(".al-flat"); if (flat) { map.mark(stage, pick.town); flat.style.display = pick.town ? "none" : ""; }
      stage.style.backgroundImage = flat && !pick.town ? "none" : "url(" + map.still(pick.town || "batangas") + ")"; return;
    }
    var s = small(), town = function (slug) { choose(root, "town", pick.town === slug ? "" : slug); };
    if (pick.town) {
      var here = found(), at = map.at(pick.town), gap = s ? 84 : 116;
      land.pins(here.slice(0, s ? 4 : 6).map(function (a, i, all) {
        var photo = api.safeImage(a.photo);
        return { at: at, shift: (i - (all.length - 1) / 2) * gap, cls: "face", html: "<span>" + (photo ? '<img src="' + esc(photo) + '" alt="" width="78" height="78">' : "<b>" + esc(window.SEA_AGENT_PAGE.initials(a.name)) + "</b>") + "<i>" + esc(window.SEA_AGENT_PAGE.firstName(a.name)) + "</i></span>", tap: function () { meet(root, a.slug); } };
      }));
      land.view(Object.assign(map.xz(at), { dist: s ? 5.4 : 3.6, az: -.1 + (at[0] - 500) / 1400, pol: s ? .98 : 1.08, ox: 0, oy: s ? .16 : .2 }));
    } else {
      land.pins(map.towns().filter(function (slug) { return inTown(slug).length; }).map(function (slug) {
        var n = inTown(slug).length, big = slug === "lipa-city" || slug === "batangas-city" ? 5 : 0;
        return { at: map.at(slug), first: n * 10 + big, cls: "town", html: '<span aria-label="' + esc(townName(slug)) + ", " + many(n, "agent") + '"><i>' + esc(slug === "batangas-city" ? "Batangas City" : townName(slug).replace(" City", "")) + "</i><em>" + n + "</em></span>", tap: function () { town(slug); } };
      }));
      land.view(wide());
    }
    paint();
  }
  function wide() { var map = L(); return small() ? Object.assign(map.xz([545, 340]), { dist: 15.6, az: -.1, pol: .92, ox: 0, oy: .12 }) : Object.assign(map.xz([530, 350]), { dist: 8.8, az: -.14, pol: 1.07, ox: 0, oy: .12 }); }
  function meet(root, slug) {
    var e = root.querySelector('[data-agd-agent="' + slug + '"]'); if (!e) return;
    root.querySelectorAll(".agd-hit").forEach(function (x) { x.classList.remove("agd-hit"); }); e.classList.add("agd-hit");
    e.scrollIntoView({ behavior: calm() ? "auto" : "smooth", block: "center" }); e.querySelector("h3 a").focus({ preventScroll: true });
  }
  function openLand(root) {
    var map = L(), stage = root.querySelector("[data-agd-stage]"); land = null; hot = ""; if (!map || !stage || !agents.length) return;
    var town = function (slug) { choose(root, "town", pick.town === slug ? "" : slug); };
    map.open(stage, { reduced: calm(), small: small(), live: true, onPick: town, onHover: function (slug) { hot = slug; paint(); } }).then(function (got) {
      land = got; land.jump(Object.assign(map.xz([500, 400]), { dist: small() ? 20 : 15, az: -.35, pol: .7, ox: 0, oy: .05 })); land.show(); redraw(root); if (!pick.town) land.view(wide(), "", 2400);
    }).catch(function () {
      map.flat(stage, { towns: map.towns().filter(function (s) { return inTown(s).length; }), tap: town }); root.querySelector(".agd-find").classList.add("agd-find-flat"); point(root);
    });
    var was = window.innerWidth, wait;
    window.addEventListener("resize", function again() { if (!stage.isConnected) { window.removeEventListener("resize", again); return; } if (window.innerWidth === was) return; was = window.innerWidth; clearTimeout(wait); wait = setTimeout(function () { point(root); }, 180); });
  }

  function checkAgent(form) {
    var out = form.closest(".agd-check").querySelector(".agd-check-result"), P = window.SEA_AGENT_PAGE, lang = fil() ? "fil" : "en";
    var q = String(form.elements.q.value || "").trim(), office = api.officePhone();
    var phone = office ? w("on", { x: '<a href="tel:' + encodeURIComponent(api.telHref(office)) + '">' + esc(office) + "</a>" }) : "";
    var miss = function (text) { out.innerHTML = '<p class="agd-result agd-result-miss">' + text + "</p>"; };
    if (q.replace(/\D/g, "").length < 5) { miss(w("short")); form.elements.q.focus(); return; }
    var button = form.querySelector("button"); button.disabled = true; out.innerHTML = '<p class="agd-result">' + w("checking") + "</p>";
    api.API.agentCheck(q).then(function (result) {
      var hits = (result && result.data) || [];
      if (!hits.length) { miss(w("miss", { x: phone })); return; }
      out.innerHTML = hits.map(function (a) {
        var known = agents.filter(function (x) { return x.slug === a.slug; })[0] || {}, photo = api.safeImage(known.photo);
        return '<div class="agd-result agd-result-hit"><article class="ag-card"><div class="ag-card-strip">' + P.icon("check", 18) + "<span>" + w("ours") + '</span></div><div class="ag-card-body">' +
          (photo ? '<img class="ag-card-photo" src="' + esc(photo) + '" alt="">' : '<div class="ag-card-photo ag-card-initials" aria-hidden="true">' + esc(P.initials(a.name)) + "</div>") +
          '<dl><div class="ag-card-wide"><dt>' + esc(a.role_label) + '</dt><dd class="ag-card-name">' + esc(a.name) + '</dd></div><div class="ag-card-wide"><dt>' + w("licNo") + "</dt><dd>" + esc(a.licence_no) + "</dd></div>" +
          (a.verified_on ? '<div class="ag-card-wide"><dd>' + w("verifiedOn", { x: esc(P.day(a.verified_on, lang)) }) + "</dd></div>" : "") + "</dl></div></article>" +
          "<p>" + w("hit", { x: '<a href="#/agents/' + encodeURIComponent(a.slug) + '">' + w("theirPage") + "</a>" }) + "</p></div>";
      }).join("");
    }).catch(function (error) { miss(w(error && error.status === 429 ? "busy" : "noCheck", { x: phone })); }).finally(function () { button.disabled = false; });
  }

  /* ---- A client's review (Phase 3): the one-time link from our office ---------------------- */
  var reviewSent = false;
  function reviewHtml(viewState, token) {
    var data = viewState.result && viewState.result.data;
    var help = '<p><a class="sf-outline-btn" href="#/property-value?go=form">Contact SEA ESTATES</a></p>';
    if (viewState.loading) return ('<section class="sf-section sf-review" aria-busy="true"><p>Opening your review link…</p></section>');
    if (!data) return ('<section class="sf-section sf-review"><h1>This review link does not work</h1><p>Check that you opened the whole link from our message. Each link works once and for 30 days. Ask our office for a new one.</p>' + help + '</section>');
    var first = String(data.agent || "your agent").split(/\s+/)[0];
    if (reviewSent) return ('<section class="sf-section sf-review"><div class="sf-review-done" role="status" tabindex="-1"><h1>Thank you</h1><p>Your review was sent. It appears on ' + esc(data.agent) + '’s page after a quick check by our office.</p></div></section>');
    if (!data.open) return ('<section class="sf-section sf-review"><h1>' + (data.status === "used" ? "This review has already been sent" : "This review link has expired") + '</h1><p>' +
      (data.status === "used" ? "Each link works once. Thank you for your review." : "Links work for 30 days. Ask our office for a new one.") + '</p>' + help + '</section>');
    return ('<section class="sf-section sf-review"><h1>Review ' + esc(data.agent) + '</h1>' +
      '<p class="sf-review-lede">Your review helps other buyers and sellers in Batangas. Our office checks it, then it appears on ' + esc(first) + '’s page with your first name, the first letter of your last name, the town and the month of your deal. There are no star ratings.</p>' +
      '<form class="sf-review-form" data-sf-review="' + esc(token) + '" novalidate>' +
      '<label>First name<input name="first_name" required maxlength="40" autocomplete="given-name" data-msg="Enter your first name."></label>' +
      '<label>Last name<input name="last_name" maxlength="60" autocomplete="family-name" aria-describedby="sf-review-last"><small id="sf-review-last">Only the first letter is shown.</small></label>' +
      '<label>Your review<textarea name="review" rows="6" required minlength="20" maxlength="1200" data-msg="Write at least a sentence about ' + esc(first) + ' (20 characters or more)." placeholder="What did ' + esc(first) + ' do well? What should other clients know?"></textarea></label>' +
      '<label class="sf-consent"><input type="checkbox" name="consent" required data-msg="Tick this box so we may show your review."><span>I agree that SEA ESTATES may show this review on ' + esc(data.agent) + '’s page with my first name, the first letter of my last name, the town and the month of my deal, as the <a href="#/privacy">privacy notice</a> explains.</span></label>' +
      '<button type="submit" class="sf-primary-btn">Send my review</button><p class="sf-form-status" aria-live="polite"></p></form></section>');
  }

  function sendReview(form) {
    if (!api.checkFields(form)) return;
    var status = form.querySelector(".sf-form-status"), button = form.querySelector("button[type=submit]"), data = new FormData(form);
    button.disabled = true; status.textContent = "Sending…"; status.className = "sf-form-status";
    api.API.sendReview(form.getAttribute("data-sf-review"), {
      first_name: data.get("first_name"), last_name: data.get("last_name"), review: data.get("review"), consent: data.get("consent") === "on"
    }).then(function () {
      reviewSent = true; api.rerender();
      var done = document.querySelector(".sf-review-done"); if (done) done.focus();
    }).catch(function (error) {
      button.disabled = false;
      status.textContent = (error && error.status === 410 ? "This link has already been used or has expired." : (error && error.message ? error.message + " " : "") + "Your review is still here. Check your connection and press Send again.");
      status.className = "sf-form-status error";
    });
  }

  function bind(root) {
    if (!root) return;
    var view = { loading: !!root.querySelector("[data-agd-list] [aria-busy]"), error: root.querySelector("[data-agd-retry]") ? "error" : "" };
    if (root.matches(".agd") && !view.loading && !view.error) openLand(root);
    root.addEventListener("click", function (event) {
      var remove = event.target.closest("[data-agd-remove]");
      if (remove) { var name = remove.getAttribute("data-agd-remove"), box = root.querySelector('.agd-filters [name="' + name + '"], [data-agd-pick][name="' + name + '"]'); if (box) box.value = ""; choose(root, name, ""); if (box) box.focus({ preventScroll: true }); return; }
      if (event.target.closest("[data-agd-more]")) {
        var before = root.querySelectorAll(".agd-card").length;
        showCount += PAGE; redraw(root);
        var next = root.querySelectorAll(".agd-card h3 a")[before]; if (next) next.focus();
        return;
      }
      if (event.target.closest("[data-agd-retry]")) { api.reload(); return; }
      var viber = event.target.closest("[data-agd-viber]");
      if (viber && api.API.agentTap) api.API.agentTap(viber.getAttribute("data-agd-viber"), "viber").catch(function () {}); // counted, as on the agent's page
    });
    root.addEventListener("change", function (event) {
      var el = event.target; if (view.loading || view.error || !el.matches(".agd-filters select, [data-agd-pick]")) return;
      choose(root, el.name, el.value);
    });
    var typing;
    root.addEventListener("input", function (event) {
      var el = event.target; if (view.loading || view.error || !el.matches(".agd-filters input")) return;
      clearTimeout(typing); typing = setTimeout(function () { choose(root, "name", el.value.trim()); }, 160);
    });
    root.addEventListener("submit", function (event) {
      var form = event.target;
      if (form.matches("[data-agd-filters]")) { event.preventDefault(); clearTimeout(typing); if (!view.loading && !view.error) { if (form.elements.name.value.trim() !== pick.name) choose(root, "name", form.elements.name.value.trim()); root.querySelector("#agd-people").scrollIntoView({ behavior: calm() ? "auto" : "smooth", block: "start" }); } return; }
      if (form.matches("[data-agd-check]")) { event.preventDefault(); checkAgent(form); return; }
      if (form.matches("[data-sf-review]")) { event.preventDefault(); sendReview(form); }
    });
  }

  window.SEA_AGENT_DIRECTORY = {
    use: function (helpers) { api = helpers; }, WORDS: WORDS,
    directoryHtml: directoryHtml, reviewHtml: reviewHtml, bind: bind,
    reset: function () { showCount = PAGE; reviewSent = false; }
  };
})();
