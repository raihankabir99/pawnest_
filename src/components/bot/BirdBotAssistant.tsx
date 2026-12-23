import { useCallback, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { useLocation } from 'react-router-dom';

import type { AnimationAction, AnimationMixer, Group, Material, Texture, WebGLRenderer } from 'three';
import {
  ANIMATION_PRIORITY,
  bubbleClip,
  canPlayGesture,
  chooseChatCloseReaction,
  chooseFunGesture,
  chooseHoverClip,
  chooseIdleGesture,
  clampBirdPoint,
  clampToCornerZone,
  cornerZoneBounds,
  CLIP_PLAYBACK,
  clipTimeScale,
  cornerFromPoint,
  directionFromDelta,
  flapBurstMs,
  flightDuration,
  flightTakeoffMs,
  getBirdCornerPoint,
  getBirdFacingYaw,
  getBirdSafeArcControl,
  getBirdVerticalGlideTarget,
  glideClipForCorner,
  glideClipForVertical,
  hopInterval,
  isBirdPathClear,
  isBirdPointClear,
  landingSettleMs,
  LOOPING_CLIPS,
  nextFunDelay,
  nextIdleDelay,
  normalizeRoutePath,
  resolveBirdAnimation,
  restAfterClip,
  restClipFor,
  shouldAnimateBird,
  shouldGreetRoute,
  shouldStartInitialGreeting,
  shouldSamplePointer,
  shouldWalkTo,
  walkDuration,
} from '../../lib/birdbot-motion.mjs';
import {
  LANDING_CLEARANCE,
  findPerch,
  isLandingClear,
  nearestClearPoint as findNearestClearPoint,
  perchPointsFrom,
  rectsOverlap,
  shouldReplaceBubble,
} from '../../lib/birdbot-placement.mjs';
import {
  DEFAULT_BIRD_VISUAL_ANCHOR,
  perchedHomePoint,
  visualAnchorFromNdc,
} from '../../lib/birdbot-perch.mjs';
import {
  birdBlockedReason,
  holdUntil,
  intensityDelay,
  isDoubleTap,
  isMobileViewport,
  mobileHomeCornerPoint,
  nextMoveDelay,
  pointerGesture,
  resolveBirdPolicy,
} from '../../lib/birdbot-companion.mjs';
import { startMascotSync } from '../../lib/birdbotConfig';
import { subscribeMascotHome } from '../../lib/botStore';
import { MASCOT_ASK_EVENT, MASCOT_CLOSED_EVENT, MASCOT_BEHAVIOR_EVENT, askConcierge, type MascotBehavior } from '../../lib/assistant';
import { MASCOT_ACTION_EVENT, type MascotActionDetail } from '../../lib/mascotEvents';
import { useLocale } from '../../context/LocaleContext';
import { useBotState, useMascotConfigReady } from '../../lib/botStore';
import { isSoundEnabled, playChirp, unlockSound } from '../../lib/mascotSound';

const GREETING_KEY = 'birdlovers.mascot.3d-greeted';
// Two greetings closer together than this read as one machine-gun burst.
const ROUTE_GREETING_COOLDOWN_MS = 6000;
// Pointer events fire far faster than the bird needs; sample them on a cadence.
const POINTER_SAMPLE_MS = 100;
const PAGE_LINES = ['mascot.pageLine1', 'mascot.pageLine2', 'mascot.pageLine3'];

function disposeGltfScene(root: Group): void {
  root.traverse((object) => {
    const mesh = object as typeof object & {
      geometry?: { dispose: () => void };
      material?: Material | Material[];
      isMesh?: boolean;
    };
    if (!mesh.isMesh) return;
    mesh.geometry?.dispose();
    const materials = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const material of materials) {
      for (const value of Object.values(material as Material & Record<string, unknown>)) {
        if (value && typeof value === 'object' && 'isTexture' in value) (value as Texture).dispose();
      }
      material.dispose();
    }
  });
}

/**
 * Aseel's fixed storefront launcher. Three.js and the GLB load on demand and
 * the launcher stays invisible until a real 3D frame is ready. There is no
 * fallback graphic: if the model fails, the bird is simply not shown, and the
 * floating WhatsApp button keeps its normal corner.
 */
export default function BirdBotAssistant() {
  const { pathname } = useLocation();
  const { t, lang } = useLocale();
  const bot = useBotState();
  const mascot = bot.mascot;
  const ready = useMascotConfigReady();
  const isAdmin = pathname.startsWith('/admin');
  const [threeReady, setThreeReady] = useState(false);
  const [threeFailed, setThreeFailed] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  // While a packed page hides the bird, this chip is the only way into the
  // chat: its position and pose come from the same placement rules.
  const [birdHidden, setBirdHidden] = useState(false);
  const [bubble, setBubble] = useState<string | null>(null);
  const [bubbleSide, setBubbleSide] = useState<'left' | 'right'>('right');
  const launcherRef = useRef<HTMLDivElement | null>(null);
  const positionRef = useRef({ x: 0, y: 0 });
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chatOpenRef = useRef(false);
  const reducedMotionRef = useRef(false);
  const playClipRef = useRef<(name: string) => void>(() => undefined);
  const animationFrameRef = useRef<number | null>(null);
  const renderFrameRef = useRef<(time: number) => void>(() => undefined);
  const bubbleTimerRef = useRef<number | null>(null);
  const previousPathRef = useRef(pathname);
  const gazeTargetRef = useRef({ x: 0, y: 0 });
  const facingRef = useRef(1);
  // Visible resting silhouette of the model inside its square canvas. Filled
  // from the loaded GLB; the default matches the shipped asset before load.
  const visualAnchorRef = useRef(DEFAULT_BIRD_VISUAL_ANCHOR);
  const isFlyingRef = useRef(false);
  // True only for the short anticipation beat before the shell leaves the
  // perch, when the bird is still grounded but already committed to a flight.
  const isTakingOffRef = useRef(false);
  // A ground shuffle between nearby perches: ground-level, so bubbles still
  // read but idle flourishes must wait their turn.
  const walkingRef = useRef(false);
  // The travel clip chosen for the current flight and how long is left of it,
  // so directional glides can be time-scaled to the screen path.
  const flightClipRef = useRef<string | null>(null);
  const flightMsRef = useRef(0);
  // Idle or folded rest. Touchdown and long quiet stretches fold the wings;
  // a fresh interaction opens them again.
  const restClipRef = useRef<'Idle' | 'FoldedIdle'>('Idle');
  // The chatbot lifecycle state, kept here so every clip request can be
  // weighed against it inside the shared priority table.
  const chatStateRef = useRef<string | null>(null);
  // The landing settle is brief, but it must not be cut by a blink or a cheeky
  // tail wag the instant the shell stops moving.
  const settlingRef = useRef(false);
  const gestureLastPlayedRef = useRef<Map<string, number>>(new Map());
  const demoQueueRef = useRef<string[]>([]);
  const requestTrickRef = useRef<() => void>(() => undefined);
  // Dev only: while the clip audition harness is sweeping the model, roaming
  // flights must not queue requests over the clip under test.
  const devAuditionRef = useRef(false);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressFiredRef = useRef(false);
  const greetedRoutesRef = useRef<Set<string>>(new Set());
  const lastRouteGreetingRef = useRef(0);
  // The living companion's gestures and holds. The roaming effect owns the
  // position and the flight, so JSX handlers call into these refs instead of
  // reaching across the effect boundary.
  const goHomeRef = useRef<(hold?: boolean) => boolean>(() => false);
  const dragBeginRef = useRef<(event: ReactPointerEvent<HTMLButtonElement>) => void>(() => undefined);
  const dragMoveRef = useRef<(event: ReactPointerEvent<HTMLButtonElement>) => void>(() => undefined);
  const dragEndRef = useRef<(event: ReactPointerEvent<HTMLButtonElement>) => void>(() => undefined);
  const draggingRef = useRef(false);
  // True when the page leaves no legal perch at any pose: the shell is hidden
  // rather than drawn on top of a product card.
  const perchHiddenRef = useRef(false);
  const dragSessionRef = useRef<{ pointerId: number; startX: number; startY: number; birdX: number; birdY: number } | null>(null);
  const manualHoldUntilRef = useRef(0);
  const homeHoldUntilRef = useRef(0);
  const suppressClickRef = useRef(false);
  const suppressClickTimerRef = useRef<number | null>(null);
  const lastTapRef = useRef(0);
  const singleTapTimerRef = useRef<number | null>(null);
  // Latest settings and route for effect closures that must not tear down the
  // flight loop every time an admin toggle changes.
  const settingsRef = useRef(mascot);
  settingsRef.current = mascot;
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;
  // One shared cooldown stops reward bubbles from stacking on each other. It
  // starts far in the past so the first reward of a fresh page still plays.
  const reactionAtRef = useRef(-1e9);
  // Latest translator for effect closures that must not re-subscribe (and
  // therefore must not re-arm a greeting timer) when the language changes.
  const tRef = useRef(t);
  tRef.current = t;
  // A friendly farewell should never wipe out a reward message mid-sentence, so
  // bubbles carry a rank and a deadline: chatter defers to anything meaningful.
  const bubbleUntilRef = useRef(0);
  const bubbleRankRef = useRef(0);

  const showBubble = useCallback((text: string, duration = 4200, rank = 1) => {
    if (!settingsRef.current.bubbles || perchHiddenRef.current) return;
    const now = Date.now();
    if (!shouldReplaceBubble({ now, until: bubbleUntilRef.current, rank, currentRank: bubbleRankRef.current })) return;
    bubbleUntilRef.current = Date.now() + duration;
    bubbleRankRef.current = rank;
    if (bubbleTimerRef.current !== null) window.clearTimeout(bubbleTimerRef.current);
    setBubbleSide(positionRef.current.x > window.innerWidth * 0.55 ? 'left' : 'right');
    setBubble(text);
    // Decoration never outranks travel: in the air or crouched for takeoff the
    // bubble shows but asks for no clip at all.
    const clip = bubbleClip(isFlyingRef.current || walkingRef.current, isTakingOffRef.current);
    if (clip) playClipRef.current(clip);
    bubbleTimerRef.current = window.setTimeout(() => {
      setBubble(null);
      bubbleTimerRef.current = null;
      bubbleRankRef.current = 0;
      if (!isFlyingRef.current && !isTakingOffRef.current && !chatOpenRef.current) playClipRef.current('Idle');
    }, duration);
  }, []);

  // The same event bus drives the existing chatbot and this launcher. The GLB
  // and fallback SVG share one button and therefore the same activation path.
  useEffect(() => {
    const onAsk = (): void => {
      chatOpenRef.current = true;
      setChatOpen(true);
      // Keep the greeting bubble lifecycle independent from the chat panel.
      // The launcher is hidden while the existing chat panel is open.
      // Keep the animation mixer alive for chat-state signals; the launcher is
      // visually hidden while the existing chat panel is open.
    };
    const onClosed = (): void => {
      chatOpenRef.current = false;
      setChatOpen(false);
      chatStateRef.current = null;
      // Closing the panel is a positive moment: usually the bird simply
      // resettles, only rarely with a little celebration.
      playClipRef.current(chooseChatCloseReaction(Math.random()));
      if (!document.hidden && !reducedMotionRef.current && renderFrameRef.current) {
        animationFrameRef.current = window.requestAnimationFrame(renderFrameRef.current);
      }
    };
    const onBehavior = (event: Event): void => {
      const state = (event as CustomEvent<MascotBehavior>).detail;
      if (!state) return;
      chatStateRef.current = state === 'Idle' ? null : state;
      playClipRef.current(state);
    };
    window.addEventListener(MASCOT_ASK_EVENT, onAsk);
    window.addEventListener(MASCOT_CLOSED_EVENT, onClosed);
    window.addEventListener(MASCOT_BEHAVIOR_EVENT, onBehavior);
    return () => {
      window.removeEventListener(MASCOT_ASK_EVENT, onAsk);
      window.removeEventListener(MASCOT_CLOSED_EVENT, onClosed);
      window.removeEventListener(MASCOT_BEHAVIOR_EVENT, onBehavior);
    };
  }, []);

  // Route changes are normal navigation events, not visitor profiling. Each
  // route greets at most once per session, rapid navigation is debounced, and
  // the bird stays quiet while the panel is open or it is mid-flight.
  useEffect(() => {
    if (previousPathRef.current === pathname) return;
    previousPathRef.current = pathname;
    if (pathname.startsWith('/admin') || !mascot.enabled) return;
    const now = Date.now();
    const blocked = chatOpenRef.current || isFlyingRef.current;
    if (!shouldGreetRoute({
      pathname,
      greetedRoutes: greetedRoutesRef.current,
      now,
      lastGreetedAt: lastRouteGreetingRef.current,
      cooldownMs: ROUTE_GREETING_COOLDOWN_MS,
      blocked,
    })) return;
    greetedRoutesRef.current.add(normalizeRoutePath(pathname));
    lastRouteGreetingRef.current = now;
    // A product page earns its own line: the bird is curious, not chatty.
    const onProduct = pathname.startsWith('/product/');
    showBubble(tRef.current(onProduct ? 'mascot.productChoice' : 'mascot.routeGreeting'), 3200, 2);
    playClipRef.current(onProduct ? 'Surprised' : 'Wave');
  }, [pathname, mascot.enabled, showBubble]);

  // Reward reactions, driven only by confirmed actions: a stored cart line, a
  // stored review, an inquiry the form really submitted, or a WhatsApp link the
  // visitor actually opened. Nothing here fires on a plain click.
  useEffect(() => {
    if (!ready || isAdmin || !bot.settings.enabled || !mascot.enabled) return undefined;
    const reactions = {
      cart: { line: 'mascot.cartAdd', clip: 'Happy' },
      review: { line: 'mascot.reviewThanks', clip: 'Dance' },
      whatsapp: { line: 'mascot.whatsappHelp', clip: 'Surprised' },
      inquiry: { line: 'mascot.inquirySent', clip: 'Happy' },
      newsletter: { line: 'mascot.newsletter', clip: 'TailWag' },
    } as const;
    // A reward that arrives mid-flight is held, not thrown away: it plays as
    // soon as the bird has landed. If the panel opens or the tab hides first,
    // the reaction is dropped quietly.
    let pendingKind: keyof typeof reactions | null = null;
    let retryTimer: number | null = null;
    let attempts = 0;
    const busy = (): boolean => document.hidden || chatOpenRef.current
      || isFlyingRef.current || isTakingOffRef.current || walkingRef.current;
    const flush = (): void => {
      if (!pendingKind || retryTimer !== null) return;
      if (busy()) {
        if (attempts >= 12 || chatOpenRef.current || document.hidden) {
          pendingKind = null;
          return;
        }
        attempts += 1;
        retryTimer = window.setTimeout(() => {
          retryTimer = null;
          flush();
        }, 450);
        return;
      }
      const kind = pendingKind;
      pendingKind = null;
      attempts = 0;
      reactionAtRef.current = performance.now();
      // A confirmed reward outranks greetings (rank 3), so a route change or a
      // friendly hello cannot replace it mid-sentence.
      showBubble(tRef.current(reactions[kind].line), 3400, 3);
      if (settingsRef.current.rewardAnimations) playClipRef.current(reactions[kind].clip);
    };
    const react = (kind: keyof typeof reactions): void => {
      if (performance.now() - reactionAtRef.current < 9000) return;
      pendingKind = kind;
      attempts = 0;
      flush();
    };
    const onMascotAction = (event: Event): void => {
      const detail = (event as CustomEvent<MascotActionDetail>).detail;
      if (detail?.kind === 'cart-add') react('cart');
      else if (detail?.kind === 'review-submit') react('review');
    };
    const onAnalytics = (event: Event): void => {
      const detail = (event as CustomEvent<{ event?: string }>).detail;
      if (detail?.event === 'whatsapp_click' || detail?.event === 'phone_click') react('whatsapp');
      else if (detail?.event === 'inquiry_submit') react('inquiry');
      else if (detail?.event === 'newsletter_subscribe') react('newsletter');
    };
    window.addEventListener(MASCOT_ACTION_EVENT, onMascotAction);
    window.addEventListener('pawnest:analytics', onAnalytics);
    return () => {
      window.removeEventListener(MASCOT_ACTION_EVENT, onMascotAction);
      window.removeEventListener('pawnest:analytics', onAnalytics);
      if (retryTimer !== null) window.clearTimeout(retryTimer);
    };
  }, [ready, isAdmin, bot.settings.enabled, mascot.enabled, showBubble]);

  // Preserve the existing greeting/chatter settings without sending the bird
  // flying around the page. The launcher stays in one predictable position.
  // The first welcome is armed only after the real GLB has rendered; otherwise
  // the old timer could consume the session flag before Wave can be played.
  useEffect(() => {
    if (!ready || isAdmin || !bot.settings.enabled || !mascot.enabled || chatOpen) return;
    let greeted = false;
    try {
      greeted = window.sessionStorage.getItem(GREETING_KEY) === '1';
    } catch {
      greeted = false;
    }

    let greetingTimer: number | null = null;
    if (shouldStartInitialGreeting({
      enabled: mascot.greet,
      modelReady: threeReady,
      alreadyGreeted: greeted,
      failed: threeFailed,
    })) {
      greetingTimer = window.setTimeout(() => {
        if (document.hidden || chatOpenRef.current || reducedMotionRef.current) return;
        // Show the existing welcome bubble first; its Talk request has lower
        // priority, so the following Wave remains the visible greeting gesture.
        showBubble(tRef.current('mascot.welcome'), 5200, 2);
        playClipRef.current('Wave');
        try {
          window.sessionStorage.setItem(GREETING_KEY, '1');
        } catch {
          // Storage is optional; the greeting still works in private contexts.
        }
      }, 900);
    }

    let chatterTimer: number | null = null;
    if (mascot.chatter) {
      const delay = Math.max(20000, mascot.chatterSeconds * 1000);
      chatterTimer = window.setInterval(() => {
        if (!document.hidden && !chatOpenRef.current) {
          showBubble(tRef.current(PAGE_LINES[Math.floor(Math.random() * PAGE_LINES.length)]), 3600);
        }
      }, delay);
    }
    return () => {
      if (greetingTimer !== null) window.clearTimeout(greetingTimer);
      if (chatterTimer !== null) window.clearInterval(chatterTimer);
    };
  }, [ready, isAdmin, bot.settings.enabled, mascot.enabled, mascot.greet, mascot.chatter, mascot.chatterSeconds, chatOpen, pathname, showBubble, threeReady, threeFailed]);


  // Main-style roaming: the 3D launcher follows the same curved edge-to-edge
  // flights, visitor awareness, scroll response and Peekaboo rhythm as the
  // original SVG mascot. Only the shell moves; the existing GLB/chat stay intact.
  useEffect(() => {
    if (!ready || isAdmin || !bot.settings.enabled || !mascot.enabled || chatOpen) return;
    // Nothing moves or measures before the model has produced a real frame.
    // A failed load keeps the launcher hidden for good.
    if (!threeReady || threeFailed) return;
    const el = launcherRef.current;
    if (!el) return;

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const companionEnv = (): { lang: string; systemReducedMotion: boolean; viewportWidth: number } => ({
      lang,
      systemReducedMotion: motionQuery.matches,
      viewportWidth: window.innerWidth,
    });
    const mountPolicy = resolveBirdPolicy(settingsRef.current, companionEnv());
    // "Static" reduced motion keeps the bird parked and purely visual; the
    // "gentle" mode still runs placement and drag but never travels.
    if (mountPolicy.staticMode) return;

    type Point = { x: number; y: number };
    type Flight = {
      from: Point;
      to: Point;
      control: Point;
      start: number;
      duration: number;
      airborne: boolean;
      mode: 'fly' | 'walk';
      travelClip: string;
      flapUntil: number;
    };
    let x = window.innerWidth - 102;
    let y = Math.max(70, window.innerHeight - 196);
    let flight: Flight | null = null;
    let raf = 0;
    // Let the perched default stay calm before autonomous roaming starts.
    let nextHopAt = performance.now() + Math.max(
      12000,
      resolveBirdPolicy(settingsRef.current, companionEnv()).moveIntervalMs,
    );
    let peekReturnAt = 0;
    let peekActive = false;
    let facing = -1;
    let pointer: Point | null = null;
    let lastPointerReaction = 0;
    let lastPointerSample = Number.NaN;
    let scrollTimer: number | null = null;
    let landingTimer: number | null = null;
    let isScrolling = false;
    let disposed = false;

    const size = (): number => el.getBoundingClientRect().width || (window.innerWidth < 640 ? 76 : 96);
    const laneY = (index: number): number => {
      const min = window.innerWidth < 640 ? 70 : 84;
      const max = Math.max(min, window.innerHeight - size() - (window.innerWidth < 640 ? 96 : 28));
      return Math.round(Math.max(min, Math.min(max, window.innerHeight * [0.2, 0.42, 0.64, 0.78][index])));
    };

    // CSS safe-area insets are not exposed to JS, so a hidden probe reads them.
    // The perch and the flight bounds then clear notches and home indicators.
    const readSafeInsets = (): { top: number; right: number; bottom: number; left: number } => {
      const probe = document.createElement('div');
      probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;'
        + 'padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);';
      document.body.appendChild(probe);
      const style = window.getComputedStyle(probe);
      const result = {
        top: parseFloat(style.paddingTop) || 0,
        right: parseFloat(style.paddingRight) || 0,
        bottom: parseFloat(style.paddingBottom) || 0,
        left: parseFloat(style.paddingLeft) || 0,
      };
      probe.remove();
      return result;
    };
    let insets = readSafeInsets();
    const safeMargins = () => ({
      horizontal: 16 + Math.max(insets.left, insets.right),
      top: (window.innerWidth < 640 ? 112 : 124) + insets.top,
      bottom: (window.innerWidth < 640 ? 116 : 108) + insets.bottom,
    });
    // Two different kinds of "do not go there".
    // - controls: a path may not cross them, or the bird would sit over a
    //   button the visitor is trying to press.
    // - content: product cards, imagery and forms. Flying over them is natural;
    //   landing on them is not, so they only constrain the destination.
    const CONTROL_SELECTOR = 'header, nav, footer, form, button, a[href], [role="button"], [role="dialog"]';
    const CONTENT_SELECTOR = 'main article, main img, [data-birdbot-avoid]';
    const PERCH_SELECTOR = '[data-birdbot-perch]';
    const rectsFor = (selector: string) => Array.from(
      document.querySelectorAll<HTMLElement>(selector),
    ).flatMap((element) => {
      if (element.closest('.birdbot-launcher, .birdbot-mini') || element.getAttribute('aria-hidden') === 'true') return [];
      const style = window.getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0 || rect.width === 0 || rect.height === 0) return [];
      if (rect.right <= 0 || rect.bottom <= 0 || rect.left >= window.innerWidth || rect.top >= window.innerHeight) return [];
      return [{
        left: rect.left,
        top: rect.top,
        right: rect.right,
        bottom: rect.bottom,
        visitBar: Boolean(element.closest('[data-floating-visit="true"]')),
      }];
    });
    // One measurement per layout change instead of a full getComputedStyle sweep
    // on every flight candidate and every two-second guard tick.
    const buildScene = (key: string) => ({
      key,
      at: performance.now(),
      controlRects: rectsFor(CONTROL_SELECTOR),
      contentRects: rectsFor(CONTENT_SELECTOR),
    });
    let sceneCache: ReturnType<typeof buildScene> | null = null;
    const scene = () => {
      const key = `${Math.round(window.scrollX)}:${Math.round(window.scrollY)}:${window.innerWidth}:${window.innerHeight}`;
      if (sceneCache && sceneCache.key === key && performance.now() - sceneCache.at < 1200) return sceneCache;
      sceneCache = buildScene(key);
      return sceneCache;
    };
    const visibleControlRects = () => scene().controlRects;
    const visibleContentRects = () => scene().contentRects;
    const hasOpenOverlay = (): boolean => {
      const dialog = document.querySelector('[role="dialog"], [aria-modal="true"]');
      return Boolean(dialog && !dialog.closest('.birdbot-launcher'));
    };
    const isFormFocused = (): boolean => {
      const active = document.activeElement;
      return active instanceof HTMLElement && active.matches(
        'input:not([type="checkbox"]):not([type="radio"]), textarea, select, [contenteditable="true"]',
      );
    };
    const currentPolicy = () => resolveBirdPolicy(settingsRef.current, companionEnv());
    const activeCorner = (): ReturnType<typeof resolveBirdPolicy>['corner'] => currentPolicy().corner;
    const layoutViewportWidth = (): number => document.documentElement.clientWidth || window.innerWidth;
    const isMobileCornerAnchored = (): boolean => isMobileViewport(window.innerWidth);
    // The live WhatsApp button rectangle carries the real RTL, safe-area and
    // responsive placement; no hardcoded screen-size offsets are needed.
    const whatsappRect = () => {
      const button = document.querySelector<HTMLElement>('[data-floating-visit="true"] a[href*="wa.me"]');
      if (!button) return undefined;
      const rect = button.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return undefined;
      return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
    };
    const visualAnchor = () => visualAnchorRef.current ?? DEFAULT_BIRD_VISUAL_ANCHOR;
    // The floating visit bar (WhatsApp button and the Book a Visit pill that
    // expands beside it) sits under the bird's transparent foot band, so it is
    // the designated perch and does not block resting checks. A departing path
    // ignores only visit-bar controls already under its starting canvas.
    const pathObstaclesFrom = (from: Point) => visibleControlRects().filter((rect) => (
      !rect.visitBar || !rectsOverlap(from, size(), [rect], LANDING_CLEARANCE.control)
    ));
    // Content already under the resting bird (the hero image behind the home
    // perch) cannot be avoided by a hop from there; everything else still is.
    const contentRectsFrom = (from: Point) => visibleContentRects().filter(
      (rect) => !rectsOverlap(from, size(), [rect], LANDING_CLEARANCE.content),
    );
    const mobileAnchorPoint = (bird = baseBirdSize()): Point => mobileHomeCornerPoint({
      corner: activeCorner(),
      viewportWidth: layoutViewportWidth(),
      viewportHeight: window.innerHeight,
      birdSize: bird,
      insets,
      visual: visualAnchor(),
      whatsappRect: whatsappRect(),
    });
    const desktopCornerAnchorPoint = (bird = baseBirdSize()): Point => perchedHomePoint({
      corner: activeCorner(),
      viewportWidth: layoutViewportWidth(),
      viewportHeight: window.innerHeight,
      birdSize: bird,
      insets,
      visual: visualAnchor(),
      whatsappRect: whatsappRect(),
    });
    const isPointInActiveCornerBand = (point: Point, bird: number, vw: number, corner: ReturnType<typeof activeCorner>): boolean => (
      corner === 'bottom-left' ? point.x + bird <= vw * 0.45 : point.x >= vw * 0.55
    );
    const isControlClear = (point: Point, bird = size()): boolean => (
      !rectsOverlap(
        point,
        bird,
        visibleControlRects().filter((rect) => !rect.visitBar),
        LANDING_CLEARANCE.control,
      )
    );
    /** Why a new autonomous move must wait, or null when it may start. */
    const blockedNow = (now: number): string | null => {
      const policy = currentPolicy();
      return birdBlockedReason({
        now,
        hidden: document.hidden,
        chatOpen: chatOpenRef.current,
        dragging: draggingRef.current,
        manualHoldUntil: manualHoldUntilRef.current,
        homeHoldUntil: homeHoldUntilRef.current,
        checkout: pathnameRef.current.startsWith('/cart'),
        dialog: hasOpenOverlay(),
        formFocused: isFormFocused(),
        autonomous: policy.autonomous,
        mobile: policy.mobile,
        mobileMovement: settingsRef.current.mobileMovement,
        staticMode: policy.staticMode,
      });
    };
    /**
     * A point is a legal landing when nothing important occupies it. Turning
     * off "avoid content" only relaxes the graze margin; a card still blocks a
     * landing, because covering one is never allowed.
     */
    const landingClear = (point: Point, contentRects = visibleContentRects()): boolean => {
      const bird = size();
      const contentClearance = settingsRef.current.avoidContent === false ? 0 : LANDING_CLEARANCE.content;
      return !rectsOverlap(point, bird, visibleControlRects(), LANDING_CLEARANCE.control)
        && !rectsOverlap(point, bird, contentRects, contentClearance);
    };
    /**
     * Closest clear point on a coarse grid. The search is a pure, unit-tested
     * helper; this wrapper only feeds it the live viewport and measured rects.
     */
    const nearestClearPoint = (
      requested: Point,
      margins: ReturnType<typeof safeMargins>,
      contentRects = visibleContentRects(),
    ): Point | null => findNearestClearPoint(requested, {
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      birdSize: size(),
      margins,
      controlRects: visibleControlRects(),
      contentRects,
    });
    // The CSS size the shell would have at this viewport, before any dense-page
    // pose shrink is applied. Clearing the inline size lets the media queries
    // speak again, so a widened window can grow the bird back.
    const baseBirdSize = (): number => {
      el.style.width = '';
      el.style.height = '';
      const measured = el.getBoundingClientRect().width;
      return Math.round(measured) || (window.innerWidth < 640 ? 76 : 96);
    };
    /**
     * The home perch, shrunk when the page leaves no room for the full shell.
     * Writes the chosen pose to the launcher so every later measurement (flight
     * paths, guard checks, bubbles) uses the same footprint.
     */
    let perchHidden = false;
    /**
     * Park the hidden-state chat chip under the same no-overlap rules as the
     * bird. It is smaller than every bird pose, so a gutter that cannot hold
     * the shell can still hold the way into the chat. When the page offers no
     * legal pixel at all the chip is withdrawn rather than laid over a card.
     */
    /** Hide the shell entirely when no legal perch exists, and restore it later. */
    const setPerchHidden = (hidden: boolean): void => {
      perchHidden = hidden;
      perchHiddenRef.current = hidden;
      el.style.visibility = hidden ? 'hidden' : '';
      el.setAttribute('aria-hidden', hidden ? 'true' : 'false');
      setBirdHidden(hidden);
      // No mini launcher icon or replacement graphic: the bird is simply hidden.
    };
    /**
     * The home perch, shrunk when the page leaves no room for the full shell.
     * Never returns an overlapping spot: if every pose in every gutter is
     * blocked, the launcher is hidden and `hidden` is true.
     */
    const perchAtHome = (): { point: Point; hidden: boolean } => {
      const policy = resolveBirdPolicy(settingsRef.current, companionEnv());
      const bird = baseBirdSize();
      // On mobile viewports the bird stays strictly anchored to its active
      // reading-direction corner above WhatsApp and must never vanish because
      // page cards or floating controls share a narrow viewport.
      if (isMobileCornerAnchored()) {
        const point = mobileAnchorPoint(bird);
        el.style.width = '';
        el.style.height = '';
        setPerchHidden(false);
        return { point, hidden: false };
      }
      const vw = layoutViewportWidth();
      const margins = safeMargins();
      // A page-declared perch always wins over the generic corner, but never
      // over the rule that a product card is not a landing pad.
      const preferred = perchPointsFrom(rectsFor(PERCH_SELECTOR), bird, policy.corner);
      const options = {
        viewportWidth: vw,
        viewportHeight: window.innerHeight,
        birdSize: bird,
        margins,
        controlRects: visibleControlRects(),
        contentRects: visibleContentRects(),
        corner: policy.corner,
        insets,
        preferred,
      };
      let perch;
      if (policy.defaultCorner) {
        // A legal page-declared perch always wins over the default corner.
        const declared = preferred
          .map((candidate) => clampBirdPoint(
            candidate, vw, window.innerHeight, bird, margins.horizontal, margins.top, margins.bottom,
          ))
          .find((candidate) => isLandingClear(candidate, bird, options.controlRects, options.contentRects));
        if (declared) {
          perch = { point: declared, scale: 1, birdSize: bird, hidden: false };
        } else {
          const regular = findPerch({ ...options, scales: [1] });
          if (regular.hidden) {
            const home = desktopCornerAnchorPoint(bird);
            perch = { point: home, scale: 1, birdSize: bird, hidden: false };
          } else {
            const home = desktopCornerAnchorPoint(bird);
            // The default home is the exact WhatsApp perch: the visible feet
            // touch the button's top edge. Another control over that corner
            // falls back to the legal spot found above.
            perch = isControlClear(home, bird)
              ? { point: home, scale: 1, birdSize: bird, hidden: false }
              : regular;
          }
        }
      } else {
        // Without a preferred home, the bird settles wherever it already is
        // and only moves if that spot has become illegal.
        const near = findNearestClearPoint({ x, y }, {
          ...options,
          step: Math.max(16, Math.round(bird * 0.2)),
        });
        perch = near && isLandingClear(near, bird, options.controlRects, options.contentRects)
          ? { point: near, scale: 1, birdSize: bird, hidden: false }
          : { point: desktopCornerAnchorPoint(bird), scale: 1, birdSize: bird, hidden: false };
      }
      // Fixed size: never shrink. The full configured size is used; if it
      // cannot fit safely the bird is hidden instead.
      el.style.width = '';
      el.style.height = '';
      setPerchHidden(false);
      return { point: perch.point, hidden: false };
    };
    type SafeFlight = { to: Point; control: Point };
    // Pick the nearest alternative landing spot whose arc stays clear of page
    // controls, so a hop never parks the bird on top of a button.
    const safeFlightTo = (
      from: Point,
      requested: Point,
      margins: ReturnType<typeof safeMargins>,
      verticalDirection?: 'up' | 'down',
    ): SafeFlight | null => {
      const bird = size();
      const width = window.innerWidth;
      const height = window.innerHeight;
      const step = bird + 28;
      const inward = requested.x < width / 2 ? 1 : -1;
      const vertical = verticalDirection === 'up' ? -1 : 1;
      const offsets = verticalDirection
        ? [{ x: 0, y: 0 }, { x: 0, y: vertical * step }, { x: 0, y: vertical * step * 2 }]
        : [
          { x: 0, y: 0 }, { x: 0, y: -step }, { x: 0, y: step },
          { x: inward * step, y: 0 }, { x: -inward * step, y: 0 },
          { x: inward * step * 2, y: 0 },
          { x: inward * step, y: -step }, { x: inward * step, y: step },
          { x: 0, y: -step * 2 }, { x: 0, y: step * 2 },
        ];
      const candidates: Point[] = [];
      for (const offset of offsets) {
        const point = clampToCornerZone(
          { x: requested.x + offset.x, y: requested.y + offset.y },
          activeCorner(), width, height, bird, margins,
        );
        if (!candidates.some((candidate) => Math.hypot(candidate.x - point.x, candidate.y - point.y) < 1)) candidates.push(point);
      }

      const obstacles = pathObstaclesFrom(from);
      const content = contentRectsFrom(from);
      for (const to of candidates) {
        const dy = to.y - from.y;
        if (verticalDirection && (verticalDirection === 'up' ? dy >= -24 : dy <= 24)) continue;
        if (Math.hypot(to.x - from.x, dy) < 24 || !isBirdPointClear(to, bird, obstacles, 12)) continue;
        if (!isBirdPointClear(to, bird, content, 4)) continue;
        const midpointX = (from.x + to.x) / 2;
        const controls = [
          ...[facing, -facing].map((side) => getBirdSafeArcControl(
            from, to, width, height, bird, side, margins.horizontal, margins.top, margins.bottom,
          )),
          clampToCornerZone({ x: midpointX, y: margins.top }, activeCorner(), width, height, bird, margins),
          clampToCornerZone({ x: midpointX, y: height - bird - margins.bottom }, activeCorner(), width, height, bird, margins),
        ];
        for (const control of controls) {
          if (isBirdPathClear(from, to, control, bird, obstacles, 12)) return { to, control };
        }
      }
      // Nothing tidy worked: find the nearest genuinely empty spot and accept a
      // flight that passes over content (never lands on it).
      const gridRaw = nearestClearPoint(requested, margins, content);
      const grid = gridRaw ? clampToCornerZone(gridRaw, activeCorner(), width, height, bird, margins) : null;
      // `nearestClearPoint` may return a least-overlap fallback on a packed
      // page; that is acceptable for a flight path, never for a landing.
      if (grid && isBirdPointClear(grid, bird, content, 4)) {
        const dy = grid.y - from.y;
        const travels = Math.hypot(grid.x - from.x, dy) >= 24;
        const directionOk = !verticalDirection || (verticalDirection === 'up' ? dy < -24 : dy > 24);
        if (travels && directionOk) {
          const midpoint = { x: (from.x + grid.x) / 2, y: (from.y + grid.y) / 2 };
          const arcs = [
            ...[facing, -facing].map((side) => getBirdSafeArcControl(
              from, grid, width, height, bird, side, margins.horizontal, margins.top, margins.bottom,
            )),
            { x: midpoint.x, y: Math.max(margins.top, midpoint.y - bird) },
          ];
          for (const control of arcs) {
            if (isBirdPathClear(from, grid, control, bird, obstacles, 12)) return { to: grid, control };
          }
        }
      }
      return null;
    };
    const place = (): void => {
      // Never write a NaN position: an invalid style is ignored by the browser
      // and would freeze the shell at its last drawn spot.
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      el.style.insetInlineEnd = 'auto';
      el.style.bottom = 'auto';
      el.style.left = String(x) + 'px';
      el.style.top = String(y) + 'px';
      el.style.transform = 'translate3d(0, 0, 0)';
      // Transparent canvas below the feet must not intercept clicks meant for
      // the WhatsApp button that sits directly below it.
      const footInset = `${(visualAnchor().feetInset * size()).toFixed(2)}px`;
      if (el.style.getPropertyValue('--birdbot-foot-inset') !== footInset) {
        el.style.setProperty('--birdbot-foot-inset', footInset);
      }
      positionRef.current = { x, y };
    };
    const flyTo = (
      requestedTarget: Point,
      duration: number,
      controlPoint?: Point,
      preserveFacing = false,
      travelClip = 'Fly',
    ): void => {
      let to = clampToCornerZone(requestedTarget, activeCorner(), window.innerWidth, window.innerHeight, size(), safeMargins());
      const from = { x, y };
      let dx = to.x - x;
      let dy = to.y - y;
      const distance = Math.hypot(dx, dy) || 1;
      const arc = (Math.random() * 2 - 1) * Math.min(135, 38 + distance * 0.22);
      let control = controlPoint ?? {
        x: (from.x + to.x) / 2 - (dy / distance) * arc,
        y: (from.y + to.y) / 2 + (dx / distance) * arc,
      };
      control = clampToCornerZone(control, activeCorner(), window.innerWidth, window.innerHeight, size(), safeMargins());
      // Never route the bird through a control the visitor may be about to press.
      const obstacles = pathObstaclesFrom(from);
      const content = contentRectsFrom(from);
      if (!landingClear(to, content) || !isBirdPathClear(from, to, control, size(), obstacles, 12)) {
        const safePath = safeFlightTo(from, to, safeMargins());
        if (!safePath) {
          nextHopAt = performance.now() + 2500;
          return;
        }
        to = safePath.to;
        control = safePath.control;
        dx = to.x - x;
        dy = to.y - y;
      }
      // Anticipation first: the shell holds still for a moment in a crouch,
      // then the wings take over once it actually leaves the ground.
      demoQueueRef.current.length = 0;
      flight = {
        from,
        to,
        control,
        start: performance.now() + flightTakeoffMs(Math.random()),
        duration: flightDuration(Math.hypot(dx, dy), duration, Math.random()),
        airborne: false,
        mode: 'fly',
        travelClip,
        flapUntil: 0,
      };
      if (!preserveFacing) {
        facing = directionFromDelta(dx, facing);
        facingRef.current = facing;
      }
      isFlyingRef.current = false;
      isTakingOffRef.current = true;
      playClipRef.current('Hop');
    };
    const landing = (): Point => {
      const margins = safeMargins();
      const base = getBirdCornerPoint(
        activeCorner(), window.innerWidth, window.innerHeight, size(), margins.horizontal, margins.top, margins.bottom,
      );
      // Small jitter inside the corner zone, never across the screen.
      const jitterX = (Math.random() * 2 - 1) * 24;
      const jitterY = (Math.random() * 2 - 1) * 18;
      return clampToCornerZone(
        { x: base.x + jitterX, y: base.y + jitterY },
        activeCorner(), window.innerWidth, window.innerHeight, size(), margins,
      );
    };
    // The bird stays in its selected corner: corner travel only targets the
    // active corner, never another corner.
    const cornerTarget = (): Point => {
      const margins = safeMargins();
      return getBirdCornerPoint(
        activeCorner(), window.innerWidth, window.innerHeight, size(), margins.horizontal, margins.top, margins.bottom,
      );
    };
    const flyToCorner = (): void => {
      const margins = safeMargins();
      const path = safeFlightTo({ x, y }, cornerTarget(), margins);
      if (!path) {
        nextHopAt = performance.now() + 2500;
        return;
      }
      // The glide comes from where the bird actually lands, not from where the
      // corner was requested: a safety detour can change the final corner.
      const corner = cornerFromPoint(path.to, window.innerWidth, window.innerHeight, size());
      flyTo(path.to, 1750 + Math.random() * 650, path.control, false, glideClipForCorner(corner));
    };
    // A short shuffle along the same perch lane. Walk's tracks are an in-place
    // cycle, so the shell carries the distance while the legs step.
    const walkTo = (target: Point): void => {
      const to = clampToCornerZone(target, activeCorner(), window.innerWidth, window.innerHeight, size(), safeMargins());
      const from = { x, y };
      const dx = to.x - x;
      const dy = to.y - y;
      const distance = Math.hypot(dx, dy);
      const midpoint = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
      if (distance < 24 || !isBirdPathClear(from, to, midpoint, size(), pathObstaclesFrom(from), 12)) {
        nextHopAt = performance.now() + 2500;
        return;
      }
      facing = directionFromDelta(dx, facing);
      facingRef.current = facing;
      isFlyingRef.current = false;
      isTakingOffRef.current = false;
      walkingRef.current = true;
      flightClipRef.current = 'Walk';
      demoQueueRef.current.length = 0;
      flight = {
        from,
        to,
        control: midpoint,
        start: performance.now(),
        duration: walkDuration(distance),
        airborne: true,
        mode: 'walk',
        travelClip: 'Walk',
        flapUntil: 0,
      };
      playClipRef.current('Walk');
    };
    const nearbyPerch = (): Point => {
      const margins = safeMargins();
      const direction = Math.random() < 0.5 ? -1 : 1;
      return clampToCornerZone(
        { x: x + direction * (30 + Math.random() * 40), y: y + (Math.random() * 20 - 10) },
        activeCorner(), window.innerWidth, window.innerHeight, size(), margins,
      );
    };
    const flyVertical = (): void => {
      const margins = safeMargins();
      let direction: 'up' | 'down' = Math.random() < 0.5 ? 'up' : 'down';
      const from = { x, y };
      const findVerticalPath = (travel: 'up' | 'down'): SafeFlight | null => {
        const requested = clampToCornerZone(getBirdVerticalGlideTarget(
          from, travel, window.innerWidth, window.innerHeight, size(), (Math.random() * 2 - 1) * 30,
          margins.horizontal, margins.top, margins.bottom,
        ), activeCorner(), window.innerWidth, window.innerHeight, size(), margins);
        return safeFlightTo(from, requested, margins, travel);
      };
      let path = findVerticalPath(direction);
      if (!path) {
        direction = direction === 'up' ? 'down' : 'up';
        path = findVerticalPath(direction);
      }
      if (!path) {
        nextHopAt = performance.now() + 2500;
        return;
      }
      flyTo(path.to, 1250 + Math.random() * 500, path.control, true, glideClipForVertical(direction));
    };
    const finishFlight = (now: number): void => {
      const wasWalking = flight?.mode === 'walk';
      flight = null;
      isFlyingRef.current = false;
      isTakingOffRef.current = false;
      walkingRef.current = false;
      flightClipRef.current = null;
      activityReturnLock = false;
      // Touchdown: play the one-shot fold settle, then rest folded. A ground
      // shuffle needs no landing beat, it simply settles where it stopped.
      restClipRef.current = 'FoldedIdle';
      playClipRef.current(wasWalking ? 'Idle' : 'FoldSettle');
      // One quiet beat after the settle before any warm flourish, so the bird
      // is not already gesturing while the shell is still easing to a stop.
      if (!wasWalking) {
        if (landingTimer !== null) window.clearTimeout(landingTimer);
        landingTimer = window.setTimeout(() => {
          landingTimer = null;
          if (disposed || isFlyingRef.current || isTakingOffRef.current || chatOpenRef.current || document.hidden) return;
          playClipRef.current('Happy');
        }, Math.max(landingSettleMs(Math.random()), 980));
      }
      if (peekActive) {
        showBubble(tRef.current('mascot.peekaboo'), 2400);
        peekReturnAt = now + 1900;
      } else {
        // The admin's roam interval is the centre of the band; dwell is the
        // minimum rest after touchdown and the intensity scales both.
        const policy = currentPolicy();
        nextHopAt = now + Math.max(
          policy.dwellMs,
          intensityDelay(nextMoveDelay(policy.moveIntervalMs, Math.random()), policy.intensity, 'travel'),
        );
      }
    };
    const frame = (now: number): void => {
      if (disposed || document.hidden) {
        raf = window.requestAnimationFrame(frame);
        return;
      }
      if (perchHidden) {
        // Nothing to animate while the shell is hidden, but keep the loop
        // scheduled so an unhidden perch resumes in the same frame budget.
        raf = window.requestAnimationFrame(frame);
        return;
      }
      if (flight) {
        const current = flight;
        const elapsed = now - current.start;
        if (current.mode === 'fly' && !current.airborne && elapsed >= 0) {
          current.airborne = true;
          isTakingOffRef.current = false;
          isFlyingRef.current = true;
          // A short active wing burst carries the climb, then the flight
          // resolves into the directional glide chosen for this trip.
          flightClipRef.current = 'Flap';
          current.flapUntil = now + flapBurstMs(current.duration);
          playClipRef.current('Flap');
        }
        if (current.mode === 'fly' && current.airborne && now >= current.flapUntil && flightClipRef.current === 'Flap') {
          flightClipRef.current = current.travelClip;
          flightMsRef.current = Math.max(400, current.duration - (now - current.start));
          playClipRef.current(current.travelClip);
        }
        const t = Math.max(0, Math.min(1, elapsed / current.duration));
        const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        const inv = 1 - eased;
        x = inv * inv * current.from.x + 2 * inv * eased * current.control.x + eased * eased * current.to.x;
        y = inv * inv * current.from.y + 2 * inv * eased * current.control.y + eased * eased * current.to.y;
        place();
        if (t >= 1) finishFlight(now);
      } else if (peekReturnAt && now >= peekReturnAt) {
        peekReturnAt = 0;
        peekActive = false;
        flyTo(landing(), 1300);
      } else if (!isScrolling && now >= nextHopAt) {
        const policy = currentPolicy();
        if (perchHidden || blockedNow(now) || !policy.travel || isMobileCornerAnchored()) {
          // A hold, an overlay, a form, a hidden tab or "autonomous off" all
          // pause new flights without tearing down the placement.
          nextHopAt = now + 2500;
        } else if (window.innerWidth >= 640 && Math.random() < 0.2) {
          peekActive = true;
          flyTo(cornerTarget(), 1800);
        } else {
          const style = Math.random();
          if (style < 0.22) flyToCorner();
          else if (style < 0.44) flyVertical();
          else if (style < 0.7) {
            // A nearby perch is a chance for a little walk instead of a flight.
            const target = nearbyPerch();
            if (shouldWalkTo(Math.hypot(target.x - x, target.y - y), Math.random())) walkTo(target);
            else flyTo(target, 1500 + Math.random() * 700);
          } else flyTo(landing(), 2100 + Math.random() * 900);
        }
      }

      const bounds = el.getBoundingClientRect();
      if (pointer && Math.hypot(pointer.x - (bounds.left + bounds.width / 2), pointer.y - (bounds.top + bounds.height / 2)) < 145 &&
          now - lastPointerReaction > 10000) {
        lastPointerReaction = now;
        showBubble(tRef.current('mascot.hover'), 2300);
        playClipRef.current('Happy');
      }
      el.style.setProperty('--bird-facing', String(facing));
      raf = window.requestAnimationFrame(frame);
    };

    let lastActivityPoint: Point | null = null;
    let activityReturnLock = false;
    /**
     * A deliberate double-tap / desk command: cancel the exploration and settle
     * at home for the configured hold. Unlike the old mid-flight click rule,
     * this never opens the chat.
     */
    const goHome = (hold = true): boolean => {
      if (disposed) return false;
      const policy = currentPolicy();
      const target = perchAtHome();
      flight = null;
      isFlyingRef.current = false;
      isTakingOffRef.current = false;
      walkingRef.current = false;
      flightClipRef.current = null;
      activityReturnLock = false;
      manualHoldUntilRef.current = 0;
      homeHoldUntilRef.current = hold
        ? holdUntil(performance.now(), settingsRef.current.doubleTapHoldSeconds)
        : 0;
      if (!target.hidden) {
        const distance = Math.hypot(target.point.x - x, target.point.y - y);
        if (distance > 40 && landingClear(target.point)) {
          flyTo(target.point, Math.max(800, policy.slideMs), undefined, true);
        } else {
          x = target.point.x;
          y = target.point.y;
          place();
          restClipRef.current = 'FoldedIdle';
          playClipRef.current('FoldSettle');
        }
      }
      nextHopAt = Math.max(performance.now() + 1200, homeHoldUntilRef.current);
      return true;
    };
    goHomeRef.current = goHome;

    const beginDrag = (event: ReactPointerEvent<HTMLButtonElement>): void => {
      if (!settingsRef.current.dragEnabled || chatOpenRef.current || disposed || !event.isPrimary) return;
      dragSessionRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        birdX: x,
        birdY: y,
      };
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        /* older browsers keep the button handlers working */
      }
    };
    const moveDrag = (event: ReactPointerEvent<HTMLButtonElement>): void => {
      const session = dragSessionRef.current;
      if (!session || session.pointerId !== event.pointerId) return;
      const dx = event.clientX - session.startX;
      const dy = event.clientY - session.startY;
      if (!draggingRef.current) {
        if (pointerGesture(dx, dy) !== 'drag') return;
        draggingRef.current = true;
        flight = null;
        isFlyingRef.current = false;
        isTakingOffRef.current = false;
        walkingRef.current = false;
        flightClipRef.current = null;
        document.body.style.userSelect = 'none';
        el.style.touchAction = 'none';
      }
      event.preventDefault();
      const bird = size();
      const margins = safeMargins();
      const zone = cornerZoneBounds(activeCorner(), window.innerWidth, window.innerHeight, bird, margins);
      x = Math.round(Math.min(Math.max(session.birdX + dx, zone.minX), zone.maxX));
      y = Math.round(Math.min(Math.max(session.birdY + dy, zone.minY), zone.maxY));
      place();
      suppressClickRef.current = true;
    };
    const endDrag = (event: ReactPointerEvent<HTMLButtonElement>): void => {
      const session = dragSessionRef.current;
      if (!session || session.pointerId !== event.pointerId) return;
      dragSessionRef.current = null;
      try {
        event.currentTarget.releasePointerCapture(event.pointerId);
      } catch {
        /* ignore */
      }
      document.body.style.userSelect = '';
      el.style.touchAction = '';
      if (!draggingRef.current) return;
      draggingRef.current = false;
      const bird = size();
      // Snap the manual drop to the nearest clear perch: the visitor chooses
      // the area, the safety rules choose the exact pixel.
      const margins = safeMargins();
      const dropContent = contentRectsFrom({ x: session.birdX, y: session.birdY });
      const targetRaw = findNearestClearPoint({ x, y }, {
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        birdSize: bird,
        margins,
        controlRects: visibleControlRects(),
        contentRects: dropContent,
        step: Math.max(16, Math.round(bird * 0.2)),
      });
      const target = targetRaw ? clampToCornerZone(targetRaw, activeCorner(), window.innerWidth, window.innerHeight, bird, margins) : null;
      if (target && isLandingClear(target, bird, visibleControlRects(), dropContent)) {
        x = target.x;
        y = target.y;
        place();
      } else if (isMobileCornerAnchored()) {
        // Never hide the mobile bird on a failed drop; return to the extreme
        // corner perch cleanly above WhatsApp.
        const fallback = mobileAnchorPoint(bird);
        x = fallback.x;
        y = fallback.y;
        setPerchHidden(false);
        place();
      } else {
        // Dropped somewhere with no legal pixel nearby: hide rather than leave
        // the bird resting on a card.
        setPerchHidden(true);
      }
      manualHoldUntilRef.current = holdUntil(performance.now(), settingsRef.current.manualHoldSeconds);
      homeHoldUntilRef.current = 0;
      nextHopAt = Math.max(performance.now() + 2000, manualHoldUntilRef.current);
      restClipRef.current = 'FoldedIdle';
      playClipRef.current('FoldSettle');
      if (suppressClickTimerRef.current !== null) window.clearTimeout(suppressClickTimerRef.current);
      suppressClickTimerRef.current = window.setTimeout(() => {
        suppressClickTimerRef.current = null;
        suppressClickRef.current = false;
      }, 450);
    };
    dragBeginRef.current = beginDrag;
    dragMoveRef.current = moveDrag;
    dragEndRef.current = endDrag;

    const returnToHome = (): void => {
      if (!flight || disposed || chatOpenRef.current || activityReturnLock) return;
      activityReturnLock = true;
      const home = perchAtHome();
      flight = null;
      isFlyingRef.current = false;
      if (!home.hidden) flyTo(home.point, 900);
    };
    const onPointerMove = (event: PointerEvent): void => {
      if (event.pointerType === 'touch') return;
      const now = performance.now();
      if (!shouldSamplePointer(now, lastPointerSample, POINTER_SAMPLE_MS)) return;
      lastPointerSample = now;
      pointer = { x: event.clientX, y: event.clientY };
      if (flight && lastActivityPoint && Math.hypot(event.clientX - lastActivityPoint.x, event.clientY - lastActivityPoint.y) > 12) returnToHome();
      lastActivityPoint = { x: event.clientX, y: event.clientY };
    };
    const onUserActivity = (event: Event): void => {
      if (event.target instanceof Node && el.contains(event.target)) return;
      returnToHome();
    };
    const onPointerLeave = (): void => { pointer = null; };
    // Scrolling must never move, resize or reposition the bird. New flights are
    // deferred while scrolling; an in-progress flight keeps running and the
    // mixer is never restarted.
    const onScroll = (): void => {
      isScrolling = true;
      if (scrollTimer !== null) window.clearTimeout(scrollTimer);
      scrollTimer = window.setTimeout(() => {
        if (disposed) return;
        isScrolling = false;
        if (!document.hidden && !chatOpenRef.current) {
          nextHopAt = performance.now() + Math.max(2000, currentPolicy().dwellMs);
        }
      }, 520);
    };
    const onResize = (): void => {
      // Safe-area insets can change with orientation, so read them again.
      insets = readSafeInsets();
      // A resize can open or close the space the current pose needs, so the
      // perch (and its scale) is chosen again from scratch. Any flight in
      // progress is abandoned rather than left targeting a stale footprint.
      const perch = perchAtHome();
      if (flight) {
        flight = null;
        isFlyingRef.current = false;
        isTakingOffRef.current = false;
        walkingRef.current = false;
        flightClipRef.current = null;
        activityReturnLock = false;
        nextHopAt = performance.now() + 1400;
      }
      x = perch.point.x;
      y = perch.point.y;
      place();
    };
    const onVisibility = (): void => {
      if (!document.hidden && !flight) nextHopAt = performance.now() + 2200;
    };

    // A dense page has no tidy perch at the requested lane: start from home,
    // in a smaller pose if the full shell cannot fit anywhere legal.
    const first = perchAtHome();
    x = first.point.x;
    y = first.point.y;
    place();
    setBubbleSide(activeCorner() === 'bottom-left' ? 'right' : 'left');
    // The reveal is a short fade in the home perch itself, not an entrance
    // flight: a fully loaded bird simply appears where it will stay.
    // There is deliberately no "park at home anyway" path: if the page leaves
    // no legal perch at any pose, the bird hides (perchAtHome hides it) rather
    // than resting on a card or a control.
    const relocateOffContent = (): void => {
      if (isMobileCornerAnchored()) {
        const anchor = mobileAnchorPoint();
        setPerchHidden(false);
        if (Math.hypot(anchor.x - x, anchor.y - y) >= 2) {
          x = anchor.x;
          y = anchor.y;
          place();
        }
        return;
      }
      const target = perchAtHome();
      if (target.hidden) {
        if (flight) {
          flight = null;
          isFlyingRef.current = false;
          isTakingOffRef.current = false;
        }
        return;
      }
      if (Math.hypot(target.point.x - x, target.point.y - y) >= 40 && isControlClear(target.point)) {
        flyTo(target.point, 1100);
      }
    };
    // Product grids finish rendering after the first paint. Once the page has
    // settled, move off anything that appeared underneath the bird.
    const settleCheck = window.setTimeout(() => {
      if (disposed || chatOpenRef.current) return;
      if (isMobileCornerAnchored()) return;
      // `flight` is the authoritative "a travel owns the position" flag; the
      // per-clip refs can lag behind a cancelled takeoff.
      if (flight) return;
      if (landingClear({ x, y })) return;
      if (isPointInActiveCornerBand({ x, y }, size(), layoutViewportWidth(), activeCorner()) && isControlClear({ x, y })) return;
      relocateOffContent();
    }, 2600);
    // Layout keeps shifting afterwards: lazy product images, filters, a cart
    // drawer. A slow guard keeps the resting perch legal instead of trusting a
    // single measurement.
    // The first layout check should correct the perch immediately rather than
    // waiting out the five-second relocation throttle.
    let guardAt = performance.now() - 5000;
    const guard = window.setInterval(() => {
      if (disposed || document.hidden || chatOpenRef.current) return;
      if (flight) return;
      const now = performance.now();
      // A hidden bird retries on a slow tick, so space freed by a filter, a
      // route change or an image finishing its lazy load brings it back.
      if (perchHidden) {
        if (now - guardAt < 5000) return;
        guardAt = now;
        const perch = perchAtHome();
        if (!perch.hidden) {
          x = perch.point.x;
          y = perch.point.y;
          place();
        }
        return;
      }
      if (isMobileCornerAnchored()) {
        // Keep the mobile bird visible and anchored to its home corner once any
        // manual drag hold expires.
        if (now < manualHoldUntilRef.current) return;
        const anchor = mobileAnchorPoint();
        if (perchHidden || Math.hypot(anchor.x - x, anchor.y - y) >= 2) {
          x = anchor.x;
          y = anchor.y;
          setPerchHidden(false);
          place();
        }
        return;
      }
      // Strict clearance: no transparent-padding grace. Any touch of a card or
      // control is enough to move, and if nothing legal exists the bird hides.
      // Keep a clean, control-free corner-band perch from sliding to the page center.
      if (landingClear({ x, y })) return;
      if (isPointInActiveCornerBand({ x, y }, size(), layoutViewportWidth(), activeCorner()) && isControlClear({ x, y })) return;
      if (now - guardAt < 5000) return;
      guardAt = now;
      relocateOffContent();
    }, 2000);

    raf = window.requestAnimationFrame(frame);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onUserActivity, { passive: true });
    window.addEventListener('keydown', onUserActivity);
    window.addEventListener('touchstart', onUserActivity, { passive: true });
    window.addEventListener('blur', onPointerLeave);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(raf);
      window.clearTimeout(settleCheck);
      window.clearInterval(guard);
      goHomeRef.current = () => false;
      dragBeginRef.current = () => undefined;
      dragMoveRef.current = () => undefined;
      dragEndRef.current = () => undefined;
      draggingRef.current = false;
      dragSessionRef.current = null;
      manualHoldUntilRef.current = 0;
      homeHoldUntilRef.current = 0;
      document.body.style.userSelect = '';
      perchHidden = false;
      perchHiddenRef.current = false;
      el.style.visibility = '';
      setBirdHidden(false);
      if (scrollTimer !== null) window.clearTimeout(scrollTimer);
      if (landingTimer !== null) window.clearTimeout(landingTimer);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onUserActivity);
      window.removeEventListener('keydown', onUserActivity);
      window.removeEventListener('touchstart', onUserActivity);
      isFlyingRef.current = false;
      isTakingOffRef.current = false;
      walkingRef.current = false;
      flightClipRef.current = null;
      demoQueueRef.current.length = 0;
      window.removeEventListener('blur', onPointerLeave);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
      el.style.left = '';
      el.style.top = '';
      el.style.insetInlineEnd = '';
      el.style.bottom = '';
      el.style.width = '';
      el.style.height = '';
      el.style.transform = '';
      el.style.removeProperty('--bird-facing');
      el.style.removeProperty('--birdbot-foot-inset');
    };
  }, [ready, isAdmin, bot.settings.enabled, mascot.enabled, chatOpen, showBubble, lang, threeReady, threeFailed]);

  // Three.js is dynamically imported and the model is fetched only on the
  // storefront. Rendering is capped at 24 fps and halted when hidden or chatting.
  useEffect(() => {
    if (!ready || isAdmin || !bot.settings.enabled || !mascot.enabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    let disposed = false;
    let renderer: WebGLRenderer | null = null;
    let mixer: AnimationMixer | null = null;
    let model: Group | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let motionQuery: MediaQueryList | null = null;
    let lastFrame = 0;
    let activeAction: AnimationAction | null = null;
    let activeClipName: string | null = null;
    let idleAction: AnimationAction | null = null;
    let removeMotionListener: (() => void) | null = null;
    let removeVisibilityListener: (() => void) | null = null;
    reducedMotionRef.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      && settingsRef.current.reducedMotion === 'static';
    setThreeReady(false);
    setThreeFailed(false);

    const disposeModel = (): void => {
      if (!model) return;
      disposeGltfScene(model);
      model = null;
    };

    const cleanup = (): void => {
      disposed = true;
      if (animationFrameRef.current !== null) {
        window.cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }
      resizeObserver?.disconnect();
      removeMotionListener?.();
      removeVisibilityListener?.();
      mixer?.stopAllAction();
      disposeModel();
      if (renderer) {
        renderer.dispose();
        renderer.forceContextLoss();
        renderer = null;
      }
      playClipRef.current = () => undefined;
      renderFrameRef.current = () => undefined;
      requestTrickRef.current = () => undefined;
      demoQueueRef.current.length = 0;
      devAuditionRef.current = false;
      if (import.meta.env.DEV) {
        delete (window as unknown as { __pawnestBirdClipAudition?: unknown }).__pawnestBirdClipAudition;
      }
      settlingRef.current = false;
      walkingRef.current = false;
      isFlyingRef.current = false;
      isTakingOffRef.current = false;
      flightClipRef.current = null;
    };

    const start = window.setTimeout(() => {
      void (async () => {
        try {
          const [THREE, { GLTFLoader }] = await Promise.all([
            import('three'),
            import('three/examples/jsm/loaders/GLTFLoader.js'),
          ]);
          if (disposed) return;

          renderer = new THREE.WebGLRenderer({
            canvas,
            alpha: true,
            antialias: false,
            powerPreference: 'low-power',
            preserveDrawingBuffer: false,
          });
          renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, window.innerWidth < 640 ? 1.25 : 1.5));
          renderer.outputColorSpace = THREE.SRGBColorSpace;
          renderer.toneMapping = THREE.ACESFilmicToneMapping;
          renderer.toneMappingExposure = 1.05;
          renderer.setClearColor(0x000000, 0);

          const scene = new THREE.Scene();
          const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 50);
          camera.position.set(0, 0.02, 3.45);
          scene.add(new THREE.HemisphereLight(0xfff5df, 0x174333, 2.2));
          const keyLight = new THREE.DirectionalLight(0xffffff, 2.1);
          keyLight.position.set(-2.4, 3.2, 4);
          scene.add(keyLight);
          const fillLight = new THREE.DirectionalLight(0xd7e9df, 0.8);
          fillLight.position.set(3, 0.5, 2);
          scene.add(fillLight);

          const gltf = await new GLTFLoader().loadAsync('/models/birdbot-folded-glide-realistic.glb');
          if (disposed) {
            disposeGltfScene(gltf.scene);
            return;
          }
          model = gltf.scene;
          const bounds = new THREE.Box3().setFromObject(model);
          const dimensions = bounds.getSize(new THREE.Vector3());
          const center = bounds.getCenter(new THREE.Vector3());
          const maxDimension = Math.max(dimensions.x, dimensions.y, dimensions.z) || 1;
          const fitScale = 1.72 / maxDimension;
          model.scale.setScalar(fitScale);
          model.position.set(-center.x * fitScale, -center.y * fitScale - 0.03, -center.z * fitScale);
          // The GLB's beak and eyes sit on +Z, so zero yaw faces the camera.
          model.rotation.set(0, 0, 0);
          scene.add(model);

          mixer = new THREE.AnimationMixer(model);
          const actions = new Map<string, AnimationAction>();
          for (const clip of gltf.animations) actions.set(clip.name, mixer.clipAction(clip));
          idleAction = actions.get('Idle') ?? actions.values().next().value ?? null;
          // Measure the visible resting silhouette from the real skinned mesh
          // and project it through the scene camera. Perch placement uses these
          // canvas fractions so the feet touch the button at every breakpoint.
          const measureVisualAnchor = () => {
            const union = new THREE.Box3();
            let sampled = false;
            for (const name of ['Idle', 'FoldedIdle']) {
              const action = actions.get(name);
              if (!action) continue;
              action.reset();
              action.setEffectiveWeight(1);
              action.play();
              const duration = action.getClip().duration || 1;
              const samples = 8;
              for (let index = 0; index < samples; index += 1) {
                mixer?.setTime((duration * index) / samples);
                model?.updateMatrixWorld(true);
                model?.traverse((object) => {
                  const skinned = object as typeof object & {
                    isSkinnedMesh?: boolean;
                    skeleton?: { update: () => void };
                    boundingBox?: unknown;
                  };
                  if (!skinned.isSkinnedMesh) return;
                  skinned.skeleton?.update();
                  skinned.boundingBox = null;
                });
                if (!model) continue;
                const box = new THREE.Box3().setFromObject(model, true);
                if (!box.isEmpty()) {
                  union.union(box);
                  sampled = true;
                }
              }
              action.stop();
            }
            mixer?.stopAllAction();
            mixer?.setTime(0);
            if (!sampled || !model) return DEFAULT_BIRD_VISUAL_ANCHOR;
            model.updateMatrixWorld(true);
            camera.updateMatrixWorld(true);
            const corner = new THREE.Vector3();
            let minX = Number.POSITIVE_INFINITY;
            let maxX = Number.NEGATIVE_INFINITY;
            let minY = Number.POSITIVE_INFINITY;
            let maxY = Number.NEGATIVE_INFINITY;
            for (const px of [union.min.x, union.max.x]) {
              for (const py of [union.min.y, union.max.y]) {
                for (const pz of [union.min.z, union.max.z]) {
                  corner.set(px, py, pz).project(camera);
                  if (corner.x < minX) minX = corner.x;
                  if (corner.x > maxX) maxX = corner.x;
                  if (corner.y < minY) minY = corner.y;
                  if (corner.y > maxY) maxY = corner.y;
                }
              }
            }
            return visualAnchorFromNdc({ minX, maxX, minY, maxY });
          };
          visualAnchorRef.current = measureVisualAnchor();
          // Use embedded folded-rest tracks when available; keep the additive
          // offset for older models without a FoldedIdle clip.
          const hasEmbeddedRestFold = actions.has('FoldedIdle');
          let restWingTarget = hasEmbeddedRestFold ? 0 : 1;
          let restWingWeight = 0;
          let appliedWingWeight = 0;
          const wingFoldSpecs: Array<[string, number]> = [
            ['wing_L_1', -0.26], ['wing_L_2', -0.13], ['wing_L_3', -0.08], ['wing_L_4', -0.04],
            ['wing_R_1', 0.26], ['wing_R_2', 0.13], ['wing_R_3', 0.08], ['wing_R_4', 0.04],
          ];
          const wingFolds = wingFoldSpecs.flatMap(([name, angle]) => {
            const bone = model?.getObjectByName(name);
            return bone ? [{
              bone,
              fold: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), angle),
            }] : [];
          });
          const restoreWingFold = (): void => {
            if (appliedWingWeight === 0) return;
            for (const entry of wingFolds) {
              const inverse = new THREE.Quaternion().slerp(entry.fold, appliedWingWeight).invert();
              entry.bone.quaternion.multiply(inverse);
            }
            appliedWingWeight = 0;
          };
          const applyWingFold = (delta: number): void => {
            restWingWeight += (restWingTarget - restWingWeight) * Math.min(1, delta * 6);
            if (Math.abs(restWingTarget - restWingWeight) < 0.001) restWingWeight = restWingTarget;
            if (restWingWeight <= 0) return;
            for (const entry of wingFolds) {
              const offset = new THREE.Quaternion().slerp(entry.fold, restWingWeight);
              entry.bone.quaternion.multiply(offset);
            }
            appliedWingWeight = restWingWeight;
          };
          // Every embedded clip is driven by the centralized registry: loop
          // settings, priorities and cooldowns all come from birdbot-motion.
          const clipDurations = new Map<string, number>();
          for (const clip of gltf.animations) clipDurations.set(clip.name, clip.duration);
          // Crossfades are slow enough to read as breathing, not cuts.
          const FADE_SECONDS = 0.22;
          // Clips that belong to the folded/open rest family, which on older
          // models without FoldedIdle still need the additive wing fold.
          const REST_FOLD_CLIPS = ['Idle', 'FoldedIdle', 'Blink', 'LookAround'];
          let settleTimer: number | null = null;

          const play = (name: string, timeScale = 1): void => {
            if (!shouldAnimateBird({ reducedMotion: reducedMotionRef.current, disposed }) || !mixer) return;
            const next = actions.get(name);
            if (!next) return;
            const config = CLIP_PLAYBACK[name] ?? { loop: 'once' as const };
            activeClipName = name;
            restWingTarget = !hasEmbeddedRestFold && REST_FOLD_CLIPS.includes(name) ? 1 : 0;
            if (activeAction && activeAction !== next) activeAction.fadeOut(FADE_SECONDS);
            next.reset();
            next.timeScale = timeScale;
            if (config.loop === 'repeat') {
              next.setLoop(THREE.LoopRepeat, config.repeats ?? Infinity);
              next.clampWhenFinished = false;
            } else {
              next.setLoop(THREE.LoopOnce, 1);
              next.clampWhenFinished = true;
            }
            next.fadeIn(FADE_SECONDS).play();
            activeAction = next;
          };
          // Every state change funnels through the shared priority table so a
          // chat signal cannot knock the bird out of a flight, and an idle
          // flourish cannot interrupt speech or the landing settle.
          const request = (name: string): void => {
            if (!shouldAnimateBird({ reducedMotion: reducedMotionRef.current, disposed })) return;
            if (devAuditionRef.current) return;
            const now = performance.now();
            const travelling = isFlyingRef.current || isTakingOffRef.current;
            // A user-requested trick owns the bird until its queue drains;
            // travel still takes over, and flyTo clears the queue.
            if (demoQueueRef.current.length > 0 && !travelling) return;
            if (settlingRef.current && !travelling) {
              if ((ANIMATION_PRIORITY[name] ?? 0) < ANIMATION_PRIORITY.FoldSettle) return;
            }
            const resolved = resolveBirdAnimation({
              takingOff: isTakingOffRef.current,
              flying: isFlyingRef.current,
              flightClip: flightClipRef.current,
              requested: name,
              chat: chatStateRef.current,
              rest: restClipRef.current,
            });
            if (!travelling && !canPlayGesture(
              resolved,
              now,
              gestureLastPlayedRef.current.get(resolved) ?? Number.NEGATIVE_INFINITY,
            )) return;
            // Re-asking for the looping clip already running would restart it
            // mid-cycle, which reads as a stutter.
            if (resolved === activeClipName && LOOPING_CLIPS.includes(resolved)) return;
            if (!travelling) gestureLastPlayedRef.current.set(resolved, now);
            if (resolved === 'FoldSettle') {
              settlingRef.current = true;
              if (settleTimer !== null) window.clearTimeout(settleTimer);
              settleTimer = window.setTimeout(() => {
                settlingRef.current = false;
                settleTimer = null;
              }, 900);
            }
            // Directional glides follow the screen path instead of finishing
            // their own timeline early or lingering after arrival.
            const timeScale = isFlyingRef.current && resolved === flightClipRef.current
              ? clipTimeScale((clipDurations.get(resolved) ?? 1) * 1000, flightMsRef.current)
              : 1;
            play(resolved, timeScale);
          };
          playClipRef.current = request;

          // The visitor can deliberately ask for a show: a long press on the
          // bird plays the full-body showcase once, then a short trick set.
          const startTrickDemo = (): void => {
            if (!shouldAnimateBird({ reducedMotion: reducedMotionRef.current, disposed })) return;
            if (chatOpenRef.current || isFlyingRef.current || isTakingOffRef.current || walkingRef.current) return;
            const now = performance.now();
            if (!canPlayGesture('Everything', now, gestureLastPlayedRef.current.get('Everything') ?? Number.NEGATIVE_INFINITY)) return;
            restClipRef.current = 'Idle';
            gestureLastPlayedRef.current.set('Everything', now);
            demoQueueRef.current = ['Dance', 'Peck', 'TailWag', 'Wave'];
            play('Everything');
          };
          requestTrickRef.current = startTrickDemo;

          if (idleAction) {
            idleAction.reset();
            idleAction.play();
            if (reducedMotionRef.current) {
              // Static reduced motion freezes the Idle resting pose at frame 0
              // so the rendered silhouette matches the measured perch anchor.
              idleAction.setEffectiveWeight(1);
              mixer.update(0);
            } else {
              idleAction.setLoop(THREE.LoopRepeat, Infinity);
              idleAction.clampWhenFinished = false;
            }
            activeAction = idleAction;
            activeClipName = 'Idle';
          }
          mixer.addEventListener('finished', (event) => {
            const completed = event.action;
            if (disposed || completed !== activeAction || !mixer || reducedMotionRef.current) return;
            if (isFlyingRef.current || isTakingOffRef.current) return;
            const completedName = activeClipName ?? 'Idle';
            restClipRef.current = restAfterClip(completedName, restClipRef.current);
            const queued = demoQueueRef.current.shift();
            if (queued) {
              gestureLastPlayedRef.current.set(queued, performance.now());
              play(queued);
              return;
            }
            play(restClipRef.current);
          });

          // Dev-only clip audition: plays every animation embedded in the
          // loaded GLB once and reports whether it advanced, rendered and (for
          // one-shots) finished. Vite folds import.meta.env.DEV to false in a
          // production build, so none of this ships.
          if (import.meta.env.DEV) {
            const sleep = (ms: number): Promise<void> => new Promise((resolve) => window.setTimeout(resolve, ms));
            const auditionAll = async (): Promise<{
              clips: Array<{
                clip: string;
                loop: boolean;
                durationMs: number;
                advanced: boolean;
                finished: boolean | null;
                rendered: boolean;
                error: string | null;
              }>;
              runtimeErrors: string[];
            }> => {
              devAuditionRef.current = true;
              const clips: Array<{
                clip: string;
                loop: boolean;
                durationMs: number;
                advanced: boolean;
                finished: boolean | null;
                rendered: boolean;
                error: string | null;
              }> = [];
              const runtimeErrors: string[] = [];
              const onError = (event: ErrorEvent): void => { runtimeErrors.push(event.message); };
              window.addEventListener('error', onError);
              try {
                for (const name of Array.from(actions.keys())) {
                  const action = actions.get(name);
                  if (!action) continue;
                  const loop = (CLIP_PLAYBACK[name]?.loop ?? 'once') === 'repeat';
                  const durationMs = Math.round((clipDurations.get(name) ?? 0) * 1000);
                  const sampleMs = loop ? 650 : Math.min(durationMs + 300, 7000);
                  const startFrame = renderer?.info.render.frame ?? 0;
                  let finished = false;
                  let error: string | null = null;
                  const onFinished = (event: { action: AnimationAction }): void => {
                    if (event.action === action) finished = true;
                  };
                  mixer?.addEventListener('finished', onFinished);
                  try {
                    play(name);
                  } catch (caught) {
                    error = caught instanceof Error ? caught.message : String(caught);
                  }
                  await sleep(sampleMs);
                  mixer?.removeEventListener('finished', onFinished);
                  clips.push({
                    clip: name,
                    loop,
                    durationMs,
                    advanced: action.time > 0.02,
                    finished: loop ? null : finished,
                    rendered: (renderer?.info.render.frame ?? 0) > startFrame,
                    error,
                  });
                }
              } finally {
                window.removeEventListener('error', onError);
                devAuditionRef.current = false;
                restClipRef.current = 'Idle';
                play('Idle');
              }
              return { clips, runtimeErrors };
            };
            (window as unknown as { __pawnestBirdClipAudition?: () => Promise<unknown> })
              .__pawnestBirdClipAudition = auditionAll;
          }

          const resize = (): void => {
            const width = Math.max(1, canvas.clientWidth || 96);
            const height = Math.max(1, canvas.clientHeight || 96);
            renderer?.setSize(width, height, false);
            camera.aspect = width / height;
            camera.updateProjectionMatrix();
          };
          if (typeof ResizeObserver !== 'undefined') {
            resizeObserver = new ResizeObserver(resize);
            resizeObserver.observe(canvas);
          } else {
            window.addEventListener('resize', resize);
            resizeObserver = { disconnect: () => window.removeEventListener('resize', resize) } as ResizeObserver;
          }
          resize();

          const renderFrame = (time: number): void => {
            if (disposed || document.hidden || !renderer || !mixer || reducedMotionRef.current) return;
            animationFrameRef.current = window.requestAnimationFrame(renderFrame);
            if (time - lastFrame < 1000 / 24) return;
            const delta = lastFrame ? Math.min((time - lastFrame) / 1000, 0.1) : 1 / 24;
            lastFrame = time;
            restoreWingFold();
            mixer.update(delta);
            applyWingFold(delta);
            if (model) {
              // Travel turns follow the flight path; at rest the bird faces the
              // viewer directly and only glances slightly toward the cursor.
              const travelling = isFlyingRef.current || isTakingOffRef.current || walkingRef.current;
              const targetY = travelling
                ? getBirdFacingYaw(facingRef.current, gazeTargetRef.current.x)
                : gazeTargetRef.current.x * 0.18;
              const targetX = gazeTargetRef.current.y * 0.14;
              model.rotation.y += (targetY - model.rotation.y) * Math.min(1, delta * 3.2);
              model.rotation.x += (targetX - model.rotation.x) * Math.min(1, delta * 3.2);
            }
            renderer.render(scene, camera);
          };
          renderFrameRef.current = renderFrame;

          // Render once before revealing the canvas, avoiding a blank flash.
          applyWingFold(1);
          renderer.render(scene, camera);
          setThreeFailed(false);
          setThreeReady(true);
          if (!reducedMotionRef.current) animationFrameRef.current = window.requestAnimationFrame(renderFrame);

          motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
          const onMotionChange = (event: MediaQueryListEvent): void => {
            reducedMotionRef.current = event.matches && settingsRef.current.reducedMotion === 'static';
            lastFrame = 0;
            if (reducedMotionRef.current) {
              if (animationFrameRef.current !== null) window.cancelAnimationFrame(animationFrameRef.current);
              animationFrameRef.current = null;
              activeAction?.stop();
              activeAction = null;
              activeClipName = null;
              renderer?.render(scene, camera);
            } else {
              request('Idle');
              if (!chatOpenRef.current && !document.hidden) {
                animationFrameRef.current = window.requestAnimationFrame(renderFrame);
              }
            }
          };
          motionQuery.addEventListener('change', onMotionChange);
          removeMotionListener = () => motionQuery?.removeEventListener('change', onMotionChange);

          const onVisibility = (): void => {
            if (document.hidden || reducedMotionRef.current) {
              if (animationFrameRef.current !== null) window.cancelAnimationFrame(animationFrameRef.current);
              animationFrameRef.current = null;
            } else if (animationFrameRef.current === null) {
              lastFrame = 0;
              animationFrameRef.current = window.requestAnimationFrame(renderFrame);
            }
          };
          document.addEventListener('visibilitychange', onVisibility);
          removeVisibilityListener = () => document.removeEventListener('visibilitychange', onVisibility);

          // Small, randomized idle gestures keep the bird from feeling looped.
          // A second, much slower timer adds the rare flourish, and a third
          // folds the wings once the visitor has left the bird alone a while.
          let idleTimer: number | null = null;
          let funTimer: number | null = null;
          let foldedTimer: number | null = null;
          let lastActivityAt = performance.now();
          const idleQuiet = (): boolean => (
            !document.hidden
            && !reducedMotionRef.current
            && !chatOpenRef.current
            && !isFlyingRef.current
            && !isTakingOffRef.current
            && !walkingRef.current
            && demoQueueRef.current.length === 0
            // Only add a flourish between gestures, never on top of a greeting
            // or a landing beat that is still finishing.
            && (activeClipName === null || ['Idle', 'FoldedIdle', 'Talk', 'Listening', 'Thinking'].includes(activeClipName))
          );
          const scheduleIdleGesture = (): void => {
            if (disposed) return;
            idleTimer = window.setTimeout(() => {
              if (idleQuiet()) request(chooseIdleGesture(Math.random()));
              scheduleIdleGesture();
            }, nextIdleDelay(Math.random()));
          };
          const scheduleFunGesture = (): void => {
            if (disposed) return;
            funTimer = window.setTimeout(() => {
              if (idleQuiet()) {
                const gesture = chooseFunGesture(Math.random());
                if (gesture) request(gesture);
              }
              scheduleFunGesture();
            }, nextFunDelay(Math.random()));
          };
          const watchForQuiet = (): void => {
            if (disposed) return;
            if (!idleQuiet()) return;
            const nextRest = restClipFor({ quietMs: performance.now() - lastActivityAt });
            if (nextRest === 'FoldedIdle' && restClipRef.current !== 'FoldedIdle') {
              restClipRef.current = 'FoldedIdle';
              if (activeClipName === 'Idle' || activeClipName === 'FoldedIdle') request('Idle');
            }
          };
          // A real interaction wakes a folded bird: everything else in the page
          // carrying on must not leave it locked in the resting pose.
          const onActivity = (): void => {
            lastActivityAt = performance.now();
            if (restClipRef.current !== 'FoldedIdle') return;
            if (isFlyingRef.current || isTakingOffRef.current || walkingRef.current) return;
            restClipRef.current = 'Idle';
            request('Idle');
          };
          scheduleIdleGesture();
          scheduleFunGesture();
          foldedTimer = window.setInterval(watchForQuiet, 15000);
          window.addEventListener('pointerdown', onActivity, { passive: true });
          window.addEventListener('keydown', onActivity);
          const previousRemoveVisibility = removeVisibilityListener;
          removeVisibilityListener = () => {
            if (idleTimer !== null) window.clearTimeout(idleTimer);
            if (funTimer !== null) window.clearTimeout(funTimer);
            if (foldedTimer !== null) window.clearInterval(foldedTimer);
            if (settleTimer !== null) window.clearTimeout(settleTimer);
            window.removeEventListener('pointerdown', onActivity);
            window.removeEventListener('keydown', onActivity);
            previousRemoveVisibility?.();
          };

          let lastGazeSample = Number.NaN;
          const onPointerMove = (event: PointerEvent): void => {
            if (event.pointerType === 'touch') return;
            const now = performance.now();
            if (!shouldSamplePointer(now, lastGazeSample, POINTER_SAMPLE_MS)) return;
            lastGazeSample = now;
            const rect = canvas.getBoundingClientRect();
            const centerX = rect.left + rect.width / 2;
            const centerY = rect.top + rect.height / 2;
            const dx = event.clientX - centerX;
            const dy = event.clientY - centerY;
            const distance = Math.hypot(dx, dy);
            const range = 340;
            const influence = Math.max(0, 1 - distance / range);
            gazeTargetRef.current = {
              x: Math.max(-1, Math.min(1, (dx / range) * influence)),
              y: Math.max(-1, Math.min(1, (dy / range) * influence)),
            };
          };
          const onPointerLeave = (): void => { gazeTargetRef.current = { x: 0, y: 0 }; };
          window.addEventListener('pointermove', onPointerMove, { passive: true });
          window.addEventListener('blur', onPointerLeave);
          const previousRemoveMotion = removeMotionListener;
          removeMotionListener = () => {
            window.removeEventListener('pointermove', onPointerMove);
            window.removeEventListener('blur', onPointerLeave);
            previousRemoveMotion?.();
          };


        } catch {
          if (!disposed) {
            setThreeFailed(true);
            setThreeReady(false);
            cleanup();
          }
        }
      })();
    }, 420);

    return () => {
      window.clearTimeout(start);
      cleanup();
    };
  }, [ready, isAdmin, bot.settings.enabled, mascot.enabled]);

  useEffect(() => {
    if (chatOpen || !ready || isAdmin || !bot.settings.enabled || !mascot.enabled || threeFailed || !mascot.peekaboo) return;
    const id = window.setInterval(() => {
      if (!document.hidden && !chatOpenRef.current) playClipRef.current('LookAround');
    }, Math.max(32000, mascot.peekAfterSeconds * 2200));
    return () => window.clearInterval(id);
  }, [chatOpen, ready, isAdmin, bot.settings.enabled, mascot.enabled, mascot.peekaboo, mascot.peekAfterSeconds, threeFailed]);

  // The shared desk configuration is pulled while a storefront tab is open, so
  // an admin change reaches visitors without a reload. A same-device desk
  // without Supabase still propagates through the local home-request bus.
  useEffect(() => {
    // Deliberately not gated on `mascot.enabled`: the poll is how a bird that an
    // admin switched off learns that it has been switched back on.
    if (!ready || isAdmin || !bot.settings.enabled) return undefined;
    return startMascotSync();
  }, [ready, isAdmin, bot.settings.enabled]);

  useEffect(() => subscribeMascotHome(() => {
    goHomeRef.current(true);
  }), []);

  // Switching reduced-motion from static to gentle should wake the mixer
  // without reloading the model; switching back parks it again.
  useEffect(() => {
    const system = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    reducedMotionRef.current = system && mascot.reducedMotion === 'static';
    if (!reducedMotionRef.current && threeReady && !document.hidden && !chatOpen
      && animationFrameRef.current === null) {
      animationFrameRef.current = window.requestAnimationFrame(renderFrameRef.current);
    }
  }, [mascot.reducedMotion, threeReady, chatOpen]);

  useEffect(() => () => {
    if (bubbleTimerRef.current !== null) window.clearTimeout(bubbleTimerRef.current);
    if (longPressTimerRef.current !== null) window.clearTimeout(longPressTimerRef.current);
    if (singleTapTimerRef.current !== null) window.clearTimeout(singleTapTimerRef.current);
    if (suppressClickTimerRef.current !== null) window.clearTimeout(suppressClickTimerRef.current);
  }, []);

  const cancelLongPress = (): void => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };
  // Press and hold the bird to ask it for a trick. The click that follows is
  // swallowed, so a deliberate show never also opens the chat panel.
  const beginLongPress = (): void => {
    cancelLongPress();
    longPressFiredRef.current = false;
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      longPressFiredRef.current = true;
      requestTrickRef.current();
    }, 700);
  };

  // The chip opens exactly the panel the bird opens. There is no bird on screen
  // to greet, so it skips the bubble and the clip.
  const openHiddenChat = useCallback((): void => {
    unlockSound();
    if (settingsRef.current.sound && isSoundEnabled()) playChirp();
    askConcierge();
  }, []);

  const openChat = useCallback((): void => {
    showBubble(tRef.current('mascot.chatInvite'), 1200, 2);
    unlockSound();
    if (settingsRef.current.sound && isSoundEnabled()) playChirp();
    playClipRef.current('Wave');
    // Keep the chat responsive while allowing a brief visible greeting beat.
    window.setTimeout(() => askConcierge(), 260);
  }, []);

  /**
   * One tap opens the existing chat; two deliberate taps inside the window
   * return the bird home instead. The first action waits briefly so the second
   * tap can win, which is why a double-tap never opens and closes the panel.
   */
  const handleClick = (event: ReactMouseEvent<HTMLButtonElement>): void => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    if (longPressFiredRef.current) {
      longPressFiredRef.current = false;
      return;
    }
    // Keyboard activation (detail 0) is never a double-tap.
    if (event.detail === 0) {
      openChat();
      return;
    }
    const now = performance.now();
    const double = settingsRef.current.doubleTapReturn !== false
      && isDoubleTap(lastTapRef.current, now);
    lastTapRef.current = now;
    if (double) {
      lastTapRef.current = 0;
      if (singleTapTimerRef.current !== null) {
        window.clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      if (goHomeRef.current(true)) showBubble(tRef.current('mascot.returning'), 1600, 3);
      return;
    }
    if (singleTapTimerRef.current !== null) window.clearTimeout(singleTapTimerRef.current);
    singleTapTimerRef.current = window.setTimeout(() => {
      singleTapTimerRef.current = null;
      openChat();
    }, 280);
  };

  if (!ready || isAdmin || !bot.settings.enabled || !mascot.enabled) return null;
  // No static icon, placeholder or spinner: the launcher exists but stays
  // invisible until the GLB has rendered its first real frame.
  const revealed = threeReady && !threeFailed;

  return (
    <>
      <div
        ref={launcherRef}
        className={`birdbot-launcher${revealed ? ' is-revealed' : ''}${chatOpen ? ' is-chat-open' : ''}`}
        aria-hidden={chatOpen || !revealed ? true : undefined}
      >
        <button
          type="button"
          className={`birdbot-button${draggingRef.current ? ' is-dragging' : ''}`}
          onClick={handleClick}
          onPointerEnter={() => playClipRef.current(chooseHoverClip(Math.random()))}
          onPointerDown={(event) => {
            if (singleTapTimerRef.current !== null) {
              window.clearTimeout(singleTapTimerRef.current);
              singleTapTimerRef.current = null;
            }
            dragBeginRef.current(event);
            if (event.pointerType === 'touch' && !draggingRef.current) playClipRef.current('Happy');
            if (!draggingRef.current) beginLongPress();
          }}
          onPointerMove={(event) => {
            dragMoveRef.current(event);
            if (draggingRef.current) cancelLongPress();
          }}
          onPointerUp={(event) => {
            dragEndRef.current(event);
            cancelLongPress();
          }}
          onPointerCancel={(event) => {
            dragEndRef.current(event);
            cancelLongPress();
          }}
          onPointerLeave={cancelLongPress}
          title={t('mascot.trickTitle')}
          aria-label={t('mascot.aria')}
          aria-expanded={chatOpen}
          aria-controls="aseel-panel"
          tabIndex={chatOpen || !revealed ? -1 : 0}
        >
          <canvas
            ref={canvasRef}
            className={`birdbot-canvas${revealed ? ' is-ready' : ''}`}
            aria-hidden="true"
          />
          <span className="birdbot-shadow" aria-hidden="true" />
        </button>
        {bubble && !chatOpen && revealed && (
          <button
            type="button"
            className={`birdbot-bubble birdbot-bubble-${bubbleSide}`}
            onClick={handleClick}
            tabIndex={-1}
            role="status"
            aria-live="polite"
            aria-atomic="true"
            aria-label={bubble}
          >
            {bubble}
          </button>
        )}
      </div>
    </>
  );
}
