-- PawNest — Veterinary Clinics directory removal (DRAFT)
--
-- STATUS: NOT APPLIED. This file lives outside supabase/migrations on purpose,
-- so a normal `supabase db push` never runs it. Apply only after explicit
-- owner approval, and only after a verified backup of public.vet_clinics.
--
-- Impact summary:
--   * Drops public.vet_clinics, its indexes, its 4 RLS policies, its updated_at
--     trigger, and the verification trigger + function.
--   * Permanently deletes every clinic row, including pending and rejected
--     submissions. Export them first if they must be kept.
--   * No other table has a foreign key to public.vet_clinics.
--   * No other function, RPC, Edge Function, bucket or policy reads the table.
--     The owner-only policy loop and the self-check in
--     20261212180000_two_role_access.sql skip tables that no longer exist, so
--     a fresh replay still succeeds after this file.
--   * Showroom/store locations, Care Journal, orders, reviews and Q&A are not
--     touched.
--
-- Safety: this script does not disable RLS and does not modify any other
-- table, policy, function or storage bucket.

begin;

-- 1. Second-gate verification trigger and its function (clinic-only).
drop trigger if exists vet_clinics_enforce_verification on public.vet_clinics;
drop trigger if exists vet_clinics_touch on public.vet_clinics;
drop function if exists public.enforce_vet_clinic_verification();

-- 2. The directory table. Policies and indexes belong to it and go with it.
drop table if exists public.vet_clinics;

commit;

-- Rollback is not possible once committed: recreate the table from
-- 20261207140000_storefront_features.sql and the hardening migration
-- 20261208050000_vet_clinics_verification_hardening.sql, then restore the
-- exported rows.
