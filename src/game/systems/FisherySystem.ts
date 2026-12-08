import {
  FISH_BANK,
  FISH_BATCH_SIZE,
  FISH_FRY_COST,
  FISH_GROW_MS,
  FISH_WHOLESALE_PRICE,
  atFishBank,
  fisheryUnlocked,
} from '../data/fishery';
import type { GameState, Vec2 } from '../types';
import { EconomySystem } from './EconomySystem';
import { refreshFarmTotals } from './FarmingSystem';
import { InventorySystem } from './InventorySystem';

export class FisherySystem {
  constructor(
    private readonly state: GameState,
    private readonly economy: EconomySystem,
    private readonly inventory: InventorySystem,
  ) {}

  canBuyFry(): boolean {
    const { fishery, farms } = this.state;
    return (
      fisheryUnlocked(this.state) &&
      fishery.remainingMs === 0 &&
      farms.fish.plots[0].ready === 0 &&
      this.economy.canAfford(FISH_FRY_COST)
    );
  }

  private plantBatch(): boolean {
    if (!this.canBuyFry() || !this.economy.spend(FISH_FRY_COST)) return false;
    this.state.fishery.remainingMs = FISH_GROW_MS;
    return true;
  }

  buyFry(): boolean {
    return atFishBank(this.state) && this.plantBatch();
  }

  buyFryForWorker(worker: Vec2): boolean {
    return Math.hypot(worker.x - FISH_BANK.x, worker.y - FISH_BANK.y) <= 2 && this.plantBatch();
  }

  buyFish(quantity: number): boolean {
    if (
      (quantity !== 1 && quantity !== 3) ||
      !atFishBank(this.state) ||
      quantity > this.inventory.room ||
      !this.economy.spend(FISH_WHOLESALE_PRICE * quantity)
    )
      return false;
    this.state.inventory.fish += quantity;
    return true;
  }

  update(deltaMs: number): void {
    const { fishery, farms } = this.state;
    if (
      fishery.remainingMs <= 0 ||
      !Number.isFinite(deltaMs) ||
      deltaMs <= 0 ||
      !fisheryUnlocked(this.state)
    )
      return;

    fishery.remainingMs = Math.max(0, fishery.remainingMs - deltaMs);
    if (!fishery.remainingMs) {
      farms.fish.plots[0].ready = FISH_BATCH_SIZE;
      refreshFarmTotals(this.state, 'fish');
    }
  }
}
