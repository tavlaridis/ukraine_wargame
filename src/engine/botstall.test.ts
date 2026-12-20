import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { COAST_PLAN_CHANCE, botAction, ruPlan, urgency } from './bot';
import { applyAction, newGame } from './game';
import { deserialiseGame } from './save';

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
  it('goes for the coast in about a third of games and keeps its plan all game', () => {
    let coast = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const s = newGame(seed, { fog: true, cpu: 'RU' });
      if (ruPlan(s) === 'coast') coast++;
      expect(ruPlan({ ...s, day: 9, rng: 12345 })).toBe(ruPlan(s));
    }
    expect(coast).toBeGreaterThan(400 * COAST_PLAN_CHANCE * 0.75);
    expect(coast).toBeLessThan(400 * COAST_PLAN_CHANCE * 1.25);
  });

  it('presses harder as the last days run out', () => {
    const s = newGame(1, { fog: true, cpu: 'RU' });
    expect(urgency({ ...s, day: 7 })).toBe(0);
    expect(urgency({ ...s, day: 8 })).toBeGreaterThan(0);
    expect(urgency({ ...s, day: 14 })).toBe(1);
  });
});
