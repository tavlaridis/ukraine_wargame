import { describe, expect, it } from 'vitest';
import { applyAction, attackTargets, canDigIn, newGame, pursuersOf, reachableNodes, retreatTargets, unitsAt } from './game';
import { PURSUIT_HIT_ROLL } from './rules';
import type { GameState, Side } from './types';

const ids = (s: GameState, node: string, side: Side) => unitsAt(s, node, side).map((u) => u.id);

/** Both sides pass until the next dawn. */
function endDay(s: GameState): GameState {
  const day = s.day;
  while (s.day === day && !s.winner) s = applyAction(s, { type: 'pass' });
  return s;
}

/** Day 1, Ukraine to act (Russia passes its first action). */
function uaTurn(): GameState {
  const s = applyAction(newGame(1, { fog: false, cpu: null }), { type: 'pass' });
  expect(s.active).toBe('UA');
  return s;
}

describe('digging in', () => {
  it('is a free order that takes a full day to take effect', () => {
    let s = uaTurn();
    const kyiv = ids(s, 'kyiv', 'UA');
    const actions = s.actionsLeft.UA;
    s = applyAction(s, { type: 'digIn', unitIds: kyiv });
    // No action spent, still Ukraine's turn, units can still act.
    expect(s.actionsLeft.UA).toBe(actions);
    expect(s.active).toBe('UA');
    expect(canDigIn(s, kyiv)).toEqual([]);
    s = endDay(s);
    expect(s.day).toBe(2);
    // (Mobilised Territorial Defence may have joined them since.)
    const dug = () => s.units.filter((u) => kyiv.includes(u.id));
    expect(dug().every((u) => !u.dugIn && u.digInDay === 1)).toBe(true);
    s = endDay(s);
    expect(dug().every((u) => u.dugIn && u.digInDay === undefined)).toBe(true);
  });

  it('is lost by moving, and moving cancels digging', () => {
    let s = uaTurn();
    const [id] = ids(s, 'kyiv', 'UA');
    s = applyAction(s, { type: 'digIn', unitIds: [id] });
    const to = [...reachableNodes(s, [id]).keys()][0];
    s = applyAction(s, { type: 'move', unitIds: [id], to });
    if (s.pending) s = applyAction(s, { type: 'endActivation' });
    const u = s.units.find((x) => x.id === id)!;
    expect(u.digInDay).toBeUndefined();
    s = endDay(endDay(s));
    expect(s.units.find((x) => x.id === id)!.dugIn).toBe(false);
  });

  it('is lost by attacking but not by defending, even with losses', () => {
    let found = false;
    for (let seed = 1; seed <= 60 && !found; seed++) {
      let s = newGame(seed, { fog: false, cpu: null });
      for (const u of s.units) u.dugIn = true;
      const attackers = ids(s, 'belgorod', 'RU');
      if (!attackTargets(s, attackers).includes('kharkiv')) continue;
      s = applyAction(s, { type: 'attack', unitIds: attackers, target: 'kharkiv' });
      const c = s.lastCombat!;
      for (const u of s.units.filter((x) => attackers.includes(x.id))) expect(u.dugIn).toBe(false);
      if (c.defenderLosses > 0 && !c.retreated && !c.captured) {
        expect(unitsAt(s, 'kharkiv', 'UA').every((u) => u.dugIn)).toBe(true);
        found = true;
      }
    }
    expect(found).toBe(true);
  });
});

describe('retreat', () => {
  it('pulls units next to the enemy back one road, for an action', () => {
    let s = uaTurn();
    const kharkiv = ids(s, 'kharkiv', 'UA');
    const targets = retreatTargets(s, kharkiv);
    expect(targets.length).toBeGreaterThan(0);
    for (const t of targets) {
      expect(s.control[t]).toBe('UA');
      expect(unitsAt(s, t, 'RU').length).toBe(0);
    }
    const actions = s.actionsLeft.UA;
    s.units.filter((u) => kharkiv.includes(u.id)).forEach((u) => (u.dugIn = true));
    s = applyAction(s, { type: 'retreat', unitIds: kharkiv, to: targets[0] });
    expect(s.actionsLeft.UA).toBe(actions - 1);
    for (const id of kharkiv) {
      const u = s.units.find((x) => x.id === id);
      if (!u) continue; // destroyed by the free hits
      expect(u.node).toBe(targets[0]);
      expect(u.dugIn).toBe(false);
      expect(u.acted).toBe(true);
    }
  });

  it('draws a free hit from every enemy location next door', () => {
    let seen = 0;
    for (let seed = 1; seed <= 12; seed++) {
      let s = applyAction(newGame(seed, { fog: false, cpu: null }), { type: 'pass' });
      const kharkiv = ids(s, 'kharkiv', 'UA');
      const pursuers = pursuersOf(s, 'kharkiv', 'UA');
      expect(pursuers.length).toBeGreaterThan(0);
      const stepsBefore = s.units.filter((u) => kharkiv.includes(u.id)).reduce((n, u) => n + u.steps, 0);
      s = applyAction(s, { type: 'retreat', unitIds: kharkiv, to: retreatTargets(s, kharkiv)[0] });
      const c = s.lastCombat!;
      expect(c.kind).toBe('retreat');
      expect(c.attackerSide).toBe('UA'); // the retreating side
      expect(c.target).toBe('kharkiv');
      expect(c.pursuitRolls).toHaveLength(pursuers.length);
      const hits = c.pursuitRolls!.filter((r) => r >= PURSUIT_HIT_ROLL).length;
      expect(c.attackerLosses).toBe(hits);
      expect(c.steps!.filter((x) => x.kind === 'roll')).toHaveLength(pursuers.length);
      expect(c.steps!.filter((x) => x.kind === 'loss')).toHaveLength(Math.min(hits, stepsBefore));
      const stepsAfter = s.units.filter((u) => kharkiv.includes(u.id)).reduce((n, u) => n + u.steps, 0);
      expect(stepsBefore - stepsAfter).toBe(hits);
      if (hits > 0) seen++;
    }
    // Over a dozen games, at least one retreat is caught.
    expect(seen).toBeGreaterThan(0);
  });

  it('also applies to an ordinary move out of contact, but not to moves away from the front', () => {
    let s = uaTurn();
    const kharkiv = ids(s, 'kharkiv', 'UA');
    const dest = [...reachableNodes(s, kharkiv).keys()][0];
    const rng = s.rng;
    const moved = applyAction(s, { type: 'move', unitIds: kharkiv, to: dest });
    expect(moved.lastCombat?.kind).toBe('retreat');
    expect(moved.rng).not.toBe(rng);

    const rear = s.units.find((u) => u.side === 'UA' && pursuersOf(s, u.node, 'UA').length === 0 && reachableNodes(s, [u.id]).size > 0)!;
    const quiet = applyAction(s, { type: 'move', unitIds: [rear.id], to: [...reachableNodes(s, [rear.id]).keys()][0] });
    expect(quiet.lastCombat).toBeNull();
    expect(quiet.rng).toBe(s.rng);
  });

  it('is not offered away from the enemy', () => {
    const s = uaTurn();
    expect(retreatTargets(s, ids(s, 'lviv', 'UA'))).toEqual([]);
  });
});
