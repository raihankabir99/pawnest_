import {
  Children,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { nextAutoplayIndex, shouldAutoplayRun } from '../../lib/carouselConfig.mjs';

export type CarouselLayoutMode =
  | 'category-4'
  | 'carousel-4'
  | 'grid-4-md-3'
  | 'grid-4'
  | 'cabinet-3'
  | 'carousel-3'
  | 'grid-3'
  | 'spotlight-2'
  | 'offers-2-3';

export interface ResponsiveCarouselProps {
  children: ReactNode;
  ariaLabel: string;
  mode: CarouselLayoutMode;
  className?: string;
  trackClassName?: string;
  /** Optional autoplay interval (ms) from CAROUSEL_AUTOPLAY_MS. Null/undefined = manual only. */
  autoplayIntervalMs?: number | null;
  /** Show refined pill indicators when horizontally scrollable and slide count > 1. */
  showDots?: boolean;
  /** Show Previous/Next circular buttons when horizontally scrollable. */
  showArrows?: boolean;
  /** Use light controls for dark emerald sections. */
  tone?: 'light' | 'dark';
  /** Maximum indicators before switching to a subtle counter/omitting excess pills. */
  maxDots?: number;
}

const LAYOUT_TRACK_CLASSES: Record<CarouselLayoutMode, string> = {
  // Category Bento: Desktop 4-col grid, Tablet 2x2 grid, Mobile horizontal swipe (~1.5 cards)
  'category-4':
    'flex gap-3.5 overflow-x-auto snap-x snap-mandatory hide-scrollbar sm:grid sm:grid-cols-2 sm:overflow-visible lg:grid-cols-4',
  // Featured Products: Desktop 4-card carousel, Tablet 2-3 card carousel, Mobile 1 full + 15-20% preview
  'carousel-4':
    'flex gap-3.5 overflow-x-auto snap-x snap-mandatory hide-scrollbar sm:gap-4',
  // Legacy responsive grid-or-carousel helpers
  'grid-4-md-3':
    'flex gap-3.5 overflow-x-auto snap-x snap-mandatory hide-scrollbar sm:grid sm:grid-cols-2 sm:gap-4 sm:overflow-visible md:grid-cols-3 lg:grid-cols-4',
  'grid-4':
    'flex gap-3.5 overflow-x-auto snap-x snap-mandatory hide-scrollbar sm:grid sm:grid-cols-2 sm:gap-4 sm:overflow-visible lg:grid-cols-4',
  // Accessories Cabinet: Desktop 3-col grid/carousel, Tablet 2-col carousel, Mobile 1 full + preview
  'cabinet-3':
    'flex gap-4 overflow-x-auto snap-x snap-mandatory hide-scrollbar lg:grid lg:grid-cols-3 lg:gap-5 lg:overflow-visible',
  // Birds & Habitat Showcases: Desktop 3-card carousel, Tablet 2-card carousel, Mobile 1 full + preview
  'carousel-3':
    'flex gap-3.5 overflow-x-auto snap-x snap-mandatory hide-scrollbar sm:gap-4',
  'grid-3':
    'flex gap-3.5 overflow-x-auto snap-x snap-mandatory hide-scrollbar sm:grid sm:grid-cols-2 sm:gap-4 sm:overflow-visible lg:grid-cols-3',
  // Nutrition Spotlight: Desktop/sm 2 compact cards, Mobile horizontal swipe
  'spotlight-2':
    'flex gap-3.5 overflow-x-auto snap-x snap-mandatory hide-scrollbar sm:grid sm:grid-cols-2 sm:gap-4 sm:overflow-visible',
  // Offers: Desktop 2-3 cards, Mobile horizontal swipe
  'offers-2-3':
    'flex gap-4 overflow-x-auto snap-x snap-mandatory hide-scrollbar md:grid md:overflow-visible',
};

const LAYOUT_ITEM_CLASSES: Record<CarouselLayoutMode, string> = {
  'category-4': 'w-[66%] shrink-0 snap-start sm:w-auto sm:shrink min-w-0',
  // 80-82% shows 1 full card + ~15-20% next-card preview on 360px-430px mobile
  'carousel-4':
    'w-[81%] shrink-0 snap-start sm:w-[calc((100%-1rem)/2)] md:w-[calc((100%-2rem)/3)] lg:w-[calc((100%-3rem)/4)] min-w-0 flex flex-col',
  'grid-4-md-3': 'w-[81%] shrink-0 snap-start sm:w-auto sm:shrink min-w-0 flex flex-col',
  'grid-4': 'w-[81%] shrink-0 snap-start sm:w-auto sm:shrink min-w-0 flex flex-col',
  'cabinet-3': 'w-[82%] shrink-0 snap-start sm:w-[calc((100%-1rem)/2)] lg:w-auto lg:shrink min-w-0 flex flex-col',
  'carousel-3':
    'w-[82%] shrink-0 snap-start sm:w-[calc((100%-1rem)/2)] lg:w-[calc((100%-2rem)/3)] min-w-0 flex flex-col',
  'grid-3': 'w-[82%] shrink-0 snap-start sm:w-auto sm:shrink min-w-0 flex flex-col',
  'spotlight-2': 'w-[79%] shrink-0 snap-start sm:w-auto sm:shrink min-w-0 flex flex-col',
  'offers-2-3': 'w-[82%] shrink-0 snap-start md:w-auto md:shrink min-w-0 flex flex-col',
};

function getTrackStep(track: HTMLDivElement): number {
  const firstChild = track.firstElementChild as HTMLElement | null;
  if (!firstChild) return Math.max(240, track.clientWidth * 0.8);
  const style = window.getComputedStyle(track);
  const gap = Number.parseFloat(style.columnGap || style.gap || '14') || 14;
  return firstChild.getBoundingClientRect().width + gap;
}

export default function ResponsiveCarousel({
  children,
  ariaLabel,
  mode,
  className = '',
  trackClassName = '',
  autoplayIntervalMs = null,
  showDots = true,
  showArrows = true,
  tone = 'light',
  maxDots = 8,
}: ResponsiveCarouselProps) {
  const { L, isRTL } = useLocale();
  const rootRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef<{
    active: boolean;
    startX: number;
    startScrollLeft: number;
    moved: boolean;
  }>({ active: false, startX: 0, startScrollLeft: 0, moved: false });
  // Track programmatic scroll so autoplay itself never triggers sticky `userStopped`.
  const programmaticScrollRef = useRef(false);
  const scrollRafRef = useRef<number | null>(null);

  const items = useMemo(() => Children.toArray(children), [children]);
  const count = items.length;

  const [isScrollable, setIsScrollable] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [pageCount, setPageCount] = useState(1);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);
  // Sticky per-section stop: once the user manually interacts, autoplay stays off for this session.
  const [userStopped, setUserStopped] = useState(false);
  const [isHovering, setIsHovering] = useState(false);
  const [isInView, setIsInView] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const [tabVisible, setTabVisible] = useState(() =>
    typeof document === 'undefined' ? true : document.visibilityState === 'visible',
  );

  const stopAutoplayForSession = useCallback(() => {
    setUserStopped(true);
  }, []);

  const measure = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    const maxScroll = Math.max(0, track.scrollWidth - track.clientWidth);
    const scrollable = maxScroll > 8 && count > 1;
    setIsScrollable(scrollable);
    if (!scrollable) {
      setActiveIndex(0);
      setPageCount(1);
      setCanPrev(false);
      setCanNext(false);
      return;
    }
    const step = Math.max(1, getTrackStep(track));
    const maxIdx = Math.max(1, Math.round(maxScroll / step));
    const offset = Math.abs(track.scrollLeft);
    const idx = Math.min(maxIdx, Math.max(0, Math.round(offset / step)));
    setPageCount(maxIdx + 1);
    setActiveIndex(idx);
    setCanPrev(offset > 8);
    setCanNext(offset < maxScroll - 8);
  }, [count]);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onMotionChange = (event: MediaQueryListEvent) => setReducedMotion(event.matches);
    const onVisibilityChange = () => setTabVisible(document.visibilityState === 'visible');
    setReducedMotion(media.matches);
    media.addEventListener('change', onMotionChange);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      media.removeEventListener('change', onMotionChange);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof IntersectionObserver === 'undefined') {
      setIsInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => setIsInView(Boolean(entry?.isIntersecting && entry.intersectionRatio >= 0.3)),
      { threshold: [0, 0.3, 0.6] },
    );
    observer.observe(root);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    measure();
    const track = trackRef.current;
    if (!track) return;
    const scheduleMeasure = () => {
      if (scrollRafRef.current !== null) return;
      scrollRafRef.current = window.requestAnimationFrame(() => {
        scrollRafRef.current = null;
        measure();
      });
    };
    const onScroll = () => {
      scheduleMeasure();
      if (!programmaticScrollRef.current && dragStateRef.current.moved) {
        stopAutoplayForSession();
      }
    };
    track.addEventListener('scroll', onScroll, { passive: true });
    let resizeObserver: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(scheduleMeasure);
      resizeObserver.observe(track);
    }
    window.addEventListener('resize', scheduleMeasure, { passive: true });
    return () => {
      if (scrollRafRef.current !== null) {
        window.cancelAnimationFrame(scrollRafRef.current);
        scrollRafRef.current = null;
      }
      track.removeEventListener('scroll', onScroll);
      resizeObserver?.disconnect();
      window.removeEventListener('resize', scheduleMeasure);
    };
  }, [measure, stopAutoplayForSession]);

  const scrollToPosition = useCallback(
    (index: number, isAutoplay = false) => {
      const track = trackRef.current;
      if (!track || count === 0) return;
      if (!isAutoplay) stopAutoplayForSession();
      const maxScroll = Math.max(0, track.scrollWidth - track.clientWidth);
      const step = Math.max(1, getTrackStep(track));
      const maxIdx = Math.max(0, Math.round(maxScroll / step));
      const clampedIndex = Math.min(maxIdx, Math.max(0, index));
      const distance = Math.min(maxScroll, clampedIndex * step);
      programmaticScrollRef.current = true;
      track.scrollTo({
        left: isRTL ? -distance : distance,
        behavior: reducedMotion ? 'auto' : 'smooth',
      });
      window.setTimeout(() => {
        programmaticScrollRef.current = false;
      }, 450);
    },
    [count, isRTL, reducedMotion, stopAutoplayForSession],
  );

  const stepManual = useCallback(
    (delta: number) => {
      stopAutoplayForSession();
      const track = trackRef.current;
      if (!track) return;
      const step = getTrackStep(track);
      programmaticScrollRef.current = true;
      track.scrollBy({
        left: (isRTL ? -1 : 1) * delta * step,
        behavior: reducedMotion ? 'auto' : 'smooth',
      });
      window.setTimeout(() => {
        programmaticScrollRef.current = false;
      }, 450);
    },
    [isRTL, reducedMotion, stopAutoplayForSession],
  );

  const activeAutoplay = shouldAutoplayRun({
    autoplayMs: autoplayIntervalMs,
    count,
    isScrollable,
    userStopped,
    reducedMotion,
    inView: isInView,
    tabVisible,
    isHovering: isHovering || isDragging,
  });

  useEffect(() => {
    if (!activeAutoplay || !autoplayIntervalMs) return;
    const timer = window.setInterval(() => {
      const maxIdx = Math.max(0, pageCount - 1);
      const next = nextAutoplayIndex(activeIndex, maxIdx);
      scrollToPosition(next, true);
    }, autoplayIntervalMs);
    return () => window.clearInterval(timer);
  }, [activeAutoplay, autoplayIntervalMs, activeIndex, pageCount, scrollToPosition]);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!isScrollable) return;
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      stepManual(isRTL ? -1 : 1);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      stepManual(isRTL ? 1 : -1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      scrollToPosition(0, false);
    } else if (event.key === 'End') {
      event.preventDefault();
      scrollToPosition(Math.max(0, pageCount - 1), false);
    }
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!isScrollable || event.pointerType !== 'mouse' || event.button !== 0) return;
    const track = trackRef.current;
    if (!track) return;
    dragStateRef.current = {
      active: true,
      startX: event.clientX,
      startScrollLeft: track.scrollLeft,
      moved: false,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current.active) return;
    const track = trackRef.current;
    if (!track) return;
    const deltaX = event.clientX - dragStateRef.current.startX;
    if (Math.abs(deltaX) > 6) {
      dragStateRef.current.moved = true;
      stopAutoplayForSession();
    }
    track.scrollLeft = dragStateRef.current.startScrollLeft - deltaX;
  };

  const endDrag = () => {
    if (!dragStateRef.current.active) return;
    dragStateRef.current.active = false;
    setIsDragging(false);
    window.setTimeout(() => {
      dragStateRef.current.moved = false;
    }, 0);
  };

  const dark = tone === 'dark';
  const arrowBase =
    'inline-flex h-9 w-9 items-center justify-center rounded-full border shadow-sm backdrop-blur-sm transition duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold disabled:pointer-events-none disabled:opacity-35';
  const arrowTheme = dark
    ? 'border-ivory/25 bg-emerald-deep/90 text-ivory hover:border-gold hover:bg-gold hover:text-emerald-deep'
    : 'border-hairline bg-white/95 text-emerald hover:border-emerald hover:bg-emerald hover:text-ivory';

  const offerGridClass =
    mode === 'offers-2-3'
      ? count === 2
        ? 'md:grid-cols-2'
        : count >= 3
          ? 'md:grid-cols-2 lg:grid-cols-3'
          : 'md:grid-cols-1'
      : '';

  const showControls = isScrollable && count > 1 && showArrows;
  const shouldRenderDots = showDots && isScrollable && pageCount > 1 && pageCount <= maxDots;

  return (
    <div
      ref={rootRef}
      className={`group/carousel relative min-w-0 max-w-full ${className}`}
      role={isScrollable ? 'region' : undefined}
      aria-roledescription={isScrollable ? 'carousel' : undefined}
      aria-label={isScrollable ? ariaLabel : undefined}
      onMouseEnter={() => setIsHovering(true)}
      onMouseLeave={() => {
        setIsHovering(false);
        endDrag();
      }}
      onFocus={() => setIsHovering(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setIsHovering(false);
        }
      }}
      onTouchStart={() => stopAutoplayForSession()}
      onKeyDown={handleKeyDown}
    >
      {/* Track container with subtle vertical padding so shadows/focus rings never clip */}
      <div className="relative min-w-0">
        {/* Desktop vertically centered edge arrows — never cover card text/prices */}
        {showControls && (
          <>
            <button
              type="button"
              onClick={() => stepManual(-1)}
              disabled={!canPrev}
              aria-label={L({ en: 'Previous slide', ar: 'الشريحة السابقة' })}
              className={`hidden lg:inline-flex absolute -start-4 top-1/2 z-20 -translate-y-1/2 ${arrowBase} ${arrowTheme}`}
            >
              {isRTL ? (
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={() => stepManual(1)}
              disabled={!canNext}
              aria-label={L({ en: 'Next slide', ar: 'الشريحة التالية' })}
              className={`hidden lg:inline-flex absolute -end-4 top-1/2 z-20 -translate-y-1/2 ${arrowBase} ${arrowTheme}`}
            >
              {isRTL ? (
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </>
        )}

        <div
          ref={trackRef}
          tabIndex={isScrollable ? 0 : undefined}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onClickCapture={(event) => {
            if (dragStateRef.current.moved) {
              event.preventDefault();
              event.stopPropagation();
            }
          }}
          style={{ touchAction: isScrollable ? 'pan-x pan-y' : undefined }}
          className={`-my-1 py-1 ${LAYOUT_TRACK_CLASSES[mode]} ${offerGridClass} ${
            isScrollable ? (isDragging ? 'cursor-grabbing select-none' : 'cursor-grab') : ''
          } rounded-[24px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 ${trackClassName}`}
        >
          {items.map((child, index) => (
            <div key={index} className={LAYOUT_ITEM_CLASSES[mode]}>
              {child}
            </div>
          ))}
        </div>
      </div>

      {/* Compact refined indicators + mobile/tablet arrow row (NO pause/play button) */}
      {(shouldRenderDots || showControls) && (
        <div
          className={`mt-4 flex items-center gap-3 ${
            shouldRenderDots ? 'justify-between lg:justify-center' : 'justify-end lg:hidden'
          }`}
        >
          {shouldRenderDots && (
            <div
              className="flex items-center gap-1.5"
              role="group"
              aria-label={L({ en: 'Slide pagination', ar: 'التنقل بين الشرائح' })}
            >
              {Array.from({ length: pageCount }).map((_, index) => {
                const active = index === activeIndex;
                return (
                  <button
                    key={index}
                    type="button"
                    aria-label={L({ en: `Go to slide ${index + 1}`, ar: `الانتقال إلى الشريحة ${index + 1}` })}
                    aria-current={active ? 'true' : undefined}
                    onClick={() => scrollToPosition(index, false)}
                    className={`h-1.5 rounded-full transition-[width,background-color,opacity] duration-200 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold ${
                      active
                        ? dark
                          ? 'w-6 bg-gold'
                          : 'w-6 bg-emerald'
                        : dark
                          ? 'w-1.5 bg-ivory/30 hover:bg-ivory/55'
                          : 'w-1.5 bg-emerald/20 hover:bg-emerald/45'
                    }`}
                  />
                );
              })}
            </div>
          )}

          {showControls && (
            <div className="flex items-center gap-2 lg:hidden">
              <button
                type="button"
                onClick={() => stepManual(-1)}
                disabled={!canPrev}
                aria-label={L({ en: 'Previous slide', ar: 'الشريحة السابقة' })}
                className={`${arrowBase} ${arrowTheme}`}
              >
                {isRTL ? (
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={() => stepManual(1)}
                disabled={!canNext}
                aria-label={L({ en: 'Next slide', ar: 'الشريحة التالية' })}
                className={`${arrowBase} ${arrowTheme}`}
              >
                {isRTL ? (
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
