import { t } from '../../i18n';
import {
  HOT_FOOD,
  HOT_FOOD_DISHES,
  HOT_FOOD_TOAST_INGREDIENTS,
  hotFoodBasketCount,
  hotFoodShelvedRoom,
  hotFoodUnlocked,
} from '../data/hotFood';
import { productById } from '../data/products';
import { playerLevel } from '../data/upgrades';
import { itemCount } from '../systems/InventorySystem';
import type { GameState, ProductId } from '../types';
import { icon, productIcon } from './icons';

const corn = HOT_FOOD_DISHES.grilledCorn;
const toast = HOT_FOOD_DISHES.tomatoCheeseToast;

export function hotFoodOverview(state: GameState): string {
  if (playerLevel(state.xp) < 15) return '';
  const { purchased } = state.hotFood;
  const unlocked = hotFoodUnlocked(state);
  const action = purchased
    ? `<button type="button" class="secondary-button" id="find-hot-food">Find hot food counter</button>`
    : `<button type="button" class="secondary-button" id="buy-hot-food" ${unlocked && state.money >= HOT_FOOD.cost ? '' : 'disabled'}><span>Build hot food counter</span> <strong>$${HOT_FOOD.cost.toLocaleString()}</strong></button>`;
  return `<section class="hot-food-overview" aria-labelledby="hot-food-overview-title">
    <h3 id="hot-food-overview-title">${icon('machine', 20)} <span>Hot food</span></h3>
    <p>${unlocked || purchased ? 'Take ingredients from the shelves, prepare a batch, and serve it from the counter.' : 'Unlock grilled corn, tomato cans, bread, and cheese to build the counter.'}</p>
    ${action}
  </section>`;
}

function ingredientRow(product: ProductId): string {
  return `<li>
    ${productIcon(product)}
    <div><strong>${productById(product)!.name}</strong><div class="hot-food-ingredient-count"><span>Basket</span> <b data-hot-food-basket="${product}">0</b></div></div>
    ${product !== 'grilledCorn' ? `<div class="hot-food-ingredient-count"><span>At counter</span> <b data-hot-food-staged="${product}">0/${HOT_FOOD.batchSize}</b></div>` : ''}
    <button type="button" class="secondary-button" data-hot-food-route="${product}"><span>Find shelf</span></button>
  </li>`;
}

export function hotFoodCounterPanel(): string {
  return `<div class="dialog-heading">
    <h2 id="hot-food-title">Hot food counter</h2>
    <button type="button" class="icon-button" id="hot-food-close" aria-label="Close dialog">${icon('close')}</button>
  </div>
  <div class="hot-food-menu">
    <section class="hot-food-dish" aria-labelledby="hot-food-corn-title">
      <header><h3 id="hot-food-corn-title">${productIcon('grilledCorn')} <span>${corn.name}</span></h3><strong>$${corn.price}</strong></header>
      <p class="hot-food-stock"><span>On display</span> <b data-hot-food-stock="grilledCorn"></b><span class="hot-food-batch"><span>Sold</span> <b data-hot-food-sold="grilledCorn"></b></span></p>
      <ul class="hot-food-ingredients">${ingredientRow('grilledCorn')}</ul>
      <button type="button" id="hot-food-stock-corn" class="primary-button">Plate grilled corn</button>
    </section>
    <section class="hot-food-dish" aria-labelledby="hot-food-toast-title">
      <header><h3 id="hot-food-toast-title">${productIcon('bread')} <span>${toast.name}</span></h3><strong>$${toast.price}</strong></header>
      <p class="hot-food-stock"><span>On display</span> <b data-hot-food-stock="tomatoCheeseToast"></b><span class="hot-food-batch"><span>Sold</span> <b data-hot-food-sold="tomatoCheeseToast"></b></span><span class="hot-food-batch"><span>Per batch</span> <b>${HOT_FOOD.batchSize}</b></span></p>
      <ul class="hot-food-ingredients">${HOT_FOOD_TOAST_INGREDIENTS.map(ingredientRow).join('')}</ul>
      <p id="hot-food-cooking" role="timer" hidden><span>Cooking toast</span> <b></b></p>
      <p id="hot-food-ready" hidden><span>Ready to plate</span> <b></b></p>
      <div class="hot-food-actions">
        <button type="button" id="hot-food-stage" class="secondary-button">Set ingredients aside</button>
        <button type="button" id="hot-food-cook" class="primary-button">Cook one batch</button>
        <button type="button" id="hot-food-stock-toast" class="primary-button" hidden>Plate toast</button>
      </div>
    </section>
  </div>
  <div class="hot-food-footer">
    <button type="button" id="hot-food-release" class="secondary-button" hidden>Take ingredients back</button>
    <p id="hot-food-feedback" role="status"></p>
  </div>`;
}

export function refreshHotFoodCounter(root: HTMLElement, state: GameState): void {
  const { carried, staged, stock, sold, toastRemainingMs, toastReady } = state.hotFood;
  const cornInBasket = hotFoodBasketCount(state, 'grilledCorn');
  const toastRoom = hotFoodShelvedRoom(state, 'tomatoCheeseToast');
  const cooking = toastRemainingMs > 0;
  const ready = toastReady > 0;
  const set = (selector: string, value: string | number) => {
    const node = root.querySelector(selector);
    if (node && node.textContent !== String(value)) node.textContent = String(value);
  };
  const button = (id: string) => root.querySelector<HTMLButtonElement>(`#${id}`)!;
  const stage = button('hot-food-stage');
  const cook = button('hot-food-cook');
  const plate = button('hot-food-stock-toast');
  const release = button('hot-food-release');
  const readyStatus = root.querySelector<HTMLElement>('#hot-food-ready')!;
  const cookStatus = root.querySelector<HTMLElement>('#hot-food-cooking')!;
  const inBasket = HOT_FOOD_TOAST_INGREDIENTS.some(
    (product) => staged[product] < HOT_FOOD.batchSize && hotFoodBasketCount(state, product) > 0,
  );
  const hasFullBatch = HOT_FOOD_TOAST_INGREDIENTS.every(
    (product) => staged[product] >= HOT_FOOD.batchSize,
  );
  for (const product of HOT_FOOD_TOAST_INGREDIENTS) {
    set(`[data-hot-food-basket="${product}"]`, hotFoodBasketCount(state, product));
    set(`[data-hot-food-staged="${product}"]`, `${staged[product]}/${HOT_FOOD.batchSize}`);
  }
  set('[data-hot-food-basket="grilledCorn"]', cornInBasket);
  set('[data-hot-food-stock="grilledCorn"]', `${stock.grilledCorn}/${HOT_FOOD.capacity}`);
  set(
    '[data-hot-food-stock="tomatoCheeseToast"]',
    `${stock.tomatoCheeseToast}/${HOT_FOOD.capacity}`,
  );
  set('[data-hot-food-sold="grilledCorn"]', sold.grilledCorn);
  set('[data-hot-food-sold="tomatoCheeseToast"]', sold.tomatoCheeseToast);
  button('hot-food-stock-corn').disabled =
    !cornInBasket || hotFoodShelvedRoom(state, 'grilledCorn') === 0;
  stage.hidden = cook.hidden = cooking || ready;
  stage.disabled = !inBasket;
  cook.disabled = !hasFullBatch;
  plate.hidden = !ready;
  plate.disabled = toastRoom === 0;
  readyStatus.hidden = !ready;
  cookStatus.hidden = !cooking;
  if (ready) set('#hot-food-ready b', toastReady);
  if (cooking) set('#hot-food-cooking b', t(`${Math.ceil(toastRemainingMs / 1000)}s`));
  release.hidden = itemCount(carried) === 0 && itemCount(staged) === 0;
  release.disabled =
    itemCount(carried) === 0 && itemCount(state.inventory) >= state.inventoryCapacity;
}
