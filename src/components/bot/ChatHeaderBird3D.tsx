import { useEffect, useRef, useState } from 'react';
import type { AnimationMixer, Group, Material, Texture, WebGLRenderer } from 'three';
import BirdAvatar from './BirdAvatar';

const HEADER_BIRD_GLB_URL = '/models/birdbot-folded-glide-realistic.glb';

function disposeObject3D(root: Group): void {
  root.traverse((object) => {
    const mesh = object as typeof object & {
      isMesh?: boolean;
      geometry?: { dispose: () => void };
      material?: Material | Material[];
    };
    if (!mesh.isMesh) return;
    mesh.geometry?.dispose();
    const materials = Array.isArray(mesh.material)
      ? mesh.material
      : mesh.material
        ? [mesh.material]
        : [];
    for (const material of materials) {
      for (const value of Object.values(material as Material & Record<string, unknown>)) {
        if (value && typeof value === 'object' && 'isTexture' in value) {
          (value as Texture).dispose();
        }
      }
      material.dispose();
    }
  });
}

interface ChatHeaderBird3DProps {
  /** Accessible label for the header avatar image. */
  label?: string;
}

/**
 * Lightweight, on-demand 3D bird avatar strictly for the Aseel chat header.
 *
 * - Reuses `/models/birdbot-folded-glide-realistic.glb` with zero coupling to
 *   `BirdBotAssistant.tsx`.
 * - Renders a single framed rest pose (`FoldedIdle` → `Idle`) without a
 *   continuous animation loop, so GPU usage stays near zero and reduced-motion
 *   preferences are respected naturally.
 * - Falls back cleanly to the existing static `BirdAvatar` SVG while loading,
 *   if WebGL is unavailable/lost, or if the GLB fails to load.
 */
export default function ChatHeaderBird3D({
  label = 'Aseel, PawNest assistant',
}: ChatHeaderBird3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return undefined;

    let disposed = false;
    let frameId = 0;
    let renderer: WebGLRenderer | null = null;
    let model: Group | null = null;
    let mixer: AnimationMixer | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let onContextLost: ((event: Event) => void) | null = null;
    let onVisibilityChange: (() => void) | null = null;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const cleanup = () => {
      disposed = true;
      if (frameId) {
        window.cancelAnimationFrame(frameId);
        frameId = 0;
      }
      resizeObserver?.disconnect();
      resizeObserver = null;
      if (onContextLost) {
        canvas.removeEventListener('webglcontextlost', onContextLost);
        onContextLost = null;
      }
      if (onVisibilityChange) {
        document.removeEventListener('visibilitychange', onVisibilityChange);
        onVisibilityChange = null;
      }
      if (mixer) {
        mixer.stopAllAction();
        if (model) mixer.uncacheRoot(model);
        mixer = null;
      }
      if (model) {
        disposeObject3D(model);
        model = null;
      }
      if (renderer) {
        renderer.dispose();
        renderer.forceContextLoss();
        renderer = null;
      }
    };

    const failGracefully = () => {
      if (disposed) return;
      setReady(false);
      setFailed(true);
      cleanup();
    };

    // Quick capability probe before importing Three.js on devices without WebGL.
    try {
      const testCanvas = document.createElement('canvas');
      const testGl = testCanvas.getContext('webgl2') || testCanvas.getContext('webgl');
      if (!testGl) {
        failGracefully();
        return undefined;
      }
      testGl.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      failGracefully();
      return undefined;
    }

    onContextLost = (event: Event) => {
      event.preventDefault();
      failGracefully();
    };
    canvas.addEventListener('webglcontextlost', onContextLost);

    void (async () => {
      try {
        const [THREE, { GLTFLoader }] = await Promise.all([
          import('three'),
          import('three/examples/jsm/loaders/GLTFLoader.js'),
        ]);
        if (disposed) return;

        const width = Math.max(container.clientWidth, 40);
        const height = Math.max(container.clientHeight, 40);

        renderer = new THREE.WebGLRenderer({
          canvas,
          alpha: true,
          antialias: true,
          powerPreference: 'low-power',
          preserveDrawingBuffer: false,
        });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(width, height, false);
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.08;
        renderer.setClearColor(0x000000, 0);

        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(30, width / height, 0.1, 20);

        // Warm studio key + cool sky/ground fill so the feathered parrot reads
        // clearly inside the deep emerald circular header badge.
        scene.add(new THREE.HemisphereLight(0xfff6e3, 0x164234, 2.3));
        const keyLight = new THREE.DirectionalLight(0xffffff, 2.15);
        keyLight.position.set(-2.2, 3.0, 3.6);
        scene.add(keyLight);
        const fillLight = new THREE.DirectionalLight(0xd9ece2, 0.9);
        fillLight.position.set(2.8, 0.6, 2.2);
        scene.add(fillLight);

        const gltf = await new GLTFLoader().loadAsync(HEADER_BIRD_GLB_URL);
        if (disposed) {
          disposeObject3D(gltf.scene);
          return;
        }

        model = gltf.scene;
        // Apply the folded resting pose (single static evaluation — zero loop).
        mixer = new THREE.AnimationMixer(model);
        const clip =
          gltf.animations.find((c) => c.name === 'FoldedIdle') ??
          gltf.animations.find((c) => c.name === 'Idle') ??
          gltf.animations[0];
        if (clip) {
          const action = mixer.clipAction(clip);
          action.reset();
          action.setEffectiveWeight(1);
          action.play();
          mixer.setTime(prefersReducedMotion ? 0 : Math.min(0.25, clip.duration * 0.15));
        }

        model.updateMatrixWorld(true);
        model.traverse((object) => {
          const skinned = object as typeof object & {
            isSkinnedMesh?: boolean;
            skeleton?: { update: () => void };
            boundingBox?: unknown;
          };
          if (!skinned.isSkinnedMesh) return;
          skinned.skeleton?.update();
          skinned.boundingBox = null;
        });

        // Compute real posed bounding box and frame tightly on the bird so the
        // face, crest, and chest sit centered inside the circular avatar badge.
        const box = new THREE.Box3().setFromObject(model, true);
        const size = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());
        const maxDim = Math.max(size.x, size.y, size.z) || 1;
        const scale = 1.54 / maxDim;
        model.scale.setScalar(scale);
        model.position.set(
          -center.x * scale,
          -center.y * scale + 0.01,
          -center.z * scale,
        );
        // GLB beak and eyes sit on +Z; a subtle three-quarter yaw gives depth.
        model.rotation.set(0, prefersReducedMotion ? 0 : 0.12, 0);
        scene.add(model);

        const fitCamera = () => {
          const radius = (Math.max(size.x * scale, size.y * scale) || 1) * 0.58;
          const fovRad = (camera.fov * Math.PI) / 180;
          const distance = radius / Math.sin(fovRad / 2);
          camera.position.set(0, 0.04, Math.max(distance * 1.04, 2.35));
          camera.lookAt(0, 0.02, 0);
          camera.updateProjectionMatrix();
        };
        fitCamera();

        const renderOnce = () => {
          if (disposed || !renderer || document.hidden) return;
          frameId = 0;
          renderer.render(scene, camera);
        };

        const scheduleRender = () => {
          if (disposed || frameId || document.hidden) return;
          frameId = window.requestAnimationFrame(renderOnce);
        };

        // Draw the initial frame synchronously before flagging ready so there
        // is never a blank flash when switching from SVG to WebGL.
        renderer.render(scene, camera);
        setReady(true);

        resizeObserver = new ResizeObserver(() => {
          if (disposed || !renderer) return;
          const w = Math.max(container.clientWidth, 40);
          const h = Math.max(container.clientHeight, 40);
          camera.aspect = w / h;
          fitCamera();
          renderer.setSize(w, h, false);
          scheduleRender();
        });
        resizeObserver.observe(container);

        onVisibilityChange = () => {
          if (!document.hidden) scheduleRender();
        };
        document.addEventListener('visibilitychange', onVisibilityChange);
      } catch {
        failGracefully();
      }
    })();

    return cleanup;
  }, []);

  return (
    <div
      ref={containerRef}
      className="relative flex h-full w-full items-center justify-center overflow-hidden rounded-full"
      role="img"
      aria-label={label}
    >
      {(!ready || failed) && (
        <BirdAvatar
          className="h-9 w-9"
          idPrefix="chat-header-bird"
          decorative
          wave={!failed}
        />
      )}
      {!failed && (
        <canvas
          ref={canvasRef}
          className={`h-full w-full transition-opacity duration-200 motion-reduce:transition-none ${
            ready ? 'opacity-100' : 'pointer-events-none absolute inset-0 opacity-0'
          }`}
          aria-hidden="true"
        />
      )}
    </div>
  );
}
