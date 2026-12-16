# Phase 1.2 — `stock_sync` Path Investigation

Scope: static repository audit plus disposable PostgreSQL 17.12 lifecycle tests. No production endpoint was called. No source code or Edge Function was changed or deployed.

## 1. Complete path

| Step | Location | Behavior |
| --- | --- | --- |
| 1. Staff confirmation | `src/pages/Admin.tsx:381` | Calls `confirmOrder(order.id, actor)` when staff confirm an order. |
| 2. Local status move | `src/lib/orders.ts:299-305` | `confirmOrder` calls `updateOrderStatus(id, 'confirmed', by)`, then fires `void requestStockSync(order)` best-effort. |
| 3. Commerce wrapper | `src/lib/commerce.ts:39-40` | `requestStockSync(order)` returns `submitStockSync(order)`. |
| 4. Transport | `src/lib/submissions.ts:481-482` | `submitStockSync` calls `deliver('stock_sync', order)`. |
| 5. Payload | `src/lib/submissions.ts:222-227` | `stock_sync` payload is `{ id: order.id ?? uuid(), reference_code: order.reference, lines: order.lines }`. |
| 6. Endpoint choice | `src/lib/submissions.ts:248-252` | If `VITE_PAWNEST_SUBMIT_ENDPOINT` is set, all kinds use it. Otherwise **only `stock_sync`** falls back to `${SUPABASE_URL}/functions/v1/paw-nest-intake`. |
| 7. Delivery | `src/lib/submissions.ts:255-290,404-424` | `deliver` tries the endpoint first. `tableFor('stock_sync')` is `null` (`submissions.ts:230-242`), so there is no direct Supabase table insert. A 404 is non-retryable; `tableFor` is null so it is not added to the outbox; the failure is ignored by the `void` call. |
| 8. Dormant Edge Function | `supabase/functions/paw-nest-intake/index.ts` `type === 'stock_sync'` | Validates only reference format, optionally POSTs `{ reference_code, lines }` to `STOCK_WEBHOOK_URL`, optionally notifies the owner, returns `{ ok: true, reference }`. It does not update the database stock tables. |
| 9. Database owner (after Migration 2) | `20261215091000_catalog_server_pricing_and_orders.sql:1308-1313` trigger `order_drafts_stock_lifecycle` → `handle_order_stock_lifecycle()` (`1196-1221`) → `fulfill_order_stock()` (`1073-1143`) / `release_order_stock()` (`1146-1194`) | On status move from `draft`/`sent_whatsapp` to `confirmed`/`packed`/`ready_for_pickup`/`shipped`/`delivered`, deducts once under order and inventory locks, writes allocations and immutable movements. On `cancelled`, releases remaining deducted quantities once. |

Repository-wide search (excluding `node_modules`, `dist`, `.git`) found:

- No frontend caller of `inventory_adjust_stock`, `inventory_set_stock`, `inventory_bulk_adjust`, `inventory_set_low_stock_threshold`, `set_product_inventory_mode`, `fulfill_order_stock`, `release_order_stock` or `restock_returned_item`.
- Only one `stock_sync` producer: `orders.ts:304` → `commerce.ts:39-40` → `submissions.ts:481-482`.
- Only one frontend reference to `paw-nest-intake`: the default `stock_sync` endpoint in `submissions.ts:250-251`.
- RPC callers in the app are for reviews, promo preview/reserve/release/repoint, order quote, bot handoff/misses, newsletter subscribe/unsubscribe and `update_order_details`; none are stock mutation calls.

## 2. Configuration evidence

- Phase 1.1 read-only production evidence (`docs/phase-1.1-evidence/intake-endpoint.md`): production Supabase deploys only `staff-admin` and `newsletter-send`; `paw-nest-intake` is absent. Vercel production/preview/development has only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`; `VITE_PAWNEST_SUBMIT_ENDPOINT` is unset.
- Local `.env.local` has no `VITE_PAWNEST_SUBMIT_ENDPOINT`; `.env.example` lists it as optional and empty.
- Therefore, in the current production configuration, `confirmOrder` sends a best-effort `POST /functions/v1/paw-nest-intake` that should return 404. That request cannot update stock; after Migration 2 the database trigger is the sole stock owner.

## 3. Risk assessment

| Risk | Current state | Evidence / reasoning |
| --- | --- | --- |
| Duplicate stock deduction | **Not active from current repository/config**, provided no external stock webhook is used. | Database `fulfill_order_stock` returns immediately if any allocation exists for the order and takes an order row lock; repeated same-status update does not re-enter lifecycle. Staging tests confirmed repeat confirmation left stock at 18, one allocation and one movement. The dormant intake path would only become a duplicate risk if deployed **and** `STOCK_WEBHOOK_URL` were configured to an external system that also alters stock; no such deployment/config exists in production evidence. |
| Conflicting inventory updates | **Not active** with current config. | No frontend RPC calls stock functions; `paw-nest-intake` `stock_sync` does not write `inventory`/`stock_movements`; only the database trigger changes stock from order flow. A custom `VITE_PAWNEST_SUBMIT_ENDPOINT` could redirect all submissions, but production has none configured. |
| Lost stock updates | **Possible only from an unrelated failed confirmation/trigger**, not from the stock hook. | Confirmation is accepted locally before cloud update; if the staff order update is offline or fails, the remote row stays unconfirmed and no deduction occurs. The `stock_sync` request is not the stock authority, so its failure cannot directly lose a deduction. No outbox exists for `stock_sync` (`tableFor` null). |
| Legacy payload corruption | **Dormant risk in `paw-nest-intake` only.** | `validateOrder` accepts the old order shape (no fulfilment/pickup/delivery, fees, promo, total, payment, price snapshot) and upserts via service role on `reference_code`. If deployed, it could attempt to overwrite order rows with legacy fields; Migration 2's `protect_order_snapshot` would reject some changes, but mutable fields/status could still be overwritten or requests could fail. `stock_sync` accepts arbitrary `lines`/reference without authentication or order-state lookup, and has no idempotency. Keep undeployed. |
| Active failing side request | **Present.** | `confirmOrder` still calls the undeployed endpoint on every confirmation when no custom intake is configured. It fails non-retryably with 404 and is ignored; stock works only because the database trigger runs on status update. |

## 4. Smallest safe fix (proposed, not applied in this audit)

After Migration 2, the database trigger owns stock. The smallest safe change is:

1. In `src/lib/orders.ts` `confirmOrder` (`orders.ts:299-305`), remove the `void requestStockSync(order)` call and its unused import. Do not replace it with a client-side stock calculation.
2. Optionally, in `src/lib/submissions.ts`, remove the default `stock_sync` → `/functions/v1/paw-nest-intake` fallback so an old dormant endpoint cannot be reached accidentally. Keep the custom endpoint path for other submission kinds unchanged.
3. Keep `paw-nest-intake` undeployed. If owner notifications on confirmation are still wanted, emit them from a server-side trigger/function or a new, explicitly configured, idempotent hook — never from a client-side stock mutation call.

### Local safety test of the proposed behavior

The disposable PostgreSQL 17.12 staging suite ran confirmation **without any `stock_sync` call**:

- Guest order insert with valid UUID → `order_draft_lines` captured, no deduction before confirmation.
- Staff status update `sent_whatsapp → confirmed` → stock 20 → 18, one deducted allocation, one `order_confirmed` movement.
- Repeated `confirmed` update → stock stayed 18, allocation count 1, movement count 1 (idempotent).
- Cancellation → stock restored once with one `order_cancelled` movement; repeated cancel changed nothing.
- Bundle confirmation deducted each component once; parent line had no allocation; cancellation restored both components once.
- Post-rollback/reapply smoke test: guest order + confirmation deducted stock once.

This confirms removing the best-effort client stock hook preserves stock correctness under the Migration 2 database lifecycle. The source change itself was **not** applied, so the failing 404 side request remains until the owner/developer applies the fix and re-runs frontend checks.

Logs: `order-integration-tests.log`, `catalog-inventory-tests.log`, `rollback-results.log`.
