/**
 * Backup and restore rules.
 *
 * A backup is a plain JSON document with a version, a creation time and named
 * collections. Restore never deletes and never overwrites an existing record
 * with a different one: by default it adds only what is missing and reports
 * every duplicate and conflict for a human to review. A backup must validate
 * before any restore preview is offered.
 */

export const BACKUP_VERSION = 1;
export const BACKUP_KIND = 'pawnest-backup';

export const COLLECTIONS = [
  'orders',
  'products',
  'customers',
  'inventory',
  'reviews',
  'inquiries',
  'articles',
  'faqs',
];

const isPlainObject = (value) =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/** Stable identity per collection; a row without one is never restored. */
export function recordKey(collection, record) {
  if (!isPlainObject(record)) return '';
  switch (collection) {
    case 'orders':
      return String(record.reference ?? record.id ?? '');
    case 'products':
      return String(record.id ?? record.sku ?? '');
    case 'customers':
      return String(record.phone ?? record.id ?? '');
    case 'inventory':
      return String(record.productId ?? record.id ?? '');
    case 'reviews':
      return String(record.id ?? '');
    case 'inquiries':
      return String(record.reference ?? record.id ?? '');
    case 'articles':
      return String(record.id ?? record.slug ?? '');
    case 'faqs':
      return String(record.id ?? '');
    default:
      return String(record.id ?? '');
  }
}

export function buildBackup(input, now = new Date()) {
  const source = isPlainObject(input) ? input : {};
  const collections = {};
  for (const name of COLLECTIONS) {
    collections[name] = Array.isArray(source[name]) ? source[name] : [];
  }
  return {
    kind: BACKUP_KIND,
    version: BACKUP_VERSION,
    createdAt: now.toISOString(),
    collections,
  };
}

/** Validates structure only. It never touches the database. */
export function validateBackup(input) {
  const errors = [];
  const warnings = [];
  const counts = {};

  if (!isPlainObject(input)) {
    return { ok: false, errors: ['Backup is not a JSON object'], warnings, counts };
  }
  if (input.kind !== BACKUP_KIND) errors.push(`Not a PawNest backup (kind must be ${BACKUP_KIND})`);
  if (Number(input.version) !== BACKUP_VERSION) {
    errors.push(`Unsupported backup version: ${String(input.version)}`);
  }
  if (!isPlainObject(input.collections)) {
    errors.push('Backup has no collections object');
    return { ok: false, errors, warnings, counts };
  }

  for (const name of COLLECTIONS) {
    const rows = input.collections[name];
    if (rows === undefined) {
      warnings.push(`Collection "${name}" is missing; it will restore as empty`);
      counts[name] = 0;
      continue;
    }
    if (!Array.isArray(rows)) {
      errors.push(`Collection "${name}" is not a list`);
      counts[name] = 0;
      continue;
    }
    let valid = 0;
    for (const row of rows) {
      if (recordKey(name, row)) valid += 1;
      else warnings.push(`A ${name} row has no identity and will be skipped`);
    }
    counts[name] = valid;
  }

  return { ok: errors.length === 0, errors, warnings, counts };
}

/**
 * Compares a validated backup with the current records. Adds are new,
 * duplicates are already present, conflicts share an identity but differ.
 */
export function previewRestore(backup, current) {
  const existing = isPlainObject(current) ? current : {};
  const collections = {};
  let adds = 0;
  let duplicates = 0;
  let conflicts = 0;

  for (const name of COLLECTIONS) {
    const rows = Array.isArray(backup?.collections?.[name]) ? backup.collections[name] : [];
    const currentRows = Array.isArray(existing[name]) ? existing[name] : [];
    const byKey = new Map();
    for (const row of currentRows) {
      const key = recordKey(name, row);
      if (key) byKey.set(key, row);
    }
    const addsList = [];
    const duplicatesList = [];
    const conflictsList = [];
    for (const row of rows) {
      const key = recordKey(name, row);
      if (!key) continue;
      if (!byKey.has(key)) addsList.push(row);
      else if (JSON.stringify(byKey.get(key)) === JSON.stringify(row)) duplicatesList.push(key);
      else conflictsList.push(key);
    }
    collections[name] = {
      adds: addsList.length,
      duplicates: duplicatesList.length,
      conflicts: conflictsList.length,
      conflictKeys: conflictsList.slice(0, 20),
    };
    adds += addsList.length;
    duplicates += duplicatesList.length;
    conflicts += conflictsList.length;
  }

  return { collections, adds, duplicates, conflicts };
}

/**
 * Merges a backup into the current records.
 *  - `skip`     (default): keep every current row; add only new rows.
 *  - `prefer-backup`: same adds, and a conflicting row is replaced by the
 *    backup row. Nothing is ever deleted, and local-only rows always stay.
 */
export function mergeRestore(backup, current, strategy = 'skip') {
  const existing = isPlainObject(current) ? current : {};
  const mode = strategy === 'prefer-backup' ? 'prefer-backup' : 'skip';
  const result = {};
  for (const name of COLLECTIONS) {
    const currentRows = Array.isArray(existing[name]) ? existing[name].slice() : [];
    const backupRows = Array.isArray(backup?.collections?.[name]) ? backup.collections[name] : [];
    const byKey = new Map();
    for (const row of currentRows) {
      const key = recordKey(name, row);
      if (key) byKey.set(key, row);
    }
    for (const row of backupRows) {
      const key = recordKey(name, row);
      if (!key) continue;
      if (!byKey.has(key)) byKey.set(key, row);
      else if (mode === 'prefer-backup') {
        const kept = byKey.get(key);
        byKey.set(key, { ...kept, ...row });
      }
    }
    result[name] = [...byKey.values()];
  }
  return result;
}

/** Customers are derived from orders; the phone is the identity. */
export function customersFromOrders(orders) {
  const byPhone = new Map();
  for (const order of Array.isArray(orders) ? orders : []) {
    const phone = String(order?.customer?.phone ?? '').trim();
    if (!phone) continue;
    const existing = byPhone.get(phone);
    const name = String(order?.customer?.fullName ?? '').trim();
    if (!existing) {
      byPhone.set(phone, {
        id: `customer-${phone}`,
        phone,
        name,
        city: String(order?.customer?.city ?? ''),
        orders: 1,
        spent: 0,
        lastOrderAt: String(order?.createdAt ?? ''),
      });
      continue;
    }
    existing.orders += 1;
    existing.name = name || existing.name;
    existing.city = String(order?.customer?.city ?? '') || existing.city;
    if (String(order?.createdAt ?? '') > existing.lastOrderAt) {
      existing.lastOrderAt = String(order?.createdAt ?? '');
    }
  }
  return [...byPhone.values()].sort((a, b) => b.lastOrderAt.localeCompare(a.lastOrderAt));
}

/** Inventory rows are derived from the catalogue stock count. */
export function inventoryFromProducts(products) {
  return (Array.isArray(products) ? products : []).map((product) => ({
    id: `stock-${product.id}`,
    productId: product.id,
    sku: String(product.sku ?? ''),
    name: product.name,
    stock: Number(product.stock) || 0,
    updatedAt: new Date().toISOString(),
  }));
}
