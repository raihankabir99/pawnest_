import { useEffect, useMemo, useState, type CSSProperties } from 'react';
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
  const tunnelImages = images
    .map((image, imageIndex) => ({ image, depth: (imageIndex - index + images.length) % images.length }))
    .filter(({ depth }) => depth > 0 && depth <= 6)
    .map(({ image, depth }) => {
      const side = depth % 2 === 0 ? 1 : -1;
      return {
        image,
        depth,
        style: {
          '--tunnel-x': `${side * (190 + depth * 34)}px`,
          '--tunnel-y': `${(depth % 3 - 1) * 34}px`,
          '--tunnel-z': `${-depth * 105}px`,
          '--tunnel-scale': `${Math.max(0.48, 1 - depth * 0.085)}`,
          '--tunnel-opacity': `${Math.max(0.16, 0.7 - depth * 0.085)}`,
          '--tunnel-rotate': `${side * (depth % 3 === 0 ? 5 : 9)}deg`,
        } as CSSProperties,
      };
    });

  return (
    <section className={`gallery-page-flip-hero ${flipping ? 'is-flipping' : ''}`} aria-label="PawNest bird gallery hero">
      <div className="gallery-page-flip-tunnel" aria-hidden="true">
        {tunnelImages.map(({ image, depth, style }) => (
          <div key={`${image.id}-${depth}`} className="gallery-page-flip-tunnel-card" style={style}>
            <img src={image.image} alt="" />
          </div>
        ))}
      </div>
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
