import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Clock, FileClock, Mail, ShieldAlert } from 'lucide-react';
import PageHero from '../components/ui/PageHero';
import LegalContentView from '../components/legal/LegalContentView';
import WhatsAppIcon from '../components/ui/WhatsAppIcon';
import { useLocale } from '../context/LocaleContext';
import { useDocumentMeta } from '../lib/meta';
import { useStoreSettings } from '../lib/storeSettings';
import { SHOWROOM_EMAIL, toWhatsAppNumber, waLink, waMessages } from '../lib/whatsapp';
import { formatDate } from '../lib/format';
import {
  LEGAL_LABELS,
  LEGAL_ROUTES,
  LEGAL_SLUGS,
  type LegalSlug,
} from '../lib/legalPolicies.mjs';
import { usePublishedLegalPolicies, usePublishedLegalPolicy } from '../lib/legalStore';

interface Props {
  slug: LegalSlug;
}

/**
 * Public legal policy page.
 *
 * Strict draft-safe guarantee:
 *   - Only renders policy text when it is explicitly `published`, versioned,
 *     complete in EN/AR, and free of unresolved demo placeholders.
 *   - When unpublished/draft (the default demo state), displays a calm neutral
 *     information-pending state with ZERO demo/placeholder legal claims.
 */
export default function LegalPolicyPage({ slug }: Props) {
  const { lang, dir, isRTL, L } = useLocale();
  const settings = useStoreSettings();
  const policy = usePublishedLegalPolicy(slug);
  const allPublished = usePublishedLegalPolicies();

  const label = LEGAL_LABELS[slug];
  const path = LEGAL_ROUTES[slug];
  const isPublished = policy !== null;

  const pageTitle = isPublished
    ? {
        en: `${policy.title.en} — PawNest`,
        ar: `${policy.title.ar} — PawNest`,
      }
    : {
        en: `${label.en} — Information Pending | PawNest`,
        ar: `${label.ar} — قيد الإعداد | PawNest`,
      };

  const pageDescription = isPublished
    ? {
        en: `${policy.title.en} for PawNest in Al Hofuf, Al Ahsa.`,
        ar: `${policy.title.ar} لمتجر PawNest في الهفوف، الأحساء.`,
      }
    : {
        en: `${label.en} for PawNest is currently being finalized. Contact our showroom team for assistance.`,
        ar: `${label.ar} لمتجر PawNest قيد الإعداد والمراجعة حاليًا. يمكنك التواصل مع فريق المعرض لأي استفسار.`,
      };

  useDocumentMeta({
    title: pageTitle,
    description: pageDescription,
    path,
    // Keep unpublished/pending pages out of search indexes until confirmed and published.
    noindex: !isPublished,
  });

  const whatsappHref = settings.whatsapp.replace(/\D/g, '')
    ? `https://wa.me/${toWhatsAppNumber(settings.whatsapp)}?text=${encodeURIComponent(waMessages.general())}`
    : waLink(waMessages.general());
  const BackArrow = isRTL ? ArrowRight : ArrowLeft;

  return (
    <div className="bg-ivory pb-24 sm:pb-20">
      <PageHero
        eyebrow={L({ en: 'Legal & Policies', ar: 'السياسات القانونية' })}
        title={isPublished ? (lang === 'ar' ? policy.title.ar : policy.title.en) : L(label)}
        subtitle={
          isPublished
            ? L({
                en: 'Official PawNest customer policy. Please read carefully before confirming your order via WhatsApp or in our showroom.',
                ar: 'السياسة المعتمدة لعملاء PawNest. يُرجى الاطلاع عليها قبل تأكيد طلبك عبر واتساب أو في المعرض.',
              })
            : L({
                en: 'This policy is currently being finalized with confirmed business details and has not yet been published.',
                ar: 'يجري حاليًا استكمال تفاصيل هذه السياسة ومراجعتها مع الإدارة ولم تُنشر بشكل رسمي بعد.',
              })
        }
      >
        {isPublished && policy.publishedAt && (
          <div className="mt-5 flex flex-wrap items-center gap-3 text-[11.5px] text-stone">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-white/80 px-3 py-1">
              <Clock className="h-3.5 w-3.5 text-gold-ink" aria-hidden="true" />
              {L({ en: 'Last updated:', ar: 'آخر تحديث:' })} {formatDate(policy.publishedAt)}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-white/80 px-3 py-1">
              {L({ en: `Version ${policy.publishedVersion}`, ar: `الإصدار ${policy.publishedVersion}` })}
            </span>
          </div>
        )}
      </PageHero>

      <div className="container-page mt-10 grid gap-8 lg:grid-cols-[1fr_280px]">
        <article className="min-w-0 rounded-[24px] border border-hairline bg-white p-6 shadow-sm sm:p-9">
          {isPublished ? (
            <LegalContentView
              content={lang === 'ar' ? policy.content.ar : policy.content.en}
              dir={dir}
            />
          ) : (
            <div className="py-6 text-start">
              <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-sand text-gold-ink">
                <FileClock className="h-6 w-6" aria-hidden="true" />
              </div>
              <h2 className="mt-4 text-[20px] font-bold text-emerald">
                {L({
                  en: 'Policy information is being finalized',
                  ar: 'معلومات هذه السياسة قيد الإعداد',
                })}
              </h2>
              <p className="mt-2.5 max-w-2xl text-[13.5px] leading-[1.85] text-stone">
                {L({
                  en: 'PawNest does not display placeholder or unconfirmed legal terms as official policy. Once this policy is confirmed and published by the store owner, the full English and Arabic version will appear here.',
                  ar: 'لا يعرض متجر PawNest أي مسودات أو نصوص تجريبية كسياسة رسمية معتمدة. بعد اعتماد هذه السياسة ونشرها من قِبل إدارة المتجر ستظهر النسخة الكاملة باللغتين العربية والإنجليزية هنا.',
                })}
              </p>

              <div className="mt-5 flex items-start gap-2.5 rounded-2xl border border-gold/30 bg-sand/55 p-4 text-[12px] leading-relaxed text-ink">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-gold-ink" aria-hidden="true" />
                <p>
                  {L({
                    en: 'Orders prepared on this website are confirmed directly with our team via WhatsApp or at the Al Hofuf showroom. If you have any questions about an order, delivery, or support, please reach out directly before confirming.',
                    ar: 'تُؤكَّد الطلبات المُعدّة عبر الموقع مباشرةً مع فريقنا عبر واتساب أو في معرض الهفوف. إذا كان لديك أي سؤال حول الطلب أو التوصيل أو الدعم، يُرجى التواصل معنا مباشرة قبل التأكيد.',
                  })}
                </p>
              </div>

              <div className="mt-6 flex flex-wrap gap-3">
                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-full bg-emerald px-5 py-2 text-[12px] font-semibold text-ivory transition hover:bg-emerald-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                >
                  <WhatsAppIcon className="h-4 w-4" aria-hidden="true" />
                  {L({ en: 'Message us on WhatsApp', ar: 'راسلنا على واتساب' })}
                </a>
                <Link
                  to="/contact"
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-full border border-hairline bg-ivory px-5 py-2 text-[12px] font-semibold text-emerald transition hover:border-emerald/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                >
                  <Mail className="h-4 w-4" aria-hidden="true" />
                  {L({ en: 'Contact Showroom', ar: 'تواصل مع المعرض' })}
                </Link>
              </div>
            </div>
          )}

          <div className="mt-8 border-t border-hairline pt-5">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-emerald transition hover:text-gold-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
            >
              <BackArrow className="h-3.5 w-3.5" aria-hidden="true" />
              {L({ en: 'Back to Home', ar: 'العودة إلى الرئيسية' })}
            </Link>
          </div>
        </article>

        <aside className="space-y-4">
          <nav
            aria-label={L({ en: 'Other policies', ar: 'السياسات الأخرى' })}
            className="rounded-[24px] border border-hairline bg-white p-5"
          >
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.18em] text-gold-ink">
              {L({ en: 'Policies', ar: 'السياسات' })}
            </h2>
            <ul className="mt-3 space-y-1.5 text-[12.5px]">
              {LEGAL_SLUGS.map((itemSlug) => {
                const active = itemSlug === slug;
                const published = allPublished.some((p) => p.slug === itemSlug);
                return (
                  <li key={itemSlug}>
                    <Link
                      to={LEGAL_ROUTES[itemSlug]}
                      className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold ${
                        active
                          ? 'bg-emerald text-ivory font-semibold'
                          : 'text-stone hover:bg-sand/60 hover:text-emerald'
                      }`}
                    >
                      <span className="truncate">{L(LEGAL_LABELS[itemSlug])}</span>
                      {!published && (
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[9.5px] font-medium ${
                            active ? 'bg-ivory/15 text-ivory/90' : 'bg-sand text-stone'
                          }`}
                        >
                          {L({ en: 'Pending', ar: 'قيد الإعداد' })}
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>

          <div className="rounded-[24px] border border-hairline bg-sand/50 p-5 text-[12px] text-stone">
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald">
              {L({ en: 'Need Support?', ar: 'تحتاج مساعدة؟' })}
            </h2>
            <p className="mt-2 leading-relaxed">
              {L({
                en: 'Reach the Al Hofuf showroom team for order help, delivery questions, or complaints.',
                ar: 'تواصل مع فريق معرض الهفوف لمساعدة الطلبات أو أسئلة التوصيل أو الشكاوى.',
              })}
            </p>
            <div className="mt-3 space-y-1.5">
              <a
                href={`mailto:${settings.email || SHOWROOM_EMAIL}`}
                className="block font-medium text-emerald transition hover:underline"
              >
                <span dir="ltr">{settings.email || SHOWROOM_EMAIL}</span>
              </a>
              <Link to="/about#faq" className="block text-emerald transition hover:underline">
                {L({ en: 'Read FAQ', ar: 'الأسئلة الشائعة' })}
              </Link>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
