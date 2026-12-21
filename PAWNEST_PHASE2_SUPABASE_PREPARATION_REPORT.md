# PawNest — Phase 2 Supabase Production Preparation Report

- **Date:** 2026-12-21
- **Expected Production Project:** `cwpiebaodpgyixpgxxpg` (`eu-central-1`) — **NOT MODIFIED**
- **Actual Live Connection Status in This Container:** **UNAVAILABLE / UNVERIFIED.** No Supabase env vars (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_URL`, `SUPABASE_ACCESS_TOKEN`), `.env*` files (only `.env.example`), `supabase` CLI, or `psql` exist here. Live schema introspection, deployed RLS verification, Storage bucket inspection, and live backup/PITR checks are **BLOCKED**.
- **Prepared Local Migrations (NOT APPLIED):**
  1. `supabase/migrations/20261220090000_delivery_zone_management.sql` (`$$=8`, `tx=1/1`, ends with `commit;`)
  2. `supabase/migrations/20261221090000_batch1b_reliability.sql` (`$$=40`, `tx=1/1`, ends with `commit;`)
  3. `supabase/migrations/20261222090000_security_grants_hardening.sql` (`$$=14`, `tx=1/1`, ends with `commit;`)

---

## 1. Static Audit of All 19 Migrations (41 `public` Tables)

- **Transactions & Syntax Structure:** Automated scan verified **all 19 SQL files** have even `$$` counts, balanced `begin;`/`commit;` pairs, and zero trailing SQL after `commit;`. (Fixed a duplicate tail fragment in `20261221090000` caught by this check.)
- **`SECURITY DEFINER` `search_path` Audit:** Automated scan verified **75 out of 75** `SECURITY DEFINER` functions across all 19 migrations explicitly declare `set search_path = ...`.
- **Destructive DDL Scan:** Zero `DROP TABLE`, `TRUNCATE TABLE`, `DROP SCHEMA`, or `DROP COLUMN` statements across all 19 migrations.
- **Idempotency / Duplicate Execution Review:**
  - `20261220090000`: uses `add column if not exists`, `drop constraint if exists`, `drop trigger if exists`, `drop policy if exists`. Safe on re-run.
  - `20261221090000`: uses `add column if not exists`, safe `DO` block to upgrade `order_events` uniqueness, `drop constraint/trigger/policy/function if exists`. Safe on re-run.
  - `20261222090000`: revokes are idempotent; `create index if not exists`; checks prerequisite `order_draft_submit(uuid,jsonb,text)`. Safe on re-run.
- **Historical Project Ref Warning:** `20261207140000_storefront_features.sql` and `20261208050000_vet_clinics_verification_hardening.sql` contain header comments referencing old project `ltzxgqtougmuvukqrtuz`. Review `supabase_migrations.schema_migrations` in Production before applying anything.

---

## 2. Storage Bucket & Policies Review

From `supabase/migrations/20261215090000_catalog_and_hybrid_inventory.sql` (lines 1339–1366):
- Bucket: `catalog-images` (public read, `5242880` bytes = 5 MB limit, MIME allowlist: `image/jpeg`, `image/png`, `image/webp`, `image/avif`).
- Policies on `storage.objects`:
  - `catalog_images_public_read`: `SELECT` to `anon, authenticated` scoped to `bucket_id = 'catalog-images'`.
  - `catalog_images_admin_insert` / `update` / `delete`: `authenticated` with `public.is_admin()` only.
- **Live check required (BLOCKED):** Confirm actual Production bucket settings, absence of unexpected public buckets, and storage object backup export.

---

## 3. Inventory Triggers, Delivery Zones & Promo Functions

- **Inventory (`20261215091000` & `20261217091000`):**
  - Triggers on `order_drafts`: `order_drafts_capture_lines`, `order_drafts_stock_lifecycle`, `order_drafts_protect_snapshot`, `order_drafts_guard_status`.
  - `order_drafts_protect_snapshot` protects commercial snapshot fields while allowing `update_order_details` to edit `customer_name`, `notes`, `delivery_*`, `pickup_*`, and `updated_at`.
  - Stock adjustment RPCs (`inventory_adjust_stock`, `inventory_set_stock`, `inventory_set_low_stock_threshold`, `inventory_bulk_adjust`) are admin-only.
- **Delivery Zones (`20261220090000` + `20261222090000`):**
  - Preserves 4 verified zones (`al-ahsa`, `eastern`, `riyadh`, `jeddah`).
  - `guard_delivery_zone_last_active()` now acquires `pg_advisory_xact_lock(hashtext('delivery_zones_active_guard'))` to prevent concurrent deactivation of the final two active zones.
  - `order_quote()` rejects invalid `p_fulfilment` values explicitly (`invalid_fulfilment`).
- **Grants Hardening (`20261222090000`):**
  - Revokes `TRUNCATE`, `TRIGGER`, `REFERENCES` on all `public` base tables from `public, anon, authenticated`.
  - Revokes direct `anon` privileges on `promo_redemptions`, `order_events`, `order_draft_lines`, `order_stock_allocations`, `stock_movements`, `activity_log`, `newsletter_campaigns`, `newsletter_deliveries`, `newsletter_events`, `order_drafts`, and `newsletter_signups` (when RPC exists).
  - Preserves `newsletter_settings` `anon` `SELECT` for storefront public settings.

---

## 4. Admin Auth & MFA Setup Instructions (Owner Action Required)

Live Auth settings could **NOT** be inspected (**BLOCKED**). Owner must complete in Supabase Dashboard (`cwpiebaodpgyixpgxxpg` → Authentication):
1. Disable public email signup and anonymous sign-ins (accounts created only via `staff-admin`).
2. Set Auth minimum password length to **12 characters** (matches hardened `staff-admin` & `StaffAccounts.tsx`).
3. Enable **TOTP MFA** and require enrollment for every `admin` account (recommended for `staff` too).
4. Keep at least **two active `admin` accounts** or a documented break-glass recovery owner.
5. Audit `auth.users`: remove test/shared accounts and verify `app_metadata.role` is strictly `'admin'` or `'staff'`.
6. Verify refresh-token reuse detection and short access-token expiry.
7. Set `ALLOWED_ORIGIN` and `SITE_URL` Edge Function secrets before deploying `staff-admin` / `newsletter-send`.

---

## 5. Backup, Storage Export & Recovery Plan

Live backup/PITR status is **BLOCKED / UNVERIFIED**.
1. **Database Backup:** Confirm Pro plan daily backups & PITR status in Dashboard. Immediately before migrations, take a manual backup and export `pg_dump --format=custom --no-owner --no-acl` stored encrypted offline.
2. **Storage Asset Backup:** Export all objects from bucket `catalog-images` using Supabase CLI / S3-compatible sync or Dashboard export alongside a manifest of object paths + sizes.
3. **Restore Drill (Staging Only):** Restore DB dump and `catalog-images` objects into an **isolated staging project** (never Production) and verify row counts (`order_drafts`, `products`, `product_variants`, `inventory`, `delivery_zones`, `promo_codes`, `promo_redemptions`, `order_events`).
4. **Recovery Checklist:** Verify RLS policies, function counts, `catalog-images` public image loading, and confirm RPO/RTO targets with the owner.
5. **Migration Rollback:** See `PAWNEST_MIGRATION_DEPLOYMENT_RUNBOOK.md` §5.
