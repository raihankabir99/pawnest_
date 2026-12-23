# PawNest Unified Catalogue — Read-Only Audit and Plan

Date: 2026-12-24
Branch: `fix/unified-pawnest-catalogue` (from `main` at `8ecf843`)

## 1. Live database state (observed read-only with the public anon key)

- PostgREST reachable at the PawNest Supabase project (`cwpiebaodpgyixpgxxpg`).
- `GET /rest/v1/products?select=*` returns only published rows for anon
  (`status=eq.active` count = 1: `round-tray-parrot-play-stand`). Draft/archived
  rows are hidden by the existing `products_public_read` RLS policy
  (`status = 'active' or public.is_staff()`).
- Columns confirmed present through the public API: `product_type`,
  `species_group`, `accessory_group`, `featured`, `status`, `metadata`,
  `created_at`, `inventory_tracking_mode`.
- `categories` has 4 visible rows: `cages-habitats`, `food-nutrition`,
  `toys-enrichment`, `accessories`. There is no live-bird category yet.
- `product_images`, `product_categories` each return the image/link of the one
  published product. `inventory` returns no rows to anon.
- Admin-only tables (drafts, product options, variants, stock movements) could
  not be read without an Admin session. No Admin credentials were used.

## 2. Repository audit

- `src/lib/catalog.ts` maps Supabase `products` (active only) plus categories,
  category links, images, options, variants and inventory into the shared
  `Product` model. Before this branch it ignored `product_type` and
  `metadata`, and fell back to category `accessories` when a product had no
  valid category link.
- `src/lib/productAdmin.ts` `saveProduct()` saved name, copy, brand, price,
  status, featured, species/accessory groups and inventory mode, but did not
  save `product_type` or live-pet profile data.
- `src/components/admin/ProductManager.tsx` had one product form without an item
  type; `species_group` only offered aquarium-fish, tortoises and accessories;
  birds existed only as an accessory group.
- `src/pages/Birds.tsx`, `BirdDetail.tsx`, `BirdCard.tsx`, `BirdMatcher.tsx`,
  `CompareDrawer.tsx`, `BirdsShowcase.tsx` read the 8 static seed birds from
  `src/data/birds.ts` and their matcher facts from `src/data/birdMeta.ts`.
- `src/data/birds.ts` still contains 8 seed birds; `src/data/birdMeta.ts`
  contains their matching facts. localStorage CMS patches (`cmsStore.ts`) are
  read-only and do not create new catalogue records.
- `src/pages/Shop.tsx` reads the shared catalogue for supply tabs; the Birds tab
  renders the shared birds array. `src/lib/shopFilters.mjs` classified supply
  tabs only by species/accessory groups.
- `src/components/home/FeaturedProducts.tsx` already uses `useCatalog()` and the
  existing `featured` flag. Home had no Latest Arrivals section.
- Existing migrations already define `public.products.product_type` (text,
  nullable, max 80), `metadata` (jsonb object), `featured`, `status`,
  `created_at`, RLS policies (public read active only; admin-only writes) and
  the storage policies for `catalog-images`. No new table is needed.

## 3. Implementation approach (no production SQL)

- Item type is stored in existing `products.product_type`:
  `product | bird | tortoise | aquarium-fish | other-live-pet`.
- Live-pet profile fields are stored in existing `products.metadata.live` JSON.
  Existing metadata keys (for example import batch notes) are preserved on save.
- Live pets are forced to product-level inventory/availability; they are never
  forced into size variants. Ordinary products keep product/variant stock.
- Published catalogue products with type `bird` are converted to the existing
  `Bird` shape and merged into the shared birds list and matcher metadata.
  The 8 seed birds stay in the list. A catalogue bird with the same id overrides
  only fields that have values; empty fields keep the seed value.
- Public Shop requires a valid visible category and at least one image. Draft
  and archived rows never reach the public mapper (query filter + RLS).
- Home Featured uses the existing `featured` flag; Home Latest is a new simple
  section sorted by `created_at` newest first.
- No SQL migration was applied to Production. No RLS, storage policy, auth or
  order code was changed.

## 4. Safe Bird seed migration plan (owner approval required before any SQL)

1. Keep the 8 static seed birds as the live fallback until a migration is
   approved.
2. Add a visible category for live birds (for example `rare-parrots`, already a
   known `CategoryId` in the app) and insert each seed bird into `products` with
   `product_type = 'bird'`, `species_group = 'birds'`, `featured`, `status =
   'active'`, existing English profile copy in `metadata.live`, and keep the
   existing ids (`african-grey-congo`, `blue-and-gold-macaw`, ...).
3. Upload the 8 local bird images to `catalog-images` and add `product_images`
   rows with the primary image first.
4. Use `ON CONFLICT DO NOTHING` and never overwrite existing rows.
5. Verify record counts (8 products, 8 category links, 8 primary images, 8
   matcher metadata entries) before and after.
6. Apply only after explicit Owner approval, then verify `/shop`, `/birds`,
   `/birds/:id` and Home.

## 5. Known owner decisions / limitations

- A visible "Rare Parrots" (or similar) category must exist before publishing a
  Bird so the item has a valid visible category in Shop. The Owner can create it
  today in Admin → Catalogue → Categories, or approve an additive seed
  migration later.
- No Admin session was available in this environment, so the Admin UI was
  checked by typecheck, build and unit/source tests, not clicked through.
- The seeded 8 birds remain in the shared birds list until the migration above
  is approved; archiving one of them in the database would not hide the seed
  fallback yet.
