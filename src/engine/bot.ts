// A simple greedy player. Used for balance checks in tests today; a starting
// point for the optional AI opponent in milestone 5.
import { GRAPH } from './graph';
import { attackTargets, previewCombat, reachableNodes, suppliedNodes, unitsAt } from './game';
import type { Action, GameState, Side, Unit } from './types';

function distancesFrom(targets: string[], side: Side): Map<string, number> {
  const dist = new Map<string, number>();
  const q = [...targets];
  for (const t of targets) dist.set(t, 0);
  while (q.length) {
    const cur = q.shift()!;
    for (const nb of GRAPH.neighbours(cur)) {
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

export function botAction(state: GameState): Action {
  const side = state.active;
  const minColumn = side === 'RU' ? 3 : 4; // 1.5:1 for Russia, 2:1 for Ukraine

  if (state.pending) {
    let best: { target: string; col: number } | null = null;
    for (const t of attackTargets(state, state.pending.unitIds)) {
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
  const goalDist = distancesFrom(objectivesFor(state, side), side);

  let best: { score: number; action: Action } | null = null;
  const consider = (score: number, action: Action) => {
    if (!best || score > best.score) best = { score, action };
  };

  for (const [node, stack] of stacks) {
    const ids = stack.map((u) => u.id);
    if (supplied.has(node)) {
      for (const t of attackTargets(state, ids)) {
        const col = previewCombat(state, ids, t).column;
        if (col >= minColumn) consider(col * 10 + (GRAPH.isCity(t) ? 5 : 0), { type: 'attack', unitIds: ids, target: t });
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
