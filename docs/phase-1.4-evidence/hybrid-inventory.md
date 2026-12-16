# Phase 1.4 — Hybrid Inventory Verification

Date: 2026-12-16
Scope: real Supabase staging verification requested; **not executed** because no dedicated staging project exists. No production stock or orders were touched.

## Result

**BLOCKED.** Database trigger ownership and idempotency were proven only in disposable PostgreSQL 17.12 stub tests (Phase 1.2/1.3); no real Supabase staging order/stock test ran in Phase 1.4.

## Static/source confirmations that passed locally

- Active client source has no `requestStockSync`, `submitStockSync`, `stock_sync` or `paw-nest-intake` fallback (`test-results.log` §A).
- Migration 2 defines `order_drafts_stock_lifecycle`, calling `fulfill_order_stock` on confirmation and `release_order_stock` on cancellation; both lock the order and check allocation state (`catalogInventoryFixes.test.mjs` and Phase 1.2/1.3 logs).
- No migration/schema changes were applied in Phase 1.4.

## Test matrix (real staging)

| ID | Test description | Expected result | Actual result | Status | Evidence / log reference |
| --- | --- | --- | --- | --- | --- |
| INV-01 | Product uses exactly one inventory mode | Mode is `product` or `variant`; guards enforced | Not executed in staging | BLOCKED | `environment-audit.md` §5 |
| INV-02 | Product-mode purchase | One stock quantity deducted from product target | Not executed in staging; prior stub passed | BLOCKED | Phase 1.3 stub log |
| INV-03 | Variant-mode purchase | Variant stock deducted; no product-level double count | Not executed in staging | BLOCKED | — |
| INV-04 | Variant ownership validation | Variant belonging to another product rejected | Not executed in staging; prior stub passed | BLOCKED | `docs/phase-1.2-evidence/catalog-inventory-tests.log` (stub) |
| INV-05 | Insufficient stock | Confirmation refused atomically with no partial deduction | Not executed in staging | BLOCKED | — |
| INV-06 | Multiple order lines | Each target deducted once; combined validation atomic | Not executed in staging | BLOCKED | — |
| INV-07 | Bundle stock | Component products deducted; bundle parent has no stock allocation | Not executed in staging; prior stub passed | BLOCKED | Phase 1.2 stub log |
| INV-08 | Atomic deduction | Failure rolls back all stock/allocations for that order | Not executed in staging | BLOCKED | — |
| INV-09 | Repeated confirmation | Stock unchanged; one allocation/movement only | Not executed in real staging; stub/unit passed | BLOCKED | Phase 1.3 stub log |
| INV-10 | Duplicate request / concurrent confirmation | One deduction under row/advisory locks | Not executed in real staging | BLOCKED | — |
| INV-11 | Cancellation | Stock restored once; allocation released | Not executed in real staging; stub passed | BLOCKED | Phase 1.3 stub log |
| INV-12 | Repeated cancellation | No second restore; no extra movement | Not executed in real staging; stub passed | BLOCKED | Phase 1.3 stub log |
| INV-13 | Concurrent order attempts | No oversell; locks serialize target updates | Not executed in real staging | BLOCKED | — |
| INV-14 | Allocation/release behavior | Allocations match order lines; release only remaining deducted qty | Not executed in real staging | BLOCKED | — |
| INV-15 | Product mode-switch restrictions | Active/sold/allocated constraints enforced | Not executed in real staging; prior stub passed | BLOCKED | `docs/phase-1.2-evidence/catalog-inventory-tests.log` (stub) |
| INV-16 | Database trigger owns deduction | Client sends no stock sync; status update triggers deduction | Static check PASS; real staging not run | PASS (static) / BLOCKED (E2E) | `test-results.log` §A |
| INV-17 | No double count product+variant | Only active inventory mode target used | Not executed in real staging | BLOCKED | — |

## Prerequisite

Dedicated staging project with synthetic product/variant/bundle catalogue, opening stock and disposable staff/admin users. Re-run product-mode, variant-mode, concurrent, cancellation and mode-switch tests on real PostgREST/DB before production review.
