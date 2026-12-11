import type { ControlBindings } from './data/movement';
import type { RevenuePeriods } from './data/revenuePeriods';
export type ProductId =
  | 'tomato'
  | 'egg'
  | 'corn'
  | 'coffee'
  | 'carrot'
  | 'milk'
  | 'tomatoPaste'
  | 'groundCoffee'
  | 'grilledCorn'
  | 'cheese'
  | 'strawberry'
  | 'wheat'
  | 'jam'
  | 'bread'
  | 'carrotJuice'
  | 'honey'
  | 'fish';
export type MachineId = 'paste' | 'coffee' | 'dairy' | 'kettle' | 'oven' | 'press';
export type UpgradeId =
  | 'sprint'
  | 'shelf'
  | 'inventory'
  | 'carts'
  | 'customers'
  | 'corn'
  | 'cashier'
  | 'secondCashier'
  | 'thirdCashier'
  | 'expansion'
  | 'seafood'
  | 'tomatoPlots'
  | 'eggPlots'
  | 'cornPlots'
  | 'coffeePlots'
  | 'carrotPlots'
  | 'cowPlots'
  | 'pasteMachine'
  | 'coffeeMachine'
  | 'dairyMachine'
  | 'grillMachine'
  | 'strawberryBeds'
  | 'wheatPlots'
  | 'jamKettle'
  | 'breadOven'
  | 'juicePress'
  | 'beehives'
  | 'machineSpeed'
  | 'helpers'
  | 'helperCapacity'
  | 'helperSpeed'
  | 'accountant'
  | 'driveThrough'
  | 'driveRunner'
  | 'driveCashier';
export interface Vec2 {
  x: number;
  y: number;
}
export interface PlayerInput extends Vec2 {
  sprint?: boolean;
}
export type CashPointId = 'store' | 'second' | 'third' | 'drive';
export interface CashStack {
  amount: number;
  unattendedMs: number;
  collectionArmed: boolean;
}
export type ThiefPhase = 'APPROACHING' | 'STEALING' | 'FLEEING' | 'CAUGHT' | 'ESCORTED';
export interface ThiefData extends Vec2 {
  phase: ThiefPhase;
  target: CashPointId;
  stolen: number;
  elapsed: number;
  path: Vec2[];
}
export interface SecurityState {
  thief: ThiefData | null;
  police: (Vec2 & { path: Vec2[] }) | null;
  guardId: number | null;
  cooldownMs: number;
  lost: number;
  recovered: number;
}
export type ItemCounts = Record<ProductId, number>;
export type WorkerPriority = 'balanced' | 'shelves' | 'machines' | 'fish-fry' | ProductId;
export type ShopStyle = 'classic' | 'sunflower' | 'lavender';
export type AvaOrderId = 'kitchen-prep' | 'community-dinner' | 'fish-supper' | 'breakfast-delivery';
export interface BusinessContract {
  kind: 'produce' | 'variety' | 'drive';
  goals: ItemCounts;
  baseline: ItemCounts;
  ordersAtStart: number;
  targetOrders: number;
  rewardMoney: number;
  rewardXp: number;
}
export interface CareerState {
  version: 1;
  sold: ItemCounts;
  claimed: string[];
  contractsCompleted: number;
  contract: BusinessContract | null;
  avaOrders: {
    active: {
      id: AvaOrderId;
      reserved: ItemCounts;
      remainingMs: number;
      carried?: ItemCounts;
    } | null;
    refreshRemainingMs: number | null;
    completed: AvaOrderId[];
    displayPurchased: boolean;
    lastResult: {
      id: AvaOrderId;
      status: 'delivered' | 'expired';
      recoverable: ItemCounts;
    } | null;
  };
  regularVisits: Record<string, number>;
  accountantCheckpoint: number;
  cashierAwaySales: number;
  cashierStockLesson: boolean;
  pinnedGoal: string | null;
  stockTargets: ItemCounts;
  machinePolicies: Record<MachineId, 'balanced' | 'shelf-first' | 'processing-first' | 'paused'>;
  batchModes: Record<MachineId, 'quick' | 'full'>;
  style: ShopStyle;
  firstActions: Record<string, number>;
}
export interface ProductDefinition {
  id: ProductId;
  name: string;
  plural: string;
  icon: string;
  productionTime: number;
  sellingPrice: number;
  shelfCapacity: number;
  unlockCost: number;
  sprite: string;
  color: number;
  shelf: Vec2 & { facing?: 'east' | 'west' };
  farm: Vec2;
  kind: 'farm' | 'processed';
  area: number;
  maxPlots: number;
  yieldPerPlot: number;
  plotUpgrade?: UpgradeId;
  unlockUpgrade?: UpgradeId;
  buildOnPurchase?: boolean;
}
export interface UpgradeDefinition {
  id: UpgradeId;
  name: string;
  description: string;
  cost: number;
  type: string;
  maxLevel: number;
  position: Vec2;
  icon: string;
  category: 'farms' | 'machines' | 'staff' | 'store';
  costGrowth: number;
  requires?: Partial<Record<UpgradeId, number>>;
  /** Purchased upgrade level → minimum player level. Omitted tiers are available from level 1. */
  playerLevels?: Record<number, number>;
  /** Lifetime fulfilled orders required for each newly purchased tier. */
  ordersRequired?: Record<number, number>;
}
export interface FarmPlotState {
  ready: number;
  elapsed: number;
}
export interface FarmState {
  ready: number;
  elapsed: number;
  plots: FarmPlotState[];
}
export interface MachineDefinition {
  id: MachineId;
  name: string;
  recipe: string;
  outputUnit: string;
  input: ProductId;
  output: ProductId;
  position: Vec2;
  upgrade: UpgradeId;
  batchMs: number;
  bufferCapacity: number;
  area: number;
}
export interface MachineState {
  input: number;
  output: number;
  processing: number;
  elapsed: number;
}
export interface WorkerData {
  id: number;
  x: number;
  y: number;
  basket: ItemCounts;
  task: 'idle' | 'harvest' | 'stock' | 'supply' | 'collect' | 'buy-fry';
  product: ProductId | null;
  target: Vec2;
  plotIndex?: number;
  machine?: MachineId;
  path: Vec2[];
  actionElapsed: number;
  priority?: WorkerPriority;
}
export type CustomerState =
  | 'ENTERING'
  | 'MOVING_TO_SHELF'
  | 'WAITING_FOR_PRODUCT'
  | 'MOVING_TO_CHECKOUT'
  | 'QUEUEING'
  | 'PAYING'
  | 'MOVING_TO_SECOND_CHECKOUT'
  | 'SECOND_QUEUEING'
  | 'SECOND_PAYING'
  | 'MOVING_TO_THIRD_CHECKOUT'
  | 'THIRD_QUEUEING'
  | 'THIRD_PAYING'
  | 'LEAVING';
export interface CustomerData {
  id: number;
  x: number;
  y: number;
  state: CustomerState;
  targetProduct: ProductId;
  targetQuantity: number;
  queueOrder?: number;
  basket: ItemCounts;
  color: number;
  waitTime: number;
  /** Only time spent waiting for stock or in a stationary checkout queue. */
  patienceElapsed?: number;
  /** Stationary checkout waiting only; shelf waits do not trigger the queue reaction. */
  checkoutWaitElapsed?: number;
  unhappy?: boolean;
  basketCapacity?: number;
  regularId?: string;
  breakfastCombo?: boolean;
  breakfastAddOn?: 'visiting' | 'collected';
  hotFoodAddOn?: { dish: HotFoodDish; phase: 'planned' | 'collected' };
  path: Vec2[];
}
export type DriveThroughState =
  'ARRIVING' | 'WAITING_FOR_ITEMS' | 'READY_TO_PAY' | 'PAYING' | 'LEAVING';
export interface DriveThroughOrder {
  id: number;
  vehicle: 'car' | 'bike';
  state: DriveThroughState;
  x: number;
  y: number;
  color: number;
  requested: ItemCounts;
  delivered: ItemCounts;
}
export interface DriveRunnerData extends Vec2 {
  basket: ItemCounts;
  moving: boolean;
  orderId: number | null;
}
export type AccountantPhase =
  'DESK' | 'TO_CASH' | 'PICKUP' | 'TO_DESK' | 'PAPERWORK' | 'TO_VAULT' | 'DEPOSIT' | 'RETURNING';
export interface OfficeState {
  vault: number;
  doorOpen: number;
  collectionArmed: boolean;
  accountant: Vec2 & {
    phase: AccountantPhase;
    carrying: number;
    target: CashPointId | null;
    lastTarget: CashPointId | null;
    path: Vec2[];
    elapsed: number;
  };
}
export interface MarketRhythmTotals {
  orders: number;
  featuredUnits: number;
  revenue: number;
}
export interface MarketRhythmReport extends MarketRhythmTotals {
  theme: ProductId[];
}
export interface MarketRhythmState {
  enabled: boolean;
  elapsedMs: number;
  nextTheme: number;
  theme: ProductId[];
  peakTotals: MarketRhythmTotals;
  lastReport: MarketRhythmReport | null;
}
export type HotFoodDish = 'grilledCorn' | 'tomatoCheeseToast';

export interface KitchenJob {
  dish: HotFoodDish;
  quantity: number;
  remainingMs: number;
}

export interface KitchenChef {
  hired: boolean;
  target: 2 | 4;
  job: KitchenJob | null;
  position: Vec2;
  phase: 'idle' | 'collecting' | 'returning' | 'stocking';
  ingredients: ItemCounts;
  portions: number;
}

export interface HotFoodState {
  purchased: boolean;
  stock: Record<HotFoodDish, number>;
  sold: Record<HotFoodDish, number>;
  revenue: number;
  carried: ItemCounts;
  staged: ItemCounts;
  ready: Record<HotFoodDish, number>;
  manualJob: KitchenJob | null;
  playerTray: { dish: HotFoodDish; quantity: number } | null;
  chefs: Record<HotFoodDish, KitchenChef>;
  pantryCorn: number;
  reserveCorn: number;
}
export interface GameState {
  version: 2;
  layoutVersion: 5;
  money: number;
  inventory: ItemCounts;
  inventoryCapacity: number;
  shelves: ItemCounts;
  shelfCapacities: ItemCounts;
  farms: Record<ProductId, FarmState>;
  fishery: { remainingMs: number };
  unlockedProducts: ProductId[];
  upgrades: Record<UpgradeId, number>;
  cashier: boolean;
  player: Vec2;
  customers: CustomerData[];
  checkoutProgress: number;
  secondCheckoutProgress: number;
  thirdCheckoutProgress: number;
  cashStacks: Record<CashPointId, CashStack>;
  security: SecurityState;
  sprintEnergy: number;
  sprintExhausted: boolean;
  sprinting: boolean;
  netReady: boolean;
  upgradeProgress: number;
  activeUpgrade: UpgradeId | null;
  tutorialStep: number;
  totalEarned: number;
  periodRevenue: RevenuePeriods;
  totalServed: number;
  totalHarvested: number;
  elapsed: number;
  soundEnabled: boolean;
  effectsVolume: number;
  musicVolume: number;
  cameraZoom: number;
  walkSpeed: number;
  controls: ControlBindings;
  lowPower: boolean;
  safePause: boolean;
  career: CareerState;
  comboDisplay: { purchased: boolean; sold: number };
  hotFood: HotFoodState;
  marketRhythm: MarketRhythmState;
  returnedStock: ItemCounts;
  totalWalkouts: number;
  rush: {
    remainingMs: number;
    cooldownMs: number;
    servedAtStart: number;
    completed: number;
    result: 'none' | 'won' | 'missed';
    tier: 'gentle' | 'busy' | 'festival';
    goal: number;
    rewardXp: number;
  };
  machines: Record<MachineId, MachineState>;
  workers: WorkerData[];
  xp: number;
  accountantElapsed: number;
  office: OfficeState;
  driveThroughOrders: DriveThroughOrder[];
  driveRunner: DriveRunnerData;
  driveThroughSpawnElapsed: number;
  driveThroughHandoffProgress: number;
  driveThroughCheckoutProgress: number;
  driveThroughServed: number;
}
export interface GameEvent {
  saveImmediately?: true;
  handoff?: {
    actor: 'player' | number;
    product: ProductId;
    action: 'take' | 'place';
    station?: Vec2;
  };
  type: 'harvest' | 'stock' | 'money' | 'upgrade' | 'notice' | 'checkout' | 'discard';
  text: string;
  x: number;
  y: number;
}
export interface SaveRepository {
  read(): string | null;
  write(value: string): void;
  clear(finalShop?: GameState): void;
  durability?(): boolean | null;
  whenSettled?(): Promise<boolean>;
  onSettled?(listener: () => void): void;
  backup?(value: string): void;
  readBackup?(): string | null;
  backupRecovery?(value: string): void;
  readRecovery?(): string | null;
}
