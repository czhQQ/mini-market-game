import { describe, expect, it } from 'vitest';
import {
  BREAKFAST_COMBO,
  breakfastComboStandSpot,
  breakfastComboStock,
  canBuyComboDisplay,
} from '../src/game/data/comboDisplay';
import { GAME_CONFIG } from '../src/game/data/gameConfig';
import { emptyItems, productById } from '../src/game/data/products';
import { xpForLevel } from '../src/game/data/upgrades';
import { GameEngine } from '../src/game/systems/GameEngine';
import { canStand } from '../src/game/systems/Navigation';
import { createInitialState, validateSave } from '../src/game/systems/SaveSystem';
import { applyUpgradeEffects } from '../src/game/systems/UpgradeSystem';

function market(): GameEngine {
  const state = createInitialState();
  state.money = 750;
  state.xp = xpForLevel(15);
  state.totalServed = 160;
  Object.assign(state.upgrades, {
    expansion: 3,
    pasteMachine: 1,
    wheatPlots: 1,
    breadOven: 1,
    cashier: 4,
  });
  applyUpgradeEffects(state);
  return new GameEngine(state);
}

describe('breakfast combo display', () => {
  it('costs store cash once and leaves the original Ava display intact', () => {
    const engine = market();
    const state = engine.state;
    expect(engine.buyComboDisplay()).toBe(false);
    state.career.avaOrders.completed.push('kitchen-prep');
    state.career.avaOrders.displayPurchased = true;
    state.player = { ...BREAKFAST_COMBO.position };
    expect(canBuyComboDisplay(state)).toBe(true);
    expect(engine.buyComboDisplay()).toBe(true);
    expect(state.money).toBe(0);
    expect(state.totalEarned).toBe(0);
    expect(engine.buyComboDisplay()).toBe(false);
    expect(canStand(state, state.player, 'manager')).toBe(true);
    const restored = validateSave(engine.snapshot())!;
    expect(restored.comboDisplay).toEqual({ purchased: true, sold: 0 });
    expect(restored.career.avaOrders.displayPurchased).toBe(true);
  });

  it('sends a shopper with regular groceries to add the combo, then pays once after reload', () => {
    let engine = market();
    engine.state.career.avaOrders.completed.push('kitchen-prep');
    expect(engine.buyComboDisplay()).toBe(true);
    engine.state.shelves.egg = 2;
    engine.state.shelves.bread = 4;
    expect(breakfastComboStock(engine.state)).toBe(2);

    // Customer 161 first picks up one egg, then stops for the add-on. Leave later
    // shoppers and the cache-free save cycle running through the normal engine.
    const customerId = 161;
    let reachedDisplay = false;
    for (let step = 0; step < 1200 && !reachedDisplay; step += 1) {
      engine.update(50);
      const customer = engine.state.customers.find(({ id }) => id === customerId);
      reachedDisplay = Boolean(
        customer?.breakfastAddOn === 'collected' &&
        customer.basket.egg === 2 &&
        customer.basket.bread === 1,
      );
    }
    expect(reachedDisplay).toBe(true);
    expect(engine.state.comboDisplay.sold).toBe(0);
    expect(engine.state.shelves.egg).toBeLessThan(2);
    expect(engine.state.shelves.bread).toBeLessThan(4);
    engine = new GameEngine(validateSave(engine.snapshot())!);
    expect(engine.state.customers.find(({ id }) => id === customerId)?.breakfastAddOn).toBe(
      'collected',
    );

    let paid = 0;
    for (let step = 0; step < 1200 && !paid; step += 1) {
      const before = engine.state.totalEarned;
      engine.update(50);
      if (engine.state.comboDisplay.sold) paid = engine.state.totalEarned - before;
    }
    expect(paid).toBe(BREAKFAST_COMBO.price + productById('egg')!.sellingPrice);
    const restored = validateSave(engine.snapshot())!;
    expect(restored.comboDisplay).toEqual({ purchased: true, sold: 1 });
    expect(restored.customers.find(({ id }) => id === customerId)?.basket).toEqual(emptyItems());
  });

  it('keeps a full seven-item basket and the two add-on pieces through a save', () => {
    const engine = market();
    const state = engine.state;
    state.career.avaOrders.completed.push('kitchen-prep');
    expect(engine.buyComboDisplay()).toBe(true);
    state.shelves.bread = 1;
    state.shelves.egg = 1;
    state.customers.push({
      id: 1,
      ...breakfastComboStandSpot(0),
      state: 'WAITING_FOR_PRODUCT',
      targetProduct: 'bread',
      targetQuantity: 1,
      basketCapacity: 7,
      basket: { ...emptyItems(), tomato: 5, egg: 1, bread: 1 },
      color: 0x6296d1,
      waitTime: 0,
      breakfastCombo: true,
      breakfastAddOn: 'visiting',
      path: [],
    });
    const resumeShopping = new GameEngine(validateSave(engine.snapshot())!);
    expect(resumeShopping.state.customers[0].breakfastAddOn).toBe('visiting');
    resumeShopping.update(50);
    const restored = validateSave(resumeShopping.snapshot())!;
    const customer = restored.customers.find(({ id }) => id === 1)!;
    expect(customer.basket).toEqual({ ...emptyItems(), tomato: 5, egg: 2, bread: 2 });
    expect(customer.breakfastAddOn).toBe('collected');
    expect(restored.shelves.bread).toBe(0);
    expect(restored.shelves.egg).toBe(0);
  });

  it('checks out regular groceries without a combo when one ingredient ran out', () => {
    const engine = market();
    const state = engine.state;
    state.career.avaOrders.completed.push('kitchen-prep');
    expect(engine.buyComboDisplay()).toBe(true);
    state.shelves.egg = 1;
    state.customers.push({
      id: 1,
      ...breakfastComboStandSpot(0),
      state: 'WAITING_FOR_PRODUCT',
      targetProduct: 'bread',
      targetQuantity: 1,
      basket: { ...emptyItems(), tomato: 1 },
      color: 0x6296d1,
      waitTime: 0,
      breakfastCombo: true,
      breakfastAddOn: 'visiting',
      path: [],
    });
    engine.update(50);
    expect(state.customers[0].state).toBe('MOVING_TO_CHECKOUT');
    expect(state.customers[0].breakfastAddOn).toBeUndefined();
    expect(state.customers[0].breakfastCombo).toBeUndefined();
    expect(state.customers[0].basket).toEqual({ ...emptyItems(), tomato: 1 });
    expect(state.shelves.egg).toBe(1);
  });

  it('finishes an old standalone combo once at the original price', () => {
    const engine = market();
    const state = engine.state;
    state.career.avaOrders.completed.push('kitchen-prep');
    expect(engine.buyComboDisplay()).toBe(true);
    state.customers.push({
      id: 1,
      ...GAME_CONFIG.queueStart,
      state: 'QUEUEING',
      targetProduct: 'bread',
      targetQuantity: 1,
      basket: { ...emptyItems(), egg: 1, bread: 1 },
      color: 0x6296d1,
      waitTime: 0,
      breakfastCombo: true,
      path: [],
    });
    const resumed = new GameEngine(validateSave(engine.snapshot())!);
    resumed.checkout.update(4000);
    resumed.checkout.update(4000);
    expect(resumed.state.cashStacks.store.amount).toBe(BREAKFAST_COMBO.price);
    expect(resumed.state.comboDisplay.sold).toBe(1);
  });

  it('reroutes a shopper without taking a partial combo if an ingredient runs out', () => {
    const engine = market();
    const state = engine.state;
    state.career.avaOrders.completed.push('kitchen-prep');
    expect(engine.buyComboDisplay()).toBe(true);
    state.shelves.egg = 2;
    state.customers.push({
      id: 7,
      ...breakfastComboStandSpot(0),
      state: 'WAITING_FOR_PRODUCT',
      targetProduct: 'bread',
      targetQuantity: 1,
      basket: emptyItems(),
      color: 0x6296d1,
      waitTime: 0,
      breakfastCombo: true,
      path: [],
    });
    engine.update(50);
    expect(state.customers[0].breakfastCombo).toBeUndefined();
    expect(state.customers[0].state).toBe('MOVING_TO_SHELF');
    expect(state.customers[0].basket).toEqual(emptyItems());
    expect(state.shelves.egg).toBe(2);
  });
});
