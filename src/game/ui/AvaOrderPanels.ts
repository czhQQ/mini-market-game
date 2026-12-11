import {
  AVA_DISPLAY_COST,
  avaBasketCount,
  avaHandoffUnlocked,
  avaOrderById,
  avaRecoverableCount,
  type AvaOrder,
} from '../data/avaOrders';
import { BREAKFAST_COMBO, breakfastComboStock, canBuyComboDisplay } from '../data/comboDisplay';
import { productById } from '../data/products';
import { itemCount } from '../systems/InventorySystem';
import type { GameState, ProductId } from '../types';
import { icon, productIcon } from './icons';

const waitingForAva = "Waiting for Ava's next order. The timer starts when it appears.";
const carryForAva =
  'Pick up goods from their shelves, then carry them to the roadside table and stop to unload.';

export function avaClock(milliseconds: number): string {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** Quantities and seconds update in place. Only phase and inventory of returned goods rebuild a panel. */
export function avaPanelStateKey(state: GameState): string {
  const { active, lastResult, completed, displayPurchased } = state.career.avaOrders;
  return JSON.stringify([active?.id, lastResult, completed, displayPurchased]);
}

function reservedGoods(state: GameState, order: AvaOrder, showBasket: boolean): string {
  const reserved = state.career.avaOrders.active?.reserved;
  return `<ul class="ava-goods" aria-label="Goods at the delivery table">${order.lines
    .map(({ product, quantity }) => {
      const stored = reserved?.[product] ?? 0;
      const name = productById(product)!.name;
      return `<li class="ava-good">
        ${productIcon(product)}
        <span class="ava-good-copy"><strong>${name}</strong>${
          showBasket
            ? `<small><span>Basket</span> <span data-ava-basket="${product}">${avaBasketCount(state, product)}</span></small>`
            : ''
        }</span>
        <span class="ava-good-count${stored >= quantity ? ' is-complete' : ''}"><strong data-ava-reserved="${product}">${stored}/${quantity}</strong><small>Unloaded</small></span>
      </li>`;
    })
    .join('')}</ul>`;
}

function comboDisplayCard(state: GameState): string {
  const { purchased, sold } = state.comboDisplay;
  const note = !state.career.avaOrders.completed.length
    ? 'Deliver an order to unlock this.'
    : !state.unlockedProducts.includes('bread')
      ? 'Unlock the bread oven first.'
      : state.money < BREAKFAST_COMBO.cost
        ? 'Save up to buy the display.'
        : 'Place it inside the shop entrance.';
  return `<article class="ava-card ava-combo">
    <div class="ava-card-title"><h4>Combo display</h4>${purchased ? '<span class="ava-badge">Purchased</span>' : `<strong class="ava-amount">$${BREAKFAST_COMBO.cost}</strong>`}</div>
    <div class="ava-combo-recipe">
      ${productIcon('bread')} ${productIcon('egg')} <span>Breakfast combo</span><strong>$${BREAKFAST_COMBO.price}</strong>
    </div>
    <p>Some shoppers add one bread and one egg to their usual purchases.</p>
    ${
      purchased
        ? `<div class="ava-combo-stats"><span><span>Sets ready</span> <strong data-ava-combo-stock>${breakfastComboStock(state)}</strong></span><span><span>Sets sold</span> <strong data-ava-combo-sold>${sold}</strong></span></div>`
        : `<div class="ava-combo-footer"><small>${note}</small><button type="button" class="secondary-button" id="ava-buy-combo" ${canBuyComboDisplay(state) ? '' : 'disabled'}>Buy combo display</button></div>`
    }
  </article>`;
}

function orderTimer(remainingMs: number): string {
  return `<div class="ava-order-timer${remainingMs <= 15_000 ? ' is-urgent' : ''}" role="timer">
    <span>Time left</span> <strong data-ava-time>${avaClock(remainingMs)}</strong>
  </div>`;
}

function orderResult(state: GameState, atTable: boolean): string {
  const result = state.career.avaOrders.lastResult;
  const order = result && avaOrderById(result.id);
  if (!result || !order) return '';
  if (result.status === 'delivered')
    return `<article class="ava-card ava-result">
      <div class="ava-card-title"><h4>${order.title}</h4><strong class="ava-amount">$${order.payout}</strong></div>
      <small>Delivered and paid</small>
    </article>`;

  const recoverable = avaRecoverableCount(state);
  const hasRoom = itemCount(state.inventory) < state.inventoryCapacity;
  return `<article class="ava-card ava-result ava-expired">
    <div class="ava-card-title"><h4>Delivery failed</h4><strong class="ava-amount">$0</strong></div>
    <small><span>${order.title}</span> · <span>Unpaid</span></small>
    <p>Ava left before all goods arrived.</p>
    ${
      recoverable
        ? `<p>${atTable ? (hasRoom ? 'Reclaim as much as your basket can hold. New orders resume once all goods are reclaimed.' : 'Make room in your basket, then come back for your goods.') : 'Reclaim your roadside goods to resume new orders.'}</p>
        <ul class="ava-goods" aria-label="Goods to reclaim">${order.lines
          .filter(({ product }) => result.recoverable[product] > 0)
          .map(
            ({ product }) =>
              `<li class="ava-good">${productIcon(product)} <strong>${productById(product)!.name}</strong><strong>${result.recoverable[product]}</strong></li>`,
          )
          .join('')}</ul>
        ${
          atTable
            ? `<div class="ava-reclaim-actions"><button type="button" class="primary-button" id="ava-reclaim" ${hasRoom ? '' : 'disabled'}>Reclaim goods</button></div>`
            : ''
        }`
        : ''
    }
  </article>`;
}

export function avaOrdersPanel(state: GameState): string {
  const { active, completed, displayPurchased } = state.career.avaOrders;
  const order = active && avaOrderById(active.id);
  const recoverable = avaRecoverableCount(state) > 0;
  const heading = `<h3 id="ava-orders-heading">${icon('basket', 18)} <span>Ava's orders</span></h3>`;
  if (!avaHandoffUnlocked(state)) {
    return state.totalServed >= 10
      ? `<section class="ava-orders ava-orders-locked" aria-labelledby="ava-orders-heading">${heading}<p>Build the cannery or seafood department, or unlock bread and cheese, to get Ava's orders.</p></section>`
      : '';
  }

  const orderCards =
    order && active
      ? `<article class="ava-card ava-current">
        <div class="ava-card-title"><h4>${order.title}</h4><strong class="ava-amount">$${order.payout}</strong></div>
        ${reservedGoods(state, order, false)}
        ${orderTimer(active.remainingMs)}
      </article>`
      : orderResult(state, false);

  let displayDescription = 'Deliver an order to unlock this.';
  let displayAction = `<span class="ava-badge">${icon('lock', 15)} <span>Locked</span></span>`;
  if (displayPurchased) {
    displayDescription = 'Placed inside the shop entrance.';
    displayAction = `<span class="ava-badge">${icon('check', 15)} <span>Purchased</span></span>`;
  } else if (completed.length) {
    const affordable = state.money >= AVA_DISPLAY_COST;
    displayDescription = affordable
      ? 'Place it inside the shop entrance.'
      : 'Save up to buy the display.';
    displayAction = `<button class="secondary-button" type="button" id="ava-buy-display" ${affordable ? '' : 'disabled'}><span>Buy display</span> <strong>$${AVA_DISPLAY_COST}</strong></button>`;
  }

  return `<section class="ava-orders" aria-labelledby="ava-orders-heading">
    ${heading}
    <div class="ava-location">
      <p id="ava-handoff-location">At the end of the third crossroad on the left side of the farm.</p>
      <button class="primary-button" type="button" id="ava-directions" aria-describedby="ava-handoff-location">Find delivery table</button>
    </div>
    ${recoverable ? '' : `<p>${order ? carryForAva : waitingForAva}</p>`}
    ${orderCards ? `<div class="ava-cards">${orderCards}</div>` : ''}
    ${comboDisplayCard(state)}
    <div class="ava-card ava-display">
      <span class="ava-fixture-icon">${icon('shelf', 19)}</span>
      <div class="ava-display-copy"><h4>Wooden display</h4><p>${displayDescription}</p></div>
      ${displayAction}
    </div>
  </section>`;
}

export function avaHandoffPanel(state: GameState): string {
  const active = state.career.avaOrders.active;
  const order = active && avaOrderById(active.id);
  const heading = `<div class="dialog-heading">
    <h2 id="ava-handoff-title">Delivery table</h2>
    <button type="button" class="icon-button" id="ava-handoff-close" aria-label="Close dialog">${icon('close')}</button>
  </div>`;
  const feedback = '<p class="ava-handoff-feedback" id="ava-handoff-feedback" role="status"></p>';
  if (!active || !order) {
    const waitingForGoods = avaRecoverableCount(state) > 0;
    const result = orderResult(state, true);
    return `${heading}<div class="ava-orders">${feedback}
      ${waitingForGoods ? '' : `<p>${waitingForAva}</p>`}
      ${result ? `<div class="ava-cards">${result}</div>` : ''}
      ${comboDisplayCard(state)}</div>`;
  }

  return `${heading}
    ${feedback}
    <div class="ava-card-title"><h3>Ava · ${order.title}</h3><strong class="ava-amount">$${order.payout}</strong></div>
    ${orderTimer(active.remainingMs)}
    <p>${carryForAva}</p>
    ${reservedGoods(state, order, true)}
    <small>Deliver every item before time runs out to get paid.</small>`;
}

export function refreshAvaOrdersPanel(root: HTMLElement, state: GameState): void {
  const setText = (node: HTMLElement | null, text: string | number) => {
    const value = String(text);
    if (node && node.textContent !== value) node.textContent = value;
  };
  const active = state.career.avaOrders.active;
  const order = active && avaOrderById(active.id);
  if (order && active) {
    const timer = root.querySelector<HTMLElement>('[data-ava-time]');
    setText(timer, avaClock(active.remainingMs));
    timer?.parentElement?.classList.toggle('is-urgent', active.remainingMs <= 15_000);
    for (const { product, quantity } of order.lines) {
      const node = root.querySelector<HTMLElement>(`[data-ava-reserved="${product}"]`);
      setText(node, `${active.reserved[product]}/${quantity}`);
      node?.parentElement?.classList.toggle('is-complete', active.reserved[product] >= quantity);
    }
    root
      .querySelectorAll<HTMLElement>('[data-ava-basket]')
      .forEach((node) => setText(node, avaBasketCount(state, node.dataset.avaBasket as ProductId)));
  }
  const comboButton = root.querySelector<HTMLButtonElement>('#ava-buy-combo');
  if (comboButton) comboButton.disabled = !canBuyComboDisplay(state);
  setText(root.querySelector('[data-ava-combo-stock]'), breakfastComboStock(state));
  setText(root.querySelector('[data-ava-combo-sold]'), state.comboDisplay.sold);
}
