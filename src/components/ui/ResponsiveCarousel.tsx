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
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';

export type CarouselLayoutMode =
  | 'category-4'
  | 'grid-4-md-3'
  | 'grid-4'
  | 'cabinet-3'
  | 'grid-3'
  | 'spotlight-2'
  | 'offers-2-3';

export interface ResponsiveCarouselProps {
  children: ReactNode;
  ariaLabel: string;
  mode: CarouselLayoutMode;
  className?: string;
  trackClassName?: string;
  /** Optional autoplay interval (ms). Only activates when the track actually overflows horizontally. */
  autoplayIntervalMs?: number;
  /** Show pagination dots when horizontally scrollable and slide count > 1. */
  showDots?: boolean;
  /** Show prev/next buttons when horizontally scrollable. */
  showArrows?: boolean;
  /** Use light controls for dark emerald sections. */
  tone?: 'light' | 'dark';
  /** Maximum dots before hiding dots to avoid excessive indicators. */
  maxDots?: number;
}

const LAYOUT_TRACK_CLASSES: Record<CarouselLayoutMode, string> = {
  // Desktop: 4 cols, Tablet (sm): 2x2 grid, Mobile: horizontal carousel (~1.5 cards visible)
  'category-4':
    'flex gap-3.5 overflow-x-auto snap-x snap-mandatory hide-scrollbar sm:grid sm:grid-cols-2 sm:overflow-visible lg:grid-cols-4',
  // Desktop: 4 cols, Tablet: 2 cols (sm) / 3 cols (md), Mobile: 1 main + partial next preview
  'grid-4-md-3':
    'flex gap-3.5 overflow-x-auto snap-x snap-mandatory hide-scrollbar sm:grid sm:grid-cols-2 sm:gap-4 sm:overflow-visible md:grid-cols-3 lg:grid-cols-4',
  // Desktop: 4 cols, Tablet: 2 cols, Mobile: 1 main + partial next preview
  'grid-4':
    'flex gap-3.5 overflow-x-auto snap-x snap-mandatory hide-scrollbar sm:grid sm:grid-cols-2 sm:gap-4 sm:overflow-visible lg:grid-cols-4',
  // Desktop: 3 cols, Tablet: 2-column horizontal carousel, Mobile: 1 main + partial next preview
  'cabinet-3':
    'flex gap-4 overflow-x-auto snap-x snap-mandatory hide-scrollbar lg:grid lg:grid-cols-3 lg:gap-5 lg:overflow-visible',
  // Desktop: 3 cols, Tablet: 2 cols, Mobile: 1 main + partial next preview
  'grid-3':
    'flex gap-3.5 overflow-x-auto snap-x snap-mandatory hide-scrollbar sm:grid sm:grid-cols-2 sm:gap-4 sm:overflow-visible lg:grid-cols-3',
  // Nutrition Spotlight: Desktop/sm 2 compact cards, Mobile: horizontal carousel (1 main + preview)
  'spotlight-2':
    'flex gap-3.5 overflow-x-auto snap-x snap-mandatory hide-scrollbar sm:grid sm:grid-cols-2 sm:gap-4 sm:overflow-visible',
  // Offers: Desktop 2-3 grid depending on count, Mobile: horizontal carousel
  'offers-2-3':
    'flex gap-4 overflow-x-auto snap-x snap-mandatory hide-scrollbar md:grid md:overflow-visible',
};

const LAYOUT_ITEM_CLASSES: Record<CarouselLayoutMode, string> = {
  // ~1.5 cards visible on mobile (64% width + gap fits ~1.5 cleanly on 360px-430px)
  'category-4': 'w-[66%] shrink-0 snap-start sm:w-auto sm:shrink min-w-0',
  // 1 main card + clear partial next preview on mobile (~80-82%)
  'grid-4-md-3': 'w-[80%] shrink-0 snap-start sm:w-auto sm:shrink min-w-0 flex flex-col',
  'grid-4': 'w-[80%] shrink-0 snap-start sm:w-auto sm:shrink min-w-0 flex flex-col',
  // Mobile: 82% (1 + preview), Tablet (sm..lg-1): ~47% (2-col carousel), Desktop (lg+): grid cell
  'cabinet-3': 'w-[82%] shrink-0 snap-start sm:w-[48%] lg:w-auto lg:shrink min-w-0 flex flex-col',
  'grid-3': 'w-[82%] shrink-0 snap-start sm:w-auto sm:shrink min-w-0 flex flex-col',
  'spotlight-2': 'w-[78%] shrink-0 snap-start sm:w-auto sm:shrink min-w-0 flex flex-col',
  'offers-2-3': 'w-[84%] shrink-0 snap-start md:w-auto md:shrink min-w-0 flex flex-col',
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
  autoplayIntervalMs,
  showDots = true,
  showArrows = true,
  tone = 'light',
  maxDots = 6,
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

  const items = useMemo(() => Children.toArray(children), [children]);
  const count = items.length;

  const [isScrollable, setIsScrollable] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);
  const [isPausedByUser, setIsPausedByUser] = useState(false);
  const [isInteracting, setIsInteracting] = useState(false);
  const [isInView, setIsInView] = useState(true);
  const [isDragging, setIsDragging] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const [tabVisible, setTabVisible] = useState(() =>
    typeof document === 'undefined' ? true : document.visibilityState === 'visible',
  );

  const measure = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    const maxScroll = Math.max(0, track.scrollWidth - track.clientWidth);
    const scrollable = maxScroll > 8 && count > 1;
    setIsScrollable(scrollable);
    if (!scrollable) {
      setActiveIndex(0);
      setCanPrev(false);
      setCanNext(false);
      return;
    }
    const offset = Math.abs(track.scrollLeft);
    const step = Math.max(1, getTrackStep(track));
    const idx = Math.min(count - 1, Math.max(0, Math.round(offset / step)));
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
    if (!root || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => setIsInView(Boolean(entry?.isIntersecting)),
      { threshold: 0.25 },
    );
    observer.observe(root);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    measure();
    const track = trackRef.current;
    if (!track) return;
    const onScroll = () => measure();
    track.addEventListener('scroll', onScroll, { passive: true });
    let resizeObserver: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(measure);
      resizeObserver.observe(track);
    }
    window.addEventListener('resize', measure, { passive: true });
    return () => {
      track.removeEventListener('scroll', onScroll);
      resizeObserver?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [measure]);

  const scrollToIndex = useCallback(
    (index: number) => {
      const track = trackRef.current;
      if (!track || count === 0) return;
      const targetIndex = ((index % count) + count) % count;
      const step = getTrackStep(track);
      const maxScroll = Math.max(0, track.scrollWidth - track.clientWidth);
      const distance = Math.min(maxScroll, targetIndex * step);
      track.scrollTo({
        left: isRTL ? -distance : distance,
        behavior: reducedMotion ? 'auto' : 'smooth',
      });
    },
    [count, isRTL, reducedMotion],
  );

  const stepBy = useCallback(
    (delta: number) => {
      const track = trackRef.current;
      if (!track) return;
      const step = getTrackStep(track);
      const offset = Math.abs(track.scrollLeft);
      const maxScroll = Math.max(0, track.scrollWidth - track.clientWidth);
      if (delta > 0 && offset >= maxScroll - 8) {
        scrollToIndex(0);
        return;
      }
      if (delta < 0 && offset <= 8) {
        scrollToIndex(count - 1);
        return;
      }
      track.scrollBy({
        left: (isRTL ? -1 : 1) * delta * step,
        behavior: reducedMotion ? 'auto' : 'smooth',
      });
    },
    [count, isRTL, reducedMotion, scrollToIndex],
  );

  const autoplayEnabled =
    Boolean(autoplayIntervalMs) &&
    isScrollable &&
    count > 1 &&
    !isPausedByUser &&
    !isInteracting &&
    !isDragging &&
    !reducedMotion &&
    isInView &&
    tabVisible;

  useEffect(() => {
    if (!autoplayEnabled || !autoplayIntervalMs) return;
    const delay = Math.max(5000, autoplayIntervalMs);
    const timer = window.setInterval(() => {
      stepBy(1);
    }, delay);
    return () => window.clearInterval(timer);
  }, [autoplayEnabled, autoplayIntervalMs, stepBy]);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!isScrollable) return;
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      stepBy(isRTL ? -1 : 1);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      stepBy(isRTL ? 1 : -1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      scrollToIndex(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      scrollToIndex(count - 1);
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
    setIsInteracting(true);
    setIsDragging(true);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current.active) return;
    const track = trackRef.current;
    if (!track) return;
    const deltaX = event.clientX - dragStateRef.current.startX;
    if (Math.abs(deltaX) > 6) {
      dragStateRef.current.moved = true;
    }
    track.scrollLeft = dragStateRef.current.startScrollLeft - deltaX;
  };

  const endDrag = () => {
    if (!dragStateRef.current.active) return;
    dragStateRef.current.active = false;
    setIsDragging(false);
    setIsInteracting(false);
    // Keep moved flag just for the bubbling click event on the same tick.
    window.setTimeout(() => {
      dragStateRef.current.moved = false;
    }, 0);
  };

  const dark = tone === 'dark';
  const controlClasses = dark
    ? 'border-ivory/25 bg-emerald-deep/80 text-ivory hover:border-gold hover:text-gold-soft disabled:opacity-40'
    : 'border-hairline bg-white text-emerald hover:border-emerald/45 hover:bg-emerald-mist disabled:opacity-40';

  const offerGridClass =
    mode === 'offers-2-3'
      ? count === 2
        ? 'md:grid-cols-2'
        : count >= 3
          ? 'md:grid-cols-2 lg:grid-cols-3'
          : 'md:grid-cols-1'
      : '';

  const showControls = isScrollable && count > 1 && (showArrows || Boolean(autoplayIntervalMs));
  const shouldRenderDots = showDots && isScrollable && count > 1 && count <= maxDots;

  return (
    <div
      ref={rootRef}
      className={`min-w-0 max-w-full ${className}`}
      role={isScrollable ? 'region' : undefined}
      aria-roledescription={isScrollable ? 'carousel' : undefined}
      aria-label={isScrollable ? ariaLabel : undefined}
      onMouseEnter={() => setIsInteracting(true)}
      onMouseLeave={() => {
        setIsInteracting(false);
        endDrag();
      }}
      onFocus={() => setIsInteracting(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setIsInteracting(false);
        }
      }}
      onTouchStart={() => setIsInteracting(true)}
      onTouchEnd={() => setIsInteracting(false)}
      onKeyDown={handleKeyDown}
    >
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
        className={`-my-1 py-1 ${LAYOUT_TRACK_CLASSES[mode]} ${offerGridClass} ${
          isScrollable ? (isDragging ? 'cursor-grabbing select-none' : 'cursor-grab') : ''
        } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 rounded-[24px] ${trackClassName}`}
      >
        {items.map((child, index) => (
          <div key={index} className={LAYOUT_ITEM_CLASSES[mode]}>
            {child}
          </div>
        ))}
      </div>

      {(showControls || shouldRenderDots) && (
        <div className="mt-4 flex items-center justify-between gap-3">
          {shouldRenderDots ? (
            <div className="flex items-center gap-1.5" role="group" aria-label={L({ en: 'Slide pagination', ar: 'التنقل بين الشرائح' })}>
              {items.map((_, index) => {
                const active = index === activeIndex;
                return (
                  <button
                    key={index}
                    type="button"
                    aria-label={L({ en: `Go to slide ${index + 1}`, ar: `الانتقال إلى الشريحة ${index + 1}` })}
                    aria-current={active ? 'true' : undefined}
                    onClick={() => scrollToIndex(index)}
                    className={`h-2 rounded-full transition-all duration-300 motion-reduce:transition-none ${
                      active
                        ? dark
                          ? 'w-6 bg-gold'
                          : 'w-6 bg-emerald'
                        : dark
                          ? 'w-2 bg-ivory/30 hover:bg-ivory/55'
                          : 'w-2 bg-hairline hover:bg-emerald/45'
                    }`}
                  />
                );
              })}
            </div>
          ) : (
            <span />
          )}

          {showControls && (
            <div className="flex items-center gap-2">
              {Boolean(autoplayIntervalMs) && !reducedMotion && (
                <button
                  type="button"
                  onClick={() => setIsPausedByUser((prev) => !prev)}
                  aria-pressed={isPausedByUser}
                  aria-label={
                    isPausedByUser
                      ? L({ en: 'Resume auto-scroll', ar: 'استئناف التمرير التلقائي' })
                      : L({ en: 'Pause auto-scroll', ar: 'إيقاف التمرير التلقائي' })
                  }
                  className={`inline-flex h-9 w-9 items-center justify-center rounded-full border transition ${controlClasses}`}
                >
                  {isPausedByUser ? (
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              )}

              {showArrows && (
                <>
                  <button
                    type="button"
                    onClick={() => stepBy(-1)}
                    disabled={!canPrev && !autoplayIntervalMs}
                    aria-label={L({ en: 'Previous slide', ar: 'الشريحة السابقة' })}
                    className={`inline-flex h-9 w-9 items-center justify-center rounded-full border transition ${controlClasses}`}
                  >
                    {isRTL ? (
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => stepBy(1)}
                    disabled={!canNext && !autoplayIntervalMs}
                    aria-label={L({ en: 'Next slide', ar: 'الشريحة التالية' })}
                    className={`inline-flex h-9 w-9 items-center justify-center rounded-full border transition ${controlClasses}`}
                  >
                    {isRTL ? (
                      <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
