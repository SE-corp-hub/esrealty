# report-order

Orders for the paid Location Business Report: the public order calls, the PayMongo webhook and
the staff calls behind Brokerage > Report orders. The gateway does not ask for a login
(`verify_jwt = false` in `supabase/config.toml`); the function checks what each call needs.

- `index.ts` wires Deno to the handler and nothing else.
- `handler.ts` holds every call. It takes the database client and the settings as arguments, so
  `tests/report_order_node.js` runs the real handler with a stand-in database and a stand-in PayMongo.
- `logic.ts` holds the pure rules: order check, link code, webhook signature, delivery promise,
  report shape check, number guard and notice wording.

The tables (`report_orders`, `report_events`, `report_funnel_daily`, migration 0024) are closed to
the public and to signed-in users. Only this function reads and writes them, with the service key.

## Calls

Public. A customer call for one order sends the private code in the header `x-report-code`.

| Call | What it does |
| --- | --- |
| `GET /config` | Whether orders are open, the price, the next ready-by time, the seller details |
| `POST /orders` | Saves the order and opens a PayMongo checkout. Header `Idempotency-Key`; 20 an hour per internet address (many phones share one). `price_seen` is the price on the button: when it is no longer the price, nothing is charged and the page shows the new one. Signed-in staff may order while the page is off |
| `GET /orders/<no>` | Status, the quick report while the order waits, and the checked report once it is published |
| `POST /orders/<no>/contact` | Puts a wrong email or number right, and sends the link there |
| `POST /orders/<no>/refund` | Asks for the promised refund. Only when the report is late; staff send the money |
| `POST /orders/<no>/facts` | Extra answers, and one pin change, before work starts |
| `POST /orders/<no>/shops` | Shops near the pin that have closed, are open, or are missing. The quick report is counted again |
| `POST /orders/<no>/pay` | A new checkout for an unpaid or expired order |
| `POST /orders/<no>/rating`, `/wrong`, `/question`, `/broker` | After delivery: rating, wrong detail, one follow-up question, a broker call (one CRM lead) |
| `POST /resend` | Sends the private link again to a contact that has a paid order; the order number is optional. Always the same answer |
| `POST /study-quote` | Reviewed Land Use Study quote request, saved as a CRM lead |
| `POST /hit` | Counts one view of the free numbers, once per visitor per day |
| `POST /webhook/paymongo` | Marks the order paid, and records how a refund ended. The signature is checked; a repeated event changes nothing |

Staff (approved Super Admin or Broker, `Authorization: Bearer <token>`):

| Call | What it does |
| --- | --- |
| `GET /admin/orders` | The queue, the 30-day counts, the settings and which services are set up |
| `GET /admin/orders/<id>` | One order with its history |
| `POST /admin/orders/<id>/start` | Paid to being prepared |
| `POST /admin/orders/<id>/shops` | What the office found out about the shops nearby. Kept for later orders |
| `POST /admin/orders/<id>/check` | Checks a report and lists what to fix. Saves nothing |
| `POST /admin/orders/<id>/publish` | Checks again, saves the report, tells the customer. A second publish is a correction |
| `POST /admin/orders/<id>/refund` | Full refund through PayMongo, with a reason. `by_hand: true` only records money that staff sent back themselves |
| `POST /admin/orders/<id>/answered` | Clears what the customer waited for (a question, a wrong detail, closed shops) |
| `POST /admin/orders/<id>/invoice` | Records the invoice or receipt number |
| `POST /admin/orders/<id>/link` | The customer's private link, to send by hand |

## Settings

The switch, price, daily cap, cut-off hour, seller details and the quick report switch are one row
of `site_settings` (key `locationReport`), edited in Brokerage > Report orders. No row means the
page is off. The quick report is on unless the row says `quick: false`. The lighter report for spots outside
the sure areas has its own switch and price in the same row (`lighter`, `lightPriceCentavos`), off unless the row
says `lighter: true` (see "The lighter report"). The free first result before payment has its switch and its
daily limit there too (`seeFirst`, `lookCap`), off unless the row says `seeFirst: true` (see "A free first result
before payment").

Function secrets (Supabase > Edge Functions > Secrets):

| Name | Needed | Use |
| --- | --- | --- |
| `PAYMONGO_SECRET_KEY` | yes | Checkout and refunds. Use the test key (`sk_test_...`) until the test order passes |
| `PAYMONGO_WEBHOOK_SECRET` | yes | Checks that a payment event really came from PayMongo |
| `REPORT_LINK_SECRET` | advised | Makes the private link codes. Falls back to `INQUIRY_RATE_LIMIT_SALT`. Changing it later breaks links already sent, so set it once |
| `SITE_URL` | if the site moves | Where PayMongo sends the customer back. Default: the live site |
| `RESEND_API_KEY`, `MAIL_FROM` | optional | Email notices |
| `SEMAPHORE_API_KEY`, `SEMAPHORE_SENDER` | optional | SMS notices |
| `PAYMONGO_METHODS` | optional | Default `qrph,gcash,paymaya,card` |
| `GITHUB_DISPATCH_TOKEN` | optional | Starts the quick report job the moment a payment arrives. A fine-grained GitHub token for this repository with Actions set to read and write. Without it the job's own five-minute schedule picks the order up |
| `GOOGLE_MAPS_BROWSER_KEY` | optional | Turns on the live Google Maps list in a paid report (see "The live Google Maps list"). It goes to the customer's browser, so it must be a browser key limited to this site. Anything that does not look like one is ignored. Without it the report has a button to Google Maps only |
| `PAYMONGO_CHECKOUT_URL`, `PAYMONGO_REFUND_URL`, `PAYMONGO_QRPH_REFUND_URL` | optional | Only if PayMongo moves its addresses |

With no email or SMS key the customer still sees the link on screen after paying, and staff can
fetch it with "Get the customer's link".

`/config` also answers `pay_by`: until when the promised time holds (the cut-off, and after it midnight). The page asks
again once it has passed, or when its answer is ten minutes old, so a page left open never shows an old promise or an
old price. In the last two hours it says "if you pay before 2 PM".

## Not confirmed without a PayMongo key

Written from PayMongo's public guide on 2026-12-26 and tested against a stand-in only:

- the checkout address (`/v2/checkout_sessions` is tried first, then `/v1/`),
- that `amount` is in centavos (99900 for P999),
- the payment method names,
- the exact shape of the `checkout_session.payment.paid` and `payment.refund.updated` events,
- PayMongo's answer when the function asks about a checkout (`GET /checkout_sessions/<id>`),
- a refund to QR Ph: its own address, and the link the customer must open (`transfer_link`).

Confirm each with one test order before live keys go in. The function logs PayMongo's status and
the first part of its answer when a checkout is refused.

## Release order

1. Merge the pull request. The page stays off: there is no settings row.
2. Apply migration 0024 (Actions > Apply database migration).
3. Add the test `PAYMONGO_SECRET_KEY` and a `REPORT_LINK_SECRET`.
4. Deploy: Actions > Deploy edge functions, with `report-order listing-api location-report`
   (the last two carry the new privacy notice date).
5. In PayMongo, add a webhook to `https://<project>.supabase.co/functions/v1/report-order/webhook/paymongo`
   for `checkout_session.payment.paid` and `payment.refund.updated`, and save its secret as `PAYMONGO_WEBHOOK_SECRET`.
6. Signed in as Super Admin, open the public site at `#/location-report` and place a test order.
   Pay with a PayMongo test method, load a report in Report orders, publish, open the link, download the PDF.
   Then refund it, once for GCash and once for QR Ph, and see the refund arrive on the order.
7. Optional, for speed: add `GITHUB_DISPATCH_TOKEN` so a payment starts the quick report job at
   once. Check one test order gets its quick report within a few minutes of the test payment.
8. After the lawyer's go-ahead: swap in the live keys, fill in the seller details, turn the switch on.

The privacy notice promises that contact details and the customer's own words go after 24 months, and
unpaid orders after 7 days. That clean-up deletes only when the repository variable `RETENTION_CLEANUP`
is `on` (`.github/workflows/retention.yml`), so set it before opening the page.

To take it back: turn the switch off. Orders already paid can still be finished or refunded.

## When something goes wrong

What the customer and the staff see on a bad day. Each line has a test in `tests/report_order_node.js`,
`tests/db/test_report_orders.sql`, `tests/paid_location_report_node.js` or `tests/location_report_bad_days_e2e.js`.

- **PayMongo's message is late or lost.** The function asks PayMongo itself when the customer opens the
  order, presses Pay again, or staff open the queue. The page says "Checking your payment" for up to 90
  seconds after the customer comes back, and "Nothing was charged" only when PayMongo said so. When PayMongo
  cannot be asked, no second payment page opens. A message that is retried for up to a week still counts.
- **The customer comes back without paying.** The answers stay on the phone until the order is paid; "Change
  my answers" changes the same order. After an hour the order opens again at today's price.
- **Paid twice, or paid for an order that is gone.** Staff get a bell note with the payment to refund.
- **No signal.** The page says so, keeps the answers, and tries again by itself. It never says that orders
  are closed when it only cannot reach the server.
- **Storage is blocked** (some in-app browsers). `index.html` gives the site a storage that lasts until the
  page closes, so nothing stops working; the private link then has to be copied.
- **Little is mapped at the spot.** The pay step says that a person prepares the report and does not promise
  the quick one. In Batangas the free numbers know this before payment; elsewhere the page says "if enough is
  mapped here".
- **The report is late.** The page says sorry and offers the promised refund. The request stands first in the queue.
- **No email or SMS service.** The page does not promise a message, and staff are asked to send links by hand.
- **A refund PayMongo refuses.** Staff read the reason in plain words and can record money they sent back by hand.
- **A refund to QR Ph.** PayMongo gives a link; the customer opens it within 3 days and chooses where the money
  goes. It is on the order page and in the email and text. If nobody opens it, staff are told and can send it again.
- **The pin is moved after paying.** The first quick report was about another spot, so it goes away and is made again.
- **The quick report job stops half way twice.** The order goes to a person, and the Super Admins get a bell note.

## The quick report

A few minutes after payment the customer gets a quick report on the order page, written by rule
with no person in the loop, under a notice that says so. The checked report replaces it when it
is published, and is the one that counts.

- `.github/workflows/location-quick-report.yml` runs every five minutes (and at once on payment
  when `GITHUB_DISPATCH_TOKEN` is set). It asks the database how many paid orders wait; when none
  do, it stops there.
- `tools/location/quick_job.js` takes up to three waiting orders (`report_quick_claim`), runs
  `python tools/location/loc.py full <lat> <lon>` for each, and turns the record into a report
  with `tools/location/quick_report.js`.
- The report must pass the same checks as a published one (shape, number guard, reserved words).
  One that passes is saved with `report_quick_save`. Thin data, a lot that fits no business the
  map counts, a failed check or two failed tries end in `report_quick_skip`: the reason is kept on the order,
  the Super Admins get a bell note, and the customer simply waits for the checked report.
- A report with its pictures is up to about 200 KB. If the database will not take it, it is saved
  again without `scene`, so the customer still gets the figures.
- The job is handed the pin, the place, the goal and the lot answers. It never sees a name, an
  email or a number, and its log shows counts only, because the repository is public.

How the quick report decides, so nobody has to guess:

- A business qualifies when the map shows fewer of it than similar places usually have, and at
  least 35% of similar places have more. It ranks by that share, weighed down when the business
  depends on things the figures do not see: town-centre shops count half off a main road,
  roadside businesses need a main road, and destination or land-based ones need a lot of 500 sqm
  or more. A car dealer, a gas station, a school, a hospital and the like (`BIG_LOT`) are left out
  of a small lot whatever their kind.
- "Best-backed" is said only for a clear gap: fewer here than three in four similar places have,
  or more than half of them have more, or none here where close to half have one. Otherwise the
  verdict reads "No business clearly stands out", and names the nearest to a gap. Where nothing
  qualifies at all (a city centre), the three businesses least above their usual number are shown.
- Similar places are taken more than 5 km from the pin (`loc.py`), so they do not share its shops.
  Where fewer than 25 such places exist nearby, and for a busy centre (500 places or more within 3 km, and twice
  what places with as many people have), they come from the whole country instead (`tools/location/country.py`
  and `data/location-snapshot/country.npz`; the record says `country`). A busy centre is held against centres
  whose map is as full as its own, within one and a half times, because buyers from outside come to those too.
  It takes 25 places in three towns or more. Where even that fails, the pin's own surroundings are used, the
  record says `same_area`, and the report makes no best-backed claim and lists nothing to avoid.
- A visitor area (40 or more places to stay, and either twice the usual number or three for every
  thousand people within 10 km) is named in the notes, and confidence is low: buyers from outside are not in
  the figures. There a crowded count does not sink the customer's idea; the call is to test it. A busy centre
  is treated the same way only where it could not be held against other centres. Where it could, the count
  stands, and the report still says that buyers from outside are not in it. A loose match (people more than
  twice as many or as few) taken from the whole country is never called sure.
- The customer's own idea is called a good fit when 60% or more of similar places have more of it
  than this spot, not backed when under 30% do or the spot already has more than the usual range,
  and worth a small test in between. What the customer typed is sorted by `js/location_idea.js`,
  the same file the form uses: a business with figures is checked; a business with no figures is
  left to the person; a house to live in, selling or renting out the land, land development,
  farming, a business that needs a special licence, and words that name nothing are not tested,
  and the report says why. The form stops those before payment and offers the ranking instead.
- The score is four parts of 25: people within 1 and 3 km, the gap of the top three businesses,
  the road (the map's nearest roads, moved by the road the customer named) and the data (map
  coverage and how close the similar places are, less five points until a person has checked).
  Confidence is never "high" in a quick report.

In Report orders, "Start from the quick report" puts it in the box as the starting point of the
checked report. Publishing removes its "not yet checked" mark.

When no quick report can be made, the order carries `quick_missed` and the customer's page says that a person prepares
the report. The paid notice says "usually", because of these. The paid notice also states what was paid: with the peso
sign in the email, as "P499" in the text message, where the sign would make one message count as several.

## A free first result before payment

Off unless the settings row says `seeFirst: true` (Report orders > Settings, "Free first result before payment"),
and only while the quick report is on. With it on, the last step of the form asks "See my free result" and nothing is
paid there; "Or pay now" stays beside it as a second choice. Why: a customer who has seen their own spot counted is
asked to pay for something they can judge, not for a sample of another place.

- The order is saved unpaid with `look_asked_at`, no PayMongo page is opened, and the quick report job is started.
  The customer gets one notice with the link (email; a text message only when there is no email).
- The job (`tools/location/quick_job.js`) counts paid orders first, then these. It makes the whole report, saves it,
  and cuts the teaser from it (`tools/location/look_teaser.js`). No Claude check is spent on an unpaid order.
- Before payment the order service sends only the teaser (`look` in the order's answer), never the report:

  | Free | Only in the paid report |
  | --- | --- |
  | The score, or for the lighter report the people within 1 km | The other nine answers |
  | How the eleven answers came out, as counts | Every shop and competitor, and the map of them |
  | Two answers in full: the way in, and the people close by | The kinds of business compared, with their names |
  | The questions of the other nine, with a lock | The money figures, the calculator, the PDF and the spreadsheet |

  When the customer asked which business is best, no business is named before payment.
- Paying uses the order's own "Open the full report" button (`POST /orders/:no/pay`). Once paid, the count that was
  made opens at once and the order is counted again as a paid order, with the Claude check, then a person checks it.
- Limits, so the free count cannot be used up: 6 an hour from one connection, 3 a day for one email or number, and
  `lookCap` a day in all (40 unless the settings say otherwise, 0 to 500). The same press twice keeps one order; changed
  answers count again. Over a limit the page says so and offers to order the report as before.
- A spot the computer cannot count is told so plainly ("If you order, a person prepares your report"), and staff are
  not alerted for an unpaid order. An order whose PayMongo page was never opened does not expire after an hour.
- Staff see these people in Report orders under "Saw the free result, not paid". They may be contacted only when they
  ticked that a broker may contact them; the row says which. Like every unpaid order, theirs is deleted after 7 days,
  as the privacy notice promises.
- The page promises nothing new: the result is "a first count by computer", the refund rule and the data-report
  disclaimer stand beside the button, and no price is crossed out.

To turn it on: merge, apply migration `0026_report_see_first.sql`, deploy `report-order`, then tick the box. To turn
it off, untick it: a form that is open at that moment says the free result is not offered and offers to pay.
Tests: `tests/report_order_node.js` (section 13), `tests/quick_report_node.js`, `tests/db/test_report_see_first.sql`,
`tests/location_report_see_first_e2e.js`.

## Making a report

```
python tools/location/loc.py full <lat> <lon> > data.json
node tools/location/draft_report.js data.json LR-XXXXXXXX > report.json
```

`full` takes about 50 to 80 seconds and 5 GB of memory. It holds the tables, the ground around the
lot (`near`), and the pictures and traffic (`scene`). "Start from the quick report" in Report orders
is quicker: it already has all of them.

Write every sentence marked `WRITE` using only figures from `data.json`,
then load `report.json` in Report orders. The check refuses a leftover `WRITE` note, a figure in
a sentence that is not in the calculator's list or the report's own tables, and the words
reserved for licensed work (appraisal, feasibility study, highest and best use).

Each of the three reasons may carry a `topic` (`rivals`, `people` or `spending`). The page and the
PDF then mark it for its subject; a reason with no topic gets a tick, so leave the topic out only
for a reason that is good news.

## How the report is laid out

The page (`js/location_report.js`) and the PDF (`js/location_report_pdf.js`) follow the same rules,
and take their names and section headings from one file, `js/location_idea.js`:

- The first screen and the first PDF page hold the whole answer: the photo of the place, the score,
  the verdict, how sure we are, and then the eleven answers as one picture (next section). The
  answers in words and the reasons for the score are on page 2.
- Every section heading states its finding from the report's own figures (`heads()`), for example
  "No water refilling station within 500 m". When the figures show no gap, the heading says so.
- One table compares every business checked, best first: businesses in rows, measures in columns,
  numbers to the right, the unit once in the heading. Four columns on the page, so it fits a phone.
- The customer never reads the calculator's own names: `title()` and `group()` turn
  "tutorial/daycare" and "housing+utilities" into plain names.
- In the PDF a headline never stands alone at the foot of a page: `sectionTable()` measures the table before it
  draws the headline. Do not guess the height.
- In the PDF a table stays on one page when it can fit and repeats its heading row when it cannot;
  a title never sits alone at the foot of a page; what the customer told us, how to read the
  figures, the limits and the sources come last. If the last page would hold only a few lines, the
  PDF is laid out again a little tighter and that one is kept only if it saves the page.
- The quick report leaves the slope out, and says so, when a built-up centre (60% or more built-up)
  reads 12% or steeper: there the height map reads tall buildings as slope.

### How the steps and the page are laid out on a screen

- **One main button, always in the same place.** Every step ends in a bar at the foot of the screen
  with Back, the main button and one line that says what is chosen so far. The bar lets go while the
  customer types, so it never covers a field or the keyboard.
- **The customer sees their own place.** Step 4 is the map itself. The pay step, the waiting page, the saved
  orders and, from the area step on, the card beside a wide form carry a still map with the pin. Once the pin is
  confirmed, the size step also draws the lot on such a map at its real size, as a square, and says the shape
  is a guess. The people counts of step 5 stand on the map inside the 1 km circle.
- **A model grows with the answers** (`js/location_draw.js`): the place, the lot at its size and front, the road,
  what stands there, what will be built, the business idea. It is a drawing of the answers and says so beside it. Only
  what the last answer added moves into place. Its colours are in `css/location_report.css`. When the file does not
  load, the form works without it.
- **Type a name, or pick from the lists.** The box on step 1 (`js/location_find.js`) offers only barangays and towns
  that are on the lists; free text never becomes the place. While the lighter report is sold it reads
  `data/location-snapshot/find.json`, once, when somebody first uses the box. `tools/location/sure.py` writes that file
  together with the lists, so they cannot disagree; `tests/location_form_node.js` holds them side by side.
- **A slider, a card or a number for the size.** All three show the same size, and below them the kinds of business it
  has room for, each by name behind a tap.
- **"Your report so far"** holds the drawing, every answer with a way back to it, and the price: beside the form on a
  wide screen, in a sheet behind the round button on a phone.
- **Answers are kept on the device.** A customer who comes back is offered the step where they stopped. "Start over"
  asks once more before it clears.
- **A question folds to its answer.** On the place step an answered question shows only the card that
  was tapped, with Change beside it, so the next question is always in view.
- **Ask with pictures, keep the rest folded.** Lot sizes are cards with a comparison ("a basketball
  court"), business ideas are cards with a small drawing. Questions that only sharpen the result
  sit in named groups that show what is already filled in. No question was taken out.
- **Show what is sold before asking for money.** Step 5 ends with "A look inside", four small
  pictures of the sample report. The pay step keeps the order card, the contact and one quiet line
  when the answers are fine; what happens next and the refund rule stand right above Pay.
- **The report opens with the verdict, then what to watch first,** then the picture, then the proof.
- **A row of sections follows the reader** and marks the one being read. On a wide screen it becomes a
  list at the side, which scrolls by itself in a low window. Long lists show the four nearest places and a button for the rest.
- **The PDF and spreadsheet buttons stay in reach** at the foot of the customer's own report.
- The back office preview uses the same page in one column, with no bar and no side list.
- Sticky parts leave room for the keyboard focus (`scroll-margin`), and motion runs once and only when
  the visitor's device allows it.

### The still maps and the small pictures

The still maps are the same OpenStreetMap tiles the map of step 4 uses, a few for each picture, with the
credit beside them. They are drawn by `spotMap()` in `js/location_report.js`. With no signal the pin and the
lot still show on a plain ground.

`assets/report-look/*.webp` (420 by 560) are pictures of the real sample: the first screen, the people
panel, the money panel and page 1 of the PDF. **Make them again when the look of the report or the
sample changes:** open `#/report/sample` at 390 px wide, take each part from its top at 3 by 4, and
raise `?v=` in `lookInside()`.

## Eleven questions first, proof below

The report opens with the score and **eleven plain questions**, each with one mark (Good, Careful,
Problem, You check). The page, pages 1 and 2 of the PDF and the sheet "Eleven questions" read the same list
from `js/location_brief.js`.

**On the page each question is one closed line**: the question, the mark and the short answer. A tap opens its
picture, one sentence and "See the proof". Under the questions stands the start-up calculator, and everything else
(maps, people, shops, roads, costs, papers) waits behind one button, "See all the details". "See the proof" opens
that button and the right section. So the page is four things: the score, the questions, the calculator, the details.
The PDF keeps every figure.

**The answers have pictures.** `js/location_info.js` turns each question that has a figure into a
panel: one big figure, one drawing, one sentence. The page (`js/location_scene.js`) draws it inside the line, page 1
of the PDF draws them all as one picture. A question without a figure (is it allowed there?) is text only.

- The ranking and what to do next stand beside the questions (below them on a phone). The customer's own idea is
  shown with its true place in the ranking even when it is far down.
- Small counts are rows of the thing itself, a shop or a person, with the number always written
  beside them. A person can stand for 10 or 1,000 people; the panel says how many. Counts too large
  for a row are bars.
- Distances are pieces of road drawn to one scale. Money to open is one bar cut into what it is for.
  The sales that pay the bills are homes out of the hundred nearest.
- Where the houses say more than the population map, houses are counted, not people.
- Green, terracotta and red mean good, careful and problem. The word is always there too.

| Question | What marks it |
|---|---|
| Can customers get to it? | The way in on the road network; no road is a Problem and holds the score down |
| Do people want it? | The signs of demand |
| Are enough customers close by? | People inside the reach of that business, 1 km at most |
| Is there room for one more? | How many are here, against similar places |
| What brings people here? | The road at the spot and the market drivers |
| Can you afford to open? | Published startup cost against the customer's budget |
| Can it pay its own bills? | Customers a day needed, in the slow month too |
| Does the land suit it? | Flood signs, slope, volcano, lot size |
| Is it allowed there? | Never Good: nobody has seen the papers |
| Is the economy helping? | Growth of the region and town against prices |
| Are you ready to run it? | Experience, and three months of bills in cash |

**Market drivers** (`tools/location/drivers.py`) are the places that bring people and wages: malls and
big stores, factories, public markets, ports, terminals, hospitals, colleges, government offices and
visitor places, up to 10 km away. They come from Overture's land use, large named buildings and
places. A name that belongs to another town is dropped. Where more than 600,000 people live within
5 km only places with a drawn shape count, because loose map points there are often misplaced. The
list is not complete, and a new mall that is not open yet is not in it.

**People follow the 2024 census.** `towns.csv` holds the 2020 and 2024 census count of all 1,642
cities and towns. Each town that lies whole inside the map window is scaled to its own count, when
the factor is between 0.4 and 2.5. On Boracay this cut the figure within 1 km from 24,258 to 11,106,
close to what the roofs suggest.

**The economy facts go out of date.** `tools/location/economy.json` holds the growth of the regions,
prices, loan rate, jobs and home prices, each with its source and date. After `good_until`
(30 June 2027) new reports leave them out by themselves; the census stays. To renew: put in the new
figures, sources and dates, and move `as_of` and `good_until`. Do it each quarter.

`volcanoes.csv` holds the 24 active volcanoes; the nearest is named when it is within 60 km. Distance to
an active fault, flood maps and landslide maps are not in the data, so the report sends the customer to
HazardHunterPH and the PHIVOLCS certificate.

## The way in, 1 km customers and the size of the land

**The way in** (`tools/location/access.py`, `js/location_way.js`). Everything is worked out on the road
network, not on straight lines, so a lot across a river is as far as the bridge makes it.
`report.access` holds the nearest road a car can use, the way from the main road and the town centre,
who can walk there in 5, 10 and 15 minutes, how many pass the spot on the way to town, and the places
within a walk that bring people. The level at the pin:

| `level` | Meaning | The report |
|---|---|---|
| `road` | 40 m or less from the middle of a road | nothing to warn about |
| `setback` | up to 120 m, behind the first lots | a right of way and a sign at the road are needed |
| `track`, `path` | only a dirt track or a footpath | cars cannot reach it |
| `off`, `none` | no road; the nearest is up to 400 m away, or farther | "Get a way in first"; the score is held down |

Step 1 of the form warns before payment. It reads one small picture of the roads
(`data/location-snapshot/ways`, 307 tiles, about 25 KB each) from the site itself, so no pin is sent
anywhere. `python tools/location/ways.py data/location-snapshot/ways` makes them again; do it with each new
release of the map, about every three months. New roads, gates and jeepney routes can be missing.

**Customers are counted within 1 km or less.** Nine in ten businesses in the country are micro
businesses (DTI, 2023) and their buyers walk or take a short tricycle ride. Each kind of business has its
own reach in `loc.py` (`B`): 300 m for a sari-sari store or a food stall, 500 m for water refilling or a
bakery, 1 km for a pharmacy or laundry. Malls, factories and ports up to 10 km away are shown as
background and never counted as customers. A business that usually needs more than a micro budget is
listed apart (`report.bigger`), never as number 1.

**The size comes before the business** (`js/location_land.js`). The form then shows only the
businesses that fit, and says by how much a typed idea is too big. The quick report leaves out what the
lot is too small for. "What your lot has room for" draws the lot to scale with small shops at the road
and larger uses behind; the customer taps uses on and off. Sizes come from published guides where one
exists (AEDO, 7-Eleven, Caltex, FIBA, DepEd, National Building Code parking); the rest are our estimate
and the page says so.

This is a check of **space**. It never says which use of the land is best: paid advice on that is the
work of a licensed professional (RA 9646), so the section points to the Reviewed Land Use Study.

The sample report holds an example order (`about.sample_order`: 350 sqm, 12 m of road front) so the
lot picture shows there too. Tests: `tests/location_access.py` (made-up road maps, needs numpy, scipy and
shapely), `tests/location_way_node.js`, `tests/location_land_node.js`.

## The form first, then the pin

**The owner's words** (2026-12-27): "Fill out form first then pin location. On the form will automatically move pin and
small adjustments for customer to locate the location". (Until then the pin came first.)

The steps are **Place, Size, Goal, Pin, Area, Pay**. Choosing the barangay on step 1 moves the pin there without the
customer seeing a map. Step 4 opens the map with the pin already in that barangay and the lot drawn to scale around its
tip, so the customer only moves the map a little, or uses their location or a map link. In the grey, "Put the pin back"
returns it to the barangay. The area and the payment open only after "Yes, this is the spot" (`form.pinSaid`), and any
later move of the pin, or another barangay, asks for that word again. A saved pin that is no longer covered goes back to
the chosen barangay, and the other answers stay. The pin of a paid order is still changed on one page with the lists and the
map (`?step=1&change=<order>`).

### Whose it is, what is there, what must be built

On step 1, once the barangay is chosen, the customer answers three questions on cards, and each answer opens the next
(`js/location_place.js`):

| Question | Answers | What it changes |
|---|---|---|
| Is it yours? | own, rent now, plan to rent, plan to buy, just looking | rent and lease are asked and counted, or the price is asked and shown apart |
| What is there now? | empty land, a house, a whole building, a unit or stall, a farm | the size asked is the land, or the floor inside |
| Do you need to build? | only the answers that fit: build, keep it open, use as it is, renovate, tear down, not sure | building cost, permits and steps |

The size step then asks only what fits the case (`asks`), and `clean` drops answers of a case that was
changed, so an old answer never reaches a paid report. The words are kept in the order's `lot`
(`LOT_KEYS` in `logic.ts`): `work`, `floor_area`, `floor`, `level`, `price`, `lease`, `old` are new. Orders
made before have no `work` and still read as they did.

**What fits.** Inside a house, a building or a unit the floor counts (`LAND.floorOf`), not the lot. What needs
open ground (`OUTDOOR`) never fits a unit. When the land is kept open, only what can stand in the open
is left (`NO_BUILDING`). On an upper floor, businesses that live on people passing count half in the quick
report (`UPSTAIRS` lists those that do not).

**What it costs.** `MONEY.RATE` holds pesos for each square metre to build, renovate and tear down, from the
AEDO Construction guides of June to November 2026. **Renew them once a year** with `RATE_SRC`. The floor built
is the one the business usually takes, held to the space there is, or the size the customer typed. A published
startup cost that already holds the building work is not counted twice (`MONEY.holds`). The calculator then
gives the building money 8 years to come back, never longer than the lease. The price of a place to buy
stays out of the startup money.

**What the page adds.** "Your plan" (`js/location_plan.js`, also in the PDF and the spreadsheet) shows what each
way costs for the same business, the steps before opening with cost and time, and what to settle first: a
lease shorter than the plan needs, who keeps a building on rented land (Civil Code, Article 1678), the
certificate for the new use of a house (PD 1096), the conversion order for farm land. It compares costs and never
says which use is best.

Our own choices, not published figures: the floor bands, the list for upper floors and its half weight, and
the 8 years. Tests: `tests/location_place_node.js` runs every mix of the three answers with the sizes and
businesses, and `tests/location_report_e2e.js` walks a lot, a unit and a house.

## Checked before payment, and closed shops

**The owner's words:** "a proper screening of input before paying for report" and "some establishments
are closed long time ago, how it will be updated, can get from establishments on other sources".

**The check before payment** (`js/location_screen.js`). The pay step reads every answer once more and
shows one card with three kinds of line. A *stop* turns Pay off until it is fixed: no area, a pin in the
grey, no answer about the place, a size that cannot be read, an idea that is not a business. A *warning*
needs one tick, "I have read this": no road by the pin, a pin that is only the middle of a barangay, a
thin map, a rent, price or road front that does not fit the size, an idea that does not fit the place or
has no figures, a budget below the lowest published cost, the same report bought before. A new warning
asks for the tick again. The rest is folded. The email box asks about a likely slip ("gmial.com") and the
mobile number must be a Philippine mobile or a full number with its country code. The function repeats
what it can by itself, answers 409 with `twice: true` when the same contact already paid for the same
spot and question in the last 30 days, and lets it through with `again: true`: the customer may want it.
The keys of the warnings that were ticked are in the order's history.

**Why the map shows closed shops.** The free map (Overture) is read fresh for each order from the newest
monthly release, so a new release is used by itself. In Bauan 98 of 100 places on it come from Facebook
pages, and a page stays up after its shop has closed. A check of 31 cities abroad found about 3 in 10
places on it had closed (Mapricot, November 2026). There is no such check for the Philippines, so the
report says "about 1 of these 4 may have closed" and never that a shop is closed unless a person said so.

**What leaves by itself** (`tools/location/listed.py`). The map keeps a shop for about two months after
Facebook has stopped listing its page. A shop more than 40 days behind the newest list is left out at once,
unless another source has it. In and around Batangas 84% of 3,961 such shops were gone from the next monthly
release, against one of 55,703 that were up to date. In December 2026 the rule left out 761 of 18,334 shops in
Batangas (4%). A page that Facebook still lists says nothing about the shop, so most closed ones stay.

**Who can correct it** (`js/location_shops.js`). The office's word is above the customer's, because it was checked:

1. The customer, at the free numbers (step 5) and on the order page: Open, Closed, or add a shop the map
   does not have. It is one folded line that says it can be skipped, because the owner finds it too much work
   to ask ("hide it or expandable"). Nothing else on the page asks for it. After payment the quick report is counted again, at most three times an order.
2. The office, on the order in Brokerage > Report orders, "Shops to check", with a link to look each shop
   up. What it finds goes in `report_shop_checks` and is used by every order nearby for 180 days.

A closed shop leaves the count, the map and the list, and the report names it with who said so. The usual
number of similar places comes from the same map, closed shops and all, so it is lowered by the same
share where the shops here were checked. An added shop counts and has no pin. `loc.py` gives each rival
its map id, and a shop that is not in the calculator's list for this pin is ignored.

**Other sources, and why they are not in the count.** Google Maps may be looked at by a person or shown live by its
own list (next part), but its data may not be drawn on another map or kept (Google Maps Platform terms), and it is not perfect either:
in one test of 86 shops known to have closed it still showed about 27% as open or had no page for them.
Facebook's own shops are the map we already use; its place search for apps ended in 2020. GrabFood's terms
forbid scraping and data mining, and foodpanda's allow personal use only, so neither goes in a report that is
sold. Grab does sell its map (GrabMaps, through Amazon Location Service, in Singapore): $0.50 for 1,000
searches, $4 when the answers are kept, and it covers the Philippines. It gives names, kinds and opening hours
but no "closed" mark, and how full it is in small towns is not known. It needs an AWS account; not built.
Foursquare's open list needs an account and an agreement. The government lists that would help are the
FDA's drugstores and the DOE's LPG outlets; neither has been read yet. OpenStreetMap has not been tested
as a second list of shops.

### The live Google Maps list

Asked for by the owner on 2026-12-27 ("google map is more updated", then "go with google cloud api"). Under the
competitor map a paid report shows what Google Maps lists for the picked business around the spot, live, drawn by
Google's own list (Places UI Kit). It is a second look for the reader. **It never enters the count, the score, the
PDF or the spreadsheet, and nothing of it is read or saved**, because Google's terms forbid keeping names and
addresses, collecting them by scraping, and making new content from them. The Places UI Kit is the one Google
service whose terms let it stand beside a map that is not Google's (service terms, section 15), with its credit line
left as it is. The scraping tools on GitHub were looked at the same day and left out: they break those terms.

- `js/location_google.js` (the page): the box, the button, the frame. Google is asked only when the reader has the
  list in sight, once for each business they pick. The public sample and the staff preview have none.
- `google-shops.html` (the frame): loads Google's code and draws the list. It tells the page "ready", "none" or
  "error" and its height, nothing else. It has its own rules in `_headers`, so the site's own stay strict.
- The key comes with a paid report from `GET /orders/<no>`, and to signed-in staff with the queue, never from
  `/config`, and is not in this public repository.

To turn it on (the owner does this, it needs a payment card):

1. In Google Cloud, make a project, add billing, and enable **Maps JavaScript API** and **Places UI Kit**.
2. Make an API key. Under "Application restrictions" choose Websites and enter the site's address followed by `/*`.
   Under "API restrictions" choose those two services only.
3. Set a daily limit on both under Quotas (300 a day for "Places UI Kit - Query" stays in the free amount), and a
   budget alert. Google's price list on 2026-12-27: 10,000 lists a month free, then $1 for 1,000.
4. Save the key as the function secret `GOOGLE_MAPS_BROWSER_KEY`. Report orders then shows "Google Maps list on".
5. Press **Try the Google list** there: pick a place and a shop, and the list opens as a customer would see it, with
   no order needed. When the site moves to another address, change the key's website too.

To turn it off, remove the secret.

Seen on the live site with the real key on 2026-12-27 (Bauan, San Nicolas, Lipa): it works, shows eight shops at
most, was full or nearly so for everyday shops, and says so in words when there is none. Google also asks a site that uses it to name Google Maps in its terms and privacy notice; the notice
does, and the lawyer should read that line. Tests: `location_google_node`, `report_order_node`, the browser test.

### Small towns: "none on our map" is not a gap

Asked for by the owner on 2026-12-27, after the live list showed laundries and bakeries in San Nicolas (Batangas)
where our map has none. Similar places are as badly mapped, so comparing with them does not show it.

The line was set on the 33 town centres of Batangas that have a square in the free numbers. Every one of them surely
has a pharmacy, a bakery, a hardware store, a grocery, an eatery, a salon, a water station, a repair shop, a pawnshop
or lender and a laundry. The December 2026 map lacked 74 of those 330 shops: 71 in the 17 centres where it holds under
175 places of any kind within 1 km, and 3 in the 16 centres above that. So the calculator counts those places
(`coverage.places_1km`), and under 175 the map is called thin (`js/location_shops.js`, `ENOUGH` and `thin`). That is
half of the town centres and where about 8 in 10 people of Batangas live, so most reports outside the bigger towns say
it. Set the line again when a map release changes much. On such a spot:

- a business with none on the map is marked `unsure`. Its gap counts for half at most, and for less the emptier the
  map is, so it falls behind the businesses the map does show, and it is never the "best-backed" one or a clear yes to an idea;
- the first page says "Our map misses shops here", the label is "None on our map" instead of "None nearby" with a
  tick, the confidence is low, and the reader is sent to Google Maps. The live list sits under the competitor map;
- a shop that the customer or the office adds or marks closed takes the mark away.

Google's shops are still never counted. A record made before this rule has no `places_1km` and reads as it did.

**Files and upkeep.** The monthly job makes `data/location-snapshot/shops/` (the shops of Batangas, in
144 small files by place) with the free numbers, and the two files of the next section. Outside Batangas step 5 has
no list, and the shops can be corrected on the order page. Tests: `location_screen_node`, `location_shops_node`,
`quick_report_node`, `report_order_node`, `test_report_orders.sql` and the browser test.

### Only areas where the report is sure

**The owner's words** (2026-12-27): "Make the fill out form drop down and select only areas are sure." The form used
to take a pin anywhere, and at 41 of 71 test pins it let people pay for a report that then said shops were missing.

"Sure" is the report's own word: the automatic report would say "We are fairly sure" (confidence `medium`) at that spot.
`tools/location/sure.py` puts the same rules to every dot of about 280 m where people live, with a margin of 6% on
every limit, and writes `data/location-snapshot/sure.json`: the barangays where half the people or more live at sure
dots, with those dots. The list of December 2026 has 4,083 barangays in 279 towns and cities of 66 provinces, about one
in five people of the country. What keeps the rest off is nearly always the map: under 175 places within 1 km.

- The form (`js/location_sure.js`) offers province, city or town, and barangay from that list. The map shows the rest
  in grey; a pin, a link or "use my location" outside it is refused with the reason, and the pin stays where it was.
  The business is a list too, of the kinds the report has figures for.
- A barangay's pin starts on dry land, near the middle of its people. A pin moved onto a river or a pond inside a
  listed dot is not stopped by the form; the automatic report then makes nothing and a person looks at the order.
- The function asks the same file before it takes an order (`coveredPlace` in `handler.ts`), so an old page or a
  hand-made request cannot buy a report elsewhere. It keeps the file for an hour. When the file cannot be read the
  order goes on: the form has checked it already.
- **Change a rule of confidence in `quick_report.js` or `loc.py`, and change it in `sure.py` too**, then run it again
  (about two and a half minutes): `python tools/location/sure.py data/location-snapshot/sure.json`. It writes
  `country.npz` beside it: every dot with 120 places or more within 1 km and a sample of the quieter ones, with the
  shops of each kind around them. The monthly job makes both.

Tests: `location_sure_node`, `location_country.py`, `quick_report_node`, `report_order_node` and the two browser tests.

### "Sure" was not true for every business: licence lists, kinds the map misses, barangays sure in part

**The owner's words** (2026-12-28): "list all why are not confident on other areas, then find a solution on it", and on
the plan that followed, "Yes, free fixes then the trial". Two checks against official counts showed that an area can be
sure while one business in it is not: the energy department listed 198 licensed LPG retail outlets in 11 towns of
Batangas where the map showed 4, and the FDA's licences showed that the map holds about 4 in 10 drugstores even where
it is full (Bauan 10 of 29, Lipa 52 of 170).

- **Drugstores are counted from the FDA's licence list as well** (`tools/location/official.py`, file
  `data/location-snapshot/official.json`, 24,449 drugstores in December 2026 against 9,428 pharmacies on the map). The
  list joins the count of pharmacies here, at similar places and in `country.npz`, and nothing else: how full the map
  is (the 175 places) is still asked of the map alone. A pharmacy of the map that is a licensed one (60 m, or 200 m and
  a name in common) leaves the count, one the list does not have stays. The business carries `official`, the name and
  month of the list; the page and the PDF say "Licence records and the map show ..." and "Counted from ...". Nothing is
  taken off for closed shops, since only valid licences are kept, and "none within 1 km" is news on a thin map too.
  The customer can still mark one closed: the listed shops are in the shop files with an id.
- **What the list cannot do.** The FDA's site answers a search by name and has no "all": the job asks 17 words that
  drugstores are named with, and the last five added 666 of about 29,000, so a few are surely missed. About 1 in 8
  shares its point with another licence (placed by street, not by door), 3,839 stood on a point that more than five
  share and 269 had a point to the nearest kilometre: both groups are left out. Only the name, the point and a short id
  are kept, never the owner or the address.
- **LPG is marked `missed`** (`MISSED` in `loc.py`): none on the map is never a gap, in a city either, its part of the
  score counts for nothing (`countsFor` in `js/location_shops.js`), it is never "go", and with some on the map the
  reader is told "Maps miss most shops of this kind, so count on foot." The energy department's list (a PDF on
  legacy.doe.gov.ph) could not be fetched by the job on 28 December 2026; when it can be read, LPG becomes a second
  list in `official.py` and leaves `MISSED`. Other kinds the map surely misses (sari-sari has its own likely number)
  are not measured yet.
- **A barangay where fewer than half the people live at sure dots is listed when 500 people or more do** (`PART` in
  `sure.py`): 765 more barangays, 4,848 in 319 towns of 70 provinces. Its entry in `sure.json` ends with a 1, only its
  sure dots can be chosen, the rest is grey, and the pin step says "We cover only part of ...".
- The monthly job fetches the list first. When the FDA's site does not answer, or returns under 85% of what the file
  had, the file is kept as it was.

Tests: `location_official.py`, `location_shops_node` (the two marks), `location_sure_node` (the mark of a part).

### The lighter report: every barangay where people live

**The owner's words** (2026-12-28): "The goal is entire country can access buy this service." On a card the same day
they chose "Build it, lighter at P499". Only 4,848 barangays are on the sure list, about one in four people. Everywhere
else the free map holds too few shops to compare them, but the people, the spending, the way in, the ground, the costs
and the plan are measured as well as anywhere.

**Batangas has its own two prices (the owner, 2026-12-29: "499 for batangas only 999 for rest of the country", then
"Lighter report, batangas 299").**

| | Full report | Lighter report |
|---|---|---|
| Batangas | P499 (`homePriceCentavos`) | P299 (`homeLightPriceCentavos`) |
| Rest of the country | P999 (`priceCentavos`) | P499 (`lightPriceCentavos`; on a card the owner chose "P999 only for the full report") |

The Super Admin changes all four in Report orders. `atHome()` in `logic.ts` decides: the place's province is Batangas and
the pin stands in the frame around the province, because outside the sure areas the province is the customer's own word.
An order also carries `report_seen`: two reports can be set to one price, and a customer who was shown the other report
gets a 409 before paying. A paid pin cannot move between Batangas and the rest of the country while its report has two
prices. `/config` gives `home_price_centavos` and `home_light_price_centavos`; a page or a function from before this
change works with the other, and the customer always sees the charged price first.

**Two reports, two prices, one switch.** The pin decides. On a sure dot it is the full report at `priceCentavos`.
Anywhere else, while `lighter` is on in `site_settings.locationReport` and the customer chose a barangay from the
lists, it is the lighter report at `lightPriceCentavos` (default 49900). The switch is off until the owner turns it on
in Brokerage > Report orders, and with it off nothing below is read and the form is as it was.

- `reportFor` in `logic.ts` gives the report and the price of a pin. The function marks the order's `place` with
  `report: "lighter"`; a customer cannot send that mark. There is no new column and no migration.
- `/config` tells the page `lighter` and `light_price_centavos`. An order carries `price_seen`; when it is not the
  price of the report that pin gets, the answer is 409 with `price_centavos` and `report`, and the page shows the new
  price before anything is charged.
- The one pin change of a paid order cannot cross from one report into the other, since the prices differ. A lighter
  order paid before the switch was turned off keeps its pin change.
- Outside the sure dots the function trusts the barangay the page sends: it does not hold the lists, so it does not
  measure how far the pin stands from that barangay. The page allows 5 km (`REACH` in `js/location_report.js`). The
  name only labels the report; every figure is counted from the pin.
- When `sure.json` cannot be read, the price the customer saw says which report the page offered.

**What is in it.** The quick report (`tools/location/quick_report.js`, `lighter`) keeps everything that does not rest
on the shop map, and changes the answer:

- No score, no best business, no gap. `verdict.groups` sorts the micro businesses into `enough`, `low` and `few` by
  the people who live within the walk of each kind. `about.tier` is `"lighter"` and `verdict.confidence` is always
  `"low"`. `validateReport` refuses a lighter report with a score and a full report with groups.
- `count_sheet`: one row for every kind with enough people or nearly: the walk, the people there, what one shop
  usually has, and what is known of the shops (`from`: `list` for a licence list, `likely` for sari-sari stores,
  `map` or `none` for our map). The page has a box for the customer's own count, and the PDF prints the sheet.
- Shops are shown as our map has them and compared with nothing (`loose: true` on the business). Drugstores still come
  from the FDA's licence list and are compared as in the full report.
- A customer's own idea is held against the people only: enough people is "worth a test, count the shops on foot",
  too few is "not backed".

**The bar for "enough people".** A region's own figures come from mapped shops, and where the map is thin those stand
in the few busy centres: Balete town (4,700 people within 1 km, five licensed drugstores) was told "too few people" for
36 of 37 kinds. So `sure.py` writes `data/location-snapshot/need.json`: for each kind with 100 shops or more in thinly
mapped places of the whole country (under 175 places within 1 km), the quarter and the middle of the people around
them (bakery 1,100 and 2,200 within 500 m). `loc.py` writes both figures into every business as `country_low` and
`country_typical`, and every lighter report uses them in place of the region's. A sari-sari store keeps one for every
87 people. Visitors are not counted, and a visitor town's report says so.

**The calculator.** The two refund rules that only speak of the shop map ("Fewer than 25 similar places to compare
with", "Map coverage is under half of what similar places show") no longer end the run before the way in, the ground
and the photo are measured: `loc.py` writes them to `light`, not to `refund`. A full order on such a record is still
handed to a person; a lighter order gets its report. The other refund rules (no road within 1.5 km, a pin in water,
nobody on the population map) stop both.

**The lists.** `sure.py` also writes `data/location-snapshot/areas/`: `index.json` (every province with its file) and
one file a province, each barangay with the spot where most of its people live, the people within 1 km, the kinds
with enough people and on the low side, and its report (2 full, 1 full in part, 0 lighter). December 2026: 41,776
barangays in 85 provinces, 4,848 of them with the full report; 230 are left out because nobody is on the population
map there or no dry point was found. The form reads the index when the switch is on and one province file when the
province is chosen. The barangays of a town stand under "Full report" and "Lighter report".

**Before paying** the pin step names the report and its price as the pin moves, the area step shows the people and the
kinds from the list with what the lighter report leaves out, and the check before payment has one line to tick
(`light` in `js/location_screen.js`), which travels with the order in `noted`.

**Upkeep.** The monthly job makes `need.json` and `areas/` with `sure.json` (about four and a half minutes in all) and
commits the folder. `THIN` in `loc.py`, `ENOUGH` in `sure.py` and the 175 of `js/location_shops.js` are one number.
Change the three groups in `quick_report.js` and in `need()` of `sure.py` together, since the lists show the same
count before paying.

**Not checked on the ground.** At 14 places where the full report is not sold, 13 got a lighter report and one was
refused (no road near). That shows the program holds together, not that a shop there would do well. The 5 km reach and
the wording of the three groups are Claude's choices.

Tests: `location_lighter_node`, `report_order_node` (9c), `location_report_lighter_e2e` (desktop and phone), and
`location_report_e2e` for the switch off.

### Names under the wrong business, and the Claude check

Asked for by the owner on 2026-12-27 ("can claude ... check the location first and improve the result"). Reading the
shop lists of San Nicolas, Santa Teresita, Mataasnakahoy and Bauan by hand, about one entry in eight did not belong.
Two things look at that before a customer sees a report.

**1. Rules on the name** (`tools/location/rightkind.py`, always on, no cost). The map files a computer shop under
cafes and a driving school under private schools, and a single word used to be enough: "garden" made every garden
resort, cemetery and garden restaurant a plant nursery, 674 of them around Batangas against 236 real entries, so
the usual number of plant nurseries was far too high. Now a name that clearly tells another trade is not counted, a
cash machine or a car park never is, a branch that names another town leaves, and a shop listed twice counts once.
The rules run over all places within some 45 km, so "here" and "usual in similar places" are cleaned alike. They
leave out about 3 in 100 counted entries around Batangas and Iloilo. In samples of 60 to 110 of those read by hand,
all but a few were right to go. Bauan's usual number of plant nurseries fell from 3.6 to 0.8. In the four towns 21 of
482 counted entries left, and the first business stayed the same. By the same reading about 7 in 100 of the rest still do
not belong.

**2. Claude reads what is left** (`tools/location/claude_check.js`, off until there is a key). For each paid order the
job sends the numbered shop names with their kinds and distances, the town and barangay, the size and road of the
lot, what is beside it and the first six businesses. It never sends the customer's name, contact, own words, order
number or pin. Claude can answer only with line numbers, four reasons (wrong kind, other town, listed twice, not a
shop) and one of four doubts about a business (local rules, a market nearby, space, buyers). Then the program counts and ranks again by
its own rules:

- a marked entry leaves the count; the usual number stays as it is;
- a doubt only moves a business down. It is never "best-backed" or a clear yes to an idea, and the reader gets one
  of our own four sentences. No word Claude writes reaches a customer;
- the report says that an AI read the names, how many it left out, and that it can be wrong. Report orders lists
  the entries and the doubts under "What the AI check marked", so the person who checks the report can disagree;
- Claude is told never to judge whether a shop has closed;
- when it marks over a third of the list (and more than six), refuses, takes over two and a half minutes, or answers in another form, its
  answer is set aside and the report goes out as the rules made it. The job's log shows counts only.

To turn it on: make a key at the Claude Console (platform.claude.com, paid apart from a Claude subscription), set a
monthly spending limit there, and save the key as the **GitHub** secret `ANTHROPIC_API_KEY` (repository Settings >
Secrets and variables > Actions). Never put it in the repository or in chat. To turn it off, remove the secret.

Tried with a real key on 2026-12-27, on four towns, twice each: 1.6 to 7.4 US cents a report on `claude-opus-5-6`
($4 and $20 per million tokens in December 2026) and 4 to 14 seconds, the dearest one Bauan with 258 names. Both runs
marked the same lines but one, and 14 of the 15 names found to be wrong by hand beforehand were caught. That is a
small trial and nobody checked it on the ground, so watch the first reports. The log line "Claude check" gives the
tokens of each. This model keeps what it is sent for 30 days, which is one more reason that nothing about the customer
goes along.

Tests: `location_rightkind.py`, `location_claude_check_node`.

## Pictures, demand, traffic and money

Besides the tables, a report can hold these parts. Each is optional: when one is absent, the page,
the PDF and the spreadsheet leave its section out.

| Part of the record | What it is | Made by |
|---|---|---|
| `scene.photo` | Satellite photo, 2.4 km across, from up to 7 clear Sentinel-2 passes | `tools/location/scene.py` |
| `scene.maps`, `scene.people` | Street plans at 190 m, 3.3 km and 10.4 km; where people live | `tools/location/scene.py` |
| `businesses[].rivals[].at`, `dots` | Where the competitors stand, in metres east and south of the pin | `loc.py` |
| `search` | What the province types into Google, one line for each business, most searched first | `search_demand.js`, `search_words.csv` |
| `traffic` | Vehicles a day on the roads by the spot, real counts nearby, what draws people | `scene.py`, `traffic_counts.csv` |
| `access` | The way in, who can walk there, places nearby, and the lines of the access map | `access.py` |
| `drivers` | Malls, factories, ports and the rest within 10 km | `drivers.py` |
| `economy`, `location.volcano` | Town and region growth, prices, loans, jobs; the nearest active volcano | `economy.js`, `economy.json`, `towns.csv`, `volcanoes.csv` |
| `businesses[].start`, `what_if` | Published startup costs with their sources; what could change at the spot | `js/location_money.js`, `draft_report.js` |

**The start-up calculator** (`js/location_calc.js`, sums in `js/location_money.js`) lets the customer type every
figure of their start: what is paid once, what is paid every month, what is sold, and the money they have, with up
to eight lines of their own in each cost group. It answers with the money to open, how much is short, the sales
that pay the bills, and what a month leaves. The same figures go into the PDF and the spreadsheet. It also stands
on a page of its own, `#/location-report?step=calculator`, free and without an order, in English and Filipino.

- **A shop goes up from the figures** (`js/location_shop.js`). Every cost puts one piece in the picture, the sales walk
  in from the street (four people stand for the sales that pay the bills, eight at twice that), and the lights go on
  exactly when the bills are paid. Rentals are drawn as a house whose windows light up. It is built piece by piece the
  first time it is seen and for another business; after that only what a figure changed moves. The box being typed in
  lights up its own piece. Motion is on transform and opacity only and is off when the visitor asks for less.
- The picture and the bar with the two sums are hidden from a screen reader: the same facts stand in words beside them.
- On a phone that bar stays at the top while the boxes pass under it, with the shop in small.
- The first figures are examples and say so. A cost with no published figure starts at nothing, never at a guess.
- Money borrowed is not counted as their own money to win back, because its payment is already in the bills. When
  money is borrowed and no payment is typed, the page says that it is missing.
- It says "worked out from the figures you see here", never what a business will earn.
- What is typed stays on the customer's device. "Start over" asks once more.
- Tests: `tests/location_calc_node.js`, `tests/location_calc_e2e.js`.

A report with its pictures is 90 to 200 KB. The function takes up to 450 KB (`REPORT_MAX_BYTES`), and
migration 0024 holds the same line in the table. Drawings are letters and numbers only, and the photo
must be a JPEG inside the record; the check refuses anything else.

**Traffic is an estimate, and says so.** Four kinds of figure, each marked (`basis`):

- `counted`: a published count of that very road (EDSA, Commonwealth, Quezon Avenue; MMDA 2023).
- `counts`: a national road outside the big cities. The range comes from 65 counts on such roads
  (JICA and DPWH survey, 2019) and the number of people within 5 km. `python
  tools/location/traffic_fit.py` works it out again and tests it by leaving each place out: 7 in 10
  real counts fell inside the range. Motorcycles and tricycles are not in those counts.
- `class`: a smaller road; the usual range for its class, not a figure for that road.
- `none`: a city road with no published count where more than 600,000 people live within 5 km.
  The counts are from the provinces and do not fit there, so the report gives no number.

The customer can count for 15 minutes on the page; that count goes in their own PDF.

**Demand is four signs, not one number.** `js/location_demand.js` gives each business a weak, some or
strong mark for each sign, and their plain average as the overall word:

| Sign | Strong | Some | Weak |
|---|---|---|---|
| Searches: its word on Google, among every word measured in the province | top third | middle third | last third |
| Money: spending in reach, shared with the shops there are, against what the plan sells | 20 times or more | 3 times or more | less |
| Room: how many there are, against similar places | clearly fewer | inside the usual range | more |
| People: homes inside its reach (1 km at most) for a neighbourhood shop | 5,000 or more | 1,500 or more | fewer |
| People: a through road for a shop that needs passers-by | at the spot | within 500 m | farther |

The limits between the marks are Claude's own choice, not a published standard. A sign with no figure
is left out. One sign gives no overall word, and two are never called strong. In a busy centre or a
visitor area the overall word is never weak, because buyers from outside are in none of the figures.
A neighbourhood shop is not marked down for few searches: people walk to it.

**Search figures** come from the Google Ads keyword figures and sit in `tools/location/search_words.csv`
(place, month, word, searches a month). Batangas, Batangas City and Lipa City are in it, to November
2026. A province that is not in the table gets no search figures and the report says so. To add one:

1. `node tools/location/search_demand.js --words` prints the 50 words to ask for
   (`--missing Batangas` prints what a province in the table still lacks).
2. Run them for the province with the Apify actor `memo23/keyword-metrics` (about $0.30 a run; mode
   `metrics`, country `ph`, location such as `Laguna,Calabarzon,Philippines`) and download the JSON.
3. `node tools/location/search_demand.js --add result.json --month 2026-12`, then commit the table.

Refresh a province every six months or so. Google rounds the figures and counts close spellings
together. Words that mean something else to most people (an app, a brand, a recipe) are left out on
purpose; the list is in `LEFT_OUT`.

**The calculator promises nothing.** `js/location_money.js` holds three kinds of figures: startup
costs that a named guide or franchise list published (a business with none has none, and the page
says to ask a supplier), the top minimum wage of each region, and example prices and bills to start
from. The number of sales it opens with is the one that would bring the money back in two years
(five for a resort, a hotel or a school, eight for apartments and storage), so it is a target, never
a forecast. Slow and busy months are 30% below and above the plan. One more competitor means buyers
split evenly between one more shop. Update `START` and `WAGE` when the sources do; the year is shown.

What the customer types and counts is kept in their browser (`esrealty_lr_mine_v1`), and their own
photos only until the page is closed. None of it is sent to the site.
