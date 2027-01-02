/* The staff back office's frame: the six-item menu, the page row, the Today list, the search box
 * and the Add button (redesign step 1, 2026-12-29).
 *
 * This file holds what can be worked out without the app: which pages exist and who sees them,
 * what is waiting for a person and in which order, and what a search finds. js/app.js passes the
 * records in and does what a tap asks for. Page names here are only labels; the screens keep their
 * old names inside (data-view), so phone alerts, saved links and tests go on working.
 *
 * Super Admin, broker and agent get AREAS. A buyer, seller, owner or tenant gets a short menu of
 * their own (OWN), without the Today list, the search and the Add button.
 *
 * UMD: the browser gets window.ESREALTY_OFFICE, Node gets the same object for the test. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ESREALTY_OFFICE = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var ROLES = ["super-admin", "broker", "agent"];

  /* A part is one old screen, or one tab of it: key is the state field that holds the open tab.
     A page with several parts shows them as a second row. firstOnly: the parts are the same page
     reached two ways, and the person gets the first one they may open. */
  var DEFAULTS = { leadMode: "pipeline", lsTab: "catalog", adminTab: "overview", usersTab: "pending" };
  function admin(tab, label, fil) { return { view: "admin", key: "adminTab", tabs: [tab], label: label, fil: fil }; }
  function users(tabs, label, fil) { return { view: "users", key: "usersTab", tabs: tabs, label: label, fil: fil }; }

  var AREAS = [
    { id: "today", label: "Today", fil: "Ngayon", icon: "calendar", pages: [
      { id: "today", label: "Today", fil: "Ngayon", parts: [{ view: "dashboard" }] }
    ] },
    { id: "clients", label: "Clients", fil: "Mga kliyente", icon: "users", pages: [
      { id: "leads", label: "Leads", fil: "Mga lead", about: "Everyone who asked to buy, sell or rent, from the first call to the closed sale.", parts: [{ view: "leads", key: "leadMode", tabs: ["pipeline"] }] },
      { id: "calendar", label: "Calendar", fil: "Kalendaryo", about: "Viewings, calls and meetings with your clients.", parts: [{ view: "leads", key: "leadMode", tabs: ["calendar"] }] },
      { id: "inquiries", label: "Inquiries", fil: "Mga tanong", about: "Questions people sent from a listing. Make each one a lead so nobody is forgotten.", parts: [{ view: "inquiries" }] },
      { id: "report-orders", label: "Report orders", fil: "Mga order ng report", about: "Location reports customers paid for, the one due soonest on top.", parts: [admin("report-orders")] },
      { id: "scripts", label: "Sales scripts", fil: "Mga sales script", words: "playbook", about: "What to say at each step of a sale.", parts: [{ view: "playbook" }] }
    ] },
    { id: "properties", label: "Properties", fil: "Mga ari-arian", icon: "home", pages: [
      { id: "listings", label: "Listings", fil: "Mga listing", about: "Homes and lots for sale or rent.", parts: [{ view: "listings", key: "lsTab", tabs: ["catalog"] }] },
      { id: "presell", label: "Pre-selling", fil: "Pre-selling", parts: [{ view: "presell" }] },
      { id: "rentals", label: "Rentals", fil: "Mga paupahan", words: "property management pms leases tenants owners units maintenance expenses", about: "Your rental units, tenants, leases, payments and repairs.", parts: [{ view: "pms" }] },
      { id: "bookings", label: "Bookings", fil: "Mga booking", words: "airbnb booking.com agoda trip klook traveloka vrbo expedia nightly guests stays calendar cleaning check in check out transient condotel", about: "Guests who stay by the night, from every app in one calendar.", parts: [{ view: "bookings" }] },
      { id: "developers", label: "By developer", fil: "Ayon sa developer", words: "inventory stock", about: "How many listings each developer has, and what is still for sale.", parts: [admin("inventory")] },
      { id: "ads", label: "Market", fil: "I-market", words: "ads adverts posts share facebook marketplace viber lamudi tiktok flyer signboard qr code picture words chat sources funnel", about: "Pictures, words and links for every listing, service and tool, and what each post brought.", firstOnly: true, parts: [admin("ads"), { view: "listings", key: "lsTab", tabs: ["ads"] }] }
    ] },
    { id: "money", label: "Money", fil: "Pera", icon: "dollar", pages: [
      { id: "sales", label: "Sales", fil: "Mga benta", words: "transactions deals reservation", about: "Every sale from reservation to the final deed.", parts: [{ view: "transactions" }] },
      { id: "commission", label: "Commission", fil: "Komisyon", words: "payouts splits statement", about: "Who gets what from each closed sale, and what is still to approve or pay.", firstOnly: true, parts: [admin("commission"), admin("payouts")] },
      { id: "cobroke", label: "Co-broker deals", fil: "Mga co-broker", words: "co-broke share", about: "Sales shared with another broker.", parts: [admin("cobroke")] },
      { id: "investments", label: "My investments", fil: "Mga puhunan ko", words: "portfolio cash flow receipts building", about: "What you own, the cash behind it and what it earns.", parts: [{ view: "portfolio" }] }
    ] },
    { id: "tools", label: "Tools", fil: "Mga gamit", icon: "scale", pages: [
      { id: "value-guide", label: "Value Guide", fil: "Gabay sa halaga", about: "A quick price for a lot or home in Batangas.", parts: [{ view: "value-guide" }] },
      { id: "appraisal", label: "Appraisal", fil: "Pagtatasa", about: "A full valuation report, one step at a time.", parts: [{ view: "appraisal" }] },
      { id: "market", label: "Market search", fil: "Hanap sa merkado", words: "portal scan facebook dotproperty stores price index sqm", about: "What others ask, which stores are near, and the price a square metre.", parts: [{ view: "market" }] },
      { id: "loan", label: "Loan calculator", fil: "Kalkulador ng utang", words: "financing mortgage pag-ibig closing cost tax", about: "What a buyer pays each month, and the taxes of a sale.", parts: [{ view: "financing" }] },
      { id: "invest", label: "Investment check", fil: "Suri ng puhunan", words: "feasibility deal assistant ask report", about: "Will this property earn? Put in the numbers and see.", parts: [
        { view: "wizard", label: "Enter the numbers", fil: "Ilagay ang mga numero" },
        { view: "deal", label: "See the result", fil: "Tingnan ang resulta" },
        { view: "assistant", label: "Ask about it", fil: "Magtanong" },
        { view: "reports", label: "Print or save", fil: "I-print o i-save" }] }
    ] },
    { id: "office", label: "Office", fil: "Opisina", icon: "briefcase", pages: [
      { id: "brokers", label: "Brokers", fil: "Mga broker", words: "speed first call performance returned late", about: "Who has your customers, how fast each broker calls, and what they sold.", parts: [{ view: "brokers" }] },
      { id: "team", label: "My team", fil: "Mga ahente ko", words: "agents join link away turns publish", about: "Your agents, who has which customer, and how customers reach you.", parts: [{ view: "team" }] },
      { id: "people", label: "People", fil: "Mga tao", words: "users accounts roles team approve password", about: "Who can sign in, and what each person may do.", parts: [users(["pending", "approved", "rejected", "all", "person", "roles"])] },
      { id: "sharing", label: "Lead sharing", fil: "Hatian ng lead", about: "Who gets the next new customer, and how fast they have to call.", parts: [users(["routing"])] },
      { id: "notice", label: "Send a notice", fil: "Magpadala ng abiso", words: "announcement announce alert staff", about: "An alert for the people you choose.", parts: [users(["announce"])] },
      { id: "permits", label: "Licences and permits", fil: "Mga lisensya at permit", words: "compliance prc", about: "What must be renewed, and when.", parts: [admin("compliance")] },
      { id: "results", label: "Results", fil: "Mga resulta", words: "analytics reports", about: "Sales, leads, listings and rentals in pictures, for a month, three months or a year.", firstOnly: true, parts: [admin("overview"), admin("analytics")] },
      { id: "website", label: "Website", fil: "Website", soloLabel: true, about: "What visitors see on the public site.", parts: [
        { view: "website", label: "My page", fil: "Aking pahina" }, { view: "sites", label: "Agent websites", fil: "Mga website ng ahente" },
        users(["reviews"], "Reviews", "Mga review"),
        { view: "site-contact", label: "Contact details", fil: "Mga contact" }, admin("value-guide", "Value Guide numbers", "Mga numero ng Value Guide")] },
      { id: "log", label: "Change log", fil: "Talaan ng pagbabago", about: "Who changed what, and when.", parts: [users(["log"])] },
      { id: "account", label: "My account", fil: "Aking account", parts: [{ view: "settings" }] }
    ] }
  ];

  /* The people the office serves. Each page stands alone, so every area holds one. */
  function own(id, label, fil, icon, view, about) { return { id: id, label: label, fil: fil, icon: icon, pages: [{ id: id, label: label, fil: fil, about: about, parts: [view === "listings" ? { view: view, key: "lsTab", tabs: ["catalog"] } : { view: view }] }] }; }
  var HOMES = own("listings", "Homes and lots", "Mga bahay at lote", "home", "listings", "Homes and lots for sale or rent."),
    PRESELL = own("presell", "Pre-selling", "Pre-selling", "layers", "presell", "Units sold while they are still being built."),
    LOAN = own("loan", "Loan calculator", "Kalkulador ng utang", "scale", "financing", "What you would pay each month."),
    ACCOUNT = own("account", "My account", "Aking account", "users", "settings", "Your name, password and alerts.");
  /* The bar at the foot of a phone has room for one short word. */
  HOMES.short = "Homes"; HOMES.shortFil = "Bahay"; LOAN.short = "Loan"; LOAN.shortFil = "Utang";
  var MINE = ["mine", "My list", "Listahan ko", "star"], MINE_ABOUT = "What you reserved, saved and asked about.";
  var OWN = {
    buyer: [own.apply(null, MINE.concat("portal", MINE_ABOUT)), HOMES, PRESELL, LOAN, ACCOUNT],
    seller: [own.apply(null, MINE.concat("dashboard", MINE_ABOUT)), HOMES, PRESELL, LOAN, ACCOUNT],
    owner: [own("rentals", "My rentals", "Mga paupahan ko", "home", "pms", "Your units, the rent that came in and what was spent."), ACCOUNT],
    tenant: [own("rentals", "My rent", "Upa ko", "home", "pms", "What you owe, what you paid and your repairs."), ACCOUNT]
  };

  function copy(o, extra) { var r = {}, k; for (k in o) r[k] = o[k]; for (k in extra) r[k] = extra[k]; return r; }

  /* The menu one person gets. may(part) says if they can open that screen or tab. */
  function menuFor(may, role) {
    return (OWN[role] || AREAS).map(function (a) {
      var pages = a.pages.map(function (p) {
        var parts = p.parts.filter(may);
        if (!parts.length) return null;
        var out = copy(p, { parts: p.firstOnly ? parts.slice(0, 1) : parts, also: p.firstOnly ? parts.slice(1) : [] });
        if (p.soloLabel && parts.length === 1) { out.label = parts[0].label; out.fil = parts[0].fil; }
        return out;
      }).filter(Boolean);
      return pages.length ? copy(a, { pages: pages }) : null;
    }).filter(Boolean);
  }
  function partOpen(part, state) {
    if (part.view !== state.view) return false;
    if (!part.key) return true;
    return part.tabs.indexOf(state[part.key] || DEFAULTS[part.key]) >= 0;
  }
  /* Which area, page and part are open now. */
  function locate(menu, state) {
    var found = null;
    menu.some(function (a) {
      return a.pages.some(function (p) {
        return p.parts.concat(p.also || []).some(function (part, i) {
          if (!partOpen(part, state)) return false;
          found = { area: a, page: p, part: part, index: i < p.parts.length ? i : 0 };
          return true;
        });
      });
    });
    return found;
  }
  function pageById(menu, id) {
    var hit = null;
    menu.some(function (a) { return a.pages.some(function (p) { if (p.id === id) { hit = p; return true; } return false; }); });
    return hit;
  }

  /* ---------------- what is waiting ---------------- */
  function plural(n, one, many) { return n + " " + (n === 1 ? one : many); }
  function daysLate(n) { return n === 1 ? "1 day late" : n + " days late"; }
  function inDays(n) { return n <= 0 ? "Today" : n === 1 ? "Tomorrow" : "In " + n + " days"; }
  function ago(n) { return n <= 0 ? "Came in today" : n === 1 ? "Came in yesterday" : "Came in " + n + " days ago"; }
  function dot() { return Array.prototype.slice.call(arguments).filter(Boolean).join(", "); }

  var RANK = { order: 1, clash: 1.5, rent: 2, app: 2.5, arrive: 3.4, clean: 3.6, share: 8.5, payowner: 12.5, permit: 3, viewing: 4, follow: 5, lead: 6, inquiry: 7, payment: 8, payout: 9, repair: 10, account: 11, site: 11.5, lease: 12,
    accept: 1.2, callnow: 1.3, slow: 1.6, back: 1.7, place: 1.8, chase: 1.9, nobroker: 1.95, draft: 7.5, chat: 1.25, market: 11.7, oldies: 7.6, loose: 7.7, join: 10.5 };

  /* Every record that needs a person becomes one row: what to do, for whom, and how long it has
     waited. days is negative when it is late. Rows come back in the order to do them. */
  function tasks(input) {
    var out = [], calling = {};
    function add(kind, level, title, detail, when, order, extra) {
      out.push(copy({ kind: kind, level: level, title: title, detail: detail || "", when: when || "", order: order || 0 }, extra || {}));
    }
    (input.orders || []).forEach(function (o) {
      add("order", o.late ? "late" : "today", "Finish report " + o.no, o.place, o.left, o.due || 0, { open: ["page", "report-orders"] });
    });
    (input.rent || []).forEach(function (r) {
      add("rent", "late", "Collect rent from " + r.name, dot(r.owed + " owed", r.where), r.days > 0 ? daysLate(r.days) : "Late", -r.days, { open: ["rentals", "payments", "owed"] });
    });
    (input.permits || []).forEach(function (p) {
      if (p.days < 0) add("permit", "late", "Renew " + p.name, p.holder, "Expired " + plural(-p.days, "day", "days") + " ago", p.days, { open: ["page", "permits"] });
      else add("permit", p.days <= 14 ? "today" : "soon", "Renew " + p.name, p.holder, p.days === 0 ? "Expires today" : plural(p.days, "day", "days") + " left", p.days, { open: ["page", "permits"] });
    });
    (input.viewings || []).forEach(function (v) {
      add("viewing", "today", v.title + " with " + v.name, v.place, v.time ? "Today, " + v.time : "Today", v.sort || 0, { open: ["lead", v.leadId] });
    });
    (input.follow || []).forEach(function (l) {
      calling[l.id] = 1;
      add("follow", l.days < 0 ? "late" : "today", "Call " + l.name, l.detail, l.days < 0 ? daysLate(-l.days) : "Due today", l.days, { open: ["lead", l.id], phone: l.phone });
    });
    (input.fresh || []).forEach(function (l) {
      if (calling[l.id]) return;
      if (l.unassigned) add("lead", "today", "Give " + l.name + " to an agent", l.detail, ago(l.age), -l.age, { open: ["lead", l.id], phone: l.phone });
      else add("lead", "today", "Call new lead " + l.name, l.detail, ago(l.age), -l.age, { open: ["lead", l.id], phone: l.phone });
    });
    (input.inquiries || []).forEach(function (q) {
      add("inquiry", "today", "Answer " + q.name, q.about ? "Asked about " + q.about : "", ago(q.age), -q.age, { open: ["page", "inquiries"], phone: q.phone });
    });
    (input.payments || []).forEach(function (p) {
      add("payment", "today", "Check the payment " + p.name + " sent", dot(p.amount, p.forWhat), "", 0, { open: ["rentals", "payments", "submitted"] });
    });
    (input.shares || []).forEach(function (d) {
      add("share", "today", "Answer " + (d.from && d.from !== "Broker" ? d.from : "another broker") + " about a shared deal", d.title, "", 0, { open: ["page", "cobroke"] });
    });
    (input.payouts || []).forEach(function (p) {
      add("payout", "soon", (p.approved ? "Pay" : "Approve") + " the commission for " + p.title, p.approved ? "Approved, not paid yet" : "The sale is closed", "", 0, { open: ["page", "commission"] });
    });
    (input.repairs || []).forEach(function (r) {
      add("repair", r.fromTenant ? "today" : "soon", "Repair: " + r.title, r.where, r.fromTenant ? "Tenant asked" : "Open", 0, { open: ["rentals", "maintenance", ""] });
    });
    (input.accounts || []).forEach(function (a) {
      add("account", "today", "Approve " + a.name, a.role ? "Wants to join as " + a.role : "Wants an account", "", 0, { open: ["people", "pending"] });
    });
    // Agents' websites: a licence to check, a broker's yes, a renewal. {id, title, detail, soon}.
    (input.sites || []).forEach(function (s) { add("site", s.soon ? "soon" : "today", s.title, s.detail, "", 0, { open: ["site", s.id] }); });
    (input.leases || []).forEach(function (l) {
      add("lease", "soon", "Talk to " + l.name + " about the lease", l.where, "Ends " + inDays(l.days).toLowerCase(), l.days, { open: ["rentals", "leases", "expiring"] });
    });
    // Posts to make or to read, and chats that wait (js/office_market.js), ready made.
    (input.market || []).forEach(function (t) { add(t.kind, t.level, t.title, t.detail, t.when, 0, { open: t.open }); });
    // Whose turn a customer is comes ready made from js/office_flow.js, each with its own kind.
    (input.flow || []).forEach(function (t) { add(t.kind, t.level, t.title, t.detail, t.when, t.order, { open: t.open, phone: t.phone }); });
    // Guests by the night come ready made: {kind, level, title, detail, when, open, phone}.
    (input.nights || []).forEach(function (n) { add(n.kind, n.level, n.title, n.detail, n.when, 0, { open: n.open, phone: n.phone }); });
    var lv = { late: 0, today: 1, soon: 2 };
    return out.sort(function (a, b) { return lv[a.level] - lv[b.level] || RANK[a.kind] - RANK[b.kind] || a.order - b.order || a.title.localeCompare(b.title); });
  }
  /* part: some records are not here (yet), so an empty day is not a promise. */
  function summary(list, part) {
    var n = { late: 0, today: 0, soon: 0 };
    list.forEach(function (t) { n[t.level]++; });
    if (!list.length) return "Nothing is waiting for you.";
    var now = n.late + n.today;
    if (!now) return (part ? "" : "Nothing is due today. ") + plural(n.soon, "thing is", "things are") + " coming up.";
    return plural(now, "thing needs", "things need") + " you today" + (n.late ? ", " + (n.late === now ? (now === 1 ? "and it is late" : "all late") : n.late === 1 ? "1 is late" : n.late + " are late") : "") + ".";
  }

  /* ---------------- search ---------------- */
  function norm(s) { return String(s == null ? "" : s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); }
  function digits(s) { return String(s == null ? "" : s).replace(/\D/g, "").replace(/^63/, "0"); }
  /* rows: {type, id, title, sub, more}. Every word must be found; a phone number matches however it
     was typed. The best matches come first, at most `cap` of each type. */
  function find(q, rows, cap) {
    var words = norm(q).split(/\s+/).filter(Boolean), num = /^[\d\s()+-]+$/.test(String(q).trim()) ? digits(q) : "";
    if (!words.length) return [];
    var hits = [];
    (rows || []).forEach(function (r, i) {
      var title = norm(r.title), all = title + " " + norm(r.sub) + " " + norm(r.more), score = 0;
      if (num.length >= 4 && digits(r.phone).indexOf(num) >= 0) score = 5;
      else if (!words.every(function (w) { return all.indexOf(w) >= 0; })) return;
      else if (title.indexOf(words.join(" ")) === 0) score = 4;
      else if (words.every(function (w) { return (" " + title).indexOf(" " + w) >= 0; })) score = 3;
      else if (words.every(function (w) { return title.indexOf(w) >= 0; })) score = 2;
      else score = 1;
      hits.push({ row: r, score: score, i: i });
    });
    hits.sort(function (a, b) { return b.score - a.score || a.i - b.i; });
    var groups = [], by = {};
    hits.forEach(function (h) {
      var g = by[h.row.type];
      if (!g) { g = by[h.row.type] = { type: h.row.type, rows: [], total: 0 }; groups.push(g); }
      g.total++;
      if (g.rows.length < (cap || 5)) g.rows.push(h.row);
    });
    return groups;
  }

  /* ---------------- drawing ---------------- */
  function painter(h) {
    var esc = h.esc, icon = h.icon, fil = h.lang === "fil";
    function name(x) { return fil && x.fil ? x.fil : x.label; }
    function short(x) { return (fil ? x.shortFil : x.short) || name(x); }

    function nav(menu, here, waiting) {
      return menu.map(function (a) {
        var on = here && here.area.id === a.id;
        return '<button type="button" class="office-nav-item' + (on ? " active" : "") + '" data-office-go="' + a.pages[0].id + '"' + (on ? ' aria-current="page"' : "") + ">" + icon(a.icon, 20) + "<span>" + esc(name(a)) + "</span>" +
          (a.id === "today" && waiting ? '<b class="office-count" aria-label="' + esc(waiting + " waiting") + '">' + (waiting > 99 ? "99+" : waiting) + "</b>" : "") + "</button>";
      }).join("");
    }
    function rows(here) {
      if (!here) return "";
      var html = "";
      if (here.area.pages.length > 1) html += '<nav class="office-pages" aria-label="' + esc(name(here.area)) + '">' + here.area.pages.map(function (p) {
        var on = p.id === here.page.id;
        return '<button type="button" class="office-page' + (on ? " active" : "") + '" data-office-go="' + p.id + '"' + (on ? ' aria-current="page"' : "") + ">" + esc(name(p)) + "</button>";
      }).join("") + "</nav>";
      if (here.page.parts.length > 1) html += '<nav class="office-parts" aria-label="' + esc(name(here.page)) + '">' + here.page.parts.map(function (p, i) {
        var on = i === here.index;
        return '<button type="button" class="office-part' + (on ? " active" : "") + '" data-office-go="' + here.page.id + ":" + i + '"' + (on ? ' aria-current="page"' : "") + ">" + esc(name(p)) + "</button>";
      }).join("") + "</nav>";
      return html;
    }

    var KIND_ICON = { order: "file", rent: "dollar", permit: "shield", viewing: "calendar", follow: "phone", lead: "users", inquiry: "chat", payment: "check", payout: "dollar", repair: "settings", account: "key", site: "shield", lease: "doc", clash: "alert", app: "link", arrive: "calendar", clean: "check", share: "users", payowner: "dollar", accept: "users", callnow: "phone", slow: "alert", back: "refresh", place: "share", chase: "phone", nobroker: "users", draft: "home", oldies: "users", loose: "home", join: "key" };
    var SHOWN = 6;
    function taskRow(t, hidden) {
      var tel = t.phone ? String(t.phone).replace(/[^\d+]/g, "") : "";
      return '<li class="office-task' + (hidden ? " office-task-extra" : "") + '"' + (t.open[0] === "lead" ? ' data-lead="' + esc(t.open[1]) + '"' : "") + ">" +
        '<button type="button" class="office-task-open" data-office-open="' + esc(t.open.join("|")) + '"><span class="office-task-ic">' + icon(KIND_ICON[t.kind], 18) + "</span>" +
        '<span class="office-task-text"><b>' + esc(t.title) + "</b>" + (t.detail ? "<span>" + esc(t.detail) + "</span>" : "") + "</span>" +
        (t.when ? '<span class="office-when' + (t.level === "late" ? " late" : "") + '">' + esc(t.when) + "</span>" : "") + "</button>" +
        (tel.length >= 7 ? '<a class="office-task-call" href="tel:' + esc(tel) + '" aria-label="' + esc("Call " + tel) + '">' + icon("phone", 18) + "<span>Call</span></a>" : "") + "</li>";
    }
    function group(level, title, list) {
      var mine = list.filter(function (t) { return t.level === level; });
      if (!mine.length) return "";
      return '<section class="office-group" data-level="' + level + '"><h2>' + esc(title) + ' <span>' + mine.length + '</span></h2><ul class="office-tasks">' +
        mine.map(function (t, i) { return taskRow(t, i >= SHOWN); }).join("") + "</ul>" +
        (mine.length > SHOWN ? '<button type="button" class="office-more" data-office-more>Show ' + (mine.length - SHOWN) + " more</button>" : "") + "</section>";
    }
    /* figures: {label, value, note, open}. opts.board: {deck, cards} drawn by js/office_board.js; without it the page is the
       plain list. waiting: a list that is still being fetched. */
    function today(list, figures, opts) {
      opts = opts || {};
      var words = opts.waiting && !list.length ? (fil ? "Kinukuha ang mga tala mo." : "Getting your records.") : opts.missing && !list.length ? "" : summary(list, opts.waiting || opts.missing);
      var body = (!list.length && opts.waiting ? '<div class="office-clear" role="status"><b>Getting your records…</b><span>What needs you today shows here in a moment.</span></div>'
          : !list.length && opts.missing ? '<div class="office-clear"><b>We cannot tell yet what needs you.</b><span>' + esc(opts.missing) + "</span></div>"
          : list.length ? group("late", "Late", list) + group("today", "Do today", list) + group("soon", "Coming up", list)
          : '<div class="office-clear">' + icon("check", 28) + "<b>You are all caught up.</b><span>New leads, late rent, follow-ups and renewals show here as they come.</span></div>") +
        (opts.note ? '<p class="office-note">' + esc(opts.note) + "</p>" : "");
      if (opts.board) {
        var cards = opts.board.cards || "";
        return '<div class="office-today is-board' + (opts.arriving ? " is-arriving" : "") + '">' + (opts.guide || "") + opts.board.deck({ title: fil ? "Ngayon" : "Today", date: opts.date || "", words: words, next: list[0], adds: opts.adds, gap: opts.waiting ? "The map and the figures light up when your records are in." : "The map and the figures come back when your records can be read.", levels: ["late", "today", "soon"].map(function (l) { return list.filter(function (t) { return t.level === l; }).length; }) }) +
          '<div class="bd-main' + (cards ? list.length < 5 ? " is-few" : "" : " is-one") + '"><div class="bd-tasks">' + body + "</div>" + (cards ? '<div class="bd-cards">' + cards + "</div>" : "") + "</div></div>";
      }
      return '<div class="office-today"><div class="hero office-hero"><div><h1>' + (fil ? "Ngayon" : "Today") + "</h1><p>" + esc(opts.date || "") + (opts.date ? ". " : "") + esc(words) + "</p></div></div>" + body +
        (figures.length ? '<section class="office-group"><h2>' + esc(opts.figuresTitle || "The numbers") + '</h2><div class="office-figures">' + figures.map(function (f) {
          return '<button type="button" class="office-figure" data-office-open="' + esc(f.open.join("|")) + '"><span>' + esc(f.label) + "</span><b>" + esc(f.value) + "</b><em>" + esc(f.note || "") + "</em></button>";
        }).join("") + "</div></section>" : "") + "</div>";
    }

    var TYPES = { page: "Pages", lead: "Leads", listing: "Listings", tenant: "Tenants", guest: "Guests", rental: "Rentals", sale: "Sales", order: "Report orders", person: "People" };
    function results(q, groups) {
      if (!String(q || "").trim()) return '<p class="office-find-hint">Type a name, phone number, address, reference number or page.</p>';
      if (!groups.length) return '<p class="office-find-hint">Nothing found for \u201c' + esc(q) + "\u201d. Try a shorter word or part of the phone number.</p>";
      return groups.map(function (g) {
        return '<section><h3>' + esc(TYPES[g.type] || g.type) + (g.total > g.rows.length ? " <span>" + g.rows.length + " of " + g.total + "</span>" : "") + "</h3>" + g.rows.map(function (r) {
          return '<button type="button" class="office-hit" data-office-open="' + esc(r.open.join("|")) + '"><b>' + esc(r.title) + "</b>" + (r.sub ? "<span>" + esc(r.sub) + "</span>" : "") + "</button>";
        }).join("") + "</section>";
      }).join("");
    }
    function addMenu(items) {
      return items.map(function (x) { return '<button type="button" role="menuitem" class="office-add-item" data-office-add="' + x[0] + '">' + icon(x[2], 18) + "<span>" + esc(x[1]) + "</span></button>"; }).join("");
    }
    return { name: name, short: short, nav: nav, rows: rows, today: today, results: results, addMenu: addMenu };
  }

  return { ROLES: ROLES, AREAS: AREAS, OWN: OWN, DEFAULTS: DEFAULTS, menuFor: menuFor, locate: locate, pageById: pageById, tasks: tasks, summary: summary, find: find, painter: painter };
});
