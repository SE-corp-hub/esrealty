/* The Market page (marketing plan, steps 3 to 5; Facebook-to-chat plan, steps 1, 3 and 5): pick a listing, a service, a
 * free tool, a town or an agent's page, and get the link, the picture and the words; add a customer from a chat; ready
 * answers; what each post brought; and the report for the owner of a property.
 *
 * Words come from js/market_words.js, pictures from js/market_kit.js. Who may see and answer what is decided by the
 * database (supabase/migrations/0034_market_and_chat.sql). The first half is plain rules (Node gets them for the test);
 * page(app) draws and answers taps. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./market_words.js"), require("./share_pages.js"));
  else root.ESREALTY_MARKET = factory(root.SEA_MARKET_WORDS, root.SEA_SHARE_PAGES);
})(typeof self !== "undefined" ? self : this, function (W, PAGES) {
  "use strict";
  var MAIN = ["page", "facebook-group", "marketplace", "messenger", "viber", "tiktok"], SIZES = [["square", "Square"], ["story", "Tall"], ["wide", "Wide"]], CHATS = [["marketplace", "Facebook Marketplace"], ["facebook-group", "A Facebook group"], ["messenger", "Messenger"], ["viber", "Viber"], ["whatsapp", "WhatsApp"], ["tiktok", "TikTok"], ["other", "Somewhere else"]];
  function plural(n, one, many) { return n + " " + (n === 1 ? one : many || one + "s"); }
  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }

  /* A listing as js/market_words.js wants it. f: { price(l), money(n), pays(l) } write amounts the way the office does. */
  function itemOf(l, f, drop) {
    var land = num(l.lotArea), was = drop && num(drop.from) > num(l.dealType === "rent" ? l.rent : l.price) ? f.money(num(drop.from)) : "", now = num(l.dealType === "rent" ? l.rent : l.price);
    return { kind: "listing", key: l.id, title: l.title || "No title yet", town: l.city || "", barangay: l.barangay || "", type: l.propertyType, offer: l.dealType === "rent" ? "rent" : "sale", status: l.status, rfo: l.rfo, beds: num(l.bedrooms), baths: num(l.bathrooms), lot: land, floor: num(l.floorArea),
      price: now > 0 ? f.money(now) : "", amount: l.dealType === "rent" ? 0 : now, was: was, code: l.code || "", turnover: l.turnoverDate || "", titleType: l.titleType, checked: l.officeChecked === true, pays: f.pays(l), photos: (l.photos || []).filter(Boolean), live: !!l.isPublished };
  }
  function itemOfPage(p) { return { kind: p.kind, key: p.key, title: p.title, town: p.kind === "town" ? PAGES.townName(p.key) : /^town-prices\./.test(p.key) ? PAGES.townName(p.key.slice(12)) : "", photos: [], live: true, path: p.path, land: PAGES.landOf(p) }; }

  /* What to do with a saved post. a: the post; who: {me, office, broker}. mine to answer: made by somebody else. */
  function answers(a, who) { return a.approval === "asked" && (who.office || (who.broker && a.createdBy !== who.me)); }
  function flag(a, who) {
    if (a.approval === "asked") return { text: answers(a, who) ? "Waiting for your yes" : "Waiting for a yes" };
    if (a.approval === "no") return { text: "Please change the words", late: true };
    if (a.page_state === "failed") return { text: "Did not reach our Page", late: true };
    if (a.page_state === "asked") return { text: who.office ? "Asks to go on our Page" : "Waiting to go on our Page" };
    if (a.page_state === "scheduled") return { text: "Goes on our Page by itself" };
    return null;
  }
  function waits(a) { return a.approval === "asked" || a.approval === "no" || ["asked", "scheduled", "failed"].indexOf(a.page_state) >= 0; }
  /* The next step of a post that waits, or nothing when the ordinary one fits. act: yes, words, page. */
  function next(a, who, name, day) {
    if (a.approval === "asked") return answers(a, who) ? { act: "yes", title: "Read the words, then say yes or no", text: (name || "An agent") + " changed the ready words. Look at the price and the promises in it." } : { act: "", title: "Your broker reads it first", text: "You changed the ready words. You get a message when you can post it." };
    if (a.approval === "no") return { act: "words", title: "Change the words", text: a.approval_note ? "“" + a.approval_note + "”" : "Your broker asks for other words.", late: true };
    if (a.page_state === "asked") return who.office ? { act: "page", title: "Put it on our Facebook Page?", text: (name || "Somebody") + " asks for it." + (a.page_at ? " They would like " + day(a.page_at) + "." : "") } : { act: "", title: "The office puts it on our Page", text: "You get a message when it is there." };
    if (a.page_state === "scheduled") return { act: "", title: "It goes on our Page " + (a.page_at ? "on " + day(a.page_at) : "by itself"), text: "You can still change or stop it in Meta Business Suite." };
    if (a.page_state === "failed") return who.office ? { act: "page", title: "It did not reach our Page", text: a.page_error || "Try again.", late: true } : { act: "", title: "It did not reach our Page", text: "The office has to look at it.", late: true };
    return null;
  }

  /* What Today lists: one or two ideas, posts and chats that wait. input: {listings, posts, drops, chats, who, now, ago(iso)} */
  function tasks(input) {
    var out = [], who = input.who;
    (input.chats || []).forEach(function (c) { out.push({ kind: "chat", level: c.late ? "late" : "today", title: "Answer " + (c.name || "somebody") + " on Messenger", detail: c.about ? "Asked about " + c.about : "", when: input.ago ? input.ago(c.since) : "", open: ["lead", c.lead] }); });
    var yes = input.posts.filter(function (a) { return answers(a, who); }), page = who.office ? input.posts.filter(function (a) { return a.approval !== "asked" && (a.page_state === "asked" || a.page_state === "failed"); }) : [], no = input.posts.filter(function (a) { return a.approval === "no" && a.createdBy === who.me; });
    if (yes.length) out.push({ kind: "market", level: "today", title: yes.length === 1 ? "Read the words of a post" : "Read the words of " + yes.length + " posts", detail: yes[0].listingTitle || "", open: ["post", yes[0].id] });
    if (page.length) out.push({ kind: "market", level: "today", title: page.length === 1 ? "Put a post on our Facebook Page" : plural(page.length, "post") + " for our Facebook Page", detail: page[0].listingTitle || "", open: ["post", page[0].id] });
    no.slice(0, 2).forEach(function (a) { out.push({ kind: "market", level: "today", title: "Change the words of a post", detail: a.approval_note || a.listingTitle || "", open: ["post", a.id] }); });
    var ideas = W.suggest(input.listings, input.posts, input.drops, input.now);
    ideas.slice(0, 2).forEach(function (s) { out.push({ kind: "market", level: "soon", title: s.title, detail: s.detail, open: ["market", "listing|" + s.id + "|" + s.moment] }); });
    if (!ideas.length && who.office) { var w = W.week(input.listings, input.posts, input.now).filter(function (x) { return !x.done && x.key; })[0]; if (w) out.push({ kind: "market", level: "soon", title: "Post " + w.label.toLowerCase() + " this week", detail: "The words and the picture are ready.", open: ["market", w.kind + "|" + w.key] }); }
    return out;
  }

  /* What one post, and each place, brought: from the links of market_board. */
  function broughtBy(links, id) {
    return links.filter(function (l) { return l.post === id; }).reduce(function (s, l) { ["visits", "contacts", "leads", "viewings", "sold"].forEach(function (k) { s[k] += num(l[k]); }); s.links++; return s; }, { visits: 0, contacts: 0, leads: 0, viewings: 0, sold: 0, links: 0 });
  }
  function places(links) {
    var by = {};
    links.forEach(function (l) { var c = W.channel(l.channel), k = c ? c.id : "other", r = by[k] = by[k] || { id: k, label: c ? c.label : "Other links", visits: 0, contacts: 0, leads: 0, viewings: 0, sold: 0 }; ["visits", "contacts", "leads", "viewings", "sold"].forEach(function (f) { r[f] += num(l[f]); }); });
    return Object.keys(by).map(function (k) { return by[k]; }).filter(function (r) { return r.visits || r.leads; }).sort(function (a, b) { return b.leads - a.leads || b.contacts - a.contacts || b.visits - a.visits; });
  }
  /* The six numbers of the week, in words. */
  function weekFigures(w, minutes) {
    var share = w.fbOpens ? Math.round(100 * w.fbContacts / w.fbOpens) : 0;
    return [["Opened a listing from Facebook", String(num(w.fbOpens)), ""], ["Then called or wrote", String(num(w.fbContacts)), w.fbOpens ? share + "% of those who opened it" : ""], ["Chats on our Page", String(num(w.chats)), w.chats ? num(w.chatsNamed) + " say which property" : ""],
      ["First answer by a person", w.answerMinutes == null ? "None yet" : num(w.answerMinutes) < 60 ? num(w.answerMinutes) + " min" : Math.round(num(w.answerMinutes) / 6) / 10 + " hours", "The goal is " + (minutes || 30) + " minutes in office hours", w.answerMinutes != null && num(w.answerMinutes) > (minutes || 30)],
      ["People who left a number", String(num(w.numbers)), num(w.added) ? num(w.added) + " added from a chat" : ""], ["Viewings booked", String(num(w.viewings)), ""]];
  }

  /* The page for the owner of a property: what we did and what came of it. Facts only, and no names of customers. */
  function reportHtml(r, l, o) {
    var esc = o.esc, days = {}, list = [], max = 1, start = o.start, i;
    (r.days || []).forEach(function (d) { days[d[0]] = num(d[1]); });
    for (i = 0; i < 90; i++) { var iso = new Date(Date.parse(start + "T00:00:00Z") + i * 86400000).toISOString().slice(0, 10); list.push([iso, days[iso] || 0]); max = Math.max(max, days[iso] || 0); }
    var weeks = []; for (i = 0; i < 90; i += 7) weeks.push([list[i][0], list.slice(i, i + 7).reduce(function (s, d) { return s + d[1]; }, 0)]);
    var top = Math.max.apply(null, weeks.map(function (w) { return w[1]; }).concat(1)), bw = 640 / weeks.length, at = function (iso) { return Math.floor((Date.parse(String(iso).slice(0, 10)) - Date.parse(start)) / (7 * 86400000)); };
    var marks = (r.prices || []).filter(function (p) { return at(p.on) >= 0 && at(p.on) < weeks.length; });
    var chart = '<svg viewBox="0 0 640 190" role="img" aria-label="People who opened the page each week">' + weeks.map(function (w, n) { var h = w[1] / top * 120; return '<rect x="' + (n * bw + 5).toFixed(1) + '" y="' + (150 - h).toFixed(1) + '" width="' + (bw - 10).toFixed(1) + '" height="' + h.toFixed(1) + '" fill="#17616B"/>' + (w[1] ? '<text x="' + (n * bw + bw / 2).toFixed(1) + '" y="' + (143 - h).toFixed(1) + '" text-anchor="middle" font-size="13">' + w[1] + "</text>" : ""); }).join("") +
      '<path d="M0 150H640" stroke="#999"/>' + weeks.map(function (w, n) { return n % 4 ? "" : '<text x="' + (n * bw + 5).toFixed(1) + '" y="168" font-size="13">' + esc(o.day(w[0])) + "</text>"; }).join("") + marks.map(function (p) { var x = (at(p.on) + .5) * bw; return '<path d="M' + x.toFixed(1) + ' 14V150" stroke="#B4521F" stroke-dasharray="4 3"/><text x="' + Math.min(x + 4, 540).toFixed(1) + '" y="22" font-size="13" fill="#B4521F">New price</text>'; }).join("") + "</svg>";
    var taps = r.taps || {}, asked = ["messenger", "viber", "whatsapp", "call"].reduce(function (s, k) { return s + num(taps[k]); }, 0), opens = list.reduce(function (s, d) { return s + d[1]; }, 0), CAME = o.came;
    var came = Object.keys(r.came || {}).map(function (k) { return [CAME[k] || "Other", num(r.came[k])]; }).sort(function (a, b) { return b[1] - a[1]; }), row = function (a) { return "<tr>" + a.map(function (x, n) { return "<td" + (n && typeof x === "number" ? ' class="num"' : "") + ">" + esc(String(x)) + "</td>"; }).join("") + "</tr>"; };
    var fig = function (n, label) { return "<div><b>" + esc(String(n)) + "</b><span>" + esc(label) + "</span></div>"; };
    return '<article class="mk-report"><header class="print-brand"><b>SEA ESTATES</b><span>' + esc(o.day(o.today)) + "</span></header><h1>What we did for your property</h1><p><b>" + esc(l.title || "") + "</b>" + (r.code ? " (" + esc(r.code) + ")" : "") + "<br>" + esc([l.barangay, l.city].filter(Boolean).join(", ")) + (o.price ? "<br>" + esc(o.price) : "") + "</p>" +
      '<div class="mk-report-sums">' + fig(opens, "times the page was opened in the last 90 days") + fig(asked + num(taps.form) + num(taps.viewing), "taps to call, write or book a viewing") + fig(num(r.questions), num(r.questions) === 1 ? "person asked about it" : "people asked about it") + fig(num(r.viewings), num(r.viewings) === 1 ? "viewing" : "viewings") + "</div>" +
      "<h2>People who opened the page, each week</h2>" + (opens ? chart : "<p>Nobody has opened it yet in these 90 days.</p>") +
      "<h2>Where we posted it</h2>" + ((r.posts || []).length ? "<table><thead><tr><th>Day</th><th>Place</th><th>By</th></tr></thead><tbody>" + r.posts.map(function (p) { return row([o.day(p.at), (W.channel(p.channel) || { label: o.old(p.channel) }).label, p.by || "Our team"]); }).join("") + "</tbody></table>" : "<p>It is on our website. It has not been posted anywhere else yet.</p>") +
      (came.length ? "<h2>Where visitors came from</h2><table><tbody>" + came.map(row).join("") + "</tbody></table>" : "") +
      (marks.length || (r.prices || []).length ? "<h2>Price changes</h2><table><tbody>" + r.prices.map(function (p) { return row([o.day(p.on), o.money(p.from) + " to " + o.money(p.to)]); }).join("") + "</tbody></table>" : "") +
      '<p class="print-foot">Counted by our website: one opening for each visitor a day. Calls and walk-ins that did not start on the website are not in it.' + (o.legal ? "<br>" + esc(o.legal) : "") + "</p></article>";
  }

  /* ---------------- the page ---------------- */
  function page(app) {
    var esc = app.esc, icon = app.icon, bound = false, pageOf = PAGES.byKey;
    var board = { of: "", links: [], week: null, places: [], drops: {}, chats: [], off: false, at: 0 }, links = {}, asking = {}, drawn = { key: "", url: "", blob: null };
    var ui = { pick: "", channel: "", moment: "", lang: "", size: "", photo: 0, monthly: false, label: "", day: "", body: null, more: false, q: "", postId: "", chat: null, about: "", busy: "" };
    function $(s, at) { return (at || document).querySelector(s); }
    function st() { return app.state(); }
    function who() { var me = app.me() || {}; return { me: String(me.id || ""), office: app.office(), broker: me.role === "broker" }; }
    function posts() { return (st().ads || []); }
    function listings() { return app.listings(); }
    function fb() { return board.page || {}; } // is the company's Facebook Page linked, and how fast should we answer
    function missing(e) { return /does not exist|schema cache|PGRST20|could not find|42883/i.test(String((e && ((e.code || "") + " " + (e.message || e))) || "")); }
    function say(e) { return esc(app.friendly(String((e && e.message) || e))); }
    function lang() { return ui.lang || st().marketLang || "tag"; }
    var FMT = { price: app.price, money: app.money, pays: app.pays };

    async function load() {
      if (!app.may()) return true;
      var mine = who().me;
      try {
        var got = await Promise.all([app.call("market_board", { p_days: 30 }), app.call("chats_waiting")]);
        if (who().me !== mine) return true;
        board = Object.assign({ of: mine, off: false, at: Date.now() }, { links: got[0].links || [], week: got[0].week || null, places: got[0].places || [], drops: got[0].drops || {}, page: got[0].page || {}, chats: got[1] || [] });
      } catch (e) {
        if (!missing(e)) throw e;
        board = { of: mine, links: [], week: null, places: [], drops: {}, chats: [], off: true, at: Date.now() }; // before migration 0034
      }
      return true;
    }

    /* ---------- what can be shared ---------- */
    function sites() { return app.sites().filter(function (r) { return r.state === "live" && r.slug; }); }
    function item(pick) {
      var p = String(pick || "").split("|"), l, s;
      if (p[0] === "listing") { l = listings().filter(function (x) { return x.id === p[1]; })[0]; return l ? Object.assign(itemOf(l, FMT, board.drops[l.id]), { raw: l }) : null; }
      if (p[0] === "agent") { s = sites().filter(function (x) { return x.slug === p[1]; })[0]; return s ? { kind: "agent", key: s.slug, title: s.name, town: "", photos: s.photo ? [s.photo] : [], live: true, path: "/agents/" + s.slug, land: "/assets/land/towns/batangas.webp" } : null; }
      l = pageOf(p[0], p[1] || ""); return l ? itemOfPage(l) : null;
    }
    function groups() {
      var row = function (kind, key, title, sub, more) { return Object.assign({ id: kind + "|" + key, title: title, sub: sub }, more || {}); }, live = listings().filter(function (l) { return l.isPublished; }), all = PAGES.PAGES.filter(function (p) { return !p.whenOpen || app.reportOpen(); });
      return [{ id: "mk-list", title: "Listings on the website", rows: live.map(function (l) { var it = itemOf(l, FMT, board.drops[l.id]), bar = app.problem(l), last = posts().filter(function (a) { return a.listingId === l.id && a.status === "posted"; }).map(function (a) { return a.postedAt || ""; }).sort().pop(); return row("listing", l.id, it.title, [it.code, it.price].filter(Boolean).join(", "), { flag: bar ? "Cannot be advertised yet" : last ? "Last posted " + app.when(last) : "Not posted yet", late: !!bar }); }) },
        { id: "mk-serv", title: "Services", rows: all.filter(function (p) { return p.kind === "service"; }).map(function (p) { return row("service", p.key, p.title.replace(/ in Batangas$/, ""), "", { find: p.key + " " + p.text }); }) },
        { id: "mk-tool", title: "Free tools and pages", rows: all.filter(function (p) { return p.kind !== "service"; }).map(function (p) { return row(p.kind, p.key, p.kind === "home" ? "Our home page" : p.title, "", { find: p.key.replace(/-/g, " ") + " " + p.text }); }) },
        { id: "mk-site", title: "Agent pages", rows: sites().map(function (s) { return row("agent", s.slug, s.name, app.role(s.role)); }) },
        { id: "mk-town", title: "Towns", rows: PAGES.TOWNS.reduce(function (a, t) { a.push(row("town", t, "Homes in " + PAGES.townName(t), "")); return a; }, []) },
        { id: "mk-cost", title: "What a lot costs in a town", rows: PAGES.TOWNS.map(function (t) { return row("tool", "town-prices." + t, "Prices in " + PAGES.townName(t), ""); }) }
      ].map(function (g) { return ui.q ? Object.assign({}, g, { rows: g.rows.filter(function (r) { return (r.title + " " + r.sub + " " + (r.find || "")).toLowerCase().indexOf(ui.q) >= 0; }) }) : g; }).filter(function (g) { return g.rows.length; });
    }

    /* ---------- the short link ---------- */
    function site() { return location.origin; }
    function target(it, moment) { return moment === "sold" && it.kind === "listing" ? ["service", "sell"] : [it.kind, it.key]; } // a sold home sends owners to "sell yours"
    function plain(it, moment) { var t = target(it, moment); return site() + PAGES.pathOf(t[0], t[1]); }
    /* The link that remembers this person, this place and this post. Until it is there the full address stands in. */
    function linkFor(it, moment, channel, piece, post) {
      var t = target(it, moment), key = [t[0], t[1], channel, piece, post].join("|");
      if (links[key]) return links[key];
      if (!asking[key] && app.real() && !board.off) {
        asking[key] = true;
        app.call("share_link_make", { p_kind: t[0], p_key: t[1], p_channel: channel, p_piece: piece, p_post: post }).then(function (code) { links[key] = { code: code, url: site() + "/s/" + code }; settle(); }, function (e) { links[key] = { code: "", url: plain(it, moment), error: say(e) }; settle(); });
      }
      return { code: "", url: plain(it, moment), wait: app.real() && !board.off };
    }
    function settle() { if (!$("[data-market]")) return; var t = $("#mk-words"), typing = t && document.activeElement === t; if (typing) { var c = choice(); if (ui.body == null) t.value = c.ready.body; return; } redraw(); }

    /* ---------- the choices, and what follows from them ---------- */
    function choice() {
      var it = item(ui.pick), moments = it ? W.momentsOf(it) : [], channel = ui.channel || st().marketChannel || "page", print = !!W.PRINTS.filter(function (p) { return p.id === channel; })[0], place = W.channel(channel) || W.CHANNELS[0];
      if (!it) return null;
      var moment = moments.some(function (m) { return m[0] === ui.moment; }) ? ui.moment : it.kind === "listing" ? (moments[0] || ["again"])[0] : "", pre = W.presell(it), size = print ? channel : ui.size || place.size;
      var o = { lang: lang(), moment: moment || "again", channel: place.id, when: moment === "open" && ui.day ? dayWords(ui.day, lang()) : "", drawing: ui.label === "drawing" ? true : ui.label === "photo" ? false : null };
      if (ui.monthly && it.amount && it.offer === "sale") o.monthly = app.monthly(it.amount);
      if (!ui.postId) ui.postId = "ad-" + Date.now() + "-" + Math.floor(Math.random() * 99999);
      var link = linkFor(it, moment, place.id, print ? channel : size, ui.postId); o.link = link.url;
      var ready = W.words(it, o), body = ui.body == null ? ready.body : ui.body;
      return { it: it, moments: moments, moment: moment, place: place, print: print, size: size, o: o, link: link, ready: ready, body: body, changed: ui.body != null && W.changed(ui.body, ready.body), legal: it.raw ? app.legal(it.raw) : app.legalOffice(), needLabel: pre && !ui.label && it.photos.length > 0, pre: pre };
    }
    function dayWords(iso, l) {
      var d = new Date(iso + "T00:00:00"), en = d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
      if (l === "en") return "on " + en;
      var D = ["Linggo", "Lunes", "Martes", "Miyerkules", "Huwebes", "Biyernes", "Sabado"], M = ["Enero", "Pebrero", "Marso", "Abril", "Mayo", "Hunyo", "Hulyo", "Agosto", "Setyembre", "Oktubre", "Nobyembre", "Disyembre"];
      return l === "fil" ? "sa " + D[d.getDay()] + ", ika-" + d.getDate() + " ng " + M[d.getMonth()] : "sa " + en;
    }
    function needsYes(c) { return c.changed && !who().office && !who().broker; }
    function view(c) {
      var ph = c.it.photos, order = ph.length ? [ph[ui.photo] || ph[0]].concat(ph.filter(function (x, i) { return i !== ui.photo; })) : [], who1 = c.it.raw ? app.person(c.it.raw) : app.person(null);
      return { text: Object.assign(W.onPicture(c.it, c.o), { turnoverWords: c.it.turnover }), photos: order, land: c.it.land || "", legal: String(c.legal || "").split(". ")[0].replace(/\.?$/, ""), phone: who1.phone, who: who1.name, link: c.link.url, about: c.it.raw && c.size === "flyer" ? String(c.it.raw.description || "").replace(/\s+/g, " ").slice(0, 420) : "" };
    }

    /* ---------- drawing the page ---------- */
    function chips(name, list, now, label) {
      return '<fieldset class="mk-ask"><legend>' + esc(label) + '</legend><div class="mk-chips">' + list.map(function (x) { return '<button type="button" class="office-chip" data-mk-set="' + name + "|" + esc(x[0]) + '" aria-pressed="' + (x[0] === now) + '">' + esc(x[1]) + "</button>"; }).join("") + "</div></fieldset>";
    }
    function btn(act, words, ic, main, extra) { return '<button type="button" class="btn ' + (main ? "btn-primary" : "btn-ghost") + '" data-mk-do="' + act + '"' + (extra || "") + ">" + (ic ? icon(ic, 15) + " " : "") + esc(words) + "</button>"; }
    function sends() { try { return !!(navigator.canShare && navigator.canShare({ files: [new File([""], "a.jpg", { type: "image/jpeg" })] })) && window.matchMedia("(pointer: coarse)").matches; } catch (e) { return false; } }
    function kitHTML() {
      var c = choice(), R = app.records(), back = '<button type="button" class="btn btn-ghost office-back" data-mk-back>' + icon("back", 16) + " Back to the list</button>";
      if (!c) return back + app.clients().empty("Pick something to share", "Every listing, service, free tool and town has its own page, picture and words.", "");
      var it = c.it, l = it.raw, bar = l ? app.problem(l) : "", shown = MAIN.concat(ui.more || MAIN.indexOf(c.place.id) < 0 ? W.CHANNELS.map(function (x) { return x.id; }).filter(function (x) { return MAIN.indexOf(x) < 0; }) : []);
      var html = back + '<div class="office-item-head"><div><h2>' + esc(it.title) + "</h2><p>" + esc([it.code, it.price, [it.barangay, it.town].filter(Boolean).join(", ")].filter(Boolean).join(" · ") || site().replace(/^https?:\/\//, "") + (it.path || "")) + "</p></div></div>";
      if (bar || (l && !it.live)) return html + R.next(bar ? { title: "It cannot be advertised yet", text: bar, late: true } : { title: "Put it on the website first", text: "Then it has a page that a post can open." }, app.canEdit(l) ? '<button type="button" class="btn btn-primary" data-office-open="listing|' + esc(l.id) + '">Open the listing</button>' : "");
      html += '<fieldset class="mk-ask"><legend>Where does it go?</legend><div class="mk-chips">' + shown.map(function (id) { return [id, W.channel(id).label]; }).concat(W.PRINTS.map(function (p) { return [p.id, p.label]; })).map(function (x) { return '<button type="button" class="office-chip" data-mk-set="channel|' + x[0] + '" aria-pressed="' + ((c.print ? c.size : c.place.id) === x[0]) + '">' + esc(x[1]) + "</button>"; }).join("") +
        (shown.length < W.CHANNELS.length ? '<button type="button" class="office-chip mk-more" data-mk-do="more">More places</button>' : "") + "</div></fieldset>";
      if (c.moments.length > 1) html += chips("moment", c.moments, c.moment, "What is the news?");
      if (c.moment === "open") html += '<div class="field mk-day"><label for="mk-day">Which day can people come?</label><input class="input" type="date" id="mk-day" min="' + app.today() + '" value="' + esc(ui.day) + '"></div>';
      html += chips("lang", W.LANGS, lang(), "Language");

      // The picture, with what can be changed on it.
      var ph = it.photos, opt = "";
      if (!c.print) opt += chips("size", SIZES, c.size, "Shape");
      if (ph.length > 1) opt += '<fieldset class="mk-ask"><legend>Photo</legend><div class="mk-photos">' + ph.slice(0, 12).map(function (u, i) { return '<button type="button" data-mk-set="photo|' + i + '" aria-pressed="' + (i === ui.photo) + '" aria-label="Photo ' + (i + 1) + '"><img src="' + esc(u) + '" alt="" loading="lazy"></button>'; }).join("") + "</div></fieldset>";
      if (ph.length && it.kind === "listing") opt += '<div class="field"><label for="mk-label">What is on the photo?</label><select class="input" id="mk-label">' + [["", c.pre ? "Choose one" : "Say nothing about it"], ["photo", "The real place, as it is now"], ["drawing", "A drawing of what it will be"]].map(function (x) { return '<option value="' + x[0] + '"' + (ui.label === x[0] ? " selected" : "") + ">" + x[1] + "</option>"; }).join("") + "</select>" + (c.needLabel ? '<p class="field-hint">Pre-selling must say if the picture is a photo or a drawing.</p>' : "") + "</div>";
      if (it.amount && it.offer === "sale" && ["sold", "reserved"].indexOf(c.moment) < 0) opt += '<label class="pms-check"><input type="checkbox" id="mk-monthly"' + (ui.monthly ? " checked" : "") + "> Show about how much a month</label>";
      html += '<div class="mk-look mk-' + c.size + '"><div class="mk-picture"><img id="mk-img" alt="The picture for this post"' + (drawn.key === drawKey(c) && drawn.url ? ' src="' + drawn.url + '"' : "") + '><p class="dim" id="mk-wait" role="status">Making the picture…</p></div><div class="mk-side">' + opt + "</div></div>";
      setTimeout(draw, 0);

      if (c.print) {
        return html + '<div class="office-buttons">' + btn("print", "Print it", "print", true, c.needLabel ? " disabled" : "") + btn("save", "Download the file", "download", false, c.needLabel ? " disabled" : "") + "</div>" +
          '<p class="dim">' + esc(W.channel(c.size).note) + ". The code on it opens " + esc(it.kind === "listing" ? "this property" : "this page") + " and counts every scan. It keeps the address of today, so print a large number only once you have your own web address.</p>" + posted(c);
      }
      html += '<div class="field mk-text"><label for="mk-words">The words</label><textarea class="input" id="mk-words" rows="9">' + esc(c.body) + '</textarea></div><p class="dim mk-legal">Added below them, always: ' + esc(c.legal) + "</p>";
      if (c.ready.comment) html += '<div class="mk-comment"><p><b>First comment, right after you post</b><span id="mk-comment">' + esc(c.ready.comment) + "</span></p>" + btn("comment", "Copy", "copy") + "</div>";
      if (c.link.error) html += '<p class="dim" role="status">The short link could not be made (' + c.link.error + "). The full address is used, so this post is not counted by itself.</p>";
      return html + '<div id="mk-acts">' + acts(c) + "</div>";
    }
    function acts(c) {
      var no = c.needLabel ? " disabled" : "", html;
      if (needsYes(c)) return '<div class="office-buttons">' + btn("ask", "Ask my broker to read it", "users", true) + btn("ready", "Use the ready words again") + '</div><p class="dim">You changed the words, so your broker says yes first. The ready words can go out right away.</p>';
      html = '<div class="office-buttons">' + (sends() ? btn("send", "Share the picture and the words", "share", true, no) + btn("save", "Save the picture", "download", false, no) + btn("copy", "Copy the words", "copy", false, no) : btn("save", "Download the picture", "download", true, no) + btn("copy", "Copy the words", "copy", false, no)) +
        (c.place.photos && c.it.photos.length ? btn("photos", "Download " + plural(Math.min(20, c.it.photos.length), "photo"), "download", false, no) : "") + btn("link", "Copy only the link", "link") + (c.changed ? btn("ready", "Use the ready words again") : "") + "</div>";
      if (c.place.id === "page" && fb().on) html += '<div class="mk-page"><p><b>' + (who().office ? "Put it on our Facebook Page from here" : "Ask the office to put it on our Facebook Page") + '</b></p><div class="field"><label for="mk-at">When (empty: right away)</label><input class="input" type="datetime-local" id="mk-at"></div>' + btn("page", who().office ? "Put it on our Page" : "Ask the office", "globe", false, no) + "</div>";
      return html + posted(c);
    }
    function posted(c) {
      return '<div class="mk-posted"><p><b>' + (c.print ? "Is it up?" : "Did you post it?") + "</b> Write it down, and you see here what it brought.</p><div>" + btn("posted", c.print ? "Yes, it is up" : "Yes, I posted it", "check") + btn("later", "Keep it for later") + "</div></div>" +
        (!c.print && window.SEA_MARKET_KIT && window.SEA_MARKET_KIT.videoKind() && c.it.photos.length > 1 ? '<details class="office-fold"><summary><span>A short video from the photos (a test)</span></summary><p class="dim">About 12 seconds, tall, without sound. Leave this page open while it is made. Look at it on your phone before you post it.</p>' + btn("video", "Make the video", "play") + '<p id="mk-video" role="status"></p></details>' : "") +
        (c.it.kind === "listing" ? '<p class="mk-owner">' + btn("report", "Print the report for its owner", "doc") + "</p>" : "");
    }

    /* The picture is made after the page is drawn, and again only when something on it changed. */
    function drawKey(c) { return JSON.stringify([c.it.kind, c.it.key, c.size, c.o, ui.photo, c.print ? c.link.url : ""]); }
    var drawing = 0;
    async function draw() {
      var c = choice(), img = $("#mk-img"); if (!c || !img || !window.SEA_MARKET_KIT) return;
      var key = drawKey(c), mine = ++drawing;
      if (drawn.key === key && drawn.url) { show(); return; }
      if (c.print && c.link.wait) return; // the code on it needs the short link: settle() comes back here
      try {
        var made = await window.SEA_MARKET_KIT.make(c.size, view(c)), blob = await window.SEA_MARKET_KIT.blob(made.canvas);
        if (mine !== drawing) return;
        if (drawn.url) URL.revokeObjectURL(drawn.url);
        drawn = { key: key, blob: blob, url: URL.createObjectURL(blob), missing: made.missing }; show();
      } catch (e) { var w = $("#mk-wait"); if (mine === drawing && w) w.textContent = "The picture could not be made. Use the photos of the listing."; }
    }
    function show() { var img = $("#mk-img"), w = $("#mk-wait"); if (img) { img.src = drawn.url; img.classList.add("ok"); } if (w) { w.textContent = drawn.missing ? "The photos did not load, so the picture has none." : ""; } }

    function weekHTML() {
      var w = W.week(listings(), posts(), Date.now()), n = w.filter(function (x) { return x.done; }).length;
      return '<section class="mk-week" aria-label="This week"><p><b>This week</b> <span>' + n + " of 3 posted</span></p><ul>" + w.map(function (x) {
        var p = x.kind === "listing" ? item("listing|" + x.key) : x.key ? pageOf(x.kind, x.key) : null;
        return "<li" + (x.done ? ' class="ok"' : "") + "><i>" + (x.done ? icon("check", 16) : "") + "</i><div><span>" + esc(x.label) + "</span><b>" + esc(x.done ? "Posted" : p ? p.title.replace(/ in Batangas$/, "") : "No listing on the website yet") + "</b></div>" + (x.done || !p ? "" : '<button type="button" class="btn btn-ghost" data-mk-open="' + esc(x.kind + "|" + x.key) + '" aria-label="' + esc("Make a post about " + p.title) + '">Make it</button>') + "</li>";
      }).join("") + "</ul></section>";
    }
    function makeHTML() {
      var g = groups(), P = app.clients(), first = g[0] && g[0].rows[0], here = ui.pick || (first && first.id) || "";
      if (!ui.pick && here) { var picked = here; ui.pick = here; var h = P.split(list(g, picked), kitHTML(), false, "What to share"); ui.pick = ""; return h; }
      return P.split(list(g, here), kitHTML(), !!ui.pick, "What to share");
    }
    // A post needs a page to lead to, so say it when no listing has one yet.
    function noneLive() {
      var off = listings().filter(function (l) { return ["sold", "removed"].indexOf(l.status) < 0; }).length;
      return ui.q || listings().some(function (l) { return l.isPublished; }) ? "" : '<div class="mk-none"><p><b>No listing is on the website yet.</b> ' + (off ? "A post needs a page to lead to. Put a listing on the website first." : "Add one, then make its post here.") + '</p><button type="button" class="btn btn-ghost" data-office-go="listings">Open Listings</button></div>';
    }
    function list(g, here) { return noneLive() + (g.length ? app.records().rowList(g, { open: "data-mk-open", here: here, more: "data-mk-rows", all: app.rowsShown() }) : '<p class="dim">Nothing matches. Try a shorter word.</p>'); }

    /* ---------- chats: add a customer, ready answers ---------- */
    function chatsHTML() {
      var c = ui.chat = ui.chat || { text: "", name: "", phone: "", where: "marketplace", about: "" }, live = listings().filter(function (l) { return l.isPublished; }), opt = function (v, t, now) { return '<option value="' + esc(v) + '"' + (v === now ? " selected" : "") + ">" + esc(t) + "</option>"; };
      var pickOne = function (id, now, none) { return '<select class="input" id="' + id + '">' + opt("", none, now) + live.map(function (l) { return opt(l.id, [l.code, l.title].filter(Boolean).join(", "), now); }).join("") + "</select>"; };
      var add = '<section class="mk-box"><h2>Add a customer from a chat</h2><p class="dim">For Marketplace, groups and your own Messenger, which we cannot see. Copy the chat, with the name, and paste it here.</p>' +
        '<div class="field"><label for="mk-chat">The chat</label><textarea class="input" id="mk-chat" rows="5" placeholder="Paste it here">' + esc(c.text) + '</textarea></div><div class="grid grid-2"><div class="field"><label for="mk-name">Name</label><input class="input" id="mk-name" autocomplete="off" value="' + esc(c.name) + '"></div><div class="field"><label for="mk-phone">Mobile number</label><input class="input" id="mk-phone" type="tel" inputmode="tel" autocomplete="off" value="' + esc(c.phone) + '"></div>' +
        '<div class="field"><label for="mk-where">Where was the chat?</label><select class="input" id="mk-where">' + CHATS.map(function (x) { return opt(x[0], x[1], c.where); }).join("") + '</select></div><div class="field"><label for="mk-about">About which property?</label>' + pickOne("mk-about", c.about, "Not about one property") + "</div></div>" +
        '<p class="lc-error" role="alert" id="mk-chat-error"></p><div class="office-buttons">' + btn("addchat", "Add the customer", "plus", true) + '</div><p class="dim">The customer goes to the broker who handles the property. Your name stays on the record.</p></section>';
      var l = live.filter(function (x) { return x.id === ui.about; })[0] || live[0], it = l && itemOf(l, FMT, board.drops[l.id]), link = it && linkFor(it, "", "messenger", "words", "");
      var say2 = '<section class="mk-box"><h2>Ready answers</h2>' + (!it ? '<p class="dim">Put a listing on the website first. The answers come from its record.</p>' : '<div class="field"><label for="mk-answers">About which property?</label><select class="input" id="mk-answers">' + live.map(function (x) { return opt(x.id, [x.code, x.title].filter(Boolean).join(", "), l.id); }).join("") + "</select></div>" + chips("lang", W.LANGS, lang(), "Language") +
        '<ul class="mk-answers">' + W.answers(it, lang(), link.url).map(function (a) { return "<li><div><b>" + esc(a.title) + "</b><p>" + esc(a.text) + '</p></div><button type="button" class="btn btn-ghost" data-mk-answer="' + a.id + '" aria-label="' + esc("Copy the answer to: " + a.title) + '">' + icon("copy", 15) + " Copy</button></li>"; }).join("") + '</ul><p class="dim">From the listing itself. When the price or the papers change, change them on the listing.</p>') + "</section>";
      return '<div class="mk-two">' + add + say2 + "</div>";
    }

    /* ---------- what it brought ---------- */
    function broughtHTML() {
      if (board.off) return app.clients().empty("Not switched on yet", app.notReady("Counting what each post brings", "migration 0034"), "") + app.sourcesHTML();
      var R = app.records(), rows = places(board.links), n = function (v) { return v || '<span class="dim">none</span>'; };
      return (board.week ? "<h2>The last 7 days</h2>" + R.figures(weekFigures(board.week, fb().answerMinutes)) : "") + '<section class="card card-pad mb-24"><h2>What each place brought in 30 days</h2>' + (rows.length ? '<div class="table-wrap"><table class="data"><thead><tr><th>Place</th><th class="num">Opened the link</th><th class="num">Tapped to call or write</th><th class="num">Leads</th><th class="num">Viewings</th><th class="num">Sold</th></tr></thead><tbody>' +
        rows.map(function (r) { return "<tr><td><b>" + esc(r.label) + "</b></td>" + [r.visits, r.contacts, r.leads, r.viewings, r.sold].map(function (v) { return '<td class="num">' + n(v) + "</td>"; }).join("") + "</tr>"; }).join("") + "</tbody></table></div>" : '<p class="dim">Nobody has opened one of your links yet. Make a post, and its link is counted here.</p>') + "</section>" + app.sourcesHTML();
    }

    function render() {
      var show = st().adsShow || "make", n = posts().length, wait = posts().filter(function (a) { return answers(a, who()) || a.approval === "no"; }).length;
      if (["make", "ads", "chats", "from"].concat(who().office ? ["page"] : []).indexOf(show) < 0) show = "make";
      var html = '<div class="office-clients office-money office-market" data-market data-ads><div class="office-show-row">' + app.records().shows("Parts of Market", "data-ads-show", show, [["make", "Make a post", null, true], ["ads", "Your posts" + (wait ? ", " + wait + " to look at" : ""), n, true], ["chats", "From a chat", null, true], ["from", "What it brought", null, true]].concat(who().office ? [["page", "Our Page", null, true]] : [])) + (show === "ads" && n ? app.adsMore() : "") + "</div>";
      if (show === "make") html += weekHTML() + '<div class="office-look"><label class="field"><span>Search</span><input class="input" id="mk-search" type="search" placeholder="Listing, service or town" autocomplete="off" value="' + esc(ui.q) + '"></label></div><div id="mk-results">' + makeHTML() + "</div>";
      else html += show === "ads" ? '<div id="ads-results">' + app.adsListHTML() + "</div>" : show === "chats" ? '<div id="mk-chats">' + chatsHTML() + "</div>" : show === "page" ? '<div id="mk-page">' + pageHTML() + "</div>" : broughtHTML();
      return html + "</div>";
    }
    function redraw() { var show = st().adsShow || "make"; if (show === "make" && $("#mk-results")) app.swap("#mk-results", "market", makeHTML()); else if (show === "chats" && $("#mk-chats")) app.swap("#mk-chats", "market", chatsHTML()); else if (show === "page" && $("#mk-page")) app.swap("#mk-page", "market", pageHTML()); }

    /* ---------- the company's Facebook Page (office only) ---------- */
    var SWITCHES = [["on", "Chats and questions come in here", "Each one becomes a customer and goes to the broker who handles the property."], ["answers", "A first answer goes out by itself", "In seconds, with the facts of the listing. It says that it is automatic, and stops when one of you answers."],
      ["comments", "A question under a post gets a private message", "One for each person and post. Facebook allows no more."], ["brokersPost", "Brokers put posts of their team on the Page themselves", "Off: they ask, and you put it there."]];
    async function readPage(force) {
      if (ui.pageBusy || (ui.page && !force)) return; ui.pageBusy = true;
      try { ui.page = await app.pageCall("status", {}); } catch (e) { ui.page = { keys: {}, page: null, missing: [], none: true, problem: String((e && e.message) || e) }; }
      ui.pageBusy = false; redraw();
    }
    function pageHTML() {
      var P = app.clients(), R = app.records(), s = ui.page, f = Object.assign({ on: false, answers: true, comments: true, brokersPost: false, answerMinutes: 30 }, fb()), btn1 = function (act, words, main, pic) { return '<button type="button" class="btn ' + (main ? "btn-primary" : "btn-ghost") + '" data-mk-do="' + act + '">' + (pic ? icon(pic, 15) + " " : "") + esc(words) + "</button>"; };
      if (board.off) return P.empty("Not switched on yet", app.notReady("The link with your Facebook Page", "migration 0034"), "");
      if (!s) { readPage(); return '<p class="dim" role="status">Asking Facebook…</p>'; }
      var linked = !!s.page && !s.problem && !(s.missing || []).length, html = "";
      if (linked) html += R.next({ title: f.on ? "Your Page is linked and switched on" : "Your Page is linked. Switch it on below", text: s.page.name + (f.on ? ". Chats and questions under a post come in under Leads." : ". Nothing comes in or goes out yet.") }, (s.page.link ? '<a class="btn btn-ghost" target="_blank" rel="noopener" href="' + esc(s.page.link) + '">' + icon("globe", 15) + " Open the Page</a>" : "") + btn1("pageagain", "Check again", false, "refresh"));
      else if (s.page && !s.problem) html += R.next({ title: "One step left: ask Facebook to tell us about chats", text: "The key works for " + s.page.name + ". Facebook does not send us its chats and questions yet." }, btn1("pagelink", "Link the Page", true) + btn1("pageagain", "Check again", false, "refresh"));
      else html += R.next({ title: s.keys && s.keys.page ? "The link with your Page does not work" : "Your Facebook Page is not linked yet", text: (s.problem && !s.none ? s.problem + " " : "") + "Until then everything on this page works by copy and paste, and chats stay in Messenger.", late: !!(s.keys && s.keys.page) }, btn1("pageagain", "Check again", false, "refresh"));
      if (!linked) {
        var done = function (ok, title, text) { return "<li" + (ok ? ' class="ok"' : "") + "><i>" + (ok ? icon("check", 15) : "") + "</i><div><b>" + esc(title) + "</b><p>" + text + "</p></div></li>"; }, k = s.keys || {}, url = app.webhook();
        html += '<section class="office-form mk-steps"><h2>How to link it, once</h2><ol>' +
          done(k.page && k.secret && k.verify, "Make an app for your Page at Meta for Developers", 'Open <a href="https://developers.facebook.com/apps" target="_blank" rel="noopener">developers.facebook.com/apps</a> with the account that runs the Page. Make a Business app and add Messenger and Webhooks to it.') +
          done(k.page && k.secret && k.verify, "Save its three keys with the website’s services", "The key of the Page (META_PAGE_TOKEN), the app secret (META_APP_SECRET), and a word you make up (META_VERIFY_TOKEN). They go in Supabase, under Edge Functions, Secrets. Never send them in a chat.") +
          done(false, "Tell Facebook where to send chats", 'In Webhooks, choose Page and paste this address with your own word:<span class="bk-copy"><input class="input" id="mk-hook" readonly value="' + esc(url) + '" aria-label="Address for Facebook">' + btn1("hook", "Copy", false, "copy") + "</span>") +
          done(linked, "Come back here and press Check again", "Then this page asks you to link the Page.") + "</ol></section>";
      }
      html += '<section class="office-form mk-switches"><h2>What it may do</h2>' + SWITCHES.map(function (x) {
        var off = x[0] === "on" && !linked && !f.on;
        return '<label class="office-switch-row"><input type="checkbox" id="mk-fb-' + x[0] + '"' + (f[x[0]] ? " checked" : "") + (off ? " disabled" : "") + "><span><b>" + esc(x[1]) + "</b><span>" + esc(x[2]) + (off ? " Link the Page first." : "") + "</span></span></label>"; }).join("") +
        '<div class="field mk-goal"><label for="mk-fb-answerMinutes">One of you answers within</label><select class="input" id="mk-fb-answerMinutes">' + [15, 30, 60, 120, 240].map(function (m) { return '<option value="' + m + '"' + (Number(f.answerMinutes) === m ? " selected" : "") + ">" + (m < 60 ? m + " minutes" : plural(m / 60, "hour")) + "</option>"; }).join("") + '</select><span class="field-hint">In office hours. After that the chat shows as late on Today.</span></div>' +
        (f.on || linked ? '<p class="dim">Switch off the instant reply in Meta Business Suite, or people get two first answers.</p>' : "") + '<div class="office-buttons office-save">' + btn1("pagesave", "Save", linked && !f.on, "check") + "</div></section>";
      return html;
    }
    async function pageAct(kind) {
      try {
        if (kind === "hook") return app.copy(app.webhook(), "Address copied");
        if (kind === "pageagain") { ui.page = null; return redraw(); }
        if (kind === "pagelink") { ui.page = await app.pageCall("link", {}); app.toast("Your Page is linked."); return redraw(); }
        var v = {}; SWITCHES.forEach(function (x) { v[x[0]] = !!$("#mk-fb-" + x[0]).checked; }); v.answerMinutes = Number($("#mk-fb-answerMinutes").value) || 30;
        await app.setting("facebookPage", v); board.page = Object.assign({}, board.page, v); app.toast(v.on ? "Saved. New chats come in here from now on." : "Saved."); redraw();
      } catch (e) { app.toast(say(e), "err"); }
    }

    /* ---------- the chat of one customer, on their page ---------- */
    var talks = {}, INBOX = "https://business.facebook.com/latest/inbox";
    function talkOf(id) { return (talks[id] = talks[id] || { at: 0, data: null, draft: "", error: "", busy: false }); }
    function hasTalk(l) { return !board.off && (l.channel === "messenger" || board.chats.some(function (c) { return c.lead === l.id; })); }
    function talkWaits(l) { return hasTalk(l) && board.chats.some(function (c) { return c.lead === l.id; }); }
    async function readTalk(l) {
      var t = talkOf(l.id); if (t.busy) return; t.busy = true;
      try { t.data = await app.call("chat_of_lead", { p_lead: l.id }); t.error = ""; } catch (e) { t.error = missing(e) ? "" : String((e && e.message) || e); }
      t.busy = false; t.at = Date.now(); drawTalk(l);
    }
    function drawTalk(l) {
      var box = $('[data-mk-talk="' + String(l.id).replace(/["\\]/g, "") + '"]'); if (!box) return;
      var list = $(".mk-talk-list", box), typing = document.activeElement && document.activeElement.id === "mk-talk-text";
      if (typing && list) list.outerHTML = talkList(l); else box.innerHTML = talkHTML(l);
      list = $(".mk-talk-list", box); if (list) list.scrollTop = list.scrollHeight;
    }
    function talkList(l) {
      var t = talkOf(l.id), d = t.data;
      if (!d) return '<div class="mk-talk-list"><p class="dim" role="status">' + esc(t.error ? "The chat could not load. " + t.error : t.at ? "There is no chat with them here." : "Getting the chat…") + "</p></div>";
      return '<div class="mk-talk-list" tabindex="0" role="log" aria-label="Chat with ' + esc(l.name || "the customer") + '">' + (d.messages || []).map(function (m) {
        return '<div class="mk-say mk-say-' + esc(m.way) + '"><p>' + esc(m.body) + "</p><span>" + esc((m.way === "in" ? (m.kind === "comment" ? "Asked under a post" : "") : m.way === "auto" ? "Automatic" : m.by || "From Facebook’s inbox") + (m.way === "in" && m.kind !== "comment" ? "" : ", ") + app.when(m.at)) + "</span></div>"; }).join("") + "</div>";
    }
    function talkHTML(l) {
      var t = talkOf(l.id), d = t.data, html = '<div class="mk-talk-head"><h3>Chat on Messenger</h3><a href="' + INBOX + '" target="_blank" rel="noopener">Open it in Facebook</a></div>' + talkList(l);
      if (!d || !app.canLead(l)) return html;
      var hours = d.last_in_at ? (Date.now() - Date.parse(d.last_in_at)) / 3600000 : 9999, home = listings().filter(function (x) { return x.id === l.listingId; })[0];
      if (hours > 168) return html + '<p class="dim">Facebook lets us answer for 7 days after somebody writes. Call them instead.</p>';
      html += '<div class="mk-talk-box"><div class="field"><label for="mk-talk-text">Your answer</label><textarea class="input" id="mk-talk-text" rows="3" maxlength="1900" data-lead="' + esc(l.id) + '">' + esc(t.draft) + "</textarea></div>" +
        (home ? '<div class="mk-chips" role="group" aria-label="Ready answers">' + W.answers(itemOf(home, FMT, board.drops[home.id]), lang(), "").map(function (a) { return '<button type="button" class="office-chip" data-mk-say="' + a.id + '">' + esc(a.title) + "</button>"; }).join("") + "</div>" : "") +
        '<p class="dim">' + (hours > 24 ? "It is more than 24 hours since they wrote. If Facebook does not take it here, answer in Facebook." : d.waits ? "You can answer here until " + esc(new Date(Date.parse(d.last_in_at) + 86400000).toLocaleString("en-PH", { weekday: "long", hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" })) + "." : "You answered them.") + '</p><p class="lc-error" role="alert" id="mk-talk-error"></p>' +
        '<div class="office-buttons"><button type="button" class="btn ' + (talkWaits(l) && !app.quiet(l) ? "btn-primary" : "btn-ghost") + '" data-mk-talk-send="' + esc(l.id) + '"' + (t.sending ? " disabled" : "") + ">" + icon("arrow", 15) + " Send</button></div></div>";
      return html;
    }
    /* The next step of a customer who waits for an answer in the chat; "" when nobody waits. */
    function chatNext(l) {
      var c = talkWaits(l) && board.chats.filter(function (x) { return x.lead === l.id; })[0]; if (!c) return "";
      return app.records().next({ title: "Answer them in the chat below", text: "They wrote " + app.when(c.since) + (c.about ? ", about " + c.about : "") + "." + (c.late ? " That is longer than your goal." : ""), late: !!c.late }, "");
    }
    /* Drawn by the customer's page (js/app.js). Read again while it is open, so an answer of theirs shows by itself. */
    function chatBox(l) {
      if (!hasTalk(l)) return "";
      if (Date.now() - talkOf(l.id).at > 15000) setTimeout(function () { readTalk(l); }, 0);
      if (!ui.clock) ui.clock = setInterval(function () { var box = $("[data-mk-talk]"), id = box && box.getAttribute("data-mk-talk"), x = id && app.lead(id); if (!x) { clearInterval(ui.clock); ui.clock = 0; } else if (!document.hidden) readTalk(x); }, 30000);
      return '<section class="office-said mk-talk" data-market data-mk-talk="' + esc(l.id) + '">' + talkHTML(l) + "</section>";
    }
    async function answerTalk(id) {
      var l = app.lead(id), t = talkOf(id), bad = $("#mk-talk-error"), text = t.draft.trim(); if (!l || t.sending) return;
      if (!text) { if (bad) bad.textContent = "Write the answer first."; var f = $("#mk-talk-text"); if (f) f.focus(); return; }
      t.sending = true; var b = $("[data-mk-talk-send]"); if (b) b.disabled = true;
      try { await app.pageCall("send", { lead: id, text: text }); t.draft = ""; t.sending = false; board.chats = board.chats.filter(function (c) { return c.lead !== id; }); await readTalk(l); app.toast("Sent."); await app.leadsAgain(); app.render({ keepScroll: true }); }
      catch (e) { t.sending = false; if (b) b.disabled = false; bad = $("#mk-talk-error"); if (bad) bad.textContent = app.friendly(String((e && e.message) || e)); }
    }

    /* ---------- a saved post, on "Your posts" ---------- */
    function postHead(a) {
      var n = next(a, who(), app.name(a.createdBy), app.when), R = app.records(), id = esc(a.id), b = function (act, words, main) { return '<button type="button" class="btn ' + (main ? "btn-primary" : "btn-ghost") + '" data-mk-post="' + act + "|" + id + '">' + esc(words) + "</button>"; };
      var s = broughtBy(board.links, a.id), html = n ? R.next(n, n.act === "yes" ? b("yes", "Yes, it can be posted", true) + b("no", "No, change it") : n.act === "words" ? b("edit", "Change the words", true) : n.act === "page" ? b("page", "Put it on our Page", true) + b("notpage", "Not now") : "") : "";
      return { next: n, html: html, sums: s.links && a.status === "posted" ? R.figures([["Opened the link", String(s.visits), ""], ["Tapped to call or write", String(s.contacts), ""], ["Leads", String(s.leads), s.viewings ? plural(s.viewings, "viewing") : ""], ["Sold", String(s.sold), ""]]) : "" };
    }

    /* ---------- what a tap does ---------- */
    function file(c, ext) { return (c.it.code || c.it.key || "sea-estates").replace(/[^A-Za-z0-9-]+/g, "-").toLowerCase() + "-" + c.size + "." + (ext || "jpg"); }
    function down(url, name) { var a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); }
    async function picture(c) { if (drawn.key !== drawKey(c) || !drawn.blob) await draw(); if (drawn.key !== drawKey(c) || !drawn.blob) throw new Error("The picture is not ready yet. Try again in a moment."); return drawn.blob; }
    function keep(c, status, more) {
      var now = new Date().toISOString(), old = posts().filter(function (a) { return a.id === ui.postId; })[0], rec = Object.assign({}, old || {}, { id: ui.postId, kind: c.it.kind, key: c.it.key, listingId: c.it.kind === "listing" ? c.it.key : "", listingTitle: c.it.title, channel: c.print ? c.size : c.place.id, piece: c.size, lang: c.o.lang, moment: c.moment, when: c.o.when, monthly: !!c.o.monthly, label: ui.label, photo: ui.photo,
        body: c.print ? "" : c.body, caption: c.print ? "" : W.compose(c.body, c.legal, Object.assign({}, c.it, { moment: c.moment })), comment: c.ready.comment, linkCode: c.link.code, changed: needsYes(c), status: status, url: (old && old.url) || "", createdAt: (old && old.createdAt) || now, updatedAt: now, createdBy: (old && old.createdBy) || who().me }, status === "posted" ? { postedAt: now } : {}, more || {});
      if (rec.changed) rec.approval = "asked"; else if (rec.approval === "asked" || rec.approval === "no") rec.approval = "";
      var saved = app.savePost(rec); st().adPick = rec.id; st().adsShow = "ads"; ui.postId = ""; ui.body = null; app.save(); app.render();
      return saved;
    }
    async function act(kind) {
      if (["hook", "pageagain", "pagelink", "pagesave"].indexOf(kind) >= 0) return pageAct(kind);
      var c = choice(); if (!c && ["addchat", "more"].indexOf(kind) < 0) return;
      var text = c ? W.compose(c.body, c.legal, Object.assign({}, c.it, { moment: c.moment })) : "";
      if (kind === "more") { ui.more = true; return redraw(); }
      if (kind === "ready") { ui.body = null; return redraw(); }
      if (kind === "addchat") return addChat();
      if (kind === "posted") { keep(c, "posted"); return app.toast("Written down. Look here again in a day or two."); }
      if (kind === "later") { keep(c, "draft"); return app.toast("Kept under Your posts."); }
      if (kind === "ask") { keep(c, "draft"); return app.toast("Your broker gets a message. You hear when you can post it."); }
      if (kind === "link") return app.copy(c.link.url, "Link copied");
      if (kind === "comment") return app.copy(c.ready.comment, "Copied. Put it as the first comment under your post.");
      if (kind === "copy") { app.licenceNote(c.it.raw); return app.copy(text, "Words copied. Paste them on " + c.place.label + "."); }
      if (kind === "report") return report(c.it.raw);
      try {
        if (kind === "save") { var b = await picture(c); down(drawn.url, file(c)); app.licenceNote(c.it.raw); return b; }
        if (kind === "print") { await picture(c); return app.print('<div class="mk-print mk-print-' + c.size + '"><img alt="" src="' + drawn.url + '"></div>'); }
        if (kind === "photos") { for (var i = 0; i < Math.min(20, c.it.photos.length); i++) { var r = await fetch(c.it.photos[i]), u = URL.createObjectURL(await r.blob()); down(u, (c.it.code || "photo").toLowerCase() + "-" + (i + 1) + ".jpg"); await new Promise(function (ok) { setTimeout(ok, 350); }); URL.revokeObjectURL(u); } return; }
        if (kind === "send") { // the phone's own share sheet; some apps take only the picture, so the words are copied first
          var ready = drawn.key === drawKey(c) && drawn.blob ? drawn.blob : await picture(c);
          try { if (navigator.clipboard) navigator.clipboard.writeText(text).catch(function () {}); } catch (e) { /* the words go along too */ }
          await navigator.share({ files: [new File([ready], file(c), { type: "image/jpeg" })], text: text }); return app.toast("If the words are missing, paste them. They are copied.");
        }
        if (kind === "video") return film(c);
        if (kind === "page") return toPage(c);
      } catch (e) { if (e && e.name === "AbortError") return; app.toast(say(e), "err"); }
    }
    async function film(c) {
      var out = $("#mk-video"), b = $('[data-mk-do="video"]'); if (!out || b.disabled) return; b.disabled = true;
      try {
        var v = await window.SEA_MARKET_KIT.video(view(Object.assign({}, c, { size: "story" })), function (p) { out.textContent = "Making it: " + Math.round(p * 100) + "%"; }, app.filmSeconds), url = URL.createObjectURL(v), ext = /mp4/.test(v.type) ? "mp4" : "webm";
        out.innerHTML = '<video controls playsinline src="' + url + '"></video><a class="btn btn-ghost" download="' + esc(file(c, ext).replace("-" + c.size, "-video")) + '" href="' + url + '">' + icon("download", 15) + " Download the video</a>" + (ext === "webm" ? "<span>This browser makes a WebM file. If Facebook does not take it, use Chrome on a computer.</span>" : "");
      } catch (e) { out.textContent = String((e && e.message) || e); }
      b.disabled = false;
    }
    /* On the company's Page: the office sends it, others ask. The picture is made again from the record when the office
       says yes to somebody else's post. */
    async function toPage(c) {
      var at = ($("#mk-at") || {}).value, when = at ? new Date(at) : null; if (when && !(when > Date.now())) throw new Error("Choose a time that is still to come.");
      if (!who().office) { var id = ui.postId; await keep(c, "draft"); await app.call("post_page_ask", { p_id: id, p_at: when ? when.toISOString() : null }); await app.postsAgain(); return app.toast("The office gets a message."); }
      if (!(await app.confirm({ title: when ? "Put it on our Page on " + app.when(when.toISOString()) + "?" : "Put it on our Page now?", message: "Everybody who follows the Page can see it. The link goes in the first comment." }))) return;
      var blob = await picture(c), postId = ui.postId; await keep(c, "draft"); await publish(postId, blob, when);
    }
    async function publish(id, blob, when) {
      app.toast("Sending it to Facebook…", "info");
      var out = await app.facebookPost(id, blob, when ? when.toISOString() : ""); await app.postsAgain(); app.toast((out && out.note) || (when ? "It goes on our Page by itself." : "It is on our Page."), out && out.note ? "info" : undefined);
    }
    function take(a) { // the choices of a saved post, back on the table
      var p = a.kind ? a.kind + "|" + a.key : "listing|" + a.listingId;
      Object.assign(ui, { pick: p, channel: a.channel, moment: a.moment || "", lang: a.lang || "", size: W.PRINTS.some(function (x) { return x.id === a.piece; }) ? "" : a.piece || "", photo: a.photo || 0, monthly: !!a.monthly, label: a.label || "", body: a.body || null, postId: a.id });
      return choice();
    }
    async function onPost(kind, id) {
      var a = posts().filter(function (x) { return x.id === id; })[0]; if (!a) return;
      try {
        if (kind === "edit") { take(a); st().adsShow = "make"; app.save(); return app.render(); }
        if (kind === "yes") { await app.call("post_answer", { p_id: id, p_yes: true, p_note: "" }); app.toast((app.name(a.createdBy) || "They") + " can post it now."); return again(); }
        if (kind === "no" || kind === "notpage") {
          var why = await app.confirm({ title: kind === "no" ? "What should they change?" : "Not on our Page for now?", message: kind === "no" ? "They get your words and try again." : "They get your words.", requireReason: true, reasonLabel: "Tell them", confirmLabel: "Send" }); if (!why) return;
          await app.call("post_answer", { p_id: id, p_yes: false, p_note: String(why) }); app.toast("Sent."); return again();
        }
        if (kind === "page") {
          var c = take(a); if (!c) throw new Error("The listing of this post is gone.");
          if (!(await app.confirm({ title: "Put it on our Page" + (a.page_at && Date.parse(a.page_at) > Date.now() ? " on " + app.when(a.page_at) : " now") + "?", message: "Everybody who follows the Page can see it." }))) return;
          var made = await window.SEA_MARKET_KIT.make(c.size, view(c)); await publish(id, await window.SEA_MARKET_KIT.blob(made.canvas), a.page_at && Date.parse(a.page_at) > Date.now() ? new Date(a.page_at) : null);
        }
      } catch (e) { app.toast(say(e), "err"); }
    }
    async function again() { await app.postsAgain(); app.render({ keepScroll: true }); }
    async function addChat() {
      var c = ui.chat || {}, bad = $("#mk-chat-error"), b = $('[data-mk-do="addchat"]');
      if (!c.name.trim() && !c.phone.trim()) { if (bad) bad.textContent = "Write a name or a mobile number."; var f = $("#mk-name"); if (f) f.focus(); return; }
      if (b) b.disabled = true;
      try {
        var r = await app.call("lead_from_chat", { p: { name: c.name, phone: c.phone, where: c.where, listingId: c.about, words: c.text } });
        ui.chat = null; await app.leadsAgain(); redraw();
        app.toast(r.away ? "Sent to " + esc(r.with || "the broker who handles it") + ", who handles this property." : "Added to your leads.");
      } catch (e) { if (bad) bad.textContent = app.friendly(String((e && e.message) || e)); if (b) b.disabled = false; }
    }
    async function report(l) {
      try {
        var r = await app.call("listing_report", { p_listing: l.id }), today = app.today();
        app.print(reportHtml(r, l, { esc: esc, day: app.day, money: app.money, price: app.price(l), today: today, start: new Date(Date.parse(today + "T00:00:00Z") - 89 * 86400000).toISOString().slice(0, 10), came: app.cameWords(), old: app.oldChannel, legal: app.legal(l) }));
      } catch (e) { app.toast(missing(e) ? esc(app.notReady("The report for owners", "migration 0034")) : say(e), "err"); }
    }

    function open(pick) { // "listing|id|moment" from Today, a listing or an agent's page
      var p = String(pick || "").split("|"); Object.assign(ui, { pick: p.slice(0, 2).join("|"), moment: p[2] || "", body: null, photo: 0, label: "", day: "", postId: "", size: "" }); st().adsShow = "make";
    }
    function bind() {
      if (bound) return; bound = true;
      document.addEventListener("click", function (e) {
        if (!e.target.closest) return;
        var hit = function (a) { var el = e.target.closest("[" + a + "]"); return el ? el.getAttribute(a) : null; }, v;
        if ((v = hit("data-market-this")) != null) { app.go(function () { open(v); }); return; }
        if ((v = hit("data-market-report")) != null) { var l = listings().filter(function (x) { return x.id === v; })[0]; if (l) report(l); return; }
        if (!e.target.closest("[data-market]")) return;
        if ((v = hit("data-mk-post")) != null) { v = v.split("|"); onPost(v[0], v.slice(1).join("|")); }
        else if ((v = hit("data-mk-do")) != null) act(v);
        else if ((v = hit("data-mk-talk-send")) != null) answerTalk(v);
        else if ((v = hit("data-mk-say")) != null) {
          var area = $("#mk-talk-text"), l1 = area && app.lead(area.getAttribute("data-lead")), h1 = l1 && listings().filter(function (x) { return x.id === l1.listingId; })[0]; if (!h1) return;
          var ans = W.answers(itemOf(h1, FMT, board.drops[h1.id]), lang(), h1.isPublished ? plain({ kind: "listing", key: h1.id }) : "").filter(function (a) { return a.id === v; })[0];
          area.value = (area.value.trim() ? area.value.trim() + "\n\n" : "") + ans.text; talkOf(l1.id).draft = area.value; area.focus();
        }
        else if ((v = hit("data-mk-open")) != null) { open(v); app.pick("#mk-results", "market", makeHTML); }
        else if (hit("data-mk-back") != null) { ui.pick = ""; app.render(); }
        else if ((v = hit("data-mk-rows")) != null) { app.rowsShown()[v] = true; redraw(); }
        else if ((v = hit("data-mk-answer")) != null) { var li = e.target.closest("li"); app.copy($("p", li).textContent, "Answer copied"); }
        else if ((v = hit("data-mk-set")) != null) {
          v = v.split("|"); var k = v[0], now = document.activeElement && document.activeElement.getAttribute("data-mk-set");
          if (k === "photo") ui.photo = Number(v[1]); else ui[k] = v[1];
          if (k === "lang") st().marketLang = v[1]; if (k === "channel") { st().marketChannel = v[1]; ui.size = ""; }
          if (["lang", "moment", "channel"].indexOf(k) >= 0) ui.body = null;
          app.save(); redraw(); if (now) { var el = $('[data-mk-set="' + now + '"]'); if (el) el.focus(); }
        }
      });
      document.addEventListener("input", function (e) {
        var id = e.target && e.target.id, c = ui.chat; if (!/^mk-/.test(id || "")) return;
        if (id === "mk-talk-text") { talkOf(e.target.getAttribute("data-lead")).draft = e.target.value; var no = $("#mk-talk-error"); if (no) no.textContent = ""; return; }
        if (id === "mk-search") { ui.q = e.target.value.trim().toLowerCase(); ui.pick = ""; app.swap("#mk-results", "market", makeHTML()); }
        else if (id === "mk-words") { ui.body = e.target.value; var now = choice(), box = $("#mk-acts"); if (!W.changed(ui.body, now.ready.body)) ui.body = null; if (box) box.innerHTML = acts(choice()); }
        else if (id === "mk-chat") { c.text = e.target.value; var r = W.readChat(c.text), set = function (f, v) { var el = $("#mk-" + f); if (v && el && !c["typed_" + f]) { c[f] = v; el.value = v; } }; set("name", r.name); set("phone", r.phone); if (r.code && !c.typed_about) { var l = listings().filter(function (x) { return x.code === r.code; })[0], s = $("#mk-about"); if (l && s) { c.about = l.id; s.value = l.id; } } }
        else if (id === "mk-name" || id === "mk-phone") { var f = id.slice(3); c[f] = e.target.value; c["typed_" + f] = !!e.target.value; }
      });
      document.addEventListener("change", function (e) {
        var id = e.target && e.target.id, c = ui.chat; if (!/^mk-/.test(id || "")) return;
        if (id === "mk-label") ui.label = e.target.value; else if (id === "mk-monthly") ui.monthly = e.target.checked; else if (id === "mk-day") ui.day = e.target.value; else if (id === "mk-answers") ui.about = e.target.value;
        else if (id === "mk-where") { c.where = e.target.value; return; } else if (id === "mk-about") { c.about = e.target.value; c.typed_about = true; return; } else return;
        if (id !== "mk-answers") ui.body = ui.body == null ? null : ui.body;
        redraw(); var el = $("#" + id); if (el) el.focus();
      });
    }
    return { load: load, render: render, bind: bind, open: open, report: report, postHead: postHead, flag: function (a) { return flag(a, who()); }, waits: waits, board: function () { return board; }, chatBox: chatBox, chatNext: chatNext,
      tasks: function () { return board.of !== who().me && app.real() ? [] : tasks({ listings: app.mine(), posts: posts(), drops: board.drops, chats: board.chats, who: who(), now: Date.now(), ago: app.when }); } };
  }

  /* Answers for the demo account, kept in memory. */
  function demo(o) {
    var talk = {}, code = 0, abc = "23456789abcdefghjkmnpqrstuvwxyz";
    return {
      market_board: function () { return { days: 30, places: [], drops: {}, links: [], week: { fbOpens: 0, fbContacts: 0, chats: 0, chatsNamed: 0, answerMinutes: null, numbers: 0, viewings: 0, added: 0 } }; },
      chats_waiting: function () { return []; }, share_link_make: function () { code++; return "sample".slice(0, 5).replace(/[^2-9a-hjkmnp-z]/g, "x") + abc.charAt(code % abc.length); },
      lead_from_chat: function (a) { var p = a.p, l = o.listings().filter(function (x) { return x.id === p.listingId; })[0] || {}, me = o.me() || {}, now = new Date().toISOString(); o.add({ id: "lead-" + Date.now(), name: p.name || p.phone, phone: p.phone, email: "", status: "new", type: "buyer", source: "facebook", channel: "chat-added", listingId: l.id || "", listingTitle: l.title || "", notes: p.words, assignedToId: me.id, assignedTo: me.name, createdBy: me.id, createdAt: now, updatedAt: now, activity: [] }); return { away: false, mine: true }; },
      listing_report: function () { return { views: 0, code: "", days: [], came: {}, taps: {}, posts: [], prices: [], questions: 0, viewings: 0 }; }, post_answer: function () { return null; }, post_page_ask: function () { return null; },
      chat_of_lead: function (a) { var at = function (m) { return new Date(Date.now() - m * 60000).toISOString(); }; return (talk[a.p_lead] = talk[a.p_lead] || { name: "", waits: true, auto: true, last_in_at: at(40), messages: [{ id: "1", at: at(42), way: "in", kind: "text", body: "Hi, is this still available?" }, { id: "2", at: at(42), way: "auto", kind: "text", body: "Hi! This is an automatic answer from SEA ESTATES. A person of our team reads this chat and answers you here." }, { id: "3", at: at(40), way: "in", kind: "text", body: "Can we see it on Saturday?" }] }); },
      page_status: function () { return { keys: { page: false, secret: false, verify: false }, page: null, told: [], missing: [], problem: "" }; }, page_link: function () { return this.page_status(); }, page_post: function () { return { ok: true }; },
      page_send: function (a) { var t = this.chat_of_lead({ p_lead: a.lead }); t.messages = t.messages.concat({ id: String(Date.now()), at: new Date().toISOString(), way: "person", kind: "text", body: a.text, by: (o.me() || {}).name }); t.waits = false; return { ok: true }; }
    };
  }
  // The same words as listing-api/market.ts (tests/market_words_node.js compares them).
  var CAME = { facebook: "Facebook", "facebook-group": "A Facebook group", marketplace: "Facebook Marketplace", page: "Our Facebook Page", messenger: "Messenger", instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube", viber: "Viber", whatsapp: "WhatsApp", telegram: "Telegram", google: "Google", email: "An email", sms: "A text message", link: "A shared link",
    flyer: "A flyer", card: "A window card", signboard: "A signboard", lamudi: "Lamudi", dotproperty: "Dot Property", site: "Another website", other: "Straight to our website" };

  return { CAME: CAME, demo: demo, itemOf: itemOf, itemOfPage: itemOfPage, flag: flag, waits: waits, next: next, tasks: tasks, broughtBy: broughtBy, places: places, weekFigures: weekFigures, reportHtml: reportHtml, page: page };
});
