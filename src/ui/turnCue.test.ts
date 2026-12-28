import { describe, expect, it } from 'vitest';
import { applyAction, newGame, other } from '../engine/game';
import type { GameState } from '../engine/types';
import { cueAfter, turnDetail } from './turnCue';

const start = (cpu: GameState['options']['cpu'] = null) => newGame(1, { fog: false, cpu, events: false });

describe('turn announcements', () => {
  it('announces the other side when the turn changes hands', () => {
    const before = start();
    const next = applyAction(before, { type: 'pass' });
    expect(next.active).toBe(other(before.active));
    const cue = cueAfter(before, { type: 'pass' }, next);
    expect(cue?.side).toBe(next.active);
    expect(cue?.detail).toContain('is done for today');
  });

  it('stays quiet against the computer and at a new day', () => {
    const cpuGame = start('UA');
    expect(cueAfter(cpuGame, { type: 'pass' }, applyAction(cpuGame, { type: 'pass' }))).toBeNull();
    const dusk = applyAction(start(), { type: 'pass' });
    const dawn = applyAction(dusk, { type: 'pass' });
    expect(dawn.day).toBe(dusk.day + 1);
    expect(cueAfter(dusk, { type: 'pass' }, dawn)).toBeNull();
  });

  it('says so when a side that seized the moment acts again', () => {
    const s = start();
    const before: GameState = { ...s, seized: s.active };
    expect(turnDetail(before)).toContain('acting twice');
    expect(cueAfter(before, { type: 'pass' }, { ...s, seized: null })?.title).toMatch(/again$/);
    expect(cueAfter(s, { type: 'seize' }, before)).toBeNull();
  });

  it('counts a single action in the singular', () => {
    const s = start();
    expect(turnDetail({ ...s, actionsLeft: { RU: 1, UA: 1 } })).toBe('1 action left');
  });
});
