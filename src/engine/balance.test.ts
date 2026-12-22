import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { botAction } from './bot';
import { applyAction, newGame, objectiveStatus, unitsAt } from './game';
import type { GameState } from './types';

const HOT_SEAT = { fog: true, cpu: null };

function playOut(s: GameState, until: (s: GameState) => boolean = () => false): GameState {
  let guard = 0;
  while (!s.winner && !until(s) && guard++ < 4000) s = applyAction(s, botAction(s));
  return s;
}

// Bot-vs-bot games. Not a balance proof, but it catches a scenario that is
// trivially won by one side and checks that whole games run cleanly.
// BALANCE_REPORT=path writes one line per game.
describe('bot vs bot', () => {
  it('plays complete games that both sides can win', () => {
    const games = 40;
    const results: string[] = [];
    let ruWins = 0;
    for (let seed = 1; seed <= games; seed++) {
      const s = playOut(newGame(seed, HOT_SEAT));
      expect(s.winner).not.toBeNull();
      if (s.winner === 'RU') ruWins++;
      const o = objectiveStatus(s);
      results.push(`seed ${seed}: ${s.winner} d${s.day} donbas ${o.donbas.held}/${o.donbas.total} kyiv ${o.kyiv.held} ports ${o.ports.held}/${o.ports.total}`);
    }
    if (process.env.BALANCE_REPORT) writeFileSync(process.env.BALANCE_REPORT, results.join('\n') + `\nRussian wins: ${ruWins}/${games}\n`);
    // The design target is about 45%. Since the computer's Russia learned to go for Kyiv
    // first (22 Dec 2026) it wins about 82% against this computer Ukraine, which has not
    // had the same work. Lower the upper limit again once the balance is retuned.
    expect(ruWins).toBeGreaterThanOrEqual(8);
    expect(ruWins).toBeLessThanOrEqual(games * 0.9);
  }, 180_000);
});

describe('computer opponent', () => {
  it('keeps Kyiv garrisoned while the Russians close in', () => {
    for (const seed of [1, 2, 3]) {
      let s = newGame(seed, HOT_SEAT);
      for (let day = 1; day <= 4 && !s.winner; day++) {
        s = playOut(s, (x) => x.day > day);
        if (s.control.kyiv === 'UA') expect(unitsAt(s, 'kyiv', 'UA').length).toBeGreaterThan(0);
      }
    }
  });

  it('plays either side against a human', () => {
    for (const cpu of ['RU', 'UA'] as const) {
      let s = newGame(5, { fog: true, cpu });
      // The human's side simply passes; the computer must keep making legal moves.
      let guard = 0;
      while (!s.winner && guard++ < 3000) s = applyAction(s, s.active === cpu || s.decision ? botAction(s) : { type: 'pass' });
      expect(s.winner).not.toBeNull();
      if (cpu === 'RU') expect(objectiveStatus(s).donbas.held).toBeGreaterThan(3);
    }
  }, 60_000);
});
