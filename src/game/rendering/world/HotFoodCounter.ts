import { Group, MeshStandardMaterial } from 'three';
import { HOT_FOOD } from '../../data/hotFood';
import { KITCHEN_LAYOUT, KITCHEN_STATIONS } from '../../data/kitchenLayout';
import type { GameState, HotFoodDish } from '../../types';
import { createCharacter, createProduce } from '../Models';
import { block, disc, label, PALETTE as C, ring, sphere } from './WorldKit';

const dark = 0x734334;
const copper = 0xb76643;
const warm = 0xf8dca4;

export function createKitchenWorkbench(dish: HotFoodDish) {
  const group = new Group();
  group.name = `kitchen-worktable:${dish}`;
  const width = (KITCHEN_LAYOUT.prepHalfWidth * 2) / 100;
  const depth = (KITCHEN_LAYOUT.prepHalfDepth * 2) / 100;
  const cornTable = dish === 'grilledCorn';
  for (const x of [-0.48, 0.48]) {
    for (const z of [-0.185, 0.185]) block(group, x, 0.21, z, 0.083, 0.41, 0.083, 0xa76f4d);
    block(group, x, 0.35, 0, 0.07, 0.05, depth - 0.1, 0xb17a54);
  }
  block(group, 0, 0.432, 0, width, 0.08, depth, 0xe2b788);
  block(group, -0.15, 0.49, 0, 0.45, 0.036, 0.34, cornTable ? 0xae693f : 0x9e643f);
  for (const index of [0, 1])
    block(group, -0.15, 0.51, -0.1 + index * 0.18, 0.36, 0.004, 0.012, 0xc99160, false);
  disc(group, 0.356, 0.486, 0.05, 0.17, 0.025, cornTable ? 0x688756 : 0xb37b58);

  const finished = createHotFoodDish(dish);
  finished.position.set(-0.15, 0.513, 0);
  finished.scale.setScalar(cornTable ? 1.46 : 0.83);
  finished.rotation.y = cornTable ? 0.72 : -0.18;
  group.add(finished);

  const food = cornTable
    ? (['corn', 'corn'] as const)
    : (['bread', 'cheese', 'tomatoPaste'] as const);
  food.forEach((ingredient, index) => {
    const piece = createProduce(ingredient);
    piece.position.set(0.28 + (index % 2) * 0.13, 0.515, index > 1 ? 0.09 : 0.015);
    piece.scale.setScalar(cornTable ? 0.91 : 0.48);
    piece.rotation.y = index * 1.2 + 0.1;
    if (cornTable) piece.rotation.z = 0.98;
    group.add(piece);
  });

  const station = KITCHEN_STATIONS[dish];
  const guide = ring(group, 0.17, C.gold, 0.028);
  guide.position.x = (station.playerSpot.x - station.center.x) / 100;
  guide.position.z = (station.playerSpot.y - station.center.y) / 100;
  const title = label(group, station.label, 1.06, 0.21, {
    id: `kitchen:${dish}`,
    kind: 'object',
    mount: 'billboard',
    foreground: '#fff8e8',
    background: cornTable ? '#517552' : '#814d47',
    border: false,
  });
  title.object.position.set(0, 0.31, 0.32);
  return {
    group,
    update(time: number, working: boolean): void {
      const motion = working ? Math.sin(time / 155) : 0;
      finished.rotation.y = (cornTable ? 0.72 : -0.18) + motion * 0.12;
      finished.position.y = 0.513 + Math.abs(motion) * 0.025;
    },
  };
}

export function createKitchenChef(dish: HotFoodDish) {
  const cornChef = dish === 'grilledCorn';
  const chef = createCharacter('cashier', cornChef ? 0x7b9360 : 0xbc785f);
  chef.group.name = `kitchen-chef:${dish}`;
  chef.setFacing(cornChef ? 0.07 : -0.07, 1);
  chef.setRegularApron(cornChef ? 0x537958 : 0x9b5e59);
  disc(chef.group, 0, 0.718, 0.001, 0.128, 0.067, 0xf9f3e4);
  for (const [x, z, radius] of [
    [0, -0.022, 0.091],
    [-0.076, 0.008, 0.068],
    [0.077, 0.009, 0.068],
  ])
    sphere(chef.group, x, 0.779, z, radius, 0xfff8e8);
  let lastReach = -Infinity;
  return {
    group: chef.group,
    update(time: number, hired: boolean, working: boolean): void {
      chef.group.visible = hired;
      if (!hired) return;
      if (working && time >= lastReach) {
        chef.reach('place');
        lastReach = time + (cornChef ? 650 : 810);
      }
      chef.animate(time, false);
    },
  };
}

export function createHotFoodDish(dish: HotFoodDish): Group {
  if (dish === 'grilledCorn') return createProduce('grilledCorn');
  const food = new Group();
  block(food, 0, 0.028, 0, 0.32, 0.075, 0.24, 0xaa6035);
  block(food, 0, 0.069, 0, 0.285, 0.038, 0.217, 0xd96343);
  block(food, 0, 0.095, 0, 0.272, 0.03, 0.202, 0xfac75f);
  for (const [x, z] of [
    [-0.075, 0.02],
    [0.045, -0.054],
    [0.085, 0.053],
  ])
    disc(food, x, 0.112, z, 0.021, 0.012, 0xa44f32);
  return food;
}

export function createHotFoodCounter() {
  const group = new Group();
  group.name = 'hot-food-counter';
  block(group, 0, 0.075, 0, 1.29, 0.13, 0.59, dark);
  block(group, 0, 0.34, 0, 1.33, 0.48, 0.63, copper);
  block(group, 0, 0.59, 0, 1.34, 0.07, 0.66, warm);
  block(group, 0, 0.699, -0.29, 1.27, 0.15, 0.045, dark);
  const glass = new MeshStandardMaterial({
    color: 0xffeabd,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
  });
  block(group, 0, 0.765, 0.29, 1.26, 0.22, 0.032, warm).material = glass;
  for (const x of [-0.637, 0.637]) {
    block(group, x, 0.765, 0.025, 0.035, 0.22, 0.55, warm).material = glass;
    block(group, x * 0.81, 0.329, 0.316, 0.11, 0.15, 0.036, warm);
  }
  block(group, 0, 0.613, 0.316, 1.19, 0.03, 0.022, C.gold, false);

  const batches = (['grilledCorn', 'tomatoCheeseToast'] as const).map((dish, dishIndex) => {
    const trayX = dishIndex ? 0.3 : -0.3;
    block(group, trayX, 0.646, 0.006, 0.54, 0.045, 0.49, 0x77716a);
    const portions = Array.from({ length: 4 }, (_, index) => {
      const food = createHotFoodDish(dish);
      food.scale.setScalar(dish === 'grilledCorn' ? 0.5 : 0.58);
      food.position.set(trayX + (index % 2 ? 0.124 : -0.124), 0.678, index < 2 ? -0.117 : 0.116);
      if (dish === 'grilledCorn') food.rotation.y = Math.PI / 2;
      group.add(food);
      return food;
    });
    return { dish, portions };
  });

  const title = label(group, 'Open kitchen', 1.37, 0.27, {
    id: 'hot-food:counter',
    kind: 'object',
    mount: 'billboard',
    foreground: '#fff8e8',
    background: '#813e2a',
    border: false,
  });
  title.object.position.set(0, 0.98, 0.28);
  const stock = label(group, '', 1.16, 0.23, {
    id: 'hot-food:stock',
    kind: 'status',
    mount: 'billboard',
    foreground: '#70432d',
    background: '#fff1d3',
    border: false,
  });
  stock.object.position.set(0, 0.42, 0.38);
  const stand = ring(group, 0.17, C.gold, 0.028);
  stand.position.x = (HOT_FOOD.playerSpot.x - HOT_FOOD.position.x) / 100;
  stand.position.z = (HOT_FOOD.playerSpot.y - HOT_FOOD.position.y) / 100;
  return {
    group,
    update(state: GameState): void {
      const counts = state.hotFood.stock;
      for (const { dish, portions } of batches) {
        portions.forEach((portion, index) => {
          portion.visible = index < counts[dish];
        });
      }
      stock.setText(`🌽 ${counts.grilledCorn}  🍞 ${counts.tomatoCheeseToast}`);
    },
  };
}
