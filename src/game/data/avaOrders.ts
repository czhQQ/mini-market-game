import type { AvaOrderId, GameState, ProductId } from '../types';
import { fisheryUnlocked } from './fishery';
import { GAME_CONFIG } from './gameConfig';
import { productById } from './products';

export interface AvaOrder {
  readonly id: AvaOrderId;
  readonly title: string;
  readonly lines: readonly { product: ProductId; quantity: number }[];
  readonly payout: number;
  readonly durationMs: number;
  readonly repeatable: boolean;
}

export const AVA_ORDERS: readonly AvaOrder[] = [
  {
    id: 'kitchen-prep',
    title: 'Kitchen prep',
    lines: [
      { product: 'tomatoPaste', quantity: 8 },
      { product: 'egg', quantity: 6 },
    ],
    payout: 205,
    durationMs: 90_000,
    repeatable: true,
  },
  {
    id: 'community-dinner',
    title: 'Community dinner',
    lines: [
      { product: 'tomatoPaste', quantity: 10 },
      { product: 'corn', quantity: 12 },
    ],
    payout: 325,
    durationMs: 120_000,
    repeatable: true,
  },
  {
    id: 'fish-supper',
    title: 'Fish for the kitchen',
    lines: [{ product: 'fish', quantity: 8 }],
    payout: 225,
    durationMs: 90_000,
    repeatable: false,
  },
  {
    id: 'breakfast-delivery',
    title: 'Breakfast delivery',
    lines: [
      { product: 'bread', quantity: 6 },
      { product: 'cheese', quantity: 4 },
    ],
    payout: 400,
    durationMs: 120_000,
    repeatable: true,
  },
];

export const AVA_DISPLAY_COST = 350;
export const AVA_HANDOFF = { x: -75, y: 2030 };
export const AVA_HANDOFF_SPOT = { x: 3, y: 2030 };
export const AVA_DISPLAY = { x: 1280, y: 1020 };
export const AVA_FIRST_ORDER_WAIT = [20_000, 40_000] as const;
export const AVA_NEXT_ORDER_WAIT = [55_000, 95_000] as const;
const handoffRadius = 90;

export function avaOrderById(id: string): AvaOrder | undefined {
  return AVA_ORDERS.find((order) => order.id === id);
}

export function avaHandoffUnlocked(state: GameState): boolean {
  return (
    (state.upgrades.pasteMachine > 0 && state.unlockedProducts.includes('tomatoPaste')) ||
    fisheryUnlocked(state) ||
    (state.unlockedProducts.includes('bread') && state.unlockedProducts.includes('cheese')) ||
    avaRecoverableCount(state) > 0
  );
}

export function avaOrderAvailable(state: GameState, order: AvaOrder): boolean {
  const progress = state.career.avaOrders;
  return (
    avaHandoffUnlocked(state) &&
    progress.active === null &&
    avaRecoverableCount(state) === 0 &&
    (order.repeatable || !progress.completed.includes(order.id)) &&
    order.lines.every(({ product }) => state.unlockedProducts.includes(product))
  );
}

export function avaAtHandoff(state: GameState): boolean {
  const { x, y } = state.player;
  return Math.hypot(x - AVA_HANDOFF.x, y - AVA_HANDOFF.y) <= handoffRadius;
}

export function avaRecoverableCount(state: GameState): number {
  const result = state.career.avaOrders.lastResult;
  return result?.status === 'expired'
    ? Object.values(result.recoverable).reduce((total, quantity) => total + quantity, 0)
    : 0;
}

export function avaOrderReady(state: GameState): boolean {
  const active = state.career.avaOrders.active;
  if (!active) return false;
  const order = avaOrderById(active.id);
  return (
    !!order && order.lines.every(({ product, quantity }) => active.reserved[product] >= quantity)
  );
}

export function avaBasketCount(state: GameState, product: ProductId): number {
  return state.inventory[product] - state.hotFood.carried[product];
}

export function avaShelfPickup(state: GameState, room: number) {
  const active = state.career.avaOrders.active;
  const order = active && avaOrderById(active.id);
  if (!active || !order || active.remainingMs <= 0 || room <= 0) return null;

  for (const { product, quantity } of order.lines) {
    if (!state.unlockedProducts.includes(product)) continue;
    const shelf = productById(product)!.shelf;
    const toTake = Math.min(
      room,
      state.shelves[product],
      quantity - active.reserved[product] - avaBasketCount(state, product),
    );
    if (
      toTake > 0 &&
      Math.hypot(state.player.x - shelf.x, state.player.y - shelf.y) <=
        GAME_CONFIG.interactionRadius
    )
      return { product, quantity: toTake, shelf };
  }
  return null;
}
