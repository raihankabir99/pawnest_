import { BadgeCheck, Quote, Star } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useLocale } from '../../context/LocaleContext';
import { useReviews } from '../../context/ReviewsContext';
import { birdById } from '../../data/birds';
import { productById } from '../../data/products';
import { selectApprovedVisitorReviews } from '../../lib/homepageSelection.mjs';
import { CAROUSEL_AUTOPLAY_MS } from '../../lib/carouselConfig.mjs';
import ResponsiveCarousel from '../ui/ResponsiveCarousel';
import SectionHeading from '../ui/SectionHeading';

export default function Testimonials() {
  const { t, L } = useLocale();
  const { reviews: visitorReviews } = useReviews();

  const { items: approved, totalCount, averageRating } = selectApprovedVisitorReviews(visitorReviews, 6);

  // Never show seeded/fake reviews or fabricated ratings; hide gracefully when none are approved.
  if (approved.length === 0) return null;

  const cards = approved.map((review) => {
    const targetName =
      review.targetType === 'product'
        ? productById(review.targetId ?? '')?.name
        : birdById(review.targetId ?? '')?.name;
    return {
      id: review.id ?? `${review.name}-${review.rating}`,
      name: { en: String(review.name ?? ''), ar: String(review.name ?? '') },
      city: { en: String(review.city || 'Al Ahsa'), ar: String(review.city || 'الأحساء') },
      rating: review.rating,
      text: { en: String(review.text ?? ''), ar: String(review.text ?? '') },
      item: targetName ?? { en: 'PawNest Showcase', ar: 'متجر PawNest' },
      verified: Boolean(review.verified),
    };
  });

  return (
    <section className="bg-sand py-16 sm:py-20">
      <div className="container-page">
        <SectionHeading
          eyebrow={t('reviews.eyebrow')}
          title={t('reviews.title')}
          subtitle={t('reviews.subtitle')}
        />

        <ResponsiveCarousel
          mode="carousel-3"
          className="mt-8"
          autoplayIntervalMs={CAROUSEL_AUTOPLAY_MS.testimonials}
          ariaLabel={t('reviews.title')}
          showDots
          showArrows
        >
          {cards.map((review) => (
            <figure
              key={review.id}
              className="flex h-full flex-col rounded-[22px] border border-hairline bg-ivory p-6 transition duration-500 hover:border-gold/45 hover:shadow-card"
            >
              <div className="flex items-center justify-between">
                <div className="flex gap-0.5" aria-label={`${review.rating} / 5`}>
                  {Array.from({ length: 5 }).map((_, index) => (
                    <Star
                      key={index}
                      className={`h-3.5 w-3.5 ${
                        index < review.rating ? 'fill-gold text-gold' : 'text-hairline'
                      }`}
                      aria-hidden="true"
                    />
                  ))}
                </div>
                <Quote className="h-6 w-6 text-gold/35" aria-hidden="true" />
              </div>

              <blockquote className="mt-4 flex-1 text-[12.5px] leading-[1.9] text-ink/80">
                “{L(review.text)}”
              </blockquote>

              <figcaption className="mt-5 border-t border-hairline pt-4">
                <p className="flex items-center gap-1.5 text-[12px] font-bold text-ink">
                  {L(review.name)}
                  {review.verified && (
                    <BadgeCheck className="h-3.5 w-3.5 text-emerald" aria-hidden="true" />
                  )}
                </p>
                <p className="mt-0.5 text-[10.5px] text-stone">
                  {review.verified ? t('reviews.verifiedBuyer') : t('reviews.communityMember')} ·{' '}
                  {t('reviews.from')} {L(review.city)}
                </p>
                <p className="mt-1.5 inline-flex rounded-full bg-sand px-2.5 py-1 text-[10px] text-stone">
                  {L(review.item)}
                </p>
              </figcaption>
            </figure>
          ))}
        </ResponsiveCarousel>

        <p className="mt-6 text-center text-[10.5px] text-stone">
          {averageRating !== null &&
            L({
              en: `${totalCount} approved ${totalCount === 1 ? 'review' : 'reviews'} · average rating ${averageRating.toFixed(1)} of 5 · `,
              ar: `${totalCount} ${totalCount === 1 ? 'تقييم معتمد' : 'تقييمات معتمدة'} · متوسط التقييم ${averageRating.toFixed(1)} من 5 · `,
            })}
          <Link to="/shop" className="font-semibold text-emerald underline-offset-4 hover:underline">
            {L({ en: 'Read or leave a product review', ar: 'اقرأ أو أضف تقييمًا' })}
          </Link>
        </p>
      </div>
    </section>
  );
}
