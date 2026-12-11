import { keyLabel } from '../data/movement';
import { supportsKeyboardControls } from '../../platform/input';
import { XhsGuidance } from '../../platform/xhsGuidance';
import { html, t } from '../../i18n';
import { PRODUCTS, productById } from '../data/products';
import { GAME_CONFIG } from '../data/gameConfig';
import {
  avaAtHandoff,
  avaHandoffUnlocked,
  avaRecoverableCount,
  avaShelfPickup,
} from '../data/avaOrders';
import { atFishBank, fisheryUnlocked } from '../data/fishery';
import {
  HOT_FOOD,
  atHotFoodCounter,
  hotFoodRetailShelfAt,
  hotFoodShelfPickup,
  hotFoodShelvedRoom,
  hotFoodStationAt,
} from '../data/hotFood';
import { HOT_FOOD_SHELVES, KITCHEN_STATIONS } from '../data/kitchenLayout';
import { OFFICE, nearVaultDoor } from '../data/office';
import { CASH_POINTS, uncollectedCash } from '../data/cashPoints';
import { playerLevel, xpForLevel } from '../data/upgrades';
import { avaClock } from './AvaOrderPanels';
import { nextBusinessGoal, pinnedGoalView } from '../data/career';
import { hasClaimableCareerRewards } from '../systems/CareerSystem';
import { itemCount } from '../systems/InventorySystem';
import type { GameState, HotFoodDish, ProductId } from '../types';
import { icon, productIcon } from './icons';
import { refreshMarketRhythmNotice } from './MarketRhythmPanel';

export interface HudActions {
  account(): void;
  sound(): void;
  pause(): void;
  settings(): void;
  help(): void;
  manage(): void;
  staff(): void;
  avaHandoff(): void;
  avaShelfPickup(product: ProductId): void;
  hotFoodCounter(): void;
  hotFoodPickup(product: ProductId): void;
  hotFoodShelf(dish: HotFoodDish, nearby: boolean): void;
  fisherySupplies(): void;
  marketRhythm(): void;
}

export class Hud {
  private money: HTMLElement;
  private inventory: HTMLElement;
  private hint: HTMLElement;
  private objectiveCard: HTMLElement;
  private mobileGuidance = import.meta.env.MODE === 'xiaohongshu' ? new XhsGuidance() : undefined;
  private shownTip?: ReturnType<XhsGuidance['update']>;
  private basketCount: HTMLElement;
  private saveLabel: HTMLElement;
  private soundButton: HTMLButtonElement;
  private pauseButton: HTMLButtonElement;
  private manageButton: HTMLButtonElement;
  private avaHandoffButton: HTMLButtonElement;
  private avaShelfButton: HTMLButtonElement;
  private avaShelfPickupProduct?: ProductId;
  private hotFoodButton: HTMLButtonElement;
  private hotFoodPickupProduct?: ProductId;
  private hotFoodTrayAction?: { dish: HotFoodDish; nearby: boolean };
  private fisherySupplyButton: HTMLButtonElement;
  private marketRhythmButton: HTMLButtonElement;
  private levelLabel: HTMLElement;
  private xpLabel: HTMLElement;
  private xpFill: HTMLElement;
  private inventoryDetail: HTMLElement;
  private cached = '';

  constructor(root: HTMLElement, actions: HudActions) {
    root.innerHTML = html(`
      <main id="game-frame" class="game-frame">
          <div id="game-canvas" aria-label="Market and farm game world. Use your movement keys or the touch joystick." role="application" tabindex="0"></div>
          <div class="game-hud">
            <div class="hud-left">
              <div class="money-card" aria-label="Collected money available to spend"><span class="coin" aria-hidden="true">$</span><strong id="money-value">$0</strong></div>
              <div class="level-card" title="Earn XP by serving customers and hiring an accountant"><span id="player-level">LV 1</span><div><span id="xp-label">0 / 100 XP</span><div class="xp-track" role="progressbar" aria-label="Player level progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span id="xp-fill"></span></div></div></div>
              <button class="manage-button" id="manage-button" aria-label="Manage market">${icon('manage', 18)} <span>Manage</span></button>
              ${import.meta.env.MODE === 'xiaohongshu' ? `<div class="shop-quick-actions"><button type="button" class="shop-quick-action" id="staff-shortcut" aria-haspopup="dialog">${icon('worker', 16)} <span>Staff</span></button><button type="button" class="shop-quick-action" id="settings-button" aria-haspopup="dialog">${icon('settings', 16)} <span>Settings</span></button></div>` : ''}
              <span id="rush-status" class="rush-status" role="timer" hidden></span>
              <button type="button" class="market-rhythm-notice" id="market-rhythm-notice" aria-label="Peak forecast" aria-haspopup="dialog" aria-controls="management-dialog" hidden><strong></strong><span data-market-notice-clock></span><span data-market-notice-products aria-hidden="true"></span></button>
              <span id="cash-ready" class="cash-ready" hidden></span>
              <button class="manage-button ava-handoff-button" id="ava-handoff-button" type="button" aria-haspopup="dialog" aria-controls="ava-handoff-dialog" hidden>${icon('basket', 17)} <span data-ava-notice-label>Delivery table</span><strong data-ava-notice-clock hidden></strong></button>
              <button class="manage-button ava-shelf-button" id="ava-shelf-button" type="button" hidden>${icon('shelf', 17)} <span></span></button>
              <button class="manage-button hot-food-button" id="hot-food-action" type="button" hidden><span data-hot-food-icon="common" aria-hidden="true">${icon('basket', 17)}</span><span data-hot-food-icon="grilledCorn" aria-hidden="true" hidden>${productIcon('grilledCorn')}</span><span data-hot-food-icon="tomatoCheeseToast" aria-hidden="true" hidden>${productIcon('bread')}</span><span data-hot-food-label></span></button>
              <button class="manage-button fishery-supply-button" id="fishery-supply-button" aria-haspopup="dialog" aria-controls="fishery-supply-dialog" hidden>${icon('basket', 17)} <span>Fishery supplies</span></button>
            </div>
            <div class="hud-right">
              <div class="basket-card"><button class="basket-heading" id="inventory-toggle" aria-label="Show basket contents" aria-expanded="false" aria-controls="inventory-detail"><span>${icon('basket', 17)} Basket</span><span id="basket-count">0 / 8</span>${icon('chevron', 12)}</button><div id="inventory-items" class="inventory-items"></div><div id="inventory-detail" class="inventory-detail" hidden></div></div>
              <nav class="toolbar" aria-label="Game controls">
                <button class="icon-button" id="toolbar-toggle" aria-label="More controls" title="More controls" aria-expanded="false" aria-controls="extra-controls"><span aria-hidden="true">•••</span></button>
                <div id="extra-controls" class="extra-controls">
                <button class="icon-button" id="account-button" aria-label="Open player account" title="Player account">${icon('account')}</button>
                <button class="icon-button" id="help-button" aria-label="How to play" title="How to play">${icon('help')}</button>
                <button class="icon-button" id="sound-button" aria-label="Turn sound off" title="Sound on">${icon('sound')}</button>
                <button class="icon-button" id="pause-button" aria-label="Pause game" title="Pause">${icon('pause')}</button>
                ${import.meta.env.MODE === 'xiaohongshu' ? '' : `<button class="icon-button" id="settings-button" aria-label="Open settings" title="Settings">${icon('settings')}</button>`}
                </div>
              </nav>
            </div>
          </div>
          <div class="objective"><span class="objective-spark">${icon('leaf', 21)}</span><div id="objective-text"></div></div>
          <div id="goal-guide" class="goal-guide" hidden aria-live="off"><span>➜</span><small></small></div>
          <div id="fish-net-progress" class="fish-net-progress" role="progressbar" aria-label="Netting fish" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" hidden><span></span></div>
          <div id="security-banner" class="security-banner" role="status" aria-live="polite" hidden></div>
          <button id="sprint-button" class="sprint-button" aria-label="Hold to sprint" title="Hold to sprint"><span>Sprint</span><small>Hold</small><span class="sprint-track"><span id="sprint-energy"></span></span></button>
          <div id="joystick" class="joystick" aria-label="Touch movement joystick"><div class="joystick-knob">${icon('close', 22)}</div></div>
          <div id="pause-overlay" class="pause-overlay" hidden><div><span>${icon('pause', 32)}</span><h2>A little breather.</h2><p>Your market keeps running, including rush-hour timers. Only your movement controls are paused.</p><button id="resume-button" class="primary-button">Back to the market ${icon('play', 16)}</button></div></div>
          <div id="loading" class="loading"><span class="loading-leaf">${icon('leaf', 36)}</span><strong>Opening the market…</strong></div>
          <pre id="debug-panel" class="debug-panel" hidden></pre>
          ${supportsKeyboardControls ? '<div class="desktop-controls"><span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> to move</span><small>Walk close to harvest, stock & serve</small></div>' : ''}
          <span id="save-label" class="save-label">● Saved on this device</span>
      </main>
      <dialog id="settings-dialog" class="game-dialog"></dialog>
      <dialog id="account-dialog" class="game-dialog account-dialog" aria-label="Player account"></dialog>
      <dialog id="management-dialog" class="game-dialog management-dialog" aria-label="Manage market"></dialog>
      <dialog id="ava-handoff-dialog" class="game-dialog ava-handoff-dialog" aria-labelledby="ava-handoff-title"></dialog>
      <dialog id="fishery-supply-dialog" class="game-dialog fishery-supply-dialog" aria-labelledby="fishery-title"></dialog>
      <dialog id="hot-food-dialog" class="game-dialog hot-food-dialog" aria-labelledby="hot-food-title"></dialog>
      <div class="sr-only" id="announcements" aria-live="polite" role="status"></div>
    `);
    this.money = root.querySelector('#money-value')!;
    this.inventory = root.querySelector('#inventory-items')!;
    this.hint = root.querySelector('#objective-text')!;
    this.objectiveCard = this.hint.parentElement!;
    this.basketCount = root.querySelector('#basket-count')!;
    this.saveLabel = root.querySelector('#save-label')!;
    this.soundButton = root.querySelector('#sound-button')!;
    this.pauseButton = root.querySelector('#pause-button')!;
    this.manageButton = root.querySelector('#manage-button')!;
    this.avaHandoffButton = root.querySelector('#ava-handoff-button')!;
    this.avaShelfButton = root.querySelector('#ava-shelf-button')!;
    this.hotFoodButton = root.querySelector('#hot-food-action')!;
    this.fisherySupplyButton = root.querySelector('#fishery-supply-button')!;
    this.marketRhythmButton = root.querySelector('#market-rhythm-notice')!;
    this.levelLabel = root.querySelector('#player-level')!;
    this.xpLabel = root.querySelector('#xp-label')!;
    this.xpFill = root.querySelector('#xp-fill')!;
    this.inventoryDetail = root.querySelector('#inventory-detail')!;
    this.soundButton.addEventListener('click', actions.sound);
    root.querySelector('#account-button')!.addEventListener('click', actions.account);
    this.pauseButton.addEventListener('click', actions.pause);
    root.querySelector('#resume-button')!.addEventListener('click', actions.pause);
    root.querySelector('#settings-button')!.addEventListener('click', actions.settings);
    root.querySelector('#help-button')!.addEventListener('click', actions.help);
    this.manageButton.addEventListener('click', actions.manage);
    root.querySelector('#staff-shortcut')?.addEventListener('click', actions.staff);
    this.avaHandoffButton.addEventListener('click', actions.avaHandoff);
    this.avaShelfButton.addEventListener('click', () => {
      if (this.avaShelfPickupProduct) actions.avaShelfPickup(this.avaShelfPickupProduct);
    });
    this.hotFoodButton.addEventListener('click', () => {
      const tray = this.hotFoodTrayAction;
      if (tray) actions.hotFoodShelf(tray.dish, tray.nearby);
      else if (this.hotFoodPickupProduct) actions.hotFoodPickup(this.hotFoodPickupProduct);
      else actions.hotFoodCounter();
    });
    this.fisherySupplyButton.addEventListener('click', actions.fisherySupplies);
    this.marketRhythmButton.addEventListener('click', actions.marketRhythm);
    root.querySelector('#toolbar-toggle')!.addEventListener('click', () => {
      const toolbar = root.querySelector('.toolbar')!;
      const open = toolbar.classList.toggle('expanded');
      root.querySelector('#toolbar-toggle')!.setAttribute('aria-expanded', String(open));
    });
    const inventoryToggle = root.querySelector<HTMLButtonElement>('#inventory-toggle')!;
    inventoryToggle.addEventListener('click', () => {
      this.inventoryDetail.hidden = !this.inventoryDetail.hidden;
      inventoryToggle.setAttribute('aria-expanded', String(!this.inventoryDetail.hidden));
      inventoryToggle.setAttribute(
        'aria-label',
        t(this.inventoryDetail.hidden ? 'Show basket contents' : 'Hide basket contents'),
      );
      root.querySelector<HTMLElement>('#game-canvas')!.focus({ preventScroll: true });
    });
  }

  update(state: GameState): void {
    const onShopFloor =
      !document.hidden && !document.querySelector('dialog[open], #pause-overlay:not([hidden])');
    refreshMarketRhythmNotice(this.marketRhythmButton, state, onShopFloor);
    const nearby = avaAtHandoff(state);
    const activeAva = state.career.avaOrders.active;
    const recoverableAva = avaRecoverableCount(state) > 0;
    this.avaHandoffButton.hidden =
      !onShopFloor || !avaHandoffUnlocked(state) || (!nearby && !activeAva && !recoverableAva);
    if (!this.avaHandoffButton.hidden) {
      const label = t(
        nearby
          ? recoverableAva
            ? 'Reclaim goods'
            : 'Delivery table'
          : recoverableAva
            ? 'Find goods to reclaim'
            : 'Find delivery table',
      );
      const clock = activeAva ? avaClock(activeAva.remainingMs) : '';
      const text = this.avaHandoffButton.querySelector<HTMLElement>('[data-ava-notice-label]')!;
      const timer = this.avaHandoffButton.querySelector<HTMLElement>('[data-ava-notice-clock]')!;
      if (text.textContent !== label) text.textContent = label;
      if (timer.textContent !== clock) timer.textContent = clock;
      timer.hidden = !clock;
      this.avaHandoffButton.classList.toggle(
        'is-urgent',
        recoverableAva || Boolean(activeAva && activeAva.remainingMs <= 15_000),
      );
      const target = nearby ? 'ava-handoff-dialog' : 'goal-guide';
      if (this.avaHandoffButton.getAttribute('aria-controls') !== target) {
        this.avaHandoffButton.setAttribute('aria-controls', target);
        if (nearby) this.avaHandoffButton.setAttribute('aria-haspopup', 'dialog');
        else this.avaHandoffButton.removeAttribute('aria-haspopup');
      }
    }
    const pickup =
      onShopFloor && activeAva
        ? avaShelfPickup(state, state.inventoryCapacity - itemCount(state.inventory))
        : null;
    this.avaShelfPickupProduct = pickup?.product;
    this.avaShelfButton.hidden = !pickup;
    if (pickup) {
      const label = `${t('Pick up for Ava')} · ${t(productById(pickup.product)!.name)} ×${pickup.quantity}`;
      const text = this.avaShelfButton.querySelector('span')!;
      if (text.textContent !== label) text.textContent = label;
    }
    const tray = onShopFloor ? state.hotFood.playerTray : null;
    const atStockSpot = tray !== null && hotFoodRetailShelfAt(state) === tray.dish;
    const stockRoom = tray ? hotFoodShelvedRoom(state, tray.dish) : 0;
    this.hotFoodTrayAction = tray ? { dish: tray.dish, nearby: atStockSpot } : undefined;
    const byCounter = onShopFloor && !tray && atHotFoodCounter(state);
    const ingredient =
      onShopFloor && !tray && !byCounter && state.hotFood.purchased
        ? hotFoodShelfPickup(state, state.inventoryCapacity - itemCount(state.inventory))
        : null;
    this.hotFoodPickupProduct = ingredient?.product;
    this.hotFoodButton.hidden = !byCounter && !ingredient && !tray;
    this.hotFoodButton.disabled = atStockSpot && stockRoom === 0;
    if (byCounter || ingredient || tray) {
      const station = byCounter ? hotFoodStationAt(state) : null;
      const label = tray
        ? atStockSpot
          ? stockRoom > 0
            ? `${t('Stock hot food')} ×${Math.min(tray.quantity, stockRoom)}`
            : t('Waiting for display space')
          : `${t(HOT_FOOD_SHELVES[tray.dish].label)} · ×${tray.quantity}`
        : ingredient
          ? `${t('Take for hot food')} · ${t(productById(ingredient.product)!.name)} ×${ingredient.quantity}`
          : t(station ? KITCHEN_STATIONS[station].label : 'Open kitchen');
      const { manualJob, ready, reserveCorn, stock } = state.hotFood;
      const status = station
        ? manualJob?.dish === station
          ? t(`${Math.ceil(manualJob.remainingMs / 1000)}s`)
          : ready[station] + (station === 'grilledCorn' ? reserveCorn : 0) > 0
            ? t('Ready to carry')
            : `${stock[station]}/${HOT_FOOD.capacity}`
        : byCounter && (ready.grilledCorn + reserveCorn > 0 || ready.tomatoCheeseToast > 0)
          ? t('Ready to carry')
          : '';
      for (const icon of this.hotFoodButton.querySelectorAll<HTMLElement>('[data-hot-food-icon]'))
        icon.hidden = icon.dataset.hotFoodIcon !== (tray?.dish ?? station ?? 'common');
      const text = this.hotFoodButton.querySelector('[data-hot-food-label]')!;
      const display = status ? `${label} · ${status}` : label;
      if (text.textContent !== display) text.textContent = display;
      if (byCounter && this.hotFoodButton.getAttribute('aria-controls') !== 'hot-food-dialog') {
        this.hotFoodButton.setAttribute('aria-haspopup', 'dialog');
        this.hotFoodButton.setAttribute('aria-controls', 'hot-food-dialog');
      } else if (!byCounter && this.hotFoodButton.hasAttribute('aria-controls')) {
        this.hotFoodButton.removeAttribute('aria-haspopup');
        this.hotFoodButton.removeAttribute('aria-controls');
      }
    }
    this.fisherySupplyButton.hidden = !onShopFloor || !fisheryUnlocked(state) || !atFishBank(state);
    if (this.mobileGuidance) {
      const tip = this.mobileGuidance.update(state, performance.now(), onShopFloor);
      this.objectiveCard.hidden = state.tutorialStep >= 6 && !tip;
      if (tip && tip !== this.shownTip) {
        this.hint.innerHTML = html(`<strong>${tip.title}</strong><span>${tip.detail}</span>`);
      }
      this.shownTip = tip;
    }
    if (import.meta.env.MODE === 'xiaohongshu') {
      const ready = hasClaimableCareerRewards(state);
      if (this.manageButton.classList.contains('reward-pending') !== ready) {
        this.manageButton.classList.toggle('reward-pending', ready);
        this.manageButton.setAttribute(
          'aria-label',
          t(ready ? 'Manage market, rewards ready to claim' : 'Manage market'),
        );
      }
    }
    const rushStatus = document.querySelector<HTMLElement>('#rush-status')!;
    rushStatus.hidden = !state.rush.remainingMs;
    if (state.rush.remainingMs) {
      const seconds = Math.ceil(state.rush.remainingMs / 1000);
      rushStatus.textContent = t(
        `Rush ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')} · ${state.rush.completed}/${state.rush.goal} orders`,
      );
      rushStatus.classList.toggle('urgent', seconds <= 15);
    }
    document
      .querySelector('#game-frame')!
      .classList.toggle('rush-active', state.rush.remainingMs > 0);
    const pending = uncollectedCash(state);
    const cashReady = document.querySelector<HTMLElement>('#cash-ready')!;
    cashReady.hidden = pending === 0;
    cashReady.textContent = t(`Uncollected: $${pending.toLocaleString()}`);
    if (supportsKeyboardControls) {
      const sprintKey = state.controls.sprint[0].startsWith('Shift')
        ? 'Shift'
        : keyLabel(state.controls.sprint[0]);
      document.querySelector('#sprint-button small')!.textContent = matchMedia('(pointer: coarse)')
        .matches
        ? t('Hold')
        : `${t('Hold')} / ${t(sprintKey)}`;
    }
    document.querySelector<HTMLElement>('#sprint-energy')!.style.width =
      `${Math.round(state.sprintEnergy * 100)}%`;
    document.querySelector('#sprint-button')!.classList.toggle('exhausted', state.sprintExhausted);
    const banner = document.querySelector<HTMLElement>('#security-banner')!;
    const thief = state.security.thief;
    const chase = Boolean(thief && ['APPROACHING', 'STEALING', 'FLEEING'].includes(thief.phase));
    document.querySelector('#game-frame')!.classList.toggle('chasing', chase);
    let securityText = '';
    if (thief) {
      const distance = Math.round(
        Math.hypot(state.player.x - thief.x, state.player.y - thief.y) / 100,
      );
      const direction =
        thief.x < state.player.x - 40
          ? 'west'
          : thief.x > state.player.x + 40
            ? 'east'
            : thief.y < state.player.y
              ? 'north'
              : 'south';
      if (thief.phase === 'APPROACHING')
        securityText = `Thief approaching ${CASH_POINTS.find(({ id }) => id === thief.target)!.name}! ${distance}m ${direction}. Collect the cash or catch them in your net circle.`;
      if (thief.phase === 'STEALING')
        securityText = `Thief stealing! ${Math.max(0, Math.ceil((GAME_CONFIG.thiefStealTime - thief.elapsed) / 1000))}s left. Sprint into net range — use your sprint key or hold Sprint.`;
      if (thief.phase === 'FLEEING')
        securityText = `Thief fleeing${thief.stolen ? ` with $${thief.stolen}` : ''}! ${distance}m ${direction}. Sprint into net range to catch them.`;
      if (thief.phase === 'CAUGHT')
        securityText = state.security.guardId
          ? 'Cash safe! A helper is guarding the netted thief. Police are on their way.'
          : 'Cash safe! Your net holds the thief until police arrive.';
      if (thief.phase === 'ESCORTED')
        securityText = 'Police are escorting the thief out. Your helper is back at work.';
    } else if (
      CASH_POINTS.some(
        ({ id }) => state.cashStacks[id].unattendedMs >= GAME_CONFIG.thiefDelay - 30000,
      )
    )
      securityText = 'Cash has been unattended a long time. Collect it before a thief visits.';
    banner.hidden = !securityText;
    const translatedSecurity = t(securityText);
    if (banner.textContent !== translatedSecurity) banner.textContent = translatedSecurity;
    const atVaultDoor = nearVaultDoor(state.player);
    const nearVault =
      Math.hypot(state.player.x - OFFICE.vaultCollect.x, state.player.y - OFFICE.vaultCollect.y) <
      180;
    const nearTrash =
      Math.hypot(state.player.x - GAME_CONFIG.trash.x, state.player.y - GAME_CONFIG.trash.y) < 85;
    const nearDriveThrough =
      state.upgrades.driveThrough > 0 &&
      Math.hypot(
        state.player.x - GAME_CONFIG.driveThroughPlayerSpot.x,
        state.player.y - GAME_CONFIG.driveThroughPlayerSpot.y,
      ) < 85;
    const pin = pinnedGoalView(state);
    const key = [
      this.shownTip?.title,
      state.career.cashierStockLesson,
      pin?.title,
      pin?.detail,
      state.money,
      ...Object.values(state.inventory),
      state.inventoryCapacity,
      state.tutorialStep,
      state.tutorialStep < 5 &&
        state.customers.some((c) => ['QUEUEING', 'PAYING'].includes(c.state)),
      state.totalServed,
      state.soundEnabled,
      state.xp,
      ...Object.values(state.upgrades),
      state.unlockedProducts.join(':'),
      atVaultDoor,
      nearVault,
      state.office.vault,
      nearTrash,
      nearDriveThrough,
      pending,
      state.career.claimed.join(':'),
      state.career.contractsCompleted,
      state.driveThroughOrders
        .map((order) => `${order.id}:${order.state}:${Object.values(order.delivered).join('.')}`)
        .join('|'),
    ].join(',');
    if (key === this.cached) return;
    this.cached = key;
    this.money.textContent = t(`$${state.money.toLocaleString()}`);
    const level = playerLevel(state.xp);
    const levelXp = state.xp - xpForLevel(level);
    const nextXp = xpForLevel(level + 1) - xpForLevel(level);
    this.levelLabel.textContent = t(`LV ${level}`);
    this.xpLabel.textContent = t(`${levelXp.toLocaleString()} / ${nextXp.toLocaleString()} XP`);
    const xpPercent = Math.min(100, Math.round((levelXp / nextXp) * 100));
    this.xpFill.style.width = `${xpPercent}%`;
    this.xpFill.parentElement!.setAttribute('aria-valuenow', String(xpPercent));
    this.xpFill.parentElement!.setAttribute(
      'aria-valuetext',
      t(`Level ${level}, ${levelXp} of ${nextXp} XP to next level`),
    );
    const count = Object.values(state.inventory).reduce((a, b) => a + b, 0);
    this.basketCount.textContent = t(`${count} / ${state.inventoryCapacity}`);
    this.basketCount.classList.toggle('full', count === state.inventoryCapacity);
    const basketProducts = PRODUCTS.filter((product) => product.id !== 'grilledCorn');
    const sortedProducts = basketProducts
      .slice()
      .sort(
        (a, b) =>
          Number(state.inventory[b.id] > 0) - Number(state.inventory[a.id] > 0) ||
          Number(state.unlockedProducts.includes(b.id)) -
            Number(state.unlockedProducts.includes(a.id)),
      );
    const visibleProducts = sortedProducts.slice(0, 3);
    this.inventory.innerHTML = html(
      visibleProducts
        .map(
          (product) =>
            `<span class="inventory-product ${state.inventory[product.id] ? '' : 'empty'}" title="${product.plural}">${productIcon(product.id)}<b>${state.inventory[product.id]}</b></span>`,
        )
        .join('') +
        (sortedProducts.slice(3).some((product) => state.inventory[product.id] > 0)
          ? '<span class="inventory-extra" title="Open basket to see all products">+ more</span>'
          : ''),
    );
    this.inventoryDetail.innerHTML = html(
      `<strong>Everything in your basket</strong>${basketProducts.map((product) => `<div class="inventory-detail-row ${state.unlockedProducts.includes(product.id) ? '' : 'locked'}">${productIcon(product.id)}<span>${product.plural}${state.unlockedProducts.includes(product.id) ? '' : '<small>Not unlocked yet</small>'}</span><b>${state.inventory[product.id]}</b></div>`).join('')}`,
    );
    const hints = [
      ['Your first harvest', 'Head to the tomato patch.'],
      ['Pick something fresh', 'Stand near ripe plants to collect tomatoes.'],
      ['Fill your first shelf', 'Carry tomatoes to the matching shelf.'],
      [
        'The market is open!',
        'Keep stocking while shoppers browse. The guide will call you to checkout.',
      ],
      ['Time to check out', 'Stand on the green spot to serve customers.'],
      [
        'Collect your earnings',
        'Walk to the cash pile beside checkout. Only collected cash can be spent.',
      ],
    ];
    const waiting = state.customers.some((c) => ['QUEUEING', 'PAYING'].includes(c.state));
    const hint =
      hints[
        state.tutorialStep === 3 || state.tutorialStep === 4
          ? waiting
            ? 4
            : 3
          : Math.min(state.tutorialStep, hints.length - 1)
      ];
    if (state.tutorialStep < 6 && !this.shownTip) {
      this.hint.innerHTML = html(`<strong>${hint[0]}</strong><span>${hint[1]}</span>`);
    } else if (!this.mobileGuidance) {
      const goal =
        pin ??
        (state.career.cashierStockLesson
          ? { title: 'Cashier on duty', detail: 'Restock a shelf while your cashier serves.' }
          : nextBusinessGoal(state));
      this.hint.innerHTML = html(`<strong>${goal.title}</strong><span>${goal.detail}</span>`);
    }
    if (!this.mobileGuidance && nearVault)
      this.hint.innerHTML = html(
        '<strong>Cash vault</strong><span>Step onto the gold circle to collect deposited cash. Step away before collecting again.</span>',
      );
    if (!this.mobileGuidance && atVaultDoor)
      this.hint.innerHTML = html(
        '<strong>Secure vault</strong><span>Only the manager and accountant can enter. Approach the door to unlock it.</span>',
      );
    if (!this.mobileGuidance && nearTrash)
      this.hint.innerHTML = html(
        count
          ? `<strong>Trash bin · ${count} item${count === 1 ? '' : 's'}</strong><span>Stay close for 1 second to discard everything.</span>`
          : '<strong>Trash bin · basket empty</strong><span>Carry unwanted items here to discard them.</span>',
      );
    if (!this.mobileGuidance && nearDriveThrough) {
      const order = state.driveThroughOrders.find((entry) => entry.state !== 'LEAVING');
      if (!order)
        this.hint.innerHTML = html(
          '<strong>Drive-through is ready</strong><span>The next car or bike is on its way.</span>',
        );
      else if (order.state === 'ARRIVING')
        this.hint.innerHTML = html(
          '<strong>Vehicle approaching</strong><span>Wait for it to stop at the pickup window.</span>',
        );
      else if (['READY_TO_PAY', 'PAYING'].includes(order.state))
        this.hint.innerHTML = html(
          state.upgrades.driveCashier
            ? '<strong>Drive-through payment</strong><span>Your cashier stacks the cash. Collect it at the separate cash pile.</span>'
            : '<strong>Drive-through payment ready</strong><span>Serve here, then walk to the cash pile to collect.</span>',
        );
      else {
        const remaining = PRODUCTS.filter(({ id }) => order.requested[id] > order.delivered[id])
          .map(({ id, name }) => `${order.requested[id] - order.delivered[id]} ${name}`)
          .join(' · ');
        this.hint.innerHTML = html(
          state.upgrades.driveRunner
            ? `<strong>Drive-through order</strong><span>${remaining || 'Loaded'} · Your runner is working.</span>`
            : `<strong>Drive-through order</strong><span>Bring ${remaining || 'the last item'} here from your basket.</span>`,
        );
      }
    }
    this.soundButton.innerHTML = html(icon(state.soundEnabled ? 'sound' : 'mute'));
    this.soundButton.setAttribute(
      'aria-label',
      t(state.soundEnabled ? 'Turn sound off' : 'Turn sound on'),
    );
    this.soundButton.title = t(state.soundEnabled ? 'Sound on' : 'Sound off');
  }

  setPaused(paused: boolean, safe = false): void {
    document.querySelector<HTMLElement>('#pause-overlay')!.hidden = !paused;
    this.pauseButton.innerHTML = html(icon(paused ? 'play' : 'pause'));
    this.pauseButton.setAttribute('aria-label', t(paused ? 'Resume game' : 'Pause game'));
    document.querySelector('#pause-overlay h2')!.textContent = t(
      safe ? 'Your market is paused.' : 'Controls paused.',
    );
    document.querySelector('#pause-overlay p')!.textContent = t(
      safe
        ? 'Safe pause stops the shop, rush-hour timers and theft. Resume whenever you are ready.'
        : 'Your market and rush-hour timers keep running. Theft is protected while controls are paused. Enable Safe pause in Settings to stop everything.',
    );
  }

  setSaved(success: boolean | null): void {
    this.saveLabel.textContent =
      success === null
        ? '正在存档…'
        : t(success ? '● Saved on this device' : '○ Saving unavailable — keep this tab open');
    this.saveLabel.classList.toggle('save-error', success === false);
  }

  announce(text: string): void {
    document.querySelector('#announcements')!.textContent = t(text);
  }
}
