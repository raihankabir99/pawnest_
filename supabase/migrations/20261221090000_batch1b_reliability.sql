-- PawNest · Batch 1B reliability & Phase 1 security hardening
-- (PREPARED LOCALLY, NOT APPLIED TO PRODUCTION)
--
-- Order of application: after 20261220090000_delivery_zone_management.sql.
--
-- What this migration adds/changes:
--   * canonical Saudi phone normalization (05XXXXXXXX, 9665XXXXXXXX,
--     +9665XXXXXXXX -> +9665XXXXXXXX) shared across promo, order submit,
--     reconcile, detail edits and staff order creation;
--   * high-entropy guest access token hash (SHA-256 via built-in sha256(),
--     constant-time comparison, never storing raw guest tokens) so a UUID
--     alone never discloses customer PII or authorizes lookup/retry/update;
--   * minimized guest_order_projection() response for verified guest callers;
--   * promo_redemptions gets a server-owned expires_at (24 hours) and
--     consumed_at; expired reservations are cleaned with row locks;
--   * promo_reserve acquires code advisory lock before rate-limit checks,
--     normalizes phones canonically, refuses consumed rows, and returns expiry;
--   * promo_release is token-bound; promo_repoint is atomic for old reference +
--     token + unconsumed + unexpired;
--   * guard_order_promo_reservation locks the reservation row and verifies
--     code, expiry, unconsumed state and canonical phone match;
--   * order_drafts gets optimistic version (bumped by trigger), payment_history
--     and guest_token_hash; direct staff UPDATE RLS is removed so staff writes
--     flow exclusively through security-definer RPCs;
--   * order_events is strictly append-only (enforced by trigger + grants) and
--     uniquely keyed by (order_id, mutation_id, action) so creating a paid
--     order records both 'create' and 'payment' audit rows atomically;
--   * staff_order_apply makes p_expected_version mandatory (NULL rejected),
--     locks the row, checks idempotent mutation_id, enforces offline-only
--     payment_method / payment_source metadata, and never trusts client actor
--     IDs or timestamps;
--   * staff_order_create enforces is_staff() first, never trusts client
--     status_history/payment_history, and emits server-owned audit events;
--   * legacy unauthenticated/NULL-bypass function overloads are dropped.
--
-- All changes preserve existing rows safely (guest_token_hash stays nullable
-- for legacy/staff rows; no existing data is deleted or overwritten).
-- This migration is NOT applied to production by the code change that adds it.

begin;

/* ================================================================== *
 * 0. Canonical Saudi phone & guest access token helpers
 * ================================================================== */

create or replace function public.normalize_saudi_phone(p_phone text)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare
  v_raw text := btrim(coalesce(p_phone, ''));
  v_clean text;
begin
  if v_raw = '' then
    return null;
  end if;
  -- Reject any plus sign that is not a single leading character.
  if strpos(substr(v_raw, 2), '+') > 0 then
    return null;
  end if;
  v_clean := regexp_replace(v_raw, '[\s\-().]', '', 'g');
  if v_clean ~ '^05[0-9]{8}$' then
    return '+966' || substr(v_clean, 2);
  end if;
  if v_clean ~ '^9665[0-9]{8}$' then
    return '+' || v_clean;
  end if;
  if v_clean ~ '^\+9665[0-9]{8}$' then
    return v_clean;
  end if;
  return null;
end;
$$;

create or replace function public.hash_guest_token(p_token text)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare
  v_clean text := btrim(coalesce(p_token, ''));
begin
  if v_clean !~ '^[0-9A-Fa-f]{32,128}$' then
    return null;
  end if;
  return encode(sha256(convert_to(lower(v_clean), 'UTF8')), 'hex');
end;
$$;

create or replace function public.constant_time_equals(p_a text, p_b text)
returns boolean
language plpgsql
immutable
set search_path = public
as $$
declare
  v_a bytea;
  v_b bytea;
  v_len integer;
  v_diff integer := 0;
  v_i integer;
begin
  if p_a is null or p_b is null then
    return false;
  end if;
  v_a := convert_to(p_a, 'UTF8');
  v_b := convert_to(p_b, 'UTF8');
  if octet_length(v_a) <> octet_length(v_b) then
    return false;
  end if;
  v_len := octet_length(v_a);
  if v_len = 0 then
    return false;
  end if;
  for v_i in 0 .. v_len - 1 loop
    v_diff := v_diff | (get_byte(v_a, v_i) # get_byte(v_b, v_i));
  end loop;
  return v_diff = 0;
end;
$$;

/** Minimal order projection returned strictly to the verified guest owner. */


/* ================================================================== *
 * 1. Promo reservation lifetime and active-usage rules
 * ================================================================== */

alter table public.promo_redemptions
  add column if not exists expires_at timestamptz;
alter table public.promo_redemptions
  add column if not exists consumed_at timestamptz;

update public.promo_redemptions
   set expires_at = created_at + interval '24 hours'
 where expires_at is null;

alter table public.promo_redemptions
  alter column expires_at set default (now() + interval '24 hours');
alter table public.promo_redemptions
  alter column expires_at set not null;

create index if not exists promo_redemptions_expires_idx
  on public.promo_redemptions (expires_at)
  where consumed_at is null;

create index if not exists promo_redemptions_promo_id_idx
  on public.promo_redemptions (promo_id);

/** Cleans expired, unconsumed reservations safely using row-level skip locks. */
create or replace function public.promo_cleanup_expired()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rec record;
  v_removed integer;
  v_total integer := 0;
begin
  for v_rec in
    with expired as (
      select r.id, r.promo_id
        from public.promo_redemptions r
       where r.consumed_at is null
         and r.expires_at <= now()
       for update skip locked
    ),
    deleted as (
      delete from public.promo_redemptions r
       using expired e
       where r.id = e.id
       returning e.promo_id
    )
    select promo_id, count(*)::integer as removed
      from deleted
     group by promo_id
  loop
    v_removed := coalesce(v_rec.removed, 0);
    v_total := v_total + v_removed;
    update public.promo_codes
       set used_count = greatest(0, used_count - v_removed)
     where id = v_rec.promo_id;
  end loop;
  return v_total;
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
  if nullif(btrim(coalesce(p_code, '')), '') is null then
    return jsonb_build_object('valid', false, 'reason', 'not_found', 'discount', 0);
  end if;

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

  -- Usage limit counts live/consumed reservations, not a stale counter.
  if v_promo.usage_limit > 0
     and not p_ignore_usage_limit
     and (
       select count(*)
         from public.promo_redemptions r
        where r.promo_id = v_promo.id
          and (r.consumed_at is not null or r.expires_at > now())
     ) >= v_promo.usage_limit then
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
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_promo public.promo_codes;
  v_preview jsonb;
  v_phone text;
  v_token uuid;
  v_recent integer;
  v_existing public.promo_redemptions;
  v_expires timestamptz := now() + interval '24 hours';
begin
  if v_code = '' then
    return jsonb_build_object('valid', false, 'reason', 'not_found', 'discount', 0);
  end if;

  -- Only a real PawNest reference may hold a use.
  if p_reference is null or p_reference !~ '^(PN|BL)-[0-9]{2}-[0-9]{4}$' then
    return jsonb_build_object('valid', false, 'reason', 'not_found', 'discount', 0);
  end if;

  v_phone := public.normalize_saudi_phone(p_phone);
  if v_phone is null then
    return jsonb_build_object('valid', false, 'reason', 'invalid_phone', 'discount', 0);
  end if;

  perform public.promo_cleanup_expired();

  -- Lock per code AND per canonical phone so concurrent requests cannot race
  -- past either the usage limit or the per-phone rate limit.
  perform pg_advisory_xact_lock(hashtext('promo_phone:' || v_phone));
  perform pg_advisory_xact_lock(hashtext('promo_code:' || v_code));

  select count(*) into v_recent
    from public.promo_redemptions r
   where public.normalize_saudi_phone(r.customer_phone) = v_phone
     and r.created_at > now() - interval '1 hour';
  if v_recent >= 8 then
    return jsonb_build_object('valid', false, 'reason', 'rate_limited', 'discount', 0);
  end if;

  select * into v_promo from public.promo_codes where code = v_code for update;
  if not found then
    return jsonb_build_object('valid', false, 'reason', 'not_found', 'discount', 0);
  end if;

  -- Same reference: only the same canonical phone, only while unconsumed and unexpired.
  select * into v_existing
    from public.promo_redemptions r
   where r.order_reference = p_reference
   for update;
  if found then
    if v_existing.consumed_at is not null then
      return jsonb_build_object('valid', false, 'reason', 'reference_used', 'discount', 0);
    end if;
    if v_existing.expires_at <= now() then
      delete from public.promo_redemptions where id = v_existing.id;
      update public.promo_codes
         set used_count = greatest(0, used_count - 1)
       where id = v_existing.promo_id;
    else
      if public.normalize_saudi_phone(v_existing.customer_phone) is distinct from v_phone then
        return jsonb_build_object('valid', false, 'reason', 'reference_in_use', 'discount', 0);
      end if;
      if v_existing.promo_code <> v_code then
        return jsonb_build_object('valid', false, 'reason', 'reference_in_use', 'discount', 0);
      end if;
      return jsonb_build_object(
        'valid', true,
        'reason', 'ok',
        'already', true,
        'discount', v_existing.discount_amount,
        'eligible_subtotal', v_existing.eligible_subtotal,
        'percent', v_existing.discount_percent,
        'release_token', v_existing.release_token,
        'expires_at', v_existing.expires_at
      );
    end if;
  end if;

  v_preview := public.promo_preview(v_code, p_lines);
  if not coalesce((v_preview ->> 'valid')::boolean, false) then
    return v_preview;
  end if;

  v_token := gen_random_uuid();

  insert into public.promo_redemptions
    (promo_id, promo_code, order_reference, customer_phone, eligible_subtotal,
     discount_amount, discount_percent, lines_snapshot, release_token, expires_at)
  values
    (v_promo.id, v_promo.code, p_reference, v_phone,
     (v_preview ->> 'eligible_subtotal')::numeric,
     (v_preview ->> 'discount')::numeric,
     (v_preview ->> 'percent')::numeric,
     coalesce(p_lines, '[]'::jsonb),
     v_token, v_expires);

  update public.promo_codes
     set used_count = used_count + 1
   where id = v_promo.id;

  return v_preview || jsonb_build_object('release_token', v_token, 'expires_at', v_expires);
end;
$$;

/** Releases an unconsumed reservation only when the caller holds its token. */
create or replace function public.promo_release(p_reference text, p_token uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_promo_id text;
begin
  if p_reference is null or p_token is null then
    return false;
  end if;

  delete from public.promo_redemptions
   where order_reference = p_reference
     and release_token = p_token
     and consumed_at is null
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
 * Moves a live reservation to the new reference atomically. Expired, consumed
 * or wrongly-tokened rows are not moved.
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
  if p_old_reference is null or p_token is null then
    return false;
  end if;
  if p_new_reference is null or p_new_reference !~ '^(PN|BL)-[0-9]{2}-[0-9]{4}$' then
    return false;
  end if;
  if p_old_reference = p_new_reference then
    return exists (
      select 1 from public.promo_redemptions
       where order_reference = p_old_reference
         and release_token = p_token
         and consumed_at is null
         and expires_at > now()
    );
  end if;
  update public.promo_redemptions
     set order_reference = p_new_reference
   where order_reference = p_old_reference
     and release_token = p_token
     and consumed_at is null
     and expires_at > now();
  return found;
exception
  when unique_violation then
    return false;
end;
$$;

/* ================================================================== *
 * 2. Order insert checks and one-time promo consumption
 * ================================================================== */

/**
 * Runs before guard_order_promo (trigger name sorts first). Locks the
 * reservation row and requires matching promo code, canonical phone,
 * unconsumed state and valid expiry.
 */
create or replace function public.guard_order_promo_reservation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_redemption public.promo_redemptions;
  v_order_phone text;
  v_promo_phone text;
begin
  if new.promo_code is null then
    return new;
  end if;
  select * into v_redemption
    from public.promo_redemptions r
   where r.order_reference = new.reference_code
   for update;
  if not found then
    raise exception 'Promo reservation not found' using errcode = '23514';
  end if;
  if v_redemption.promo_code <> new.promo_code then
    raise exception 'Promo reservation does not match the order code' using errcode = '23514';
  end if;
  if v_redemption.consumed_at is not null then
    raise exception 'Promo reservation already used' using errcode = '23514';
  end if;
  if v_redemption.expires_at <= now() then
    raise exception 'Promo reservation expired' using errcode = '23514';
  end if;
  v_order_phone := public.normalize_saudi_phone(new.customer_phone);
  v_promo_phone := public.normalize_saudi_phone(v_redemption.customer_phone);
  if v_order_phone is not null and v_promo_phone is not null and v_order_phone <> v_promo_phone then
    raise exception 'Promo reservation belongs to a different phone number' using errcode = '23514';
  end if;
  return new;
end;
$$;

/** Marks the reservation consumed once the saved order row exists. */
create or replace function public.consume_order_promo_reservation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.promo_code is null then
    return new;
  end if;
  update public.promo_redemptions
     set consumed_at = now()
   where order_reference = new.reference_code
     and promo_code = new.promo_code
     and consumed_at is null;
  return new;
end;
$$;

drop trigger if exists order_drafts_a_promo_reservation on public.order_drafts;
create trigger order_drafts_a_promo_reservation
  before insert on public.order_drafts
  for each row execute function public.guard_order_promo_reservation();

drop trigger if exists order_drafts_consume_promo on public.order_drafts;
create trigger order_drafts_consume_promo
  after insert on public.order_drafts
  for each row execute function public.consume_order_promo_reservation();

/* ================================================================== *
 * 3. Optimistic version, guest token hash, payment history & audit events
 * ================================================================== */

alter table public.order_drafts
  add column if not exists version integer not null default 1;
alter table public.order_drafts
  add column if not exists payment_history jsonb not null default '[]'::jsonb;
alter table public.order_drafts
  add column if not exists guest_token_hash text;

alter table public.order_drafts drop constraint if exists order_drafts_guest_token_hash_format;
alter table public.order_drafts
  add constraint order_drafts_guest_token_hash_format
  check (guest_token_hash is null or guest_token_hash ~ '^[0-9a-f]{64}$');

create or replace function public.guest_order_projection(p_order public.order_drafts)
returns jsonb
language sql
immutable
set search_path = public
as $$
  select jsonb_build_object(
    'id', (p_order).id,
    'reference_code', (p_order).reference_code,
    'status', (p_order).status,
    'payment_status', coalesce((p_order).payment_status, 'unpaid'),
    'fulfilment_method', coalesce((p_order).fulfilment_method, 'delivery'),
    'delivery_zone', (p_order).delivery_zone,
    'delivery_city', (p_order).delivery_city,
    'delivery_area', (p_order).delivery_area,
    'delivery_address', (p_order).delivery_address,
    'pickup_showroom', (p_order).pickup_showroom,
    'pickup_date', (p_order).pickup_date,
    'pickup_time', (p_order).pickup_time,
    'customer_name', (p_order).customer_name,
    'customer_phone', (p_order).customer_phone,
    'notes', (p_order).notes,
    'items_json', coalesce((p_order).items_json, '{}'::jsonb),
    'price_snapshot', coalesce((p_order).price_snapshot, '[]'::jsonb),
    'subtotal', (p_order).subtotal,
    'delivery_fee', coalesce((p_order).delivery_fee, 0),
    'discount_amount', coalesce((p_order).discount_amount, 0),
    'promo_code', (p_order).promo_code,
    'promo_percent', coalesce((p_order).promo_percent, 0),
    'eligible_subtotal', coalesce((p_order).eligible_subtotal, 0),
    'total', coalesce((p_order).total, 0),
    'version', coalesce((p_order).version, 1),
    'created_at', (p_order).created_at,
    'updated_at', (p_order).updated_at
  );
$$;

create or replace function public.bump_order_version()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.version := coalesce(old.version, 0) + 1;
  return new;
end;
$$;

drop trigger if exists order_drafts_bump_version on public.order_drafts;
create trigger order_drafts_bump_version
  before update on public.order_drafts
  for each row execute function public.bump_order_version();

-- Staff edits must go through the server RPCs (optimistic version + audit).
drop policy if exists order_drafts_staff_update on public.order_drafts;

create table if not exists public.order_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.order_drafts (id) on delete cascade,
  mutation_id uuid not null,
  action text not null check (action in ('create', 'status', 'payment', 'confirm')),
  from_status text,
  to_status text,
  from_payment text,
  to_payment text,
  actor_uid uuid,
  actor_email text,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (order_id, mutation_id, action)
);

-- Upgrade pre-existing table constraint safely if created with (order_id, mutation_id).
do $$
begin
  if exists (
    select 1 from pg_constraint
     where conrelid = 'public.order_events'::regclass
       and contype = 'u'
       and pg_get_constraintdef(oid) = 'UNIQUE (order_id, mutation_id)'
  ) then
    alter table public.order_events drop constraint if exists order_events_order_id_mutation_id_key;
    alter table public.order_events
      add constraint order_events_order_id_mutation_id_action_key
      unique (order_id, mutation_id, action);
  end if;
end $$;

create or replace function public.prevent_order_events_mutation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  raise exception 'order_events is append-only' using errcode = '42501';
end;
$$;

drop trigger if exists order_events_immutable on public.order_events;
create trigger order_events_immutable
  before update or delete on public.order_events
  for each row execute function public.prevent_order_events_mutation();

create index if not exists order_events_order_idx
  on public.order_events (order_id, created_at desc);

alter table public.order_events enable row level security;

drop policy if exists order_events_staff_select on public.order_events;
create policy order_events_staff_select on public.order_events
  for select to authenticated using (public.is_staff());

revoke all on public.order_events from public, anon, authenticated;
grant select on public.order_events to authenticated;

/* ================================================================== *
 * 4. Staff RPCs: mandatory expected_version, offline payment audit
 * ================================================================== */

-- Drop the old 5-argument overload so NULL-bypass / unaudited callers fail loudly.
drop function if exists public.staff_order_apply(uuid, text, text, integer, uuid);

create or replace function public.staff_order_apply(
  p_order_id uuid,
  p_action text,
  p_value text,
  p_expected_version integer,
  p_mutation_id uuid,
  p_payment_method text default null,
  p_payment_source text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.order_drafts;
  v_actor_uid uuid := auth.uid();
  v_actor_email text := coalesce(nullif(btrim(auth.jwt() ->> 'email'), ''), auth.uid()::text);
  v_to_status text;
  v_from_status text;
  v_to_payment text;
  v_from_payment text;
  v_method text;
  v_source text;
  v_event jsonb;
begin
  if v_actor_uid is null or not public.is_staff() then
    return jsonb_build_object('ok', false, 'code', 'not_allowed');
  end if;
  if p_mutation_id is null then
    return jsonb_build_object('ok', false, 'code', 'invalid_mutation');
  end if;
  if p_action is null or p_action not in ('status', 'payment', 'confirm') then
    return jsonb_build_object('ok', false, 'code', 'invalid_action');
  end if;
  -- Mandatory optimistic version: NULL or invalid values never bypass conflict checks.
  if p_expected_version is null or p_expected_version < 1 then
    return jsonb_build_object('ok', false, 'code', 'version_required');
  end if;

  select * into v_order from public.order_drafts where id = p_order_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  -- Replaying the same mutation id returns the current saved row without a
  -- second event or a second stock movement.
  if exists (
    select 1 from public.order_events e
     where e.order_id = p_order_id and e.mutation_id = p_mutation_id
  ) then
    return jsonb_build_object('ok', true, 'replayed', true, 'order', to_jsonb(v_order));
  end if;

  if v_order.version is distinct from p_expected_version then
    return jsonb_build_object(
      'ok', false,
      'code', 'conflict',
      'current_version', v_order.version,
      'order', to_jsonb(v_order)
    );
  end if;

  if p_action in ('status', 'confirm') then
    v_to_status := case when p_action = 'confirm' then 'confirmed' else p_value end;
    if v_to_status is null or v_to_status not in
       ('draft', 'sent_whatsapp', 'confirmed', 'packed', 'ready_for_pickup', 'shipped', 'delivered', 'cancelled') then
      return jsonb_build_object('ok', false, 'code', 'invalid_value');
    end if;
    if v_to_status = v_order.status then
      return jsonb_build_object('ok', true, 'unchanged', true, 'order', to_jsonb(v_order));
    end if;
    if not (
      (v_order.status = 'draft' and v_to_status in ('sent_whatsapp', 'confirmed', 'cancelled'))
      or (v_order.status = 'sent_whatsapp' and v_to_status in ('confirmed', 'cancelled'))
      or (v_order.status = 'confirmed' and v_to_status in ('packed', 'cancelled'))
      or (v_order.status = 'packed' and v_to_status in ('ready_for_pickup', 'shipped', 'cancelled'))
      or (v_order.status = 'ready_for_pickup' and v_to_status in ('delivered', 'cancelled'))
      or (v_order.status = 'shipped' and v_to_status in ('delivered', 'cancelled'))
    ) then
      return jsonb_build_object('ok', false, 'code', 'invalid_transition', 'order', to_jsonb(v_order));
    end if;

    v_from_status := v_order.status;
    v_event := jsonb_build_object('status', v_to_status, 'at', now(), 'by', v_actor_email);
    update public.order_drafts
       set status = v_to_status,
           status_history = coalesce(status_history, '[]'::jsonb) || jsonb_build_array(v_event),
           confirmed_at = case when v_to_status = 'confirmed' then now() else confirmed_at end,
           confirmed_by = case when v_to_status = 'confirmed' then v_actor_email else confirmed_by end,
           updated_at = now()
     where id = p_order_id
     returning * into v_order;

    insert into public.order_events
      (order_id, mutation_id, action, from_status, to_status, actor_uid, actor_email)
    values
      (p_order_id, p_mutation_id, p_action, v_from_status, v_to_status, v_actor_uid, v_actor_email);
  else
    v_to_payment := p_value;
    if v_to_payment is null or v_to_payment not in ('unpaid', 'paid') then
      return jsonb_build_object('ok', false, 'code', 'invalid_value');
    end if;
    if v_to_payment = coalesce(v_order.payment_status, 'unpaid') then
      return jsonb_build_object('ok', true, 'unchanged', true, 'order', to_jsonb(v_order));
    end if;

    -- Offline/manual payment audit only: never accept online payment gateways.
    if v_to_payment = 'paid' then
      v_method := coalesce(nullif(lower(btrim(p_payment_method)), ''), 'whatsapp_confirmed');
      v_source := coalesce(nullif(lower(btrim(p_payment_source)), ''), 'desk');
      if v_method not in ('cash', 'pos_in_person', 'whatsapp_confirmed', 'other_offline') then
        return jsonb_build_object('ok', false, 'code', 'invalid_payment_method');
      end if;
      if v_source not in ('whatsapp', 'in_person', 'desk') then
        return jsonb_build_object('ok', false, 'code', 'invalid_payment_source');
      end if;
    else
      v_method := null;
      v_source := coalesce(nullif(lower(btrim(p_payment_source)), ''), 'desk');
      if v_source not in ('whatsapp', 'in_person', 'desk') then
        return jsonb_build_object('ok', false, 'code', 'invalid_payment_source');
      end if;
    end if;

    v_from_payment := coalesce(v_order.payment_status, 'unpaid');
    v_event := jsonb_build_object(
      'paymentStatus', v_to_payment,
      'paymentMethod', v_method,
      'paymentSource', v_source,
      'at', now(),
      'by', v_actor_email
    );
    update public.order_drafts
       set payment_status = v_to_payment,
           paid_at = case when v_to_payment = 'paid' then now() else null end,
           paid_by = case when v_to_payment = 'paid' then v_actor_email else null end,
           payment_history = coalesce(payment_history, '[]'::jsonb) || jsonb_build_array(v_event),
           updated_at = now()
     where id = p_order_id
     returning * into v_order;

    insert into public.order_events
      (order_id, mutation_id, action, from_payment, to_payment, actor_uid, actor_email, detail)
    values
      (
        p_order_id,
        p_mutation_id,
        'payment',
        v_from_payment,
        v_to_payment,
        v_actor_uid,
        v_actor_email,
        jsonb_build_object('payment_method', v_method, 'payment_source', v_source)
      );
  end if;

  return jsonb_build_object('ok', true, 'order', to_jsonb(v_order));
end;
$$;

/** Idempotent staff-created order keyed by the persisted UUID. */
create or replace function public.staff_order_create(
  p_id uuid,
  p_payload jsonb,
  p_mutation_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.order_drafts;
  v_actor_uid uuid := auth.uid();
  v_actor_email text := coalesce(nullif(btrim(auth.jwt() ->> 'email'), ''), auth.uid()::text);
  v_status text;
  v_payment text;
  v_phone text;
  v_method text;
  v_source text;
  v_status_history jsonb;
  v_payment_history jsonb;
begin
  -- Verify staff privilege BEFORE checking whether an order ID already exists.
  if v_actor_uid is null or not public.is_staff() then
    return jsonb_build_object('ok', false, 'code', 'not_allowed');
  end if;
  if p_id is null or p_mutation_id is null or p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    return jsonb_build_object('ok', false, 'code', 'invalid_payload');
  end if;

  select * into v_order from public.order_drafts where id = p_id;
  if found then
    return jsonb_build_object('ok', true, 'replayed', true, 'order', to_jsonb(v_order));
  end if;

  if nullif(btrim(coalesce(p_payload ->> 'customer_phone', '')), '') is not null then
    v_phone := public.normalize_saudi_phone(p_payload ->> 'customer_phone');
    if v_phone is null then
      return jsonb_build_object('ok', false, 'code', 'invalid_phone');
    end if;
  else
    v_phone := null;
  end if;

  v_status := coalesce(p_payload ->> 'status', 'confirmed');
  if v_status <> 'draft' and v_status <> 'sent_whatsapp' then
    v_status := 'confirmed';
  end if;

  v_payment := case when p_payload ->> 'payment_status' = 'paid' then 'paid' else 'unpaid' end;
  if v_payment = 'paid' then
    v_method := coalesce(nullif(lower(btrim(p_payload ->> 'payment_method')), ''), 'in_person');
    v_source := coalesce(nullif(lower(btrim(p_payload ->> 'payment_source')), ''), 'in_person');
    if v_method not in ('cash', 'pos_in_person', 'whatsapp_confirmed', 'other_offline') then
      return jsonb_build_object('ok', false, 'code', 'invalid_payment_method');
    end if;
    if v_source not in ('whatsapp', 'in_person', 'desk') then
      return jsonb_build_object('ok', false, 'code', 'invalid_payment_source');
    end if;
    v_payment_history := jsonb_build_array(
      jsonb_build_object(
        'paymentStatus', 'paid',
        'paymentMethod', v_method,
        'paymentSource', v_source,
        'at', now(),
        'by', v_actor_email
      )
    );
  else
    v_method := null;
    v_source := null;
    v_payment_history := '[]'::jsonb;
  end if;

  -- Never trust client-supplied audit history or timestamps.
  v_status_history := jsonb_build_array(
    jsonb_build_object('status', v_status, 'at', now(), 'by', v_actor_email)
  );

  begin
    insert into public.order_drafts (
      id, reference_code, customer_name, customer_phone, delivery_zone,
      items_json, subtotal, notes, status, source_page,
      fulfilment_method, delivery_city, delivery_area, delivery_address,
      pickup_showroom, pickup_date, pickup_time,
      delivery_fee, discount_amount, promo_code, promo_percent, eligible_subtotal,
      price_snapshot, total, payment_status, paid_at, paid_by,
      confirmed_at, confirmed_by, status_history, payment_history, guest_token_hash
    ) values (
      p_id,
      p_payload ->> 'reference_code',
      coalesce(p_payload ->> 'customer_name', ''),
      v_phone,
      p_payload ->> 'delivery_zone',
      coalesce(p_payload -> 'items_json', '{}'::jsonb),
      coalesce((p_payload ->> 'subtotal')::numeric, 0),
      p_payload ->> 'notes',
      v_status,
      p_payload ->> 'source_page',
      case when p_payload ->> 'fulfilment_method' = 'pickup' then 'pickup' else 'delivery' end,
      p_payload ->> 'delivery_city',
      p_payload ->> 'delivery_area',
      p_payload ->> 'delivery_address',
      p_payload ->> 'pickup_showroom',
      nullif(p_payload ->> 'pickup_date', '')::date,
      p_payload ->> 'pickup_time',
      coalesce((p_payload ->> 'delivery_fee')::numeric, 0),
      coalesce((p_payload ->> 'discount_amount')::numeric, 0),
      nullif(upper(btrim(coalesce(p_payload ->> 'promo_code', ''))), ''),
      coalesce((p_payload ->> 'promo_percent')::numeric, 0),
      coalesce((p_payload ->> 'eligible_subtotal')::numeric, 0),
      coalesce(p_payload -> 'price_snapshot', '[]'::jsonb),
      coalesce((p_payload ->> 'total')::numeric, 0),
      v_payment,
      case when v_payment = 'paid' then now() else null end,
      case when v_payment = 'paid' then v_actor_email else null end,
      case when v_status = 'confirmed' then now() else null end,
      case when v_status = 'confirmed' then v_actor_email else null end,
      v_status_history,
      v_payment_history,
      null
    )
    returning * into v_order;
  exception
    when unique_violation then
      if exists (select 1 from public.order_drafts where id = p_id) then
        select * into v_order from public.order_drafts where id = p_id;
        return jsonb_build_object('ok', true, 'replayed', true, 'order', to_jsonb(v_order));
      end if;
      return jsonb_build_object('ok', false, 'code', 'reference_taken');
  end;

  insert into public.order_events
    (order_id, mutation_id, action, to_status, actor_uid, actor_email)
  values
    (p_id, p_mutation_id, 'create', v_order.status, v_actor_uid, v_actor_email)
  on conflict (order_id, mutation_id, action) do nothing;

  if v_payment = 'paid' then
    insert into public.order_events
      (order_id, mutation_id, action, from_payment, to_payment, actor_uid, actor_email, detail)
    values
      (
        p_id,
        p_mutation_id,
        'payment',
        'unpaid',
        'paid',
        v_actor_uid,
        v_actor_email,
        jsonb_build_object('payment_method', v_method, 'payment_source', v_source)
      )
    on conflict (order_id, mutation_id, action) do nothing;
  end if;

  return jsonb_build_object('ok', true, 'order', to_jsonb(v_order));
end;
$$;

/* ================================================================== *
 * 5. Guest order RPCs: token-verified submit, reconcile & detail edits
 * ================================================================== */

-- Drop legacy UUID-only / phone-only overloads so no unverified entry point stays live.
drop function if exists public.order_draft_submit(uuid, jsonb);
drop function if exists public.order_draft_reconcile(uuid, text);
drop function if exists public.update_order_details(text, text, jsonb);

create or replace function public.order_draft_submit(
  p_id uuid,
  p_payload jsonb,
  p_guest_token text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.order_drafts;
  v_token_hash text;
  v_phone text;
  v_constraint text;
  v_message text;
  v_status text;
begin
  if p_id is null then
    return jsonb_build_object('ok', false, 'code', 'invalid_id');
  end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    return jsonb_build_object('ok', false, 'code', 'invalid_payload');
  end if;

  v_token_hash := public.hash_guest_token(p_guest_token);
  if v_token_hash is null then
    return jsonb_build_object('ok', false, 'outcome', 'forbidden', 'code', 'invalid_token');
  end if;

  -- Ownership check: a UUID alone never grants access to an existing order.
  select * into v_order from public.order_drafts where id = p_id;
  if found then
    if v_order.guest_token_hash is not null
       and public.constant_time_equals(v_order.guest_token_hash, v_token_hash) then
      return jsonb_build_object(
        'ok', true,
        'outcome', 'existing',
        'order', public.guest_order_projection(v_order)
      );
    end if;
    return jsonb_build_object('ok', false, 'outcome', 'forbidden', 'code', 'unauthorized');
  end if;

  v_phone := public.normalize_saudi_phone(p_payload ->> 'customer_phone');
  if v_phone is null then
    return jsonb_build_object('ok', false, 'outcome', 'rejected', 'code', 'invalid_phone');
  end if;

  v_status := case when p_payload ->> 'status' = 'sent_whatsapp' then 'sent_whatsapp' else 'draft' end;

  begin
    insert into public.order_drafts (
      id, reference_code, customer_name, customer_phone, delivery_zone,
      items_json, subtotal, notes, status, source_page,
      fulfilment_method, delivery_city, delivery_area, delivery_address,
      pickup_showroom, pickup_date, pickup_time,
      delivery_fee, discount_amount, promo_code, promo_percent, eligible_subtotal,
      price_snapshot, total, payment_status, paid_at, paid_by,
      confirmed_at, confirmed_by, status_history, payment_history, guest_token_hash
    ) values (
      p_id,
      p_payload ->> 'reference_code',
      coalesce(p_payload ->> 'customer_name', ''),
      v_phone,
      p_payload ->> 'delivery_zone',
      coalesce(p_payload -> 'items_json', '{}'::jsonb),
      coalesce((p_payload ->> 'subtotal')::numeric, 0),
      p_payload ->> 'notes',
      v_status,
      p_payload ->> 'source_page',
      case when p_payload ->> 'fulfilment_method' = 'pickup' then 'pickup' else 'delivery' end,
      p_payload ->> 'delivery_city',
      p_payload ->> 'delivery_area',
      p_payload ->> 'delivery_address',
      p_payload ->> 'pickup_showroom',
      nullif(p_payload ->> 'pickup_date', '')::date,
      p_payload ->> 'pickup_time',
      coalesce((p_payload ->> 'delivery_fee')::numeric, 0),
      coalesce((p_payload ->> 'discount_amount')::numeric, 0),
      nullif(upper(btrim(coalesce(p_payload ->> 'promo_code', ''))), ''),
      coalesce((p_payload ->> 'promo_percent')::numeric, 0),
      coalesce((p_payload ->> 'eligible_subtotal')::numeric, 0),
      coalesce(p_payload -> 'price_snapshot', '[]'::jsonb),
      coalesce((p_payload ->> 'total')::numeric, 0),
      -- Customer rows are always unpaid drafts; staff-only columns stay empty.
      'unpaid', null, null, null, null, '[]'::jsonb, '[]'::jsonb, v_token_hash
    )
    returning * into v_order;
  exception
    when unique_violation then
      get stacked diagnostics v_constraint = constraint_name;
      select * into v_order from public.order_drafts where id = p_id;
      if found then
        if v_order.guest_token_hash is not null
           and public.constant_time_equals(v_order.guest_token_hash, v_token_hash) then
          return jsonb_build_object(
            'ok', true,
            'outcome', 'existing',
            'order', public.guest_order_projection(v_order)
          );
        end if;
        return jsonb_build_object('ok', false, 'outcome', 'forbidden', 'code', 'unauthorized');
      end if;
      if coalesce(v_constraint, '') like '%reference_code%' then
        return jsonb_build_object('ok', false, 'outcome', 'reference_taken', 'code', 'reference_taken');
      end if;
      return jsonb_build_object('ok', false, 'outcome', 'rejected', 'code', 'rejected');
    when check_violation or raise_exception then
      get stacked diagnostics v_message = message_text;
      return jsonb_build_object(
        'ok', false,
        'outcome', 'rejected',
        'code', 'rejected',
        'error', coalesce(v_message, 'rejected')
      );
  end;

  return jsonb_build_object(
    'ok', true,
    'outcome', 'created',
    'order', public.guest_order_projection(v_order)
  );
end;
$$;

/** Read-only lookup requiring UUID, canonical Saudi phone AND guest token hash. */
create or replace function public.order_draft_reconcile(
  p_id uuid,
  p_phone text,
  p_guest_token text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_order public.order_drafts;
  v_phone text := public.normalize_saudi_phone(p_phone);
  v_token_hash text := public.hash_guest_token(p_guest_token);
begin
  if p_id is null or v_phone is null or v_token_hash is null then
    return null;
  end if;
  select * into v_order
    from public.order_drafts o
   where o.id = p_id
     and public.normalize_saudi_phone(o.customer_phone) = v_phone;
  if not found or v_order.guest_token_hash is null then
    return null;
  end if;
  if not public.constant_time_equals(v_order.guest_token_hash, v_token_hash) then
    return null;
  end if;
  return public.guest_order_projection(v_order);
end;
$$;

/** Customer detail edits require reference, canonical phone AND guest token. */
create or replace function public.update_order_details(
  p_reference text,
  p_phone text,
  p_payload jsonb,
  p_guest_token text
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.order_drafts;
  v_phone text := public.normalize_saudi_phone(p_phone);
  v_token_hash text := public.hash_guest_token(p_guest_token);
  v_fulfilment text := lower(btrim(coalesce(nullif(p_payload ->> 'fulfilment', ''), 'delivery')));
  v_pickup_date text := nullif(btrim(coalesce(p_payload -> 'pickup' ->> 'date', '')), '');
  v_count integer;
begin
  if p_reference is null or v_phone is null or v_token_hash is null then
    return false;
  end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    return false;
  end if;
  if v_fulfilment not in ('delivery', 'pickup') then
    return false;
  end if;
  if v_fulfilment = 'pickup' and v_pickup_date is not null and v_pickup_date !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    return false;
  end if;

  select * into v_order
    from public.order_drafts o
   where o.reference_code = p_reference
     and public.normalize_saudi_phone(o.customer_phone) = v_phone
     and coalesce(o.payment_status, 'unpaid') = 'unpaid'
     and coalesce(o.status, 'draft') in ('draft', 'sent_whatsapp')
     and o.fulfilment_method = v_fulfilment
   for update;

  if not found or v_order.guest_token_hash is null then
    return false;
  end if;
  if not public.constant_time_equals(v_order.guest_token_hash, v_token_hash) then
    return false;
  end if;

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
           then v_pickup_date::date else null end,
         pickup_time = case when fulfilment_method = 'pickup'
           then nullif(p_payload -> 'pickup' ->> 'time', '') else null end,
         updated_at = now()
   where id = v_order.id;

  get diagnostics v_count = row_count;
  return v_count > 0;
end;
$$;

/* ================================================================== *
 * 6. Grants (least privilege)
 * ================================================================== */

revoke all on function public.normalize_saudi_phone(text) from public;
revoke all on function public.hash_guest_token(text) from public, anon, authenticated;
revoke all on function public.constant_time_equals(text, text) from public, anon, authenticated;
revoke all on function public.guest_order_projection(public.order_drafts) from public, anon, authenticated;
revoke all on function public.prevent_order_events_mutation() from public, anon, authenticated;

revoke all on function public.promo_cleanup_expired() from public, anon, authenticated;
revoke all on function public.guard_order_promo_reservation() from public, anon, authenticated;
revoke all on function public.consume_order_promo_reservation() from public, anon, authenticated;
revoke all on function public.bump_order_version() from public, anon, authenticated;

revoke all on function public.promo_reserve(text, text, jsonb, text) from public;
revoke all on function public.promo_release(text, uuid) from public;
revoke all on function public.promo_repoint(text, text, uuid) from public;
revoke all on function public.promo_preview_core(text, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.promo_reserve(text, text, jsonb, text) to anon, authenticated;
grant execute on function public.promo_release(text, uuid) to anon, authenticated;
grant execute on function public.promo_repoint(text, text, uuid) to anon, authenticated;

revoke all on function public.staff_order_apply(uuid, text, text, integer, uuid, text, text) from public, anon;
grant execute on function public.staff_order_apply(uuid, text, text, integer, uuid, text, text) to authenticated;
revoke all on function public.staff_order_create(uuid, jsonb, uuid) from public, anon;
grant execute on function public.staff_order_create(uuid, jsonb, uuid) to authenticated;

revoke all on function public.order_draft_submit(uuid, jsonb, text) from public;
grant execute on function public.order_draft_submit(uuid, jsonb, text) to anon, authenticated;
revoke all on function public.order_draft_reconcile(uuid, text, text) from public;
grant execute on function public.order_draft_reconcile(uuid, text, text) to anon, authenticated;
revoke all on function public.update_order_details(text, text, jsonb, text) from public;
grant execute on function public.update_order_details(text, text, jsonb, text) to anon, authenticated;

/* ================================================================== *
 * 7. Self-check
 * ================================================================== */

do $$
declare
  trg text;
begin
  foreach trg in array array[
    'order_drafts_a_promo_reservation', 'order_drafts_consume_promo',
    'order_drafts_bump_version', 'order_events_immutable'
  ] loop
    if not exists (select 1 from pg_trigger where tgname = trg) then
      raise exception 'batch1b_reliability: trigger % is missing', trg;
    end if;
  end loop;

  if exists (
    select 1 from pg_policies
     where schemaname = 'public' and tablename = 'order_drafts'
       and policyname = 'order_drafts_staff_update'
  ) then
    raise exception 'batch1b_reliability: direct staff update policy still exists';
  end if;

  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and (
         (p.proname = 'order_draft_submit' and p.pronargs = 2)
         or (p.proname = 'order_draft_reconcile' and p.pronargs = 2)
         or (p.proname = 'update_order_details' and p.pronargs = 3)
         or (p.proname = 'staff_order_apply' and p.pronargs = 5)
       )
  ) then
    raise exception 'batch1b_reliability: insecure legacy RPC overload still exists';
  end if;

  foreach trg in array array[
    'normalize_saudi_phone', 'hash_guest_token', 'constant_time_equals',
    'guest_order_projection', 'promo_reserve', 'promo_release', 'promo_repoint',
    'promo_cleanup_expired', 'staff_order_apply', 'staff_order_create',
    'order_draft_submit', 'order_draft_reconcile', 'update_order_details'
  ] loop
    if not exists (
      select 1 from pg_proc p
        join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname = trg
    ) then
      raise exception 'batch1b_reliability: function % is missing', trg;
    end if;
  end loop;

  if has_function_privilege('anon', 'public.staff_order_apply(uuid,text,text,integer,uuid,text,text)', 'EXECUTE')
     or has_function_privilege('anon', 'public.staff_order_create(uuid,jsonb,uuid)', 'EXECUTE')
     or has_function_privilege('anon', 'public.promo_cleanup_expired()', 'EXECUTE')
     or has_function_privilege('anon', 'public.hash_guest_token(text)', 'EXECUTE') then
    raise exception 'batch1b_reliability: privileged function is executable by anon';
  end if;

  if to_regclass('public.order_events') is null then
    raise exception 'batch1b_reliability: order_events table is missing';
  end if;
  if has_table_privilege('anon', 'public.order_events', 'SELECT')
     or has_table_privilege('authenticated', 'public.order_events', 'INSERT')
     or has_table_privilege('authenticated', 'public.order_events', 'UPDATE')
     or has_table_privilege('authenticated', 'public.order_events', 'DELETE') then
    raise exception 'batch1b_reliability: order_events privileges are too broad';
  end if;
end $$;

commit;
