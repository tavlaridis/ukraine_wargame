import { describe, expect, it } from 'vitest';
import { botAction } from './bot';
import { applyAction, newGame } from './game';
import { GRAPH } from './graph';
import { buildReport, placePoints, rateResult } from './report';
import type { GameState } from './types';

function playOut(seed: number): GameState {
  let s = newGame(seed, { fog: true, cpu: null });
  let guard = 0;
  while (!s.winner && guard++ < 4000) s = applyAction(s, botAction(s));
  return s;
}

describe('end-of-game report', () => {
  it('is only built once the game is over', () => {
    expect(buildReport(newGame(1))).toBeNull();
  });

  it('rebuilds the war from the replay and scores both sides', () => {
    const final = playOut(3);
    const r = buildReport(final)!;
    expect(r.complete).toBe(true);
    expect(r.winner).toBe(final.winner);
    for (const side of ['RU', 'UA'] as const) {
      expect(r.score[side].total).toBe(r.score[side].lines.reduce((a, l) => a + l.points, 0));
      expect(r.tally[side].attacksWon).toBeLessThanOrEqual(r.tally[side].attacks);
      expect(r.honours[side].length).toBeLessThanOrEqual(3);
    }
    // One snapshot for the start and one for each day played.
    expect(r.timeline.map((d) => d.day)).toEqual(Array.from({ length: final.day + 1 }, (_, i) => i));
    expect(r.timeline.at(-1)!.strength.RU).toBe(final.units.filter((u) => u.side === 'RU').reduce((a, u) => a + u.steps, 0));
    // Losses in the tally match the destroyed-unit events.
    const destroyed = r.events.filter((e) => e.kind === 'destroyed').length;
    expect(destroyed).toBe(r.tally.RU.unitsDestroyed + r.tally.UA.unitsDestroyed);
    expect(r.score.RU.lines[1].points).toBe(r.tally.UA.stepsLost);
  }, 30_000);

  it('still scores a game saved without a replay', () => {
    const final = { ...playOut(3), noReplay: true };
    const r = buildReport(final)!;
    expect(r.complete).toBe(false);
    expect(r.events).toEqual([]);
    expect(r.score.RU.total).toBeGreaterThan(0);
  }, 30_000);

  it('rates by how far the winner outscores the loser', () => {
    const s = (ru: number, ua: number) => ({ RU: { total: ru, lines: [] }, UA: { total: ua, lines: [] } });
    expect(rateResult('RU', s(100, 40))).toBe('Decisive Russian victory');
    expect(rateResult('UA', s(70, 80))).toBe('Ukrainian victory');
    expect(rateResult('UA', s(90, 80))).toBe('Marginal Ukrainian victory');
  });

  it('values Kyiv above any other place', () => {
    const kyiv = GRAPH.node('kyiv');
    for (const n of GRAPH.nodes.values()) if (n !== kyiv) expect(placePoints(n)).toBeLessThan(placePoints(kyiv));
  });
});
