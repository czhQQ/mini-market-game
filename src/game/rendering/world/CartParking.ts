import { GAME_CONFIG } from '../../data/gameConfig';

const compactRack = { width: 150, depth: 82, columns: 5, slots: 15, columnSpacing: 26 };
const extendedRack = { width: 216, depth: 82, columns: 7, slots: 20, columnSpacing: 29 };
// Keep the door-side edge of the original rack so each expansion follows the wall.
const leftEdge = GAME_CONFIG.cartStation.x - 67;

export function cartRackLayout(capacity: number) {
  return capacity > 12 ? extendedRack : compactRack;
}

export function cartRackCenter(layout: ReturnType<typeof cartRackLayout>) {
  return { x: leftEdge + layout.width / 2, y: GAME_CONFIG.cartStation.y };
}

export function cartRackOffset(layout: ReturnType<typeof cartRackLayout>, index: number) {
  return {
    x: ((index % layout.columns) - (layout.columns - 1) / 2) * layout.columnSpacing,
    y: (1 - Math.floor(index / layout.columns)) * 24,
  };
}
