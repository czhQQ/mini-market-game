import type { GameEngine } from '../game/systems/GameEngine';
import type { SaveSystem } from '../game/systems/SaveSystem';
import { mountMovementSettings } from '../game/ui/MovementSettings';
import { confirmAction } from '../game/ui/ConfirmDialog';

export function mountSettingsExtras(
  dialog: HTMLDialogElement,
  engine: GameEngine,
  save: SaveSystem,
  actions: { persist(): void; pauseChanged(): void; restoreReady(): void },
): void {
  const note = dialog.querySelector('p:last-child');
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
  dialog.insertAdjacentHTML(
    'beforeend',
    `
    <section class="comfort-settings"><h3>画面与暂停</h3>
    <label class="setting-row"><span>省电模式<small>减少渲染帧数，适合长时间经营。</small></span><input type="checkbox" id="low-power"></label>
    <label class="setting-row"><span>暂停时停止营业<small>打开管理、设置或暂停时，店内计时也会停止。</small></span><input type="checkbox" id="safe-pause"></label></section>`,
  );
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
