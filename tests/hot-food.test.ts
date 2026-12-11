import { describe, expect, it } from 'vitest';
import { AVA_HANDOFF_SPOT } from '../src/game/data/avaOrders';
import { HOT_FOOD, HOT_FOOD_TOAST_INGREDIENTS } from '../src/game/data/hotFood';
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
    wheatPlots: 1,
    pasteMachine: 1,
    dairyMachine: 1,
    breadOven: 1,
  });
  state.xp = xpForLevel(15);
  state.totalServed = 270;
  state.money = 2500;
  state.tutorialStep = 6;
  applyUpgradeEffects(state);
  Object.assign(state.shelves, { bread: 12, corn: 12, cheese: 12, tomatoPaste: 12 });
  return new GameEngine(state);
}

function take(engine: GameEngine, product: ProductId): number {
  engine.state.player = shelfStandSpot(productById(product)!);
  return engine.hotFood.takeFromNearbyShelf(product);
}

describe('player-operated hot food counter', () => {
  it('replaces the independent grill with a real raw-corn batch and cabinet limit', () => {
    const engine = market();
    engine.state.upgrades.expansion = 2;
    applyUpgradeEffects(engine.state);
    expect(engine.hotFood.buy()).toBe(false);
    engine.state.upgrades.expansion = 4;
    applyUpgradeEffects(engine.state);
    expect(engine.hotFood.buy()).toBe(true);
    expect(engine.hotFood.buy()).toBe(false);
    expect(engine.state.money).toBe(2500 - HOT_FOOD.cost);

    expect(take(engine, 'corn')).toBe(4);
    expect(engine.state.shelves.corn).toBe(8);
    expect(engine.inventory.stock('corn')).toBe(0);
    expect(engine.hotFood.stockDish('grilledCorn')).toBe(0);
    engine.state.player = HOT_FOOD.playerSpot;
    expect(engine.hotFood.stageIngredients('grilledCorn')).toBe(4);
    expect(engine.hotFood.startCooking('grilledCorn')).toBe(true);
    expect(engine.state.inventory.corn).toBe(0);
    engine.hotFood.update(6000);
    engine.state.hotFood.stock.grilledCorn = 6;
    expect(engine.hotFood.stockDish('grilledCorn')).toBe(2);
    expect(engine.hotFood.stockDish('grilledCorn')).toBe(0);
    expect(engine.state.hotFood.ready.grilledCorn).toBe(2);
    expect(engine.state.hotFood.stock.grilledCorn).toBe(8);
  });

  it('stages toast across multiple trips and resumes cooking after a reload before manually stocking', () => {
    let engine = market();
    engine.hotFood.buy();
    for (const id of ['bread', 'cheese'] as const) expect(take(engine, id)).toBe(4);
    expect(take(engine, 'tomatoPaste')).toBe(0);
    engine.state.player = HOT_FOOD.playerSpot;
    expect(engine.hotFood.stageIngredients('tomatoCheeseToast')).toBe(8);
    expect(engine.hotFood.startCooking('tomatoCheeseToast')).toBe(false);

    expect(take(engine, 'tomatoPaste')).toBe(4);
    engine.state.player = HOT_FOOD.playerSpot;
    expect(engine.hotFood.stageIngredients('tomatoCheeseToast')).toBe(4);
    expect(engine.hotFood.startCooking('tomatoCheeseToast')).toBe(true);
    expect(engine.hotFood.startCooking('tomatoCheeseToast')).toBe(false);
    engine.update(1000);
    engine = new GameEngine(validateSave(engine.snapshot())!);
    expect(engine.state.player).toEqual(HOT_FOOD.playerSpot);
    expect(engine.state.hotFood.manualJob?.remainingMs).toBe(6000);
    expect(engine.hotFood.stockDish('tomatoCheeseToast')).toBe(0);
    for (let i = 0; i < 6; i++) engine.update(1000);
    expect(engine.state.hotFood.stock.tomatoCheeseToast).toBe(0);
    expect(engine.state.hotFood.ready.tomatoCheeseToast).toBe(4);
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
    engine.state.player = HOT_FOOD.playerSpot;
    expect(engine.hotFood.stageIngredients('tomatoCheeseToast')).toBe(4);
    expect(engine.state.hotFood.staged.cheese).toBe(0);
    expect(engine.state.inventory.cheese).toBe(4);
  });

  it('stops at the chef target while preserving manually staged ingredients and extra batches', () => {
    let engine = market();
    engine.hotFood.buy();
    expect(take(engine, 'corn')).toBe(4);
    engine.state.player = HOT_FOOD.playerSpot;
    expect(engine.hotFood.stageIngredients('grilledCorn')).toBe(4);
    expect(engine.hotFood.hireChef()).toBe(true);
    expect(engine.hotFood.hireChef()).toBe(false);
    engine.hotFood.update(50);
    expect(engine.state.shelves.corn).toBe(6);
    expect(engine.state.hotFood.staged.corn).toBe(4);
    expect(engine.hotFood.startCooking('grilledCorn')).toBe(true);
    engine = new GameEngine(validateSave(engine.snapshot())!);
    expect(engine.state.hotFood.chef.job?.quantity).toBe(2);
    engine.hotFood.update(6000);
    expect(engine.state.hotFood.stock.grilledCorn).toBe(2);
    expect(engine.state.hotFood.ready.grilledCorn).toBe(4);
    expect(engine.hotFood.stockDish('grilledCorn')).toBe(4);
    engine.hotFood.update(6000);
    expect(engine.state.hotFood.stock.grilledCorn).toBe(6);
    expect(engine.state.shelves.corn).toBe(6);
    expect(engine.hotFood.setChefDish('tomatoCheeseToast')).toBe(true);
    for (let i = 0; i < 3; i++) engine.hotFood.update(7000);
    expect(engine.state.hotFood.stock.tomatoCheeseToast).toBe(2);
    expect(engine.state.shelves.bread).toBe(10);
    expect(engine.state.shelves.cheese).toBe(10);
    expect(engine.state.shelves.tomatoPaste).toBe(10);
  });

  it('migrates old tiers, prepared and raw corn once and keeps an unfinished manual toast batch', () => {
    const { hotFood: _initialKitchen, machines, ...state } = market().snapshot();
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
      machines: { ...machines, grill: { input: 7, processing: 4, output: 6, elapsed: 2200 } },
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
