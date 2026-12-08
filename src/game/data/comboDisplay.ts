import type { GameState, Vec2 } from '../types';
import { productById } from './products';

export const BREAKFAST_COMBO = {
  position: { x: 735, y: 1015 },
  cost: 750,
  price: 49,
} as const;

export const breakfastComboPremium = (): number =>
  BREAKFAST_COMBO.price - productById('egg')!.sellingPrice - productById('bread')!.sellingPrice;

export function comboDisplayUnlocked(state: GameState): boolean {
  return state.career.avaOrders.completed.length > 0 && state.unlockedProducts.includes('bread');
}

export function canBuyComboDisplay(state: GameState): boolean {
  return (
    !state.comboDisplay.purchased &&
    comboDisplayUnlocked(state) &&
    state.money >= BREAKFAST_COMBO.cost
  );
}

export function breakfastComboStock(state: GameState): number {
  return Math.min(state.shelves.egg, state.shelves.bread);
}

export function breakfastComboStandSpot(index: number): Vec2 {
  return {
    x: BREAKFAST_COMBO.position.x + (index === 0 ? 0 : index === 1 ? -28 : 28),
    y: BREAKFAST_COMBO.position.y - 72,
  };
}
