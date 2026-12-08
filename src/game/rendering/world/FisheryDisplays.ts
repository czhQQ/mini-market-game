import { Group, MeshStandardMaterial } from 'three';
import type { Mesh, Scene } from 'three';
import { FISH_BATCH_SIZE, FISH_POND, FISH_TANK } from '../../data/fishery';
import { FISH_POND_HALF_DEPTH, FISH_POND_HALF_WIDTH } from '../../data/worldLayout';
import type { GameState, Vec2 } from '../../types';
import { createPerch } from '../Models';
import { block, disc, label } from './WorldKit';

const place = (group: Group, position: Vec2) =>
  group.position.set((position.x - 640) / 100, 0, (position.y - 390) / 100);
const blue = { rim: 0x477e81, water: 0x52b7bd, depth: 0x227e88, stone: 0xb1d0c6 };

function school(group: Group, capacity: number): Mesh[] {
  return Array.from({ length: capacity }, (_, index) => {
    const fish = createPerch();
    fish.name = `swimming-perch-${index}`;
    fish.visible = false;
    group.add(fish);
    return fish;
  });
}

function swim(
  fish: Mesh[],
  count: number,
  time: number,
  width: number,
  depth: number,
  height: number,
  scale: number,
): void {
  fish.forEach((model, index) => {
    model.visible = index < count;
    if (!model.visible) return;
    const phase = time / (1350 + (index % 3) * 220) + 2.4 * index;
    const radius = 0.66 + (index % 3) * 0.16;
    model.position.set(
      Math.cos(phase) * width * radius,
      height + Math.sin(phase * 1.6) * 0.028,
      Math.sin(phase) * depth * radius,
    );
    model.rotation.y = -Math.atan2(Math.cos(phase) * depth, -Math.sin(phase) * width);
    model.scale.setScalar(scale);
  });
}

export class FisheryDisplays {
  private readonly root = new Group();
  private readonly pond = new Group();
  private readonly tank = new Group();
  private readonly pondFish: Mesh[];
  private readonly tankFish: Mesh[];
  private readonly pondStatus;
  private readonly tankStatus;

  constructor(scene: Scene) {
    this.root.name = 'seafood-displays';
    this.pond.name = 'fish-pond';
    this.tank.name = 'live-fish-tank';
    place(this.pond, FISH_POND);
    place(this.tank, FISH_TANK);
    this.root.add(this.pond, this.tank);
    scene.add(this.root);

    // The gravel joins the existing front path and ends at the bank.
    const path = new Group();
    place(path, { x: FISH_POND.x, y: 1155 });
    this.root.add(path);
    block(path, 1.28, 0.001, 0, 2.73, 0.045, 0.68, 0xe8dfc7, false);
    block(path, 0, 0.002, 0.76, 0.82, 0.046, 1.76, 0xe8dfc7, false);

    const pondWidth = (FISH_POND_HALF_WIDTH * 2) / 100;
    const pondDepth = (FISH_POND_HALF_DEPTH * 2) / 100;
    block(this.pond, 0, 0.09, 0, pondWidth, 0.17, pondDepth, blue.rim);
    block(this.pond, 0, 0.183, 0, pondWidth - 0.22, 0.04, pondDepth - 0.19, blue.depth);
    block(this.pond, 0, 0.208, 0, pondWidth - 0.28, 0.018, pondDepth - 0.23, blue.water);
    for (const side of [-1, 1]) {
      block(this.pond, 0, 0.243, side * 0.417, pondWidth, 0.09, 0.088, blue.stone);
      block(this.pond, side * 1.115, 0.243, 0, 0.09, 0.09, pondDepth, blue.stone);
    }
    for (const [x, z, width] of [
      [-0.69, -0.23, 0.27],
      [-0.52, -0.18, 0.18],
      [0.51, 0.16, 0.36],
    ])
      block(this.pond, x, 0.226, z, width, 0.006, 0.012, 0xa0e5df);
    // An integrated wood landing and supplier stand stay inside the pond footprint.
    for (let index = 0; index < 5; index++)
      block(this.pond, 0.85, 0.28, -0.28 + index * 0.1, 0.48, 0.05, 0.092, 0xc7915e);
    for (const x of [0.74, 1.01]) disc(this.pond, x, 0.34, -0.24, 0.027, 0.14, 0x815939);

    this.pondStatus = label(this.pond, 'Fish pond · 0/8', 1.52, 0.29, {
      id: 'fishery:pond',
      kind: 'area',
      mount: 'billboard',
      foreground: '#fffbed',
      background: '#245e67',
      border: false,
    });
    this.pondStatus.object.position.set(-0.43, 0.68, -0.12);
    const supplier = label(this.pond, 'Fishery supplies', 0.94, 0.26, {
      id: 'fishery:supplier',
      kind: 'area',
      mount: 'billboard',
      foreground: '#684427',
      background: '#ffedc7',
      border: false,
    });
    supplier.object.position.set(0.79, 0.53, 0.03);
    this.pondFish = school(this.pond, FISH_BATCH_SIZE);

    block(this.tank, 0, 0.16, 0, 1.47, 0.31, 0.79, 0xb8d6c4);
    block(this.tank, 0, 0.34, 0, 1.52, 0.095, 0.81, blue.rim);
    block(this.tank, 0, 0.399, 0, 1.42, 0.027, 0.69, blue.depth);
    const glass = block(this.tank, 0, 0.63, 0, 1.42, 0.46, 0.7, blue.water, false);
    glass.material = new MeshStandardMaterial({
      color: blue.water,
      transparent: true,
      opacity: 0.29,
      roughness: 0.38,
      depthWrite: false,
    });
    glass.renderOrder = 1;
    for (const x of [-0.71, 0.71]) {
      for (const z of [-0.35, 0.35]) block(this.tank, x, 0.632, z, 0.035, 0.47, 0.04, blue.stone);
      block(this.tank, x, 0.865, 0, 0.039, 0.029, 0.74, 0xa8ded2);
    }
    for (const z of [-0.35, 0.35]) block(this.tank, 0, 0.865, z, 1.44, 0.029, 0.039, 0xa8ded2);
    block(this.tank, -0.45, 0.863, -0.235, 0.32, 0.012, 0.018, 0xd1f6e6);
    const tankTitle = label(this.tank, 'Live fish tank', 1.42, 0.29, {
      id: 'fishery:tank',
      kind: 'object',
      mount: 'billboard',
      foreground: '#fffbed',
      background: '#245e67',
      border: false,
    });
    tankTitle.object.position.set(0, 1.08, -0.28);
    this.tankStatus = label(this.tank, '0/12', 0.82, 0.25, {
      id: 'fishery:tank-count',
      kind: 'status',
      mount: 'billboard',
      foreground: '#ffffff',
      background: '#397e77',
      border: false,
    });
    this.tankStatus.object.position.set(0, 0.6, 0.43);
    this.tankFish = school(this.tank, 8);
  }

  update(state: GameState, time: number, unlocked: boolean): void {
    this.root.visible = unlocked;
    if (!unlocked) return;
    const ready = state.farms.fish.ready;
    const growing = state.fishery.remainingMs > 0;
    const status = growing
      ? `${Math.ceil(state.fishery.remainingMs / 1000)}s`
      : `${ready}/${FISH_BATCH_SIZE}`;
    this.pondStatus.setText(`Fish pond · ${status}`, '#fffbed', ready ? '#387e63' : '#245e67');
    swim(
      this.pondFish,
      growing ? FISH_BATCH_SIZE : ready,
      time,
      0.82,
      0.25,
      0.285,
      growing ? 0.5 : 1,
    );
    this.tankStatus.setText(`${state.shelves.fish}/${state.shelfCapacities.fish}`);
    swim(this.tankFish, state.shelves.fish, time, 0.53, 0.22, 0.62, 0.72);
  }
}
