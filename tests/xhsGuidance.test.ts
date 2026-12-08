import { describe, expect, it } from 'vitest';
import { emptyItems } from '../src/game/data/products';
import { GameEngine } from '../src/game/systems/GameEngine';
import { XhsGuidance } from '../src/platform/xhsGuidance';

describe('Xiaohongshu goal tips', () => {
  it('uses a loaded save as the baseline and expires brief tutorial completion guidance', () => {
    const { state } = new GameEngine();
    state.tutorialStep = 5;
    const hints = new XhsGuidance();
    expect(hints.update(state, 0, true)).toBeUndefined();
    state.tutorialStep = 6;
    expect(hints.update(state, 100, true)?.title).toBe('新手教学完成');
    expect(hints.update(state, 20_099, true)?.title).toBe('新手教学完成');
    expect(hints.update(state, 20_100, true)).toBeUndefined();
    state.totalServed = 10;
    expect(new XhsGuidance().update(state, 0, true)).toBeUndefined();
  });

  it('holds unlock tips until the player returns and does not repeat them', () => {
    const engine = new GameEngine();
    const { state } = engine;
    state.tutorialStep = 6;
    state.money = 2000;
    const hints = new XhsGuidance();
    expect(hints.update(state, 0, true)).toBeUndefined();
    expect(engine.purchaseUpgrade('corn')).toBe(true);
    expect(hints.update(state, 50, false)).toBeUndefined();
    expect(hints.update(state, 25_000, false)).toBeUndefined();
    expect(hints.update(state, 26_000, true)?.title).toMatch(/^解锁新商品/);
    expect(hints.update(state, 45_999, true)?.title).toMatch(/^解锁新商品/);
    expect(hints.update(state, 46_000, true)).toBeUndefined();
    expect(hints.update(state, 48_000, true)).toBeUndefined();
  });

  it('clears new milestone guidance when the pending reward has already been claimed', () => {
    const engine = new GameEngine();
    const { state } = engine;
    state.tutorialStep = 6;
    const hints = new XhsGuidance();
    hints.update(state, 0, true);
    state.totalServed = 1;
    expect(hints.update(state, 100, false)).toBeUndefined();
    expect(engine.career.claimMilestone('first-sale')).toBe(true);
    expect(hints.update(state, 1000, true)).toBeUndefined();
  });

  it('shows where to hire the first cashier for 20 seconds after the ten-order reward', () => {
    const engine = new GameEngine();
    const { state } = engine;
    state.tutorialStep = 6;
    state.totalServed = 10;
    expect(engine.career.claimMilestone('first-sale')).toBe(true);
    const hints = new XhsGuidance();
    expect(hints.update(state, 0, false)).toBeUndefined();
    expect(engine.career.claimMilestone('ten-orders')).toBe(true);
    expect(hints.update(state, 100, false)).toBeUndefined();
    const tip = hints.update(state, 25_000, true);
    expect(tip?.title).toBe('雇用第一位收银员');
    expect(tip?.detail).toContain('「经营 → 员工」花 $220');
    expect(hints.update(state, 44_999, true)).toBe(tip);
    expect(hints.update(state, 45_000, true)).toBeUndefined();
  });

  it.each([
    [0, 5],
    [4, 6],
  ])(
    'explains that Ava left when the order expired with %i goods at the table',
    (goods, tutorialStep) => {
      const { state } = new GameEngine();
      state.tutorialStep = tutorialStep;
      const order = state.career.avaOrders;
      order.active = { id: 'kitchen-prep', remainingMs: 1, reserved: emptyItems() };
      const hints = new XhsGuidance();
      expect(hints.update(state, 0, true)).toBeUndefined();

      order.active = null;
      order.lastResult = {
        id: 'kitchen-prep',
        status: 'expired',
        recoverable: { ...emptyItems(), tomatoPaste: goods },
      };
      expect(hints.update(state, 50, false)).toBeUndefined();
      state.totalServed = 1;
      expect(hints.update(state, 100, false)).toBeUndefined();
      const tip = hints.update(state, 30_000, true);
      expect(tip?.title).toMatch(/Ava.*left/);
      expect(tip?.detail).toContain('failed');
      expect(tip?.detail).toContain('$0');
      expect(/reclaim/i.test(tip?.detail ?? '')).toBe(goods > 0);
      expect(hints.update(state, 49_999, true)).toBe(tip);
      expect(hints.update(state, 50_000, true)).toBeUndefined();
    },
  );
});
