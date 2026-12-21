# PawNest — Migration & Edge Function Deployment Runbook

> **WARNING:** Do **NOT** apply any step below to Production (`cwpiebaodpgyixpgxxpg`) until: (1) changes are committed/reviewed in `raihankabir99/pawnest_`, (2) DB + storage backup is verified and restore-tested on staging, (3) isolated staging dry run passes, and (4) the owner gives explicit written approval.

---

## 1. Exact SQL Migration Order

All three files are transaction-wrapped (`begin; ... commit;`), verified for even `$$` delimiters, zero trailing SQL, and zero destructive DDL:

1. `supabase/migrations/20261220090000_delivery_zone_management.sql` *(skip only if already recorded in `supabase_migrations.schema_migrations`)*
2. `supabase/migrations/20261221090000_batch1b_reliability.sql` *(drops legacy overloads — deploy updated frontend immediately after!)*
3. `supabase/migrations/20261222090000_security_grants_hardening.sql` *(revokes `TRUNCATE/TRIGGER/REFERENCES`, closes direct `anon` writes to `order_drafts` & `newsletter_signups`, adds delivery-zone advisory lock, validates `order_quote` fulfilment, adds dedup index)*

---

## 2. Edge Function Deployment (Staging First, Then Prod)

Configure required secrets before deploying (otherwise strict CORS rejects browser requests):
- `ALLOWED_ORIGIN` (comma-separated exact live domain(s), no wildcard `*`)
- `SITE_URL` (`https://<verified-live-domain>`)
- `RESEND_API_KEY`, `NEWSLETTER_FROM` (for `newsletter-send`)

```bash
deno check supabase/functions/staff-admin/index.ts
deno check supabase/functions/newsletter-send/index.ts
supabase functions deploy staff-admin --project-ref <PROJECT_REF>
supabase functions deploy newsletter-send --project-ref <PROJECT_REF>
```
**NEVER deploy `paw-nest-intake`.** Confirm in Dashboard that `paw-nest-intake` is absent.

---

## 3. Frontend Build Requirements
Build with real environment values (never commit secrets):
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`
- `VITE_SITE_URL=https://<verified-live-domain>` (updates `public/sitemap.xml`)
- Update `public/robots.txt` line 9 with the verified domain.

---

## 4. Rollback Plan
1. **Before switching traffic:** If any migration `DO $$` self-check raises, PostgreSQL rolls back the entire transaction automatically.
2. **After `20261222090000`:** Restore prior `order_quote` / `guard_delivery_zone_last_active` from `20261220090000`, drop `newsletter_deliveries_campaign_status_email_idx`, and re-create direct insert policies only if rolling back client code too.
3. **After `20261221090000`:** Restore pre-migration database backup (since legacy RPC overloads are dropped) AND redeploy previous frontend tag together.
4. **Edge Functions:** Redeploy prior tagged commit of `staff-admin` / `newsletter-send`.
