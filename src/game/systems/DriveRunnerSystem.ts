import { GAME_CONFIG } from '../data/gameConfig';
import { PRODUCTS, productById } from '../data/products';
import { shelfStandSpot } from '../data/standSpots';
import type { DriveThroughOrder, GameEvent, GameState, ProductId, Vec2 } from '../types';
import { canStand, clearWalk, repairWalk, walkRoute } from './Navigation';
import { itemCount, type InventorySystem } from './InventorySystem';

type RunnerJob =
  | { kind: 'collect' | 'return-stock'; product: ProductId; target: Vec2 }
  | { kind: 'window'; target: Vec2 };

const home = GAME_CONFIG.driveThroughRunnerSpot;
const distance = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y);

/** The dedicated runner withdraws real shelf stock and carries it to the lane. */
export class DriveRunnerSystem {
  private job: RunnerJob | null = null;
  private path: Vec2[] = [];

  constructor(
    private readonly state: GameState,
    private readonly inventory: InventorySystem,
    private readonly emit: (event: GameEvent) => void,
  ) {}

  carriedFor(order: DriveThroughOrder, product: ProductId): number {
    const runner = this.state.driveRunner;
    return runner.orderId === order.id ? runner.basket[product] : 0;
  }

  takeAtWindow(order: DriveThroughOrder, product: ProductId): boolean {
    if (!this.canUnload(order, product)) return false;
    const runner = this.state.driveRunner;
    runner.basket[product]--;
    if (!itemCount(runner.basket)) runner.orderId = null;
    return true;
  }

  canUnload(order: DriveThroughOrder, product: ProductId): boolean {
    return (
      this.state.upgrades.driveRunner > 0 &&
      this.carriedFor(order, product) > 0 &&
      distance(this.state.driveRunner, home) <= 2
    );
  }

  update(deltaMs: number, order: DriveThroughOrder | null): void {
    const runner = this.state.driveRunner;
    runner.moving = false;
    if (!this.state.upgrades.driveRunner) return;

    const hasCargo = itemCount(runner.basket) > 0;
    const belongsToOrder = order !== null && runner.orderId === order.id;
    if (
      (this.job?.kind === 'collect' && !belongsToOrder) ||
      (this.job?.kind === 'window' && hasCargo && !belongsToOrder)
    )
      this.clearJob();
    if (!hasCargo && !order) runner.orderId = null;
    // A save or a newly purchased fixture can place an actor on the wrong side of a new solid.
    if (!canStand(this.state, runner)) {
      const relocated = { ...runner, path: [] };
      repairWalk(this.state, relocated);
      runner.x = relocated.x;
      runner.y = relocated.y;
      this.clearJob();
    } else if (this.path.length && !clearWalk(this.state, runner, this.path[0])) this.clearJob();

    if (!this.job) {
      if (hasCargo && !belongsToOrder) this.seekShelf('return-stock');
      else if (hasCargo && distance(runner, home) <= 2) return;
      else if (!order || !this.seekShelf('collect', order)) this.goToWindow();
    }

    const job = this.job;
    if (!job) return;
    let remaining = (GAME_CONFIG.driveThroughRunnerSpeed * deltaMs) / 1000;
    while (this.path.length && remaining > 0) {
      const point = this.path[0];
      const length = distance(runner, point);
      if (length > 0) runner.moving = true;
      if (length <= remaining) {
        runner.x = point.x;
        runner.y = point.y;
        this.path.shift();
        remaining -= length;
      } else {
        runner.x += ((point.x - runner.x) * remaining) / length;
        runner.y += ((point.y - runner.y) * remaining) / length;
        remaining = 0;
      }
    }
    if (this.path.length) return;
    this.clearJob();
    if (job.kind === 'collect' && order) this.collect(order, job.product);
    else if (job.kind === 'return-stock') this.returnStock(job.product);
  }

  private clearJob(): void {
    this.job = null;
    this.path = [];
  }

  private goToWindow(): void {
    const runner = this.state.driveRunner;
    if (distance(runner, home) <= 2) return;
    this.assign({ kind: 'window', target: home });
  }

  private seekShelf(kind: 'collect' | 'return-stock', order?: DriveThroughOrder): boolean {
    const runner = this.state.driveRunner;
    const choices = PRODUCTS.filter(({ id }) =>
      kind === 'return-stock'
        ? runner.basket[id] > 0
        : !!order &&
          this.state.shelves[id] > 0 &&
          order.requested[id] > order.delivered[id] + this.carriedFor(order, id),
    )
      .map((product) => ({ product: product.id, target: shelfStandSpot(product) }))
      .sort((a, b) => distance(runner, a.target) - distance(runner, b.target));
    for (const { product, target } of choices) {
      if (!this.assign({ kind, product, target })) continue;
      if (order) runner.orderId = order.id;
      return true;
    }
    return false;
  }

  private assign(job: RunnerJob): boolean {
    const runner = this.state.driveRunner;
    const path = walkRoute(this.state, runner, job.target);
    if (!path.length) return false;
    this.job = job;
    this.path = path;
    return true;
  }

  private collect(order: DriveThroughOrder, product: ProductId): void {
    const runner = this.state.driveRunner;
    const need = order.requested[product] - order.delivered[product] - runner.basket[product];
    const moved = this.inventory.takeFromShelf(product, need);
    runner.basket[product] += moved;
    if (moved) {
      const shelf = productById(product)!.shelf;
      this.emit({ type: 'stock', text: '−' + moved, ...shelf, saveImmediately: true });
    }
  }

  private returnStock(product: ProductId): void {
    const runner = this.state.driveRunner;
    this.inventory.stockFrom(product, runner.basket, runner.basket[product]);
    // A refilled shelf can leave no room. Use the existing deferred stock return pool.
    const excess = Math.min(
      runner.basket[product],
      Number.MAX_SAFE_INTEGER - this.state.returnedStock[product],
    );
    this.state.returnedStock[product] += excess;
    runner.basket[product] -= excess;
    if (!itemCount(runner.basket)) runner.orderId = null;
  }
}
