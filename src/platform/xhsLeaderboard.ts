// Board 1 holds historical customer counts. Revenue has its own board and scale.
const revenueBoard = 2;
interface RankQuery {
  board: typeof revenueBoard;
  period: 'all';
}

interface RankEntry {
  rank: number;
  score: number;
  nickname: string | null;
}

type MyRank =
  | { status: 'EXACT'; rank: number; score: number }
  | { status: 'OVER_LIMIT' | 'NO_SCORE' | 'NOT_PARTICIPATING'; rank: null; score: null };

export interface NativeLeaderboard {
  submitScore(options: { board: typeof revenueBoard; score: number }): Promise<{ score: number }>;
  getRankList(options: RankQuery): Promise<{ data: RankEntry[] }>;
  getMyRank(options: RankQuery): Promise<MyRank>;
}

type MyRevenueRank =
  { status: 'EXACT'; rank: number; revenue: number } | Exclude<MyRank, { status: 'EXACT' }>;
type RevenueRow = { rank: number; revenue: number; nickname: string | null };
type BoardView =
  | { kind: 'local' | 'error'; message: string }
  | { kind: 'public'; rows: RevenueRow[]; mine: MyRevenueRank; message: string };

const query: RankQuery = { board: revenueBoard, period: 'all' };
const maxScore = 1_000_000;
const dollarsPerScore = 10_000;
const maxRevenue = maxScore * dollarsPerScore;
const localOnly: BoardView = { kind: 'local', message: '当前无法使用公开榜。' };
const money = (revenue: number) => `$${revenue.toLocaleString('en-US')}`;

function revenueFromScore(score: number): number {
  if (!Number.isFinite(score) || score < 0 || score > maxScore)
    throw new Error('无效的营业收入回执');
  return Math.round(score * dollarsPerScore);
}
const codeOf = (error: unknown) => (error as { errCode?: number } | null)?.errCode;
const denied = (code?: number) => code === 1005 || code === 10003;

// A missing bridge response must not leave the ledger on its loading indicator indefinitely.
async function nativeCall<T>(request: () => Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('排行榜响应超时')), 5000);
    });
    return await Promise.race([deadline, request()]);
  } finally {
    clearTimeout(timer);
  }
}

async function rankRequest<T>(request: () => Promise<T>, retryWhilePreparing = false): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await nativeCall(request);
    } catch (error) {
      const code = codeOf(error);
      const retries =
        code === 2002 && retryWhilePreparing ? 2 : code === 2008 || code === 2999 ? 1 : 0;
      if (attempt >= retries) throw error;
      await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** attempt));
    }
  }
}

function personalRank(value: MyRevenueRank): string {
  switch (value.status) {
    case 'EXACT':
      return `我的排名 · 第 ${value.rank} 名 · ${money(value.revenue)}`;
    case 'OVER_LIMIT':
      return '我的排名 · 500 名以外';
    case 'NO_SCORE':
      return '我的排名 · 暂无成绩';
    case 'NOT_PARTICIPATING':
      return '我的排名 · 尚未上榜';
  }
}

function line(tag: 'span' | 'p', className: string, text: string) {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

function render(panel: HTMLElement, board: BoardView, best: number) {
  panel.textContent = '';
  if (board.kind !== 'public') {
    panel.append(line('p', 'rank-status', `${board.message} 本机最高营业总收入 ${money(best)}。`));
    return;
  }
  panel.append(line('p', 'rank-personal', personalRank(board.mine)));
  if (board.message) panel.append(line('p', 'rank-status', board.message));
  if (!board.rows.length) {
    panel.append(line('p', 'rank-status', '总榜暂时没有营业总收入纪录。'));
    return;
  }
  const list = document.createElement('ol');
  list.className = 'rank-list';
  list.setAttribute('aria-label', '营业总收入排行榜前十名');
  for (const row of board.rows.slice(0, 10)) {
    const entry = document.createElement('li');
    entry.append(
      line('span', 'rank-number', String(row.rank)),
      line('span', 'rank-name', row.nickname?.trim() || '小店店长'),
      line('span', 'rank-score', money(row.revenue)),
    );
    list.append(entry);
  }
  panel.append(list);
}

export class MarketLeaderboard {
  private api?: NativeLeaderboard;
  private acknowledged = 0;
  private unconfirmed = 0;
  private cache?: { until: number; revenue: number; view: BoardView };
  private pending?: Promise<BoardView>;

  constructor(tool: Partial<NativeLeaderboard> | undefined, version: number) {
    if (
      version >= 9510 &&
      typeof tool?.submitScore === 'function' &&
      typeof tool.getRankList === 'function' &&
      typeof tool.getMyRank === 'function'
    ) {
      this.api = tool as NativeLeaderboard;
    }
  }

  async load(best: number): Promise<BoardView> {
    if (!this.api) return localOnly;
    const revenue = Number.isInteger(best) && best > 0 ? Math.min(best, maxRevenue) : 0;
    if (this.pending) {
      await this.pending;
      return this.load(best);
    }
    if (
      this.cache &&
      this.cache.until > Date.now() &&
      (this.cache.revenue >= revenue || this.cache.view.kind === 'error')
    )
      return this.cache.view;

    this.pending = this.refresh(this.api, revenue);
    try {
      const view = await this.pending;
      this.cache = { until: Date.now() + 30_000, revenue, view };
      return view;
    } finally {
      this.pending = undefined;
    }
  }

  private async refresh(api: NativeLeaderboard, revenue: number): Promise<BoardView> {
    let message = '';
    try {
      if (revenue > Math.max(this.acknowledged, this.unconfirmed)) {
        try {
          const result = await rankRequest(() =>
            api.submitScore({ board: revenueBoard, score: revenue / dollarsPerScore }),
          );
          const confirmedRevenue = revenueFromScore(result?.score);
          if (confirmedRevenue < revenue) throw new Error('无效的成绩回执');
          this.acknowledged = confirmedRevenue;
          this.unconfirmed = 0;
        } catch (error) {
          const code = codeOf(error);
          if (denied(code)) throw error;
          if (code === 2004 || code === undefined) {
            // Unknown write outcomes are reconciled by getMyRank instead of reuploading.
            this.unconfirmed = revenue;
          } else if (code === 2009) {
            throw error;
          } else {
            message = '本机纪录暂未同步，可稍后再查看。';
          }
        }
      }
      const [list, standing] = await Promise.all([
        rankRequest(() => api.getRankList(query), true),
        rankRequest(() => api.getMyRank(query), true),
      ]);
      if (
        !Array.isArray(list?.data) ||
        !list.data.every(
          (row) =>
            row &&
            Number.isSafeInteger(row.rank) &&
            row.rank >= 1 &&
            row.rank <= 100 &&
            (row.nickname == null || typeof row.nickname === 'string'),
        ) ||
        !standing ||
        !['EXACT', 'OVER_LIMIT', 'NO_SCORE', 'NOT_PARTICIPATING'].includes(standing.status) ||
        (standing.status === 'EXACT' &&
          (!Number.isSafeInteger(standing.rank) || standing.rank < 1 || standing.rank > 500))
      ) {
        throw new Error('无效的榜单回执');
      }
      const rows = list.data
        .slice(0, 10)
        .map(({ rank, score, nickname }) => ({ rank, revenue: revenueFromScore(score), nickname }));
      const mine: MyRevenueRank =
        standing.status === 'EXACT'
          ? { status: 'EXACT', rank: standing.rank, revenue: revenueFromScore(standing.score) }
          : standing;
      if (mine.status === 'EXACT') this.acknowledged = Math.max(this.acknowledged, mine.revenue);
      if (this.unconfirmed > 0) {
        if (this.unconfirmed <= this.acknowledged) {
          this.unconfirmed = 0;
        } else if (mine.status === 'OVER_LIMIT') {
          // Outside the top 500 the platform confirms participation but withholds the score.
          message = '本次成绩正在确认，当前显示公开榜已登记的纪录。';
        } else {
          // This all-time read confirms the attempted score was absent. A later user open,
          // after the cached view expires, can submit again. Never replay in this operation.
          this.unconfirmed = 0;
          message = '公开榜尚未登记这次纪录，稍后再打开可重新同步。';
        }
      }
      if (revenue === maxRevenue) message += `公开榜的营业总收入上限为 ${money(maxRevenue)}。`;
      return { kind: 'public', mine, rows, message };
    } catch (error) {
      const code = codeOf(error);
      if (denied(code)) {
        this.api = undefined;
        return localOnly;
      }
      const message =
        code === 2002
          ? '公开榜正在准备，请稍后再打开。'
          : code === 2009
            ? '查看人数较多，请稍后再打开。'
            : '公开榜暂时无法读取，请稍后再打开。';
      return { kind: 'error', message };
    }
  }

  mount(button: HTMLButtonElement, panel: HTMLElement, bestRevenue: () => number): void {
    button.hidden = !this.api;
    panel.hidden = !!this.api;
    button.setAttribute('aria-expanded', 'false');
    if (!this.api) {
      render(panel, localOnly, bestRevenue());
      return;
    }
    const dialog = panel.closest('dialog');
    const syncLabel = button.textContent;
    let offeredRevenue = bestRevenue();
    const collapsedLabel = () => (offeredRevenue > 0 ? syncLabel : '查看营业总收入榜');
    button.textContent = collapsedLabel();
    let generation = 0;
    button.addEventListener('click', async () => {
      const request = ++generation;
      panel.hidden = !panel.hidden;
      button.setAttribute('aria-expanded', String(!panel.hidden));
      if (panel.hidden) {
        offeredRevenue = bestRevenue();
        button.textContent = collapsedLabel();
        panel.removeAttribute('aria-busy');
        return;
      }
      button.textContent = '收起排行榜';
      panel.textContent = '正在读取营业总收入榜…';
      panel.setAttribute('aria-busy', 'true');
      const view = await this.load(offeredRevenue);
      if (request !== generation || !panel.isConnected || (dialog && !dialog.open)) return;
      button.hidden = view.kind === 'local';
      panel.removeAttribute('aria-busy');
      render(panel, view, bestRevenue());
    });
  }
}
