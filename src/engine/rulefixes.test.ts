import { describe, expect, it } from 'vitest';
import { REINFORCEMENTS, TERRITORIAL_DEFENCE } from '../data/units';
import { applyAction, attackTargets, expectedArrivals, inflictLosses, logFor, newGame, spawnTerritorial, unitsAt } from './game';
import { GRAPH } from './graph';
import { deserialiseGame, serialiseGame } from './save';
import type { GameState, Side, Unit } from './types';

const HOT_SEAT = { fog: true, cpu: null, events: false };
const inUkraine = (from: string) => GRAPH.neighbours(from).find((n) => !GRAPH.has(n.id, 'foreign'))!.id;
/** A game cut down to one unit a side, standing at these locations, with `active` to act. */
function duel(ruAt: string, uaAt: string, active: Side): { s: GameState; ru: Unit; ua: Unit } {
  const s = newGame(3, HOT_SEAT);
  const ru = s.units.find((u) => u.side === 'RU')!;
  const ua = s.units.find((u) => u.side === 'UA')!;
  s.units = [ru, ua];
  ru.node = ruAt;
  ua.node = uaAt;
  for (const n of GRAPH.nodes.values()) s.control[n.id] = n.tags.includes('foreign') ? 'RU' : 'UA';
  s.control[ruAt] = 'RU';
  s.active = active;
  return { s, ru, ua };
}
const pass = (s: GameState) => applyAction(s, { type: 'pass' });
/** Both sides pass, so the next day dawns. */
const nextDay = (s: GameState) => pass(pass(s));

describe('land closed to Ukraine', () => {
  it('cannot be attacked by Ukraine, though Russia can attack out of it', () => {
    const front = inUkraine('belgorod');
    const { s, ru, ua } = duel('belgorod', front, 'UA');
    expect(attackTargets(s, [ua.id])).toEqual([]);
    expect(() => applyAction(s, { type: 'attack', unitIds: [ua.id], target: 'belgorod' })).toThrow();
    expect(attackTargets(s, [ru.id])).toEqual([front]);
  });

  it('offers no attack to a unit that moves up to the border', () => {
    const front = inUkraine('belgorod');
    const { s, ua } = duel('belgorod', front, 'UA');
    ua.node = GRAPH.neighbours(front).find((n) => !GRAPH.has(n.id, 'foreign') && !GRAPH.neighbours(n.id).some((m) => m.id === 'belgorod'))!.id;
    expect(applyAction(s, { type: 'move', unitIds: [ua.id], to: front }).pending).toBeNull();
  });
});

describe('losses', () => {
  it('reports the steps really lost, not the number on the results table', () => {
    const { s, ru, ua } = duel('irpin', 'makariv', 'RU');
    ru.attack = 999;
    ua.steps = ua.maxSteps = 1;
    s.control.irpin = 'RU';
    s.logistics = 8;
    // Supply is not the point here: give Russia a clear road from the border.
    for (const n of GRAPH.nodes.values()) if (n.id !== 'makariv' && !GRAPH.has(n.id, 'supply_ua')) s.control[n.id] = 'RU';
    let table = 0;
    for (let rng = 1; rng <= 20; rng++) {
      const c = applyAction({ ...s, rng }, { type: 'attack', unitIds: [ru.id], target: 'makariv' }).lastCombat!;
      table = Math.max(table, c.columnResults![c.roll - 1][1]);
      expect(c.defenderLosses).toBe(1);
      expect(c.captured).toBe(true);
    }
    expect(table).toBeGreaterThan(1);
  });

  it('away from battle, name a destroyed unit only to a side that can see it', () => {
    const { s, ru } = duel('irpin', 'odesa', 'RU');
    s.day = 3;
    s.weather = 'overcast';
    s.control.odesa = 'UA';
    for (const id of ['irpin', ...GRAPH.neighbours('irpin').map((n) => n.id)]) s.control[id] = 'RU';
    ru.steps = 1;
    inflictLosses(s, [ru], 1);
    const text = `${ru.name} is destroyed.`;
    expect(logFor(s, 'RU').map((e) => e.text)).toContain(text);
    expect(logFor(s, 'UA').map((e) => e.text)).not.toContain(text);
  });
});

describe('arrivals', () => {
  it('are forecast where they really enter, on every day of a quiet war', () => {
    let s = newGame(1, HOT_SEAT);
    while (s.day < 14) {
      const expected = expectedArrivals(s).map((a) => `${a.unit.name} @ ${a.node}`);
      const before = new Set(s.units.map((u) => u.id));
      s = nextDay(s);
      expect(s.units.filter((u) => !before.has(u.id)).map((u) => `${u.name} @ ${u.node}`)).toEqual(expected);
    }
  });

  it('forecast without changing the game', () => {
    const s = newGame(1, HOT_SEAT);
    const copy = structuredClone(s);
    expectedArrivals(s);
    expect(s).toEqual(copy);
  });

  it('a Territorial Defence brigade whose city is full waits for room', () => {
    const s = nextDay(newGame(1, HOT_SEAT));
    const first = TERRITORIAL_DEFENCE[0];
    expect(REINFORCEMENTS.filter((r) => r.day === 2 && r.node === first.node)).toHaveLength(2);
    expect(s.units.some((u) => u.name === first.name)).toBe(false);
    expect(s.tdWaiting).toContain(0);
    const gone = unitsAt(s, first.node)[0].id;
    s.units = s.units.filter((u) => u.id !== gone);
    expect(spawnTerritorial(s)?.name).toBe(first.name);
    expect(s.tdWaiting).not.toContain(0);
  });

  it('a Territorial Defence brigade whose city has fallen is lost', () => {
    const s = newGame(1, HOT_SEAT);
    s.control[TERRITORIAL_DEFENCE[0].node] = 'RU';
    expect(spawnTerritorial(s)?.name).toBe(TERRITORIAL_DEFENCE[1].name);
    expect(s.tdWaiting).toEqual([]);
  });
});

describe('damaged saves', () => {
  const damage: [string, (s: Record<string, any>) => void][] = [
    ['no actions left', (s) => delete s.actionsLeft],
    ['unknown weather', (s) => (s.weather = 'snow')],
    ['inherited name as weather', (s) => (s.weather = 'toString')],
    ['unknown event', (s) => (s.events = [{ day: 1, id: 'zzz', results: [] }])],
    ['decision without an event', (s) => (s.decision = { eventId: 'irpin_dam', side: 'UA', resume: 'RU' })],
    ['no control', (s) => (s.control = null)],
    ['owner that is no side', (s) => (s.control.kyiv = 'XX')],
    ['unit without strength', (s) => delete s.units[0].steps],
    ['null unit', (s) => (s.units[0] = null)],
    ['pending action elsewhere', (s) => (s.pending = { node: 'atlantis', unitIds: [] })],
    ['broken diary', (s) => (s.log = [null])],
  ];
  it.each(damage)('are refused with a readable reason: %s', (_, harm) => {
    const s = structuredClone(newGame(3)) as unknown as Record<string, any>;
    harm(s);
    expect(() => deserialiseGame(serialiseGame(s as unknown as GameState))).toThrow(/not a usable saved game/);
  });

  it('drop a last battle that cannot be drawn', () => {
    const s = newGame(3);
    s.lastCombat = { target: 'atlantis' } as never;
    expect(deserialiseGame(serialiseGame(s)).lastCombat).toBeNull();
  });
});
