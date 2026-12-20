-- PawNest · Delivery zone management
-- PREPARED, NOT APPLIED. Requires explicit owner approval before execution.
--
-- Additive only. It does not touch delivery_zones_touch, existing zone ids,
-- fees, free-delivery thresholds, order drafts, historical snapshots or any
-- unrelated table/function. It does not re-run the recovered December 18
-- migrations.
--
-- What changes:
--   * adds English/Arabic names and ETAs plus display order to delivery_zones;
--   * backfills only the four verified existing rows from the shipped copy;
--   * adds constraints and a trigger that keeps at least one active zone;
--   * makes anon read active zones only; staff read all zones; admin inserts
--     and updates; no client DELETE or TRUNCATE privilege exists;
--   * hardens order_quote so delivery rejects a missing, unknown or inactive
--     zone without changing its signature or grants.

begin;

/* ------------------------------------------------------------------ *
 * 1. Additive columns
 * ------------------------------------------------------------------ */

alter table public.delivery_zones
  add column if not exists name_en text,
  add column if not exists name_ar text,
  add column if not exists eta_en text,
  add column if not exists eta_ar text,
  add column if not exists sort_order integer not null default 0;

/* ------------------------------------------------------------------ *
 * 2. Backfill the four verified existing rows only
 *
 * English copy is from src/data/content.ts (deliveryZones). Arabic copy is
 * from src/i18n/contentAr.ts (verified existing translations). Fees and
 * free-over thresholds are not changed.
 * ------------------------------------------------------------------ */

update public.delivery_zones
   set name_en = coalesce(nullif(btrim(name_en), ''), 'Al Ahsa & Al Hofuf'),
       name_ar = coalesce(nullif(btrim(name_ar), ''), 'الأحساء والهفوف'),
       eta_en = coalesce(nullif(btrim(eta_en), ''), 'Same-day delivery'),
       eta_ar = coalesce(nullif(btrim(eta_ar), ''), 'توصيل في اليوم نفسه'),
       sort_order = case when sort_order = 0 then 10 else sort_order end
 where id = 'al-ahsa';

update public.delivery_zones
   set name_en = coalesce(nullif(btrim(name_en), ''), 'Eastern Province (Dammam, Khobar, Jubail)'),
       name_ar = coalesce(nullif(btrim(name_ar), ''), 'المنطقة الشرقية (الدمام، الخبر، الجبيل)'),
       eta_en = coalesce(nullif(btrim(eta_en), ''), '1–2 working days'),
       eta_ar = coalesce(nullif(btrim(eta_ar), ''), '1–2 يوم عمل'),
       sort_order = case when sort_order = 0 then 20 else sort_order end
 where id = 'eastern';

update public.delivery_zones
   set name_en = coalesce(nullif(btrim(name_en), ''), 'Riyadh & Qassim'),
       name_ar = coalesce(nullif(btrim(name_ar), ''), 'الرياض والقصيم'),
       eta_en = coalesce(nullif(btrim(eta_en), ''), '2–3 working days'),
       eta_ar = coalesce(nullif(btrim(eta_ar), ''), '2–3 أيام عمل'),
       sort_order = case when sort_order = 0 then 30 else sort_order end
 where id = 'riyadh';

update public.delivery_zones
   set name_en = coalesce(nullif(btrim(name_en), ''), 'Jeddah, Makkah & Madinah'),
       name_ar = coalesce(nullif(btrim(name_ar), ''), 'جدة ومكة والمدينة'),
       eta_en = coalesce(nullif(btrim(eta_en), ''), '2–4 working days'),
       eta_ar = coalesce(nullif(btrim(eta_ar), ''), '2–4 أيام عمل'),
       sort_order = case when sort_order = 0 then 40 else sort_order end
 where id = 'jeddah';

/* Fail safely instead of inventing copy if an unexpected row is missing it. */
do $$
begin
  if exists (
    select 1 from public.delivery_zones
     where nullif(btrim(name_en), '') is null
        or nullif(btrim(eta_en), '') is null
  ) then
    raise exception 'delivery_zone_management: an existing zone has no verified English name or ETA';
  end if;

  if (
    select count(*) from public.delivery_zones
     where id in ('al-ahsa', 'eastern', 'riyadh', 'jeddah')
       and nullif(btrim(name_en), '') is not null
       and nullif(btrim(eta_en), '') is not null
  ) <> 4 then
    raise exception 'delivery_zone_management: the four verified delivery zones are not all present';
  end if;
end $$;

alter table public.delivery_zones
  alter column name_en set not null,
  alter column eta_en set not null;

alter table public.delivery_zones drop constraint if exists delivery_zones_name_en_present;
alter table public.delivery_zones
  add constraint delivery_zones_name_en_present check (char_length(btrim(name_en)) > 0);

alter table public.delivery_zones drop constraint if exists delivery_zones_eta_en_present;
alter table public.delivery_zones
  add constraint delivery_zones_eta_en_present check (char_length(btrim(eta_en)) > 0);

alter table public.delivery_zones drop constraint if exists delivery_zones_name_ar_blank;
alter table public.delivery_zones
  add constraint delivery_zones_name_ar_blank
  check (name_ar is null or char_length(btrim(name_ar)) > 0);

alter table public.delivery_zones drop constraint if exists delivery_zones_eta_ar_blank;
alter table public.delivery_zones
  add constraint delivery_zones_eta_ar_blank
  check (eta_ar is null or char_length(btrim(eta_ar)) > 0);

alter table public.delivery_zones drop constraint if exists delivery_zones_sort_order_nonnegative;
alter table public.delivery_zones
  add constraint delivery_zones_sort_order_nonnegative check (sort_order >= 0);

/* ------------------------------------------------------------------ *
 * 3. Keep at least one active delivery zone
 * ------------------------------------------------------------------ */

create or replace function public.guard_delivery_zone_last_active()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.active and not new.active then
    if not exists (
      select 1 from public.delivery_zones z
       where z.id <> old.id and z.active
    ) then
      raise exception 'At least one delivery zone must stay active' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.guard_delivery_zone_last_active() from public, anon, authenticated;

drop trigger if exists delivery_zones_guard_last_active on public.delivery_zones;
create trigger delivery_zones_guard_last_active
  before update of active on public.delivery_zones
  for each row execute function public.guard_delivery_zone_last_active();

-- Existing trigger delivery_zones_touch is intentionally preserved untouched.

/* ------------------------------------------------------------------ *
 * 4. RLS and table privileges
 *
 * anon: active zones only, SELECT only.
 * authenticated staff/admin: read every zone; insert/update policies require
 * is_admin(). Staff and anon have no write policy.
 * No client DELETE or TRUNCATE privilege or policy is granted.
 * ------------------------------------------------------------------ */

alter table public.delivery_zones enable row level security;

drop policy if exists delivery_zones_public_read on public.delivery_zones;
create policy delivery_zones_public_read on public.delivery_zones
  for select to anon, authenticated
  using (active or public.is_staff());

drop policy if exists delivery_zones_admin_write on public.delivery_zones;
drop policy if exists delivery_zones_admin_insert on public.delivery_zones;
drop policy if exists delivery_zones_admin_update on public.delivery_zones;
drop policy if exists delivery_zones_admin_delete on public.delivery_zones;

create policy delivery_zones_admin_insert on public.delivery_zones
  for insert to authenticated
  with check (public.is_admin());

create policy delivery_zones_admin_update on public.delivery_zones
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

revoke all on table public.delivery_zones from public, anon, authenticated;
grant select on table public.delivery_zones to anon, authenticated;
grant insert, update on table public.delivery_zones to authenticated;

/* ------------------------------------------------------------------ *
 * 5. order_quote: reject missing, unknown and inactive delivery zones
 *
 * Signature, return keys, security definer and execute grants are unchanged.
 * Pickup still returns fee 0 and never needs a zone.
 * ------------------------------------------------------------------ */

create or replace function public.order_quote(
  p_lines jsonb,
  p_zone text default null,
  p_fulfilment text default 'delivery',
  p_code text default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_line jsonb;
  v_product text;
  v_variant uuid;
  v_options jsonb;
  v_quantity integer;
  v_is_bundle boolean;
  v_res jsonb;
  v_unit numeric;
  v_regular numeric;
  v_subtotal numeric := 0;
  v_bundle_subtotal numeric := 0;
  v_units jsonb := '{}'::jsonb;
  v_missing jsonb := '[]'::jsonb;
  v_errors jsonb := '[]'::jsonb;
  v_out_lines jsonb := '[]'::jsonb;
  v_promo jsonb;
  v_discount numeric := 0;
  v_fee numeric := 0;
  v_zone public.delivery_zones;
  v_fulfilment text := coalesce(p_fulfilment, 'delivery');
  v_bundle jsonb;
  v_bundle_price numeric;
  v_bl jsonb;
  v_bq integer;
  v_comp text;
  v_comp_elem jsonb;
  v_comp_res jsonb;
  v_comp_available integer;
  v_bundle_valid boolean;
  v_bundle_seen jsonb;
begin
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' then
    return jsonb_build_object('ok', false, 'reason', 'invalid_lines', 'product_subtotal', 0,
      'discount', 0, 'delivery_fee', 0, 'total', 0, 'unit_prices', '{}'::jsonb,
      'lines', '[]'::jsonb, 'missing', '[]'::jsonb);
  end if;

  for v_line in select value from jsonb_array_elements(p_lines) loop
    v_is_bundle := coalesce((v_line ->> 'is_bundle')::boolean, false);

    if v_is_bundle then
      if coalesce(v_line ->> 'quantity', '') !~ '^[0-9]+$' then
        v_errors := v_errors || to_jsonb('invalid_bundle_quantity'::text);
        continue;
      end if;
      v_bq := (v_line ->> 'quantity')::integer;
      if v_bq = 0 then continue; end if;
      if v_bq <> 1 then
        v_errors := v_errors || to_jsonb('bundle_quantity_limit'::text);
        continue;
      end if;
      select config_json -> 'royalBundle' into v_bundle
        from public.storefront_config where id = 'global';
      if v_bundle is null
         or jsonb_typeof(v_bundle) <> 'object'
         or coalesce((v_bundle ->> 'enabled')::boolean, false) = false
         or coalesce(v_bundle ->> 'id', '') <> coalesce(v_line ->> 'product_id', '') then
        v_errors := v_errors || to_jsonb('bundle_unavailable'::text);
        continue;
      end if;
      if coalesce(v_bundle ->> 'price', '') !~ '^[0-9]+(\.[0-9]+)?$' then
        v_errors := v_errors || to_jsonb('bundle_configuration_missing'::text);
        continue;
      end if;
      v_bundle_price := (v_bundle ->> 'price')::numeric;
      -- Missing keys make jsonb_typeof() return SQL NULL, so test existence
      -- first and keep array-length in its own branch.
      if not (v_bundle ? 'productIds')
         or jsonb_typeof(v_bundle -> 'productIds') <> 'array' then
        v_errors := v_errors || to_jsonb('bundle_components_missing'::text);
        continue;
      end if;
      if jsonb_array_length(v_bundle -> 'productIds') = 0 then
        v_errors := v_errors || to_jsonb('bundle_components_missing'::text);
        continue;
      end if;
      v_bundle_valid := true;
      v_bundle_seen := '[]'::jsonb;
      for v_comp_elem in select value from jsonb_array_elements(v_bundle -> 'productIds') loop
        if jsonb_typeof(v_comp_elem) <> 'string' then
          v_errors := v_errors || to_jsonb('bundle_component_invalid'::text);
          v_bundle_valid := false;
          continue;
        end if;
        v_comp := btrim(v_comp_elem #>> '{}');
        if v_comp = '' then
          v_errors := v_errors || to_jsonb('bundle_component_invalid'::text);
          v_bundle_valid := false;
          continue;
        end if;
        if v_bundle_seen ? v_comp then
          v_errors := v_errors || to_jsonb('bundle_component_duplicate'::text);
          v_bundle_valid := false;
          continue;
        end if;
        v_bundle_seen := v_bundle_seen || to_jsonb(v_comp);
        v_comp_res := public.catalog_resolve_line(v_comp, null, '{}'::jsonb);
        if not coalesce((v_comp_res ->> 'ok')::boolean, false)
           or coalesce(v_comp_res ->> 'inventory_mode', '') <> 'product' then
          v_errors := v_errors || to_jsonb('bundle_component_unavailable'::text);
          v_bundle_valid := false;
          continue;
        end if;
        v_comp_available := 0;
        select coalesce(i.quantity, 0) into v_comp_available
          from public.inventory i
         where i.product_id = v_comp and i.variant_id is null;
        v_comp_available := coalesce(v_comp_available, 0);
        if v_comp_available < 1 then
          v_errors := v_errors || to_jsonb('bundle_component_out_of_stock'::text);
          v_bundle_valid := false;
        end if;
      end loop;
      if not v_bundle_valid then
        continue;
      end if;
      v_bundle_subtotal := v_bundle_subtotal + v_bundle_price;
      v_units := v_units || jsonb_build_object(v_bundle ->> 'id', v_bundle_price);
      v_out_lines := v_out_lines || jsonb_build_object(
        'is_bundle', true,
        'bundle_id', v_bundle ->> 'id',
        'quantity', 1,
        'unit_price', v_bundle_price,
        'line_total', v_bundle_price
      );
      continue;
    end if;

    if coalesce(v_line ->> 'quantity', '') !~ '^[0-9]+$' then
      v_errors := v_errors || to_jsonb('invalid_quantity'::text);
      continue;
    end if;
    v_quantity := (v_line ->> 'quantity')::integer;
    if v_quantity = 0 then continue; end if;
    if v_quantity > 20 then
      v_errors := v_errors || to_jsonb('quantity_limit'::text);
      continue;
    end if;

    v_product := nullif(btrim(coalesce(v_line ->> 'product_id', '')), '');
    if v_product is null then
      v_errors := v_errors || to_jsonb('product_required'::text);
      continue;
    end if;

    v_variant := null;
    if nullif(v_line ->> 'variant_id', '') is not null then
      if (v_line ->> 'variant_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        v_errors := v_errors || to_jsonb('invalid_variant'::text);
        continue;
      end if;
      v_variant := (v_line ->> 'variant_id')::uuid;
    end if;
    v_options := case when jsonb_typeof(v_line -> 'options') = 'object'
      then v_line -> 'options' else '{}'::jsonb end;

    v_res := public.catalog_resolve_line(v_product, v_variant, v_options);
    if not coalesce((v_res ->> 'ok')::boolean, false) then
      v_errors := v_errors || jsonb_build_object('product_id', v_product, 'reason', v_res ->> 'reason');
      v_missing := v_missing || to_jsonb(v_product);
      continue;
    end if;

    v_unit := (v_res ->> 'unit_price')::numeric;
    v_regular := (v_res ->> 'regular_price')::numeric;
    v_subtotal := v_subtotal + v_unit * v_quantity;
    v_units := v_units || jsonb_build_object(v_product, v_unit);
    v_out_lines := v_out_lines || jsonb_build_object(
      'line_key', v_res ->> 'line_key',
      'product_id', v_product,
      'variant_id', v_res -> 'variant_id',
      'options', v_res -> 'selected_options',
      'sku', v_res ->> 'sku',
      'product_name_en', v_res ->> 'product_name_en',
      'product_name_ar', v_res ->> 'product_name_ar',
      'variant_name_en', v_res ->> 'variant_name_en',
      'variant_name_ar', v_res ->> 'variant_name_ar',
      'quantity', v_quantity,
      'regular_price', v_regular,
      'unit_price', v_unit,
      'line_total', round(v_unit * v_quantity, 2)
    );
  end loop;

  v_subtotal := round(v_subtotal + v_bundle_subtotal, 2);

  if p_code is not null and btrim(p_code) <> '' then
    v_promo := public.promo_preview(p_code, p_lines);
    if coalesce((v_promo ->> 'valid')::boolean, false) then
      v_discount := round((v_promo ->> 'discount')::numeric, 2);
    end if;
  end if;

  if v_fulfilment <> 'pickup' then
    if p_zone is null or btrim(p_zone) = '' or btrim(p_zone) = 'pickup' then
      v_errors := v_errors || to_jsonb('missing_delivery_zone'::text);
    else
      select * into v_zone
        from public.delivery_zones z
       where z.id = btrim(p_zone)
         and z.active;
      if found then
        v_fee := case when v_subtotal < v_zone.free_over then v_zone.fee else 0 end;
      else
        v_errors := v_errors || to_jsonb('unknown_delivery_zone'::text);
      end if;
    end if;
  end if;

  return jsonb_build_object(
    'ok', jsonb_array_length(v_errors) = 0,
    'reason', case when jsonb_array_length(v_errors) > 0 then v_errors ->> 0 else 'ok' end,
    'product_subtotal', v_subtotal,
    'discount', v_discount,
    'delivery_fee', v_fee,
    'total', greatest(0, v_subtotal - v_discount + v_fee),
    'unit_prices', v_units,
    'lines', v_out_lines,
    'errors', v_errors,
    'missing', v_missing,
    'promo_reason', coalesce(v_promo ->> 'reason', 'none')
  );
end;
$$;

revoke all on function public.order_quote(jsonb, text, text, text) from public;
grant execute on function public.order_quote(jsonb, text, text, text) to anon, authenticated;

/* ------------------------------------------------------------------ *
 * 6. Self-check
 * ------------------------------------------------------------------ */

do $$
begin
  if not exists (
    select 1 from pg_trigger
     where tgname = 'delivery_zones_touch'
       and tgrelid = 'public.delivery_zones'::regclass
  ) then
    raise exception 'delivery_zone_management: delivery_zones_touch trigger is missing';
  end if;

  if not exists (
    select 1 from pg_trigger
     where tgname = 'delivery_zones_guard_last_active'
       and tgrelid = 'public.delivery_zones'::regclass
  ) then
    raise exception 'delivery_zone_management: delivery_zones_guard_last_active trigger is missing';
  end if;

  if exists (
    select 1 from pg_policies
     where schemaname = 'public'
       and tablename = 'delivery_zones'
       and cmd in ('DELETE', 'ALL')
  ) then
    raise exception 'delivery_zone_management: a delivery_zones delete or all policy still exists';
  end if;

  if exists (
    select 1 from pg_policies
     where schemaname = 'public'
       and tablename = 'delivery_zones'
       and cmd in ('INSERT', 'UPDATE')
       and coalesce(qual, '') not like '%is_admin%'
       and coalesce(with_check, '') not like '%is_admin%'
  ) then
    raise exception 'delivery_zone_management: a delivery_zones write policy is not admin-only';
  end if;

  if exists (
    select 1 from pg_policies
     where schemaname = 'public'
       and tablename = 'delivery_zones'
       and 'anon' = any (roles)
       and cmd <> 'SELECT'
  ) then
    raise exception 'delivery_zone_management: anon still has a non-select policy';
  end if;

  if has_table_privilege('anon', 'public.delivery_zones', 'INSERT')
     or has_table_privilege('anon', 'public.delivery_zones', 'UPDATE')
     or has_table_privilege('anon', 'public.delivery_zones', 'DELETE')
     or has_table_privilege('anon', 'public.delivery_zones', 'TRUNCATE') then
    raise exception 'delivery_zone_management: anon has a delivery_zones write privilege';
  end if;

  if has_table_privilege('authenticated', 'public.delivery_zones', 'DELETE')
     or has_table_privilege('authenticated', 'public.delivery_zones', 'TRUNCATE') then
    raise exception 'delivery_zone_management: authenticated has DELETE or TRUNCATE';
  end if;

  if not has_table_privilege('anon', 'public.delivery_zones', 'SELECT')
     or not has_table_privilege('authenticated', 'public.delivery_zones', 'SELECT')
     or not has_table_privilege('authenticated', 'public.delivery_zones', 'INSERT')
     or not has_table_privilege('authenticated', 'public.delivery_zones', 'UPDATE') then
    raise exception 'delivery_zone_management: required table grants are missing';
  end if;

  if not has_function_privilege('anon', 'public.order_quote(jsonb,text,text,text)', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.order_quote(jsonb,text,text,text)', 'EXECUTE') then
    raise exception 'delivery_zone_management: order_quote execute grant is missing';
  end if;
end $$;

commit;
