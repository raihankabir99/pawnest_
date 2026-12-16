# Phase 1.4 — Environment and Repository Audit

Date: 2026-12-16
Repository: `raihankabir99/pawnest_`
Branch: `feature/pawnest-3d-birdbot-assistant` (HEAD `c23cad5`)
Scope: audit and staging verification only. No production database, Auth, Storage, Edge Function, environment variable, migration or code was changed. No secrets were printed.

## 1. Repository state

| Item | Observed | Status |
| --- | --- | --- |
| Branch / HEAD | `feature/pawnest-3d-birdbot-assistant` / `c23cad5` | PASS |
| Pre-existing working-tree changes | Many modified/untracked files from earlier approved work remain; Phase 1.4 adds only `docs/phase-1.4-evidence/` | PASS — preserved |
| `package.json` / `package-lock.json` | Clean, unchanged | PASS |
| `git diff --check` | Exit 0 before evidence; final check logged in `git-diff-check.log` | PASS |
| `supabase/config.toml` | Absent (local Supabase CLI stack not configured) | Observed |
| Supabase CLI metadata | `supabase/.temp/cli-latest` = `v3.6.0`; `supabase/.temp/linked-project.json` exists and names `PawNest` | Observed |

## 2. Phase 1.3 fixes present

Static check plus `npm test` (`src/lib/orderIdentity.test.mjs`, `catalogInventoryFixes.test.mjs`) confirm:

| Requirement | Evidence | Status |
| --- | --- | --- |
| Order `databaseId` generated and persisted | `src/lib/orders.ts:32,142-145,205`; `orderIdentity.mjs` | PASS |
| Follow-up `databaseId` generated and persisted | `src/lib/commerce.ts:13,34-37,58` | PASS |
| `recordDatabaseId()` used for database payloads | `src/lib/submissions.ts:171,215,432,474`; `src/lib/cloud.ts:452-455` | PASS |
| Legacy `order-*` migrated once to persisted UUID | `ensureDatabaseId` in `mirrorDraft`; unit tests | PASS |
| Legacy `follow-*` migrated once to persisted UUID | `retryFollowUp` / `requestFollowUp`; unit tests | PASS |
| Retry identity preserved | `orders.ts`, `submissions.ts`, unit + Phase 1.3 stub evidence | PASS |
| Follow-up deduplication | `findMatchingFollowUp` + reference/phone key; unit tests | PASS |
| No active client stock-sync submission | Negative assertions; no `requestStockSync`/`submitStockSync` in `src` runtime | PASS |
| No default `paw-nest-intake` fallback | `endpointFor()` returns only explicit `config.endpoint`; negative assertions | PASS |
| Database trigger owns inventory deduction | Migration 2 trigger tested in Phase 1.3 disposable PostgreSQL stub; static check | PASS (stub only) |

## 3. Runtime tools and limitations

| Item | Observed |
| --- | --- |
| Node.js | `v24.22.1` |
| npm | `11.19.1` |
| Deno | `2.9.9` via `npx --yes deno@2.9.9` (not installed on PATH) |
| Docker | **Not found** (`docker: not found`; `docker info` exit 127; no Docker socket) |
| Podman | **Not found** |
| Local Supabase stack | Cannot start without Docker/Podman and without `supabase/config.toml` |
| Browser E2E | Not started; no dedicated staging frontend configuration, and local `.env.local` contains production-oriented Supabase variables which must not be used |

## 4. Local environment variable names only (no values printed)

`.env.local` keys present:

- `SUPABASE_ACCESS_TOKEN`
- `SUPABASE_ANON_KEY`
- `SUPABASE_URL`
- `VITE_ADMIN_PASSCODE`

`.env.local` staging keys checked:

- `VITE_SUPABASE_URL` — absent
- `VITE_SUPABASE_ANON_KEY` — absent
- `SUPABASE_STAGING_URL` — absent
- `STAGING_SUPABASE_URL` — absent
- `SUPABASE_STAGING_ANON_KEY` — absent
- `SUPABASE_STAGING_SERVICE_ROLE_KEY` — absent
- `SUPABASE_DB_PASSWORD` — absent

Shell environment filtered key names: `SUPABASE_ACCESS_TOKEN`, `SUPABASE_ANON_KEY`, `SUPABASE_URL` only.

`.env.example` key names: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_PAWNEST_SUBMIT_ENDPOINT`, `VITE_ASSEEL_AI_ENDPOINT`, `VITE_ASSEEL_AI_MODEL`, `VITE_SITE_URL`.

## 5. Staging project verification (read-only Management API project list)

A read-only `GET /v1/projects` using the existing access token returned HTTP 200 and **4 projects**. No project IDs, URLs, keys, tokens or database hosts are recorded here.

| Project name | Status | Region | Environment field | Looks like PawNest staging? |
| --- | --- | --- | --- | --- |
| `t-shir_twebsite` | `INACTIVE` | `eu-central-1` | null | No — unrelated inactive project |
| `rkinfinity` | `INACTIVE` | `ap-south-1` | null | No — unrelated inactive project |
| `rkinfinity Social` | `INACTIVE` | `ap-south-1` | null | No — unrelated inactive project |
| `PawNest` | `ACTIVE_HEALTHY` | `eu-central-1` | null | No — this is the only PawNest project and matches the linked `PawNest` project; treated as Production, not staging |

Result:

- **No dedicated non-production Supabase Staging project exists** in the accessible project list.
- The only `PawNest` project is active and cannot be assumed to be staging. Its ownership/environment cannot be verified as non-production.
- No staging URL, staging anon key, staging service-role key, staging DB password or staging access token exists in `.env.local` or the shell environment.
- Per the mandatory safety rules, Phase 1.4 **stopped before connecting to any Supabase database, Auth, Storage, PostgREST or Edge Runtime**.

## 6. Exact prerequisite to unblock Phase 1.4

Create or explicitly designate a dedicated **non-production PawNest Staging** Supabase project, then provide staging-only access through project secrets/environment variables (never in files or chat):

1. A dedicated Supabase Staging project ref/URL, separate from the production `PawNest` project.
2. Staging anon key and staging database password or staging access token with permission to apply migrations to that staging project only.
3. Staging Edge Function environment values for `staff-admin` and `newsletter-send`, including:
   - `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (staging project only),
   - a safe test email sink/provider key and from-address for `newsletter-send`,
   - staging `SITE_URL`.
4. Confirmation that the project is non-production, empty or authorized for migration testing, and owned by the PawNest account.
5. If avoiding a hosted staging project, provide a Docker-capable environment with `supabase/config.toml` and a local Supabase stack instead. That substitute is not available in this VM.

Do not reuse production keys or the production `PawNest` project for Phase 1.4.

## 7. Test results summary for environment audit

| ID | Description | Expected | Actual | Status | Evidence |
| --- | --- | --- | --- | --- | --- |
| ENV-01 | Branch/HEAD check | Expected branch and HEAD | `feature/pawnest-3d-birdbot-assistant` / `c23cad5` | PASS | this file §1 |
| ENV-02 | Phase 1.3 fix presence | Fixes present in source and tests | Present; 217 unit tests pass | PASS | §2; `test-results.log` |
| ENV-03 | Local Supabase stack | Docker/Podman/config available | Docker/Podman absent; `config.toml` absent | BLOCKED | §3 |
| ENV-04 | Dedicated staging project | Separate non-production staging project confirmed | Only PawNest active project; unrelated inactive projects; no staging project or keys | BLOCKED | §5 |
| ENV-05 | No production contact | No production DB/Auth/Storage/Edge call | Only read-only project list; no database/API data connection | PASS | §5 |
