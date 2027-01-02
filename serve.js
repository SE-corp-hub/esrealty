const http = require("http");
const fs = require("fs");
const path = require("path");

const SHARE = require("./js/share_pages.js");
const ROOT = __dirname;
const PORT = process.env.PORT || 8931;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".js.map": "application/json",
  ".txt": "text/plain; charset=utf-8",
  ".woff2": "font/woff2"
};

const server = http.createServer((req, res) => {
  try {
    let urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
    /* On the site the Worker answers these (worker/index.js): the app itself, with <base href="/">. */
    if (urlPath !== "/" && (/^\/(listing|agents)\/[^/]+\/?$/.test(urlPath) || SHARE.byPath(urlPath))) {
      res.writeHead(200, { "Content-Type": MIME[".html"], "Cache-Control": "no-cache" });
      return res.end(fs.readFileSync(path.join(ROOT, "index.html"), "utf8").replace(/<head([^>]*)>/i, (m) => m + '\n<base href="/">'));
    }
    if (urlPath.endsWith("/")) urlPath += "index.html";
    const filePath = path.normalize(path.join(ROOT, urlPath));
    const rootWithSep = ROOT.endsWith(path.sep) ? ROOT : ROOT + path.sep;
    if (filePath !== ROOT && !filePath.startsWith(rootWithSep)) {
      res.writeHead(403);
      return res.end("Forbidden");
    }
    fs.readFile(filePath, (err, data) => {
      if (err) {
        const fallback = path.join(ROOT, "404.html");
        if (urlPath !== "/404.html" && fs.existsSync(fallback)) {
          res.writeHead(404, { "Content-Type": MIME[".html"] });
          return res.end(fs.readFileSync(fallback));
        }
        res.writeHead(404, { "Content-Type": "text/plain" });
        return res.end("Not found");
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream", "Cache-Control": "no-cache" });
      res.end(data);
    });
  } catch (e) {
    res.writeHead(500);
    res.end("Server error");
  }
});

server.listen(PORT, "127.0.0.1", () => console.log("SEA ESTATES running at http://localhost:" + PORT));
