/* The pictures Facebook, Messenger and Viber show when a page of the site is shared: assets/share/<pic>.jpg, 1200 x 630.
 * One for every page in js/share_pages.js (services, tools, towns). Real land from the air (assets/land/README.md), big
 * words, no prices: those change every month and Facebook keeps a picture for a long time.
 *
 *   NODE_PATH=<folder with playwright> node tools/share-pictures.js [name …]     (no name: all of them)
 *
 * Needs Chrome or Chromium: CHROME=/path/to/chrome when Playwright has none of its own. */
const fs = require("fs"), path = require("path"), http = require("http");
const P = require("../js/share_pages.js");
const ROOT = path.join(__dirname, ".."), OUT = path.join(ROOT, "assets/share");
// Each service looks at another part of the province, so no two pictures are the same.
const LAND = { home: "batangas", services: "batangas", "service-buy": "lipa-city", "service-sell": "nasugbu", "service-rent": "batangas-city", "service-pre-selling": "sto-tomas-city", "service-appraisal": "talisay", "service-broker": "mabini",
  "service-manage": "san-juan", "service-title": "rosario", "service-finance": "tanauan-city", "value-guide": "taal", "town-prices": "flat", agents: "san-nicolas", "location-report": "bauan" };
const SHORT = { home: "Homes and land in Batangas", services: "Nine ways we help with property", "town-prices": "What property costs in every town", agents: "Find an agent you can check", "service-pre-selling": "Pre-selling and developer projects" };
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/Pag-IBIG/g, "Pag\u2011IBIG");
const brand = '<div class="b"><i>S.E</i><b>SEA ESTATES</b></div>';
const credit = '<small>Land from the air: contains modified Copernicus Sentinel data 2025 to 2026</small>';

function html(p) {
  const town = p.kind === "town", land = town ? p.key : LAND[p.pic], src = land === "flat" ? "/assets/land/flat.webp" : "/assets/land/towns/" + land + ".webp";
  return `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/fonts.css"><style>
  *{box-sizing:border-box;margin:0} body{width:1200px;height:630px;overflow:hidden;font-family:Inter,"Liberation Sans",Arial,sans-serif;color:#14282E;background:#FDFCFA;position:relative}
  img{position:absolute;object-fit:cover}
  h1{font-weight:700;letter-spacing:-.035em;line-height:1.06;text-wrap:balance} p{font-size:27px;line-height:1.42;color:#3D5157;text-wrap:pretty}
  .b{display:flex;align-items:center;gap:14px;font-size:25px;letter-spacing:.01em} .b i{display:grid;place-items:center;width:52px;height:52px;border-radius:13px;background:#B4521F;color:#fff;font:700 20px Inter,Arial,sans-serif}
  small{position:absolute;right:14px;bottom:10px;font-size:14px;color:#fff;text-shadow:0 1px 3px rgba(0,0,0,.75)}
  .side img{right:0;top:0;width:560px;height:630px} .side .t{position:absolute;left:64px;top:60px;bottom:56px;width:530px;display:flex;flex-direction:column} .side h1{font-size:62px;margin-bottom:24px} .side .b{margin-top:auto}
  .side .e{position:absolute;left:640px;top:0;width:10px;height:630px;background:#B4521F}
  .town img{inset:0;width:1200px;height:486px} .town .t{position:absolute;inset:486px 0 0;padding:0 48px;display:flex;align-items:center;justify-content:space-between;background:#FDFCFA} .town h1{font-size:54px} .town h1 span{display:block;font-size:27px;font-weight:400;letter-spacing:0;color:#3D5157;margin-top:6px} .town small{bottom:154px}
  </style><body class="${town ? "town" : "side"}">` + (town
    ? `<img src="${src}">${credit}<div class="t"><h1>${esc(P.townName(p.key))}, Batangas<span>Houses, lots and prices</span></h1>${brand}</div>`
    : `<img src="${src}"><div class="e"></div><div class="t"><h1>${esc(SHORT[p.pic] || p.title)}</h1><p>${esc(p.text)}</p>${brand}</div>${credit}`);
}

(async () => {
  const { chromium } = require("playwright");
  const only = process.argv.slice(2), jobs = P.PAGES.concat(P.TOWNS.map(P.town)).filter((p) => !only.length || only.includes(p.pic));
  const TYPES = { ".webp": "image/webp", ".html": "text/html", ".woff2": "font/woff2" };
  const server = http.createServer((q, r) => {
    const u = decodeURIComponent(q.url), page = u.match(/^\/pic\/([a-z-]+)$/);
    if (page) { r.setHeader("Content-Type", "text/html; charset=utf-8"); return r.end(html(jobs.find((p) => p.pic === page[1]))); }
    const f = path.join(ROOT, path.normalize(u)); // only files of the site
    if (f.startsWith(ROOT + path.sep) && fs.existsSync(f)) { r.setHeader("Content-Type", TYPES[path.extname(f)] || "application/octet-stream"); return r.end(fs.readFileSync(f)); }
    r.statusCode = 404; r.end();
  }).listen(0, "127.0.0.1");
  await new Promise((ok) => server.once("listening", ok));
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const work = jobs.slice(), one = async () => {
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
    for (let p; (p = work.shift());) {
      await page.goto("http://127.0.0.1:" + server.address().port + "/pic/" + p.pic, { waitUntil: "load" });
      const cut = await page.evaluate(() => { const t = document.querySelector(".t"); return t.scrollHeight > t.clientHeight + 1 || t.scrollWidth > t.clientWidth + 1; });
      if (cut) { console.log("WORDS DO NOT FIT", p.pic); process.exitCode = 1; }
      await page.screenshot({ path: path.join(OUT, p.pic + ".jpg"), type: "jpeg", quality: 80 });
    }
  };
  await Promise.all([one(), one(), one(), one()]);
  await browser.close(); server.close();
  console.log(jobs.length + " pictures in assets/share");
})();
