# PawNest — Phase 1 Read-Only Website, Legal & Compliance Audit Report

**Status:** Read-only audit complete (no source code, database, migration, or production changes applied).  
**Workspace note:** `/app/applet` is a synced repository snapshot without `.git` history and without `.env`/`.env.local` credentials. Live Supabase database state, applied migration status, branch/commit history, and hosting environment variables cannot be verified directly from this container.

---

## 1. Existing Features & Architecture
- **Frontend:** React 18 + Vite 5 + TypeScript + Tailwind CSS 3 + React Router 6 (`src/App.tsx`). Code-split routes with `lazyWithRetry` and `RouteErrorBoundary`.
- **Public routes (14):** `/`, `/shop`, `/product/:id`, `/birds`, `/birds/:id`, `/journal`, `/journal/:slug`, `/gallery`, `/cart`, `/wishlist`, `/about`, `/contact`, `/unsubscribe`, `*` (`NotFound`).
- **Admin Dashboard (`/admin/*`):** 16 owner/staff sections in `src/components/admin/AdminNav.tsx` (`overview`, `desk`, `delivery`, `marketing`, `newsletter`, `products`, `moderation`, `storefront`, `content`, `bot`, `mascot`, `staff`, `settings`, `analytics`, `activity`, `backup`).
- **Two-Role Auth Model (`src/lib/roles.mjs` + `20261212180000_two_role_access.sql`):** Roles live in Supabase `auth.users.app_metadata.role` (`admin` = owner, `staff` = shop team). Staff only see `desk` and `orders`. No customer login/accounts exist.
- **Existing CMS Infrastructure (`src/lib/contentCms.ts` + `20261214130000_content_and_system.sql`):**
  - `public.store_settings` — global JSON settings row (public read, admin write).
  - `public.site_content` — single global JSON row for About/brand copy (public read `using (true)`, admin write). **No draft/published status and no revision history.**
  - `public.care_articles` & `public.faq_entries` — bilingual rows with `status in ('draft', 'published')`, RLS hiding drafts from public visitors, admin-only writes.
  - `public.activity_log` — append-only audit trail (staff insert, admin select, no update/delete).
- **Order & Inquiry Workflows:** Guest checkout on `/cart` via `order_draft_submit` RPC + WhatsApp handoff (`wa.me`), Delivery and Store Pickup options, promo code reservation (`src/lib/promoCodes.ts`), live birds inquiry-only (`/birds/:id`). No online payment gateway, QR, or card capture exists.
- **Newsletter & Unsubscribe:** `NewsletterForm.tsx` + `/unsubscribe` route + `supabase/functions/newsletter-send/index.ts` (uses **Resend** API `https://api.resend.com/emails` with token unsubscribe links).
- **Supabase Artifacts (local snapshot):** 19 migrations in `supabase/migrations/`, 2 rollback scripts in `supabase/rollback/`, 1 unapplied review file (`supabase/review/20261213_remove_vet_clinics_NOT_APPLIED.sql`), 3 Edge Functions (`newsletter-send`, `staff-admin`, dormant `paw-nest-intake`), and 1 storage bucket (`catalog-images`). All inspected tables enable RLS.
- **i18n / RTL:** English LTR and Arabic RTL (`LocaleContext.tsx`, `src/i18n/translations.ts`, `src/i18n/ar.ts`, `src/i18n/contentAr.ts`, pre-paint RTL script in `index.html`). Recent floating-controls RTL audit passed across all 6 viewports (`PAWNEST_FLOATING_CONTROLS_RTL_REPAIR_REPORT.md`).
- **Build & Tests:** `npm run typecheck`, `npm test` (`node --test src/lib/*.test.mjs`, 321 tests), `npm run build` (`tsc --noEmit && vite build`). `public/_redirects` configures SPA fallback for Cloudflare Pages. `package.json` has **no** `lint` script.
- **Cookies & Tracking:** Zero `document.cookie` usage in `src/`. `localStorage`/`sessionStorage` store language, cart, wishlist, caches, and bot/session state. `src/lib/analytics.ts` is a passive adapter (`dataLayer`, `gtag`, `va`) with no bundled third-party tracker in `index.html`.

---

## 2. Missing Features
- **No Legal Routes:** Missing `/privacy`, `/terms`, `/shipping-delivery`, `/returns-refunds`, and `/complaints`.
- **No Legal CMS / Revision History:** No `Legal & Policies` section in `AdminNav.tsx` or `roles.mjs`; no `legal_policies` or `legal_policy_revisions` tables; no preview/publish/restore workflow for legal content.
- **No Verified Business / Regulatory Fields:** `store_settings` and `SHOWROOM` contain no Commercial Registration (CR) number, issuing authority, legal entity name, VAT status, or VAT registration number.
- **No Complaints Workflow Link / Page:** No dedicated Complaints & Customer Support policy page.

---

## 3. Broken, Decorative, or Misleading Links
- **HIGH — Decorative Non-Links in Footer (`src/components/layout/Footer.tsx:151–153`):** `Shipping & returns`, `Privacy`, and `Terms` are rendered as plain `<span>` elements instead of clickable `<Link>` components.
- **MEDIUM — Public Admin Link in Storefront Footer (`src/components/layout/Footer.tsx:154`):** Direct `<Link to="/admin">` is exposed to every storefront visitor inside the customer footer.
- **LOW — Decorative Pills (`SHOWROOM_FOOTER_PILLS`):** Rendered as non-interactive rounded `<span>` badges inside the brand column.

---

## 4. Legal, Privacy & Content Consistency Gaps (Unconfirmed Live Claims)
| Severity | Location | Live Website Claim | Risk / Issue |
|---|---|---|---|
| **Critical** | `src/i18n/translations.ts:460`, `src/i18n/ar.ts:395` | `"Prices include VAT."` / `"الأسعار تشمل ضريبة القيمة المضافة."` | No VAT registration number or confirmed VAT status exists anywhere in the repo. |
| **Critical** | `src/i18n/translations.ts:560`, `src/i18n/ar.ts:469` | `"Your details are used only to arrange the visit and are never shared."` | Misleading if third-party processors handle data (Supabase, Resend, hosting/CDN, WhatsApp, optional AI endpoint). |
| **Critical** | `src/i18n/contentAr.ts:565–566` (and Aseel KB) | `"Unopened care products and habitats can be returned within seven days with the receipt. Live birds are not returnable..."` | Unconfirmed return window and live-animal exception stated as live policy. Does not separately address tortoises, small fish, consumables, or sick/injured/DOA arrivals. |
| **High** | `src/lib/meta.ts:170`, `src/i18n/contentAr.ts:555–556` | `paymentAccepted: 'Cash, mada, bank transfer'` (vs. Footer: `"arranged via WhatsApp or in the showroom"`) | Inconsistent specificity across JSON-LD, Aseel KB, and Footer; owner must confirm exact accepted methods (note: no online gateways). |
| **High** | `src/i18n/contentAr.ts:552` | `"we deliver supplies and habitats across Al Ahsa, Dammam, Khobar and Riyadh, with free delivery on larger orders."` | Must match actual configured delivery zones, fees, free-delivery thresholds, and realistic timeframes. |
| **High** | `src/data/content.ts:204,211,225`, `src/i18n/contentAr.ts:559` | `"standing agreement with an avian veterinarian"`, `"14-day post-handover consultation"`, `"blood and feather analysis"`, `"licensed breeders only"`, `"Two calls in the first month, and lifetime WhatsApp support"` | Operational/health guarantees must be confirmed before incorporating into Terms or Policies. |
| **High** | `Footer.tsx`, `index.html`, `src/lib/showroom.ts` | Missing legally registered business name, CR number, and issuing authority | Required for Saudi e-commerce transparency once confirmed by owner. |
| **Medium** | `src/lib/showroom.ts:32` | `care@pawnest.sa` & `+966 59 204 9741` | Must confirm both are the official monitored customer-service channels and confirm opening hours. |
| **Medium** | `src/components/newsletter/NewsletterForm.tsx` | Consent text mentions updates & unsubscribe link | Must align with actual data retention, Resend processing, and unsubscribe timeline. |

---

## 5. Footer Design & Usability Problems
- **Non-clickable policy labels** (`<span>` tags in bottom bar).
- **Missing dedicated `Customer Support` and `Legal & Policies` columns.**
- **Repeated/cluttered navigation:** Wishlist and Cart are already in Navbar; `SHOWROOM_FOOTER_PILLS` add visual weight without interactivity; `/admin` sits alongside customer links.
- **Unverified identity:** Copyright line prints `© 2026 PawNest — All rights reserved` with no legal entity/CR line.
- **Test coupling to preserve in Step 6:** `src/lib/catalogAdmin.test.mjs` asserts that `Footer.tsx` uses `useStoreSettings`, renders `settings.openingHours`, and does not contain `PAYMENTS|Apple Pay|Mastercard|VISA`.

---

## 6. Admin Dashboard Limitations
- `ContentStudio.tsx` only manages `articles`, `about`, and `faq` — no legal policy editor.
- No revision history table or restore flow exists for `site_content`, `care_articles`, or `faq_entries`.
- No pre-publish legal confirmation warning or draft-only preview for legal policies.
- `AdminNav.tsx` and `src/lib/roles.mjs` must restrict publishing/restoring legal policies to `admin` (owner) only, keeping `staff` limited to `desk` and `orders`.

---

## 7. Database & Security Risks (Read-Only Assessment)
- **Live DB unverified in container:** No Supabase credentials exist in `/app/applet`, so applied migrations, live RLS policies, active Edge Function deployments, and secrets cannot be inspected here.
- **Draft exposure risk if reusing `site_content`:** `public.site_content` has `using (true)` public select policy — **do NOT store draft legal policies inside `site_content`**. Dedicated `legal_policies` + `legal_policy_revisions` tables with strict RLS (`status = 'published' or public.is_admin()` for `legal_policies`, `public.is_admin()` only for `legal_policy_revisions`) are required.
- **Dormant Edge Function:** `supabase/functions/paw-nest-intake/index.ts` is marked `DO NOT DEPLOY` locally; verify in the live Supabase dashboard that it is not deployed.
- **Client env bundling:** `vite.config.ts` uses `envPrefix: ['VITE_', 'SUPABASE_URL', 'SUPABASE_ANON_KEY']`, keeping service-role keys strictly server-side.
- **Public `/admin` footer link:** Removing it reduces casual discovery (auth/RLS remains the real protection).

---

## 8. Mobile & Arabic RTL Problems
- No horizontal overflow or floating-controls RTL issues remain after the previous repair (`PAWNEST_FLOATING_CONTROLS_RTL_REPAIR_REPORT.md`).
- **Footer mobile ergonomics:** Current stacked footer has 4 grids + newsletter/payments block + wrapped bottom bar; tightening into concise, well-spaced sections will improve 360px–430px readability and reduce scroll height.
- **Upcoming Legal Pages:** Must use `dir` inheritance (RTL for AR with Cairo font, LTR for EN), readable line lengths, clear heading hierarchy, and safe bottom padding above floating controls.

---

## 9. SEO Problems
- **CRITICAL — Placeholder Domain in `public/robots.txt` & `public/sitemap.xml`:** Both reference `https://pawnest.example/...` instead of the real production domain (`VITE_SITE_URL` is blank in `.env.example`).
- **Missing Legal URLs in Sitemap:** Once published, `/privacy`, `/terms`, `/shipping-delivery`, `/returns-refunds`, and `/complaints` should be added to the sitemap config (`sitemap.config.*`) using the confirmed production domain.
- **JSON-LD Consistency (`src/lib/meta.ts`):** `localBusinessJsonLd` hardcodes `paymentAccepted: 'Cash, mada, bank transfer'` and `areaServed` including `Saudi Arabia` — verify both with the owner before launch.

---

## 10. Prioritized Recommendations
1. **P0 (Blocker — Client Confirmation):** Collect confirmed business, CR, VAT, payment, delivery, returns/live-animal, and privacy answers before writing or publishing any legal policy (see `PAWNEST_CLIENT_LEGAL_QUESTIONNAIRE.md`).
2. **P0 (Security / Architecture):** Design and approve minimal additive Supabase migration for `legal_policies` + `legal_policy_revisions` with strict RLS (public reads published only; admin-only writes/publish/restore; never expose drafts).
3. **P1 (Compliance & Consistency):** Remove or update unconfirmed VAT, `"never shared"`, 7-day return, delivery zone, and payment claims across `translations.ts`, `ar.ts`, `contentAr.ts`, `meta.ts`, and Aseel KB once owner confirms facts.
4. **P1 (Legal Pages & Admin CMS):** Add `/privacy`, `/terms`, `/shipping-delivery`, `/returns-refunds`, `/complaints` + Admin `Legal & Policies` CMS with bilingual editors, draft/publish status, preview, pre-publish warning, validation, audit metadata, and revision history/restore.
5. **P1 (Footer Optimization):** Reorganize Footer into the 5 requested sections with real clickable `<Link>`s, remove decorative non-links and `/admin` link from consumer footer, preserve `useStoreSettings` / `openingHours` and brand palette.
6. **P2 (SEO):** Set real `VITE_SITE_URL`, regenerate `sitemap.xml` and `robots.txt` with real production domain and published legal routes.
7. **P3 (Tooling):** Optionally add a `lint` script to `package.json`.
