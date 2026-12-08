import { afterEach, describe, expect, it, vi } from 'vitest';
import { revenueRankSnapshot } from '../src/game/data/revenuePeriods';
import { EconomySystem } from '../src/game/systems/EconomySystem';
import { createInitialState, validateSave } from '../src/game/systems/SaveSystem';

afterEach(() => vi.useRealTimers());

describe('period revenue for the leaderboard', () => {
  it('counts a checkout once and rolls over at midnight and Monday in Beijing', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-03T15:59:59Z'));
    const state = createInitialState();
    const ledger = new EconomySystem(state);
    expect(ledger.deposit('store', 24)).toBe(true);
    expect(ledger.collect('store')).toBe(24);
    expect(ledger.spend(15)).toBe(true);
    expect(ledger.recover(5)).toBe(true);
    const first = revenueRankSnapshot(state, 0);
    expect(first.day.revenue).toBe(24);
    expect(first.week.revenue).toBe(24);

    vi.setSystemTime(new Date('2026-12-03T16:00:01Z'));
    expect(ledger.earn(225)).toBe(true);
    const next = revenueRankSnapshot(state, 0);
    expect(next.day).toEqual({ key: first.day.key + 1, revenue: 225 });
    expect(next.week).toEqual({ key: first.week.key, revenue: 249 });

    vi.setSystemTime(new Date('2026-12-06T16:00:01Z'));
    const monday = revenueRankSnapshot(state, 0);
    expect(monday.day.revenue).toBe(0);
    expect(monday.week).toEqual({ key: first.week.key + 7, revenue: 0 });
    expect(monday.all.revenue).toBe(249);
  });

  it('keeps lifetime revenue from legacy saves out of new periods and restores valid daily revenue', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-04T04:00:00Z'));
    let state = validateSave({ version: 2, totalEarned: 1_900 })!;
    expect(revenueRankSnapshot(state, 2_000)).toMatchObject({
      all: { revenue: 2_000 },
      day: { revenue: 0 },
      week: { revenue: 0 },
    });
    expect(new EconomySystem(state).earn(145)).toBe(true);
    state = validateSave(JSON.parse(JSON.stringify(state)))!;
    expect(revenueRankSnapshot(state, 2_000)).toMatchObject({
      all: { revenue: 2_045 },
      day: { revenue: 145 },
      week: { revenue: 145 },
    });
    const corrupted = {
      ...state,
      periodRevenue: {
        ...state.periodRevenue,
        day: { ...state.periodRevenue.day, revenue: Infinity },
      },
    };
    expect(validateSave(corrupted)?.periodRevenue.day.revenue).toBe(0);
  });
});
