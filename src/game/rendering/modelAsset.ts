import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';

export type ModelId =
  'models/market' | 'models/player' | 'animations/cart-walk' | 'animations/reach';
export type ModelArt = Pick<GLTF, 'scene' | 'animations'>;

export async function loadModelAsset(id: ModelId): Promise<ModelArt> {
  const url = import.meta.env.BASE_URL + id + '.glb';
  const loader = new GLTFLoader();
  if (id.startsWith('animations/')) return loader.loadAsync(url);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error('Model unavailable: ' + id);
    return await loader.parseAsync(await response.arrayBuffer(), '');
  } finally {
    clearTimeout(timeout);
  }
}
