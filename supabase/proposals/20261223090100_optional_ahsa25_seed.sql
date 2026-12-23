-- =====================================================================
-- OPTIONAL PROPOSAL ONLY — NOT APPLIED TO PRODUCTION
-- Run ONLY after checking that production promo_codes has no AHSA25 row.
-- This inserts the same values already present in the storefront seed and
-- uses ON CONFLICT DO NOTHING so an existing production rule is never changed.
-- =====================================================================

begin;

insert into public.promo_codes (
  id,
  code,
  label_en,
  label_ar,
  percent,
  max_discount,
  min_subtotal,
  min_quantity,
  starts_at,
  ends_at,
  usage_limit,
  active,
  archived_at,
  notes,
  include_all,
  allow_animals,
  allow_discounted
)
values (
  'promo-ahsa25',
  'AHSA25',
  'Al Ahsa Boutique 25% Savings',
  'خصم بوتيك الأحساء 25%',
  25,
  0,
  150,
  1,
  null,
  null,
  0,
  true,
  null,
  'Optional seed from existing storefront default; verify before applying.',
  true,
  false,
  false
)
on conflict do nothing;

commit;
