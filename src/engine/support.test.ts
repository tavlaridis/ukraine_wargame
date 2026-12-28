import { describe, expect, it } from 'vitest';
import { REINFORCEMENTS } from '../data/units';
import { applyAction, expectedArrivals, newGame, previewCombat, unitsAt } from './game';
import { SUPPORT, WESTERN_AID_DAY } from './rules';
import { deserialiseGame, serialiseGame } from './save';
import { supportWeight } from './support';
import type { GameState, Side } from './types';

const OPTIONS = { fog: false, cpu: null, events: false };
const pass = (s: GameState) => applyAction(s, { type: 'pass' });
const nextDay = (s: GameState) => pass(pass(s));

/** One unit of `side` next to an empty enemy city, with the turn, about to walk in. */
function walkIn(side: Side, from: string, city: string, support: number): GameState {
  const s = newGame(3, OPTIONS);
  const u = s.units.find((x) => x.side === side && x.type !== 'airborne')!;
  s.units = [u];
  u.node = from;
  u.mp = 8;
  s.control[from] = side;
  s.control[city] = side === 'RU' ? 'UA' : 'RU';
  s.support = support;
  s.active = side;
  return applyAction(s, { type: 'move', unitIds: [u.id], to: city });
}

describe('Western support', () => {
  it('counts Ukrainian cities outside the Donbas, major ones double', () => {
    expect(supportWeight('kharkiv')).toBe(SUPPORT.majorCity);
    expect(supportWeight('chernihiv')).toBe(SUPPORT.city);
    for (const id of ['kramatorsk', 'donetsk', 'irpin']) expect(supportWeight(id)).toBe(0);
  });

  it('falls when a city is lost and rises when it is retaken', () => {
    const lost = walkIn('RU', 'brovary', 'kyiv', 6);
    expect(lost.support).toBe(6 - SUPPORT.majorCity);
    expect(lost.log.some((e) => e.text.includes('Kyiv is lost: Western support falls to 4. It is now wavering.'))).toBe(true);
    expect(walkIn('UA', 'brovary', 'kyiv', 4).support).toBe(6);
  });

  it('never leaves the track', () => {
    expect(walkIn('RU', 'brovary', 'kyiv', 1).support).toBe(0);
    expect(walkIn('UA', 'brovary', 'kyiv', SUPPORT.max).support).toBe(SUPPORT.max);
  });

  it('recovers at dusk only if no city fell that day', () => {
    const s = newGame(3, OPTIONS);
    expect(nextDay(s).support).toBe(SUPPORT.start + SUPPORT.quietDay);
    const lost = nextDay(walkIn('RU', 'brovary', 'kyiv', 6));
    expect(lost.support).toBe(4);
    expect(nextDay(lost).support).toBe(5);
  });

  it('falls only so far in one day, and a retaken city does not win back more than the day cost', () => {
    let s = newGame(3, OPTIONS);
    const u = s.units.find((x) => x.side === 'RU' && x.type === 'motor')!;
    s.units = [u];
    s.stats.support = { dawn: 6, change: -3 };
    s.support = 6 - SUPPORT.dailyFall;
    u.node = 'brovary';
    s.control.brovary = 'RU';
    s = applyAction(s, { type: 'move', unitIds: [u.id], to: 'kyiv' });
    expect(s.control.kyiv).toBe('RU');
    expect(s.support).toBe(6 - SUPPORT.dailyFall);
    expect(s.stats.support!.change).toBe(-3 - SUPPORT.majorCity);
  });

  it('rises on a day a Russian unit is destroyed, even if a city fell', () => {
    const s = newGame(3, OPTIONS);
    s.stats.ruUnitsLost = 1;
    s.stats.supportCityLost = true;
    expect(nextDay(s).support).toBe(SUPPORT.start + SUPPORT.victoryDay);
  });

  it('gives Ukraine an action when strong and takes one when fading', () => {
    const actions = (support: number) => {
      const s = newGame(3, OPTIONS);
      s.support = support;
      return nextDay(s).actionsLeft.UA;
    };
    expect(actions(9) - actions(5)).toBe(1);
    expect(actions(5) - actions(0)).toBe(1);
  });

  it('leaves Ukraine short of ammunition below steady, once the pre-war stocks are gone', () => {
    const column = (support: number, day: number) => {
      const s = newGame(3, OPTIONS);
      s.support = support;
      s.day = day;
      const u = unitsAt(s, 'belgorod', 'RU').find((x) => x.type !== 'armour')!;
      return previewCombat(s, [u.id], 'kharkiv').modifiers.some((m) => m.startsWith('Ukraine short of ammunition'));
    };
    expect(column(SUPPORT.steadyFrom - 1, SUPPORT.shortageFirstDay)).toBe(true);
    expect(column(SUPPORT.steadyFrom - 1, SUPPORT.shortageFirstDay - 1)).toBe(false);
    expect(column(SUPPORT.steadyFrom, SUPPORT.shortageFirstDay)).toBe(false);
  });

  it('sends brigades a step short while it is below steady, and says so the day before', () => {
    for (const support of [SUPPORT.steadyFrom - 2, SUPPORT.steadyFrom]) {
      const s = newGame(3, OPTIONS);
      s.day = 4;
      s.support = support;
      const missing = support < SUPPORT.steadyFrom ? 1 : 0;
      const forecast = expectedArrivals(s).find((a) => a.unit.short === '80 AAB')!;
      expect(forecast.missing ?? 0).toBe(missing);
      const u = nextDay(s).units.find((x) => x.short === '80 AAB')!;
      expect(u.maxSteps - u.steps).toBe(missing);
      expect(u.maxSteps).toBe(REINFORCEMENTS.find((r) => r.unit.short === '80 AAB')!.unit.steps);
    }
  });

  it('gives worn units steps back by level, but not to encircled ones', () => {
    const restored = (support: number, cutOff = false) => {
      const s = newGame(3, OPTIONS);
      s.units = s.units.filter((u) => u.side === 'UA').slice(0, 2);
      for (const u of s.units) Object.assign(u, { node: 'kyiv', steps: 1, maxSteps: 4 });
      if (cutOff) for (const id of Object.keys(s.control)) if (id !== 'kyiv') s.control[id] = 'RU';
      s.day = SUPPORT.aidFirstDay - 1;
      s.support = support;
      const ids = s.units.map((u) => u.id);
      return nextDay(s).units.filter((u) => ids.includes(u.id)).reduce((n, u) => n + u.steps - 1, 0);
    };
    expect(restored(9)).toBe(SUPPORT.aid.strong);
    expect(restored(SUPPORT.steadyFrom)).toBe(SUPPORT.aid.steady);
    expect(restored(2)).toBe(0);
    expect(restored(9, true)).toBe(0);
  });

  it('stops Territorial Defence and the anti-tank edge once it is fading', () => {
    const at = (support: number) => {
      const s = newGame(3, OPTIONS);
      s.support = support;
      return s;
    };
    // One quiet day lifts it by one, so 1 is still fading at dawn and 2 is not.
    expect(nextDay(at(1)).tdSpawned).toBe(0);
    expect(expectedArrivals(at(1)).some((a) => a.territorial)).toBe(false);
    expect(nextDay(at(2)).tdSpawned).toBeGreaterThan(0);
    expect(expectedArrivals(at(2)).some((a) => a.territorial)).toBe(true);

    const blunted = (support: number) => {
      const s = at(support);
      s.day = WESTERN_AID_DAY;
      const tank = unitsAt(s, 'belgorod', 'RU').find((u) => u.type === 'armour')!;
      return previewCombat(s, [tank.id], 'kharkiv').modifiers.some((m) => m.startsWith('Western anti-tank'));
    };
    expect(blunted(SUPPORT.waveringFrom)).toBe(true);
    expect(blunted(SUPPORT.waveringFrom - 1)).toBe(false);
  });

  it('stays off in games saved before it existed', () => {
    const old = newGame(3, OPTIONS);
    delete old.support;
    const s = deserialiseGame(serialiseGame(old));
    expect(s.support).toBeUndefined();
    expect(s.options.support).toBe(false);
    expect(newGame(3, s.options).support).toBeUndefined();
    expect(nextDay(s).tdSpawned).toBeGreaterThan(0);
  });
});
