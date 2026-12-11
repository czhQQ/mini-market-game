import { html, t } from '../../i18n';
import { MACHINES } from '../data/machines';
import { HOT_FOOD } from '../data/hotFood';
import { MARKET_RHYTHM, marketRhythmUnlocked, marketRhythmView } from '../data/marketRhythm';
import { productById } from '../data/products';
import type { GameState, MarketRhythmReport, ProductId } from '../types';
import { icon, productIcon } from './icons';
import './marketRhythm.css';

const clock = (milliseconds: number): string => {
  const seconds = Math.ceil(milliseconds / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

export function marketRhythmNotice(state: GameState) {
  const view = marketRhythmView(state);
  if (!view) return null;
  if (view.phase === 'peak')
    return {
      label: 'Market peak',
      phase: 'peak',
      clock: clock(view.remainingMs),
      theme: view.theme,
    };
  if (view.phase === 'preparing' && view.remainingMs <= MARKET_RHYTHM.previewMs)
    return {
      label: 'Peak forecast',
      phase: 'forecast',
      clock: clock(view.remainingMs),
      theme: view.theme,
    };
  if (
    view.phase === 'recovery' &&
    view.lastReport &&
    view.remainingMs > MARKET_RHYTHM.recoveryMs - MARKET_RHYTHM.previewMs
  )
    return { label: 'Peak summary', phase: 'summary', clock: '', theme: [] };
  return null;
}

export function refreshMarketRhythmNotice(
  button: HTMLButtonElement,
  state: GameState,
  onShopFloor: boolean,
): void {
  const notice = onShopFloor ? marketRhythmNotice(state) : null;
  if (button.hidden !== !notice) button.hidden = !notice;
  if (!notice) return;
  const key = [notice.phase, notice.clock, ...notice.theme].join(',');
  if (button.dataset.notice === key) return;
  button.dataset.notice = key;
  button.dataset.phase = notice.phase;
  button.querySelector('strong')!.textContent = t(notice.label);
  const countdown = button.querySelector<HTMLElement>('[data-market-notice-clock]')!;
  countdown.textContent = notice.clock;
  countdown.hidden = !notice.clock;
  const products = button.querySelector<HTMLElement>('[data-market-notice-products]')!;
  products.innerHTML = notice.theme.map(productIcon).join('');
  products.hidden = !notice.theme.length;
  button.setAttribute(
    'aria-label',
    [t(notice.label), notice.clock, ...notice.theme.map((id) => t(productById(id)!.name))]
      .filter(Boolean)
      .join(' · '),
  );
}

export function marketRhythmPanel(state: GameState): string {
  if (!marketRhythmUnlocked(state)) return '';
  return `<section id="market-rhythm-card" class="market-rhythm-card" aria-labelledby="market-rhythm-heading">
    <header>
      <h3 id="market-rhythm-heading" tabindex="-1">${icon('sun', 18)} <span>Trading rhythm</span></h3>
      <button type="button" id="market-rhythm-toggle" class="secondary-button" role="switch" aria-label="Automatic peaks" aria-checked="${state.marketRhythm.enabled}"></button>
    </header>
    <div class="market-rhythm-body"></div>
  </section>`;
}

function stockRows(theme: readonly ProductId[]): string {
  return `<ul class="market-rhythm-stock">${theme
    .map((id) => {
      const product = productById(id)!;
      const machine = MACHINES.find((entry) => entry.output === id);
      return `<li data-market-stock="${id}">
        ${productIcon(id)}
        <div><strong>${product.name}</strong><small><span>Shelf</span> <b data-market-shelf></b> · <span>${machine ? 'Ready in the machine' : 'Ready to harvest'}</span> <b data-market-source></b></small></div>
        <button type="button" id="market-route-${id}" class="secondary-button" data-market-route="${id}" aria-label="Show route for ${product.name}">Show route</button>
      </li>`;
    })
    .join('')}</ul>`;
}

function reportCard(report: MarketRhythmReport): string {
  return `<div class="market-rhythm-report">
    <div class="market-rhythm-report-heading">
      <h4>Last peak</h4>
      <span>${report.theme.map((id) => `<span title="${productById(id)!.name}">${productIcon(id)}</span>`).join('')}</span>
    </div>
    <dl>
      <div><dt>Paid orders</dt><dd>${report.orders.toLocaleString()}</dd></div>
      <div><dt>Featured items sold</dt><dd>${report.featuredUnits.toLocaleString()}</dd></div>
      <div><dt>Checkout revenue</dt><dd>$${report.revenue.toLocaleString()}</dd></div>
    </dl>
  </div>`;
}

function setText(node: HTMLElement, value: string): void {
  if (node.textContent !== value) node.textContent = value;
}

export function refreshMarketRhythmPanel(root: HTMLElement, state: GameState): void {
  const card = root.querySelector<HTMLElement>('#market-rhythm-card');
  if (!card) return;
  const toggle = card.querySelector<HTMLButtonElement>('#market-rhythm-toggle')!;
  const { enabled } = state.marketRhythm;
  if (toggle.getAttribute('aria-checked') !== String(enabled))
    toggle.setAttribute('aria-checked', String(enabled));
  setText(toggle, t(enabled ? 'Peaks on' : 'Peaks off'));
  const view = marketRhythmView(state);
  const body = card.querySelector<HTMLElement>('.market-rhythm-body')!;
  const showStock = view && view.phase !== 'recovery';
  const report = view?.lastReport ?? state.marketRhythm.lastReport;
  const key = JSON.stringify([
    enabled,
    view?.phase,
    view?.theme,
    state.rush.remainingMs > 0,
    report,
  ]);
  if (key !== body.dataset.structure) {
    const focusedRoute =
      document.activeElement instanceof HTMLButtonElement && body.contains(document.activeElement)
        ? document.activeElement.dataset.marketRoute
        : undefined;
    let title: string;
    let detail: string;
    if (view?.phase === 'peak') {
      title = 'Market peak';
      detail = 'More shoppers are looking for these goods now.';
    } else if (view?.phase === 'recovery') {
      title = 'Restocking break';
      detail = 'New arrivals ease up for a moment. You can collect cash and refill shelves.';
    } else if (view) {
      title = 'Next peak';
      detail = 'Shoppers will look for these goods during the next peak.';
    } else if (enabled && state.rush.remainingMs > 0) {
      title = 'Manual challenge';
      detail = 'Automatic peaks resume after this challenge.';
    } else {
      title = 'Usual trade';
      detail = 'The shop stays at its usual pace. Turn peaks on any time.';
    }
    body.innerHTML = html(`<div class="market-rhythm-phase">
        <strong>${title}</strong>${view ? '<span data-market-clock></span>' : ''}
      </div>
      <p>${detail}</p>
      ${showStock ? stockRows(view.theme) : ''}
      ${report ? reportCard(report) : ''}`);
    body.dataset.structure = key;
    if (focusedRoute) {
      const replacement = [...body.querySelectorAll<HTMLButtonElement>('[data-market-route]')].find(
        (button) => button.dataset.marketRoute === focusedRoute,
      );
      (replacement ?? toggle).focus({ preventScroll: true });
    }
  }
  if (view)
    setText(body.querySelector<HTMLElement>('[data-market-clock]')!, clock(view.remainingMs));
  body.querySelectorAll<HTMLElement>('[data-market-stock]').forEach((row) => {
    const id = row.dataset.marketStock as ProductId;
    const machine = MACHINES.find((entry) => entry.output === id);
    const kitchenDish = id === 'grilledCorn';
    const ready = kitchenDish
      ? state.hotFood.ready.grilledCorn + state.hotFood.reserveCorn
      : machine
        ? state.machines[machine.id].output
        : state.farms[id].ready;
    const shelf = kitchenDish ? state.hotFood.stock.grilledCorn : state.shelves[id];
    const capacity = kitchenDish ? HOT_FOOD.capacity : state.shelfCapacities[id];
    setText(row.querySelector<HTMLElement>('[data-market-shelf]')!, `${shelf}/${capacity}`);
    setText(row.querySelector<HTMLElement>('[data-market-source]')!, String(ready));
  });
}
