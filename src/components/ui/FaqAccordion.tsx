import { useId, useRef, useState, type KeyboardEvent } from 'react';
import {
  CalendarClock,
  ChevronDown,
  Compass,
  CreditCard,
  Droplets,
  Eye,
  FileText,
  Fish,
  HelpCircle,
  MessageCircle,
  PackageCheck,
  Sun,
  type LucideIcon,
} from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { useFaqs } from '../../lib/contentCms';
import { visibleFaqs } from '../../lib/contentRules.mjs';
import {
  SHOWROOM,
  SHOWROOM_HOURS_FRIDAY_VALUE,
  SHOWROOM_HOURS_WEEKDAY_LABEL,
  SHOWROOM_HOURS_WEEKDAY_VALUE,
} from '../../lib/showroom';

export interface FaqEntry {
  id: string;
  Icon: LucideIcon;
  question: { en: string; ar: string };
  answer: { en: string; ar: string };
}

export const STOREFRONT_FAQS: FaqEntry[] = [
  {
    id: 'view-bird-before-reservation',
    Icon: Eye,
    question: {
      en: 'Can I view a bird before making a reservation?',
      ar: 'هل يمكنني معاينة الطائر قبل الحجز؟',
    },
    answer: {
      en: 'Yes. Birds are listed for private inquiry only and are never sold via instant checkout. You can review each bird’s profile online, then arrange an introduction visit at our Al Hofuf showroom to meet the bird and discuss availability with our care team before making any commitment.',
      ar: 'نعم. الطيور متاحة للاستفسار الخاص فقط ولا تُباع عبر الدفع الفوري. يمكنك مراجعة ملف الطائر على الموقع، ثم ترتيب زيارة تعارف في معرض الهفوف للقاء الطائر ومناقشة التوفر مع فريق العناية قبل أي التزام.',
    },
  },
  {
    id: 'bird-inquiries-collection',
    Icon: Compass,
    question: {
      en: 'How do you handle bird inquiries and collection?',
      ar: 'كيف تتم إجراءات الاستفسار عن الطيور واستلامها؟',
    },
    answer: {
      en: 'Send an inquiry from any bird profile on our Birds page or message us directly on WhatsApp. Live birds are not sold via online checkout or shipped as standard parcels — collection and handover options are discussed and confirmed directly with our showroom team after your introduction and home-readiness chat.',
      ar: 'أرسل استفسارًا من ملف أي طائر في صفحة الطيور أو تواصل معنا مباشرة عبر واتساب. لا تُباع الطيور الحية عبر الدفع المباشر ولا تُشحن كطرود عادية — بل يُتفق على خيارات الاستلام والتسليم وتأكيدها مباشرة مع فريق المعرض بعد جلسة التعارف ومراجعة جاهزية المنزل.',
    },
  },
  {
    id: 'bird-documents-care-info',
    Icon: FileText,
    question: {
      en: 'What documents or care information are available for birds?',
      ar: 'ما الوثائق ومعلومات العناية المتوفرة للطيور؟',
    },
    answer: {
      en: 'Each online bird profile lists species family, scientific name, age, native range, lifespan, vocal level, temperament notes, diet, and habitat guidelines. Contact our team on WhatsApp or during a showroom visit to confirm what individual health notes, checkup records, or documentation are available for a specific bird.',
      ar: 'يعرض ملف كل طائر على الموقع الفصيلة والاسم العلمي والعمر والموطن الأصلي والعمر المتوقع ومستوى الصوت والمزاج والغذاء وإرشادات المسكن. تواصل معنا عبر واتساب أو خلال زيارة المعرض للتأكد من الملاحظات الصحية أو سجلات الفحص أو الوثائق المتوفرة لطائر محدد.',
    },
  },
  {
    id: 'product-payment-methods',
    Icon: CreditCard,
    question: {
      en: 'What payment methods are available for products?',
      ar: 'ما طرق الدفع المتاحة للمنتجات؟',
    },
    answer: {
      en: 'No card or payment details are collected directly on this website. When you send an order summary from your shopping bag, our care desk reviews item availability and delivery details, then confirms the currently accepted payment options directly with you via WhatsApp or at the showroom.',
      ar: 'لا تُجمع أي بيانات بطاقات أو مدفوعات على الموقع مباشرة. عند إرسال ملخص حقيبة التسوق، يراجع فريقنا توفر القطع وتفاصيل التوصيل ثم يؤكد لك خيارات الدفع المعتمدة حاليًا مباشرة عبر واتساب أو في المعرض.',
    },
  },
  {
    id: 'showroom-appointment',
    Icon: CalendarClock,
    question: {
      en: 'Do I need an appointment before visiting?',
      ar: 'هل أحتاج إلى موعد مسبق قبل زيارة المعرض؟',
    },
    answer: {
      en: `Visits are requested in advance so our team can confirm availability and prepare a calm viewing. Our showroom is at ${SHOWROOM.address.full}, with published hours ${SHOWROOM_HOURS_WEEKDAY_LABEL} (${SHOWROOM_HOURS_WEEKDAY_VALUE}) and Friday (${SHOWROOM_HOURS_FRIDAY_VALUE}). Send a visit request on our Visit Us page or confirm on WhatsApp before travelling.`,
      ar: `يُفضّل طلب الموعد مسبقًا ليتمكن فريقنا من تأكيد التوفر وتجهيز معاينة هادئة. يقع المعرض في شارع أبو بكر الصديق، المزروعية، الهفوف، الأحساء، خلال الساعات المعلنة: الاثنين–الخميس والسبت–الأحد (9:00 ص – 11:30 ص · 4:00 م – 11:00 م) والجمعة (4:00 م – 11:00 م). أرسل طلب زيارة عبر صفحة زورونا أو أكّد عبر واتساب قبل الحضور.`,
    },
  },
  {
    id: 'choosing-aquarium-fish',
    Icon: Fish,
    question: {
      en: 'How can I choose suitable aquarium fish?',
      ar: 'كيف أختار أسماك الزينة المناسبة؟',
    },
    answer: {
      en: 'Match species to your tank capacity, adult size, peaceful compatibility, and preferred water parameters rather than colour alone. Our online shop currently lists aquarium habitats, filtration, and LED lighting — please message PawNest on WhatsApp or ask at our showroom to check whether any live aquarium fish or compatible setups are currently available.',
      ar: 'اختر الأنواع وفق سعة الحوض وحجم السمكة عند البلوغ وتوافقها السلوكي ومعايير المياه المناسبة بدل الشكل فقط. يعرض متجرنا الإلكتروني حاليًا الأحواض والفلاتر والإضاءة — يُرجى مراسلة PawNest على واتساب أو سؤال فريق المعرض للتحقق مما إذا كانت أي أسماك زينة حية أو تجهيزات متوافقة متاحة حاليًا.',
    },
  },
  {
    id: 'aquarium-setup-preparation',
    Icon: Droplets,
    question: {
      en: 'What should I prepare before setting up an aquarium?',
      ar: 'ما الذي يجب تجهيزه قبل إعداد حوض الأسماك؟',
    },
    answer: {
      en: 'Start with a level, weight-rated cabinet away from direct sunlight, a properly sized glass tank, quiet biological filtration, full-spectrum lighting, and conditioned water — giving the filter time to cycle and stabilise before adding fish. Explore our Aquarium Fish supplies in the Shop or guides in the Care Journal.',
      ar: 'ابدأ بخزانة متينة ومستوية بعيدًا عن الشمس المباشرة، وحوض زجاجي مناسب السعة، وفلترة بيولوجية هادئة، وإضاءة كاملة الطيف، ومعالجة المياه مع منح الفلتر وقتًا لاستقرار الدورة البيولوجية قبل إضافة الأسماك. تصفّح مستلزمات أحواض الأسماك في المتجر أو أدلة مجلة العناية.',
    },
  },
  {
    id: 'tortoise-habitat-uvb',
    Icon: Sun,
    question: {
      en: 'What habitat and UVB requirements should I consider for tortoises?',
      ar: 'ما متطلبات الموطن وإضاءة UVB التي يجب مراعاتها للسلاحف؟',
    },
    answer: {
      en: 'Terrestrial tortoises require generous floor space with steady airflow, appropriate UVB lighting over a warm basking area paired with a cooler shaded hide, deep substrate for natural digging, and shallow stable dishes for food and hydration. Monitor temperatures accurately and replace UVB lamps on schedule.',
      ar: 'تحتاج السلاحف البرية إلى مساحة أرضية مناسبة وتهوية جيدة، وإضاءة UVB مخصّصة فوق منطقة التدفئة مع مخبأ بارد مظلّل، وفرشة عميقة تسمح بالحفر، وأطباق منخفضة وثابتة للطعام والماء مع متابعة الحرارة وتبديل مصباح UVB بانتظام.',
    },
  },
  {
    id: 'food-accessories-guidance',
    Icon: PackageCheck,
    question: {
      en: 'Can I get guidance on food and accessories?',
      ar: 'هل يمكنني الحصول على إرشاد حول الغذاء والإكسسوارات؟',
    },
    answer: {
      en: 'Yes. In the Shop you can filter by Birds, Aquarium Fish, Tortoises, or Accessories, where every product lists dimensions, materials, care steps, and compatible sizes or species. You can also message our team on WhatsApp with photos of your space for practical pairing help.',
      ar: 'نعم. يمكنك في المتجر التصفية حسب الطيور أو أسماك الزينة أو السلاحف أو الإكسسوارات، حيث يوضح كل منتج المقاسات والمواد وطريقة العناية والأنواع المتوافقة. كما يمكنك مراسلتنا على واتساب بصور مساحتك للمساعدة في الاختيار.',
    },
  },
  {
    id: 'contact-pawnest',
    Icon: MessageCircle,
    question: {
      en: 'How can I contact PawNest for help?',
      ar: 'كيف يمكنني التواصل مع PawNest للمساعدة؟',
    },
    answer: {
      en: `You can reach our Al Hofuf care desk on WhatsApp (${SHOWROOM.whatsapp.display}), by phone (${SHOWROOM.phone.local}), via email (${SHOWROOM.email}), or through the Visit Us booking page.`,
      ar: `يمكنك التواصل مع فريق العناية في الهفوف عبر واتساب (${SHOWROOM.whatsapp.display})، أو الاتصال على (${SHOWROOM.phone.local})، أو البريد الإلكتروني (${SHOWROOM.email})، أو عبر نموذج المواعيد في صفحة زورونا، كما يمكنك تصفّح دليل العيادات البيطرية الموثّقة للفحوصات الحضورية.`,
    },
  },
];

interface Props {
  id?: string;
  className?: string;
  headingAs?: 'h2' | 'h3';
}

const ICON_BY_ID = new Map<string, LucideIcon>(STOREFRONT_FAQS.map((faq) => [faq.id, faq.Icon]));

export default function FaqAccordion({ id = 'faq', className = '', headingAs = 'h3' }: Props) {
  const { t, L } = useLocale();
  const baseId = useId();
  const [openId, setOpenId] = useState<string | null>(STOREFRONT_FAQS[0].id);
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const cmsFaqs = useFaqs();
  // Published CMS entries replace the shipped list; drafts never reach visitors.
  const published = visibleFaqs(cmsFaqs);
  const entries: FaqEntry[] =
    published.length > 0
      ? published.map((entry) => ({
          id: entry.id,
          Icon: ICON_BY_ID.get(entry.id) ?? HelpCircle,
          question: { en: entry.question.en, ar: entry.question.ar ?? entry.question.en },
          answer: { en: entry.answer.en, ar: entry.answer.ar ?? entry.answer.en },
        }))
      : STOREFRONT_FAQS;

  const SectionHeadingTag = headingAs;
  const QuestionHeadingTag = headingAs === 'h2' ? 'h3' : 'h4';

  const handleAccordionKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const total = entries.length;
    if (total === 0) return;
    let nextIndex = -1;
    if (event.key === 'ArrowDown') nextIndex = (index + 1) % total;
    else if (event.key === 'ArrowUp') nextIndex = (index - 1 + total) % total;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = total - 1;
    if (nextIndex >= 0) {
      event.preventDefault();
      buttonRefs.current[nextIndex]?.focus();
    }
  };

  return (
    <div id={id} className={`scroll-mt-24 ${className}`}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="mb-2 flex items-center gap-2.5 text-[10.5px] font-semibold uppercase tracking-[0.24em] text-gold-ink">
            <span className="h-px w-6 bg-gold/60" aria-hidden="true" />
            {t('faq.eyebrow')}
          </p>
          <SectionHeadingTag className="text-balance text-[22px] font-bold leading-snug text-emerald sm:text-[28px]">
            {t('faq.title')}
          </SectionHeadingTag>
        </div>
        <p className="max-w-md text-pretty text-[12px] leading-relaxed text-stone">{t('faq.subtitle')}</p>
      </div>

      <div className="mt-7 divide-y divide-hairline overflow-hidden rounded-[22px] border border-hairline bg-white">
        {entries.map((item, index) => {
          const isOpen = openId === item.id;
          const buttonId = `${baseId}-btn-${item.id}`;
          const panelId = `${baseId}-panel-${item.id}`;
          const Icon = item.Icon;

          return (
            <div key={item.id}>
              <QuestionHeadingTag className="m-0">
                <button
                  ref={(el) => {
                    buttonRefs.current[index] = el;
                  }}
                  id={buttonId}
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onKeyDown={(event) => handleAccordionKeyDown(event, index)}
                  onClick={() => setOpenId((prev) => (prev === item.id ? null : item.id))}
                  className="flex min-h-[56px] w-full items-center justify-between gap-4 px-5 py-4 text-start text-[13px] font-bold text-ink transition hover:bg-sand/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-gold sm:px-6 sm:py-4.5 sm:text-[13.5px]"
                >
                  <span className="flex min-w-0 items-center gap-3.5">
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition-colors duration-200 motion-reduce:transition-none ${
                        isOpen
                          ? 'bg-emerald text-gold-soft'
                          : 'bg-emerald-mist text-emerald'
                      }`}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="leading-snug">{L(item.question)}</span>
                  </span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-gold-ink transition-transform duration-300 motion-reduce:transition-none ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>
              </QuestionHeadingTag>
              <div
                id={panelId}
                role="region"
                aria-labelledby={buttonId}
                hidden={!isOpen}
                className="pe-5 pb-5 ps-[4.25rem] text-start text-[12.5px] leading-[1.85] text-stone sm:pe-6 sm:pb-6 sm:ps-[4.5rem]"
              >
                <p>{L(item.answer)}</p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
