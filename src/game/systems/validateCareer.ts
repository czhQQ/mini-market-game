import { BUSINESS_MILESTONES, createCareer, REGULARS, SHOP_STYLES } from '../data/career';
import {
  AVA_NEXT_ORDER_WAIT,
  avaHandoffUnlocked,
  avaOrderById,
  type AvaOrder,
} from '../data/avaOrders';
import { MACHINES } from '../data/machines';
import { PRODUCTS, emptyItems } from '../data/products';
import type { CareerState, GameState, ProductId, WorkerPriority } from '../types';

const object = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const count = (v: unknown, fallback = 0, max = Number.MAX_SAFE_INTEGER): number =>
  typeof v === 'number' && Number.isFinite(v)
    ? Math.max(0, Math.min(max, Math.floor(v)))
    : fallback;
export function workerPriority(value: unknown, state: GameState): WorkerPriority {
  if (value === 'grilledCorn') return state.unlockedProducts.includes('corn') ? 'corn' : 'balanced';
  if (value === 'fish-fry') return state.unlockedProducts.includes('fish') ? value : 'balanced';
  return value === 'shelves' ||
    value === 'machines' ||
    (typeof value === 'string' && state.unlockedProducts.includes(value as ProductId))
    ? (value as WorkerPriority)
    : 'balanced';
}

function readAvaGoods(value: unknown, order: AvaOrder) {
  const held = object(value);
  const goods = emptyItems();
  for (const { product, quantity } of order.lines)
    goods[product] = count(held[product], 0, quantity);
  return goods;
}

function restoreAvaOrders(raw: unknown, state: GameState): CareerState['avaOrders'] {
  const saved = object(raw);
  const refresh = saved.refreshRemainingMs;
  const progress: CareerState['avaOrders'] = {
    active: null,
    refreshRemainingMs:
      typeof refresh === 'number' && Number.isFinite(refresh) && refresh >= 0
        ? Math.min(AVA_NEXT_ORDER_WAIT[1], refresh)
        : null,
    completed: [],
    displayPurchased: false,
    lastResult: null,
  };
  if (Array.isArray(saved.completed)) {
    for (const id of saved.completed) {
      const order = typeof id === 'string' ? avaOrderById(id) : undefined;
      if (order && !progress.completed.includes(order.id)) progress.completed.push(order.id);
    }
  }
  progress.displayPurchased = progress.completed.length > 0 && saved.displayPurchased === true;

  const lastResult = object(saved.lastResult);
  const lastOrder = typeof lastResult.id === 'string' ? avaOrderById(lastResult.id) : undefined;
  if (lastOrder && lastResult.status === 'expired')
    progress.lastResult = {
      id: lastOrder.id,
      status: 'expired',
      recoverable: readAvaGoods(lastResult.recoverable, lastOrder),
    };
  else if (
    lastOrder &&
    lastResult.status === 'delivered' &&
    progress.completed.includes(lastOrder.id)
  )
    progress.lastResult = { id: lastOrder.id, status: 'delivered', recoverable: emptyItems() };

  const active = object(saved.active);
  const order = typeof active.id === 'string' ? avaOrderById(active.id) : undefined;
  if (
    !order ||
    (progress.lastResult && Object.values(progress.lastResult.recoverable).some(Boolean))
  )
    return progress;

  const reserved = readAvaGoods(active.reserved, order);
  const remainingMs =
    typeof active.remainingMs === 'number' && Number.isFinite(active.remainingMs)
      ? Math.max(0, Math.min(order.durationMs, active.remainingMs))
      : 0;
  if (
    remainingMs > 0 &&
    (order.repeatable || !progress.completed.includes(order.id)) &&
    avaHandoffUnlocked(state) &&
    order.lines.every(({ product }) => state.unlockedProducts.includes(product))
  ) {
    progress.active = { id: order.id, reserved, remainingMs };
    const carried = readAvaGoods(active.carried, order);
    for (const { product, quantity } of order.lines) {
      carried[product] = Math.min(
        carried[product],
        quantity - reserved[product],
        state.inventory[product],
      );
    }
    if (Object.values(carried).some(Boolean)) progress.active.carried = carried;
    progress.refreshRemainingMs = null;
    progress.lastResult = null;
  } else {
    // Old table reservations had no timer. Let players collect them at the new curb.
    progress.lastResult = { id: order.id, status: 'expired', recoverable: reserved };
  }
  return progress;
}

export function validateCareer(value: unknown, state: GameState): CareerState {
  const raw = object(value),
    result = createCareer();
  result.contractsCompleted = count(raw.contractsCompleted);
  result.cashierAwaySales = count(raw.cashierAwaySales, 0, state.totalServed);
  result.cashierStockLesson = Boolean(
    state.cashier && raw.cashierStockLesson === true && result.cashierAwaySales < 2,
  );
  result.accountantCheckpoint = count(
    raw.accountantCheckpoint,
    state.totalServed,
    state.totalServed,
  );
  result.claimed = BUSINESS_MILESTONES.filter(
    (m) => Array.isArray(raw.claimed) && raw.claimed.includes(m.id),
  ).map((m) => m.id);
  for (const { id } of PRODUCTS) {
    result.sold[id] = count(object(raw.sold)[id]);
    result.stockTargets[id] = count(object(raw.stockTargets)[id], 6, state.shelfCapacities[id]);
  }
  for (const { id } of REGULARS) result.regularVisits[id] = count(object(raw.regularVisits)[id]);
  for (const { id } of MACHINES) {
    const policy = object(raw.machinePolicies)[id];
    if (policy === 'shelf-first' || policy === 'processing-first' || policy === 'paused')
      result.machinePolicies[id] = policy;
    result.batchModes[id] = object(raw.batchModes)[id] === 'full' ? 'full' : 'quick';
  }
  const style = SHOP_STYLES.find(
    (s) => s.id === raw.style && s.contracts <= result.contractsCompleted,
  );
  result.style = style?.id ?? 'classic';
  result.avaOrders = restoreAvaOrders(raw.avaOrders, state);
  for (const key of ['harvest', 'stock', 'sale', 'cash', 'upgrade']) {
    const value = object(raw.firstActions)[key];
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0)
      result.firstActions[key] = Math.min(value, state.elapsed);
  }
  const contract = object(raw.contract);
  if (
    ['produce', 'variety', 'drive'].includes(String(contract.kind)) &&
    (contract.kind !== 'drive' || state.upgrades.driveThrough)
  ) {
    const goals = emptyItems(),
      baseline = emptyItems();
    for (const { id } of PRODUCTS) {
      goals[id] = state.unlockedProducts.includes(id)
        ? count(object(contract.goals)[id], 0, 100)
        : 0;
      baseline[id] = count(object(contract.baseline)[id], result.sold[id], result.sold[id]);
    }
    if (contract.kind === 'drive' || Object.values(goals).some((n) => n > 0))
      result.contract = {
        kind: contract.kind as NonNullable<CareerState['contract']>['kind'],
        goals,
        baseline,
        ordersAtStart: count(
          contract.ordersAtStart,
          state.driveThroughServed,
          state.driveThroughServed,
        ),
        targetOrders: Math.max(1, count(contract.targetOrders, 8, 100)),
        rewardMoney: count(contract.rewardMoney, 0, 1000),
        rewardXp: count(contract.rewardXp, 0, 500),
      };
  }
  if (raw.pinnedGoal === 'contract' && result.contract) result.pinnedGoal = 'contract';
  else if (
    BUSINESS_MILESTONES.some((m) => m.id === raw.pinnedGoal && !result.claimed.includes(m.id))
  )
    result.pinnedGoal = String(raw.pinnedGoal);
  return result;
}
