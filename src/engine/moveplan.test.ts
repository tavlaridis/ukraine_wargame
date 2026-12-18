import { describe, expect, it } from 'vitest';
import { movePlans, newGame, reachableNodes } from './game';
import { EDGE_COST } from './rules';
import type { GameState } from './types';

/** Every unit's move plans, for checks that should hold on any of them. */
function allPlans(s: GameState) {
  return s.units.filter((u) => u.side === s.active && !u.acted).map((u) => movePlans(s, [u.id]));
}

describe('move plans (costs shown on reachable locations)', () => {
  it('reach the same places by the same routes as reachableNodes', () => {
    const s = newGame(3);
    for (const u of s.units.slice(0, 40)) {
      const plans = movePlans(s, [u.id]);
      expect(new Map([...plans].map(([id, p]) => [id, p.path]))).toEqual(reachableNodes(s, [u.id]));
    }
  });

  it('add up their road costs and stay within the units’ MP', () => {
    const s = newGame(3);
    for (const plans of allPlans(s)) {
      for (const p of plans.values()) {
        expect(p.legs.reduce((a, l) => a + l.cost, 0)).toBe(p.cost);
        expect(p.cost).toBeLessThanOrEqual(p.mp);
        expect(p.legs.length).toBe(p.path.length - 1);
      }
    }
  });

  it('explain the rain surcharge on roads and crossings', () => {
    const s: GameState = { ...newGame(3), weather: 'rain' };
    const legs = allPlans(s).flatMap((m) => [...m.values()].flatMap((p) => p.legs));
    const wet = legs.filter((l) => l.type === 'road' || l.type === 'crossing');
    expect(wet.length).toBeGreaterThan(0);
    for (const l of wet) {
      expect(l.cost).toBe(EDGE_COST[l.type] + 1);
      expect(l.notes).toContain('+1 rain');
    }
    for (const l of legs.filter((l) => l.type === 'highway')) expect(l.notes).toEqual([]);
  });
});
