import { GAME_CONFIG } from './gameConfig';
import type { CashPointId, GameState, Vec2 } from '../types';

export const CASH_POINTS: { id: CashPointId; name: string; position: Vec2 }[] = [
  { id: 'store', name: 'Checkout 1', position: GAME_CONFIG.storeCash },
  { id: 'second', name: 'Checkout 2', position: GAME_CONFIG.secondCash },
  { id: 'third', name: 'Checkout 3', position: GAME_CONFIG.thirdCash },
  { id: 'drive', name: 'Drive-through', position: GAME_CONFIG.driveCash },
];
export function cashPointOpen(state: GameState, id: CashPointId): boolean {
  switch (id) {
    case 'store':
      return true;
    case 'second':
      return state.upgrades.secondCashier > 0;
    case 'third':
      return state.upgrades.thirdCashier > 0;
    case 'drive':
      return state.upgrades.driveThrough > 0;
  }
}
export const cashPosition = (id: CashPointId): Vec2 =>
  CASH_POINTS.find((point) => point.id === id)!.position;
export const uncollectedCash = (state: GameState): number =>
  CASH_POINTS.reduce(
    (sum, { id }) => sum + state.cashStacks[id].amount,
    state.office.vault + state.office.accountant.carrying,
  );

const compactCash = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  maximumFractionDigits: 1,
});
/** Short world signs only; the ledger and HUD retain the exact amount. */
export const cashLabelAmount = (amount: number): string =>
  `$${amount < 10000 ? amount.toLocaleString('en-US') : compactCash.format(amount)}`;
