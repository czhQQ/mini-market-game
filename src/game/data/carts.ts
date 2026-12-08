import { GAME_CONFIG } from './gameConfig';
import { cartCapacity } from './upgrades';
import type { CustomerData, GameState } from '../types';

/** The last segment of the exit route starts at the cart return station. */
export function hasReturnedCart(customer: CustomerData): boolean {
  if (customer.state !== 'LEAVING' || customer.path.length !== 1) return false;
  const waypoint = customer.path[0];
  return waypoint.x === GAME_CONFIG.customerExit.x && waypoint.y === GAME_CONFIG.customerExit.y;
}

export function availableCartCount(state: GameState): number {
  let available = cartCapacity(state);
  for (const customer of state.customers) if (!hasReturnedCart(customer)) available--;
  return Math.max(0, available);
}
