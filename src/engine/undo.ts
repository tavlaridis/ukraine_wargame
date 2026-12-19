// Undo for hot-seat play. A player may take back their own actions until the
// other side acts, but never an action that rolled dice (attacks, or the end
// of the day's weather roll) or that showed them enemy units they could not
// see before. So undo can fix a misclick but can never be used to reroll a
// combat or to scout under fog of war.
import { sideName, visibleEnemyIds } from './game';
import type { Action, GameState, Side } from './types';

export interface UndoEntry {
  /** The state before the action. */
  state: GameState;
  side: Side;
  label: string;
}

/** Why an action cannot be undone, or null if it can. */
export function undoBlocker(before: GameState, action: Action, after: GameState): string | null {
  if (action.type === 'attack') return 'attacks cannot be undone';
  if (action.type === 'decide') return 'decisions cannot be undone';
  if (after.rng !== before.rng) return 'dice were rolled';
  if (after.day !== before.day || after.winner) return 'the day has ended';
  const side = before.active;
  const seenBefore = visibleEnemyIds(before, side);
  for (const id of visibleEnemyIds(after, side)) if (!seenBefore.has(id)) return 'it revealed enemy units';
  return null;
}

function label(action: Action): string {
  switch (action.type) {
    case 'move':
      return 'move';
    case 'airdrop':
      return 'air assault';
    case 'demolish':
      return 'bridge demolition';
    case 'repair':
      return 'pontoon bridge';
    case 'digIn':
      return 'dig-in order';
    case 'retreat':
      return 'retreat';
    case 'endActivation':
      return "decision not to attack";
    case 'finishStack':
      return 'stack order';
    case 'seize':
      return 'seized moment';
    case 'pass':
      return 'pass';
    default:
      return 'action';
  }
}

/**
 * The undo stack after an action. Entries only ever belong to the side that
 * acted last: once the other side acts, the earlier actions are locked in.
 */
export function recordUndo(stack: UndoEntry[], before: GameState, action: Action, after: GameState): UndoEntry[] {
  const cpu = before.options.cpu;
  if (cpu && before.active === cpu) {
    // Against the computer, its quiet replies (no dice, nothing new shown to the
    // human) do not lock in the human's moves: undoing a move also takes back
    // the computer's reply, which it will play the same way again.
    const human = cpu === 'RU' ? 'UA' : 'RU';
    if (action.type === 'attack' || action.type === 'decide' || after.rng !== before.rng || after.day !== before.day || after.winner) return [];
    const seenBefore = visibleEnemyIds(before, human);
    for (const id of visibleEnemyIds(after, human)) if (!seenBefore.has(id)) return [];
    return stack;
  }
  if (undoBlocker(before, action, after)) return [];
  const side = before.active;
  const kept = stack.length && stack[stack.length - 1].side === side ? stack : [];
  return [...kept, { state: before, side, label: `${sideName(side)}'s ${label(action)}` }];
}
