-- PawNest inquiry identity, reference numbering and staff-only update boundary.
-- Safe to re-run: no existing inquiry rows are deleted or rewritten except for
-- filling the new reference_code column where it is currently NULL.

begin;

alter table public.inquiries
  add column if not exists reference_code text;

-- Keep the counter outside exposed schemas. The narrow SECURITY DEFINER trigger
-- function below is the only code path that can mutate this table.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.inquiry_reference_counters (
  year_suffix smallint primary key check (year_suffix between 0 and 99),
  last_value integer not null check (last_value between 0 and 9999)
);

revoke all on private.inquiry_reference_counters from public, anon, authenticated;

-- Backfill historical inquiries deterministically by their original creation
-- order. This does not change inquiry IDs, customer details, notes or statuses.
with ranked as (
  select
    id,
    (extract(year from created_at)::integer % 100)::smallint as year_suffix,
    row_number() over (
      partition by extract(year from created_at)::integer
      order by created_at, id
    )::integer as sequence_number
  from public.inquiries
  where reference_code is null
)
update public.inquiries as inquiry
set reference_code = 'PN-'
  || lpad(ranked.year_suffix::text, 2, '0')
  || '-'
  || lpad(ranked.sequence_number::text, 4, '0')
from ranked
where inquiry.id = ranked.id;

-- Refuse to install an ambiguous numbering scheme rather than silently
-- truncating a year with more than 9,999 inquiries.
do $$
begin
  if exists (
    select 1
    from public.inquiries
    group by extract(year from created_at)::integer
    having count(*) > 9999
  ) then
    raise exception 'PawNest inquiry reference capacity exceeded for at least one year';
  end if;
end
$$;

insert into private.inquiry_reference_counters (year_suffix, last_value)
select
  (extract(year from created_at)::integer % 100)::smallint,
  max(substring(reference_code from '[0-9]{4}$')::integer)
from public.inquiries
where reference_code ~ '^PN-[0-9]{2}-[0-9]{4}$'
group by extract(year from created_at)::integer
on conflict (year_suffix) do update
set last_value = greatest(
  private.inquiry_reference_counters.last_value,
  excluded.last_value
);

alter table public.inquiries
  alter column reference_code set not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'inquiries_reference_code_format_check'
      and conrelid = 'public.inquiries'::regclass
  ) then
    alter table public.inquiries
      add constraint inquiries_reference_code_format_check
      check (reference_code ~ '^PN-[0-9]{2}-[0-9]{4}$');
  end if;
end
$$;

create unique index if not exists inquiries_reference_code_uidx
  on public.inquiries (reference_code);

create or replace function private.assign_inquiry_reference_code()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  current_year smallint := (extract(year from now())::integer % 100)::smallint;
  next_number integer;
begin
  if tg_op = 'INSERT' then
    insert into private.inquiry_reference_counters (year_suffix, last_value)
    values (current_year, 1)
    on conflict (year_suffix) do update
      set last_value = private.inquiry_reference_counters.last_value + 1
    returning last_value into next_number;

    if next_number > 9999 then
      raise exception 'PawNest inquiry reference capacity exceeded for year %', current_year;
    end if;

    -- Always override client-supplied values: only the database issues codes.
    new.reference_code := 'PN-'
      || lpad(current_year::text, 2, '0')
      || '-'
      || lpad(next_number::text, 4, '0');
    return new;
  end if;

  if new.reference_code is distinct from old.reference_code then
    raise exception 'PawNest inquiry reference codes are immutable';
  end if;

  return new;
end;
$$;

revoke all on function private.assign_inquiry_reference_code() from public, anon, authenticated;

drop trigger if exists inquiries_assign_reference_code on public.inquiries;
create trigger inquiries_assign_reference_code
before insert or update of reference_code on public.inquiries
for each row execute function private.assign_inquiry_reference_code();

-- Preserve the existing staff claim model, including both USING and WITH CHECK.
drop policy if exists inquiries_staff_update on public.inquiries;
create policy inquiries_staff_update on public.inquiries
  for update to authenticated
  using (public.is_staff())
  with check (public.is_staff());

-- Public visitors may create inquiries, but never update them. Staff may update
-- only workflow status and private notes; the reference code is immutable.
revoke update on public.inquiries from anon, authenticated;
revoke update (id, created_at, reference_code, name, phone, email, city, topic, item_ref, preferred_date, message, status, staff_notes, source_page)
  on public.inquiries from anon, authenticated;
grant update (status, staff_notes) on public.inquiries to authenticated;

comment on column public.inquiries.reference_code is
  'Database-generated immutable inquiry reference in PN-YY-NNNN format.';

commit;
