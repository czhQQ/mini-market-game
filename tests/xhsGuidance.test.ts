import { describe, expect, it } from 'vitest';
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
});
