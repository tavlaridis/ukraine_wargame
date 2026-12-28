// Core data types for the rules engine. The engine is pure: no DOM, no React.

export type Side = 'RU' | 'UA';

export type NodeTag =
  | 'city' // defence ×1.5
  | 'major_city' // defence ×2
  | 'port' // counts toward cutting the coastline
  | 'kyiv' // capture-Kyiv victory objective
  | 'donbas' // Donetsk / Luhansk objective
  | 'supply_ru' // Russian supply source (border depots)
  | 'supply_ua' // Ukrainian supply source (western rear)
  | 'foreign' // Russia / Belarus: Ukrainian units may not enter
  | 'airfield';

export interface MapNode {
  id: string;
  name: string;
  x: number;
  y: number;
  tags: NodeTag[];
  /** Who controls the node at the start of the game. */
  owner: Side;
}

export type EdgeType = 'highway' | 'road' | 'minor' | 'crossing';

export interface MapEdge {
  a: string;
  b: string;
  type: EdgeType;
}

export interface GameMap {
  nodes: MapNode[];
  edges: MapEdge[];
}

export type UnitType =
  | 'armour'
  | 'mech'
  | 'motor'
  | 'airborne'
  | 'marines'
  | 'territorial'
  | 'guard';

export type BadgeShape =
  | 'circle'
  | 'shield'
  | 'diamond'
  | 'star'
  | 'triangle'
  | 'square'
  | 'hex'
  | 'chevron'
  | 'cross'
  | 'wing';

/** A formation's own insignia, printed on its counter. Our own designs, not official emblems. */
export interface Badge {
  shape: BadgeShape;
  bg: string;
  fg: string;
  /** Up to three characters printed inside the badge. */
  mark?: string;
}

export interface Unit {
  id: string;
  name: string;
  /** Short label printed on the counter. */
  short: string;
  side: Side;
  type: UnitType;
  badge: Badge;
  attack: number; // attack at full strength
  defence: number; // defence at full strength
  mp: number; // movement points
  steps: number;
  maxSteps: number;
  node: string;
  /** Activated today (moved or attacked). */
  acted: boolean;
  /** Attacked yesterday or today and has not rested: attack halved. */
  tired: boolean;
  /** Dug in: attacks on its location are −1 column. Lost by moving or attacking, not by defending. */
  dugIn: boolean;
  /** Day the unit was ordered to dig in; it is dug in from dusk of the following day. */
  digInDay?: number;
  /** Moved at any point today (used for digging in). */
  movedToday: boolean;
  /** Airborne units may make one air assault per game. */
  airdropUsed?: boolean;
}

export type Weather = 'clear' | 'overcast' | 'rain' | 'mud';

/** One beat of a battle, in the order it happened, for the battle screen. */
export type CombatStep =
  /** A die roll. `hit` marks rolls that cause a loss on their own (e.g. a free hit on a retreating unit). */
  | { kind: 'roll'; side: Side; label: string; value: number; hit?: boolean; detail?: string }
  /** One step removed from a unit. */
  | { kind: 'loss'; side: Side; unitId: string; name: string; stepsLeft: number; maxSteps: number; destroyed: boolean }
  /** A unit falls back to another location. */
  | { kind: 'retreat'; side: Side; unitId: string; name: string; to: string }
  | { kind: 'note'; text: string };

export interface CombatReport {
  /** An attack, or a retreat order that drew enemy fire. Missing in old saves: an attack. */
  kind?: 'attack' | 'retreat';
  attackerSide: Side;
  target: string;
  from: string;
  attack: number;
  defence: number;
  column: string;
  roll: number;
  attackerLosses: number;
  defenderLosses: number;
  retreated: boolean;
  captured: boolean;
  modifiers: string[];
  logisticsCost: number;
  /** Retreat only: every free-hit die rolled, one per enemy location next to the one left. attackerSide is the retreating side. */
  pursuitRolls?: number[];
  /** Results on the odds column for rolls 1 to 6: [attacker losses, defender losses, defender retreats]. */
  columnResults?: [number, number, 0 | 1][];
  /** The units as they stood before the battle. */
  attackers?: Unit[];
  defenders?: Unit[];
  /** What happened, roll by roll. Missing in old saves. */
  steps?: CombatStep[];
}

export interface DayStats {
  ruCitiesTaken: number;
  uaCitiesTaken: number;
  ruUnitsLost: number;
  uaUnitsLost: number;
  ruFailedAttacks: number;
  /** A city that counts toward Western support fell today. */
  supportCityLost?: boolean;
  /** Western support at dawn, and what cities changing hands today add up to, before the daily limit on a fall. */
  support?: { dawn: number; change: number };
}

export interface Pending {
  /**
   * Units that may attack as part of the same action: the ones that just moved
   * plus any that were already there and have not acted today.
   */
  unitIds: string[];
  node: string;
}

export interface Activation {
  /** Where the stack stood when the action began. */
  node: string;
  /** Units of the stack that are still at the origin and may act free. */
  unitIds: string[];
}

/** One line of the war diary. */
export interface LogEntry {
  day: number;
  text: string;
  /** Fog of war: the other side did not see this happen. */
  hiddenFrom?: Side;
  /** Fog of war: what only this side reads, in place of an entry hidden from it. */
  onlyFor?: Side;
  /** Day headers and other markers, for display. */
  kind?: 'day' | 'combat' | 'move' | 'event';
}

export interface GameOptions {
  /** Hide enemy units that are not next to your own. */
  fog: boolean;
  /** The side the computer plays, or null for two humans on one screen. */
  cpu: Side | null;
  /** How well the computer plays. Normal is the balanced game; missing means normal. */
  difficulty?: Difficulty;
  /** Historical and random events at dawn. Missing means on. */
  events?: boolean;
  /** Western support rises and falls with Ukraine's cities. Missing means on; off only in games saved before the rule. */
  support?: boolean;
}

/** An event that has happened, as recorded in the game. Text comes from its definition (events.ts). */
export interface FiredEvent {
  day: number;
  id: string;
  /** What the event did, in words ("2 GTA loses a step at Konotop."). */
  results: string[];
  /**
   * Fog of war: results (by index into `results`) that name units the other
   * side cannot see, with the vaguer words that side reads instead.
   */
  masked?: Record<number, { from: Side; text: string }>;
  /** For a decision: the option chosen, once chosen. */
  choice?: number;
}

/** A decision an event puts to one side. Nothing else can happen until it is made. */
export interface PendingDecision {
  eventId: string;
  side: Side;
  /** The side whose turn it is once the decision is made. */
  resume: Side;
}

/** A lasting effect of an event, until dusk of `untilDay`. */
export type EventModifier =
  /** Attacks by `side` shift `columns`; limited to attacks from `from` into `into` when given. */
  | { kind: 'column'; side: Side; columns: number; untilDay: number; label: string; from?: string[]; into?: string[] }
  /** No Russian air support, even in clear weather. */
  | { kind: 'noAirSupport'; untilDay: number; label: string };

/**
 * Computer opponent strength. Easy: the computer plays loosely and cautiously
 * and gets one action a day fewer. Normal: the balanced game. Hard: the computer
 * gets one extra action a day. Only the computer's side is affected; hot-seat
 * games ignore it.
 */
export type Difficulty = 'easy' | 'normal' | 'hard';

export interface GameState {
  seed: number;
  options: GameOptions;
  rng: number; // current RNG state
  day: number; // 1..14
  weather: Weather;
  /** -3 (Ukraine) … +3 (Russia). */
  initiative: number;
  /** Western support for Ukraine, 0 to 10 (see support.ts). Missing in games saved before it existed: the rule is off. */
  support?: number;
  /** A side that spent initiative to act twice in a row: it keeps the turn after its next action. */
  seized?: Side | null;
  actionsLeft: Record<Side, number>;
  /** Each side's actions at dawn, for the time-of-day bar. Missing in older saves. */
  actionsAtDawn?: Record<Side, number>;
  passed: Record<Side, boolean>;
  active: Side;
  pending: Pending | null;
  /**
   * A stack that has started an action and may still split: its units that
   * have not acted yet can move or attack from the origin, to any destination,
   * as part of the same action. Missing in older saves.
   */
  activation?: Activation | null;
  units: Unit[];
  control: Record<string, Side>;
  log: LogEntry[];
  /** Russian Logistics pool: points spent on attacks far from the border. */
  logistics: number;
  /** Russia ran its Logistics pool dry today (costs initiative at dusk). */
  logisticsDry: boolean;
  /** Demolition charges Ukraine has left. */
  charges: number;
  /** Blown bridges, as edge keys (see edgeKey). */
  blownBridges: string[];
  /** Every action since the start, for the replay. */
  history: Action[];
  /** Set on games loaded from saves made before replays were recorded. */
  noReplay?: boolean;
  lastCombat: CombatReport | null;
  stats: DayStats;
  /** Index into the Territorial Defence spawn list. */
  tdSpawned: number;
  /** Brigades passed over because their city was full: they form when it has room. Missing in older saves. */
  tdWaiting?: number[];
  nextUnitNumber: number;
  winner: Side | null;
  winReason: string | null;
  /** Events so far, oldest first. Missing in older saves. */
  events?: FiredEvent[];
  /** A decision an event is waiting on. */
  decision?: PendingDecision | null;
  /** Lasting event effects. */
  modifiers?: EventModifier[];
  /** Random stream for events, kept apart from the dice so events do not change combat rolls. */
  eventRng?: number;
}

export type Action =
  | { type: 'move'; unitIds: string[]; to: string }
  /** `push`: spend a step of initiative for +1 column (see INITIATIVE_PUSH_COLUMNS). */
  | { type: 'attack'; unitIds: string[]; target: string; push?: boolean }
  | { type: 'airdrop'; unitId: string; to: string }
  | { type: 'demolish'; unitId: string; to: string }
  | { type: 'repair'; unitId: string; to: string }
  | { type: 'digIn'; unitIds: string[] }
  | { type: 'retreat'; unitIds: string[]; to: string }
  | { type: 'endActivation' }
  /** Done with a stack that split: the rest of it stays put. */
  | { type: 'finishStack' }
  /** Answer an event's decision: the index of the option chosen. */
  | { type: 'decide'; option: number }
  /** Spend a step of initiative to keep the turn after the next action. */
  | { type: 'seize' }
  | { type: 'pass' };
