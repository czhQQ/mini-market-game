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
    grillMachine: 1,
  });
  state.xp = xpForLevel(15);
  state.totalServed = 270;
  state.money = 2500;
  state.tutorialStep = 6;
  applyUpgradeEffects(state);
  Object.assign(state.shelves, { bread: 12, grilledCorn: 12, cheese: 12, tomatoPaste: 12 });
  return new GameEngine(state);
}

function take(engine: GameEngine, product: ProductId): number {
  engine.state.player = shelfStandSpot(productById(product)!);
  return engine.hotFood.takeFromNearbyShelf(product);
}

describe('player-operated hot food counter', () => {
  it('builds once after the existing ingredient upgrades, then plates real corn in fixed cabinet space', () => {
    const engine = market();
    engine.state.xp = xpForLevel(14);
    expect(engine.hotFood.buy()).toBe(false);
    engine.state.xp = xpForLevel(15);
    expect(engine.hotFood.buy()).toBe(true);
    expect(engine.hotFood.buy()).toBe(false);
    expect(engine.state.money).toBe(2500 - HOT_FOOD.cost);

    expect(take(engine, 'grilledCorn')).toBe(4);
    expect(engine.state.shelves.grilledCorn).toBe(8);
    expect(engine.inventory.stock('grilledCorn')).toBe(0);
    expect(engine.hotFood.stockCorn()).toBe(0);
    engine.state.player = HOT_FOOD.playerSpot;
    engine.state.hotFood.stock.grilledCorn = 6;
    expect(engine.hotFood.stockCorn()).toBe(2);
    expect(engine.hotFood.stockCorn()).toBe(0);
    expect(engine.state.inventory.grilledCorn).toBe(2);
    expect(engine.state.hotFood.stock.grilledCorn).toBe(8);
    expect(engine.hotFood.releaseIngredients()).toBe(2);
    expect(engine.inventory.stock('grilledCorn')).toBe(1);
  });

  it('stages toast across multiple trips and resumes cooking after a reload before manually stocking', () => {
    let engine = market();
    engine.hotFood.buy();
    for (const id of ['bread', 'cheese'] as const) expect(take(engine, id)).toBe(4);
    expect(take(engine, 'tomatoPaste')).toBe(0);
    engine.state.player = HOT_FOOD.playerSpot;
    expect(engine.hotFood.stageToastIngredients()).toBe(8);
    expect(engine.hotFood.startToast()).toBe(false);

    expect(take(engine, 'tomatoPaste')).toBe(4);
    engine.state.player = HOT_FOOD.playerSpot;
    expect(engine.hotFood.stageToastIngredients()).toBe(4);
    expect(engine.hotFood.startToast()).toBe(true);
    expect(engine.hotFood.startToast()).toBe(false);
    engine.update(1000);
    engine = new GameEngine(validateSave(engine.snapshot())!);
    expect(engine.state.hotFood.toastRemainingMs).toBe(6000);
    expect(engine.hotFood.stockToast()).toBe(0);
    for (let i = 0; i < 6; i++) engine.update(1000);
    expect(engine.state.hotFood.stock.tomatoCheeseToast).toBe(0);
    expect(engine.state.hotFood.toastReady).toBe(4);
    expect(engine.hotFood.stockToast()).toBe(4);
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
    expect(engine.hotFood.stageToastIngredients()).toBe(4);
    expect(engine.state.hotFood.staged.cheese).toBe(0);
    expect(engine.state.inventory.cheese).toBe(4);
  });
});
