import { describe, expect, it } from 'vitest';
import { AVA_HANDOFF_SPOT } from '../src/game/data/avaOrders';
import { HOT_FOOD, HOT_FOOD_TOAST_INGREDIENTS } from '../src/game/data/hotFood';
import { HOT_FOOD_SHELVES, KITCHEN_STATIONS } from '../src/game/data/kitchenLayout';
import { emptyItems, productById } from '../src/game/data/products';
import { shelfStandSpot } from '../src/game/data/standSpots';
import { xpForLevel } from '../src/game/data/upgrades';
import { GameEngine } from '../src/game/systems/GameEngine';
import { createInitialState, validateSave } from '../src/game/systems/SaveSystem';
import { applyUpgradeEffects } from '../src/game/systems/UpgradeSystem';
import type { ProductId } from '../src/game/types';

function market(): GameEngine {
  const state = createInitialState();
  Object.assign(state.upgrades, {
    expansion: 4,
    corn: 1,
    beehives: 1,
    wheatPlots: 1,
    pasteMachine: 1,
    dairyMachine: 1,
    breadOven: 1,
  });
  state.xp = xpForLevel(15);
  state.totalServed = 270;
  state.money = 4000;
  state.tutorialStep = 6;
  applyUpgradeEffects(state);
  Object.assign(state.shelves, { bread: 12, corn: 12, honey: 12, cheese: 12, tomatoPaste: 12 });
  return new GameEngine(state);
}

function take(engine: GameEngine, product: ProductId): number {
  engine.state.player = shelfStandSpot(productById(product)!);
  return engine.hotFood.takeFromNearbyShelf(product);
}

describe('player-operated hot food counter', () => {
  it('requires both corn and honey from the shop and holds finished portions until stocking', () => {
    const engine = market();
    engine.state.upgrades.expansion = 2;
    applyUpgradeEffects(engine.state);
    expect(engine.hotFood.buy()).toBe(false);
    engine.state.upgrades.expansion = 4;
    applyUpgradeEffects(engine.state);
    expect(engine.hotFood.buy()).toBe(true);
    expect(engine.hotFood.buy()).toBe(false);
    expect(engine.state.money).toBe(4000 - HOT_FOOD.cost);

    expect(take(engine, 'corn')).toBe(4);
    expect(engine.state.shelves.corn).toBe(8);
    expect(engine.inventory.stock('corn')).toBe(0);
    expect(engine.hotFood.stockDish('grilledCorn')).toBe(0);
    engine.state.player = HOT_FOOD.playerSpot;
    expect(engine.hotFood.stageIngredients('grilledCorn')).toBe(0);
    engine.state.player = KITCHEN_STATIONS.grilledCorn.playerSpot;
    expect(engine.hotFood.stageIngredients('grilledCorn')).toBe(4);
    expect(engine.hotFood.startCooking('grilledCorn')).toBe(false);
    expect(take(engine, 'honey')).toBe(4);
    expect(engine.state.shelves.honey).toBe(8);
    engine.state.player = KITCHEN_STATIONS.grilledCorn.playerSpot;
    expect(engine.hotFood.stageIngredients('grilledCorn')).toBe(4);
    expect(engine.hotFood.startCooking('grilledCorn')).toBe(true);
    expect(engine.state.inventory.corn).toBe(0);
    expect(engine.state.inventory.honey).toBe(0);
    engine.hotFood.update(6000);
    expect(engine.hotFood.pickUpDish('grilledCorn')).toBe(4);
    expect(engine.hotFood.stockDish('grilledCorn')).toBe(0);
    engine.state.hotFood.stock.grilledCorn = 6;
    engine.state.player = HOT_FOOD_SHELVES.tomatoCheeseToast.stockSpot;
    expect(engine.hotFood.stockDish('grilledCorn')).toBe(0);
    engine.state.player = HOT_FOOD_SHELVES.grilledCorn.stockSpot;
    expect(engine.hotFood.stockDish('grilledCorn')).toBe(2);
    expect(engine.hotFood.stockDish('grilledCorn')).toBe(0);
    expect(engine.state.hotFood.ready.grilledCorn).toBe(0);
    expect(engine.state.hotFood.playerTray).toEqual({ dish: 'grilledCorn', quantity: 2 });
    expect(engine.state.hotFood.stock.grilledCorn).toBe(8);
  });

  it('stages toast across multiple trips and resumes cooking after a reload before manually stocking', () => {
    let engine = market();
    engine.hotFood.buy();
    for (const id of ['bread', 'cheese'] as const) expect(take(engine, id)).toBe(4);
    expect(take(engine, 'tomatoPaste')).toBe(0);
    engine.state.player = KITCHEN_STATIONS.tomatoCheeseToast.playerSpot;
    expect(engine.hotFood.stageIngredients('tomatoCheeseToast')).toBe(8);
    expect(engine.hotFood.startCooking('tomatoCheeseToast')).toBe(false);

    expect(take(engine, 'tomatoPaste')).toBe(4);
    engine.state.player = KITCHEN_STATIONS.tomatoCheeseToast.playerSpot;
    expect(engine.hotFood.stageIngredients('tomatoCheeseToast')).toBe(4);
    expect(engine.hotFood.startCooking('tomatoCheeseToast')).toBe(true);
    expect(engine.hotFood.startCooking('tomatoCheeseToast')).toBe(false);
    engine.update(1000);
    engine = new GameEngine(validateSave(engine.snapshot())!);
    expect(engine.state.player).toEqual(KITCHEN_STATIONS.tomatoCheeseToast.playerSpot);
    expect(engine.state.hotFood.manualJob?.remainingMs).toBe(6000);
    expect(engine.hotFood.stockDish('tomatoCheeseToast')).toBe(0);
    for (let i = 0; i < 6; i++) engine.update(1000);
    expect(engine.state.hotFood.stock.tomatoCheeseToast).toBe(0);
    expect(engine.state.hotFood.ready.tomatoCheeseToast).toBe(4);
    expect(engine.hotFood.pickUpDish('tomatoCheeseToast')).toBe(4);
    engine = new GameEngine(validateSave(engine.snapshot())!);
    expect(engine.state.hotFood.playerTray?.quantity).toBe(4);
    expect(engine.hotFood.stockDish('tomatoCheeseToast')).toBe(0);
    engine.state.player = HOT_FOOD_SHELVES.tomatoCheeseToast.stockSpot;
    expect(engine.hotFood.stockDish('tomatoCheeseToast')).toBe(4);
    expect(engine.state.hotFood.stock.tomatoCheeseToast).toBe(4);
    for (const id of HOT_FOOD_TOAST_INGREDIENTS)
      expect(engine.state.shelves[id]).toBeLessThanOrEqual(8);
  });

  it('keeps shelf pickups reserved for the chosen purpose at the counter and curb', () => {
    const engine = market();
    engine.hotFood.buy();
    engine.state.career.avaOrders.active = {
      id: 'breakfast-delivery',
      remainingMs: 90_000,
      reserved: emptyItems(),
    };
    expect(take(engine, 'bread')).toBe(4);
    engine.state.player = AVA_HANDOFF_SPOT;
    engine.avaOrders.update(400, true);
    expect(engine.state.career.avaOrders.active?.reserved.bread).toBe(0);
    expect(engine.state.inventory.bread).toBe(4);

    engine.state.player = shelfStandSpot(productById('cheese')!);
    expect(engine.avaOrders.takeFromNearbyShelf('cheese')).toBe(4);
    engine.state.player = KITCHEN_STATIONS.tomatoCheeseToast.playerSpot;
    expect(engine.hotFood.stageIngredients('tomatoCheeseToast')).toBe(4);
    expect(engine.state.hotFood.staged.cheese).toBe(0);
    expect(engine.state.inventory.cheese).toBe(4);
  });

  it('works both chef stations in parallel and stops at their own targets without using manual supplies', () => {
    let engine = market();
    engine.hotFood.buy();
    expect(take(engine, 'corn')).toBe(4);
    expect(take(engine, 'honey')).toBe(4);
    engine.state.player = KITCHEN_STATIONS.grilledCorn.playerSpot;
    expect(engine.hotFood.stageIngredients('grilledCorn')).toBe(8);
    expect(engine.hotFood.hireChef('grilledCorn')).toBe(true);
    expect(engine.hotFood.hireChef('grilledCorn')).toBe(false);
    expect(engine.hotFood.hireChef('tomatoCheeseToast')).toBe(true);
    expect(engine.hotFood.setChefTarget('tomatoCheeseToast', 4)).toBe(true);
    engine.hotFood.update(50);
    expect(engine.state.shelves.corn).toBe(8);
    expect(engine.state.shelves.honey).toBe(8);
    expect(engine.state.shelves.bread).toBe(12);
    expect(engine.state.hotFood.staged.corn).toBe(4);
    expect(engine.state.hotFood.staged.honey).toBe(4);
    expect(engine.hotFood.startCooking('grilledCorn')).toBe(true);
    for (let step = 0; step < 8; step++) engine.hotFood.update(50);
    expect(engine.state.hotFood.chefs.grilledCorn.position).not.toEqual(
      KITCHEN_STATIONS.grilledCorn.chefSpot,
    );
    expect(engine.state.hotFood.chefs.tomatoCheeseToast.position).not.toEqual(
      KITCHEN_STATIONS.tomatoCheeseToast.chefSpot,
    );
    expect(engine.state.shelves.corn).toBe(8);
    const walking = engine.state.hotFood.chefs.grilledCorn.position;
    engine = new GameEngine(validateSave(engine.snapshot())!);
    expect(engine.state.hotFood.chefs.grilledCorn.position).toEqual(walking);
    const until = (done: () => boolean) => {
      for (let i = 0; i < 2200 && !done(); i++) engine.hotFood.update(50);
      expect(done()).toBe(true);
    };
    until(() => engine.state.hotFood.chefs.grilledCorn.portions === 2);
    expect(engine.state.hotFood.stock.grilledCorn).toBe(0);
    expect(engine.state.hotFood.chefs.grilledCorn.position).toEqual(
      KITCHEN_STATIONS.grilledCorn.chefSpot,
    );
    engine = new GameEngine(validateSave(engine.snapshot())!);
    expect(engine.state.hotFood.chefs.grilledCorn.portions).toBe(2);
    until(() => engine.state.hotFood.stock.grilledCorn > 0);
    expect(engine.state.hotFood.stock.grilledCorn).toBe(2);
    expect(engine.state.hotFood.chefs.grilledCorn.position).toEqual(
      HOT_FOOD_SHELVES.grilledCorn.stockSpot,
    );
    expect(engine.state.hotFood.ready.grilledCorn).toBe(4);
    expect(engine.hotFood.pickUpDish('grilledCorn')).toBe(4);
    engine.state.player = HOT_FOOD_SHELVES.grilledCorn.stockSpot;
    expect(engine.hotFood.stockDish('grilledCorn')).toBe(4);
    expect(engine.state.hotFood.stock.grilledCorn).toBe(6);
    expect(engine.state.shelves.corn).toBe(6);
    expect(engine.state.shelves.honey).toBe(6);
    until(() => engine.state.hotFood.stock.tomatoCheeseToast === 4);
    expect(engine.state.hotFood.stock.tomatoCheeseToast).toBe(4);
    expect(engine.state.hotFood.chefs.tomatoCheeseToast.position).toEqual(
      HOT_FOOD_SHELVES.tomatoCheeseToast.stockSpot,
    );
    expect(engine.state.hotFood.chefs.grilledCorn.job).toBeNull();
    expect(engine.state.hotFood.chefs.tomatoCheeseToast.job).toBeNull();
    expect(engine.state.shelves.bread).toBe(8);
    expect(engine.state.shelves.cheese).toBe(8);
    expect(engine.state.shelves.tomatoPaste).toBe(8);
  });

  it('keeps a paid corn chef and completes a pre-honey batch after reading an older save', () => {
    const engine = market();
    engine.hotFood.buy();
    const old = engine.snapshot();
    old.upgrades.beehives = 0;
    old.shelves.honey = 0;
    Object.assign(old.hotFood.chefs.grilledCorn, {
      hired: true,
      job: { dish: 'grilledCorn', quantity: 2, remainingMs: 100 },
    });
    const loaded = new GameEngine(validateSave(old)!);
    expect(loaded.state.hotFood.chefs.grilledCorn.hired).toBe(true);
    expect(loaded.state.unlockedProducts).not.toContain('honey');
    loaded.hotFood.update(100);
    expect(loaded.state.hotFood.chefs.grilledCorn.portions).toBe(2);
    expect(loaded.state.hotFood.stock.grilledCorn).toBe(0);
    for (let i = 0; i < 300; i++) loaded.hotFood.update(50);
    expect(loaded.state.hotFood.stock.grilledCorn).toBe(2);
    loaded.state.hotFood.stock.grilledCorn = 0;
    for (let i = 0; i < 300; i++) loaded.hotFood.update(50);
    expect(loaded.state.hotFood.chefs.grilledCorn.job).toBeNull();
    expect(loaded.state.shelves.corn).toBe(12);
  });

  it('keeps the paid chef in their previously selected station and preserves the previous batch once', () => {
    const engine = market();
    expect(engine.hotFood.buy()).toBe(true);
    const state = engine.snapshot();
    const old = {
      ...state,
      hotFood: {
        ...state.hotFood,
        chefs: undefined,
        chef: {
          hired: true,
          dish: 'tomatoCheeseToast',
          target: 4,
          job: { dish: 'grilledCorn', quantity: 2, remainingMs: 1200 },
        },
      },
    };
    const loaded = validateSave(old)!;
    expect(loaded.money).toBe(state.money);
    expect(loaded.hotFood.chefs.grilledCorn.hired).toBe(false);
    expect(loaded.hotFood.chefs.tomatoCheeseToast).toMatchObject({ hired: true, target: 4 });
    expect(loaded.hotFood.ready.grilledCorn).toBe(2);
    expect(validateSave(loaded)!.hotFood).toEqual(loaded.hotFood);
  });

  it('migrates old tiers, prepared and raw corn once and keeps an unfinished manual toast batch', () => {
    const state = market().snapshot();
    state.upgrades.grillMachine = 3;
    state.shelves.grilledCorn = 9;
    state.inventory.grilledCorn = 2;
    state.returnedStock.grilledCorn = 1;
    state.career.sold.grilledCorn = 11;
    const old = {
      ...state,
      hotFood: {
        purchased: true,
        stock: { grilledCorn: 4 },
        sold: { grilledCorn: 3 },
        toastRemainingMs: 2700,
      },
      machines: { ...state.machines, grill: { input: 7, processing: 4, output: 6, elapsed: 2200 } },
    };
    const loaded = validateSave(old)!;
    expect(loaded.hotFood.purchased).toBe(true);
    expect(loaded.upgrades.grillMachine).toBe(3);
    expect(loaded.hotFood.stock.grilledCorn).toBe(8);
    expect(loaded.hotFood.reserveCorn).toBe(14);
    expect(loaded.hotFood.pantryCorn).toBe(11);
    expect(loaded.hotFood.manualJob).toMatchObject({
      dish: 'tomatoCheeseToast',
      remainingMs: 2700,
    });
    expect(loaded.career.sold.grilledCorn).toBe(14);
    expect(
      loaded.shelves.grilledCorn + loaded.inventory.grilledCorn + loaded.returnedStock.grilledCorn,
    ).toBe(0);
    const reloaded = validateSave(loaded)!;
    expect(reloaded.hotFood).toEqual(loaded.hotFood);
    expect(reloaded.career.sold.grilledCorn).toBe(14);
  });
});
