import { describe, expect, it } from 'vitest';
import { botAction } from './bot';
import {
  applyAction,
  demolishTargets,
  edgeKey,
  links,
  logFor,
  logisticsCost,
  newGame,
  reachableNodes,
  repairTargets,
  suppliedNodes,
  unitsAt,
  visibleNodes,
} from './game';
import { GRAPH } from './graph';
import { buildReplay } from './replay';
import { DEMOLITION_CHARGES, LOGISTICS_DAILY, LOGISTICS_MAX } from './rules';
import { deserialiseGame, serialiseGame } from './save';
import { recordUndo, undoBlocker } from './undo';
import type { Action, GameState, Unit } from './types';

const ids = (us: Unit[]) => us.map((u) => u.id);
const HOT_SEAT = { fog: true, cpu: null };

/** Play bot moves until the predicate holds (or the game ends). */
function playUntil(s: GameState, done: (s: GameState) => boolean): GameState {
  let guard = 0;
  while (!s.winner && !done(s) && guard++ < 5000) s = applyAction(s, botAction(s));
  return s;
}

describe('logistics', () => {
  it('charges Russian attacks by distance from the border, never Ukrainian ones', () => {
    expect(logisticsCost('RU', 'khoiniki')).toBe(0);
    expect(logisticsCost('RU', 'chernobyl')).toBe(0);
    expect(logisticsCost('RU', 'kherson')).toBe(1);
    expect(logisticsCost('RU', 'kyiv')).toBe(1);
    expect(logisticsCost('RU', 'vasylkiv')).toBe(2);
    expect(logisticsCost('UA', 'kyiv')).toBe(0);
  });

  it('refuses an attack the pool cannot pay for, and spends it when it can', () => {
    let s = newGame(1, HOT_SEAT);
    const vdv = unitsAt(s, 'khoiniki', 'RU').find((u) => u.type === 'airborne')!;
    s = applyAction(s, { type: 'airdrop', unitId: vdv.id, to: 'hostomel' });
    const broke = { ...s, logistics: 0 };
    expect(() => applyAction(broke, { type: 'attack', unitIds: [vdv.id], target: 'kyiv' })).toThrow(/Not enough Logistics/);
    const after = applyAction(s, { type: 'attack', unitIds: [vdv.id], target: 'kyiv' });
    expect(after.logistics).toBe(s.logistics - 1);
  });

  it('refills each dawn up to the maximum', () => {
    let s = newGame(3, { ...HOT_SEAT, events: false });
    s = { ...s, logistics: 0 };
    s = playUntil(s, (x) => x.day === 2);
    expect(s.logistics).toBe(LOGISTICS_DAILY);
    s = playUntil({ ...s, logistics: LOGISTICS_MAX }, (x) => x.day === 3);
    expect(s.logistics).toBeLessThanOrEqual(LOGISTICS_MAX);
  });
});

describe('bridges', () => {
  const kyivGuard = (s: GameState) => unitsAt(s, 'kyiv', 'UA')[0];

  it('cannot be blown on day 1, the day of the surprise', () => {
    const s = newGame(1, HOT_SEAT);
    expect(demolishTargets(s, kyivGuard(s).id)).toEqual([]);
  });

  it('can be blown from day 2, uses a charge and closes the road to heavy units', () => {
    let s: GameState = { ...newGame(1, HOT_SEAT), day: 2, active: 'UA' };
    const guard = kyivGuard(s);
    expect(demolishTargets(s, guard.id).sort()).toEqual(['hostomel']);
    s = applyAction(s, { type: 'demolish', unitId: guard.id, to: 'hostomel' });
    expect(s.blownBridges).toEqual([edgeKey('kyiv', 'hostomel')]);
    expect(s.charges).toBe(DEMOLITION_CHARGES - 1);

    // A Russian armoured column at Hostomel can no longer drive across.
    // Irpin, the way round, is held by a Ukrainian unit.
    s.units = s.units.filter((u) => u.node !== 'kyiv' && u.node !== 'irpin');
    guard.node = 'irpin';
    s.units.push(guard);
    const tank = s.units.find((u) => u.side === 'RU' && u.type === 'mech')!;
    tank.node = 'hostomel';
    tank.acted = false;
    s.active = 'RU';
    expect(reachableNodes(s, [tank.id]).has('kyiv')).toBe(false);
    // Foot units can still get across by boat, as their whole move.
    const vdv = s.units.find((u) => u.side === 'RU' && u.type === 'airborne')!;
    vdv.node = 'hostomel';
    vdv.acted = false;
    const reach = reachableNodes(s, [vdv.id]);
    expect(reach.get('kyiv')).toEqual(['hostomel', 'kyiv']);
  });

  it('cuts supply lines and can be spanned again by Russian engineers', () => {
    let s: GameState = { ...newGame(1, HOT_SEAT), day: 2, active: 'RU' };
    // Russia has taken Kherson; Ukraine blew the Dnipro-side bridge behind it.
    s.units = s.units.filter((u) => u.node !== 'kherson');
    s.control.kherson = 'RU';
    s.blownBridges = [edgeKey('kalanchak', 'kherson')];
    const ru = s.units.find((u) => u.side === 'RU' && u.type === 'motor')!;
    ru.node = 'kalanchak';
    ru.acted = false;
    expect(repairTargets(s, ru.id)).toEqual(['kherson']);
    // Supply, movement and retreat all follow intact roads only.
    expect(links(s, 'kalanchak').map((n) => n.id)).not.toContain('kherson');
    const pool = s.logistics;
    s = applyAction(s, { type: 'repair', unitId: ru.id, to: 'kherson' });
    expect(s.blownBridges).toEqual([]);
    expect(s.logistics).toBe(pool - 1);
    expect(suppliedNodes(s, 'RU').has('kherson')).toBe(true);
  });
});

describe('fog of war', () => {
  it('lets Russia see everything on day 1 only', () => {
    const s = newGame(1, HOT_SEAT);
    expect(visibleNodes(s, 'RU').size).toBe(GRAPH.nodes.size);
    expect(visibleNodes(s, 'UA').size).toBeLessThan(GRAPH.nodes.size);
    const later = { ...s, day: 2, weather: 'overcast' as const };
    expect(visibleNodes(later, 'RU').size).toBeLessThan(GRAPH.nodes.size);
  });

  it('gives Russian air reconnaissance a longer view in clear weather', () => {
    const s = { ...newGame(1, HOT_SEAT), day: 2 };
    const clear = visibleNodes({ ...s, weather: 'clear' }, 'RU');
    const overcast = visibleNodes({ ...s, weather: 'overcast' }, 'RU');
    expect(clear.size).toBeGreaterThan(overcast.size);
  });

  it('never fogs a side’s own territory', () => {
    const s = { ...newGame(1, HOT_SEAT), day: 2, weather: 'overcast' as const };
    for (const side of ['RU', 'UA'] as const) {
      const seen = visibleNodes(s, side);
      for (const id of GRAPH.nodes.keys()) if (s.control[id] === side) expect(seen.has(id)).toBe(true);
    }
  });

  it('is off when the option is off', () => {
    const s = { ...newGame(1, { fog: false, cpu: null }), day: 5 };
    expect(visibleNodes(s, 'UA').size).toBe(GRAPH.nodes.size);
  });

  it('keeps unseen enemy moves out of the other side’s war diary', () => {
    const s = playUntil(newGame(4, HOT_SEAT), (x) => x.day >= 4);
    const hidden = s.log.filter((e) => e.hiddenFrom === 'UA');
    expect(hidden.length).toBeGreaterThan(0);
    expect(logFor(s, 'UA').length).toBe(s.log.length - hidden.length);
    // With no fog the full entries are shown, not the vaguer ones written for one side.
    expect(logFor(s, null)).toEqual(s.log.filter((e) => !e.onlyFor));
  });
});

describe('undo', () => {
  it('allows taking back a plain move, until the other side acts', () => {
    const s0 = newGame(1, HOT_SEAT);
    const group = ids(unitsAt(s0, 'khoiniki', 'RU').filter((u) => u.type === 'mech'));
    const move: Action = { type: 'move', unitIds: group, to: 'chernobyl' };
    const s1 = applyAction(applyAction(s0, move), { type: 'finishStack' });
    expect(undoBlocker(s0, move, s1)).toBeNull();
    let stack = recordUndo([], s0, move, s1);
    expect(stack).toHaveLength(1);
    expect(stack[0].state).toBe(s0);
    expect(stack[0].label).toBe("Russia's move");

    // Ukraine acts: Russia's move is locked in.
    const pass: Action = { type: 'pass' };
    const s2 = applyAction(s1, pass);
    stack = recordUndo(stack, s1, pass, s2);
    expect(stack.every((e) => e.side === 'UA')).toBe(true);
  });

  it('never undoes an attack (no rerolling the dice)', () => {
    let s = newGame(1, HOT_SEAT);
    const vdv = unitsAt(s, 'khoiniki', 'RU').find((u) => u.type === 'airborne')!;
    s = applyAction(s, { type: 'airdrop', unitId: vdv.id, to: 'hostomel' });
    const attack: Action = { type: 'attack', unitIds: [vdv.id], target: 'kyiv' };
    const after = applyAction(s, attack);
    expect(undoBlocker(s, attack, after)).toMatch(/attacks/);
    expect(recordUndo([{ state: s, side: 'RU', label: 'x' }], s, attack, after)).toEqual([]);
  });

  it('never undoes a move that revealed enemy units', () => {
    // Not every opening leaves one to find, so look through a few games.
    for (let seed = 1; seed <= 10; seed++) {
      const s = playUntil(newGame(seed, HOT_SEAT), (x) => x.day === 2 && x.active === 'RU' && !x.pending);
      // Find a Russian move that brings new Ukrainian units into view.
      for (const u of s.units.filter((x) => x.side === 'RU' && !x.acted)) {
        for (const to of reachableNodes(s, [u.id]).keys()) {
          const action: Action = { type: 'move', unitIds: [u.id], to };
          const after = applyAction(s, action);
          if (undoBlocker(s, action, after) === 'it revealed enemy units') return;
        }
      }
    }
    throw new Error('expected at least one revealing move on day 2');
  });

  it('against the computer, keeps the human’s move undoable through a quiet reply', () => {
    const s0 = newGame(1, { fog: true, cpu: 'UA' });
    const group = ids(unitsAt(s0, 'khoiniki', 'RU').filter((u) => u.type === 'mech'));
    const move: Action = { type: 'move', unitIds: group, to: 'chernobyl' };
    const s1 = applyAction(applyAction(s0, move), { type: 'finishStack' });
    const stack = recordUndo([], s0, move, s1);
    const quiet: Action = { type: 'pass' };
    const s2 = applyAction(s1, quiet);
    expect(recordUndo(stack, s1, quiet, s2)).toBe(stack);
  });
});

describe('replay', () => {
  it('rebuilds a whole game from its seed and recorded actions', () => {
    const final = playUntil(newGame(9, HOT_SEAT), () => false);
    const frames = buildReplay(final)!;
    expect(frames).not.toBeNull();
    expect(frames).toHaveLength(final.history.length + 1);
    const last = frames[frames.length - 1].state;
    expect(last.units).toEqual(final.units);
    expect(last.control).toEqual(final.control);
    expect(last.winner).toBe(final.winner);
  });
});

describe('save files from milestone 2', () => {
  it('load with plain-text diaries and no replay', () => {
    const s = newGame(5, HOT_SEAT) as unknown as Record<string, unknown>;
    const v2: Record<string, unknown> = { ...s, log: ['— Day 1, 24 Feb — The invasion begins.', 'Russia: 35 CAA → Chernobyl.'] };
    for (const k of ['options', 'logistics', 'logisticsDry', 'blownBridges', 'charges', 'history']) delete v2[k];
    const loaded = deserialiseGame(JSON.stringify({ format: 'fourteen-days-save', version: 2, savedAt: '', state: v2 }));
    expect(loaded.log[1]).toEqual({ day: 1, text: 'Russia: 35 CAA → Chernobyl.' });
    expect(loaded.options).toEqual({ fog: false, cpu: null });
    expect(loaded.charges).toBe(DEMOLITION_CHARGES);
    expect(loaded.noReplay).toBe(true);
    expect(buildReplay(loaded)).toBeNull();
    expect(deserialiseGame(serialiseGame(loaded))).toEqual(loaded);
  });
});
