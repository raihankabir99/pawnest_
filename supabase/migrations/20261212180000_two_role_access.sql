-- PawNest two-role access model.
--
-- Before this migration every policy called `is_staff()`, which accepts both
-- `admin` and `staff` — so the shop team could delete orders, rewrite the
-- storefront, edit the knowledge base and read every enquiry. The owner needs a
-- real second level.
--
-- After this migration:
--   * `admin` (the owner) keeps full control;
--   * `staff` (the shop team) reaches the order desk: read orders, insert and
--     update orders, record in-store payment, but never delete anything and
--     never touch store-wide settings, catalog, clinics, AI knowledge or
--     customer enquiries;
--   * RLS enforces every one of those rules on the server.
--
-- Roles stay where they already live: `auth.users.app_metadata.role`, which
-- only the service role can write. Nothing here creates a second auth system.

begin;

/* ------------------------------------------------------------------ *
 * 1. Role helpers
 * ------------------------------------------------------------------ */
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false);
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

/* `is_staff()` keeps its meaning: any desk member, admin or staff. */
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

/* ------------------------------------------------------------------ *
 * 1b. Safety gate: one owner account must already exist
 *
 * After this migration every settings, catalog and enquiry policy asks for
 * `admin`. If no account carries that role yet, the shop locks itself out of
 * its own data. Fail here, before any policy changes, instead.
 *
 * Run this first, with the real owner email:
 *   update auth.users
 *   set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb)
 *     || '{"role":"admin"}'::jsonb
 *   where email = 'owner@example.com';
 * ------------------------------------------------------------------ */
do $$
begin
  if not exists (
    select 1 from auth.users where raw_app_meta_data ->> 'role' = 'admin'
  ) then
    raise exception 'No owner account: set app_metadata.role = admin on the owner login, then run this migration again.';
  end if;
end $$;

/* ------------------------------------------------------------------ *
 * 2. Order desk — staff keep the daily workflow, lose deletion
 * ------------------------------------------------------------------ */
drop policy if exists order_drafts_staff_select on public.order_drafts;
create policy order_drafts_staff_select on public.order_drafts
  for select to authenticated using (public.is_staff());

drop policy if exists order_drafts_staff_insert on public.order_drafts;
create policy order_drafts_staff_insert on public.order_drafts
  for insert to authenticated with check (public.is_staff());

drop policy if exists order_drafts_staff_update on public.order_drafts;
create policy order_drafts_staff_update on public.order_drafts
  for update to authenticated
  using (public.is_staff())
  with check (public.is_staff());

drop policy if exists order_drafts_staff_delete on public.order_drafts;
drop policy if exists order_drafts_admin_delete on public.order_drafts;
create policy order_drafts_admin_delete on public.order_drafts
  for delete to authenticated using (public.is_admin());

/* ------------------------------------------------------------------ *
 * 3. Customer enquiries, sign-ups and follow-ups — owner only
 * ------------------------------------------------------------------ */
drop policy if exists inquiries_staff_insert on public.inquiries;
create policy inquiries_admin_insert on public.inquiries
  for insert to authenticated with check (public.is_admin());

drop policy if exists inquiries_staff_select on public.inquiries;
create policy inquiries_admin_select on public.inquiries
  for select to authenticated using (public.is_admin());

drop policy if exists inquiries_staff_update on public.inquiries;
create policy inquiries_admin_update on public.inquiries
  for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists inquiries_staff_delete on public.inquiries;
create policy inquiries_admin_delete on public.inquiries
  for delete to authenticated using (public.is_admin());

drop policy if exists newsletter_staff_select on public.newsletter_signups;
create policy newsletter_admin_select on public.newsletter_signups
  for select to authenticated using (public.is_admin());

drop policy if exists newsletter_staff_delete on public.newsletter_signups;
create policy newsletter_admin_delete on public.newsletter_signups
  for delete to authenticated using (public.is_admin());

drop policy if exists follow_up_staff_select on public.follow_up_requests;
create policy follow_up_admin_select on public.follow_up_requests
  for select to authenticated using (public.is_admin());

drop policy if exists follow_up_staff_delete on public.follow_up_requests;
create policy follow_up_admin_delete on public.follow_up_requests
  for delete to authenticated using (public.is_admin());

/* ------------------------------------------------------------------ *
 * 4. Store-wide configuration, catalog, clinics and AI settings
 *
 * Each of these tables already has staff policies from earlier migrations.
 * They are recreated here as owner-only, with the same table and action, so a
 * staff login cannot write them even with a crafted request.
 * ------------------------------------------------------------------ */
do $$
declare
  target text;
  policy_name text;
  tables text[] := array[
    'storefront_config',
    'mascot_config',
    'kb_entries',
    'vet_clinics',
    'product_reviews',
    'product_questions',
    'bot_conversations',
    'bot_messages',
    'bot_misses'
  ];
begin
  foreach target in array tables loop
    if to_regclass('public.' || target) is null then
      continue;
    end if;

    -- retire the old "any staff" write policies on this table
    foreach policy_name in array array['staff_select', 'staff_insert', 'staff_update', 'staff_delete'] loop
      execute format('drop policy if exists %I on public.%I', target || '_' || policy_name, target);
    end loop;

    -- select
    execute format('drop policy if exists %I on public.%I', target || '_admin_select', target);
    execute format(
      'create policy %I on public.%I for select to authenticated using (public.is_admin())',
      target || '_admin_select', target
    );

    -- update (bot_messages is append-only by design)
    if target <> 'bot_messages' then
      execute format('drop policy if exists %I on public.%I', target || '_admin_update', target);
      execute format(
        'create policy %I on public.%I for update to authenticated using (public.is_admin()) with check (public.is_admin())',
        target || '_admin_update', target
      );
    end if;

    -- insert for owner-created rows; the public insert paths are untouched
    execute format('drop policy if exists %I on public.%I', target || '_admin_write', target);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (public.is_admin())',
      target || '_admin_write', target
    );

    -- delete
    execute format('drop policy if exists %I on public.%I', target || '_admin_delete', target);
    execute format(
      'create policy %I on public.%I for delete to authenticated using (public.is_admin())',
      target || '_admin_delete', target
    );
  end loop;
end $$;

/* The visitor read policies above end with `or public.is_staff()`, which also
   let the shop team read unapproved reviews, unanswered questions and
   unverified clinics. Re-state them as owner-wide, with the same public
   visibility as before. */
drop policy if exists product_reviews_public_select on public.product_reviews;
create policy product_reviews_public_select on public.product_reviews
  for select to anon, authenticated
  using (status = 'approved' or public.is_admin());

drop policy if exists product_questions_public_select on public.product_questions;
create policy product_questions_public_select on public.product_questions
  for select to anon, authenticated
  using (status = 'published' or public.is_admin());

drop policy if exists vet_clinics_public_select on public.vet_clinics;
create policy vet_clinics_public_select on public.vet_clinics
  for select to anon, authenticated
  using (
    (
      active = true
      and verified = true
      and verification_status = 'verified'
      and (review_due_at is null or review_due_at > now())
    )
    or public.is_admin()
  );

/* The clinic trigger is a second gate behind RLS; it must ask for the same
   role as the policy, or it contradicts it. */
create or replace function public.enforce_vet_clinic_verification()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if current_user not in ('postgres', 'supabase_admin')
     and coalesce(auth.role(), '') <> 'service_role'
     and not public.is_admin() then
    raise exception 'Owner role required to modify veterinary clinics';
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

-- The knowledge base stays readable to visitors (active entries only); the old
-- policy name is kept, with the owner able to read the whole base.
drop policy if exists kb_entries_public_read on public.kb_entries;
create policy kb_entries_public_read on public.kb_entries
  for select to anon, authenticated
  using (active or public.is_admin());


/* ------------------------------------------------------------------ *
 * 4b. Self-check
 *
 * A missed policy name would silently leave a staff door open, so the
 * migration verifies itself and fails loudly instead. `bot_messages` keeps its
 * visitor insert path; the check only looks at write commands.
 * ------------------------------------------------------------------ */
do $$
declare
  offender record;
begin
  for offender in
    select tablename, policyname, cmd
    from pg_policies
    where schemaname = 'public'
      and tablename = any (array[
        'storefront_config', 'mascot_config', 'kb_entries', 'vet_clinics',
        'product_reviews', 'product_questions', 'bot_conversations',
        'bot_messages', 'bot_misses', 'inquiries', 'newsletter_signups',
        'follow_up_requests'
      ])
      and cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL')
      and (qual like '%is_staff%' or with_check like '%is_staff%')
  loop
    raise exception
      'Owner-only table % still has a desk-wide write policy (% on %)',
      offender.tablename, offender.policyname, offender.cmd;
  end loop;

  for offender in
    select tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and cmd = 'DELETE'
      and qual like '%is_staff%'
  loop
    raise exception
      'Table % still lets any desk member delete rows (policy %)',
      offender.tablename, offender.policyname;
  end loop;
end $$;

/* ------------------------------------------------------------------ *
 * 5. Staff list the owner needs
 *
 * `auth.users` is not readable with the anon key. The owner reads the roster
 * through the `staff-admin` Edge Function. That function verifies the caller's
 * token with the auth server and refuses anything that is not `admin`; it never
 * trusts a value sent by the browser.
 * ------------------------------------------------------------------ */

commit;
