import {
  HOT_FOOD,
  HOT_FOOD_DISHES,
  HOT_FOOD_INGREDIENTS,
  HOT_FOOD_MENU,
  atHotFoodCounter,
  canPlateAtHotFood,
  hotFoodBasketCount,
  hotFoodCookMs,
  hotFoodDishUnlocked,
  hotFoodShelfPickup,
  hotFoodShelvedRoom,
  hotFoodStationAt,
  hotFoodUnlocked,
} from '../data/hotFood';
import { HOT_FOOD_SHELVES, KITCHEN_STATIONS } from '../data/kitchenLayout';
import { productById } from '../data/products';
import { shelfStandSpot } from '../data/standSpots';
import { upgradeAvailable, upgradeCost } from '../data/upgrades';
import type { GameEvent, GameState, HotFoodDish, ProductId, Vec2 } from '../types';
import type { EconomySystem } from './EconomySystem';
import type { InventorySystem } from './InventorySystem';
import { walkRoute } from './Navigation';

const CHEF_SPEED = 180;

export class HotFoodSystem {
  private readonly chefRoutes = new Map<HotFoodDish, { target: Vec2; steps: Vec2[] }>();

  constructor(
    private readonly state: GameState,
    private readonly economy: EconomySystem,
    private readonly inventory: InventorySystem,
    private readonly emit: (event: GameEvent) => void,
    private readonly onBuild: () => void,
  ) {}

  invalidateRoutes(): void {
    this.chefRoutes.clear();
  }

  buy(): boolean {
    if (
      this.state.hotFood.purchased ||
      !hotFoodUnlocked(this.state) ||
      !this.economy.spend(HOT_FOOD.cost)
    )
      return false;
    this.state.hotFood.purchased = true;
    this.state.upgrades.grillMachine = 1;
    this.onBuild();
    this.emit({
      type: 'upgrade',
      text: 'Hot food counter opened',
      ...HOT_FOOD.position,
      saveImmediately: true,
    });
    return true;
  }

  upgrade(): boolean {
    if (
      !this.state.hotFood.purchased ||
      this.state.upgrades.grillMachine >= 4 ||
      !upgradeAvailable(this.state, 'grillMachine') ||
      !this.economy.spend(upgradeCost(this.state, 'grillMachine'))
    )
      return false;
    this.state.upgrades.grillMachine += 1;
    this.changed('Kitchen skills improved');
    return true;
  }

  hireChef(dish: HotFoodDish): boolean {
    const chef = this.state.hotFood.chefs[dish];
    if (
      !atHotFoodCounter(this.state) ||
      chef.hired ||
      !hotFoodDishUnlocked(this.state, dish) ||
      !this.economy.spend(HOT_FOOD.chefCost)
    )
      return false;
    chef.hired = true;
    this.changed('Kitchen chef hired');
    return true;
  }

  setChefTarget(dish: HotFoodDish, target: 2 | 4): boolean {
    const chef = this.state.hotFood.chefs[dish];
    if (
      !atHotFoodCounter(this.state) ||
      !chef.hired ||
      chef.target === target ||
      (target !== 2 && target !== 4)
    )
      return false;
    chef.target = target;
    return true;
  }

  takeFromNearbyShelf(product: ProductId): number {
    const pickup = hotFoodShelfPickup(this.state, this.inventory.room);
    if (!pickup || pickup.product !== product) return 0;
    const moved = this.inventory.takeFromShelf(product, pickup.quantity);
    if (!moved) return 0;
    this.state.inventory[product] += moved;
    this.state.hotFood.carried[product] += moved;
    this.emit({
      type: 'stock',
      text: `+${moved} ${productById(product)!.name}`,
      ...pickup.shelf,
      handoff: { actor: 'player', product, action: 'take' },
      saveImmediately: true,
    });
    return moved;
  }

  private consumeFromBasket(product: ProductId, quantity: number): void {
    const carried = this.state.hotFood.carried;
    carried[product] = Math.max(0, carried[product] - quantity);
    this.state.inventory[product] -= quantity;
  }

  private changed(text: string, position: Vec2 = HOT_FOOD.position): void {
    this.emit({ type: 'stock', text, ...position, saveImmediately: true });
  }

  stageIngredients(dish: HotFoodDish): number {
    const hotFood = this.state.hotFood;
    if (hotFoodStationAt(this.state) !== dish || !hotFoodDishUnlocked(this.state, dish)) return 0;
    let moved = 0;
    for (const product of HOT_FOOD_DISHES[dish].ingredients) {
      const needed = HOT_FOOD.batchSize - hotFood.staged[product];
      const quantity = Math.min(needed, hotFoodBasketCount(this.state, product));
      this.consumeFromBasket(product, quantity);
      hotFood.staged[product] += quantity;
      moved += quantity;
      if (product === 'corn') {
        const fromPantry = Math.min(needed - quantity, hotFood.pantryCorn);
        hotFood.pantryCorn -= fromPantry;
        hotFood.staged.corn += fromPantry;
        moved += fromPantry;
      }
    }
    if (moved) this.changed('Ingredients set aside at the counter');
    return moved;
  }

  startCooking(dish: HotFoodDish): boolean {
    const hotFood = this.state.hotFood;
    const recipe = HOT_FOOD_DISHES[dish].ingredients;
    if (
      hotFoodStationAt(this.state) !== dish ||
      hotFood.manualJob ||
      hotFood.ready[dish] ||
      !hotFoodDishUnlocked(this.state, dish) ||
      !recipe.every((id) => hotFood.staged[id] === HOT_FOOD.batchSize)
    )
      return false;
    for (const product of recipe) hotFood.staged[product] = 0;
    hotFood.manualJob = {
      dish,
      quantity: HOT_FOOD.batchSize,
      remainingMs: hotFoodCookMs(this.state, dish),
    };
    this.changed('Kitchen batch started');
    return true;
  }

  update(deltaMs: number): void {
    const hotFood = this.state.hotFood;
    if (!hotFood.purchased) return;
    hotFood.reserveCorn += this.state.returnedStock.grilledCorn;
    this.state.returnedStock.grilledCorn = 0;
    const manual = hotFood.manualJob;
    if (manual) {
      manual.remainingMs = Math.max(0, manual.remainingMs - deltaMs);
      if (!manual.remainingMs) {
        hotFood.ready[manual.dish] += manual.quantity;
        hotFood.manualJob = null;
        this.changed('Kitchen batch ready');
      }
    }
    for (const dish of HOT_FOOD_MENU) this.updateChef(dish, deltaMs);
  }

  private updateChef(dish: HotFoodDish, deltaMs: number): void {
    const hotFood = this.state.hotFood;
    const chef = hotFood.chefs[dish];
    if (!chef.hired) return;
    if (chef.job) {
      chef.job.remainingMs = Math.max(0, chef.job.remainingMs - deltaMs);
      if (!chef.job.remainingMs) {
        chef.portions = chef.job.quantity;
        chef.job = null;
        chef.phase = 'stocking';
      }
      return;
    }

    const needed = Math.min(
      Math.max(0, chef.target - hotFood.stock[dish]),
      hotFoodShelvedRoom(this.state, dish),
    );
    if (chef.phase === 'stocking') {
      const shelf = HOT_FOOD_SHELVES[dish];
      if (!this.walkChef(dish, shelf.stockSpot, deltaMs)) return;
      const moved = Math.min(chef.portions, needed);
      hotFood.stock[dish] += moved;
      chef.portions -= moved;
      chef.phase = 'returning';
      if (moved) this.changed('Kitchen portions stocked', shelf.position);
      return;
    }

    if (chef.phase === 'returning') {
      if (this.walkChef(dish, KITCHEN_STATIONS[dish].chefSpot, deltaMs)) chef.phase = 'idle';
      return;
    }

    if (!needed) {
      if (chef.phase === 'collecting') chef.phase = 'returning';
      return;
    }
    if (chef.phase === 'idle' && dish === 'grilledCorn' && !chef.portions && hotFood.reserveCorn) {
      chef.portions = Math.min(hotFood.reserveCorn, needed, 2);
      hotFood.reserveCorn -= chef.portions;
    }
    if (chef.portions) {
      chef.phase = 'stocking';
      return;
    }
    if (!hotFoodDishUnlocked(this.state, dish)) {
      if (chef.phase === 'collecting') chef.phase = 'returning';
      return;
    }

    const recipe = HOT_FOOD_DISHES[dish].ingredients;
    if (dish === 'grilledCorn' && chef.phase === 'idle') {
      const fromPantry = Math.min(
        Math.max(0, Math.min(needed, 2) - chef.ingredients.corn),
        hotFood.pantryCorn,
      );
      hotFood.pantryCorn -= fromPantry;
      chef.ingredients.corn += fromPantry;
    }
    const batchSize = Math.min(2, needed);
    const quantity = Math.min(
      batchSize,
      ...recipe.map((id) => chef.ingredients[id] + this.state.shelves[id]),
    );
    // Keep an ingredient gathered on its own trip even when the other shelf is empty.
    const pickupTarget = quantity || batchSize;
    const missing = recipe.find(
      (id) => chef.ingredients[id] < pickupTarget && this.state.shelves[id] > 0,
    );
    if (missing) {
      chef.phase = 'collecting';
      const pickup = shelfStandSpot(productById(missing)!, 65);
      if (this.walkChef(dish, pickup, deltaMs)) {
        chef.ingredients[missing] += this.inventory.takeFromShelf(
          missing,
          pickupTarget - chef.ingredients[missing],
        );
        if (recipe.every((id) => chef.ingredients[id] >= pickupTarget)) chef.phase = 'returning';
      }
      return;
    }
    if (chef.phase === 'collecting') {
      chef.phase = 'returning';
      return;
    }
    if (!quantity) return;
    for (const id of recipe) chef.ingredients[id] -= quantity;
    chef.job = { dish, quantity, remainingMs: hotFoodCookMs(this.state, dish) };
  }

  private walkChef(dish: HotFoodDish, target: Vec2, deltaMs: number): boolean {
    const position = this.state.hotFood.chefs[dish].position;
    if (position.x === target.x && position.y === target.y) return true;
    let route = this.chefRoutes.get(dish);
    if (route?.target.x !== target.x || route.target.y !== target.y) {
      route = { target, steps: walkRoute(this.state, position, target, 'manager') };
      this.chefRoutes.set(dish, route);
    }
    let distanceLeft = (CHEF_SPEED * deltaMs) / 1000;
    while (distanceLeft > 0 && route.steps.length) {
      const step = route.steps[0];
      const dx = step.x - position.x;
      const dy = step.y - position.y;
      const distance = Math.hypot(dx, dy);
      if (distance <= distanceLeft) {
        position.x = step.x;
        position.y = step.y;
        route.steps.shift();
        distanceLeft -= distance;
      } else {
        position.x += (dx * distanceLeft) / distance;
        position.y += (dy * distanceLeft) / distance;
        return false;
      }
    }
    if (!route.steps.length) this.chefRoutes.delete(dish);
    return position.x === target.x && position.y === target.y;
  }

  pickUpDish(dish: HotFoodDish): number {
    const hotFood = this.state.hotFood;
    if (hotFood.playerTray || hotFoodStationAt(this.state) !== dish) return 0;
    const fromReady = Math.min(HOT_FOOD.batchSize, hotFood.ready[dish]);
    const fromReserve =
      dish === 'grilledCorn' ? Math.min(HOT_FOOD.batchSize - fromReady, hotFood.reserveCorn) : 0;
    const quantity = fromReady + fromReserve;
    if (!quantity) return 0;
    hotFood.ready[dish] -= fromReady;
    hotFood.reserveCorn -= fromReserve;
    hotFood.playerTray = { dish, quantity };
    this.changed('Kitchen portions picked up', KITCHEN_STATIONS[dish].center);
    return quantity;
  }

  stockDish(dish: HotFoodDish): number {
    if (!canPlateAtHotFood(this.state, dish)) return 0;
    const hotFood = this.state.hotFood;
    const tray = hotFood.playerTray;
    if (tray?.dish !== dish) return 0;
    const moved = Math.min(tray.quantity, hotFoodShelvedRoom(this.state, dish));
    if (!moved) return 0;
    tray.quantity -= moved;
    hotFood.stock[dish] += moved;
    if (!tray.quantity) hotFood.playerTray = null;
    this.changed('Kitchen portions stocked', HOT_FOOD_SHELVES[dish].position);
    return moved;
  }

  releaseIngredients(): number {
    if (!atHotFoodCounter(this.state)) return 0;
    const { carried, staged } = this.state.hotFood;
    let room = this.inventory.room;
    let moved = 0;
    for (const product of HOT_FOOD_INGREDIENTS) {
      moved += carried[product];
      carried[product] = 0;
      const reclaimed = Math.min(room, staged[product]);
      this.state.inventory[product] += reclaimed;
      staged[product] -= reclaimed;
      room -= reclaimed;
      moved += reclaimed;
    }
    if (moved) this.changed('Ingredients returned to your basket');
    return moved;
  }
}
