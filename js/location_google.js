/* Paid Location Business Report: the live Google Maps list beside the competitor map (paid orders only).
 *
 * Our count comes from the open map, which learns of a new shop late. This shows the reader what Google Maps
 * lists for the same business around the same spot, today, drawn by Google's own list (Places UI Kit).
 *
 * What Google's terms ask, and how this keeps to it:
 *   - nothing Google returns is read, counted, saved or put in the score, the PDF or the spreadsheet;
 *   - its list may stand beside a map that is not Google's only when Google's own element draws it, with its
 *     credit line left as it is. So the list has a page of its own (google-shops.html), shown in a frame, and all
 *     that comes back from it is "ready", "none" or "error", and how tall it is;
 *   - the public sample never shows it.
 * The list needs a browser key, which the order function hands over with a paid report. Without one the reader
 * gets the button to Google Maps and nothing is loaded. Set-up: supabase/functions/report-order/README.md. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ESREALTY_LR_GOOGLE = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var FRAME = "google-shops.html", WAIT = 12000, LOAD = 240, LOW = 120, HIGH = 2400;
  /* What to type in Google Maps where our name holds two kinds of shop. The others are searched by name. */
  var WORDS = {
    "convenience/minimart": "convenience store", "fruit/vegetable stand": "fruit stand", "meat/frozen/rice": "frozen meat shop",
    "salon/barber": "salon and barber shop", "printing/computer": "printing shop", "tutorial/daycare": "tutorial center",
    "dorm/apartment": "apartment for rent", "eatery/restaurant": "restaurant", "milk tea/drinks": "milk tea shop",
    "clothing/shoes": "clothing store", "phones/electronics": "cellphone shop", "furniture/appliances": "furniture and appliance store",
    "bank/lending/pawnshop": "pawnshop", "courier/cargo": "courier service", "medical clinic/lab": "medical clinic", "spa/massage": "spa and massage",
    "pet shop/vet": "pet shop", "car/motorcycle dealer": "car dealer", "auto/motor repair": "auto repair shop", "auto/motor parts": "auto and motorcycle parts",
    "private pool/resort": "resort", "hotel/inn": "hotel", "vacation rental/campsite": "vacation rental", "sports court/field": "sports court",
    "funeral/memorial": "funeral home", "agri supply/feeds": "agricultural supply store", "storage/warehouse": "warehouse", "construction/contractor": "construction company"
  };
  function words(name, title) { return WORDS[name] || String(title || name || "").toLowerCase(); }
  function spotOf(p) { var lat = Number(p && p.lat), lon = Number(p && p.lon); return p && p.lat != null && p.lon != null && isFinite(lat) && isFinite(lon) ? { lat: lat, lon: lon } : null; }
  /* A plain search on Google Maps around the spot: free, no key. */
  function link(p, what) { var s = spotOf(p); return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(what + (s ? " near " + s.lat + "," + s.lon : "")); }
  /* Everything the frame needs stays behind the #, so it is in no server log. */
  function frameUrl(key, p, what, km, lang) {
    var s = spotOf(p); if (!key || !s || !what) return "";
    return FRAME + "#" + [["key", key], ["lat", s.lat], ["lon", s.lon], ["q", what], ["km", km], ["lang", lang === "fil" ? "fil" : "en"]].map(function (x) { return x[0] + "=" + encodeURIComponent(x[1]); }).join("&");
  }

  /* `o`: esc, E (translated and safe), T (translated), nice (a business's name), reach (km in words), lang(). */
  function page(o) {
    var win = window, on = null, seen = null, wait = null, bound = false;
    function pick(r, name) { var list = r.businesses || []; return list.filter(function (b) { return b.name === name; })[0] || list[0] || null; }
    function chosen() { var b = on.root.querySelector('[data-lr-biz][aria-pressed="true"]'); return pick(on.r, b && b.getAttribute("data-lr-biz")); }
    /* `thin`: our map misses shops around this spot (js/location_shops.js), so the list is what to look at first. */
    function box(live, thin, light) {
      // A lighter report has no score: there the list is simply not counted.
      var said = light ? (thin ? o.E(live ? "Our map misses shops here, so check this list before you count on ours. It is not counted in this report. Google can list closed shops too." : "Our map misses shops here, so check Google Maps before you count on ours. Its shops are not counted in this report.") : o.E(live ? "A second look at the same streets, live from Google Maps. It is not counted in this report. Google can list closed shops too." : "Google Maps may show shops that our map does not have yet. They are not counted in this report.")) : "";
      return '<div class="lr-google" data-lr-google="' + (live ? "live" : "link") + '"><h3>' + o.E(live ? "On Google Maps now" : "Look on Google Maps too") + '<span data-lr-google-what></span></h3><p class="lr-fine">' +
        (said || (thin ? o.E(live ? "Our map misses shops here, so check this list before you count on ours. It is not part of the score. Google can list closed shops too." : "Our map misses shops here, so check Google Maps before you count on ours. Its shops are not part of the score.") : o.E(live ? "A second look at the same streets, live from Google Maps. It is not part of the score. Google can list closed shops too." : "Google Maps may show shops that our map does not have yet. They are not part of the score."))) + '</p>' +
        (live ? '<p class="lr-google-says" data-lr-google-says role="status"></p><div data-lr-google-list></div>' : "") +
        '<div class="lr-links"><a class="lr-btn lr-btn-quiet" data-lr-google-link href="https://www.google.com/maps" target="_blank" rel="noopener">' + o.E("Open Google Maps") + '</a></div></div>';
    }
    function says(text) { var p = on && on.host.querySelector("[data-lr-google-says]"); if (p) p.textContent = text; }
    /* Out of sight, out of the tab order and unread, at the height given: some while it loads, none when there is no list. */
    function hide(f, tall) { if (!f) return; f.classList.remove("lr-google-on"); f.setAttribute("aria-hidden", "true"); f.tabIndex = -1; f.style.height = tall + "px"; }
    function gone(text) { win.clearTimeout(wait); hide(on.frame, 0); says(text); }
    function heard(ev) {
      var d = ev.data, f = on && on.frame;
      if (!f || ev.origin !== win.location.origin || ev.source !== f.contentWindow || !d || d.type !== "lr-google") return;
      if (d.state === "ready") {
        win.clearTimeout(wait); says("");
        f.style.height = Math.max(LOW, Math.min(HIGH, Math.ceil(Number(d.height) || LOW))) + "px";
        f.removeAttribute("aria-hidden"); f.removeAttribute("tabindex"); f.classList.add("lr-google-on");
      } else if (d.state === "none") gone(o.T("Google Maps lists none within about {far}.", { far: on.far }));
      else if (d.state === "error") gone(o.T("The Google list did not open. The button below still works."));
    }
    function load() {
      var url = frameUrl(on.key, on.r.place, on.what, on.km, o.lang()); if (!url) return;
      says(o.T("Asking Google Maps\u2026")); win.clearTimeout(wait);
      wait = win.setTimeout(function () { if (on) gone(o.T("The Google list did not open. The button below still works.")); }, WAIT);
      if (on.frame) {
        hide(on.frame, Math.max(LOAD, on.frame.offsetHeight));
        // Another business: only the words behind the # change, so Google's code stays loaded and the Back button gets no
        // extra step. The address in the frame is kept as it is: Cloudflare serves the page without ".html".
        try { var at = on.frame.contentWindow.location, now = at.href.split("#")[0]; if (/google-shops/.test(now)) { at.replace(now + "#" + url.split("#")[1]); return; } } catch (e) { /* the frame holds a browser error page */ }
        on.frame.src = url; return;
      }
      var f = on.frame = win.document.createElement("iframe");
      f.className = "lr-google-frame"; f.title = o.T("Shops on Google Maps"); hide(f, LOAD); f.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
      f.src = url; on.host.querySelector("[data-lr-google-list]").appendChild(f);
    }
    /* Follows the business picked above the map. */
    function follow() {
      if (!on || !on.host.isConnected) return;
      var b = chosen(); if (!b) return;
      var what = words(b.name, o.nice(b.name)); if (what === on.what) return;
      on.what = what; on.km = Number(b.radius_km) || 1; on.far = o.reach(on.km);
      on.host.querySelector("[data-lr-google-what]").textContent = ": " + o.nice(b.name);
      on.host.querySelector("[data-lr-google-link]").href = link(on.r.place, what);
      if (on.near) load();
    }
    /* After the page is drawn. Google is asked only once the reader has the list in sight. */
    function bind(el, r, key) {
      if (seen) { seen.disconnect(); seen = null; } win.clearTimeout(wait); on = null;
      var host = el.querySelector("[data-lr-google]"); if (!host) return;
      on = { root: el, host: host, r: r, key: host.getAttribute("data-lr-google") === "live" ? key : "", near: false, frame: null, what: "" };
      follow();
      if (!on.key) return;
      if (!bound) { bound = true; win.addEventListener("message", heard); }
      var mine = on, go = function () { if (on === mine && !mine.near) { mine.near = true; load(); } };
      if (!win.IntersectionObserver) return go();
      seen = new win.IntersectionObserver(function (list) { if (list.some(function (x) { return x.isIntersecting; })) { seen.disconnect(); go(); } }, { rootMargin: "200px 0px" });
      seen.observe(host);
    }
    return { box: box, bind: bind, follow: follow };
  }

  return { page: page, words: words, link: link, frameUrl: frameUrl, WORDS: WORDS };
});
