import { playerLevel } from '../game/data/upgrades';
import { revenueRankSnapshot } from '../game/data/revenuePeriods';
import { SaveSystem } from '../game/systems/SaveSystem';
import { icon } from '../game/ui/icons';
import type { MarketPlatform } from './types';
import { NativeMarketRepository, type NativeStorage } from './xhsStorage';
import { MarketLeaderboard, type NativeLeaderboard, type RankShareSummary } from './xhsLeaderboard';
import { createMarketNoteActions, type MarketNoteStats, type MarketNoteTool } from './xhsNote';
import { mountManualLandscape } from './xhsLandscape';
import './xhs.css';

interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}
interface WindowInfo {
  safeArea?: Rect;
  windowWidth: number;
  windowHeight: number;
  menuButtons?: Partial<Record<'capsule' | 'back' | 'me' | 'share', Rect | null>>;
}
interface LaunchOptions {
  miniToolEnv?: { buildVersion?: string | number; windowInfo?: WindowInfo };
}
interface MiniTool extends Partial<NativeStorage>, Partial<NativeLeaderboard>, MarketNoteTool {
  getLaunchOptions?(): Promise<LaunchOptions>;
  getWindowInfo?(): Promise<WindowInfo>;
  share?(options: { type: 'image'; image_resource: string }): Promise<unknown>;
}
interface Container {
  miniTool?: MiniTool;
  launchOptions?: LaunchOptions;
}

function clientVersion(options?: LaunchOptions): number {
  const value = String(options?.miniToolEnv?.buildVersion ?? '');
  return /^[1-9]\d{6,}$/.test(value) && Number.isSafeInteger(Number(value))
    ? Math.floor(Number(value) / 1000)
    : 0;
}

/** An unavailable native read must not strand the player on the opening screen. */
function bootRead<T>(operation: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('容器暂未回应')), 2500);
    operation.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function setSafeArea(info: WindowInfo): void {
  const menu = info.menuButtons ?? {};
  const visible = (rect?: Rect | null): rect is Rect =>
    !!rect && rect.width > 0 && rect.height > 0 && Number.isFinite(rect.bottom);
  const rects = visible(menu.capsule)
    ? [menu.capsule]
    : [menu.back, menu.me, menu.share].filter(visible);
  const safeTop = info.safeArea?.top ?? NaN;
  const left = info.safeArea?.left ?? 0;
  const right = info.safeArea?.right ?? info.windowWidth;
  // The left HUD is narrower than half the safe width. Only controls over that half can block it.
  const middle = (left + right) / 2;
  let top = Number.isFinite(safeTop) ? safeTop : 0;
  let leftTop = top;
  for (const rect of rects) {
    top = Math.max(top, rect.bottom);
    if (
      !Number.isFinite(rect.left) ||
      !Number.isFinite(rect.right) ||
      (rect.left < middle && rect.right > left)
    ) {
      leftTop = Math.max(leftTop, rect.bottom);
    }
  }
  const insets = {
    top,
    'left-top': Number.isFinite(safeTop) && Number.isFinite(middle) ? leftTop : top,
    bottom: info.windowHeight - (info.safeArea?.bottom ?? info.windowHeight),
    left,
    right: info.windowWidth - right,
  };
  for (const [side, value] of Object.entries(insets)) {
    if (Number.isFinite(value))
      document.documentElement.style.setProperty('--market-' + side, Math.max(0, value) + 'px');
  }
}

function isLandscape(width: number, height: number): boolean {
  return width > height;
}

function viewportIsLandscape(): boolean {
  return isLandscape(window.innerWidth, window.innerHeight);
}

function matchesViewport(info: WindowInfo): boolean {
  return (
    info.windowWidth > 0 &&
    info.windowHeight > 0 &&
    isLandscape(info.windowWidth, info.windowHeight) === viewportIsLandscape()
  );
}

function applySafeArea(tool: MiniTool): void {
  let landscape = viewportIsLandscape();
  let revision = 0;
  let timer = 0;
  const refresh = async (ticket: number, retry: boolean) => {
    try {
      const info = await tool.getWindowInfo!();
      if (ticket !== revision) return;
      if (matchesViewport(info)) {
        setSafeArea(info);
      } else if (retry) {
        // The native capsule can finish layout after the WebView has resized.
        timer = window.setTimeout(() => void refresh(ticket, false), 250);
      }
    } catch {
      /* Keep the last safe layout or the CSS safe-area insets. */
    }
  };
  const schedule = (delay: number) => {
    const nextLandscape = viewportIsLandscape();
    if (nextLandscape !== landscape) {
      landscape = nextLandscape;
      for (const side of ['top', 'left-top', 'bottom', 'left', 'right'])
        document.documentElement.style.removeProperty('--market-' + side);
    }
    const ticket = ++revision;
    clearTimeout(timer);
    timer = window.setTimeout(() => void refresh(ticket, true), delay);
  };
  const resized = () => schedule(100);
  window.addEventListener('resize', resized);
  window.addEventListener('orientationchange', resized);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) schedule(0);
  });
  schedule(0);
}

function drawReport(
  canvas: HTMLCanvasElement,
  stats: MarketNoteStats,
  board?: RankShareSummary | null,
): void {
  canvas.width = 660;
  canvas.height = board ? 636 + 48 * board.top.length + (board.example ? 34 : 0) : 470;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const family = 'system-ui, "Microsoft YaHei", sans-serif';
  ctx.fillStyle = '#fff7df';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#24664c';
  ctx.fillRect(0, 0, 660, 116);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 36px ' + family;
  ctx.fillText('农场小超市 · 经营手账', 38, 72);
  ctx.fillStyle = '#213f33';
  const rows = [
    ['店长等级', String(stats.level)],
    ['累计接待', stats.orders.toLocaleString() + ' 位'],
    ['营业总收入', '$' + stats.revenue.toLocaleString()],
    ['本机最高营业总收入', '$' + stats.bestRevenue.toLocaleString()],
  ];
  rows.forEach(([label, value], i) => {
    const y = 180 + i * 76;
    ctx.textAlign = 'left';
    ctx.font = '25px ' + family;
    ctx.fillText(label, 42, y);
    ctx.textAlign = 'right';
    ctx.font = 'bold 34px ' + family;
    ctx.fillText(value, 618, y, 344);
    if (i < rows.length - 1) {
      ctx.fillStyle = '#dbdcc3';
      ctx.fillRect(42, y + 21, 576, 2);
      ctx.fillStyle = '#213f33';
    }
  });
  const summary = rows.map(([label, value]) => label + value);
  if (board) {
    ctx.fillStyle = '#e6efd7';
    ctx.fillRect(29, 463, 602, canvas.height - 492);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#24664c';
    ctx.font = 'bold 29px ' + family;
    ctx.fillText(board.title, 52, 512, 556);
    summary.push(board.title);
    let y = 550;
    if (board.example) {
      ctx.fillStyle = '#74521b';
      ctx.font = '21px ' + family;
      ctx.fillText('榜单样式演示 · 示例数据', 52, y);
      summary.push('榜单样式演示，示例数据');
      y += 34;
    }
    ctx.fillStyle = '#284c38';
    ctx.font = 'bold 24px ' + family;
    const personal = '我的名次 · ' + board.personal;
    ctx.fillText(personal, 52, y, 550);
    summary.push(personal);
    if (board.top.length) {
      ctx.fillStyle = '#bfcdb1';
      ctx.fillRect(52, y + 18, 556, 2);
      for (const { rank, revenue } of board.top) {
        y += 48;
        const title = `第 ${rank} 名`;
        const value = '$' + revenue.toLocaleString('en-US');
        ctx.textAlign = 'left';
        ctx.fillStyle = '#75521d';
        ctx.font = 'bold 23px ' + family;
        ctx.fillText(title, 52, y);
        ctx.textAlign = 'right';
        ctx.fillStyle = '#284c38';
        ctx.fillText(value, 608, y, 380);
        summary.push(title + value);
      }
    }
  }
  canvas.setAttribute('aria-label', summary.join('，'));
}

export async function openPlatform(): Promise<MarketPlatform> {
  const { miniTool: tool, launchOptions } = (window as Window & { xhs?: Container }).xhs ?? {};
  let options = launchOptions;
  let version = clientVersion(options);
  if (!version && typeof tool?.getLaunchOptions === 'function') {
    try {
      options = await bootRead(tool.getLaunchOptions());
      version = clientVersion(options);
    } catch {
      /* Session play is available. */
    }
  }
  document.documentElement.classList.add('market-xhs');
  mountManualLandscape();
  if (version >= 9490) {
    const initialWindow = options?.miniToolEnv?.windowInfo;
    if (initialWindow && matchesViewport(initialWindow)) setSafeArea(initialWindow);
    if (typeof tool?.getWindowInfo === 'function') applySafeArea(tool);
  }
  const storage =
    version >= 9460 &&
    typeof tool?.getStorage === 'function' &&
    typeof tool.setStorage === 'function'
      ? {
          getStorage: (options: { key: string }) => bootRead(tool.getStorage!(options)),
          setStorage: (options: { key: string; data: string }) => tool.setStorage!(options),
        }
      : undefined;
  const repo = new NativeMarketRepository(storage);
  await repo.load();
  const save = new SaveSystem(repo);
  const noteActions = createMarketNoteActions(tool, version);
  const leaderboard = new MarketLeaderboard(tool, version);
  return {
    save,
    mountPlayerPanel(engine, actions) {
      const bestRevenue = () => Math.max(engine.state.totalEarned, repo.bestRevenue);
      const getScores = () => revenueRankSnapshot(engine.state, bestRevenue());
      const getStats = (): MarketNoteStats => ({
        level: playerLevel(engine.state.xp),
        orders: engine.state.totalServed,
        revenue: engine.state.totalEarned,
        bestRevenue: bestRevenue(),
      });
      leaderboard.startAutoSync(getScores);
      const dialog = document.querySelector<HTMLDialogElement>('#account-dialog')!;
      const button = document.querySelector<HTMLButtonElement>('#account-button')!;
      const manage = document.querySelector<HTMLButtonElement>('#manage-button')!;
      const shortcuts = document.createElement('div');
      shortcuts.className = 'shop-shortcuts';
      manage.before(shortcuts);
      shortcuts.append(manage, button);
      button.className = 'shop-ledger-button';
      button.innerHTML = icon('star', 16) + '<span>手账</span>';
      button.title = '经营手账';
      button.setAttribute('aria-label', '查看经营手账');
      dialog.setAttribute('aria-label', '经营手账');
      dialog.addEventListener('close', actions.closed);
      return {
        open() {
          if (dialog.open) return;
          actions.opened();
          dialog.innerHTML = `<div class="dialog-heading"><h2>经营手账</h2><button class="icon-button" aria-label="关闭手账">${icon('close')}</button></div>
            <canvas id="market-report" role="img"></canvas>
            <div class="report-actions">
              <button id="post-report" type="button" class="primary-button">晒经营手账</button>
              <button id="share-report" type="button" class="secondary-button">分享给好友</button>
            </div>
            <p id="report-feedback" role="status"></p>
            <button id="save-report" type="button" class="secondary-button" hidden>保存手账图到相册</button>
            <section class="report-ranking" aria-label="营业收入排行榜">
              <h3>营业收入排行榜</h3>
              <button id="rank-report" type="button" class="secondary-button" aria-controls="market-leaderboard">查看排行榜</button>
              <div id="market-leaderboard" hidden></div>
            </section>`;
          const canvas = dialog.querySelector<HTMLCanvasElement>('canvas')!;
          drawReport(canvas, getStats());
          const createShareReport = async () => {
            const stats = getStats();
            const board = await leaderboard.getShareBoard(getScores);
            if (!dialog.open || !canvas.isConnected) return null;
            const image = document.createElement('canvas');
            drawReport(image, stats, board);
            return { image, stats };
          };
          dialog.querySelector('.icon-button')!.addEventListener('click', () => dialog.close());
          const share = dialog.querySelector<HTMLButtonElement>('#share-report')!;
          const feedback = dialog.querySelector<HTMLElement>('#report-feedback')!;
          const note = dialog.querySelector<HTMLButtonElement>('#post-report')!;
          const saveImage = dialog.querySelector<HTMLButtonElement>('#save-report')!;
          let inlineImage = false;
          const setBusy = (busy: boolean) => {
            note.disabled = share.disabled = saveImage.disabled = busy;
          };
          if (!noteActions.post) {
            note.hidden = true;
            saveImage.hidden = !noteActions.save;
          } else {
            note.addEventListener('click', async () => {
              if (note.disabled) return;
              setBusy(true);
              feedback.textContent = '';
              try {
                const report = await createShareReport();
                if (!report) return;
                const result = await noteActions.post!(report.image, report.stats, inlineImage);
                if (result.retryWithInlineImage) {
                  inlineImage = true;
                  note.textContent = '重试发笔记';
                }
                feedback.textContent = result.message;
                if (result.status === 'failed' && noteActions.save) saveImage.hidden = false;
              } finally {
                setBusy(false);
              }
            });
          }
          if (noteActions.save) {
            saveImage.addEventListener('click', async () => {
              if (saveImage.disabled) return;
              setBusy(true);
              feedback.textContent = '';
              try {
                const report = await createShareReport();
                if (report) feedback.textContent = (await noteActions.save!(report.image)).message;
              } finally {
                setBusy(false);
              }
            });
          }
          if (version < 9530 || typeof tool?.share !== 'function') share.hidden = true;
          else
            share.addEventListener('click', async () => {
              if (share.disabled) return;
              setBusy(true);
              feedback.textContent = '';
              try {
                const report = await createShareReport();
                if (!report) return;
                await tool.share!({
                  type: 'image',
                  image_resource: report.image.toDataURL('image/png'),
                });
              } catch (error) {
                const code = (error as { errCode?: number } | null)?.errCode;
                feedback.textContent =
                  code === 15503
                    ? '今天的分享次数已用完。'
                    : code === 15502
                      ? '请在小红书全屏中打开后分享。'
                      : '分享暂时不可用，可稍后再试。';
              } finally {
                setBusy(false);
              }
            });
          dialog.showModal();
          leaderboard.mount(
            dialog.querySelector<HTMLButtonElement>('#rank-report')!,
            dialog.querySelector<HTMLElement>('#market-leaderboard')!,
            getScores,
          );
        },
      };
    },
  };
}
