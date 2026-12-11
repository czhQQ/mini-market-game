import { t } from '../../i18n';
import {
  BUSINESS_MILESTONES,
  CHAPTERS,
  currentChapter,
  nextBusinessGoal,
  REGULARS,
  SHOP_STYLES,
} from '../data/career';
import { FISH_BATCH_SIZE, FISH_FRY_COST, FISH_GROW_MS } from '../data/fishery';
import { MACHINES } from '../data/machines';
import { PRODUCTS, productById } from '../data/products';
import { SHOP_THEME_PALETTES } from '../rendering/shopThemes';
import { businessInsight } from '../systems/BusinessInsights';
import { contractProgress } from '../systems/CareerSystem';
import type { GameState, WorkerData } from '../types';
import { icon, productIcon } from './icons';

const colorHex = (color: number) => '#' + color.toString(16).padStart(6, '0');

export function insightPanel(state: GameState): string {
  const insight = businessInsight(state);
  return `<section class="business-insight" aria-label="Shop advice"><strong>${insight.title}</strong><p>${insight.detail}</p></section>`;
}

export function goalsPanel(state: GameState): string {
  const chapter = currentChapter(state),
    goal = nextBusinessGoal(state),
    contract = state.career.contract;
  const milestones = BUSINESS_MILESTONES.filter((m) => !state.career.claimed.includes(m.id));
  const showRewardDots = import.meta.env.MODE === 'xiaohongshu';
  const contractCompletion = contractProgress(state);
  const options = [
    ...(contract ? [{ id: 'contract', title: 'Active contract' }] : []),
    ...milestones,
  ];
  const picker = options.length
    ? `<details class="future-upgrades goal-picker"><summary>Pin a shop-floor goal</summary><div class="pin-options">${options.map((m) => `<button type="button" id="pin-${m.id}" data-pin-goal="${m.id}" class="secondary-button" aria-pressed="${state.career.pinnedGoal === m.id}">${icon(state.career.pinnedGoal === m.id ? 'check' : 'star', 16)} <span>${m.title}</span></button>`).join('')}</div></details>`
    : '';
  const cards = milestones.map((m, index) => {
    const progress = Math.min(1, m.progress(state));
    const ready = progress >= 1;
    return `<article class="goal-card ${index > 2 ? 'later-goal' : ''}"><div><h3>${m.title}</h3><p>${m.description}</p><progress max="1" value="${progress}" aria-label="${m.title} progress"></progress><small>$${m.rewardMoney} + ${m.rewardXp} XP</small></div><button class="secondary-button${showRewardDots && ready ? ' reward-pending' : ''}" data-claim-goal="${m.id}" ${ready ? '' : 'disabled'}>${ready ? 'Claim reward' : `${Math.floor(progress * 100)}% complete`}</button></article>`;
  });
  const laterRewardDot =
    showRewardDots && milestones.slice(3).some((m) => m.progress(state) >= 1)
      ? ' class="reward-summary reward-pending" title="Rewards ready to claim"'
      : '';
  const requirements = contract
    ? PRODUCTS.filter((p) => contract.goals[p.id] > 0)
        .map(
          (p) =>
            `${Math.min(contract.goals[p.id], state.career.sold[p.id] - contract.baseline[p.id])}/${contract.goals[p.id]} ${p.plural}`,
        )
        .join(' · ')
    : '';
  const themeOptions = SHOP_STYLES.map((theme) => {
    const selected = state.career.style === theme.id;
    const locked = state.career.contractsCompleted < theme.contracts;
    const { floor, trim, awning, awningStripe } = SHOP_THEME_PALETTES[theme.id];
    const palette = `--theme-floor:${colorHex(floor)};--theme-trim:${colorHex(trim)};--theme-awning:${colorHex(awning)};--theme-stripe:${colorHex(awningStripe)}`;
    const status = selected
      ? 'In use'
      : locked
        ? `Locked · ${state.career.contractsCompleted}/${theme.contracts} contracts`
        : 'Unlocked';
    return `<button type="button" id="theme-${theme.id}" class="secondary-button theme-option" data-style="${theme.id}" aria-pressed="${selected}" style="${palette}" ${locked ? 'disabled' : ''}>
      <span class="theme-swatch" aria-hidden="true"></span>
      <span class="theme-option-copy"><strong>${theme.name}</strong><small>${status}</small></span>
      ${selected ? icon('check', 18) : locked ? icon('lock', 16) : ''}
    </button>`;
  }).join('');
  return `${picker}<section class="chapter-card"><span class="eyebrow">CHAPTER ${chapter + 1} OF 5</span><h3>${CHAPTERS[chapter].name}</h3><p>${CHAPTERS[chapter].goal}</p><strong>${goal.title}</strong><p>${goal.detail}</p><details><summary>Your business journey</summary><ol>${CHAPTERS.map((c, i) => `<li ${i === chapter ? 'aria-current="step"' : ''}>${c.name}${i < chapter ? ' · reached' : ''}</li>`).join('')}</ol></details></section>
    <h3>Business milestones</h3>${cards.slice(0, 3).join('')}${cards.length > 3 ? `<details class="future-upgrades"><summary${laterRewardDot}>Later milestones (${cards.length - 3})</summary>${cards.slice(3).join('')}</details>` : ''}
    <section class="contract-panel"><h3>Choose your next contract</h3><p>Optional, no expiry and no daily streak. Only sales made after accepting count. Rewards are claimed here.</p>${contract ? `<strong>${contract.kind === 'drive' ? `${Math.min(contract.targetOrders, state.driveThroughServed - contract.ordersAtStart)}/${contract.targetOrders} drive-through orders` : requirements}</strong><progress max="1" value="${contractCompletion}" aria-label="Contract progress"></progress><p>Reward: $${contract.rewardMoney} + ${contract.rewardXp} XP</p><div class="dialog-actions"><button class="primary-button${showRewardDots && contractCompletion >= 1 ? ' reward-pending' : ''}" id="claim-contract" ${contractCompletion >= 1 ? '' : 'disabled'}>Claim contract</button><button class="secondary-button" id="cancel-contract">Abandon contract</button></div>` : `<div class="contract-options"><button class="secondary-button" data-contract="produce" ${state.totalServed < 10 ? 'disabled' : ''}>Fresh produce<br><small>Sell 24 of one crop</small></button><button class="secondary-button" data-contract="variety" ${state.totalServed < 10 ? 'disabled' : ''}>Mixed shopping<br><small>Sell 10 each of up to 3 products</small></button><button class="secondary-button" data-contract="drive" ${state.totalServed < 10 || !state.upgrades.driveThrough ? 'disabled' : ''}>Delivery round<br><small>Complete 8 drive-through orders</small></button></div>${state.totalServed < 10 ? '<small>Contracts open after 10 paid orders.</small>' : ''}`}</section>
    <section class="regulars-panel"><h3>Your regulars</h3><p>A familiar face arrives every eight shoppers after your first 10 sales. Serve their favorite product; every fifth successful visit earns 25 XP.</p>${REGULARS.map((r) => `<article class="regular-card"><span class="regular-avatar" style="background:#${r.color.toString(16)}">${r.name[0]}</span><div><strong>${r.name}</strong><p>${r.story}</p><small>${state.career.regularVisits[r.id] ?? 0} happy visits${state.unlockedProducts.includes(r.product) ? '' : ' · unlock their favorite product to meet them'}</small></div></article>`).join('')}</section>
    <section class="style-panel" aria-labelledby="shop-themes-heading"><h3 id="shop-themes-heading">Make it yours</h3><div class="theme-options">${themeOptions}</div></section>
    <section class="shop-report"><h3>Business report</h3><p>${state.totalServed} paid orders · ${state.totalWalkouts} walkouts · $${state.totalEarned.toLocaleString()} lifetime earnings</p><details><summary>Product sales since this update</summary><div class="sales-grid">${PRODUCTS.filter(
      (p) => state.unlockedProducts.includes(p.id),
    )
      .map((p) => `<span>${p.plural}<b>${state.career.sold[p.id]}</b></span>`)
      .join(
        '',
      )}</div></details><small>This report stays on your device. No analytics are uploaded.</small></section>`;
}

function staffTaskStatus(state: GameState, worker: WorkerData): string {
  if (state.security.guardId === worker.id) return 'Guarding a caught thief';

  const product = worker.product ? productById(worker.product) : undefined;
  if (worker.task === 'buy-fry') return 'Buying fish fry';
  if (product) {
    switch (worker.task) {
      case 'harvest':
        if (product.id === 'fish') return worker.path.length ? 'Going to the pond' : 'Netting fish';
        return `Harvesting · ${product.plural}`;
      case 'stock':
        return product.id === 'fish'
          ? 'Restocking the live fish tank'
          : `Restocking · ${product.plural}`;
      case 'supply':
        return `Loading a machine · ${product.plural}`;
      case 'collect':
        return `Collecting finished goods · ${product.plural}`;
    }
  }

  if (worker.priority === 'fish' || worker.priority === 'fish-fry') {
    const room = state.shelfCapacities.fish - state.shelves.fish;
    if (room <= 0) return 'Live fish tank is full';
    if (state.fishery.remainingMs > 0) return 'Waiting for fish to grow';
    if (!state.farms.fish.ready) {
      if (worker.priority === 'fish') return 'Waiting for fish fry';
      if (room < FISH_BATCH_SIZE) return `Waiting for room for ${FISH_BATCH_SIZE} fish`;
      if (state.money < FISH_FRY_COST) return `Need $${FISH_FRY_COST} to buy fish fry`;
    }
  }
  return 'Waiting for work';
}

export function refreshStaffPanel(root: ParentNode, state: GameState): void {
  for (const worker of state.workers) {
    const status = root.querySelector(`#helper-${worker.id}-task`);
    if (!status) continue;
    const message = t(staffTaskStatus(state, worker));
    if (status.textContent !== message) status.textContent = message;
  }
  const cashierReport = root.querySelector('#cashier-orders-away');
  if (cashierReport) {
    const message = t(`Orders served while you were away: ${state.career.cashierAwaySales}`);
    if (cashierReport.textContent !== message) cashierReport.textContent = message;
  }
}

export function staffPanel(state: GameState): string {
  if (!state.workers.length) return '';
  const tasks = [
    {
      id: 'balanced',
      name: 'Balanced',
      image: icon('worker'),
      detail: 'Help wherever work is needed.',
    },
    {
      id: 'shelves',
      name: 'Restock shelves',
      image: icon('shelf'),
      detail: 'Prioritize products that shoppers are waiting for.',
    },
    {
      id: 'machines',
      name: 'Machines',
      image: icon('machine'),
      detail: 'Prioritize loading machines and collecting finished goods.',
    },
  ];
  const products = PRODUCTS.filter(
    (product) => product.id !== 'grilledCorn' && state.unlockedProducts.includes(product.id),
  ).flatMap((product) => {
    const image = productIcon(product.id);
    if (product.id === 'fish')
      return [
        {
          id: product.id,
          name: product.plural,
          image,
          detail: 'Net mature perch from the pond and stock the live fish tank. You buy the fry.',
        },
        {
          id: 'fish-fry',
          name: `Raise perch · $${FISH_FRY_COST}/batch`,
          image,
          detail: `Buy fry only when the pond is empty and the live fish tank needs at least ${FISH_BATCH_SIZE} fish. Grow for ${FISH_GROW_MS / 1000}s, then net and stock the fish.`,
        },
      ];
    return [
      {
        id: product.id,
        name: product.plural,
        image,
        detail: `Keep the ${product.plural.toLowerCase()} shelf supplied.`,
      },
    ];
  });
  return `<section class="staff-priorities" aria-labelledby="staff-priorities-heading">
    <div class="staff-priorities-heading"><h3 id="staff-priorities-heading">Staff assignments</h3><button class="secondary-button" type="button" id="staff-upgrades-link">Hire and upgrade</button></div>
    ${state.workers
      .map((worker) => {
        const selected = worker.priority ?? 'balanced';
        const choice = (option: (typeof tasks)[number]) =>
          `<label class="staff-focus-option"><input type="radio" id="helper-${worker.id}-priority-${option.id}" name="helper-${worker.id}-priority" value="${option.id}" data-worker-priority="${worker.id}" data-focus-name="${option.name}" data-focus-description="${option.detail}" aria-label="${option.name}" aria-describedby="helper-${worker.id}-focus-note" ${selected === option.id ? 'checked' : ''}><span class="staff-focus-tile">${option.image}<span>${option.name}</span><span class="staff-focus-check">${icon('check', 14)}</span></span></label>`;
        const focus = [...tasks, ...products].find((option) => option.id === selected) ?? tasks[0];
        return `<details class="staff-focus-details" id="helper-${worker.id}-assignment">
          <summary id="helper-${worker.id}-summary">
            ${icon('worker', 18)}
            <span class="staff-helper-summary"><strong>Helper ${worker.id}</strong><small id="helper-${worker.id}-focus">${focus.name}</small></span>
            <small class="staff-helper-task" id="helper-${worker.id}-task">${staffTaskStatus(state, worker)}</small>
            ${icon('chevron', 16)}
          </summary>
          <fieldset class="staff-focus-card"><legend>Helper ${worker.id} focus</legend><div class="staff-focus-tasks">${tasks.map(choice).join('')}</div><p class="staff-focus-divider">Or focus on a product</p><div class="staff-focus-products">${products.map(choice).join('')}</div><p class="staff-focus-note" id="helper-${worker.id}-focus-note">${focus.detail}</p></fieldset>
        </details>`;
      })
      .join('')}
  </section>`;
}

export function cashierReport(state: GameState): string {
  return state.cashier
    ? `<section class="business-insight"><strong>Cashier report</strong><p id="cashier-orders-away">Orders served while you were away: ${state.career.cashierAwaySales}</p></section>`
    : '';
}

export function productionPanel(state: GameState): string {
  const machines = MACHINES.filter((m) => state.upgrades[m.upgrade]);
  if (!machines.length) return '';
  const policies = [
    { id: 'balanced', label: 'Balanced rounds', icon: 'worker' },
    { id: 'shelf-first', label: 'Fill fresh shelf, then process', icon: 'shelf' },
    { id: 'processing-first', label: 'Prioritize finished products', icon: 'machine' },
    { id: 'paused', label: 'Pause new batches', icon: 'pause' },
  ];
  return `<section class="production-plans"><h3>Fresh shelves or finished goods?</h3><p>These are helper priorities. You can still carry ingredients manually. Paused machines finish their current batch.</p>${machines
    .map((m) => {
      const level = state.upgrades[m.upgrade];
      const target = state.career.stockTargets[m.input];
      const capacity = state.shelfCapacities[m.input];
      const input = PRODUCTS.find((p) => p.id === m.input)!;
      const output = PRODUCTS.find((p) => p.id === m.output)!;
      const choice = (
        kind: 'policy' | 'batch',
        id: string,
        label: string,
        image: string,
        selected: boolean,
      ) =>
        `<label class="staff-focus-option production-choice"><input type="radio" id="machine-${m.id}-${kind}-${id}" name="machine-${m.id}-${kind}" value="${id}" ${kind === 'policy' ? 'data-machine-policy' : 'data-batch-mode'}="${m.id}" ${selected ? 'checked' : ''}><span class="staff-focus-tile">${icon(image, 20)}<span>${label}</span><span class="staff-focus-check" aria-hidden="true">${icon('check', 14)}</span></span></label>`;
      return `<article class="production-plan" aria-labelledby="machine-${m.id}-heading">
        <div class="production-plan-heading"><div><h4 id="machine-${m.id}-heading">${m.name}</h4><div class="production-recipe"><span>${productIcon(m.input)}<span>${input.plural}</span></span><span class="production-recipe-arrow">${icon('arrow', 16)}</span><span>${productIcon(m.output)}<span>${output.plural}</span></span></div></div><span class="production-level">Level ${level}</span></div>
        <fieldset class="production-choices" aria-label="${m.name} helper allocation"><legend>Helper allocation</legend><div class="production-choice-grid">${policies.map((p) => choice('policy', p.id, p.label, p.icon, state.career.machinePolicies[m.id] === p.id)).join('')}</div></fieldset>
        <div class="production-stock"><div><label for="machine-${m.id}-stock">Fresh shelf target</label><small id="machine-${m.id}-stock-limit">Maximum: ${capacity} items</small></div><span class="stock-stepper" role="group" aria-label="${m.name} fresh shelf target"><button type="button" id="machine-${m.id}-stock-less" data-stock-adjust="-1" aria-controls="machine-${m.id}-stock" aria-label="Decrease shelf target" ${target <= 0 ? 'disabled' : ''}>−</button><input id="machine-${m.id}-stock" type="number" inputmode="numeric" min="0" max="${capacity}" step="1" value="${target}" data-stock-target="${m.input}" aria-label="${m.name} fresh shelf target" aria-describedby="machine-${m.id}-stock-limit"><button type="button" id="machine-${m.id}-stock-more" data-stock-adjust="1" aria-controls="machine-${m.id}-stock" aria-label="Increase shelf target" ${target >= capacity ? 'disabled' : ''}>+</button></span></div>
        <fieldset class="production-choices" aria-label="${m.name} batch strategy"><legend>Batch strategy</legend><div class="production-choice-grid">${choice('batch', 'quick', 'Quick: start with available ingredients', 'play', state.career.batchModes[m.id] === 'quick')}${choice('batch', 'full', `Efficient: wait for a full ${level * 2}-item batch`, 'basket', state.career.batchModes[m.id] === 'full')}</div></fieldset>
      </article>`;
    })
    .join('')}</section>`;
}
