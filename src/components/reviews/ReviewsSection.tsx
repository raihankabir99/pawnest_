import { useMemo, useRef, useState } from 'react';
import { BadgeCheck, Camera, Check, Star, X } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { useStore } from '../../context/StoreContext';
import { useReviews } from '../../context/ReviewsContext';
import { formatDate } from '../../lib/format';
import { findOrderByReference } from '../../lib/orders';
import type { UserReview } from '../../types';

const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

interface Props {
  targetType: UserReview['targetType'];
  targetId: string;
}

/**
 * Review submission with a local photo preview and a purchase check that is
 * verified against saved order references rather than self-declared.
 */
export default function ReviewsSection({ targetType, targetId }: Props) {
  const { t, L, lang } = useLocale();
  const { notify } = useStore();
  const { reviewsFor, addReview } = useReviews();
  const saved = reviewsFor(targetType, targetId);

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

  const verifiedMatch = useMemo(
    () => (wantVerified && orderRef.trim() ? findOrderByReference(orderRef) : undefined),
    [wantVerified, orderRef],
  );

  const onPhoto = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('The file must be an image.');
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      setError('The photo must be under 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setPhoto(typeof reader.result === 'string' ? reader.result : undefined);
      setError('');
    };
    reader.readAsDataURL(file);
  };

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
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
      verified: Boolean(verifiedMatch),
    });
    setError('');
    setDone(true);
    notify(t('reviewForm.success'));
    setName('');
    setCity('');
    setRating(0);
    setText('');
    setPhoto(undefined);
    setOrderRef('');
    setWantVerified(false);
    if (fileRef.current) fileRef.current.value = '';
    window.setTimeout(() => setDone(false), 4000);
  };

  return (
    <section className="mt-12 border-t border-hairline pt-9" aria-labelledby="reviews-heading">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="reviews-heading" className="text-[18px] font-bold text-emerald sm:text-[21px]">
          {t('reviewForm.listTitle')}
        </h2>
        <p className="text-[11px] text-stone">
          {saved.length > 0
            ? `${saved.length} ${t('common.reviews')}`
            : t('reviewForm.listEmpty')}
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
                  {review.verified ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-mist px-2 py-0.5 text-[9px] font-semibold text-emerald">
                      <BadgeCheck className="h-2.5 w-2.5" aria-hidden="true" />
                      {t('reviewForm.verifiedBadge')}
                    </span>
                  ) : (
                    <span className="rounded-full border border-hairline px-2 py-0.5 text-[9px] font-medium text-stone">
                      {t('reviewForm.pendingBadge')}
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

      <form onSubmit={submit} className="mt-6 rounded-2xl border border-hairline bg-white p-5">
        <h3 className="text-[14px] font-bold text-ink">{t('reviewForm.title')}</h3>
        <p className="mt-1 text-[11px] leading-relaxed text-stone">{t('reviewForm.subtitle')}</p>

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
                  {verifiedMatch ? t('reviewForm.verifiedOk') : t('reviewForm.verifiedPending')}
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
            {t('reviewForm.success')}
          </p>
        )}

        <button type="submit" className="btn-primary mt-4 w-full sm:w-auto">
          {t('reviewForm.submit')}
        </button>
      </form>

      <p className="sr-only">{L({ en: 'Customer reviews' })}</p>
    </section>
  );
}
