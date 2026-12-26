# Paid Location Business Report (2026-12-26)

Full plan, with the references, gaps and decisions: https://claude.ai/artifact/GhMBEiYNmoN25Nnm7x323m

## What the first build is

One product, the Location Business Report (P999 by default), for any pin in the Philippines, and a
free snapshot of the area for pins in Batangas. A customer finds the lot on a map, says what
they want to know (and describes their business idea, if they have one), describes the lot,
sees real numbers for free, pays on PayMongo's page, and gets a link to a
report page with a PDF and a spreadsheet. A few minutes after payment that page shows a quick
report, written by rule from the calculator's figures and marked as not yet checked (the owner's
choice on 2026-12-26: "Quick now, checked later"). A person then makes the checked report with
the calculator, starting from the quick one; the program checks it before it can be published,
and it replaces the quick report by the promised time.

It ships switched off. The Super Admin turns it on in Brokerage > Report orders.

## Where things are

| Part | Files |
| --- | --- |
| Public pages (`#/location-report`, `#/report/...`) | `js/location_report.js`, `css/location_report.css`, `js/location_report_pdf.js` |
| Site wiring: routes, menu link, listing link, privacy notice | `js/storefront.js`, `js/sf_extras.js` |
| Back office tab | `js/report_orders.js`, tab added in `js/app.js` |
| Orders, payment, publishing | `supabase/functions/report-order/` (see its README) |
| Tables | `supabase/migrations/0024_report_orders.sql` |
| Calculator, draft tool, snapshot builder | `tools/location/` |
| Batangas snapshot and the sample report | `data/location-snapshot/` (rebuilt monthly by `location-snapshot.yml`) |
| Quick report | `tools/location/quick_report.js` (the rules), `tools/location/quick_job.js` and `location-quick-report.yml` (the job, every five minutes) |
| Late-order alert | `tools/report_orders_overdue.js`, a step in `lead-response.yml` |
| Tests | `tests/report_order_node.js`, `report_guard_node.js`, `location_snapshot_node.js`, `paid_location_report_node.js`, `quick_report_node.js`, `location_report_e2e.js`, `tests/db/test_report_orders.sql` |

## Rules that must hold

- The report is a data report. It recommends a business and states facts about the land. It does
  not recommend a land use, and it does not use the words appraisal, feasibility study or highest
  and best use. That work needs a licensed professional (RA 9646, RA 10587).
- Every figure in a sentence comes from the calculator or the report's own tables.
- The quick report passes the same checks as a published one, says on the page and in the PDF
  that a person has not checked it, and never claims high confidence.
- The private link is the only key to a report. Its code is never stored, only its hash.
- The menu link and the other ways in show only while the page is on.

## Left for later

Lot comparison, the broker pack, the reviewed study as a product, satellite view, photo upload,
automatic refunds, Apify rivals from a job, the report in Filipino.
