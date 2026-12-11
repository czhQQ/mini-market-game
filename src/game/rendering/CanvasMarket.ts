import { clampCameraZoom, marketPixelRatio } from '../data/cameraConfig';
import {
  AVA_DISPLAY,
  AVA_HANDOFF,
  AVA_HANDOFF_SPOT,
  avaHandoffUnlocked,
  avaOrderReady,
} from '../data/avaOrders';
import { CASH_POINTS, cashPointOpen } from '../data/cashPoints';
import { SHOP_STYLES } from '../data/career';
import { BREAKFAST_COMBO, breakfastComboStock } from '../data/comboDisplay';
import { availableCartCount } from '../data/carts';
import { FISH_BANK, FISH_BATCH_SIZE, FISH_POND, FISH_TANK, fisheryUnlocked } from '../data/fishery';
import { GAME_CONFIG as G } from '../data/gameConfig';
import { HOT_FOOD, HOT_FOOD_MENU } from '../data/hotFood';
import {
  HOT_FOOD_RETAIL_BOUNDS,
  HOT_FOOD_SHELVES,
  KITCHEN_LAYOUT,
  KITCHEN_STATIONS,
} from '../data/kitchenLayout';
import { MACHINES } from '../data/machines';
import { OFFICE, OFFICE_ROOMS, OFFICE_WALLS, OFFICE_FURNITURE } from '../data/office';
import { plotCount, plotPosition, productById, PRODUCTS, shelfBuilt } from '../data/products';
import { farmStandSpot, machineStandSpot, shelfStandSpot } from '../data/standSpots';
import { cartCapacity, checkoutDuration } from '../data/upgrades';
import {
  FISH_POND_HALF_DEPTH,
  FISH_POND_HALF_WIDTH,
  rectangle,
  storeWalls,
  type Rect,
} from '../data/worldLayout';
import type { GameState, HotFoodDish, ProductId, ShopStyle, Vec2 } from '../types';
import { t } from '../../i18n';
import { SHOP_THEME_PALETTES, SHOP_THEME_PLANTERS } from './shopThemes';
import { itemCount, uncommittedItems } from '../systems/InventorySystem';
import { cartRackCenter, cartRackLayout, cartRackOffset } from './world/CartParking';
import {
  cornFlipAmount,
  cornGlaze,
  honeyBrushTip,
  kitchenCookingProgress,
  ovenDoorOpen,
  ovenTrayOut,
} from './world/kitchenMotion';

const produce: Record<ProductId, string> = {
  tomato: '🍅',
  egg: '🥚',
  corn: '🌽',
  carrot: '🥕',
  coffee: '🫘',
  groundCoffee: '☕',
  tomatoPaste: '🥫',
  milk: '🥛',
  cheese: '🧀',
  grilledCorn: '🌽',
  strawberry: '🍓',
  jam: '🫙',
  wheat: '🌾',
  bread: '🍞',
  carrotJuice: '🧃',
  honey: '🍯',
  fish: '🐟',
};
const tint = (n: number) => '#' + n.toString(16).padStart(6, '0');
const hotFoodIcon: Record<HotFoodDish, string> = { grilledCorn: '🌽', tomatoCheeseToast: '🍞' };

/** A top-down view of the same simulation when the device cannot render the 3D scene. */
export class CanvasMarket {
  private readonly canvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  private width = 1;
  private height = 1;
  private focus: Vec2 = G.playerStart;
  private zoom = 1;
  private scale = 1;
  private previousDriveRunner: Vec2 | undefined;
  private driveRunnerFacing: Vec2 = { x: 1, y: 0 };
  private readonly chefMotion: Partial<Record<HotFoodDish, { position: Vec2; facing: Vec2 }>> = {};

  constructor(private readonly host: HTMLElement) {
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D unavailable');
    this.ctx = ctx;
    this.canvas.style.cssText = 'display:block;width:100%;height:100%';
    this.canvas.setAttribute('aria-label', '农场超市俯视地图');
    host.appendChild(this.canvas);
    this.resize();
  }

  resize(): void {
    this.width = Math.max(1, this.host.clientWidth);
    this.height = Math.max(1, this.host.clientHeight);
    const ratio = marketPixelRatio(this.width, this.height, window.devicePixelRatio);
    this.canvas.width = Math.round(this.width * ratio);
    this.canvas.height = Math.round(this.height * ratio);
    this.setZoom(this.zoom);
  }
  setZoom(value: number): void {
    this.zoom = clampCameraZoom(value);
    this.scale = Math.min(1.15, Math.max(0.48, this.height / 960)) * this.zoom;
  }
  screenPosition(x: number, y: number, elevation = 0) {
    const sx = (x - this.focus.x) * this.scale + this.width / 2;
    const sy = (y - this.focus.y - elevation * 68) * this.scale + this.height / 2;
    return { x: sx, y: sy, visible: sx >= 0 && sx <= this.width && sy >= 0 && sy <= this.height };
  }
  screenToWorldInput(input: Vec2): Vec2 {
    return input;
  }
  private floor(area: Rect, color: string): void {
    this.ctx.fillStyle = color;
    this.ctx.fillRect(area.left, area.top, area.right - area.left, area.bottom - area.top);
  }
  private circle(p: Vec2, radius: number, color: string): void {
    this.ctx.fillStyle = color;
    this.ctx.beginPath();
    this.ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
    this.ctx.fill();
  }
  private line(from: Vec2, to: Vec2, color: string, width: number): void {
    const c = this.ctx;
    c.beginPath();
    c.moveTo(from.x, from.y);
    c.lineTo(to.x, to.y);
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke();
  }
  private text(p: Vec2, label: string, size: number, ink: string): void {
    const c = this.ctx;
    c.font = 'bold ' + size + 'px system-ui, sans-serif';
    c.fillStyle = ink;
    c.fillText(label, p.x, p.y);
  }
  private station(p: Vec2, icon: string, label: string, color: string, edge = '#8b7156'): void {
    const c = this.ctx;
    c.fillStyle = edge;
    c.fillRect(p.x - 49, p.y - 20, 98, 50);
    c.fillStyle = color;
    c.fillRect(p.x - 49, p.y - 26, 98, 49);
    this.text({ x: p.x, y: p.y - 7 }, icon, 22, '#253f32');
    this.text({ x: p.x, y: p.y + 13 }, label, 14, '#243829');
  }
  private drawCartStation(state: GameState): void {
    const total = cartCapacity(state);
    const available = availableCartCount(state);
    const layout = cartRackLayout(total);
    const { x, y } = cartRackCenter(layout);
    const left = x - layout.width / 2;
    const top = y - layout.depth / 2;
    const c = this.ctx;
    c.fillStyle = '#a69372';
    c.fillRect(left, top + 4, layout.width, layout.depth);
    c.fillStyle = '#fff8e8';
    c.fillRect(left, top, layout.width, layout.depth);
    c.fillStyle = '#278267';
    c.fillRect(left, top, 4, layout.depth);
    c.fillRect(left + layout.width - 4, top, 4, layout.depth);
    const slots = Math.min(available, layout.slots);
    for (let index = 0; index < slots; index++) {
      const slot = cartRackOffset(layout, index);
      const sx = x + slot.x;
      const sy = y + slot.y;
      c.fillStyle = '#a47242';
      c.fillRect(sx - 7, sy - 9, 14, 2.5);
      c.fillStyle = '#185c4b';
      c.fillRect(sx - 7.5, sy - 6, 15, 15);
      c.fillStyle = '#78ad91';
      c.fillRect(sx - 5, sy - 3.5, 10, 10);
    }
    c.fillStyle = '#278267';
    c.fillRect(left, top - 18, layout.width, 20);
    c.fillStyle = available ? '#fff' : '#cc765e';
    c.fillRect(left + 5, top - 15, layout.width - 10, 14);
    this.text(
      { x, y: top - 8 },
      t(`CARTS ${available}/${total}`),
      13,
      available ? '#17694b' : '#fff',
    );
  }
  private spot(p: Vec2): void {
    this.circle(p, 13, '#bf9450');
    this.circle(p, 10, '#fff2c0');
  }
  private drawShopTheme(style: Exclude<ShopStyle, 'classic'>): void {
    const c = this.ctx;
    const palette = SHOP_THEME_PALETTES[style];
    const { left, right, top, bottom } = G.storeBounds;
    c.strokeStyle = tint(palette.grout);
    c.lineWidth = 1;
    c.beginPath();
    for (let x = left + 30; x < right; x += 55) {
      c.moveTo(x, top);
      c.lineTo(x, bottom);
    }
    for (let y = top + 20; y < bottom; y += 55) {
      c.moveTo(left, y);
      c.lineTo(right, y);
    }
    c.stroke();

    const { x, y } = G.entrance;
    c.fillStyle = tint(palette.trim);
    c.fillRect(x - 63, y - 100, 126, 66);
    c.fillStyle = tint(palette.checkout);
    c.fillRect(x - 59, y - 96, 118, 58);
    this.drawFlower({ x, y: y - 67 }, style, 1.35);

    c.fillStyle = tint(palette.trim);
    c.fillRect(x - 103, y - 14, 206, 37);
    for (let stripe = 0; stripe < 8; stripe++) {
      c.fillStyle = tint(stripe % 2 ? palette.awningStripe : palette.awning);
      c.fillRect(x - 100 + stripe * 25, y - 11, 25, 25);
    }
    c.fillStyle = tint(palette.trim);
    c.fillRect(x - 96, y + 15, 192, 28);
    const shopName = SHOP_STYLES.find((entry) => entry.id === style)!.name;
    this.text({ x, y: y + 29 }, t(shopName), 16, '#fff9ed');

    for (const plant of SHOP_THEME_PLANTERS) {
      this.circle(plant, 23, tint(palette.planter));
      this.circle(plant, 19, '#684d3a');
      this.drawFlower(plant, style);
    }
  }
  private drawFlower(p: Vec2, style: Exclude<ShopStyle, 'classic'>, scale = 1): void {
    const c = this.ctx;
    const palette = SHOP_THEME_PALETTES[style];
    c.save();
    c.translate(p.x, p.y);
    c.scale(scale, scale);
    const flower = tint(palette.flower);
    const shade = tint(palette.flowerShade);
    const leaf = tint(palette.foliage);
    if (style === 'sunflower') {
      this.circle({ x: -9, y: 9 }, 6, leaf);
      this.circle({ x: 9, y: 9 }, 6, leaf);
      for (let i = 0; i < 8; i++) {
        const angle = (i * Math.PI) / 4;
        this.circle({ x: Math.cos(angle) * 10, y: Math.sin(angle) * 10 }, 5, flower);
      }
      this.circle({ x: 0, y: 0 }, 7, shade);
    } else {
      c.strokeStyle = leaf;
      c.lineWidth = 2;
      c.beginPath();
      for (const tip of [
        { x: -9, y: -8 },
        { x: 0, y: -13 },
        { x: 9, y: -8 },
      ]) {
        c.moveTo(0, 13);
        c.lineTo(tip.x, tip.y);
      }
      c.stroke();
      for (const x of [-9, 0, 9]) {
        const y = x === 0 ? -13 : -8;
        this.circle({ x, y: y + 5 }, 4, shade);
        this.circle({ x, y }, 4, flower);
      }
    }
    c.restore();
  }
  private drawAvaFurniture(state: GameState): void {
    const c = this.ctx;
    if (avaHandoffUnlocked(state)) {
      const { x, y } = AVA_HANDOFF;
      this.floor(rectangle(AVA_HANDOFF, 108, 63), '#939c92');
      c.fillStyle = '#d9c7a4';
      c.fillRect(x - 102, y - 50, 166, 100);
      c.fillStyle = '#f4ebd2';
      c.fillRect(x - 108, y - 63, 14, 126);
      for (const edge of [-55, 55]) c.fillRect(x - 107, y + edge - 5, 178, 10);
      c.fillStyle = '#ffdf7a';
      for (const edge of [-41, 41]) c.fillRect(x + 62, y + edge, 37, 4);
      this.spot(AVA_HANDOFF_SPOT);
      c.fillStyle = '#875437';
      c.fillRect(x - 60, y - 26, 120, 57);
      c.fillStyle = '#e5b77d';
      c.fillRect(x - 60, y - 31, 120, 50);
      for (const offset of [-29, 10]) {
        c.fillStyle = '#b77a4e';
        c.fillRect(x + offset - 14, y - 19, 28, 25);
        c.fillStyle = '#fff8e8';
        c.fillRect(x + offset - 3, y - 19, 6, 25);
      }
      c.fillStyle = avaOrderReady(state)
        ? '#28694b'
        : state.career.avaOrders.active
          ? '#8c592b'
          : '#3c725d';
      c.fillRect(x - 56, y + 10, 112, 22);
      this.text({ x, y: y + 21 }, t('Ava delivery table'), 15, '#fff8e8');
    }
    if (state.career.avaOrders.displayPurchased) {
      const { x, y } = AVA_DISPLAY;
      c.fillStyle = '#875437';
      c.fillRect(x - 64, y - 38, 128, 76);
      c.fillStyle = '#e5b77d';
      c.fillRect(x - 55, y - 30, 110, 49);
      for (const offset of [-38, -17, 4]) {
        this.circle({ x: x + offset, y: y - 7 }, 9, '#b45137');
        this.circle({ x: x + offset, y: y - 8 }, 5, '#587262');
      }
      for (const offset of [26, 40]) this.circle({ x: x + offset, y: y - 7 }, 8, '#d8613e');
      this.text({ x, y: y + 26 }, t('Wooden display'), 15, '#fff8e8');
    }
  }
  private drawComboDisplay(state: GameState): void {
    if (!state.comboDisplay.purchased) return;
    const c = this.ctx;
    const { x, y } = BREAKFAST_COMBO.position;
    const count = breakfastComboStock(state);
    c.fillStyle = '#935536';
    c.fillRect(x - 64, y - 38, 128, 76);
    c.fillStyle = '#ffe9bd';
    c.fillRect(x - 58, y - 30, 116, 50);
    for (const offset of [-36, 0, 36].slice(0, count)) {
      c.fillStyle = '#6f8c5b';
      c.fillRect(x + offset - 15, y - 23, 30, 39);
      c.fillStyle = '#bc6f38';
      c.fillRect(x + offset - 10, y - 18, 20, 14);
      this.circle({ x: x + offset, y: y + 6 }, 6, '#fff8e8');
    }
    this.text({ x, y: y - 49 }, t('Combo display'), 17, '#86502b');
    this.text({ x, y: y + 29 }, `×${count} · $${BREAKFAST_COMBO.price}`, 15, '#fff8e8');
  }
  private drawHotFood(state: GameState, time: number): void {
    if (!state.hotFood.purchased) return;
    this.floor(HOT_FOOD_RETAIL_BOUNDS, '#ead29f');
    const retail = HOT_FOOD_RETAIL_BOUNDS;
    this.text(
      { x: (retail.left + retail.right) / 2, y: retail.bottom + 23 },
      t('Hot food'),
      16,
      '#734a36',
    );
    this.text(HOT_FOOD.playerSpot, t('Open kitchen'), 17, '#526758');
    for (const dish of HOT_FOOD_MENU) {
      const shelf = HOT_FOOD_SHELVES[dish];
      const { x, y } = shelf.position;
      const count = state.hotFood.stock[dish];
      const corn = dish === 'grilledCorn';
      this.floor(
        rectangle(shelf.position, shelf.halfWidth, shelf.halfDepth),
        corn ? '#567653' : '#a96651',
      );
      this.floor(rectangle(shelf.position, shelf.halfWidth - 5, 11), '#f6dfac');
      for (let index = 0; index < count; index++)
        this.text(
          { x: x - 33 + (index % 4) * 22, y: y + (index < 4 ? -6 : 5) },
          hotFoodIcon[dish],
          13,
          '#713c26',
        );
      this.text({ x, y: y - 33 }, t(shelf.label), 14, corn ? '#375833' : '#724941');
      this.text({ x, y: y + 16 }, `${count}/${HOT_FOOD.capacity}`, 12, '#fff8e8');
      this.spot(shelf.stockSpot);
    }
    for (const dish of HOT_FOOD_MENU) {
      const { label, center, playerSpot } = KITCHEN_STATIONS[dish];
      const cornTable = dish === 'grilledCorn';
      const staff = state.hotFood.chefs[dish];
      const staffProgress = kitchenCookingProgress(state, dish, 'chef');
      const progress = staffProgress ?? kitchenCookingProgress(state, dish, 'player');
      this.floor(
        rectangle(center, KITCHEN_LAYOUT.prepHalfWidth, KITCHEN_LAYOUT.prepHalfDepth),
        '#a76f4d',
      );
      this.floor(rectangle(center, 53, 23), '#e6bc8e');
      if (cornTable) {
        this.drawKitchenCornRack(center, progress, time);
        this.circle({ x: center.x + 33, y: center.y + 8 }, 14, '#688756');
        this.text({ x: center.x + 33, y: center.y + 8 }, '🌽', 16, '#5b3c2b');
        this.text({ x: center.x + 34, y: center.y - 16 }, '🍯', 17, '#a46b21');
        const brush = progress === null ? null : honeyBrushTip(progress);
        if (brush) {
          const tip = { x: center.x + brush[0] * 100, y: center.y + brush[2] * 100 };
          const hand =
            staffProgress === null
              ? { x: tip.x - 8, y: tip.y - 17 }
              : {
                  x: staff.position.x - 9 + brush[0] * 37,
                  y: staff.position.y + 20 + (brush[1] - 0.68) * 35,
                };
          this.line(hand, tip, '#995b2f', 4);
          this.circle(tip, 4.1, '#f4b536');
          if (staffProgress !== null) this.circle(hand, 4, '#e4b38b');
        } else if (staffProgress !== null && staffProgress > 0.405 && staffProgress < 0.7) {
          const turn = cornFlipAmount(staffProgress);
          const hand = {
            x: staff.position.x - 11,
            y: staff.position.y + 17 + 11 * Math.sin(turn * Math.PI),
          };
          this.line(hand, { x: center.x - 14, y: center.y - 11 }, '#aeb8ad', 4);
          this.circle(hand, 4, '#e4b38b');
        }
      } else {
        this.drawKitchenToastOven(center, progress);
        this.text({ x: center.x + 32, y: center.y + 13 }, '🧀', 16, '#5b3c2b');
        if (staffProgress !== null && ovenDoorOpen(staffProgress) > 0.12) {
          const out = ovenTrayOut(staffProgress);
          for (const dx of [-6, 6])
            this.circle({ x: center.x - 8 + out * 25 + dx, y: center.y - 19 }, 3.5, '#e4b38b');
        }
      }
      const ready = state.hotFood.ready[dish] + (cornTable ? state.hotFood.reserveCorn : 0);
      if (ready) {
        const portions = { x: center.x + 32, y: center.y + 6 };
        this.floor(rectangle(portions, 21, 13), '#d2a76e');
        this.text(portions, `${hotFoodIcon[dish]} ×${ready}`, 13, '#593f32');
      }
      this.text({ x: center.x, y: center.y + 34 }, t(label), 14, cornTable ? '#375833' : '#724941');
      this.spot(playerSpot);
    }
    for (const dish of HOT_FOOD_MENU) {
      const { hired, position, ingredients, portions } = state.hotFood.chefs[dish];
      if (!hired) continue;
      const previous = this.chefMotion[dish];
      const dx = position.x - (previous?.position.x ?? position.x);
      const dy = position.y - (previous?.position.y ?? position.y);
      const distance = Math.hypot(dx, dy);
      const moving = distance > 0.05;
      const facing = moving
        ? { x: dx / distance, y: dy / distance }
        : (previous?.facing ?? { x: 0, y: 1 });
      this.chefMotion[dish] = { position: { ...position }, facing };
      this.person(position, dish === 'grilledCorn' ? '#6e925c' : '#ad7265', '', {
        stride: moving ? Math.sin(time / 95) * 4 : 0,
        facing,
      });
      for (const dx of [-5, 0, 5])
        this.circle({ x: position.x + dx, y: position.y - 21 }, 4, '#fff9e8');
      const ingredient = PRODUCTS.find(({ id }) => ingredients[id] > 0);
      if (portions || ingredient) {
        this.drawFoodTray(
          { x: position.x + facing.x * 15, y: position.y + facing.y * 10 },
          portions || !ingredient ? hotFoodIcon[dish] : produce[ingredient.id],
          portions || itemCount(ingredients),
        );
      }
    }
  }
  private drawFoodTray(position: Vec2, item: string, count: number): void {
    this.floor(rectangle(position, 17, 8), '#a97250');
    this.floor(rectangle(position, 15, 6), '#fae0a8');
    this.text(position, `${item}×${count}`, 12, '#513f31');
  }
  private drawKitchenCornRack(center: Vec2, progress: number | null, time: number): void {
    const c = this.ctx;
    const x = center.x - 15;
    const y = center.y - 3;
    this.floor(rectangle({ x, y }, 27, 18), '#995a47');
    const glow = Math.sin(time / 103) > 0;
    this.floor(
      rectangle({ x, y }, 23, 14),
      progress === null ? '#514741' : glow ? '#ba5635' : '#dc6b39',
    );
    for (let bar = -18; bar <= 18; bar += 6) {
      this.line({ x: x + bar, y: y - 14 }, { x: x + bar, y: y + 14 }, '#a0a99e', 1.7);
    }
    if (progress === null) return;
    const angle = cornFlipAmount(progress) * Math.PI;
    const glazed = cornGlaze(progress);
    const width = 3 + 5.5 * Math.abs(Math.cos(angle));
    c.save();
    c.translate(x, y - 4 - Math.sin(angle) * 5);
    c.rotate(-0.2);
    c.fillStyle = angle > Math.PI / 2 ? '#efb744' : glazed > 0.5 ? '#edaa33' : '#ffcf57';
    c.beginPath();
    c.ellipse(0, 0, 17, width, 0, 0, Math.PI * 2);
    c.fill();
    for (const bar of [-8, -2, 4, 10]) {
      c.fillStyle = angle > Math.PI / 2 ? '#855032' : glazed > 0.5 ? '#ffdf75' : '#fff08c';
      c.fillRect(bar, -width * 0.43, 2, width * 0.86);
    }
    c.restore();
  }
  private drawKitchenToastOven(center: Vec2, progress: number | null): void {
    const x = center.x - 22;
    const y = center.y - 6;
    const door = progress === null ? 0 : ovenDoorOpen(progress);
    const trayOut = progress === null ? 0 : ovenTrayOut(progress);
    this.floor(rectangle({ x, y }, 21, 19), '#745d52');
    this.floor(rectangle({ x: x + 9, y }, 9, 14), progress === null ? '#534745' : '#d58343');
    this.floor(rectangle({ x: x + 19 + door * 9, y }, 3 + door * 7, 15), '#5a514b');
    this.floor(rectangle({ x: x + 19 + door * 9, y }, 1 + door * 4, 11), '#91aa9f');
    if (progress !== null) {
      const tray = { x: x + 8 + trayOut * 29, y };
      this.floor(rectangle(tray, 12, 9), '#66635c');
      this.floor(rectangle(tray, 8, 6), '#ebbf68');
      this.circle(tray, 2, '#bf7038');
    }
    this.circle({ x: x + 3, y: y - 13 }, 3, progress === null ? '#958a72' : '#ffd27b');
  }
  private swimFish(
    center: Vec2,
    count: number,
    time: number,
    width: number,
    depth: number,
    size: number,
  ): void {
    const c = this.ctx;
    for (let index = 0; index < Math.min(count, 8); index++) {
      const phase = time / (1350 + (index % 3) * 220) + 2.4 * index;
      const radius = 0.66 + (index % 3) * 0.16;
      c.save();
      c.translate(
        center.x + Math.cos(phase) * width * radius,
        center.y + Math.sin(phase) * depth * radius,
      );
      c.rotate(Math.atan2(Math.cos(phase) * depth, -Math.sin(phase) * width));
      c.scale(size, size);
      c.fillStyle = '#88be8d';
      c.beginPath();
      c.moveTo(-7, 0);
      c.lineTo(-17, -6);
      c.lineTo(-15, 0);
      c.lineTo(-17, 6);
      c.closePath();
      c.fill();
      c.fillStyle = '#def5d3';
      c.beginPath();
      c.ellipse(0, 0, 12, 5, 0, 0, Math.PI * 2);
      c.fill();
      this.circle({ x: 7, y: -1 }, 1.6, '#245553');
      c.restore();
    }
  }
  private drawFishery(state: GameState, time: number): void {
    if (!fisheryUnlocked(state)) return;
    const c = this.ctx;
    const { x, y } = FISH_POND;
    this.floor({ left: x - 10, right: 75, top: 1130, bottom: 1198 }, '#e2cc9f');
    this.floor({ left: x - 41, right: x + 41, top: 1154, bottom: 1320 }, '#e2cc9f');
    this.floor(rectangle(FISH_POND, FISH_POND_HALF_WIDTH, FISH_POND_HALF_DEPTH), '#679d92');
    this.floor(rectangle(FISH_POND, FISH_POND_HALF_WIDTH - 7, FISH_POND_HALF_DEPTH - 8), '#378f98');
    this.floor(
      rectangle(FISH_POND, FISH_POND_HALF_WIDTH - 12, FISH_POND_HALF_DEPTH - 12),
      '#62c0c1',
    );
    c.fillStyle = '#b4e2d4';
    c.fillRect(x - 92, y - 21, 25, 3);
    c.fillRect(x - 80, y - 15, 19, 2);
    c.fillRect(x + 42, y + 24, 29, 2);
    c.fillStyle = '#d6a06d';
    for (let row = 0; row < 5; row++) c.fillRect(x + 61, y - 23 + row * 9, 43, 7);
    const ready = state.farms.fish.ready;
    const growing = state.fishery.remainingMs > 0;
    this.swimFish(FISH_POND, growing ? FISH_BATCH_SIZE : ready, time, 63, 23, growing ? 0.5 : 0.92);
    if (ready && itemCount(state.inventory) < state.inventoryCapacity) this.spot(FISH_BANK);
    c.fillStyle = '#245e67';
    c.fillRect(x - 104, y - 43, 94, 22);
    this.text({ x: x - 57, y: y - 32 }, t('Fish pond'), 16, '#fffbed');
    this.text({ x: x + 72, y: y }, t('Fishery supplies'), 13, '#412921');
    this.text(
      { x: x - 56, y: y + 24 },
      t(
        growing ? `${Math.ceil(state.fishery.remainingMs / 1000)}s` : `${ready}/${FISH_BATCH_SIZE}`,
      ),
      14,
      '#124a50',
    );

    this.floor(rectangle(FISH_TANK, 78, 44), '#397e77');
    this.floor(rectangle(FISH_TANK, 71, 36), '#b0ded3');
    this.floor(rectangle(FISH_TANK, 66, 31), '#65bcb8');
    c.fillStyle = '#d6f4e9';
    c.fillRect(FISH_TANK.x - 53, FISH_TANK.y - 20, 31, 3);
    this.swimFish(FISH_TANK, state.shelves.fish, time, 49, 23, 0.7);
    c.fillStyle = '#245e67';
    c.fillRect(FISH_TANK.x - 69, FISH_TANK.y - 43, 138, 21);
    this.text({ x: FISH_TANK.x, y: FISH_TANK.y - 32 }, t('Live fish tank'), 15, '#fffbed');
    c.fillStyle = '#245e67';
    c.fillRect(FISH_TANK.x - 28, FISH_TANK.y + 22, 56, 20);
    this.text(
      { x: FISH_TANK.x, y: FISH_TANK.y + 33 },
      `${state.shelves.fish}/${state.shelfCapacities.fish}`,
      14,
      '#fffbed',
    );
    if (uncommittedItems(state, 'fish') > 0 && state.shelves.fish < state.shelfCapacities.fish)
      this.spot(shelfStandSpot(productById('fish')!));
  }
  private drawDriveThrough(state: GameState): void {
    const c = this.ctx;
    const { x: windowX, y: windowY } = G.driveThroughWindow;
    const { x: bayX, y: laneY } = G.driveThroughVehicleSpot;
    const left = G.driveThroughRoadStartX;
    const right = G.driveThroughRoadEndX;
    const length = right - left;

    this.floor(rectangle({ x: windowX - 8, y: windowY - 13 }, 57.5, 60), '#f1ede0');
    this.floor({ left, right, top: laneY - 74, bottom: laneY + 74 }, '#b5c5ac');
    this.floor({ left, right, top: laneY - 60, bottom: laneY + 60 }, '#62726c');
    c.fillStyle = '#fff8e8';
    c.fillRect(left, laneY - 65, length, 8);
    c.fillRect(left, laneY + 54, length, 3.5);
    const halfView = this.width / (2 * this.scale);
    const dashStep = 112;
    const firstDash =
      left + Math.max(0, Math.floor((this.focus.x - halfView - left) / dashStep)) * dashStep;
    const lastDash = Math.min(right, this.focus.x + halfView);
    for (let x = firstDash; x < lastDash; x += dashStep)
      if (x + 44 < bayX - 62 || x > bayX + 62) c.fillRect(x, laneY - 2, Math.min(44, right - x), 4);
    c.fillRect(bayX - 56, laneY - 47, 4.5, 94);
    c.fillStyle = '#ffd554';
    c.fillRect(bayX - 54, laneY - 48, 108, 3.5);
    c.fillRect(bayX - 54, laneY + 45, 108, 3.5);

    this.station(G.driveThroughWindow, '🚗', '取餐窗口', '#d9d8bd');
    this.spot(G.driveThroughPlayerSpot);
    for (const order of state.driveThroughOrders)
      this.text(order, order.vehicle === 'car' ? '🚙' : '🚲', 32, '#254d48');
  }
  private drawDriveRunner(state: GameState, time: number): void {
    const runner = state.driveRunner;
    const previous = this.previousDriveRunner ?? runner;
    const dx = runner.x - previous.x;
    const dy = runner.y - previous.y;
    const distance = Math.hypot(dx, dy);
    const moving = runner.moving && distance > 0.03;
    if (moving) this.driveRunnerFacing = { x: dx / distance, y: dy / distance };
    this.previousDriveRunner = { x: runner.x, y: runner.y };

    const facing = this.driveRunnerFacing;
    this.person(runner, '#659ec0', '', {
      stride: moving ? Math.sin(time / 95) * 4 : 0,
      facing,
    });
    const cargo = PRODUCTS.find(({ id }) => runner.basket[id] > 0);
    if (!cargo) return;
    const count = itemCount(runner.basket);
    const x = runner.x + facing.x * 12;
    const y = runner.y - 3 + facing.y * 12;
    const width = count === 1 ? 23 : 34;
    const c = this.ctx;
    c.fillStyle = '#775e42';
    c.fillRect(x - width / 2, y - 7, width, 16);
    c.fillStyle = '#f6e5b7';
    c.fillRect(x - width / 2 + 2, y - 8, width - 4, 14);
    this.text({ x, y: y - 1 }, produce[cargo.id] + (count > 1 ? '×' + count : ''), 11, '#254d48');
  }
  private person(p: Vec2, shirt: string, tag = '', pose?: { stride: number; facing: Vec2 }): void {
    const c = this.ctx;
    const stride = pose?.stride ?? 0;
    c.fillStyle = '#554f42';
    c.fillRect(p.x - 7, p.y + 2 + stride, 5, 6);
    c.fillRect(p.x + 2, p.y + 2 - stride, 5, 6);
    this.circle({ x: p.x, y: p.y - 3 }, 10, shirt);
    this.circle({ x: p.x, y: p.y - 14 }, 8, '#b87952');
    this.circle({ x: p.x, y: p.y - 12 }, 7, '#f1c199');
    if (pose)
      this.circle({ x: p.x + pose.facing.x * 5, y: p.y - 12 + pose.facing.y * 5 }, 1.4, '#46352d');
    if (tag) this.text({ x: p.x, y: p.y - 31 }, tag, 15, '#24412e');
  }
  update(state: GameState, time = state.elapsed): void {
    this.focus = state.player;
    this.setZoom(state.cameraZoom);
    const style = state.career.style;
    const theme = style === 'classic' ? undefined : SHOP_THEME_PALETTES[style];
    const c = this.ctx;
    c.setTransform(this.canvas.width / this.width, 0, 0, this.canvas.height / this.height, 0, 0);
    c.fillStyle = '#afc982';
    c.fillRect(0, 0, this.width, this.height);
    c.translate(this.width / 2, this.height / 2);
    c.scale(this.scale, this.scale);
    c.translate(-this.focus.x, -this.focus.y);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    this.floor(G.storeBounds, theme ? tint(theme.floor) : '#f5eed8');
    if (state.hotFood.purchased) this.floor(KITCHEN_LAYOUT.bounds, '#eee0ca');
    this.floor(OFFICE.bounds, '#e2d5b9');
    this.floor({ left: -820, right: 2250, top: 1110, bottom: 1215 }, '#e2cc9f');
    this.floor({ left: 990, right: 1190, top: 1210, bottom: 2390 }, '#e2cc9f');
    if (avaHandoffUnlocked(state))
      this.floor(
        {
          left: AVA_HANDOFF.x + 88,
          right: 1100,
          top: AVA_HANDOFF.y - 45,
          bottom: AVA_HANDOFF.y + 45,
        },
        '#e2cc9f',
      );
    for (const room of OFFICE_ROOMS) {
      this.floor(room, tint(room.color));
      this.text(
        { x: (room.left + room.right) / 2, y: room.top + 57 },
        t(room.title),
        20,
        '#465343',
      );
    }
    for (const rect of storeWalls(state)) this.floor(rect, theme ? tint(theme.trim) : '#578575');
    if (style !== 'classic') this.drawShopTheme(style);
    for (const rect of OFFICE_WALLS) this.floor(rect, '#9b896b');
    for (const rect of OFFICE_FURNITURE) this.floor(rect, '#af896c');
    this.station(OFFICE.vault, '🔐', '$' + state.office.vault, '#b3d1c5');
    this.spot(OFFICE.vaultCollect);
    this.drawFishery(state, time);
    for (const product of PRODUCTS) {
      if (product.id === 'fish') continue;
      if (shelfBuilt(state, product)) {
        this.station(
          product.shelf,
          produce[product.id],
          t(product.name) + ' ' + state.shelves[product.id],
          theme ? tint(theme.shelfPanel) : '#e7d39c',
          theme ? tint(theme.shelf) : undefined,
        );
        this.spot(shelfStandSpot(product));
      }
      for (let n = 0; n < plotCount(state, product.id); n++) {
        const p = plotPosition(product.id, n);
        const plot = state.farms[product.id].plots[n];
        const ready = plot?.ready ?? 0;
        const hive = product.id === 'honey';
        this.station(
          p,
          hive ? '🐝' : produce[product.id],
          hive ? `${t('Beehive')} ${ready}` : String(ready),
          hive ? '#f2d38d' : '#d7b082',
        );
        if (hive) {
          const progress =
            ready >= G.farmCapacity ? 1 : (plot?.elapsed ?? 0) / product.productionTime;
          const bar = { x: p.x - 19, y: p.y + 27 };
          this.line(bar, { x: bar.x + 38, y: bar.y }, '#fff0c2', 5);
          this.line(bar, { x: bar.x + progress * 38, y: bar.y }, '#6d8a50', 4);
        }
        this.spot(farmStandSpot(product.id, n));
      }
    }
    for (const machine of MACHINES)
      if (state.upgrades[machine.upgrade]) {
        this.station(
          machine.position,
          produce[machine.output],
          t(machine.name) + ' ' + state.machines[machine.id].output,
          '#cbd5ca',
        );
        this.spot(machineStandSpot(machine));
      }
    this.drawCartStation(state);
    this.station(G.trash, '♻', '回收', '#becbbe');
    this.drawAvaFurniture(state);
    this.drawComboDisplay(state);
    this.drawHotFood(state, time);
    const counter = theme ? tint(theme.checkout) : '#b8d6b7';
    this.station(G.checkout, '🧾', '收银台', counter);
    this.spot(G.cashierSpot);
    if (state.cashier) this.person(G.cashierSpot, '#68a887');
    if (state.upgrades.secondCashier) {
      this.station(G.secondCheckout, '🧾', t('Checkout 2'), counter);
      this.person(G.secondCashierSpot, '#e29b76');
    }
    if (state.upgrades.thirdCashier) {
      this.station(G.thirdCheckout, '🧾', t('Checkout 3'), counter);
      this.person(G.thirdCashierSpot, '#9e84b8');
      const { x, y } = G.thirdQueueStart;
      c.fillStyle = '#d1c8ad';
      c.fillRect(x - 17, y - 3, 34, 6);
      if (state.thirdCheckoutProgress > 0) {
        const progress = Math.min(1, state.thirdCheckoutProgress / checkoutDuration(state));
        c.strokeStyle = '#278267';
        c.lineWidth = 5;
        c.beginPath();
        c.arc(x, y, 33, -Math.PI / 2, (progress * 2 - 0.5) * Math.PI);
        c.stroke();
      }
    }
    for (const point of CASH_POINTS)
      if (cashPointOpen(state, point.id)) {
        this.spot(point.position);
        this.text(
          { x: point.position.x, y: point.position.y - 24 },
          '$' + state.cashStacks[point.id].amount,
          18,
          '#366235',
        );
      }
    if (state.upgrades.driveThrough) this.drawDriveThrough(state);
    for (const worker of state.workers) this.person(worker, '#518f81');
    if (state.upgrades.driveThrough && state.upgrades.driveRunner)
      this.drawDriveRunner(state, time);
    for (const customer of state.customers)
      this.person(
        customer,
        tint(customer.color),
        customer.state === 'WAITING_FOR_PRODUCT'
          ? customer.hotFoodAddOn?.phase === 'planned'
            ? customer.hotFoodAddOn.dish === 'grilledCorn'
              ? '🌽'
              : '🍞'
            : customer.breakfastCombo
              ? produce.bread + produce.egg
              : produce[customer.targetProduct]
          : '',
      );
    if (state.upgrades.accountant) this.person(state.office.accountant, '#5d7f94');
    if (state.security.thief) this.person(state.security.thief, '#534f55', '!');
    if (state.security.police) this.person(state.security.police, '#52659c');
    this.circle(state.player, 14, '#ffda75');
    const carried = PRODUCTS.find((p) => state.inventory[p.id] > 0);
    const tray = state.hotFood.playerTray;
    this.person(state.player, '#eb855c', !tray && carried ? produce[carried.id] : '');
    if (tray) {
      this.drawFoodTray(
        { x: state.player.x, y: state.player.y + 12 },
        hotFoodIcon[tray.dish],
        tray.quantity,
      );
    }
  }
  dispose(): void {
    this.canvas.remove();
  }
}
