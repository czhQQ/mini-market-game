import { OFFICE_WALLS, OFFICE_FURNITURE } from './office';
import { AVA_DISPLAY, AVA_HANDOFF, avaHandoffUnlocked } from './avaOrders';
import { BREAKFAST_COMBO } from './comboDisplay';
import { GAME_CONFIG } from './gameConfig';
import { FISH_POND, fisheryUnlocked } from './fishery';
import { HOT_FOOD_SHELVES, KITCHEN_LAYOUT, KITCHEN_STATIONS } from './kitchenLayout';
import { MACHINES } from './machines';
import { PRODUCTS, shelfBuilt } from './products';
import type { GameState, Vec2 } from '../types';

export const LAYOUT_VERSION = 5 as const;
export const FISH_POND_HALF_WIDTH = 116;
export const FISH_POND_HALF_DEPTH = 46;
export interface Rect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}
export const STORE_WALLS: Rect[] = [
  { left: 90, right: 2110, top: 120, bottom: 140 },
  { left: 90, right: 110, top: 130, bottom: 580 },
  { left: 90, right: 110, top: 700, bottom: 1100 },
  { left: 2090, right: 2110, top: 130, bottom: 1100 },
  { left: 100, right: 1000, top: 1090, bottom: 1110 },
  { left: 1200, right: 2100, top: 1090, bottom: 1110 },
];
const kitchenBounds = KITCHEN_LAYOUT.bounds;
export const KITCHEN_REAR_OPENING: Rect = {
  ...STORE_WALLS[0],
  left: kitchenBounds.left,
  right: kitchenBounds.right,
};
export const STORE_WALLS_WITH_OPENING: Rect[] = [
  { ...STORE_WALLS[0], right: kitchenBounds.left },
  { ...STORE_WALLS[0], left: kitchenBounds.right },
  ...STORE_WALLS.slice(1),
];
export const KITCHEN_WALLS: Rect[] = [
  {
    left: kitchenBounds.left - 10,
    right: kitchenBounds.right + 10,
    top: kitchenBounds.top,
    bottom: kitchenBounds.top + 20,
  },
  {
    left: kitchenBounds.left - 10,
    right: kitchenBounds.left + 10,
    top: kitchenBounds.top,
    bottom: STORE_WALLS[0].bottom,
  },
  {
    left: kitchenBounds.right - 10,
    right: kitchenBounds.right + 10,
    top: kitchenBounds.top,
    bottom: STORE_WALLS[0].bottom,
  },
];
const OPEN_KITCHEN_STORE_WALLS = [...STORE_WALLS_WITH_OPENING, ...KITCHEN_WALLS];

export const storeWalls = (state: GameState): Rect[] =>
  state.hotFood.purchased ? OPEN_KITCHEN_STORE_WALLS : STORE_WALLS;

const ORIGINAL_NORTH_BOUNDARY: Rect[] = [
  {
    left: GAME_CONFIG.bounds.left - 1024,
    right: kitchenBounds.left,
    top: kitchenBounds.top - 1024,
    bottom: GAME_CONFIG.bounds.top,
  },
  {
    left: kitchenBounds.right,
    right: GAME_CONFIG.bounds.right + 1024,
    top: kitchenBounds.top - 1024,
    bottom: GAME_CONFIG.bounds.top,
  },
];
export const rectangle = (point: Vec2, halfWidth: number, halfDepth: number): Rect => ({
  left: point.x - halfWidth,
  right: point.x + halfWidth,
  top: point.y - halfDepth,
  bottom: point.y + halfDepth,
});
export function worldSolids(state: GameState): Rect[] {
  const solids = [...storeWalls(state), ...OFFICE_WALLS, ...OFFICE_FURNITURE];
  for (const product of PRODUCTS)
    if (shelfBuilt(state, product)) {
      const side = Boolean(product.shelf.facing);
      solids.push(rectangle(product.shelf, side ? 44 : 78, side ? 78 : 44));
    }
  for (const machine of MACHINES)
    if (state.upgrades[machine.upgrade]) solids.push(rectangle(machine.position, 118, 36));
  for (const counter of [
    GAME_CONFIG.checkout,
    ...(state.upgrades.secondCashier ? [GAME_CONFIG.secondCheckout] : []),
    ...(state.upgrades.thirdCashier ? [GAME_CONFIG.thirdCheckout] : []),
  ])
    solids.push({
      left: counter.x - 37,
      right: counter.x + 37,
      top: counter.y - 53,
      bottom: counter.y + 35,
    });
  if (state.upgrades.driveThrough) solids.push(rectangle(GAME_CONFIG.driveThroughWindow, 36, 45));
  solids.push(rectangle(GAME_CONFIG.trash, 32, 32));
  if (avaHandoffUnlocked(state)) solids.push(rectangle(AVA_HANDOFF, 60, 33));
  if (state.career.avaOrders.displayPurchased) solids.push(rectangle(AVA_DISPLAY, 64, 38));
  if (state.comboDisplay.purchased) solids.push(rectangle(BREAKFAST_COMBO.position, 64, 38));
  if (state.hotFood.purchased) {
    for (const { position, halfWidth, halfDepth } of Object.values(HOT_FOOD_SHELVES))
      solids.push(rectangle(position, halfWidth, halfDepth));
    for (const { center } of Object.values(KITCHEN_STATIONS))
      solids.push(rectangle(center, KITCHEN_LAYOUT.prepHalfWidth, KITCHEN_LAYOUT.prepHalfDepth));
    solids.push(...ORIGINAL_NORTH_BOUNDARY);
  }
  if (fisheryUnlocked(state))
    solids.push(rectangle(FISH_POND, FISH_POND_HALF_WIDTH, FISH_POND_HALF_DEPTH));
  return solids;
}
export function crossesRect(start: Vec2, end: Vec2, rect: Rect): boolean {
  let enter = 0,
    exit = 1;
  for (const [origin, delta, low, high] of [
    [start.x, end.x - start.x, rect.left + 0.001, rect.right - 0.001],
    [start.y, end.y - start.y, rect.top + 0.001, rect.bottom - 0.001],
  ]) {
    if (Math.abs(delta) < 1e-9) {
      if (origin < low || origin > high) return false;
    } else {
      const a = (low - origin) / delta,
        b = (high - origin) / delta;
      enter = Math.max(enter, Math.min(a, b));
      exit = Math.min(exit, Math.max(a, b));
      if (enter >= exit) return false;
    }
  }
  return enter < exit;
}
