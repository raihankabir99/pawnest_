# PawNest — Phase 1.2 Full Supabase Staging & Production Readiness Audit

Date: 2026-12-16
Repository: `raihankabir99/pawnest_`
Branch: `feature/pawnest-3d-birdbot-assistant` (HEAD `c23cad5`)
Scope: audit/testing only. No production connection or change, no migration applied to production, no Edge Function deployed, no environment variable changed, no commit/push/merge/deploy, no UI redesign, no payment gateway or customer login added, no unrelated working-tree change overwritten.

## Final verdict

**BLOCKED — critical issues remain**

Two confirmed application defects break database-backed guest order and follow-up submission paths. In addition, the full Supabase stack (PostgREST/Auth/Storage API/Edge Runtime) could not be started in this VM, so full Supabase staging is not complete. The pending migration SQL itself passed disposable PostgreSQL 17.12 staging, but the application is not ready to receive guest orders and production migration cannot be considered ready for a maintenance window yet.

## 1. What was verified

### Phase A — Repository and migration audit

- Branch and HEAD confirmed: `feature/pawnest-3d-birdbot-assistant`, `c23cad5`.
- Working tree already contained many pre-existing modified/untracked files. Phase 1.2 added only `docs/phase-1.2-evidence/`; no source, migration, package or lockfile was edited.
- All 14 migration files discovered in sorted order:
  - 12 baseline migrations `20261201090000` → `20261214130000`;
  - `20261215090000_catalog_and_hybrid_inventory.sql` (Migration 1);
  - `20261215091000_catalog_server_pricing_and_orders.sql` (patched Migration 2).
- SHA-256 hashes of all 14 files match Phase 1.1 evidence exactly (`migration-sha256.txt`). Patched Migration 2 hash:
  `77f3a640b0cccb91f9c52db69780d9cb1b7ad8921410a746456d27dfdcd86645`.
- Ordering/dependencies reviewed: baseline → additive catalog/inventory tables and stock functions → pricing/order guard/lifecycle functions and triggers. Migration 1 self-check (11 tables + RLS) and Migration 2 self-check (triggers/functions) passed during staging.

### Phase B — Full local Supabase environment

- **NOT EXECUTED:** Full local Supabase stack. `npx --yes supabase@3.6.0 start` exits 1:
  `failed to inspect container health: docker: command not found (podman also not found) — install Docker Desktop or Podman and ensure it is on PATH`.
  Docker, Podman and Docker socket are absent; `supabase/config.toml` is absent.
- **EXECUTED (substitute):** Disposable local PostgreSQL `17.12` via temporary `embedded-postgres@17.12.0-beta.19` (not saved to `package.json`/lockfile), with a Supabase-compatible stub (`bootstrap_supabase_stub.sql`) providing roles `anon`/`authenticated`/`service_role`, `auth.users`/`auth.jwt()/uid()/role()`, storage buckets/objects with RLS, and Supabase-style default grants.
- **PASSED:** All 14 migrations applied in order; RLS enabled on all 11 new tables.
- **NOT EXECUTED:** Supabase schema cache reload, real Supabase Auth/GoTrue, PostgREST, Storage API, Edge Runtime, real deployment environment. No claim of full Supabase staging pass is made.

### Phase C — Database and RLS security testing

Tested with simulated Supabase JWT claims (`SET LOCAL ROLE` + `request.jwt.claims`) inside rolled-back transactions; logs: `rls-security-tests.log`, `storage-policy-tests.log`.

- **PASSED — table grants/RLS:**
  - All 11 new tables have RLS enabled.
  - Anonymous users have SELECT-only (and only public active/visible rows) on catalog tables; no privileges on `stock_movements`, `order_draft_lines`, `order_stock_allocations`; no INSERT/UPDATE/DELETE privileges on any new table.
  - Anonymous INSERT/DELETE denied on all 11 tables; representative UPDATEs denied; anonymous reads cannot see draft/hidden/archived catalog rows, inactive options/values/variants, draft/archived inventory, stock ledger, order snapshots/allocations, orders or inquiries.
  - Staff can read catalog/inventory/order desk rows; staff INSERT/UPDATE/DELETE on admin-managed catalog tables is blocked (RLS/0 rows); staff direct writes to inventory, stock movements, order lines, allocations denied by grants.
  - Admin can INSERT/UPDATE catalog tables (all 7 catalog tables tested) but direct writes to inventory/stock/order snapshot tables remain denied by grants.
  - Stock ledger and order line snapshots are immutable even through service-role paths (triggers raise errors).
  - Customer/private isolation: anonymous cannot read/update/delete `order_drafts`; staff cannot read `inquiries` or `follow_up_requests` (owner-only RLS); admin can read both; no-role authenticated users get 0 order/private rows. Single tenant has no tenant-id columns; separation is by role/customer write-only RLS.
  - Negative fields: customer INSERT with `payment_status='paid'` or `status='confirmed'` rejected by RLS.
- **PASSED — SECURITY DEFINER/RPC:**
  - Every public `SECURITY DEFINER` function has explicit pinned `search_path` (logged individually).
  - Expected grants verified: internal functions (`inventory_apply_change`, `catalog_resolve_line`, `capture_order_lines`, `fulfill_order_stock`, `release_order_stock`, `promo_preview_core`) not executable by anon/authenticated; staff stock RPCs granted only to authenticated with role checks inside; `order_quote`, `promo_preview`, `promo_reserve`, `update_order_details`, `product_unit_price` available as intended.
  - Negative calls: anon/staff internal RPC execution denied; no-role inventory adjustment denied; staff opening stock and mode switch denied as owner-only.
- **PASSED — storage policies (stub):**
  - `catalog-images` bucket exists public with 5 MiB limit and allowed MIME list.
  - Anon/staff can read catalog-images only; other bucket hidden.
  - Anon/no-role/staff uploads denied; staff delete affects 0 rows.
  - Admin CRUD only inside catalog-images; other-bucket insert/read/delete and bucket-move update blocked.
  - **NOT EXECUTED:** real Storage API upload/download/signed URL checks.
- **Limitation:** real Supabase Auth JWTs/PostgREST role switching were simulated, not executed against GoTrue/PostgREST.

### Phase D — Catalog and hybrid inventory

Log: `catalog-inventory-tests.log`.

- **PASSED:**
  - Product-level and variant-level stock adjustments update only the intended target and write ledger movements.
  - Opening stock owner-only; negative stock rejected; low-stock threshold update works; bulk adjustment atomic and rolls back on insufficient stock.
  - Product mode/variant mode guards reject wrong target; variant ownership rejects a variant belonging to another product; direct triggers reject incompatible or unauthorized inventory rows.
  - Variants require variant-mode product; invalid option value and missing required option rejected; product-mode variants rejected; variant product ownership cannot change; option/option-value deactivation blocked while active variants use them.
  - Admin activation/deactivation/archive visibility changes verified; archive timestamp set/cleared.
  - Mode-switch guards: active product rejected; stock-on-hand rejected; direct mode UPDATE blocked; variant→product blocked while active variants exist and succeeds after deactivation; active deducted allocation blocks switch and succeeds after cancellation + stock zero; safe product↔variant round trip works.
  - No automatic product/variant stock splitting observed; mode changes require zero stock first.
  - Duplicate stock deduction prevention and stock restoration verified through order lifecycle (below).

### Phase E — Order and bundle integration

Log: `order-integration-tests.log`.

**FAILED — confirmed critical application defects:**

1. **Guest order insert sends a non-UUID local ID.**
   - `src/lib/orders.ts:195` creates local orders with `id: \`order-${Date.now()}\``.
   - `src/lib/submissions.ts:170` sends `id: order.id ?? uuid()` as the `order_drafts.id` value.
   - The database column is `uuid` (`20261201090000_pawnest_schema.sql`), so the direct anon insert rejects it:
     `invalid input syntax for type uuid: "order-<timestamp>"` (SQLSTATE `22P02`).
   - Tested as anon with the actual payload shape; the row is not stored. `insertSupabase` treats this as a terminal non-retryable failure (no outbox), so the Order Desk never receives the guest order. The local WhatsApp handoff still works locally, but cloud order persistence is broken.
2. **Follow-up request insert sends a non-UUID local ID.**
   - `src/lib/commerce.ts:25` sets `id: \`follow-${Date.now()}\``; `src/lib/submissions.ts:214` sends `followUp.id ?? uuid()`.
   - `follow_up_requests.id` is `uuid`, so anon insert fails with the same `22P02` invalid UUID syntax error. The row is not stored.
   - Inquiry submission is unaffected because `InquiryForm` uses a valid UUID; positive control confirmed valid UUID inquiry and follow-up inserts succeed as anon.

**PASSED with a valid UUID substituted for the row ID:**

- Guest order with canonical UUID ID accepted as anon with RLS; anon cannot SELECT own row back.
- Server recomputed subtotal 200, delivery fee 25, total 225, and froze `price_snapshot`; `order_draft_lines` captured 1 line; no allocation/stock deduction before staff confirmation.
- Staff can retrieve order and captured lines from the desk; confirmation deducts stock 20 → 18 with one allocation and one `order_confirmed` movement; repeated confirmation is idempotent (no duplicate deduction); cancellation restores stock once (10 → 7 → 10) and marks allocation released; repeated cancel adds nothing.
- Status history recorded and read back; invalid status jump confirmed→delivered rejected; frozen total/promo/item snapshot guards reject post-creation mutation.
- Pickup order preserves pickup showroom/date/time, null delivery fields, fee 0, total = subtotal.
- Promo: `promo_reserve('SAVE10', ...)` valid; server recomputed discount 20, percent 10, eligible 200, fee 25, total 205 and froze values; readback retained promo fields; wrong release token returns false.
- Duplicate reference rejected with SQLSTATE `23505` and message naming `order_drafts_reference_code_key`; migration 2 duplicate guard verified.
- Variant line preserves variant ID, `{size:'small'}` options, SKU, unit price 80; confirmation deducts variant stock once and allocation keeps options/variant.
- Bundle: snapshot has priced parent line 120 + 2 component lines at 0; `order_draft_lines` has 1 bundle + 2 components; confirmation deducts each component once, parent has no allocation; repeated confirm idempotent; cancellation restores both components once.
- `update_order_details` rejects delivery/pickup fulfilment mismatch and updates only customer details while keeping total/items frozen.
- `orderRecordFromRow` on a real DB row preserved reference, lines, totals, payment, status history and snapshot; `mergeOrderRecords` kept valid local lines/snapshot when given an incomplete remote row.
- **NOT EXECUTED:** browser/Order Desk UI refresh against real Supabase/PostgREST; UI was not visually reviewed. Existing frontend tests cover readback/merge and workflow.

### Phase F — Stock sync investigation

Full detail: `stock-sync-audit.md`.

- Active client caller remains: `src/pages/Admin.tsx:381` → `orders.ts:299-305 confirmOrder` → `commerce.ts:39-40` → `submissions.ts:481-482 deliver('stock_sync')` → default `POST /functions/v1/paw-nest-intake`.
- Production prior read-only evidence: `paw-nest-intake` is not deployed and `VITE_PAWNEST_SUBMIT_ENDPOINT` is not configured; current production call should 404 and cannot alter stock.
- After Migration 2, trigger `order_drafts_stock_lifecycle` → `fulfill_order_stock`/`release_order_stock` owns deduction/release; staging tests prove once-only deduction/restoration and idempotency.
- `paw-nest-intake` `stock_sync` only optionally forwards reference + arbitrary lines to `STOCK_WEBHOOK_URL` with no auth/order-state check/idempotency; it does not write stock tables. Keep undeployed.
- **Proposed smallest safe fix (not applied):** remove the `void requestStockSync(order)` call/import from `confirmOrder` now that the DB trigger owns stock; optionally remove the default stock_sync `/functions/v1/paw-nest-intake` fallback. Tested behavior in staging without any stock_sync call: confirmation deducts once, repeat is idempotent, cancellation restores once. The source change remains to be applied by the developer/owner.

### Phase G — Edge Functions

Full detail: `edge-function-audit.md`. Logs: `edge-function-check.log`, `edge-function-local-tests.log`.

- Production deployed inventory from prior read-only evidence: `staff-admin`, `newsletter-send`; `paw-nest-intake` absent. No production function was re-queried, modified or deployed.
- `deno check` passed for all three function files.
- 24/24 local Deno handler checks passed for method/auth/role/admin checks and input-validation rejections with mocked Auth; **NOT EXECUTED:** real Edge Runtime/Auth/PostgREST/Resend/WhatsApp/database paths.
- `staff-admin`: strong Bearer verification + admin role check, last-owner/self-deactivation protection, input validation on create/setRole IDs, secrets env-only. Risks: pagination cap (`listUsers` first 200 can bypass last-owner protection at scale), `setActive` treats missing boolean as false, basic email check.
- `newsletter-send`: admin auth check, provider config refusal, unsubscribe link/header, escaped HTML, secrets env-only. Risks: **non-atomic campaign status claim allows concurrent duplicate sends**; audience capped at 1000 with no pagination; `partial`/`failed` reruns can duplicate sends to already-sent recipients.
- `paw-nest-intake`: unauthenticated service-role endpoint, legacy order payload/upsert on `reference_code` incompatible with current order contract, no rate limiting; stock_sync risks; **must remain undeployed**.

### Phase H — Frontend integration

Logs: `frontend-tests.log`, `typecheck.log`, `build.log`, `frontend-contract-checks.log`.

- **PASSED:** Full test suite `206 tests, 206 pass, 0 fail`; TypeScript `tsc --noEmit` pass; production build pass (existing Vite chunk-size warning only). Contract tests include order readback/merge, duplicate reference refusal, bundle validation, role tests, no online payment provider.
- Static contract checks passed:
  - `/cart` remains combined cart/checkout route; `CartDrawer` links to `/cart`; WhatsApp handoff remains (`waLink`, `sent_whatsapp`).
  - Care Journal remains at `/journal`; delivery/pickup helpers remain; promotions RPC calls remain.
  - Internal roles remain only `admin` and `staff`.
  - Veterinary Directory UI removed (`VetClinics.tsx` absent, no UI references found in `src`).
  - No payment gateway library/reference found; no payment gateway introduced.
  - No source/design files changed by Phase 1.2 (pre-existing working tree already contained unrelated modified files; preserved).
- **NOT EXECUTED:** browser/manual UI verification and E2E against full Supabase; no UI redesign or visual check was performed.

### Phase I — Backup, rollback and reapply (disposable staging only)

Log: `rollback-results.log`; schema export: `schema-export.sql` (SHA-256 `99cc39d5b7dc7fe1dfcd0e72ef671837195a0d1b96b8e913e23a570a6ce1310c`); rollback helper: `rollback_to_pre_migration_2.sql`; replaced definitions captured pre/post in `replaced_functions_pre_migration_2.json` and `replaced_functions_post_migration_2.json`.

- **PASSED:** pre-migration-2 definitions of 5 replaced functions captured (`product_unit_price`, `order_quote`, `promo_preview`, `guard_order_promo`, `update_order_details`).
- In-transaction failure probe rolled back and left no probe table.
- Rollback helper applied: restored all 5 function definitions exactly, dropped 4 Migration 2 triggers (`order_drafts_capture_lines`, `order_drafts_stock_lifecycle`, `order_drafts_protect_snapshot`, `order_drafts_guard_status`), left additive tables/data/RLS intact (11/11 RLS tables, row counts and stock ledger unchanged).
- Reapplied Migration 2: passed; restored all 5 triggers and exact function definitions; data counts, inventory and RLS unchanged.
- Post-reapply smoke test: guest order with valid UUID + staff confirmation deducted stock once (20 → 19 in rolled-back transaction).
- **Rollback classification:**
  - Migration 1 (`20261215090000`) is additive; no down-migration was applied. Dropping its 11 tables/policies/functions/storage policy is only safe in an empty/disposable environment before data exists. After any real catalogue/order/stock data, use **forward-fix**, never table drops.
  - Migration 2 (`20261215091000`) is reversible only to the pre-Migration-2 function/trigger state **before new order/stock contract use**. The tested rollback drops lifecycle/snapshot/status/capture triggers while keeping audit tables; after real orders/allocations exist, stock enforcement would be lost, so production rollback would require a carefully reviewed forward-fix/maintenance procedure.
- All rollback/reapply work was local disposable PostgreSQL only; never against production.

## 2. Test result summary

| Status | Items |
| --- | --- |
| Executed and passed | All 14 migrations applied on disposable PostgreSQL 17.12 stub; 11/11 RLS enabled; RLS/security matrix including all 11 new tables, private record isolation, RPC/search_path/grants, storage policies stub; catalog/hybrid inventory suite; canonical order/promo/pickup/variant/bundle lifecycle with valid UUID; rollback/reapply; 206 frontend tests; typecheck; production build; static feature contract checks; Deno check and 24 local Edge handler validation/auth checks; `git diff --check` clean. |
| Failed | **Guest order insert with actual app ID `order-${Date.now()}` rejected by `order_drafts.id uuid` (22P02).** **Follow-up insert with actual app ID `follow-${Date.now()}` rejected by `follow_up_requests.id uuid` (22P02).** Both are confirmed application defects, not harness errors. |
| Not executed / environment limits | Full local Supabase stack (PostgreSQL container, Auth/GoTrue, PostgREST, Storage API, Edge Runtime, schema cache reload); real production-like JWT issuance/HTTP RLS; real Storage API; real Edge Runtime/provider/database calls; UI/browser E2E/visual review; production reads or mutations (by design). |
| Assumptions | PostgreSQL 17.12 stub approximates Supabase roles/JWT claims/grants; Deno handler tests mock Auth only; production deployed-function/environment facts are reused from prior read-only Phase 1.1 evidence, not re-queried. |

## 3. Critical issues and required actions

### C-1 — Fix guest order INSERT ID (blocking)

- Files: `src/lib/orders.ts:195`, `src/lib/submissions.ts:170`.
- Action: generate a valid UUID for the database row (for example generate a UUID local order id in `saveOrderDraft`, or send a stable UUID/`remoteId` in `payloadFor` and persist it so retries stay idempotent). Old local drafts with non-UUID ids need a migration path to avoid repeated failure. Do not merely cast/ignore errors.
- Regression test: assert the payload id matches UUID format and inserts as anon in disposable staging; retry same id idempotent; duplicate reference still rejected.

### C-2 — Fix follow-up request INSERT ID (blocking for follow-up capture)

- Files: `src/lib/commerce.ts:25`, `src/lib/submissions.ts:214`.
- Action: use a UUID for the remote follow-up row id (or persist a generated `remoteId`) while keeping local record behavior; ensure retries do not create duplicates if desired.
- Regression test: anon insert with actual payload succeeds; inquiry stays valid.

### C-3 — Complete full Supabase staging before production review

- Exact limitation: no Docker/Podman/Docker socket on this VM, so Supabase CLI cannot start. A PostgreSQL stub is not sufficient to claim full Supabase staging.
- Required before production review consideration: run the same suites against a disposable local Supabase stack (Postgres + Auth + PostgREST + Storage + Edge Runtime) or a dedicated non-production Supabase staging project; verify real JWT users/RLS HTTP behavior, schema cache reload, Storage API, Edge Functions, and auth-role boundaries. No production credentials/data may be used.

### Other risks / owner decisions

- Apply stock-sync fix (remove client hook or gate it) before cutover; keep `paw-nest-intake` undeployed.
- Address `newsletter-send` non-atomic duplicate-send risk and 1000-subscriber cap before campaigns; review `staff-admin` pagination/boolean validation when user count grows.
- Production prerequisites for Migration 2 remain: approve and complete the one-time catalogue import, opening inventory, active product state, and non-empty `royalBundle.productIds` in `storefront_config`; otherwise all new order lines/bundles are refused by design.
- Re-run Phase 1.2 checks after C-1/C-2 fixes; production migration must still be applied only in a separately approved maintenance window with rollback/forward-fix plan and owner approval.

## 4. Answer: can production migration be considered for a separately approved maintenance window?

**No, not yet.** The migration SQL passed disposable PostgreSQL staging, but critical application bugs C-1 and C-2 mean guest orders and follow-ups cannot be stored in the current database schema, and full Supabase staging (Auth/PostgREST/Storage/Edge Runtime) is not complete. Fix C-1/C-2, apply the stock-sync hook cleanup, complete full staging and catalogue/bundle prerequisites, then production migration can be considered for a separately approved maintenance window with owner sign-off.

## 5. Evidence package (`docs/phase-1.2-evidence/`)

Required files:

- `REPORT.md` — this report
- `environment.md` — versions, limits, exact Supabase start failure
- `migration-results.log` — 14/14 stub migration results and not-executed notes
- `rls-security-tests.log` — RLS/grants/RPC/search_path/private-record tests
- `storage-policy-tests.log` — storage.objects/buckets policy tests
- `catalog-inventory-tests.log` — catalog, options, variants, stock, mode-switch tests
- `order-integration-tests.log` — actual payload compatibility, canonical order/bundle/promo/variant tests, two confirmed failures
- `stock-sync-audit.md` — complete stock sync path and proposed smallest safe fix
- `edge-function-audit.md` — all three functions, local checks, findings
- `frontend-tests.log` — 206 pass / 0 fail
- `typecheck.log` — TypeScript pass
- `build.log` — production build pass
- `rollback-results.log` — rollback/reapply/integrity results
- `migration-sha256.txt` — all 14 hashes

Supporting evidence: `bootstrap_supabase_stub.sql`, `staging-runner.mjs`, `schema-export.sql`, `rollback_to_pre_migration_2.sql`, `replaced_functions_pre_migration_2.json`, `replaced_functions_post_migration_2.json`, `frontend-contract-checks.log`, `edge-function-check.log`, `edge-function-local-tests.mjs`, `edge-function-local-tests.log`.
