/* The site's Cloudflare Worker (agent websites plan, Phase 0).
 *
 * Every file is still served by Cloudflare's asset server, with _headers applied, exactly as
 * before. Only the paths in wrangler.jsonc "run_worker_first" come here:
 *
 *   /listing/<id>   the normal site page, with that listing's title, description, photo and
 *                   schema.org data written into the HTML, so Facebook, Messenger and Google can
 *                   read it. The app then opens the listing as usual (storefront.js reads the path).
 *   /agents/<slug>  an agent's page, the same way: name, licence, pitch and photo in the HTML. While
 *                   AGENT_PAGES_INDEX is not "on" (until the lawyer's OK), it carries noindex. A page
 *                   that is not public (unpublished, licence expired, access revoked) answers 410.
 *   /services, /services/<service>, /value-guide, /town-prices, /town-prices/<town>, /agents, /location-report
 *                   the site's other pages, each with its own words and picture (js/share_pages.js), so sharing one
 *                   no longer shows the home page.
 *   /s/<code>       a short shared link: leads to its page with ?s=<code>, which remembers who shared it and where
 *                   (share_links, migration 0034). Preview readers get the page itself at once.
 *   /SE-<number>    a property by its short code, for a signboard or a comment.
 *   /sitemap.xml    every available listing, on the site's own address, and every published agent
 *                   page once AGENT_PAGES_INDEX is "on" (the directory's list, GET /agents).
 *   /photos/<path>  a public listing photo (Supabase bucket listing-photos), from its copy in Cloudflare
 *                   R2 (binding PHOTOS). The first request fetches it once from Supabase and keeps the
 *                   copy, so a photo leaves Supabase once instead of on every view (the free plan's
 *                   cached-egress quota). Uploads never overwrite a path, so copies are kept for good.
 *
 * The listing comes from the listing function with ?count=0, so these reads are not counted as
 * views. If the function is slow (over 1.5 s) or down, the plain site page is served instead and
 * the app loads the listing itself, so a share link never hangs or breaks. Facebook, Messenger and
 * the other preview readers do not run the app and keep the picture they get, so they are given up
 * to 6 s, and "try again later" rather than the home page's title when even that is not enough.
 */

import SHARE from "../js/share_pages.js";

const TIMEOUT_MS = 1500;
const READER_TIMEOUT_MS = 6000;
// What makes link previews and search results. iMessage calls itself facebookexternalhit too.
const PAGE_READERS = /facebookexternalhit|facebookcatalog|meta-external|twitterbot|linkedinbot|whatsapp|telegrambot|viber|slackbot|discordbot|skypeuripreview|pinterestbot|googlebot|google-inspectiontool|bingbot|applebot/i;
const API_CACHE_SECONDS = 60;
const SITEMAP_PAGES = 20; // 20 pages of 50 listings
const DEFAULT_SITE_URL = "https://esrealty.extraricestore.workers.dev";
const DEFAULT_API = "https://hdkmvwxgjgzbuycjrbyq.supabase.co/functions/v1/listing-api/api";
const DEFAULT_SUPABASE = "https://hdkmvwxgjgzbuycjrbyq.supabase.co";

// <user id>/<file>, as the app names uploads. Only these image types are served from the site's own
// address, never anything a browser could run (HTML, SVG).
const PHOTO_PATH = /^\/photos\/([A-Za-z0-9_-]{1,80}\/[A-Za-z0-9._-]{1,160})$/;
const PHOTO_TYPES = /^image\/(jpeg|png|webp|gif|avif)$/;
const PHOTO_KEEP_BYTES = 5 * 1024 * 1024;

// The same as the "/*" block in _headers (tests/worker_node.js keeps them equal). _headers is not
// applied to responses the Worker builds itself.
export const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "DENY",
  "Permissions-Policy": "geolocation=(self), camera=(), microphone=(), payment=(), usb=()",
  "Content-Security-Policy": "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob: https://*.supabase.co https://tradersgag6.github.io https://images.unsplash.com https://*.basemaps.cartocdn.com https://tile.openstreetmap.org https://*.tile.openstreetmap.org; connect-src 'self' https://*.supabase.co wss://*.supabase.co https://esrealty-market-scan.vercel.app https://nominatim.openstreetmap.org https://overpass-api.de https://lz4.overpass-api.de https://overpass.kumi.systems; frame-src 'self' https://www.google.com https://www.openstreetmap.org https://www.youtube-nocookie.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'",
};

const esc = (s) => String(s == null ? "" : s)
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const money = (n) => (Number(n) > 0 ? "PHP " + Number(n).toLocaleString("en-PH", { maximumFractionDigits: 0 }) : "");

const listPrice = (l) => Number((l.offer_type === "rent" ? l.rent : l.price) || 0);

const imageUrls = (l) => (Array.isArray(l.images) ? l.images : [])
  .map((x) => (typeof x === "string" ? x : (x && x.url) || ""))
  .filter((u) => /^https:\/\//.test(u));

const place = (l) => [l.barangay, l.city, l.province].filter(Boolean).join(", ");

// Facebook shows only the title, the text and the photo, so the price goes in the title and the size
// and place start the text.
const priceWords = (l) => (listPrice(l) > 0 ? money(listPrice(l)) + (l.offer_type === "rent" ? " a month" : "") : "");
const count = (n, one) => (Number(n) > 0 ? Number(n) + " " + one + (Number(n) === 1 ? "" : "s") : "");
const sqm = (n, what) => (Number(n) > 0 ? what + " " + Number(n).toLocaleString("en-PH", { maximumFractionDigits: 0 }) + " sqm" : "");
const GONE = { sold: "Sold", rented: "Rented" };
const cardTitle = (l) => (GONE[l.status] ? GONE[l.status] + " · " + (l.title || "Property") : [l.title || "Property", priceWords(l)].filter(Boolean).join(" · "));
const cardText = (l) => {
  const facts = [[l.city, l.province].filter(Boolean).join(", "), count(l.bedrooms, "bedroom"), sqm(l.floor_area_sqm, "floor"), sqm(l.lot_size_sqm, "lot")].filter(Boolean).join(" · ");
  return (facts ? facts + ". " : "") + describe(l);
};

const describe = (l) => String(l.description || "").replace(/\s+/g, " ").trim().slice(0, 300)
  || [l.property_type || "Property", "for", l.offer_type === "rent" ? "rent" : "sale", place(l) ? "in " + place(l) : ""].join(" ").trim() + ".";

function html(body, status, extra) {
  return new Response(body, {
    status,
    headers: { ...SECURITY_HEADERS, "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache, must-revalidate", ...(extra || {}) },
  });
}

async function getJson(url, waitMs) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), waitMs || TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: ctrl.signal,
      cf: { cacheTtl: API_CACHE_SECONDS, cacheEverything: true },
    });
    return { status: res.status, body: res.ok ? await res.json() : null };
  } catch (e) {
    return { status: 0, body: null }; // slow or unreachable
  } finally {
    clearTimeout(timer);
  }
}

async function appShell(request, env) {
  const res = await env.ASSETS.fetch(new Request(new URL("/", request.url), { headers: { Accept: "text/html" } }));
  return res.text();
}

// Pages served from a path need <base href="/"> so the site's relative file paths keep working.
export function withBase(page) {
  return /<base\s/i.test(page) ? page : page.replace(/<head([^>]*)>/i, (m) => m + '\n<base href="/">');
}

// Listing and agent text goes into these tags, so the replacement is always a function: a
// replacement string would treat "$'" or "$`" in a title as "copy the rest of the page here".
function setTag(page, pattern, tag) {
  return pattern.test(page) ? page.replace(pattern, () => tag) : page.replace(/<\/head>/i, () => tag + "\n</head>");
}

// The picture of a page: the home page's own picture and address tags are taken out, so a page never carries two.
function setPicture(page, img, w, h) {
  let out = page.replace(/[ \t]*<meta property="og:(?:image(?::[a-z]+)?|url)"[^>]*>\n?/gi, "");
  out = setTag(out, /<meta name="twitter:card"[^>]*>/i, '<meta name="twitter:card" content="' + (img ? "summary_large_image" : "summary") + '">');
  if (!img) return out;
  return out.replace(/<\/head>/i, () => '<meta property="og:image" content="' + esc(img) + '">\n'
    + (w ? '<meta property="og:image:width" content="' + w + '">\n<meta property="og:image:height" content="' + h + '">\n' : "") + "</head>");
}
const ownPicture = (siteUrl, pic) => siteUrl + "/assets/share/" + pic + ".jpg";

export function listingPage(page, l, siteUrl) {
  const url = siteUrl + "/listing/" + encodeURIComponent(l.id);
  const title = String(l.title || "Property") + " | SEA ESTATES";
  const desc = describe(l);
  const img = imageUrls(l)[0] || "";
  const price = listPrice(l);
  const ld = {
    "@context": "https://schema.org",
    "@type": "RealEstateListing",
    name: l.title || "Property",
    description: desc,
    url,
    image: imageUrls(l).slice(0, 5),
    datePosted: l.published_at || undefined,
    address: { "@type": "PostalAddress", streetAddress: [l.address, l.barangay].filter(Boolean).join(", "), addressLocality: l.city || "", addressRegion: l.province || "", addressCountry: "PH" },
    offers: { "@type": "Offer", priceCurrency: "PHP", price, availability: "https://schema.org/" + (GONE[l.status] ? "SoldOut" : "InStock"), url },
  };
  let out = withBase(page);
  out = setTag(out, /<title>[\s\S]*?<\/title>/i, "<title>" + esc(title) + "</title>");
  out = setTag(out, /<meta name="description"[^>]*>/i, '<meta name="description" content="' + esc(desc) + '">');
  out = setTag(out, /<meta property="og:title"[^>]*>/i, '<meta property="og:title" content="' + esc(cardTitle(l)) + '">');
  out = setTag(out, /<meta property="og:description"[^>]*>/i, '<meta property="og:description" content="' + esc(cardText(l)) + '">');
  // A listing without a photo shows its town, never an empty card.
  out = img ? setPicture(out, img) : setPicture(out, ownPicture(siteUrl, townSlug(l.city) ? "town-" + townSlug(l.city) : "home"), 1200, 630);
  const extra = [
    '<link rel="canonical" href="' + esc(url) + '">',
    '<meta property="og:url" content="' + esc(url) + '">',
    price ? '<meta property="og:price:amount" content="' + price + '">\n<meta property="og:price:currency" content="PHP">' : "",
    // "<" is escaped so text in a listing cannot close the script block.
    '<script type="application/ld+json">' + JSON.stringify(ld).replace(/</g, "\\u003c") + "</script>",
  ].filter(Boolean).join("\n");
  out = out.replace(/<\/head>/i, () => extra + "\n</head>");
  // A short readable summary for crawlers that do not run scripts; people with scripts see the app.
  const summary = '<noscript><h1>' + esc(l.title || "Property") + "</h1><p>"
    + esc([priceWords(l), place(l)].filter(Boolean).join(" · "))
    + "</p><p>" + esc(desc) + "</p></noscript>";
  return out.replace(/<body([^>]*)>/i, (m) => m + "\n" + summary);
}

async function listingRoute(request, env, id) {
  const siteUrl = (env.SITE_URL || DEFAULT_SITE_URL).replace(/\/$/, "");
  const api = (env.LISTING_API || DEFAULT_API).replace(/\/$/, "");
  const reader = PAGE_READERS.test(request.headers.get("User-Agent") || "");
  const [shell, found] = await Promise.all([
    appShell(request, env),
    getJson(api + "/listings/" + encodeURIComponent(id) + "?count=0", reader ? READER_TIMEOUT_MS : TIMEOUT_MS),
  ]);
  const listing = found.body && found.body.data;
  if (listing && listing.id) return html(listingPage(shell, listing, siteUrl), 200);
  if (found.status === 404) {
    // Gone: say so to search engines; people still get the site, which shows the listing as missing.
    let page = withBase(shell).replace(/<\/head>/i, '<meta name="robots" content="noindex">\n</head>');
    page = setTag(page, /<meta property="og:title"[^>]*>/i, '<meta property="og:title" content="This property is no longer on our website">');
    page = setTag(page, /<meta property="og:description"[^>]*>/i, '<meta property="og:description" content="Open it to see similar homes and lots in Batangas, or ask us for one like it.">');
    return html(page, 404);
  }
  // Slow or down. A person's app loads the listing itself; a preview reader comes back later.
  return reader ? html(withBase(shell), 503, { "Retry-After": "60" }) : html(withBase(shell), 200);
}

const townName = SHARE.townName;

export function agentPage(page, a, siteUrl, indexable) {
  const url = siteUrl + "/agents/" + encodeURIComponent(a.slug);
  const towns = (a.towns || []).map(townName);
  const title = a.name + ", " + a.role_label + " | SEA ESTATES";
  const desc = String(a.pitch || "").trim() || (a.role_label + (towns.length ? " in " + towns.slice(0, 3).join(", ") + ", Batangas" : " in Batangas") + ", with SEA ESTATES.");
  const img = [a.photo, a.cover].find((u) => /^https:\/\//.test(u || "")) || "";
  // The 1200 x 630 preview image made when the page was published (My website); the photo otherwise.
  const share = /^https:\/\//.test(a.og_image || "") ? a.og_image : img;
  const ld = {
    "@context": "https://schema.org", "@type": "RealEstateAgent", name: a.name, url, description: desc,
    image: img || undefined,
    telephone: (a.contacts && a.contacts.call) || undefined,
    areaServed: towns.length ? towns.map((t) => ({ "@type": "City", name: t + ", Batangas" })) : undefined,
    memberOf: { "@type": "RealEstateAgent", name: "SEA ESTATES" },
  };
  let out = withBase(page);
  out = setTag(out, /<title>[\s\S]*?<\/title>/i, "<title>" + esc(title) + "</title>");
  out = setTag(out, /<meta name="description"[^>]*>/i, '<meta name="description" content="' + esc(desc) + '">');
  out = setTag(out, /<meta property="og:title"[^>]*>/i, '<meta property="og:title" content="' + esc(a.name + ", " + a.role_label) + '">');
  out = setTag(out, /<meta property="og:description"[^>]*>/i, '<meta property="og:description" content="' + esc(desc) + '">');
  out = share === a.og_image ? setPicture(out, share, 1200, 630) : setPicture(out, share || ownPicture(siteUrl, "agents"));
  out = out.replace(/<\/head>/i, () => [
    '<link rel="canonical" href="' + esc(url) + '">',
    '<meta property="og:url" content="' + esc(url) + '">',
    '<meta property="og:type" content="profile">',
    indexable ? "" : '<meta name="robots" content="noindex">',
    '<script type="application/ld+json">' + JSON.stringify(ld).replace(/</g, "\\u003c") + "</script>",
  ].filter(Boolean).join("\n") + "\n</head>");
  const lic = a.licence ? "Licence no. " + a.licence.no + ", checked by SEA ESTATES." : "";
  const summary = "<noscript><h1>" + esc(a.name) + "</h1><p>" + esc(a.role_label + (towns.length ? " in " + towns.join(", ") : "")) + "</p><p>" + esc(desc) + "</p>" + (lic ? "<p>" + esc(lic) + "</p>" : "") + "</noscript>";
  return out.replace(/<body([^>]*)>/i, (m) => m + "\n" + summary);
}

async function agentRoute(request, env, slug) {
  const siteUrl = (env.SITE_URL || DEFAULT_SITE_URL).replace(/\/$/, "");
  const api = (env.LISTING_API || DEFAULT_API).replace(/\/$/, "");
  const [shell, found] = await Promise.all([
    appShell(request, env),
    getJson(api + "/agents/" + encodeURIComponent(slug) + "?count=0"),
  ]);
  const agent = found.body && found.body.data;
  // The office corrected the name: the old address (and printed QR codes) lead to the new one for good.
  if (agent && agent.slug && agent.slug !== slug.toLowerCase()) {
    return new Response(null, { status: 301, headers: { ...SECURITY_HEADERS, Location: "/agents/" + encodeURIComponent(agent.slug), "Cache-Control": "no-cache" } });
  }
  if (agent && agent.slug) return html(agentPage(shell, agent, siteUrl, env.AGENT_PAGES_INDEX === "on"), 200);
  if (found.status === 404) {
    // Not public (unpublished, licence expired, access revoked): gone, so search engines drop it.
    return html(withBase(shell).replace(/<\/head>/i, '<meta name="robots" content="noindex">\n</head>'), 410);
  }
  return html(withBase(shell).replace(/<\/head>/i, '<meta name="robots" content="noindex">\n</head>'), 200); // slow or down
}

// Town pages (/homes/<town>, 2026-11-09): one address per Batangas town that Google can index,
// e.g. "Property for sale in Lipa City, Batangas". People get the site's search for that town.
export const BATANGAS_TOWNS = SHARE.TOWNS;
// What the listing search is asked for: the town's distinctive name ("Lipa" also finds "Lipa City").
export const townQuery = (slug) => townName(slug).replace(/ City$/, "").replace(/^Sto\. /, "").replace(/^Sta\. /, "");
export const townSlug = (city) => {
  const c = String(city || "").toLowerCase().replace(/\bcity of\b/, "").replace(/\./g, "").replace(/ñ/g, "n").trim();
  return BATANGAS_TOWNS.find((slug) => {
    const name = townName(slug).toLowerCase().replace(/\./g, "").replace(/ city$/, "");
    return c === name || c === name + " city" || (name === "sto tomas" && /^(santo|sto) tomas( city)?$/.test(c)) || (name === "sta teresita" && /^(santa|sta) teresita$/.test(c));
  }) || "";
};

export function townPage(page, slug, listings, siteUrl) {
  const name = townName(slug);
  const url = siteUrl + "/homes/" + slug;
  const title = "Property for sale and rent in " + name + ", Batangas | SEA ESTATES";
  const live = (listings || []).filter((l) => l && l.id);
  const desc = live.length
    ? live.length + " propert" + (live.length === 1 ? "y" : "ies") + " for sale or rent in " + name + ", Batangas: houses and lots, lots and more, with photos, prices and a free Value Guide."
    : "Houses, lots and other property in " + name + ", Batangas, from SEA ESTATES, with a free Value Guide for your own property.";
  let out = withBase(page);
  out = setTag(out, /<title>[\s\S]*?<\/title>/i, "<title>" + esc(title) + "</title>");
  out = setTag(out, /<meta name="description"[^>]*>/i, '<meta name="description" content="' + esc(desc) + '">');
  out = setTag(out, /<meta property="og:title"[^>]*>/i, '<meta property="og:title" content="' + esc("Property in " + name + ", Batangas") + '">');
  out = setTag(out, /<meta property="og:description"[^>]*>/i, '<meta property="og:description" content="' + esc(desc) + '">');
  const img = live.map((l) => imageUrls(l)[0]).find(Boolean) || "";
  const ld = {
    "@context": "https://schema.org", "@type": "ItemList", name: "Property in " + name + ", Batangas", url,
    itemListElement: live.slice(0, 24).map((l, i) => ({ "@type": "ListItem", position: i + 1, url: siteUrl + "/listing/" + encodeURIComponent(l.id), name: l.title || "Property" })),
  };
  // A photo of a property there; the town from the air when none is for sale.
  out = img ? setPicture(out, img) : setPicture(out, ownPicture(siteUrl, "town-" + slug), 1200, 630);
  const extra = [
    '<link rel="canonical" href="' + esc(url) + '">',
    '<meta property="og:url" content="' + esc(url) + '">',
    '<script type="application/ld+json">' + JSON.stringify(ld).replace(/</g, "\\u003c") + "</script>",
  ].filter(Boolean).join("\n");
  out = out.replace(/<\/head>/i, () => extra + "\n</head>");
  const items = live.slice(0, 24).map((l) => '<li><a href="/listing/' + esc(encodeURIComponent(l.id)) + '">' + esc(l.title || "Property") + "</a> "
    + esc([priceWords(l), place(l)].filter(Boolean).join(" · ")) + "</li>").join("");
  const summary = "<noscript><h1>Property in " + esc(name) + ", Batangas</h1><p>" + esc(desc) + "</p>" + (items ? "<ul>" + items + "</ul>" : "") + "</noscript>";
  return out.replace(/<body([^>]*)>/i, (m) => m + "\n" + summary);
}

async function townRoute(request, env, slug) {
  const siteUrl = (env.SITE_URL || DEFAULT_SITE_URL).replace(/\/$/, "");
  const api = (env.LISTING_API || DEFAULT_API).replace(/\/$/, "");
  const [shell, found] = await Promise.all([
    appShell(request, env),
    getJson(api + "/listings?per_page=24&city=" + encodeURIComponent(townQuery(slug))),
  ]);
  return html(townPage(shell, slug, (found.body && found.body.data) || [], siteUrl), 200);
}

// The site's other pages: their words and picture come from js/share_pages.js, so they need no answer from anywhere.
export function sitePage(page, p, siteUrl) {
  const url = siteUrl + p.path;
  let out = withBase(page);
  out = setTag(out, /<title>[\s\S]*?<\/title>/i, "<title>" + esc(p.title + " | SEA ESTATES") + "</title>");
  out = setTag(out, /<meta name="description"[^>]*>/i, '<meta name="description" content="' + esc(p.text) + '">');
  out = setTag(out, /<meta property="og:title"[^>]*>/i, '<meta property="og:title" content="' + esc(p.title) + '">');
  out = setTag(out, /<meta property="og:description"[^>]*>/i, '<meta property="og:description" content="' + esc(p.text) + '">');
  out = setPicture(out, ownPicture(siteUrl, p.pic), 1200, 630);
  out = out.replace(/<\/head>/i, () => ['<link rel="canonical" href="' + esc(url) + '">', '<meta property="og:url" content="' + esc(url) + '">',
    // The report is not open to visitors yet: nothing for a search engine to list.
    p.whenOpen ? '<meta name="robots" content="noindex">' : ""].filter(Boolean).join("\n") + "\n</head>");
  return out.replace(/<body([^>]*)>/i, (m) => m + "\n<noscript><h1>" + esc(p.title) + "</h1><p>" + esc(p.text) + "</p></noscript>");
}

const LINK_CODE = /^\/s\/([2-9a-hjkmnp-z]{6})\/?$/i;
const PROPERTY_CODE = /^\/se-(\d{1,9})\/?$/i;
const redirect = (to) => new Response(null, { status: 302, headers: { ...SECURITY_HEADERS, Location: to, "Cache-Control": "no-store" } });

// Where a short link goes. An unknown or old one leads home, never to an error: it is printed on paper.
async function linkRoute(request, env, code) {
  const api = (env.LISTING_API || DEFAULT_API).replace(/\/$/, "");
  const reader = PAGE_READERS.test(request.headers.get("User-Agent") || "");
  const found = await getJson(api + "/links/" + code, reader ? READER_TIMEOUT_MS : TIMEOUT_MS * 2);
  const link = found.body && found.body.data;
  const path = link ? SHARE.pathOf(link.kind, link.key) : "/";
  if (reader) return found.status === 0 || found.status >= 500 ? new Response("Try again later", { status: 503, headers: { "Retry-After": "60" } }) : pageAt(request, env, path);
  return redirect(path + "?s=" + code);
}

// One of the site's pages by its address, without a redirect.
async function pageAt(request, env, path) {
  const listing = path.match(/^\/listing\/([^/]+)\/?$/);
  if (listing) {
    let id = "";
    try { id = decodeURIComponent(listing[1]); } catch (e) { id = ""; }
    if (id) return listingRoute(request, env, id);
  }
  const agent = path.match(/^\/agents\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?$/);
  if (agent) return agentRoute(request, env, agent[1]);
  const town = path.match(/^\/homes\/([a-z]+(?:-[a-z]+)*)\/?$/);
  if (town && BATANGAS_TOWNS.includes(town[1])) return townRoute(request, env, town[1]);
  const page = SHARE.byPath(path);
  if (page) return html(sitePage(await appShell(request, env), page, (env.SITE_URL || DEFAULT_SITE_URL).replace(/\/$/, "")), 200);
  return null;
}

async function sitemapRoute(env) {
  const siteUrl = (env.SITE_URL || DEFAULT_SITE_URL).replace(/\/$/, "");
  const api = (env.LISTING_API || DEFAULT_API).replace(/\/$/, "");
  const rows = [];
  for (let page = 1; page <= SITEMAP_PAGES; page++) {
    const r = await getJson(api + "/listings?status=available&per_page=50&page=" + page);
    const data = (r.body && r.body.data) || [];
    rows.push(...data);
    if (!r.body || page >= Number(r.body.total_pages || 0)) break;
  }
  // Agent pages join the sitemap only once they may be indexed (after the lawyer's OK).
  const agents = [];
  if (env.AGENT_PAGES_INDEX === "on") {
    const r = await getJson(api + "/agents");
    agents.push(...((r.body && r.body.data) || []).filter((a) => a && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(String(a.slug || ""))));
  }
  const urls = [
    "  <url><loc>" + esc(siteUrl + "/") + "</loc><changefreq>daily</changefreq></url>",
    ...SHARE.PAGES.filter((p) => p.path !== "/" && !p.whenOpen && (p.key !== "agents" || env.AGENT_PAGES_INDEX === "on")).map((p) => "  <url><loc>" + esc(siteUrl + p.path) + "</loc></url>"),
    ...SHARE.TOWNS.map((slug) => "  <url><loc>" + esc(siteUrl + "/town-prices/" + slug) + "</loc><changefreq>monthly</changefreq></url>"),
    ...agents.map((a) => "  <url><loc>" + esc(siteUrl + "/agents/" + a.slug) + "</loc></url>"),
    // A town page for each Batangas town that has a listing on the site.
    ...[...new Set(rows.map((x) => x && townSlug(x.city)).filter(Boolean))].sort()
      .map((slug) => "  <url><loc>" + esc(siteUrl + "/homes/" + slug) + "</loc><changefreq>daily</changefreq></url>"),
    ...rows.filter((x) => x && x.id).map((x) => "  <url><loc>" + esc(siteUrl + "/listing/" + encodeURIComponent(x.id)) + "</loc>"
      + (x.updated_at ? "<lastmod>" + esc(String(x.updated_at).slice(0, 10)) + "</lastmod>" : "") + "</url>"),
  ].join("\n");
  const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + urls + "\n</urlset>\n";
  return new Response(xml, { status: 200, headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600", "X-Content-Type-Options": "nosniff" } });
}

function photoResponse(request, body, type) {
  return new Response(request.method === "HEAD" ? null : body, {
    status: 200,
    headers: { "Content-Type": type, "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'" },
  });
}

async function photoRoute(request, env, key) {
  const missing = (status) => new Response("Photo not found", { status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
  if (key.split("/").some((part) => part === "." || part === "..")) return missing(404);
  if (env.PHOTOS) {
    const kept = await env.PHOTOS.get(key);
    const type = kept && kept.httpMetadata && kept.httpMetadata.contentType;
    if (kept && PHOTO_TYPES.test(type || "")) return photoResponse(request, kept.body, type);
  }
  let res = null;
  try { res = await fetch(String(env.SUPABASE_URL || DEFAULT_SUPABASE).replace(/\/$/, "") + "/storage/v1/object/public/listing-photos/" + key); } catch (e) { res = null; }
  if (!res) return missing(502);
  if (!res.ok) return missing(res.status >= 500 || res.status === 402 ? 502 : 404);
  const type = String(res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  if (!PHOTO_TYPES.test(type)) return missing(404);
  const bytes = await res.arrayBuffer();
  if (env.PHOTOS && bytes.byteLength <= PHOTO_KEEP_BYTES) {
    try { await env.PHOTOS.put(key, bytes, { httpMetadata: { contentType: type } }); } catch (e) { /* served anyway; kept next time */ }
  }
  return photoResponse(request, bytes, type);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "GET" || request.method === "HEAD") {
      const code = url.pathname.match(LINK_CODE);
      if (code) return linkRoute(request, env, code[1].toLowerCase());
      const property = url.pathname.match(PROPERTY_CODE);
      if (property) return redirect("/listing/SE-" + property[1] + url.search);
      const page = url.pathname === "/" ? null : await pageAt(request, env, url.pathname);
      if (page) return page;
      // A shared address nobody made, such as /services/abc: the home page, not an error.
      if (/^\/(services|town-prices|s)\//.test(url.pathname)) return redirect("/");
      if (url.pathname === "/sitemap.xml") return sitemapRoute(env);
      const p = url.pathname.match(PHOTO_PATH);
      if (p) return photoRoute(request, env, p[1]);
    }
    return env.ASSETS.fetch(request);
  },
};
