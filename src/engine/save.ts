// Saving and loading games as JSON files.
import { GRAPH } from './graph';
import { DEMOLITION_CHARGES, LAST_DAY, LOGISTICS_MAX, WEATHER_INFO } from './rules';
import { EVENTS } from './events';
import type { GameState, LogEntry } from './types';

export const SAVE_FORMAT = 'fourteen-days-save';
export const SAVE_VERSION = 3;

interface SaveFile {
  format: string;
  version: number;
  savedAt: string;
  state: GameState;
}

export function serialiseGame(state: GameState, now = new Date()): string {
  const file: SaveFile = { format: SAVE_FORMAT, version: SAVE_VERSION, savedAt: now.toISOString(), state };
  return JSON.stringify(file);
}

/** Parse a save file (or a bare saved state) and check it fits the current map. Throws a readable error. */
export function deserialiseGame(text: string): GameState {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('That file is not a saved game (it is not valid JSON).');
  }
  const file = data as Partial<SaveFile>;
  const state = (file && file.format === SAVE_FORMAT ? file.state : data) as GameState | undefined;
  if (file?.format === SAVE_FORMAT && (file.version ?? 0) > SAVE_VERSION) {
    throw new Error('This save comes from a newer version of the game.');
  }
  checkState(state);
  return migrate(state as GameState);
}

/** Bring a save from an older version up to date. */
function migrate(s: GameState): GameState {
  const old = s as unknown as Record<string, unknown>;
  if (s.log.length && typeof (s.log[0] as unknown) === 'string') {
    // Version 2 kept the diary as plain lines: recover the day from the day headers.
    let day = 1;
    s.log = (s.log as unknown as string[]).map((text): LogEntry => {
      const m = /^— Day (\d+)/.exec(text);
      if (m) day = Number(m[1]);
      return { day, text, ...(m ? { kind: 'day' as const } : {}) };
    });
  }
  if (!old.options) s.options = { fog: false, cpu: null };
  if (s.options.cpu === undefined) s.options.cpu = null;
  if (typeof old.logistics !== 'number') s.logistics = LOGISTICS_MAX;
  if (typeof old.logisticsDry !== 'boolean') s.logisticsDry = false;
  if (!Array.isArray(old.blownBridges)) s.blownBridges = [];
  if (typeof old.charges !== 'number') s.charges = DEMOLITION_CHARGES;
  if (!Array.isArray(old.events)) {
    // Saved before events existed: keep them off, so the rest of the war plays
    // (and replays, for the end report) by the rules it started under.
    if (s.options.events === undefined) s.options.events = false;
    s.events = [];
    s.decision = null;
    s.modifiers = [];
  }
  // Saved before Western support existed: the same, it stays off.
  if (typeof old.support !== 'number') {
    s.options.support = false;
    delete s.support;
  }
  fillNewLocations(s);
  // The last battle is only for show: drop one this map or version cannot draw.
  const c = s.lastCombat;
  if (c && !(GRAPH.nodes.has(c.target) && GRAPH.nodes.has(c.from) && Array.isArray(c.modifiers))) s.lastCombat = null;
  if (!Array.isArray(old.history)) {
    s.history = [];
    s.noReplay = true;
  }
  return s;
}

function checkState(s: GameState | undefined): asserts s is GameState {
  const bad = (why: string): never => {
    throw new Error(`That file is not a usable saved game: ${why}.`);
  };
  if (!s || typeof s !== 'object') return bad('no game state');
  const isObject = (v: unknown) => !!v && typeof v === 'object';
  const isNumber = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
  const isSide = (v: unknown) => v === 'RU' || v === 'UA';
  if (!Array.isArray(s.units) || !isObject(s.control) || !Array.isArray(s.log)) bad('missing units, control or log');
  if (s.log.some((e: unknown) => typeof e !== 'string' && !(isObject(e) && typeof (e as LogEntry).text === 'string'))) bad('the war diary is damaged');
  if (!(s.day >= 1 && s.day <= LAST_DAY)) bad('the day is out of range');
  if (s.active !== 'RU' && s.active !== 'UA') bad('no active side');
  if (!Object.hasOwn(WEATHER_INFO, s.weather)) bad('the weather is unknown');
  if (!isNumber(s.rng) || !isNumber(s.initiative)) bad('the dice or the initiative are missing');
  if (!isObject(s.actionsLeft) || !isNumber(s.actionsLeft.RU) || !isNumber(s.actionsLeft.UA)) bad('the actions left are missing');
  if (!isObject(s.passed) || !isObject(s.stats)) bad('the day\'s record is missing');
  if (!isNumber(s.tdSpawned) || !isNumber(s.nextUnitNumber)) bad('the reinforcement record is missing');
  if (s.winner && !isSide(s.winner)) bad('the winner is unknown');
  const eventIds = new Set(EVENTS.map((e) => e.id));
  if (Array.isArray(s.events) && s.events.some((e) => !eventIds.has(e?.id) || !Array.isArray(e.results))) bad('it has an unknown event');
  if (s.decision && !(s.events ?? []).some((e) => e.id === s.decision!.eventId && EVENTS.find((d) => d.id === e.id)?.decision)) bad('it waits on an unknown decision');
  const ids = new Set(s.units.map((u) => u?.id));
  for (const open of [s.pending, s.activation]) {
    if (open && !(GRAPH.nodes.has(open.node) && Array.isArray(open.unitIds) && open.unitIds.every((id) => ids.has(id)))) bad('the action in progress is damaged');
  }
  for (const u of s.units) {
    if (!isObject(u) || !isSide(u.side) || ![u.attack, u.defence, u.mp, u.steps, u.maxSteps].every(isNumber)) bad('a unit is damaged');
    if (!GRAPH.nodes.has(u.node)) bad(`unit ${u.short ?? u.id} stands on unknown location "${u.node}" (saved on an older map?)`);
    if (!u.badge) bad('it was saved before unit insignia existed');
  }
  if (Object.values(s.control).some((v) => !isSide(v))) bad('a location has no owner');
  if (!Object.keys(s.control).some((id) => GRAPH.nodes.has(id))) bad('none of its locations are on this map');
}

/**
 * A save from before the map gained locations has no owner for them: each new
 * location goes to whoever held the nearest location the save does know.
 */
function fillNewLocations(s: GameState): void {
  const known = [...GRAPH.nodes.values()].filter((n) => n.id in s.control);
  for (const n of GRAPH.nodes.values()) {
    if (n.id in s.control) continue;
    let best = known[0];
    for (const k of known) if (Math.hypot(k.x - n.x, k.y - n.y) < Math.hypot(best.x - n.x, best.y - n.y)) best = k;
    s.control[n.id] = s.control[best.id];
  }
}
