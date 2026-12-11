import type {
  GameState,
  HotFoodDish,
  HotFoodState,
  KitchenChef,
  ProductDefinition,
  ProductId,
} from '../types';
import { GAME_CONFIG } from './gameConfig';
import { HOT_FOOD_SHELVES, KITCHEN_LAYOUT, KITCHEN_STATIONS } from './kitchenLayout';
import { emptyItems, productById } from './products';

export const HOT_FOOD = {
  position: KITCHEN_LAYOUT.counter,
  playerSpot: KITCHEN_LAYOUT.playerSpot,
  halfWidth: 68,
  halfDepth: 34,
  cost: 1250,
  chefCost: 900,
  capacity: 8,
  batchSize: 4,
} as const;

export const HOT_FOOD_CORN_INGREDIENTS = ['corn', 'honey'] as const;
export const HOT_FOOD_TOAST_INGREDIENTS = ['bread', 'cheese', 'tomatoPaste'] as const;
export const HOT_FOOD_INGREDIENTS = [
  ...HOT_FOOD_CORN_INGREDIENTS,
  ...HOT_FOOD_TOAST_INGREDIENTS,
] as const;

export const HOT_FOOD_DISHES: Record<
  HotFoodDish,
  { name: string; price: number; ingredients: readonly ProductId[]; cookMs: number }
> = {
  grilledCorn: {
    name: 'Honey-grilled corn',
    price: 55,
    ingredients: HOT_FOOD_CORN_INGREDIENTS,
    cookMs: 6000,
  },
  tomatoCheeseToast: {
    name: 'Tomato cheese toast',
    price: 99,
    ingredients: HOT_FOOD_TOAST_INGREDIENTS,
    cookMs: 7000,
  },
};

export const HOT_FOOD_MENU = ['grilledCorn', 'tomatoCheeseToast'] as const;

export function createHotFood(): HotFoodState {
  const chefAt = (dish: HotFoodDish): KitchenChef => ({
    hired: false,
    target: 2,
    job: null,
    position: { ...KITCHEN_STATIONS[dish].chefSpot },
    phase: 'idle',
    ingredients: emptyItems(),
    portions: 0,
  });
  return {
    purchased: false,
    stock: { grilledCorn: 0, tomatoCheeseToast: 0 },
    sold: { grilledCorn: 0, tomatoCheeseToast: 0 },
    revenue: 0,
    carried: emptyItems(),
    staged: emptyItems(),
    ready: { grilledCorn: 0, tomatoCheeseToast: 0 },
    manualJob: null,
    playerTray: null,
    chefs: {
      grilledCorn: chefAt('grilledCorn'),
      tomatoCheeseToast: chefAt('tomatoCheeseToast'),
    },
    pantryCorn: 0,
    reserveCorn: 0,
  };
}

export function hotFoodUnlocked(state: GameState): boolean {
  return state.upgrades.expansion >= 3 && state.unlockedProducts.includes('corn');
}

export function hotFoodDishUnlocked(state: GameState, dish: HotFoodDish): boolean {
  return HOT_FOOD_DISHES[dish].ingredients.every((id) => state.unlockedProducts.includes(id));
}

export function hotFoodCookMs(state: GameState, dish: HotFoodDish): number {
  return Math.round(
    HOT_FOOD_DISHES[dish].cookMs / (1 + 0.18 * Math.max(0, state.upgrades.grillMachine - 1)),
  );
}

export function hotFoodChefShortage(state: GameState, dish: HotFoodDish): ProductId | null {
  return (
    HOT_FOOD_DISHES[dish].ingredients.find(
      (id) =>
        state.hotFood.chefs[dish].ingredients[id] +
          state.shelves[id] +
          (id === 'corn' ? state.hotFood.pantryCorn : 0) ===
        0,
    ) ?? null
  );
}

export function hotFoodRetailShelfAt(state: GameState): HotFoodDish | null {
  if (!state.hotFood.purchased) return null;
  return (
    HOT_FOOD_MENU.find((dish) => {
      const { x, y } = HOT_FOOD_SHELVES[dish].stockSpot;
      return Math.hypot(state.player.x - x, state.player.y - y) <= 42;
    }) ?? null
  );
}

export function hotFoodStationAt(state: GameState): HotFoodDish | null {
  if (!state.hotFood.purchased) return null;
  return (
    HOT_FOOD_MENU.find((dish) => {
      const { x, y } = KITCHEN_STATIONS[dish].playerSpot;
      return Math.hypot(state.player.x - x, state.player.y - y) <= 56;
    }) ?? null
  );
}

export function atHotFoodCounter(state: GameState): boolean {
  const { x, y } = HOT_FOOD.playerSpot;
  return (
    state.hotFood.purchased &&
    (Math.hypot(state.player.x - x, state.player.y - y) <= 63 || hotFoodStationAt(state) !== null)
  );
}

export function canPlateAtHotFood(state: GameState, dish: HotFoodDish): boolean {
  return hotFoodRetailShelfAt(state) === dish;
}

export function hotFoodBasketCount(state: GameState, product: ProductId): number {
  return state.inventory[product] - (state.career.avaOrders.active?.carried?.[product] ?? 0);
}

export function hotFoodShelvedRoom(state: GameState, dish: HotFoodDish): number {
  const inCustomerBaskets = state.customers.filter(
    ({ hotFoodAddOn }) => hotFoodAddOn?.dish === dish && hotFoodAddOn.phase === 'collected',
  ).length;
  return Math.max(0, HOT_FOOD.capacity - state.hotFood.stock[dish] - inCustomerBaskets);
}

export function hotFoodShelfPickup(state: GameState, room: number) {
  if (!state.hotFood.purchased || room <= 0) return null;
  const { staged } = state.hotFood;
  let nearest: { product: ProductId; quantity: number; shelf: ProductDefinition['shelf'] } | null =
    null;
  let shortest = Infinity;
  for (const product of HOT_FOOD_INGREDIENTS) {
    if (!state.unlockedProducts.includes(product)) continue;
    const shelf = productById(product)!.shelf;
    const side = Boolean(shelf.facing);
    const distance = Math.hypot(
      Math.max(0, Math.abs(state.player.x - shelf.x) - (side ? 44 : 78)),
      Math.max(0, Math.abs(state.player.y - shelf.y) - (side ? 78 : 44)),
    );
    if (distance > GAME_CONFIG.interactionRadius / 2 || distance >= shortest) continue;
    const quantity = Math.min(
      room,
      state.shelves[product],
      HOT_FOOD.batchSize - staged[product] - hotFoodBasketCount(state, product),
    );
    if (quantity > 0) {
      nearest = { product, quantity, shelf };
      shortest = distance;
    }
  }
  return nearest;
}
