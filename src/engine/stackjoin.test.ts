import { describe, expect, it } from 'vitest';
import { GRAPH } from './graph';
import { applyAction, movePlans, newGame, unitsAt } from './game';
import { DUG_IN_MOVE_PENALTY } from './rules';
import type { GameState } from './types';

describe('climbing out of the trenches', () => {
  it('costs dug-in units MP on the move that leaves', () => {
    const s = newGame(1, { fog: false, cpu: null });
    const u = unitsAt(s, 'belgorod', 'RU')[0];
    const fresh = movePlans(s, [u.id]);
    const anyPlan = [...fresh.values()][0];
    expect(anyPlan.mp).toBe(u.mp);
    expect(anyPlan.dugInPenalty).toBeUndefined();
    u.dugIn = true;
    const dug = movePlans(s, [u.id]);
    const plan = [...dug.values()][0];
    expect(plan.mp).toBe(u.mp - DUG_IN_MOVE_PENALTY);
    expect(plan.dugInPenalty).toBe(DUG_IN_MOVE_PENALTY);
    for (const [id, p] of dug) expect(p.cost).toBeLessThanOrEqual(u.mp - DUG_IN_MOVE_PENALTY), expect(fresh.has(id)).toBe(true);
  });

  it('is set by the slowest unit, so a dug-in unit only slows the stack if it ends up slowest', () => {
    const s = newGame(1, { fog: false, cpu: null });
    const units = unitsAt(s, 'belgorod', 'RU');
    const slow = Math.min(...units.map((u) => u.mp));
    const fastest = units.reduce((a, b) => (b.mp > a.mp ? b : a));
    if (fastest.mp - DUG_IN_MOVE_PENALTY < slow) return;
    fastest.dugIn = true;
    const plan = [...movePlans(s, units.map((u) => u.id)).values()][0];
    expect(plan.mp).toBe(slow);
    expect(plan.dugInPenalty).toBeUndefined();
  });
});

/**
 * A Russian unit waits next to the enemy at `front`; another stack moves in
 * from a neighbouring Russian location. Returns the state after the move.
 */
function moveIntoOccupiedFront(): { s: GameState; waiting: string; movers: string[] } | null {
  for (let seed = 1; seed <= 20; seed++) {
    let s = newGame(seed, { fog: false, cpu: null });
    for (const front of ['belgorod', ...GRAPH.nodes.keys()]) {
      const here = unitsAt(s, front, 'RU');
      if (here.length < 2) continue;
      const enemyNext = GRAPH.neighbours(front).some((n) => unitsAt(s, n.id, 'UA').length > 0);
      if (!enemyNext) continue;
      // Send all but one unit to a quiet Russian neighbour, then bring them back.
      const back = GRAPH.neighbours(front).find(
        (n) => s.control[n.id] === 'RU' && unitsAt(s, n.id, 'RU').length === 0 && !GRAPH.neighbours(n.id).some((m) => unitsAt(s, m.id, 'UA').length > 0),
      );
      if (!back) continue;
      const [stay, ...go] = here;
      for (const u of go) u.node = back.id;
      const movers = go.map((u) => u.id);
      if (!movePlans(s, movers).has(front)) continue;
      s = applyAction(s, { type: 'move', unitIds: movers, to: front });
      if (!s.pending) continue;
      return { s, waiting: stay.id, movers };
    }
  }
  return null;
}

describe('moving into a location next to the enemy', () => {
  it('lets the units already there join the follow-up attack', () => {
    const setup = moveIntoOccupiedFront();
    expect(setup).not.toBeNull();
    const { s, waiting, movers } = setup!;
    expect(s.pending!.unitIds).toEqual(expect.arrayContaining([...movers, waiting]));
    const target = GRAPH.neighbours(s.pending!.node).find((n) => unitsAt(s, n.id, 'UA').length > 0)!.id;
    const actions = s.actionsLeft.RU;
    const after = applyAction(s, { type: 'attack', unitIds: [...movers, waiting], target });
    const w = after.units.find((u) => u.id === waiting);
    if (w) expect(w.acted).toBe(true);
    // Joining costs no extra action.
    expect(after.actionsLeft.RU).toBe(actions);
  });

  it('lets the player leave the waiting units out', () => {
    const { s, waiting, movers } = moveIntoOccupiedFront()!;
    const target = GRAPH.neighbours(s.pending!.node).find((n) => unitsAt(s, n.id, 'UA').length > 0)!.id;
    const after = applyAction(s, { type: 'attack', unitIds: movers, target });
    const w = after.units.find((u) => u.id === waiting)!;
    expect(w.acted).toBe(false);
  });

  it('does not let units from elsewhere join', () => {
    const { s, movers } = moveIntoOccupiedFront()!;
    const outsider = s.units.find((u) => u.side === 'RU' && u.node !== s.pending!.node)!;
    const target = GRAPH.neighbours(s.pending!.node).find((n) => unitsAt(s, n.id, 'UA').length > 0)!.id;
    expect(() => applyAction(s, { type: 'attack', unitIds: [...movers, outsider.id], target })).toThrow();
  });
});
