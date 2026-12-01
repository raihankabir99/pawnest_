-- PawNest shared database
--
-- One migration for the central inbox the storefront and the staff desk share:
-- inquiries, WhatsApp order drafts, Aseel's transcripts and misses, and the
-- knowledge base. `localStorage` stays the kiosk's offline cache — this database
-- is the shared copy, not a replacement for the local-first storefront.
--
-- Security model
--   * RLS is on for every table.
--   * Anon/authenticated visitors may INSERT only, and only into the customer
--     submission paths, with the field checks below.
--   * Reading, updating and deleting customer records requires a staff claim:
--     `app_metadata.role` = 'admin' or 'staff' (set server-side; never
--     user_metadata, which the user can edit).
--   * Active knowledge-base entries are readable by anyone so the concierge can
--     answer from the shared base; writing them is staff-only.

begin;

create extension if not exists pgcrypto;

/* ------------------------------------------------------------------ *
 * Helpers
 * ------------------------------------------------------------------ */

create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'role') in ('admin', 'staff'), false);
$$;

revoke all on function public.is_staff() from public;
grant execute on function public.is_staff() to anon, authenticated;

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

/* ------------------------------------------------------------------ *
 * Tables
 * ------------------------------------------------------------------ */

create table if not exists public.inquiries (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null check (char_length(btrim(name)) between 2 and 120),
  phone text not null check (phone ~ '^\+?[0-9]{9,15}$'),
  email text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$'),
  city text check (city is null or char_length(city) <= 80),
  topic text not null default 'general'
    check (topic in ('bird', 'product', 'visit', 'habitat', 'general')),
  item_ref text check (item_ref is null or char_length(item_ref) <= 120),
  preferred_date date,
  message text not null default '' check (char_length(message) <= 4000),
  status text not null default 'new' check (status in ('new', 'contacted', 'closed')),
  staff_notes text check (staff_notes is null or char_length(staff_notes) <= 4000),
  source_page text check (source_page is null or char_length(source_page) <= 200)
);

create table if not exists public.order_drafts (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  reference_code text not null unique
    check (reference_code ~ '^(PN|BL)-[0-9]{2}-[0-9]{4}$'),
  customer_name text not null default '' check (char_length(customer_name) <= 120),
  customer_phone text check (customer_phone is null or customer_phone ~ '^\+?[0-9]{9,15}$'),
  delivery_zone text check (delivery_zone is null or char_length(delivery_zone) <= 120),
  items_json jsonb not null default '[]'::jsonb,
  subtotal numeric(10, 2) not null default 0 check (subtotal >= 0),
  notes text check (notes is null or char_length(notes) <= 2000),
  status text not null default 'draft'
    check (status in ('draft', 'sent_whatsapp', 'confirmed')),
  source_page text check (source_page is null or char_length(source_page) <= 200)
);

create table if not exists public.bot_conversations (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  session_key text not null unique check (char_length(session_key) between 1 and 120),
  page_path text check (page_path is null or char_length(page_path) <= 200),
  needs_human boolean not null default false,
  resolved boolean not null default false,
  summary text check (summary is null or char_length(summary) <= 500)
);

create table if not exists public.bot_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.bot_conversations (id) on delete cascade,
  created_at timestamptz not null default now(),
  sender text not null check (sender in ('user', 'bot', 'system')),
  text text not null check (char_length(text) between 1 and 4000),
  meta_json jsonb not null default '{}'::jsonb
);

create table if not exists public.bot_misses (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  token_key text not null check (char_length(token_key) between 1 and 160),
  query text not null check (char_length(query) between 1 and 500),
  page_path text check (page_path is null or char_length(page_path) <= 200),
  ask_count integer not null default 1 check (ask_count > 0),
  resolved boolean not null default false
);

create table if not exists public.kb_entries (
  id uuid primary key default gen_random_uuid(),
  updated_at timestamptz not null default now(),
  category text not null default 'General'
    check (category in ('Birds', 'Habitats', 'Orders', 'Visits', 'Care', 'General')),
  question text not null unique check (char_length(question) between 4 and 300),
  answer text not null check (char_length(answer) between 4 and 6000),
  keywords_json jsonb not null default '[]'::jsonb,
  active boolean not null default true,
  sort_order integer not null default 0
);

-- Footer newsletter: a real opt-in row, not a visual placeholder.
create table if not exists public.newsletter_signups (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  email text not null unique check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$'),
  source_page text check (source_page is null or char_length(source_page) <= 200)
);

-- Explicit opt-in for an order follow-up; `consent` is always true.
create table if not exists public.follow_up_requests (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null check (char_length(btrim(name)) between 2 and 120),
  phone text not null check (phone ~ '^\+?[0-9]{9,15}$'),
  channel text not null default 'whatsapp' check (channel in ('whatsapp', 'call')),
  consent boolean not null default false check (consent),
  reference_code text check (reference_code is null or char_length(reference_code) <= 40)
);

/* ------------------------------------------------------------------ *
 * Indexes and triggers
 * ------------------------------------------------------------------ */

create index if not exists inquiries_created_at_idx on public.inquiries (created_at desc);
create index if not exists order_drafts_created_at_idx on public.order_drafts (created_at desc);
create index if not exists bot_messages_conversation_idx on public.bot_messages (conversation_id, created_at);
create index if not exists bot_misses_token_key_idx on public.bot_misses (token_key);
create index if not exists bot_misses_last_seen_idx on public.bot_misses (last_seen_at desc);

drop trigger if exists bot_conversations_touch on public.bot_conversations;
create trigger bot_conversations_touch
  before update on public.bot_conversations
  for each row execute function public.touch_updated_at();

drop trigger if exists kb_entries_touch on public.kb_entries;
create trigger kb_entries_touch
  before update on public.kb_entries
  for each row execute function public.touch_updated_at();

/* ------------------------------------------------------------------ *
 * Row Level Security
 * ------------------------------------------------------------------ */

alter table public.inquiries enable row level security;
alter table public.order_drafts enable row level security;
alter table public.bot_conversations enable row level security;
alter table public.bot_messages enable row level security;
alter table public.bot_misses enable row level security;
alter table public.kb_entries enable row level security;
alter table public.newsletter_signups enable row level security;
alter table public.follow_up_requests enable row level security;

-- inquiries ---------------------------------------------------------
drop policy if exists inquiries_public_insert on public.inquiries;
create policy inquiries_public_insert on public.inquiries
  for insert to anon, authenticated
  with check (
    status = 'new'
    and staff_notes is null
    and char_length(btrim(name)) between 2 and 120
    and phone ~ '^\+?[0-9]{9,15}$'
  );

drop policy if exists inquiries_staff_insert on public.inquiries;
create policy inquiries_staff_insert on public.inquiries
  for insert to authenticated with check (public.is_staff());

drop policy if exists inquiries_staff_select on public.inquiries;
create policy inquiries_staff_select on public.inquiries
  for select to authenticated using (public.is_staff());

drop policy if exists inquiries_staff_update on public.inquiries;
create policy inquiries_staff_update on public.inquiries
  for update to authenticated using (public.is_staff()) with check (public.is_staff());

drop policy if exists inquiries_staff_delete on public.inquiries;
create policy inquiries_staff_delete on public.inquiries
  for delete to authenticated using (public.is_staff());

-- order drafts -------------------------------------------------------
drop policy if exists order_drafts_public_insert on public.order_drafts;
create policy order_drafts_public_insert on public.order_drafts
  for insert to anon, authenticated
  with check (
    status in ('draft', 'sent_whatsapp')
    and reference_code ~ '^(PN|BL)-[0-9]{2}-[0-9]{4}$'
    and subtotal >= 0
  );

drop policy if exists order_drafts_staff_insert on public.order_drafts;
create policy order_drafts_staff_insert on public.order_drafts
  for insert to authenticated with check (public.is_staff());

drop policy if exists order_drafts_staff_select on public.order_drafts;
create policy order_drafts_staff_select on public.order_drafts
  for select to authenticated using (public.is_staff());

drop policy if exists order_drafts_staff_update on public.order_drafts;
create policy order_drafts_staff_update on public.order_drafts
  for update to authenticated using (public.is_staff()) with check (public.is_staff());

drop policy if exists order_drafts_staff_delete on public.order_drafts;
create policy order_drafts_staff_delete on public.order_drafts
  for delete to authenticated using (public.is_staff());

-- bot conversations --------------------------------------------------
drop policy if exists bot_conversations_public_insert on public.bot_conversations;
create policy bot_conversations_public_insert on public.bot_conversations
  for insert to anon, authenticated
  with check (char_length(session_key) between 1 and 120);

drop policy if exists bot_conversations_staff_select on public.bot_conversations;
create policy bot_conversations_staff_select on public.bot_conversations
  for select to authenticated using (public.is_staff());

drop policy if exists bot_conversations_staff_update on public.bot_conversations;
create policy bot_conversations_staff_update on public.bot_conversations
  for update to authenticated using (public.is_staff()) with check (public.is_staff());

drop policy if exists bot_conversations_staff_delete on public.bot_conversations;
create policy bot_conversations_staff_delete on public.bot_conversations
  for delete to authenticated using (public.is_staff());

-- bot messages -------------------------------------------------------
drop policy if exists bot_messages_public_insert on public.bot_messages;
create policy bot_messages_public_insert on public.bot_messages
  for insert to anon, authenticated
  with check (sender in ('user', 'bot', 'system'));

drop policy if exists bot_messages_staff_select on public.bot_messages;
create policy bot_messages_staff_select on public.bot_messages
  for select to authenticated using (public.is_staff());

drop policy if exists bot_messages_staff_delete on public.bot_messages;
create policy bot_messages_staff_delete on public.bot_messages
  for delete to authenticated using (public.is_staff());

-- bot misses ---------------------------------------------------------
drop policy if exists bot_misses_public_insert on public.bot_misses;
create policy bot_misses_public_insert on public.bot_misses
  for insert to anon, authenticated
  with check (resolved = false);

drop policy if exists bot_misses_staff_select on public.bot_misses;
create policy bot_misses_staff_select on public.bot_misses
  for select to authenticated using (public.is_staff());

drop policy if exists bot_misses_staff_update on public.bot_misses;
create policy bot_misses_staff_update on public.bot_misses
  for update to authenticated using (public.is_staff()) with check (public.is_staff());

drop policy if exists bot_misses_staff_delete on public.bot_misses;
create policy bot_misses_staff_delete on public.bot_misses
  for delete to authenticated using (public.is_staff());

-- knowledge base -----------------------------------------------------
-- Active answers are public so the concierge can retrieve them; the desk sees
-- inactive drafts as well.
drop policy if exists kb_entries_public_read on public.kb_entries;
create policy kb_entries_public_read on public.kb_entries
  for select to anon, authenticated using (active or public.is_staff());

drop policy if exists kb_entries_staff_insert on public.kb_entries;
create policy kb_entries_staff_insert on public.kb_entries
  for insert to authenticated with check (public.is_staff());

drop policy if exists kb_entries_staff_update on public.kb_entries;
create policy kb_entries_staff_update on public.kb_entries
  for update to authenticated using (public.is_staff()) with check (public.is_staff());

drop policy if exists kb_entries_staff_delete on public.kb_entries;
create policy kb_entries_staff_delete on public.kb_entries
  for delete to authenticated using (public.is_staff());

-- newsletter ---------------------------------------------------------
drop policy if exists newsletter_public_insert on public.newsletter_signups;
create policy newsletter_public_insert on public.newsletter_signups
  for insert to anon, authenticated
  with check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$');

drop policy if exists newsletter_staff_select on public.newsletter_signups;
create policy newsletter_staff_select on public.newsletter_signups
  for select to authenticated using (public.is_staff());

drop policy if exists newsletter_staff_delete on public.newsletter_signups;
create policy newsletter_staff_delete on public.newsletter_signups
  for delete to authenticated using (public.is_staff());

-- follow-ups ---------------------------------------------------------
drop policy if exists follow_up_public_insert on public.follow_up_requests;
create policy follow_up_public_insert on public.follow_up_requests
  for insert to anon, authenticated
  with check (consent = true and channel in ('whatsapp', 'call'));

drop policy if exists follow_up_staff_select on public.follow_up_requests;
create policy follow_up_staff_select on public.follow_up_requests
  for select to authenticated using (public.is_staff());

drop policy if exists follow_up_staff_delete on public.follow_up_requests;
create policy follow_up_staff_delete on public.follow_up_requests
  for delete to authenticated using (public.is_staff());

commit;
