import type { GameState } from '../types';

export const FISH_POND = { x: -190, y: 1350 };
export const FISH_BANK = { x: -190, y: 1282 };
export const FISH_TANK = { x: 1940, y: 740 };
export const FISH_FRY_COST = 48;
export const FISH_BATCH_SIZE = 8;
export const FISH_GROW_MS = 45_000;
export const FISH_WHOLESALE_PRICE = 15;

export function fisheryUnlocked(state: GameState): boolean {
  return state.unlockedProducts.includes('fish');
}

export function atFishBank(state: GameState): boolean {
  const { x, y } = state.player;
  return fisheryUnlocked(state) && Math.hypot(x - FISH_BANK.x, y - FISH_BANK.y) <= 100;
}
