# PawNest — Legal & Policies CMS Client Handover Guide

> **Status: DEMO-FIRST IMPLEMENTATION — CLIENT INFORMATION PENDING**  
> All five legal policy pages are currently seeded as **Drafts** containing clearly labelled placeholders.  
> **None** of the demo text is published or shown to customers as official policy. Public routes display a neutral information-pending notice until verified content is published by the PawNest owner.

---

## 1. Included Pages & Routes

| Policy | English Route | Status |
| --- | --- | --- |
| Privacy Policy | `/privacy` | Draft (pending client info) |
| Terms & Conditions | `/terms` | Draft (pending client info) |
| Shipping & Delivery Policy | `/shipping-delivery` | Draft (pending client info) |
| Returns, Exchanges & Refunds Policy | `/returns-refunds` | Draft (pending client info) |
| Complaints & Customer Support Policy | `/complaints` | Draft (pending client info) |

While a policy is in **Draft** status:
- Visitors see a clean bilingual notice stating the policy is being finalized, with a link to contact PawNest via WhatsApp or the Contact page.
- Draft text and placeholder markers are **never** exposed to the public.
- Search engines receive `noindex, nofollow`.
- Unpublished legal pages are **not** included in `public/sitemap.xml`.

---

## 2. How to Manage Policies (Owner Only)

> **Access control:** Only accounts with the **Owner / Admin** role (`app_metadata.role = "admin"`) can open **Legal & Policies**, view drafts, edit content, publish changes, view revision history, or restore earlier versions. Staff accounts and public visitors cannot access drafts or history.

### Step A — Open Legal & Policies
1. Sign in to the PawNest Admin Dashboard (`/admin`) using an **Owner / Admin** account.
2. Open the **Legal & Policies** tab (`السياسات القانونية`) in the sidebar.
3. Choose any of the five policies from the list on the side.

### Step B — Edit English & Arabic Content
1. Switch between the **English (LTR)** and **Arabic (RTL)** editor tabs (or review both before publishing).
2. Update the **Title** and **Content** fields with verified business facts.
3. Use the safe Markdown toolbar buttons when needed:
   - `## Heading` for main section titles
   - `### Subheading` for subsections
   - `- Item` for bulleted lists
   - Blank lines to separate paragraphs
   *(Raw HTML and script tags are intentionally blocked and displayed as plain text for security.)*

### Step C — Save Draft
1. Click **Save Draft** to store your changes privately.
2. Saving a draft does **not** affect what customers see on the public website.
3. You can save drafts even while placeholders remain unresolved.

### Step D — Preview (English & Arabic)
1. Click **Preview** to inspect the rendered layout in **English (LTR)** and **Arabic (RTL)**.
2. Check spelling, headings, lists, and readability before publishing.

### Step E — Publish After Verification
Before publishing any policy:
- Confirm all client business details are accurate and verified.
- Replace **every** bracketed placeholder (for example `[CLIENT ...]` or `[مطلوب من العميل ...]`).
- Obtain legal review in Saudi Arabia where appropriate.

Publishing safeguard:
- If either the English or Arabic title/content is empty, or if any placeholder remains, **Publish Changes** is blocked both in the Admin UI **and** at the database level via the `legal_policy_publish` RPC.
- When ready, click **Publish Changes**, read the confirmation dialog, and confirm.
- The published version becomes visible on its public route, removes the `Pending` / `قريبًا` footer cue, and enables normal indexing metadata.

### Step F — Revision History & Safe Restore
1. Scroll to **Revision History** inside the selected policy.
2. Review prior versions (version number, action type, timestamp, actor label).
3. Click **Restore** on a previous version and confirm.
4. Restoring **never overwrites or deletes** existing history—it appends a new `restored` revision record so a full audit trail is always preserved.

---

## 3. Remaining Client Information Required Before Publishing

Please collect and verify the following items with the PawNest owner before replacing demo drafts:

- [ ] **Registered legal business name** (Arabic & English)
- [ ] **Commercial Registration (CR) number** (or official establishment registration details)
- [ ] **VAT registration status** (registered with VAT number, or explicitly not VAT registered)
- [ ] **Official registered business address** in Al Ahsa
- [ ] **Official support phone / WhatsApp number** and **official support email**
- [ ] **Confirmed payment methods** (WhatsApp confirmation / in-store payment only; no online payment gateway currently)
- [ ] **Actual delivery zones, fees, free-delivery thresholds, and realistic delivery windows**
- [ ] **Store pickup rules** (hours, order reference/ID requirements, holding period)
- [ ] **Failed-delivery, wrong-address, delay, and live-animal transport safety procedures**
- [ ] **Actual returns, exchanges, and refunds rules** separately for:
  - Birds & other live animals
  - Tortoises
  - Small ornamental fish
  - Food & consumables
  - Accessories, cages & non-consumables
- [ ] **Damaged/defective/incorrect order reporting window and required proof**
- [ ] **Approved refund method and processing timeline**
- [ ] **Customer-data retention periods** and **confirmed third-party data processors** (hosting, database, email, WhatsApp)
- [ ] **Confirmed complaint response/resolution timeframes** and escalation path
- [ ] **Confirmed production domain** (before updating canonical URLs or sitemap)
- [ ] **Saudi legal counsel review** of final EN & AR wording

---

## 4. Database Migration Reference (Local Only — Not Applied)

The following files were created locally and **have NOT been applied** to production Supabase (`cwpiebaodpgyixpgxxpg`):

- Migration: `supabase/migrations/20261223090000_legal_policies_cms.sql`
- Rollback: `supabase/rollback/20261223090000_legal_policies_cms.rollback.sql`

### Security Summary
- Dedicated tables `public.legal_policies` and `public.legal_policy_revisions` (does **not** reuse `public.site_content`, whose public policy reads all rows).
- RLS enabled on both tables:
  - Public/anon and staff can read **published** policies only (`status = 'published' and published_version > 0`).
  - Drafts and revision history are visible to **Owner / Admin** only (`public.is_admin()`).
  - Direct client writes are restricted to Owner / Admin.
  - Revision history has **no** `UPDATE` or `DELETE` policies (append-only audit trail).
- Owner-only `SECURITY DEFINER` RPCs (`set search_path = public`):
  - `legal_policy_publish(p_slug, p_actor_label)` — blocks empty EN/AR fields or unresolved placeholders via `legal_policy_has_placeholders()`, increments version, publishes, and appends a `published` revision.
  - `legal_policy_restore(p_slug, p_revision_id, p_actor_label)` — copies snapshot content back as a draft and appends a new `restored` revision without mutating prior history.
- All 5 seeded rows start strictly as `status = 'draft'` with `published_version = 0`.

---

## 5. Replacing Demo Content Safely

1. Apply `20261223090000_legal_policies_cms.sql` to Supabase **only when authorized**.
2. Sign in to `/admin` as Owner / Admin and open **Legal & Policies**.
3. For each of the five policies:
   - Replace every bracketed placeholder with verified owner information.
   - Confirm EN and AR versions say the same thing accurately.
   - Click **Save Draft**, then **Preview** both EN (LTR) and AR (RTL).
   - Once legally reviewed and approved, click **Publish Changes**.
4. After the owner provides the final production domain and approves public legal pages, update the canonical site URL and optionally add **published** legal routes to `sitemap.config.ts`.
