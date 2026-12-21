# PAWNEST — BATCH 1 POST-REPAIR VERIFICATION AUDIT

- **Date:** 2026-12-21
- **Repository:** `raihankabir99/pawnest_`
- **Branch:** `main` (local checkout, uncommitted working tree)
- **Supabase project:** `cwpiebaodpgyixpgxxpg`
- **Audit type:** Read-only post-repair verification of Batch 1 (P0-01, P0-02, P0-03, P1-01)
- **Source changes made during audit:** NONE. Only this new report file was created.
- **Database writes / real orders / real promo reserve or release / migrations / accounts / branches / deployments / commit / push:** NONE.

## 1. Verification commands

| Command | Result | Detail |
|---|---|---|
| `npm test` | **PASS (exit 0)** | 281 tests, 281 pass, 0 fail, 0 skipped. Batch 1 test file has 21 tests. |
| `npm run typecheck` | **PASS (exit 0)** | `tsc --noEmit` clean. |
| `npm run build` | **PASS (exit 0)** | `tsc --noEmit && vite build`; built in 9.53s. Vite only reported existing chunk-size warnings (>500 kB). |

`npm run build` rewrites `public/sitemap.xml` dates. The file was saved before the build and restored byte-for-byte afterwards, so the verification itself left the source tree unchanged.

`git status --short` after verification (before writing this report) contains only the pre-existing Batch 1 working-tree changes:

- Modified: `src/components/admin/Desk.tsx`, `src/lib/catalogAdmin.test.mjs`, `src/lib/catalogInventoryFixes.test.mjs`, `src/lib/deliveryZoneAdmin.test.mjs`, `src/lib/orderIdentity.test.mjs`, `src/lib/orders.ts`, `src/lib/promoCodes.ts`, `src/pages/Admin.tsx`, `src/pages/Cart.tsx`
- Untracked: `PAWNEST_PHASE_A_READ_ONLY_AUDIT.md`, `src/lib/batch1Repairs.test.mjs`, `src/lib/checkoutHandoff.mjs`, `src/lib/checkoutHandoff.d.mts`, `src/lib/draftSync.mjs`, `src/lib/draftSync.d.mts`, `src/lib/staffOrderActions.mjs`, `src/lib/staffOrderActions.d.mts`

**Path note:** The prompt names `src/pages/Desk.tsx`; no such file exists in this repository. The modified desk component is `src/components/admin/Desk.tsx`. It was reviewed in full for the Batch 1 changes.

## 2. Overall verdict

**BATCH 1 VERIFICATION VERDICT: FAIL — NOT READY FOR APPROVAL OR BATCH 2.**

The core Batch 1 directions are present in the code (mandatory quote gate, server-first Admin wiring, awaited draft save, fail-closed promo reservation), and all three build/test commands pass. However, the read-only verification found remaining functional gaps and race defects in the exact areas Batch 1 was meant to close:

- server quote and order-detail calls still have **no timeout** (P0-01 / P0-03 partial);
- the existing submission **outbox can create a ghost order in the background** after UI says the order was not sent (P0-03);
- promo release after a reference renumber uses the **stale reference**, is fire-and-forget, and server expiry does not match the client TTL (P1-01);
- retry after refresh loses the failed draft's remembered reference/UUID, and lost-response retries can make WhatsApp totals differ from the stored row (P0-03 / integrity);
- reference-attempt count is off by one and old local drafts with a promo can be permanently blocked on `reference_taken` (compatibility);
- concurrent staff updates have no optimistic guard or payment audit; live concurrency remains unverified.

Batch 2 should not begin until the P0/P1 findings below are fixed and re-verified, at minimum **B1-V-01 through B1-V-05**.

## 3. Files and call paths reviewed

| Area | Files read | Call path checked |
|---|---|---|
| Cart handoff | `src/pages/Cart.tsx` | `completeHandoff` → `revalidatePromo` → `quoteOrder` → `decideQuote` → `reservePromo` → `decidePromoReservation` → `saveOrderDraft`/`updateOrder` → `saveThenHandoff` → `syncOrderDraft`/`syncOrderDetails` → `recordRedemption` → `rememberHandoffReference` → `openWhatsAppWindow`; plus `retrySync` and failure paths |
| Handoff helpers | `src/lib/checkoutHandoff.mjs`, `src/lib/draftSync.mjs` | `withTimeout`, `decideQuote`, `decidePromoReservation`, `shouldReleasePromoOnSyncFailure`, `saveThenHandoff`, `syncDraftWithRetries` |
| Orders/storage | `src/lib/orders.ts`, `src/lib/orderSync.ts`, `src/lib/orderWorkflow.mjs` | `syncOrderDraft`, `saveOrderDraft`, `retryOrderSync`, `updateOrder`, `read/rememberHandoffReference`, preview functions, `nextReferenceAttempt`, `paymentPatch` |
| Submission boundary | `src/lib/submissions.ts` | `deliver`, `enqueue`, `flushOutbox`, `installOutboxFlush`, `insertSupabase` (including `23505` branches), `syncOrderDetails` |
| Promo client | `src/lib/promoCodes.ts` | `revalidatePromo`, `reservePromo`, `releasePromo`, `repointPromoReservation`, reservation TTL, `recordRedemption` |
| Pricing | `src/lib/productDiscounts.ts` | `quoteOrder` |
| Admin desk | `src/pages/Admin.tsx`, `src/components/admin/Desk.tsx`, `src/lib/staffOrderActions.mjs`, `src/lib/cloud.ts` | `saveOrderStatus`, `saveOrderPayment`, `confirmDraft` → `commitStaffOrderChange` → `syncOrderRecord` → local `updateOrderStatus`/`updateOrderPayment`/`confirmOrder`; `OrderCard.run` |
| Database source contract | `supabase/migrations/20261213090000_server_pricing_and_promo_security.sql`, `20261215091000_catalog_server_pricing_and_orders.sql`, `20261212150000_order_fulfilment_and_payment.sql`, `20261201090000_pawnest_schema.sql` | `promo_reserve`, `promo_release`, `promo_repoint`, `guard_order_promo`, `update_order_details`, `protect_order_snapshot`, `guard_order_status_transition`, `fulfill_order_stock`, `release_order_stock`, `handle_order_stock_lifecycle`, RLS insert policy, unique constraints |
| Tests | `src/lib/batch1Repairs.test.mjs`, `src/lib/orderWorkflow.test.mjs`, `src/lib/orderIdentity.test.mjs`, `src/lib/catalogInventoryFixes.test.mjs` | Reviewed assertions and coverage against the required test list |

## 4. Findings

### B1-V-01 — FAIL (P0 gap)
- **ID:** B1-V-01
- **Status:** **FAIL**
- **File and function:** `src/lib/productDiscounts.ts` → `quoteOrder` (line 258); `src/lib/submissions.ts` → `syncOrderDetails` (line 450); `src/lib/cloud.ts` → `syncOrderRecord` (line 432).
- **Evidence:** `quoteOrder` awaits `supabase.rpc('order_quote', ...)` directly and has no `withTimeout` or `AbortController`. `completeHandoff` awaits `quoteOrder` before `decideQuote`; if the request never settles, `handoffLock.current` stays `true`, no error is shown, and retry is impossible. `syncOrderDetails` (existing-order path) and `syncOrderRecord` (Admin path) also await Supabase with no timeout. Only draft saving (`syncDraftWithRetries`, `ORDER_SAVE_TIMEOUT_MS`) and promo RPCs (`PROMO_RPC_TIMEOUT_MS`) use `withTimeout`.
- **Risk:** Timed-out quotes do stop checkout only when the network eventually rejects; a hung request freezes checkout indefinitely. Same for Admin updates: `OrderCard` stays `busy` with controls disabled and no failure message. Requirement 3 (timed-out quotes stop checkout) and Admin failure handling are not fully met.
- **Required correction:** Wrap `quoteOrder`, `syncOrderDetails`, and `syncOrderRecord` in `withTimeout` with fail-closed results (`null`/`false`), ensure `handoffLock` is released and an error is shown, and add tests that a never-settling quote/update blocks handoff or staff change cleanly.

### B1-V-02 — FAIL (P0/P1)
- **ID:** B1-V-02
- **Status:** **FAIL**
- **File and function:** `src/lib/submissions.ts` → `deliver` (lines 392–411), `enqueue` (line 100), `flushOutbox` (line 111), `installOutboxFlush` (line 136), `initSubmissions` (line 487); `src/lib/orders.ts` → `syncOrderDraft`; `src/pages/Cart.tsx` → `completeHandoff`.
- **Evidence:** When a Supabase `order_draft` insert fails retryably, `deliver` calls `enqueue('order_draft', payload)` and `installOutboxFlush()`. The outbox is later flushed automatically on the browser `online` event and at app start (`initSubmissions`). The queued draft is inserted with `status: 'sent_whatsapp'` (from `payloadFor`). This can happen after `syncDraftWithRetries` timed out and `Cart` has already told the customer “Your order was not sent” and kept WhatsApp closed. If the draft also had a promo, the outbox retry inserts later without a fresh quote/ack; the promo reservation may have been released or expired in the meantime, so the server can strip the discount or the stored row can differ from what the customer saw.
- **Risk:** Ghost cloud orders with no customer WhatsApp handoff or acknowledgement; orphan rows after a refresh/retry; consumed promo uses attached to an invisible order; reporting/inventory desk sees orders the customer believes were never placed.
- **Required correction:** Do not auto-enqueue `order_draft` submissions for background retry. Retry an order only through the explicit handoff path (fresh quote + awaited DB ack + WhatsApp), or make outbox flush call the full gated handoff. Keep outbox for inquiries/follow-ups only if desired. Add a test proving a failed/timed-out draft save cannot be inserted later without an explicit retry.

### B1-V-03 — FAIL (P1)
- **ID:** B1-V-03
- **Status:** **FAIL**
- **File and function:** `src/pages/Cart.tsx` → `completeHandoff` (`releaseReference` assignment line 511; failure release line 647; catch release line 718); `src/lib/promoCodes.ts` → `releasePromo` (lines 392–408); `src/lib/draftSync.mjs` → `syncDraftWithRetries` (lines 70–106).
- **Evidence:** `releaseReference = plannedReference` is set before the draft is saved. If the database refuses that reference, `syncDraftWithRetries` renumbers the draft and calls `repointPromoReservation(old, new)`, so the active local reservation and server redemption now use the **new** reference. If the retry then fails definitely, `Cart` calls `void releasePromo(releaseReference)` with the **old** reference. `releasePromo` finds proof only when `active.reference === reference`; it therefore returns without calling `promo_release`. Additionally, both release calls are fire-and-forget (`void`): the UI unlocks immediately, so a user retry can call `reservePromo` while the release RPC is still in flight; a late `promo_release` can delete the redemption now owned by the retried order.
- **Risk:** Leaked `used_count` and orphaned redemptions after a definite failure; or a late release removes a live reservation, causing the order insert to lose its discount (stored total differs from WhatsApp message). Retry can therefore either keep a phantom promo use or lose a valid discount.
- **Required correction:** Track the **final** failed reference/token from `handoff.order` (including renumber) and use that for release. Await the release (with timeout) before clearing busy state/permitting retry, or hold a retry block until it resolves. Add tests for failure after renumber and release/retry ordering.

### B1-V-04 — FAIL (P0/P1)
- **ID:** B1-V-04
- **Status:** **FAIL**
- **File and function:** `src/pages/Cart.tsx` → `completeHandoff` (reference lookup lines 433–437; `rememberHandoffReference` line 702); `src/lib/orders.ts` → `readHandoffReference` / `rememberHandoffReference` (lines 388–403), `saveOrderDraft` (lines 197–215); `src/lib/orderSync.ts` (memory-only entries).
- **Evidence:** `saveOrderDraft` persists the local draft (with UUID and reference) before syncing, but `rememberHandoffReference(bagSignature, finalReference)` runs only after a successful handoff (line 702). `orderRef` and `orderSync` entries are React state/memory only. After a failed save and page refresh, `readHandoffReference(bagSignature)` returns nothing, so `existing` is `undefined`, `plannedReference` becomes the fresh `previewReference`, and a new draft gets a **new UUID and reference**. If the first insert actually reached the database but the response was lost, the retry creates a second cloud row.
- **Risk:** Duplicate cloud orders and duplicate references for the same bag after refresh; stock/promo reservations can attach to different rows; customer sees a new order number for the same bag.
- **Required correction:** Persist a pending handoff memo keyed by bag signature (or a stable cart key) when the local draft is created, before the network attempt, and reuse that draft's UUID/reference on reload/retry. On recovery, reconcile with the cloud row before inserting. Add tests for failed save → refresh → retry and lost response → refresh → retry.

### B1-V-05 — FAIL (P0/P1)
- **ID:** B1-V-05
- **Status:** **FAIL**
- **File and function:** `src/pages/Cart.tsx` → `completeHandoff` existing-order path (lines 433–437, 570–620); `src/lib/submissions.ts` → `insertSupabase` `23505` branch (lines 327–338), `syncOrderDetails` (lines 450–471); `supabase/migrations/20261215091000_catalog_server_pricing_and_orders.sql` → `guard_order_promo`, `protect_order_snapshot`, `update_order_details`.
- **Evidence:** On a lost response/timeout after insert, the local draft has no `remoteId`, but a retry with the same UUID can carry edited items/promo. Server `23505` on the primary key is treated as success (`insertSupabase` returns `ok: true` for any non-`reference_code` `23505`, lines 327–338), so WhatsApp can open with the **new** quote/totals while the stored row still has the immutable original items/totals. In the `existing.remoteId` path, `syncOrderDetails` only updates customer/detail fields; it never updates items, promo, or totals. If fulfilment is unchanged, `update_order_details` can return true while the local order and WhatsApp message use new bag/promo numbers that the database row does not have. The server triggers `protect_order_snapshot` and `guard_order_promo` keep the stored row immutable and recomputed at insert.
- **Risk:** Customer sends a WhatsApp message whose items/discount/total differ from the order stored for staff. Staff may confirm an order at a price the customer never saw, or refuse the message price. Promo code added/removed on an existing unpaid order can also diverge from the stored redemption.
- **Required correction:** Do not allow editing bag/fulfilment/promo on a retry of a possibly-saved draft; lock the draft content once submitted, or perform a server-side update RPC that explicitly handles items/promo with re-quote and returns authoritative totals. If the local draft changed after an ambiguous failure, force reconciliation/read-back before allowing retry. For existing orders, either block bag/promo/fulfilment edits or send them through a server-validated correction function; never build the WhatsApp message from a quote unless it matches the acknowledged stored row.

### B1-V-06 — FAIL (P1)
- **ID:** B1-V-06
- **Status:** **FAIL** (source contract); live expiry behavior **NOT VERIFIED**
- **File and function:** `supabase/migrations/20261213090000_server_pricing_and_promo_security.sql` → `promo_reserve` (lines 173–197), `promo_release` (lines 225–243), `promo_repoint` (lines 252–279); `src/lib/promoCodes.ts` → `RESERVATION_TTL_MS` (line 303), `readReservation` (lines 315–321), `releasePromo`, `repointPromoReservation`.
- **Evidence:** Local `readReservation` returns `null` after 24 hours. Server `promo_reserve` returns any existing redemption for the same `order_reference` with `already: true` and its old token regardless of age. Server `promo_release` deletes only rows where `created_at > now() - interval '24 hours'`; after that window the reservation cannot be released and `used_count` is never decremented. No server-side cleanup/expiry function was found in the repository migrations.
- **Risk:** Abandoned orders permanently consume promo `used_count` after 24h. A local retry after TTL loses the reservation proof, so `repointPromoReservation` fails and blocks reference renumber. Client and server disagree about when a reservation is still alive.
- **Required correction:** Define one server-owned reservation lifetime (`expires_at`), with expiry enforced consistently in `promo_reserve`, `promo_release`, and `promo_repoint`, plus a cleanup path for expired unpaid reservations; align the client TTL. Verify in an isolated Supabase test project.

### B1-V-07 — FAIL (P2, minor but real)
- **ID:** B1-V-07
- **Status:** **FAIL**
- **File and function:** `src/lib/draftSync.mjs` → `syncDraftWithRetries` (lines 71–96); `src/lib/orderWorkflow.mjs` → `MAX_REFERENCE_ATTEMPTS` / `nextReferenceAttempt` (lines 75, 115–135); `src/lib/batch1Repairs.test.mjs` → repeated-conflict test (lines 362–387).
- **Evidence:** Starting with `attempts = 0`, each refused submit passes `attemptsMade: attempts + 1`, and `nextReferenceAttempt` itself returns `attemptsMade + 1`. After the first refusal the loop sets `attempts = 2`; after the second refusal it passes `attemptsMade: 3`, which is `>= MAX_REFERENCE_ATTEMPTS` and stops. Starting from zero, only **two total inserts** (initial + one renumber) can run, not three. The test assertion `submits >= 2 && submits <= 3` accepts this.
- **Risk:** Under reference contention the draft fails one attempt earlier than intended; the wrong max is hidden by a loose test.
- **Required correction:** Count actual submit attempts consistently (increment once per failed submit) and assert the exact bounded count (3 total attempts). Add a test where the first two references conflict and the third succeeds.

### B1-V-08 — FAIL (P1, edge path)
- **ID:** B1-V-08
- **Status:** **FAIL**
- **File and function:** `src/pages/Cart.tsx` → `previewReference` (line 125), `plannedReference` (line 437), promo/reserve (lines 491–511), `saveOrderDraft` (lines 607–611); `src/lib/orders.ts` → `saveOrderDraft` (lines 197–215).
- **Evidence:** The quote uses `appliedPromo`, and `reservePromo` uses `plannedReference`. Then `saveOrderDraft({ reference: plannedReference, ... })` silently substitutes `nextOrderReference(existing)` when `existing` already contains that reference. There is no `repointPromoReservation` or re-quote in that local substitution path. `previewReference` is computed once at mount (`useMemo(..., [])`); if local orders change after mount (for example another tab creates an order with that reference, or the cached preview is already taken), the plan and saved draft diverge. `guard_order_promo` then finds no redemption under the new reference and strips the discount.
- **Risk:** Order stored without the discount while the WhatsApp message shows the discounted total; promo reservation sits on a different reference.
- **Required correction:** Resolve the reference atomically before quote and promo reservation (at handoff time), and make `saveOrderDraft` keep the exact planned reference or fail with a conflict for `syncDraftWithRetries` to renumber and repoint. Do not silently renumber after the promo has been reserved.

### B1-V-09 — FAIL (P1, concurrency / audit gap)
- **ID:** B1-V-09
- **Status:** **FAIL** (source design); live concurrency **NOT VERIFIED**
- **File and function:** `src/lib/cloud.ts` → `orderStaffColumns`, `syncOrderRecord` (lines 399–495); `src/pages/Admin.tsx` → status/payment/confirm handlers (lines 364–455); `supabase/migrations/20261212150000_order_fulfilment_and_payment.sql` → `guard_order_payment`; `20261215091000_catalog_server_pricing_and_orders.sql` → `fulfill_order_stock`, `handle_order_stock_lifecycle`.
- **Evidence:** Every staff change sends the entire staff column set (`status`, `payment_status`, `paid_at`, `paid_by`, `confirmed_at`, `confirmed_by`, `status_history`) computed from the card's snapshot. There is no version check or column-specific update/RPC. Two concurrent staff updates on stale card snapshots can overwrite each other (for example a confirmation and a payment update), and `status_history` is last-write-wins, losing the other event. Repeated “paid” saves also rewrite local `paidAt` (`paymentPatch`), and there is no payment-event audit table (Phase A P1-04 still open). Stock deduction is idempotent in source: `fulfill_order_stock` locks the order row and returns early if an allocation already exists, and the trigger only calls it on transition from `draft`/`sent_whatsapp` or an insert already confirmed. Payment updates do not trigger stock.
- **Risk:** Lost staff status/payment changes or overwritten status history during concurrent use; no payment audit trail. Retry of the same confirmation is protected by source-level allocation idempotency, but this has not been exercised against live PostgreSQL.
- **Required correction:** Move staff mutations to server RPCs that lock the row, update only the requested field, append status/payment events atomically, and enforce allowed transitions with an optimistic version or `updated_at` check. Add an immutable payment event table/audit. Run concurrency tests (two simultaneous confirms, confirm + payment) in an isolated project.

### B1-V-10 — NOT VERIFIED (residual risk)
- **ID:** B1-V-10
- **Status:** **NOT VERIFIED**
- **File and function:** `src/pages/Cart.tsx` → `completeHandoff` (`quoteOrder` then insert); `supabase/migrations/20261215091000_catalog_server_pricing_and_orders.sql` → `guard_order_promo`, `order_drafts_stock_lifecycle`; migration `20261220090000_delivery_zone_management` (not applied live).
- **Evidence:** Quote and insert are separate network calls. The insert trigger recomputes subtotal, discount, delivery fee, stock checks, and total from current server rows, but does not return those authoritative totals to the client. If catalog price, active zone fee, promo validity, or stock changes between quote and insert, the stored row can differ from the WhatsApp message built from the earlier quote. Phase A also recorded that the unapplied delivery-zone migration leaves live `order_quote` accepting a missing zone server-side (client blocks it today). RLS, trigger, stock-allocation idempotency, and concurrent confirmation behavior were inspected only in SQL source; no live database call or write was made under this audit's restrictions.
- **Risk:** Totals in WhatsApp can differ from desk totals under catalog/zone/promo changes or races; missing delivery-zone enforcement if clients bypass the UI.
- **Required correction:** Apply the delivery-zone migration in an approved maintenance window and require zone on delivery quotes server-side. Return authoritative order totals/status from insert (or accept/reject against the quoted version) so the client message uses the stored amounts. Verify RLS, triggers, stock lifecycle, and concurrent confirmations in an isolated test project, not production.

### B1-V-11 — PASS (with notes)
- **ID:** B1-V-11
- **Status:** **PASS** (source + unit tests); live RLS/session **NOT VERIFIED**
- **File and function:** `src/pages/Admin.tsx` → `saveOrderStatus`, `saveOrderPayment`, `confirmDraft` (lines 364–455); `src/components/admin/Desk.tsx` → `OrderCard.run` (lines 169–200); `src/lib/staffOrderActions.mjs` → `commitStaffOrderChange`; `src/lib/orders.ts` → preview helpers; `src/lib/cloud.ts` → `syncOrderRecord`.
- **Evidence:** All three Admin actions call `commitStaffOrderChange`; `apply` runs only after `sync(preview)` returns true. If sync returns false, throws, or preview is null, local status/payment/confirmation are not changed and the desk shows an error; controls are disabled while busy. Tests cover success ordering, refused/thrown sync, and `not_allowed`.
- **Notes:** `syncOrderRecord` persists a new local `databaseId` before the server insert for desk-created rows (metadata, not status/payment). There is no timeout (B1-V-01), and concurrent stale updates are not protected (B1-V-09). Signed-in RLS behavior was not live-verified.
- **Required correction:** None for the core “failed update does not change local status/payment” requirement; add timeout and server-side concurrency/audit per B1-V-01/V-09.

### B1-V-12 — PASS (with notes; browser behavior NOT VERIFIED)
- **ID:** B1-V-12
- **Status:** **PASS** (source + unit tests); live popup behavior **NOT VERIFIED**
- **File and function:** `src/lib/checkoutHandoff.mjs` → `whatsappHandoffAllowed`, `saveThenHandoff` (lines 109–188); `src/pages/Cart.tsx` → `openWhatsAppWindow` (lines 1611–1630), handoff notice/button state.
- **Evidence:** `saveThenHandoff` awaits `syncDraft`, checks `result.ok === true` before building the message, and opens WhatsApp only after that; failed/refused/thrown/timed-out saves never call `openWhatsapp`. If the popup is blocked, `saveThenHandoff` returns `{ ok: true, stage: 'saved', opened: false }` with the final message, and Cart sets `handoffStage = 'cloud'`, stores `handedOffMessage`, shows the “window did not open” notice, and keeps the handoff link with the final message for a second click. Tests cover ordering, failure, timeout, and blocked popup.
- **Notes:** Browser popup-blocking after an async await was not exercised in a real browser (no click-through under read-only audit). The saved-message fallback exists in code.
- **Required correction:** None for fallback structure; verify in a browser with popup blocked during final acceptance testing.

### B1-V-13 — PASS (with notes)
- **ID:** B1-V-13
- **Status:** **PASS** (source + unit tests)
- **File and function:** `src/pages/Cart.tsx` → `completeHandoff` (lines 664–680); `src/lib/checkoutHandoff.mjs` → `decidePromoReservation`; `src/lib/promoCodes.ts` → `reservePromo`, `recordRedemption`.
- **Evidence:** Promo revalidation and reservation run before draft save; `decidePromoReservation` rejects null/undefined/refused answers and success without a non-empty token. `recordRedemption` is called only after `handoff.ok` and requires both `appliedPromo` and `reservation`. Local redemption recording also deduplicates by `orderReference`.
- **Notes:** This ordering is correct, but release/repoint/expiry paths around it fail per B1-V-03/V-06/V-08.
- **Required correction:** None for ordering itself; fix the surrounding release/repoint defects.

### B1-V-14 — FAIL (old local draft compatibility edge)
- **ID:** B1-V-14
- **Status:** **FAIL** (partial compatibility)
- **File and function:** `src/lib/orders.ts` → `syncOrderDraft` (legacy UUID assignment), `retryOrderSync`; `src/lib/draftSync.mjs` → promo repoint branch (lines 78–100); `src/lib/promoCodes.ts` → `repointPromoReservation` (lines 410–436); `src/lib/orderReadback.mjs` / `orderIdentity.mjs`.
- **Evidence:** Legacy local drafts without `databaseId` get one stable UUID in `syncOrderDraft`, and legacy `BL-` references and camelCase/snake_case readback are covered by existing tests. However, an older local draft that already has a `promoCode` but no active local reservation (created before reservation storage existed, or after TTL/another reference) hits `reference_taken`: `syncDraftWithRetries` calls `repointPromo`, which returns `false` because `active.reference !== from` (or `active` is null), and the loop stops with `promo_repoint_failed` without ever trying the free reference. Also, `repointLocalRedemption` runs before checking the active reservation/RPC result, so local history can move even when the server move fails.
- **Risk:** Old local discounted drafts can never be saved if their reference conflicts; local redemption history can point to a reference the server did not move.
- **Required correction:** Only require server repoint when a valid local reservation exists for the draft's current reference; handle legacy promo drafts by reserving under the new reference (or failing cleanly and asking the customer to retry without the code). Move `repointLocalRedemption` after confirmed server success. Add legacy-draft tests.

### B1-V-15 — FAIL (meaningful regression-test coverage gaps)
- **ID:** B1-V-15
- **Status:** **FAIL**
- **File and function:** `src/lib/batch1Repairs.test.mjs` (21 tests) and source-contract tests; relevant production files in `src/lib` and `src/pages`.
- **Evidence:** Several tests are meaningful behavior tests (`saveThenHandoff` ordering, timeout helper, `commitStaffOrderChange` failure, renumber same UUID, promo decision). But some key paths are mocked or only string-checked, and the critical defects above are untested. The bounded-reference test uses a weak range (`>= 2 && <= 3`) that hides the off-by-one. The duplicate-UUID test simulates the `submissions.ts` answer inside the mock instead of exercising the real `23505` classification. There is no test for quote timeout, outbox background retry, retry after refresh, stale release after renumber, promo expiry server behavior, concurrent updates, or lost-response + edit divergence.
- **Risk:** Passing tests give false confidence for P0 flows; the defects in B1-V-01 through B1-V-08 pass the current suite.
- **Required correction:** Add the missing tests listed in section 6 and tighten loose assertions.

## 5. Required verification checklist (15 items)

| # | Verification item | Result | Evidence / finding |
|---|---|---|---|
| 1 | Inspect every changed file and complete call path | **PASS (audit step)** | All listed files reviewed; `Desk.tsx` path discrepancy noted. New helpers and callers traced. |
| 2 | Pickup and Delivery both require valid server quotes | **PASS (source)** | `completeHandoff` uses one `quoteOrder` + `decideQuote` gate for both `fulfilment` values; no pickup bypass; no local numeric fallback for final numbers. Tests cover delivery/pickup quote gate. |
| 3 | Invalid, missing, incomplete, timed-out, failed quotes stop checkout | **FAIL** | Invalid/missing/incomplete/refused/empty quotes block in `decideQuote`; but a **timed-out quote** has no timeout (`quoteOrder` hangs) — B1-V-01. |
| 4 | Admin order status, payment, confirmation are server-first | **PASS (source + unit)** | Three handlers use `commitStaffOrderChange`; sync before apply; live RLS not verified — B1-V-11. |
| 5 | Failed Admin updates do not mutate local state | **PASS (source + unit)** | False/throw/`not_allowed` paths skip local apply; Desk shows error — B1-V-11. No timeout on hung request — B1-V-01. |
| 6 | Retries cannot duplicate stock deductions or payment events | **NOT VERIFIED / FAIL for payment audit** | Stock dedupe exists in SQL source (`fulfill_order_stock` early return + row lock + allocations unique); not live-tested. No payment event table exists (P1-04), and concurrent stale staff updates can overwrite payment/status history — B1-V-09. Repeat paid updates rewrite `paid_at` locally. |
| 7 | Order database acknowledgment precedes WhatsApp handoff | **PASS (source + unit), FAIL end-to-end due lost-response/outbox** | `saveThenHandoff` gates on `result.ok === true`; but outbox can insert later without handoff (B1-V-02), and lost-response retry can make message differ from stored row (B1-V-05). |
| 8 | Blocked WhatsApp popups have a usable fallback | **PASS (source + unit)** | Blocked popup returns `stage: 'saved'`, final message remains, Cart shows notice and link; browser behavior not clicked — B1-V-12. |
| 9 | Draft retry uses correct UUID and does not create duplicate orders | **FAIL** | Same-session retry reuses UUID; **after refresh** the memo/state is absent so a new UUID/order is created, and lost-response refresh can duplicate — B1-V-04. |
| 10 | Reference conflict handling and DB uniqueness assumptions | **FAIL** | DB has `reference_code text not null unique` and PK UUID; client renumber/repoint path exists. But bounded attempts off-by-one (B1-V-07), stale promo release after renumber (B1-V-03), local promo/reference divergence (B1-V-08), old draft promo repoint block (B1-V-14). |
| 11 | Promo reservation timeout, refusal, null response, release, expiry, retry | **FAIL** | Timeout/refusal/null/missing-token are fail-closed in client; release after renumber stale/fire-and-forget (B1-V-03); server expiry/release mismatch (B1-V-06); retry after TTL/repoint can block (B1-V-14). |
| 12 | Local redemption only after server reservation + DB save | **PASS (source + unit)** | `recordRedemption` after `handoff.ok`, reservation/token verified before — B1-V-13. |
| 13 | Race conditions and lost-response scenarios | **FAIL** | Outbox ghost order (B1-V-02), stale/fire-and-forget release (B1-V-03), lost-response edit divergence (B1-V-05), concurrent Admin overwrite (B1-V-09), quote→insert TOCTOU unverified (B1-V-10). |
| 14 | Compatibility with existing orders and old local drafts | **FAIL (partial)** | Legacy UUID/BL/readback tests pass; old promo drafts can be stuck on `reference_taken` (B1-V-14); handoff memo loss after refresh applies to old drafts too (B1-V-04). |
| 15 | Regression tests have meaningful assertions, not implementation-only | **FAIL (partial)** | Good behavior tests exist, but source-contract string checks dominate for wiring; several critical gaps and loose bounded assertion (B1-V-15). |

## 6. Regression-test coverage matrix (required list)

| Required coverage | Status | Detail |
|---|---|---|
| Duplicate submission | **PARTIAL** | `syncDraftWithRetries` retry-same-UUID test and “duplicate UUID answer” test use in-memory mocks; the real `submissions.ts` `23505` classification is not executed. No test that a duplicate ID with changed payload is rejected/reconciled (B1-V-05). |
| Reference conflict | **PARTIAL** | Happy-path renumber + repoint test and failed-repoint test exist. Bounded test is loose (`>= 2 && <= 3`) and hides off-by-one (B1-V-07); stale release after renumber (B1-V-03) and stale local reference/promo mismatch (B1-V-08) are untested. DB unique constraint not live-tested. |
| Network timeout | **PARTIAL / FAIL** | Draft save timeout and promo RPC timeout helper are tested. No `quoteOrder` timeout exists/tested; `syncOrderDetails` and Admin `syncOrderRecord` have no timeout/test (B1-V-01). |
| Lost database response | **FAIL** | Only an in-memory “timeout then retry same UUID” test exists. No test for real lost ack, outbox ghost insert (B1-V-02), edit before retry (B1-V-05), or refresh after timeout (B1-V-04). |
| Retry after refresh | **FAIL** | No test; behavior is defective because the handoff memo is written only on success and `orderSync`/`orderRef` are memory-only (B1-V-04). |
| Promo reservation failure | **PARTIAL** | Null/undefined/refused/missing-token/timeout decisions are tested. No tests for release after renumber, release/retry race, server expiry semantics, TTL, or legacy promo repoint failure (B1-V-03/V-06/V-14). |
| WhatsApp popup blocked | **PASS (unit/source)** | `saveThenHandoff` returns saved + message when `openWhatsapp` returns false; test asserts stage/message. Cart fallback notice/link checked by source inspection; actual popup-blocked browser flow not verified. |
| Server status update failure | **PASS (unit/source)** | `commitStaffOrderChange` false/throw/`not_allowed` tests prove local apply is skipped; source asserts Admin wiring and Desk error/disabled behavior. Live signed-in RLS not verified; timeout not covered. |
| Concurrent order confirmation | **FAIL / NOT VERIFIED** | No automated test for concurrent confirmations or confirm + payment. SQL source shows row lock + allocation early-return idempotency, but no live database concurrency test (restricted by read-only audit and empty production inventory). |

**Note:** Unit tests in this repository never contact live Supabase. Passing `npm test` does not prove live RLS, triggers, RPC behavior, promo expiry, stock allocation, or concurrent safety.

## 7. What was NOT verified (and why)

- Live Supabase RPC results for `order_quote`, `promo_reserve`, `promo_release`, `promo_repoint`, `update_order_details`, `promo_preview`, and stock trigger behavior (read-only audit, no writes/orders/promo operations).
- Signed-in Admin session behavior and RLS enforcement for status/payment changes (no auth/browser click-through; no account changes).
- Real browser popup blocking and WhatsApp deep-link behavior.
- Concurrent stock deduction or duplicate confirmation against real PostgreSQL rows (would require writes in an isolated project; production writes prohibited).
- Promo expiry/cleanup behavior over a 24-hour window (source-only review; no scheduled job found).
- Whether migration `20261220090000_delivery_zone_management` has been applied later in production: Phase A recorded it as **not applied**; this audit did not re-query or mutate the live database, so live `order_quote` missing-zone enforcement is **NOT VERIFIED** here.
- Full browser/end-to-end checkout, mobile responsiveness, EN LTR / AR RTL, and visual layout (no UI change was requested in Batch 1 verification and no screenshots/click-through were taken).

## 8. Remaining blockers

1. **B1-V-01:** Missing timeouts on quote, existing-order detail sync, and Admin staff sync.
2. **B1-V-02:** Background outbox can insert guest order drafts without a successful handoff acknowledgement.
3. **B1-V-03:** Promo release uses the pre-renumber reference and is not awaited before retry.
4. **B1-V-04:** Refresh after failed save loses draft identity; duplicate order risk remains.
5. **B1-V-05:** Lost-response edit/retry can store a row that differs from the WhatsApp totals.
6. **B1-V-06 / B1-V-08 / B1-V-14:** Promo expiry, local reference substitution, and old promo draft repoint handling.
7. **B1-V-07:** Reference-attempt off-by-one and loose test assertion.
8. **B1-V-09 / B1-V-10:** Concurrent staff updates / no payment audit; live quote→insert consistency and delivery-zone server enforcement unverified; migration `20261220090000` still not applied per Phase A.
9. **Tomstone from Phase A still open and not part of Batch 1:** P1-02 weak `update_order_details` auth, P1-04 no payment audit, P1-06 TRUNCATE grants, P1-08 auth gaps, P1-09 inventory public read, P1-12 Edge Function drift, plus P2/P3 items. These remain outside this Batch 1 verdict but block a production GO.

## 9. Can Batch 2 safely begin?

**NO — not in production and not on the current Batch 1 working tree.**

Batch 2 may begin only after explicit approval and after the Batch 1 P0/P1 code corrections (at minimum B1-V-01, B1-V-02, B1-V-03, B1-V-04, B1-V-05, and the promo/reference fixes B1-V-06/V-07/V-08/V-14) are implemented, tested with real behavioral tests, and re-verified. Live database checks and the still-unapplied delivery-zone migration must be handled separately in an approved isolated test project / maintenance step. No code or database changes were made in this audit, and no approval is assumed.

## 10. সহজ বাংলায় সারসংক্ষেপ

**কী যাচাই করা হয়েছে:** Batch 1-এর বদলানো সব ফাইল, Cart → quote → promo reserve → draft save → WhatsApp flow, Admin-এর server-first status/payment/confirm flow, draft retry/reference conflict, promo release/repoint/expiry, পুরোনো local draft compatibility, এবং regression test-এর দাবিগুলো পড়ে যাচাই করা হয়েছে। `npm test` (২৮১টি টেস্ট, ০ fail), `npm run typecheck`, `npm run build` — তিনটিই exit 0 দিয়ে পাস করেছে।বিল্ডের পর `public/sitemap.xml` আগের অবস্থায় ফিরিয়ে দেওয়া হয়েছে।

**মূল সমস্যা (FAIL):**

- **B1-V-01:** server quote, `syncOrderDetails`, Admin-এর `syncOrderRecord`-এ কোনো timeout নেই; অনুরোধ আটকে গেলে checkout/Admin অনির্দিষ্টকাল অপেক্ষা করবে, "order not sent" বার্তাও আসবে না, retry-ও বন্ধ থাকবে।
- **B1-V-02:** background outbox একটি ব্যর্থ `order_draft`-কে পরে নিজে থেকেই database-এ বসাতে পারে, যদিও গ্রাহককে বলা হয়েছে অর্ডার পাঠানো হয়নি এবং WhatsApp খোলেনি। এতে ghost order তৈরি হতে পারে।
- **B1-V-03:** reference conflict-এ renumber হওয়ার পরও পুরোনো reference দিয়ে `releasePromo` ডাকা হয়; এতে release RPC-ই চলে না। তা ছাড়া release `void` হওয়ায় retry শুরুর আগে শেষ হয় না; দেরিতে শেষ হয়ে নতুন reservation মুছে দিতে পারে।
- **B1-V-04:** ব্যর্থ save-এর পর page refresh করলে `orderRef`/handoﬀ memo হারিয়ে যায় (memo শুধু success-এ লেখা হয়)। ফলে নতুন UUID ও reference দিয়ে নতুন draft তৈরি হয়; প্রথম insert সত্যিই হয়ে গেলে (শুধু response হারালে) দুইটি cloud order হতে পারে।
- **B1-V-05:** response হারানোর পর bag/promo বদলে retry করলে একই UUID-এর `23505`-কে success ধরা হয়, কিন্তু database-এর পুরোনো immutable row-ই থাকে; WhatsApp মেসেজে নতুন দাম/ছাড় দেখায়, অফিসে পুরোনো অর্ডার দেখায়। Existing order-এ `update_order_details` items/total বদলায় না, তবু সফল হতে পারে—একই অসঙ্গতি।
- **B1-V-06:** promo reservation-এর ২৪ ঘণ্টা TTL শুধু client-এ; server-এ পুরোনো redemption ফেরত দেয় এবং ২৪ ঘণ্টার পর release করতে দেয় না; conséquent use আটকে থাকে।
- **B1-V-07:** reference attempt গণনায় off-by-one; আসলে মাত্র ২ বার চেষ্টা হয়, ৩ নয়; test-এর `>= 2 && <= 3` assertion এটি ঢেকে রাখে।
- **B1-V-08:** `saveOrderDraft` নিজে থেকেই reference বদলালে promo reservation আগের reference-এ থেকে যায়; discount বাদ পড়ে যেতে পারে।
- **B1-V-09:** Admin-এর concurrent update-এ একে অন্যের status/payment/status_history মুছে দিতে পারে; payment event audit নেই (Phase A P1-04 খোলা)।
- **B1-V-14:** পুরোনো promoCode-সহ local draft-এ reference conflict হলে local reservation না থাকায় `promo_repoint_failed` হয়ে retry চিরকাল আটকে যায়।
- **B1-V-15:** গুরুত্বপূর্ণ কিছু ক্ষেত্রে test নেই বা mock/string-check-নির্ভর; উপরের অনেক bug বর্তমান test suite পাস করেই যায়।

**যা পাস করেছে:** Admin-এর server-first wiring এবং ব্যর্থ update-এ local state অপরিবর্তিত থাকা (B1-V-11); database ack-এর পরই WhatsApp খোলা এবং popup block হলে saved message/button fallback (B1-V-12); server reservation ও DB save-এর পরেই local redemption লেখা (B1-V-13)। তবে live Supabase, signed-in Admin, browser popup, এবং concurrent stock behavior এই read-only audit-এ যাচাই করা যায়নি (NOT VERIFIED)।

**ফাইল ও ফাংশন:** প্রধানত `src/lib/productDiscounts.ts` (`quoteOrder`), `src/lib/submissions.ts` (`deliver`, `insertSupabase`, `syncOrderDetails`), `src/lib/cloud.ts` (`syncOrderRecord`), `src/pages/Cart.tsx` (`completeHandoff`), `src/lib/promoCodes.ts` (`releasePromo`, `repointPromoReservation`), `src/lib/draftSync.mjs` (`syncDraftWithRetries`), `src/lib/orders.ts` (`saveOrderDraft`, handoff memo), এবং migration-এর promo/order trigger ফাংশনগুলো।

**ঝুঁকি:** ghost order, duplicate order, WhatsApp-এর দামের সাথে database অর্ডারের অমিল, promo use লিক/হারানো, refresh-এর পর retry ব্যর্থ, এবং concurrent staff update-এ তথ্য হারানো।

**প্রয়োজনীয় সংশোধন:** উপরের প্রতিটি FAIL-এর জন্য section 4-এ দেওয়া correction অনুসরণ করতে হবে; বিশেষ করে timeout যোগ, order_draft auto-outbox বন্ধ, final reference দিয়ে awaited promo release, failure-এও handoff memo সংরক্ষণ, lost-response reconciliation, server-side promo expiry, attempt গণনা ঠিক করা, এবং concurrency/audit RPC। এরপর নতুন behavioral test দিয়ে পুনরায় verification করতে হবে।

**অনুমোদন ছাড়া যা করা হয়নি:** কোনো ফাইল বদলানো হয়নি (শুধু এই রিপোর্ট তৈরি), কোনো DB write/real order/promo reserve-release/migration/account/branch/deployment/commit/push করা হয়নি, production SQL চালানো হয়নি, এবং কোনো গোপন key/token প্রকাশ করা হয়নি।

**টেস্ট:** `npm test` → ২৮১ pass, ০ fail (exit 0); `npm run typecheck` → exit 0; `npm run build` → exit 0 (শুধু বিদ্যমান chunk-size warning)। Unit test live Supabase verify করে না।

**NOT VERIFIED:** live Supabase RPC/RLS/trigger/stock concurrency, promo 24h expiry, signed-in Admin session, browser popup/WhatsApp behavior, migration `20261220090000`-এর বর্তমান production অবস্থা ও live missing-zone enforcement, এবং সম্পূর্ণ browser click-through/responsive/RTL যাচাই।

**চূড়ান্ত রায়:** **Batch 1 verification FAIL — অনুমোদনের জন্য প্রস্তুত নয়; Batch 2 এখনই নিরাপদে শুরু করা যাবে না।** অনুমোদন ছাড়া কোনো পরিবর্তন করা হবে না; পরবর্তী নির্দেশের জন্য অপেক্ষা করা হচ্ছে।
