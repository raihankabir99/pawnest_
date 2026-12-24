/**
 * Shared, cached loader for the approved PawNest 3D bird model.
 *
 * Both the floating BirdBot launcher and the Aseel Chat avatar use this module.
 * The GLB is downloaded once per page as an ArrayBuffer and cached in memory,
 * so opening the chat never triggers a second model request. Three.js and the
 * GLTFLoader stay dynamic imports; nothing here runs until a caller asks for
 * the model.
 */
import type { Object3D, Texture } from 'three';

export const BIRDBOT_MODEL_PATH = '/models/birdbot-folded-glide-realistic.glb';

let bufferPromise: Promise<ArrayBuffer> | null = null;
let threePromise: Promise<{
  THREE: typeof import('three');
  GLTFLoader: typeof import('three/examples/jsm/loaders/GLTFLoader.js').GLTFLoader;
}> | null = null;

/** Fetch the GLB once. A failed request clears the cache so a later try can retry. */
export function loadBirdbotModelBuffer(): Promise<ArrayBuffer> {
  if (!bufferPromise) {
    bufferPromise = fetch(BIRDBOT_MODEL_PATH)
      .then((response) => {
        if (!response.ok) throw new Error(`Bird model request failed (${response.status}).`);
        return response.arrayBuffer();
      })
      .catch((error) => {
        bufferPromise = null;
        throw error;
      });
  }
  return bufferPromise;
}

/** Load Three.js and GLTFLoader on demand, once. */
export function loadBirdbotThree() {
  if (!threePromise) {
    threePromise = Promise.all([
      import('three'),
      import('three/examples/jsm/loaders/GLTFLoader.js'),
    ])
      .then(([THREE, loaderModule]) => ({ THREE, GLTFLoader: loaderModule.GLTFLoader }))
      .catch((error) => {
        threePromise = null;
        throw error;
      });
  }
  return threePromise;
}

/**
 * Parse a fresh scene from the cached GLB bytes. Each caller owns its own
 * scene (and must dispose it); the network download is shared.
 */
export async function loadBirdbotGltf() {
  const [buffer, { THREE, GLTFLoader }] = await Promise.all([
    loadBirdbotModelBuffer(),
    loadBirdbotThree(),
  ]);
  const gltf = await new GLTFLoader().parseAsync(buffer.slice(0), '');
  return { THREE, gltf };
}

function disposeMaterial(material: unknown): void {
  if (!material || typeof material !== 'object') return;
  const record = material as Record<string, unknown>;
  for (const value of Object.values(record)) {
    const texture = value as Texture | null;
    if (texture && typeof texture === 'object' && (texture as { isTexture?: boolean }).isTexture) {
      texture.dispose();
    }
  }
  const disposable = material as { dispose?: () => void };
  if (typeof disposable.dispose === 'function') disposable.dispose();
}

/** Free geometries, materials, textures and skeleton data of a parsed model. */
export function disposeBirdbotScene(root: Object3D | null): void {
  if (!root) return;
  root.traverse((node) => {
    const mesh = node as unknown as {
      geometry?: { dispose?: () => void };
      material?: unknown;
      skeleton?: { dispose?: () => void };
    };
    mesh.geometry?.dispose?.();
    if (Array.isArray(mesh.material)) {
      mesh.material.forEach(disposeMaterial);
    } else if (mesh.material) {
      disposeMaterial(mesh.material);
    }
    mesh.skeleton?.dispose?.();
  });
}
