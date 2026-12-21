/**
 * Pure domain rules, placeholder detection, publish validation, revision
 * history helpers, and safe Markdown parsing for PawNest Legal & Policies CMS.
 *
 * Kept dependency-free and pure so `node --test` verifies every safety rule
 * without a DOM or network connection.
 */
import { isAdminRole } from './roles.mjs';

export const LEGAL_SLUGS = Object.freeze([
  'privacy',
  'terms',
  'shipping-delivery',
  'returns-refunds',
  'complaints',
]);

export const LEGAL_ROUTES = Object.freeze({
  privacy: '/privacy',
  terms: '/terms',
  'shipping-delivery': '/shipping-delivery',
  'returns-refunds': '/returns-refunds',
  complaints: '/complaints',
});

export const LEGAL_LABELS = Object.freeze({
  privacy: Object.freeze({ en: 'Privacy Policy', ar: 'سياسة الخصوصية' }),
  terms: Object.freeze({ en: 'Terms & Conditions', ar: 'الشروط والأحكام' }),
  'shipping-delivery': Object.freeze({ en: 'Shipping & Delivery', ar: 'الشحن والتوصيل' }),
  'returns-refunds': Object.freeze({ en: 'Returns & Refunds', ar: 'الإرجاع والاسترداد' }),
  complaints: Object.freeze({ en: 'Complaints & Support', ar: 'الشكاوى والدعم' }),
});

/**
 * Matches unresolved demo placeholders across both English and Arabic drafts.
 * Any match blocks publishing on both client and server.
 */
export const PLACEHOLDER_RE = /\[(CLIENT|CR NUMBER|VAT STATUS|OFFICIAL|INSERT|TBD|PLACEHOLDER|مطلوب من العميل|العميل|قيد التأكيد)[^\]]*\]/gi;

/** Only the store owner (`admin`) may edit, publish, or restore legal policies. */
export function canManageLegalPolicies(role) {
  return isAdminRole(role);
}

/** Return unique unresolved placeholder tokens found across the given text. */
export function detectPlaceholders(text) {
  if (typeof text !== 'string' || !text) return [];
  const matches = text.match(PLACEHOLDER_RE) ?? [];
  const seen = new Set();
  const out = [];
  for (const token of matches) {
    const clean = token.trim();
    if (!seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

/** Collect all missing required fields and unresolved demo placeholders. */
export function missingClientFields(policy) {
  const missingFields = [];
  const titleEn = typeof policy?.title?.en === 'string' ? policy.title.en.trim() : '';
  const titleAr = typeof policy?.title?.ar === 'string' ? policy.title.ar.trim() : '';
  const contentEn = typeof policy?.content?.en === 'string' ? policy.content.en.trim() : '';
  const contentAr = typeof policy?.content?.ar === 'string' ? policy.content.ar.trim() : '';

  if (!titleEn) missingFields.push('title_en');
  if (!titleAr) missingFields.push('title_ar');
  if (!contentEn) missingFields.push('content_en');
  if (!contentAr) missingFields.push('content_ar');

  const placeholders = Array.from(
    new Set([
      ...detectPlaceholders(titleEn),
      ...detectPlaceholders(titleAr),
      ...detectPlaceholders(contentEn),
      ...detectPlaceholders(contentAr),
    ]),
  );

  return { missingFields, placeholders };
}

/**
 * Validate whether a policy may be published publicly.
 * Drafts may always be saved incomplete; publishing requires complete EN/AR
 * content and ZERO unresolved demo placeholders.
 */
export function validateForPublish(policy) {
  const { missingFields, placeholders } = missingClientFields(policy);
  const errors = [];
  if (!policy || !LEGAL_SLUGS.includes(policy.slug)) {
    errors.push('unsupported_slug');
  }
  if (missingFields.length > 0) {
    errors.push('missing_required_fields');
  }
  if (placeholders.length > 0) {
    errors.push('unresolved_placeholders');
  }
  return {
    ok: errors.length === 0,
    errors,
    missingFields,
    placeholders,
  };
}

/**
 * Defense-in-depth visibility gate: public storefront pages may only render a
 * policy when it is explicitly published, versioned, complete, and free of any
 * unresolved demo placeholder.
 */
export function isPubliclyVisible(policy) {
  if (!policy || policy.status !== 'published') return false;
  if (!Number.isFinite(policy.publishedVersion) || policy.publishedVersion < 1) return false;
  return validateForPublish(policy).ok;
}

/** Check whether a legal slug is one of the 5 supported policy routes. */
export function isLegalSlug(value) {
  return typeof value === 'string' && LEGAL_SLUGS.includes(value);
}

/**
 * Create an immutable revision snapshot without modifying prior revisions.
 * @param {object} policy
 * @param {Array<object>} existingRevisions
 * @param {{ action: 'published' | 'restored', actorLabel?: string, now?: string, id?: string }} meta
 */
export function createRevisionSnapshot(policy, existingRevisions, meta) {
  const list = Array.isArray(existingRevisions) ? existingRevisions : [];
  const samePolicy = list.filter((r) => r.policyId === policy.id);
  const maxVersion = samePolicy.reduce((max, r) => Math.max(max, Number(r.version) || 0), 0);
  const nextVersion = maxVersion + 1;
  const now = meta?.now || new Date().toISOString();
  return {
    id: meta?.id || `rev-${policy.slug}-v${nextVersion}-${Date.now()}`,
    policyId: policy.id,
    slug: policy.slug,
    version: nextVersion,
    title: { en: policy.title.en.trim(), ar: policy.title.ar.trim() },
    content: { en: policy.content.en, ar: policy.content.ar },
    action: meta?.action === 'restored' ? 'restored' : 'published',
    actorLabel: (meta?.actorLabel || '').trim().slice(0, 120),
    createdAt: now,
  };
}

/**
 * Restore a previous revision safely: returns the updated policy AND a NEW
 * appended revision record with `action: 'restored'`. Existing revisions are
 * never mutated or deleted.
 */
export function applyRestoreRevision(policy, revision, existingRevisions, meta = {}) {
  if (!policy || !revision || revision.policyId !== policy.id) {
    return { ok: false, error: 'revision_mismatch' };
  }
  const now = meta.now || new Date().toISOString();
  const candidate = {
    ...policy,
    title: { en: revision.title.en, ar: revision.title.ar },
    content: { en: revision.content.en, ar: revision.content.ar },
  };
  const check = validateForPublish(candidate);
  if (!check.ok) {
    return { ok: false, error: 'invalid_revision_content', details: check };
  }
  const newRevision = createRevisionSnapshot(candidate, existingRevisions, {
    action: 'restored',
    actorLabel: meta.actorLabel || '',
    now,
    id: meta.id,
  });
  const nextPolicy = {
    ...candidate,
    status: 'published',
    publishedVersion: newRevision.version,
    publishedAt: now,
    updatedAt: now,
    updatedByLabel: newRevision.actorLabel,
  };
  return { ok: true, policy: nextPolicy, revision: newRevision };
}

/**
 * Parse simple, safe Markdown text into structured blocks for React rendering
 * (NO HTML injection / NO dangerouslySetInnerHTML). Supports:
 *   - `# ` / `## ` / `### ` headings
 *   - `- ` / `* ` unordered bullet lists
 *   - blank-line separated paragraphs
 */
export function parseSafeMarkdownBlocks(text) {
  if (typeof text !== 'string' || !text.trim()) return [];
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const blocks = [];
  let listItems = [];
  let paraLines = [];

  const flushPara = () => {
    if (paraLines.length > 0) {
      blocks.push({ type: 'p', text: paraLines.join(' ').trim() });
      paraLines = [];
    }
  };
  const flushList = () => {
    if (listItems.length > 0) {
      blocks.push({ type: 'ul', items: listItems });
      listItems = [];
    }
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      flushPara();
      flushList();
      continue;
    }
    const h3 = line.match(/^###\s+(.+)/);
    if (h3) {
      flushPara();
      flushList();
      blocks.push({ type: 'h3', text: h3[1].trim() });
      continue;
    }
    const h2 = line.match(/^##\s+(.+)/);
    if (h2) {
      flushPara();
      flushList();
      blocks.push({ type: 'h2', text: h2[1].trim() });
      continue;
    }
    const h1 = line.match(/^#\s+(.+)/);
    if (h1) {
      flushPara();
      flushList();
      blocks.push({ type: 'h2', text: h1[1].trim() });
      continue;
    }
    const bullet = line.match(/^[-*]\s+(.+)/);
    if (bullet) {
      flushPara();
      listItems.push(bullet[1].trim());
      continue;
    }
    flushList();
    paraLines.push(line);
  }
  flushPara();
  flushList();
  return blocks;
}

/**
 * Default DEMO-ONLY draft policies seeded strictly in `draft` status with
 * `publishedVersion: 0`. None of these may be displayed publicly as active
 * PawNest legal policies until the owner confirms all client details and
 * explicitly publishes them.
 */
export function buildDemoLegalPolicies() {
  return [
    {
      id: 'demo-legal-privacy',
      slug: 'privacy',
      title: {
        en: 'Privacy Policy',
        ar: 'سياسة الخصوصية',
      },
      content: {
        en: `## Information We Collect
[CLIENT CONFIRMED DATA CATEGORIES REQUIRED] — describe which details customers provide when sending a WhatsApp order request, booking a private visit, submitting an inquiry, or subscribing to emails.

## Why We Collect It
[CLIENT CONFIRMED PURPOSES REQUIRED] — explain how customer details are used to respond to inquiries, confirm orders, arrange delivery or pickup, and provide support.

## Third-Party Services
[CLIENT CONFIRMED THIRD-PARTY PROCESSORS REQUIRED] — list every external service that processes customer data (for example hosting, database, email delivery, and WhatsApp communication). State accurately which providers process customer data.

## Data Retention
[CLIENT CONFIRMED DATA RETENTION PERIOD REQUIRED] — specify how long order records, contact inquiries, and newsletter subscriptions are kept, including any applicable accounting or legal requirements.

## Customer Privacy Rights
[CLIENT CONFIRMED PRIVACY RIGHTS PROCESS REQUIRED] — explain how a customer may request access, correction, or deletion of personal data, and how to unsubscribe from marketing emails.

## Contact for Privacy Requests
Business: [CLIENT LEGAL BUSINESS NAME — REQUIRED]
Email: [OFFICIAL PRIVACY EMAIL — CLIENT TO CONFIRM]
Phone / WhatsApp: [OFFICIAL SUPPORT PHONE — CLIENT TO CONFIRM]`,
        ar: `## البيانات التي نجمعها
[مطلوب من العميل: تحديد فئات البيانات] — توضيح البيانات التي يقدمها العميل عند إرسال طلب عبر واتساب أو حجز زيارة خاصة أو إرسال استفسار أو الاشتراك في النشرة.

## سبب جمع البيانات
[مطلوب من العميل: تأكيد أغراض المعالجة] — توضيح استخدام البيانات للرد على الاستفسارات وتأكيد الطلبات وترتيب التوصيل أو الاستلام وتقديم الدعم.

## الجهات والخدمات الخارجية
[مطلوب من العميل: تأكيد مزودي الخدمة] — إدراج جميع الخدمات الخارجية التي تعالج بيانات العملاء (مثل الاستضافة وقاعدة البيانات وخدمة البريد وواتساب). يُوضّح بدقة ما هي الجهات المزودة للخدمة التي تعالج بيانات العملاء.

## مدة الاحتفاظ بالبيانات
[مطلوب من العميل: تأكيد مدة الاحتفاظ] — تحديد مدة الاحتفاظ بسجلات الطلبات والاستفسارات والاشتراكات بما يتوافق مع المتطلبات النظامية والمحاسبية.

## حقوق الخصوصية للعملاء
[مطلوب من العميل: تأكيد آلية طلبات الخصوصية] — شرح كيفية طلب الوصول إلى البيانات أو تصحيحها أو حذفها وكيفية إلغاء الاشتراك من الرسائل التسويقية.

## التواصل لطلبات الخصوصية
الاسم النظامي: [مطلوب من العميل: الاسم النظامي للمنشأة]
البريد الإلكتروني: [قيد التأكيد: بريد طلبات الخصوصية الرسمي]
الهاتف / واتساب: [قيد التأكيد: رقم الدعم الرسمي]`,
      },
      status: 'draft',
      publishedVersion: 0,
      publishedAt: null,
      updatedAt: '2026-12-21T00:00:00.000Z',
      updatedByLabel: 'Demo Seed (Unconfirmed)',
    },
    {
      id: 'demo-legal-terms',
      slug: 'terms',
      title: {
        en: 'Terms & Conditions',
        ar: 'الشروط والأحكام',
      },
      content: {
        en: `## Business Identity
Legal Name: [CLIENT LEGAL BUSINESS NAME — REQUIRED]
Commercial Registration (CR): [CR NUMBER — CLIENT TO PROVIDE]
Issuing Authority: [OFFICIAL CR AUTHORITY — CLIENT TO CONFIRM]
Registered Address: [CLIENT REGISTERED ADDRESS — REQUIRED]
VAT Status: [VAT STATUS — CLIENT TO CONFIRM]

## Product Information
[CLIENT CONFIRMED PRODUCT & AVAILABILITY TERMS REQUIRED] — note how live animals are listed for private inquiry only and how product stock is confirmed directly with the team.

## Order Confirmation Through WhatsApp
Orders prepared on this website are submitted as order requests and finalized directly with a PawNest specialist via WhatsApp or at the showroom.

## Payment Arrangements
[CLIENT CONFIRMED PAYMENT ARRANGEMENTS REQUIRED] — specify the accepted payment methods arranged via WhatsApp or in person at the showroom. No online card payment gateway is operated on this website.

## Customer Responsibilities
[CLIENT CONFIRMED CUSTOMER RESPONSIBILITIES REQUIRED] — outline accurate contact/address submission and care readiness expectations.

## Applicable Terms & Legal Review
[CLIENT CONFIRMED GOVERNING TERMS REQUIRED] — wording to be reviewed by a qualified Saudi legal/compliance professional before publication.`,
        ar: `## هوية المنشأة
الاسم النظامي: [مطلوب من العميل: الاسم النظامي للمنشأة]
رقم السجل التجاري: [مطلوب من العميل: رقم السجل التجاري]
جهة الإصدار: [قيد التأكيد: جهة إصدار السجل التجاري]
العنوان المسجل: [مطلوب من العميل: العنوان المسجل]
حالة ضريبة القيمة المضافة: [قيد التأكيد: حالة التسجيل الضريبي]

## معلومات المنتجات
[مطلوب من العميل: تأكيد شروط المنتجات والتوفر] — توضيح أن الكائنات الحية تُعرض للاستفسار الخاص فقط وأن توفر المنتجات يُؤكَّد مباشرة مع الفريق.

## تأكيد الطلب عبر واتساب
الطلبات المُعدّة عبر الموقع تُرسل كطلبات مبدئية ويتم تأكيدها نهائيًا مع أخصائي PawNest عبر واتساب أو في المعرض.

## ترتيبات الدفع
[مطلوب من العميل: تأكيد وسائل الدفع المعتمدة] — توضيح وسائل الدفع المقبولة عبر واتساب أو حضوريًا في المعرض. لا توجد بوابة دفع إلكتروني عبر الموقع.

## مسؤوليات العميل
[مطلوب من العميل: تأكيد مسؤوليات العميل] — توضيح تقديم بيانات تواصل وعنوان صحيحة والاستعداد للعناية بالمنتج أو الكائن الحي.

## الأحكام النظامية والمراجعة القانونية
[مطلوب من العميل: تأكيد الأحكام المطبقة] — يجب مراجعة الصياغة النهائية لدى مختص قانوني في المملكة قبل النشر.`,
      },
      status: 'draft',
      publishedVersion: 0,
      publishedAt: null,
      updatedAt: '2026-12-21T00:00:00.000Z',
      updatedByLabel: 'Demo Seed (Unconfirmed)',
    },
    {
      id: 'demo-legal-shipping',
      slug: 'shipping-delivery',
      title: {
        en: 'Shipping & Delivery Policy',
        ar: 'سياسة الشحن والتوصيل',
      },
      content: {
        en: `## Delivery Zones
[CLIENT CONFIRMED DELIVERY ZONES REQUIRED] — list only cities and neighborhoods PawNest actively serves.

## Delivery Timeframes
[CLIENT CONFIRMED DELIVERY TIME REQUIRED] — state realistic delivery windows per zone. Do not publish unverified same-day guarantees.

## Delivery Fees & Conditions
[CLIENT CONFIRMED DELIVERY FEES REQUIRED] — state exact delivery fees and any free-delivery thresholds.

## Store Pickup
[CLIENT CONFIRMED PICKUP POLICY REQUIRED] — state showroom pickup hours, required order reference/ID, and holding period.

## Unavailable Recipient, Incorrect Address & Delays
[CLIENT CONFIRMED FAILED DELIVERY PROCEDURE REQUIRED] — explain how PawNest contacts the customer, handles incorrect addresses, reschedules delayed deliveries, and manages unsafe live-animal transport conditions.`,
        ar: `## مناطق التوصيل
[مطلوب من العميل: تأكيد مناطق التوصيل] — ذكر المدن والأحياء التي تخدمها المنشأة فعليًا فقط.

## أوقات التوصيل
[مطلوب من العميل: تأكيد مدة التوصيل] — تحديد مدد التوصيل الواقعية لكل منطقة دون نشر وعود توصيل في نفس اليوم ما لم تكن مؤكدة.

## رسوم التوصيل والشروط
[مطلوب من العميل: تأكيد رسوم التوصيل] — تحديد الرسوم الفعلية وأي شروط للتوصيل المجاني.

## الاستلام من المعرض
[مطلوب من العميل: تأكيد سياسة الاستلام] — توضيح أوقات الاستلام والمتطلبات ومدة حفظ الطلب.

## تعذر التسليم أو العنوان الخاطئ أو التأخير
[مطلوب من العميل: تأكيد إجراءات تعذر التسليم] — توضيح آلية التواصل وإعادة الجدولة وحالات عدم ملاءمة ظروف نقل الكائنات الحية.`,
      },
      status: 'draft',
      publishedVersion: 0,
      publishedAt: null,
      updatedAt: '2026-12-21T00:00:00.000Z',
      updatedByLabel: 'Demo Seed (Unconfirmed)',
    },
    {
      id: 'demo-legal-returns',
      slug: 'returns-refunds',
      title: {
        en: 'Returns, Exchanges & Refunds Policy',
        ar: 'سياسة الإرجاع والاستبدال والاسترداد',
      },
      content: {
        en: `## Birds & Other Live Animals
[CLIENT CONFIRMED RETURN POLICY REQUIRED] — state the exact operating rule for birds and live animals, including any health-concern reporting steps upon handover.

## Tortoises
[CLIENT CONFIRMED TORTOISE POLICY REQUIRED] — clarify whether any exception, exchange, or support applies.

## Small Ornamental Fish
[CLIENT CONFIRMED FISH POLICY REQUIRED] — clarify reporting timeframe, proof, and handling for sick, injured, or deceased arrivals.

## Food & Consumable Products
[CLIENT CONFIRMED CONSUMABLES POLICY REQUIRED] — state return/exchange eligibility, packaging conditions, and timeframe.

## Accessories, Cages & Non-Consumable Products
[CLIENT CONFIRMED NON-CONSUMABLE POLICY REQUIRED] — state permitted return/exchange window, condition requirements, and who covers delivery costs.

## Damaged, Defective, Incorrect or Incomplete Orders
[CLIENT CONFIRMED ISSUE REPORTING STEPS REQUIRED] — specify what proof is needed (order reference, photos/video) and how quickly to contact support.

## Approved Refund Procedure
[CLIENT CONFIRMED REFUND TIMELINE REQUIRED] — state refund method and processing timeframe after approval.`,
        ar: `## الطيور والكائنات الحية الأخرى
[مطلوب من العميل: تأكيد سياسة الإرجاع للكائنات الحية] — تحديد القاعدة الفعلية للطيور وإجراءات الإبلاغ عند وجود أي ملاحظة صحية وقت الاستلام.

## السلاحف
[مطلوب من العميل: تأكيد سياسة السلاحف] — توضيح ما إذا كانت هناك استثناءات أو إجراءات دعم خاصة.

## أسماك الزينة الصغيرة
[مطلوب من العميل: تأكيد سياسة أسماك الزينة] — توضيح مهلة الإبلاغ والإثبات المطلوب في حال وصول السمكة مريضة أو متضررة أو نافقة.

## الأغذية والمواد الاستهلاكية
[مطلوب من العميل: تأكيد سياسة الأغذية والاستهلاكيات] — تحديد قابلية الإرجاع أو الاستبدال وحالة التغليف والمدة المسموح بها.

## الإكسسوارات والأقفاص والمنتجات غير الاستهلاكية
[مطلوب من العميل: تأكيد سياسة المنتجات غير الاستهلاكية] — تحديد المدة والشروط ومن يتحمل تكلفة التوصيل.

## الطلبات التالفة أو المعيبة أو الخاطئة أو الناقصة
[مطلوب من العميل: تأكيد إجراءات الإبلاغ] — توضيح الإثباتات المطلوبة ومدة التواصل مع الدعم.

## آلية الاسترداد المعتمد
[مطلوب من العميل: تأكيد مدة وآلية الاسترداد] — توضيح وسيلة الاسترداد والمدة الزمنية المتوقعة بعد الموافقة.`,
      },
      status: 'draft',
      publishedVersion: 0,
      publishedAt: null,
      updatedAt: '2026-12-21T00:00:00.000Z',
      updatedByLabel: 'Demo Seed (Unconfirmed)',
    },
    {
      id: 'demo-legal-complaints',
      slug: 'complaints',
      title: {
        en: 'Complaints & Customer Support Policy',
        ar: 'سياسة الشكاوى ودعم العملاء',
      },
      content: {
        en: `## Official Support Channels
Phone / WhatsApp: [OFFICIAL SUPPORT PHONE — CLIENT TO CONFIRM]
Email: [OFFICIAL SUPPORT EMAIL — CLIENT TO CONFIRM]
Showroom Address: [CLIENT REGISTERED ADDRESS — REQUIRED]

## How to Submit a Complaint
[CLIENT CONFIRMED COMPLAINT STEPS REQUIRED] — specify the details customers should share (order reference, date, description, supporting photos if relevant).

## Response Timeframe
[CLIENT CONFIRMED RESPONSE TIME REQUIRED] — state the realistic acknowledgement and resolution target.

## Escalation Process
[CLIENT CONFIRMED ESCALATION PROCESS REQUIRED] — explain how unresolved complaints are escalated to the owner/management.

## Customer Support Hours
[CLIENT CONFIRMED SUPPORT HOURS REQUIRED] — list verified working days and hours.`,
        ar: `## قنوات الدعم الرسمية
الهاتف / واتساب: [قيد التأكيد: رقم الدعم الرسمي]
البريد الإلكتروني: [قيد التأكيد: بريد الدعم الرسمي]
عنوان المعرض: [مطلوب من العميل: العنوان المسجل]

## كيفية تقديم شكوى
[مطلوب من العميل: تأكيد خطوات تقديم الشكوى] — توضيح المعلومات المطلوبة مثل رقم الطلب والتاريخ ووصف المشكلة والصور إن وجدت.

## مدة الاستجابة
[مطلوب من العميل: تأكيد مدة الاستجابة] — تحديد المدة الواقعية لتأكيد استلام الشكوى ومعالجتها.

## آلية التصعيد
[مطلوب من العميل: تأكيد آلية التصعيد] — شرح كيفية تصعيد الشكاوى غير المحلولة إلى إدارة المنشأة.

## ساعات دعم العملاء
[مطلوب من العميل: تأكيد ساعات الدعم] — إدراج أيام وساعات العمل الرسمية المعتمدة.`,
      },
      status: 'draft',
      publishedVersion: 0,
      publishedAt: null,
      updatedAt: '2026-12-21T00:00:00.000Z',
      updatedByLabel: 'Demo Seed (Unconfirmed)',
    },
  ];
}
