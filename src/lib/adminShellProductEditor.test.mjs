import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (relative) => readFileSync(join(root, relative), 'utf8');

test('Admin routes skip all public store chrome while the public store keeps it', () => {
  const app = read('src/App.tsx');
  assert.match(app, /const isAdminRoute = pathname === '\/admin' \|\| pathname\.startsWith\('\/admin\/'\)/);
  const gated = app.match(/\{!isAdminRoute && \(/g) ?? [];
  assert.ok(gated.length >= 3, 'header, footer/drawers and floating widgets are gated by route');
  assert.match(app, /<Toast \/>/);
  assert.match(app, /<Route path="\/admin\/\*" element=\{<Admin \/>\} \/>/);
  assert.match(app, /<Route path="\/admin\/forgot-password" element=\{<AdminPasswordRecovery mode="request" \/>\} \/>/);
  assert.match(app, /<Route path="\/admin\/update-password" element=\{<AdminPasswordRecovery mode="update" \/>\} \/>/);
});

test('Admin uses its own header with one mobile menu control and a standalone auth layout', () => {
  const admin = read('src/pages/Admin.tsx');
  const nav = read('src/components/admin/AdminNav.tsx');
  const auth = read('src/components/admin/AdminAuthLayout.tsx');
  const recovery = read('src/pages/AdminPasswordRecovery.tsx');

  assert.match(admin, /<AdminHeader/);
  assert.doesNotMatch(admin, /<Menu\b/, 'content header must not duplicate the mobile menu button');
  assert.equal((admin.match(/<AdminAuthLayout>/g) ?? []).length, 3);
  assert.match(nav, /export function AdminHeader/);
  assert.equal((nav.match(/aria-controls="admin-mobile-nav"/g) ?? []).length, 1);
  assert.doesNotMatch(auth, /Navbar|Footer|AnnouncementBar|MobileMenu/);
  assert.match(auth, /<LanguageSwitcher variant="pill" \/>/);
  assert.match(recovery, /<AdminAuthLayout>/);
  assert.match(recovery, /<\/AdminAuthLayout>/);
});

test('Product editor keeps one form state across four tabs with validation and save guards', () => {
  const manager = read('src/components/admin/ProductManager.tsx');
  for (const label of ['Basic Details', 'Images', 'Variants & Inventory', 'SEO & Visibility']) {
    assert.match(manager, new RegExp(`label: \\{ en: '${label}', ar: '[^']+' \\}`));
  }
  assert.match(manager, /const \[form, setForm\] = useState<ProductInput \| null>\(null\)/);
  assert.match(manager, /const \[editorTab, setEditorTab\] = useState<EditorTab>\('basic'\)/);
  assert.match(manager, /role="tablist"/);
  assert.match(manager, /editorTab === 'basic' &&/);
  assert.match(manager, /editorTab === 'images' &&/);
  assert.match(manager, /editorTab === 'inventory' &&/);
  assert.match(manager, /editorTab === 'visibility' &&/);
  assert.match(manager, /submittingRef\.current/);
  assert.match(manager, /window\.addEventListener\('beforeunload'/);
  assert.match(manager, /window\.confirm\(L\(DISCARD_MESSAGE\)\)/);
  assert.match(manager, /'Saving…'/);
  assert.match(manager, /role="alert"/);
  assert.match(manager, /English product name is required\./);
  assert.match(manager, /Add at least one image before publishing this product\./);
  assert.match(manager, /Save product/);
  assert.match(manager, /Create product/);
  assert.match(manager, /Cancel/);
  assert.match(manager, /setGalleryVisibility/);
  assert.match(manager, /adjustStock/);
});
