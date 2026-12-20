import assert from 'node:assert/strict';
import test from 'node:test';
import { extractSettingsExtras, mergeSettingsPayload } from './storeSettingsRules.mjs';

test('legacy deliveryZones and unknown settings JSON keys are preserved', () => {
  const raw = {
    storeName: 'PawNest',
    deliveryZones: [{ id: 'al-ahsa', fee: 25, freeOver: 500 }],
    futureFeature: { enabled: true, nested: ['a', 'b'] },
    customFooterNote: 'Keep me',
  };
  const extras = extractSettingsExtras(raw);
  assert.deepEqual(extras, {
    deliveryZones: [{ id: 'al-ahsa', fee: 25, freeOver: 500 }],
    futureFeature: { enabled: true, nested: ['a', 'b'] },
    customFooterNote: 'Keep me',
  });

  const merged = mergeSettingsPayload({ storeName: 'Updated', updatedAt: '2026-12-20T00:00:00.000Z' }, extras);
  assert.equal(merged.storeName, 'Updated');
  assert.deepEqual(merged.deliveryZones, raw.deliveryZones);
  assert.deepEqual(merged.futureFeature, raw.futureFeature);
  assert.equal(merged.customFooterNote, 'Keep me');
});

test('known keys are not duplicated as extras and empty input is safe', () => {
  assert.deepEqual(extractSettingsExtras({ phone: '123', socialLinks: {} }), {});
  assert.deepEqual(extractSettingsExtras(null), {});
  assert.deepEqual(extractSettingsExtras([]), {});
  assert.deepEqual(mergeSettingsPayload({ phone: '123' }, null), { phone: '123' });
});
