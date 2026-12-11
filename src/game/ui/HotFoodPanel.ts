import { t } from '../../i18n';
import {
  HOT_FOOD,
  HOT_FOOD_DISHES,
  HOT_FOOD_MENU,
  hotFoodBasketCount,
  hotFoodChefShortage,
  hotFoodDishUnlocked,
  hotFoodShelvedRoom,
  hotFoodUnlocked,
} from '../data/hotFood';
import { productById } from '../data/products';
import { upgradeAvailable, upgradeById, upgradeCost } from '../data/upgrades';
import { itemCount } from '../systems/InventorySystem';
import type { GameState, HotFoodDish, ProductId } from '../types';
import { icon, productIcon } from './icons';

export function hotFoodOverview(state: GameState): string {
  const { purchased } = state.hotFood;
  if (!purchased && state.upgrades.expansion < 3) return '';
  const unlocked = hotFoodUnlocked(state);
  const level = state.upgrades.grillMachine;
  const atMaxLevel = level >= upgradeById('grillMachine').maxLevel;
  const upgradePrice = atMaxLevel ? 0 : upgradeCost(state, 'grillMachine');
  const canUpgrade =
    !atMaxLevel && upgradeAvailable(state, 'grillMachine') && state.money >= upgradePrice;
  const action = purchased
    ? `<button type="button" class="secondary-button" id="find-hot-food">Find open kitchen</button>${atMaxLevel ? '' : `<button type="button" class="secondary-button" id="upgrade-hot-food" ${canUpgrade ? '' : 'disabled'}><span>Upgrade kitchen</span> <strong>$${upgradePrice.toLocaleString()}</strong></button>`}`
    : `<button type="button" class="secondary-button" id="buy-hot-food" ${unlocked && state.money >= HOT_FOOD.cost ? '' : 'disabled'}><span>Build open kitchen</span> <strong>$${HOT_FOOD.cost.toLocaleString()}</strong></button>`;
  return `<section class="hot-food-overview" aria-labelledby="hot-food-overview-title">
    <h3 id="hot-food-overview-title">${icon('machine', 20)} <span>Open kitchen</span></h3>
    <p>${unlocked || purchased ? 'Cook fresh corn and toast in the kitchen behind the shop.' : 'Unlock the corn farm and expand to the carrot garden to build the kitchen.'}</p>
    ${purchased ? `<p class="hot-food-upgrade"><span>Kitchen level</span> <strong>${level}/${upgradeById('grillMachine').maxLevel}</strong></p>` : ''}
    <div class="hot-food-actions">${action}</div>
  </section>`;
}

export function hotFoodStaffCard(state: GameState): string {
  if (!state.hotFood.purchased) return '';
  const { chef } = state.hotFood;
  return `<section class="hot-food-overview" aria-labelledby="kitchen-staff-title">
    <h3 id="kitchen-staff-title">${icon('worker', 20)} <span>Chef</span></h3>
    <p>${chef.hired ? `<span>${HOT_FOOD_DISHES[chef.dish].name}</span> · <span>Keep on display</span> <b>${chef.target}</b>` : 'Hire a chef in the open kitchen.'}</p>
    <button type="button" class="secondary-button" id="find-hot-food">Find open kitchen</button>
  </section>`;
}

function ingredientRow(product: ProductId, batch: number): string {
  return `<li>
    ${productIcon(product)}
    <div><strong>${productById(product)!.name}</strong><div class="hot-food-ingredient-count"><span>Basket</span> <b data-hot-food-basket="${product}">0</b></div></div>
    <div class="hot-food-ingredient-count"><span>At counter</span> <b data-hot-food-staged="${product}">0/${batch}</b></div>
    <button type="button" class="secondary-button" data-hot-food-route="${product}">${product === 'corn' ? 'Find corn field' : 'Find shelf'}</button>
  </li>`;
}

function chefOptions(): string {
  return `<section class="kitchen-chef" aria-labelledby="kitchen-chef-title">
    <header><h3 id="kitchen-chef-title">${icon('worker', 20)} <span>Chef</span></h3><span id="hot-food-chef-status" hidden></span></header>
    <button type="button" class="secondary-button" id="hot-food-hire-chef"><span>Hire chef</span> <strong>$${HOT_FOOD.chefCost.toLocaleString()}</strong></button>
    <div id="hot-food-chef-options" hidden>
      <p>Chef uses ingredients from your shelves and kitchen reserves.</p>
      <div class="kitchen-chef-controls">
        <fieldset><legend>Choose what the chef should cook</legend><div class="hot-food-actions">${HOT_FOOD_MENU.map((dish) => `<button type="button" class="secondary-button" data-chef-dish="${dish}" aria-pressed="false">${HOT_FOOD_DISHES[dish].name}</button>`).join('')}</div></fieldset>
        <fieldset><legend>Keep on display</legend><div class="hot-food-actions">${[2, 4].map((target) => `<button type="button" class="secondary-button" data-chef-target="${target}" aria-pressed="false">${target}</button>`).join('')}</div></fieldset>
      </div>
    </div>
  </section>`;
}

function dishSection(state: GameState, dish: HotFoodDish): string {
  const recipe = HOT_FOOD_DISHES[dish];
  const batch = HOT_FOOD.batchSize;
  const dishIcon = dish === 'grilledCorn' ? 'grilledCorn' : 'bread';
  const unlocked = hotFoodDishUnlocked(state, dish);
  return `<section class="hot-food-dish" data-kitchen-dish="${dish}" aria-labelledby="hot-food-${dish}-title">
    <header><h3 id="hot-food-${dish}-title">${productIcon(dishIcon)} <span>${recipe.name}</span></h3><strong>$${recipe.price}</strong></header>
    <p class="hot-food-stock"><span>On display</span> <b data-hot-food-stock></b><span class="hot-food-batch"><span>Sold</span> <b data-hot-food-sold></b></span><span class="hot-food-batch"><span>Per batch</span> <b>${batch}</b></span></p>
    ${
      unlocked
        ? `<ul class="hot-food-ingredients">${recipe.ingredients.map((product) => ingredientRow(product, batch)).join('')}</ul>
    ${dish === 'grilledCorn' ? '<p class="hot-food-stock" id="hot-food-corn-reserves" hidden><span>Kitchen reserves</span> <b data-pantry-corn></b> <span>Corn</span> · <b data-reserve-corn></b> <span>Grilled corn</span></p>' : ''}
    <p data-hot-food-cooking role="timer" hidden><span>${dish === 'grilledCorn' ? 'Grilling corn' : 'Cooking toast'}</span> <b></b></p>
    <p data-hot-food-ready hidden><span>Ready to plate</span> <b></b></p>
    <div class="hot-food-actions">
      <button type="button" data-hot-food-stage="${dish}" class="secondary-button">Set ingredients aside</button>
      <button type="button" data-hot-food-cook="${dish}" class="primary-button">Cook one batch</button>
      <button type="button" data-hot-food-plate="${dish}" class="primary-button" hidden>Plate one batch</button>
    </div>`
        : '<p>Unlock tomato cans, bread, and cheese to cook this dish.</p>'
    }
  </section>`;
}

export function hotFoodCounterPanel(state: GameState): string {
  return `<div class="dialog-heading">
    <h2 id="hot-food-title">Open kitchen</h2>
    <button type="button" class="icon-button" id="hot-food-close" aria-label="Close dialog">${icon('close')}</button>
  </div>
  ${chefOptions()}
  <div class="hot-food-menu">${HOT_FOOD_MENU.map((dish) => dishSection(state, dish)).join('')}</div>
  <div class="hot-food-footer">
    <button type="button" id="hot-food-release" class="secondary-button" hidden>Take ingredients back</button>
    <p id="hot-food-feedback" role="status"></p>
  </div>`;
}

const set = (root: HTMLElement, selector: string, value: string | number) => {
  const node = root.querySelector(selector);
  const text = String(value);
  if (node && node.textContent !== text) node.textContent = text;
};

function refreshChef(root: HTMLElement, state: GameState): void {
  const { chef, stock } = state.hotFood;
  const hire = root.querySelector<HTMLButtonElement>('#hot-food-hire-chef')!;
  hire.hidden = chef.hired;
  hire.disabled = state.money < HOT_FOOD.chefCost;
  root.querySelector<HTMLElement>('#hot-food-chef-options')!.hidden = !chef.hired;
  const status = root.querySelector<HTMLElement>('#hot-food-chef-status')!;
  status.hidden = !chef.hired;
  if (!chef.hired) return;

  const shortage = hotFoodChefShortage(state);
  const label =
    chef.job && chef.job.remainingMs > 0
      ? `${t('Chef is cooking')} · ${t(HOT_FOOD_DISHES[chef.job.dish].name)} · ${t(`${Math.ceil(chef.job.remainingMs / 1000)}s`)}`
      : stock[chef.dish] >= chef.target
        ? t('Stock target reached')
        : chef.job || hotFoodShelvedRoom(state, chef.dish) === 0
          ? t('Waiting for display space')
          : shortage
            ? `${t('Waiting for ingredients')} · ${t(productById(shortage)!.name)}`
            : t('Ready to cook');
  if (status.textContent !== label) status.textContent = label;
  for (const button of root.querySelectorAll<HTMLButtonElement>('[data-chef-dish]')) {
    const dish = button.dataset.chefDish as HotFoodDish;
    button.disabled = !hotFoodDishUnlocked(state, dish);
    button.setAttribute('aria-pressed', String(dish === chef.dish));
  }
  for (const button of root.querySelectorAll<HTMLButtonElement>('[data-chef-target]'))
    button.setAttribute('aria-pressed', String(Number(button.dataset.chefTarget) === chef.target));
}

export function refreshHotFoodCounter(root: HTMLElement, state: GameState): void {
  const { carried, staged, stock, sold, manualJob, ready, pantryCorn, reserveCorn } = state.hotFood;
  for (const dish of HOT_FOOD_MENU) {
    const card = root.querySelector<HTMLElement>(`[data-kitchen-dish="${dish}"]`)!;
    set(card, '[data-hot-food-stock]', `${stock[dish]}/${HOT_FOOD.capacity}`);
    set(card, '[data-hot-food-sold]', sold[dish]);
    if (!hotFoodDishUnlocked(state, dish)) continue;

    const recipe = HOT_FOOD_DISHES[dish];
    const batch = HOT_FOOD.batchSize;
    for (const product of recipe.ingredients) {
      set(card, `[data-hot-food-basket="${product}"]`, hotFoodBasketCount(state, product));
      set(card, `[data-hot-food-staged="${product}"]`, `${staged[product]}/${batch}`);
    }
    const activeJob = manualJob?.dish === dish ? manualJob : null;
    const cooking = card.querySelector<HTMLElement>('[data-hot-food-cooking]')!;
    cooking.hidden = !activeJob;
    if (activeJob) set(cooking, 'b', t(`${Math.ceil(activeJob.remainingMs / 1000)}s`));
    const finished = card.querySelector<HTMLElement>('[data-hot-food-ready]')!;
    finished.hidden = ready[dish] === 0;
    set(finished, 'b', ready[dish]);
    const stage = card.querySelector<HTMLButtonElement>('[data-hot-food-stage]')!;
    const cook = card.querySelector<HTMLButtonElement>('[data-hot-food-cook]')!;
    const plate = card.querySelector<HTMLButtonElement>('[data-hot-food-plate]')!;
    stage.disabled = !recipe.ingredients.some(
      (product) =>
        staged[product] < batch &&
        (hotFoodBasketCount(state, product) > 0 || (product === 'corn' && pantryCorn > 0)),
    );
    cook.disabled =
      !!manualJob ||
      ready[dish] > 0 ||
      !recipe.ingredients.every((product) => staged[product] >= batch);
    plate.hidden = ready[dish] === 0;
    plate.disabled = hotFoodShelvedRoom(state, dish) === 0;
  }
  const reserves = root.querySelector<HTMLElement>('#hot-food-corn-reserves');
  if (reserves) {
    reserves.hidden = pantryCorn + reserveCorn === 0;
    set(reserves, '[data-pantry-corn]', pantryCorn);
    set(reserves, '[data-reserve-corn]', reserveCorn);
  }
  const release = root.querySelector<HTMLButtonElement>('#hot-food-release')!;
  release.hidden = itemCount(carried) === 0 && itemCount(staged) === 0;
  release.disabled =
    itemCount(carried) === 0 && itemCount(state.inventory) >= state.inventoryCapacity;
  refreshChef(root, state);
}
