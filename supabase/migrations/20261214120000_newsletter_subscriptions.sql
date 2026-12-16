-- PawNest newsletter: single opt-in, admin-only list, token unsubscribe,
-- campaign history and a small public popup setting. Non-destructive: the
-- existing newsletter_signups rows stay and become active subscribers.

/* ------------------------------------------------------------------ *
 * 1. Extend the existing table (do not duplicate it)
 * ------------------------------------------------------------------ */

alter table public.newsletter_signups
  add column if not exists status text not null default 'active',
  add column if not exists consent_at timestamptz not null default now(),
  add column if not exists unsubscribed_at timestamptz,
  add column if not exists unsubscribe_token uuid not null default gen_random_uuid(),
  add column if not exists updated_at timestamptz not null default now();

update public.newsletter_signups
  set consent_at = created_at
  where consent_at > created_at;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'newsletter_signups_status_check'
  ) then
    alter table public.newsletter_signups
      add constraint newsletter_signups_status_check
      check (status in ('active', 'unsubscribed'));
  end if;
end $$;

create unique index if not exists newsletter_signups_token_idx
  on public.newsletter_signups (unsubscribe_token);

drop trigger if exists newsletter_signups_touch on public.newsletter_signups;
create trigger newsletter_signups_touch
  before update on public.newsletter_signups
  for each row execute function public.touch_updated_at();

-- Every path stores the address in one normalized form, so the unique email
-- rule cannot be bypassed with capitals or spaces.
create or replace function public.newsletter_normalize_email()
returns trigger
language plpgsql
as $$
begin
  new.email := lower(btrim(new.email));
  return new;
end;
$$;

drop trigger if exists newsletter_signups_normalize on public.newsletter_signups;
create trigger newsletter_signups_normalize
  before insert or update of email on public.newsletter_signups
  for each row execute function public.newsletter_normalize_email();

/* ------------------------------------------------------------------ *
 * 2. Audit trail + campaigns
 * ------------------------------------------------------------------ */

create table if not exists public.newsletter_events (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  email text not null,
  event text not null check (event in ('subscribed', 'duplicate', 'resubscribed', 'unsubscribed', 'suppressed')),
  source text
);

create index if not exists newsletter_events_email_idx
  on public.newsletter_events (email, created_at desc);

alter table public.newsletter_events enable row level security;

drop policy if exists newsletter_events_admin_select on public.newsletter_events;
create policy newsletter_events_admin_select on public.newsletter_events
  for select to authenticated using (public.is_admin());

create table if not exists public.newsletter_campaigns (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  title text not null check (char_length(btrim(title)) between 2 and 120),
  subject text not null check (char_length(btrim(subject)) between 2 and 160),
  body text not null check (char_length(btrim(body)) between 10 and 20000),
  kind text not null default 'general'
    check (kind in ('product', 'offer', 'journal', 'general')),
  status text not null default 'draft'
    check (status in ('draft', 'sending', 'sent', 'failed', 'partial')),
  audience_count integer not null default 0,
  sent_count integer not null default 0,
  failed_count integer not null default 0,
  provider text,
  error text,
  sent_at timestamptz,
  created_by uuid
);

create table if not exists public.newsletter_deliveries (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  campaign_id uuid not null references public.newsletter_campaigns (id) on delete cascade,
  email text not null,
  status text not null check (status in ('sent', 'failed', 'suppressed')),
  error text
);

create index if not exists newsletter_deliveries_campaign_idx
  on public.newsletter_deliveries (campaign_id, created_at desc);

alter table public.newsletter_campaigns enable row level security;
alter table public.newsletter_deliveries enable row level security;

drop policy if exists newsletter_campaigns_admin_all on public.newsletter_campaigns;
create policy newsletter_campaigns_admin_all on public.newsletter_campaigns
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists newsletter_deliveries_admin_select on public.newsletter_deliveries;
create policy newsletter_deliveries_admin_select on public.newsletter_deliveries
  for select to authenticated using (public.is_admin());

/* ------------------------------------------------------------------ *
 * 3. Public popup settings (no personal data)
 * ------------------------------------------------------------------ */

create table if not exists public.newsletter_settings (
  id text primary key default 'global' check (id = 'global'),
  popup_enabled boolean not null default true,
  delay_seconds integer not null default 12 check (delay_seconds between 3 and 120),
  frequency_days integer not null default 14 check (frequency_days between 1 and 365),
  updated_at timestamptz not null default now()
);

insert into public.newsletter_settings (id)
values ('global')
on conflict (id) do nothing;

alter table public.newsletter_settings enable row level security;

drop policy if exists newsletter_settings_public_read on public.newsletter_settings;
create policy newsletter_settings_public_read on public.newsletter_settings
  for select to anon, authenticated using (true);

drop policy if exists newsletter_settings_admin_update on public.newsletter_settings;
create policy newsletter_settings_admin_update on public.newsletter_settings
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

/* ------------------------------------------------------------------ *
 * 4. Public entry points
 * ------------------------------------------------------------------ */

-- All public writes go through this function: it normalizes, throttles and
-- never returns the subscriber list. Direct anonymous inserts are removed.
drop policy if exists newsletter_public_insert on public.newsletter_signups;

drop policy if exists newsletter_admin_update on public.newsletter_signups;
create policy newsletter_admin_update on public.newsletter_signups
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

create or replace function public.newsletter_subscribe(
  p_email text,
  p_source text default null,
  p_honeypot text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
  v_source text;
  v_row public.newsletter_signups;
  v_recent integer;
  v_token uuid;
begin
  -- A hidden field that only a script fills.
  if p_honeypot is not null and btrim(p_honeypot) <> '' then
    return jsonb_build_object('ok', false, 'status', 'rejected');
  end if;

  v_email := lower(btrim(coalesce(p_email, '')));
  if char_length(v_email) > 200
     or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$' then
    return jsonb_build_object('ok', false, 'status', 'invalid');
  end if;
  v_source := left(nullif(btrim(coalesce(p_source, '')), ''), 200);

  -- Three accepted attempts per address per minute. Repeat clicks from one
  -- person stay under it; a loop does not.
  select count(*) into v_recent
    from public.newsletter_events
   where email = v_email
     and event in ('subscribed', 'duplicate', 'resubscribed')
     and created_at > now() - interval '1 minute';
  if v_recent >= 3 then
    return jsonb_build_object('ok', false, 'status', 'rate_limited');
  end if;

  select * into v_row
    from public.newsletter_signups
   where lower(email) = v_email
   limit 1;

  if found then
    if v_row.status = 'active' then
      insert into public.newsletter_events (email, event, source)
      values (v_email, 'duplicate', v_source);
      return jsonb_build_object('ok', true, 'status', 'duplicate');
    end if;

    update public.newsletter_signups
       set status = 'active',
           consent_at = now(),
           unsubscribed_at = null,
           source_page = coalesce(v_source, source_page)
     where id = v_row.id
    returning unsubscribe_token into v_token;

    insert into public.newsletter_events (email, event, source)
    values (v_email, 'resubscribed', v_source);
    return jsonb_build_object('ok', true, 'status', 'reactivated');
  end if;

  insert into public.newsletter_signups (email, source_page, status, consent_at)
  values (v_email, v_source, 'active', now())
  returning unsubscribe_token into v_token;

  insert into public.newsletter_events (email, event, source)
  values (v_email, 'subscribed', v_source);
  return jsonb_build_object('ok', true, 'status', 'subscribed');
end;
$$;

revoke all on function public.newsletter_subscribe(text, text, text) from public;
grant execute on function public.newsletter_subscribe(text, text, text) to anon, authenticated;

-- Unsubscribe needs no login: the token is the proof. It returns only a masked
-- address, so an unknown token reveals nothing.
create or replace function public.newsletter_unsubscribe(p_token uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.newsletter_signups;
  v_changed integer;
begin
  select * into v_row
    from public.newsletter_signups
   where unsubscribe_token = p_token;

  if not found then
    return jsonb_build_object('ok', false, 'status', 'not_found');
  end if;

  update public.newsletter_signups
     set status = 'unsubscribed',
         unsubscribed_at = now()
   where id = v_row.id
     and status <> 'unsubscribed';
  get diagnostics v_changed = row_count;

  if v_changed > 0 then
    insert into public.newsletter_events (email, event, source)
    values (v_row.email, 'unsubscribed', 'unsubscribe-link');
  end if;

  return jsonb_build_object(
    'ok', true,
    'status', 'unsubscribed',
    'email', left(split_part(v_row.email, '@', 1), 1) || '***@' || split_part(v_row.email, '@', 2)
  );
end;
$$;

revoke all on function public.newsletter_unsubscribe(uuid) from public;
grant execute on function public.newsletter_unsubscribe(uuid) to anon, authenticated;
