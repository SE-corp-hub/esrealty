/* The board on Today and the pictures of the Results page (back office, 2026-12-30).
 *
 * js/app.js hands over one plain object with what this person may see; this file decides which
 * figures, charts and words come out of it. The order on Today: what needs you, the figures, the map,
 * then the charts. Every title says what was found. A list that is empty says what to do, never a
 * chart with nothing in it.
 *
 * d: { today: "2026-12-30", span: "month" | "quarter" | "year", map: "listings" | "leads" | "sales" | "rentals",
 *      leads:    [{on, status, source, town, lost}],           sales: [{on: closed, stage, value, fee, unpaid, town, agent}],
 *      rent:     [{on, value}], spent: [{on, value}], owed, late: number of tenants, ages: [4 sums],
 *      units:    [{name, state, note, town}],                  listings: [{on, value, status, kind, town}], inquiries,
 *      at: the page it is for, when that page needs no button to itself,
 *      looks:    [{id, title, seen, asked}], people: [{name, sales, worth, leads, won, homes}] }
 * A part this person may not see is left out.
 *
 * UMD: the browser gets window.ESREALTY_BOARD, Node gets the same object for the test. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./office_stats.js"), require("./office_charts.js"));
  else root.ESREALTY_BOARD = factory(root.ESREALTY_STATS, root.ESREALTY_CHARTS);
})(typeof self !== "undefined" ? self : this, function (S, CH) {
  "use strict";

  var CLOSED = { doas: 1, done: 1 };
  var STAGES = [["reservation", "Reserved"], ["cts", "Contract to Sell"], ["doas", "Deed of Sale"], ["done", "Finished"]];
  var STEPS = [["new", "Not called yet"], ["contacted", "Called"], ["site-visit", "Viewing"], ["offer", "Offer made"], ["negotiation", "Talking about the price"]];
  var MAPS = [["listings", "Listings", "listed"], ["leads", "Leads", "open leads"], ["sales", "Sales", "sales"], ["rentals", "Rentals", "units"]];
  function plural(n, one, many) { return n + " " + (n === 1 ? one : many || one + "s"); }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  function painter(h) {
    var esc = h.esc, icon = h.icon, money = function (n) { return h.money(Math.round(n)); }, P = CH.painter({ esc: esc });
    var peso = function (n) { return n ? "₱" + S.short(n) : "0"; }, count = function (n) { return String(n); };

    function spans(on) {
      return '<div class="bd-switch" role="group" aria-label="Time">' + S.SPANS.map(function (s) { return '<button type="button" data-board-span="' + s[0] + '" aria-pressed="' + (s[0] === on) + '">' + esc(s[1]) + "</button>"; }).join("") + "</div>";
    }
    function rentName(d) { return d.nights ? "Rent and bookings" : "Rent collected"; } // nights: guests by the night paid too
    function closed(d) { return (d.sales || []).filter(function (s) { return CLOSED[s.stage]; }); }
    function going(d) { return (d.sales || []).filter(function (s) { return !CLOSED[s.stage]; }); }
    function openLeads(d) { return (d.leads || []).filter(function (l) { return l.status !== "closed" && l.status !== "lost"; }); }
    function fees(d) { return closed(d).map(function (s) { return { on: s.on, value: s.fee || 0 }; }); }

    /* ---- the figures ---- */
    function vitals(d) {
      var sp = S.span(d.span, d.today), cols = S.months(d.today, 12), out = [], f;
      if (d.leads) {
        f = S.figure(d.leads.map(function (l) { return { on: l.on }; }), sp);
        out.push({ label: "New leads", value: count(f.now), trend: f.trend, note: f.words, line: S.monthly(d.leads.map(function (l) { return { on: l.on }; }), cols), open: ["page", "leads"] });
      }
      if (d.sales) {
        f = S.figure(closed(d), sp, peso);
        var n = S.within(closed(d), sp.from, sp.to).length;
        out.push({ label: n ? plural(n, "sale") + " closed" : "Sales closed", value: money(f.now), trend: f.trend, note: f.words, line: S.monthly(closed(d), cols), open: ["page", "sales"] });
        if (d.fees) {
          f = S.figure(fees(d), sp, peso);
          var left = S.sum(closed(d).filter(function (s) { return s.unpaid; }).map(function (s) { return { value: s.fee }; }));
          out.push({ label: "Commission", value: money(f.now), trend: left ? "" : f.trend, note: left ? money(left) + " not paid out yet" : f.words, line: S.monthly(fees(d), cols), open: ["page", "commission"], c: "c2" });
        }
      }
      if (d.rent) {
        f = S.figure(d.rent, sp, peso);
        out.push({ label: rentName(d), value: money(f.now), trend: d.owed > 0 ? "" : f.trend, note: d.owed > 0 ? money(d.owed) + " still owed" : f.words, late: d.owed > 0, line: S.monthly(d.rent, cols), open: ["page", "rentals"] });
      }
      if (d.listings) {
        var live = d.listings.filter(function (l) { return l.status !== "sold"; }), held = live.filter(function (l) { return l.status === "reserved"; }).length;
        out.push({ label: "Listed now", value: count(live.length), parts: live.length ? [["Open", live.length - held, "c1"], ["Reserved", held, "c2"]] : null, note: d.inquiries ? plural(d.inquiries, "inquiry", "inquiries") + " to answer" : live.length ? money(S.sum(live)) + " in all" : "Nothing is listed yet", open: ["page", "listings"] });
      }
      return out;
    }
    // A figure that was never more than zero says so in two words.
    function noteOf(f) { return f.line && !f.line.some(Boolean) && !f.late ? "Nothing yet" : f.note; }
    function tiles(list) {
      return '<div class="office-figures" style="--n:' + list.length + '">' + list.map(function (f) {
        return '<button type="button" class="office-figure ' + (f.c || "c1") + '" data-office-open="' + esc(f.open.join("|")) + '"><span>' + esc(f.label) + "</span><b>" + esc(f.value) + "</b>" + (f.line ? P.spark(f.line) : "") + (f.parts ? '<span class="bd-parts"><i>' + f.parts.map(function (p) { return p[1] ? '<i class="' + p[2] + '" style="flex:' + p[1] + ' 0 0"></i>' : ""; }).join("") + "</i>" + esc(f.parts.filter(function (p) { return p[1]; }).map(function (p) { return p[1] + " " + p[0].toLowerCase(); }).join(", ")) + "</span>" : "") +
          '<em class="' + (f.late ? "is-late" : f.trend ? "is-" + f.trend : "") + '">' + esc(noteOf(f)) + "</em></button>";
      }).join("") + "</div>";
    }

    /* ---- the map ---- */
    function mapRows(d, id) { return id === "leads" ? openLeads(d) : id === "sales" ? d.sales : id === "rentals" ? d.units : d.listings.filter(function (l) { return l.status !== "sold"; }); }
    function mapsOf(d) { return MAPS.filter(function (m) { return m[0] === "rentals" ? !!d.units : !!d[m[0]]; }); }
    // What one map shows: its towns, the sentence for it and what is not on it.
    function mapOf(d, m) {
      var id = m[0], t = S.byTown(rowsOf(mapRows(d, id))), towns = Object.keys(t.at).length, all = Object.keys(t.at).reduce(function (a, k) { return a + t.at[k]; }, 0), left = [];
      if (t.elsewhere) left.push(t.elsewhere + " outside Batangas");
      if (t.unknown) left.push(t.unknown + " with no town written");
      return { at: t.at, towns: towns, left: left.length ? cap(left.join(", ")) + "." : "",
        say: towns ? { listings: all + " listed", leads: plural(all, "open lead"), sales: plural(all, "sale"), rentals: plural(all, "rental unit") }[id] + " in " + plural(towns, "town") + " of Batangas" : { listings: "Each home or lot you list lights up its town", leads: "A lead lights up the town it asks about", sales: "Each sale lights up its town", rentals: "Each rental unit lights up its town" }[id],
        draw: P.hologram({ at: t.at, unit: function (n) { return { listings: "listed", leads: n === 1 ? "open lead" : "open leads", sales: n === 1 ? "sale" : "sales", rentals: n === 1 ? "unit" : "units" }[id]; } }) };
    }
    function map(d) {
      var may = mapsOf(d); if (!may.length) return "";
      // The one that was picked, else the first that has something to show.
      var here = may.filter(function (m) { return m[0] === d.map; })[0] || may.filter(function (m) { return Object.keys(S.byTown(rowsOf(mapRows(d, m[0]))).at).length; })[0] || may[0], m = mapOf(d, here);
      return '<div class="deck-map"><div class="bd-switch" role="group" aria-label="What the map shows">' + may.map(function (x) { return '<button type="button" data-board-map="' + x[0] + '" aria-pressed="' + (x[0] === here[0]) + '">' + esc(x[1]) + "</button>"; }).join("") + "</div>" + m.draw +
        '<div class="deck-foot"><p class="deck-say">' + esc(m.say + "." + (m.left ? " " + m.left : "")) + "</p>" + (m.towns ? '<details class="ch-table"><summary>Show the numbers</summary>' + P.table(["Town", here[1]], P.townRows(m.at)) + "</details>" : "") + "</div></div>";
    }
    function rowsOf(list) { return list.map(function (x) { return { town: x.town }; }); }

    /* ---- the charts ---- */
    var made = {
      money: function (d) {
        if (!d.rent && !d.fees) return "";
        var cols = S.months(d.today, 12), series = [], sum = 0;
        if (d.rent) series.push({ name: rentName(d), c: "c1", values: S.monthly(d.rent, cols) });
        if (d.fees) series.push({ name: "Commission earned", c: "c2", values: S.monthly(fees(d), cols) });
        // One of the two that never had a peso stays out of the picture.
        series = series.filter(function (s) { return s.values.some(Boolean); }); if (!series.length) return "";
        var two = series.length > 1, rent = series[0].c === "c1";
        series.forEach(function (s) { sum += s.values[11]; });
        return P.card({ id: "money", title: sum ? money(sum) + (two ? " earned this month" : rent ? (d.nights ? " from rent and bookings this month" : " of rent this month") : " of commission this month") : "Nothing earned yet this month",
          sub: two ? rentName(d) + ", and commission of the sales that closed, month by month." : rent ? rentName(d) + ", month by month." : "Commission of the sales that closed, month by month.",
          body: P.columns({ cols: cols, series: series, say: money, axis: peso }), heads: ["Month"].concat(series.map(function (s) { return s.name; }), series.length > 1 ? ["Together"] : []),
          rows: cols.map(function (c, i) { return [c.long].concat(series.map(function (s) { return money(s.values[i]); }), series.length > 1 ? [money(series[0].values[i] + series[1].values[i])] : []); }).reverse() });
      },
      sold: function (d) {
        var cols = S.months(d.today, 12), done = closed(d); if (!done.length) return "";
        var v = S.monthly(done, cols), n = S.monthly(done.map(function (s) { return { on: s.on }; }), cols), sp = S.span(d.span, d.today), f = S.figure(done, sp, money), k = S.within(done, sp.from, sp.to).length, lost = S.undated(done);
        return P.card({ id: "sold", title: f.now ? money(f.now) + " sold " + sp.words : "Nothing sold " + (d.span === "month" ? "yet this month" : sp.words), sub: (k ? plural(k, "sale") + ". " : "") + f.words + (lost ? ". " + plural(lost, "sale has", "sales have") + " no date and " + (lost === 1 ? "is" : "are") + " not in the chart" : "") + ".",
          body: P.columns({ cols: cols, series: [{ name: "Sold", c: "c1", values: v }], say: money, axis: peso }), heads: ["Month", "Sales", "Worth"], rows: cols.map(function (c, i) { return [c.long, count(n[i]), money(v[i])]; }).reverse() });
      },
      road: function (d) {
        if (!d.sales || !d.sales.length) return "";
        var sp = S.span(d.span, d.today), on = going(d), steps = STAGES.map(function (s) {
          var list = d.sales.filter(function (x) { return x.stage === s[0]; }); if (s[0] === "done") list = S.within(list, sp.from, sp.to);
          return { name: s[1] + (s[0] === "done" ? " " + sp.words : ""), n: list.length, worth: list.length ? peso(S.sum(list)) : "None", full: money(S.sum(list)), open: ["page", "sales"] };
        });
        return P.card({ id: "road", title: on.length ? plural(on.length, "sale") + " on the way, worth " + money(S.sum(on)) : "No sale is on the way", sub: "How far each sale has come. It counts as closed from the Deed of Sale on.",
          body: P.road(steps), heads: ["Step", "Sales", "Worth"], rows: steps.map(function (s) { return [s.name, count(s.n), s.full]; }) });
      },
      steps: function (d) {
        var open = openLeads(d); if (!d.leads || !d.leads.length) return "";
        var rows = STEPS.map(function (s) { return { name: s[1], value: open.filter(function (l) { return (l.status || "new") === s[0]; }).length, c: "c1" }; }), wait = rows[0].value;
        return P.card({ id: "steps", title: plural(open.length, "open lead") + (wait ? ", " + wait + " not called yet" : open.length ? ", all of them called" : ""), sub: "Where your open leads are now.",
          body: P.bars(rows, count), foot: '<button type="button" class="office-more" data-office-open="page|leads">Open Leads</button>' });
      },
      newLeads: function (d) {
        var cols = S.months(d.today, 12), rows = (d.leads || []).map(function (l) { return { on: l.on }; }); if (!rows.length) return "";
        var v = S.monthly(rows, cols), sp = S.span(d.span, d.today), f = S.figure(rows, sp);
        return P.card({ id: "newLeads", title: plural(f.now, "new lead") + " " + sp.words, sub: f.words + ".", body: P.columns({ cols: cols, series: [{ name: "New leads", c: "c1", values: v }], say: count, whole: true }),
          heads: ["Month", "New leads"], rows: cols.map(function (c, i) { return [c.long, count(v[i])]; }).reverse() });
      },
      sources: function (d) {
        var sp = S.span(d.span, d.today), list = S.within(d.leads, sp.from, sp.to); if (!list.length) return "";
        var won = {}, rows = S.ranked(list.map(function (l) { if (l.status === "closed") won[l.source] = (won[l.source] || 0) + 1; return { source: l.source }; }), function (r) { return r.source; }, 7, "other places");
        rows.forEach(function (r) { r.note = won[r.name] ? won[r.name] + " became a sale" : ""; });
        return P.card({ id: "sources", title: rows.length > 1 && rows[0].value === rows[1].value ? "Your leads come from " + plural(rows.length, "place") : "Most leads come from " + rows[0].name, sub: plural(list.length, "lead") + " that came " + sp.words + ".", body: P.bars(rows, count) });
      },
      lost: function (d) {
        var list = (d.leads || []).filter(function (l) { return l.status === "lost"; }), won = (d.leads || []).filter(function (l) { return l.status === "closed"; }).length; if (!list.length) return "";
        var rows = S.ranked(list, function (l) { return l.lost || "No reason written"; }, 6, "other reasons");
        return P.card({ id: "lost", title: won + " won and " + list.length + " lost", sub: "Why the lost ones went, since the start.", body: P.bars(rows, count, "c2") });
      },
      units: function (d) {
        if (!d.units || !d.units.length) return "";
        var full = d.units.filter(function (u) { return u.state !== "empty"; }).length, n = d.units.length;
        return P.card({ id: "units", title: d.nights ? full + " of " + n + " units are in use tonight" : full === n ? (n === 1 ? "Your unit has a tenant" : "All " + n + " units have a tenant") : full + " of " + n + " units have a tenant", sub: d.owed > 0 ? money(d.owed) + " of rent is late, from " + plural(d.late, "tenant") + "." : full ? "Nobody is behind with the rent." : "", body: P.windows(d.units),
          heads: ["Unit", "Now", "Who"], rows: d.units.map(function (u) { return [u.name, { full: "Rent is up to date", late: "Rent is late", empty: "Empty" }[u.state], u.note || ""]; }), foot: d.at === "rentals" ? "" : '<button type="button" class="office-more" data-office-open="page|rentals">Open Rentals</button>' });
      },
      rent: function (d) {
        if (!d.rent || !d.rent.length) return "";
        var cols = S.months(d.today, 12), v = S.monthly(d.rent, cols), sp = S.span(d.span, d.today), f = S.figure(d.rent, sp, money);
        return P.card({ id: "rent", title: money(f.now) + (d.nights ? " from rent and bookings " : " of rent collected ") + sp.words, sub: f.words + ".", body: P.columns({ cols: cols, series: [{ name: rentName(d), c: "c1", values: v }], say: money, axis: peso }), heads: ["Month", rentName(d)], rows: cols.map(function (c, i) { return [c.long, money(v[i])]; }).reverse() });
      },
      left: function (d) {
        if (!d.rent || !d.spent) return "";
        var sp = S.span(d.span, d.today), got = S.sum(S.within(d.rent, sp.from, sp.to)), out = S.sum(S.within(d.spent, sp.from, sp.to)); if (!got && !out) return "";
        return P.card({ id: "left", title: got >= out ? money(got - out) + " is left after costs" : "Costs were " + money(out - got) + " more than the " + (d.nights ? "income" : "rent"), sub: rentName(d) + " " + sp.words + ", and what went to expenses" + (d.nights ? ", cleaning, fees" : "") + " and finished repairs.",
          body: P.split(got >= out ? [{ name: "Left after costs", value: got - out, c: "c1" }, { name: "Expenses and repairs", value: out, c: "c2" }] : [{ name: rentName(d), value: got, c: "c1" }, { name: d.nights ? "Costs above that" : "Costs above the rent", value: out - got, c: "c2" }], money) });
      },
      ages: function (d) {
        if (!d.ages || !(d.owed > 0)) return "";
        var names = ["Up to 30 days", "31 to 60 days", "61 to 90 days", "More than 90 days"], old = d.ages[2] + d.ages[3];
        return P.card({ id: "ages", title: money(d.owed) + " of rent is late", sub: old ? money(old) + " of it for more than two months." : "None of it for more than two months.", body: P.split(names.map(function (n, i) { return { name: n, value: d.ages[i], c: "o" + (i + 1) }; }), money) });
      },
      who: function (d) {
        var p = (d.people || []).filter(function (x) { return x.sales || x.leads || x.worth; }); if (!p.length) return "";
        return P.card({ id: "who", title: p[0].worth ? p[0].name + " sold the most" : "Nobody has closed a sale yet", sub: "Closed sales since the start, by the agent who handled them.",
          body: P.bars(p.slice(0, 8).map(function (x) { return { name: x.name, value: x.worth, note: [plural(x.sales, "sale"), x.leads ? x.won + " of " + plural(x.leads, "lead") + " won" : "", x.homes ? plural(x.homes, "listing") : ""].filter(Boolean).join(", ") }; }), money), heads: ["Name", "Sales", "Worth", "Leads", "Won"], rows: p.map(function (x) { return [x.name, count(x.sales), money(x.worth), count(x.leads), count(x.won)]; }),
          foot: '<button type="button" class="office-more" data-tperf-refresh>Read again</button>' });
      },
      payouts: function (d) {
        if (!d.fees || !d.pay) return "";
        var all = d.pay.pending + d.pay.approved + d.pay.paid; if (!all) return "";
        var left = d.pay.pending + d.pay.approved;
        return P.card({ id: "payouts", title: left ? money(left) + " of commission is still to go out" : "Every commission is paid", sub: "Commission of every closed sale, " + money(all) + " in all.", foot: '<button type="button" class="office-more" data-office-open="page|commission">Open Commission</button>',
          body: P.split([{ name: "To approve", value: d.pay.pending, c: "o1" }, { name: "Approved, to pay", value: d.pay.approved, c: "o2" }, { name: "Paid", value: d.pay.paid, c: "o4" }], money) });
      },
      earned: function (d) {
        var rows = d.fees ? fees(d) : []; if (!S.sum(rows)) return "";
        var cols = S.months(d.today, 12), v = S.monthly(rows, cols), n = S.monthly(closed(d).map(function (s) { return { on: s.on }; }), cols), all = S.sum(v.map(function (x) { return { value: x }; }));
        return P.card({ id: "earned", title: money(all) + " of commission in 12 months", sub: "By the month the sale closed.", body: P.columns({ cols: cols, series: [{ name: "Commission earned", c: "c2", values: v }], say: money, axis: peso }), heads: ["Month", "Sales", "Commission"], rows: cols.map(function (c, i) { return [c.long, count(n[i]), money(v[i])]; }).reverse() });
      },
      kinds: function (d) {
        var live = (d.listings || []).filter(function (l) { return l.status !== "sold"; }); if (!live.length) return "";
        var rows = S.ranked(live.map(function (l) { return { kind: l.kind, value: 1 }; }), function (l) { return l.kind; }, 7, "other kinds"), worth = {};
        live.forEach(function (l) { worth[l.kind] = (worth[l.kind] || 0) + (l.value || 0); });
        rows.forEach(function (r) { r.note = worth[r.name] ? money(worth[r.name]) + " in all" : ""; });
        return P.card({ id: "kinds", title: plural(live.length, "home or lot", "homes and lots") + " listed", sub: "By kind, with what they ask together.", body: P.bars(rows, count) });
      },
      looks: function (d) {
        var l = (d.looks || []).slice(0, 7); if (!l.length) return "";
        return P.card({ id: "looks", title: "People look at " + l[0].title + " the most", sub: "How often each page was opened on the website, since the start.", body: P.bars(l.map(function (x) { return { name: x.title, value: x.seen, side: plural(x.seen, "time"), note: x.asked ? plural(x.asked, "person", "people") + " asked about it" : "Nobody asked yet", open: ["listing", x.id] }; }), count) });
      },
      where: function (d) { var m = mapOf(d, MAPS[0]); return m.towns ? P.card({ id: "where", title: m.say, sub: m.left, body: m.draw, heads: ["Town", "Listed"], rows: P.townRows(m.at) }) : ""; }
    };
    function cards(d, names) { return names.map(function (n) { return made[n](d); }).join(""); }

    /* ---- Today ---- */
    // Nothing is waiting: the first card offers what can be added. list: [[id, name, icon]]
    function adds(d, list) {
      var may = (list || []).filter(function (x) { return x[0] === "listing" || x[0] === "lead" || x[0] === "sale"; }); if (!d || !may.length) return "";
      var bare = d.listings && !d.listings.length && may.some(function (x) { return x[0] === "listing"; });
      if (bare) may.sort(function (a, b) { return (b[0] === "listing") - (a[0] === "listing"); });
      return '<div class="deck-next"><span>Nothing is late</span><b>' + (bare ? "Add your first listing" : "Add what came in today") + "</b><em>The figures and the map grow with every record.</em>" + '<div class="office-buttons">' +
        may.map(function (x, i) { return '<button type="button" class="btn ' + (i ? "btn-ghost" : "btn-primary") + '" data-office-add="' + esc(x[0]) + '">Add a ' + esc(x[1].toLowerCase()) + "</button>"; }).join("") + "</div></div>";
    }
    /* o: {title, date, words, next: {title, detail, when, late, open, phone}, levels: [late, today, soon], look, lookSwitch, adds: [[id, name]],
       gap: what the dark map says while d is null (records on their way, or not read)} */
    function deck(d, o) {
      var lv = o.levels || [0, 0, 0], names = [["late", "Late"], ["today", "Do today"], ["soon", "Coming up"]], tel = o.next && o.next.phone ? String(o.next.phone).replace(/[^\d+]/g, "") : "";
      var bar = lv[0] + lv[1] + lv[2] ? '<div class="deck-bar">' + names.map(function (x, i) { return lv[i] ? '<button type="button" class="l-' + x[0] + '" data-board-jump="' + x[0] + '" style="flex:' + lv[i] + ' 1 auto"><i></i><b>' + lv[i] + "</b> " + x[1] + "</button>" : ""; }).join("") + "</div>" : "";
      var next = o.next ? '<div class="deck-next"><span>Start with</span><b>' + esc(o.next.title) + "</b><em>" + esc([o.next.detail, o.next.when].filter(Boolean).join(". ")) + '</em><div class="office-buttons"><button type="button" class="btn btn-primary" data-office-open="' + esc(o.next.open.join("|")) + '">Open it</button>' +
        (tel.length >= 7 ? '<a class="btn btn-ghost" href="tel:' + esc(tel) + '">' + icon("phone", 16) + " Call</a>" : "") + "</div></div>" : adds(d, o.adds);
      return '<section class="deck" data-look="' + (o.look === "bright" ? "bright" : "night") + '"><div class="deck-head hero office-hero"><div class="deck-day"><h1>' + esc(o.title) + "</h1>" + (o.lookSwitch ? '<button type="button" class="deck-look" data-board-look="' + (o.look === "bright" ? "night" : "bright") + '">' + icon(o.look === "bright" ? "moon" : "sun", 17) + "<span>" + (o.look === "bright" ? "Night look" : "Bright look") + "</span></button>" : "") + "</div>" +
        "<p>" + esc([o.date ? o.date + "." : "", o.words].filter(Boolean).join(" ")) + "</p>" + bar + next + (o.after || "") + "</div>" + (d ? map(d) + '<div class="deck-vitals">' + spans(d.span) + tiles(vitals(d)) + "</div>" : '<div class="deck-map">' + P.hologram({ at: {}, unit: function () { return "yet"; } }) + '<div class="deck-foot"><p class="deck-say">' + esc(o.gap || "") + "</p></div></div>") + "</section>";
    }
    function todayCards(d) { return cards(d, d.rent || d.fees ? ["money", "road", "steps", "units"] : ["sold", "road", "steps", "sources"]); }

    /* ---- Results ---- */
    var SHEETS = [["sales", "Sales"], ["leads", "Leads"], ["listings", "Listings"], ["rentals", "Rentals"]];
    var EMPTY = { sales: ["No sale is written yet", "Add a sale when a buyer reserves, and its road shows here.", "sales", "Open Sales"], leads: ["No leads yet", "They show here as they come in from the website, or when you add one.", "leads", "Open Leads"], listings: ["Nothing is listed yet", "Add a home or a lot and it shows here.", "listings", "Open Listings"], rentals: ["No rental units yet", "Add a unit and its tenant, and the rent shows here.", "rentals", "Open Rentals"] };
    function sheetsOf(d) { return SHEETS.filter(function (s) { return s[0] === "rentals" ? !!d.units : !!d[s[0]]; }); }
    // The sheet that was picked, else the first with something on it.
    function sheetOf(d, id) { var may = sheetsOf(d), full = may.filter(function (s) { return (s[0] === "rentals" ? d.units : d[s[0]]).length; }); return (may.filter(function (s) { return s[0] === id; })[0] || full[0] || may[0] || [""])[0]; }
    function sheet(d, id) {
      var may = sheetsOf(d), pick = sheetOf(d, id), here = may.filter(function (s) { return s[0] === pick; })[0]; if (!here) return "";
      var body = cards(d, { sales: ["sold", "road", "payouts", "who"], leads: ["newLeads", "steps", "sources", "lost"], listings: ["where", "kinds", "looks"], rentals: ["units", "rent", "left", "ages"] }[here[0]]), e = EMPTY[here[0]];
      return '<div class="bd-filters"><div class="bd-switch is-tabs" role="group" aria-label="Report">' + may.map(function (s) { return '<button type="button" data-board-sheet="' + s[0] + '" aria-pressed="' + (s === here) + '">' + esc(s[1]) + "</button>"; }).join("") + "</div>" + '<div class="bd-more">' + (here[0] === "listings" ? "" : spans(d.span)) + (body ? '<button type="button" class="btn btn-ghost" data-board-print="' + esc(here[1]) + '">' + icon("print", 15) + " Print</button>" : "") + "</div></div>" +
        (body ? '<div class="bd-cards" data-sheet="' + here[0] + '">' + body + "</div>" : '<div class="office-empty"><h2>' + esc(e[0]) + "</h2><p>" + esc(e[1]) + '</p><button type="button" class="btn btn-ghost" data-office-open="page|' + e[2] + '">' + esc(e[3]) + "</button></div>");
    }

    return { deck: deck, vitals: vitals, tiles: tiles, map: map, cards: cards, todayCards: todayCards, sheet: sheet, sheetOf: sheetOf, sheetsOf: sheetsOf, spans: spans };
  }

  return { painter: painter, MAPS: MAPS };
});
