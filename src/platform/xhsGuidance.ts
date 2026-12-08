import { t } from '../i18n';
import { avaHandoffUnlocked, avaRecoverableCount } from '../game/data/avaOrders';
import { comboDisplayUnlocked } from '../game/data/comboDisplay';
import { fisheryUnlocked } from '../game/data/fishery';
import { BUSINESS_MILESTONES, pinnedGoalView, SHOP_STYLES } from '../game/data/career';
import { PRODUCTS } from '../game/data/products';
import { playerLevel, UPGRADES, upgradeAvailable, upgradeCost } from '../game/data/upgrades';
import { contractProgress } from '../game/systems/CareerSystem';
import type { AvaOrderId, GameState } from '../game/types';

type Tip = {
  title: string;
  detail: string;
  hold?: 'ava-expiry';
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
    cashierGoal: boolean;
    totalServed: number;
    styles: number;
    readyGoals: string[];
    readyContract: GameState['career']['contract'];
    pinned: GameState['career']['pinnedGoal'];
    avaOpen: boolean;
    avaActive: AvaOrderId | null;
    avaCompleted: number;
    avaExpired: boolean;
    fisheryOpen: boolean;
    fishReady: boolean;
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
      cashierGoal: state.upgrades.cashier === 0 && state.career.claimed.includes('ten-orders'),
      totalServed: state.totalServed,
      styles: state.career.contractsCompleted,
      readyGoals: readyGoals.map(({ id }) => id),
      readyContract: contractProgress(state) >= 1 ? state.career.contract : null,
      pinned: state.career.pinnedGoal,
      avaOpen: avaHandoffUnlocked(state),
      avaActive: state.career.avaOrders.active?.id ?? null,
      avaCompleted: state.career.avaOrders.completed.length,
      avaExpired: state.career.avaOrders.lastResult?.status === 'expired',
      fisheryOpen: fisheryUnlocked(state),
      fishReady: state.farms.fish.ready > 0,
    };
    this.previous = current;

    let orderTip: Tip | undefined;
    if (before && current.avaExpired && !before.avaExpired) {
      const result = state.career.avaOrders.lastResult;
      orderTip = {
        title: 'Ava could not wait and left',
        detail:
          avaRecoverableCount(state) > 0
            ? 'This delivery failed. Income $0. Reclaim delivered goods at the roadside table.'
            : 'This delivery failed. Income $0.',
        hold: 'ava-expiry',
        relevant: (shop) => shop.career.avaOrders.lastResult === result,
      };
    } else if (before && current.avaActive && current.avaActive !== before.avaActive) {
      orderTip = {
        title: 'New roadside order',
        detail: "Ava's timer has started. See the order in Manage → Goals.",
        relevant: (shop) => shop.career.avaOrders.active?.id === current.avaActive,
      };
    }
    if (orderTip) {
      this.tip = orderTip;
      this.expiresAt = undefined;
    }
    // Start the full expiry notice when the player returns from a menu.
    const holdingExpiry =
      this.tip?.hold === 'ava-expiry' &&
      this.tip.relevant?.(state) !== false &&
      (this.expiresAt === undefined || now < this.expiresAt);
    if (before && !orderTip && !holdingExpiry && state.tutorialStep >= 6) {
      const product = PRODUCTS.find(
        ({ id }) => current.products.includes(id) && !before.products.includes(id),
      );
      const upgrade = current.upgrades.find((entry) => !before.upgrades.includes(entry));
      const goal = readyGoals.find(({ id }) => !before.readyGoals.includes(id));
      const contract = current.readyContract;
      let next: Tip | undefined;
      if (current.avaCompleted > before.avaCompleted) {
        next =
          current.avaCompleted === 1
            ? {
                title: comboDisplayUnlocked(state)
                  ? 'Combo display unlocked'
                  : 'Wooden display unlocked',
                detail: comboDisplayUnlocked(state)
                  ? 'Buy it at the delivery table with your shop money.'
                  : 'Buy it in Manage → Goals with your shop money.',
              }
            : {
                title: 'Ava received the order',
                detail: 'Payment is already in your shop balance.',
              };
      } else if (current.fisheryOpen && !before.fisheryOpen) {
        next = {
          title: 'Seafood department opened',
          detail: 'In Farms, mark the fish pond or the live fish tank.',
        };
      } else if (current.fishReady && !before.fishReady) {
        next = {
          title: 'Perch are ready',
          detail: 'Stand by the fish pond to net them.',
          relevant: (shop) => shop.farms.fish.ready > 0,
        };
      } else if (current.avaOpen && !before.avaOpen) {
        next = {
          title: "Ava's orders are open",
          detail: 'Ava will post orders automatically at her delivery table.',
        };
      } else if (current.driveThrough && !before.driveThrough) {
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
      } else if (current.cashierGoal && !before.cashierGoal) {
        next = {
          title: '雇用第一位收银员',
          detail: `到「经营 → 员工」花 $${upgradeCost(state, 'cashier')} 雇用收银员，让他帮你结账。`,
          relevant: (shop) => shop.upgrades.cashier === 0,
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
