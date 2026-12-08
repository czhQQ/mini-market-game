import {
  emptyMarketRhythmTotals,
  MARKET_CYCLE_END,
  MARKET_PEAK_END,
  marketFeaturedProducts,
  marketRhythmUnlocked,
  nextMarketTheme,
} from '../data/marketRhythm';
import type { GameState, MarketRhythmTotals, ProductId } from '../types';

export class MarketRhythmSystem {
  constructor(private readonly state: GameState) {}

  setEnabled(enabled: boolean): void {
    const rhythm = this.state.marketRhythm;
    if (rhythm.enabled === enabled) return;
    rhythm.enabled = enabled;
    rhythm.elapsedMs = 0;
    rhythm.theme = [];
    rhythm.peakTotals = emptyMarketRhythmTotals();
  }

  /** Take both till readings immediately before the normal checkout update. */
  captureCheckout(): MarketRhythmTotals | null {
    const featured = marketFeaturedProducts(this.state);
    return featured.length ? this.checkoutTotals(featured) : null;
  }

  recordCheckout(before: MarketRhythmTotals | null): void {
    if (!before || before.orders === this.state.totalServed) return;
    const { theme, peakTotals } = this.state.marketRhythm;
    const after = this.checkoutTotals(theme);
    peakTotals.orders += after.orders - before.orders;
    peakTotals.featuredUnits += after.featuredUnits - before.featuredUnits;
    peakTotals.revenue += after.revenue - before.revenue;
  }

  update(deltaMs: number): void {
    const rhythm = this.state.marketRhythm;
    if (
      !rhythm.enabled ||
      this.state.rush.remainingMs ||
      !marketRhythmUnlocked(this.state) ||
      !Number.isFinite(deltaMs) ||
      deltaMs <= 0
    )
      return;

    if (!rhythm.theme.length) Object.assign(rhythm, nextMarketTheme(this.state));
    const elapsed = rhythm.elapsedMs + deltaMs;
    if (rhythm.elapsedMs < MARKET_PEAK_END && elapsed >= MARKET_PEAK_END) {
      rhythm.lastReport = { theme: [...rhythm.theme], ...rhythm.peakTotals };
      rhythm.peakTotals = emptyMarketRhythmTotals();
    }
    if (elapsed >= MARKET_CYCLE_END) Object.assign(rhythm, nextMarketTheme(this.state));
    rhythm.elapsedMs = elapsed % MARKET_CYCLE_END;
  }

  private checkoutTotals(theme: readonly ProductId[]): MarketRhythmTotals {
    return {
      orders: this.state.totalServed,
      revenue: this.state.totalEarned,
      featuredUnits: theme.reduce((total, id) => total + this.state.career.sold[id], 0),
    };
  }
}
