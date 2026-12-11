import { createOfficeState } from '../data/office';
import { restoreOffice } from './OfficeSystem';
import { DEFAULT_BINDINGS, WALK_SPEED, clampWalkSpeed, validateBindings } from '../data/movement';
import { GAME_CONFIG } from '../data/gameConfig';
import { EXTRA_CHECKOUTS, extraCheckoutFor } from '../data/checkouts';
import { comboDisplayUnlocked } from '../data/comboDisplay';
import {
  HOT_FOOD,
  HOT_FOOD_DISHES,
  HOT_FOOD_MENU,
  HOT_FOOD_INGREDIENTS,
  createHotFood,
  hotFoodBasketCount,
  hotFoodDishUnlocked,
  hotFoodUnlocked,
} from '../data/hotFood';
import { KITCHEN_LAYOUT } from '../data/kitchenLayout';
import { FISH_BATCH_SIZE, FISH_GROW_MS, fisheryUnlocked } from '../data/fishery';
import { createRevenuePeriods, readRevenuePeriods } from '../data/revenuePeriods';
import { createMarketRhythm, readMarketRhythm } from '../data/marketRhythm';
import { CAMERA_ZOOM, clampCameraZoom } from '../data/cameraConfig';
import { PRODUCTS, emptyItems, plotCount } from '../data/products';
import { MACHINES } from '../data/machines';
import { CASH_POINTS, cashPointOpen } from '../data/cashPoints';
import { UPGRADES, checkoutDuration, upgradePrerequisitesMet } from '../data/upgrades';
import type {
  CustomerData,
  CustomerState,
  DriveThroughOrder,
  DriveThroughState,
  GameState,
  HotFoodDish,
  ItemCounts,
  KitchenJob,
  SaveRepository,
  Vec2,
  UpgradeId,
  WorkerData,
  CashPointId,
  ThiefPhase,
} from '../types';
import { applyUpgradeEffects } from './UpgradeSystem';
import { RUSH } from './RushHourSystem';
import { CUSTOMER_PATIENCE_MS } from './PatienceSystem';
import { LAYOUT_VERSION } from '../data/worldLayout';
import { migrateLayout } from './migrateLayout';
import { createCareer, REGULARS } from '../data/career';
import { validateCareer, workerPriority } from './validateCareer';

export function createInitialState(): GameState {
  const state: GameState = {
    version: 2,
    layoutVersion: LAYOUT_VERSION,
    money: 0,
    inventory: emptyItems(),
    inventoryCapacity: GAME_CONFIG.playerStartCapacity,
    shelves: emptyItems(),
    shelfCapacities: emptyItems(),
    farms: Object.fromEntries(
      PRODUCTS.map((product) => {
        const ready =
          product.id === 'tomato' || product.id === 'egg' ? GAME_CONFIG.farmCapacity : 0;
        return [
          product.id,
          {
            ready,
            elapsed: 0,
            plots: Array.from({ length: product.maxPlots }, (_, index) => ({
              ready: index === 0 ? ready : 0,
              elapsed: 0,
            })),
          },
        ];
      }),
    ) as GameState['farms'],
    fishery: { remainingMs: 0 },
    unlockedProducts: ['tomato', 'egg'],
    upgrades: Object.fromEntries(UPGRADES.map((upgrade) => [upgrade.id, 0])) as Record<
      UpgradeId,
      number
    >,
    cashier: false,
    player: { ...GAME_CONFIG.playerStart },
    customers: [],
    checkoutProgress: 0,
    secondCheckoutProgress: 0,
    thirdCheckoutProgress: 0,
    cashStacks: {
      store: { amount: 0, unattendedMs: 0, collectionArmed: true },
      second: { amount: 0, unattendedMs: 0, collectionArmed: true },
      third: { amount: 0, unattendedMs: 0, collectionArmed: true },
      drive: { amount: 0, unattendedMs: 0, collectionArmed: true },
    },
    security: { thief: null, police: null, guardId: null, cooldownMs: 0, lost: 0, recovered: 0 },
    sprintEnergy: 1,
    sprintExhausted: false,
    sprinting: false,
    netReady: false,
    upgradeProgress: 0,
    activeUpgrade: null,
    tutorialStep: 0,
    totalEarned: 0,
    periodRevenue: createRevenuePeriods(),
    totalServed: 0,
    totalHarvested: 0,
    elapsed: 0,
    soundEnabled: true,
    effectsVolume: 0.7,
    musicVolume: 0.35,
    cameraZoom: CAMERA_ZOOM.default,
    walkSpeed: WALK_SPEED.default,
    controls: structuredClone(DEFAULT_BINDINGS),
    lowPower: false,
    safePause: false,
    career: createCareer(),
    comboDisplay: { purchased: false, sold: 0 },
    hotFood: createHotFood(),
    marketRhythm: createMarketRhythm(),
    returnedStock: emptyItems(),
    totalWalkouts: 0,
    rush: {
      remainingMs: 0,
      cooldownMs: 0,
      servedAtStart: 0,
      completed: 0,
      result: 'none',
      tier: 'gentle',
      goal: 6,
      rewardXp: 75,
    },
    machines: Object.fromEntries(
      MACHINES.map(({ id }) => [id, { input: 0, output: 0, processing: 0, elapsed: 0 }]),
    ) as GameState['machines'],
    workers: [],
    xp: 0,
    accountantElapsed: 0,
    office: createOfficeState(),
    driveThroughOrders: [],
    driveRunner: {
      ...GAME_CONFIG.driveThroughRunnerSpot,
      basket: emptyItems(),
      moving: false,
      orderId: null,
    },
    driveThroughSpawnElapsed: GAME_CONFIG.driveThroughSpawnInterval - 2500,
    driveThroughHandoffProgress: 0,
    driveThroughCheckoutProgress: 0,
    driveThroughServed: 0,
  };
  applyUpgradeEffects(state);
  return state;
}

const object = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const number = (value: unknown, fallback = 0, max = Number.MAX_SAFE_INTEGER): number =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.min(max, value))
    : fallback;
const integer = (value: unknown, fallback = 0, max = Number.MAX_SAFE_INTEGER): number =>
  Math.floor(number(value, fallback, max));

function restoreHotFood(raw: Record<string, unknown>, state: GameState): void {
  const saved = object(raw.hotFood);
  if ((!state.upgrades.grillMachine && saved.purchased !== true) || !hotFoodUnlocked(state)) return;
  const hotFood = state.hotFood;
  const legacy = !saved.ready;
  hotFood.purchased = true;
  state.upgrades.grillMachine ||= 1;
  for (const dish of HOT_FOOD_MENU) {
    hotFood.stock[dish] = integer(object(saved.stock)[dish], 0, HOT_FOOD.capacity);
    hotFood.sold[dish] = integer(object(saved.sold)[dish], 0, state.totalServed);
    hotFood.ready[dish] = integer(object(saved.ready)[dish]);
  }
  hotFood.revenue = integer(saved.revenue, 0, state.totalEarned);
  hotFood.pantryCorn = integer(saved.pantryCorn);
  hotFood.reserveCorn = integer(saved.reserveCorn);
  const tray = object(saved.playerTray);
  const trayDish = HOT_FOOD_MENU.find((dish) => dish === tray.dish);
  const trayQuantity = integer(tray.quantity, 0, HOT_FOOD.batchSize);
  if (trayDish && trayQuantity) hotFood.playerTray = { dish: trayDish, quantity: trayQuantity };
  for (const product of HOT_FOOD_INGREDIENTS) {
    hotFood.staged[product] = integer(object(saved.staged)[product], 0, HOT_FOOD.batchSize);
    const room = Math.min(
      HOT_FOOD.batchSize - hotFood.staged[product],
      hotFoodBasketCount(state, product),
    );
    hotFood.carried[product] = integer(object(saved.carried)[product], 0, room);
  }

  // An owned grill or a batch started before honey was introduced still belongs to the player.
  const canRestoreDish = (dish: HotFoodDish) =>
    dish === 'grilledCorn' || hotFoodDishUnlocked(state, dish);
  const readJob = (value: unknown, maxQuantity: number, canHold: boolean): KitchenJob | null => {
    const job = object(value);
    const dish = HOT_FOOD_MENU.find((id) => id === job.dish);
    if (!dish || !canRestoreDish(dish)) return null;
    const quantity = integer(job.quantity, 0, maxQuantity);
    const remainingMs = number(job.remainingMs, 0, HOT_FOOD_DISHES[dish].cookMs);
    return quantity && (remainingMs || canHold) ? { dish, quantity, remainingMs } : null;
  };
  if (saved.chefs) {
    for (const dish of HOT_FOOD_MENU) {
      const rawChef = object(object(saved.chefs)[dish]);
      const chef = hotFood.chefs[dish];
      chef.hired = rawChef.hired === true && canRestoreDish(dish);
      chef.target = rawChef.target === 4 ? 4 : 2;
      if (!chef.hired) continue;
      const job = readJob(rawChef.job, 2, true);
      if (job?.dish === dish) chef.job = job;
      chef.position = point(rawChef.position, chef.position, false, KITCHEN_LAYOUT.walkTop);
      if (
        rawChef.phase === 'collecting' ||
        rawChef.phase === 'returning' ||
        rawChef.phase === 'stocking'
      )
        chef.phase = rawChef.phase;
      for (const id of HOT_FOOD_DISHES[dish].ingredients)
        chef.ingredients[id] = integer(object(rawChef.ingredients)[id], 0, 2);
      chef.portions = integer(rawChef.portions, 0, 2);
    }
  } else {
    const rawChef = object(saved.chef);
    if (rawChef.hired === true) {
      const dish =
        HOT_FOOD_MENU.find((id) => id === rawChef.dish && canRestoreDish(id)) ?? 'grilledCorn';
      const chef = hotFood.chefs[dish];
      chef.hired = true;
      chef.target = rawChef.target === 4 ? 4 : 2;
      const job = readJob(rawChef.job, 2, true);
      if (job?.dish === dish) chef.job = job;
      else if (job) hotFood.ready[job.dish] += job.quantity;
    }
  }
  hotFood.manualJob = readJob(saved.manualJob, HOT_FOOD.batchSize, false);

  const oldGrill = object(object(raw.machines).grill);
  if (legacy) {
    const toastMs = number(saved.toastRemainingMs, 0, HOT_FOOD_DISHES.tomatoCheeseToast.cookMs);
    hotFood.manualJob = toastMs
      ? { dish: 'tomatoCheeseToast', quantity: HOT_FOOD.batchSize, remainingMs: toastMs }
      : null;
    hotFood.ready.tomatoCheeseToast = toastMs
      ? 0
      : integer(saved.toastReady, 0, HOT_FOOD.batchSize);
    // Both the input bin and the in-process grill batch are still owed as raw ingredients.
    hotFood.pantryCorn += integer(oldGrill.input, 0, 24) + integer(oldGrill.processing, 0, 8);
    hotFood.reserveCorn += integer(oldGrill.output, 0, 24);
    state.career.sold.grilledCorn += hotFood.sold.grilledCorn;
  }
  for (const items of [
    state.shelves,
    state.inventory,
    state.returnedStock,
    state.driveRunner.basket,
    ...state.workers.map(({ basket }) => basket),
  ]) {
    hotFood.reserveCorn += items.grilledCorn;
    items.grilledCorn = 0;
  }
  for (const worker of state.workers) {
    if (worker.product === 'grilledCorn') {
      worker.product = null;
      worker.task = 'idle';
      worker.path = [];
    }
  }
  for (const customer of state.customers) {
    if (
      customer.targetProduct !== 'grilledCorn' ||
      !['ENTERING', 'MOVING_TO_SHELF', 'WAITING_FOR_PRODUCT'].includes(customer.state)
    )
      continue;
    customer.targetProduct = 'corn';
    if (customer.state !== 'ENTERING') customer.path = [];
  }
  for (const order of state.driveThroughOrders) {
    const remainingCorn = order.requested.grilledCorn - order.delivered.grilledCorn;
    order.requested.grilledCorn -= remainingCorn;
    order.requested.corn += remainingCorn;
  }
  if (legacy) {
    const heldByCustomers = state.customers.filter(
      ({ hotFoodAddOn }) =>
        hotFoodAddOn?.dish === 'grilledCorn' && hotFoodAddOn.phase === 'collected',
    ).length;
    const moved = Math.min(
      hotFood.reserveCorn,
      Math.max(0, HOT_FOOD.capacity - hotFood.stock.grilledCorn - heldByCustomers),
    );
    hotFood.stock.grilledCorn += moved;
    hotFood.reserveCorn -= moved;
  }
}
const point = (
  value: unknown,
  fallback: Vec2,
  outside = false,
  top: number = GAME_CONFIG.bounds.top,
): Vec2 => {
  const source = object(value);
  const bounds = GAME_CONFIG.bounds;
  const coordinate = (entry: unknown, original: number, minimum: number, maximum: number) =>
    typeof entry === 'number' && Number.isFinite(entry)
      ? Math.max(minimum, Math.min(maximum, entry))
      : original;
  return {
    x: coordinate(
      source.x,
      fallback.x,
      outside ? -500 : bounds.left,
      outside ? GAME_CONFIG.width + 800 : bounds.right,
    ),
    y: coordinate(
      source.y,
      fallback.y,
      outside ? -500 : top,
      outside ? GAME_CONFIG.height + 800 : bounds.bottom,
    ),
  };
};

/** Migrate the original market without resetting funds, purchases, or unpaid baskets. */
export function validateSave(value: unknown): GameState | null {
  const raw = object(value);
  if (raw.version !== 1 && raw.version !== 2) return null;
  const state = createInitialState();
  const upgrades = object(raw.upgrades);
  for (const upgrade of UPGRADES)
    state.upgrades[upgrade.id] = integer(upgrades[upgrade.id], 0, upgrade.maxLevel);
  for (let pass = 0; pass < 2; pass++)
    for (const upgrade of UPGRADES) {
      // Level gates apply to new purchases, never to upgrades already owned in a save.
      // Earlier versions let players build seafood as soon as the production department opened.
      const ownedSeafood =
        upgrade.id === 'seafood' && state.upgrades.seafood > 0 && state.upgrades.expansion >= 1;
      if (!ownedSeafood && !upgradePrerequisitesMet(state, upgrade.id))
        state.upgrades[upgrade.id] = 0;
    }
  applyUpgradeEffects(state);
  state.money = integer(raw.money);
  state.totalEarned = integer(raw.totalEarned);
  state.periodRevenue = readRevenuePeriods(raw.periodRevenue, state.totalEarned);
  state.totalServed = integer(raw.totalServed);
  state.totalHarvested = integer(raw.totalHarvested);
  state.xp = integer(raw.xp, state.totalServed * 5);
  state.sprintEnergy = number(raw.sprintEnergy, 1, 1);
  state.sprintExhausted = raw.sprintExhausted === true;
  const savedCash = object(raw.cashStacks);
  for (const { id } of CASH_POINTS) {
    if (!cashPointOpen(state, id)) continue;
    const stored = object(savedCash[id]);
    const amount = integer(stored.amount);
    state.cashStacks[id] = {
      amount,
      unattendedMs: amount ? number(stored.unattendedMs, 0, GAME_CONFIG.thiefDelay) : 0,
      collectionArmed: stored.collectionArmed !== false,
    };
  }
  state.accountantElapsed = number(raw.accountantElapsed, 0, GAME_CONFIG.accountantInterval - 1);
  state.tutorialStep = integer(raw.tutorialStep, 0, 6);
  state.elapsed = number(raw.elapsed);
  const kitchenTop =
    state.upgrades.grillMachine > 0 || object(raw.hotFood).purchased === true
      ? KITCHEN_LAYOUT.walkTop
      : GAME_CONFIG.bounds.top;
  state.player = point(raw.player, state.player, false, kitchenTop);
  state.soundEnabled = typeof raw.soundEnabled === 'boolean' ? raw.soundEnabled : true;
  state.effectsVolume = number(raw.effectsVolume, 0.7, 1);
  state.musicVolume = number(raw.musicVolume, 0.35, 1);
  state.cameraZoom = clampCameraZoom(raw.cameraZoom);
  state.walkSpeed = clampWalkSpeed(raw.walkSpeed);
  state.controls = validateBindings(raw.controls);
  state.lowPower = raw.lowPower === true;
  state.safePause = raw.safePause === true;
  state.totalWalkouts = integer(raw.totalWalkouts);
  const rush = object(raw.rush);
  state.rush = {
    remainingMs: number(rush.remainingMs, 0, RUSH.duration),
    cooldownMs: number(rush.cooldownMs, 0, RUSH.cooldown),
    servedAtStart: integer(rush.servedAtStart, state.totalServed, state.totalServed),
    completed: integer(rush.completed, 0, integer(rush.goal, RUSH.goal, 20)),
    result: rush.result === 'won' || rush.result === 'missed' ? rush.result : 'none',
    tier: rush.tier === 'busy' || rush.tier === 'festival' ? rush.tier : 'gentle',
    goal: Math.max(1, integer(rush.goal, rush.remainingMs ? RUSH.goal : 6, 20)),
    rewardXp: integer(rush.rewardXp, rush.remainingMs ? RUSH.xp : 75, 250),
  };
  if (state.rush.result !== 'none' || state.rush.cooldownMs) state.rush.remainingMs = 0;
  const returns = object(raw.returnedStock);
  for (const { id } of PRODUCTS)
    state.returnedStock[id] = state.unlockedProducts.includes(id) ? integer(returns[id]) : 0;
  let inventoryRoom = state.inventoryCapacity;
  const inventory = object(raw.inventory);
  const shelves = object(raw.shelves);
  const farms = object(raw.farms);
  for (const product of PRODUCTS) {
    const unlocked = state.unlockedProducts.includes(product.id);
    state.inventory[product.id] = unlocked ? integer(inventory[product.id], 0, inventoryRoom) : 0;
    inventoryRoom -= state.inventory[product.id];
    state.shelves[product.id] = unlocked
      ? integer(shelves[product.id], 0, state.shelfCapacities[product.id])
      : 0;
    const farm = object(farms[product.id]);
    const owned = plotCount(state, product.id);
    const plots = Array.from({ length: product.maxPlots }, (_, index) => {
      const original = Array.isArray(farm.plots)
        ? object(farm.plots[index])
        : index === 0
          ? farm
          : {};
      return {
        ready:
          index < owned
            ? integer(
                original.ready,
                0,
                product.id === 'fish' ? FISH_BATCH_SIZE : GAME_CONFIG.farmCapacity,
              )
            : 0,
        elapsed:
          index < owned && product.id !== 'fish'
            ? number(original.elapsed, 0, product.productionTime - 1)
            : 0,
      };
    });
    state.farms[product.id] = {
      plots,
      ready: plots.reduce((sum, plot) => sum + plot.ready, 0),
      elapsed: plots[0]?.elapsed ?? 0,
    };
  }
  if (fisheryUnlocked(state) && !state.farms.fish.ready)
    state.fishery.remainingMs = number(object(raw.fishery).remainingMs, 0, FISH_GROW_MS);
  const rawMachines = object(raw.machines);
  for (const machine of MACHINES) {
    if (state.upgrades[machine.upgrade] < 1) continue;
    const stored = object(rawMachines[machine.id]);
    const output = integer(stored.output, 0, machine.bufferCapacity);
    const processing = integer(
      stored.processing,
      0,
      Math.min(state.upgrades[machine.upgrade] * 2, machine.bufferCapacity - output),
    );
    state.machines[machine.id] = {
      input: integer(stored.input, 0, machine.bufferCapacity),
      output,
      processing,
      // Frame deltas can leave a legitimate fractional millisecond just below
      // completion; preserve it exactly so saving never changes a live batch.
      elapsed: processing ? number(stored.elapsed, 0, machine.batchMs) : 0,
    };
  }
  const rawWorkers = Array.isArray(raw.workers) ? raw.workers : [];
  const workerCapacity = GAME_CONFIG.helperCapacities[state.upgrades.helperCapacity];
  state.workers = Array.from({ length: state.upgrades.helpers }, (_, index): WorkerData => {
    const id = index + 1;
    const original = object(rawWorkers.find((entry) => object(entry).id === id));
    const position = point(original, {
      x: GAME_CONFIG.helperHub.x + index * 25,
      y: GAME_CONFIG.helperHub.y,
    });
    const basket = emptyItems();
    const storedBasket = object(original.basket);
    let room = workerCapacity;
    for (const product of PRODUCTS) {
      basket[product.id] = state.unlockedProducts.includes(product.id)
        ? integer(storedBasket[product.id], 0, room)
        : 0;
      room -= basket[product.id];
    }
    // Replan jobs on load, but never discard the goods a helper is carrying.
    return {
      id,
      ...position,
      basket,
      task: 'idle',
      product: null,
      target: { ...position },
      path: [],
      actionElapsed: 0,
      priority: workerPriority(original.priority, state),
    };
  });
  const states: CustomerState[] = [
    'ENTERING',
    'MOVING_TO_SHELF',
    'WAITING_FOR_PRODUCT',
    'MOVING_TO_CHECKOUT',
    'QUEUEING',
    'PAYING',
    ...EXTRA_CHECKOUTS.flatMap((lane) => [lane.moving, lane.queueing, lane.paying]),
    'LEAVING',
  ];
  const ids = new Set<number>();
  if (Array.isArray(raw.customers)) {
    for (const value of raw.customers.slice(0, GAME_CONFIG.customerMax)) {
      const customer = object(value);
      const product = PRODUCTS.find(
        (entry) => entry.id === customer.targetProduct && state.unlockedProducts.includes(entry.id),
      );
      const id = integer(customer.id);
      if (!product || id < 1 || ids.has(id) || !states.includes(customer.state as CustomerState))
        continue;
      ids.add(id);
      const basket: ItemCounts = emptyItems();
      const rawBasket = object(customer.basket);
      const basketCapacity = Math.max(2, integer(customer.basketCapacity, 2, 7));
      const breakfastCombo = customer.breakfastCombo === true && product.id === 'bread';
      const collectedAddOn =
        breakfastCombo &&
        customer.breakfastAddOn === 'collected' &&
        integer(rawBasket.egg) >= 1 &&
        integer(rawBasket.bread) >= 1;
      const savedBasketLimit = basketCapacity + (collectedAddOn ? 2 : 0);
      let basketRoom = savedBasketLimit;
      for (const item of PRODUCTS) {
        basket[item.id] = state.unlockedProducts.includes(item.id)
          ? integer(rawBasket[item.id], 0, basketRoom)
          : 0;
        basketRoom -= basket[item.id];
      }
      const hasShopping = basketRoom < savedBasketLimit;
      const hotFood = object(customer.hotFoodAddOn);
      const dish = hotFood.dish;
      const hotFoodPhase = hotFood.phase;
      const stillShopping = ['MOVING_TO_SHELF', 'WAITING_FOR_PRODUCT'].includes(
        String(customer.state),
      );
      const breakfastAddOn =
        collectedAddOn && basket.egg > 0 && basket.bread > 0 && savedBasketLimit - basketRoom > 2
          ? 'collected'
          : breakfastCombo && customer.breakfastAddOn === 'visiting' && hasShopping
            ? 'visiting'
            : undefined;
      const restored: CustomerData = {
        id,
        ...point(
          customer,
          customer.state === 'ENTERING' ? GAME_CONFIG.customerSpawn : GAME_CONFIG.entrance,
          true,
        ),
        state: customer.state as CustomerState,
        targetProduct: product.id,
        targetQuantity: Math.max(
          1,
          integer(customer.targetQuantity, id % 2 === 0 ? 2 : 1, basketCapacity),
        ),
        ...(customer.basketCapacity !== undefined ? { basketCapacity } : {}),
        ...(REGULARS.some((r) => r.id === customer.regularId)
          ? { regularId: String(customer.regularId) }
          : {}),
        ...(breakfastCombo ? { breakfastCombo: true } : {}),
        ...(breakfastAddOn ? { breakfastAddOn } : {}),
        ...(!breakfastCombo &&
        hasShopping &&
        (dish === 'grilledCorn' || dish === 'tomatoCheeseToast') &&
        ((hotFoodPhase === 'planned' && stillShopping) ||
          (hotFoodPhase === 'collected' &&
            customer.state !== 'LEAVING' &&
            customer.state !== 'ENTERING'))
          ? { hotFoodAddOn: { dish, phase: hotFoodPhase } }
          : {}),
        basket,
        color: integer(customer.color, 0x6296d1, 0xffffff),
        waitTime: number(customer.waitTime, 0, 60000),
        ...(customer.patienceElapsed !== undefined
          ? { patienceElapsed: number(customer.patienceElapsed, 0, CUSTOMER_PATIENCE_MS) }
          : {}),
        ...(customer.unhappy === true ? { unhappy: true } : {}),
        ...(customer.checkoutWaitElapsed !== undefined
          ? { checkoutWaitElapsed: number(customer.checkoutWaitElapsed, 0, CUSTOMER_PATIENCE_MS) }
          : {}),
        path: Array.isArray(customer.path)
          ? customer.path.slice(0, 64).map((entry) => point(entry, GAME_CONFIG.entrance, true))
          : [],
      };
      if (
        typeof customer.queueOrder === 'number' &&
        Number.isSafeInteger(customer.queueOrder) &&
        customer.queueOrder > 0
      )
        restored.queueOrder = customer.queueOrder;
      // A leaving shopper has already paid. Never let its old basket pay twice.
      if (restored.state === 'LEAVING') {
        restored.basket = emptyItems();
        delete restored.breakfastCombo;
        delete restored.breakfastAddOn;
      }
      const lane = extraCheckoutFor(restored.state);
      if (lane && !state.upgrades[lane.upgrade]) {
        restored.state = 'MOVING_TO_CHECKOUT';
        restored.path = [];
      }
      if (
        (lane || ['QUEUEING', 'PAYING', 'MOVING_TO_CHECKOUT'].includes(restored.state)) &&
        basketRoom === basketCapacity
      ) {
        restored.state = 'MOVING_TO_SHELF';
        restored.path = [];
      }
      state.customers.push(restored);
    }
  }
  state.checkoutProgress = state.customers.some((customer) => customer.state === 'PAYING')
    ? number(raw.checkoutProgress, 0, checkoutDuration(state) - 1)
    : 0;
  for (const lane of EXTRA_CHECKOUTS) {
    const [first, ...duplicates] = state.customers
      .filter((customer) => extraCheckoutFor(customer.state) === lane)
      .sort((a, b) => (a.queueOrder ?? a.id) - (b.queueOrder ?? b.id));
    for (const customer of duplicates) {
      customer.state = 'MOVING_TO_CHECKOUT';
      customer.path = [];
    }
    state[lane.progress] =
      first?.state === lane.paying ? number(raw[lane.progress], 0, checkoutDuration(state) - 1) : 0;
  }
  state.driveThroughServed = integer(raw.driveThroughServed);
  state.driveThroughSpawnElapsed = number(
    raw.driveThroughSpawnElapsed,
    GAME_CONFIG.driveThroughSpawnInterval - 2500,
    GAME_CONFIG.driveThroughSpawnInterval - 1,
  );
  const driveStates: DriveThroughState[] = [
    'ARRIVING',
    'WAITING_FOR_ITEMS',
    'READY_TO_PAY',
    'PAYING',
    'LEAVING',
  ];
  const driveIds = new Set<number>();
  if (state.upgrades.driveThrough > 0 && Array.isArray(raw.driveThroughOrders)) {
    for (const value of raw.driveThroughOrders.slice(0, GAME_CONFIG.driveThroughMax)) {
      const stored = object(value);
      const id = integer(stored.id);
      const driveState = stored.state as DriveThroughState;
      if (id < 1 || driveIds.has(id) || !driveStates.includes(driveState)) continue;
      driveIds.add(id);
      const requested = emptyItems();
      const delivered = emptyItems();
      const rawRequested = object(stored.requested);
      const rawDelivered = object(stored.delivered);
      let orderRoom = 4;
      let productSlots = 3;
      for (const product of PRODUCTS) {
        if (!state.unlockedProducts.includes(product.id)) continue;
        const wanted = integer(rawRequested[product.id], 0, orderRoom);
        requested[product.id] = wanted > 0 && productSlots > 0 ? wanted : 0;
        if (requested[product.id] > 0) productSlots -= 1;
        orderRoom -= requested[product.id];
        delivered[product.id] = integer(rawDelivered[product.id], 0, requested[product.id]);
      }
      if (Object.values(requested).reduce((sum, count) => sum + count, 0) === 0) continue;
      const position = point(stored, GAME_CONFIG.driveThroughVehicleSpot, true);
      const restored: DriveThroughOrder = {
        id,
        vehicle: stored.vehicle === 'bike' ? 'bike' : 'car',
        state: driveState,
        ...position,
        // Keep existing orders and deliveries when the vehicle lane is relocated.
        y: GAME_CONFIG.driveThroughVehicleSpot.y,
        color: integer(stored.color, 0xe7775e, 0xffffff),
        requested,
        delivered,
      };
      if (
        ['READY_TO_PAY', 'PAYING', 'LEAVING'].includes(restored.state) &&
        PRODUCTS.some(({ id: product }) => delivered[product] < requested[product])
      )
        restored.state = 'WAITING_FOR_ITEMS';
      state.driveThroughOrders.push(restored);
    }
  }
  const activeDriveOrder = state.driveThroughOrders.find(
    (order) =>
      ['WAITING_FOR_ITEMS', 'READY_TO_PAY', 'PAYING'].includes(order.state) &&
      (raw.layoutVersion !== LAYOUT_VERSION || order.x === GAME_CONFIG.driveThroughVehicleSpot.x),
  );
  if (state.upgrades.driveRunner > 0) {
    const savedRunner = object(raw.driveRunner);
    const basket = emptyItems();
    const storedBasket = object(savedRunner.basket);
    let room = 4;
    for (const { id } of PRODUCTS) {
      if (!state.unlockedProducts.includes(id)) continue;
      basket[id] = integer(storedBasket[id], 0, room);
      room -= basket[id];
    }
    const orderId = integer(savedRunner.orderId);
    const carriesForActive =
      activeDriveOrder?.state === 'WAITING_FOR_ITEMS' &&
      activeDriveOrder.id === orderId &&
      PRODUCTS.every(
        ({ id }) => basket[id] <= activeDriveOrder.requested[id] - activeDriveOrder.delivered[id],
      );
    state.driveRunner = {
      ...point(savedRunner, GAME_CONFIG.driveThroughRunnerSpot),
      basket,
      moving: false,
      orderId: carriesForActive && room < 4 ? orderId : null,
    };
  }
  state.driveThroughHandoffProgress =
    activeDriveOrder?.state === 'WAITING_FOR_ITEMS'
      ? number(raw.driveThroughHandoffProgress, 0, GAME_CONFIG.driveThroughHandoffTime - 1)
      : 0;
  state.driveThroughCheckoutProgress =
    activeDriveOrder && ['READY_TO_PAY', 'PAYING'].includes(activeDriveOrder.state)
      ? number(raw.driveThroughCheckoutProgress, 0, GAME_CONFIG.driveThroughCheckoutTime - 1)
      : 0;
  const savedSecurity = object(raw.security);
  state.security.cooldownMs = number(savedSecurity.cooldownMs, 0, GAME_CONFIG.thiefCooldown);
  state.security.lost = integer(savedSecurity.lost);
  state.security.recovered = integer(savedSecurity.recovered);
  const savedThief = object(savedSecurity.thief);
  const phases: ThiefPhase[] = ['APPROACHING', 'STEALING', 'FLEEING', 'CAUGHT', 'ESCORTED'];
  const target = savedThief.target as CashPointId;
  if (
    phases.includes(savedThief.phase as ThiefPhase) &&
    CASH_POINTS.some(({ id }) => id === target) &&
    cashPointOpen(state, target)
  ) {
    const phase = savedThief.phase as ThiefPhase;
    state.security.thief = {
      ...point(savedThief, GAME_CONFIG.entrance, true),
      phase,
      target,
      stolen: phase === 'FLEEING' ? integer(savedThief.stolen) : 0,
      elapsed: number(savedThief.elapsed, 0, GAME_CONFIG.thiefDelay),
      path: Array.isArray(savedThief.path)
        ? savedThief.path.slice(0, 64).map((entry) => point(entry, GAME_CONFIG.entrance, true))
        : [],
    };
    if (phase === 'CAUGHT' || phase === 'ESCORTED') {
      const police = object(savedSecurity.police);
      if (savedSecurity.police || phase === 'ESCORTED')
        state.security.police = {
          ...point(police, state.security.thief, true),
          path: Array.isArray(police.path)
            ? police.path.slice(0, 64).map((entry) => point(entry, GAME_CONFIG.entrance, true))
            : [],
        };
      const guardId = integer(savedSecurity.guardId);
      state.security.guardId =
        phase === 'CAUGHT' && state.workers.some(({ id }) => id === guardId) ? guardId : null;
    }
  }
  if (raw.layoutVersion !== LAYOUT_VERSION) migrateLayout(state);
  restoreOffice(raw.office, state);
  state.career = validateCareer(raw.career, state);
  restoreHotFood(raw, state);
  state.marketRhythm = readMarketRhythm(raw.marketRhythm, state);
  const combo = object(raw.comboDisplay);
  if (combo.purchased === true && comboDisplayUnlocked(state)) {
    state.comboDisplay = { purchased: true, sold: integer(combo.sold, 0, state.totalServed) };
  } else {
    for (const customer of state.customers) {
      if (!customer.breakfastCombo) continue;
      delete customer.breakfastCombo;
      delete customer.breakfastAddOn;
      if (['MOVING_TO_SHELF', 'WAITING_FOR_PRODUCT'].includes(customer.state)) {
        customer.state = 'MOVING_TO_SHELF';
        customer.path = [];
      }
    }
  }
  const openHotFoodSlots = {
    grilledCorn: HOT_FOOD.capacity - state.hotFood.stock.grilledCorn,
    tomatoCheeseToast: HOT_FOOD.capacity - state.hotFood.stock.tomatoCheeseToast,
  };
  for (const customer of state.customers) {
    const addOn = customer.hotFoodAddOn;
    if (!addOn) continue;
    if (state.hotFood.purchased) {
      if (addOn.phase === 'planned') continue;
      if (openHotFoodSlots[addOn.dish] > 0) {
        openHotFoodSlots[addOn.dish] -= 1;
        continue;
      }
    }
    delete customer.hotFoodAddOn;
    if (['MOVING_TO_SHELF', 'WAITING_FOR_PRODUCT'].includes(customer.state)) {
      customer.state = 'MOVING_TO_CHECKOUT';
      customer.path = [];
    }
  }
  return state;
}

export type SaveStatus = 'idle' | 'loaded' | 'saved' | 'reset' | 'invalid' | 'unavailable';

export class SaveSystem {
  lastError: string | null = null;
  lastWarning: string | null = null;
  status: SaveStatus = 'idle';
  private protectOriginal = false;
  constructor(private readonly repository: SaveRepository) {}

  /** A queued native write is pending until the container acknowledges it. */
  durability(): boolean | null {
    if (this.lastError || this.protectOriginal) return false;
    return this.repository.durability ? this.repository.durability() : true;
  }

  whenSettled(): Promise<boolean> {
    return this.repository.whenSettled?.() ?? Promise.resolve(this.durability() === true);
  }

  onSettled(listener: () => void): void {
    this.repository.onSettled?.(listener);
  }

  load(): GameState {
    try {
      const stored = this.repository.read();
      if (!stored) {
        this.protectOriginal = false;
        this.status = 'idle';
        this.lastError = null;
        return createInitialState();
      }
      const state = validateSave(JSON.parse(stored) as unknown);
      if (!state)
        throw new Error('This save uses an unsupported version. A fresh market is ready.');
      this.status = 'loaded';
      this.protectOriginal = false;
      this.lastError = null;
      return state;
    } catch (error) {
      this.protectOriginal = true;
      this.status =
        error instanceof SyntaxError ||
        (error instanceof Error && error.message.includes('unsupported version'))
          ? 'invalid'
          : 'unavailable';
      this.lastError =
        error instanceof Error ? error.message : 'The saved market could not be read.';
      return createInitialState();
    }
  }

  save(state: GameState): boolean {
    if (this.protectOriginal) return false;
    try {
      const previous = this.repository.read();
      this.lastWarning = null;
      if (previous && this.repository.backup) {
        try {
          this.repository.backup(previous);
        } catch {
          this.lastWarning =
            'The recovery copy could not be updated. Download a backup in Settings.';
        }
      }
      this.repository.write(JSON.stringify(state));
      this.status = 'saved';
      this.lastError = null;
      return true;
    } catch (error) {
      this.status = 'unavailable';
      this.lastError =
        error instanceof Error ? error.message : 'Your browser could not save this market.';
      return false;
    }
  }

  reset(finalShop?: GameState): boolean {
    try {
      this.repository.clear(finalShop);
      this.protectOriginal = false;
      this.status = 'reset';
      this.lastError = null;
      return true;
    } catch (error) {
      this.status = 'unavailable';
      this.lastError =
        error instanceof Error ? error.message : 'Your browser could not reset the save.';
      return false;
    }
  }

  export(state: GameState): string {
    return JSON.stringify(
      {
        format: 'KurdMart-backup',
        formatVersion: 1,
        exportedAt: new Date().toISOString(),
        game: state,
      },
      null,
      2,
    );
  }

  previewImport(text: string): GameState {
    if (text.length > 2_000_000) throw new Error('Choose a KurdMart JSON backup under 2 MB.');
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch {
      throw new Error('This file is not valid JSON. Your market has not changed.');
    }
    const envelope = object(value);
    const candidate =
      envelope.format === 'KurdMart-backup' && envelope.formatVersion === 1
        ? object(envelope.game)
        : envelope;
    const isRecord = (v: unknown) => v !== null && typeof v === 'object' && !Array.isArray(v);
    if (
      !isRecord(candidate.upgrades) ||
      !isRecord(candidate.inventory) ||
      !isRecord(candidate.farms) ||
      typeof candidate.money !== 'number' ||
      !Number.isFinite(candidate.money)
    )
      throw new Error('This is not a complete KurdMart backup. Your market has not changed.');
    const result = validateSave(candidate);
    if (!result)
      throw new Error('This backup version is not supported. Your market has not changed.');
    return result;
  }

  restore(text: string): boolean {
    try {
      const state = this.previewImport(text);
      const previous = this.repository.read();
      if (previous && !this.protectOriginal) {
        // Keep pre-import recovery separate from rolling autosave backups.
        if (this.repository.backupRecovery) this.repository.backupRecovery(previous);
        else this.repository.backup?.(previous);
      }
      this.repository.write(JSON.stringify(state));
      this.protectOriginal = false;
      this.status = 'saved';
      this.lastError = null;
      return true;
    } catch (error) {
      this.lastError = error instanceof Error ? error.message : 'The backup could not be restored.';
      return false;
    }
  }

  previousBackup(): string | null {
    try {
      return this.repository.readRecovery?.() ?? this.repository.readBackup?.() ?? null;
    } catch {
      return null;
    }
  }
}
