-- PawNest · Restrict catalogue stock adjustment functions to the Admin role
-- PREPARED, NOT APPLIED. Requires explicit owner approval before execution.
--
-- Prerequisites: 20261215090000_catalog_and_hybrid_inventory.sql and
-- 20261215091000_catalog_server_pricing_and_orders.sql are applied.
--
-- The Product Manager is owner-only. These four stock RPCs previously allowed
-- any desk user through public.is_staff(). This migration makes the database
-- match the frontend: only Admin may change stock, set stock, change low-stock
-- thresholds or run bulk stock changes. Staff keep read-only order-desk access.
--
-- No table, row, bucket or policy is changed. No stock is changed by applying
-- this migration.

begin;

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
  if auth.uid() is null or not public.is_admin() then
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
  if auth.uid() is null or not public.is_admin() then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if p_quantity is null or p_quantity < 0 then
    raise exception 'Stock quantity cannot be negative' using errcode = '23514';
  end if;
  if p_movement_type is null or p_movement_type not in ('opening', 'adjustment') then
    raise exception 'Set-stock movement type must be opening or adjustment' using errcode = '22023';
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
  if auth.uid() is null or not public.is_admin() then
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
  if auth.uid() is null or not public.is_admin() then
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

revoke all on function public.inventory_adjust_stock(text, uuid, integer, text) from public, anon;
revoke all on function public.inventory_set_stock(text, uuid, integer, text, text) from public, anon;
revoke all on function public.inventory_set_low_stock_threshold(text, uuid, integer) from public, anon;
revoke all on function public.inventory_bulk_adjust(jsonb, text) from public, anon;

grant execute on function public.inventory_adjust_stock(text, uuid, integer, text) to authenticated;
grant execute on function public.inventory_set_stock(text, uuid, integer, text, text) to authenticated;
grant execute on function public.inventory_set_low_stock_threshold(text, uuid, integer) to authenticated;
grant execute on function public.inventory_bulk_adjust(jsonb, text) to authenticated;

do $$
begin
  if to_regprocedure('public.inventory_adjust_stock(text,uuid,integer,text)') is null then
    raise exception 'admin_only_stock_functions: inventory_adjust_stock is missing';
  end if;
  if to_regprocedure('public.inventory_set_stock(text,uuid,integer,text,text)') is null then
    raise exception 'admin_only_stock_functions: inventory_set_stock is missing';
  end if;
  if to_regprocedure('public.inventory_set_low_stock_threshold(text,uuid,integer)') is null then
    raise exception 'admin_only_stock_functions: inventory_set_low_stock_threshold is missing';
  end if;
  if to_regprocedure('public.inventory_bulk_adjust(jsonb,text)') is null then
    raise exception 'admin_only_stock_functions: inventory_bulk_adjust is missing';
  end if;
end $$;

commit;
