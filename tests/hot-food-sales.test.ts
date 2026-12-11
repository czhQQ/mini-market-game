import { describe, expect, it } from 'vitest';
import { GAME_CONFIG } from '../src/game/data/gameConfig';
import { HOT_FOOD_DISHES, hotFoodShelvedRoom } from '../src/game/data/hotFood';
import { HOT_FOOD_SHELVES } from '../src/game/data/kitchenLayout';
import { MARKET_RHYTHM } from '../src/game/data/marketRhythm';
import { emptyItems, productById } from '../src/game/data/products';
import { customerShelfSpot } from '../src/game/data/standSpots';
import { xpForLevel } from '../src/game/data/upgrades';
import { GameEngine } from '../src/game/systems/GameEngine';
import { canStand, walkRoute } from '../src/game/systems/Navigation';
import { CUSTOMER_PATIENCE_MS } from '../src/game/systems/PatienceSystem';
import { createInitialState, validateSave } from '../src/game/systems/SaveSystem';
import { applyUpgradeEffects } from '../src/game/systems/UpgradeSystem';
import type { CustomerData } from '../src/game/types';

function market(peak = false): GameEngine {
  const state = createInitialState();
  state.xp = xpForLevel(15);
  state.totalServed = 300;
  Object.assign(state.upgrades, {
    expansion: 4,
    corn: 1,
    wheatPlots: 1,
    pasteMachine: 1,
    breadOven: 1,
    dairyMachine: 1,
    grillMachine: 1,
    cashier: 3,
  });
  applyUpgradeEffects(state);
  state.hotFood.purchased = true;
  state.hotFood.stock.grilledCorn = 8;
  state.marketRhythm.theme = ['tomatoPaste', 'grilledCorn'];
  state.marketRhythm.elapsedMs = peak ? MARKET_RHYTHM.prepareMs : 0;
  state.shelves.tomato = 3;
  state.elapsed = 1;
  return new GameEngine(state);
}

function addTomatoShopper(engine: GameEngine, id: number): CustomerData {
  const customer: CustomerData = {
    id,
    ...customerShelfSpot(productById('tomato')!, 0),
    state: 'WAITING_FOR_PRODUCT',
    targetProduct: 'tomato',
    targetQuantity: 1,
    basket: emptyItems(),
    color: 0x6296d1,
    path: [],
    waitTime: 0,
  };
  engine.state.customers.push(customer);
  return customer;
}

describe('hot food shelf shopping', () => {
  it('walks to the corn shelf and sells a separate paid portion after reload', () => {
    let engine = market();
    const corn = HOT_FOOD_SHELVES.grilledCorn;
    expect(canStand(engine.state, corn.position)).toBe(false);
    expect(canStand(engine.state, corn.stockSpot, 'manager')).toBe(true);
    expect(
      walkRoute(engine.state, GAME_CONFIG.entrance, corn.stockSpot, 'manager').length,
    ).toBeGreaterThan(0);
    const customer = addTomatoShopper(engine, 301);
    engine.update(50);
    expect(customer.hotFoodAddOn).toEqual({ dish: 'grilledCorn', phase: 'planned' });
    expect(customer.path.at(-1)).toEqual(corn.customerSpot(0));

    for (let step = 0; step < 200 && customer.hotFoodAddOn?.phase !== 'collected'; step += 1)
      engine.update(50);
    expect(customer.hotFoodAddOn).toEqual({ dish: 'grilledCorn', phase: 'collected' });
    expect(engine.state.hotFood.stock.grilledCorn).toBe(7);
    expect(engine.state.hotFood.sold.grilledCorn).toBe(0);
    expect(hotFoodShelvedRoom(engine.state, 'grilledCorn')).toBe(0);

    engine = new GameEngine(validateSave(engine.snapshot())!);
    const resumed = engine.state.customers.find(({ id }) => id === customer.id)!;
    expect(resumed.hotFoodAddOn?.phase).toBe('collected');
    let paid = 0;
    for (let step = 0; step < 250 && !paid; step += 1) {
      const before = engine.state.totalEarned;
      engine.update(50);
      if (engine.state.hotFood.sold.grilledCorn) paid = engine.state.totalEarned - before;
    }
    expect(paid).toBe(productById('tomato')!.sellingPrice + HOT_FOOD_DISHES.grilledCorn.price);
    expect(engine.state.hotFood.revenue).toBe(HOT_FOOD_DISHES.grilledCorn.price);
    expect(resumed.hotFoodAddOn).toBeUndefined();
  });

  it('reroutes a saved toast shopper away from the former shared counter', () => {
    let engine = market();
    const toast = HOT_FOOD_SHELVES.tomatoCheeseToast;
    engine.state.hotFood.stock.tomatoCheeseToast = 1;
    const customer = addTomatoShopper(engine, 301);
    engine.update(50);
    expect(customer.hotFoodAddOn).toEqual({ dish: 'tomatoCheeseToast', phase: 'planned' });
    expect(customer.path.at(-1)).toEqual(toast.customerSpot(0));
    customer.path = [{ x: 1100, y: 172 }];

    engine = new GameEngine(validateSave(engine.snapshot())!);
    const resumed = engine.state.customers.find(({ id }) => id === customer.id)!;
    expect(resumed.path.at(-1)).toEqual(toast.customerSpot(0));
    for (let step = 0; step < 200 && resumed.hotFoodAddOn?.phase !== 'collected'; step += 1)
      engine.update(50);
    expect(resumed.hotFoodAddOn).toEqual({ dish: 'tomatoCheeseToast', phase: 'collected' });
    expect(engine.state.hotFood.stock.tomatoCheeseToast).toBe(0);
    expect(engine.state.hotFood.stock.grilledCorn).toBe(8);
  });

  it('brings more regular shoppers during a peak and can fall back if the shelf empties', () => {
    const regular = market();
    const rush = market(true);
    const regularCustomer = addTomatoShopper(regular, 303);
    const rushCustomer = addTomatoShopper(rush, 303);
    regular.update(50);
    rush.update(50);
    expect(regularCustomer.hotFoodAddOn).toBeUndefined();
    expect(rushCustomer.hotFoodAddOn?.phase).toBe('planned');
    rush.state.hotFood.stock.grilledCorn = 0;
    for (let step = 0; step < 200 && rushCustomer.hotFoodAddOn; step += 1) rush.update(50);
    expect(rushCustomer.hotFoodAddOn).toBeUndefined();
    expect(rushCustomer.basket.tomato).toBe(1);
    expect(rush.state.hotFood.revenue).toBe(0);
  });

  it('returns a held serving if checkout patience runs out', () => {
    const engine = market();
    engine.state.hotFood.stock.tomatoCheeseToast = 7;
    const customer = addTomatoShopper(engine, 301);
    Object.assign(customer, {
      ...GAME_CONFIG.queueStart,
      state: 'QUEUEING',
      basket: { ...emptyItems(), tomato: 1 },
      hotFoodAddOn: { dish: 'tomatoCheeseToast', phase: 'collected' },
      patienceElapsed: CUSTOMER_PATIENCE_MS - 50,
    });
    expect(hotFoodShelvedRoom(engine.state, 'tomatoCheeseToast')).toBe(0);
    engine.patience.update(50);
    expect(customer.state).toBe('LEAVING');
    expect(customer.hotFoodAddOn).toBeUndefined();
    expect(engine.state.hotFood.stock.tomatoCheeseToast).toBe(8);
    expect(engine.state.hotFood.revenue).toBe(0);
  });
});
