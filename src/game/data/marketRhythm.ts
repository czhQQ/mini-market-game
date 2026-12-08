import type {
  GameState,
  MarketRhythmReport,
  MarketRhythmState,
  MarketRhythmTotals,
  ProductId,
} from '../types';
import { playerLevel } from './upgrades';

export const MARKET_RHYTHM = {
  prepareMs: 120_000,
  previewMs: 20_000,
  peakMs: 75_000,
  recoveryMs: 60_000,
} as const;

export const MARKET_PEAK_END = MARKET_RHYTHM.prepareMs + MARKET_RHYTHM.peakMs;
export const MARKET_CYCLE_END = MARKET_PEAK_END + MARKET_RHYTHM.recoveryMs;

const themes: readonly (readonly ProductId[])[] = [
  ['tomatoPaste', 'grilledCorn'],
  ['cheese', 'bread'],
  ['groundCoffee', 'jam'],
  ['carrotJuice', 'corn', 'egg'],
];
const fallback: readonly ProductId[] = ['tomatoPaste', 'corn', 'egg', 'tomato'];
const phaseArrival = { preparing: 0.69, peak: 1.28, recovery: 0.68 } as const;
const departmentArrival = [1, 1.15, 1.32, 1.48, 1.62];

export function customerArrivalInterval(state: GameState, baseMs: number): number {
  const establishedShop = Math.min(0.12, Math.max(0, playerLevel(state.xp) - 4) * 0.012);
  const demand = departmentArrival[state.upgrades.expansion] + establishedShop;
  const marketing = 1 + state.upgrades.customers * 0.2;
  const rush = state.rush.remainingMs ? 2 : 1;
  return Math.max(330, baseMs / demand / marketing / marketArrivalMultiplier(state) / rush);
}

export const marketRhythmUnlocked = (state: GameState): boolean =>
  state.upgrades.expansion >= 3 && state.totalServed >= 200 && playerLevel(state.xp) >= 13;

function isActive(state: GameState): boolean {
  return state.marketRhythm.enabled && !state.rush.remainingMs && marketRhythmUnlocked(state);
}

function phaseAt(elapsed: number): keyof typeof phaseArrival {
  if (elapsed < MARKET_RHYTHM.prepareMs) return 'preparing';
  return elapsed < MARKET_PEAK_END ? 'peak' : 'recovery';
}

export function nextMarketTheme(state: GameState): { theme: ProductId[]; nextTheme: number } {
  const start = state.marketRhythm.nextTheme;
  for (let offset = 0; offset < themes.length; offset++) {
    const index = (start + offset) % themes.length;
    const theme = themes[index];
    if (theme.every((id) => state.unlockedProducts.includes(id))) {
      return { theme: [...theme], nextTheme: (index + 1) % themes.length };
    }
  }
  return {
    theme: fallback.filter((id) => state.unlockedProducts.includes(id)).slice(0, 3),
    nextTheme: start,
  };
}

export function marketRhythmView(state: GameState): {
  phase: keyof typeof phaseArrival;
  remainingMs: number;
  theme: readonly ProductId[];
  lastReport: MarketRhythmReport | null;
} | null {
  if (!isActive(state)) return null;
  const { elapsedMs, theme, lastReport } = state.marketRhythm;
  const phase = phaseAt(elapsedMs);
  const end =
    phase === 'preparing'
      ? MARKET_RHYTHM.prepareMs
      : phase === 'peak'
        ? MARKET_PEAK_END
        : MARKET_CYCLE_END;
  return {
    phase,
    remainingMs: end - elapsedMs,
    theme: theme.length ? theme : nextMarketTheme(state).theme,
    lastReport,
  };
}

export const marketArrivalMultiplier = (state: GameState): number =>
  isActive(state) ? phaseArrival[phaseAt(state.marketRhythm.elapsedMs)] : 1;

export const marketFeaturedProducts = (state: GameState): readonly ProductId[] =>
  isActive(state) && phaseAt(state.marketRhythm.elapsedMs) === 'peak'
    ? state.marketRhythm.theme
    : [];

export const emptyMarketRhythmTotals = (): MarketRhythmTotals => ({
  orders: 0,
  featuredUnits: 0,
  revenue: 0,
});

export function createMarketRhythm(): MarketRhythmState {
  return {
    enabled: true,
    elapsedMs: 0,
    nextTheme: 0,
    theme: [],
    peakTotals: emptyMarketRhythmTotals(),
    lastReport: null,
  };
}

export function readMarketRhythm(raw: unknown, state: GameState): MarketRhythmState {
  const source = object(raw);
  const saved = createMarketRhythm();
  saved.enabled = source.enabled !== false;
  saved.nextTheme = Math.min(count(source.nextTheme), themes.length - 1);
  const report = object(source.lastReport);
  const reportedTheme = readTheme(report.theme, state);
  if (reportedTheme.length >= 2) {
    saved.lastReport = { theme: reportedTheme, ...readTotals(report) };
  }
  if (!saved.enabled || !marketRhythmUnlocked(state)) return saved;
  const elapsed = source.elapsedMs;
  if (
    typeof elapsed === 'number' &&
    Number.isFinite(elapsed) &&
    elapsed >= 0 &&
    elapsed < MARKET_CYCLE_END
  ) {
    const theme = readTheme(source.theme, state);
    if (theme.length >= 2) {
      saved.elapsedMs = elapsed;
      saved.theme = theme;
      if (phaseAt(elapsed) === 'peak') saved.peakTotals = readTotals(object(source.peakTotals));
    }
  }
  return saved;
}

function object(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function count(value: unknown): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

function readTheme(value: unknown, state: GameState): ProductId[] {
  if (!Array.isArray(value)) return [];
  const result = new Set<ProductId>();
  for (const entry of value) {
    const product = state.unlockedProducts.find((id) => id === entry && id !== 'fish');
    if (product) result.add(product);
    if (result.size === 3) break;
  }
  return [...result];
}

function readTotals(source: Record<string, unknown>): MarketRhythmTotals {
  return {
    orders: count(source.orders),
    featuredUnits: count(source.featuredUnits),
    revenue: count(source.revenue),
  };
}
