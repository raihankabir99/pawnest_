import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { canOpenTab, visibleAdminTabs } from './roles.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (relative) => readFileSync(join(root, relative), 'utf8');

test('Admin navigation has one Bot Management entry and no duplicate Bot links', () => {
  const nav = read('src/components/admin/AdminNav.tsx');
  assert.equal((nav.match(/id: 'bots'/g) ?? []).length, 1);
  assert.equal((nav.match(/path: '\/admin\/bots'/g) ?? []).length, 1);
  assert.doesNotMatch(nav, /path: '\/admin\/bot'/);
  assert.doesNotMatch(nav, /path: '\/admin\/mascot'/);
  assert.match(nav, /label: \{ en: 'Bot Management', ar: 'إدارة البوتات' \}/);
  assert.match(nav, /id: 'bots'[\s\S]*?ownerOnly: true/);
  // Both the desktop sidebar and mobile drawer render the same NavList.
  assert.equal((nav.match(/<NavList role=\{role\}/g) ?? []).length, 2);
});

test('Bot Management is owner-only while legacy tab permissions still work', () => {
  const roles = read('src/lib/roles.mjs');
  assert.match(roles, /const ADMIN_TABS = \[[\s\S]*?'bots'/);
  assert.match(roles, /const STAFF_TABS = \['desk', 'orders'\]/);
  assert.deepEqual(visibleAdminTabs('staff'), ['desk', 'orders']);
  assert.equal(canOpenTab('admin', 'bots'), true);
  assert.equal(canOpenTab('staff', 'bots'), false);
  assert.equal(canOpenTab('admin', 'bot'), true);
  assert.equal(canOpenTab('admin', 'mascot'), true);
});

test('unified route and old bot URLs open the correct tab with history support', () => {
  const admin = read('src/pages/Admin.tsx');
  const manager = read('src/components/admin/BotManagement.tsx');
  assert.match(admin, /rawSection === 'bot' \|\| rawSection === 'mascot'/);
  assert.match(admin, /<Navigate to=\{`\/admin\/bots\?tab=\$\{rawSection === 'mascot' \? 'bird' : 'aseel'\}`\} replace \/>/);
  assert.match(admin, /section === 'bots'[\s\S]*?<BotManagement \/>/);
  assert.match(manager, /useSearchParams/);
  assert.match(manager, /value === 'bird' \|\| value === '3d-bird' \|\| value === 'mascot'/);
  assert.match(manager, /nextParams\.set\('tab', next\)/);
  assert.match(manager, /setSearchParams\(nextParams\)/);
  const overview = read('src/components/admin/Overview.tsx');
  assert.match(overview, /to: '\/admin\/bots\?tab=aseel'/);
});

test('unified interface reuses both existing panels without resetting them on tab change', () => {
  const manager = read('src/components/admin/BotManagement.tsx');
  const admin = read('src/pages/Admin.tsx');
  assert.match(manager, /import BotView from '\.\/Bot'/);
  assert.match(manager, /import MascotView from '\.\/Mascot'/);
  assert.equal((manager.match(/<BotView \/>/g) ?? []).length, 1);
  assert.equal((manager.match(/<MascotView \/>/g) ?? []).length, 1);
  assert.match(manager, /role="tablist"/);
  assert.match(manager, /role="tab"/);
  assert.equal((manager.match(/role="tabpanel"/g) ?? []).length, 2);
  // Panels stay mounted; only their visibility changes, so form state survives.
  assert.match(manager, /id="bot-panel-aseel"[\s\S]*?hidden=\{activeTab !== 'aseel'\}[\s\S]*?<BotView \/>/);
  assert.match(manager, /id="bot-panel-bird"[\s\S]*?hidden=\{activeTab !== 'bird'\}[\s\S]*?<MascotView \/>/);
  assert.doesNotMatch(manager, /activeTab === 'aseel' && <BotView/);
  assert.doesNotMatch(admin, /<BotView|<MascotView/);
});

test('both bot tabs show names, descriptions and independent Active status', () => {
  const manager = read('src/components/admin/BotManagement.tsx');
  assert.match(manager, /t\('admin\.botsTitle'\)/);
  assert.match(manager, /t\('admin\.botsBody'\)/);
  assert.match(manager, /t\('admin\.botsAseelName'\)/);
  assert.match(manager, /t\('admin\.botsAseelDesc'\)/);
  assert.match(manager, /t\('admin\.botsBirdName'\)/);
  assert.match(manager, /t\('admin\.botsBirdDesc'\)/);
  assert.match(manager, /enabled: Boolean\(settings\.enabled\)/);
  assert.match(manager, /enabled: Boolean\(mascot\.enabled\)/);
  assert.match(manager, /tab\.enabled \? t\('admin\.botsActive'\) : t\('admin\.botsInactive'\)/);
  const en = read('src/i18n/translations.ts');
  const ar = read('src/i18n/ar.ts');
  assert.match(en, /botsTitle: \{ en: 'Bot Management' \}/);
  assert.match(en, /botsBody: \{ en: 'Manage your PawNest assistants from one place\.' \}/);
  assert.match(en, /botsAseelName: \{ en: 'Aseel Bot' \}/);
  assert.match(en, /botsAseelDesc: \{ en: 'AI Chat Assistant' \}/);
  assert.match(en, /botsBirdName: \{ en: '3D Bird' \}/);
  assert.match(en, /botsBirdDesc: \{ en: '3D animated Bird Assistant' \}/);
  assert.match(ar, /'admin\.botsTitle': 'إدارة البوتات'/);
  assert.match(ar, /'admin\.botsBody': 'أدر مساعدي PawNest من مكان واحد\.'/);
  assert.match(ar, /'admin\.botsAseelName': 'بوت أصيل'/);
  assert.match(ar, /'admin\.botsBirdName': 'الطائر ثلاثي الأبعاد'/);
});

test('Aseel Bot and 3D Bird keep separate storage fields, saves and resets', () => {
  const store = read('src/lib/botStore.ts');
  const bot = read('src/components/admin/Bot.tsx');
  const mascot = read('src/components/admin/Mascot.tsx');

  assert.match(store, /export const BOT_STORAGE_KEY = 'birdlovers\.bot\.v1'/);
  assert.match(store, /export const MASCOT_OVERRIDES_KEY = 'birdlovers\.mascot\.overrides\.v1'/);
  assert.match(store, /export function updateBotSettings\(patch: Partial<BotSettings>\): void \{[\s\S]*?settings: \{ \.\.\.state\.settings, \.\.\.patch \}/);
  assert.match(store, /export function updateMascotSettings\(patch: Partial<MascotSettings>\): void \{[\s\S]*?localOverrides = \{ \.\.\.localOverrides, \.\.\.sanitiseMascot\(patch\) \}/);

  const resetAseel = store.match(/export function resetBotData\(\): void \{[\s\S]*?\n\}/)?.[0] ?? '';
  assert.ok(resetAseel, 'resetBotData exists');
  assert.match(resetAseel, /removeItem\(BOT_STORAGE_KEY\)/);
  assert.doesNotMatch(resetAseel, /MASCOT_OVERRIDES_KEY|MASCOT_MIGRATED_KEY|MASCOT_REMOTE_KEY|localOverrides|resetMascotSettings/);
  const resetBird = store.match(/export function resetMascotSettings\(\): void \{[\s\S]*?\n\}/)?.[0] ?? '';
  assert.ok(resetBird, 'resetMascotSettings exists');
  assert.match(resetBird, /localOverrides = \{\}/);
  assert.doesNotMatch(resetBird, /BOT_STORAGE_KEY|resetBotData|state\.settings|knowledge|conversations|misses/);

  assert.match(bot, /updateBotSettings\(/);
  assert.match(bot, /resetBotData\(/);
  assert.doesNotMatch(bot, /updateMascotSettings|resetMascotSettings|publishMascotSettings/);
  assert.match(mascot, /updateMascotSettings\(/);
  assert.match(mascot, /resetMascotSettings\(/);
  assert.match(mascot, /publishMascotSettings\(/);
  assert.match(mascot, /requestBirdsHome\(/);
  assert.doesNotMatch(mascot, /updateBotSettings|resetBotData/);
});

test('Aseel Bot features and 3D Bird publishing/GLB assets remain intact', () => {
  const bot = read('src/components/admin/Bot.tsx');
  for (const feature of [
    'Knowledge base',
    'Conversations',
    'Top unanswered',
    'AI & automation',
    'Bot settings',
    'Test an answer',
    'Export CSV',
    'Turn into answer',
    'Save settings',
    'Reset bot data',
    'answerFromCatalog',
    'syncConversationStatus',
  ]) {
    assert.ok(bot.includes(feature), `Aseel Bot keeps ${feature}`);
  }

  const mascot = read('src/components/admin/Mascot.tsx');
  assert.match(mascot, /Show 3D Bird on the storefront/);
  assert.doesNotMatch(mascot, /Show Aseel on the storefront/);
  assert.match(mascot, /How 3D Bird reads the visitor/);
  const preview = read('src/components/admin/MascotPreview.tsx');
  assert.match(preview, /3D Bird is hidden on the storefront/);
  assert.doesNotMatch(preview, /Aseel is hidden on the storefront/);
  assert.match(mascot, /<MascotPreview \/>/);

  const bridge = read('src/lib/birdbotConfig.ts');
  assert.match(bridge, /publishMascotSettings/);
  assert.match(bridge, /pushMascotConfig/);
  const cloud = read('src/lib/cloud.ts');
  assert.match(cloud, /from\('mascot_config'\)[\s\S]*?upsert/);
  assert.match(cloud, /\.from\('mascot_config'\)[\s\S]*?home_request_at/);
  assert.ok(existsSync(join(root, 'public/models/birdbot-folded-glide-realistic.glb')));
  assert.ok(existsSync(join(root, 'public/models/birdbot.glb')));
  const assistant = read('src/components/bot/BirdBotAssistant.tsx');
  // The launcher and the Aseel Chat avatar share one cached loader module,
  // which names the approved realistic GLB and imports GLTFLoader on demand.
  assert.match(assistant, /loadBirdbotGltf/);
  const modelLoader = read('src/lib/birdbotModel.ts');
  assert.match(modelLoader, /birdbot-folded-glide-realistic\.glb/);
  assert.match(modelLoader, /GLTFLoader/);
});

test('unified Bot tabs use responsive classes for small screens', () => {
  const manager = read('src/components/admin/BotManagement.tsx');
  assert.match(manager, /grid gap-2 sm:grid-cols-2/);
  assert.match(manager, /min-h-\[76px\] w-full min-w-0/);
  assert.doesNotMatch(manager, /w-\[\d{3,}px\]|min-w-\[\d{3,}px\]/);
});
