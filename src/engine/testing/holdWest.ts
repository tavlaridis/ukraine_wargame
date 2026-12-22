// A test opponent, not part of the game: a Ukraine that plays the way a good
// human does (modelled on Angelo's saved games). It rushes every brigade it can
// to Kyiv's west bank, holds the roads that feed the city with full stacks,
// counterattacks at once to win back anything there, and leaves the rest of
// the front thin. The computer Ukraine defends more evenly, so games against it
// do not show whether Russia can deal with this.
import { botAction, estimate } from '../bot';
import {
  applyAction,
  attackTargets,
  canDigIn,
  demolishTargets,
  expectedPursuitLoss,
  reachableNodes,
  suppliedNodes,
  unitsAt,
  withSupplyCache,
} from '../game';
import { GRAPH } from '../graph';
import { EDGE_COST } from '../rules';
import type { Action, GameState, Unit } from '../types';

/** Where it wants troops: what each post is worth and how many units it should have. */
const POSTS: Record<string, { value: number; units: number }> = {
  kyiv: { value: 100, units: 3 },
  irpin: { value: 70, units: 3 },
  vasylkiv: { value: 60, units: 2 },
  hostomel: { value: 50, units: 3 },
  makariv: { value: 35, units: 2 },
  mariupol: { value: 30, units: 2 },
  borodianka: { value: 28, units: 2 },
  mykolaiv: { value: 26, units: 3 },
  kramatorsk: { value: 24, units: 3 },
  odesa: { value: 24, units: 2 },
  sloviansk: { value: 20, units: 2 },
  brovary: { value: 15, units: 2 },
  zhytomyr: { value: 12, units: 1 },
  izmail: { value: 8, units: 1 },
};
const valueOf = (id: string) => POSTS[id]?.value ?? (GRAPH.has(id, 'donbas') ? 10 : GRAPH.isCity(id) ? 3 : 1);

/** Road cost between every pair of locations Ukraine may enter. */
const ROADS = new Map<string, Map<string, number>>();
for (const start of GRAPH.nodes.keys()) {
  const cost = new Map([[start, 0]]);
  const open = [start];
  while (open.length) {
    open.sort((a, b) => cost.get(a)! - cost.get(b)!);
    const cur = open.shift()!;
    for (const n of GRAPH.neighbours(cur)) {
      const c = cost.get(cur)! + EDGE_COST[n.type];
      if (GRAPH.has(n.id, 'foreign') || c >= (cost.get(n.id) ?? Infinity)) continue;
      cost.set(n.id, c);
      open.push(n.id);
    }
  }
  ROADS.set(start, cost);
}
const road = (a: string, b: string) => ROADS.get(a)!.get(b) ?? 99;

function attackScore(state: GameState, ids: string[], target: string, from?: string): number {
  const e = estimate(state, ids, target, from);
  const lostPost = state.control[target] === 'RU' && POSTS[target];
  if (e.column < (lostPost ? 2 : 3)) return -99;
  return e.pTake * (valueOf(target) * 0.5 + 3) + e.defLoss * 4 - e.attLoss * 3.5 - 1;
}

/** What Ukraine does next when it holds on to western Kyiv. */
export function holdWestAction(state: GameState): Action {
  if (state.decision) return botAction(state);
  return withSupplyCache(state, () => chooseAction(state));
}

function chooseAction(state: GameState): Action {
  let choice: Action = { type: state.pending ? 'endActivation' : 'pass' };
  let top = state.pending ? 0.5 : 1;
  const consider = (score: number, action: Action) => {
    if (score > top) [top, choice] = [score, action];
  };

  if (state.pending) {
    const ids = state.pending.unitIds;
    for (const target of attackTargets(state, ids)) consider(attackScore(state, ids, target), { type: 'attack', unitIds: ids, target });
    return choice;
  }
  const dig = canDigIn(state, state.units.filter((u) => u.side === 'UA').map((u) => u.id));
  if (dig.length) return { type: 'digIn', unitIds: dig };
  if (state.activation) return { type: 'finishStack' };

  const supplied = suppliedNodes(state, 'UA');
  const stacks = new Map<string, Unit[]>();
  for (const u of state.units) if (u.side === 'UA') stacks.set(u.node, [...(stacks.get(u.node) ?? []), u]);
  const count = (id: string) => stacks.get(id)?.length ?? 0;
  const ruAt = (id: string) => unitsAt(state, id, 'RU').length > 0;
  const nextToRu = (id: string) => GRAPH.neighbours(id).some((n) => ruAt(n.id));
  const ruClose = (id: string) => state.units.some((u) => u.side === 'RU' && road(u.node, id) <= 9);

  // Pull of the posts that are short of troops, or that Russia has taken.
  const posts = Object.entries(POSTS);
  const pull = (id: string) =>
    Math.max(
      0,
      ...posts.map(([post, { value, units }]) => {
        const want = ruAt(post) ? 0.8 : count(post) < units ? 1 - (count(post) / units) * 0.6 : 0;
        return value * want * 0.9 ** road(id, post);
      }),
    );

  for (const [node, all] of stacks) {
    const stack = all.filter((u) => !u.acted);
    if (!stack.length) continue;
    const groups = [stack];
    if (stack.length > 1) groups.push(...stack.map((u) => [u]));
    if (stack.length === 3) groups.push(...stack.map((u) => stack.filter((x) => x !== u)));

    for (const units of groups) {
      const ids = units.map((u) => u.id);
      const staying = all.length - units.length;
      const post = POSTS[node];

      if (supplied.has(node)) {
        for (const target of attackTargets(state, ids)) {
          const vacated = staying || target === 'kyiv' ? 0 : estimate(state, ids, target).pTake * valueOf(node) * 0.3;
          consider(attackScore(state, ids, target) - vacated, { type: 'attack', unitIds: ids, target });
        }
      }

      let leaving = expectedPursuitLoss(state, node, 'UA') * 2;
      if (post && staying < post.units && (nextToRu(node) || ruClose(node))) {
        const defence = units.reduce((n, u) => n + (u.defence * u.steps) / u.maxSteps, 0);
        leaving += post.value * (staying ? 0.35 : 1) * Math.min(1, defence / 10 + 0.4);
      }
      for (const [to, path] of reachableNodes(state, ids)) {
        let score = (pull(to) - pull(node)) * (0.5 + units.length * 0.35) - leaving;
        const room = (POSTS[to]?.units ?? 0) - count(to);
        if (room > 0) score += (POSTS[to].value * 0.25 * Math.min(units.length, room)) / POSTS[to].units;
        for (const n of path.slice(1)) if (state.control[n] === 'RU') score += valueOf(n) * 0.3;
        if (nextToRu(to)) {
          let follow = 0;
          if (supplied.has(to)) {
            for (const n of GRAPH.neighbours(to)) if (ruAt(n.id)) follow = Math.max(follow, attackScore(state, ids, n.id, to));
          }
          score += follow;
          // A lone brigade in the open next to the Russians is thrown away.
          if (!GRAPH.isCity(to) && units.length + count(to) < 2 && follow < 8) score -= 5;
        }
        consider(score, { type: 'move', unitIds: ids, to });
      }
    }
    if (!POSTS[node]) continue;
    for (const u of stack) {
      for (const to of demolishTargets(state, u.id)) if (ruAt(to)) consider(6, { type: 'demolish', unitId: u.id, to });
    }
  }
  return choice;
}

/** Plays a game out: the computer's Russia against this Ukraine. */
export function playAgainstHoldWest(start: GameState): GameState {
  let s = start;
  for (let guard = 0; !s.winner && guard < 4000; guard++) s = applyAction(s, s.active === 'RU' ? botAction(s) : holdWestAction(s));
  return s;
}
