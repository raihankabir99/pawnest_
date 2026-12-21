# PAWNEST — BATCH 1B REPAIR REPORT (LOCAL IMPLEMENTATION ONLY)

- **Date:** 2026-12-21
- **Scope:** Local source code and isolated automated tests only.
- **Supabase project:** `cwpiebaodpgyixpgxxpg` — **no production database action was taken.**
- **Migration status:** `supabase/migrations/20261221090000_batch1b_reliability.sql` was created and reviewed locally only. It is **NOT applied**. Existing pending migration `20261220090000_delivery_zone_management.sql` is still pending.
- **Not done:** no production DB write, no migration apply, no Supabase schema/grant/RLS/function/account/order/promo change, no real order or promo reservation, no branch reset/modification, no commit/push/merge/deploy.

---

## Fixed (local code)

### 1. Bounded timeouts and separate outcomes (B1-V-01)
- `checkoutHandoff.mjs`: added `callWithTimeout` returning `ok` / `rejected` / `timeout`, plus `classifySaveResult` returning `ok` / `timeout` / `ambiguous` / `rejected`. A timeout is never treated as proof that the server did not commit.
- Added bounds: `QUOTE_TIMEOUT_MS`, `DETAIL_SYNC_TIMEOUT_MS`, `STAFF_UPDATE_TIMEOUT_MS`, `PROMO_RELEASE_TIMEOUT_MS`.
- `productDiscounts.ts` → `quoteOrder` now times out with a distinct `reason: 'timeout'` quote refusal.
- `submissions.ts` → `submitOrderDraft`, `reconcileOrderDraft`, `syncOrderDetails` use bounded calls; `syncOrderDetails` returns structured `ok` / `timeout` / `ambiguous` / `rejected` / `unavailable`.
- `cloud.ts` → `staff_order_apply` / `staff_order_create` calls use bounded timeout; timeout returns distinct `reason: 'timeout'`.
- `promoCodes.ts` → reserve/release/repoint use bounded calls; reserve timeout is marked `timedOut: true`.

### 2. Stable UUID, persisted attempt and reconcile before retry (B1-V-04)
- Handoff memo is written **before** the first network call (`orders.ts` `rememberHandoffReference` + Cart), storing the stable draft `databaseId`, reference and commercial snapshot hash.
- `orders.ts` adds `resolvePlannedReference()` and keeps the exact planned reference in `saveOrderDraft` (no silent local renumber).
- `syncOrderDraft` marks `save_pending` and, for an uncertain/pending attempt, calls read-only `order_draft_reconcile` by UUID + phone before any insert. A confirmed miss retries the **same UUID**. A reconcile timeout/unavailability blocks the retry.
- `order_draft_submit` RPC is the idempotent insert path keyed by `order_drafts.id`; an existing row is returned untouched as the authoritative saved row.
- On success the local order is replaced from the authoritative server row (`authoritativeOrderFromRow`).

### 3. Safe outbox (B1-V-02)
- `outbox.mjs`: `canAutoRetryKind` allows only `inquiry` and `follow_up`; `purgeLegacyOrderOutbox` removes legacy `order_draft` entries.
- `submissions.ts`: `enqueue` refuses `order_draft`; `deliver` never queues a guest order; `flushOutbox` and `initSubmissions` purge legacy queued `order_draft` entries.
- Guest order retries happen only through the explicit handoff path.

### 4. Promo TTL, atomic release/repoint and usage (B1-V-03 / V-06 / V-14)
- Migration adds `expires_at` (24 hours, server-owned) and `consumed_at` to `promo_redemptions`; adds `promo_cleanup_expired()`.
- `promo_reserve`: cleans expired rows, requires matching phone, refuses consumed rows (`reference_used`), refuses another phone on the same reference (`reference_in_use`), returns `expires_at`.
- `promo_release`: token-bound delete of an **unconsumed** row; the fixed `created_at > now() - interval '24 hours'` cutoff is removed.
- `promo_repoint`: atomic for old reference + token + unconsumed + unexpired.
- `promo_preview_core` counts active/consumed redemptions instead of stale `used_count`.
- New BEFORE INSERT trigger `order_drafts_a_promo_reservation` refuses missing/expired/consumed/mismatched promo reservations; new AFTER INSERT trigger consumes the reservation once.
- Client `releasePromo` is awaited with the **final failed reference + token**; it writes a `release_pending` marker that blocks new promo reservations and retries until release succeeds.
- Local redemption history moves only after a successful server repoint.
- Legacy promo draft with no local reservation returns the clear `promo_reservation_missing` failure instead of blocking forever.

### 5. Immutable snapshot, explicit new attempt and authoritative message (B1-V-05 / V-08)
- New `orderSnapshot.mjs`: `commercialSnapshot`, `commercialSnapshotHash`, `snapshotsMatch`, `authoritativeMismatch`, `messageInputFromAuthoritativeOrder`.
- Cart freezes the commercial snapshot hash per attempt. A changed bag/promo/fulfilment/zone does not reuse an earlier attempt; an uncertain old attempt is reconciled read-only first, then a new attempt gets a new UUID and reference.
- `saveThenHandoff` validates the saved authoritative totals/promo against the quote before building/opening WhatsApp. On mismatch it returns `stage: 'authoritative'`; WhatsApp stays closed and the authoritative total is shown.
- The WhatsApp message is built from the saved authoritative order (`messageInputFromAuthoritativeOrder`), not from local preview/quote values.
- `insertSupabase` no longer treats a duplicate non-reference `23505` as an unverified success; it returns `duplicate_unverified`.

### 6. Admin concurrency, version check, audit and stock safety (B1-V-09)
- Migration adds `order_drafts.version` with `bump_order_version` trigger, `payment_history` column, `order_events` append-only table (staff SELECT only, no write grants), and drops `order_drafts_staff_update` so direct staff UPDATE RLS is gone.
- `staff_order_apply` RPC: requires staff JWT, locks the order row (`for update`), replays by `(order_id, mutation_id)` without a second event/stock deduction, checks `expected_version`, returns `conflict` + current row for stale versions, enforces allowed status transitions, appends status history/payment history and one `order_events` row with actor from JWT.
- `staff_order_create` RPC is the idempotent staff-created order path (same UUID replay).
- Client `cloud.ts` calls these RPCs, maps `conflict` / `timeout` / `not_allowed` reasons, and keeps the legacy direct path only when the RPC is missing.
- Desk shows separate messages for `not_allowed`, `conflict`, `timeout`, and generic failure. Local status/payment still changes only after server acceptance.
- Existing stock deduction remains idempotent through `fulfill_order_stock` allocation check and row lock (source unchanged; live concurrency not tested here).

### 7. Reference attempts and legacy compatibility (B1-V-07)
- `draftSync.mjs` counts actual submits (`submitsMade`); with `MAX_REFERENCE_ATTEMPTS = 3` it now performs exactly 3 total submits (initial + two renumbers). Loose test assertion replaced with exact `3`.
- Timeout/ambiguous failure calls `onUncertain` and never renumbers, releases or invents a new UUID.

### 8. Tests (B1-V-15)
- Added `src/lib/batch1bReliability.test.mjs` (23 deterministic tests) covering timeouts/outcome split, timeout no-renumber/no-release, reconcile before retry, outbox purge/block, promo TTL/release/repoint/usage contracts, snapshot hash + authoritative mismatch + authoritative message, Admin conflict/timeout/no-local-mutation, exact 3 reference attempts, legacy promo draft, blocked popup, submit/reconcile RPC contracts and readback audit fields.
- Updated `batch1Repairs.test.mjs` (timeout release policy, exact attempts, Cart handoff state/name) and `catalogAdmin.test.mjs` (authoritative message source).

---

## Migration design changes from the reviewed design

1. **Promo validity trigger:** instead of replacing the large `guard_order_promo` function, added a companion BEFORE INSERT trigger `order_drafts_a_promo_reservation` (sorts before `order_drafts_guard_promo`) plus `order_drafts_consume_promo` AFTER INSERT. This keeps existing price/promo recomputation and rejects missing/expired/consumed/mismatched reservations before discount stripping.
2. **Extra audit column:** added `order_drafts.payment_history` in addition to `order_events` payment audit rows, so the desk/local readback can keep payment history alongside status history.
3. **Staff create path:** added `staff_order_create(uuid, jsonb, uuid)` RPC for the idempotent staff-created order (not named separately in the reviewed summary).
4. **Cleanup helper:** added `promo_cleanup_expired()` and call it in `promo_reserve`; expired unconsumed rows do not count toward usage limits.
5. **Reservation lifetime:** kept 24 hours (`expires_at = now() + interval '24 hours'`) aligned with the client TTL constant.
6. **Legacy fallbacks:** when the new RPCs are missing (migration not applied), direct insert/update fallbacks remain only for compatibility; duplicate UUID in the legacy insert path is now a safe `duplicate_unverified` failure, and an uncertain retry without reconcile RPC is blocked instead of re-inserted.

---

## Tested (isolated only)

| Check | Result | Detail |
|---|---|---|
| Targeted tests | **PASS** | `node --test src/lib/batch1Repairs.test.mjs src/lib/batch1bReliability.test.mjs` → 44 tests, 44 pass, 0 fail |
| Full unit tests | **PASS (exit 0)** | `npm test` → **304 tests, 304 pass, 0 fail, 0 skipped** |
| Typecheck | **PASS (exit 0)** | `npm run typecheck` (`tsc --noEmit`) clean |
| Build | **PASS (exit 0)** | `npm run build` (`tsc --noEmit && vite build`), built in 9.59s; only existing chunk-size warnings (>500 kB). `public/sitemap.xml` was restored after the build. |

**Note:** these tests are pure/unit/source-contract tests. They do not contact Supabase. Passing them does not prove live RLS, triggers, RPC behavior, promo expiry, stock allocation or concurrency.

---

## Not verified

- Live Supabase behavior of the new migration: `order_draft_submit`, `order_draft_reconcile`, `staff_order_apply`, `staff_order_create`, `order_events` RLS, version trigger, `guard_order_promo_reservation`, consume trigger and stock-lifecycle interplay.
- Live concurrent staff updates (two confirmations, confirm + payment), mutation-id replay against real PostgreSQL, and stock deduction idempotency under real concurrency.
- Real promo TTL expiry/cleanup and `used_count` behavior over time, token-bound release/repoint against real rows, and consumed-row refusal.
- Real RLS check that direct staff UPDATE is denied after the migration (policy dropped; live grant path not exercised).
- Browser end-to-end checkout, refresh-after-timeout recovery, popup-blocked WhatsApp flow, mobile responsiveness and EN RTL / AR RTL visual behavior.
- Whether `20261220090000_delivery_zone_management.sql` has been applied later in production: still recorded as pending per Phase A; no live query was run. Live `order_quote` missing-zone enforcement remains unverified.
- GitHub branch protection / required checks / secret scanning (prior 401 blocker remains outside this task).

---

## Blocked

- **Production apply:** migration `20261221090000_batch1b_reliability.sql` is local-only and not applied; `20261220090000` is also pending. Production behavior stays on the old direct-insert/staff-update path until an approved migration window.
- **Isolated Supabase verification:** needs a separate test project and approval for DB writes/reservations; not done under the current authorization.
- **Commit/push/deploy:** not authorized and not done. All Batch 1 + Batch 1B work remains uncommitted in the working tree.

---

## Production approval required

Before any production action, require separate explicit approval for:
1. Review and apply `20261220090000_delivery_zone_management.sql` (if still pending) and then `20261221090000_batch1b_reliability.sql` in an approved window.
2. Run migration verification and concurrency/RLS/promo/stock tests in an **isolated** Supabase project.
3. Verify production environment variables and admin/staff roles after migration (staff UPDATE RLS policy dropped; staff writes must use the new RPCs).
4. Only after isolated verification and a passing re-verification, approve commit/deploy and then Batch 2.

---

## সহজ বাংলায় সারসংক্ষেপ

**কী বদলানো হয়েছে (Fixed):** Batch 1B-এর অনুমোদিত ডিজাইন অনুযায়ী লোকাল কোডে timeout, stable UUID ও reconcile-before-retry, নিরাপদ outbox, server-owned promo TTL/release/repoint, frozen snapshot ও authoritative WhatsApp message, Admin optimistic-version + audit RPC, migration ফাইল এবং নতুন ২৩টি regression test যোগ করা হয়েছে। পুরোনো ২১টি Batch 1 test-ও নতুন আচরণের সাথে হালনাগাদ করা হয়েছে।

**যা যাচাই করা গেছে (Tested):** `npm test` → ৩০৪টি টেস্ট, ৩০৪ pass, ০ fail (exit 0); targeted Batch 1+1B → ৪৪ pass, ০ fail; `npm run typecheck` → exit 0; `npm run build` → exit 0 (শুধু পুরোনো chunk-size warning)। বিল্ডের পর `public/sitemap.xml` আগের অবস্থায় ফেরানো হয়েছে।

**যা যাচাই করা যায়নি (Not verified):** live Supabase RPC/RLS/trigger/version/stock/promo TTL, concurrent staff update, mutation replay, browser checkout ও popup flow। ইউনিট টেস্ট live ডেটাবেস যাচাই করে না।

**কী আটকে আছে (Blocked):** নতুন migration `20261221090000_batch1b_reliability.sql` শুধু লোকালি তৈরি; apply করা হয়নি। `20261220090000` আগের মতোই pending। কোনো DB write, migration apply, branch reset, commit, push বা deploy করা হয়নি।

**Production approval required:** migration প্রয়োগের আগে আলাদা অনুমোদন লাগবে; আগে isolated Supabase project-এ migration, RLS, concurrency, promo expiry ও stock behavior যাচাই করে পুনরায় verification পাস করাতে হবে। তার আগে Batch 2 শুরু করা যাবে না।
