import { customerShelfSpot } from '../data/standSpots';
import {
  SECOND_CHECKOUT,
  THIRD_CHECKOUT,
  extraCheckoutFor,
  type ExtraCheckout,
} from '../data/checkouts';
import { breakfastComboStandSpot, breakfastComboStock } from '../data/comboDisplay';
import { GAME_CONFIG } from '../data/gameConfig';
import { HOT_FOOD_MENU } from '../data/hotFood';
import { HOT_FOOD_SHELVES } from '../data/kitchenLayout';
import { customerArrivalInterval, marketFeaturedProducts } from '../data/marketRhythm';
import { emptyItems, productById } from '../data/products';
import { availableCartCount } from '../data/carts';
import { REGULARS } from '../data/career';
import type { CustomerData, GameState, HotFoodDish, ProductId, Vec2 } from '../types';
import { InventorySystem, itemCount } from './InventorySystem';
import { canStand, clearWalk, walkRoute, vaultAccessAllows } from './Navigation';

const COLORS = [0x739ebd, 0xe58b71, 0xa78bb7, 0xe7bd67, 0x78a68f, 0xd599ae];
export const distance = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.y - b.y);
export const isInQueue = (customer: CustomerData): boolean =>
  ['MOVING_TO_CHECKOUT', 'QUEUEING', 'PAYING'].includes(customer.state);
export const isUsingSecondCheckout = (customer: CustomerData): boolean =>
  extraCheckoutFor(customer.state) === SECOND_CHECKOUT;
export const atSecondCheckout = (position: Vec2): boolean =>
  distance(position, GAME_CONFIG.secondQueueStart) < 3;
export const isUsingThirdCheckout = (customer: CustomerData): boolean =>
  extraCheckoutFor(customer.state) === THIRD_CHECKOUT;
export const atThirdCheckout = (position: Vec2): boolean =>
  distance(position, GAME_CONFIG.thirdQueueStart) < 3;
export const atExtraCheckout = (position: Vec2, lane: ExtraCheckout): boolean =>
  distance(position, lane.queueStart) < 3;
export function routeToExtraCheckout(
  state: GameState,
  position: Vec2,
  lane: ExtraCheckout,
): Vec2[] {
  if (lane.id === 'second') return walkRoute(state, position, lane.queueStart);
  // The third till's approach crosses the south aisle, clear of the customer paying at till 2.
  const approach = { x: lane.queueStart.x, y: lane.queueStart.y + 60 };
  const approachRoute = walkRoute(state, position, approach);
  const finalRoute = walkRoute(state, approach, lane.queueStart);
  return approachRoute.length && finalRoute.length ? [...approachRoute, ...finalRoute] : [];
}
export const orderedQueue = (state: GameState): CustomerData[] =>
  state.customers.filter(isInQueue).sort((a, b) => (a.queueOrder ?? a.id) - (b.queueOrder ?? b.id));
export function withinCheckoutReach(state: GameState, position: Vec2): boolean {
  const distanceToCheckout = distance(position, GAME_CONFIG.queueStart);
  return (
    distanceToCheckout < 3 ||
    (distanceToCheckout < GAME_CONFIG.queueSpacing &&
      clearWalk(state, position, GAME_CONFIG.queueStart))
  );
}
export const remainingCustomerNeed = (customer: CustomerData): number =>
  Math.max(
    0,
    Math.min(
      (customer.basketCapacity ?? 2) - itemCount(customer.basket),
      customer.targetQuantity - customer.basket[customer.targetProduct],
    ),
  );
export function queuePosition(index: number): Vec2 {
  const safe = Math.max(0, Math.min(GAME_CONFIG.customerMax - 1, index));
  if (safe >= 15) {
    const n = safe - 15,
      column = Math.floor(n / 2),
      slot = n % 2;
    // Keep the overflow on the north side of the seafood tank and away from the tills.
    return {
      x: GAME_CONFIG.queueStart.x - 100 + column * 40,
      y: 680 - (column % 2 === 0 ? slot : 1 - slot) * GAME_CONFIG.queueSpacing,
    };
  }
  const column = Math.floor(safe / 5),
    slot = safe % 5;
  return {
    x: GAME_CONFIG.queueStart.x - column * 50,
    y: GAME_CONFIG.queueStart.y - (column % 2 === 0 ? slot : 4 - slot) * GAME_CONFIG.queueSpacing,
  };
}

function move(customer: CustomerData, deltaMs: number): void {
  // Arrival and departure routes include a long exterior approach. Moving a
  // little faster there keeps store throughput unchanged while the shopper is
  // still visibly walking; all in-store movement stays at the normal speed.
  const exteriorMultiplier = ['ENTERING', 'LEAVING'].includes(customer.state)
    ? GAME_CONFIG.customerExteriorSpeedMultiplier
    : 1;
  let remaining = (GAME_CONFIG.customerSpeed * exteriorMultiplier * deltaMs) / 1000;
  while (customer.path.length && remaining > 0) {
    const target = customer.path[0];
    if (!vaultAccessAllows(customer, target)) break;
    const length = distance(customer, target);
    if (length <= remaining) {
      customer.x = target.x;
      customer.y = target.y;
      customer.path.shift();
      remaining -= length;
    } else {
      customer.x += ((target.x - customer.x) / length) * remaining;
      customer.y += ((target.y - customer.y) / length) * remaining;
      remaining = 0;
    }
  }
}

function distanceToSegment(point: Vec2, start: Vec2, end: Vec2): number {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthSquared = dx * dx + dy * dy;
  const fraction = lengthSquared
    ? Math.max(
        0,
        Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared),
      )
    : 0;
  return Math.hypot(point.x - start.x - dx * fraction, point.y - start.y - dy * fraction);
}

function distanceToApproach(point: Vec2, customer: CustomerData): number {
  let start: Vec2 = customer;
  let remaining = 70;
  let closest = Infinity;
  for (const waypoint of customer.path) {
    const length = distance(start, waypoint);
    const fraction = length ? Math.min(1, remaining / length) : 1;
    const end = {
      x: start.x + (waypoint.x - start.x) * fraction,
      y: start.y + (waypoint.y - start.y) * fraction,
    };
    closest = Math.min(closest, distanceToSegment(point, start, end));
    remaining -= length;
    if (remaining <= 0) break;
    start = waypoint;
  }
  return closest;
}

/** Shoppers follow explicit aisle routes, then occupy stable, ordered queue slots. */
export class CustomerSystem {
  private spawnElapsed: number;
  private nextId: number;
  private nextQueueOrder: number;
  private readonly queueIndices = new Map<number, number>();
  private readonly yielding = new Map<number, { earlierId: number; anchor: Vec2 }>();
  private readonly blockedElapsed = new Map<number, number>();

  constructor(
    private readonly state: GameState,
    private readonly inventory: InventorySystem,
  ) {
    this.spawnElapsed =
      state.elapsed === 0
        ? GAME_CONFIG.customerSpawnInterval - 2000
        : state.elapsed % GAME_CONFIG.customerSpawnInterval;
    this.nextId = Math.max(
      state.totalServed + state.totalWalkouts + 1,
      ...state.customers.map((customer) => customer.id + 1),
    );
    this.nextQueueOrder = Math.max(
      1,
      ...state.customers.map((customer) => (customer.queueOrder ?? customer.id) + 1),
    );
    orderedQueue(state).forEach((customer, index) => this.queueIndices.set(customer.id, index));
    for (const customer of state.customers)
      if (customer.state === 'MOVING_TO_SHELF' && customer.hotFoodAddOn?.phase === 'planned')
        this.routeToShelf(customer);
  }

  private shoppersFor(id: ProductId, breakfastCombo = false): CustomerData[] {
    return this.state.customers
      .filter(
        (customer) =>
          customer.targetProduct === id &&
          Boolean(customer.breakfastCombo) === breakfastCombo &&
          !customer.hotFoodAddOn &&
          ['ENTERING', 'MOVING_TO_SHELF', 'WAITING_FOR_PRODUCT'].includes(customer.state),
      )
      .sort((a, b) => a.id - b.id);
  }

  private hotFoodShoppers(dish?: HotFoodDish): CustomerData[] {
    return this.state.customers
      .filter(
        ({ hotFoodAddOn }) =>
          hotFoodAddOn?.phase === 'planned' && (!dish || hotFoodAddOn.dish === dish),
      )
      .sort((a, b) => a.id - b.id);
  }

  private shelfPosition(customer: CustomerData): Vec2 {
    if (customer.hotFoodAddOn?.phase === 'planned') {
      const { dish } = customer.hotFoodAddOn;
      const index = this.hotFoodShoppers(dish).findIndex((entry) => entry.id === customer.id);
      return HOT_FOOD_SHELVES[dish].customerSpot(index);
    }
    const product = productById(customer.targetProduct)!;
    const index = Math.max(
      0,
      this.shoppersFor(product.id, customer.breakfastCombo).findIndex(
        (entry) => entry.id === customer.id,
      ),
    );
    return customer.breakfastCombo
      ? breakfastComboStandSpot(index)
      : customerShelfSpot(product, index);
  }

  private routeToShelf(customer: CustomerData): void {
    const target = this.shelfPosition(customer);
    customer.state = 'MOVING_TO_SHELF';
    customer.path = walkRoute(this.state, customer, target);
  }

  private spawn(): void {
    const spotsPerProduct = 3 + Math.min(2, this.state.upgrades.expansion);
    const choices = this.state.unlockedProducts.filter(
      (id) => id !== 'grilledCorn' && this.shoppersFor(id).length < spotsPerProduct,
    );
    if (!choices.length) return;
    const id = this.nextId++;
    const regulars = REGULARS.filter((entry) => choices.includes(entry.product));
    const regular =
      this.state.totalServed >= 10 && id % 8 === 0 && regulars.length
        ? regulars[Math.floor(id / 8) % regulars.length]
        : undefined;
    const available = choices.filter((product) => this.state.shelves[product] > 0);
    const targets = available.length && id % 4 !== 0 ? available : choices;
    // Use groups of nine so the usual six basket sizes all get featured shoppers.
    const featuredPosition = id % 9;
    const featuredChoices =
      !regular && featuredPosition < 3
        ? marketFeaturedProducts(this.state).filter((product) => available.includes(product))
        : [];
    const featured = featuredChoices.length
      ? featuredChoices[(Math.floor(id / 9) * 3 + featuredPosition) % featuredChoices.length]
      : undefined;
    const normalCapacity = Math.min(6, 2 + this.state.upgrades.expansion);
    const customer: CustomerData = {
      id,
      ...GAME_CONFIG.customerSpawn,
      state: 'ENTERING',
      targetProduct: regular?.product ?? featured ?? targets[(id - 1) % targets.length],
      targetQuantity: 1 + ((id - 1) % normalCapacity) + (featured ? 1 : 0),
      basketCapacity: normalCapacity + (featured ? 1 : 0),
      ...(regular ? { regularId: regular.id } : {}),
      basket: emptyItems(),
      color: regular?.color ?? COLORS[(id - 1) % COLORS.length],
      waitTime: 0,
      path: [
        { ...GAME_CONFIG.cartStation },
        { ...GAME_CONFIG.entranceOutside },
        { ...GAME_CONFIG.entrance },
        { x: GAME_CONFIG.entrance.x, y: 820 },
      ],
    };
    this.state.customers.push(customer);
  }

  private joinCheckout(customer: CustomerData): void {
    // A shopping route can cross the payment lane. Wait for a gap before
    // joining it; queue collision checks only run on subsequent frames.
    if (orderedQueue(this.state).some((other) => distance(customer, other) < 26)) return;
    customer.state = 'MOVING_TO_CHECKOUT';
    customer.checkoutWaitElapsed = 0;
    customer.queueOrder = this.nextQueueOrder++;
    const queue = orderedQueue(this.state);
    const index = queue.findIndex((entry) => entry.id === customer.id);
    this.queueIndices.set(customer.id, index);
    const target = queuePosition(index);
    const approach = { x: target.x - 30, y: 610 };
    customer.path = [
      ...walkRoute(this.state, customer, approach),
      { x: approach.x, y: target.y },
      target,
    ];
    customer.waitTime = 0;
  }

  private finishShopping(customer: CustomerData): void {
    if (
      this.state.hotFood.purchased &&
      !customer.regularId &&
      itemCount(customer.basket) > 0 &&
      customer.id % 10 < (marketFeaturedProducts(this.state).length ? 6 : 2) &&
      this.hotFoodShoppers().length < 3
    ) {
      const dishes = HOT_FOOD_MENU.filter((dish) => this.state.hotFood.stock[dish] > 0);
      const dish = dishes[customer.id % dishes.length];
      if (dish) {
        customer.hotFoodAddOn = { dish, phase: 'planned' };
        customer.waitTime = 0;
        this.routeToShelf(customer);
        if (customer.path.length) return;
        delete customer.hotFoodAddOn;
        customer.state = 'WAITING_FOR_PRODUCT';
      }
    }
    if (
      !customer.regularId &&
      customer.id % 4 === 1 &&
      itemCount(customer.basket) > 0 &&
      this.state.comboDisplay.purchased &&
      breakfastComboStock(this.state) > 0 &&
      this.shoppersFor('bread', true).length < 3
    ) {
      customer.breakfastCombo = true;
      customer.breakfastAddOn = 'visiting';
      customer.targetProduct = 'bread';
      customer.targetQuantity = 1;
      customer.waitTime = 0;
      this.routeToShelf(customer);
    } else this.joinCheckout(customer);
  }

  private shop(customer: CustomerData, deltaMs: number): void {
    if (customer.hotFoodAddOn) {
      this.shopHotFood(customer, deltaMs);
      return;
    }
    const shoppers = this.shoppersFor(customer.targetProduct, customer.breakfastCombo);
    const target = this.shelfPosition(customer);
    if (distance(customer, target) > 1) {
      customer.path = [target];
      move(customer, deltaMs);
      return;
    }
    // Only the shopper at the front can take stock; the others advance behind it.
    if (shoppers[0]?.id !== customer.id) return;
    if (customer.breakfastCombo) {
      const visitingForAddOn = customer.breakfastAddOn === 'visiting';
      if (visitingForAddOn || !itemCount(customer.basket)) {
        // The shelved ingredients can sell to another shopper on the way to the display.
        if (breakfastComboStock(this.state) < 1) {
          if (visitingForAddOn) {
            this.joinCheckout(customer);
            if (isInQueue(customer)) {
              delete customer.breakfastCombo;
              delete customer.breakfastAddOn;
            }
          } else {
            delete customer.breakfastCombo;
            customer.waitTime = 0;
            this.routeToShelf(customer);
          }
          return;
        }
        customer.basket.egg += this.inventory.takeFromShelf('egg');
        customer.basket.bread += this.inventory.takeFromShelf('bread');
        if (visitingForAddOn) customer.breakfastAddOn = 'collected';
      }
      this.joinCheckout(customer);
      return;
    }
    const requested = remainingCustomerNeed(customer);
    if (!requested) {
      this.finishShopping(customer);
      return;
    }
    const taken = this.inventory.takeFromShelf(customer.targetProduct, requested);
    if (!taken) {
      const alternative = this.state.unlockedProducts.find(
        (id) =>
          id !== 'grilledCorn' &&
          id !== customer.targetProduct &&
          this.state.shelves[id] > 0 &&
          this.shoppersFor(id).length < 3,
      );
      if (customer.waitTime > 6000 && alternative) {
        const remaining = requested;
        customer.targetProduct = alternative;
        customer.targetQuantity = remaining;
        customer.waitTime = 0;
        this.routeToShelf(customer);
      } else if (customer.waitTime > 6000 && itemCount(customer.basket) > 0)
        this.finishShopping(customer);
      return;
    }
    customer.basket[customer.targetProduct] += taken;
    if (remainingCustomerNeed(customer) > 0) return;
    const second = this.state.unlockedProducts.find(
      (id) =>
        id !== 'grilledCorn' &&
        id !== customer.targetProduct &&
        !customer.basket[id] &&
        this.state.shelves[id] > 0 &&
        this.shoppersFor(id).length < 3,
    );
    if (
      customer.id % 3 === 0 &&
      itemCount(customer.basket) < (customer.basketCapacity ?? 2) &&
      second
    ) {
      customer.targetProduct = second;
      customer.targetQuantity = Math.min(
        2,
        (customer.basketCapacity ?? 2) - itemCount(customer.basket),
      );
      customer.waitTime = 0;
      this.routeToShelf(customer);
    } else this.finishShopping(customer);
  }

  private shopHotFood(customer: CustomerData, deltaMs: number): void {
    const addOn = customer.hotFoodAddOn!;
    if (addOn.phase === 'planned') {
      const target = this.shelfPosition(customer);
      if (distance(customer, target) > 1) {
        customer.path = walkRoute(this.state, customer, target);
        if (customer.path.length) {
          move(customer, deltaMs);
          return;
        }
      } else if (this.state.hotFood.stock[addOn.dish] > 0) {
        this.state.hotFood.stock[addOn.dish] -= 1;
        addOn.phase = 'collected';
      }
    }
    this.joinCheckout(customer);
    if (isInQueue(customer) && addOn.phase === 'planned') delete customer.hotFoodAddOn;
  }

  private yieldToEarlier(
    customer: CustomerData,
    index: number,
    queue: CustomerData[],
    deltaMs: number,
  ): boolean {
    const reservation = this.yielding.get(customer.id);
    const reservedEarlier =
      reservation && queue.slice(0, index).find((other) => other.id === reservation.earlierId);
    let reservationActive = Boolean(
      reservation &&
      reservedEarlier?.path[0] &&
      distance(reservation.anchor, reservedEarlier) < 70 &&
      distanceToApproach(reservation.anchor, reservedEarlier) < 30,
    );
    if (!reservationActive) this.yielding.delete(customer.id);
    const approaching = queue.slice(0, index).find((other) => {
      return (
        other.path.length &&
        distance(customer, other) < 60 &&
        distanceToApproach(customer, other) < 28
      );
    });
    const earlier =
      reservationActive &&
      reservedEarlier &&
      (!approaching || queue.indexOf(reservedEarlier) < queue.indexOf(approaching))
        ? reservedEarlier
        : approaching;
    // A reservation for a later shopper cannot take priority over the queue head.
    reservationActive = reservationActive && earlier?.id === reservedEarlier?.id;
    if (!reservationActive) this.yielding.delete(customer.id);
    if (!earlier) return false;
    const step = (GAME_CONFIG.customerSpeed * deltaMs) / 1000;
    const direction = index < 5 ? 1 : -1;
    // Reserve the passing space until the older shopper clears the original
    // crossing point; returning to the slot immediately would cause oscillation.
    if (reservationActive && distanceToApproach(customer, earlier) >= 28) return true;
    const candidates = [
      { x: direction, y: 0 },
      { x: customer.x - earlier.x, y: customer.y - earlier.y },
      { x: direction, y: 1 },
      { x: direction, y: -1 },
      { x: -direction, y: 0 },
      { x: 0, y: 1 },
      { x: 0, y: -1 },
    ];
    let best: Vec2 | undefined;
    // A counter can prevent a direct sideways step. Allow progress along its
    // edge, too, until there is room to clear the older shopper's route.
    let clearance = distanceToApproach(customer, earlier) + distance(customer, earlier) * 0.05;
    for (const vector of candidates) {
      const length = Math.hypot(vector.x, vector.y) || 1;
      const point = {
        x: customer.x + (vector.x / length) * step,
        y: customer.y + (vector.y / length) * step,
      };
      const candidateClearance =
        distanceToApproach(point, earlier) + distance(point, earlier) * 0.05;
      if (
        candidateClearance <= clearance ||
        !canStand(this.state, point) ||
        !clearWalk(this.state, customer, point) ||
        queue.some((other) => other.id !== customer.id && distance(point, other) < 26)
      )
        continue;
      best = point;
      clearance = candidateClearance;
    }
    if (!best) return false;
    if (!reservationActive)
      this.yielding.set(customer.id, {
        earlierId: earlier.id,
        anchor: { x: customer.x, y: customer.y },
      });
    customer.x = best.x;
    customer.y = best.y;
    // Keep the assigned slot as the destination, so the shopper returns after the earlier one passes.
    if (!customer.path.length) customer.path = [queuePosition(index)];
    customer.state = 'MOVING_TO_CHECKOUT';
    return true;
  }

  /** Find a physical route to the till or a reachable spot near it when carts block the way. */
  private routeAroundCrowd(customer: CustomerData, target: Vec2, queue: CustomerData[]): void {
    const obstacles = queue.filter((other) => other.id !== customer.id);
    const clear = (start: Vec2, end: Vec2): boolean =>
      obstacles.every((other) => distanceToSegment(other, start, end) >= 26) &&
      clearWalk(this.state, start, end);
    const nodes: Vec2[] = [{ x: customer.x, y: customer.y }];
    const exactDestination = clear(target, target) ? target : undefined;
    if (exactDestination) nodes.push(exactDestination);
    const right = GAME_CONFIG.areaBounds[this.state.upgrades.expansion];
    // Eight points on a 30-unit circle leave every connecting chord outside the
    // 26-unit collision radius. Intersecting circles discard their inner points.
    for (const obstacle of obstacles) {
      for (let direction = 0; direction < 8; direction += 1) {
        const angle = (direction * Math.PI) / 4;
        const point = {
          x: obstacle.x + Math.cos(angle) * 30,
          y: obstacle.y + Math.sin(angle) * 30,
        };
        if (
          point.x < GAME_CONFIG.bounds.left ||
          point.x > right ||
          point.y < GAME_CONFIG.bounds.top ||
          point.y > GAME_CONFIG.bounds.bottom ||
          !clear(point, point)
        )
          continue;
        nodes.push(point);
      }
    }
    const costs = nodes.map(() => Infinity);
    const previous = nodes.map(() => -1);
    const visited = new Set<number>();
    costs[0] = 0;
    let destination = -1;
    while (visited.size < nodes.length) {
      let next = -1;
      for (let index = 0; index < nodes.length; index += 1)
        if (
          !visited.has(index) &&
          Number.isFinite(costs[index]) &&
          (next < 0 || costs[index] < costs[next])
        )
          next = index;
      if (next < 0) break;
      const position = nodes[next];
      if (position === exactDestination) {
        destination = next;
        break;
      }
      if (destination < 0 && withinCheckoutReach(this.state, position)) {
        destination = next;
        if (!exactDestination) break;
      }
      visited.add(next);
      for (let index = 0; index < nodes.length; index += 1) {
        if (visited.has(index)) continue;
        const cost = costs[next] + distance(nodes[next], nodes[index]);
        if (cost >= costs[index] || !clear(nodes[next], nodes[index])) continue;
        costs[index] = cost;
        previous[index] = next;
      }
    }
    if (destination < 0) return;
    const route: Vec2[] = [];
    for (let index = destination; index !== 0; index = previous[index])
      route.unshift({ ...nodes[index] });
    customer.path = route;
  }

  update(deltaMs: number): void {
    const interval = customerArrivalInterval(this.state, GAME_CONFIG.customerSpawnInterval);
    this.spawnElapsed += deltaMs;
    if (this.spawnElapsed >= interval) {
      if (this.state.customers.length < GAME_CONFIG.customerMax && availableCartCount(this.state)) {
        this.spawnElapsed %= interval;
        this.spawn();
      } else this.spawnElapsed = interval;
    }
    const queue = orderedQueue(this.state);
    for (const customer of [
      ...queue,
      ...this.state.customers.filter((entry) => !isInQueue(entry)),
    ]) {
      customer.waitTime += deltaMs;
      const lane = extraCheckoutFor(customer.state);
      if (lane) {
        if (!this.state.upgrades[lane.upgrade]) {
          customer.state = 'MOVING_TO_CHECKOUT';
          customer.path = [];
          continue;
        }
        const destination = customer.path.at(-1);
        if (
          !atExtraCheckout(customer, lane) &&
          (customer.state !== lane.moving || !destination || !atExtraCheckout(destination, lane))
        ) {
          // A saved customer away from the till still needs a walking route.
          customer.path = routeToExtraCheckout(this.state, customer, lane);
          customer.state = customer.path.length ? lane.moving : 'MOVING_TO_CHECKOUT';
        }
        if (customer.state === lane.moving) {
          move(customer, deltaMs);
          if (!customer.path.length) customer.state = lane.queueing;
        }
        continue;
      }
      if (isInQueue(customer)) {
        const index = queue.findIndex((entry) => entry.id === customer.id);
        const target = queuePosition(index);
        const previous = this.queueIndices.get(customer.id);
        if (previous !== index) {
          // Append each vacated slot instead of rewriting the previous endpoint.
          // In particular, the left-to-right bend must survive several rapid sales.
          if (previous !== undefined && previous > index) {
            for (let slot = previous - 1; slot >= index; slot -= 1)
              customer.path.push(queuePosition(slot));
          } else customer.path = [target];
          this.queueIndices.set(customer.id, index);
          customer.state = 'MOVING_TO_CHECKOUT';
        }
        const readyAtCheckout =
          index === 0 &&
          (customer.state === 'QUEUEING' || customer.state === 'PAYING') &&
          withinCheckoutReach(this.state, customer);
        if (!customer.path.length && !readyAtCheckout && distance(customer, target) > 1)
          customer.path = [target];
        if (this.yieldToEarlier(customer, index, queue, deltaMs)) continue;
        // A yielding shopper may now be on the far side of a counter corner.
        // Rejoin the queue around the furniture, not diagonally through it.
        if (customer.path[0] && !clearWalk(this.state, customer, customer.path[0])) {
          const detour = walkRoute(this.state, customer, customer.path[0]);
          customer.path = detour.length
            ? [...detour, ...customer.path.slice(1)]
            : walkRoute(this.state, customer, target);
          if (!customer.path.length) continue;
        }
        const before = {
          x: customer.x,
          y: customer.y,
          path: customer.path.map((point) => ({ ...point })),
        };
        move(customer, deltaMs);
        const obstruction = queue.find(
          (other) =>
            other.id !== customer.id &&
            distance(customer, other) < 26 &&
            distance(customer, other) < distance(before, other),
        );
        if (obstruction) {
          customer.x = before.x;
          customer.y = before.y;
          customer.path = before.path;
          if (index === 0) {
            const blocked = (this.blockedElapsed.get(customer.id) ?? 0) + deltaMs;
            this.blockedElapsed.set(customer.id, blocked);
            if (blocked >= 250) {
              this.routeAroundCrowd(customer, target, queue);
              this.blockedElapsed.set(customer.id, 0);
            }
          }
          if (
            (obstruction.queueOrder ?? obstruction.id) < (customer.queueOrder ?? customer.id) &&
            customer.state === 'MOVING_TO_CHECKOUT'
          ) {
            // Yield a little at merging aisles, so crossing paths cannot deadlock.
            const separation = distance(customer, obstruction) || 1;
            const step = (GAME_CONFIG.customerSpeed * deltaMs) / 1000;
            const yieldPoint = {
              x: customer.x + ((customer.x - obstruction.x) / separation) * step,
              y: customer.y + ((customer.y - obstruction.y) / separation) * step,
            };
            if (
              canStand(this.state, yieldPoint) &&
              clearWalk(this.state, customer, yieldPoint) &&
              queue.every((other) => other.id === customer.id || distance(yieldPoint, other) >= 26)
            ) {
              customer.x = yieldPoint.x;
              customer.y = yieldPoint.y;
            }
          }
        } else this.blockedElapsed.delete(customer.id);
        if (!customer.path.length && customer.state !== 'PAYING') customer.state = 'QUEUEING';
        if (index === 0 && customer.state === 'QUEUEING')
          this.state.tutorialStep = Math.max(this.state.tutorialStep, 4);
        continue;
      }
      if (customer.state === 'WAITING_FOR_PRODUCT') {
        this.shop(customer, deltaMs);
        continue;
      }
      if (customer.state === 'MOVING_TO_SHELF' && !customer.path.length)
        this.routeToShelf(customer);
      move(customer, deltaMs);
      if (customer.path.length) continue;
      if (customer.state === 'ENTERING') this.routeToShelf(customer);
      else if (customer.state === 'MOVING_TO_SHELF') {
        customer.state = 'WAITING_FOR_PRODUCT';
        customer.waitTime = 0;
      } else if (customer.state === 'LEAVING') {
        this.state.customers.splice(this.state.customers.indexOf(customer), 1);
        this.queueIndices.delete(customer.id);
        this.yielding.delete(customer.id);
        this.blockedElapsed.delete(customer.id);
      }
    }
  }
}
