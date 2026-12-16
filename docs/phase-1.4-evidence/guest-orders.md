# Phase 1.4 — Guest Order End-to-End Verification

Date: 2026-12-16
Scope: actual staging submission flow requested; **not executed** because no dedicated Supabase Staging project or staging frontend configuration exists. No production database, Auth or API was contacted.

## Result

**BLOCKED.** No guest order was submitted to a real Supabase staging project. Local unit tests and prior Phase 1.3 disposable PostgreSQL stub tests pass, but they do not prove end-to-end PostgREST/RLS/Auth/browser flow.

## Test matrix (real staging)

| ID | Test description | Expected result | Actual result | Status | Evidence / log reference |
| --- | --- | --- | --- | --- | --- |
| ORD-01 | Guest creates order without login via actual frontend | Anon INSERT accepted; row stored | Not executed — no staging project/config | BLOCKED | `environment-audit.md` §5 |
| ORD-02 | Database `id` is valid UUID | `order_drafts.id` UUID matches `databaseId` | Not executed in staging; Phase 1.3 stub passed | BLOCKED | `docs/phase-1.3-evidence/database-integration-tests.log` (stub) |
| ORD-03 | Local `id` remains compatible | Local `order-*` id retained for cache/UI | Not executed in browser | BLOCKED | — |
| ORD-04 | Customer reference unchanged/stable | `PN-YY-NNNN` kept; legacy `BL-*` readable | Not executed in staging; unit/static passed | BLOCKED | `test-results.log` §A |
| ORD-05 | `databaseId` stable during retry | Same UUID reused on retry | Not executed in staging; stub + unit passed | BLOCKED | Phase 1.3 stub log |
| ORD-06 | Repeated submission does not duplicate | Row count stays 1 | Not executed in real staging | BLOCKED | — |
| ORD-07 | Order Desk reads submitted order | Staff readback shows row and fields | Not executed against real PostgREST/UI | BLOCKED | — |
| ORD-08 | Order lines preserved | Product lines and quantities match cart | Not executed in staging | BLOCKED | — |
| ORD-09 | Product and variant IDs correct | Stored IDs match catalogue and variant ownership | Not executed in staging | BLOCKED | — |
| ORD-10 | Options preserved | Chosen size/options preserved on line | Not executed in staging | BLOCKED | — |
| ORD-11 | Frozen price snapshots unchanged | Snapshot frozen and immutable | Not executed in staging | BLOCKED | — |
| ORD-12 | Promotions preserved | Promo code/percent/discount/eligible subtotal frozen | Not executed in staging | BLOCKED | — |
| ORD-13 | Delivery supported | Delivery details/zone/fee stored correctly | Not executed in staging | BLOCKED | — |
| ORD-14 | Pickup supported | Pickup showroom/date/time stored, fee 0 | Not executed in staging | BLOCKED | — |
| ORD-15 | Fees and totals correct | Server totals match quote/DB rules | Not executed in staging | BLOCKED | — |
| ORD-16 | WhatsApp handoff correct reference | Message carries `reference`, not UUID/local id | Not executed in browser; unit message test passed | BLOCKED | `test-results.log` §A |
| ORD-17 | CSV export and invoice readback compatible | Export/invoice show reference and correct lines/totals | Not executed in browser; static unit checks passed | BLOCKED | `test-results.log` §A |
| ORD-18 | Malformed/incomplete submissions rejected | Invalid phone/name/zone/line/status/payment rejected | Not executed against staging; stub negative tests prior | BLOCKED | Phase 1.3 stub log |
| ORD-19 | No customer payment collected by website | No payment gateway, no online payment | Static/unit contract passes; E2E not run | PASS (static) / BLOCKED (E2E) | `test-results.log` §A |
| ORD-20 | Frontend `/cart` WhatsApp-only flow | Single `/cart` route; no `/checkout` | Static tests pass; browser E2E not run | PASS (static) / BLOCKED (E2E) | `test-results.log` §A |

## Local-only checks passed

- `npm test`: 217 tests pass, including `orderIdentity.test.mjs`, `orderWorkflow.test.mjs`, `orderReadback.test.mjs`, `catalogInventoryFixes.test.mjs`.
- Prior Phase 1.3 disposable PostgreSQL stub: 25 PASS, 0 failures for UUID insert/retry/reference collision/staff readback/stock trigger. This is not full Supabase.

## Not executed

- Real PostgREST anon INSERT with staging anon key.
- Real browser checkout on `/cart`.
- Real WhatsApp link/Order Desk UI against staging.
- Real invoice print/CSV download in browser.

## Prerequisite

Dedicated non-production PawNest Staging project plus a local frontend run configured with staging URL/anon key only (never production `.env.local`). Also seed a synthetic staging catalogue, opening stock and valid bundle configuration before order tests.
