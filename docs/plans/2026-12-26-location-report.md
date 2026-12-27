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
| Demand and searches | `tools/location/search_demand.js`, `search_words.csv`, `js/location_demand.js` (the four signs) |
| Pictures, traffic, calculator | `tools/location/scene.py`, `traffic_counts.csv`, `traffic_fit.py`, `js/location_scene.js` (page and PDF parts), `js/location_money.js` (startup costs and sums) |
| Quick report | `tools/location/quick_report.js` (the rules), `tools/location/quick_job.js` and `location-quick-report.yml` (the job, every five minutes) |
| Late-order alert | `tools/report_orders_overdue.js`, a step in `lead-response.yml` |
| Tests | `tests/report_order_node.js`, `report_guard_node.js`, `location_snapshot_node.js`, `paid_location_report_node.js`, `quick_report_node.js`, `location_scene_node.js`, `location_demand_node.js`, `location_report_e2e.js`, `tests/db/test_report_orders.sql` |

## Rules that must hold

- The report is a data report. It recommends a business and states facts about the land. It does
  not recommend a land use, and it does not use the words appraisal, feasibility study or highest
  and best use. That work needs a licensed professional (RA 9646, RA 10587).
- Every figure in a sentence comes from the calculator or the report's own tables.
- The quick report passes the same checks as a published one, says on the page and in the PDF
  that a person has not checked it, and never claims high confidence.
- The private link is the only key to a report. Its code is never stored, only its hash.
- The menu link and the other ways in show only while the page is on.

## Tested on other places (26 December)

`loc.py full` was run on fifteen pins: Makati, Quezon City, Cebu, Davao, Cagayan de Oro, Tacloban,
Lipa, a town in Iloilo (Dingle), the edge of General Santos, a farm in Bukidnon, Bongao, Sagada,
Boracay, Siargao and open sea. Each run took 62 to 86 seconds and 4 to 5.2 GB of memory. What was
found, and what the build now does:

| Found | Now |
| --- | --- |
| A town with no outline on the map (Dingle) got no report | The nearest town centre within 15 km names it, and the report says so |
| In a city centre or on a small island the "similar places" were the pin's own neighbours, so the usual range equalled the count here | Similar places are taken more than 5 km away; where too few exist the record says `same_area` and the report makes no best-backed claim |
| City centres got no quick report ("no business stands out") | They get one that says so, shows the three nearest to a gap, and is marked as a busy centre |
| Visitor places (Boracay, Siargao, Sagada) were judged on residents only | Named as visitor areas, low confidence, nothing listed as crowded, and a crowded count no longer sinks the customer's idea |
| A car dealer and a private school were offered to a lot of 200 to 500 sqm | Left out of small lots |
| "Best-backed" was said for a business inside its usual range | Said only for a clear gap |
| A swimming pool was reported as water with a flood warning; steep ground and low ground by open water were not pointed out | Fixed in `loc.py` and the land facts |
| "piggery", "house", "sell the lot", "asdf" were accepted as business ideas | Sorted by `js/location_idea.js` on the form and in the report; non-business answers stop before payment |

Still open: a thin-map farm area (Bukidnon) is only found out after payment; the population map
has no 2024 census correction outside the towns keyed in by hand; a city centre has no fair set of
similar places within 40 km (a national table of centres would fix it); a rival whose name is not
in Latin letters shows as a placeholder in the PDF.

## Report layout (26 December, sixth change)

The owner asked for a better organised result and report. Two skills were written for it from open
GitHub skills (report-data-presentation and report-page-design) and applied: finding headlines,
one compare table, plain names, numbered score bars, a first PDF page that holds the whole answer,
tables kept whole, and the inputs, limits and sources at the back. The rules are in
`supabase/functions/report-order/README.md` under "How the report is laid out". Checked on the
Bauan sample (7 PDF pages), Makati (5) and Boracay (5). The Bauan PDF still ends on a page that is
about a third full.

## A fuller picture of the spot (27 Dec 2026)

The owner asked for more detail: an image of the location, average traffic, a map of competitors, a
risk and reward calculator, the starting investment, full scenarios, and more pictures. Added to the
page, the PDF (Bauan sample now 13 pages, Makati 11, Boracay 10) and the spreadsheet:

- **See the location**: a satellite photo (Sentinel-2, 10 m detail, free to reuse with its credit), a
  close-up plan, where people live, links to Street View, and up to four photos of the customer's own.
- **Map of competitors**: numbered pins, one business at a time, with the list beside it.
- **Average traffic**: a range for each road by the spot, checked against 65 real counts, plus a
  15-minute counter for the customer. City roads with no published count get no number.
- **Money and risk**: published startup costs, a calculator the customer can change, a slow, a planned
  and a busy month, what-ifs, and each risk marked low, medium or high with its reason.
- The spreadsheet has the same calculator as working formulas.

Limits, said in the report too: the photo shows blocks and roads, not single houses; traffic is an
estimate without motorcycles and tricycles; startup costs are from guides of 2022 to 2026; example
prices are Claude's, to be changed by the customer; some places on the map are placed wrongly,
mostly in city centres. How each is made is in `supabase/functions/report-order/README.md`.

## Demand and searches (27 Dec 2026)

The owner asked for what people search for most in the area, where the chosen business ranks, and
other ways to find the demand of an area. Added to the page, the PDF (Bauan sample now 14 pages) and
the spreadsheet (sheets "Demand" and "Searches"):

- **Signs of demand**: searches, money, room and people for every business, each weak, some or strong.
- **Where the chosen business ranks** among the 72 businesses and services measured in Batangas.
- **Most searched in the province**: the first ten, with the customer's idea in its true place.

Room follows the threshold method (people for each business, University of Minnesota Extension) and
money follows market potential and surplus or leakage (University of Wisconsin Extension). Read and not
used: phone location panels, Google Popular Times, Yelp counts, Google Trends' own data service, a
Huff share model and tourism figures. They are paid, by application only, against terms, or not
published for a town.

Limits: figures are for the whole province; only Batangas, Batangas City and Lipa City are measured;
18 kinds of business, coffee shop and pharmacy among them, have no figure yet; hotels are searched by
people looking for a place elsewhere too.

## Ten questions, market drivers and the economy (27 Dec 2026)

The owner asked for everything that backs up a report (business success, demand, land, economics,
market drivers such as malls and factories, and other factors), then the gaps, with the simplest way for
a customer to understand it. Built:

- **Ten questions** open the page and the PDF; the proof is folded below. On a phone the first view of
  the whole report went from 24,900 to 6,600 pixels tall.
- **What brings people and money**: malls, factories, ports, hospitals, colleges and more within 10 km,
  on a round map and in a list.
- **The economy** of the town and region, prices, loans and jobs, left out by themselves when old.
- **Papers** to ask for by lot and by business, and eight things no map can tell.
- **People follow the 2024 census** in every town, and the nearest active volcano is named.

Still open: competitors' ratings, people walking by, visitors, small shops missing from the map, income
by town, flood and fault maps, real rents and land prices nearby, 18 search words, a fair comparison for
city centres, a Philippine survival table, malls and roads not yet open.

## Way in, 1 km customers, land size first (27 Dec 2026)

The owner saw that the sample pin had no road, and asked for road access and an access map with the
places nearby, customers counted within 1 km or less for micro businesses, the land size asked first
with businesses filtered by it, and every scenario tested. Built:

- **The way in** on the real road network, with a map, for every report. A pin with no road is warned
  about on the first step, before payment, with a button that moves the pin to the nearest road.
- **1 km at most** for every customer figure, 300 to 500 m for daily needs. Micro businesses are ranked;
  bigger ones are listed apart.
- **Land size right after the pin.** The form shows only what fits. "What your lot has room for" draws the
  lot to scale on the page and in the PDF, from a 3 sqm stall to a farm of many hectares.
- **The sample** moved to Binay Street in Bauan town; the old pin stays as a test of a lot with no road.

Tested: 28 made-up road maps, 20 real places with 13 kinds of customer each (260 orders), 9,600 mixes of
place, land size, road, land class and ground, and the whole order in a browser on phone and desktop.

Limits: the open map misses new and private roads and does not hold jeepney routes; the space needed by some
uses is our own estimate; the report says what fits, not what is best, because that advice needs a licence.

## Left for later

Lot comparison, the broker pack, the reviewed study as a product, automatic refunds, Apify rivals from a job, the report in Filipino.
