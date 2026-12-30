/* Paid Location Business Report: the start-up calculator as the customer sees it.
 *
 * Four short groups to fill in (paid once, paid every month, what is sold, the money in hand). Beside them a shop
 * goes up from the figures (js/location_shop.js) over the two sums that matter, with a slider for the sales; below
 * them the answer: what the money to open is for, and what a month leaves.
 * The sums are in js/location_money.js, which the PDF and the spreadsheet use too. js/location_scene.js keeps
 * what is typed and calls the parts below again. The same calculator stands on a page of its own
 * (#/location-report?step=calculator), where a customer can try any business before ordering a report.
 *
 * Rules it keeps:
 *   - Every figure can be changed. The first ones are examples and are marked so.
 *   - Nothing is added in silence: a cost we have no figure for starts at nothing.
 *   - It never says what a business will earn. It answers "with these figures". */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./location_money.js"), require("./location_shop.js"));
  else root.ESREALTY_LR_CALC = factory(root.ESREALTY_LR_MONEY, root.ESREALTY_LR_SHOP);
})(typeof self !== "undefined" ? self : this, function (MONEY, SHOP) {
  "use strict";
  function n(v) { v = Number(v); return isFinite(v) ? v : 0; }
  function nf(v) { return String(Math.round(n(v))).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function peso(v) { v = Math.round(n(v)); var a = Math.abs(v); return (v < 0 ? "\u2212" : "") + "\u20b1" + (a >= 1e12 ? (Math.round(a / 1e10) / 100) + " trillion" : a >= 1e9 ? (Math.round(a / 1e7) / 100) + " billion" : a >= 1e6 ? (Math.round(a / 1e4) / 100) + " million" : nf(MONEY.near(a))); }
  /* What a person types: 15000, 15,000, 15k, 1.5 million, ₱200. Null when there is no number in it. */
  function read(text) { text = String(text == null ? "" : text).trim(); if (!text) return 0; return /\d/.test(text) ? Math.min(1e9, MONEY.amount(text)) : null; }
  /* The number as the box shows it. */
  function show(v) { v = n(v); if (!v) return ""; var d = Math.round(v * 100) / 100, whole = Math.floor(d), rest = Math.round((d - whole) * 100); return nf(whole) + (rest ? "." + ("0" + rest).slice(-2) : ""); }

  // [name, label, hint, kind]. Kinds: peso, or a plain number.
  var ONCE = [["setup", "Setup and equipment", "", "peso"], ["build", "Building or renovation", "", "peso"], ["stock", "First stock", "If it is not in the cost above", "peso"], ["permits", "Permits and registration", "DTI, barangay, mayor\u2019s permit, BIR", "peso"], ["signs", "Signs and opening day", "", "peso"], ["deposit", "Months of rent paid ahead", "Deposit and advance", "num"], ["reserve", "Months of bills kept in cash", "For the slow first months", "num"]];
  var MONTH = [["rent", "Rent", "", "peso"], ["staff", "Workers you pay", "", "num"], ["wage", "Pay a day for each worker", "13th month and benefits are added", "peso"], ["other", "Electricity, water and other bills", "", "peso"], ["net", "Internet and phone", "", "peso"], ["supplies", "Repairs and supplies", "", "peso"], ["ads", "Ads and promos", "", "peso"], ["loan", "Loan payment", "", "peso"], ["own", "Your own pay", "", "peso"]];
  var HAVE = [["have", "Your own money", "", "peso"], ["borrow", "Money you will borrow", "Type its payment under \u201cPay every month\u201d", "peso"]];
  var NEXT = { once: "Next: what you pay every month", month: "Next: what you sell", sell: "Next: the money you have", have: "See the result" };
  var MOST = 8; // rows of their own in each group

  /* The highest number on the slider: past the sales that pay the bills and past the plan, on a round number. */
  function top(i, even) {
    var v = Math.max(10, isFinite(even) ? even * 2.5 : 0, n(i.qty) * 1.5), p = Math.pow(10, Math.floor(Math.log10(v))), k = [1, 2, 3, 5, 10].filter(function (x) { return x * p >= v; })[0] || 10;
    return Math.max(10, k * p);
  }

  function page(ui) {
    var esc = ui.esc, ico = ui.ico, E = ui.E, T = ui.T;
    /* What one sale is, in the language of the page. */
    function unit(i, many) { var w = i.unit + (many ? "s" : ""); return T(w); }
    function per(i) { return i.monthly ? T("a month") : T("a day"); }

    function box(i, f, more) {
      var v = f[0] === "cost" ? n(i.sale) * n(i.goods) / 100 : i[f[0]], pesos = f[3] === "peso";
      return '<label class="lr-cf"><span>' + (f[4] || E(f[1])) + '</span><span class="' + (pesos ? "lr-peso" : "lr-num") + '">' + (pesos ? '<i aria-hidden="true">\u20b1</i>' : "") + '<input type="text" inputmode="decimal" autocomplete="off" maxlength="16" name="lrc-' + f[0] + '" value="' + show(v) + '" placeholder="' + (f[0] === "setup" ? E("Not known yet") : "0") + '"></span>' + (f[2] ? '<small>' + E(f[2]) + '</small>' : "") + (more || "") + '</label>';
    }
    /* Costs of the customer's own, with a name for each. */
    function rows(i, group) {
      var list = (i[group] || []);
      return list.map(function (x, k) {
        return '<div class="lr-cown"><input type="text" name="lrcn-' + group + '-' + k + '" maxlength="40" autocomplete="off" value="' + esc(x.name || "") + '" placeholder="' + E("What is it?") + '" aria-label="' + E("What is it?") + '"><span class="lr-peso"><i aria-hidden="true">\u20b1</i><input type="text" inputmode="decimal" autocomplete="off" maxlength="16" name="lrcp-' + group + '-' + k + '" value="' + show(x.pesos) + '" placeholder="0" aria-label="' + E("Amount in pesos") + '"></span><button type="button" data-lrc-off="' + group + '-' + k + '" aria-label="' + E("Take this line off") + '">' + ico("cross") + '</button></div>';
      }).join("") + (list.length < MOST ? '<button type="button" class="lr-link lr-cadd" data-lrc-add="' + group + '">' + ico("plus") + E("Add your own cost") + '</button>' : "");
    }
    function onceSum(i) { var m = MONEY.money(Object.assign({}, i, { reserve: 0 })); return m.total; }
    /* What each group comes to, beside its name, so a closed group still says its answer. */
    function sums(i) {
      var have = n(i.have) + n(i.borrow);
      return { once: esc(peso(onceSum(i))), month: E("{sum} a month", { sum: peso(MONEY.fixed(i)) }), sell: E("{price} each", { price: "\u20b1" + (show(i.sale) || "0") }), have: have ? esc(peso(have)) : E("Not typed yet") };
    }
    function group(id, icon, name, sum, html, open) {
      return '<details class="lr-cg" data-lrc-group="' + id + '"' + (open ? " open" : "") + '><summary><i>' + ico(icon) + '</i><span><b>' + E(name) + '</b><small data-lrc-sum="' + id + '">' + sum + '</small></span></summary><div class="lr-cbody">' + html + '<button type="button" class="lr-btn lr-btn-quiet lr-cnextg" data-lrc-next="' + id + '">' + E(NEXT[id]) + '</button></div></details>';
    }
    function groups(i, open, notes) {
      var s = sums(i), one = T(i.unit), g = function (list, extra) { return '<div class="lr-cfs">' + list.map(function (f) { return box(i, f); }).join("") + '</div>' + (extra || ""); };
      open = open || { once: 1 };
      return group("once", "hammer", "Pay once, before you open", s.once, (notes || "") + g(ONCE) + '<div data-lrc-rows="once">' + rows(i, "once") + '</div>', open.once) +
        group("month", "calendar", "Pay every month", s.month, g(MONTH) + '<div data-lrc-rows="month">' + rows(i, "month") + '</div>', open.month) +
        group("sell", "shop", "What you sell", s.sell, g([["qty", "", "", "num", E(i.monthly ? "How many {units} a month" : "How many {units} a day", { units: unit(i, true) })], ["sale", "", "", "peso", E("Price for each {unit}", { unit: one })], ["cost", "", "Goods, ingredients, packaging", "peso", E("What each {unit} costs you", { unit: one })]].concat(i.monthly ? [] : [["days", "Days open a month", "", "num"]])), open.sell) +
        group("have", "wallet", "The money you have", s.have, g(HAVE), open.have);
    }

    /* The name of a line of money: the customer's own words stay as they typed them. */
    function called(label) { var m = /^Bills for the first ([\d.]+) months$/.exec(label); return m ? E("Bills for the first {n} months", { n: m[1] }) : E(label); }
    /* The answer, part 1: what it takes to open, against the money in hand. */
    function need(i, b) {
      var c = MONEY.calc(i, b), m = MONEY.money(i), all = m.lines.reduce(function (t, x) { return t + x.pesos; }, 0) || 1, big = m.lines.slice().sort(function (x, y) { return y.pesos - x.pesos; }), four = big.slice(0, 4), rest = big.slice(4).reduce(function (t, x) { return t + x.pesos; }, 0);
      if (rest) four.push({ label: big.length === 5 ? big[4].label : T("Everything else"), pesos: rest });
      return '<h3>' + E("You need, to open") + '</h3><p class="lr-cbig"><b>' + esc(peso(m.total)) + '</b></p>' +
        (c.partial ? '<p class="lr-cnote">' + E("The equipment is not in it yet. Ask a supplier for a price and type it in.") + '</p>' : "") +
        (c.gap == null ? "" : c.gap > 0 ? '<p class="lr-cstate lr-cno">' + ico("flag") + E("You are {sum} short.", { sum: peso(c.gap) }) + '</p>' : '<p class="lr-cstate lr-cyes">' + ico("check") + (peso(-c.gap) === "\u20b10" ? E("You have enough.") : E("You have enough, with {sum} to spare.", { sum: peso(-c.gap) })) + '</p>') +
        '<div class="lr-stack" aria-hidden="true">' + four.map(function (x, k) { return '<i class="lr-stack-' + (k + 1) + '" style="flex-grow:' + Math.max(0.02, x.pesos / all).toFixed(3) + '"></i>'; }).join("") + '</div>' +
        '<ul class="lr-stack-key">' + four.map(function (x, k) { return '<li><i class="lr-stack-' + (k + 1) + '"></i><span>' + called(x.label) + '</span><b>' + esc(peso(x.pesos)) + '</b></li>'; }).join("") + '</ul>';
    }
    function back(c) {
      var m = c.cases[1].months;
      if (c.partial) return "";
      if (m === Infinity) return E("The money you put in does not come back.");
      if (!(c.put > 0)) return "";
      if (m > 240) return E("Your money is back after more than 20 years.");
      return m >= 36 ? E("Your money is back in about {n} years.", { n: Math.round(m / 6) / 2 }) : E(Math.max(1, Math.round(m)) === 1 ? "Your money is back in about 1 month." : "Your money is back in about {n} months.", { n: Math.max(1, Math.round(m)) });
    }
    /* Part 2: the sales that pay the bills, with a slider to try more or fewer. It is drawn once; only its words
       and its marks follow, so a finger on the slider never loses it. */
    function trial(i, b) {
      var even = MONEY.targets(i).even;
      return '<h3 data-lrc-even>' + evenSays(i, even) + '</h3><div class="lr-ctry"><p data-lrc-says>' + trySays(i) + '</p><div class="lr-sizer"><input type="range" class="lr-slide" name="lrc-slide" min="0" step="1" ' + marks(i, even) + ' aria-label="' + E("Drag to try more or fewer sales") + '"></div><p class="lr-ctick" data-lrc-tick' + tick(i, even) + '><span>' + E("Pays the bills") + '</span></p></div>';
    }
    function marks(i, even) { var t = top(i, even); return 'max="' + t + '" value="' + Math.min(t, Math.round(n(i.qty))) + '" style="--at:' + Math.min(1, n(i.qty) / t).toFixed(4) + '" aria-valuetext="' + esc(nf(i.qty) + " " + unit(i, n(i.qty) !== 1) + " " + per(i)) + '"'; }
    function tick(i, even) { var t = top(i, even); return isFinite(even) ? ' style="--at:' + Math.min(1, even / t).toFixed(4) + '"' : " hidden"; }
    function evenSays(i, even) {
      if (!isFinite(even)) return E("This price does not cover what each one costs you.");
      var q = Math.ceil(even); return '<b>' + nf(q) + '</b> ' + E(q === 1 ? "{units} {per} pays the bills" : "{units} {per} pay the bills", { units: unit(i, q !== 1), per: per(i) });
    }
    function trySays(i) { return E("If you sell") + ' <b>' + nf(i.qty) + '</b> ' + esc(unit(i, n(i.qty) !== 1)) + ' ' + esc(per(i)); }
    /* Part 3: one month at those sales, as a bar and as a sum. */
    function month(i, b) {
      var c = MONEY.calc(i, b), p = c.cases[1], slow = c.cases[0], all = Math.max(p.sales, p.goods + p.bills, 1), w = function (v) { return Math.max(0, v / all).toFixed(4); }, row = function (cls, name, v, minus) { return '<li><i class="' + cls + '"></i><span>' + E(name) + '</span><b>' + (minus && v > 0 ? "\u2212" : "") + esc(peso(v)) + '</b></li>'; };
      return '<div class="lr-cbar" aria-hidden="true"><i class="lr-cb-goods" style="flex-grow:' + w(p.goods) + '"></i><i class="lr-cb-bills" style="flex-grow:' + w(p.bills) + '"></i>' + (p.left > 0 ? '<i class="lr-cb-left" style="flex-grow:' + w(p.left) + '"></i>' : "") + '</div>' +
        '<ul class="lr-stack-key lr-cmonth">' + row("lr-cb-none", "Sales in a month", p.sales) + row("lr-cb-goods", "What the goods cost you", p.goods, true) + row("lr-cb-bills", "Bills", p.bills, true) + '</ul>' +
        '<p class="lr-cleft' + (p.left < 0 ? " lr-cno" : " lr-cyes") + '"><b>' + esc(peso(Math.abs(p.left))) + '</b> <span>' + E(p.left < 0 ? "short each month" : "left each month, before tax") + '</span></p>' +
        '<p class="lr-cback">' + (p.left < 0 ? "" : back(c) + " ") + (slow.left >= 0 ? E("In a slow month, with 3 in 10 fewer sales, {sum} is left.", { sum: peso(slow.left) }) : p.left >= 0 ? E("In a slow month, with 3 in 10 fewer sales, you are {sum} short.", { sum: peso(-slow.left) }) : "") + '</p>' + (n(i.borrow) > 0 && !(n(i.loan) > 0) ? '<p class="lr-cnote">' + E("The payment for the loan is not in it yet.") + '</p>' : "") +
        '<p class="lr-fine">' + E("Worked out from the figures you see here. It is not a forecast or a promise of income. Income tax is not in it.") + '</p>';
    }
    /* The same figures in a slow and a busy month, and when a cost goes up. Rivals are left out: it has no place yet. */
    function ways(i, b) {
      var c = MONEY.calc(i, b), left = function (x) { return '<b>' + esc(peso(Math.abs(x.left))) + '</b><span>' + E(x.left < 0 ? "short each month" : "left each month, before tax") + '</span>'; };
      return '<ul class="lr-cases">' + c.cases.map(function (x) { var q = Math.ceil(x.qty); return '<li class="lr-case-' + x.id + (x.left < 0 ? " lr-case-short" : "") + '"><h4>' + E(x.label) + '</h4><small>' + nf(q) + " " + esc(unit(i, q !== 1) + " " + per(i)) + '</small>' + left(x) + '</li>'; }).join("") + '</ul>' +
        '<ul class="lr-cases lr-cifs">' + c.whatif.filter(function (x) { return x.id !== "rival"; }).map(function (x) { return '<li' + (x.left < 0 ? ' class="lr-case-short"' : "") + '><h4>' + E(x.label) + '</h4>' + left(x) + '</li>'; }).join("") + '</ul>';
    }
    /* What the shop is drawn from. */
    function shop(i, b) {
      var name = b.name || "";
      return SHOP ? SHOP.parts(i, { even: MONEY.targets(i).even, name: ui.kind ? ui.kind(name) : name, icon: ui.mark ? ui.mark(name) : "", key: ui.mark ? ui.mark("", "key") : "", rooms: /dorm|hotel|rental/.test(name) }) : [];
    }
    /* What the shop shows, in words: are the bills paid, and how much of the money is ready. */
    function state(i, b) {
      var c = MONEY.calc(i, b), good = c.cases[1].left >= 0, share = c.have > 0 && c.total > 0 ? Math.floor(100 * c.have / c.total) : 0;
      return '<span class="' + (good ? "lr-cyes" : "lr-cno") + '">' + ico(good ? "check" : "flag") + E(good ? "These sales pay the bills" : "These sales do not pay the bills yet") + '</span>' +
        (c.have > 0 && !c.partial ? '<span class="' + (share >= 100 ? "lr-cyes" : "") + '">' + ico("wallet") + (share >= 100 ? E("The money is complete") : E("{n}% of the money is ready", { n: share })) + '</span>' : "");
    }
    function stage(i, b) {
      if (!SHOP) return "";
      var c = MONEY.calc(i, b), left = c.cases[1].left;
      return '<div class="lr-cscene" data-lr-in data-lrc-scene><div class="lr-cstate2" data-lrc-state>' + state(i, b) + '</div>' + SHOP.draw(shop(i, b)) + '</div>' +
        '<div class="lr-cstrip' + (Math.max(Math.abs(c.total), Math.abs(left)) >= 1e9 ? " lr-clong" : "") + '" aria-hidden="true"><svg class="lr-cthumb" viewBox="118 28 296 186" focusable="false"><use href="#lr-sh-all"/></svg><p><span>' + E("To open") + '</span><b data-lrc-roll="' + c.total + '" data-lrc-r="open">' + esc(peso(c.total)) + '</b></p><p data-lrc-leftbox class="' + (left < 0 ? "lr-cshort" : "") + '"><span data-lrc-leftsays>' + leftSays(left) + '</span><b data-lrc-roll="' + left + '" data-lrc-r="left">' + esc(peso(Math.abs(left))) + '</b></p></div>';
    }
    function leftSays(left) { return E(left < 0 ? "Short a month" : "Left a month"); }
    /* The whole calculator. `o.pick` is the list of businesses. */
    function whole(o) {
      return '<div class="lr-cpick">' + o.pick + '</div><div class="lr-c2"><div class="lr-cstick">' + stage(o.i, o.b) + '<div class="lr-ctrial" data-lrc-trial>' + trial(o.i, o.b) + '</div></div><div class="lr-cin" data-lr-calc>' + o.form + '</div></div>' +
        '<div class="lr-cres" data-lrc-result><div class="lr-ccard" data-lrc-need aria-live="polite">' + need(o.i, o.b) + '</div><div class="lr-ccard"><h3>' + E("One month at these sales") + '</h3><div data-lrc-month aria-live="polite">' + month(o.i, o.b) + '</div></div></div>';
    }
    return { shop: shop, state: state, leftSays: leftSays, whole: whole, groups: groups, rows: rows, sums: sums, need: need, trial: trial, month: month, ways: ways, evenSays: evenSays, trySays: trySays };
  }
  return { page: page, read: read, show: show, top: top, peso: peso, ONCE: ONCE, MONTH: MONTH, HAVE: HAVE, MOST: MOST, NEXT: NEXT };
});
