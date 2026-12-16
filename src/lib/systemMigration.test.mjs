import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const sql = fs.readFileSync(
  path.join(ROOT, 'supabase/migrations/20261214130000_content_and_system.sql'),
  'utf8',
);
const staffFn = fs.readFileSync(
  path.join(ROOT, 'supabase/functions/staff-admin/index.ts'),
  'utf8',
);

test('the new tables are additive and keep RLS enabled', () => {
  for (const table of ['store_settings', 'site_content', 'care_articles', 'faq_entries', 'activity_log']) {
    assert.match(sql, new RegExp(`create table if not exists public\\.${table}`));
    assert.match(sql, new RegExp(`alter table public\\.${table} enable row level security`));
  }
  assert.doesNotMatch(sql, /drop table/i);
  assert.doesNotMatch(sql, /alter table public\.(orders|order_drafts|inquiries|product_reviews)/i);
});

test('public content is readable only when published; the owner sees drafts', () => {
  assert.match(
    sql,
    /create policy care_articles_public_read[\s\S]*?using \(status = 'published' or public\.is_admin\(\)\)/,
  );
  assert.match(
    sql,
    /create policy faq_entries_public_read[\s\S]*?using \(status = 'published' or public\.is_admin\(\)\)/,
  );
  // Every content write is owner-only.
  for (const policy of [
    'care_articles_admin_insert',
    'care_articles_admin_update',
    'care_articles_admin_delete',
    'faq_entries_admin_insert',
    'faq_entries_admin_update',
    'faq_entries_admin_delete',
    'site_content_admin_insert',
    'site_content_admin_update',
    'store_settings_admin_write',
    'store_settings_admin_update',
  ]) {
    assert.match(sql, new RegExp(policy));
  }
});

test('the audit log lets staff append but only the owner read, and never edit', () => {
  assert.match(
    sql,
    /create policy activity_log_staff_insert on public\.activity_log\s+for insert to authenticated with check \(public\.is_staff\(\)\)/,
  );
  assert.match(
    sql,
    /create policy activity_log_admin_select on public\.activity_log\s+for select to authenticated using \(public\.is_admin\(\)\)/,
  );
  assert.doesNotMatch(sql, /activity_log[^;]*for (update|delete)/i);
  assert.match(sql, /activity_log must stay append-only/);
});

test('the migration verifies its own tables before it commits', () => {
  assert.match(sql, /raise exception 'Phase 4\/5 tables missing after migration'/);
  assert.match(sql, /commit;/);
});

test('staff accounts can be disabled without deleting them or inventing a role', () => {
  assert.match(staffFn, /action === 'setActive'/);
  assert.match(staffFn, /ban_duration: active \? 'none' : '876000h'/);
  assert.match(staffFn, /You cannot deactivate your own account/);
  assert.match(staffFn, /At least one active owner must stay enabled/);
  assert.match(staffFn, /const ROLES = \['admin', 'staff'\]/);
  assert.doesNotMatch(staffFn, /'owner'|'manager'|'superadmin'/);
});
