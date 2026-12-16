import { describe, expect, it } from 'vitest';
import { botAction } from './bot';
import { applyAction, newGame } from './game';
import { buildReplay } from './replay';
import type { GameState } from './types';

function playOut(s: GameState): GameState {
  let guard = 0;
  while (!s.winner && guard++ < 5000) s = applyAction(s, botAction(s));
  return s;
}

describe('difficulty', () => {
  it('changes only the computer side’s daily actions', () => {
    const normal = newGame(1, { fog: true, cpu: 'UA' });
    const easy = newGame(1, { fog: true, cpu: 'UA', difficulty: 'easy' });
    const hard = newGame(1, { fog: true, cpu: 'UA', difficulty: 'hard' });
    expect(easy.actionsLeft.UA).toBe(Math.max(1, normal.actionsLeft.UA - 1));
    expect(hard.actionsLeft.UA).toBe(normal.actionsLeft.UA + 1);
    expect(easy.actionsLeft.RU).toBe(normal.actionsLeft.RU);
    expect(hard.actionsLeft.RU).toBe(normal.actionsLeft.RU);
    const ruCpu = newGame(1, { fog: true, cpu: 'RU', difficulty: 'hard' });
    expect(ruCpu.actionsLeft.RU).toBe(normal.actionsLeft.RU + 1);
  });

  it('is ignored in two-player games', () => {
    const plain = newGame(1, { fog: true, cpu: null });
    const hard = newGame(1, { fog: true, cpu: null, difficulty: 'hard' });
    expect(hard.actionsLeft).toEqual(plain.actionsLeft);
    expect(botAction(hard)).toEqual(botAction(plain));
  });

  it('normal play is unchanged by naming the difficulty', () => {
    const a = playOut(newGame(3, { fog: true, cpu: 'UA' }));
    const b = playOut(newGame(3, { fog: true, cpu: 'UA', difficulty: 'normal' }));
    expect(b.history).toEqual(a.history);
  }, 60_000);

  it('easy and hard games play to the end, deterministically, and replay', () => {
    for (const difficulty of ['easy', 'hard'] as const) {
      for (const cpu of ['RU', 'UA'] as const) {
        const a = playOut(newGame(11, { fog: true, cpu, difficulty }));
        const b = playOut(newGame(11, { fog: true, cpu, difficulty }));
        expect(a.winner).not.toBeNull();
        expect(b.history).toEqual(a.history);
        const frames = buildReplay(a);
        expect(frames).not.toBeNull();
        expect(frames![frames!.length - 1].state.winner).toBe(a.winner);
      }
    }
  }, 120_000);
});
