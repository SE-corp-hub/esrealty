/* Agent websites: the pictures My website makes, drawn on a canvas in the browser.
 *
 *   SEA_AGENT_SHARE.qrPng(address, name)  the page address as a QR code for printed signs and flyers,
 *                                         with the agent's name under it (PNG blob)
 *   SEA_AGENT_SHARE.cardPng(page)         the 1200 x 630 preview image made at publish (PNG blob)
 *
 * Neither reads the app's state: the back office (js/app.js) passes the page and uploads the result.
 */
(function () {
  "use strict";

  const toBlob = c => new Promise((res, rej) => { try { c.toBlob(b => (b ? res(b) : rej(new Error("no image"))), "image/png"); } catch (e) { rej(e); } });

  /* The QR code: the vendored library loads the first time it is needed. */
  function qrCanvas(qrcode, text, name) {
    const qr = qrcode(0, "M"); qr.addData(text); qr.make();
    const n = qr.getModuleCount(), quiet = 4, cell = Math.floor(960 / (n + quiet * 2));
    const size = cell * (n + quiet * 2);
    const canvas = document.createElement("canvas");
    canvas.width = size; canvas.height = size + 150;
    const g = canvas.getContext("2d");
    g.fillStyle = "#FFFFFF"; g.fillRect(0, 0, canvas.width, canvas.height);
    g.fillStyle = "#1C1917";
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) g.fillRect((c + quiet) * cell, (r + quiet) * cell, cell, cell);
    g.textAlign = "center";
    g.font = "700 46px Inter, Arial, sans-serif"; g.fillText(String(name || "").slice(0, 40), size / 2, size + 40);
    g.font = "400 30px Inter, Arial, sans-serif"; g.fillStyle = "#443C36"; g.fillText("Scan to see my page \u00b7 SEA ESTATES", size / 2, size + 95);
    return canvas;
  }
  async function qrPng(address, name) {
    const qrcode = await window.ESREALTY_UTIL.loadScriptOnce("vendor/qrcode/qrcode.min.js?v=1", "qrcode");
    return toBlob(qrCanvas(qrcode, address, name));
  }

  /* The page's preview image (1200 x 630): name, role, towns and the licence line on warm paper,
   * with the photo when the browser may draw it. */
  function cardCanvas(pv, photo) {
    const P = window.SEA_AGENT_PAGE;
    const canvas = document.createElement("canvas");
    canvas.width = 1200; canvas.height = 630;
    const g = canvas.getContext("2d");
    const display = '"Mona Sans", Inter, Arial, sans-serif';
    const left = 72, edge = photo ? 742 : 1200, room = edge - left - 40, lic = pv.licence;
    g.fillStyle = "#FFFFFF"; g.fillRect(0, 0, 1200, 630);
    const fit = (txt, font, max) => { g.font = font; let t = String(txt || ""); while (t.length > 3 && g.measureText(t).width > max) t = t.slice(0, -2); return t === String(txt || "") ? t : t.trim() + "\u2026"; };
    if (photo) { // the photo fills the right side from top to bottom
      const w = 1200 - edge, h = 630, scale = Math.max(w / photo.naturalWidth, h / photo.naturalHeight), sw = w / scale, sh = h / scale;
      g.drawImage(photo, (photo.naturalWidth - sw) / 2, (photo.naturalHeight - sh) * .2, sw, sh, edge, 0, w, h);
    }
    g.fillStyle = "#11252B"; g.textBaseline = "alphabetic";
    // The name on up to three lines, as large as the longest line allows.
    const words = String(pv.name || "").trim().split(/\s+/), lines = [];
    words.forEach((word) => { const last = lines.length - 1; if (last >= 0 && (lines.length === 3 || (lines[last] + " " + word).length <= 10)) lines[last] += " " + word; else lines.push(word); });
    let size = lines.length > 2 ? 92 : 108;
    const wide = () => { g.font = "700 " + size + "px " + display; return Math.max.apply(null, lines.map((l) => g.measureText(l).width)); };
    while (size > 44 && wide() > room) size -= 4;
    let y = 72 + size * .78;
    lines.forEach((line) => { g.fillText(fit(line, "700 " + size + "px " + display, room), left, y); y += size * .98; });
    y = y - size * .98 + 62;
    g.fillText(fit(pv.role_label, "600 30px Inter, Arial, sans-serif", room), left, y);
    const towns = P ? P.labels(P.TOWNS, pv.towns || []).slice(0, 3) : [];
    g.fillStyle = "#475A61";
    if (towns.length) g.fillText(fit(towns.join(", ") + ", Batangas", "400 30px Inter, Arial, sans-serif", room), left, y + 44);
    if (lic) { // the mark of a checked licence, as on the page
      const foil = g.createLinearGradient(left, 500, left + 64, 564);
      [[0, "#94E6F0"], [.22, "#BCD2FF"], [.42, "#EBC4F3"], [.6, "#FFCFA8"], [.8, "#CBF3D2"], [1, "#94E6F0"]].forEach((c) => foil.addColorStop(c[0], c[1]));
      g.fillStyle = foil; g.beginPath(); g.arc(left + 32, 532, 32, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#11252B"; g.lineWidth = 5; g.lineCap = g.lineJoin = "round"; g.beginPath(); g.moveTo(left + 20, 533); g.lineTo(left + 29, 542); g.lineTo(left + 45, 523); g.stroke();
      g.fillStyle = "#11252B"; g.fillText(fit("Licence checked by SEA ESTATES", "600 27px Inter, Arial, sans-serif", room - 84), left + 84, 526);
      g.fillStyle = "#475A61"; g.fillText(fit("No. " + lic.no + ", checked " + (P ? P.day(lic.checked_on) : lic.checked_on), "400 25px Inter, Arial, sans-serif", room - 84), left + 84, 560);
    } else { g.fillStyle = "#11252B"; g.fillText(fit("with SEA ESTATES", "600 27px Inter, Arial, sans-serif", room), left, 546); }
    return canvas;
  }
  function loadImage(url) {
    return new Promise((resolve, reject) => {
      const img = new Image(); img.crossOrigin = "anonymous";
      img.onload = () => resolve(img); img.onerror = () => reject(new Error("photo did not load"));
      img.src = url;
    });
  }
  async function cardPng(pv) {
    try { if (window.SEA_AGENT_PAGE && window.SEA_AGENT_PAGE.font) await window.SEA_AGENT_PAGE.font(); if (document.fonts && document.fonts.load) await document.fonts.load('700 84px "Mona Sans"'); } catch (e) { /* Inter then */ }
    let photo = null;
    if (pv.photo) { try { photo = await loadImage(pv.photo); } catch (e) { photo = null; } }
    try { return await toBlob(cardCanvas(pv, photo)); }
    catch (e) { return toBlob(cardCanvas(pv, null)); } // a photo the browser may not read back
  }

  window.SEA_AGENT_SHARE = { qrPng: qrPng, cardPng: cardPng };
})();
