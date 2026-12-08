import { GAME_CONFIG } from './gameConfig';
import type { CustomerState } from '../types';

export const PRIMARY_CHECKOUT = {
  id: 'store',
  position: GAME_CONFIG.checkout,
  cashier: GAME_CONFIG.cashierSpot,
  progress: 'checkoutProgress',
  queueing: 'QUEUEING',
  paying: 'PAYING',
} as const;

export const SECOND_CHECKOUT = {
  id: 'second',
  upgrade: 'secondCashier',
  position: GAME_CONFIG.secondCheckout,
  cashier: GAME_CONFIG.secondCashierSpot,
  queueStart: GAME_CONFIG.secondQueueStart,
  progress: 'secondCheckoutProgress',
  moving: 'MOVING_TO_SECOND_CHECKOUT',
  queueing: 'SECOND_QUEUEING',
  paying: 'SECOND_PAYING',
} as const;

export const THIRD_CHECKOUT = {
  id: 'third',
  upgrade: 'thirdCashier',
  position: GAME_CONFIG.thirdCheckout,
  cashier: GAME_CONFIG.thirdCashierSpot,
  queueStart: GAME_CONFIG.thirdQueueStart,
  progress: 'thirdCheckoutProgress',
  moving: 'MOVING_TO_THIRD_CHECKOUT',
  queueing: 'THIRD_QUEUEING',
  paying: 'THIRD_PAYING',
} as const;

export const EXTRA_CHECKOUTS = [SECOND_CHECKOUT, THIRD_CHECKOUT] as const;
export type ExtraCheckout = (typeof EXTRA_CHECKOUTS)[number];
export type CheckoutLane = typeof PRIMARY_CHECKOUT | ExtraCheckout;

export function extraCheckoutFor(state: CustomerState): ExtraCheckout | undefined {
  return EXTRA_CHECKOUTS.find(
    (lane) => state === lane.moving || state === lane.queueing || state === lane.paying,
  );
}
