// Saving and loading games as JSON files.
import { GRAPH } from './graph';
import { LAST_DAY } from './rules';
import type { GameState } from './types';

export const SAVE_FORMAT = 'fourteen-days-save';
export const SAVE_VERSION = 2;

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
  return state as GameState;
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
  for (const id of GRAPH.nodes.keys()) if (!(id in s.control)) bad(`location "${id}" is missing (saved on an older map?)`);
}
