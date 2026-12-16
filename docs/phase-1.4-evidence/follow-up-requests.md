# Phase 1.4 — Follow-up Request Verification

Date: 2026-12-16
Scope: real Supabase staging tests requested; **not executed** because no dedicated staging project exists. No production data or API was contacted.

## Result

**BLOCKED.** No follow-up was inserted into a real Supabase staging database. Unit tests and prior Phase 1.3 disposable PostgreSQL stub tests pass but do not replace real PostgREST/RLS/Auth verification.

## Test matrix

| ID | Test description | Expected result | Actual result | Status | Evidence / log reference |
| --- | --- | --- | --- | --- | --- |
| FU-01 | Guest follow-up submission via actual frontend | Anon INSERT accepted with consent=true | Not executed — no staging project/config | BLOCKED | `environment-audit.md` §5 |
| FU-02 | Valid database UUID | `follow_up_requests.id` is valid UUID from `databaseId` | Not executed in staging; unit/static and Phase 1.3 stub passed | BLOCKED | `test-results.log` §A; Phase 1.3 stub log |
| FU-03 | Legacy `follow-*` compatibility | Existing local record readable; UUID persisted once on retry | Not executed in staging; unit tests passed | BLOCKED | `test-results.log` §A |
| FU-04 | Stable UUID during retry | Same UUID reused; no duplicate insert | Not executed in real staging; unit/stub passed | BLOCKED | Phase 1.3 stub log |
| FU-05 | Same reference and phone dedupe | Repeated request reuses existing record | Not executed in staging; pure unit dedupe test passed | BLOCKED | `test-results.log` §A |
| FU-06 | Different reference handled separately | Different reference creates its own follow-up | Not executed in staging; unit logic implies pass | BLOCKED | — |
| FU-07 | Invalid phone/reference handling | Invalid phone rejected; missing/invalid UUID refused safely | Not executed in staging; local validation/static checks only | BLOCKED | — |
| FU-08 | Admin read permission | Real admin JWT/PostgREST can read follow-ups | Not executed | BLOCKED | — |
| FU-09 | Staff read permission | Staff cannot read follow-ups (owner-only RLS) | Not executed against real PostgREST | BLOCKED | — |
| FU-10 | Unauthorized read denial | Anon/no-role cannot read follow-ups | Not executed against real PostgREST | BLOCKED | — |
| FU-11 | Follow-up and inquiry remain separate workflows | Separate tables/payloads/UI behavior | Static/source check passes; staging E2E not run | PASS (static) / BLOCKED (E2E) | `test-results.log` §A |
| FU-12 | Follow-up UI preserved | Consent box and follow-up list unchanged | No Phase 1.4 UI change; browser not run | BLOCKED | — |

## Not executed

- Real browser checkout with follow-up consent ticked.
- Real admin desk reading follow-up records.
- Real PostgREST RLS allowed/denied probes.

## Prerequisite

Dedicated PawNest Staging project and staging frontend configuration. Do not use production project or real customer phone numbers; use synthetic test data only.
