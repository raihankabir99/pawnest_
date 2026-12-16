-- Rollback helper captured from the staging database before migration 2.
-- Restores the replaced functions and removes only the new migration-2 triggers.
CREATE OR REPLACE FUNCTION public.guard_order_promo()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_redemption public.promo_redemptions;
  v_line jsonb;
  v_product text;
  v_quantity integer;
  v_is_bundle boolean;
  v_unit numeric;
  v_subtotal numeric := 0;
  v_missing boolean := false;
  v_bundles integer;
  v_discount numeric := 0;
  v_zone public.delivery_zones;
  v_fulfilment text;
  v_has_promo boolean;
begin
  v_bundles := jsonb_array_length(coalesce(new.items_json -> 'bundleLines', '[]'::jsonb));
  v_fulfilment := coalesce(new.fulfilment_method, 'delivery');

  for v_line in select * from jsonb_array_elements(coalesce(new.items_json -> 'lines', '[]'::jsonb)) loop
    v_is_bundle := coalesce((v_line ->> 'is_bundle')::boolean, false);
    v_quantity := greatest(0, coalesce((v_line ->> 'quantity')::integer, 0));
    v_product := v_line ->> 'product_id';
    continue when v_is_bundle or v_quantity = 0 or v_product is null;

    v_unit := public.product_unit_price(v_product);
    if v_unit is null then
      v_missing := true;
      exit;
    end if;
    v_subtotal := v_subtotal + v_unit * v_quantity;
  end loop;

  select * into v_redemption
    from public.promo_redemptions r
   where r.order_reference = new.reference_code;
  v_has_promo := found
    and new.promo_code is not null
    and v_redemption.promo_code = new.promo_code;

  -- No server price for a product: keep the recorded subtotal, but a discount
  -- still needs a real reservation and the total is always recomputed.
  if v_missing then
    if v_has_promo then
      new.discount_amount := least(greatest(0, coalesce(new.subtotal, 0)), v_redemption.discount_amount);
    else
      new.discount_amount := 0;
      new.promo_code := null;
      new.promo_percent := 0;
      new.eligible_subtotal := 0;
    end if;
    new.total := greatest(0, coalesce(new.subtotal, 0) - coalesce(new.discount_amount, 0) + coalesce(new.delivery_fee, 0));
    return new;
  end if;

  if v_bundles = 0 then
    new.subtotal := round(v_subtotal, 2);
    new.price_snapshot := (
      select coalesce(jsonb_agg(jsonb_build_object(
        'productId', l ->> 'product_id',
        'quantity', (l ->> 'quantity')::integer,
        'unitPrice', public.product_unit_price(l ->> 'product_id'),
        'regularPrice', (select p.regular_price from public.product_prices p where p.product_id = l ->> 'product_id')
      )), '[]'::jsonb)
      from jsonb_array_elements(coalesce(new.items_json -> 'lines', '[]'::jsonb)) l
      where coalesce((l ->> 'is_bundle')::boolean, false) = false
    );

    if v_has_promo then
      new.discount_amount := least(new.subtotal, v_redemption.discount_amount);
      new.promo_percent := v_redemption.discount_percent;
      new.eligible_subtotal := least(new.subtotal, v_redemption.eligible_subtotal);
    else
      new.discount_amount := 0;
      new.promo_code := null;
      new.promo_percent := 0;
      new.eligible_subtotal := 0;
    end if;

    if v_fulfilment <> 'pickup' then
      select * into v_zone from public.delivery_zones z
       where z.id = (new.items_json ->> 'zoneId') and z.active;
      if found then
        new.delivery_fee := case when new.subtotal < v_zone.free_over then v_zone.fee else 0 end;
      else
        new.delivery_fee := 0;
      end if;
    else
      new.delivery_fee := 0;
    end if;

    new.total := greatest(0, new.subtotal - new.discount_amount + new.delivery_fee);
  else
    -- A bundle price lives in the shared storefront settings, so the recorded
    -- subtotal stands. The discount still needs its reservation, and the total
    -- is recomputed so a client cannot send a lower one.
    if v_has_promo then
      new.discount_amount := least(greatest(0, coalesce(new.subtotal, 0)), v_redemption.discount_amount);
    else
      new.discount_amount := 0;
      new.promo_code := null;
      new.promo_percent := 0;
      new.eligible_subtotal := 0;
    end if;
    new.total := greatest(0, coalesce(new.subtotal, 0) - coalesce(new.discount_amount, 0) + coalesce(new.delivery_fee, 0));
  end if;

  return new;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.order_quote(p_lines jsonb, p_zone text DEFAULT NULL::text, p_fulfilment text DEFAULT 'delivery'::text, p_code text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_line jsonb;
  v_product text;
  v_quantity integer;
  v_is_bundle boolean;
  v_unit numeric;
  v_regular numeric;
  v_subtotal numeric := 0;
  v_units jsonb := '{}'::jsonb;
  v_missing jsonb := '[]'::jsonb;
  v_promo jsonb;
  v_discount numeric := 0;
  v_fee numeric := 0;
  v_zone public.delivery_zones;
  v_fulfilment text := coalesce(p_fulfilment, 'delivery');
begin
  for v_line in select * from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) loop
    v_is_bundle := coalesce((v_line ->> 'is_bundle')::boolean, false);
    v_quantity := greatest(0, coalesce((v_line ->> 'quantity')::integer, 0));
    v_product := v_line ->> 'product_id';
    continue when v_is_bundle or v_quantity = 0 or v_product is null;

    select p.regular_price into v_regular
      from public.product_prices p where p.product_id = v_product;
    if not found then
      v_missing := v_missing || to_jsonb(v_product);
      continue;
    end if;

    v_unit := coalesce(public.product_unit_price(v_product), v_regular, 0);
    v_subtotal := v_subtotal + v_unit * v_quantity;
    v_units := v_units || jsonb_build_object(v_product, v_unit);
  end loop;

  v_subtotal := round(v_subtotal, 2);

  if p_code is not null and btrim(p_code) <> '' then
    v_promo := public.promo_preview(p_code, p_lines);
    if coalesce((v_promo ->> 'valid')::boolean, false) then
      v_discount := round((v_promo ->> 'discount')::numeric, 2);
    end if;
  end if;

  if v_fulfilment <> 'pickup' and p_zone is not null and p_zone <> 'pickup' then
    select * into v_zone from public.delivery_zones z where z.id = p_zone and z.active;
    if found and v_subtotal < v_zone.free_over then
      v_fee := v_zone.fee;
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'product_subtotal', v_subtotal,
    'discount', v_discount,
    'delivery_fee', v_fee,
    'total', greatest(0, v_subtotal - v_discount + v_fee),
    'unit_prices', v_units,
    'missing', v_missing,
    'promo_reason', coalesce(v_promo ->> 'reason', 'none')
  );
end;
$function$
;
CREATE OR REPLACE FUNCTION public.product_unit_price(p_product_id text)
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case
    when p.regular_price is null then 0
    when p.active
      and (p.starts_at is null or now() >= p.starts_at)
      and (p.ends_at is null or now() <= p.ends_at)
      and (
        (p.sale_price is not null and p.sale_price > 0 and p.sale_price < p.regular_price)
        or p.percent > 0
      )
    then least(
      p.regular_price,
      coalesce(nullif(p.sale_price, 0), round(p.regular_price * (100 - p.percent) / 100))
    )
    else p.regular_price
  end
  from public.product_prices p
  where p.product_id = p_product_id;
$function$
;
CREATE OR REPLACE FUNCTION public.promo_preview(p_code text, p_lines jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_promo public.promo_codes;
  v_line jsonb;
  v_product text;
  v_category text;
  v_quantity integer;
  v_unit numeric;
  v_regular numeric;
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
  if v_promo.usage_limit > 0 and v_promo.used_count >= v_promo.usage_limit then
    return jsonb_build_object('valid', false, 'reason', 'usage_limit', 'discount', 0);
  end if;

  for v_line in select * from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) loop
    v_is_bundle := coalesce((v_line ->> 'is_bundle')::boolean, false);
    v_quantity := greatest(0, coalesce((v_line ->> 'quantity')::integer, 0));
    v_product := v_line ->> 'product_id';
    continue when v_is_bundle or v_quantity = 0 or v_product is null;

    select p.regular_price, p.category
      into v_regular, v_category
      from public.product_prices p
      where p.product_id = v_product;

    if not found then
      continue;
    end if;

    v_unit := coalesce(public.product_unit_price(v_product), v_regular, 0);

    v_eligible := v_promo.include_all
      or exists (
        select 1 from public.promo_eligible_products e
        where e.promo_id = v_promo.id and e.product_id = v_product
      )
      or exists (
        select 1 from public.promo_eligible_categories c
        where c.promo_id = v_promo.id and c.category_id = v_category
      );

    if v_eligible and exists (
      select 1 from public.promo_excluded_products x
      where x.promo_id = v_promo.id and x.product_id = v_product
    ) then
      v_eligible := false;
    end if;

    if v_eligible and v_category in ('rare-parrots', 'aquarium-fish', 'tortoises')
       and not v_promo.allow_animals then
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
$function$
;
CREATE OR REPLACE FUNCTION public.update_order_details(p_reference text, p_phone text, p_payload jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_phone text := right(regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g'), 9);
  v_fulfilment text := coalesce(p_payload ->> 'fulfilment', 'delivery');
  v_count integer;
begin
  if p_reference is null or v_phone = '' then
    return false;
  end if;

  update public.order_drafts
     set customer_name = coalesce(nullif(btrim(p_payload ->> 'customer_name'), ''), customer_name),
         notes = p_payload ->> 'notes',
         fulfilment_method = case when v_fulfilment = 'pickup' then 'pickup' else 'delivery' end,
         delivery_city = case when v_fulfilment = 'pickup' then null else nullif(p_payload -> 'delivery' ->> 'city', '') end,
         delivery_area = case when v_fulfilment = 'pickup' then null else nullif(p_payload -> 'delivery' ->> 'area', '') end,
         delivery_address = case when v_fulfilment = 'pickup' then null else nullif(p_payload -> 'delivery' ->> 'address', '') end,
         pickup_showroom = case when v_fulfilment = 'pickup' then nullif(p_payload -> 'pickup' ->> 'showroom', '') else null end,
         pickup_date = case when v_fulfilment = 'pickup' then nullif(p_payload -> 'pickup' ->> 'date', '') else null end,
         pickup_time = case when v_fulfilment = 'pickup' then nullif(p_payload -> 'pickup' ->> 'time', '') else null end,
         updated_at = now()
   where reference_code = p_reference
     and right(regexp_replace(coalesce(customer_phone, ''), '[^0-9]', '', 'g'), 9) = v_phone
     and coalesce(payment_status, 'unpaid') = 'unpaid'
     and coalesce(status, 'draft') in ('draft', 'sent_whatsapp');

  get diagnostics v_count = row_count;
  return v_count > 0;
end;
$function$
;

drop trigger if exists order_drafts_capture_lines on public.order_drafts;
drop trigger if exists order_drafts_stock_lifecycle on public.order_drafts;
drop trigger if exists order_drafts_protect_snapshot on public.order_drafts;
drop trigger if exists order_drafts_guard_status on public.order_drafts;
