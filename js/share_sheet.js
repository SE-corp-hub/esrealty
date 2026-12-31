/* The panel that opens from the bottom of a phone (a small window on a computer), and the visitor's Share button.
 *
 *   SEA_SHEET.open(html, { label, onClose })   shows the panel; returns its element. Escape, the X and a tap outside
 *                                              close it, and the focus goes back to what was pressed.
 *   SEA_SHARE.open({ title, text, url, place }) the phone's own Share where there is one. Facebook's and Messenger's
 *                                              built-in browsers have none, so there the apps are listed here.
 * A visitor's share is the plain address of the page: only staff links remember who shared them. */
(function () {
  "use strict";
  if (typeof document === "undefined") return;
  var esc = window.ESREALTY_UTIL.esc, T = function (s) { return window.ESREALTY_SF_EXTRAS ? window.ESREALTY_SF_EXTRAS.t(s) : s; };
  var now = null, back = null, closing = null;

  function close() {
    if (!now) return;
    var el = now, done = closing; now = null; closing = null;
    document.body.classList.remove("ssh-open");
    try { if (el.open) el.close(); } catch (e) { /* already closed */ }
    el.remove();
    if (back && document.contains(back)) back.focus({ preventScroll: true });
    if (done) done();
  }
  function open(html, opts) {
    close();
    back = document.activeElement; closing = (opts && opts.onClose) || null;
    var el = document.createElement("dialog");
    el.className = "sf-site ssh"; el.setAttribute("aria-label", (opts && opts.label) || "");
    el.innerHTML = '<div class="ssh-in"><button type="button" class="ssh-x" data-ssh-close aria-label="' + esc(T("Close")) + '"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>' + html + "</div>";
    document.body.appendChild(el); now = el;
    document.body.classList.add("ssh-open");
    el.addEventListener("cancel", function (e) { e.preventDefault(); close(); });
    el.addEventListener("click", function (e) { if (e.target === el || e.target.closest("[data-ssh-close]")) close(); });
    if (el.showModal) el.showModal(); else { el.setAttribute("open", ""); el.classList.add("ssh-plain"); }
    var first = el.querySelector("[autofocus], h2");
    if (first) { if (first.tagName === "H2") first.tabIndex = -1; first.focus({ preventScroll: true }); }
    return el;
  }

  function copy(text) {
    var old = function () {
      var box = document.createElement("textarea"); box.value = text; box.style.cssText = "position:fixed;opacity:0"; (now || document.body).appendChild(box); box.select();
      var ok = false; try { ok = document.execCommand("copy"); } catch (e) { ok = false; } box.remove(); return ok;
    };
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text).then(function () { return true; }, old);
    return Promise.resolve(old());
  }

  var MARK = {
    facebook: '<path fill="#1877F2" d="M24 12a12 12 0 1 0-13.9 11.9v-8.4H7.1V12h3V9.4c0-3 1.8-4.7 4.5-4.7 1.3 0 2.7.2 2.7.2v3h-1.5c-1.5 0-2 .9-2 1.9V12h3.4l-.5 3.5h-2.9v8.4A12 12 0 0 0 24 12z"/>',
    messenger: '<path fill="#0A7CFF" d="M12 0C5.2 0 0 5 0 11.6c0 3.5 1.4 6.5 3.8 8.6.2.2.3.4.3.7l.1 2.1c0 .7.7 1.1 1.3.9l2.4-1.1h.6c1.1.3 2.3.5 3.5.5 6.8 0 12-5 12-11.7S18.8 0 12 0z"/><path fill="#fff" d="m4.8 15 3.5-5.6a1.8 1.8 0 0 1 2.6-.5l2.8 2.1c.3.2.6.2.9 0l3.8-2.9c.5-.4 1.1.2.8.7L15.7 14.4a1.8 1.8 0 0 1-2.6.5l-2.8-2.1a.7.7 0 0 0-.9 0l-3.8 2.9c-.5.4-1.1-.2-.8-.7z"/>',
    viber: '<rect width="24" height="24" rx="6" fill="#665CAC"/><path fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" d="M7.4 6.2 9 5.7l1.9 3-1.2 1.5c.8 1.8 2.1 3.1 4 4l1.5-1.2 3 1.9-.5 1.6c-.4 1.2-1.6 1.7-2.8 1.4C10.6 16.7 7.4 13.3 6.3 9c-.3-1.2.0-2.4 1.1-2.8zM13 6a5.2 5.2 0 0 1 5 5M13.3 8.6a2.6 2.6 0 0 1 2.2 2.2"/>',
    whatsapp: '<circle cx="12" cy="12" r="12" fill="#25A95B"/><path fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" d="M8.3 7.4 9.5 7l1.4 2.3-.9 1.1c.6 1.4 1.6 2.4 3 3l1.1-.9 2.3 1.4-.4 1.2c-.3.9-1.2 1.3-2.1 1.1-3-.8-5.4-3.2-6.2-6.2-.2-1 .0-1.9.6-2.6z"/>',
    link: '<path fill="none" stroke="#3D5157" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" d="M10 14a4.5 4.5 0 0 0 6.7.5l2.7-2.7a4.5 4.5 0 0 0-6.4-6.4L11.5 6.9M14 10a4.5 4.5 0 0 0-6.7-.5L4.6 12.2A4.5 4.5 0 0 0 11 18.6l1.5-1.5"/>'
  };
  function mark(name, size) { return '<svg viewBox="0 0 24 24" width="' + (size || 26) + '" height="' + (size || 26) + '" aria-hidden="true">' + MARK[name] + "</svg>"; }

  function shareOpen(o) {
    var counted = function () { if (window.SEA_CAME && o.place) window.SEA_CAME.tap(o.place, "share"); };
    var phone = !!(window.matchMedia && matchMedia("(pointer: coarse)").matches);
    if (phone && navigator.share) {
      counted();
      navigator.share({ title: o.title, text: o.text || o.title, url: o.url }).catch(function (e) { if (e && e.name !== "AbortError") listOpen(o, phone); });
      return;
    }
    counted(); listOpen(o, phone);
  }
  function listOpen(o, phone) {
    var u = encodeURIComponent(o.url), words = encodeURIComponent((o.text || o.title) + "\n" + o.url);
    var row = function (name, label, href) { return '<a class="ssh-row" href="' + esc(href) + '"' + (/^https:/.test(href) ? ' target="_blank" rel="noopener"' : "") + ">" + mark(name) + "<span>" + esc(label) + "</span></a>"; };
    var el = open('<h2>' + esc(T("Share this page")) + '</h2><p class="ssh-what">' + esc(o.title) + '</p><div class="ssh-list">' +
      row("facebook", "Facebook", "https://www.facebook.com/sharer/sharer.php?u=" + u) +
      // Only on a phone: on a computer these need an app that is mostly not there.
      (phone ? row("messenger", "Messenger", "fb-messenger://share?link=" + u) + row("viber", "Viber", "viber://forward?text=" + words) : "") +
      row("whatsapp", "WhatsApp", "https://wa.me/?text=" + words) +
      '<button type="button" class="ssh-row" data-ssh-copy>' + mark("link") + "<span>" + esc(T("Copy the link")) + '</span></button></div><p class="ssh-note" role="status" aria-live="polite"></p>', { label: T("Share this page") });
    el.addEventListener("click", function (e) {
      if (!e.target.closest("[data-ssh-copy]")) return;
      copy(o.url).then(function (ok) { var n = el.querySelector(".ssh-note"); n.textContent = ok ? T("Copied. Paste it where you want to share it.") : o.url; });
    });
  }

  window.SEA_SHEET = { open: open, close: close, mark: mark, copy: copy };
  window.SEA_SHARE = { open: shareOpen };
})();
