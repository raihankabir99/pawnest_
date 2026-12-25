import { useEffect, useMemo, useState } from 'react';
import { useStorefrontConfig } from '../../lib/storefrontConfig';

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
  const { galleryHero } = useStorefrontConfig();
  const reducedMotion = useReducedMotion();
  const images = useMemo(
    () => galleryHero.images.filter((item) => item.visible && item.image.trim()).sort((a, b) => a.order - b.order),
    [galleryHero.images],
  );
  const [index, setIndex] = useState(0);
  const [flipping, setFlipping] = useState(false);

  useEffect(() => {
    setIndex((current) => (images.length ? current % images.length : 0));
  }, [images.length]);

  useEffect(() => {
    if (!galleryHero.enabled || !galleryHero.autoplay || reducedMotion || images.length < 2) return;
    const timer = window.setInterval(() => {
      if (flipping) return;
      setFlipping(true);
      window.setTimeout(() => {
        setIndex((current) => (current + 1) % images.length);
        setFlipping(false);
      }, 700);
    }, galleryHero.intervalMs);
    return () => window.clearInterval(timer);
  }, [galleryHero.enabled, galleryHero.autoplay, galleryHero.intervalMs, reducedMotion, images.length, flipping]);

  if (!galleryHero.enabled || images.length === 0) return null;

  const current = images[index] ?? images[0];
  const next = images[(index + 1) % images.length];
  const previous = images[(index - 1 + images.length) % images.length];

  return (
    <section className={`gallery-page-flip-hero ${flipping ? 'is-flipping' : ''}`} aria-label="PawNest bird gallery hero">
      <div className="gallery-page-flip-orbit gallery-page-flip-orbit-left" aria-hidden="true">
        <img src={previous.image} alt="" />
      </div>
      <div className="gallery-page-flip-orbit gallery-page-flip-orbit-right" aria-hidden="true">
        <img src={next.image} alt="" />
      </div>
      <div className="gallery-page-flip-stage" aria-live="polite">
        <div className={`gallery-page-flip-card ${flipping ? 'is-flipping' : ''}`}>
          <img src={current.image} alt={current.alt.en} className="gallery-page-flip-image" />
          <div className="gallery-page-flip-paper" aria-hidden="true">
            <img src={next.image} alt="" className="gallery-page-flip-image" />
          </div>
          <span className="gallery-page-flip-gloss" aria-hidden="true" />
        </div>
        <span className="gallery-page-flip-shadow" aria-hidden="true" />
      </div>
      <div className="gallery-page-flip-progress" aria-hidden="true">
        {images.map((item, itemIndex) => (
          <span key={item.id} className={itemIndex === index ? 'is-active' : undefined} />
        ))}
      </div>
    </section>
  );
}
