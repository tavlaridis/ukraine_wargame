// Replays a finished game from its seed and recorded actions. The engine is
// deterministic, so the same actions always produce the same game.
import { applyAction, newGame } from './game';
import type { Action, GameState } from './types';

export interface ReplayFrame {
  state: GameState;
  /** The action that led to this frame (null for the opening position). */
  action: Action | null;
  /** Log entries written by that action, as [from, to) indexes into the final log. */
  logFrom: number;
  logTo: number;
}

export function buildReplay(final: GameState): ReplayFrame[] | null {
  if (final.noReplay) return null;
  let s = newGame(final.seed, final.options);
  const frames: ReplayFrame[] = [{ state: strip(s), action: null, logFrom: 0, logTo: s.log.length }];
  for (const action of final.history) {
    const from = s.log.length;
    s = applyAction(s, action);
    frames.push({ state: strip(s), action, logFrom: from, logTo: s.log.length });
  }
  // Guard against saves whose history does not match (edited files, old versions).
  if (s.rng !== final.rng || s.day !== final.day || s.log.length !== final.log.length) return null;
  return frames;
}

/** Keep replay frames small: the board needs units and control, not the log. */
const strip = (s: GameState): GameState => ({ ...s, log: [], history: [] });
