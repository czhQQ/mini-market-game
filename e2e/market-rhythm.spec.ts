import { expect, test } from '@playwright/test';
import { MARKET_PEAK_END, MARKET_RHYTHM } from '../src/game/data/marketRhythm';
import { xpForLevel } from '../src/game/data/upgrades';

test.use({ viewport: { width: 320, height: 740 }, hasTouch: true });

test('opens the peak forecast, guides stocking, and remembers the rhythm switch', async ({
  page,
}) => {
  await page.goto('./?debug=true&lang=en');
  await page.waitForFunction(() => window.__MARKET__?.ready);
  const notice = page.locator('#market-rhythm-notice');
  await expect(notice).toBeHidden();

  await page.evaluate(
    ({ xp, elapsedMs }) => {
      const { engine } = window.__MARKET__;
      const { state } = engine;
      Object.assign(state, {
        xp,
        totalServed: 275,
        money: 100_000,
        safePause: true,
        tutorialStep: 6,
      });
      for (let index = 0; index < 3; index++) engine.purchaseUpgrade('expansion');
      for (const id of ['corn', 'pasteMachine', 'grillMachine'] as const)
        engine.purchaseUpgrade(id);
      state.marketRhythm.theme = ['tomatoPaste', 'grilledCorn'];
      state.marketRhythm.elapsedMs = elapsedMs;
      state.shelves.tomatoPaste = 2;
      state.machines.paste.output = 8;
    },
    { xp: xpForLevel(15), elapsedMs: MARKET_RHYTHM.prepareMs - MARKET_RHYTHM.previewMs + 50 },
  );

  await expect(notice).toHaveAttribute('data-phase', 'forecast');
  await expect(notice.getByText('Peak forecast')).toBeVisible();
  await notice.tap();
  const panel = page.locator('#market-rhythm-card');
  await expect(panel.getByText('Next peak', { exact: true })).toBeVisible();
  const cans = panel.locator('[data-market-stock="tomatoPaste"]');
  await expect(cans.locator('[data-market-shelf]')).toHaveText('2/12');
  await expect(cans.locator('[data-market-source]')).toHaveText('8');
  const bounds = await panel.boundingBox();
  expect(bounds?.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(320);
  await cans.getByRole('button', { name: 'Show route for Tomato can' }).tap();
  await expect(page.locator('#management-dialog')).not.toBeVisible();
  await expect(page.locator('#goal-guide')).toBeVisible();

  await page.evaluate((elapsedMs) => {
    const state = window.__MARKET__.engine.state;
    state.marketRhythm.elapsedMs = elapsedMs;
    state.marketRhythm.lastReport = {
      theme: ['tomatoPaste', 'grilledCorn'],
      orders: 21,
      featuredUnits: 18,
      revenue: 820,
    };
  }, MARKET_PEAK_END + 50);
  await expect(notice).toHaveAttribute('data-phase', 'summary');
  await notice.tap();
  await expect(panel.getByText('Restocking break')).toBeVisible();
  await expect(panel.getByText('$820', { exact: true })).toBeVisible();
  const toggle = panel.getByRole('switch', { name: 'Automatic peaks' });
  await toggle.tap();
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await expect(panel.getByText('$820', { exact: true })).toBeVisible();
  await page.reload();
  await page.waitForFunction(() => window.__MARKET__?.ready);
  await page.locator('#manage-button').tap();
  await page.locator('#management-tab-goals').tap();
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await toggle.tap();
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  await expect(panel.getByText('Next peak', { exact: true })).toBeVisible();
});
