import test from 'node:test';
import assert from 'node:assert/strict';
import { SUPPORTED_MODELS, selectOptimalModel } from './aiRegistry.mjs';

test('selectOptimalModel prefers economical models for simple questions', () => {
  const model = selectOptimalModel(SUPPORTED_MODELS, {
    question: 'What are your hours?',
    requiresMultilingual: true,
    economicalFirst: true,
  });
  assert.ok(model);
  assert.equal(model.costTier, 'economical');
});

test('selectOptimalModel respects manual preferred model selection', () => {
  const model = selectOptimalModel(SUPPORTED_MODELS, {
    question: 'Hello',
    preferredModel: 'gpt-4o',
  });
  assert.ok(model);
  assert.equal(model.id, 'gpt-4o');
});

test('selectOptimalModel escalates for complex analysis when economicalFirst is false', () => {
  const model = selectOptimalModel(SUPPORTED_MODELS, {
    question: 'Please compare the detailed requirements and comprehensive care needs across multiple exotic bird families.',
    complexity: 'complex',
    economicalFirst: false,
  });
  assert.ok(model);
  assert.equal(model.costTier, 'standard');
});
