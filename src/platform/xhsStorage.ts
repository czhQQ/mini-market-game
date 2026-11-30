import type { GameState, SaveRepository } from '../game/types';

export interface NativeStorage {
  getStorage(options: { key: string }): Promise<{ data: string | null }>;
  setStorage(options: { key: string; data: string }): Promise<{ errMsg: string }>;
}

const key = 'mini-market-manager.shop.v1';
type Shop = Record<string, unknown> & { totalEarned?: number };
interface StoredShop {
  schema?: unknown;
  shop?: unknown;
  bestOrders?: unknown;
  bestRevenue?: unknown;
}

function isAmount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isShop(value: unknown): value is Shop {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const shop = value as Shop;
  return (
    (shop.version === 1 || shop.version === 2) &&
    (shop.totalEarned === undefined || isAmount(shop.totalEarned))
  );
}

/** Keep the high score and shop atomic, even when the player starts over. */
export class NativeMarketRepository implements SaveRepository {
  bestRevenue = 0;
  private shop: string | null = null;
  private readable = false;
  private failed = false;
  private pending: string | undefined;
  private writing: Promise<void> | undefined;
  private listener?: () => void;

  constructor(private readonly storage?: NativeStorage) {}

  async load(): Promise<void> {
    if (!this.storage || this.readable) return;
    try {
      const { data } = await this.storage.getStorage({ key });
      if (this.readable) return; // Another read finished while this request was in flight.
      if (data !== null && data !== '') {
        const stored = JSON.parse(data) as StoredShop | null;
        if (!stored || (stored.shop !== null && !isShop(stored.shop))) return;
        let previousBest = 0;
        if (stored.schema === 1) {
          if (!isAmount(stored.bestOrders)) return;
        } else if (stored.schema === 2 && isAmount(stored.bestRevenue)) {
          previousBest = stored.bestRevenue;
        } else return;
        // Legacy saves kept only an order-count record. Recover income from the surviving shop.
        this.bestRevenue = Math.max(previousBest, stored.shop?.totalEarned ?? 0);
        this.shop = stored.shop === null ? null : JSON.stringify(stored.shop);
      }
      this.readable = true;
    } catch {
      // A failed read may hide a real market. Writes stay locked until a read succeeds.
    }
  }

  read(): string | null {
    if (!this.readable) throw new Error('暂时无法读取小红书存档。重新打开后可重试。');
    return this.shop;
  }

  write(value: string): void {
    const shop = JSON.parse(value);
    if (!isShop(shop)) throw new Error('无法保存无效的店铺数据。');
    this.queue(shop, value, shop.totalEarned);
  }

  clear(finalShop?: Pick<GameState, 'totalEarned'>): void {
    this.queue(null, null, finalShop?.totalEarned);
  }

  private queue(shop: Shop | null, serialized: string | null, revenue?: number): void {
    if (!this.storage || !this.readable) throw new Error('小红书存档暂不可用。');
    if (isAmount(revenue)) this.bestRevenue = Math.max(this.bestRevenue, revenue);
    this.shop = serialized;
    this.pending = JSON.stringify({ schema: 2, shop, bestRevenue: this.bestRevenue });
    if (!this.writing) this.writing = this.drain();
  }

  private async drain(): Promise<void> {
    // Reserve the writer before invoking the bridge, including synchronous failures.
    await Promise.resolve();
    while (this.pending !== undefined) {
      const data = this.pending;
      this.pending = undefined;
      try {
        const result = await this.storage!.setStorage({ key, data });
        this.failed = result?.errMsg !== 'setStorage:ok';
      } catch {
        this.failed = true;
      }
    }
    this.writing = undefined;
    this.listener?.();
  }

  durability(): boolean | null {
    if (!this.readable) return false;
    return this.writing ? null : !this.failed;
  }

  async whenSettled(): Promise<boolean> {
    while (this.writing) await this.writing;
    return this.durability() === true;
  }

  onSettled(listener: () => void): void {
    this.listener = listener;
  }
}
