// The rules engine: state in, action in, new state out. No UI code here.
import { REINFORCEMENTS, SETUP, TD_BADGE, TD_STATS, TERRITORIAL_DEFENCE, makeUnit, type Reinforcement, type UnitTemplate } from '../data/units';
import { GRAPH } from './graph';
import { decide, eventColumnShift, fireDawnEvents, noAirSupport } from './events';
import { nextRandom, rollD6 } from './rng';
import { SUPPORT_LABEL, aidSteps, ammunitionShort, antiTankWeapons, brigadeShortfall, clampSupport, duskGains, levelOf, supportActions, supportTomorrow, supportWeight, territorialsForm } from './support';
import {
  AIRDROP_RANGE,
  AIRFIELD_DROP_RANGE,
  CRT,
  CITY_HOLD_COLUMN,
  CRT_COLUMNS,
  DATES,
  EDGE_COST,
  CPU_ACTION_BONUS,
  HEAVY,
  INITIATIVE_DRIFT_DAYS,
  INITIATIVE_PUSH_COLUMNS,
  OPENING_STRIKE_ACTIONS,
  LAST_DAY,
  DEMOLITION_CHARGES,
  DEMOLITION_FIRST_DAY,
  DIG_IN_DAYS,
  DUG_IN_MOVE_PENALTY,
  ENCIRCLED_DEFENCE,
  LOGISTICS_DAILY,
  LOGISTICS_FAR_RANGE,
  LOGISTICS_FREE_RANGE,
  LOGISTICS_MAX,
  LOGISTICS_START,
  MAJOR_CITY_HOLD_COLUMN,
  REPAIR_COST,
  RU_AIR_RECON_RANGE,
  SIGHT_RANGE,
  RU_SUPPLY_RANGE,
  STACK_LIMIT,
  SUPPORT,
  WEATHER_INFO,
  WESTERN_AID_DAY,
  oddsColumn,
  weatherWeights,
  PURSUIT_HIT_ROLL,
} from './rules';
import type { Action, CombatReport, CombatStep, EdgeType, GameOptions, GameState, LogEntry, Side, Unit, Weather } from './types';

export const other = (s: Side): Side => (s === 'RU' ? 'UA' : 'RU');
export const sideName = (s: Side): string => (s === 'RU' ? 'Russia' : 'Ukraine');

const emptyStats = () => ({
  ruCitiesTaken: 0,
  uaCitiesTaken: 0,
  ruUnitsLost: 0,
  uaUnitsLost: 0,
  ruFailedAttacks: 0,
});

// ---------------------------------------------------------------------------
// Setup

/** Default: one human playing Russia against the computer's Ukraine, with fog of war. */
export const DEFAULT_OPTIONS: GameOptions = { fog: true, cpu: 'UA' };

export function newGame(seed = Date.now() % 2147483647, options: GameOptions = DEFAULT_OPTIONS): GameState {
  const control: Record<string, Side> = {};
  for (const n of GRAPH.nodes.values()) control[n.id] = n.owner;
  const units = SETUP.map((p, i) => makeUnit(`u${i + 1}`, p));
  const state: GameState = {
    seed,
    options: { ...options },
    rng: seed,
    day: 1,
    weather: 'clear', // 24 February: cold and clear, the invasion's best day
    initiative: 3,
    support: options.support === false ? undefined : SUPPORT.start,
    actionsLeft: { RU: 0, UA: 0 },
    passed: { RU: false, UA: false },
    active: 'RU',
    pending: null,
    units,
    control,
    log: [],
    logistics: LOGISTICS_START,
    logisticsDry: false,
    charges: DEMOLITION_CHARGES,
    blownBridges: [],
    history: [],
    lastCombat: null,
    stats: emptyStats(),
    tdSpawned: 0,
    tdWaiting: [],
    nextUnitNumber: units.length + 1,
    winner: null,
    winReason: null,
    events: [],
    decision: null,
    modifiers: [],
    eventRng: (seed ^ 0x5bd1e995) >>> 0,
  };
  log(state, `— Day 1, ${DATES[0]} — The invasion begins. ${WEATHER_INFO.clear.label}.`, { kind: 'day' });
  setDailyActions(state);
  fireDawnEvents(state);
  return state;
}

function log(state: GameState, text: string, extra: Omit<LogEntry, 'day' | 'text'> = {}) {
  state.log.push({ day: state.day, text, ...extra });
}

/** Log something one side did at a location; under fog the other side only reads it if it can see there. */
function sideLog(state: GameState, side: Side, node: string, text: string, kind: LogEntry['kind'] = 'event') {
  const seen = visibleNodes(state, other(side)).has(node);
  log(state, text, seen ? { kind } : { kind, hiddenFrom: other(side) });
}

/**
 * Time of day, in hours (6 = dawn, 18 = dusk), driven by the actions spent so far
 * today by both sides. Dawn is 06:00; the last action of the day brings dusk at 18:00.
 * Passing gives up the rest of a side's day, so time jumps forward by those actions.
 */
export function timeOfDay(state: GameState): number {
  const left = state.actionsLeft.RU + state.actionsLeft.UA;
  const dawn = state.actionsAtDawn ? state.actionsAtDawn.RU + state.actionsAtDawn.UA : left;
  if (dawn <= 0) return DAWN_HOUR;
  const spent = Math.min(dawn, Math.max(0, dawn - left));
  return DAWN_HOUR + ((DUSK_HOUR - DAWN_HOUR) * spent) / dawn;
}

export const DAWN_HOUR = 6;
export const DUSK_HOUR = 18;

/** The war diary as one side may read it. */
export function logFor(state: GameState, viewer: Side | null): LogEntry[] {
  return viewer
    ? state.log.filter((e) => e.hiddenFrom !== viewer && (!e.onlyFor || e.onlyFor === viewer))
    : state.log.filter((e) => !e.onlyFor);
}

function setDailyActions(state: GameState) {
  const base = WEATHER_INFO[state.weather].actions;
  state.actionsLeft = {
    // Day 1: the planned opening strike adds Russian actions before Ukraine can react.
    RU: base + Math.max(0, state.initiative) + (state.day === 1 ? OPENING_STRIKE_ACTIONS : 0),
    UA: Math.max(1, base + Math.max(0, -state.initiative) + supportActions(state)),
  };
  // Difficulty: the computer gets one action a day more (hard) or fewer (easy).
  const cpu = state.options.cpu;
  if (cpu) state.actionsLeft[cpu] = Math.max(1, state.actionsLeft[cpu] + CPU_ACTION_BONUS[state.options.difficulty ?? 'normal']);
  state.actionsAtDawn = { ...state.actionsLeft };
  state.passed = { RU: false, UA: false };
  state.seized = null;
  state.active = state.initiative >= 0 ? 'RU' : 'UA';
  log(
    state,
    `Actions today: Russia ${state.actionsLeft.RU}, Ukraine ${state.actionsLeft.UA}. ${sideName(state.active)} moves first.`,
  );
}

// ---------------------------------------------------------------------------
// Queries used by both the engine and the UI

export const unitsAt = (state: GameState, node: string, side?: Side): Unit[] =>
  state.units.filter((u) => u.node === node && (!side || u.side === side));

export const getUnit = (state: GameState, id: string): Unit => {
  const u = state.units.find((x) => x.id === id);
  if (!u) throw new Error(`Unknown unit ${id}`);
  return u;
};

const enemyAt = (state: GameState, node: string, side: Side) => unitsAt(state, node, other(side)).length > 0;

const adjacentToEnemy = (state: GameState, node: string, side: Side) =>
  GRAPH.neighbours(node).some((n) => enemyAt(state, n.id, side));

// --- Bridges --------------------------------------------------------------

export const edgeKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

export const isBlown = (state: GameState, a: string, b: string) => state.blownBridges.includes(edgeKey(a, b));

/** Roads out of a node that can be used for movement, supply and retreat (not over blown bridges). */
export function links(state: GameState, node: string) {
  const all = GRAPH.neighbours(node);
  if (state.blownBridges.length === 0) return all;
  return all.filter((n) => n.type !== 'crossing' || !isBlown(state, node, n.id));
}

/** Enemy zone of control: an enemy unit one intact road away. */
const inEnemyZoc = (state: GameState, node: string, side: Side) =>
  links(state, node).some((n) => enemyAt(state, n.id, side));

/** Bridges this Ukrainian unit can blow from where it stands. */
export function demolishTargets(state: GameState, unitId: string): string[] {
  const u = getUnit(state, unitId);
  if (u.side !== 'UA' || u.acted || state.control[u.node] !== 'UA') return [];
  if (state.charges <= 0 || state.day < DEMOLITION_FIRST_DAY) return [];
  return GRAPH.neighbours(u.node)
    .filter((n) => n.type === 'crossing' && !isBlown(state, u.node, n.id))
    .map((n) => n.id);
}

/** Blown bridges this Russian unit's engineers can span with a pontoon bridge. */
export function repairTargets(state: GameState, unitId: string): string[] {
  const u = getUnit(state, unitId);
  if (u.side !== 'RU' || u.acted || state.logistics < REPAIR_COST) return [];
  return GRAPH.neighbours(u.node)
    .filter((n) => n.type === 'crossing' && isBlown(state, u.node, n.id) && !enemyAt(state, n.id, 'RU'))
    .map((n) => n.id);
}

// --- Fog of war ----------------------------------------------------------

/**
 * Locations where a side can identify enemy units: everywhere it holds, its own
 * units' locations and their neighbours (two roads out for Russian air
 * reconnaissance in clear weather). Elsewhere it only knows that an enemy stack
 * is there.
 */
export function visibleNodes(state: GameState, viewer: Side): Set<string> {
  // No fog, and on day 1 Russia knows where everything is (it planned the invasion).
  if (!state.options.fog || (viewer === 'RU' && state.day === 1)) return new Set(GRAPH.nodes.keys());
  const range = viewer === 'RU' && state.weather === 'clear' ? RU_AIR_RECON_RANGE : SIGHT_RANGE;
  // Your own territory is never fogged: the locals report what moves through it.
  const seen = new Set<string>([...GRAPH.nodes.keys()].filter((id) => state.control[id] === viewer));
  // Sight spreads from units separately, so held land doesn't block the view beyond it.
  const reached = new Set<string>();
  let frontier: string[] = [];
  for (const u of state.units) {
    if (u.side !== viewer || reached.has(u.node)) continue;
    reached.add(u.node);
    frontier.push(u.node);
  }
  for (let step = 0; step < range; step++) {
    const next: string[] = [];
    for (const id of frontier) {
      for (const n of GRAPH.neighbours(id)) {
        if (!reached.has(n.id)) {
          reached.add(n.id);
          next.push(n.id);
        }
      }
    }
    frontier = next;
  }
  for (const id of reached) seen.add(id);
  return seen;
}

/** Ids of the enemy units a side can currently see. */
export function visibleEnemyIds(state: GameState, viewer: Side): Set<string> {
  const seen = visibleNodes(state, viewer);
  return new Set(state.units.filter((u) => u.side !== viewer && seen.has(u.node)).map((u) => u.id));
}

// --- Logistics -----------------------------------------------------------

/** Roads from each location to the nearest Russian depot, ignoring who holds what. */
const DEPOT_DISTANCE: Map<string, number> = (() => {
  const dist = new Map<string, number>();
  const queue: string[] = [];
  for (const n of GRAPH.nodes.values()) {
    if (n.tags.includes('supply_ru')) {
      dist.set(n.id, 0);
      queue.push(n.id);
    }
  }
  while (queue.length) {
    const cur = queue.shift()!;
    for (const nb of GRAPH.neighbours(cur)) {
      if (dist.has(nb.id)) continue;
      dist.set(nb.id, dist.get(cur)! + 1);
      queue.push(nb.id);
    }
  }
  return dist;
})();

export const depotDistance = (node: string) => DEPOT_DISTANCE.get(node) ?? 99;

/** Logistics points an attack on this location costs (Russia only). */
export function logisticsCost(side: Side, target: string): number {
  if (side !== 'RU') return 0;
  const d = depotDistance(target);
  return d <= LOGISTICS_FREE_RANGE ? 0 : d <= LOGISTICS_FAR_RANGE ? 1 : 2;
}

/** Can a side's supply line pass through this node, enemy units aside? Enemy-held cities block supply. */
function supplyPassableIgnoringUnits(state: GameState, node: string, side: Side): boolean {
  if (side === 'UA' && GRAPH.has(node, 'foreign')) return false;
  if (state.control[node] !== side && GRAPH.isCity(node)) return false;
  return true;
}

let supplyCache: { state: GameState; sets: Map<string, Set<string>> } | null = null;

/**
 * Runs `fn` with supply lines worked out once per side for this state, instead
 * of once per question. Only for code that reads the state without changing it
 * (the bot asks "is this encircled?" hundreds of times per decision). The sets
 * handed out are shared, so callers must not change them.
 */
export function withSupplyCache<T>(state: GameState, fn: () => T): T {
  const outer = supplyCache;
  supplyCache = { state, sets: new Map() };
  try {
    return fn();
  } finally {
    supplyCache = outer;
  }
}

/**
 * All nodes in supply for a side (BFS from its sources: Russian depots, the
 * Ukrainian western rear). A Ukrainian-held major city also feeds its own
 * garrison, but only the city itself: a pocket cut off from the west is out of
 * supply even if Kharkiv or Dnipro sits inside it. `homeOnly` leaves the city
 * garrisons out (used for encirclement and sieges).
 */
export function suppliedNodes(state: GameState, side: Side, homeOnly = false): Set<string> {
  const key = `${side}${homeOnly ? 'h' : ''}`;
  if (supplyCache?.state === state) {
    const hit = supplyCache.sets.get(key);
    if (hit) return hit;
  }
  // Where the enemy stands, gathered once: the search below asks about every
  // location it reaches, and the bot runs it many times per decision.
  const enemy = other(side);
  const occupied = new Set<string>();
  for (const u of state.units) if (u.side === enemy) occupied.add(u.node);
  const passable = (node: string) => !occupied.has(node) && supplyPassableIgnoringUnits(state, node, side);
  const dist = new Map<string, number>();
  const queue: string[] = [];
  for (const n of GRAPH.nodes.values()) {
    const isSource = side === 'RU' ? n.tags.includes('supply_ru') : n.tags.includes('supply_ua');
    if (isSource && passable(n.id)) {
      dist.set(n.id, 0);
      queue.push(n.id);
    }
  }
  const range = side === 'RU' ? RU_SUPPLY_RANGE : Infinity;
  while (queue.length) {
    const cur = queue.shift()!;
    const d = dist.get(cur)!;
    if (d >= range) continue;
    for (const nb of links(state, cur)) {
      if (dist.has(nb.id) || !passable(nb.id)) continue;
      dist.set(nb.id, d + 1);
      queue.push(nb.id);
    }
  }
  const supplied = new Set(dist.keys());
  if (side === 'UA' && !homeOnly) {
    for (const n of GRAPH.nodes.values()) {
      if (n.tags.includes('major_city') && state.control[n.id] === 'UA' && passable(n.id)) supplied.add(n.id);
    }
  }
  if (supplyCache?.state === state) supplyCache.sets.set(key, supplied);
  return supplied;
}

export function inSupply(state: GameState, unit: Unit): boolean {
  return suppliedNodes(state, unit.side).has(unit.node);
}

/** One road travelled on a move, with what it cost and why. */
export interface MoveLeg {
  from: string;
  to: string;
  type: EdgeType;
  /** Movement points this road took. */
  cost: number;
  /** Plain-words reasons the cost differs from the road's usual price. */
  notes: string[];
}

/** How the selected units would get to one location. */
export interface MovePlan {
  path: string[];
  legs: MoveLeg[];
  /** Movement points spent, out of `mp`. */
  cost: number;
  mp: number;
  /** Set when dug-in units lose MP climbing out of their trenches. */
  dugInPenalty?: number;
  /** Why the units must stop here (enemy zone of control, enemy city), if they must. */
  stop: string | null;
}

const EDGE_LABEL: Record<EdgeType, string> = { highway: 'Highway', road: 'Road', minor: 'Minor road', crossing: 'River crossing' };
export const edgeLabel = (type: EdgeType) => EDGE_LABEL[type];

/** Cost of a road this action, with reasons, or null if the units can't use it. */
function edgeCost(state: GameState, type: EdgeType, heavy: boolean): { cost: number; notes: string[] } | null {
  let cost: number = EDGE_COST[type];
  const notes: string[] = [];
  if (state.weather === 'rain') {
    if (type === 'minor' && heavy) return null;
    if (type === 'road' || type === 'crossing') {
      cost += 1;
      notes.push('+1 rain');
    }
  }
  if (state.weather === 'mud' && heavy && type !== 'highway') return null;
  return { cost, notes };
}

/**
 * Why movement must end on entering this node, or null if it can carry on.
 * `enemyNodes` (where the enemy stands) can be passed in by callers that ask
 * about many nodes, so the units aren't scanned again for each one.
 */
function moveStop(state: GameState, node: string, side: Side, enemyNodes?: Set<string>): string | null {
  if (state.control[node] !== side && GRAPH.isCity(node)) return 'Enemy-held city: the move ends here';
  const zoc = enemyNodes ? links(state, node).some((n) => enemyNodes.has(n.id)) : inEnemyZoc(state, node, side);
  if (zoc) return 'Next to the enemy: the move ends here';
  return null;
}

/**
 * Every location the given units (all on the same node) can move to this
 * action, with the cheapest route and what each road costs. Movement uses the
 * slowest unit's MP. Fog of war hides what enemy units are, not where they
 * are, so it does not change this.
 */
export function movePlans(state: GameState, unitIds: string[]): Map<string, MovePlan> {
  const result = new Map<string, MovePlan>();
  if (unitIds.length === 0) return result;
  const units = unitIds.map((id) => getUnit(state, id));
  const side = units[0].side;
  const start = units[0].node;
  // Dug-in units lose MP getting out of their trenches.
  const mp = Math.min(...units.map((u) => u.mp - (u.dugIn ? DUG_IN_MOVE_PENALTY : 0)));
  const dugInPenalty = units.some((u) => u.dugIn) && mp < Math.min(...units.map((u) => u.mp)) ? DUG_IN_MOVE_PENALTY : undefined;
  const heavy = units.some((u) => HEAVY.includes(u.type));
  // Who stands where, gathered once instead of scanning every unit at each step.
  const enemyNodes = new Set<string>();
  const ownCount = new Map<string, number>();
  for (const u of state.units) {
    if (u.side !== side) enemyNodes.add(u.node);
    else ownCount.set(u.node, (ownCount.get(u.node) ?? 0) + 1);
  }
  const best = new Map<string, { cost: number; path: string[]; legs: MoveLeg[] }>([[start, { cost: 0, path: [start], legs: [] }]]);
  const open = [start];
  while (open.length) {
    open.sort((a, b) => best.get(a)!.cost - best.get(b)!.cost);
    const cur = open.shift()!;
    const { cost, path, legs } = best.get(cur)!;
    // Movement stops on entering an enemy zone of control or an enemy-held city.
    if (cur !== start && moveStop(state, cur, side, enemyNodes)) continue;
    for (const nb of GRAPH.neighbours(cur)) {
      let edge = edgeCost(state, nb.type, heavy);
      // A blown bridge: foot units can still get across by boat, but it takes their whole move.
      if (nb.type === 'crossing' && isBlown(state, cur, nb.id)) {
        edge = heavy || cur !== start ? null : { cost: mp, notes: ['bridge blown: boats take the whole move'] };
      }
      if (edge === null) continue;
      const c = cost + edge.cost;
      if (c > mp) continue;
      if (enemyNodes.has(nb.id)) continue;
      if (side === 'UA' && GRAPH.has(nb.id, 'foreign')) continue;
      const prev = best.get(nb.id);
      if (prev && prev.cost <= c) continue;
      const leg: MoveLeg = { from: cur, to: nb.id, type: nb.type, cost: edge.cost, notes: edge.notes };
      best.set(nb.id, { cost: c, path: [...path, nb.id], legs: [...legs, leg] });
      open.push(nb.id);
    }
  }
  for (const [id, plan] of best) {
    if (id === start) continue;
    const room = STACK_LIMIT - (ownCount.get(id) ?? 0);
    if (room >= units.length) result.set(id, { ...plan, mp, dugInPenalty, stop: moveStop(state, id, side, enemyNodes) });
  }
  return result;
}

/** Nodes the given units can move to this action, with the path to each. */
export function reachableNodes(state: GameState, unitIds: string[]): Map<string, string[]> {
  return new Map([...movePlans(state, unitIds)].map(([id, plan]) => [id, plan.path]));
}

/**
 * Enemy-occupied nodes adjacent to the given units' node. Russia, Belarus and
 * Crimea are closed to Ukraine, for attacks as for moves: a win would carry its
 * units across the border.
 */
export function attackTargets(state: GameState, unitIds: string[]): string[] {
  if (unitIds.length === 0) return [];
  const u = getUnit(state, unitIds[0]);
  return GRAPH.neighbours(u.node)
    .map((n) => n.id)
    .filter((id) => enemyAt(state, id, u.side) && !(u.side === 'UA' && GRAPH.has(id, 'foreign')));
}

export function airdropTargets(state: GameState, unitId: string): string[] {
  const u = getUnit(state, unitId);
  if (u.type !== 'airborne' || u.airdropUsed || u.acted) return [];
  if (state.weather !== 'clear' && state.weather !== 'overcast') return [];
  const dist = new Map<string, number>([[u.node, 0]]);
  const queue = [u.node];
  while (queue.length) {
    const cur = queue.shift()!;
    const d = dist.get(cur)!;
    if (d >= AIRFIELD_DROP_RANGE) continue;
    for (const nb of GRAPH.neighbours(cur)) {
      if (!dist.has(nb.id)) {
        dist.set(nb.id, d + 1);
        queue.push(nb.id);
      }
    }
  }
  return [...dist.keys()].filter(
    (id) =>
      id !== u.node &&
      // Further away only onto an airfield, where the transports can land.
      (dist.get(id)! <= AIRDROP_RANGE || GRAPH.has(id, 'airfield')) &&
      !GRAPH.has(id, 'foreign') &&
      !enemyAt(state, id, u.side) &&
      !GRAPH.isCity(id) &&
      unitsAt(state, id, u.side).length < STACK_LIMIT,
  );
}

const strength = (base: number, u: Unit) => (base * u.steps) / u.maxSteps;

export interface CombatPreview {
  attack: number;
  defence: number;
  ratio: number;
  column: number;
  columnLabel: string;
  modifiers: string[];
  /** Russian Logistics points this attack costs. */
  logisticsCost: number;
}

export function previewCombat(state: GameState, unitIds: string[], target: string, push = false): CombatPreview {
  const attackers = unitIds.map((id) => getUnit(state, id));
  const side = attackers[0].side;
  const from = attackers[0].node;
  const defenders = unitsAt(state, target, other(side));
  const modifiers: string[] = [];

  let attack = 0;
  for (const a of attackers) attack += strength(a.attack, a) * (a.tired ? 0.5 : 1);
  if (attackers.some((a) => a.tired)) modifiers.push('Tired attackers: half attack');

  let defence = defenders.reduce((s, d) => s + strength(d.defence, d), 0);
  // Encircled defenders run short of ammunition and food. A major city feeds
  // its own garrison, but cut off from the western rear it is under siege.
  if (defenders.length && isEncircled(state, target, other(side))) {
    defence *= ENCIRCLED_DEFENCE;
    modifiers.push('Encircled defenders: half defence');
  }
  if (GRAPH.has(target, 'major_city')) {
    defence *= 2;
    modifiers.push('Major city: defence ×2');
  } else if (GRAPH.has(target, 'city')) {
    defence *= 1.5;
    modifiers.push('City: defence ×1.5');
  }
  const edge = GRAPH.edgeType(from, target);
  if (edge === 'crossing') {
    defence *= 1.5;
    modifiers.push('River crossing: defence ×1.5');
  }

  const ratio = defence > 0 ? attack / defence : 99;
  let column = oddsColumn(ratio);
  if (side === 'RU' && state.weather === 'clear') {
    if (noAirSupport(state)) modifiers.push('Air defence ambush: no air support');
    else {
      column++;
      modifiers.push('Air support: +1 column');
    }
  }
  const shift = eventColumnShift(state, side, from, target);
  column += shift.columns;
  modifiers.push(...shift.labels);
  if (defenders.some((d) => d.dugIn)) {
    column--;
    modifiers.push('Defenders dug in: −1 column');
  }
  if (
    side === 'RU' &&
    antiTankWeapons(state) &&
    attackers.some((a) => a.type === 'armour')
  ) {
    column--;
    modifiers.push('Western anti-tank weapons: −1 column');
  }
  if (side === 'RU' && ammunitionShort(state)) {
    column += SUPPORT.shortageColumns;
    modifiers.push(`Ukraine short of ammunition: +${SUPPORT.shortageColumns} column`);
  }
  if (state.weather === 'mud' && edge !== 'highway') {
    column--;
    modifiers.push('Mud off the highway: −1 column');
  }
  if (push) {
    column += INITIATIVE_PUSH_COLUMNS;
    modifiers.push(`Initiative spent to push: +${INITIATIVE_PUSH_COLUMNS} column`);
  }
  column = Math.max(0, Math.min(CRT_COLUMNS.length - 1, column));
  return {
    attack: round1(attack),
    defence: round1(defence),
    ratio,
    column,
    columnLabel: CRT_COLUMNS[column],
    modifiers,
    logisticsCost: logisticsCost(side, target),
  };
}

/** Is this location cut off from the side's home supply (Russian depots, the Ukrainian western rear)? */
export const isEncircled = (state: GameState, node: string, side: Side) => !suppliedNodes(state, side, true).has(node);

/**
 * Defenders in a city ignore retreat results below this column. Encircled
 * defenders get no such protection: they are already short of everything.
 */
export function holdColumn(state: GameState, target: string, defender: Side): number {
  if (isEncircled(state, target, defender)) return 0;
  return GRAPH.has(target, 'major_city') ? MAJOR_CITY_HOLD_COLUMN : GRAPH.isCity(target) ? CITY_HOLD_COLUMN : 0;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * Which of these units can be ordered to dig in now. Digging in is an order,
 * not an action: it costs no action and the units may still act today, but
 * moving or attacking cancels it. Encircled units cannot dig in.
 */
export function canDigIn(state: GameState, unitIds: string[]): string[] {
  if (state.winner || state.pending) return [];
  const home = suppliedNodes(state, state.active, true);
  return unitIds.filter((id) => {
    const u = state.units.find((x) => x.id === id);
    return !!u && u.side === state.active && !u.dugIn && u.digInDay === undefined && home.has(u.node);
  });
}

/**
 * Where these units (all on one location next to the enemy) can retreat: one
 * road back to a location their side holds, free of enemy units. Weather and
 * road type do not stop a retreat, but a blown bridge does.
 */
export function retreatTargets(state: GameState, unitIds: string[]): string[] {
  if (canActivate(state, unitIds) || busy(state)) return [];
  const units = unitIds.map((id) => getUnit(state, id));
  const side = units[0].side;
  const node = units[0].node;
  if (!adjacentToEnemy(state, node, side)) return [];
  return links(state, node)
    .map((n) => n.id)
    .filter(
      (id) =>
        state.control[id] === side &&
        !enemyAt(state, id, side) &&
        !(side === 'UA' && GRAPH.has(id, 'foreign')) &&
        STACK_LIMIT - unitsAt(state, id, side).length >= units.length,
    );
}

/** Can these units, chosen by the player, start a new action? */
export function canActivate(state: GameState, unitIds: string[]): string | null {
  if (state.winner) return 'The game is over.';
  if (unitIds.length === 0) return 'Select at least one unit.';
  const units = unitIds.map((id) => getUnit(state, id));
  if (units.some((u) => u.side !== state.active)) return `It is ${sideName(state.active)}'s action.`;
  if (new Set(units.map((u) => u.node)).size > 1) return 'Units must start on the same location.';
  if (units.some((u) => u.acted)) return 'A unit can act only once per day.';
  const act = state.activation;
  if (act) {
    if (unitIds.every((id) => act.unitIds.includes(id))) return null;
    return `Finish with the stack at ${GRAPH.node(act.node).name} first (move the rest of it, or press Done).`;
  }
  if (state.actionsLeft[state.active] <= 0) return 'No actions left today.';
  return null;
}

/** Do these units belong to the stack already activated, so acting costs no new action? */
export function inActivation(state: GameState, unitIds: string[]): boolean {
  const act = state.activation;
  return !!act && unitIds.length > 0 && unitIds.every((id) => act.unitIds.includes(id));
}

/** Errors for actions that cannot be taken while a move-then-attack or a split stack is open. */
function busy(state: GameState): string | null {
  if (state.pending) return 'Finish the current action first.';
  if (state.activation) return `Finish with the stack at ${GRAPH.node(state.activation.node).name} first.`;
  return null;
}

/**
 * Units of a stack that just acted: start or narrow the activation so the rest of
 * the stack may still act in this same action, or close it once none are left.
 */
function updateActivation(state: GameState, origin: string, actedIds: string[]) {
  const prev = state.activation;
  const pool = prev ? prev.unitIds : unitsAt(state, origin, state.active).map((u) => u.id);
  const rest = pool.filter((id) => !actedIds.includes(id) && state.units.some((u) => u.id === id && u.node === origin && !u.acted));
  state.activation = rest.length ? { node: origin, unitIds: rest } : null;
}

// ---------------------------------------------------------------------------
// Actions

/** Steps of initiative `side` holds (0 if the track is even or on the enemy's side). */
export const initiativeHeld = (state: GameState, side: Side) => Math.max(0, side === 'RU' ? state.initiative : -state.initiative);

/** Why `side` cannot spend initiative now, or null if it can. */
export function cannotSpendInitiative(state: GameState, side: Side): string | null {
  if (initiativeHeld(state, side) < 1) return 'You do not hold the initiative.';
  return null;
}

function spendInitiative(state: GameState, side: Side, what: string) {
  assertOk(cannotSpendInitiative(state, side));
  state.initiative = clampInit(state.initiative + (side === 'RU' ? -1 : 1));
  log(state, `${sideName(side)} spends initiative: ${what} (now ${fmtInit(state.initiative)}).`, { kind: 'event' });
}

export function applyAction(prev: GameState, action: Action): GameState {
  // The log and history only ever grow and their entries never change, so
  // share the entries instead of deep-copying them on every action.
  const state = structuredClone({ ...prev, log: [], history: [] }) as GameState;
  state.log = prev.log.slice();
  state.history = [...prev.history, action];
  state.lastCombat = null;
  const side = state.active;

  if (state.decision && action.type !== 'decide') throw new Error('Answer the event first.');
  switch (action.type) {
    case 'decide': {
      decide(state, action.option);
      // A decision is not an action: the turn order carries on as it was.
      return state;
    }
    case 'move': {
      assertOk(state.pending ? 'Finish the current action first.' : canActivate(state, action.unitIds));
      const paths = reachableNodes(state, action.unitIds);
      const path = paths.get(action.to);
      if (!path) throw new Error('That destination is out of reach.');
      const dest = action.to;
      const leftFrom = getUnit(state, action.unitIds[0]).node;
      const free = inActivation(state, action.unitIds);
      for (const id of action.unitIds) {
        const u = getUnit(state, id);
        u.node = dest;
        u.acted = true;
        u.movedToday = true;
        u.dugIn = false;
        delete u.digInDay;
      }
      for (const n of path.slice(1)) takeControl(state, n, side);
      if (!free) state.actionsLeft[side]--;
      updateActivation(state, leftFrom, action.unitIds);
      const units = action.unitIds.map((id) => getUnit(state, id));
      const names = units.map((u) => u.short).join(', ');
      sideLog(state, side, dest, `${sideName(side)}: ${names} → ${GRAPH.node(dest).name}.`, 'move');
      const survivors = pursue(state, units, leftFrom);
      if (survivors.length) offerFollowUpAttack(state, survivors.map((u) => u.id), dest);
      break;
    }
    case 'airdrop': {
      assertOk(busy(state) ?? canActivate(state, [action.unitId]));
      if (!airdropTargets(state, action.unitId).includes(action.to)) throw new Error('Invalid air assault target.');
      const u = getUnit(state, action.unitId);
      u.acted = true;
      u.movedToday = true;
      u.airdropUsed = true;
      u.dugIn = false;
      delete u.digInDay;
      state.actionsLeft[side]--;
      u.node = action.to;
      takeControl(state, action.to, side);
      sideLog(state, side, action.to, `${sideName(side)}: air assault! ${u.short} lands at ${GRAPH.node(action.to).name}.`, 'move');
      offerFollowUpAttack(state, [u.id], action.to);
      break;
    }
    case 'attack': {
      const pending = state.pending;
      if (pending) {
        if (action.unitIds.length === 0) throw new Error('Select at least one unit.');
        if (!action.unitIds.every((id) => pending.unitIds.includes(id))) {
          throw new Error('Only the units on this location can attack in this action.');
        }
      } else {
        assertOk(canActivate(state, action.unitIds));
      }
      const freeAttack = !pending && inActivation(state, action.unitIds);
      const attackFrom = getUnit(state, action.unitIds[0]).node;
      if (!attackTargets(state, action.unitIds).includes(action.target)) throw new Error('Not an adjacent enemy.');
      const supplied = suppliedNodes(state, side);
      if (action.unitIds.some((id) => !supplied.has(getUnit(state, id).node))) {
        throw new Error('Out-of-supply units cannot attack.');
      }
      const cost = logisticsCost(side, action.target);
      if (cost > state.logistics) {
        throw new Error(`Not enough Logistics: this attack needs ${cost}, the pool has ${state.logistics}.`);
      }
      if (cost > 0) {
        state.logistics -= cost;
        if (state.logistics === 0 && !state.logisticsDry) {
          state.logisticsDry = true;
          log(state, 'The Russian Logistics pool has run dry.', { kind: 'event' });
        }
      }
      if (action.push) spendInitiative(state, side, `pushes the attack on ${GRAPH.node(action.target).name}`);
      if (!pending && !freeAttack) state.actionsLeft[side]--;
      state.pending = null;
      resolveCombat(state, action.unitIds, action.target, !!action.push);
      if (!pending) updateActivation(state, attackFrom, action.unitIds);
      else if (state.activation) updateActivation(state, state.activation.node, []);
      break;
    }
    case 'demolish': {
      assertOk(busy(state) ?? canActivate(state, [action.unitId]));
      if (!demolishTargets(state, action.unitId).includes(action.to)) throw new Error('No bridge to blow there.');
      const u = getUnit(state, action.unitId);
      u.acted = true;
      state.blownBridges.push(edgeKey(u.node, action.to));
      state.charges--;
      state.actionsLeft[side]--;
      log(state, `Ukraine: ${u.short} blows the bridge between ${GRAPH.node(u.node).name} and ${GRAPH.node(action.to).name}.`, { kind: 'event' });
      break;
    }
    case 'repair': {
      assertOk(busy(state) ?? canActivate(state, [action.unitId]));
      if (!repairTargets(state, action.unitId).includes(action.to)) throw new Error('No blown bridge to span there.');
      const u = getUnit(state, action.unitId);
      u.acted = true;
      state.blownBridges = state.blownBridges.filter((k) => k !== edgeKey(u.node, action.to));
      state.logistics -= REPAIR_COST;
      state.actionsLeft[side]--;
      log(state, `Russia: engineers with ${u.short} throw a pontoon bridge across to ${GRAPH.node(action.to).name}.`, { kind: 'event' });
      break;
    }
    case 'digIn': {
      if (state.pending) throw new Error('Finish the current action first.');
      const ids = canDigIn(state, action.unitIds);
      if (ids.length === 0) throw new Error('None of these units can dig in.');
      for (const id of ids) getUnit(state, id).digInDay = state.day;
      const units = ids.map((id) => getUnit(state, id));
      const where = [...new Set(units.map((u) => GRAPH.node(u.node).name))].join(', ');
      sideLog(state, side, units[0].node, `${sideName(side)}: ${units.map((u) => u.short).join(', ')} start digging in at ${where}.`, 'move');
      // An order, not an action: the same side keeps the turn.
      return state;
    }
    case 'retreat': {
      if (!retreatTargets(state, action.unitIds).includes(action.to)) throw new Error('Those units cannot retreat there.');
      const units = action.unitIds.map((id) => getUnit(state, id));
      const from = units[0].node;
      for (const u of units) {
        u.node = action.to;
        u.acted = true;
        u.movedToday = true;
        u.dugIn = false;
        delete u.digInDay;
      }
      state.actionsLeft[side]--;
      sideLog(state, side, from, `${sideName(side)}: ${units.map((u) => u.short).join(', ')} pull back from ${GRAPH.node(from).name} to ${GRAPH.node(action.to).name}.`, 'move');
      pursue(state, units, from);
      break;
    }
    case 'seize': {
      if (state.pending || state.activation) throw new Error('Finish the current action first.');
      if (state.seized === side) throw new Error('You have already seized the moment.');
      if (state.actionsLeft[side] < 2) throw new Error('Seizing the moment needs two actions left.');
      spendInitiative(state, side, 'seizes the moment and will act twice in a row');
      state.seized = side;
      // An order, not an action: the same side keeps the turn.
      return state;
    }
    case 'endActivation': {
      if (!state.pending) throw new Error('No action in progress.');
      state.pending = null;
      break;
    }
    case 'finishStack': {
      if (state.pending) throw new Error('Finish the current action first.');
      if (!state.activation) throw new Error('No stack is moving.');
      state.activation = null;
      break;
    }
    case 'pass': {
      if (state.winner) throw new Error('The game is over.');
      state.pending = null;
      state.activation = null;
      state.passed[side] = true;
      state.actionsLeft[side] = 0;
      log(state, `${sideName(side)} passes for the rest of the day.`);
      break;
    }
  }

  if (state.winner) state.activation = null;
  if (!state.pending && !state.activation && !state.winner) advanceTurn(state);
  return state;
}

function assertOk(err: string | null) {
  if (err) throw new Error(err);
}

/**
 * Units that just moved next to the enemy may attack as part of the same
 * action, and so may the units already standing there that have not acted
 * today: the whole stack can join the attack.
 */
function offerFollowUpAttack(state: GameState, unitIds: string[], node: string) {
  const supplied = suppliedNodes(state, state.active);
  if (attackTargets(state, unitIds).length > 0 && supplied.has(node)) {
    const joiners = unitsAt(state, node, state.active)
      .filter((u) => !u.acted && !unitIds.includes(u.id))
      .map((u) => u.id);
    state.pending = { unitIds: [...unitIds, ...joiners], node };
  }
}

function takeControl(state: GameState, node: string, side: Side) {
  if (state.control[node] === side) return;
  state.control[node] = side;
  if (GRAPH.isCity(node) || GRAPH.has(node, 'port') || GRAPH.has(node, 'donbas')) {
    log(state, `${GRAPH.node(node).name} falls to ${sideName(side)}.`);
    if (side === 'RU') state.stats.ruCitiesTaken++;
    else state.stats.uaCitiesTaken++;
  }
  const weight = supportWeight(node);
  if (weight && state.support !== undefined) {
    if (side === 'RU') state.stats.supportCityLost = true;
    const today = (state.stats.support ??= { dawn: state.support, change: 0 });
    today.change += side === 'RU' ? -weight : weight;
    // However many cities go in a day, support falls only so far.
    const to = today.dawn + Math.max(-SUPPORT.dailyFall, today.change);
    changeSupport(state, to - state.support, `${GRAPH.node(node).name} ${side === 'RU' ? 'is lost' : 'is back in Ukrainian hands'}`);
  }
}

/** Move Western support and tell both sides why, naming the level when it changes. */
function changeSupport(state: GameState, by: number, why: string) {
  if (state.support === undefined) return;
  const before = state.support;
  state.support = clampSupport(before + by);
  if (state.support === before) return;
  const level = levelOf(state.support);
  const turned = level === levelOf(before) ? '' : ` It is now ${SUPPORT_LABEL[level].toLowerCase()}.`;
  log(state, `${why}: Western support ${by > 0 ? 'rises' : 'falls'} to ${state.support}.${turned}`, { kind: 'event' });
}

function rand(state: GameState): number {
  const r = nextRandom(state.rng);
  state.rng = r.state;
  return r.value;
}

function d6(state: GameState): number {
  const r = rollD6(state.rng);
  state.rng = r.state;
  return r.value;
}

/**
 * Remove steps, spread over the stack, biggest unit first. Returns units destroyed.
 * Pass `record` for losses in battle, which both sides see. Without it (supply,
 * events) the diary names a destroyed unit only to a side that can see it.
 */
export function inflictLosses(state: GameState, units: Unit[], steps: number, record?: CombatStep[]): number {
  let destroyed = 0;
  for (let i = 0; i < steps; i++) {
    const alive = units.filter((u) => u.steps > 0);
    if (alive.length === 0) break;
    alive.sort((a, b) => b.steps - a.steps);
    const u = alive[0];
    u.steps--;
    record?.push({
      kind: 'loss',
      side: u.side,
      unitId: u.id,
      name: u.name,
      stepsLeft: u.steps,
      maxSteps: u.maxSteps,
      destroyed: u.steps <= 0,
    });
  }
  for (const u of units) {
    if (u.steps <= 0 && state.units.includes(u)) {
      destroyed++;
      const text = `${u.name} is destroyed.`;
      if (record) log(state, text);
      else sideLog(state, u.side, u.node, text);
      if (u.side === 'RU') state.stats.ruUnitsLost++;
      else state.stats.uaUnitsLost++;
    }
  }
  state.units = state.units.filter((u) => u.steps > 0);
  return destroyed;
}

function retreatNode(state: GameState, unit: Unit, attackerNode: string): string | null {
  const options = links(state, unit.node)
    .map((n) => n.id)
    .filter(
      (id) =>
        id !== attackerNode &&
        !enemyAt(state, id, unit.side) &&
        !(unit.side === 'UA' && GRAPH.has(id, 'foreign')) &&
        unitsAt(state, id, unit.side).length < STACK_LIMIT,
    );
  options.sort((a, b) => {
    const score = (id: string) =>
      (state.control[id] === unit.side ? 0 : 10) + (adjacentToEnemy(state, id, unit.side) ? 5 : 0) + unitsAt(state, id).length;
    return score(a) - score(b);
  });
  return options[0] ?? null;
}

/** Enemy-held locations one intact road from this one: each rolls a free-hit die on units that leave it. */
export function pursuersOf(state: GameState, node: string, side: Side): string[] {
  return links(state, node)
    .map((n) => n.id)
    .filter((id) => enemyAt(state, id, side));
}

/** Expected steps lost by a stack of this side leaving this location (by move or retreat). */
export const expectedPursuitLoss = (state: GameState, node: string, side: Side) =>
  (pursuersOf(state, node, side).length * (7 - PURSUIT_HIT_ROLL)) / 6;

/**
 * Units leaving a location next to the enemy (by retreat or by moving off) draw
 * a free hit: every enemy-held location one intact road away rolls a die, and
 * each roll of PURSUIT_HIT_ROLL or more costs the departing stack a step.
 * Call after the units have moved. Returns the units that survive.
 */
function pursue(state: GameState, units: Unit[], from: string): Unit[] {
  const side = units[0].side;
  const enemy = other(side);
  const pursuers = pursuersOf(state, from, side);
  if (pursuers.length === 0) return units;
  const where = GRAPH.node(from).name;
  const snapshot = {
    attackers: structuredClone(units),
    defenders: structuredClone(pursuers.flatMap((id) => unitsAt(state, id, enemy))),
  };
  const steps: CombatStep[] = [];
  const rolls = pursuers.map((id) => {
    const value = d6(state);
    const hit = value >= PURSUIT_HIT_ROLL;
    steps.push({
      kind: 'roll',
      side: enemy,
      label: `Free hit from ${GRAPH.node(id).name}`,
      value,
      hit,
      detail: `${PURSUIT_HIT_ROLL}+ hits`,
    });
    return value;
  });
  const hits = rolls.filter((r) => r >= PURSUIT_HIT_ROLL).length;
  const names = units.map((u) => u.short).join(', ');
  log(
    state,
    `${sideName(enemy)} fires on ${names} pulling out of ${where}: rolled ${rolls.join(', ')} ` +
      `(${PURSUIT_HIT_ROLL}+ hits), ${hits ? `${hits} step${hits > 1 ? 's' : ''} lost` : 'no hits'}.`,
    { kind: 'combat' },
  );
  inflictLosses(state, units, hits, steps);
  const lost = stepsLost(steps, side);
  const survivors = units.filter((u) => state.units.includes(u));
  steps.push({
    kind: 'note',
    text: survivors.length
      ? hits
        ? `${sideName(side)} gets out of ${where} at a cost.`
        : `${sideName(side)} gets out of ${where} cleanly.`
      : `${sideName(side)}'s units are destroyed pulling out of ${where}.`,
  });
  // As the battle screen reads it: the retreating side is the "attacker" column, the enemy that fires is the "defender".
  state.lastCombat = {
    kind: 'retreat',
    attackerSide: side,
    target: from,
    from,
    attack: round1(units.reduce((s, u) => s + strength(u.attack, u), 0)),
    defence: round1(pursuers.reduce((s, id) => s + strengthAt(state, id, enemy), 0)),
    column: `${PURSUIT_HIT_ROLL}+`,
    roll: Math.max(...rolls),
    attackerLosses: lost,
    defenderLosses: 0,
    retreated: false,
    captured: false,
    modifiers: [],
    logisticsCost: 0,
    pursuitRolls: rolls,
    ...snapshot,
    steps,
  };
  return survivors;
}

/** Steps a side really lost in a battle: a table result can ask for more than its units had left. */
const stepsLost = (steps: CombatStep[], side: Side) => steps.filter((s) => s.kind === 'loss' && s.side === side).length;

const strengthAt = (state: GameState, node: string, side: Side) =>
  unitsAt(state, node, side).reduce((s, u) => s + strength(u.attack, u), 0);

function resolveCombat(state: GameState, unitIds: string[], target: string, push = false) {
  const attackers = unitIds.map((id) => getUnit(state, id));
  const side = attackers[0].side;
  const from = attackers[0].node;
  const preview = previewCombat(state, unitIds, target, push);
  const defenders = unitsAt(state, target, other(side));
  const snapshot = { attackers: structuredClone(attackers), defenders: structuredClone(defenders) };
  const steps: CombatStep[] = [];
  const roll = d6(state);
  const [aLoss, dLoss, crtRetreat] = CRT[preview.column][roll - 1];
  steps.push({
    kind: 'roll',
    side,
    label: `Combat roll on the ${preview.columnLabel} column`,
    value: roll,
    detail: `Attacker −${aLoss}, defender −${dLoss}${crtRetreat ? ', defender retreats' : ''}`,
  });
  // Cities are hard to prise open: their defenders stand unless the odds are overwhelming.
  const retreat = crtRetreat && preview.column >= holdColumn(state, target, other(side));
  const holdText = `The defenders of ${GRAPH.node(target).name} hold their ground in the city.`;
  if (crtRetreat && !retreat) log(state, holdText);

  for (const a of attackers) {
    a.acted = true;
    a.tired = true;
    a.dugIn = false;
    delete a.digInDay;
  }

  inflictLosses(state, attackers, aLoss, steps);
  inflictLosses(state, defenders, dLoss, steps);
  if (aLoss + dLoss === 0) steps.push({ kind: 'note', text: 'No losses on either side.' });
  if (crtRetreat && !retreat && unitsAt(state, target, other(side)).length) steps.push({ kind: 'note', text: holdText });
  // Defending, even with losses, does not cost a unit its trenches; being driven out does.

  let retreated = false;
  const survivors = unitsAt(state, target, other(side));
  if (retreat && survivors.length) {
    for (const d of survivors) {
      const to = retreatNode(state, d, from);
      if (to) {
        d.node = to;
        d.dugIn = false;
        delete d.digInDay;
        // Driven onto empty enemy-held ground, the unit holds it, as if it had moved there.
        takeControl(state, to, d.side);
        retreated = true;
        steps.push({ kind: 'retreat', side: d.side, unitId: d.id, name: d.name, to });
        log(state, `${d.short} retreats to ${GRAPH.node(to).name}.`);
      } else {
        steps.push({ kind: 'note', text: `${d.name} is cut off and cannot retreat: it loses a step.` });
        log(state, `${d.short} is cut off and cannot retreat: loses a step.`);
        inflictLosses(state, [d], 1, steps);
      }
    }
  }

  let captured = false;
  const attackersLeft = attackers.filter((a) => state.units.includes(a));
  if (unitsAt(state, target, other(side)).length === 0 && attackersLeft.length) {
    for (const a of attackersLeft) a.node = target;
    takeControl(state, target, side);
    captured = true;
    steps.push({ kind: 'note', text: `${sideName(side)} takes ${GRAPH.node(target).name}.` });
  } else if (!retreated && !(crtRetreat && !retreat) && unitsAt(state, target, other(side)).length > 0) {
    steps.push({ kind: 'note', text: 'The line holds.' });
  }

  if (side === 'RU' && !captured && !retreated) state.stats.ruFailedAttacks++;
  const attackerLosses = stepsLost(steps, side);
  const defenderLosses = stepsLost(steps, other(side));

  const report: CombatReport = {
    kind: 'attack',
    attackerSide: side,
    target,
    from,
    attack: preview.attack,
    defence: preview.defence,
    column: preview.columnLabel,
    roll,
    attackerLosses,
    defenderLosses,
    retreated,
    captured,
    modifiers: preview.modifiers,
    logisticsCost: preview.logisticsCost,
    columnResults: CRT[preview.column],
    ...snapshot,
    steps,
  };
  state.lastCombat = report;
  log(
    state,
    `${sideName(side)} attacks ${GRAPH.node(target).name}: ${preview.attack} vs ${preview.defence}, ` +
      `column ${preview.columnLabel}, roll ${roll}. Attacker −${attackerLosses}, defender −${defenderLosses}` +
      `${captured ? ', position taken' : retreated ? ', defender retreats' : ''}.`,
    { kind: 'combat' },
  );
}

// ---------------------------------------------------------------------------
// Day sequence

function advanceTurn(state: GameState) {
  const cur = state.active;
  const opp = other(cur);
  const canAct = (s: Side) => !state.passed[s] && state.actionsLeft[s] > 0;
  if (state.seized === cur && canAct(cur)) {
    // Seized the moment: this side acts again before the enemy can answer.
    state.seized = null;
    return;
  }
  state.seized = null;
  if (canAct(opp)) state.active = opp;
  else if (canAct(cur)) state.active = cur;
  else dusk(state);
}

function dusk(state: GameState) {
  log(state, `Dusk, day ${state.day}.`, { kind: 'day' });
  // Out-of-supply attrition (units in cities can hold out).
  let ruOutOfSupply = 0;
  for (const side of ['RU', 'UA'] as Side[]) {
    const supplied = suppliedNodes(state, side);
    const cut = state.units.filter((u) => u.side === side && !supplied.has(u.node));
    for (const u of cut) {
      if (side === 'RU') ruOutOfSupply++;
      if (GRAPH.isCity(u.node)) {
        sideLog(state, side, u.node, `${u.short} is out of supply but holds out in ${GRAPH.node(u.node).name}.`);
      } else {
        sideLog(state, side, u.node, `${u.short} is out of supply and loses a step.`);
        inflictLosses(state, [u], 1);
      }
    }
  }

  // Rest and digging in. Digging takes a full day; encircled units cannot dig in.
  const home = { RU: suppliedNodes(state, 'RU', true), UA: suppliedNodes(state, 'UA', true) };
  for (const u of state.units) {
    if (!u.acted) u.tired = false;
    if (!home[u.side].has(u.node)) {
      u.dugIn = false;
      delete u.digInDay;
    } else if (u.digInDay !== undefined && state.day >= u.digInDay + DIG_IN_DAYS) {
      u.dugIn = true;
      delete u.digInDay;
    }
  }

  // Initiative shifts with the day's results.
  const s = state.stats;
  const net =
    s.ruCitiesTaken + s.uaUnitsLost - s.uaCitiesTaken - s.ruUnitsLost - Math.floor(s.ruFailedAttacks / 2) -
    (ruOutOfSupply > 0 ? 1 : 0) -
    (state.logisticsDry ? 1 : 0);
  const shift = Math.sign(net) * (Math.abs(net) >= 3 ? 2 : Math.abs(net) >= 1 ? 1 : 0);
  if (shift !== 0) {
    state.initiative = clampInit(state.initiative + shift);
    log(state, `Initiative shifts toward ${shift > 0 ? 'Russia' : 'Ukraine'} (now ${fmtInit(state.initiative)}).`);
  }

  const win = checkVictory(state);
  if (win) {
    state.winner = win.side;
    state.winReason = win.reason;
    log(state, `${sideName(win.side)} wins: ${win.reason}`);
    return;
  }
  if (state.day >= LAST_DAY) {
    state.winner = 'UA';
    state.winReason = 'Ukraine held on through 9 March. The war becomes one of attrition.';
    log(state, `Ukraine wins: ${state.winReason}`);
    return;
  }
  for (const g of duskGains(state)) changeSupport(state, g.by, g.why);
  dawn(state);
}

const clampInit = (n: number) => Math.max(-3, Math.min(3, n));
export const fmtInit = (n: number) => (n > 0 ? `Russia +${n}` : n < 0 ? `Ukraine +${-n}` : 'even');

function rollWeather(state: GameState): Weather {
  const weights = weatherWeights(state.day);
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rand(state) * total;
  const kinds: Weather[] = ['clear', 'overcast', 'rain', 'mud'];
  for (let i = 0; i < kinds.length; i++) {
    r -= weights[i];
    if (r < 0) return kinds[i];
  }
  return 'overcast';
}

function dawn(state: GameState) {
  state.day++;
  state.stats = emptyStats();
  state.weather = rollWeather(state);
  log(state, `— Day ${state.day}, ${DATES[state.day - 1]} — ${WEATHER_INFO[state.weather].label}.`, { kind: 'day' });
  state.logisticsDry = false;
  state.logistics = Math.min(LOGISTICS_MAX, state.logistics + LOGISTICS_DAILY);

  if (INITIATIVE_DRIFT_DAYS.includes(state.day)) {
    state.initiative = clampInit(state.initiative - 1);
    log(state, `The shock wears off: initiative drifts toward Ukraine (now ${fmtInit(state.initiative)}).`);
  }
  if (state.day === WESTERN_AID_DAY && antiTankWeapons(state)) {
    log(state, `Western anti-tank weapons arrive: Russian armour attacks −1 column${state.support === undefined ? ' from now on' : ' unless Western support fades'}.`);
  }

  for (const u of state.units) {
    u.acted = false;
    u.movedToday = false;
  }

  placeReinforcements(state, state.day, state.support, (r, node, missing) => {
    const short = missing ? ` It is ${missing} step short of equipment: Western support is too low.` : '';
    if (node) sideLog(state, r.side, node, `Reinforcement: ${r.unit.name} arrives at ${GRAPH.node(node).name}.${short}`);
    else log(state, `${r.unit.name} cannot arrive: every entry point is blocked.`);
  });

  // Territorial Defence mobilisation.
  const td = territorialsForm(state.support) ? spawnTerritorial(state) : null;
  if (td) sideLog(state, 'UA', td.node, `Mobilisation: ${td.name} forms in ${GRAPH.node(td.node).name}.`);

  deliverAid(state);

  setDailyActions(state);
  fireDawnEvents(state);
}

/** Western aid: the most worn-down units still connected to the western rear each get a step back. */
function deliverAid(state: GameState) {
  const steps = aidSteps(state);
  if (!steps) return;
  const home = suppliedNodes(state, 'UA', true);
  for (let i = 0; i < steps; i++) {
    const u = mostWorn(state.units.filter((x) => x.side === 'UA' && home.has(x.node)));
    if (!u) return;
    u.steps++;
    sideLog(state, 'UA', u.node, `Western aid: ${u.short} regains a step at ${GRAPH.node(u.node).name}.`);
  }
}

/** The unit with the smallest share of its steps left, or undefined if all are at full strength. */
export const mostWorn = (units: Unit[]): Unit | undefined =>
  units
    .filter((u) => u.steps < u.maxSteps)
    .sort((a, b) => a.steps / a.maxSteps - b.steps / b.maxSteps || a.id.localeCompare(b.id))[0];

/**
 * Scheduled reinforcements of one day. If the planned arrival point is lost or
 * full, the unit enters at the nearest open depot of its side instead. With Western
 * support (as given) too low, Ukrainian brigades arrive short of equipment.
 */
function placeReinforcements(
  state: GameState,
  day: number,
  support: number | undefined,
  onPlaced: (r: Reinforcement, node: string | null, missing: number) => void,
) {
  for (const r of REINFORCEMENTS.filter((x) => x.day === day)) {
    const node = arrivalNode(state, r.side, r.node);
    const missing = r.side === 'UA' ? Math.min(r.unit.steps - 1, brigadeShortfall(support)) : 0;
    if (node) {
      const u = makeUnit(`u${state.nextUnitNumber++}`, { ...r, node });
      u.steps -= missing;
      state.units.push(u);
    }
    onPlaced(r, node, missing);
  }
}

/** A formation expected at the next dawn, and where it will enter as things stand. */
export interface ExpectedArrival {
  side: Side;
  node: string;
  unit: UnitTemplate;
  /** The Territorial Defence brigade of the day, not a scheduled formation. */
  territorial?: boolean;
  /** Steps it will be short of because Western support is low. */
  missing?: number;
}

/**
 * Who arrives at the next dawn, and where, if nothing changes before then. Runs
 * the same steps as dawn itself on a copy, so full and lost cities count.
 */
export function expectedArrivals(state: GameState): ExpectedArrival[] {
  if (state.day >= LAST_DAY) return [];
  const copy: GameState = { ...state, units: [...state.units] };
  const out: ExpectedArrival[] = [];
  placeReinforcements(copy, state.day + 1, supportTomorrow(state), (r, node, missing) => {
    if (node) out.push({ side: r.side, node, unit: r.unit, ...(missing ? { missing } : {}) });
  });
  const td = territorialsForm(supportTomorrow(state)) ? spawnTerritorial(copy) : null;
  if (td) out.push({ side: 'UA', node: td.node, unit: td.unit, territorial: true });
  return out;
}

/**
 * Index of the Territorial Defence brigade that would form now: first any that
 * are still waiting for room in their city, then the next listed one whose city
 * Ukraine holds with room.
 */
export function nextTerritorialIndex(state: GameState): number | null {
  const open = (i: number) => canPlace(state, TERRITORIAL_DEFENCE[i].node, 'UA');
  const waiting = (state.tdWaiting ?? []).find(open);
  if (waiting !== undefined) return waiting;
  for (let i = state.tdSpawned; i < TERRITORIAL_DEFENCE.length; i++) if (open(i)) return i;
  return null;
}

/**
 * The next Territorial Defence brigade forms. Brigades passed over because their
 * city is full wait their turn; those whose city has fallen are lost.
 */
export function spawnTerritorial(state: GameState): { name: string; node: string; unit: UnitTemplate } | null {
  const i = nextTerritorialIndex(state);
  if (i === null) return null;
  const td = TERRITORIAL_DEFENCE[i];
  const unit: UnitTemplate = { name: td.name, short: td.short, badge: TD_BADGE, ...TD_STATS };
  state.units.push(makeUnit(`u${state.nextUnitNumber++}`, { side: 'UA', node: td.node, unit }));
  const waiting = (state.tdWaiting ?? []).filter((w) => w !== i);
  for (let k = state.tdSpawned; k < i; k++) if (state.control[TERRITORIAL_DEFENCE[k].node] === 'UA') waiting.push(k);
  state.tdWaiting = waiting;
  state.tdSpawned = Math.max(state.tdSpawned, i + 1);
  return { name: td.name, node: td.node, unit };
}

const canPlace = (state: GameState, node: string, side: Side) =>
  state.control[node] === side && unitsAt(state, node, side).length < STACK_LIMIT && !enemyAt(state, node, side);

/** Where a reinforcement can enter: its planned location, else the closest open depot. */
export function arrivalNode(state: GameState, side: Side, planned: string): string | null {
  if (canPlace(state, planned, side)) return planned;
  const depot = side === 'RU' ? 'supply_ru' : 'supply_ua';
  const dist = new Map<string, number>([[planned, 0]]);
  const queue = [planned];
  while (queue.length) {
    const cur = queue.shift()!;
    if (GRAPH.has(cur, depot) && canPlace(state, cur, side)) return cur;
    for (const nb of GRAPH.neighbours(cur)) {
      if (dist.has(nb.id)) continue;
      dist.set(nb.id, dist.get(cur)! + 1);
      queue.push(nb.id);
    }
  }
  return null;
}

export interface VictoryCheck {
  side: Side;
  reason: string;
}

export function objectiveStatus(state: GameState) {
  const nodes = [...GRAPH.nodes.values()];
  const donbas = nodes.filter((n) => n.tags.includes('donbas'));
  const ports = nodes.filter((n) => n.tags.includes('port'));
  const kyiv = nodes.filter((n) => n.tags.includes('kyiv'));
  const held = (ids: { id: string }[]) => ids.filter((n) => state.control[n.id] === 'RU').length;
  return {
    donbas: { held: held(donbas), total: donbas.length },
    ports: { held: held(ports), total: ports.length },
    kyiv: { held: held(kyiv), total: kyiv.length },
  };
}

export function checkVictory(state: GameState): VictoryCheck | null {
  const o = objectiveStatus(state);
  const donbas = o.donbas.held === o.donbas.total;
  if (!donbas) return null;
  if (o.kyiv.held === o.kyiv.total) return { side: 'RU', reason: 'Kyiv has fallen and the Donbas is occupied.' };
  if (o.ports.held === o.ports.total) return { side: 'RU', reason: 'Ukraine is cut off from the sea and the Donbas is occupied.' };
  return null;
}
