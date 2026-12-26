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
| `POST /orders` | Saves the order and opens a PayMongo checkout. Header `Idempotency-Key`; 5 an hour per visitor. Signed-in staff may order while the page is off |
| `GET /orders/<no>` | Status, and the report once it is published |
| `POST /orders/<no>/facts` | Extra answers, and one pin change, before work starts |
| `POST /orders/<no>/pay` | A new checkout for an unpaid or expired order |
| `POST /orders/<no>/rating`, `/wrong`, `/question`, `/broker` | After delivery: rating, wrong detail, one follow-up question, a broker call (one CRM lead) |
| `POST /resend` | Sends the private link again if the order number and contact match. Always the same answer |
| `POST /study-quote` | Reviewed Land Use Study quote request, saved as a CRM lead |
| `POST /hit` | Counts one view of the free numbers, once per visitor per day |
| `POST /webhook/paymongo` | Marks the order paid. The signature is checked; a repeated event changes nothing |

Staff (approved Super Admin or Broker, `Authorization: Bearer <token>`):

| Call | What it does |
| --- | --- |
| `GET /admin/orders` | The queue, the 30-day counts, the settings and which services are set up |
| `GET /admin/orders/<id>` | One order with its history |
| `POST /admin/orders/<id>/start` | Paid to being prepared |
| `POST /admin/orders/<id>/check` | Checks a report and lists what to fix. Saves nothing |
| `POST /admin/orders/<id>/publish` | Checks again, saves the report, tells the customer. A second publish is a correction |
| `POST /admin/orders/<id>/refund` | Full refund through PayMongo, with a reason |
| `POST /admin/orders/<id>/invoice` | Records the invoice or receipt number |
| `POST /admin/orders/<id>/link` | The customer's private link, to send by hand |

## Settings

The switch, price, daily cap, cut-off hour and seller details are one row of `site_settings`
(key `locationReport`), edited in Brokerage > Report orders. No row means the page is off.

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
| `PAYMONGO_CHECKOUT_URL`, `PAYMONGO_REFUND_URL` | optional | Only if PayMongo moves its addresses |

With no email or SMS key the customer still sees the link on screen after paying, and staff can
fetch it with "Get the customer's link".

## Not confirmed without a PayMongo key

Written from PayMongo's public guide on 2026-12-26 and tested against a stand-in only:

- the checkout address (`/v2/checkout_sessions` is tried first, then `/v1/`),
- that `amount` is in centavos (99900 for P999),
- the payment method names,
- the exact shape of the `checkout_session.payment.paid` event.

Confirm each with one test order before live keys go in. The function logs PayMongo's status and
the first part of its answer when a checkout is refused.

## Release order

1. Merge the pull request. The page stays off: there is no settings row.
2. Apply migration 0024 (Actions > Apply database migration).
3. Add the test `PAYMONGO_SECRET_KEY` and a `REPORT_LINK_SECRET`.
4. Deploy: Actions > Deploy edge functions, with `report-order listing-api location-report`
   (the last two carry the new privacy notice date).
5. In PayMongo, add a webhook to `https://<project>.supabase.co/functions/v1/report-order/webhook/paymongo`
   for `checkout_session.payment.paid`, and save its secret as `PAYMONGO_WEBHOOK_SECRET`.
6. Signed in as Super Admin, open the public site at `#/location-report` and place a test order.
   Pay with a PayMongo test method, load a report in Report orders, publish, open the link, download the PDF.
7. After the lawyer's go-ahead: swap in the live keys, fill in the seller details, turn the switch on.

To take it back: turn the switch off. Orders already paid can still be finished or refunded.

## Making a report

```
python tools/location/loc.py data <lat> <lon> > data.json
python tools/location/loc.py near <lat> <lon>
node tools/location/draft_report.js data.json LR-XXXXXXXX > report.json
```

Write every sentence marked `WRITE` using only figures from `data.json` and the `near` output,
then load `report.json` in Report orders. The check refuses a leftover `WRITE` note, a figure in
a sentence that is not in the calculator's list or the report's own tables, and the words
reserved for licensed work (appraisal, feasibility study, highest and best use).
