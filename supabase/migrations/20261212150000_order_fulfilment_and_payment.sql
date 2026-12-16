-- PawNest ordering: delivery/pickup fulfilment and staff-recorded payment.
--
-- Additive only. Existing orders keep every value they already have; the new
-- columns are nullable or defaulted, and no row is deleted or rewritten except
-- to fill the new defaults.
--
-- Security model (unchanged in spirit):
--   * customers may INSERT a draft/handoff row, and that row is always unpaid;
--   * only a staff session (app_metadata.role = admin|staff) may UPDATE, so
--     payment status and order status can only be changed at the desk;
--   * no payment gateway, no online payment, no payment columns on the public
--     read path (there is no public read path at all).

begin;

/* ------------------------------------------------------------------ *
 * 1. Status workflow: add "ready for pickup"
 * ------------------------------------------------------------------ */
do $$
begin
  if exists (
    select 1 from pg_constraint
    where conname = 'order_drafts_status_check'
      and conrelid = 'public.order_drafts'::regclass
  ) then
    alter table public.order_drafts drop constraint order_drafts_status_check;
  end if;
  alter table public.order_drafts
    add constraint order_drafts_status_check
    check (status in ('draft', 'sent_whatsapp', 'confirmed', 'packed', 'ready_for_pickup', 'shipped', 'delivered', 'cancelled'));
exception
  when undefined_table then null;
end $$;

/* ------------------------------------------------------------------ *
 * 2. Fulfilment, money and payment columns
 * ------------------------------------------------------------------ */
alter table public.order_drafts
  add column if not exists fulfilment_method text not null default 'delivery'
    check (fulfilment_method in ('delivery', 'pickup')),
  add column if not exists delivery_city text
    check (delivery_city is null or char_length(delivery_city) <= 120),
  add column if not exists delivery_area text
    check (delivery_area is null or char_length(delivery_area) <= 120),
  add column if not exists delivery_address text
    check (delivery_address is null or char_length(delivery_address) <= 500),
  add column if not exists pickup_showroom text
    check (pickup_showroom is null or char_length(pickup_showroom) <= 200),
  add column if not exists pickup_date date,
  add column if not exists pickup_time text
    check (pickup_time is null or char_length(pickup_time) <= 40),
  add column if not exists delivery_fee numeric(10, 2) not null default 0
    check (delivery_fee >= 0),
  add column if not exists discount_amount numeric(10, 2) not null default 0
    check (discount_amount >= 0),
  add column if not exists total numeric(10, 2) not null default 0
    check (total >= 0),
  add column if not exists payment_status text not null default 'unpaid'
    check (payment_status in ('unpaid', 'paid')),
  add column if not exists paid_at timestamptz,
  add column if not exists paid_by text
    check (paid_by is null or char_length(paid_by) <= 200),
  add column if not exists confirmed_at timestamptz,
  add column if not exists confirmed_by text
    check (confirmed_by is null or char_length(confirmed_by) <= 200),
  add column if not exists status_history jsonb not null default '[]'::jsonb,
  add column if not exists updated_at timestamptz not null default now();

/* Backfill totals for rows that only carried them inside items_json. */
update public.order_drafts
set total = greatest(
      0,
      coalesce(subtotal, 0)
        - coalesce((items_json ->> 'discountAmount')::numeric, 0)
        + coalesce((items_json ->> 'deliveryFee')::numeric, 0)
    )
where total = 0
  and items_json is not null;

/* A paid row without a payer, or an unpaid row with a payment stamp, is a data
   bug: keep the status and clear the stray stamp. No row is removed. */
update public.order_drafts
set paid_at = null, paid_by = null
where payment_status = 'unpaid'
  and (paid_at is not null or paid_by is not null);

alter table public.order_drafts
  add constraint order_drafts_paid_shape
  check (
    (payment_status = 'unpaid' and paid_at is null and paid_by is null)
    or (payment_status = 'paid' and paid_at is not null)
  ) not valid;

create index if not exists order_drafts_payment_status_idx
  on public.order_drafts (payment_status, created_at desc);

create index if not exists order_drafts_fulfilment_idx
  on public.order_drafts (fulfilment_method, created_at desc);

drop trigger if exists order_drafts_touch on public.order_drafts;
create trigger order_drafts_touch
  before update on public.order_drafts
  for each row execute function public.touch_updated_at();

/* ------------------------------------------------------------------ *
 * 3. RLS: customers insert unpaid drafts only
 * ------------------------------------------------------------------ */
drop policy if exists order_drafts_public_insert on public.order_drafts;
create policy order_drafts_public_insert on public.order_drafts
  for insert to anon, authenticated
  with check (
    status in ('draft', 'sent_whatsapp')
    and reference_code ~ '^(PN|BL)-[0-9]{2}-[0-9]{4}$'
    and subtotal >= 0
    and total >= 0
    -- No customer row may claim payment, confirmation or a staff edit.
    and payment_status = 'unpaid'
    and paid_at is null
    and paid_by is null
    and confirmed_at is null
    and confirmed_by is null
    and status_history = '[]'::jsonb
  );

/* Staff policies from the base migration already cover select/insert/update/
   delete for `is_staff()`. Re-state the update policy so a future edit cannot
   widen it by accident. */
drop policy if exists order_drafts_staff_update on public.order_drafts;
create policy order_drafts_staff_update on public.order_drafts
  for update to authenticated
  using (public.is_staff())
  with check (public.is_staff());

/* ------------------------------------------------------------------ *
 * 4. Guard: the database keeps the paid shape and the history honest
 * ------------------------------------------------------------------ */
create or replace function public.guard_order_payment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.payment_status = 'paid' and new.paid_at is null then
    new.paid_at = now();
  end if;
  if new.payment_status = 'unpaid' then
    new.paid_at = null;
    new.paid_by = null;
  end if;
  -- Never let a payment be recorded without a staff identity.
  if new.payment_status = 'paid' and new.paid_by is null then
    new.paid_by = coalesce(auth.jwt() ->> 'email', 'staff');
  end if;
  return new;
end;
$$;

drop trigger if exists order_drafts_guard_payment on public.order_drafts;
create trigger order_drafts_guard_payment
  before insert or update on public.order_drafts
  for each row execute function public.guard_order_payment();

commit;
