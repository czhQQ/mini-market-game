import {
  HOT_FOOD,
  HOT_FOOD_INGREDIENTS,
  HOT_FOOD_TOAST_INGREDIENTS,
  atHotFoodCounter,
  hotFoodBasketCount,
  hotFoodShelfPickup,
  hotFoodShelvedRoom,
  hotFoodUnlocked,
} from '../data/hotFood';
import { productById } from '../data/products';
import type { GameEvent, GameState, ProductId } from '../types';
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
    this.onBuild();
    this.emit({
      type: 'upgrade',
      text: 'Hot food counter opened',
      ...HOT_FOOD.position,
      saveImmediately: true,
    });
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

  stockCorn(): number {
    if (!atHotFoodCounter(this.state)) return 0;
    const moved = Math.min(
      HOT_FOOD.batchSize,
      hotFoodShelvedRoom(this.state, 'grilledCorn'),
      hotFoodBasketCount(this.state, 'grilledCorn'),
    );
    if (!moved) return 0;
    this.consumeFromBasket('grilledCorn', moved);
    this.state.hotFood.stock.grilledCorn += moved;
    this.changed('Grilled corn plated');
    return moved;
  }

  stageToastIngredients(): number {
    const hotFood = this.state.hotFood;
    if (!atHotFoodCounter(this.state) || hotFood.toastRemainingMs || hotFood.toastReady) return 0;
    let moved = 0;
    for (const product of HOT_FOOD_TOAST_INGREDIENTS) {
      const quantity = Math.min(
        HOT_FOOD.batchSize - hotFood.staged[product],
        hotFoodBasketCount(this.state, product),
      );
      this.consumeFromBasket(product, quantity);
      hotFood.staged[product] += quantity;
      moved += quantity;
    }
    if (moved) this.changed('Ingredients set aside at the counter');
    return moved;
  }

  startToast(): boolean {
    const hotFood = this.state.hotFood;
    if (
      !atHotFoodCounter(this.state) ||
      hotFood.toastRemainingMs ||
      hotFood.toastReady ||
      !HOT_FOOD_TOAST_INGREDIENTS.every((id) => hotFood.staged[id] === HOT_FOOD.batchSize)
    )
      return false;
    for (const product of HOT_FOOD_TOAST_INGREDIENTS) hotFood.staged[product] = 0;
    hotFood.toastRemainingMs = HOT_FOOD.toastCookMs;
    this.changed('Toast is cooking');
    return true;
  }

  update(deltaMs: number): void {
    const hotFood = this.state.hotFood;
    if (!hotFood.purchased || !hotFood.toastRemainingMs) return;
    hotFood.toastRemainingMs = Math.max(0, hotFood.toastRemainingMs - deltaMs);
    if (!hotFood.toastRemainingMs) {
      hotFood.toastReady = HOT_FOOD.batchSize;
      this.changed('Toast is ready to stock');
    }
  }

  stockToast(): number {
    if (!atHotFoodCounter(this.state)) return 0;
    const hotFood = this.state.hotFood;
    const moved = Math.min(hotFood.toastReady, hotFoodShelvedRoom(this.state, 'tomatoCheeseToast'));
    if (!moved) return 0;
    hotFood.toastReady -= moved;
    hotFood.stock.tomatoCheeseToast += moved;
    this.changed('Toast stocked in the warmer');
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
