/* Asking about a property without leaving it (Facebook-to-chat plan, step 2).
 *
 * On a phone a bar stays at the bottom of a property's page: Message, Call, See it, and a button with the other ways. On
 * a computer the same buttons stand in the card beside the text. The chat opens with a message that names the property,
 * its code and its link, so nobody has to ask "which one?". The form is a name and a mobile number.
 *
 * Whom the buttons reach comes with the listing (details.contact): the broker who handles it, or its own agent when that
 * agent shared the link. Their number shows only when they published it; otherwise it is the office's. Chats go to the
 * company's Page (Settings, Website contact). js/storefront.js calls SEA_CONTACT.use(...) once and draws bar() and ways(). */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SEA_CONTACT = api;
})(typeof window !== "undefined" ? window : globalThis, function (root) {
  "use strict";
  var X = root.ESREALTY_SF_EXTRAS || (typeof require === "function" ? require("./sf_extras.js") : null);
  var esc = (root.ESREALTY_UTIL && root.ESREALTY_UTIL.esc) || function (v) { return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var ctx = null, T = function (s) { return X.t(s); };
  var GONE = { sold: 1, rented: 1, off: 1 };

  var ICON = {
    chat: '<path d="M20 11.5c0 4.1-3.6 7.5-8 7.5-1.1 0-2.2-.2-3.2-.6L4 20l1.5-3.8A7.2 7.2 0 0 1 4 11.5C4 7.4 7.6 4 12 4s8 3.4 8 7.5z"/>',
    call: '<path d="M6.5 4h3l1.5 4-2 1.5a11 11 0 0 0 5.5 5.5l1.5-2 4 1.5v3a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.5 6.2 2 2 0 0 1 6.5 4z"/>',
    see: '<rect x="4" y="5.5" width="16" height="14.5" rx="2.5"/><path d="M4 10h16M8.5 3.5v3.5M15.5 3.5v3.5M9 14.7l2 2 4-4"/>',
    more: '<path d="M5.5 12h.01M12 12h.01M18.5 12h.01" stroke-width="3.2"/>',
    form: '<rect x="6" y="3" width="12" height="18" rx="2.5"/><path d="M10.5 17.5h3"/>',
    code: '<path d="M9 5 7 19M17 5l-2 14M4.5 9.5h15M3.5 14.5h15"/>',
    share: '<path d="M12 15V4m0 0L8 8m4-4 4 4M5 13v5.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V13"/>'
  };
  function icon(name) { return '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICON[name] + "</svg>"; }

  /* ---- Words and links (pure) ---- */
  function town(l) { return [l.barangay, l.city].filter(Boolean).join(", "); }
  function gone(l) { return !!GONE[l.state || l.status]; }
  function addressOf(l) { return "https://" + ((root.location && root.location.host) || "esrealty.extraricestore.workers.dev") + "/listing/" + encodeURIComponent(l.id); }
  /* What the chat opens with. The code comes first: it is what staff look up. */
  function words(l, lang, link) {
    var fil = lang === "fil", what = [l.code, l.title].filter(Boolean).join(", ") + (town(l) ? (fil ? " sa " : " in ") + town(l) : "");
    if (gone(l)) return fil ? "Magandang araw po. Nakita ko po ang " + what + ", pero wala na raw po. May katulad po ba kayo?" : "Hi, I saw " + what + ", but it is no longer available. Do you have one like it?";
    return (fil ? "Magandang araw po. Magtatanong po ako tungkol sa " : "Hi, I am asking about ") + what + ". " + (link || addressOf(l));
  }
  function messenger(site, l, lang, code) {
    var base = X.messengerLink(site.messenger || site.facebook);
    if (!base) return "";
    // ref tells our side which property and post it was. Facebook does not always pass it on, so the words say it too.
    var ref = [l.code, code].filter(Boolean).join("_");
    return base + "?" + (ref ? "ref=" + encodeURIComponent(ref) + "&" : "") + "text=" + encodeURIComponent(words(l, lang));
  }
  function whatsapp(site, l, lang) { var n = X.phDigits(site.whatsapp); return n ? "https://wa.me/" + n.replace("+", "") + "?text=" + encodeURIComponent(words(l, lang)) : ""; }
  function person(l) { return (l.details && l.details.contact) || {}; }
  function phoneOf(site, l) { return person(l).call || site.phone || ""; }
  function dial(phone) { return X.phDigits(phone) || String(phone || "").replace(/[^\d+]/g, ""); }

  /* The next eight days somebody can still go and see it, in Philippine time. */
  function days(nowMs) {
    var at = new Date((nowMs || Date.now()) + 8 * 3600000), out = [], from = at.getUTCHours() >= 16 ? 1 : 0;
    for (var i = from; i < from + 8; i++) out.push(new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate() + i)).toISOString().slice(0, 10));
    return out;
  }
  var HOURS = ["08:00", "09:00", "10:00", "11:00", "13:00", "14:00", "15:00", "16:00", "17:00"];
  function hourText(h) { var n = Number(h.slice(0, 2)); return (n % 12 || 12) + ":00 " + (n < 12 ? "AM" : "PM"); }

  /* ---- The buttons ---- */
  function buttons(l, wide) {
    var site = ctx.site(), lang = X.lang(), chat = messenger(site, l, lang, ctx.code()), phone = phoneOf(site, l), who = person(l).name, sold = gone(l);
    var first = chat ? '<a class="cb-btn cb-main" data-cb="messenger" href="' + esc(chat) + '" target="_blank" rel="noopener">' + icon("chat") + "<span>" + esc(T(wide ? "Ask on Messenger" : "Message")) + "</span></a>"
      : '<button type="button" class="cb-btn cb-main" data-cb="ask">' + icon("chat") + "<span>" + esc(T(wide ? "Send a message" : "Message")) + "</span></button>";
    return first +
      (phone ? '<a class="cb-btn" data-cb="call" href="tel:' + esc(dial(phone)) + '" aria-label="' + esc(T("Call") + " " + (person(l).call && who ? who : "SEA ESTATES") + ", " + phone) + '">' + icon("call") + "<span>" + esc(wide ? T("Call") + " " + phone : T("Call")) + "</span></a>" : "") +
      (sold ? "" : '<button type="button" class="cb-btn" data-cb="viewing">' + icon("see") + "<span>" + esc(T(wide ? "Choose a day to see it" : "See it")) + "</span></button>") +
      '<button type="button" class="cb-btn cb-more" data-cb="more" aria-label="' + esc(T("More ways to ask")) + '">' + icon("more") + (wide ? "<span>" + esc(T("More ways to ask")) + "</span>" : "") + "</button>";
  }
  function bar(l) { return ctx && l && l.id ? '<div class="cb" role="region" aria-label="' + esc(T("Ask about this property")) + '">' + buttons(l, false) + "</div>" : ""; }
  function ways(l) {
    if (!ctx || !l || !l.id) return "";
    var who = person(l), role = who.role === "agent" ? T("Agent") : T("Broker");
    return (who.name ? '<p class="cb-who">' + esc(role) + ": <b>" + (who.slug ? '<a href="#/agents/' + esc(who.slug) + '">' + esc(who.name) + "</a>" : esc(who.name)) + "</b></p>" : "") + '<div class="cb-ways">' + buttons(l, true) + "</div>";
  }
  function codeLine(l) { return l.code ? '<p class="cb-code">' + esc(T("Property code")) + " <b>" + esc(l.code) + '</b> <button type="button" class="sf-link-btn" data-cb="code">' + esc(T("Copy")) + "</button></p>" : ""; }

  /* ---- The panels ---- */
  function count(kind) { if (root.SEA_CAME && ctx.place()) root.SEA_CAME.tap(ctx.place(), kind); }
  function more(l) {
    var site = ctx.site(), lang = X.lang(), S = root.SEA_SHEET, viber = X.viberLink(site.viber || site.phone), wa = whatsapp(site, l, lang);
    var row = function (kind, face, label, note, href) { var tag = href ? "a" : "button"; return "<" + tag + ' class="ssh-row" data-cb="' + kind + '"' + (href ? ' href="' + esc(href) + '"' + (/^https:/.test(href) ? ' target="_blank" rel="noopener"' : "") : ' type="button"') + ">" + face + "<span>" + esc(label) + (note ? "<small>" + esc(note) + "</small>" : "") + "</span></" + tag + ">"; };
    var el = S.open("<h2>" + esc(T("More ways to ask")) + '</h2><p class="ssh-what">' + esc([l.code, l.title].filter(Boolean).join(", ")) + '</p><div class="ssh-list">' +
      (viber ? row("viber", S.mark("viber"), "Viber", T("We copy the question. Paste it in the chat."), viber) : "") +
      (wa ? row("whatsapp", S.mark("whatsapp"), "WhatsApp", T("Opens with your question written."), wa) : "") +
      row("ask", icon("form"), T("Leave your number"), T("We call you back.")) +
      (l.code ? row("code", icon("code"), T("Copy the code") + " " + l.code, T("Say it when you call or write.")) : "") +
      row("share", icon("share"), T("Send it to somebody"), "") + '</div><p class="ssh-note" role="status" aria-live="polite"></p>', { label: T("More ways to ask") });
    el.addEventListener("click", function (e) { act(e, l); });
  }

  function form(l, viewing) {
    var fil = X.lang() === "fil", day = function (d, i) { var t = new Date(d + "T12:00:00Z"); return '<label class="cb-day"><input type="radio" name="day" value="' + d + '"' + (i === 0 ? " checked" : "") + "><span><b>" + esc(t.toLocaleDateString(fil ? "fil-PH" : "en-PH", { weekday: "short", timeZone: "UTC" })) + "</b> " + esc(t.toLocaleDateString(fil ? "fil-PH" : "en-PH", { day: "numeric", month: "short", timeZone: "UTC" })) + "</span></label>"; };
    var el = root.SEA_SHEET.open("<h2>" + esc(T(viewing ? "When would you like to see it?" : "Leave your number")) + '</h2><p class="ssh-what">' + esc([l.code, l.title].filter(Boolean).join(", ")) + "</p>" +
      '<form class="cb-form" novalidate>' +
      (viewing ? '<fieldset class="cb-days"><legend>' + esc(T("Day")) + "</legend>" + days().map(day).join("") + '</fieldset><label class="cb-field"><span>' + esc(T("Hour, Philippine time")) + '</span><select name="hour">' + HOURS.map(function (h) { return '<option value="' + h + '"' + (h === "10:00" ? " selected" : "") + ">" + hourText(h) + "</option>"; }).join("") + '</select></label><label class="cb-check"><input type="checkbox" name="video"><span>' + esc(T("I am far away. Show it to me by video.")) + "</span></label>" : "") +
      '<label class="cb-field"><span>' + esc(T("Your name")) + '</span><input name="full_name" required maxlength="160" autocomplete="name"></label>' +
      '<label class="cb-field"><span>' + esc(T("Mobile number")) + '</span><input name="phone" type="tel" inputmode="tel" required maxlength="50" autocomplete="tel" placeholder="0917 123 4567"></label>' +
      (viewing ? "" : '<label class="cb-field"><span>' + esc(T("Your question, if you have one")) + '</span><textarea name="message" rows="2" maxlength="2000"></textarea></label>') +
      '<label class="cb-check"><input type="checkbox" name="consent" required><span>' + esc(T("You may contact me about this property.")) + ' <a href="#/privacy" data-ssh-close>' + esc(T("Privacy notice")) + "</a></span></label>" +
      '<button type="submit" class="sf-primary-btn">' + esc(T(viewing ? "Ask for this time" : "Send my number")) + '</button><p class="sf-form-status" role="status" aria-live="polite"></p></form>', { label: T(viewing ? "When would you like to see it?" : "Leave your number") });
    el.querySelector("form").addEventListener("submit", function (e) {
      e.preventDefault(); e.stopPropagation();
      var f = e.target, note = f.querySelector(".sf-form-status"), go = f.querySelector("[type=submit]"), d = new FormData(f);
      if (!ctx.checkFields(f)) return;
      go.disabled = true; note.className = "sf-form-status"; note.textContent = T("Sending…");
      ctx.inquire(l.id, { full_name: d.get("full_name"), phone: d.get("phone"), email: "", contact_type: l.offer_type === "rent" ? "renter" : "buyer", consent: d.get("consent") === "on",
        message: viewing ? (gone(l) ? "" : "I would like to see this property.") : String(d.get("message") || "").trim() || (gone(l) ? "It is no longer available. I am looking for one like it." : "Please call me about this property."),
        viewing: viewing ? { date: d.get("day"), time: d.get("hour"), video: d.get("video") === "on" } : undefined
      }).then(function (got) { count(viewing ? "viewing" : "form"); thanks(el, l, (got && got.handled_by) || "", viewing); })
        .catch(function (error) { go.disabled = false; note.className = "sf-form-status error"; note.textContent = (error && error.message ? error.message + " " : "") + T("Your answers are still here. Please try again."); });
    });
  }

  /* After the form: who calls, when, and the chat for whoever does not want to wait. */
  function thanksHtml(l, who, viewing) {
    var site = ctx.site(), chat = messenger(site, l, X.lang(), ctx.code()), hours = String(site.hours || "").trim();
    return "<h2>" + esc(T("Sent. Thank you.")) + "</h2><p>" + esc((who || T("Our office")) + " " + T(viewing ? "will call you to confirm the time." : "will call you.")) + "</p>" +
      (hours ? "<p>" + esc(T("We call during office hours:") + " " + hours + ".") + "</p>" : "") + codeLine(l) +
      (chat ? '<a class="cb-btn cb-main cb-wide" data-cb="messenger" href="' + esc(chat) + '" target="_blank" rel="noopener">' + icon("chat") + "<span>" + esc(T("Go on in Messenger now")) + "</span></a>" : "") + '<p class="ssh-note" role="status" aria-live="polite"></p>';
  }
  function thanks(el, l, who, viewing) {
    var box = el.querySelector(".ssh-in"), x = box.querySelector(".ssh-x");
    box.innerHTML = ""; box.appendChild(x); box.insertAdjacentHTML("beforeend", thanksHtml(l, who, viewing));
    var h = box.querySelector("h2"); h.tabIndex = -1; h.focus({ preventScroll: true });
    el.addEventListener("click", function (e) { act(e, l); });
  }

  /* Viber takes no words and does nothing on a phone without it: the question is copied, and if the page is still here
     a moment later, the other ways are named. */
  function viber(l, note) {
    root.SEA_SHEET.copy(words(l, X.lang())).then(function (ok) {
      if (note && ok) note.textContent = T("Your question is copied. Paste it in Viber.");
      setTimeout(function () { if (note && !document.hidden && document.hasFocus() && document.contains(note)) note.textContent = T("Viber did not open? Leave your number instead, or call us."); }, 2500);
    });
  }

  function act(event, l) {
    var b = event.target.closest("[data-cb]");
    if (!b || !l) return false;
    var kind = b.getAttribute("data-cb"), sheet = b.closest(".ssh"), note = sheet && sheet.querySelector(".ssh-note");
    if (kind === "messenger" || kind === "call" || kind === "whatsapp" || kind === "viber") count(kind);
    if (kind === "viber") viber(l, note);
    else if (kind === "viewing" || kind === "ask") form(l, kind === "viewing");
    else if (kind === "more") more(l);
    else if (kind === "share") { root.SEA_SHEET.close(); ctx.share(l); }
    else if (kind === "code") root.SEA_SHEET.copy(l.code).then(function (ok) { if (note) note.textContent = ok ? T("Copied:") + " " + l.code : l.code; else { var was = b.textContent; b.textContent = ok ? T("Copied") : l.code; setTimeout(function () { b.textContent = was; }, 2000); } });
    return true;
  }

  return { use: function (c) { ctx = c; }, bar: bar, ways: ways, codeLine: codeLine, act: act, thanksHtml: thanksHtml, icon: icon, words: words, messenger: messenger, whatsapp: whatsapp, days: days, gone: gone };
});
