import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (relative) => readFileSync(join(root, relative), 'utf8');

test('View Website link uses same-tab storefront route / with bilingual EN/AR labels and Globe icon', () => {
  const nav = read('src/components/admin/AdminNav.tsx');
  assert.match(nav, /\bGlobe\b/);
  assert.match(nav, /function ViewWebsiteLink/);
  assert.match(nav, /to="\/"/);
  assert.match(nav, /L\(\{\s*en:\s*'View Website',\s*ar:\s*'عرض الموقع'\s*\}\)/);
  assert.doesNotMatch(nav, /target="_blank"[^>]*View Website/s);
});

test('View Website is rendered in header (sm+), desktop sidebar, and mobile drawer without gating to admin only', () => {
  const nav = read('src/components/admin/AdminNav.tsx');
  assert.match(nav, /<ViewWebsiteLink compact \/>/);
  assert.equal((nav.match(/<ViewWebsiteLink(?:\s+onClick=\{onClose\})?\s*\/>/g) ?? []).length, 2);
  // Must NOT be hidden behind role === 'admin' or ownerOnly
  assert.doesNotMatch(nav, /role === 'admin'\s*&&\s*<ViewWebsiteLink/);
  assert.doesNotMatch(nav, /ownerOnly:\s*true[\s\S]{0,80}View Website/);
});

test('View Website stays completely separate from Sign out and never clears Supabase auth', () => {
  const nav = read('src/components/admin/AdminNav.tsx');
  const admin = read('src/pages/Admin.tsx');
  const viewWebsiteSection = nav.slice(nav.indexOf('function ViewWebsiteLink'), nav.indexOf('export function AdminHeader'));
  assert.doesNotMatch(viewWebsiteSection, /onSignOut|signOut|localStorage\.clear|sessionStorage\.clear/);

  // Sign out remains its own separate button calling onSignOut
  assert.equal((nav.match(/onClick=\{onSignOut\}|onSignOut\(\);/g) ?? []).length, 2);
  assert.match(nav, /en:\s*'Sign out',\s*ar:\s*'تسجيل الخروج'/);
  // Navigating to / does not trigger signOutStaff in Admin.tsx
  assert.doesNotMatch(admin, /useEffect\(\(\) => \{\s*return \(\) => \{[\s\S]*?signOutStaff/);
});

test('Existing Admin and Staff role separation remains untouched', () => {
  const roles = read('src/lib/roles.mjs');
  assert.match(roles, /const STAFF_TABS = \['desk', 'orders'\];/);
  const app = read('src/App.tsx');
  assert.match(app, /<Route path="\/" element=\{<Home \/>\} \/>/);
  assert.match(app, /<Route path="\/admin\/\*" element=\{<Admin \/>\} \/>/);
});
