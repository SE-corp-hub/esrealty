// Edge functions deploy with only the files inside supabase/functions, so an
// import from outside that folder breaks the deploy. Fail if any function
// reaches outside it.
const fs = require("fs");
const path = require("path");
const fnDir = path.join(__dirname, "..", "supabase", "functions");
let failed = 0;
for (const name of fs.readdirSync(fnDir)) {
  const file = path.join(fnDir, name, "index.ts");
  if (!fs.existsSync(file)) continue;
  const text = fs.readFileSync(file, "utf8");
  if (/from\s+["']\.\.\/\.\.\/|import\s+["']\.\.\/\.\.\//.test(text)) {
    failed++;
    console.log("FAIL " + name + " imports a file outside supabase/functions; deploys can't bundle it");
  } else {
    console.log("PASS " + name + " is self-contained");
  }
}
// The words of the Market page are copied into _shared for the Facebook service: node build_app.js keeps them the same.
const text = (f) => fs.readFileSync(f, "utf8").replace(/\r\n/g, "\n");
for (const f of ["share_pages.js", "market_words.js"]) {
  const same = text(path.join(fnDir, "_shared", f)) === text(path.join(__dirname, "..", "js", f));
  if (!same) failed++;
  console.log((same ? "PASS " : "FAIL ") + "supabase/functions/_shared/" + f + " is the same as js/" + f + (same ? "" : "; run node build_app.js"));
}
if (failed) process.exit(1);
