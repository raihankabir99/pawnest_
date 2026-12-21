# PawNest — Phase 1 Critical Repair Report

- **Date:** 2026-12-21
- **Repository Snapshot:** `raihankabir99/pawnest_` (synced local snapshot in `/app/applet`; no `.git` directory present)
- **Supabase Connection Inspection:** **NOT VERIFIED / NOT PRESENT IN THIS CONTAINER.** Only `APP_URL` is set in the runtime environment; `.env`, `.env.local`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_URL`, `SUPABASE_ACCESS_TOKEN`, `supabase` CLI, `psql`, and `deno` are all absent. Expected project ref `cwpiebaodpgyixpgxxpg` (`eu-central-1`) was **NOT MODIFIED**.
- **Deployment / Push Status:** Local source changes only. No commit, push, merge, migration apply, or Edge Function deploy performed.

---

## 1. Executive Summary

All Phase 1 critical fixes plus follow-up hardening (`update_order_details` guards, SQL tail-fragment cleanup, WhatsApp message canonical phone & free-delivery parity, and Hero/About trust-statement update) are implemented locally and verified by **317/317 passing tests**, clean `tsc --noEmit`, and a clean production Vite build (`8.71s`). All live database, Edge Runtime, Auth/MFA, backup/PITR, and staging concurrency checks remain **BLOCKED** due to missing live Supabase credentials/tooling in this container.

---

## 2. Critical Fixes Implemented & Re-Verified

### A. Hero & About Trust Statement Update (No Invented Count)
- Replaced `1,900 Clients in KSA` in `src/components/home/Hero.tsx`, `src/i18n/translations.ts`, and `src/i18n/ar.ts` with exact English copy: **`Proudly Serving Clients Across Al Hofuf & Al Ahsa`** and Arabic copy: **`نفخر بخدمة عملائنا في الهفوف والأحساء`**.
- Preserved Hero layout, typography, colors, animations, mobile scrim, EN LTR and AR RTL logical borders (`border-s` / `border-e`), and kept `24` (rare species) and `12` (years in Al Ahsa) intact without inventing a client count.
- Also removed the matching invented `1,900 clients across the Kingdom` entry from `boutiqueStats` in `src/data/content.ts`, `src/i18n/contentAr.ts`, and `src/pages/About.tsx` so no contradiction remains on `/about`.
- Verified via grep: zero remaining `1,900` client-count claims in `src/`, `index.html`, or `public/` (only an unrelated animation timer `1900` ms in `BirdBotAssistant.tsx`).

### B. Guest Order Privacy & Access Token Binding
- `src/lib/orderIdentity.mjs` / `.d.mts`: CSPRNG 32-byte (64 lowercase hex char) `generateGuestAccessToken()`, `isValidGuestToken()`, `ensureGuestAccessToken()`.
- `src/types/index.ts`, `src/lib/orderReadback.mjs`, `src/lib/orders.ts`, `src/lib/submissions.ts`, `src/pages/Cart.tsx`: persisted and transmitted `p_guest_token` on `order_draft_submit`, `order_draft_reconcile`, and `update_order_details`; localized message for legacy drafts lacking a token.
- `supabase/migrations/20261221090000_batch1b_reliability.sql` (local, NOT applied):
  - Stores only SHA-256 hash (`order_drafts.guest_token_hash`, 64-hex CHECK, nullable for legacy/staff rows).
  - Constant-time comparison via `public.constant_time_equals(text, text)`.
  - Explicit allowlist `public.guest_order_projection()` omits `guest_token_hash`, `paid_by`, `confirmed_by`, `status_history`, and `payment_history`.
  - Legacy unauthenticated overloads (`order_draft_submit(uuid, jsonb)`, `order_draft_reconcile(uuid, text)`, `update_order_details(text, text, jsonb)`) dropped.
  - **Follow-up hardening applied this round:** `update_order_details` now verifies `p_payload` is a JSON object, rejects unknown `fulfilment` values explicitly (instead of coercing to `'delivery'`), and validates `pickup_date` against `^[0-9]{4}-[0-9]{2}-[0-9]{2}$` before `::date` casting.
  - **SQL corruption caught & fixed this round:** An accidental duplicate tail fragment after `commit;` (lines 1423–1572) caused by `$'` string replacement was detected by our `$$` balance check and removed cleanly. All 19 migrations now pass balanced `$$`, matched `begin;/commit;`, and zero trailing SQL checks.

### C. Canonical Saudi Phone Normalization & WhatsApp Parity
- Unified rule across `orderWorkflow.mjs`, `visitForm.mjs`, `whatsapp.ts`, `orders.ts`, `submissions.ts`, `promoCodes.ts`, SQL `public.normalize_saudi_phone(text)`, and dormant `paw-nest-intake/index.ts`: accepts only `05XXXXXXXX`, `9665XXXXXXXX`, `+9665XXXXXXXX` and normalizes to `+9665XXXXXXXX`.
- `promo_reserve` acquires advisory locks per canonical phone and promo code **before** rate-limit counting.
- **Follow-up fix this round:** `buildOrderMessage()` in `src/lib/orderWorkflow.mjs` now formats valid Saudi mobile numbers canonically (`+9665XXXXXXXX`) and explicitly outputs `Delivery fee: Free` when a delivery order reaches the free-delivery threshold (`deliveryFee === 0`), matching the database order row.

### D. Mandatory Optimistic Order Version (`p_expected_version`)
- `src/lib/cloud.ts` rejects missing, non-integer, or `< 1` `order.version` locally (never sends `null`) and maps server `version_required` → `'conflict'`.
- `staff_order_apply` requires `p_expected_version >= 1`, drops the legacy 5-arg overload, and removes `order_drafts_staff_update` RLS policy.

### E. Offline Payment Audit Events (No Online Payments)
- `paymentMethod`: `'cash' | 'pos_in_person' | 'whatsapp_confirmed' | 'other_offline'`; `paymentSource`: `'whatsapp' | 'in_person' | 'desk'`.
- `staff_order_create` enforces `is_staff()` first, ignores client-supplied history arrays, and inserts a `'payment'` row into `order_events` when created paid.
- `order_events` enforces `(order_id, mutation_id, action)` uniqueness and `BEFORE UPDATE OR DELETE` immutability trigger.
- Confirmed zero online payment gateway, link, QR, STC Pay, receipt upload, or vet directory features.

### F. Edge Function Source Hardening
- `supabase/functions/staff-admin/index.ts`: paginated `listAllUsers()` (safety ceiling 10,000), strict boolean `active`, UUID check on `userId`, caller `banned_until` check, 12-char password min (synced with `StaffAccounts.tsx`), `ALLOWED_ORIGIN`/`SITE_URL` CORS allowlist, sanitized error messages.
- `supabase/functions/newsletter-send/index.ts`: atomic conditional claim, provider check prior to claim, paginated active subscribers (`500`/page, safety ceiling 20,000), per-recipient dedup on retry via `newsletter_deliveries`, HTML-escaped `href`, HTTPS `SITE_URL` check, checked insert/update errors, CRLF header sanitization, CORS allowlist.
- `supabase/functions/paw-nest-intake/index.ts`: kept strictly `DO NOT DEPLOY`; `order_draft` and `stock_sync` return `410 Gone`; `STOCK_WEBHOOK_URL` removed; `bot_handoff` forced to `sender: 'user'`; canonical Saudi phone rule aligned.

---

## 3. Files Changed Across Phase 1
- Frontend / Lib: `src/components/home/Hero.tsx`, `src/pages/About.tsx`, `src/i18n/translations.ts`, `src/i18n/ar.ts`, `src/data/content.ts`, `src/i18n/contentAr.ts`, `src/lib/orderIdentity.mjs`, `src/lib/orderIdentity.d.mts`, `src/types/index.ts`, `src/lib/orderWorkflow.mjs`, `src/lib/visitForm.mjs`, `src/lib/whatsapp.ts`, `src/lib/orderReadback.mjs`, `src/lib/orders.ts`, `src/lib/submissions.ts`, `src/lib/cloud.ts`, `src/lib/promoCodes.ts`, `src/components/admin/StaffAccounts.tsx`, `src/pages/Cart.tsx`
- SQL (local only, NOT applied): `supabase/migrations/20261221090000_batch1b_reliability.sql`
- Edge Functions (local only, NOT deployed): `supabase/functions/staff-admin/index.ts`, `supabase/functions/newsletter-send/index.ts`, `supabase/functions/paw-nest-intake/index.ts`
- Tests: `src/lib/batch1bReliability.test.mjs`, `src/lib/phase1ProductionFixes.test.mjs`
