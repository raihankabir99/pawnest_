# Phase 1.3 — Guest Order and Follow-up UUID Fix

## Confirmed problem

- `order_drafts.id` is `uuid primary key default gen_random_uuid()` (`supabase/migrations/20261201090000_pawnest_schema.sql`).
- `follow_up_requests.id` is also `uuid primary key default gen_random_uuid()`.
- Before this fix, `saveOrderDraft()` created local orders with `id: order-${Date.now()}` and `submissions.ts` sent that `id` to `order_drafts.id`.
- Before this fix, `requestFollowUp()` created local records with `id: follow-${Date.now()}` and `submissions.ts` sent that `id` to `follow_up_requests.id`.
- PostgreSQL rejected both with `22P02 invalid input syntax for type uuid`.

## Identity contract

The local identifier and the database primary key are now separate:

| Field | Meaning | Example |
| --- | --- | --- |
| `id` | Device-local record key. Existing kiosk data and UI lookups keep using it. | `order-1799999999000`, `follow-1799999999000` |
| `reference` | Customer-facing order reference. Separate, stable, shown in WhatsApp, desk, invoice and export. | `PN-26-0042` or legacy `BL-26-0007` |
| `databaseId` | Stable UUID written to `order_drafts.id` / `follow_up_requests.id`. | `90000000-0000-4000-8000-000000000001` |
| `remoteId` | Existing field; UUID of a row read from or stored in the database. | same UUID as the database row |

New helper module: `src/lib/orderIdentity.mjs` (with `orderIdentity.d.mts`):

- `isUuid(value)` checks canonical UUID text.
- `recordDatabaseId(record)` resolves the database UUID in this order: `databaseId`, then `remoteId`, then a UUID-valued `id`. It returns `null` for legacy `order-*` / `follow-*` values.
- `ensureDatabaseId(record, createId)` reuses a valid existing UUID. If none exists, it creates one once with `createId`, copies all other fields unchanged, and returns `{ record, id, created }`. It throws if `createId` does not return a valid UUID.
- `followUpIdentityKey()` / `findMatchingFollowUp()` dedupe follow-ups by upper-cased order reference and normalized Saudi phone (`05…`, `+9665…`, `9665…` match).

## Guest order changes

- `src/types/index.ts`: added optional `databaseId?: string` to `StoredOrder` and `FollowUpRequest`.
- `src/lib/orders.ts`:
  - `saveOrderDraft()` now sets `databaseId: uuid()` on new drafts. Local `id`, `reference`, lines, totals, customer and status behavior are unchanged.
  - `mirrorDraft()` calls `ensureDatabaseId(order, uuid)` before every submission. For a legacy local draft without `databaseId`, it generates one UUID once, saves it with `updateOrder(order.id, { databaseId })`, and reuses it on retries and on renumber retries after `reference_taken`.
  - `retryOrderSync()` uses the same `mirrorDraft()` path, so retry never creates a different database identity.
- `src/lib/submissions.ts`:
  - `payloadFor('order_draft')` sends `id: recordDatabaseId(order)` instead of `order.id ?? uuid()`.
  - `submitOrderDraft()` refuses a missing/invalid UUID with a terminal error instead of silently generating a fresh id per attempt.
  - Outbox entries keep the payload with its `databaseId`, so online retries reuse the same UUID.
- `src/lib/cloud.ts`:
  - Staff insert `syncOrderRecord()` also uses `ensureDatabaseId(order, uuid)` and writes that UUID as the row id.
  - If the insert returns `23505` on the primary key (for example the guest insert succeeded but the response was lost), it treats the row as existing and applies the staff update by `id`. A `reference_code` collision still fails.
- `src/lib/orderReadback.mjs`:
  - `orderRecordFromRow()` sets `databaseId` from a valid row UUID (alongside `id` and `remoteId`), keeping readback/merge compatible.
  - `mergeOrderRecords()` is unchanged: existing matching by `remoteId` then `reference` still merges a legacy local order with its remote row instead of duplicating it.

## Follow-up changes

- `src/lib/commerce.ts`:
  - `requestFollowUp()` now sets `databaseId: uuid()` on new records. Existing fields, UI and local storage key are unchanged.
  - Repeated request for the same order reference and phone returns and retries the existing record instead of adding a second follow-up.
  - `retryFollowUp()` ensures a legacy `follow-*` record gets one persisted UUID and submits with that identity.
  - Removed `requestStockSync` and the `StoredOrder`/stock-sync imports.
- `src/lib/submissions.ts`:
  - `payloadFor('follow_up')` sends `id: recordDatabaseId(followUp)`.
  - `submitFollowUp()` refuses missing/invalid UUID with a terminal error.
  - Inquiry payload and submission behavior are unchanged.

## Legacy compatibility

- Existing LocalStorage stays at the same key (`birdlovers.orders.v1`, `pawnest.followups.v1`). No stored record is deleted or migrated in bulk.
- Old orders with `id: order-*` and old follow-ups with `id: follow-*` remain readable and editable locally.
- The first submission/retry of a legacy record creates and persists `databaseId` once; later attempts reuse it.
- Old `BL-YY-NNNN` references stay valid; the integration test inserted and read back `BL-26-0007`.
- Order Desk keys/cards use local `order.id`; staff readback pulls the row's UUID into `remoteId` and `databaseId`.
- Invoice dialog, CSV export and WhatsApp handoff still use `order.reference`, not the database UUID or local id.
- Existing known legacy remote IDs are accepted by `recordDatabaseId()` when `id` is already a UUID.

## Duplicate prevention behavior

- Same UUID retry: PostgreSQL returns `23505` on the primary key; `insertSupabase()` treats a non-`reference_code` duplicate as already saved, so no second row is created.
- Same reference with a different UUID: still refused with `23505` on `order_drafts_reference_code_key`; the client keeps the `reference_taken` renumber path and reuses the same `databaseId`.
- Follow-up retry: dedupe by reference+phone plus UUID primary-key conflict handling prevents duplicates.
- Negative coverage: invalid legacy ids are refused by the PostgreSQL UUID column (`22P02`), and `ensureDatabaseId()` throws if the id generator returns something that is not a UUID.

## Tests

- Unit/static: `src/lib/orderIdentity.test.mjs` (included in `npm test`, 217 pass / 0 fail).
- Database integration: `staging-uuid-stock-tests.mjs` → `database-integration-tests.log`, run on disposable PostgreSQL 17.12 with a Supabase-compatible stub, `TOTAL_FAILURES=0`.
- These are **not** full Supabase staging: real Auth/PostgREST/Storage API/Edge Runtime/schema cache were not run.
