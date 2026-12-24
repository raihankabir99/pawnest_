import test from 'node:test';
import assert from 'node:assert/strict';
import { DEPRECATED_MODELS, SUPPORTED_MODELS, selectOptimalModel } from './aiRegistry.mjs';

test('AI Registry excludes deprecated models and verifies multilingual support', () => {
  for (const deprecated of DEPRECATED_MODELS) {
    assert.equal(
      SUPPORTED_MODELS.some((m) => m.id === deprecated),
      false,
      `Deprecated model ${deprecated} must not be in SUPPORTED_MODELS`,
    );
  }
  const geminiLite = SUPPORTED_MODELS.find((m) => m.id === 'gemini-3.5-flash-lite');
  assert.ok(geminiLite, 'Expected gemini-3.5-flash-lite in registry');
  assert.equal(geminiLite.multilingual, true);
  assert.equal(geminiLite.toolCalling, true);
  assert.equal(geminiLite.pricingVerified, false);
  assert.equal(geminiLite.inputPerMillionUsd, null);
  assert.equal(geminiLite.outputPerMillionUsd, null);

  const selected = selectOptimalModel(SUPPORTED_MODELS, {
    question: 'Do you deliver to Al Khobar?',
    lang: 'en',
    economicalFirst: true,
  });
  assert.ok(selected);
  assert.equal(selected.costTier, 'economical');
});
