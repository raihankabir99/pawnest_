# Phase 1.4 — Authentication and Admin/Staff Integration

Date: 2026-12-16
Scope: real Supabase Auth/PostgREST staging tests requested; **not executed** because no staging project/users exist. No production users were created, modified or queried.

## Result

**BLOCKED.** No disposable staging users could be created. Local Edge Function handler tests with mocked Auth are not a substitute for real GoTrue login/session tests.

## Test matrix

| ID | Test description | Expected result | Actual result | Status | Evidence / log reference |
| --- | --- | --- | --- | --- | --- |
| AUTH-01 | Admin login against staging Auth | Login succeeds for disposable staging admin | Not executed — no staging project | BLOCKED | `environment-audit.md` §5 |
| AUTH-02 | Staff login against staging Auth | Login succeeds for disposable staging staff | Not executed | BLOCKED | — |
| AUTH-03 | Invalid password handling | Rejected with safe error; no session | Not executed | BLOCKED | — |
| AUTH-04 | Session persistence | Session survives reload per client config | Not executed | BLOCKED | — |
| AUTH-05 | Session expiration / refresh | Expired token rejected; refresh handled safely | Not executed | BLOCKED | — |
| AUTH-06 | Logout | Session cleared; protected desk locks | Not executed | BLOCKED | — |
| AUTH-07 | Unauthorized access to admin desk/API | Denied; anonymous sees 0 protected rows | Not executed | BLOCKED | — |
| AUTH-08 | Admin-only permissions against staging | Admin succeeds on catalog/staff/private records | Not executed | BLOCKED | — |
| AUTH-09 | Staff restrictions against staging | Staff cannot perform admin-only operations | Not executed | BLOCKED | — |
| AUTH-10 | Last-owner/last-admin protection via deployed `staff-admin` | Last active owner cannot be deactivated/demoted | Not executed; source/local mock only | BLOCKED | `edge-functions.md` |
| AUTH-11 | User creation and role assignment via staging `staff-admin` | Disposable user created with explicit role; invalid input rejected | Not executed; no staging function | BLOCKED | — |
| AUTH-12 | No customer registration flow | Storefront exposes no customer signup/login | Static contract check passes; no browser E2E run | PASS (static) / BLOCKED (E2E) | `test-results.log` §A |
| AUTH-13 | Staff-admin boolean/input validation and pagination | Explicit boolean required; pagination beyond 200 tested | Source audit shows missing explicit boolean validation and 200-user cap; real function not invoked | FAIL (static finding) / BLOCKED (runtime) | `edge-functions.md`; Phase 1.2 audit |

## Local-only checks that passed

- `src/lib/adminAccess.test.mjs`: no passcode/local session bypass; admin route behind protected route; exactly two roles (`admin`, `staff`).
- Phase 1.2 local Edge handler tests with mocked Auth: missing token 401, staff token 403 for admin actions, validation branches (re-run in Phase 1.4; see `edge-function-local-tests.log`).
- These do not prove real Staging Auth or deployed function behavior.

## Prerequisite

Dedicated PawNest Staging Supabase project with Auth enabled, staging service-role key available only to server-side function secrets, and permission to create disposable staging users. Use synthetic test emails only.
