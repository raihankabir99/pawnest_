import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

test('Aseel answer engine is locale-aware', () => {
  const aseelSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/lib/aseel.ts'), 'utf8');
  assert.match(aseelSrc, /lang\?: Lang/);
  assert.match(aseelSrc, /const lang = options\.lang \?\? 'en'/);
  assert.match(aseelSrc, /medicalGuardrail\(lang\)/);
  assert.match(aseelSrc, /showroomAnswer\(lang\)/);
  assert.match(aseelSrc, /answerFromCatalog\(text, lang\)/);
  assert.match(aseelSrc, /lookupStock\(text, lang\)/);
  assert.match(aseelSrc, /checkVisitSlot\(visitAt\.toISOString\(\), now, lang\)/);
  assert.match(aseelSrc, /retrieveJournal\(text, 2, lang\)/);
  assert.match(aseelSrc, /لا أستطيع تشخيص/);
  assert.match(aseelSrc, /احجز زيارة خاصة/);

  const catalogSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/lib/catalogAnswers.ts'), 'utf8');
  assert.match(catalogSrc, /answerFromCatalog\(text: string, lang: Lang = 'en'\)/);
  assert.match(catalogSrc, /birdPriceAnswer\(items: Subject\[\], lang: Lang = 'en'\)/);
  assert.match(catalogSrc, /productStockAnswer\(items: Subject\[\], lang: Lang = 'en'\)/);
  assert.match(catalogSrc, /lang === 'ar'/);

  const chatSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/components/bot/ChatBot.tsx'), 'utf8');
  assert.match(chatSrc, /answerWithAseel\(text, bot\.knowledge, new Date\(\), \{/);
  assert.match(chatSrc, /lang,/);

  const contentArSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/i18n/contentAr.ts'), 'utf8');
  assert.ok(contentArSrc.includes('A Congo African Grey starts at SAR 8,500.'), 'missing knowledge Arabic map');
});