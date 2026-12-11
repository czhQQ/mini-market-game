import { describe, expect, it } from 'vitest';
import { MARKET_RHYTHM } from '../src/game/data/marketRhythm';
import { xpForLevel } from '../src/game/data/upgrades';
import { GameEngine } from '../src/game/systems/GameEngine';
import { createInitialState } from '../src/game/systems/SaveSystem';
import { applyUpgradeEffects } from '../src/game/systems/UpgradeSystem';

function market(): GameEngine {
  const state = createInitialState();
  state.elapsed = 1;
  state.xp = xpForLevel(15);
  state.totalServed = 216;
  Object.assign(state.upgrades, { expansion: 4, corn: 1, pasteMachine: 1, grillMachine: 1 });
  applyUpgradeEffects(state);
  state.shelves.tomato = 12;
  state.marketRhythm.theme = ['tomatoPaste', 'grilledCorn'];
  return new GameEngine(state);
}

describe('forecasted demand', () => {
  it('steers some peak shoppers to the stocked feature and adds a unit to the request', () => {
    const engine = market();
    const { state } = engine;
    state.shelves.tomatoPaste = 12;
    state.hotFood.stock.grilledCorn = 8;
    state.marketRhythm.elapsedMs = MARKET_RHYTHM.prepareMs;
    engine.customers.update(4000);
    expect(state.customers[0]).toMatchObject({
      id: 217,
      targetProduct: 'tomatoPaste',
      targetQuantity: 2,
      basketCapacity: 7,
    });
  });

  it('keeps regular shopping available without the advertised goods', () => {
    const engine = market();
    engine.state.marketRhythm.elapsedMs = MARKET_RHYTHM.prepareMs;
    engine.customers.update(4000);
    expect(engine.state.customers[0]).toMatchObject({
      id: 217,
      targetProduct: 'tomato',
      targetQuantity: 1,
      basketCapacity: 6,
    });
  });

  it('keeps ordinary traffic during preparation and does not stack the manual rush boost', () => {
    const engine = market();
    engine.customers.update(2800);
    expect(engine.state.customers).toHaveLength(0);
    engine.customers.update(100);
    expect(engine.state.customers).toHaveLength(1);

    const rush = market();
    rush.state.marketRhythm.elapsedMs = MARKET_RHYTHM.prepareMs;
    rush.state.rush.remainingMs = 90_000;
    rush.customers.update(1300);
    expect(rush.state.customers).toHaveLength(0);
    rush.customers.update(150);
    expect(rush.state.customers).toHaveLength(1);
  });
});
