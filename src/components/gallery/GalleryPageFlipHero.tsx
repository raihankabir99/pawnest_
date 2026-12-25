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
  const stackImages = images
    .map((image, imageIndex) => {
      const forward = (imageIndex - index + images.length) % images.length;
      const signedDistance = forward <= images.length / 2 ? forward : forward - images.length;
      return { image, signedDistance };
    })
    .filter(({ signedDistance }) => Math.abs(signedDistance) <= 3)
    .map(({ image, signedDistance }) => {
      const distance = Math.abs(signedDistance);
      const side = signedDistance === 0 ? 0 : signedDistance > 0 ? 1 : -1;
      const x = signedDistance === 0 ? 0 : side * (distance === 1 ? 250 : distance === 2 ? 390 : 500);
      return {
        image,
        distance,
        style: {
          '--stack-x': `${x}px`,
          '--stack-y': `${signedDistance === 0 ? 0 : side > 0 ? -18 * distance : 24 * distance}px`,
          '--stack-z': `${-distance * 130}px`,
          '--stack-scale': `${[1, .78, .6, .46][distance]}`,
          '--stack-opacity': `${[1, .86, .58, .3][distance]}`,
          '--stack-rotate': `${side * [0, 6, 10, 14][distance]}deg`,
          '--stack-blur': `${[0, .5, 1.5, 3][distance]}px`,
        } as CSSProperties,
      };
    });

  return (
    <section className={`gallery-page-flip-hero ${flipping ? 'is-flipping' : ''}`} aria-label="PawNest bird gallery hero">
      <div className="gallery-page-flip-stack" aria-live="polite">
        {stackImages.map(({ image, distance, style }) => (
          <div key={`${image.id}-${distance}`} className="gallery-page-flip-stack-card" style={style}>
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
