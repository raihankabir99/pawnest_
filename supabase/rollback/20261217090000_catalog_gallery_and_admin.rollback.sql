-- Rollback for supabase/migrations/20261217090000_catalog_gallery_and_admin.sql
-- Prepared only. Run only after explicit owner approval if the Gallery
-- migration must be reversed.
--
-- This removes only the objects added by that migration. Existing products,
-- images, Storage files, stock and orders are not changed.

begin;

drop index if exists public.product_images_gallery_idx;
drop index if exists public.product_images_storage_path_uidx;
drop index if exists public.product_images_product_url_uidx;

alter table public.product_images
  drop column if exists visible_in_gallery;

commit;
