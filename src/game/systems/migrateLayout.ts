import { customerShelfSpot } from '../data/standSpots';
import { GAME_CONFIG } from '../data/gameConfig';
import { extraCheckoutFor } from '../data/checkouts';
import { cashPosition } from '../data/cashPoints';
import { productById } from '../data/products';
import type { GameState } from '../types';
import { orderedQueue, queuePosition } from './CustomerSystem';
import { exitRoute, walkRoute } from './Navigation';

/** One-time relocation only. Balances, goods, purchases, XP and encounter outcomes stay intact. */
export function migrateLayout(state: GameState): void {
  state.player = { ...GAME_CONFIG.playerStart };
  state.workers.forEach((worker, index) => {
    Object.assign(worker, { x: GAME_CONFIG.helperHub.x + index * 25, y: GAME_CONFIG.helperHub.y });
    worker.target = { x: worker.x, y: worker.y };
    worker.path = [];
    worker.task = 'idle';
    worker.actionElapsed = 0;
  });
  const queue = orderedQueue(state);
  const shelfWaiters = new Map<string, number>();
  state.customers.forEach((customer, index) => {
    const queueIndex = queue.indexOf(customer);
    const lane = extraCheckoutFor(customer.state);
    if (queueIndex >= 0) {
      Object.assign(customer, queuePosition(queueIndex));
      if (customer.state !== 'PAYING') customer.state = 'QUEUEING';
      customer.path = [];
    } else if (lane) {
      Object.assign(customer, lane.queueStart);
      if (customer.state !== lane.paying) customer.state = lane.queueing;
      customer.path = [];
    } else if (customer.state === 'LEAVING') {
      Object.assign(customer, {
        x: GAME_CONFIG.entrance.x + index * 12,
        y: GAME_CONFIG.entrance.y - 65,
      });
      customer.path = exitRoute(state, customer);
    } else if (customer.state === 'ENTERING') {
      Object.assign(customer, {
        x: GAME_CONFIG.customerSpawn.x - index * 30,
        y: GAME_CONFIG.customerSpawn.y,
      });
      customer.path = [
        { ...GAME_CONFIG.cartStation },
        { ...GAME_CONFIG.entranceOutside },
        { ...GAME_CONFIG.entrance },
      ];
    } else {
      const slot = shelfWaiters.get(customer.targetProduct) ?? 0;
      shelfWaiters.set(customer.targetProduct, slot + 1);
      const product = productById(customer.targetProduct)!;
      Object.assign(customer, customerShelfSpot(product, slot));
      customer.state = 'WAITING_FOR_PRODUCT';
      customer.path = [];
    }
  });
  state.driveThroughOrders.forEach((order, index) => {
    order.x =
      GAME_CONFIG.driveThroughVehicleSpot.x + (order.state === 'LEAVING' ? -140 : index * 130);
    order.y = GAME_CONFIG.driveThroughVehicleSpot.y;
  });
  const thief = state.security.thief;
  if (thief) {
    Object.assign(thief, cashPosition(thief.target));
    if (thief.phase === 'APPROACHING') {
      Object.assign(thief, GAME_CONFIG.entranceOutside);
      thief.path = walkRoute(state, thief, cashPosition(thief.target));
    } else if (thief.phase === 'FLEEING') thief.path = exitRoute(state, thief);
    else thief.path = [];
    if (state.security.police) {
      Object.assign(state.security.police, { x: thief.x + 25, y: thief.y });
      state.security.police.path =
        thief.phase === 'ESCORTED' ? exitRoute(state, state.security.police) : [];
    }
  }
}
