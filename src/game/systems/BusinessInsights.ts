import { OFFICE } from '../data/office';
import { availableCartCount } from '../data/carts';
import { farmStandSpot, machineStandSpot, shelfStandSpot } from '../data/standSpots';
import { GAME_CONFIG } from '../data/gameConfig';
import { HOT_FOOD } from '../data/hotFood';
import { MACHINES } from '../data/machines';
import { PRODUCTS, plotCount, plotPosition, productById } from '../data/products';
import { UPGRADES, upgradeAvailable } from '../data/upgrades';
import { itemCount } from './InventorySystem';
import type { GameState, ProductId, UpgradeId, Vec2 } from '../types';

export function businessInsight(state: GameState): {
  title: string;
  detail: string;
  upgrades: UpgradeId[];
} {
  const waitingStock = state.customers.filter(
    (c) => c.state === 'WAITING_FOR_PRODUCT' && !state.shelves[c.targetProduct],
  ).length;
  const waitingPay = state.customers.filter((c) => /QUEUEING|PAYING/.test(c.state)).length;
  if (!state.totalServed)
    return {
      title: 'Make your first sale',
      detail: 'Harvest, fill a shelf, then stand beside checkout. Collect the cash afterward.',
      upgrades: ['inventory'],
    };
  if (!state.cashier)
    return {
      title: 'Checkout needs you',
      detail: 'A cashier frees you to harvest while customers pay.',
      upgrades: ['cashier', 'inventory'],
    };
  if (waitingStock)
    return {
      title: `${waitingStock} shopper${waitingStock === 1 ? '' : 's'} waiting for stock`,
      detail:
        'Restock first. Bigger helper baskets and useful staff priorities can help more than marketing.',
      upgrades: ['helperCapacity', 'helpers', 'helperSpeed'],
    };
  if (waitingPay >= 2)
    return {
      title: 'Checkout is the bottleneck',
      detail:
        'More checkouts or faster cashiers shorten the queue. New checkouts unlock at levels 12 and 18.',
      upgrades: ['secondCashier', 'thirdCashier', 'cashier'],
    };
  if (!availableCartCount(state))
    return {
      title: 'All carts are in use',
      detail: 'More marketing cannot admit shoppers until a cart is free. Consider another cart.',
      upgrades: ['carts'],
    };
  if (!state.upgrades.helpers)
    return {
      title: 'Time for a helping hand',
      detail: 'A helper harvests and stocks while you plan your next department.',
      upgrades: ['helpers', 'inventory'],
    };
  return {
    title: 'Your shop has room to grow',
    detail:
      'Choose a contract or bring in more customers. Extra plots help when crops, not transport, are limiting you.',
    upgrades: ['customers', 'expansion', 'helperCapacity'],
  };
}

export function recommendedUpgrades(state: GameState): UpgradeId[] {
  return businessInsight(state)
    .upgrades.filter((id) => {
      const upgrade = UPGRADES.find((u) => u.id === id)!;
      return state.upgrades[id] < upgrade.maxLevel && upgradeAvailable(state, id);
    })
    .slice(0, 3);
}

/** The next useful stop for a product the player has chosen to stock. */
export function stockGuidance(
  state: GameState,
  id: ProductId,
): { position: Vec2; label: string } | null {
  const product = productById(id);
  if (!product || !state.unlockedProducts.includes(id) || id === 'fish') return null;
  if (id === 'grilledCorn')
    return state.hotFood.purchased
      ? { position: HOT_FOOD.playerSpot, label: 'Open kitchen' }
      : null;

  const shelf = { position: shelfStandSpot(product), label: 'Stock shelf' };
  if (state.inventory[id] || state.shelves[id] === state.shelfCapacities[id]) return shelf;

  const machine = MACHINES.find((entry) => entry.output === id && state.upgrades[entry.upgrade]);
  const crop = machine?.input ?? id;
  if (machine) {
    const buffer = state.machines[machine.id];
    if (state.inventory[crop] || buffer.input || buffer.processing || buffer.output)
      return { position: machineStandSpot(machine), label: machine.name };
  }

  let nearest: Vec2 | undefined;
  let nearestDistance = Infinity;
  for (let index = 0; index < plotCount(state, crop); index++) {
    if (!state.farms[crop].plots[index].ready) continue;
    const position = farmStandSpot(crop, index);
    const distance = Math.hypot(position.x - state.player.x, position.y - state.player.y);
    if (distance < nearestDistance) {
      nearest = position;
      nearestDistance = distance;
    }
  }
  return nearest ? { position: nearest, label: 'Harvest' } : shelf;
}

export function guidanceTarget(state: GameState): { position: Vec2; label: string } | null {
  if (state.tutorialStep < 2) return { position: plotPosition('tomato', 0), label: 'Tomatoes' };
  if (state.tutorialStep === 2) {
    const item = PRODUCTS.find((p) => state.inventory[p.id] > 0);
    if (item) return { position: shelfStandSpot(item, 65), label: 'Stock shelf' };
    return { position: plotPosition('tomato', 0), label: 'Harvest' };
  }
  if (
    state.tutorialStep < 5 ||
    (state.tutorialStep >= 6 && !state.career.pinnedGoal && state.career.cashierStockLesson)
  ) {
    if (!state.cashier && state.customers.some((c) => ['QUEUEING', 'PAYING'].includes(c.state)))
      return { position: GAME_CONFIG.cashierSpot, label: 'Serve here' };
    const carried = PRODUCTS.find(
      (p) => state.inventory[p.id] > 0 && state.shelves[p.id] < state.shelfCapacities[p.id],
    );
    // If the player is already picking, finish a small useful batch instead
    // of sending them across the store for every single tomato.
    if (
      carried?.kind === 'farm' &&
      state.inventory[carried.id] <
        Math.min(3, state.shelfCapacities[carried.id] - state.shelves[carried.id]) &&
      itemCount(state.inventory) < state.inventoryCapacity
    ) {
      const nearby = state.farms[carried.id].plots.findIndex((plot, i) => {
        if (!plot.ready) return false;
        const p = plotPosition(carried.id, i);
        return Math.hypot(state.player.x - p.x, state.player.y - p.y) <= 55;
      });
      if (nearby >= 0) return { position: plotPosition(carried.id, nearby), label: 'Harvest' };
    }
    if (carried) return { position: shelfStandSpot(carried, 65), label: 'Stock shelf' };
    if (itemCount(state.inventory) >= state.inventoryCapacity) return null;
    const crop = PRODUCTS.find(
      (p) =>
        state.unlockedProducts.includes(p.id) &&
        p.kind === 'farm' &&
        state.farms[p.id].ready > 0 &&
        state.shelves[p.id] < state.shelfCapacities[p.id],
    );
    const readyPlot = crop ? state.farms[crop.id].plots.findIndex((p) => p.ready > 0) : -1;
    return crop && readyPlot >= 0
      ? { position: plotPosition(crop.id, readyPlot), label: 'Harvest' }
      : null;
  }
  if (state.office.vault > 0) return { position: OFFICE.vaultCollect, label: 'Collect vault cash' };
  if (state.tutorialStep === 5) {
    if (state.office.accountant.carrying)
      return { position: OFFICE.vaultCollect, label: 'Cash on its way' };
    return { position: GAME_CONFIG.storeCash, label: 'Collect cash' };
  }
  return null;
}
