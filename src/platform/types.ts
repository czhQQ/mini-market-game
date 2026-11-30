import type { GameEngine } from '../game/systems/GameEngine';
import type { SaveSystem } from '../game/systems/SaveSystem';

export interface MarketPlatform {
  save: SaveSystem;
  mountPlayerPanel(
    engine: GameEngine,
    actions: {
      opened(): void;
      closed(): void;
      restored(): void;
    },
  ): { open(): void };
}
