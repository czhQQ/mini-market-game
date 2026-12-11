import type { GameState, HotFoodDish, HotFoodState, ProductId } from '../types';
import { GAME_CONFIG } from './gameConfig';
import { emptyItems, productById } from './products';
import { playerLevel } from './upgrades';

export const HOT_FOOD = {
  position: { x: 1100, y: 365 },
  playerSpot: { x: 1100, y: 305 },
  halfWidth: 68,
  halfDepth: 34,
  cost: 1250,
  capacity: 8,
  batchSize: 4,
  toastCookMs: 7000,
} as const;

export const HOT_FOOD_DISHES = {
  grilledCorn: { name: 'Grilled corn plate', price: 29 },
  tomatoCheeseToast: { name: 'Tomato cheese toast', price: 99 },
} as const;

export const HOT_FOOD_TOAST_INGREDIENTS = ['bread', 'cheese', 'tomatoPaste'] as const;
export const HOT_FOOD_INGREDIENTS = ['grilledCorn', ...HOT_FOOD_TOAST_INGREDIENTS] as const;

export function createHotFood(): HotFoodState {
  return {
    purchased: false,
    stock: { grilledCorn: 0, tomatoCheeseToast: 0 },
    sold: { grilledCorn: 0, tomatoCheeseToast: 0 },
    revenue: 0,
    carried: emptyItems(),
    staged: emptyItems(),
    toastRemainingMs: 0,
    toastReady: 0,
  };
}

export function hotFoodUnlocked(state: GameState): boolean {
  return (
    playerLevel(state.xp) >= 15 &&
    HOT_FOOD_INGREDIENTS.every((id) => state.unlockedProducts.includes(id))
  );
}

export function atHotFoodCounter(state: GameState): boolean {
  const { x, y } = state.player;
  return (
    state.hotFood.purchased &&
    Math.hypot(x - HOT_FOOD.playerSpot.x, y - HOT_FOOD.playerSpot.y) <= 42
  );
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
  const { staged, toastRemainingMs, toastReady } = state.hotFood;
  for (const product of HOT_FOOD_INGREDIENTS) {
    if (!state.unlockedProducts.includes(product)) continue;
    if (product !== 'grilledCorn' && (toastRemainingMs || toastReady)) continue;
    const shelf = productById(product)!.shelf;
    if (
      Math.hypot(state.player.x - shelf.x, state.player.y - shelf.y) > GAME_CONFIG.interactionRadius
    )
      continue;
    const quantity = Math.min(
      room,
      state.shelves[product],
      HOT_FOOD.batchSize - staged[product] - hotFoodBasketCount(state, product),
    );
    if (quantity > 0) return { product, quantity, shelf };
  }
  return null;
}
