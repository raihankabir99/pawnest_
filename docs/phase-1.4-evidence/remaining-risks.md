# Phase 1.4 — Remaining Risks

Date: 2026-12-16
No production change or staging execution occurred. Risks below remain open.

## Critical / blocking risks

| ID | Risk | Severity | Status | Required action |
| --- | --- | --- | --- | --- |
| R-01 | No dedicated non-production Supabase Staging project exists; only active `PawNest` project is treated as Production | Critical (blocks Phase 1.4) | OPEN / BLOCKED | Create or designate a separate PawNest Staging project and provide staging-only credentials in project secrets. |
| R-02 | Real Supabase Auth, PostgREST, RLS HTTP, Storage API, Edge Runtime, schema cache and browser E2E are unverified | Critical (blocks production review) | OPEN / BLOCKED | Run all Phase 1.4 staging suites against the dedicated staging project or a Docker-capable local Supabase stack. |
| R-03 | Production prerequisites for Migration 2 are not satisfied in evidence: approved catalogue import, opening stock, active product state, valid `royalBundle.productIds` | Critical for production migration | OPEN | Owner-approved catalogue/stock/bundle setup and staging rehearsal before production window. |

## High / medium risks in existing code (not changed in Phase 1.4)

| ID | Risk | Severity | Status | Required action |
| --- | --- | --- | --- | --- |
| R-04 | `newsletter-send` campaign claim is non-atomic; concurrent calls can both send | High | OPEN (static source finding; runtime blocked) | Make claim atomic (conditional update/RPC with row lock and status check) and test concurrency on staging. |
| R-05 | `newsletter-send` partial/failed reruns may resend to already-delivered recipients | High | OPEN | Filter by prior successful deliveries or track per-recipient send state. |
| R-06 | `newsletter-send` caps audience at 1000 with no pagination | Medium | OPEN | Add pagination or enforce/document explicit cap with owner acceptance. |
| R-07 | `newsletter-send` has no explicit rate limiting | Medium | OPEN | Add rate limit/abuse control before campaigns. |
| R-08 | `staff-admin` checks only first 200 Auth users for last-owner protection/list | Medium (scales with user count) | OPEN | Paginate all Auth users or query dedicated active-owner count before deactivation/role change. |
| R-09 | `staff-admin` `setActive` treats missing/non-boolean as false | Low/Medium | OPEN | Require explicit boolean validation and reject missing/invalid input. |
| R-10 | `paw-nest-intake` dormant legacy function has no auth, legacy order contract and stock_sync webhook behavior | High if deployed | OPEN / NOT APPLICABLE | Keep undeployed; fix/review separately before any future deployment. No active client references remain. |

## Operational / evidence risks

| ID | Risk | Severity | Status | Required action |
| --- | --- | --- | --- | --- |
| R-11 | Local VM lacks Docker/Podman and `supabase/config.toml`; local Supabase cannot start | Medium (alternative route blocked) | OPEN | Use dedicated hosted staging project or Docker-capable environment. |
| R-12 | `.env.local` contains production-oriented Supabase variables; accidental use in local dev/staging tests would touch Production | High | MITIGATED for Phase 1.4 (no dev server/DB connection started), OPEN generally | Keep production credentials out of staging runs; use staging-only env file/secret namespace. |
| R-13 | Production backup/restore verification and maintenance rollback/forward-fix plan are not part of this phase | Critical before production apply | OPEN | Complete owner-approved backup, restore test and maintenance procedure before any production migration. |
| R-14 | Real browser visual regression and mobile layout checks were not run | Medium | OPEN / BLOCKED | Run Playwright/browser checks against staging; no UI redesign is authorized. |

## Production readiness checklist (separate from staging; all unchecked)

- [ ] Owner-approved catalogue import.
- [ ] Approved opening stock.
- [ ] Product activation review.
- [ ] Valid `royalBundle.productIds`.
- [ ] Production backup.
- [ ] Backup restoration verification.
- [ ] Maintenance window approval.
- [ ] Production migration plan.
- [ ] Rollback/forward-fix plan approved.
- [ ] Explicit owner approval to apply migrations to Production.
- [ ] Post-migration production smoke test on approved maintenance window.

**Production migration is not authorized by this report.**
