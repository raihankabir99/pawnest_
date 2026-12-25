/**
 * Shared English → Arabic text for messages returned or thrown by Admin libraries.
 *
 * The screen keeps `en` exactly as the library sent it. Arabic shows the known
 * translation, or only the Arabic fallback when the text is unknown (for
 * example a database or Edge Function error).
 */
export type Bilingual = { en: string; ar: string };
export type Translate = (value: Bilingual) => string;

const HAS_ARABIC = /[\u0600-\u06FF]/;

/** Exact library messages and codes, keyed by their English text. */
export const KNOWN_MESSAGES: Record<string, string> = {
  // Product manager, admin images and catalogue image rules.
  'Supabase is not configured in this build.': 'لم يتم إعداد Supabase في هذا الإصدار.',
  'Sign in with an Admin account first.': 'سجّل الدخول بحساب المسؤول أولًا.',
  'Product ID must use lowercase letters, numbers and single hyphens.':
    'يجب أن يستخدم معرّف المنتج أحرفًا إنجليزية صغيرة وأرقامًا وشرطات مفردة فقط.',
  'SKU must be 2–64 letters, numbers, dots, hyphens or underscores.':
    'يجب أن يتكون SKU من 2 إلى 64 حرفًا أو رقمًا أو نقطة أو شرطة أو شرطة سفلية.',
  'English product name is required.': 'اسم المنتج بالإنجليزية مطلوب.',
  'Choose a category.': 'اختر تصنيفًا.',
  'Regular price must be 0 or more.': 'يجب أن يكون السعر العادي 0 أو أكثر.',
  'Compare-at price must be at least the regular price.': 'يجب أن يكون السعر قبل الخصم مساويًا للسعر العادي أو أعلى منه.',
  'Choose an existing category.': 'اختر تصنيفًا موجودًا.',
  'Choose a bird species / family.': 'اختر فصيلة الطائر.',
  'Price must be 0 or more.': 'يجب أن يكون السعر 0 أو أكثر.',
  'This product is used by an order or inventory record. Archive it instead.':
    'هذا المنتج مستخدم في طلب أو سجل مخزون. أرشفه بدلًا من حذفه.',
  'English category name is required.': 'اسم التصنيف بالإنجليزية مطلوب.',
  'Category ID must use lowercase letters, numbers and single hyphens.':
    'يجب أن يستخدم معرّف التصنيف أحرفًا إنجليزية صغيرة وأرقامًا وشرطات مفردة فقط.',
  'This category is used by products or sub-categories. Archive it instead.':
    'هذا التصنيف مستخدم في منتجات أو تصنيفات فرعية. أرشفه بدلًا من حذفه.',
  'Image record deleted, but the file is still used by another product and was kept.':
    'حُذف سجل الصورة، لكن الملف ما زال مستخدمًا في منتج آخر فتم الاحتفاظ به.',
  'The Gallery migration is not applied. Approve and apply 20261217090000_catalog_gallery_and_admin.sql first.':
    'لم يُطبَّق ترحيل المعرض. اعتمد الترحيل 20261217090000_catalog_gallery_and_admin.sql وطبّقه أولًا.',
  'Choose a size.': 'اختر مقاسًا.',
  'Variant SKU must be 2–64 letters, numbers, dots, hyphens or underscores.':
    'يجب أن يتكون SKU للمتغير من 2 إلى 64 حرفًا أو رقمًا أو نقطة أو شرطة أو شرطة سفلية.',
  'This variant is used by an order. Deactivate it instead.': 'هذا المتغير مستخدم في طلب. عطّله بدلًا من حذفه.',
  'Enter a non-zero whole-number stock change.': 'أدخل تغييرًا في المخزون بعدد صحيح غير صفر.',
  'Enter a reason for the stock change.': 'أدخل سببًا لتعديل المخزون.',
  'The uploaded image URL could not be created.': 'تعذّر إنشاء رابط الصورة المرفوعة.',
  'No image file was selected.': 'لم يتم اختيار ملف صورة.',
  'Only JPEG, PNG, WebP or AVIF images are allowed.': 'يُسمح فقط بصور JPEG أو PNG أو WebP أو AVIF.',
  'The image file is empty or unreadable.': 'ملف الصورة فارغ أو غير قابل للقراءة.',
  'The image is larger than the 5 MB limit.': 'حجم الصورة أكبر من الحد المسموح 5 ميجابايت.',

  // Aseel AI settings and connection tests.
  'Supabase is not configured — global AI settings require a signed-in Admin session.':
    'Supabase غير مهيأ — تتطلب إعدادات الذكاء الاصطناعي العامة جلسة دخول بحساب المسؤول.',
  'Only an Admin account may change global Aseel AI settings.':
    'لا يمكن تعديل إعدادات أصيل للذكاء الاصطناعي إلا من حساب المسؤول.',
  'Connection test timed out or failed.': 'انتهت مهلة اختبار الاتصال أو فشل الاختبار.',
  'Invalid AI endpoint': 'رابط خدمة الذكاء الاصطناعي غير صالح',
  'Unable to reach /api/aseel-ai': 'تعذّر الوصول إلى /api/aseel-ai',
  'AI backend disabled': 'خدمة الذكاء الاصطناعي معطّلة',
  'No active AI provider is configured on the server.': 'لا يوجد مزوّد ذكاء اصطناعي مفعّل على الخادم.',
  'Aseel AI is currently disabled by the store administrator.': 'الذكاء الاصطناعي في أصيل معطّل حاليًا من مسؤول المتجر.',

  // Storefront settings.
  'Saved locally on this device only — Supabase is not configured.': 'حُفظ على هذا الجهاز فقط — لم يتم إعداد Supabase.',
  'Saved on this device only — sign in with a Supabase admin account to publish globally.':
    'حُفظ على هذا الجهاز فقط — سجّل الدخول بحساب مسؤول في Supabase للنشر للجميع.',
  'Newer storefront settings were published from another device. Reload latest before publishing your changes.':
    'نُشرت إعدادات أحدث لواجهة المتجر من جهاز آخر. أعد تحميل الأحدث قبل نشر تغييراتك.',

  // Content rules and CMS saves.
  'Article is missing': 'المقال مفقود',
  'English title needs at least 3 characters': 'يحتاج العنوان الإنجليزي إلى 3 أحرف على الأقل',
  'Slug needs at least 3 characters': 'يحتاج الرابط المختصر إلى 3 أحرف على الأقل',
  'Slug can use lowercase letters, numbers and single hyphens only':
    'يسمح الرابط المختصر بالأحرف الإنجليزية الصغيرة والأرقام والشرطة المفردة فقط',
  'An article needs at least one section': 'يحتاج المقال إلى فقرة واحدة على الأقل',
  'Every section needs English body text': 'تحتاج كل فقرة إلى نص إنجليزي',
  'Read time must be between 1 and 120 minutes': 'يجب أن تكون مدة القراءة بين 1 و120 دقيقة',
  'A published article needs a publish date': 'يحتاج المقال المنشور إلى تاريخ نشر',
  'FAQ is missing': 'السؤال مفقود',
  'English question needs at least 5 characters': 'يحتاج السؤال الإنجليزي إلى 5 أحرف على الأقل',
  'English answer needs at least 10 characters': 'تحتاج الإجابة الإنجليزية إلى 10 أحرف على الأقل',
  'Saved on this device only — sign in to publish.': 'حُفظ على هذا الجهاز فقط — سجّل الدخول للنشر.',
  'Saved on this device only — sign in as owner to sync.': 'حُفظ على هذا الجهاز فقط — سجّل الدخول كمالك للمزامنة.',

  // Shared database and 3D Bird publishing.
  'Supabase is not configured': 'لم يتم إعداد Supabase.',
  'Sign in with a staff account to publish settings to every device.':
    'سجّل الدخول بحساب من الفريق لنشر الإعدادات على جميع الأجهزة.',
  'Sign in with a staff account to send this to every device.':
    'سجّل الدخول بحساب من الفريق لإرسال هذا إلى جميع الأجهزة.',
  'Saved locally only — sign in with a staff account to sync knowledge entries.':
    'حُفظ محليًا فقط — سجّل الدخول بحساب من الفريق لمزامنة إدخالات المعرفة.',
  'Knowledge entry synced to Supabase.': 'تمت مزامنة إدخال المعرفة مع Supabase.',
  'Removed locally only — sign in with a staff account to delete from Supabase.':
    'أُزيل محليًا فقط — سجّل الدخول بحساب من الفريق للحذف من Supabase.',
  'Knowledge entry deleted from Supabase.': 'تم حذف إدخال المعرفة من Supabase.',
  'Missing token_key': 'رمز token_key مفقود.',
  'Missing knowledge entry': 'إدخال المعرفة مفقود.',

  // Delivery zones.
  'not_configured': 'قاعدة البيانات المشتركة غير مهيأة.',
  'Delivery zones returned no rows.': 'لم تُرجع مناطق التوصيل أي صفوف.',
  'Delivery zones returned no readable rows.': 'لم تُرجع مناطق التوصيل صفوفًا قابلة للقراءة.',
  'Could not load delivery zones.': 'تعذّر تحميل مناطق التوصيل.',
  'The shared database is not configured. Delivery zones cannot be changed.':
    'قاعدة البيانات المشتركة غير مهيأة. لا يمكن تغيير مناطق التوصيل.',
  'Sign in with the owner account to change delivery zones.': 'سجّل الدخول بحساب المالك لتغيير مناطق التوصيل.',
  'The owner session could not be checked. Try signing in again.':
    'تعذّر التحقق من جلسة المالك. حاول تسجيل الدخول مرة أخرى.',
  'A delivery zone with this ID already exists.': 'توجد منطقة توصيل بهذا المعرّف بالفعل.',
  'The owner role is required to change delivery zones.': 'يلزم دور المالك لتغيير مناطق التوصيل.',
  'At least one delivery zone must stay active.': 'يجب أن تبقى منطقة توصيل واحدة نشطة على الأقل.',
  'The shared database refused the change.': 'رفضت قاعدة البيانات المشتركة التغيير.',
  'Check the highlighted fields.': 'تحقق من الحقول المميزة.',
  'The shared database is not configured.': 'قاعدة البيانات المشتركة غير مهيأة.',
  'The delivery zone was not created.': 'لم تُنشأ منطقة التوصيل.',
  'The delivery zone was not updated. Check that the owner session is active.':
    'لم تُحدَّث منطقة التوصيل. تحقق من أن جلسة المالك نشطة.',
  'Saving the zone failed.': 'فشل حفظ المنطقة.',
  'Saved, but the live zone list could not be refreshed on this device.':
    'تم الحفظ، لكن تعذّر تحديث قائمة المناطق الحية على هذا الجهاز.',
  'The delivery zone ID is missing.': 'معرّف منطقة التوصيل مفقود.',
  'Updating the zone failed.': 'فشل تحديث المنطقة.',

  // Legal policies.
  'Complete English and Arabic titles and content before publishing.':
    'أكمل العناوين والمحتوى بالإنجليزية والعربية قبل النشر.',
  'Sign in as the store owner to publish.': 'سجّل الدخول كمالك المتجر للنشر.',
  'Publish failed.': 'تعذّر النشر.',
  'Sign in as the store owner to restore.': 'سجّل الدخول كمالك المتجر للاستعادة.',
  'Restore failed.': 'تعذّرت الاستعادة.',
  'This revision cannot be restored because it is incomplete or contains placeholders.':
    'لا يمكن استعادة هذا الإصدار لأنه غير مكتمل أو يحتوي على نصوص تجريبية.',
  'unsupported_slug': 'معرّف السياسة غير مدعوم.',
  'missing_required_fields': 'حقول مطلوبة ناقصة.',
  'unresolved_placeholders': 'توجد نصوص تجريبية لم تُستبدل.',
  'revision_mismatch': 'الإصدار لا يطابق النسخة الحالية.',
  'invalid_revision_content': 'محتوى الإصدار غير صالح.',

  // Promo codes.
  'Saved locally only — Supabase is not configured.': 'حُفظ محليًا فقط — لم يتم إعداد Supabase.',
  'Saved locally only — publishing to Supabase failed.': 'حُفظ محليًا فقط — فشل النشر إلى Supabase.',
  'Saved locally only; publishing to Supabase failed.': 'حُفظ محليًا فقط؛ فشل النشر إلى Supabase.',

  // Newsletter campaigns.
  'provider_not_configured': 'مزوّد البريد غير مهيأ.',
  'send_failed': 'فشل الإرسال.',
  'offline': 'لا يوجد اتصال بقاعدة البيانات.',

  // Backup validation.
  'The file is not valid JSON': 'الملف ليس JSON صالحًا.',
  'Backup is not a JSON object': 'النسخة الاحتياطية ليست كائن JSON.',
  'Backup has no collections object': 'النسخة الاحتياطية لا تحتوي على كائن المجموعات.',

  // Supabase Auth and sessions.
  'Auth session missing!': 'انتهت جلسة الدخول. سجّل الدخول من جديد.',
  'Invalid login credentials': 'البريد الإلكتروني أو كلمة المرور غير صحيحة.',
  'Email not confirmed': 'لم يُأكَّد البريد الإلكتروني بعد.',
  'Email rate limit exceeded': 'تم تجاوز حد إرسال رسائل البريد. حاول لاحقًا.',
  'Invalid API key': 'مفتاح الاتصال بالخدمة غير صالح.',
  'No API key found in request': 'مفتاح الاتصال بالخدمة مفقود.',
  'JWT expired': 'انتهت صلاحية جلسة الدخول. سجّل الدخول من جديد.',
  'Invalid JWT': 'جلسة الدخول غير صالحة. سجّل الدخول من جديد.',
  'invalid_grant': 'بيانات الدخول غير صالحة أو منتهية. حاول مرة أخرى.',
  'Refresh Token Not Found': 'انتهت جلسة الدخول. سجّل الدخول من جديد.',
  'Invalid Refresh Token: Refresh Token Not Found': 'انتهت جلسة الدخول. سجّل الدخول من جديد.',
  'User from sub claim in JWT does not exist': 'الحساب المرتبط بجلسة الدخول غير موجود.',
  'User already registered': 'هذا البريد الإلكتروني مسجّل بالفعل.',
  'Signups not allowed for this instance': 'التسجيل غير متاح لهذا المشروع.',
  'Anonymous sign-ins are disabled': 'الدخول كزائر غير مفعّل.',
  'Email address is invalid': 'البريد الإلكتروني غير صالح.',
  'Unable to validate email address: invalid format': 'البريد الإلكتروني غير صالح.',

  // Supabase Storage.
  'Bucket not found': 'مجلد التخزين غير موجود.',
  'The specified bucket does not exist': 'مجلد التخزين المطلوب غير موجود.',
  'Object not found': 'الملف غير موجود.',
  'The object was not found': 'الملف غير موجود.',
  'The resource already exists': 'المورد موجود بالفعل.',
  'Payload too large': 'حجم الملف أكبر من الحد المسموح.',
  'The object exceeded the maximum allowed size': 'حجم الملف أكبر من الحد المسموح.',
  'Invalid key': 'اسم الملف أو المسار غير صالح.',
  'Invalid mime type': 'نوع الملف غير مدعوم.',

  // Supabase database responses.
  'JSON object requested, multiple (or no) rows returned':
    'أرجع الاستعلام أكثر من صف أو لم يُرجع أي صف بينما كان المطلوب صفًا واحدًا.',
  'Cannot coerce the result to a single JSON object':
    'أرجع الاستعلام أكثر من صف بينما كان المطلوب صفًا واحدًا.',
  'The result contains 0 rows': 'لم يُرجع الاستعلام أي نتائج.',
  'Requested range not satisfiable': 'نطاق البيانات المطلوب غير متاح.',
  'Invalid request': 'الطلب غير صالح.',
  'there is no unique or exclusion constraint matching the ON CONFLICT specification':
    'تعذّر الحفظ: لا يوجد قيد فريد مطابق.',
  'could not serialize access due to concurrent update':
    'تعذّر الحفظ بسبب تعديل متزامن. أعد المحاولة.',
  'canceling statement due to statement timeout':
    'استغرق الاستعلام وقتًا أطول من الحد المسموح. أعد المحاولة.',
  'deadlock detected': 'حدث تعارض في قاعدة البيانات. أعد المحاولة.',

  // Network, Edge Functions and staff-admin client failures.
  'Failed to fetch': 'تعذّر الاتصال بالخدمة. تحقق من اتصالك بالإنترنت وحاول مرة أخرى.',
  'TypeError: Failed to fetch': 'تعذّر الاتصال بالخدمة. تحقق من اتصالك بالإنترنت وحاول مرة أخرى.',
  'fetch failed': 'تعذّر الاتصال بالخدمة. تحقق من اتصالك بالإنترنت وحاول مرة أخرى.',
  'NetworkError when attempting to fetch resource.':
    'تعذّر الاتصال بالخدمة. تحقق من اتصالك بالإنترنت وحاول مرة أخرى.',
  'Load failed': 'تعذّر تحميل البيانات. تحقق من اتصالك بالإنترنت وحاول مرة أخرى.',
  'Network request failed': 'فشل طلب الشبكة. تحقق من اتصالك بالإنترنت.',
  'The network connection was lost.': 'انقطع الاتصال بالشبكة.',
  'The Internet connection appears to be offline.': 'يبدو أن الاتصال بالإنترنت غير متاح.',
  'Request timed out.': 'انتهت مهلة الطلب. حاول مرة أخرى.',
  'The operation was aborted.': 'أُلغيت العملية.',
  'The user aborted a request.': 'أُلغي الطلب.',
  'Failed to send a request to the Edge Function':
    'تعذّر إرسال الطلب إلى دالة الخادم. تحقق من اتصالك وحاول مرة أخرى.',
  'Edge Function returned a non-2xx status code':
    'أرجعت دالة الخادم خطأ. حاول مرة أخرى أو تحقق من إعداداتها.',
  'Relay Error': 'تعذّر تمرير الطلب عبر خدمة Supabase.',

  // Staff accounts Edge Function.
  'Could not read staff accounts': 'تعذّر قراءة حسابات الفريق.',
  'Staff directory exceeded the safe pagination limit': 'تجاوز دليل الفريق حد الصفحات الآمن.',
  'Method not allowed': 'الطريقة غير مسموحة.',
  'Origin not allowed': 'المصدر غير مسموح.',
  'staff-admin is not configured on this project': 'دالة إدارة الفريق غير مهيأة في هذا المشروع.',
  'Missing access token': 'رمز الدخول مفقود.',
  'Invalid session': 'الجلسة غير صالحة.',
  'This account is disabled': 'هذا الحساب معطّل.',
  'Only the owner can manage staff accounts': 'مالك المتجر فقط يمكنه إدارة حسابات الفريق.',
  'Invalid JSON body': 'نص الطلب JSON غير صالح.',
  'Could not list accounts': 'تعذّر سرد الحسابات.',
  'A valid email is required': 'يلزم بريد إلكتروني صالح.',
  'The password needs 12 characters or more': 'يجب أن تتكون كلمة المرور من 12 حرفًا على الأقل.',
  'Role must be admin or staff': 'يجب أن يكون الدور مسؤول أو موظف.',
  'An account with this email already exists': 'يوجد حساب بهذا البريد الإلكتروني بالفعل.',
  'Could not create the account': 'تعذّر إنشاء الحساب.',
  'A valid userId and role are required': 'يلزم معرّف مستخدم ودور صالحان.',
  'User not found': 'المستخدم غير موجود.',
  'Could not verify active owners': 'تعذّر التحقق من المالكين النشطين.',
  'At least one active owner must stay enabled': 'يجب أن يبقى مالك واحد نشط على الأقل مفعّلًا.',
  'Could not update the role': 'تعذّر تحديث الدور.',
  'A valid userId is required': 'يلزم معرّف مستخدم صالح.',
  'active must be a boolean': 'يجب أن تكون قيمة التفعيل منطقية.',
  'You cannot deactivate your own account': 'لا يمكنك تعطيل حسابك.',
  'Could not update account status': 'تعذّر تحديث حالة الحساب.',
  'Unknown action': 'إجراء غير معروف.',
  'Unexpected server error': 'خطأ غير متوقع في الخادم.',
};

/** Messages that end with dynamic details. The detail stays as sent by the library. */
const KNOWN_PREFIXES: Array<[prefix: string, ar: string]> = [
  ['Saved locally, but publishing to Supabase failed: ', 'حُفظ محليًا، لكن النشر إلى Supabase فشل: '],
  ['Publishing failed: ', 'فشل النشر: '],
  ['Saved locally only — Supabase sync failed: ', 'حُفظ محليًا فقط — فشلت مزامنة Supabase: '],
  ['Removed locally only — Supabase delete failed: ', 'أُزيل محليًا فقط — فشل الحذف من Supabase: '],
  ['Resolved locally only — Supabase update failed: ', 'حُلّ محليًا فقط — فشل التحديث في Supabase: '],
  ['Cleared locally only — Supabase update failed: ', 'مُسح محليًا فقط — فشل التحديث في Supabase: '],
  ['Resolve demo placeholders before publishing: ', 'استبدل النصوص التجريبية قبل النشر: '],
  ['Could not verify whether the image file is shared, so it was kept: ',
    'تعذّر التحقق مما إذا كان ملف الصورة مشتركًا، لذلك تم الاحتفاظ به: '],
  ['Product deleted, but one image file could not be removed: ', 'حُذف المنتج، لكن تعذّر حذف ملف صورة واحد: '],
  ['Image record deleted, but the file could not be removed: ', 'حُذف سجل الصورة، لكن تعذّر حذف الملف: '],
];

/** Messages built from a sentence and one or more values. */
const KNOWN_PATTERNS: Array<{ pattern: RegExp; ar: (match: RegExpMatchArray) => string }> = [
  {
    pattern: /^Product deleted, but image file (.+) is still used by another product and was kept\.$/,
    ar: (match) => `حُذف المنتج، لكن ملف الصورة ${match[1]} ما زال مستخدمًا في منتج آخر فتم الاحتفاظ به.`,
  },
  {
    pattern: /^Not a PawNest backup \(kind must be ([^)]+)\)$/,
    ar: (match) => `ليست نسخة احتياطية من PawNest (يجب أن يكون النوع ${match[1]}).`,
  },
  {
    pattern: /^Unsupported backup version: (.+)$/,
    ar: (match) => `إصدار النسخة الاحتياطية غير مدعوم: ${match[1]}.`,
  },
  {
    pattern: /^Collection "([^"]+)" is missing; it will restore as empty$/,
    ar: (match) => `المجموعة "${match[1]}" مفقودة؛ ستُستعاد فارغة.`,
  },
  {
    pattern: /^Collection "([^"]+)" is not a list$/,
    ar: (match) => `المجموعة "${match[1]}" ليست قائمة.`,
  },
  {
    pattern: /^A ([a-z0-9_]+) row has no identity and will be skipped$/,
    ar: (match) => `يوجد صف في ${match[1]} بلا معرّف وسيُتجاوز.`,
  },
  {
    pattern: /^new row violates row-level security policy(?: for table "([^"]+)")?$/i,
    ar: (match) =>
      match[1]
        ? `رفضت سياسة أمان الصفوف هذا الإجراء على الجدول ${match[1]}.`
        : 'رفضت سياسة أمان الصفوف هذا الإجراء.',
  },
  {
    pattern: /^permission denied(?: for (table|relation|schema|function|sequence) (.+))?$/i,
    ar: (match) =>
      match[2]
        ? `ليست لديك صلاحية لتنفيذ هذا الإجراء على ${match[2]}.`
        : 'ليست لديك صلاحية لتنفيذ هذا الإجراء.',
  },
  {
    pattern: /^new row for relation "([^"]+)" violates check constraint "([^"]+)"$/,
    ar: (match) => `قيمة الحقل لا تطابق الشرط المطلوب في الجدول ${match[1]} (${match[2]}).`,
  },
  {
    pattern: /^duplicate key value violates unique constraint "([^"]+)"$/,
    ar: (match) => `توجد قيمة مكررة بالفعل (القيد: ${match[1]}).`,
  },
  {
    pattern: /^insert or update on table "([^"]+)" violates foreign key constraint "([^"]+)"$/,
    ar: (match) => `لا يمكن حفظ البيانات لأنها مرتبطة بسجل غير موجود (القيد: ${match[2]}).`,
  },
  {
    pattern: /^update or delete on table "([^"]+)" violates foreign key constraint "([^"]+)" on table "([^"]+)"$/,
    ar: (match) => `لا يمكن تعديل هذا السجل أو حذفه لأنه مرتبط بسجلات أخرى (القيد: ${match[2]}).`,
  },
  {
    pattern: /^null value in column "([^"]+)"(?: of relation "([^"]+)")? violates not-null constraint$/,
    ar: (match) => `الحقل ${match[1]} مطلوب ولا يمكن تركه فارغًا.`,
  },
  {
    pattern: /^invalid input syntax for type ([a-z0-9 ]+): "?([^"\n]+)"?$/i,
    ar: (match) =>
      match[1].toLowerCase() === 'uuid'
        ? `قيمة المعرّف غير صالحة: ${match[2]}.`
        : `قيمة الحقل غير صالحة للنوع ${match[1]}: ${match[2]}.`,
  },
  {
    pattern: /^value too long for type character varying\((\d+)\)$/,
    ar: (match) => `النص أطول من الحد المسموح (${match[1]} حرفًا).`,
  },
  {
    pattern: /^invalid input value for enum ([^:]+): "?([^"\n]+)"?$/,
    ar: (match) => `القيمة ${match[2]} غير مسموحة لهذا الحقل (${match[1]}).`,
  },
  {
    pattern: /^relation "([^"]+)" does not exist$/,
    ar: (match) => `الجدول ${match[1]} غير موجود في قاعدة البيانات.`,
  },
  {
    pattern: /^column ([\w.]+) does not exist$/,
    ar: (match) => `العمود ${match[1]} غير موجود في قاعدة البيانات.`,
  },
  {
    pattern: /^function ([\w.]+)\(.*\) does not exist$/,
    ar: (match) => `الدالة ${match[1]} غير موجودة في قاعدة البيانات.`,
  },
  {
    pattern: /^Could not find the (table|function) '([^']+)' in the schema cache$/,
    ar: (match) =>
      `لم يُعثر على ${match[1] === 'table' ? 'الجدول' : 'الدالة'} ${match[2]} في قاعدة البيانات. تحقق من تطبيق الترحيل.`,
  },
  {
    pattern: /^Password should be at least (\d+) characters?\.?$/,
    ar: (match) => `يجب أن تتكون كلمة المرور من ${match[1]} أحرف على الأقل.`,
  },
  {
    pattern: /^For security purposes, you can only request this after (\d+) seconds?\.?$/,
    ar: (match) => `لأسباب أمنية، انتظر ${match[1]} ثانية قبل تكرار الطلب.`,
  },
  {
    pattern: /^mime type (.+) is not supported$/i,
    ar: (match) => `نوع الملف ${match[1]} غير مدعوم.`,
  },
];

/**
 * Returns the Arabic text for a known library message, or undefined.
 * Prefixed messages keep a localized detail when it is known. An unknown
 * detail is dropped so English prose never gets appended to Arabic text.
 */
function knownArabic(text: string): string | undefined {
  const known = KNOWN_MESSAGES[text];
  if (known) return known;
  for (const [prefix, ar] of KNOWN_PREFIXES) {
    if (text.startsWith(prefix)) {
      const detail = knownArabic(text.slice(prefix.length).trim());
      return detail ? `${ar}${detail}` : ar.replace(/[:：]\s*$/, '.');
    }
  }
  for (const rule of KNOWN_PATTERNS) {
    const match = text.match(rule.pattern);
    if (match) return rule.ar(match);
  }
  return undefined;
}

/**
 * Localizes a library message or error.
 * Known text shows its Arabic translation. Unknown text shows the English
 * original in English mode and only the Arabic fallback in Arabic mode, so no
 * raw English detail reaches the Arabic screen.
 */
export function localizeError(raw: string | undefined | null, fallback: Bilingual, L: Translate): string {
  const text = String(raw ?? '').trim();
  if (!text) return L(fallback);
  if (HAS_ARABIC.test(text)) return L({ en: fallback.en, ar: text });
  const ar = knownArabic(text);
  if (ar) return L({ en: text, ar });
  return L({ en: text, ar: fallback.ar });
}

/** Localizes a thrown value without repeating the Error check at each call site. */
export function localizeCause(cause: unknown, fallback: Bilingual, L: Translate): string {
  return localizeError(cause instanceof Error ? cause.message : undefined, fallback, L);
}
