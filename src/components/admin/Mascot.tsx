import { useEffect, useRef, useState } from 'react';
import { Copy, Home, Power, RotateCcw, Sparkles } from 'lucide-react';
import type { Bilingual } from '../../types';
import {
  MASCOT_CONFIG_FILE,
  mascotConfigIsShipped,
  mascotOverrideKeys,
  readBotState,
  resetMascotSettings,
  updateMascotSettings,
  useBotState,
  type MascotSettings,
} from '../../lib/botStore';
import { publishMascotSettings, requestBirdsHome, startMascotSync } from '../../lib/birdbotConfig';
import { isSupabaseConfigured } from '../../lib/supabase';
import { useLocale } from '../../context/LocaleContext';
import { Panel } from './ui';
import MascotPreview from './MascotPreview';
import { localizeError } from './adminMessages';

type SwitchKey =
  | 'enabled'
  | 'greet'
  | 'peekaboo'
  | 'sound'
  | 'voice'
  | 'chatter'
  | 'slideOnScroll'
  | 'avoidContent'
  | 'defaultCorner'
  | 'autonomous'
  | 'dragEnabled'
  | 'doubleTapReturn'
  | 'rewardAnimations'
  | 'bubbles'
  | 'mobileMovement';

type NumberKey =
  | 'dwellSeconds'
  | 'slideSeconds'
  | 'peekAfterSeconds'
  | 'chatterSeconds'
  | 'moveIntervalSeconds'
  | 'manualHoldSeconds'
  | 'doubleTapHoldSeconds';

type EnumKey = 'reducedMotion' | 'animationIntensity';

const SWITCHES: Array<{ key: SwitchKey; label: Bilingual; hint: Bilingual }> = [
  {
    key: 'enabled',
    label: { en: 'Show 3D Bird on the storefront', ar: 'إظهار الطائر ثلاثي الأبعاد في المتجر' },
    hint: {
      en: 'Off hides 3D Bird everywhere; the chat panel keeps working.',
      ar: 'عند الإيقاف يختفي الطائر ثلاثي الأبعاد من كل الصفحات، وتبقى نافذة المحادثة تعمل.',
    },
  },
  {
    key: 'greet',
    label: { en: 'Greet each new visitor', ar: 'الترحيب بكل زائر جديد' },
    hint: {
      en: 'One welcome bubble per browser session, after the first landing.',
      ar: 'رسالة ترحيب واحدة لكل جلسة متصفح، بعد أول زيارة للموقع.',
    },
  },
  {
    key: 'peekaboo',
    label: { en: 'Peekaboo', ar: 'الاختفاء والظهور (بيكابو)' },
    hint: {
      en: 'The periodic “Peekaboo!” bubble and the idle peek-in from the screen edge.',
      ar: 'رسالة «بيكابو!» الدورية، وطلّة الطائر من طرف الشاشة عند الخمول.',
    },
  },
  {
    key: 'sound',
    label: { en: 'Peekaboo chirp', ar: 'صوت زقزقة بيكابو' },
    hint: {
      en: 'Short three-note chirp with each Peekaboo. Browsers allow it only after the first click.',
      ar: 'زقزقة قصيرة من ثلاث نغمات مع كل طلّة. لا يسمح المتصفح بتشغيلها إلا بعد أول نقرة.',
    },
  },
  {
    key: 'voice',
    label: { en: 'Recorded bird voice', ar: 'صوت الطائر المسجّل' },
    hint: {
      en: 'Plays public/sounds/bird-voice.m4a instead of the chirp. Falls back to the chirp if the clip cannot play.',
      ar: 'يشغّل الملف public/sounds/bird-voice.m4a بدل الزقزقة، ويعود إلى الزقزقة إذا تعذّر تشغيل المقطع.',
    },
  },
  {
    key: 'chatter',
    label: { en: 'Occasional chatter', ar: 'أحاديث قصيرة من حين لآخر' },
    hint: {
      en: 'Page-aware lines about the collection, habitats, journal and visits.',
      ar: 'عبارات مرتبطة بالصفحة عن المجموعة والأقفاص والمجلة والزيارات.',
    },
  },
  {
    key: 'slideOnScroll',
    label: { en: 'Slide aside while scrolling', ar: 'الانزلاق للجانب أثناء التمرير' },
    hint: {
      en: 'Glides to the right edge and keeps half its body visible until the scroll stops.',
      ar: 'ينزلق إلى طرف الشاشة وتبقى نصفه ظاهرة حتى يتوقف التمرير.',
    },
  },
  {
    key: 'avoidContent',
    label: { en: 'Keep clear of products & text', ar: 'تجنّب المنتجات والنصوص' },
    hint: {
      en: 'Lands only in gutters. Off still never covers a card; it only allows grazing its edge.',
      ar: 'يهبط في المساحات الجانبية فقط. عند الإيقاف لا يغطي أي بطاقة، لكنه قد يلامس حافتها.',
    },
  },
  {
    key: 'defaultCorner',
    label: { en: 'Default corner position', ar: 'موضع الزاوية الافتراضي' },
    hint: {
      en: 'Uses the bottom corner as the preferred home (mirrored in Arabic). Off lets the bird rest wherever it is.',
      ar: 'يتخذ الزاوية السفلية موضعًا مفضلًا (وينعكس في العربية). عند الإيقاف يستريح الطائر حيثما كان.',
    },
  },
  {
    key: 'autonomous',
    label: { en: 'Autonomous movement', ar: 'الحركة التلقائية' },
    hint: {
      en: 'Explore, hop and return home on its own. Off keeps idle gestures but no travel.',
      ar: 'يستكشف ويتنقل ويعود إلى مكانه تلقائيًا. عند الإيقاف تبقى الحركات البسيطة دون تنقّل.',
    },
  },
  {
    key: 'dragEnabled',
    label: { en: 'Allow visitors to drag the bird', ar: 'السماح للزوار بسحب الطائر' },
    hint: {
      en: 'Drag anywhere safe; the bird then holds that spot for the manual hold time.',
      ar: 'يمكن سحبه إلى أي مكان آمن، ويبقى في ذلك الموضع مدة التثبيت اليدوي.',
    },
  },
  {
    key: 'doubleTapReturn',
    label: { en: 'Double-tap returns home', ar: 'النقر المزدوج يعيده إلى مكانه' },
    hint: {
      en: 'Two quick taps send it home and hold it there. One tap still opens the chat.',
      ar: 'نقرتان سريعتان تعيدانه إلى الزاوية المفضلة وتثبّتانه هناك. أما النقرة الواحدة فتفتح المحادثة.',
    },
  },
  {
    key: 'rewardAnimations',
    label: { en: 'Celebrate confirmed rewards', ar: 'الاحتفال بالمكافآت المؤكدة' },
    hint: {
      en: 'Cart adds, reviews and confirmed inquiries. Never fires on a failed action.',
      ar: 'عند الإضافة إلى الحقيبة أو كتابة التقييمات أو تأكيد الاستفسارات. لا يظهر عند فشل الإجراء.',
    },
  },
  {
    key: 'bubbles',
    label: { en: 'Speech bubbles', ar: 'فقاعات الكلام' },
    hint: {
      en: 'Greetings, hints and reward lines. Off keeps the bird silent but interactive.',
      ar: 'رسائل الترحيب والتنبيهات والمكافآت. عند الإيقاف يبقى الطائر صامتًا لكنه متفاعل.',
    },
  },
  {
    key: 'mobileMovement',
    label: { en: 'Move on phones', ar: 'الحركة على الهواتف' },
    hint: {
      en: 'Off keeps the bird parked on narrow screens while it still reacts and greets.',
      ar: 'عند الإيقاف يبقى الطائر في مكانه على الشاشات الصغيرة، مع استمرار تفاعله وترحيبه.',
    },
  },
];

const SLIDERS: Array<{
  key: NumberKey;
  label: Bilingual;
  hint: Bilingual;
  min: number;
  max: number;
  step: number;
  suffix: Bilingual;
}> = [
  {
    key: 'dwellSeconds',
    label: { en: 'Rest time in one spot', ar: 'مدة الاستراحة في المكان الواحد' },
    hint: {
      en: 'How long it settles before moving on. Shorter keeps products readable.',
      ar: 'كم يبقى مستقرًا قبل الانتقال. المدة الأقصر تحافظ على وضوح المنتجات.',
    },
    min: 1,
    max: 6,
    step: 0.2,
    suffix: { en: 's', ar: 'ث' },
  },
  {
    key: 'slideSeconds',
    label: { en: 'Scroll slide speed', ar: 'سرعة الانزلاق عند التمرير' },
    hint: {
      en: 'Time to glide from the middle of the page to the edge.',
      ar: 'الوقت الذي يستغرقه للانزلاق من منتصف الصفحة إلى الطرف.',
    },
    min: 0.6,
    max: 2.5,
    step: 0.1,
    suffix: { en: 's', ar: 'ث' },
  },
  {
    key: 'peekAfterSeconds',
    label: { en: 'Idle before a peek', ar: 'مدة الخمول قبل الطلّة' },
    hint: {
      en: 'How long the visitor must be still before 3D Bird peeks in.',
      ar: 'كم يجب أن يبقى الزائر دون حركة قبل أن يطلّ الطائر ثلاثي الأبعاد.',
    },
    min: 5,
    max: 40,
    step: 1,
    suffix: { en: 's', ar: 'ث' },
  },
  {
    key: 'chatterSeconds',
    label: { en: 'Chatter interval', ar: 'الفاصل بين الأحاديث' },
    hint: {
      en: 'Gap between brand lines while the visitor is browsing.',
      ar: 'المدة بين كل عبارة وأخرى أثناء تصفّح الزائر.',
    },
    min: 20,
    max: 180,
    step: 5,
    suffix: { en: 's', ar: 'ث' },
  },
  {
    key: 'moveIntervalSeconds',
    label: { en: 'Roam interval', ar: 'الفاصل بين التنقلات' },
    hint: {
      en: 'Centre of the calm gap between autonomous moves, jittered on both sides.',
      ar: 'منتصف الفترة الهادئة بين الحركات التلقائية، مع اختلاف بسيط في الجانبين.',
    },
    min: 10,
    max: 60,
    step: 5,
    suffix: { en: 's', ar: 'ث' },
  },
  {
    key: 'manualHoldSeconds',
    label: { en: 'Manual position hold', ar: 'مدة تثبيت الموضع اليدوي' },
    hint: {
      en: 'How long a dragged bird stays where the visitor put it.',
      ar: 'كم يبقى الطائر في الموضع الذي سحبه إليه الزائر.',
    },
    min: 10,
    max: 300,
    step: 5,
    suffix: { en: 's', ar: 'ث' },
  },
  {
    key: 'doubleTapHoldSeconds',
    label: { en: 'Double-tap home hold', ar: 'مدة التثبيت بعد النقر المزدوج' },
    hint: {
      en: 'How long it rests at home after a deliberate double-tap.',
      ar: 'كم يستريح في مكانه بعد النقر المزدوج المتعمّد.',
    },
    min: 5,
    max: 120,
    step: 5,
    suffix: { en: 's', ar: 'ث' },
  },
];

const ENUMS: Array<{
  key: EnumKey;
  label: Bilingual;
  hint: Bilingual;
  options: Array<{ value: string; label: Bilingual }>;
}> = [
  {
    key: 'animationIntensity',
    label: { en: 'Animation intensity', ar: 'شدة الحركة' },
    hint: {
      en: 'Scales idle flourishes and how often the bird travels. Calm is restful; lively is playful.',
      ar: 'تتحكم في كثرة الحركات وتنقّل الطائر. «هادئ» أكثر راحة، و«نشيط» أكثر لعبًا.',
    },
    options: [
      { value: 'calm', label: { en: 'Calm', ar: 'هادئ' } },
      { value: 'normal', label: { en: 'Normal', ar: 'عادي' } },
      { value: 'lively', label: { en: 'Lively', ar: 'نشيط' } },
    ],
  },
  {
    key: 'reducedMotion',
    label: { en: 'Reduced-motion behaviour', ar: 'السلوك عند تقليل الحركة' },
    hint: {
      en: 'What prefers-reduced-motion means. Gentle keeps drag and idle poses, but never flights.',
      ar: 'ما يعنيه خيار تقليل الحركة في الجهاز. «حركة خفيفة» يبقي السحب ووضعيات السكون دون طيران.',
    },
    options: [
      { value: 'static', label: { en: 'Fully static', ar: 'ثابت تمامًا' } },
      { value: 'gentle', label: { en: 'Gentle idle', ar: 'حركة خفيفة' } },
    ],
  },
];

const BEHAVIOURS: Array<{ title: Bilingual; body: Bilingual }> = [
  {
    title: { en: 'Scrolling', ar: 'أثناء التمرير' },
    body: {
      en: 'Slides to the right edge and holds with about half its body on screen, silent, until the page stops.',
      ar: 'ينزلق إلى طرف الشاشة ويبقى بنصف جسمه تقريبًا بصمت حتى يتوقف التمرير.',
    },
  },
  {
    title: { en: 'Reading', ar: 'أثناء القراءة' },
    body: {
      en: 'Pointer resting and no scroll: stays still at the side and says nothing, so text is never covered.',
      ar: 'المؤشر ساكن ولا يوجد تمرير: يبقى هادئًا في الجانب دون كلام، فلا يغطي أي نص.',
    },
  },
  {
    title: { en: 'Browsing', ar: 'أثناء التصفح' },
    body: {
      en: 'Pointer active: hops between the side bands with quick exits and may offer a page-relevant line.',
      ar: 'المؤشر يتحرك: يتنقل بين الأطراف الجانبية بسرعة، وقد يعرض عبارة تناسب الصفحة.',
    },
  },
  {
    title: { en: 'Idle', ar: 'عند الخمول' },
    body: {
      en: 'No input for the idle threshold: peeks in with the chirp, then returns to its rounds.',
      ar: 'لا يوجد تفاعل لمدة الخمول: يطلّ مع زقزقة، ثم يعود إلى جولته.',
    },
  },
];

export default function MascotView() {
  const { L } = useLocale();
  const bot = useBotState();
  const mascot = bot.mascot;
  const [copied, setCopied] = useState(false);
  const [remote, setRemote] = useState<'idle' | 'saving' | 'saved' | 'local' | 'error'>('idle');
  const [remoteError, setRemoteError] = useState('');
  const [homeBusy, setHomeBusy] = useState(false);
  const [homeNote, setHomeNote] = useState('');
  const mascotRef = useRef(mascot);
  mascotRef.current = mascot;
  const pushTimer = useRef<number | null>(null);

  useEffect(() => startMascotSync(), []);

  useEffect(() => () => {
    if (pushTimer.current !== null) window.clearTimeout(pushTimer.current);
  }, []);

  /**
   * Local changes apply instantly (the bird reads the store on every hop). The
   * shared write is debounced and reports exactly what happened, so a failed
   * publication is never silently swallowed.
   */
  const schedulePush = (): void => {
    if (!isSupabaseConfigured) {
      setRemote('local');
      return;
    }
    if (pushTimer.current !== null) window.clearTimeout(pushTimer.current);
    setRemote('saving');
    pushTimer.current = window.setTimeout(async () => {
      pushTimer.current = null;
      const latest = readBotState().mascot;
      const result = await publishMascotSettings(latest);
      if (result.ok) {
        setRemote('saved');
        setRemoteError('');
      } else {
        setRemote('error');
        setRemoteError(
          localizeError(
            result.error,
            { en: 'Could not publish these settings.', ar: 'تعذّر نشر هذه الإعدادات.' },
            L,
          ),
        );
      }
    }, 700);
  };

  const saveLabel = remote === 'saving'
    ? L({ en: 'Publishing to every device…', ar: 'جارٍ النشر إلى جميع الأجهزة…' })
    : remote === 'saved'
      ? L({ en: 'Published to every device', ar: 'تم النشر إلى جميع الأجهزة' })
      : remote === 'local'
        ? L({ en: 'Saved on this device — Supabase is not configured', ar: 'تم الحفظ على هذا الجهاز — لم يتم ربط Supabase' })
        : remote === 'error'
          ? L({ en: `Save failed: ${remoteError}`, ar: `فشل الحفظ: ${remoteError}` })
          : L({ en: 'Changes apply live and publish automatically', ar: 'التغييرات تُطبّق فورًا وتُنشر تلقائيًا' });

  const sendHome = async (): Promise<void> => {
    setHomeBusy(true);
    setHomeNote('');
    const result = await requestBirdsHome();
    setHomeBusy(false);
    if (!result.ok) {
      setHomeNote(
        localizeError(
          result.error,
          { en: 'Could not reach the storefronts.', ar: 'تعذّر الوصول إلى صفحات المتجر.' },
          L,
        ),
      );
      return;
    }
    setHomeNote(result.local
      ? L({ en: 'Sent to this device. Add Supabase settings to reach every screen.', ar: 'أُرسل إلى هذا الجهاز. أضف إعدادات Supabase للوصول إلى جميع الشاشات.' })
      : L({ en: 'Sent to every open storefront.', ar: 'أُرسل إلى جميع صفحات المتجر المفتوحة.' }));
  };

  const resetAll = (): void => {
    resetMascotSettings();
    schedulePush();
  };

  /** Handy for the deploy: the exact block for public/mascot.config.json. */
  const copyConfig = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(mascot, null, 2));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const toggle = (key: SwitchKey): void => {
    updateMascotSettings({ [key]: !mascot[key] } as Partial<MascotSettings>);
    schedulePush();
  };

  const setNumber = (key: NumberKey, value: number): void => {
    updateMascotSettings({ [key]: value } as Partial<MascotSettings>);
    schedulePush();
  };

  const setEnum = (key: EnumKey, value: string): void => {
    updateMascotSettings({ [key]: value } as Partial<MascotSettings>);
    schedulePush();
  };

  const onLabel = L({ en: 'On', ar: 'مفعّل' });
  const offLabel = L({ en: 'Off', ar: 'متوقف' });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] border border-hairline bg-white px-5 py-3.5">
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[9.5px] font-semibold uppercase tracking-[0.12em] ${
              mascot.enabled ? 'bg-emerald-mist text-emerald' : 'bg-terracotta/10 text-terracotta'
            }`}
          >
            <Power className="h-3 w-3" aria-hidden="true" />
            {mascot.enabled
              ? L({ en: 'Flying on the storefront', ar: 'ظاهر في المتجر' })
              : L({ en: 'Hidden from the storefront', ar: 'مخفي عن المتجر' })}
          </span>
          <span className="text-[10.5px] text-stone">
            {L({
              en: `${SWITCHES.filter((item) => item.key !== 'enabled' && mascot[item.key]).length} of ${SWITCHES.filter((item) => item.key !== 'enabled').length} behaviours on`,
              ar: `${SWITCHES.filter((item) => item.key !== 'enabled' && mascot[item.key]).length} من ${SWITCHES.filter((item) => item.key !== 'enabled').length} سلوكيات مفعّلة`,
            })}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <span
            className={`text-[10px] ${
              remote === 'error' ? 'font-semibold text-terracotta' : 'text-stone'
            }`}
            role="status"
            aria-live="polite"
          >
            {saveLabel}
          </span>
          {remote === 'error' && (
            <button type="button" onClick={schedulePush} className="btn-outline px-2.5 py-1 text-[10px]">
              {L({ en: 'Retry', ar: 'إعادة المحاولة' })}
            </button>
          )}
          <button
            type="button"
            onClick={() => void sendHome()}
            disabled={homeBusy}
            className="btn-outline px-3 py-1.5 text-[10.5px] disabled:opacity-50"
            title={L({ en: 'Ask every open storefront to fly its bird back to the default corner', ar: 'اطلب من كل صفحة متجر مفتوحة إعادة الطائر إلى الزاوية الافتراضية' })}
          >
            <Home className="h-3 w-3" aria-hidden="true" /> {L({ en: 'Return bird to default corner', ar: 'إعادة الطائر إلى الزاوية الافتراضية' })}
          </button>
          <button
            type="button"
            onClick={resetAll}
            className="btn-outline px-3 py-1.5 text-[10.5px]"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" /> {L({ en: 'Reset defaults', ar: 'استعادة الإعدادات الافتراضية' })}
          </button>
        </div>
        {homeNote && (
          <p className="w-full text-[10px] text-stone" role="status" aria-live="polite">{homeNote}</p>
        )}
      </div>

      <MascotPreview />

      <div className="rounded-[20px] border border-hairline bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[12px] font-semibold text-ink">{L({ en: 'Where these settings apply', ar: 'أين تُطبَّق هذه الإعدادات' })}</p>
            <p className="mt-0.5 text-[10.5px] leading-relaxed text-stone">
              {L({
                en: 'Every change applies instantly in this browser and is published to the shared configuration when a staff Supabase session is signed in. Visitors receive it on their next poll without a reload; the shipped JSON remains the offline fallback.',
                ar: 'يُطبَّق كل تغيير فورًا في هذا المتصفح، ويُنشر في الإعدادات المشتركة عند تسجيل دخول فريق العمل في Supabase. يستلمه الزوار عند التحديث التالي دون إعادة تحميل، ويبقى ملف JSON المرفق بديلًا دون اتصال.',
              })}
            </p>
          </div>
          <button type="button" onClick={copyConfig} className="btn-outline px-3 py-1.5 text-[10.5px]">
            <Copy className="h-3 w-3" aria-hidden="true" />{' '}
            {copied ? L({ en: 'Copied', ar: 'تم النسخ' }) : L({ en: 'Copy shipped JSON', ar: 'نسخ ملف JSON المرفق' })}
          </button>
        </div>
        <ul className="mt-3 grid gap-2 text-[10.5px] leading-relaxed text-stone sm:grid-cols-3">
          <li className="rounded-xl bg-ivory px-3 py-2">
            <p className="font-semibold text-ink">{L({ en: 'Shipped configuration', ar: 'الإعدادات المرفقة مع الموقع' })}</p>
            <code className="text-[10px] text-emerald">{MASCOT_CONFIG_FILE}</code>{' '}
            {L({ en: 'is deployed with the build and seen by every visitor.', ar: 'تُنشر مع نسخة الموقع ويراها كل زائر.' })}{' '}
            {mascotConfigIsShipped()
              ? L({ en: 'Currently loaded.', ar: 'محمّلة حاليًا.' })
              : L({ en: 'Not found, so built-in defaults are in use.', ar: 'غير موجودة، لذلك تُستخدم الإعدادات الافتراضية المدمجة.' })}
          </li>
          <li className="rounded-xl bg-ivory px-3 py-2">
            <p className="font-semibold text-ink">{L({ en: 'Admin preview', ar: 'معاينة لوحة التحكم' })}</p>
            {L({
              en: `${mascotOverrideKeys().length} local override${mascotOverrideKeys().length === 1 ? '' : 's'} in this browser, layered over the shipped values.`,
              ar: `${mascotOverrideKeys().length} تعديل محلي في هذا المتصفح، فوق القيم المرفقة.`,
            })}
          </li>
          <li className="rounded-xl bg-ivory px-3 py-2">
            <p className="font-semibold text-ink">{L({ en: 'Visitor', ar: 'الزائر' })}</p>
            {L({ en: 'Sees the shipped values plus their own sound on/off choice — never your preview.', ar: 'يرى القيم المرفقة مع خيار تشغيل الصوت أو إيقافه الخاص به، ولا يرى معاينتك أبدًا.' })}
          </li>
        </ul>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.15fr_1fr]">
        <Panel
          title={L({ en: 'Behaviour switches', ar: 'مفاتيح السلوك' })}
          description={L({ en: 'Turn any habit on or off — the bird picks it up on its next hop.', ar: 'شغّل أو أوقف أي سلوك، وسيطبّقه الطائر في حركته التالية.' })}
        >
          <ul className="divide-y divide-hairline">
            {SWITCHES.map((item) => {
              const on = mascot[item.key];
              const label = L(item.label);
              return (
                <li key={item.key} className="flex items-start justify-between gap-4 px-5 py-3">
                  <div className="min-w-0">
                    <p className="text-[12px] font-semibold text-ink">{label}</p>
                    <p className="mt-0.5 text-[10.5px] leading-relaxed text-stone">{L(item.hint)}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggle(item.key)}
                    aria-pressed={on}
                    aria-label={`${label}: ${on ? onLabel : offLabel}`}
                    className={`shrink-0 rounded-full border px-3 py-1 text-[10px] font-semibold transition ${
                      on
                        ? 'border-emerald/25 bg-emerald-mist text-emerald'
                        : 'border-hairline text-stone hover:border-emerald hover:text-emerald'
                    }`}
                  >
                    {on ? onLabel : offLabel}
                  </button>
                </li>
              );
            })}
          </ul>
        </Panel>

        <div className="space-y-4">
          <Panel
            title={L({ en: 'Timing', ar: 'التوقيت' })}
            description={L({ en: 'Fine-tune how often and how slowly it moves.', ar: 'اضبط تكرار حركته وسرعتها.' })}
          >
            <ul className="divide-y divide-hairline">
              {SLIDERS.map((item) => (
                <li key={item.key} className="px-5 py-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <label htmlFor={`mascot-${item.key}`} className="text-[12px] font-semibold text-ink">
                      {L(item.label)}
                    </label>
                    <span className="text-[11px] font-bold tabular-nums text-emerald">
                      {mascot[item.key]}
                      {L(item.suffix)}
                    </span>
                  </div>
                  <input
                    id={`mascot-${item.key}`}
                    type="range"
                    min={item.min}
                    max={item.max}
                    step={item.step}
                    value={mascot[item.key]}
                    onChange={(event) => setNumber(item.key, Number(event.target.value))}
                    className="mt-1.5 w-full accent-[#0E3B2E]"
                  />
                  <p className="mt-1 text-[10px] leading-relaxed text-stone">{L(item.hint)}</p>
                </li>
              ))}
            </ul>
          </Panel>

          <Panel
            title={L({ en: 'Motion & access', ar: 'الحركة وسهولة الوصول' })}
            description={L({ en: 'How much it moves, and what reduced motion means.', ar: 'مقدار حركته، ومعنى خيار تقليل الحركة.' })}
          >
            <ul className="divide-y divide-hairline">
              {ENUMS.map((item) => (
                <li key={item.key} className="px-5 py-3">
                  <p className="text-[12px] font-semibold text-ink">{L(item.label)}</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {item.options.map((option) => {
                      const active = mascot[item.key] === option.value;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          onClick={() => setEnum(item.key, option.value)}
                          aria-pressed={active}
                          className={`rounded-full border px-3 py-1 text-[10px] font-semibold transition ${
                            active
                              ? 'border-emerald/25 bg-emerald-mist text-emerald'
                              : 'border-hairline text-stone hover:border-emerald hover:text-emerald'
                          }`}
                        >
                          {L(option.label)}
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-1 text-[10px] leading-relaxed text-stone">{L(item.hint)}</p>
                </li>
              ))}
            </ul>
          </Panel>

          <Panel
            title={L({ en: 'How 3D Bird reads the visitor', ar: 'كيف يتفاعل الطائر ثلاثي الأبعاد مع الزائر' })}
            description={L({ en: 'The four states behind the behaviour — no camera, just input timing.', ar: 'أربع حالات تقوم عليها السلوكيات، دون كاميرا، حسب توقيت التفاعل فقط.' })}
          >
            <ul className="space-y-2.5 p-5">
              {BEHAVIOURS.map((item) => (
                <li key={item.title.en} className="flex gap-2.5">
                  <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold-ink" aria-hidden="true" />
                  <div>
                    <p className="text-[11.5px] font-semibold text-ink">{L(item.title)}</p>
                    <p className="text-[10.5px] leading-relaxed text-stone">{L(item.body)}</p>
                  </div>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>
    </div>
  );
}
