import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { useStorefrontConfig } from '../../lib/storefrontConfig';
import type { GalleryHeroImage } from '../../types';

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(query.matches);
    update();
    query.addEventListener?.('change', update);
    return () => query.removeEventListener?.('change', update);
  }, []);
  return reduced;
}

export default function GalleryPageFlipHero() {
  const { L } = useLocale();
  const { galleryHero } = useStorefrontConfig();
  const reducedMotion = useReducedMotion();
  const images = useMemo(
    () => galleryHero.images.filter((item) => item.visible && item.image.trim()).sort((a, b) => a.order - b.order),
    [galleryHero.images],
  );
  const [index, setIndex] = useState(0);
  const [flipping, setFlipping] = useState(false);
  const [paused, setPaused] = useState(!galleryHero.autoplay);

  useEffect(() => {
    setIndex((current) => (images.length ? current % images.length : 0));
  }, [images.length]);

  const move = (direction: 1 | -1) => {
    if (images.length < 2 || flipping) return;
    setFlipping(true);
    window.setTimeout(() => {
      setIndex((current) => (current + direction + images.length) % images.length);
      setFlipping(false);
    }, reducedMotion ? 80 : 620);
  };

  useEffect(() => {
    if (!galleryHero.enabled || !galleryHero.autoplay || paused || reducedMotion || images.length < 2) return;
    const timer = window.setInterval(() => move(1), galleryHero.intervalMs);
    return () => window.clearInterval(timer);
  }, [galleryHero.enabled, galleryHero.autoplay, galleryHero.intervalMs, paused, reducedMotion, images.length, flipping]);

  if (!galleryHero.enabled) return null;
  if (images.length === 0) return null;

  const current = images[index] ?? images[0];
  const next = images[(index + 1) % images.length];

  return (
    <section className="gallery-page-flip-hero" aria-labelledby="gallery-hero-title">
      <div className="gallery-page-flip-copy">
        <p className="eyebrow">{L({ en: 'The PawNest aviary', ar: 'طيور PawNest' })}</p>
        <h1 id="gallery-hero-title" className="mt-2 font-editorial text-[clamp(2.8rem,7vw,5.8rem)] leading-[0.88] text-ivory">
          {L({ en: 'Turn the page. Meet the flock.', ar: 'اقلب الصفحة وتعرّف على الطيور.' })}
        </h1>
        <p className="mt-5 max-w-md text-[12px] leading-relaxed text-ivory/75 sm:text-[13px]">
          {L({
            en: 'A quiet look at the birds that make PawNest feel alive. Tap, swipe, or use the arrows to turn each page.',
            ar: 'نظرة هادئة إلى الطيور التي تمنح PawNest الحياة. اضغط أو اسحب أو استخدم الأسهم لقلب الصفحات.',
          })}
        </p>
        <div className="mt-6 flex items-center gap-3">
          <button type="button" onClick={() => move(-1)} className="gallery-page-flip-control" aria-label={L({ en: 'Previous bird', ar: 'الطائر السابق' })}>
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <button type="button" onClick={() => move(1)} className="gallery-page-flip-control" aria-label={L({ en: 'Next bird', ar: 'الطائر التالي' })}>
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
          {galleryHero.autoplay && (
            <button type="button" onClick={() => setPaused((value) => !value)} className="gallery-page-flip-pause">
              {paused ? <Play className="h-3.5 w-3.5" aria-hidden="true" /> : <Pause className="h-3.5 w-3.5" aria-hidden="true" />}
              {paused ? L({ en: 'Play', ar: 'تشغيل' }) : L({ en: 'Pause', ar: 'إيقاف' })}
            </button>
          )}
        </div>
      </div>

      <div className="gallery-page-flip-stage" aria-live="polite">
        <div className={`gallery-page-flip-card ${flipping ? 'is-flipping' : ''}`}>
          <img src={current.image} alt={L(current.alt)} className="gallery-page-flip-image" />
          <div className="gallery-page-flip-paper" aria-hidden="true">
            <img src={next.image} alt="" className="gallery-page-flip-image" />
          </div>
          <div className="gallery-page-flip-label">
            <span>{L(current.title)}</span>
            <span className="tabular-nums">{String(index + 1).padStart(2, '0')} / {String(images.length).padStart(2, '0')}</span>
          </div>
        </div>
        <span className="gallery-page-flip-shadow" aria-hidden="true" />
      </div>
    </section>
  );
}

export type { GalleryHeroImage };
