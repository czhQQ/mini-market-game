import type { SaveRepository } from '../game/types';

export interface NativeStorage {
  getStorage(options: { key: string }): Promise<{ data: string | null }>;
  setStorage(options: { key: string; data: string }): Promise<{ errMsg: string }>;
}

const key = 'mini-market-manager.shop.v1';
interface StoredShop {
  schema: 1;
  shop: Record<string, unknown> | null;
  bestOrders: number;
}

/** Keep the high score and shop atomic, even when the player starts over. */
export class NativeMarketRepository implements SaveRepository {
  bestOrders = 0;
  private shop: string | null = null;
  private readable = false;
  private failed = false;
  private pending: string | undefined;
  private writing: Promise<void> | undefined;
  private listener?: () => void;

  constructor(private readonly storage?: NativeStorage) {}

  async load(): Promise<void> {
    if (!this.storage) return;
    try {
      const { data } = await this.storage.getStorage({ key });
      if (data !== null && data !== '') {
        const stored = JSON.parse(data) as StoredShop;
        if (
          !stored ||
          stored.schema !== 1 ||
          !Number.isSafeInteger(stored.bestOrders) ||
          stored.bestOrders < 0 ||
          (stored.shop !== null &&
            (!stored.shop || typeof stored.shop !== 'object' || Array.isArray(stored.shop)))
        )
          return;
        this.shop = stored.shop === null ? null : JSON.stringify(stored.shop);
        this.bestOrders = stored.bestOrders;
      }
      this.readable = true;
    } catch {
      // A failed read may hide a real market. Disallow writes throughout this session.
    }
  }

  read(): string | null {
    if (!this.readable) throw new Error('暂时无法读取小红书存档。重新打开后可重试。');
    return this.shop;
  }

  write(value: string): void {
    const shop = JSON.parse(value);
    this.queue(shop, value);
  }

  clear(): void {
    this.queue(null, null);
  }

  private queue(shop: StoredShop['shop'], serialized: string | null): void {
    if (!this.storage || !this.readable) throw new Error('小红书存档暂不可用。');
    const orders = Number(shop?.totalServed);
    this.bestOrders = Math.max(this.bestOrders, Number.isSafeInteger(orders) ? orders : 0);
    this.shop = serialized;
    this.pending = JSON.stringify({ schema: 1, shop, bestOrders: this.bestOrders });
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
