import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { COAST_PLAN_CHANCE, REPLAN_DAY, botAction, ruOpeningPlan, ruPlan, urgency } from './bot';
import { applyAction, newGame } from './game';
import { deserialiseGame } from './save';
import { playAgainstHoldWest } from './testing/holdWest';

// Angelo's hard-difficulty game (CPU Russia): by day 9 a dozen Russian
// divisions sat east of Kyiv at Brovary and behind it. A dug-in Kyiv could only
// be attacked at 1:3 from there and Brovary was full, so the bot found nothing
// worth doing and passed with actions left on days 13 and 14.
describe('computer Russia in front of a city it cannot storm', () => {
  const final = deserialiseGame(readFileSync(new URL('./fixtures/kyiv-stall-day14.json', import.meta.url), 'utf8'));

  it('still uses its actions instead of passing', () => {
    let s = newGame(final.seed, final.options);
    let checked = 0;
    for (const a of final.history) {
      // Every point where the old bot passed with actions left.
      if (a.type === 'pass' && s.active === 'RU' && s.actionsLeft.RU > 0) {
        expect(botAction(s).type).not.toBe('pass');
        checked++;
      }
      s = applyAction(s, a);
    }
    expect(checked).toBeGreaterThan(0);
  });
});

describe("computer Russia's plan", () => {
  it('goes for the coast in about a third of games, and keeps that plan through the first week', () => {
    let coast = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const s = newGame(seed, { fog: true, cpu: 'RU' });
      if (ruPlan(s) === 'coast') coast++;
      expect(ruPlan({ ...s, day: REPLAN_DAY - 1, rng: 12345 })).toBe(ruPlan(s));
    }
    expect(coast).toBeGreaterThan(400 * COAST_PLAN_CHANCE * 0.75);
    expect(coast).toBeLessThan(400 * COAST_PLAN_CHANCE * 1.25);
  });

  const kyivGame = () => {
    let seed = 1;
    while (ruOpeningPlan(newGame(seed)) !== 'kyiv') seed++;
    return newGame(seed, { fog: true, cpu: 'RU' });
  };
  /** Russian units on every road into Kyiv except those listed. */
  const surround = (s: ReturnType<typeof newGame>, open: string[] = []) => {
    const ru = s.units.filter((u) => u.side === 'RU');
    const ring = ['hostomel', 'irpin', 'vasylkiv', 'brovary'].filter((n) => !open.includes(n));
    ring.forEach((n, i) => (ru[i].node = n));
    return s;
  };

  it('turns to the coast after a week if Kyiv is not surrounded, and only then', () => {
    expect(ruPlan({ ...kyivGame(), day: REPLAN_DAY - 1 })).toBe('kyiv');
    expect(ruPlan({ ...kyivGame(), day: REPLAN_DAY })).toBe('coast');
    expect(ruPlan({ ...surround(kyivGame(), ['irpin']), day: REPLAN_DAY })).toBe('coast');
    expect(ruPlan({ ...surround(kyivGame()), day: REPLAN_DAY })).toBe('kyiv');
    const taken = kyivGame();
    taken.control.kyiv = 'RU';
    expect(ruPlan({ ...taken, day: REPLAN_DAY })).toBe('kyiv');
  });

  // Holding western Kyiv used to beat it: Russia won 3 of these 16 games.
  it('copes with a Ukraine that masses on the west side of Kyiv', () => {
    let wins = 0;
    for (let seed = 201; seed <= 216; seed++) if (playAgainstHoldWest(newGame(seed, { fog: true, cpu: 'RU' })).winner === 'RU') wins++;
    expect(wins).toBeGreaterThanOrEqual(8);
  }, 120_000);

  it('presses harder as the last days run out', () => {
    const s = newGame(1, { fog: true, cpu: 'RU' });
    expect(urgency({ ...s, day: 7 })).toBe(0);
    expect(urgency({ ...s, day: 8 })).toBeGreaterThan(0);
    expect(urgency({ ...s, day: 14 })).toBe(1);
  });
});
