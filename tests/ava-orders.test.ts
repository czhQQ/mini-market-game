import { describe, expect, it, vi } from 'vitest';
import {
  AVA_DISPLAY,
  AVA_DISPLAY_COST,
  AVA_HANDOFF,
  AVA_HANDOFF_SPOT,
  avaAtHandoff,
  avaHandoffUnlocked,
  avaOrderAvailable,
  avaOrderById,
  avaRecoverableCount,
} from '../src/game/data/avaOrders';
import { FISH_BANK } from '../src/game/data/fishery';
import { emptyItems, productById } from '../src/game/data/products';
import { shelfStandSpot } from '../src/game/data/standSpots';
import { upgradeCost, xpForLevel } from '../src/game/data/upgrades';
import { GameEngine } from '../src/game/systems/GameEngine';
import { canStand, clearWalk } from '../src/game/systems/Navigation';
import { createInitialState, validateSave } from '../src/game/systems/SaveSystem';
import { applyUpgradeEffects } from '../src/game/systems/UpgradeSystem';
import type { CareerState } from '../src/game/types';

function market(corn = false): GameEngine {
  const state = createInitialState();
  state.money = 100;
  Object.assign(state.upgrades, { expansion: 1, pasteMachine: 1, corn: Number(corn) });
  applyUpgradeEffects(state);
  return new GameEngine(state);
}

function atRoadside(engine: GameEngine): void {
  engine.state.player = { ...AVA_HANDOFF_SPOT };
}

function advanceMarket(engine: GameEngine, duration: number): void {
  for (let elapsed = 0; elapsed < duration; elapsed += 1000)
    engine.update(Math.min(1000, duration - elapsed));
}

function stageOrder(engine: GameEngine, id: string): void {
  const order = avaOrderById(id)!;
  expect(avaOrderAvailable(engine.state, order)).toBe(true);
  const progress = engine.state.career.avaOrders;
  expect(progress.active).toBeNull();
  expect(avaRecoverableCount(engine.state)).toBe(0);
  progress.refreshRemainingMs = null;
  progress.lastResult = null;
  progress.active = { id: order.id, reserved: emptyItems(), remainingMs: order.durationMs };
}

describe('Ava shelf pickups', () => {
  it('uses real shelf stock and basket space, keeping pickups separate from normal restocks across a save', () => {
    let engine = market();
    stageOrder(engine, 'kitchen-prep');
    engine.state.shelves.tomatoPaste = 12;
    engine.state.inventory.egg = 3;
    expect(engine.avaOrders.takeFromNearbyShelf('tomatoPaste')).toBe(0);

    engine.state.player = shelfStandSpot(productById('tomatoPaste')!);
    expect(engine.avaOrders.takeFromNearbyShelf('tomatoPaste')).toBe(5);
    expect(engine.avaOrders.takeFromNearbyShelf('tomatoPaste')).toBe(0);
    expect(engine.state.shelves.tomatoPaste).toBe(7);
    engine = new GameEngine(validateSave(engine.snapshot())!);
    expect(engine.state.career.avaOrders.active?.carried?.tomatoPaste).toBe(5);
    expect(engine.inventory.stock('tomatoPaste')).toBe(0);
    expect(engine.state.inventory.tomatoPaste).toBe(5);

    atRoadside(engine);
    engine.update(300);
    expect(engine.state.career.avaOrders.active?.reserved).toMatchObject({
      tomatoPaste: 5,
      egg: 3,
    });
    expect(engine.state.money).toBe(100);

    engine.state.player = shelfStandSpot(productById('tomatoPaste')!);
    expect(engine.avaOrders.takeFromNearbyShelf('tomatoPaste')).toBe(3);
    engine.state.player = shelfStandSpot(productById('egg')!);
    engine.state.shelves.egg = 6;
    expect(engine.avaOrders.takeFromNearbyShelf('egg')).toBe(3);
    atRoadside(engine);
    engine.update(300);
    expect(engine.state.money).toBe(305);
    expect(engine.state.career.avaOrders.lastResult?.status).toBe('delivered');
  });

  it('makes undelivered pickups regular inventory when the order expires and returns table goods separately', () => {
    const engine = market(true);
    stageOrder(engine, 'community-dinner');
    const active = engine.state.career.avaOrders.active!;
    active.reserved.tomatoPaste = 4;
    active.remainingMs = 500;
    engine.state.player = shelfStandSpot(productById('corn')!);
    engine.state.shelves.corn = 10;
    expect(engine.avaOrders.takeFromNearbyShelf('corn')).toBe(8);
    expect(engine.inventory.stock('corn')).toBe(0);
    engine.update(500);
    expect(engine.state.money).toBe(100);
    expect(engine.inventory.stock('corn')).toBe(1);
    expect(engine.state.inventory.corn).toBe(7);
    expect(engine.state.career.avaOrders.lastResult?.recoverable.tomatoPaste).toBe(4);
    atRoadside(engine);
    expect(engine.avaOrders.reclaim()).toBe(1);
  });
});

describe('Ava roadside orders', () => {
  it('waits for an eligible order before starting a refresh or an order timer', () => {
    const fresh = new GameEngine();
    advanceMarket(fresh, 120_000);
    expect(fresh.state.career.avaOrders).toMatchObject({ active: null, refreshRemainingMs: null });

    let kitchen = market();
    let progress = kitchen.state.career.avaOrders;
    kitchen.update(50);
    const delay = progress.refreshRemainingMs!;
    expect(delay).toBeGreaterThanOrEqual(20_000 - 50);
    expect(delay).toBeLessThanOrEqual(40_000);
    expect(progress.active).toBeNull();
    advanceMarket(kitchen, delay - 1);
    expect(progress.active).toBeNull();
    expect(progress.refreshRemainingMs).toBe(1);
    kitchen = new GameEngine(validateSave(kitchen.snapshot())!);
    progress = kitchen.state.career.avaOrders;
    expect(progress.refreshRemainingMs).toBe(1);
    kitchen.update(1);
    expect(progress.active).toMatchObject({ id: 'kitchen-prep', remainingMs: 90_000 });
    kitchen.update(75.75);
    expect(kitchen.state.career.avaOrders.active?.remainingMs).toBe(89_924.25);
  });

  it('refreshes at varied intervals and starts the next timer for the elapsed part of the step', () => {
    const engine = market(true);
    const progress = engine.state.career.avaOrders;
    const randomness = vi.spyOn(Math, 'random').mockReturnValue(0.05);
    try {
      engine.update(50);
      advanceMarket(engine, progress.refreshRemainingMs!);
      expect(progress.active).toMatchObject({ id: 'kitchen-prep', remainingMs: 90_000 });

      randomness.mockReturnValue(0.95);
      progress.active!.remainingMs = 1;
      engine.update(1);
      if (progress.refreshRemainingMs === null) engine.update(1);
      const longDelay = progress.refreshRemainingMs!;
      expect(longDelay).toBeGreaterThanOrEqual(55_000 - 1);
      expect(longDelay).toBeLessThanOrEqual(95_000);
      expect(progress.active).toBeNull();

      randomness.mockReturnValue(0.05);
      advanceMarket(engine, longDelay + 25);
      expect(progress.active).toMatchObject({ id: 'community-dinner', remainingMs: 119_975 });
      progress.active!.remainingMs = 1;
      engine.update(1);
      if (progress.refreshRemainingMs === null) engine.update(1);
      expect(progress.refreshRemainingMs!).toBeGreaterThanOrEqual(55_000 - 1);
      expect(progress.refreshRemainingMs!).toBeLessThan(longDelay);
      expect(progress.active).toBeNull();
    } finally {
      randomness.mockRestore();
    }
  });

  it('unloads carried goods only after stopping at the new curb and pays after split trips across saves', () => {
    let engine = market();
    stageOrder(engine, 'kitchen-prep');
    expect(engine.buyAvaDisplay()).toBe(false);
    Object.assign(engine.state.inventory, { tomatoPaste: 4, egg: 3, tomato: 1 });
    Object.assign(engine.state.shelves, { tomatoPaste: 8, egg: 6 });

    // The old indoor handoff and moving within the new pickup radius cannot unload.
    engine.state.player = { x: 1060, y: 1020 };
    engine.update(600);
    atRoadside(engine);
    engine.update(100, { x: 0, y: 1 });
    expect(avaAtHandoff(engine.state)).toBe(true);
    expect(engine.state.inventory).toMatchObject({ tomatoPaste: 4, egg: 3, tomato: 1 });
    engine.update(299);
    expect(engine.state.career.avaOrders.active?.reserved).toEqual(emptyItems());
    engine.update(1);
    expect(engine.state.inventory).toMatchObject({ tomatoPaste: 0, egg: 0, tomato: 1 });
    expect(engine.state.shelves).toMatchObject({ tomatoPaste: 8, egg: 6 });
    expect(engine.state.money).toBe(100);
    expect(engine.drainEvents()).toContainEqual({
      type: 'stock',
      text: 'Goods unloaded at the roadside.',
      ...AVA_HANDOFF,
      saveImmediately: true,
    });

    const remaining = engine.state.career.avaOrders.active?.remainingMs;
    engine = new GameEngine(validateSave(engine.snapshot())!);
    expect(engine.state.career.avaOrders.active).toMatchObject({
      id: 'kitchen-prep',
      reserved: { tomatoPaste: 4, egg: 3 },
      remainingMs: remaining,
    });
    Object.assign(engine.state.inventory, { tomatoPaste: 4, egg: 3 });
    atRoadside(engine);
    engine.update(300);
    engine.update(600);
    expect(engine.state.career.avaOrders.active).toBeNull();
    expect(engine.state.career.avaOrders.lastResult?.status).toBe('delivered');
    expect(engine.state.money).toBe(305);
    expect(engine.state.totalEarned).toBe(205);
    expect(engine.state.periodRevenue.day.revenue).toBe(205);
    expect(engine.state.periodRevenue.week.revenue).toBe(205);
    expect(engine.state.totalServed).toBe(0);
    expect(engine.state.career.sold).toEqual(emptyItems());
    expect(engine.state.career.contractsCompleted).toBe(0);
    expect(engine.drainEvents().filter((event) => event.type === 'money')).toEqual([
      { type: 'money', text: "Ava's order delivered.", ...AVA_HANDOFF, saveImmediately: true },
    ]);

    expect(engine.buyAvaDisplay()).toBe(false);
    expect(engine.economy.earn(45)).toBe(true);
    expect(engine.state.money).toBe(AVA_DISPLAY_COST);
    expect(engine.buyAvaDisplay()).toBe(true);
    expect(engine.buyAvaDisplay()).toBe(false);
    expect(engine.state.money).toBe(0);
    expect(engine.state.totalEarned).toBe(250);
    expect(validateSave(engine.snapshot())?.career.avaOrders).toMatchObject({
      active: null,
      completed: ['kitchen-prep'],
      displayPurchased: true,
      lastResult: { id: 'kitchen-prep', status: 'delivered' },
    });
  });

  it.each([
    [25, 'expired', 100, 14],
    [26, 'delivered', 305, 0],
  ] as const)(
    'resolves a %dms deadline in the same step as the stop threshold',
    (deadline, status, money, held) => {
      const engine = market();
      engine.state.upgrades.inventory = 2;
      applyUpgradeEffects(engine.state);
      stageOrder(engine, 'kitchen-prep');
      Object.assign(engine.state.inventory, { tomatoPaste: 8, egg: 6 });
      atRoadside(engine);
      engine.update(275);
      engine.state.career.avaOrders.active!.remainingMs = deadline;
      engine.update(50);
      expect(engine.state.career.avaOrders.active).toBeNull();
      expect(engine.state.career.avaOrders.lastResult).toMatchObject({
        id: 'kitchen-prep',
        status,
      });
      expect(engine.state.money).toBe(money);
      expect(engine.inventory.total).toBe(held);
    },
  );

  it('expires for zero payout and explicitly returns staged stock within basket capacity', () => {
    let engine = market(true);
    stageOrder(engine, 'kitchen-prep');
    Object.assign(engine.state.inventory, { tomatoPaste: 5, egg: 2 });
    atRoadside(engine);
    engine.update(300);
    expect(engine.state.career.avaOrders.active?.reserved).toMatchObject({
      tomatoPaste: 5,
      egg: 2,
    });
    engine.state.career.avaOrders.active!.remainingMs = 100;
    engine.state.inventory.tomato = 6;
    engine.update(100);
    engine.update(500);
    expect(engine.state.money).toBe(100);
    expect(engine.state.totalEarned).toBe(0);
    expect(engine.state.periodRevenue.day.revenue).toBe(0);
    expect(engine.state.periodRevenue.week.revenue).toBe(0);
    expect(engine.state.career.avaOrders.completed).toEqual([]);
    expect(engine.drainEvents()).toContainEqual({
      type: 'notice',
      text: "Ava's order expired.",
      ...AVA_HANDOFF,
      saveImmediately: true,
    });
    expect(engine.state.career.avaOrders.lastResult).toMatchObject({
      id: 'kitchen-prep',
      status: 'expired',
      recoverable: { tomatoPaste: 5, egg: 2 },
    });
    expect(engine.inventory.total).toBe(6); // Waiting by the table does not return expired stock.
    advanceMarket(engine, 120_000);
    expect(engine.state.career.avaOrders.active).toBeNull();
    expect(avaRecoverableCount(engine.state)).toBe(7);
    engine.state.player = { x: 1100, y: 1020 };
    expect(engine.avaOrders.reclaim()).toBe(0);
    atRoadside(engine);
    expect(engine.avaOrders.reclaim()).toBe(2);
    expect(engine.avaOrders.reclaim()).toBe(0);
    expect(engine.inventory.total).toBe(8);

    engine = new GameEngine(validateSave(engine.snapshot())!);
    expect(avaRecoverableCount(engine.state)).toBe(5);
    expect(engine.inventory.stock('tomato', 6)).toBe(6);
    expect(engine.avaOrders.reclaim()).toBe(5);
    expect(engine.state.inventory).toMatchObject({ tomatoPaste: 5, egg: 2 });
    expect(engine.avaOrders.reclaim()).toBe(0);
    expect(engine.state.career.avaOrders.lastResult?.status).toBe('expired');
    engine.state.player = { x: 1100, y: 1020 };
    advanceMarket(engine, 100_000);
    expect(engine.state.career.avaOrders.active?.id).toBe('community-dinner');
  });

  it('keeps a fully staged order recoverable when adding its payout would overflow', () => {
    const engine = market();
    engine.state.upgrades.inventory = 2;
    applyUpgradeEffects(engine.state);
    stageOrder(engine, 'kitchen-prep');
    engine.state.totalEarned = Number.MAX_SAFE_INTEGER;
    Object.assign(engine.state.inventory, { tomatoPaste: 8, egg: 6 });
    engine.state.career.avaOrders.active!.remainingMs = 301;
    atRoadside(engine);
    engine.update(301);
    expect(engine.state.money).toBe(100);
    expect(avaRecoverableCount(engine.state)).toBe(14);
    expect(engine.state.career.avaOrders.lastResult?.status).toBe('expired');
    expect(engine.avaOrders.reclaim()).toBe(14);
  });

  it.each(['kitchen-prep', 'community-dinner'] as const)(
    'pays one time for each delivery of repeatable %s',
    (id) => {
      const engine = market(true);
      engine.state.upgrades.inventory = 5;
      applyUpgradeEffects(engine.state);
      const order = avaOrderById(id)!;
      for (let attempt = 1; attempt <= 2; attempt++) {
        stageOrder(engine, id);
        atRoadside(engine);
        for (const { product, quantity } of order.lines)
          engine.state.inventory[product] = quantity + 1;
        engine.update(600);
        for (const { product } of order.lines) expect(engine.state.inventory[product]).toBe(1);
        expect(engine.state.career.avaOrders.active).toBeNull();
        expect(engine.state.money).toBe(100 + attempt * order.payout);
        expect(engine.state.totalEarned).toBe(attempt * order.payout);
        expect(engine.state.career.avaOrders.completed).toEqual([id]);
      }
    },
  );

  it('refreshes a repeatable breakfast delivery once both products are unlocked', () => {
    const state = createInitialState();
    state.upgrades.expansion = 4;
    state.upgrades.wheatPlots = 1;
    state.xp = xpForLevel(15);
    state.totalServed = 320;
    state.money = 5000;
    let engine = new GameEngine(validateSave(state)!);
    const breakfast = avaOrderById('breakfast-delivery')!;
    expect(engine.purchaseUpgrade('breadOven')).toBe(true);
    expect(avaHandoffUnlocked(engine.state)).toBe(false);
    expect(avaOrderAvailable(engine.state, breakfast)).toBe(false);
    advanceMarket(engine, 40_000);
    expect(engine.state.career.avaOrders.refreshRemainingMs).toBeNull();

    expect(engine.purchaseUpgrade('dairyMachine')).toBe(true);
    expect(avaHandoffUnlocked(engine.state)).toBe(true);
    expect(avaOrderAvailable(engine.state, breakfast)).toBe(true);
    const cashBeforeDelivery = engine.state.money;
    engine.update(1);
    advanceMarket(engine, engine.state.career.avaOrders.refreshRemainingMs!);
    expect(engine.state.career.avaOrders.active).toMatchObject({
      id: breakfast.id,
      remainingMs: 120_000,
    });

    Object.assign(engine.state.inventory, { bread: 6, cheese: 2 });
    atRoadside(engine);
    engine.update(300);
    expect(engine.state.money).toBe(cashBeforeDelivery);
    engine = new GameEngine(validateSave(engine.snapshot())!);
    expect(engine.state.career.avaOrders.active).toMatchObject({
      id: breakfast.id,
      reserved: { bread: 6, cheese: 2 },
      remainingMs: 119_700,
    });
    engine.state.inventory.cheese = 2;
    atRoadside(engine);
    engine.update(300);
    expect(engine.state.money).toBe(cashBeforeDelivery + 400);
    expect(engine.state.career.avaOrders.completed).toEqual([breakfast.id]);
    expect(engine.state.career.avaOrders.lastResult).toMatchObject({
      id: breakfast.id,
      status: 'delivered',
    });
    expect(avaOrderAvailable(engine.state, breakfast)).toBe(true);
    advanceMarket(engine, engine.state.career.avaOrders.refreshRemainingMs!);
    expect(engine.state.career.avaOrders.active?.id).toBe(breakfast.id);
  });

  it('uses the same curb for pond and bought fish without a cannery', () => {
    const state = createInitialState();
    state.upgrades.expansion = 4;
    state.xp = xpForLevel(14);
    state.totalServed = 320;
    state.money = upgradeCost(state, 'seafood') + 220;
    const engine = new GameEngine(validateSave(state)!);
    expect(avaOrderAvailable(engine.state, avaOrderById('fish-supper')!)).toBe(false);
    expect(engine.purchaseUpgrade('seafood')).toBe(true);
    expect(avaOrderAvailable(engine.state, avaOrderById('kitchen-prep')!)).toBe(false);
    stageOrder(engine, 'fish-supper');
    expect(engine.state.career.avaOrders.active?.remainingMs).toBe(90_000);
    engine.state.farms.fish.plots[0].ready = 5;
    engine.state.player = { ...FISH_BANK };
    for (let step = 0; step < 36; step++) engine.update(50);
    expect(engine.state.inventory.fish).toBe(5);
    expect(engine.fishery.buyFish(3)).toBe(true);
    atRoadside(engine);
    engine.update(300);
    const restored = new GameEngine(validateSave(engine.snapshot())!);
    expect(avaOrderAvailable(restored.state, avaOrderById('fish-supper')!)).toBe(false);
    expect(restored.state.money).toBe(400);
    expect(restored.state.totalEarned).toBe(225);
    expect(restored.state.career.avaOrders.completed).toEqual(['fish-supper']);
  });

  it('makes untimed legacy reservations recoverable and keeps previous completions', () => {
    const state = market().state;
    const legacyCareer: Partial<CareerState> = { ...state.career };
    delete legacyCareer.avaOrders;
    expect(validateSave({ ...state, career: legacyCareer })?.career.avaOrders).toEqual({
      active: null,
      completed: [],
      displayPurchased: false,
      lastResult: null,
      refreshRemainingMs: null,
    });
    const invalidCareer = {
      ...legacyCareer,
      avaOrders: {
        active: { id: 'kitchen-prep', reserved: { tomatoPaste: 999, egg: -3, corn: 9 } },
        completed: ['community-dinner', 'missing', false, 'community-dinner'],
        displayPurchased: true,
      },
    };
    const repaired = validateSave({ ...state, career: invalidCareer })!;
    expect(repaired.career.avaOrders).toEqual({
      active: null,
      lastResult: {
        id: 'kitchen-prep',
        status: 'expired',
        recoverable: { ...emptyItems(), tomatoPaste: 8 },
      },
      completed: ['community-dinner'],
      displayPurchased: true,
      refreshRemainingMs: null,
    });
    expect(repaired.inventory).toEqual(state.inventory);
    expect(repaired.money).toBe(state.money);
    expect(repaired.totalEarned).toBe(state.totalEarned);
  });

  it('keeps workers and the manager clear of furniture when loading or building', () => {
    const state = market().state;
    state.upgrades.helpers = 1;
    applyUpgradeEffects(state);
    const worker = state.workers[0];
    Object.assign(worker, AVA_HANDOFF);
    const destination = { x: AVA_HANDOFF.x, y: AVA_HANDOFF.y - 100 };
    worker.path = [destination];
    const engine = new GameEngine(state);
    expect(canStand(state, worker)).toBe(true);
    expect(worker.path.at(-1)).toEqual(destination);
    expect(
      worker.path.every((point, index) =>
        clearWalk(state, index ? worker.path[index - 1] : worker, point),
      ),
    ).toBe(true);

    engine.state.money = AVA_DISPLAY_COST;
    engine.state.career.avaOrders.completed = ['kitchen-prep'];
    engine.state.player = { ...AVA_DISPLAY };
    expect(engine.buyAvaDisplay()).toBe(true);
    expect(canStand(state, engine.state.player, 'manager')).toBe(true);
    expect(engine.state.player).not.toEqual(AVA_DISPLAY);
  });
});
