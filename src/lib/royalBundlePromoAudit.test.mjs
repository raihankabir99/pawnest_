import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  addBundleLineSafely,
  bundleCanBeAdded,
  bundleIsVisible,
  moveBundleInclude,
  normaliseBundleIncludes,
} from './promotions.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (relative) => fs.readFileSync(path.join(ROOT_DIR, relative), 'utf8');

const BUNDLE = {
  id: 'royal-starter-bundle',
  enabled: true,
  visible: true,
  campaignEndsAt: null,
};

test('bundle enabled, public visibility, and expiry are separate purchase guards', () => {
  assert.equal(bundleIsVisible(BUNDLE), true);
  assert.equal(bundleIsVisible({ ...BUNDLE, visible: false }), false);
  assert.equal(bundleIsVisible({ ...BUNDLE, visible: undefined }), true);

  assert.equal(bundleCanBeAdded({ ...BUNDLE, enabled: false }), 'disabled');
  assert.equal(bundleCanBeAdded({ ...BUNDLE, visible: false }), 'hidden');
  assert.equal(
    bundleCanBeAdded({ ...BUNDLE, campaignEndsAt: '2024-01-01T00:00:00Z' }, Date.parse('2026-01-01T00:00:00Z')),
    'expired',
  );
  assert.equal(bundleCanBeAdded(BUNDLE), 'ok');

  const hidden = addBundleLineSafely([], { ...BUNDLE, visible: false });
  assert.equal(hidden.status, 'hidden');
  assert.equal(hidden.next.length, 0);

  const disabled = addBundleLineSafely([], { ...BUNDLE, enabled: false });
  assert.equal(disabled.status, 'disabled');
  assert.equal(disabled.next.length, 0);

  const added = addBundleLineSafely([], BUNDLE);
  assert.equal(added.status, 'added');
  assert.equal(added.next.length, 1);
});

test('included items use stable IDs and preserve both languages without matching English text', () => {
  const fallback = [
    { id: 'default-a', en: 'Default A', ar: 'افتراضي أ' },
    { id: 'default-b', en: 'Default B', ar: 'افتراضي ب' },
  ];

  const normalised = normaliseBundleIncludes(
    [
      { id: 'royal-include-cage', en: 'Cage', ar: 'قفص' },
      { en: 'Legacy item', ar: 'عنصر قديم' },
      { id: 'royal-include-cage', en: 'Duplicate', ar: 'مكرر' },
    ],
    fallback,
  );
  assert.equal(normalised[0].id, 'royal-include-cage');
  assert.equal(normalised[0].ar, 'قفص');
  assert.equal(normalised[1].id, 'bundle-item-2');
  assert.equal(normalised[1].ar, 'عنصر قديم');
  assert.notEqual(normalised[2].id, normalised[0].id);

  // Editing English text must not touch the Arabic value.
  const edited = { ...normalised[0], en: 'New English text' };
  assert.equal(edited.ar, 'قفص');
  assert.equal(edited.id, 'royal-include-cage');

  // Explicit empty list stays empty; only missing data uses defaults.
  assert.deepEqual(normaliseBundleIncludes([], fallback), []);
  assert.deepEqual(
    normaliseBundleIncludes(undefined, fallback).map((item) => item.id),
    ['default-a', 'default-b'],
  );

  const moved = moveBundleInclude(normalised, 0, 'down');
  assert.deepEqual(
    moved.map((item) => item.id),
    [normalised[1].id, normalised[0].id, normalised[2].id],
  );
  assert.deepEqual(
    moveBundleInclude(normalised, 2, 'down').map((item) => item.id),
    normalised.map((item) => item.id),
  );
});

test('mergeWithDefaults preserves explicit empty lists, zero prices, and disabled switches', () => {
  const configSrc = read('src/lib/storefrontConfig.ts');
  assert.match(configSrc, /normaliseBundleIncludes\(rawBundle\.includes, DEFAULT_ROYAL_BUNDLE\.includes\)/);
  assert.match(configSrc, /Array\.isArray\(raw\.promoCodes\)\s*\?\s*raw\.promoCodes\s*:\s*DEFAULT_PROMO_CODES/);
  assert.match(configSrc, /enabled: rawBundle\.enabled !== false/);
  assert.match(configSrc, /visible: rawBundle\.visible !== false/);
  assert.match(configSrc, /price: numberOr\(rawBundle\.price, DEFAULT_ROYAL_BUNDLE\.price\)/);
  assert.match(configSrc, /compareAt: numberOr\(rawBundle\.compareAt, DEFAULT_ROYAL_BUNDLE\.compareAt\)/);
  assert.match(configSrc, /offersSectionVisible: raw\.offersSectionVisible !== false/);
  assert.match(configSrc, /promoVisible: raw\.promoVisible !== false/);
  assert.doesNotMatch(configSrc, /raw\.royalBundle\?\.price \?\? DEFAULT_ROYAL_BUNDLE\.price\) \|\|/);
  assert.doesNotMatch(configSrc, /raw\.promoCodes\.length > 0/);
  assert.doesNotMatch(configSrc, /includes\.length > 0/);
});

test('Offers section derives public promo display from authoritative rules and respects visibility controls', () => {
  const src = read('src/components/home/OffersSection.tsx');
  assert.match(src, /findPromoRule\(promoRules, royalBundle\.promoCode/);
  assert.doesNotMatch(src, /royalBundle\.promoCodes/);
  assert.doesNotMatch(src, /\?\?\s*25/);
  assert.doesNotMatch(src, /\?\?\s*150/);
  assert.match(src, /if \(offersSectionVisible === false\) return null;/);
  assert.match(src, /promoVisible !== false/);
  assert.match(src, /bundleIsVisible\(royalBundle\)/);
  assert.match(src, /const bundleUnavailable = bundleExpired \|\| !bundleEnabled;/);
  assert.match(src, /key=\{item\.id\}/);
  assert.match(src, /Live animals are excluded\./);
  assert.match(src, /Already discounted products are excluded\./);
  assert.match(src, /Bundles are excluded\./);

  // Approved "Offer ended" wording and disabled styling remain in the expiry pill and button.
  const offerEnded = src.match(/\{ en: 'Offer ended', ar: 'انتهى العرض' \}/g) ?? [];
  assert.equal(offerEnded.length, 2);
  assert.match(src, /cursor-not-allowed bg-ivory\/15 text-ivory\/45/);
});

test('Admin storefront controls cover visibility, bilingual includes, and honest save status', () => {
  const src = read('src/components/admin/StorefrontControls.tsx');
  assert.match(src, /Bundle Enabled/);
  assert.match(src, /Bundle Public Visibility/);
  assert.match(src, /Offers Section Visibility/);
  assert.match(src, /Promo Public Visibility/);
  assert.match(src, /Availability Label \(AR\)/);
  assert.match(src, /moveBundleInclude/);
  assert.match(src, /addInclude/);
  assert.match(src, /removeInclude/);
  assert.match(src, /Delete item/);
  assert.match(src, /Linked Promo Code \(public display only\)/);
  assert.match(src, /Published globally to Supabase/);
  assert.match(src, /Saved locally on this device only/);
  assert.match(src, /Newer storefront settings were published from another device/);
  assert.match(src, /Reload latest/);
  assert.match(src, /Bundle price must be a number greater than 0/);
  assert.match(src, /Campaign expiry date is invalid/);
  assert.doesNotMatch(src, /Add Promo Code/);
  assert.doesNotMatch(src, /setPromoCodes/);
  assert.doesNotMatch(src, /includesText/);
});

test('Cart blocks hidden, disabled, and expired bundle lines from checkout', () => {
  const src = read('src/pages/Cart.tsx');
  assert.match(src, /royalBundle\.visible === false/);
  assert.match(src, /!royalBundle\.enabled/);
  assert.match(src, /isCampaignExpired\(royalBundle\.campaignEndsAt\)/);
  assert.match(src, /is no longer available/);
});

test('Promo rules keep an intentionally empty list and report publish failures honestly', () => {
  const src = read('src/lib/promoCodes.ts');
  assert.match(src, /driver\.read<PromoRule\[\] \| null>\(STORAGE_KEYS\.promoCodes, null\)/);
  assert.doesNotMatch(src, /stored\.length === 0\) return \[SEED\]/);
  assert.match(src, /A successful database read is authoritative, including an empty list/);
  assert.match(src, /persist\(rules\);/);
  assert.match(src, /export async function savePromoRule/);
  assert.match(src, /await pushPromoRule\(draft\)/);
  assert.match(src, /if \(childError\) return \{ ok: false/);
  assert.match(src, /remoteMs > localMs \+ 1000/);
  assert.match(src, /Saved locally only; publishing to Supabase failed/);

  const manager = read('src/components/admin/PromoManager.tsx');
  assert.match(manager, /single source for eligibility, discount, dates, usage limits, minimums, and exclusions/);
  assert.match(manager, /Effective rules: bundles are always excluded/);
  assert.match(manager, /Published globally to Supabase/);
  assert.match(manager, /Saved locally on this device only\. Click Save code to retry publishing/);
});

test('server bundle visibility and expiry migration is proposed outside auto-applied migrations', () => {
  const proposalPath = 'supabase/proposals/20261223090000_bundle_publication_and_expiry_guard.sql';
  const sql = read(proposalPath);
  assert.match(sql, /PROPOSAL ONLY/);
  assert.match(sql, /create or replace function public\.bundle_is_purchasable/);
  assert.match(sql, /coalesce\(\(p_bundle ->> 'visible'\)::boolean, true\) = false/);
  assert.match(sql, /campaignEndsAt/);
  assert.match(sql, /return false;/);
  assert.match(sql, /if not public\.bundle_is_purchasable\(v_bundle, now\(\)\)/);
  assert.match(sql, /if not public\.bundle_is_purchasable\(v_bundle_cfg, now\(\)\)/);
  assert.ok(!fs.existsSync(path.join(ROOT_DIR, 'supabase/migrations/20261223090000_bundle_publication_and_expiry_guard.sql')));

  const seed = read('supabase/proposals/20261223090100_optional_ahsa25_seed.sql');
  assert.match(seed, /OPTIONAL PROPOSAL ONLY/);
  assert.match(seed, /on conflict do nothing;/);
  assert.match(seed, /'AHSA25'/);
});
