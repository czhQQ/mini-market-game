import { GAME_CONFIG } from './gameConfig';
import type { GameState, HotFoodDish, Vec2 } from '../types';

export const KITCHEN_LAYOUT = {
  bounds: { left: 900, right: 1300, top: -145, bottom: 130 },
  counter: { x: 1100, y: 110 },
  playerSpot: { x: 1100, y: 45 },
  prepHalfWidth: 58,
  prepHalfDepth: 27,
  walkTop: -125,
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

export const northernWalkBound = (state: GameState): number =>
  state.hotFood.purchased ? KITCHEN_LAYOUT.walkTop : GAME_CONFIG.bounds.top;
