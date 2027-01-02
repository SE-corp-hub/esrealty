# Database migrations

`0000_baseline.sql` rebuilds the whole SEA ESTATES database schema from scratch
(the workflow runs it only on a project with no tables yet, i.e. a new one):
tables, functions, row rules, rights, storage rules and buckets. No data.

## Changing the database
1. Write the change as the next numbered file, for example `0001_short_name.sql`.
   Make it safe to run twice (`if not exists`, `drop policy if exists`, ...).
2. Add or extend a test in `tests/db/test_*.sql` that checks the change as the
   users it affects.
3. Run the database tests locally or let GitHub run them:
   `bash tests/db/run.sh` (needs a Postgres you can create roles on; set `PGHOST`,
   `PGPORT`, `PGUSER`, `PGPASSWORD`).
4. After the code is live, apply it: GitHub > Actions > **Apply database migration**
   > Run workflow, type the file name, choose **test** first (runs it and rolls it
   back, nothing changes), then **apply**. (Pasting it into the Supabase SQL editor
   works too.)

## Refreshing the baseline
After changes have been applied live, run `supabase/phase4_schema_export.sql` in
the Supabase SQL editor, download the result as CSV, and regenerate:

```
node tests/db/build_baseline.js export.csv > supabase/migrations/0000_baseline.sql
```

Then check that `bash tests/db/run.sh` still passes. Numbered files the new
baseline already contains can stay: they are safe to run twice, and the tests
run them on top of the baseline.

In the Supabase SQL editor, the export can trigger a "Potential issue detected:
creates a table without Row Level Security" box. The query creates nothing (it
only writes `create table ...` as text): choose **Run without RLS**. "Run and
enable RLS" adds a statement that fails with `relation "public" does not exist`.

Supabase runs Postgres 17 and CI runs 16: the builder puts Postgres 17's
`MAINTAIN` right in a separate step that 16 skips.

Current baseline: live schema exported 2026-10-18, after `0001` and `0002` were
applied (both are included in it). `0003_phone_alerts.sql` (phone alerts and lead
alerts) and `0004_alerts_and_access_fixes.sql` (alerts for website inquiries and leads,
plus four access-rule fixes) came after it and are applied with the workflow above.
`0005_broker_access_audit_ledger_settings.sql` (broker team access follows the broker's
current role, indexes on the foreign keys, a change log, a lock on posted ledger entries,
the `site_settings` table and stale-listing alerts) follows `0004`.
`0006_storage_rules_more_audit_cobroke.sql` (storage size and type limits, no public
listing of the photo bucket, Super Admin read of private documents, deals / rent payments /
co-broke in the change log, one open co-broke per listing and partner) follows `0005`.
`0007_announcements.sql` (staff announcements) and `0008_lead_response_alerts.sql` (hourly
"not contacted yet" alerts for new leads) follow in that order.
`0009_lead_routing.sql` (unassigned website, Value Guide and Facebook leads go to chosen
brokers in turn; off until switched on in Users & Access) follows `0008`.
`0010_handover_retention.sql` (hand over a person's records before deleting the account, the
change log outlives accounts, old-data clean-up that is off until switched on) follows `0009`.
`0011_reminders.sql` (viewing reminders at the time picked on the calendar entry, licence and
permit renewal reminders from Compliance; sent by the `reminders` job once `REMINDER_ALERTS` is
on) follows `0010`.
`0012_duplicate_leads.sql` (a lead from the website, Value Guide or Facebook with the same phone or
email as an earlier lead is marked as a possible duplicate and goes to the earlier lead's person;
staff may read the team targets) follows `0011`.
`0013_find_a_person.sql` (Super Admin: find where a person appears, export it for them, erase their
leads and inquiries on request; last sign-in in Users & Access) follows `0012`.
`0014_agent_sites_prep.sql` (agent websites, Phase 0: the time a lead first moves past New is
stamped by the database for reply times; an approved broker's or agent's name can only be changed
by a Super Admin) follows `0013`.
`0015_agent_sites.sql` (agent websites, Phase 1: licence checks recorded by a Super Admin, each
agent's page as a draft and a published copy, daily counts of page views and contact-button taps;
the listing function reads a page only through `public_agent`) follows `0014`.
`0016_agent_sites_proof.sql` (agent websites, Phases 2 and 3: the agent directory, town rules for
Value Guide leads, the Verified badge from the office's ID and phone checks, check-an-agent, the
track record from closed deals with the client's say on what is listed, and client reviews from
one-time links that a Super Admin approves) follows `0015`.
`0017_agent_sites_finish.sql` (agent websites, finishing work: rental deals counted on their own and
a 3-year window on the track record, agents reading the deals that credit them, Viber on directory
cards, the page's preview image, sign-up licence details in Users & Access, and expired pre-selling
listings leaving the public catalog) follows `0016`.
`0018_agent_sites_tidy.sql` (agent websites, tidy-up after the code review: one rule for a public
page, typed deal columns kept from the deal and fixed at closing, one rule for the closed deals that
credit an agent, and saving a licence check in one call) follows `0017`.
`0019_agent_sites_followup.sql` (agent websites, follow-up with no new behaviour: the Super Admin's
review list read through `agent_reviews_admin`, licence checks written only through
`licence_check_save`, and one "next in turn" for lead routing) follows `0018`.
`0022_site_upgrades.sql` (website upgrades, 2026-11-09: price-change history and the "Reduced" tag,
the "Checked by SEA ESTATES" flag, `office_checked` and `previous_price` at the end of
`public_listing_catalog`, and saved searches with the daily `saved_search_sweep` job) follows `0021`.
Apply it **before** deploying the `listing-api` function that reads the two new catalog columns.
`0023_size_limits_and_tidy.sql` (2026-12-08 full check: size limits on `app_state`,
`listing_inquiries` and `push_subscriptions`, temporary passwords from `gen_random_bytes`,
`listing_previous_price` for published listings only, at most 30 forgot-password requests an hour,
and the empty table `"es realty"` dropped) follows `0022`. No function deploy depends on it.
`0025_partner_brokers_presell_buyers.sql` (back-office check, 2026-12-30: partner emails in the
shared-deals list, a Super Admin may share a listing, the buyer's email on a pre-selling unit, and
buyers' names on units for Super Admins and the buyer only; everyone else reads
`presell_unit_board()`) follows `0024`. Apply it **after** the app version with sw.js v105 is live.
`0026_report_see_first.sql` (paid location report, a free first result before payment, 2027-01-02:
`look_asked_at` and `look_teaser` on `report_orders`, the quick report job's claim and save for an unpaid order,
`report_looks_today()` for the daily limit) was applied after `0034` and depends on `0024` only. Apply it, **then**
deploy `report-order`. The free first result stays off until its box is ticked in Report orders.
`0027_commissions.sql` (one shared record of commissions, 2026-12-30: approvals, payments and the usual
shares in `commission_payouts` and `commission_shares`, changed only through `commission_move()` and
`commission_shares_save()`; what people had saved privately is copied over) follows `0025` and does not
depend on `0026`. The app works before and after it.
`0030_bookings.sql` (bookings by the night from Airbnb, Booking.com, Agoda and the others, 2026-12-31:
`booking_units`, `booking_links`, `pms_stays`, one booking a night kept by an exclusion constraint, and
a timer every 15 minutes) follows `0028` and does not depend on `0026` or `0029`. Apply it, **then** deploy
the `bookings-sync` function. The app works before and after it. It also adds the three tables to
`pms_transfer_book()` and guest names to `retention_sweep()`.
`0031_client_links.sql` (a client without an account connects their own booking app, 2026-12-31: the private
links in `booking_invites`, `booking_client()` for the page `connect.html`) follows `0030`. Apply it, **then**
deploy `bookings-sync` again. The app works before and after it.
`0032_agent_sites_gaps.sql` (agent websites, the 22 gaps, 2026-12-31: a new broker confirms a salesperson before the
page shows, addresses kept for good in `agent_site_slugs`, listings shown by the broker or the office in
`listing_agents`, licence requests and notices, taking a page down, who takes over when access ends, the office's list
of pages, and a timer that sends the staff alerts the owner switches on in Settings) follows `0031`. Apply it,
**then** deploy `listing-api`. The app works before and after it.
`0033_lead_flow.sql` (who has a customer, 2026-12-31: every listing has a broker who handles it, an inquiry goes to that
broker by itself, accept, give, send back and time limits, brokers let in their own agents and publish their listings,
the board of the brokers, and a timer every 5 minutes) follows `0032`. Apply it, **then** deploy `listing-api`,
`location-report`, `report-order` and `fb-leads`, then put the website live. The older app keeps working after it; the
`listing-api` and the app of this change need it. Only inquiries that arrive after it have a time limit; older ones wait for the office in one list.
`0034_market_and_chat.sql` (sharing, marketing and Facebook chats, 2026-12-31: short codes SE-101, short links that
remember who shared them, daily counts, saved posts and who says yes to changed words, customers added from a chat, the
chats and comments of the company's Facebook Page, what each post brought, the report for an owner) follows `0033`.
Apply it, **then** deploy `listing-api`, `fb-leads`, `fb-page`, `location-report` and `report-order`, then put the website
live. The older app keeps working after it; the `listing-api` of this change needs it. Nothing of Facebook is read or sent
until the office links the Page and switches it on (Market, Our Page).

## What the tests run on
`tests/db/00_supabase_stub.sql` stands in for the Supabase parts the schema uses
(the `anon` / `authenticated` / `service_role` roles, `auth.uid()` from the
request's claims, `auth.users`, `storage.buckets` / `storage.objects`).
`tests/db/10_fixture.sql` adds ten test logins (one per role and status) and a
small Property Management book.

The older loose scripts in `supabase/` are kept for reference. New changes go
here.
