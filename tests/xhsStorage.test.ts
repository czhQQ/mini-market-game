import { describe, expect, it, vi } from 'vitest';
import { NativeMarketRepository, type NativeStorage } from '../src/platform/xhsStorage';

const ok = { errMsg: 'setStorage:ok' };
const snapshot = (revenue: number) =>
  JSON.stringify({ version: 2, totalServed: 3, totalEarned: revenue });

describe('Xiaohongshu market storage', () => {
  it('serializes overlapping writes and resets, keeping the highest shop income', async () => {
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
    repo.write(snapshot(38));
    await Promise.resolve();
    repo.write(snapshot(62));
    repo.clear();
    expect(repo.durability()).toBeNull();
    expect(setStorage).toHaveBeenCalledTimes(1);
    release(ok);
    expect(await repo.whenSettled()).toBe(true);
    expect(setStorage).toHaveBeenCalledTimes(2);
    const reopened = new NativeMarketRepository(api);
    await reopened.load();
    expect(reopened.read()).toBeNull();
    expect(reopened.bestRevenue).toBe(62);
    reopened.write(snapshot(12));
    await reopened.whenSettled();
    const next = new NativeMarketRepository(api);
    await next.load();
    expect(next.read()).toBe(snapshot(12));
    expect(next.bestRevenue).toBe(62);
  });

  it('migrates the active shop income on its next save, retrying after a failed read or write', async () => {
    const key = 'mini-market-manager.shop.v1';
    const oldShop = { version: 2, totalEarned: 810, money: 45, totalServed: 11 };
    const original = JSON.stringify({ schema: 1, shop: oldShop, bestOrders: 9876 });
    let data = original;
    const getStorage = vi
      .fn<NativeStorage['getStorage']>()
      .mockRejectedValueOnce(new Error('temporarily unavailable'))
      .mockImplementation(async () => ({ data }));
    const setStorage = vi
      .fn<NativeStorage['setStorage']>()
      .mockRejectedValueOnce(new Error('temporarily unavailable'))
      .mockImplementation(async (args) => {
        data = args.data;
        return ok;
      });
    const api = { getStorage, setStorage };
    const repo = new NativeMarketRepository(api);
    await repo.load();
    expect(() => repo.clear()).toThrow();
    await repo.load();
    expect(getStorage).toHaveBeenLastCalledWith({ key });
    expect(JSON.parse(repo.read()!)).toEqual(oldShop);
    expect(repo.bestRevenue).toBe(810);
    expect(setStorage).not.toHaveBeenCalled();
    repo.write(snapshot(959));
    expect(await repo.whenSettled()).toBe(false);
    expect(data).toBe(original);
    repo.clear();
    expect(await repo.whenSettled()).toBe(true);
    expect(setStorage).toHaveBeenLastCalledWith({ key, data });
    expect(JSON.parse(data)).toEqual({ schema: 2, shop: null, bestRevenue: 959 });
    const reopened = new NativeMarketRepository(api);
    await reopened.load();
    expect(reopened.bestRevenue).toBe(959);
  });

  it('starts a cleared legacy market at zero revenue even if its order record was positive', async () => {
    const repo = new NativeMarketRepository({
      getStorage: async () => ({ data: JSON.stringify({ schema: 1, shop: null, bestOrders: 80 }) }),
      setStorage: async () => ok,
    });
    await repo.load();
    expect(repo.read()).toBeNull();
    expect(repo.bestRevenue).toBe(0);
  });

  it('keeps revenue earned after the last autosave when starting over', async () => {
    const setStorage = vi.fn<NativeStorage['setStorage']>(async () => ok);
    const repo = new NativeMarketRepository({
      getStorage: async () => ({
        data: JSON.stringify({ schema: 2, shop: JSON.parse(snapshot(40)), bestRevenue: 70 }),
      }),
      setStorage,
    });
    await repo.load();
    repo.clear({ totalEarned: 92 });
    expect(await repo.whenSettled()).toBe(true);
    expect(setStorage).toHaveBeenCalledTimes(1);
    expect(JSON.parse(setStorage.mock.calls[0][0].data)).toEqual({
      schema: 2,
      shop: null,
      bestRevenue: 92,
    });
  });

  it('protects unreadable, malformed, or unrecognized stored data against writes', async () => {
    for (const data of [
      'broken',
      'rejected',
      '{"schema":2,"bestOrders":20,"shop":null}',
      '{"schema":1,"bestOrders":25,"shop":{"version":4,"totalEarned":123}}',
      '{"schema":1,"bestOrders":25,"shop":{"version":2,"totalEarned":"123"}}',
      '{"schema":3,"bestRevenue":8,"shop":null}',
      '{"schema":2,"bestRevenue":-8,"shop":null}',
    ]) {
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
