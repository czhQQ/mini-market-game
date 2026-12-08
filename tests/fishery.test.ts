import { describe, expect, it, vi } from 'vitest';
import {
  FISH_BANK,
  FISH_BATCH_SIZE,
  FISH_FRY_COST,
  FISH_GROW_MS,
  FISH_TANK,
  FISH_WHOLESALE_PRICE,
} from '../src/game/data/fishery';
import { GAME_CONFIG } from '../src/game/data/gameConfig';
import { emptyItems } from '../src/game/data/products';
import { upgradeCost, xpForLevel } from '../src/game/data/upgrades';
import { GameEngine } from '../src/game/systems/GameEngine';
import { createInitialState, validateSave } from '../src/game/systems/SaveSystem';
import { applyUpgradeEffects } from '../src/game/systems/UpgradeSystem';

function openFishery(): GameEngine {
  const state = createInitialState();
  state.upgrades.expansion = 4;
  state.xp = xpForLevel(14);
  state.totalServed = 320;
  state.money = upgradeCost(state, 'seafood') + 520;
  const engine = new GameEngine(state);
  expect(engine.purchaseUpgrade('seafood')).toBe(true);
  expect(engine.state.money).toBe(520);
  return engine;
}

function run(engine: GameEngine, durationMs: number): void {
  for (let elapsed = 0; elapsed < durationMs; elapsed += 1000)
    engine.update(Math.min(1000, durationMs - elapsed));
}

describe('seafood department', () => {
  it('requires the dairy meadow, level 14, 320 paid orders and $2880', () => {
    const engine = new GameEngine();
    const cost = upgradeCost(engine.state, 'seafood');
    expect(cost).toBe(2880);
    engine.state.player = { ...FISH_BANK };
    engine.state.money = cost;
    engine.state.totalServed = 320;
    engine.state.xp = xpForLevel(14);
    engine.state.upgrades.expansion = 3;
    expect(engine.purchaseUpgrade('seafood')).toBe(false);
    expect(engine.fishery.buyFry()).toBe(false);
    expect(engine.fishery.buyFish(1)).toBe(false);
    expect(engine.state.money).toBe(cost);
    engine.state.upgrades.expansion = 4;
    engine.state.xp = xpForLevel(14) - 1;
    expect(engine.purchaseUpgrade('seafood')).toBe(false);
    engine.state.xp = xpForLevel(14);
    engine.state.totalServed = 319;
    expect(engine.purchaseUpgrade('seafood')).toBe(false);
    engine.state.totalServed = 320;
    expect(engine.state.money).toBe(cost);
    engine.state.money = cost - 1;
    expect(engine.purchaseUpgrade('seafood')).toBe(false);
    expect(engine.state.money).toBe(cost - 1);
    engine.state.money = cost;
    expect(engine.purchaseUpgrade('seafood')).toBe(true);
    expect(engine.purchaseUpgrade('seafood')).toBe(false);
    expect(engine.state.money).toBe(0);
    expect(engine.state.unlockedProducts).toContain('fish');
    expect(engine.state.shelfCapacities.fish).toBe(12);
    expect(engine.fishery.buyFry()).toBe(false);
    expect(engine.fishery.buyFish(1)).toBe(false);
    engine.state.money = 100;
    engine.state.player = { ...GAME_CONFIG.playerStart };
    expect(engine.fishery.buyFry()).toBe(false);
    expect(engine.fishery.buyFish(1)).toBe(false);
    expect(engine.state.money).toBe(100);
  });

  it('keeps previously built seafood, plus the stock reserved on an untimed Ava order', () => {
    const legacy = { ...createInitialState(), periodRevenue: undefined };
    legacy.upgrades.expansion = 1;
    legacy.upgrades.seafood = 1;
    legacy.xp = xpForLevel(3);
    legacy.totalServed = 20;
    legacy.money = 42;
    legacy.fishery.remainingMs = 12000;
    legacy.inventory.fish = 2;
    legacy.shelves.fish = 3;
    const state = validateSave({
      ...legacy,
      career: {
        ...legacy.career,
        avaOrders: {
          ...legacy.career.avaOrders,
          active: { id: 'fish-supper', reserved: { ...emptyItems(), fish: 4 } },
        },
      },
    })!;
    expect(state.upgrades.expansion).toBe(1);
    expect(state.upgrades.seafood).toBe(1);
    expect(state.money).toBe(42);
    expect(state.inventory.fish).toBe(2);
    expect(state.shelves.fish).toBe(3);
    expect(state.fishery.remainingMs).toBe(12000);
    expect(state.career.avaOrders.active).toBeNull();
    expect(state.career.avaOrders.lastResult).toEqual({
      id: 'fish-supper',
      status: 'expired',
      recoverable: { ...emptyItems(), fish: 4 },
    });
    const engine = new GameEngine(state);
    run(engine, 12000);
    expect(engine.state.farms.fish.ready).toBe(FISH_BATCH_SIZE);
    expect(validateSave(engine.snapshot())?.farms.fish.ready).toBe(FISH_BATCH_SIZE);
  });

  it('grows one paid batch across a reload and nets the fish only on a pond visit', () => {
    let engine = openFishery();
    engine.state.player = { ...FISH_BANK };
    expect(engine.fishery.buyFry()).toBe(true);
    expect(engine.fishery.buyFry()).toBe(false);
    expect(engine.state.money).toBe(520 - FISH_FRY_COST);
    engine.state.player = { ...GAME_CONFIG.playerStart };
    run(engine, 15000);
    expect(engine.state.farms.fish.ready).toBe(0);
    expect(engine.state.fishery.remainingMs).toBe(FISH_GROW_MS - 15000);

    engine = new GameEngine(validateSave(engine.snapshot())!);
    run(engine, FISH_GROW_MS - 15001);
    expect(engine.state.fishery.remainingMs).toBe(1);
    expect(engine.state.farms.fish.ready).toBe(0);
    engine.update(1);
    expect(engine.state.farms.fish.ready).toBe(FISH_BATCH_SIZE);
    expect(engine.state.inventory.fish).toBe(0);

    engine.state.player = { ...FISH_BANK };
    expect(engine.fishery.buyFry()).toBe(false);
    engine.update(100, { x: 0.1, y: 0 });
    expect(engine.state.inventory.fish).toBe(0);
    run(engine, 2500);
    expect(engine.state.inventory.fish).toBe(FISH_BATCH_SIZE);
    expect(engine.state.farms.fish.ready).toBe(0);
    run(engine, FISH_GROW_MS);
    expect(engine.state.farms.fish.ready).toBe(0);
    expect(engine.fishery.buyFry()).toBe(true);
    expect(engine.state.money).toBe(520 - 2 * FISH_FRY_COST);
  });

  it('charges vendor purchases only on full delivery into the basket', () => {
    const engine = openFishery();
    engine.state.player = { ...FISH_BANK };
    engine.state.money = 100;
    engine.state.inventory.egg = 6;
    expect(engine.fishery.buyFish(2)).toBe(false);
    expect(engine.fishery.buyFish(3)).toBe(false);
    expect(engine.state.money).toBe(100);
    expect(engine.fishery.buyFish(1)).toBe(true);
    expect(engine.state.money).toBe(100 - FISH_WHOLESALE_PRICE);
    expect(engine.state.inventory.fish).toBe(1);
    engine.state.inventory.egg = 4;
    expect(engine.fishery.buyFish(3)).toBe(true);
    expect(engine.state.money).toBe(100 - 4 * FISH_WHOLESALE_PRICE);
    expect(engine.state.inventory.fish).toBe(4);
    expect(engine.state.totalEarned).toBe(0);
    expect(engine.state.farms.fish.ready).toBe(0);
  });

  it('fills a continuous meter for only the fish that can fit in the basket', () => {
    const engine = openFishery();
    engine.state.player = { ...FISH_BANK };
    engine.state.farms.fish.plots[0].ready = 4;
    engine.state.inventory.egg = 6;
    expect(engine.fishHarvestProgress).toBeNull();

    engine.update(50);
    expect(engine.fishHarvestProgress).toBeCloseTo(0.125);
    expect(engine.state.inventory.fish).toBe(0);
    engine.update(149);
    expect(engine.state.inventory.fish).toBe(0);
    engine.update(1);
    expect(engine.state.inventory.fish).toBe(1);
    expect(engine.fishHarvestProgress).toBeCloseTo(0.5);

    engine.update(140);
    expect(engine.fishHarvestProgress).toBeCloseTo(0.75);
    engine.update(139);
    expect(engine.state.inventory.fish).toBe(1);
    expect(engine.fishHarvestProgress).toBeGreaterThan(0.99);
    engine.update(1);
    expect(engine.state.inventory.fish).toBe(2);
    expect(engine.state.farms.fish.ready).toBe(2);
    expect(engine.fishHarvestProgress).toBeNull();
  });

  it('hides the scooping meter while moving, outside the bank, and when the pond is empty', () => {
    const engine = openFishery();
    engine.state.player = { ...FISH_BANK };
    engine.state.farms.fish.plots[0].ready = 2;
    engine.update(175);
    expect(engine.fishHarvestProgress).toBeGreaterThan(0);
    engine.update(1, { x: 0.5, y: 0 });
    expect(engine.fishHarvestProgress).toBeNull();
    expect(engine.state.inventory.fish).toBe(0);
    engine.update(50);
    expect(engine.fishHarvestProgress).toBeCloseTo(0.125);

    engine.state.player = { ...GAME_CONFIG.playerStart };
    expect(engine.fishHarvestProgress).toBeNull();
    engine.update(50, { x: 1, y: 0 });
    engine.state.player = { ...FISH_BANK };
    engine.update(480);
    expect(engine.state.inventory.fish).toBe(2);
    expect(engine.state.farms.fish.ready).toBe(0);
    expect(engine.fishHarvestProgress).toBeNull();
  });

  it('stocks vendor fish into the live tank and takes ordinary checkout revenue', () => {
    const engine = openFishery();
    engine.state.player = { ...FISH_BANK };
    expect(engine.fishery.buyFish(3)).toBe(true);
    engine.state.upgrades.cashier = 1;
    applyUpgradeEffects(engine.state);
    engine.state.player = { x: FISH_TANK.x, y: FISH_TANK.y + 65 };
    engine.update(1000);
    expect(engine.state.shelves.fish).toBe(3);
    expect(engine.state.inventory.fish).toBe(0);
    run(engine, 65000);
    expect(engine.state.shelves.fish).toBe(0);
    expect(engine.state.career.sold.fish).toBe(3);
    expect(engine.state.totalEarned).toBe(72);
    expect(engine.state.cashStacks.store.amount).toBe(72);
    expect(engine.state.money).toBe(520 - 3 * FISH_WHOLESALE_PRICE);
  });

  it('lets an assigned helper walk to mature fish and refill the live tank', () => {
    const engine = openFishery();
    engine.state.upgrades.helpers = 2;
    engine.state.upgrades.helperCapacity = FISH_BATCH_SIZE - 2;
    engine.state.upgrades.helperSpeed = 8;
    applyUpgradeEffects(engine.state);
    engine.state.farms.fish.plots[0].ready = FISH_BATCH_SIZE;
    run(engine, 45000);
    expect(engine.state.farms.fish.ready).toBe(FISH_BATCH_SIZE);
    expect(engine.state.shelves.fish).toBe(0);

    const worker = engine.state.workers[0];
    worker.priority = 'fish';
    // Catching and restocking are separate trips, and the fish never enter the player's basket.
    for (let ticks = 0; ticks < 500 && !worker.basket.fish; ticks++) engine.update(50);
    expect(worker.basket.fish).toBe(FISH_BATCH_SIZE);
    expect(Math.hypot(worker.x - FISH_BANK.x, worker.y - FISH_BANK.y)).toBeLessThan(55);
    expect(engine.state.shelves.fish).toBe(0);
    expect(engine.state.inventory.fish).toBe(0);
    expect(engine.state.farms.fish.ready).toBe(0);
    const saved = validateSave(engine.snapshot())!;
    expect(saved.workers[0].priority).toBe('fish');
    expect(saved.workers[0].basket.fish).toBe(FISH_BATCH_SIZE);
    const restored = new GameEngine(saved);
    run(restored, 35000);
    expect(restored.state.shelves.fish).toBe(FISH_BATCH_SIZE);
    expect(restored.state.workers.every(({ basket }) => basket.fish === 0)).toBe(true);
    expect(restored.state.fishery.remainingMs).toBe(0);
    expect(restored.state.money).toBe(520);
  });

  it('allows explicit pond care to spend once on a whole batch, even with two helpers', () => {
    const engine = openFishery();
    // A shopper removing one fish would create space for the batch during this test.
    vi.spyOn(engine.customers, 'update').mockImplementation(() => {});
    engine.state.upgrades.helpers = 2;
    engine.state.upgrades.helperCapacity = FISH_BATCH_SIZE - 2;
    engine.state.upgrades.helperSpeed = 8;
    applyUpgradeEffects(engine.state);
    for (const worker of engine.state.workers) worker.priority = 'fish-fry';
    expect(validateSave(engine.snapshot())?.workers.map(({ priority }) => priority)).toEqual([
      'fish-fry',
      'fish-fry',
    ]);

    // A nearly full tank does not justify another full batch.
    engine.state.shelves.fish = engine.state.shelfCapacities.fish - FISH_BATCH_SIZE + 1;
    run(engine, 20000);
    expect(engine.state.money).toBe(520);
    expect(engine.state.fishery.remainingMs).toBe(0);
    engine.state.shelves.fish = 0;
    engine.update(50);
    expect(engine.state.money).toBe(520);
    expect(engine.state.fishery.remainingMs).toBe(0);
    for (let ticks = 0; ticks < 500 && !engine.state.fishery.remainingMs; ticks++) engine.update(50);
    expect(engine.state.fishery.remainingMs).toBe(FISH_GROW_MS);
    expect(engine.state.money).toBe(520 - FISH_FRY_COST);
    expect(
      engine.state.workers.some(({ x, y }) => Math.hypot(x - FISH_BANK.x, y - FISH_BANK.y) < 55),
    ).toBe(true);
    expect(engine.state.farms.fish.ready).toBe(0);
    run(engine, FISH_GROW_MS + 35000);
    expect(engine.state.shelves.fish).toBe(FISH_BATCH_SIZE);
    expect(engine.state.inventory.fish).toBe(0);
    expect(engine.state.money).toBe(520 - FISH_FRY_COST);
    expect(engine.state.fishery.remainingMs).toBe(0);
  });

  it('cancels unpaid batches when fish care is reassigned or the balance drops', () => {
    const engine = openFishery();
    engine.state.upgrades.helpers = 1;
    engine.state.upgrades.helperSpeed = 8;
    applyUpgradeEffects(engine.state);
    const worker = engine.state.workers[0];
    worker.priority = 'fish-fry';
    engine.update(50);
    expect(worker.task).toBe('buy-fry');
    worker.priority = 'fish';
    run(engine, 24000);
    expect(engine.state.fishery.remainingMs).toBe(0);
    expect(engine.state.money).toBe(520);

    worker.priority = 'fish-fry';
    for (let ticks = 0; ticks < 500 && worker.task !== 'buy-fry'; ticks++) engine.update(50);
    expect(worker.task).toBe('buy-fry');
    engine.state.money = FISH_FRY_COST - 1;
    run(engine, 24000);
    expect(engine.state.fishery.remainingMs).toBe(0);
    expect(engine.state.money).toBe(FISH_FRY_COST - 1);
  });

  it('preserves pre-seafood saves and rejects impossible pond state', () => {
    const before = new GameEngine();
    before.state.money = 91;
    before.state.inventory.egg = 3;
    const old = JSON.parse(JSON.stringify(before.snapshot()));
    delete old.fishery;
    delete old.inventory.fish;
    delete old.farms.fish;
    delete old.upgrades.seafood;
    const restored = validateSave(old)!;
    expect(restored.money).toBe(91);
    expect(restored.inventory.egg).toBe(3);
    expect(restored.inventory.fish).toBe(0);
    expect(restored.upgrades.seafood).toBe(0);
    expect(restored.fishery.remainingMs).toBe(0);

    const corrupt = openFishery().snapshot();
    corrupt.farms.fish.plots[0].ready = 100;
    corrupt.farms.fish.plots[0].elapsed = 100;
    corrupt.fishery.remainingMs = FISH_GROW_MS * 2;
    const repaired = validateSave(corrupt)!;
    expect(repaired.farms.fish.ready).toBe(FISH_BATCH_SIZE);
    expect(repaired.farms.fish.plots[0].elapsed).toBe(0);
    expect(repaired.fishery.remainingMs).toBe(0);
    corrupt.upgrades.expansion = 0;
    const locked = validateSave(corrupt)!;
    expect(locked.upgrades.seafood).toBe(0);
    expect(locked.farms.fish.ready).toBe(0);
    expect(locked.fishery.remainingMs).toBe(0);
  });
});
