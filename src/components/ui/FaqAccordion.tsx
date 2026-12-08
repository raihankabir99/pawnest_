import { useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';

export interface FaqEntry {
  id: string;
  question: { en: string; ar: string };
  answer: { en: string; ar: string };
}

export const STOREFRONT_FAQS: FaqEntry[] = [
  {
    id: 'enquire-birds',
    question: {
      en: 'How do I enquire about birds at PawNest?',
      ar: 'كيف أستفسر عن الطيور المتاحة في PawNest؟',
    },
    answer: {
      en: 'Birds are never sold via instant checkout. Open any profile on our Birds page to review its documented notes, then submit an inquiry form, message our WhatsApp concierge, or book a private introduction visit at the Al Hofuf showroom.',
      ar: 'لا تُباع الطيور عبر الدفع المباشر. تصفّح ملف أي طائر في صفحة الطيور لمراجعة بياناته الموثّقة، ثم أرسل طلب استفسار أو تواصل مع مستشار واتساب أو احجز زيارة تعارف خاصة في معرض الهفوف.',
    },
  },
  {
    id: 'before-choosing-bird',
    question: {
      en: 'What should I understand before choosing a parrot or companion bird?',
      ar: 'ما الذي يجب معرفته قبل اختيار ببغاء أو طائر مرافق؟',
    },
    answer: {
      en: 'Consider daily out-of-cage interaction time, natural dawn and dusk vocalisation, minimum cage footprint, balanced cold-pressed and fresh nutrition, and long lifespan commitment. You can also try our short Bird Matcher on the Birds page.',
      ar: 'ضع في الاعتبار وقت التفاعل اليومي خارج القفص، والصوت الطبيعي عند الفجر والغسق، والحد الأدنى لمقاس البيت، والتغذية المتوازنة، وطول العمر المتوقع للطائر. كما يمكنك تجربة أداة المطابقة في صفحة الطيور.',
    },
  },
  {
    id: 'choosing-aquarium-fish',
    question: {
      en: 'How should I choose suitable small aquarium fish and setups?',
      ar: 'كيف أختار أسماك الزينة الصغيرة والتجهيز المناسب للحوض؟',
    },
    answer: {
      en: 'Start with tank volume, quiet filtration flow, full-spectrum lighting, and cycling stability before introducing compatible small freshwater species. Browse our Aquarium Fish equipment or message our desk for setup pairing.',
      ar: 'ابدأ باختيار سعة الحوض، وتدفق الفلترة الهادئ، والإضاءة المتوازنة، واستقرار دورة المياه قبل إدخال الأسماك الصغيرة المتوافقة. تصفّح قسم أحواض الأسماك أو راسلنا لنصحك بالتجهيز الأنسب.',
    },
  },
  {
    id: 'tortoise-habitat',
    question: {
      en: 'What are the core requirements for a healthy tortoise habitat?',
      ar: 'ما المتطلبات الأساسية لموطن صحي للسلاحف؟',
    },
    answer: {
      en: 'Tortoises require generous floor space, calibrated UVB exposure alongside a warm basking zone and cooler retreat, deep natural substrate for digging, and shallow stable feeding and soaking dishes.',
      ar: 'تحتاج السلاحف إلى مساحة أرضية مناسبة، وإضاءة UVB مدروسة مع منطقة تدفئة ومخبأ أكثر برودة، وفرشة طبيعية تسمح بالحفر، وأطباق منخفضة وثابتة للغذاء والترطيب.',
    },
  },
  {
    id: 'food-accessories',
    question: {
      en: 'How do I choose the right food and accessories for each species?',
      ar: 'كيف أختار الغذاء والإكسسوارات المناسبة لكل نوع؟',
    },
    answer: {
      en: 'In the Shop you can filter directly by Birds, Aquarium Fish, Tortoises, or Accessories. Each piece lists materials, care instructions, and compatible bird sizes or species groups so you only pick what fits safely.',
      ar: 'في المتجر يمكنك التصفية مباشرة حسب الطيور أو أسماك الزينة أو السلاحف أو الإكسسوارات. يوضح كل منتج المواد وطريقة العناية والمقاسات أو الأنواع المتوافقة لاختيار آمن.',
    },
  },
  {
    id: 'whatsapp-process',
    question: {
      en: 'How does the WhatsApp inquiry and ordering process work?',
      ar: 'كيف تعمل خطوات الاستفسار والطلب عبر واتساب؟',
    },
    answer: {
      en: 'When you tap checkout in your bag or message us from a bird or product card, a structured summary with your order reference is prepared for WhatsApp. Our Al Hofuf care team confirms stock, species suitability, and delivery details directly with you.',
      ar: 'عند إتمام الحقيبة أو المراسلة من صفحة طائر أو منتج، يتم تجهيز ملخص واضح مع رقم مرجعي عبر واتساب. يؤكد فريق العناية في الهفوف التوفر وملاءمة القطعة وتفاصيل التوصيل معك مباشرة.',
    },
  },
  {
    id: 'showroom-visit',
    question: {
      en: 'What should I know before visiting the Al Hofuf showroom?',
      ar: 'ما الذي يجب معرفته قبل زيارة معرض الهفوف؟',
    },
    answer: {
      en: 'The showroom is located on Abu Bakr As Siddiq Rd, Al Mazrouyah, Al Hofuf, Al Ahsa, with free front parking. Private viewings are booked by appointment (Sat–Thu & Sun 9:00 AM–11:30 AM and 4:00 PM–11:00 PM; Friday 4:00 PM–11:00 PM) so the birds stay calm.',
      ar: 'يقع المعرض في شارع أبو بكر الصديق، المزروعية، الهفوف، الأحساء مع مواقف مجانية أمامه. الزيارات الخاصة تُرتّب بموعد مسبق خلال ساعات العمل المعلنة للحفاظ على هدوء الطيور.',
    },
  },
  {
    id: 'payment-collection',
    question: {
      en: 'What payment and collection or delivery options are available?',
      ar: 'ما خيارات الدفع والاستلام أو التوصيل المتوفرة؟',
    },
    answer: {
      en: 'No card details are collected directly on this storefront prototype. Payment and either showroom collection in Al Hofuf or regional climate-controlled delivery across listed zones are finalized directly with our care desk on WhatsApp or in person.',
      ar: 'لا تُجمع بيانات البطاقات مباشرة على هذا النموذج من المتجر. يتم تأكيد الدفع والاستلام من معرض الهفوف أو التوصيل المبرّد للمناطق الموضحة مباشرة مع مكتب العناية عبر واتساب أو عند الزيارة.',
    },
  },
];

interface Props {
  id?: string;
  className?: string;
}

export default function FaqAccordion({ id = 'faq', className = '' }: Props) {
  const { t, L } = useLocale();
  const baseId = useId();
  const [openId, setOpenId] = useState<string | null>(STOREFRONT_FAQS[0].id);

  return (
    <div id={id} className={`scroll-mt-24 ${className}`}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">{t('faq.eyebrow')}</p>
          <h3 className="mt-1.5 text-[20px] font-bold text-emerald sm:text-[24px]">
            {t('faq.title')}
          </h3>
        </div>
        <p className="max-w-md text-[11.5px] leading-relaxed text-stone">{t('faq.subtitle')}</p>
      </div>

      <div className="mt-6 divide-y divide-hairline overflow-hidden rounded-[22px] border border-hairline bg-white">
        {STOREFRONT_FAQS.map((item) => {
          const isOpen = openId === item.id;
          const buttonId = `${baseId}-btn-${item.id}`;
          const panelId = `${baseId}-panel-${item.id}`;
          return (
            <div key={item.id}>
              <h4 className="m-0">
                <button
                  id={buttonId}
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() => setOpenId((prev) => (prev === item.id ? null : item.id))}
                  className="flex w-full items-center justify-between gap-4 px-5 py-4 text-start text-[13px] font-bold text-ink transition hover:bg-sand/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-gold sm:px-6 sm:text-[13.5px]"
                >
                  <span>{L(item.question)}</span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-gold-ink transition-transform duration-300 motion-reduce:transition-none ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>
              </h4>
              <div
                id={panelId}
                role="region"
                aria-labelledby={buttonId}
                hidden={!isOpen}
                className="px-5 pb-5 text-[12px] leading-[1.85] text-stone sm:px-6"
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
