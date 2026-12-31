(function () {
  "use strict";

  async function accessToken() {
    const client = window.ESREALTY_SUPABASE;
    if (!client) return "";
    const result = await client.auth.getSession();
    return result.data && result.data.session ? result.data.session.access_token : "";
  }

  async function request(path, options) {
    const config = options || {};
    const headers = { Accept: "application/json" };
    const token = await accessToken();
    if (token) headers.Authorization = "Bearer " + token;
    if (config.body !== undefined) headers["Content-Type"] = "application/json";
    if (config.key) headers["Idempotency-Key"] = config.key;

    const response = await fetch(window.ESREALTY_API_BASE + path, {
      method: config.method || "GET",
      headers: headers,
      body: config.body === undefined ? undefined : JSON.stringify(config.body)
    });
    let payload = {};
    try { payload = await response.json(); } catch (e) {}
    if (!response.ok) {
      const error = new Error(payload.error || "Request failed");
      error.status = response.status;
      throw error;
    }
    return payload;
  }

  function queryString(filters) {
    const params = new URLSearchParams();
    Object.keys(filters || {}).forEach(function (key) {
      const value = filters[key];
      if (value !== undefined && value !== null && value !== "") params.set(key, String(value));
    });
    const result = params.toString();
    return result ? "?" + result : "";
  }

  // Every form tells where the visitor came from (js/came.js): the post, who shared it, or just "Facebook".
  function withCame(form) {
    const came = window.SEA_CAME && window.SEA_CAME.value();
    return came ? Object.assign({ came: came }, form) : form;
  }

  window.ESREALTY_LISTINGS_API = {
    list: function (filters) { return request("/listings" + queryString(filters)); },
    get: function (id, link) { return request("/listings/" + encodeURIComponent(id) + queryString({ s: link })); },
    // The facts of a card only, and not counted as a view: for the homes somebody saved on this phone.
    peek: function (id) { return request("/listings/" + encodeURIComponent(id) + "?count=0"); },
    // An old post of a property that is sold or gone: what happened to it, and what is like it.
    similar: function (id) { return request("/listings/" + encodeURIComponent(id) + "/similar"); },
    create: function (listing) { return request("/listings", { method: "POST", body: listing }); },
    update: function (id, listing) { return request("/listings/" + encodeURIComponent(id), { method: "PUT", body: listing }); },
    remove: function (id) { return request("/listings/" + encodeURIComponent(id), { method: "DELETE" }); },
    mine: function (filters) { return request("/users/me/listings" + queryString(filters)); },
    toggleFavorite: function (id) { return request("/listings/" + encodeURIComponent(id) + "/favorite", { method: "POST" }); },
    favorites: function () { return request("/users/me/favorites"); },
    // Saved searches with new-listing alerts (migration 0022).
    savedSearches: function () { return request("/users/me/searches"); },
    saveSearch: function (search) { return request("/users/me/searches", { method: "POST", body: search }); },
    deleteSearch: function (id) { return request("/users/me/searches/" + encodeURIComponent(id), { method: "DELETE" }); },
    siteSettings: function () { return request("/site-settings"); },
    inquire: function (id, inquiry) { return request("/listings/" + encodeURIComponent(id) + "/inquiries", { method: "POST", body: withCame(inquiry) }); },
    contact: function (inquiry) { return request("/contacts", { method: "POST", body: withCame(inquiry) }); },
    agent: function (slug) { return request("/agents/" + encodeURIComponent(slug)); },
    agentTap: function (slug, kind) { return request("/agents/" + encodeURIComponent(slug) + "/taps", { method: "POST", body: { kind: kind } }); },
    agentInquire: function (slug, inquiry, key) { return request("/agents/" + encodeURIComponent(slug) + "/inquiries", { method: "POST", body: withCame(inquiry), key: key }); },
    agents: function (filters) { return request("/agents" + queryString(filters)); },
    agentCheck: function (q) { return request("/agent-check" + queryString({ q: q })); },
    agentCount: function () { return request("/agents?count=1"); },
    // The link's secret goes in the body, never in the address.
    review: function (token) { return request("/reviews/lookup", { method: "POST", body: { token: token } }); },
    sendReview: function (token, review) { return request("/reviews", { method: "POST", body: Object.assign({ token: token }, review) }); }
  };
})();
