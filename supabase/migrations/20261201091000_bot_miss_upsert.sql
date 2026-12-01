-- Unanswered questions, aggregated at the source.
--
-- The storefront aggregates misses locally, but the shared table used a plain
-- insert, so the same question asked on three kiosks produced three rows with
-- `ask_count = 1`. This function folds a repeat onto the existing row instead.
--
-- It is SECURITY DEFINER because the anon role is insert-only by design: a
-- visitor must never be able to read the log, and must never be able to resolve
-- or edit someone's question. The function can only increment a counter.

-- Fold any duplicates written before this migration, keeping the newest row.
delete from public.bot_misses older
using public.bot_misses newer
where older.token_key = newer.token_key
  and older.last_seen_at < newer.last_seen_at;

create unique index if not exists bot_misses_token_key_unique
  on public.bot_misses (token_key);

create or replace function public.record_bot_miss(
  p_token_key text,
  p_query text,
  p_page_path text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_token_key is null or char_length(btrim(p_token_key)) = 0 then
    raise exception 'token_key is required';
  end if;

  insert into public.bot_misses as miss (token_key, query, page_path, ask_count, last_seen_at)
  values (
    left(btrim(p_token_key), 160),
    left(coalesce(nullif(btrim(p_query), ''), p_token_key), 500),
    left(nullif(btrim(coalesce(p_page_path, '')), ''), 200),
    1,
    now()
  )
  on conflict (token_key) do update
    set ask_count = miss.ask_count + 1,
        last_seen_at = now(),
        query = excluded.query,
        page_path = coalesce(excluded.page_path, miss.page_path),
        resolved = false;
end;
$$;

revoke all on function public.record_bot_miss(text, text, text) from public;
grant execute on function public.record_bot_miss(text, text, text) to anon, authenticated;

comment on function public.record_bot_miss(text, text, text) is
  'Increments the grouped unanswered-question counter. Write-only for visitors: no read, no resolve.';
