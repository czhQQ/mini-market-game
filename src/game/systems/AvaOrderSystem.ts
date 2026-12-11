import {
  AVA_DISPLAY_COST,
  AVA_FIRST_ORDER_WAIT,
  AVA_HANDOFF,
  AVA_NEXT_ORDER_WAIT,
  AVA_ORDERS,
  avaAtHandoff,
  avaBasketCount,
  avaOrderAvailable,
  avaOrderById,
  avaOrderReady,
  avaRecoverableCount,
  avaShelfPickup,
} from '../data/avaOrders';
import { emptyItems, productById } from '../data/products';
import type { GameEvent, GameState, ProductId } from '../types';
import type { EconomySystem } from './EconomySystem';
import type { InventorySystem } from './InventorySystem';

const stopToUnloadMs = 300;
const randomWait = ([minimum, maximum]: readonly [number, number]): number =>
  minimum + Math.floor(Math.random() * (maximum - minimum + 1));

export class AvaOrderSystem {
  private stillMs = 0;

  constructor(
    private readonly state: GameState,
    private readonly economy: EconomySystem,
    private readonly inventory: InventorySystem,
    private readonly emit: (event: GameEvent) => void,
  ) {}

  takeFromNearbyShelf(product: ProductId): number {
    const active = this.state.career.avaOrders.active;
    const pickup = avaShelfPickup(this.state, this.inventory.room);
    if (!active || !pickup || pickup.product !== product) return 0;

    const moved = this.inventory.takeFromShelf(product, pickup.quantity);
    if (!moved) return 0;
    active.carried ??= emptyItems();
    active.carried[product] += moved;
    this.state.inventory[product] += moved;
    this.emit({
      type: 'stock',
      text: `+${moved} ${productById(product)!.name}`,
      ...pickup.shelf,
      handoff: { actor: 'player', product, action: 'take' },
      saveImmediately: true,
    });
    return moved;
  }

  private updateRefresh(deltaMs: number): number | null {
    const progress = this.state.career.avaOrders;
    if (avaRecoverableCount(this.state) > 0) return null;
    const eligible = AVA_ORDERS.filter((order) => avaOrderAvailable(this.state, order));
    if (!eligible.length) return null;
    progress.refreshRemainingMs ??= randomWait(
      progress.lastResult ? AVA_NEXT_ORDER_WAIT : AVA_FIRST_ORDER_WAIT,
    );
    if (progress.refreshRemainingMs > deltaMs) {
      progress.refreshRemainingMs -= deltaMs;
      return null;
    }
    const leftoverMs = deltaMs - progress.refreshRemainingMs;
    const otherOrders = eligible.filter((order) => order.id !== progress.lastResult?.id);
    const choices = otherOrders.length ? otherOrders : eligible;
    const order = choices[Math.floor(Math.random() * choices.length)];
    progress.active = { id: order.id, reserved: emptyItems(), remainingMs: order.durationMs };
    progress.refreshRemainingMs = null;
    progress.lastResult = null;
    this.stillMs = 0;
    this.emit({
      type: 'notice',
      text: 'New roadside order',
      ...AVA_HANDOFF,
      saveImmediately: true,
    });
    return leftoverMs;
  }

  update(deltaMs: number, stationary: boolean): void {
    const progress = this.state.career.avaOrders;
    if (!progress.active) {
      const leftoverMs = this.updateRefresh(deltaMs);
      if (leftoverMs === null || leftoverMs === 0) return;
      deltaMs = leftoverMs;
    }
    const active = progress.active;
    if (!active) return;
    const order = avaOrderById(active.id);
    if (!order) return;
    const stoppedAtTable = stationary && avaAtHandoff(this.state);
    const untilUnload = stoppedAtTable ? stopToUnloadMs - this.stillMs : Infinity;
    this.stillMs = stoppedAtTable ? Math.min(stopToUnloadMs, this.stillMs + deltaMs) : 0;

    // Compare the two events within this simulation step. Reaching the stop at the exact deadline is late.
    if (untilUnload <= deltaMs && untilUnload < active.remainingMs) {
      let unloaded = 0;
      for (const { product, quantity } of order.lines) {
        const needed = Math.max(0, quantity - active.reserved[product]);
        const moved = Math.min(needed, avaBasketCount(this.state, product));
        this.state.inventory[product] -= moved;
        if (active.carried) active.carried[product] = Math.max(0, active.carried[product] - moved);
        active.reserved[product] += moved;
        unloaded += moved;
      }
      if (avaOrderReady(this.state) && this.economy.earn(order.payout)) {
        if (!progress.completed.includes(order.id)) progress.completed.push(order.id);
        progress.active = null;
        progress.refreshRemainingMs = randomWait(AVA_NEXT_ORDER_WAIT);
        progress.lastResult = { id: order.id, status: 'delivered', recoverable: emptyItems() };
        this.emit({
          type: 'money',
          text: "Ava's order delivered.",
          ...AVA_HANDOFF,
          saveImmediately: true,
        });
        return;
      }
      if (unloaded)
        this.emit({
          type: 'stock',
          text: 'Goods unloaded at the roadside.',
          ...AVA_HANDOFF,
          saveImmediately: true,
        });
    }

    active.remainingMs = Math.max(0, active.remainingMs - deltaMs);
    if (active.remainingMs === 0) {
      progress.active = null;
      progress.refreshRemainingMs = randomWait(AVA_NEXT_ORDER_WAIT);
      progress.lastResult = { id: order.id, status: 'expired', recoverable: active.reserved };
      this.emit({
        type: 'notice',
        text: "Ava's order expired.",
        ...AVA_HANDOFF,
        saveImmediately: true,
      });
    }
  }

  reclaim(): number {
    const result = this.state.career.avaOrders.lastResult;
    if (result?.status !== 'expired' || !avaAtHandoff(this.state)) return 0;
    const order = avaOrderById(result.id);
    if (!order) return 0;
    let room = this.inventory.room;
    let reclaimed = 0;
    for (const { product } of order.lines) {
      if (!this.state.unlockedProducts.includes(product)) continue;
      const moved = Math.min(room, result.recoverable[product]);
      result.recoverable[product] -= moved;
      this.state.inventory[product] += moved;
      reclaimed += moved;
      room -= moved;
    }
    return reclaimed;
  }

  buyDisplay(): boolean {
    const progress = this.state.career.avaOrders;
    if (
      progress.displayPurchased ||
      !progress.completed.length ||
      !this.economy.spend(AVA_DISPLAY_COST)
    )
      return false;
    progress.displayPurchased = true;
    return true;
  }
}
