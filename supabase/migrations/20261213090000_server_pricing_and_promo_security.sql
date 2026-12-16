-- PawNest · Server-authoritative pricing and promo reservation security.
--
-- Additive only: no table is dropped, truncated or recreated and no order or
-- redemption row is deleted. This file replaces a few functions and rebuilds
-- one read-only view.
--
-- What changes:
--   * delivery fees move from the browser to `delivery_zones`;
--   * `order_quote` is the one place a price is computed from shop-owned rows;
--   * `promo_reserve` needs a real order reference and a Saudi mobile, is rate
--     limited per phone, and returns a release token;
--   * `promo_release` and `promo_repoint` need that token, so a guessed
--     reference can no longer erase a use;
--   * the order trigger recomputes prices, discount and total on insert;
--   * `update_order_details` lets a customer correct a draft without touching
--     money fields;
--   * the public promo view no longer exposes the usage count.

begin;

/* ------------------------------------------------------------------ *
 * 1. Delivery zones (the shop-owned fee table)
 * ------------------------------------------------------------------ */
create table if not exists public.delivery_zones (
  id text primary key,
  fee numeric(10, 2) not null default 0 check (fee >= 0),
  free_over numeric(10, 2) not null default 0 check (free_over >= 0),
  active boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.delivery_zones enable row level security;

drop policy if exists delivery_zones_public_read on public.delivery_zones;
create policy delivery_zones_public_read on public.delivery_zones
  for select to anon, authenticated using (true);

drop policy if exists delivery_zones_admin_write on public.delivery_zones;
create policy delivery_zones_admin_write on public.delivery_zones
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop trigger if exists delivery_zones_touch on public.delivery_zones;
create trigger delivery_zones_touch
  before update on public.delivery_zones
  for each row execute function public.touch_updated_at();

-- The same four zones the storefront ships. `do nothing` keeps owner edits.
insert into public.delivery_zones (id, fee, free_over) values
  ('al-ahsa', 25, 500),
  ('eastern', 45, 750),
  ('riyadh', 65, 1000),
  ('jeddah', 85, 1200)
on conflict (id) do nothing;

/* ------------------------------------------------------------------ *
 * 2. Reservation ownership
 * ------------------------------------------------------------------ */
alter table public.promo_redemptions
  add column if not exists release_token uuid not null default gen_random_uuid(),
  add column if not exists released_at timestamptz;

/* ------------------------------------------------------------------ *
 * 3. One quote from shop-owned prices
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
$$;

/* ------------------------------------------------------------------ *
 * 4. Reservation: reference format, phone, rate limit, release token
 * ------------------------------------------------------------------ */
create or replace function public.promo_reserve(
  p_code text,
  p_reference text,
  p_lines jsonb,
  p_phone text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_promo public.promo_codes;
  v_preview jsonb;
  v_phone text;
  v_token uuid;
  v_recent integer;
begin
  -- Only a real PawNest reference may hold a use.
  if p_reference is null or p_reference !~ '^(PN|BL)-[0-9]{2}-[0-9]{4}$' then
    return jsonb_build_object('valid', false, 'reason', 'not_found', 'discount', 0);
  end if;

  v_phone := regexp_replace(coalesce(p_phone, ''), '[^0-9+]', '', 'g');
  if v_phone !~ '^(\+?9665|05)[0-9]{8}$' then
    return jsonb_build_object('valid', false, 'reason', 'not_found', 'discount', 0);
  end if;

  -- A phone may hold a few live offers, not create them in a loop.
  select count(*) into v_recent
    from public.promo_redemptions r
   where regexp_replace(coalesce(r.customer_phone, ''), '[^0-9]', '', 'g') = regexp_replace(v_phone, '[^0-9]', '', 'g')
     and r.created_at > now() - interval '1 hour';
  if v_recent >= 8 then
    return jsonb_build_object('valid', false, 'reason', 'rate_limited', 'discount', 0);
  end if;

  -- One lock per code: two browsers cannot both take the last use.
  perform pg_advisory_xact_lock(hashtext(upper(btrim(p_code))));

  select * into v_promo from public.promo_codes where code = upper(btrim(p_code)) for update;
  if not found then
    return jsonb_build_object('valid', false, 'reason', 'not_found', 'discount', 0);
  end if;

  -- The same order asking twice gets the same answer and no second use.
  if exists (select 1 from public.promo_redemptions r where r.order_reference = p_reference) then
    return jsonb_build_object(
      'valid', true,
      'reason', 'ok',
      'already', true,
      'discount', (select discount_amount from public.promo_redemptions r where r.order_reference = p_reference),
      'release_token', (select release_token from public.promo_redemptions r where r.order_reference = p_reference)
    );
  end if;

  v_preview := public.promo_preview(p_code, p_lines);
  if not (v_preview ->> 'valid')::boolean then
    return v_preview;
  end if;

  v_token := gen_random_uuid();

  insert into public.promo_redemptions
    (promo_id, promo_code, order_reference, customer_phone, eligible_subtotal,
     discount_amount, discount_percent, lines_snapshot, release_token)
  values
    (v_promo.id, v_promo.code, p_reference, v_phone,
     (v_preview ->> 'eligible_subtotal')::numeric,
     (v_preview ->> 'discount')::numeric,
     (v_preview ->> 'percent')::numeric,
     coalesce(p_lines, '[]'::jsonb),
     v_token);

  update public.promo_codes
  set used_count = used_count + 1
  where id = v_promo.id;

  return v_preview || jsonb_build_object('release_token', v_token);
end;
$$;

/** Releases a reservation only when the caller holds its token. */
create or replace function public.promo_release(p_reference text, p_token uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_promo_id text;
begin
  delete from public.promo_redemptions
  where order_reference = p_reference
    and release_token = p_token
    and created_at > now() - interval '24 hours'
  returning promo_id into v_promo_id;

  if v_promo_id is null then
    return false;
  end if;

  update public.promo_codes
  set used_count = greatest(0, used_count - 1)
  where id = v_promo_id;
  return true;
end;
$$;

/**
 * Moves a reservation to the reference the order really uses after the cloud
 * refused the first one. Without this, a renamed order would lose its discount.
 */
create or replace function public.promo_repoint(
  p_old_reference text,
  p_new_reference text,
  p_token uuid
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_new_reference is null or p_new_reference !~ '^(PN|BL)-[0-9]{2}-[0-9]{4}$' then
    return false;
  end if;
  update public.promo_redemptions
  set order_reference = p_new_reference
  where order_reference = p_old_reference
    and release_token = p_token;
  return found;
exception
  when unique_violation then
    return false;
end;
$$;

/* ------------------------------------------------------------------ *
 * 5. A customer may correct a draft, never its money
 * ------------------------------------------------------------------ */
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
$$;

/* ------------------------------------------------------------------ *
 * 6. The order trigger recomputes money from shop-owned rows
 * ------------------------------------------------------------------ */
create or replace function public.guard_order_promo()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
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
$$;

/* ------------------------------------------------------------------ *
 * 7. Public promo view without the usage count
 * ------------------------------------------------------------------ */
drop view if exists public.promo_codes_public;
create view public.promo_codes_public as
  select id, code, label_en, label_ar, percent, max_discount, min_subtotal,
         min_quantity, starts_at, ends_at, usage_limit, active, archived_at,
         include_all, allow_animals, allow_discounted
  from public.promo_codes;

revoke all on public.promo_codes_public from anon, authenticated;
grant select on public.promo_codes_public to anon, authenticated;

/* ------------------------------------------------------------------ *
 * 8. Grants
 * ------------------------------------------------------------------ */
revoke all on function public.order_quote(jsonb, text, text, text) from public;
revoke all on function public.promo_release(text, uuid) from public;
revoke all on function public.promo_repoint(text, text, uuid) from public;
revoke all on function public.update_order_details(text, text, jsonb) from public;

grant execute on function public.order_quote(jsonb, text, text, text) to anon, authenticated;
grant execute on function public.promo_release(text, uuid) to anon, authenticated;
grant execute on function public.promo_repoint(text, text, uuid) to anon, authenticated;
grant execute on function public.update_order_details(text, text, jsonb) to anon, authenticated;

-- The old two-argument release is replaced by the token-checked one.
drop function if exists public.promo_release(text);

/* ------------------------------------------------------------------ *
 * 9. Self-check
 * ------------------------------------------------------------------ */
do $$
begin
  if to_regclass('public.delivery_zones') is null then
    raise exception 'server_pricing_and_promo_security: delivery_zones is missing';
  end if;
  if not exists (select 1 from public.delivery_zones) then
    raise exception 'server_pricing_and_promo_security: delivery_zones has no rows';
  end if;
  if not exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'promo_release'
      and pg_get_function_identity_arguments(p.oid) = 'p_reference text, p_token uuid'
  ) then
    raise exception 'server_pricing_and_promo_security: promo_release(text, uuid) is missing';
  end if;
end $$;

commit;
