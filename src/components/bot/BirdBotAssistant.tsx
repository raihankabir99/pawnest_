import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import type { AnimationAction, AnimationMixer, Group, Material, Texture, WebGLRenderer } from 'three';
import BirdAvatar from './BirdAvatar';
import { MASCOT_ASK_EVENT, MASCOT_CLOSED_EVENT, MASCOT_BEHAVIOR_EVENT, askConcierge, type MascotBehavior } from '../../lib/assistant';
import { useBotState, useMascotConfigReady } from '../../lib/botStore';
import { isSoundEnabled, playChirp, unlockSound } from '../../lib/mascotSound';

const GREETING_KEY = 'birdlovers.mascot.3d-greeted';
const PAGE_LINES = [
  'Need a little help?',
  'Looking for a feathered friend?',
  'Ask me about birds, care, or a visit.',
];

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
 * Aseel's fixed storefront launcher. Three.js and the GLB load on demand; the
 * inline SVG remains visible until a real 3D frame is ready or if loading fails.
 */
export default function BirdBotAssistant() {
  const { pathname } = useLocation();
  const bot = useBotState();
  const mascot = bot.mascot;
  const ready = useMascotConfigReady();
  const isAdmin = pathname.startsWith('/admin');
  const [threeReady, setThreeReady] = useState(false);
  const [threeFailed, setThreeFailed] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [bubble, setBubble] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chatOpenRef = useRef(false);
  const reducedMotionRef = useRef(false);
  const playClipRef = useRef<(name: string) => void>(() => undefined);
  const animationFrameRef = useRef<number | null>(null);
  const renderFrameRef = useRef<(time: number) => void>(() => undefined);
  const bubbleTimerRef = useRef<number | null>(null);
  const previousPathRef = useRef(pathname);
  const gazeTargetRef = useRef({ x: 0, y: 0 });

  const showBubble = useCallback((text: string, duration = 4200) => {
    if (bubbleTimerRef.current !== null) window.clearTimeout(bubbleTimerRef.current);
    setBubble(text);
    bubbleTimerRef.current = window.setTimeout(() => {
      setBubble(null);
      bubbleTimerRef.current = null;
    }, duration);
  }, []);

  const clearBubble = useCallback(() => {
    if (bubbleTimerRef.current !== null) window.clearTimeout(bubbleTimerRef.current);
    bubbleTimerRef.current = null;
    setBubble(null);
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
      playClipRef.current('Idle');
      if (!document.hidden && !reducedMotionRef.current && renderFrameRef.current) {
        animationFrameRef.current = window.requestAnimationFrame(renderFrameRef.current);
      }
    };
    const onBehavior = (event: Event): void => {
      const state = (event as CustomEvent<MascotBehavior>).detail;
      if (state) playClipRef.current(state);
    };
    window.addEventListener(MASCOT_ASK_EVENT, onAsk);
    window.addEventListener(MASCOT_CLOSED_EVENT, onClosed);
    window.addEventListener(MASCOT_BEHAVIOR_EVENT, onBehavior);
    return () => {
      window.removeEventListener(MASCOT_ASK_EVENT, onAsk);
      window.removeEventListener(MASCOT_CLOSED_EVENT, onClosed);
      window.removeEventListener(MASCOT_BEHAVIOR_EVENT, onBehavior);
    };
  }, [clearBubble]);

  // Route changes are normal navigation events, not visitor profiling.
  useEffect(() => {
    if (previousPathRef.current === pathname) return;
    previousPathRef.current = pathname;
    if (pathname.startsWith('/admin') || !mascot.enabled) return;
    if (!chatOpenRef.current) {
      playClipRef.current('LookAround');
      if (mascot.chatter) showBubble('Let me know if you need help on this page.', 2800);
    }
  }, [pathname, mascot.enabled, mascot.chatter, showBubble]);

  // Preserve the existing greeting/chatter settings without sending the bird
  // flying around the page. The launcher stays in one predictable position.
  useEffect(() => {
    if (!ready || isAdmin || !bot.settings.enabled || !mascot.enabled || chatOpen) return;
    let greeted = false;
    try {
      greeted = window.sessionStorage.getItem(GREETING_KEY) === '1';
    } catch {
      greeted = false;
    }

    let greetingTimer: number | null = null;
    if (mascot.greet && !greeted) {
      greetingTimer = window.setTimeout(() => {
        playClipRef.current('Wave');
        showBubble('Hi! Welcome to PawNest!', 5200);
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
          showBubble(PAGE_LINES[Math.floor(Math.random() * PAGE_LINES.length)], 3600);
        }
      }, delay);
    }
    return () => {
      if (greetingTimer !== null) window.clearTimeout(greetingTimer);
      if (chatterTimer !== null) window.clearInterval(chatterTimer);
    };
  }, [ready, isAdmin, bot.settings.enabled, mascot.enabled, mascot.greet, mascot.chatter, mascot.chatterSeconds, chatOpen, pathname, showBubble]);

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
    let idleAction: AnimationAction | null = null;
    let removeMotionListener: (() => void) | null = null;
    let removeVisibilityListener: (() => void) | null = null;
    reducedMotionRef.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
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

          const gltf = await new GLTFLoader().loadAsync('/models/birdbot.glb');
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
          model.rotation.y = -0.12;
          scene.add(model);

          mixer = new THREE.AnimationMixer(model);
          const actions = new Map<string, AnimationAction>();
          for (const clip of gltf.animations) actions.set(clip.name, mixer.clipAction(clip));
          idleAction = actions.get('Idle') ?? actions.values().next().value ?? null;
          const play = (name: string): void => {
            if (reducedMotionRef.current || disposed || !mixer) return;
            const next = actions.get(name);
            if (!next) return;
            if (activeAction && activeAction !== next) activeAction.fadeOut(0.18);
            next.reset();
            if (name === 'Idle') {
              next.setLoop(THREE.LoopRepeat, Infinity);
              next.clampWhenFinished = true;
            } else {
              next.setLoop(THREE.LoopOnce, 1);
              next.clampWhenFinished = false;
            }
            next.fadeIn(0.18).play();
            activeAction = next;
          };
          playClipRef.current = play;

          if (idleAction && !reducedMotionRef.current) {
            idleAction.reset();
            idleAction.setLoop(THREE.LoopRepeat, Infinity);
            idleAction.clampWhenFinished = true;
            idleAction.play();
            activeAction = idleAction;
          }
          mixer.addEventListener('finished', (event) => {
            const completed = event.action;
            if (disposed || completed !== activeAction || !idleAction || reducedMotionRef.current) return;
            if (completed !== idleAction) completed.stop();
            activeAction = idleAction;
            idleAction.reset();
            idleAction.setLoop(THREE.LoopRepeat, Infinity);
            idleAction.fadeIn(0.18).play();
          });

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
            mixer.update(delta);
            if (model) {
              const targetY = -0.12 + gazeTargetRef.current.x * 0.22;
              const targetX = gazeTargetRef.current.y * 0.10;
              model.rotation.y += (targetY - model.rotation.y) * Math.min(1, delta * 3.2);
              model.rotation.x += (targetX - model.rotation.x) * Math.min(1, delta * 3.2);
            }
            renderer.render(scene, camera);
          };
          renderFrameRef.current = renderFrame;

          // Render once before revealing the canvas, avoiding a blank flash.
          renderer.render(scene, camera);
          setThreeFailed(false);
          setThreeReady(true);
          if (!reducedMotionRef.current) animationFrameRef.current = window.requestAnimationFrame(renderFrame);

          motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
          const onMotionChange = (event: MediaQueryListEvent): void => {
            reducedMotionRef.current = event.matches;
            lastFrame = 0;
            if (event.matches) {
              if (animationFrameRef.current !== null) window.cancelAnimationFrame(animationFrameRef.current);
              animationFrameRef.current = null;
              activeAction?.stop();
              activeAction = null;
              renderer?.render(scene, camera);
            } else {
              play('Idle');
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
          let idleTimer: number | null = null;
          const scheduleIdleGesture = (): void => {
            if (disposed) return;
            idleTimer = window.setTimeout(() => {
              if (!document.hidden && !reducedMotionRef.current && !chatOpenRef.current) {
                const gesture = Math.random() < 0.58 ? 'Blink' : 'LookAround';
                play(gesture);
              }
              scheduleIdleGesture();
            }, 6500 + Math.random() * 6500);
          };
          scheduleIdleGesture();
          const previousRemoveVisibility = removeVisibilityListener;
          removeVisibilityListener = () => {
            if (idleTimer !== null) window.clearTimeout(idleTimer);
            previousRemoveVisibility?.();
          };

          const onPointerMove = (event: PointerEvent): void => {
            if (event.pointerType === 'touch') return;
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

          let scrollTimer: number | null = null;
          const onScroll = (): void => {
            if (scrollTimer !== null) window.clearTimeout(scrollTimer);
            scrollTimer = window.setTimeout(() => {
              if (!document.hidden && !chatOpenRef.current && Math.random() < 0.55) play('LookAround');
            }, 220);
          };
          window.addEventListener('scroll', onScroll, { passive: true });
          const previousCleanup = removeVisibilityListener;
          removeVisibilityListener = () => {
            if (scrollTimer !== null) window.clearTimeout(scrollTimer);
            window.removeEventListener('scroll', onScroll);
            previousCleanup?.();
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
    }, Math.max(24000, mascot.peekAfterSeconds * 1800));
    return () => window.clearInterval(id);
  }, [chatOpen, ready, isAdmin, bot.settings.enabled, mascot.enabled, mascot.peekaboo, mascot.peekAfterSeconds, threeFailed]);

  useEffect(() => () => {
    if (bubbleTimerRef.current !== null) window.clearTimeout(bubbleTimerRef.current);
  }, []);

  const handleClick = (): void => {
    showBubble("Let's chat! ✨", 1200);
    unlockSound();
    if (mascot.sound && isSoundEnabled()) playChirp();
    playClipRef.current('Wave');
    // Keep the chat responsive while allowing a brief visible greeting beat.
    window.setTimeout(() => askConcierge(), 260);
  };

  if (!ready || isAdmin || !bot.settings.enabled || !mascot.enabled) return null;

  return (
    <div
      className={`birdbot-launcher${chatOpen ? ' is-chat-open' : ''}`}
      aria-hidden={chatOpen ? true : undefined}
      data-three-fallback={threeFailed ? 'true' : 'false'}
    >
      <button
        type="button"
        className="birdbot-button"
        onClick={handleClick}
        onPointerEnter={() => playClipRef.current('LookAround')}
        onPointerDown={(event) => {
          if (event.pointerType === 'touch') playClipRef.current('Happy');
        }}
        aria-label="Ask Aseel, the PawNest concierge"
        aria-expanded={chatOpen}
        aria-controls="aseel-panel"
        tabIndex={chatOpen ? -1 : 0}
      >
        <span className={`birdbot-svg${threeReady && !threeFailed ? ' is-hidden' : ''}`}>
          <BirdAvatar className="h-full w-full" idPrefix="birdbot-fallback" decorative />
        </span>
        <canvas
          ref={canvasRef}
          className={`birdbot-canvas${threeReady && !threeFailed ? ' is-ready' : ''}`}
          aria-hidden="true"
        />
        <span className="birdbot-shadow" aria-hidden="true" />
      </button>
      {bubble && !chatOpen && (
        <span className="birdbot-bubble" aria-hidden="true">
          {bubble}
        </span>
      )}
    </div>
  );
}
