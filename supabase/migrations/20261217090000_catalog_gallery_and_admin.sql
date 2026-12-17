-- PawNest · Catalogue Gallery approval and image uniqueness
-- PREPARED, NOT APPLIED. Requires explicit owner approval before execution.
--
-- Compatibility checked against the live PawNest schema on 2026-12-17:
--   * the 14 earlier migrations are already recorded;
--   * products, categories, product_images, inventory and related tables exist;
--   * product_images currently has no visible_in_gallery column;
--   * products, categories and product_images currently contain 0 rows;
--   * catalog-images exists as a public bucket with a 5 MiB limit and
--     JPEG/PNG/WebP/AVIF allowed types, with admin-only write policies.
--
-- This migration is additive. It does not publish any existing image:
-- every existing product_images row receives visible_in_gallery = false.
--
-- Apply order after owner approval and a verified backup:
--   1. this migration;
--   2. verify the column, indexes and policies;
--   3. Admin approves Gallery images one by one in the Product Manager.

begin;

alter table public.product_images
  add column if not exists visible_in_gallery boolean not null default false;

comment on column public.product_images.visible_in_gallery is
  'Admin-approved image shown in the public image-only Gallery. Default false.';

-- One image record per product and URL. Existing data was checked for duplicates.
create unique index if not exists product_images_product_url_uidx
  on public.product_images (product_id, url);

-- One Storage object path may not be recorded twice. Static paths may be null.
create unique index if not exists product_images_storage_path_uidx
  on public.product_images (storage_path)
  where storage_path is not null;

create index if not exists product_images_gallery_idx
  on public.product_images (sort_order, created_at, id)
  where visible_in_gallery;

do $$
begin
  if not exists (
    select 1
      from information_schema.columns
     where table_schema = 'public'
       and table_name = 'product_images'
       and column_name = 'visible_in_gallery'
  ) then
    raise exception 'catalog_gallery_and_admin: visible_in_gallery is missing';
  end if;

  if not exists (
    select 1 from pg_indexes
     where schemaname = 'public'
       and indexname = 'product_images_storage_path_uidx'
  ) then
    raise exception 'catalog_gallery_and_admin: storage path unique index is missing';
  end if;
end $$;

commit;
