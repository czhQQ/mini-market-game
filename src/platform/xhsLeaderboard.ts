interface RankQuery {
  board: 1;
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
  submitScore(options: { board: 1; score: number }): Promise<{ score: number }>;
  getRankList(options: RankQuery): Promise<{ data: RankEntry[] }>;
  getMyRank(options: RankQuery): Promise<MyRank>;
}

type BoardView =
  | { kind: 'local' | 'error'; message: string }
  | { kind: 'public'; rows: RankEntry[]; mine: MyRank; message: string };

const query: RankQuery = { board: 1, period: 'all' };
const maxScore = 1_000_000;
const localOnly: BoardView = { kind: 'local', message: '当前无法使用公开榜。' };
const validScore = (value: number) =>
  Number.isSafeInteger(value) && value >= 0 && value <= maxScore;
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

function personalRank(value: MyRank): string {
  switch (value.status) {
    case 'EXACT':
      return `我的排名 · 第 ${value.rank} 名 · ${value.score.toLocaleString()} 位`;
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
    panel.append(
      line('p', 'rank-status', `${board.message} 本机最高接待 ${best.toLocaleString()} 位。`),
    );
    return;
  }
  panel.append(line('p', 'rank-personal', personalRank(board.mine)));
  if (board.message) panel.append(line('p', 'rank-status', board.message));
  if (!board.rows.length) {
    panel.append(line('p', 'rank-status', '总榜暂时没有接待纪录。'));
    return;
  }
  const list = document.createElement('ol');
  list.className = 'rank-list';
  list.setAttribute('aria-label', '累计接待总榜前十名');
  for (const row of board.rows.slice(0, 10)) {
    const entry = document.createElement('li');
    entry.append(
      line('span', 'rank-number', String(row.rank)),
      line('span', 'rank-name', row.nickname?.trim() || '小店店长'),
      line('span', 'rank-score', `${row.score.toLocaleString()} 位`),
    );
    list.append(entry);
  }
  panel.append(list);
}

export class MarketLeaderboard {
  private api?: NativeLeaderboard;
  private acknowledged = 0;
  private unconfirmed = 0;
  private cache?: { until: number; score: number; view: BoardView };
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
    const score = Number.isSafeInteger(best) && best > 0 ? Math.min(best, maxScore) : 0;
    if (this.pending) {
      await this.pending;
      return this.load(best);
    }
    if (
      this.cache &&
      this.cache.until > Date.now() &&
      (this.cache.score >= score || this.cache.view.kind === 'error')
    )
      return this.cache.view;

    this.pending = this.refresh(this.api, score);
    try {
      const view = await this.pending;
      this.cache = { until: Date.now() + 30_000, score, view };
      return view;
    } finally {
      this.pending = undefined;
    }
  }

  private async refresh(api: NativeLeaderboard, score: number): Promise<BoardView> {
    let message = '';
    try {
      if (score > Math.max(this.acknowledged, this.unconfirmed)) {
        try {
          const result = await rankRequest(() => api.submitScore({ board: 1, score }));
          if (!validScore(result?.score) || result.score < score) throw new Error('无效的成绩回执');
          this.acknowledged = result.score;
          this.unconfirmed = 0;
        } catch (error) {
          const code = codeOf(error);
          if (denied(code)) throw error;
          if (code === 2004 || code === undefined) {
            // Unknown write outcomes are reconciled by getMyRank instead of reuploading.
            this.unconfirmed = score;
          } else if (code === 2009) {
            throw error;
          } else {
            message = '本机纪录暂未同步，可稍后再查看。';
          }
        }
      }
      const [list, mine] = await Promise.all([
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
            validScore(row.score) &&
            (row.nickname == null || typeof row.nickname === 'string'),
        ) ||
        !mine ||
        !['EXACT', 'OVER_LIMIT', 'NO_SCORE', 'NOT_PARTICIPATING'].includes(mine.status) ||
        (mine.status === 'EXACT' &&
          (!Number.isSafeInteger(mine.rank) ||
            mine.rank < 1 ||
            mine.rank > 500 ||
            !validScore(mine.score)))
      ) {
        throw new Error('无效的榜单回执');
      }
      if (mine.status === 'EXACT') this.acknowledged = Math.max(this.acknowledged, mine.score);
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
      if (score === maxScore) message += '公开榜最多计入 100 万位顾客。';
      return { kind: 'public', mine, rows: list.data.slice(0, 10), message };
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

  mount(button: HTMLButtonElement, panel: HTMLElement, bestOrders: () => number): void {
    button.hidden = !this.api;
    panel.hidden = !!this.api;
    button.setAttribute('aria-expanded', 'false');
    if (!this.api) {
      render(panel, localOnly, bestOrders());
      return;
    }
    const dialog = panel.closest('dialog');
    const syncLabel = button.textContent;
    let offeredScore = bestOrders();
    const collapsedLabel = () => (offeredScore > 0 ? syncLabel : '查看接待总榜');
    button.textContent = collapsedLabel();
    let generation = 0;
    button.addEventListener('click', async () => {
      const request = ++generation;
      panel.hidden = !panel.hidden;
      button.setAttribute('aria-expanded', String(!panel.hidden));
      if (panel.hidden) {
        offeredScore = bestOrders();
        button.textContent = collapsedLabel();
        panel.removeAttribute('aria-busy');
        return;
      }
      button.textContent = '收起排行榜';
      panel.textContent = '正在读取接待总榜…';
      panel.setAttribute('aria-busy', 'true');
      const view = await this.load(offeredScore);
      if (request !== generation || !panel.isConnected || (dialog && !dialog.open)) return;
      button.hidden = view.kind === 'local';
      panel.removeAttribute('aria-busy');
      render(panel, view, bestOrders());
    });
  }
}
