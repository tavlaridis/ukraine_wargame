import { describe, expect, it } from 'vitest';
import { applyAction, attackTargets, newGame, previewCombat } from './game';
import { CRT_COLUMNS, INITIATIVE_PUSH_COLUMNS } from './rules';
import type { GameState } from './types';

const fresh = () => newGame(1, { fog: false, cpu: null });

/** A Russian stack next to the enemy on day 1, with an attack target. */
function firstAttack(s: GameState): { ids: string[]; target: string } {
  for (const u of s.units) {
    if (u.side !== 'RU') continue;
    const ids = s.units.filter((x) => x.side === 'RU' && x.node === u.node).map((x) => x.id);
    const targets = attackTargets(s, ids);
    for (const target of targets) {
      // Pick an attack that is not already on the top column, so the push shows.
      if (previewCombat(s, ids, target).column < CRT_COLUMNS.length - 1) return { ids, target };
    }
  }
  throw new Error('no attack on day 1');
}

describe('spending initiative', () => {
  it('pushing an attack adds a column and moves the track one step toward the enemy', () => {
    const s = fresh();
    expect(s.initiative).toBe(3);
    const { ids, target } = firstAttack(s);
    const plain = previewCombat(s, ids, target);
    const pushed = previewCombat(s, ids, target, true);
    expect(pushed.column).toBe(Math.min(plain.column + INITIATIVE_PUSH_COLUMNS, CRT_COLUMNS.length - 1));
    expect(pushed.modifiers.some((m) => m.includes('Initiative'))).toBe(true);
    const after = applyAction(s, { type: 'attack', unitIds: ids, target, push: true });
    expect(after.initiative).toBe(2);
    expect(after.lastCombat?.modifiers.some((m) => m.includes('Initiative'))).toBe(true);
  });

  it('only the side holding the initiative can spend it', () => {
    let s = fresh();
    s = applyAction(s, { type: 'pass' });
    expect(s.active).toBe('UA');
    expect(() => applyAction(s, { type: 'seize' })).toThrow(/initiative/);
  });

  it('seizing the moment gives two actions in a row', () => {
    let s = fresh();
    s = applyAction(s, { type: 'seize' });
    expect(s.initiative).toBe(2);
    expect(s.active).toBe('RU');
    expect(() => applyAction(s, { type: 'seize' })).toThrow();
    const { ids, target } = firstAttack(s);
    s = applyAction(s, { type: 'attack', unitIds: ids, target });
    // Still Russia's turn: the seized action was the first of two.
    expect(s.active).toBe('RU');
    expect(s.seized).toBeNull();
    s = applyAction(s, { type: 'pass' });
    expect(s.active).toBe('UA');
  });

});
