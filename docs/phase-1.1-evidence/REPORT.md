# PawNest — Phase 1.1 Critical Supabase Compatibility Fixes

Date: 2026-12-16
Branch inspected: `feature/pawnest-3d-birdbot-assistant`
Scope: read-only audit fixes; no production changes, deploy, commit, push, or merge.

## 1. Blockers and fixes

### 1. Order Desk Readback — fixed

- Added pure readback helpers in `src/lib/orderReadback.mjs` (with `.d.mts` types).
- `linesFromItems()` and `orderFromRow()` in `src/lib/cloud.ts` now delegate to them.
- Reads both canonical `product_id` / `variant_id` and legacy `productId` / `variantId`.
- Preserves `options`, `key`, `variantId`, `price_snapshot`, promo columns, and status history.
- Falls back to frozen `price_snapshot` lines/bundles when `items_json` is partial, outdated, or malformed.
- `mergeCloudOrders()` in `src/lib/orders.ts` now uses `mergeOrderRecords()`:
  - matches by remote id, then by order reference;
  - never replaces valid local lines, bundles, or price snapshot with an empty remote parse;
  - keeps a local paid record when the remote row is behind;
  - keeps the customer/staff order write contract unchanged (`databaseOrderLines` still writes canonical snake_case).

### 2. Bundle Validation — fixed in both locations

`supabase/migrations/20261215091000_catalog_server_pricing_and_orders.sql`

Fixed in both `order_quote()` and `guard_order_promo()`:

- Missing `productIds` is now rejected. The old check used `jsonb_typeof(v_bundle -> 'productIds') <> 'array'`; when the key was absent, `jsonb_typeof()` returned SQL NULL and the check did not trigger.
- `productIds` must be a non-empty JSON array.
- Every component must be a non-empty JSON string.
- Every component must resolve through `catalog_resolve_line()` as an active product.
- Every component must use product-level inventory (`inventory_mode = 'product'`, no variant).
- Quote rejects duplicate components and out-of-stock components.
- Guard rejects duplicate, inactive, variant-mode, malformed, empty, and out-of-stock components.
- Existing combined stock check across normal lines and bundle components remains.
- Existing atomic stock deduction, allocation idempotency, and release-once behavior remain.

### 3. Intake Endpoint Compatibility — documented as unused in production

See `docs/phase-1.1-evidence/intake-endpoint.md`.

- Production Supabase has only `staff-admin` and `newsletter-send` deployed; `paw-nest-intake` is not deployed.
- Vercel project `pawnest` has only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`; no `VITE_PAWNEST_SUBMIT_ENDPOINT`.
- Local `.env.local` has no `VITE_PAWNEST_SUBMIT_ENDPOINT`.
- Customer submissions use the direct Supabase insert path, which preserves fulfilment, pickup/delivery, fees, promotions, totals, `price_snapshot`, and `payment_status`, and rejects duplicate reference codes with `reference_taken`.
- The endpoint file was not modified and was not deployed. Its dormant old upsert/payload code is a future risk only; fix it before any future deployment decision.

## 2. Exact files changed by this work

- `src/lib/orderReadback.mjs` (new)
- `src/lib/orderReadback.d.mts` (new)
- `src/lib/orderReadback.test.mjs` (new)
- `src/lib/cloud.ts`
- `src/lib/orders.ts`
- `src/types/index.ts`
- `src/lib/catalogInventoryFixes.test.mjs`
- `supabase/migrations/20261215091000_catalog_server_pricing_and_orders.sql`
- `docs/phase-1.1-evidence/` (new evidence files)

The branch already had many unrelated modified/untracked files before this work. They were left untouched.

## 3. Regression tests added

- `src/lib/orderReadback.test.mjs`: canonical/legacy line readback, variant/options/key preservation, frozen snapshot/promo preservation, malformed JSON fallback, merge protection for local lines/bundles/snapshots/payments, match-by-reference id adoption.
- `src/lib/catalogInventoryFixes.test.mjs`: source contracts for readback wiring; both SQL bundle-validation locations; active direct submission payload fields and duplicate-reference refusal.

## 4. Test, typecheck, build, diff results

- Full test suite: `206` tests, `206` pass, `0` fail. Log: `test-results.log`.
- TypeScript typecheck: passed (`tsc --noEmit`). Log: `typecheck.log`.
- Production build: passed (`npm run build`). Log: `build.log`.
- `git diff --check`: passed with no output. Log: `git-diff-check.log`.
- Trailing-whitespace scan on new/changed text files: no matches.

## 5. Migration SHA-256 hashes

All migration hashes are in `migration-sha256.txt`.

Modified migration:

`77f3a640b0cccb91f9c52db69780d9cb1b7ad8921410a746456d27dfdcd86645  supabase/migrations/20261215091000_catalog_server_pricing_and_orders.sql`

## 6. Disposable PostgreSQL staging and rollback evidence

Environment: disposable local PostgreSQL `17.12` started with temporary `embedded-postgres@17.12.0-beta.19`. This dependency was NOT added to `package.json`. The runner is saved as `staging-runner.mjs`; bootstrap is `bootstrap_supabase_stub.sql`.

Steps and results:

- Applied bootstrap and all 13 pre-Phase-1.1 migrations in order: passed.
- Captured pre-migration-2 definitions of the 5 replaced functions and saved the targeted rollback script: `rollback_to_pre_migration_2.sql`.
- Transaction failure probe (`create table` + `1/0`): rolled back; probe table did not remain.
- Applied patched `20261215091000_catalog_server_pricing_and_orders.sql`: passed.
- Bundle quote tests:
  - valid bundle quote: passed (`ok=true`, subtotal 120);
  - missing `productIds`: rejected (`bundle_components_missing`);
  - empty `productIds`: rejected (`bundle_components_missing`);
  - non-string and blank components: rejected (`bundle_component_invalid`);
  - inactive component: rejected (`bundle_component_unavailable`);
  - variant-mode component: rejected (`bundle_component_unavailable`);
  - duplicate component: rejected (`bundle_component_duplicate`);
  - out-of-stock component: rejected (`bundle_component_out_of_stock`).
- Bundle guard tests: missing, empty, non-string, blank, inactive, variant-mode, out-of-stock, and combined-normal-line stock cases all rejected as expected.
- Valid bundle draft: snapshot had bundle parent + 2 components; subtotal 120.
- Confirm stock: cage 5 -> 4; 2 allocations; 2 movements.
- Repeated confirm: cage stayed 4; movements stayed 2 (idempotent).
- Cancel: cage restored to 5; both allocations became `released`.
- Targeted rollback: restored the pre-migration functions, dropped the 4 new migration-2 triggers; legacy order insert worked; new trigger count was 0.
- Re-applied patched migration after rollback: passed; valid bundle quote passed again.

Logs: `staging-application.log`, `staging-tests.log`, `staging-rollback.log`.

Note: staging used a minimal Supabase-compatible stub for `auth`/`storage` schemas, roles, and `auth.uid()/jwt()/role()`. It is not a full Supabase stack and does not prove production RLS/Auth/Storage behavior.

## 7. Remaining risks and owner confirmations

- Production is still at 12 applied migrations; migrations `20261215090000` and `20261215091000` are NOT applied. Do not apply without explicit owner approval.
- Production `storefront_config.config_json` is still empty. Admin must confirm and seed `royalBundle` (including a non-empty active in-stock `productIds`) before Migration 2 can accept bundle orders.
- The catalogue import, opening inventory, and product activation must be completed and approved before Migration 2 can accept any order lines.
- `paw-nest-intake` remains undeployed. Its file still has the old field-loss/upsert behavior; fix it before any future deployment. Do not deploy it for this phase.
- `stock_sync` still points at the undeployed intake function when no endpoint is configured; failures are best-effort and after Migration 2 the database trigger owns stock.
- `order_quote` now checks bundle component stock, but ordinary product-line stock is still enforced by the insert guard, not the quote path (unchanged from before).
- Rollback after real production orders require the documented maintenance-window procedure; never drop additive audit tables (`order_draft_lines`, `order_stock_allocations`, `stock_movements`, `inventory`) after orders exist.
- Full Supabase staging validation (Auth, RLS policies, Storage, grants, Edge Functions) is still required before production apply.

## 8. Verdict

**APPROVE FOR STAGING**

The three Phase 1.1 blockers are fixed or evidenced as inactive, all local checks pass, and the patched migration passed disposable PostgreSQL staging including negative bundle tests, stock lifecycle checks, rollback, and re-apply. This is not production approval and not a production-readiness claim.
