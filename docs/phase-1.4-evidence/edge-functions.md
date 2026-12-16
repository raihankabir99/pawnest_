# Phase 1.4 — Edge Functions Real Runtime Audit

Date: 2026-12-16
Scope: real deployed staging Edge Runtime tests requested; **not executed** because no dedicated staging project/functions exist. No function was deployed to production or staging. No marketing emails were sent.

## Overall results

| Area | Result | Evidence |
| --- | --- | --- |
| Local Deno type/syntax check for all 3 functions | PASS — exit 0 | `edge-function-check.log` |
| Local handler tests with mocked Auth/validation branches | PASS — 24 checks, `TOTAL_FAILURES=0`; **NOT real Edge Runtime** | `edge-function-local-tests.log`; `test-results.log` §B |
| Real deployed staging runtime (`staff-admin`, `newsletter-send`) | BLOCKED — no staging project, secrets or deployment | `environment-audit.md` §5 |
| `paw-nest-intake` | NOT APPLICABLE — dormant, must remain undeployed; not tested/deployed | Phase 1.2/1.3 evidence |
| Source audit known risks | FAIL — unresolved findings below | this file; Phase 1.2 `edge-function-audit.md` |

## Test matrix

| ID | Function / test | Expected result | Actual result | Status | Evidence / log reference |
| --- | --- | --- | --- | --- | --- |
| EDGE-01 | Deno check all 3 functions | No type/syntax diagnostics | Exit 0 | PASS | `edge-function-check.log` |
| EDGE-02 | Local handler auth/method/validation tests (mock) | All expected 400/401/403/405 branches; no network on validation failure | 24 checks pass, 0 failures | PASS (local mock) | `edge-function-local-tests.log` |
| EDGE-03 | Real staging deployment identity/inventory | `staff-admin` and `newsletter-send` deployed on staging; `paw-nest-intake` absent | Not executed — no staging project | BLOCKED | `environment-audit.md` §5 |
| EDGE-04 | `staff-admin` real auth/role check | Missing/invalid token 401; staff 403; admin succeeds | Not executed in real runtime; source/local mock pass | BLOCKED | — |
| EDGE-05 | `staff-admin` pagination beyond 200 users | Last-owner protection and list work across all Auth pages | Source uses first 200 users only; risk confirmed by code; real >200 user test not run | FAIL (static risk) / BLOCKED (runtime) | Phase 1.2 audit; `supabase/functions/staff-admin/index.ts` |
| EDGE-06 | `staff-admin` boolean validation for `setActive` | Missing/non-boolean `active` rejected (400) | Source treats only literal `true` as true; omitted/mistyped value can deactivate | FAIL (static risk) | `supabase/functions/staff-admin/index.ts` |
| EDGE-07 | `staff-admin` last-owner self-deactivation protection | Self and last active owner cannot be deactivated/demoted | Source has protections for fetched users; runtime not tested | BLOCKED (runtime) / partial PASS (source) | Phase 1.2 audit |
| EDGE-08 | `staff-admin` user creation/role assignment validation | Invalid email/password/role rejected; valid disposable user created | Local validation branches pass; real createUser not tested | BLOCKED | `edge-function-local-tests.log` |
| EDGE-09 | `staff-admin` authorization separation and error handling | Admin-only enforced server-side; safe JSON errors | Source/local mock pass; real errors not tested | BLOCKED | Phase 1.2 audit |
| EDGE-10 | `newsletter-send` real auth/authorization | Admin only; staff/anon denied; missing token 401 | Local mock branches pass; real JWT not tested | BLOCKED | `edge-function-local-tests.log` |
| EDGE-11 | `newsletter-send` concurrent campaign claims | Two concurrent calls cannot both send | Source reads status then updates unconditionally; race exists (high risk) | FAIL (static risk) | Phase 1.2 audit §4 H-1 |
| EDGE-12 | `newsletter-send` duplicate email sends / partial retry | Re-running partial/failed campaign does not resend to already-sent recipients | Source re-sends full active audience; no per-recipient idempotency | FAIL (static risk) | Phase 1.2 audit §4 M-2 |
| EDGE-13 | `newsletter-send` subscriber pagination / 1000 limit | All active subscribers handled or explicit safe cutoff | Source caps `.limit(1000)` without pagination | FAIL (static risk) | Phase 1.2 audit §4 M-1 |
| EDGE-14 | `newsletter-send` rate limiting and provider config/secrets | Provider secrets env-only; safe provider-missing refusal; no secret leak | Source/local validation pass provider config refusal & env-only; no rate limit observed | PARTIAL PASS (static) / FAIL (no rate limit) / BLOCKED (runtime) | Phase 1.2 audit |
| EDGE-15 | `newsletter-send` safe test email sink | No real marketing emails during tests | No emails sent; runtime not tested | PASS (safety) / BLOCKED (runtime) | this file |
| EDGE-16 | `paw-nest-intake` deployment/connection | Must remain dormant; not deployed/reconnected | Kept undeployed; no client references | NOT APPLICABLE | Phase 1.3 `stock-sync-audit.md` |
| EDGE-17 | `paw-nest-intake` legacy compatibility if deployed | Safe auth/order contract/idempotency | Legacy unauthenticated service-role function is incompatible; do not deploy | FAIL if deployed / NOT APPLICABLE for current staging | Phase 1.2 audit §5 |

## Findings summary

- `staff-admin`: 200-user pagination cap can undermine last-owner protection at scale; missing explicit boolean validation for `setActive`; otherwise strong auth/admin checks and input validation.
- `newsletter-send`: **high-risk non-atomic campaign claim** allows concurrent duplicate sends; partial/failed reruns can duplicate sends; 1000-subscriber cap; no explicit rate limiting. These remain open and must be fixed/reviewed before campaigns.
- `paw-nest-intake`: remains dormant/obsolete; do not deploy or reconnect.

## Prerequisite

Dedicated staging project with Edge Functions deployed only there, staging-only secrets, a safe email sink (or provider test mode), disposable staging users, and explicit permission to deploy/test staging functions. No production deployment or real marketing emails.
