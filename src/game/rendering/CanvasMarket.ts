import { clampCameraZoom, marketPixelRatio } from '../data/cameraConfig';
import { CASH_POINTS, cashPointOpen } from '../data/cashPoints';
import { GAME_CONFIG as G } from '../data/gameConfig';
import { MACHINES } from '../data/machines';
import { OFFICE, OFFICE_ROOMS, OFFICE_WALLS, OFFICE_FURNITURE } from '../data/office';
import { plotCount, plotPosition, PRODUCTS, shelfBuilt } from '../data/products';
import { farmStandSpot, machineStandSpot, shelfStandSpot } from '../data/standSpots';
import { STORE_WALLS, type Rect } from '../data/worldLayout';
import type { GameState, ProductId, Vec2 } from '../types';
import { t } from '../../i18n';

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
};
const tint = (n: number) => '#' + n.toString(16).padStart(6, '0');

/** A top-down view of the same simulation when the device cannot render the 3D scene. */
export class CanvasMarket {
  private readonly canvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  private width = 1;
  private height = 1;
  private focus: Vec2 = G.playerStart;
  private zoom = 1;
  private scale = 1;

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
  private text(p: Vec2, label: string, size: number, ink: string): void {
    const c = this.ctx;
    c.font = 'bold ' + size + 'px system-ui, sans-serif';
    c.fillStyle = ink;
    c.fillText(label, p.x, p.y);
  }
  private station(p: Vec2, icon: string, label: string, color: string): void {
    const c = this.ctx;
    c.fillStyle = '#8b7156';
    c.fillRect(p.x - 49, p.y - 20, 98, 50);
    c.fillStyle = color;
    c.fillRect(p.x - 49, p.y - 26, 98, 49);
    this.text({ x: p.x, y: p.y - 7 }, icon, 22, '#253f32');
    this.text({ x: p.x, y: p.y + 13 }, label, 14, '#243829');
  }
  private spot(p: Vec2): void {
    this.circle(p, 13, '#bf9450');
    this.circle(p, 10, '#fff2c0');
  }
  private person(p: Vec2, shirt: string, tag = ''): void {
    const c = this.ctx;
    c.fillStyle = '#554f42';
    c.fillRect(p.x - 7, p.y + 2, 5, 6);
    c.fillRect(p.x + 2, p.y + 2, 5, 6);
    this.circle({ x: p.x, y: p.y - 3 }, 10, shirt);
    this.circle({ x: p.x, y: p.y - 14 }, 8, '#b87952');
    this.circle({ x: p.x, y: p.y - 12 }, 7, '#f1c199');
    if (tag) this.text({ x: p.x, y: p.y - 31 }, tag, 15, '#24412e');
  }
  update(state: GameState): void {
    this.focus = state.player;
    this.setZoom(state.cameraZoom);
    const c = this.ctx;
    c.setTransform(this.canvas.width / this.width, 0, 0, this.canvas.height / this.height, 0, 0);
    c.fillStyle = '#afc982';
    c.fillRect(0, 0, this.width, this.height);
    c.translate(this.width / 2, this.height / 2);
    c.scale(this.scale, this.scale);
    c.translate(-this.focus.x, -this.focus.y);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    this.floor(G.storeBounds, '#f5eed8');
    this.floor(OFFICE.bounds, '#e2d5b9');
    this.floor({ left: -820, right: 2250, top: 1110, bottom: 1215 }, '#e2cc9f');
    this.floor({ left: 990, right: 1190, top: 1210, bottom: 2390 }, '#e2cc9f');
    for (const room of OFFICE_ROOMS) {
      this.floor(room, tint(room.color));
      this.text(
        { x: (room.left + room.right) / 2, y: room.top + 57 },
        t(room.title),
        20,
        '#465343',
      );
    }
    for (const rect of STORE_WALLS) this.floor(rect, '#578575');
    for (const rect of OFFICE_WALLS) this.floor(rect, '#9b896b');
    for (const rect of OFFICE_FURNITURE) this.floor(rect, '#af896c');
    this.station(OFFICE.vault, '🔐', '$' + state.office.vault, '#b3d1c5');
    this.spot(OFFICE.vaultCollect);
    for (const product of PRODUCTS) {
      if (shelfBuilt(state, product)) {
        this.station(
          product.shelf,
          produce[product.id],
          t(product.name) + ' ' + state.shelves[product.id],
          '#e7d39c',
        );
        this.spot(shelfStandSpot(product));
      }
      for (let n = 0; n < plotCount(state, product.id); n++) {
        const p = plotPosition(product.id, n);
        this.station(
          p,
          produce[product.id],
          String(state.farms[product.id].plots[n]?.ready || 0),
          '#d7b082',
        );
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
    this.station(G.cartStation, '🛒', '购物车', '#c4d7c6');
    this.station(G.trash, '♻', '回收', '#becbbe');
    this.station(G.checkout, '🧾', '收银台', '#b8d6b7');
    this.spot(G.cashierSpot);
    if (state.cashier) this.person(G.cashierSpot, '#68a887');
    if (state.upgrades.secondCashier) this.station(G.secondCheckout, '🧾', '第二收银台', '#b8d6b7');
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
    if (state.upgrades.driveThrough) {
      this.station(G.driveThroughWindow, '🚗', '取餐窗口', '#d9d8bd');
      this.spot(G.driveThroughPlayerSpot);
      for (const order of state.driveThroughOrders)
        this.text(order, order.vehicle === 'car' ? '🚙' : '🚲', 32, '#254d48');
    }
    for (const worker of state.workers) this.person(worker, '#518f81');
    for (const customer of state.customers)
      this.person(
        customer,
        tint(customer.color),
        customer.state === 'WAITING_FOR_PRODUCT' ? produce[customer.targetProduct] : '',
      );
    if (state.upgrades.accountant) this.person(state.office.accountant, '#5d7f94');
    if (state.security.thief) this.person(state.security.thief, '#534f55', '!');
    if (state.security.police) this.person(state.security.police, '#52659c');
    this.circle(state.player, 14, '#ffda75');
    const carried = PRODUCTS.find((p) => state.inventory[p.id] > 0);
    this.person(state.player, '#eb855c', carried ? produce[carried.id] : '');
  }
  dispose(): void {
    this.canvas.remove();
  }
}
