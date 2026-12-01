import { playerLevel } from '../game/data/upgrades';
import { SaveSystem } from '../game/systems/SaveSystem';
import { icon } from '../game/ui/icons';
import type { MarketPlatform } from './types';
import { NativeMarketRepository, type NativeStorage } from './xhsStorage';
import { MarketLeaderboard, type NativeLeaderboard } from './xhsLeaderboard';
import { createMarketNoteActions, type MarketNoteStats, type MarketNoteTool } from './xhsNote';
import './xhs.css';

interface Rect {
  top: number;
  bottom: number;
  width: number;
  height: number;
}
interface WindowInfo {
  safeArea?: Rect & { left: number; right: number };
  windowWidth: number;
  windowHeight: number;
  menuButtons?: Partial<Record<'capsule' | 'back' | 'me' | 'share', Rect | null>>;
}
interface LaunchOptions {
  miniToolEnv?: { buildVersion?: string | number };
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

function applySafeArea(tool: MiniTool): void {
  let revision = 0;
  const refresh = async () => {
    const ticket = ++revision;
    try {
      const info = await tool.getWindowInfo!();
      if (ticket !== revision) return;
      const menu = info.menuButtons ?? {};
      const visible = (r?: Rect | null) => !!r && r.width > 0 && r.height > 0;
      const rects = visible(menu.capsule) ? [menu.capsule] : [menu.back, menu.me, menu.share];
      let top = info.safeArea?.top ?? 0;
      for (const rect of rects) if (rect && visible(rect)) top = Math.max(top, rect.bottom);
      const insets = {
        top,
        bottom: info.windowHeight - (info.safeArea?.bottom ?? info.windowHeight),
        left: info.safeArea?.left ?? 0,
        right: info.windowWidth - (info.safeArea?.right ?? info.windowWidth),
      };
      for (const [side, value] of Object.entries(insets)) {
        if (Number.isFinite(value))
          document.documentElement.style.setProperty('--market-' + side, Math.max(0, value) + 'px');
      }
    } catch {
      /* CSS keeps the standard safe-area insets. */
    }
  };
  let timer = 0;
  const resized = () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => void refresh(), 100);
  };
  window.addEventListener('resize', resized);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void refresh();
  });
  void refresh();
}

function drawReport(canvas: HTMLCanvasElement, stats: MarketNoteStats): void {
  canvas.width = 660;
  canvas.height = 470;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const family = 'system-ui, "Microsoft YaHei", sans-serif';
  ctx.fillStyle = '#fff7df';
  ctx.fillRect(0, 0, 660, 470);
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
  canvas.setAttribute('aria-label', rows.map(([label, value]) => label + value).join('，'));
}

export async function openPlatform(): Promise<MarketPlatform> {
  const { miniTool: tool, launchOptions } = (window as Window & { xhs?: Container }).xhs ?? {};
  let version = clientVersion(launchOptions);
  if (!version && typeof tool?.getLaunchOptions === 'function') {
    try {
      version = clientVersion(await bootRead(tool.getLaunchOptions()));
    } catch {
      /* Session play is available. */
    }
  }
  document.documentElement.classList.add('market-xhs');
  if (version >= 9490 && typeof tool?.getWindowInfo === 'function') applySafeArea(tool);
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
            <section class="report-ranking" aria-label="营业总收入榜">
              <h3>营业总收入榜</h3>
              <button id="rank-report" type="button" class="secondary-button" aria-controls="market-leaderboard">同步最高营业总收入并看榜</button>
              <div id="market-leaderboard" hidden></div>
            </section>`;
          const canvas = dialog.querySelector<HTMLCanvasElement>('canvas')!;
          const bestRevenue = () => Math.max(engine.state.totalEarned, repo.bestRevenue);
          const stats: MarketNoteStats = {
            level: playerLevel(engine.state.xp),
            orders: engine.state.totalServed,
            revenue: engine.state.totalEarned,
            bestRevenue: bestRevenue(),
          };
          drawReport(canvas, stats);
          dialog.querySelector('.icon-button')!.addEventListener('click', () => dialog.close());
          const share = dialog.querySelector<HTMLButtonElement>('#share-report')!;
          const feedback = dialog.querySelector<HTMLElement>('#report-feedback')!;
          const note = dialog.querySelector<HTMLButtonElement>('#post-report')!;
          const saveImage = dialog.querySelector<HTMLButtonElement>('#save-report')!;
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
                const result = await noteActions.post!(canvas, stats);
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
                feedback.textContent = (await noteActions.save!(canvas)).message;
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
                await tool.share!({ type: 'image', image_resource: canvas.toDataURL('image/png') });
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
            bestRevenue,
          );
        },
      };
    },
  };
}
