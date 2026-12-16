# Phase 1.2 — Edge Function Audit

Scope: static audit of all three source files, Deno syntax/type check, and local Deno handler tests with a mocked Auth `/auth/v1/user` response for branches that fail before database/provider calls. Production function inventory is reused from prior read-only evidence; no production function or secret was touched or re-queried in Phase 1.2.

## 1. Production inventory (prior read-only evidence)

From `docs/phase-1.1-evidence/intake-endpoint.md`:

- Deployed production functions: `staff-admin`, `newsletter-send`.
- `paw-nest-intake` is **not deployed** and must remain undeployed unless separately approved after fixing its contract.
- Vercel production environment has no `VITE_PAWNEST_SUBMIT_ENDPOINT`.

## 2. Local checks executed

- `deno check` on all three function source files → exit 0, no diagnostics (`edge-function-check.log`).
- Deno 2.9.9 handler tests with mocked Auth and validation-only requests → **24/24 checks passed** (`edge-function-local-tests.log`):
  - `staff-admin`: GET 405; missing token 401; staff token 403; admin invalid JSON 400; unknown action 400; invalid email/password/role 400; missing required IDs 400.
  - `newsletter-send`: GET 405; missing token 401; staff token 403; admin invalid JSON 400; missing `campaignId` 400.
  - `paw-nest-intake`: GET 405; malformed JSON 400; unknown type 400; validation rejections for inquiry, order reference, follow-up consent, stock_sync reference, newsletter email, bot handoff; no database/network call from validation failures.
- **NOT EXECUTED:** real Supabase Edge Runtime boot/deployment, real Auth user lookup/GoTrue token issuance, PostgREST/service-role database writes from functions, Resend delivery, WhatsApp Cloud API, real SMTP/email content, URL/signed link behavior, production function invocation.

## 3. `staff-admin`

File: `supabase/functions/staff-admin/index.ts`

| Area | Result |
| --- | --- |
| Authentication | Requires POST; extracts Bearer token; verifies with `auth.getUser(token)` against Supabase Auth. Missing token → 401; invalid user → 401. Passed local handler tests for missing/staff token; real GoTrue not tested. |
| Authorization | Requires `caller.user.app_metadata.role === 'admin'`; staff token → 403. Owner-only enforced server-side, not client UI. |
| Input validation | JSON parse errors → 400; action must be string; create validates email contains `@`, password length ≥ 8, role in `admin`/`staff`; `setRole`/`setActive` validate required IDs; unknown action → 400. |
| Duplicate handling | Relies on Supabase Auth `createUser` duplicate email error → 400; no idempotency key or request dedupe. Real duplicate path not tested locally (would require Auth mock). |
| Safety protections | Refuses self-deactivation (`userId === caller.user.id` and `active === false`) and last active owner; refuses demoting the last owner. |
| Error responses | Returns 4xx/5xx JSON with error messages; does not explicitly leak stack traces. Supabase Auth error messages are passed through (may expose email/account state to owner-only caller). |
| Secret handling | Reads `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` from function environment; service key is used only server-side and never returned. No secrets in source. |
| Schema compatibility | Only Auth admin APIs; compatible with new catalog/order schema. |

Findings / risks:

- **M-1 (pagination cap):** `listUsers({ page: 1, perPage: 200 })` is used for the list action and last-owner/last-active-admin checks. With more than 200 Auth users, the function can miss owners beyond page 1 and allow removing/deactivating the last owner seen on that page; list output is also truncated. Acceptable for a small shop only with this documented limit; paginate or use a dedicated query before scaling.
- **L-1 (boolean validation):** `setActive` treats any value other than literal `true` as `false` (`const active = body.active === true`). A caller omitting/mistyping `active` could deactivate a target. Require explicit boolean validation.
- **L-2:** `email.includes('@')` is weaker than the database/frontend email validation; Supabase Auth will still reject malformed addresses. Consider sharing stricter validation.
- No CORS credentials/cookies are used; `Access-Control-Allow-Origin: *` is acceptable for a Bearer-token admin API, but narrow origin is preferable defense-in-depth.
- No production change was made; no deployment needed for Phase 1.2 schema.

## 4. `newsletter-send`

File: `supabase/functions/newsletter-send/index.ts`

| Area | Result |
| --- | --- |
| Authentication | Requires POST and Bearer token verified by `auth.getUser(token)`. Missing token 401; invalid user 401. |
| Authorization | Requires `app_metadata.role === 'admin'`; staff token 403. Passed local handler tests. |
| Input validation | JSON parse errors 400; `campaignId` required string → 400. Campaign existence checked with parameterized `.maybeSingle()` (404 if missing). |
| Provider config | Refuses to run when `RESEND_API_KEY`, `NEWSLETTER_FROM` or `SITE_URL` missing; marks campaign `failed` with `provider_not_configured` and returns 503. |
| Duplicate handling | Rejects campaign status `sent` or `sending` with 409. **Not atomic** — read and status update are separate statements; see H-1. |
| Audience | Selects up to 1000 active subscribers (`status='active'`), sends in chunks of 20 with 600 ms pause, inserts delivery rows, updates campaign counts/status (`sent`/`partial`/`failed`). |
| Secret handling | Env-only secrets (`RESEND_API_KEY`, `NEWSLETTER_FROM`, `SITE_URL`, Supabase keys); never returned to caller; authorization header sent only to Resend. |
| Escape/content | Campaign body HTML is escaped (`escapeHtml`) and text/HTML include an unsubscribe URL/token; `List-Unsubscribe` and one-click header are set. Subject is sent as-is from the owner-authored campaign. |
| Schema compatibility | Uses existing newsletter tables (`newsletter_signups`, `newsletter_campaigns`, `newsletter_deliveries`); does not touch new catalog/order tables. |

Findings / risks:

- **H-1 (concurrent duplicate send):** The check `if (campaign.status === 'sent' || campaign.status === 'sending') return 409` is followed later by an unconditional `update({ status: 'sending' }).eq('id', campaignId)`. Two concurrent invocations can both read a `draft` campaign and both proceed to send to the whole audience. The later update should atomically claim the campaign, e.g. update only where `status` is draft/failed/partial (or `neq` sent/sending) and check the returned row/count before sending; use a conditional RPC/transaction. Not fixed in this audit.
- **M-1 (audience cap):** `.limit(1000)` with no pagination silently ignores subscribers beyond 1000; the final `sent === audience.length` check marks `sent` for the fetched 1000 even if more active subscribers exist. Owner should know the limit or function should paginate.
- **M-2 (partial resend duplicates):** A campaign with status `partial` or `failed` can be invoked again and sends to the entire active audience again; there is no per-delivery idempotency/dedupe. Failed deliveries may be intentionally retried, but already-sent recipients would receive duplicates unless filtered by prior delivery rows.
- **L-1:** No `campaignId` UUID format check; parameterized PostgREST lookup avoids injection. Unknown/malformed IDs return 404/ error from DB path, not tested locally beyond missing ID.
- **L-2:** Delivery error strings from Resend are truncated to 500 chars and stored; may expose provider-side detail in owner-only tables; acceptable but review before sharing.
- Real Resend/network/PostgREST behavior was not executed locally.

## 5. `paw-nest-intake` (dormant, must remain undeployed)

File: `supabase/functions/paw-nest-intake/index.ts`

| Area | Result |
| --- | --- |
| Authentication / authorization | **No caller authentication.** Accepts unauthenticated POSTs; uses service-role Supabase client for all writes. CORS defaults to `ALLOWED_ORIGIN` or `*`. No rate limiting or request-size bound. |
| Input validation | Trims/truncates strings and validates phone/email/topic/date/reference in helpers; rejects validation failures (tested locally). However order validation is the legacy shape: only reference, name, phone, subtotal, items_json, notes, status in `{draft,sent_whatsapp,confirmed}`, source page; it **drops** fulfilment, pickup/delivery details, fees, promo fields, totals, payment status and price snapshot. It also accepts `status: 'confirmed'` from an unauthenticated caller. |
| Duplicate handling | `order_draft` uses service-role `.upsert(..., { onConflict: 'reference_code' })` — old overwrite behavior, not duplicate-rejecting. `newsletter` tolerates duplicate email; inquiry/follow-up insert without id (DB default UUID); notifications/webhooks have no idempotency. |
| Error responses | JSON 400/405/500/502 errors; doesn't leak secrets, but uses generic store errors. Real DB errors not exercised locally. |
| Secret handling | Env-only Supabase service key and optional notification secrets; service key not returned. Optional `STOCK_WEBHOOK_URL` is read from env; caller-controlled payload is forwarded. |
| Schema compatibility | **Incompatible with current order contract.** Migration 2 requires `items_json` object with lines, fulfilment, server pricing/stock guard, captures lines and owns stock lifecycle; the legacy upsert can fail guard/protect-snapshot or overwrite mutable order fields. `stock_sync` sends only reference + arbitrary `lines` to an optional webhook, with no order-state check or dedupe. Listed types `inquiry`, `newsletter`, `follow_up`, `bot_handoff` are mostly compatible but still unauthenticated service-role endpoints. |
| Local tests | Handler validation/auth/method branches passed 9 checks (`edge-function-local-tests.log`); no database or provider path tested; Deno type check passed. |

Decision: **Do not deploy `paw-nest-intake`.** It remains dormant. Before any future deployment, align its order contract with `submissions.ts`/Migration 2, require appropriate abuse controls/authentication, remove legacy upsert overwrite behavior, and re-test in full staging. No code was changed in this audit.

## 6. Deployment / owner approvals still required

- No Edge Function was deployed, modified or invoked against production in Phase 1.2.
- `staff-admin`/`newsletter-send` remain the only production functions per prior evidence; any future deploy requires separate owner approval and full staging.
- Newsletter concurrent-send guard and 1000-subscriber cap should be fixed/reviewed before high-volume campaigns; they do not block the pending database migrations but are operational risks.
- `paw-nest-intake` stays undeployed.
