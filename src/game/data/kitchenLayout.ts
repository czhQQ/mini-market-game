import { GAME_CONFIG } from './gameConfig';
import type { GameState, HotFoodDish, Vec2 } from '../types';

export const KITCHEN_LAYOUT = {
  bounds: { left: 830, right: 1370, top: -195, bottom: 130 },
  counter: { x: 1100, y: 110 },
  playerSpot: { x: 1100, y: 45 },
  prepHalfWidth: 58,
  prepHalfDepth: 27,
  walkTop: -175,
} as const;

export const KITCHEN_STATIONS = {
  grilledCorn: {
    label: 'Corn worktable',
    center: { x: 995, y: -65 },
    chefSpot: { x: 995, y: -112 },
    playerSpot: { x: 995, y: -12 },
  },
  tomatoCheeseToast: {
    label: 'Toast worktable',
    center: { x: 1205, y: -65 },
    chefSpot: { x: 1205, y: -112 },
    playerSpot: { x: 1205, y: -12 },
  },
} as const satisfies Record<
  HotFoodDish,
  { label: string; center: Vec2; chefSpot: Vec2; playerSpot: Vec2 }
>;

export const HOT_FOOD_RETAIL_BOUNDS = { left: 916, right: 1284, top: 142, bottom: 203 } as const;

const HOT_FOOD_CUSTOMER_OFFSETS = [0, 26, 52];

function hotFoodShelf(label: string, x: number, customerX: number) {
  return {
    label,
    position: { x, y: 172 },
    halfWidth: 52,
    halfDepth: 24,
    stockSpot: { x, y: 126 },
    // Shoppers approach the two inside ends so the grocery displays do not block them.
    customerSpot: (index: number): Vec2 => ({
      x: customerX,
      y: 224 + (HOT_FOOD_CUSTOMER_OFFSETS[index] ?? 0),
    }),
  };
}

export const HOT_FOOD_SHELVES = {
  grilledCorn: hotFoodShelf('Grilled corn shelf', 1008, 1040),
  tomatoCheeseToast: hotFoodShelf('Toast shelf', 1192, 1160),
} as const satisfies Record<HotFoodDish, ReturnType<typeof hotFoodShelf>>;

export const northernWalkBound = (state: GameState): number =>
  state.hotFood.purchased ? KITCHEN_LAYOUT.walkTop : GAME_CONFIG.bounds.top;
