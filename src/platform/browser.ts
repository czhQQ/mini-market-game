import { AccountController } from '../auth/AccountController';
import { AuthClient } from '../auth/AuthClient';
import { GAME_CONFIG } from '../game/data/gameConfig';
import { playerLevel } from '../game/data/upgrades';
import { SaveSystem } from '../game/systems/SaveSystem';
import type { MarketPlatform } from './types';

export async function openPlatform(): Promise<MarketPlatform> {
  const key = GAME_CONFIG.saveKey;
  const save = new SaveSystem({
    read: () => localStorage.getItem(key),
    write: (value) => localStorage.setItem(key, value),
    clear: () => localStorage.removeItem(key),
    backup: (value) => localStorage.setItem(key + '.backup', value),
    readBackup: () => localStorage.getItem(key + '.backup'),
    backupRecovery: (value) => localStorage.setItem(key + '.recovery', value),
    readRecovery: () => localStorage.getItem(key + '.recovery'),
  });
  return {
    save,
    mountPlayerPanel(engine, actions) {
      const account = new AccountController(
        document.querySelector<HTMLDialogElement>('#account-dialog')!,
        document.querySelector<HTMLButtonElement>('#account-button')!,
        new AuthClient(import.meta.env.VITE_API_URL ?? ''),
        {
          opened: actions.opened,
          closed: actions.closed,
          cloud: {
            snapshot: () =>
              JSON.parse(JSON.stringify(engine.snapshot())) as Record<string, unknown>,
            preview: (text) => {
              const state = save.previewImport(text);
              return `level ${playerLevel(state.xp)}, $${state.money.toLocaleString()}, ${state.totalServed} paid orders`;
            },
            restore: (text) => {
              if (!save.restore(text))
                throw new Error(save.lastError ?? 'Could not restore this backup.');
              actions.restored();
            },
          },
        },
      );
      void account.initialize();
      return account;
    },
  };
}
