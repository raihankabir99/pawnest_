-- PawNest Veterinary Directory Security & Verification Hardening
-- Target project: ltzxgqtougmuvukqrtuz ONLY.
-- Additive, non-destructive migration: preserves all existing tables and vet_clinics rows.
-- DO NOT drop or recreate vet_clinics.

begin;

/* ------------------------------------------------------------------ *
 * 1. Additive schema columns on public.vet_clinics
 * ------------------------------------------------------------------ */
alter table public.vet_clinics
  add column if not exists area text
    check (area is null or char_length(btrim(area)) <= 120),
  add column if not exists specialties_json jsonb not null default '[]'::jsonb
    check (jsonb_typeof(specialties_json) = 'array'),
  add column if not exists verification_status text not null default 'pending'
    check (verification_status in ('pending', 'under_review', 'verified', 'rejected', 'expired', 'suspended')),
  add column if not exists identity_source text
    check (identity_source is null or char_length(identity_source) <= 300),
  add column if not exists address_source text
    check (address_source is null or char_length(address_source) <= 300),
  add column if not exists contact_source text
    check (contact_source is null or char_length(contact_source) <= 300),
  add column if not exists specialty_source text
    check (specialty_source is null or char_length(specialty_source) <= 300),
  add column if not exists evidence_reference text
    check (evidence_reference is null or char_length(evidence_reference) <= 500),
  add column if not exists verified_by_label text
    check (verified_by_label is null or char_length(verified_by_label) <= 160),
  add column if not exists review_due_at timestamptz,
  add column if not exists status_reason text
    check (status_reason is null or char_length(status_reason) <= 600);

/* ------------------------------------------------------------------ *
 * 2. Safe backfill for pre-existing rows (no deletion, no auto-publish)
 * ------------------------------------------------------------------ */
update public.vet_clinics
set
  verification_status = case
    when verified = true then 'verified'
    else 'pending'
  end,
  active = case
    when verified = true then active
    else false
  end
where verification_status is distinct from (
  case when verified = true then 'verified' else 'pending' end
)
or (verified = false and active = true);

do $$
begin
  if exists (
    select 1
    from pg_constraint
    where conname = 'vet_clinics_verified_state_check'
      and conrelid = 'public.vet_clinics'::regclass
  ) then
    alter table public.vet_clinics drop constraint vet_clinics_verified_state_check;
  end if;

  alter table public.vet_clinics
    add constraint vet_clinics_verified_state_check
    check (
      verified = (verification_status = 'verified')
      and (active = false or verification_status = 'verified')
    );
end $$;

create index if not exists vet_clinics_public_directory_idx
  on public.vet_clinics (active, verified, verification_status, city, area, name);

/* ------------------------------------------------------------------ *
 * 3. Server-side verification & evidence enforcement trigger
 * ------------------------------------------------------------------ */
create or replace function public.enforce_vet_clinic_verification()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Defense-in-depth beyond RLS policies: only authorized staff or service_role may mutate.
  if current_user not in ('postgres', 'supabase_admin')
     and coalesce(auth.role(), '') <> 'service_role'
     and not public.is_staff() then
    raise exception 'Authorized staff role required to modify veterinary clinics';
  end if;

  if new.verification_status = 'verified' then
    if char_length(btrim(coalesce(new.identity_source, ''))) < 3
       or char_length(btrim(coalesce(new.address_source, ''))) < 3
       or char_length(btrim(coalesce(new.contact_source, ''))) < 3
       or char_length(btrim(coalesce(new.specialty_source, ''))) < 3
       or char_length(btrim(coalesce(new.evidence_reference, ''))) < 3
       or new.review_due_at is null
       or jsonb_array_length(coalesce(new.specialties_json, '[]'::jsonb)) < 1 then
      raise exception 'Verification requires complete evidence sources, evidence reference, specialties, and review due date';
    end if;

    if new.evidence_reference ~* '^\s*(javascript|data|vbscript):' then
      raise exception 'Invalid evidence reference URL scheme';
    end if;

    new.verified := true;
    new.verified_at := coalesce(new.verified_at, now());
    if auth.uid() is not null then
      new.verified_by := coalesce(new.verified_by, auth.uid());
    end if;
  elsif new.verification_status in ('rejected', 'suspended') then
    if char_length(btrim(coalesce(new.status_reason, ''))) < 5 then
      raise exception 'Rejection or suspension requires a clear reason';
    end if;
    new.verified := false;
    new.active := false;
  else
    -- pending, under_review, expired are strictly non-verified and unpublished.
    new.verified := false;
    new.active := false;
    if new.verification_status = 'pending' and tg_op = 'INSERT' then
      new.verified_at := null;
      new.verified_by := null;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists vet_clinics_enforce_verification on public.vet_clinics;
create trigger vet_clinics_enforce_verification
  before insert or update on public.vet_clinics
  for each row execute function public.enforce_vet_clinic_verification();

/* ------------------------------------------------------------------ *
 * 4. Hardened Row Level Security policies
 * ------------------------------------------------------------------ */
alter table public.vet_clinics enable row level security;

drop policy if exists vet_clinics_public_select on public.vet_clinics;
create policy vet_clinics_public_select on public.vet_clinics
  for select
  to anon, authenticated
  using (
    (
      active = true
      and verified = true
      and verification_status = 'verified'
      and (review_due_at is null or review_due_at > now())
    )
    or public.is_staff()
  );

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
