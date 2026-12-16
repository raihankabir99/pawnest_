# PawNest Catalogue, Options, Variants & Hybrid Inventory — Phase 0/1 Report

Status: pre-migration corrections complete in local files. Migrations are **NOT APPLIED**. No live Supabase, Auth, RLS, Edge Function, Vercel or secret changes were made.

## 1. Phase 0 audit (verified against the repository and live project)

Live Supabase project: `cwpiebaodpgyixpgxxpg`.

- 12 migration rows in `supabase_migrations.schema_migrations` match the 12 local files in `supabase/migrations/`.
- 30 tables and 1 view exist in `public`; RLS is enabled on all 30 tables.
- The live database has **no** `products`, `categories`, `product_variants`, `product_options`, `inventory` or `stock_movements` tables.
- `product_prices`, `promo_codes`, `order_drafts`, `product_reviews` and `product_questions` currently have **0 rows**.
- `delivery_zones` has 4 rows. `storefront_config` has 1 row (`id = 'global'`) with an empty `config_json`.
- No storage buckets exist.
- Deployed Edge Functions: `newsletter-send`, `staff-admin`. `paw-nest-intake` exists in the repository but is **not deployed**.
- Existing product catalogue is static: 21 products in `src/data/products.ts`, 8 birds in `src/data/birds.ts`, 4 home categories in `src/data/categories.ts`, 8 category ids, and a local-only `cmsStore` overlay.
- The only product option today is `size`; stock is one static number per product. `ProductDetail.tsx` shows a size selector only for some categories.
- Admin product screen (`ProductPricing.tsx`) can only set discounts/brand and push prices to `product_prices`; there is no product/category/option/variant CRUD.
- `order_quote`, `promo_preview`, `product_unit_price` and `guard_order_promo` exist and read `product_prices`.
- Current order lifecycle: `draft → sent_whatsapp → confirmed → packed → ready_for_pickup/shipped → delivered`; `cancelled` is final. Confirmation currently only calls a client-side stock hook (`submitStockSync`), which points to the undeployed `paw-nest-intake` function.
- `guard_order_promo` runs only `BEFORE INSERT`. It trusts the recorded subtotal when a product has no `product_prices` row. Staff updates are not re-priced or snapshot-protected.
- `cloud.ts` `linesFromItems` drops line `options`/`key` when reading orders, and `orderFromRow` ignores `price_snapshot` and promo columns.
- Roles are exactly `admin` and `staff`. Admin/staff policies already exist. Staff may update `order_drafts` but not delete them.

## 2. Phase 1 architecture

### 2.1 Tables to add

| Table | Purpose | Key points |
| --- | --- | --- |
| `categories` | DB-backed product taxonomy with EN/AR names, descriptions, image, parent-child, visibility, sort, archive | `id` text keeps existing product-category ids such as `cages-habitats`; `slug` unique; cycle trigger; archive only. Homepage cards and shop filter tabs are not stored as category rows. |
| `products` | Main catalogue record | text `id` keeps existing product ids and promo/order references; unique `slug`; case-insensitive unique `sku` shared with variants; EN/AR fields; regular/compare-at price; status draft/active/archived; featured; SEO; `inventory_tracking_mode` product/variant; `metadata.fitsSpecies`; `specs_json`; `badges_json` |
| `product_categories` | Product-to-category assignment | many-to-many; one primary category per product; `ON DELETE RESTRICT` on category so a non-empty category cannot be deleted |
| `product_images` | Product gallery | URL/storage path, alt EN/AR, sort order, one primary image |
| `product_options` | Option definitions | belongs to product; EN/AR labels; required flag; sort; active |
| `product_option_values` | Allowed values | EN/AR labels; optional `price_adjustment`; sort; active |
| `product_variants` | Explicit stock-bearing combinations | unique SKU and barcode; `option_values` JSON map validated against the product's active options/values; unique combination per product; explicit final price OR non-zero adjustment (never both); active flag |
| `inventory` | One stock row per stock target | product-level row (`variant_id NULL`) or variant-level row; unique partial indexes prevent duplicates; quantity/threshold checks |
| `stock_movements` | Immutable stock history | previous/change/new quantity, reason, movement type, order link, actor, timestamp; update/delete trigger blocks mutation |
| `order_draft_lines` | Frozen order line snapshot | product line, bundle parent line (`line_type = bundle`, no product id) and bundle component lines (`line_type = bundle_component`); product, variant, options, quantity, unit price, regular price, names, SKU, line key; update trigger blocks mutation |
| `order_stock_allocations` | Stock lifecycle state per confirmed stock-bearing line | one row per product/component line; state `deducted`/`released`/`restocked`; restocked quantity; idempotency key. Bundle parent lines do not get allocations. |

### 2.2 Hybrid inventory rules

- Every product has exactly one `inventory_tracking_mode`: `product` or `variant`.
- `product` mode: only the `inventory` row with `variant_id IS NULL` may exist for that product. Variants cannot be inserted in this mode.
- `variant` mode: only variant rows may exist. Each active stock-bearing variant needs its own SKU, price/adjustment, option combination and inventory row.
- `guard_inventory_target` refuses a row whose target does not match the product mode or whose variant belongs to another product.
- Variant option validation requires active option definitions and active option values. Changing a variant's product is blocked. Active variants must be deactivated before an option or option value they use can be deactivated.
- `set_product_inventory_mode()` is the **only** way to change mode. It requires:
  1. owner role;
  2. product unpublished (`status <> 'active'`);
  3. no active order stock allocations;
  4. total stock across all rows = 0;
  5. all variants deactivated before switching to `product` mode.
  It then removes zero-stock rows for the old mode and switches mode. Direct mode changes are blocked by trigger.
- Stock is never written directly by clients. Only the security-definer functions and order triggers write `inventory` and `stock_movements`.
- Negative stock is blocked. `inventory_set_stock`, `inventory_adjust_stock`, `inventory_bulk_adjust`, `inventory_set_low_stock_threshold` and `restock_returned_item` are the operational API. Staff may use adjustment functions; only `admin` may change mode, create `opening` stock movements or approve return restock.
- Order creation validates the **combined** requested quantity per inventory target across normal lines and bundle components. Two lines cannot both pass against the same stock.
- Confirmation locks the order row and every inventory target in deterministic order, checks allocations, and deducts each target once. Cancellation locks the order and releases deducted allocations once. Empty or missing inventory rows are treated as zero stock.

### 2.3 Pricing source of truth

- Base price rules are unambiguous:
  - **Product mode:** unit regular price = `products.regular_price + sum(selected option value price_adjustment)`. Each selected option value is added once.
  - **Variant mode:** if `product_variants.price` is present, that is the final base price and `price_adjustment` and option adjustments are ignored. If `price` is null, unit regular price = `products.regular_price + product_variants.price_adjustment`. Option value adjustments are **not** added in variant mode, so the same adjustment cannot be counted twice. A variant cannot set both `price` and a non-zero `price_adjustment`.
  - Dated `product_prices` discount rules apply after the regular price and never change variant/option math.
- Existing `product_prices` remains the dated product discount rule table. Its `regular_price` is only a legacy mirror; the new `catalog_resolve_line()` resolves base price from catalogue rows, then applies the active `product_prices` window/percent/sale rule.
- Existing `product_prices` and promo eligibility ids stay compatible because product and category ids remain text.
- `catalog_resolve_line` validates: product active, variant belongs to product and is active, options exist/active, required options selected, variant combination valid, then returns the server unit price, regular price, names, SKU, category ids and line key.
- `order_quote`, `promo_preview`, `guard_order_promo` and stock confirmation all call this resolver. Client prices and stock quantities are ignored.
- Existing promo behavior is preserved: promo UI stays in Cart, homepage does not auto-apply, CartDrawer stays free of promo UI, bundles stay excluded from promo eligibility.
- Bundle price is read from `storefront_config.config_json -> 'royalBundle'`. Bundle components are read from `royalBundle.productIds`; each component must be product-level inventory and gets its own stock allocation line. Bundle quantity is limited to 1. The order snapshot keeps a priced bundle parent line (`line_type = bundle`) and zero-revenue component allocation lines (`line_type = bundle_component`). Totals count the parent line once; components never add revenue.
- Promo discount is recalculated inside `guard_order_promo()` from canonical server snapshot lines. A reservation proves the use exists; it does not set the discount. The guard ignores the usage limit only for the reserved use through `promo_preview_core(..., true)`.
- Delivery fee is server-calculated in the insert guard and quote: pickup is always 0; delivery uses the active zone fee and free-over threshold. Fulfilment cannot change after order creation, so pickup cannot become delivery without a new server quote.

### 2.4 Stock lifecycle

| Event | Stock action |
| --- | --- |
| Cart / price quote | None |
| Draft / WhatsApp handoff (`draft`, `sent_whatsapp`) | Validate availability, freeze line snapshot, no deduction |
| Confirmation (`confirmed`) | Transaction locks the order and all inventory targets in deterministic order, inserts one allocation per stock-bearing line, deducts stock, writes `order_confirmed` movements |
| Already confirmed / packed / ready / shipped | No second deduction; allocations already exist |
| Cancellation | Releases each active allocation once, restores quantity and writes `order_cancelled` movements |
| Refund / payment change | **No stock effect** |
| Return restock | Owner-only `restock_returned_item()` for a delivered order, with quantity and reason; writes `return_restock` movement and updates restocked quantity |
| Completed/delivered order | No further deduction |

Idempotency: unique allocation per order line, one allocation set per order, state check on release/restock, immutable movements, order row locks, inventory row locks and advisory transaction locks. Order line and money snapshots cannot be changed after draft insert. Invalid status jumps are blocked in the database.

### 2.5 WhatsApp order payload contract

PawNest remains WhatsApp-first with guest checkout. There is no online payment gateway, payment link, QR payment or receipt upload. Existing payment fields remain for staff/admin order records only; customers send `payment_status = 'unpaid'` and cannot write payment fields.

Customer and staff insert paths must send the same canonical payload:

```json
{
  "items_json": {
    "lines": [
      {
        "product_id": "ahsa-domed-salon-cage",
        "variant_id": "optional-uuid-when-variant-mode",
        "key": "ahsa-domed-salon-cage|size=small",
        "quantity": 1,
        "options": { "size": "small" }
      }
    ],
    "bundleLines": [
      { "bundleId": "royal-starter-bundle", "quantity": 1 }
    ],
    "zoneId": "optional-delivery-zone-id",
    "zoneName": { "en": "...", "ar": "..." },
    "deliveryFee": 0,
    "total": 0
  }
}
```

- `product_id`, `variant_id`, `options`, `key`, `quantity` and `bundleLines` are preserved by the shared pure helpers `databaseOrderLines()` and `databaseBundleLines()`.
- `key` is kept for tracing only. The database computes its own canonical `line_key` and rejects duplicate canonical lines.
- `bundleLines` must always be an array (empty `[]` when there is no bundle). An old frontend that omits `bundleLines` is not compatible with Migration 2 when an order is inserted; Migration 2 must apply only with or after the updated frontend.
- Client prices, discounts, fees, totals and stock are preview-only. The database guard resolves prices, promo discount, delivery fee and total from catalogue rows.
- Staff-created orders use the same helper and validated payload. Staff edits send only mutable fields: `status`, `notes`, `payment_status`, `paid_at`, `paid_by`, `confirmed_at`, `confirmed_by`, `status_history`, `updated_at`. Fulfilment, items, promo values and money fields are immutable after creation.
- Customer detail edits cannot change fulfilment. A pickup-to-delivery or delivery-to-pickup request changes nothing and returns `false`.

## 3. Migration files prepared (NOT APPLIED)

1. `supabase/migrations/20261215090000_catalog_and_hybrid_inventory.sql`
   - New tables, constraints, indexes, triggers, RLS, explicit grants, storage bucket `catalog-images`, stock RPCs, mode-switch RPC, self-check.
   - Includes bundle parent line support, immutable order line snapshots, active option validation, option/value deactivation guards, opening-movement owner restriction and shared SKU advisory lock.
2. `supabase/migrations/20261215091000_catalog_server_pricing_and_orders.sql`
   - Variant-aware pricing resolver, rewritten `product_unit_price`, `order_quote`, `promo_preview`, `guard_order_promo`, order snapshot protection, status transition guard, line capture, confirmation/cancellation lifecycle, return restock RPC, grants, self-check.
   - Includes canonical line parsing, bundle parent snapshot line, component allocations, combined stock validation, order-row locking and server promo/delivery/total recalculation.

These files were not executed against Supabase. They must be reviewed against a disposable/staging database before any live application.

## 4. Existing data conversion plan (requires approval)

Do **not** seed fake products or run an automatic import. The static catalogue is existing shop data. Import only after Admin confirms the mappings below, opening stock, activation status, Arabic content and Royal Bundle settings.

### 4.1 Actual product categories (8 rows)

Source: `categoryLabels` in `src/data/products.ts`. All Arabic fields are missing; do not invent them. Category descriptions are not present in the static product taxonomy and stay empty unless Admin supplies them. Homepage card copy is kept separately. `image_url` is empty unless Admin confirms an image; homepage card images are card artwork, not automatically category images. `sort_order` below is the source display order proposal pending Admin confirmation.

| Category ID | Name EN | Products | Product IDs | Arabic | Admin confirmation |
| --- | --- | ---: | --- | --- | --- |
| `rare-parrots` | Rare Parrots | 0 | none | missing | Name AR; whether this empty category stays visible; homepage card links to `/birds`, not to product category listings |
| `cages-habitats` | Cages & Habitats | 4 | `majlis-flight-aviary`, `ahsa-domed-salon-cage`, `riyadh-atrium-tower`, `heritage-sandstone-table-cage` | missing | Name AR; category image; description; visibility/sort |
| `food-nutrition` | Food & Nutrition | 5 | `cold-pressed-grey-pellets`, `oasis-nut-fruit-blend`, `golden-feathers-omega`, `hand-rearing-formula`, `vitality-seed-low-sunflower` | missing | Name AR; category image; description; visibility/sort |
| `toys-enrichment` | Toys & Enrichment | 4 | `olive-wood-foraging-ladder`, `palm-rope-swing`, `brass-bell-leather-tassel`, `acacia-foraging-wheel` | missing | Name AR; category image; description; visibility/sort |
| `care-grooming` | Care & Grooming | 2 | `grooming-beak-care-kit`, `oasis-mist-bath-station` | missing | Name AR; category image; description; visibility/sort |
| `aquarium-fish` | Aquarium Fish | 1 | `oasis-planted-nano-aquarium` | missing | Name AR; category image; description; visibility/sort |
| `tortoises` | Tortoises | 1 | `sandstone-oak-tortoise-habitat` | missing | Name AR; category image; description; visibility/sort |
| `accessories` | Pet Accessories | 4 | `silent-lily-filtration-kit`, `full-spectrum-aquarium-led`, `brass-uvb-basking-climate-set`, `ceramic-tortoise-feeding-hide-set` | missing | Name AR; category image; description; visibility/sort |

Category IDs must stay unchanged because existing product/promo rules and URLs use them.

### 4.2 Homepage categories and shop filter tabs are separate from product categories

**Homepage cards** come from `src/data/categories.ts`. They are presentation blocks, not `categories` table rows. Preserve them in storefront presentation configuration or static frontend data until an Admin presentation screen exists. Do not derive product-category counts or stock from `itemCountLabel`.

| Card ID | Card title EN | Tagline EN | Href | Card image | Span | Count label EN | Notes / Admin confirmation |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `rare-parrots` | Rare Parrots | Companions with complete health files | `/birds` | `/images/hero-macaw.jpg` | hero | 8 birds | Links to bird catalogue (`src/data/birds.ts`), not product rows. Confirm copy/images/AR. |
| `cages-habitats` | Cages & Architectural Habitats | Architecture built around the bird | `/shop?category=cages-habitats` | `/images/habitat-aviary.jpg` | tall | 4 habitats | Card title differs from category name. Confirm copy/images/AR. |
| `food-nutrition` | Gourmet Food & Nutrition | A table set to veterinary standards | `/shop?category=food-nutrition` | `/images/nutrition-bowls.jpg` | wide | 5 formulas | Card title differs from category name. Confirm copy/images/AR. |
| `toys-enrichment` | Toys & Enrichment | Daily mental work | `/shop?category=toys-enrichment` | `/images/toys-wood.jpg` | standard | 4 pieces | Confirm copy/images/AR. |

All four card descriptions, taglines, count labels and Arabic names are currently EN-only and need Admin confirmation. Do not update `categories.name_en` to the longer card titles.

**Shop filter tabs** come from `src/lib/storefrontConfig.ts` (`DEFAULT_SHOP_CATEGORIES`) and `src/lib/shopFilters.mjs`. They are UI selectors, not category rows:

| Tab ID | Label EN | Source behavior | Category row? |
| --- | --- | --- | --- |
| `all` | All Products | All active products | No (virtual tab) |
| `birds` | Birds | Bird catalogue from `src/data/birds.ts`; product helper returns false for `birds` | No |
| `aquarium-fish` | Aquarium Fish | Matches `speciesGroup = aquarium-fish`, category `aquarium-fish`, or `accessoryGroup = aquarium` | Uses product metadata, not only the category row |
| `tortoises` | Tortoises | Matches `speciesGroup = tortoises`, category `tortoises`, or `accessoryGroup = tortoises` | Uses product metadata, not only the category row |
| `accessories` | Accessories | Matches `accessoryGroup` with optional group filter | Uses product metadata, not only category rows |

Do not create extra `categories` rows for `all` or `birds`. Preserve `shopCategories` labels/order/visibility separately; Arabic labels exist in the default config and must be reviewed by Admin, not regenerated.

### 4.3 Products (21 rows)

Source: `src/data/products.ts`. Preserve existing product IDs, SKUs, EN copy, brand, prices/compare-at prices, images, specs, ratings/reviews, badges, featured state and species/accessory metadata. All Arabic product fields are missing in source; do **not** invent translations. All images have no alt text in source; leave `alt_en`/`alt_ar` null and ask Admin to confirm. `curated` is false; no source value sets it true. Product status should start as `draft` for Admin verification, then be set to `active` only by explicit approval (Migration 2 rejects non-active products). `metadata.fitsSpecies` stores the bird species list; empty array where source has none. `speciesGroup` and `accessoryGroup` below include the existing defaulting logic in `products.ts`.

`Opening stock*` is the current static stock number. It is **not approved** and must be confirmed by Admin before any opening movement. Do not invent stock quantities.

| Product ID / SKU | Name EN | Category | Price / compare-at | Images (first listed proposed primary; confirm) | Sizes | Opening stock* | speciesGroup / accessoryGroup / fitsSpecies | Rating / reviews | Badges / featured |
| --- | --- | --- | --- | --- | --- | ---: | --- | --- | --- |
| `majlis-flight-aviary` / `AH-CAGE-185` | Majlis Flight Tower — Oak & Brass Aviary | `cages-habitats` | 4850 / 5600 | `habitat-aviary.jpg` | medium, large | 4 | accessories / birds / macaw, cockatoo, amazon, african-grey | 4.9 / 47 | Exclusive / featured true |
| `ahsa-domed-salon-cage` / `AH-CAGE-140` | Al Ahsa Domed Salon Cage — Oasis Green | `cages-habitats` | 2390 / 2750 | `habitat-tower.jpg` | small, medium | 6 | accessories / birds / african-grey, amazon, eclectus | 4.8 / 31 | Free assembly / featured true |
| `riyadh-atrium-tower` / `AH-CAGE-170` | Riyadh Atrium Tower — Wide Flight Habitat | `cages-habitats` | 3150 / null | `habitat-aviary.jpg` | medium, large | 3 | accessories / birds / cockatoo, macaw, amazon | 4.7 / 18 | none / featured false |
| `heritage-sandstone-table-cage` / `AH-CAGE-090` | Heritage Sandstone Table Cage | `cages-habitats` | 1180 / null | `habitat-tower.jpg` | small | 9 | accessories / birds / cockatiel, senegal, conure, eclectus | 4.6 / 22 | none / featured false |
| `cold-pressed-grey-pellets` / `BL-NUT-001` | Cold-Pressed Pellets — African Grey Formula 1 kg | `food-nutrition` | 145 / null | `nutrition-bowls.jpg` | small, medium, large | 42 | accessories / birds / none | 4.9 / 128 | Bestseller / featured true |
| `oasis-nut-fruit-blend` / `BL-NUT-014` | Oasis Nut & Fruit Blend 2 kg | `food-nutrition` | 189 / 225 | `nutrition-bowls.jpg` | small, medium, large | 33 | accessories / birds / none | 4.8 / 96 | none / featured true |
| `golden-feathers-omega` / `BL-NUT-023` | Golden Feathers Omega-3 Supplement 250 ml | `food-nutrition` | 96 / null | `nutrition-bowls.jpg` | small, medium, large | 51 | accessories / birds / none | 4.7 / 64 | none / featured false |
| `hand-rearing-formula` / `BL-NUT-031` | Hand-Rearing Weaning Formula 800 g | `food-nutrition` | 128 / null | `nutrition-bowls.jpg` | small, medium | 21 | accessories / birds / none | 4.8 / 41 | none / featured false |
| `vitality-seed-low-sunflower` / `BL-NUT-045` | Daily Vitality Seed Mix — Low Sunflower 1.5 kg | `food-nutrition` | 78 / null | `nutrition-bowls.jpg` | small, medium | 58 | accessories / birds / none | 4.5 / 73 | none / featured false |
| `olive-wood-foraging-ladder` / `BL-TOY-008` | Olive Wood Foraging Ladder | `toys-enrichment` | 165 / null | `toys-wood.jpg` | small, medium | 27 | accessories / birds / none | 4.9 / 58 | none / featured true |
| `palm-rope-swing` / `BL-TOY-012` | Hand-Woven Palm Rope Swing | `toys-enrichment` | 210 / null | `hero-accessories.jpg`, `toys-wood.jpg` | small, medium, large | 19 | accessories / birds / none | 4.8 / 44 | Artisan / featured true |
| `brass-bell-leather-tassel` / `BL-TOY-019` | Brass Bell & Leather Tassel Set | `toys-enrichment` | 135 / null | `toys-wood.jpg` | small, medium | 31 | accessories / birds / none | 4.6 / 37 | none / featured false |
| `acacia-foraging-wheel` / `BL-TOY-025` | Acacia Foraging Wheel | `toys-enrichment` | 98 / null | `hero-accessories.jpg` | medium, large | 36 | accessories / birds / none | 4.7 / 52 | none / featured false |
| `grooming-beak-care-kit` / `BL-CARE-003` | Grooming & Beak Care Kit | `care-grooming` | 175 / null | `care-kit.jpg` | small, medium, large | 24 | accessories / birds / none | 4.7 / 29 | none / featured false |
| `oasis-mist-bath-station` / `BL-CARE-011` | Oasis Mist Bath Station | `care-grooming` | 690 / 820 | `care-kit.jpg` | small, medium, large | 12 | accessories / birds / none | 4.8 / 33 | none / featured true |
| `oasis-planted-nano-aquarium` / `AQ-TANK-060` | Oasis Rimless Aquarium — 60 L Glass & Oak Cabinet | `aquarium-fish` | 1680 / 1920 | `hero-aquarium.jpg`, `supplies-aquarium.jpg` | none | 5 | aquarium-fish / aquarium / none | 4.9 / 19 | Aquarium / featured false |
| `silent-lily-filtration-kit` / `AQ-ACC-014` | Silent Canister & Glass Lily Filter Set | `accessories` | 540 / null | `supplies-aquarium.jpg` | none | 16 | aquarium-fish / aquarium / none | 4.8 / 24 | none / featured false |
| `full-spectrum-aquarium-led` / `AQ-ACC-022` | Brass-Mount Full-Spectrum Aquarium LED & Water Care Kit | `accessories` | 420 / null | `hero-aquarium.jpg`, `supplies-aquarium.jpg` | none | 22 | aquarium-fish / aquarium / none | 4.7 / 14 | none / featured false |
| `sandstone-oak-tortoise-habitat` / `TR-HAB-110` | Al Ahsa Sandstone & Oak Tortoise Terrarium | `tortoises` | 1890 / 2150 | `hero-tortoise.jpg`, `supplies-tortoise.jpg` | none | 4 | tortoises / tortoises / none | 4.9 / 15 | Tortoise Habitat / featured false |
| `brass-uvb-basking-climate-set` / `TR-ACC-009` | Matte Brass UVB Basking Dome & Climate Kit | `accessories` | 465 / null | `supplies-tortoise.jpg` | none | 18 | tortoises / tortoises / none | 4.8 / 21 | none / featured false |
| `ceramic-tortoise-feeding-hide-set` / `TR-ACC-017` | Tortoise Timber Hide & Ceramic Feeding Dish Set | `accessories` | 240 / null | `supplies-tortoise.jpg`, `hero-tortoise.jpg` | none | 25 | tortoises / tortoises / none | 4.7 / 17 | none / featured false |

Image paths are all under `/images/...` in source; keep the exact existing URL strings. Source images have no storage path in Supabase; no new images are needed for import. Primary image choice for multi-image products needs Admin confirmation. All product `name_ar`, descriptions AR, badge AR and spec AR values are missing and must not be invented.

### 4.4 Product options mapping

Source has one option only: `size`, from `sizeLabels` in `src/data/products.ts` (`small` = Small, `medium` = Medium, `large` = Large). No Arabic labels are in source; leave `name_ar`/`label_ar` null and flag for Admin.

- Create one active `product_options` row (`option_key = 'size'`, `required = false`, proposed label `Size`, Arabic missing) for each of the 15 products that has `sizes` in the table above.
- Create active `product_option_values` rows with source `value_code`, EN label, `price_adjustment = 0` and proposed sort order `small`, `medium`, `large`. Total: 15 options, 35 values.
- These size options are presentation/selection options only. Do not split stock across sizes and do not create variants from them now.
- Admin confirmation needed: AR labels, `required` flag, whether size selection should affect price, and whether any product should later switch to variant-level inventory with real stock splits.

### 4.5 Opening inventory and activation

- Initially all 21 products stay in **product-level** inventory mode; no variants are created. This requires Admin approval.
- Do not run opening stock movements automatically. Admin must confirm every `Opening stock*` value. For each approved non-zero quantity, use `inventory_set_stock(..., p_movement_type => 'opening')` as owner so the movement ledger is produced. Zero approved values need no movement.
- Product records start as `draft`. After Admin verifies mapping, stock and activation, set approved products to `active`. Do not activate unknown/empty products or copy across stock between products.
- `product_prices` remains empty at import unless Admin explicitly creates a dated discount; the imported `products.regular_price` is the base price and `compare_at_price` is the display compare-at value.
- Do not auto-create promo codes. Static `AHSA25` is local presentation data; live `promo_codes` has 0 rows. Admin must confirm any promo rules after import.
- Validate `product_prices`/promo eligibility FKs only after all referenced product/category rows are imported and approved.

### 4.6 Royal Bundle configuration (Admin input needed; do not populate automatically)

Live `storefront_config.config_json` is `{}`. Migration 2 needs `config_json.royalBundle` with valid `enabled`, `id`, `price` and non-empty `productIds`; it must not be guessed. Preserve the existing default values as a proposal only after Admin confirms every field:

| Field | Source/default proposal | Admin confirmation needed |
| --- | --- | --- |
| `id` | `royal-starter-bundle` | Confirm stable id used by orders/cart |
| `enabled` | `true` | Confirm sale is enabled |
| `title`, `badge`, `subtitle`, `description`, `availabilityLabel`, `termsNote` EN/AR | existing default copy | Confirm copy and Arabic; do not rewrite |
| `price` | 2350 | Confirm actual bundle price |
| `compareAt` | 2700 | Confirm actual compare-at |
| `image` | `/images/habitat-tower.jpg` | Confirm image |
| `productIds` | `ahsa-domed-salon-cage`, `cold-pressed-grey-pellets`, `olive-wood-foraging-ladder` | Confirm exact stock components; all must be active, product-level inventory and in stock |
| `includes` | four display items: cage, pellets, foraging ladder, printed care guide | Confirm display list; note care guide is not in `productIds` and has no stock row. Decide whether to keep as non-stock inclusion or remove. |
| `promoCode` | `AHSA25` | Confirm whether to keep; do not auto-create the promo code |
| `campaignEndsAt` | `null` | Confirm no expiry or provide date |

Bundles stay excluded from promo eligibility by default. Promo UI remains in Cart only. Do not populate `royalBundle` or promo codes during import.

### 4.7 Arabic, images and SEO

- No Arabic product/category/option/badge/spec content exists in the static source. Keep all `*_ar` fields null; mark for Admin translation. Do not machine-invent or copy English into Arabic.
- Existing image URLs are preserved. Primary image choice for products with two images needs Admin confirmation. Alt text EN/AR is missing and stays null pending Admin.
- SEO fields are missing and stay null or `{}` pending Admin. `brand`, EN descriptions, `specs_json`, `badges_json`, `rating`, `review_count`, `featured`, `species_group`, `accessory_group` and `metadata.fitsSpecies` are preserved from source.

## 5. Apply order after approval

1. Backup/export the database and save current definitions of all replaced functions, triggers and policies.
2. Validate both migration files on a disposable/staging database first, including grants, storage policies, guard behavior, order lifecycle and combined stock checks. Do not use production for this validation.
3. Apply `20261215090000_catalog_and_hybrid_inventory.sql` in a maintenance window.
4. Run the approved catalogue import for categories/products/options with explicit Admin-confirmed mappings. Keep products `draft` and do not import opening stock yet.
5. Confirm counts, prices, IDs, SKUs, images and option values. Apply Admin-approved opening stock via owner `inventory_set_stock(..., 'opening')` and activate only approved products.
6. Save Admin-approved Royal Bundle configuration in `storefront_config` and any approved promo setup. Do not auto-populate either.
7. Validate any deferred FKs after import and confirm counts.
8. Deploy the frontend order-contract changes (canonical lines including `key` and `bundleLines`, safe staff updates, no Cart bundle double-count) **before or in the same maintenance window as** Migration 2. Migration 2 must not go live while the old frontend that omits `bundleLines` is active for order inserts.
9. Apply `20261215091000_catalog_server_pricing_and_orders.sql`.
10. Run security and lifecycle checks: anon read/write, staff read/adjust, staff opening refusal, admin CRUD/mode switch, direct table tampering, promo recalculation, bundle parent/allocations, combined stock validation, duplicate confirmation/cancellation, immutable movement/snapshot checks, pickup/delivery fee enforcement.
11. Deploy `paw-nest-intake` only if still needed. The database trigger owns stock deduction, not the Edge Function.

Do not execute any of these steps without the owner's explicit approval.

## 6. Frontend work after backend approval (Phase 2–4)

- Replace static product/category reads as primary source with DB queries through a typed catalogue layer; keep static fallback only as offline/initial display if needed.
- Add admin sections: Products, Categories, Product Options, Variants, Inventory, Stock History, with search/filter/pagination/loading/empty/validation/success/error/confirmation, EN/AR and RTL.
- Add image upload to `catalog-images` with preview/reorder/remove.
- Add product/category archive/restore.
- Update product detail to render DB options, required validation, variants, availability, out-of-stock and low-stock messages.
- Update `promoCodes.ts` send lines and `cloud.ts` `linesFromItems`/`orderFromRow` to preserve options/variant/price snapshot and order lines.
- Update order desk to display snapshot product name/price/SKU/variant rather than live static catalogue price.
- Update `ProductPricing.tsx`/`productDiscounts.ts` so base price editing uses `products.regular_price`, while `product_prices` stays the dated discount table; do not let the legacy `regular_price` mirror become a second base-price source.
- Update quote/order totals to read `lines`/server bundle totals without double-adding bundle subtotal.

## 7. Rollback and recovery plan

### Before any live apply

- Take a full logical backup and export current function/trigger/policy definitions. Keep the two migration files and the approved import SQL together.
- Each migration runs in one transaction (`begin`/`commit`); a SQL error rolls back that file. Do not split or edit a live-applied migration in place.

### Failure during Migration 1 (before any new catalogue/order data)

- The transaction rolls back automatically. If it committed but downstream import fails, keep the new tables empty. Roll back by dropping only the newly added tables, functions, triggers, storage bucket and policies in reverse dependency order after confirming no rows exist. Do not touch existing tables.
- Do not delete existing policies/triggers from earlier migrations.

### Failure during catalogue import or before Migration 2

- Products remain `draft`; old order flow is still the active order path until Migration 2. Fix or re-run the approved import idempotently. If cancellation is needed, remove imported child rows first, then products/categories, using a reviewed SQL script; never seed or guess missing values.
- If opening stock was posted, do not delete movements. Reverse with explicit adjustment movements and a documented reason, then deactivate products. Immutable stock history must remain.

### Failure after Migration 2 or after orders are accepted

- Do not drop `order_draft_lines`, `order_stock_allocations`, `stock_movements`, `inventory` or order data. Those tables are the audit record.
- To restore old order behavior, restore the previous definitions of replaced functions (`catalog_resolve_line` if needed, `product_unit_price`, `order_quote`, `promo_preview`, `guard_order_promo`, `protect_order_snapshot`, `update_order_details`, lifecycle functions) from the pre-apply export/earlier migrations, drop or disable only the new triggers (`order_drafts_capture_lines`, `order_drafts_stock_lifecycle`, `order_drafts_protect_snapshot`, `order_drafts_guard_status`), and keep additive tables intact for audit. Re-test on staging first.
- Because old frontend omits `bundleLines`, rollback from Migration 2 requires reverting the order guard and frontend contract together in one maintenance window. Do not leave Migration 2 active with old frontend while bundle orders may be inserted.
- If data is corrupted or a bad import/stock change is found, restore the full backup or recover from the immutable `stock_movements` ledger with owner-approved compensating movements. Never update/delete movement history.
- After rollback, run counts, FK validation, anon/staff/admin security checks and a test order in staging before re-enabling live ordering.

## 8. Known risks to resolve in Phase 2–5

- `src/data/products.ts` static stock is still the display source until Phase 4 switches to DB inventory; do not enable server enforcement before the approved import and frontend switch.
- `cloud.ts` order read helpers still need Phase 4 updates to preserve line options/variant/price snapshot when displaying desk orders.
- `paw-nest-intake` is not deployed; its stock sync is best-effort and must not be the stock authority.
- Bundle configuration is currently empty in live `storefront_config`; server pricing rejects bundles until Admin confirms and saves it.
- Existing `order_drafts` rows are 0 now, but any future pre-migration orders would need migration mapping before applying pricing enforcement.
- The prepared SQL was not run against a database in this phase; it needs disposable/staging verification before production approval.
