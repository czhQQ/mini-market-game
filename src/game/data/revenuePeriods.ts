import type { GameState } from '../types';

type PeriodRevenue = { key: number; revenue: number };
export type RevenueRankPeriod = 'day' | 'week' | 'all';
export type RevenueRankSnapshot = Record<RevenueRankPeriod, PeriodRevenue>;
export type RevenuePeriods = Pick<RevenueRankSnapshot, 'day' | 'week'>;

const dayMs = 86_400_000;
const beijingOffsetMs = 8 * 3_600_000;

export function createRevenuePeriods(now = Date.now()): RevenuePeriods {
  const day = Math.floor((now + beijingOffsetMs) / dayMs);
  const daysSinceMonday = (((day + 3) % 7) + 7) % 7;
  return { day: { key: day, revenue: 0 }, week: { key: day - daysSinceMonday, revenue: 0 } };
}

export function readRevenuePeriods(
  value: unknown,
  total: number,
  now = Date.now(),
): RevenuePeriods {
  const current = createRevenuePeriods(now);
  if (!value || typeof value !== 'object') return current;
  const saved = value as Partial<RevenuePeriods>;
  for (const period of ['day', 'week'] as const) {
    const entry = saved[period];
    if (entry?.key === current[period].key && Number.isSafeInteger(entry.revenue))
      current[period].revenue = Math.max(0, Math.min(total, entry.revenue));
  }
  current.week.revenue = Math.max(current.week.revenue, current.day.revenue);
  return current;
}

export function recordPeriodRevenue(state: GameState, amount: number, now = Date.now()): void {
  const current = createRevenuePeriods(now);
  for (const period of ['day', 'week'] as const) {
    if (state.periodRevenue[period].key === current[period].key)
      current[period].revenue = state.periodRevenue[period].revenue;
    current[period].revenue += amount;
  }
  state.periodRevenue = current;
}

export function revenueRankSnapshot(
  state: GameState,
  bestRevenue: number,
  now = Date.now(),
): RevenueRankSnapshot {
  return {
    ...readRevenuePeriods(state.periodRevenue, state.totalEarned, now),
    all: { key: 0, revenue: Math.max(state.totalEarned, bestRevenue) },
  };
}
