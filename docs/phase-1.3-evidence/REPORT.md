# PawNest — Phase 1.3 Guest Order UUID, Follow-up UUID and Stock Sync Compatibility Fix

Date: 2026-12-16
Repository: `raihankabir99/pawnest_`
Branch: `feature/pawnest-3d-birdbot-assistant` (HEAD `c23cad5`)
Scope: code fix, regression tests and evidence only. No production database access, no migration applied, no function/frontend deployment, no environment change, no commit/push/merge, and no unrelated working-tree change overwritten.

## Final verdict

**APPROVE FOR STAGING — code fixes pass, full staging remains.**

Both Phase 1.2 application defects are fixed and verified by unit tests and disposable PostgreSQL integration tests. The obsolete client stock hook and dormant intake fallback are removed. Full Supabase staging (real Auth/GoTrue, PostgREST, Storage API, Edge Runtime, schema cache reload and browser/UI flow) was **not** run because Docker and Podman are still absent on this host. Production review is therefore not complete yet.

## 1. What changed

| File | Change |
| --- | --- |
| `src/lib/orderIdentity.mjs` (new) | Pure UUID/database identity adapter: `isUuid`, `recordDatabaseId`, `ensureDatabaseId`, `followUpIdentityKey`, `findMatchingFollowUp`. |
| `src/lib/orderIdentity.d.mts` (new) | TypeScript declarations for the identity module. |
| `src/lib/orderIdentity.test.mjs` (new) | UUID, legacy compatibility, retry idempotency, follow-up dedupe and static stock-path regression tests. |
| `src/types/index.ts` | Added optional `databaseId?: string` to `StoredOrder` and `FollowUpRequest`. |
| `src/lib/orders.ts` | New drafts get `databaseId: uuid()`; `mirrorDraft` persists a UUID once for legacy drafts before submit/retry; removed `requestStockSync` import and call from `confirmOrder`. |
| `src/lib/commerce.ts` | New follow-ups get `databaseId: uuid()`; repeated reference+phone requests retry the existing record; added `retryFollowUp`; removed stock hook. |
| `src/lib/submissions.ts` | Order/follow-up payloads use `recordDatabaseId(...)`; missing/invalid UUID is refused terminally; removed `stock_sync` kind, `submitStockSync`, and `paw-nest-intake` fallback. |
| `src/lib/cloud.ts` | Staff insert uses the same persisted `databaseId`; primary-key `23505` falls back to staff update by that UUID; reference collision still fails. |
| `src/lib/orderReadback.mjs` | Remote row readback also sets `databaseId` from a valid row UUID; existing merge/readback behavior retained. |
| `src/lib/catalogInventoryFixes.test.mjs` | Updated two expectations for the removed stock fallback and new stable-identity staff insert. |

No migration, schema, Edge Function, UI/branding, Cart/CartDrawer, `/cart`, WhatsApp flow, payment, auth, Care Journal, promotions, delivery/pickup, inventory mode design, product options or Veterinary Directory removal was changed.

## 2. Fix results

### Issue A — Guest order UUID (fixed)

- Database primary key is always a valid UUID (`databaseId`, written to `order_drafts.id`).
- Local `id` (`order-*`) stays for LocalStorage/UI compatibility; customer `reference` (`PN-*` / legacy `BL-*`) stays separate and stable.
- Existing LocalStorage keys and legacy drafts remain readable. The adapter resolves `databaseId`, then `remoteId`, then a UUID `id`.
- A legacy draft without `databaseId` gets one UUID once, saved on the record; retries and `reference_taken` renumber retries reuse it.
- Retry of the same insert returns primary-key `23505`, which the client treats as already saved (unless it is a `reference_code` collision).
- Order Desk readback/merge, invoice, CSV export and WhatsApp handoff still use `reference`; desk keys still use local `id`.
- Details: `uuid-fix.md`.

### Issue B — Follow-up UUID (fixed)

- New follow-ups use local `id: follow-*` plus stable UUID `databaseId`.
- `follow_up_requests` payload uses `databaseId`; contact, channel, consent and reference fields are intact.
- Same reference + normalized phone retries the existing record; legacy records get one persisted UUID on retry.
- Duplicate UUID insert returns `23505` and creates no second row.
- Inquiry behavior was not changed.
- Details: `uuid-fix.md`.

### Issue C — Obsolete stock sync (fixed)

- Removed `requestStockSync`/`submitStockSync` and the `stock_sync` submission kind from active source.
- Removed the default `stock_sync` → `/functions/v1/paw-nest-intake` endpoint fallback. Only an explicitly configured `VITE_PAWNEST_SUBMIT_ENDPOINT` remains for the other submission kinds; it is unset in production.
- `confirmOrder` only updates local status/analytics; the desk calls `syncOrderRecord`, which updates `order_drafts.status`, firing the authoritative `order_drafts_stock_lifecycle` trigger.
- Inventory RPCs, movement ledger and database validation were not removed or weakened.
- Remaining references (dormant `paw-nest-intake` function source, old README/plan notes and negative test assertions) are documented in `stock-sync-audit.md`.

## 3. Verification and test results

All commands were run after restoring dependencies with `npm ci` (temporary `embedded-postgres` removed; `package.json`/`package-lock.json` clean).

| Check | Result | Evidence |
| --- | --- | --- |
| Full unit test suite (`npm test`) | **PASS — 217 tests, 217 pass, 0 fail** | `test-results.log` (Section 1) |
| Database integration (`staging-uuid-stock-tests.mjs` on disposable PostgreSQL 17.12 stub) | **PASS — `TOTAL_FAILURES=0`** | `test-results.log` (Section 2), `database-integration-tests.log` |
| TypeScript (`npm run typecheck`) | **PASS — exit 0** | `typecheck.log` |
| Production build (`npm run build`) | **PASS — exit 0**, existing Vite chunk-size warning only | `build.log` |
| `git diff --check` | **PASS — exit 0** for tracked diff; new Phase 1.3 files checked for trailing whitespace | `git-diff-check.log` |

### Unit tests (pure logic + static contract checks)

`src/lib/orderIdentity.test.mjs` covers:

- Valid UUID accepted; legacy `order-*` / `follow-*` and malformed values rejected.
- `recordDatabaseId` precedence and null for records without a valid UUID.
- Legacy order gets one UUID while local id, reference, lines and customer stay intact.
- Retry reuses the same UUID and does not call the generator again.
- Remote-row UUID normalization and negative invalid generator/null record cases.
- WhatsApp message keeps `reference` and never includes the UUID; legacy BL reference preserved.
- Readback/merge keeps a legacy local order readable and adopts the remote row by reference without duplication.
- Follow-up dedupe key matches `05…` and `+966 5…` formats; different phone/reference does not match.
- Source assertions: order/follow-up payloads use `recordDatabaseId`; no `order.id ?? uuid()` / `followUp.id ?? uuid()`; no `requestStockSync`/`submitStockSync`/`stock_sync`/`paw-nest-intake` in active client source; desk confirm still syncs the row; trigger still exists in Migration 2.
- Invoice, CSV export, legacy lookup and desk keys still use reference/local id compatibility.

Existing 216 tests all still pass (including catalog/inventory, order readback/merge, promotions, roles, newsletter and contract tests).

### Database integration tests (NOT full Supabase)

Run on disposable PostgreSQL 17.12 + Supabase-compatible roles/JWT stub, applying all 14 migration files in order. Log: `database-integration-tests.log`.

Passed:

- Guest order adapter creates one valid UUID; reference stays `PN-26-7001`.
- Anonymous insert stores row under UUID with stable reference; staff readback retrieves it by UUID/reference.
- Retry with same UUID/reference gets primary-key `23505` (`order_drafts_pkey`), and row count stays 1.
- Negative: legacy `order-*` ID rejected by `uuid` column with `22P02`/invalid input syntax.
- Duplicate reference with different UUID still rejected by `order_drafts_reference_code_key`; no second row.
- Legacy `BL-26-0007` reference accepted and read back by its UUID row.
- Follow-up adapter creates one valid UUID; all fields stored; retry same UUID gets `follow_up_requests_pkey` `23505`; row count stays 1.
- Negative: legacy `follow-*` ID rejected by `uuid` column (`22P02`).
- Stock: start 20 → confirmation 18; one allocation and one `order_confirmed` movement; repeat confirmation and direct `fulfill_order_stock` leave 18 with one movement/allocation; cancellation restores 20 and releases allocation with one `order_cancelled` movement; repeat cancellation adds nothing; trigger remains installed.

**Limit:** real Supabase Auth/GoTrue, PostgREST HTTP/RLS role switching, Storage API, Edge Runtime, schema cache reload and browser UI were **not** run. `docker` and `podman` are not installed on this host. A PostgreSQL stub is not full Supabase staging.

## 4. Legacy compatibility summary

- Same LocalStorage keys and plain JSON records; no bulk rewrite/deletion.
- Legacy local order/follow-up ids remain usable; `databaseId` is additive and optional on disk.
- Legacy BL references, order reference format and renumbering rules preserved.
- Order Desk lookup/merge, invoice/export, WhatsApp handoff and customer contact/product details preserved.
- Follow-up UI and fields preserved; inquiry path untouched.
- Existing kiosk drafts that failed before this fix can retry; they get one persisted UUID and are no longer rejected by the UUID column.

## 5. Remaining risks and next steps

- **Full Supabase staging remains required** before production review: run the updated flow against a disposable local Supabase stack or dedicated non-production Supabase staging project (Postgres + Auth + PostgREST + Storage + Edge Runtime/schema cache), including real JWT/RLS HTTP inserts, staff update/trigger, and browser order/follow-up flows.
- **Production prerequisites from Phase 1.2 remain:** approved catalogue import, opening stock, active product state and valid `royalBundle.productIds` in `storefront_config`; otherwise Migration 2 refuses new order lines/bundles by design.
- **Dormant `paw-nest-intake`** remains in repository and must stay undeployed; its old order/stock behavior is incompatible. No client references it now.
- **Out-of-scope Phase 1.2 risks remain open:** `newsletter-send` non-atomic campaign claim/1000-subscriber cap; `staff-admin` 200-user pagination and boolean validation. No changes were made in Phase 1.3.
- No migration or production change was made; production migration is still a separate, approved maintenance-window decision after full staging and prerequisites pass.

## 6. Evidence package (`docs/phase-1.3-evidence/`)

Required files:

- `REPORT.md` — this report
- `uuid-fix.md` — identity contract, exact changes, legacy compatibility, duplicate prevention
- `stock-sync-audit.md` — stock architecture, applied fix, remaining references and reasons
- `test-results.log` — Section 1 unit test output (217 pass) and Section 2 database integration log (`TOTAL_FAILURES=0`)
- `typecheck.log` — TypeScript pass
- `build.log` — production build pass
- `git-diff-check.log` — `git diff --check` and trailing-whitespace check for new files
- `changed-files.txt` — Phase 1.3 changed/new files

Supporting files:

- `database-integration-tests.log` — raw integration log
- `staging-uuid-stock-tests.mjs` — disposable PostgreSQL integration runner (requires temporary `embedded-postgres`, not added to project dependencies)
