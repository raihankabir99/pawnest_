# PawNest — Phase 3 End-to-End Test & Verification Report

- **Date:** 2026-12-21
- **Final Verdict:** **NOT READY / BLOCKED (NO-GO)** — local automated tests, typecheck, production build, and static security/SQL scans all pass; live Supabase, isolated staging, Edge Runtime, Auth/MFA, concurrency, and real browser-to-database E2E tests are **BLOCKED**.

---

## 1. Local Automated Verification Results (Executed)

| Gate / Command | Result | Evidence |
| --- | --- | --- |
| `npm run typecheck` | **PASS** | `tsc --noEmit` exited `0` |
| `npm test` | **PASS** | **317 tests, 317 pass, 0 fail, 0 skipped** (27 files; baseline 304 → now 317 with 13 new Phase 1/2/Hero/WhatsApp/SQL tests) |
| `npm run build` / `compile_applet` | **PASS** | Vite built cleanly in `8.71s` (chunk-size warning >500 kB on `Admin`, `three.module`, `index`) |
| `npm run lint` (`lint_applet`) | **NOT CONFIGURED** | No `lint` script in `package.json` |
| SQL structural check (all 19 files) | **PASS** | Even `$$`, matched `begin;/commit;`, no trailing SQL after `commit;`, **75/75** `SECURITY DEFINER` functions set `search_path` |
| Secret / destructive DDL / online payment / vet scans | **PASS** | Clean |
| `bun audit` | **FAIL (14 advisories)** | **1 critical, 2 high, 10 moderate, 1 low** — see §3 |
| `pawnest.example` domain check | **WARN** | Still present in `sitemap.config.ts`, `public/sitemap.xml`, `public/robots.txt` (real live domain not confirmed) |
| Live Supabase / Staging DB / Edge Runtime / Browser E2E | **BLOCKED** | No credentials, `supabase` CLI, `psql`, `deno`, or staging project available here |

---

## 2. Full Test Matrix

| Area | Local Unit / Source Tests | Live DB / Runtime / Browser E2E |
| --- | --- | --- |
| Hero & About trust statement (EN LTR + AR RTL, no `1,900`) | **PASS** (`HERO-01`) | **BLOCKED** (visual live check) |
| Guest checkout token, privacy projection, legacy overload removal | **PASS** (`P1-01`, `B1B-11`) | **BLOCKED** (staging DB) |
| Saudi phone normalization (`05...`, `9665...`, `+9665...`, invalid) | **PASS** (`P1-02`) | **BLOCKED** (staging DB) |
| Order version conflict (`NULL` / `<1` / stale rejected) | **PASS** (`P1-03`, `B1B-07`) | **BLOCKED** (2-session race test) |
| Offline payment audit & immutable `order_events` | **PASS** (`P1-04`) | **BLOCKED** (UPDATE/DELETE trigger test) |
| `update_order_details` object, fulfilment & date validation | **PASS** (`DB-01`) | **BLOCKED** (staging DB) |
| Delivery / Pickup zones & `order_quote` invalid fulfilment | **PASS** (`P2-01` + existing zone tests) | **BLOCKED** (concurrent disable race) |
| Inventory product/variant stock & duplicate confirm guard | **PASS** (existing catalog/inventory tests) | **BLOCKED** (concurrent purchase race) |
| Promo reserve/release/repoint/expiry/advisory locks | **PASS** (existing promo + `P1-02` tests) | **BLOCKED** (concurrent reservation race) |
| Admin & Staff Edge Function (`staff-admin`) | **PASS** (`P1-05`, `systemMigration.test.mjs`) | **BLOCKED** (`deno` & staging Edge Runtime) |
| Newsletter sender (`newsletter-send`) | **PASS** (`P1-05`) | **BLOCKED** (`deno`, staging runtime, email sink) |
| Dormant `paw-nest-intake` deprecation | **PASS** (`P1-05`) | **BLOCKED** (Prod deployed list check) |
| WhatsApp message vs DB order parity (canonical phone + Free delivery) | **PASS** (`WA-01`, `orderWorkflow.test.mjs`, `orderIdentity.test.mjs`) | **BLOCKED** (real checkout → WhatsApp) |
| Backup & restore drill | N/A | **BLOCKED** (no Dashboard/API access) |

---

## 3. Dependency Vulnerability Review (`bun audit` + `npm view`)

Verified directly against the npm registry (no major upgrades performed without compatibility approval):
- **`vite@5.4.21` (direct):** 1 critical (`GHSA-p4f5-76q4-ffq7` `<6.4.6`), 1 high, 6 moderate, 1 low. Registry shows `previous: 6.4.6`, `latest: 8.4.5`. **No patched v5.x exists** — resolving requires major upgrade **v5 → v6.4.6+** (or v8) with plugin/build compatibility review.
- **`react-router@6.30.6` (via `react-router-dom`):** 1 high (`GHSA-x8j4-g9rr-8j87` `<7.18.3`), 3 moderate. Registry shows `version-6: 6.30.6` (already latest v6!), `latest: 7.18.8`. **No patched v6.x exists** — resolving requires major upgrade **v6 → v7.18.8** with full routing review.
- **`esbuild@0.21.5` (via `vite`):** 1 moderate (`GHSA-67mh-4wv8-2f99` `<=0.24.2`). Resolved automatically when upgrading `vite`.

---

## 4. SEO & Domain Verification (`pawnest.example`)

All occurrences found:
- `sitemap.config.ts:44` (default fallback when `VITE_SITE_URL` is unset)
- `public/robots.txt:9` (`Sitemap: https://pawnest.example/sitemap.xml`)
- `public/sitemap.xml` (all `<loc>` entries)

No verified production website domain is configured in `.env`, `index.html`, `vite.config.ts`, or supplied by the owner (`APP_URL` is the internal dev preview URL, and `care@pawnest.sa` is an email address, not a confirmed website URL). Per strict non-invention rules, `pawnest.example` was **NOT** replaced with a guessed domain. `src/lib/meta.ts` dynamically reads `window.location.origin` for canonical URLs & Open Graph at runtime; `index.html` JSON-LD `PetStore` schema is valid and omits a hardcoded domain.
