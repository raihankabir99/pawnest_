# Phase 1.1 — Intake endpoint production-use evidence

Checked on 2026-12-16. Read-only inspection only. No production resource changed.

## Result

`paw-nest-intake` is **not used in production** and is **not deployed**. No change was made
to the function. It must not be deployed as part of Phase 1.1.

## Evidence

1. **Production Edge Functions (Supabase Management API, GET `/functions`)**
   - Active/deployed functions: `staff-admin`, `newsletter-send`.
   - `paw-nest-intake` is absent.

2. **Production migrations (Management API, GET `/database/migrations`)**
   - Applied through `20261214130000`.
   - `20261215090000` and `20261215091000` are not applied yet.

3. **Vercel project `pawnest` environment variables (read-only API)**
   - Only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are configured.
   - `VITE_PAWNEST_SUBMIT_ENDPOINT` is not configured in production, preview, or development.

4. **Local checkout**
   - `.env.local` has only `SUPABASE_ACCESS_TOKEN`, `SUPABASE_ANON_KEY`, `SUPABASE_URL`,
     and `VITE_ADMIN_PASSCODE`. It has no `VITE_PAWNEST_SUBMIT_ENDPOINT`.
   - `.env.example` lists `VITE_PAWNEST_SUBMIT_ENDPOINT` as optional and empty.
   - No `vercel.json` exists.

5. **Frontend transport (`src/lib/submissions.ts`)**
   - Customer submissions first try `VITE_PAWNEST_SUBMIT_ENDPOINT` only when explicitly set.
   - If it is unset, customer submissions go directly to Supabase anon inserts with RLS.
   - The only default reference to `/functions/v1/paw-nest-intake` is the `stock_sync`
     path (`if (kind === 'stock_sync' && SUPABASE_URL)`). That call is best-effort only;
     after Migration 2, stock deduction belongs to the database trigger.

## Consequence

- The active customer order path is the direct Supabase insert, which already sends
  fulfilment, pickup/delivery, fees, promotions, totals, `price_snapshot`, and
  `payment_status`. It rejects a duplicate `reference_code` with `reference_taken`
  instead of overwriting.
- `supabase/functions/paw-nest-intake/index.ts` still contains the old order payload
  shape and upserts on `reference_code`. It stays dormant in this phase.
- Before any future decision to deploy it, fix its payload validation and order insert
  to match the active `submissions.ts`/`order_drafts` contract, then re-test on staging.
  Do not deploy it just to fix this blocker.
