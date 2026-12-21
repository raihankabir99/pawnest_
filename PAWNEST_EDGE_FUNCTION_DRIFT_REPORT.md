# PawNest — Edge Function Source & Deployment Drift Report

- **Date:** 2026-12-21
- **Production Project:** `cwpiebaodpgyixpgxxpg`
- **Live Deployed Version / Drift Comparison:** **BLOCKED** — no Supabase CLI, Management API token, or `deno` binary is present in this environment. Exact deployed versions, hashes, secrets, and `verify_jwt` flags on Production could **NOT** be retrieved.

| Function | Local Source Status | Production Status | Required Secrets |
| --- | --- | --- | --- |
| `staff-admin` | **HARDENED** (full user pagination, strict boolean `active`, UUID check, caller `banned_until`, 12-char password synced with UI, `ALLOWED_ORIGIN`/`SITE_URL` CORS allowlist, sanitized errors) | **UNVERIFIED (BLOCKED)** | `ALLOWED_ORIGIN`, `SITE_URL` |
| `newsletter-send` | **HARDENED** (atomic claim, pre-claim config check, paginated subscribers, retry dedup, HTML-escaped unsubscribe URL, HTTPS `SITE_URL` validation, CRLF strip, checked insert/update errors, CORS allowlist) | **UNVERIFIED (BLOCKED)** | `RESEND_API_KEY`, `NEWSLETTER_FROM`, `SITE_URL`, `ALLOWED_ORIGIN` |
| `paw-nest-intake` | **HARDENED & `DO NOT DEPLOY`** (`410 Gone` on `order_draft`/`stock_sync`, `STOCK_WEBHOOK_URL` removed, `sender: 'user'` enforced, canonical Saudi phone rule aligned, wildcard CORS removed) | **UNVERIFIED (BLOCKED)** — owner must confirm **not** deployed | None |

Note: `supabase/README.md` still contains historical instructions mentioning `paw-nest-intake --no-verify-jwt`; do **NOT** follow that command. Do **NOT** deploy any function automatically.
