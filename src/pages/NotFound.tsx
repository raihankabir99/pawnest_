import { Link } from 'react-router-dom';
import { useLocale } from '../context/LocaleContext';
import { useDocumentMeta } from '../lib/meta';
import Arrow from '../components/ui/Arrow';

export default function NotFound() {
  const { t } = useLocale();

  useDocumentMeta({
    title: { en: 'Page not found · PawNest' },
    description: { en: 'That page is not part of the PawNest boutique.' },
    path: window.location.pathname,
    noindex: true,
  });

  return (
    <div className="container-page flex min-h-[60vh] flex-col items-center justify-center py-20 text-center">
      <p className="font-editorial text-[64px] leading-none text-gold/60">404</p>
      <h1 className="mt-3 text-[22px] font-bold text-emerald">{t('notFound.title')}</h1>
      <p className="mt-2 max-w-sm text-[12.5px] leading-relaxed text-stone">{t('notFound.body')}</p>
      <Link to="/" className="btn-primary mt-6">
        {t('notFound.cta')}
        <Arrow className="h-4 w-4" />
      </Link>
    </div>
  );
}
