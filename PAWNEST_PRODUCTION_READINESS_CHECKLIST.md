# PawNest — Production Readiness Checklist

- **Date:** 2026-12-21
- **Expected Production Project:** `cwpiebaodpgyixpgxxpg` (`eu-central-1`)
- **Final Go-Live Decision:** **NOT READY / BLOCKED (NO-GO)**

---

## Completed & Verified Locally
- [x] Hero trust statement updated to exact text: **`Proudly Serving Clients Across Al Hofuf & Al Ahsa`** (EN LTR + AR RTL, no `1,900` count)
- [x] Matching invented `1,900` count removed from `/about` (`boutiqueStats` in `content.ts`, `contentAr.ts`, `About.tsx`)
- [x] Guest order CSPRNG access token + SHA-256 hash + constant-time check + safe allowlist projection
- [x] `update_order_details` hardened (JSON object check, strict fulfilment enum, ISO `pickup_date` validation)
- [x] Accidental duplicate tail fragment after `commit;` in `20261221090000_batch1b_reliability.sql` removed and guarded by automated test
- [x] Canonical Saudi phone normalization (`+9665XXXXXXXX`) unified across frontend, SQL, WhatsApp message, and dormant `paw-nest-intake`
- [x] WhatsApp message displays canonical phone and explicit `Delivery fee: Free` when delivery fee is `0`
- [x] Mandatory `p_expected_version >= 1` enforced on client & server
- [x] Offline-only payment audit history + append-only `order_events` trigger (zero online payments, zero vet directory)
- [x] Edge Function source hardening completed (`staff-admin`, `newsletter-send`, dormant `paw-nest-intake`)
- [x] Phase 2 security grants & delivery-zone advisory-lock migration prepared (`20261222090000_security_grants_hardening.sql`)
- [x] **75/75** `SECURITY DEFINER` functions verified to set `search_path`; **19/19** SQL migrations pass `$$` and `begin;/commit;` balance
- [x] `npm run typecheck` PASS, `npm test` **317/317 PASS**, `npm run build` / `compile_applet` PASS
- [x] Secret, destructive DDL, online-payment, and vet-directory scans clean

## Blocked / Pending Before Go-Live
- [ ] **GitHub Source Sync:** `.git` is absent in this container; review, commit on a repair branch, and merge via PR in `raihankabir99/pawnest_`.
- [ ] **Supabase Connection Verification:** Confirm live schema & `supabase_migrations.schema_migrations` on `cwpiebaodpgyixpgxxpg` (read-only first).
- [ ] **Backup & Restore Drill:** Confirm automated backups/PITR, take fresh DB + `catalog-images` storage backups, test restore on isolated staging.
- [ ] **Staging Migration Dry Run:** Apply `20261220090000`, `20261221090000`, `20261222090000` in exact order on isolated staging and run all concurrency/privacy/RLS tests.
- [ ] **Edge Function Verification & Deploy:** Run `deno check`, set `ALLOWED_ORIGIN` + `SITE_URL` (+ `RESEND_API_KEY`, `NEWSLETTER_FROM`), deploy `staff-admin` and `newsletter-send` to staging first, confirm `paw-nest-intake` is **not** deployed.
- [ ] **Auth & MFA Setup:** Disable public signups, set 12-char password minimum, enable TOTP MFA on all `admin` accounts, audit `auth.users`.
- [ ] **Verified Production Domain:** Supply real website URL for `VITE_SITE_URL`, update `public/robots.txt`, and rebuild `public/sitemap.xml` (currently `https://pawnest.example`).
- [ ] **Major Dependency Upgrade Plan:** Schedule compatibility-tested upgrades for `vite` (`5.4.21` → `6.4.6+`) and `react-router-dom` (`6.30.6` → `7.18.8`) to resolve critical/high advisories.
- [ ] **Owner Approval:** Explicit written approval before any Production migration, Edge Function deploy, Auth change, GitHub push/merge, or website deploy.
