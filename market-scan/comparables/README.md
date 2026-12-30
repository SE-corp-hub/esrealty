# Monthly comparables (bank and Pag-IBIG acquired properties, Batangas)

Runs by itself on the 1st of every month (`.github/workflows/comparables-monthly.yml`).

| Step | File |
|---|---|
| Download each source once, identifying user agent, 1.5 s apart | `fetch-raw.js`, `sources.json` |
| BDO province PDF -> rows (reads the PDF's positioned text, no poppler) | `sources/bdo.js` |
| BPI Buena Mano page -> Batangas rows (Sales Officer column never read) | `sources/bpi.js` |
| Pag-IBIG Online Public Auction JSON -> Batangas rows (minimum bid, sale stage; contact people dropped) | `sources/pagibig.js` |
| Address -> BIR municipality / barangay / street and its zonal rate | `match.js` |
| Normalise, de-duplicate, filter outliers, write the snapshot | `build-comparables.js` |

## What gets written

- `data/comparables/accuracy-latest.json` - the Value Guide run on every
  house, townhouse and vacant-lot record (`accuracy.js`): error by kind, town,
  bank and project. The headline is the **project-weighted** median (each
  project counts once). Bank prices usually sit below resale, so +0% to +25%
  is expected. It never changes a price.


- `data/comparables/batangas-latest.json` - **replaced in full every run.**
  Last month's listings are deleted, so a property that was sold or withdrawn
  simply disappears. Exception: a source that *failed* this month keeps its
  previous records for one more month, marked `carriedOver: true`, so an outage
  is not mistaken for everything selling at once. A second missed month drops them.
- `data/comparables/evidence.json` - **every price seen in the last 183 days**:
  today's list (`listed: true`) plus the properties that have left it
  (`listed: false`, `observedOn` = the day last seen). Pag-IBIG puts up a new
  auction list every few weeks (on 30 Dec 2026 only 24 of 215 properties were
  on the list of 1 Dec), so today's list alone forgets most of what was known a
  month ago. `accuracy.js`, `calibrate.js` and `fit-model.js` read this file
  (`evidence.js`), so a new list adds to the evidence instead of replacing it,
  and a barangay's correction does not vanish when its properties are sold. A
  property listed again counts once, at today's price. Older addresses are
  matched again with today's rules on every run. The website does not load it.
- `data/comparables/history.json` - one small summary per month (counts, median
  price per sqm by town and vacant/built). No individual listings.

Rejected records (outside Batangas, duplicates, prices far from the BIR rate or
the town median) are listed with the reason under `rejected` in the snapshot.

## Town corrections (calibration)

`calibrate.js` suggests a land factor for each town with at least 10 vacant
lots from 3+ developments (`data/comparables/calibration-proposals.json`). When
it suggests a change of 3% or more, the workflow opens a pull request that edits
`data/calibration.json`. **Nothing changes on the site until someone merges
that pull request** - merging is the approval, closing it declines. The
calculator applies the merged factor to residential land and says so in the
land build-up.

## Check against prices nearby (places)

`fit-model.js` also fits one land factor per barangay, and per listed street or
subdivision, from the prices found there (`places.js`, houses and empty lots
apart). It pulls the guide part of the way with one price and nearly all of the
way with many, and takes the place of the town correction. A listed street with
no price of its own gets no factor. Same rule as above: it changes only by
merging the monthly pull request.

`accuracy.js` leaves every price out of its own check, and reports places with
prices nearby and places without them apart.

`data/comparables/land-references.json` holds dated lists that are not part of
the monthly run (PNB, June 2025), one row per development, dropped after two
years. It also holds Batangas City's PROPOSED schedule of market values, which is
only compared with the guide and never enters a figure.

## When something breaks

The run opens one issue, "Comparables monthly run needs attention", listing the
problems: a source that failed or was refused, 40%+ fewer rows than last month,
under 80% of records matched to a BIR barangay, or data older than 40 days.

**BDO** refuses connections from GitHub's servers, so its PDF usually has to be
added by a person: save
[Luzon_Batangas.pdf](https://www.bdo.com.ph/content/dam/bdounibank/en-ph/mcg-digital-marketing/asset-for-sale/asset-listings/Luzon_Batangas.pdf)
and upload it to `market-scan/comparables/inbox/` on GitHub (Add file -> Upload
files). The upload re-runs the workflow.

**Manual rows**: for a source no robot may read (Security Bank answers 403; we
do not get around blocks), its table can be typed into
`inbox/<source>.rows.json`:

```json
{ "observedOn": "2026-10-12",
  "rows": [ { "address": "..., Brgy. Santiago, Santo Tomas, Batangas", "propertyType": "Vacant Lot",
              "price": 4500000, "lotArea": 500, "floorArea": 0 } ] }
```

The newest file for a source wins; anything older than 62 days is refused.

## Run it locally

```
node market-scan/comparables/fetch-raw.js /tmp/raw
node market-scan/comparables/build-comparables.js --raw /tmp/raw
node tests/comparables_pipeline_node.js
```
