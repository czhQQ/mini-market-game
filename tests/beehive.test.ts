import { describe, expect, it } from 'vitest';
import { plotCount, productById, shelfBuilt } from '../src/game/data/products';
import { farmStandSpot, shelfStandSpot } from '../src/game/data/standSpots';
import { upgradeCost, xpForLevel } from '../src/game/data/upgrades';
import { GameEngine } from '../src/game/systems/GameEngine';
import { createInitialState, validateSave } from '../src/game/systems/SaveSystem';
import { applyUpgradeEffects } from '../src/game/systems/UpgradeSystem';
import { workerPriority } from '../src/game/systems/validateCareer';

const honey = productById('honey')!;

function market(level: number, helpers = 0): GameEngine {
  const state = createInitialState();
  Object.assign(state.upgrades, { expansion: 3, corn: 1, helpers });
  state.xp = xpForLevel(level);
  state.money = 2000;
  state.totalServed = 150;
  applyUpgradeEffects(state);
  return new GameEngine(state);
}

describe('farm honey', () => {
  it('unlocks one timed beehive and a physical shelf and preserves in-progress honey', () => {
    const engine = market(10);
    expect(engine.purchaseUpgrade('beehives')).toBe(false);
    expect(shelfBuilt(engine.state, honey)).toBe(false);
    expect(plotCount(engine.state, 'honey')).toBe(0);

    engine.state.xp = xpForLevel(11);
    const cost = upgradeCost(engine.state, 'beehives');
    expect(engine.purchaseUpgrade('beehives')).toBe(true);
    expect(engine.purchaseUpgrade('beehives')).toBe(false);
    expect(engine.state.money).toBe(2000 - cost);
    expect(shelfBuilt(engine.state, honey)).toBe(true);
    expect(plotCount(engine.state, 'honey')).toBe(1);

    engine.farming.update(honey.productionTime - 1);
    expect(engine.state.farms.honey.ready).toBe(0);
    const resumed = new GameEngine(validateSave(engine.snapshot())!);
    resumed.farming.update(1);
    expect(resumed.state.farms.honey.ready).toBe(1);
    expect(resumed.state.shelves.honey).toBe(0);

    resumed.state.player = farmStandSpot('honey', 0);
    resumed.update(240);
    expect(resumed.state.farms.honey.ready).toBe(0);
    expect(resumed.state.inventory.honey).toBe(1);
    resumed.state.player = shelfStandSpot(honey);
    resumed.update(240);
    expect(resumed.state.inventory.honey).toBe(0);
    expect(resumed.state.shelves.honey).toBe(1);
  });

  it('lets an assigned helper gather, carry and stock honey through regular work', () => {
    const engine = market(11, 1);
    expect(engine.purchaseUpgrade('beehives')).toBe(true);
    engine.farming.update(honey.productionTime * 2);
    const worker = engine.state.workers[0];
    Object.assign(worker, farmStandSpot('honey', 0));
    worker.priority = workerPriority('honey', engine.state);
    expect(worker.priority).toBe('honey');

    engine.workers.update(500);
    expect(engine.state.farms.honey.ready).toBe(0);
    expect(worker.basket.honey).toBe(2);
    expect(engine.state.shelves.honey).toBe(0);
    engine.workers.update(25_000);
    expect(worker.basket.honey).toBe(0);
    expect(engine.state.shelves.honey).toBe(2);
  });
});
