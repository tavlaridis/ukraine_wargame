import { describe, expect, it } from 'vitest';
import { botAction } from './bot';
import { EVENTS, eventDef } from './events';
import { applyAction, logFor, newGame, previewCombat, unitsAt } from './game';
import type { GameState } from './types';

const HOT_SEAT = { fog: false, cpu: null };

/** Both sides pass until the given day dawns (decisions answered with option 0). */
function passTo(s: GameState, day: number, option = 0): GameState {
  let guard = 0;
  while (s.day < day && !s.winner && guard++ < 200) s = applyAction(s, s.decision ? { type: 'decide', option } : { type: 'pass' });
  return s;
}

describe('events', () => {
  it('have unique ids, and random ones are split evenly between the sides', () => {
    expect(new Set(EVENTS.map((e) => e.id)).size).toBe(EVENTS.length);
    const random = EVENTS.filter((e) => e.kind === 'random');
    expect(random.filter((e) => e.favours === 'RU').length).toBe(random.filter((e) => e.favours === 'UA').length);
    for (const e of EVENTS) if (e.kind === 'historical') expect(e.day).toBeGreaterThanOrEqual(1);
  });

  it('fire on their day, once, and never when switched off', () => {
    const on = passTo(newGame(7, HOT_SEAT), 3);
    expect(on.events!.some((e) => e.id === 'snake_island' && e.day === 2)).toBe(true);
    expect(on.events!.filter((e) => e.id === 'snake_island')).toHaveLength(1);
    const off = passTo(newGame(7, { ...HOT_SEAT, events: false }), 5);
    expect(off.events).toEqual([]);
  });

  it('keep combat dice apart: the same seed rolls the same weather with events on or off', () => {
    const on = passTo(newGame(11, HOT_SEAT), 8);
    const off = passTo(newGame(11, { ...HOT_SEAT, events: false }), 8);
    expect(on.weather).toBe(off.weather);
    expect(on.rng).toBe(off.rng);
  });

  it('a decision holds the day until answered, then the turn order carries on', () => {
    let s = passTo(newGame(3, HOT_SEAT), 3);
    expect(s.decision?.eventId).toBe('irpin_dam');
    expect(s.active).toBe('UA');
    const resume = s.decision!.resume;
    expect(() => applyAction(s, { type: 'pass' })).toThrow(/event/);
    const uaBefore = s.actionsLeft.UA;
    s = applyAction(s, { type: 'decide', option: 0 });
    expect(s.decision).toBeNull();
    expect(s.active).toBe(resume);
    expect(s.actionsLeft.UA).toBe(Math.max(1, uaBefore - 1));
    expect(s.events!.find((e) => e.id === 'irpin_dam')!.choice).toBe(0);
    expect(s.modifiers!.some((m) => m.kind === 'column' && m.into?.includes('kyiv'))).toBe(true);
  });

  it('the flooded Irpin costs Russian attacks on Kyiv from Hostomel a column', () => {
    let s = passTo(newGame(3, HOT_SEAT), 3);
    s = applyAction(s, { type: 'decide', option: 0 });
    // Put a Russian stack in Hostomel to check the odds.
    const ru = s.units.filter((u) => u.side === 'RU').slice(0, 2);
    for (const u of ru) u.node = 'hostomel';
    s.control.hostomel = 'RU';
    for (const u of unitsAt(s, 'hostomel', 'UA')) u.node = 'kyiv';
    const flooded = previewCombat(s, ru.map((u) => u.id), 'kyiv');
    const dry = previewCombat({ ...s, modifiers: [] }, ru.map((u) => u.id), 'kyiv');
    expect(flooded.modifiers).toContain('Flooded Irpin: −1 column');
    expect(dry.column - flooded.column).toBeLessThanOrEqual(1);
    expect(flooded.column).toBeLessThanOrEqual(dry.column);
  });

  it('the computer answers decisions and keeps playing', () => {
    let s = newGame(3, { fog: true, cpu: 'UA' });
    let guard = 0;
    while (!s.winner && guard++ < 3000) s = applyAction(s, s.active === 'UA' || s.decision ? botAction(s) : { type: 'pass' });
    expect(s.winner).not.toBeNull();
    const dam = s.events!.find((e) => e.id === 'irpin_dam');
    expect(dam?.choice).toBe(0);
    expect(eventDef('irpin_dam').decision!.options[0].label).toMatch(/dam/);
  }, 30_000);
});

describe('events under fog of war', () => {
  it('hide units the other side cannot see, in the popup record and the war diary', () => {
    let checked = 0;
    for (let seed = 1; seed <= 40 && checked < 3; seed++) {
      const s = passTo(newGame(seed, { fog: true, cpu: null }), 14);
      for (const e of s.events ?? []) {
        for (const [i, m] of Object.entries(e.masked ?? {})) {
          const full = e.results[Number(i)];
          const enemy = logFor(s, m.from).map((l) => l.text);
          expect(enemy).not.toContain(full);
          expect(enemy).toContain(m.text);
          const own = logFor(s, m.from === 'RU' ? 'UA' : 'RU').map((l) => l.text);
          expect(own).toContain(full);
          expect(own).not.toContain(m.text);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('show everything when fog is off', () => {
    const s = passTo(newGame(5, HOT_SEAT), 14);
    expect((s.events ?? []).every((e) => !e.masked)).toBe(true);
  });
});
