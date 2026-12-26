/* Paid Location Business Report: the PDF and the spreadsheet, made on the customer's own phone
 * from the same report record the web page shows (js/location_report.js loads this file when a
 * download is asked for). pdf-lib, the QR tool and the spreadsheet writer are the site's own
 * vendored copies; nothing is sent anywhere.
 *
 * PDF rules: page 1 stands alone (verdict, reasons, score, rings, date, report number); every
 * page foot carries the report number, date, map release and a QR code that opens the live
 * report; a block is never split across pages; black text on white so it prints clearly. */
(function () {
  "use strict";
  var U = window.ESREALTY_UTIL;
  var W = 595.28, H = 841.89, M = 48, FOOT = 78;

  // The standard PDF fonts hold Western characters only.
  function clean(v) {
    return String(v == null ? "" : v).replace(/\u20b1/g, "P").replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, "-").replace(/\u2026/g, "...").replace(/\u00a0/g, " ").replace(/[^\x20-\x7e\u00a1-\u00ff]/g, "");
  }
  function num(n) { return new Intl.NumberFormat("en-PH", { maximumFractionDigits: 0 }).format(Math.round(Number(n) || 0)); }
  function pesos(n) { n = Number(n) || 0; return "P" + (n >= 1e6 ? (Math.round(n / 1e5) / 10) + "M" : num(n)); }
  function wrap(text, font, size, width) {
    var out = [], line = "";
    clean(text).split(/\s+/).forEach(function (word) {
      var next = line ? line + " " + word : word;
      if (font.widthOfTextAtSize(next, size) <= width || !line) line = next; else { out.push(line); line = word; }
    });
    if (line) out.push(line);
    return out;
  }

  /* `order` is optional: when given, the PDF also lists what the customer told us. */
  var LOT_LABEL = { area: "Lot size", sqm: "Exact size (sqm)", frontage: "Frontage (m)", road: "Road in front", position: "Where the lot sits", use_now: "On the lot now", ground: "The ground", utilities: "Already at the lot", land_class: "Land class on the tax declaration", tenure: "The lot is", rent: "Monthly rent", budget: "Budget to start", beside: "Beside the lot", costs: "Expected monthly costs", staff: "Staff", hours: "Opening hours", other: "Other notes" };
  var PART = { People: ["People nearby", "How many people live close to the spot."], Gap: ["Few competitors", "How few businesses of this kind are already nearby."], Access: ["Easy to reach", "How easy the spot is to reach by road."], Data: ["How sure we are", "How complete the map and the figures are for this area."] };
  function pdf(report, link, order) {
    return Promise.all([window.ESREALTY_PDF_LIB.ensure(), U.loadScriptOnce("vendor/qrcode/qrcode.min.js?v=1", "qrcode")]).then(function (libs) {
      var PDFLib = window.PDFLib, qrcode = libs[1];
      if (!PDFLib) throw new Error("The PDF tool did not load. Check your connection and try again.");
      return PDFLib.PDFDocument.create().then(function (doc) {
        var rgb = PDFLib.rgb, ink = rgb(0.08, 0.07, 0.06), mute = rgb(0.42, 0.38, 0.35), line = rgb(0.85, 0.82, 0.79), accent = rgb(0.71, 0.32, 0.12), ok = rgb(0.12, 0.42, 0.27), soft = rgb(0.98, 0.93, 0.9), grey = rgb(0.64, 0.6, 0.57);
        return Promise.all([doc.embedFont(PDFLib.StandardFonts.Helvetica), doc.embedFont(PDFLib.StandardFonts.HelveticaBold)]).then(function (fonts) {
          var F = fonts[0], B = fonts[1];
          var r = report, v = r.verdict || {}, a = r.about || {}, p = r.place || {}, loc = r.location || {}, ch = r.checks || {}, people = r.people || {};
          var page, y;
          var qr = qrcode(0, "M"); qr.addData(String(link)); qr.make();
          var footText = "Report " + clean(a.order_no) + "  |  " + (a.quick ? "quick version, not yet checked by a person" : "version " + clean(a.version || 1)) + "  |  made " + clean(a.made_on) + "  |  map release " + clean(a.map_release);
          function foot() {
            var n = qr.getModuleCount(), size = 50, cell = size / n, x0 = W - M - size, y0 = 22;
            page.drawRectangle({ x: x0 - 3, y: y0 - 3, width: size + 6, height: size + 6, color: rgb(1, 1, 1) });
            for (var i = 0; i < n; i++) for (var j = 0; j < n; j++) if (qr.isDark(i, j)) page.drawRectangle({ x: x0 + j * cell, y: y0 + (n - 1 - i) * cell, width: cell + 0.2, height: cell + 0.2, color: ink });
            page.drawLine({ start: { x: M, y: FOOT - 2 }, end: { x: W - M, y: FOOT - 2 }, thickness: 0.6, color: line });
            page.drawText(footText, { x: M, y: 52, size: 8, font: F, color: mute });
            page.drawText("SEA ESTATES Location Business Report. A data report: not an appraisal, a feasibility study or legal advice.", { x: M, y: 40, size: 8, font: F, color: mute });
            page.drawText("Scan to open the live report. Page " + doc.getPageCount(), { x: M, y: 28, size: 8, font: F, color: mute });
          }
          function newPage() { page = doc.addPage([W, H]); y = H - M; foot(); }
          function need(h) { if (y - h < FOOT + 8) newPage(); }
          function text(s, opt) {
            var o = opt || {}, font = o.bold ? B : F, size = o.size || 10.5, width = o.width || (W - 2 * M - (o.indent || 0)), lh = size * (o.lh || 1.4);
            var lines = wrap(s, font, size, width);
            if (!o.flow) need(lines.length * lh + (o.after || 0));
            lines.forEach(function (ln) { if (o.flow) need(lh); page.drawText(ln, { x: M + (o.indent || 0), y: y - size, size: size, font: font, color: o.color || ink }); y -= lh; });
            y -= o.after || 0;
            return lines.length * lh;
          }
          function heightOf(s, size, width, bold) { return wrap(s, bold ? B : F, size, width).length * size * 1.4; }
          function heading(s) { need(60); y -= 10; text(s, { bold: true, size: 14, after: 4 }); page.drawLine({ start: { x: M, y: y }, end: { x: W - M, y: y }, thickness: 0.6, color: line }); y -= 8; }
          /* Pictures: a rounded bar, a tick, and the score dial (an arc of three quarters of a circle). */
          function bar(x, yy, w, frac, color) {
            var h = 5, f = Math.max(0, Math.min(1, frac || 0));
            page.drawLine({ start: { x: x + h / 2, y: yy }, end: { x: x + w - h / 2, y: yy }, thickness: h, color: line, lineCap: PDFLib.LineCapStyle.Round });
            if (f > 0) page.drawLine({ start: { x: x + h / 2, y: yy }, end: { x: x + h / 2 + Math.max(0.1, (w - h) * f), y: yy }, thickness: h, color: color || accent, lineCap: PDFLib.LineCapStyle.Round });
          }
          function tick(x, yy, color) { page.drawSvgPath("M0 4.5 L3.5 8 L9.5 0.5", { x: x, y: yy, borderColor: color || ok, borderWidth: 1.6, borderLineCap: PDFLib.LineCapStyle.Round }); }
          function arc(x, yTop, rad, frac, color, width) {
            var c = rad + width, a0 = 135 * Math.PI / 180, sweep = 270 * Math.max(0.001, Math.min(1, frac)), a1 = a0 + sweep * Math.PI / 180;
            var pt = function (a) { return (c + rad * Math.cos(a)).toFixed(2) + " " + (c + rad * Math.sin(a)).toFixed(2); };
            page.drawSvgPath("M" + pt(a0) + " A" + rad + " " + rad + " 0 " + (sweep > 180 ? 1 : 0) + " 1 " + pt(a1), { x: x, y: yTop, borderColor: color, borderWidth: width, borderLineCap: PDFLib.LineCapStyle.Round });
          }
          function kv(label, value) {
            var lines = wrap(value, B, 10, W - 2 * M - 190), names = wrap(label, F, 10, 178), h = Math.max(1, lines.length, names.length) * 14 + 6;
            need(h);
            names.forEach(function (ln, i) { page.drawText(ln, { x: M, y: y - 10 - i * 14, size: 10, font: F, color: mute }); });
            lines.forEach(function (ln, i) { page.drawText(ln, { x: M + 190, y: y - 10 - i * 14, size: 10, font: B, color: ink }); });
            y -= h; page.drawLine({ start: { x: M, y: y + 2 }, end: { x: W - M, y: y + 2 }, thickness: 0.4, color: line }); y -= 4;
          }
          function bullets(items) { (items || []).forEach(function (s) { need(heightOf(s, 10.5, W - 2 * M - 12) + 3); page.drawText("-", { x: M, y: y - 10.5, size: 10.5, font: F, color: ink }); text(s, { indent: 12, after: 3 }); }); }
          function row(cells, widths, opt) {
            var o = opt || {}, size = o.size || 9.5, font = o.bold ? B : F, x = M;
            var hs = cells.map(function (c, i) { return wrap(c, font, size, widths[i] - 6).length * size * 1.35; });
            var h = Math.max.apply(null, hs) + 6;
            need(h);
            cells.forEach(function (c, i) {
              var lines = wrap(c, font, size, widths[i] - 6), yy = y - size - 2;
              lines.forEach(function (ln) { var tx = i === 0 ? x : x + widths[i] - 6 - font.widthOfTextAtSize(ln, size); page.drawText(ln, { x: tx, y: yy, size: size, font: font, color: o.color || ink }); yy -= size * 1.35; });
              x += widths[i];
            });
            y -= h; page.drawLine({ start: { x: M, y: y }, end: { x: W - M, y: y }, thickness: 0.4, color: line });
          }

          /* ---- Page 1: stands alone. The score dial and the verdict first, then the reasons. ---- */
          newPage();
          page.drawRectangle({ x: 0, y: H - 6, width: W, height: 6, color: accent });
          page.drawText("SEA ESTATES", { x: M, y: y - 11, size: 11, font: B, color: accent });
          page.drawText("Location Business Report", { x: M + 86, y: y - 11, size: 11, font: F, color: mute });
          // The quick report says what it is on its first page, before anything else.
          if (a.quick) { var qt = "Quick version. Made automatically, not yet checked by a person."; page.drawText(qt, { x: W - M - B.widthOfTextAtSize(qt, 9), y: y - 11, size: 9, font: B, color: accent }); }
          y -= 26;
          text([p.barangay, p.town, p.province].filter(Boolean).join(", ") + "   (" + Number(p.lat).toFixed(5) + ", " + Number(p.lon).toFixed(5) + ")", { size: 10, color: mute, after: 14 });
          var score = Math.max(0, Math.min(100, Number(v.score) || 0)), dial = 118, top0 = y, tx = M + dial + 22;
          arc(M, y, 50, 1, line, 9); arc(M, y, 50, score / 100, accent, 9);
          var sc = clean(v.score);
          page.drawText(sc, { x: M + dial / 2 - B.widthOfTextAtSize(sc, 34) / 2, y: y - dial / 2 - 8, size: 34, font: B, color: ink });
          page.drawText("out of 100", { x: M + dial / 2 - F.widthOfTextAtSize("out of 100", 9) / 2, y: y - dial / 2 - 22, size: 9, font: F, color: mute });
          var sentence = wrap(v.sentence, B, 17, W - M - tx), sy = y - Math.max(0, (dial - 20 - sentence.length * 22 - 22) / 2);
          sentence.forEach(function (ln) { page.drawText(ln, { x: tx, y: sy - 17, size: 17, font: B, color: ink }); sy -= 22; });
          var conf = { high: ["We are very sure (high confidence)", 3], medium: ["We are fairly sure (medium confidence)", 2], low: ["We are less sure (low confidence)", 1] }[v.confidence] || ["", 0];
          if (conf[0]) {
            sy -= 8;
            page.drawRectangle({ x: tx, y: sy - 15, width: 40 + B.widthOfTextAtSize(conf[0], 9.5) + 10, height: 18, color: soft });
            [0, 1, 2].forEach(function (i) { page.drawCircle({ x: tx + 10 + i * 9, y: sy - 6, size: 3, color: i < conf[1] ? accent : undefined, borderColor: i < conf[1] ? accent : grey, borderWidth: 0.8 }); });
            page.drawText(conf[0], { x: tx + 40, y: sy - 9.5, size: 9.5, font: B, color: ink });
            sy -= 20;
          }
          y = Math.min(top0 - dial + 4, sy) - 12;
          (v.reasons || []).forEach(function (x) { need(heightOf(x.text, 11.5, W - 2 * M - 20) + 6); tick(M, y - 2.5); text(x.text, { size: 11.5, indent: 20, after: 6 }); });
          y -= 8; page.drawLine({ start: { x: M, y: y }, end: { x: W - M, y: y }, thickness: 0.6, color: line }); y -= 14;
          // The four score parts as bars, and the people rings beside them.
          var top = y, colW = (W - 2 * M) / 2 - 10;
          (v.score_parts || []).forEach(function (s) {
            page.drawText(clean((PART[s.name] || [s.name])[0]), { x: M, y: y - 9, size: 10, font: B, color: ink });
            bar(M + 92, y - 5.5, colW - 152, s.points / (s.max || 1));
            page.drawText(clean(s.points + " of " + s.max), { x: M + colW - 48, y: y - 9, size: 9.5, font: F, color: mute });
            y -= 22;
          });
          var rings = people.rings || [], r1 = rings.filter(function (x) { return x.km === 1; })[0], r3 = rings.filter(function (x) { return x.km === 3; })[0];
          if (r1 && r3) {
            var cx = W - M - colW / 2, cy = top - 70;
            page.drawCircle({ x: cx, y: cy, size: 62, color: rgb(0.99, 0.97, 0.95), borderColor: accent, borderWidth: 1, borderDashArray: [3, 4] });
            page.drawCircle({ x: cx, y: cy, size: 22, borderColor: accent, borderWidth: 1.2, color: rgb(0.97, 0.9, 0.86) });
            page.drawCircle({ x: cx, y: cy, size: 3.5, color: accent });
            var n1 = num(r1.mid), n3 = num(r3.mid);
            page.drawText(n1, { x: cx - B.widthOfTextAtSize(n1, 11) / 2, y: cy + 27, size: 11, font: B, color: ink });
            page.drawText(n3, { x: cx - B.widthOfTextAtSize(n3, 11) / 2, y: cy + 46, size: 11, font: B, color: ink });
            page.drawText("1 km", { x: cx - F.widthOfTextAtSize("1 km", 7.5) / 2, y: cy - 16, size: 7.5, font: F, color: mute });
            page.drawText("3 km", { x: cx - F.widthOfTextAtSize("3 km", 7.5) / 2, y: cy - 54, size: 7.5, font: F, color: mute });
            page.drawText("people living within 1 km and 3 km", { x: cx - F.widthOfTextAtSize("people living within 1 km and 3 km", 8.5) / 2, y: cy - 76, size: 8.5, font: F, color: mute });
          }
          y = Math.min(y, r1 && r3 ? top - 154 : y) - 8;
          if (v.confidence_why) text("Why: " + v.confidence_why, { size: 10, color: mute, after: 10 });
          (v.ideas || []).forEach(function (d) {
            var label = { go: "Good fit", test: "Try small first", not_backed: "Not a good fit here" }[d.call] || "", tone = d.call === "go" ? ok : d.call === "test" ? accent : rgb(0.64, 0.17, 0.14);
            var h = heightOf(d.why, 10.5, W - 2 * M - 14) + heightOf("What would change this: " + d.would_change, 10.5, W - 2 * M - 14) + 26;
            need(h);
            page.drawRectangle({ x: M, y: y - h + 6, width: 3, height: h - 4, color: tone });
            var nm = clean("Your idea: " + d.name);
            page.drawText(nm, { x: M + 14, y: y - 11.5, size: 11.5, font: B, color: ink });
            page.drawText(label, { x: M + 14 + B.widthOfTextAtSize(nm, 11.5) + 10, y: y - 11.5, size: 10, font: B, color: tone });
            y -= 18;
            text(d.why, { indent: 14, after: 2 }); text("What would change this: " + d.would_change, { indent: 14, color: mute, after: 10 });
          });

          /* ---- The proof ---- */
          newPage();
          var o = order || {}, g = o.goal || {}, told = Object.assign({}, o.lot || {}, o.facts || {});
          if (order && (g.mode || Object.keys(told).length)) {
            heading("What you told us");
            kv("Your question", g.mode === "idea" ? "Is my business idea good here?" : "What business fits here?");
            if (g.mode === "idea" && (g.ideas || []).length) kv("Your business idea", g.ideas.filter(Boolean).join("; "));
            if (g.about) kv("What you will sell or offer", g.about);
            if (g.experience) kv("Run this kind of business before", g.experience);
            Object.keys(LOT_LABEL).forEach(function (k) { if (told[k]) kv(LOT_LABEL[k], told[k]); });
            y -= 6;
          }
          heading("Best businesses here");
          text("Fewer here than usual, with enough spending in reach, ranks higher.", { size: 9.5, color: mute, after: 8 });
          (r.businesses || []).forEach(function (b, i) {
            var rivals = (b.rivals || []).slice(0, 8).map(function (x) { return (clean(x.name).trim() || "(name not in Latin letters)") + " " + x.km + " km" + (x.rating ? " (rated " + x.rating + ")" : ""); }).join("; ");
            var costs = (b.cost_notes || []).map(function (x) { return x.label + ": " + x.value + (x.source ? " [" + x.source + "]" : ""); }).join("; ");
            var here = Number(b.here) || 0, usual = Number(b.usual) || 0, most = Math.max(here, usual, 1), full = W - 2 * M;
            var gap = here === 0 ? "None nearby" : here < usual ? "Fewer than usual" : here > Math.max(usual, Number(b.usual_high) || 0) ? "More than usual" : "About usual";
            var h = 50 + (b.note ? heightOf(b.note, 10, full - 24) + 1 : 0) + (rivals ? heightOf("Nearest rivals: " + rivals, 9.5, full - 24) + 1 : 0) + (costs ? heightOf("Cost assumptions: " + costs, 9.5, full - 24) + 1 : 0) + 12;
            need(Math.min(h, H - M - FOOT - 20));
            page.drawCircle({ x: M + 8, y: y - 8, size: 8, color: i === 0 ? accent : soft });
            var rk = String(i + 1); page.drawText(rk, { x: M + 8 - B.widthOfTextAtSize(rk, 9) / 2, y: y - 11.2, size: 9, font: B, color: i === 0 ? rgb(1, 1, 1) : ink });
            var nm = clean(b.name); nm = nm.charAt(0).toUpperCase() + nm.slice(1);
            page.drawText(nm, { x: M + 24, y: y - 12, size: 12, font: B, color: ink });
            var side = (b.spending_month ? pesos(b.spending_month) + " a month in reach" : "") + (b.share_needed_low != null ? "   " + b.share_needed_low + "% to " + b.share_needed_high + "% needed" : "");
            if (here <= usual) tick(M + 24 + B.widthOfTextAtSize(nm, 12) + 10, y - 3);
            page.drawText(gap, { x: M + 24 + B.widthOfTextAtSize(nm, 12) + (here <= usual ? 24 : 10), y: y - 11.5, size: 9, font: B, color: here <= usual ? ok : mute });
            if (side) page.drawText(side, { x: W - M - F.widthOfTextAtSize(side, 9.5), y: y - 11.5, size: 9.5, font: F, color: ink });
            y -= 24;
            var half = (full - 24) / 2 - 8, lab1 = "Here, " + b.radius_km + " km", v1 = num(here), v2 = clean(b.usual) + (b.usual_low != null ? " (" + b.usual_low + " to " + b.usual_high + ")" : "");
            page.drawText(lab1, { x: M + 24, y: y - 9, size: 9, font: F, color: mute });
            bar(M + 24 + 58, y - 5.5, half - 58 - 22, here / most);
            page.drawText(v1, { x: M + 24 + half - 16, y: y - 9, size: 9.5, font: B, color: ink });
            var x2 = M + 24 + half + 16;
            page.drawText("Usual", { x: x2, y: y - 9, size: 9, font: F, color: mute });
            bar(x2 + 34, y - 5.5, half - 34 - 58, usual / most, grey);
            page.drawText(v2, { x: x2 + half - 52, y: y - 9, size: 9.5, font: B, color: ink });
            y -= 18;
            if (b.note) text(b.note, { size: 10, indent: 24, after: 1 });
            if (rivals) text((!b.here && (b.rivals || []).length === 1 ? "Nearest one: " : "Nearest rivals: ") + rivals, { size: 9.5, indent: 24, color: mute, after: 1 });
            if (b.kind) text("Best place for it: " + b.kind + "." + (b.searches_month != null ? " Online searches a month: " + num(b.searches_month) + (b.search_area ? " (" + b.search_area + ")" : "") + "." : ""), { size: 9.5, indent: 24, color: mute, after: 1 });
            if (costs) text("Costs we assumed: " + costs, { size: 9.5, indent: 24, color: mute, after: 1 });
            y -= 6; page.drawLine({ start: { x: M, y: y }, end: { x: W - M, y: y }, thickness: 0.4, color: line }); y -= 8;
          });

          heading("People and spending");
          var pw = [(W - 2 * M) - 300, 100, 100, 100];
          row(["Within", "Low", "Likely", "High"], pw, { bold: true, color: mute });
          rings.forEach(function (x) { row([x.km + " km", num(x.low), num(x.mid), num(x.high)], pw); });
          y -= 6;
          var rc = people.roof_check;
          if (rc) {
            need(70);
            text(num(rc.roofs) + " house roofs within 1 km", { bold: true, size: 11, after: 4 });
            var rmost = Math.max(rc.people_from_roofs, rc.people_on_map, 1);
            [["People by roofs", rc.people_from_roofs, accent], ["People on the map", rc.people_on_map, grey]].forEach(function (q) {
              page.drawText(q[0], { x: M, y: y - 9, size: 9.5, font: F, color: mute }); bar(M + 96, y - 5.5, 260, q[1] / rmost, q[2]);
              page.drawText(num(q[1]), { x: M + 366, y: y - 9, size: 9.5, font: B, color: ink }); y -= 16;
            });
            if (rc.note) text(rc.note, { size: 10, after: 8 }); else y -= 6;
          }
          if ((people.spending || []).length) {
            var spend = people.spending.slice().sort(function (m, n) { return n.km3 - m.km3; }).slice(0, 5), smost = spend[0].km3 || 1;
            need(30 + spend.length * 16);
            text("Top household spending a month, within 3 km", { bold: true, size: 11, after: 4 });
            spend.forEach(function (x) {
              var g = clean(x.group); page.drawText(g.charAt(0).toUpperCase() + g.slice(1), { x: M, y: y - 9, size: 9.5, font: F, color: mute }); bar(M + 110, y - 5.5, 290, x.km3 / smost);
              page.drawText(pesos(x.km3), { x: M + 410, y: y - 9, size: 9.5, font: B, color: ink }); y -= 16;
            });
            y -= 8;
            var sw = [(W - 2 * M) - 220, 110, 110];
            row(["Household spending a month", "Within 1 km", "Within 3 km"], sw, { bold: true, color: mute });
            people.spending.forEach(function (x) { row([x.group, pesos(x.km1), pesos(x.km3)], sw); });
          }

          heading("The location");
          var facts = [];
          if ((loc.land_cover || []).length) {
            need(26 + loc.land_cover.length * 16);
            text("Ground within 1 km", { bold: true, size: 11, after: 4 });
            loc.land_cover.slice().sort(function (m, n) { return n.pct_1km - m.pct_1km; }).forEach(function (x) {
              var g = clean(x.name); page.drawText(g.charAt(0).toUpperCase() + g.slice(1), { x: M, y: y - 9, size: 9.5, font: F, color: mute }); bar(M + 70, y - 5.5, 330, x.pct_1km / 100);
              page.drawText(x.pct_1km + "%", { x: M + 410, y: y - 9, size: 9.5, font: B, color: ink }); y -= 16;
            });
            y -= 6;
          }
          if (loc.slope_pct != null) kv("Average slope", loc.slope_pct + "%");
          if (loc.height_m != null) kv("Height above sea level", num(loc.height_m) + " m");
          if (loc.buildings_1km != null) kv("Buildings within 1 km", num(loc.buildings_1km));
          (loc.roads || []).forEach(function (x, i) { kv(i === 0 ? "Nearest road" : "Next road", x.name + ", " + num(x.m) + " m away"); });
          if ((loc.neighbours || []).length) {
            y -= 6; need(40 + loc.neighbours.length * 16);
            text("What is beside it", { bold: true, size: 11, after: 3 });
            var nw = [(W - 2 * M) - 300, 110, 80, 110];
            row(["Name", "Kind", "Distance", "Direction"], nw, { bold: true, color: mute });
            loc.neighbours.forEach(function (x) { row([x.name, x.kind || "-", num(x.m) + " m", x.side || "-"], nw); });
            y -= 6;
          }
          bullets(facts.concat(loc.notes || []));

          heading("What to do next");
          if (ch.next_step) {
            var nh = heightOf(ch.next_step, 10.5, W - 2 * M - 24) + 34;
            need(nh);
            page.drawRectangle({ x: M, y: y - nh + 6, width: W - 2 * M, height: nh - 4, color: soft });
            y -= 10; text("Your next step", { bold: true, size: 11, indent: 12, after: 3 }); text(ch.next_step, { indent: 12, width: W - 2 * M - 24, after: 14 });
          }
          if ((ch.avoid || []).length) { text("What to avoid", { bold: true, size: 11, after: 3 }); bullets(ch.avoid); y -= 4; }
          if ((ch.land_facts || []).length) { text("Facts about the land", { bold: true, size: 11, after: 3 }); bullets(ch.land_facts); y -= 4; }
          if ((ch.visit_checklist || []).length) {
            text("Site-visit checklist", { bold: true, size: 11, after: 3 });
            ch.visit_checklist.forEach(function (s) { need(heightOf(s, 10.5, W - 2 * M - 18) + 4); page.drawRectangle({ x: M, y: y - 11, width: 9, height: 9, borderColor: ink, borderWidth: 0.8 }); text(s, { indent: 18, after: 4 }); });
            y -= 4;
          }
          heading("How to read this report");
          text("The score is out of 100. It adds four parts of 25 points each.", { after: 4 });
          (v.score_parts || []).forEach(function (sp) { var m = PART[sp.name] || [sp.name, ""]; kv(m[0] + ": " + sp.points + " of " + sp.max, m[1] || "-"); });
          y -= 4;
          bullets([
            "Competitors are businesses of the same kind on the map inside the distance shown. \"Usual\" is how many of them similar places show for this many people.",
            "Spending is what the families inside that distance spend on that kind of goods in a month, from the national family spending survey.",
            "People figures come from a population map and from a count of house-size roofs. Where the two differ, the report says which one to trust.",
            "How sure we are tells you how complete the map is here. A person checks the report against Google Maps before it is sent."
          ]);
          y -= 4;
          text("Limits of this report", { bold: true, size: 11, after: 3 }); bullets(ch.limits);
          if ((a.sources || []).length) { y -= 6; text("Where the figures come from", { bold: true, size: 11, after: 3 }); a.sources.forEach(function (src) { kv(src.name, src.date ? "Release or date: " + src.date : "-"); }); }

          doc.setTitle("Location Business Report " + clean(a.order_no));
          doc.setAuthor("SEA ESTATES");
          return doc.save().then(function (bytes) { return { bytes: bytes, name: "SEA-ESTATES-location-report-" + clean(a.order_no || "sample") + ".pdf", type: "application/pdf", pages: doc.getPageCount() }; });
        });
      });
    });
  }

  function xlsx(report) {
    return U.loadScriptOnce("js/xlsx_lite.js", "ESREALTY_XLSX").then(function (X) {
      var r = report, v = r.verdict || {}, a = r.about || {}, p = r.place || {}, loc = r.location || {}, ch = r.checks || {}, people = r.people || {};
      var sheets = [
        { name: "Summary", headers: ["Item", "Value"], rows: [["Report", a.order_no], ["Version", a.quick ? "Quick version, not yet checked by a person" : a.version || 1], ["Made", a.made_on], ["Map release", a.map_release], ["Place", [p.barangay, p.town, p.province].filter(Boolean).join(", ")], ["Latitude", p.lat], ["Longitude", p.lon], ["Verdict", v.sentence], ["Score", v.score], ["Confidence", v.confidence], ["Why", v.confidence_why]]
            .concat((v.reasons || []).map(function (x, i) { return ["Reason " + (i + 1), x.text]; })).concat((v.score_parts || []).map(function (s) { return ["Score: " + s.name, s.points + " of " + s.max]; }))
            .concat((v.ideas || []).map(function (d) { return ["Idea: " + d.name, d.call + ". " + d.why]; })) },
        { name: "Businesses", headers: ["Rank", "Business", "Kind", "Radius km", "On the map", "Usual", "Usual low", "Usual high", "Spending in reach a month", "Share needed low %", "Share needed high %", "Searches a month", "Note"],
          rows: (r.businesses || []).map(function (b, i) { return [i + 1, b.name, b.kind || "", b.radius_km, b.here, b.usual, b.usual_low == null ? "" : b.usual_low, b.usual_high == null ? "" : b.usual_high, b.spending_month || "", b.share_needed_low == null ? "" : b.share_needed_low, b.share_needed_high == null ? "" : b.share_needed_high, b.searches_month == null ? "" : b.searches_month, b.note || ""]; }) },
        { name: "Rivals", headers: ["Business", "Rival", "Km", "Rating", "Reviews"], rows: [].concat.apply([], (r.businesses || []).map(function (b) { return (b.rivals || []).map(function (x) { return [b.name, x.name, x.km, x.rating == null ? "" : x.rating, x.reviews == null ? "" : x.reviews]; }); })) },
        { name: "People", headers: ["Within km", "Low", "Likely", "High"], rows: (people.rings || []).map(function (x) { return [x.km, x.low, x.mid, x.high]; }) },
        { name: "Spending", headers: ["Group", "Within 1 km a month", "Within 3 km a month"], rows: (people.spending || []).map(function (x) { return [x.group, x.km1, x.km3]; }) },
        { name: "Location", headers: ["Item", "Value"], rows: (loc.land_cover || []).map(function (x) { return ["Ground within 1 km: " + x.name, x.pct_1km + "%"]; }).concat([["Average slope %", loc.slope_pct == null ? "" : loc.slope_pct], ["Height m", loc.height_m == null ? "" : loc.height_m], ["Buildings within 1 km", loc.buildings_1km == null ? "" : loc.buildings_1km]]).concat((loc.roads || []).map(function (x) { return ["Road: " + x.name, x.m + " m"]; })).concat((loc.neighbours || []).map(function (x) { return ["Beside: " + x.name, x.m + " m " + (x.side || "")]; })) },
        { name: "Checks", headers: ["Kind", "Line"], rows: (ch.avoid || []).map(function (s) { return ["Avoid", s]; }).concat((ch.land_facts || []).map(function (s) { return ["Land fact", s]; })).concat((ch.visit_checklist || []).map(function (s) { return ["Site visit", s]; })).concat((ch.limits || []).map(function (s) { return ["Limit", s]; })).concat([["Next step", ch.next_step || ""]]) }
      ];
      return { bytes: X.build(sheets), name: "SEA-ESTATES-location-report-" + String(a.order_no || "sample") + ".xlsx", type: X.MIME };
    });
  }

  window.ESREALTY_LR_PDF = { pdf: pdf, xlsx: xlsx, clean: clean };
})();
