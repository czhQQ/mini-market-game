import type { CustomerData, GameState } from '../types';
import { extraCheckoutFor } from '../data/checkouts';
import { remainingCustomerNeed } from './CustomerSystem';

export const CUSTOMER_REACTIONS = { queueDelayMs: 30000, purchaseDurationMs: 2200 } as const;

/** Quiet by default: reactions explain an actual sale or a current service problem. */
export function customerEmoji(state: GameState, customer: CustomerData): string {
  if (customer.state === 'LEAVING')
    return !customer.unhappy && customer.waitTime < CUSTOMER_REACTIONS.purchaseDurationMs
      ? '🙂'
      : '';
  if (
    customer.state === 'WAITING_FOR_PRODUCT' &&
    remainingCustomerNeed(customer) > 0 &&
    state.shelves[customer.targetProduct] === 0
  )
    return '😕';
  const lane = extraCheckoutFor(customer.state);
  if (
    (customer.state === 'MOVING_TO_CHECKOUT' ||
      customer.state === 'QUEUEING' ||
      customer.state === lane?.moving ||
      customer.state === lane?.queueing) &&
    (customer.checkoutWaitElapsed ?? 0) >= CUSTOMER_REACTIONS.queueDelayMs
  )
    return '😠';
  return '';
}
