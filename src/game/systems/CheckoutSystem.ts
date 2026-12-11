import { GAME_CONFIG } from '../data/gameConfig';
import {
  EXTRA_CHECKOUTS,
  PRIMARY_CHECKOUT,
  extraCheckoutFor,
  type CheckoutLane,
} from '../data/checkouts';
import { breakfastComboPremium } from '../data/comboDisplay';
import { HOT_FOOD_DISHES } from '../data/hotFood';
import { PRODUCTS, emptyItems } from '../data/products';
import type { CustomerData, GameEvent, GameState } from '../types';
import {
  atExtraCheckout,
  distance,
  orderedQueue,
  routeToExtraCheckout,
  withinCheckoutReach,
} from './CustomerSystem';
import { EconomySystem } from './EconomySystem';
import { checkoutDuration } from '../data/upgrades';
import { awardSaleXp } from './ProgressionSystem';
import { itemCount } from './InventorySystem';
import { exitRoute } from './Navigation';

export class CheckoutSystem {
  constructor(
    private readonly state: GameState,
    private readonly economy: EconomySystem,
    private readonly emit: (event: GameEvent) => void = () => {},
  ) {}

  update(deltaMs: number): void {
    this.serve(orderedQueue(this.state)[0], deltaMs, PRIMARY_CHECKOUT);
    const primaryCanWork =
      this.state.cashier ||
      distance(this.state.player, GAME_CONFIG.cashierSpot) <= GAME_CONFIG.interactionRadius;
    for (const lane of EXTRA_CHECKOUTS) {
      if (!this.state.upgrades[lane.upgrade]) continue;
      const customer = this.state.customers.find((entry) => extraCheckoutFor(entry.state) === lane);
      this.serve(customer, deltaMs, lane);
      if (customer) continue;
      const candidate = orderedQueue(this.state)[primaryCanWork ? 1 : 0];
      if (!candidate || candidate.state === 'PAYING') continue;
      const route = routeToExtraCheckout(this.state, candidate, lane);
      if (!route.length) continue;
      candidate.state = lane.moving;
      candidate.path = route;
    }
  }

  private serve(customer: CustomerData | undefined, deltaMs: number, lane: CheckoutLane): void {
    const { id, position, cashier, progress, queueing, paying } = lane;
    const staffed = lane.id !== 'store' || this.state.cashier;
    const ready =
      customer &&
      (customer.state === queueing || customer.state === paying) &&
      (lane.id === 'store'
        ? withinCheckoutReach(this.state, customer)
        : atExtraCheckout(customer, lane));
    if (
      !ready ||
      (!staffed && distance(this.state.player, cashier) > GAME_CONFIG.interactionRadius)
    ) {
      this.state[progress] = 0;
      if (customer?.state === paying) customer.state = queueing;
      return;
    }
    const dish = customer.hotFoodAddOn?.phase === 'collected' ? customer.hotFoodAddOn.dish : null;
    const dishPrice = dish ? HOT_FOOD_DISHES[dish].price : 0;
    const items = itemCount(customer.basket) + Number(Boolean(dish));
    const combo =
      this.state.comboDisplay.purchased &&
      customer.breakfastCombo &&
      customer.basket.egg > 0 &&
      customer.basket.bread > 0 &&
      (customer.breakfastAddOn === 'collected'
        ? items > 2
        : !customer.breakfastAddOn && items === 2);
    const amount =
      PRODUCTS.reduce(
        (sum, product) => sum + customer.basket[product.id] * product.sellingPrice,
        0,
      ) +
      (combo ? breakfastComboPremium() : 0) +
      dishPrice;
    if (!this.economy.canDeposit(id, amount)) {
      this.state[progress] = 0;
      customer.state = queueing;
      return;
    }
    customer.state = paying;
    this.state[progress] += deltaMs;
    if (this.state[progress] < checkoutDuration(this.state)) return;
    if (!this.economy.deposit(id, amount)) return;
    this.state.totalServed += 1;
    if (combo) this.state.comboDisplay.sold += 1;
    if (dish) {
      this.state.hotFood.sold[dish] += 1;
      this.state.hotFood.revenue += dishPrice;
      if (dish === 'grilledCorn') this.state.career.sold.grilledCorn += 1;
    }
    if (staffed && distance(this.state.player, cashier) > GAME_CONFIG.interactionRadius) {
      this.state.career.cashierAwaySales++;
      if (this.state.career.cashierAwaySales >= 2) this.state.career.cashierStockLesson = false;
      if (this.state.career.cashierAwaySales === 2)
        this.emit({
          type: 'notice',
          text: 'Your cashier served two customers while you were away. Collect the cash at checkout.',
          ...this.state.player,
        });
    }
    const earnedXp = awardSaleXp(this.state, items, this.emit, customer.basket, customer.regularId);
    this.state.tutorialStep = Math.max(this.state.tutorialStep, 5);
    this.state[progress] = 0;
    customer.state = 'LEAVING';
    customer.waitTime = 0;
    customer.basket = emptyItems();
    delete customer.breakfastCombo;
    delete customer.breakfastAddOn;
    delete customer.hotFoodAddOn;
    customer.path = exitRoute(this.state, customer);
    this.emit({ type: 'checkout', text: `$${amount} stacked · +${earnedXp} XP`, ...position });
    this.emit({ type: 'checkout', text: 'Thank you!', x: customer.x, y: customer.y });
  }
}
