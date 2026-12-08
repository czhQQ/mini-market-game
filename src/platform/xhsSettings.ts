import type { GameEngine } from '../game/systems/GameEngine';
import type { SaveSystem } from '../game/systems/SaveSystem';
import { mountMovementSettings } from '../game/ui/MovementSettings';
import { confirmAction } from '../game/ui/ConfirmDialog';
import { isManualLandscapeEnabled, setManualLandscapeEnabled } from './xhsLandscape';

export function mountSettingsExtras(
  dialog: HTMLDialogElement,
  engine: GameEngine,
  save: SaveSystem,
  actions: { persist(): void; pauseChanged(): void; restoreReady(): void },
): void {
  const note = dialog.querySelector('#settings-save-note');
  if (note)
    note.textContent =
      save.durability() === false
        ? '暂时无法保存进度。请保持本页打开，稍后再试。'
        : '经营进度自动保存到当前设备。重新开店会保留本机最高营业总收入。';
  if (save.status === 'unavailable') {
    // An unreadable native slot may still contain progress. Restart only this session.
    const button = dialog.querySelector<HTMLButtonElement>('#reset-button');
    if (button) {
      button.id = 'restart-session';
      button.textContent = '重新进入';
      const description = button.parentElement?.querySelector('span');
      if (description)
        description.innerHTML = '重新进入小店<small>重新读取存档，本次未保存的进度将丢失。</small>';
      button.addEventListener('click', async () => {
        if (await confirmAction('重新进入小店？本次未保存的进度将丢失。')) actions.restoreReady();
      });
    }
  }
  dialog.querySelector('#market-display-title')?.insertAdjacentHTML(
    'afterend',
    `<label class="setting-row">
      <span><span id="market-landscape-label">横屏模式</span><small id="market-landscape-hint">开启后请把手机横过来。可在这里关闭，恢复竖屏。</small></span>
      <span class="market-settings-switch">
        <input type="checkbox" id="market-landscape-toggle" aria-labelledby="market-landscape-label" aria-describedby="market-landscape-hint">
        <span aria-hidden="true"></span>
      </span>
    </label>`,
  );
  const landscape = dialog.querySelector<HTMLInputElement>('#market-landscape-toggle');
  if (landscape) {
    landscape.checked = isManualLandscapeEnabled();
    landscape.addEventListener('change', () => setManualLandscapeEnabled(landscape.checked));
  }
  mountMovementSettings(dialog, engine, actions.persist);
  for (const [id, field] of [
    ['low-power', 'lowPower'],
    ['safe-pause', 'safePause'],
  ] as const) {
    const button = dialog.querySelector<HTMLInputElement>('#' + id)!;
    button.checked = engine.state[field];
    button.addEventListener('change', () => {
      engine.state[field] = button.checked;
      if (field === 'safePause') actions.pauseChanged();
      actions.persist();
    });
  }
}
