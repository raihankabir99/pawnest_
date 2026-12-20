/**
 * Pure delivery-zone rules shared by the Admin panel, the cart and the visit
 * section. Nothing here touches React, storage or Supabase, so every rule is
 * tested with `node --test`.
 */

export const DELIVERY_ZONE_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const DELIVERY_ZONE_ID_MAX_LENGTH = 64;

/** Normalises an id typed in the Admin form without changing existing ids. */
export function normaliseDeliveryZoneId(value) {
  return String(value ?? '').trim().toLowerCase();
}

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function amount(value) {
  const parsed = typeof value === 'number' ? value : Number(String(value ?? '').trim().replace(/,/g, ''));
  return Number.isFinite(parsed) ? Math.round(parsed * 100) / 100 : Number.NaN;
}

function integer(value) {
  const parsed = typeof value === 'number' ? value : Number(String(value ?? '').trim());
  return Number.isInteger(parsed) ? parsed : Number.NaN;
}

/** Turns the Admin form strings into the stored zone shape. */
export function normaliseDeliveryZoneInput(input = {}) {
  const nameAr = text(input.nameAr ?? input.name?.ar);
  const etaAr = text(input.etaAr ?? input.eta?.ar);
  return {
    id: normaliseDeliveryZoneId(input.id),
    name: {
      en: text(input.nameEn ?? input.name?.en),
      ...(nameAr ? { ar: nameAr } : {}),
    },
    eta: {
      en: text(input.etaEn ?? input.eta?.en),
      ...(etaAr ? { ar: etaAr } : {}),
    },
    fee: amount(input.fee),
    freeOver: amount(input.freeOver),
    active: input.active !== false,
    sortOrder: integer(input.sortOrder),
  };
}

/**
 * Checks one zone before an Admin save. English name, ETA and numbers are
 * required; Arabic fields may stay blank and fall back to English on display.
 */
export function validateDeliveryZoneInput(
  input = {},
  { existingIds = [], currentId = null } = {},
) {
  const zone = normaliseDeliveryZoneInput(input);
  const errors = {};

  if (!zone.id) errors.id = 'required';
  else if (zone.id.length > DELIVERY_ZONE_ID_MAX_LENGTH) errors.id = 'too_long';
  else if (!DELIVERY_ZONE_ID_PATTERN.test(zone.id)) errors.id = 'format';
  else if (zone.id !== currentId && existingIds.includes(zone.id)) errors.id = 'duplicate';

  if (!zone.name.en) errors.nameEn = 'required';
  if (!zone.eta.en) errors.etaEn = 'required';

  if (!Number.isFinite(zone.fee) || zone.fee < 0) errors.fee = 'amount';
  if (!Number.isFinite(zone.freeOver) || zone.freeOver < 0) errors.freeOver = 'amount';
  if (!Number.isInteger(zone.sortOrder) || zone.sortOrder < 0) errors.sortOrder = 'order';

  return { ok: Object.keys(errors).length === 0, errors, zone };
}

/** True when the Arabic storefront will show English fallback for this zone. */
export function hasMissingArabic(zone) {
  return !text(zone?.name?.ar) || !text(zone?.eta?.ar);
}

/** Zones in display order, with the id as a stable tie-breaker. */
export function sortDeliveryZones(zones = []) {
  return (Array.isArray(zones) ? zones : [])
    .slice()
    .sort((left, right) => {
      const order = (Number(left?.sortOrder) || 0) - (Number(right?.sortOrder) || 0);
      if (order !== 0) return order;
      return String(left?.id ?? '').localeCompare(String(right?.id ?? ''));
    });
}

/** Active zones only, in the owner's display order. */
export function activeDeliveryZones(zones = []) {
  return sortDeliveryZones(
    (Array.isArray(zones) ? zones : []).filter((zone) => zone && zone.active !== false),
  );
}

/** The last active zone may not be deactivated. */
export function isLastActiveZone(zones = [], id) {
  const active = (Array.isArray(zones) ? zones : []).filter((zone) => zone?.active !== false);
  return active.length === 1 && active[0]?.id === id;
}

/**
 * Localised zone text. A live record with blank Arabic falls back to English
 * instead of looking up older catalogue copy for the same English phrase.
 */
export function deliveryZoneText(value, lang = 'en') {
  const en = typeof value === 'string' ? value : text(value?.en);
  if (lang !== 'ar') return en;
  const ar = typeof value === 'object' && value ? text(value.ar) : '';
  return ar || en;
}
