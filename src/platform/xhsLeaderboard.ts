import type { RevenueRankPeriod, RevenueRankSnapshot } from '../game/data/revenuePeriods';
import './xhsLeaderboard.css';

// Slot 2 preserves the existing lifetime scores. The two shorter periods post their own totals.
const boards = { day: 3, week: 4, all: 2 } as const;
type BoardNumber = (typeof boards)[RevenueRankPeriod];

interface RankQuery {
  board: BoardNumber;
  period: RevenueRankPeriod;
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
  submitScore(options: { board: BoardNumber; score: number }): Promise<{ score: number }>;
  getRankList(options: RankQuery): Promise<{ data: RankEntry[] }>;
  getMyRank(options: RankQuery): Promise<MyRank>;
}

export interface RankShareSummary {
  title: string;
  personal: string;
  top: Array<{ rank: number; revenue: number }>;
  example: boolean;
}

type MyRevenueRank =
  { status: 'EXACT'; rank: number; revenue: number } | Exclude<MyRank, { status: 'EXACT' }>;
type RevenueRow = { rank: number; revenue: number; nickname: string | null };
type BoardView =
  | { kind: 'local'; message: string }
  | { kind: 'error'; message: string }
  | { kind: 'public' | 'example'; rows: RevenueRow[]; mine: MyRevenueRank; message: string };
type PeriodState = {
  key: number;
  acknowledged: number;
  uncertain: number;
  attemptedFloor: number;
  checked: boolean;
  revision: number;
  cache?: { until: number; view: BoardView };
  reading?: { revision: number; promise: Promise<BoardView> };
};

const periods = ['day', 'week', 'all'] as const;
const columns: Record<RevenueRankPeriod, { label: string; title: string; local: string }> = {
  day: { label: '今日', title: '今日营业收入', local: '本机今日营业收入' },
  week: { label: '本周', title: '本周营业收入', local: '本机本周营业收入' },
  all: { label: '总榜', title: '营业总收入', local: '本机最高营业总收入' },
};
const maxScore = 1_000_000;
const dollarsPerScore = 10_000;
const maxRevenue = maxScore * dollarsPerScore;
const cacheMs = 30_000;
const syncMs = 60_000;
const localOnly: BoardView = { kind: 'local', message: '公开榜暂不可用，以下是本机经营记录。' };
const money = (revenue: number) => `$${revenue.toLocaleString('en-US')}`;
const queryFor = (period: RevenueRankPeriod): RankQuery => ({ board: boards[period], period });

function nearingRollover(period: RevenueRankPeriod): boolean {
  if (period === 'all') return false;
  const beijing = new Date(Date.now() + 8 * 3_600_000);
  return (
    (period === 'day' || beijing.getUTCDay() === 0) &&
    beijing.getUTCHours() === 23 &&
    beijing.getUTCMinutes() === 59 &&
    beijing.getUTCSeconds() >= 50
  );
}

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

async function readRank<T>(request: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await nativeCall(request);
    } catch (error) {
      const code = codeOf(error);
      const retries = code === 2002 ? 2 : code === 2008 || code === 2999 ? 1 : 0;
      if (attempt >= retries) throw error;
      await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** attempt));
    }
  }
}

function decodeMine(standing: MyRank): MyRevenueRank {
  if (standing?.status === 'EXACT') {
    if (!Number.isSafeInteger(standing.rank) || standing.rank < 1 || standing.rank > 500)
      throw new Error('无效的榜单名次');
    return { status: 'EXACT', rank: standing.rank, revenue: revenueFromScore(standing.score) };
  }
  if (
    standing?.status === 'NO_SCORE' ||
    standing?.status === 'NOT_PARTICIPATING' ||
    standing?.status === 'OVER_LIMIT'
  )
    return { status: standing.status, rank: null, score: null };
  throw new Error('无效的榜单回执');
}

function rankLabel(mine: MyRevenueRank): string {
  switch (mine.status) {
    case 'EXACT':
      return `第 ${mine.rank} 名`;
    case 'OVER_LIMIT':
      return '500 名以外';
    case 'NO_SCORE':
      return '本期暂无成绩';
    case 'NOT_PARTICIPATING':
      return '尚未上榜';
  }
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  content?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (content !== undefined) node.textContent = content;
  return node;
}

function renderPersonal(
  panel: HTMLElement,
  rank: string,
  statistic: string,
  revenue: number,
): void {
  const card = element('div', 'rank-personal');
  const place = element('div', 'rank-personal-column');
  const score = element('div', 'rank-personal-column rank-personal-amount');
  place.append(element('span', '', '我的名次'), element('strong', '', rank));
  score.append(element('span', '', statistic), element('strong', '', money(revenue)));
  card.append(place, score);
  panel.append(card);
}

function render(
  panel: HTMLElement,
  board: BoardView | null,
  period: RevenueRankPeriod,
  local: number,
): void {
  panel.textContent = '';
  if (!board || board.kind === 'local' || board.kind === 'error') {
    const waiting = !board;
    renderPersonal(panel, waiting ? '读取中' : '公开名次暂不可见', columns[period].local, local);
    const status = element('p', 'rank-status', board?.message ?? '正在读取排行榜…');
    status.setAttribute('role', 'status');
    panel.append(status);
    return;
  }
  if (board.kind === 'example') {
    panel.append(element('p', 'rank-example', '样式演示 · 示例数据'));
  }
  const exact = board.mine.status === 'EXACT';
  renderPersonal(
    panel,
    rankLabel(board.mine),
    exact ? columns[period].title : columns[period].local,
    board.mine.status === 'EXACT' ? board.mine.revenue : local,
  );
  if (board.message) panel.append(element('p', 'rank-status', board.message));
  if (!board.rows.length) {
    panel.append(element('p', 'rank-status', '本期还没有公开营业收入纪录。'));
    return;
  }
  const list = element('ol', 'rank-list');
  list.setAttribute('aria-label', `${columns[period].title}排行榜前十名`);
  for (const row of board.rows) {
    const entry = element('li', row.rank <= 3 ? `rank-medalist rank-medalist-${row.rank}` : '');
    const rank = element('span', 'rank-number', String(row.rank));
    rank.setAttribute('aria-label', `第 ${row.rank} 名`);
    entry.append(
      rank,
      element('span', 'rank-name', row.nickname?.trim() || '小店店长'),
      element('span', 'rank-score', money(row.revenue)),
    );
    list.append(entry);
  }
  panel.append(list);
}

function exampleFor(period: RevenueRankPeriod): BoardView {
  const factor = period === 'day' ? 1 : period === 'week' ? 5 : 17;
  const shops = [
    { nickname: '风铃杂货铺', revenue: 6480 },
    { nickname: '榆树街小店', revenue: 5192 },
    { nickname: '豆苗集市', revenue: 4600 },
    { nickname: '晴窗果篮', revenue: 3850 },
    { nickname: '巷口早餐铺', revenue: 3375 },
    { nickname: '春芽小站', revenue: 2960 },
  ];
  const rows = shops.map((row, index) => ({
    rank: index + 1,
    nickname: row.nickname,
    revenue: row.revenue * factor,
  }));
  return {
    kind: 'example',
    rows,
    mine: { status: 'EXACT', rank: 4, revenue: rows[3].revenue },
    message: '',
  };
}

export class MarketLeaderboard {
  private api?: NativeLeaderboard;
  private readonly states = new Map<RevenueRankPeriod, PeriodState>();
  private selected: RevenueRankPeriod = 'all';
  private quietUntil = 0;
  private refreshVisible?: (period?: RevenueRankPeriod) => void;

  constructor(
    tool: Partial<NativeLeaderboard> | undefined,
    version: number,
    private readonly previewExample = false,
  ) {
    if (
      !previewExample &&
      version >= 9510 &&
      typeof tool?.submitScore === 'function' &&
      typeof tool.getRankList === 'function' &&
      typeof tool.getMyRank === 'function'
    ) {
      this.api = tool as NativeLeaderboard;
    }
  }

  private stateFor(period: RevenueRankPeriod, key: number): PeriodState {
    const current = this.states.get(period);
    if (current?.key === key) return current;
    const next = {
      key,
      acknowledged: 0,
      uncertain: 0,
      attemptedFloor: 0,
      checked: false,
      revision: 0,
    };
    this.states.set(period, next);
    return next;
  }

  private invalidate(state: PeriodState): void {
    state.revision++;
    state.cache = undefined;
  }

  private acceptMine(state: PeriodState, mine: MyRevenueRank): void {
    state.checked = true;
    if (mine.status !== 'EXACT') return;
    state.acknowledged = Math.max(state.acknowledged, mine.revenue);
    if (state.uncertain <= state.acknowledged) state.uncertain = 0;
  }

  private bridgeError(error: unknown): BoardView {
    const code = codeOf(error);
    if (denied(code)) {
      this.api = undefined;
      this.refreshVisible?.();
      return localOnly;
    }
    if (code === 2009) this.quietUntil = Date.now() + cacheMs;
    const message =
      code === 2002
        ? '公开榜正在准备，请稍后查看。'
        : code === 2009
          ? '查看人数较多，请稍后再试。'
          : '公开榜暂时无法读取，请稍后再试。';
    return { kind: 'error', message };
  }

  async load(best: number, period: RevenueRankPeriod = 'all', periodKey = 0): Promise<BoardView> {
    if (this.previewExample) return exampleFor(period);
    const api = this.api;
    if (!api) return localOnly;
    const state = this.stateFor(period, periodKey);
    if (state.cache && state.cache.until > Date.now()) return state.cache.view;
    if (state.reading) {
      const reading = state.reading;
      const view = await reading.promise;
      if (reading.revision !== state.revision) return this.load(best, period, periodKey);
      return this.api ? view : localOnly;
    }
    if (this.quietUntil > Date.now())
      return { kind: 'error', message: '查看人数较多，请稍后再试。' };

    const reading = {
      revision: state.revision,
      promise: this.fetchBoard(api, period, state, best >= maxRevenue),
    };
    state.reading = reading;
    let view: BoardView;
    try {
      view = await reading.promise;
    } finally {
      state.reading = undefined;
    }
    if (state.revision !== reading.revision) return this.load(best, period, periodKey);
    state.cache = { until: Date.now() + cacheMs, view };
    return this.api ? view : localOnly;
  }

  private async fetchBoard(
    api: NativeLeaderboard,
    period: RevenueRankPeriod,
    state: PeriodState,
    capped: boolean,
  ): Promise<BoardView> {
    try {
      const query = queryFor(period);
      const [list, standing] = await Promise.all([
        readRank(() => api.getRankList(query)),
        readRank(() => api.getMyRank(query)),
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
        )
      ) {
        throw new Error('无效的榜单回执');
      }
      const mine = decodeMine(standing);
      this.acceptMine(state, mine);
      const rows = list.data
        .slice(0, 10)
        .map(({ rank, score, nickname }) => ({ rank, revenue: revenueFromScore(score), nickname }));
      const message = state.uncertain
        ? '本次成绩正在确认，当前显示公开榜已登记的纪录。'
        : state.attemptedFloor > state.acknowledged
          ? '当前显示榜单已登记的成绩。'
          : capped
            ? `公开榜收入上限为 ${money(maxRevenue)}。`
            : '';
      return { kind: 'public', rows, mine, message };
    } catch (error) {
      return this.bridgeError(error);
    }
  }

  private async publish(
    getScores: () => RevenueRankSnapshot,
    period: RevenueRankPeriod,
    isActive: () => boolean,
  ): Promise<void> {
    const api = this.api;
    if (!api || this.quietUntil > Date.now() || nearingRollover(period)) return;
    const entry = getScores()[period];
    const revenue =
      Number.isSafeInteger(entry.revenue) && entry.revenue > 0
        ? Math.min(entry.revenue, maxRevenue)
        : 0;
    if (!revenue) return;
    const state = this.stateFor(period, entry.key);
    try {
      if (!state.checked || state.uncertain) {
        const mine = decodeMine(await nativeCall(() => api.getMyRank(queryFor(period))));
        this.acceptMine(state, mine);
        if (state.uncertain && mine.status !== 'OVER_LIMIT') {
          // This query confirmed the old attempt did not reach the requested amount.
          // Keep its amount as a floor, so a background job never replays an uncertain write.
          state.attemptedFloor = state.uncertain;
          state.uncertain = 0;
          this.invalidate(state);
        }
      }
      if (
        revenue <= Math.max(state.acknowledged, state.uncertain, state.attemptedFloor) ||
        !isActive() ||
        api !== this.api ||
        nearingRollover(period) ||
        getScores()[period].key !== entry.key
      )
        return;

      try {
        const result = await nativeCall(() =>
          api.submitScore({ board: boards[period], score: revenue / dollarsPerScore }),
        );
        if (revenueFromScore(result?.score) < revenue) throw new Error('无效的成绩回执');
        // Native writes return the all-time best even on period boards.
        state.acknowledged = revenue;
        state.uncertain = 0;
        this.invalidate(state);
        this.refreshVisible?.(period);
      } catch (error) {
        const code = codeOf(error);
        if (code === 2004 || code === undefined) {
          state.uncertain = revenue;
          this.invalidate(state);
        } else {
          this.bridgeError(error);
        }
      }
    } catch (error) {
      this.bridgeError(error);
    }
  }

  startAutoSync(getScores: () => RevenueRankSnapshot): () => void {
    if (!this.api) return () => {};
    let stopped = false;
    let busy = false;
    let last = -Infinity;
    let interval: ReturnType<typeof setInterval> | undefined;
    const isActive = () => !stopped && document.visibilityState !== 'hidden';
    const sync = async () => {
      if (!this.api || !isActive() || busy || Date.now() - last < syncMs) return;
      busy = true;
      last = Date.now();
      try {
        for (const period of ['all', 'day', 'week'] as const) {
          if (!this.api || !isActive()) break;
          await this.publish(getScores, period, isActive);
        }
      } finally {
        busy = false;
      }
    };
    const tick = () => {
      void sync();
    };
    const initial = setTimeout(() => {
      tick();
      interval = setInterval(tick, syncMs);
    }, 1800);
    document.addEventListener('visibilitychange', tick);
    return () => {
      stopped = true;
      clearTimeout(initial);
      if (interval !== undefined) clearInterval(interval);
      document.removeEventListener('visibilitychange', tick);
    };
  }

  async getShareBoard(getScores: () => RevenueRankSnapshot): Promise<RankShareSummary | null> {
    const period = this.selected;
    const entry = getScores()[period];
    const view = await this.load(entry.revenue, period, entry.key);
    if (getScores()[period].key !== entry.key) return null;
    if (view.kind !== 'public' && view.kind !== 'example') return null;
    if (view.mine.status !== 'EXACT' && !view.rows.length) return null;
    const example = view.kind === 'example';
    const personal = rankLabel(view.mine);
    return {
      title: `营业收入榜 · ${columns[period].label}`,
      personal:
        view.mine.status === 'EXACT' ? `${personal} · ${money(view.mine.revenue)}` : personal,
      top: view.rows.slice(0, 3).map(({ rank, revenue }) => ({ rank, revenue })),
      example,
    };
  }

  mount(button: HTMLButtonElement, panel: HTMLElement, getScores: () => RevenueRankSnapshot): void {
    const canOpen = !!this.api || this.previewExample;
    const buttonLabel = this.previewExample ? '查看榜单样式演示' : '查看排行榜';
    button.hidden = !canOpen;
    button.textContent = '收起排行榜';
    button.setAttribute('aria-expanded', 'true');
    panel.hidden = false;
    panel.textContent = '';
    panel.classList.add('rank-board');
    const dialog = panel.closest('dialog');
    const list = element('div', 'rank-periods');
    list.setAttribute('role', 'tablist');
    list.setAttribute('aria-label', '营业收入统计周期');
    const body = element('div', 'rank-results');
    body.id = panel.id + '-view';
    body.setAttribute('role', 'tabpanel');
    body.tabIndex = 0;
    panel.append(list, body);
    let generation = 0;
    const tabs = periods.map((period) => {
      const tab = element('button', 'rank-period', columns[period].label);
      tab.id = panel.id + '-' + period;
      tab.type = 'button';
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-controls', body.id);
      tab.addEventListener('click', () => {
        this.selected = period;
        void update();
      });
      list.append(tab);
      return tab;
    });

    const select = () => {
      for (const [index, period] of periods.entries()) {
        const selected = this.selected === period;
        tabs[index].setAttribute('aria-selected', String(selected));
        tabs[index].tabIndex = selected ? 0 : -1;
        if (selected) body.setAttribute('aria-labelledby', tabs[index].id);
      }
    };
    const update = async (showLoading = true): Promise<void> => {
      const request = ++generation;
      const period = this.selected;
      const entry = getScores()[period];
      select();
      if (!this.api && !this.previewExample) {
        button.hidden = true;
        body.removeAttribute('aria-busy');
        render(body, localOnly, period, entry.revenue);
        return;
      }
      if (showLoading) render(body, null, period, entry.revenue);
      body.setAttribute('aria-busy', 'true');
      const view = await this.load(entry.revenue, period, entry.key);
      if (request !== generation || !panel.isConnected || panel.hidden || (dialog && !dialog.open))
        return;
      body.removeAttribute('aria-busy');
      const latest = getScores()[period];
      if (latest.key !== entry.key) {
        void update();
        return;
      }
      if (view.kind === 'local') button.hidden = true;
      render(body, view, period, latest.revenue);
    };
    list.addEventListener('keydown', (event) => {
      const index = periods.indexOf(this.selected);
      const next =
        event.key === 'ArrowLeft'
          ? (index + periods.length - 1) % periods.length
          : event.key === 'ArrowRight'
            ? (index + 1) % periods.length
            : event.key === 'Home'
              ? 0
              : event.key === 'End'
                ? periods.length - 1
                : -1;
      if (next < 0) return;
      event.preventDefault();
      tabs[next].focus();
      this.selected = periods[next];
      void update();
    });
    button.addEventListener('click', () => {
      panel.hidden = !panel.hidden;
      button.setAttribute('aria-expanded', String(!panel.hidden));
      button.textContent = panel.hidden ? buttonLabel : '收起排行榜';
      if (panel.hidden) {
        generation++;
        body.removeAttribute('aria-busy');
        return;
      }
      void update();
    });
    this.refreshVisible = (period) => {
      if (period && period !== this.selected) return;
      if (!panel.isConnected || panel.hidden || (dialog && !dialog.open)) return;
      void update(false);
    };
    void update();
  }
}
