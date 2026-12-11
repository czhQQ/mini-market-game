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
import { KITCHEN_STATIONS } from '../data/kitchenLayout';
import { productById } from '../data/products';
import { upgradeAvailable, upgradeById, upgradeCost } from '../data/upgrades';
import { itemCount } from '../systems/InventorySystem';
import type { GameState, HotFoodDish, ProductId } from '../types';
import { honeyBrushTip, kitchenCookingProgress } from '../rendering/world/kitchenMotion';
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
    ? `<button type="button" class="secondary-button" id="find-hot-food">Find open kitchen</button>${atMaxLevel ? '' : `<button type="button" class="secondary-button" id="upgrade-hot-food" ${canUpgrade ? '' : 'disabled'}><span>Improve kitchen skills</span> <strong>$${upgradePrice.toLocaleString()}</strong></button>`}`
    : `<button type="button" class="secondary-button" id="buy-hot-food" ${unlocked && state.money >= HOT_FOOD.cost ? '' : 'disabled'}><span>Build open kitchen</span> <strong>$${HOT_FOOD.cost.toLocaleString()}</strong></button>`;
  return `<section class="hot-food-overview" aria-labelledby="hot-food-overview-title">
    <h3 id="hot-food-overview-title">${icon('worker', 20)} <span>Open kitchen</span></h3>
    <p>${unlocked || purchased ? 'Use separate worktables for corn and toast in the kitchen behind the shop.' : 'Unlock the corn farm and expand to the carrot garden to build the kitchen.'}</p>
    ${purchased ? `<p class="hot-food-upgrade"><span>Kitchen skill level</span> <strong>${level}/${upgradeById('grillMachine').maxLevel}</strong></p>` : ''}
    <div class="hot-food-actions">${action}</div>
  </section>`;
}

export function hotFoodStaffCard(state: GameState): string {
  if (!state.hotFood.purchased) return '';
  return `<section class="hot-food-overview" aria-labelledby="kitchen-staff-title">
    <h3 id="kitchen-staff-title">${icon('worker', 20)} <span>Kitchen team</span></h3>
    <ul class="kitchen-staff-list">${HOT_FOOD_MENU.map((dish) => {
      const chef = state.hotFood.chefs[dish];
      return `<li><div><strong>${KITCHEN_STATIONS[dish].label}</strong><span>${chef.hired ? `<span>Keep on display</span> <b>${chef.target}</b>` : 'Chef position open'}</span></div><button type="button" class="secondary-button" data-find-worktable="${dish}">Find worktable</button></li>`;
    }).join('')}</ul>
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

function chefOptions(dish: HotFoodDish): string {
  return `<section class="kitchen-chef" aria-labelledby="kitchen-chef-title">
    <header><h3 id="kitchen-chef-title">${icon('worker', 20)} <span>Chef</span></h3><span data-chef-status hidden></span></header>
    <button type="button" class="secondary-button" data-hire-chef="${dish}"><span>Hire chef</span> <strong>$${HOT_FOOD.chefCost.toLocaleString()}</strong></button>
    <fieldset class="kitchen-chef-controls" data-chef-options hidden><legend>Keep on display</legend><div class="hot-food-actions">${[2, 4].map((target) => `<button type="button" class="secondary-button" data-chef-station="${dish}" data-chef-target="${target}" aria-pressed="false">${target}</button>`).join('')}</div></fieldset>
  </section>`;
}

function dishSection(state: GameState, dish: HotFoodDish, atStation: boolean): string {
  const recipe = HOT_FOOD_DISHES[dish];
  const batch = HOT_FOOD.batchSize;
  const dishIcon = dish === 'grilledCorn' ? 'grilledCorn' : 'bread';
  const unlocked = hotFoodDishUnlocked(state, dish);
  const unlockHint = unlocked
    ? ''
    : dish === 'grilledCorn'
      ? '<p>Unlock the beehive to make honey-grilled corn.</p>'
      : '<p>Unlock tomato cans, bread, and cheese to cook this dish.</p>';
  const preparation =
    atStation && unlocked
      ? `<button type="button" data-hot-food-stage="${dish}" class="secondary-button">Set ingredients aside</button>
       <button type="button" data-hot-food-cook="${dish}" class="primary-button">Cook one batch</button>`
      : '';
  const mainAction = atStation
    ? `<button type="button" data-hot-food-pack="${dish}" class="primary-button" hidden>Pick up finished food</button>`
    : `<button type="button" class="secondary-button" data-find-worktable="${dish}">Find worktable</button>`;
  return `<section class="hot-food-dish" data-kitchen-dish="${dish}" aria-labelledby="hot-food-${dish}-title">
    <header><h3 id="hot-food-${dish}-title">${productIcon(dishIcon)} <span>${atStation ? recipe.name : KITCHEN_STATIONS[dish].label}</span></h3><strong>$${recipe.price}</strong></header>
    <p class="hot-food-stock"><span>On display</span> <b data-hot-food-stock></b><span class="hot-food-batch"><span>Sold</span> <b data-hot-food-sold></b></span>${atStation ? `<span class="hot-food-batch"><span>Per batch</span> <b>${batch}</b></span>` : ''}</p>
    ${unlockHint}
    ${atStation && unlocked ? `<ul class="hot-food-ingredients">${recipe.ingredients.map((product) => ingredientRow(product, batch)).join('')}</ul>` : ''}
    ${atStation && dish === 'grilledCorn' ? '<p class="hot-food-stock" id="hot-food-corn-reserves" hidden><span>Kitchen reserves</span> <b data-pantry-corn></b> <span>Corn</span> · <b data-reserve-corn></b> <span>Grilled corn</span></p>' : ''}
    ${atStation ? '<p data-hot-food-cooking role="timer" hidden><span></span> <b></b></p>' : ''}
    <p data-hot-food-ready hidden><span>Ready to carry</span> <b></b></p>
    <div class="hot-food-actions kitchen-dish-actions">
      ${preparation}
      ${mainAction}
    </div>
  </section>`;
}

export function hotFoodCounterPanel(state: GameState, station: HotFoodDish | null): string {
  const available = station && hotFoodDishUnlocked(state, station);
  return `<div class="dialog-heading">
    <h2 id="hot-food-title">${station ? KITCHEN_STATIONS[station].label : 'Open kitchen'}</h2>
    <button type="button" class="icon-button" id="hot-food-close" aria-label="Close dialog">${icon('close')}</button>
  </div>
  <div class="hot-food-menu${station ? '' : ' kitchen-worktables'}">${(station ? [station] : HOT_FOOD_MENU).map((dish) => dishSection(state, dish, Boolean(station))).join('')}</div>
  ${available ? chefOptions(station) : ''}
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

function refreshChef(root: HTMLElement, state: GameState, dish: HotFoodDish): void {
  const { chefs, stock } = state.hotFood;
  const chef = chefs[dish];
  const hire = root.querySelector<HTMLButtonElement>('[data-hire-chef]')!;
  hire.hidden = chef.hired;
  hire.disabled = state.money < HOT_FOOD.chefCost;
  root.querySelector<HTMLElement>('[data-chef-options]')!.hidden = !chef.hired;
  const status = root.querySelector<HTMLElement>('[data-chef-status]')!;
  status.hidden = !chef.hired;
  if (!chef.hired) return;

  const shortage = hotFoodChefShortage(state, dish);
  const progress = kitchenCookingProgress(state, dish, 'chef');
  const brushing = dish === 'grilledCorn' && progress !== null && honeyBrushTip(progress);
  const label =
    chef.job && chef.job.remainingMs > 0
      ? `${t(brushing ? 'Brushing honey' : 'Chef is cooking')} · ${t(`${Math.ceil(chef.job.remainingMs / 1000)}s`)}`
      : chef.phase === 'collecting'
        ? t('Chef is collecting ingredients')
        : chef.phase === 'returning' && itemCount(chef.ingredients)
          ? t('Chef is carrying ingredients')
          : chef.phase === 'stocking'
            ? t('Chef is stocking the shelf')
            : stock[dish] >= chef.target
              ? t('Stock target reached')
              : chef.job || hotFoodShelvedRoom(state, dish) === 0
                ? t('Waiting for display space')
                : shortage
                  ? `${t('Waiting for ingredients')} · ${t(productById(shortage)!.name)}`
                  : t('Ready to cook');
  if (status.textContent !== label) status.textContent = label;
  for (const button of root.querySelectorAll<HTMLButtonElement>('[data-chef-target]'))
    button.setAttribute('aria-pressed', String(Number(button.dataset.chefTarget) === chef.target));
}

export function refreshHotFoodCounter(
  root: HTMLElement,
  state: GameState,
  station: HotFoodDish | null,
): void {
  const { carried, staged, stock, sold, manualJob, ready, pantryCorn, reserveCorn, playerTray } =
    state.hotFood;
  for (const dish of HOT_FOOD_MENU) {
    const card = root.querySelector<HTMLElement>(`[data-kitchen-dish="${dish}"]`);
    if (!card) continue;
    set(card, '[data-hot-food-stock]', `${stock[dish]}/${HOT_FOOD.capacity}`);
    set(card, '[data-hot-food-sold]', sold[dish]);
    const readyPortions = ready[dish] + (dish === 'grilledCorn' ? reserveCorn : 0);
    const finished = card.querySelector<HTMLElement>('[data-hot-food-ready]')!;
    finished.hidden = readyPortions === 0;
    set(finished, 'b', readyPortions);
    if (station !== dish) continue;

    const pack = card.querySelector<HTMLButtonElement>('[data-hot-food-pack]')!;
    pack.hidden = readyPortions === 0;
    pack.disabled = Boolean(playerTray);
    const unlocked = hotFoodDishUnlocked(state, dish);
    const activeJob = manualJob?.dish === dish ? manualJob : null;
    const cooking = card.querySelector<HTMLElement>('[data-hot-food-cooking]')!;
    cooking.hidden = !activeJob;
    if (activeJob) {
      const progress = kitchenCookingProgress(state, dish, 'player');
      set(
        cooking,
        'span',
        t(
          dish === 'tomatoCheeseToast'
            ? 'Cooking toast'
            : unlocked && progress !== null && honeyBrushTip(progress)
              ? 'Brushing honey'
              : 'Grilling corn',
        ),
      );
      set(cooking, 'b', t(`${Math.ceil(activeJob.remainingMs / 1000)}s`));
    }
    if (!unlocked) continue;
    const recipe = HOT_FOOD_DISHES[dish];
    const batch = HOT_FOOD.batchSize;
    for (const product of recipe.ingredients) {
      set(card, `[data-hot-food-basket="${product}"]`, hotFoodBasketCount(state, product));
      set(card, `[data-hot-food-staged="${product}"]`, `${staged[product]}/${batch}`);
    }
    const stage = card.querySelector<HTMLButtonElement>('[data-hot-food-stage]')!;
    const cook = card.querySelector<HTMLButtonElement>('[data-hot-food-cook]')!;
    stage.disabled = !recipe.ingredients.some(
      (product) =>
        staged[product] < batch &&
        (hotFoodBasketCount(state, product) > 0 || (product === 'corn' && pantryCorn > 0)),
    );
    cook.disabled =
      !!manualJob ||
      ready[dish] > 0 ||
      !recipe.ingredients.every((product) => staged[product] >= batch);
    refreshChef(root, state, dish);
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
}
