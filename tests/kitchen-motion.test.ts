import { describe, expect, it } from 'vitest';
import {
  cornFlipAmount,
  cornGlaze,
  honeyBrushTip,
  kitchenCookingProgress,
  ovenDoorOpen,
  ovenTrayOut,
} from '../src/game/rendering/world/kitchenMotion';
import { createInitialState } from '../src/game/systems/SaveSystem';

describe('kitchen animation timing', () => {
  it('dips the brush in the honey, sweeps across the corn, and puts it away before the flip', () => {
    expect(honeyBrushTip(0)).toBeNull();
    const dipped = honeyBrushTip(0.08)!;
    const raised = honeyBrushTip(0.15)!;
    expect(dipped[0]).toBeCloseTo(0.34);
    expect(raised[1]).toBeGreaterThan(dipped[1]);
    expect(honeyBrushTip(0.265)![0]).toBeLessThan(honeyBrushTip(0.205)![0]);
    expect(cornGlaze(0.2)).toBe(0);
    expect(cornGlaze(0.3)).toBe(1);
    expect(honeyBrushTip(0.52)).toBeNull();
    expect(cornFlipAmount(0.265)).toBe(0);
  });

  it('turns corn midway and leaves the browned side up through the end of the batch', () => {
    expect(cornFlipAmount(0.42)).toBe(0);
    expect(cornFlipAmount(0.52)).toBeCloseTo(0.5);
    expect(cornFlipAmount(0.62)).toBe(1);
  });

  it('keeps the oven door open while the tray slides, closed while it bakes', () => {
    expect(ovenTrayOut(0)).toBe(1);
    expect(ovenTrayOut(0.5)).toBe(0);
    expect(ovenTrayOut(1)).toBe(1);
    expect(ovenDoorOpen(0.5)).toBe(0);
    for (let step = 0; step <= 100; step++) {
      const progress = step / 100;
      if (ovenTrayOut(progress) > 0 && ovenTrayOut(progress) < 1)
        expect(ovenDoorOpen(progress)).toBeCloseTo(1);
    }
  });

  it('tracks each station and the player separately, and stops once a finished batch is waiting', () => {
    const state = createInitialState();
    state.hotFood.chefs.grilledCorn.job = { dish: 'grilledCorn', quantity: 2, remainingMs: 3000 };
    state.hotFood.manualJob = { dish: 'tomatoCheeseToast', quantity: 4, remainingMs: 1750 };
    expect(kitchenCookingProgress(state, 'grilledCorn', 'chef')).toBe(0.5);
    expect(kitchenCookingProgress(state, 'grilledCorn', 'player')).toBeNull();
    expect(kitchenCookingProgress(state, 'tomatoCheeseToast', 'player')).toBe(0.75);
    expect(kitchenCookingProgress(state, 'tomatoCheeseToast', 'chef')).toBeNull();
    state.hotFood.chefs.grilledCorn.job.remainingMs = 0;
    expect(kitchenCookingProgress(state, 'grilledCorn', 'chef')).toBeNull();
  });
});
