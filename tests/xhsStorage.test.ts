import { describe, expect, it, vi } from 'vitest';
import { NativeMarketRepository, type NativeStorage } from '../src/platform/xhsStorage';

const ok = { errMsg: 'setStorage:ok' };
const snapshot = (orders: number) => JSON.stringify({ version: 2, totalServed: orders });

describe('Xiaohongshu market storage', () => {
  it('serializes overlapping writes and resets, keeping the best number of orders', async () => {
    let release!: (result: typeof ok) => void;
    let data: string | null = '';
    const setStorage = vi
      .fn<NativeStorage['setStorage']>()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            release = resolve;
          }),
      )
      .mockImplementation(async (args) => {
        data = args.data;
        return ok;
      });
    const api = { getStorage: async () => ({ data }), setStorage };
    const repo = new NativeMarketRepository(api);
    await repo.load();
    expect(repo.read()).toBeNull();
    repo.write(snapshot(3));
    await Promise.resolve();
    repo.write(snapshot(4));
    repo.clear();
    expect(repo.durability()).toBeNull();
    expect(setStorage).toHaveBeenCalledTimes(1);
    release(ok);
    expect(await repo.whenSettled()).toBe(true);
    expect(setStorage).toHaveBeenCalledTimes(2);
    const reopened = new NativeMarketRepository(api);
    await reopened.load();
    expect(reopened.read()).toBeNull();
    expect(reopened.bestOrders).toBe(4);
    reopened.write(snapshot(1));
    await reopened.whenSettled();
    const next = new NativeMarketRepository(api);
    await next.load();
    expect(next.read()).toBe(snapshot(1));
    expect(next.bestOrders).toBe(4);
  });

  it('protects unreadable, malformed, or unrecognized stored data against writes', async () => {
    for (const data of ['broken', '{"schema":2,"bestOrders":20,"shop":null}', 'rejected']) {
      const setStorage = vi.fn(async () => ok);
      const repo = new NativeMarketRepository({
        getStorage: async () => {
          if (data === 'rejected') throw new Error('read unavailable');
          return { data };
        },
        setStorage,
      });
      await repo.load();
      expect(() => repo.read()).toThrow();
      expect(() => repo.write(snapshot(1))).toThrow();
      expect(() => repo.clear()).toThrow();
      expect(setStorage).not.toHaveBeenCalled();
    }
  });

  it('only reports a native save after a positive acknowledgment and retries subsequent saves', async () => {
    const setStorage = vi
      .fn<NativeStorage['setStorage']>()
      .mockResolvedValueOnce({ errMsg: 'setStorage:fail' })
      .mockResolvedValueOnce(ok);
    const repo = new NativeMarketRepository({
      getStorage: async () => ({ data: null }),
      setStorage,
    });
    const status = vi.fn();
    repo.onSettled(status);
    await repo.load();
    repo.write(snapshot(3));
    expect(await repo.whenSettled()).toBe(false);
    repo.write(snapshot(5));
    expect(await repo.whenSettled()).toBe(true);
    expect(status).toHaveBeenCalledTimes(2);
  });
});
