import { GAME_CONFIG } from '../src/game/data/gameConfig';
import { expect, test, type Page } from '@playwright/test';
import { UPGRADES, upgradeCost } from '../src/game/data/upgrades';
import type { GameState } from '../src/game/types';
import { PRODUCTS } from '../src/game/data/products';

async function open(page: Page): Promise<void> {
  await page.goto('./?debug=true');
  await page.waitForFunction(() => window.__MARKET__?.ready);
}

test('opens the road with the drive-through service', async ({ page }) => {
  await open(page);

  const readRoad = () =>
    page.evaluate(() => {
      const { engine, world } = window.__MARKET__;
      world.update(engine.state, 16, 0);
      const lane = world.scene.getObjectByName('drive-through:lane');
      const roadVisible = Boolean(lane?.visible && lane.parent?.visible);
      const windowVisible = world.scene.getObjectByName('drive-through')?.visible;
      return { roadVisible, windowVisible, orders: engine.state.driveThroughOrders.length };
    });

  expect(await readRoad()).toEqual({ roadVisible: false, windowVisible: false, orders: 0 });
  await page.evaluate(() => {
    const { engine } = window.__MARKET__;
    engine.state.totalServed = 10;
    engine.economy.earn(350);
    if (!engine.purchaseUpgrade('driveThrough')) throw new Error('Drive-through purchase failed');
    engine.driveThrough.update(2500);
  });
  expect(await readRoad()).toEqual({ roadVisible: true, windowVisible: true, orders: 1 });
});

test('management buys available level-30 upgrades with real costs and preserves purchases on reload', async ({
  page,
}) => {
  test.setTimeout(120000);
  await open(page);
  await page.evaluate(() => {
    // Isolated browser fixture funds, never applied to a player's saved game.
    window.__MARKET__.engine.economy.earn(1_000_000);
    window.__MARKET__.engine.state.xp = 43_500; // Player level 30: later tiers must remain locked.
    window.__MARKET__.engine.state.totalServed = 320;
  });
  await page.locator('#manage-button').click();
  const dialog = page.locator('#management-dialog');
  await expect(dialog).toBeVisible();
  const openedAt = await page.evaluate(() => window.__MARKET__.engine.state.elapsed);
  await page.locator('#management-tab-machines').click();
  await expect(page.locator('#buy-pasteMachine')).toBeDisabled();
  await page.locator('#management-tab-staff').click();
  await expect(page.locator('#buy-helperCapacity')).toBeDisabled();

  const order = [
    'expansion',
    'seafood',
    'corn',
    'beehives',
    'inventory',
    'shelf',
    'carts',
    'cashier',
    'secondCashier',
    'customers',
    'helpers',
    'helperCapacity',
    'helperSpeed',
    'accountant',
    'tomatoPlots',
    'eggPlots',
    'cornPlots',
    'coffeePlots',
    'carrotPlots',
    'pasteMachine',
    'coffeeMachine',
    'cowPlots',
    'dairyMachine',
    'grillMachine',
    'strawberryBeds',
    'jamKettle',
    'wheatPlots',
    'breadOven',
    'juicePress',
    'machineSpeed',
  ];
  let expectedMoney = 1_000_000;
  for (const id of order) {
    const upgrade = UPGRADES.find((entry) => entry.id === id)!;
    await page.locator(`#management-tab-${upgrade.category}`).click();
    const available = Array.from({ length: upgrade.maxLevel }, (_, i) => i + 1).filter(
      (tier) => (upgrade.playerLevels?.[tier] ?? 1) <= 30,
    ).length;
    for (let level = 0; level < available; level++) {
      const button =
        id === 'grillMachine'
          ? level === 0
            ? '#buy-hot-food'
            : '#upgrade-hot-food'
          : `#buy-${id}`;
      await page.locator(button).click();
      expectedMoney -= upgradeCost({ upgrades: { [id]: level } } as GameState, upgrade.id);
      expect(await page.evaluate(() => window.__MARKET__.engine.state.money)).toBe(expectedMoney);
    }
    if (id === 'grillMachine') await expect(page.locator('#upgrade-hot-food')).toHaveCount(0);
    else await expect(page.locator(`#buy-${id}`)).toBeDisabled();
  }
  expect(await page.evaluate(() => window.__MARKET__.engine.state.elapsed)).toBeGreaterThan(
    openedAt,
  );
  const before = await page.evaluate(() => window.__MARKET__.engine.snapshot());
  expect(before.workers).toHaveLength(7);
  expect(before.unlockedProducts).toHaveLength(PRODUCTS.length);
  expect(Object.values(before.shelfCapacities)).toEqual(PRODUCTS.map(() => 28));
  expect(before.upgrades.helperCapacity).toBe(11);
  expect(before.upgrades.helperSpeed).toBe(13);
  await page.reload();
  await page.waitForFunction(() => window.__MARKET__?.ready);
  const after = await page.evaluate(() => window.__MARKET__.engine.snapshot());
  expect(after.money).toBe(expectedMoney);
  expect(after.upgrades).toEqual(before.upgrades);
  expect(after.workers).toHaveLength(7);
  expect(await page.evaluate(() => window.__MARKET__.world.renderer.shadowMap.enabled)).toBe(false);
});

test('fully staffed expanded store earns money and XP with no player harvesting', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await open(page);
  const result = await page.evaluate((config) => {
    const { engine, setPaused, save, world } = window.__MARKET__;
    setPaused(true);
    engine.economy.earn(100000);
    engine.state.xp = 19000;
    engine.state.totalServed = 260;
    for (const id of [
      'expansion',
      'corn',
      'cashier',
      'carts',
      'helpers',
      'helperCapacity',
      'helperSpeed',
      'tomatoPlots',
      'eggPlots',
      'cornPlots',
      'coffeePlots',
      'carrotPlots',
      'pasteMachine',
      'coffeeMachine',
      'cowPlots',
      'dairyMachine',
      'accountant',
    ] as const) {
      while (engine.purchaseUpgrade(id)) {
        /* buy up to the real cap */
      }
    }
    engine.state.player = { ...config.playerStart };
    const startingMoney = engine.state.money;
    const sold = new Set<string>();
    for (let time = 0; time < 900000; time += 50) {
      const baskets = new Map(
        engine.state.customers.map((customer) => [customer.id, { ...customer.basket }]),
      );
      engine.update(50);
      // The player makes collection rounds; helpers never bank register cash.
      if (time % 10000 === 0) {
        engine.state.player = { ...config.storeCash };
        engine.cashCollection.update(0);
        engine.state.player = { ...config.playerStart };
        engine.cashCollection.update(0);
      }
      for (const customer of engine.state.customers) {
        if (customer.state !== 'LEAVING') continue;
        for (const [id, count] of Object.entries(baskets.get(customer.id) ?? {}))
          if (count > 0) sold.add(id);
      }
      engine.drainEvents();
    }
    world.update(engine.state, engine.state.elapsed, 0);
    const state = engine.snapshot();
    save.save(state);
    return { state, startingMoney, sold: [...sold] };
  }, GAME_CONFIG);
  expect(result.state.totalServed).toBeGreaterThan(40);
  expect(result.state.money).toBeGreaterThan(result.startingMoney);
  expect(result.state.xp).toBeGreaterThan(1000);
  expect(result.sold.sort()).toEqual([
    'carrot',
    'cheese',
    'coffee',
    'corn',
    'egg',
    'groundCoffee',
    'milk',
    'tomato',
    'tomatoPaste',
  ]);
  expect(Object.values(result.state.inventory).every((count) => count === 0)).toBe(true);
  await page.reload();
  await page.waitForFunction(() => window.__MARKET__?.ready);
  expect(await page.evaluate(() => window.__MARKET__.engine.state.totalServed)).toBe(
    result.state.totalServed,
  );
  expect(await page.evaluate(() => window.__MARKET__.engine.state.xp)).toBeGreaterThanOrEqual(
    result.state.xp,
  );
  expect(errors).toEqual([]);
});

for (const viewport of [
  { width: 390, height: 844 },
  { width: 844, height: 390 },
]) {
  test(`management remains usable at ${viewport.width}×${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await open(page);
    await page.locator('#manage-button').click();
    for (const category of ['store', 'farms', 'machines', 'staff']) {
      await page.locator(`#management-tab-${category}`).click();
      const box = await page.locator('#management-dialog').boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.y).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width + 1);
      expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height + 1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width);
    }
    await page.locator('#management-close').click();
    await expect(page.locator('#management-dialog')).not.toBeVisible();
    await expect(page.locator('#pause-overlay')).not.toBeVisible();
  });
}
