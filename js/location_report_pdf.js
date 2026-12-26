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

  function pdf(report, link) {
    return Promise.all([window.ESREALTY_PDF_LIB.ensure(), U.loadScriptOnce("vendor/qrcode/qrcode.min.js?v=1", "qrcode")]).then(function (libs) {
      var PDFLib = window.PDFLib, qrcode = libs[1];
      if (!PDFLib) throw new Error("The PDF tool did not load. Check your connection and try again.");
      return PDFLib.PDFDocument.create().then(function (doc) {
        var rgb = PDFLib.rgb, ink = rgb(0.08, 0.07, 0.06), mute = rgb(0.42, 0.38, 0.35), line = rgb(0.85, 0.82, 0.79), accent = rgb(0.71, 0.32, 0.12);
        return Promise.all([doc.embedFont(PDFLib.StandardFonts.Helvetica), doc.embedFont(PDFLib.StandardFonts.HelveticaBold)]).then(function (fonts) {
          var F = fonts[0], B = fonts[1];
          var r = report, v = r.verdict || {}, a = r.about || {}, p = r.place || {}, loc = r.location || {}, ch = r.checks || {}, people = r.people || {};
          var page, y;
          var qr = qrcode(0, "M"); qr.addData(String(link)); qr.make();
          var footText = "Report " + clean(a.order_no) + "  |  version " + clean(a.version || 1) + "  |  made " + clean(a.made_on) + "  |  map release " + clean(a.map_release);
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

          /* ---- Page 1: stands alone ---- */
          newPage();
          page.drawText("SEA ESTATES", { x: M, y: y - 11, size: 11, font: B, color: accent });
          page.drawText("Location Business Report", { x: M + 86, y: y - 11, size: 11, font: F, color: mute });
          y -= 26;
          text([p.barangay, p.town, p.province].filter(Boolean).join(", ") + "   (" + Number(p.lat).toFixed(5) + ", " + Number(p.lon).toFixed(5) + ")", { size: 10, color: mute, after: 8 });
          text(v.sentence, { bold: true, size: 19, lh: 1.25, after: 12 });
          (v.reasons || []).forEach(function (x, i) { need(heightOf(x.text, 11.5, W - 2 * M - 18) + 5); page.drawText((i + 1) + ".", { x: M, y: y - 11.5, size: 11.5, font: B, color: accent }); text(x.text, { size: 11.5, indent: 18, after: 5 }); });
          y -= 8;
          // Score and the rings, side by side.
          var top = y, colW = (W - 2 * M) / 2 - 10;
          page.drawText(clean(v.score), { x: M, y: y - 34, size: 36, font: B, color: ink });
          page.drawText("out of 100", { x: M + B.widthOfTextAtSize(clean(v.score), 36) + 8, y: y - 30, size: 10, font: F, color: mute });
          y -= 50;
          (v.score_parts || []).forEach(function (s) {
            page.drawText(clean(s.name), { x: M, y: y - 9, size: 9.5, font: F, color: ink });
            page.drawRectangle({ x: M + 92, y: y - 9, width: colW - 150, height: 6, color: line });
            page.drawRectangle({ x: M + 92, y: y - 9, width: (colW - 150) * Math.max(0, Math.min(1, s.points / (s.max || 1))), height: 6, color: accent });
            page.drawText(clean(s.points + " of " + s.max), { x: M + colW - 50, y: y - 9, size: 9.5, font: F, color: mute });
            y -= 17;
          });
          var rings = people.rings || [], r1 = rings.filter(function (x) { return x.km === 1; })[0], r3 = rings.filter(function (x) { return x.km === 3; })[0];
          if (r1 && r3) {
            var cx = W - M - colW / 2, cy = top - 84;
            page.drawCircle({ x: cx, y: cy, size: 62, borderColor: accent, borderWidth: 1, borderDashArray: [3, 4] });
            page.drawCircle({ x: cx, y: cy, size: 22, borderColor: accent, borderWidth: 1.2, color: rgb(0.97, 0.9, 0.86) });
            page.drawCircle({ x: cx, y: cy, size: 3.5, color: accent });
            var n1 = num(r1.mid), n3 = num(r3.mid);
            page.drawText(n1, { x: cx - B.widthOfTextAtSize(n1, 11) / 2, y: cy + 27, size: 11, font: B, color: ink });
            page.drawText(n3, { x: cx - B.widthOfTextAtSize(n3, 11) / 2, y: cy + 67, size: 11, font: B, color: ink });
            page.drawText("people within 1 km and 3 km", { x: cx - F.widthOfTextAtSize("people within 1 km and 3 km", 8.5) / 2, y: cy - 76, size: 8.5, font: F, color: mute });
          }
          y = Math.min(y, top - 168) - 6;
          var conf = { high: "High confidence.", medium: "Medium confidence.", low: "Low confidence." }[v.confidence] || "";
          text(conf + " " + (v.confidence_why || ""), { size: 10.5, after: 8 });
          (v.ideas || []).forEach(function (d) {
            var label = { go: "Go", test: "Test first", not_backed: "Not backed" }[d.call] || "";
            need(heightOf(d.why, 10.5, W - 2 * M) + heightOf("What would change this: " + d.would_change, 10.5, W - 2 * M) + 24);
            text("Your idea: " + d.name + " - " + label, { bold: true, size: 11.5, after: 2 }); text(d.why, { after: 2 }); text("What would change this: " + d.would_change, { color: mute, after: 8 });
          });

          /* ---- The proof ---- */
          newPage();
          heading("The businesses this spot backs, best first");
          // The share column appears only when the report holds a share for at least one business.
          var shares = (r.businesses || []).some(function (b) { return b.share_needed_low != null; });
          var bw = shares ? [150, 62, 70, 92, W - 2 * M - 374] : [W - 2 * M - 290, 80, 90, 120];
          row(["Business", "On the map", "Usual", "Spending in reach"].concat(shares ? ["Share needed"] : []), bw, { bold: true, color: mute });
          (r.businesses || []).forEach(function (b, i) {
            row([(i + 1) + ". " + b.name + " (" + b.radius_km + " km)", num(b.here), String(b.usual) + (b.usual_low != null ? " (" + b.usual_low + "-" + b.usual_high + ")" : ""), b.spending_month ? pesos(b.spending_month) + " a month" : "-"].concat(shares ? [b.share_needed_low != null ? b.share_needed_low + "% to " + b.share_needed_high + "%" : "-"] : []), bw);
          });
          y -= 8;
          (r.businesses || []).forEach(function (b, i) {
            var rivals = (b.rivals || []).slice(0, 8).map(function (x) { return x.name + " " + x.km + " km" + (x.rating ? " (rated " + x.rating + ")" : ""); }).join("; ");
            var costs = (b.cost_notes || []).map(function (x) { return x.label + ": " + x.value + (x.source ? " [" + x.source + "]" : ""); }).join("; ");
            if (!b.note && !rivals && !costs) return;
            var h = 16 + (b.note ? heightOf(b.note, 10, W - 2 * M) : 0) + (rivals ? heightOf("Nearest rivals: " + rivals, 9.5, W - 2 * M) : 0) + (costs ? heightOf("Cost assumptions: " + costs, 9.5, W - 2 * M) : 0) + 10;
            need(Math.min(h, H - M - FOOT - 20));
            text((i + 1) + ". " + b.name, { bold: true, size: 11, after: 1 });
            if (b.note) text(b.note, { size: 10, after: 1 });
            if (rivals) text((!b.here && (b.rivals || []).length === 1 ? "Nearest one: " : "Nearest rivals: ") + rivals, { size: 9.5, color: mute, after: 1 });
            if (costs) text("Cost assumptions: " + costs, { size: 9.5, color: mute, after: 1 });
            y -= 6;
          });

          heading("People and spending");
          var pw = [(W - 2 * M) - 300, 100, 100, 100];
          row(["Within", "Low", "Likely", "High"], pw, { bold: true, color: mute });
          rings.forEach(function (x) { row([x.km + " km", num(x.low), num(x.mid), num(x.high)], pw); });
          y -= 6;
          var rc = people.roof_check;
          if (rc) text(num(rc.roofs) + " house-size roofs stand within 1 km, which is about " + num(rc.people_from_roofs) + " people. The population map shows " + num(rc.people_on_map) + ". " + (rc.note || ""), { after: 6 });
          if ((people.spending || []).length) {
            var sw = [(W - 2 * M) - 220, 110, 110];
            row(["Household spending a month", "Within 1 km", "Within 3 km"], sw, { bold: true, color: mute });
            people.spending.forEach(function (x) { row([x.group, pesos(x.km1), pesos(x.km3)], sw); });
          }

          heading("The location");
          var facts = [];
          if ((loc.land_cover || []).length) facts.push("Ground within 1 km: " + loc.land_cover.map(function (x) { return x.name + " " + x.pct_1km + "%"; }).join(", ") + ".");
          if (loc.slope_pct != null) facts.push("Average slope " + loc.slope_pct + "%" + (loc.height_m != null ? ", " + loc.height_m + " m above sea level." : "."));
          if (loc.buildings_1km != null) facts.push(num(loc.buildings_1km) + " buildings within 1 km.");
          if ((loc.roads || []).length) facts.push("Nearest roads: " + loc.roads.map(function (x) { return x.name + " " + num(x.m) + " m"; }).join(", ") + ".");
          if ((loc.neighbours || []).length) facts.push("Beside it: " + loc.neighbours.map(function (x) { return x.name + " " + num(x.m) + " m " + (x.side || ""); }).join("; ") + ".");
          bullets(facts.concat(loc.notes || []));

          heading("What to do next");
          if ((ch.avoid || []).length) { text("What to avoid", { bold: true, size: 11, after: 3 }); bullets(ch.avoid); y -= 4; }
          if ((ch.land_facts || []).length) { text("Facts about the land", { bold: true, size: 11, after: 3 }); bullets(ch.land_facts); y -= 4; }
          if ((ch.visit_checklist || []).length) {
            text("Site-visit checklist", { bold: true, size: 11, after: 3 });
            ch.visit_checklist.forEach(function (s) { need(heightOf(s, 10.5, W - 2 * M - 18) + 4); page.drawRectangle({ x: M, y: y - 11, width: 9, height: 9, borderColor: ink, borderWidth: 0.8 }); text(s, { indent: 18, after: 4 }); });
            y -= 4;
          }
          if (ch.next_step) { text("Next step", { bold: true, size: 11, after: 3 }); text(ch.next_step, { after: 6 }); }
          text("Limits of this report", { bold: true, size: 11, after: 3 }); bullets(ch.limits);
          if ((a.sources || []).length) { y -= 4; text("Sources: " + a.sources.map(function (s) { return s.name + (s.date ? " (" + s.date + ")" : ""); }).join("; ") + ".", { size: 9, color: mute }); }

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
        { name: "Summary", headers: ["Item", "Value"], rows: [["Report", a.order_no], ["Version", a.version || 1], ["Made", a.made_on], ["Map release", a.map_release], ["Place", [p.barangay, p.town, p.province].filter(Boolean).join(", ")], ["Latitude", p.lat], ["Longitude", p.lon], ["Verdict", v.sentence], ["Score", v.score], ["Confidence", v.confidence], ["Why", v.confidence_why]]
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
