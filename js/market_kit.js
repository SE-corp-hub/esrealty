/* The pictures of the Market page, drawn on a canvas in the browser from the record itself (marketing plan, step 3):
 * three sizes for posting, and a flyer, a window card and a signboard to print, each with its own QR code.
 *
 *   SEA_MARKET_KIT.make(size, view)      -> { canvas, size }   size: square, story, wide, flyer, card, signboard
 *   SEA_MARKET_KIT.blob(canvas)          -> a JPEG
 *   SEA_MARKET_KIT.video(view, onPart)   -> a short film from the photos (a test: not every browser can)
 *
 * view: { text: SEA_MARKET_WORDS.onPicture(…), photos: [addresses], land: address or "", legal: "…", phone: "…", link: "…" }
 * Nothing is read from the app's state here. A photo that cannot be read back is left out, never replaced by another home. */
(function () {
  "use strict";
  const INK = "#14282E", SOFT = "#3D5157", PAPER = "#FDFCFA", MARK = "#B4521F", LINE = "#E4DED6", FACE = 'Inter, "Liberation Sans", Arial, sans-serif';
  const SIZES = { square: [1080, 1080], story: [1080, 1920], wide: [1200, 630], flyer: [1654, 2339], card: [1754, 1240], signboard: [2400, 3600] };
  const CREDIT = "Land from the air: contains modified Copernicus Sentinel data 2025 to 2026";

  function wrap(g, text, max) {
    const out = [""];
    String(text || "").trim().split(/ +/).forEach(w => { const i = out.length - 1, t = out[i] ? out[i] + " " + w : w; if (!out[i] || g.measureText(t).width <= max) out[i] = t; else out.push(w); });
    return out.filter(Boolean);
  }
  /* Words inside a width: smaller until they fit the lines, then cut with an ellipsis. Gives the lines and the height. */
  function fit(g, text, o) {
    let size = o.size, lines;
    const font = () => { g.font = (o.weight || 400) + " " + size + "px " + FACE; };
    for (;;) { font(); lines = wrap(g, text, o.width); const ok = lines.length <= (o.lines || 1) && lines.every(l => g.measureText(l).width <= o.width); if (ok || size <= (o.min || o.size * .7)) break; size -= 2; }
    if (lines.length > (o.lines || 1)) { lines = lines.slice(0, o.lines || 1); lines[lines.length - 1] += "…"; }
    lines = lines.map(l => { let t = l; while (t.length > 4 && g.measureText(t).width > o.width) t = t.replace(/…$/, "").slice(0, -1).trim() + "…"; return t; });
    const lh = size * (o.lh || 1.2);
    return { size, lines, lh, h: lines.length * lh, o };
  }
  function put(g, f, x, y) {
    g.font = (f.o.weight || 400) + " " + f.size + "px " + FACE; g.fillStyle = f.o.color || INK; g.textAlign = f.o.align || "left"; g.textBaseline = "alphabetic";
    f.lines.forEach((l, i) => g.fillText(l, x, y + i * f.lh + f.size * .95));
    return y + f.h;
  }
  function cover(g, img, x, y, w, h, zoom, up) {
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height, s = Math.max(w / iw, h / ih) * (zoom || 1), sw = w / s, sh = h / s;
    g.drawImage(img, (iw - sw) / 2, (ih - sh) * (up == null ? .45 : up), sw, sh, x, y, w, h);
  }
  function round(g, x, y, w, h, r) { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); g.fill(); }
  function pill(g, text, x, y, size, max) {
    const f = fit(g, text, { size, weight: 700, width: max, min: size * .6 }), pad = size * .7; g.font = "700 " + f.size + "px " + FACE;
    g.fillStyle = PAPER; round(g, x, y, g.measureText(f.lines[0]).width + pad * 2, size * 2, size * .5);
    put(g, f, x + pad, y + size * .95 - f.size * .5);
  }
  function brand(g, x, y, k) { // the mark and the name; k is the height of the mark
    g.fillStyle = MARK; round(g, x, y, k, k, k * .25);
    g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "alphabetic"; g.font = "700 " + k * .38 + "px " + FACE; g.fillText("S.E", x + k / 2, y + k * .635);
    g.fillStyle = INK; g.textAlign = "left"; g.font = "700 " + k * .48 + "px " + FACE; g.fillText("SEA ESTATES", x + k * 1.28, y + k * .67);
    return g.measureText("SEA ESTATES").width + k * 1.28;
  }
  function small(g, text, right, bottom, size) { // on a photo, bottom right
    if (!text) return;
    g.font = "500 " + size + "px " + FACE; const w = g.measureText(text).width + size * 1.2;
    g.fillStyle = "rgba(253,252,250,.9)"; round(g, right - w, bottom - size * 1.9, w, size * 1.9, size * .4);
    g.fillStyle = INK; g.textAlign = "left"; g.textBaseline = "alphabetic"; g.fillText(text, right - w + size * .6, bottom - size * .6);
  }

  /* The lines of the text block, top to bottom, for a width and a scale. Listing or not, the order is the same: what it
   * is, where, the price, the sizes. */
  function block(g, t, width, k) {
    const rows = [], add = (text, o, gap) => { if (text) rows.push([fit(g, text, Object.assign({ width }, o)), gap || 0]); };
    add(t.title, { size: 54 * k, min: 36 * k, weight: 700, lines: t.text ? 3 : 2, lh: 1.1 });
    add(t.place, { size: 31 * k, min: 24 * k, color: SOFT }, 8 * k);
    if (t.price) add(t.price, { size: (/\d/.test(t.price) ? 60 : 42) * k, min: 34 * k, weight: 700, lh: 1.1 }, 20 * k);
    if (t.was) add(t.was, { size: 32 * k, color: SOFT, strike: true }, 6 * k);
    add(t.month, { size: 34 * k, weight: 600 }, 10 * k);
    add(t.example, { size: 21 * k, min: 18 * k, color: SOFT, lines: 2 }, 4 * k);
    add((t.facts || []).map(x => x.replace(/ /g, "\u00a0")).join(" · "), { size: 31 * k, min: 23 * k, lines: 2, lh: 1.35 }, 14 * k);
    add(t.turnover && t.turnoverWords, { size: 26 * k, color: SOFT }, 6 * k);
    add(t.text, { size: 31 * k, min: 24 * k, color: SOFT, lines: 6, lh: 1.4 }, 22 * k);
    add(t.next, { size: 32 * k, min: 25 * k, weight: 600, lines: 2, lh: 1.3 }, 20 * k);
    return { rows, h: rows.reduce((s, r) => s + r[0].h + r[1], 0) };
  }
  function paint(g, b, x, y) {
    b.rows.forEach(r => {
      y += r[1]; put(g, r[0], x, y);
      if (r[0].o.strike) { g.fillRect(x, y + r[0].size * .62, g.measureText(r[0].lines[0]).width, Math.max(2, r[0].size * .07)); }
      y += r[0].h;
    });
    return y;
  }
  function foot(g, t, v, x, y, width, k) { // brand left, code right, licence line under both
    brand(g, x, y, 52 * k);
    if (t.code) { g.textAlign = "right"; g.fillStyle = INK; g.font = "700 " + 34 * k + "px " + FACE; g.fillText(t.code, x + width, y + 38 * k); const w = g.measureText(t.code).width; g.font = "400 " + 25 * k + "px " + FACE; g.fillStyle = SOFT; g.fillText(t.codeWord, x + width - w - 12 * k, y + 37 * k); }
    if (v.legal) put(g, fit(g, v.legal, { size: 20 * k, min: 15 * k, width, color: SOFT, lines: 2, lh: 1.3 }), x, y + 66 * k);
  }
  const footH = (g, v, width, k) => 66 * k + (v.legal ? fit(g, v.legal, { size: 20 * k, min: 15 * k, width, lines: 2, lh: 1.3 }).h : -8 * k);

  /* The photos on top: the first one large, up to two more beside or under it when there is room (print). */
  function pictures(g, v, im, x, y, w, h, many) {
    if (!im.photos.length) { g.fillStyle = "#E8F0F2"; g.fillRect(x, y, w, h); if (im.land) { cover(g, im.land, x, y, w, h, 1, .7); } return; }
    const more = many ? im.photos.slice(1, 3) : [], gap = 10, sw = more.length ? w * .3 : 0;
    cover(g, im.photos[0], x, y, w - (sw ? sw + gap : 0), h);
    more.forEach((p, i) => { const sh = (h - gap * (more.length - 1)) / more.length; cover(g, p, x + w - sw, y + i * (sh + gap), sw, sh); });
  }
  const credit = (v, im) => im.photos.length ? v.text.label : im.land ? CREDIT : "";

  const DRAW = {
    square: (g, v, im, W, H) => tall(g, v, im, W, H, 1, 0, 0), story: (g, v, im, W, H) => tall(g, v, im, W, H, 1.18, 200, 220),
    wide(g, v, im, W, H) {
      const x = 52, w = 560, cut = 660, b = block(g, v.text, w, .84), fh = footH(g, v, w, .84);
      pictures(g, v, im, cut, 0, W - cut, H); g.fillStyle = MARK; g.fillRect(cut - 8, 0, 8, H);
      paint(g, b, x, Math.max(36, (H - fh - 40 - b.h) / 2)); foot(g, v.text, v, x, H - fh - 34, w, .84);
      if (v.text.tag) pill(g, v.text.tag, cut + 26, 28, 26, W - cut - 90);
      small(g, credit(v, im), W - 16, H - 16, im.photos.length ? 19 : 13);
    },
    flyer(g, v, im, W, H) {
      const pad = 96, w = W - pad * 2, qr = 420, foots = 1.5, fh = Math.max(qr + 120, footH(g, v, w - qr - 70, foots) + 150), b = block(g, v.text, w, 1.62), about = v.about ? fit(g, v.about, { size: 36, min: 32, width: w, lines: 5, lh: 1.45, color: SOFT }) : null;
      const ph = H - pad - fh - 56 - b.h - (about ? about.h + 36 : 0) - 64;
      pictures(g, v, im, 0, 0, W, ph, true);
      if (v.text.tag) pill(g, v.text.tag, pad, 64, 46, W - pad * 4);
      small(g, credit(v, im), W - 24, ph - 24, im.photos.length ? 28 : 20);
      let y = paint(g, b, pad, ph + 64); if (about) put(g, about, pad, y + 36);
      const fy = H - pad - fh; g.fillStyle = LINE; g.fillRect(pad, fy - 28, w, 3);
      scan(g, v, im, W - pad - qr, fy + 12, qr, 30);
      if (v.phone) { put(g, fit(g, v.phone, { size: 74, weight: 700, width: w - qr - 70 }), pad, fy + 16); if (v.who) put(g, fit(g, v.who, { size: 34, color: SOFT, width: w - qr - 70 }), pad, fy + 112); }
      foot(g, v.text, v, pad, H - pad - footH(g, v, w - qr - 70, foots), w - qr - 70, foots);
    },
    card(g, v, im, W, H) {
      const cut = 900, x = cut + 70, w = W - x - 70, qr = 330, b = block(g, v.text, w, 1.26), fh = footH(g, v, w, 1.2);
      pictures(g, v, im, 0, 0, cut, H); g.fillStyle = MARK; g.fillRect(cut, 0, 12, H);
      if (v.text.tag) pill(g, v.text.tag, 56, 56, 42, cut - 200);
      small(g, credit(v, im), cut - 24, H - 24, im.photos.length ? 26 : 18);
      paint(g, b, x, 64); const qy = H - 60 - fh - 40 - qr;
      if (64 + b.h < qy - 20) { im.qr && g.drawImage(im.qr, x - 14, qy, qr, qr); put(g, fit(g, v.text.scan, { size: 32, weight: 600, width: w - qr - 20, lines: 5, lh: 1.3 }), x + qr + 14, qy + 40); if (v.phone) put(g, fit(g, v.phone, { size: 40, weight: 700, width: w - qr - 20, min: 26 }), x + qr + 14, qy + qr - 80); }
      foot(g, v.text, v, x, H - 60 - fh, w, 1.2);
    },
    signboard(g, v, im, W, H) { // read from a road: few words, very large
      const pad = 150, w = W - pad * 2, t = v.text; let y = 170;
      const line = (text, o, gap) => { if (text) { const f = fit(g, text, Object.assign({ width: w }, o)); put(g, f, pad, y + (gap || 0)); y += f.h + (gap || 0); } };
      line(String(t.sign || t.title).toUpperCase(), { size: 460, min: 150, weight: 800, color: MARK, lh: 1.04, lines: t.sign ? 1 : 4 });
      line(t.sign ? t.title : "", { size: 170, min: 100, weight: 700, lines: 2, lh: 1.1 }, 50); line((t.facts || []).slice(0, 2).join(" · "), { size: 112, min: 70, color: SOFT }, 36);
      line(v.phone, { size: 300, min: 150, weight: 800 }, 70);
      const fh = footH(g, v, w, 3), qr = Math.min(1250, H - pad - fh - 110 - y - 90);
      if (im.qr && qr > 500) { g.drawImage(im.qr, pad - 40, y + 70, qr, qr); put(g, fit(g, t.scan, { size: 110, weight: 600, width: w - qr - 20, lines: 7, lh: 1.25, min: 70 }), pad + qr + 20, y + 150); if (t.code) put(g, fit(g, t.code, { size: 190, weight: 800, width: w - qr - 20 }), pad + qr + 20, y + qr - 200); }
      foot(g, Object.assign({}, t, { code: "" }), v, pad, H - pad - fh, w, 3);
    }
  };
  function tall(g, v, im, W, H, k, top, bottom) { // photo above, words below; the photo takes what the words leave
    const pad = 48 * k, w = W - pad * 2, b = block(g, v.text, w, k), fh = footH(g, v, w, k), ph = Math.max(H * .36, H - bottom - pad * .8 - fh - 30 * k - b.h - 36 * k);
    pictures(g, v, im, 0, 0, W, ph);
    if (v.text.tag) pill(g, v.text.tag, pad, 40 * k + top, 32 * k, W - pad * 3);
    small(g, credit(v, im), W - 20, ph - 18, (im.photos.length ? 21 : 15) * k);
    paint(g, b, pad, ph + 36 * k); foot(g, v.text, v, pad, H - bottom - pad * .8 - fh, w, k);
  }
  function scan(g, v, im, x, y, size, text) {
    if (im.qr) g.drawImage(im.qr, x, y, size, size);
    put(g, fit(g, v.text.scan, { size: text, weight: 600, width: size, lines: 2, align: "center", lh: 1.25 }), x + size / 2, y + size + 4);
  }

  function load(url) {
    return new Promise(res => { const img = new Image(); img.crossOrigin = "anonymous"; img.onload = () => res(img); img.onerror = () => res(null); img.src = url; });
  }
  async function qrOf(link) {
    if (!link) return null;
    const make = await window.ESREALTY_UTIL.loadScriptOnce("vendor/qrcode/qrcode.min.js?v=1", "qrcode"), qr = make(0, "M"); qr.addData(link); qr.make();
    const n = qr.getModuleCount(), cell = Math.floor(1240 / (n + 4)), c = document.createElement("canvas"), g = c.getContext("2d"); c.width = c.height = cell * (n + 4);
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.fillStyle = INK;
    for (let r = 0; r < n; r++) for (let i = 0; i < n; i++) if (qr.isDark(r, i)) g.fillRect((i + 2) * cell, (r + 2) * cell, cell, cell);
    return c;
  }
  async function images(v, most) {
    try { if (document.fonts && document.fonts.load) await Promise.race([Promise.all([400, 500, 600, 700, 800].map(w => document.fonts.load(w + " 40px Inter"))), new Promise(r => setTimeout(r, 2500))]); } catch (e) { /* Arial then */ }
    const photos = (await Promise.all((v.photos || []).slice(0, most).map(load))).filter(Boolean);
    return { photos, land: !photos.length && v.land ? await load(v.land) : null, qr: null };
  }
  async function make(size, v) {
    const print = ["flyer", "card", "signboard"].indexOf(size) >= 0, im = await images(v, size === "flyer" ? 3 : size === "signboard" ? 0 : 1);
    if (print) im.qr = await qrOf(v.link);
    const c = document.createElement("canvas"), g = c.getContext("2d"); c.width = SIZES[size][0]; c.height = SIZES[size][1];
    g.fillStyle = PAPER; g.fillRect(0, 0, c.width, c.height); DRAW[size](g, v, im, c.width, c.height);
    return { canvas: c, size, missing: (v.photos || []).length > 0 && !im.photos.length && size !== "signboard" };
  }
  function blob(canvas) { return new Promise((res, rej) => { try { canvas.toBlob(b => b ? res(b) : rej(new Error("The picture could not be made.")), "image/jpeg", .86); } catch (e) { rej(e); } }); }

  /* A film of about 12 seconds: each photo moves slowly, then the story picture stays. */
  function videoKind() { const M = window.MediaRecorder; return !M || !HTMLCanvasElement.prototype.captureStream ? "" : ["video/mp4;codecs=avc1.42E01E", "video/mp4", "video/webm;codecs=vp9", "video/webm"].find(t => M.isTypeSupported(t)) || ""; }
  async function video(v, onPart, seconds) {
    const kind = videoKind(); if (!kind) throw new Error("This browser cannot make a video. Try Chrome on a computer.");
    const im = await images(v, 5), last = (await make("story", v)).canvas, W = 720, H = 1280, c = document.createElement("canvas"), g = c.getContext("2d"); c.width = W; c.height = H;
    if (!im.photos.length) throw new Error("It needs at least one photo.");
    const each = (seconds || 9) / im.photos.length, end = (seconds || 9) + (seconds ? seconds / 3 : 3), rec = new MediaRecorder(c.captureStream(30), { mimeType: kind, videoBitsPerSecond: 5e6 }), parts = [];
    rec.ondataavailable = e => { if (e.data && e.data.size) parts.push(e.data); };
    const done = new Promise((res, rej) => { rec.onstop = () => res(new Blob(parts, { type: kind.split(";")[0] })); rec.onerror = () => rej(new Error("The video stopped halfway.")); });
    const frame = t => {
      const i = Math.floor(t / each), p = im.photos[i];
      if (!p) { g.globalAlpha = Math.min(1, (t - each * im.photos.length) * 3); g.drawImage(last, 0, 0, W, H); g.globalAlpha = 1; return; }
      const at = (t - i * each) / each; if (i && at * each < .4) { cover(g, im.photos[i - 1], 0, 0, W, H, 1.1); g.globalAlpha = at * each / .4; }
      cover(g, p, 0, 0, W, H, 1.02 + .08 * at); g.globalAlpha = 1;
      if (v.text.label) small(g, v.text.label, W - 24, H - 230, 22);
      if (v.text.tag) pill(g, v.text.tag, 40, 150, 28, W - 160);
    };
    frame(0); rec.start(500); const from = performance.now();
    await new Promise(ok => { const step = () => { const t = (performance.now() - from) / 1000; if (onPart) onPart(Math.min(1, t / end)); if (t >= end) return ok(); frame(t); setTimeout(step, 1000 / 30); }; step(); });
    rec.stop(); return done;
  }

  window.SEA_MARKET_KIT = { SIZES, make, blob, video, videoKind, qrOf };
})();
