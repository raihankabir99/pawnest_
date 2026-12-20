import assert from 'node:assert/strict';
import test from 'node:test';
import {
  activeDeliveryZones,
  deliveryZoneText,
  hasMissingArabic,
  isLastActiveZone,
  normaliseDeliveryZoneId,
  normaliseDeliveryZoneInput,
  sortDeliveryZones,
  validateDeliveryZoneInput,
} from './deliveryZoneRules.mjs';

const base = {
  id: 'abha',
  nameEn: 'Abha & Asir',
  nameAr: '',
  etaEn: '3–5 working days',
  etaAr: '',
  fee: 95,
  freeOver: 1500,
  sortOrder: 50,
  active: true,
};

test('valid delivery zone input normalises strings and numbers', () => {
  assert.equal(normaliseDeliveryZoneId('  ABHA-2 '), 'abha-2');
  const check = validateDeliveryZoneInput({ ...base, fee: '95.555', freeOver: '1,500' });
  assert.equal(check.ok, true);
  assert.deepEqual(check.zone, {
    id: 'abha',
    name: { en: 'Abha & Asir' },
    eta: { en: '3–5 working days' },
    fee: 95.56,
    freeOver: 1500,
    active: true,
    sortOrder: 50,
  });
});

test('delivery zone validation rejects duplicates, bad ids and missing English copy', () => {
  const duplicate = validateDeliveryZoneInput(base, { existingIds: ['al-ahsa', 'abha'] });
  assert.equal(duplicate.ok, false);
  assert.equal(duplicate.errors.id, 'duplicate');

  const sameOnEdit = validateDeliveryZoneInput(base, { existingIds: ['al-ahsa', 'abha'], currentId: 'abha' });
  assert.equal(sameOnEdit.ok, true);

  assert.equal(validateDeliveryZoneInput({ ...base, id: 'Bad ID' }).errors.id, 'format');
  assert.equal(validateDeliveryZoneInput({ ...base, nameEn: '   ' }).errors.nameEn, 'required');
  assert.equal(validateDeliveryZoneInput({ ...base, etaEn: '' }).errors.etaEn, 'required');
  assert.equal(validateDeliveryZoneInput({ ...base, fee: -1 }).errors.fee, 'amount');
  assert.equal(validateDeliveryZoneInput({ ...base, freeOver: 'abc' }).errors.freeOver, 'amount');
  assert.equal(validateDeliveryZoneInput({ ...base, sortOrder: 1.5 }).errors.sortOrder, 'order');
});

test('Arabic fields are optional and missing Arabic is flagged', () => {
  const check = validateDeliveryZoneInput(base);
  assert.equal(check.ok, true);
  assert.equal(check.zone.name.ar, undefined);
  assert.equal(check.zone.eta.ar, undefined);
  assert.equal(hasMissingArabic(check.zone), true);

  const complete = normaliseDeliveryZoneInput({ ...base, nameAr: 'أبها وعسير', etaAr: '3–5 أيام عمل' });
  assert.equal(hasMissingArabic(complete), false);
});

test('active zones sort by display order and inactive zones stay hidden', () => {
  const zones = [
    { id: 'jeddah', sortOrder: 40, active: true },
    { id: 'eastern', sortOrder: 20, active: true },
    { id: 'old', sortOrder: 5, active: false },
    { id: 'al-ahsa', sortOrder: 10, active: true },
  ];
  assert.deepEqual(sortDeliveryZones(zones).map((zone) => zone.id), ['old', 'al-ahsa', 'eastern', 'jeddah']);
  assert.deepEqual(activeDeliveryZones(zones).map((zone) => zone.id), ['al-ahsa', 'eastern', 'jeddah']);
});

test('the last active delivery zone cannot be deactivated', () => {
  const one = [{ id: 'al-ahsa', active: true }, { id: 'eastern', active: false }];
  assert.equal(isLastActiveZone(one, 'al-ahsa'), true);
  assert.equal(isLastActiveZone(one, 'eastern'), false);

  const two = [{ id: 'al-ahsa', active: true }, { id: 'eastern', active: true }];
  assert.equal(isLastActiveZone(two, 'al-ahsa'), false);
});

test('delivery zone text falls back to English when live Arabic is blank', () => {
  assert.equal(deliveryZoneText({ en: 'Al Ahsa & Al Hofuf' }, 'ar'), 'Al Ahsa & Al Hofuf');
  assert.equal(deliveryZoneText({ en: 'Al Ahsa & Al Hofuf', ar: 'الأحساء والهفوف' }, 'ar'), 'الأحساء والهفوف');
  assert.equal(deliveryZoneText({ en: 'Al Ahsa & Al Hofuf', ar: '' }, 'ar'), 'Al Ahsa & Al Hofuf');
  assert.equal(deliveryZoneText({ en: 'Al Ahsa & Al Hofuf', ar: 'الأحساء والهفوف' }, 'en'), 'Al Ahsa & Al Hofuf');
});
