// Saving and loading games as JSON files.
import { GRAPH } from './graph';
import { DEMOLITION_CHARGES, LAST_DAY, LOGISTICS_MAX } from './rules';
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
  fillNewLocations(s);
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
  if (!Array.isArray(s.units) || typeof s.control !== 'object' || !Array.isArray(s.log)) bad('missing units, control or log');
  if (!(s.day >= 1 && s.day <= LAST_DAY)) bad('the day is out of range');
  if (s.active !== 'RU' && s.active !== 'UA') bad('no active side');
  for (const u of s.units) {
    if (!GRAPH.nodes.has(u.node)) bad(`unit ${u.short ?? u.id} stands on unknown location "${u.node}" (saved on an older map?)`);
    if (!u.badge) bad('it was saved before unit insignia existed');
  }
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
