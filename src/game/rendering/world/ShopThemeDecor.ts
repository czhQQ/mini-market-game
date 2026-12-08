import { Group } from 'three';
import { GAME_CONFIG } from '../../data/gameConfig';
import type { ShopStyle } from '../../types';
import { SHOP_THEME_PALETTES, SHOP_THEME_PLANTERS, type ShopThemePalette } from '../shopThemes';
import { block, disc, sphere } from './WorldKit';

function sunflower(group: Group, x: number, height: number, colors: ShopThemePalette): void {
  block(group, x, height / 2 + 0.2, 0, 0.043, height, 0.043, colors.foliage);
  sphere(group, x - 0.085, 0.41, 0, 1, colors.foliage).scale.set(0.13, 0.038, 0.047);
  const head = new Group();
  head.position.set(x, height + 0.2, 0.015);
  head.rotation.x = -0.43;
  group.add(head);
  for (let index = 0; index < 8; index++) {
    const angle = (index * Math.PI) / 4;
    const petal = sphere(
      head,
      Math.cos(angle) * 0.111,
      Math.sin(angle) * 0.111,
      0,
      1,
      colors.flower,
    );
    petal.scale.set(0.084, 0.039, 0.024);
    petal.rotation.z = angle;
  }
  disc(head, 0, 0, 0.019, 0.09, 0.045, colors.flowerShade).rotation.x = Math.PI / 2;
  for (const angle of [0, Math.PI / 2, Math.PI, Math.PI * 1.5])
    sphere(head, Math.cos(angle) * 0.036, Math.sin(angle) * 0.036, 0.045, 0.013, 0xb4713c);
}

function lavender(group: Group, colors: ShopThemePalette): void {
  for (let index = 0; index < 7; index++) {
    const sprig = new Group();
    sprig.position.set((index - 3) * 0.083, 0.2, index % 2 === 0 ? -0.09 : 0.09);
    sprig.rotation.z = (3 - index) * 0.07;
    group.add(sprig);
    const height = 0.36 + ((index * 2) % 3) * 0.07;
    block(sprig, 0, height / 2, 0, 0.024, height, 0.025, colors.foliage);
    const leaf = sphere(sprig, -0.047, 0.13, 0, 1, colors.foliage);
    leaf.scale.set(0.095, 0.025, 0.03);
    leaf.rotation.z = -0.43;
    for (let level = 0; level < 4; level++) {
      const blossom = sphere(
        sprig,
        level % 2 === 0 ? -0.015 : 0.015,
        height - 0.14 + level * 0.052,
        0.025,
        1,
        level % 2 === 0 ? colors.flowerShade : colors.flower,
      );
      blossom.scale.set(0.065 - level * 0.008, 0.043, 0.045);
    }
  }
}

/** Static cosmetic meshes, batched by the world after construction. */
export function createShopThemeDecor(style: Exclude<ShopStyle, 'classic'>): Group {
  const colors = SHOP_THEME_PALETTES[style];
  const root = new Group();
  root.name = `shop-theme-${style}`;
  root.visible = false;
  const entrance = new Group();
  entrance.position.set(
    (GAME_CONFIG.entrance.x - 640) / 100,
    0,
    (GAME_CONFIG.entrance.y - 390) / 100,
  );
  root.add(entrance);
  const canopy = new Group();
  canopy.position.set(0, 1.6, 0.23);
  canopy.rotation.x = 0.18;
  entrance.add(canopy);
  block(canopy, 0, -0.041, 0, 2.18, 0.077, 0.69, colors.trim);
  for (let index = 0; index < 9; index++) {
    const x = (index - 4) * 0.237;
    const color = index % 2 === 0 ? colors.awning : colors.awningStripe;
    block(canopy, x, 0, 0, 0.231, 0.036, 0.68, color);
    block(canopy, x, -0.06, 0.342, 0.227, 0.112, 0.038, color);
  }

  // The welcome mat is flush with the floor and leaves the doorway route intact.
  const matZ = 0.72;
  block(entrance, 0, 0.072, matZ, 1.79, 0.009, 0.66, colors.trim, false);
  block(entrance, 0, 0.079, matZ, 1.66, 0.006, 0.54, colors.checkout, false);
  for (const x of [-0.61, 0, 0.61]) {
    const middle = disc(entrance, x, 0.084, matZ, 0.076, 0.005, colors.trim);
    if (style === 'lavender') middle.scale.z *= 1.8;
    for (const offset of [-0.139, 0.139]) {
      const ornament = block(
        entrance,
        x + offset,
        0.084,
        matZ,
        0.08,
        0.004,
        0.08,
        colors.awning,
        false,
      );
      ornament.rotation.y = Math.PI / 4;
    }
  }

  for (const pot of SHOP_THEME_PLANTERS) {
    const group = new Group();
    group.position.set((pot.x - 640) / 100, 0.06, (pot.y - 390) / 100);
    root.add(group);
    if (style === 'sunflower') {
      disc(group, 0, 0.118, 0, 0.244, 0.22, colors.planter);
      disc(group, 0, 0.2, 0, 0.267, 0.058, colors.trim);
      disc(group, 0, 0.229, 0, 0.222, 0.006, 0x724734);
      sunflower(group, -0.173, 0.42, colors);
      sunflower(group, 0.02, 0.66, colors);
      sunflower(group, 0.177, 0.38, colors);
    } else {
      block(group, 0, 0.104, 0, 0.69, 0.21, 0.46, colors.planter);
      block(group, 0, 0.203, 0, 0.74, 0.07, 0.49, colors.trim);
      block(group, 0, 0.238, 0, 0.65, 0.01, 0.4, 0x694e48);
      block(group, 0, 0.118, 0.231, 0.45, 0.034, 0.013, colors.awningStripe);
      lavender(group, colors);
    }
  }
  return root;
}
