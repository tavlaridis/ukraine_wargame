import { other, sideName } from '../engine/game';
import type { Action, GameState, Side } from '../engine/types';

/** An announcement that a side is to act, shown as a banner over the map. */
export interface TurnCue {
  side: Side;
  title: string;
  detail: string;
}

/** Whether a side has nothing more to do today. */
function doneForToday(state: GameState, side: Side): boolean {
  return state.passed[side] || state.actionsLeft[side] <= 0;
}

/** "3 actions left", plus why the turns are not simply alternating, if they aren't. */
export function turnDetail(state: GameState): string {
  const n = state.actionsLeft[state.active];
  const parts = [`${n} action${n === 1 ? '' : 's'} left`];
  const opponent = other(state.active);
  if (state.seized === state.active) parts.push('acting twice in a row');
  else if (doneForToday(state, opponent)) parts.push(`${sideName(opponent)} is done for today`);
  return parts.join(' · ');
}

export function cueFor(state: GameState, title = `${sideName(state.active)}'s turn`): TurnCue {
  return { side: state.active, title, detail: turnDetail(state) };
}

/**
 * What to announce after an action in a two-player game: the turn changing hands,
 * or a side that seized the moment starting its second action. Null when the same
 * side simply carries on. New days are announced by the hand-over screen instead.
 */
export function cueAfter(before: GameState, action: Action, next: GameState): TurnCue | null {
  if (next.options.cpu || next.winner || next.day !== before.day) return null;
  if (next.active !== before.active) return cueFor(next);
  if (action.type !== 'seize' && before.seized === before.active && !next.seized) return cueFor(next, `${sideName(next.active)} again`);
  return null;
}
