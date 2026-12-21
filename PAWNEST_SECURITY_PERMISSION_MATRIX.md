# PawNest — Security & Permission Matrix

- **Date:** 2026-12-21
- **Basis:** Prepared local migrations (`20261220090000`, `20261221090000`, `20261222090000`), `20261215090000` Storage policies, and hardened Edge Functions. **Live Production state is UNVERIFIED / BLOCKED.**

| Resource / Endpoint | `anon` (Guest) | `authenticated` (`staff`) | `authenticated` (`admin`) | `service_role` (Edge Functions) |
| --- | --- | --- | --- | --- |
| Catalog tables (`products`, `categories`, `product_variants`, `product_images`, `product_prices`) | `SELECT` published/active | `SELECT` all | Manage (RLS/RPC) | Full |
| `storage.buckets` / `storage.objects` (`catalog-images`, 5 MB, jpg/png/webp/avif) | `SELECT` public | `SELECT` | `INSERT`, `UPDATE`, `DELETE` (`is_admin()`) | Full |
| `delivery_zones` | `SELECT` active only | `SELECT` all | `SELECT`, `INSERT`, `UPDATE` (no `DELETE`/`TRUNCATE`; advisory-locked >=1 active) | Full |
| `order_drafts` (direct table) | **DENY ALL** (`20261222090000`) | `SELECT` only (direct `UPDATE` removed) | `SELECT`, `DELETE` | Full |
| `order_draft_submit(uuid, jsonb, text)` | `EXECUTE` (requires `p_guest_token`, safe projection) | `EXECUTE` | `EXECUTE` | Full |
| `order_draft_reconcile(uuid, text, text)` | `EXECUTE` (UUID + canonical phone + `p_guest_token`) | `EXECUTE` | `EXECUTE` | Full |
| `update_order_details(text, text, jsonb, text)` | `EXECUTE` (unpaid only + ref + phone + token + strict fulfilment/date) | `EXECUTE` | `EXECUTE` | Full |
| `staff_order_apply(...)` / `staff_order_create(...)` | **DENY** | `EXECUTE` (`is_staff()`, mandatory version >= 1, offline-only payment metadata) | `EXECUTE` | Full |
| `order_events` | **DENY ALL** | `SELECT` only (append-only trigger) | `SELECT` only (append-only trigger) | Insert via RPC; **UPDATE/DELETE blocked** |
| `promo_redemptions` | **DENY ALL** | **DENY** | `admin` policy | Full |
| `promo_reserve` / `promo_release` / `promo_repoint` | `EXECUTE` (canonical phone + advisory lock + token) | `EXECUTE` | `EXECUTE` | Full |
| `order_quote(jsonb, text, text, text)` | `EXECUTE` (`delivery`/`pickup` only) | `EXECUTE` | `EXECUTE` | Full |
| `inventory` / `stock_movements` / `order_stock_allocations` | **DENY** | `SELECT` audit | Admin-only stock RPCs | Full |
| `activity_log` | **DENY ALL** | `INSERT` only | `SELECT`, `INSERT` | Full |
| `newsletter_signups` (direct) | **DENY ALL** (uses `newsletter_subscribe` RPC) | **DENY** | `SELECT`, `UPDATE`, `DELETE` | Full |
| `newsletter_settings` | `SELECT` (public read preserved) | `SELECT` | `SELECT`, `UPDATE` | Full |
| `newsletter_campaigns` / `newsletter_deliveries` / `newsletter_events` | **DENY ALL** | **DENY** | `admin` | Full (`newsletter-send`) |
| `staff-admin` | **401** | **403** | Allowed (unbanned, CORS allowlist, 12-char min password) | Auth Admin API |
| `newsletter-send` | **401** | **403** | Allowed (unbanned, atomic claim, paginated, deduped, CORS allowlist) | Resend + DB |
| `paw-nest-intake` | **DO NOT DEPLOY** (`410 Gone` for `order_draft`/`stock_sync`) | **DO NOT DEPLOY** | **DO NOT DEPLOY** | **DO NOT DEPLOY** |
| `TRUNCATE`, `TRIGGER`, `REFERENCES` (all `public` tables) | **DENY** | **DENY** | **DENY** | Owner only |
