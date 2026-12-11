import { VAULT_DOOR, VAULT_RESTRICTED, type VaultAccess } from '../data/office';
import { avaHandoffUnlocked } from '../data/avaOrders';
import { GAME_CONFIG } from '../data/gameConfig';
import { fisheryUnlocked } from '../data/fishery';
import { northernWalkBound } from '../data/kitchenLayout';
import { MACHINES } from '../data/machines';
import { crossesRect, worldSolids } from '../data/worldLayout';
import type { Rect } from '../data/worldLayout';
import type { GameState, Vec2 } from '../types';

const distance = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y);
type Graph = { solids: Rect[]; nodes: Vec2[]; edges: number[][] };
let topologyKey = '';
const cached = new Map<boolean, Graph>();
function graph(state: GameState, access: VaultAccess) {
  const key = [
    state.upgrades.expansion,
    state.upgrades.secondCashier,
    state.upgrades.thirdCashier,
    state.upgrades.driveThrough,
    state.upgrades.strawberryBeds > 0,
    state.upgrades.wheatPlots > 0,
    state.upgrades.beehives > 0,
    fisheryUnlocked(state),
    avaHandoffUnlocked(state),
    state.career.avaOrders.displayPurchased,
    state.comboDisplay.purchased,
    state.hotFood.purchased,
    ...MACHINES.map(({ upgrade }) => state.upgrades[upgrade] > 0),
  ].join(':');
  if (key !== topologyKey) {
    cached.clear();
    topologyKey = key;
  }
  const authorized = access !== 'public';
  const previous = cached.get(authorized);
  if (previous) return previous;
  const solids = [...worldSolids(state), ...(authorized ? [] : [VAULT_RESTRICTED])];
  const top = northernWalkBound(state);
  const nodes = solids
    .flatMap((r) => [
      { x: r.left - 10, y: r.top - 10 },
      { x: r.right + 10, y: r.top - 10 },
      { x: r.left - 10, y: r.bottom + 10 },
      { x: r.right + 10, y: r.bottom + 10 },
    ])
    .filter(
      (p) =>
        p.x >= GAME_CONFIG.bounds.left &&
        p.x <= GAME_CONFIG.bounds.right &&
        p.y >= top &&
        p.y <= GAME_CONFIG.bounds.bottom &&
        !solids.some((r) => crossesRect(p, p, r)),
    );
  const edges = nodes.map(() => [] as number[]);
  for (let a = 0; a < nodes.length; a++)
    for (let b = a + 1; b < nodes.length; b++)
      if (!solids.some((r) => crossesRect(nodes[a], nodes[b], r))) {
        edges[a].push(b);
        edges[b].push(a);
      }
  const result = { solids, nodes, edges };
  cached.set(authorized, result);
  return result;
}
export function canStand(state: GameState, p: Vec2, access: VaultAccess = 'public'): boolean {
  const b = GAME_CONFIG.bounds;
  return (
    p.x >= b.left &&
    p.x <= b.right &&
    p.y >= northernWalkBound(state) &&
    p.y <= b.bottom &&
    !graph(state, access).solids.some((r) => crossesRect(p, p, r))
  );
}
export const clearWalk = (
  state: GameState,
  from: Vec2,
  to: Vec2,
  access: VaultAccess = 'public',
): boolean => !graph(state, access).solids.some((r) => crossesRect(from, to, r));

/** A new department can add furniture across an actor's already-planned route. */
export function repairWalk(
  state: GameState,
  actor: Vec2 & { path: Vec2[] },
  access: VaultAccess = 'public',
): void {
  let changed = false;
  if (!clearWalk(state, actor, actor, access)) {
    search: for (let radius = 10; radius <= 200; radius += 10) {
      for (let i = 0; i < 16; i++) {
        const candidate = {
          x: actor.x + Math.cos((i * Math.PI) / 8) * radius,
          y: actor.y + Math.sin((i * Math.PI) / 8) * radius,
        };
        if (canStand(state, candidate, access)) {
          Object.assign(actor, candidate);
          changed = true;
          break search;
        }
      }
    }
  }
  let from: Vec2 = actor;
  for (const point of actor.path) {
    if (!clearWalk(state, from, point, access)) changed = true;
    from = point;
  }
  if (changed && actor.path.length)
    actor.path = walkRoute(state, actor, actor.path.at(-1)!, access);
}

/** Cached furniture visibility graph. A route is planned only when a destination changes. */
export function walkRoute(
  state: GameState,
  from: Vec2,
  to: Vec2,
  access: VaultAccess = 'public',
): Vec2[] {
  const g = graph(state, access);
  const clear = (a: Vec2, b: Vec2) => !g.solids.some((r) => crossesRect(a, b, r));
  if (clear(from, to)) return [{ ...to }];
  const nodes = [...g.nodes, { ...from }, { ...to }];
  const start = nodes.length - 2,
    finish = nodes.length - 1;
  const edges = g.edges.map((list) => [...list]);
  edges.push([], []);
  for (const endpoint of [start, finish])
    for (let i = 0; i < g.nodes.length; i++)
      if (clear(nodes[endpoint], nodes[i])) {
        edges[endpoint].push(i);
        edges[i].push(endpoint);
      }
  const costs = nodes.map(() => Infinity),
    previous = nodes.map(() => -1);
  const visited = new Set<number>();
  costs[start] = 0;
  while (visited.size < nodes.length) {
    let next = -1;
    for (let i = 0; i < nodes.length; i++)
      if (
        !visited.has(i) &&
        Number.isFinite(costs[i]) &&
        (next < 0 || costs[i] + distance(nodes[i], to) < costs[next] + distance(nodes[next], to))
      )
        next = i;
    if (next < 0) return []; // Never fall back to walking through a wall.
    if (next === finish) {
      const path: Vec2[] = [];
      for (let i = finish; i !== start; i = previous[i]) path.unshift({ ...nodes[i] });
      return path;
    }
    visited.add(next);
    for (const i of edges[next]) {
      const cost = costs[next] + distance(nodes[next], nodes[i]);
      if (cost < costs[i]) {
        costs[i] = cost;
        previous[i] = next;
      }
    }
  }
  return [];
}
export function exitRoute(state: GameState, from: Vec2): Vec2[] {
  return [
    ...walkRoute(state, from, GAME_CONFIG.entrance),
    { ...GAME_CONFIG.entranceOutside },
    { ...GAME_CONFIG.cartStation },
    { ...GAME_CONFIG.customerExit },
  ];
}

/** Access remains enforced even while an authorized visitor holds the door open. */
export const vaultAccessAllows = (from: Vec2, to: Vec2, access: VaultAccess = 'public'): boolean =>
  access !== 'public' || !crossesRect(from, to, VAULT_RESTRICTED);
export const clearMovement = (
  state: GameState,
  from: Vec2,
  to: Vec2,
  access: VaultAccess,
): boolean =>
  clearWalk(state, from, to, access) &&
  (state.office.doorOpen >= 0.95 || !crossesRect(from, to, VAULT_DOOR.barrier));

/** Old saved routes must not bypass the new secure room or strand an existing visitor. */
export function secureVaultVisitors(state: GameState): void {
  for (const actor of [
    ...state.customers,
    ...state.workers,
    ...[state.security.thief, state.security.police].filter((a): a is NonNullable<typeof a> => !!a),
  ]) {
    const inside = !vaultAccessAllows(actor, actor);
    const destination = actor.path.at(-1) ?? state.workers.find((w) => w === actor)?.target;
    const unsafe =
      inside || actor.path.some((p, i) => !vaultAccessAllows(i ? actor.path[i - 1] : actor, p));
    if (!unsafe) continue;
    if (inside) Object.assign(actor, { x: VAULT_DOOR.x, y: VAULT_DOOR.y - 60 });
    actor.path = destination ? walkRoute(state, actor, destination) : [];
  }
}
