// A simple greedy player. Used for balance checks in tests today; a starting
// point for the optional AI opponent in milestone 5.
import { GRAPH } from './graph';
import {
  attackTargets,
  demolishTargets,
  links,
  logisticsCost,
  previewCombat,
  reachableNodes,
  repairTargets,
  suppliedNodes,
  unitsAt,
} from './game';
import { HEAVY } from './rules';
import type { Action, GameState, Side, Unit } from './types';

function distancesFrom(state: GameState, targets: string[], side: Side, heavy: boolean): Map<string, number> {
  const dist = new Map<string, number>();
  const q = [...targets];
  for (const t of targets) dist.set(t, 0);
  while (q.length) {
    const cur = q.shift()!;
    for (const nb of heavy ? links(state, cur) : GRAPH.neighbours(cur)) {
      if (dist.has(nb.id)) continue;
      if (side === 'UA' && GRAPH.has(nb.id, 'foreign')) continue;
      dist.set(nb.id, dist.get(cur)! + 1);
      q.push(nb.id);
    }
  }
  return dist;
}

function objectivesFor(state: GameState, side: Side): string[] {
  const all = [...GRAPH.nodes.values()];
  if (side === 'RU') {
    return all
      .filter((n) => n.tags.some((t) => t === 'kyiv' || t === 'donbas' || t === 'port'))
      .filter((n) => state.control[n.id] !== 'RU')
      .map((n) => n.id);
  }
  // Ukraine: cities next to the enemy that need defenders.
  return all
    .filter((n) => state.control[n.id] === 'UA' && GRAPH.isCity(n.id))
    .filter((n) => GRAPH.neighbours(n.id).some((nb) => unitsAt(state, nb.id, 'RU').length > 0))
    .map((n) => n.id);
}

/** Lets balance runs compare games with and without Ukrainian bridge demolition. */
export let BOT_DEMOLISH = true;
export const setBotDemolish = (on: boolean) => {
  BOT_DEMOLISH = on;
};

export function botAction(state: GameState): Action {
  const side = state.active;
  const minColumn = side === 'RU' ? 3 : 4; // 1.5:1 for Russia, 2:1 for Ukraine

  if (state.pending) {
    let best: { target: string; col: number } | null = null;
    for (const t of attackTargets(state, state.pending.unitIds)) {
      if (logisticsCost(side, t) > state.logistics) continue;
      const col = previewCombat(state, state.pending.unitIds, t).column;
      if (!best || col > best.col) best = { target: t, col };
    }
    if (best && best.col >= minColumn) return { type: 'attack', unitIds: state.pending.unitIds, target: best.target };
    return { type: 'endActivation' };
  }

  const supplied = suppliedNodes(state, side);
  const stacks = new Map<string, Unit[]>();
  for (const u of state.units) {
    if (u.side !== side || u.acted) continue;
    stacks.set(u.node, [...(stacks.get(u.node) ?? []), u]);
  }
  const goals = objectivesFor(state, side);
  const distHeavy = distancesFrom(state, goals, side, true);
  const distLight = state.blownBridges.length ? distancesFrom(state, goals, side, false) : distHeavy;

  let best: { score: number; action: Action } | null = null;
  const consider = (score: number, action: Action) => {
    if (!best || score > best.score) best = { score, action };
  };

  for (const [node, stack] of stacks) {
    const ids = stack.map((u) => u.id);
    const goalDist = stack.some((u) => HEAVY.includes(u.type)) ? distHeavy : distLight;
    if (supplied.has(node)) {
      for (const t of attackTargets(state, ids)) {
        if (logisticsCost(side, t) > state.logistics) continue;
        const col = previewCombat(state, ids, t).column;
        if (col >= minColumn) consider(col * 10 + (GRAPH.isCity(t) ? 5 : 0), { type: 'attack', unitIds: ids, target: t });
      }
    }
    // Ukraine blows bridges in the face of the enemy; Russia bridges them again.
    if (side === 'UA' && BOT_DEMOLISH) {
      for (const to of demolishTargets(state, ids[0])) {
        const threatened = unitsAt(state, to, 'RU').length > 0 || GRAPH.neighbours(to).some((n) => unitsAt(state, n.id, 'RU').length > 0);
        if (threatened) consider(25, { type: 'demolish', unitId: ids[0], to });
      }
    }
    if (side === 'RU') {
      for (const u of stack) {
        const to = repairTargets(state, u.id)[0];
        if (to) consider(22, { type: 'repair', unitId: u.id, to });
      }
    }
    // Ukrainian units already holding a threatened city stay and dig in.
    if (side === 'UA' && GRAPH.isCity(node) && goalDist.get(node) === 0) continue;
    const here = goalDist.get(node) ?? 99;
    for (const [dest] of reachableNodes(state, ids)) {
      const d = goalDist.get(dest) ?? 99;
      if (d >= here) continue;
      if (side === 'RU' && !supplied.has(dest) && d !== 0) continue;
      consider((here - d) * 4 + (d === 0 ? 6 : 0), { type: 'move', unitIds: ids, to: dest });
    }
  }
  return best ? (best as { action: Action }).action : { type: 'pass' };
}
