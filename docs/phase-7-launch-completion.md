# Phase 7 — Launch completion and manual acceptance checklist

Status date: 2026-12-17.

**No Production database, data, Storage object, deployment or git history was
changed.** The two prepared migrations have **not** been applied. Live Admin,
Staff, RLS, Storage, order and inventory tests have **not** been executed.

## 1. Completed code and documentation work

| Area | Change | Main files |
| --- | --- | --- |
| Store settings | Public storefront now pulls saved settings on boot. Footer, header brand, contact page, home/visit hours, address, phone, email, delivery zones, social links, SEO title/description and WhatsApp links read the shared settings. | `src/App.tsx`, `src/lib/storeSettings.ts`, `src/lib/whatsapp.ts`, `src/components/layout/Navbar.tsx`, `src/components/layout/Footer.tsx`, `src/pages/Contact.tsx`, `src/components/home/VisitConcierge.tsx` |
| Public catalogue | Fallback now records a reason (`not_configured`, `empty`, `mapping`, `error`). Any failed catalogue query becomes an explicit error. A visible bilingual notice shows the fallback reason and backend detail instead of hiding it. | `src/lib/catalog.ts`, `src/components/ui/CatalogStatusNotice.tsx`, `src/App.tsx` |
| Gallery | Public Gallery keeps using only Studio-approved images when the live catalogue is active. An explicit empty state appears when no image is approved yet. Fallback images remain clearly marked by the catalogue notice. | `src/pages/Gallery.tsx`, `src/lib/catalog.ts` |
| Stock permissions | Prepared migration makes all four public stock RPCs Admin-only. Frontend Product Manager remains owner-only. | `supabase/migrations/20261217091000_admin_only_stock_functions.sql`, rollback file, `src/pages/Admin.tsx` |
| Variant quote pricing | Server quote per-line prices are parsed and matched by variant ID and selected options, so two sizes of one product keep different prices in the WhatsApp summary and saved price snapshot. | `src/lib/productDiscounts.ts`, `src/lib/orderWorkflow.mjs`, `src/lib/orderWorkflow.d.mts`, `src/lib/orderWorkflow.d.ts`, `src/pages/Cart.tsx` |
| Safe image deletion | Product delete, image delete and image replace check whether another image row still uses the same Storage path. Shared or unverifiable files are kept with a warning. | `src/lib/productAdmin.ts` |
| Customer copy | Removed prototype wording, removed visual payment badges and corrected payment wording in English and Arabic. Payment remains WhatsApp or showroom only. | `src/i18n/translations.ts`, `src/i18n/ar.ts`, `src/components/layout/Footer.tsx` |
| Verification | Added focused local tests for settings boot, quote line pricing, Admin-only stock SQL, shared-file checks, fallback state and copy cleanup. | `src/lib/catalogAdmin.test.mjs` |
| Migration docs | Updated migration, backup, verification and rollback plan for both migrations. | `docs/phase-6-catalog-migration-plan.md` |

## 2. Build and automated checks actually run

Commands run in the chat workspace on 2026-12-17:

| Check | Result |
| --- | --- |
| `npm run typecheck` | PASS |
| `npm test` | PASS — 233 passed, 0 failed |
| `npm run build` | PASS — Vite build completed; only the existing large-chunk warning |
| Lint | NOT TESTED — no lint script or config exists |
| SQL execution | NOT RUN — applying SQL is prohibited without owner approval |

The test suite is local Node testing. Supabase calls in those tests are mocked
or statically inspected, not live database calls.

## 3. Browser checks actually run

Environment: local Vite preview at the chat preview hostname. Storefront
catalogue data came from the static fallback because Production catalogue rows
are empty.

| Check | Result |
| --- | --- |
| Desktop routes: `/`, `/shop`, `/product/majlis-flight-aviary`, `/birds`, `/journal`, `/gallery`, `/cart`, `/wishlist`, `/about`, `/contact`, `/admin`, `/unsubscribe`, unknown route | 13 routes loaded. No page errors, broken images or horizontal overflow at 1440px. |
| Tablet and mobile routes: `/`, `/shop`, `/gallery`, `/contact`, `/cart` at 390px and 768px in English and Arabic | 20 viewport/language checks passed after waiting for lazy gallery/catalogue load. No overflow, broken images or page errors. Arabic pages had `lang="ar" dir="rtl"`. |
| Fallback notice | Visible on every public route checked: "No products are published in the live catalogue yet. The storefront is showing the local fallback catalogue. No active products are published in Supabase." Arabic notice also present. |
| Gallery | 21 static fallback tiles loaded at mobile and tablet sizes; Arabic RTL rendered. Empty approved-image state is covered by static test only, not by a live Supabase run. |
| Copy and payment | No "prototype" wording and no payment brand badges found on rendered public pages. Accurate WhatsApp/showroom payment text present in English and Arabic. |
| Mocked store settings boot (new page, remote response intercepted) | Remote payload applied: store name, address, hours, phone, email, social link, SEO title, meta description and `wa.me` number all changed on Home/Contact. This is a **mocked browser test**, not a live Supabase test. |
| Cart with all `/rest/v1/**` calls blocked | Added "Majlis Flight Tower — Oak & Brass Aviary". Quantity 1 → 2 changed SAR 4,850 → SAR 9,700. Remove emptied the bag. No Production request was made. |
| Guest checkout / WhatsApp handoff | Verified in the earlier audit and unchanged in this phase: validation, one local unpaid order, WhatsApp reference and duplicate-click reuse. Not re-run live against Supabase. |
| Live Supabase Admin/Staff flows | NOT TESTED |

## 4. Migration readiness

| File | Purpose | Ready? | Applied? |
| --- | --- | --- | --- |
| `supabase/migrations/20261217090000_catalog_gallery_and_admin.sql` | Add `visible_in_gallery` default false, unique `(product_id, url)`, unique non-null `storage_path`, Gallery index | Yes — reviewed additive SQL; syntax/execution not run | No |
| `supabase/rollback/20261217090000_catalog_gallery_and_admin.rollback.sql` | Drop only the added indexes and column | Yes | Not applicable |
| `supabase/migrations/20261217091000_admin_only_stock_functions.sql` | Replace four stock RPCs with Admin-only checks; keep grants and behaviour | Yes — reviewed against `20261215090000` definitions; syntax/execution not run | No |
| `supabase/rollback/20261217091000_admin_only_stock_functions.rollback.sql` | Restore original `is_staff()` function bodies | Yes | Not applicable |

Both migrations require explicit owner approval and a verified backup. Apply
`20261217090000` first, then `20261217091000`. Full backup, verification and
rollback steps are in `docs/phase-6-catalog-migration-plan.md`.

## 5. Supabase tests actually performed

### This phase

- None. No SQL was applied, no Supabase login was used, no Admin account was
  signed in, and no Production row or Storage object was changed.
- The browser cart test blocked all `/rest/v1/**` calls.
- The settings boot browser test intercepted and mocked the `store_settings`
  response.

### Earlier read-only evidence carried forward

- The 14 earlier migrations were recorded in Production.
- `products`, `categories` and `product_images` had 0 rows.
- `product_images` had no `visible_in_gallery` column.
- Duplicate URL and storage-path checks returned 0 rows.
- `catalog-images` existed as a public bucket with a 5 MiB limit and
  JPEG/PNG/WebP/AVIF allowlist with owner-only write policies.

### Not tested against live Supabase

- Applying either prepared migration or running its rollback.
- Real Admin and Staff sign-in/logout and role claims.
- RLS and Storage policy enforcement for each role.
- Product, category, image, variant and stock CRUD through the live app.
- Gallery approval and duplicate-index rejection.
- Live order creation, stock deduction, cancellation release and price quotes.
- Cross-device persistence of Store Settings.

## 6. Remaining blockers

1. **Prepared migrations are not applied.** Gallery approval field is absent;
   Staff still passes the old `is_staff()` stock checks until migration 2 is
   applied.
2. **Production catalogue is not populated.** Without active products,
   categories, images, variants and opening inventory, the storefront shows the
   static fallback (now visibly) and live order inserts are expected to fail
   product validation.
3. **Live Admin, Staff, RLS, Storage, order and inventory flows are unverified.**
   Launch must wait for the manual acceptance checklist below to pass on the
   real Supabase project.

## 7. Manual Admin and Staff acceptance checklist

Run this checklist after the backup, migrations and catalogue import. Record
the tester, date, account and result for each line. Do not mark a line passed
without observing the result in the live app and Supabase.

### A. Admin login and logout

- [ ] Open `/admin` in a fresh browser profile. Confirm the Admin sign-in form appears and no local passcode bypass exists.
- [ ] Sign in with an account whose `app_metadata.role` is `admin`. Confirm the owner navigation shows every tab, including Products, Settings, Staff, Activity and Backup.
- [ ] Refresh the page. Confirm the Admin session remains signed in.
- [ ] Sign out. Confirm `/admin` returns to the sign-in screen and the protected tabs are gone.

### B. Staff login and logout

- [ ] Sign in with an account whose `app_metadata.role` is `staff`. Confirm only Desk and Orders tabs are available.
- [ ] Open `/admin` section URLs for Products, Settings, Staff, Content, Marketing and Backup. Confirm Staff cannot open or use these sections.
- [ ] Sign out. Confirm the desk locks and a reload does not restore access.

### C. Admin-only product and image management

- [ ] Create a draft product with a valid ID and SKU. Confirm it saves and does not appear on `/shop`.
- [ ] Try to publish the product with no image. Confirm publishing is refused.
- [ ] Upload JPEG, PNG, WebP and AVIF images under 5 MB. Confirm previews appear and each image is added.
- [ ] Try an unsupported file type and a file over 5 MB. Confirm both are refused before upload.
- [ ] Reorder images with Up/Down. Confirm order changes after reload.
- [ ] Set a different image as Primary. Confirm only one Primary remains and the storefront uses it first.
- [ ] Replace an image. Confirm the new file appears and the old unshared Storage object is removed.
- [ ] Delete a product image. Confirm the row is removed and its Storage object is removed when no other row uses that path.
- [ ] Confirm a Storage object referenced by another image row is kept and a warning is shown instead of deleting it.
- [ ] Publish the completed product. Confirm it appears on `/shop` after Admin refresh without a manual browser reload, and its `/product/<id>` page loads.
- [ ] Unpublish and archive the product. Confirm it disappears from public `/shop`, search and product URL.
- [ ] Try to delete a product used by an order. Confirm deletion is refused and the archive option is advised.
- [ ] Create a category, edit it, hide it and archive/restore it. Confirm public filters follow visible/archived state.
- [ ] Try to delete a category used by a product. Confirm deletion is refused.
- [ ] Open Gallery approval. Confirm "Show in Gallery" appears only after migration 1 is applied.
- [ ] Approve one image. Confirm only that approved image appears on `/gallery`. Remove approval and confirm it disappears.
- [ ] Attempt to create a duplicate `(product_id, url)` or duplicate Storage path. Confirm the database unique index refuses it.

### D. RLS and Storage restrictions

- [ ] Using a Staff session, attempt to insert/update/delete a product, category, image row, variant or inventory row through the API. Confirm each write is refused by RLS or permissions.
- [ ] Using a Staff session, attempt to upload, replace or delete an object in `catalog-images`. Confirm Storage refuses it.
- [ ] Using an anonymous session, attempt any catalogue or Storage write. Confirm refusal.
- [ ] Confirm public read access returns active products and public image files only; draft/archived products and non-public rows are not readable publicly.
- [ ] Using an Admin session, confirm authorised catalogue and Storage writes succeed.

### E. Staff order desk permissions

- [ ] Staff can open Desk and Orders and view order work.
- [ ] Staff can move an order through the allowed statuses, record in-store payment and cannot make an invalid status jump.
- [ ] Staff cannot delete an order, change store settings, manage products, read customer enquiry records, view analytics or manage Staff accounts.
- [ ] Admin can perform these owner-only actions. Confirm the database enforces the same split, not only hidden buttons.

### F. Inventory adjustment permissions

- [ ] As Admin, adjust product-level stock up and down with a reason. Confirm new quantity, movement record and storefront stock update.
- [ ] As Admin, adjust each variant-level stock item with a reason. Confirm only that variant changes.
- [ ] Try to reduce stock below zero. Confirm the database refuses it and quantity does not go negative.
- [ ] Switch a product between product-level and variant-level modes only under the documented zero-stock/unpublished rules. Confirm invalid switches are refused.
- [ ] As Staff, call `inventory_adjust_stock`, `inventory_set_stock`, `inventory_set_low_stock_threshold` and `inventory_bulk_adjust` through the API. Confirm each returns `42501 Not authorized` after migration 2.
- [ ] Confirm Staff has no Products tab or stock control in the UI.
- [ ] As Admin, confirm opening stock, set stock, low-stock threshold and bulk adjust work and create movement rows.
- [ ] Confirm Staff cannot modify `stock_movements`; history remains read-only and immutable.

### G. Orders and inventory lifecycle

- [ ] As a guest, add a product-level item and a variant-level item to the bag. Confirm the cart, quote and WhatsApp summary show the correct variant names and prices.
- [ ] Give two variants of the same product different prices. Confirm each cart line and the WhatsApp summary use its own line price, not a shared product price.
- [ ] Complete guest checkout through WhatsApp. Confirm one order draft is created with reference, customer, delivery or pickup details, items and totals.
- [ ] Click the checkout button again. Confirm the same reference is reused and no duplicate order is created.
- [ ] Confirm an order using an invalid/out-of-stock variant or unknown promo code is refused.
- [ ] Confirm the order in Admin. Confirm stock is deducted once for the exact product or variant.
- [ ] Cancel the order. Confirm stock is released once to the same target and a second cancel does not release it again.
- [ ] Confirm no stock ever goes negative.
- [ ] Confirm delivery fee, pickup details, order reference, payment status and no-online-payment rules are correct.

### H. Store settings across devices

- [ ] As Admin, change store name, phone, WhatsApp, email, address, opening hours, social links, SEO title and SEO description. Click Save & publish and confirm the status says published to Supabase.
- [ ] Open the public site in a different browser/device with no local Admin session. Confirm the new store name, contact details, address, hours, social links, home SEO title/description and all WhatsApp links use the saved settings.
- [ ] As Staff or anonymous user, attempt to insert/update `store_settings`. Confirm RLS refuses it.
- [ ] Check delivery zone fees and names in the cart/home visit section reflect saved settings.

### I. Customer-facing cleanup and layout

- [ ] Footer contains no "prototype" text and no visual payment brand placeholders. Payment explanation says payment is arranged via WhatsApp or in the showroom and no online payment is taken.
- [ ] Cart checkout note no longer mentions a prototype and explains WhatsApp confirmation of order, delivery and payment method.
- [ ] Check `/`, `/shop`, product page, `/gallery`, `/contact`, `/cart` and `/admin` login at 390px, 768px and 1440px.
- [ ] Check English LTR and Arabic RTL on the same pages. Confirm no horizontal overflow, broken images or console errors.
- [ ] With live catalogue empty/erroring, confirm the fallback notice appears. With live catalogue healthy, confirm the notice disappears.
- [ ] Confirm `/gallery` shows only approved images and an empty state when none are approved.
- [ ] Confirm Care Journal, Aseel Bot, 3D Bird Bot, promotions, reviews, newsletter and analytics still load and work as before.

## 8. Owner actions required before launch

1. **Approve and apply the migrations.** Back up Production as described in
   `docs/phase-6-catalog-migration-plan.md`. Apply
   `20261217090000_catalog_gallery_and_admin.sql`, then
   `20261217091000_admin_only_stock_functions.sql`. Verify indexes, column,
   policies and Admin-only stock refusal.
2. **Populate the live catalogue.** Create categories, products, images,
   variants and opening stock in the Admin Product Manager, or use the approved
   catalogue import plan. Each published product needs an active category and
   at least one image.
3. **Approve Gallery images.** Approve selected product images in Admin. Confirm
   `/gallery` shows only those images and remove the fallback notice.
4. **Configure real accounts.** Create the owner Admin account and Staff
   accounts in Supabase Auth with server-side `app_metadata.role` set to `admin`
   or `staff`. Do not use user-editable metadata for roles.
5. **Publish store settings.** Enter real contact, WhatsApp, address, hours,
   social links and SEO fields in Admin Store Settings and click Save & publish.
6. **Run the full manual checklist above** on the real Supabase project,
   including two-device settings verification and a real guest checkout through
   confirmation and cancellation.
7. **Deploy only after the checklist passes.** No deployment was performed in
   this phase. Re-run `npm run typecheck`, `npm test` and `npm run build` on the
   release commit.
