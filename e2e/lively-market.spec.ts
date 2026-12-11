import { GAME_CONFIG } from '../src/game/data/gameConfig';
import { HOT_FOOD_SHELVES, KITCHEN_LAYOUT, KITCHEN_STATIONS } from '../src/game/data/kitchenLayout';
import { expect, test } from '@playwright/test';
import type { CustomerData } from '../src/game/types';

test('rush-hour countdown runs behind Pause, reward and audio settings survive reload', async ({
  page,
}) => {
  await page.goto('./?debug=true');
  await page.waitForFunction(() => window.__MARKET__?.ready);
  await page.evaluate(() => {
    window.__MARKET__.engine.state.totalServed = 10;
    window.__MARKET__.engine.state.shelves.tomato = 12;
  });
  await page.getByRole('button', { name: 'Manage market' }).click();
  await page.locator('#management-tab-goals').click();
  await page.getByRole('button', { name: 'Start rush hour', exact: true }).click();
  await expect(page.locator('#management-dialog')).not.toBeVisible();
  await expect(page.locator('#rush-status')).toContainText('0/6 orders');
  await page.getByRole('button', { name: 'Pause game', exact: true }).click();
  const before = await page.evaluate(() => window.__MARKET__.engine.snapshot());
  await page.keyboard.down('d');
  await expect
    .poll(() => page.evaluate(() => window.__MARKET__.engine.state.rush.remainingMs))
    .toBeLessThan(before.rush.remainingMs - 300);
  expect(await page.evaluate(() => window.__MARKET__.engine.state.player)).toEqual(before.player);
  await page.keyboard.up('d');
  await page.getByRole('button', { name: 'Back to the market' }).click();
  await page.getByRole('button', { name: 'Open settings' }).click();
  await page.locator('#effects-volume').fill('25');
  await page.locator('#music-volume').fill('0');
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await page.reload();
  await page.waitForFunction(() => window.__MARKET__?.ready);
  const result = await page.evaluate(() => {
    const { engine, setPaused } = window.__MARKET__;
    setPaused(true);
    const before = engine.state.xp;
    engine.state.totalServed += 8;
    engine.rush.update(50);
    return {
      xp: engine.state.xp - before,
      effects: engine.state.effectsVolume,
      music: engine.state.musicVolume,
      rush: engine.state.rush,
    };
  });
  expect(result).toMatchObject({ xp: 75, effects: 0.25, music: 0, rush: { result: 'won' } });
});

test('two dedicated kitchen worktables and cooks render in the expanded store', async ({
  page,
}) => {
  await page.goto('./?debug=true');
  await page.waitForFunction(() => window.__MARKET__?.ready);
  const result = await page.evaluate((kitchenSpot) => {
    const { engine, world, setPaused } = window.__MARKET__;
    setPaused(true);
    engine.state.money = 16000;
    engine.state.xp = 19000;
    engine.state.totalServed = 260;
    for (let area = 0; area < 4; area++) engine.purchaseUpgrade('expansion');
    engine.purchaseUpgrade('corn');
    engine.purchaseUpgrade('beehives');
    engine.purchaseUpgrade('grillMachine');
    engine.purchaseUpgrade('pasteMachine');
    engine.purchaseUpgrade('wheatPlots');
    engine.purchaseUpgrade('breadOven');
    engine.purchaseUpgrade('dairyMachine');
    engine.state.player = kitchenSpot;
    engine.state.hotFood.stock.grilledCorn = 4;
    engine.state.hotFood.stock.tomatoCheeseToast = 2;
    engine.state.shelves.corn = 12;
    engine.state.shelves.honey = 12;
    const empty = Object.fromEntries(Object.keys(engine.state.inventory).map((id) => [id, 0]));
    engine.state.customers = [0, 70000, 110000].map(
      (patienceElapsed, index) =>
        ({
          id: index + 1,
          x: 1140,
          y: 285 + index * 34,
          state: 'WAITING_FOR_PRODUCT',
          targetProduct: 'corn',
          targetQuantity: 2,
          basket: { ...empty },
          color: 0x739ebd,
          waitTime: 0,
          patienceElapsed,
          path: [],
        }) as CustomerData,
    );
    for (let frame = 0; frame < 100; frame++) world.update(engine.state, frame * 40, 40);
    document.querySelector<HTMLElement>('#pause-overlay')!.style.display = 'none';
    document.querySelector<HTMLElement>('#debug-panel')!.hidden = true;
    return {
      moods: [0, 1, 2].map(
        (i) => world.scene.getObjectByName('label:customer:' + i + ':patience')!.visible,
      ),
      annex: world.scene.getObjectByName('open-kitchen-annex')?.visible,
      section: world.scene.getObjectByName('label:hot-food:section')?.userData.worldLabel.text,
      shelves: ['grilledCorn', 'tomatoCheeseToast'].map((dish) => {
        const shelf = world.scene.getObjectByName(`hot-food-shelf:${dish}`)!;
        const sign = world.scene.getObjectByName(`label:hot-food:shelf:${dish}`)!;
        return { visible: shelf.visible, x: shelf.position.x, name: sign.userData.worldLabel.text };
      }),
      worktables: ['grilledCorn', 'tomatoCheeseToast'].map(
        (dish) => world.scene.getObjectByName(`kitchen-worktable:${dish}`)?.visible,
      ),
      separateGrill: !!world.scene.getObjectByName('machine-grill'),
      separateShelf: !!world.scene.getObjectByName('shelf-grilledCorn')?.visible,
      shadows: world.renderer.shadowMap.enabled,
    };
  }, KITCHEN_LAYOUT.playerSpot);
  expect(result.moods).toEqual([false, false, false]);
  expect(result).toMatchObject({
    annex: true,
    section: 'Hot food',
    worktables: [true, true],
    separateGrill: false,
    separateShelf: false,
  });
  expect(result.shelves.map((shelf) => ({ visible: shelf.visible, name: shelf.name }))).toEqual([
    { visible: true, name: 'Grilled corn shelf' },
    { visible: true, name: 'Toast shelf' },
  ]);
  expect(result.shelves[1].x - result.shelves[0].x).toBeGreaterThan(1.5);
  expect(result.shadows).toBe(false);
  await page.evaluate(() => window.__MARKET__.setPaused(false));
  await page.locator('#hot-food-action').click();
  const kitchen = page.locator('#hot-food-dialog');
  await expect(kitchen.getByRole('heading', { name: 'Open kitchen' })).toBeVisible();
  await expect(kitchen.locator('[data-find-worktable]')).toHaveCount(2);
  await kitchen.locator('[data-find-worktable="grilledCorn"]').click();
  await expect(page.locator('#goal-guide')).toContainText('Corn worktable');
  await page.evaluate((spot) => {
    window.__MARKET__.engine.state.player = spot;
  }, KITCHEN_STATIONS.grilledCorn.playerSpot);
  await expect(page.locator('#hot-food-action')).toContainText('Corn worktable');
  await page.locator('#hot-food-action').click();
  await expect(kitchen.getByRole('heading', { name: 'Corn worktable' })).toBeVisible();
  await expect(kitchen.getByRole('heading', { name: 'Honey-grilled corn' })).toBeVisible();
  await expect(kitchen.locator('[data-hot-food-staged="honey"]')).toHaveText('0/4');
  await expect(kitchen.locator('[data-hot-food-route="honey"]')).toBeVisible();
  await kitchen.locator('[data-hire-chef="grilledCorn"]').click();
  await kitchen.locator('[data-chef-target="4"]').click();
  await expect(kitchen.locator('[data-chef-status]')).toHaveText('Stock target reached');
  await expect(kitchen.locator('[data-hot-food-cook="tomatoCheeseToast"]')).toHaveCount(0);
  await kitchen.locator('#hot-food-close').click();

  await page.evaluate((spot) => {
    window.__MARKET__.engine.state.player = spot;
  }, KITCHEN_STATIONS.tomatoCheeseToast.playerSpot);
  await expect(page.locator('#hot-food-action')).toContainText('Toast worktable');
  await page.locator('#hot-food-action').click();
  await expect(kitchen.getByRole('heading', { name: 'Toast worktable' })).toBeVisible();
  await kitchen.locator('[data-hire-chef="tomatoCheeseToast"]').click();
  await expect(kitchen.locator('[data-chef-target="2"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(kitchen.locator('[data-chef-status]')).toHaveText('Stock target reached');
  await expect(kitchen.locator('[data-hot-food-cook="grilledCorn"]')).toHaveCount(0);
  await kitchen.locator('#hot-food-close').click();

  await expect
    .poll(() =>
      page.evaluate(() =>
        ['grilledCorn', 'tomatoCheeseToast'].map(
          (dish) => window.__MARKET__.world.scene.getObjectByName(`kitchen-chef:${dish}`)?.visible,
        ),
      ),
    )
    .toEqual([true, true]);
  const motion = await page.evaluate(() => {
    const { engine, world, setPaused } = window.__MARKET__;
    setPaused(true);
    const { state } = engine;
    const corn = world.scene.getObjectByName('kitchen-corn-turning')!;
    const brush = world.scene.getObjectByName('kitchen-honey-brush')!;
    const tongs = world.scene.getObjectByName('kitchen-grill-tongs')!;
    const door = world.scene.getObjectByName('kitchen-oven-door')!;
    const tray = world.scene.getObjectByName('kitchen-oven-tray')!;
    const hand = (dish: string, joint: string) => {
      const member = world.scene.getObjectByName(`kitchen-chef:${dish}`)!.getObjectByName(joint)!;
      return member.getWorldPosition(member.position.clone()).toArray();
    };
    const render = (cornProgress: number, toastProgress: number, time: number) => {
      state.hotFood.chefs.grilledCorn.job = {
        dish: 'grilledCorn',
        quantity: 2,
        remainingMs: 6000 * (1 - cornProgress),
      };
      state.hotFood.chefs.tomatoCheeseToast.job = {
        dish: 'tomatoCheeseToast',
        quantity: 2,
        remainingMs: 7000 * (1 - toastProgress),
      };
      world.update(state, time, 16);
      return {
        corn: corn.rotation.x,
        brushVisible: brush.visible,
        brushX: brush.position.x,
        brushGrip: brush.localToWorld(brush.position.clone().set(0, 0.17, 0)).toArray(),
        tongsVisible: tongs.visible,
        door: door.rotation.x,
        tray: tray.position.z,
        cornHand: hand('grilledCorn', 'KitchenHandL'),
        toastHand: hand('tomatoCheeseToast', 'KitchenHandR'),
      };
    };
    return {
      loading: render(0.1, 0.08, 600),
      brushing: render(0.25, 0.25, 1500),
      cooking: render(0.52, 0.5, 3500),
      plating: render(0.7, 0.94, 6400),
    };
  });
  expect(motion.loading.corn).toBeCloseTo(0);
  expect(motion.loading.brushVisible).toBe(true);
  expect(motion.brushing.brushVisible).toBe(true);
  expect(motion.brushing.brushX).toBeLessThan(motion.loading.brushX - 0.3);
  motion.brushing.brushGrip.forEach((coordinate, index) => {
    expect(coordinate).toBeCloseTo(motion.brushing.cornHand[index]);
  });
  expect(motion.brushing.tongsVisible).toBe(false);
  expect(motion.cooking.corn).toBeGreaterThan(0.8);
  expect(motion.cooking.brushVisible).toBe(false);
  expect(motion.cooking.tongsVisible).toBe(true);
  expect(motion.plating.corn).toBeCloseTo(Math.PI);
  expect(motion.loading.door).toBeGreaterThan(1);
  expect(motion.cooking.door).toBeCloseTo(0);
  expect(motion.plating.door).toBeGreaterThan(1);
  expect(motion.loading.tray - motion.cooking.tray).toBeGreaterThan(0.2);
  expect(motion.plating.tray - motion.cooking.tray).toBeGreaterThan(0.2);
  expect(motion.cooking.cornHand[1] - motion.loading.cornHand[1]).toBeGreaterThan(0.08);
  expect(motion.plating.toastHand[1] - motion.cooking.toastHand[1]).toBeGreaterThan(0.1);
  await page.screenshot({ path: 'test-results/lively-kitchen.png' });

  await page.evaluate((spot) => {
    const { engine, setPaused } = window.__MARKET__;
    engine.state.hotFood.chefs.grilledCorn.job = null;
    engine.state.hotFood.chefs.tomatoCheeseToast.job = null;
    engine.state.hotFood.ready.tomatoCheeseToast = 2;
    engine.state.player = spot;
    setPaused(false);
  }, KITCHEN_STATIONS.tomatoCheeseToast.playerSpot);
  await page.locator('#hot-food-action').click();
  await kitchen.getByRole('button', { name: 'Pick up finished food' }).click();
  await expect(kitchen).not.toBeVisible();
  await expect(page.locator('#goal-guide')).toContainText('Toast shelf');
  await expect(page.locator('#hot-food-action')).toContainText('Toast shelf · ×2');
  const pickup = await page.evaluate(() => {
    const { engine, world } = window.__MARKET__;
    const player = world.scene.getObjectByName('player-character');
    return {
      tray: engine.state.hotFood.playerTray,
      display: engine.state.hotFood.stock.tomatoCheeseToast,
      isCarrying: player?.getObjectByName('carried-hot-food')?.visible,
    };
  });
  expect(pickup).toEqual({
    tray: { dish: 'tomatoCheeseToast', quantity: 2 },
    display: 2,
    isCarrying: true,
  });
  await page.evaluate((spot) => {
    window.__MARKET__.engine.state.player = spot;
  }, HOT_FOOD_SHELVES.grilledCorn.stockSpot);
  await expect(page.locator('#hot-food-action')).toContainText('Toast shelf · ×2');
  await page.evaluate((spot) => {
    window.__MARKET__.engine.state.player = spot;
  }, HOT_FOOD_SHELVES.tomatoCheeseToast.stockSpot);
  await expect(page.locator('#hot-food-action')).toContainText('Stock hot food ×2');
  await page.locator('#hot-food-action').click();
  const stocked = await page.evaluate(() => {
    const { hotFood } = window.__MARKET__.engine.state;
    return { tray: hotFood.playerTray, display: hotFood.stock.tomatoCheeseToast };
  });
  expect(stocked).toEqual({ tray: null, display: 4 });

  await page.evaluate((spot) => {
    const { state } = window.__MARKET__.engine;
    state.unlockedProducts = state.unlockedProducts.filter((product) => product !== 'honey');
    state.hotFood.ready.grilledCorn = 2;
    state.player = spot;
  }, KITCHEN_STATIONS.grilledCorn.playerSpot);
  await page.locator('#hot-food-action').click();
  await expect(kitchen.getByText('Unlock the beehive to make honey-grilled corn.')).toBeVisible();
  await expect(kitchen.locator('[data-hot-food-cook="grilledCorn"]')).toHaveCount(0);
  await kitchen.getByRole('button', { name: 'Pick up finished food' }).click();
  await expect(page.locator('#hot-food-action')).toContainText('Grilled corn shelf · ×2');
});

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
]) {
  test(`customer emojis stay small and appear only for service events at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto('./?debug=true');
    await page.waitForFunction(() => window.__MARKET__?.ready);
    const reactions = await page.evaluate((queueSpot) => {
      const { engine, world, setPaused } = window.__MARKET__;
      setPaused(true);
      const empty = { ...engine.state.inventory };
      const customer: CustomerData = {
        id: 1,
        x: 260,
        y: 535,
        state: 'ENTERING',
        targetProduct: 'tomato',
        targetQuantity: 1,
        basket: { ...empty },
        color: 0x739ebd,
        waitTime: 0,
        path: [],
        patienceElapsed: 110000,
      };
      engine.state.customers = [customer];
      engine.state.player = { x: 300, y: 600 };
      const snapshot = () => {
        world.update(engine.state, 0, 50);
        const face = world.scene.getObjectByName('label:customer:0:patience')!;
        return {
          visible: face.visible,
          text: face.userData.worldLabel.text as string,
          width: face.scale.x,
          height: face.scale.y,
        };
      };
      const normal = ['ENTERING', 'MOVING_TO_SHELF', 'QUEUEING', 'SECOND_QUEUEING', 'PAYING'].map(
        (state) => {
          customer.state = state as CustomerData['state'];
          return snapshot();
        },
      );
      customer.state = 'WAITING_FOR_PRODUCT';
      engine.state.shelves.tomato = 0;
      const missing = snapshot();
      const thoughtVisible = world.scene.getObjectByName('customer:0:thought')!.visible;
      engine.state.shelves.tomato = 2;
      const restocked = snapshot();
      customer.state = 'QUEUEING';
      customer.checkoutWaitElapsed = 29999;
      const shortWait = snapshot();
      customer.checkoutWaitElapsed = 30000;
      const longWait = snapshot();
      customer.state = 'SECOND_QUEUEING';
      const secondWait = snapshot();
      customer.state = 'QUEUEING';
      customer.x = queueSpot.x;
      customer.y = queueSpot.y;
      customer.basket.tomato = 1;
      engine.state.cashier = true;
      engine.checkout.update(4500);
      const purchased = snapshot();
      customer.waitTime = 2200;
      const expired = snapshot();
      customer.unhappy = true;
      customer.waitTime = 0;
      const walkout = snapshot();
      customer.state = 'WAITING_FOR_PRODUCT';
      customer.x = 260;
      customer.y = 535;
      customer.basket = { ...empty };
      engine.state.shelves.tomato = 0;
      for (let frame = 0; frame < 60; frame++) world.update(engine.state, 0, 50);
      document.querySelector<HTMLElement>('#pause-overlay')!.style.display = 'none';
      document.querySelector<HTMLElement>('#debug-panel')!.hidden = true;
      return {
        normal,
        missing,
        thoughtVisible,
        restocked,
        shortWait,
        longWait,
        secondWait,
        purchased,
        expired,
        walkout,
      };
    }, GAME_CONFIG.queueStart);
    for (const reaction of [
      ...reactions.normal,
      reactions.restocked,
      reactions.shortWait,
      reactions.expired,
      reactions.walkout,
    ])
      expect(reaction.visible).toBe(false);
    expect(reactions.thoughtVisible).toBe(true);
    expect(reactions.missing).toMatchObject({ visible: true, text: '😕' });
    expect(reactions.longWait).toMatchObject({ visible: true, text: '😠' });
    expect(reactions.secondWait).toMatchObject({ visible: true, text: '😠' });
    expect(reactions.purchased).toMatchObject({ visible: true, text: '🙂' });
    for (const reaction of [reactions.missing, reactions.longWait, reactions.purchased]) {
      expect(reaction.width).toBeLessThanOrEqual(0.14);
      expect(reaction.height).toBeLessThanOrEqual(0.14);
    }
    await page.screenshot({ path: `test-results/customer-reactions-${viewport.width}.png` });
  });
}

test('phone controls have large targets, a dead zone, multi-touch sprint and rotation recovery', async ({
  browser,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Real multitouch is sent through Chromium CDP.');
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  try {
    await page.goto(`${test.info().project.use.baseURL}?debug=true`);
    await page.waitForFunction(() => window.__MARKET__?.ready);
    await page.evaluate(() => {
      document.querySelector<HTMLElement>('#debug-panel')!.style.display = 'none';
    });
    await expect(page.locator('#sprint-button')).toBeVisible();
    await page.locator('#toolbar-toggle').click();
    for (const button of await page.locator('.toolbar button:visible').all()) {
      const box = (await button.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
    await page.locator('#toolbar-toggle').click();
    const box = (await page.locator('#joystick').boundingBox())!;
    const sprint = (await page.locator('#sprint-button').boundingBox())!;
    const center = { x: box.x + box.width / 2, y: box.y + box.height / 2, id: 1 };
    const client = await context.newCDPSession(page);
    const before = await page.evaluate(() => ({ ...window.__MARKET__.engine.state.player }));
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [center] });
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ ...center, x: center.x + 2 }],
    });
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => window.__MARKET__.engine.state.player)).toEqual(before);
    const move = { ...center, x: center.x + 35 };
    await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [move] });
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [move, { x: sprint.x + 30, y: sprint.y + 25, id: 2 }],
    });
    await expect
      .poll(() => page.evaluate(() => window.__MARKET__.engine.state.sprinting))
      .toBe(true);
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [move] });
    await expect
      .poll(() => page.evaluate(() => window.__MARKET__.engine.state.sprinting))
      .toBe(false);
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(page.locator('#joystick')).not.toHaveClass(/active/);
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const stopped = await page.evaluate(() => ({ ...window.__MARKET__.engine.state.player }));
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => window.__MARKET__.engine.state.player)).toEqual(stopped);
    await page.screenshot({ path: 'test-results/lively-phone-landscape.png' });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => {
      window.__MARKET__.engine.state.totalServed = 10;
      window.__MARKET__.engine.state.shelves.tomato = 12;
    });
    await page.getByRole('button', { name: 'Manage market' }).click();
    await page.locator('#management-tab-goals').click();
    await page.getByRole('button', { name: 'Start rush hour', exact: true }).click();
    await expect(page.locator('#rush-status')).toBeVisible();
    await page.screenshot({ path: 'test-results/lively-phone-portrait.png' });
  } finally {
    await context.close();
  }
});
