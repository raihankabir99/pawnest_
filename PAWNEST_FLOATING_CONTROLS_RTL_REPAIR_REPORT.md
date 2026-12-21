# PAWNEST — Floating Controls RTL/LTR Audit & Repair Report

## 1. Executive Summary
- **Scope**: Frontend-only audit and repair of the floating **WhatsApp button**, **Book a Visit** pill (`src/components/layout/VisitBar.tsx`), and **3D Bird Bot** (`src/components/bot/BirdBotAssistant.tsx`, `src/lib/birdbot-companion.mjs`, `src/lib/birdbot-companion.d.mts`, `src/index.css`) in **English LTR (`dir="ltr"`)** and **Arabic RTL (`dir="rtl"`)**.
- **Supabase / Git / Deployment**: Untouched. No migrations, Edge Functions, database calls, commits, pushes, or deployments were performed.
- **Outcome**: All root causes identified via source inspection and live headless Chromium geometry checks were fixed with minimal, targeted patches. All **321/321** unit/regression tests, TypeScript typecheck, production Vite build, `compile_applet`, and **18 real headless Chromium screenshots** across all 6 required viewports in both EN and AR passed.
- **Final Verdict**: `PASS — RTL/LTR Floating Controls Verified`

---

## 2. Root Causes Identified
1. **RTL Double Reversal in `VisitBar.tsx`**:
   - The container applied inline `style={{ direction: isRtl ? 'rtl' : 'ltr' }}` **and** conditionally reversed JSX child order (`isRtl ? [WhatsApp, Link] : [Link, WhatsApp]`).
   - In Arabic (`dir="rtl"`), flex layout reversed the already-reversed children, placing WhatsApp on the **inner (right)** side and Book a Visit on the **outer (left)** corner.
2. **Collapsed Pill Tailwind Cascade Conflict in `VisitBar.tsx`**:
   - Base classes included `max-w-[220px] px-4` unconditionally before appending `max-w-0 px-0` when collapsed. In compiled CSS cascade order, `max-w-[220px]` and `px-4` won, leaving the invisible (`opacity: 0`) pill occupying `118px` (EN) / `98px` (AR) of dead horizontal space.
3. **Desktop `--visit-bar-height` Unset Fallback in `src/index.css`**:
   - Desktop `.birdbot-launcher` (`@media (min-width: 640px)`) used `bottom: max(1.5rem, calc(var(--visit-bar-height, 0px) + 0.75rem))`. Because `--visit-bar-height` is never written by JS, desktop CSS initially placed the Bird Bot at `bottom: 24px`, colliding with WhatsApp (`bottom: 16px`, height `48px`, top `64px`) before JS repositioned it (and in `prefers-reduced-motion: reduce` static mode).
4. **Conflicting `touch-action` Rule on `.birdbot-button`**:
   - `src/index.css` declared `touch-action: none;` on line 941 and immediately overwrote it with `touch-action: manipulation;` on line 953, interfering with touch dragging.
5. **Mobile Bird Bot Autonomous Roaming & Obstruction Hiding**:
   - `COMPANION_DEFAULTS.mobileMovement` defaults to `true`, allowing mobile (`<= 640px`) viewports to start autonomous flights/walks/peeks/jitter away from the extreme home corner.
   - `perchAtHome()` called `findPerch({ ...options, scales: [1] })` and passed `perch.hidden` to `setPerchHidden()`, hiding the mobile Bird Bot whenever cards, imagery, or VisitBar crowded narrow viewports (`360px–430px`). `endDrag()` also hid the bird on a blocked drop.
6. **Desktop `1366×768` Bird Bot Drifting Into the Center of the Hero (Caught by Real Browser Verification)**:
   - On `1366×768`, `findPerch()` treated the decorative Hero arch `<img>` (`main img`) as an impassable wall, climbed the outer column, and slid horizontally into the middle of the Hero (`EN: x=618..714`, `AR: x=652..748`), even though the extreme corner above WhatsApp had **zero** overlapping interactive controls (`controls: []`).
   - Using `window.innerWidth` instead of `document.documentElement.clientWidth` also introduced a `15px` scrollbar offset on desktop LTR relative to `fixed end-4`.

---

## 3. Files Modified & Added
- **`src/components/layout/VisitBar.tsx`** — Single DOM order `[<Link>Book a Visit</Link>, <a>WhatsApp</a>]`; removed redundant `style={{ direction }}` and duplicate RTL branch; resolved Tailwind `max-w-0 px-0` cascade conflict; toggled `gap-2`/`gap-0` based on `pillVisible`.
- **`src/index.css`** — Added shared `:root` floating corner/stacking custom properties (`--floating-corner-inset`, `--floating-corner-inset-narrow`, `--floating-corner-inset-desktop`, `--floating-whatsapp-size`, `--floating-stack-gap`, `--birdbot-mobile-bottom`, `--birdbot-desktop-bottom`); updated mobile and desktop `.birdbot-launcher` rules to use these tokens; removed duplicate `touch-action: manipulation;` override on `.birdbot-button`.
- **`src/lib/birdbot-companion.mjs`** — Added pure helper `mobileHomeCornerPoint(input)` computing the exact extreme safe mobile corner above WhatsApp with safe-area inset support while preserving `homePointForCorner()` and `resolveBirdPolicy()` backwards compatibility.
- **`src/lib/birdbot-companion.d.mts`** — Added TypeScript signature for `mobileHomeCornerPoint`.
- **`src/components/bot/BirdBotAssistant.tsx`** — Anchored mobile (`<= 640px`) viewports strictly to `mobileHomeCornerPoint()` with no autonomous roaming and no obstruction hiding (`perchAtHome`, `frame`, `endDrag`, `relocateOffContent`, `settleCheck`, `guard`); anchored desktop (`> 640px`) corner fallback to `desktopCornerAnchorPoint()` using `document.documentElement.clientWidth` when `findPerch()` slides outside the active corner band and the extreme corner is clear of interactive controls; updated `bubbleSide` immediately on language switch.
- **`src/lib/floatingControlsRtl.test.mjs`** *(added)* — 4 regression tests covering VisitBar single DOM order/collapse classes, CSS tokens/`touch-action`, BirdBot mobile anchoring/GLB/interaction invariants, and exact viewport geometry math across all 6 viewports × LTR/RTL + safe-area insets.

---

## 4. English LTR Behavior
- **WhatsApp**: Fixed at bottom-right extreme corner (`end-4` = `right: 16px`, `bottom: max(1rem, env(safe-area-inset-bottom))`, `48×48px`).
- **Book a Visit pill**: Expands inward (to the left of WhatsApp) with `8px` gap (`en-390x844`: pill `200..318`, WhatsApp `326..374`); collapses to `0px` width (`opacity: 0`, `px-0`, `gap-0`).
- **3D Bird Bot**: Fixed in bottom-right corner zone stacked cleanly above WhatsApp with zero overlap (`12px` vertical gap on mobile `360–430px`, `24px` on `1366×768`, `48px` on `768×1024` and `1920×1080`).

## 5. Arabic RTL Behavior
- **WhatsApp**: Fixed at bottom-left extreme corner (`end-4` = `left: 16px`, `bottom: max(1rem, env(safe-area-inset-bottom))`, `48×48px`).
- **Book a Visit pill**: Mirrors naturally with zero double reversal — expands inward (to the right of WhatsApp) with `8px` gap (`ar-390x844`: WhatsApp `16..64`, pill `72..170`); collapses to `0px` width (`opacity: 0`, `px-0`, `gap-0`).
- **3D Bird Bot**: Mirrors to bottom-left corner zone stacked cleanly above WhatsApp with zero overlap and identical vertical spacing to LTR.
- **Bubble Side**: Initializes to `'right'` in AR (opens inward right) and `'left'` in EN (opens inward left).

---

## 6. Mobile Bird Bot Anchoring & Safety
- **Extreme Corner Anchoring**: On `viewportWidth <= 640px`, `mobileHomeCornerPoint()` locks the Bird Bot to the active reading-direction corner (`bottom-right` in EN, `bottom-left` in AR) inside safe-area bounds (`sideInset = 12px` at `<= 380px`, `16px` at `381–640px`; `bottomOffset = max(16, safeBottom) + 48 + 12`).
- **Fixed Size**: Existing sizes preserved (`76px` at `<= 380px`, `84px` at `381–639px`, `96px` at `>= 640px`). Zero scroll-based resizing, shrinking, or movement.
- **No Autonomous Roaming**: Mobile `frame()` defers autonomous hops/walks/peeks/jitter so the bird never wanders away from its home corner.
- **Never Hidden by Temporary Obstruction**: Mobile `perchAtHome()`, `endDrag()`, `relocateOffContent()`, and `guard` never call `setPerchHidden(true)` due to cards, imagery, or floating controls.
- **GLB & Interactions Preserved**: `public/models/birdbot.glb` (993,000 bytes), all 17 animations, tap/Aseel chat activation, drag (`touch-action: none` restored), double-tap corner return, no-placeholder-before-load (`if (!threeReady || threeFailed) return;`), hidden-on-failure, zero `new Audio()` / `speechSynthesis`.

---

## 7. Live Browser Verification Matrix (Headless Chromium + SwiftShader WebGL)
All measurements captured from the built `dist/` bundle via `/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell` (CDP over WebSocket). Bird Bot GLB rendered (`is-revealed`, `visibility: visible`, `canvas.is-ready: true`) in **100%** of runs.

| Lang | Viewport | `dir` | Overflow | Pill Collapsed Width | WhatsApp Rect (`l,t..r,b`) | Bird Bot Rect (`l,t..r,b`) | Vertical Gap | Overlap | Screenshot |
|---|---|---|---|---:|---|---|---:|---|---|
| EN | `360×800` | `ltr` | No | `0px` | `296,736..344,784` | `272,648..348,724` | `12px` | No | `artifacts/rtl-audit/en-360x800.png` |
| EN | `390×844` | `ltr` | No | `0px` | `326,780..374,828` | `290,684..374,768` | `12px` | No | `artifacts/rtl-audit/en-390x844.png` |
| EN | `430×932` | `ltr` | No | `0px` | `366,868..414,916` | `330,772..414,856` | `12px` | No | `artifacts/rtl-audit/en-430x932.png` |
| EN | `768×1024` | `ltr` | No | `0px` | `689,960..737,1008` | `639,816..735,912` | `48px` | No | `artifacts/rtl-audit/en-768x1024.png` |
| EN | `1366×768` | `ltr` | No | `0px` | `1287,704..1335,752` | `1231,584..1327,680` | `24px` | No | `artifacts/rtl-audit/en-1366x768.png` |
| EN | `1920×1080` | `ltr` | No | `0px` | `1841,1016..1889,1064` | `1791,872..1887,968` | `48px` | No | `artifacts/rtl-audit/en-1920x1080.png` |
| AR | `360×800` | `rtl` | No | `0px` | `16,736..64,784` | `12,648..88,724` | `12px` | No | `artifacts/rtl-audit/ar-360x800.png` |
| AR | `390×844` | `rtl` | No | `0px` | `16,780..64,828` | `16,684..100,768` | `12px` | No | `artifacts/rtl-audit/ar-390x844.png` |
| AR | `430×932` | `rtl` | No | `0px` | `16,868..64,916` | `16,772..100,856` | `12px` | No | `artifacts/rtl-audit/ar-430x932.png` |
| AR | `768×1024` | `rtl` | No | `0px` | `16,960..64,1008` | `18,816..114,912` | `48px` | No | `artifacts/rtl-audit/ar-768x1024.png` |
| AR | `1366×768` | `rtl` | No | `0px` | `16,704..64,752` | `24,584..120,680` | `24px` | No | `artifacts/rtl-audit/ar-1366x768.png` |
| AR | `1920×1080` | `rtl` | No | `0px` | `16,1016..64,1064` | `18,872..114,968` | `48px` | No | `artifacts/rtl-audit/ar-1920x1080.png` |

---

## 8. Scroll Lock, Expanded Pill & Secondary Route Checks
- **Mid-Scroll Fixed Lock (`scrollY = 450`)**:
  - `en-390x844-scrolled.png`: WhatsApp unchanged (`326,780`), Bird Bot unchanged (`290,684`).
  - `ar-390x844-scrolled.png`: WhatsApp unchanged (`16,780`), Bird Bot unchanged (`16,684`).
- **Expanded Book a Visit Pill (`opacity: 1` after 6000ms timer)**:
  - `en-390x844-pill-expanded.png`: WhatsApp `326..374`, Pill `200..318` (inward left, `8px` gap).
  - `ar-390x844-pill-expanded.png`: WhatsApp `16..64`, Pill `72..170` (inward right, `8px` gap).
- **Secondary Storefront Routes (Arabic Mobile `390×844`)**:
  - `/shop` (`ar-390x844-shop.png`): `rev=true`, `vis=visible`, WhatsApp `16,780`, Bird Bot `16,684`, overflow `false`.
  - `/birds` (`ar-390x844-birds.png`): `rev=true`, `vis=visible`, WhatsApp `16,780`, Bird Bot `16,684`, overflow `false`.

---

## 9. Live EN ↔ AR Toggle Verification (No Page Reload)
Tested at `1366×768` by clicking the navbar language switcher (`"ع"` / `"EN"`):
- **Initial EN (`dir="ltr"`)**: WhatsApp `1287,704..1335,752`, Bird Bot `1231,584..1327,680`, `is-revealed: true`.
- **After `"ع"` → AR (`dir="rtl"`)**: WhatsApp `16,704..64,752`, Bird Bot `24,584..120,680`, `is-revealed: true`.
- **After `"EN"` → EN (`dir="ltr"`)**: WhatsApp `1287,704..1335,752`, Bird Bot `1231,584..1327,680`, `is-revealed: true`.

---

## 10. Before vs. After (Desktop `1366×768` Hero)
- **Before fix (first browser pass)**:
  - EN `1366×768`: Bird Bot parked at `618,560..714,656` (dead center of Hero); collapsed pill still occupied `118px`.
  - AR `1366×768`: Bird Bot parked at `652,560..748,656` (dead center of Hero); collapsed pill still occupied `98px`.
- **After fix (second browser pass, after `2.9s` settle window)**:
  - EN `1366×768`: Bird Bot anchored at `1231,584..1327,680` (bottom-right corner, `24px` above WhatsApp); collapsed pill `0px`.
  - AR `1366×768`: Bird Bot anchored at `24,584..120,680` (bottom-left corner, `24px` above WhatsApp); collapsed pill `0px`.

---

## 11. Positioning Architecture & Shared Tokens
- `src/App.tsx` mounts `<VisitBar />`, `<BirdBotAssistant />`, and `<ChatBot />` as top-level siblings of `<main id="main">` — never inside Hero or scrollable sections.
- No `transform`, `filter`, `perspective`, or `contain` ancestor breaks `position: fixed`.
- Stacking order preserved: page content (`z-auto`), mobile compare tray (`z-[35]`), `VisitBar` (`z-[41]`), `BirdBotAssistant` (`z-[42]`), `ChatBot` (`z-[60]`).
- Shared CSS custom properties in `:root` keep mobile/desktop corner spacing and WhatsApp clearance synchronized between CSS and JS.

---

## 12. Quality Gates Results
- `npm run typecheck` (`tsc --noEmit`): **PASS** (0 errors)
- `npm test`: **PASS** (**321/321** pass, 0 fail — 317 existing + 4 new in `src/lib/floatingControlsRtl.test.mjs`)
- `npm run build` (`tsc --noEmit && vite build`): **PASS** (built in 9.04s)
- `compile_applet`: **PASS** (`Build succeeded - the applet is compiled`)
- `lint_applet`: **NOT CONFIGURED** (`package.json` has no `"lint"` script; exit code 1: `Script not found "lint"`)

---

## 13. Unchanged Systems & Scope Compliance
- Hero layout/content, Navbar, Footer, Shop, ProductDetail, Birds, Cart, Checkout, Contact, Care Journal, Gallery, Admin, and Supabase client/schema/migrations/Edge Functions were **not** modified.
- `VisitBar` visual design, colors, icon, `6000ms` / `4000ms` / `22000ms` pill cycle, and `/admin` suppression remain unchanged.
- No temporary test harnesses were committed into `src/`.

---

## 14. Known Residual Notes
- `package.json` still has no `"lint"` script (`lint_applet` exits 1 with `Script not found "lint"`).
- On EN desktop (`768px`, `1366px`, `1920px`), the browser vertical scrollbar sits on the right (`15px`), so `end-4` aligns `16px` from the scrollbar inner edge (`31px` from outer window width), while AR RTL places the vertical scrollbar on the right and `end-4` at `16px` from the left edge. Both align cleanly inside `document.documentElement.clientWidth`.
- Screenshots were captured in headless Chromium SwiftShader; verify once visually on physical iOS Safari (for notch/home-indicator `env(safe-area-inset-bottom)`) before public launch if not already tested on device.

---

## 15. Final Verdict
`PASS — RTL/LTR Floating Controls Verified`
