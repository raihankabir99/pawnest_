import { useMemo, useRef, useState } from 'react';
import { BadgeCheck, Camera, Check, HelpCircle, MessageSquareText, Star, X } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { useStore } from '../../context/StoreContext';
import { useReviews } from '../../context/ReviewsContext';
import { formatDate } from '../../lib/format';
import { useOrders } from '../../lib/orders';
import { isConfirmedOrderMatch } from '../../lib/promotions';
import { submitProductQuestion, useQuestions } from '../../lib/qaStore';
import type { UserReview } from '../../types';

const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

interface Props {
  targetType: UserReview['targetType'];
  targetId: string;
}

export default function ReviewsSection({ targetType, targetId }: Props) {
  const { t, L } = useLocale();
  const { notify } = useStore();
  const { reviewsFor, addReview } = useReviews();
  const orders = useOrders();
  const allQuestions = useQuestions();

  const saved = reviewsFor(targetType, targetId);
  const publishedQuestions = useMemo(
    () =>
      allQuestions.filter(
        (q) => q.targetType === targetType && q.targetId === targetId && q.status === 'published',
      ),
    [allQuestions, targetType, targetId],
  );

  // Review state
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [rating, setRating] = useState(0);
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState<string | undefined>(undefined);
  const [orderRef, setOrderRef] = useState('');
  const [wantVerified, setWantVerified] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Q&A state
  const [qaName, setQaName] = useState('');
  const [qaText, setQaText] = useState('');
  const [qaError, setQaError] = useState('');
  const [qaDone, setQaDone] = useState(false);

  const verifiedMatch = useMemo(
    () => (wantVerified && orderRef.trim() ? isConfirmedOrderMatch(orderRef, orders) : false),
    [wantVerified, orderRef, orders],
  );

  const onPhoto = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError(L({ en: 'The file must be an image.', ar: 'يجب أن يكون الملف صورة.' }));
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      setError(L({ en: 'The photo must be under 2 MB.', ar: 'يجب أن يكون حجم الصورة أقل من 2 ميجابايت.' }));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setPhoto(typeof reader.result === 'string' ? reader.result : undefined);
      setError('');
    };
    reader.readAsDataURL(file);
  };

  const submitReview = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!name.trim() || rating === 0 || text.trim().length < 10) {
      setError(t('reviewForm.required'));
      return;
    }
    addReview({
      targetType,
      targetId,
      name: name.trim(),
      city: city.trim(),
      rating,
      text: text.trim(),
      photo,
      orderRef: wantVerified ? orderRef.trim() : undefined,
    });
    setError('');
    setDone(true);
    notify(
      L({
        en: 'Review submitted for moderation — thank you!',
        ar: 'تم إرسال تقييمك للمراجعة — شكرًا لك!',
      }),
    );
    setName('');
    setCity('');
    setRating(0);
    setText('');
    setPhoto(undefined);
    setOrderRef('');
    setWantVerified(false);
    if (fileRef.current) fileRef.current.value = '';
    window.setTimeout(() => setDone(false), 5000);
  };

  const submitQuestion = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (qaName.trim().length < 2 || qaText.trim().length < 6) {
      setQaError(
        L({
          en: 'Please enter your name and question (at least 6 characters).',
          ar: 'يُرجى كتابة الاسم والسؤال (6 أحرف على الأقل).',
        }),
      );
      return;
    }
    setQaError('');
    await submitProductQuestion({
      targetType,
      targetId,
      authorName: qaName.trim(),
      question: qaText.trim(),
    });
    setQaName('');
    setQaText('');
    setQaDone(true);
    notify(
      L({
        en: 'Question sent — our care desk will answer and publish shortly.',
        ar: 'تم إرسال سؤالك — سيجيب مكتب العناية وينشره قريبًا.',
      }),
    );
    window.setTimeout(() => setQaDone(false), 5000);
  };

  return (
    <section className="mt-12 space-y-12 border-t border-hairline pt-9" aria-labelledby="reviews-heading">
      {/* Approved Reviews */}
      <div>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="reviews-heading" className="text-[18px] font-bold text-emerald sm:text-[21px]">
            {t('reviewForm.listTitle')}
          </h2>
          <p className="text-[11px] text-stone">
            {saved.length > 0 ? `${saved.length} ${t('common.reviews')}` : t('reviewForm.listEmpty')}
          </p>
        </div>

        {saved.length > 0 && (
          <ul className="mt-5 grid gap-3.5 sm:grid-cols-2">
            {saved.map((review) => (
              <li key={review.id} className="flex gap-3.5 rounded-2xl border border-hairline bg-white p-4">
                {review.photo && (
                  <img
                    src={review.photo}
                    alt={t('reviewForm.photoAlt')}
                    className="h-[76px] w-[76px] shrink-0 rounded-xl border border-hairline object-cover"
                  />
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-1">
                    {Array.from({ length: 5 }).map((_, index) => (
                      <Star
                        key={index}
                        className={`h-3 w-3 ${index < review.rating ? 'fill-gold text-gold' : 'text-hairline'}`}
                        aria-hidden="true"
                      />
                    ))}
                  </div>
                  <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[12px] font-bold text-ink">
                    {review.name}
                    {review.verified && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-mist px-2 py-0.5 text-[9px] font-semibold text-emerald">
                        <BadgeCheck className="h-2.5 w-2.5" aria-hidden="true" />
                        {t('reviewForm.verifiedBadge')}
                      </span>
                    )}
                  </p>
                  <p className="mt-1 text-[11.5px] leading-relaxed text-stone">{review.text}</p>
                  <p className="mt-1.5 text-[10px] text-stone/80">
                    {review.city ? `${review.city} · ` : ''}
                    {formatDate(review.createdAt)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}

        <form onSubmit={submitReview} className="mt-6 rounded-2xl border border-hairline bg-white p-5">
          <h3 className="text-[14px] font-bold text-ink">{t('reviewForm.title')}</h3>
          <p className="mt-1 text-[11px] leading-relaxed text-stone">
            {L({
              en: 'Reviews go through quick staff moderation before appearing publicly. Only confirmed orders earn the Verified Buyer badge.',
              ar: 'تمر التقييمات بمراجعة سريعة قبل النشر العام. تحصل الطلبات المؤكدة فقط على شارة الشراء الموثّق.',
            })}
          </p>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="field-label">{t('reviewForm.name')}</span>
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder={t('reviewForm.namePlaceholder')}
                className="input-field"
                maxLength={60}
                required
              />
            </label>
            <label className="block">
              <span className="field-label">{t('reviewForm.city')}</span>
              <input
                value={city}
                onChange={(event) => setCity(event.target.value)}
                placeholder={t('reviewForm.cityPlaceholder')}
                className="input-field"
                maxLength={40}
              />
            </label>
          </div>

          <fieldset className="mt-3">
            <legend className="field-label">{t('reviewForm.rating')}</legend>
            <div className="flex items-center gap-1.5">
              {Array.from({ length: 5 }).map((_, index) => {
                const value = index + 1;
                return (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setRating(value)}
                    aria-label={`${value} / 5`}
                    aria-pressed={rating === value}
                    className="rounded p-0.5 transition hover:scale-110"
                  >
                    <Star
                      className={`h-6 w-6 ${value <= rating ? 'fill-gold text-gold' : 'text-hairline'}`}
                      aria-hidden="true"
                    />
                  </button>
                );
              })}
              <span className="ms-1 text-[10.5px] text-stone">{t('reviewForm.ratingHint')}</span>
            </div>
          </fieldset>

          <label className="mt-3 block">
            <span className="field-label">{t('reviewForm.text')}</span>
            <textarea
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder={t('reviewForm.textPlaceholder')}
              rows={4}
              maxLength={600}
              className="input-field resize-none"
              required
            />
          </label>

          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div>
              <span className="field-label">{t('reviewForm.photo')}</span>
              {photo ? (
                <div className="flex items-center gap-3 rounded-xl border border-hairline bg-sand/60 p-2.5">
                  <img src={photo} alt={t('reviewForm.photoAlt')} className="h-14 w-14 rounded-lg object-cover" />
                  <button
                    type="button"
                    onClick={() => {
                      setPhoto(undefined);
                      if (fileRef.current) fileRef.current.value = '';
                    }}
                    className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-terracotta"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                    {t('reviewForm.photoRemove')}
                  </button>
                </div>
              ) : (
                <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-hairline bg-sand/40 px-3 py-3 text-[11px] text-stone transition hover:border-emerald/40 hover:text-emerald">
                  <Camera className="h-4 w-4" aria-hidden="true" />
                  <span>{t('reviewForm.photoHint')}</span>
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(event) => onPhoto(event.target.files?.[0])}
                  />
                </label>
              )}
            </div>

            <div className="rounded-xl border border-hairline bg-sand/40 p-3">
              <label className="flex cursor-pointer items-start gap-2 text-[11px] font-semibold text-ink">
                <input
                  type="checkbox"
                  checked={wantVerified}
                  onChange={(event) => setWantVerified(event.target.checked)}
                  className="mt-0.5 h-3.5 w-3.5 accent-emerald"
                />
                {t('reviewForm.verified')}
              </label>
              {wantVerified && (
                <div className="mt-2">
                  <input
                    value={orderRef}
                    onChange={(event) => setOrderRef(event.target.value)}
                    placeholder={t('reviewForm.orderRefPlaceholder')}
                    aria-label={t('reviewForm.orderRef')}
                    className="input-field !py-2 !text-[11.5px]"
                  />
                  <p
                    className={`mt-1.5 flex items-center gap-1 text-[10px] ${
                      verifiedMatch ? 'text-emerald' : 'text-stone'
                    }`}
                  >
                    {verifiedMatch && <Check className="h-3 w-3" aria-hidden="true" />}
                    {verifiedMatch
                      ? t('reviewForm.verifiedOk')
                      : L({
                          en: 'Verified automatically if your order reference is confirmed.',
                          ar: 'يتحقق النظام تلقائيًا إذا كان مرجع طلبك مؤكدًا.',
                        })}
                  </p>
                </div>
              )}
            </div>
          </div>

          {error && (
            <p role="alert" className="mt-3 rounded-lg bg-terracotta/10 px-3 py-2 text-[11px] text-terracotta">
              {error}
            </p>
          )}
          {done && (
            <p role="status" className="mt-3 rounded-lg bg-emerald-mist px-3 py-2 text-[11px] text-emerald">
              {L({
                en: 'Thank you — your review is awaiting moderation and will appear once approved.',
                ar: 'شكرًا لك — تقييمك قيد المراجعة وسيظهر فور اعتماده.',
              })}
            </p>
          )}

          <button type="submit" className="btn-primary mt-4 w-full sm:w-auto">
            {t('reviewForm.submit')}
          </button>
        </form>
      </div>

      {/* Product Questions & Answers */}
      <div className="border-t border-hairline pt-9" aria-labelledby="qa-heading">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="qa-heading" className="flex items-center gap-2 text-[18px] font-bold text-emerald sm:text-[21px]">
              <HelpCircle className="h-5 w-5 text-gold-ink" aria-hidden="true" />
              {L({ en: 'Questions & Answers', ar: 'الأسئلة والأجوبة' })}
            </h2>
            <p className="mt-1 text-[11.5px] text-stone">
              {L({
                en: 'Ask about sizing, species compatibility, materials, or care requirements.',
                ar: 'اسأل عن المقاسات أو ملاءمة الأنواع أو الخامات أو العناية اليومية.',
              })}
            </p>
          </div>
          <p className="text-[11px] text-stone">
            {publishedQuestions.length}{' '}
            {L({ en: 'answered', ar: 'إجابة منشورة' })}
          </p>
        </div>

        {publishedQuestions.length > 0 && (
          <ul className="mt-5 space-y-3">
            {publishedQuestions.map((qa) => (
              <li key={qa.id} className="rounded-2xl border border-hairline bg-white p-4">
                <p className="flex items-start gap-2 text-[12.5px] font-bold text-ink">
                  <MessageSquareText className="mt-0.5 h-4 w-4 shrink-0 text-emerald" aria-hidden="true" />
                  <span>{qa.question}</span>
                </p>
                <p className="mt-1 ps-6 text-[10px] text-stone">
                  {qa.authorName} · {formatDate(qa.createdAt)}
                </p>
                {qa.answer && (
                  <div className="mt-3 rounded-xl border border-gold/25 bg-sand/60 px-4 py-3 text-[12px] leading-relaxed text-ink">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-gold-ink">
                      {qa.answeredBy || L({ en: 'PawNest Care Team', ar: 'فريق عناية PawNest' })}
                    </p>
                    <p className="mt-1">{qa.answer}</p>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}

        <form onSubmit={submitQuestion} className="mt-5 rounded-2xl border border-hairline bg-white p-5">
          <h3 className="text-[14px] font-bold text-ink">
            {L({ en: 'Ask a question', ar: 'أضف سؤالًا' })}
          </h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_2fr]">
            <label className="block">
              <span className="field-label">{t('reviewForm.name')}</span>
              <input
                value={qaName}
                onChange={(event) => setQaName(event.target.value)}
                placeholder={t('reviewForm.namePlaceholder')}
                maxLength={60}
                className="input-field"
                required
              />
            </label>
            <label className="block">
              <span className="field-label">{L({ en: 'Your question', ar: 'سؤالك' })}</span>
              <input
                value={qaText}
                onChange={(event) => setQaText(event.target.value)}
                placeholder={L({
                  en: 'Does this suit an African Grey or outdoor balcony?',
                  ar: 'هل يناسب هذا الرمادي الأفريقي أو البلكونة المغطاة؟',
                })}
                maxLength={400}
                className="input-field"
                required
              />
            </label>
          </div>
          {qaError && (
            <p role="alert" className="mt-3 rounded-lg bg-terracotta/10 px-3 py-2 text-[11px] text-terracotta">
              {qaError}
            </p>
          )}
          {qaDone && (
            <p role="status" className="mt-3 rounded-lg bg-emerald-mist px-3 py-2 text-[11px] text-emerald">
              {L({
                en: 'Your question was received and will be published once our team answers it.',
                ar: 'وصلنا سؤالك وسيتم نشره فور إجابة فريق العناية.',
              })}
            </p>
          )}
          <button type="submit" className="btn-outline mt-4">
            {L({ en: 'Submit question', ar: 'إرسال السؤال' })}
          </button>
        </form>
      </div>
    </section>
  );
}
