# Phase 1.4 — Storage API Audit

Date: 2026-12-16
Scope: real Supabase Storage API tests requested; **not executed** because no dedicated staging project exists. No files were uploaded or deleted in production.

## Result

**BLOCKED.** No real Storage API request ran. Earlier Phase 1.2 `storage.objects` SQL stub tests are historical policy simulation only and do not prove real Storage API behavior, signed URLs or upload restrictions.

## Test matrix

| ID | Test description | Expected result | Actual result | Status | Evidence / log reference |
| --- | --- | --- | --- | --- | --- |
| STO-01 | Required buckets exist in staging | `catalog-images` present with intended public/private settings | Not executed — no staging project | BLOCKED | `environment-audit.md` §5 |
| STO-02 | Bucket limits/MIME settings | 5 MiB limit and allowed MIME types applied | Not executed via Storage API | BLOCKED | — |
| STO-03 | Admin upload | Admin can upload allowed synthetic image inside `catalog-images` | Not executed | BLOCKED | — |
| STO-04 | Staff upload behavior | Staff upload permitted only where policy allows (expected denied for catalog management) | Not executed | BLOCKED | — |
| STO-05 | Unauthorized upload denial | Anon/no-role upload denied by Storage API | Not executed | BLOCKED | — |
| STO-06 | Unauthorized private download denial | Private bucket/object cannot be read by anon/staff | Not executed | BLOCKED | — |
| STO-07 | File type restriction | Disallowed MIME type rejected if configured | Not executed | BLOCKED | — |
| STO-08 | File size restriction | Oversize upload rejected at bucket limit | Not executed | BLOCKED | — |
| STO-09 | Signed URL behavior | Signed URL works for authorized flow and is not issued for forbidden object | Not executed | BLOCKED | — |
| STO-10 | Object deletion permissions | Admin delete allowed; staff/anon delete denied | Not executed | BLOCKED | — |
| STO-11 | No accidental public access to private assets | Private storage object has no public URL exposure | Not executed | BLOCKED | — |
| STO-12 | Synthetic data only | No personal/production data uploaded | No uploads occurred | PASS | this file |

## Prerequisite

Dedicated staging project with Storage enabled and a synthetic PNG/WebP fixture. Use only synthetic files and a staging-only anon/service key. Verify policies via real Storage API and public/signed URL requests.
