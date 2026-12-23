import test from 'node:test';
import { SUPPORTED_MODELS, selectOptimalModel } from './aiRegistry.mjs';

test('AI Registry model capabilities support multilingual and tool calling', () => {
  const flash = SUPPORTED_MODELS.find((m) => m.id === 'gemini-1.5-flash');
  if (!flash || !flash.multilingual || !flash.toolCalling) {
    throw new Error('Gemini flash should support multilingual and tool calling');
  }
});
