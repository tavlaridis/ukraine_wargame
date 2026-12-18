import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { botAction } from './bot';
import { applyAction, newGame } from './game';
import { GRAPH } from './graph';
import { deserialiseGame } from './save';

describe('saves from before events existed', () => {
  it('keep events off for the rest of the war', () => {
    let s = deserialiseGame(readFileSync(new URL('./fixtures/east-pocket-day8.json', import.meta.url), 'utf8'));
    expect(s.options.events).toBe(false);
    expect(s.decision).toBeNull();
    let guard = 0;
    while (!s.winner && guard++ < 3000) s = applyAction(s, botAction(s));
    expect(s.events).toEqual([]);
  }, 60_000);
});

describe('combat retreats', () => {
  it('a unit driven back onto empty enemy-held ground takes it', () => {
    const s = newGame(3, { fog: false, cpu: null, events: false });
    const ru = s.units.filter((u) => u.side === 'RU' && u.node === 'khoiniki').slice(0, 2);
    const ua = s.units.find((u) => u.side === 'UA')!;
    // Overwhelming odds (the 4:1 and 6:1 columns always force a retreat) on a sturdy defender at Chernobyl,
    // whose every other way out is Russian-held and empty.
    for (const u of ru) u.attack = 99;
    ua.node = 'chernobyl';
    ua.maxSteps = ua.steps = 6;
    ua.dugIn = false;
    s.units = [...ru, ua];
    s.control.chernobyl = 'UA';
    const exits = GRAPH.neighbours('chernobyl').map((n) => n.id).filter((id) => id !== 'khoiniki');
    for (const id of exits) s.control[id] = 'RU';
    const after = applyAction(s, { type: 'attack', unitIds: ru.map((u) => u.id), target: 'chernobyl' });
    const moved = after.units.find((u) => u.id === ua.id)!;
    expect(after.lastCombat?.retreated).toBe(true);
    expect(exits).toContain(moved.node);
    expect(after.control[moved.node]).toBe('UA');
  });
});
