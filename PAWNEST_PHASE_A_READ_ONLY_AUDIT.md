# PawNest — Phase A Read-Only Audit, Findings Register and Repair Plan

**Audit date (UTC):** 2026-12-21  
**Repository:** `raihankabir99/pawnest_` — branch `main` — HEAD `741bdda7b23901674d6ba765812124bd127d9ca5`  
**Production project:** `cwpiebaodpgyixpgxxpg` — region `eu-central-1` — PostgreSQL 17.12  
**Scope:** Phase A only. Complete read-only audit of the local repository and live Supabase project, followed by a findings register and dependency-based repair plan.  
**Safety posture:** No code, database, migration, account, order, branch, or deployment was changed. No SQL writes were executed. No secrets were printed. The temporary audit scripts and API responses were kept only under `/tmp`.

---

## 1. Executive Summary

Phase A is complete. The audit used:

- Local source files, Git state, Git history, migrations, tests, and build configuration.
- Live Supabase Management API read-only endpoints for project, auth config, functions, storage, advisors, branches, and backups.
- Live SQL through the Management API query endpoint with SELECT-only statements. A local guard blocked DDL/DML keywords before sending each query.

**Phase A verdict: NO-GO.** The project is not production-ready. Critical checkout, admin status, and WhatsApp handoff defects are confirmed. Production has an empty catalog, an unapplied delivery-zone migration, wide anonymous table privileges including `TRUNCATE`, weak authentication settings, and no verified backup/PITR restore point.

No finding is marked FIXED. No repair is approved. Repairs start only after explicit approval.

### Highest-priority confirmed facts

| Item | Live result |
|---|---|
| Project status | `ACTIVE_HEALTHY`, region `eu-central-1`, PostgreSQL 17.12 |
| Applied migrations | All versions through `20261218091000` |
| Pending migration | `20261220090000_delivery_zone_management` is NOT in production history |
| Production catalog | `products` 0, `categories` 0, `product_variants` 0, `product_prices` 0, `inventory` 0 |
| Orders / stock / promos | `order_drafts` 0, `order_draft_lines` 0, `order_stock_allocations` 0, `stock_movements` 0, `promo_codes` 0, `promo_redemptions` 0 |
| Delivery zones | 4 rows, all active, expected fees and thresholds; old 5-column schema |
| Store settings | `store_settings` 0 rows; `storefront_config` 1 row with empty `config_json` |
| Auth users | 1 user (1 admin, 0 staff, 0 without role), 0 banned, 0 MFA factors |
| Wide table grants | `anon` and `authenticated` can `TRUNCATE` on 29 public tables |
| Public inventory | `anon` can SELECT exact `quantity` and `low_stock_threshold` for active products |
| Edge Functions | 2 deployed (`staff-admin` v2, `newsletter-send` v3); 1 local function not deployed; deployed source differs from repository |
| Supabase branch | `main` branch status `MIGRATIONS_FAILED` |
| Backups | `backups: []`, `pitr_enabled: false`, `walg_enabled: true` |
| Existing tests | `npm test` — 260 passed, 0 failed |
| GitHub | Repo public, no CI workflow files, branch protection NOT VERIFIED; 7 remote branches |

A notable evidence correction: Phase 6 reported `public.order_events` as present. Phase A live SQL reports that `public.order_events` does not exist. No local source or migration references `order_events`, so this is an audit-evidence discrepancy, not a product regression.

---

## 2. Read-Only Method and Limitations

### 2.1 Live access used

- `GET /v1/projects/cwpiebaodpgyixpgxxpg` — project identity and status.
- `GET /v1/projects/cwpiebaodpgyixpgxxpg/database/backups`
- `GET /v1/projects/cwpiebaodpgyixpgxxpg/config/auth`
- `GET /v1/projects/cwpiebaodpgyixpgxxpg/functions` and deployed function bodies
- `GET /v1/projects/cwpiebaodpgyixpgxxpg/storage/buckets`
- `GET /v1/projects/cwpiebaodpgyixpgxxpg/advisors/security`
- `GET /v1/projects/cwpiebaodpgyixpgxxpg/advisors/performance`
- `GET /v1/projects/cwpiebaodpgyixpgxxpg/branches`
- `POST /v1/projects/cwpiebaodpgyixpgxxpg/database/query` with SELECT-only SQL.

The environment access token was read from the environment variable and never written to the repository, report, or chat.

### 2.2 What was not verified

- Concurrent stock behavior under real simultaneous writes (would require isolated test writes).
- Failure reason and logs for the Supabase branch `MIGRATIONS_FAILED` state.
- GitHub branch protection, required checks, and secret scanning settings (GitHub API returned 401 without authentication).
- Live signed Admin/Staff session behavior (only source, SQL policy, and function definitions were inspected).
- Restore/backup drill.
- Production build and typecheck were not run in Phase A because no code changed. `npm test` was run.

---

## 3. GitHub and Source Evidence

| Check | Result |
|---|---|
| Branch | `main` |
| Local HEAD = `origin/main` | `741bdda7b23901674d6ba765812124bd127d9ca5` |
| Working tree before this report | Clean |
| Remote | `origin` → `https://github.com/raihankabir99/pawnest_.git` |
| Remote branches | `main`; `old-main`; `feature/pawnest-3d-birdbot-assistant`; `feature/pawnest-all-17-bird-animations`; `feature/pawnest-all-birdbot-clips`; `feature/pawnest-realistic-birdbot-glb`; `fix/pawnest-supabase-sync` |
| CI configuration | No `.github` workflow files found |
| `.gitignore` | Ignores `node_modules`, `dist`, `dist-ssr`, `*.local`, `.DS_Store`, `.vite` |
| `.env.local` | Present locally, ignored by `*.local`; never tracked in Git history |
| `.env.example` | Placeholder values only; no secrets |
| Secret-like token scan | No high-entropy JWTs, `sbp_`, `sb_secret_`, `sk-`, or credentialed PostgreSQL URLs in current tree or Git history |
| `.dev.log` | Tracked file with local Vite dev server output, including a private LAN IP (hygiene issue, not a secret) |
| Local migration files | 17 SQL files in `supabase/migrations/` |
| Local Edge Function sources | `staff-admin`, `newsletter-send`, `paw-nest-intake` |
| Existing tests | `npm test` → 260 pass, 0 fail |

### 3.1 Source observations

- `src/pages/Cart.tsx` imports `quoteOrder` and calls it before promo reservation and draft save.
- Pickup does not require a successful quote result. Delivery does. See P0-01.
- `src/pages/Admin.tsx` updates local order state first and calls `void syncOrderRecord(updated)` without awaiting or handling failure. See P0-02.
- `src/lib/orders.ts` `saveOrderDraft()` saves locally and calls `void mirrorDraft(order)` without waiting; `Cart.tsx` opens WhatsApp immediately after local save. See P0-03.
- `src/lib/promoCodes.ts` `reservePromo()` returns `null` on network/RPC failure; `Cart.tsx` only stops on `reservation && !reservation.ok`, so `null` lets checkout continue. See P1-01.
- `src/lib/submissions.ts` calls `update_order_details` with only reference and phone. See P1-02.
- `src/lib/productAdmin.ts` `saveProduct()` updates `products`, then deletes and reinserts `product_categories`, with no transaction. See P2-01.
- `src/lib/productAdmin.ts` `setPrimaryImage()` clears all images then sets one, in two separate calls. See P2-02.
- `src/components/admin/ProductManager.tsx` offers only Small/Medium/Large size values; the database supports generic product options. See P2-03.
- `src/lib/productAdmin.ts` has no reference to `restock_returned_item`, and no frontend code calls that RPC. See P2-05.
- `sitemap.config.ts`, `public/robots.txt`, and `public/sitemap.xml` still use `https://pawnest.example`. See P2-04.
- No local source uses MFA, password recovery, or invitation flows. See P1-08.

---

## 4. Live Supabase Evidence

### 4.1 Migration history

Production `supabase_migrations.schema_migrations` has these 18 versions:

`20261201090000`, `20261201091000`, `20261207120000`, `20261207130000`, `20261207140000`, `20261208050000`, `20261212150000`, `20261212180000`, `20261212200000`, `20261213090000`, `20261214120000`, `20261214130000`, `20261215090000`, `20261215091000`, `20261217090000`, `20261217091000`, `20261218090000`, `20261218091000`.

- `20261220090000_delivery_zone_management` is NOT in production history.
- Local directory contains 17 files: it has the pending delivery migration, but is missing the two applied files `20261218090000_security_stability_hardening.sql` and `20261218091000_promo_public_column_grants.sql` (recoverable from Git blobs with earlier verified SHA256 hashes). See P2-06.

### 4.2 Schema and RLS

- Public schema has 43 tables and 1 view (`promo_codes_public`, `security_invoker=true`).
- All 43 tables have RLS enabled (`relrowsecurity=true`); none has `FORCE ROW LEVEL SECURITY`.
- Key tables confirmed: `products`, `categories`, `product_variants`, `product_prices`, `product_options`, `product_option_values`, `product_categories`, `product_images`, `inventory`, `stock_movements`, `order_drafts`, `order_draft_lines`, `order_stock_allocations`, `promo_codes`, `promo_redemptions`, `delivery_zones`, `store_settings`, `storefront_config`, `newsletter_signups`, `inquiries`, `follow_up_requests`.
- `public.order_events` does NOT exist.
- `order_drafts` has 32 columns, including `status`, `payment_status`, `paid_at`, `paid_by`, `confirmed_at`, `confirmed_by`, `status_history`. It has no edit token columns and no dedicated payment audit table exists.
- `delivery_zones` has only 5 columns: `id`, `fee`, `free_over`, `active`, `updated_at`. The new columns `name_en`, `name_ar`, `eta_en`, `eta_ar`, `sort_order` are absent.
- `promo_codes_public` exposes 16 public columns; `anon` has SELECT on exactly those 16 columns.

### 4.3 Production row counts

| Table | Count |
|---|---:|
| products | 0 |
| categories | 0 |
| product_variants | 0 |
| product_prices | 0 |
| inventory | 0 |
| stock_movements | 0 |
| order_stock_allocations | 0 |
| order_drafts | 0 |
| order_draft_lines | 0 |
| promo_codes | 0 |
| promo_redemptions | 0 |
| store_settings | 0 |
| storefront_config | 1 (empty `config_json`) |
| delivery_zones | 4 |
| newsletter_signups | 1 |
| inquiries | 0 |
| follow_up_requests | 0 |
| product_reviews | 0 |
| product_questions | 0 |
| vet_clinics | 0 |
| activity_log | 0 |

Auth: 1 user total; 1 admin; 0 staff; 0 without role; 0 banned; 0 MFA factors.

### 4.4 Delivery zone rows (live)

| id | fee | free_over | active |
|---|---:|---:|---|
| al-ahsa | 25.00 | 500.00 | true |
| eastern | 45.00 | 750.00 | true |
| jeddah | 85.00 | 1200.00 | true |
| riyadh | 65.00 | 1000.00 | true |

### 4.5 Table privileges

- `anon` and `authenticated` each have `TRUNCATE` on 29 public tables, including `order_drafts`, `delivery_zones`, `promo_codes`, `promo_redemptions`, `store_settings`, `storefront_config`, `inquiries`, `newsletter_signups`, `product_prices`, `product_reviews`, `product_questions`, `site_content`, and bot tables. RLS does not protect `TRUNCATE`. See P1-06.
- `anon` has `SELECT` on `inventory` and its policy allows reading rows for active products. See P1-09.
- `anon` has no table-level SELECT on `promo_codes`; it has SELECT on 16 columns only. It still has INSERT/UPDATE/REFERENCES/TRUNCATE privileges on all 20 columns, though RLS policies block public writes.
- `pg_default_acl` grants all privileges to `anon` and `authenticated` on new tables and functions created in schema `public` by `postgres`. This is the root cause of repeated overgrants.

### 4.6 Security definer and public functions

- Anon-executable SECURITY DEFINER functions (15): `append_bot_message`, `append_bot_user_message`, `flag_bot_handoff`, `is_admin`, `is_staff`, `newsletter_subscribe`, `newsletter_unsubscribe`, `order_quote`, `promo_preview`, `promo_release`, `promo_repoint`, `promo_reserve`, `record_bot_miss`, `submit_product_review`, `update_order_details`.
- Authenticated-only SECURITY DEFINER functions include admin stock RPCs (`inventory_adjust_stock`, `inventory_set_stock`, `inventory_bulk_adjust`, `inventory_set_low_stock_threshold`), `restock_returned_item`, and `set_product_inventory_mode`. Live definitions check `auth.uid() is not null and public.is_admin()`.
- All inspected public functions have `search_path=public`.
- `is_admin()` and `is_staff()` read only `auth.jwt() -> 'app_metadata' ->> 'role'`.
- `order_quote(p_lines, p_zone, p_fulfilment, p_code)` does not reject a missing delivery zone: it checks a zone only when fulfilment is not pickup and `p_zone` is not null and not `'pickup'`. A delivery quote with `p_zone = null` returns `ok=true` with fee 0. The pending delivery migration is intended to close this.
- `guard_order_promo()` BEFORE INSERT rewrites `new.subtotal` from current catalog prices, rewrites `new.price_snapshot`, validates stock, rejects unknown/inactive delivery zones, requires a matching promo redemption before applying a discount, sets `delivery_fee`, and sets `new.total`. This is a strong server-side mitigation.
- `fulfill_order_stock()` locks the order row, returns early when allocations already exist (idempotent), takes advisory locks in stable order, and calls `inventory_apply_change()`. `release_order_stock()` releases only deducted allocations. `stock_movements` has an immutability trigger.
- `restock_returned_item()` requires admin, delivered order, remaining restockable quantity, and a reason.
- `update_order_details(p_reference, p_phone, p_payload)` edits unpaid `draft`/`sent_whatsapp` orders when the reference and last 9 phone digits match. No edit token, hash, expiry, or rate limit exists. See P1-02.
- `submit_product_review()` marks `verified_purchase=true` when the supplied order reference belongs to a confirmed/packed/shipped/delivered order, without a phone or token proof. See P3-01.
- Both `append_bot_message` and `append_bot_user_message` exist and are anon-executable; they check conversation ownership by session key.

### 4.7 Triggers

Confirmed live triggers on `order_drafts`: `order_drafts_capture_lines`, `order_drafts_guard_payment`, `order_drafts_guard_promo`, `order_drafts_guard_status`, `order_drafts_protect_snapshot`, `order_drafts_stock_lifecycle`, `order_drafts_touch`. `order_draft_lines` and `stock_movements` have immutability triggers. `inventory` has target guard and touch triggers. `products` and `product_variants` have inventory-mode, SKU, and option guards.

### 4.8 Auth configuration

| Key | Live value |
|---|---|
| disable_signup | false |
| external_email_enabled | true |
| mailer_autoconfirm | false |
| password_min_length | 6 |
| password_required_characters | null |
| leaked password protection (advisor) | disabled |
| MFA TOTP enroll/verify | enabled, but 0 factors enrolled and no app flow |
| sessions_timebox | 0 |
| sessions_inactivity_timeout | 0 |
| sessions_single_per_user | false |
| jwt_exp | 3600 seconds |
| refresh_token_rotation_enabled | true |
| site_url | http://localhost:3000 |
| uri_allow_list | empty |

### 4.9 Storage

- One bucket: `catalog-images`, public, 5 MiB limit, MIME types JPEG/PNG/WebP/AVIF.
- Storage policies: admin-only insert/update/delete; public read for that bucket.
- No storage backup evidence found.

### 4.10 Advisors

- Security: 37 warnings — 15 anon-executable SECURITY DEFINER functions, 21 authenticated-executable SECURITY DEFINER functions, 1 leaked-password-protection warning.
- Performance: 17 INFO unindexed foreign keys, 26 INFO unused indexes, 24 WARN multiple permissive policies.

### 4.11 Backups and branches

- `GET /database/backups`: `region=eu-central-1`, `walg_enabled=true`, `pitr_enabled=false`, `backups=[]`, `physical_backup_data={}`.
- `GET /branch...` equivalent `GET /branches`: one branch named `main` with status `MIGRATIONS_FAILED`, updated 2026-12-14. Failure reason/logs were not available from that endpoint.

### 4.12 Edge Functions (deployed)

| Function | Status | Version | verify_jwt |
|---|---|---:|---|
| staff-admin | ACTIVE | 2 | true |
| newsletter-send | ACTIVE | 3 | true |
| paw-nest-intake | not deployed (404) | — | — |

Deployed source SHA256 differs from local file SHA256 for both deployed functions. The deployed `staff-admin` body contains a pagination loop and the comment “Reads every auth user, not just the first page”; the local repository `staff-admin` reads only page 1 with `perPage: 200`. The deployed `newsletter-send` body also differs from local source. See P1-12.

---

## 5. Findings Register

Status legend: `OPEN` = issue confirmed and not fixed. `NOT VERIFIED` = live evidence could not prove the behavior. `BLOCKED` = needs owner approval or an external prerequisite. All findings below are `AUDITED` and have a repair proposal; none is `APPROVED`, `FIXED`, `TESTED`, or `VERIFIED`.

### P0-01 — Pickup checkout does not require a server quote

- **Severity:** P0
- **Status:** OPEN — AUDITED / REPAIR PROPOSED
- **Files/functions:** `src/pages/Cart.tsx` (handleHandoff), `src/lib/productDiscounts.ts` (`quoteOrder`), live `public.order_quote`, pending `20261220090000_delivery_zone_management.sql`.
- **Evidence:** `Cart.tsx` stops only on `if (!isPickup && !serverNumbers)`. For pickup, a null/failed quote falls back to local cart subtotal and delivery fee 0; the WhatsApp message uses `serverNumbers?.total ?? local total`. Live `order_quote` also accepts delivery with `p_zone=null` and returns fee 0. The DB insert trigger `guard_order_promo` does recompute subtotal, delivery fee, promo, and total server-side, but the WhatsApp message and UI may still show local numbers.
- **Root cause:** Pickup path was exempted from the mandatory quote check.
- **Business impact:** Wrong totals can be sent to WhatsApp; stale or manipulated local prices can be shown; requirement “both Delivery and Pickup must require a successful server quote” is violated.
- **Recommended repair:** Require a successful, non-missing quote for both fulfilment types. Block when `quote` is null, `!quote.ok`, or `missing.length > 0`. Stop on empty cart. Apply the quote/zone hardening migration only after approval.
- **Dependencies:** P1-10 (order_quote zone hardening), H-01 (live catalog), P1-01.
- **Test requirements:** Unit tests for pickup and delivery with quote success, failure, timeout, and missing lines. Confirm no order is sent when quote fails. Confirm WhatsApp total equals server quote. Isolated DB negative tests for missing/unknown/inactive zone.

### P0-02 — Admin status and payment updates are local-first

- **Severity:** P0
- **Status:** OPEN — AUDITED / REPAIR PROPOSED
- **Files/functions:** `src/pages/Admin.tsx` (`saveOrderStatus`, `saveOrderPayment`, `confirmDraft`), `src/lib/orders.ts`, `src/lib/cloud.ts` (`syncOrderRecord`), `src/components/admin/Desk.tsx`.
- **Evidence:** Admin calls `updateOrderStatus`/`updateOrderPayment`/`confirmOrder` locally, then `void syncOrderRecord(updated)` without awaiting or checking its boolean result. The UI announces success immediately. Server policies allow staff updates (`order_drafts_staff_update` using `is_staff()`), and status/payment triggers exist, but no server acknowledgement is required before the UI changes.
- **Root cause:** Optimistic local update with fire-and-forget cloud sync.
- **Business impact:** UI can show Confirmed, Paid, Cancelled, Packed, Shipped, or Delivered while the server rejected the change. Stock and payment state can diverge between devices. No clear failure or safe retry.
- **Recommended repair:** Await the server update before changing local state. On failure, keep the last server-confirmed status and payment state, show a clear error, and offer retry/reconciliation. Keep stock deduction idempotent via the existing DB trigger; keep payment and order status separate.
- **Dependencies:** P0-03 (shared sync path), P1-04 (payment audit).
- **Test requirements:** Mock success and failure for every status and payment move; assert the UI does not change on failure; assert duplicate confirmation does not deduct stock twice; verify staff/admin permission boundaries.

### P0-03 — WhatsApp handoff opens before database acknowledgement

- **Severity:** P0
- **Status:** OPEN — AUDITED / REPAIR PROPOSED
- **Files/functions:** `src/pages/Cart.tsx`, `src/lib/orders.ts` (`saveOrderDraft`, `mirrorDraft`), `src/lib/submissions.ts`, `src/lib/orderSync.ts`.
- **Evidence:** `saveOrderDraft()` saves locally and calls `void mirrorDraft(order)` without waiting. `Cart.tsx` then records the handoff reference and calls `window.open(waLink(...))` immediately. The local order is saved with `status: 'sent_whatsapp'` before the database accepts the row. `retrySync` and sync states exist, but the handoff is not gated on them.
- **Root cause:** Local-first draft design was carried into the customer-facing handoff.
- **Business impact:** A WhatsApp order can be opened when no Supabase order exists. A retry can duplicate or renumber after the customer already saw a reference. Database failure and WhatsApp launch failure are not separated.
- **Recommended repair:** Await the actual database insert acknowledgement before opening WhatsApp. Open WhatsApp only after success. If the reference is renumbered, update the message. Keep three explicit states: local draft, cloud-saved order, WhatsApp handoff. Handle database failure and WhatsApp window failure separately. Use the existing idempotent UUID and reference retry rules.
- **Dependencies:** P0-02, P1-01.
- **Test requirements:** Mock insert success, failure, timeout, UUID conflict, reference conflict. Assert `window.open` is not called before DB success. Retry with the same UUID must not create a duplicate. Reference conflict must renumber in the same row.

### P1-01 — Promo reservation fail-open

- **Severity:** P1
- **Status:** OPEN — AUDITED / REPAIR PROPOSED
- **Files/functions:** `src/pages/Cart.tsx`, `src/lib/promoCodes.ts` (`reservePromo`, `releasePromo`, `repointPromoReservation`), live `promo_reserve`, `guard_order_promo`.
- **Evidence:** `reservePromo()` returns `null` when Supabase is unavailable or the RPC errors. Checkout only stops on `if (reservation && !reservation.ok)`. A `null` result therefore lets the order continue and records a local redemption. Live `promo_reserve` reserves a use and returns a release token; `guard_order_promo` only applies a promo when a matching server redemption exists.
- **Root cause:** Null/network failure was treated as “no server answer” instead of “server reservation failed”.
- **Business impact:** The WhatsApp message can show a promo discount that the database order does not contain. Local redemption can replace server reservation. Last-use races and mismatched totals.
- **Recommended repair:** When a promo is applied, require `reservation && reservation.ok` and a token. Treat null, timeout, and error as blocking. Never write the local redemption unless the server reservation succeeded. Verify reservation expiry, release, and repoint behavior.
- **Dependencies:** P0-01, P0-03.
- **Test requirements:** Null, timeout, and refusal each block checkout. Successful reservation continues. Release and repoint on failure/renumber. WhatsApp total equals authoritative DB total.

### P1-02 — Public order update uses predictable reference and phone only

- **Severity:** P1
- **Status:** OPEN — AUDITED / REPAIR PROPOSED
- **Files/functions:** live `public.update_order_details(p_reference text, p_phone text, p_payload jsonb)`, `src/lib/submissions.ts` (`syncOrderDetails`).
- **Evidence:** The live function updates an unpaid `draft`/`sent_whatsapp` order when `reference_code = p_reference` and the last 9 digits of `customer_phone` match. There is no edit token, token hash, expiry, rate limit, or brute-force control. The function is granted to `anon` and `authenticated`. Order references follow a predictable `PN-YY-NNNN` pattern.
- **Root cause:** Guest edit authorization uses only two guessable identifiers.
- **Business impact:** A third party with a reference and phone number can change customer name, delivery address, pickup details, or notes on an unpaid order. This risks misdelivery and social engineering.
- **Recommended repair:** Add a high-entropy edit token. Store only a secure hash of the token. Add expiry and one-time/replay controls. Restrict editable fields. Keep order snapshots immutable. Add rate limiting and brute-force protection. Update client and RPC together through an approved migration. Keep guest checkout without accounts.
- **Dependencies:** P1-03, migration approval.
- **Test requirements:** Wrong token, expired token, replayed token, malformed token, and repeated attempts. Field allowlist test. Verify unpaid/draft constraints. Verify no price/quantity/status/payment field can be changed.

### P1-03 — Guest order spam and validation gaps

- **Severity:** P1
- **Status:** OPEN — AUDITED / REPAIR PROPOSED
- **Files/functions:** live `order_drafts_public_insert` policy, `order_drafts` constraints, `guard_order_promo`, `src/lib/submissions.ts`, `src/lib/orderWorkflow.mjs`.
- **Evidence:** RLS insert policy validates status (`draft`/`sent_whatsapp`), reference format, non-negative subtotal/total, unpaid payment fields, and empty history. Constraints validate phone format and max name length 120. `guard_order_promo` validates catalog lines, stock, zones, promo redemption and rewrites prices. However: no rate limiting or CAPTCHA is present on the public insert path; customer name has no minimum length in the insert policy; delivery address/city/area are not required by a trigger or constraint; direct REST calls are not rate-limited by an application layer.
- **Root cause:** Validation is split between client, RLS, and trigger, with no abuse/rate-limit layer.
- **Business impact:** Spam drafts, incomplete delivery orders, promo-reservation abuse, and storage/desk noise.
- **Recommended repair:** Add server-side validation for customer name, phone, fulfilment, and delivery/pickup required fields. Add server-side rate limiting/abuse protection. Keep guest authentication optional. Review promo reservation rate limits.
- **Dependencies:** P1-02, P1-01.
- **Test requirements:** Direct REST negative tests in an isolated environment. Name/phone/address/fulfilment validation. Rate-limit test. Confirm frontend bypass cannot write invalid orders.

### P1-04 — No payment audit history

- **Severity:** P1
- **Status:** OPEN — AUDITED / REPAIR PROPOSED
- **Files/functions:** `order_drafts`, live `guard_order_payment`, `src/lib/orders.ts` (`updateOrderPayment`), `src/lib/cloud.ts` (`orderStaffColumns`), `src/pages/Admin.tsx`.
- **Evidence:** `order_drafts` stores only current `payment_status`, `paid_at`, `paid_by`, plus a general `status_history` JSON array written by the client. `guard_order_payment` only sets `paid_at`/`paid_by` and clears them when unpaid. No payment event/audit table exists. There is no reason field and no immutable payment history. Staff can move paid to unpaid through the same toggle.
- **Root cause:** Payment state was added to the order row without an audit model.
- **Business impact:** No reliable history of who changed payment, when, from what, to what, or why. Paid-to-unpaid reversals are not restricted to an authorized workflow.
- **Recommended repair:** Add a payment audit table with old/new status, actor, timestamp, and reason. Add an append-only trigger and RLS that protects history from edits. Restrict reversal to an approved admin action. Keep order status and payment status separate.
- **Dependencies:** Migration approval, P0-02.
- **Test requirements:** Insert/update audit rows; immutable history test; reversal permission test; concurrent payment/status updates; staff vs admin boundaries.

### P1-05 — Inventory concurrency is not live-verified

- **Severity:** P1
- **Status:** NOT VERIFIED — design evidence reviewed; isolated write test required
- **Files/functions:** live `fulfill_order_stock`, `release_order_stock`, `handle_order_stock_lifecycle`, `restock_returned_item`, `inventory_apply_change`, `inventory_adjust_stock`, `inventory_set_stock`, `inventory_bulk_adjust`; tables `inventory`, `order_stock_allocations`, `stock_movements`; `src/lib/orderWorkflow.test.mjs` and related tests.
- **Evidence:** Live functions lock the order row, return early when allocations already exist, use advisory locks in stable order, reject insufficient stock, enforce inventory mode, and protect stock movements against update/delete. `restock_returned_item` checks admin and delivered status. Existing unit suite passes 260/260. No live concurrent write test was run; production has zero inventory rows.
- **Root cause:** Verification limit, not a confirmed defect.
- **Business impact:** Cannot claim stock integrity until simultaneous confirm/cancel/return operations are tested in an isolated database.
- **Recommended repair:** No code change yet. Create an isolated test environment and a concurrency test plan before changing stock logic.
- **Dependencies:** Isolated test project; H-01.
- **Test requirements:** Simultaneous confirm, duplicate confirm, simultaneous cancel, duplicate cancel, cancel after confirm, partial return, full return, product-level and variant-level modes, negative-stock rejection, idempotent allocations and movements.

### P1-06 — TRUNCATE and broad table privileges overgranted

- **Severity:** P1
- **Status:** OPEN — AUDITED / REPAIR PROPOSED
- **Tables/objects:** 29 public tables; `pg_default_acl` on schema `public`;
- **Evidence:** `has_table_privilege` shows `anon` and `authenticated` can `TRUNCATE` on 29 tables, including orders, delivery zones, promos, settings, inquiries, newsletter signups, and product data. Both roles also have DELETE/INSERT/UPDATE on many tables where RLS currently blocks or filters access. RLS does not apply to `TRUNCATE`. Default privileges grant `arwdDxtm` to `anon`/`authenticated` on new public tables and functions created by `postgres`.
- **Root cause:** Supabase default grants were never reduced, and migration grants were not paired with revokes.
- **Business impact:** If a role can reach a direct SQL connection as `anon` or `authenticated`, it can truncate tables and bypass RLS. Even where PostgreSQL/PostgREST prevents a path today, the ACLs do not follow least privilege.
- **Recommended repair:** Prepare a reviewed SQL migration that revokes `TRUNCATE`, `REFERENCES`, and `TRIGGER` from `anon`/`authenticated` on all public tables; revoke unused DELETE/INSERT/UPDATE privileges; restrict default privileges; keep only client-required privileges. Do not apply without approval. Remember RLS does not protect TRUNCATE.
- **Dependencies:** Backup first (P1-14), P1-07, migration approval.
- **Test requirements:** Post-repair privilege matrix for anon/authenticated; guest checkout still works; RLS regression; order/promo/inventory negative tests.

### P1-07 — SECURITY DEFINER surface needs explicit review

- **Severity:** P1
- **Status:** OPEN — AUDITED / REPAIR PROPOSED
- **Functions:** 15 anon-executable and 21 authenticated-executable SECURITY DEFINER functions; see sections 4.6 and 4.10.
- **Evidence:** All inspected functions set `search_path=public`. Admin stock RPCs, `restock_returned_item`, and `set_product_inventory_mode` check `is_admin()`. `is_admin`/`is_staff` only read JWT metadata. Intended guest RPCs exist (`order_quote`, promo preview/reserve/release/repoint, newsletter subscribe/unsubscribe, bot helpers, `update_order_details`, `submit_product_review`). Risks found: `update_order_details` lacks a strong token (P1-02); both `append_bot_message` and `append_bot_user_message` are anon-executable and duplicate ownership-checked bot insert paths; `submit_product_review` trusts a supplied order reference for verified-purchase status; no documented allowlist of public RPCs exists.
- **Root cause:** Security definer functions accumulated across migrations without a final privilege review.
- **Business impact:** Larger attack surface; accidental overexposure or accidental revocation of a guest-checkout dependency.
- **Recommended repair:** Create an explicit allowlist of intended anon/authenticated RPCs with business justification. Review and document each function. Remove obsolete duplicate functions after approval. Add missing rate limits and proof for review verification. Do not blindly revoke all public execute grants because guest checkout depends on selected RPCs.
- **Dependencies:** P1-02, P1-03, P1-06.
- **Test requirements:** Permission matrix for anon/authenticated/staff/admin on every RPC; guest checkout, promo, quote, newsletter, bot, and review tests; confirm revoked functions cannot be called.

### P1-08 — Authentication and session security gaps

- **Severity:** P1
- **Status:** OPEN — AUDITED / REPAIR PROPOSED
- **Objects/files:** Supabase Auth config; `supabase/functions/staff-admin/index.ts`; `src/components/admin/StaffAccounts.tsx`; `src/lib/cloud.ts`; `src/lib/roles.mjs`.
- **Evidence:** Live config: `disable_signup=false`, `password_min_length=6`, leaked-password protection disabled, MFA TOTP enabled but 0 enrolled factors and no app flow, sessions timeout 0, single session false, `site_url=http://localhost:3000`, empty redirect allowlist, JWT expiry 3600s. Roles live in server-side `app_metadata.role`. The staff-admin function verifies the caller token and requires `role=admin`; it protects the last active admin and blocks self-deactivation. No frontend code calls MFA, password recovery, or invitation functions. Role or active changes do not explicitly revoke existing sessions; a disabled or demoted user keeps a valid token until expiry.
- **Root cause:** Auth configuration is still development/default; session revocation was not added to account changes.
- **Business impact:** Anyone can attempt public signup; weak passwords are allowed; no MFA for admins; email links point to localhost; disabled or demoted users can retain access for up to one hour.
- **Recommended repair:** Owner updates Auth settings: disable public signup, raise password policy, enable leaked-password protection, set production site URL and redirect allowlist, set session timeout/single-session policy, enable MFA for admins. Add explicit session revocation on role/disable change in the approved staff-admin source. Do not change real accounts without approval.
- **Dependencies:** Owner dashboard action; P1-12 (reconcile deployed function before redeploy).
- **Test requirements:** Verify Auth config; test signup disabled; MFA enroll/verify; role change/session revoke; disabled account sign-in; password recovery link; last-admin protection; authenticated non-staff cannot read admin tables.

### P1-09 — Exact inventory counts and thresholds are publicly readable

- **Severity:** P1
- **Status:** OPEN — AUDITED / REPAIR PROPOSED
- **Objects:** `public.inventory`, policy `inventory_public_read`, table grants for `anon`.
- **Evidence:** `anon` has SELECT on `inventory`. Policy `inventory_public_read` allows SELECT when the product status is `active` or `is_staff()`. `inventory` columns include `quantity` and `low_stock_threshold`. Production currently has 0 product rows and 0 inventory rows, so nothing is exposed today, but the policy and grant are live.
- **Root cause:** The complete inventory row was made public to support storefront availability.
- **Business impact:** Once products are added, anyone can read exact stock and low-stock thresholds. This leaks business data and can help abuse.
- **Recommended repair:** Revoke anon SELECT on `inventory`. Expose only safe availability information (for example in-stock / out-of-stock / low availability) through a restricted view or RPC. Keep exact counts and thresholds for Admin/Staff. Preserve storefront stock behavior.
- **Dependencies:** Migration approval; storefront data-source update.
- **Test requirements:** Anon cannot read exact counts or threshold; storefront still shows availability; admin/staff still read exact rows; low-stock UI still works.

### P1-10 — Delivery-zone migration is pending

- **Severity:** P1
- **Status:** OPEN / BLOCKED — waiting for approval
- **Files/objects:** `supabase/migrations/20261220090000_delivery_zone_management.sql`; production `delivery_zones`; production `order_quote`.
- **Evidence:** The migration is absent from production `schema_migrations`. Production `delivery_zones` has only `id`, `fee`, `free_over`, `active`, `updated_at`. The four rows match expected fees and thresholds. The pending SQL adds `name_en`, `name_ar`, `eta_en`, `eta_ar`, `sort_order`, backfills the four rows, adds a guard trigger for the last active zone, changes delivery-zone policies, removes client DELETE/TRUNCATE privileges, and hardens `order_quote` to reject missing/unknown/inactive zones. Current production `order_quote` allows delivery with a null/`pickup` zone to return fee 0.
- **Root cause:** The migration was prepared but never applied.
- **Business impact:** Delivery-zone admin panel and new fields cannot work yet; the quote hole remains until the migration is applied.
- **Recommended repair:** Review the SQL, take a backup, test on an isolated target, then apply through the approved migration process. Prepare rollback/recovery instructions. Do not apply without explicit approval.
- **Dependencies:** P1-14 (backup), P1-06/P1-07 decisions, staging test.
- **Test requirements:** Dry-run on isolated branch; verify columns and backfill; verify 4 rows and fees; verify guard trigger; verify admin/staff/anon policies; verify no anon delete/truncate; quote negative tests for missing, unknown, inactive zone; pickup still works.

### P1-11 — Supabase branch reports MIGRATIONS_FAILED

- **Severity:** P1
- **Status:** OPEN — AUDITED; failure reason NOT VERIFIED
- **Objects:** Supabase preview branch named `main` under project `cwpiebaodpgyixpgxxpg`.
- **Evidence:** `GET /branches` returns one branch with `status: MIGRATIONS_FAILED`, id `0b375b67-c28e-4693-8b90-35bb04505302`, updated 2026-12-14. The endpoint did not return failure logs or the failing migration name.
- **Root cause:** Not verified.
- **Business impact:** Branch-based preview/test workflow is unreliable and cannot be used as a safe migration target until fixed.
- **Recommended repair:** Investigate branch logs and migration dependencies in the Supabase dashboard. Do not reset, delete, rebase, or merge the branch without approval.
- **Dependencies:** P1-10, P1-12.
- **Test requirements:** Confirm branch status after owner action; record failing migration and root cause in a follow-up report.

### P1-12 — Edge Function deployment drift

- **Severity:** P1
- **Status:** OPEN — AUDITED / REPAIR PROPOSED
- **Files/functions:** `supabase/functions/staff-admin/index.ts`, `supabase/functions/newsletter-send/index.ts`, `supabase/functions/paw-nest-intake/index.ts`.
- **Evidence:** Deployed functions are `staff-admin` v2 and `newsletter-send` v3, both with `verify_jwt=true`. Local `paw-nest-intake` is not deployed (404). Deployed `source_sha256` differs from local file SHA256 for both deployed functions. The deployed `staff-admin` body contains a pagination loop and comment “Reads every auth user, not just the first page”; local source reads only page 1 with `perPage: 200`. Deployed `newsletter-send` body also differs from local source. Both deployed functions appear to include the active/last-admin protections.
- **Root cause:** Functions were changed/deployed outside the repository, or repository source was not updated after deployment.
- **Business impact:** Repository does not represent deployed code. A normal redeploy from local source could remove user pagination or other deployed behavior.
- **Recommended repair:** Download deployed source through an approved dashboard/CLI path, diff it against local source, reconcile repository source after review, then redeploy only after explicit approval. Do not redeploy during Phase A.
- **Dependencies:** P1-08.
- **Test requirements:** Diff review; user pagination test over more than 200 users in isolated project; active/inactive validation; admin authorization; last-active-admin protection; account disable behavior; newsletter campaign claim/delivery tests.

### P1-13 — GitHub protection and CI are not verified

- **Severity:** P1
- **Status:** NOT VERIFIED / OPEN
- **Files/settings:** GitHub repository settings; `.github`; `.gitignore`; branches.
- **Evidence:** Repository is public, default branch `main`, `allow_forking=true`. No `.github` workflow files exist, so no CI checks were found. The branch-protection API returned HTTP 401 without authentication, so protection and required checks are NOT VERIFIED. Remote has 7 branches, including `old-main`, several feature branches, and `fix/pawnest-supabase-sync`. Secret scan found no high-entropy tokens in current tree or Git history; `.env.local` was never tracked; `.env.example` is empty placeholders. `.dev.log` is tracked and contains a local network IP.
- **Root cause:** Repository governance was not configured in the repo; some checks require owner authentication.
- **Business impact:** No automated CI gate; unverified branch protection; stale branches can confuse deployment.
- **Recommended repair:** Owner configures branch protection, required status checks, and secret scanning. Add a CI workflow after approval. Archive/delete old branches only with approval. Untrack `.dev.log`.
- **Dependencies:** Owner GitHub action.
- **Test requirements:** Verify protection and required checks through GitHub UI; run CI on a pull request; confirm no secrets in history.

### P1-14 — Backup and recovery are not proven

- **Severity:** P1
- **Status:** OPEN — AUDITED / REPAIR PROPOSED
- **Objects:** Supabase project `cwpiebaodpgyixpgxxpg` backup configuration; storage backup; external backup documentation.
- **Evidence:** `GET /database/backups` returned `backups: []`, `pitr_enabled: false`, `walg_enabled: true`, `physical_backup_data: {}`. The PITR endpoint returned 404. No independent backup or restore-drill evidence exists in the repository.
- **Root cause:** Backup/PITR is not enabled or not exposed; no independent backup plan was documented.
- **Business impact:** No verified restore point. A failed migration or data loss could be unrecoverable. This blocks safe repair work.
- **Recommended repair:** Confirm backup retention with Supabase plan, enable PITR if approved (explain cost), add an independent database dump/storage backup strategy outside one cloud account, document database and storage recovery procedures and owner access recovery, and run a restore drill on an isolated approved target.
- **Dependencies:** Owner decision/billing; before any migration repair/apply.
- **Test requirements:** Restore drill into isolated project; prove database and storage recovery; record RPO/RTO; verify backup access by a second authorized owner path.

---

## 6. P2 and P3 Findings

### P2-01 — Product save is not atomic

- **Severity:** P2
- **Status:** OPEN — AUDITED / REPAIR PROPOSED
- **Files/functions:** `src/lib/productAdmin.ts` (`saveProduct`), `src/components/admin/ProductManager.tsx`.
- **Evidence:** `saveProduct()` updates/inserts `products`, then deletes all `product_categories` rows, then inserts the new category link. There is no transaction or RPC. An inventory-mode change through `set_product_inventory_mode` can also succeed before the later product update fails. A status unpublish can be written before the mode change fails.
- **Root cause:** Multi-step client-side writes without one database transaction.
- **Business impact:** Failed category insertion can leave a product with no category; failed save can leave unpublished or mode-changed state; product and category data can diverge.
- **Recommended repair:** Add one transactional database function/RPC for product + category + inventory-mode save, with authorization and validation. Update the admin UI to call it. Keep legacy-compatible fields.
- **Dependencies:** Migration approval; P2-02 can use the same transactional pattern.
- **Test requirements:** Simulated failure at each step; verify product, category link, status, and inventory mode roll back together; permission tests; concurrent admin save test.

### P2-02 — Primary image change is not atomic

- **Severity:** P2
- **Status:** OPEN — AUDITED / REPAIR PROPOSED
- **Files/functions:** `src/lib/productAdmin.ts` (`setPrimaryImage`).
- **Evidence:** `setPrimaryImage()` sends one update that clears `is_primary` on all images, then a second update that sets `is_primary=true` on the target. If the second update fails, the product has no primary image.
- **Root cause:** Two separate PostgREST updates without a transaction.
- **Business impact:** Storefront and admin can show no primary image after a partial failure.
- **Recommended repair:** Use one transactional RPC/statement that swaps the primary marker atomically and checks product ownership.
- **Dependencies:** Migration approval.
- **Test requirements:** Force second step failure; verify old primary remains or new primary is set, never zero primary; verify cross-product image is rejected.

### P2-03 — Admin variant options are limited to Small/Medium/Large

- **Severity:** P2
- **Status:** OPEN — AUDITED / REPAIR PROPOSED
- **Files/functions:** `src/lib/productAdmin.ts` (`ensureSizeOption`, `addSizeVariant`), `src/components/admin/ProductManager.tsx` (lines around 924-926), DB `product_options` / `product_option_values` / `catalog_resolve_line`.
- **Evidence:** Admin UI lists only Small, Medium, and Large. `ensureSizeOption()` always creates the single `size` option. The database model is generic and `catalog_resolve_line()` supports arbitrary option keys and values.
- **Root cause:** UI was built for the bird-size use case only.
- **Business impact:** Admin cannot manage generic options such as colour, package size, or other product attributes even though the database supports them. Existing products are not broken.
- **Recommended repair:** Review requirements, then add a generic option editor or explicitly document and enforce the size-only limitation. Preserve existing product compatibility and price rules.
- **Dependencies:** Admin UI work; catalog tests.
- **Test requirements:** Existing size products unchanged; custom option create/edit/deactivate in isolated environment; price resolution; variant combination guard.

### P2-04 — SEO files still use placeholder domain

- **Severity:** P2
- **Status:** OPEN — AUDITED / REPAIR PROPOSED
- **Files:** `sitemap.config.ts`, `public/robots.txt`, `public/sitemap.xml`.
- **Evidence:** `sitemap.config.ts` defaults to `https://pawnest.example`; `public/robots.txt` has `Sitemap: https://pawnest.example/sitemap.xml`; `public/sitemap.xml` has placeholder URLs. No actual production domain is verified.
- **Root cause:** `VITE_SITE_URL` was not set for production build.
- **Business impact:** Search engines receive an invalid sitemap/robots domain; canonical and social URLs may be wrong.
- **Recommended repair:** Confirm the real production domain with the owner. Set `VITE_SITE_URL`, regenerate sitemap, update robots, verify canonical/structured/social metadata. Do not invent a domain.
- **Dependencies:** Owner domain confirmation.
- **Test requirements:** Build output contains the real domain only; sitemap URLs resolve; robots points to real sitemap; metadata/canonical check on key pages.

### P2-05 — Admin operations gaps: restock UI and cancellation notification

- **Severity:** P2
- **Status:** OPEN — AUDITED / REPAIR PROPOSED
- **Files/functions:** `restock_returned_item` (live DB, admin-only), `src/pages/Admin.tsx`, `src/components/admin/Desk.tsx`, `src/components/admin/ActivityLogPanel.tsx`.
- **Evidence:** The secure admin-only `restock_returned_item()` RPC exists in production, but no file under `src/` calls `restock_returned_item`; there is no UI to restock a returned delivered item. Activity logging and role checks exist. No cancellation notification path was found.
- **Root cause:** Backend workflow was implemented before the admin UI.
- **Business impact:** Staff cannot perform the required authorized return/restock workflow from the admin screen. Cancellation communication depends on manual WhatsApp work.
- **Recommended repair:** Add an admin return/restock panel that lists delivered order lines, remaining quantities, reason input, and calls the RPC. Add a cancellation notification prompt/flow if required by operations. Keep operational error messages clear.
- **Dependencies:** P1-04, P1-05.
- **Test requirements:** Restock UI with partial/full return, non-delivered rejection, non-admin rejection, duplicate restock rejection; cancellation notification test; permission boundaries.

### P2-06 — Two applied migrations are missing from the local repository

- **Severity:** P2
- **Status:** OPEN — AUDITED / REPAIR PROPOSED (not restored)
- **Files:** `supabase/migrations/20261218090000_security_stability_hardening.sql`, `supabase/migrations/20261218091000_promo_public_column_grants.sql`.
- **Evidence:** Production history contains versions `20261218090000` and `20261218091000`. Local `supabase/migrations/` does not contain those two files. Earlier recovery from Git objects verified blob SHA-1 and SHA256 for both. They were not restored in Phase A.
- **Root cause:** Local files were removed or never kept while production history advanced.
- **Business impact:** Repository cannot reproduce production schema; future migration tooling can misjudge history.
- **Recommended repair:** After approval, restore the verified files from the Git object database, confirm hashes, and reconcile migration history without applying or repairing anything yet.
- **Dependencies:** Owner approval.
- **Test requirements:** Compare restored file hashes to verified hashes; dry-run migration listing against production history; confirm no duplicate versions.

### P3-01 — Review verified-purchase flag can be spoofed by reference

- **Severity:** P3
- **Status:** OPEN — AUDITED / REPAIR PROPOSED
- **Files/functions:** live `public.submit_product_review`, `product_reviews`.
- **Evidence:** `submit_product_review` marks `verified_purchase=true` when the supplied `p_order_reference` exists on an order with status confirmed/packed/shipped/delivered. It does not require the phone number or edit token. References use a predictable format. The function is anon-executable and has no visible rate limit.
- **Root cause:** Verification relies on a guessable reference only.
- **Business impact:** A visitor can attempt to obtain a “verified purchase” badge without owning the order; review spam burden.
- **Recommended repair:** Tie verification to a stronger proof (order phone + edit token/hash, or a moderation check) and add rate limiting. Keep review submission public if required.
- **Dependencies:** P1-02.
- **Test requirements:** Reference-only attempt does not verify; valid proof verifies; rate limit; admin moderation still works.

### P3-02 — Tracked developer log file

- **Severity:** P3
- **Status:** OPEN — AUDITED / REPAIR PROPOSED
- **Files:** `.dev.log`.
- **Evidence:** `.dev.log` is tracked in Git and contains Vite dev server output with a private LAN address. It contains no secret or key.
- **Root cause:** Local development log was committed.
- **Business impact:** Minor information exposure and repository noise.
- **Recommended repair:** Untrack the file and add it to `.gitignore` after approval.
- **Dependencies:** None.
- **Test requirements:** Confirm file is no longer tracked; `git status` ignores future logs.

---

## 7. Phase H — Production Data Readiness

### H-01 — Production catalog and launch data are empty

- **Severity:** P0
- **Status:** OPEN — AUDITED / REPAIR PROPOSED
- **Evidence:** Live SQL counts: `products=0`, `categories=0`, `product_variants=0`, `product_prices=0`, `inventory=0`, `stock_movements=0`, `promo_codes=0`, `promo_redemptions=0`, `store_settings=0`. `storefront_config` has one row with empty `config_json`. Only `delivery_zones` (4 rows) and one `newsletter_signups` row exist in business data.
- **Root cause:** No production catalog or launch data was loaded.
- **Business impact:** The storefront runs on static fallback content. A real customer order cannot succeed because `guard_order_promo` resolves products and inventory against empty tables. Launch is blocked.
- **Recommended repair:** Prepare and execute a controlled launch checklist only after the owner supplies approved data: categories, products, variants/options, initial inventory, images, delivery zones, store settings, WhatsApp contact, and Admin/Staff accounts. Do not invent product data or insert records without authorization.
- **Dependencies:** P0/P1 code and migration fixes; delivery migration; backup.
- **Test requirements:** Controlled data load in an approved sequence; verify product/category/variant/price/inventory counts; verify storefront renders live data; test guest pickup and delivery orders end-to-end without real customer data; verify stock deduction/release/restock.

### H-02 — Launch checklist gaps

- **Severity:** P1
- **Status:** OPEN — checklist prepared, no data inserted
- **Checklist:** categories; products; variants/options; preferences/regular prices; inventory rows and low-stock thresholds; product images and primary image; delivery zones and ETAs; store settings; WhatsApp business number; Admin/Staff accounts and roles.
- **Evidence:** `delivery_zones` 4 active rows exist with expected fees. `store_settings` is empty, so storefront uses `DEFAULT_STORE_SETTINGS`. Only 1 admin account exists and 0 staff accounts.
- **Recommended repair:** Fill each checklist item only with owner-approved production data; verify each item in live read-only queries and storefront checks, then run the business-flow validation list from Phase I.
- **Dependencies:** H-01, P0/P1 fixes.
- **Test requirements:** Data integrity checks, RLS reads, admin UI, mobile/Arabic RTL, business-flow suite.

---

## 8. Deployment Drift and Migration Reconciliation

| Drift item | Repository | Production | Status |
|---|---|---|---|
| Migrations `20261201090000`–`20261217091000` | Present | Present in `schema_migrations` | Matched |
| `20261218090000_security_stability_hardening` | Missing locally; Git blob verified earlier | Applied in production history | Drift — see P2-06 |
| `20261218091000_promo_public_column_grants` | Missing locally; Git blob verified earlier | Applied in production history | Drift — see P2-06 |
| `20261220090000_delivery_zone_management` | Present, pending | Not in history; old `delivery_zones` columns | Pending — see P1-10 |
| `staff-admin` function | Local source reads first 200 users only | Deployed v2 contains pagination loop over all users; SHA differs | Drift — see P1-12 |
| `newsletter-send` function | Local source | Deployed v3 SHA differs | Drift — see P1-12 |
| `paw-nest-intake` function | Local source exists | Not deployed (404) | Drift — see P1-12 |
| Supabase branch `main` | — | Status `MIGRATIONS_FAILED` | See P1-11 |
| `order_events` | No local code/migration reference | Table does not exist | Evidence correction (not a defect) |
| Product brand implementation | Local source includes brand only when provided | `products.brand` column nullable | Matches intent; no live product rows to test |

### 8.1 Verified positive controls

These live controls are real and should be preserved during repairs:

- RLS is enabled on all 43 public tables.
- `order_drafts_guard_promo` recomputes prices/subtotal/delivery fee/total server-side, validates stock and zones, and requires a matching promo redemption before applying a discount.
- `order_drafts_protect_snapshot` blocks edits to items, fulfilment, prices, promo values, and totals after insert.
- `order_drafts_guard_status` enforces the allowed order status graph.
- `order_drafts_stock_lifecycle` calls idempotent stock fulfillment/release; `fulfill_order_stock` locks order and inventory rows.
- `restock_returned_item` is admin-only, requires a delivered order and a reason, and prevents double restock.
- `stock_movements` is immutable.
- Admin stock RPCs check `is_admin()` server-side.
- Storage admin writes check `is_admin()`; public read is limited to `catalog-images`.
- `promo_codes_public` is `security_invoker=true` and `anon` SELECT is column-limited to 16 public columns.
- `staff-admin` verifies the caller's access token and requires `app_metadata.role='admin'`; it protects the last active admin.
- Secret-like token scan found no committed production keys; `.env.local` is ignored.

---

## 9. Unverified Items

| Item | Why not verified | Required next step |
|---|---|---|
| P1-05 live inventory concurrency | No writes allowed in Phase A; production inventory empty | Isolated test project with simultaneous confirm/cancel/return tests |
| P1-11 branch failure reason | Branch endpoint did not expose logs | Owner/dashboard log review |
| P1-13 branch protection and secret scanning | GitHub API returned 401 without authentication | Owner GitHub settings review |
| Live Admin/Staff session behavior | No production account/session used | Isolated test account and environment after approval |
| Production build / typecheck | No source change in Phase A | Run after first approved repair |
| Browser console/network errors | No browser session run in Phase A | Run after approved UI repairs |
| Mobile and Arabic RTL behavior | No visual browser pass in Phase A | Browser pass after approved repairs |
| Restore drill | No backup/PITR enabled or approved | Isolated restore test |
| Production domain for SEO | Not provided | Owner confirmation |
| Whether the deployed `newsletter-send` and `staff-admin` match any Git commit | Deployed body is an ESZIP bundle; diff was string/feature-level and SHA-level only | Download/decompile through approved path and review |

---

## 10. Dependency-Based Repair Plan

No repair starts until the owner gives explicit approval. Each batch needs approval, a backup point, targeted tests, and a read-only verification pass before the next batch.

### Batch 0 — Safety prerequisites (before any write)

1. **P1-14 Backup/recovery:** enable/confirm backups and PITR, document independent backup and restore procedure, run a restore drill on an isolated target.
2. **P1-13 GitHub protection/CI:** owner verifies branch protection, adds CI, and approves stale branch handling.
3. **P1-11 Branch investigation:** read-only log review; do not reset/delete/rebase/merge.

### Batch 1 — P0 checkout and order repairs (approval gate 1)

Order of work:

1. **P0-03 WhatsApp handoff after DB acknowledgement** — establish awaited, idempotent server save and explicit draft/cloud/WhatsApp states.
2. **P0-02 Admin server-confirmed updates** — removes optimistic status/payment display; depends on the same sync boundary as P0-03.
3. **P0-01 Pickup and delivery mandatory server quote** — depends on P1-10 quote hardening for full server-side zone validation.
4. **P1-01 Promo reservation fail-closed** — depends on P0-01 quote and P0-03 handoff; treat null/error as blocking.

Tests required before moving on: unit regression for every P0 path, failure-injection tests, reference/UUID duplicate tests, pickup/delivery quote tests, promo null/refusal tests, and an isolated DB test where writes are approved.

### Batch 2 — P1 order security and payment (approval gate 2)

1. **P1-02 edit token migration + client update** — depends on Batch 1 quote/handoff shape.
2. **P1-03 server validation and rate limiting** — can share the same migration boundary as P1-02.
3. **P1-04 payment audit table/trigger/RLS** — depends on P0-02 and migration approval.
4. **P1-05 isolated concurrency suite** — run against an isolated project after schema changes; do not create real production orders.

### Batch 3 — P1 Supabase security (approval gate 3)

1. **P1-06 revoke excess table/default privileges** — after backup; prepare exact grant matrix; keep guest RPC dependencies.
2. **P1-07 security definer allowlist/review** — remove obsolete duplicates only after dependency check.
3. **P1-09 remove public exact inventory exposure** — update storefront availability path in the same batch.

Tests required: post-repair privilege matrix, RLS regression, anon/staff/admin role tests, guest checkout + promo + quote + inventory availability.

### Batch 4 — Auth, edge drift, migration apply (approval gate 4)

1. **P1-08 Auth/session configuration** — owner dashboard action; add session revocation to staff-admin after source reconciliation.
2. **P1-12 reconcile deployed Edge Functions with repository** — diff first; redeploy only after approval.
3. **P1-10 apply delivery-zone migration** — only after Batch 0 backup and isolated dry-run; verify backfill, policies, guard trigger, and `order_quote` negative tests.
4. **P2-06 restore two verified migration files** — after approval, without applying/repairing anything.

### Batch 5 — P2 repairs (approval gate 5)

1. **P2-01 transactional product save**.
2. **P2-02 atomic primary image swap**.
3. **P2-03 generic variant options review**.
4. **P2-04 real production domain in SEO files**.
5. **P2-05 restock UI and cancellation notification**.
6. **P3-01 review verification hardening**; **P3-02 untrack `.dev.log`**.

### Batch 6 — Production data readiness and final verification (approval gate 6)

1. **H-01/H-02:** load owner-approved launch data in the agreed order; no invented products or data.
2. Run full Phase I validation: targeted tests, regression, full suite, production build, TypeScript, lint if configured, browser console/network review, DB constraints, RLS/grants, admin/staff boundaries, mobile/Arabic RTL.
3. Validate business flows on isolated/test data: guest checkout, pickup, delivery, server quote, promo reservation, order persistence, WhatsApp handoff, duplicate protection, admin confirm, staff status, payment change, cancellation, stock deduction/release, returned restock.
4. Produce `PAWNEST_FINAL_PRODUCTION_READINESS_REPORT.md` with a GO / CONDITIONAL GO / NO-GO verdict based on evidence.

### Critical dependency chain

`P1-14 backup` → `P0-03/P0-02/P0-01/P1-01 code repairs` → `P1-02/P1-03/P1-04 migrations` → `P1-06/P1-07/P1-09 grants and policies` → `P1-10 delivery migration` → `P1-08/P1-12 auth and edge reconciliation` → `P2 repairs` → `H-01 data load` → `final verification`.

No migration is applied before backup and approval. No database ACL is changed without a reviewed migration. No real customer order, account, or production data is created during testing.

---

## 11. Findings Checklist

Legend: `[x]` done for Phase A; `[ ]` not done or not permitted yet. A finding cannot move to FIXED without code/database evidence.

| ID | Severity | Status | Checklist state |
|---|---|---|---|
| P0-01 | P0 | OPEN | [x] OPEN [x] AUDITED [x] REPAIR PROPOSED [ ] APPROVED [ ] FIXED [ ] TESTED [ ] VERIFIED |
| P0-02 | P0 | OPEN | [x] OPEN [x] AUDITED [x] REPAIR PROPOSED [ ] APPROVED [ ] FIXED [ ] TESTED [ ] VERIFIED |
| P0-03 | P0 | OPEN | [x] OPEN [x] AUDITED [x] REPAIR PROPOSED [ ] APPROVED [ ] FIXED [ ] TESTED [ ] VERIFIED |
| P1-01 | P1 | OPEN | [x] OPEN [x] AUDITED [x] REPAIR PROPOSED [ ] APPROVED [ ] FIXED [ ] TESTED [ ] VERIFIED |
| P1-02 | P1 | OPEN | [x] OPEN [x] AUDITED [x] REPAIR PROPOSED [ ] APPROVED [ ] FIXED [ ] TESTED [ ] VERIFIED |
| P1-03 | P1 | OPEN | [x] OPEN [x] AUDITED [x] REPAIR PROPOSED [ ] APPROVED [ ] FIXED [ ] TESTED [ ] VERIFIED |
| P1-04 | P1 | OPEN | [x] OPEN [x] AUDITED [x] REPAIR PROPOSED [ ] APPROVED [ ] FIXED [ ] TESTED [ ] VERIFIED |
| P1-05 | P1 | NOT VERIFIED | [x] OPEN [x] AUDITED [x] REPAIR PROPOSED [ ] APPROVED [ ] FIXED [ ] TESTED [ ] VERIFIED |
| P1-06 | P1 | OPEN | [x] OPEN [x] AUDITED [x] REPAIR PROPOSED [ ] APPROVED [ ] FIXED [ ] TESTED [ ] VERIFIED |
| P1-07 | P1 | OPEN | [x] OPEN [x] AUDITED [x] REPAIR PROPOSED [ ] APPROVED [ ] FIXED [ ] TESTED [ ] VERIFIED |
| P1-08 | P1 | OPEN | [x] OPEN [x] AUDITED [x] REPAIR PROPOSED [ ] APPROVED [ ] FIXED [ ] TESTED [ ] VERIFIED |
| P1-09 | P1 | OPEN | [x] OPEN [x] AUDITED [x] REPAIR PROPOSED [ ] APPROVED [ ] FIXED [ ] TESTED [ ] VERIFIED |
| P1-10 | P1 | OPEN / BLOCKED | [x] OPEN [x] AUDITED [x] REPAIR PROPOSED [ ] APPROVED [ ] FIXED [ ] TESTED [ ] VERIFIED |
| P1-11 | P1 | OPEN / NOT VERIFIED | [x] OPEN [x] AUDITED [x] REPAIR PROPOSED [ ] APPROVED [ ] FIXED [ ] TESTED [ ] VERIFIED |
| P1-12 | P1 | OPEN | [x] OPEN [x] AUDITED [x] REPAIR PROPOSED [ ] APPROVED [ ] FIXED [ ] TESTED [ ] VERIFIED |
| P1-13 | P1 | NOT VERIFIED / OPEN | [x] OPEN [x] AUDITED [x] REPAIR PROPOSED [ ] APPROVED [ ] FIXED [ ] TESTED [ ] VERIFIED |
| P1-14 | P1 | OPEN | [x] OPEN [x] AUDITED [x] REPAIR PROPOSED [ ] APPROVED [ ] FIXED [ ] TESTED [ ] VERIFIED |
| P2-01 | P2 | OPEN | [x] OPEN [x] AUDITED [x] REPAIR PROPOSED [ ] APPROVED [ ] FIXED [ ] TESTED [ ] VERIFIED |
| P2-02 | P2 | OPEN | [x] OPEN [x] AUDITED [x] REPAIR PROPOSED [ ] APPROVED [ ] FIXED [ ] TESTED [ ] VERIFIED |
| P2-03 | P2 | OPEN | [x] OPEN [x] AUDITED [x] REPAIR PROPOSED [ ] APPROVED [ ] FIXED [ ] TESTED [ ] VERIFIED |
| P2-04 | P2 | OPEN | [x] OPEN [x] AUDITED [x] REPAIR PROPOSED [ ] APPROVED [ ] FIXED [ ] TESTED [ ] VERIFIED |
| P2-05 | P2 | OPEN | [x] OPEN [x] AUDITED [x] REPAIR PROPOSED [ ] APPROVED [ ] FIXED [ ] TESTED [ ] VERIFIED |
| P2-06 | P2 | OPEN | [x] OPEN [x] AUDITED [x] REPAIR PROPOSED [ ] APPROVED [ ] FIXED [ ] TESTED [ ] VERIFIED |
| P3-01 | P3 | OPEN | [x] OPEN [x] AUDITED [x] REPAIR PROPOSED [ ] APPROVED [ ] FIXED [ ] TESTED [ ] VERIFIED |
| P3-02 | P3 | OPEN | [x] OPEN [x] AUDITED [x] REPAIR PROPOSED [ ] APPROVED [ ] FIXED [ ] TESTED [ ] VERIFIED |
| H-01 | P0 | OPEN | [x] OPEN [x] AUDITED [x] REPAIR PROPOSED [ ] APPROVED [ ] FIXED [ ] TESTED [ ] VERIFIED |
| H-02 | P1 | OPEN | [x] OPEN [x] AUDITED [x] CHECKLIST PREPARED [ ] APPROVED [ ] FIXED [ ] TESTED [ ] VERIFIED |

### Status totals

- P0: 4 (P0-01, P0-02, P0-03, H-01) — all OPEN.
- P1: 14 — all OPEN or NOT VERIFIED.
- P2: 6 — all OPEN.
- P3: 2 — all OPEN.
- FIXED: 0. TESTED: 0. VERIFIED: 0.

---

## 12. What Requires Explicit Approval Before Any Action

Nothing below is authorized yet:

1. Any source-code edit or test addition.
2. Any migration file creation, restore, repair, apply, or `supabase db push`.
3. Any grant/revoke or RLS policy change.
4. Any Auth config change, account change, role change, or session action.
5. Any Edge Function source reconciliation or redeploy.
6. Any product, category, variant, inventory, image, promo, setting, or delivery data insert.
7. Any commit, push, merge, branch delete, or deploy.
8. Any real order, WhatsApp message, or customer-facing action.
9. Any backup/PITR purchase or billing change (cost must be explained first).

To start repair work, the owner must approve **Batch 1 (P0-01, P0-02, P0-03, P1-01)** or choose a different approved batch. Each migration batch needs its own explicit approval.

---

## 13. Phase A Summary (Simple Bangla)

**কী পরীক্ষা করেছি:** লোকাল Git রিপোজিটরি, সোর্স কোড, মাইগ্রেশন, টেস্ট, আর লাইভ Supabase প্রজেক্ট `cwpiebaodpgyixpgxxpg`-এর read-only ডেটা (migration history, tables, RLS, grants, functions, triggers, auth, storage, advisors, backups, branches, Edge Functions) পরীক্ষা করেছি। একটিও write বা পরিবর্তন করিনি।

**মূল সমস্যা:**

- P0-01: Pickup-এ server quote ছাড়াও checkout এগোয়; Delivery-এ বাধ্যতামূলক, কিন্তু Pickup-এ নয়।
- P0-02: Admin আগে local status দেখায়, পরে server sync করে; fail করলেও UI সফল দেখাতে পারে।
- P0-03: Supabase-এ order save নিশ্চিত হওয়ার আগেই WhatsApp খুলে যায়।
- H-01: Production catalog পুরোপুরি খালি (products, categories, variants, prices, inventory = 0)।
- P1-06: `anon` ও `authenticated` ২৯টি public table-এ `TRUNCATE` করতে পারে; RLS এটি আটকায় না।
- P1-08: Signup চালু, password minimum 6, MFA বাধ্যতামূলক নয়, site URL এখনো localhost।
- P1-10: Delivery-zone migration এখনো apply হয়নি।
- P1-12: Deployed Edge Function repo-র সোর্সের সাথে মিলছে না।
- P1-14: Backups খালি, PITR বন্ধ।

**কোথায় সমস্যা:** `Cart.tsx`, `Admin.tsx`, `orders.ts`, `cloud.ts`, `promoCodes.ts`, `submissions.ts`, `productAdmin.ts`, `ProductManager.tsx`, live `order_quote`, `update_order_details`, `order_drafts` policies, `inventory` policies, `delivery_zones`, Auth config, Edge Functions, GitHub settings, backup config।

**গুরুত্ব:** P0 এবং P1 সমস্যাগুলো launch blocker। তাই Phase A verdict: **NO-GO**।

**কীভাবে ঠিক করব:** ধাপে ধাপে — আগে backup/recovery, তারপর P0 checkout/order, তারপর P1 order security/payment, তারপর grants/RLS/security definer, তারপর delivery migration ও auth/Edge reconciliation, তারপর P2, শেষে owner-approved data load ও পূর্ণ regression test। কোনো ধাপ অনুমোদন ছাড়া শুরু হবে না।

**Tests যা চালাতে হবে:** প্রতিটি repair-এর targeted test, failure-injection test, duplicate submission, pickup/delivery quote, promo null/refusal, direct REST negative test, RLS/grant matrix, admin/staff permission, isolated inventory concurrency, browser console/network, mobile/Arabic RTL, production build ও typecheck।

**এখনো NOT VERIFIED:** P1-05 live concurrency; P1-11 branch failure log; P1-13 GitHub branch protection/secret scanning; live Admin/Staff session; production build/typecheck (Phase A-তে কোড বদলায়নি); browser visual/console check; restore drill; production SEO domain; deployed Edge Function-এর পূর্ণ source diff।

**Final Phase A status:** AUDITED; findings and repair plan ready; **no repairs approved or applied**.

