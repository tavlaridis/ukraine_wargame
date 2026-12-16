import { describe, expect, it } from 'vitest';
import { applyAction, arrivalNode, newGame, unitsAt } from './game';
import { deserialiseGame, serialiseGame } from './save';

describe('save files', () => {
  it('round-trips a game in progress', () => {
    let s = newGame(7);
    const group = unitsAt(s, 'khoiniki', 'RU').filter((u) => u.type === 'mech');
    s = applyAction(s, { type: 'move', unitIds: group.map((u) => u.id), to: 'chernobyl' });
    expect(deserialiseGame(serialiseGame(s))).toEqual(s);
  });

  it('accepts a bare state (the browser autosave of milestone 1 style)', () => {
    const s = newGame(3);
    expect(deserialiseGame(JSON.stringify(s)).day).toBe(1);
  });

  it('rejects files that do not fit the current map', () => {
    const s = newGame(3);
    s.units[0].node = 'atlantis';
    expect(() => deserialiseGame(serialiseGame(s))).toThrow(/unknown location "atlantis"/);
    expect(() => deserialiseGame('not json')).toThrow(/not valid JSON/);
    expect(() => deserialiseGame('{"hello":1}')).toThrow(/not a usable saved game/);
  });
});

describe('reinforcement arrival', () => {
  it('uses the planned location when it is open', () => {
    expect(arrivalNode(newGame(1), 'UA', 'rivne')).toBe('rivne');
  });

  it('falls back to the nearest open depot when the planned location is lost', () => {
    const s = newGame(1);
    s.control.khmelnytskyi = 'RU';
    const n = arrivalNode(s, 'UA', 'khmelnytskyi');
    expect(n).not.toBeNull();
    expect(n).not.toBe('khmelnytskyi');
    expect(s.control[n!]).toBe('UA');
  });
});
