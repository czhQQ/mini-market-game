import { Group } from 'three';
import { AVA_HANDOFF, AVA_HANDOFF_SPOT } from '../../data/avaOrders';
import { block, disc, label, PALETTE as C, ring, sphere } from './WorldKit';

const OAK = 0xb77a4e;
const DARK_OAK = 0x875437;
const LIGHT_OAK = 0xe5b77d;

export function createAvaHandoff() {
  const group = new Group();
  group.name = 'ava-handoff';
  // Extend the cross-path through the west fence opening to the loading platform.
  block(group, 1.24, -0.014, 0, 0.7, 0.06, 0.9, 0xe8dfc7, false);
  block(group, 0, 0.01, 0, 2.16, 0.045, 1.26, 0x939c92, false);
  block(group, -0.19, 0.026, 0, 1.66, 0.035, 1.0, 0xd9c7a4, false);
  block(group, -1.01, 0.046, 0, 0.14, 0.067, 1.26, 0xf4ebd2, false);
  for (const z of [-0.55, 0.55]) {
    block(group, -0.18, 0.047, z, 1.78, 0.055, 0.1, 0xf4ebd2, false);
    block(group, 0.81, 0.035, z * 0.75, 0.37, 0.011, 0.035, 0xffdf7a, false);
  }
  const waitingSpot = ring(group, 0.17, C.gold, 0.03);
  waitingSpot.position.x = (AVA_HANDOFF_SPOT.x - AVA_HANDOFF.x) / 100;
  waitingSpot.position.z = (AVA_HANDOFF_SPOT.y - AVA_HANDOFF.y) / 100;
  waitingSpot.position.y = 0.045;
  for (const x of [-0.48, 0.48])
    for (const z of [-0.22, 0.22]) block(group, x, 0.33, z, 0.12, 0.57, 0.12, DARK_OAK);
  block(group, 0, 0.19, 0, 1.04, 0.08, 0.49, OAK);
  block(group, 0, 0.63, 0, 1.2, 0.15, 0.62, LIGHT_OAK);
  block(group, 0, 0.56, 0.31, 1.03, 0.12, 0.036, 0x4c7d69);

  for (const [x, height] of [
    [-0.29, 0.17],
    [0.09, 0.22],
  ]) {
    const boxY = 0.704 + height / 2;
    block(group, x, boxY, -0.05, 0.29, height, 0.31, OAK);
    block(group, x, boxY, -0.05, 0.065, height + 0.011, 0.318, C.cream, false);
  }
  block(group, 0.4, 0.724, 0.09, 0.16, 0.025, 0.23, C.cream);
  const title = label(group, 'Ava delivery table', 1.57, 0.29, {
    id: 'ava:handoff',
    kind: 'area',
    mount: 'billboard',
    foreground: '#ffffff',
    background: '#3c725d',
    border: false,
  });
  title.object.position.set(0, 1.11, 0.14);
  return { group, title };
}

export function createAvaDisplay() {
  const group = new Group();
  group.name = 'ava-wooden-display';
  for (const x of [-0.56, 0.56]) block(group, x, 0.7, -0.012, 0.13, 1.3, 0.57, OAK);
  block(group, 0, 0.73, -0.26, 1.16, 0.98, 0.052, DARK_OAK);
  for (const y of [0.21, 0.63, 1.05]) block(group, 0, y, 0, 1.28, 0.095, 0.76, LIGHT_OAK);
  block(group, 0, 1.25, -0.23, 1.18, 0.16, 0.1, OAK);

  for (const x of [-0.38, -0.17, 0.04]) {
    disc(group, x, 0.783, 0.06, 0.08, 0.19, 0xb45137);
    disc(group, x, 0.78, 0.06, 0.082, 0.063, C.cream);
    disc(group, x, 0.891, 0.06, 0.085, 0.028, 0x587262);
  }
  block(group, 0.3, 0.72, 0.057, 0.31, 0.102, 0.36, OAK);
  for (const x of [0.23, 0.37]) {
    sphere(group, x, 0.815, 0.02, 0.079, 0xd8613e);
    sphere(group, x, 0.815, 0.157, 0.076, 0xe98244);
  }
  block(group, -0.25, 0.32, 0.028, 0.39, 0.14, 0.38, OAK);
  block(group, 0.25, 0.32, 0.028, 0.39, 0.14, 0.38, OAK);
  block(group, 0.36, 1.174, 0.02, 0.28, 0.16, 0.23, 0xce815b);
  for (const z of [-0.04, 0.07])
    for (const x of [0.3, 0.42]) sphere(group, x, 1.277, z, 0.07, 0x6f9b61).scale.y *= 0.77;

  const title = label(group, 'Wooden display', 1.12, 0.24, {
    id: 'ava:display',
    kind: 'object',
    mount: 'surface',
    foreground: '#fff8e8',
    background: '#855336',
    border: false,
  });
  title.object.position.set(0, 1.14, 0.37);
  title.object.rotation.x = -0.29;
  return group;
}
