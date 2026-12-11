import { GAME_CONFIG } from '../data/gameConfig';
import { PRODUCTS, emptyItems, productById } from '../data/products';
import type { DriveThroughOrder, GameEvent, GameState, ItemCounts, ProductId } from '../types';
import { EconomySystem } from './EconomySystem';
import { distance } from './CustomerSystem';
import { InventorySystem, uncommittedItems } from './InventorySystem';
import { awardSaleXp } from './ProgressionSystem';
import { DriveRunnerSystem } from './DriveRunnerSystem';

const VEHICLE_COLORS = [0xe7775e, 0x5f9fc4, 0xe4b84d, 0x8c73ae, 0x62a276];

export const driveThroughRemaining = (order: DriveThroughOrder, id: ProductId): number =>
  Math.max(0, order.requested[id] - order.delivered[id]);

export const driveThroughComplete = (order: DriveThroughOrder): boolean =>
  PRODUCTS.every(({ id }) => driveThroughRemaining(order, id) === 0);

export const driveThroughTotal = (items: ItemCounts): number =>
  PRODUCTS.reduce((sum, { id }) => sum + items[id], 0);

export const driveThroughValue = (order: DriveThroughOrder): number =>
  PRODUCTS.reduce((sum, product) => sum + order.requested[product.id] * product.sellingPrice, 0);

function moveX(order: DriveThroughOrder, target: number, deltaMs: number): boolean {
  const step = (GAME_CONFIG.driveThroughVehicleSpeed * deltaMs) / 1000;
  if (Math.abs(order.x - target) <= step) {
    order.x = target;
    return true;
  }
  order.x += Math.sign(target - order.x) * step;
  return false;
}

/** A separate lane: players load and charge orders until its dedicated staff are hired. */
export class DriveThroughSystem {
  private nextId: number;
  private activeId: number | null = null;
  private readonly runner: DriveRunnerSystem;

  constructor(
    private readonly state: GameState,
    inventory: InventorySystem,
    private readonly economy: EconomySystem,
    private readonly emit: (event: GameEvent) => void = () => {},
  ) {
    this.runner = new DriveRunnerSystem(state, inventory, emit);
    this.nextId = Math.max(
      1,
      state.driveThroughServed + 1,
      ...state.driveThroughOrders.map((order) => order.id + 1),
    );
  }

  private spawn(): void {
    if (this.state.driveThroughOrders.length >= GAME_CONFIG.driveThroughMax) return;
    const choices = this.state.unlockedProducts.filter((id) => id !== 'grilledCorn');
    if (!choices.length) return;
    const id = this.nextId++;
    const requested = emptyItems();
    const units = 2 + (id % 3);
    const productCount = Math.min(3, choices.length, units);
    const firstProduct = (id - 1) % choices.length;
    for (let index = 0; index < units; index += 1) {
      // Rotate through the whole unlocked catalog, while limiting any one
      // order to three distinct items so its card stays readable.
      const product = choices[(firstProduct + (index % productCount)) % choices.length];
      requested[product] += 1;
    }
    this.state.driveThroughOrders.push({
      id,
      vehicle: id % 3 === 0 ? 'bike' : 'car',
      state: 'ARRIVING',
      x: GAME_CONFIG.driveThroughSpawnX,
      y: GAME_CONFIG.driveThroughVehicleSpot.y,
      color: VEHICLE_COLORS[(id - 1) % VEHICLE_COLORS.length],
      requested,
      delivered: emptyItems(),
    });
  }

  private transferOne(order: DriveThroughOrder): boolean {
    const manual =
      distance(this.state.player, GAME_CONFIG.driveThroughPlayerSpot) <=
      GAME_CONFIG.interactionRadius;
    const id = PRODUCTS.find(
      (product) =>
        driveThroughRemaining(order, product.id) > 0 &&
        ((manual && this.canLoadManually(order, product.id)) ||
          this.runner.canUnload(order, product.id)),
    )?.id;
    if (!id) return false;
    if (manual && this.canLoadManually(order, id)) this.state.inventory[id] -= 1;
    else if (!this.runner.takeAtWindow(order, id)) return false;
    order.delivered[id] += 1;
    const product = productById(id)!;
    this.emit({
      type: 'stock',
      text: `${product.name} delivered`,
      ...GAME_CONFIG.driveThroughWindow,
    });
    return true;
  }

  private canLoadManually(order: DriveThroughOrder, product: ProductId): boolean {
    return (
      uncommittedItems(this.state, product) > 0 &&
      driveThroughRemaining(order, product) > this.runner.carriedFor(order, product)
    );
  }

  private updateService(order: DriveThroughOrder, deltaMs: number): void {
    const amount = driveThroughValue(order);
    if (!this.economy.canDeposit('drive', amount)) {
      this.state.driveThroughCheckoutProgress = 0;
      this.state.driveThroughHandoffProgress = 0;
      if (order.state === 'PAYING') order.state = 'READY_TO_PAY';
      return;
    }
    if (order.state === 'WAITING_FOR_ITEMS') {
      if (driveThroughComplete(order)) {
        order.state = 'READY_TO_PAY';
        this.state.driveThroughHandoffProgress = 0;
        return;
      }
      const manual =
        distance(this.state.player, GAME_CONFIG.driveThroughPlayerSpot) <=
        GAME_CONFIG.interactionRadius;
      const canSupply = PRODUCTS.some(
        ({ id }) =>
          driveThroughRemaining(order, id) > 0 &&
          ((manual && this.canLoadManually(order, id)) || this.runner.canUnload(order, id)),
      );
      if (!canSupply) {
        this.state.driveThroughHandoffProgress = 0;
        return;
      }
      this.state.driveThroughHandoffProgress += deltaMs;
      if (
        this.state.driveThroughHandoffProgress <
        GAME_CONFIG.driveThroughHandoffTime /
          1.07 ** Math.max(0, this.state.upgrades.driveRunner - 1)
      )
        return;
      this.state.driveThroughHandoffProgress = 0;
      this.transferOne(order);
      if (driveThroughComplete(order)) order.state = 'READY_TO_PAY';
      return;
    }
    if (!['READY_TO_PAY', 'PAYING'].includes(order.state)) return;
    const canCharge =
      this.state.upgrades.driveCashier > 0 ||
      distance(this.state.player, GAME_CONFIG.driveThroughPlayerSpot) <=
        GAME_CONFIG.interactionRadius;
    if (!canCharge) {
      this.state.driveThroughCheckoutProgress = 0;
      order.state = 'READY_TO_PAY';
      return;
    }
    order.state = 'PAYING';
    this.state.driveThroughCheckoutProgress += deltaMs;
    if (
      this.state.driveThroughCheckoutProgress <
      GAME_CONFIG.driveThroughCheckoutTime /
        1.07 ** Math.max(0, this.state.upgrades.driveCashier - 1)
    )
      return;
    if (!this.economy.deposit('drive', amount)) return;
    this.state.driveThroughCheckoutProgress = 0;
    this.state.driveThroughServed += 1;
    this.state.totalServed += 1;
    const earnedXp = awardSaleXp(
      this.state,
      driveThroughTotal(order.requested),
      this.emit,
      order.requested,
    );
    order.state = 'LEAVING';
    this.emit({
      type: 'checkout',
      text: `$${amount} stacked · +${earnedXp} XP`,
      ...GAME_CONFIG.driveThroughWindow,
    });
    this.emit({ type: 'checkout', text: 'Drive-through served!', x: order.x, y: order.y });
  }

  update(deltaMs: number): void {
    if (this.state.upgrades.driveThrough < 1) {
      this.state.driveRunner.moving = false;
      this.state.driveThroughSpawnElapsed = 0;
      this.state.driveThroughHandoffProgress = 0;
      this.state.driveThroughCheckoutProgress = 0;
      return;
    }
    this.state.driveThroughSpawnElapsed += deltaMs;
    if (this.state.driveThroughSpawnElapsed >= GAME_CONFIG.driveThroughSpawnInterval) {
      this.state.driveThroughSpawnElapsed %= GAME_CONFIG.driveThroughSpawnInterval;
      this.spawn();
    }
    const waiting = this.state.driveThroughOrders.filter((order) => order.state !== 'LEAVING');
    const departureInLane = this.state.driveThroughOrders.some(
      (order) => order.state === 'LEAVING' && order.x > GAME_CONFIG.driveThroughVehicleSpot.x - 105,
    );
    waiting.forEach((order, index) => {
      // Let the departing vehicle clear the single lane before the next order advances.
      const target =
        GAME_CONFIG.driveThroughVehicleSpot.x + (index + (departureInLane ? 1 : 0)) * 105;
      if (moveX(order, target, deltaMs) && index === 0 && order.state === 'ARRIVING')
        order.state = 'WAITING_FOR_ITEMS';
    });
    const active = waiting[0];
    if ((active?.id ?? null) !== this.activeId) {
      this.activeId = active?.id ?? null;
      this.state.driveThroughHandoffProgress = 0;
      this.state.driveThroughCheckoutProgress = 0;
    }
    this.runner.update(
      deltaMs,
      active?.x === GAME_CONFIG.driveThroughVehicleSpot.x && active.state === 'WAITING_FOR_ITEMS'
        ? active
        : null,
    );
    if (active?.x === GAME_CONFIG.driveThroughVehicleSpot.x) this.updateService(active, deltaMs);
    for (const order of this.state.driveThroughOrders) {
      if (order.state === 'LEAVING') moveX(order, GAME_CONFIG.driveThroughExitX, deltaMs);
    }
    this.state.driveThroughOrders = this.state.driveThroughOrders.filter(
      (order) => order.state !== 'LEAVING' || order.x > GAME_CONFIG.driveThroughExitX,
    );
  }
}
