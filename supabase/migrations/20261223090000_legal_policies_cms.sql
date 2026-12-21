-- PawNest Legal & Policies CMS (Step 5 — Demo-First Structure).
--
-- Additive only: creates dedicated tables for bilingual legal policies and
-- immutable revision history so draft legal content can NEVER leak through
-- `public.site_content` (whose SELECT policy is `using (true)`).
--
-- Access model (matches 20261212180000_two_role_access.sql):
--   * public / anon      — SELECT published policies only; ZERO access to drafts or revisions.
--   * staff              — SELECT published policies only; CANNOT edit, publish, or restore.
--   * admin (owner)      — Full CRUD on legal_policies, SELECT/INSERT on legal_policy_revisions,
--                          and execute publish/restore RPCs.
--
-- LOCAL MIGRATION FILE ONLY — NOT APPLIED TO PRODUCTION.
-- Present SQL and obtain explicit owner approval before applying.

begin;

/* ------------------------------------------------------------------ *
 * 1. Legal policies — bilingual, draft-by-default                     *
 * ------------------------------------------------------------------ */

create table if not exists public.legal_policies (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (
    slug in ('privacy', 'terms', 'shipping-delivery', 'returns-refunds', 'complaints')
  ),
  title_en text not null default '',
  title_ar text not null default '',
  content_en text not null default '',
  content_ar text not null default '',
  status text not null default 'draft' check (status in ('draft', 'published')),
  published_version integer not null default 0 check (published_version >= 0),
  published_at timestamptz,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null,
  updated_by_label text not null default ''
);

create index if not exists legal_policies_status_idx
  on public.legal_policies (status, slug);

alter table public.legal_policies enable row level security;

revoke all on public.legal_policies from public, anon, authenticated;
grant select on public.legal_policies to anon, authenticated;
grant insert, update, delete on public.legal_policies to authenticated;

drop policy if exists legal_policies_public_read on public.legal_policies;
create policy legal_policies_public_read on public.legal_policies
  for select to anon, authenticated
  using (status = 'published' or public.is_admin());

drop policy if exists legal_policies_admin_insert on public.legal_policies;
create policy legal_policies_admin_insert on public.legal_policies
  for insert to authenticated
  with check (public.is_admin());

drop policy if exists legal_policies_admin_update on public.legal_policies;
create policy legal_policies_admin_update on public.legal_policies
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists legal_policies_admin_delete on public.legal_policies;
create policy legal_policies_admin_delete on public.legal_policies
  for delete to authenticated
  using (public.is_admin());

/* ------------------------------------------------------------------ *
 * 2. Immutable revision history — append-only snapshots               *
 * ------------------------------------------------------------------ */

create table if not exists public.legal_policy_revisions (
  id uuid primary key default gen_random_uuid(),
  policy_id uuid not null references public.legal_policies (id) on delete restrict,
  version integer not null check (version >= 1),
  title_en text not null,
  title_ar text not null,
  content_en text not null,
  content_ar text not null,
  action text not null check (action in ('published', 'restored')),
  actor_id uuid references auth.users (id) on delete set null,
  actor_label text not null default '',
  created_at timestamptz not null default now(),
  unique (policy_id, version)
);

create index if not exists legal_policy_revisions_policy_idx
  on public.legal_policy_revisions (policy_id, version desc);

alter table public.legal_policy_revisions enable row level security;

revoke all on public.legal_policy_revisions from public, anon, authenticated;
grant select, insert on public.legal_policy_revisions to authenticated;

drop policy if exists legal_policy_revisions_admin_select on public.legal_policy_revisions;
create policy legal_policy_revisions_admin_select on public.legal_policy_revisions
  for select to authenticated
  using (public.is_admin());

drop policy if exists legal_policy_revisions_admin_insert on public.legal_policy_revisions;
create policy legal_policy_revisions_admin_insert on public.legal_policy_revisions
  for insert to authenticated
  with check (public.is_admin());

-- Intentionally NO UPDATE or DELETE policies: published history is immutable.

/* ------------------------------------------------------------------ *
 * 3. Helper: reject unresolved demo placeholders server-side          *
 * ------------------------------------------------------------------ */

create or replace function public.legal_policy_has_placeholders(p_text text)
returns boolean
language sql
immutable
as $$
  select coalesce(p_text, '') ~* '\[(CLIENT|CR NUMBER|VAT STATUS|OFFICIAL|INSERT|TBD|PLACEHOLDER|مطلوب من العميل|العميل|قيد التأكيد)[^\]]*\]';
$$;

/* ------------------------------------------------------------------ *
 * 4. Atomic Owner-only Publish RPC                                    *
 * ------------------------------------------------------------------ */

create or replace function public.legal_policy_publish(
  p_slug text,
  p_title_en text,
  p_title_ar text,
  p_content_en text,
  p_content_ar text,
  p_actor_label text default ''
)
returns public.legal_policies
language plpgsql
security definer
set search_path = public
as $$
declare
  v_policy public.legal_policies;
  v_next_version integer;
begin
  if not public.is_admin() then
    raise exception 'Only the store owner can publish legal policies.'
      using errcode = '42501';
  end if;

  if p_slug not in ('privacy', 'terms', 'shipping-delivery', 'returns-refunds', 'complaints') then
    raise exception 'Unsupported legal policy slug.' using errcode = '22023';
  end if;

  if btrim(coalesce(p_title_en, '')) = '' or btrim(coalesce(p_title_ar, '')) = ''
     or btrim(coalesce(p_content_en, '')) = '' or btrim(coalesce(p_content_ar, '')) = '' then
    raise exception 'English and Arabic titles and content are required before publishing.'
      using errcode = '22023';
  end if;

  if public.legal_policy_has_placeholders(p_title_en)
     or public.legal_policy_has_placeholders(p_title_ar)
     or public.legal_policy_has_placeholders(p_content_en)
     or public.legal_policy_has_placeholders(p_content_ar) then
    raise exception 'Unresolved demo placeholders must be replaced before publishing.'
      using errcode = '22023';
  end if;

  insert into public.legal_policies (slug)
  values (p_slug)
  on conflict (slug) do nothing;

  select * into v_policy
  from public.legal_policies
  where slug = p_slug
  for update;

  select coalesce(max(version), 0) + 1 into v_next_version
  from public.legal_policy_revisions
  where policy_id = v_policy.id;

  insert into public.legal_policy_revisions (
    policy_id, version, title_en, title_ar, content_en, content_ar,
    action, actor_id, actor_label
  ) values (
    v_policy.id,
    v_next_version,
    btrim(p_title_en),
    btrim(p_title_ar),
    p_content_en,
    p_content_ar,
    'published',
    auth.uid(),
    left(btrim(coalesce(p_actor_label, '')), 120)
  );

  update public.legal_policies
  set
    title_en = btrim(p_title_en),
    title_ar = btrim(p_title_ar),
    content_en = p_content_en,
    content_ar = p_content_ar,
    status = 'published',
    published_version = v_next_version,
    published_at = now(),
    updated_at = now(),
    updated_by = auth.uid(),
    updated_by_label = left(btrim(coalesce(p_actor_label, '')), 120)
  where id = v_policy.id
  returning * into v_policy;

  return v_policy;
end;
$$;

/* ------------------------------------------------------------------ *
 * 5. Atomic Owner-only Restore RPC (appends a new `restored` version) *
 * ------------------------------------------------------------------ */

create or replace function public.legal_policy_restore(
  p_policy_id uuid,
  p_revision_id uuid,
  p_actor_label text default ''
)
returns public.legal_policies
language plpgsql
security definer
set search_path = public
as $$
declare
  v_policy public.legal_policies;
  v_rev public.legal_policy_revisions;
  v_next_version integer;
begin
  if not public.is_admin() then
    raise exception 'Only the store owner can restore legal policy versions.'
      using errcode = '42501';
  end if;

  select * into v_policy
  from public.legal_policies
  where id = p_policy_id
  for update;

  if not found then
    raise exception 'Legal policy not found.' using errcode = 'P0002';
  end if;

  select * into v_rev
  from public.legal_policy_revisions
  where id = p_revision_id and policy_id = p_policy_id;

  if not found then
    raise exception 'Revision not found for this policy.' using errcode = 'P0002';
  end if;

  select coalesce(max(version), 0) + 1 into v_next_version
  from public.legal_policy_revisions
  where policy_id = p_policy_id;

  insert into public.legal_policy_revisions (
    policy_id, version, title_en, title_ar, content_en, content_ar,
    action, actor_id, actor_label
  ) values (
    v_policy.id,
    v_next_version,
    v_rev.title_en,
    v_rev.title_ar,
    v_rev.content_en,
    v_rev.content_ar,
    'restored',
    auth.uid(),
    left(btrim(coalesce(p_actor_label, '')), 120)
  );

  update public.legal_policies
  set
    title_en = v_rev.title_en,
    title_ar = v_rev.title_ar,
    content_en = v_rev.content_en,
    content_ar = v_rev.content_ar,
    status = 'published',
    published_version = v_next_version,
    published_at = now(),
    updated_at = now(),
    updated_by = auth.uid(),
    updated_by_label = left(btrim(coalesce(p_actor_label, '')), 120)
  where id = v_policy.id
  returning * into v_policy;

  return v_policy;
end;
$$;

revoke execute on function public.legal_policy_publish(text, text, text, text, text, text) from public, anon;
grant execute on function public.legal_policy_publish(text, text, text, text, text, text) to authenticated;

revoke execute on function public.legal_policy_restore(uuid, uuid, text) from public, anon;
grant execute on function public.legal_policy_restore(uuid, uuid, text) to authenticated;

/* ------------------------------------------------------------------ *
 * 6. Seed all 5 policy slots as DRAFT (zero public legal exposure)    *
 * ------------------------------------------------------------------ */

insert into public.legal_policies (slug, title_en, title_ar, content_en, content_ar, status, published_version)
values
  ('privacy', 'Privacy Policy', 'سياسة الخصوصية', '', '', 'draft', 0),
  ('terms', 'Terms & Conditions', 'الشروط والأحكام', '', '', 'draft', 0),
  ('shipping-delivery', 'Shipping & Delivery Policy', 'سياسة الشحن والتوصيل', '', '', 'draft', 0),
  ('returns-refunds', 'Returns, Exchanges & Refunds Policy', 'سياسة الإرجاع والاستبدال والاسترداد', '', '', 'draft', 0),
  ('complaints', 'Complaints & Customer Support Policy', 'سياسة الشكاوى ودعم العملاء', '', '', 'draft', 0)
on conflict (slug) do nothing;

/* ------------------------------------------------------------------ *
 * 7. Self-check                                                       *
 * ------------------------------------------------------------------ */

do $$
begin
  if not exists (
    select 1 from pg_tables
    where schemaname = 'public' and tablename = 'legal_policies' and rowsecurity = true
  ) then
    raise exception 'RLS must be enabled on public.legal_policies';
  end if;
  if not exists (
    select 1 from pg_tables
    where schemaname = 'public' and tablename = 'legal_policy_revisions' and rowsecurity = true
  ) then
    raise exception 'RLS must be enabled on public.legal_policy_revisions';
  end if;
end $$;

commit;
