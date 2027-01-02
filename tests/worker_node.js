/* The site's Cloudflare Worker (worker/index.js): listing share pages, the sitemap, the
 * security headers, and what it must never serve. Runs the Worker in Node with a fake asset
 * server and a fake listing function.
 *
 *   node tests/worker_node.js
 */
const fs = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");

let pass = 0, fail = 0;
const c = (name, ok, detail) => {
  if (ok) { pass++; console.log("[PASS] " + name); }
  else { fail++; console.log("[FAIL] " + name + (detail ? " — " + detail : "")); }
};

const SHELL = read("index.html");
const LISTING = {
  id: "L-77", title: "Corner lot </script><b>near</b> Lipa", description: "300 sqm corner lot, clean title.",
  property_type: "Lot", offer_type: "sale", price: 2850000, barangay: "Sabang", city: "Lipa City", province: "Batangas",
  images: [{ url: "https://x.supabase.co/storage/v1/object/public/listing-photos/a.jpg" }], updated_at: "2026-10-20T01:00:00Z",
};
const RENTAL = { id: "R-1", title: "Townhouse", offer_type: "rent", rent: 25000, bedrooms: 1, floor_area_sqm: 80, lot_size_sqm: 1200, city: "Lipa City", province: "Batangas", images: [] };
const FACEBOOK = { headers: { "User-Agent": "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)" } };

const AGENT = { slug: "maria-santos", name: "Maria Santos <Dela Cruz>", role_label: "PRC-accredited real estate salesperson", pitch: "Lots and homes in Lipa.",
  towns: ["lipa-city", "malvar"], photo: "https://x.supabase.co/storage/v1/object/public/listing-photos/u/p.jpg", contacts: { call: "+639171234567" },
  licence: { no: "0012345", valid_until: "2027-08-31", checked_on: "2026-10-12" },
  og_image: "https://x.supabase.co/storage/v1/object/public/listing-photos/u/agent-card-1.png" };

function setup(mode) {
  const calls = [];
  global.fetch = async (url, init) => {
    calls.push(String(url));
    if (mode === "slow") {
      return new Promise((resolve, reject) => {
        init.signal.addEventListener("abort", () => reject(new Error("aborted")));
      });
    }
    if (mode === "down") throw new Error("unreachable");
    if (mode === "late") await new Promise((resolve, reject) => {
      const t = setTimeout(resolve, 2000); // longer than a person waits, shorter than Facebook does
      init.signal.addEventListener("abort", () => { clearTimeout(t); reject(new Error("aborted")); });
    });
    const u = new URL(url);
    if (/\/storage\/v1\/object\/public\/listing-photos\//.test(u.pathname)) {
      if (mode === "restricted") return new Response("restricted", { status: 402 });
      if (/page\.html$/.test(u.pathname)) return new Response("<script>alert(1)</script>", { status: 200, headers: { "Content-Type": "text/html" } });
      if (/gone\.jpg$/.test(u.pathname)) return new Response("{}", { status: 400 });
      return new Response(new Uint8Array([255, 216, 255, 1, 2, 3]), { status: 200, headers: { "Content-Type": "image/jpeg" } });
    }
    if (/\/agents$/.test(u.pathname)) return new Response(JSON.stringify({ data: [{ slug: "maria-santos" }, { slug: "Bad Slug" }], total: 2 }), { status: 200 });
    if (/\/agents\/maria-santo[sz]$/.test(u.pathname)) return new Response(JSON.stringify({ data: AGENT }), { status: 200 });
    if (/\/agents\/[^/]+$/.test(u.pathname)) return new Response(JSON.stringify({ error: "Agent not found" }), { status: 404 });
    if (/\/listings\/L-77$/.test(u.pathname)) return new Response(JSON.stringify({ data: LISTING }), { status: 200 });
    if (/\/links\/abc234$/.test(u.pathname)) return new Response(JSON.stringify({ data: { code: "abc234", kind: "listing", key: "L-77" } }), { status: 200 });
    if (/\/links\/svc222$/.test(u.pathname)) return new Response(JSON.stringify({ data: { code: "svc222", kind: "service", key: "sell" } }), { status: 200 });
    if (/\/links\//.test(u.pathname)) return new Response(JSON.stringify({ error: "Link not found" }), { status: 404 });
    if (/\/listings\/SE-101$/.test(u.pathname)) return new Response(JSON.stringify({ data: LISTING }), { status: 200 });
    if (/\/listings\/R-1$/.test(u.pathname)) return new Response(JSON.stringify({ data: RENTAL }), { status: 200 });
    if (/\/listings\/[^/]+$/.test(u.pathname)) return new Response(JSON.stringify({ error: "Listing not found" }), { status: 404 });
    if (/\/listings$/.test(u.pathname)) {
      const page = Number(u.searchParams.get("page") || 1);
      return new Response(JSON.stringify({ data: page === 1 ? [LISTING, { id: "B 2", updated_at: "2026-10-01" }] : [{ id: "C3" }], total_pages: 2 }), { status: 200 });
    }
    return new Response("?", { status: 500 });
  };
  const assets = [];
  const env = {
    SITE_URL: "https://sea.example/",
    ASSETS: { fetch: async (req) => { assets.push(new URL(req.url).pathname); return new Response(SHELL, { status: 200, headers: { "Content-Type": "text/html" } }); } },
  };
  return { env, calls, assets };
}

(async () => {
  const worker = (await import(path.join(ROOT, "worker", "index.js"))).default;
  const mod = await import(path.join(ROOT, "worker", "index.js"));

  // A listing share page.
  let s = setup("ok");
  let res = await worker.fetch(new Request("https://sea.example/listing/L-77"), s.env);
  let body = await res.text();
  c("share page answers 200 with HTML", res.status === 200 && /text\/html/.test(res.headers.get("content-type")));
  c("it is the normal site page (the app loads as usual)", body.includes('src="js/storefront.js"') && body.includes('src="js/app.min.js"'));
  c("it adds <base href=\"/\"> so relative files load from /listing/...", /<head[^>]*>\s*<base href="\/">/.test(body));
  c("the title is the listing's", /<title>Corner lot &lt;\/script&gt;&lt;b&gt;near&lt;\/b&gt; Lipa \| SEA ESTATES<\/title>/.test(body), (body.match(/<title>.*?<\/title>/) || [])[0]);
  c("only one title and one description", (body.match(/<title>/g) || []).length === 1 && (body.match(/<meta name="description"/g) || []).length === 1);
  c("Facebook gets title with the price, place and description, photo and the share address",
    body.includes('<meta property="og:title" content="Corner lot &lt;/script&gt;&lt;b&gt;near&lt;/b&gt; Lipa · PHP 2,850,000">')
    && body.includes('<meta property="og:description" content="Lipa City, Batangas. 300 sqm corner lot, clean title.">')
    && body.includes('<meta property="og:image" content="https://x.supabase.co/storage/v1/object/public/listing-photos/a.jpg">')
    && body.includes('<meta property="og:url" content="https://sea.example/listing/L-77">'));
  c("the canonical address is the site's own", body.includes('<link rel="canonical" href="https://sea.example/listing/L-77">'));
  c("a large preview card when there is a photo", body.includes('<meta name="twitter:card" content="summary_large_image">'));
  const ld = (body.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/) || [])[1] || "";
  c("schema.org data cannot be closed by listing text", ld && !/<\/script/i.test(ld) && JSON.parse(ld).name === LISTING.title && JSON.parse(ld)["@type"] === "RealEstateListing");
  c("crawlers without scripts get a short summary", /<noscript><h1>Corner lot &lt;\/script&gt;/.test(body) && body.includes("PHP 2,850,000"));
  c("the listing is read without counting a view (?count=0)", s.calls.some((u) => /\/listings\/L-77\?count=0$/.test(u)), s.calls.join(" "));
  c("the page carries the same security headers as _headers", res.headers.get("content-security-policy") === mod.SECURITY_HEADERS["Content-Security-Policy"] && res.headers.get("x-frame-options") === "DENY");

  body = await (await worker.fetch(new Request("https://sea.example/listing/R-1"), s.env)).text();
  c("a home for rent shows the rent, the bedrooms and the sizes",
    body.includes('<meta property="og:title" content="Townhouse · PHP 25,000 a month">')
    && body.includes('<meta property="og:description" content="Lipa City, Batangas · 1 bedroom · floor 80 sqm · lot 1,200 sqm. '), (body.match(/<meta property="og:(title|description)"[^>]*>/g) || []).join(" "));

  // Missing listing.
  s = setup("ok");
  res = await worker.fetch(new Request("https://sea.example/listing/gone-1"), s.env);
  body = await res.text();
  c("a missing listing answers 404 with noindex, still showing the site", res.status === 404 && body.includes('<meta name="robots" content="noindex">') && body.includes("js/app.min.js"));

  // Slow or down: never hang, never break.
  s = setup("slow");
  const t0 = Date.now();
  res = await worker.fetch(new Request("https://sea.example/listing/L-77"), s.env);
  body = await res.text();
  c("a slow listing function: the plain site page after about 1.5 s", res.status === 200 && Date.now() - t0 < 3000 && body.includes("<base href=\"/\">") && !/og:url" content="[^"]*\/listing/.test(body), (Date.now() - t0) + " ms");
  // Facebook does not run the app and keeps the first picture it gets, so it is waited for longer.
  s = setup("late");
  res = await worker.fetch(new Request("https://sea.example/listing/L-77", FACEBOOK), s.env);
  body = await res.text();
  c("a listing that needs 2 s is still shown to Facebook with its own title and photo", res.status === 200 && body.includes("og:image") && body.includes("PHP 2,850,000"), String(res.status));
  s = setup("down");
  res = await worker.fetch(new Request("https://sea.example/listing/L-77", FACEBOOK), s.env);
  c("listing function down: Facebook is told to come back, not given the home page's title to keep", res.status === 503 && res.headers.get("retry-after") === "60", String(res.status));
  res = await worker.fetch(new Request("https://sea.example/listing/L-77"), s.env);
  c("listing function down: the plain site page", res.status === 200 && (await res.text()).includes("js/app.min.js"));

  // Everything else goes to the asset server untouched.
  s = setup("ok");
  res = await worker.fetch(new Request("https://sea.example/css/styles.css"), s.env);
  c("other paths are served by the asset server", s.assets.includes("/css/styles.css") && s.calls.length === 0);
  res = await worker.fetch(new Request("https://sea.example/listing/%E0"), s.env);
  c("a broken address is passed to the asset server, not a crash", res.status === 200);

  // Agent pages.
  s = setup("ok");
  res = await worker.fetch(new Request("https://sea.example/agents/maria-santos"), s.env);
  body = await res.text();
  c("an agent page answers 200 with the agent's name and role as the title", res.status === 200 && body.includes("<title>Maria Santos &lt;Dela Cruz&gt;, PRC-accredited real estate salesperson | SEA ESTATES</title>"));
  c("Facebook gets the agent's pitch, the 1200 x 630 preview image and the address", body.includes('<meta property="og:description" content="Lots and homes in Lipa.">')
    && body.includes('<meta property="og:image" content="https://x.supabase.co/storage/v1/object/public/listing-photos/u/agent-card-1.png">') && body.includes('<meta property="og:image:width" content="1200">')
    && body.includes('<link rel="canonical" href="https://sea.example/agents/maria-santos">'));
  c("the photo is still the person's image in the page data", body.includes('"image":"https://x.supabase.co/storage/v1/object/public/listing-photos/u/p.jpg"'));
  const ald = JSON.parse((body.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/) || [])[1] || "{}");
  c("schema.org says it is a real estate agent serving those towns", ald["@type"] === "RealEstateAgent" && ald.areaServed && ald.areaServed[0].name === "Lipa City, Batangas" && ald.telephone === "+639171234567");
  c("agent pages carry noindex until the lawyer's OK", body.includes('<meta name="robots" content="noindex">'));
  c("the agent is read without counting a visit", s.calls.some((u) => /\/agents\/maria-santos\?count=0$/.test(u)));
  res = await worker.fetch(new Request("https://sea.example/agents/maria-santos"), Object.assign({}, s.env, { AGENT_PAGES_INDEX: "on" }));
  c("after the OK (AGENT_PAGES_INDEX on), search engines may index them", !(await res.text()).includes('content="noindex"'));
  res = await worker.fetch(new Request("https://sea.example/agents/not-public"), s.env);
  body = await res.text();
  c("a page that is not public answers 410 Gone with noindex, still showing the site", res.status === 410 && body.includes('content="noindex"') && body.includes("js/app.min.js"));
  res = await worker.fetch(new Request("https://sea.example/agents/maria-santoz"), s.env);
  c("an address from before a name was corrected leads to the new one for good", res.status === 301 && res.headers.get("Location") === "/agents/maria-santos", res.status + " " + res.headers.get("Location"));
  s = setup("ok");
  res = await worker.fetch(new Request("https://sea.example/agents/Bad_Slug"), s.env);
  c("a malformed agent address goes to the asset server", s.assets.includes("/agents/Bad_Slug") && s.calls.length === 0);

  // Sitemap.
  s = setup("ok");
  res = await worker.fetch(new Request("https://sea.example/sitemap.xml"), s.env);
  body = await res.text();
  c("sitemap lists the home page and every available listing on the site's address",
    res.status === 200 && /application\/xml/.test(res.headers.get("content-type"))
    && body.includes("<loc>https://sea.example/</loc>") && body.includes("<loc>https://sea.example/listing/L-77</loc><lastmod>2026-10-20</lastmod>")
    && body.includes("<loc>https://sea.example/listing/B%202</loc>") && body.includes("<loc>https://sea.example/listing/C3</loc>"), body);
  c("sitemap pages through the listings and asks only for available ones", s.calls.filter((u) => /status=available&per_page=50&page=/.test(u)).length === 2);
  c("agent pages stay out of the sitemap until they may be indexed", !body.includes("/agents/") && !s.calls.some((u) => /\/agents$/.test(new URL(u).pathname)));
  s = setup("ok");
  s.env.AGENT_PAGES_INDEX = "on";
  res = await worker.fetch(new Request("https://sea.example/sitemap.xml"), s.env);
  body = await res.text();
  c("once indexing is on, every published agent page is in the sitemap (well-formed addresses only)",
    body.includes("<loc>https://sea.example/agents/maria-santos</loc>") && !body.includes("Bad Slug") && !body.includes("Bad%20Slug"), body);

  // Town pages (/homes/<town>, 2026-11-09).
  c("sitemap has a town page for each Batangas town with a listing", body.includes("<loc>https://sea.example/homes/lipa-city</loc>") && (body.match(/\/homes\//g) || []).length === 1, body);
  s = setup("ok");
  res = await worker.fetch(new Request("https://sea.example/homes/lipa-city"), s.env);
  body = await res.text();
  c("a town page has its own title, description and canonical address",
    res.status === 200 && body.includes("<title>Property for sale and rent in Lipa City, Batangas | SEA ESTATES</title>")
    && body.includes('<link rel="canonical" href="https://sea.example/homes/lipa-city">') && /<meta name="description" content="[^"]*Lipa City, Batangas/.test(body), body.slice(0, 600));
  c("a town page asks the listing function for that town by its short name", s.calls.some((u) => /\/listings\?per_page=24&city=Lipa$/.test(u)), s.calls.join(" "));
  c("a town page lists the town's properties for crawlers, escaped", body.includes('<a href="/listing/L-77">Corner lot &lt;/script&gt;&lt;b&gt;near&lt;/b&gt; Lipa</a>') && !body.includes("Corner lot </script>"));
  c("a town page still loads the site", body.includes("js/app.min.js") && body.includes('<base href="/">'));
  s = setup("ok");
  res = await worker.fetch(new Request("https://sea.example/homes/manila"), s.env);
  c("a town that is not in Batangas goes to the asset server", s.assets.includes("/homes/manila") && s.calls.length === 0);
  s = setup("down");
  res = await worker.fetch(new Request("https://sea.example/homes/tanauan-city"), s.env);
  body = await res.text();
  c("a town page still answers when the listing function is down", res.status === 200 && body.includes("Tanauan City, Batangas") && body.includes("js/app.min.js"));
  const towns = await import(path.join(ROOT, "worker/index.js"));
  c("town names from listings find their page", towns.townSlug("Lipa City") === "lipa-city" && towns.townSlug("Santo Tomas") === "sto-tomas-city" && towns.townSlug("Batangas City") === "batangas-city" && towns.townSlug("Quezon City") === "");

  // Photos through R2.
  const r2 = () => {
    const kept = new Map();
    return { kept, get: async (k) => (kept.has(k) ? { body: kept.get(k).bytes, httpMetadata: { contentType: kept.get(k).type } } : null), put: async (k, bytes, o) => { kept.set(k, { bytes, type: o.httpMetadata.contentType }); } };
  };
  s = setup("ok");
  s.env.PHOTOS = r2();
  s.env.SUPABASE_URL = "https://ref.supabase.co/";
  res = await worker.fetch(new Request("https://sea.example/photos/user-1/abc-full.jpg"), s.env);
  let bytes = new Uint8Array(await res.arrayBuffer());
  c("a photo's first view is fetched once from Supabase Storage and kept in R2",
    res.status === 200 && res.headers.get("content-type") === "image/jpeg" && bytes.length === 6 && s.env.PHOTOS.kept.has("user-1/abc-full.jpg")
    && s.calls.length === 1 && s.calls[0] === "https://ref.supabase.co/storage/v1/object/public/listing-photos/user-1/abc-full.jpg", s.calls.join(" "));
  c("photos are cached for a year (upload paths are never reused)", /max-age=31536000, immutable/.test(res.headers.get("cache-control")) && res.headers.get("x-content-type-options") === "nosniff");
  res = await worker.fetch(new Request("https://sea.example/photos/user-1/abc-full.jpg"), s.env);
  c("later views come from R2 without touching Supabase", res.status === 200 && (await res.arrayBuffer()).byteLength === 6 && s.calls.length === 1);
  res = await worker.fetch(new Request("https://sea.example/photos/user-1/page.html"), s.env);
  c("a file that is not an image is never served from the site's address, nor kept", res.status === 404 && !s.env.PHOTOS.kept.has("user-1/page.html") && !/script/.test(await res.text()));
  res = await worker.fetch(new Request("https://sea.example/photos/user-1/gone.jpg"), s.env);
  c("a missing photo answers 404 and is not cached", res.status === 404 && res.headers.get("cache-control") === "no-store");
  s = setup("restricted");
  s.env.PHOTOS = r2();
  res = await worker.fetch(new Request("https://sea.example/photos/user-1/abc-full.jpg"), s.env);
  c("Storage refusing (quota) answers 502, not a broken image cached for a year", res.status === 502 && res.headers.get("cache-control") === "no-store");
  s = setup("ok");
  res = await worker.fetch(new Request("https://sea.example/photos/user-1/abc-full.jpg"), s.env);
  c("without the R2 bucket the photo is still served (straight from Supabase)", res.status === 200 && s.calls.length === 1);
  s = setup("ok");
  res = await worker.fetch(new Request("https://sea.example/photos/a/b/c.jpg"), s.env);
  c("other /photos/ paths go to the asset server", s.assets.includes("/photos/a/b/c.jpg") && s.calls.length === 0);

  const api = read("supabase/functions/listing-api/index.ts");
  c("listing-api sends photo links through the Worker only once PHOTO_BASE is set",
    /new Response\(photoLinks\(JSON\.stringify\(body\)\)/.test(api) && /PHOTO_BASE && text\.includes\(PHOTO_FROM\)/.test(api)
    && /\/storage\/v1\/object\/public\/listing-photos\/`/.test(api));

  // The other pages of the site, short links and property codes (js/share_pages.js, migration 0034).
  const PAGES = require("../js/share_pages.js");
  const at = async (p, who) => { s = setup("ok"); const r = await worker.fetch(new Request("https://sea.example" + p, who), s.env); return { r, t: await r.text() }; };
  const meta = (t, k) => (new RegExp('<meta property="og:' + k + '" content="([^"]*)"').exec(t) || [])[1];
  const wrong = [];
  for (const p of PAGES.PAGES.filter((x) => x.path !== "/").concat(PAGES.town("lipa-city"), PAGES.townPrices("taal"))) {
    const { r, t } = await at(p.path, FACEBOOK);
    const pics = (t.match(/property="og:image"/g) || []).length;
    if (r.status !== 200 || pics !== 1 || !(meta(t, "title") || "").startsWith(p.kind === "town" ? "Property in Lipa" : p.title.slice(0, 20).replace(/&/g, "&amp;")) || !/rel="canonical"/.test(t) || !/<base href="\/">/.test(t)) wrong.push(p.path + " " + r.status + " " + pics + " " + meta(t, "title"));
  }
  c("every service, tool and town shows its own title and one picture, never the home page's", !wrong.length, wrong.join(" | "));
  let one = await at("/services/sell");
  c("a service page needs no answer from the listing function", one.r.status === 200 && s.calls.length === 0 && meta(one.t, "image") === "https://sea.example/assets/share/service-sell.jpg", meta(one.t, "image"));
  one = await at("/location-report");
  c("the location report is not for search engines yet", /name="robots" content="noindex"/.test(one.t));
  one = await at("/s/ABC234");
  c("a short link leads a person to its page and keeps its code", one.r.status === 302 && one.r.headers.get("location") === "/listing/L-77?s=abc234", one.r.headers.get("location"));
  one = await at("/s/abc234", FACEBOOK);
  c("Facebook gets the listing itself at the short address, with its photo", one.r.status === 200 && /^Corner lot/.test(meta(one.t, "title")) && /a\.jpg$/.test(meta(one.t, "image")) && /listing\/L-77/.test(meta(one.t, "url")) && (one.t.match(/og:url/g) || []).length === 1, meta(one.t, "url"));
  one = await at("/s/svc222");
  c("a short link to a service", one.r.headers.get("location") === "/services/sell?s=svc222");
  one = await at("/s/zzzzzz");
  c("an unknown short link leads home, not to an error", one.r.status === 302 && one.r.headers.get("location") === "/?s=zzzzzz", one.r.headers.get("location"));
  one = await at("/services/nonsense");
  c("an address nobody made leads home", one.r.status === 302 && one.r.headers.get("location") === "/");
  one = await at("/se-101");
  c("a property's code opens the property", one.r.status === 302 && one.r.headers.get("location") === "/listing/SE-101");
  one = await at("/listing/SE-101");
  c("and its page names the one real address", /rel="canonical" href="https:\/\/sea\.example\/listing\/L-77"/.test(one.t));
  s = setup("down");
  res = await worker.fetch(new Request("https://sea.example/s/abc234", FACEBOOK), s.env);
  c("when the link cannot be read now, Facebook is asked to come back", res.status === 503);
  const soldPage = mod.listingPage(SHELL, Object.assign({}, LISTING, { status: "sold" }), "https://sea.example");
  c("a sold property says so in the card, without its price", /^Sold · Corner lot/.test(meta(soldPage, "title")) && !/PHP/.test(meta(soldPage, "title")));
  one = await at("/listing/none", FACEBOOK);
  c("a listing that is gone no longer shows the home page's words", one.r.status === 404 && /no longer on our website/.test(meta(one.t, "title")));
  const missing = PAGES.PAGES.map((p) => p.pic).concat(PAGES.TOWNS.map((x) => "town-" + x)).filter((x) => !fs.existsSync(path.join(ROOT, "assets/share", x + ".jpg")) || fs.statSync(path.join(ROOT, "assets/share", x + ".jpg")).size > 300 * 1024);
  c("every page has its picture, under 300 KB", !missing.length, missing.slice(0, 6).join(", ") + " …" + missing.length);
  const map = mod.townSlug;
  c("the towns are the same everywhere", PAGES.TOWNS.length === 34 && PAGES.TOWNS.every((x) => map(PAGES.townName(x)) === x), PAGES.TOWNS.filter((x) => map(PAGES.townName(x)) !== x).join());

  // Headers parity with _headers, and the files the Worker must never serve.
  const block = (read("_headers").split(/\r?\n\/\*\r?\n/)[1] || "").split(/\r?\n\r?\n/)[0];
  const fromFile = Object.fromEntries(block.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => [l.slice(0, l.indexOf(":")), l.slice(l.indexOf(":") + 1).trim()]));
  c("the Worker's security headers equal the \"/*\" block in _headers", JSON.stringify(fromFile) === JSON.stringify(mod.SECURITY_HEADERS),
    "update SECURITY_HEADERS in worker/index.js when _headers changes");
  const ignore = read(".assetsignore").split(/\r?\n/).map((l) => l.trim());
  c("the Worker's code and settings are never served as files", ["worker", "wrangler.jsonc", ".git", ".assetsignore"].every((x) => ignore.includes(x)));
  const cfg = read("wrangler.jsonc");
  c("only share pages, town pages, the sitemap and photos reach the Worker; everything else is plain files", /"main": "worker\/index\.js"/.test(cfg)
    && JSON.stringify(JSON.parse("[" + (/"run_worker_first": \[([^\]]*)\]/.exec(cfg) || [])[1] + "]")) === JSON.stringify(["/listing/*", "/agents", "/agents/*", "/homes/*", "/services", "/services/*", "/value-guide", "/town-prices", "/town-prices/*", "/location-report", "/s/*", "/SE-*", "/se-*", "/sitemap.xml", "/photos/*"]));
  c("robots.txt points to the site's own sitemap", /^Sitemap: https:\/\/esrealty\.extraricestore\.workers\.dev\/sitemap\.xml$/m.test(read("robots.txt")));

  const sf = read("js/storefront.js");
  c("on path pages, #/ links change the route in place and #id links stay on the page",
    /if \(href\.indexOf\("#\/"\) === 0\) \{ event\.preventDefault\(\); location\.hash = href\.slice\(1\); return; \}/.test(sf)
    && /spot\.focus\(\{ preventScroll: true \}\)/.test(sf) && /if \(location\.pathname === "\/" \|\|/.test(sf));

  // "$'" and "$`" in listing or agent text must stay text (a replacement string would copy the page into itself).
  const dollar = mod.listingPage(SHELL, Object.assign({}, LISTING, { title: "Lot $' and $` and $&", description: "Price $' firm" }), "https://example.test");
  const dollarAgent = mod.agentPage(SHELL, Object.assign({}, AGENT, { pitch: "Homes $` in Lipa $'" }), "https://example.test", false);
  c("a title, description or pitch with $' or $` keeps the page whole and the text as typed",
    (dollar.match(/<\/head>/g) || []).length === 1 && (dollar.match(/<body/g) || []).length === 1 && dollar.includes("<title>Lot $' and $` and $&amp;")
    && (dollarAgent.match(/<\/head>/g) || []).length === 1 && dollarAgent.includes("Homes $` in Lipa $'"));

  console.log(fail ? fail + "/" + (pass + fail) + " FAILED" : "ALL GREEN (" + pass + " checks)");
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log("[FAIL] worker test crashed — " + (e && e.stack || e)); process.exit(1); });
