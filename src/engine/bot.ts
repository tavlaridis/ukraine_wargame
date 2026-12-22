// The computer opponent. It plays either side with the same rules a human
// has, scoring every legal action it can see and taking the best one.
//
// Russia: build a value map of what it still needs (Kyiv, every Donbas
// objective, the ports), drive concentrated stacks toward it, take attacks
// whose expected result is worth the Logistics and the initiative risk, and
// keep a garrison on objectives it has taken. It opens with a race to surround
// Kyiv (or for the ports) and leaves the Donbas for later; if Kyiv is still open
// after a week it turns to the coast.
//
// Ukraine: work out how much Russian strength threatens each city it holds,
// keep enough defenders in the cities that matter (Kyiv above all, with a full
// stack, and always at least one Donbas objective), feed reinforcements toward
// the worst gaps, counterattack to retake objectives and the roads into Kyiv or at good odds
// (bringing up a unit and striking together with the troops already there), and
// otherwise stay put so its units dig in.
//
// Both sides order every unit that can to dig in (a free order that moving
// later cancels).
//
// The bot reads the true game state, so under fog of war it knows which
// units sit in the stacks it can see. Positions are never hidden in this game,
// so this only spares it guessing unit strengths.
import { GRAPH } from './graph';
import {
  airdropTargets,
  attackTargets,
  canDigIn,
  initiativeHeld,
  demolishTargets,
  expectedPursuitLoss,
  holdColumn,
  isEncircled,
  links,
  other,
  previewCombat,
  reachableNodes,
  repairTargets,
  suppliedNodes,
  withSupplyCache,
  unitsAt,
} from './game';
import { CRT, LAST_DAY } from './rules';
import { botDecision } from './events';
import { supportOn, supportWeight } from './support';
import type { Action, Difficulty, GameState, Side, Unit } from './types';

/** Extra pull of an air assault onto an airfield over any other drop zone. */
const AIRFIELD_DROP_BONUS = 3;

/** What the bot thinks one step lost to a free hit on leaving contact is worth. */
const PURSUIT_STEP_COST = 2;

/** What each point of Western support a city carries adds to its worth, for each side. Exported so balance sims can tune it. */
export const SUPPORT_PULL = { RU: 1, UA: 4 };

/** How far away (in roads) Russian units count toward storming a fortress city. */
const FORTRESS_RANGE = 4;
/** Share of its value a fortress city keeps as a pull on Russian stacks (the rest moves to its ring). */
const FORTRESS_PULL = 0.25;
/** A city is a fortress when Russia's best nearby stack would attack it below this odds column (1 = 1:2). */
const FORTRESS_COLUMN = 1;

// ---------------------------------------------------------------------------
// Static map facts

/** Roads between every pair of locations, ignoring who holds them. */
const DIST: Map<string, Map<string, number>> = (() => {
  const all = new Map<string, Map<string, number>>();
  for (const start of GRAPH.nodes.keys()) {
    const d = new Map<string, number>([[start, 0]]);
    const q = [start];
    while (q.length) {
      const cur = q.shift()!;
      for (const nb of GRAPH.neighbours(cur)) {
        if (d.has(nb.id)) continue;
        d.set(nb.id, d.get(cur)! + 1);
        q.push(nb.id);
      }
    }
    all.set(start, d);
  }
  return all;
})();

const dist = (a: string, b: string) => DIST.get(a)?.get(b) ?? 99;
const ALL_NODES = [...GRAPH.nodes.keys()];
const tagged = (tag: Parameters<typeof GRAPH.has>[1]) => ALL_NODES.filter((id) => GRAPH.has(id, tag));
const DONBAS = tagged('donbas');
const PORTS = tagged('port');
const KYIV = tagged('kyiv');
const LIFELINES = new Set(KYIV.flatMap((k) => GRAPH.neighbours(k).map((n) => n.id)));

const strength = (base: number, u: Unit) => (base * u.steps) / u.maxSteps;
const attackOf = (u: Unit) => strength(u.attack, u) * (u.tired ? 0.5 : 1);
const terrain = (id: string) => (GRAPH.has(id, 'major_city') ? 2 : GRAPH.isCity(id) ? 1.5 : 1);

// ---------------------------------------------------------------------------
// Combat estimates

interface Estimate {
  column: number;
  /** Chance the target location ends up empty of defenders. */
  pTake: number;
  /** Chance the attack neither takes the location nor forces a retreat (costs Russia initiative). */
  pFail: number;
  defLoss: number;
  attLoss: number;
  cost: number;
}

/** Expected result of an attack, read off the combat results table. `from` lets the bot price a move-then-attack. */
export function estimate(state: GameState, ids: string[], target: string, from?: string, push = false): Estimate {
  let s = state;
  if (from) {
    const moving = new Set(ids);
    s = { ...state, units: state.units.map((u) => (moving.has(u.id) ? { ...u, node: from } : u)) };
  }
  const side = s.units.find((u) => u.id === ids[0])!.side;
  const p = previewCombat(s, ids, target, push);
  const defSteps = unitsAt(s, target, other(side)).reduce((n, u) => n + u.steps, 0);
  const hold = holdColumn(s, target, other(side));
  let pTake = 0;
  let pFail = 0;
  let defLoss = 0;
  let attLoss = 0;
  for (const [al, dl, r] of CRT[p.column]) {
    const retreat = r === 1 && p.column >= hold;
    if (dl >= defSteps || retreat) pTake += 1 / 6;
    else if (!retreat) pFail += 1 / 6;
    defLoss += Math.min(dl, defSteps) / 6;
    attLoss += al / 6;
  }
  return { column: p.column, pTake, pFail, defLoss, attLoss, cost: p.logisticsCost };
}

// ---------------------------------------------------------------------------
// Candidate actions

interface Candidate {
  score: number;
  action: Action;
}

/**
 * How the bot plays this turn. On easy it adds a random wobble to every score,
 * so it often picks a merely decent action over the best one, and it attacks
 * less readily. The wobble is seeded from the game state, so a game replays
 * the same way and tests stay deterministic.
 */
interface Style {
  noise: number;
  /** Extra odds columns the bot wants before it attacks. */
  caution: number;
  /** How much of the threat Ukraine's garrisons try to match (1 = fully). */
  guard: number;
  seed: number;
}

const NORMAL: Style = { noise: 0, caution: 0, guard: 1, seed: 0 };
let style: Style = NORMAL;

function hash(a: number, b: number): number {
  let h = (a ^ Math.imul(b + 0x9e3779b9, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function best(cands: Candidate[]): Candidate | null {
  let top: Candidate | null = null;
  let topScore = -Infinity;
  cands.forEach((c, i) => {
    const sc = style.noise ? c.score + (hash(style.seed, i) - 0.5) * 2 * style.noise : c.score;
    if (sc > topScore) {
      top = c;
      topScore = sc;
    }
  });
  return top;
}

/** The sets of units the bot considers moving together from one location: the whole stack and each unit alone. */
function subsets(stack: Unit[]): string[][] {
  const ids = stack.map((u) => u.id);
  if (ids.length === 1) return [ids];
  return [ids, ...ids.map((id) => [id])];
}

function myStacks(state: GameState, side: Side): Map<string, Unit[]> {
  const stacks = new Map<string, Unit[]>();
  for (const u of state.units) {
    if (u.side !== side || u.acted) continue;
    stacks.set(u.node, [...(stacks.get(u.node) ?? []), u]);
  }
  return stacks;
}

// ---------------------------------------------------------------------------
// Russia


/**
 * Russia's plan: take Kyiv, or cut Ukraine off from the sea by taking every
 * port. Either way it needs the whole Donbas. The opening plan comes from the
 * game's seed, so it is the same on reload and the human player can't see it.
 */
export type RuPlan = 'kyiv' | 'coast';
export const COAST_PLAN_CHANCE = 0.3;
/** What Kyiv is still worth to Russia when it is going for the coast. */
const COAST_PLAN_KYIV = 20;
export const ruOpeningPlan = (state: GameState): RuPlan => (hash(state.seed, 0x5eed) < COAST_PLAN_CHANCE ? 'coast' : 'kyiv');
/** From this day on, Russia gives up on a Kyiv it has neither taken nor surrounded, and goes for the coast. */
export const REPLAN_DAY = 7;
/**
 * The plan Russia follows now. A Kyiv still open to the west after the first
 * week will not fall before the clock runs out, while the troops Ukraine sent
 * there are missing in the south. If the ring closes after all, Kyiv is the goal again.
 */
export function ruPlan(state: GameState): RuPlan {
  const opening = ruOpeningPlan(state);
  if (opening === 'coast' || state.day < REPLAN_DAY || KYIV.every((k) => state.control[k] === 'RU')) return opening;
  return [...LIFELINES].every((l) => unitsAt(state, l, 'RU').length > 0) ? 'kyiv' : 'coast';
}

/**
 * The opening race. For the first OPENING_DAYS days the Donbas can wait: it
 * falls in nearly every game anyway, while Kyiv and the ports fill up with
 * Ukrainian reinforcements by the day. So the Donbas counts for less, and the
 * locations around Kyiv, which cut it off, count for more.
 */
const OPENING_DAYS = 2;
const OPENING_DONBAS = 0.15;
const OPENING_KYIV_RING = 1.6;

/** The objectives Russia besieges: Kyiv (or every port, going for the coast), the Donbas, and Odesa. */
const ruGoals = (state: GameState) => (ruPlan(state) === 'coast' ? [...KYIV, ...DONBAS, ...PORTS] : [...KYIV, ...DONBAS, 'odesa']);

/** What a location is worth to Russia if it does not hold it yet. */
function ruValue(state: GameState, id: string): number {
  if (state.control[id] === 'RU') return 0;
  const uaDonbas = DONBAS.filter((d) => state.control[d] !== 'RU').length;
  const coast = ruPlan(state) === 'coast';
  // Going for the coast, Kyiv is only pinned: worth taking if it is handed over.
  if (GRAPH.has(id, 'kyiv')) return coast ? COAST_PLAN_KYIV : 60;
  // The last Donbas objectives decide the game: Russia needs every one.
  if (GRAPH.has(id, 'donbas')) return (30 + 30 / Math.max(1, uaDonbas)) * (state.day <= OPENING_DAYS ? OPENING_DONBAS : 1);
  if (GRAPH.has(id, 'port')) {
    if (!coast) return id === 'odesa' ? 14 : 8;
    // Cutting Ukraine off from the sea takes every port, so the last ones matter most.
    const uaPorts = PORTS.filter((p) => state.control[p] !== 'RU').length;
    return (id === 'odesa' ? 35 : 25) + 25 / Math.max(1, uaPorts);
  }
  const support = supportOn(state) ? supportWeight(id) * SUPPORT_PULL.RU : 0;
  if (GRAPH.has(id, 'major_city')) return 6 + support;
  if (GRAPH.isCity(id)) return 2 + support;
  return 0.5;
}

/** How much Russia wants to keep a location it holds (objectives it has taken). */
function ruHoldValue(state: GameState, id: string): number {
  if (GRAPH.has(id, 'kyiv')) return 60;
  if (GRAPH.has(id, 'donbas')) return 35;
  if (GRAPH.has(id, 'port')) return ruPlan(state) === 'coast' ? 35 : 10;
  if (GRAPH.isCity(id)) return 3;
  return 0;
}

/**
 * Locations around a strongly held objective that Russia wants to sit on, to
 * cut it off from the western rear and put it under siege.
 */
function ruRing(state: GameState): Map<string, number> {
  const ring = new Map<string, number>();
  for (const k of ruGoals(state)) {
    if (state.control[k] === 'RU' || unitsAt(state, k, 'UA').length === 0) continue;
    const v = ruValue(state, k) * 0.5 * (GRAPH.has(k, 'kyiv') && state.day <= OPENING_DAYS ? OPENING_KYIV_RING : 1);
    for (const nb of GRAPH.neighbours(k)) {
      if (GRAPH.has(nb.id, 'foreign')) continue;
      ring.set(nb.id, Math.max(ring.get(nb.id) ?? 0, v));
    }
  }
  return ring;
}

/**
 * Objectives Ukraine holds so strongly that even Russia's three best nearby
 * units, stacked next door, could only attack them at 1:3 (in neutral
 * weather): for example a dug-in Kyiv garrison facing Western anti-tank weapons. Storming them is hopeless, so the bot must cut them off
 * instead, and paths do not run through them.
 */
function ruFortresses(state: GameState): Set<string> {
  const forts = new Set<string>();
  // Late on there is no time to go round: straight at them.
  if (urgency(state) >= STORM_URGENCY) return forts;
  const neutral: GameState = { ...state, weather: 'overcast' };
  for (const k of ruGoals(state)) {
    if (state.control[k] === 'RU' || unitsAt(state, k, 'UA').length === 0) continue;
    const near = state.units
      .filter((u) => u.side === 'RU' && dist(u.node, k) <= FORTRESS_RANGE)
      .sort((a, b) => attackOf(b) - attackOf(a))
      .slice(0, 3);
    const from = GRAPH.neighbours(k).find((n) => !GRAPH.has(n.id, 'foreign'))?.id;
    if (!from || near.length === 0) {
      forts.add(k);
      continue;
    }
    const ids = new Set(near.map((u) => u.id));
    const s = { ...neutral, units: neutral.units.map((u) => (ids.has(u.id) ? { ...u, node: from, tired: false } : u)) };
    if (previewCombat(s, [...ids], k).column < FORTRESS_COLUMN) forts.add(k);
  }
  return forts;
}

/** Road distances from `start`, over intact bridges, not passing through `blocked` locations. */
function distancesAvoiding(state: GameState, start: string, blocked: Set<string>): Map<string, number> {
  const d = new Map<string, number>([[start, 0]]);
  const q = [start];
  while (q.length) {
    const cur = q.shift()!;
    if (cur !== start && blocked.has(cur)) continue;
    for (const nb of links(state, cur)) {
      if (d.has(nb.id)) continue;
      d.set(nb.id, d.get(cur)! + 1);
      q.push(nb.id);
    }
  }
  return d;
}

/**
 * Attraction of each location for Russian stacks: the best nearby prize,
 * fading with distance. A fortress pulls only weakly itself; its ring pulls
 * instead, and distances go around it, so stacks queueing in front of a city
 * they cannot storm look for the way round (across another bridge) to cut it off.
 */
function ruPotential(state: GameState, ring: Map<string, number>): Map<string, number> {
  const forts = ruFortresses(state);
  const goals = ALL_NODES.map((id) => ({ id, v: ruValue(state, id) * (forts.has(id) ? FORTRESS_PULL : 1) })).filter((g) => g.v >= 5);
  for (const [id, v] of ring) if (unitsAt(state, id, 'RU').length === 0) goals.push({ id, v });
  const pot = new Map<string, number>(ALL_NODES.map((id) => [id, 0]));
  for (const g of goals) {
    const d = forts.size || state.blownBridges.length ? distancesAvoiding(state, g.id, forts) : DIST.get(g.id)!;
    for (const id of ALL_NODES) pot.set(id, Math.max(pot.get(id)!, g.v * 0.72 ** (d.get(id) ?? 99)));
  }
  return pot;
}

/**
 * Russia's clock. Over the last URGENCY_DAYS days urgency climbs from 0 to 1:
 * its own losses count for less and less, it attacks at worse and worse odds,
 * and by the end it throws everything at what it still needs, since the
 * divisions are no use to it once the clock runs out.
 */
export const URGENCY_DAYS = 7;
export const urgency = (state: GameState) => Math.max(0, Math.min(1, (state.day - (LAST_DAY - URGENCY_DAYS)) / URGENCY_DAYS));
/** From this urgency on, Russia stops going round fortress cities and goes straight at them. */
const STORM_URGENCY = 0.6;

function ruAttackScore(state: GameState, ids: string[], target: string, ring: Map<string, number>, from?: string): number {
  const e = estimate(state, ids, target, from);
  const u = urgency(state);
  // Taking a ring position around a fortress city is worth nearly as much as the city.
  const stake = Math.max(ruValue(state, target), ring.get(target) ?? 0);
  if (e.cost > state.logistics) return -99;
  // Odds Russia will accept: 1.5:1 at first, then 1:2, and at the end any odds against an objective.
  const objective = stake >= 5;
  const minColumn = (objective && u >= 0.7 ? 0 : u >= 0.3 ? 1 : 2) + style.caution;
  if (e.column < minColumn) return -99;
  const careful =
    e.pTake * (stake + 3) +
    // Wearing down the garrison of something Russia needs is progress even when the attack fails.
    e.defLoss * (2.5 + stake / 10 + u * 2) -
    e.attLoss * (3.5 - u * 1.5) -
    e.pFail * 1.2 * (1 - u) -
    e.cost * (state.logistics - e.cost < 2 ? 3 : 1.5) * (1 - u * 0.5);
  if (!objective) return careful;
  // All out: every step off a garrison Russia needs is progress; its own losses hardly count.
  const allOut = e.pTake * (stake + 3) + e.defLoss * stake * 0.4 - e.attLoss * 0.5 - e.cost * 0.3;
  return careful * (1 - u) + allOut * u;
}

function pendingMovers(state: GameState): string[] {
  return state.pending!.unitIds.filter((id) => state.units.find((u) => u.id === id)?.acted);
}

function botRussia(state: GameState): Action {
  if (state.pending) {
    const movers = pendingMovers(state);
    const scored = attackTargets(state, movers).map((t) => ({
      score: ruAttackScore(state, movers, t, ruRing(state)),
      action: { type: 'attack', unitIds: movers, target: t } as Action,
    }));
    const top = best(scored);
    return top && top.score > 0.5 ? top.action : { type: 'endActivation' };
  }

  const supplied = suppliedNodes(state, 'RU');
  // A Ukrainian-held city blocks supply until Russia takes it, so an empty one
  // counts as supplied when a supplied location is next door: walking in takes it.
  // Not on day 1 of the Kyiv plan, which spends its opening on the airborne strike.
  const ring = ruRing(state);
  const canSupply = (dest: string) =>
    supplied.has(dest) || ((state.day > 1 || ruPlan(state) === 'coast') && links(state, dest).some((n) => supplied.has(n.id)));
  const pot = ruPotential(state, ring);
  const cands: Candidate[] = [];
  const friends0 = (id: string) => unitsAt(state, id, 'RU').length;
  const uaNear = (id: string) => GRAPH.neighbours(id).some((n) => unitsAt(state, n.id, 'UA').length > 0);

  for (const [node, stack] of myStacks(state, 'RU')) {
    // Leaving an objective Russia holds, next to Ukrainian troops, hands it back.
    const holdCost = (leaving: number) =>
      leaving === unitsAt(state, node, 'RU').length && uaNear(node)
        ? Math.max(ruHoldValue(state, node) * 0.8, (ring.get(node) ?? 0) * 0.9)
        : 0;

    for (const ids of subsets(stack)) {
      const units = ids.map((id) => stack.find((u) => u.id === id)!);
      const power = units.reduce((s, u) => s + attackOf(u), 0);
      const weight = Math.min(1.5, power / 10);
      // Pulling out of contact draws free hits from every enemy next door.
      const pursuitCost = expectedPursuitLoss(state, node, 'RU') * PURSUIT_STEP_COST;

      if (supplied.has(node)) {
        for (const t of attackTargets(state, ids)) {
          const sc = ruAttackScore(state, ids, t, ring);
          // Attackers that take the position move in, leaving their own behind.
          if (sc > -99) cands.push({ score: sc - estimate(state, ids, t).pTake * holdCost(ids.length) * 0.5, action: { type: 'attack', unitIds: ids, target: t } });
        }
      }

      for (const [dest, path] of reachableNodes(state, ids)) {
        if (!canSupply(dest)) continue;
        let score = (pot.get(dest)! - pot.get(node)!) * weight - pursuitCost;
        for (const n of path.slice(1)) score += ruValue(state, n) * 0.6;
        score -= holdCost(ids.length);
        // Close the ring around a city Russia cannot storm.
        if (ring.has(dest) && friends0(dest) === 0) score += ring.get(dest)! * 0.8;
        // Join friends to build a stack that can break a line.
        const friends = unitsAt(state, dest, 'RU').length;
        if (friends > 0 && uaNear(dest)) score += 1;
        // Garrison an exposed objective.
        if (ruHoldValue(state, dest) > 0 && state.control[dest] === 'RU' && friends === 0 && uaNear(dest)) score += ruHoldValue(state, dest) * 0.3;
        // Move and attack in one action.
        if (uaNear(dest)) {
          let follow = 0;
          for (const nb of GRAPH.neighbours(dest)) {
            if (unitsAt(state, nb.id, 'UA').length) follow = Math.max(follow, ruAttackScore(state, ids, nb.id, ring, dest));
          }
          score += Math.max(0, follow);
        }
        cands.push({ score, action: { type: 'move', unitIds: ids, to: dest } });
      }

      // Airborne units: one air assault each, toward the prizes.
      if (ids.length === 1 && units[0].type === 'airborne') {
        for (const dest of airdropTargets(state, ids[0])) {
          if (!supplied.has(dest)) continue;
          let score = (pot.get(dest)! - pot.get(node)!) * weight * 1.2 + ruValue(state, dest) * 0.6 - holdCost(1);
          if (ring.has(dest) && friends0(dest) === 0) score += ring.get(dest)! * 0.8;
          // Seizing an airfield lets the transports land: the drop the planners wanted.
          if (GRAPH.has(dest, 'airfield')) score += AIRFIELD_DROP_BONUS;
          if (uaNear(dest)) {
            let follow = 0;
            for (const nb of GRAPH.neighbours(dest)) {
              if (unitsAt(state, nb.id, 'UA').length) follow = Math.max(follow, ruAttackScore(state, ids, nb.id, ring, dest));
            }
            score += Math.max(0, follow) - 1;
          }
          cands.push({ score, action: { type: 'airdrop', unitId: ids[0], to: dest } });
        }
      }
    }

    // Engineers span blown bridges on the way to the prizes.
    for (const u of stack) {
      for (const to of repairTargets(state, u.id)) {
        if (pot.get(to)! > pot.get(node)!) cands.push({ score: 3, action: { type: 'repair', unitId: u.id, to } });
      }
    }
  }

  const top = best(cands);
  return top && top.score > 0.5 ? top.action : { type: 'pass' };
}

// ---------------------------------------------------------------------------
// Ukraine

/** How much Ukraine cares about holding a location. */
function uaValue(state: GameState, id: string): number {
  let v = 1;
  if (GRAPH.has(id, 'kyiv')) v = 100;
  else if (GRAPH.has(id, 'donbas')) {
    // Russia needs every Donbas objective, so the last ones Ukraine holds matter most.
    const held = DONBAS.filter((d) => state.control[d] === 'UA').length;
    v = 15 + 60 / Math.max(1, held);
  } else if (GRAPH.has(id, 'port')) {
    const held = PORTS.filter((d) => state.control[d] === 'UA').length;
    v = (id === 'odesa' ? 25 : 8) + 30 / Math.max(1, held);
  } else if (GRAPH.has(id, 'major_city')) v = 20;
  else if (GRAPH.isCity(id)) v = 6;
  // Losing a city costs Western support, and with it aid and reinforcements.
  if (supportOn(state)) v += supportWeight(id) * SUPPORT_PULL.UA;
  if (GRAPH.has(id, 'supply_ua')) v = Math.max(v, 8);
  // The roads into Kyiv keep it supplied: if Russia sits on all of them, it is under siege.
  if (LIFELINES.has(id)) v = Math.max(v, 40);
  return v;
}

/** Russian strength that could hit each location within about two days. */
function ruThreat(state: GameState): Map<string, number> {
  const threat = new Map<string, number>();
  const ru = state.units.filter((u) => u.side === 'RU');
  for (const id of ALL_NODES) {
    let t = 0;
    for (const u of ru) {
      const d = dist(u.node, id);
      if (d === 0) continue;
      t += attackOf(u) * (d === 1 ? 1 : d === 2 ? 0.55 : d === 3 ? 0.25 : 0);
    }
    threat.set(id, t);
  }
  return threat;
}

/** How many units Ukraine wants in Kyiv from the first day (a full stack). */
const KYIV_GARRISON = 3;
/** Defence points each unit short of that garrison counts as. */
const KYIV_MISSING_UNIT = 10;

const uaDefence = (units: Unit[], node: string) =>
  units.reduce((s, u) => s + strength(u.defence, u) * (u.dugIn ? 1.3 : 1), 0) * terrain(node);

/** The sets of units that can attack together when `movers` arrive where `mates` are standing ready. */
function strikeGroups(movers: string[], mates: string[]): string[][] {
  const groups = [movers, ...mates.map((id) => [...movers, id])];
  if (mates.length > 1) groups.push([...movers, ...mates]);
  return groups;
}

/**
 * Whether an attack out of Kyiv could cost Ukraine the city. Attackers that win
 * move into the location they took, so sending everyone leaves Kyiv empty. That
 * is only safe while no Russian unit can get there at once and Ukraine has an
 * action left to fill it again.
 */
function abandonsKyiv(state: GameState, ids: string[], target: string, node: string): boolean {
  if (!GRAPH.has(node, 'kyiv')) return false;
  const going = new Set(ids);
  if (unitsAt(state, node, 'UA').some((u) => !going.has(u.id))) return false;
  if (state.actionsLeft.UA < 2) return true;
  const after: GameState = {
    ...state,
    active: 'RU',
    pending: null,
    activation: null,
    control: { ...state.control, [target]: 'UA' },
    units: state.units.filter((u) => u.side === 'UA' || u.node !== target).map((u) => (going.has(u.id) ? { ...u, node: target } : u)),
  };
  return after.units.some(
    (u) => u.side === 'RU' && !u.acted && (reachableNodes(after, [u.id]).has(node) || (u.type === 'airborne' && airdropTargets(after, u.id).includes(node))),
  );
}

function botUkraine(state: GameState): Action {
  if (state.pending) {
    const movers = pendingMovers(state);
    const mates = state.pending.unitIds.filter((id) => !movers.includes(id));
    const scored = strikeGroups(movers, mates).flatMap((ids) =>
      attackTargets(state, ids).map((t) => ({
        score: uaAttackScore(state, ids, t, state.pending!.node, 0),
        action: { type: 'attack', unitIds: ids, target: t } as Action,
      })),
    );
    const top = best(scored);
    return top && top.score > 1 ? top.action : { type: 'endActivation' };
  }

  const threat = ruThreat(state);
  const value = new Map(ALL_NODES.map((id) => [id, uaValue(state, id)]));
  const garrison = new Map<string, Unit[]>();
  for (const u of state.units) if (u.side === 'UA') garrison.set(u.node, [...(garrison.get(u.node) ?? []), u]);

  // Shortfall of defence against threat, for the locations Ukraine holds.
  const deficit = (id: string, units: Unit[]) => {
    if (state.control[id] !== 'UA' || value.get(id)! < 5) return 0;
    const t = threat.get(id)!;
    if (t <= 0) return 0;
    // Kyiv keeps a standing garrison even before the Russians arrive.
    const kyiv = GRAPH.has(id, 'kyiv');
    const want = Math.max(t * 1.1, kyiv ? 14 : 0) * style.guard;
    const missing = kyiv ? Math.max(0, KYIV_GARRISON - units.length) * KYIV_MISSING_UNIT : 0;
    return Math.max(0, want - uaDefence(units, id)) + missing;
  };
  const need = new Map(ALL_NODES.map((id) => [id, deficit(id, garrison.get(id) ?? [])]));
  // Pull toward the worst shortfalls, fading with distance.
  const pull = new Map<string, number>();
  const needy = ALL_NODES.filter((id) => need.get(id)! > 0);
  for (const id of ALL_NODES) {
    let p = 0;
    for (const n of needy) p = Math.max(p, (value.get(n)! * Math.min(need.get(n)!, 12)) / 12 * 0.7 ** dist(id, n));
    pull.set(id, p);
  }

  const supplied = suppliedNodes(state, 'UA');
  const cands: Candidate[] = [];

  for (const [node, stack] of myStacks(state, 'UA')) {
    const here = garrison.get(node) ?? [];
    const needHere = need.get(node)!;
    const leaveCost = (ids: string[]) => {
      const rest = here.filter((u) => !ids.includes(u.id));
      const after = deficit(node, rest);
      let c = ((after - needHere) * value.get(node)!) / 10;
      // Walking out of a threatened city throws away dug-in defenders.
      if (rest.length === 0 && threat.get(node)! > 0 && value.get(node)! >= 5) c += value.get(node)! * 0.2;
      // Kyiv's garrison never walks out while Russians are within reach.
      if (GRAPH.has(node, 'kyiv') && threat.get(node)! > 0) c += 40 * ids.length;
      return c;
    };

    for (const ids of subsets(stack)) {
      const units = ids.map((id) => stack.find((u) => u.id === id)!);
      if (supplied.has(node)) {
        for (const t of attackTargets(state, ids)) {
          const sc = uaAttackScore(state, ids, t, node, leaveCost(ids));
          if (sc > -99) cands.push({ score: sc, action: { type: 'attack', unitIds: ids, target: t } });
        }
      }

      const leave = leaveCost(ids) + expectedPursuitLoss(state, node, 'UA') * PURSUIT_STEP_COST;
      for (const [dest, path] of reachableNodes(state, ids)) {
        const destUnits = [...(garrison.get(dest) ?? []), ...units];
        const before = need.get(dest)!;
        const after = deficit(dest, destUnits);
        let score = ((before - after) * value.get(dest)!) / 10;
        score += (pull.get(dest)! - pull.get(node)!) * 0.5;
        // Retake ground on the way, above all objectives.
        for (const n of path.slice(1)) if (state.control[n] === 'RU') score += uaValue(state, n) * 0.5;
        // An open field next to the Russians is a bad place to stand.
        if (!GRAPH.isCity(dest) && threat.get(dest)! > uaDefence(destUnits, dest) * 1.5) score -= 3;
        // Come up and counterattack in one action, together with the troops already there.
        if (supplied.has(dest)) {
          let follow = 0;
          const mates = (garrison.get(dest) ?? []).filter((u) => !u.acted).map((u) => u.id);
          for (const nb of GRAPH.neighbours(dest)) {
            if (!unitsAt(state, nb.id, 'RU').length) continue;
            for (const g of strikeGroups(ids, mates)) follow = Math.max(follow, uaAttackScore(state, g, nb.id, dest, 0, dest));
          }
          score += follow;
        }
        score -= leave;
        cands.push({ score, action: { type: 'move', unitIds: ids, to: dest } });
      }
    }

    // Blow the bridges in front of the Russians, above all on the roads to Kyiv.
    for (const u of stack) {
      for (const to of demolishTargets(state, u.id)) {
        const ruClose = unitsAt(state, to, 'RU').length > 0 || GRAPH.neighbours(to).some((n) => unitsAt(state, n.id, 'RU').length > 0);
        if (!ruClose) continue;
        const guards = Math.max(value.get(node)!, ...KYIV.map((k) => (dist(node, k) <= 1 ? 60 : 0)));
        cands.push({ score: 4 + guards / 10, action: { type: 'demolish', unitId: u.id, to } });
      }
    }
  }

  const top = best(cands);
  return top && top.score > 1 ? top.action : { type: 'pass' };
}

function uaAttackScore(state: GameState, ids: string[], target: string, node: string, leaveCost: number, from?: string): number {
  const e = estimate(state, ids, target, from);
  if (e.column < 3 + style.caution) return -99;
  if (abandonsKyiv(state, ids, target, node)) return -99;
  // Retaking an objective is worth far more than killing steps.
  let stake = state.control[target] === 'RU' ? uaValue(state, target) * (GRAPH.has(target, 'donbas') || GRAPH.has(target, 'kyiv') ? 1 : 0.5) : 2;
  // Breaking a siege ring around Kyiv.
  if (LIFELINES.has(target)) {
    const blocked = [...LIFELINES].filter((l) => unitsAt(state, l, 'RU').length > 0).length;
    if (KYIV.some((k) => isEncircled(state, k, 'UA'))) stake = Math.max(stake, 40);
    else if (blocked >= LIFELINES.size - 1) stake = Math.max(stake, 25);
  }
  const holdOn = node && unitsAt(state, node, 'UA').some((u) => u.dugIn) ? 1.5 : 0;
  return e.pTake * (stake - leaveCost) + e.defLoss * 3.5 - e.attLoss * 4 - holdOn - 1;
}

// ---------------------------------------------------------------------------

/** Bot tuning per difficulty. Only the computer's side in a human-vs-computer game uses it. */
export const DIFFICULTY_STYLE: Record<Difficulty, Omit<Style, 'seed'>> = {
  easy: { noise: 6, caution: 1, guard: 0.8 },
  normal: { noise: 0, caution: 0, guard: 1 },
  hard: { noise: 0, caution: 0, guard: 1 },
};

/**
 * What the bot wants from spending a step of initiative on a pushed attack:
 * the extra chance of taking the position times what it is worth, plus the
 * extra defender losses. A step costs an action tomorrow (and maybe the first
 * move), so it only pushes for objectives. Exported so balance sims can tune it.
 */
export const PUSH = { threshold: 6, stepValue: 2 };

function withPush(state: GameState, action: Action): Action {
  if (action.type !== 'attack' || initiativeHeld(state, state.active) < 1) return action;
  const plain = estimate(state, action.unitIds, action.target);
  const pushed = estimate(state, action.unitIds, action.target, undefined, true);
  if (pushed.column === plain.column) return action;
  const stake =
    state.active === 'RU' ? Math.max(ruValue(state, action.target), ruRing(state).get(action.target) ?? 0) : uaValue(state, action.target) * 0.6;
  const gain = (pushed.pTake - plain.pTake) * stake + (pushed.defLoss - plain.defLoss) * PUSH.stepValue - (pushed.attLoss - plain.attLoss) * PUSH.stepValue;
  // Initiative is worth nothing after the last day: as the clock runs down, Russia spends it ever more freely.
  const threshold = state.active === 'RU' && stake >= 5 ? PUSH.threshold * (1 - urgency(state)) : PUSH.threshold;
  return gain > 0 && gain >= threshold ? { ...action, push: true } : action;
}

export function botAction(state: GameState): Action {
  const level = state.options.cpu === state.active ? (state.options.difficulty ?? 'normal') : 'normal';
  style = { ...DIFFICULTY_STYLE[level], seed: (state.rng ^ (state.history.length * 2654435761)) >>> 0 };
  try {
    if (state.decision) return { type: 'decide', option: botDecision(state) };
    // Digging in is a free order that moving later simply cancels, so every
    // unit that can starts digging; the rest of the turn is then played as usual.
    const dig = canDigIn(state, state.units.filter((u) => u.side === state.active).map((u) => u.id));
    if (dig.length) return { type: 'digIn', unitIds: dig };
    // The bot plans whole moves, so it never splits a stack on purpose: once part
    // of one has gone, the rest stays where it is.
    if (state.activation && !state.pending) return { type: 'finishStack' };
    return withSupplyCache(state, () => withPush(state, state.active === 'RU' ? botRussia(state) : botUkraine(state)));
  } finally {
    style = NORMAL;
  }
}
