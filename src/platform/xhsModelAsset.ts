import { Group, ObjectLoader, type Object3DJSON } from 'three';
import type { ModelArt, ModelId } from '../game/rendering/modelAsset';

declare global {
  interface Window {
    miniMarketModels?: Partial<Record<ModelId, Object3DJSON>>;
  }
}

/** All model geometry, skeletons and clips are local, texture-free Three scene data. */
export async function loadModelAsset(id: ModelId): Promise<ModelArt> {
  const data = window.miniMarketModels?.[id];
  if (!data) throw new Error('Missing market model: ' + id);
  const scene = new ObjectLoader().parse(data);
  if (!(scene instanceof Group)) throw new Error('Invalid market model: ' + id);
  delete window.miniMarketModels![id];
  return { scene, animations: scene.animations };
}
