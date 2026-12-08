import { t } from '../../i18n';
import {
  FISH_BATCH_SIZE,
  FISH_FRY_COST,
  FISH_GROW_MS,
  FISH_WHOLESALE_PRICE,
  atFishBank,
  fisheryUnlocked,
} from '../data/fishery';
import { productById } from '../data/products';
import { itemCount } from '../systems/InventorySystem';
import type { GameState } from '../types';
import { icon, productIcon } from './icons';

const retailPrice = productById('fish')!.sellingPrice;
const basketRoom = (state: GameState): number =>
  Math.max(0, state.inventoryCapacity - itemCount(state.inventory));

function pondStatus(state: GameState): string {
  const remaining = state.fishery.remainingMs;
  if (remaining > 0) return `Fish ready in ${Math.ceil(remaining / 1000)}s`;
  const ready = state.farms.fish.ready;
  return ready ? `${ready} fish ready to net` : 'Empty pond';
}

function tankStock(state: GameState): string {
  return `Tank stock: ${state.shelves.fish}/${state.shelfCapacities.fish}`;
}

function cashShortfall(state: GameState, price: number): string {
  return state.money < price ? `Need $${price - state.money} more` : '';
}

function fryReason(state: GameState): string {
  if (!atFishBank(state)) return 'Move closer to the fish pond.';
  const pond =
    state.fishery.remainingMs > 0
      ? 'This batch is still growing'
      : state.farms.fish.ready > 0
        ? 'Net the fish in the pond first'
        : '';
  return [pond, cashShortfall(state, FISH_FRY_COST)].filter(Boolean).join(' · ');
}

function fishPurchaseReason(state: GameState, quantity: number): string {
  if (!atFishBank(state)) return 'Move closer to the fish pond.';
  const missingSlots = quantity - basketRoom(state);
  return [
    cashShortfall(state, quantity * FISH_WHOLESALE_PRICE),
    missingSlots > 0 ? `Need ${missingSlots} more basket spaces` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

function purchaseReason(id: string, reason: string): string {
  return `<small class="fishery-purchase-reason" id="${id}" ${reason ? '' : 'hidden'}>${reason}</small>`;
}

export function fisheryPanel(state: GameState): string {
  if (!fisheryUnlocked(state)) return '';
  return `<section class="fishery-panel" aria-labelledby="fishery-overview">
    <h3 id="fishery-overview">${icon('fish', 20)} <span>Seafood department</span></h3>
    <div class="fishery-places">
      <div class="fishery-place">
        <div><strong>Fish pond</strong><small data-fishery-pond-status>${pondStatus(state)}</small></div>
        <button class="secondary-button" type="button" id="find-fish-pond">Mark fish pond</button>
      </div>
      <div class="fishery-place">
        <div><strong>Live fish tank</strong><small data-fishery-tank-stock>${tankStock(state)}</small></div>
        <button class="secondary-button" type="button" id="find-fish-tank">Mark live fish tank</button>
      </div>
    </div>
  </section>`;
}

export function fisherySupplyPanel(state: GameState): string {
  const freshFishButtons = [1, 3]
    .map((quantity) => {
      const reason = fishPurchaseReason(state, quantity);
      const id = `fishery-fish-${quantity}-reason`;
      return `<div class="fishery-buy-option">
        <button class="secondary-button" type="button" data-buy-fish="${quantity}" aria-describedby="${id}" ${reason ? 'disabled' : ''}>
          <span>Buy ${quantity} fish</span> <strong>$${quantity * FISH_WHOLESALE_PRICE}</strong>
        </button>
        ${purchaseReason(id, reason)}
      </div>`;
    })
    .join('');
  const reason = fryReason(state);
  return `<div class="dialog-heading">
    <h2 id="fishery-title">Fishery supplies</h2>
    <button type="button" class="icon-button" id="fishery-close" aria-label="Close dialog">${icon('close')}</button>
  </div>
  <div class="fishery-balance">
    <span>${icon('coin', 16)} <strong data-fishery-wallet>$${state.money.toLocaleString()}</strong></span>
    <span>${icon('basket', 16)} <span data-fishery-basket-room>Basket space: ${basketRoom(state)}</span></span>
  </div>
  <section class="fishery-supply-card" aria-labelledby="fishery-fry-heading">
    <h3 id="fishery-fry-heading">Raise your own fish</h3>
    <strong class="fishery-price">$${FISH_FRY_COST} per batch for ${FISH_BATCH_SIZE} fish ($${FISH_FRY_COST / FISH_BATCH_SIZE} each)</strong>
    <p>Grow time: ${FISH_GROW_MS / 1000}s. Stand at the pond to net them.</p>
    <strong class="fishery-pond-status" data-fishery-pond-status>${pondStatus(state)}</strong>
    <button class="primary-button" type="button" id="buy-fish-fry" aria-describedby="fishery-fry-reason" ${reason ? 'disabled' : ''}>
      <span>Buy fish fry</span> <strong>$${FISH_FRY_COST}</strong>
    </button>
    ${purchaseReason('fishery-fry-reason', reason)}
  </section>
  <section class="fishery-supply-card" aria-labelledby="fishery-buy-heading">
    <h3 id="fishery-buy-heading">${productIcon('fish')} <span>Buy grown fish</span></h3>
    <strong class="fishery-price">Wholesale price: $${FISH_WHOLESALE_PRICE} per fish</strong>
    <p>Ready to stock or deliver immediately.</p>
    <div class="fishery-buy-actions">${freshFishButtons}</div>
    <div class="fishery-place fishery-market-tank">
      <div><strong>Live fish tank</strong><small data-fishery-tank-stock>${tankStock(state)}</small><small>Retail price: $${retailPrice} per fish</small></div>
      <button class="secondary-button" type="button" id="supply-find-fish-tank">Mark live fish tank</button>
    </div>
  </section>
  <p class="fishery-feedback" id="fishery-notice" role="status" hidden></p>`;
}

/** Update the visible timer and transaction controls without moving focus during a countdown. */
export function refreshFisheryPanel(root: ParentNode, state: GameState): void {
  const status = root.querySelector<HTMLElement>('[data-fishery-pond-status]');
  if (!status) return;
  function update(node: HTMLElement | null, message: string): void {
    if (node && node.textContent !== message) node.textContent = message;
  }
  update(status, t(pondStatus(state)));
  update(root.querySelector('[data-fishery-tank-stock]'), t(tankStock(state)));
  update(root.querySelector('[data-fishery-wallet]'), t(`$${state.money.toLocaleString()}`));
  update(root.querySelector('[data-fishery-basket-room]'), t(`Basket space: ${basketRoom(state)}`));
  function updatePurchase(button: HTMLButtonElement, reason: string): void {
    button.disabled = Boolean(reason);
    const hint = root.querySelector<HTMLElement>(`#${button.getAttribute('aria-describedby')}`);
    if (!hint) return;
    update(hint, t(reason));
    hint.hidden = !reason;
  }
  const buyFry = root.querySelector<HTMLButtonElement>('#buy-fish-fry');
  if (buyFry) updatePurchase(buyFry, fryReason(state));
  for (const button of root.querySelectorAll<HTMLButtonElement>('[data-buy-fish]'))
    updatePurchase(button, fishPurchaseReason(state, Number(button.dataset.buyFish)));
}
