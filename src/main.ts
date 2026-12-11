import { html, initializeLanguage, t } from './i18n';
import { loadPlayerArt } from './game/rendering/PlayerCharacter';
import { loadMarketArt } from './game/rendering/MarketArt';
import { confirmAction } from './game/ui/ConfirmDialog';
import '../styles/main.css';
import { openPlatform } from './platform/browser';
import { supportsKeyboardControls } from './platform/input';
import { helpContent } from './game/ui/HelpPanel';
import { GAME_CONFIG } from './game/data/gameConfig';
import { avaAtHandoff, avaHandoffUnlocked, avaRecoverableCount } from './game/data/avaOrders';
import { atFishBank, fisheryUnlocked } from './game/data/fishery';
import {
  HOT_FOOD_INGREDIENTS,
  HOT_FOOD_MENU,
  atHotFoodCounter,
  hotFoodStationAt,
} from './game/data/hotFood';
import { CAMERA_ZOOM, clampCameraZoom } from './game/data/cameraConfig';
import { MACHINES, equipmentSpeed } from './game/data/machines';
import { marketRhythmUnlocked, marketRhythmView } from './game/data/marketRhythm';
import { plotCount, productById, PRODUCTS } from './game/data/products';
import {
  playerLevel,
  UPGRADES,
  upgradeAvailable,
  upgradeById,
  upgradeCost,
  requiredPlayerLevel,
  requiredOrders,
  checkoutDuration,
  cashierSpeedMultiplier,
  LEVEL_MILESTONES,
  SHELF_COLUMNS,
  shelfRows,
  xpForLevel,
} from './game/data/upgrades';
import { helperSpeedMultiplier } from './game/systems/WorkerSystem';
import { GameRuntime } from './game/GameRuntime';
import { AudioManager } from './game/managers/AudioManager';
import { GameEngine } from './game/systems/GameEngine';
import { Hud } from './game/ui/Hud';
import { icon, productIcon } from './game/ui/icons';
import {
  cashierReport,
  goalsPanel,
  insightPanel,
  productionPanel,
  refreshStaffPanel,
  staffPanel,
} from './game/ui/BusinessPanels';
import {
  avaHandoffPanel,
  avaOrdersPanel,
  avaPanelStateKey,
  refreshAvaOrdersPanel,
} from './game/ui/AvaOrderPanels';
import { fisheryPanel, fisherySupplyPanel, refreshFisheryPanel } from './game/ui/FisheryPanels';
import {
  hotFoodCounterPanel,
  hotFoodOverview,
  hotFoodStaffCard,
  refreshHotFoodCounter,
} from './game/ui/HotFoodPanel';
import { marketSettingsPanel } from './game/ui/MarketSettingsPanel';
import { marketRhythmPanel, refreshMarketRhythmPanel } from './game/ui/MarketRhythmPanel';
import { recommendedUpgrades } from './game/systems/BusinessInsights';
import { hasClaimableCareerRewards } from './game/systems/CareerSystem';
import { RUSH_TIERS, rushRequirement, type RushTier } from './game/systems/RushHourSystem';
import { workerPriority } from './game/systems/validateCareer';
import { mountSettingsExtras } from './game/ui/SettingsExtras';
import type {
  BusinessContract,
  HotFoodDish,
  MachineId,
  ProductId,
  ShopStyle,
  UpgradeDefinition,
  UpgradeId,
} from './game/types';

async function openMarket(): Promise<void> {
  await initializeLanguage();
  const app = document.querySelector<HTMLElement>('#app')!;
  if (!app.firstElementChild) app.textContent = t('Opening the market…');
  const [platform] = await Promise.all([openPlatform(), loadMarketArt(), loadPlayerArt()]);
  const { save } = platform;
  const engine = new GameEngine(save.load());
  const audio = new AudioManager();
  audio.setEnabled(engine.state.soundEnabled);
  audio.setVolumes(engine.state.effectsVolume, engine.state.musicVolume);
  let paused = false;
  let ready = false;
  let dialogWasPaused = false;
  let managementWasPaused = false;
  let managementSessionActive = false;
  type ManagementCategory = UpgradeDefinition['category'] | 'goals';
  let managementCategory: ManagementCategory = 'store';
  let selectedRushTier: RushTier = 'gentle';
  let managementMessage = '';
  let managementStateKey = '';
  let accountWasPaused = false;
  const hud = new Hud(document.querySelector('#app')!, {
    account: () => accountController.open(),
    sound: toggleSound,
    pause: () => setPaused(!paused),
    settings: () => showDialog('settings'),
    help: () => showDialog('help'),
    manage: () => showManagement(),
    staff: () => showManagement('staff'),
    avaHandoff: showAvaHandoff,
    avaShelfPickup: (product) => {
      if (!paused && engine.avaOrders.takeFromNearbyShelf(product)) hud.update(engine.state);
    },
    hotFoodCounter: showHotFoodCounter,
    hotFoodPickup: (product) => {
      if (!paused && engine.hotFood.takeFromNearbyShelf(product)) hud.update(engine.state);
    },
    hotFoodShelf: (dish, nearby) => {
      if (paused) return;
      if (!nearby) runtime.showHotFoodShelf(dish);
      else if (engine.hotFood.stockDish(dish)) {
        runtime.persist();
        hud.update(engine.state);
      }
    },
    fisherySupplies: showFisherySupplies,
    marketRhythm: () => {
      showManagement('goals');
      document.querySelector<HTMLElement>('#market-rhythm-heading')?.focus({ preventScroll: true });
    },
  });
  let runtime: GameRuntime;
  try {
    runtime = new GameRuntime(document.querySelector('#game-canvas')!, {
      engine,
      save,
      audio,
      hud,
      refreshMenus: () => {
        refreshManagement();
        refreshAvaHandoff();
        if (fisheryDialog.open) refreshFisheryPanel(fisheryDialog, engine.state);
        if (hotFoodDialog.open) refreshHotFoodCounter(hotFoodDialog, engine.state, hotFoodStation);
      },
    });
    ready = true;
    document.querySelector('#loading')!.remove();
    hud.setSaved(save.durability());
    save.onSettled(() => hud.setSaved(save.durability()));
  } catch (error) {
    console.error('The 3D market could not start.', error);
    document.querySelector('#loading')!.innerHTML = html(
      '<strong>The 3D market needs WebGL 2.</strong><p>Try an updated browser with hardware acceleration enabled. Your saved market is safe.</p><button class="primary-button" id="retry-game">Try again</button>',
    );
    document.querySelector('#retry-game')!.addEventListener('click', () => location.reload());
  }

  const accountController = platform.mountPlayerPanel(engine, {
    opened: () => {
      accountWasPaused = paused;
      setPaused(true);
    },
    closed: () => {
      if (!accountWasPaused) setPaused(false);
    },
    restored: () => {
      resetting = true;
      runtime.setPaused(true);
      location.reload();
    },
  });

  function setPaused(value: boolean): void {
    if (!ready) return;
    paused = value;
    runtime.setControlsBlocked(paused);
    runtime.setPaused(paused && engine.state.safePause);
    if (paused) {
      runtime.persist();
    } else {
      runtime.setPaused(false);
      audio.unlock();
      document.querySelector<HTMLElement>('#game-canvas')!.focus({ preventScroll: true });
    }
    hud.setPaused(paused, engine.state.safePause);
  }

  function toggleSound(): void {
    if (!ready) return;
    audio.unlock();
    engine.state.soundEnabled = !engine.state.soundEnabled;
    audio.setEnabled(engine.state.soundEnabled);
    hud.update(engine.state);
    runtime.persist();
    if (!document.querySelector('dialog[open]'))
      document.querySelector<HTMLElement>('#game-canvas')!.focus({ preventScroll: true });
  }

  function showDialog(kind: 'settings' | 'help'): void {
    if (!ready || document.querySelector('dialog[open]')) return;
    const dialog = document.querySelector<HTMLDialogElement>('#settings-dialog')!;
    dialogWasPaused = paused;
    setPaused(true);
    dialog.classList.toggle('market-settings-dialog', kind === 'settings');
    dialog.innerHTML = html(
      kind === 'settings'
        ? marketSettingsPanel(engine.state)
        : `<div class="dialog-heading"><h2>Small steps. Fresh starts.</h2><button class="icon-button" id="dialog-close" aria-label="Close dialog">${icon('close')}</button></div><p>Gold footprint circles show a place to stand. They turn green when you are close enough to collect, stock, or load items.</p>${helpContent()}`,
    );
    dialog.querySelector('#dialog-close')!.addEventListener('click', () => dialog.close());
    if (kind === 'settings')
      mountSettingsExtras(dialog, engine, save, {
        persist: () => runtime.persist(),
        pauseChanged: () => setPaused(paused),
        restoreReady: () => {
          resetting = true;
          runtime.setPaused(true);
          location.reload();
        },
      });
    const zoomSlider = dialog.querySelector<HTMLInputElement>('#camera-zoom');
    const applyZoom = (value: number) => {
      engine.state.cameraZoom = clampCameraZoom(value);
      runtime.world.setZoom(engine.state.cameraZoom);
      const percent = Math.round(engine.state.cameraZoom * 100);
      zoomSlider!.value = String(percent);
      zoomSlider!.setAttribute('aria-valuetext', t(`${percent}% zoom`));
      dialog.querySelector('#camera-zoom-value')!.textContent = t(`${percent}%`);
      dialog.querySelector<HTMLButtonElement>('#reset-zoom')!.disabled =
        engine.state.cameraZoom === CAMERA_ZOOM.default;
      runtime.persist();
    };
    zoomSlider?.addEventListener('input', () => applyZoom(Number(zoomSlider.value) / 100));
    dialog.querySelector('#reset-zoom')?.addEventListener('click', () => {
      applyZoom(CAMERA_ZOOM.default);
      zoomSlider!.focus();
    });
    for (const [id, field] of [
      ['effects-volume', 'effectsVolume'],
      ['music-volume', 'musicVolume'],
    ] as const) {
      dialog.querySelector<HTMLInputElement>(`#${id}`)?.addEventListener('input', (event) => {
        engine.state[field] = Number((event.target as HTMLInputElement).value) / 100;
        audio.setVolumes(engine.state.effectsVolume, engine.state.musicVolume);
        runtime.persist();
      });
    }
    dialog.querySelector('#dialog-sound')?.addEventListener('click', () => {
      toggleSound();
      dialog.querySelector('#dialog-sound')!.textContent = t(
        engine.state.soundEnabled ? 'Sound on' : 'Sound off',
      );
    });
    dialog.querySelector('#reset-button')?.addEventListener('click', () => {
      dialog.innerHTML = html(
        `<div class="dialog-heading"><h2>Start fresh?</h2></div><p>This will erase your money, upgrades, and farm progress on this device. This cannot be undone.</p><div class="dialog-actions"><button id="cancel-reset" class="secondary-button">Keep my market</button><button id="confirm-reset" class="danger-button">Yes, reset game</button></div>`,
      );
      dialog.querySelector('#cancel-reset')!.addEventListener('click', () => dialog.close());
      dialog.querySelector('#confirm-reset')!.addEventListener('click', async (event) => {
        const button = event.currentTarget as HTMLButtonElement;
        button.disabled = true;
        // Stop autosaves before queuing a native reset, including while its acknowledgment is pending.
        resetting = true;
        runtime.setPaused(true);
        if (save.reset(engine.state) && (await save.whenSettled())) {
          location.reload();
          return;
        }
        resetting = false;
        runtime.setPaused(paused && engine.state.safePause);
        dialog.innerHTML = html(
          '<h2>Reset unavailable</h2><p>Your browser blocked access to storage. Please check site storage permissions and reload.</p><form method="dialog"><button class="secondary-button">Close</button></form>',
        );
      });
    });
    dialog.showModal();
  }

  const managementTabs: Array<{
    id: ManagementCategory;
    title: string;
    icon: string;
    subtitle: string;
  }> = [
    { id: 'goals', title: 'Goals', icon: 'star', subtitle: 'Build a business at your own pace.' },
    { id: 'store', title: 'Store', icon: 'manage', subtitle: 'Make room for the next good thing.' },
    {
      id: 'farms',
      title: 'Farms',
      icon: 'leaf',
      subtitle: 'Every plot grows its own fresh harvest.',
    },
    {
      id: 'machines',
      title: 'Machines',
      icon: 'machine',
      subtitle: 'Turn fresh ingredients into something more.',
    },
    {
      id: 'staff',
      title: 'Staff',
      icon: 'worker',
      subtitle: 'A little help makes a growing market easier.',
    },
  ];

  function showManagement(category?: ManagementCategory): void {
    if (!ready || document.querySelector('dialog[open]')) return;
    const dialog = document.querySelector<HTMLDialogElement>('#management-dialog')!;
    if (category) {
      managementCategory = category;
      const content = dialog.querySelector<HTMLElement>('.management-content');
      if (content) content.scrollTop = 0;
    }
    managementWasPaused = paused;
    managementSessionActive = true;
    managementMessage = '';
    setPaused(true);
    renderManagement();
    dialog.showModal();
  }

  const handoffDialog = document.querySelector<HTMLDialogElement>('#ava-handoff-dialog')!;
  let handoffWasPaused = false;
  let handoffStateKey = '';

  function renderAvaHandoff(): void {
    handoffDialog.innerHTML = html(avaHandoffPanel(engine.state));
    handoffStateKey = avaPanelStateKey(engine.state);
  }

  function refreshAvaHandoff(): void {
    if (!handoffDialog.open) return;
    if (handoffStateKey !== avaPanelStateKey(engine.state)) {
      const activeId = document.activeElement?.id;
      renderAvaHandoff();
      const active = activeId && document.getElementById(activeId);
      const focus =
        active && handoffDialog.contains(active)
          ? active
          : handoffDialog.querySelector<HTMLElement>('#ava-handoff-close');
      focus?.focus({ preventScroll: true });
    }
    refreshAvaOrdersPanel(handoffDialog, engine.state);
  }

  function showAvaHandoff(): void {
    if (!ready || document.querySelector('dialog[open]') || !avaHandoffUnlocked(engine.state))
      return;
    if (!avaAtHandoff(engine.state)) {
      runtime.showAvaHandoff();
      return;
    }
    handoffWasPaused = paused;
    setPaused(true);
    renderAvaHandoff();
    handoffDialog.showModal();
  }

  handoffDialog.addEventListener('close', () => {
    if (!handoffWasPaused) setPaused(false);
    hud.update(engine.state);
  });
  handoffDialog.addEventListener('click', (event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>('button');
    if (!button || button.disabled) return;
    if (button.id === 'ava-handoff-close') {
      handoffDialog.close();
      return;
    }
    let message: string;
    if (button.id === 'ava-reclaim' && engine.avaOrders.reclaim() > 0) {
      message = avaRecoverableCount(engine.state)
        ? 'Some goods reclaimed. Come back with space in your basket.'
        : 'All goods reclaimed. Ava will post a new order.';
    } else if (button.id === 'ava-buy-combo' && engine.buyComboDisplay()) {
      message = 'Combo display placed by the entrance.';
    } else {
      return;
    }
    runtime.persist();
    hud.update(engine.state);
    renderAvaHandoff();
    handoffDialog.querySelector('#ava-handoff-feedback')!.textContent = t(message);
    const nextAction =
      handoffDialog.querySelector<HTMLButtonElement>('#ava-reclaim:not(:disabled)') ??
      handoffDialog.querySelector<HTMLButtonElement>('#ava-handoff-close');
    nextAction?.focus({ preventScroll: true });
  });

  const fisheryDialog = document.querySelector<HTMLDialogElement>('#fishery-supply-dialog')!;
  let fisheryWasPaused = false;

  function showFisherySupplies(): void {
    const state = engine.state;
    if (
      !ready ||
      document.querySelector('dialog[open]') ||
      !fisheryUnlocked(state) ||
      !atFishBank(state)
    )
      return;
    fisheryWasPaused = paused;
    setPaused(true);
    fisheryDialog.innerHTML = html(fisherySupplyPanel(state));
    refreshFisheryPanel(fisheryDialog, state);
    fisheryDialog.showModal();
  }

  fisheryDialog.addEventListener('close', () => {
    if (!fisheryWasPaused) setPaused(false);
    hud.update(engine.state);
  });
  fisheryDialog.addEventListener('click', (event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>('button');
    if (!button || button.disabled) return;
    if (button.id === 'fishery-close') {
      fisheryDialog.close();
      return;
    }
    if (button.id === 'supply-find-fish-tank') {
      fisheryDialog.close();
      runtime.showFisheryLocation('tank');
      return;
    }
    const fry = button.id === 'buy-fish-fry';
    const changed = fry
      ? engine.fishery.buyFry()
      : button.dataset.buyFish !== undefined &&
        engine.fishery.buyFish(Number(button.dataset.buyFish));
    if (changed) {
      runtime.persist();
      hud.update(engine.state);
      const notice = fisheryDialog.querySelector<HTMLElement>('#fishery-notice');
      if (notice) {
        notice.textContent = t(fry ? 'Fish fry added.' : 'Fresh fish purchased.');
        notice.hidden = false;
      }
    }
    refreshFisheryPanel(fisheryDialog, engine.state);
  });

  const hotFoodDialog = document.querySelector<HTMLDialogElement>('#hot-food-dialog')!;
  let hotFoodWasPaused = false;
  let hotFoodStation: HotFoodDish | null = null;

  function showHotFoodCounter(): void {
    if (!ready || document.querySelector('dialog[open]') || !atHotFoodCounter(engine.state)) return;
    hotFoodWasPaused = paused;
    setPaused(true);
    hotFoodStation = hotFoodStationAt(engine.state);
    hotFoodDialog.innerHTML = html(hotFoodCounterPanel(engine.state, hotFoodStation));
    refreshHotFoodCounter(hotFoodDialog, engine.state, hotFoodStation);
    hotFoodDialog.showModal();
  }

  hotFoodDialog.addEventListener('close', () => {
    if (!hotFoodWasPaused) setPaused(false);
    hud.update(engine.state);
  });
  hotFoodDialog.addEventListener('click', (event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>('button');
    if (!button || button.disabled) return;
    const ingredient = HOT_FOOD_INGREDIENTS.find((id) => id === button.dataset.hotFoodRoute);
    const worktable = HOT_FOOD_MENU.find((dish) => dish === button.dataset.findWorktable);
    if (button.id === 'hot-food-close' || ingredient || worktable) {
      hotFoodDialog.close();
      if (ingredient) runtime.showHotFoodLocation(ingredient);
      if (worktable) runtime.showHotFoodWorktable(worktable);
      return;
    }

    const { hotFood } = engine;
    const { hotFoodStage, hotFoodCook, hotFoodPack, hireChef, chefStation, chefTarget } =
      button.dataset;
    const dish = HOT_FOOD_MENU.find(
      (entry) => entry === (hotFoodStage ?? hotFoodCook ?? hotFoodPack ?? hireChef ?? chefStation),
    );
    let feedback = '';
    if (dish) {
      if (hotFoodStage && hotFood.stageIngredients(dish))
        feedback = 'Ingredients set aside at the counter';
      else if (hotFoodCook && hotFood.startCooking(dish)) feedback = 'Cooking started';
      else if (hotFoodPack && hotFood.pickUpDish(dish)) {
        runtime.persist();
        hotFoodDialog.close();
        runtime.showHotFoodShelf(dish);
        return;
      } else if (hireChef && hotFood.hireChef(dish)) feedback = 'Chef hired';
      else if (
        (chefTarget === '2' || chefTarget === '4') &&
        hotFood.setChefTarget(dish, chefTarget === '2' ? 2 : 4)
      )
        feedback = 'Chef plan updated';
    } else if (button.id === 'hot-food-release' && hotFood.releaseIngredients()) {
      feedback = 'Ingredients returned to your basket';
    }
    if (!feedback) return;

    runtime.persist();
    if (hotFoodCook && engine.state.safePause) {
      hotFoodDialog.close();
      return;
    }
    refreshHotFoodCounter(hotFoodDialog, engine.state, hotFoodStation);
    hotFoodDialog.querySelector('#hot-food-feedback')!.textContent = t(feedback);
    if (button.hidden || button.disabled)
      hotFoodDialog.querySelector<HTMLElement>('#hot-food-close')!.focus();
    hud.update(engine.state);
  });

  function upgradePresentation(upgrade: UpgradeDefinition): {
    current: string;
    next: string;
    detail: string;
    level: string;
  } {
    const state = engine.state;
    const level = state.upgrades[upgrade.id];
    const next = Math.min(upgrade.maxLevel, level + 1);
    const result = {
      current: `Level ${level}`,
      next: `Level ${next}`,
      detail: upgrade.description,
      level: `LEVEL ${level} / ${upgrade.maxLevel}`,
    };
    const farm = PRODUCTS.find(
      (product) => product.id !== 'fish' && product.plotUpgrade === upgrade.id,
    );
    if (farm) {
      const plots = plotCount(state, farm.id);
      const unit =
        farm.id === 'egg'
          ? 'nests'
          : farm.id === 'milk'
            ? 'cows'
            : farm.id === 'carrot' || farm.id === 'strawberry'
              ? 'beds'
              : farm.id === 'corn' || farm.id === 'wheat'
                ? 'plots'
                : 'plants';
      const nextPlots = Math.min(farm.maxPlots, plots + 1);
      result.current = `${plots} ${plots === 1 ? unit.slice(0, -1) : unit}`;
      result.next = `${nextPlots} ${nextPlots === 1 ? unit.slice(0, -1) : unit}`;
      result.level = `${plots} / ${farm.maxPlots} ${unit.toUpperCase()}`;
      result.detail = `Each ${unit.slice(0, -1)} produces ${farm.yieldPerPlot} ${(farm.yieldPerPlot === 1 ? farm.name : farm.plural).toLowerCase()} every ${farm.productionTime / 1000}s. ${farm.maxPlots} maximum.${farm.id === 'carrot' ? ' Each new bed costs 20% more.' : ''}`;
      return result;
    }
    const machine = MACHINES.find((entry) => entry.upgrade === upgrade.id);
    if (machine) {
      result.current = level ? `Up to ${2 * level} ${machine.outputUnit}` : 'Not built';
      result.next = `Up to ${2 * next} ${machine.outputUnit} / batch`;
      result.detail = `${t(machine.recipe)} · ${t('Twelve machine levels, from 2 to 24 items per batch. Upgrade production speed separately.')}`;
      return result;
    }
    switch (upgrade.id) {
      case 'sprint':
        result.current = `${GAME_CONFIG.sprintDuration / 1000 + level * 0.5} ${t('seconds')}`;
        result.next = `${GAME_CONFIG.sprintDuration / 1000 + next * 0.5} ${t('seconds')}`;
        break;
      case 'inventory':
        result.current = `${state.inventoryCapacity} items`;
        result.next = `${GAME_CONFIG.playerStartCapacity + next * 4} items`;
        result.detail =
          'Four more spaces in your own basket. Carry any mix of raw and finished products.';
        break;
      case 'shelf':
        result.current = `${shelfRows(level)} rows · ${shelfRows(level) * SHELF_COLUMNS} items`;
        result.next = `${shelfRows(next)} rows · ${shelfRows(next) * SHELF_COLUMNS} items`;
        result.detail =
          'Add four spaces to every shelf at player levels 3, 10, 20, 30 and 40. Maximum: 8 rows, 32 items. Keep your existing stock.';
        break;
      case 'seafood':
        result.current = level ? 'Unlocked' : 'Locked';
        result.next = 'Fish pond + Live fish tank';
        break;
      case 'carts':
        result.current = `${GAME_CONFIG.customerStartCarts + level} carts`;
        result.next = `${GAME_CONFIG.customerStartCarts + next} carts`;
        result.detail =
          'Start with 3 carts. Unlock carts 11 and 12 at player levels 13 and 15. Carts are ready to use again as soon as shoppers return them.';
        break;
      case 'expansion': {
        const areas = [
          'Original market',
          'Production department',
          'Coffee corner',
          'Carrot garden',
          'Dairy meadow',
        ];
        result.current = areas[level];
        result.next = areas[next];
        result.detail =
          level === 0
            ? 'Open the production department and unlock the option to build a tomato cannery.'
            : level === 1
              ? 'Add the first coffee plant, a bean shelf, and room to build a coffee grinder.'
              : level === 2
                ? 'Open a carrot garden with its first bed and a carrot shelf. Grow up to eight beds.'
                : level === 3
                  ? 'Open the dairy meadow with one cow and a milk shelf. Add cows or build the dairy kitchen for cheese.'
                  : 'All four departments are open. Keep improving your farms, machines, and staff.';
        break;
      }
      case 'corn': {
        const corn = productById('corn')!;
        result.current = level ? 'Corn unlocked' : 'Not planted';
        result.next = '1 corn plot';
        result.level = level ? 'UNLOCKED' : 'NEW PRODUCT';
        result.detail = `Each plot produces ${corn.yieldPerPlot} corn every ${corn.productionTime / 1000}s. ${corn.maxPlots} maximum.`;
        break;
      }
      case 'machineSpeed':
        result.current = `${equipmentSpeed(level).toFixed(2)}× production speed`;
        result.next = `${equipmentSpeed(next).toFixed(2)}× production speed`;
        result.detail =
          'Twenty production-speed upgrades. The first four add 20% each; later tiers add 6% each. Applies to every processor.';
        break;
      case 'helpers':
        result.current = `${level} ${level === 1 ? 'helper' : 'helpers'}`;
        result.next = `${next} ${next === 1 ? 'helper' : 'helpers'}`;
        result.detail =
          'Hire up to 20 helpers. After the first three, another hire unlocks every five player levels, starting at level 15. They harvest, process and restock.';
        break;
      case 'helperCapacity':
        result.current = `${GAME_CONFIG.helperCapacities[level]} items each`;
        result.next = `${GAME_CONFIG.helperCapacities[next]} items each`;
        result.level = `LEVEL ${level + 1} / ${upgrade.maxLevel + 1}`;
        result.detail =
          'Thirty carrying levels: start with 2 items, then add one space per level for every helper, up to 31 items.';
        break;
      case 'helperSpeed':
        result.current = `${helperSpeedMultiplier(level).toFixed(2)}× speed`;
        result.next = `${helperSpeedMultiplier(next).toFixed(2)}× speed`;
        result.level = `LEVEL ${level + 1} / ${upgrade.maxLevel + 1}`;
        result.detail =
          'Thirty walking-speed levels. Early upgrades add 10%; advanced upgrades add 2.5% to keep movement controllable.';
        break;
      case 'cashier':
        result.current = level
          ? `${(checkoutDuration(state) / 1000).toFixed(2)}s / customer`
          : 'Not hired';
        result.next = `${(4.5 / cashierSpeedMultiplier(next)).toFixed(2)}s / customer`;
        result.detail = level
          ? 'Thirty checkout levels. Early upgrades add 25% service speed; advanced tiers add 5%. Cash stays in the pile until you or your accountant collect it.'
          : 'You serve in 1 second. A new cashier takes 4.5 seconds but keeps selling while you harvest. Collect the cash yourself.';
        break;
      case 'secondCashier':
        result.current = level ? '2 staffed checkouts' : '1 checkout';
        result.next = 'Second cashier + cash pile';
        result.detail =
          'Unlocks at level 12 after hiring your first cashier. The second cashier serves the same queue and has a separate cash pile.';
        break;
      case 'thirdCashier':
        result.current = level ? '3 staffed checkouts' : '2 staffed checkouts';
        result.next = 'Third cashier + cash pile';
        result.detail =
          'Unlocks at level 18 after opening the second checkout. The third cashier serves the same queue and has a separate cash pile.';
        break;
      case 'customers':
        result.current = level ? `+${level * 20}% arrivals` : 'Not hired';
        result.next = `+${next * 20}% arrivals`;
        result.detail =
          'Thirty marketing levels. Each adds 20% of the base arrival rate. Shoppers still need available carts and stocked shelves.';
        break;
      case 'accountant':
        result.current = level ? `$${level * 100} / trip` : 'Not hired';
        result.next = `$${next * 100} / trip`;
        result.detail =
          'Thirty accountant levels. Carry $100 per level from registers to the office, complete paperwork, then deposit in the vault. Collect from the vault yourself to spend it. Audits still earn bonus XP from paid orders.';
        break;
      case 'driveThrough':
        result.current = level ? 'Lane open' : 'Not built';
        result.next = 'Cars & bikes enabled';
        result.level = level ? 'OPEN' : 'NEW SERVICE';
        result.detail =
          'Cars and bikes arrive with two to four requested items. Load each item at the drive window, then collect payment.';
        break;
      case 'driveRunner':
        result.current = level ? `${(1.07 ** (level - 1)).toFixed(2)}× speed` : 'Not hired';
        result.next = `${(1.07 ** (next - 1)).toFixed(2)}× speed`;
        result.detail =
          'Twenty runner levels. Take requested items from shelves and load vehicles. Each training level adds 7% loading speed.';
        break;
      case 'driveCashier':
        result.current = level ? `${(1.07 ** (level - 1)).toFixed(2)}× speed` : 'Not hired';
        result.next = `${(1.07 ** (next - 1)).toFixed(2)}× speed`;
        result.detail =
          'Twenty drive-through cashier levels. Each training level adds 7% payment speed. Cash waits for you or the accountant to collect it.';
        break;
    }
    return result;
  }

  function upgradeRequirement(upgrade: UpgradeDefinition): string {
    const requirements = Object.entries(upgrade.requires ?? {})
      .filter(([id, level]) => engine.state.upgrades[id as UpgradeId] < level!)
      .map(([id, level]) => {
        if (id === 'expansion')
          return [
            'the original market',
            'the production department',
            'the coffee corner',
            'the carrot garden',
            'the dairy meadow',
          ][level!];
        if (id === 'helpers') return 'at least one harvest helper';
        if (id === 'driveThrough') return 'the drive-through service';
        return `${upgradeById(id as UpgradeId).name} level ${level}`;
      });
    const level = requiredPlayerLevel(engine.state, upgrade.id);
    if (playerLevel(engine.state.xp) < level) requirements.unshift(`player level ${level}`);
    const orders = requiredOrders(engine.state, upgrade.id);
    if (engine.state.totalServed < orders)
      requirements.push(`${orders} paid orders (${engine.state.totalServed}/${orders})`);
    return requirements.join(' and ');
  }

  function milestoneReward(id: UpgradeId, tier: number): string {
    if (id === 'carts') return `${GAME_CONFIG.customerStartCarts + tier} carts`;
    if (id === 'shelf')
      return `${shelfRows(tier)} shelf rows (${shelfRows(tier) * SHELF_COLUMNS} items)`;
    if (id === 'inventory') return `${GAME_CONFIG.playerStartCapacity + tier * 4}-item basket`;
    return `${upgradeById(id).name} tier ${tier}`;
  }

  function progressionOverview(): string {
    const state = engine.state;
    const level = playerLevel(state.xp);
    const next = LEVEL_MILESTONES.find((milestone) => milestone.level > level);
    const remaining = xpForLevel(level + 1) - state.xp;
    const headline = next
      ? `Level ${next.level} unlocks ${next.rewards
          .slice(0, 2)
          .map(({ id, tier }) => milestoneReward(id, tier))
          .join(' · ')}${next.rewards.length > 2 ? ' and more' : ''}`
      : 'All milestone tiers unlocked — finish your upgrades in Manage.';
    return `<section class="progression-overview" aria-label="Player progression"><strong>${headline}</strong><p>${remaining.toLocaleString()} XP to level ${level + 1} · ${state.totalServed.toLocaleString()} customers served</p><p>Every paid order: <b>5 XP for the customer + 2 XP per item.</b> Store and drive-through sales both count. Reaching a level unlocks upgrades to buy with money.</p><details><summary>View level rewards</summary><ol class="milestone-list">${LEVEL_MILESTONES.map((milestone) => `<li class="${milestone.level <= level ? 'unlocked' : ''}"><span>Level ${milestone.level}<small>${milestone.level <= level ? 'Unlocked' : `${Math.max(0, xpForLevel(milestone.level) - state.xp).toLocaleString()} XP away`}</small></span><span>${milestone.rewards.map(({ id, tier }) => milestoneReward(id, tier)).join(' · ')}</span></li>`).join('')}</ol></details></section>`;
  }

  function renderManagement(): void {
    const dialog = document.querySelector<HTMLDialogElement>('#management-dialog')!;
    const openDetails = new Set(
      [...dialog.querySelectorAll('details[open]')].map(
        (d) => d.id || d.querySelector('summary')?.textContent,
      ),
    );
    const previousFocus = dialog.contains(document.activeElement)
      ? document.activeElement?.id
      : undefined;
    const scrollTop = dialog.querySelector('.management-content')?.scrollTop ?? 0;
    const tab = managementTabs.find((entry) => entry.id === managementCategory)!;
    const state = engine.state;
    const recommended = recommendedUpgrades(state);
    const showingStaff = managementCategory === 'staff';
    const assignments = showingStaff ? `${staffPanel(state)}${hotFoodStaffCard(state)}` : '';
    const staffPriority = (id: UpgradeId) => (id === 'cashier' ? 2 : id === 'helpers' ? 1 : 0);
    const rushCard = `<section class="rush-card" aria-label="Rush hour challenge">
    <div><strong>Optional rush hour · 90 seconds</strong><p>Pick a challenge that fits your shop. No cash penalty. ${state.safePause ? 'Safe pause freezes challenge timers in menus.' : 'Timers keep running in Manage.'}</p></div>
    <fieldset class="rush-choices"><legend>Challenge</legend><div class="rush-choice-grid">${RUSH_TIERS.map(
      (tier) => `<label class="rush-choice" for="rush-tier-${tier.id}">
        <input type="radio" name="rush-tier" id="rush-tier-${tier.id}" value="${tier.id}" ${selectedRushTier === tier.id ? 'checked' : ''}>
        <span class="rush-choice-tile"><span class="rush-choice-heading"><strong>${tier.name}</strong><span class="rush-choice-check" aria-hidden="true">${icon('check', 14)}</span></span><span class="rush-choice-stats"><span>${tier.goal} orders</span><span class="rush-choice-reward">${icon('star', 14)}<span>${tier.xp} XP</span></span></span></span>
      </label>`,
    ).join('')}</div></fieldset>
    <div class="rush-card-footer"><small id="management-rush-result" role="status"></small><button id="start-rush" class="primary-button"></button></div>
  </section>`;
    dialog.innerHTML =
      html(`<div class="management-header"><h2>Manage market</h2><button class="icon-button" id="management-close" aria-label="Close management">${icon('close')}</button></div>
    <div class="management-summary"><span>${icon('coin', 18)} <strong id="management-money">$${state.money.toLocaleString()}</strong></span><span>${icon('star', 16)} <span id="management-xp"></span></span><span>${state.workers.length} ${state.workers.length === 1 ? 'helper' : 'helpers'} working</span></div>
    <div class="management-tabs" role="tablist" aria-label="Management categories">${managementTabs.map((entry) => `<button id="management-tab-${entry.id}" role="tab" aria-selected="${entry.id === managementCategory}" aria-controls="management-panel" tabindex="${entry.id === managementCategory ? 0 : -1}" data-category="${entry.id}">${icon(entry.icon, 18)}${entry.title}</button>`).join('')}</div>
    <div class="management-content" id="management-panel" role="tabpanel" aria-labelledby="management-tab-${managementCategory}" tabindex="0">${managementCategory === 'goals' ? `${marketRhythmPanel(state)}${avaOrdersPanel(state)}${goalsPanel(state)}${rushCard}<details class="future-upgrades"><summary>Player-level roadmap</summary>${progressionOverview()}</details>` : showingStaff ? '' : insightPanel(state)}${managementCategory === 'machines' ? `${hotFoodOverview(state)}${productionPanel(state)}` : ''}${managementCategory === 'farms' ? fisheryPanel(state) : ''}${showingStaff ? assignments : `<p class="management-intro">${tab.subtitle}</p>`}${assignments ? '<h3 id="staff-upgrades-heading" tabindex="-1">Hire and upgrade</h3>' : ''}<div class="upgrade-grid">${UPGRADES.filter(
      (upgrade) => upgrade.category === managementCategory && upgrade.id !== 'grillMachine',
    )
      .sort(
        (a, b) =>
          (showingStaff ? staffPriority(b.id) - staffPriority(a.id) : 0) ||
          Number(upgradeAvailable(state, b.id)) - Number(upgradeAvailable(state, a.id)) ||
          Number(recommended.includes(b.id)) - Number(recommended.includes(a.id)),
      )
      .map((upgrade) => {
        const presentation = upgradePresentation(upgrade);
        const maxed = state.upgrades[upgrade.id] >= upgrade.maxLevel;
        const available = upgradeAvailable(state, upgrade.id);
        const cost = upgradeCost(state, upgrade.id);
        const affordable = state.money >= cost;
        const primaryStaff = showingStaff && staffPriority(upgrade.id) > 0;
        const product = PRODUCTS.find((entry) => entry.id === upgrade.icon);
        const buttonLabel = maxed
          ? 'Fully upgraded'
          : !available
            ? playerLevel(state.xp) < requiredPlayerLevel(state, upgrade.id)
              ? `Player level ${requiredPlayerLevel(state, upgrade.id)}`
              : 'Unlock first'
            : !affordable
              ? `Need $${(cost - state.money).toLocaleString()} more`
              : upgrade.id === 'helpers' ||
                  (state.upgrades[upgrade.id] === 0 &&
                    ['cashier', 'customers', 'accountant', 'driveRunner', 'driveCashier'].includes(
                      upgrade.id,
                    ))
                ? `Hire · $${cost.toLocaleString()}`
                : `${state.upgrades[upgrade.id] > 0 ? 'Upgrade' : 'Buy'} · $${cost.toLocaleString()}`;
        const card = `<article class="upgrade-card ${primaryStaff ? 'staff-primary-card' : ''} ${maxed ? 'maxed' : ''} ${available ? '' : 'unavailable'}" data-upgrade="${upgrade.id}"><div class="upgrade-card-heading"><span class="upgrade-symbol">${product ? productIcon(product.id) : icon(upgrade.icon, 25)}</span><div><small>${recommended.includes(upgrade.id) ? 'SUGGESTED · ' : ''}${presentation.level}</small><h3>${upgrade.name}</h3></div></div><div class="upgrade-effect"><span>${presentation.current}</span>${maxed ? icon('check', 16) : `${icon('arrow', 16)}<strong>${presentation.next}</strong>`}</div><p>${presentation.detail}</p>${!available && !maxed ? `<div class="upgrade-requirement">${icon('lock', 13)} Requires ${upgradeRequirement(upgrade)}</div>` : ''}<div class="upgrade-purchase"><span class="upgrade-cost">${maxed ? 'All set' : `$${cost.toLocaleString()}`}</span><button id="buy-${upgrade.id}" class="upgrade-buy" data-buy-upgrade="${upgrade.id}" ${maxed || !available || !affordable ? 'disabled' : ''} aria-label="${maxed ? `${upgrade.name}: fully upgraded` : `Buy ${upgrade.name} for $${cost}`}">${buttonLabel}</button></div></article>`;
        return !available && !maxed && !primaryStaff
          ? `<details class="locked-upgrade"><summary>${upgrade.name}<small class="upgrade-preview-effect">${presentation.next} · $${cost.toLocaleString()}</small><small>${upgradeRequirement(upgrade)}</small></summary>${card}</details>`
          : card;
      })
      .join(
        '',
      )}</div>${showingStaff ? cashierReport(state) : ''}</div><div id="management-status" class="management-status" role="status" aria-live="polite">${managementMessage || (state.safePause ? 'Safe pause is on. Your market and timers are paused.' : 'Your market keeps running. Theft is protected while menus are open.')}</div>`);
    dialog.querySelectorAll('details').forEach((d) => {
      d.open = openDetails.has(d.id || d.querySelector('summary')?.textContent);
    });
    managementStateKey = currentManagementStateKey();
    refreshManagementValues(dialog);
    dialog.querySelector<HTMLElement>('.management-content')!.scrollTop = scrollTop;
    if (previousFocus) {
      const replacement = dialog.querySelector<HTMLButtonElement>(`#${previousFocus}`);
      (replacement && !replacement.disabled
        ? replacement
        : dialog.querySelector<HTMLElement>(`#management-tab-${managementCategory}`)
      )?.focus({ preventScroll: true });
    }
  }

  function currentManagementStateKey(): string {
    const state = engine.state;
    // Only rebuild upgrade cards when their prices, requirements or affordability change.
    return JSON.stringify([
      state.money,
      playerLevel(state.xp),
      state.totalServed,
      state.workers.length,
      state.upgrades,
      state.career.claimed,
      state.career.contractsCompleted,
      state.career.style,
      managementCategory === 'goals' ? avaPanelStateKey(state) : null,
      managementCategory === 'goals' && state.comboDisplay.purchased,
      managementCategory === 'machines' && state.hotFood.purchased,
      managementCategory === 'staff'
        ? [
            state.hotFood.purchased,
            ...HOT_FOOD_MENU.flatMap((dish) => {
              const { hired, target } = state.hotFood.chefs[dish];
              return [hired, target];
            }),
          ]
        : null,
    ]);
  }

  function refreshManagementValues(dialog: HTMLDialogElement): void {
    const { rush, xp, totalServed } = engine.state;
    if (managementCategory === 'staff') refreshStaffPanel(dialog, engine.state);
    if (managementCategory === 'farms') refreshFisheryPanel(dialog, engine.state);
    if (managementCategory === 'goals') {
      refreshAvaOrdersPanel(dialog, engine.state);
      refreshMarketRhythmPanel(dialog, engine.state);
    }
    if (import.meta.env.MODE === 'xiaohongshu') {
      const goalsTab = dialog.querySelector<HTMLButtonElement>('#management-tab-goals')!;
      const ready = hasClaimableCareerRewards(engine.state);
      if (goalsTab.classList.contains('reward-pending') !== ready) {
        goalsTab.classList.toggle('reward-pending', ready);
        if (ready) goalsTab.setAttribute('aria-label', t('Goals, rewards ready to claim'));
        else goalsTab.removeAttribute('aria-label');
      }
    }
    const setText = (selector: string, text: string) => {
      const node = dialog.querySelector(selector);
      const translated = t(text);
      if (node && node.textContent !== translated) node.textContent = translated;
    };
    const start = dialog.querySelector<HTMLButtonElement>('#start-rush');
    const requirement = rushRequirement(engine.state, selectedRushTier);
    if (start) start.disabled = rush.remainingMs > 0 || rush.cooldownMs > 0 || Boolean(requirement);
    setText(
      '#start-rush',
      rush.remainingMs
        ? `In progress · ${Math.ceil(rush.remainingMs / 1000)}s · ${rush.completed}/${rush.goal} orders`
        : rush.cooldownMs
          ? `Ready in ${Math.ceil(rush.cooldownMs / 1000)}s`
          : requirement || 'Start rush hour',
    );
    setText(
      '#management-rush-result',
      rush.result === 'won'
        ? `Last rush: completed! +${rush.rewardXp} XP.`
        : rush.result === 'missed'
          ? `Last rush: ${rush.completed}/${rush.goal} orders. Restock and try again.`
          : 'Optional challenge. Stock your shelves before starting.',
    );
    setText('#management-xp', `Level ${playerLevel(xp)} · ${xp.toLocaleString()} XP`);
    setText(
      '.progression-overview > p',
      `${(xpForLevel(playerLevel(xp) + 1) - xp).toLocaleString()} XP to level ${playerLevel(xp) + 1} · ${totalServed.toLocaleString()} customers served`,
    );
    for (const [index, milestone] of LEVEL_MILESTONES.entries())
      setText(
        `.milestone-list > li:nth-child(${index + 1}) small`,
        milestone.level <= playerLevel(xp)
          ? 'Unlocked'
          : `${Math.max(0, xpForLevel(milestone.level) - xp).toLocaleString()} XP away`,
      );
  }

  function refreshManagement(): void {
    const dialog = document.querySelector<HTMLDialogElement>('#management-dialog')!;
    if (!managementSessionActive || !dialog.open) return;
    // Do not replace a native picker or partially typed target when a sale arrives.
    if (
      dialog.contains(document.activeElement) &&
      document.activeElement?.matches('select, input:not([type="radio"])')
    ) {
      refreshManagementValues(dialog);
      return;
    }
    if (managementStateKey !== currentManagementStateKey()) renderManagement();
    else refreshManagementValues(dialog);
  }

  const managementDialog = document.querySelector<HTMLDialogElement>('#management-dialog')!;
  function restoreManagementPause(): void {
    if (!managementSessionActive) return;
    managementSessionActive = false;
    if (!managementWasPaused) setPaused(false);
    else document.querySelector<HTMLButtonElement>('#resume-button')!.focus();
  }
  function closeManagement(): void {
    managementDialog.close();
    restoreManagementPause();
  }
  managementDialog.addEventListener('click', async (event) => {
    const target = event.target as Element;
    const state = engine.state;
    if (target.closest('#buy-hot-food')) {
      if (engine.hotFood.buy()) {
        managementMessage = 'Open kitchen is ready';
        runtime.persist();
        hud.update(state);
        renderManagement();
      }
      return;
    }
    if (target.closest('#upgrade-hot-food')) {
      if (engine.hotFood.upgrade()) {
        managementMessage = 'Kitchen skills improved';
        runtime.persist();
        hud.update(state);
        renderManagement();
      }
      return;
    }
    const worktable =
      target.closest<HTMLButtonElement>('[data-find-worktable]')?.dataset.findWorktable;
    const dish = HOT_FOOD_MENU.find((entry) => entry === worktable);
    if (dish) {
      closeManagement();
      if (hotFoodStationAt(state) === dish) showHotFoodCounter();
      else runtime.showHotFoodWorktable(dish);
      hud.update(state);
      return;
    }
    if (target.closest('#find-hot-food')) {
      closeManagement();
      if (atHotFoodCounter(state)) showHotFoodCounter();
      else runtime.showHotFoodLocation();
      hud.update(state);
      return;
    }
    if (target.closest('#staff-upgrades-link')) {
      const heading = managementDialog.querySelector<HTMLElement>('#staff-upgrades-heading')!;
      heading.focus({ preventScroll: true });
      heading.scrollIntoView({ block: 'start' });
      return;
    }
    if (target.closest('#market-rhythm-toggle') && marketRhythmUnlocked(state)) {
      engine.marketRhythm.setEnabled(!state.marketRhythm.enabled);
      runtime.persist();
      refreshMarketRhythmPanel(managementDialog, state);
      hud.update(state);
      return;
    }
    const stockRoute = target.closest<HTMLButtonElement>('[data-market-route]');
    if (stockRoute) {
      const view = marketRhythmView(state);
      const product = view?.theme.find((id) => id === stockRoute.dataset.marketRoute);
      if (product && view?.phase !== 'recovery') {
        closeManagement();
        runtime.showMarketStock(product);
        hud.update(state);
      }
      return;
    }
    const fisheryLocation = target.closest<HTMLButtonElement>('#find-fish-pond, #find-fish-tank');
    if (fisheryLocation) {
      closeManagement();
      runtime.showFisheryLocation(fisheryLocation.id === 'find-fish-pond' ? 'pond' : 'tank');
      hud.update(engine.state);
      return;
    }
    if (target.closest('#ava-directions')) {
      closeManagement();
      showAvaHandoff();
      hud.update(engine.state);
      return;
    }
    if (target.closest('#ava-buy-display')) {
      if (engine.buyAvaDisplay()) {
        runtime.persist();
        hud.update(engine.state);
        managementMessage = 'Wooden display placed by the entrance.';
        renderManagement();
      }
      return;
    }
    if (target.closest('#ava-buy-combo')) {
      if (engine.buyComboDisplay()) {
        runtime.persist();
        hud.update(engine.state);
        managementMessage = 'Combo display placed by the entrance.';
        renderManagement();
      }
      return;
    }
    const pinButton = target.closest<HTMLButtonElement>('[data-pin-goal]');
    if (pinButton && engine.career.togglePin(pinButton.dataset.pinGoal!)) {
      runtime.persist();
      hud.update(engine.state);
      renderManagement();
      return;
    }
    const adjust = target.closest<HTMLButtonElement>('[data-stock-adjust]');
    if (adjust) {
      if (adjust.disabled) return;
      const input = document.getElementById(
        adjust.getAttribute('aria-controls')!,
      ) as HTMLInputElement;
      const current = Number(input.value);
      input.value = String(
        Math.max(
          0,
          Math.min(
            Number(input.max),
            (Number.isFinite(current) ? current : 0) + Number(adjust.dataset.stockAdjust),
          ),
        ),
      );
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }
    if (target.closest('#start-rush')) {
      if (engine.rush.start(selectedRushTier)) {
        runtime.persist();
        managementWasPaused = false;
        closeManagement();
      }
      return;
    }
    if (target.closest('#management-close')) {
      closeManagement();
      return;
    }
    const tab = target.closest<HTMLButtonElement>('[data-category]');
    if (tab) {
      managementCategory = tab.dataset.category as ManagementCategory;
      managementMessage = '';
      managementDialog.querySelector('.management-content')!.scrollTop = 0;
      renderManagement();
      managementDialog.querySelector<HTMLElement>(`#management-tab-${managementCategory}`)!.focus();
      return;
    }
    const goal = target.closest<HTMLButtonElement>('[data-claim-goal]');
    const contract = target.closest<HTMLButtonElement>('[data-contract]');
    const style = target.closest<HTMLButtonElement>('[data-style]');
    if (goal || contract || style || target.closest('#claim-contract, #cancel-contract')) {
      if (target.closest('button:disabled')) return;
      let changed = false;
      if (goal) changed = engine.career.claimMilestone(goal.dataset.claimGoal!);
      else if (contract)
        changed = engine.career.acceptContract(
          contract.dataset.contract as BusinessContract['kind'],
        );
      else if (style) changed = engine.career.setStyle(style.dataset.style as ShopStyle);
      else if (target.closest('#claim-contract')) changed = engine.career.claimContract();
      else if (
        await confirmAction(
          'Abandon this optional contract? Progress on it will be cleared; no money is lost.',
        )
      ) {
        engine.career.cancelContract();
        changed = true;
      }
      if (changed) {
        runtime.persist();
        hud.update(engine.state);
        managementMessage =
          import.meta.env.MODE === 'xiaohongshu'
            ? '经营目标已更新。'
            : 'Saved. Your next goal is ready when you are.';
      }
      renderManagement();
      return;
    }
    const button = target.closest<HTMLButtonElement>('[data-buy-upgrade]');
    if (!button || button.disabled) return;
    const id = button.dataset.buyUpgrade as UpgradeId;
    if (!UPGRADES.some((upgrade) => upgrade.id === id)) return;
    const purchased = engine.purchaseUpgrade(id);
    managementMessage = purchased
      ? `${upgradeById(id).name} upgraded. Saved to this device.`
      : 'That upgrade is not available yet.';
    if (purchased) {
      runtime.persist();
      hud.update(engine.state);
      runtime.world.update(engine.state, engine.state.elapsed, 0);
      if (save.durability() === false)
        managementMessage = `${upgradeById(id).name} upgraded. Saving is unavailable; keep this tab open.`;
      else if (id === 'cashier' && engine.state.upgrades.cashier === 1)
        managementMessage =
          'Your cashier is on duty. Restock a shelf while they serve, then collect the cash.';
      else if (save.durability() === null) managementMessage = t(upgradeById(id).name) + '已升级。';
      hud.announce(managementMessage);
    }
    renderManagement();
  });
  managementDialog.addEventListener('change', (event) => {
    const control = event.target as HTMLInputElement | HTMLSelectElement;
    if (control.name === 'rush-tier') {
      if (RUSH_TIERS.some((t) => t.id === control.value))
        selectedRushTier = control.value as RushTier;
      refreshManagementValues(managementDialog);
      return;
    }
    if (control.dataset.workerPriority) {
      const worker = engine.state.workers.find(
        (w) => w.id === Number(control.dataset.workerPriority),
      );
      if (worker) {
        worker.priority = workerPriority(control.value, engine.state);
        const focus = managementDialog.querySelector(`#helper-${worker.id}-focus`);
        if (focus && control.dataset.focusName) focus.textContent = t(control.dataset.focusName);
        const note = managementDialog.querySelector(`#helper-${worker.id}-focus-note`);
        if (note && control.dataset.focusDescription)
          note.textContent = t(control.dataset.focusDescription);
      }
    } else if (control.dataset.machinePolicy) {
      const id = control.dataset.machinePolicy as MachineId;
      if (
        MACHINES.some((m) => m.id === id) &&
        ['balanced', 'shelf-first', 'processing-first', 'paused'].includes(control.value)
      )
        engine.state.career.machinePolicies[id] =
          control.value as (typeof engine.state.career.machinePolicies)[MachineId];
    } else if (control.dataset.batchMode) {
      const id = control.dataset.batchMode as MachineId;
      if (MACHINES.some((m) => m.id === id))
        engine.state.career.batchModes[id] = control.value === 'full' ? 'full' : 'quick';
    } else if (control.dataset.stockTarget) {
      const id = control.dataset.stockTarget as ProductId;
      const value = Number(control.value);
      if (PRODUCTS.some((p) => p.id === id) && Number.isFinite(value))
        engine.state.career.stockTargets[id] = Math.max(
          0,
          Math.min(engine.state.shelfCapacities[id], Math.floor(value)),
        );
      control.value = String(engine.state.career.stockTargets[id]);
      control
        .closest('.stock-stepper')
        ?.querySelectorAll<HTMLButtonElement>('[data-stock-adjust]')
        .forEach((button) => {
          button.disabled =
            Number(button.dataset.stockAdjust) < 0
              ? Number(control.value) <= 0
              : Number(control.value) >= engine.state.shelfCapacities[id];
        });
    } else return;
    runtime.persist();
    managementMessage =
      import.meta.env.MODE === 'xiaohongshu'
        ? '补货计划已更新。帮手送完手里的货后会按新顺序工作。'
        : 'Plan saved. Helpers finish their current delivery before following the new priority.';
    const status = managementDialog.querySelector('#management-status');
    if (status) status.textContent = t(managementMessage);
  });
  managementDialog.addEventListener('keydown', (event) => {
    if (!(event.target instanceof HTMLElement) || event.target.getAttribute('role') !== 'tab')
      return;
    const index = managementTabs.findIndex((tab) => tab.id === managementCategory);
    const forwardKey = document.documentElement.dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
    const backwardKey = document.documentElement.dir === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
    const nextIndex =
      event.key === forwardKey
        ? (index + 1) % managementTabs.length
        : event.key === backwardKey
          ? (index + managementTabs.length - 1) % managementTabs.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? managementTabs.length - 1
              : -1;
    if (nextIndex < 0) return;
    event.preventDefault();
    managementCategory = managementTabs[nextIndex].id;
    managementDialog.querySelector('.management-content')!.scrollTop = 0;
    renderManagement();
    managementDialog.querySelector<HTMLElement>(`#management-tab-${managementCategory}`)!.focus();
  });
  managementDialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    closeManagement();
  });
  managementDialog.addEventListener('close', restoreManagementPause);

  document.querySelector<HTMLDialogElement>('#settings-dialog')!.addEventListener('close', () => {
    if (!dialogWasPaused) setPaused(false);
  });
  let resetting = false;
  window.addEventListener('pagehide', () => {
    if (ready && !resetting) runtime.persist();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && ready && !resetting) runtime.persist();
  });
  window.addEventListener('pointerdown', () => audio.unlock(), { once: true });
  if (supportsKeyboardControls) {
    window.addEventListener('keydown', (event) => {
      audio.unlock();
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) setPaused(!paused);
    });
  }

  if (import.meta.hot) import.meta.hot.dispose(() => runtime?.dispose());

  // Explicitly opt-in inspection surface for reproducible development and browser tests.
  if (
    import.meta.env.MODE !== 'xiaohongshu' &&
    new URLSearchParams(location.search).get('debug') === 'true'
  ) {
    Object.assign(window, {
      __MARKET__: {
        engine,
        save,
        get world() {
          return runtime?.world;
        },
        // Test fixtures may freeze time explicitly; the real menu buttons only block input.
        setPaused(value: boolean) {
          setPaused(value);
          runtime.setPaused(value);
        },
        get ready() {
          return ready;
        },
      },
    });
  }
}

void openMarket().catch(() => {
  const app = document.querySelector<HTMLElement>('#app')!;
  app.textContent = t('Opening the market…');
  const retry = document.createElement('button');
  retry.textContent = t('Try again');
  retry.className = 'primary-button';
  retry.addEventListener('click', () => location.reload());
  app.appendChild(retry);
});
