#!/usr/bin/env node
// The quick report job, for .github/workflows/location-quick-report.yml.
//
// A paid Location Business Report order gets a quick report a few minutes after payment: the
// calculator's figures (loc.py full) turned into sentences by rule (quick_report.js), checked
// with the same rules as a published report, then saved for the order page to show as "not yet
// checked". A person still prepares the checked report by the promised time.
//
//   node tools/location/quick_job.js --count   how many orders wait (sets the step output "waiting")
//   node tools/location/quick_job.js --run     makes them, three at most in one run
//
// With an ANTHROPIC_API_KEY, Claude reads the shop list and the first businesses before the report is saved
// (claude_check.js). Without one, or when that check fails, the report goes out as the rules made it.
//
// "See first" (migration 0026): an unpaid order that asked for a free first result is counted the same way, after the
// paid ones. Claude is not asked for it, so a free result costs nothing, and its teaser (look_teaser.js) is saved with
// the report: the teaser is all the order page shows before payment.
//
// Uses public.report_quick_waiting / _claim / _save / _skip (migrations 0024 and 0026). The repository is
// public, so the log shows counts only: no order numbers, pins, answers or report text.
"use strict";
const fs = require("fs");
const path = require("path");
const { execFile } = require("child_process");
const { pathToFileURL } = require("url");
const { runSql, dollarTag } = require("../supabase_sql.js");
const { quick } = require("./quick_report.js");
const claude = require("./claude_check.js");
const { teaser } = require("./look_teaser.js");

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// The calculator's record for a pin. Its own output is never printed.
function calc(lat, lon) {
  return new Promise((resolve, reject) => {
    execFile(process.env.PYTHON || "python", [path.join(__dirname, "loc.py"), "full", String(Number(lat)), String(Number(lon))], { maxBuffer: 30e6, timeout: 300000 }, (err, stdout) => {
      if (err) return reject(new Error("The calculator stopped" + (err.killed ? " (too slow)" : "")));
      try { resolve(JSON.parse(stdout)); } catch (e) { reject(new Error("The calculator's answer could not be read")); }
    });
  });
}

// The checks a published report must pass (Node 22.18+ loads the .ts file directly).
async function problemsOf(report, orderNo) {
  const L = await import(pathToFileURL(path.join(__dirname, "../../supabase/functions/report-order/logic.ts")).href);
  return [...L.validateReport(report, orderNo), ...L.numberGuard(report)];
}

function notSetUp(e) { return /report_quick_(waiting|claim)/.test(String(e && e.message)) && /does not exist|not exist/i.test(String(e && e.message)); }

// The report again after Claude read the shop list. Whatever goes wrong, the first report stands.
async function second(ai, record, order, res, { today, check, out }) {
  try {
    const { d, used } = await claude.check(ai, record, order, res.report), again = quick(d, order, today);
    out("Claude check: " + d.ai.read + " names read, " + d.ai.left_out.length + " left out, " + d.ai.doubts.length + " doubts (" + used.input + " tokens in, " + used.output + " out).");
    if (again.skip || (await check(again.report, order.order_no)).length) { out("Claude check: the new report did not pass the checks, so the first one is used."); return res; }
    return again;
  } catch (e) { out("Claude check left out: " + String(e && e.message).slice(0, 80)); return res; }
}

async function main(argv, deps = {}) {
  const run = deps.run || runSql, out = deps.out || console.log, figures = deps.calc || calc, check = deps.check || problemsOf;
  const today = deps.today || new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
  if (argv.indexOf("--count") !== -1) {
    let n = 0;
    try { const rows = await run("select public.report_quick_waiting() as n"); n = Number(rows && rows[0] && rows[0].n) || 0; }
    catch (e) { if (!notSetUp(e)) throw e; out("Not set up yet: apply migration 0024 (Actions > Apply database migration). Nothing was checked."); }
    out("Orders waiting for a quick report: " + n + ".");
    if (process.env.GITHUB_OUTPUT && !deps.run) fs.appendFileSync(process.env.GITHUB_OUTPUT, "waiting=" + n + "\n");
    return { waiting: n };
  }
  let rows;
  try { rows = await run("select * from public.report_quick_claim(3)"); }
  catch (e) { if (!notSetUp(e)) throw e; out("Not set up yet: apply migration 0024. Nothing was made."); return { made: 0, skipped: 0, failed: 0 }; }
  const tally = { made: 0, skipped: 0, failed: 0, looks: 0 };
  let ai = null;
  if (Array.isArray(rows) && rows.length) try { ai = deps.ai !== undefined ? deps.ai : claude.client(); } catch (e) { out("Claude check: its tools are not installed, so it was left out."); }
  const skip = (id, why) => { const t = dollarTag(why); return run("select public.report_quick_skip('" + id + "'::uuid, " + t + why + t + ") as ok"); };
  for (const o of Array.isArray(rows) ? rows : []) {
    if (!UUID.test(String(o.id))) { tally.failed++; continue; }
    try {
      const order = { order_no: o.order_no, goal: o.goal || {}, lot: o.lot || {}, place: o.place || {}, shops: o.shops || [], checks: o.checks || [] };
      const record = await figures(o.lat, o.lon), copy = () => JSON.parse(JSON.stringify(record));
      let res = quick(copy(), order, today);
      if (res.skip) { await skip(o.id, res.skip); tally.skipped++; continue; }
      const look = o.look === true;
      if (ai && !look) res = await second(ai, record, order, res, { today, check, out });
      const problems = await check(res.report, o.order_no);
      if (problems.length) {
        out("A quick report did not pass the checks (" + problems.length + "): " + problems.slice(0, 5).map((p) => p.where).join(", "));
        await skip(o.id, "The automatic report did not pass the checks");
        tally.skipped++; continue;
      }
      const json = (v) => "convert_from(decode('" + Buffer.from(JSON.stringify(v), "utf8").toString("base64") + "', 'base64'), 'utf8')::jsonb";
      // Not paid yet: the teaser goes with the report, and the order page shows the teaser alone.
      const first = look ? teaser(res.report, order) : null;
      const save = (report) => run("select public.report_quick_save('" + o.id + "'::uuid, " + json(report) + (first ? ", " + json(first) : "") + ") as ok");
      // The pictures are most of the size. If the database will not take them, the customer still gets the report.
      try { await save(res.report); }
      catch (e) { if (!res.report.scene) throw e; const { scene, ...plain } = res.report; await save(plain); out("One quick report was saved without its pictures."); }
      tally.made++; if (look) tally.looks++;
    } catch (e) {
      tally.failed++;
      out("One quick report failed: " + String(e && e.message).slice(0, 120));
      // The second failure is the last try: a person takes it from here.
      if (Number(o.tries) >= 2) { try { await skip(o.id, "The automatic job failed twice"); } catch (_e) { /* the next run reports it */ } }
    }
  }
  out("Quick reports made: " + tally.made + (tally.looks ? " (" + tally.looks + " of them free first results)" : "") + ". Left to a person: " + tally.skipped + ". Failed: " + tally.failed + ".");
  return tally;
}

if (require.main === module) {
  main(process.argv.slice(2)).then((t) => process.exit(t && t.failed ? 1 : 0), (e) => { console.error("::error::" + (e && e.message || e)); process.exit(1); });
}
module.exports = { main, calc };
