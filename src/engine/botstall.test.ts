import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { botAction } from './bot';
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
