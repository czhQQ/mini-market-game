import { OfficeSystem } from './OfficeSystem';
import { AVA_DISPLAY, avaHandoffUnlocked } from '../data/avaOrders';
import { BREAKFAST_COMBO, breakfastComboStandSpot, canBuyComboDisplay } from '../data/comboDisplay';
import { sprintDuration } from '../data/movement';
import { GAME_CONFIG } from '../data/gameConfig';
import { FISH_BANK, FISH_TANK, fisheryUnlocked } from '../data/fishery';
import { HOT_FOOD, HOT_FOOD_MENU } from '../data/hotFood';
import { northernWalkBound } from '../data/kitchenLayout';
import { PRODUCTS, plotCount, plotPosition, productById } from '../data/products';
import { MACHINES } from '../data/machines';
import type { GameEvent, GameState, UpgradeId, Vec2, PlayerInput } from '../types';
import { CheckoutSystem } from './CheckoutSystem';
import { CustomerSystem, distance } from './CustomerSystem';
import { EconomySystem } from './EconomySystem';
import { FarmingSystem } from './FarmingSystem';
import { FisherySystem } from './FisherySystem';
import { InventorySystem, uncommittedItems } from './InventorySystem';
import { createInitialState } from './SaveSystem';
import { UpgradeSystem, applyUpgradeEffects } from './UpgradeSystem';
import { MachineSystem } from './MachineSystem';
import { WorkerSystem } from './WorkerSystem';
import { ProgressionSystem } from './ProgressionSystem';
import { DriveThroughSystem } from './DriveThroughSystem';
import { CashCollectionSystem } from './CashCollectionSystem';
import { SecuritySystem } from './SecuritySystem';
import { RushHourSystem } from './RushHourSystem';
import { PatienceSystem } from './PatienceSystem';
import { CareerSystem } from './CareerSystem';
import { AvaOrderSystem } from './AvaOrderSystem';
import { HotFoodSystem } from './HotFoodSystem';
import { MarketRhythmSystem } from './MarketRhythmSystem';
import { canStand, clearMovement, repairWalk, secureVaultVisitors } from './Navigation';

const HARVEST_REACH = 55;
const HARVEST_STOP_MS = 200;

/** The renderer owns no game rules. This headless simulation runs in browser and tests. */
export class GameEngine {
  readonly economy: EconomySystem;
  readonly inventory: InventorySystem;
  readonly farming: FarmingSystem;
  readonly fishery: FisherySystem;
  readonly customers: CustomerSystem;
  readonly checkout: CheckoutSystem;
  readonly upgrades: UpgradeSystem;
  readonly machines: MachineSystem;
  readonly workers: WorkerSystem;
  readonly progression: ProgressionSystem;
  readonly office: OfficeSystem;
  readonly driveThrough: DriveThroughSystem;
  readonly cashCollection: CashCollectionSystem;
  readonly security: SecuritySystem;
  readonly rush: RushHourSystem;
  readonly marketRhythm: MarketRhythmSystem;
  readonly patience: PatienceSystem;
  readonly career: CareerSystem;
  readonly avaOrders: AvaOrderSystem;
  readonly hotFood: HotFoodSystem;
  /** Menus keep commerce running, but cannot cost the player a thief encounter. */
  securityProtected = false;
  private events: GameEvent[] = [];
  private harvestElapsed: number = GAME_CONFIG.harvestInterval;
  private stockElapsed: number = GAME_CONFIG.stockInterval;
  private machineElapsed: number = GAME_CONFIG.harvestInterval;
  private lastBlockedZone: string | null = null;
  private nextBlockedNotice = 0;
  private harvestStillMs = 0;
  private fishCaughtThisStop: number | null = null;
  private trashElapsed = 0;
  private trashUsedThisVisit = false;

  constructor(readonly state: GameState = createInitialState()) {
    secureVaultVisitors(state);
    if (
      fisheryUnlocked(state) ||
      state.upgrades.thirdCashier ||
      avaHandoffUnlocked(state) ||
      state.career.avaOrders.displayPurchased ||
      state.comboDisplay.purchased ||
      state.hotFood.purchased
    )
      this.repairPlacement();
    else if (!this.canWalk(state.player)) state.player = { ...GAME_CONFIG.playerStart };
    const emit = (event: GameEvent) => this.events.push(event);
    this.economy = new EconomySystem(state);
    this.career = new CareerSystem(state, this.economy, emit);
    this.inventory = new InventorySystem(state);
    this.avaOrders = new AvaOrderSystem(state, this.economy, this.inventory, emit);
    this.hotFood = new HotFoodSystem(state, this.economy, this.inventory, emit, () => {
      applyUpgradeEffects(state);
      this.repairPlacement(HOT_FOOD.playerSpot);
    });
    this.fishery = new FisherySystem(state, this.economy, this.inventory);
    this.rush = new RushHourSystem(state, emit);
    this.marketRhythm = new MarketRhythmSystem(state);
    this.patience = new PatienceSystem(state, this.inventory, emit);
    this.farming = new FarmingSystem(state);
    this.customers = new CustomerSystem(state, this.inventory);
    this.checkout = new CheckoutSystem(state, this.economy, emit);
    this.upgrades = new UpgradeSystem(state, this.economy, emit);
    this.machines = new MachineSystem(state, this.inventory, emit);
    this.workers = new WorkerSystem(state, this.inventory, this.machines, emit, this.fishery);
    this.progression = new ProgressionSystem(state, emit);
    this.office = new OfficeSystem(state, emit);
    this.driveThrough = new DriveThroughSystem(state, this.inventory, this.economy, emit);
    this.cashCollection = new CashCollectionSystem(state, this.economy, emit);
    this.security = new SecuritySystem(state, this.economy, emit, (from, to) => {
      for (let part = 0; part <= 8; part++)
        if (
          !this.canWalk({
            x: from.x + ((to.x - from.x) * part) / 8,
            y: from.y + ((to.y - from.y) * part) / 8,
          })
        )
          return false;
      return true;
    });
  }

  purchaseUpgrade(id: UpgradeId): boolean {
    if (id === 'grillMachine')
      return this.state.hotFood.purchased ? this.hotFood.upgrade() : this.hotFood.buy();
    if (!this.upgrades.purchase(id)) return false;
    const machine = MACHINES.find((entry) => entry.upgrade === id);
    const loadingSide =
      id === 'seafood'
        ? this.state.player.y < GAME_CONFIG.entrance.y
          ? { x: FISH_TANK.x, y: FISH_TANK.y + 65 }
          : FISH_BANK
        : machine && { x: machine.position.x, y: machine.position.y + 65 };
    this.repairPlacement(loadingSide);
    return true;
  }

  buyAvaDisplay(): boolean {
    if (!this.avaOrders.buyDisplay()) return false;
    this.repairPlacement({ x: AVA_DISPLAY.x, y: AVA_DISPLAY.y - 82 });
    return true;
  }

  buyComboDisplay(): boolean {
    if (!canBuyComboDisplay(this.state) || !this.economy.spend(BREAKFAST_COMBO.cost)) return false;
    this.state.comboDisplay.purchased = true;
    this.repairPlacement(breakfastComboStandSpot(0));
    return true;
  }

  private repairPlacement(loadingSide?: Vec2): void {
    // A purchase can add furniture where someone is standing or planning to walk.
    if (!this.canWalk(this.state.player)) {
      this.state.player =
        loadingSide && this.canWalk(loadingSide) ? loadingSide : { ...GAME_CONFIG.playerStart };
    }
    const { customers, workers, security } = this.state;
    for (const actor of [
      ...customers,
      ...workers,
      ...[security.thief, security.police].filter(
        (entry): entry is NonNullable<typeof entry> => entry !== null,
      ),
    ])
      repairWalk(this.state, actor);
    repairWalk(this.state, this.state.office.accountant, 'accountant');
    for (const dish of HOT_FOOD_MENU) {
      const chef = this.state.hotFood.chefs[dish];
      if (!chef.hired || canStand(this.state, chef.position, 'manager')) continue;
      const stand = { ...chef.position, path: [] };
      repairWalk(this.state, stand, 'manager');
      chef.position = { x: stand.x, y: stand.y };
    }
    this.hotFood?.invalidateRoutes();
  }
  snapshot(): GameState {
    return structuredClone(this.state);
  }
  drainEvents(): GameEvent[] {
    const events = this.events;
    this.events = [];
    return events;
  }
  get trashProgress(): number {
    return Math.min(1, this.trashElapsed / GAME_CONFIG.trashHoldTime);
  }

  get fishHarvestProgress(): number | null {
    const caught = this.fishCaughtThisStop;
    if (caught === null) return null;
    const remaining = this.fishCatchRoom();
    if (!remaining) return null;
    const cooldown = this.harvestElapsed / GAME_CONFIG.harvestInterval;
    // The first fish also requires a deliberate stop; later fish follow the normal harvest cadence.
    const nextFish = caught ? cooldown : Math.min(cooldown, this.harvestStillMs / HARVEST_STOP_MS);
    return (caught + nextFish) / (caught + remaining);
  }

  private fishCatchRoom(): number {
    const ready = this.state.farms.fish.plots[0].ready;
    if (
      !ready ||
      !this.harvestStillMs ||
      !fisheryUnlocked(this.state) ||
      distance(this.state.player, FISH_BANK) > HARVEST_REACH
    )
      return 0;
    return Math.min(ready, this.inventory.room);
  }

  private canWalk(point: Vec2): boolean {
    return canStand(this.state, point, 'manager');
  }

  private updateTrash(deltaMs: number): void {
    const nearby = distance(this.state.player, GAME_CONFIG.trash) <= GAME_CONFIG.interactionRadius;
    if (!nearby) {
      this.trashElapsed = 0;
      this.trashUsedThisVisit = false;
      return;
    }
    if (this.trashUsedThisVisit || this.inventory.total === 0) {
      this.trashElapsed = 0;
      return;
    }
    this.trashElapsed = Math.min(GAME_CONFIG.trashHoldTime, this.trashElapsed + deltaMs);
    if (this.trashElapsed < GAME_CONFIG.trashHoldTime) return;
    const discarded = this.inventory.discardAll();
    this.trashElapsed = 0;
    this.trashUsedThisVisit = true;
    this.events.push({
      type: 'discard',
      text: `Discarded ${discarded} item${discarded === 1 ? '' : 's'}`,
      ...GAME_CONFIG.trash,
    });
  }

  private movePlayer(deltaMs: number, input: PlayerInput): void {
    const magnitude = Math.hypot(input.x, input.y);
    this.harvestStillMs =
      magnitude === 0 ? Math.min(HARVEST_STOP_MS, this.harvestStillMs + deltaMs) : 0;
    const wantsSprint = Boolean(input.sprint) && Number.isFinite(magnitude) && magnitude > 0;
    this.state.sprinting =
      wantsSprint && !this.state.sprintExhausted && this.state.sprintEnergy > 0;
    if (this.state.sprinting) {
      this.state.sprintEnergy = Math.max(
        0,
        this.state.sprintEnergy - deltaMs / sprintDuration(this.state),
      );
      if (!this.state.sprintEnergy) this.state.sprintExhausted = true;
    } else {
      this.state.sprintEnergy = Math.min(
        1,
        this.state.sprintEnergy + deltaMs / GAME_CONFIG.sprintRecovery,
      );
      if (!wantsSprint && this.state.sprintEnergy >= 0.35) this.state.sprintExhausted = false;
    }
    if (!Number.isFinite(magnitude) || magnitude === 0) return;
    const scale =
      (GAME_CONFIG.playerSpeed *
        this.state.walkSpeed *
        (this.state.sprinting ? GAME_CONFIG.sprintMultiplier : 1) *
        deltaMs) /
      1000 /
      Math.max(1, magnitude);
    const bounds = GAME_CONFIG.bounds;
    const x = Math.min(
      GAME_CONFIG.areaBounds[this.state.upgrades.expansion],
      Math.max(bounds.left, this.state.player.x + input.x * scale),
    );
    const y = Math.min(
      bounds.bottom,
      Math.max(northernWalkBound(this.state), this.state.player.y + input.y * scale),
    );
    if (
      this.canWalk({ x, y: this.state.player.y }) &&
      clearMovement(this.state, this.state.player, { x, y: this.state.player.y }, 'manager')
    )
      this.state.player.x = x;
    if (
      this.canWalk({ x: this.state.player.x, y }) &&
      clearMovement(this.state, this.state.player, { x: this.state.player.x, y }, 'manager')
    )
      this.state.player.y = y;
  }

  private interact(deltaMs: number): void {
    let blocked: (GameEvent & { zone: string }) | null = null;
    this.harvestElapsed = Math.min(GAME_CONFIG.harvestInterval, this.harvestElapsed + deltaMs);
    this.stockElapsed = Math.min(GAME_CONFIG.stockInterval, this.stockElapsed + deltaMs);
    this.machineElapsed = Math.min(GAME_CONFIG.harvestInterval, this.machineElapsed + deltaMs);
    this.updateTrash(deltaMs);
    if (!this.fishCatchRoom()) this.fishCaughtThisStop = null;
    else this.fishCaughtThisStop ??= 0;
    for (const product of PRODUCTS) {
      if (!this.state.unlockedProducts.includes(product.id)) continue;
      const plotIndex = Array.from(
        { length: plotCount(this.state, product.id) },
        (_, index) => index,
      ).find(
        (index) => distance(this.state.player, plotPosition(product.id, index)) <= HARVEST_REACH,
      );
      if (plotIndex !== undefined && this.harvestStillMs >= HARVEST_STOP_MS) {
        const harvestPosition = plotPosition(product.id, plotIndex);
        this.state.tutorialStep = Math.max(this.state.tutorialStep, 1);
        if (
          this.harvestElapsed >= GAME_CONFIG.harvestInterval &&
          this.inventory.harvest(product.id, 1, plotIndex)
        ) {
          this.harvestElapsed = 0;
          if (product.id === 'fish')
            this.fishCaughtThisStop = this.fishCatchRoom()
              ? (this.fishCaughtThisStop ?? 0) + 1
              : null;
          this.state.tutorialStep = Math.max(this.state.tutorialStep, 2);
          this.state.career.firstActions.harvest ??= this.state.elapsed;
          this.events.push({
            type: 'harvest',
            text: `+1 ${product.name}`,
            ...harvestPosition,
            handoff: { actor: 'player', product: product.id, action: 'take' },
          });
        }
        if (this.inventory.room === 0 && this.state.farms[product.id].plots[plotIndex].ready > 0) {
          blocked = {
            type: 'notice',
            text: 'Basket full — stock a shelf',
            ...harvestPosition,
            zone: `farm:${product.id}`,
          };
        }
      }
      if (
        distance(this.state.player, product.shelf) <= GAME_CONFIG.interactionRadius &&
        this.stockElapsed >= GAME_CONFIG.stockInterval &&
        this.inventory.stock(product.id)
      ) {
        this.stockElapsed = 0;
        this.state.tutorialStep = Math.max(this.state.tutorialStep, 3);
        this.state.career.firstActions.stock ??= this.state.elapsed;
        this.state.career.cashierStockLesson = false;
        this.events.push({
          type: 'stock',
          text: `+1 ${product.name}`,
          ...product.shelf,
          handoff: { actor: 'player', product: product.id, action: 'place' },
        });
      }
      if (
        distance(this.state.player, product.shelf) <= GAME_CONFIG.interactionRadius &&
        uncommittedItems(this.state, product.id) > 0 &&
        this.state.shelves[product.id] >= this.state.shelfCapacities[product.id]
      ) {
        blocked = {
          type: 'notice',
          text: `${product.name} shelf full`,
          ...product.shelf,
          zone: `shelf:${product.id}`,
        };
      }
    }
    if (this.machineElapsed >= GAME_CONFIG.harvestInterval) {
      for (const machine of MACHINES) {
        if (
          !this.machines.isUnlocked(machine.id) ||
          distance(this.state.player, machine.position) > GAME_CONFIG.interactionRadius
        )
          continue;
        const supplied = this.machines.supply(machine.id, this.state.inventory, 1);
        const collected = this.machines.collect(
          machine.id,
          this.state.inventory,
          this.state.inventoryCapacity,
          1,
        );
        if (supplied || collected) {
          this.machineElapsed = 0;
          this.events.push({
            type: 'stock',
            text: collected ? `+${collected} ${productById(machine.output)!.name}` : 'Input loaded',
            handoff: {
              actor: 'player',
              product: collected ? machine.output : machine.input,
              action: collected ? 'take' : 'place',
            },
            ...machine.position,
          });
        }
      }
    }
    if (
      blocked &&
      (blocked.zone !== this.lastBlockedZone || this.state.elapsed >= this.nextBlockedNotice)
    ) {
      this.events.push({ type: blocked.type, text: blocked.text, x: blocked.x, y: blocked.y });
      this.nextBlockedNotice = this.state.elapsed + 3000;
    }
    this.lastBlockedZone = blocked?.zone ?? null;
  }

  update(deltaMs: number, input: PlayerInput = { x: 0, y: 0 }): void {
    if (!Number.isFinite(deltaMs) || deltaMs <= 0) return;
    // Bound catch-up after a suspended tab; tiny substeps prevent obstacle tunneling.
    let remaining = Math.min(deltaMs, 1000);
    while (remaining > 0) {
      const step = Math.min(50, remaining);
      this.state.elapsed += step;
      this.movePlayer(step, input);
      this.cashCollection.update(step);
      this.farming.update(step);
      this.fishery.update(step);
      this.interact(step);
      this.avaOrders.update(step, input.x === 0 && input.y === 0);
      this.hotFood.update(step);
      this.customers.update(step);
      const peakCheckout = this.marketRhythm.captureCheckout();
      this.checkout.update(step);
      this.marketRhythm.recordCheckout(peakCheckout);
      this.patience.update(step);
      this.machines.update(step);
      this.workers.update(step);
      this.progression.update(step);
      this.office.update(step);
      this.driveThrough.update(step);
      this.marketRhythm.update(step);
      this.rush.update(step);
      if (!this.securityProtected) this.security.update(step);
      remaining -= step;
    }
  }
}
