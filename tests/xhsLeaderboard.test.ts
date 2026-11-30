import { afterEach, describe, expect, it, vi } from 'vitest';
import { MarketLeaderboard, type NativeLeaderboard } from '../src/platform/xhsLeaderboard';

function bridge() {
  return {
    submitScore: vi.fn<NativeLeaderboard['submitScore']>(async ({ score }) => ({ score })),
    getRankList: vi.fn<NativeLeaderboard['getRankList']>(async () => ({ data: [] })),
    getMyRank: vi.fn<NativeLeaderboard['getMyRank']>(async () => ({
      status: 'NOT_PARTICIPATING',
      rank: null,
      score: null,
    })),
  };
}

afterEach(() => vi.useRealTimers());

describe('Xiaohongshu customer leaderboard', () => {
  it('requires 9.51 and all three methods, retaining a local view when access is denied', async () => {
    const api = bridge();
    expect((await new MarketLeaderboard(api, 9509).load(1)).kind).toBe('local');
    expect((await new MarketLeaderboard({ getMyRank: api.getMyRank }, 9550).load(1)).kind).toBe(
      'local',
    );
    api.submitScore.mockRejectedValueOnce({ errCode: 1005 });
    const board = new MarketLeaderboard(api, 9510);
    expect((await board.load(4)).kind).toBe('local');
    expect((await board.load(5)).kind).toBe('local');
    expect(api.submitScore).toHaveBeenCalledTimes(1);
    expect(api.getRankList).not.toHaveBeenCalled();
  });

  it('allows browsing without posting a zero, joins overlapping opens, and caches results', async () => {
    vi.useFakeTimers();
    const api = bridge();
    const board = new MarketLeaderboard(api, 9550);
    const [a, b] = await Promise.all([board.load(0), board.load(0)]);
    expect(a).toEqual(b);
    expect(a.kind).toBe('public');
    expect(api.submitScore).not.toHaveBeenCalled();
    expect(api.getRankList).toHaveBeenCalledTimes(1);
    expect(api.getMyRank).toHaveBeenCalledWith({ board: 1, period: 'all' });
    api.getMyRank.mockResolvedValue({ status: 'EXACT', rank: 2, score: 14 });
    api.getRankList.mockResolvedValue({
      data: [
        { rank: 1, score: 40, nickname: '<b>店主</b>' },
        { rank: 2, score: 14, nickname: null },
      ],
    });
    const updated = await board.load(14);
    expect(api.submitScore).toHaveBeenCalledWith({ board: 1, score: 14 });
    expect(updated).toMatchObject({
      kind: 'public',
      mine: { rank: 2 },
      rows: [{ rank: 1 }, { rank: 2 }],
    });
    await board.load(14);
    expect(api.getRankList).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(30_001);
    await board.load(12);
    expect(api.getRankList).toHaveBeenCalledTimes(3);
    expect(api.submitScore).toHaveBeenCalledTimes(1);
  });

  it('rechecks an unconfirmed write without duplicating it or inventing a rank', async () => {
    vi.useFakeTimers();
    const api = bridge();
    const board = new MarketLeaderboard(api, 9550);
    api.submitScore.mockRejectedValueOnce({ errCode: 2004 });
    api.getMyRank.mockResolvedValue({ status: 'OVER_LIMIT', rank: null, score: null });
    expect(await board.load(89)).toMatchObject({
      kind: 'public',
      message: expect.stringContaining('正在确认'),
      mine: { status: 'OVER_LIMIT' },
    });
    await vi.advanceTimersByTimeAsync(30_001);
    expect(await board.load(89)).toMatchObject({ kind: 'public', mine: { status: 'OVER_LIMIT' } });
    expect(api.submitScore).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(30_001);
    api.getMyRank.mockResolvedValue({ status: 'EXACT', rank: 11, score: 89 });
    expect(await board.load(89)).toMatchObject({ kind: 'public', message: '', mine: { rank: 11 } });
    expect(api.submitScore).toHaveBeenCalledTimes(1);
  });

  it.each([
    { status: 'NO_SCORE', rank: null, score: null },
    { status: 'NOT_PARTICIPATING', rank: null, score: null },
    { status: 'EXACT', rank: 8, score: 34 },
  ] as const)(
    'allows a later deliberate retry when $status confirms the score is absent',
    async (mine) => {
      vi.useFakeTimers();
      const api = bridge();
      const board = new MarketLeaderboard(api, 9550);
      api.submitScore.mockRejectedValueOnce({ errCode: 2004 });
      api.getMyRank.mockResolvedValueOnce(mine);
      expect(await board.load(41)).toMatchObject({
        kind: 'public',
        message: expect.stringContaining('尚未登记'),
      });
      await vi.advanceTimersByTimeAsync(29_000);
      await board.load(41);
      expect(api.submitScore).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(2000);
      api.getMyRank.mockResolvedValueOnce({ status: 'EXACT', rank: 6, score: 41 });
      const result = await board.load(41);
      expect(api.submitScore).toHaveBeenCalledTimes(2);
      expect(result).toMatchObject({ kind: 'public', message: '', mine: { score: 41 } });
    },
  );

  it('retries one explicit authorization-service outage, then backs off on rate limiting', async () => {
    vi.useFakeTimers();
    const api = bridge();
    const board = new MarketLeaderboard(api, 9550);
    api.submitScore
      .mockRejectedValueOnce({ errCode: 2008 })
      .mockRejectedValueOnce({ errCode: 2009 });
    const reading = board.load(19);
    await vi.advanceTimersByTimeAsync(700);
    expect(await reading).toMatchObject({
      kind: 'error',
      message: expect.stringContaining('稍后'),
    });
    expect(api.submitScore).toHaveBeenCalledTimes(2);
    await board.load(20);
    expect(api.submitScore).toHaveBeenCalledTimes(2);
    expect(api.getRankList).not.toHaveBeenCalled();
  });

  it('bounds scores explicitly and handles board warm-up separately from an empty board', async () => {
    vi.useFakeTimers();
    const api = bridge();
    const board = new MarketLeaderboard(api, 9550);
    api.getRankList.mockRejectedValue({ errCode: 2002 });
    const reading = board.load(1_000_007);
    await vi.advanceTimersByTimeAsync(1800);
    expect(await reading).toMatchObject({
      kind: 'error',
      message: expect.stringContaining('正在准备'),
    });
    expect(api.getRankList).toHaveBeenCalledTimes(3);
    expect(api.submitScore).toHaveBeenCalledWith({ board: 1, score: 1_000_000 });
    await vi.advanceTimersByTimeAsync(30_001);
    api.getRankList.mockResolvedValue({ data: [] });
    expect(await board.load(1_000_008)).toMatchObject({
      kind: 'public',
      rows: [],
      message: expect.stringContaining('100 万'),
    });
    expect(api.submitScore).toHaveBeenCalledTimes(1);
  });
});
