import { GAME_CONFIG } from './gameConfig';
import type { GameState } from '../types';

export const KITCHEN_LAYOUT = {
  bounds: { left: 900, right: 1300, top: -145, bottom: 130 },
  counter: { x: 1100, y: 110 },
  playerSpot: { x: 1100, y: 45 },
  chefSpot: { x: 1170, y: 12 },
  prepBench: { x: 1100, y: -94 },
  prepHalfWidth: 94,
  prepHalfDepth: 28,
  walkTop: -125,
} as const;

export const northernWalkBound = (state: GameState): number =>
  state.hotFood.purchased ? KITCHEN_LAYOUT.walkTop : GAME_CONFIG.bounds.top;
