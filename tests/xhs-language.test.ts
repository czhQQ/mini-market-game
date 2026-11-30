import { describe, expect, it } from 'vitest';
import { PRODUCTS } from '../src/game/data/products';
import { UPGRADES } from '../src/game/data/upgrades';
import { t } from '../src/i18n/xhs';

describe('Chinese market presentation', () => {
  it('covers every product and upgrade without changing its identifier', () => {
    const labels = [
      ...PRODUCTS.flatMap((product) => [product.name, product.plural]),
      ...UPGRADES.flatMap((upgrade) => [upgrade.name, upgrade.description]),
    ];
    for (const label of labels) expect(t(label), label).not.toMatch(/[a-z]{2}/i);
    expect(PRODUCTS[0].id).toBe('tomato');
  });

  it('preserves live quantities and translates nested names and requirements', () => {
    expect(t('Buy Bigger basket for $1,250')).toBe('花 $1,250 购买加大货篮');
    expect(t('Requires player level 20 and Cashier level 1')).toBe('需要店长 20 级、收银员 1 级');
    expect(t('Rush 1:04 · 3/6 orders')).toBe('营业高峰 1:04 · 3/6 单');
    expect(t('2 tomatoes')).toBe('2 番茄');
    expect(t('$25 stacked · +11 XP')).toBe('货款 $25 待领取 · +11 经验');
    expect(t('  Head to the tomato patch.  ')).toBe('  拖动摇杆，跟着箭头去番茄田。  ');
  });
});
