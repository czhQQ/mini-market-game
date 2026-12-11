import { OfficeDisplays } from './world/OfficeDisplays';
import { OFFICE } from '../data/office';
import { shelfStandSpot } from '../data/standSpots';
import { t } from '../../i18n';
import {
  AmbientLight,
  Color,
  ConeGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from 'three';
import type { BufferGeometry, Material, Texture } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GAME_CONFIG } from '../data/gameConfig';
import { HOT_FOOD_MENU } from '../data/hotFood';
import { kitchenCookingProgress } from './world/kitchenMotion';
import {
  HOT_FOOD_RETAIL_BOUNDS,
  HOT_FOOD_SHELVES,
  KITCHEN_LAYOUT,
  KITCHEN_STATIONS,
} from '../data/kitchenLayout';
import { AVA_DISPLAY, AVA_HANDOFF, avaHandoffUnlocked, avaOrderReady } from '../data/avaOrders';
import { REGULARS, SHOP_STYLES } from '../data/career';
import { availableCartCount, hasReturnedCart } from '../data/carts';
import { clampCameraZoom, marketPixelRatio } from '../data/cameraConfig';
import { PRODUCTS } from '../data/products';
import { cartCapacity, checkoutDuration } from '../data/upgrades';
import {
  KITCHEN_REAR_OPENING,
  KITCHEN_WALLS,
  STORE_WALLS_WITH_OPENING,
  type Rect,
} from '../data/worldLayout';
import { queuePosition } from '../systems/CustomerSystem';
import { remainingCustomerNeed } from '../systems/CustomerSystem';
import { customerEmoji } from '../systems/CustomerReactions';
import type {
  GameEvent,
  GameState,
  HotFoodDish,
  ItemCounts,
  ProductId,
  ShopStyle,
  Vec2,
} from '../types';
import { driveThroughRemaining } from '../systems/DriveThroughSystem';
import { createCharacter, createProduce, createTree } from './Models';
import { CartWalk, loadCartWalk, PUSH_CART } from './CartWalk';
import { addMarketProp } from './MarketArt';
import { StoreDisplays } from './world/StoreDisplays';
import { CashSecurityDisplays } from './world/CashSecurityDisplays';
import { createShopThemeDecor } from './world/ShopThemeDecor';
import { createAvaDisplay, createAvaHandoff } from './world/AvaFurniture';
import { createComboDisplay } from './world/ComboDisplay';
import {
  createHotFoodShelf,
  createHotFoodDish,
  createKitchenChef,
  createKitchenTray,
  createKitchenWorkbench,
} from './world/HotFoodCounter';
import { cartRackCenter, cartRackLayout, cartRackOffset } from './world/CartParking';
import { BREAKFAST_COMBO, breakfastComboStock } from '../data/comboDisplay';
import { SHOP_THEME_PALETTES } from './shopThemes';
import { CASH_POINTS } from '../data/cashPoints';
import type { CharacterModel } from './Models';
import { block, disc, label, material, PALETTE as C, ring, sphere } from './world/WorldKit';
import type { WorldLabel } from './world/WorldKit';

interface CustomerVisual {
  model: CharacterModel;
  walk: CartWalk;
  cart: ShoppingCartVisual;
  id: number;
  previous: Vec2;
  bubble: Group;
  item: Record<ProductId, Group>;
  hotFoodItem?: { dish: HotFoodDish; model: Group };
  quantity: WorldLabel;
  mood: WorldLabel;
  introduction?: WorldLabel;
}
interface ShoppingCartVisual {
  group: Group;
  setInventory(items: Partial<ItemCounts>): void;
}
interface CheckoutVisual {
  ring: Mesh;
  progress: Mesh;
  label: WorldLabel;
  counter: Group;
  spot: Group;
}
const staffedCheckoutLanes = ['second', 'third'] as const;
type StaffedCheckoutLane = (typeof staffedCheckoutLanes)[number];
const checkoutSigns = { first: 'CHECKOUT', second: 'CHECKOUT 2', third: 'CHECKOUT 3' };
const checkoutStaffColors = { second: 0xffad83, third: 0x9e84b8 };
interface Transfer {
  group: Group;
  from: Vector3;
  to: Vector3;
  elapsed: number;
  duration: number;
}
interface DriveVehicleVisual {
  group: Group;
  car: Group;
  bike: Group;
  board: Group;
  status: WorldLabel;
  id: number;
  slots: Array<{ item: Record<ProductId, Group>; quantity: WorldLabel }>;
}
const toWorld = (point: Vec2, elevation = 0): Vector3 =>
  new Vector3((point.x - 640) / 100, elevation, (point.y - 390) / 100);
const YAW = (20 * Math.PI) / 180;

function createShoppingCart(name: string): ShoppingCartVisual {
  const group = new Group();
  group.name = name;
  group.position.set(0, 0, 0.43);
  if (addMarketProp(group, 'cart')) {
    const grip = new Group();
    grip.name = 'cart-grip';
    grip.position.set(0, PUSH_CART.handleY, PUSH_CART.handleZ);
    group.add(grip);
  } else {
    const basket = new Group();
    group.add(basket);
    block(basket, 0, 0.25, 0.03, 0.4, 0.055, 0.5, C.green);
    [-0.2, 0.2].forEach((x) => block(basket, x, 0.43, 0.03, 0.035, 0.34, 0.5, C.green));
    [-0.21, 0.27].forEach((z) => block(basket, 0, 0.43, z, 0.43, 0.34, 0.035, C.green));
    [-0.16, 0.16].forEach((x) => {
      block(group, x, 0.47, -0.35, 0.035, 0.46, 0.035, C.green);
      sphere(group, x, 0.08, -0.16, 0.055, 0x4b5b54);
      sphere(group, x, 0.08, 0.21, 0.055, 0x4b5b54);
    });
    block(group, 0, PUSH_CART.handleY, PUSH_CART.handleZ, 0.43, 0.045, 0.045, C.wood).name =
      'cart-grip';
  }
  const cargo = new Group();
  cargo.name = `${name}:inventory`;
  cargo.position.set(0, 0.31, 0.02);
  group.add(cargo);
  let inventoryKey = '';
  return {
    group,
    setInventory(items) {
      const counts = Object.fromEntries(
        PRODUCTS.map(({ id }) => [id, Math.max(0, Math.floor(items[id] ?? 0))]),
      ) as ItemCounts;
      const key = PRODUCTS.map(({ id }) => counts[id]).join(':');
      if (key === inventoryKey) return;
      inventoryKey = key;
      cargo.clear();
      const products: ProductId[] = [];
      for (const { id } of PRODUCTS)
        for (let index = 0; index < counts[id] && products.length < 2; index += 1)
          products.push(id);
      products.forEach((id, index) => {
        const product = createProduce(id);
        product.scale.setScalar(0.72);
        product.position.set(index ? 0.11 : -0.11, 0.08, 0);
        product.rotation.y = index * 1.4;
        cargo.add(product);
      });
    },
  };
}

/** Render-only presentation: game rules and existing saves stay in GameEngine. */
export class WorldRenderer {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new OrthographicCamera();
  private readonly player: CharacterModel;
  private readonly playerKitchenTray: ReturnType<typeof createKitchenTray>;
  private readonly playerCargo: Group;
  private readonly cashier: CharacterModel;
  private readonly customers: CustomerVisual[] = [];
  private readonly regularGreetings = new Map<number, number>();
  private readonly displays: StoreDisplays;
  private readonly cashDisplays: CashSecurityDisplays;
  private readonly staffedCheckouts: Partial<
    Record<StaffedCheckoutLane, CheckoutVisual & { cashier: CharacterModel }>
  > = {};
  private readonly workers: { model: CharacterModel; previous: Vec2 }[] = [];
  private readonly officeDisplays: OfficeDisplays;
  private readonly transfers: Transfer[] = [];
  private readonly cameraTarget = new Vector3(-0.85, 0, 0.2);
  private readonly cameraOffset = new Vector3(Math.sin(YAW) * 18, 25.7, Math.cos(YAW) * 18);
  private readonly checkoutRing: Mesh;
  private readonly checkoutProgress: Mesh;
  private readonly checkoutLabel: WorldLabel;
  private readonly trashProgress: Mesh;
  private readonly storeDoorLeft: Group;
  private readonly storeDoorRight: Group;
  private readonly updateCartStation: (total: number, available: number) => void;
  private readonly driveArea: Group;
  private readonly driveSpot: Group;
  private readonly driveProgress: Mesh;
  private readonly driveStatus: WorldLabel;
  private readonly driveVehicles: DriveVehicleVisual[] = [];
  private readonly driveRunner: CharacterModel;
  private previousDriveRunner: Vec2 | undefined;
  private readonly driveCashier: CharacterModel;
  private readonly objective = new Group();
  private previousPlayer = { ...GAME_CONFIG.playerStart } as Vec2;
  private width = 1;
  private height = 1;
  private initialized = false;
  private lastState: GameState | null = null;
  private storeDoorOpen = 0;
  private lowPower = false;
  private brand?: WorldLabel;
  private readonly brandFrame = new Group();
  private readonly entranceSign: WorldLabel;
  private readonly classicAwning: Mesh;
  private readonly shopThemes: Group[];
  private readonly avaHandoff: ReturnType<typeof createAvaHandoff>;
  private readonly avaDisplay: Group;
  private readonly comboDisplay: ReturnType<typeof createComboDisplay>;
  private readonly closedRear: Group;
  private kitchen?: {
    group: Group;
    shelves: Array<ReturnType<typeof createHotFoodShelf>>;
    stations: Array<{
      dish: HotFoodDish;
      bench: ReturnType<typeof createKitchenWorkbench>;
      chef: ReturnType<typeof createKitchenChef>;
    }>;
  };
  private shopStyle: ShopStyle = 'classic';
  private readonly shopMaterials = {
    floor: material(C.tile).clone(),
    grout: material(C.grout).clone(),
    trim: material(C.green).clone(),
    checkout: material(0xe3edd8).clone(),
  };

  constructor(private readonly host: HTMLElement) {
    this.renderer = new WebGLRenderer({
      antialias: import.meta.env.MODE !== 'xiaohongshu',
      alpha: false,
      powerPreference: 'default',
    });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.shadowMap.enabled = false;
    this.renderer.domElement.setAttribute('aria-label', t('Three dimensional mini market game'));
    this.renderer.domElement.style.display = 'block';
    host.appendChild(this.renderer.domElement);
    this.scene.background = new Color(C.grass);
    this.scene.add(new HemisphereLight(0xffffff, 0x91a377, 1.6));
    this.scene.add(new AmbientLight(0xffffff, 0.18));
    const sun = new DirectionalLight(0xfff6df, 2.3);
    sun.position.set(-6, 14, 7);
    sun.castShadow = false;
    this.scene.add(sun);
    this.drawEnvironment();
    this.drawMarket();
    this.trashProgress = this.drawTrashBin();
    this.batchStaticWorld();
    this.closedRear = this.drawClosedRear();
    const storeEntrance = this.drawStoreEntrance();
    this.storeDoorLeft = storeEntrance.left;
    this.storeDoorRight = storeEntrance.right;
    this.entranceSign = storeEntrance.sign;
    this.classicAwning = storeEntrance.awning;
    this.shopThemes = (['sunflower', 'lavender'] as const).map((style) => {
      const decor = createShopThemeDecor(style);
      this.batchStaticWorld(decor);
      this.scene.add(decor);
      return decor;
    });
    this.avaHandoff = createAvaHandoff();
    this.avaDisplay = createAvaDisplay();
    this.comboDisplay = createComboDisplay();
    this.comboDisplay.group.position.copy(toWorld(BREAKFAST_COMBO.position));
    this.comboDisplay.group.visible = false;
    this.scene.add(this.comboDisplay.group);
    for (const [fixture, point] of [
      [this.avaHandoff.group, AVA_HANDOFF],
      [this.avaDisplay, AVA_DISPLAY],
    ] as const) {
      this.batchStaticWorld(fixture);
      fixture.position.copy(toWorld(point));
      fixture.visible = false;
      this.scene.add(fixture);
    }
    this.updateCartStation = this.drawCartStation();
    this.displays = new StoreDisplays(this.scene);
    this.officeDisplays = new OfficeDisplays(this.scene);
    const checkout = this.drawCheckout();
    this.checkoutRing = checkout.ring;
    this.checkoutProgress = checkout.progress;
    this.checkoutLabel = checkout.label;
    const driveThrough = this.drawDriveThrough();
    this.driveArea = driveThrough.area;
    this.driveSpot = driveThrough.spot;
    this.driveProgress = driveThrough.progress;
    this.driveStatus = driveThrough.status;
    this.driveRunner = driveThrough.runner;
    this.driveCashier = driveThrough.cashier;
    const arrow = new Mesh(
      new ConeGeometry(0.12, 0.22, 4),
      new MeshBasicMaterial({ color: C.gold }),
    );
    arrow.rotation.z = Math.PI;
    this.objective.add(arrow);
    block(this.objective, 0, 0.16, 0, 0.075, 0.2, 0.075, C.gold);
    this.scene.add(this.objective);
    this.player = createCharacter('player', C.green);
    this.player.group.scale.setScalar(1.2);
    this.player.group.position.copy(toWorld(GAME_CONFIG.playerStart));
    this.playerCargo = this.player.group.getObjectByName('carried-produce') as Group;
    this.playerKitchenTray = createKitchenTray(HOT_FOOD_MENU);
    this.playerCargo.parent!.add(this.playerKitchenTray.group);
    this.scene.add(this.player.group);
    this.cashDisplays = new CashSecurityDisplays(this.scene, this.player.group);
    const playerMarker = ring(this.scene, 0.28, C.white, 0.03);
    playerMarker.name = 'player-marker';
    this.cashier = createCharacter('cashier', C.peach);
    this.cashier.group.position.copy(toWorld(GAME_CONFIG.cashierSpot));
    this.cashier.setFacing(-1, 0);
    this.cashier.group.visible = false;
    this.scene.add(this.cashier.group);
    for (let index = 0; index < GAME_CONFIG.driveThroughMax; index += 1)
      this.driveVehicles.push(this.createDriveVehicle(index));
    this.resize();
  }

  // Extra carts must not increase every new player's initial graphics/memory load.
  private ensureCustomerVisuals(count: number): void {
    for (let index = this.customers.length; index < count; index += 1) {
      const model = createCharacter('customer', undefined, true);
      loadCartWalk();
      const cart = createShoppingCart(`customer:${index}:cart`);
      cart.group.scale.setScalar(PUSH_CART.scale);
      cart.group.position.z = PUSH_CART.offset;
      model.group.add(cart.group);
      model.group.visible = false;
      this.scene.add(model.group);
      const bubble = new Group();
      bubble.name = `customer:${index}:thought`;
      const background = sphere(bubble, 0, 0, 0, 0.2, C.white);
      background.scale.x *= 1.5;
      background.scale.y *= 1.05;
      background.scale.z *= 0.5;
      const nearThought = sphere(bubble, -0.16, -0.18, 0, 0.055, C.white);
      nearThought.scale.z *= 0.55;
      const farThought = sphere(bubble, -0.22, -0.27, 0, 0.032, C.white);
      farThought.scale.z *= 0.55;
      const item = Object.fromEntries(PRODUCTS.map(({ id }) => [id, createProduce(id)])) as Record<
        ProductId,
        Group
      >;
      Object.entries(item).forEach(([id, produce]) => {
        produce.name = `customer:${index}:need:${id}`;
        produce.scale.setScalar(0.58);
        produce.position.set(-0.085, 0.055, 0.12);
        bubble.add(produce);
      });
      const quantity = label(bubble, '×1', 0.22, 0.18, {
        id: `customer:${index}:need-quantity`,
        kind: 'status',
        mount: 'surface',
        foreground: '#17694b',
        border: false,
      });
      quantity.object.position.set(0.115, 0.055, 0.13);
      bubble.visible = false;
      this.scene.add(bubble);
      const mood = label(this.scene, '', 0.14, 0.14, {
        id: `customer:${index}:patience`,
        kind: 'status',
        mount: 'billboard',
        border: false,
      });
      mood.object.visible = false;
      this.customers.push({
        model,
        walk: new CartWalk(model.group),
        cart,
        id: -1,
        previous: { x: 0, y: 0 },
        bubble,
        item,
        quantity,
        mood,
      });
    }
  }

  setZoom(value: number): void {
    const zoom = clampCameraZoom(value);
    if (this.camera.zoom === zoom) return;
    this.camera.zoom = zoom;
    this.camera.updateProjectionMatrix();
  }

  resize(): void {
    this.width = Math.max(1, this.host.clientWidth);
    this.height = Math.max(1, this.host.clientHeight);
    const aspect = this.width / this.height;
    // A close following view keeps the miniature world tactile on phone and desktop.
    const span = aspect < 0.8 ? 10.8 : aspect < 1.25 ? 11 : this.height < 460 ? 5 : 11.8;
    this.camera.left = (-span * aspect) / 2;
    this.camera.right = (span * aspect) / 2;
    this.camera.top = span / 2;
    this.camera.bottom = -span / 2;
    this.camera.near = 0.1;
    this.camera.far = 100;
    this.camera.updateProjectionMatrix();
    const ratio =
      import.meta.env.MODE === 'xiaohongshu'
        ? marketPixelRatio(this.width, this.height, window.devicePixelRatio)
        : Math.min(window.devicePixelRatio || 1, this.lowPower ? 1 : 1.5);
    this.renderer.setDrawingBufferSize(this.width, this.height, ratio);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.displays.setCompactLabels(this.width < 620 || this.height < 460);
    this.updateCamera(1000);
  }

  screenPosition(x: number, y: number, elevation = 0): { x: number; y: number; visible: boolean } {
    const projected = toWorld({ x, y }, elevation).project(this.camera);
    return {
      x: ((projected.x + 1) / 2) * this.width,
      y: ((1 - projected.y) / 2) * this.height,
      visible: Math.abs(projected.x) < 1 && Math.abs(projected.y) < 1 && Math.abs(projected.z) < 1,
    };
  }

  screenToWorldInput(input: Vec2): Vec2 {
    return {
      x: input.x * Math.cos(YAW) + input.y * Math.sin(YAW),
      y: -input.x * Math.sin(YAW) + input.y * Math.cos(YAW),
    };
  }

  update(state: GameState, timeMs: number, deltaMs: number, trashProgress = 0): void {
    // Startup resize can frame the default spawn before a real save has loaded.
    if (!this.lastState) this.initialized = false;
    this.lastState = state;
    if (import.meta.env.MODE !== 'xiaohongshu' && this.lowPower !== state.lowPower) {
      this.lowPower = state.lowPower;
      this.resize();
    }
    const style = SHOP_STYLES.find((s) => s.id === state.career.style)!;
    this.applyShopStyle(style.id);
    this.brand?.setText(style.sign, '#ffffff', style.color);
    const signColor = style.id === 'classic' ? '#168a65' : style.color;
    this.entranceSign.setText(
      style.id === 'classic' ? 'ENTRANCE / EXIT' : style.sign,
      '#ffffff',
      signColor,
    );
    this.avaHandoff.group.visible = avaHandoffUnlocked(state);
    this.avaDisplay.visible = state.career.avaOrders.displayPurchased;
    this.comboDisplay.group.visible = state.comboDisplay.purchased;
    if (this.comboDisplay.group.visible) this.comboDisplay.update(breakfastComboStock(state));
    this.updateKitchen(state, timeMs);
    if (this.avaHandoff.group.visible)
      this.avaHandoff.title.setText(
        'Ava delivery table',
        '#ffffff',
        avaOrderReady(state) ? '#28694b' : state.career.avaOrders.active ? '#8c592b' : '#3c725d',
      );
    this.setZoom(state.cameraZoom);
    const dx = state.player.x - this.previousPlayer.x;
    const dy = state.player.y - this.previousPlayer.y;
    const moving = Math.hypot(dx, dy) > 0.03;
    this.player.group.position.copy(toWorld(state.player));
    if (moving) this.player.setFacing(dx, dy);
    const tray = state.hotFood.playerTray;
    this.player.setInventory(tray ? { bread: 1 } : state.inventory);
    this.player.animate(timeMs, moving);
    this.playerCargo.visible =
      !tray && Object.values(state.inventory).some((quantity) => quantity > 0);
    this.playerKitchenTray.group.position.copy(this.playerCargo.position);
    this.playerKitchenTray.update(tray?.dish ?? null, tray?.quantity ?? 0);
    this.previousPlayer = { ...state.player };
    const marker = this.scene.getObjectByName('player-marker')!;
    marker.position.set(this.player.group.position.x, 0.079, this.player.group.position.z);
    this.cashier.group.visible = state.cashier;
    this.cashier.animate(timeMs, false);
    this.cashDisplays.update(state, timeMs);
    for (const lane of staffedCheckoutLanes) {
      const open = state.upgrades[`${lane}Cashier`] > 0;
      let checkout = this.staffedCheckouts[lane];
      if (!checkout && open) {
        const cashier = createCharacter('cashier', checkoutStaffColors[lane]);
        cashier.group.position.copy(toWorld(GAME_CONFIG[`${lane}CashierSpot`]));
        cashier.setFacing(-1, 0);
        this.scene.add(cashier.group);
        checkout = this.staffedCheckouts[lane] = { ...this.drawCheckout(lane), cashier };
      }
      if (!checkout) continue;
      checkout.counter.visible = checkout.cashier.group.visible = checkout.spot.visible = open;
      const progress = state[`${lane}CheckoutProgress`];
      checkout.progress.visible = progress > 0;
      checkout.progress.geometry.setDrawRange(
        0,
        Math.floor(Math.min(1, progress / checkoutDuration(state)) * 64) * 6,
      );
      checkout.label.setText(checkoutSigns[lane], '#ffffff', signColor);
      checkout.cashier.animate(timeMs, false);
    }
    this.ensureCustomerVisuals(state.customers.length);
    for (const id of this.regularGreetings.keys())
      if (!state.customers.some((c) => c.id === id)) this.regularGreetings.delete(id);
    this.customers.forEach((visual, index) => {
      const customer = state.customers[index];
      visual.model.group.visible = Boolean(customer);
      visual.bubble.visible = false;
      visual.mood.object.visible = false;
      if (visual.introduction) visual.introduction.object.visible = false;
      if (!customer) return;
      const regular = customer.regularId
        ? REGULARS.find((r) => r.id === customer.regularId)
        : undefined;
      if (visual.id !== customer.id) {
        visual.id = customer.id;
        visual.walk.reset();
        visual.previous = { x: customer.x, y: customer.y };
        visual.model.setColor(customer.color);
        visual.model.setRegularApron(regular?.apron ?? null);
      }
      const customerDx = customer.x - visual.previous.x;
      const customerDy = customer.y - visual.previous.y;
      const customerMoving = Math.hypot(customerDx, customerDy) > 0.01;
      visual.model.group.position.copy(toWorld(customer));
      if (customerMoving) visual.model.setFacing(customerDx, customerDy);
      else if (customer.state === 'WAITING_FOR_PRODUCT') visual.model.setFacing(0, -1);
      else if (
        customer.state === 'PAYING' ||
        customer.state === 'SECOND_PAYING' ||
        customer.state === 'THIRD_PAYING'
      )
        visual.model.setFacing(1, 0);
      visual.model.setInventory({});
      const pushingCart = !hasReturnedCart(customer);
      visual.cart.group.visible = pushingCart;
      visual.model.setCartPose?.(pushingCart);
      if (pushingCart) {
        visual.cart.setInventory(customer.basket);
        visual.walk.step(Math.hypot(customerDx, customerDy) / 100, deltaMs);
      }
      visual.model.animate(
        timeMs + customer.id * 131,
        customerMoving,
        pushingCart && visual.walk.usingClip,
      );
      visual.previous = { x: customer.x, y: customer.y };
      if (regular) {
        if (
          !this.regularGreetings.has(customer.id) &&
          customer.state === 'ENTERING' &&
          Math.hypot(customer.x - GAME_CONFIG.entrance.x, customer.y - GAME_CONFIG.entrance.y) < 65
        )
          this.regularGreetings.set(customer.id, timeMs + 2600);
        if ((this.regularGreetings.get(customer.id) ?? -1) > timeMs) {
          visual.introduction ??= label(visual.model.group, '', 1.6, 0.22, {
            id: `customer:${index}:regular-intro`,
            kind: 'status',
            mount: 'billboard',
            foreground: '#fff9e9',
            background: '#28664f',
          });
          visual.introduction.setText(`${regular.name} · ${regular.badge}`);
          visual.introduction.object.position.set(0, 1.52, 0);
          visual.introduction.object.visible = true;
        }
      }
      const emoji = customerEmoji(state, customer);
      visual.mood.object.visible = Boolean(emoji);
      visual.mood.object.position.copy(toWorld(customer, 0.91));
      visual.mood.object.scale.set(0.14, 0.14, 1);
      visual.mood.setText(emoji);
      if (['ENTERING', 'MOVING_TO_SHELF', 'WAITING_FOR_PRODUCT'].includes(customer.state)) {
        visual.bubble.visible = true;
        visual.bubble.position.copy(toWorld(customer, 1.18 + Math.sin(timeMs / 500) * 0.025));
        visual.bubble.quaternion.copy(this.camera.quaternion);
        // Missing-stock reactions fit below the item without adding a second bubble.
        visual.mood.object.scale.set(0.12, 0.12, 1);
        visual.mood.object.position
          .set(0, -0.105, 0.15)
          .applyQuaternion(this.camera.quaternion)
          .add(visual.bubble.position);
        const hotDish =
          customer.hotFoodAddOn?.phase === 'planned' ? customer.hotFoodAddOn.dish : null;
        if (hotDish && visual.hotFoodItem?.dish !== hotDish) {
          visual.hotFoodItem?.model.removeFromParent();
          const model = createHotFoodDish(hotDish);
          model.position.set(-0.085, 0.055, 0.12);
          model.scale.setScalar(0.58);
          visual.bubble.add(model);
          visual.hotFoodItem = { dish: hotDish, model };
        }
        if (visual.hotFoodItem) visual.hotFoodItem.model.visible = Boolean(hotDish);
        PRODUCTS.forEach(({ id }) => {
          visual.item[id].visible =
            !hotDish &&
            (id === customer.targetProduct || Boolean(customer.breakfastCombo && id === 'egg'));
        });
        visual.item.egg.position.x = customer.breakfastCombo ? 0.1 : -0.085;
        visual.quantity.object.visible = !customer.breakfastCombo;
        visual.quantity.setText(`×${hotDish ? 1 : Math.max(1, remainingCustomerNeed(customer))}`);
      }
    });
    this.updateCartStation(cartCapacity(state), availableCartCount(state));
    const doorNeeded =
      [state.player, ...state.workers, state.security.thief, state.security.police].some(
        (actor) =>
          actor &&
          Math.hypot(actor.x - GAME_CONFIG.entrance.x, actor.y - GAME_CONFIG.entrance.y) < 145,
      ) ||
      state.customers.some(
        (customer) =>
          ['ENTERING', 'LEAVING'].includes(customer.state) &&
          Math.min(
            Math.hypot(customer.x - GAME_CONFIG.entrance.x, customer.y - GAME_CONFIG.entrance.y),
            Math.hypot(
              customer.x - GAME_CONFIG.entranceOutside.x,
              customer.y - GAME_CONFIG.entranceOutside.y,
            ),
          ) < 145,
      );
    this.storeDoorOpen +=
      (Number(doorNeeded) - this.storeDoorOpen) *
      (1 - Math.exp(-Math.min(100, Math.max(0, deltaMs)) / 120));
    this.storeDoorLeft.position.x = -0.34 - this.storeDoorOpen * 0.62;
    this.storeDoorRight.position.x = 0.34 + this.storeDoorOpen * 0.62;
    this.displays.update(state, timeMs);
    while (this.workers.length < state.workers.length) {
      const model = createCharacter(
        'cashier',
        [0x659ec0, 0xba85b2, 0xe5a44e][this.workers.length % 3],
      );
      this.scene.add(model.group);
      this.workers.push({ model, previous: { ...state.workers[this.workers.length] } });
    }
    this.workers.forEach((visual, index) => {
      const worker = state.workers[index];
      visual.model.group.visible = Boolean(worker);
      if (!worker) return;
      const dx = worker.x - visual.previous.x;
      const dy = worker.y - visual.previous.y;
      const moving = Math.hypot(dx, dy) > 0.01;
      visual.model.group.position.copy(toWorld(worker));
      if (moving) visual.model.setFacing(dx, dy);
      visual.model.setInventory(worker.basket);
      visual.model.animate(timeMs + worker.id * 113, moving);
      visual.previous = { x: worker.x, y: worker.y };
    });
    this.officeDisplays.update(state, timeMs);
    const driveOpen = state.upgrades.driveThrough > 0;
    this.driveArea.visible = driveOpen;
    this.driveSpot.visible = driveOpen;
    this.driveRunner.group.visible = driveOpen && state.upgrades.driveRunner > 0;
    this.driveCashier.group.visible = driveOpen && state.upgrades.driveCashier > 0;
    if (this.driveRunner.group.visible) {
      const runner = state.driveRunner;
      const previous = this.previousDriveRunner ?? runner;
      const dx = runner.x - previous.x;
      const dy = runner.y - previous.y;
      const moving = runner.moving && Math.hypot(dx, dy) > 0.03;
      this.driveRunner.group.position.copy(toWorld(runner));
      if (moving) this.driveRunner.setFacing(dx, dy);
      this.driveRunner.setInventory(runner.basket);
      this.driveRunner.animate(timeMs, moving);
      this.previousDriveRunner = { x: runner.x, y: runner.y };
    }
    this.driveCashier.animate(timeMs, state.driveThroughCheckoutProgress > 0);
    const activeDrive = state.driveThroughOrders.find((order) => order.state !== 'LEAVING');
    this.driveVehicles.forEach((visual, index) => {
      const order = state.driveThroughOrders[index];
      visual.group.visible = driveOpen && Boolean(order);
      visual.board.visible = false;
      if (!order) return;
      visual.group.position.copy(toWorld(order));
      visual.car.visible = order.vehicle === 'car';
      visual.bike.visible = order.vehicle === 'bike';
      if (visual.id !== order.id) {
        visual.id = order.id;
        visual.car.traverse((part) => {
          if (part instanceof Mesh && part.userData.paint) part.material = material(order.color);
        });
      }
      // Only the vehicle at the window needs a detailed order card. Queued
      // vehicles stay visible instead of being buried under overlapping panels.
      if (driveOpen && order === activeDrive && order.state !== 'ARRIVING') {
        visual.board.visible = true;
        visual.board.position.copy(toWorld({ x: order.x + 20, y: order.y + 12 }, 1.32));
        visual.board.quaternion.copy(this.camera.quaternion);
        const products = PRODUCTS.filter(({ id }) => order.requested[id] > 0).slice(0, 3);
        visual.slots.forEach((slot, slotIndex) => {
          const product = products[slotIndex];
          Object.entries(slot.item).forEach(([id, model]) => {
            model.visible = Boolean(product) && id === product.id;
          });
          slot.quantity.object.visible = Boolean(product);
          if (product)
            slot.quantity.setText(
              `${order.delivered[product.id]}/${order.requested[product.id]}`,
              driveThroughRemaining(order, product.id) ? '#17694b' : '#ffffff',
              driveThroughRemaining(order, product.id) ? '#ffffff' : '#168a65',
            );
        });
        visual.status.setText(
          ['READY_TO_PAY', 'PAYING'].includes(order.state) ? 'PAY' : 'ORDER',
          '#ffffff',
          ['READY_TO_PAY', 'PAYING'].includes(order.state) ? '#d58b31' : '#168a65',
        );
      }
    });
    const drivePaying = activeDrive && ['READY_TO_PAY', 'PAYING'].includes(activeDrive.state);
    const driveProgress = drivePaying
      ? state.driveThroughCheckoutProgress / GAME_CONFIG.driveThroughCheckoutTime
      : state.driveThroughHandoffProgress / GAME_CONFIG.driveThroughHandoffTime;
    this.driveProgress.visible = driveOpen && driveProgress > 0;
    this.driveProgress.geometry.setDrawRange(0, Math.floor(Math.min(1, driveProgress) * 64) * 6);
    (this.driveProgress.material as MeshBasicMaterial).color.set(drivePaying ? C.gold : C.green);
    this.driveStatus.setText(
      !activeDrive
        ? 'OPEN'
        : activeDrive.state === 'ARRIVING'
          ? 'ARRIVING'
          : drivePaying
            ? 'PAYMENT'
            : 'LOAD',
      '#ffffff',
      drivePaying ? '#c77e26' : '#168a65',
    );
    const queue = state.customers.filter(
      (customer) => customer.state === 'QUEUEING' || customer.state === 'PAYING',
    );
    const paying = state.customers.some((customer) => customer.state === 'PAYING');
    this.checkoutRing.visible = queue.length > 0 && !state.cashier;
    this.checkoutRing.scale.setScalar(1 + Math.sin(timeMs / 250) * 0.04);
    this.checkoutProgress.visible = paying;
    this.checkoutProgress.geometry.setDrawRange(
      0,
      Math.floor(Math.min(1, state.checkoutProgress / checkoutDuration(state)) * 64) * 6,
    );
    this.checkoutLabel.setText('CHECKOUT', '#ffffff', signColor);
    this.trashProgress.visible = trashProgress > 0;
    this.trashProgress.geometry.setDrawRange(0, Math.floor(Math.min(1, trashProgress) * 64) * 6);
    this.updateTransfers(deltaMs);
    this.updateObjective(state, timeMs);
    this.updateCamera(deltaMs);
    this.renderer.render(this.scene, this.camera);
  }

  showEvent(event: GameEvent): void {
    if (!this.lastState) return;
    if (event.handoff) {
      const { actor, product, action } = event.handoff;
      const index = this.lastState.workers.findIndex((w) => w.id === actor);
      const person = actor === 'player' ? this.player : this.workers[index]?.model;
      const position = actor === 'player' ? this.lastState.player : this.lastState.workers[index];
      if (!position || !person) return;
      const spot = event.handoff.station ?? event;
      person.setFacing(spot.x - position.x, spot.y - position.y);
      person.reach(action);
      const group = createProduce(product);
      group.scale.setScalar(1.3);
      const station = toWorld(spot, event.type === 'harvest' ? 0.45 : 0.72),
        hand = toWorld(position, 0.42);
      const from = action === 'take' ? station : hand,
        to = action === 'take' ? hand : station;
      group.position.copy(from);
      this.scene.add(group);
      this.transfers.push({ group, from, to, elapsed: 0, duration: 350 });
    } else if (event.type === 'money' || event.type === 'upgrade') {
      for (let index = 0; index < 8; index += 1) {
        const group = new Group();
        const coin = disc(group, 0, 0, 0, 0.055, 0.035, event.type === 'money' ? C.gold : C.peach);
        coin.rotation.x = Math.PI / 2;
        const from = toWorld(event, 0.5);
        const angle = (index * Math.PI * 2) / 8;
        const to = from
          .clone()
          .add(new Vector3(Math.cos(angle) * 0.65, -0.4, Math.sin(angle) * 0.65));
        group.position.copy(from);
        this.scene.add(group);
        this.transfers.push({ group, from, to, elapsed: 0, duration: 600 });
      }
    }
  }

  dispose(): void {
    this.player.dispose?.();
    this.customers.forEach(({ walk }) => walk.dispose());
    const geometries = new Set<BufferGeometry>();
    const materials = new Set<Material>();
    const textures = new Set<Texture>();
    this.scene.traverse((object) => {
      if (!('material' in object)) return;
      const mesh = object as Mesh;
      if (mesh instanceof InstancedMesh) mesh.dispose();
      if (mesh.geometry) geometries.add(mesh.geometry);
      const meshMaterials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      meshMaterials.forEach((entry) => {
        materials.add(entry);
        if ('map' in entry && entry.map) textures.add(entry.map as Texture);
      });
    });
    geometries.forEach((entry) => entry.dispose());
    materials.forEach((entry) => entry.dispose());
    textures.forEach((entry) => entry.dispose());
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  private updateCamera(deltaMs: number): void {
    const player = this.lastState
      ? toWorld(this.lastState.player)
      : toWorld(GAME_CONFIG.playerStart);
    const portrait = this.width / this.height < 1.15;
    const target = new Vector3(player.x, 0, player.z - (portrait ? 0.35 : 0.65));
    if (
      this.lastState?.upgrades.driveThrough &&
      Math.hypot(
        this.lastState.player.x - GAME_CONFIG.driveThroughPlayerSpot.x,
        this.lastState.player.y - GAME_CONFIG.driveThroughPlayerSpot.y,
      ) < 120
    ) {
      // Keep the pickup window and its order above the HUD on small screens.
      target.copy(
        toWorld(
          { x: GAME_CONFIG.driveThroughWindow.x + 50, y: GAME_CONFIG.driveThroughWindow.y },
          0.25,
        ),
      );
    }
    if (!this.initialized) {
      this.cameraTarget.copy(target);
      this.initialized = true;
    } else this.cameraTarget.lerp(target, 1 - Math.exp(-Math.min(100, deltaMs) / 260));
    this.camera.position.copy(this.cameraTarget).add(this.cameraOffset);
    this.camera.lookAt(this.cameraTarget);
    this.camera.updateMatrixWorld();
  }

  private updateTransfers(deltaMs: number): void {
    for (let index = this.transfers.length - 1; index >= 0; index -= 1) {
      const transfer = this.transfers[index];
      transfer.elapsed += deltaMs;
      const progress = Math.min(1, transfer.elapsed / transfer.duration);
      transfer.group.position.lerpVectors(transfer.from, transfer.to, progress);
      transfer.group.position.y += Math.sin(progress * Math.PI) * 0.7;
      transfer.group.rotation.y += deltaMs / 150;
      if (progress === 1) {
        this.scene.remove(transfer.group);
        this.transfers.splice(index, 1);
      }
    }
  }

  private updateObjective(state: GameState, timeMs: number): void {
    let destination: Vec2 | undefined;
    if (state.tutorialStep <= 1) destination = PRODUCTS[0].farm;
    else if (state.tutorialStep === 2) destination = shelfStandSpot(PRODUCTS[0], 61);
    else if (state.tutorialStep <= 4) destination = GAME_CONFIG.cashierSpot;
    const uncollected = CASH_POINTS.find(({ id }) => state.cashStacks[id].amount > 0);
    if (uncollected && state.tutorialStep >= 5) destination = uncollected.position;
    if (state.office.vault > 0) destination = OFFICE.vaultCollect;
    if (
      state.security.thief &&
      ['APPROACHING', 'STEALING', 'FLEEING'].includes(state.security.thief.phase)
    )
      destination = state.security.thief;
    this.objective.visible = Boolean(destination);
    if (destination) {
      this.objective.position.copy(toWorld(destination, 1.25 + Math.sin(timeMs / 300) * 0.07));
      this.objective.rotation.y = timeMs / 1000;
    }
  }

  private drawEnvironment(): void {
    block(this.scene, 0, -0.14, 0, 60, 0.2, 60, C.grass, false);
    const path = (x: number, y: number, width: number, depth: number) => {
      const p = toWorld({ x, y });
      block(this.scene, p.x, -0.015, p.z, width / 100, 0.06, depth / 100, 0xe8dfc7);
    };
    path(1100, 1155, 2060, 90);
    // A protected main route: no harvest or machine interaction circles touch it.
    path(1100, 1770, 220, 1240);
    for (const y of [1450, 1740, 2030, 2320]) path(1100, y, 2040, 90);
    path(525, 1770, 90, 1240);
    path(1750, 1770, 100, 1240);
    for (const x of [65, 2225]) {
      for (let y = 1220; y < 2320; y += 70) {
        if ([1450, 1740, 2030, 2320].some((cross) => Math.abs(y - cross) < 70)) continue;
        const p = toWorld({ x, y });
        block(this.scene, p.x, 0.2, p.z, 0.06, 0.4, 0.06, C.cream);
        block(this.scene, p.x, 0.24, p.z + 0.25, 0.045, 0.045, 0.5, C.cream);
      }
    }
    for (const [x, y, scale] of [
      [-900, 250, 1.2],
      [2300, 160, 1.2],
      [2300, 650, 1],
      [-60, 1300, 1],
      [2300, 1900, 1.2],
      [300, 50, 1],
    ]) {
      const tree = createTree();
      tree.position.copy(toWorld({ x, y }));
      tree.scale.setScalar(scale);
      this.scene.add(tree);
    }
  }

  /** Static scenery shares one draw call per material, instead of one per fence, tile, or leaf. */
  private batchStaticWorld(root: Group | Scene = this.scene): void {
    root.updateMatrixWorld(true);
    const batches = new Map<
      string,
      { geometry: BufferGeometry[]; material: Material; castShadow: boolean }
    >();
    const original: Mesh[] = [];
    root.traverse((object) => {
      if (
        !(object instanceof Mesh) ||
        Array.isArray(object.material) ||
        object.material.transparent
      )
        return;
      const key = `${object.material.uuid}:${object.castShadow}`;
      let batch = batches.get(key);
      if (!batch) {
        batch = { geometry: [], material: object.material, castShadow: object.castShadow };
        batches.set(key, batch);
      }
      const geometry = object.geometry.index
        ? object.geometry.toNonIndexed()
        : object.geometry.clone();
      geometry.applyMatrix4(object.matrixWorld);
      batch.geometry.push(geometry);
      original.push(object);
    });
    original.forEach((mesh) => mesh.removeFromParent());
    batches.forEach((batch) => {
      const geometry = mergeGeometries(batch.geometry, false);
      batch.geometry.forEach((part) => part.dispose());
      if (!geometry) return;
      const merged = new Mesh(geometry, batch.material);
      merged.name = 'static-scenery';
      merged.castShadow = false;
      merged.receiveShadow = false;
      root.add(merged);
    });
  }

  private applyShopStyle(style: ShopStyle): void {
    if (this.shopStyle === style) return;
    this.shopStyle = style;
    const colors = SHOP_THEME_PALETTES[style];
    this.shopMaterials.floor.color.setHex(colors.floor);
    this.shopMaterials.grout.color.setHex(colors.grout);
    this.shopMaterials.trim.color.setHex(colors.trim);
    this.shopMaterials.checkout.color.setHex(colors.checkout);
    const classic = style === 'classic';
    this.classicAwning.visible = classic;
    this.entranceSign.object.position.set(0, classic ? 1.46 : 1.36, classic ? 0.56 : 0.66);
    this.entranceSign.object.rotation.x = classic ? 0 : -0.4;
    this.shopThemes.forEach((theme) => (theme.visible = theme.name === `shop-theme-${style}`));
  }

  private drawMarket(): void {
    const bounds = GAME_CONFIG.storeBounds;
    const center = toWorld({
      x: (bounds.left + bounds.right) / 2,
      y: (bounds.top + bounds.bottom) / 2,
    });
    block(this.scene, center.x, -0.015, center.z, 20, 0.12, 9.7, C.cream).name =
      'compact-store-floor';
    block(this.scene, center.x, 0.05, center.z, 19.8, 0.015, 9.5, C.tile).material =
      this.shopMaterials.floor;
    for (let x = 130; x < 2090; x += 55) {
      const p = toWorld({ x, y: 615 });
      block(this.scene, p.x, 0.062, p.z, 0.01, 0.009, 9.45, C.grout, false).material =
        this.shopMaterials.grout;
    }
    for (let y = 150; y < 1090; y += 55) {
      const p = toWorld({ x: 1100, y });
      block(this.scene, p.x, 0.062, p.z, 19.8, 0.009, 0.01, C.grout, false).material =
        this.shopMaterials.grout;
    }
    for (const wall of STORE_WALLS_WITH_OPENING)
      this.drawStoreWall(
        this.scene,
        wall,
        wall.top === 120 ? 0.95 : wall.top === 1090 ? 0.19 : 0.38,
      );
    const sign = this.brandFrame;
    sign.position.copy(toWorld({ x: 1100, y: 137 }, 1.15));
    block(sign, 0, 0, 0, 3.4, 0.45, 0.09, C.green).material = this.shopMaterials.trim;
    const brand = label(sign, 'MINI MARKET', 3.05, 0.34, {
      id: 'store:brand',
      kind: 'brand',
      foreground: '#ffffff',
      mount: 'surface',
    });
    this.brand = brand;
    brand.object.position.set(0, 0, 0.052);
    // Keep the work area and queue visibly distinct without oversized floating signs.
    const checkout = toWorld({ x: 1700, y: 930 });
    block(this.scene, checkout.x, 0.075, checkout.z, 6.2, 0.012, 2.7, 0xe3edd8).material =
      this.shopMaterials.checkout;
    const service = new Group();
    service.position.copy(toWorld(GAME_CONFIG.serviceDoor));
    this.scene.add(service);
    block(service, 0, 0.035, 0, 0.7, 0.025, 1.05, 0xb6d7b8);
  }

  private drawStoreWall(root: Group | Scene, wall: Rect, height: number): void {
    const p = toWorld({ x: (wall.left + wall.right) / 2, y: (wall.top + wall.bottom) / 2 });
    const width = (wall.right - wall.left) / 100;
    const depth = (wall.bottom - wall.top) / 100;
    block(root, p.x, height / 2, p.z, width, height, depth, C.cream);
    block(root, p.x, height, p.z, width, 0.045, depth, C.green).material = this.shopMaterials.trim;
  }

  private drawClosedRear(): Group {
    const group = new Group();
    this.drawStoreWall(group, KITCHEN_REAR_OPENING, 0.95);
    const tree = createTree();
    tree.position.copy(toWorld({ x: 1100, y: 20 }));
    tree.scale.setScalar(1.2);
    group.add(tree);
    this.batchStaticWorld(group);
    this.scene.add(group, this.brandFrame);
    return group;
  }

  private drawKitchen(): NonNullable<WorldRenderer['kitchen']> {
    const group = new Group();
    group.name = 'open-kitchen-annex';
    const shell = new Group();
    const { left, right, top, bottom } = KITCHEN_LAYOUT.bounds;
    const doorway = toWorld({ x: (left + right) / 2, y: (top + bottom + 10) / 2 });
    const depth = (bottom + 10 - top) / 100;
    block(shell, doorway.x, -0.015, doorway.z, (right - left) / 100, 0.12, depth, C.cream);
    block(shell, doorway.x, 0.05, doorway.z, (right - left - 6) / 100, 0.015, depth, 0xe9d8be);
    for (let x = left + 24; x < right - 10; x += 45) {
      const p = toWorld({ x, y: (top + bottom + 10) / 2 });
      block(shell, p.x, 0.061, p.z, 0.012, 0.009, depth, 0xccb897, false);
    }
    for (let y = top + 20; y < bottom; y += 45) {
      const p = toWorld({ x: (left + right) / 2, y });
      block(shell, p.x, 0.061, p.z, (right - left - 6) / 100, 0.009, 0.012, 0xccb897, false);
    }
    for (const [index, wall] of KITCHEN_WALLS.entries())
      this.drawStoreWall(shell, wall, index === 0 ? 0.95 : 0.43);
    const retail = HOT_FOOD_RETAIL_BOUNDS;
    const retailCenter = toWorld({
      x: (retail.left + retail.right) / 2,
      y: (retail.top + retail.bottom) / 2,
    });
    block(
      shell,
      retailCenter.x,
      0.073,
      retailCenter.z,
      (retail.right - retail.left) / 100,
      0.015,
      (retail.bottom - retail.top) / 100,
      0xead29f,
    );
    for (const x of [retail.left + 5, retail.right - 5]) {
      const edge = toWorld({ x, y: (retail.top + retail.bottom) / 2 });
      block(
        shell,
        edge.x,
        0.085,
        edge.z,
        0.025,
        0.008,
        (retail.bottom - retail.top - 9) / 100,
        0xb78850,
      );
    }
    this.batchStaticWorld(shell);
    const retailSign = label(group, 'Hot food', 1.02, 0.26, {
      id: 'hot-food:section',
      kind: 'area',
      mount: 'billboard',
      foreground: '#fff8e8',
      background: '#83533b',
      border: false,
    });
    retailSign.object.position.set(retailCenter.x, 0.34, retailCenter.z + 0.62);
    const kitchenSign = label(group, 'Open kitchen', 1.14, 0.23, {
      id: 'kitchen:area',
      kind: 'area',
      mount: 'billboard',
      foreground: '#fff8e8',
      background: '#526758',
      border: false,
    });
    const kitchenEntrance = toWorld(KITCHEN_LAYOUT.playerSpot);
    kitchenSign.object.position.set(kitchenEntrance.x, 0.36, kitchenEntrance.z);
    const shelves = HOT_FOOD_MENU.map((dish) => {
      const shelf = createHotFoodShelf(dish);
      shelf.group.position.copy(toWorld(HOT_FOOD_SHELVES[dish].position));
      group.add(shelf.group);
      return shelf;
    });
    group.add(shell);
    const stations = HOT_FOOD_MENU.map((dish) => {
      const station = KITCHEN_STATIONS[dish];
      const bench = createKitchenWorkbench(dish);
      bench.group.position.copy(toWorld(station.center));
      const chef = createKitchenChef(dish);
      chef.group.position.copy(toWorld(station.chefSpot));
      group.add(bench.group, chef.group);
      return { dish, bench, chef };
    });
    this.scene.add(group);
    return { group, shelves, stations };
  }

  private updateKitchen(state: GameState, time: number): void {
    const open = state.hotFood.purchased;
    this.closedRear.visible = !open;
    this.brandFrame.position.z = toWorld({
      x: KITCHEN_LAYOUT.playerSpot.x,
      y: open ? KITCHEN_LAYOUT.bounds.top + 16 : 137,
    }).z;
    if (open) this.kitchen ??= this.drawKitchen();
    const kitchen = this.kitchen;
    if (!kitchen) return;
    kitchen.group.visible = open;
    if (!open) return;
    for (const shelf of kitchen.shelves) shelf.update(state);
    for (const { dish, bench, chef } of kitchen.stations) {
      const staff = state.hotFood.chefs[dish];
      const chefProgress = kitchenCookingProgress(state, dish, 'chef');
      const ready =
        state.hotFood.ready[dish] + (dish === 'grilledCorn' ? state.hotFood.reserveCorn : 0);
      chef.group.position.copy(toWorld(staff.position));
      chef.update(time, staff, chefProgress);
      bench.update(
        time,
        chefProgress ?? kitchenCookingProgress(state, dish, 'player'),
        ready,
        chefProgress !== null && dish === 'grilledCorn'
          ? chef.group.getObjectByName('KitchenHandL')
          : undefined,
      );
    }
  }

  private drawTrashBin(): Mesh {
    const bin = new Group();
    bin.position.copy(toWorld(GAME_CONFIG.trash));
    bin.name = 'trash-bin';
    this.scene.add(bin);
    if (!addMarketProp(bin, 'bin')) {
      block(bin, 0, 0.34, 0, 0.52, 0.62, 0.5, C.darkGreen);
      block(bin, 0, 0.68, -0.015, 0.59, 0.1, 0.57, C.green);
      block(bin, 0, 0.75, 0.03, 0.18, 0.08, 0.1, C.cream);
    }
    block(bin, 0, 0.4, 0.258, 0.74, 0.4, 0.025, C.cream);
    const title = label(bin, 'TRASH', 0.68, 0.34, {
      id: 'trash:title',
      kind: 'object',
      mount: 'surface',
      foreground: '#ffffff',
      background: '#117054',
      border: false,
    });
    title.object.position.set(0, 0.4, 0.274);
    const outline = ring(bin, 0.47, C.gold, 0.035);
    outline.position.y = 0.095;
    const progress = ring(bin, 0.4, C.peach, 0.065);
    progress.position.y = 0.102;
    progress.visible = false;
    return progress;
  }

  private drawStoreEntrance(): { left: Group; right: Group; sign: WorldLabel; awning: Mesh } {
    const entrance = new Group();
    entrance.name = 'store-entrance';
    entrance.position.copy(toWorld(GAME_CONFIG.entrance));
    this.scene.add(entrance);
    block(entrance, 0, 0.035, 0.2, 1.65, 0.04, 0.7, C.green).material = this.shopMaterials.trim;
    [-0.9, 0.9].forEach((x) => block(entrance, x, 0.7, 0, 0.14, 1.4, 0.18, C.cream));
    block(entrance, 0, 1.45, 0, 1.94, 0.23, 0.22, C.green).material = this.shopMaterials.trim;
    const awning =
      addMarketProp(entrance, 'awning') ??
      block(entrance, 0, 1.53, 0.22, 2.18, 0.12, 0.65, C.green);
    const sign = label(entrance, 'ENTRANCE / EXIT', 1.85, 0.25, {
      id: 'store:entrance',
      kind: 'area',
      foreground: '#ffffff',
      background: '#168a65',
      mount: 'surface',
      border: false,
    });
    sign.object.position.set(0, 1.46, 0.56);
    const left = new Group();
    const right = new Group();
    entrance.add(left, right);
    for (const [index, door] of [left, right].entries()) {
      door.position.set(index ? 0.34 : -0.34, 0.7, 0);
      door.name = index ? 'store-door:right' : 'store-door:left';
      const glass = block(door, 0, 0, 0, 0.65, 1.2, 0.035, 0xa5d8df);
      glass.material = new MeshBasicMaterial({
        color: 0x91cdd6,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      });
      for (const x of [-0.31, 0.31])
        block(door, x, 0, 0, 0.025, 1.2, 0.055, C.green).material = this.shopMaterials.trim;
      for (const y of [-0.6, 0.6])
        block(door, 0, y, 0, 0.65, 0.035, 0.055, C.green).material = this.shopMaterials.trim;
      block(door, index ? -0.23 : 0.23, 0, 0.045, 0.035, 0.28, 0.035, C.gold);
    }
    return { left, right, sign, awning };
  }

  private drawCartStation(): (total: number, available: number) => void {
    const station = new Group();
    station.name = 'cart-station';
    this.scene.add(station);
    const floor = block(station, 0, 0.024, 0, 1, 0.048, 1, C.cream);
    floor.name = 'cart-parking-floor';
    const rails = [-1, 1].map((side) => block(station, side, 0.17, 0, 0.045, 0.3, 1, C.green));
    const sign = block(station, 0, 0.58, 0, 1, 0.3, 0.052, C.green);
    const signPost = block(station, 0, 0.29, 0, 0.05, 0.5, 0.05, C.darkGreen);
    const count = label(station, '', 1, 0.25, {
      id: 'store:carts:count',
      kind: 'status',
      mount: 'surface',
      foreground: '#17694b',
      background: '#ffffff',
      border: false,
    });
    const carts: Group[] = [];
    let currentCapacity = 0;
    let currentAvailable = -1;
    return (total, available) => {
      if (total === currentCapacity && available === currentAvailable) return;
      if (total !== currentCapacity) {
        const layout = cartRackLayout(total);
        station.position.copy(toWorld(cartRackCenter(layout)));
        const width = layout.width / 100;
        const depth = layout.depth / 100;
        floor.scale.x = width;
        floor.scale.z = depth;
        rails.forEach((rail, index) => {
          rail.position.x = (index ? 1 : -1) * (width / 2 - 0.025);
          rail.scale.z = depth;
        });
        sign.scale.x = width;
        const signZ = -depth / 2 + 0.035;
        sign.position.z = signPost.position.z = signZ;
        count.object.position.set(0, sign.position.y, signZ + 0.03);
        count.object.scale.x = width - 0.11;
        const slots = Math.min(total, layout.slots);
        while (carts.length < slots) {
          const cart = createShoppingCart(`cart-station:${carts.length}`).group;
          cart.scale.setScalar(0.3);
          station.add(cart);
          carts.push(cart);
        }
        carts.forEach((cart, index) => {
          const offset = cartRackOffset(layout, index);
          cart.position.set(offset.x / 100, 0.048, offset.y / 100);
        });
      }
      count.setText(
        `CARTS ${available}/${total}`,
        available ? '#17694b' : '#ffffff',
        available ? '#ffffff' : '#cc765e',
      );
      carts.forEach((cart, index) => {
        cart.visible = index < available;
      });
      currentCapacity = total;
      currentAvailable = available;
    };
  }

  private drawDriveThrough(): {
    area: Group;
    spot: Group;
    progress: Mesh;
    status: WorldLabel;
    runner: CharacterModel;
    cashier: CharacterModel;
  } {
    const area = new Group();
    area.position.copy(toWorld(GAME_CONFIG.driveThroughWindow));
    area.name = 'drive-through';
    this.scene.add(area);
    const laneZ = (GAME_CONFIG.driveThroughVehicleSpot.y - GAME_CONFIG.driveThroughWindow.y) / 100;
    // Continue beyond the camera on both sides so cars enter and leave on a road,
    // rather than appearing on the ends of a small floating asphalt slab.
    const roadStart = GAME_CONFIG.driveThroughRoadStartX;
    const roadEnd = GAME_CONFIG.driveThroughRoadEndX;
    const roadCenter = (roadStart + roadEnd - 2 * GAME_CONFIG.driveThroughWindow.x) / 200;
    const roadLength = (roadEnd - roadStart) / 100;
    block(area, roadCenter, 0.009, laneZ, roadLength, 0.025, 1.48, 0xb5c5ac).name =
      'drive-through:shoulder';
    block(area, roadCenter, 0.031, laneZ, roadLength, 0.05, 1.2, 0x62726c).name =
      'drive-through:lane';
    block(area, roadCenter, 0.066, laneZ - 0.61, roadLength, 0.07, 0.08, C.cream).name =
      'drive-through:curb';
    block(area, roadCenter, 0.059, laneZ + 0.56, roadLength, 0.014, 0.035, C.cream);
    // A marked pickup bay aligns with the only place where a vehicle stops.
    [laneZ - 0.47, laneZ + 0.47].forEach((edge) =>
      block(area, 1.16, 0.061, edge, 1.08, 0.016, 0.035, C.gold),
    );
    block(area, 0.61, 0.062, laneZ, 0.045, 0.018, 0.94, C.cream);
    // Sparse painted arrows show the one-way flow without adding more signs.
    [3.35, 6.15].forEach((x) => {
      block(area, x + 0.06, 0.062, laneZ, 0.42, 0.016, 0.045, C.cream);
      const upper = block(area, x - 0.15, 0.062, laneZ - 0.085, 0.27, 0.016, 0.045, C.cream);
      const lower = block(area, x - 0.15, 0.062, laneZ + 0.085, 0.27, 0.016, 0.045, C.cream);
      upper.rotation.y = 0.58;
      lower.rotation.y = -0.58;
    });
    block(area, -0.08, 0.025, -0.13, 1.15, 0.05, 1.2, C.tile);
    block(area, 0, 0.44, 0, 0.54, 0.82, 0.76, C.green);
    block(area, 0, 0.88, 0, 0.66, 0.09, 0.86, C.cream);
    block(area, 0.05, 0.92, -0.17, 0.3, 0.1, 0.26, 0x656e61);
    block(area, 0, 1.22, -0.25, 1.38, 0.33, 0.07, C.green).name = 'drive-through:sign';
    [-0.52, 0.52].forEach((x) => block(area, x, 0.99, -0.25, 0.045, 0.3, 0.045, C.green));
    const title = label(area, 'DRIVE-THRU', 1.23, 0.27, {
      id: 'drive-through:title',
      kind: 'area',
      foreground: '#ffffff',
      background: '#168a65',
      mount: 'surface',
      border: false,
    });
    title.object.position.set(0, 1.22, -0.209);
    block(area, 0, 0.57, 0.397, 1.0, 0.28, 0.04, C.green);
    const status = label(area, 'OPEN', 0.95, 0.25, {
      id: 'drive-through:status',
      kind: 'action',
      foreground: '#ffffff',
      background: '#168a65',
      mount: 'surface',
      border: false,
    });
    status.object.position.set(0, 0.57, 0.423);
    const playerSpot = new Group();
    playerSpot.position.copy(toWorld(GAME_CONFIG.driveThroughPlayerSpot));
    this.scene.add(playerSpot);
    const outline = ring(playerSpot, 0.36, C.gold, 0.04);
    outline.name = 'drive-through-player-spot';
    outline.position.y = 0.095;
    const progress = ring(playerSpot, 0.43, C.green, 0.065);
    progress.position.y = 0.102;
    progress.visible = false;
    const runner = createCharacter('cashier', 0x659ec0);
    runner.group.position.copy(toWorld(GAME_CONFIG.driveThroughRunnerSpot));
    runner.group.visible = false;
    runner.setFacing(1, 0);
    runner.group.name = 'drive-through-runner';
    this.scene.add(runner.group);
    const cashier = createCharacter('cashier', C.peach);
    cashier.group.position.copy(
      toWorld({ x: GAME_CONFIG.driveThroughWindow.x, y: GAME_CONFIG.driveThroughWindow.y - 55 }),
    );
    cashier.group.visible = false;
    cashier.setFacing(1, 0);
    cashier.group.name = 'drive-through-cashier';
    this.scene.add(cashier.group);
    area.visible = false;
    playerSpot.visible = false;
    return { area, spot: playerSpot, progress, status, runner, cashier };
  }

  private createDriveVehicle(index: number): DriveVehicleVisual {
    const group = new Group();
    group.name = `drive:${index}:vehicle`;
    group.visible = false;
    group.scale.setScalar(0.82);
    this.scene.add(group);
    const car = new Group();
    car.name = `drive:${index}:car`;
    group.add(car);
    const shell = addMarketProp(car, 'car_paint');
    if (shell) {
      shell.userData.paint = true;
      shell.material = material(0xe7775e);
      addMarketProp(car, 'car_trim');
    } else {
      block(car, 0, 0.32, 0, 1.05, 0.38, 0.62, 0xe7775e).userData.paint = true;
      block(car, -0.05, 0.59, 0, 0.58, 0.25, 0.54, 0xe7775e).userData.paint = true;
      [-0.28, 0.28].forEach((z) => {
        block(car, -0.05, 0.61, z, 0.42, 0.16, 0.025, 0xb9e2df);
        block(car, -0.06, 0.61, z, 0.025, 0.17, 0.03, 0x48534c);
        [-0.35, 0.35].forEach((x) => {
          const wheel = disc(car, x, 0.16, z * 1.14, 0.14, 0.08, 0x48534c);
          wheel.rotation.x = Math.PI / 2;
        });
      });
      [-0.2, 0.2].forEach((z) => block(car, -0.53, 0.36, z, 0.025, 0.09, 0.12, C.cream));
      block(car, 0.248, 0.6, 0, 0.025, 0.15, 0.42, 0xb9e2df);
      block(car, -0.347, 0.6, 0, 0.025, 0.15, 0.42, 0xb9e2df);
    }
    const bike = new Group();
    bike.name = `drive:${index}:bike`;
    group.add(bike);
    if (!addMarketProp(bike, 'bike')) {
      [-0.28, 0.28].forEach((x) => {
        const wheel = disc(bike, x, 0.16, 0, 0.17, 0.045, 0x48534c);
        wheel.rotation.x = Math.PI / 2;
      });
      block(bike, 0, 0.3, 0, 0.62, 0.08, 0.08, 0x5f9fc4);
      block(bike, 0.12, 0.48, 0, 0.12, 0.34, 0.12, 0x5f9fc4);
      block(bike, 0.08, 0.6, 0, 0.2, 0.27, 0.22, C.peach);
      block(bike, -0.22, 0.48, 0, 0.045, 0.2, 0.27, 0x48534c);
      sphere(bike, 0.08, 0.83, 0, 0.12, C.cream);
      sphere(bike, 0.08, 0.9, 0, 0.125, 0x5f9fc4);
    }
    const board = new Group();
    board.name = `drive:${index}:order`;
    block(board, 0, 0, 0, 1.34, 0.67, 0.055, C.white);
    const status = label(board, 'ORDER', 0.48, 0.17, {
      id: `drive:${index}:status`,
      kind: 'status',
      foreground: '#ffffff',
      background: '#168a65',
      mount: 'surface',
      border: false,
    });
    status.object.position.set(0, 0.255, 0.04);
    const slots = [-0.42, 0, 0.42].map((x, slotIndex) => {
      const item = Object.fromEntries(PRODUCTS.map(({ id }) => [id, createProduce(id)])) as Record<
        ProductId,
        Group
      >;
      Object.entries(item).forEach(([id, produce]) => {
        produce.name = `drive:${index}:item:${slotIndex}:${id}`;
        produce.scale.setScalar(0.56);
        produce.position.set(x, 0.03, 0.07);
        produce.visible = false;
        board.add(produce);
      });
      const quantity = label(board, '0/0', 0.34, 0.16, {
        id: `drive:${index}:quantity:${slotIndex}`,
        kind: 'status',
        foreground: '#17694b',
        background: '#ffffff',
        mount: 'surface',
        border: false,
      });
      quantity.object.position.set(x, -0.225, 0.045);
      return { item, quantity };
    });
    board.visible = false;
    this.scene.add(board);
    return { group, car, bike, board, status, id: -1, slots };
  }

  private drawCheckout(lane: 'first' | StaffedCheckoutLane = 'first'): CheckoutVisual {
    const counter = new Group();
    counter.name = lane === 'first' ? 'checkout-counter' : `${lane}-checkout`;
    counter.position.copy(
      toWorld(lane === 'first' ? GAME_CONFIG.checkout : GAME_CONFIG[`${lane}Checkout`]),
    );
    this.scene.add(counter);
    if (!addMarketProp(counter, 'till')) {
      block(counter, 0, 0.35, -0.08, 0.68, 0.69, 0.84, C.green);
      block(counter, 0, 0.74, -0.08, 0.81, 0.12, 0.95, C.cream);
      block(counter, 0, 0.812, 0.11, 0.56, 0.035, 0.43, 0x656e61);
      block(counter, 0.1, 0.84, -0.29, 0.37, 0.09, 0.27, C.peach);
      const screen = block(counter, 0.13, 0.985, -0.33, 0.09, 0.25, 0.27, 0x286856);
      screen.rotation.z = -0.2;
      block(counter, 0.185, 0.99, -0.33, 0.015, 0.16, 0.2, 0xb0f0bd);
    }
    block(counter, 0, 1.22, -0.2, 1.14, 0.32, 0.07, C.green).material = this.shopMaterials.trim;
    const checkoutLabel = label(counter, checkoutSigns[lane], 1, 0.27, {
      id: lane === 'first' ? 'checkout:title' : `checkout:${lane}:title`,
      kind: 'object',
      foreground: '#ffffff',
      background: '#168a65',
      mount: 'surface',
      border: false,
    });
    checkoutLabel.object.position.set(0, 1.22, -0.16);
    const spot = new Group();
    const ringPosition =
      lane === 'first'
        ? GAME_CONFIG.cashierSpot
        : lane === 'second'
          ? GAME_CONFIG.secondCashierSpot
          : GAME_CONFIG.thirdQueueStart;
    spot.position.copy(toWorld(ringPosition));
    this.scene.add(spot);
    const highlight = ring(spot, 0.34, C.gold, 0.045);
    highlight.position.y = 0.095;
    highlight.visible = lane === 'first';
    const progress = ring(spot, 0.4, C.green, 0.064);
    progress.name = `checkout:${lane}:progress`;
    progress.position.y = 0.102;
    if (lane === 'third') block(spot, 0, 0.074, 0, 0.34, 0.014, 0.065, 0xd1c8ad);
    for (let index = 0; index < (lane === 'first' ? GAME_CONFIG.customerMax : 0); index += 1) {
      const point = toWorld(queuePosition(index));
      block(this.scene, point.x, 0.077, point.z, 0.27, 0.012, 0.055, 0xd1c8ad);
    }
    return { ring: highlight, progress, label: checkoutLabel, counter, spot };
  }
}
