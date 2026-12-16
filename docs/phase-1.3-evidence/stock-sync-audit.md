# Phase 1.3 — Stock Sync Audit and Fix

## Architecture after Migration 2

The database owns order stock changes:

- Trigger `order_drafts_stock_lifecycle` (`supabase/migrations/20261215091000_catalog_server_pricing_and_orders.sql`) runs `AFTER INSERT OR UPDATE OF status ON public.order_drafts`.
- On move from `draft`/`sent_whatsapp` to `confirmed`/`packed`/`ready_for_pickup`/`shipped`/`delivered`, it calls `fulfill_order_stock(new.id)`.
- `fulfill_order_stock` locks the order row, returns immediately if an allocation already exists for the order (idempotent), resolves each non-bundle line, inserts `order_stock_allocations`, and calls `inventory_apply_change` with movement type `order_confirmed`.
- On `cancelled`, `release_order_stock(new.id)` restores only remaining deducted quantity once, marks allocation `released`, and writes `order_cancelled`.
- The client must not make a second, separate stock request.

## Before the fix (Phase 1.2 finding)

Active path:

`Admin.tsx confirmDraft` → `orders.ts confirmOrder` → `requestStockSync(order)` → `commerce.ts requestStockSync` → `submissions.ts submitStockSync` → `deliver('stock_sync', order)` → default endpoint `POST ${SUPABASE_URL}/functions/v1/paw-nest-intake`.

Production had no deployed `paw-nest-intake` and no `VITE_PAWNEST_SUBMIT_ENDPOINT`, so that request returned 404 as a best-effort side call. The database trigger still deducted stock on the staff status update.

## Applied changes

1. `src/lib/orders.ts`
   - Removed the `requestStockSync` import.
   - Removed `void requestStockSync(order)` from `confirmOrder`.
   - `confirmOrder` now only calls `updateOrderStatus(id, 'confirmed', by)` and records analytics; the desk then calls `syncOrderRecord(updated)` to update the shared row, which fires the database lifecycle trigger.
2. `src/lib/commerce.ts`
   - Removed `requestStockSync`, `submitStockSync` import and stock-related `SubmissionResult`/`StoredOrder` imports.
   - Kept follow-up opt-in only.
3. `src/lib/submissions.ts`
   - Removed `'stock_sync'` from `SubmissionKind`.
   - Removed the `stock_sync` payload branch and `submitStockSync()`.
   - Removed the default fallback to `/functions/v1/paw-nest-intake`: `endpointFor()` now returns only an explicitly configured `config.endpoint`.
   - Removed the unused `SUPABASE_URL` import.
   - Inquiry, order draft and follow-up transports and outbox behavior remain.
4. Preserved without change:
   - Inventory adjustment/set/bulk/mode RPC paths and stock movement ledger logic.
   - Admin/desk status updates and payment updates.
   - Database trigger, constraints, RLS and grants (no schema change and no new migration).
   - No new stock deduction path was added.

## Verification

- Unit/static tests (`src/lib/orderIdentity.test.mjs`, `catalogInventoryFixes.test.mjs`):
  - `orders.ts` has no `requestStockSync`.
  - `commerce.ts` has no stock hook.
  - `submissions.ts` has no `submitStockSync`, `stock_sync`, `paw-nest-intake` or `SUPABASE_URL`.
  - `Admin.tsx` confirmation still calls `confirmOrder` then `syncOrderRecord`; no stock sync call.
  - Migration 2 trigger and idempotency checks remain in source.
- Database integration (`database-integration-tests.log` on disposable PostgreSQL 17.12 stub):
  - Stock starts at 20, one synthetic order with quantity 2.
  - No allocation before confirmation.
  - Staff confirmation: stock 20 → 18, one deducted allocation, one `order_confirmed` movement.
  - Repeated status confirmation and direct `fulfill_order_stock` call: stock stays 18, allocations 1, movements 1.
  - Cancellation: stock 18 → 20, allocation `released`, one `order_cancelled` movement.
  - Repeated cancellation: stock stays 20, no extra movement.
  - Trigger `order_drafts_stock_lifecycle` still installed.
- NOT EXECUTED: full Supabase Edge Runtime/PostgREST/HTTP client flow and browser UI confirmation. The tests prove the SQL trigger/database behavior and the source code path; they do not prove a deployed full Supabase environment.

## Remaining references in the repository and why they remain

Search command scope: repository excluding `node_modules`, `dist`, `.git`, prior evidence folders and lockfile.

| Location | Remaining text | Why it remains |
| --- | --- | --- |
| `supabase/functions/paw-nest-intake/index.ts` (header comment, `type === 'stock_sync'`) | `paw-nest-intake`, `stock_sync` | Dormant Edge Function source kept in the repository for historical/optional intake use. It is not called by any client code now, is not deployed in production, and must stay undeployed: it has no auth/order-state/idempotency checks and its old order contract is incompatible with Migration 2. No change or deployment was made in Phase 1.3. |
| `supabase/README.md` (lines 53, 62) | optional `VITE_PAWNEST_SUBMIT_ENDPOINT` example and manual `supabase functions deploy paw-nest-intake` instruction | Existing deployment documentation for the optional dormant function. Production evidence from Phase 1.1 shows the function is not deployed and the env var is unset. It is not runtime code; it should be reviewed/removed by the owner if the dormant function is retired. |
| `docs/pawnest-catalog-inventory-plan.md` (lines 15, 20, 272, 317) | historical notes about the old client stock hook and undeployed function | Planning/audit history from before this fix; not runtime code. Phase 1.3 evidence supersedes the "Current order lifecycle" note for the client path. |
| `docs/phase-1.1-evidence/*`, `docs/phase-1.2-evidence/*` | old findings/audits mentioning the defect and path | Historical evidence package; intentionally not rewritten. |
| `src/lib/orderIdentity.test.mjs`, `src/lib/catalogInventoryFixes.test.mjs` | `requestStockSync`, `submitStockSync`, `stock_sync`, `paw-nest-intake` inside negative assertions | Tests assert that these references are absent from active source. They are not runtime references. |

Active `src/` references to `requestStockSync`, `submitStockSync`, `stock_sync` default fallback or `paw-nest-intake`: **none**.

`VITE_PAWNEST_SUBMIT_ENDPOINT` remains supported only as an explicitly configured optional endpoint for inquiry/order/follow-up submissions. It is not set in the known production configuration. There is no stock payload type anymore, so it cannot be used by this client for stock sync.
