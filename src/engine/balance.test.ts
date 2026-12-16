import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { botAction } from './bot';
import { applyAction, newGame, objectiveStatus } from './game';

// Bot-vs-bot games. Not a balance proof, but it catches a scenario that is
// trivially won by one side and checks that whole games run cleanly.
describe('bot vs bot', () => {
  it('plays complete games', () => {
    const results: string[] = [];
    let ruWins = 0;
    for (let seed = 1; seed <= 40; seed++) {
      let s = newGame(seed);
      let guard = 0;
      while (!s.winner && guard++ < 3000) s = applyAction(s, botAction(s));
      expect(s.winner).not.toBeNull();
      if (s.winner === 'RU') ruWins++;
      const o = objectiveStatus(s);
      results.push(`${s.winner} d${s.day} donbas ${o.donbas.held}/${o.donbas.total} kyiv ${o.kyiv.held} ports ${o.ports.held}/${o.ports.total}`);
    }
    if (process.env.BALANCE_REPORT) writeFileSync(process.env.BALANCE_REPORT, results.join('\n') + `\nRussian wins: ${ruWins}/40\n`);
  });
});
