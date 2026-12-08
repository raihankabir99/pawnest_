import { Link } from 'react-router-dom';
import { ArrowUpRight, Clock, Leaf } from 'lucide-react';
import { useLocale } from '../context/LocaleContext';
import { articles } from '../data/articles';
import { useDocumentMeta } from '../lib/meta';
import PageHero from '../components/ui/PageHero';

export default function CareJournal() {
  const { t, L, lang } = useLocale();

  const sortedArticles = [...articles].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));

  useDocumentMeta({
    title: {
      en: 'Care Journal · PawNest',
    },
    description: {
      en: `${sortedArticles.length} bilingual care guides: ${sortedArticles.map((article) => article.title.en.toLowerCase()).join(', ')}.`,
    },
    path: '/journal',
    type: 'website',
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'Blog',
      name: 'Care Journal',
      blogPost: sortedArticles.map((article) => ({
        '@type': 'BlogPosting',
        headline: L(article.title),
        datePublished: article.publishedAt,
      })),
    },
  });

  return (
    <>
      <PageHero eyebrow={t('journal.eyebrow')} title={t('journal.title')} subtitle={t('journal.subtitle')} />

      <div className="container-page py-8 sm:py-10">
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {sortedArticles.map((article) => (
            <article
              key={article.id}
              className="group flex flex-col overflow-hidden rounded-[24px] border border-hairline bg-white transition duration-500 hover:-translate-y-1 hover:border-gold/45 hover:shadow-card"
            >
              <Link to={`/journal/${article.slug}`} className="relative block aspect-[16/10] overflow-hidden bg-sand">
                <img
                  src={article.hero}
                  alt={L(article.title)}
                  loading="lazy"
                  decoding="async"
                  width={800}
                  height={500}
                  className="h-full w-full object-cover transition-transform duration-[900ms] group-hover:scale-[1.04]"
                />
                <span className="absolute start-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-emerald-deep/90 px-2.5 py-1 text-[9.5px] font-semibold text-gold-soft backdrop-blur">
                  <Leaf className="h-3 w-3" aria-hidden="true" />
                  {L(article.category)}
                </span>
              </Link>

              <div className="flex flex-1 flex-col p-5">
                <p className="flex items-center gap-1.5 text-[10px] text-stone">
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  {t('journal.readTime', { minutes: article.readMinutes })}
                </p>
                <h2 className="mt-1.5 text-[16px] font-bold leading-snug text-ink">
                  <Link to={`/journal/${article.slug}`} className="transition hover:text-emerald">
                    {L(article.title)}
                  </Link>
                </h2>
                <p className="mt-1.5 line-clamp-3 text-[11.5px] leading-relaxed text-stone">{L(article.excerpt)}</p>
                <Link
                  to={`/journal/${article.slug}`}
                  className="mt-4 inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald"
                >
                  {t('journal.read')}
                  <ArrowUpRight className="h-3.5 w-3.5 rtl:-scale-x-100" aria-hidden="true" />
                </Link>
              </div>
            </article>
          ))}
        </div>

        <div className="mt-10 flex flex-col gap-3 rounded-2xl border border-hairline bg-white px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-[13px] font-bold text-ink">
              {L({
                en: 'Looking for an in-person veterinary checkup?',
                ar: 'هل تبحث عن فحص بيطري حضوري؟',
              })}
            </p>
            <p className="mt-0.5 text-[11.5px] text-stone">
              {L({
                en: 'Open our Veterinary Clinics Directory to see verified clinics, addresses, and directions.',
                ar: 'اطّلع على دليل العيادات البيطرية للوصول إلى العيادات الموثّقة وعناوينها.',
              })}
            </p>
          </div>
          <Link to="/clinics" className="btn-outline shrink-0">
            {t('nav.clinics')}
          </Link>
        </div>
      </div>
    </>
  );
}
