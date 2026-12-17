# Phase 6 — Catalogue migration, backup and rollback plan

Status: **prepared only; not applied**. No Production database, data, Storage
object or migration record was changed.

Two additive migrations are ready for owner review and approval. Apply them in
this order after a verified backup:

1. `supabase/migrations/20261217090000_catalog_gallery_and_admin.sql`
2. `supabase/migrations/20261217091000_admin_only_stock_functions.sql`

Rollback files:

- `supabase/rollback/20261217090000_catalog_gallery_and_admin.rollback.sql`
- `supabase/rollback/20261217091000_admin_only_stock_functions.rollback.sql`

## Migration 1 — Gallery approval and image uniqueness

`supabase/migrations/20261217090000_catalog_gallery_and_admin.sql`

Additive changes to the existing `public.product_images` table:

- `visible_in_gallery boolean not null default false` — every existing image is
  hidden from the Gallery until an Admin approves it.
- Unique index `(product_id, url)` — prevents duplicate image rows per product.
- Partial unique index `(storage_path)` where not null — prevents the same
  Storage object being recorded twice.
- Partial Gallery ordering index on `(sort_order, created_at, id)` where
  `visible_in_gallery` is true.

Review notes:

- The migration runs in one transaction and checks its own column and Storage
  path unique index before commit.
- It does not create tables, recreate policies or recreate the Storage bucket.
- `public.product_images` already has row-level security. Read access follows
  the existing public/Admin rules; all writes remain owner-only through the
  existing `product_images_admin_write` policy.
- The existing `catalog-images` bucket has a 5 MiB limit, JPEG/PNG/WebP/AVIF
  allowlist and owner-only Storage write policies from
  `20261215090000_catalog_and_hybrid_inventory.sql`. No Storage policy change
  is needed for Gallery approval.
- No existing image is published automatically. Existing rows receive
  `visible_in_gallery = false`.
- Duplicate checks must be re-run immediately before apply. If duplicate
  `(product_id, url)` or duplicate non-null `storage_path` rows exist, the
  unique indexes will refuse to build and the transaction will roll back.

Compatibility check (read-only, recorded before this phase): the 14 earlier
migrations are already recorded; the table has no `visible_in_gallery` column;
`products`, `categories` and `product_images` had 0 rows; duplicate URL and
storage-path checks returned 0 rows; `catalog-images` is public with the 5 MiB
limit and JPEG/PNG/WebP/AVIF allowlist.

## Migration 2 — Admin-only stock RPCs

`supabase/migrations/20261217091000_admin_only_stock_functions.sql`

The Product Manager screen is owner-only, but four stock functions previously
checked `public.is_staff()`. This migration replaces their function bodies so
they check `public.is_admin()`:

- `inventory_adjust_stock(text, uuid, integer, text)`
- `inventory_set_stock(text, uuid, integer, text, text)`
- `inventory_set_low_stock_threshold(text, uuid, integer)`
- `inventory_bulk_adjust(jsonb, text)`

Review notes:

- Function names, parameters, return types, security-definer setting,
  validation rules and stock movement behaviour are unchanged.
- Each function now raises `42501 Not authorized` for a signed-in Staff user.
- `anon` still has no execute grant on any of the four functions.
- `authenticated` keeps the execute grant because Admin and Staff share that
  PostgreSQL role; the role check inside each function separates them.
- `inventory_apply_change` remains private (no execute grant to clients), and
  `set_product_inventory_mode` and `restock_returned_item` already require
  Admin.
- No table, row, bucket, policy or stock value is changed by applying this
  migration.
- The rollback file restores the original `is_staff()` definitions from
  `20261215090000_catalog_and_hybrid_inventory.sql`.

## Backup before apply (owner approval required)

1. In the Supabase dashboard, confirm the target is the Production project
   `PawNest`.
2. Create a manual database backup or point-in-time recovery marker and record
   its timestamp.
3. Export these tables as a logical backup:
   `products`, `categories`, `product_categories`, `product_images`,
   `product_options`, `product_option_values`, `product_variants`, `inventory`,
   `stock_movements`, `store_settings`.
4. Dump the `catalog-images` bucket object list, and objects if any exist.
5. Re-run the duplicate checks immediately before apply:
   - `select product_id, url, count(*) from public.product_images group by 1,2 having count(*) > 1;`
   - `select storage_path, count(*) from public.product_images where storage_path is not null group by 1 having count(*) > 1;`
   Both must return no rows.
6. Confirm `catalog-images` is still public with a 5 MiB limit and allowed
   types JPEG, PNG, WebP and AVIF.

## Apply

Apply only after explicit owner approval, using the normal Supabase migration
flow or the SQL editor on the approved Production project. Apply migration 1
first, then migration 2. Each file runs in its own transaction.

## Verify after apply

- `product_images.visible_in_gallery` exists with default `false`.
- All existing rows still have `visible_in_gallery = false`.
- The three new indexes exist.
- The four stock functions execute for an Admin test account and refuse a
  Staff test account with `42501`.
- Public storefront Gallery shows only images approved in Admin.
- Admin Product Manager shows the "Show in Gallery" control.
- Product images have unique `(product_id, url)` and unique non-null
  `storage_path` values.

## Rollback

Run rollback only after explicit owner approval if either migration must be
reversed. Roll back migration 2 before migration 1 if both must be removed.

- `20261217090000_catalog_gallery_and_admin.rollback.sql` drops only the added
  indexes and `visible_in_gallery` column. It does not touch products, images,
  Storage files, stock, movements or orders.
- `20261217091000_admin_only_stock_functions.rollback.sql` restores the previous
  `is_staff()` function bodies. It does not touch data.

If a later code release depends on `visible_in_gallery` or on Admin-only stock,
roll back that code release first or together with the SQL.
