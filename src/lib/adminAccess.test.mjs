import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (file) => fs.readFileSync(path.join(ROOT_DIR, file), 'utf8');

test('admin login has no passcode and no localStorage session bypass', () => {
  const admin = read('src/pages/Admin.tsx');
  assert.doesNotMatch(admin, /VITE_ADMIN_PASSCODE/);
  assert.doesNotMatch(admin, /adminSession/);
  assert.doesNotMatch(admin, /boutique-2026/);
  assert.match(admin, /onAuthStateChange/);
  assert.match(admin, /hasStaffAccess/);
  assert.match(admin, /if \(!cloudUnlocked\)/);
});

test('the storage layer no longer holds an admin session flag', () => {
  const persistence = read('src/lib/persistence.ts');
  assert.doesNotMatch(persistence, /adminSession/);
  assert.doesNotMatch(persistence, /birdlovers\.admin/);
});

test('exactly two staff roles remain', () => {
  const roles = read('src/lib/roles.mjs');
  assert.match(roles, /export const ROLES = \['admin', 'staff'\]/);
});

test('the admin shell is mounted behind one protected route', () => {
  const app = read('src/App.tsx');
  assert.match(app, /path="\/admin\/\*"/);
});
