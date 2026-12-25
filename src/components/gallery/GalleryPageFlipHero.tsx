import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { ImageOff } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { useStorefrontConfig } from '../../lib/storefrontConfig';
import ResponsiveImage from '../ui/ResponsiveImage';
import GalleryBotanicalAccents from './GalleryBotanicalAccents';

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(query.matches);
    update();
    query.addEventListener?.('change', update);
    return () => query.removeEventListener?.('change', update);
  }, []);
  return reduced;
}

function useFinePointer(): boolean {
  const [fine, setFine] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia('(hover: hover) and (pointer: fine)');
    const update = () => setFine(query.matches);
    update();
    query.addEventListener?.('change', update);
    return () => query.removeEventListener?.('change', update);
  }, []);
  return fine;
}

/**
 * Shortest circular signed offset from `activeIndex` to `itemIndex`.
 * Ensures cards travel the short way around the arc when wrapping.
 */
function signedArcDistance(itemIndex: number, activeIndex: number, total: number): number {
  if (total <= 1) return 0;
  const forward = (itemIndex - activeIndex + total) % total;
  return forward <= total / 2 ? forward : forward - total;
}

const MAX_ARC_DEPTH = 3;
const SWIPE_THRESHOLD_PX = 42;
const DRAG_LOCK_PX = 10;

export default function GalleryPageFlipHero() {
  const { galleryHero } = useStorefrontConfig();
  const { lang, L } = useLocale();
  const isRtl = lang === 'ar';
  const dirSign = isRtl ? -1 : 1;

  const reducedMotion = useReducedMotion();
  const finePointer = useFinePointer();

  const images = useMemo(
    () =>
      galleryHero.images
        .filter((item) => item.visible && item.image.trim().length > 0)
        .sort((a, b) => a.order - b.order),
    [galleryHero.images],
  );

  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [dragOffset, setDragOffset] = useState(0);
  const [failedIds, setFailedIds] = useState<Set<string>>(() => new Set());

  const stageRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    axis: 'none' | 'x' | 'y';
    deltaX: number;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);

  const total = images.length;

  useEffect(() => {
    setIndex((current) => (total > 0 ? current % total : 0));
  }, [total]);

  const goTo = useCallback(
    (nextIndex: number) => {
      if (total <= 1) return;
      setIndex(((nextIndex % total) + total) % total);
    },
    [total],
  );

  const goNext = useCallback(() => {
    if (total <= 1) return;
    setIndex((current) => (current + 1) % total);
  }, [total]);

  const goPrev = useCallback(() => {
    if (total <= 1) return;
    setIndex((current) => (current - 1 + total) % total);
  }, [total]);

  // Autoplay pauses cleanly on hover, focus, active drag, hidden tab, or reduced motion.
  useEffect(() => {
    if (!galleryHero.enabled || !galleryHero.autoplay || reducedMotion || paused || dragging || total < 2) {
      return undefined;
    }

    let intervalId = 0;

    const start = () => {
      if (intervalId || document.hidden) return;
      intervalId = window.setInterval(() => {
        if (!document.hidden) {
          setIndex((current) => (current + 1) % total);
        }
      }, galleryHero.intervalMs);
    };

    const stop = () => {
      if (intervalId) {
        window.clearInterval(intervalId);
        intervalId = 0;
      }
    };

    const onVisibility = () => {
      if (document.hidden) stop();
      else start();
    };

    start();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [galleryHero.enabled, galleryHero.autoplay, galleryHero.intervalMs, reducedMotion, paused, dragging, total]);

  const resetParallax = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return;
    stage.style.setProperty('--parallax-x', '0');
    stage.style.setProperty('--parallax-y', '0');
  }, []);

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const drag = dragRef.current;
      if (drag && drag.pointerId === event.pointerId) {
        const dx = event.clientX - drag.startX;
        const dy = event.clientY - drag.startY;
        if (drag.axis === 'none') {
          if (Math.abs(dx) < DRAG_LOCK_PX && Math.abs(dy) < DRAG_LOCK_PX) return;
          // Lock to vertical scrolling immediately if the gesture is mostly vertical.
          if (Math.abs(dy) >= Math.abs(dx)) {
            drag.axis = 'y';
            dragRef.current = null;
            setDragging(false);
            setDragOffset(0);
            return;
          }
          drag.axis = 'x';
          drag.moved = true;
          setDragging(true);
          try {
            event.currentTarget.setPointerCapture(event.pointerId);
          } catch {
            // Pointer capture can throw on synthetic events; drag still works safely.
          }
        }
        if (drag.axis === 'x') {
          drag.deltaX = dx;
          // Gentle resistance past the swipe threshold for tactile feel.
          const clamped = Math.max(-180, Math.min(180, dx));
          setDragOffset(clamped);
        }
        return;
      }

      if (!finePointer || reducedMotion || event.pointerType !== 'mouse') return;
      const stage = stageRef.current;
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
      const ny = ((event.clientY - rect.top) / rect.height - 0.5) * 2;
      stage.style.setProperty('--parallax-x', nx.toFixed(3));
      stage.style.setProperty('--parallax-y', ny.toFixed(3));
    },
    [finePointer, reducedMotion],
  );

  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (total < 2) return;
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      suppressClickRef.current = false;
      dragRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        axis: 'none',
        deltaX: 0,
        moved: false,
      };
    },
    [total],
  );

  const finishDrag = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>, cancelled = false) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      dragRef.current = null;

      try {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
      } catch {
        // Ignore if capture was already released.
      }

      const { deltaX, axis, moved } = drag;
      setDragging(false);
      setDragOffset(0);

      if (cancelled || axis !== 'x') return;
      if (moved) {
        suppressClickRef.current = true;
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 60);
      }

      if (Math.abs(deltaX) >= SWIPE_THRESHOLD_PX) {
        // Swipe left advances in LTR; in RTL, swipe right advances naturally.
        const visualNext = deltaX < 0;
        if (isRtl ? !visualNext : visualNext) goNext();
        else goPrev();
      }
    },
    [goNext, goPrev, isRtl],
  );

  const handleKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLElement>) => {
      if (total < 2) return;
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        if (isRtl) goPrev();
        else goNext();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        if (isRtl) goNext();
        else goPrev();
      }
    },
    [goNext, goPrev, isRtl, total],
  );

  const markFailed = useCallback((id: string) => {
    setFailedIds((current) => {
      if (current.has(id)) return current;
      const next = new Set(current);
      next.add(id);
      return next;
    });
  }, []);

  if (!galleryHero.enabled || total === 0) return null;

  const sectionLabel = L({ en: 'PawNest bird gallery showcase', ar: 'عرض مجموعة طيور PawNest' });

  return (
    <section
      className="gallery-page-flip-hero"
      aria-label={sectionLabel}
      aria-roledescription="carousel"
      dir={isRtl ? 'rtl' : 'ltr'}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => {
        setPaused(false);
        resetParallax();
      }}
      onFocus={() => setPaused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setPaused(false);
        }
      }}
    >
      <GalleryBotanicalAccents variant="hero" />
      <div
        ref={stageRef}
        className={`gallery-page-flip-stage ${dragging ? 'is-dragging' : ''}`}
        style={{ '--drag-x': `${dragOffset}px` } as CSSProperties}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(event) => finishDrag(event, false)}
        onPointerCancel={(event) => finishDrag(event, true)}
      >
        {images.map((item, itemIndex) => {
          const signed = signedArcDistance(itemIndex, index, total);
          const absDist = Math.abs(signed);
          const side = signed === 0 ? 0 : signed > 0 ? 1 : -1;
          const isActive = signed === 0;
          const isVisible = absDist <= MAX_ARC_DEPTH;
          const depth = Math.min(absDist, MAX_ARC_DEPTH);

          // Mirror horizontal fan and perspective yaw automatically in RTL.
          const visualSide = side * dirSign;
          const scale = [1, 0.78, 0.62, 0.49][depth];
          const opacity = isVisible ? [1, 0.88, 0.64, 0.36][depth] : 0;
          const blurPx = isActive ? 0 : [0, 0.6, 1.4, 2.4][depth];
          const rotateY = visualSide * [0, -14, -20, -24][depth];
          const rotateZ = visualSide * [0, 2.4, 4.2, 5.8][depth];
          const yOffset = isActive ? 0 : [-12, -32, -54][depth - 1];
          const zOffset = -depth * 115;

          const cardStyle: CSSProperties = {
            '--arc-side': String(visualSide),
            '--arc-depth': String(depth),
            '--arc-scale': String(scale),
            '--arc-opacity': String(opacity),
            '--arc-blur': `${blurPx}px`,
            '--arc-y': `${yOffset}px`,
            '--arc-z': `${zOffset}px`,
            '--arc-rot-y': `${rotateY}deg`,
            '--arc-rot-z': `${rotateZ}deg`,
            zIndex: 20 - depth * 3,
          } as CSSProperties;

          const itemTitle = L(item.title);
          const itemAlt = L(item.alt) || itemTitle || L({ en: 'PawNest bird portrait', ar: 'صورة طائر من PawNest' });
          const hasFailed = failedIds.has(item.id);
          const isDarkBackplate = item.image.includes('hero-macaw');

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                if (suppressClickRef.current) return;
                if (!isActive) goTo(itemIndex);
              }}
              aria-current={isActive ? 'true' : undefined}
              aria-label={isActive ? itemAlt : `${itemTitle || itemAlt}`}
              tabIndex={isActive || !isVisible ? -1 : 0}
              className={`gallery-page-flip-card ${isActive ? 'is-active' : 'is-flanking'} ${
                !isVisible ? 'is-hidden' : ''
              } ${absDist === 1 ? 'is-adjacent' : ''} ${depth >= 2 ? 'is-far' : ''}`}
              style={cardStyle}
            >
              <span className="gallery-page-flip-frame">
                {hasFailed ? (
                  <span className="gallery-page-flip-fallback">
                    <ImageOff className="h-6 w-6 text-gold-ink/70" aria-hidden="true" />
                  </span>
                ) : (
                  <ResponsiveImage
                    src={item.image}
                    alt={isActive ? itemAlt : ''}
                    ariaHidden={!isActive}
                    priority={isActive}
                    sizes="(min-width: 1440px) 356px, (min-width: 1024px) 332px, (min-width: 768px) 288px, 68vw"
                    className={`gallery-page-flip-img ${isDarkBackplate ? 'object-[50%_20%]' : 'object-[50%_22%]'}`}
                    onError={() => markFailed(item.id)}
                  />
                )}

                {isActive && itemTitle && (
                  <span className="gallery-page-flip-caption">
                    <span className="gallery-page-flip-caption-eyebrow">
                      {L({ en: 'PawNest Collection', ar: 'مجموعة PawNest' })}
                    </span>
                    <span className="gallery-page-flip-caption-title">{itemTitle}</span>
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>

    </section>
  );
}
