# Value Guide: local prices and a truer land curve (calculation 2026.12.1)

Owner's request (2026-12-30): study LandValuePH and other references, then make
the calculator more accurate.

## What was studied

| Reference | What it gave |
|---|---|
| [LandValuePH](https://www.landvalueph.com/methodology) | Same method as ours: BIR zonal value, market evidence, stated adjustments, High/Medium/Low confidence, a weekly check against about 380 bank lots. It publishes neither its formula nor how far it misses, so there is no number to copy. It says the market is usually 20-50% above zonal value. |
| [ren.ph](https://www.ren.ph/guides/how-to-compute-property-value-philippines) | 30-80% above zonal value in rising areas, 10-20% in flat ones. |
| [Batangas City proposed values 2028-2030](https://www.batangascity.gov.ph/web/images/Offices/ASSESSOR/revised-proposed-smv-publish.pdf) | 117 subdivisions matched by name: middle 1.2x BIR. Proposed only, so a comparison and never an input. |
| BDO list of 18 December 2026, BPI, Pag-IBIG | The monthly evidence: 487 prices. |
| PNB list of June 2025 | 7 more land developments (`data/comparables/land-references.json`). |
| RCBC list of September 2026 | 12 houses kept out of the model, used only as an exam. |

All of them put land closer to its BIR rate than we did (2.5x falling slowly to
1.4x at 25,000 per sqm).

## What changed

1. **Residential land curve**: still 2.5x up to 2,000 per sqm, now 1.4x from
   10,000 (was 25,000). The land price itself runs in a straight line between,
   so a higher BIR rate never gives a lower price. Commercial is unchanged.
2. **Check against prices nearby**: a land factor per barangay and per listed
   street from bank and Pag-IBIG prices there (`market-scan/comparables/places.js`),
   38 barangays for houses and 8 for lots. A listed street with no price of its
   own gets none.
3. **House-size grades and ranges** fitted again on top of 1 and 2.
4. **Skipped street** in a barangay with listed streets but no rate for the
   others: the middle of the barangay's own streets, not of the whole town.
5. **Matching**: addresses naming two barangays, subdivisions listed under two
   names, and a road named after a subdivision now find the right BIR rate.
   A street named after its barangay ("Sampaguita Homes" in Sampaguita) is matched
   only when the address spells it out; before, every address in the barangay
   took that street's rate (58 prices moved to the right rate).
6. The town factor no longer counts lots in a barangay that has its own check,
   so one estate cannot set the factor for a whole town (the standing Lipa
   proposal falls away).
7. The 12 RCBC houses and one LandBank lot are kept as a permanent exam
   (`tests/fixtures/comparables/exam-2026-09.json`), never part of a fit.
8. The monthly check leaves each price out of its own test and reports places
   with and without prices nearby apart. The result page quotes the one that fits.

## Before and after

Error against the likely sale price (bank price x 1.10), December 2026 prices.

| | Before | After |
|---|---|---|
| Houses within 20% | 62% | 72% |
| Empty lots within 20% | 5% | 84% |
| Empty lots, middle development against the bank price (aim +10%) | +38% | +13% |
| 12 RCBC houses never used: typical miss | 18% | 16% |
| The same 12: average miss | 22% | 20% |

What a visitor sees, over every barangay and listed street (4,795 places, a
150 sqm lot, a 70 sqm house): empty lots 17% lower in the middle case (0 to 33%
lower for most), houses 6% higher in the middle case (12% lower to 24% higher for
most).

## What to keep in mind

- 45 of the 77 lot prices are one development (Plantacion Meridienne, Lipa).
  Where a lot has no bank price nearby, the figure can still miss by 40% or
  more, beach and golf resorts most of all.
- Eleven broker adverts for houses sit 16% from the guide in the middle case
  (12.5% before), still centred on them. The bank prices carry more weight.
- Nine broker adverts for empty lots (Bauan, San Pascual, Batangas City, Lemery)
  ask more than the guide now says: the middle one is 33% under its asking
  price, where the old guide matched them (-2%). Bank prices and adverts disagree;
  the guide follows the bank prices. Real closed lot sales would settle it.
- The curve's end point was first set at 5,000, then moved to 10,000 after it
  was compared with the adverts and the RCBC houses. Those two are therefore a
  weaker test than a list nobody had looked at.
- Town-wide land factors showed no gain once 1 and 2 were in, so the old Lipa
  factor (0.959) was dropped. The monthly run may propose one again.

This answers issues #49, #50, #54 and #62.

## After going live (30 Dec 2026, evening): prices that leave the lists are kept

Putting the change on the site pushed `inbox/bdo.rows.json` to main, which set off
the monthly refresh. It fetched Pag-IBIG's list of 30 Dec: 215 properties, only 24
of them on the list of 1 Dec (a new auction list, not a parser fault). Today's
list alone therefore held 316 prices in place of 487, the monthly proposal reset
ten barangay corrections to 1 because their properties were no longer listed, and
one test on main failed (houses inside the range 59%, below its 60% floor).

Fix: `data/comparables/evidence.json` keeps every price seen in the last 183 days
(`market-scan/comparables/evidence.js`); the accuracy check and the proposals read
it. It now holds 673 prices: 316 listed today and 357 from the list of 1 Dec. No
figure on the site changed (`data/calibration.json` is untouched).

The new list is also the first real exam: 184 houses the fit had never seen.

| 184 houses first listed on 30 Dec | before 2026.12.1 | live (2026.12.1) |
|---|---|---|
| within 20% of bank price x 1.10 | 62.0% | 68.5% |
| middle miss | 17.6% | 11.3% |
| in barangays with prices nearby (144) | - | 77.1% within 20%, middle miss 8.9% |
| in barangays with none (40) | - | 37.5% within 20%, middle miss 25.0% |

Against all 673 kept prices: houses within 20% 72.4% (594 prices, 114 developments),
inside the range 65% price by price and 57% development by development; lots
unchanged (82% within 20%, 79 prices). A refit on the 673 prices was tried and
not applied: no gain in accuracy (72.1% within 20%, the twelve RCBC exam houses
20.2% against 19.8%), only a wider range (houses 0.87-1.35, nearby 0.88-1.25,
which would bring the share inside back to 70%). It stays a proposal for the
monthly review.
