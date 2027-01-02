/* Homes somebody keeps on this phone, without an account (Facebook-to-chat plan, step 2). The heart on a card or a page
 * keeps it; #/saved shows them with today's price. Nothing is sent anywhere until they choose to sign in or ask. */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SEA_SAVED = api;
})(typeof window !== "undefined" ? window : globalThis, function (root) {
  "use strict";
  var KEY = "esrealty_sf_saved", MOST = 40;
  function list() {
    try { var v = JSON.parse(root.localStorage.getItem(KEY) || "[]"); return Array.isArray(v) ? v.filter(function (x) { return x && typeof x.id === "string" && x.id; }).slice(0, MOST) : []; } catch (e) { return []; }
  }
  function put(rows) { try { root.localStorage.setItem(KEY, JSON.stringify(rows.slice(0, MOST))); } catch (e) { /* kept until the page closes */ } }
  function has(id) { return list().some(function (x) { return x.id === String(id); }); }
  /* Keeps the price of today, so the page can say when it changed. Returns true when it is kept now. */
  function toggle(l) {
    var id = String(l.id), rows = list(), was = rows.some(function (x) { return x.id === id; });
    rows = rows.filter(function (x) { return x.id !== id; });
    if (!was) rows.unshift({ id: id, title: String(l.title || "Property").slice(0, 180), code: l.code || "", price: Number(l.display_price) || 0, at: Date.now() });
    put(rows);
    return !was;
  }
  return { list: list, has: has, toggle: toggle, remove: function (id) { put(list().filter(function (x) { return x.id !== String(id); })); }, KEY: KEY };
});
