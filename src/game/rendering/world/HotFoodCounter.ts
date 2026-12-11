import { Group, MeshStandardMaterial, Vector3 } from 'three';
import type { Object3D } from 'three';
import { HOT_FOOD } from '../../data/hotFood';
import { HOT_FOOD_SHELVES, KITCHEN_LAYOUT, KITCHEN_STATIONS } from '../../data/kitchenLayout';
import type { GameState, HotFoodDish } from '../../types';
import { createCharacter, createProduce } from '../Models';
import {
  cornFlipAmount,
  cornGlaze,
  honeyBrushTip,
  ovenDoorOpen,
  ovenTrayOut,
} from './kitchenMotion';
import { block, disc, label, PALETTE as C, ring, sphere } from './WorldKit';

const dark = 0x734334;
const warm = 0xf8dca4;

function createCornRack(parent: Group) {
  const rack = new Group();
  rack.name = 'kitchen-corn-rack';
  rack.position.set(-0.14, 0.49, -0.047);
  parent.add(rack);
  const iron = 0x4d5a54;
  for (const x of [-0.23, 0.23]) {
    for (const z of [-0.165, 0.165]) block(rack, x, 0.019, z, 0.06, 0.048, 0.06, dark);
    block(rack, x, 0.094, 0, 0.046, 0.098, 0.41, iron);
  }
  block(rack, 0, 0.057, 0, 0.47, 0.068, 0.38, 0x593e38);
  for (const z of [-0.19, 0.19]) block(rack, 0, 0.091, z, 0.51, 0.105, 0.042, 0x9f5d48);
  block(rack, 0, 0.09, 0.224, 0.32, 0.039, 0.049, 0x694238);
  const embers = new MeshStandardMaterial({ color: 0x642d25, emissive: 0xf65c28 });
  const bed = block(rack, 0, 0.099, 0, 0.436, 0.012, 0.325, 0x642d25);
  bed.material = embers;
  for (let index = 0; index < 7; index++) {
    block(rack, -0.197 + 0.066 * index, 0.14, 0, 0.014, 0.022, 0.35, 0x9ba49a, false);
  }

  const corn = new Group();
  corn.name = 'kitchen-corn-turning';
  corn.position.set(0, 0.19, -0.06);
  const cob = sphere(corn, 0, 0, 0, 1, 0xffc74a);
  cob.scale.set(0.132, 0.045, 0.045);
  for (const x of [-0.075, -0.036, 0.003, 0.042, 0.081]) {
    const kernel = sphere(corn, x, 0.031, 0.024, 1, 0xffdf79);
    kernel.scale.set(0.016, 0.015, 0.015);
    block(corn, x, -0.035, 0.006, 0.013, 0.012, 0.045, 0x8e5230, false);
  }
  const stalk = sphere(corn, -0.126, 0, 0, 1, 0x769650);
  stalk.scale.set(0.042, 0.02, 0.024);
  const glaze = [0.087, 0.045, 0.002, -0.042, -0.085].map((x) =>
    block(corn, x, 0.039, 0.006, 0.024, 0.007, 0.043, 0xe49a2c, false),
  );
  rack.add(corn);

  const brush = new Group();
  brush.name = 'kitchen-honey-brush';
  block(brush, 0, 0.102, 0, 0.027, 0.156, 0.026, 0x985529);
  block(brush, 0, 0.038, 0, 0.056, 0.038, 0.037, 0xdbbb77);
  for (const x of [-0.023, -0.008, 0.008, 0.023]) {
    block(brush, x, 0.011, 0, 0.012, 0.025, 0.027, 0xf6b73e);
  }
  parent.add(brush);
  const grip = new Vector3();
  const brushAxis = new Vector3(0, 1, 0);
  const manualGripOffset = new Vector3(0.071, 0.106, -0.085);
  return (time: number, progress: number | null, brushHand?: Object3D) => {
    corn.visible = progress !== null;
    embers.emissiveIntensity = progress === null ? 0 : 0.5 + Math.sin(time / 103) * 0.16;
    const tip = progress === null ? null : honeyBrushTip(progress);
    brush.visible = tip !== null;
    if (tip) {
      brush.position.set(...tip);
      if (brushHand) parent.worldToLocal(brushHand.getWorldPosition(grip));
      else grip.copy(brush.position).add(manualGripOffset);
      grip.sub(brush.position);
      const length = grip.length();
      if (length > 0) {
        brush.quaternion.setFromUnitVectors(brushAxis, grip.multiplyScalar(1 / length));
        brush.scale.y = length / 0.17;
      }
    }
    if (progress === null) return;
    const flip = cornFlipAmount(progress);
    corn.rotation.x = Math.PI * flip;
    corn.position.y = 0.19 + Math.sin(Math.PI * flip) * 0.105;
    const coverage = cornGlaze(progress);
    glaze.forEach((drop, index) => {
      drop.visible = coverage > index / glaze.length;
    });
  };
}

function createToastOven(parent: Group) {
  const oven = new Group();
  oven.name = 'kitchen-toast-oven';
  oven.position.set(-0.218, 0.482, -0.137);
  oven.rotation.y = Math.PI / 2;
  parent.add(oven);
  const enamel = 0x71564e;
  const trim = 0xd5a16f;
  const shadow = 0x3d3835;
  block(oven, 0, 0.048, 0, 0.235, 0.089, 0.4, enamel);
  block(oven, 0, 0.326, 0, 0.26, 0.065, 0.407, enamel);
  for (const x of [-0.114, 0.114]) block(oven, x, 0.192, 0, 0.036, 0.275, 0.393, enamel);
  const glow = new MeshStandardMaterial({ color: shadow, emissive: 0xe6762a });
  block(oven, 0, 0.193, -0.19, 0.21, 0.258, 0.026, shadow).material = glow;
  block(oven, 0, 0.286, -0.005, 0.18, 0.017, 0.31, 0x614b42);
  for (const x of [-0.09, 0.09]) block(oven, x, 0.106, 0.025, 0.012, 0.018, 0.32, trim, false);
  block(oven, 0, 0.329, 0.189, 0.23, 0.047, 0.044, trim);
  const light = new MeshStandardMaterial({ color: 0x514642, emissive: 0xffa43f });
  sphere(oven, -0.065, 0.337, 0.217, 0.015, shadow).material = light;
  const dial = disc(oven, 0.06, 0.337, 0.219, 0.021, 0.031, 0x473931);
  dial.rotation.x = Math.PI / 2;

  const door = new Group();
  door.name = 'kitchen-oven-door';
  door.position.set(0, 0.088, 0.193);
  oven.add(door);
  block(door, 0, 0.022, 0.007, 0.241, 0.045, 0.031, shadow);
  block(door, 0, 0.194, 0.007, 0.241, 0.046, 0.031, shadow);
  for (const x of [-0.109, 0.109]) block(door, x, 0.108, 0.007, 0.024, 0.193, 0.027, shadow);
  const glass = new MeshStandardMaterial({
    color: 0x9bb9ac,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
  });
  block(door, 0, 0.105, 0.008, 0.193, 0.126, 0.014, shadow, false).material = glass;
  block(door, 0, 0.203, 0.039, 0.143, 0.021, 0.032, trim);

  const tray = new Group();
  tray.name = 'kitchen-oven-tray';
  tray.position.y = 0.109;
  oven.add(tray);
  block(tray, 0, 0, 0, 0.188, 0.022, 0.267, 0x57534c);
  block(tray, 0, 0.01, 0.126, 0.179, 0.021, 0.017, 0x91887a);
  const toast = createHotFoodDish('tomatoCheeseToast');
  toast.scale.setScalar(0.5);
  toast.position.y = 0.022;
  tray.add(toast);
  return (_time: number, progress: number | null) => {
    const active = progress !== null;
    const out = active ? ovenTrayOut(progress) : 0;
    const open = active ? ovenDoorOpen(progress) : 0;
    tray.visible = active;
    tray.position.z = 0.015 + out * 0.353;
    tray.position.y = 0.114 + out * 0.01;
    door.rotation.x = open * 1.48;
    glow.emissiveIntensity = active ? 0.6 - open * 0.22 : 0.035;
    light.emissiveIntensity = active ? 1.1 : 0;
  };
}

export function createKitchenWorkbench(dish: HotFoodDish) {
  const group = new Group();
  group.name = `kitchen-worktable:${dish}`;
  const width = (KITCHEN_LAYOUT.prepHalfWidth * 2) / 100;
  const depth = (KITCHEN_LAYOUT.prepHalfDepth * 2) / 100;
  const cornTable = dish === 'grilledCorn';
  for (const x of [-0.48, 0.48]) {
    for (const z of [-0.185, 0.185]) block(group, x, 0.21, z, 0.083, 0.41, 0.083, 0xa76f4d);
    block(group, x, 0.35, 0, 0.07, 0.05, depth - 0.1, 0xb17a54);
  }
  block(group, 0, 0.432, 0, width, 0.08, depth, 0xe2b788);
  block(group, 0.34, 0.478, 0.085, 0.37, 0.031, 0.33, cornTable ? 0xae693f : 0x9e643f);
  for (const index of [0, 1])
    block(group, 0.34, 0.499, -0.04 + index * 0.24, 0.32, 0.004, 0.012, 0xc99160, false);
  if (cornTable) disc(group, 0.36, 0.496, 0.11, 0.128, 0.025, 0x688756);
  const animateAppliance = cornTable ? createCornRack(group) : createToastOven(group);
  if (cornTable) {
    const jar = new Group();
    jar.name = 'kitchen-honey-jar';
    jar.position.set(0.34, 0.472, -0.158);
    disc(jar, 0, 0.06, 0, 0.065, 0.12, 0xc78335);
    disc(jar, 0, 0.122, 0, 0.061, 0.024, 0xac6931);
    disc(jar, 0, 0.136, 0, 0.049, 0.008, 0xf7b437);
    block(jar, 0, 0.058, 0.062, 0.074, 0.049, 0.009, 0xffe8a7, false);
    sphere(jar, 0, 0.058, 0.069, 0.015, 0xdd9b33);
    group.add(jar);
  }

  const food = cornTable
    ? (['corn', 'corn'] as const)
    : (['bread', 'cheese', 'tomatoPaste'] as const);
  food.forEach((ingredient, index) => {
    const piece = createProduce(ingredient);
    piece.position.set(0.31 + (index % 2) * 0.11, 0.521, index > 1 ? 0.17 : 0.071);
    piece.scale.setScalar(cornTable ? 0.97 : 0.46);
    piece.rotation.y = index * 1.2 + 0.1;
    if (cornTable) piece.rotation.z = 1.37;
    group.add(piece);
  });

  const station = KITCHEN_STATIONS[dish];
  const guide = ring(group, 0.17, C.gold, 0.028);
  guide.position.x = (station.playerSpot.x - station.center.x) / 100;
  guide.position.z = (station.playerSpot.y - station.center.y) / 100;
  const title = label(group, station.label, 1.06, 0.21, {
    id: `kitchen:${dish}`,
    kind: 'object',
    mount: 'billboard',
    foreground: '#fff8e8',
    background: cornTable ? '#517552' : '#814d47',
    border: false,
  });
  title.object.position.set(0, 0.31, 0.32);
  const finished = createKitchenTray([dish]);
  finished.group.position.set(0.32, 0.516, 0.085);
  group.add(finished.group);
  return {
    group,
    update(time: number, progress: number | null, ready: number, brushHand?: Object3D): void {
      animateAppliance(time, progress, brushHand);
      finished.update(dish, ready);
    },
  };
}

export function createKitchenChef(dish: HotFoodDish) {
  const cornChef = dish === 'grilledCorn';
  const chef = createCharacter('chef', cornChef ? 0x7b9360 : 0xbc785f);
  chef.group.name = `kitchen-chef:${dish}`;
  chef.setFacing(cornChef ? 0.07 : -0.07, 1);
  chef.setRegularApron(cornChef ? 0x537958 : 0x9b5e59);
  const body = chef.group.getObjectByName('kitchen-chef-body') ?? chef.group;
  disc(body, 0, 0.676, 0.001, 0.128, 0.067, 0xf9f3e4);
  for (const [x, z, radius] of [
    [0, -0.022, 0.091],
    [-0.076, 0.008, 0.068],
    [0.077, 0.009, 0.068],
  ])
    sphere(body, x, 0.737, z, radius, 0xfff8e8);
  const tongGrip = new Vector3();
  const tongDirection = new Vector3();
  const tongAxis = new Vector3(0, 1, 0);
  const hand = cornChef ? chef.group.getObjectByName('KitchenHandL') : undefined;
  const tongs = hand ? new Group() : undefined;
  const tray = createKitchenTray([dish]);
  tray.group.position.set(0, 0.35, -0.21);
  chef.group.add(tray.group);
  const home = KITCHEN_STATIONS[dish].chefSpot;
  let previous = home as { x: number; y: number };
  if (tongs) {
    tongs.name = 'kitchen-grill-tongs';
    tongs.visible = false;
    for (const side of [-1, 1]) {
      const jaw = block(tongs, side * 0.009, 0.054, 0, 0.011, 0.106, 0.012, 0xc9cec3, false);
      jaw.rotation.z = side * -0.042;
    }
    block(tongs, 0, 0.014, 0, 0.036, 0.029, 0.023, 0x5d4838);
    chef.group.add(tongs);
  }
  return {
    group: chef.group,
    update(
      time: number,
      staff: GameState['hotFood']['chefs'][HotFoodDish],
      progress: number | null,
    ): void {
      chef.group.visible = staff.hired;
      if (!staff.hired) return;
      const { position, ingredients, portions } = staff;
      const dx = position.x - previous.x;
      const dy = position.y - previous.y;
      const atWorktable = position.x === home.x && position.y === home.y;
      const moving = !atWorktable && Math.hypot(dx, dy) > 0.05;
      previous = { ...position };
      if (atWorktable) chef.setFacing(cornChef ? 0.07 : -0.07, 1);
      else if (moving) chef.setFacing(dx, dy);
      chef.setInventory(ingredients);
      tray.update(dish, portions);
      chef.setKitchenHands?.(null);
      let tongLift: number | null = null;
      if (progress !== null && cornChef) {
        const brush = honeyBrushTip(progress);
        const weight = Math.max(
          0,
          Math.min(1, (progress - 0.402) / 0.055, (0.72 - progress) / 0.11),
        );
        if (brush) {
          chef.setKitchenHands?.({
            left: [brush[0] * 0.49 - 0.04, 0.57 + (brush[1] - 0.68) * 0.26, 0.24],
            lean: 0.39,
            weight: Math.min(1, (progress - 0.04) / 0.04),
          });
        } else if (weight) {
          const lift = Math.sin(Math.PI * cornFlipAmount(progress));
          chef.setKitchenHands?.({
            left: [-0.13 + lift * 0.028, 0.558 + lift * 0.07, 0.24 + lift * 0.036],
            lean: 0.34,
            weight,
          });
          if (weight > 0.12) tongLift = lift;
        }
      } else if (progress !== null) {
        const doors = ovenDoorOpen(progress);
        if (doors > 0) {
          const tray = ovenTrayOut(progress);
          chef.setKitchenHands?.({
            left: [-0.12 + 0.22 * tray, 0.573, 0.281 - tray * 0.019],
            right: [0.025 + 0.189 * tray, 0.573, 0.281 - tray * 0.019],
            lean: 0.43,
            weight: Math.min(1, doors * 1.7),
          });
        }
      }
      chef.animate(time, moving);
      if (tongs && hand) {
        tongs.visible = tongLift !== null;
        if (tongLift !== null) {
          chef.group.worldToLocal(hand.getWorldPosition(tongGrip));
          chef.group.getWorldPosition(tongDirection);
          // The tip follows the near edge of the cob through its lift and flip.
          tongDirection.x -= 0.103;
          tongDirection.y += 0.663 + tongLift * 0.105;
          tongDirection.z += 0.363;
          chef.group.worldToLocal(tongDirection).sub(tongGrip);
          const length = tongDirection.length();
          if (length > 0) {
            tongs.position.copy(tongGrip);
            tongs.quaternion.setFromUnitVectors(tongAxis, tongDirection.multiplyScalar(1 / length));
            tongs.scale.y = length / 0.107;
          }
        }
      }
    },
  };
}

export function createHotFoodDish(dish: HotFoodDish): Group {
  if (dish === 'grilledCorn') return createProduce('grilledCorn');
  const food = new Group();
  block(food, 0, 0.028, 0, 0.32, 0.075, 0.24, 0xaa6035);
  block(food, 0, 0.069, 0, 0.285, 0.038, 0.217, 0xd96343);
  block(food, 0, 0.095, 0, 0.272, 0.03, 0.202, 0xfac75f);
  for (const [x, z] of [
    [-0.075, 0.02],
    [0.045, -0.054],
    [0.085, 0.053],
  ])
    disc(food, x, 0.112, z, 0.021, 0.012, 0xa44f32);
  return food;
}

export function createKitchenTray(dishes: readonly HotFoodDish[]) {
  const group = new Group();
  group.name = 'carried-hot-food';
  group.visible = false;
  block(group, 0, 0, 0, 0.34, 0.024, 0.21, 0xa97250);
  block(group, 0, 0.014, 0, 0.31, 0.012, 0.18, warm, false);
  const portions = dishes.map((dish) => ({
    dish,
    models: Array.from({ length: 4 }, (_, index) => {
      const portion = createHotFoodDish(dish);
      portion.scale.setScalar(dish === 'grilledCorn' ? 0.45 : 0.38);
      portion.position.set(index % 2 ? 0.075 : -0.075, 0.026, index < 2 ? -0.045 : 0.045);
      if (dish === 'grilledCorn') portion.rotation.y = Math.PI / 2;
      group.add(portion);
      return portion;
    }),
  }));
  let previous: string | undefined;
  return {
    group,
    update(dish: HotFoodDish | null, count: number): void {
      const key = `${dish}:${count}`;
      if (previous === key) return;
      previous = key;
      group.visible = count > 0;
      for (const batch of portions)
        batch.models.forEach((model, index) => {
          model.visible = batch.dish === dish && index < count;
        });
    },
  };
}

export function createHotFoodShelf(dish: HotFoodDish) {
  const group = new Group();
  group.name = `hot-food-shelf:${dish}`;
  const shelf = HOT_FOOD_SHELVES[dish];
  const corn = dish === 'grilledCorn';
  const width = (shelf.halfWidth * 2) / 100;
  const depth = (shelf.halfDepth * 2) / 100;
  const accent = corn ? 0x637957 : 0xac674f;
  block(group, 0, 0.075, 0, width - 0.06, 0.13, depth - 0.06, dark);
  block(group, 0, 0.3, 0, width - 0.05, 0.39, depth - 0.032, accent);
  block(group, 0, 0.49, 0, width, 0.068, depth, warm);
  block(group, 0, 0.551, -depth / 2 + 0.021, width - 0.04, 0.098, 0.042, dark);
  for (const x of [-width / 2 + 0.02, width / 2 - 0.02]) {
    block(group, x, 0.551, 0, 0.038, 0.098, depth, warm);
    block(group, x * 0.71, 0.298, depth / 2, 0.12, 0.12, 0.023, warm);
  }
  block(group, 0, 0.529, 0.014, width - 0.11, 0.021, depth - 0.1, 0x665e54);
  block(group, 0, 0.538, depth / 2, width - 0.085, 0.026, 0.023, C.gold, false);
  const portions = Array.from({ length: HOT_FOOD.capacity }, (_, index) => {
    const food = createHotFoodDish(dish);
    food.scale.setScalar(corn ? 0.57 : 0.63);
    food.position.set(((index % 4) - 1.5) * 0.22, 0.556, index < 4 ? -0.076 : 0.112);
    if (corn) food.rotation.y = Math.PI / 2;
    group.add(food);
    return food;
  });

  const title = label(group, shelf.label, 1.1, 0.235, {
    id: `hot-food:shelf:${dish}`,
    kind: 'object',
    mount: 'billboard',
    foreground: '#fff8e8',
    background: corn ? '#4e644e' : '#814c41',
    border: false,
  });
  title.object.position.set(0, 1.05, 0.064);
  const stock = label(group, '', 0.59, 0.21, {
    id: `hot-food:stock:${dish}`,
    kind: 'status',
    mount: 'billboard',
    foreground: '#70432d',
    background: '#fff1d3',
    border: false,
  });
  stock.object.position.set(corn ? 0.34 : -0.34, 0.36, depth / 2 + 0.12);
  const stand = ring(group, 0.17, C.gold, 0.028);
  stand.position.x = (shelf.stockSpot.x - shelf.position.x) / 100;
  stand.position.z = (shelf.stockSpot.y - shelf.position.y) / 100;
  return {
    group,
    update(state: GameState): void {
      const count = state.hotFood.stock[dish];
      portions.forEach((portion, index) => {
        portion.visible = index < count;
      });
      stock.setText(`${count}/${HOT_FOOD.capacity}`);
    },
  };
}
