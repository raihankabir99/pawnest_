import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (relative) => fs.readFileSync(path.join(ROOT_DIR, relative), 'utf8');

test('site image uploads reuse the existing admin-only catalog-images bucket', () => {
  const lib = read('src/lib/adminImages.ts');
  assert.match(lib, /storage\.from\('catalog-images'\)\.upload/);
  assert.match(lib, /validateImageFile\(file\)/);
  assert.match(lib, /auth\.getUser\(\)/);
  assert.match(lib, /Sign in with an Admin account first/);
  assert.match(lib, /adminImageObjectPath/);
  assert.doesNotMatch(lib, /createBucket|create bucket|service_role|SERVICE_ROLE/);
});

test('reusable image field offers upload, replace, remove, preview, progress and advanced fallback', () => {
  const ui = read('src/components/admin/AdminImageUpload.tsx');
  assert.match(ui, /Upload Image/);
  assert.match(ui, /Replace Image/);
  assert.match(ui, /Remove Image/);
  assert.match(ui, /role="progressbar"/);
  assert.match(ui, /accept="image\/jpeg,image\/png,image\/webp,image\/avif"/);
  assert.match(ui, /Advanced: existing image link/);
  assert.match(ui, /ConfirmDialog/);
  assert.match(ui, /Preview unavailable/);
  assert.match(ui, /stay untouched/);
  assert.match(ui, /onError=\{\(\) => setBroken\(true\)\}/);
  assert.doesNotMatch(ui, /storage\.from\([^)]*\)\.remove/);
});

test('Care Journal editor uses the image uploader and clear draft, publish and cancel actions', () => {
  const studio = read('src/components/admin/ContentStudio.tsx');
  assert.match(studio, /<AdminImageUpload/);
  assert.match(studio, /folder="content\/articles"/);
  assert.match(studio, /Save draft/);
  assert.match(studio, /Save changes/);
  assert.match(studio, /Unpublish/);
  assert.match(studio, /requestUnpublish/);
  assert.match(studio, /requestDelete/);
  assert.match(studio, /beforeunload/);
  assert.match(studio, /savingRef\.current \|\| imageUploading/);
  assert.match(studio, /ConfirmDialog/);
  assert.doesNotMatch(studio, /Hero image path/);
  assert.doesNotMatch(studio, /<select\s+value=\{editing\.status/);
});

test('Homepage controls upload hero slides and guard saving while uploads run', () => {
  const controls = read('src/components/admin/StorefrontControls.tsx');
  assert.match(controls, /<AdminImageUpload/);
  assert.match(controls, /folder="storefront\/hero"/);
  assert.match(controls, /folder="storefront\/bundle"/);
  assert.match(controls, /Bundle image/);
  assert.match(controls, /onBusyChange=\{\(busy\) => setSlideUploading\(slide\.id, busy\)\}/);
  assert.match(controls, /Alt text \(AR\)/);
  assert.match(controls, /Save & Publish/);
  assert.match(controls, /disabled=\{saving \|\| anyUploading\}/);
  assert.match(controls, /Each visible hero slide needs an image/);
  assert.match(controls, /requestDiscard/);
  assert.match(controls, /requestReset/);
  assert.match(controls, /ConfirmDialog/);
  assert.doesNotMatch(controls, /Image URL \/ Path & Alt Text/);
});

test('Store settings logo uses the uploader and keeps save, reset and cancel', () => {
  const panel = read('src/components/admin/StoreSettingsPanel.tsx');
  assert.match(panel, /<AdminImageUpload/);
  assert.match(panel, /folder="site\/brand"/);
  assert.match(panel, /Store logo/);
  assert.match(panel, /Save & publish/);
  assert.match(panel, /uploadingLogo/);
  assert.match(panel, /onBusyChange=\{setUploadingLogo\}/);
  assert.match(panel, /beforeunload/);
  assert.match(panel, /const cancel = \(\) =>/);
  assert.doesNotMatch(panel, /Logo URL \/ path/);
  assert.doesNotMatch(panel, /deliveryZones/);
});

test('Product manager guards duplicate image work and keeps shared-file safety copy', () => {
  const manager = read('src/components/admin/ProductManager.tsx');
  assert.match(manager, /if \(!file \|\| !savedId \|\| !snap \|\| imageBusy\) return;/);
  assert.match(manager, /if \(!file \|\| imageBusy\) return;/);
  assert.match(manager, /if \(imageBusy\) return;/);
  assert.match(manager, /another product uses the same file/);
  assert.match(manager, /setNotice\(L\(\{ en: 'Image replaced\.', ar: '[^']+' \}\)\)/);
  assert.doesNotMatch(manager, /Image replaced and the old file removed/);
});

test('Moderation deletes ask for confirmation and leave customer photos untouched', () => {
  const panel = read('src/components/admin/ModerationPanel.tsx');
  assert.match(panel, /ConfirmDialog/);
  assert.match(panel, /requestDeleteReview/);
  assert.match(panel, /requestDeleteQuestion/);
  assert.match(panel, /Customer photos are not deleted/);
  assert.match(panel, /disabled=\{deletingId === qa\.id\}/);
  assert.doesNotMatch(panel, /onClick=\{\(\) => removeReview\(review\.id\)\}/);
  assert.doesNotMatch(panel, /onClick=\{\(\) => void deleteProductQuestion\(qa\.id\)\}/);
});
