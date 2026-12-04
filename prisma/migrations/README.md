# SQL migrations, for a project that uses `db push`

This project changes its database with `npx prisma db push`. It has never used Prisma Migrate, so the database has no `_prisma_migrations` table and no migration history.

Each folder here holds the SQL for one schema change, generated with `prisma migrate diff` from the schema before the change to the schema after it. None drops or rewrites data. Applying one is a decision for each, not a sequence, because some are already on production:

| Folder | What it does | Production |
|---|---|---|
| `20261009094736_drop_duplicate_indexes` | drops three indexes that duplicate unique keys (security audit L2) | **not applied**: optional, write speed only |
| `20261009110827_email_suppression` | the `EmailSuppression` table | applied |
| `20261014104914_db_load` | `Product.isBlockedName`, `Category.productCount`, the `Snapshot` table; `product-index.sql` beside it | applied 2026-10-14, index included |
| `20261016095341_mobile_user_profile` | seven optional columns on `MobileUser`: `companyName` and the address (the app's "Complete your profile") | applied 2026-10-16 10:34 IST (05:04 UTC), before its code was deployed; recorded here only, not in a `_prisma_migrations` table (the owner's call) |
| `20261021120000_supplier_portal` | the supplier portal's two tables, `SupplierAccount` and `SupplierOffer` (new tables only) | applied 2026-10-21 18:20 IST (12:50 UTC) on the owner's go, before its code was deployed, over the `.env`'s direct endpoint (`.env` has no `DIRECT_URL`); checked: 13 and 21 columns, every index and both foreign keys |
| `20261023160000_inquiry_source` | `Inquiry.source` (WEB / APP, default WEB) and its index: where a quote request was sent from | applied 2026-10-23 15:39 IST (10:09 UTC) on the owner's go, before its code was deployed, after the Neon backup branch `backup-2026-10-23-before-inquiry-source`: `prisma db execute --url` of exactly its two statements over `.env`'s direct endpoint; checked: text, NOT NULL, default 'WEB', the index, 406 rows before and after, all WEB |
| `20261024120000_cargo_tracking` | `Employee.job` (SALES / ASSIGNER, default SALES) and the cargo-tracking tables `CargoShipment`, `CargoEvent`, `CargoChange` (new tables only) | applied 2026-10-24 15:19 IST (09:49 UTC) on the owner's go, before its code was deployed, after the Neon backup branch `backup-2026-10-24-before-cargo-tracking`: `prisma db execute --url` of exactly its 12 statements over `.env`'s direct endpoint; checked: `job` text, NOT NULL, default 'SALES', 8 accounts before and after, all SALES; the three tables' columns, their 6 indexes and 2 foreign keys (cascade, set null) |
| `20261102120000_trip_referrals` | the employee referral task: `TripReferralCode`, `TripReferralSettings`, `TripReferralPayout` and the referral columns on `TripApplication` | applied 2026-11-02 23:22 IST on the owner's go, after the Neon backup branch `backup-2026-11-02-before-trip-referrals` |
| `20261103120000_trip_application_documents` | `TripApplicationDocument`: a link applicant's ID proof files (new table only) | applied 2026-11-03 08:55 IST on the owner's go, after the Neon backup branch `backup-2026-11-03-before-trip-documents` |
| `20261110120000_trip_lucky_draw` | `TripDraw`: the lucky draw's draws, live and rehearsal (new table only: 1 table, 3 indexes, 1 foreign key to `TripApplication`, ON DELETE RESTRICT) | applied 2026-11-10 15:11 IST on the owner's go, after the Neon backup branch `backup-2026-11-10-before-lucky-draw` (one transaction; checked: 12 columns, 4 indexes, the key; 0 rows, applications unchanged) |
| `20261204120000_app_notifications` | the app's notifications: `AppPushDevice` (each phone's FCM token, cascading from its sign-in and its account) and `InquiryNotice` (what a request's phones were last told, cascading from the request). New tables only: 3 indexes, 3 foreign keys | applied 2026-12-04 11:17 IST (05:47 UTC) on the owner's go, after the Neon backup branch `backup-2026-12-04-before-app-notifications` (one transaction, scratchpad notif/prod-migrate-push.mjs; checked: both tables' columns, 5 indexes with the token unique, 3 cascading keys, both empty; MobileUser 3066, MobileSession 3148, Inquiry 730 before and after) |
| `20261204130000_product_notices` | `ProductNotice`: the product suggestions sent to customers' phones (which product, when, matched or popular), cascading from the account. New table only: 1 index, 1 foreign key | applied 2026-12-04 12:37 IST (07:07 UTC) on the owner's go, after the Neon backup branch `backup-2026-12-04-before-product-notices` (one transaction, scratchpad notif/prod-migrate-products.mjs; checked: its 5 columns, both indexes, the cascading key, empty; MobileUser 3066 and AppPushDevice 1 before and after) |
| `20261204140000_web_push` | the website's notifications: `WebPushSubscription` (each browser's Web Push subscription, cascading from its sign-in and its account). New table only: 3 indexes, 2 foreign keys | applied 2026-12-04 20:44 IST (15:14 UTC) on the owner's go, after the Neon backup branch `backup-2026-12-04-before-web-push` (one transaction, scratchpad usage/prod-migrate-webpush.mjs; checked: its 8 columns, 4 indexes with the endpoint unique, 2 cascading keys, empty; MobileUser 3068, MobileSession 3150, Inquiry 733 before and after) |

`20261008181537_otp_send_caps` (`MobilePhoneOtp.ipHash` and two indexes, for text-message caps) was deleted on 2026-10-15, never applied, together with phone sign-in and its codes; `schema.prisma` no longer has those columns either.

## Applying one

On a Neon branch first, and on production only after that has been checked, over the direct (non-pooled) endpoint:

```sh
npx prisma db execute --schema prisma/schema.prisma --file prisma/migrations/<folder>/migration.sql
```

`DIRECT_URL` decides which database that is. `npx prisma db push` would make the same change from `schema.prisma`.

The code that needs a migration expects its columns and indexes to exist, so apply the migration **before** deploying that code. Update the table above when one is applied.

## Do not

Run `prisma migrate dev` or `prisma migrate deploy` against this database. With no history to compare against, `migrate dev` sees drift and offers to reset the database, which deletes everything in it.
