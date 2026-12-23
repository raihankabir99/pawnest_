-- PawNest · Phase 2 security grants, delivery zone concurrency & fulfilment hardening
-- PREPARED LOCALLY, NOT APPLIED. Requires explicit owner approval and isolated
-- staging verification BEFORE running on Production (cwpiebaodpgyixpgxxpg).
--
-- Prerequisites:
--   * 20261220090000_delivery_zone_management.sql applied
--   * 20261221090000_batch1b_reliability.sql applied
--
-- What this migration hardens:
--   1. Revokes TRUNCATE, TRIGGER and REFERENCES privileges on all public base
--      tables from public, anon and authenticated (keeping required
--      SELECT/INSERT/UPDATE/DELETE grants intact for RLS-governed flows).
--   2. Revokes direct anon table privileges on internal/audit tables
--      (promo_redemptions, order_events, order_draft_lines,
--      order_stock_allocations, stock_movements, activity_log,
--      newsletter_campaigns, newsletter_deliveries, newsletter_events).
--      Note: newsletter_settings retains anon SELECT because storefront reads
--      public newsletter settings via newsletter_settings_public_read policy.
--   3. Revokes direct anon INSERT/UPDATE/DELETE/SELECT on order_drafts and
--      drops order_drafts_public_insert so all guest order creation goes
--      exclusively through the hardened order_draft_submit RPC (server pricing
--      + hashed guestAccessToken).
--   4. Revokes direct anon INSERT/SELECT/UPDATE/DELETE on newsletter_signups
--      only after newsletter_subscribe RPC is verified present (drops
--      newsletter_public_insert when RPC exists).
--   5. Adds pg_advisory_xact_lock to guard_delivery_zone_last_active() so two
--      concurrent admin updates cannot deactivate the final two zones at once.
--   6. Hardens order_quote() to reject unknown p_fulfilment values (only
--      'delivery' or 'pickup' accepted after trimming/lowercasing).
--   7. Adds non-unique composite index on newsletter_deliveries
--      (campaign_id, status, lower(email)) to speed up deduplication checks on
--      campaign retries.
--   8. Runs a self-check DO block verifying all invariants before commit.
--
-- Rollback notes (manual, only if needed):
--   * Recreate order_drafts_public_insert / newsletter_public_insert from
--     20261212150000 / 20261201090000 ONLY if rolling back client code too.
--   * Restore prior guard_delivery_zone_last_active() and order_quote() from
--     20261220090000_delivery_zone_management.sql.
--   * Drop index public.newsletter_deliveries_campaign_status_email_idx.

begin;

/* ------------------------------------------------------------------ *
 * 1. Revoke dangerous default table privileges across public schema
 * ------------------------------------------------------------------ */

do $$
declare
  v_table record;
begin
  for v_table in
    select tablename
      from pg_tables
     where schemaname = 'public'
     order by tablename
  loop
    execute format(
      'revoke truncate, trigger, references on table public.%I from public, anon, authenticated',
      v_table.tablename
    );
  end loop;
end $$;

/* ------------------------------------------------------------------ *
 * 2. Revoke direct anon access to internal / staff / audit tables
 * ------------------------------------------------------------------ */

do $$
declare
  v_table text;
  v_internal text[] := array[
    'promo_redemptions',
    'order_events',
    'order_draft_lines',
    'order_stock_allocations',
    'stock_movements',
    'activity_log',
    'newsletter_campaigns',
    'newsletter_deliveries',
    'newsletter_events'
  ];
begin
  foreach v_table in array v_internal loop
    if to_regclass('public.' || v_table) is not null then
      execute format(
        'revoke all on table public.%I from public, anon',
        v_table
      );
    end if;
  end loop;
end $$;

/* ------------------------------------------------------------------ *
 * 3. Close direct anon writes to order_drafts (RPC-only guest flow)
 * ------------------------------------------------------------------ */

do $$
begin
  if to_regprocedure('public.order_draft_submit(uuid,jsonb,text)') is null then
    raise exception 'security_grants_hardening: apply 20261221090000_batch1b_reliability.sql first (missing order_draft_submit(uuid,jsonb,text))';
  end if;
end $$;

drop policy if exists order_drafts_public_insert on public.order_drafts;
revoke all on table public.order_drafts from public, anon;

/* ------------------------------------------------------------------ *
 * 4. Close direct anon writes to newsletter_signups when RPC exists
 * ------------------------------------------------------------------ */

do $$
begin
  if to_regprocedure('public.newsletter_subscribe(text,text,text)') is not null then
    drop policy if exists newsletter_public_insert on public.newsletter_signups;
    revoke all on table public.newsletter_signups from public, anon;
  end if;
end $$;

/* ------------------------------------------------------------------ *
 * 5. Delivery zone last-active trigger: serialize concurrent updates
 * ------------------------------------------------------------------ */

create or replace function public.guard_delivery_zone_last_active()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.active and not new.active then
    -- Serialize deactivation checks so two concurrent admins cannot disable
    -- the final two active zones simultaneously under READ COMMITTED.
    perform pg_advisory_xact_lock(hashtext('delivery_zones_active_guard'));
    if not exists (
      select 1
        from public.delivery_zones z
       where z.id <> old.id
         and z.active
    ) then
      raise exception 'At least one delivery zone must stay active' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.guard_delivery_zone_last_active() from public, anon, authenticated;

/* ------------------------------------------------------------------ *
 * 6. order_quote: reject unknown fulfilment values explicitly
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
  v_fulfilment text := lower(coalesce(nullif(btrim(p_fulfilment), ''), 'delivery'));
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
  if v_fulfilment not in ('delivery', 'pickup') then
    return jsonb_build_object('ok', false, 'reason', 'invalid_fulfilment', 'product_subtotal', 0,
      'discount', 0, 'delivery_fee', 0, 'total', 0, 'unit_prices', '{}'::jsonb,
      'lines', '[]'::jsonb, 'errors', jsonb_build_array('invalid_fulfilment'),
      'missing', '[]'::jsonb, 'promo_reason', 'none');
  end if;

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
 * 7. Index for newsletter-send per-recipient deduplication queries
 * ------------------------------------------------------------------ */

create index if not exists newsletter_deliveries_campaign_status_email_idx
  on public.newsletter_deliveries (campaign_id, status, lower(email));

/* ------------------------------------------------------------------ *
 * 8. Self-check invariants
 * ------------------------------------------------------------------ */

do $$
begin
  if exists (
    select 1
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public'
       and c.relkind in ('r', 'p')
       and (
         has_table_privilege('anon', c.oid, 'TRUNCATE')
         or has_table_privilege('authenticated', c.oid, 'TRUNCATE')
       )
  ) then
    raise exception 'security_grants_hardening: TRUNCATE privilege still granted on a public table';
  end if;

  if has_table_privilege('anon', 'public.order_drafts', 'SELECT')
     or has_table_privilege('anon', 'public.order_drafts', 'INSERT')
     or has_table_privilege('anon', 'public.order_drafts', 'UPDATE')
     or has_table_privilege('anon', 'public.order_drafts', 'DELETE') then
    raise exception 'security_grants_hardening: anon still has direct privileges on order_drafts';
  end if;

  if has_table_privilege('anon', 'public.promo_redemptions', 'SELECT')
     or has_table_privilege('anon', 'public.promo_redemptions', 'INSERT') then
    raise exception 'security_grants_hardening: anon still has privileges on promo_redemptions';
  end if;

  if has_table_privilege('anon', 'public.order_events', 'SELECT')
     or has_table_privilege('anon', 'public.order_events', 'INSERT') then
    raise exception 'security_grants_hardening: anon still has privileges on order_events';
  end if;

  if pg_get_functiondef('public.guard_delivery_zone_last_active()'::regprocedure)
     not like '%pg_advisory_xact_lock%' then
    raise exception 'security_grants_hardening: guard_delivery_zone_last_active lacks advisory lock';
  end if;

  if pg_get_functiondef('public.order_quote(jsonb,text,text,text)'::regprocedure)
     not like '%invalid_fulfilment%' then
    raise exception 'security_grants_hardening: order_quote lacks invalid_fulfilment check';
  end if;
end $$;

commit;
