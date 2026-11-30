import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Int8BufferAttribute, Uint8BufferAttribute } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// Convert the original, texture-free Blender models to native Three geometry and clips.
// Positions remain in world units. Normals and vertex colours fit normalized GPU bytes.
function compactGeometry(scene) {
  scene.traverse((node) => {
    if (!node.isMesh) return;
    const geometry = node.geometry;
    for (const name of ['normal', 'color']) {
      const attribute = geometry.getAttribute(name);
      if (!attribute || !attribute.isBufferAttribute) continue;
      const normal = name === 'normal';
      const BufferAttribute = normal ? Int8BufferAttribute : Uint8BufferAttribute;
      const converted = new BufferAttribute(
        attribute.count * attribute.itemSize,
        attribute.itemSize,
        true,
      );
      for (let i = 0; i < attribute.count; i++) {
        for (let component = 0; component < attribute.itemSize; component++) {
          converted.setComponent(i, component, attribute.getComponent(i, component));
        }
      }
      geometry.setAttribute(name, converted);
    }
  });
}

function sceneData(scene, modelIndex) {
  const uuids = new Map();
  const uuidPattern = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
  return JSON.stringify(scene.toJSON(), (key, value) => {
    if (typeof value === 'number') return Number(value.toFixed(5));
    if (typeof value !== 'string' || !uuidPattern.test(value)) return value;
    if (!uuids.has(value)) {
      const prefix = String(modelIndex + 1).padStart(8, '0');
      uuids.set(value, prefix + '-0000-4000-8000-' + String(uuids.size + 1).padStart(12, '0'));
    }
    return uuids.get(value);
  });
}

export async function buildModelScripts(root, output) {
  const ids = ['models/market', 'models/player', 'animations/cart-walk', 'animations/reach'];
  for (const [index, id] of ids.entries()) {
    const bytes = await readFile(join(root, 'public', id + '.glb'));
    const model = await new GLTFLoader().parseAsync(
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
      '',
    );
    compactGeometry(model.scene);
    model.scene.animations = model.animations;
    const data = sceneData(model.scene, index);
    if (/"(?:textures|images)"\s*:/.test(data))
      throw new Error('Model needs a local texture pipeline: ' + id);
    const code =
      'window.miniMarketModels = window.miniMarketModels || {};\n' +
      'window.miniMarketModels[' +
      JSON.stringify(id) +
      '] = ' +
      data +
      ';\n';
    await writeFile(join(output, 'art-' + id.split('/').pop() + '.js'), code);
  }
}
