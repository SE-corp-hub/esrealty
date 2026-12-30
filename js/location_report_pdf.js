/* Paid Location Business Report: the PDF and the spreadsheet, made on the customer's own phone
 * from the same report record the web page shows (js/location_report.js loads this file when a
 * download is asked for). pdf-lib, the QR tool and the spreadsheet writer are the site's own
 * vendored copies; nothing is sent anywhere.
 *
 * The pictures (satellite photo, close-up plan, people map, access map, competitor maps, the money line) are drawn
 * from the same record and the same helpers as the web page (js/location_scene.js). What the customer
 * typed in the calculator, counted at the roadside or photographed is read from their own phone.
 *
 * PDF rules: page 1 stands alone as one picture (the spot, the score, the verdict and a panel for each
 * question, the same panels as the web page, from js/location_info.js); page 2 answers the eleven questions
 * in words and says why the score came out so; every section heading states its finding, in the same words as the web page
 * (js/location_idea.js); a table is kept on one page when it can fit, and repeats its heading row
 * when it cannot; what the customer told us, how to read the figures, the limits and the sources
 * come last; every page foot carries the report number, date, map release and a QR code that opens
 * the live report; black text on white so it prints clearly. */
(function () {
  "use strict";
  var U = window.ESREALTY_UTIL;
  var W = 595.28, H = 841.89, M = 48, FOOT = 78;

  // The standard PDF fonts hold Western characters only.
  function clean(v) {
    return String(v == null ? "" : v).replace(/\u20b1/g, "P").replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2012-\u2015\u2212]/g, "-").replace(/\u2026/g, "...").replace(/\u00a0/g, " ").replace(/[^\x20-\x7e\u00a1-\u00ff]/g, "");
  }
  function num(n) { return new Intl.NumberFormat("en-PH", { maximumFractionDigits: 0 }).format(Math.round(Number(n) || 0)); }
  function pesos(n) { n = Number(n) || 0; return "P" + (n >= 1e6 ? (Math.round(n / 1e5) / 10) + "M" : num(n)); }
  /* Pesos in millions, for a table column whose heading carries the unit. */
  function mil(n) { n = (Number(n) || 0) / 1e6; return n > 0 && n < 0.05 ? "under 0.1" : n.toFixed(1).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function tidy(v) { var t = clean(v).replace(/\s*\/\s*/g, " or ").replace(/\s*\+\s*/g, " and "); return t.charAt(0).toUpperCase() + t.slice(1); }
  function wrap(text, font, size, width) {
    var out = [], line = "";
    clean(text).split(/\s+/).forEach(function (word) {
      var next = line ? line + " " + word : word;
      if (font.widthOfTextAtSize(next, size) <= width || !line) line = next; else { out.push(line); line = word; }
    });
    if (line) out.push(line);
    return out;
  }

  /* The satellite photo and the customer's own photos, ready to draw. One that cannot be read is left out. */
  function pictures(doc, report) {
    var S = window.ESREALTY_LR_SCENE, ph = S && S.photoOf(report), own = S ? S.photosOf((report.about || {}).order_no || "sample") : [];
    var jpg = function (d) { return doc.embedJpg(d).catch(function () { return null; }); };
    return Promise.all([ph ? jpg(ph.data) : null].concat(own.map(function (p) { return jpg(p.data); }))).then(function (x) { return { photo: x[0], own: x.slice(1).filter(Boolean) }; });
  }
  var SIDE = { N: "north", NE: "north-east", E: "east", SE: "south-east", S: "south", SW: "south-west", W: "west", NW: "north-west" };
  function day(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || "")); return m ? Number(m[3]) + " " + "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ")[m[2] - 1] + " " + m[1] : ""; }

  /* `order` is optional: when given, the PDF also lists what the customer told us. */
  var LOT_LABEL = { tenure: "Whose place it is", use_now: "There now", work: "Building work", rent: "Monthly rent", lease: "Years of the lease", price: "Asking price", floor_area: "Floor space", floor: "Exact floor size", level: "Which floor", old: "To tear down", area: "Lot size", sqm: "Exact lot size", frontage: "Frontage (m)", road: "Road in front", position: "Where the lot sits", ground: "The ground", utilities: "Already at the lot", land_class: "Land class on the tax declaration", budget: "Budget to start", beside: "Beside the lot", costs: "Expected monthly costs", staff: "Staff", hours: "Opening hours", other: "Other notes" };
  var PART = { People: ["People nearby", "How many people live close to the spot."], Gap: ["Few competitors", "How few businesses of this kind are already nearby."], Access: ["Easy to reach", "How easy the spot is to reach by road."], Data: ["How sure we are", "How complete the map and the figures are for this area."] };
  /* An answer about the place in the words of the form: "I own it", "Empty land", "40 sqm". */
  function asSaid(lot, k) {
    var A = window.ESREALTY_LR_PLACE, D = window.ESREALTY_LR_LAND, z;
    if (A && k === "work") return A.labels({ use_now: lot.use_now, work: lot.work })[1] || lot.work;
    if (A && (k === "tenure" || k === "use_now")) { var one = {}; one[k] = lot[k]; return A.labels(one)[0] || lot[k]; }
    if (D && /^(floor|old|sqm)$/.test(k) && (z = D.readSize(lot[k]))) return D.say(z);
    return lot[k];
  }

  function pdf(report, link, order) {
    return Promise.all([window.ESREALTY_PDF_LIB.ensure(), U.loadScriptOnce("vendor/qrcode/qrcode.min.js?v=1", "qrcode")]).then(function (libs) {
      var PDFLib = window.PDFLib, qrcode = libs[1];
      if (!PDFLib) throw new Error("The PDF tool did not load. Check your connection and try again.");
      /* The report is laid out once at normal spacing. When its last page would hold only a few
       * lines, it is laid out again a little tighter (table rows, fact rows and lists only), and the
       * tighter one is kept only if it saves that page. */
      function build(tight) { return PDFLib.PDFDocument.create().then(function (doc) {
        var rgb = PDFLib.rgb, ink = rgb(0.08, 0.07, 0.06), mute = rgb(0.42, 0.38, 0.35), line = rgb(0.85, 0.82, 0.79), accent = rgb(0.71, 0.32, 0.12), ok = rgb(0.12, 0.42, 0.27), soft = rgb(0.98, 0.93, 0.9), bad = rgb(0.64, 0.17, 0.14), grey = rgb(0.64, 0.6, 0.57);
        return Promise.all([doc.embedFont(PDFLib.StandardFonts.Helvetica), doc.embedFont(PDFLib.StandardFonts.HelveticaBold), pictures(doc, report)]).then(function (fonts) {
          var F = fonts[0], B = fonts[1], pics = fonts[2];
          var r = report, v = r.verdict || {}, a = r.about || {}, p = r.place || {}, loc = r.location || {}, ch = r.checks || {}, people = r.people || {};
          // Names and section findings: the same ones the web page shows.
          var I = window.ESREALTY_LR_IDEA || null;
          var full = W - 2 * M;
          var nice = function (n) { return I ? I.title(n) : tidy(n); }, groupName = function (g) { return I ? I.group(g) : tidy(g); };
          var Hd = I ? I.heads(r) : { biz: "Businesses checked at this spot", people: "People and spending nearby", place: "The land around the spot", next: "What to do next" };
          var S = window.ESREALTY_LR_SCENE || null, SH = window.ESREALTY_LR_SHOPS || null, C = window.ESREALTY_LR_MONEY || null, Y = window.ESREALTY_LR_WAY || null, reach = function (km) { return Y ? Y.reach(km) : km + " km"; }, maps = S && S.mapsOf(r), no = a.order_no || "sample", lot = (order || {}).lot || {}, my = S ? S.mine(no) : {};
          var where = clean([p.barangay, p.town, p.province].filter(function (x, i, all) { return x && all.indexOf(x) === i; }).join(", "));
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
          function newPage() {
            page = doc.addPage([W, H]); y = H - M; foot();
            if (doc.getPageCount() === 1) return;
            // Every page after the first says whose report it is, in one quiet line.
            page.drawText("SEA ESTATES", { x: M, y: H - 36, size: 8.5, font: B, color: accent });
            page.drawText("Location Business Report", { x: M + B.widthOfTextAtSize("SEA ESTATES", 8.5) + 6, y: H - 36, size: 8.5, font: F, color: mute });
            page.drawText(where, { x: W - M - F.widthOfTextAtSize(where, 8.5), y: H - 36, size: 8.5, font: F, color: mute });
            page.drawLine({ start: { x: M, y: H - 44 }, end: { x: W - M, y: H - 44 }, thickness: 0.6, color: line });
            y = H - 62;
          }
          var TOP = H - 62, BODY = TOP - FOOT - 8;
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
          /* A section: a short accent mark, then the finding as its headline. `min` is the room its
           * first exhibit needs, so a headline never sits alone at the foot of a page. */
          function section(s, min) {
            if (y < TOP - 4) y -= tight ? 12 : 18;
            need((min || 120) + 40 + (wrap(s, B, 15, W - 2 * M).length - 1) * 18.75);
            page.drawRectangle({ x: M, y: y - 3, width: 26, height: 3, color: accent }); y -= 12;
            text(s, { bold: true, size: 15, lh: 1.25, after: 8 });
          }
          function sub(s, with_) { need(40 + (with_ && with_ <= 170 ? with_ - 16 : 0)); y -= 4; text(s, { bold: true, size: 11, after: 4 }); }
          function note(s) { text(s, { size: 8.5, color: mute, after: 6 }); }
          /* A table: items in rows, measures in columns, the unit in the heading, numbers to the right.
           * A cell is text, { text, bold, color }, { bar: 0..1 } or { sig: 0, 1, 2 or null }. `top` tints the row the report is about. */
          function table(cols, rows, opt, onlyIfItFits) {
            var o = opt || {}, size = o.size || 9.5, lh = size * 1.35, hs = 8.5, hl = hs * 1.3;
            var lines = function (c, col) { return c && typeof c === "object" && (c.bar != null || c.sig !== undefined) ? [""] : wrap(c && typeof c === "object" ? c.text : c, (col.bold || (c && c.bold)) ? B : F, size, col.w - 8); };
            var headH = Math.max.apply(null, cols.map(function (c) { return wrap(c.label, B, hs, c.w - 8).length; })) * hl + 8;
            var pad = o.pad != null ? o.pad : tight || o.close ? 5 : 8;
            var rowH = function (row) { return Math.max.apply(null, row.map(function (c, i) { return lines(c, cols[i]).length; })) * lh + pad; };
            var total = headH + rows.reduce(function (sum, row) { return sum + rowH(row); }, 0) + (o.caption ? heightOf(o.caption, 8.5, W - 2 * M) * 0.9 + 12 : 8);
            function head() {
              var x = M;
              cols.forEach(function (c) {
                var ls = wrap(c.label, B, hs, c.w - 8), yy = y - headH + 6 + (ls.length - 1) * hl;
                ls.forEach(function (ln) { page.drawText(ln, { x: c.align === "r" ? x + c.w - 4 - B.widthOfTextAtSize(ln, hs) : x + 4, y: yy, size: hs, font: B, color: mute }); yy -= hl; });
                x += c.w;
              });
              y -= headH; page.drawLine({ start: { x: M, y: y }, end: { x: W - M, y: y }, thickness: 0.9, color: ink });
            }
            // The title travels with its table: it never sits alone at the foot of a page.
            if (o.title) total += 26;
            if (onlyIfItFits === "height") return total;
            if (onlyIfItFits && y - total < FOOT + 8) return 0;
            need(total <= BODY && !(o.flow && y - total * 0.35 > FOOT + 8) ? total : headH + 80 + (o.title ? 26 : 0));
            if (o.title) sub(o.title);
            head();
            rows.forEach(function (row, ri) {
              var h = rowH(row), x = M;
              // The last row never goes to a new page alone: the one before it goes along.
              var pair = ri && ri === rows.length - 2 ? rowH(rows[ri + 1]) : 0;
              if (y - h - pair < FOOT + 8) { newPage(); head(); }
              if (o.top === ri) page.drawRectangle({ x: M, y: y - h, width: W - 2 * M, height: h, color: soft });
              row.forEach(function (c, i) {
                var col = cols[i], obj = c && typeof c === "object";
                if (obj && c.bar != null) { if (c.bar) bar(x + 6, y - h / 2, col.w - 12, c.bar, c.color, c.from); }
                else if (obj && c.sig !== undefined) signal(x + 4, y - h / 2 - 5, c.sig, size);
                else {
                  var font = (col.bold || (obj && c.bold)) ? B : F, yy = y - pad / 2 - size + 1;
                  lines(c, col).forEach(function (ln) { page.drawText(ln, { x: col.align === "r" ? x + col.w - 4 - font.widthOfTextAtSize(ln, size) : x + 4, y: yy, size: size, font: font, color: (obj && c.color) || ink }); yy -= lh; });
                }
                x += col.w;
              });
              y -= h; page.drawLine({ start: { x: M, y: y }, end: { x: W - M, y: y }, thickness: 0.4, color: line });
            });
            if (o.caption) { y -= 5; note(o.caption); } else y -= 8;
            return total;
          }
          /* A headline and its table: the headline asks for the height the table really has. */
          function sectionTable(s, cols, rows, opt) { section(s, Math.min(BODY - 60, table(cols, rows, opt, "height"))); table(cols, rows, opt); }
          /* Pictures: a rounded bar, a tick, and the score dial (an arc of three quarters of a circle). */
          function bar(x, yy, w, frac, color, from) {
            var h = 5, f = Math.max(0, Math.min(1, frac || 0)), a = Math.max(0, Math.min(f, from || 0));
            page.drawLine({ start: { x: x + h / 2, y: yy }, end: { x: x + w - h / 2, y: yy }, thickness: h, color: line, lineCap: PDFLib.LineCapStyle.Round });
            if (f > 0) page.drawLine({ start: { x: x + h / 2 + (w - h) * a, y: yy }, end: { x: x + h / 2 + Math.max(0.1, (w - h) * f), y: yy }, thickness: h, color: color || accent, lineCap: PDFLib.LineCapStyle.Round });
          }
          /* Three rising bars and their word: how strong a sign of demand is. */
          function signal(x, yy, level, size) {
            var color = level == null ? mute : [bad, accent, ok][level], t = level == null ? "No figure" : window.ESREALTY_LR_DEMAND.WORD[level];
            [0, 1, 2].forEach(function (k) { page.drawRectangle({ x: x + k * 5, y: yy, width: 3.6, height: 4 + k * 3.2, color: level != null && k <= level ? color : line }); });
            page.drawText(t, { x: x + 19, y: yy + 1, size: size, font: level == null ? F : B, color: color });
          }
          function tick(x, yy, color) { page.drawSvgPath("M0 4.5 L3.5 8 L9.5 0.5", { x: x, y: yy, borderColor: color || ok, borderWidth: 1.6, borderLineCap: PDFLib.LineCapStyle.Round }); }
          function arc(x, yTop, rad, frac, color, width) {
            var c = rad + width, a0 = 135 * Math.PI / 180, sweep = 270 * Math.max(0.001, Math.min(1, frac)), a1 = a0 + sweep * Math.PI / 180;
            var pt = function (a) { return (c + rad * Math.cos(a)).toFixed(2) + " " + (c + rad * Math.sin(a)).toFixed(2); };
            page.drawSvgPath("M" + pt(a0) + " A" + rad + " " + rad + " 0 " + (sweep > 180 ? 1 : 0) + " 1 " + pt(a1), { x: x, y: yTop, borderColor: color, borderWidth: width, borderLineCap: PDFLib.LineCapStyle.Round });
          }
          /* A map or photo in a frame: `half` metres from the spot to each side edge, x to the right and y down. */
          function picture(x, yTop, w, h, o) {
            var k = w / (2 * o.half), cx = x + w / 2, cy = yTop - h / 2, at = function (px, py) { return [cx + px * k, cy - py * k]; }, L = PDFLib;
            page.pushOperators(L.pushGraphicsState(), L.rectangle(x, yTop - h, w, h), L.clip(), L.endPath());
            page.drawRectangle({ x: x, y: yTop - h, width: w, height: h, color: rgb(0.985, 0.975, 0.96) });
            if (o.photo) { var side = 2 * o.photoHalf * k; page.drawImage(o.photo, { x: cx - side / 2, y: cy - side / 2, width: side, height: side }); }
            (o.cells || []).forEach(function (c) { var q = at(c.x, c.y + c.h); page.drawRectangle({ x: q[0], y: q[1], width: c.w * k, height: c.h * k, color: accent, opacity: 0.08 + 0.09 * c.v }); });
            var m = o.map || {}, path = function (d, opt) { d = S.safe(d); if (d) page.drawSvgPath(d, Object.assign({ x: cx, y: cy, scale: k }, opt)); };
            var stroke = function (d, pt, color) { path(d, { borderColor: color, borderWidth: pt / k, borderLineCap: L.LineCapStyle.Round }); };
            path(m.water, { color: rgb(0.83, 0.9, 0.93) }); stroke(m.stream, 0.7, rgb(0.72, 0.84, 0.89)); path(m.roofs, { color: rgb(0.86, 0.8, 0.75) }); stroke(m.walk, 5, rgb(0.98, 0.89, 0.82));
            if (m.track && !o.lean) path(m.track, { borderColor: rgb(0.7, 0.64, 0.58), borderWidth: 0.6 / k, borderDashArray: [2.5 / k, 2.5 / k] });
            if (!o.lean) stroke(m.small, 0.45, rgb(0.82, 0.79, 0.76)); stroke(m.mid, 0.9, rgb(0.66, 0.62, 0.59)); stroke(m.main, 1.7, rgb(0.42, 0.38, 0.35)); stroke(m.way, 3, accent);
            if (o.gap) { var g = at(o.gap.x, o.gap.y), gt = "No road, " + S.dist(o.gap.m), gw = B.widthOfTextAtSize(gt, 7.5), gx = (cx + g[0]) / 2, gy = (cy + g[1]) / 2; page.drawLine({ start: { x: cx, y: cy }, end: { x: g[0], y: g[1] }, thickness: 1.8, color: bad, dashArray: [3, 3] }); page.drawRectangle({ x: gx - gw / 2 - 3, y: gy - 5, width: gw + 6, height: 11, color: rgb(1, 1, 1), opacity: 0.92 }); page.drawText(gt, { x: gx - gw / 2, y: gy - 2.5, size: 7.5, font: B, color: bad }); }
            (o.rings || []).forEach(function (q) { page.drawCircle({ x: cx, y: cy, size: q[0] * k, borderColor: o.photo ? rgb(1, 1, 1) : accent, borderWidth: 1, borderDashArray: [3, 3] }); });
            (o.labels || []).forEach(function (l) { var q = at(l.x, l.y), t = clean(l.t), tw = F.widthOfTextAtSize(t, 7); page.drawRectangle({ x: q[0] - tw / 2 - 1.5, y: q[1] - 3.5, width: tw + 3, height: 8, color: rgb(1, 1, 1), opacity: 0.75 }); page.drawText(t, { x: q[0] - tw / 2, y: q[1] - 2, size: 7, font: F, color: mute }); });
            (o.rings || []).forEach(function (q) { if (q[0] * k > h / 2 - 5) return; var tw = B.widthOfTextAtSize(q[1], 7); page.drawRectangle({ x: cx - tw / 2 - 3, y: cy + q[0] * k - 4.5, width: tw + 6, height: 9, color: rgb(1, 1, 1) }); page.drawText(q[1], { x: cx - tw / 2, y: cy + q[0] * k - 2.5, size: 7, font: B, color: ink }); });
            (o.others || []).forEach(function (q) { var z = at(q.x, q.y); page.drawCircle({ x: z[0], y: z[1], size: 2, color: mute, borderColor: rgb(1, 1, 1), borderWidth: 0.6 }); });
            (o.pins || []).slice().reverse().forEach(function (q) { var z = at(q.x, q.y), t = String(q.n); page.drawCircle({ x: z[0], y: z[1], size: 5.4, color: q.same ? bad : ink, borderColor: rgb(1, 1, 1), borderWidth: 0.8 }); page.drawText(t, { x: z[0] - B.widthOfTextAtSize(t, 6.5) / 2, y: z[1] - 2.3, size: 6.5, font: B, color: rgb(1, 1, 1) }); });
            page.drawCircle({ x: cx, y: cy, size: 5, color: accent, borderColor: rgb(1, 1, 1), borderWidth: 1.6 });
            page.pushOperators(L.popGraphicsState());
            page.drawRectangle({ x: x, y: yTop - h, width: w, height: h, borderColor: line, borderWidth: 0.7 });
          }
          /* Lines of text at a fixed place, for captions beside or under a picture. Answers the height used. */
          function textAt(s, x, yTop, width, o) {
            o = o || {}; var size = o.size || 8.5, font = o.bold ? B : F, ls = wrap(s, font, size, width);
            ls.forEach(function (ln, i) { page.drawText(ln, { x: x, y: yTop - size - i * size * 1.35, size: size, font: font, color: o.color || ink }); });
            return ls.length * size * 1.35;
          }
          /* Boxes in a row, each with one large figure and what it means. */
          function boxes(list) {
            var gapW = 10, w = (W - 2 * M - gapW * (list.length - 1)) / list.length, tall = Math.max.apply(null, list.map(function (b) { return (b.top ? 14 : 0) + 24 + b.lines.reduce(function (sum, t) { return sum + wrap(t, F, 9, w - 20).length * 12.2; }, 0) + 16; }));
            need(tall + 8);
            list.forEach(function (b, i) {
              var x = M + i * (w + gapW), yy = y - 10;
              page.drawRectangle({ x: x, y: y - tall, width: w, height: tall, color: b.key ? soft : rgb(1, 1, 1), borderColor: b.key ? accent : line, borderWidth: 0.8 });
              if (b.top) yy -= textAt(b.top, x + 10, yy, w - 20, { size: 9.5, bold: true }) + 2;
              var fs = 17; while (fs > 10 && B.widthOfTextAtSize(clean(b.big), fs) > w - 20) fs--;
              page.drawText(clean(b.big), { x: x + 10, y: yy - 15, size: fs, font: B, color: b.color || ink }); yy -= 22;
              b.lines.forEach(function (t) { yy -= textAt(t, x + 10, yy, w - 20, { size: 9, color: mute }); });
            });
            y -= tall + 10;
          }
          function levelText(l) { return { text: { low: "Low", medium: "Medium", high: "High" }[l], color: { low: ok, medium: accent, high: bad }[l], bold: true }; }
          function kv(label, value) {
            var lines = wrap(value, B, 10, W - 2 * M - 190), names = wrap(label, F, 10, 178), h = Math.max(1, lines.length, names.length) * 14 + (tight ? 3 : 6);
            need(h);
            names.forEach(function (ln, i) { page.drawText(ln, { x: M, y: y - 10 - i * 14, size: 10, font: F, color: mute }); });
            lines.forEach(function (ln, i) { page.drawText(ln, { x: M + 190, y: y - 10 - i * 14, size: 10, font: B, color: ink }); });
            y -= h; page.drawLine({ start: { x: M, y: y + 2 }, end: { x: W - M, y: y + 2 }, thickness: 0.4, color: line }); y -= 4;
          }
          /* Label and value pairs in two columns, for a long list of short answers (what the customer told us). */
          function kv2(pairs) {
            var cw = (W - 2 * M - 20) / 2, lw = 104, vw = cw - lw - 6;
            for (var i = 0; i < pairs.length; i += 2) {
              var duo = [pairs[i], pairs[i + 1]].filter(Boolean).map(function (q) { return { names: wrap(q[0], F, 9.5, lw - 4), lines: wrap(q[1], B, 9.5, vw) }; });
              var h = Math.max.apply(null, duo.map(function (q) { return Math.max(q.names.length, q.lines.length); })) * 13 + (tight ? 4 : 6);
              need(h);
              duo.forEach(function (q, k) {
                var x = M + k * (cw + 20);
                q.names.forEach(function (ln, j) { page.drawText(ln, { x: x, y: y - 9.5 - j * 13, size: 9.5, font: F, color: mute }); });
                q.lines.forEach(function (ln, j) { page.drawText(ln, { x: x + lw, y: y - 9.5 - j * 13, size: 9.5, font: B, color: ink }); });
                page.drawLine({ start: { x: x, y: y - h + 2 }, end: { x: x + cw, y: y - h + 2 }, thickness: 0.4, color: line });
              });
              y -= h + (tight ? 3 : 4);
            }
          }
          /* A short list stays whole: it moves to the next page together, and with its title. */
          var bs = tight ? 9.5 : 10.5;
          function listH(items) { return (items || []).reduce(function (sum, s) { return sum + heightOf(s, bs, W - 2 * M - 12) + 3; }, 0); }
          function bullets(items) { if (listH(items) <= 170) need(listH(items)); (items || []).forEach(function (s) { need(heightOf(s, bs, W - 2 * M - 12) + 3); page.drawText("-", { x: M, y: y - bs, size: bs, font: F, color: ink }); text(s, { size: bs, indent: 12, after: 3 }); }); }

          var bizAll = r.businesses || [];
          /* What it takes to start and what is at risk: every business side by side, then the customer's
           * own sums for the business chosen in the calculator on the page. */
          /* What the customer added in the calculator; a report nobody typed in has none of these. */
          function typedToo(i, P) {
            return [["First stock", i.stock], ["Permits and registration", i.permits === C.PERMITS ? 0 : i.permits], ["Signs and opening day", i.signs]].concat((i.once || []).map(function (x) { return [x.name || "Other cost to open", x.pesos]; }), [["Internet a month", i.net], ["Repairs and supplies a month", i.supplies], ["Ads and promos a month", i.ads], ["Loan payment a month", i.loan], ["Your own pay a month", i.own]], (i.month || []).map(function (x) { return [(x.name || "Other bill") + " a month", x.pesos]; }), [["Your own money", i.have], ["Money you will borrow", i.borrow]])
              .filter(function (x) { return x[1] > 0; }).map(function (x) { return [x[0], P(x[1])]; }).concat(i.deposit !== 3 && i.rent ? [["Months of rent paid ahead", num(i.deposit)]] : [], i.reserve !== 3 ? [["Months of bills kept in cash", num(i.reserve)]] : []);
          }
          function moneyPart() {
            var all = S.sideBySide(r, no, lot), known = all.filter(function (x) { return x.low; }), scale = known.length ? S.tens(known) : null;
            var b = S.bizOf(r, no), i = S.inputsOf(r, no, lot, b), c = C.calc(i, b), m = C.money(i), plan = c.cases[1], risk = C.risks(r, b, i, lot), P = function (v) { return S.peso(v); }, own = (my.calc || {})[b.name], back = function (x) { return c.partial ? "" : x.left > 0 ? "Money back " + S.months(x).toLowerCase() : "The money does not come back"; };
            sectionTable("What it takes to start, and what you risk", [{ label: "Business", w: 130, bold: true }, { label: "", w: full - 430 }, { label: "Startup cost", w: 130, align: "r" }, { label: "Covers its bills at", w: 115, align: "r" }, { label: "Risk", w: 55, align: "r" }],
              all.map(function (x) { return [nice(x.name), { bar: x.low ? Math.max(0.02, scale.at(x.high)) : 0, from: x.low ? scale.at(x.low) : 0 }, x.cost, x.possible ? x.even : "Not at this price", levelText(x.level)]; }),
              { title: "Cost and risk of each business", caption: (scale ? "The bars run from " + P(scale.ticks[0]) + " to " + P(scale.ticks[scale.ticks.length - 1]) + "; each step is ten times the one before. " : "") + "Sales and risk use the calculator's example figures" + (own ? ", and your own for " + nice(b.name).toLowerCase() : "") + "." });

            costsShown = !!startSources(true);
            newPage();
            section("Risk and reward: " + nice(b.name).toLowerCase(), 300);
            text(own ? "Worked out from the figures you typed." : "Worked out from example figures. Type your own on the report page, then download this PDF again.", { size: 10, color: mute, after: 8 });
            var U1 = i.unit, unitCap = U1.charAt(0).toUpperCase() + U1.slice(1);
            kv2([["Setup and equipment", c.partial ? "Not known yet" : P(i.setup)]].concat(i.building ? [["Building or renovation", P(i.build)]] : [], [[unitCap + "s " + (i.monthly ? "a month" : "a day"), num(i.qty)], ["Price for each", P(i.sale) + " a " + U1], ["Cost of goods", Math.round(i.goods * 10) / 10 + "% of the price"], ["Rent a month", P(i.rent)], ["Paid staff", num(i.staff)], ["Wage a day", P(i.wage)], ["Other bills a month", P(i.other)]]).concat(i.monthly ? [] : [["Days open a month", num(i.days)]], typedToo(i, P)));
            y -= 6;
            boxes([{ big: P(m.total), lines: [(c.partial ? "so far. The setup cost is not in it" : "money at risk to open") + (c.gap == null ? "" : c.gap > 0 ? ". You are " + P(c.gap) + " short" : ". Your money covers it")], key: true }, { big: isFinite(c.targets.even) ? num(Math.ceil(c.targets.even)) : "None", lines: [isFinite(c.targets.even) ? U1 + "s " + (i.monthly ? "a month" : "a day") + " to cover the bills" : "the price does not cover the goods"] }, c.partial ? { big: "Ask first", lines: ["No setup cost is published. Get a supplier's quote, type it on the report page and download again"] } : { big: plan.months === Infinity ? "Never" : S.months(plan).replace(/^In about /, ""), lines: ["to get your money back, if you sell " + S.sold(i.qty, i)] }]);
            var mtop = m.lines.reduce(function (sum, x) { return Math.max(sum, x.pesos); }, 1);
            need(30 + m.lines.length * 16); sub("What the money is for");
            m.lines.forEach(function (x) { page.drawText(x.label, { x: M, y: y - 9, size: 9.5, font: F, color: mute }); bar(M + 150, y - 5.5, 260, x.pesos / mtop); var pt = clean(P(x.pesos)); page.drawText(pt, { x: W - M - B.widthOfTextAtSize(pt, 9.5), y: y - 9, size: 9.5, font: B, color: ink }); y -= 16; });
            y -= 4; sub("Three ways it can go", 90);
            boxes(c.cases.map(function (x) { return { top: x.label, big: P(x.left), color: x.left < 0 ? bad : ok, key: x.id === "plan", lines: [(x.left < 0 ? "short each month" : "left each month, before tax") + ", at " + S.sold(x.qty, i), back(x)].filter(Boolean) }; }));
            if (!c.partial) moneyLine(c);
            table([{ label: "What if", w: full - 220, bold: true }, { label: "Left each month", w: 110, align: "r" }, { label: "Change", w: 110, align: "r" }], c.whatif.map(function (x) { return [x.label, { text: P(x.left), color: x.left < 0 ? bad : ink, bold: true }, P(x.left - plan.left)]; }), { title: "What if something changes" });
            table([{ label: "Risk", w: 120, bold: true }, { label: "Why", w: full - 180 }, { label: "Level", w: 60, align: "r" }], risk.rows.map(function (x) { return [x.name, x.why, levelText(x.level)]; }).concat([["Overall", risk.points + " points of " + risk.of + ": a medium risk counts one, a high risk two.", levelText(risk.level)]]), { title: "The risks, one by one", caption: "This works out the figures above. It is not a forecast or a promise of income. " + (i.loan || i.own ? "Income tax is" : "Income tax, loan payments and your own pay are") + " not in it. Wages start at the top minimum wage of the region (" + C.WAGE_SRC + ")." });
          }
          /* Who published each startup cost: under the costs when the page has room for it, else at the end. */
          var costsShown = false;
          function startSources(onlyIfItFits) {
            var opts = []; bizAll.forEach(function (q) { (q.start || []).forEach(function (s) { opts.push([nice(q.name), s.label, S.range(s), s.without || "-", s.source + ", " + s.year]); }); });
            return opts.length ? table([{ label: "Business", w: 95, bold: true }, { label: "What you would open", w: 105 }, { label: "Published cost", w: 110 }, { label: "Not in it", w: 75 }, { label: "Source", w: full - 385 }], opts, { size: 8.5, close: true, title: "Where the startup costs come from" }, onlyIfItFits) : 1;
          }
          /* Money over time for a slow, a planned and a busy month: one line each, named at its end. */
          function moneyLine(c) {
            var d = S.moneyLines(c), h = 138, w = full - 78, tone = { slow: bad, plan: accent, busy: ok };
            need(h + 60); sub("Your money over " + (d.span % 12 ? d.span + " months" : d.span / 12 + " years"));
            var X = function (mo) { return M + w * mo / d.span; }, Y = function (v) { return y - h * (d.hi - v) / (d.hi - d.lo); }, y0 = Y(0), last = Infinity;
            page.drawLine({ start: { x: M, y: y0 }, end: { x: M + w, y: y0 }, thickness: 0.8, color: grey, dashArray: [3, 3] });
            var ends = d.lines.map(function (l) { var k = l.to > d.hi ? (d.hi - l.from) / (l.to - l.from) : l.to < d.lo ? (l.from - d.lo) / (l.from - l.to) : 1; k = Math.max(0, Math.min(1, k)); return { l: l, x: X(d.span * k), y: Y(l.from + (l.to - l.from) * k) }; });
            ends.forEach(function (e) {
              page.drawLine({ start: { x: M, y: Y(-c.total) }, end: { x: e.x, y: e.y }, thickness: 2, color: tone[e.l.id], lineCap: PDFLib.LineCapStyle.Round });
              if (e.l.back) page.drawCircle({ x: X(e.l.back), y: y0, size: 3, color: rgb(1, 1, 1), borderColor: tone[e.l.id], borderWidth: 1.6 });
            });
            ends.concat([{ l: { label: "Money back" }, y: y0, line: true }]).sort(function (p, q) { return q.y - p.y; }).forEach(function (e) { var ly = Math.min(e.y, last - 12); last = ly; page.drawText(e.l.label, { x: M + w + 8, y: ly - 3, size: 9, font: e.line ? F : B, color: e.line ? mute : ink }); });
            for (var mo = 0; mo <= d.span; mo += d.span > 60 ? 24 : d.span > 40 ? 12 : 6) { var t = d.span > 60 ? mo / 12 + " yr" : String(mo); page.drawText(t, { x: X(mo) - (mo ? F.widthOfTextAtSize(t, 8) / 2 : 0), y: y - h - 11, size: 8, font: F, color: mute }); }
            y -= h + 18; note((d.span > 60 ? "Years" : "Months") + " after opening. Each line starts at the money you put in."); y -= 4;
          }

          /* ---- Page 1: stands alone. One picture: the spot, the score and the verdict, then a panel for each
           * question. A report without the questions (no business was ranked) opens with the dial and the verdict. ---- */
          var BR = S && C && bizAll.length ? window.ESREALTY_LR_BRIEF || null : null, bb = BR && S.bizOf(r, no), bi = BR && S.inputsOf(r, no, lot, bb), ten = BR ? BR.questions(r, bb, bi, lot, (order || {}).goal || {}) : [], TONE = { good: ok, careful: accent, problem: bad, check: mute };
          var IN = BR && window.ESREALTY_LR_INFO || null, score = Math.max(0, Math.min(100, Number(v.score) || 0));
          // The lighter report, for a spot outside the sure areas: no score, the people within 1 km in its place.
          var lighter = a.tier === "lighter", ring1 = ((people.rings || []).filter(function (x) { return x.km === 1; })[0] || {}).mid || 0, near1km = num(Y && Y.within(r, 1) != null ? Y.two(Y.within(r, 1)) : ring1);
          // The drawings of the panels, each inside the room it is given.
          var PICS = {
            count: function (q, x, yy, w, h, st) {
              var keyH = q.key.length ? 20 : 0; yy -= crowdOf(q.glyph, q.n, 12, x, yy, w, h - keyH - 10, 12, function (i) { return { color: i < q.on ? st.on : st.off }; }) + 3;
              q.key.forEach(function (t, i) { page.drawCircle({ x: x + 3, y: yy - 5, size: 3, color: i ? st.off : st.on }); page.drawText(clean(t), { x: x + 10, y: yy - 7.5, size: 7.5, font: F, color: st.text }); yy -= 10; });
              if (q.one && yy - 9 > 0) page.drawText(clean(q.one), { x: x, y: yy - 7.5, size: 7.5, font: B, color: st.text });
            },
            hundred: function (q, x, yy, w, h, st) {
              var says = wrap(q.says, B, 7.5, w).length * 10.2; yy -= crowdOf(q.glyph, 100, 25, x, yy, w, h - says - 3, 9, function (i) { return { color: i < q.on ? st.on : st.off, opacity: i < q.on && q.under ? 0.5 : 1 }; }) + 3; textAt(q.says, x, yy, w, { size: 7.5, bold: true, color: st.text });
            },
            rivals: function (q, x, yy, w, h, st) {
              (q.loose ? [[q.label || "On our map", num(q.here), 0, q.here]] : [["Here", num(q.here), 0, q.here], ["Similar", q.usual, q.lo, q.hi]]).forEach(function (t, i) {
                page.drawText(t[0], { x: x, y: yy - 7, size: 7.5, font: F, color: st.say }); page.drawText(clean(t[1]), { x: x, y: yy - 17, size: 9.5, font: B, color: st.text });
                if (q.bars) strip2(x + 52, yy - 13, w - 52, t[2] / q.top, t[3] / q.top, st, i ? grey : st.on);
                else crowdOf(q.glyph, Math.max(1, t[3]), q.top > 7 ? 14 : 7, x + 52, yy, w - 52, 19, 13, function (j) { return !t[3] ? { borderColor: grey, borderWidth: 1.4, borderDashArray: [3, 2.5] } : i ? (j < t[2] ? { color: grey } : { borderColor: st.on, borderWidth: 1.4 }) : { color: st.on }; });
                yy -= 24;
              });
            },
            road: function (q, x, yy, w, h, st) {
              var fit = q.rows.slice(0, Math.max(1, Math.floor((h + 4) / 23))), step = Math.min(27, (h + 4) / fit.length);
              fit.forEach(function (t) {
                var nm = clean(t.name + (t.what ? ", " + t.what : "")), dw2 = B.widthOfTextAtSize(clean(t.says), 8); while (nm.length > 6 && F.widthOfTextAtSize(nm, 7.5) > w - dw2 - 6) nm = nm.slice(0, -4).replace(/\W+$/, "") + "..";
                page.drawText(nm, { x: x, y: yy - 7, size: 7.5, font: F, color: st.say }); page.drawText(clean(t.says), { x: x + w - dw2, y: yy - 7, size: 8, font: B, color: t.none ? bad : st.text });
                var len = (w - 10) * t.part, ry = yy - 15.5; page.drawLine({ start: { x: x + 5, y: ry }, end: { x: x + 5 + len, y: ry }, thickness: t.none ? 1.4 : 5, color: t.none ? bad : mute, dashArray: t.none ? [3, 3] : undefined });
                if (!t.none) page.drawLine({ start: { x: x + 5, y: ry }, end: { x: x + 5 + len, y: ry }, thickness: 0.8, color: rgb(1, 1, 1), dashArray: [4, 4] });
                page.drawCircle({ x: x + 5, y: ry, size: 4.2, color: accent }); page.drawCircle({ x: x + 5 + len, y: ry, size: 4.2, color: ink }); yy -= step;
              });
            },
            want: function (q, x, yy, w, h, st) {
              if (q.word) { page.drawLine({ start: { x: x + 7, y: yy - 8 }, end: { x: x + w - 7, y: yy - 8 }, thickness: 15, color: rgb(1, 1, 1), lineCap: PDFLib.LineCapStyle.Round }); page.drawCircle({ x: x + 9, y: yy - 7, size: 2.8, borderColor: accent, borderWidth: 1.1 }); page.drawLine({ start: { x: x + 11, y: yy - 9.2 }, end: { x: x + 13.4, y: yy - 11.6 }, thickness: 1.1, color: accent }); page.drawText(clean(q.word), { x: x + 18, y: yy - 11, size: 8.5, font: B, color: ink }); yy -= 21; }
              if (q.spend) { page.drawText(clean(q.spend), { x: x, y: yy - 10, size: 11.5, font: B, color: st.text }); textAt(q.on, x, yy - 13, w, { size: 7.5, color: st.text }); }
            },
            stops: function (q, x, yy, w, h, st) {
              var step = w / Math.max(q.rows.length, 3), at = function (i) { return x + step * (i + 0.5); }; if (!q.rows.length) return;
              page.drawLine({ start: { x: at(0), y: yy - 11 }, end: { x: at(q.rows.length - 1), y: yy - 11 }, thickness: 1.2, color: rgb(0.81, 0.765, 0.718) });
              q.rows.forEach(function (t, i) { var m = String(t.min); page.drawCircle({ x: at(i), y: yy - 11, size: 11, color: ink }); page.drawText(m, { x: at(i) - B.widthOfTextAtSize(m, 10) / 2, y: yy - 11.5, size: 10, font: B, color: rgb(1, 1, 1) }); page.drawText("min", { x: at(i) - F.widthOfTextAtSize("min", 5.5) / 2, y: yy - 17.5, size: 5.5, font: F, color: rgb(1, 1, 1) }); var nm = clean(t.name), z = 7.5; while (z > 5.5 && F.widthOfTextAtSize(nm, z) > step - 2) z -= 0.5; page.drawText(nm, { x: at(i) - F.widthOfTextAtSize(nm, z) / 2, y: yy - 31, size: z, font: F, color: st.text }); });
            },
            stack: function (q, x, yy, w, h, st) {
              var tone = [ink, accent, grey, rgb(0.910, 0.769, 0.690), rgb(0.85, 0.81, 0.76)], at = x, sum = q.parts.reduce(function (t, z) { return t + Math.max(0.02, z.part); }, 0);
              q.parts.forEach(function (t, i) { var pw = w * Math.max(0.02, t.part) / sum; page.drawRectangle({ x: at, y: yy - 11, width: Math.max(1, pw - 1), height: 11, color: tone[i % 5] }); at += pw; }); yy -= 15; var step = Math.min(11, (h - 15) / q.parts.length);
              q.parts.forEach(function (t, i) { page.drawRectangle({ x: x, y: yy - 7.2, width: 5.5, height: 5.5, color: tone[i % 5] }); page.drawText(clean(t.name), { x: x + 9, y: yy - 7.5, size: 7.5, font: F, color: st.text }); var z = clean(t.says); page.drawText(z, { x: x + w - B.widthOfTextAtSize(z, 7.5), y: yy - 7.5, size: 7.5, font: B, color: st.text }); yy -= step; });
            },
          };
          newPage();
          if (IN) { poster(); newPage(); } else {
            page.drawRectangle({ x: 0, y: H - 6, width: W, height: 6, color: accent });
            page.drawText("SEA ESTATES", { x: M, y: y - 11, size: 11, font: B, color: accent });
            page.drawText("Location Business Report", { x: M + 86, y: y - 11, size: 11, font: F, color: mute });
            // The quick report says what it is on its first page, before anything else.
            if (a.quick) { var qt = "Quick version. Made automatically, not yet checked by a person."; page.drawText(qt, { x: W - M - B.widthOfTextAtSize(qt, 9), y: y - 11, size: 9, font: B, color: accent }); }
            y -= 26;
            text(where + "   (" + Number(p.lat).toFixed(5) + ", " + Number(p.lon).toFixed(5) + ")", { size: 10, color: mute, after: 14 });
            var score = Math.max(0, Math.min(100, Number(v.score) || 0)), dial = 118, top0 = y, tx = M + dial + 22;
            // A lighter report has no score: the people within 1 km stand where the dial would be.
            arc(M, y, 50, 1, line, 9); if (!lighter) arc(M, y, 50, score / 100, accent, 9);
            var sc = lighter ? near1km : clean(v.score), under = lighter ? "people within 1 km" : "out of 100", sz = lighter ? 24 : 34;
            page.drawText(sc, { x: M + dial / 2 - B.widthOfTextAtSize(sc, sz) / 2, y: y - dial / 2 - 8, size: sz, font: B, color: ink });
            page.drawText(under, { x: M + dial / 2 - F.widthOfTextAtSize(under, lighter ? 7.5 : 9) / 2, y: y - dial / 2 - 22, size: lighter ? 7.5 : 9, font: F, color: mute });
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
          }
          if (BR) {
            table([{ label: "Question", w: 160, bold: true }, { label: "Mark", w: 62 }, { label: "Answer", w: full - 222 }], ten.map(function (x) { return [x.q, { text: x.mark, bold: true, color: TONE[x.level] }, x.a]; }),
              { size: 10, title: BR.lead(ten) + ": " + BR.tally(ten), caption: "For " + BR.a(bb) + ". " + BR.short(ten) + " Good: the figures back it. Careful: they are mixed. You check: no map can answer it. The proof of each answer is on the pages that follow." });
            section(lighter ? "Why this answer" : "Why this score", IN ? 190 : 300);
          }
          /* The first page as a poster. The panels stand three in a row, as on a wide screen; the last takes what is left. */
          function poster() {
            var white = rgb(1, 1, 1), sand = rgb(0.96, 0.94, 0.913), pale = rgb(0.85, 0.81, 0.76), G = IN.grade(score), top = H - 26, strip = 118, ph = pics.photo && S.photoOf(r), nearM = (maps || {}).near;
            page.drawRectangle({ x: 0, y: top, width: W, height: 26, color: ink });
            page.drawText("SEA ESTATES", { x: M, y: top + 9, size: 11, font: B, color: white });
            page.drawText("Location Business Report", { x: M + 86, y: top + 9, size: 11, font: F, color: pale });
            // The quick report says what it is on its first page, before anything else.
            var said = a.quick ? "Quick version. Made automatically, not yet checked by a person." : "Made " + clean(day(a.made_on) || a.made_on), sf = a.quick ? B : F;
            page.drawText(said, { x: W - M - sf.widthOfTextAtSize(said, 8.5), y: top + 9, size: 8.5, font: sf, color: white });
            if (ph) picture(0, top, W, strip, { half: ph.half_m, photo: pics.photo, photoHalf: ph.half_m }); else if (nearM) picture(0, top, W, strip, { half: nearM.half_m, map: nearM }); else strip = 0;
            if (ph) { var cr = clean(ph.credit); page.drawRectangle({ x: 0, y: top - 11, width: F.widthOfTextAtSize(cr, 6.5) + 10, height: 11, color: ink, opacity: 0.7 }); page.drawText(cr, { x: 5, y: top - 8, size: 6.5, font: F, color: white }); }
            // The dial stands on the edge of the photo.
            var cx = M + 50, cy = top - strip - (strip ? 6 : 64), sc = clean(v.score), tx = cx + 74, ty = top - strip - 12;
            page.drawCircle({ x: cx, y: cy, size: 59, color: white });
            arc(cx - 52, cy + 52, 44, 1, line, 8); if (!lighter) arc(cx - 52, cy + 52, 44, score / 100, TONE[G.level], 8);
            if (lighter) { sc = near1km; G = { level: "light", says: "Lighter report" }; }
            var under = lighter ? "people within 1 km" : "out of 100", sz = lighter ? 22 : 32;
            page.drawText(sc, { x: cx - B.widthOfTextAtSize(sc, sz) / 2, y: cy - 8, size: sz, font: B, color: ink });
            page.drawText(under, { x: cx - F.widthOfTextAtSize(under, lighter ? 7 : 8.5) / 2, y: cy - 20, size: lighter ? 7 : 8.5, font: F, color: mute });
            ty -= textAt(where + "   (" + Number(p.lat).toFixed(5) + ", " + Number(p.lon).toFixed(5) + ")", tx, ty, W - M - tx, { size: 9, color: mute }) + 3;
            var fs = 16; while (fs > 11 && wrap(v.sentence, B, fs, W - M - tx).length > 3) fs--;
            wrap(v.sentence, B, fs, W - M - tx).forEach(function (ln) { page.drawText(ln, { x: tx, y: ty - fs, size: fs, font: B, color: ink }); ty -= fs * 1.25; });
            ty -= 6; page.drawText(G.says, { x: tx, y: ty - 9, size: 9.5, font: B, color: TONE[G.level] || ink });
            var sure = { high: ["We are very sure", 3], medium: ["We are fairly sure", 2], low: ["We are less sure", 1] }[v.confidence], sx = tx + B.widthOfTextAtSize(G.says, 9.5) + 16;
            if (sure) { [0, 1, 2].forEach(function (i) { page.drawCircle({ x: sx + i * 8, y: ty - 5.8, size: 2.7, color: i < sure[1] ? accent : undefined, borderColor: i < sure[1] ? accent : grey, borderWidth: 0.8 }); }); page.drawText(sure[0], { x: sx + 24, y: ty - 9, size: 9.5, font: B, color: ink }); }
            ty = Math.min(ty - 24, cy - 66);
            // The count of the answers, in words and as a strip.
            page.drawText(clean(BR.lead(ten)), { x: M, y: ty - 13, size: 14, font: B, color: ink });
            var tally = BR.tally(ten), forWhom = "For " + BR.a(bb); page.drawText(clean(tally), { x: W - M - F.widthOfTextAtSize(clean(tally), 9), y: ty - 12, size: 9, font: F, color: mute });
            ty -= 21; var seg = (full - 3 * (ten.length - 1)) / ten.length, order4 = ["good", "careful", "problem", "check"], k = 0;
            order4.forEach(function (lv) { ten.filter(function (q) { return q.level === lv; }).forEach(function () { page.drawRectangle(Object.assign({ x: M + k * (seg + 3), y: ty - 6, width: seg, height: 6 }, lv === "check" ? { color: white, borderColor: mute, borderWidth: 0.8 } : { color: TONE[lv] })); k++; }); });
            ty -= 14; ty -= textAt(forWhom + ". Page 2 has the answers in words, and the proof is on the pages after it.", M, ty, full, { size: 8.5, color: mute }) + 7;
            var I2 = IN.panels(ten, r, bb, bi), rank = IN.ranking(r, 3), todo = IN.todo(r), cells = [];
            if (rank.length > 1) cells.push({ q: lighter ? "First by the people nearby" : rank[0].unsure ? "First in the ranking" : "Best backed at this spot", dark: true, draw: drawRank });
            I2.panels.forEach(function (x) { cells.push(x); });
            if (todo.length) cells.push({ q: "Do this next", dark: true, draw: drawNext });
            var rows = Math.ceil(cells.length / 3), cw = full / 3, alone = rows > 1 && cells.length % 3 === 1 && cells[cells.length - 1].dark, ch2 = Math.min(215, (ty - FOOT - 8 - (alone ? 66 : 0)) / (alone ? rows - 1 : rows)), BG = { want: soft, bills: soft, crowd: sand, people: accent };
            cells.forEach(function (q, i) {
              var col = i % 3, x = M + col * cw, yt = ty - Math.floor(i / 3) * ch2, rh = alone && i === cells.length - 1 ? 66 : ch2, w = i === cells.length - 1 ? full - col * cw : cw, bg = q.dark ? ink : BG[q.id] || white, inv = q.dark || q.id === "people", px = x + 9, pw = w - 18, yy = yt - 10;
              var st = { text: inv ? white : ink, say: inv ? (q.dark ? pale : white) : mute, on: q.dark ? rgb(0.910, 0.769, 0.690) : inv ? white : accent, off: q.dark ? rgb(0.3, 0.28, 0.27) : inv ? rgb(0.83, 0.58, 0.47) : rgb(0.85, 0.8, 0.76) };
              page.drawRectangle({ x: x, y: yt - rh, width: w, height: rh, color: bg, borderColor: line, borderWidth: 0.7 });
              var mw = q.mark ? B.widthOfTextAtSize(q.mark, 7.5) + 6 : 0;
              if (mw && bg === white) page.drawText(q.mark, { x: x + w - 9 - B.widthOfTextAtSize(q.mark, 7.5), y: yy - 8.2, size: 7.5, font: B, color: TONE[q.level] });
              else if (mw) { page.drawLine({ start: { x: x + w - 9 - mw, y: yy - 5.5 }, end: { x: x + w - 12, y: yy - 5.5 }, thickness: 11.5, color: white, lineCap: PDFLib.LineCapStyle.Round }); page.drawText(q.mark, { x: x + w - 7.5 - mw, y: yy - 8.2, size: 7.5, font: B, color: TONE[q.level] }); }
              yy -= textAt(q.q, px, yy, pw - (mw ? mw + 10 : 0), { size: 8.5, bold: true, color: st.text }) + 3;
              if (q.draw) { q.draw(px, yy - 4, pw, yy - 4 - (yt - rh) - 8, st); return; }
              var bs2 = 20; while (bs2 > 12 && B.widthOfTextAtSize(clean(q.big), bs2) > pw) bs2--;
              var bw = B.widthOfTextAtSize(clean(q.big), bs2), beside = F.widthOfTextAtSize(clean(q.head), 8) <= pw - bw - 5;
              page.drawText(clean(q.big), { x: px, y: yy - bs2 * 0.8, size: bs2, font: B, color: st.text });
              if (beside) { page.drawText(clean(q.head), { x: px + bw + 5, y: yy - bs2 * 0.8, size: 8, font: F, color: st.text }); yy -= bs2 + 4; } else yy -= bs2 + 2 + textAt(q.head, px, yy - bs2 - 1, pw, { size: 8, color: st.text });
              var foot2 = wrap(q.so, F, 8, pw).length * 10.8, base = yt - rh + 7 + foot2; textAt(q.so, px, base, pw, { size: 8, color: st.say });
              yy -= 3; if (q.pic) PICS[q.pic.type](q.pic, px, yy, pw, yy - base - 4, st);
            });
          }
          function glyph(name, x, yTop, size, o) { page.drawSvgPath(IN.GLYPH[name], Object.assign({ x: x, y: yTop, scale: size / 24 }, o)); }
          /* n figures in rows of at least `cols`, each as large as the room allows. Answers the height used. */
          function crowdOf(name, n, cols, x, yTop, w, h, cell, paint) {
            var g = 0, best = cols; for (var c = cols; c <= 2 * cols; c++) { var z = Math.min(cell, w / c, h / Math.ceil(n / c)); if (z > g + 0.01) { g = z; best = c; } } cols = best;
            for (var i = 0; i < n; i++) glyph(name, x + (i % cols) * g, yTop - Math.floor(i / cols) * g, g * 0.86, paint(i)); return Math.ceil(n / cols) * g;
          }
          function strip2(x, yy, w, from, to, st, color) { page.drawRectangle({ x: x, y: yy, width: w, height: 5, color: st.off }); if (to > from) page.drawRectangle({ x: x + w * from, y: yy, width: Math.max(1.5, w * (to - from)), height: 5, color: color || st.on }); }
          function drawRank(x, yy, w, h, st) {
            var list = IN.ranking(r, 3), step = Math.min(34, h / list.length);
            list.forEach(function (q) {
              page.drawCircle({ x: x + 7, y: yy - 8, size: 7, color: q.n === 1 ? accent : undefined, borderColor: q.n === 1 ? accent : st.off, borderWidth: 0.9 });
              page.drawText(String(q.n), { x: x + 7 - B.widthOfTextAtSize(String(q.n), 8) / 2, y: yy - 10.8, size: 8, font: B, color: st.text });
              var nm = clean(q.name), ns = 9.5; while (ns > 7 && B.widthOfTextAtSize(nm, ns) > w - 21) ns -= 0.5;
              page.drawText(nm, { x: x + 20, y: yy - 8, size: ns, font: B, color: st.text });
              page.drawText(clean((q.asked ? "Your idea. " : "") + (q.short || q.says)), { x: x + 20, y: yy - 17.5, size: 7.5, font: F, color: st.say });
              if (step > 27) strip2(x + 20, yy - 26, w - 20, 0, q.fill != null ? Math.max(0.02, q.fill) : q.here ? Math.max(0.02, Math.min(1, q.here / q.top)) : 0, st); yy -= step;
            });
          }
          function drawNext(x, yy, w, h, st) {
            IN.todo(r).forEach(function (t, i) {
              var tall = wrap(t, F, 9, w - 22).length * 12.2; if (tall > h) return;
              page.drawCircle({ x: x + 7, y: yy - 7, size: 7, color: accent }); page.drawText(String(i + 1), { x: x + 7 - B.widthOfTextAtSize(String(i + 1), 8) / 2, y: yy - 9.8, size: 8, font: B, color: st.text });
              textAt(t, x + 22, yy - 1, w - 22, { size: 9, color: st.text }); yy -= tall + 8; h -= tall + 8;
            });
          }
          // A tick means good. A reason that is a plain fact (it names its subject) gets a plain mark.
          (v.reasons || []).forEach(function (x) {
            need(heightOf(x.text, 11.5, W - 2 * M - 20) + 6);
            if (x.topic) page.drawCircle({ x: M + 5, y: y - 7, size: 2.6, color: accent }); else tick(M, y - 2.5);
            text(x.text, { size: 11.5, indent: 20, after: 6 });
          });
          y -= 8; page.drawLine({ start: { x: M, y: y }, end: { x: W - M, y: y }, thickness: 0.6, color: line }); y -= 14;
          // The four score parts as bars. The people rings stand beside them when page 1 has no picture of the people.
          var top = y, colW = IN ? full : full / 2 - 10;
          (v.score_parts || []).forEach(function (s) {
            page.drawText(clean((PART[s.name] || [s.name])[0]), { x: M, y: y - 9, size: 10, font: B, color: ink });
            bar(M + 92, y - 5.5, colW - 152, s.points / (s.max || 1));
            page.drawText(clean(s.points + " of " + s.max), { x: M + colW - 48, y: y - 9, size: 9.5, font: F, color: mute });
            y -= 22;
          });
          var rings = IN ? [] : people.rings || [], r05 = rings.filter(function (x) { return x.km === 0.5; })[0], r1 = rings.filter(function (x) { return x.km === 1; })[0];
          if (r05 && r1) {
            var cx = W - M - colW / 2, cy = top - 70;
            page.drawCircle({ x: cx, y: cy, size: 62, color: rgb(0.99, 0.97, 0.95), borderColor: accent, borderWidth: 1, borderDashArray: [3, 4] });
            page.drawCircle({ x: cx, y: cy, size: 31, borderColor: accent, borderWidth: 1.2, color: rgb(0.97, 0.9, 0.86) });
            page.drawCircle({ x: cx, y: cy, size: 3.5, color: accent });
            var n1 = num(r05.mid), n2 = num(r1.mid), under = "people living within 500 m and 1 km";
            page.drawText(n1, { x: cx - B.widthOfTextAtSize(n1, 11) / 2, y: cy + 11, size: 11, font: B, color: ink });
            page.drawText(n2, { x: cx - B.widthOfTextAtSize(n2, 11) / 2, y: cy + 42, size: 11, font: B, color: ink });
            page.drawText("500 m", { x: cx - F.widthOfTextAtSize("500 m", 7.5) / 2, y: cy - 20, size: 7.5, font: F, color: mute });
            page.drawText("1 km", { x: cx - F.widthOfTextAtSize("1 km", 7.5) / 2, y: cy - 52, size: 7.5, font: F, color: mute });
            page.drawText(under, { x: cx - F.widthOfTextAtSize(under, 8.5) / 2, y: cy - 76, size: 8.5, font: F, color: mute });
          }
          y = Math.min(y, r05 && r1 ? top - 152 : y) - 4;
          if (v.confidence_why) text("Why: " + v.confidence_why, { size: 10, color: mute, after: 8 });
          (v.ideas || []).forEach(function (d) {
            var label = { go: "Good fit", test: "Try small first", not_backed: "Not a good fit here" }[d.call] || "", tone = d.call === "go" ? ok : d.call === "test" ? accent : rgb(0.64, 0.17, 0.14);
            var h = heightOf(d.why, 10.5, W - 2 * M - 14) + heightOf("What would change this: " + d.would_change, 10.5, W - 2 * M - 14) + 26;
            need(h);
            page.drawRectangle({ x: M, y: y - h + 6, width: 3, height: h - 4, color: tone });
            var nm = clean("Your idea: " + d.name);
            page.drawText(nm, { x: M + 14, y: y - 11.5, size: 11.5, font: B, color: ink });
            page.drawText(label, { x: M + 14 + B.widthOfTextAtSize(nm, 11.5) + 10, y: y - 11.5, size: 10, font: B, color: tone });
            y -= 18;
            text(d.why, { indent: 14, after: 2 }); text("What would change this: " + d.would_change, { indent: 14, color: mute, after: 6 });
          });

          /* The compare table: every business checked, best first. It closes page 1 when there is
           * room for all of it there, so the first page holds the whole answer; else it opens page 2. */
          
          var usualOf = function (b) { return b.usual_low != null && b.usual_high != null ? (b.usual_low === b.usual_high ? String(b.usual_high) : b.usual_low + " to " + b.usual_high) : clean(b.usual); };
          var unsure = function (b) { return !!b.unsure && !(Number(b.here) || 0); };
          var gapOf = function (b) { var here = Number(b.here) || 0, usual = Number(b.usual) || 0; return unsure(b) ? "None on our map" : here === 0 ? "None nearby" : here < usual ? "Fewer than usual" : here > Math.max(usual, Number(b.usual_high) || 0) ? "More than usual" : "About usual"; };
          var hasShare = bizAll.some(function (b) { return b.share_needed_low != null; });
          var levelOf = function (b) { var e = Y && Y.enough(r, b); return e ? e.level : null; };
          /* The lighter report compares people, not shops: those within the walk against what one shop of the kind usually has. */
          function comparePeople(only) {
            var cols = [{ label: "", w: 22 }, { label: "Business", w: 166, bold: true }, { label: "Within", w: 44, align: "r" }, { label: "People here", w: 62, align: "r" }, { label: "Usual for one", w: 66, align: "r" }, { label: "  People", w: 84 }, { label: "On our map", w: 55.28, align: "r" }];
            var rows = bizAll.slice(0, only || bizAll.length).map(function (b, i) {
              var n = levelOf(b);
              return [String(i + 1), nice(b.name), reach(b.radius_km), { text: b.people_here == null ? "-" : num(b.people_here), bold: true }, b.people_typical == null ? "-" : num(b.people_typical), { text: "  " + (n == null ? "-" : ["Too few", "Low side", "Enough"][n]), color: n === 2 ? ok : mute, bold: n === 2 }, b.likely != null ? "about " + num(b.likely) : num(b.here) + (b.official ? " (list)" : "")];
            });
            if (only) { table(cols, rows, { top: 0, title: "The first " + (only === 3 ? "three" : only) + " businesses by people", caption: "All " + bizAll.length + " are on the next page, with the count sheet." }); return; }
            table(cols, rows, { top: 0, title: "The businesses by the people within a walk", caption: "People here: those living within the distance shown. Usual for one: the people a shop of this kind usually has around it in places like this. On our map: the shops our map holds (list: a government licence list as well; about: the likely number). Our map misses shops here, so nothing is compared. Map release " + clean(a.map_release) + "." });
          }
          /* The count sheet: what to count on foot, with a box for each number. */
          function countSheet(ask) {
            var all = r.count_sheet || []; if (!all.length) return;
            var cols = [{ label: "Business", w: 176, bold: true }, { label: "Walk", w: 48, align: "r" }, { label: "People here", w: 62, align: "r" }, { label: "Usual for one", w: 66, align: "r" }, { label: "Known", w: 78, align: "r" }, { label: "  Your count", w: 69.28 }];
            var rows = all.map(function (x) { return [nice(x.name) + (x.level === 1 ? " *" : ""), reach(x.radius_km), num(x.people_here), num(x.people_typical), x.from === "likely" ? "about " + num(x.likely) : num(x.here) + (x.from === "list" ? " (list)" : " on our map"), "  ________"]; });
            var lead = "Walk the distance shown from the lot and count the shops of each kind that are open. Enough people and few shops is the sign to look for.";
            var opt = { top: 0, caption: "* The people within the walk are on the low side for this business. Known: shops on a government licence list, the likely number, or those our map holds. Our map misses shops here." };
            /* A sheet to print and carry: the heading and every row on one page. A long sheet gets closer
             * rows before it is allowed to break. */
            var over = 4 + 11 * 1.4 + 4 + heightOf(lead, 10, W - 2 * M) + 6, fits = 0;
            [null, 5, 4, 3].some(function (p) {
              if (p != null) opt.pad = p;
              var h = table(cols, rows, opt, "height") + over;
              if (h <= BODY) fits = h;
              return fits;
            });
            if (ask) return !fits || y - fits >= FOOT + 8;
            if (fits) need(fits); else { delete opt.pad; need(Math.min(rows.length, 6) * 20.8 + 110); }
            sub("Count sheet");
            text(lead, { size: 10, color: mute, after: 6 });
            table(cols, rows, opt);
          }
          function compare(only) {
            if (lighter) return comparePeople(only);
            var cols = [{ label: "", w: 22 }, { label: "Business", w: hasShare ? 134 : 166, bold: true }, { label: "Within", w: 44, align: "r" }, { label: "Here", w: 38, align: "r" }, { label: "Usual", w: 54, align: "r" }, { label: "  Against usual", w: hasShare ? 92 : 100 }, { label: "Spent a month, P million", w: hasShare ? 60 : 75.28, align: "r" }];
            if (hasShare) cols.push({ label: "Share needed", w: 55.28, align: "r" });
            var rows = bizAll.slice(0, only || bizAll.length).map(function (b, i) {
              var here = Number(b.here) || 0, good = here <= (Number(b.usual) || 0) && !unsure(b);
              var row = [String(i + 1), nice(b.name), reach(b.radius_km), { text: num(here), bold: true }, usualOf(b), { text: "  " + gapOf(b), color: good ? ok : mute, bold: good }, b.spending_month ? mil(b.spending_month) : "-"];
              if (hasShare) row.push(b.share_needed_low != null ? b.share_needed_low + "% to " + b.share_needed_high + "%" : "-");
              return row;
            });
            if (only) { table(cols, rows, { top: 0, title: "The top " + (only === 3 ? "three" : only) + " businesses at a glance", caption: "All " + bizAll.length + " businesses checked are compared on the next page." }); return; }
            table(cols, rows, { top: 0, title: "How the businesses compare, best first", caption: "Here: businesses of this kind on the map inside the distance shown. Usual: the range in similar places. Spent: what families in reach spend on it each month." + (hasShare ? " Share needed: the part of that spending the business must win to cover its costs." : "") + " Map release " + clean(a.map_release) + "." });
          }
          // When the whole table cannot fit under the verdict, the first page shows its top rows only.
          var room = y - FOOT - 8 - 12, cmpDone = false, fits = Math.floor((room - 77) / 20.8);
          if (bizAll.length && fits >= Math.min(3, bizAll.length)) {
            y -= 4; page.drawLine({ start: { x: M, y: y }, end: { x: W - M, y: y }, thickness: 0.6, color: line }); y -= 8;
            if (room - 90 >= bizAll.length * 20.8) { compare(); cmpDone = true; } else if (!BR) compare(Math.min(fits, 5, bizAll.length - 1));
          }

          /* ---- See the location: one page of pictures ---- */
          var cells = S ? S.peopleCells((r.scene || {}).people) : [], near = (maps || {}).near, nearBy = near ? near.half_m : 1150;
          if (pics.photo || (maps && (maps.close || near))) {
            // The photo follows the comparison when the page has room for it.
            if (!IN || y - FOOT < (pics.photo ? 390 : 330)) newPage(); section("See the location", pics.photo ? 200 : (full - 16) / 2 + 36); // two maps side by side, or the photo
            if (pics.photo) {
              var ph = S.photoOf(r);
              var pt = Math.min(300, y - FOOT - 44);
              picture(M, y, full, pt, { half: ph.half_m, photo: pics.photo, photoHalf: ph.half_m, rings: [[500, "500 m"]] }); y -= pt + 6;
              note("Satellite photo, about " + S.dist(2 * ph.half_m) + " across, put together from " + (ph.passes > 1 ? ph.passes + " clear passes" : "one clear pass") + ", " + day(ph.from) + " to " + day(ph.to) + ". " + ph.credit + "."); y -= 6;
            }
            var duo = [], dw = (full - 16) / 2;
            if (maps && maps.close) duo.push(["Up close: buildings, roads and water within " + maps.close.half_m + " m", { half: maps.close.half_m, map: maps.close, rings: [[50, "50 m"], [150, "150 m"]] }]);
            if (cells.length) duo.push(["Where people live: darker squares hold more people", { half: nearBy, map: { water: near && near.water, main: near && near.main, mid: near && near.mid }, cells: cells, rings: [[500, "500 m"], [1000, "1 km"]], labels: near ? S.labelsOn(near, nearBy, [], 4) : [] }]);
            if (duo.length) {
              need(dw + 34);
              duo.forEach(function (q, i) { textAt(q[0], M + i * (dw + 16), y, dw, { size: 9.5, bold: true }); picture(M + i * (dw + 16), y - 18, dw, dw, q[1]); });
              y -= dw + 24; note("Map data: Overture Maps, OpenStreetMap contributors. People: Meta population map, about 2020. New buildings can be missing.");
            }
            if (pics.own.length) {
              var ow = pics.own.length === 1 ? 300 : dw, rowsOf = []; for (var oi = 0; oi < pics.own.length; oi += 2) rowsOf.push(pics.own.slice(oi, oi + 2));
              var tallOf = function (row) { return Math.max.apply(null, row.map(function (im) { return Math.min(230, ow * im.height / im.width); })); };
              need(30 + tallOf(rowsOf[0])); sub("Your own photos of the lot");
              rowsOf.forEach(function (row) { var th = tallOf(row); need(th + 10); row.forEach(function (im, i) { var kk = Math.min(ow / im.width, 230 / im.height); page.drawImage(im, { x: M + i * (dw + 16), y: y - im.height * kk, width: im.width * kk, height: im.height * kk }); }); y -= th + 10; });
            }
          }

          /* ---- How customers get there: the access map, its places beside it, then the way in ---- */
          var wayTo = S && Y && Y.of(r), walkMap = wayTo && S.wayMap(r, S.bizOf(r, no), S.wayViews(r).length ? S.wayViews(r)[0].id : "foot");
          if (walkMap) {
            var views = S.wayViews(r), placesBy = Y.places(r, S.bizOf(r, no)), shown = {}; walkMap.pins.forEach(function (q) { shown[q.n] = 1; });
            section(Y.head(r), 330);
            var am = 296, ax = M + am + 16, aw = full - am - 16, ay = y;
            picture(M, y, am, am, { half: walkMap.half, map: walkMap.map, gap: walkMap.gap, pins: walkMap.pins, labels: walkMap.roads.concat(walkMap.town ? [walkMap.town] : []), lean: String(walkMap.map.small || "").length > 15000 });
            ay -= textAt("Within a walk", ax, ay, aw, { size: 13, bold: true }) + 4;
            if (!placesBy.length) ay -= textAt("No school, market, church or shop is on the map within a 10-minute walk.", ax, ay, aw, { size: 10, color: mute });
            placesBy.forEach(function (x) {
              if (ay < y - am + 16) return;
              page.drawCircle({ x: ax + 6, y: ay - 7, size: 6, color: x.same ? bad : ink }); page.drawText(String(x.n), { x: ax + 6 - B.widthOfTextAtSize(String(x.n), 7) / 2, y: ay - 9.5, size: 7, font: B, color: rgb(1, 1, 1) });
              ay -= Math.max(16, textAt((clean(x.name).trim() || "(name not in Latin letters)") + ", " + x.min + " min", ax + 18, ay - 1, aw - 18, { size: 9.5 }) + 5);
            });
            y -= am + 6;
            note((walkMap.map.way ? "Thick orange: the way in from the main road. " : "") + (walkMap.map.walk ? "Pale orange: the streets within a 10-minute walk. " : "") + "Black numbers bring people" + (walkMap.pins.some(function (q) { return q.same; }) ? ", red ones sell the same" : "") + ". Walking at 75 m a minute. Roads: Overture Maps, OpenStreetMap contributors.");
            boxes(Y.tiles(r).map(function (t, i) { return { big: t.big, lines: [t.says], key: !i }; }));
            var fixes = Y.fix(r, lot); if (fixes.length) { sub("How to get a way in", Math.min(170, 16 + listH(fixes))); bullets(fixes); y -= 4; }
            var turns = Y.steps(r), whole = views.some(function (v) { return v.id === "whole"; }) && S.wayMap(r, null, "whole");
            if (whole) {
              var wm = Math.max(150, Math.min(200, y - FOOT - 60)), wx = M + wm + 16, ww = full - wm - 16, wy; need(wm + 40); sub("The way in from the main road"); wy = y;
              picture(M, y, wm, wm, { half: whole.half, map: { water: whole.map.water, stream: whole.map.stream, small: whole.map.small, mid: whole.map.mid, main: whole.map.main, way: whole.map.way }, labels: whole.roads.concat(whole.town ? [whole.town] : []), lean: String(whole.map.small || "").length > 9000 });
              [[(wayTo.main || {}).name || "The main road", (wayTo.main || {}).label || ""]].concat(turns.map(function (s) { return [s.name, Y.dist(s.m)]; }), [["The spot", Y.open(wayTo) ? "" : "the last " + Y.dist((wayTo.road || {}).m) + " has no road"]]).slice(0, 9).forEach(function (q, i, all) {
                page.drawCircle({ x: wx + 4, y: wy - 7, size: 3, color: i === all.length - 1 ? accent : ink }); if (i < all.length - 1) page.drawLine({ start: { x: wx + 4, y: wy - 11 }, end: { x: wx + 4, y: wy - 24 }, thickness: 0.8, color: grey });
                var qh = textAt(q[0] + (q[1] ? ", " + q[1] : ""), wx + 16, wy - 1, ww - 16, { size: 10, bold: i === all.length - 1 }); wy -= Math.max(20, qh + 6);
              });
              y -= wm + 12;
            }
            if (placesBy.length) table([{ label: "", w: 20 }, { label: "Name", w: 165, bold: true }, { label: "Who it brings", w: full - 290 }, { label: "Walk (m)", w: 50, align: "r" }, { label: "  For you", w: 55 }],
              placesBy.map(function (x) { return [String(x.n), x.name, x.label + ". " + x.brings + ".", num(x.m), { text: "  " + (x.same ? "Rival" : "Helps"), color: x.same ? bad : ok, bold: true }]; }), { size: 8.5, close: true, flow: true, title: "Who is within a 10-minute walk, nearest first", caption: "The last column is for " + nice((S.bizOf(r, no) || {}).name || "this business").toLowerCase() + ". From the open map, at most two of a kind; a few may have moved or closed." });
            var life = Y.lively(r), pass = Y.passing(r), look = Y.watch(r, lot);
            if (life) text(life.text, { size: 10, after: 4 }); if (pass) text(pass, { size: 10, after: 8 });
            if (look.length) { sub("Check on your visit", Math.min(170, 16 + listH(look))); bullets(look); y -= 4; }
          }

          /* ---- The customer's own place: whose it is, what each way of using it costs, and the steps ---- */
          var PN = window.ESREALTY_LR_PLAN || null, PL = window.ESREALTY_LR_PLACE || null, bp = S && PN && bizAll.length ? S.bizOf(r, no) : null;
          if (bp && PL && PL.of(lot).on) {
            var ip = S.inputsOf(r, no, lot, bp), ways = PN.ways(bp, p.region, lot, ip), topWay = ways.reduce(function (t, w) { return w.no ? t : Math.max(t, w.total); }, 1), road = PN.steps(bp, lot, ip), look = PN.watch(r, bp, lot, ip), asked = PL.of(lot).tenure === "buy" ? C.amount(lot.price) : 0;
            section(PN.head(bp, lot, ip), 260);
            boxes(PN.facts(lot).map(function (x) { return { big: x[1], lines: x[2] ? [x[2]] : [] }; }));
            if (ways.length) table([{ label: "Way", w: 130, bold: true }, { label: "", w: full - 400 }, { label: "Building work", w: 145, align: "r" }, { label: "Money to open", w: 125, align: "r" }],
              ways.map(function (w) { return [w.name + (w.mine ? " (your plan)" : ""), { bar: w.no ? 0 : w.total / topWay, color: w.mine ? accent : grey }, w.no ? w.no : w.low ? PN.span(w.low, w.high) : w.work ? PN.peso(w.work) : "None", { text: w.no ? "Not possible" : PN.peso(w.total), bold: true }]; }),
              { title: "What each way costs for " + (BR ? BR.a(bp) : nice(bp.name).toLowerCase()), caption: "Money to open: setup, building work, permits" + (ip.rent ? ", rent deposit" : "") + C.kept(ip) + "." + (asked ? " The price of the property, " + PN.peso(asked) + ", is extra." : "") + " Building costs: " + C.RATE_SRC + ". Ask for three quotes." });
            if (road.length) table([{ label: "Step", w: 120, bold: true }, { label: "What to do", w: full - 320 }, { label: "Cost", w: 105 }, { label: "Time", w: 95 }], road.map(function (x) { return [x.n + ". " + x.name, x.text, x.cost || "-", x.time || "-"]; }), { size: 9, title: road.length + " steps before you open", flow: true });
            if (look.length) table([{ label: "Settle first", w: 120, bold: true }, { label: "Why", w: full - 250 }, { label: "Source", w: 130 }], look.map(function (x) { return [x.level === "problem" ? { text: x.name, color: bad, bold: true } : x.name, x.text, x.by || "-"]; }), { size: 9, flow: true });
            text("This compares costs. It does not say which use of the property is best. That advice must be signed by a licensed professional.", { size: 9.5, after: 6 });
          }

          /* ---- What the floor or the lot has room for: the lot to scale, its pieces beside it, then what to ask ---- */
          var D = window.ESREALTY_LR_LAND || null, landLot = S && D ? S.lotNow(no, lot) : lot, tapped = S && D ? S.mine(no).land : null, P0 = S && D && D.plan(r, landLot, tapped);
          var inFloor = S && D ? D.floorOf(lot) : null, floors = inFloor ? D.floorRows(r, lot) : [];
          if (inFloor) {
            var most = floors.reduce(function (t, x) { return x.why === "ground" ? t : Math.max(t, x.usual); }, inFloor.sqm), noRoom = D.kinds(lot).no;
            if (!floors.length) section(D.floorHead(lot), 60);
            else sectionTable(D.floorHead(lot), [{ label: "Business", w: 150, bold: true }, { label: "", w: full - 400 }, { label: "Smallest", w: 70, align: "r" }, { label: "Usual", w: 70, align: "r" }, { label: "In your space", w: 110, align: "r" }],
              floors.map(function (x) { return [nice(x.key) + (x.asked ? " (your idea)" : ""), { bar: x.why === "ground" ? 0 : x.usual / most, color: x.level === 0 ? grey : accent }, D.say(x.least), D.say(x.usual), x.why === "ground" ? "Needs open ground" : { text: ["Too big", "Tight", "Fits"][x.level] || "-", color: [bad, ink, ok][x.level] || ink, bold: true }]; }),
              { title: "Floor space each business takes", caption: "Your space: " + D.roomText(lot) + ". Space: published shop and fit-out sizes where they exist, else our estimate. This checks space only, not which use is best." });
            if (noRoom.length) text("No room here for: " + noRoom.map(function (q) { return nice(q).toLowerCase(); }).join(", ") + ".", { size: 9.5, color: mute, after: 8 });
          }
          if (P0) {
            section(inFloor ? "The land around the building" : D.head(r, landLot, tapped), 320);
            var tone = { shop: accent, build: rgb(0.27, 0.24, 0.21), open: rgb(0.91, 0.77, 0.69), grow: ok, cars: line, left: rgb(1, 1, 1) }, onDark = { shop: 1, build: 1, grow: 1 };
            var pw = 230, ph = 270, k = Math.min(pw / P0.w, ph / P0.d), lw = P0.w * k, lh2 = P0.d * k, x0 = M + (pw - lw) / 2, base = y - lh2, tx = M + pw + 20, tw = full - pw - 20, ty = y;
            P0.blocks.forEach(function (q) {
              page.drawRectangle({ x: x0 + q.x * k + 0.6, y: base + q.y * k + 0.6, width: Math.max(0.5, q.w * k - 1.2), height: Math.max(0.5, q.h * k - 1.2), color: tone[q.set] });
              if (q.n) { var t = String(q.n); page.drawText(t, { x: x0 + (q.x + q.w / 2) * k - B.widthOfTextAtSize(t, 10) / 2, y: base + (q.y + q.h / 2) * k - 3.5, size: 10, font: B, color: onDark[q.set] ? rgb(1, 1, 1) : ink }); }
            });
            page.drawRectangle({ x: x0, y: base, width: lw, height: lh2, borderColor: ink, borderWidth: 1.2 });
            var rt = P0.land.noRoad ? "No road yet" : "Road in front";
            page.drawRectangle(Object.assign({ x: M, y: base - 19, width: pw, height: 15 }, P0.land.noRoad ? { borderColor: bad, borderWidth: 1, borderDashArray: [4, 3] } : { color: line })); page.drawText(rt, { x: M + pw / 2 - B.widthOfTextAtSize(rt, 9) / 2, y: base - 15, size: 9, font: B, color: P0.land.noRoad ? bad : ink });
            var bm = D.bar(P0.w), bx = x0; page.drawLine({ start: { x: bx, y: base - 28 }, end: { x: bx + bm * k, y: base - 28 }, thickness: 1.2, color: ink }); page.drawText(num(bm) + " m", { x: bx + bm * k + 5, y: base - 31, size: 8.5, font: F, color: ink });
            P0.blocks.filter(function (q) { return q.n; }).forEach(function (q) {
              page.drawRectangle({ x: tx, y: ty - 13, width: 14, height: 14, color: tone[q.set], borderColor: grey, borderWidth: q.set === "left" ? 0.8 : 0 }); page.drawText(String(q.n), { x: tx + 7 - B.widthOfTextAtSize(String(q.n), 9) / 2, y: ty - 9.5, size: 9, font: B, color: onDark[q.set] ? rgb(1, 1, 1) : ink });
              ty -= textAt(D.blockName(q, nice) + ", about " + D.say(D.round(q.sqm)), tx + 21, ty, tw - 21, { size: 10, bold: true });
              ty -= textAt(D.blockSays(q, P0, r), tx + 21, ty, tw - 21, { size: 8.5, color: mute }) + 6;
            });
            y = Math.min(base - 38, ty) - 4;
            note((P0.thick ? "The lot is to scale; the smallest uses are drawn larger so you can see them. " : "Drawn to scale. ") + (P0.given ? "The width is your " + num(P0.front) + " m of road front." : "The shape is a guess, because the road front " + (P0.badFront ? "does not match the size." : "was not given.")) + " Tap other uses on the report page, then download this PDF again.");
            boxes([{ big: (P0.exact ? "" : "About ") + D.say(P0.sqm), lines: ["as big as " + D.like(P0.sqm)], key: true }, { big: P0.used + "%", lines: ["of the land is used in this picture"] }, { big: String(D.kinds(landLot).fit.length + D.kinds(landLot).tight.length), lines: ["of " + D.kinds(landLot).all + " kinds of business fit this size"] }]);
            text("This checks space only. It does not say which use of the land is best. That advice must be signed by a licensed professional: ask SEA ESTATES for a Reviewed Land Use Study.", { size: 9.5, after: 6 });
            var able = P0.uses.filter(function (u) { return u.level > 0; });
            if (able.length) table([{ label: "Use", w: 120, bold: true }, { label: "Usual space", w: 70, align: "r" }, { label: "On the map, 1 km", w: 62, align: "r" }, { label: "Searches a month", w: 62, align: "r" }, { label: "  Check first", w: full - 314 }],
              able.map(function (u) { return [u.name + (P0.on.indexOf(u.id) !== -1 ? " (in the picture)" : ""), D.say(u.u.block), u.here == null ? "-" : num(u.here), u.searches == null ? "-" : num(u.searches), (u.why ? u.why + ". " : "") + u.u.first]; }),
              { size: 8.5, close: true, flow: true, title: "Uses that need land and fit this lot", caption: "Space: published court, fit-out, station and school sizes where they exist, else our estimate. A dash means no figure." });
            var law = D.rules(r, landLot); if (law.length) table([{ label: "Rule to ask about", w: 120, bold: true }, { label: "What it means", w: full - 270 }, { label: "Source", w: 150 }], law.map(function (q) { return [q.name, q.text, q.by]; }), { size: 8.5, close: true });
            if (P0.sqm >= 1000 && !P0.land.town) table([{ label: "Crop", w: 130, bold: true }, { label: "", w: full - 230 }, { label: "Pesos a hectare", w: 100, align: "r" }], D.CROPS.map(function (c) { return [c.name, { bar: Math.max(0, c.net) / D.CROPS[0].net, color: ok }, (c.net < 0 ? "-" : "") + num(Math.abs(c.net))]; }), { size: 8.5, close: true, title: "What farms have left after costs, for each hectare in a year", caption: D.CROPS_BY + ". Averages of many farms, not a promise." });
          }

          /* ---- The proof: one finding per section ---- */
          if (y - FOOT < 400) newPage(); // the part before can leave most of a page free
          section(Hd.biz, 200);
          text((lighter ? "This lighter report sorts businesses by the people who live within a walk. It does not compare the shops nearby: count them on foot with the count sheet that follows." : "A business ranks high when few like it are nearby and families nearby spend enough on it.") + (SH && bizAll.some(function (b) { return b.may_close; }) ? " " + SH.SLOW : ""), { size: 10, color: mute, after: 8 });
          if (bizAll.length && !cmpDone) compare();
          // Where the sheet needs a page of its own, the businesses come first: no page holds a headline and one line.
          var sheetNow = lighter && (!cmpDone || countSheet(true)); if (sheetNow) countSheet();
          bizAll.forEach(function (b, i) {
            var rivals = (b.rivals || []).slice(0, 8).map(function (x, k) { return (S && S.spot(x.at) ? (k + 1) + ". " : "") + (clean(x.name).trim() || "(name not in Latin letters)") + " " + x.km + " km" + (x.rating ? " (rated " + x.rating + ")" : "") + (SH && SH.tag(x) ? " (" + SH.tag(x) + ")" : ""); }).join("; ");
            var known = SH ? clean(SH.lines(b, true).join(" ")).trim() : "";
            var costs = (b.cost_notes || []).map(function (x) { return x.label + ": " + x.value + (x.source ? " [" + x.source + "]" : ""); }).join("; ");
            var here = Number(b.here) || 0, usual = Number(b.usual) || 0, most = Math.max(here, usual, 1);
            var gap = gapOf(b), lv = lighter ? levelOf(b) : null;
            // The lighter report shows the people within the walk against what one shop of this kind usually has.
            if (lv != null) gap = ["Too few people", "People on the low side", "Enough people"][lv];
            var place = b.kind ? "Best place for it: " + b.kind + "." + (b.searches_month != null ? " Online searches a month: " + num(b.searches_month) + (b.search_area ? " (" + b.search_area + ")" : "") + "." : "") : "";
            var h = 50 + (b.note ? heightOf(b.note, 10, full - 24) + 1 : 0) + (rivals ? heightOf("Nearest rivals: " + rivals, 9.5, full - 24) + 1 : 0) + (known ? heightOf(known, 9.5, full - 24) + 1 : 0) + (place ? heightOf(place, 9.5, full - 24) + 1 : 0) + (costs ? heightOf("Costs we assumed: " + costs, 9.5, full - 24) + 1 : 0) + 14;
            need(Math.min(h, BODY));
            page.drawCircle({ x: M + 8, y: y - 8, size: 8, color: i === 0 ? accent : soft });
            var rk = String(i + 1); page.drawText(rk, { x: M + 8 - B.widthOfTextAtSize(rk, 9) / 2, y: y - 11.2, size: 9, font: B, color: i === 0 ? rgb(1, 1, 1) : ink });
            var nm = clean(nice(b.name));
            page.drawText(nm, { x: M + 24, y: y - 12, size: 12, font: B, color: ink });
            var side = (b.spending_month ? pesos(b.spending_month) + " a month in reach" : "") + (b.share_needed_low != null ? "   " + b.share_needed_low + "% to " + b.share_needed_high + "% needed" : "");
            var good = lv != null ? lv === 2 : here <= usual && !unsure(b);
            if (good) tick(M + 24 + B.widthOfTextAtSize(nm, 12) + 10, y - 3);
            page.drawText(gap, { x: M + 24 + B.widthOfTextAtSize(nm, 12) + (good ? 24 : 10), y: y - 11.5, size: 9, font: B, color: good ? ok : mute });
            if (side) page.drawText(side, { x: W - M - F.widthOfTextAtSize(side, 9.5), y: y - 11.5, size: 9.5, font: F, color: ink });
            y -= 24;
            var half = (full - 24) / 2 - 8, lab1 = "Here, " + b.radius_km + " km", v1 = num(here), v2 = clean(b.usual) + (b.usual_low != null ? " (" + b.usual_low + " to " + b.usual_high + ")" : ""), lab2 = "Usual";
            if (lv != null && b.people_typical) { lab1 = "People"; lab2 = "Usual"; here = Number(b.people_here) || 0; usual = Number(b.people_typical) || 0; most = Math.max(here, usual, 1); v1 = num(here); v2 = num(usual); }
            page.drawText(lab1, { x: M + 24, y: y - 9, size: 9, font: F, color: mute });
            bar(M + 24 + 58, y - 5.5, half - 58 - 22, here / most);
            page.drawText(v1, { x: M + 24 + half - 16, y: y - 9, size: 9.5, font: B, color: ink });
            var x2 = M + 24 + half + 16;
            page.drawText(lab2, { x: x2, y: y - 9, size: 9, font: F, color: mute });
            var vw = B.widthOfTextAtSize(v2, 9.5); // the figure ends at the margin; the bar takes what is left
            bar(x2 + 34, y - 5.5, half - 34 - Math.max(58, vw + 10), usual / most, grey);
            page.drawText(v2, { x: W - M - vw, y: y - 9, size: 9.5, font: B, color: ink });
            y -= 18;
            if (b.note) text(b.note, { size: 10, indent: 24, after: 1 });
            if (rivals) text((!b.here && (b.rivals || []).length === 1 ? "Nearest one: " : "Nearest rivals: ") + rivals, { size: 9.5, indent: 24, color: mute, after: 1 });
            if (known) text(known, { size: 9.5, indent: 24, color: mute, after: 1 });
            if (place) text(place, { size: 9.5, indent: 24, color: mute, after: 1 });
            if (costs) text("Costs we assumed: " + costs, { size: 9.5, indent: 24, color: mute, after: 1 });
            y -= tight ? 3 : 6; if (i < bizAll.length - 1) page.drawLine({ start: { x: M, y: y }, end: { x: W - M, y: y }, thickness: 0.4, color: line }); y -= tight ? 5 : 8;
          });
          if (lighter && !sheetNow) countSheet();

          /* Where the rivals stand: a large map of the customer's own idea (or the best one), its rivals
           * listed beside it, and the other businesses as small maps under it. */
          var mapped = bizAll.map(function (b) { return { b: b, f: S && maps ? S.frame(b, maps) : null }; }).filter(function (q) { return q.f; });
          if (mapped.length) {
            var first = S.bizOf(r, no), lead = mapped.filter(function (q) { return q.b === first; })[0] || mapped[0], rest = mapped.filter(function (q) { return q !== lead; }).slice(0, 8), lean = String((near || {}).small || "").length > 15000;
            var says = function (b) { var here = Number(b.here) || 0; return here ? here + " within " + reach(b.radius_km) : "None in " + reach(b.radius_km) + (b.rivals && b.rivals[0] ? ", nearest " + reach(b.rivals[0].km) : ""); };
            var one = function (q, x, w, names) { var on = S.rivalsOn(q.b, q.f.half); picture(x, y, w, w, { half: q.f.half, map: q.f.map, lean: lean && !names, rings: [[Number(q.b.radius_km) * 1000, reach(q.b.radius_km)]], pins: on.named, others: on.others, labels: names ? S.labelsOn(q.f.map, q.f.half, on.named, 5, q.f.half < 700 ? q.f.map.roads : null) : [] }); return on; };
            var big = 296, mw = (full - 36) / 4, mh = mw + 28 + 12 * Math.max.apply(null, [1].concat(rest.map(function (q) { return wrap(nice(q.b.name), B, 9, mw).length; })));
            var under = 48 + (rest.length ? mh * Math.min(2, Math.ceil(rest.length / 4)) + 20 : 0), left = y - FOOT - 8 - under;
            if (left < big && left >= 180) big = left; // a slightly smaller map keeps it all on this page
            need(under + big - 14); sub("Where the competitors are");
            var on1 = one(lead, M, big, true), lx = M + big + 16, lw = full - big - 16, ly = y;
            ly -= textAt(nice(lead.b.name) + (lead.b.asked ? " (your idea)" : ""), lx, ly, lw, { size: 13, bold: true }) + 3; ly -= textAt(says(lead.b), lx, ly, lw, { size: 10, color: mute }) + 8;
            on1.named.forEach(function (x) {
              page.drawCircle({ x: lx + 6, y: ly - 7, size: 6, color: ink }); page.drawText(String(x.n), { x: lx + 6 - B.widthOfTextAtSize(String(x.n), 7) / 2, y: ly - 9.5, size: 7, font: B, color: rgb(1, 1, 1) });
              ly -= Math.max(16, textAt((clean(x.name).trim() || "(name not in Latin letters)") + ", " + reach(x.km), lx + 18, ly - 1, lw - 18, { size: 9.5 }) + 5);
            });
            if (on1.others.length) textAt("Small dots are " + on1.others.length + " more of the same kind.", lx, ly - 3, lw, { size: 9, color: mute });
            // The figures of the same business, at the foot of the column beside the map.
            // Heading and table stay on one page, so the heading is told how tall the table is.
            var facts = [lead.b.loose ? [num(lead.b.here), "on our map. Not compared in this lighter report, so count on foot"] : [num(lead.b.here), "here now. Similar places usually have " + usualOf(lead.b)], lead.b.spending_month ? [pesos(lead.b.spending_month), "spent on this each month by families in reach"] : null].filter(Boolean), fy = y - big + facts.length * 46;
            if (fy < ly - 10) facts.forEach(function (q) { page.drawText(clean(q[0]), { x: lx, y: fy - 16, size: 18, font: B, color: ink }); textAt(q[1], lx, fy - 20, lw, { size: 9.5, color: mute }); fy -= 46; });
            y -= big + 14;
            rest.forEach(function (q, i) {
              if (i % 4 === 0) need(mh);
              var x = M + (i % 4) * (mw + 12); one(q, x, mw);
              textAt(says(q.b), x, y - mw - 4 - textAt(nice(q.b.name), x, y - mw - 4, mw, { size: 9, bold: true }), mw, { size: 8, color: mute });
              if (i % 4 === 3 || i === rest.length - 1) y -= mh;
            });
            note("Shops that are not on the map are not shown. Map data: Overture Maps, OpenStreetMap contributors.");
          }

          var srcDate = function (re) { var m = (a.sources || []).filter(function (x) { return re.test(x.name); })[0]; return m ? clean(m.name) + (m.date ? ", " + clean(m.date) : "") : ""; };
          section(Hd.people, 70 + rings.length * 21);
          if (rings.length) {
            table([{ label: "Within", w: full - 300, bold: true }, { label: "Low", w: 100, align: "r" }, { label: "Likely", w: 100, align: "r" }, { label: "High", w: 100, align: "r" }],
              rings.map(function (x) { return [reach(x.km), num(x.low), { text: num(x.mid), bold: true }, num(x.high)]; }),
              { title: "People living near the spot", caption: "Figures from the population map, checked against a count of house-size roofs." });
          }
          var rc = people.roof_check;
          if (rc) {
            need(70 + (rc.note ? heightOf(rc.note, 10, full) : 0));
            sub(num(rc.roofs) + " house roofs within 1 km");
            var rmost = Math.max(rc.people_from_roofs, rc.people_on_map, 1);
            [["People by roofs", rc.people_from_roofs, accent], ["People on the map", rc.people_on_map, grey]].forEach(function (q) {
              page.drawText(q[0], { x: M, y: y - 9, size: 9.5, font: F, color: mute }); bar(M + 96, y - 5.5, 300, q[1] / rmost, q[2]);
              page.drawText(num(q[1]), { x: M + 406, y: y - 9, size: 9.5, font: B, color: ink }); y -= 16;
            });
            if (rc.note) text(rc.note, { size: 10, after: 10 }); else y -= 8;
          }
          if ((people.spending || []).length) {
            // One exhibit, not a chart and then a table of the same figures: the bar sits in the row.
            var spend = people.spending.slice().sort(function (m, n) { return n.km1 - m.km1; }), smost = spend[0].km1 || 1;
            table([{ label: "Spent on", w: 150, bold: true }, { label: "", w: full - 150 - 170 }, { label: "Within 500 m (P million)", w: 85, align: "r" }, { label: "Within 1 km (P million)", w: 85, align: "r" }],
              spend.map(function (x) { return [groupName(x.group), { bar: x.km1 / smost }, mil(x.m500), { text: mil(x.km1), bold: true }]; }),
              { title: "What families nearby spend each month, biggest first", caption: "The bar shows spending within 1 km." + (srcDate(/Expenditure|spending/i) ? " Source: " + srcDate(/Expenditure|spending/i) + ", for the households in reach." : "") });
          }

          var D = window.ESREALTY_LR_DEMAND || null, dRows = S && D ? S.demandRows(r, no, lot) : [];
          if (dRows.length) {
            sectionTable(D.head(dRows, nice), [{ label: "Business", w: full - 5 * 76, bold: true }].concat(D.SIGNS.map(function (q) { return { label: q[1], w: 76 }; }), [{ label: "Together", w: 76 }]),
              dRows.map(function (x) { return [nice(x.name) + (x.asked ? " (your idea)" : "")].concat(D.SIGNS.map(function (q) { return { sig: x.s[q[0]].level }; }), [{ sig: x.s.level }]); }),
              { title: "Signs of demand for each business", top: dRows.map(function (x) { return x.asked; }).indexOf(true),
                caption: "Searches: how often its word is typed into Google in the province. Money: what families in reach spend, shared between the shops there are, against what your plan sells. Room: how many there are against similar places. People: for a neighbourhood shop, the people within a walk against what shops of its kind usually have around them; for the others, a through road or crowd makers. Together is their plain average; it needs two signs or more." + (D.outside(r) ? " Buyers from outside the area are in none of these figures." : "") });
            var db = S.bizOf(r, no), ds = D.signs(r, db, S.inputsOf(r, no, lot, db)), dw = D.SIGNS.map(function (q) { return q[1] + ": " + ds[q[0]].text; });
            sub("Why, for " + nice(db.name).toLowerCase(), Math.min(170, 16 + listH(dw))); bullets(dw); y -= 4;
            var words = D.top(r, 12, dRows.filter(function (x) { return x.asked || x.name === db.name; }).map(function (x) { return x.name; }));
            if (words.length) table([{ label: "Rank", w: 36 }, { label: "Business", w: 150, bold: true }, { label: "Typed into Google", w: 140 }, { label: "", w: full - 36 - 150 - 140 - 80 }, { label: "Searches a month", w: 80, align: "r" }],
              words.map(function (x) { return [String(x.place), x.row.other ? x.row.name : nice(x.row.name), { text: x.row.word, color: mute }, { bar: x.part }, { text: num(x.row.n) + (x.cut ? "*" : ""), bold: true }]; }),
              { title: "What people in " + r.search.area + " search for most, out of " + D.list(r).length + " businesses and services", top: words.map(function (x) { return x.row.name; }).indexOf(db.name), close: true,
                caption: D.note(r) + (words[0].cut ? " * The first bar is cut short to fit." : "") });
          }

          var draws = BR ? BR.drivers(r, bb) : [];
          if (draws.length) {
            section(BR.driverHead(r), 300);
            var rad = 104, rcx = M + rad, rcy = y - rad, tx0 = M + 2 * rad + 26;
            BR.RINGS.slice().reverse().forEach(function (k) { page.drawCircle({ x: rcx, y: rcy, size: rad * k.r, color: k.km === 1 ? soft : undefined, borderColor: grey, borderWidth: 0.7, borderDashArray: [3, 3] }); });
            BR.RINGS.forEach(function (k) { var kt = k.km + " km", kw = F.widthOfTextAtSize(kt, 7.5); page.drawRectangle({ x: rcx - kw / 2 - 2, y: rcy + rad * k.r - 4, width: kw + 4, height: 9, color: rgb(1, 1, 1) }); page.drawText(kt, { x: rcx - kw / 2, y: rcy + rad * k.r - 2.5, size: 7.5, font: F, color: mute }); });
            page.drawCircle({ x: rcx, y: rcy, size: 5, color: accent });
            BR.layout(draws, 0.17).forEach(function (q, k) { var qx = rcx + rad * 0.95 * q.x, qy = rcy - rad * 0.95 * q.y, qt = String(q.n); page.drawCircle({ x: qx, y: qy, size: 7.5, color: draws[k].effect === "rival" ? bad : ink, borderColor: rgb(1, 1, 1), borderWidth: 1 }); page.drawText(qt, { x: qx - B.widthOfTextAtSize(qt, 8.5) / 2, y: qy - 3, size: 8.5, font: B, color: rgb(1, 1, 1) }); });
            var ty = y - 8;
            [["Big places bring buyers to the small shops beside them.", true], ["Only the ones inside the 1 km ring send people on foot. The ones farther out give jobs and wages to the people who live here, and a mall there also takes shoppers."], [BR.driverNote(r)], ["North is up. Near places are drawn with more room than far ones."]].forEach(function (q) { if (q[0]) ty -= textAt(q[0], tx0, ty, W - M - tx0, { size: 10, bold: q[1], color: q[1] ? ink : mute }) + 8; });
            y -= 2 * rad + 14;
            table([{ label: "", w: 20 }, { label: "Name", w: 130, bold: true }, { label: "Who it brings", w: full - 335 }, { label: "Distance (km)", w: 55, align: "r" }, { label: "  Direction", w: 60 }, { label: "For this business", w: 70 }],
              draws.map(function (x) { return [String(x.n), x.name, x.label + (x.ha >= 1 ? ", " + num(x.ha) + " hectares" : "") + ". " + x.brings + ".", x.km, "  " + (SIDE[x.side] || "-"), { text: x.says || "-", color: x.effect === "rival" ? bad : x.effect === "far" || !x.effect ? mute : ok, bold: x.effect !== "far" && !!x.effect }]; }),
              { title: "What drives the market within 5 km, nearest first", caption: "The marks are for " + BR.a(bb) + ". From the open map; a few places may have moved or closed." });
          }

          var tr = r.traffic, tRows = S && tr ? S.trafficRows(r) : null;
          if (tRows && (tRows.rows.length || ((tr.draws || []).length && !draws.length && !r.access))) {
            if (!tRows.rows.length) section(S.trafficHead(r), 160);
            else {
              sectionTable(S.trafficHead(r), [{ label: "Road", w: 140, bold: true }, { label: "", w: 105 }, { label: "", w: full - 415 }, { label: "Vehicles a day", w: 90, align: "r" }, { label: "In the busiest hour", w: 80, align: "r" }],
                tRows.rows.map(function (x) { var one = x.low === x.high; return [x.name, { text: x.sub, color: mute }, { bar: x.basis === "none" ? 0 : Math.max(0.02, x.high / tRows.top), from: one ? 0 : x.low / tRows.top, color: x.road ? accent : grey }, { text: x.basis === "none" ? "Not published" : x.text.replace(/ a day$/, ""), bold: true }, x.rush || "-"]; }),
                { title: "Average traffic", caption: (tRows.rows.some(function (x) { return !x.road; }) ? "Grey bars are real counts on national roads, to compare with. " : "") + (tRows.rows.some(function (x) { return x.rush; }) ? "A busy hour holds about 7% to 12% of a day." : "") });
              var once = {}, how = tRows.rows.map(function (x) { return x.source; }).filter(function (t) { return t && !once[t] && (once[t] = 1); }).map(function (t) { return t.replace(" Count it yourself below.", ""); });
              if (tRows.rows.some(function (x) { return x.basis === "counts"; })) how.push("We tested the estimate on " + ((tr.tested || {}).counts || 65) + " places with a real count: 7 in 10 fell inside the range shown.");
              how.push("Nobody counted this exact spot. Your own count is better than any estimate."); bullets(how); y -= 4;
            }
            var cs = S.countSays(my.count);
            if (cs) { sub("Your own count" + (my.count.on ? ", " + day(my.count.on.slice(0, 10)) + " at " + my.count.on.slice(11) : ""), 80); boxes([{ big: num(cs.car), lines: ["cars, vans, jeepneys and trucks an hour"] }, { big: num(cs.moto), lines: ["motorcycles and tricycles an hour"] }, { big: num(cs.walk), lines: ["people walking an hour"] }, { big: num(cs.low) + " to " + num(cs.high), lines: ["vehicles a day, if that was a busy hour"], key: true }]); }
            if ((tr.draws || []).length && !draws.length && !r.access) table([{ label: "Name", w: full - 280, bold: true }, { label: "Kind", w: 110 }, { label: "Distance (m)", w: 80, align: "r" }, { label: "  Direction", w: 90 }], tr.draws.map(function (x) { return [x.name, tidy(x.kind), num(x.m), "  " + (SIDE[x.side] || x.side || "-")]; }), { title: "What brings people here, within 1 km", caption: "From the map, the nearest of each kind. A few may be placed wrongly, so check them on your visit." });
          }

          section(Hd.place, 140);
          if ((loc.land_cover || []).length) {
            need(26 + loc.land_cover.length * 16);
            sub("What covers the land within 1 km");
            loc.land_cover.slice().sort(function (m, n) { return n.pct_1km - m.pct_1km; }).forEach(function (x) {
              page.drawText(clean(groupName(x.name)), { x: M, y: y - 9, size: 9.5, font: F, color: mute }); bar(M + 70, y - 5.5, 330, x.pct_1km / 100);
              page.drawText(x.pct_1km + "%", { x: M + 410, y: y - 9, size: 9.5, font: B, color: ink }); y -= 16;
            });
            y -= 2; note(srcDate(/land cover/i) ? "Source: " + srcDate(/land cover/i) + "." : "");
          }
          // The plain facts stay together when the page has room for them.
          need(Math.min(170, 20 * ((loc.slope_pct != null) + (loc.height_m != null) + (loc.buildings_1km != null) + (loc.roads || []).length)));
          if (loc.slope_pct != null) kv("Average slope", loc.slope_pct + "%");
          if (loc.height_m != null) kv("Height above sea level", num(loc.height_m) + " m");
          if (loc.buildings_1km != null) kv("Buildings within 1 km", num(loc.buildings_1km));
          (loc.roads || []).forEach(function (x, i) { kv(i === 0 ? "Nearest road" : "Next road", x.name + ", " + num(x.m) + " m away"); });
          if ((loc.neighbours || []).length) {
            y -= 6;
            table([{ label: "Name", w: full - 280, bold: true }, { label: "Kind", w: 110 }, { label: "Distance (m)", w: 80, align: "r" }, { label: "  Direction", w: 90 }],
              loc.neighbours.slice().sort(function (m, n) { return m.m - n.m; }).map(function (x) { return [x.name, x.kind ? tidy(x.kind) : "-", num(x.m), "  " + (x.side || "-")]; }), { title: "What is beside it, nearest first" });
          }
          bullets(loc.notes || []);
          if ((r.what_if || []).length) {
            sub("What could change at this spot", 60);
            r.what_if.forEach(function (x) {
              var th = heightOf(x.text, 10, full - 16) + 20; need(th);
              page.drawRectangle({ x: M, y: y - th + 6, width: 3, height: th - 6, color: x.tone === "up" ? ok : x.tone === "down" ? bad : grey });
              textAt(x.name, M + 14, y, full - 16, { size: 10, bold: true }); y -= 14; text(x.text, { size: 10, indent: 14, after: 6 });
            });
          }

          if (S && C && bizAll.length) moneyPart();

          var eco = BR ? BR.economy(r) : [];
          if (eco.length) {
            var facts = [[{ label: "Figure", w: 70 }, { label: "What it is", w: 190, bold: true }, { label: "What it means for you", w: full - 260 }], eco.map(function (x) { return [{ text: x.big, bold: true }, x.label.charAt(0).toUpperCase() + x.label.slice(1), x.means]; }), { title: "The economy around the spot", close: true, caption: "From the statistics office and the central bank. The dates are beside each figure." }];
            section(BR.economyHead(r), table(facts[0], facts[1], facts[2], "height"));
            table(facts[0], facts[1], facts[2]);
          }
          if (BR) {
            var papers = [[{ label: "Paper", w: 135, bold: true }, { label: "Where", w: 125 }, { label: "Cost and time", w: 100 }, { label: "Why", w: full - 360 }], BR.papers(r, bb, lot).map(function (x) { return [x.what, x.where, x.cost, x.why]; }), { title: "In this order", caption: "Fees and days change, so ask each office. We did not check any paper of this lot." }];
            section("Papers to get before you spend", Math.min(BODY - 60, table(papers[0], papers[1], papers[2], "height")));
            table(papers[0], papers[1], papers[2]);
            table([{ label: "Check", w: 125, bold: true }, { label: "What to do", w: 210 }, { label: "Why", w: full - 335 }], BR.others(r, bi).map(function (x) { return [x.name, x.ask, x.why]; }), { title: "What no map can tell you", caption: "Shares of firms: World Bank Enterprise Survey, Philippines, 2023." });
          }

          section(Hd.next, 120);
          if (ch.next_step) {
            var nh = heightOf(ch.next_step, 10.5, W - 2 * M - 24) + 34;
            need(nh);
            page.drawRectangle({ x: M, y: y - nh + 6, width: W - 2 * M, height: nh - 4, color: soft });
            y -= 10; text("Your next step", { bold: true, size: 11, indent: 12, after: 3 }); text(ch.next_step, { indent: 12, width: W - 2 * M - 24, after: 14 });
          }
          if ((ch.visit_checklist || []).length) {
            sub("Site-visit checklist");
            ch.visit_checklist.forEach(function (s) { need(heightOf(s, 10.5, W - 2 * M - 18) + 4); page.drawRectangle({ x: M, y: y - 11, width: 9, height: 9, borderColor: ink, borderWidth: 0.8 }); text(s, { indent: 18, after: 4 }); });
            y -= 4;
          }
          // The competitors by name, to tick on the visit: the map is slow to drop a shop that closed.
          var look = (bizAll.filter(function (b) { return b.asked; })[0] || bizAll[0] || {}), seeAll = (look.rivals || []).filter(function (x) { return clean(x.name).trim() && Number(x.km) <= Number(look.radius_km); }).slice(0, 8);
          if (seeAll.length) {
            sub("Are these still open? " + nice(look.name), 20 + Math.ceil(seeAll.length / 2) * 20);
            var cw = (full - 20) / 2;
            for (var li = 0; li < seeAll.length; li += 2) {
              need(20);
              [0, 1].forEach(function (c) {
                var x = seeAll[li + c]; if (!x) return; var x0 = M + c * (cw + 20), dist = reach(x.km), nm = wrap(clean(x.name).trim(), F, 10, cw - 128)[0];
                page.drawText(nm, { x: x0, y: y - 10, size: 10, font: F, color: ink });
                ["Open", "Closed"].forEach(function (w, k) { var bx = x0 + cw - 88 + k * 42; page.drawRectangle({ x: bx, y: y - 11, width: 8, height: 8, borderColor: ink, borderWidth: 0.7 }); page.drawText(w, { x: bx + 11, y: y - 10, size: 8.5, font: F, color: mute }); });
                page.drawText(dist, { x: x0 + cw - 94 - F.widthOfTextAtSize(dist, 8.5), y: y - 10, size: 8.5, font: F, color: mute });
              });
              y -= 18;
            }
            y -= 6;
          }
          if ((ch.avoid || []).length) { sub("What to avoid", listH(ch.avoid)); bullets(ch.avoid); y -= 4; }
          if ((ch.land_facts || []).length) { sub("Facts about the land", listH(ch.land_facts)); bullets(ch.land_facts); y -= 4; }

          /* ---- About this report: what the customer told us, how to read it, limits, sources ---- */
          var o = order || {}, g = o.goal || {}, told = Object.assign({}, o.lot || {}, o.facts || {}), said = [];
          if (order && (g.mode || Object.keys(told).length)) {
            said.push(["Your question", g.mode === "idea" ? "Is my business idea good here?" : "What business fits here?"]);
            if (g.mode === "idea" && (g.ideas || []).length) said.push(["Your business idea", g.ideas.filter(Boolean).join("; ")]);
            if (g.about) said.push(["What you will sell or offer", g.about]);
            if (g.experience) said.push(["Run this kind of business before", g.experience]);
            Object.keys(LOT_LABEL).forEach(function (k) { if (told[k]) said.push([LOT_LABEL[k], asSaid(told, k)]); });
          }
          var saidH = Math.min(260, Math.ceil(said.length / 2) * 25);
          section("About this report", said.length ? 30 + saidH : 140);
          if (said.length) {
            need(40 + saidH); sub("What you told us");
            kv2(said);
            y -= 6;
          }
          need(60 + (v.score_parts || []).length * 22);
          sub("How to read this report");
          text(lighter ? "This is the lighter report, for a spot where the shops on our map cannot carry a comparison. It sorts businesses by the people who live within a walk: enough, on the low side, or too few. It names no gap and gives no score." : "The score is out of 100. It adds four parts of 25 points each.", { after: 4 });
          (v.score_parts || []).forEach(function (sp) { var m = PART[sp.name] || [sp.name, ""]; kv(m[0] + ": " + sp.points + " of " + sp.max, m[1] || "-"); });
          y -= 4;
          bullets([
            "The report is for micro businesses, up to nine workers. Their customers walk, so people, spending and competitors are counted within 1 km or less.",
            lighter ? "Shops are shown as our map holds them, and drugstores from the government's licence list as well. They are compared with nothing here. Count them on foot with the count sheet." : "Competitors are businesses of the same kind on the map inside the distance shown. \"Usual\" is how many of them similar places show for this many people.",
            "Spending is what the families inside that distance spend on that kind of goods in a month, from the national family spending survey.",
            "People figures come from a population map and from a count of house-size roofs. Where the two differ, the report says which one to trust.",
            "How sure we are tells you how complete the map is here. A person checks the report against Google Maps before it is sent."
          ]);
          y -= 4;
          if (BR) table([{ label: "Question", w: 130, bold: true }, { label: "Why it matters", w: 190 }, { label: "Where that comes from", w: full - 320 }], ten.map(function (x) { return [x.q, BR.WHY[x.id][0], { text: BR.WHY[x.id][1], color: mute }]; }), { size: 9, title: "Why these eleven questions" });
          if ((ch.limits || []).length) { sub("Limits of this report", listH(ch.limits)); bullets(ch.limits); }
          if (S && C && !costsShown) startSources();
          if ((a.sources || []).length) { y -= 6; var srcLine = a.sources.map(function (src) { return src.name + (src.date ? " (" + src.date + ")" : ""); }).join("; ") + "."; sub("Where the figures come from", heightOf(srcLine, 9.5, full) + 8); text(srcLine, { size: 9.5, color: mute, after: 4 }); }

          doc.setTitle("Location Business Report " + clean(a.order_no));
          doc.setAuthor("SEA ESTATES");
          return { doc: doc, lastFill: (TOP - y) / BODY };
        });
      }); }
      return build(false).then(function (first) {
        if (first.doc.getPageCount() < 3 || first.lastFill >= 0.4) return first;
        return build(true).then(function (second) { return second.doc.getPageCount() < first.doc.getPageCount() ? second : first; });
      }).then(function (made) {
        var no = clean((report.about || {}).order_no || "sample");
        return made.doc.save().then(function (bytes) { return { bytes: bytes, name: "SEA-ESTATES-location-report-" + no + ".pdf", type: "application/pdf", pages: made.doc.getPageCount() }; });
      });
    });
  }

  /* The calculator as a working sheet: change a figure in column B and every line under it follows. The
   * sums are the ones of js/location_money.js, written as spreadsheet formulas. */
  function calculatorSheet(X, C, b, i) {
    var build, f = X.formula, load = C.STAFF_LOAD, keep = ((Number(b.here) || 0) + 1) / ((Number(b.here) || 0) + 2), per = i.monthly ? " a month" : " a day";
    // The boxes of the calculator that have no row of their own here are summed into the row they belong to, and listed at the end.
    var add = function (list) { return (list || []).reduce(function (t, x) { return t + (Number(x.pesos) || 0); }, 0); }, setup = i.setup + (i.stock || 0) + (i.signs || 0) + add(i.once), other = i.other + (i.net || 0) + (i.supplies || 0) + (i.ads || 0) + (i.loan || 0) + (i.own || 0) + add(i.month);
    var permits = i.permits == null ? C.PERMITS : i.permits, ahead = i.deposit == null ? 3 : i.deposit, wait = i.reserve == null ? 3 : i.reserve, borrow = i.borrow || 0;
    var v = { bills: i.rent + i.staff * i.wage * 26 * load + other }; build = Number(i.build) || 0; v.total = setup + build + permits + ahead * i.rent + wait * v.bills; v.put = Math.max(0, v.total - borrow); v.each = i.sale * (1 - i.goods / 100);
    var rows = [["Setup, equipment and first stock, pesos", setup], [i.unit.charAt(0).toUpperCase() + i.unit.slice(1) + "s" + per, i.qty], ["Price for each " + i.unit + ", pesos", i.sale], ["Cost of goods, % of the price", i.goods], ["Rent a month, pesos", i.rent], ["Paid staff", i.staff], ["Wage a day for each, pesos", i.wage], ["All other bills a month, pesos", other], [i.monthly ? "Leave at 1" : "Days open a month", i.days], ["Building or renovation, pesos", build],
      ["Worked out from the figures above"], ["Bills a month", f("B6+B7*B8*26*" + load + "+B9", v.bills)], ["Money at risk to open", f("B2+B11+" + permits + "+" + ahead + "*B6+" + wait + "*B13", v.total)], ["Left from each sale", f("B4*(1-B5/100)", v.each)], ["Sales" + per + " that cover the bills", f("IF(B15*B10>0,B13/(B15*B10),\"none\")", v.each * i.days > 0 ? v.bills / (v.each * i.days) : "none")], [],
      ["Three ways it can go", "Sales" + per, "Sales a month, pesos", "Left each month, pesos", "Months to get the money back"]];
    var line = function (label, qty, sum, change) {
      var n = rows.length + 2, j = Object.assign({}, i, change ? change[0] : {}), bills = j.rent + j.staff * j.wage * 26 * load + other, left = qty * j.sale * (1 - j.goods / 100) * j.days - bills;
      rows.push([label, f(sum, qty), f("B" + n + "*B4*B10", qty * i.sale * i.days), f(change ? change[1].replace(/#/g, n) : "B" + n + "*B15*B10-B13", left), f("IF(D" + n + ">0," + (borrow ? "MAX(0,B14-" + borrow + ")" : "B14") + "/D" + n + ",\"never\")", left > 0 ? v.put / left : "never")]);
    };
    line("Slow month, 30% fewer sales", i.qty * 0.7, "B3*0.7"); line("As planned", i.qty, "B3"); line("Busy month, 30% more sales", i.qty * 1.3, "B3*1.3");
    rows.push([], ["What if", "Sales" + per, "Sales a month, pesos", "Left each month, pesos", "Months to get the money back"]);
    line("One more competitor opens", i.qty * keep, "B3*" + keep.toFixed(4));
    line("Rent goes up 20%", i.qty, "B3", [{ rent: i.rent * 1.2 }, "B#*B15*B10-B13-B6*0.2"]);
    line("Supplies cost 10% more", i.qty, "B3", [{ goods: Math.min(100, i.goods * 1.1) }, "B#*B4*(1-MIN(100,B5*1.1)/100)*B10-B13"]);
    line("Wages go up 10%", i.qty, "B3", [{ wage: i.wage * 1.1 }, "B#*B15*B10-B13-B7*B8*0.1*26*" + load]);
    rows.push([], ["In the money to open: permits, pesos", permits], ["Months of rent paid ahead", ahead], ["Months of bills kept in cash", wait]);
    if (i.have || borrow) rows.push(["Your own money, pesos", i.have || 0], ["Money you will borrow, pesos", borrow]);
    var once = C.money(i).lines.map(function (x) { return [x.label, x.pesos]; }), monthly = C.bills(i).map(function (x) { return [x.label, Math.round(x.pesos)]; });
    rows.push([], ["What the money to open is for, pesos"]); rows = rows.concat(once); rows.push([], ["The bills of a month, pesos"]); rows = rows.concat(monthly);
    rows.push([], ["These are example figures until you type your own. This is not a forecast or a promise of income. " + (i.loan || i.own ? "Income tax is" : "Income tax, loan payments and your own pay are") + " not in it."]);
    return { name: "Calculator", headers: ["Change the figures in column B", String(b.title)], rows: rows, widths: [46, 18, 22, 24, 30] };
  }

  function xlsx(report, order) {
    return U.loadScriptOnce("js/xlsx_lite.js", "ESREALTY_XLSX").then(function (X) {
      var r = report, v = r.verdict || {}, a = r.about || {}, p = r.place || {}, loc = r.location || {}, ch = r.checks || {}, people = r.people || {};
      var sheets = [
        { name: "Summary", headers: ["Item", "Value"], rows: [["Report", a.order_no], ["Version", a.quick ? "Quick version, not yet checked by a person" : a.version || 1], ["Made", a.made_on], ["Map release", a.map_release], ["Place", [p.barangay, p.town, p.province].filter(function (x, i, all) { return x && all.indexOf(x) === i; }).join(", ")], ["Latitude", p.lat], ["Longitude", p.lon], ["Verdict", v.sentence], a.tier === "lighter" ? ["Report", "Lighter report: sorted by the people within a walk, shops not compared, no score"] : ["Score", v.score], ["Confidence", v.confidence], ["Why", v.confidence_why]]
            .concat((v.reasons || []).map(function (x, i) { return ["Reason " + (i + 1), x.text]; })).concat((v.score_parts || []).map(function (s) { return ["Score: " + s.name, s.points + " of " + s.max]; }))
            .concat((v.ideas || []).map(function (d) { return ["Idea: " + d.name, d.call + ". " + d.why]; })) },
        { name: "Businesses", headers: ["Rank", "Business", "Kind", "Radius km", "On the map", "Usual", "Usual low", "Usual high", "Spending in reach a month", "Share needed low %", "Share needed high %", "Searches a month", "People within the radius", "People usually around one", "Note"],
          rows: (r.businesses || []).map(function (b, i) { return [i + 1, b.name, b.kind || "", b.radius_km, b.here, b.usual, b.usual_low == null ? "" : b.usual_low, b.usual_high == null ? "" : b.usual_high, b.spending_month || "", b.share_needed_low == null ? "" : b.share_needed_low, b.share_needed_high == null ? "" : b.share_needed_high, b.searches_month == null ? "" : b.searches_month, b.people_here == null ? "" : b.people_here, b.people_typical == null ? "" : b.people_typical, b.note || ""]; }) },
        a.tier === "lighter" ? { name: "Count sheet", headers: ["Business", "Group by people", "Walk km", "People within the walk", "People usually around one", "Known shops", "Known from", "Your count"],
          rows: (r.count_sheet || []).map(function (x) { return [x.name, x.level === 2 ? "Enough people" : "People on the low side", x.radius_km, x.people_here, x.people_typical, x.from === "likely" ? x.likely : x.here, { list: "Government licence list and our map", likely: "Likely number: maps miss most of them", map: "Our map, which misses shops here", none: "Our map, which misses shops here" }[x.from], ""]; })
            .concat((((v.groups || {}).few) || []).map(function (name) { return [name, "Too few people", "", "", "", "", "", ""]; })) } : null,
        { name: "Rivals", headers: ["Business", "Rival", "Km", "Status", "Rating", "Reviews"], rows: [].concat.apply([], (r.businesses || []).map(function (b) {
          var SH = window.ESREALTY_LR_SHOPS, who = function (x) { return x.by === "us" ? "our office checked" + (x.on ? " " + x.on : "") : "you said"; }, tag = function (x) { return SH && SH.tag(x) ? SH.tag(x).charAt(0).toUpperCase() + SH.tag(x).slice(1) : "On the map, not checked"; };
          return (b.rivals || []).map(function (x) { return [b.name, x.name, x.km, tag(x), x.rating == null ? "" : x.rating, x.reviews == null ? "" : x.reviews]; })
            .concat((b.gone || []).map(function (x) { return [b.name, x.name, x.km == null ? "" : x.km, "Closed, " + who(x) + ", not counted", "", ""]; }), (b.extra || []).map(function (x) { return [b.name, x.name, "", "Not on the map, " + (x.by === "us" ? "our office" : "you") + " added it", "", ""]; }));
        })) },
        { name: "People", headers: ["Within km", "Low", "Likely", "High"], rows: (people.rings || []).map(function (x) { return [x.km, x.low, x.mid, x.high]; }) },
        { name: "Spending", headers: ["Group", "Within 500 m a month", "Within 1 km a month"], rows: (people.spending || []).map(function (x) { return [x.group, x.m500, x.km1]; }) },
        { name: "Location", headers: ["Item", "Value"], rows: (loc.land_cover || []).map(function (x) { return ["Ground within 1 km: " + x.name, x.pct_1km + "%"]; }).concat([["Average slope %", loc.slope_pct == null ? "" : loc.slope_pct], ["Height m", loc.height_m == null ? "" : loc.height_m], ["Buildings within 1 km", loc.buildings_1km == null ? "" : loc.buildings_1km]]).concat((loc.roads || []).map(function (x) { return ["Road: " + x.name, x.m + " m"]; })).concat((loc.neighbours || []).map(function (x) { return ["Beside: " + x.name, x.m + " m " + (x.side || "")]; })) },
        { name: "Checks", headers: ["Kind", "Line"], rows: (ch.avoid || []).map(function (s) { return ["Avoid", s]; }).concat((ch.land_facts || []).map(function (s) { return ["Land fact", s]; })).concat((ch.visit_checklist || []).map(function (s) { return ["Site visit", s]; })).concat((ch.limits || []).map(function (s) { return ["Limit", s]; })).concat([["Next step", ch.next_step || ""]]) }
      ];
      sheets = sheets.filter(Boolean);
      var S = window.ESREALTY_LR_SCENE, C = window.ESREALTY_LR_MONEY, I = window.ESREALTY_LR_IDEA, all = r.businesses || [], tr = r.traffic || {};
      if (S && C && all.length) {
        var no = a.order_no || "sample", lot = (order || {}).lot || {}, my = S.mine(no), b = S.bizOf(r, no), i = S.inputsOf(r, no, lot, b), side = S.sideBySide(r, no, lot), more = [];
        var BR = window.ESREALTY_LR_BRIEF;
        var Y = window.ESREALTY_LR_WAY, acc = Y && Y.of(r);
        if (acc) {
          var life = Y.lively(r), pass = Y.passing(r), wk = acc.walkers || {};
          more.push({ name: "Getting there", headers: ["Item", "Answer"], rows: [["Can customers get there?", Y.answer(r, lot).text]].concat(Y.tiles(r).map(function (t) { return [t.says.charAt(0).toUpperCase() + t.says.slice(1), t.big]; }))
            .concat([["People within a 5-minute walk", wk.min5], ["People within a 10-minute walk", wk.min10], ["People within a 15-minute walk", wk.min15]].filter(function (x) { return x[1] != null; }))
            .concat(Y.steps(r).map(function (s, k) { return ["Way in, part " + (k + 1) + ": " + s.name, Y.dist(s.m)]; })).concat(life ? [["Shops and places within 500 m", life.text]] : []).concat(pass ? [["People who pass the spot", pass]] : [])
            .concat(Y.watch(r, lot).map(function (t) { return ["Check on your visit", t]; })).concat(Y.fix(r, lot).map(function (t) { return ["How to get a way in", t]; })) });
          var LA = window.ESREALTY_LR_LAND, ll = LA && S.lotNow(no, lot), pl = LA && LA.plan(r, ll, S.mine(no).land), title = function (t) { return I ? I.title(t) : t; };
          if (pl) more.push({ name: "Your lot", headers: ["Number in the picture", "Piece of the lot", "Square metres", "About it"], rows: pl.blocks.filter(function (q) { return q.n; }).map(function (q) { return [q.n, LA.blockName(q, title), q.sqm, LA.blockSays(q, pl, r)]; }) });
          if (LA) more.push({ name: "Space needed", headers: ["Business", "Smallest, sqm", "Usual, sqm", LA.floorOf(lot) ? "Fits your space" : "Fits your lot", "Where the size comes from"], rows: Object.keys(LA.SPACE).map(function (q) { var f = LA.fits(q, ll); return [title(q), f.least, f.usual, f.why === "ground" ? "Needs open ground" : f.why === "building" ? "Needs a building" : f.level == null ? "Size not given" : ["No", "Tight fit", "Yes"][f.level], f.by || "Our estimate"]; }) });
          if (pl) more.push({ name: "Uses of the land", headers: ["Use", "Usual space, sqm", "Fits", "Why, or what to settle", "On the map within 1 km", "Searches a month", "Check first"], rows: pl.uses.map(function (u) { return [u.name, u.u.block, ["No", "With something to settle", "Yes"][u.level], u.why, u.here == null ? "" : u.here, u.searches == null ? "" : u.searches, u.u.first]; }).concat(LA.rules(r, ll).map(function (q) { return ["Rule: " + q.name, "", "", q.text, "", "", q.by]; })) });
          more.push({ name: "Within a walk", headers: ["Number on the map", "Name", "Kind", "Walk, metres", "Walk, minutes", "Who it brings", "For this business"], rows: Y.places(r, b).map(function (x) { return [x.n, x.name, x.label, x.m, x.min, x.brings, x.says]; }) });
        }
        var PN = window.ESREALTY_LR_PLAN, PL = window.ESREALTY_LR_PLACE;
        if (PN && PL && PL.of(lot).on) more.push({ name: "Your plan", headers: ["Kind", "Item", "What it means", "Cost, pesos", "Time or source"], rows: PN.facts(lot).map(function (x) { return ["Your place", x[1], x[2], "", ""]; })
          .concat(PN.ways(b, (r.place || {}).region, lot, i).map(function (w) { return ["Way" + (w.mine ? ", your plan" : ""), w.name, w.no ? w.no : w.low ? "Building work " + PN.span(w.low, w.high) : "No building work", w.no ? "Not possible" : w.total, w.low ? C.RATE_SRC : ""]; }))
          .concat(PN.steps(b, lot, i).map(function (x) { return ["Step " + x.n, x.name, x.text, x.cost, x.time]; }), PN.watch(r, b, lot, i).map(function (x) { return [x.level === "problem" ? "Problem" : "Settle first", x.name, x.text, "", x.by]; })) });
        if (BR) {
          var ten = BR.questions(r, b, i, lot, (order || {}).goal || {});
          more.push({ name: "Questions", headers: ["Question", "Mark", "Answer", "Why it matters", "Where that comes from"], rows: ten.map(function (x) { return [x.q, x.mark, x.a, BR.WHY[x.id][0], BR.WHY[x.id][1]]; }) });
          if (r.drivers) more.push({ name: "Market drivers", headers: ["Name", "Kind", "Km", "Direction", "Hectares", "Who it brings", "For this business"], rows: BR.drivers(r, b).map(function (x) { return [x.name, x.label, x.km, x.side || "", x.ha || "", x.brings, x.says]; }) });
          if (r.economy) more.push({ name: "Economy", headers: ["Figure", "What it is", "What it means"], rows: BR.economy(r).map(function (x) { return [x.big, x.label, x.means]; }) });
          more.push({ name: "Papers and checks", headers: ["Paper or check", "Where, or what to do", "Cost and time", "Why"], rows: BR.papers(r, b, lot).map(function (x) { return [x.what, x.where, x.cost, x.why]; }).concat(BR.others(r, i).map(function (x) { return [x.name, x.ask, "", x.why]; })) });
        }
        more.push(calculatorSheet(X, C, Object.assign({ title: I ? I.title(b.name) : b.name }, b), i));
        more.push({ name: "Cost and risk", headers: ["Business", "Startup cost from", "Startup cost to", "Covers its bills at", "Risk"], rows: side.map(function (x) { return [x.name, x.low || "No figure published", x.low ? x.open ? "and up" : x.high : "", x.even, x.level]; }) });
        more.push({ name: "Startup costs", headers: ["Business", "What you would open", "From", "To", "Not in it", "Source", "Year"], rows: [].concat.apply([], all.map(function (q) { return (q.start || []).map(function (s) { return [q.name, s.label, s.low, s.high == null ? "and up" : s.high, s.without || "", s.source, s.year]; }); })) });
        more.push({ name: "Risks", headers: ["Risk", "Level", "Why"], rows: C.risks(r, b, i, lot).rows.map(function (x) { return [x.name, x.level, x.why]; }).concat((r.what_if || []).map(function (x) { return ["What if: " + x.name, "", x.text]; })) });
        var D = window.ESREALTY_LR_DEMAND, dRows = D ? S.demandRows(r, no, lot) : [], level = function (l) { return l == null ? "No figure" : D.WORD[l]; };
        if (dRows.length) more.push({ name: "Demand", headers: ["Business", "Together"].concat(D.SIGNS.map(function (q) { return q[1]; }), D.SIGNS.map(function (q) { return q[1] + ", why"; })), rows: dRows.map(function (x) { return [x.name, level(x.s.level)].concat(D.SIGNS.map(function (q) { return level(x.s[q[0]].level); }), D.SIGNS.map(function (q) { return x.s[q[0]].text; })); }) });
        if (D && D.list(r).length) more.push({ name: "Searches", headers: ["Rank", "Business or service", "Typed into Google", "Searches a month"].concat(r.search.town ? ["In " + r.search.town] : [], ["Other words, searches a month"]),
          rows: D.list(r).map(function (x) { return [D.rank(r, x.name).place, x.name, x.word, x.n].concat(r.search.town ? [x.town == null ? "" : x.town] : [], [(x.more || []).map(function (m) { return m[0] + " " + m[1]; }).join(", ")]); }).concat([["", D.note(r)]]) });
        if ((tr.roads || []).length) more.push({ name: "Traffic", headers: ["Road", "Kind", "Distance m", "Vehicles a day from", "Vehicles a day to", "In the busiest hour", "Where the figure comes from"],
          rows: S.trafficRows(r).rows.map(function (x) { return [x.name, x.sub, "", x.basis === "none" ? "Not published" : x.low, x.basis === "none" ? "" : x.high, x.rush, x.source || "Real count, 2019"]; }).map(function (row, k) { if (tr.roads[k]) { row[1] = tr.roads[k].label; row[2] = tr.roads[k].m; } return row; })
            .concat((function (c) { return c ? [["Your own count" + (my.count.on ? ", " + my.count.on : ""), "cars and trucks an hour", "", c.car, c.car, "", ""], ["Your own count", "motorcycles and tricycles an hour", "", c.moto, c.moto, "", ""], ["Your own count", "people walking an hour", "", c.walk, c.walk, "", ""]] : []; })(S.countSays(my.count))) });
        sheets.splice.apply(sheets, [2, 0].concat(more));
      }
      // Columns as wide as what is in them, within reason.
      sheets.forEach(function (sh) { if (!sh.widths) sh.widths = sh.headers.map(function (h, k) { return Math.min(60, Math.max.apply(null, [h].concat(sh.rows.map(function (row) { return row[k]; })).map(function (t) { return String(t == null ? "" : t).length; })) + 2); }); });
      return { bytes: X.build(sheets), name: "SEA-ESTATES-location-report-" + String(a.order_no || "sample") + ".xlsx", type: X.MIME };
    });
  }

  window.ESREALTY_LR_PDF = { pdf: pdf, xlsx: xlsx, clean: clean };
})();
