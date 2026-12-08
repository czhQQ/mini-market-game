import { expect, test } from '@playwright/test';
import { xpForLevel } from '../src/game/data/upgrades';

test('purchased shelf rows are visible, capacity labels match stock, and upgrades survive reload', async ({
  page,
}) => {
  await page.goto('./?debug=true');
  await page.waitForFunction(() => window.__MARKET__?.ready);
  await page.evaluate(() => {
    const { engine } = window.__MARKET__;
    engine.state.money = 100_000;
  });
  await page.locator('#manage-button').click();
  await expect(page.locator('#buy-shelf')).toBeDisabled();
  await expect(page.locator('[data-upgrade="shelf"]')).toContainText('Requires player level 3');
  await page.locator('#management-tab-goals').click();
  await expect(page.locator('.progression-overview')).toContainText(
    '5 XP for the customer + 2 XP per item',
  );
  await page.locator('#management-close').click();
  await page.evaluate(() => {
    window.__MARKET__.engine.state.xp = 19_000;
  });
  await page.locator('#manage-button').click();
  await page.locator('#management-tab-store').click();
  for (let row = 4; row <= 6; row++) {
    await page.locator('#buy-shelf').click();
    await expect(page.locator('[data-upgrade="shelf"]')).toContainText(
      `${row} rows · ${row * 4} items`,
    );
  }
  await expect(page.locator('#buy-shelf')).toBeDisabled();
  await page.locator('#management-close').click();
  const visual = await page.evaluate(() => {
    const { engine, world, save } = window.__MARKET__;
    engine.state.shelves.tomato = 24;
    engine.state.player = { x: 475, y: 360 };
    world.update(engine.state, 16, 0);
    save.save(engine.snapshot());
    const shelf = world.scene.getObjectByName('shelf-tomato')!;
    let count = '';
    shelf.traverse((object) => {
      if (object.userData.worldLabel?.id === 'shelf:tomato:count')
        count = object.userData.worldLabel.text;
    });
    return {
      rows: shelf.children.filter((row) => row.name.startsWith('shelf-tomato:row-') && row.visible)
        .length,
      count,
    };
  });
  expect(visual).toEqual({ rows: 6, count: '24/24' });
  await page.reload();
  await page.waitForFunction(() => window.__MARKET__?.ready);
  expect(await page.evaluate(() => window.__MARKET__.engine.state.shelfCapacities.tomato)).toBe(24);
  expect(await page.evaluate(() => window.__MARKET__.engine.state.upgrades.shelf)).toBe(3);
});

test('levels 5 and 14 unlock 11 and 20 carts with a fitting mobile roadmap and rack', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./?debug=true');
  await page.waitForFunction(() => window.__MARKET__?.ready);
  const readRack = () =>
    page.evaluate(() => {
      const { engine, world } = window.__MARKET__;
      engine.state.customers = [];
      world.update(engine.state, 16, 0);
      const station = world.scene.getObjectByName('cart-station')!;
      const floor = station.getObjectByName('cart-parking-floor')!;
      const carts = station.children.filter(
        (object) => object.name.startsWith('cart-station:') && object.visible,
      );
      let count = '';
      station.traverse((object) => {
        if (object.userData.worldLabel?.id === 'store:carts:count')
          count = object.userData.worldLabel.text;
      });
      return {
        carts: carts.length,
        rows: new Set(carts.map(({ position }) => position.z)).size,
        count,
        width: floor.scale.x,
        depth: floor.scale.z,
        back: station.position.z + floor.position.z - floor.scale.z / 2,
        left: station.position.x + floor.position.x - floor.scale.x / 2,
      };
    });
  const startingRack = await readRack();
  expect(startingRack).toMatchObject({ carts: 3, count: 'CARTS 3/3' });
  expect(startingRack.width).toBeGreaterThan(1.34);
  await page.evaluate(
    (xp) => {
      const { engine } = window.__MARKET__;
      engine.state.money = 1_000_000;
      engine.state.upgrades.carts = 7;
      engine.state.xp = xp;
    },
    xpForLevel(5) - 1,
  );
  await page.locator('#manage-button').click();
  await expect(page.locator('#buy-carts')).toBeDisabled();
  await expect(page.locator('[data-upgrade="carts"]')).toContainText('Requires player level 5');
  await page.locator('#management-close').click();
  await page.evaluate(() => {
    window.__MARKET__.engine.state.xp++;
  });
  await page.locator('#manage-button').click();
  await page.locator('#buy-carts').click();
  await expect(page.locator('[data-upgrade="carts"]')).toContainText('11 carts');
  await expect(page.locator('[data-upgrade="carts"]')).toContainText('Requires player level 6');
  await expect(page.locator('#buy-carts')).toBeDisabled();
  await page.locator('#management-tab-goals').click();
  await page.getByText('Player-level roadmap', { exact: true }).click();
  await page.locator('.progression-overview summary').click();
  await expect(page.locator('.milestone-list')).toBeVisible();
  expect(
    await page
      .locator('#management-dialog')
      .evaluate((element) => element.scrollWidth <= element.clientWidth),
  ).toBe(true);
  await page.locator('#management-close').click();
  await page.evaluate((xp) => {
    const { engine } = window.__MARKET__;
    engine.state.upgrades.carts = 16;
    engine.state.xp = xp;
  }, xpForLevel(14));
  await page.locator('#manage-button').click();
  await page.locator('#management-tab-store').click();
  await page.locator('#buy-carts').click();
  await expect(page.locator('[data-upgrade="carts"]')).toContainText('20 carts');
  await expect(page.locator('#buy-carts')).toBeDisabled();
  await page.locator('#management-close').click();
  const rack = await readRack();
  expect(rack).toMatchObject({ carts: 20, rows: 3, count: 'CARTS 20/20' });
  expect(rack.width).toBeGreaterThan(startingRack.width);
  expect(rack.depth).toBeCloseTo(0.82, 4);
  expect(rack.depth).toBe(startingRack.depth);
  expect(rack.back).toBeCloseTo(7.19, 4);
  expect(rack.back).toBeCloseTo(startingRack.back, 4);
  expect(rack.left).toBeGreaterThan(5.6);
});
