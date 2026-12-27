// TRIAL BRANCH ONLY. One town with and without the Claude check. Prints counts, line numbers and fixed words.
"use strict";
const crypto = require("crypto");
const { calc } = require("./quick_job.js");
const { quick } = require("./quick_report.js");
const C = require("./claude_check.js");
const TODAY = "2026-12-27";
const order = { order_no: "LR-ABCDEFGH", goal: { mode: "best" }, lot: { area: "I don't know", road: "Main road" }, place: {} };
const say = (label, r) => console.log(label + " | " + r.verdict.score + " | " + r.verdict.sentence + " | " + r.businesses.map((b) => b.name + " " + b.score).join(", "));
(async () => {
  const [town, lat, lon] = process.argv.slice(2);
  const ai = C.client();
  if (!ai) { console.log("KEY MISSING: the secret ANTHROPIC_API_KEY is not there."); process.exit(2); }
  const d = await calc(lat, lon), copy = () => JSON.parse(JSON.stringify(d));
  const first = quick(copy(), order, TODAY).report, q = C.question(d, order, first);
  console.log("town " + town + " | lines " + q.lines.length + " | list " + crypto.createHash("sha256").update(q.text).digest("hex").slice(0, 12));
  say("WITHOUT", first);
  const t = Date.now();
  let m;
  try { m = await ai.beta.messages.create(C.request(q)); }
  catch (e) {
    const s = String(e && e.message);
    console.log("NO ANSWER | status " + (Number(e && e.status) || "none") + " | " + [["credit balance", "no credit"], ["x-api-key", "key not accepted"], ["retention", "retention setting"], ["workspace", "workspace"], ["model", "model"], ["fallback", "fallback"], ["schema", "schema"]].filter((x) => s.toLowerCase().indexOf(x[0]) !== -1).map((x) => x[1]).join(", "));
    process.exit(3);
  }
  const u = m.usage || {};
  console.log("ANSWER | model " + m.model + " | stop " + m.stop_reason + " | in " + u.input_tokens + " out " + u.output_tokens + " | US$ " + ((u.input_tokens * 4 + u.output_tokens * 20) / 1e6).toFixed(4) + " | seconds " + Math.round((Date.now() - t) / 1000));
  const a = C.read(m, q), at = new Map(q.lines.map((x, i) => [x.kind + "\n" + x.id, i + 1]));
  console.log("LEFT OUT " + a.left_out.length + " | " + a.left_out.map((x) => at.get(x.kind + "\n" + x.id) + ":" + x.why).join(" "));
  console.log("DOUBTS | " + (Object.keys(a.doubts).map((k) => k + ": " + a.doubts[k]).join(", ") || "none"));
  const again = quick(C.apply(copy(), a, q), order, TODAY);
  if (again.skip) return console.log("WITH | skipped");
  say("WITH", again.report);
  const L = await import(require("url").pathToFileURL(require("path").join(__dirname, "../../supabase/functions/report-order/logic.ts")).href);
  console.log("PROBLEMS WITH THE REPORT | " + (L.validateReport(again.report, order.order_no).length + L.numberGuard(again.report).length));
})().catch((e) => { console.log("STOPPED | " + String(e && e.message).slice(0, 100)); process.exit(1); });
