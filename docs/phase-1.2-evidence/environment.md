# Phase 1.2 — Environment and Execution Limits

Date: 2026-12-16 (Asia/Riyadh business context; timestamps in logs are UTC)
Repository: `raihankabir99/pawnest_`
Branch inspected: `feature/pawnest-3d-birdbot-assistant` (HEAD `c23cad5`)
No production connection, credentials, migrations, functions, environment variables, commits, pushes, merges or deploys were used.

## 1. Host environment

| Item | Observed value |
| --- | --- |
| OS | Ubuntu 24.04.5 LTS (gVisor, x86_64) |
| Node.js | `v24.22.1` |
| npm | `11.19.1` |
| RAM | 4096 MiB total, ~4038 MiB free at check |
| Disk | 8.1 GiB filesystem, ~7.2 GiB available |
| Docker | **NOT FOUND** (`command -v docker` failed; `/var/run/docker.sock` absent) |
| Podman | **NOT FOUND** |
| Supabase CLI | `3.6.0` via `npx --yes supabase@3.6.0`; `supabase/.temp/cli-latest` = `v3.6.0` |
| `supabase/config.toml` | **ABSENT** |
| Deno | not installed on PATH; `deno 2.9.9` (TypeScript 6.0.3) used via `npx --yes deno@2.9.9` for syntax and handler checks only |

## 2. Full local Supabase stack — NOT EXECUTED

Command run:

```text
npx --yes supabase@3.6.0 start
```

Exit code: `1`. Output:

```text
failed to inspect container health: docker: command not found (podman also not found) — install Docker Desktop or Podman and ensure it is on PATH
Try rerunning the command with --debug to troubleshoot the error.
```

Therefore the following Supabase components were **not started and not tested**:

- Supabase PostgreSQL container (the actual Supabase database image)
- Supabase Auth / GoTrue (real sign-up, login, JWT issuance, user management)
- PostgREST (real API role switching, RLS HTTP behavior, schema cache reload)
- Supabase Storage API and object upload/download/signed URLs
- Supabase Edge Runtime (real function deployment/execution environment)
- Supabase CLI migrations history/schema-cache commands

No claim is made that full Supabase staging passed. A PostgreSQL-only stub cannot prove PostgREST, Auth, Storage API, or Edge Runtime behavior.

## 3. Disposable PostgreSQL 17.12 staging substitute

Used only for this audit:

- Package: temporary `embedded-postgres@17.12.0-beta.19` (installed with `npm install --no-save --package-lock=false`; **not** added to `package.json` or `package-lock.json`).
- Server: `PostgreSQL 17.12 on x86_64-pc-linux-gnu` (local disposable data directory, port 55434, deleted after run).
- Bootstrap: `docs/phase-1.2-evidence/bootstrap_supabase_stub.sql`, which creates:
  - roles `anon`, `authenticated`, `service_role` (`bypassrls`);
  - `auth.users`, `auth.jwt()`, `auth.uid()`, `auth.role()`;
  - `storage.buckets` and `storage.objects` with RLS;
  - Supabase-style public schema default privileges, so migration `REVOKE`/`GRANT` statements are meaningful;
  - synthetic admin and staff accounts for the two-role migration gate and tests.
- Tests used `SET LOCAL ROLE` + `request.jwt.claims` JSON (`role`, `sub`, `email`, `app_metadata.role`) inside rolled-back transactions.
- All 14 migrations applied in filename order; all 11 new tables/RLS/policies/triggers/storage policies were exercised.
- Rollback/reapply and schema export ran against this stub only.
- Synthetic data only: test categories, products, options, variants, stock, one bundle, one promo, synthetic orders and test Auth users. No real customer data, no production catalogue or production stock quantities.

After the run the temporary dependency is removed by `npm ci`; `.staging-data-1.2` is deleted and the generated `dist/` remains ignored build output.

## 4. Local checks in this phase

- `npm test` → 206 tests, 206 pass, 0 fail. Log: `frontend-tests.log`.
- `npm run typecheck` (and `npm run build` which runs `tsc --noEmit` first) → pass. Logs: `typecheck.log`, `build.log`.
- `npx --yes deno@2.9.9 check` on all three Edge Function files → pass (no type/syntax diagnostics). Log: `edge-function-check.log`.
- Local handler tests under Deno with mocked Auth responses, for auth/validation branches only → 24 checks pass. Log: `edge-function-local-tests.log`. This is **not** the Supabase Edge Runtime and does not test PostgREST/Resend/WhatsApp/database paths.
- `git diff --check` was clean before staging; Phase 1.2 changed no application source or migration files.

## 5. Production facts reused (read-only evidence, not re-queried)

From `docs/phase-1.1-evidence/intake-endpoint.md` and prior read-only production inspection:

- Production has applied 12 baseline migrations through `20261214130000`; pending migrations `20261215090000` and patched `20261215091000` are **not applied**.
- Production Edge Functions present: `staff-admin`, `newsletter-send`. `paw-nest-intake` is **not deployed**.
- Vercel project `pawnest` has only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`; `VITE_PAWNEST_SUBMIT_ENDPOINT` is not configured in production, preview or development.
- Production `storefront_config.config_json` is empty (no seeded `royalBundle`).

No production API, database or secret was contacted during Phase 1.2.

## 6. Local secret/configuration names observed

Key names only (values were never printed or used against production):

- `.env.local`: `SUPABASE_ACCESS_TOKEN`, `SUPABASE_ANON_KEY`, `SUPABASE_URL`, `VITE_ADMIN_PASSCODE`.
- `.env.example`: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_PAWNEST_SUBMIT_ENDPOINT`, `VITE_ASSEEL_AI_ENDPOINT`, `VITE_ASSEEL_AI_MODEL`, `VITE_SITE_URL`.

Local `.env.local` does not define `VITE_PAWNEST_SUBMIT_ENDPOINT`.

## 7. Assumptions

- Supabase CLI/PostgREST/Auth/Storage/Edge Runtime behavior was not observed; findings from the stub are marked as PostgreSQL/stub results, not full Supabase results.
- Deno handler tests mock only the Auth `/auth/v1/user` response and validation branches; they do not prove provider or database integration.
- Migration hashes and ordering are deterministic and unchanged from Phase 1.1.
- Business prerequisites for applying the migrations (approved catalogue import, opening stock, active products, valid bundle config, maintenance window) remain owner decisions.
