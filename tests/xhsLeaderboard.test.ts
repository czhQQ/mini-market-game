import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RevenueRankSnapshot } from '../src/game/data/revenuePeriods';
import { MarketLeaderboard, type NativeLeaderboard } from '../src/platform/xhsLeaderboard';

const absent = { status: 'NO_SCORE', rank: null, score: null } as const;

function bridge() {
  return {
    submitScore: vi.fn<NativeLeaderboard['submitScore']>(async ({ score }) => ({ score })),
    getRankList: vi.fn<NativeLeaderboard['getRankList']>(async () => ({ data: [] })),
    getMyRank: vi.fn<NativeLeaderboard['getMyRank']>(async () => absent),
  };
}

function snapshot(all = 89, day = 14, week = 41): RevenueRankSnapshot {
  return {
    all: { revenue: all, key: 0 },
    day: { revenue: day, key: 5 },
    week: { revenue: week, key: 1 },
  };
}

let page: EventTarget & { visibilityState: DocumentVisibilityState };
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(Date.UTC(2026, 11, 4, 13));
  page = Object.assign(new EventTarget(), { visibilityState: 'visible' as const });
  vi.stubGlobal('document', page);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Xiaohongshu revenue leaderboard', () => {
  it('only uses an eligible bridge and stops posting after authorization fails', async () => {
    const api = bridge();
    const scores = snapshot();
    new MarketLeaderboard(api, 9509).startAutoSync(() => scores);
    new MarketLeaderboard({ getMyRank: api.getMyRank }, 9550).startAutoSync(() => scores);
    await vi.advanceTimersByTimeAsync(2000);
    expect(api.getMyRank).not.toHaveBeenCalled();
    expect(api.submitScore).not.toHaveBeenCalled();

    api.getMyRank.mockRejectedValueOnce({ errCode: 1005 });
    const board = new MarketLeaderboard(api, 9510);
    board.startAutoSync(() => scores);
    await vi.advanceTimersByTimeAsync(64_000);
    expect(api.getMyRank).toHaveBeenCalledTimes(1);
    expect(api.submitScore).not.toHaveBeenCalled();
    expect((await board.load(10)).kind).toBe('local');
  });

  it('joins read-only queries and keeps periods and their caches independent', async () => {
    const api = bridge();
    const board = new MarketLeaderboard(api, 9550);
    const [a, b] = await Promise.all([board.load(0), board.load(14)]);
    expect(a).toEqual(b);
    expect(a.kind).toBe('public');
    expect(api.getRankList).toHaveBeenCalledTimes(1);
    await board.load(14, 'day', 5);
    await board.load(41, 'week', 1);
    await board.load(20, 'day', 5);
    await board.load(0, 'day', 6);
    expect(api.getRankList.mock.calls.flat()).toEqual([
      { board: 2, period: 'all' },
      { board: 3, period: 'day' },
      { board: 4, period: 'week' },
      { board: 3, period: 'day' },
    ]);
    expect(api.submitScore).not.toHaveBeenCalled();
  });

  it('posts in the foreground without opening a board and keeps period scores separate', async () => {
    const api = bridge();
    const board = new MarketLeaderboard(api, 9550);
    const scores = snapshot();
    const stop = board.startAutoSync(() => scores);
    await vi.advanceTimersByTimeAsync(1799);
    expect(api.submitScore).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(api.submitScore.mock.calls.flat()).toEqual([
      { board: 2, score: 0.0089 },
      { board: 3, score: 0.0014 },
      { board: 4, score: 0.0041 },
    ]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(api.submitScore).toHaveBeenCalledTimes(3);
    scores.day.revenue = 15;
    page.visibilityState = 'hidden';
    await vi.advanceTimersByTimeAsync(60_000);
    expect(api.submitScore).toHaveBeenCalledTimes(3);
    page.visibilityState = 'visible';
    page.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(1);
    expect(api.submitScore.mock.lastCall).toEqual([{ board: 3, score: 0.0015 }]);
    stop();
    scores.day.revenue = 16;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(api.submitScore).toHaveBeenCalledTimes(4);
  });

  it('treats a native historical high as a receipt, not this day’s acknowledged revenue', async () => {
    const api = bridge();
    api.submitScore.mockResolvedValue({ score: 100 });
    const scores = snapshot(0, 14, 0);
    new MarketLeaderboard(api, 9550).startAutoSync(() => scores);
    await vi.advanceTimersByTimeAsync(1800);
    scores.day.revenue = 15;
    await vi.advanceTimersByTimeAsync(60_000);
    scores.day = { key: 6, revenue: 1 };
    await vi.advanceTimersByTimeAsync(60_000);
    expect(api.submitScore.mock.calls.flat()).toEqual([
      { board: 3, score: 0.0014 },
      { board: 3, score: 0.0015 },
      { board: 3, score: 0.0001 },
    ]);
  });

  it('holds day and week writes near the Beijing reset and resumes with the new period scores', async () => {
    vi.setSystemTime(Date.UTC(2026, 11, 6, 15, 59, 55));
    const api = bridge();
    const scores = snapshot();
    new MarketLeaderboard(api, 9550).startAutoSync(() => scores);
    await vi.advanceTimersByTimeAsync(1800);
    expect(api.submitScore.mock.calls.flat()).toEqual([{ board: 2, score: 0.0089 }]);
    scores.day = { key: 6, revenue: 3 };
    scores.week = { key: 6, revenue: 5 };
    await vi.advanceTimersByTimeAsync(60_000);
    expect(api.submitScore.mock.calls.flat()).toEqual([
      { board: 2, score: 0.0089 },
      { board: 3, score: 0.0003 },
      { board: 4, score: 0.0005 },
    ]);
  });

  it('re-reads an open view if an older query straddles an automatic write', async () => {
    const api = bridge();
    let finishOld!: (value: Awaited<ReturnType<NativeLeaderboard['getRankList']>>) => void;
    api.getRankList.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishOld = resolve;
        }),
    );
    const scores = snapshot(89, 0, 0);
    const board = new MarketLeaderboard(api, 9550);
    const oldQuery = board.load(89);
    board.startAutoSync(() => scores);
    await vi.advanceTimersByTimeAsync(1800);
    expect(api.submitScore.mock.calls.flat()).toEqual([{ board: 2, score: 0.0089 }]);
    api.getMyRank.mockResolvedValue({ status: 'EXACT', rank: 2, score: 0.0089 });
    finishOld({ data: [] });
    expect(await oldQuery).toMatchObject({ mine: { status: 'EXACT', rank: 2, revenue: 89 } });
    expect(api.getRankList).toHaveBeenCalledTimes(2);
  });

  it.each([
    { status: 'NO_SCORE', rank: null, score: null },
    { status: 'OVER_LIMIT', rank: null, score: null },
    { status: 'EXACT', rank: 3, score: 0.0041 },
  ] as const)(
    'reconciles $status after an uncertain write and never reposts it unchanged',
    async (mine) => {
      const api = bridge();
      api.submitScore.mockRejectedValueOnce({ errCode: 2004 });
      const scores = snapshot(0, 0, 41);
      new MarketLeaderboard(api, 9550).startAutoSync(() => scores);
      await vi.advanceTimersByTimeAsync(1800);
      api.getMyRank.mockResolvedValue(mine);
      await vi.advanceTimersByTimeAsync(120_000);
      expect(api.submitScore.mock.calls.flat()).toEqual([{ board: 4, score: 0.0041 }]);
      expect(
        api.getMyRank.mock.calls
          .flat()
          .every((query) => query.board === 4 && query.period === 'week'),
      ).toBe(true);
      scores.week.revenue = 42;
      await vi.advanceTimersByTimeAsync(60_000);
      expect(api.submitScore.mock.lastCall).toEqual([{ board: 4, score: 0.0042 }]);
    },
  );

  it('caps normalized scores at the bridge limit and handles warm-up independently of an empty list', async () => {
    const api = bridge();
    const scores = snapshot(10_000_000_007, 0, 0);
    const board = new MarketLeaderboard(api, 9550);
    board.startAutoSync(() => scores);
    await vi.advanceTimersByTimeAsync(1800);
    expect(api.submitScore.mock.calls.flat()).toEqual([{ board: 2, score: 1_000_000 }]);
    api.getRankList.mockRejectedValue({ errCode: 2002 });
    const pending = board.load(scores.all.revenue);
    await vi.advanceTimersByTimeAsync(1800);
    expect(await pending).toMatchObject({
      kind: 'error',
      message: expect.stringContaining('正在准备'),
    });
    expect(api.getRankList).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(30_001);
    api.getRankList.mockResolvedValue({ data: [] });
    expect(await board.load(scores.all.revenue)).toMatchObject({
      kind: 'public',
      rows: [],
      message: expect.stringContaining('$10,000,000,000'),
    });
    expect(api.submitScore).toHaveBeenCalledTimes(1);
  });

  it('builds a names-free share summary and never enters the native bridge in example mode', async () => {
    const api = bridge();
    api.getMyRank.mockResolvedValue({ status: 'EXACT', rank: 2, score: 0.0014 });
    api.getRankList.mockResolvedValue({
      data: [
        { rank: 1, score: 0.004, nickname: '<b>店主</b>' },
        { rank: 2, score: 0.0014, nickname: null },
      ],
    });
    const board = new MarketLeaderboard(api, 9550);
    const summary = await board.getShareBoard(() => snapshot());
    expect(summary).toEqual({
      title: '营业收入榜 · 总榜',
      personal: '第 2 名 · $14',
      top: [
        { rank: 1, revenue: 40 },
        { rank: 2, revenue: 14 },
      ],
      example: false,
    });
    const example = new MarketLeaderboard(api, 9550, true);
    example.startAutoSync(() => snapshot());
    expect((await example.getShareBoard(() => snapshot()))?.example).toBe(true);
    await vi.advanceTimersByTimeAsync(65_000);
    expect(api.getRankList).toHaveBeenCalledTimes(1);
    expect(api.submitScore).not.toHaveBeenCalled();
  });
});
