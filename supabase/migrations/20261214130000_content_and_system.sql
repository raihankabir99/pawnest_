-- PawNest Phase 4 (Content & Customer Care) and Phase 5 (System & Analytics).
--
-- Additive only: no existing table is dropped or rewritten. Existing tables
-- stay the source of truth for orders, inquiries, reviews, questions, promo
-- codes and the newsletter. This migration adds the missing content, settings
-- and audit tables, with RLS that matches the two-role model:
--
--   * admin (owner)  — read/write everything below;
--   * staff          — may append to activity_log, nothing else here;
--   * anon           — reads only published/visible storefront content.
--
-- Roles still live in auth.users.app_metadata.role. No customer login,
-- no second auth system, no new role.
--
-- NOT APPLIED. Apply only with the owner's explicit approval.

begin;

/* ------------------------------------------------------------------ *
 * 1. Store settings — one row, the showroom's public facts            *
 * ------------------------------------------------------------------ */

create table if not exists public.store_settings (
  id text primary key default 'global',
  settings_json jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);

alter table public.store_settings enable row level security;

drop policy if exists store_settings_public_read on public.store_settings;
create policy store_settings_public_read on public.store_settings
  for select to anon, authenticated using (true);

drop policy if exists store_settings_admin_write on public.store_settings;
create policy store_settings_admin_write on public.store_settings
  for insert to authenticated with check (public.is_admin());

drop policy if exists store_settings_admin_update on public.store_settings;
create policy store_settings_admin_update on public.store_settings
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

/* ------------------------------------------------------------------ *
 * 2. Site content — About, brand story, trust and showroom copy       *
 * ------------------------------------------------------------------ */

create table if not exists public.site_content (
  id text primary key default 'global',
  content_json jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);

alter table public.site_content enable row level security;

drop policy if exists site_content_public_read on public.site_content;
create policy site_content_public_read on public.site_content
  for select to anon, authenticated using (true);

drop policy if exists site_content_admin_insert on public.site_content;
create policy site_content_admin_insert on public.site_content
  for insert to authenticated with check (public.is_admin());

drop policy if exists site_content_admin_update on public.site_content;
create policy site_content_admin_update on public.site_content
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

/* ------------------------------------------------------------------ *
 * 3. Care Journal articles — bilingual, draft/published               *
 * ------------------------------------------------------------------ */

create table if not exists public.care_articles (
  id text primary key,
  slug text not null unique,
  title_en text not null,
  title_ar text,
  excerpt_en text not null default '',
  excerpt_ar text,
  category_en text not null default 'Care',
  category_ar text,
  read_minutes integer not null default 5 check (read_minutes between 1 and 120),
  hero text not null default '',
  sections_json jsonb not null default '[]'::jsonb,
  takeaways_json jsonb not null default '[]'::jsonb,
  related_bird_ids text[] not null default '{}',
  related_product_ids text[] not null default '{}',
  status text not null default 'draft' check (status in ('draft', 'published')),
  published_at date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);

create index if not exists care_articles_status_idx on public.care_articles (status, published_at desc);

alter table public.care_articles enable row level security;

drop policy if exists care_articles_public_read on public.care_articles;
create policy care_articles_public_read on public.care_articles
  for select to anon, authenticated
  using (status = 'published' or public.is_admin());

drop policy if exists care_articles_admin_insert on public.care_articles;
create policy care_articles_admin_insert on public.care_articles
  for insert to authenticated with check (public.is_admin());

drop policy if exists care_articles_admin_update on public.care_articles;
create policy care_articles_admin_update on public.care_articles
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists care_articles_admin_delete on public.care_articles;
create policy care_articles_admin_delete on public.care_articles
  for delete to authenticated using (public.is_admin());

/* ------------------------------------------------------------------ *
 * 4. FAQ entries — bilingual, ordered, publishable                     *
 * ------------------------------------------------------------------ */

create table if not exists public.faq_entries (
  id text primary key,
  question_en text not null,
  question_ar text,
  answer_en text not null,
  answer_ar text,
  sort_order integer not null default 0,
  status text not null default 'draft' check (status in ('draft', 'published')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);

create index if not exists faq_entries_order_idx on public.faq_entries (status, sort_order);

alter table public.faq_entries enable row level security;

drop policy if exists faq_entries_public_read on public.faq_entries;
create policy faq_entries_public_read on public.faq_entries
  for select to anon, authenticated
  using (status = 'published' or public.is_admin());

drop policy if exists faq_entries_admin_insert on public.faq_entries;
create policy faq_entries_admin_insert on public.faq_entries
  for insert to authenticated with check (public.is_admin());

drop policy if exists faq_entries_admin_update on public.faq_entries;
create policy faq_entries_admin_update on public.faq_entries
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists faq_entries_admin_delete on public.faq_entries;
create policy faq_entries_admin_delete on public.faq_entries
  for delete to authenticated using (public.is_admin());

/* ------------------------------------------------------------------ *
 * 5. Activity log — append-only audit trail                           *
 *                                                                     *
 * Staff may append; only the owner may read. There is no update or    *
 * delete policy, so no row can be rewritten or removed through the     *
 * API once written.                                                    *
 * ------------------------------------------------------------------ */

create table if not exists public.activity_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users (id) on delete set null,
  actor_label text not null default '',
  action text not null,
  target_type text not null default '',
  target_id text not null default '',
  detail text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists activity_log_created_idx on public.activity_log (created_at desc);
create index if not exists activity_log_actor_idx on public.activity_log (actor_id);

alter table public.activity_log enable row level security;

drop policy if exists activity_log_admin_select on public.activity_log;
create policy activity_log_admin_select on public.activity_log
  for select to authenticated using (public.is_admin());

drop policy if exists activity_log_staff_insert on public.activity_log;
create policy activity_log_staff_insert on public.activity_log
  for insert to authenticated with check (public.is_staff());

/* ------------------------------------------------------------------ *
 * 6. Self-check                                                        *
 * ------------------------------------------------------------------ */

do $$
begin
  if to_regclass('public.activity_log') is null
     or to_regclass('public.care_articles') is null
     or to_regclass('public.faq_entries') is null
     or to_regclass('public.site_content') is null
     or to_regclass('public.store_settings') is null then
    raise exception 'Phase 4/5 tables missing after migration';
  end if;

  if exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'activity_log'
      and cmd in ('UPDATE', 'DELETE')
  ) then
    raise exception 'activity_log must stay append-only';
  end if;
end $$;

commit;
