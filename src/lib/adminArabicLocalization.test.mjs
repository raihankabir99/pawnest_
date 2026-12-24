import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (relativePath) => fs.readFileSync(path.join(ROOT_DIR, relativePath), 'utf8');

const HAS_ARABIC = /[\u0600-\u06FF]/;
const MESSAGES_FILE = 'src/components/admin/adminMessages.ts';
const { KNOWN_MESSAGES, localizeError, localizeCause } = await import(
  pathToFileURL(path.join(ROOT_DIR, MESSAGES_FILE)).href,
);

const arOnly = (value) => {
  assert.ok(HAS_ARABIC.test(value.ar), `Arabic view has no Arabic for "${value.en}"`);
  return value.ar;
};
const enOnly = (value) => value.en;
const FALLBACK = { en: 'Action failed.', ar: 'فشل الإجراء.' };

function assertSharedLocalizer(source, label) {
  assert.match(
    source,
    /import \{[^}]*\b(?:localizeError|localizeCause)\b[^}]*\} from '\.\/adminMessages'/,
    `${label} must use shared localization`,
  );
}

function assertBilingualPairs(source, file) {
  const pairs = [...source.matchAll(/\{\s*en:\s*(['"`])((?:\\.|(?!\1)[\s\S])*?)\1\s*,\s*ar:\s*(['"`])((?:\\.|(?!\3)[\s\S])*?)\3\s*\}/g)];
  assert.ok(pairs.length > 0, `${file} has no bilingual pairs`);
  for (const [, , en, , ar] of pairs) {
    // Blank bilingual content fields (a new FAQ row) and the new-article content
    // default { en: 'Care', ar: '' } are data, not UI copy.
    if (!ar.trim() && (!en.trim() || en === 'Care')) continue;
    assert.ok(en.trim().length > 0, `${file}: empty English value`);
    assert.ok(HAS_ARABIC.test(ar), `${file}: missing Arabic for "${en.slice(0, 40)}"`);
  }
  return pairs.length;
}

test('shared Admin message map gives every known library message Arabic text', () => {
  for (const [en, ar] of Object.entries(KNOWN_MESSAGES)) {
    assert.ok(en.trim().length > 0, 'known message key cannot be empty');
    assert.ok(HAS_ARABIC.test(ar), `missing Arabic for "${en.slice(0, 60)}"`);
  }
});

test('localizeCause handles thrown values and falls back for non-Error values', () => {
  assert.equal(localizeCause(new Error('Failed to fetch'), FALLBACK, enOnly), 'Failed to fetch');
  assert.equal(localizeCause(new Error('Failed to fetch'), FALLBACK, arOnly), 'تعذّر الاتصال بالخدمة. تحقق من اتصالك بالإنترنت وحاول مرة أخرى.');
  assert.equal(localizeCause('not an Error object', FALLBACK, arOnly), FALLBACK.ar);
  assert.equal(localizeCause('not an Error object', FALLBACK, enOnly), FALLBACK.en);
});

test('localizeError translates known text and keeps unknown errors Arabic-only', () => {
  assert.equal(
    localizeError('Supabase is not configured in this build.', FALLBACK, arOnly),
    'لم يتم إعداد Supabase في هذا الإصدار.',
  );
  assert.equal(
    localizeError('Supabase is not configured in this build.', FALLBACK, enOnly),
    'Supabase is not configured in this build.',
  );
  assert.equal(localizeError('unexpected gateway response 502', FALLBACK, arOnly), 'فشل الإجراء.');
  assert.equal(localizeError('unexpected gateway response 502', FALLBACK, enOnly), 'unexpected gateway response 502');
  const prefixedUnknown = localizeError('Publishing failed: upstream reset', FALLBACK, arOnly);
  assert.equal(prefixedUnknown, 'فشل النشر.');
  assert.equal(
    localizeError('Publishing failed: upstream reset', FALLBACK, enOnly),
    'Publishing failed: upstream reset',
  );
  assert.equal(localizeError(undefined, FALLBACK, arOnly), 'فشل الإجراء.');
  assert.equal(localizeError(undefined, FALLBACK, enOnly), 'Action failed.');
  assert.equal(localizeError('رسالة عربية', FALLBACK, arOnly), 'رسالة عربية');
});

test('localizeError keeps technical identifiers in known dynamic messages', () => {
  const cases = [
    ['Product deleted, but image file products/a.jpg is still used by another product and was kept.', 'products/a.jpg', 'حُذف المنتج'],
    ['Unsupported backup version: 3', '3', 'إصدار النسخة'],
    ['Collection "orders" is not a list', 'orders', 'المجموعة'],
    ['Not a PawNest backup (kind must be pawnest-backup)', 'pawnest-backup', 'نسخة احتياطية من PawNest'],
  ];
  for (const [raw, detail, arabic] of cases) {
    const result = localizeError(raw, FALLBACK, arOnly);
    assert.ok(result.includes(arabic), `Arabic translation missing for "${raw}"`);
    assert.ok(result.includes(detail), `dynamic detail lost for "${raw}"`);
    assert.equal(localizeError(raw, FALLBACK, enOnly), raw);
  }
});

test('prefix details are translated or dropped, never left as raw English in Arabic', () => {
  const translated = [
    ['Saved locally only — Supabase sync failed: offline', 'offline', 'لا يوجد اتصال بقاعدة البيانات'],
    ['Publishing failed: Failed to fetch', 'Failed to fetch', 'تعذّر الاتصال بالخدمة'],
  ];
  for (const [raw, englishDetail, arabicDetail] of translated) {
    const result = localizeError(raw, FALLBACK, arOnly);
    assert.ok(result.includes(arabicDetail), `known detail not translated for "${raw}": ${result}`);
    assert.ok(!result.includes(englishDetail), `raw English leaked for "${raw}": ${result}`);
    assert.equal(localizeError(raw, FALLBACK, enOnly), raw);
  }
  const dropped = [
    ['Could not verify whether the image file is shared, so it was kept: rls denied', 'rls denied', 'تعذّر التحقق'],
    ['Saved locally, but publishing to Supabase failed: timeout', 'timeout', 'حُفظ محليًا'],
    ['Publishing failed: duplicate key', 'duplicate key', 'فشل النشر'],
    ['Resolve demo placeholders before publishing: [PHONE]', '[PHONE]', 'النصوص التجريبية'],
  ];
  for (const [raw, englishDetail, arabic] of dropped) {
    const result = localizeError(raw, FALLBACK, arOnly);
    assert.ok(result.includes(arabic), `Arabic translation missing for "${raw}": ${result}`);
    assert.ok(!result.includes(englishDetail), `raw English leaked for "${raw}": ${result}`);
    assert.ok(!result.endsWith(':'), `dangling colon for "${raw}": ${result}`);
    assert.equal(localizeError(raw, FALLBACK, enOnly), raw);
  }
});

test('common Supabase, network and staff-admin errors map to Arabic and keep English raw', () => {
  const cases = [
    ['Failed to fetch', 'تعذّر الاتصال بالخدمة'],
    ['TypeError: Failed to fetch', 'تعذّر الاتصال بالخدمة'],
    ['NetworkError when attempting to fetch resource.', 'تعذّر الاتصال بالخدمة'],
    ['Load failed', 'تعذّر تحميل البيانات'],
    ['Network request failed', 'فشل طلب الشبكة'],
    ['Request timed out.', 'انتهت مهلة الطلب'],
    ['Failed to send a request to the Edge Function', 'دالة الخادم'],
    ['Edge Function returned a non-2xx status code', 'دالة الخادم'],
    ['Relay Error', 'خدمة Supabase'],
    ['Auth session missing!', 'جلسة الدخول'],
    ['Invalid login credentials', 'غير صحيحة'],
    ['JWT expired', 'جلسة الدخول'],
    ['Invalid Refresh Token: Refresh Token Not Found', 'جلسة الدخول'],
    ['Bucket not found', 'مجلد التخزين'],
    ['The object was not found', 'الملف غير موجود'],
    ['Payload too large', 'حجم الملف'],
    ['JSON object requested, multiple (or no) rows returned', 'صفًا واحدًا'],
    ['Cannot coerce the result to a single JSON object', 'صفًا واحدًا'],
    ['deadlock detected', 'تعارض'],
  ];
  for (const [raw, arabic] of cases) {
    const result = localizeError(raw, FALLBACK, arOnly);
    assert.ok(result.includes(arabic), `missing Arabic meaning for "${raw}": ${result}`);
    assert.equal(localizeError(raw, FALLBACK, enOnly), raw, `English fallback changed for "${raw}"`);
  }
});

test('dynamic Supabase database errors keep identifiers inside Arabic messages', () => {
  const cases = [
    ['new row violates row-level security policy for table "products"', 'products', 'سياسة أمان الصفوف'],
    ['permission denied for table orders', 'orders', 'ليست لديك صلاحية'],
    ['permission denied for schema public', 'public', 'ليست لديك صلاحية'],
    ['new row for relation "products" violates check constraint "products_price_check"', 'products_price_check', 'الشرط المطلوب'],
    ['duplicate key value violates unique constraint "products_sku_key"', 'products_sku_key', 'قيمة مكررة'],
    ['insert or update on table "orders" violates foreign key constraint "orders_product_id_fkey"', 'orders_product_id_fkey', 'مرتبطة بسجل غير موجود'],
    ['update or delete on table "products" violates foreign key constraint "order_items_product_id_fkey" on table "order_items"', 'order_items_product_id_fkey', 'بسجلات أخرى'],
    ['null value in column "sku" of relation "products" violates not-null constraint', 'sku', 'مطلوب'],
    ['invalid input syntax for type uuid: "abc"', 'abc', 'قيمة المعرّف غير صالحة'],
    ['value too long for type character varying(80)', '80', 'أطول من الحد'],
    ['relation "public.products" does not exist', 'public.products', 'الجدول'],
    ['column products.sku does not exist', 'products.sku', 'العمود'],
    ['function public.reserve_stock(uuid, integer) does not exist', 'public.reserve_stock', 'الدالة'],
    ["Could not find the table 'public.products' in the schema cache", 'public.products', 'قاعدة البيانات'],
    ['Password should be at least 12 characters.', '12', 'كلمة المرور'],
    ['For security purposes, you can only request this after 30 seconds.', '30', 'أسباب أمنية'],
    ['mime type text/html is not supported', 'text/html', 'غير مدعوم'],
  ];
  for (const [raw, detail, arabic] of cases) {
    const result = localizeError(raw, FALLBACK, arOnly);
    assert.ok(result.includes(arabic), `missing Arabic meaning for "${raw}": ${result}`);
    assert.ok(result.includes(detail), `detail lost for "${raw}": ${result}`);
    assert.equal(localizeError(raw, FALLBACK, enOnly), raw, `English fallback changed for "${raw}"`);
  }
});

test('every used Admin i18n key exists in Arabic and English, with no unused Admin keys', () => {
  const require = createRequire(import.meta.url);
  const ts = require('typescript');
  const sourceFile = (source) =>
    ts.createSourceFile('i18n.ts', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const variableObject = (source, name) => {
    let result;
    const visit = (node) => {
      if (
        ts.isVariableDeclaration(node) &&
        ts.isIdentifier(node.name) &&
        node.name.text === name &&
        node.initializer &&
        ts.isObjectLiteralExpression(node.initializer)
      ) {
        result = node.initializer;
      }
      ts.forEachChild(node, visit);
    };
    visit(sourceFile(source));
    assert.ok(result, `missing ${name} object`);
    return result;
  };
  const propertyName = (node) =>
    ts.isIdentifier(node) || ts.isStringLiteral(node) ? node.text : node.getText();
  const leafPaths = (object, prefix = '') => {
    const paths = [];
    for (const property of object.properties) {
      if (!ts.isPropertyAssignment(property)) continue;
      const path = prefix ? `${prefix}.${propertyName(property.name)}` : propertyName(property.name);
      if (!ts.isObjectLiteralExpression(property.initializer)) continue;
      const hasEnglish = property.initializer.properties.some(
        (child) => ts.isPropertyAssignment(child) && propertyName(child.name) === 'en',
      );
      if (hasEnglish) paths.push(path);
      else paths.push(...leafPaths(property.initializer, path));
    }
    return paths;
  };

  const dict = variableObject(read('src/i18n/translations.ts'), 'dict');
  const admin = dict.properties.find(
    (property) => ts.isPropertyAssignment(property) && propertyName(property.name) === 'admin',
  );
  assert.ok(admin, 'English dictionary has no admin section');
  const enKeys = new Set(leafPaths(admin.initializer, 'admin'));
  const arObject = variableObject(read('src/i18n/ar.ts'), 'arDict');
  const arKeys = new Set(
    arObject.properties
      .filter(ts.isPropertyAssignment)
      .map((property) => propertyName(property.name))
      .filter((key) => key.startsWith('admin.')),
  );

  assert.deepEqual([...arKeys].sort(), [...enKeys].sort(), 'Admin key sets differ between Arabic and English');

  const used = new Set();
  const dynamicPrefixes = new Set();
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (/\.(ts|tsx)$/.test(entry.name)) {
        const source = fs.readFileSync(file, 'utf8');
        for (const match of source.matchAll(/\bt\(\s*['"`](admin\.[^'"`]+)['"`]/g)) {
          const key = match[1];
          const dynamic = key.indexOf('${');
          if (dynamic === -1) used.add(key);
          else dynamicPrefixes.add(key.slice(0, dynamic));
        }
      }
    }
  };
  walk(path.join(ROOT_DIR, 'src'));

  for (const key of used) {
    assert.ok(enKeys.has(key), `Used Admin key is missing in English: ${key}`);
    assert.ok(arKeys.has(key), `Used Admin key is missing in Arabic: ${key}`);
  }
  for (const key of enKeys) {
    const usedDirectly = used.has(key);
    const usedDynamically = [...dynamicPrefixes].some((prefix) => key.startsWith(prefix));
    assert.ok(usedDirectly || usedDynamically, `Unused Admin key: ${key}`);
  }
});

test('every static Admin library error message has a known Arabic translation', () => {
  const libs = [
    'src/lib/productAdmin.ts',
    'src/lib/adminImages.ts',
    'src/lib/catalogRules.mjs',
    'src/lib/deliveryZones.ts',
    'src/lib/legalStore.ts',
    'src/lib/promoCodes.ts',
    'src/lib/contentCms.ts',
    'src/lib/contentRules.mjs',
    'src/lib/storefrontConfig.ts',
    'src/lib/storeSettings.ts',
    'src/lib/cloud.ts',
    'src/lib/bot-sync.mjs',
    'src/lib/newsletter.ts',
    'src/lib/backupRules.mjs',
    'supabase/functions/staff-admin/index.ts',
  ];
  // Codes and names that are not shown to the user as text.
  const nonMessages = new Set(['not_configured', '54000', 'public', 'staff-admin']);
  const dynamic = [
    /^Could not verify/,
    /^Product deleted, but image file/,
    /^Publishing failed: /,
    /^Saved locally, but publishing to Supabase failed: /,
    /^Collection "/,
    /^A .* row has no identity/,
    /^Not a PawNest backup/,
    /^Unsupported backup version/,
  ];
  for (const file of libs) {
    const source = read(file);
    const found = new Set();
    for (const re of [
      /\berror:\s*'([^'\\]*(?:\\.[^'\\]*)*)'/g,
      /\bthrow new Error\('([^'\\]*(?:\\.[^'\\]*)*)'\)/g,
      /\berrors\.push\('([^'\\]*(?:\\.[^'\\]*)*)'\)/g,
      /\bmessage:\s*'([^'\\]*(?:\\.[^'\\]*)*)'/g,
      /\bconst message\s*=\s*'([^'\\]*(?:\\.[^'\\]*)*)'/g,
    ]) {
      for (const match of source.matchAll(re)) found.add(match[1]);
    }
    for (const message of found) {
      if (nonMessages.has(message) || dynamic.some((re) => re.test(message))) continue;
      assert.ok(
        KNOWN_MESSAGES[message] && HAS_ARABIC.test(KNOWN_MESSAGES[message]),
        `${file}: library message has no Arabic translation: ${message}`,
      );
    }
  }
});

test('Admin screens have no hardcoded English UI text outside the bilingual helper', () => {
  const files = [
    ...fs
      .readdirSync(path.join(ROOT_DIR, 'src/components/admin'))
      .filter((name) => name.endsWith('.tsx'))
      .map((name) => `src/components/admin/${name}`),
    'src/pages/Admin.tsx',
    'src/pages/AdminPasswordRecovery.tsx',
  ];
  // Brands, language codes and technical labels that stay as-is.
  const allowed = /^(PawNest|SKU|CSV|JSON|FAQ|SAR|EN ✓|EN —|AR ✓|AR —|H2|H3|LTR|RTL|Promise|PawNest Care Team|X \/ Twitter)$/i;
  const findings = [];
  for (const file of files) {
    const lines = read(file).split('\n');
    lines.forEach((line, index) => {
      const number = index + 1;
      if (/^\s*(import |\/\/|\*|export .* from|type |interface )/.test(line)) return;
      const stripped = line
        .replace(/className=(["'`])(?:\\.|(?!\1).)*\1/g, '')
        .replace(/className=\{`[^`]*`\}/g, '')
        .replace(/className=\{[^}]*\}/g, '');
      if (/\ben:\s*['"`]/.test(stripped) && /\bar:\s*['"`]/.test(stripped)) return;
      for (const match of stripped.matchAll(/>([^<>{}]*[A-Za-z]{2,}[^<>{}]*)</g)) {
        const text = match[1].trim();
        if (!text || HAS_ARABIC.test(text) || allowed.test(text)) continue;
        if (/[.();=]/.test(text) || /^[a-z0-9-_]+$/.test(text)) continue;
        findings.push(`${file}:${number} JSX text: ${text.slice(0, 60)}`);
      }
      for (const match of stripped.matchAll(
        /\b(placeholder|aria-label|title|label|hint|description|alt|body|emptyLabel|confirmText)="([^"]*[A-Za-z]{2,}[^"]*)"/g,
      )) {
        const value = match[2];
        if (HAS_ARABIC.test(value) || allowed.test(value)) continue;
        if (/^\/images\/\.\.\.|^https:\/\/|^[a-z0-9-]+$/.test(value)) continue;
        findings.push(`${file}:${number} ${match[1]}="${value.slice(0, 60)}"`);
      }
      for (const match of stripped.matchAll(
        /(?:window\.)?(?:confirm|alert|prompt)\(\s*['"`]([^'"`]*[A-Za-z]{2,}[^'"`]*)['"`]/g,
      )) {
        if (!HAS_ARABIC.test(match[1])) findings.push(`${file}:${number} dialog: ${match[1].slice(0, 60)}`);
      }
      for (const match of stripped.matchAll(
        /\bset(?:Error|Notice|Status|Message|SignInError|SyncError|FormError)\(\s*(['"])([^'"]*[A-Za-z]{2,}[^'"]*)\1/g,
      )) {
        if (!HAS_ARABIC.test(match[2])) findings.push(`${file}:${number} status text: ${match[2].slice(0, 60)}`);
      }
    });
  }
  assert.deepEqual(findings, [], `English-only Admin UI text found:\n${findings.join('\n')}`);
});

const LOCALIZED = [
  'src/components/admin/Mascot.tsx',
  'src/components/admin/MascotPreview.tsx',
  'src/components/admin/ActivityLogPanel.tsx',
  'src/components/admin/AnalyticsPanel.tsx',
  'src/components/admin/StoreSettingsPanel.tsx',
  'src/components/admin/BackupPanel.tsx',
  'src/components/admin/ModerationPanel.tsx',
];

test('localized Admin panels read the shared locale hook and provide Arabic for every pair', () => {
  for (const file of LOCALIZED) {
    const source = read(file);
    assert.match(source, /useLocale\(\)/, `${file} must use the shared locale context`);
    const count = assertBilingualPairs(source, file);
    assert.ok(count >= 4, `${file} should carry real bilingual UI copy`);
  }
});

test('3D Bird Bot keeps every switch, slider, enum and help text bilingual without changing behaviour', () => {
  const mascot = read('src/components/admin/Mascot.tsx');
  // Original behaviour hooks stay intact.
  for (const marker of [
    'updateMascotSettings',
    'resetMascotSettings',
    'publishMascotSettings',
    'requestBirdsHome',
    'startMascotSync',
    'Show 3D Bird on the storefront',
    'How 3D Bird reads the visitor',
    'Behaviour switches',
  ]) {
    assert.ok(mascot.includes(marker), `Mascot lost required behaviour or identifier: ${marker}`);
  }
  // Every switch has a label and hint in both languages (15 switches).
  assert.ok((mascot.match(/label: \{ en:/g) ?? []).length >= 15, 'every switch needs an English and Arabic label');
  assert.ok((mascot.match(/hint: \{\s*en:/g) ?? []).length >= 15, 'every switch needs an English and Arabic hint');
  // No short hardcoded English helpers left in the previously English-only labels.
  assert.doesNotMatch(mascot, />\s*Retry\s*</);
  assert.doesNotMatch(mascot, />\s*Reset defaults\s*</);
  assert.doesNotMatch(mascot, /label: 'Show 3D Bird/);
  // Mascot config defaults and storage were not touched by this change.
  const preview = read('src/components/admin/MascotPreview.tsx');
  assert.ok(preview.includes('3D Bird is hidden on the storefront'));
  assert.match(preview, /useLocale\(\)/);
  assert.match(preview, /Test chirp/);
  assert.match(preview, /3D Bird is hidden on the storefront', ar: 'الطائر ثلاثي الأبعاد مخفي عن المتجر'/);
});

test('shared Admin UI, confirmation and time formatting support Arabic', () => {
  const ui = read('src/components/admin/ui.tsx');
  assert.match(ui, /aria-label=\{L\(\{ en: 'Close dialog', ar: 'إغلاق النافذة' \}\)\}/);
  assert.match(ui, /emptyLabel \?\? L\(\{ en: 'No activity in this period', ar: 'لا يوجد نشاط في هذه الفترة' \}\)/);
  assert.match(ui, /role="dialog"[\s\S]*?aria-labelledby=\{titleId\}/);
  const confirm = read('src/components/admin/ConfirmDialog.tsx');
  assert.match(confirm, /L\(request\.cancel \?\? \{ en: 'Cancel', ar: 'إلغاء' \}\)/);
  const constants = read('src/components/admin/constants.ts');
  assert.match(constants, /export function timeAgo\(iso: string, lang: Lang = 'en'\)/);
  assert.match(constants, /if \(lang === 'ar'\)/);
  assert.match(constants, /'الآن'/);
  assert.match(constants, /قبل \$\{minutes\} د/);
  // Existing English output stays byte-for-byte the same.
  for (const english of ["'just now'", '`${minutes}m ago`', '`${hours}h ago`', '`${days}d ago`']) {
    assert.ok(constants.includes(english), `timeAgo lost English output ${english}`);
  }
});

test('review and Q&A moderation keeps user content, enum values and admin actions intact', () => {
  const moderation = read('src/components/admin/ModerationPanel.tsx');
  for (const technical of [
    "setReviewStatus(review.id, 'approved')",
    "setReviewStatus(review.id, 'rejected')",
    "setQuestionStatus(qa.id, 'hidden')",
    "answerProductQuestion(qa.id, currentDraft, 'PawNest Care Team', 'published')",
    'removeReview(review.id)',
    'deleteProductQuestion(id)',
  ]) {
    assert.ok(moderation.includes(technical), `moderation behaviour changed: ${technical}`);
  }
  // Enum labels are translated for display; stored values remain English.
  assert.match(moderation, /تمت الموافقة/);
  assert.match(moderation, /غير متوفر في المخزون|قيد الانتظار/);
  assert.doesNotMatch(moderation, />\s*Approve\s*</);
  assert.doesNotMatch(moderation, />\s*Save & Publish\s*</);
});

test('Aseel Bot localizes its UI, toasts, dialogs and timeAgo calls without translating stored content', () => {
  const bot = read('src/components/admin/Bot.tsx');
  assert.match(bot, /const \{ L, lang \} = useLocale\(\)/);
  assertBilingualPairs(bot, 'src/components/admin/Bot.tsx');
  // Every timeAgo call receives the current language.
  const timeAgoCalls = [...bot.matchAll(/timeAgo\(([^)]*)\)/g)].map((m) => m[1]);
  assert.ok(timeAgoCalls.length >= 4, 'Bot still formats conversation times');
  for (const args of timeAgoCalls) {
    assert.match(args, /,\s*lang\b/, `timeAgo(${args}) must pass lang`);
  }
  // Confirmation dialogs, placeholders and toasts are bilingual.
  for (const ar of [
    'حذف هذا الرد من البوت؟',
    'حذف جميع المحادثات المحفوظة؟',
    'حذف هذه المحادثة المحفوظة؟',
    'حذف سجل الأسئلة التي لم تُجب؟',
    'إعادة أصيل إلى قاعدة المعرفة الأساسية وحذف جميع المحادثات المحفوظة؟',
    'هل توصلون إلى الرياض؟',
  ]) {
    assert.ok(bot.includes(ar), `Bot.tsx is missing Arabic dialog copy: ${ar}`);
  }
  // Stored knowledge answers and conversation text remain untouched.
  assert.ok(bot.includes('{entry.answer}'));
  assert.ok(bot.includes('{message.text}'));
  assert.ok(bot.includes("matchKnowledge(text, bot.knowledge)"));
  assert.ok(bot.includes("resetBotData()"));
  assert.ok(bot.includes('BOT_CATEGORIES'));
  assert.ok(!bot.includes('updateMascotSettings'));
});

test('Aseel AI and Automation panel localizes policy, provider, usage, model table and statuses', () => {
  const auto = read('src/components/admin/Automation.tsx');
  assert.match(auto, /const \{ L, lang \} = useLocale\(\)/);
  assertBilingualPairs(auto, 'src/components/admin/Automation.tsx');
  assertSharedLocalizer(auto, 'Automation');
  for (const ar of [
    'محرك الذكاء الاصطناعي مفعّل',
    'ردود من مصادر المتجر فقط',
    'نشر إعدادات الذكاء الاصطناعي العامة',
    'تعذّر نشر الإعدادات.',
    'فشل اختبار الاتصال. تحقق من متغيرات المزوّد في Vercel.',
    'الإجراءات المحمية',
    'النماذج الموثقة المتاحة',
  ]) {
    assert.ok(auto.includes(ar), `Automation.tsx is missing Arabic copy: ${ar}`);
  }
  // Behaviour stays intact.
  for (const marker of [
    'saveAseelAiConfig(form)',
    'testAseelConnection()',
    'fetchAseelStatus(discover)',
    'canManageStoreSettings(role)',
    'toggleProviderDisabled(provider.id)',
    'togglePriority(provider.id)',
    'SAFE_ACTION_OPTIONS',
    'GUARDED_ACTIONS',
  ]) {
    assert.ok(auto.includes(marker), `Automation behaviour changed: ${marker}`);
  }
  // Technical values stay LTR.
  assert.match(auto, /dir="ltr"[\s\S]*?value=\{form\.maxReplyChars\}/);
  assert.match(auto, /dir="rtl"[\s\S]*?value=\{form\.welcomeAr\}/);
});

test('StorefrontControls localizes validation, status, dialogs and bundle controls without changing saving logic', () => {
  const src = read('src/components/admin/StorefrontControls.tsx');
  assert.match(src, /const \{ L \} = useLocale\(\)/);
  assertBilingualPairs(src, 'src/components/admin/StorefrontControls.tsx');
  assertSharedLocalizer(src, 'StorefrontControls');
  for (const ar of [
    'يجب أن يكون سعر الباقة رقمًا أكبر من 0.',
    'تاريخ انتهاء الحملة غير صالح. اختر تاريخًا صحيحًا أو امسحه.',
    'تم نشر إعدادات واجهة المتجر.',
    'حفظ ونشر',
    'توجد تغييرات غير محفوظة — استخدم حفظ ونشر لتطبيقها أو إلغاء لتجاهلها.',
    'باقة البداية الملكية والخصم المرتبط',
    'استعادة إعدادات الصفحة الرئيسية الافتراضية؟',
  ]) {
    assert.ok(src.includes(ar), `StorefrontControls is missing Arabic copy: ${ar}`);
  }
  for (const marker of [
    'saveStorefrontConfig({',
    'resetStorefrontConfigLocal()',
    'loadRemoteStorefrontConfig()',
    'moveBundleInclude(prev.includes, index, direction)',
    'beforeunload',
  ]) {
    assert.ok(src.includes(marker), `StorefrontControls behaviour changed: ${marker}`);
  }
  assert.doesNotMatch(src, />\s*Reset Defaults\s*</);
  assert.doesNotMatch(src, />\s*Save & Publish\s*</);
});

test('ContentStudio localizes tabs, editors, validation, FAQ and About copy while keeping CMS logic', () => {
  const src = read('src/components/admin/ContentStudio.tsx');
  assert.ok((src.match(/useLocale\(\)/g) ?? []).length >= 4, 'every studio section reads the locale');
  assertBilingualPairs(src, 'src/components/admin/ContentStudio.tsx');
  assertSharedLocalizer(src, 'ContentStudio');
  for (const ar of [
    'مجلة العناية',
    'استوديو المحتوى',
    'تم حذف المقال',
    'إدارة الأسئلة الشائعة',
    'تحميل الأسئلة الشائعة الافتراضية',
    'من نحن وقصة العلامة والثقة',
    'حذف السؤال',
  ]) {
    assert.ok(src.includes(ar), `ContentStudio is missing Arabic copy: ${ar}`);
  }
  for (const marker of [
    'validateArticle(next)',
    'validateFaq(entry)',
    'saveCmsArticle(next)',
    'deleteCmsArticle(article.id)',
    'saveSiteContent({ ...draft, storyParagraphs })',
    'saveFaqs(entries)',
    'moveFaq(entries, entry.id, \'up\')',
  ]) {
    assert.ok(src.includes(marker), `ContentStudio behaviour changed: ${marker}`);
  }
  // Stored English content is not translated.
  assert.ok(src.includes('{article.title.en}'));
  assert.ok(src.includes('{entry.question.en}'));
});

test('ProductManager localizes every editor tab, validation, stock editor and category panel', () => {
  const src = read('src/components/admin/ProductManager.tsx');
  assert.ok((src.match(/useLocale\(\)/g) ?? []).length >= 2, 'StockEditor and ProductManager both read the locale');
  assertBilingualPairs(src, 'src/components/admin/ProductManager.tsx');
  assertSharedLocalizer(src, 'ProductManager');
  for (const ar of [
    'التفاصيل الأساسية',
    'المتغيرات والمخزون',
    'محركات البحث والظهور',
    'أدخل عددًا صحيحًا غير صفر.',
    'السبب مطلوب.',
    'اسم المنتج بالإنجليزية مطلوب.',
    'رمز SKU مطلوب.',
    'أضف صورة واحدة على الأقل قبل نشر هذا المنتج.',
    'تم إنشاء المنتج.',
    'حذف هذا التصنيف؟ لا يمكن حذف التصنيفات المستخدمة في المنتجات.',
    'حذف هذا المتغير؟ لا يمكن حذف المتغيرات المستخدمة في الطلبات.',
    'إدارة الكتالوج',
    'مخزون على مستوى المنتج',
    'تحديث',
    'لم يُحفظ بعد',
  ]) {
    assert.ok(src.includes(ar), `ProductManager is missing Arabic copy: ${ar}`);
  }
  for (const marker of [
    'setError(localizeCause(cause, {',
    'localizeError(result.warning',
    'const MOVEMENT_LABELS',
  ]) {
    assert.ok(src.includes(marker), `ProductManager library messages are not localized: ${marker}`);
  }
  for (const marker of [
    'adjustStock(productId, variantId, value, reason)',
    'saveProduct(form, wasNew)',
    'deleteProduct(savedProduct.id)',
    'deleteCategory(category.id)',
    'saveCategory(catForm)',
    'setProductStatus(savedProduct.id, status)',
    'uploadProductImage(savedId, file',
    'updateProductImageMeta(image.id',
    'setGalleryVisibility(image.id, next)',
    'addSizeVariant(savedId, newVariantSize, newVariantSku)',
    'deleteVariant(variant.id)',
  ]) {
    assert.ok(src.includes(marker), `ProductManager behaviour changed: ${marker}`);
  }
  // Stored product fields and Latin technical fields stay as they are.
  assert.ok(src.includes('{product.name_en}'));
  assert.ok(src.includes('placeholder="النص البديل — العربية"'));
  assert.doesNotMatch(src, />\s*Add new item\s*</);
  assert.doesNotMatch(src, />\s*Create product\s*</);
});

test('small Admin leftovers are localized without changing stored data', () => {
  const desk = read('src/components/admin/Desk.tsx');
  assert.match(desk, /L\(\{ en: 'Unsaved changes', ar: 'تغييرات غير محفوظة' \}\)/);

  const staff = read('src/components/admin/StaffAccounts.tsx');
  assert.ok(staff.includes("import { localizeError } from './adminMessages'"));
  assert.match(staff, /localizeError\(raw, \{ en: 'The staff request failed\.'/);
  assert.ok(KNOWN_MESSAGES['Supabase is not configured'] === 'لم يتم إعداد Supabase.');
  assert.match(staff, /const roleLabel = \(value: DeskRole\)/);
  assert.match(staff, /en: 'enabled', ar: 'مفعّل'/);
  assert.match(staff, /callStaffAdmin<\{ staff: StaffRow\[\] \}>\(\{ action: 'list' \}\)/);

  const legal = read('src/components/admin/LegalPoliciesPanel.tsx');
  // Stored audit label stays in English; only the display is Arabic.
  assert.match(legal, /actorLabel = 'Store Owner'/);
  assert.match(legal, /value === 'Store Owner' \? L\(\{ en: 'Store Owner', ar: 'مالك المتجر' \}\) : value/);
  assert.match(legal, /actorDisplay\(rev\.actorLabel\)/);

  const storefront = read('src/components/admin/StorefrontControls.tsx');
  assertSharedLocalizer(storefront, 'StorefrontControls');
  assert.ok(KNOWN_MESSAGES['Saved on this device only — sign in with a Supabase admin account to publish globally.']);
  assert.match(storefront, /saveStorefrontConfig\(\{/);
});

test('store settings keep technical fields LTR and required validations in both languages', () => {
  const settings = read('src/components/admin/StoreSettingsPanel.tsx');
  assert.match(settings, /en: 'Phone and WhatsApp are required\.', ar: 'رقم الهاتف ورقم واتساب مطلوبان\.'/);
  assert.match(settings, /en: 'Unsaved changes — use Save & publish to apply them or Cancel to discard them\.',\s*ar: 'توجد تغييرات غير محفوظة/);
  assert.match(settings, /dir="ltr"[\s\S]*?draft\.email/);
  assert.match(settings, /saveStoreSettings\(\{/);
  assert.match(settings, /resetStoreSettingsLocal\(\)/);
});
