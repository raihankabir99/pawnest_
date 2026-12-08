import { BadgeCheck, Quote, Star } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useLocale } from '../../context/LocaleContext';
import { useReviews } from '../../context/ReviewsContext';
import { reviews as seededReviews } from '../../data/content';
import { birdById } from '../../data/birds';
import { productById } from '../../data/products';
import SectionHeading from '../ui/SectionHeading';

export default function Testimonials() {
  const { t, L } = useLocale();
  const { reviews: visitorReviews } = useReviews();

  const approvedVisitor = visitorReviews
    .filter((review) => !review.status || review.status === 'approved')
    .slice(0, 3)
    .map((review) => {
      const targetName =
        review.targetType === 'product'
          ? productById(review.targetId)?.name
          : birdById(review.targetId)?.name;
      return {
        id: review.id,
        name: { en: review.name, ar: review.name },
        city: { en: review.city || 'Al Ahsa', ar: review.city || 'الأحساء' },
        rating: review.rating,
        text: { en: review.text, ar: review.text },
        item: targetName ?? { en: 'PawNest Showcase', ar: 'متجر PawNest' },
        verified: review.verified,
      };
    });

  const combined = [
    ...approvedVisitor,
    ...seededReviews.map((review) => ({ ...review, verified: true })),
  ].slice(0, 3);

  const allRatings = [
    ...visitorReviews
      .filter((review) => !review.status || review.status === 'approved')
      .map((review) => review.rating),
    ...seededReviews.map((review) => review.rating),
  ];
  const average = allRatings.length
    ? (allRatings.reduce((sum, n) => sum + n, 0) / allRatings.length).toFixed(1)
    : '4.8';

  return (
    <section className="bg-sand py-16 sm:py-20">
      <div className="container-page">
        <SectionHeading
          eyebrow={t('reviews.eyebrow')}
          title={t('reviews.title')}
          subtitle={t('reviews.subtitle')}
        />

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {combined.map((review) => (
            <figure
              key={review.id}
              className="flex flex-col rounded-[22px] border border-hairline bg-ivory p-6 transition duration-500 hover:border-gold/45 hover:shadow-card"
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
        </div>

        <p className="mt-6 text-center text-[10.5px] text-stone">
          {L({
            en: `${allRatings.length} published reviews · average rating ${average} of 5 · `,
            ar: `${allRatings.length} تقييمات منشورة · متوسط التقييم ${average} من 5 · `,
          })}
          <Link to="/shop" className="font-semibold text-emerald underline-offset-4 hover:underline">
            {L({ en: 'Read or leave a product review', ar: 'اقرأ أو أضف تقييمًا' })}
          </Link>
        </p>
      </div>
    </section>
  );
}
