import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (file) => fs.readFileSync(path.join(ROOT_DIR, file), 'utf8');

test('order persistence uses only the authorized database RPCs', () => {
  const cloud = read('src/lib/cloud.ts');
  const submissions = read('src/lib/submissions.ts');

  const staffUpdate = cloud.slice(
    cloud.indexOf('export async function syncOrderRecord'),
    cloud.indexOf('const SYNCED_KEY'),
  );
  assert.match(staffUpdate, /staffOrderApplyRpc\(order, action\)/);
  assert.match(staffUpdate, /staffOrderCreateRpc\(order, remoteId, insertRow\)/);
  assert.doesNotMatch(staffUpdate, /\.from\(['"]order_drafts['"]\)\s*\.update/);
  assert.doesNotMatch(staffUpdate, /\.from\(['"]order_drafts['"]\)\s*\.insert/);
  assert.match(staffUpdate, /return \{ ok: false, reason: 'sync_failed' \}/);

  const guestSubmit = submissions.slice(
    submissions.indexOf('export async function submitOrderDraft'),
    submissions.indexOf('export async function reconcileOrderDraft'),
  );
  assert.match(guestSubmit, /supabase\.rpc\(['"]order_draft_submit['"]/);
  const errorBranchStart = guestSubmit.indexOf('if (response?.error) {');
  const errorBranchEnd = guestSubmit.indexOf('const result =', errorBranchStart);
  assert.ok(errorBranchStart > -1 && errorBranchEnd > errorBranchStart);
  assert.doesNotMatch(guestSubmit.slice(errorBranchStart, errorBranchEnd), /deliver\(['"]order_draft['"]/);
  assert.match(guestSubmit, /checkout_service_unavailable/);
});

test('missing staff RPCs fail closed instead of enabling direct table writes', () => {
  const cloud = read('src/lib/cloud.ts');
  const applyRpc = cloud.slice(
    cloud.indexOf('async function staffOrderApplyRpc'),
    cloud.indexOf('async function staffOrderCreateRpc'),
  );
  const createRpc = cloud.slice(
    cloud.indexOf('async function staffOrderCreateRpc'),
    cloud.indexOf('export async function syncOrderRecord'),
  );

  assert.match(applyRpc, /supported: true, result: \{ ok: false, reason: 'sync_failed' \}/);
  assert.match(createRpc, /supported: true, result: \{ ok: false, reason: 'sync_failed' \}/);
});
