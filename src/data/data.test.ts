import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GRAPH } from '../engine/graph';
import { GAME_MAP, formatMap, parseMap, validateMap } from './map';
import { REINFORCEMENTS, SETUP, TERRITORIAL_DEFENCE } from './units';

describe('map data', () => {
  it('is valid and large enough to be the full map', () => {
    expect(validateMap(GAME_MAP)).toEqual([]);
    expect(GAME_MAP.nodes.length).toBeGreaterThanOrEqual(70);
  });

  it('round-trips through the editor export format unchanged', () => {
    const file = readFileSync(new URL('./map.json', import.meta.url), 'utf8');
    expect(formatMap(GAME_MAP)).toBe(file);
    expect(parseMap(JSON.parse(formatMap(GAME_MAP)))).toEqual(GAME_MAP);
  });

  it('rejects broken maps with a readable reason', () => {
    expect(() => parseMap({ nodes: [], edges: [{ a: 'x', b: 'y', type: 'road' }] })).toThrow(/unknown location/);
    expect(() => parseMap({ foo: 1 })).toThrow(/nodes/);
  });

  it('keeps locations far enough apart for counters and labels', () => {
    const ns = GAME_MAP.nodes;
    for (let i = 0; i < ns.length; i++)
      for (let j = i + 1; j < ns.length; j++) {
        const d = Math.hypot(ns[i].x - ns[j].x, ns[i].y - ns[j].y);
        expect(d, `${ns[i].id} – ${ns[j].id}`).toBeGreaterThan(50);
      }
  });

  it('has the objectives named in the plan', () => {
    const tagged = (t: string) => GAME_MAP.nodes.filter((n) => n.tags.includes(t as never)).map((n) => n.id).sort();
    expect(tagged('kyiv')).toEqual(['kyiv']);
    expect(tagged('port')).toEqual(['berdiansk', 'izmail', 'kherson', 'mariupol', 'mykolaiv', 'odesa']);
    expect(tagged('donbas')).toEqual(
      ['bakhmut', 'kostiantynivka', 'kramatorsk', 'lysychansk', 'popasna', 'sievierodonetsk', 'sloviansk', 'starobilsk'].sort(),
    );
  });

  it('lets Ukraine reach every Ukrainian location without crossing Russia or Belarus', () => {
    const start = 'lviv';
    const seen = new Set([start]);
    const q = [start];
    while (q.length)
      for (const n of GRAPH.neighbours(q.shift()!))
        if (!seen.has(n.id) && !GRAPH.has(n.id, 'foreign')) seen.add(n.id), q.push(n.id);
    const ukrainian = GAME_MAP.nodes.filter((n) => !n.tags.includes('foreign'));
    expect(ukrainian.filter((n) => !seen.has(n.id)).map((n) => n.id)).toEqual([]);
  });
});

describe('order of battle', () => {
  const all = [...SETUP, ...REINFORCEMENTS];

  it('places every unit, reinforcement and Territorial Defence brigade on a real location', () => {
    for (const p of all) expect(GRAPH.nodes.has(p.node), p.unit.name).toBe(true);
    for (const t of TERRITORIAL_DEFENCE) expect(GRAPH.nodes.has(t.node), t.name).toBe(true);
  });

  it('starts every unit on a location its own side holds', () => {
    for (const p of SETUP) expect(GRAPH.node(p.node).owner, p.unit.name).toBe(p.side);
  });

  it('gives each formation a unique name, short name and insignia', () => {
    const key = (p: (typeof all)[number]) => JSON.stringify(p.unit.badge) + p.side;
    expect(new Set(all.map((p) => p.unit.name)).size).toBe(all.length);
    expect(new Set(all.map((p) => p.unit.short)).size).toBe(all.length);
    expect(new Set(all.map(key)).size).toBe(all.length);
    for (const p of all) expect((p.unit.badge.mark ?? '').length).toBeLessThanOrEqual(3);
  });

  it('starts Russia big and Ukraine thin, with Ukraine catching up through reinforcements', () => {
    const count = (side: 'RU' | 'UA', list: typeof all) => list.filter((p) => p.side === side).length;
    const ruStart = count('RU', SETUP);
    const uaStart = count('UA', SETUP);
    expect(ruStart).toBeGreaterThanOrEqual(2.5 * uaStart);
    expect(count('UA', REINFORCEMENTS)).toBeGreaterThan(uaStart);
    expect(count('UA', REINFORCEMENTS)).toBeGreaterThan(3 * count('RU', REINFORCEMENTS));
    // Most Russian manoeuvre units are infantry (motor rifle, airborne, proxies), not tanks.
    const ru = SETUP.filter((p) => p.side === 'RU');
    expect(ru.filter((p) => p.unit.type === 'armour').length).toBeLessThan(ru.length / 5);
    expect(REINFORCEMENTS.filter((r) => r.side === 'UA').every((r) => r.day >= 2)).toBe(true);
  });
});
