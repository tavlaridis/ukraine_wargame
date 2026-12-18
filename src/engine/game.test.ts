import { describe, expect, it } from 'vitest';
import { GAME_MAP } from '../data/map';
import {
  airdropTargets,
  applyAction,
  attackTargets,
  canActivate,
  checkVictory,
  inSupply,
  logisticsCost,
  newGame,
  previewCombat,
  reachableNodes,
  suppliedNodes,
  unitsAt,
} from './game';
import { GRAPH } from './graph';
import { STACK_LIMIT } from './rules';
import type { Action, GameState, Unit } from './types';

const ids = (us: Unit[]) => us.map((u) => u.id);
const getUnit = (s: GameState, id: string) => s.units.find((u) => u.id === id)!;

describe('setup', () => {
  it('places every unit on a real node within stacking limits', () => {
    const s = newGame(1);
    for (const u of s.units) expect(GRAPH.nodes.has(u.node)).toBe(true);
    for (const n of GAME_MAP.nodes) expect(unitsAt(s, n.id).length).toBeLessThanOrEqual(STACK_LIMIT);
  });

  it('starts on day 1 with Russia holding +3 initiative and 9 actions (7 + opening strike) against 4', () => {
    const s = newGame(1);
    expect(s.day).toBe(1);
    expect(s.active).toBe('RU');
    expect(s.actionsLeft).toEqual({ RU: 9, UA: 4 });
  });

  it('every node is connected', () => {
    const seen = new Set(['kyiv']);
    const q = ['kyiv'];
    while (q.length) for (const n of GRAPH.neighbours(q.shift()!)) if (!seen.has(n.id)) seen.add(n.id), q.push(n.id);
    expect(seen.size).toBe(GAME_MAP.nodes.length);
  });
});

describe('movement', () => {
  it('lets the Belarus group drive down the Chernobyl road but stops in enemy zones of control', () => {
    const s = newGame(1);
    const group = unitsAt(s, 'khoiniki', 'RU').filter((u) => u.type === 'mech');
    const reach = reachableNodes(s, ids(group));
    expect(reach.has('chernobyl')).toBe(true);
    expect(reach.has('ivankiv')).toBe(true);
    // Kyiv is garrisoned, so it can never be a move destination.
    expect(reach.has('kyiv')).toBe(false);
  });

  it('keeps Ukrainian units out of Russia and Belarus', () => {
    const s = newGame(1);
    const kharkiv = unitsAt(s, 'kharkiv', 'UA');
    const reach = reachableNodes(s, ids(kharkiv));
    expect([...reach.keys()].some((id) => GRAPH.has(id, 'foreign'))).toBe(false);
  });

  it('alternates actions between the sides', () => {
    let s = newGame(1);
    const group = unitsAt(s, 'khoiniki', 'RU').filter((u) => u.type === 'mech');
    s = applyAction(s, { type: 'move', unitIds: ids(group), to: 'chernobyl' });
    expect(s.actionsLeft.RU).toBe(8);
    // The rest of the stack may still go elsewhere, so Russia keeps the turn.
    expect(s.active).toBe('RU');
    s = applyAction(s, { type: 'finishStack' });
    expect(s.actionsLeft.RU).toBe(8);
    expect(s.active).toBe('UA');
  });

  it('lets a stack split and move in different directions for one action', () => {
    let s = newGame(1);
    const stack = unitsAt(s, 'khoiniki', 'RU');
    const [first, ...rest] = stack;
    s = applyAction(s, { type: 'move', unitIds: [first.id], to: 'chernobyl' });
    expect(s.actionsLeft.RU).toBe(8);
    expect(s.activation).toEqual({ node: 'khoiniki', unitIds: ids(rest) });
    expect(s.active).toBe('RU');
    // Units elsewhere must wait until the stack is done.
    const other = s.units.find((u) => u.side === 'RU' && u.node !== 'khoiniki' && u.node !== 'chernobyl')!;
    expect(canActivate(s, [other.id])).toMatch(/Finish with the stack/);
    // The second unit goes another way at no extra cost.
    const next = rest[0];
    const dest = [...reachableNodes(s, [next.id]).keys()].find((n) => n !== 'chernobyl' && n !== 'khoiniki')!;
    s = applyAction(s, { type: 'move', unitIds: [next.id], to: dest });
    if (s.pending) s = applyAction(s, { type: 'endActivation' });
    expect(s.actionsLeft.RU).toBe(8);
    expect(getUnit(s, first.id).node).toBe('chernobyl');
    expect(getUnit(s, next.id).node).toBe(dest);
    if (rest.length > 1) {
      expect(s.activation?.unitIds).toEqual(ids(rest.slice(1)));
      s = applyAction(s, { type: 'finishStack' });
    }
    expect(s.activation).toBeNull();
    expect(s.active).toBe('UA');
  });

  it('closes the stack once its last unit has moved', () => {
    let s = newGame(1);
    const stack = unitsAt(s, 'khoiniki', 'RU');
    for (const u of stack) {
      const dest = [...reachableNodes(s, [u.id]).keys()].find((n) => n !== 'khoiniki')!;
      s = applyAction(s, { type: 'move', unitIds: [u.id], to: dest });
      if (s.pending) s = applyAction(s, { type: 'endActivation' });
    }
    expect(s.actionsLeft.RU).toBe(8);
    expect(s.activation).toBeNull();
    expect(s.active).toBe('UA');
  });
});

describe('air assault', () => {
  it('can drop the 76th on Hostomel on day 1', () => {
    let s = newGame(1);
    const vdv = unitsAt(s, 'khoiniki', 'RU').find((u) => u.type === 'airborne')!;
    expect(airdropTargets(s, vdv.id)).toContain('hostomel');
    s = applyAction(s, { type: 'airdrop', unitId: vdv.id, to: 'hostomel' });
    expect(s.control.hostomel).toBe('RU');
    // Kyiv is adjacent, so the paratroopers may attack straight away.
    expect(s.pending?.unitIds).toEqual([vdv.id]);
    expect(attackTargets(s, [vdv.id])).toContain('kyiv');
  });
});

describe('combat', () => {
  it('applies city, crossing and air modifiers', () => {
    let s = newGame(1);
    const vdv = unitsAt(s, 'khoiniki', 'RU').find((u) => u.type === 'airborne')!;
    s = applyAction(s, { type: 'airdrop', unitId: vdv.id, to: 'hostomel' });
    const p = previewCombat(s, [vdv.id], 'kyiv');
    expect(p.modifiers).toContain('Major city: defence ×2');
    expect(p.modifiers).toContain('River crossing: defence ×1.5');
    expect(p.modifiers).toContain('Air support: +1 column');
  });

  it('never lets a long-odds attack shift defenders out of a city', () => {
    for (let seed = 1; seed <= 40; seed++) {
      let s = newGame(seed);
      const vdv = unitsAt(s, 'khoiniki', 'RU').find((u) => u.type === 'airborne')!;
      s = applyAction(s, { type: 'airdrop', unitId: vdv.id, to: 'hostomel' });
      s = applyAction(s, { type: 'attack', unitIds: [vdv.id], target: 'kyiv' });
      expect(s.control.kyiv).toBe('UA');
      expect(s.lastCombat?.retreated).toBe(false);
    }
  });

  it('is deterministic for a given seed', () => {
    const run = () => {
      let s = newGame(42);
      const vdv = unitsAt(s, 'khoiniki', 'RU').find((u) => u.type === 'airborne')!;
      s = applyAction(s, { type: 'airdrop', unitId: vdv.id, to: 'hostomel' });
      s = applyAction(s, { type: 'attack', unitIds: [vdv.id], target: 'kyiv' });
      return s.lastCombat;
    };
    expect(run()).toEqual(run());
  });

  it('records the battle roll by roll for the battle screen', () => {
    for (let seed = 1; seed <= 30; seed++) {
      let s = newGame(seed);
      const ids = unitsAt(s, 'donetsk', 'RU').map((u) => u.id);
      const before = s.units.filter((u) => u.node === 'volnovakha' || ids.includes(u.id)).map((u) => ({ ...u }));
      s = applyAction(s, { type: 'attack', unitIds: ids, target: 'volnovakha' });
      const c = s.lastCombat!;
      expect(c.kind).toBe('attack');
      expect(c.steps![0]).toMatchObject({ kind: 'roll', value: c.roll });
      expect(c.attackers!.map((u) => u.id)).toEqual(ids);
      expect(c.columnResults).toHaveLength(6);
      // Every step lost appears as one 'loss' line, and the last one per unit matches the outcome.
      const losses = c.steps!.filter((x) => x.kind === 'loss');
      for (const u of before) {
        const mine = losses.filter((x) => x.kind === 'loss' && x.unitId === u.id);
        const after = s.units.find((x) => x.id === u.id)?.steps ?? 0;
        expect(mine.length).toBe(u.steps - after);
      }
      expect(c.steps!.filter((x) => x.kind === 'retreat').length > 0).toBe(c.retreated);
    }
  });
});

describe('supply', () => {
  it('starts with every unit in supply', () => {
    const s = newGame(1);
    for (const u of s.units) expect(inSupply(s, u)).toBe(true);
  });

  it('is blocked by Ukrainian-held cities and opens once they fall', () => {
    const s = newGame(1);
    expect(suppliedNodes(s, 'RU').has('voznesensk')).toBe(false);
    s.control.kherson = 'RU';
    s.control.mykolaiv = 'RU';
    s.units = s.units.filter((u) => u.node !== 'kherson' && u.node !== 'mykolaiv');
    expect(suppliedNodes(s, 'RU').has('voznesensk')).toBe(true);
  });
});

describe('victory', () => {
  it('Russia wins with Kyiv plus all of the Donbas', () => {
    const s = newGame(1);
    for (const n of GAME_MAP.nodes) if (n.tags.includes('donbas') || n.id === 'kyiv') s.control[n.id] = 'RU';
    expect(checkVictory(s)?.side).toBe('RU');
  });

  it('Kyiv alone is not enough', () => {
    const s = newGame(1);
    s.control.kyiv = 'RU';
    expect(checkVictory(s)).toBeNull();
  });

  it('Russia wins by cutting the coastline plus the Donbas', () => {
    const s = newGame(1);
    for (const n of GAME_MAP.nodes) if (n.tags.includes('donbas') || n.tags.includes('port')) s.control[n.id] = 'RU';
    expect(checkVictory(s)?.side).toBe('RU');
  });
});

/** A random but legal player, used to check that full games always finish. */
export function randomAction(s: GameState, rnd: () => number): Action {
  if (s.decision) return { type: 'decide', option: rnd() < 0.5 ? 0 : 1 };
  if (s.pending) {
    const targets = attackTargets(s, s.pending.unitIds).filter((t) => logisticsCost(s.active, t) <= s.logistics);
    if (targets.length && rnd() < 0.7) {
      return { type: 'attack', unitIds: s.pending.unitIds, target: targets[Math.floor(rnd() * targets.length)] };
    }
    return { type: 'endActivation' };
  }
  const supplied = suppliedNodes(s, s.active);
  const ready = s.units.filter((u) => u.side === s.active && !u.acted);
  const byNode = new Map<string, Unit[]>();
  for (const u of ready) byNode.set(u.node, [...(byNode.get(u.node) ?? []), u]);
  const stacks = [...byNode.values()];
  for (let tries = 0; tries < 10 && stacks.length; tries++) {
    const stack = stacks[Math.floor(rnd() * stacks.length)];
    const unitIds = ids(stack);
    const targets = attackTargets(s, unitIds).filter((t) => logisticsCost(s.active, t) <= s.logistics);
    if (targets.length && supplied.has(stack[0].node) && rnd() < 0.6) {
      return { type: 'attack', unitIds, target: targets[Math.floor(rnd() * targets.length)] };
    }
    const reach = [...reachableNodes(s, unitIds).keys()];
    if (reach.length) return { type: 'move', unitIds, to: reach[Math.floor(rnd() * reach.length)] };
  }
  return { type: 'pass' };
}

describe('full games', () => {
  it('random legal play always reaches a winner within 14 days', () => {
    for (let seed = 1; seed <= 30; seed++) {
      let s = newGame(seed);
      let r = seed * 7919;
      const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);
      let steps = 0;
      while (!s.winner) {
        s = applyAction(s, randomAction(s, rnd));
        expect(++steps).toBeLessThan(2000);
        for (const n of GAME_MAP.nodes) {
          expect(unitsAt(s, n.id, 'RU').length).toBeLessThanOrEqual(STACK_LIMIT);
          expect(unitsAt(s, n.id, 'UA').length).toBeLessThanOrEqual(STACK_LIMIT);
          // The two sides never share a node.
          expect(unitsAt(s, n.id, 'RU').length && unitsAt(s, n.id, 'UA').length).toBeFalsy();
        }
      }
      expect(s.day).toBeLessThanOrEqual(14);
    }
  }, 30_000);
});
