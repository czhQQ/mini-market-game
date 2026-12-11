import { Group, MeshStandardMaterial } from 'three';
import { HOT_FOOD } from '../../data/hotFood';
import { KITCHEN_LAYOUT } from '../../data/kitchenLayout';
import type { GameState, HotFoodDish } from '../../types';
import { createCharacter, createProduce } from '../Models';
import { block, disc, label, PALETTE as C, ring, sphere } from './WorldKit';

const dark = 0x734334;
const copper = 0xb76643;
const warm = 0xf8dca4;

export function createKitchenWorkbench() {
  const group = new Group();
  group.name = 'kitchen-workbench';
  const width = (KITCHEN_LAYOUT.prepHalfWidth * 2) / 100;
  const depth = (KITCHEN_LAYOUT.prepHalfDepth * 2) / 100;
  block(group, 0, 0.23, 0, width - 0.04, 0.45, depth - 0.04, 0x738477);
  block(group, 0, 0.49, 0, width, 0.08, depth, 0xe0d6bf);
  for (const x of [-0.6, -0.29, 0.27, 0.57]) {
    block(group, x, 0.24, depth / 2, 0.25, 0.34, 0.034, 0x89978a);
    block(group, x, 0.36, depth / 2 + 0.027, 0.11, 0.025, 0.041, 0xd7dcd0);
  }
  block(group, -0.49, 0.56, 0, 0.64, 0.08, 0.43, 0x484445);
  block(group, 0.03, 0.555, 0, 0.26, 0.06, 0.33, 0xa56748);
  block(group, 0.52, 0.68, 0, 0.57, 0.29, 0.42, 0x87786d);
  block(group, 0.52, 0.68, 0.207, 0.41, 0.17, 0.035, 0x473d3b);
  block(group, 0.52, 0.78, 0.24, 0.34, 0.023, 0.038, 0xd1c7b2);
  const ovenLight = block(group, 0.52, 0.668, 0.229, 0.31, 0.093, 0.015, 0xefd18a);
  for (const x of [-0.65, -0.35]) {
    disc(group, x, 0.605, 0, 0.12, 0.013, 0x292e2e);
    disc(group, x, 0.617, 0, 0.087, 0.013, 0x817865);
  }
  const heat = [-0.65, -0.35].map((x) => disc(group, x, 0.626, 0, 0.065, 0.012, 0xde783e));
  const steady = { x: -0.65, z: 0 };
  const steam = Array.from({ length: 3 }, () =>
    sphere(group, steady.x, 0.66, steady.z, 0.022, 0xf7f3e6),
  );
  for (const marker of [...heat, ovenLight, ...steam]) marker.visible = false;
  return {
    group,
    update(state: GameState, time: number): void {
      const manualDish = state.hotFood.manualJob?.dish;
      const chefDish = state.hotFood.chef.job?.dish;
      const grilling = manualDish === 'grilledCorn' || chefDish === 'grilledCorn';
      for (const disc of heat) disc.visible = grilling;
      ovenLight.visible = manualDish === 'tomatoCheeseToast' || chefDish === 'tomatoCheeseToast';
      steam.forEach((puff, index) => {
        puff.visible = grilling;
        if (!grilling) return;
        const rise = ((time + index * 420) % 1250) / 1250;
        puff.position.set(steady.x + Math.sin(rise * Math.PI) * 0.12, 0.65 + rise * 0.48, 0.01);
        puff.scale.setScalar(0.025 * (1.2 - rise));
      });
    },
  };
}

export function createKitchenChef() {
  const chef = createCharacter('cashier', 0xb66643);
  chef.group.name = 'kitchen-chef';
  chef.setFacing(-0.65, -1);
  chef.setRegularApron(0x576f59);
  disc(chef.group, 0, 0.718, 0.001, 0.128, 0.067, 0xf9f3e4);
  for (const [x, z, radius] of [
    [0, -0.022, 0.091],
    [-0.076, 0.008, 0.068],
    [0.077, 0.009, 0.068],
  ])
    sphere(chef.group, x, 0.779, z, radius, 0xfff8e8);
  return chef;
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
