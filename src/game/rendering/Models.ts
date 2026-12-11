import {
  BoxGeometry,
  BufferGeometry,
  CapsuleGeometry,
  ConeGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  SphereGeometry,
  Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ItemCounts, ProductId } from '../types';
import { emptyItems, PRODUCTS } from '../data/products';
import { createPlayerCharacter } from './PlayerCharacter';
import { PUSH_CART } from './CartWalk';
import { ReachMotion, type HandAction } from './ReachMotion';
import { addMarketProp, marketGeometry } from './MarketArt';

// The whole market shares these resources, including temporary carried products.
// Removing a model from the scene must not dispose its geometry or material.
const materials = new Map<number, MeshStandardMaterial>();
const geometries = new Map<string, BufferGeometry>();
const cube = new BoxGeometry(1, 1, 1);
const sphere = new SphereGeometry(1, 10, 8);
const cylinder = new CylinderGeometry(1, 1, 1, 10);
const cone = new ConeGeometry(1, 1, 6);

export const PALETTE = {
  teal: 0x178f85,
  mint: 0x81b7a0,
  cream: 0xfff3da,
  skin: 0xf3bf91,
  ink: 0x304341,
  orange: 0xf2a047,
  leaf: 0x438c57,
  tomato: 0xe96249,
  corn: 0xf4c54c,
} as const;

export function mat(color: number): MeshStandardMaterial {
  let material = materials.get(color);
  if (!material) {
    material = new MeshStandardMaterial({ color, roughness: 0.88, metalness: 0 });
    materials.set(color, material);
  }
  return material;
}

function mesh(geometry: BufferGeometry, color: number): Mesh {
  const result = new Mesh(geometry, mat(color));
  result.castShadow = false;
  result.receiveShadow = false;
  return result;
}

export function box(width: number, height: number, depth: number, color: number): Mesh {
  const result = mesh(marketGeometry('kitBlock') ?? cube, color);
  result.scale.set(width, height, depth);
  return result;
}

export function roundedBox(
  width: number,
  height: number,
  depth: number,
  radius: number,
  color: number,
): Mesh {
  const bevel = marketGeometry('kitBevel');
  if (bevel) {
    const result = mesh(bevel, color);
    result.scale.set(width, height, depth);
    return result;
  }
  const key = `rounded:${width}:${height}:${depth}:${radius}`;
  let geometry = geometries.get(key);
  if (!geometry) {
    geometry = new RoundedBoxGeometry(width, height, depth, 2, radius);
    geometries.set(key, geometry);
  }
  return mesh(geometry, color);
}

function ball(x: number, y: number, z: number, color: number): Mesh {
  const result = mesh(marketGeometry('kitBall') ?? sphere, color);
  result.scale.set(x, y, z);
  return result;
}

function pill(radius: number, length: number, color: number): Mesh {
  const capsule = marketGeometry('kitPill');
  if (capsule) {
    const result = mesh(capsule, color);
    result.scale.set(radius, length + 2 * radius, radius);
    return result;
  }
  const key = `pill:${radius}:${length}`;
  let geometry = geometries.get(key);
  if (!geometry) {
    geometry = new CapsuleGeometry(radius, length, 3, 8);
    geometries.set(key, geometry);
  }
  return mesh(geometry, color);
}

function tube(radius: number, height: number, color: number): Mesh {
  const result = mesh(marketGeometry('kitDisc') ?? cylinder, color);
  result.scale.set(radius, height, radius);
  return result;
}

function leaf(width: number, height: number, color: number = PALETTE.leaf): Mesh {
  const result = mesh(marketGeometry('kitCone') ?? cone, color);
  result.scale.set(width, height, width * 0.32);
  return result;
}

function at<T extends Mesh | Group>(parent: Group, child: T, x: number, y: number, z: number): T {
  child.position.set(x, y, z);
  parent.add(child);
  return child;
}

let perchGeometry: BufferGeometry | undefined;
const perchMaterial = new MeshStandardMaterial({ vertexColors: true, roughness: 0.78 });

/** A silver perch faces positive x; shared colored geometry keeps schools cheap to draw. */
export function createPerch(): Mesh {
  if (!perchGeometry) {
    const parts = [
      [sphere.clone().scale(0.116, 0.052, 0.052), 0xcdedcc],
      [sphere.clone().scale(0.101, 0.028, 0.037).translate(0, 0.028, 0), 0x63967e],
      [
        cone
          .clone()
          .scale(0.036, 0.088, 0.059)
          .rotateZ(-Math.PI / 2)
          .translate(-0.126, 0, 0.026),
        0x89bf93,
      ],
      [
        cone
          .clone()
          .scale(0.036, 0.088, 0.059)
          .rotateZ(-Math.PI / 2)
          .translate(-0.126, 0, -0.026),
        0x89bf93,
      ],
      [cone.clone().scale(0.018, 0.042, 0.038).translate(-0.028, 0.054, 0), 0x529c79],
      ...[-1, 1].map(
        (side) =>
          [
            sphere
              .clone()
              .scale(0.012, 0.012, 0.01)
              .translate(0.067, 0.018, side * 0.038),
            0x253e3b,
          ] as const,
      ),
    ] as const;
    for (const [geometry, hex] of parts) {
      const { r, g, b } = new Color(hex);
      const colors = new Float32Array(geometry.getAttribute('position').count * 3);
      for (let i = 0; i < colors.length; i += 3) {
        colors[i] = r;
        colors[i + 1] = g;
        colors[i + 2] = b;
      }
      geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    }
    perchGeometry = mergeGeometries(parts.map(([geometry]) => geometry))!;
    parts.forEach(([geometry]) => geometry.dispose());
  }
  return new Mesh(perchGeometry, perchMaterial);
}

/** Produce origins are their centers, so they can be stacked or set on shelves. */
export function createProduce(id: ProductId): Group {
  const produce = new Group();
  produce.name = `produce-${id}`;
  if (addMarketProp(produce, id)) return produce;

  if (id === 'fish') {
    produce.add(createPerch());
  } else if (id === 'tomato') {
    at(produce, ball(0.091, 0.073, 0.087, PALETTE.tomato), 0, 0, 0);
    at(produce, tube(0.009, 0.035, 0x477543), 0, 0.083, 0).rotation.z = -0.2;
    for (let i = 0; i < 4; i++) {
      const angle = (i * Math.PI) / 2;
      const sprig = at(
        produce,
        leaf(0.024, 0.065),
        Math.sin(angle) * 0.022,
        0.068,
        Math.cos(angle) * 0.022,
      );
      sprig.rotation.set(Math.cos(angle) * 1.25, angle, -Math.sin(angle) * 1.25);
    }
  } else if (id === 'egg') {
    let geometry = geometries.get('egg');
    if (!geometry) {
      geometry = new SphereGeometry(1, 12, 10);
      const positions = geometry.getAttribute('position');
      for (let i = 0; i < positions.count; i++) {
        // Narrow toward the top, with a wider rounded base.
        const taper = 1 - positions.getY(i) * 0.16;
        positions.setX(i, positions.getX(i) * taper);
        positions.setZ(i, positions.getZ(i) * taper);
      }
      geometry.computeVertexNormals();
      geometries.set('egg', geometry);
    }
    const egg = mesh(geometry, 0xffe5b5);
    egg.scale.set(0.066, 0.09, 0.066);
    produce.add(egg);
  } else if (id === 'corn') {
    at(produce, pill(0.047, 0.11, PALETTE.corn), 0, 0.015, 0);
    // A few raised kernels make the silhouette readable without a dense mesh.
    for (let row = 0; row < 3; row++) {
      for (let side = -1; side <= 1; side += 2) {
        at(produce, ball(0.018, 0.017, 0.012, 0xffda60), side * 0.021, row * 0.044 - 0.025, 0.043);
      }
    }
    at(produce, leaf(0.033, 0.15, 0x64a052), -0.035, -0.015, 0.007).rotation.z = 0.45;
    at(produce, leaf(0.032, 0.16, 0x438b4e), 0.035, -0.025, -0.011).rotation.z = -0.4;
  } else if (id === 'grilledCorn') {
    at(produce, roundedBox(0.22, 0.025, 0.16, 0.02, 0xfff3d1), 0, -0.04, 0);
    at(produce, ball(0.1, 0.05, 0.055, 0xe5b445), 0, 0.014, 0);
    for (const x of [-0.055, 0, 0.055])
      at(produce, box(0.013, 0.015, 0.075, 0x855332), x, 0.052, 0);
  } else if (id === 'coffee') {
    const bean = at(produce, ball(0.066, 0.045, 0.09, 0x785044), 0, 0, 0);
    bean.rotation.z = -0.18;
    at(produce, pill(0.009, 0.09, 0x4f372f), 0, 0.043, 0).rotation.x = Math.PI / 2;
  } else if (id === 'carrot') {
    const root = at(produce, mesh(cone, 0xf58c32), 0, -0.015, 0);
    root.scale.set(0.065, 0.23, 0.065);
    root.rotation.z = Math.PI;
    for (let i = -1; i <= 1; i += 1) {
      const sprout = at(produce, leaf(0.025, 0.13, 0x4b984b), i * 0.018, 0.12, 0);
      sprout.rotation.z = i * -0.35;
    }
  } else if (id === 'tomatoPaste') {
    at(produce, tube(0.074, 0.16, 0xe6654f), 0, 0, 0);
    at(produce, tube(0.077, 0.013, 0xd1d8d0), 0, -0.078, 0);
    at(produce, tube(0.077, 0.013, 0xd1d8d0), 0, 0.078, 0);
    at(produce, ball(0.038, 0.045, 0.006, 0xfff0cb), 0, 0, 0.073);
    at(produce, ball(0.022, 0.022, 0.008, 0xda4b3f), 0, 0, 0.079);
  } else if (id === 'groundCoffee') {
    at(produce, roundedBox(0.14, 0.19, 0.08, 0.02, 0xbd8659), 0, 0, 0);
    at(produce, box(0.15, 0.022, 0.08, 0x84553c), 0, 0.095, 0);
    at(produce, roundedBox(0.08, 0.087, 0.009, 0.012, 0xffefd1), 0, 0, 0.045);
    const bean = at(produce, ball(0.019, 0.028, 0.006, 0x795039), 0, 0, 0.052);
    bean.rotation.z = 0.3;
  } else if (id === 'milk') {
    at(produce, roundedBox(0.115, 0.18, 0.105, 0.025, 0xf8f8e9), 0, 0, 0);
    at(produce, box(0.075, 0.035, 0.075, 0x79b9cb), 0, 0.107, 0);
    at(produce, box(0.119, 0.065, 0.008, 0x86c8da), 0, -0.018, 0.056);
  } else if (id === 'strawberry') {
    at(produce, ball(0.074, 0.085, 0.067, 0xca475b), 0, 0, 0);
    at(produce, leaf(0.025, 0.07, 0x559448), 0, 0.082, 0).rotation.z = 1.0;
  } else if (id === 'wheat') {
    at(produce, tube(0.009, 0.19, 0xb3974c), 0, -0.012, 0);
    for (let i = 0; i < 3; i++)
      for (const side of [-1, 1])
        at(produce, ball(0.02, 0.026, 0.016, 0xeac352), side * 0.017, i * 0.032, 0);
  } else if (id === 'honey') {
    at(produce, roundedBox(0.135, 0.15, 0.115, 0.025, 0xe6a33b), 0, 0, 0);
    at(produce, box(0.117, 0.041, 0.107, 0x92542f), 0, 0.086, 0);
    at(produce, roundedBox(0.081, 0.062, 0.008, 0.012, 0xffebbe), 0, -0.014, 0.058);
    at(produce, ball(0.019, 0.022, 0.006, 0xd79932), 0, -0.01, 0.064);
  } else if (id === 'jam' || id === 'carrotJuice') {
    const jar = id === 'jam';
    at(produce, tube(jar ? 0.069 : 0.05, 0.16, jar ? 0xa53a59 : 0xed9137), 0, 0, 0);
    at(produce, tube(jar ? 0.072 : 0.035, 0.024, jar ? 0xefc99d : 0x568660), 0, 0.087, 0);
    at(produce, box(0.062, 0.048, 0.007, 0xffefd1), 0, -0.006, jar ? 0.067 : 0.05);
  } else if (id === 'bread') {
    at(produce, ball(0.112, 0.066, 0.064, 0xc78346), 0, 0, 0);
    for (const x of [-0.05, 0, 0.05])
      at(produce, box(0.013, 0.01, 0.047, 0xefd39d), x, 0.058, 0).rotation.y = -0.35;
  } else if (id === 'cheese') {
    at(produce, roundedBox(0.17, 0.12, 0.13, 0.018, 0xf6c854), 0, 0, 0);
    for (const [x, y] of [
      [-0.045, 0.02],
      [0.04, -0.015],
      [0.055, 0.035],
    ])
      at(produce, ball(0.015, 0.012, 0.005, 0xd8a945), x, y, 0.068);
  }
  return produce;
}

/** A low, cloud-shaped orchard tree; origin is at the trunk's feet. */
export function createTree(): Group {
  const tree = new Group();
  tree.name = 'orchard-tree';
  if (addMarketProp(tree, 'tree')) return tree;
  at(tree, tube(0.07, 0.64, 0xb78761), 0, 0.32, 0);
  at(tree, tube(0.033, 0.34, 0xb78761), 0.09, 0.57, 0).rotation.z = -0.65;
  at(tree, ball(0.42, 0.4, 0.36, 0x79a97a), 0, 0.92, 0);
  at(tree, ball(0.28, 0.28, 0.29, 0x87b384), -0.25, 0.8, 0.035);
  at(tree, ball(0.25, 0.29, 0.28, 0x68a06b), 0.26, 0.84, 0.02);
  return tree;
}

/** An original stylized hen. Named wings let a renderer add optional movement. */
export function createChicken(): Group {
  const chicken = new Group();
  chicken.name = 'hen';
  if (addMarketProp(chicken, 'hen')) return chicken;
  at(chicken, ball(0.13, 0.115, 0.165, 0xfff5db), 0, 0.16, 0);
  at(chicken, ball(0.075, 0.084, 0.073, 0xfff7e5), 0, 0.265, 0.1);
  const beak = at(chicken, mesh(cone, 0xe9a344), 0, 0.253, 0.19);
  beak.scale.set(0.03, 0.058, 0.03);
  beak.rotation.x = Math.PI / 2;
  at(chicken, ball(0.015, 0.032, 0.023, 0xd96a55), 0, 0.341, 0.09);
  at(chicken, ball(0.013, 0.027, 0.019, 0xd96a55), 0, 0.334, 0.054);
  for (const side of [-1, 1]) {
    at(chicken, ball(0.009, 0.009, 0.007, PALETTE.ink), side * 0.061, 0.281, 0.14);
    const wing = at(chicken, ball(0.035, 0.064, 0.105, 0xf2e1bf), side * 0.118, 0.17, -0.015);
    wing.name = side < 0 ? 'left-wing' : 'right-wing';
    wing.rotation.z = side * 0.22;
    at(chicken, tube(0.013, 0.072, 0xd79d43), side * 0.05, 0.041, 0.01);
    at(chicken, box(0.031, 0.018, 0.067, 0xd79d43), side * 0.05, 0.012, 0.03);
  }
  const tail = at(chicken, leaf(0.056, 0.135, 0xf2e1bf), 0, 0.218, -0.151);
  tail.rotation.x = -0.7;
  return chicken;
}

/** A compact black-and-white cow for each owned dairy plot. */
export function createCow(): Group {
  const cow = new Group();
  cow.name = 'dairy-cow';
  if (addMarketProp(cow, 'cow')) return cow;
  at(cow, ball(0.27, 0.19, 0.17, 0xf8f5e9), 0, 0.38, -0.03);
  at(cow, ball(0.15, 0.145, 0.14, 0xf8f5e9), 0, 0.48, 0.19);
  at(cow, ball(0.12, 0.06, 0.085, 0xe7acaa), 0, 0.405, 0.29);
  for (const side of [-1, 1]) {
    at(cow, tube(0.037, 0.27, 0xf1efe6), side * 0.17, 0.15, side < 0 ? -0.12 : 0.1);
    at(cow, ball(0.055, 0.028, 0.06, 0x454748), side * 0.17, 0.018, side < 0 ? -0.12 : 0.1);
    at(cow, ball(0.055, 0.042, 0.07, 0x383b3b), side * 0.13, 0.54, 0.31);
    at(cow, ball(0.055, 0.032, 0.065, 0xf1eadd), side * 0.17, 0.59, 0.12);
    at(cow, ball(0.012, 0.012, 0.008, 0x303b3b), side * 0.06, 0.505, 0.326);
    at(cow, ball(0.014, 0.01, 0.008, 0xa96f70), side * 0.058, 0.408, 0.367);
  }
  at(cow, ball(0.12, 0.09, 0.025, 0x404445), -0.08, 0.49, 0.103).rotation.z = 0.24;
  at(cow, ball(0.08, 0.095, 0.025, 0x404445), 0.115, 0.39, -0.14).rotation.z = -0.3;
  at(cow, ball(0.065, 0.045, 0.065, 0xe7acaa), 0, 0.22, 0.015);
  at(cow, tube(0.018, 0.22, 0x4c4a46), 0.025, 0.36, -0.23).rotation.x = -0.45;
  return cow;
}

export type OfficePose = 'walking' | 'typing' | 'paperwork' | 'carrying' | 'deposit';
type KitchenHandPoint = readonly [x: number, y: number, z: number];
export interface KitchenHandPose {
  left?: KitchenHandPoint;
  right?: KitchenHandPoint;
  lean?: number;
  weight?: number;
}

export interface CharacterModel {
  setOfficePose?(pose: OfficePose): void;
  setKitchenHands?(pose: KitchenHandPose | null): void;
  dispose?(): void;
  reach(action: HandAction): void;
  setCartPose?(pushing: boolean): void;
  setRegularApron(color: number | null): void;
  group: Group;
  animate(time: number, moving: boolean, clipActive?: boolean): void;
  setInventory(items: Partial<ItemCounts>): void;
  setColor(color: number): void;
  setFacing(dx: number, dy: number): void;
}

const chefUpperArm = 0.103;
const chefForearm = 0.102;

function createKitchenArms(arms: Group[], elbows: Group[], body: Group) {
  const down = new Vector3(0, -1, 0);
  const target = new Vector3();
  const upper = new Vector3();
  const pole = new Vector3();
  const forearm = new Vector3();
  const transform = new Quaternion();

  return (pose: KitchenHandPose | null, bob: number): void => {
    const weight = pose ? Math.max(0, Math.min(1, pose.weight ?? 1)) : 0;
    const lean = (pose?.lean ?? 0) * weight;
    body.rotation.x = lean;
    body.position.y = bob + lean * 0.1;
    body.position.z = lean * 0.23;

    for (let index = 0; index < 2; index++) {
      const arm = arms[index];
      const elbow = elbows[index];
      const sign = index ? 1 : -1;
      arm.rotation.set(0, 0, sign * 0.14);
      elbow.rotation.set(0.18, 0, 0);
      const point = index ? pose?.right : pose?.left;
      if (!point || !weight) continue;

      // Transform the work surface back through the chef's lean before bending the arm.
      target
        .set(...point)
        .sub(body.position)
        .applyQuaternion(transform.copy(body.quaternion).invert())
        .sub(arm.position);
      const length = target.length();
      if (length < 0.001) continue;
      const reach = Math.min(chefUpperArm + chefForearm - 0.001, length);
      target.multiplyScalar(1 / length);
      pole.set(sign * 0.35, -1, 0);
      pole.addScaledVector(target, -pole.dot(target)).normalize();
      const along = (chefUpperArm ** 2 - chefForearm ** 2 + reach ** 2) / (2 * reach);
      const bend = Math.sqrt(Math.max(0, chefUpperArm ** 2 - along ** 2));
      upper.copy(target).multiplyScalar(along).addScaledVector(pole, bend);
      transform.setFromUnitVectors(down, forearm.copy(upper).normalize());
      arm.quaternion.slerp(transform, weight);
      forearm
        .copy(target)
        .multiplyScalar(reach)
        .sub(upper)
        .applyQuaternion(transform.invert())
        .normalize();
      transform.setFromUnitVectors(down, forearm);
      elbow.quaternion.slerp(transform, weight);
    }
  };
}

function poseCartArm(arm: Group, side: number, pushing: boolean): void {
  if (!pushing) {
    arm.rotation.set(0, 0, side * 0.14);
    arm.scale.y = 1;
    return;
  }
  const reach = new Vector3(
    side * 0.075,
    PUSH_CART.handleY * PUSH_CART.scale,
    PUSH_CART.offset + PUSH_CART.handleZ * PUSH_CART.scale,
  ).sub(arm.position);
  arm.scale.y = reach.length() / 0.151;
  arm.quaternion.setFromUnitVectors(new Vector3(0, -1, 0), reach.normalize());
}

/** Rounded, modestly proportioned people. Their forward direction is +Z. */
export function createCharacter(
  kind: 'player' | 'customer' | 'cashier' | 'office' | 'chef',
  color = kind === 'customer' ? 0xe9a458 : PALETTE.teal,
  pushesCart = false,
): CharacterModel {
  if (kind === 'player') {
    const player = createPlayerCharacter(createProduce);
    if (player) return player;
  }
  const group = new Group();
  group.name = `${kind}-character`;
  const body = new Group();
  if (kind === 'chef') body.name = 'kitchen-chef-body';
  group.add(body);

  const torso = at(body, pill(0.09, 0.12, color), 0, 0.34, 0);
  torso.scale.z *= 0.72;
  at(body, roundedBox(0.15, 0.081, 0.118, 0.024, PALETTE.ink), 0, 0.233, -0.004);

  const limbs: Group[] = [];
  const knees: Group[] = [];
  const feet: Group[] = [];
  let officePose: OfficePose = 'walking';
  let cartPose = pushesCart;
  for (const side of [-1, 1]) {
    const leg = at(body, new Group(), side * 0.047, 0.227, 0);
    if (pushesCart || kind === 'office') {
      const suffix = side < 0 ? 'L' : 'R';
      const bend = Math.acos(0.203 / 0.224);
      leg.name = 'CartHip' + suffix;
      leg.rotation.x = -bend;
      at(leg, pill(0.032, 0.065, 0x415854), 0, -0.056, 0);
      const knee = at(leg, new Group(), 0, -0.112, 0);
      knee.name = 'CartKnee' + suffix;
      knee.rotation.x = 2 * bend;
      knees.push(knee);
      at(knee, pill(0.025, 0.065, 0x415854), 0, -0.056, 0);
      const foot = at(knee, new Group(), 0, -0.112, 0);
      foot.name = 'CartFoot' + suffix;
      foot.rotation.x = -bend;
      feet.push(foot);
      at(foot, roundedBox(0.07, 0.042, 0.11, 0.016, PALETTE.cream), 0, 0, 0.015);
      limbs.push(leg);
      continue;
    }
    at(leg, pill(0.032, 0.1, 0x415854), 0, -0.077, 0);
    at(leg, roundedBox(0.07, 0.042, 0.11, 0.016, PALETTE.cream), 0, -0.203, 0.019);
    // A short ankle connects the trouser to the shoe without stretching gait.
    at(leg, pill(0.024, 0.036, PALETTE.skin), 0, -0.157, 0);
    limbs.push(leg);
  }

  const arms: Group[] = [];
  const elbows: Group[] = [];
  const sleeves: Mesh[] = [];
  const articulated = kind === 'office' || kind === 'chef';
  for (const side of [-1, 1]) {
    const arm = at(body, new Group(), side * 0.11, 0.405, 0);
    sleeves.push(at(arm, pill(0.036, 0.038, color), 0, -0.031, 0));
    const elbow = articulated
      ? at(arm, new Group(), 0, kind === 'chef' ? -chefUpperArm : -0.085, 0)
      : arm;
    if (articulated) elbows.push(elbow);
    if (kind === 'chef') at(arm, pill(0.026, 0.038, PALETTE.skin), 0, -0.067, 0);
    at(elbow, pill(0.027, 0.072, PALETTE.skin), 0, articulated ? -0.035 : -0.095, 0);
    const hand = at(
      elbow,
      ball(0.03, 0.034, 0.03, PALETTE.skin),
      0,
      kind === 'chef' ? -chefForearm : articulated ? -0.085 : -0.151,
      0,
    );
    arm.rotation.z = side * 0.14;
    if (kind === 'chef') hand.name = side < 0 ? 'KitchenHandL' : 'KitchenHandR';
    if (pushesCart) {
      hand.name = side < 0 ? 'CartHandL' : 'CartHandR';
      poseCartArm(arm, side, true);
    }
    arms.push(arm);
  }

  at(body, tube(0.028, 0.051, PALETTE.skin), 0, 0.471, 0);
  if (!addMarketProp(body, 'face')) {
    at(body, ball(0.079, kind === 'customer' ? 0.088 : 0.091, 0.072, PALETTE.skin), 0, 0.538, 0);
    // Small features read as a person without dominating the game's silhouette.
    for (const side of [-1, 1]) {
      at(body, ball(0.008, 0.009, 0.005, PALETTE.ink), side * 0.026, 0.546, 0.067);
      at(body, ball(0.013, 0.022, 0.014, PALETTE.skin), side * 0.076, 0.532, 0);
    }
    at(body, ball(0.012, 0.01, 0.012, 0xe9ae7c), 0, 0.527, 0.073);
  }

  let cap: Mesh | undefined;
  if (kind === 'player' || kind === 'cashier' || kind === 'chef') {
    // A soft work cap and a separate cream shirt make the apron distinct.
    cap = at(body, ball(0.082, 0.04, 0.076, color), 0, 0.613, -0.004);
    const brim = at(body, roundedBox(0.13, 0.016, 0.083, 0.008, color), 0, 0.603, 0.058);
    sleeves.push(brim);
    const apron = at(body, roundedBox(0.116, 0.172, 0.023, 0.012, color), 0, 0.34, 0.067);
    sleeves.push(apron);
    const pocket = at(body, roundedBox(0.062, 0.045, 0.013, 0.005, PALETTE.cream), 0, 0.32, 0.084);
    pocket.rotation.z = -0.045;
    torso.material = mat(PALETTE.cream);
    sleeves[0].material = mat(PALETTE.cream);
    sleeves[1].material = mat(PALETTE.cream);
    // Straps and a small work pack clearly mark the player's back.
    for (const side of [-1, 1]) {
      at(body, box(0.021, 0.15, 0.02, color), side * 0.047, 0.392, 0.06);
    }
    at(body, roundedBox(0.12, 0.12, 0.058, 0.02, 0xcfa672), 0, 0.342, -0.086);
  } else if (!addMarketProp(body, 'hair')) {
    // A restrained sculpted hair shape leaves the face visible from above.
    at(body, ball(0.081, 0.048, 0.072, 0x75533d), 0, 0.6, -0.012);
    at(body, ball(0.069, 0.066, 0.027, 0x75533d), 0, 0.562, -0.058);
  }

  const cargo = at(body, new Group(), 0, 0.31, -0.17);
  cargo.name = 'carried-produce';
  cargo.visible = false;
  const tray = at(cargo, roundedBox(0.31, 0.035, 0.19, 0.012, 0xe7bb7c), 0, 0, 0);
  const cargoItems = new Group();
  cargo.add(cargoItems);
  const productPool = new Map<ProductId, Group[]>();
  let inventoryKey = '';
  let carrying = false;
  let facing = 0;
  let lastTime = 0;
  let regularApron: Mesh | undefined;
  let handMotion: ReachMotion | undefined;
  const animateKitchen = kind === 'chef' ? createKitchenArms(arms, elbows, body) : undefined;
  let kitchenHands: KitchenHandPose | null = null;

  return {
    group,
    setOfficePose(pose) {
      officePose = pose;
    },
    setKitchenHands(pose) {
      kitchenHands = pose;
    },
    reach(action) {
      if (pushesCart) return;
      (handMotion ??= new ReachMotion()).request(action);
    },
    setCartPose(pushing) {
      if (!pushesCart || cartPose === pushing) return;
      cartPose = pushing;
      const bend = pushing ? Math.acos(0.203 / 0.224) : 0;
      for (let i = 0; i < arms.length; i++) {
        poseCartArm(arms[i], i ? 1 : -1, pushing);
        limbs[i].rotation.x = -bend;
        knees[i].rotation.x = 2 * bend;
        feet[i].rotation.x = -bend;
      }
      body.position.y = 0;
    },
    setRegularApron(color) {
      if (color !== null && !regularApron) {
        regularApron = at(body, roundedBox(0.138, 0.183, 0.022, 0.01, color), 0, 0.325, 0.069);
        regularApron.name = 'regular-apron';
      }
      if (regularApron) {
        regularApron.visible = color !== null;
        if (color !== null) regularApron.material = mat(color);
      }
    },
    animate(time, moving, clipActive = false) {
      const delta = lastTime === 0 ? 1 / 60 : Math.min(0.1, Math.max(0, (time - lastTime) / 1000));
      lastTime = time;
      const turn = Math.atan2(
        Math.sin(facing - group.rotation.y),
        Math.cos(facing - group.rotation.y),
      );
      group.rotation.y += turn * (1 - Math.exp(-delta * 18));
      const stride = moving ? Math.sin(time * 0.012) : 0;
      if (cartPose) {
        if (!clipActive) {
          const bend = Math.acos(0.203 / 0.224);
          limbs[0].rotation.x = -bend + stride * 0.32;
          limbs[1].rotation.x = -bend - stride * 0.32;
        }
        return;
      }
      const bob = moving
        ? Math.abs(Math.sin(time * 0.012)) * 0.017
        : Math.sin(time * 0.002) * 0.003;
      body.position.y = bob;
      limbs[0].rotation.x = stride * 0.48;
      limbs[1].rotation.x = -stride * 0.48;
      arms[0].rotation.x = carrying ? -0.45 - stride * 0.08 : -stride * 0.36;
      arms[1].rotation.x = carrying ? -0.45 + stride * 0.08 : stride * 0.36;
      if (handMotion) {
        const reach = handMotion.sample(time);
        arms[0].rotation.x += reach * 0.85;
        arms[1].rotation.x += reach;
        body.rotation.x = -reach * 0.1;
      }
      if (kind === 'office') {
        const seated = officePose === 'typing' || officePose === 'paperwork';
        body.position.y = seated ? -0.08 : bob;
        body.rotation.x = seated ? 0.025 : 0;
        limbs.forEach((leg, i) => {
          leg.rotation.x = seated ? -Math.PI / 2 : (i ? -stride : stride) * 0.42;
          knees[i].rotation.x = seated
            ? Math.PI / 2
            : 0.12 + Math.max(0, i ? stride : -stride) * 0.3;
          feet[i].rotation.x = seated ? 0 : -0.12;
        });
        arms.forEach((arm, i) => {
          const work =
            officePose === 'typing'
              ? Math.sin(time * 0.018 + i * 2) * 0.065
              : i
                ? Math.sin(time * 0.012) * 0.07
                : 0;
          arm.rotation.x = seated
            ? -1.85 + work
            : officePose === 'carrying' || officePose === 'deposit'
              ? -1.1
              : (i ? stride : -stride) * 0.32;
          arm.rotation.z = (i ? 1 : -1) * 0.08;
          elbows[i].rotation.x = seated
            ? 0.28
            : officePose === 'carrying' || officePose === 'deposit'
              ? -0.55
              : -0.15;
        });
      }
      animateKitchen?.(kitchenHands, bob);
      cargo.rotation.x = moving ? stride * 0.035 : 0;
      cargo.rotation.z = moving ? stride * 0.04 : 0;
    },
    setInventory(items) {
      const counts = { ...emptyItems(), ...items };
      const key = PRODUCTS.map(({ id }) => counts[id] ?? 0).join(':');
      if (key === inventoryKey) return;
      inventoryKey = key;
      cargoItems.clear();
      const products: ProductId[] = [];
      for (const { id } of PRODUCTS) {
        const count = Math.min(6 - products.length, Math.max(0, Math.floor(counts[id] ?? 0)));
        for (let index = 0; index < count; index++) products.push(id);
      }
      carrying = products.length > 0;
      cargo.visible = carrying;
      tray.visible = carrying;
      const used = emptyItems();
      products.forEach((id, index) => {
        let pool = productPool.get(id);
        if (!pool) {
          pool = [];
          productPool.set(id, pool);
        }
        const poolIndex = used[id]++;
        const product = pool[poolIndex] ?? createProduce(id);
        pool[poolIndex] = product;
        product.scale.setScalar(0.65);
        product.position.set(((index % 3) - 1) * 0.09, 0.065, (Math.floor(index / 3) - 0.5) * 0.09);
        product.rotation.y = index * 1.6;
        cargoItems.add(product);
      });
    },
    setColor(nextColor) {
      if (kind === 'customer') {
        torso.material = mat(nextColor);
        sleeves.forEach((sleeve) => {
          sleeve.material = mat(nextColor);
        });
      } else {
        if (cap) cap.material = mat(nextColor);
        sleeves.slice(2).forEach((sleeve) => {
          sleeve.material = mat(nextColor);
        });
      }
    },
    setFacing(dx, dy) {
      if (Math.hypot(dx, dy) > 0.0001) facing = Math.atan2(dx, dy);
    },
  };
}
