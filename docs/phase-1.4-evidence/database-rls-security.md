# Phase 1.4 — Database and RLS Security Verification

Date: 2026-12-16
Scope: full Supabase staging verification requested; **not executed** because no dedicated staging project is available. No production database or API was contacted.

## Result

**BLOCKED.** No real Supabase PostgREST/RLS/Auth/Storage API test ran in Phase 1.4. Earlier Phase 1.2/1.3 disposable PostgreSQL stub results are historical and do not count as full Supabase staging.

## Test matrix

| ID | Test description | Expected result | Actual result | Status | Evidence / log reference |
| --- | --- | --- | --- | --- | --- |
| DB-01 | Expected tables exist in staging | All tables from 14 migrations exist | Not executed — no staging project | BLOCKED | `environment-audit.md` §5 |
| DB-02 | RLS enabled on all required tables | 100% expected tables have RLS | Not executed | BLOCKED | — |
| DB-03 | Anonymous SELECT on private tables (`order_drafts`, `inquiries`, `follow_up_requests`, stock ledger, allocations, lines) | Zero rows or permission denied | Not executed | BLOCKED | — |
| DB-04 | Anonymous INSERT/UPDATE/DELETE on catalog tables | Denied by privileges/RLS | Not executed | BLOCKED | — |
| DB-05 | Anonymous privileged write on order/inquiry/follow-up with staff fields | Denied by RLS | Not executed | BLOCKED | — |
| DB-06 | Admin catalog CRUD via real JWT/PostgREST | Allowed as designed | Not executed | BLOCKED | — |
| DB-07 | Staff catalog write restrictions via real JWT/PostgREST | Denied | Not executed | BLOCKED | — |
| DB-08 | Staff order desk read/update via real JWT/PostgREST | Allowed; private inquiries/follow-ups denied | Not executed | BLOCKED | — |
| DB-09 | Staff admin-only operations | Denied | Not executed | BLOCKED | — |
| DB-10 | Customer does not require authentication | Anon guest submission works with RLS | Not executed | BLOCKED | — |
| DB-11 | Private records not readable by unauthorized/no-role user | Zero rows | Not executed | BLOCKED | — |
| DB-12 | SECURITY DEFINER functions have pinned `search_path` | All public SECURITY DEFINER functions safe | Static migration scan historical; real catalog not queried | BLOCKED | `docs/phase-1.2-evidence/rls-security-tests.log` (stub only) |
| DB-13 | RPC execute permissions restricted | Internal RPCs denied to anon/authenticated; intended RPCs allowed | Not executed against Supabase | BLOCKED | — |
| DB-14 | Storage policies prevent unauthorized access | Real Storage API denied/allowed correctly | Not executed | BLOCKED | — |
| DB-15 | No accidental public exposure of private data | No anonymous leak in HTTP probes | Not executed | BLOCKED | — |
| DB-16 | Negative/positive paired checks | Separate evidence for denied and allowed operations | Not executed | BLOCKED | — |

## What remains unproven

- Real PostgREST schema cache and role switching.
- Real GoTrue JWT claims with `app_metadata.role`.
- Real Supabase table grants after CLI migration apply.
- Real Storage API policies and public URL behavior.
- Real network/HTTP behavior from the PawNest frontend.

To unblock, provide a dedicated non-production Supabase Staging project and staging-only credentials as listed in `environment-audit.md` §6. Do not use the production `PawNest` project.
