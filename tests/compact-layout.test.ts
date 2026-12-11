import { describe, expect, it } from 'vitest';
import { shelfStandSpot, customerShelfSpot, farmStandSpot } from '../src/game/data/standSpots';
import { GAME_CONFIG } from '../src/game/data/gameConfig';
import {
  AVA_DISPLAY,
  AVA_HANDOFF,
  AVA_HANDOFF_SPOT,
  avaAtHandoff,
} from '../src/game/data/avaOrders';
import { FISH_BANK, FISH_POND, FISH_TANK } from '../src/game/data/fishery';
import { HOT_FOOD_DISHES, HOT_FOOD_MENU } from '../src/game/data/hotFood';
import { HOT_FOOD_SHELVES, KITCHEN_LAYOUT, KITCHEN_STATIONS } from '../src/game/data/kitchenLayout';
import { MACHINES } from '../src/game/data/machines';
import {
  FARM_PRODUCTS,
  PRODUCTS,
  plotPosition,
  emptyItems,
  productById,
} from '../src/game/data/products';
import { worldSolids, crossesRect } from '../src/game/data/worldLayout';
import { GameEngine } from '../src/game/systems/GameEngine';
import { canStand, clearWalk, walkRoute, exitRoute } from '../src/game/systems/Navigation';
import { createInitialState, validateSave } from '../src/game/systems/SaveSystem';
import { applyUpgradeEffects } from '../src/game/systems/UpgradeSystem';
import { queuePosition } from '../src/game/systems/CustomerSystem';
import type { Vec2 } from '../src/game/types';

function fullStore() {
  const state = createInitialState();
  state.xp = 100000;
  Object.assign(state.upgrades, {
    expansion: 4,
    corn: 1,
    cashier: 1,
    secondCashier: 1,
    pasteMachine: 1,
    coffeeMachine: 1,
    dairyMachine: 1,
    grillMachine: 1,
    strawberryBeds: 4,
    wheatPlots: 4,
    jamKettle: 1,
    breadOven: 1,
    juicePress: 1,
    beehives: 1,
    helpers: 3,
    tomatoPlots: 4,
    eggPlots: 4,
    cornPlots: 4,
    coffeePlots: 4,
    carrotPlots: 7,
    cowPlots: 4,
    driveThrough: 1,
  });
  applyUpgradeEffects(state);
  return state;
}

describe('compact store layout', () => {
  it('connects the kitchen through the rear opening and preserves the customer route to checkout', () => {
    const state = fullStore();
    const kitchenSide = { x: KITCHEN_LAYOUT.bounds.left + 65, y: KITCHEN_LAYOUT.playerSpot.y };
    const shopSide = { ...kitchenSide, y: GAME_CONFIG.bounds.top + 40 };
    const rearLeft = { x: KITCHEN_LAYOUT.bounds.left + 36, y: KITCHEN_LAYOUT.walkTop + 20 };
    const rearRight = { x: KITCHEN_LAYOUT.bounds.right - 36, y: rearLeft.y };
    expect(canStand(state, KITCHEN_LAYOUT.playerSpot, 'manager')).toBe(false);
    expect(clearWalk(state, shopSide, kitchenSide, 'manager')).toBe(false);

    state.hotFood.purchased = true;
    for (const { center, chefSpot, playerSpot } of Object.values(KITCHEN_STATIONS)) {
      expect(canStand(state, chefSpot, 'manager')).toBe(true);
      expect(canStand(state, playerSpot, 'manager')).toBe(true);
      expect(canStand(state, center, 'manager')).toBe(false);
      expect(clearWalk(state, KITCHEN_LAYOUT.playerSpot, playerSpot, 'manager')).toBe(true);
    }
    expect(clearWalk(state, KITCHEN_LAYOUT.playerSpot, { x: 1100, y: -110 }, 'manager')).toBe(true);
    expect(canStand(state, { ...kitchenSide, x: KITCHEN_LAYOUT.bounds.left - 15 }, 'manager')).toBe(
      false,
    );
    expect(
      canStand(state, { ...kitchenSide, x: KITCHEN_LAYOUT.bounds.right + 15 }, 'manager'),
    ).toBe(false);
    const centralAisle = { x: KITCHEN_LAYOUT.playerSpot.x, y: shopSide.y };
    expect(clearWalk(state, centralAisle, KITCHEN_LAYOUT.playerSpot, 'manager')).toBe(true);
    expect(clearWalk(state, shopSide, kitchenSide, 'manager')).toBe(true);
    expect(canStand(state, rearLeft, 'manager')).toBe(true);
    expect(canStand(state, rearRight, 'manager')).toBe(true);
    expect(clearWalk(state, rearLeft, rearRight, 'manager')).toBe(true);

    for (const dish of HOT_FOOD_MENU) {
      const shelf = HOT_FOOD_SHELVES[dish];
      const { chefSpot } = KITCHEN_STATIONS[dish];
      expect(canStand(state, shelf.position)).toBe(false);
      for (const { from, to, access } of [
        { from: GAME_CONFIG.entrance, to: KITCHEN_LAYOUT.playerSpot, access: 'manager' },
        { from: chefSpot, to: shelf.stockSpot, access: 'manager' },
        ...HOT_FOOD_DISHES[dish].ingredients.flatMap((ingredient) => {
          const pickup = shelfStandSpot(productById(ingredient)!, 65);
          return [
            { from: chefSpot, to: pickup, access: 'manager' },
            { from: pickup, to: chefSpot, access: 'manager' },
          ] as const;
        }),
        ...[0, 1, 2].flatMap(
          (slot) =>
            [
              { from: centralAisle, to: shelf.customerSpot(slot), access: 'public' },
              { from: shelf.customerSpot(slot), to: GAME_CONFIG.queueStart, access: 'public' },
            ] as const,
        ),
      ] as const) {
        expect(canStand(state, to, access)).toBe(true);
        const route = walkRoute(state, from, to, access);
        expect(route.at(-1)).toEqual(to);
        expect(
          route.every((point, i) => clearWalk(state, route[i - 1] ?? from, point, access)),
        ).toBe(true);
      }
    }
  });

  it('keeps busy shoppers and helpers outside walls and furniture throughout actual movement', () => {
    const state = fullStore();
    state.career.avaOrders.completed.push('kitchen-prep');
    state.career.avaOrders.displayPurchased = true;
    Object.assign(state.upgrades, {
      carts: 12,
      customers: 13,
      cashier: 5,
      helperSpeed: 9,
      helperCapacity: 4,
      seafood: 1,
    });
    applyUpgradeEffects(state);
    const engine = new GameEngine(state);
    for (let time = 0; time < 180000; time += 50) {
      for (const product of PRODUCTS) state.shelves[product.id] = 12;
      const actors = [...state.customers, ...state.workers];
      const positions = new Map(actors.map((actor) => [actor, { x: actor.x, y: actor.y }]));
      engine.update(50);
      for (const actor of actors)
        if (!clearWalk(state, positions.get(actor)!, actor))
          throw new Error(`Actor crossed furniture at ${time}ms: ${JSON.stringify(actor)}`);
      engine.drainEvents();
    }
    expect(state.totalServed).toBeGreaterThan(30);
  });

  it('rebuilds walkable paths when the honey shelf is installed', () => {
    const state = fullStore();
    const honey = productById('honey')!;
    state.upgrades.beehives = 0;
    applyUpgradeEffects(state);
    expect(canStand(state, honey.shelf)).toBe(true);

    state.hotFood.purchased = true;
    expect(canStand(state, honey.shelf)).toBe(true);
    state.upgrades.beehives = 1;
    applyUpgradeEffects(state);
    expect(canStand(state, honey.shelf)).toBe(false);
    const pickup = shelfStandSpot(honey, 65);
    const home = KITCHEN_STATIONS.grilledCorn.chefSpot;
    expect(walkRoute(state, home, pickup, 'manager').at(-1)).toEqual(pickup);
    expect(walkRoute(state, pickup, home, 'manager').at(-1)).toEqual(home);
  });

  it('separates farm and production courts with front-facing shop departments', () => {
    expect(PRODUCTS.every((p) => !p.shelf.facing)).toBe(true);
    expect(FARM_PRODUCTS.every((p) => p.farm.x < 1000)).toBe(true);
    expect(MACHINES.every((m) => m.position.x > 1350)).toBe(true);
    for (const y of new Set(PRODUCTS.map((p) => p.shelf.y))) {
      const row = PRODUCTS.filter((p) => p.shelf.y === y).sort((a, b) => a.shelf.x - b.shelf.x);
      expect(row.slice(1).every((p, i) => p.shelf.x - row[i].shelf.x >= 300)).toBe(true);
    }
    expect(GAME_CONFIG.width).toBeGreaterThan(2000);
    expect(GAME_CONFIG.height).toBeGreaterThan(2300);
    expect(new Set(GAME_CONFIG.areaBounds).size).toBe(1);
  });

  it('keeps the seafood bank, stocking spot and waiting aisle connected after opening', () => {
    const state = fullStore();
    const fish = productById('fish')!;
    expect(canStand(state, FISH_POND)).toBe(true);
    expect(canStand(state, FISH_TANK)).toBe(true);
    state.upgrades.seafood = 1;
    applyUpgradeEffects(state);
    expect(canStand(state, FISH_POND)).toBe(false);
    expect(canStand(state, FISH_TANK)).toBe(false);

    const destinations = [
      FISH_BANK,
      shelfStandSpot(fish),
      GAME_CONFIG.entrance,
      GAME_CONFIG.cashierSpot,
      GAME_CONFIG.secondCashierSpot,
      ...Array.from({ length: GAME_CONFIG.customerMax }, (_, index) =>
        customerShelfSpot(fish, index),
      ),
    ];
    for (const to of destinations) {
      expect(canStand(state, to), JSON.stringify(to)).toBe(true);
      for (const from of [FISH_BANK, GAME_CONFIG.entrance, GAME_CONFIG.secondCashierSpot]) {
        const route = walkRoute(state, from, to);
        expect(route.at(-1), JSON.stringify({ from, to })).toEqual(to);
        expect(
          route.every((point, index) => clearWalk(state, route[index - 1] ?? from, point)),
        ).toBe(true);
      }
    }
  });

  it('routes between all shelves, plots, machines and checkout stations without crossing furniture or walls', () => {
    const state = fullStore();
    state.upgrades.beehives = 1;
    applyUpgradeEffects(state);
    const solids = worldSolids(state);
    const destinations = [
      GAME_CONFIG.playerStart,
      GAME_CONFIG.entrance,
      GAME_CONFIG.entranceOutside,
      GAME_CONFIG.serviceDoor,
      GAME_CONFIG.cashierSpot,
      GAME_CONFIG.secondCashierSpot,
      GAME_CONFIG.storeCash,
      GAME_CONFIG.secondCash,
      GAME_CONFIG.driveCash,
      GAME_CONFIG.driveThroughPlayerSpot,
      ...PRODUCTS.map((p) => shelfStandSpot(p, 65)),
      ...PRODUCTS.flatMap((p) => [0, 1, 2].map((slot) => customerShelfSpot(p, slot))),
      ...FARM_PRODUCTS.flatMap((p) =>
        Array.from({ length: p.maxPlots }, (_, i) => plotPosition(p.id, i)),
      ),
      ...MACHINES.map((m) => ({ x: m.position.x, y: m.position.y + 65 })),
      ...Array.from({ length: 15 }, (_, i) => queuePosition(i)),
    ];
    for (const from of destinations) {
      expect(canStand(state, from), JSON.stringify(from)).toBe(true);
      for (const to of destinations) {
        const route = walkRoute(state, from, to);
        expect(route.at(-1), `${JSON.stringify(from)} → ${JSON.stringify(to)}`).toEqual(to);
        let start: Vec2 = from;
        for (const end of route) {
          expect(clearWalk(state, start, end)).toBe(true);
          expect(solids.some((rect) => crossesRect(start, end, rect))).toBe(false);
          start = end;
        }
      }
    }
  }, 90_000); // The fully expanded store has over 15,000 ordered route pairs.

  it('uses the front doorway on departure instead of cutting through the front wall', () => {
    const state = fullStore();
    const route = exitRoute(state, GAME_CONFIG.queueStart);
    expect(route).toContainEqual(GAME_CONFIG.entrance);
    expect(route).toContainEqual(GAME_CONFIG.entranceOutside);
    let previous: Vec2 = GAME_CONFIG.queueStart;
    for (const point of route) {
      expect(clearWalk(state, previous, point)).toBe(true);
      previous = point;
    }
    expect(clearWalk(state, { x: 1400, y: 1050 }, { x: 1400, y: 1150 })).toBe(false);
    expect(clearWalk(state, { x: 1050, y: 2390 }, { x: 1150, y: 2390 })).toBe(false);
  });

  it('reroutes around Ava furniture as it opens while preserving access to the handoff and both checkouts', () => {
    const state = fullStore();
    const pasteMachine = MACHINES.find((machine) => machine.id === 'paste')!;
    const loadingSpot = { x: pasteMachine.position.x, y: pasteMachine.position.y + 65 };
    state.upgrades.pasteMachine = 0;
    state.upgrades.dairyMachine = 0;
    applyUpgradeEffects(state);
    expect(canStand(state, AVA_HANDOFF)).toBe(true);
    state.upgrades.pasteMachine = 1;
    applyUpgradeEffects(state);
    expect(canStand(state, AVA_HANDOFF)).toBe(false);

    expect(canStand(state, AVA_DISPLAY)).toBe(true);
    state.career.avaOrders.completed.push('kitchen-prep');
    state.career.avaOrders.displayPurchased = true;
    expect(canStand(state, AVA_DISPLAY)).toBe(false);
    state.player = AVA_HANDOFF_SPOT;
    expect(canStand(state, AVA_HANDOFF_SPOT)).toBe(true);
    expect(avaAtHandoff(state)).toBe(true);
    const driveThrough = GAME_CONFIG.driveThroughWindow;
    expect(
      Math.hypot(AVA_HANDOFF.x - driveThrough.x, AVA_HANDOFF.y - driveThrough.y),
    ).toBeGreaterThan(1000);
    expect(clearWalk(state, GAME_CONFIG.customerSpawn, GAME_CONFIG.cartStation)).toBe(true);
    expect(clearWalk(state, GAME_CONFIG.entranceOutside, GAME_CONFIG.cartStation)).toBe(true);
    expect(clearWalk(state, GAME_CONFIG.cartStation, GAME_CONFIG.customerExit)).toBe(true);

    state.upgrades.seafood = 1;
    applyUpgradeEffects(state);

    const destinations = [
      AVA_HANDOFF_SPOT,
      loadingSpot,
      farmStandSpot('egg', 0),
      FISH_BANK,
      GAME_CONFIG.entranceOutside,
      queuePosition(0),
      GAME_CONFIG.secondQueueStart,
    ];
    for (const from of destinations) {
      expect(canStand(state, from)).toBe(true);
      for (const to of destinations) {
        const route = walkRoute(state, from, to);
        expect(route.at(-1)).toEqual(to);
        let previous = from;
        for (const point of route) {
          expect(clearWalk(state, previous, point)).toBe(true);
          previous = point;
        }
      }
    }
  });

  it('relocates legacy saves once while preserving goods, wallet, upgrades, XP, orders and stolen cash', () => {
    const state = fullStore();
    Object.assign(state, {
      money: 4321,
      xp: 100000,
      player: { x: 2500, y: 650 },
      inventory: { ...emptyItems(), milk: 2 },
    });
    state.workers[0].basket.tomato = 2;
    state.shelves.cheese = 5;
    state.cashStacks.store.amount = 555;
    state.machines.dairy = { input: 2, processing: 2, output: 3, elapsed: 400 };
    state.customers = [
      {
        id: 1,
        x: 843,
        y: 260,
        state: 'PAYING',
        targetProduct: 'tomato',
        targetQuantity: 1,
        basket: { ...emptyItems(), tomato: 1 },
        color: 0xffffff,
        waitTime: 0,
        path: [],
        queueOrder: 1,
      },
    ];
    state.checkoutProgress = 350;
    state.driveThroughOrders = [
      {
        id: 1,
        x: 1200,
        y: 875,
        state: 'WAITING_FOR_ITEMS',
        vehicle: 'car',
        color: 0xffffff,
        requested: { ...emptyItems(), tomato: 2 },
        delivered: { ...emptyItems(), tomato: 1 },
      },
    ];
    state.driveThroughHandoffProgress = 200;
    state.security.thief = {
      x: 2400,
      y: 600,
      phase: 'FLEEING',
      target: 'store',
      stolen: 80,
      elapsed: 200,
      path: [],
    };
    const legacy: Partial<typeof state> = structuredClone(state);
    delete legacy.layoutVersion;
    const restored = validateSave(legacy)!;
    for (const field of [
      'money',
      'xp',
      'inventory',
      'upgrades',
      'shelves',
      'machines',
      'cashStacks',
      'checkoutProgress',
    ] as const)
      expect(restored[field]).toEqual(state[field]);
    expect(restored.workers[0].basket).toEqual(state.workers[0].basket);
    expect(restored.customers[0].basket).toEqual(state.customers[0].basket);
    expect(restored.driveThroughOrders[0].delivered).toEqual(state.driveThroughOrders[0].delivered);
    expect(restored.driveThroughHandoffProgress).toBe(200);
    expect(restored.security.thief?.stolen).toBe(80);
    expect(restored.player).toEqual(GAME_CONFIG.playerStart);
    expect(restored.layoutVersion).toBe(5);
    restored.player = { x: 600, y: 1100 };
    expect(validateSave(restored)!.player).toEqual(restored.player);
  });

  it('does not let a helper transfer items from an unreachable destination', () => {
    const engine = new GameEngine(fullStore());
    const worker = engine.state.workers[0];
    worker.task = 'stock';
    worker.product = 'tomato';
    worker.basket.tomato = 2;
    worker.target = { x: 260, y: 505 };
    worker.path = [];
    worker.x = 260;
    worker.y = 1130;
    engine.workers.update(50);
    expect(engine.state.shelves.tomato).toBe(0);
    expect(worker.basket.tomato).toBe(2);
  });

  it('redirects a shopper from the former tomato shelf when loading a version-two floor plan', () => {
    const state = fullStore();
    state.player = { x: 610, y: 1000 };
    state.shelves.tomato = 5;
    state.customers = [
      {
        id: 9,
        x: 260,
        y: 535,
        state: 'WAITING_FOR_PRODUCT',
        targetProduct: 'tomato',
        targetQuantity: 2,
        basket: { ...emptyItems(), tomato: 1 },
        color: 0xffffff,
        waitTime: 1200,
        path: [],
      },
    ];
    const loaded = validateSave({ ...state, layoutVersion: 2 })!;
    const shopper = loaded.customers[0];
    expect(shopper.state).toBe('WAITING_FOR_PRODUCT');
    expect({ x: shopper.x, y: shopper.y }).toEqual(customerShelfSpot(PRODUCTS[0], 0));
    expect(shopper.basket.tomato).toBe(1);
    expect(loaded.player).toEqual(GAME_CONFIG.playerStart);
    expect(loaded.shelves.tomato).toBe(5);
  });

  it('repairs existing walking routes when a newly unlocked department adds furniture', () => {
    const engine = new GameEngine();
    engine.state.money = 10000;
    engine.state.xp = 300;
    engine.state.totalServed = 20;
    engine.state.customers = [
      {
        id: 1,
        x: 260,
        y: 210,
        state: 'MOVING_TO_SHELF',
        targetProduct: 'tomato',
        targetQuantity: 1,
        basket: emptyItems(),
        color: 0xffffff,
        waitTime: 0,
        path: [{ x: 260, y: 505 }],
      },
    ];
    expect(engine.purchaseUpgrade('expansion')).toBe(true);
    const customer = engine.state.customers[0];
    expect(canStand(engine.state, customer)).toBe(true);
    expect(customer.path.at(-1)).toEqual({ x: 260, y: 505 });
    let from: Vec2 = customer;
    for (const point of customer.path) {
      expect(clearWalk(engine.state, from, point)).toBe(true);
      from = point;
    }
  });
});
