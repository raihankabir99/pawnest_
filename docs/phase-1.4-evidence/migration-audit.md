# Phase 1.4 — Migration Audit

Date: 2026-12-16
Scope: static audit only. **No migration was applied to production or staging.**

## 1. Overall result

- 14 migration files found in `supabase/migrations/`.
- All 14 SHA-256 hashes match `docs/phase-1.2-evidence/migration-sha256.txt` exactly (`diff` exit 0).
- No unexpected migration changes exist.
- Application status: **BLOCKED** — no dedicated Supabase Staging project is available, so migrations were not applied in Phase 1.4. Earlier disposable PostgreSQL 17.12 stub application is historical evidence from Phase 1.2/1.3, not full Supabase staging.
- `supabase/review/20261213_remove_vet_clinics_NOT_APPLIED.sql` is intentionally **NOT APPLIED** and is outside the 14-file migration list.

## 2. Migration list and hashes

| Order | Filename | SHA-256 | Staging applied? | Status |
| --- | --- | --- | --- | --- |
| 1 | `20261201090000_pawnest_schema.sql` | `8745e8e8efe1bf5f44b565d32da9fc2bb24e012de32a0aaa5b21e46fa33abc8f` | Not in Phase 1.4 | BLOCKED |
| 2 | `20261201091000_bot_miss_upsert.sql` | `a87215d2c159248aaafc86db9e1109dc8a1be1c09a0f50ffbf41de1b64a38226` | Not in Phase 1.4 | BLOCKED |
| 3 | `20261207120000_mascot_config.sql` | `94d2566e3fef57e86d9907e1b2f0d0d37cf6f841e058dedacdb96a47b8f01278` | Not in Phase 1.4 | BLOCKED |
| 4 | `20261207130000_bot_security_and_sync.sql` | `5c9f15cf2788ac57f903de3926028f6352e4a2828335b441152f7671bb757fad` | Not in Phase 1.4 | BLOCKED |
| 5 | `20261207140000_storefront_features.sql` | `3ccc37fb7968a261c0489a6e514acdff33a7350db139ca4670b3ced97c96902c` | Not in Phase 1.4 | BLOCKED |
| 6 | `20261208050000_vet_clinics_verification_hardening.sql` | `59f357aa77f7330249ddc5a1f1f8504912ad99657d38d91b113c543581f5c005` | Not in Phase 1.4 | BLOCKED |
| 7 | `20261212150000_order_fulfilment_and_payment.sql` | `68b10577e18751d70951fd7c0f632a0e6e96d522a4fbecc647e4a83142b935a3` | Not in Phase 1.4 | BLOCKED |
| 8 | `20261212180000_two_role_access.sql` | `4f5ec787d6deea243a050548945e904637f60ee88d2fc0736000191ae6ccdb6d` | Not in Phase 1.4 | BLOCKED |
| 9 | `20261212200000_promotions_and_discounts.sql` | `84a88181e9da6baa7ee02ff6d5de958e39986cee1dd6951a6f0e480cbacbe910` | Not in Phase 1.4 | BLOCKED |
| 10 | `20261213090000_server_pricing_and_promo_security.sql` | `b57909a6bc2637c3978b33d1f315016404bfb44ba7196083d460f650dffd32b8` | Not in Phase 1.4 | BLOCKED |
| 11 | `20261214120000_newsletter_subscriptions.sql` | `9fdd017c4ef353aad9631fcb9cfb517c52013589eb74b2d070165c5f2be78bea` | Not in Phase 1.4 | BLOCKED |
| 12 | `20261214130000_content_and_system.sql` | `5853d0587797205b4aaedbab072ed1293cccd071f2f8d8d0ea3cca54f5e706e2` | Not in Phase 1.4 | BLOCKED |
| 13 | `20261215090000_catalog_and_hybrid_inventory.sql` | `b7a0671340e0a0265392fca539ade587c026eed985fd6441d2db5b280294f1ac` | Not in Phase 1.4 | BLOCKED |
| 14 | `20261215091000_catalog_server_pricing_and_orders.sql` | `77f3a640b0cccb91f9c52db69780d9cb1b7ad8921410a746456d27dfdcd86645` | Not in Phase 1.4 | BLOCKED |

## 3. Dependencies and ordering

1. Baseline storefront schema (`20261201090000`) creates `order_drafts`, `inquiries`, `follow_up_requests`, bot tables and RLS.
2. Bot, mascot, clinic and storefront feature migrations build on baseline tables.
3. `20261212150000` adds fulfilment/payment columns and guards; `20261212180000` sets the two-role admin/staff model; promotions/pricing migrations add RPCs/guards that Migration 2 later replaces.
4. Content/newsletter migrations add newsletter and content tables.
5. Migration 1 (`20261215090000`) adds the additive catalog/hybrid-inventory schema (11 tables), storage policy and stock RPCs.
6. Migration 2 (`20261215091000`) replaces pricing/order/promo/update functions and adds order line capture, stock lifecycle, snapshot-protection and status-guard triggers.
7. `20261201091000_bot_miss_upsert.sql` and `20261214120000_newsletter_subscriptions.sql` have no explicit `BEGIN;`/`COMMIT;` transaction wrapper; all other 12 migrations have both. Do not change now without separate review.

## 4. Destructive SQL scan (static)

`grep` for `drop table`, `drop schema`, `drop database`, `truncate`, `delete from`, `alter table ... drop`, `drop column` found:

| File:line | Statement | Assessment |
| --- | --- | --- |
| `20261201091000_bot_miss_upsert.sql:12` | `delete from public.bot_misses older` | Scoped cleanup inside upsert function; not a wholesale table drop. Review on staging. |
| `20261207140000_storefront_features.sql:18` | `alter table public.order_drafts drop constraint order_drafts_status_check` | Constraint replacement before adding updated status check. |
| `20261208050000_vet_clinics_verification_hardening.sql:60` | `alter table public.vet_clinics drop constraint vet_clinics_verified_state_check` | Constraint replacement on legacy table. UI removal remains separate. |
| `20261212150000_order_fulfilment_and_payment.sql:26` | `alter table public.order_drafts drop constraint order_drafts_status_check` | Replaced with expanded status constraint. |
| `20261212200000_promotions_and_discounts.sql:420` | `delete from public.promo_redemptions ...` | Function-scoped cleanup/reservation logic; review on staging. |
| `20261213090000_server_pricing_and_promo_security.sql:235` | `delete from public.promo_redemptions ...` | Replaced function body cleanup; review on staging. |
| `20261215090000_catalog_and_hybrid_inventory.sql:1305,1308` | `delete from public.inventory ...` | Mode-switch guard cleanup of zero/unused inventory row; review on staging. |

No `drop table`, `drop schema`, `drop database`, `truncate`, or `drop column` was found.

## 5. Rollback / forward recovery strategy (from Phase 1.2, not re-executed here)

- Migration 1 is additive; after any real catalogue/order/stock data use forward-fix, not table drops.
- Migration 2 rollback helper (`docs/phase-1.2-evidence/rollback_to_pre_migration_2.sql`) restored replaced functions and removed the four Migration 2 triggers in disposable PostgreSQL before real order use. After real orders/allocations exist, use a reviewed forward-fix/maintenance procedure.
- Production backup and restore verification are required before any production migration; none was performed in Phase 1.4.

## 6. Test results

| ID | Description | Expected | Actual | Status | Evidence |
| --- | --- | --- | --- | --- | --- |
| MIG-01 | All 14 filenames discovered in order | 14 migrations sorted chronologically | 14 found | PASS | §2 |
| MIG-02 | Hash compare with Phase 1.2 | Zero differences | `diff` exit 0; all hashes identical | PASS | `/tmp` compare, §2 |
| MIG-03 | Applied status on staging | Applied or safely confirmed empty staging | No staging project; not applied | BLOCKED | `environment-audit.md` §5 |
| MIG-04 | Migration apply on empty staging | All 14 apply in order | Not executed | BLOCKED | `test-results.log` §C |
| MIG-05 | Rollback/forward-recovery rehearsal on staging | Rehearsal evidence | Not executed; prior stub evidence only | BLOCKED | `docs/phase-1.2-evidence/rollback-results.log` |
| MIG-06 | Destructive SQL review | No unsafe destructive statement | Only scoped constraint/function cleanup; reviewed in §4 | PASS (static) | §4 |
| MIG-07 | Unexpected migration changes | None | None | PASS | §2 |
