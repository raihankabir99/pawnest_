-- PawNest · Promo codes, product discounts and order price snapshots.
--
-- Additive only: no table is dropped, truncated or recreated, and no customer
-- or order row is edited. Every new table keeps its own history.
--
-- Who may do what:
--   * anyone may ask what a code is worth (`promo_preview`);
--   * only the owner (`admin`) may write promo rules, prices or discounts;
--   * a redemption is written by `promo_reserve`, never by a browser;
--   * a draft that carries a discount with no matching redemption is stored
--     with the discount removed, so a fake total can never reach the desk.

begin;

/* ------------------------------------------------------------------ *
 * 1. The owner role helper, in case the two-role migration is not applied
 * ------------------------------------------------------------------ */
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false);
$$;

/* ------------------------------------------------------------------ *
 * 2. Prices and product discounts (one row per product)
 * ------------------------------------------------------------------ */
create table if not exists public.product_prices (
  product_id text primary key,
  regular_price numeric(10, 2) not null default 0
    check (regular_price >= 0),
  category text,
  percent numeric(5, 2) not null default 0
    check (percent >= 0 and percent <= 90),
  sale_price numeric(10, 2)
    check (sale_price is null or sale_price >= 0),
  starts_at timestamptz,
  ends_at timestamptz,
  active boolean not null default false,
  updated_at timestamptz not null default now(),
  check (sale_price is null or regular_price = 0 or sale_price < regular_price),
  check (starts_at is null or ends_at is null or ends_at > starts_at)
);

alter table public.product_prices enable row level security;

drop policy if exists product_prices_public_read on public.product_prices;
create policy product_prices_public_read on public.product_prices
  for select to anon, authenticated using (true);

drop policy if exists product_prices_admin_write on public.product_prices;
create policy product_prices_admin_write on public.product_prices
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop trigger if exists product_prices_touch on public.product_prices;
create trigger product_prices_touch
  before update on public.product_prices
  for each row execute function public.touch_updated_at();

/** The price a product sells at today; the regular price when no rule is live. */
create or replace function public.product_unit_price(p_product_id text)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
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
$$;

/* ------------------------------------------------------------------ *
 * 3. Promo rules
 * ------------------------------------------------------------------ */
create table if not exists public.promo_codes (
  id text primary key,
  code text not null unique
    check (code ~ '^[A-Z0-9_-]{3,24}$'),
  label_en text,
  label_ar text,
  percent numeric(5, 2) not null
    check (percent > 0 and percent <= 90),
  max_discount numeric(10, 2) not null default 0
    check (max_discount >= 0),
  min_subtotal numeric(10, 2) not null default 0
    check (min_subtotal >= 0),
  min_quantity integer not null default 1
    check (min_quantity >= 1),
  starts_at timestamptz,
  ends_at timestamptz,
  usage_limit integer not null default 0
    check (usage_limit >= 0),
  used_count integer not null default 0
    check (used_count >= 0),
  active boolean not null default true,
  archived_at timestamptz,
  notes text,
  include_all boolean not null default false,
  allow_animals boolean not null default false,
  allow_discounted boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (starts_at is null or ends_at is null or ends_at > starts_at)
);

create table if not exists public.promo_eligible_products (
  promo_id text not null references public.promo_codes (id) on delete cascade,
  product_id text not null,
  primary key (promo_id, product_id)
);

create table if not exists public.promo_eligible_categories (
  promo_id text not null references public.promo_codes (id) on delete cascade,
  category_id text not null,
  primary key (promo_id, category_id)
);

create table if not exists public.promo_excluded_products (
  promo_id text not null references public.promo_codes (id) on delete cascade,
  product_id text not null,
  primary key (promo_id, product_id)
);

create table if not exists public.promo_redemptions (
  id uuid primary key default gen_random_uuid(),
  promo_id text not null references public.promo_codes (id) on delete restrict,
  promo_code text not null,
  order_reference text not null unique,
  customer_phone text,
  eligible_subtotal numeric(10, 2) not null default 0 check (eligible_subtotal >= 0),
  discount_amount numeric(10, 2) not null default 0 check (discount_amount >= 0),
  discount_percent numeric(5, 2) not null default 0,
  lines_snapshot jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.promo_codes enable row level security;
alter table public.promo_eligible_products enable row level security;
alter table public.promo_eligible_categories enable row level security;
alter table public.promo_excluded_products enable row level security;
alter table public.promo_redemptions enable row level security;

drop policy if exists promo_codes_admin on public.promo_codes;
create policy promo_codes_admin on public.promo_codes
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists promo_eligible_products_admin on public.promo_eligible_products;
create policy promo_eligible_products_admin on public.promo_eligible_products
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists promo_eligible_categories_admin on public.promo_eligible_categories;
create policy promo_eligible_categories_admin on public.promo_eligible_categories
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists promo_excluded_products_admin on public.promo_excluded_products;
create policy promo_excluded_products_admin on public.promo_excluded_products
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists promo_redemptions_admin on public.promo_redemptions;
create policy promo_redemptions_admin on public.promo_redemptions
  for select to authenticated using (public.is_admin());

-- The storefront needs the numbers it may show, not the owner's notes.
create or replace view public.promo_codes_public as
  select id, code, label_en, label_ar, percent, max_discount, min_subtotal,
         min_quantity, starts_at, ends_at, usage_limit, used_count, active,
         archived_at, include_all, allow_animals, allow_discounted
  from public.promo_codes;

revoke all on public.promo_codes_public from anon, authenticated;
grant select on public.promo_codes_public to anon, authenticated;

-- Eligibility lists carry product ids only, so the cart can preview a code.
drop policy if exists promo_eligible_products_read on public.promo_eligible_products;
create policy promo_eligible_products_read on public.promo_eligible_products
  for select to anon, authenticated using (true);

drop policy if exists promo_eligible_categories_read on public.promo_eligible_categories;
create policy promo_eligible_categories_read on public.promo_eligible_categories
  for select to anon, authenticated using (true);

drop policy if exists promo_excluded_products_read on public.promo_excluded_products;
create policy promo_excluded_products_read on public.promo_excluded_products
  for select to anon, authenticated using (true);

drop trigger if exists promo_codes_touch on public.promo_codes;
create trigger promo_codes_touch
  before update on public.promo_codes
  for each row execute function public.touch_updated_at();

/* ------------------------------------------------------------------ *
 * 4. Order snapshot columns (never rewritten afterwards)
 * ------------------------------------------------------------------ */
alter table public.order_drafts
  add column if not exists promo_code text
    check (promo_code is null or char_length(promo_code) <= 24),
  add column if not exists promo_percent numeric(5, 2) not null default 0
    check (promo_percent >= 0 and promo_percent <= 90),
  add column if not exists eligible_subtotal numeric(10, 2) not null default 0
    check (eligible_subtotal >= 0),
  add column if not exists price_snapshot jsonb not null default '[]'::jsonb;

/* ------------------------------------------------------------------ *
 * 5. Preview: what a code is worth, from shop-owned prices
 * ------------------------------------------------------------------ */
create or replace function public.promo_preview(p_code text, p_lines jsonb)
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
$$;

/* ------------------------------------------------------------------ *
 * 6. Reserve one use, atomically, for one order reference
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
begin
  if p_reference is null or btrim(p_reference) = '' then
    return jsonb_build_object('valid', false, 'reason', 'not_found', 'discount', 0);
  end if;

  -- One lock per code: two browsers cannot both take the last use.
  perform pg_advisory_xact_lock(hashtext(upper(btrim(p_code))));

  select * into v_promo from public.promo_codes where code = upper(btrim(p_code)) for update;
  if not found then
    return jsonb_build_object('valid', false, 'reason', 'not_found', 'discount', 0);
  end if;

  -- The same order asking twice gets the same answer and no second use.
  if exists (select 1 from public.promo_redemptions r where r.order_reference = p_reference) then
    return jsonb_build_object('valid', true, 'reason', 'ok', 'already', true,
                              'discount', (select discount_amount from public.promo_redemptions r where r.order_reference = p_reference));
  end if;

  v_preview := public.promo_preview(p_code, p_lines);
  if not (v_preview ->> 'valid')::boolean then
    return v_preview;
  end if;

  insert into public.promo_redemptions
    (promo_id, promo_code, order_reference, customer_phone, eligible_subtotal,
     discount_amount, discount_percent, lines_snapshot)
  values
    (v_promo.id, v_promo.code, p_reference, p_phone,
     (v_preview ->> 'eligible_subtotal')::numeric,
     (v_preview ->> 'discount')::numeric,
     (v_preview ->> 'percent')::numeric,
     coalesce(p_lines, '[]'::jsonb));

  update public.promo_codes
  set used_count = used_count + 1
  where id = v_promo.id;

  return v_preview;
end;
$$;

/** Releases the reservation when the order itself could not be stored. */
create or replace function public.promo_release(p_reference text)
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

revoke all on function public.promo_preview(text, jsonb) from public;
revoke all on function public.promo_reserve(text, text, jsonb, text) from public;
revoke all on function public.promo_release(text) from public;
grant execute on function public.promo_preview(text, jsonb) to anon, authenticated;
grant execute on function public.promo_reserve(text, text, jsonb, text) to anon, authenticated;
grant execute on function public.promo_release(text) to anon, authenticated;

/* ------------------------------------------------------------------ *
 * 7. A discount needs a reservation; a customer cannot invent one
 * ------------------------------------------------------------------ */
create or replace function public.guard_order_promo()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_redemption public.promo_redemptions;
begin
  if coalesce(new.discount_amount, 0) <= 0 then
    return new;
  end if;

  select * into v_redemption
  from public.promo_redemptions r
  where r.order_reference = new.reference_code;

  if not found or v_redemption.discount_amount <> new.discount_amount then
    -- Keep the order, remove the unearned discount. Nothing is deleted.
    new.discount_amount := 0;
    new.promo_code := null;
    new.promo_percent := 0;
    new.eligible_subtotal := 0;
    new.total := greatest(0, coalesce(new.subtotal, 0) + coalesce(new.delivery_fee, 0));
  end if;

  return new;
end;
$$;

drop trigger if exists order_drafts_guard_promo on public.order_drafts;
create trigger order_drafts_guard_promo
  before insert on public.order_drafts
  for each row execute function public.guard_order_promo();

/* ------------------------------------------------------------------ *
 * 8. Self-check: the objects above must exist after this migration
 * ------------------------------------------------------------------ */
do $$
begin
  if to_regclass('public.promo_codes') is null
     or to_regclass('public.promo_redemptions') is null
     or to_regclass('public.product_prices') is null then
    raise exception 'promotions_and_discounts: one of the new tables is missing';
  end if;
end $$;

commit;
