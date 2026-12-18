// The end-of-game report: a score for each side, a rating of the result, and
// the story of the war, rebuilt by replaying the recorded actions. Pure: no UI.
import { applyAction, newGame, objectiveStatus, sideName } from './game';
import { GRAPH } from './graph';
import { LAST_DAY } from './rules';
import type { Badge, GameState, MapNode, Side } from './types';

/** Victory points a place is worth to whoever holds it. The highest of its tags counts. */
export const PLACE_POINTS = { kyiv: 15, major_city: 4, port: 3, donbas: 3, city: 1 } as const;
/** Points for each enemy step destroyed. */
export const STEP_POINTS = 1;
/** Russia: points for each day to spare when it wins before the last day. */
export const EARLY_WIN_POINTS = 3;
/** Ukraine: points for each day it holds out. */
export const DAY_HELD_POINTS = 3;
/** A winner whose score beats the loser's by this much has a decisive victory. */
export const DECISIVE_MARGIN = 30;

export function placePoints(node: MapNode): number {
  let best = 0;
  for (const [tag, pts] of Object.entries(PLACE_POINTS)) if (node.tags.includes(tag as MapNode['tags'][number])) best = Math.max(best, pts);
  return best;
}

export interface ScoreLine {
  label: string;
  points: number;
}

export interface SideScore {
  total: number;
  lines: ScoreLine[];
}

export interface SideTally {
  attacks: number;
  /** Attacks that took the position or drove the defender back. */
  attacksWon: number;
  stepsLost: number;
  unitsDestroyed: number;
  placesTaken: number;
  /** Units that joined after the first day (reinforcements and Territorial Defence). */
  reinforcements: number;
}

/** How the war stood at dusk on one day. */
export interface DaySnapshot {
  day: number;
  /** Victory points of places Russia holds that Ukraine held at the start. */
  ruGains: number;
  /** Steps on the map. */
  strength: Record<Side, number>;
  /** Objectives Russia holds. */
  objectives: { donbas: number; kyiv: number; ports: number };
}

export interface ReportEvent {
  day: number;
  /** The side the event favours. */
  side: Side;
  kind: 'taken' | 'destroyed';
  text: string;
  /** Kyiv, Donbas and port changes, worth highlighting. */
  major: boolean;
}

export interface Honour {
  unitId: string;
  name: string;
  short: string;
  side: Side;
  badge: Badge;
  /** Enemy steps destroyed in battles this formation fought. */
  stepsInflicted: number;
  battles: number;
  /** Still on the map at the end. */
  survived: boolean;
}

export interface GameReport {
  winner: Side;
  reason: string;
  /** The day the war ended. */
  day: number;
  rating: string;
  score: Record<Side, SideScore>;
  tally: Record<Side, SideTally>;
  timeline: DaySnapshot[];
  events: ReportEvent[];
  /** Up to three formations per side, most enemy steps destroyed first. */
  honours: Record<Side, Honour[]>;
  /** False when the game could not be replayed (an old save): losses and the story are missing. */
  complete: boolean;
}

const emptyTally = (): SideTally => ({ attacks: 0, attacksWon: 0, stepsLost: 0, unitsDestroyed: 0, placesTaken: 0, reinforcements: 0 });

const isNamedPlace = (n: MapNode) => placePoints(n) > 0;
const isObjective = (n: MapNode) => n.tags.includes('kyiv') || n.tags.includes('donbas') || n.tags.includes('port');

function snapshot(s: GameState, day: number): DaySnapshot {
  let ruGains = 0;
  for (const n of GRAPH.nodes.values()) if (n.owner === 'UA' && s.control[n.id] === 'RU') ruGains += placePoints(n);
  const strength = { RU: 0, UA: 0 };
  for (const u of s.units) strength[u.side] += u.steps;
  const o = objectiveStatus(s);
  return { day, ruGains, strength, objectives: { donbas: o.donbas.held, kyiv: o.kyiv.held, ports: o.ports.held } };
}

/** Score both sides from the final position and the steps each side lost. */
export function scoreGame(final: GameState, stepsLost: Record<Side, number>): Record<Side, SideScore> {
  let gained = 0;
  let held = 0;
  let retaken = 0;
  for (const n of GRAPH.nodes.values()) {
    const pts = placePoints(n);
    if (!pts) continue;
    if (n.owner === 'UA' && final.control[n.id] === 'RU') gained += pts;
    if (n.owner === 'UA' && final.control[n.id] === 'UA' && isObjective(n)) held += pts;
    if (n.owner === 'RU' && final.control[n.id] === 'UA') retaken += pts;
  }
  const daysHeld = final.winner === 'RU' ? final.day - 1 : final.day;
  const early = final.winner === 'RU' ? Math.max(0, LAST_DAY - final.day) : 0;
  const ru: ScoreLine[] = [
    { label: 'Ground taken', points: gained },
    { label: 'Ukrainian steps destroyed', points: stepsLost.UA * STEP_POINTS },
    ...(early ? [{ label: `Won with ${early} day${early === 1 ? '' : 's'} to spare`, points: early * EARLY_WIN_POINTS }] : []),
  ];
  const ua: ScoreLine[] = [
    { label: 'Objectives still held', points: held },
    { label: 'Russian steps destroyed', points: stepsLost.RU * STEP_POINTS },
    { label: `Days held (${daysHeld})`, points: daysHeld * DAY_HELD_POINTS },
    ...(retaken ? [{ label: 'Russian-held ground taken', points: retaken }] : []),
  ];
  const total = (lines: ScoreLine[]) => lines.reduce((a, l) => a + l.points, 0);
  return { RU: { total: total(ru), lines: ru }, UA: { total: total(ua), lines: ua } };
}

/** Decisive, plain or marginal, by how far the winner's score beats the loser's. */
export function rateResult(winner: Side, score: Record<Side, SideScore>): string {
  const margin = score[winner].total - score[winner === 'RU' ? 'UA' : 'RU'].total;
  const adj = winner === 'RU' ? 'Russian' : 'Ukrainian';
  if (margin >= DECISIVE_MARGIN) return `Decisive ${adj} victory`;
  if (margin >= 0) return `${adj} victory`;
  return `Marginal ${adj} victory`;
}

/** Build the report for a finished game. Returns null while the game is still on. */
export function buildReport(final: GameState): GameReport | null {
  if (!final.winner) return null;
  const tally: Record<Side, SideTally> = { RU: emptyTally(), UA: emptyTally() };
  const events: ReportEvent[] = [];
  const timeline: DaySnapshot[] = [];
  const honours = new Map<string, Honour>();
  const honour = (u: { id: string; name: string; short: string; side: Side; badge: Badge }) => {
    let h = honours.get(u.id);
    if (!h) honours.set(u.id, (h = { unitId: u.id, name: u.name, short: u.short, side: u.side, badge: u.badge, stepsInflicted: 0, battles: 0, survived: false }));
    return h;
  };

  let complete = false;
  if (!final.noReplay) {
    let s = newGame(final.seed, final.options);
    timeline.push(snapshot(s, 0));
    try {
      for (const action of final.history) {
        const prev = s;
        s = applyAction(prev, action);
        // Losses, destroyed units and new arrivals: compare the units before and after.
        const after = new Map(s.units.map((u) => [u.id, u]));
        const before = new Set(prev.units.map((u) => u.id));
        for (const u of prev.units) {
          const now = after.get(u.id);
          const lost = u.steps - (now?.steps ?? 0);
          if (lost > 0) tally[u.side].stepsLost += lost;
          if (!now) {
            tally[u.side].unitsDestroyed++;
            events.push({ day: prev.day, side: u.side === 'RU' ? 'UA' : 'RU', kind: 'destroyed', text: `${u.name} destroyed`, major: false });
          }
        }
        for (const u of s.units) if (!before.has(u.id)) tally[u.side].reinforcements++;
        // Places that changed hands.
        for (const n of GRAPH.nodes.values()) {
          const was = prev.control[n.id];
          const now = s.control[n.id];
          if (was === now || !isNamedPlace(n)) continue;
          tally[now].placesTaken++;
          events.push({ day: prev.day, side: now, kind: 'taken', text: `${sideName(now)} takes ${n.name}`, major: isObjective(n) });
        }
        // Battles: credit the formations that fought.
        const c = s.lastCombat;
        if (action.type === 'attack' && c && c.kind !== 'retreat') {
          tally[c.attackerSide].attacks++;
          if (c.captured || c.retreated) tally[c.attackerSide].attacksWon++;
          for (const u of c.attackers ?? []) {
            const h = honour(u);
            h.battles++;
            h.stepsInflicted += c.defenderLosses;
          }
          for (const u of c.defenders ?? []) {
            const h = honour(u);
            h.battles++;
            h.stepsInflicted += c.attackerLosses;
          }
        }
        if (s.day !== prev.day || (s.winner && !prev.winner)) timeline.push(snapshot(s, prev.day));
      }
      // Guard against saves whose history does not match.
      complete = s.rng === final.rng && s.day === final.day && s.log.length === final.log.length;
    } catch {
      complete = false;
    }
  }
  if (!complete) {
    for (const side of ['RU', 'UA'] as const) Object.assign(tally[side], emptyTally());
    events.length = 0;
    timeline.length = 0;
    honours.clear();
  }

  const alive = new Set(final.units.map((u) => u.id));
  const top = (side: Side) =>
    [...honours.values()]
      .filter((h) => h.side === side && h.stepsInflicted > 0)
      .map((h) => ({ ...h, survived: alive.has(h.unitId) }))
      .sort((a, b) => b.stepsInflicted - a.stepsInflicted || a.battles - b.battles)
      .slice(0, 3);

  const score = scoreGame(final, { RU: tally.RU.stepsLost, UA: tally.UA.stepsLost });
  return {
    winner: final.winner,
    reason: final.winReason ?? '',
    day: final.day,
    rating: rateResult(final.winner, score),
    score,
    tally,
    timeline,
    events,
    honours: { RU: top('RU'), UA: top('UA') },
    complete,
  };
}
