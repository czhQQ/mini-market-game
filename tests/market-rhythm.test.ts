import { describe, expect, it } from 'vitest';
import { GAME_CONFIG } from '../src/game/data/gameConfig';
import {
  MARKET_RHYTHM,
  marketArrivalMultiplier,
  marketFeaturedProducts,
  marketRhythmView,
} from '../src/game/data/marketRhythm';
import { emptyItems } from '../src/game/data/products';
import { xpForLevel } from '../src/game/data/upgrades';
import { queuePosition } from '../src/game/systems/CustomerSystem';
import { GameEngine } from '../src/game/systems/GameEngine';
import { createInitialState, validateSave } from '../src/game/systems/SaveSystem';
import { applyUpgradeEffects } from '../src/game/systems/UpgradeSystem';

function establishedShop(): GameEngine {
  const state = createInitialState();
  state.upgrades.expansion = 4;
  state.upgrades.pasteMachine = 1;
  state.upgrades.corn = 1;
  state.upgrades.grillMachine = 1;
  state.upgrades.dairyMachine = 1;
  state.upgrades.wheatPlots = 1;
  state.upgrades.breadOven = 1;
  state.xp = xpForLevel(15);
  state.totalServed = 200;
  applyUpgradeEffects(state);
  return new GameEngine(state);
}

describe('automatic shop rhythm', () => {
  it('leaves the opening and older ineligible saves at ordinary customer speed', () => {
    const legacy = { ...createInitialState(), marketRhythm: undefined };
    const state = validateSave(legacy)!;
    const engine = new GameEngine(state);
    engine.marketRhythm.update(MARKET_RHYTHM.prepareMs);
    expect(state.marketRhythm.enabled).toBe(true);
    expect(state.marketRhythm.elapsedMs).toBe(0);
    expect(marketRhythmView(state)).toBeNull();
    expect(marketArrivalMultiplier(state)).toBe(1);
  });

  it('rotates its theme at the end of a complete cycle and only features it in the peak', () => {
    const engine = establishedShop();
    const { state, marketRhythm } = engine;
    marketRhythm.update(MARKET_RHYTHM.prepareMs - 1);
    expect(marketRhythmView(state)).toMatchObject({
      phase: 'preparing',
      theme: ['tomatoPaste', 'grilledCorn'],
      remainingMs: 1,
    });
    expect(marketArrivalMultiplier(state)).toBe(1);
    expect(marketFeaturedProducts(state)).toEqual([]);
    marketRhythm.update(1);
    expect(marketArrivalMultiplier(state)).toBe(1.48);
    expect(marketFeaturedProducts(state)).toEqual(['tomatoPaste', 'grilledCorn']);

    marketRhythm.update(MARKET_RHYTHM.peakMs);
    expect(marketRhythmView(state)).toMatchObject({
      phase: 'recovery',
      theme: ['tomatoPaste', 'grilledCorn'],
      lastReport: {
        theme: ['tomatoPaste', 'grilledCorn'],
        orders: 0,
        featuredUnits: 0,
        revenue: 0,
      },
    });
    expect(marketArrivalMultiplier(state)).toBe(0.35);
    expect(marketFeaturedProducts(state)).toEqual([]);
    marketRhythm.update(MARKET_RHYTHM.recoveryMs);
    expect(marketRhythmView(state)).toMatchObject({
      phase: 'preparing',
      remainingMs: MARKET_RHYTHM.prepareMs,
      theme: ['cheese', 'bread'],
    });
  });

  it('budgets at least ordinary arrival demand across a complete peak cycle', () => {
    const { state, marketRhythm } = establishedShop();
    const phaseDurations = [
      MARKET_RHYTHM.prepareMs,
      MARKET_RHYTHM.peakMs,
      MARKET_RHYTHM.recoveryMs,
    ];
    let arrivalDemand = 0;
    for (const duration of phaseDurations) {
      arrivalDemand += duration * marketArrivalMultiplier(state);
      marketRhythm.update(duration);
    }
    expect(arrivalDemand).toBeGreaterThanOrEqual(phaseDurations.reduce<number>((a, b) => a + b, 0));
  });

  it('restores the exact theme order and unfinished totals, and respects a saved opt-out', () => {
    const engine = establishedShop();
    engine.marketRhythm.update(MARKET_RHYTHM.prepareMs + 500);
    engine.state.marketRhythm.theme.reverse();
    engine.state.marketRhythm.peakTotals = { orders: 2, revenue: 80, featuredUnits: 4 };
    const restored = new GameEngine(validateSave(engine.snapshot())!);
    expect(restored.state.marketRhythm).toEqual(engine.state.marketRhythm);
    expect(marketFeaturedProducts(restored.state)).toEqual(['grilledCorn', 'tomatoPaste']);
    restored.marketRhythm.setEnabled(false);
    const optedOut = new GameEngine(validateSave(restored.snapshot())!);
    optedOut.marketRhythm.update(MARKET_RHYTHM.prepareMs);
    expect(marketRhythmView(optedOut.state)).toBeNull();
    expect(marketArrivalMultiplier(optedOut.state)).toBe(1);
    optedOut.marketRhythm.setEnabled(true);
    expect(marketRhythmView(optedOut.state)?.remainingMs).toBe(MARKET_RHYTHM.prepareMs);
  });

  it('freezes the phase while an optional rush is running', () => {
    const engine = establishedShop();
    engine.state.shelves.egg = 1;
    engine.marketRhythm.update(MARKET_RHYTHM.prepareMs - 750);
    expect(engine.rush.start('gentle')).toBe(true);
    expect(marketRhythmView(engine.state)).toBeNull();
    expect(marketArrivalMultiplier(engine.state)).toBe(1);
    engine.update(1000);
    expect(engine.state.rush.remainingMs).toBe(89_000);
    expect(engine.state.marketRhythm.elapsedMs).toBe(MARKET_RHYTHM.prepareMs - 750);
    engine.rush.update(89_000);
    engine.update(750);
    expect(marketRhythmView(engine.state)?.phase).toBe('peak');
  });

  it('reports only paid checkout traffic, keeping unrelated receipts out of the peak', () => {
    const engine = establishedShop();
    const { state, marketRhythm } = engine;
    marketRhythm.update(MARKET_RHYTHM.prepareMs + MARKET_RHYTHM.peakMs - 50);
    state.player = { ...GAME_CONFIG.cashierSpot };
    state.customers = [
      {
        ...queuePosition(0),
        id: 1,
        state: 'QUEUEING',
        targetProduct: 'tomatoPaste',
        targetQuantity: 2,
        basket: { ...emptyItems(), tomatoPaste: 2, egg: 1 },
        waitTime: 0,
        color: 0,
        path: [],
      },
    ];
    state.checkoutProgress = 950;
    expect(engine.economy.earn(400)).toBe(true);
    engine.update(50);
    expect(state.totalEarned).toBe(437);
    expect(state.cashStacks.store.amount).toBe(37);
    expect(marketRhythmView(state)?.lastReport).toEqual({
      theme: ['tomatoPaste', 'grilledCorn'],
      orders: 1,
      featuredUnits: 2,
      revenue: 37,
    });
    expect(validateSave(engine.snapshot())?.marketRhythm.lastReport).toEqual(
      state.marketRhythm.lastReport,
    );
  });
});
