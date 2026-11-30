import { t } from '../i18n';
import { BUSINESS_MILESTONES, pinnedGoalView, SHOP_STYLES } from '../game/data/career';
import { PRODUCTS } from '../game/data/products';
import { playerLevel, UPGRADES, upgradeAvailable } from '../game/data/upgrades';
import { contractProgress } from '../game/systems/CareerSystem';
import type { GameState } from '../game/types';

type Tip = {
  title: string;
  detail: string;
  relevant?: (state: GameState) => boolean;
};

const durationMs = 20_000;
const rewardLocation = '到「经营 → 目标」领取奖励。';
const upgradeTabs = { farms: '农场', machines: '加工', staff: '员工', store: '店铺' };
const availableUpgrades = (state: GameState) =>
  UPGRADES.filter(
    (upgrade) =>
      state.upgrades[upgrade.id] < upgrade.maxLevel && upgradeAvailable(state, upgrade.id),
  );

export class XhsGuidance {
  private previous?: {
    tutorial: number;
    unlockKey: string;
    upgrades: ReturnType<typeof availableUpgrades>;
    products: GameState['unlockedProducts'];
    driveThrough: boolean;
    cashier: boolean;
    totalServed: number;
    styles: number;
    readyGoals: string[];
    readyContract: GameState['career']['contract'];
    pinned: GameState['career']['pinnedGoal'];
  };
  private tip?: Tip;
  private expiresAt?: number;

  update(state: GameState, now: number, onShopFloor: boolean): Tip | undefined {
    const before = this.previous;
    const unlockKey = [
      playerLevel(state.xp),
      state.totalServed,
      ...Object.values(state.upgrades),
    ].join(',');
    const readyGoals = BUSINESS_MILESTONES.filter(
      (goal) => !state.career.claimed.includes(goal.id) && goal.progress(state) >= 1,
    );
    const current = {
      tutorial: state.tutorialStep,
      unlockKey,
      upgrades: before?.unlockKey === unlockKey ? before.upgrades : availableUpgrades(state),
      products: state.unlockedProducts,
      driveThrough: state.upgrades.driveThrough > 0,
      cashier: state.upgrades.cashier > 0,
      totalServed: state.totalServed,
      styles: state.career.contractsCompleted,
      readyGoals: readyGoals.map(({ id }) => id),
      readyContract: contractProgress(state) >= 1 ? state.career.contract : null,
      pinned: state.career.pinnedGoal,
    };
    this.previous = current;
    if (state.tutorialStep < 6) return;

    if (before) {
      const product = PRODUCTS.find(
        ({ id }) => current.products.includes(id) && !before.products.includes(id),
      );
      const upgrade = current.upgrades.find((entry) => !before.upgrades.includes(entry));
      const goal = readyGoals.find(({ id }) => !before.readyGoals.includes(id));
      const contract = current.readyContract;
      let next: Tip | undefined;
      if (current.driveThrough && !before.driveThrough) {
        next = { title: '免下车窗口已开通', detail: '到窗口按订单送货，再留下给顾客结账。' };
      } else if (product) {
        next = {
          title: `解锁新商品：${t(product.name)}`,
          detail:
            product.kind === 'farm'
              ? '去农场采收，收好后送上货架。'
              : '到加工区投料，取走成品后送上货架。',
        };
      } else if (current.cashier && !before.cashier) {
        next = { title: '收银员上岗了', detail: '现在可以专心补货，记得回收银台取钱。' };
      } else if (before.tutorial < 6) {
        next = {
          title: '新手教学完成',
          detail: '可以继续采收、补货，也可以去「经营」看看店铺升级。',
        };
      } else if (current.totalServed >= 10 && before.totalServed < 10) {
        next = { title: '经营委托已解锁', detail: '到「经营 → 目标」接取委托。' };
      } else if (
        SHOP_STYLES.some(
          ({ contracts }) => before.styles < contracts && contracts <= current.styles,
        )
      ) {
        next = { title: '解锁了新店招', detail: '到「经营 → 目标」更换店招。' };
      } else if (upgrade) {
        next = {
          title: `解锁升级：${t(upgrade.name)}`,
          detail:
            upgrade.id === 'sprint'
              ? '打开「设置 → 移动与操作」提升冲刺耐力。'
              : `在「经营 → ${upgradeTabs[upgrade.category]}」查看。`,
        };
      } else if (goal) {
        next = {
          title: `${t(goal.title)}已完成`,
          detail: rewardLocation,
          relevant: (shop) => !shop.career.claimed.includes(goal.id),
        };
      } else if (contract && contract !== before.readyContract) {
        next = {
          title: '委托已完成',
          detail: rewardLocation,
          relevant: (shop) => shop.career.contract === contract,
        };
      } else if (current.pinned && current.pinned !== before.pinned) {
        const pin = pinnedGoalView(state);
        if (pin) next = { title: t(pin.title), detail: t(pin.detail) };
      }
      if (next) {
        this.tip = next;
        this.expiresAt = undefined;
      }
    }
    if (!this.tip || !onShopFloor) return;
    this.expiresAt ??= now + durationMs;
    if (now >= this.expiresAt || this.tip.relevant?.(state) === false) this.tip = undefined;
    return this.tip;
  }
}
