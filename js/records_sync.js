/* Keeping a signed-in person's records right: no sample records in a real account, two devices that
 * changed different things, what was not sent yet, and the words for when something cannot be loaded.
 * Only rules and words here (js/app.js does the fetching and saving), so tests can run them in Node. */
(function (root, make) {
  if (typeof module === "object" && module.exports) module.exports = make();
  else root.ESREALTY_RECORDS_SYNC = make();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /* ---- Sample records ----
   * Until 2026-12-30 the app also filled real accounts with the samples of the demo. What nobody
   * changed is taken out again when the account opens. A changed sample is the person's own work. */
  var SAMPLE_IDS = {
    compliance: /^cmp-seed-/, leads: /^lead-seed-/, transactions: /^tx-seed-/, cobrokeAgreements: /^cb-seed-/,
    portalInquiries: /^inq-seed-/, portalSaved: /^sv-seed-/, presellProjects: /^psp-(seed|portal)/, presellUnits: /^psu-(psp-|portal-)/,
    users: /^u-(super|broker|anna|joshua|demo-buyer|demo-seller)$/
  };
  var SAMPLE_DEALS = /^(Acacia Heights Residential Lot|Tagaytay Ridge Investment Lot)$/;
  function isSampleDeal(d) {
    var p = d && d.data && d.data.property;
    return !!(d && /^d-seed-/.test(String(d.id)) && p && SAMPLE_DEALS.test(String(p.name)));
  }
  function dropSamples(state) {
    if (!state) return state;
    Object.keys(SAMPLE_IDS).forEach(function (k) {
      if (Array.isArray(state[k])) state[k] = state[k].filter(function (x) { return !(x && SAMPLE_IDS[k].test(String(x.id))); });
    });
    if (Array.isArray(state.deals)) state.deals = state.deals.filter(function (d) { return !isSampleDeal(d); });
    return state;
  }

  /* ---- Two devices, one account ----
   * base is what both started from, mine is this device, theirs is what another device saved since.
   * What only one of them changed is kept; where both changed the same thing, this device wins. */
  // The database gives the parts of a record back in its own order, so the order must not count.
  function sorted(x) {
    if (Array.isArray(x)) return x.map(sorted);
    if (!plain(x)) return x === undefined ? null : x;
    return Object.keys(x).sort().reduce(function (o, k) { if (x[k] !== undefined) o[k] = sorted(x[k]); return o; }, {});
  }
  function same(a, b) { return a === b || JSON.stringify(sorted(a)) === JSON.stringify(sorted(b)); }
  function plain(x) { return !!x && typeof x === "object" && !Array.isArray(x); }
  function keyOf(x) { return plain(x) ? x.id || x.transactionId || "" : ""; }
  function keyed(list) { return Array.isArray(list) && list.every(keyOf); }
  function mergeLists(base, mine, theirs) {
    var at = function (list) { var o = {}; (list || []).forEach(function (x) { o[keyOf(x)] = x; }); return o; };
    var b = at(base), m = at(mine), t = at(theirs), out = [];
    mine.forEach(function (x) {
      var k = keyOf(x);
      if (t[k]) out.push(same(x, b[k]) ? t[k] : x);
      else if (!b[k] || !same(x, b[k])) out.push(x);
    });
    theirs.forEach(function (x) { var k = keyOf(x); if (!m[k] && !b[k]) out.push(x); });
    return out;
  }
  function merge(base, mine, theirs) {
    if (same(mine, theirs) || same(mine, base)) return theirs;
    if (same(theirs, base)) return mine;
    if (keyed(mine) && keyed(theirs)) return mergeLists(keyed(base) ? base : [], mine, theirs);
    if (plain(mine) && plain(theirs)) {
      var out = {}, b = plain(base) ? base : {};
      Object.keys(theirs).concat(Object.keys(mine)).forEach(function (k) { if (!(k in out)) { var v = merge(b[k], mine[k], theirs[k]); if (v !== undefined) out[k] = v; } });
      return out;
    }
    return mine;
  }
  /* Where the person is looking, and lists that have a table of their own, stay as they are here. */
  var HERE = /^(view|lang|theme|current|appraisal|vg|leads|listings|transactions|salesPlaybooks|ads|pms.*|presell.*|portfolio(Accounts|Proofs|Tab|Selected.*)|cashEntries|cashLedgerFilters|construction.*|changeOrders|cobroke.*|leadMode|valueGuide|siteContact|portal(Inquiries|Saved)|.*(Tab|Tabs4|Pick|Detail|Draft|DraftListingId|Filters|Query|Month|Step|LoadedFor|LastAgentRun|UnitId))$/;
  function mergeState(base, mine, theirs) {
    var out = {}; base = base || {};
    Object.keys(theirs || {}).concat(Object.keys(mine || {})).forEach(function (k) {
      if (k in out) return;
      out[k] = HERE.test(k) ? (k in mine ? mine[k] : theirs[k]) : merge(base[k], mine[k], theirs[k]);
      if (out[k] === undefined) delete out[k];
    });
    return out;
  }

  /* ---- A fresh list from the server, next to what this device has ----
   * Kept from this device: a change made after the server's copy, and what is still waiting to be sent. */
  function time(x) { var t = Date.parse(x && (x.updatedAt || x.createdAt) || ""); return isNaN(t) ? 0 : t; }
  function keepNewer(mine, theirs, waiting, now) {
    waiting = waiting || {}; now = now || Date.now();
    var at = {}, kept = {}; (mine || []).forEach(function (x) { if (x && x.id) at[x.id] = x; });
    var list = (theirs || []).map(function (t) {
      var m = waiting[t.id] || at[t.id];
      if (m && (waiting[t.id] || time(m) > time(t))) { kept[t.id] = true; return m; }
      return t;
    });
    var have = {}; list.forEach(function (x) { have[x.id] = true; });
    var extra = Object.keys(waiting).filter(function (id) { return !have[id]; }).map(function (id) { return waiting[id]; });
    extra.forEach(function (x) { have[x.id] = true; });
    // Just added here and on its way to the server.
    extra = extra.concat((mine || []).filter(function (x) { return x && x.id && !have[x.id] && now - time({ createdAt: x.createdAt }) < 60000; }));
    extra.forEach(function (x) { kept[x.id] = true; });
    return { list: extra.concat(list), kept: kept };
  }

  /* ---- Words ---- */
  var NAMES = { leads: "leads", sales: "sales", listings: "listings", rentals: "rentals", bookings: "bookings", investments: "investments", scripts: "sales scripts", ads: "ads", team: "team", commission: "commissions", sites: "agent websites", flow: "list of who has which customer" };
  var JOB_OF = { leads: "leads", inquiries: "listings", listings: "listings", transactions: "sales", pms: "rentals", bookings: "bookings", sites: "sites", portfolio: "investments", playbook: "scripts" };
  var JOB_OF_TAB = { commission: "commission", payouts: "commission", overview: "sales", analytics: "sales", inventory: "listings", ads: "ads" };
  function jobOf(view, tab) { return view === "admin" ? JOB_OF_TAB[tab] || "" : JOB_OF[view] || ""; }
  function names(jobs) {
    var w = (jobs || []).map(function (j) { return NAMES[j]; }).filter(Boolean);
    return w.length > 1 ? w.slice(0, -1).join(", ") + " and " + w[w.length - 1] : w[0] || "records";
  }
  function trouble(failed) { return "We could not load your " + names(failed) + "."; }

  return { same: same, dropSamples: dropSamples, mergeState: mergeState, merge: merge, keepNewer: keepNewer, jobOf: jobOf, names: names, trouble: trouble };
});
