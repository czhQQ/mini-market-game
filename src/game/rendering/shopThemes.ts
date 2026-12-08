import type { ShopStyle, Vec2 } from '../types';

export const SHOP_THEME_PALETTES = {
  classic: {
    floor: 0xf1ede0,
    grout: 0xe4e0d1,
    trim: 0x219e74,
    awning: 0x21875d,
    awningStripe: 0xf7efd4,
    checkout: 0xe3edd8,
    shelf: 0x219e74,
    shelfPanel: 0xfff8e8,
    planter: 0xa97647,
    flower: 0xffd554,
    flowerShade: 0xb75e2e,
    foliage: 0x517d43,
  },
  sunflower: {
    floor: 0xf1dfb7,
    grout: 0xd6b783,
    trim: 0xaa6a2c,
    awning: 0xeab344,
    awningStripe: 0xffefbb,
    checkout: 0xf4d790,
    shelf: 0xcc954b,
    shelfPanel: 0xf3dbad,
    planter: 0xb66d46,
    flower: 0xffc440,
    flowerShade: 0x764323,
    foliage: 0x538046,
  },
  lavender: {
    floor: 0xe9e0f0,
    grout: 0xcbbed8,
    trim: 0x73588f,
    awning: 0x997ab9,
    awningStripe: 0xeee3f5,
    checkout: 0xdacbe9,
    shelf: 0xa38cbb,
    shelfPanel: 0xede1f3,
    planter: 0x74648d,
    flower: 0xb797d8,
    flowerShade: 0x795599,
    foliage: 0x65846f,
  },
} satisfies Record<ShopStyle, Record<string, number>>;

export type ShopThemePalette = (typeof SHOP_THEME_PALETTES)[ShopStyle];

export const SHOP_THEME_PLANTERS: readonly Vec2[] = [
  { x: 962, y: 1060 },
  { x: 1228, y: 1060 },
];
