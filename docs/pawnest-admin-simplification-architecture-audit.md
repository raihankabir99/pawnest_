# PawNest — Admin Simplification and Feature Architecture Audit

Date: 2026-12-16
Scope: audit and recommendation only. No source code, migration, route, component, database or deployment was changed for this audit.

## 1. Executive summary

PawNest already has most of the required backend pieces. The store uses Supabase, guest checkout, WhatsApp ordering, two staff roles, hybrid inventory, product and category tables, store settings, content tables, bot tables, newsletter tables and activity logging.

The main gaps are not missing core tables. The main gaps are:

- No dedicated non-production Supabase Staging project exists. Phase 1.4 remains BLOCKED.
- Store settings are saved to Supabase by an admin, but the public storefront does not pull store settings at boot. Public visitors may see stale local cache.
- The Store Settings form edits English delivery-zone names and ETAs only, even though the type allows Arabic values.
- Store Settings does not yet include SEO title, SEO description, location/map, or social links.
- There is no public "Our Gallery" route, but product images already exist in `product_images`.
- Bot conversations already have an admin UI and database tables, but there is no automatic 7-day cleanup.
- Bot message ownership is not fully session-bound on public insert.
- `staff-admin` has known pagination and boolean-validation limits.
- `newsletter-send` has known concurrency, retry and pagination risks.
- The admin navigation is close to the proposed structure. It needs only small grouping changes, not a redesign.

Recommendation: keep the current architecture, reuse existing tables and components, and make only small, low-risk additions.

## 2. Current architecture snapshot

Frontend:

- React 18 + Vite + TypeScript.
- React Router routes: `/`, `/shop`, `/product/:id`, `/birds`, `/birds/:id`, `/journal`, `/journal/:slug`, `/cart`, `/wishlist`, `/about`, `/contact`, `/admin/*`, `/unsubscribe`.
- Admin is one route, `/admin/*`, with section selection inside `src/pages/Admin.tsx`.
- Admin navigation groups are defined in `src/components/admin/AdminNav.tsx`.

Backend:

- Supabase PostgreSQL, Supabase Auth, Row Level Security.
- Two roles only: `admin` and `staff`, stored in `auth.users.app_metadata.role`.
- `is_admin()` and `is_staff()` SQL helpers enforce roles on the server.
- `staff-admin` Edge Function manages staff accounts with the service role.
- `newsletter-send` Edge Function sends campaigns.
- `paw-nest-intake` remains dormant and must not be deployed.

Data model style:

- Local-first cache for kiosk/offline use.
- Supabase is the shared copy.
- Hybrid inventory uses product mode or variant mode, never both.
- Guest orders and WhatsApp-only ordering are preserved.
- No customer accounts or online payment gateway.

## 3. Feature group classification

### A. Essential backend — required

| Feature | Status | Notes |
|---|---|---|
| Product management | Existing | `products`, options, variants, images, categories. Admin UI exists in `ProductPricing`. |
| Category management | Existing | `categories`, `product_categories`. |
| Product-level and variant-level stock | Existing | `inventory`, `stock_movements`, allocations, triggers/RPC. |
| Admin login | Existing | Supabase Auth + `app_metadata.role = admin`. |
| Staff login | Existing | Supabase Auth + `app_metadata.role = staff`. |
| Guest order management | Existing | `order_drafts`, `order_draft_lines`, `order_stock_allocations`. |
| WhatsApp order handoff | Existing | Order draft + WhatsApp link; no payment gateway. |
| Delivery and pickup management | Existing | Order fields plus `store_settings.deliveryZones`. |
| Store settings | Existing, needs small improvements | One `store_settings` row with JSON. |

### B. Useful features — keep existing, improve later

| Feature | Status | Notes |
|---|---|---|
| Promotions and coupons | Existing | Promo tables and `PromoManager`. |
| Customer reviews and Q&A | Existing | `product_reviews`, `product_questions`, `ModerationPanel`. |
| Care Journal | Existing | `care_articles`, `ContentStudio`. |
| Newsletter | Existing, with known risks | `newsletter_signups`, campaigns, deliveries, settings, `newsletter-send`. |
| Activity log | Existing | `activity_log`, append-only, admin read. |
| Basic analytics | Existing | `AnalyticsPanel`, derived data. |

### C. Store customization and additional requirements

| Requirement | Status | Notes |
|---|---|---|
| Store phone number | Existing | `store_settings.settings_json.phone`. |
| WhatsApp number | Existing | `store_settings.settings_json.whatsapp`. |
| Contact information | Existing | Email, address, opening hours. |
| Store address and location | Partial | Address exists. No map/location field yet. |
| Business hours | Existing | `openingHours` as one text value. |
| Gallery image uploads | Partial | Product images exist. No standalone gallery-only image table. |
| SEO title | Partial | Product and category SEO fields exist. Store-level SEO does not. |
| SEO description | Partial | Product and category SEO fields exist. Store-level SEO does not. |
| Staff account creation and management | Existing | `staff-admin` Edge Function + `StaffAccounts`. |
| Bot conversation history | Existing UI, cleanup missing | `bot_conversations`, `bot_messages`, admin `Bot` tab. |
| Bot conversation retention and deletion | Partial | Manual delete exists. Automatic 7-day cleanup does not. |

## 4. Store settings audit

### Current database location

Table: `public.store_settings`

Columns:

- `id text primary key default 'global'`
- `settings_json jsonb not null default '{}'`
- `updated_at timestamptz`
- `updated_by uuid references auth.users`

RLS:

- Public read.
- Admin-only insert and update.
- No staff write.

The settings are stored as one JSON object. This is suitable for a small shop and avoids duplicate settings tables.

### Current Admin UI location

- Route: `/admin/settings`
- Component: `src/components/admin/StoreSettingsPanel.tsx`
- Nav item: "Store settings" under System.

### Field audit

| Field | DB location | Admin UI | Persists to Supabase | Public website reflects changes | Arabic/English support | Validation | Staff can edit? |
|---|---|---|---|---|---|---|---|
| Store name | `settings_json.storeName` | Yes | Yes, if admin signed in | Only through local cache; no public pull at boot | Single text value | None beyond trim | No |
| Logo URL/path | `settings_json.logoUrl` | Yes | Yes, if admin signed in | Only through local cache | Single value | None | No |
| WhatsApp | `settings_json.whatsapp` | Yes | Yes, if admin signed in | Only through local cache | Single value | Required, non-empty | No |
| Phone | `settings_json.phone` | Yes | Yes, if admin signed in | Only through local cache | Single value | Required, non-empty | No |
| Email | `settings_json.email` | Yes | Yes, if admin signed in | Only through local cache | Single value | Browser email input only | No |
| Address | `settings_json.address` | Yes | Yes, if admin signed in | Only through local cache | Single text value | None | No |
| Opening hours | `settings_json.openingHours` | Yes | Yes, if admin signed in | Only through local cache | Single text value | None | No |
| Delivery zones | `settings_json.deliveryZones` | Yes | Yes, if admin signed in | Only through local cache | Zone name and ETA support EN and AR in type, but UI edits English only | English name required; fee >= 0 | No |
| Store-level SEO title | Not present | No | No | No | Not applicable | Not applicable | No |
| Store-level SEO description | Not present | No | No | No | Not applicable | Not applicable | No |
| Location/map | Not present | No | No | No | Not applicable | Not applicable | No |
| Social links | Not present | No | No | No | Not applicable | Not applicable | No |

### Store settings findings

1. The data model is good: one JSON row, admin-only writes, public read.
2. Do not create a second settings table.
3. Store-level SEO, location and social links should be added as optional fields inside `settings_json`, not as new columns or tables.
4. Delivery zone Arabic values should be editable in the same form, or the admin should be told that Arabic values are fixed defaults.
5. Public visitors do not automatically receive store settings on page load. `pullStoreSettings()` exists, but it is called during admin refresh, not during public app startup. Add a small call in the public app startup if immediate public updates are required.
6. Opening hours is a free-text field. Keep it simple. Do not build a complex schedule editor unless needed.

### Recommendation

Keep one centralized Store Settings area. Extend the existing `StoreSettingsPanel` and the existing `StoreSettings` type. Add optional fields only when the owner needs them:

- `seoTitle`
- `seoDescription`
- `locationUrl` or `mapUrl`
- `socialLinks`
- Arabic values for opening hours and delivery zones

No new table is needed.

## 5. Bot conversation history system

### Current implementation

Database tables already exist:

`public.bot_conversations`

- `id`, `created_at`, `updated_at`
- `session_key` (unique)
- `page_path`
- `needs_human`
- `resolved`
- `summary`

`public.bot_messages`

- `id`, `conversation_id`, `created_at`
- `sender` (`user`, `bot`, `system`)
- `text`
- `meta_json`
- Foreign key to `bot_conversations` with `on delete cascade`

Current RLS after the two-role migration:

- Public can insert conversations and user messages.
- Admin can select, insert, update and delete conversations.
- Admin can select, insert and delete messages.
- Staff has no access to bot conversations or messages.

Admin UI:

- `src/components/admin/Bot.tsx` has a "Conversations" tab.
- It lists conversations by last activity.
- It shows full transcripts.
- It can mark a conversation resolved.
- It can delete one conversation.
- It can clear all conversations.
- It can export transcripts to CSV.

### What is missing

- No automatic deletion after 7 days.
- No retention status display.
- No bulk delete by date or status.
- No explicit retention timestamp. `updated_at` can serve as last activity.
- Public insert policy checks that the conversation exists, but does not verify that the visitor owns that conversation. A visitor who knows a conversation ID could insert messages into another conversation.

### Recommended architecture

Keep the existing tables. Do not create a new conversation history system.

Use `updated_at` as the last-activity timestamp. It is already updated by `bot_conversations_touch`.

Retention rule:

- Delete a conversation when `updated_at < now() - interval '7 days'`.
- Cascade delete removes its messages.

Manual deletion:

- Keep the existing single-conversation delete button.
- Add multi-select deletion only if needed. For a small shop, single delete plus "clear all" is enough.
- Manual deletion must work even if automatic cleanup has not run.

Cleanup mechanism:

- Prefer a PostgreSQL function plus `pg_cron`, because deletion is simple and needs no Edge Function.
- If `pg_cron` is not available, use one Supabase scheduled Edge Function. Do not add a new general-purpose function unless needed.
- The cleanup function must be idempotent. Running it twice must not fail or delete extra rows.

Recommended SQL function shape:

```sql
create or replace function public.cleanup_expired_bot_conversations()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  deleted_count integer;
begin
  delete from public.bot_conversations
  where updated_at < now() - interval '7 days';
  get diagnostics deleted_count = row_count;
  return deleted_count;
end;
$$;
```

Scheduling:

- Run once per day.
- Keep the schedule in the database if `pg_cron` is available.
- Log the deleted count in the activity log only if the owner wants audit history. For privacy, logging only a count is enough.

Privacy:

- Do not store visitor name, email, phone or account ID in bot conversations.
- Current schema stores only session key, page path, messages and status. Keep this.
- Session keys should remain random and non-personal.
- Admin-only access is correct. Staff should have no access unless the owner explicitly wants read-only access. Keeping staff out reduces privacy risk.
- Hiding the UI is not enough. RLS must remain admin-only.

Security improvement:

- Add a session-verified RPC for public user messages, similar to `append_bot_message`.
- The RPC should check that the conversation ID and session key match before inserting a user message.
- This prevents cross-conversation message injection.

Retention display:

- Show "Expires in X days" or "Expired, cleanup pending" in the admin conversation list.
- Base the display on `updated_at + 7 days`.

## 6. New "Our Gallery" page

### Current state

There is no `/gallery` route.

Product images already exist in `public.product_images`:

- `id`
- `product_id`
- `url`
- `storage_path`
- `alt_en`
- `alt_ar`
- `sort_order`
- `is_primary`

Products have a `status` field with values such as `draft`, `active` and `archived`.

### Recommendation

Add one public route, `/gallery`, between Care Journal and Our Story in the navigation. Reuse existing product images. Do not duplicate image records.

Gallery behavior:

- Show images from products with `status = 'active'`.
- Use the primary image when available; otherwise use the first image by `sort_order`.
- Skip products without a valid image.
- Each image links to the existing product route, `/product/:id`.
- Use an obvious "View Product" action.
- Keep the existing design system.
- Use a responsive grid.
- Avoid heavy animation libraries.

Gallery management:

- First version: read-only product gallery. No new table.
- If the owner later needs standalone promotional images, create a separate `gallery_images` table with clear fields:
  - `id`, `url`, `storage_path`, `alt_en`, `alt_ar`, `sort_order`, `is_visible`, `caption_en`, `caption_ar`, `created_at`, `updated_at`, `updated_by`
- Do not mix standalone gallery images with `product_images`.

Reason for separation:

- Product images belong to products and follow product status.
- Standalone promotional images have their own lifecycle and captions.

## 7. Staff account management audit

### Current implementation

- Frontend: `src/components/admin/StaffAccounts.tsx`
- Backend: `supabase/functions/staff-admin/index.ts`
- Roles: `admin` and `staff` only.
- Admin can list, create, activate/deactivate and change role.
- Staff cannot create admin through the UI because the staff section is admin-only.
- Service role stays in the Edge Function.

### Security status

Good:

- No public customer registration.
- No frontend service-role key.
- Role changes go through a server-side function.
- Admin-only UI and role checks.

Known issues from prior audits:

- `staff-admin` only inspects the first 200 Auth users. At scale, last-owner protection may be incomplete.
- `setActive` treats missing or non-boolean `active` as false.
- No new roles are needed.

### Recommendation

Keep the existing `staff-admin` function. Fix the known issues before production:

1. Paginate all Auth users when checking last-owner protection.
2. Require an explicit boolean for `active`.
3. Keep roles limited to `admin` and `staff`.

Do not add a separate staff management Edge Function.

## 8. Admin dashboard architecture comparison

### Current navigation groups

From `src/components/admin/AdminNav.tsx`:

- Overview
- Operations: Order desk
- Catalogue: Products & pricing
- Marketing: Promo codes, Email subscribers
- Content: Homepage, Journal/About/FAQ
- Customer care: Reviews & Q&A
- Automation: Aseel bot, Bird bot
- System: Staff & roles, Store settings, Business analytics, Activity log, Backup & export

### Proposed grouping from the master prompt

- Dashboard: Overview, Basic Analytics, Recent Orders
- Store Management: Products, Categories, Inventory, Orders, Delivery and Pickup
- Content Management: Care Journal, Product Gallery, Our Story, Reviews & Q&A, Promotions
- Communication: Bot Conversation History, Newsletter
- Store Configuration: Contact Information, Phone and WhatsApp, Store Information, SEO Settings, Gallery Settings
- Team Management: Staff Accounts
- System: Activity Log, Backup/Export

### Comparison

The current structure already matches most of the proposal. The differences are small.

Recommended minimal changes:

1. Add "Our Gallery" under Content, after Care Journal.
2. Keep "Bot Conversation History" inside the existing Aseel bot tab, or add a separate nav item under Communication only if the owner wants faster access.
3. Keep Store Settings as one panel. Add optional SEO, location and social fields there.
4. Keep Delivery and Pickup inside Order Desk and Store Settings. Do not create a separate page unless the owner asks for it.
5. Keep Inventory inside Products & Pricing or add a small inventory filter/tab there. Do not create a separate top-level page unless needed.
6. Keep Analytics where it is, or move it near Overview. Either is acceptable.

No dashboard redesign is recommended.

## 9. Database and backend mapping

| Feature | Existing implementation | Required change | New table needed? | Priority |
|---|---|---|---|---|
| Product management | `products`, `product_categories`, `product_options`, `product_option_values`, `product_variants`, `product_images` | Admin CRUD UI already exists; keep as is | No | High |
| Category management | `categories`, `product_categories` | Keep as is | No | High |
| Stock management | `inventory`, `stock_movements`, `order_stock_allocations`, triggers/RPC | Keep hybrid model; no direct stock writes | No | High |
| Admin login | Supabase Auth + `app_metadata.role` | Keep two-role model | No | High |
| Staff login | Supabase Auth + `app_metadata.role` | Keep two-role model | No | High |
| Guest orders | `order_drafts`, `order_draft_lines`, allocations | Keep guest flow and WhatsApp handoff | No | High |
| WhatsApp handoff | Order draft + WhatsApp link | Keep | No | High |
| Delivery and pickup | Order fields + `store_settings.deliveryZones` | Keep | No | High |
| Store settings | `store_settings` JSON row | Add optional fields in JSON; add public pull at boot | No | Medium |
| Promotions/coupons | Promo tables + `PromoManager` | Keep; improve later | No | Medium |
| Reviews and Q&A | `product_reviews`, `product_questions` | Keep; moderation exists | No | Medium |
| Care Journal | `care_articles` | Keep bilingual draft/publish flow | No | Medium |
| Newsletter | `newsletter_signups`, campaigns, deliveries, settings | Fix concurrency, retry and cap risks before campaigns | No | Medium |
| Activity log | `activity_log` | Keep append-only design | No | Medium |
| Basic analytics | Derived from orders and other data | Keep lightweight | No | Low |
| Bot conversations | `bot_conversations`, `bot_messages` | Add retention cleanup and session-verified public message RPC | No | Medium |
| Staff accounts | Supabase Auth + `staff-admin` | Fix pagination and boolean validation | No | High |
| Our Gallery page | `product_images` + `products.status` | Add route and nav item only | No for product gallery; optional `gallery_images` later for standalone images | Medium |
| Our Story/site content | `site_content` | Keep | No | Low |
| Store-level SEO | Not present | Add optional fields to `store_settings.settings_json` | No | Low |
| Location/map | Not present | Add optional field to `store_settings.settings_json` | No | Low |
| Social links | Not present | Add optional field to `store_settings.settings_json` | No | Low |

## 10. Cost and maintenance review

The store is small. The architecture should stay simple.

Recommendations:

- Keep one Supabase project per environment. Production and staging must remain separate.
- Keep only two roles: `admin` and `staff`.
- Keep local-first cache for offline kiosk use.
- Keep Supabase as the shared source of truth.
- Use PostgreSQL RLS as the main security layer.
- Use one Edge Function for staff account management. Do not add another unless required.
- Use SQL plus `pg_cron` for bot conversation cleanup if available. Do not add a separate cleanup service.
- Use the existing `product_images` table for the product gallery. Do not duplicate image records.
- Keep store settings in one JSON row. Do not create a settings table per feature.
- Keep analytics lightweight and derived from existing tables.
- Avoid queues, Redis, microservices, or extra databases.

For each proposed background job or Edge Function:

| Item | Why needed | Existing or new? | Recommendation |
|---|---|---|---|
| Bot conversation cleanup | Required by 7-day retention | New SQL function, scheduled daily | Use `pg_cron` or one scheduled Edge Function. Keep it idempotent. |
| Staff account management | Admin-only staff creation | Existing `staff-admin` Edge Function | Keep and fix known limits. |
| Newsletter sending | Campaign delivery | Existing `newsletter-send` Edge Function | Fix concurrency and retry risks before use. |
| Store settings pull | Public site updates | Existing `pullStoreSettings()` | Call it during public app startup. |

## 11. Recommended minimal change order

1. Create or confirm a dedicated Supabase Staging project and rerun Phase 1.4.
2. Fix `staff-admin` pagination and boolean validation.
3. Fix `newsletter-send` atomic claim, retry idempotency and subscriber pagination.
4. Add automatic 7-day bot conversation cleanup.
5. Add session-verified public bot message RPC.
6. Add `pullStoreSettings()` to public app startup.
7. Extend Store Settings JSON and UI for Arabic zone values and optional SEO/location/social fields.
8. Add `/gallery` route and navigation item using existing product images.
9. Add optional standalone `gallery_images` table only if the owner needs promotional images.

## 12. What not to do

- Do not redesign the dashboard.
- Do not add customer accounts or online payments.
- Do not add a second settings table.
- Do not duplicate product image records for the gallery.
- Do not add new roles.
- Do not deploy `paw-nest-intake`.
- Do not expose the service-role key in frontend code.
- Do not treat hiding the bot history UI as security.
- Do not apply production migrations without owner approval, backup verification and a maintenance plan.

## 13. Audit-only statement

This document is an audit and architecture recommendation only. No implementation was performed. No source code, migration, database object, route, component, environment variable, deployment or commit was changed by this audit.