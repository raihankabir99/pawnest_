-- PawNest Storefront Expansion: Hero, Unified Shop, Royal Bundle, Reviews/Q&A, and Verified Vet Directory
-- Target project: ltzxgqtougmuvukqrtuz ONLY.
-- Additive, non-destructive migration: preserves all existing tables and data.

begin;

/* ------------------------------------------------------------------ *
 * 1. Extend order_drafts status constraint to match full desk workflow
 * ------------------------------------------------------------------ */
do $$
begin
  if exists (
    select 1
    from pg_constraint
    where conname = 'order_drafts_status_check'
      and conrelid = 'public.order_drafts'::regclass
  ) then
    alter table public.order_drafts drop constraint order_drafts_status_check;
  end if;
  alter table public.order_drafts
    add constraint order_drafts_status_check
    check (status in ('draft', 'sent_whatsapp', 'confirmed', 'packed', 'shipped', 'delivered', 'cancelled'));
exception
  when undefined_table then
    null;
end $$;

/* ------------------------------------------------------------------ *
 * 2. Shared storefront configuration (Hero Carousel, Categories, Bundle & Promos)
 * ------------------------------------------------------------------ */
create table if not exists public.storefront_config (
  id text primary key check (id = 'global'),
  config_json jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);

drop trigger if exists storefront_config_touch on public.storefront_config;
create trigger storefront_config_touch
  before update on public.storefront_config
  for each row execute function public.touch_updated_at();

alter table public.storefront_config enable row level security;

drop policy if exists storefront_config_public_read on public.storefront_config;
create policy storefront_config_public_read on public.storefront_config
  for select
  to anon, authenticated
  using (true);

drop policy if exists storefront_config_staff_insert on public.storefront_config;
create policy storefront_config_staff_insert on public.storefront_config
  for insert
  to authenticated
  with check (public.is_staff());

drop policy if exists storefront_config_staff_update on public.storefront_config;
create policy storefront_config_staff_update on public.storefront_config
  for update
  to authenticated
  using (public.is_staff())
  with check (public.is_staff());

insert into public.storefront_config (id)
values ('global')
on conflict (id) do nothing;

/* ------------------------------------------------------------------ *
 * 3. Product & Bird Reviews with Moderation + Server Order Verification
 * ------------------------------------------------------------------ */
create table if not exists public.product_reviews (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  target_type text not null check (target_type in ('product', 'bird')),
  target_id text not null check (char_length(btrim(target_id)) between 1 and 120),
  author_name text not null check (char_length(btrim(author_name)) between 2 and 80),
  city text check (city is null or char_length(city) <= 60),
  rating smallint not null check (rating between 1 and 5),
  body text not null check (char_length(btrim(body)) between 10 and 1000),
  photo_data text,
  order_reference text check (order_reference is null or char_length(order_reference) <= 40),
  verified_purchase boolean not null default false,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  staff_note text check (staff_note is null or char_length(staff_note) <= 400)
);

create index if not exists product_reviews_target_status_idx
  on public.product_reviews (target_type, target_id, status, created_at desc);

drop trigger if exists product_reviews_touch on public.product_reviews;
create trigger product_reviews_touch
  before update on public.product_reviews
  for each row execute function public.touch_updated_at();

alter table public.product_reviews enable row level security;

drop policy if exists product_reviews_public_select on public.product_reviews;
create policy product_reviews_public_select on public.product_reviews
  for select
  to anon, authenticated
  using (status = 'approved' or public.is_staff());

drop policy if exists product_reviews_public_insert on public.product_reviews;
create policy product_reviews_public_insert on public.product_reviews
  for insert
  to anon, authenticated
  with check (
    status = 'pending'
    and verified_purchase = false
    and char_length(btrim(author_name)) between 2 and 80
    and char_length(btrim(body)) between 10 and 1000
    and rating between 1 and 5
  );

drop policy if exists product_reviews_staff_update on public.product_reviews;
create policy product_reviews_staff_update on public.product_reviews
  for update
  to authenticated
  using (public.is_staff())
  with check (public.is_staff());

drop policy if exists product_reviews_staff_delete on public.product_reviews;
create policy product_reviews_staff_delete on public.product_reviews
  for delete
  to authenticated
  using (public.is_staff());

create or replace function public.submit_product_review(
  p_target_type text,
  p_target_id text,
  p_author_name text,
  p_city text default null,
  p_rating smallint default 5,
  p_body text default '',
  p_photo_data text default null,
  p_order_reference text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ref text := nullif(upper(btrim(coalesce(p_order_reference, ''))), '');
  v_verified boolean := false;
  v_id uuid;
begin
  if p_target_type not in ('product', 'bird') then
    raise exception 'Invalid review target_type';
  end if;
  if char_length(btrim(coalesce(p_target_id, ''))) not between 1 and 120 then
    raise exception 'Invalid target_id';
  end if;
  if char_length(btrim(coalesce(p_author_name, ''))) not between 2 and 80 then
    raise exception 'Author name must be between 2 and 80 characters';
  end if;
  if char_length(btrim(coalesce(p_body, ''))) not between 10 and 1000 then
    raise exception 'Review body must be between 10 and 1000 characters';
  end if;
  if p_rating not between 1 and 5 then
    raise exception 'Rating must be between 1 and 5';
  end if;

  if v_ref is not null then
    select exists (
      select 1
      from public.order_drafts o
      where upper(o.reference_code) = v_ref
        and o.status in ('confirmed', 'packed', 'shipped', 'delivered')
    )
    into v_verified;
  end if;

  insert into public.product_reviews (
    target_type,
    target_id,
    author_name,
    city,
    rating,
    body,
    photo_data,
    order_reference,
    verified_purchase,
    status
  )
  values (
    p_target_type,
    left(btrim(p_target_id), 120),
    left(btrim(p_author_name), 80),
    nullif(left(btrim(coalesce(p_city, '')), 60), ''),
    p_rating,
    left(btrim(p_body), 1000),
    p_photo_data,
    left(v_ref, 40),
    v_verified,
    'pending'
  )
  returning id into v_id;

  return jsonb_build_object(
    'id', v_id,
    'verified_purchase', v_verified,
    'status', 'pending'
  );
end;
$$;

revoke all on function public.submit_product_review(text, text, text, text, smallint, text, text, text) from public;
grant execute on function public.submit_product_review(text, text, text, text, smallint, text, text, text) to anon, authenticated;

/* ------------------------------------------------------------------ *
 * 4. Product & Bird Questions and Official Answers (Q&A)
 * ------------------------------------------------------------------ */
create table if not exists public.product_questions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  target_type text not null check (target_type in ('product', 'bird')),
  target_id text not null check (char_length(btrim(target_id)) between 1 and 120),
  author_name text not null check (char_length(btrim(author_name)) between 2 and 80),
  question text not null check (char_length(btrim(question)) between 5 and 600),
  answer text check (answer is null or char_length(btrim(answer)) <= 2000),
  answered_by text check (answered_by is null or char_length(btrim(answered_by)) <= 120),
  answered_at timestamptz,
  status text not null default 'pending' check (status in ('pending', 'published', 'hidden'))
);

create index if not exists product_questions_target_status_idx
  on public.product_questions (target_type, target_id, status, created_at desc);

drop trigger if exists product_questions_touch on public.product_questions;
create trigger product_questions_touch
  before update on public.product_questions
  for each row execute function public.touch_updated_at();

alter table public.product_questions enable row level security;

drop policy if exists product_questions_public_select on public.product_questions;
create policy product_questions_public_select on public.product_questions
  for select
  to anon, authenticated
  using (status = 'published' or public.is_staff());

drop policy if exists product_questions_public_insert on public.product_questions;
create policy product_questions_public_insert on public.product_questions
  for insert
  to anon, authenticated
  with check (
    status = 'pending'
    and answer is null
    and answered_by is null
    and answered_at is null
    and char_length(btrim(author_name)) between 2 and 80
    and char_length(btrim(question)) between 5 and 600
  );

drop policy if exists product_questions_staff_update on public.product_questions;
create policy product_questions_staff_update on public.product_questions
  for update
  to authenticated
  using (public.is_staff())
  with check (public.is_staff());

drop policy if exists product_questions_staff_delete on public.product_questions;
create policy product_questions_staff_delete on public.product_questions
  for delete
  to authenticated
  using (public.is_staff());

/* ------------------------------------------------------------------ *
 * 5. Verified Veterinary Clinic Directory
 * ------------------------------------------------------------------ */
create table if not exists public.vet_clinics (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  name text not null check (char_length(btrim(name)) between 2 and 160),
  city text not null check (char_length(btrim(city)) between 2 and 80),
  address text not null check (char_length(btrim(address)) between 4 and 400),
  phone text check (phone is null or char_length(btrim(phone)) <= 40),
  maps_url text check (maps_url is null or maps_url ~* '^https?://'),
  opening_hours text check (opening_hours is null or char_length(opening_hours) <= 240),
  services_json jsonb not null default '[]'::jsonb,
  description text check (description is null or char_length(description) <= 1000),
  verified boolean not null default false,
  verified_at timestamptz,
  verified_by uuid references auth.users (id) on delete set null,
  active boolean not null default true
);

create index if not exists vet_clinics_active_verified_idx
  on public.vet_clinics (active, verified desc, city, name);

drop trigger if exists vet_clinics_touch on public.vet_clinics;
create trigger vet_clinics_touch
  before update on public.vet_clinics
  for each row execute function public.touch_updated_at();

alter table public.vet_clinics enable row level security;

drop policy if exists vet_clinics_public_select on public.vet_clinics;
create policy vet_clinics_public_select on public.vet_clinics
  for select
  to anon, authenticated
  using (active = true or public.is_staff());

drop policy if exists vet_clinics_staff_insert on public.vet_clinics;
create policy vet_clinics_staff_insert on public.vet_clinics
  for insert
  to authenticated
  with check (public.is_staff());

drop policy if exists vet_clinics_staff_update on public.vet_clinics;
create policy vet_clinics_staff_update on public.vet_clinics
  for update
  to authenticated
  using (public.is_staff())
  with check (public.is_staff());

drop policy if exists vet_clinics_staff_delete on public.vet_clinics;
create policy vet_clinics_staff_delete on public.vet_clinics
  for delete
  to authenticated
  using (public.is_staff());

commit;
