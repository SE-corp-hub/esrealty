/* Paid Location Business Report: the shop of the start-up calculator, built from the customer's own figures.
 *
 * Every figure puts one thing in the picture: the building work puts up walls, the equipment fills the counter, the
 * first stock fills the shelves, a worker stands behind the counter, the sales walk in from the street. When the sales
 * pay the bills the lights go on. A room rental is drawn as a house whose windows light up, one for each room let.
 *
 * It is a picture of the figures, not of the customer's shop, and it is hidden from a screen reader: every number and
 * every state in it stands in words beside it.
 *
 * parts(i, o) gives [{ k, how, f, html }]: a name, the way it arrives, the boxes it belongs to and the drawing. The page
 * changes only the parts that changed (grow), so what stands there already never flickers while somebody types.
 * o: even (sales that pay the bills), name (of the business), icon (its drawing), rooms.
 * Colours are classes (css/location_report.css), so the file holds none. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(null);
  else root.ESREALTY_LR_SHOP = factory(root);
})(typeof self !== "undefined" ? self : this, function (win) {
  "use strict";
  var G = 196; // where the floor is
  function n(v) { v = Number(v); return isFinite(v) ? v : 0; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function r(cls, x, y, w, h, q) { return '<rect class="' + cls + '" x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '"' + (q ? ' rx="' + q + '"' : "") + '/>'; }
  function p(cls, d) { return '<path class="' + cls + '" d="' + d + '"/>'; }
  function l(cls, x, y, a, b) { return '<line class="' + cls + '" x1="' + x + '" y1="' + y + '" x2="' + a + '" y2="' + b + '"/>'; }
  function o(cls, x, y, q) { return '<circle class="' + cls + '" cx="' + x + '" cy="' + y + '" r="' + q + '"/>'; }
  function pic(d, x, y, k, cls) { return '<g class="lr-sh-icon ' + (cls || "") + '" transform="translate(' + x + " " + y + ") scale(" + k + ')">' + (d || "") + '</g>'; }
  /* Somebody, seen from the front: `y` is the ground under the feet. */
  function man(x, y, cls, apron) {
    return p("lr-sh-legs", "M" + (x - 3.5) + " " + (y - 13) + "V" + y + "M" + (x + 3.5) + " " + (y - 13) + "V" + y) + r(cls, x - 8, y - 33, 16, 22, 6) + (apron ? r("lr-sh-apron", x - 5, y - 27, 10, 14, 2) : "") + o("lr-sh-head", x, y - 40, 6);
  }
  /* How full something looks for an amount of pesos: it rises fast at first, then slowly. */
  function much(pesos, most) { pesos = n(pesos); return pesos > 0 ? clamp(Math.round(1 + Math.log(1 + pesos / 3000) * 1.7), 1, most) : 0; }

  function parts(i, a) {
    a = a || {};
    var out = [], add = function (k, how, f, html) { out.push({ k: k, how: how, f: f, html: html }); };
    var even = a.even, qty = n(i.qty), pays = isFinite(even) && qty >= even && qty > 0, set = n(i.setup) > 0, built = n(i.build) > 0, up = set || built, rooms = !!a.rooms;
    var L = 150, R = 382, T = rooms ? 44 : 72;

    if (!up) add("plan", "fade", "setup build", r("lr-sh-plan", L, T, R - L, G - T, 3) + l("lr-sh-plan", L, 112, R, 112));
    if (up) {
      add("walls", "rise", "setup build", r("lr-sh-wall", L, T, R - L, G - T, 2) + (rooms ? "" : r("lr-sh-in", L + 14, 112, R - L - 28, G - 112)));
      if (built) {
        var b = "", x, y, w = rooms ? R - L - 12 : 11;
        for (y = T + 8; y < G - 6; y += 9) for (x = 0; x < (rooms ? 3 : 1); x++) b += rooms ? r("lr-sh-brick", L + 6 + (x * 78 + (Math.round(y) % 2 ? 18 : 0)) % 200, y, 12, 4, 1) : y > 112 ? r("lr-sh-brick", L + 2, y, w - 1, 5, 1) + r("lr-sh-brick", R - 12, y, w - 1, 5, 1) : "";
        add("bricks", "fade", "build", b);
        add("roof", "drop", "build", rooms ? p("lr-sh-roof", "M" + (L - 12) + " " + T + "L" + (L + 22) + " " + (T - 24) + "H" + (R - 22) + "L" + (R + 12) + " " + T + "z") : r("lr-sh-roof", L - 7, T - 9, R - L + 14, 10, 3));
      }
      if (rooms) {
        var lit = qty <= 8 ? Math.round(qty) : Math.round(8 * Math.min(1, qty / Math.max(qty, (isFinite(even) ? even : qty) * 1.4)));
        add("door", "rise", "setup build", r("lr-sh-door", L + 106, 158, 18, G - 158, 2) + o("lr-sh-knob", L + 120, 179, 1.5));
        if (n(i.other) > 0) add("bulbs", "fade", "other", l("lr-sh-line", L + 115, 146, L + 115, 150) + o("lr-sh-bulb" + (pays ? " lr-sh-lit" : ""), L + 115, 152, 3.5));
        if (n(i.stock) > 0) add("boxes", "drop", "stock", r("lr-sh-crate", L + 136, G - 18, 20, 18, 2) + r("lr-sh-crate", L + 158, G - 14, 16, 14, 2));
        for (var k = 0; k < 8; k++) {
          var wx = L + 18 + (k % 4) * 53, wy = k < 4 ? T + 34 : T + 88; // two floors of four rooms, the door between them
          add("room" + k + (k < lit ? " on" : ""), "fade", "qty sale", r("lr-sh-window" + (k < lit ? " lr-sh-lit" : ""), wx, wy, 34, 34, 3) + l("lr-sh-line", wx + 17, wy, wx + 17, wy + 34) + (set ? p("lr-sh-curtain", "M" + wx + " " + wy + "h10q-1 17-10 22zM" + (wx + 34) + " " + wy + "h-10q1 17 10 22z") : ""));
        }
      } else {
        // The light goes on behind everything that stands in the shop.
        if (pays) add("glow", "fade", "qty sale cost days", r("lr-sh-glow", L + 14, 112, R - L - 28, G - 112) + p("lr-sh-beam", "M" + (L + 14) + " " + G + "H" + (R - 14) + "l18 14H" + (L - 4) + "z"));
        if (n(i.other) > 0) add("bulbs", "drop", "other", [L + 72, L + 150].map(function (bx) { return l("lr-sh-line", bx, 112, bx, 126) + o("lr-sh-bulb" + (pays ? " lr-sh-lit" : ""), bx, 130, 4.5); }).join(""));
        if (set) {
          add("shelf", "rise", "setup stock", [140, 162, 184].map(function (sy) { return r("lr-sh-board", L + 20, sy, 74, 3, 1); }).join("") + l("lr-sh-post", L + 21, 124, L + 21, G) + l("lr-sh-post", L + 93, 124, L + 93, G));
          var items = Math.min(12, 3 + much(i.stock, 9));
          for (var s = 0; s < items; s++) { var h = 9 + (s * 5) % 5, row = Math.floor(s / 4); add("item" + s, "drop", s < 3 ? "setup stock" : "stock", r("lr-sh-item lr-sh-item-" + (s * 7) % 4, L + 25 + (s % 4) * 17, 184 - row * 22 - h, 13, h, 2)); }
          add("counter", "rise", "setup", r("lr-sh-counter", L + 122, 170, 88, G - 170, 2) + r("lr-sh-top", L + 118, 166, 96, 6, 2));
          add("machine", "drop", "setup", r("lr-sh-machine", L + 178, 136, 30, 30, 4) + pic(a.icon, L + 183, 141, 0.84));
        }
      }
    }
    if (n(i.permits) > 0 && up) add("permits", "fade", "permits", rooms ? r("lr-sh-paper", L + 54, 140, 14, 18, 1) + p("lr-sh-tick", "M" + (L + 57) + " 149l3 3 5-6") : r("lr-sh-paper", L + 100, 122, 16, 21, 1) + p("lr-sh-tick", "M" + (L + 104) + " 133l3 3 5-6"));
    // Workers stand behind the counter, the owner in front of the door.
    var hands = Math.min(3, Math.round(n(i.staff)));
    for (var m = 0; m < hands; m++) if (up) add("worker" + m, "rise", "staff wage", '<g' + (rooms ? "" : ' clip-path="url(#lr-sh-behind)"') + '>' + man(rooms ? R - 26 - m * 20 : L + 133 + m * 19, rooms ? G + 4 : 190, "lr-sh-staff", true) + '</g>');
    if (up) {
      var name = String(a.name || ""), size = clamp(178 / Math.max(1, name.length * 0.56), 8, 15), sy2 = rooms ? T + 6 : 78, sign = n(i.signs) > 0;
      if (!rooms) {
        var aw = "", c = (R - L - 8) / 10;
        for (var q = 0; q < 10; q++) { var ax = L + 4 + q * c; aw += p(q % 2 ? "lr-sh-white" : "lr-sh-red", "M" + ax.toFixed(1) + " 106h" + c.toFixed(1) + "v11a" + (c / 2).toFixed(1) + " 6 0 0 1-" + c.toFixed(1) + " 0z"); }
        add("awning", "drop", "setup build", aw);
      }
      add("sign" + (sign ? " new" : ""), "drop", "signs", r("lr-sh-sign" + (sign ? " lr-sh-bright" : ""), L + 8, sy2, R - L - 16, 24, 4) + pic(a.icon, L + 15, sy2 + 4, 0.67, sign ? "" : "lr-sh-dark") + '<text class="lr-sh-name' + (sign ? "" : " lr-sh-dark") + '" x="' + (L + 38) + '" y="' + (sy2 + 12 + size * 0.36).toFixed(1) + '" font-size="' + size.toFixed(1) + '">' + esc(name) + '</text>');
      if (sign) { var fl = p("lr-sh-line", "M" + (L - 30) + " " + (T + 34) + "Q" + (L - 6) + " " + (T + 6) + " " + L + " " + (T - 6) + "M" + R + " " + (T - 6) + "Q" + (R + 6) + " " + (T + 6) + " " + (R + 30) + " " + (T + 34)); [[-7, 4], [-15, 14], [-24, 26]].forEach(function (z, zi) { [L + z[0], R - z[0]].forEach(function (fx) { fl += p(zi % 2 ? "lr-sh-green" : "lr-sh-red", "M" + (fx - 4) + " " + (T + z[1]) + "h8l-4 9z"); }); }); add("flags", "fade", "signs", fl); }
      if (n(i.net) > 0) add("wifi", "fade", "net", l("lr-sh-post", R - 24, T, R - 24, T - 20) + [5, 10, 15].map(function (z) { return p("lr-sh-wave", "M" + (R - 24 - z) + " " + (T - 22 - z * 0.3) + "a" + z + " " + z + " 0 0 1 " + 2 * z + " 0"); }).join(""));
    }
    if (n(i.rent) > 0 || n(i.deposit) * n(i.rent) > 0) add("key", "rise", "rent deposit", l("lr-sh-post", 104, 160, 104, G + 4) + r("lr-sh-tag", 90, 136, 28, 26, 5) + pic(a.key, 95, 140, 0.76));
    if (n(i.supplies) > 0) add("plant", "rise", "supplies", o("lr-sh-leaf", 398, 180, 9) + o("lr-sh-leaf", 391, 186, 7) + o("lr-sh-leaf", 405, 186, 7) + p("lr-sh-pot", "M390 190h16l-3 12h-10z"));
    if (n(i.ads) > 0) add("ads", "rise", "ads", l("lr-sh-post", 24, 118, 24, G + 4) + p("lr-sh-red", "M25 118q30-6 24 22t2 34q-14 6-26-2z"));
    (i.once || []).filter(function (z) { return n(z.pesos) > 0; }).slice(0, 4).forEach(function (z, zi) { add("crate" + zi, "drop", "own-once", r("lr-sh-crate", 44 + (zi % 2) * 22, G - 14 - Math.floor(zi / 2) * 19, 20, 18, 2) + p("lr-sh-line", "M" + (44 + (zi % 2) * 22) + " " + (G - 6 - Math.floor(zi / 2) * 19) + "h20")); });
    if (n(i.own) > 0) add("owner", "rise", "own", man(133, G + 6, "lr-sh-owner"));
    // Four people stand for the sales that pay the bills; the line grows to eight at twice that.
    var came = !up || qty <= 0 ? 0 : isFinite(even) && even > 0 ? clamp(Math.round(4 * qty / even), 1, 8) : 2, at = [374, 420, 440, 460, 478, 402, 496, 512];
    for (var u = 0; u < came; u++) add("buyer" + u, "walk", "qty sale cost days", man(at[u], G + 8 + (u % 3) * 4, "lr-sh-buyer lr-sh-buyer-" + u % 3));
    return out;
  }
  function one(x) { return '<g class="lr-sh-g" data-k="' + x.k + '" data-how="' + x.how + '" data-for="' + x.f + '">' + x.html + '</g>'; }
  function draw(list) {
    return '<svg class="lr-sh" viewBox="8 14 512 218" aria-hidden="true" focusable="false"><defs><clipPath id="lr-sh-behind"><rect x="0" y="0" width="528" height="166"/></clipPath></defs><g id="lr-sh-all">' +
      '<circle class="lr-sh-sun" cx="462" cy="42" r="17"/>' + p("lr-sh-far", "M0 196V150h38v-22h40v34h34v34zM400 196v-50h36v-26h44v34h48v42z") + p("lr-sh-cloud", "M60 62a11 11 0 0 1 20-6 14 14 0 0 1 26 4 9 9 0 0 1 0 18H64a8 8 0 0 1-4-16z") +
      r("lr-sh-walk", 0, G, 528, 22) + r("lr-sh-road", 0, G + 22, 528, 20) + '<g data-sh>' + list.map(one).join("") + '</g></g></svg>';
  }

  /* ---------------- the page ---------------- */
  function calm() { return !win || !win.requestAnimationFrame || !!(win.matchMedia && win.matchMedia("(prefers-reduced-motion: reduce)").matches); }
  function arrive(g, d) { g.classList.add("lr-sh-new"); g.style.setProperty("--d", d); }
  /* Puts the new list where the old one stands. Only what is new moves; what goes fades and leaves. */
  function grow(root, list) {
    var box = root.querySelector("[data-sh]"); if (!box) return;
    var had = {}, tmp = box.ownerDocument.createElement("div"), late = 0, next = box.firstChild;
    Array.prototype.forEach.call(box.children, function (g) { if (!g.hasAttribute("data-gone")) had[g.getAttribute("data-k")] = g; });
    tmp.innerHTML = '<svg>' + list.map(one).join("") + '</svg>';
    var fresh = Array.prototype.slice.call(tmp.firstChild.children);
    fresh.forEach(function (g) {
      var k = g.getAttribute("data-k"), old = had[k];
      if (old) { if (old.innerHTML !== g.innerHTML) old.innerHTML = g.innerHTML; delete had[k]; next = old.nextSibling; return; }
      if (!calm()) arrive(g, late++);
      box.insertBefore(g, next);
    });
    Object.keys(had).forEach(function (k) {
      var g = had[k];
      if (calm() || !g.animate) { g.parentNode.removeChild(g); return; }
      g.setAttribute("data-gone", ""); g.animate([{ opacity: 1 }, { opacity: 0, transform: "translateY(6px)" }], { duration: 180, easing: "ease-out", fill: "forwards" }).onfinish = function () { if (g.parentNode) g.parentNode.removeChild(g); };
    });
  }
  /* The whole shop goes up once, piece by piece, when it is first seen, while the numbers under it count up. */
  function build(el, again) {
    if (calm()) return;
    var all = el.querySelectorAll("[data-sh] > g"), step = Math.min(1, 16 / Math.max(1, all.length));
    if (again) { all.forEach(function (g) { g.classList.remove("lr-sh-new"); }); el.getBoundingClientRect(); }
    all.forEach(function (g, k) { arrive(g, k * step); });
    if (!again) el.querySelectorAll("[data-lrc-roll]").forEach(function (b) { roll(b, 0, Number(b.getAttribute("data-lrc-roll")), 1300); });
  }
  /* A number that runs from the old amount to the new one. The last one asked for wins. */
  function roll(b, from, to, ms) {
    var say = b.lrSay || roll.say, t0 = null, turn = (b.lrTurn || 0) + 1; b.lrTurn = turn; b.setAttribute("data-lrc-roll", to);
    if (calm() || from === to) { b.textContent = say(to); b.lrNow = to; return; }
    win.requestAnimationFrame(function tick(t) {
      if (b.lrTurn !== turn) return;
      if (t0 == null) t0 = t;
      var k = Math.min(1, (t - t0) / ms), v = k < 1 ? from + (to - from) * (1 - Math.pow(1 - k, 3)) : to; b.lrNow = v; b.textContent = say(v);
      if (k < 1 && b.isConnected) win.requestAnimationFrame(tick);
    });
  }
  function rollTo(b, to) { if (b) roll(b, b.lrNow == null ? Number(b.getAttribute("data-lrc-roll")) : b.lrNow, to, 420); }
  /* Bars that are drawn again slide from their old length to the new one. */
  function glide(root, sel, redraw) {
    var was = {}, key = function (e) { return e.className; };
    if (!calm()) root.querySelectorAll(sel).forEach(function (e) { was[key(e)] = e.getBoundingClientRect(); });
    redraw();
    if (!calm()) root.querySelectorAll(sel).forEach(function (e) {
      var a = was[key(e)], b = e.getBoundingClientRect(); if (!a || !b.width || !e.animate || (Math.abs(a.width - b.width) < 1 && Math.abs(a.left - b.left) < 1)) return;
      e.animate([{ transform: "translateX(" + (a.left - b.left) + "px) scaleX(" + a.width / b.width + ")" }, { transform: "none" }], { duration: 320, easing: "cubic-bezier(.23, 1, .32, 1)" });
    });
  }
  /* The box being typed in lights up what it pays for. */
  function spot(root, field) {
    var svg = root.querySelector(".lr-cscene .lr-sh"), any = false; if (!svg) return;
    svg.querySelectorAll("[data-sh] > g").forEach(function (g) { var on = !!field && (" " + g.getAttribute("data-for") + " ").indexOf(" " + field + " ") !== -1; g.classList.toggle("lr-sh-on", on); any = any || on; });
    svg.classList.toggle("lr-sh-spot", any);
  }
  return { parts: parts, draw: draw, grow: grow, build: build, roll: roll, rollTo: rollTo, glide: glide, spot: spot };
});
