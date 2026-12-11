import { Group } from 'three';
import { HOT_FOOD } from '../../data/hotFood';
import type { GameState, HotFoodDish } from '../../types';
import { createProduce } from '../Models';
import { block, disc, label, PALETTE as C, ring } from './WorldKit';

const dark = 0x734334;
const copper = 0xb76643;
const warm = 0xf8dca4;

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
  block(group, 0, 0.89, -0.29, 1.27, 0.53, 0.045, dark);
  for (const x of [-0.637, 0.637]) {
    block(group, x, 0.88, 0, 0.056, 0.53, 0.65, copper);
    block(group, x * 0.81, 0.329, 0.316, 0.11, 0.15, 0.036, warm);
  }
  block(group, 0, 1.137, -0.033, 1.37, 0.126, 0.66, copper);
  block(group, 0, 1.065, 0.082, 1.19, 0.028, 0.07, C.gold, false);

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

  const title = label(group, 'Hot food counter', 1.37, 0.27, {
    id: 'hot-food:counter',
    kind: 'object',
    mount: 'billboard',
    foreground: '#fff8e8',
    background: '#813e2a',
    border: false,
  });
  title.object.position.set(0, 1.39, -0.11);
  const stock = label(group, '', 1.16, 0.23, {
    id: 'hot-food:stock',
    kind: 'status',
    mount: 'billboard',
    foreground: '#70432d',
    background: '#fff1d3',
    border: false,
  });
  stock.object.position.set(0, 0.39, 0.36);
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
