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
import { productById } from '../data/products';
import { upgradeAvailable, upgradeCost } from '../data/upgrades';
import type { GameEvent, GameState, HotFoodDish, ProductId } from '../types';
import type { EconomySystem } from './EconomySystem';
import type { InventorySystem } from './InventorySystem';

export class HotFoodSystem {
  constructor(
    private readonly state: GameState,
    private readonly economy: EconomySystem,
    private readonly inventory: InventorySystem,
    private readonly emit: (event: GameEvent) => void,
    private readonly onBuild: () => void,
  ) {}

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

  private changed(text: string): void {
    this.emit({ type: 'stock', text, ...HOT_FOOD.position, saveImmediately: true });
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
    if (hotFood.reserveCorn) {
      const moved = Math.min(hotFood.reserveCorn, hotFoodShelvedRoom(this.state, 'grilledCorn'));
      hotFood.stock.grilledCorn += moved;
      hotFood.reserveCorn -= moved;
    }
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
    const { stock } = hotFood;
    const chef = hotFood.chefs[dish];
    if (!chef.hired) return;
    const needed = Math.max(0, chef.target - stock[dish]);
    if (chef.job) {
      const job = chef.job;
      job.remainingMs = Math.max(0, job.remainingMs - deltaMs);
      if (job.remainingMs || !needed) return;
      const moved = Math.min(job.quantity, hotFoodShelvedRoom(this.state, dish), needed);
      stock[dish] += moved;
      job.quantity -= moved;
      if (!job.quantity) chef.job = null;
      return;
    }

    if (!needed || !hotFoodDishUnlocked(this.state, dish)) return;
    const recipe = HOT_FOOD_DISHES[dish].ingredients;
    const quantity = Math.min(
      2,
      needed,
      hotFoodShelvedRoom(this.state, dish),
      ...recipe.map((id) => this.state.shelves[id] + (id === 'corn' ? hotFood.pantryCorn : 0)),
    );
    if (quantity <= 0) return;
    for (const id of recipe) {
      const fromPantry = id === 'corn' ? Math.min(quantity, hotFood.pantryCorn) : 0;
      hotFood.pantryCorn -= fromPantry;
      this.inventory.takeFromShelf(id, quantity - fromPantry);
    }
    chef.job = { dish, quantity, remainingMs: hotFoodCookMs(this.state, dish) };
  }

  stockDish(dish: HotFoodDish): number {
    if (!canPlateAtHotFood(this.state, dish)) return 0;
    const hotFood = this.state.hotFood;
    const moved = Math.min(hotFood.ready[dish], hotFoodShelvedRoom(this.state, dish));
    if (!moved) return 0;
    hotFood.ready[dish] -= moved;
    hotFood.stock[dish] += moved;
    this.changed('Kitchen portions stocked');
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
