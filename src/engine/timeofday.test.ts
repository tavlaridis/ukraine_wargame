import { describe, expect, it } from 'vitest';
import { applyAction, DAWN_HOUR, DUSK_HOUR, newGame, timeOfDay } from './game';

describe('time of day', () => {
  it('starts each day at dawn', () => {
    const s = newGame(1, { fog: false, cpu: null });
    expect(timeOfDay(s)).toBe(DAWN_HOUR);
  });

  it('moves forward as actions are spent and passes jump ahead', () => {
    let s = newGame(1, { fog: false, cpu: null });
    const total = s.actionsAtDawn!.RU + s.actionsAtDawn!.UA;
    // Russia passes: all its actions are given up, so time moves on by that share.
    s = applyAction(s, { type: 'pass' });
    const ruShare = (DUSK_HOUR - DAWN_HOUR) * (s.actionsAtDawn!.RU / total);
    expect(timeOfDay(s)).toBeCloseTo(DAWN_HOUR + ruShare);
    // Ukraine passes too: dusk falls and the next day starts at dawn.
    s = applyAction(s, { type: 'pass' });
    expect(s.day).toBe(2);
    expect(timeOfDay(s)).toBe(DAWN_HOUR);
  });

  it('copes with saves made before the time of day existed', () => {
    const s = newGame(1, { fog: false, cpu: null });
    delete s.actionsAtDawn;
    expect(timeOfDay(s)).toBe(DAWN_HOUR);
  });
});
