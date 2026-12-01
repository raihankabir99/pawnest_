import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import BirdAvatar from './BirdAvatar';
import { askConcierge } from '../../lib/assistant';
import { useBotState, useMascotConfigReady } from '../../lib/botStore';
import { isSoundEnabled, playChirp, unlockSound } from '../../lib/mascotSound';

type Mood = 'idle' | 'curious' | 'happy' | 'excited';

interface Point {
  x: number;
  y: number;
}

interface Flight {
  from: Point;
  to: Point;
  control: Point;
  start: number;
  duration: number;
  done?: () => void;
}

const MESSAGES = [
  'Hi there! 👋',
  'Looking for a feathered friend?',
  'Need a little help?',
  'Explore our lovely birds!',
  'Every bird here is hand-raised.',
  'Tap me for a chat ✨',
];

const HOVER_REACTIONS = ['That tickles! 🪶', 'Hello there! 👋', 'I see you! 👀'];

/** Brand-aware lines, so the bird talks about the page the visitor is on. */
const PAGE_MESSAGES: Array<{ test: (path: string) => boolean; lines: string[] }> = [
  {
    test: (path) => path === '/',
    lines: [
      'Four houses, one complete care. 🪶',
      'Every bird here is hand-raised.',
      'Tap a bird to meet it properly.',
    ],
  },
  {
    test: (path) => path.startsWith('/birds'),
    lines: [
      'Birds are inquiry-only — ask me why.',
      'Tell me your home and I will suggest a species.',
      'Each bird comes with a vet report.',
    ],
  },
  {
    test: (path) => path.startsWith('/shop') || path.startsWith('/habitats'),
    lines: [
      'Supplies and habitats can go in the bag.',
      'Width matters more than height for a cage.',
      'Free delivery on larger orders in Al Ahsa.',
    ],
  },
  {
    test: (path) => path.startsWith('/journal') || path.startsWith('/care'),
    lines: [
      'Reading up? Good keeper. 📖',
      'Ask me anything about diet or sleep.',
    ],
  },
  {
    test: (path) => path.startsWith('/visit') || path.startsWith('/contact'),
    lines: [
      'Private visits run in 45-minute slots.',
      'We are in Al Hofuf, open Mon–Thu & Sat–Sun.',
    ],
  },
];
const GREETING_KEY = 'birdlovers.mascot.greeted';

const pick = <T,>(list: T[]): T => list[Math.floor(Math.random() * list.length)];
const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max);
const easeInOutCubic = (t: number): number =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const quad = (from: number, control: number, to: number, t: number): number => {
  const inv = 1 - t;
  return inv * inv * from + 2 * inv * t * control + t * t * to;
};

/** Four horizontal lanes the bird glides between while it tours the shop. */
const LANES = [0.2, 0.42, 0.64, 0.8];

/**
 * Aseel off the leash, with a small sense of what the visitor is doing.
 *
 * It reads four behaviours and answers each with a different habit:
 *  - scrolling   → slides slowly to the screen edge, half a body showing
 *  - reading     → settles quietly at the side so nothing is covered
 *  - browsing    → hops between the side bands, never parking over products
 *  - idle        → peeks in with a Peekaboo chirp
 *
 * Motion is driven by one requestAnimationFrame loop that only writes
 * transforms, so it stays cheap.
 */
export default function FlyingMascot() {
  const { pathname } = useLocation();
  const bot = useBotState();
  const mascot = bot.mascot;
  const ready = useMascotConfigReady();
  const mascotRef = useRef(mascot);
  mascotRef.current = mascot;
  const routeRef = useRef(pathname);
  routeRef.current = pathname;
  const isAdmin = pathname.startsWith('/admin');
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const spriteRef = useRef<HTMLSpanElement | null>(null);
  const sayRef = useRef<(text: string, ms?: number) => void>(() => undefined);
  const [bubble, setBubble] = useState<string | null>(null);
  const [bubbleSide, setBubbleSide] = useState<'left' | 'right'>('right');
  const [mood, setMood] = useState<Mood>('idle');
  const [peeking, setPeeking] = useState(false);
  const [reduced, setReduced] = useState(false);
  const lastHover = useRef(0);

  useEffect(() => {
    if (!ready || isAdmin || !bot.settings.enabled || !mascot.enabled) return;
    const el = wrapRef.current;
    if (!el) return;

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let reducedMotion = motionQuery.matches;
    setReduced(reducedMotion);

    const mobile = (): boolean => window.innerWidth < 640;
    // Keep in step with the 380px rule in index.css so the edge maths matches.
    const birdSize = (): number => (!mobile() ? 96 : window.innerWidth <= 380 ? 70 : 74);
    const viewport = (): Point => ({ x: window.innerWidth, y: window.innerHeight });
    /** Live admin settings, read on every hop so edits apply without a reload. */
    const settings = () => mascotRef.current;
    const messagesForPage = (): string[] => {
      const page = PAGE_MESSAGES.find((item) => item.test(routeRef.current));
      return page ? page.lines : MESSAGES;
    };
    const bottomGuard = (): number => (mobile() ? 96 : 26);
    const topGuard = (): number => (mobile() ? 70 : 84);

    const laneY = (index: number): number => {
      const size = birdSize();
      const min = topGuard();
      const max = Math.max(min, viewport().y - size - bottomGuard());
      return Math.round(clamp(viewport().y * LANES[index], min, max));
    };

    let x = viewport().x + 30;
    let y = laneY(1);
    let facing = -1;
    let mode: 'fly' | 'hover' | 'peek' | 'park' = 'hover';
    let flight: Flight | null = null;
    let until = 0;
    let lock = 0;
    let pointer: Point | null = null;
    let nearPointer = false;
    let moodNow: Mood = 'idle';
    let lastFlap = '';
    let bubbleUntil = 0;
    let bubbleToken = 0;
    let nextMessage = performance.now() + 45000;
    let laneIndex = 1;
    let side: 'left' | 'right' = 'right';
    let raf = 0;

    // Behaviour sensing.
    let lastInput = performance.now();
    let lastPointerAt = performance.now();
    let pointerSpeed = 0;
    let scrollActiveUntil = 0;
    let idlePeekAt = performance.now() + 12000;
    let scrollHiding = false;
    let scrollTimer = 0;
    let blinkUntil = 0;
    let bank = 0;
    let lastFrameAt = 0;
    let perked = false;
    let productHover = false;

    // One shared chirp, muted by the admin switch or the visitor's own choice.
    const chirp = (): void => {
      if (!settings().sound || !isSoundEnabled()) return;
      playChirp();
    };

    const timers = new Set<number>();
    const schedule = (fn: () => void, ms: number): number => {
      const id = window.setTimeout(() => {
        timers.delete(id);
        fn();
      }, ms);
      timers.add(id);
      return id;
    };

    const setMoodSafe = (next: Mood): void => {
      if (moodNow === next) return;
      moodNow = next;
      setMood(next);
    };

    const say = (text: string, ms = 4200): void => {
      bubbleToken += 1;
      const token = bubbleToken;
      bubbleUntil = performance.now() + ms;
      setBubbleSide(x > window.innerWidth * 0.55 ? 'left' : 'right');
      setBubble(text);
      schedule(() => {
        if (token === bubbleToken) {
          setBubble(null);
          bubbleUntil = 0;
        }
      }, ms);
    };
    sayRef.current = say;

    const clearBubble = (): void => {
      bubbleToken += 1;
      bubbleUntil = 0;
      setBubble(null);
    };

    /**
     * The bird only ever lands in the two side bands, so a product card or a
     * paragraph in the middle of the page is never parked behind it.
     */
    const laneSpot = (): Point => {
      const width = viewport().x;
      const size = birdSize();
      const inset = mobile() ? 10 : 22;
      side = side === 'left' ? 'right' : Math.random() < 0.5 ? 'left' : 'right';
      let next = Math.floor(Math.random() * LANES.length);
      if (next === laneIndex) next = (next + 1) % LANES.length;
      laneIndex = next;

      const leftBandEnd = width * (mobile() ? 0.16 : 0.22);
      const rightBandStart = width * (mobile() ? 0.82 : 0.78) - size;
      // "Keep clear of products & text" restricts landing spots to the edges.
      const freeRoam = !settings().avoidContent;
      const target = freeRoam
        ? inset + Math.random() * Math.max(1, width - size - inset * 2)
        : side === 'left'
          ? inset + Math.random() * Math.max(1, leftBandEnd - inset)
          : rightBandStart + Math.random() * Math.max(1, width - size - inset - rightBandStart);

      return {
        x: Math.round(clamp(target, inset, Math.max(inset, width - size - inset))),
        y: laneY(next),
      };
    };

    const flyTo = (to: Point, duration: number, done?: () => void): void => {
      const distance = Math.hypot(to.x - x, to.y - y);
      const arc = (Math.random() * 2 - 1) * Math.min(150, 40 + distance * 0.24);
      const midX = (x + to.x) / 2;
      const midY = (y + to.y) / 2;
      const dx = to.x - x;
      const dy = to.y - y;
      const length = Math.hypot(dx, dy) || 1;
      const size = birdSize();
      flight = {
        from: { x, y },
        to,
        control: {
          x: clamp(midX - (dy / length) * arc, -size, viewport().x - size * 0.4),
          y: clamp(midY + (dx / length) * arc, 40, viewport().y - 40),
        },
        start: performance.now(),
        duration,
        done,
      };
      mode = 'fly';
      const sprite = spriteRef.current;
      if (sprite) {
        sprite.classList.remove('mascot-land', 'mascot-takeoff');
        void sprite.offsetWidth;
        sprite.classList.add('mascot-takeoff');
      }
    };

    const arrive = (now: number): void => {
      mode = 'hover';
      until = now + settings().dwellSeconds * 1000 + Math.random() * 900;
      const sprite = spriteRef.current;
      if (sprite) {
        sprite.classList.remove('mascot-takeoff');
        sprite.classList.add('mascot-land');
      }
      // A friendly perk on the very first landing only — never on every hop.
      if (!perked) {
        perked = true;
        const node = wrapRef.current;
        if (node && !reducedMotion) {
          node.dataset.perk = 'true';
          schedule(() => {
            if (node) node.dataset.perk = 'false';
          }, 950);
        }
      }
      const done = flight?.done;
      flight = null;
      done?.();
    };

    const peekaboo = (): void => {
      const width = viewport().x;
      const size = birdSize();
      const peekY = laneY(1);
      lock = performance.now() + 7000;
      mode = 'peek';
      setPeeking(true);
      setMoodSafe('curious');
      flyTo({ x: width - size * 0.4, y: peekY }, 1200);

      peekTimers.push(
        schedule(() => {
          setMoodSafe('happy');
          flyTo({ x: width - size * 0.62, y: peekY }, 850);
        }, 2200),
      );

      peekTimers.push(
        schedule(() => {
          setMoodSafe('curious');
          chirp();
          say('Peekaboo! 🐦', 2400);
        }, 3600),
      );

      peekTimers.push(
        schedule(() => {
          setPeeking(false);
          lock = 0;
          setMoodSafe('idle');
          flyTo(laneSpot(), 1400);
        }, 5900),
      );
    };

    /**
     * Scrolling: glide slowly to the right edge and stay there with about half
     * the body still on screen, so the visitor can always see the bird.
     */
    const fleeFromScroll = (): void => {
      const width = viewport().x;
      const size = birdSize();
      peekTimers.forEach((id) => window.clearTimeout(id));
      peekTimers.length = 0;
      lock = 0;
      flight = null;
      setPeeking(false);
      setMoodSafe('idle');
      clearBubble();
      facing = -1;
      // The sprite has transparent padding, so 0.62 of the box leaves about
      // half of the drawn bird on screen — never a sliver, never all of it.
      flyTo(
        {
          x: width - size * 0.62,
          y: clamp(y, topGuard(), viewport().y - size - bottomGuard()),
        },
        settings().slideSeconds * 1000,
      );
    };

    /** Scrolling stopped: drift back into the side bands. */
    const settleAfterScroll = (): void => {
      flyTo(laneSpot(), 1600);
    };

    const onScroll = (): void => {
      if (reducedMotion) return;
      const now = performance.now();
      lastInput = now;
      scrollActiveUntil = now + 650;
      if (!settings().slideOnScroll) return;
      if (!scrollHiding) {
        scrollHiding = true;
        fleeFromScroll();
      }
      window.clearTimeout(scrollTimer);
      scrollTimer = window.setTimeout(() => {
        scrollHiding = false;
        scrollActiveUntil = 0;
        settleAfterScroll();
      }, 650);
    };

    /**
     * Text-only Peekaboo bubble with its chirp, every seven to ten seconds.
     * It waits its turn, so it cannot stack on another message.
     */
    /** Blink on a natural cadence: two frames of closed eye, every 4–9s. */
    const blinkLoop = (): void => {
      schedule(() => {
        const node = wrapRef.current;
        if (node && !reducedMotion && !document.hidden) {
          node.dataset.blink = 'true';
          blinkUntil = performance.now() + 140;
        }
        blinkLoop();
      }, 4200 + Math.random() * 4800);
    };

    const peekabooLoop = (): void => {
      schedule(() => {
        if (
          settings().peekaboo &&
          !document.hidden &&
          !scrollHiding &&
          performance.now() >= bubbleUntil
        ) {
          chirp();
          say('Peekaboo! 🐦', 2200);
        }
        peekabooLoop();
      }, 7000 + Math.random() * 3000);
    };

    const chooseAction = (active: boolean): void => {
      const roll = Math.random();
      if (!mobile() && roll < 0.18) {
        peekaboo();
        return;
      }
      if (roll < 0.34) {
        setMoodSafe('happy');
        schedule(() => setMoodSafe('idle'), 1200);
      }
      // A visitor who is busy gets a quicker exit, so nothing stays covered.
      flyTo(laneSpot(), active ? 950 + Math.random() * 550 : 1600 + Math.random() * 1200);
    };

    const frame = (now: number): void => {
      raf = requestAnimationFrame(frame);
      if (document.hidden) return;
      const node = wrapRef.current;
      if (!node) return;

      const frameStartX = x;
      pointerSpeed = Math.max(0, pointerSpeed * 0.94);

      if (flight) {
        const current = flight;
        const t = clamp((now - current.start) / current.duration, 0, 1);
        const eased = easeInOutCubic(t);
        const nextX = quad(current.from.x, current.control.x, current.to.x, eased);
        const nextY = quad(current.from.y, current.control.y, current.to.y, eased);
        if (!reducedMotion) {
          x = nextX;
          y = nextY;
        }
        if (t >= 1) arrive(now);
      }

      if (reducedMotion) {
        const size = birdSize();
        x = viewport().x - size - 16;
        y = laneY(1);
      }

      // Velocity banking: lean into the direction of travel, capped at 4°,
      // eased back to level when the bird settles.
      const frameDt = Math.max(8, now - (lastFrameAt || now));
      lastFrameAt = now;
      const velocity = (x - frameStartX) / frameDt;
      const targetBank = reducedMotion ? 0 : clamp(velocity * 34, -4, 4);
      bank += (targetBank - bank) * 0.14;
      if (Math.abs(bank) < 0.03) bank = 0;
      node.style.setProperty('--bank', `${(bank * facing).toFixed(2)}deg`);

      // Pointer awareness: look toward the visitor and hold still when close.
      let lookX = 0;
      let lookY = 0;
      if (pointer) {
        const size = birdSize();
        const centerX = x + size / 2;
        const centerY = y + size / 2;
        const dx = pointer.x - centerX;
        const dy = pointer.y - centerY;
        const distance = Math.hypot(dx, dy);
        nearPointer = distance < 180;
        if (distance < 320 && distance > 0.001) {
          lookX = clamp((dx / distance) * 2.6, -2.6, 2.6);
          lookY = clamp((dy / distance) * 2.2, -2.2, 2.2);
          if (!scrollHiding) facing = dx < 0 ? -1 : 1;
        }
        if (nearPointer && moodNow === 'idle') setMoodSafe('curious');
        if (!nearPointer && moodNow === 'curious') setMoodSafe('idle');
      }

      const bob = reducedMotion || flight ? 0 : Math.sin(now / 950) * 2.2;
      node.style.transform = `translate3d(${x.toFixed(2)}px, ${(y + bob).toFixed(2)}px, 0)`;
      node.style.setProperty('--facing', String(facing));
      node.style.setProperty('--bot-look-x', `${lookX.toFixed(2)}px`);
      node.style.setProperty('--bot-look-y', `${lookY.toFixed(2)}px`);

      const flap = reducedMotion
        ? '3s'
        : flight
          ? '0.3s'
          : moodNow === 'excited'
            ? '0.2s'
            : moodNow === 'happy'
              ? '0.7s'
              : mode === 'peek'
                ? '1.4s'
                : '2.2s';
      if (flap !== lastFlap) {
        node.style.setProperty('--bot-flap', flap);
        lastFlap = flap;
      }

      // Poses: two-frame wing swaps while flying, folded wings at rest, a head
      // tilt for curious/peeking, and a perk-up for a happy visitor.
      const pose = reducedMotion
        ? 'rest'
        : flight
          ? 'soar'
          : mode === 'peek' || productHover || moodNow === 'curious'
            ? 'tilt'
            : moodNow === 'happy' || moodNow === 'excited'
              ? 'perk'
              : 'rest';
      if (node.dataset.pose !== pose) node.dataset.pose = pose;

      const hoverAttr = productHover ? 'true' : 'false';
      if (node.dataset.hover !== hoverAttr) node.dataset.hover = hoverAttr;

      // A drawn blink, swapped in for a few frames like a sprite sheet.
      if (blinkUntil && now > blinkUntil) {
        blinkUntil = 0;
        node.dataset.blink = 'false';
      }

      if (reducedMotion || document.hidden) return;

      // Read the room: scrolling, reading, browsing or idle.
      const idleFor = now - lastInput;
      const scrolling = now < scrollActiveUntil;
      const idling = idleFor > settings().peekAfterSeconds * 1000;
      const reading = !scrolling && !idling && pointerSpeed < 0.12;
      const active = !scrolling && !reading;

      if (scrolling) return;

      if (mode === 'hover' && !flight && now >= until && lock === 0) {
        if (settings().peekaboo && idling && now > idlePeekAt && now > bubbleUntil) {
          idlePeekAt = now + 20000 + Math.random() * 10000;
          peekaboo();
          return;
        }
        chooseAction(active);
      }

      // Quiet while the visitor is reading; light chatter only when browsing.
      if (
        settings().chatter &&
        !idling &&
        active &&
        !flight &&
        lock === 0 &&
        !nearPointer &&
        now > nextMessage &&
        now > bubbleUntil &&
        mode !== 'peek'
      ) {
        say(pick(messagesForPage()));
        nextMessage = now + settings().chatterSeconds * 1000 + Math.random() * 8000;
      }
    };

    const peekTimers: number[] = [];

    const onPointerMove = (event: PointerEvent): void => {
      const now = performance.now();
      const dt = Math.max(1, now - lastPointerAt);
      const dx = pointer ? event.clientX - pointer.x : 0;
      const dy = pointer ? event.clientY - pointer.y : 0;
      pointerSpeed = pointerSpeed * 0.6 + (Math.hypot(dx, dy) / dt) * 0.4;
      pointer = { x: event.clientX, y: event.clientY };
      lastPointerAt = now;
      lastInput = now;
    };
    const onPointerDown = (): void => {
      lastInput = performance.now();
      unlockSound();
    };
    const onPointerLeave = (): void => {
      pointer = null;
      nearPointer = false;
    };

    // Product hover: a finer pointer gets a curious tilt; touch never needs it.
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const onProductOver = (event: PointerEvent): void => {
      const target = event.target as Element | null;
      const card = target?.closest?.('[data-mascot-hover]') ?? null;
      if (!card) return;
      productHover = true;
      setMoodSafe('curious');
    };
    const onProductOut = (event: PointerEvent): void => {
      const next = event.relatedTarget as Element | null;
      if (!next?.closest?.('[data-mascot-hover]')) productHover = false;
    };
    const onVisibility = (): void => {
      if (document.hidden) setMoodSafe('idle');
    };
    const onResize = (): void => {
      const size = birdSize();
      x = clamp(x, -size * 0.5, viewport().x - size * 0.5);
      y = clamp(y, topGuard(), viewport().y - size - bottomGuard());
    };
    const onMotionChange = (event: MediaQueryListEvent): void => {
      reducedMotion = event.matches;
      setReduced(reducedMotion);
    };

    el.style.transform = `translate3d(${x}px, ${y}px, 0)`;

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    if (finePointer) {
      document.addEventListener('pointerover', onProductOver, { passive: true });
      document.addEventListener('pointerout', onProductOut, { passive: true });
    }
    window.addEventListener('keydown', onPointerDown);
    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('pointerleave', onPointerLeave);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('resize', onResize);
    motionQuery.addEventListener('change', onMotionChange);

    const intro = (): void => {
      const size = birdSize();
      setMoodSafe('happy');
      flyTo({ x: viewport().x - size - 22, y: laneY(1) }, 1500, () => {
        setMoodSafe('idle');
        let greeted = false;
        try {
          greeted = window.sessionStorage.getItem(GREETING_KEY) === '1';
        } catch {
          greeted = false;
        }
        if (!greeted && settings().greet) {
          say('Hi! Welcome to PawNest! 🐦', 6000);
          try {
            window.sessionStorage.setItem(GREETING_KEY, '1');
          } catch {
            /* ignore */
          }
        }
        until = performance.now() + 3200;
      });
    };

    peekabooLoop();
    blinkLoop();

    if (reducedMotion) {
      const size = birdSize();
      x = viewport().x - size - 16;
      y = laneY(1);
      el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      let greeted = false;
      try {
        greeted = window.sessionStorage.getItem(GREETING_KEY) === '1';
      } catch {
        greeted = false;
      }
      if (!greeted && settings().greet) {
        schedule(() => say('Hi! Welcome to PawNest! 🐦', 6000), 900);
        try {
          window.sessionStorage.setItem(GREETING_KEY, '1');
        } catch {
          /* ignore */
        }
      }
    } else {
      schedule(intro, 700);
    }

    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      timers.forEach((id) => window.clearTimeout(id));
      timers.clear();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('pointerover', onProductOver);
      document.removeEventListener('pointerout', onProductOut);
      window.removeEventListener('keydown', onPointerDown);
      window.removeEventListener('scroll', onScroll);
      window.clearTimeout(scrollTimer);
      peekTimers.forEach((id) => window.clearTimeout(id));
      document.removeEventListener('pointerleave', onPointerLeave);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('resize', onResize);
      motionQuery.removeEventListener('change', onMotionChange);
      sayRef.current = () => undefined;
    };
  }, [ready, isAdmin, bot.settings.enabled, mascot.enabled]);

  // The chat panel announces when it closes so the bird resumes its rounds.
  useEffect(() => {
    const onClosed = (): void => setMood('idle');
    window.addEventListener('birdlovers:ask-closed', onClosed);
    return () => window.removeEventListener('birdlovers:ask-closed', onClosed);
  }, []);

  if (!ready || isAdmin || !bot.settings.enabled || !mascot.enabled) return null;

  const handleHover = (): void => {
    setMood('happy');
    const now = Date.now();
    if (now - lastHover.current > 9000) {
      lastHover.current = now;
      sayRef.current(pick(HOVER_REACTIONS), 2600);
    }
    window.setTimeout(() => setMood('idle'), 1400);
  };

  const handleClick = (): void => {
    setMood('excited');
    sayRef.current("Let's chat! ✨", 1200);
    window.setTimeout(() => setMood('idle'), 900);
    window.setTimeout(() => askConcierge(), 260);
  };

  return (
    <div
      ref={wrapRef}
      className="mascot bot-poses"
      data-mood={mood}
      data-pose="rest"
      data-blink="false"
      data-hover="false"
      data-perk="false"
      data-peek={peeking ? 'true' : 'false'}
      data-reduced={reduced ? 'true' : 'false'}
    >
      <button
        type="button"
        className="mascot-bird"
        onClick={handleClick}
        onPointerEnter={handleHover}
        aria-label="Ask Aseel, the PawNest concierge"
      >
        <span className="mascot-flip">
          <span ref={spriteRef} className="mascot-sprite">
            <BirdAvatar className="h-full w-full" idPrefix="mascot" decorative />
          </span>
        </span>
        <span className="mascot-shadow" aria-hidden="true" />
      </button>

      {bubble && (
        <div
          aria-hidden="true"
          className={`mascot-bubble ${
            bubbleSide === 'left' ? 'mascot-bubble-left' : 'mascot-bubble-right'
          }`}
        >
          {bubble}
        </div>
      )}
    </div>
  );
}
