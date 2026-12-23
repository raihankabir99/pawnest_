-- =====================================================================
-- PROPOSAL ONLY — NOT APPLIED TO PRODUCTION
-- File kept outside supabase/migrations so it is not auto-applied.
--
-- Purpose:
--   Enforce Royal Starter Bundle public visibility and campaign expiry on
--   the server for both order quoting and order inserts. Today enabled=false
--   is enforced, but a hidden or expired bundle can still be quoted/ordered
--   by a direct RPC/browser request.
--
-- Compatibility / security:
--   * Uses the existing storefront_config.config_json->'royalBundle' source.
--   * Missing "visible" keeps legacy behaviour (visible = true).
--   * Missing/null/empty "campaignEndsAt" means no expiry (existing default).
--   * Invalid stored expiry blocks purchase rather than allowing indefinitely.
--   * Preserves existing server-side prices, stock checks, promo rules, order
--     snapshots, trigger names and admin-only write policies.
--   * No table is created/altered/dropped and no order rows are changed.
--   * Existing order_quote / guard_order_promo ACLs are preserved by
--     CREATE OR REPLACE FUNCTION.
--
-- Apply only after owner approval and after backing up the database.
-- =====================================================================

begin;

create or replace function public.bundle_is_purchasable(
  p_bundle jsonb,
  p_now timestamptz default now()
)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_ends text;
  v_end timestamptz;
begin
  if p_bundle is null or jsonb_typeof(p_bundle) <> 'object' then
    return false;
  end if;
  if coalesce((p_bundle ->> 'enabled')::boolean, false) = false then
    return false;
  end if;
  -- Absent visible key means visible for older saved configurations.
  if coalesce((p_bundle ->> 'visible')::boolean, true) = false then
    return false;
  end if;
  v_ends := nullif(btrim(coalesce(p_bundle ->> 'campaignEndsAt', '')), '');
  if v_ends is null then
    return true;
  end if;
  begin
    v_end := v_ends::timestamptz;
  exception when others then
    -- A malformed expiry must not make an offer purchasable forever.
    return false;
  end;
  return p_now <= v_end;
end;
$$;

revoke all on function public.bundle_is_purchasable(jsonb, timestamptz) from public;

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
      if not public.bundle_is_purchasable(v_bundle, now())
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

  if v_fulfilment <> 'pickup' and p_zone is not null and p_zone <> 'pickup' then
    select * into v_zone from public.delivery_zones z where z.id = p_zone and z.active;
    if found then
      if v_subtotal < v_zone.free_over then
        v_fee := v_zone.fee;
      end if;
    else
      v_errors := v_errors || to_jsonb('unknown_delivery_zone'::text);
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

create or replace function public.guard_order_promo()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_line jsonb;
  v_product text;
  v_variant uuid;
  v_options jsonb;
  v_quantity integer;
  v_res jsonb;
  v_unit numeric;
  v_regular numeric;
  v_available integer;
  v_variant_text text;
  v_subtotal numeric := 0;
  v_bundle_subtotal numeric := 0;
  v_snapshot jsonb := '[]'::jsonb;
  v_bundle_json jsonb;
  v_bundles jsonb := coalesce(new.items_json -> 'bundleLines', '[]'::jsonb);
  v_bundle public.storefront_config%rowtype;
  v_bundle_cfg jsonb;
  v_bundle_price numeric;
  v_bundle_qty integer;
  v_bundle_line jsonb;
  v_comp text;
  v_comp_elem jsonb;
  v_comp_res jsonb;
  v_comp_available integer;
  v_req record;
  v_redemption public.promo_redemptions;
  v_has_promo boolean := false;
  v_promo_lines jsonb := '[]'::jsonb;
  v_promo_preview jsonb;
  v_fulfilment text := coalesce(new.fulfilment_method, 'delivery');
  v_zone public.delivery_zones;
begin
  if new.items_json is null or jsonb_typeof(new.items_json) <> 'object' then
    raise exception 'Order items must be an object' using errcode = '23514';
  end if;
  if jsonb_typeof(coalesce(new.items_json -> 'lines', '[]'::jsonb)) <> 'array' then
    raise exception 'Order lines must be an array' using errcode = '23514';
  end if;

  for v_line in select value from jsonb_array_elements(coalesce(new.items_json -> 'lines', '[]'::jsonb)) loop
    if coalesce((v_line ->> 'is_bundle')::boolean, false) then continue; end if;

    v_product := nullif(btrim(coalesce(v_line ->> 'product_id', v_line ->> 'productId', '')), '');
    if v_product is null then
      raise exception 'Order line is missing product_id' using errcode = '23514';
    end if;
    if coalesce(v_line ->> 'quantity', '') !~ '^[0-9]+$' then
      raise exception 'Order line quantity must be a whole number' using errcode = '23514';
    end if;
    v_quantity := (v_line ->> 'quantity')::integer;
    if v_quantity < 1 or v_quantity > 20 then
      raise exception 'Order line quantity must be between 1 and 20' using errcode = '23514';
    end if;

    v_variant := null;
    v_variant_text := coalesce(nullif(v_line ->> 'variant_id', ''), nullif(v_line ->> 'variantId', ''));
    if v_variant_text is not null then
      if v_variant_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        raise exception 'Invalid variant_id on order line' using errcode = '23514';
      end if;
      v_variant := v_variant_text::uuid;
    end if;
    v_options := case when jsonb_typeof(v_line -> 'options') = 'object'
      then v_line -> 'options' else '{}'::jsonb end;

    v_res := public.catalog_resolve_line(v_product, v_variant, v_options);
    if not coalesce((v_res ->> 'ok')::boolean, false) then
      raise exception 'Order line % is not available: %', v_product, v_res ->> 'reason'
        using errcode = '23514';
    end if;

    v_unit := (v_res ->> 'unit_price')::numeric;
    v_regular := (v_res ->> 'regular_price')::numeric;

    v_available := 0;
    if nullif(v_res ->> 'variant_id', '') is not null then
      select coalesce(quantity, 0) into v_available
        from public.inventory
       where product_id = v_product and variant_id = (v_res ->> 'variant_id')::uuid;
    else
      select coalesce(quantity, 0) into v_available
        from public.inventory
       where product_id = v_product and variant_id is null;
    end if;
    v_available := coalesce(v_available, 0);
    if v_available < v_quantity then
      raise exception 'Insufficient stock for % (requested %, available %)', v_product, v_quantity, v_available
        using errcode = '23514';
    end if;

    if exists (
      select 1 from jsonb_array_elements(v_snapshot) e
      where e ->> 'lineKey' = v_res ->> 'line_key'
    ) then
      raise exception 'Duplicate order line for %', v_product using errcode = '23514';
    end if;

    v_subtotal := v_subtotal + v_unit * v_quantity;
    v_snapshot := v_snapshot || jsonb_build_object(
      'lineKey', v_res ->> 'line_key',
      'lineType', 'product',
      'productId', v_product,
      'variantId', v_res -> 'variant_id',
      'options', v_res -> 'selected_options',
      'quantity', v_quantity,
      'unitPrice', v_unit,
      'regularPrice', v_regular,
      'sku', v_res ->> 'sku',
      'productNameEn', v_res ->> 'product_name_en',
      'productNameAr', v_res ->> 'product_name_ar',
      'variantNameEn', v_res ->> 'variant_name_en',
      'variantNameAr', v_res ->> 'variant_name_ar'
    );
  end loop;

  /* Bundle lines: price comes from the shared storefront settings; bundle
     components are read from the catalogue and get their own stock lines. */
  if jsonb_typeof(v_bundles) <> 'array' then
    raise exception 'bundleLines must be an array' using errcode = '23514';
  end if;
  if jsonb_array_length(v_bundles) > 1 then
    raise exception 'Only one bundle is allowed per order' using errcode = '23514';
  end if;
  if jsonb_array_length(v_bundles) = 1 then
    v_bundle_line := v_bundles -> 0;
    select * into v_bundle from public.storefront_config where id = 'global';
    if not found then
      raise exception 'Bundle settings are missing' using errcode = '23514';
    end if;
    v_bundle_cfg := v_bundle.config_json -> 'royalBundle';
    if not public.bundle_is_purchasable(v_bundle_cfg, now()) then
      raise exception 'Bundle is not available' using errcode = '23514';
    end if;
    if coalesce(v_bundle_cfg ->> 'id', '') <> coalesce(v_bundle_line ->> 'bundleId', '') then
      raise exception 'Unknown bundle' using errcode = '23514';
    end if;
    if coalesce(v_bundle_line ->> 'quantity', '') !~ '^[0-9]+$'
       or (v_bundle_line ->> 'quantity')::integer <> 1 then
      raise exception 'Bundle quantity must be 1' using errcode = '23514';
    end if;
    if coalesce(v_bundle_cfg ->> 'price', '') !~ '^[0-9]+(\.[0-9]+)?$' then
      raise exception 'Bundle price is not configured' using errcode = '23514';
    end if;
    v_bundle_price := (v_bundle_cfg ->> 'price')::numeric;
    -- A missing key yields NULL, and NULL <> 'array' is not true in SQL.
    -- Check existence first so a bundle without productIds can never bypass
    -- component and stock validation.
    if not (v_bundle_cfg ? 'productIds')
       or jsonb_typeof(v_bundle_cfg -> 'productIds') <> 'array' then
      raise exception 'Bundle components are not configured' using errcode = '23514';
    end if;
    if jsonb_array_length(v_bundle_cfg -> 'productIds') = 0 then
      raise exception 'Bundle components are not configured' using errcode = '23514';
    end if;

    v_bundle_subtotal := v_bundle_price;
    -- Keep the bundle as its own priced parent line. Components below carry
    -- zero revenue and create the stock allocations.
    if exists (
      select 1 from jsonb_array_elements(v_snapshot) e
      where e ->> 'lineKey' = 'bundle:' || (v_bundle_cfg ->> 'id')
    ) then
      raise exception 'Duplicate bundle line' using errcode = '23514';
    end if;
    v_snapshot := v_snapshot || jsonb_build_object(
      'lineKey', 'bundle:' || (v_bundle_cfg ->> 'id'),
      'lineType', 'bundle',
      'bundleId', v_bundle_cfg ->> 'id',
      'productId', null,
      'variantId', null,
      'options', '{}'::jsonb,
      'quantity', 1,
      'unitPrice', v_bundle_price,
      'regularPrice', v_bundle_price,
      'sku', v_bundle_cfg ->> 'id',
      'productNameEn', coalesce(v_bundle_cfg -> 'title' ->> 'en', v_bundle_cfg ->> 'id'),
      'productNameAr', nullif(v_bundle_cfg -> 'title' ->> 'ar', ''),
      'variantNameEn', null,
      'variantNameAr', null
    );
    for v_comp_elem in select value from jsonb_array_elements(v_bundle_cfg -> 'productIds') loop
      if jsonb_typeof(v_comp_elem) <> 'string' then
        raise exception 'Bundle component must be a product id string' using errcode = '23514';
      end if;
      v_comp := btrim(v_comp_elem #>> '{}');
      if v_comp = '' then
        raise exception 'Bundle component must be a product id string' using errcode = '23514';
      end if;
      v_comp_res := public.catalog_resolve_line(v_comp, null, '{}'::jsonb);
      if not coalesce((v_comp_res ->> 'ok')::boolean, false) then
        raise exception 'Bundle component % is not available: %', v_comp, v_comp_res ->> 'reason'
          using errcode = '23514';
      end if;
      if coalesce(v_comp_res ->> 'inventory_mode', '') <> 'product' then
        raise exception 'Bundle component % must use product-level inventory', v_comp
          using errcode = '23514';
      end if;
      v_comp_available := 0;
      select coalesce(quantity, 0) into v_comp_available
        from public.inventory where product_id = v_comp and variant_id is null;
      if coalesce(v_comp_available, 0) < 1 then
        raise exception 'Insufficient stock for bundle component %', v_comp using errcode = '23514';
      end if;

      if exists (
        select 1 from jsonb_array_elements(v_snapshot) e
        where e ->> 'lineKey' = 'bundle:' || (v_bundle_cfg ->> 'id') || ':' || v_comp
      ) then
        raise exception 'Bundle contains duplicate component %', v_comp using errcode = '23514';
      end if;

      v_snapshot := v_snapshot || jsonb_build_object(
        'lineKey', 'bundle:' || (v_bundle_cfg ->> 'id') || ':' || v_comp,
        'lineType', 'bundle_component',
        'bundleId', v_bundle_cfg ->> 'id',
        'productId', v_comp,
        'variantId', null,
        'options', '{}'::jsonb,
        'quantity', 1,
        'unitPrice', 0,
        'regularPrice', 0,
        'sku', v_comp_res ->> 'sku',
        'productNameEn', v_comp_res ->> 'product_name_en',
        'productNameAr', v_comp_res ->> 'product_name_ar',
        'variantNameEn', null,
        'variantNameAr', null
      );
    end loop;
  end if;

  -- Check the total requested quantity per inventory target across normal
  -- lines and bundle components. Each line must not pass against the same
  -- stock on its own.
  for v_req in
    select e ->> 'productId' as product_id,
           nullif(e ->> 'variantId', '')::uuid as variant_id,
           sum((e ->> 'quantity')::integer)::integer as requested
      from jsonb_array_elements(v_snapshot) e
     where coalesce(e ->> 'lineType', 'product') <> 'bundle'
     group by 1, 2
  loop
    v_available := 0;
    select coalesce(quantity, 0) into v_available
      from public.inventory
     where product_id = v_req.product_id
       and variant_id is not distinct from v_req.variant_id;
    v_available := coalesce(v_available, 0);
    if v_available < v_req.requested then
      raise exception 'Insufficient stock for % (requested %, available %)',
        v_req.product_id, v_req.requested, v_available using errcode = '23514';
    end if;
  end loop;

  if jsonb_array_length(v_snapshot) = 0 then
    raise exception 'Order has no items' using errcode = '23514';
  end if;

  new.subtotal := round(v_subtotal + v_bundle_subtotal, 2);
  new.price_snapshot := v_snapshot;

  -- Recalculate the promo from the real server-resolved lines. The reservation
  -- proves the use exists; it does not set the discount amount.
  select coalesce(jsonb_agg(jsonb_build_object(
           'product_id', e ->> 'productId',
           'variant_id', e -> 'variantId',
           'options', coalesce(e -> 'options', '{}'::jsonb),
           'quantity', (e ->> 'quantity')::integer
         ) order by e ->> 'lineKey'), '[]'::jsonb)
    into v_promo_lines
    from jsonb_array_elements(v_snapshot) e
   where coalesce(e ->> 'lineType', 'product') = 'product';

  select * into v_redemption
    from public.promo_redemptions r
   where r.order_reference = new.reference_code;
  v_has_promo := found
    and new.promo_code is not null
    and v_redemption.promo_code = new.promo_code;

  if v_has_promo then
    -- The use was already reserved, so the reserved use may be at the limit.
    v_promo_preview := public.promo_preview_core(v_redemption.promo_code, v_promo_lines, true);
  end if;

  if v_has_promo and coalesce((v_promo_preview ->> 'valid')::boolean, false) then
    new.discount_amount := least(
      new.subtotal,
      greatest(0, round((v_promo_preview ->> 'discount')::numeric, 2))
    );
    new.promo_code := v_redemption.promo_code;
    new.promo_percent := greatest(0, least(90, coalesce((v_promo_preview ->> 'percent')::numeric, 0)));
    new.eligible_subtotal := least(
      new.subtotal,
      greatest(0, round(coalesce((v_promo_preview ->> 'eligible_subtotal')::numeric, 0), 2))
    );
  else
    new.discount_amount := 0;
    new.promo_code := null;
    new.promo_percent := 0;
    new.eligible_subtotal := 0;
  end if;

  if v_fulfilment <> 'pickup' then
    select * into v_zone from public.delivery_zones z
     where z.id = (new.items_json ->> 'zoneId') and z.active;
    if not found then
      raise exception 'Unknown delivery zone' using errcode = '23514';
    end if;
    new.delivery_fee := case when new.subtotal < v_zone.free_over then v_zone.fee else 0 end;
  else
    new.delivery_fee := 0;
  end if;

  new.total := greatest(0, new.subtotal - new.discount_amount + new.delivery_fee);
  return new;
end;
$$;

-- Post-apply checks (read-only):
--   select public.bundle_is_purchasable(jsonb_build_object('enabled', true, 'visible', false)); -- false
--   select public.bundle_is_purchasable(jsonb_build_object('enabled', true, 'visible', true, 'campaignEndsAt', '2020-01-01T00:00:00Z')); -- false
--   select public.bundle_is_purchasable(jsonb_build_object('enabled', false, 'visible', true)); -- false
--   select public.bundle_is_purchasable(jsonb_build_object('enabled', true, 'visible', true, 'campaignEndsAt', null)); -- true

commit;
