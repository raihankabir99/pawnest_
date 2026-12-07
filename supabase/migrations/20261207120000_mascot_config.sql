-- Shared BirdBot configuration.
--
-- One row holds the desk's mascot settings and a monotonic "return home"
-- command. Storefronts read it; only a staff session may write it. The local
-- storefront cache remains the offline fallback, and a project that has not
-- applied this migration simply keeps using that cache.

begin;

create table if not exists public.mascot_config (
  id text primary key check (id = 'global'),
  settings jsonb not null default '{}'::jsonb,
  home_request_at timestamptz,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);

alter table public.mascot_config enable row level security;

drop policy if exists mascot_config_public_read on public.mascot_config;
create policy mascot_config_public_read on public.mascot_config
  for select
  to anon, authenticated
  using (true);

drop policy if exists mascot_config_staff_insert on public.mascot_config;
create policy mascot_config_staff_insert on public.mascot_config
  for insert
  to authenticated
  with check (public.is_staff());

drop policy if exists mascot_config_staff_update on public.mascot_config;
create policy mascot_config_staff_update on public.mascot_config
  for update
  to authenticated
  using (public.is_staff())
  with check (public.is_staff());

-- Deliberately no delete policy: the single row is configuration, not data.

insert into public.mascot_config (id)
values ('global')
on conflict (id) do nothing;

comment on table public.mascot_config is
  'Single-row BirdBot configuration. Public read, staff write, no delete.';

commit;
