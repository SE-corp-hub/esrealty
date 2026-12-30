"use strict";
/* Services 3D page (services-3d.html) in a real browser.
 * The page is standalone, so the test opens it in a full-screen frame on top of whichever page the
 * runner loaded (same origin, so it can look inside). Works with WebGL (the scroll scenes run) and
 * without it (each service shows a line drawing and every word stays readable). */
window.__msChecks = [];
window.__msDone = false;
function chk(n, ok, d) { window.__msChecks.push({ name: n, ok: !!ok, detail: d || "" }); }

(async () => {
  let frame;
  try {
    const wait = ms => new Promise(r => setTimeout(r, ms));
    frame = document.createElement("iframe");
    frame.id = "s3d-test-frame";
    frame.title = "services 3d test";
    frame.style.cssText = "position:fixed;left:0;top:0;width:100vw;height:100vh;border:0;z-index:2147483000;background:#fff";
    frame.src = "services-3d.html";
    const loaded = new Promise(res => { frame.onload = res; });
    document.body.appendChild(frame);
    await loaded;
    await wait(5500); // fonts time out offline after 2.5 s, then the scene builds
    const w = frame.contentWindow, d = frame.contentDocument, root = d.documentElement;
    const q = s => d.querySelector(s), qa = s => Array.from(d.querySelectorAll(s));

    chk("page loads", !!q("h1") && /property\./.test(q("h1").textContent), (q("h1") || {}).textContent);
    chk("three.js is the local r147 copy", !!w.THREE && String(w.THREE.REVISION) === "147", String(w.THREE && w.THREE.REVISION));
    chk("GSAP and ScrollTrigger are the local 3.15.1 copies", !!w.gsap && w.gsap.version === "3.15.1" && !!w.ScrollTrigger, String(w.gsap && w.gsap.version));
    chk("no request goes to a CDN script", !qa("script[src]").some(s => /^https?:/.test(s.getAttribute("src"))), qa("script[src]").map(s => s.getAttribute("src")).join());
    const gl = !!w.__svc3d && !root.classList.contains("no-gl"), noGl = root.classList.contains("no-gl");
    chk("either the 3D scene runs or the fallback is on", gl !== noGl, "scene=" + gl + " fallback=" + noGl);
    chk("no form and nothing to submit", qa("form").length === 0 && qa("input,select,textarea").length === 0, "forms=" + qa("form").length);

    // every word is readable as text in both modes
    const chaps = qa(".chap");
    chk("nine service sections", chaps.length === 9, String(chaps.length));
    chk("each section has a visible heading, note and button", chaps.every(s => { const h = s.querySelector("h2"), b = s.querySelector("a.btn"); return h && h.offsetHeight > 0 && s.querySelector(".note").offsetHeight > 0 && b && b.offsetHeight >= 44; }), "min button height " + Math.min.apply(null, chaps.map(s => s.querySelector("a.btn").offsetHeight)));
    chk("no horizontal scroll", root.scrollWidth <= w.innerWidth + 1, root.scrollWidth + " vs " + w.innerWidth);

    // Phone: logo and a menu button in the header; the tour bar waits until the hero's buttons scroll away.
    const phone = w.innerWidth < 1000, mb = q("#menuBtn"), mp = q("#menuPanel");
    if (phone) {
      w.scrollTo(0, 0); await wait(600);
      const hudBox = q("#hud").getBoundingClientRect(), cta = q(".hero .actions .btn").getBoundingClientRect();
      const hudShown = w.getComputedStyle(q("#hud")).visibility !== "hidden";
      chk("phone: the tour bar never covers Talk to our team", !hudShown || hudBox.top >= cta.bottom || cta.top >= w.innerHeight, "hud shown=" + hudShown + " hud top " + Math.round(hudBox.top) + " cta bottom " + Math.round(cta.bottom));
      chk("phone: a menu button in the header", !!mb && mb.offsetWidth >= 44 && mb.offsetHeight >= 44 && mb.getAttribute("aria-expanded") === "false" && mp.hidden);
      mb.click(); await wait(300);
      const links = Array.from(mp.querySelectorAll("a")).map(a => a.textContent.trim());
      chk("phone: the menu opens with every page and the Value Guide", mb.getAttribute("aria-expanded") === "true" && !mp.hidden && ["Properties", "Town prices", "Services", "Project B.T", "Free Value Guide"].every(t => links.indexOf(t) !== -1), links.join(", "));
      chk("phone: menu links are easy to tap", Array.from(mp.querySelectorAll("a")).every(a => a.getBoundingClientRect().height >= 44));
      d.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Escape", bubbles: true })); await wait(200);
      chk("phone: Escape closes the menu and returns to the button", mp.hidden && mb.getAttribute("aria-expanded") === "false" && d.activeElement === mb);
    } else {
      chk("computer: the full menu shows and the menu button is hidden", !!mb && w.getComputedStyle(mb).display === "none" && q(".top nav").offsetWidth > 0);
    }

    // buttons lead into the real site
    const hrefs = chaps.map(s => s.querySelector("a.btn").getAttribute("href"));
    chk("buttons lead into the site, not to a dead end", hrefs.every(h => /^\.\/#\/(search|property-value)/.test(h)), hrefs.join(" "));
    const resolved = new URL(hrefs[1], frame.src);
    chk("a button resolves to the main page route", resolved.pathname.replace(/[^/]*$/, "") === location.pathname.replace(/[^/]*$/, "") && /^#\/property-value\?service=sell/.test(resolved.hash), resolved.href);
    const closing = q("#end a.btn");
    chk("closing card opens the real request form", !!closing && /\.\/#\/property-value\?go=form$/.test(closing.getAttribute("href")) && closing.offsetHeight >= 44, closing && closing.getAttribute("href"));
    const tel = q("#ct-phone"), mail = q("#ct-mail");
    chk("phone and email are links", !!tel && /^tel:\+?\d+$/.test(tel.getAttribute("href")) && !!mail && /^mailto:.+@.+/.test(mail.getAttribute("href")), (tel || {}).textContent + " " + (mail || {}).textContent);

    // controls
    const pause = q("#pauseBtn");
    if (gl) { // without the scene there is no motion to pause, so the button is hidden
      // with reduced motion the ambient motion starts paused, so the button offers to play it
      const rm = w.matchMedia("(prefers-reduced-motion: reduce)").matches, on = rm ? "true" : "false", off = rm ? "false" : "true";
      chk("pause control starts in the right state and says what it does", pause.getAttribute("aria-pressed") === on && (rm ? /Play/ : /Pause/).test(pause.textContent), pause.textContent);
      pause.click(); await wait(150);
      chk("pause toggles state and label", pause.getAttribute("aria-pressed") === off && (rm ? /Pause/ : /Play/).test(pause.textContent), pause.textContent);
      pause.click(); await wait(150);
      chk("and toggles back", pause.getAttribute("aria-pressed") === on, pause.getAttribute("aria-pressed"));
    }
    const marks = qa("#rail button[data-go]");
    chk("nine named service marks, none disabled", marks.length === 9 && marks.every(b => (b.getAttribute("aria-label") || "").length > 3 && !b.disabled), String(marks.length));
    const shown = [q("#prevBtn"), q("#nextBtn"), pause].concat(qa("#rail button")).filter(b => b.offsetWidth > 0);
    chk("controls on screen are at least 44 px", (shown.length >= 1 || !gl) && shown.every(b => { const r = b.getBoundingClientRect(); return r.width >= 44 && r.height >= 44; }), shown.map(b => (b.id || b.getAttribute("data-go") || "arrow") + " " + Math.round(b.getBoundingClientRect().width) + "x" + Math.round(b.getBoundingClientRect().height)).join(", "));

    if (gl) {
      // scene on: next walks to the first service and the card on screen matches it
      q("#nextBtn").click(); await wait(3200);
      chk("next moves the tour to service 1 of 9", /^1 of 9$/.test(q("#hudLabel").textContent), q("#hudLabel").textContent);
      chk("the rail marks that service as current", marks[0].getAttribute("aria-current") === "true" && marks[1].getAttribute("aria-current") === "false", marks.map(b => b.getAttribute("aria-current") === "true" ? 1 : 0).join(""));
      const h0 = chaps[0].querySelector("h2").getBoundingClientRect();
      chk("its heading is on screen", h0.top >= 0 && h0.bottom <= w.innerHeight, Math.round(h0.top) + ".." + Math.round(h0.bottom));
      q("#nextBtn").click(); await wait(3200);
      chk("next again reaches service 2 of 9", /^2 of 9$/.test(q("#hudLabel").textContent), q("#hudLabel").textContent);
      q("#prevBtn").click(); await wait(3200);
      chk("previous goes back", /^1 of 9$/.test(q("#hudLabel").textContent), q("#hudLabel").textContent);
      root.style.scrollBehavior = "auto";
      w.scrollTo(0, d.documentElement.scrollHeight); await wait(2500);
      chk("the end of the page shows the closing card with the scene to its side", /Request/.test(q("#hudLabel").textContent) && q("#end h2").getBoundingClientRect().top < w.innerHeight, q("#hudLabel").textContent);
      const canvas = q("#gl");
      chk("the scene canvas is drawn", canvas && canvas.width > 0 && w.getComputedStyle(canvas).display !== "none", canvas && canvas.width + "px");
      // The scenes catch up with the scroll one drawn frame at a time, and a runner without a graphics card
      // draws few of them a second, so this waits for the last scene (25 s at most), not for a fixed time.
      const allPlayed = () => [0, 1, 2, 3, 4, 5, 6, 7, 8].every(i => w.__svc3d.S["p" + i] > 0.99);
      for (let t = 0; t < 100 && !allPlayed(); t++) await wait(250);
      chk("all nine scenes have played by the end", allPlayed(), [0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => w.__svc3d.S["p" + i].toFixed(2)).join());
    } else {
      chk("fallback hides the scene and its controls", w.getComputedStyle(q("#gl")).display === "none" && w.getComputedStyle(q("#rail")).display === "none" && w.getComputedStyle(pause).display === "none", "gl " + w.getComputedStyle(q("#gl")).display + ", rail " + w.getComputedStyle(q("#rail")).display);
      chk("fallback shows a drawing for every service", chaps.every(s => { const dr = s.querySelector("svg.draw"); return dr && dr.getBoundingClientRect().height > 40; }), chaps.map(s => Math.round((s.querySelector("svg.draw") || { getBoundingClientRect: () => ({ height: 0 }) }).getBoundingClientRect().height)).join());
    }
  } catch (e) {
    window.__msChecks.push({ name: "runner", ok: false, detail: (e && e.message || e) });
  }
  try { if (frame && frame.parentNode) frame.parentNode.removeChild(frame); } catch (e) { /* noop */ }
  window.__msOk = window.__msChecks.every(c => c.ok);
  window.__msDone = true;
})();
