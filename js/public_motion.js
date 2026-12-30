/* Motion the public pages share. Each piece answers something the visitor did: opening a page (turn), sorting a table
 * (glide), looking at photos (viewer). Nothing here plays by itself, everything can be interrupted, and with reduced
 * motion the result simply appears. */
(function (root) {
  "use strict";
  var doc = root.document, OUT = "cubic-bezier(.23, 1, .32, 1)", MOVE = "cubic-bezier(.77, 0, .175, 1)";
  function still() { return !!(root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches); }
  function noop() {}

  /* ---- from page to page: a short crossfade, and the photo of a property card grows into its gallery ---- */
  var running = Promise.resolve();
  function turn(draw, photo) {
    if (!doc.startViewTransition || still() || doc.hidden) { draw(); return; }
    if (photo && photo.isConnected) photo.style.viewTransitionName = "sf-photo"; // the gallery has the same name (css/public.css)
    var change = doc.startViewTransition(draw);
    change.ready.catch(noop); change.updateCallbackDone.catch(function (error) { root.setTimeout(function () { throw error; }, 0); });
    running = change.finished.catch(noop);
  }

  /* ---- rows that glide to their new place when a list is drawn again in another order ---- */
  function glide(list, key, draw) {
    if (still() || !list.animate) { draw(); return; }
    var places = {}, bars = {}, tall = root.innerHeight;
    Array.prototype.forEach.call(list.children, function (row) {
      var bar = row.querySelector("[style*=scaleX]");
      places[row.getAttribute(key)] = row.getBoundingClientRect().top;
      if (bar) bars[row.getAttribute(key)] = bar.style.transform;
    });
    draw();
    Array.prototype.forEach.call(list.children, function (row) {
      var id = row.getAttribute(key), was = places[id], now = row.getBoundingClientRect().top, bar = row.querySelector("[style*=scaleX]");
      if ((now < -100 || now > tall) && (was === undefined || was < -100 || was > tall)) return; // out of sight before and after
      if (was === undefined) row.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: OUT });
      else if (Math.abs(was - now) > 1) row.animate([{ transform: "translateY(" + (was - now) + "px)" }, { transform: "none" }], { duration: 460, easing: MOVE });
      if (bar && bars[id] && bars[id] !== bar.style.transform) bar.animate([{ transform: bars[id] }, { transform: bar.style.transform }], { duration: 460, easing: MOVE });
    });
  }

  /* ---- photos, full screen: swipe, arrow keys, buttons or Escape ---- */
  function viewer(place, photos, title, start, onClose) {
    if (!photos.length || !root.HTMLDialogElement) return;
    var box = doc.createElement("dialog"), index = start || 0, many = photos.length > 1;
    box.className = "sf-viewer"; box.setAttribute("aria-label", "Photos: " + title);
    box.innerHTML = '<div class="sf-viewer-bar"><p><b></b><span role="status" data-viewer-count></span></p><button type="button" data-viewer-close>Close</button></div>' +
      '<div class="sf-viewer-track" data-viewer-track>' + photos.map(function () { return '<div><img alt="" decoding="async"></div>'; }).join("") + '</div>' +
      (many ? '<button type="button" class="sf-viewer-step prev" data-viewer-step="-1" aria-label="Previous photo"></button><button type="button" class="sf-viewer-step next" data-viewer-step="1" aria-label="Next photo"></button>' : "");
    box.querySelector("b").textContent = title;
    Array.prototype.forEach.call(box.querySelectorAll("img"), function (img, i) { img.src = photos[i]; img.alt = title + ", photo " + (i + 1); });
    var track = box.querySelector("[data-viewer-track]"), count = box.querySelector("[data-viewer-count]");
    var say = function () { var text = "Photo " + (index + 1) + " of " + photos.length; if (count.textContent !== text) count.textContent = text; };
    var show = function (i, smooth) { track.scrollTo({ left: Math.max(0, Math.min(photos.length - 1, i)) * track.clientWidth, behavior: smooth && !still() ? "smooth" : "instant" }); };
    track.addEventListener("scroll", function () { if (!track.clientWidth) return; index = Math.round(track.scrollLeft / track.clientWidth); say(); }, { passive: true });
    box.addEventListener("click", function (event) {
      var step = event.target.closest("[data-viewer-step]");
      if (step) show((index + Number(step.getAttribute("data-viewer-step")) + photos.length) % photos.length, true);
      else if (event.target.closest("[data-viewer-close]") || !event.target.closest("img, .sf-viewer-bar")) box.close();
    });
    box.addEventListener("keydown", function (event) { // keys answer at once, without the glide
      var by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      if (by) { event.preventDefault(); show(index + by, false); }
    });
    var fit = function () { show(index, false); }, gone = function () { if (box.open) box.close(); };
    root.addEventListener("resize", fit); root.addEventListener("hashchange", gone);
    box.addEventListener("close", function () {
      root.removeEventListener("resize", fit); root.removeEventListener("hashchange", gone);
      doc.documentElement.classList.remove("sf-viewer-open"); box.remove();
      if (onClose) onClose(index);
    });
    place.appendChild(box); doc.documentElement.classList.add("sf-viewer-open");
    box.showModal(); show(index, false); say();
  }

  root.ESREALTY_MOTION = { turn: turn, settled: function () { return running; }, glide: glide, viewer: viewer };
})(window);
