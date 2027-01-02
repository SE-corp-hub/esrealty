/* Where a visitor came from, and what they tapped (marketing plan, step 2; Facebook-to-chat plan, step 2).
 *
 * A short link carries ?s=<code>: it says which post and who shared it. Without one, the address, the page before and the
 * app the site is opened in tell whether it was Facebook, Viber and so on. It is kept on this phone for 30 days and goes
 * along with a form, so the customer record says "Came from Facebook group, shared by Ana". Taps are counts only: one a
 * visitor a day for each page and button, no name and no number. The words staff read are in listing-api/market.ts. */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else { root.SEA_CAME = api.start(root); }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var KEY = "esrealty_came", DAYS = 30;
  /* First match wins. In-app browsers first: a link opened inside Facebook has no page before it. */
  var APPS = [["instagram", /Instagram/], ["messenger", /MessengerForiOS|Orca-Android|FBAN\/Messenger/], ["facebook", /FBAN|FBAV|FB_IAB|FBIOS/], ["tiktok", /musical_ly|BytedanceWebview|TikTok/i], ["viber", /Viber/i]];
  var SITES = [["messenger", /(^|\.)(messenger\.com|m\.me)$/], ["facebook", /(^|\.)(facebook\.com|fb\.com|fb\.me|fb\.watch)$/], ["instagram", /(^|\.)instagram\.com$/], ["tiktok", /(^|\.)tiktok\.com$/], ["youtube", /(^|\.)(youtube\.com|youtu\.be)$/],
    ["viber", /(^|\.)viber\.com$/], ["whatsapp", /(^|\.)(whatsapp\.com|wa\.me)$/], ["telegram", /(^|\.)(telegram\.org|t\.me)$/], ["google", /(^|\.)google\.[a-z.]+$/]];
  var TAGS = [["facebook", /^(facebook|fb)/i], ["instagram", /^(instagram|ig$)/i], ["tiktok", /^tik ?tok/i], ["google", /^google/i], ["youtube", /^(youtube|yt$)/i], ["viber", /^viber/i], ["whatsapp", /^whatsapp/i], ["messenger", /^messenger/i],
    ["email", /^(e-?mail|newsletter)/i], ["sms", /^(sms|text)/i], ["flyer", /^flyer/i]];
  var READERS = /bot\b|crawl|spider|facebookexternalhit|facebookcatalog|meta-external|lighthouse/i;
  function pick(list, text) { for (var i = 0; i < list.length; i++) if (list[i][1].test(text)) return list[i][0]; return ""; }

  /* search: "?s=abc234&fbclid=…", before: the page before, agent: the browser's name, own: this site's host. */
  function read(search, before, agent, own) {
    var q; try { q = new URLSearchParams(search || ""); } catch (e) { return null; }
    var get = function (k) { return String(q.get(k) || "").trim(); };
    var link = /^[2-9a-hjkmnp-z]{6}$/.test(get("s").toLowerCase()) ? get("s").toLowerCase() : "", host = "";
    try { host = before ? new URL(before).hostname.toLowerCase() : ""; } catch (e) { host = ""; }
    if (host === own) host = "";
    var from = pick(TAGS, get("utm_source")) || (get("fbclid") ? pick(APPS.slice(0, 2), agent) || "facebook" : "") || (get("gclid") ? "google" : "") || pick(APPS, agent || "") || (host ? pick(SITES, host) || "site" : "");
    if (!from && !link) return null;
    return { from: from || "link", link: link, campaign: get("utm_campaign").slice(0, 80) };
  }

  /* A visit that says something replaces what is kept; plain visits leave it for 30 days. */
  function keep(store, found, now) {
    var old = null;
    try { old = JSON.parse(store.getItem(KEY) || "null"); } catch (e) { old = null; }
    if (old && !(now - Number(old.at) < DAYS * 86400000)) old = null;
    if (found && !(old && old.link && !found.link && (found.from === "site" || found.from === "google"))) {
      if (old && old.link && !found.link && old.from === found.from) found.link = old.link; // back in the same app on the same day's link
      old = { from: found.from, link: found.link, campaign: found.campaign, at: now };
    }
    try { if (old) store.setItem(KEY, JSON.stringify(old)); else store.removeItem(KEY); } catch (e) { /* it lasts for this page only */ }
    return old;
  }

  function start(root) {
    var now = keep(root.localStorage, read(root.location.search, root.document && root.document.referrer, root.navigator && root.navigator.userAgent, root.location.hostname), Date.now()), done = {}, agent = (root.navigator && root.navigator.userAgent) || "";
    function value() { return now ? { from: now.from, link: now.link || undefined, campaign: now.campaign || undefined } : undefined; }
    return {
      value: value,
      from: now ? now.from : "", link: now ? now.link || "" : "",
      inApp: pick(APPS, agent),
      /* place as in SEA_SHARE_PAGES.placeOf; kind as in listing-api/market.ts. Never slows or stops the page. */
      tap: function (place, kind) {
        if (!place || !kind || done[place + kind] || READERS.test(agent) || !root.ESREALTY_API_BASE || !root.fetch) return;
        done[place + kind] = true;
        try {
          root.fetch(root.ESREALTY_API_BASE + "/taps", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ place: place, kind: kind, came: now ? now.from : "other", link: now ? now.link : "" }) }).catch(function () { /* a count, nothing more */ });
        } catch (e) { /* the same */ }
      }
    };
  }
  return { read: read, keep: keep, start: start, KEY: KEY };
});
