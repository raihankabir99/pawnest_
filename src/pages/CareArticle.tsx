import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Check, Clock } from 'lucide-react';
import { useLocale } from '../context/LocaleContext';
import { articles } from '../data/articles';
import { useCmsArticles } from '../lib/contentCms';
import { isArticleLive } from '../lib/contentRules.mjs';
import { birdById } from '../data/birds';
import { productById } from '../data/products';
import { formatSAR } from '../lib/format';
import { breadcrumbJsonLd, useDocumentMeta } from '../lib/meta';
import BirdCard from '../components/ui/BirdCard';
import ProductCard from '../components/ui/ProductCard';
import Arrow from '../components/ui/Arrow';

export default function CareArticle() {
  const { slug = '' } = useParams();
  const { t, L, lang } = useLocale();
  const cms = useCmsArticles();
  const cmsSlugs = new Set(cms.map((item) => item.slug));
  const liveArticles = [
    ...cms.filter((item) => isArticleLive(item)),
    ...articles.filter((item) => !cmsSlugs.has(item.slug)),
  ];
  const article = liveArticles.find((item) => item.slug === slug || item.id === slug);

  const relatedBirds = (article?.relatedBirdIds ?? [])
    .map((id) => birdById(id))
    .filter((bird): bird is NonNullable<typeof bird> => Boolean(bird));
  const relatedProducts = (article?.relatedProductIds ?? [])
    .map((id) => productById(id))
    .filter((product): product is NonNullable<typeof product> => Boolean(product));
  const sortedArticles = [...liveArticles].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  const more = article ? sortedArticles.filter((item) => item.id !== article.id).slice(0, 3) : [];

  const sectionArticles = article ? sortedArticles.filter((item) => item.category.en === article.category.en && item.id !== article.id) : [];
  const sameSectionCount = sectionArticles.length;
  const maxFirstSectionGuides = 5;
  const featuredSectionCount = Math.min(sameSectionCount, maxFirstSectionGuides);

  useDocumentMeta({
    title: article ? `${L(article.title)}${t('meta.journalSuffix')}` : t('meta.journalFallback'),
    description: article ? L(article.excerpt) : t('meta.journalFallbackDesc'),
    path: `/journal/${slug}`,
    type: 'article',
    image: article?.hero,
    noindex: !article,
    jsonLd: article
      ? [
          {
            '@context': 'https://schema.org',
            '@type': 'Article',
            headline: L(article.title),
            description: L(article.excerpt),
            datePublished: article.publishedAt,
            articleSection: L(article.category),
            image: `${window.location.origin}${article.hero}`,
          },
          breadcrumbJsonLd([
            { name: 'Home', path: '/' },
            { name: 'Care Journal', path: '/journal' },
            { name: L(article.title), path: `/journal/${slug}` },
          ]),
        ]
      : undefined,
  });

  if (!article) {
    return (
      <div className="container-page py-24 text-center">
        <h1 className="text-[22px] font-bold text-emerald">{t('notFound.title')}</h1>
        <p className="mt-2 text-[13px] text-stone">{t('notFound.body')}</p>
        <Link to="/journal" className="btn-primary mt-5">
          {t('journal.all')}
        </Link>
      </div>
    );
  }

  return (
    <article className="pb-16">
      <header className="border-b border-hairline bg-sand/60">
        <div className="container-page py-9 sm:py-12">
          <nav aria-label="Breadcrumb" className="mb-4 flex flex-wrap items-center gap-1.5 text-[11px] text-stone">
            <Link to="/" className="transition hover:text-emerald">{t('common.home')}</Link>
            <span aria-hidden="true">/</span>
            <Link to="/journal" className="transition hover:text-emerald">{t('journal.eyebrow')}</Link>
            <span aria-hidden="true">/</span>
            <span className="text-ink/70">{L(article.category)}</span>
          </nav>

          <div className="grid gap-7 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
            <div>
              <p className="eyebrow">{L(article.category)}</p>
              <h1 className="mt-2 text-[28px] font-bold leading-tight text-emerald sm:text-[38px]">
                {L(article.title)}
              </h1>
              <p className="mt-3 max-w-xl text-[13px] leading-relaxed text-stone">{L(article.excerpt)}</p>
              <p className="mt-4 flex flex-wrap items-center gap-3 text-[10.5px] text-stone">
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  {t('journal.readTime', { minutes: article.readMinutes })}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {t('journal.published')} {new Date(article.publishedAt).toLocaleDateString('en-GB', {
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                  })}
                </span>
              </p>
            </div>
            <img
              src={article.hero}
              alt={L(article.title)}
              width={900}
              height={600}
              loading="eager"
              decoding="async"
              {...({ fetchpriority: 'high' } as Record<string, string>)}
              className="aspect-[16/10] w-full rounded-[26px] border border-hairline object-cover"
            />
          </div>
        </div>
      </header>

      <div className="container-page grid gap-10 py-10 lg:grid-cols-[0.72fr_0.28fr]">
        <div className="max-w-2xl">
          {article.sections.map((section, index) => (
            <section key={section.heading.en} className="mt-7 first:mt-0">
              <h2 className="flex items-baseline gap-2 text-[18px] font-bold text-emerald sm:text-[21px]">
                <span className="text-[11px] font-semibold tabular-nums text-gold">
                  {String(index + 1).padStart(2, '0')}
                </span>
                {L(section.heading)}
              </h2>
              <p className="mt-2 text-[13px] leading-[2] text-ink/80">{L(section.body)}</p>
            </section>
          ))}

          <div className="mt-9 rounded-[22px] border border-gold/35 bg-sand p-5">
            <h2 className="text-[13px] font-bold uppercase tracking-[0.14em] text-gold-ink">{t('journal.takeaways')}</h2>
            <ul className="mt-3 space-y-2">
              {article.takeaways.map((takeaway) => (
                <li key={takeaway.en} className="flex items-start gap-2 text-[12.5px] leading-relaxed text-ink/80">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald" aria-hidden="true" />
                  {L(takeaway)}
                </li>
              ))}
            </ul>
          </div>
        </div>

        <aside className="lg:sticky lg:top-24 lg:self-start">
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-stone">{t('journal.relatedProducts')}</p>
          <ul className="mt-3 space-y-2.5"          >
            {relatedProducts.map((product) => (
              <li key={product.id}>
                <Link
                  to={`/product/${product.id}`}
                  className="flex items-center gap-3 rounded-xl border border-hairline bg-white p-2.5 transition hover:border-gold/45"
                >
                  <img
                    src={product.images[0]}
                    alt={L(product.name)}
                    width={64}
                    height={64}
                    loading="lazy"
                    className="h-14 w-14 rounded-lg object-cover"
                  />
                  <span className="min-w-0">
                    <span className="line-clamp-2 text-[11.5px] font-semibold leading-snug text-ink">{L(product.name)}</span>
                    <span className="mt-0.5 block text-[10.5px] tabular-nums text-stone">{formatSAR(product.price)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {sameSectionCount > 0 && (
            <p className="mt-3 text-[10.5px] text-stone">{featuredSectionCount} of {sameSectionCount} guide{sameSectionCount===1?'':(sameSectionCount===2?'s':'s')} in the same category are featured here.</p>
          )}

          <Link
            to="/journal"
            className="mt-6 inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald"
          >
            <ArrowLeft className="h-3.5 w-3.5 rtl:hidden" aria-hidden="true" />
            <Arrow className="h-3.5 w-3.5" />
            {t('journal.back')}
          </Link>
        </aside>
      </div>

      {relatedBirds.length > 0 && (
        <section className="container-page border-t border-hairline pt-10">
          <h2 className="text-[19px] font-bold text-emerald sm:text-[22px]">{t('journal.relatedBirds')}</h2>
          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {relatedBirds.map((bird) => (
              <BirdCard key={bird.id} bird={bird} />
            ))}
          </div>
        </section>
      )}

      <section className="container-page mt-12 border-t border-hairline pt-10">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-[19px] font-bold text-emerald sm:text-[22px]">{t('journal.all')}</h2>
          <Link to="/journal" className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-emerald">
            {t('common.learnMore')}
            <Arrow className="h-3.5 w-3.5" />
          </Link>
        </div>
        <div className="mt-5 grid gap-3.5 sm:grid-cols-3">
          {more.map((item) => (
            <Link
              key={item.id}
              to={`/journal/${item.slug}`}
              className="rounded-2xl border border-hairline bg-white p-4 transition hover:border-gold/45"
            >
              <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-gold-ink">{L(item.category)}</p>
              <p className="mt-1 text-[13px] font-bold leading-snug text-ink">{L(item.title)}</p>
              <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-stone">{L(item.excerpt)}</p>
            </Link>
          ))}
        </div>
      </section>
    </article>
  );
}
