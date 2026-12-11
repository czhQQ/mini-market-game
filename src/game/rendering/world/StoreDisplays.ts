import {
  CircleGeometry,
  BoxGeometry,
  InstancedMesh,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Vector3,
} from 'three';
import type { Scene } from 'three';
import { GAME_CONFIG } from '../../data/gameConfig';
import { FISH_BANK, FISH_TANK, fisheryUnlocked } from '../../data/fishery';
import {
  PRODUCTS,
  plotCount,
  plotPosition,
  productById,
  shelfBuilt,
  displayKind,
} from '../../data/products';
import { MACHINES, machineDuration } from '../../data/machines';
import { SHELF_COLUMNS, shelfRows, upgradeById } from '../../data/upgrades';
import {
  farmStandSpot,
  machineStandSpot,
  shelfStandSpot,
  STAND_SPOT_RADIUS,
} from '../../data/standSpots';
import type {
  GameState,
  MachineDefinition,
  MachineId,
  ProductDefinition,
  ProductId,
  ShopStyle,
  Vec2,
} from '../../types';
import { createChicken, createCow, createProduce } from '../Models';
import { addMarketProp, marketInstances } from '../MarketArt';
import { itemCount, uncommittedItems } from '../../systems/InventorySystem';
import { SHOP_THEME_PALETTES } from '../shopThemes';
import { block, disc, label, material, PALETTE as C, ring, sphere } from './WorldKit';
import type { WorldLabel } from './WorldKit';
import { FisheryDisplays } from './FisheryDisplays';

const point = (x: number, y: number, height = 0) =>
  new Vector3((x - 640) / 100, height, (y - 390) / 100);
const standFillGeometry = new CircleGeometry(0.16, 32);
interface StandVisual {
  group: Group;
  outline: Mesh;
  fill: Mesh;
  position: Vec2;
}
interface PlotVisual {
  group: Group;
  live: Group;
  marker: Group;
  products: Group[];
  ready: WorldLabel;
  progress: Mesh;
  chicken?: Group;
  bees?: Group[];
  stand: StandVisual;
}
interface ProductVisual {
  shelf: Group;
  stand: StandVisual;
  items: Group[];
  stock?: InstancedMesh;
  dividers?: InstancedMesh;
  count: WorldLabel;
  title: WorldLabel;
  rows: Group[];
  back: Mesh;
  header: Mesh;
  sides: Mesh[];
  rowCount: number;
  farmSign?: Group;
  plots: PlotVisual[];
}
interface MachineVisual {
  root: Group;
  stand: StandVisual;
  body: Group;
  locked: Group;
  status: WorldLabel;
  level: WorldLabel;
  progress: Mesh;
  rotor: Group;
  input: Group[];
  output: Group[];
}

/** Each display corresponds directly to a simulation shelf, plot, or machine. */
export class StoreDisplays {
  private readonly products = new Map<ProductId, ProductVisual>();
  private readonly machines = new Map<MachineId, MachineVisual>();
  private readonly yards: { floor: Group; product: ProductDefinition }[] = [];
  private fishery?: { displays: FisheryDisplays; bank: StandVisual; tank: StandVisual };
  private readonly shelfPanels = material(C.cream).clone();
  private readonly shelfTrim = material(C.green).clone();
  private shopStyle: ShopStyle = 'classic';
  private stockBackground = '#168a65';
  private compactLabels = false;

  constructor(private readonly scene: Scene) {
    PRODUCTS.filter((p) => !p.buildOnPurchase).forEach((p) => this.createProduct(p));
    MACHINES.filter((m) => !productById(m.output)!.buildOnPurchase).forEach((m) =>
      this.createMachine(m),
    );
  }

  setCompactLabels(compact: boolean): void {
    this.compactLabels = compact;
  }

  update(state: GameState, time: number): void {
    if (state.career.style !== this.shopStyle) {
      this.shopStyle = state.career.style;
      const colors = SHOP_THEME_PALETTES[this.shopStyle];
      this.shelfPanels.color.setHex(colors.shelfPanel);
      this.shelfTrim.color.setHex(colors.shelf);
      this.stockBackground =
        this.shopStyle === 'classic' ? '#168a65' : `#${colors.trim.toString(16)}`;
    }
    const playerHasRoom = itemCount(state.inventory) < state.inventoryCapacity;
    this.yards.forEach(({ floor, product }) => {
      floor.visible = shelfBuilt(state, product);
    });
    const seafood = fisheryUnlocked(state);
    if (seafood && !this.fishery) {
      this.fishery = {
        displays: new FisheryDisplays(this.scene),
        bank: this.createStand('fishery-bank', FISH_BANK),
        tank: this.createStand('fishery-tank', shelfStandSpot(productById('fish')!)),
      };
    }
    if (this.fishery) {
      this.fishery.displays.update(state, time, seafood);
      this.updateStand(
        this.fishery.bank,
        seafood && state.farms.fish.ready > 0 && playerHasRoom,
        state.player,
        FISH_BANK,
        55,
      );
      this.updateStand(
        this.fishery.tank,
        seafood &&
          uncommittedItems(state, 'fish') > 0 &&
          state.shelves.fish < state.shelfCapacities.fish,
        state.player,
        FISH_TANK,
        GAME_CONFIG.interactionRadius,
      );
    }
    PRODUCTS.forEach((product) => {
      if (product.id === 'fish') return;
      const areaOpen = shelfBuilt(state, product);
      if (!this.products.has(product.id)) {
        if (!areaOpen) return;
        this.createProduct(product);
      }
      const visual = this.products.get(product.id)!;
      const unlocked = state.unlockedProducts.includes(product.id);
      visual.shelf.visible = areaOpen;
      if (areaOpen) this.resizeShelf(visual, product, shelfRows(state.upgrades.shelf));
      this.updateStand(
        visual.stand,
        areaOpen &&
          unlocked &&
          uncommittedItems(state, product.id) > 0 &&
          state.shelves[product.id] < state.shelfCapacities[product.id],
        state.player,
        product.shelf,
        GAME_CONFIG.interactionRadius,
      );
      visual.items.forEach((item, index) => {
        item.visible = unlocked && index < state.shelves[product.id];
      });
      if (visual.stock)
        visual.stock.count = unlocked
          ? Math.min(visual.rowCount * SHELF_COLUMNS, state.shelves[product.id])
          : 0;
      visual.count.setText(
        unlocked ? `${state.shelves[product.id]}/${state.shelfCapacities[product.id]}` : 'LOCKED',
        unlocked ? '#ffffff' : '#59675e',
        unlocked ? this.stockBackground : '#f0f2e6',
      );
      if (visual.farmSign)
        visual.farmSign.visible = areaOpen && (!this.compactLabels || product.id === 'honey');
      const owned = plotCount(state, product.id);
      visual.plots.forEach((plot, index) => {
        const active = index < owned;
        plot.group.visible = areaOpen;
        plot.live.visible = active;
        plot.marker.visible = !active;
        const data = state.farms[product.id].plots[index];
        const ready = data?.ready ?? 0;
        this.updateStand(
          plot.stand,
          active && ready > 0 && playerHasRoom,
          state.player,
          plotPosition(product.id, index),
          55,
        );
        plot.products.forEach((item, itemIndex) => {
          item.visible = itemIndex < ready;
        });
        plot.ready.object.visible = active && ready > 0;
        if (ready) plot.ready.setText(String(ready), '#18754f', '#fffbe9');
        const progress =
          ready >= GAME_CONFIG.farmCapacity ? 1 : (data?.elapsed ?? 0) / product.productionTime;
        plot.progress.scale.x = Math.max(0.003, Math.min(1, progress) * 0.35);
        plot.progress.position.x = -0.175 + Math.min(1, progress) * 0.175;
        if (plot.chicken) plot.chicken.rotation.y = Math.sin(time / 1500 + index * 2) * 0.5;
        plot.bees?.forEach((bee, beeIndex) => {
          const flight = time / 630 + beeIndex * Math.PI;
          bee.position.set(
            Math.cos(flight) * 0.35,
            0.65 + Math.sin(2 * flight) * 0.07,
            Math.sin(flight) * 0.19 - 0.05,
          );
          bee.rotation.y = flight;
        });
      });
    });
    MACHINES.forEach((machine) => {
      const level = state.upgrades[machine.upgrade];
      if (!this.machines.has(machine.id)) {
        if (!level) return;
        this.createMachine(machine);
      }
      const visual = this.machines.get(machine.id)!;
      const data = state.machines[machine.id];
      visual.root.visible = shelfBuilt(state, productById(machine.output)!);
      this.updateStand(
        visual.stand,
        state.upgrades.expansion >= machine.area &&
          level > 0 &&
          ((uncommittedItems(state, machine.input) > 0 && data.input < machine.bufferCapacity) ||
            (data.output > 0 && playerHasRoom)),
        state.player,
        machine.position,
        GAME_CONFIG.interactionRadius,
      );
      visual.body.visible = level > 0;
      visual.locked.visible = level === 0;
      visual.level.setText(
        `LV${level} · ${level * 2}/BATCH`,
        '#ffffff',
        machine.id === 'paste' ? '#cc765e' : machine.id === 'coffee' ? '#8b654b' : '#6daeb9',
      );
      visual.status.setText(
        data.processing
          ? `MAKING ${data.processing}`
          : data.output
            ? `${data.output} READY`
            : `ADD ${machine.input.toUpperCase()}`,
        '#1d6e51',
        '#fff9e9',
      );
      visual.progress.visible = data.processing > 0;
      visual.progress.geometry.setDrawRange(
        0,
        Math.floor(Math.min(1, data.elapsed / machineDuration(state, machine)) * 64) * 6,
      );
      if (data.processing) visual.rotor.rotation.z = time / 250;
      visual.input.forEach((item, index) => {
        item.visible = index < data.input;
      });
      visual.output.forEach((item, index) => {
        item.visible = index < data.output;
      });
    });
  }

  private createStand(id: string, position: Vec2): StandVisual {
    const group = new Group();
    group.name = `stand-spot-${id}`;
    group.position.copy(point(position.x, position.y));
    group.visible = false;
    this.scene.add(group);
    const fill = new Mesh(
      standFillGeometry,
      new MeshBasicMaterial({ color: C.gold, transparent: true, opacity: 0.25, depthWrite: false }),
    );
    fill.rotation.x = -Math.PI / 2;
    fill.position.y = 0.086;
    fill.renderOrder = 1;
    group.add(fill);
    const outline = ring(group, STAND_SPOT_RADIUS / 100, C.gold, 0.043);
    outline.name = `${group.name}:outline`;
    outline.position.y = 0.095;
    block(group, -0.037, 0.091, -0.024, 0.035, 0.008, 0.075, C.white).rotation.y = -0.2;
    block(group, 0.037, 0.091, 0.024, 0.035, 0.008, 0.075, C.white).rotation.y = 0.2;
    return { group, outline, fill, position };
  }

  private updateStand(
    stand: StandVisual,
    usable: boolean,
    player: Vec2,
    target: Vec2,
    reach: number,
  ): void {
    stand.group.visible =
      usable && Math.hypot(player.x - stand.position.x, player.y - stand.position.y) < 400;
    if (!stand.group.visible) return;
    const inRange = Math.hypot(player.x - target.x, player.y - target.y) <= reach;
    const color = inRange ? C.green : C.gold;
    (stand.outline.material as MeshBasicMaterial).color.setHex(color);
    (stand.fill.material as MeshBasicMaterial).color.setHex(color);
  }

  private createProduct(product: ProductDefinition): void {
    const shelf = new Group();
    shelf.name = `shelf-${product.id}`;
    shelf.position.copy(point(product.shelf.x, product.shelf.y));
    const kind = displayKind(product.id);
    shelf.userData.displayKind = kind;
    const facing = product.shelf.facing;
    shelf.rotation.y = facing === 'east' ? Math.PI / 2 : facing === 'west' ? -Math.PI / 2 : 0;
    this.scene.add(shelf);
    const stand = this.createStand(`shelf-${product.id}`, shelfStandSpot(product));
    if (!addMarketProp(shelf, 'shelf_base'))
      block(shelf, 0, 0.14, 0, 1.46, 0.2, 0.72, C.green).material = this.shelfTrim;
    const back = block(shelf, 0, 0.54, -0.4, 1.44, 0.9, 0.075, C.cream);
    const header = block(shelf, 0, 1.14, -0.4, 1.44, 0.28, 0.075, C.cream);
    const sides = [-0.68, 0.68].map((x) =>
      block(shelf, x, 0.49, -0.015, 0.075, 0.84, 0.81, C.cream),
    );
    for (const panel of [back, header, ...sides]) panel.material = this.shelfPanels;
    if (kind !== 'pantry') {
      block(
        shelf,
        0,
        0.3,
        0,
        1.44,
        0.35,
        0.75,
        kind === 'chilled' ? 0x87b7bf : kind === 'heated' ? 0x616f69 : C.wood,
      );
      if (kind === 'chilled' || kind === 'heated') {
        const glass = block(
          shelf,
          0,
          kind === 'chilled' ? 1.04 : 0.77,
          -0.02,
          1.43,
          0.025,
          0.75,
          C.white,
        );
        glass.material = new MeshStandardMaterial({
          color: 0xc8edf1,
          transparent: true,
          opacity: 0.16,
          roughness: 0.25,
          depthWrite: false,
        });
        glass.name = kind + '-display-cover';
        for (const x of [-0.7, 0.7])
          block(
            shelf,
            x,
            kind === 'chilled' ? 0.74 : 0.64,
            -0.3,
            0.025,
            kind === 'chilled' ? 0.6 : 0.35,
            0.025,
            0x9eafb0,
          );
        if (kind === 'heated') {
          block(shelf, 0, 0.76, -0.28, 1.2, 0.035, 0.08, 0xf1ae54).name = 'warming-lamp';
          for (const x of [-0.12, 0.12])
            disc(shelf, x, 0.31, 0.39, 0.028, 0.015, 0xe99849).rotation.x = Math.PI / 2;
        }
      }
    }
    const items: Group[] = [];
    const name = label(shelf, product.plural.toUpperCase(), 1.4, 0.27, {
      id: `shelf:${product.id}:title`,
      kind: 'object',
      mount: 'surface',
      foreground: '#246b50',
      background: '#fff9e7',
    });
    name.object.position.set(0, 1.14, -0.355);
    if (facing) {
      header.rotation.x = -Math.PI / 3;
      name.object.rotation.x = header.rotation.x;
      name.object.position.z = header.position.z + 0.026;
    }
    // A forward, angled stock plate stays readable from the overhead camera.
    const stockPlate = new Group();
    stockPlate.position.set(0, 0.28, 0.53);
    stockPlate.rotation.x = facing ? -Math.PI / 3 : -0.55;
    shelf.add(stockPlate);
    block(stockPlate, 0, 0, 0, 0.85, 0.28, 0.025, C.green).material = this.shelfTrim;
    const count = label(stockPlate, '0/12', 0.76, 0.25, {
      id: `shelf:${product.id}:count`,
      kind: 'status',
      mount: 'surface',
      foreground: '#ffffff',
      background: '#168a65',
      border: false,
    });
    count.object.position.set(0, 0, 0.016);
    let farmSign: Group | undefined;
    const plots: PlotVisual[] = [];
    if (product.kind === 'farm') {
      this.createFarmYard(product);
      const farmNames: Partial<Record<ProductId, string>> = {
        tomato: 'TOMATO FARM',
        egg: 'CHICKEN COOP',
        corn: 'CORN FIELD',
        coffee: 'COFFEE GROVE',
        carrot: 'CARROT PATCH',
        milk: 'DAIRY COWS',
        strawberry: 'STRAWBERRY BEDS',
        wheat: 'WHEAT FIELD',
        honey: 'Beehive',
      };
      farmSign = new Group();
      farmSign.name = `farm-sign-${product.id}`;
      farmSign.position.copy(point(product.farm.x, product.farm.y - 72));
      this.scene.add(farmSign);
      const signWidth = product.id === 'honey' ? 1.05 : 1.6;
      block(farmSign, 0, 0.51, 0, signWidth, 0.24, 0.055, C.green);
      block(farmSign, 0, 0.25, 0, 0.045, 0.42, 0.045, C.green);
      const farmTitle = label(
        farmSign,
        farmNames[product.id] ?? product.plural,
        signWidth - 0.12,
        0.16,
        {
          id: `farm:${product.id}:title`,
          kind: 'area',
          mount: 'surface',
          foreground: '#ffffff',
          border: false,
        },
      );
      farmTitle.object.position.set(0, 0.51, 0.031);
      for (let index = 0; index < product.maxPlots; index += 1)
        plots.push(this.createPlot(product, index));
    }
    const flatDisplay = kind !== 'pantry' && kind !== 'chilled';
    const dividers = flatDisplay
      ? new InstancedMesh(
          new BoxGeometry(1, 1, 1),
          material(kind === 'heated' ? 0xa4b7b0 : 0xc3915d),
          5 * shelfRows(upgradeById('shelf').maxLevel),
        )
      : undefined;
    if (dividers) {
      dividers.name = 'display-bin-dividers';
      shelf.add(dividers);
    }
    const visual: ProductVisual = {
      dividers,
      shelf,
      stand,
      items,
      stock: marketInstances(product.id, shelfRows(upgradeById('shelf').maxLevel) * SHELF_COLUMNS),
      count,
      plots,
      farmSign,
      title: name,
      back,
      header,
      sides,
      rows: [],
      rowCount: 0,
    };
    if (visual.stock) {
      visual.stock.name = 'blender:stock:' + product.id;
      shelf.add(visual.stock);
    }
    this.resizeShelf(visual, product, 3);
    this.products.set(product.id, visual);
  }

  /** Add rows only when purchased, reusing the same footprint, models, and labels. */
  private resizeShelf(visual: ProductVisual, product: ProductDefinition, count: number): void {
    if (visual.rowCount === count) return;
    const kind = displayKind(product.id);
    const flat = kind !== 'pantry' && kind !== 'chilled';
    const itemScale = flat ? 0.72 : kind === 'chilled' ? 0.85 : 1.05;
    while (visual.rows.length < count) {
      const row = new Group();
      row.name = `shelf-${product.id}:row-${visual.rows.length + 1}`;
      block(
        row,
        0,
        0,
        0,
        1.44,
        0.045,
        flat ? 0.55 / count + 0.025 : 0.27,
        kind === 'chilled' || kind === 'heated' ? 0xd7e3dc : C.wood,
      );
      block(row, 0, -0.023, 0.145, 1.44, 0.075, 0.025, product.color);
      for (let column = 0; !visual.stock && column < SHELF_COLUMNS; column++) {
        const produce = createProduce(product.id);
        produce.position.set(-0.47 + column * 0.315, flat ? 0.085 : 0.13, 0);
        produce.scale.setScalar(itemScale);
        row.add(produce);
        visual.items.push(produce);
      }
      visual.rows.push(row);
      visual.shelf.add(row);
    }
    visual.rows.forEach((row, index) => {
      row.visible = index < count;
      row.position.set(
        0,
        flat
          ? 0.52
          : kind === 'chilled'
            ? 0.29 + index * (0.49 / (count - 1))
            : 0.27 + index * 0.24,
        0.25 - index * (0.5 / (count - 1)),
      );
      if (visual.dividers && index < count) {
        for (let col = 0; col <= SHELF_COLUMNS; col++)
          visual.dividers.setMatrixAt(
            index * 5 + col,
            new Matrix4()
              .makeScale(0.014, 0.05, 0.55 / count)
              .setPosition(-0.63 + col * 0.315, 0.545, row.position.z),
          );
      }
      if (visual.stock && index < count) {
        for (let col = 0; col < SHELF_COLUMNS; col++) {
          const matrix = new Matrix4()
            .makeScale(itemScale, itemScale, itemScale)
            .setPosition(
              -0.47 + col * 0.315,
              row.position.y + (flat ? 0.085 : 0.13),
              row.position.z,
            );
          visual.stock.setMatrixAt(index * SHELF_COLUMNS + col, matrix);
        }
      }
    });
    const extraHeight = (count - 3) * 0.24;
    visual.back.scale.y = 1.03 + extraHeight;
    visual.back.position.y = 0.605 + extraHeight / 2;
    visual.sides.forEach((side) => {
      side.scale.y = 0.84 + extraHeight;
      side.position.y = 0.49 + extraHeight / 2;
    });
    visual.title.object.position.y = 1.14 + extraHeight + (product.shelf.facing ? 0.045 : 0);
    visual.header.position.y = 1.14 + extraHeight;
    if (kind !== 'pantry') {
      visual.back.visible = kind === 'chilled';
      visual.back.scale.y = 0.65;
      visual.back.position.y = 0.5;
      visual.sides.forEach((side) => {
        side.scale.y = 0.32;
        side.position.y = 0.33;
      });
      visual.header.position.y = kind === 'chilled' ? 1.01 : 0.91;
      visual.title.object.position.y = visual.header.position.y;
    }
    if (visual.dividers) {
      visual.dividers.count = count * 5;
      visual.dividers.instanceMatrix.needsUpdate = true;
      visual.dividers.computeBoundingSphere();
    }
    visual.rowCount = count;
    if (visual.stock) {
      visual.stock.instanceMatrix.needsUpdate = true;
      visual.stock.count = count * SHELF_COLUMNS;
      visual.stock.computeBoundingSphere();
    }
  }

  private createPlot(product: ProductDefinition, index: number): PlotVisual {
    const position = plotPosition(product.id, index);
    const group = new Group();
    group.name = `plot-${product.id}-${index}`;
    group.position.copy(point(position.x, position.y));
    this.scene.add(group);
    const stand = this.createStand(`farm-${product.id}-${index}`, farmStandSpot(product.id, index));
    const live = new Group();
    group.add(live);
    const size = product.id === 'carrot' ? 0.49 : product.id === 'milk' ? 0.88 : 0.74;
    block(live, 0, 0.075, 0, size, 0.15, 0.71, C.wood);
    const plotColor = product.id === 'honey' ? 0xa8cc8d : product.id === 'egg' ? 0xe4bd6c : C.soil;
    block(live, 0, 0.155, 0, size - 0.09, 0.035, 0.61, plotColor);
    const products: Group[] = [];
    let chicken: Group | undefined;
    let bees: Group[] | undefined;
    if (product.id === 'egg') {
      disc(live, 0, 0.19, 0.09, 0.2, 0.035, 0xc49b57);
      disc(live, 0, 0.215, 0.09, 0.15, 0.025, 0xf4d888);
      chicken = createChicken();
      chicken.position.set(0.12, 0.16, -0.11);
      chicken.scale.setScalar(0.85);
      live.add(chicken);
    } else if (product.id === 'milk') {
      block(live, 0, 0.2, -0.04, 0.78, 0.025, 0.59, 0xa8cc8d);
      chicken = createCow();
      chicken.position.set(0, 0.17, -0.08);
      chicken.scale.setScalar(0.72);
      live.add(chicken);
    } else if (product.id === 'honey') {
      for (const x of [-0.16, 0.16]) block(live, x, 0.224, -0.09, 0.07, 0.12, 0.32, 0x8c5e45);
      for (const y of [0.33, 0.43, 0.53]) {
        block(live, 0, y, -0.1, 0.43, 0.093, 0.32, 0xe3b361);
        block(live, 0, y + 0.033, 0.065, 0.36, 0.017, 0.018, 0xf7d995);
      }
      block(live, 0, 0.594, -0.1, 0.52, 0.057, 0.39, 0x986545);
      block(live, 0, 0.344, 0.071, 0.14, 0.032, 0.047, 0x6b4738);
      block(live, 0, 0.305, 0.106, 0.21, 0.024, 0.098, 0xd0a469);
      bees = [0, 1].map(() => {
        const bee = new Group();
        sphere(bee, 0, 0, 0, 0.031, 0xffce5c).scale.x *= 1.25;
        sphere(bee, 0.008, 0, 0, 0.032, 0x63483b).scale.x *= 0.31;
        for (const z of [-0.024, 0.024])
          sphere(bee, -0.008, 0.023, z, 0.023, 0xf6eed5).scale.y *= 0.24;
        live.add(bee);
        return bee;
      });
    } else if (!addMarketProp(live, 'plant_' + product.id)) {
      if (product.id === 'tomato' || product.id === 'coffee') {
        disc(live, 0, 0.43, 0, 0.025, 0.57, product.id === 'coffee' ? 0x8c6949 : 0x4d9343);
        [-1, 1].forEach((side) => {
          const branch = block(live, side * 0.1, 0.46, 0, 0.25, 0.028, 0.035, 0x4c903e);
          branch.rotation.z = side * 0.6;
          const leaf = sphere(
            live,
            side * 0.14,
            0.54,
            -0.05,
            0.14,
            product.id === 'coffee' ? 0x387d47 : 0x5f9f47,
          );
          leaf.scale.y *= 0.65;
        });
        sphere(live, 0, 0.69, -0.055, 0.13, 0x70a84d);
      } else if (product.id === 'corn') {
        [-0.13, 0.13].forEach((x) => {
          disc(live, x, 0.46, 0, 0.024, 0.6, 0x72a548);
          const leaf = block(live, x + 0.08, 0.46, 0, 0.25, 0.025, 0.09, 0x62a24a);
          leaf.rotation.z = 0.55;
        });
      } else {
        for (let stem = -1; stem <= 1; stem += 1) {
          const leaf = block(live, stem * 0.034, 0.3, 0, 0.035, 0.25, 0.04, 0x57963f);
          leaf.rotation.z = stem * -0.35;
        }
      }
    }
    for (let item = 0; item < Math.max(3, product.yieldPerPlot); item += 1) {
      const produce = createProduce(product.id);
      produce.position.set(
        ((item % 3) - 1) * 0.14,
        product.id === 'honey'
          ? 0.27
          : product.id === 'egg'
            ? 0.29
            : product.id === 'milk'
              ? 0.35
              : product.id === 'carrot'
                ? 0.23
                : 0.48 - Math.floor(item / 3) * 0.16,
        product.id === 'honey' ? 0.21 : 0.1,
      );
      if (product.id === 'coffee') produce.scale.setScalar(0.85);
      if (product.id === 'milk') produce.scale.setScalar(0.75);
      live.add(produce);
      products.push(produce);
    }
    const ready = label(live, '0', 0.29, 0.2, {
      id: `plot:${product.id}:${index}:ready`,
      kind: 'status',
      mount: 'billboard',
      foreground: '#18754f',
      background: '#fffbe9',
    });
    ready.object.position.set(0.28, 0.53, 0.25);
    block(live, 0, 0.19, 0.41, 0.37, 0.025, 0.036, C.cream);
    const progress = block(live, -0.175, 0.197, 0.411, 0.003, 0.025, 0.038, C.green);
    const marker = new Group();
    group.add(marker);
    const outline = ring(marker, product.id === 'carrot' ? 0.23 : 0.32, 0xd4edb3, 0.025);
    outline.position.y = 0.047;
    block(marker, 0, 0.052, 0, 0.2, 0.018, 0.045, 0x95b970, false);
    block(marker, 0, 0.052, 0, 0.045, 0.018, 0.2, 0x95b970, false);
    return { group, live, marker, products, ready, progress, chicken, bees, stand };
  }

  private createMachine(machine: MachineDefinition): void {
    const root = new Group();
    root.name = `machine-${machine.id}`;
    root.position.copy(point(machine.position.x, machine.position.y));
    this.scene.add(root);
    const stand = this.createStand(`machine-${machine.id}`, machineStandSpot(machine));
    const body = new Group();
    root.add(body);
    if (!addMarketProp(body, 'machine_' + machine.id)) {
      const color =
        machine.id === 'paste' ? 0xe88b70 : machine.id === 'coffee' ? 0xb58964 : 0x8ac1cf;
      block(body, 0, 0.31, 0, 0.94, 0.6, 0.73, color);
      block(body, 0, 0.055, 0, 1.06, 0.11, 0.82, C.green);
      block(body, 0, 0.66, 0, 1.02, 0.12, 0.81, C.cream);
      disc(body, 0, 0.95, -0.17, 0.26, 0.5, machine.id === 'paste' ? 0xced9c4 : 0xf2d59e);
      disc(body, 0, 1.22, -0.17, 0.31, 0.055, C.green);
      block(body, -0.53, 0.33, 0, 0.21, 0.12, 0.34, C.cream);
      block(body, 0.57, 0.33, 0, 0.3, 0.12, 0.34, C.cream);
      block(body, -0.91, 0.19, 0, 0.57, 0.11, 0.5, C.wood);
      block(body, 0.93, 0.19, 0, 0.54, 0.11, 0.5, C.wood);
    }
    const input: Group[] = [];
    const output: Group[] = [];
    for (let index = 0; index < 8; index += 1) {
      const raw = createProduce(machine.input);
      raw.position.set(-1.07 + (index % 3) * 0.14, 0.31 + Math.floor(index / 3) * 0.14, 0.04);
      body.add(raw);
      input.push(raw);
      const made = createProduce(machine.output);
      made.position.set(0.78 + (index % 3) * 0.15, 0.33 + Math.floor(index / 3) * 0.18, 0.04);
      body.add(made);
      output.push(made);
    }
    const rotor = new Group();
    rotor.position.set(0, 0.48, 0.39);
    body.add(rotor);
    const wheel = disc(rotor, 0, 0, 0, 0.16, 0.035, C.green);
    wheel.rotation.x = Math.PI / 2;
    block(rotor, 0, 0, 0.025, 0.22, 0.04, 0.03, C.cream);
    block(rotor, 0, 0, 0.025, 0.04, 0.22, 0.03, C.cream);
    block(body, 0, 1.36, -0.18, 1.18, 0.31, 0.065, C.cream);
    const machineTitle =
      machine.id === 'paste'
        ? 'CANNERY'
        : machine.id === 'coffee'
          ? 'GRINDER'
          : machine.id === 'dairy'
            ? 'DAIRY'
            : machine.name.toUpperCase();
    const title = label(body, machineTitle, 1.04, 0.27, {
      id: `machine:${machine.id}:title`,
      kind: 'object',
      mount: 'surface',
      foreground: '#4b704f',
      background: '#fff9e8',
    });
    title.object.position.set(0, 1.36, -0.143);
    const level = label(body, '', 1.16, 0.26, {
      id: `machine:${machine.id}:level`,
      kind: 'status',
      mount: 'surface',
      foreground: '#ffffff',
      background: '#cc765e',
      border: false,
    });
    level.object.position.set(0, 1.1, 0.22);
    const status = label(body, '', 1.35, 0.28, {
      id: `machine:${machine.id}:status`,
      kind: 'status',
      mount: 'surface',
      foreground: '#1d6e51',
      background: '#fff9e9',
    });
    status.object.position.set(0, 0.77, 0.405);
    const progress = ring(body, 0.67, C.gold, 0.065);
    progress.position.y = 0.035;
    const locked = new Group();
    root.add(locked);
    block(locked, 0, 0.025, 0, 1.52, 0.05, 1.1, 0xcae2a5);
    const lockedTitle = label(locked, machineTitle, 1.42, 0.26, {
      id: `machine:${machine.id}:locked`,
      kind: 'action',
      mount: 'surface',
      foreground: '#4b8057',
      background: '#eff6de',
    });
    lockedTitle.object.position.set(0, 0.3, 0.18);
    this.machines.set(machine.id, {
      root,
      stand,
      body,
      locked,
      status,
      level,
      progress,
      rotor,
      input,
      output,
    });
  }

  private createFarmYard(product: ProductDefinition): void {
    const floor = new Group();
    floor.name = 'farm-yard-' + product.id;
    const hive = product.id === 'honey';
    floor.position.copy(point(product.farm.x, product.farm.y + (hive ? 0 : 55)));
    this.scene.add(floor);
    block(floor, 0, -0.014, 0, hive ? 1 : 3.85, 0.045, hive ? 1.17 : 2.35, 0xa8d887);
    this.yards.push({ floor, product });
  }
}
