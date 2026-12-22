import { GAME_MAP, formatMap, parseMap } from '../data/map';
import type { GameMap } from '../engine/types';
import { readStored, writeStored } from './storage';

// The map editor's draft, kept in the browser. A draft remembers which built-in
// map it was started from, so a draft made before the game's map changed is
// offered as an old draft instead of quietly replacing the new map.

const DRAFT_KEY = 'ukraine-wargame-map-draft';
const OLD_DRAFT_KEY = 'ukraine-wargame-map-draft-old';

/** A short fingerprint of a map. */
function fingerprint(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

const BUILT_IN = formatMap(GAME_MAP);
const BASE = fingerprint(BUILT_IN);

export type ReadDraft = { kind: 'none' } | { kind: 'current' | 'old'; map: GameMap };

/** Reads a stored draft and says whether it belongs to the built-in map of today. */
export function readDraft(raw: string | null): ReadDraft {
  if (!raw) return { kind: 'none' };
  try {
    const data = JSON.parse(raw) as { base?: string; map?: unknown };
    // Drafts from before the fingerprint are a bare map: there is no telling which map they came from.
    const map = parseMap(data.map ?? data);
    if (formatMap(map) === BUILT_IN) return { kind: 'none' };
    return { kind: data.base === BASE ? 'current' : 'old', map };
  } catch {
    return { kind: 'none' };
  }
}

/** The map to open the editor with, and a draft from an older map if one is kept. */
export function openDraft(): { map: GameMap; old: GameMap | null } {
  const raw = readStored(DRAFT_KEY);
  const draft = readDraft(raw);
  if (draft.kind === 'old' && writeStored(OLD_DRAFT_KEY, raw)) writeStored(DRAFT_KEY, null);
  const kept = draft.kind === 'old' ? draft : readDraft(readStored(OLD_DRAFT_KEY));
  return {
    map: draft.kind === 'current' ? draft.map : structuredClone(GAME_MAP),
    old: kept.kind === 'none' ? null : kept.map,
  };
}

/** What to store for a map being edited: nothing while it is the built-in map. */
export function draftText(map: GameMap): string | null {
  return formatMap(map) === BUILT_IN ? null : JSON.stringify({ base: BASE, map });
}

/** Keeps the draft. False if the browser refused to store it. */
export const saveDraft = (map: GameMap): boolean => writeStored(DRAFT_KEY, draftText(map));

export const dropOldDraft = () => writeStored(OLD_DRAFT_KEY, null);
