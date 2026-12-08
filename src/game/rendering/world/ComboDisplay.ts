import { Group } from 'three';
import { BREAKFAST_COMBO } from '../../data/comboDisplay';
import { block, label, PALETTE as C, sphere } from './WorldKit';

export function createComboDisplay() {
  const group = new Group();
  group.name = 'combo-display';
  const rust = 0xc56c39;
  block(group, 0, 0.08, 0, 1.24, 0.13, 0.73, 0x895b47);
  block(group, 0, 0.32, 0, 1.2, 0.48, 0.66, rust);
  block(group, 0, 0.545, 0, 1.08, 0.11, 0.69, C.cream);
  for (const x of [-0.53, 0.53]) block(group, x, 0.74, -0.29, 0.07, 0.53, 0.07, 0x895b47);
  block(group, 0, 0.99, -0.29, 1.19, 0.21, 0.09, rust);
  const title = label(group, 'Combo display', 1.26, 0.25, {
    id: 'combo:display',
    kind: 'object',
    mount: 'billboard',
    foreground: '#fff9ee',
    background: '#86502b',
    border: false,
  });
  title.object.position.set(0, 1.31, -0.22);

  const trays = [-0.36, 0, 0.36].map((x) => {
    const tray = new Group();
    tray.position.x = x;
    group.add(tray);
    block(tray, 0, 0.607, 0.03, 0.3, 0.042, 0.43, 0x6f8c5b);
    block(tray, 0, 0.698, -0.052, 0.235, 0.145, 0.174, 0xbc6f38);
    block(tray, 0, 0.748, -0.052, 0.205, 0.069, 0.158, 0xe2984c);
    const egg = sphere(tray, 0, 0.678, 0.15, 0.059, C.cream);
    egg.scale.y *= 1.29;
    return tray;
  });
  const stock = label(group, `×0 · $${BREAKFAST_COMBO.price}`, 0.97, 0.22, {
    id: 'combo:stock',
    kind: 'status',
    mount: 'surface',
    foreground: '#68432a',
    background: '#fff4df',
    border: false,
  });
  stock.object.position.set(0, 0.38, 0.341);
  return {
    group,
    update(count: number): void {
      trays.forEach((tray, index) => {
        tray.visible = index < count;
      });
      stock.setText(`×${count} · $${BREAKFAST_COMBO.price}`);
    },
  };
}
