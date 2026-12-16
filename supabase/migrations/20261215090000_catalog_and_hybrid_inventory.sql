-- PawNest · Catalogue, options, variants and hybrid inventory (PREPARED, NOT APPLIED)
--
-- This file is the Phase 1 migration proposal. It is additive: it creates the
-- catalogue tables, keeps the existing text product/category ids so promo rules
-- and order references keep working, and never seeds product data.
--
-- Apply order (after owner approval):
--   1. this file
--   2. approved one-time catalogue import from the existing static catalogue
--      (products, categories, existing size options, opening stock per product)
--   3. 20261215091000_catalog_server_pricing_and_orders.sql
--
-- Security model:
--   * public sees active/published rows only;
--   * admin (owner) manages catalogue rows;
--   * staff may read catalogue/inventory and use the explicit stock functions;
--   * stock can never be written directly through the API — only through the
--     security-definer functions below, and every change writes an immutable
--     movement row;
--   * staff and anon have no INSERT/UPDATE/DELETE policy on stock tables.

begin;

/* ================================================================== *
 * 1. Categories
 * ================================================================== */

create table if not exists public.categories (
  id text primary key
    check (id ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' and char_length(id) between 2 and 80),
  slug text not null unique
    check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' and char_length(slug) between 2 and 80),
  parent_id text references public.categories (id) on delete restrict,
  name_en text not null check (char_length(btrim(name_en)) between 1 and 160),
  name_ar text check (name_ar is null or char_length(btrim(name_ar)) <= 160),
  description_en text check (description_en is null or char_length(description_en) <= 4000),
  description_ar text check (description_ar is null or char_length(description_ar) <= 4000),
  image_url text check (image_url is null or char_length(image_url) <= 500),
  seo_title_en text check (seo_title_en is null or char_length(seo_title_en) <= 200),
  seo_title_ar text check (seo_title_ar is null or char_length(seo_title_ar) <= 200),
  seo_description_en text check (seo_description_en is null or char_length(seo_description_en) <= 500),
  seo_description_ar text check (seo_description_ar is null or char_length(seo_description_ar) <= 500),
  visible boolean not null default true,
  sort_order integer not null default 0,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (parent_id is null or parent_id <> id)
);

create index if not exists categories_parent_idx on public.categories (parent_id);
create index if not exists categories_visible_sort_idx on public.categories (visible, sort_order);

/* ================================================================== *
 * 2. Products
 * ================================================================== */

create table if not exists public.products (
  id text primary key
    check (id ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' and char_length(id) between 2 and 100),
  slug text not null unique
    check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' and char_length(slug) between 2 and 100),
  sku text not null
    check (sku ~ '^[A-Za-z0-9][A-Za-z0-9._-]{1,63}$'),
  name_en text not null check (char_length(btrim(name_en)) between 1 and 200),
  name_ar text check (name_ar is null or char_length(btrim(name_ar)) <= 200),
  short_description_en text check (short_description_en is null or char_length(short_description_en) <= 500),
  short_description_ar text check (short_description_ar is null or char_length(short_description_ar) <= 500),
  description_en text check (description_en is null or char_length(description_en) <= 8000),
  description_ar text check (description_ar is null or char_length(description_ar) <= 8000),
  brand text check (brand is null or char_length(brand) <= 120),
  product_type text check (product_type is null or char_length(product_type) <= 80),
  regular_price numeric(10, 2) not null default 0 check (regular_price >= 0),
  compare_at_price numeric(10, 2)
    check (compare_at_price is null or (compare_at_price >= 0 and compare_at_price >= regular_price)),
  status text not null default 'draft'
    check (status in ('draft', 'active', 'archived')),
  archived_at timestamptz,
  featured boolean not null default false,
  curated boolean not null default false,
  inventory_tracking_mode text not null default 'product'
    check (inventory_tracking_mode in ('product', 'variant')),
  seo_title_en text check (seo_title_en is null or char_length(seo_title_en) <= 200),
  seo_title_ar text check (seo_title_ar is null or char_length(seo_title_ar) <= 200),
  seo_description_en text check (seo_description_en is null or char_length(seo_description_en) <= 500),
  seo_description_ar text check (seo_description_ar is null or char_length(seo_description_ar) <= 500),
  seo_metadata jsonb not null default '{}'::jsonb
    check (jsonb_typeof(seo_metadata) = 'object'),
  species_group text check (species_group is null or char_length(species_group) <= 40),
  accessory_group text check (accessory_group is null or char_length(accessory_group) <= 40),
  specs_json jsonb not null default '[]'::jsonb
    check (jsonb_typeof(specs_json) = 'array'),
  badges_json jsonb not null default '[]'::jsonb
    check (jsonb_typeof(badges_json) = 'array'),
  rating numeric(3, 2) not null default 0 check (rating >= 0 and rating <= 5),
  review_count integer not null default 0 check (review_count >= 0),
  metadata jsonb not null default '{}'::jsonb
    check (jsonb_typeof(metadata) = 'object'),
  created_by uuid references auth.users (id) on delete set null,
  updated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists products_sku_ci_uidx on public.products (upper(sku));
create index if not exists products_status_idx on public.products (status, featured);
create index if not exists products_brand_idx on public.products (brand);

-- product_categories keeps the existing text category ids (for example
-- 'cages-habitats') so promo_eligible_categories keeps working unchanged.
create table if not exists public.product_categories (
  product_id text not null references public.products (id) on delete cascade,
  category_id text not null references public.categories (id) on delete restrict,
  is_primary boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (product_id, category_id)
);

create unique index if not exists product_categories_primary_uidx
  on public.product_categories (product_id) where is_primary;
create index if not exists product_categories_category_idx
  on public.product_categories (category_id);

create table if not exists public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id text not null references public.products (id) on delete cascade,
  url text not null check (char_length(url) between 1 and 500),
  storage_path text check (storage_path is null or char_length(storage_path) <= 300),
  alt_en text check (alt_en is null or char_length(alt_en) <= 200),
  alt_ar text check (alt_ar is null or char_length(alt_ar) <= 200),
  sort_order integer not null default 0,
  is_primary boolean not null default false,
  created_at timestamptz not null default now()
);

create unique index if not exists product_images_primary_uidx
  on public.product_images (product_id) where is_primary;
create index if not exists product_images_product_sort_idx
  on public.product_images (product_id, sort_order);

/* ================================================================== *
 * 3. Product options and explicit stock-bearing variants
 * ================================================================== */

create table if not exists public.product_options (
  id uuid primary key default gen_random_uuid(),
  product_id text not null references public.products (id) on delete cascade,
  option_key text not null check (option_key ~ '^[a-z][a-z0-9_-]{0,39}$'),
  name_en text not null check (char_length(btrim(name_en)) between 1 and 120),
  name_ar text check (name_ar is null or char_length(btrim(name_ar)) <= 120),
  required boolean not null default false,
  sort_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (product_id, option_key)
);

create table if not exists public.product_option_values (
  id uuid primary key default gen_random_uuid(),
  option_id uuid not null references public.product_options (id) on delete cascade,
  value_code text not null check (value_code ~ '^[a-z0-9][a-z0-9_-]{0,39}$'),
  label_en text not null check (char_length(btrim(label_en)) between 1 and 120),
  label_ar text check (label_ar is null or char_length(btrim(label_ar)) <= 120),
  price_adjustment numeric(10, 2) not null default 0,
  sort_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (option_id, value_code)
);

create table if not exists public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id text not null references public.products (id) on delete restrict,
  sku text not null check (sku ~ '^[A-Za-z0-9][A-Za-z0-9._-]{1,63}$'),
  name_en text check (name_en is null or char_length(name_en) <= 160),
  name_ar text check (name_ar is null or char_length(name_ar) <= 160),
  barcode text check (barcode is null or char_length(barcode) between 4 and 64),
  option_values jsonb not null default '{}'::jsonb
    check (jsonb_typeof(option_values) = 'object'),
  price numeric(10, 2) check (price is null or price >= 0),
  compare_at_price numeric(10, 2) check (compare_at_price is null or compare_at_price >= 0),
  price_adjustment numeric(10, 2) not null default 0,
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (product_id, option_values),
  check (compare_at_price is null or price is null or compare_at_price >= price),
  -- A variant uses either an explicit final price or an adjustment, never both.
  check (price is null or price_adjustment = 0)
);

create unique index if not exists product_variants_sku_ci_uidx on public.product_variants (upper(sku));
create unique index if not exists product_variants_barcode_uidx
  on public.product_variants (barcode) where barcode is not null;
create index if not exists product_variants_product_idx on public.product_variants (product_id, active, sort_order);

/* ================================================================== *
 * 4. Inventory and immutable stock movement ledger
 * ================================================================== */

create table if not exists public.inventory (
  id uuid primary key default gen_random_uuid(),
  product_id text not null references public.products (id) on delete restrict,
  variant_id uuid references public.product_variants (id) on delete restrict,
  quantity integer not null default 0 check (quantity >= 0),
  low_stock_threshold integer not null default 0 check (low_stock_threshold >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists inventory_product_level_uidx
  on public.inventory (product_id) where variant_id is null;
create unique index if not exists inventory_variant_level_uidx
  on public.inventory (variant_id) where variant_id is not null;
create index if not exists inventory_product_idx on public.inventory (product_id);

create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  product_id text not null references public.products (id) on delete restrict,
  variant_id uuid references public.product_variants (id) on delete restrict,
  previous_quantity integer not null check (previous_quantity >= 0),
  change_amount integer not null check (change_amount <> 0),
  new_quantity integer not null check (new_quantity >= 0),
  reason text not null check (char_length(btrim(reason)) between 2 and 500),
  movement_type text not null
    check (movement_type in (
      'opening', 'adjustment', 'increase', 'decrease', 'bulk_adjustment',
      'order_confirmed', 'order_cancelled', 'return_restock'
    )),
  order_id uuid references public.order_drafts (id) on delete restrict,
  order_reference text check (order_reference is null or char_length(order_reference) <= 40),
  actor_id uuid references auth.users (id) on delete set null,
  actor_label text not null default '' check (char_length(actor_label) <= 200),
  created_at timestamptz not null default now(),
  check (new_quantity = previous_quantity + change_amount)
);

create index if not exists stock_movements_product_idx
  on public.stock_movements (product_id, variant_id, created_at desc);
create index if not exists stock_movements_order_idx on public.stock_movements (order_id);
create index if not exists stock_movements_created_idx on public.stock_movements (created_at desc);

/* ================================================================== *
 * 5. Order line snapshots and stock allocations
 * ================================================================== */

create table if not exists public.order_draft_lines (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.order_drafts (id) on delete cascade,
  line_key text not null check (char_length(line_key) between 1 and 300),
  line_type text not null default 'product'
    check (line_type in ('product', 'bundle_component', 'bundle')),
  bundle_id text check (bundle_id is null or char_length(bundle_id) <= 100),
  product_id text references public.products (id) on delete restrict,
  variant_id uuid references public.product_variants (id) on delete restrict,
  selected_options jsonb not null default '{}'::jsonb
    check (jsonb_typeof(selected_options) = 'object'),
  quantity integer not null check (quantity between 1 and 20),
  unit_price numeric(10, 2) not null check (unit_price >= 0),
  regular_price numeric(10, 2) not null check (regular_price >= 0),
  product_name_en text not null,
  product_name_ar text,
  sku text not null,
  variant_label_en text,
  variant_label_ar text,
  created_at timestamptz not null default now(),
  unique (order_id, line_key),
  check (
    (line_type = 'bundle' and product_id is null and bundle_id is not null)
    or (line_type in ('product', 'bundle_component') and product_id is not null)
  )
);

create index if not exists order_draft_lines_order_idx on public.order_draft_lines (order_id);
create index if not exists order_draft_lines_product_idx on public.order_draft_lines (product_id);

create table if not exists public.order_stock_allocations (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.order_drafts (id) on delete restrict,
  order_line_id uuid not null unique references public.order_draft_lines (id) on delete restrict,
  line_key text not null,
  product_id text not null references public.products (id) on delete restrict,
  variant_id uuid references public.product_variants (id) on delete restrict,
  quantity integer not null check (quantity between 1 and 20),
  restocked_quantity integer not null default 0
    check (restocked_quantity >= 0 and restocked_quantity <= quantity),
  unit_price numeric(10, 2) not null check (unit_price >= 0),
  product_name_en text not null,
  product_name_ar text,
  sku text not null,
  selected_options jsonb not null default '{}'::jsonb
    check (jsonb_typeof(selected_options) = 'object'),
  variant_label_en text,
  variant_label_ar text,
  allocation_state text not null default 'deducted'
    check (allocation_state in ('deducted', 'released', 'restocked')),
  allocated_at timestamptz not null default now(),
  released_at timestamptz,
  restocked_at timestamptz,
  unique (order_id, line_key)
);

create index if not exists order_stock_allocations_order_idx
  on public.order_stock_allocations (order_id);
create index if not exists order_stock_allocations_product_idx
  on public.order_stock_allocations (product_id, variant_id);

/* ================================================================== *
 * 6. Existing price / promo ids are linked to the new catalogue
 *    (NOT VALID first; validated only when existing rows are clean)
 * ================================================================== */

do $$
begin
  if to_regclass('public.product_prices') is not null
     and not exists (
      select 1 from pg_constraint
      where conname = 'product_prices_product_fk'
        and conrelid = 'public.product_prices'::regclass
    ) then
    alter table public.product_prices
      add constraint product_prices_product_fk
      foreign key (product_id) references public.products (id) on delete restrict not valid;
    if not exists (
      select 1 from public.product_prices pp
      left join public.products p on p.id = pp.product_id
      where p.id is null
    ) then
      alter table public.product_prices validate constraint product_prices_product_fk;
    end if;
  end if;

  if to_regclass('public.promo_eligible_products') is not null
     and not exists (
      select 1 from pg_constraint
      where conname = 'promo_eligible_products_product_fk'
        and conrelid = 'public.promo_eligible_products'::regclass
    ) then
    alter table public.promo_eligible_products
      add constraint promo_eligible_products_product_fk
      foreign key (product_id) references public.products (id) on delete cascade not valid;
    if not exists (
      select 1 from public.promo_eligible_products e
      left join public.products p on p.id = e.product_id
      where p.id is null
    ) then
      alter table public.promo_eligible_products validate constraint promo_eligible_products_product_fk;
    end if;
  end if;

  if to_regclass('public.promo_excluded_products') is not null
     and not exists (
      select 1 from pg_constraint
      where conname = 'promo_excluded_products_product_fk'
        and conrelid = 'public.promo_excluded_products'::regclass
    ) then
    alter table public.promo_excluded_products
      add constraint promo_excluded_products_product_fk
      foreign key (product_id) references public.products (id) on delete cascade not valid;
    if not exists (
      select 1 from public.promo_excluded_products e
      left join public.products p on p.id = e.product_id
      where p.id is null
    ) then
      alter table public.promo_excluded_products validate constraint promo_excluded_products_product_fk;
    end if;
  end if;

  if to_regclass('public.promo_eligible_categories') is not null
     and not exists (
      select 1 from pg_constraint
      where conname = 'promo_eligible_categories_category_fk'
        and conrelid = 'public.promo_eligible_categories'::regclass
    ) then
    alter table public.promo_eligible_categories
      add constraint promo_eligible_categories_category_fk
      foreign key (category_id) references public.categories (id) on delete cascade not valid;
    if not exists (
      select 1 from public.promo_eligible_categories e
      left join public.categories c on c.id = e.category_id
      where c.id is null
    ) then
      alter table public.promo_eligible_categories validate constraint promo_eligible_categories_category_fk;
    end if;
  end if;
end $$;

/* ================================================================== *
 * 7. Triggers — structure, validation and immutability
 * ================================================================== */

create or replace function public.guard_category_parent_cycle()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_parent text := new.parent_id;
  v_guard integer := 0;
begin
  while v_parent is not null loop
    if v_parent = new.id then
      raise exception 'Category hierarchy cycle detected' using errcode = '23514';
    end if;
    select parent_id into v_parent from public.categories where id = v_parent;
    v_guard := v_guard + 1;
    if v_guard > 100 then
      raise exception 'Category hierarchy too deep' using errcode = '23514';
    end if;
  end loop;
  return new;
end;
$$;

drop trigger if exists categories_guard_parent_cycle on public.categories;
create trigger categories_guard_parent_cycle
  before insert or update of parent_id, id on public.categories
  for each row execute function public.guard_category_parent_cycle();

create or replace function public.set_product_archive_timestamp()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.status = 'archived' and new.archived_at is null then
    new.archived_at := now();
  elsif new.status <> 'archived' then
    new.archived_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists products_archive_timestamp on public.products;
create trigger products_archive_timestamp
  before insert or update of status, archived_at on public.products
  for each row execute function public.set_product_archive_timestamp();

create or replace function public.guard_catalog_sku_unique()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Serialise the same SKU across products and variants.
  perform pg_advisory_xact_lock(hashtext('catalog_sku:' || upper(new.sku)));
  if tg_table_name = 'products' then
    if exists (
      select 1 from public.product_variants v where upper(v.sku) = upper(new.sku)
    ) then
      raise exception 'SKU % is already used by a variant', new.sku using errcode = '23505';
    end if;
  else
    if exists (
      select 1 from public.products p where upper(p.sku) = upper(new.sku)
    ) then
      raise exception 'SKU % is already used by a product', new.sku using errcode = '23505';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists products_guard_sku_unique on public.products;
create trigger products_guard_sku_unique
  before insert or update of sku on public.products
  for each row execute function public.guard_catalog_sku_unique();

drop trigger if exists product_variants_guard_sku_unique on public.product_variants;
create trigger product_variants_guard_sku_unique
  before insert or update of sku on public.product_variants
  for each row execute function public.guard_catalog_sku_unique();

create or replace function public.guard_product_inventory_mode()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.inventory_tracking_mode is distinct from old.inventory_tracking_mode then
    if current_setting('pawnest.inventory_mode_switch', true) is distinct from new.id then
      raise exception 'Use set_product_inventory_mode() to change inventory tracking mode'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists products_guard_inventory_mode on public.products;
create trigger products_guard_inventory_mode
  before update of inventory_tracking_mode on public.products
  for each row execute function public.guard_product_inventory_mode();

create or replace function public.guard_variant_combination()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_mode text;
  v_key text;
  v_val jsonb;
  v_value text;
  v_required text;
begin
  select inventory_tracking_mode into v_mode
    from public.products where id = new.product_id;
  if not found then
    raise exception 'Unknown product for variant' using errcode = '23503';
  end if;

  if tg_op = 'INSERT' and v_mode <> 'variant' then
    raise exception 'Variants require inventory_tracking_mode = variant' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' then
    if new.product_id is distinct from old.product_id then
      raise exception 'Variant product cannot be changed' using errcode = '23514';
    end if;
    if v_mode <> 'variant' and new.option_values is distinct from old.option_values then
      raise exception 'Variant options cannot change while the product uses product-level inventory'
        using errcode = '23514';
    end if;
    if v_mode <> 'variant' and new.active and not coalesce(old.active, false) then
      raise exception 'Reactivate variant inventory mode before activating a variant'
        using errcode = '23514';
    end if;
  end if;

  for v_key, v_val in
    select key, value from jsonb_each(coalesce(new.option_values, '{}'::jsonb))
  loop
    if jsonb_typeof(v_val) <> 'string' then
      raise exception 'Variant option values must map an option key to a value code'
        using errcode = '23514';
    end if;
    v_value := v_val #>> '{}';
    if not exists (
      select 1
        from public.product_options po
        join public.product_option_values ov on ov.option_id = po.id
       where po.product_id = new.product_id
         and po.option_key = v_key
         and ov.value_code = v_value
         and (not new.active or (po.active and ov.active))
    ) then
      raise exception 'Invalid option %=% for product %', v_key, v_value, new.product_id
        using errcode = '23514';
    end if;
  end loop;

  if v_mode = 'variant' then
    select po.option_key into v_required
      from public.product_options po
     where po.product_id = new.product_id
       and po.active
       and po.required
       and not (coalesce(new.option_values, '{}'::jsonb) ? po.option_key)
     limit 1;
    if v_required is not null then
      raise exception 'Variant is missing required option %', v_required using errcode = '23514';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists product_variants_guard_combination on public.product_variants;
create trigger product_variants_guard_combination
  before insert or update of product_id, option_values, active on public.product_variants
  for each row execute function public.guard_variant_combination();

create or replace function public.guard_option_deactivation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.active and not new.active and exists (
    select 1 from public.product_variants v
     where v.product_id = new.product_id
       and v.active
       and v.option_values ? new.option_key
  ) then
    raise exception 'Deactivate variants that use option % first', new.option_key
      using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists product_options_guard_deactivation on public.product_options;
create trigger product_options_guard_deactivation
  before update of active on public.product_options
  for each row execute function public.guard_option_deactivation();

create or replace function public.guard_option_value_deactivation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_key text;
  v_product text;
begin
  if old.active and not new.active then
    select po.option_key, po.product_id into v_key, v_product
      from public.product_options po
     where po.id = new.option_id;
    if exists (
      select 1 from public.product_variants v
       where v.product_id = v_product
         and v.active
         and coalesce(v.option_values ->> v_key, '') = old.value_code
    ) then
      raise exception 'Deactivate variants that use option value %=% first', v_key, old.value_code
        using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists product_option_values_guard_deactivation on public.product_option_values;
create trigger product_option_values_guard_deactivation
  before update of active on public.product_option_values
  for each row execute function public.guard_option_value_deactivation();

create or replace function public.guard_inventory_target()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_mode text;
  v_owner text;
begin
  if current_user not in ('postgres', 'supabase_admin')
     and coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Inventory changes must use the stock functions' using errcode = '42501';
  end if;

  if tg_op = 'DELETE' then
    if old.quantity <> 0 then
      raise exception 'Cannot delete inventory with stock on hand' using errcode = '23514';
    end if;
    return old;
  end if;

  select inventory_tracking_mode into v_mode
    from public.products where id = new.product_id;
  if not found then
    raise exception 'Unknown product for inventory' using errcode = '23503';
  end if;

  if v_mode = 'product' and new.variant_id is not null then
    raise exception 'Product-level inventory cannot target a variant' using errcode = '23514';
  end if;
  if v_mode = 'variant' and new.variant_id is null then
    raise exception 'Variant-level inventory requires a variant' using errcode = '23514';
  end if;

  if new.variant_id is not null then
    select product_id into v_owner from public.product_variants where id = new.variant_id;
    if v_owner is null or v_owner <> new.product_id then
      raise exception 'Variant does not belong to product' using errcode = '23514';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists inventory_guard_target on public.inventory;
create trigger inventory_guard_target
  before insert or update or delete on public.inventory
  for each row execute function public.guard_inventory_target();

create or replace function public.prevent_stock_movement_mutation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  raise exception 'Stock movements are immutable' using errcode = '42501';
end;
$$;

drop trigger if exists stock_movements_immutable on public.stock_movements;
create trigger stock_movements_immutable
  before update or delete on public.stock_movements
  for each row execute function public.prevent_stock_movement_mutation();

create or replace function public.prevent_order_line_mutation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  raise exception 'Order line snapshots are immutable' using errcode = '42501';
end;
$$;

drop trigger if exists order_draft_lines_immutable on public.order_draft_lines;
create trigger order_draft_lines_immutable
  before update on public.order_draft_lines
  for each row execute function public.prevent_order_line_mutation();

drop trigger if exists categories_touch on public.categories;
create trigger categories_touch before update on public.categories
  for each row execute function public.touch_updated_at();

drop trigger if exists products_touch on public.products;
create trigger products_touch before update on public.products
  for each row execute function public.touch_updated_at();

drop trigger if exists product_options_touch on public.product_options;
create trigger product_options_touch before update on public.product_options
  for each row execute function public.touch_updated_at();

drop trigger if exists product_option_values_touch on public.product_option_values;
create trigger product_option_values_touch before update on public.product_option_values
  for each row execute function public.touch_updated_at();

drop trigger if exists product_variants_touch on public.product_variants;
create trigger product_variants_touch before update on public.product_variants
  for each row execute function public.touch_updated_at();

drop trigger if exists inventory_touch on public.inventory;
create trigger inventory_touch before update on public.inventory
  for each row execute function public.touch_updated_at();

/* ================================================================== *
 * 8. Row Level Security and grants
 * ================================================================== */

alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.product_categories enable row level security;
alter table public.product_images enable row level security;
alter table public.product_options enable row level security;
alter table public.product_option_values enable row level security;
alter table public.product_variants enable row level security;
alter table public.inventory enable row level security;
alter table public.stock_movements enable row level security;
alter table public.order_draft_lines enable row level security;
alter table public.order_stock_allocations enable row level security;

-- Explicit grants: default Supabase grants are too broad for stock tables.
revoke all on public.categories, public.products, public.product_categories,
  public.product_images, public.product_options, public.product_option_values,
  public.product_variants, public.inventory, public.stock_movements,
  public.order_draft_lines, public.order_stock_allocations
  from anon, authenticated;

grant select on public.categories, public.products, public.product_categories,
  public.product_images, public.product_options, public.product_option_values,
  public.product_variants, public.inventory
  to anon, authenticated;

grant select on public.stock_movements, public.order_draft_lines,
  public.order_stock_allocations to authenticated;

grant insert, update, delete on public.categories, public.products,
  public.product_categories, public.product_images, public.product_options,
  public.product_option_values, public.product_variants
  to authenticated;

-- categories
drop policy if exists categories_public_read on public.categories;
create policy categories_public_read on public.categories
  for select to anon, authenticated
  using ((archived_at is null and visible) or public.is_staff());

drop policy if exists categories_admin_write on public.categories;
create policy categories_admin_write on public.categories
  for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- products
drop policy if exists products_public_read on public.products;
create policy products_public_read on public.products
  for select to anon, authenticated
  using (status = 'active' or public.is_staff());

drop policy if exists products_admin_write on public.products;
create policy products_admin_write on public.products
  for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- product_categories
drop policy if exists product_categories_public_read on public.product_categories;
create policy product_categories_public_read on public.product_categories
  for select to anon, authenticated
  using (
    (
      exists (select 1 from public.products p where p.id = product_id and p.status = 'active')
      and exists (
        select 1 from public.categories c
        where c.id = category_id and c.archived_at is null and c.visible
      )
    )
    or public.is_staff()
  );

drop policy if exists product_categories_admin_write on public.product_categories;
create policy product_categories_admin_write on public.product_categories
  for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- product_images
drop policy if exists product_images_public_read on public.product_images;
create policy product_images_public_read on public.product_images
  for select to anon, authenticated
  using (
    exists (select 1 from public.products p where p.id = product_id and p.status = 'active')
    or public.is_staff()
  );

drop policy if exists product_images_admin_write on public.product_images;
create policy product_images_admin_write on public.product_images
  for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- product_options
drop policy if exists product_options_public_read on public.product_options;
create policy product_options_public_read on public.product_options
  for select to anon, authenticated
  using (
    (
      active
      and exists (select 1 from public.products p where p.id = product_id and p.status = 'active')
    )
    or public.is_staff()
  );

drop policy if exists product_options_admin_write on public.product_options;
create policy product_options_admin_write on public.product_options
  for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- product_option_values
drop policy if exists product_option_values_public_read on public.product_option_values;
create policy product_option_values_public_read on public.product_option_values
  for select to anon, authenticated
  using (
    (
      active
      and exists (
        select 1
          from public.product_options po
          join public.products p on p.id = po.product_id
         where po.id = option_id and po.active and p.status = 'active'
      )
    )
    or public.is_staff()
  );

drop policy if exists product_option_values_admin_write on public.product_option_values;
create policy product_option_values_admin_write on public.product_option_values
  for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- product_variants
drop policy if exists product_variants_public_read on public.product_variants;
create policy product_variants_public_read on public.product_variants
  for select to anon, authenticated
  using (
    (
      active
      and exists (select 1 from public.products p where p.id = product_id and p.status = 'active')
    )
    or public.is_staff()
  );

drop policy if exists product_variants_admin_write on public.product_variants;
create policy product_variants_admin_write on public.product_variants
  for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- inventory: public may read stock for active products; no direct writes at all
drop policy if exists inventory_public_read on public.inventory;
create policy inventory_public_read on public.inventory
  for select to anon, authenticated
  using (
    exists (select 1 from public.products p where p.id = product_id and p.status = 'active')
    or public.is_staff()
  );

-- stock_movements: desk only, read only
drop policy if exists stock_movements_staff_read on public.stock_movements;
create policy stock_movements_staff_read on public.stock_movements
  for select to authenticated using (public.is_staff());

-- order snapshots: desk only, read only
drop policy if exists order_draft_lines_staff_read on public.order_draft_lines;
create policy order_draft_lines_staff_read on public.order_draft_lines
  for select to authenticated using (public.is_staff());

drop policy if exists order_stock_allocations_staff_read on public.order_stock_allocations;
create policy order_stock_allocations_staff_read on public.order_stock_allocations
  for select to authenticated using (public.is_staff());

/* ================================================================== *
 * 9. Secure stock functions
 * ================================================================== */

create or replace function public.inventory_apply_change(
  p_product_id text,
  p_variant_id uuid,
  p_delta integer,
  p_reason text,
  p_movement_type text,
  p_order_id uuid default null,
  p_order_reference text default null,
  p_actor_id uuid default null,
  p_actor_label text default ''
)
returns public.stock_movements
language plpgsql
security definer
set search_path = public
as $$
declare
  v_mode text;
  v_inv public.inventory;
  v_prev integer;
  v_new integer;
  v_movement public.stock_movements;
begin
  if p_delta is null or p_delta = 0 then
    raise exception 'Stock change must be a non-zero integer' using errcode = '22023';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) < 2 then
    raise exception 'A stock reason is required' using errcode = '22023';
  end if;
  if p_movement_type is null or p_movement_type not in (
    'opening', 'adjustment', 'increase', 'decrease', 'bulk_adjustment',
    'order_confirmed', 'order_cancelled', 'return_restock'
  ) then
    raise exception 'Unknown stock movement type' using errcode = '22023';
  end if;

  select inventory_tracking_mode into v_mode
    from public.products where id = p_product_id;
  if not found then
    raise exception 'Unknown product %', p_product_id using errcode = '23503';
  end if;
  if (v_mode = 'product' and p_variant_id is not null)
     or (v_mode = 'variant' and p_variant_id is null) then
    raise exception 'Inventory target does not match the product inventory mode'
      using errcode = '23514';
  end if;
  if p_variant_id is not null and not exists (
    select 1 from public.product_variants
    where id = p_variant_id and product_id = p_product_id
  ) then
    raise exception 'Variant does not belong to product' using errcode = '23514';
  end if;

  perform pg_advisory_xact_lock(
    hashtext('inventory:' || p_product_id || ':' || coalesce(p_variant_id::text, ''))
  );

  if p_variant_id is null then
    insert into public.inventory (product_id, variant_id)
    values (p_product_id, null)
    on conflict (product_id) where variant_id is null do nothing;
    select * into v_inv from public.inventory
      where product_id = p_product_id and variant_id is null
      for update;
  else
    insert into public.inventory (product_id, variant_id)
    values (p_product_id, p_variant_id)
    on conflict (variant_id) where variant_id is not null do nothing;
    select * into v_inv from public.inventory
      where variant_id = p_variant_id
      for update;
  end if;

  if v_inv.id is null then
    raise exception 'Inventory row could not be created' using errcode = '23514';
  end if;

  v_prev := v_inv.quantity;
  v_new := v_prev + p_delta;
  if v_new < 0 then
    raise exception 'Insufficient stock for % (available %)', p_product_id, v_prev
      using errcode = '23514';
  end if;

  update public.inventory
     set quantity = v_new, updated_at = now()
   where id = v_inv.id;

  insert into public.stock_movements (
    product_id, variant_id, previous_quantity, change_amount, new_quantity,
    reason, movement_type, order_id, order_reference, actor_id, actor_label
  ) values (
    p_product_id, p_variant_id, v_prev, p_delta, v_new,
    btrim(p_reason), p_movement_type, p_order_id, p_order_reference,
    p_actor_id, coalesce(p_actor_label, '')
  ) returning * into v_movement;

  return v_movement;
end;
$$;

create or replace function public.inventory_adjust_stock(
  p_product_id text,
  p_variant_id uuid,
  p_delta integer,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_movement public.stock_movements;
  v_type text;
begin
  if auth.uid() is null or not public.is_staff() then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if p_delta is null or p_delta = 0 then
    raise exception 'Stock change must be a non-zero integer' using errcode = '22023';
  end if;
  v_type := case when p_delta > 0 then 'increase' else 'decrease' end;
  v_movement := public.inventory_apply_change(
    p_product_id, p_variant_id, p_delta, p_reason, v_type,
    null, null, auth.uid(), coalesce(auth.jwt() ->> 'email', auth.uid()::text)
  );
  return jsonb_build_object(
    'ok', true,
    'movement_id', v_movement.id,
    'product_id', v_movement.product_id,
    'variant_id', v_movement.variant_id,
    'previous_quantity', v_movement.previous_quantity,
    'change_amount', v_movement.change_amount,
    'new_quantity', v_movement.new_quantity,
    'movement_type', v_movement.movement_type
  );
end;
$$;

create or replace function public.inventory_set_stock(
  p_product_id text,
  p_variant_id uuid,
  p_quantity integer,
  p_reason text,
  p_movement_type text default 'adjustment'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_current integer := 0;
  v_delta integer;
  v_movement public.stock_movements;
begin
  if auth.uid() is null or not public.is_staff() then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if p_quantity is null or p_quantity < 0 then
    raise exception 'Stock quantity cannot be negative' using errcode = '23514';
  end if;
  if p_movement_type is null or p_movement_type not in ('opening', 'adjustment') then
    raise exception 'Set-stock movement type must be opening or adjustment' using errcode = '22023';
  end if;
  if p_movement_type = 'opening' and not public.is_admin() then
    raise exception 'Owner role required for opening stock movements' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(
    hashtext('inventory:' || p_product_id || ':' || coalesce(p_variant_id::text, ''))
  );

  if p_variant_id is null then
    select quantity into v_current from public.inventory
      where product_id = p_product_id and variant_id is null for update;
  else
    select quantity into v_current from public.inventory
      where variant_id = p_variant_id for update;
  end if;
  v_current := coalesce(v_current, 0);
  v_delta := p_quantity - v_current;

  if v_delta = 0 then
    return jsonb_build_object(
      'ok', true, 'movement_id', null, 'product_id', p_product_id,
      'variant_id', p_variant_id, 'previous_quantity', v_current,
      'change_amount', 0, 'new_quantity', v_current,
      'movement_type', p_movement_type
    );
  end if;

  v_movement := public.inventory_apply_change(
    p_product_id, p_variant_id, v_delta, p_reason, p_movement_type,
    null, null, auth.uid(), coalesce(auth.jwt() ->> 'email', auth.uid()::text)
  );
  return jsonb_build_object(
    'ok', true,
    'movement_id', v_movement.id,
    'product_id', v_movement.product_id,
    'variant_id', v_movement.variant_id,
    'previous_quantity', v_movement.previous_quantity,
    'change_amount', v_movement.change_amount,
    'new_quantity', v_movement.new_quantity,
    'movement_type', v_movement.movement_type
  );
end;
$$;

create or replace function public.inventory_set_low_stock_threshold(
  p_product_id text,
  p_variant_id uuid,
  p_threshold integer
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_mode text;
begin
  if auth.uid() is null or not public.is_staff() then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if p_threshold is null or p_threshold < 0 then
    raise exception 'Low-stock threshold cannot be negative' using errcode = '23514';
  end if;
  select inventory_tracking_mode into v_mode
    from public.products where id = p_product_id;
  if not found then
    raise exception 'Unknown product' using errcode = '23503';
  end if;
  if (v_mode = 'product' and p_variant_id is not null)
     or (v_mode = 'variant' and p_variant_id is null) then
    raise exception 'Threshold target does not match the product inventory mode'
      using errcode = '23514';
  end if;

  if p_variant_id is null then
    insert into public.inventory (product_id, variant_id, low_stock_threshold)
    values (p_product_id, null, p_threshold)
    on conflict (product_id) where variant_id is null
    do update set low_stock_threshold = excluded.low_stock_threshold, updated_at = now();
  else
    if not exists (
      select 1 from public.product_variants
      where id = p_variant_id and product_id = p_product_id
    ) then
      raise exception 'Variant does not belong to product' using errcode = '23514';
    end if;
    insert into public.inventory (product_id, variant_id, low_stock_threshold)
    values (p_product_id, p_variant_id, p_threshold)
    on conflict (variant_id) where variant_id is not null
    do update set low_stock_threshold = excluded.low_stock_threshold, updated_at = now();
  end if;
  return true;
end;
$$;

create or replace function public.inventory_bulk_adjust(
  p_items jsonb,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item jsonb;
  v_pid text;
  v_vid uuid;
  v_delta integer;
  v_movement public.stock_movements;
  v_results jsonb := '[]'::jsonb;
  v_count integer;
begin
  if auth.uid() is null or not public.is_staff() then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) < 2 then
    raise exception 'A stock reason is required' using errcode = '22023';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'p_items must be an array' using errcode = '22023';
  end if;
  v_count := jsonb_array_length(p_items);
  if v_count < 1 or v_count > 200 then
    raise exception 'Bulk adjustment requires between 1 and 200 items' using errcode = '22023';
  end if;

  for v_item in
    select value
      from jsonb_array_elements(p_items) with ordinality as t(value, ord)
     order by value ->> 'product_id', coalesce(value ->> 'variant_id', ''), ord
  loop
    v_pid := nullif(btrim(coalesce(v_item ->> 'product_id', '')), '');
    v_vid := nullif(v_item ->> 'variant_id', '')::uuid;
    if v_pid is null then
      raise exception 'Each bulk row needs a product_id' using errcode = '22023';
    end if;
    if coalesce(v_item ->> 'delta', '') !~ '^-?[0-9]+$' then
      raise exception 'Each bulk row needs an integer delta' using errcode = '22023';
    end if;
    v_delta := (v_item ->> 'delta')::integer;
    if v_delta = 0 then
      raise exception 'Each bulk row must change stock' using errcode = '22023';
    end if;
    v_movement := public.inventory_apply_change(
      v_pid, v_vid, v_delta, p_reason, 'bulk_adjustment',
      null, null, auth.uid(), coalesce(auth.jwt() ->> 'email', auth.uid()::text)
    );
    v_results := v_results || jsonb_build_object(
      'movement_id', v_movement.id,
      'product_id', v_movement.product_id,
      'variant_id', v_movement.variant_id,
      'previous_quantity', v_movement.previous_quantity,
      'change_amount', v_movement.change_amount,
      'new_quantity', v_movement.new_quantity
    );
  end loop;

  return jsonb_build_object('ok', true, 'results', v_results);
end;
$$;

create or replace function public.set_product_inventory_mode(
  p_product_id text,
  p_mode text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_product public.products;
  v_total integer;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'Owner role required' using errcode = '42501';
  end if;
  if p_mode is null or p_mode not in ('product', 'variant') then
    raise exception 'Unknown inventory tracking mode' using errcode = '22023';
  end if;

  select * into v_product from public.products where id = p_product_id for update;
  if not found then
    raise exception 'Unknown product' using errcode = '23503';
  end if;
  if v_product.inventory_tracking_mode = p_mode then
    return jsonb_build_object('ok', true, 'changed', false, 'mode', p_mode);
  end if;
  if v_product.status = 'active' then
    raise exception 'Unpublish the product before changing its inventory tracking mode'
      using errcode = '23514';
  end if;
  if exists (
    select 1 from public.order_stock_allocations
    where product_id = p_product_id and allocation_state = 'deducted'
  ) then
    raise exception 'Active order stock allocations must be resolved before changing mode'
      using errcode = '23514';
  end if;

  select coalesce(sum(quantity), 0) into v_total
    from public.inventory where product_id = p_product_id;
  if v_total <> 0 then
    raise exception 'Set stock to zero with an adjustment before changing inventory mode'
      using errcode = '23514';
  end if;

  if p_mode = 'product' then
    if exists (
      select 1 from public.product_variants
      where product_id = p_product_id and active
    ) then
      raise exception 'Deactivate every variant before switching to product-level inventory'
        using errcode = '23514';
    end if;
    delete from public.inventory
      where product_id = p_product_id and variant_id is not null;
  else
    delete from public.inventory
      where product_id = p_product_id and variant_id is null;
  end if;

  perform set_config('pawnest.inventory_mode_switch', p_product_id, true);
  update public.products
     set inventory_tracking_mode = p_mode, updated_at = now()
   where id = p_product_id;

  return jsonb_build_object('ok', true, 'changed', true, 'mode', p_mode);
end;
$$;

revoke all on function public.inventory_apply_change(text, uuid, integer, text, text, uuid, text, uuid, text) from public, anon, authenticated;

revoke all on function public.inventory_adjust_stock(text, uuid, integer, text) from public, anon;
revoke all on function public.inventory_set_stock(text, uuid, integer, text, text) from public, anon;
revoke all on function public.inventory_set_low_stock_threshold(text, uuid, integer) from public, anon;
revoke all on function public.inventory_bulk_adjust(jsonb, text) from public, anon;
revoke all on function public.set_product_inventory_mode(text, text) from public, anon;

grant execute on function public.inventory_adjust_stock(text, uuid, integer, text) to authenticated;
grant execute on function public.inventory_set_stock(text, uuid, integer, text, text) to authenticated;
grant execute on function public.inventory_set_low_stock_threshold(text, uuid, integer) to authenticated;
grant execute on function public.inventory_bulk_adjust(jsonb, text) to authenticated;
grant execute on function public.set_product_inventory_mode(text, text) to authenticated;

/* ================================================================== *
 * 10. Storage bucket for product and category images
 * ================================================================== */

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'catalog-images', 'catalog-images', true, 5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/avif']
)
on conflict (id) do nothing;

drop policy if exists catalog_images_public_read on storage.objects;
create policy catalog_images_public_read on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'catalog-images');

drop policy if exists catalog_images_admin_insert on storage.objects;
create policy catalog_images_admin_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'catalog-images' and public.is_admin());

drop policy if exists catalog_images_admin_update on storage.objects;
create policy catalog_images_admin_update on storage.objects
  for update to authenticated
  using (bucket_id = 'catalog-images' and public.is_admin())
  with check (bucket_id = 'catalog-images' and public.is_admin());

drop policy if exists catalog_images_admin_delete on storage.objects;
create policy catalog_images_admin_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'catalog-images' and public.is_admin());

/* ================================================================== *
 * 11. Self-check
 * ================================================================== */

do $$
declare
  t text;
begin
  foreach t in array array[
    'categories', 'products', 'product_categories', 'product_images',
    'product_options', 'product_option_values', 'product_variants',
    'inventory', 'stock_movements', 'order_draft_lines', 'order_stock_allocations'
  ] loop
    if to_regclass('public.' || t) is null then
      raise exception 'catalog_and_hybrid_inventory: table % is missing', t;
    end if;
    if not exists (
      select 1 from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = t and c.relrowsecurity
    ) then
      raise exception 'catalog_and_hybrid_inventory: RLS is off on %', t;
    end if;
  end loop;

  if not exists (
    select 1 from pg_trigger where tgname = 'stock_movements_immutable'
  ) then
    raise exception 'catalog_and_hybrid_inventory: stock movement immutability trigger is missing';
  end if;
end $$;

commit;
