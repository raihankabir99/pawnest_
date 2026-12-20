import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  canDeleteRecords,
  canManageDeliveryZones,
  canManageStaff,
  canManageStoreSettings,
  canOpenDesk,
  canOpenTab,
  canReadCustomerEnquiries,
  canRecordPayment,
  canUpdateOrders,
  isAdminRole,
  isStaffRole,
  normaliseRole,
  visibleAdminTabs,
} from './roles.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

test('only the two known roles resolve; anything else is no access', () => {
  assert.equal(normaliseRole('admin'), 'admin');
  assert.equal(normaliseRole(' STAFF '), 'staff');
  assert.equal(normaliseRole('owner'), null);
  assert.equal(normaliseRole(''), null);
  assert.equal(normaliseRole(undefined), null);
  assert.equal(normaliseRole(null), null);
  assert.equal(canOpenDesk(null), false);
  assert.equal(canOpenDesk('viewer'), false);
  assert.equal(canOpenDesk('staff'), true);
});

test('the owner keeps every power the shop staff does not have', () => {
  assert.equal(isAdminRole('admin'), true);
  assert.equal(isStaffRole('admin'), false);
  assert.equal(canManageStaff('admin'), true);
  assert.equal(canManageStaff('staff'), false);
  assert.equal(canManageStoreSettings('admin'), true);
  assert.equal(canManageStoreSettings('staff'), false);
  assert.equal(canManageDeliveryZones('admin'), true);
  assert.equal(canManageDeliveryZones('staff'), false);
  assert.equal(canDeleteRecords('admin'), true);
  assert.equal(canDeleteRecords('staff'), false);
  assert.equal(canReadCustomerEnquiries('admin'), true);
  assert.equal(canReadCustomerEnquiries('staff'), false);
});

test('staff keep the daily order desk: statuses and in-store payment', () => {
  assert.equal(canUpdateOrders('staff'), true);
  assert.equal(canRecordPayment('staff'), true);
  assert.equal(canUpdateOrders('admin'), true);
  assert.equal(canUpdateOrders('visitor'), false);
  assert.equal(canRecordPayment('visitor'), false);
});

test('staff see the order desk only; the owner sees every tab', () => {
  assert.deepEqual(visibleAdminTabs('staff'), ['desk', 'orders']);
  assert.equal(canOpenTab('staff', 'orders'), true);
  assert.equal(canOpenTab('staff', 'delivery'), false);
  assert.equal(canOpenTab('admin', 'delivery'), true);
  assert.equal(canOpenTab('staff', 'staff'), false);
  assert.equal(canOpenTab('staff', 'storefront'), false);
  assert.equal(canOpenTab('staff', 'moderation'), false);
  assert.equal(canOpenTab('admin', 'staff'), true);
  assert.equal(canOpenTab('admin', 'mascot'), true);
  assert.deepEqual(visibleAdminTabs(null), []);
});

test('the database enforces the same split, not only the buttons', () => {
  const sql = fs.readFileSync(
    path.join(ROOT_DIR, 'supabase/migrations/20261212180000_two_role_access.sql'),
    'utf8',
  );
  assert.match(sql, /create or replace function public\.is_admin\(\)/);
  assert.match(sql, /app_metadata' ->> 'role'\) = 'admin'/);
  // Orders: staff cannot delete.
  assert.match(sql, /drop policy if exists order_drafts_staff_delete/);
  assert.match(sql, /create policy order_drafts_admin_delete[\s\S]*?for delete to authenticated using \(public\.is_admin\(\)\)/);
  // Store-wide settings are owner-only.
  for (const table of ['storefront_config', 'mascot_config', 'kb_entries']) {
    assert.match(sql, new RegExp(`private\\.admin_only_policies|${table}`));
  }
  // The order desk stays open to both roles.
  assert.match(sql, /order_drafts_staff_select[\s\S]*?public\.is_staff\(\)/);
  assert.match(sql, /order_drafts_staff_update[\s\S]*?public\.is_staff\(\)/);
});
