#!/usr/bin/env node
// Hourly check for paid Location Business Report orders that are past their promised time, for
// .github/workflows/lead-response.yml.
//
// A paid order that is not delivered by its ready-by time puts "Location report overdue" in the
// Super Admins' bell, once per order. The office then publishes the report or refunds it.
//
//   node tools/report_orders_overdue.js            work it out only (nothing is sent)
//   node tools/report_orders_overdue.js --send     send
//
// Calls public.report_orders_overdue_sweep() (migration 0024). The repository is public, so the
// log shows counts only: no order numbers, no people.
"use strict";
const { runSql } = require("./supabase_sql.js");

async function main(argv, run = runSql, out = console.log) {
  const send = argv.indexOf("--send") !== -1;
  let rows;
  try {
    rows = await run("select * from public.report_orders_overdue_sweep(" + (send ? "false" : "true") + ")");
  } catch (e) {
    const msg = String(e && e.message);
    if (/report_orders_overdue_sweep/.test(msg) && /does not exist|not exist/i.test(msg)) {
      out("Not set up yet: apply migration 0024 (Actions > Apply database migration). Nothing was checked.");
      return { found: 0, sent: 0, pending: true };
    }
    throw e;
  }
  const list = Array.isArray(rows) ? rows : [];
  const worst = list.reduce((m, r) => Math.max(m, Number(r.hours_late) || 0), 0);
  out("Paid report orders past their promised time and not yet flagged: " + list.length + (list.length ? " (the latest is " + worst + " hours late)." : "."));
  if (!send) { out("Worked out only: nothing was sent."); return { found: list.length, sent: 0 }; }
  const sent = list.filter((r) => r.alerted === true).length;
  out("Sent " + sent + " alerts to the Super Admins' bell.");
  return { found: list.length, sent };
}

if (require.main === module) {
  main(process.argv.slice(2)).then(() => process.exit(0), (e) => { console.error("::error::" + (e && e.message || e)); process.exit(1); });
}
module.exports = { main };
