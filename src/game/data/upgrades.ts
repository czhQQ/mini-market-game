import { PRODUCTS } from './products';
import { MACHINES } from './machines';
import { farmStandSpot, machineStandSpot } from './standSpots';
import { GAME_CONFIG } from './gameConfig';
import { FISH_TANK } from './fishery';
import type { GameState, UpgradeDefinition, UpgradeId } from '../types';
export const UPGRADES: UpgradeDefinition[] = [
  {
    id: 'sprint',
    name: 'Sprint endurance',
    description: '30 upgrades, each adds half a second of sprint time',
    cost: 90,
    costGrowth: 1.2,
    type: 'speed',
    maxLevel: 30,
    position: { ...GAME_CONFIG.playerStart },
    icon: 'leaf',
    category: 'store',
  },
  {
    id: 'strawberryBeds',
    name: 'Strawberry beds',
    description: 'Plant a bed of strawberries',
    cost: 300,
    costGrowth: 1.35,
    type: 'plot',
    maxLevel: 4,
    position: { x: 480, y: 1140 },
    icon: 'strawberry',
    category: 'farms',
    requires: { expansion: 2 },
    playerLevels: { 1: 7, 2: 10, 3: 13, 4: 16 },
  },
  {
    id: 'jamKettle',
    name: 'Jam kettle',
    description: 'Cook strawberries into jars of jam',
    cost: 480,
    costGrowth: 1.65,
    type: 'machine',
    maxLevel: 4,
    position: { x: 280, y: 1330 },
    icon: 'jam',
    category: 'machines',
    requires: { expansion: 2, strawberryBeds: 1 },
    playerLevels: { 1: 9, 2: 12, 3: 15, 4: 18 },
  },
  {
    id: 'wheatPlots',
    name: 'Wheat field',
    description: 'Plant a plot of wheat',
    cost: 420,
    costGrowth: 1.35,
    type: 'plot',
    maxLevel: 4,
    position: { x: 920, y: 1140 },
    icon: 'wheat',
    category: 'farms',
    requires: { expansion: 3 },
    playerLevels: { 1: 11, 2: 14, 3: 17, 4: 20 },
  },
  {
    id: 'breadOven',
    name: 'Bread oven',
    description: 'Bake wheat into loaves of bread',
    cost: 650,
    costGrowth: 1.65,
    type: 'machine',
    maxLevel: 4,
    position: { x: 720, y: 1330 },
    icon: 'bread',
    category: 'machines',
    requires: { expansion: 3, wheatPlots: 1 },
    playerLevels: { 1: 13, 2: 16, 3: 19, 4: 22 },
  },
  {
    id: 'juicePress',
    name: 'Juice press',
    description: 'Press carrots into bottles of juice',
    cost: 780,
    costGrowth: 1.65,
    type: 'machine',
    maxLevel: 4,
    position: { x: 1160, y: 1330 },
    icon: 'carrotJuice',
    category: 'machines',
    requires: { expansion: 3 },
    playerLevels: { 1: 15, 2: 18, 3: 21, 4: 24 },
  },
  {
    id: 'beehives',
    name: 'Beehive',
    description: 'Collect honey for the pantry shelf and the corn worktable',
    cost: PRODUCTS.find(({ id }) => id === 'honey')!.unlockCost,
    costGrowth: 1,
    type: 'plot',
    maxLevel: 1,
    position: farmStandSpot('honey', 0),
    icon: 'honey',
    category: 'farms',
    requires: { expansion: 3, corn: 1 },
    playerLevels: { 1: 11 },
  },
  {
    id: 'grillMachine',
    name: 'Open kitchen',
    description: 'Cook and sell hot food at the back of the shop',
    cost: 1250,
    costGrowth: 1.65,
    type: 'machine',
    maxLevel: 4,
    position: { x: 1100, y: 172 },
    icon: 'grilledCorn',
    category: 'machines',
    requires: { expansion: 3, corn: 1 },
  },
  {
    id: 'machineSpeed',
    name: 'Equipment speed',
    description: 'Run all processors 20% faster per tier',
    cost: 180,
    costGrowth: 1.8,
    type: 'speed',
    maxLevel: 4,
    position: { x: 200, y: 1065 },
    icon: 'machine',
    category: 'machines',
    requires: { expansion: 1 },
    playerLevels: { 2: 5, 3: 10, 4: 20 },
  },
  {
    id: 'inventory',
    name: 'Bigger basket',
    description: 'Carry 4 more items per level',
    cost: 60,
    costGrowth: 1.65,
    type: 'capacity',
    maxLevel: 8,
    playerLevels: { 6: 20, 7: 25, 8: 30 },
    position: { ...GAME_CONFIG.playerStart },
    icon: 'basket',
    category: 'store',
  },
  {
    id: 'shelf',
    name: 'Shelf rows',
    description: 'Add a row of 4 spaces to every shelf, up to 6 rows and 24 items',
    cost: 180,
    costGrowth: 2.2,
    type: 'shelf',
    maxLevel: 3,
    playerLevels: { 1: 3, 2: 10, 3: 20 },
    position: { x: 260, y: 535 },
    icon: 'shelf',
    category: 'store',
  },
  {
    id: 'carts',
    name: 'Shopping carts',
    description: 'Buy more shopping carts as your shop grows',
    cost: 125,
    costGrowth: 1.45,
    type: 'capacity',
    maxLevel: 12,
    playerLevels: { 8: 5, 9: 6, 10: 7, 11: 8, 12: 9 },
    position: { ...GAME_CONFIG.cartStation },
    icon: 'basket',
    category: 'store',
  },
  {
    id: 'customers',
    name: 'Marketing director',
    description: 'Hire, then improve customer arrivals by 20% per level',
    cost: 90,
    costGrowth: 1.45,
    type: 'spawn',
    maxLevel: 13,
    playerLevels: { 11: 20, 12: 25, 13: 30 },
    position: { ...GAME_CONFIG.office },
    icon: 'heart',
    category: 'staff',
  },
  {
    id: 'corn',
    name: 'Corn farm',
    description: 'Unlock the first corn plot',
    cost: 150,
    costGrowth: 1,
    type: 'product',
    maxLevel: 1,
    position: { x: 1140, y: 1130 },
    icon: 'corn',
    category: 'farms',
  },
  {
    id: 'cashier',
    name: 'Cashier',
    description: 'Hire, then serve 25% faster per level',
    cost: 220,
    costGrowth: 1.5,
    type: 'worker',
    maxLevel: 8,
    playerLevels: { 6: 20, 7: 25, 8: 30 },
    position: { ...GAME_CONFIG.cashierSpot },
    icon: 'worker',
    category: 'staff',
  },
  {
    id: 'expansion',
    name: 'Expand the store',
    description: 'Production department → coffee corner → carrot garden → dairy meadow',
    cost: 250,
    costGrowth: 2,
    type: 'area',
    maxLevel: 4,
    playerLevels: { 1: 3, 2: 6, 3: 9, 4: 12 },
    ordersRequired: { 1: 20, 2: 65, 3: 140, 4: 260 },
    position: { ...GAME_CONFIG.playerStart },
    icon: 'shelf',
    category: 'store',
  },
  {
    id: 'seafood',
    name: 'Seafood department',
    description: 'Build a fish pond and a live fish tank',
    cost: 2400,
    costGrowth: 1,
    type: 'area',
    maxLevel: 1,
    requires: { expansion: 4 },
    playerLevels: { 1: 14 },
    ordersRequired: { 1: 320 },
    position: FISH_TANK,
    icon: 'fish',
    category: 'store',
  },
  {
    id: 'secondCashier',
    name: 'Second checkout',
    description:
      'Add a second staffed checkout and a separate cash pile. Collect both piles yourself.',
    cost: 1500,
    costGrowth: 1,
    type: 'worker',
    maxLevel: 1,
    playerLevels: { 1: 12 },
    requires: { cashier: 1 },
    position: { ...GAME_CONFIG.secondCheckout },
    icon: 'worker',
    category: 'store',
  },
  {
    id: 'thirdCashier',
    name: 'Third checkout',
    description: 'Add a third staffed checkout with its own cash pile.',
    cost: 2500,
    costGrowth: 1,
    type: 'worker',
    maxLevel: 1,
    playerLevels: { 1: 18 },
    requires: { secondCashier: 1 },
    position: { ...GAME_CONFIG.thirdCheckout },
    icon: 'worker',
    category: 'store',
  },
  {
    id: 'tomatoPlots',
    name: 'Tomato plants',
    description: 'Add one tomato plant',
    cost: 60,
    costGrowth: 1.35,
    type: 'plot',
    maxLevel: 4,
    playerLevels: { 2: 4, 3: 8, 4: 11 },
    position: { x: 260, y: 1130 },
    icon: 'tomato',
    category: 'farms',
  },
  {
    id: 'eggPlots',
    name: 'Chicken nests',
    description: 'Add one nest, up to 5; each lays 1 egg / 4s',
    cost: 75,
    costGrowth: 1.35,
    type: 'plot',
    maxLevel: 4,
    playerLevels: { 2: 4, 3: 8, 4: 11 },
    position: { x: 700, y: 1130 },
    icon: 'egg',
    category: 'farms',
  },
  {
    id: 'cornPlots',
    name: 'Corn plots',
    description: 'Add one corn plot',
    cost: 90,
    costGrowth: 1.35,
    type: 'plot',
    maxLevel: 4,
    playerLevels: { 2: 5, 3: 9, 4: 13 },
    position: { x: 1140, y: 1130 },
    icon: 'corn',
    category: 'farms',
    requires: { corn: 1 },
  },
  {
    id: 'coffeePlots',
    name: 'Coffee plants',
    description: 'Add one coffee plant',
    cost: 110,
    costGrowth: 1.35,
    type: 'plot',
    maxLevel: 4,
    playerLevels: { 2: 8, 3: 12, 4: 15 },
    position: { x: 260, y: 1390 },
    icon: 'coffee',
    category: 'farms',
    requires: { expansion: 2 },
  },
  {
    id: 'carrotPlots',
    name: 'Carrot beds',
    description: 'Add one carrot bed',
    cost: 60,
    costGrowth: 1.2,
    type: 'plot',
    maxLevel: 7,
    playerLevels: { 3: 11, 5: 14, 7: 17 },
    position: { x: 700, y: 1390 },
    icon: 'carrot',
    category: 'farms',
    requires: { expansion: 3 },
  },
  {
    id: 'cowPlots',
    name: 'Dairy cows',
    description: 'Add one dairy cow',
    cost: 160,
    costGrowth: 1.35,
    type: 'plot',
    maxLevel: 4,
    playerLevels: { 2: 14, 3: 16, 4: 18 },
    position: { x: 1140, y: 1390 },
    icon: 'milk',
    category: 'farms',
    requires: { expansion: 4 },
  },
  {
    id: 'pasteMachine',
    name: 'Tomato cannery',
    description: 'Make 2 / 4 / 6 / 8 cans per batch',
    cost: 220,
    costGrowth: 1.65,
    type: 'machine',
    maxLevel: 4,
    position: { x: 200, y: 1065 },
    icon: 'tomatoPaste',
    category: 'machines',
    requires: { expansion: 1 },
  },
  {
    id: 'coffeeMachine',
    name: 'Coffee grinder',
    description: 'Make 2 / 4 / 6 / 8 coffee bags per batch',
    cost: 280,
    costGrowth: 1.65,
    type: 'machine',
    maxLevel: 4,
    position: { x: 440, y: 1065 },
    icon: 'groundCoffee',
    category: 'machines',
    requires: { expansion: 2 },
  },
  {
    id: 'dairyMachine',
    name: 'Dairy kitchen',
    description: 'Turn milk into 2 / 4 / 6 / 8 cheese per batch',
    cost: 420,
    costGrowth: 1.65,
    type: 'machine',
    maxLevel: 4,
    position: { x: 1280, y: 1065 },
    icon: 'cheese',
    category: 'machines',
    requires: { expansion: 4 },
  },
  {
    id: 'helpers',
    name: 'Harvest helpers',
    description: 'Hire up to 3 helpers to harvest, process and stock',
    cost: 180,
    costGrowth: 1.8,
    type: 'worker',
    maxLevel: 3,
    playerLevels: { 2: 5, 3: 10 },
    position: { ...GAME_CONFIG.helperHub },
    icon: 'worker',
    category: 'staff',
  },
  {
    id: 'helperCapacity',
    name: 'Helper baskets',
    description: 'Carry 2 → 3 → 4 → 5 → 6 items',
    cost: 100,
    costGrowth: 1.5,
    type: 'worker',
    maxLevel: 4,
    position: { ...GAME_CONFIG.helperHub },
    icon: 'basket',
    category: 'staff',
    requires: { helpers: 1 },
  },
  {
    id: 'helperSpeed',
    name: 'Helper speed',
    description: '10 speed levels; each is 10% faster',
    cost: 80,
    costGrowth: 1.35,
    type: 'worker',
    maxLevel: 9,
    position: { ...GAME_CONFIG.helperHub },
    icon: 'play',
    category: 'staff',
    requires: { helpers: 1 },
  },
  {
    id: 'accountant',
    name: 'Accountant',
    description: 'Earn 2 bonus XP per tier for every 5 fulfilled orders; no idle XP',
    cost: 200,
    costGrowth: 1.5,
    type: 'staff',
    maxLevel: 5,
    position: { ...GAME_CONFIG.office },
    icon: 'coin',
    category: 'staff',
  },
  {
    id: 'driveThrough',
    name: 'Drive-through service',
    description: 'Open a lane for car and bike orders',
    cost: 350,
    costGrowth: 1,
    type: 'service',
    maxLevel: 1,
    ordersRequired: { 1: 10 },
    position: { ...GAME_CONFIG.driveThroughPlayerSpot },
    icon: 'car',
    category: 'store',
  },
  {
    id: 'driveRunner',
    name: 'Drive-through runner',
    description: 'Takes requested products from shelves to waiting vehicles',
    cost: 300,
    costGrowth: 1,
    type: 'worker',
    maxLevel: 1,
    position: { ...GAME_CONFIG.driveThroughPlayerSpot },
    icon: 'worker',
    category: 'staff',
    requires: { driveThrough: 1 },
  },
  {
    id: 'driveCashier',
    name: 'Drive-through cashier',
    description: 'Collects payment from completed drive-through orders',
    cost: 325,
    costGrowth: 1,
    type: 'worker',
    maxLevel: 1,
    position: { ...GAME_CONFIG.driveThroughPlayerSpot },
    icon: 'coin',
    category: 'staff',
    requires: { driveThrough: 1 },
  },
];
// Advanced tiers preserve all existing purchases and early unlocks. Costs grow more
// gently beyond the original tiers so late-game progression stays attainable.
const advanced: Partial<
  Record<UpgradeId, { max: number; previous: number; start: number; every: number }>
> = {
  carts: { max: 47, previous: 12, start: 10, every: 1 },
  helpers: { max: 20, previous: 3, start: 15, every: 5 },
  accountant: { max: 30, previous: 1, start: 3, every: 2 },
  helperCapacity: { max: 29, previous: 4, start: 12, every: 3 },
  helperSpeed: { max: 29, previous: 9, start: 20, every: 3 },
  customers: { max: 30, previous: 13, start: 32, every: 2 },
  cashier: { max: 30, previous: 8, start: 32, every: 2 },
  inventory: { max: 30, previous: 8, start: 32, every: 2 },
  machineSpeed: { max: 20, previous: 4, start: 24, every: 4 },
  shelf: { max: 5, previous: 3, start: 30, every: 10 },
  driveRunner: { max: 20, previous: 1, start: 10, every: 4 },
  driveCashier: { max: 20, previous: 1, start: 10, every: 4 },
};
for (const machine of MACHINES)
  advanced[machine.upgrade] = { max: 12, previous: 4, start: 25, every: 4 };
for (const upgrade of UPGRADES) {
  const tier = advanced[upgrade.id];
  if (!tier) continue;
  upgrade.maxLevel = tier.max;
  if (upgrade.id === 'driveRunner' || upgrade.id === 'driveCashier') upgrade.costGrowth = 1.18;
  upgrade.playerLevels = { ...upgrade.playerLevels };
  for (let n = tier.previous + 1; n <= tier.max; n++) {
    const normalLevel = tier.start + (n - tier.previous - 1) * tier.every;
    upgrade.playerLevels[n] = normalLevel + (upgrade.id === 'carts' ? Math.max(0, n - 25) : 0);
  }
}
const descriptions: Partial<Record<UpgradeId, string>> = {
  carts: 'Add one cart per purchase. Shop growth unlocks more carts sooner, up to 50.',
  helpers: 'Hire up to 20 helpers as your player level grows',
  helperCapacity: 'Thirty carrying levels: 2 to 31 items per helper',
  helperSpeed: 'Thirty speed levels with steady improvements',
  accountant: 'Carry $100 more per level to the vault; collect it yourself',
  shelf: 'Expand every display up to 8 rows and 32 items',
  customers: 'Improve arrivals across 30 marketing levels',
  cashier: 'Thirty service levels for faster checkout',
  machineSpeed: 'Twenty equipment-speed tiers for all processors',
  driveRunner: 'Hire and train the delivery runner for faster loading',
  driveCashier: 'Hire and train the drive-through cashier for faster payments',
};
for (const upgrade of UPGRADES)
  if (descriptions[upgrade.id]) upgrade.description = descriptions[upgrade.id]!;
// Upgrade notices follow the remodeled stations; there are no purchase pads on the map.
for (const upgrade of UPGRADES) {
  const farm = PRODUCTS.find(
    (p) => p.kind === 'farm' && (p.plotUpgrade === upgrade.id || p.unlockUpgrade === upgrade.id),
  );
  const machine = MACHINES.find((m) => m.upgrade === upgrade.id);
  if (farm) upgrade.position = farmStandSpot(farm.id, 0);
  else if (machine) upgrade.position = machineStandSpot(machine);
  else if (
    ['helpers', 'helperSpeed', 'helperCapacity', 'accountant', 'customers'].includes(upgrade.id)
  )
    upgrade.position = { ...GAME_CONFIG.office };
  else if (['sprint', 'shelf', 'inventory', 'carts', 'expansion'].includes(upgrade.id))
    upgrade.position = { ...GAME_CONFIG.playerStart };
}
export const upgradeById = (id: UpgradeId): UpgradeDefinition =>
  UPGRADES.find((entry) => entry.id === id)!;

const laterPriceBands: Partial<Record<UpgradeId, { after: number; multiplier: number }>> = {
  expansion: { after: 1, multiplier: 1.18 },
  seafood: { after: 0, multiplier: 1.2 },
  coffeeMachine: { after: 0, multiplier: 1.12 },
  dairyMachine: { after: 0, multiplier: 1.18 },
  breadOven: { after: 0, multiplier: 1.18 },
  juicePress: { after: 0, multiplier: 1.18 },
  helpers: { after: 1, multiplier: 1.12 },
  helperCapacity: { after: 2, multiplier: 1.12 },
  helperSpeed: { after: 3, multiplier: 1.12 },
  cashier: { after: 2, multiplier: 1.15 },
  customers: { after: 3, multiplier: 1.12 },
  machineSpeed: { after: 2, multiplier: 1.15 },
  inventory: { after: 3, multiplier: 1.12 },
  shelf: { after: 1, multiplier: 1.12 },
};
export const upgradeCost = (state: GameState, id: UpgradeId): number => {
  const upgrade = upgradeById(id);
  const level = state.upgrades[id];
  if (id === 'carts' && level >= 4) {
    const base = upgrade.cost * upgrade.costGrowth ** 4;
    const middleTiers = Math.min(level, 17) - 4;
    return Math.ceil(base * 1.18 ** middleTiers * 1.12 ** Math.max(0, level - 17));
  }
  const original = advanced[id]?.previous;
  const softStart = id === 'accountant' ? 5 : original;
  const baseCost =
    softStart !== undefined && level >= softStart
      ? upgrade.cost * upgrade.costGrowth ** softStart * 1.12 ** (level - softStart)
      : upgrade.cost * upgrade.costGrowth ** level;
  const priceBand = laterPriceBands[id];
  return Math.ceil(baseCost * (priceBand && level >= priceBand.after ? priceBand.multiplier : 1));
};
export const upgradePrerequisitesMet = (state: GameState, id: UpgradeId): boolean =>
  Object.entries(upgradeById(id).requires ?? {}).every(
    ([key, level]) => state.upgrades[key as UpgradeId] >= level!,
  );
export const requiredPlayerLevel = (state: GameState, id: UpgradeId): number =>
  upgradeById(id).playerLevels?.[state.upgrades[id] + 1] ?? 1;
export const requiredOrders = (state: GameState, id: UpgradeId): number =>
  upgradeById(id).ordersRequired?.[state.upgrades[id] + 1] ?? 0;
export const upgradeAvailable = (state: GameState, id: UpgradeId): boolean =>
  upgradePrerequisitesMet(state, id) &&
  playerLevel(state.xp) >= requiredPlayerLevel(state, id) &&
  state.totalServed >= requiredOrders(state, id);
export const playerLevel = (xp: number): number =>
  Math.max(1, Math.floor((1 + Math.sqrt(1 + (8 * Math.max(0, xp)) / 100)) / 2));
export const xpForLevel = (level: number): number => (level - 1) * level * 50;
export const shelfRows = (upgradeLevel: number): number => 3 + upgradeLevel;
export const SHELF_COLUMNS = 4;
/** Derived from purchase rules so the roadmap cannot drift from actual unlocks. */
export const LEVEL_MILESTONES = [
  ...new Set(UPGRADES.flatMap((upgrade) => Object.values(upgrade.playerLevels ?? {}))),
]
  .sort((a, b) => a - b)
  .map((level) => ({
    level,
    rewards: UPGRADES.flatMap((upgrade) =>
      Object.entries(upgrade.playerLevels ?? {})
        .filter(([, required]) => required === level)
        .map(([tier]) => ({ id: upgrade.id, tier: Number(tier) })),
    ),
  }));
export const cashierSpeedMultiplier = (level: number): number =>
  1.25 ** Math.min(7, Math.max(0, level - 1)) * 1.05 ** Math.max(0, level - 8);
export const checkoutDuration = (state: GameState): number =>
  (state.cashier ? 4500 : 1000) / cashierSpeedMultiplier(state.upgrades.cashier);
export const cartCapacity = (state: GameState): number =>
  Math.min(GAME_CONFIG.customerMax, GAME_CONFIG.customerStartCarts + state.upgrades.carts);
