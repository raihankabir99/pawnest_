import { useEffect, useRef, useState } from 'react';
import type { AnimationAction, AnimationMixer, Group, WebGLRenderer } from 'three';
import BirdAvatar from './BirdAvatar';
import { useAseelBirdFrame } from './aseelBirdFrame';
import { disposeBirdbotScene, loadBirdbotGltf } from '../../lib/birdbotModel';

/**
 * The chat header bird. Shows the existing SVG until the first 3D frame is on
 * screen, then cross-fades to a compact live canvas with a gentle Idle loop.
 * If WebGL or the model fails, the SVG simply stays and no broken canvas shows.
 *
 * This module is loaded lazily by ChatBot when the panel opens, so none of it
 * (nor Three.js) is fetched while the chat is closed.
 */
export function AseelHeaderBird({
  className = 'h-10 w-10',
  label = 'Aseel, PawNest assistant',
}: {
  className?: string;
  label?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const { setFrameUrl: setFrame } = useAseelBirdFrame();
  const [live, setLive] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let disposed = false;
    let renderer: WebGLRenderer | null = null;
    let mixer: AnimationMixer | null = null;
    let model: Group | null = null;
    let action: AnimationAction | null = null;
    let raf: number | null = null;
    let lastFrame = 0;
    let reduced = false;
    let motionQuery: MediaQueryList | null = null;
    let removeVisibility: (() => void) | null = null;

    const stop = (): void => {
      if (raf !== null) window.cancelAnimationFrame(raf);
      raf = null;
    };

    const run = (time: number, scene: import('three').Scene, camera: import('three').PerspectiveCamera): void => {
      if (disposed || reduced || document.hidden || !renderer || !mixer) {
        stop();
        return;
      }
      raf = window.requestAnimationFrame((next) => run(next, scene, camera));
      // 24 fps is plenty for a 40px bird and keeps the GPU cool.
      if (time - lastFrame < 1000 / 24) return;
      const delta = lastFrame ? Math.min((time - lastFrame) / 1000, 0.1) : 1 / 24;
      lastFrame = time;
      mixer.update(delta);
      renderer.render(scene, camera);
    };

    void (async () => {
      try {
        const { THREE, gltf } = await loadBirdbotGltf();
        if (disposed) {
          disposeBirdbotScene(gltf.scene);
          return;
        }
        const size = canvas.clientWidth || 40;
        renderer = new THREE.WebGLRenderer({
          canvas,
          alpha: true,
          antialias: true,
          powerPreference: 'low-power',
          preserveDrawingBuffer: false,
        });
        renderer.setPixelRatio(Math.min(Math.max(window.devicePixelRatio || 1, 2), 2));
        renderer.setSize(size, size, false);
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.05;
        renderer.setClearColor(0x000000, 0);

        const scene = new THREE.Scene();
        // Compact head-and-chest framing that keeps the bird facing the visitor.
        const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 20);
        camera.position.set(0, 0.42, 1.78);
        camera.lookAt(0, 0.42, 0);
        scene.add(new THREE.HemisphereLight(0xfff5df, 0x174333, 2.2));
        const keyLight = new THREE.DirectionalLight(0xffffff, 2.1);
        keyLight.position.set(-2.4, 3.2, 4);
        scene.add(keyLight);
        const fillLight = new THREE.DirectionalLight(0xd7e9df, 0.8);
        fillLight.position.set(3, 0.5, 2);
        scene.add(fillLight);

        model = gltf.scene;
        const bounds = new THREE.Box3().setFromObject(model);
        const dimensions = bounds.getSize(new THREE.Vector3());
        const center = bounds.getCenter(new THREE.Vector3());
        const maxDimension = Math.max(dimensions.x, dimensions.y, dimensions.z) || 1;
        const fitScale = 1.72 / maxDimension;
        model.scale.setScalar(fitScale);
        model.position.set(-center.x * fitScale, -center.y * fitScale - 0.03, -center.z * fitScale);
        model.rotation.set(0, 0, 0);
        scene.add(model);

        mixer = new THREE.AnimationMixer(model);
        const idleClip = gltf.animations.find((clip) => clip.name === 'Idle') ?? gltf.animations[0];
        if (idleClip) {
          action = mixer.clipAction(idleClip);
          action.reset().play();
        }

        reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
        const onMotionChange = (event: MediaQueryListEvent): void => {
          reduced = event.matches;
          lastFrame = 0;
          if (reduced) {
            stop();
          } else if (!document.hidden && raf === null && renderer && mixer) {
            raf = window.requestAnimationFrame((next) => run(next, scene, camera));
          }
        };
        motionQuery.addEventListener('change', onMotionChange);

        const onVisibility = (): void => {
          if (document.hidden || reduced) {
            stop();
          } else if (raf === null && renderer && mixer) {
            lastFrame = 0;
            raf = window.requestAnimationFrame((next) => run(next, scene, camera));
          }
        };
        document.addEventListener('visibilitychange', onVisibility);
        removeVisibility = () => {
          document.removeEventListener('visibilitychange', onVisibility);
          motionQuery?.removeEventListener('change', onMotionChange);
        };

        // First frame: reveal the canvas and cache one still for the small avatars.
        mixer.update(0);
        renderer.render(scene, camera);
        if (!disposed) {
          try {
            const still = canvas.toDataURL('image/png');
            if (still && still.startsWith('data:image/')) setFrame(still);
          } catch {
            // The live header canvas still works even if snapshotting fails.
          }
          setLive(true);
        }
        if (!reduced && !document.hidden) {
          raf = window.requestAnimationFrame((next) => run(next, scene, camera));
        }
      } catch {
        if (!disposed) {
          setLive(false);
          // Let the SVG fallback stay; release anything half-created.
          action?.stop();
          disposeBirdbotScene(model);
          model = null;
          mixer = null;
          renderer?.dispose();
          renderer = null;
        }
      }
    })();

    return () => {
      disposed = true;
      stop();
      removeVisibility?.();
      action?.stop();
      if (mixer) mixer.stopAllAction();
      disposeBirdbotScene(model);
      model = null;
      mixer = null;
      action = null;
      if (renderer) {
        renderer.dispose();
        renderer.forceContextLoss();
        renderer = null;
      }
    };
  }, [setFrame]);

  return (
    <span
      role="img"
      aria-label={label}
      className={`relative inline-flex shrink-0 items-center justify-center ${className}`}
    >
      <BirdAvatar
        className={`h-full w-full transition-opacity duration-300 ${live ? 'opacity-0' : 'opacity-100'}`}
        idPrefix="chat-header-bird"
        decorative
      />
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 h-full w-full transition-opacity duration-300 ${
          live ? 'opacity-100' : 'opacity-0'
        }`}
      />
    </span>
  );
}

/**
 * Assistant message and typing avatar. Uses the shared cached 3D still when it
 * is ready; otherwise it shows the existing SVG bird so there is no blank gap.
 */
export function AseelMessageBird({
  idPrefix,
  className = 'h-6 w-6',
  thinking = false,
}: {
  idPrefix: string;
  className?: string;
  thinking?: boolean;
}) {
  const { frameUrl } = useAseelBirdFrame();
  if (frameUrl) {
    return (
      <img
        src={frameUrl}
        alt=""
        aria-hidden="true"
        draggable={false}
        className={`${className} select-none object-contain ${thinking ? 'aseel-bird-thinking' : ''}`}
      />
    );
  }
  return <BirdAvatar className={className} idPrefix={idPrefix} decorative />;
}
