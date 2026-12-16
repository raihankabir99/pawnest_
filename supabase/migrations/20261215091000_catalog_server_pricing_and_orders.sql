-- PawNest · Server-authoritative catalogue pricing, order snapshots and stock lifecycle
-- (PREPARED, NOT APPLIED)
--
-- Prerequisite: 20261215090000_catalog_and_hybrid_inventory.sql is applied AND
-- the approved one-time catalogue import has populated products, categories,
-- variants/options and opening inventory. Without catalogue rows, every new
-- order line is refused by design — the server never trusts a client price.
--
-- What this migration changes:
--   * product price resolution reads products / product_variants / option
--     adjustments, then applies the existing product_prices discount window;
--   * order_quote, promo_preview and the order insert guard use that resolver;
--   * an order draft freezes a full line snapshot (product, variant, options,
--     SKU, names and price) in order_draft_lines;
--   * confirming an order deducts stock once, under locks, with immutable
--     movements; cancelling releases it once; a delivered return restocks only
--     through the owner-only restock_returned_item() function;
--   * item and money snapshots cannot be edited after the draft is created;
--   * invalid status jumps are refused at the database.

begin;

/* ================================================================== *
 * 1. One resolver for every line price and variant combination
 * ================================================================== */

create or replace function public.catalog_resolve_line(
  p_product_id text,
  p_variant_id uuid,
  p_options jsonb
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_product public.products;
  v_variant public.product_variants;
  v_options jsonb := coalesce(p_options, '{}'::jsonb);
  v_selected jsonb := '{}'::jsonb;
  v_key text;
  v_val jsonb;
  v_value text;
  v_ov public.product_option_values;
  v_adjust numeric := 0;
  v_regular numeric;
  v_unit numeric;
  v_sku text;
  v_category_ids jsonb := '[]'::jsonb;
  v_price public.product_prices;
  v_missing text;
  v_line_key text;
begin
  if p_product_id is null or btrim(p_product_id) = '' then
    return jsonb_build_object('ok', false, 'reason', 'product_required');
  end if;
  if jsonb_typeof(v_options) <> 'object' then
    return jsonb_build_object('ok', false, 'reason', 'invalid_options');
  end if;

  select * into v_product from public.products where id = p_product_id;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'product_not_found', 'product_id', p_product_id);
  end if;
  if v_product.status <> 'active' then
    return jsonb_build_object('ok', false, 'reason', 'product_unavailable', 'product_id', p_product_id);
  end if;

  select coalesce(jsonb_agg(pc.category_id order by pc.is_primary desc, pc.sort_order, pc.category_id), '[]'::jsonb)
    into v_category_ids
    from public.product_categories pc
   where pc.product_id = p_product_id;

  if v_product.inventory_tracking_mode = 'variant' then
    if p_variant_id is not null then
      select * into v_variant from public.product_variants
        where id = p_variant_id and product_id = p_product_id;
    elsif v_options <> '{}'::jsonb then
      select * into v_variant from public.product_variants
        where product_id = p_product_id and option_values = v_options;
    end if;
    if v_variant.id is null then
      return jsonb_build_object('ok', false, 'reason', 'variant_required', 'product_id', p_product_id);
    end if;
    if not v_variant.active then
      return jsonb_build_object('ok', false, 'reason', 'variant_unavailable', 'product_id', p_product_id);
    end if;
    v_selected := coalesce(v_variant.option_values, '{}'::jsonb);
    v_sku := v_variant.sku;
  else
    if p_variant_id is not null then
      return jsonb_build_object('ok', false, 'reason', 'unexpected_variant', 'product_id', p_product_id);
    end if;
    v_selected := v_options;
    v_sku := v_product.sku;
  end if;

  for v_key, v_val in
    select key, value from jsonb_each(v_selected)
  loop
    if jsonb_typeof(v_val) <> 'string' then
      return jsonb_build_object('ok', false, 'reason', 'invalid_options', 'product_id', p_product_id);
    end if;
    v_value := v_val #>> '{}';
    select ov.* into v_ov
      from public.product_options po
      join public.product_option_values ov on ov.option_id = po.id
     where po.product_id = p_product_id
       and po.option_key = v_key
       and po.active
       and ov.value_code = v_value
       and ov.active;
    if v_ov.id is null then
      return jsonb_build_object(
        'ok', false, 'reason', 'invalid_option',
        'product_id', p_product_id, 'option', v_key, 'value', v_value
      );
    end if;
    v_adjust := v_adjust + coalesce(v_ov.price_adjustment, 0);
  end loop;

  select po.option_key into v_missing
    from public.product_options po
   where po.product_id = p_product_id
     and po.active
     and po.required
     and not (v_selected ? po.option_key)
   limit 1;
  if v_missing is not null then
    return jsonb_build_object(
      'ok', false, 'reason', 'missing_option',
      'product_id', p_product_id, 'option', v_missing
    );
  end if;

  -- Variant mode uses one adjustment path: an explicit variant price wins;
  -- otherwise use product base plus variant adjustment. Option value
  -- adjustments apply only in product mode, so they are never added twice in
  -- variant mode.
  if v_product.inventory_tracking_mode = 'variant' then
    if v_variant.price is not null then
      v_regular := v_variant.price;
    else
      v_regular := v_product.regular_price + coalesce(v_variant.price_adjustment, 0);
    end if;
  else
    v_regular := v_product.regular_price + v_adjust;
  end if;
  v_regular := greatest(0, round(coalesce(v_regular, 0), 2));

  v_unit := v_regular;
  select * into v_price from public.product_prices where product_id = p_product_id;
  if found
     and v_price.active
     and (v_price.starts_at is null or now() >= v_price.starts_at)
     and (v_price.ends_at is null or now() <= v_price.ends_at)
     and (
       (v_price.sale_price is not null and v_price.sale_price > 0 and v_price.sale_price < v_regular)
       or v_price.percent > 0
     ) then
    v_unit := least(
      v_regular,
      coalesce(
        nullif(v_price.sale_price, 0),
        round(v_regular * (100 - least(90, greatest(0, v_price.percent))) / 100)
      )
    );
  end if;
  v_unit := greatest(0, round(coalesce(v_unit, 0), 2));

  v_line_key := p_product_id || '|' || coalesce(v_variant.id::text, '') || '|' || v_selected::text;

  return jsonb_build_object(
    'ok', true,
    'product_id', v_product.id,
    'variant_id', v_variant.id,
    'line_key', v_line_key,
    'inventory_mode', v_product.inventory_tracking_mode,
    'category_ids', v_category_ids,
    'product_name_en', v_product.name_en,
    'product_name_ar', v_product.name_ar,
    'variant_name_en', v_variant.name_en,
    'variant_name_ar', v_variant.name_ar,
    'sku', v_sku,
    'selected_options', v_selected,
    'regular_price', v_regular,
    'unit_price', v_unit,
    'discounted', v_unit < v_regular
  );
end;
$$;

/** Legacy single-argument helper: product-level unit price only. */
create or replace function public.product_unit_price(p_product_id text)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select (public.catalog_resolve_line(p_product_id, null, '{}'::jsonb) ->> 'unit_price')::numeric
   where coalesce((public.catalog_resolve_line(p_product_id, null, '{}'::jsonb) ->> 'ok')::boolean, false);
$$;

/* ================================================================== *
 * 2. Quote from catalogue rows + delivery zones + promo preview
 * ================================================================== */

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

create or replace function public.promo_preview_core(
  p_code text,
  p_lines jsonb,
  p_ignore_usage_limit boolean
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_promo public.promo_codes;
  v_line jsonb;
  v_product text;
  v_variant uuid;
  v_options jsonb;
  v_quantity integer;
  v_res jsonb;
  v_unit numeric;
  v_regular numeric;
  v_category_ids jsonb;
  v_is_bundle boolean;
  v_eligible boolean;
  v_subtotal numeric := 0;
  v_pieces integer := 0;
  v_percent numeric;
  v_discount numeric;
  v_capped boolean := false;
begin
  select * into v_promo from public.promo_codes where code = upper(btrim(p_code));
  if not found then
    return jsonb_build_object('valid', false, 'reason', 'not_found', 'discount', 0);
  end if;
  if v_promo.archived_at is not null then
    return jsonb_build_object('valid', false, 'reason', 'archived', 'discount', 0);
  end if;
  if not v_promo.active then
    return jsonb_build_object('valid', false, 'reason', 'inactive', 'discount', 0);
  end if;
  if v_promo.starts_at is not null and now() < v_promo.starts_at then
    return jsonb_build_object('valid', false, 'reason', 'not_started', 'discount', 0);
  end if;
  if v_promo.ends_at is not null and now() > v_promo.ends_at then
    return jsonb_build_object('valid', false, 'reason', 'expired', 'discount', 0);
  end if;
  if v_promo.usage_limit > 0
     and v_promo.used_count >= v_promo.usage_limit
     and not p_ignore_usage_limit then
    return jsonb_build_object('valid', false, 'reason', 'usage_limit', 'discount', 0);
  end if;

  for v_line in select value from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) loop
    v_is_bundle := coalesce((v_line ->> 'is_bundle')::boolean, false);
    if v_is_bundle then continue; end if;
    if coalesce(v_line ->> 'quantity', '') !~ '^[0-9]+$' then continue; end if;
    v_quantity := (v_line ->> 'quantity')::integer;
    if v_quantity = 0 then continue; end if;
    v_product := nullif(btrim(coalesce(v_line ->> 'product_id', '')), '');
    if v_product is null then continue; end if;

    v_variant := null;
    if nullif(v_line ->> 'variant_id', '') is not null
       and (v_line ->> 'variant_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      v_variant := (v_line ->> 'variant_id')::uuid;
    end if;
    v_options := case when jsonb_typeof(v_line -> 'options') = 'object'
      then v_line -> 'options' else '{}'::jsonb end;

    v_res := public.catalog_resolve_line(v_product, v_variant, v_options);
    if not coalesce((v_res ->> 'ok')::boolean, false) then
      continue;
    end if;
    v_unit := (v_res ->> 'unit_price')::numeric;
    v_regular := (v_res ->> 'regular_price')::numeric;
    v_category_ids := coalesce(v_res -> 'category_ids', '[]'::jsonb);

    v_eligible := v_promo.include_all
      or exists (
        select 1 from public.promo_eligible_products e
        where e.promo_id = v_promo.id and e.product_id = v_product
      )
      or exists (
        select 1 from public.promo_eligible_categories c
        where c.promo_id = v_promo.id
          and c.category_id in (select jsonb_array_elements_text(v_category_ids))
      );

    if v_eligible and exists (
      select 1 from public.promo_excluded_products x
      where x.promo_id = v_promo.id and x.product_id = v_product
    ) then
      v_eligible := false;
    end if;

    if v_eligible and not v_promo.allow_animals and exists (
      select 1 from jsonb_array_elements_text(v_category_ids) c
      where c in ('rare-parrots', 'aquarium-fish', 'tortoises')
    ) then
      v_eligible := false;
    end if;

    if v_eligible and v_unit < v_regular and not v_promo.allow_discounted then
      v_eligible := false;
    end if;

    if v_eligible then
      v_subtotal := v_subtotal + v_unit * v_quantity;
      v_pieces := v_pieces + v_quantity;
    end if;
  end loop;

  v_percent := least(90, greatest(0, v_promo.percent));
  if v_subtotal <= 0 then
    return jsonb_build_object('valid', false, 'reason', 'not_eligible', 'discount', 0,
                              'eligible_subtotal', 0, 'eligible_quantity', v_pieces, 'percent', v_percent);
  end if;
  if v_pieces < v_promo.min_quantity then
    return jsonb_build_object('valid', false, 'reason', 'min_quantity', 'discount', 0,
                              'eligible_subtotal', round(v_subtotal, 2), 'eligible_quantity', v_pieces, 'percent', v_percent);
  end if;
  if v_subtotal < v_promo.min_subtotal then
    return jsonb_build_object('valid', false, 'reason', 'min_subtotal', 'discount', 0,
                              'eligible_subtotal', round(v_subtotal, 2), 'eligible_quantity', v_pieces, 'percent', v_percent);
  end if;

  v_discount := round(v_subtotal * v_percent / 100);
  if v_promo.max_discount > 0 and v_discount > v_promo.max_discount then
    v_discount := v_promo.max_discount;
    v_capped := true;
  end if;
  v_discount := least(round(v_subtotal), greatest(0, v_discount));

  return jsonb_build_object(
    'valid', v_discount > 0,
    'reason', case when v_discount > 0 then 'ok' else 'not_eligible' end,
    'discount', v_discount,
    'eligible_subtotal', round(v_subtotal, 2),
    'eligible_quantity', v_pieces,
    'percent', v_percent,
    'capped', v_capped
  );
end;
$$;

/** Public preview: normal usage-limit rules apply. */
create or replace function public.promo_preview(p_code text, p_lines jsonb)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select public.promo_preview_core(p_code, p_lines, false);
$$;

/* ================================================================== *
 * 3. Order insert guard: resolve every line from the catalogue
 * ================================================================== */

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
    if v_bundle_cfg is null
       or jsonb_typeof(v_bundle_cfg) <> 'object'
       or coalesce((v_bundle_cfg ->> 'enabled')::boolean, false) = false then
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

/* ================================================================== *
 * 4. Immutable order snapshot and valid status moves
 * ================================================================== */

create or replace function public.protect_order_snapshot()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.items_json is distinct from old.items_json
     or new.fulfilment_method is distinct from old.fulfilment_method
     or new.subtotal is distinct from old.subtotal
     or new.delivery_fee is distinct from old.delivery_fee
     or new.discount_amount is distinct from old.discount_amount
     or new.promo_code is distinct from old.promo_code
     or new.promo_percent is distinct from old.promo_percent
     or new.eligible_subtotal is distinct from old.eligible_subtotal
     or new.price_snapshot is distinct from old.price_snapshot
     or new.total is distinct from old.total then
    raise exception 'Order items, fulfilment, prices and promo values are immutable after creation'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create or replace function public.guard_order_status_transition()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status is distinct from old.status then
    if not (
      (old.status = 'draft' and new.status in ('sent_whatsapp', 'confirmed', 'cancelled'))
      or (old.status = 'sent_whatsapp' and new.status in ('confirmed', 'cancelled'))
      or (old.status = 'confirmed' and new.status in ('packed', 'cancelled'))
      or (old.status = 'packed' and new.status in ('ready_for_pickup', 'shipped', 'cancelled'))
      or (old.status = 'ready_for_pickup' and new.status in ('delivered', 'cancelled'))
      or (old.status = 'shipped' and new.status in ('delivered', 'cancelled'))
    ) then
      raise exception 'Invalid order status transition from % to %', old.status, new.status
        using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

/* ================================================================== *
 * 4b. Customer detail edits cannot change fulfilment or money
 * ================================================================== */

create or replace function public.update_order_details(
  p_reference text,
  p_phone text,
  p_payload jsonb
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_phone text := right(regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g'), 9);
  v_fulfilment text := case when coalesce(p_payload ->> 'fulfilment', 'delivery') = 'pickup'
    then 'pickup' else 'delivery' end;
  v_count integer;
begin
  if p_reference is null or v_phone = '' then
    return false;
  end if;

  -- Fulfilment is fixed at creation. A mismatched request changes nothing, so
  -- pickup cannot become free delivery and delivery cannot silently become pickup.
  update public.order_drafts
     set customer_name = coalesce(nullif(btrim(p_payload ->> 'customer_name'), ''), customer_name),
         notes = p_payload ->> 'notes',
         delivery_city = case when fulfilment_method = 'pickup' then null
           else nullif(p_payload -> 'delivery' ->> 'city', '') end,
         delivery_area = case when fulfilment_method = 'pickup' then null
           else nullif(p_payload -> 'delivery' ->> 'area', '') end,
         delivery_address = case when fulfilment_method = 'pickup' then null
           else nullif(p_payload -> 'delivery' ->> 'address', '') end,
         pickup_showroom = case when fulfilment_method = 'pickup'
           then nullif(p_payload -> 'pickup' ->> 'showroom', '') else null end,
         pickup_date = case when fulfilment_method = 'pickup'
           then nullif(p_payload -> 'pickup' ->> 'date', '')::date else null end,
         pickup_time = case when fulfilment_method = 'pickup'
           then nullif(p_payload -> 'pickup' ->> 'time', '') else null end,
         updated_at = now()
   where reference_code = p_reference
     and right(regexp_replace(coalesce(customer_phone, ''), '[^0-9]', '', 'g'), 9) = v_phone
     and coalesce(payment_status, 'unpaid') = 'unpaid'
     and coalesce(status, 'draft') in ('draft', 'sent_whatsapp')
     and fulfilment_method = v_fulfilment;

  get diagnostics v_count = row_count;
  return v_count > 0;
end;
$$;

/* ================================================================== *
 * 5. Capture line snapshots, deduct / release stock once
 * ================================================================== */

create or replace function public.capture_order_lines()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.order_draft_lines (
    order_id, line_key, line_type, bundle_id, product_id, variant_id,
    selected_options, quantity, unit_price, regular_price,
    product_name_en, product_name_ar, sku, variant_label_en, variant_label_ar
  )
  select
    new.id,
    s ->> 'lineKey',
    coalesce(nullif(s ->> 'lineType', ''), 'product'),
    nullif(s ->> 'bundleId', ''),
    s ->> 'productId',
    nullif(s ->> 'variantId', '')::uuid,
    coalesce(s -> 'options', '{}'::jsonb),
    (s ->> 'quantity')::integer,
    (s ->> 'unitPrice')::numeric,
    (s ->> 'regularPrice')::numeric,
    s ->> 'productNameEn',
    nullif(s ->> 'productNameAr', ''),
    s ->> 'sku',
    nullif(s ->> 'variantNameEn', ''),
    nullif(s ->> 'variantNameAr', '')
  from jsonb_array_elements(coalesce(new.price_snapshot, '[]'::jsonb)) s;
  return new;
end;
$$;

create or replace function public.fulfill_order_stock(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.order_drafts;
  v_line public.order_draft_lines;
  v_target record;
  v_res jsonb;
  v_movement public.stock_movements;
  v_actor_label text := coalesce(auth.jwt() ->> 'email', 'system');
begin
  select * into v_order from public.order_drafts where id = p_order_id for update;
  if not found then
    raise exception 'Unknown order' using errcode = '23503';
  end if;

  -- Idempotency: one set of allocations per order. The order row lock makes
  -- concurrent confirmation attempts wait, then see the first allocation set.
  if exists (select 1 from public.order_stock_allocations where order_id = p_order_id) then
    return;
  end if;
  if not exists (
    select 1 from public.order_draft_lines
     where order_id = p_order_id and line_type <> 'bundle'
  ) then
    raise exception 'Order % has no stock-bearing lines', v_order.reference_code using errcode = '23514';
  end if;

  -- Lock every inventory target in a stable order before changing any row.
  for v_target in
    select distinct product_id, variant_id
      from public.order_draft_lines
     where order_id = p_order_id and line_type <> 'bundle'
     order by product_id, variant_id nulls first
  loop
    perform pg_advisory_xact_lock(
      hashtext('inventory:' || v_target.product_id || ':' || coalesce(v_target.variant_id::text, ''))
    );
  end loop;

  for v_line in
    select * from public.order_draft_lines
     where order_id = p_order_id and line_type <> 'bundle'
     order by line_key
  loop
    v_res := public.catalog_resolve_line(v_line.product_id, v_line.variant_id, v_line.selected_options);
    if not coalesce((v_res ->> 'ok')::boolean, false) then
      raise exception 'Order line % is no longer available: %', v_line.line_key, v_res ->> 'reason'
        using errcode = '23514';
    end if;

    insert into public.order_stock_allocations (
      order_id, order_line_id, line_key, product_id, variant_id, quantity,
      unit_price, product_name_en, product_name_ar, sku, selected_options,
      variant_label_en, variant_label_ar
    ) values (
      p_order_id, v_line.id, v_line.line_key, v_line.product_id, v_line.variant_id, v_line.quantity,
      v_line.unit_price, v_line.product_name_en, v_line.product_name_ar, v_line.sku, v_line.selected_options,
      v_line.variant_label_en, v_line.variant_label_ar
    );

    v_movement := public.inventory_apply_change(
      v_line.product_id, v_line.variant_id, -v_line.quantity,
      'Order ' || v_order.reference_code || ' confirmed',
      'order_confirmed', p_order_id, v_order.reference_code, auth.uid(), v_actor_label
    );
  end loop;
end;
$$;

create or replace function public.release_order_stock(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.order_drafts;
  v_alloc public.order_stock_allocations;
  v_target record;
  v_remaining integer;
  v_actor_label text := coalesce(auth.jwt() ->> 'email', 'system');
begin
  select * into v_order from public.order_drafts where id = p_order_id for update;
  if not found then
    return;
  end if;

  for v_target in
    select distinct product_id, variant_id
      from public.order_stock_allocations
     where order_id = p_order_id and allocation_state = 'deducted'
     order by product_id, variant_id nulls first
  loop
    perform pg_advisory_xact_lock(
      hashtext('inventory:' || v_target.product_id || ':' || coalesce(v_target.variant_id::text, ''))
    );
  end loop;

  for v_alloc in
    select * from public.order_stock_allocations
     where order_id = p_order_id and allocation_state = 'deducted'
     order by line_key
     for update
  loop
    v_remaining := v_alloc.quantity - v_alloc.restocked_quantity;
    if v_remaining > 0 then
      perform public.inventory_apply_change(
        v_alloc.product_id, v_alloc.variant_id, v_remaining,
        'Order ' || v_order.reference_code || ' cancelled',
        'order_cancelled', p_order_id, v_order.reference_code, auth.uid(), v_actor_label
      );
    end if;
    update public.order_stock_allocations
       set allocation_state = 'released', released_at = now()
     where id = v_alloc.id;
  end loop;
end;
$$;

create or replace function public.handle_order_stock_lifecycle()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if new.status in ('confirmed', 'packed', 'ready_for_pickup', 'shipped', 'delivered') then
      perform public.fulfill_order_stock(new.id);
    end if;
    return new;
  end if;

  if new.status is distinct from old.status then
    if new.status in ('confirmed', 'packed', 'ready_for_pickup', 'shipped', 'delivered')
       and old.status in ('draft', 'sent_whatsapp') then
      perform public.fulfill_order_stock(new.id);
    elsif new.status = 'cancelled' then
      perform public.release_order_stock(new.id);
    end if;
  end if;
  return new;
end;
$$;

/** Owner-only restock for a physically returned item. Never tied to payment. */
create or replace function public.restock_returned_item(
  p_order_id uuid,
  p_line_key text,
  p_quantity integer,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.order_drafts;
  v_alloc public.order_stock_allocations;
  v_remaining integer;
  v_movement public.stock_movements;
  v_new_restocked integer;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'Owner role required' using errcode = '42501';
  end if;
  if p_quantity is null or p_quantity < 1 then
    raise exception 'Restock quantity must be positive' using errcode = '23514';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) < 2 then
    raise exception 'A restock reason is required' using errcode = '22023';
  end if;

  select * into v_order from public.order_drafts where id = p_order_id for update;
  if not found then
    raise exception 'Unknown order' using errcode = '23503';
  end if;
  if v_order.status <> 'delivered' then
    raise exception 'Return restock requires a delivered order' using errcode = '23514';
  end if;

  select * into v_alloc
    from public.order_stock_allocations
   where order_id = p_order_id and line_key = p_line_key
   for update;
  if not found then
    raise exception 'Order line allocation not found' using errcode = '23503';
  end if;
  if v_alloc.allocation_state <> 'deducted' then
    raise exception 'This line is not in a restockable deducted state' using errcode = '23514';
  end if;
  v_remaining := v_alloc.quantity - v_alloc.restocked_quantity;
  if v_remaining <= 0 then
    raise exception 'This line was already restocked' using errcode = '23514';
  end if;
  if p_quantity > v_remaining then
    raise exception 'Restock quantity exceeds the remaining returned quantity' using errcode = '23514';
  end if;

  v_movement := public.inventory_apply_change(
    v_alloc.product_id, v_alloc.variant_id, p_quantity, p_reason, 'return_restock',
    p_order_id, v_order.reference_code, auth.uid(),
    coalesce(auth.jwt() ->> 'email', auth.uid()::text)
  );

  v_new_restocked := v_alloc.restocked_quantity + p_quantity;
  update public.order_stock_allocations
     set restocked_quantity = v_new_restocked,
         restocked_at = now(),
         allocation_state = case when v_new_restocked >= quantity then 'restocked' else 'deducted' end
   where id = v_alloc.id;

  return jsonb_build_object(
    'ok', true,
    'movement_id', v_movement.id,
    'product_id', v_movement.product_id,
    'variant_id', v_movement.variant_id,
    'change_amount', v_movement.change_amount,
    'new_quantity', v_movement.new_quantity,
    'restocked_quantity', v_new_restocked
  );
end;
$$;

/* ================================================================== *
 * 6. Triggers
 * ================================================================== */

-- guard_order_promo trigger already exists from the pricing migration.
drop trigger if exists order_drafts_capture_lines on public.order_drafts;
create trigger order_drafts_capture_lines
  after insert on public.order_drafts
  for each row execute function public.capture_order_lines();

drop trigger if exists order_drafts_stock_lifecycle on public.order_drafts;
create trigger order_drafts_stock_lifecycle
  after insert or update of status on public.order_drafts
  for each row execute function public.handle_order_stock_lifecycle();

drop trigger if exists order_drafts_protect_snapshot on public.order_drafts;
create trigger order_drafts_protect_snapshot
  before update on public.order_drafts
  for each row execute function public.protect_order_snapshot();

drop trigger if exists order_drafts_guard_status on public.order_drafts;
create trigger order_drafts_guard_status
  before update of status on public.order_drafts
  for each row execute function public.guard_order_status_transition();

/* ================================================================== *
 * 7. Grants
 * ================================================================== */

revoke all on function public.catalog_resolve_line(text, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.capture_order_lines() from public, anon, authenticated;
revoke all on function public.fulfill_order_stock(uuid) from public, anon, authenticated;
revoke all on function public.release_order_stock(uuid) from public, anon, authenticated;
revoke all on function public.handle_order_stock_lifecycle() from public, anon, authenticated;
revoke all on function public.guard_order_promo() from public, anon, authenticated;
revoke all on function public.protect_order_snapshot() from public, anon, authenticated;
revoke all on function public.guard_order_status_transition() from public, anon, authenticated;

revoke all on function public.promo_preview_core(text, jsonb, boolean) from public, anon, authenticated;
revoke all on function public.update_order_details(text, text, jsonb) from public;
revoke all on function public.product_unit_price(text) from public;
revoke all on function public.order_quote(jsonb, text, text, text) from public;
revoke all on function public.promo_preview(text, jsonb) from public;
revoke all on function public.restock_returned_item(uuid, text, integer, text) from public, anon;

grant execute on function public.update_order_details(text, text, jsonb) to anon, authenticated;
grant execute on function public.product_unit_price(text) to anon, authenticated;
grant execute on function public.order_quote(jsonb, text, text, text) to anon, authenticated;
grant execute on function public.promo_preview(text, jsonb) to anon, authenticated;
grant execute on function public.restock_returned_item(uuid, text, integer, text) to authenticated;

/* ================================================================== *
 * 8. Self-check
 * ================================================================== */

do $$
declare
  trg text;
begin
  foreach trg in array array[
    'order_drafts_guard_promo', 'order_drafts_capture_lines',
    'order_drafts_stock_lifecycle', 'order_drafts_protect_snapshot',
    'order_drafts_guard_status'
  ] loop
    if not exists (select 1 from pg_trigger where tgname = trg) then
      raise exception 'catalog_server_pricing_and_orders: trigger % is missing', trg;
    end if;
  end loop;

  if not exists (
    select 1 from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'catalog_resolve_line'
  ) then
    raise exception 'catalog_server_pricing_and_orders: catalog_resolve_line is missing';
  end if;
end $$;

commit;
