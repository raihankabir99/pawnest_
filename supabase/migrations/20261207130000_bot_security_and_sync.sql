-- PawNest BirdBot security & sync hardening
--
-- Additive, non-destructive migration:
--   1. Restricts public `bot_messages` inserts to `sender = 'user'` for an
--      existing conversation, while staff keep full insert access.
--   2. Adds `append_bot_message` RPC so bot replies are written through a
--      conversation-ownership-verified function and deduplicated on retries.
--   3. Adds `flag_bot_handoff` RPC so anonymous visitors can update `needs_human`
--      and `summary` only on the exact `(id, session_key)` conversation they own,
--      without granting a public UPDATE policy on `bot_conversations`.
--   4. Adds non-destructive lookup indexes and `touch_updated_at` on `mascot_config`.

begin;

-- Ensure `mascot_config.updated_at` stays current on any update (including home requests).
drop trigger if exists mascot_config_touch on public.mascot_config;
create trigger mascot_config_touch
  before update on public.mascot_config
  for each row execute function public.touch_updated_at();

-- Non-destructive performance indexes for active KB reads, unresolved misses, and message dedup.
create index if not exists kb_entries_active_sort_idx
  on public.kb_entries (active, sort_order);

create index if not exists bot_misses_unresolved_last_seen_idx
  on public.bot_misses (resolved, last_seen_at desc);

create index if not exists bot_messages_meta_id_idx
  on public.bot_messages (conversation_id, ((meta_json ->> 'id')));

-- Tighten `bot_messages` public insert policy: anonymous/non-staff clients may
-- only insert legitimate `'user'` messages belonging to an existing conversation.
drop policy if exists bot_messages_public_insert on public.bot_messages;
create policy bot_messages_public_insert on public.bot_messages
  for insert
  to anon, authenticated
  with check (
    sender = 'user'
    and char_length(btrim(text)) between 1 and 4000
    and exists (
      select 1
      from public.bot_conversations c
      where c.id = conversation_id
    )
  );

drop policy if exists bot_messages_staff_insert on public.bot_messages;
create policy bot_messages_staff_insert on public.bot_messages
  for insert
  to authenticated
  with check (public.is_staff());

-- Narrowly-scoped RPC: allow a visitor session to flag human handoff on its
-- own conversation (`id` + matching `session_key`), never on unrelated rows.
create or replace function public.flag_bot_handoff(
  p_conversation_id uuid,
  p_session_key text,
  p_summary text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session text := btrim(coalesce(p_session_key, ''));
  v_summary text := nullif(left(btrim(coalesce(p_summary, '')), 500), '');
begin
  if p_conversation_id is null or char_length(v_session) = 0 then
    raise exception 'conversation_id and session_key are required';
  end if;

  update public.bot_conversations
  set needs_human = true,
      summary = coalesce(v_summary, summary),
      updated_at = now()
  where id = p_conversation_id
    and session_key = v_session;

  if not found then
    raise exception 'Conversation ownership verification failed';
  end if;
end;
$$;

revoke all on function public.flag_bot_handoff(uuid, text, text) from public;
grant execute on function public.flag_bot_handoff(uuid, text, text) to anon, authenticated;

comment on function public.flag_bot_handoff(uuid, text, text) is
  'Flags needs_human = true for a verified (conversation_id, session_key) pair without exposing UPDATE on bot_conversations.';

-- Narrowly-scoped RPC: writes a bot reply for a verified (conversation_id, session_key)
-- pair, forcing sender = ''bot'' and deduplicating retries by meta_json->>''id''.
create or replace function public.append_bot_message(
  p_conversation_id uuid,
  p_session_key text,
  p_text text,
  p_meta_json jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session text := btrim(coalesce(p_session_key, ''));
  v_text text := left(btrim(coalesce(p_text, '')), 4000);
  v_msg_id text := nullif(btrim(coalesce(p_meta_json ->> 'id', '')), '');
begin
  if p_conversation_id is null or char_length(v_session) = 0 then
    raise exception 'conversation_id and session_key are required';
  end if;

  if char_length(v_text) not between 1 and 4000 then
    raise exception 'Message text must be between 1 and 4000 characters';
  end if;

  if not exists (
    select 1
    from public.bot_conversations c
    where c.id = p_conversation_id
      and c.session_key = v_session
  ) then
    raise exception 'Conversation ownership verification failed';
  end if;

  if v_msg_id is not null and exists (
    select 1
    from public.bot_messages m
    where m.conversation_id = p_conversation_id
      and m.meta_json ->> 'id' = v_msg_id
  ) then
    return;
  end if;

  insert into public.bot_messages (conversation_id, sender, text, meta_json)
  values (
    p_conversation_id,
    'bot',
    v_text,
    coalesce(p_meta_json, '{}'::jsonb)
  );

  update public.bot_conversations
  set updated_at = now()
  where id = p_conversation_id
    and session_key = v_session;
end;
$$;

revoke all on function public.append_bot_message(uuid, text, text, jsonb) from public;
grant execute on function public.append_bot_message(uuid, text, text, jsonb) to anon, authenticated;

comment on function public.append_bot_message(uuid, text, text, jsonb) is
  'Appends a deduplicated bot reply after verifying (conversation_id, session_key) ownership.';

commit;
