import { describe, expect, it } from 'vitest';
import { GAME_MAP } from '../data/map';
import { territoryField } from './territory';

describe('territory shading', () => {
  const field = territoryField(GAME_MAP.nodes);

  it('draws nothing when no location matches', () => {
    expect(field(() => false)).toBe('');
  });

  it('shades all of Crimea from its own locations, not the mainland across the bay', () => {
    // Only Crimea's locations Russian: the region is Crimea alone, so it must
    // reach the peninsula's western and southern tips.
    const crimea = new Set(['armiansk', 'dzhankoi']);
    const d = field((n) => crimea.has(n.id));
    const xs = [...d.matchAll(/[MQ ]?(-?\d+\.\d) (-?\d+\.\d)/g)].map((m) => Number(m[1]));
    const ys = [...d.matchAll(/[MQ ]?(-?\d+\.\d) (-?\d+\.\d)/g)].map((m) => Number(m[2]));
    expect(Math.min(...xs)).toBeLessThan(1498); // Tarkhankut, the west tip
    expect(Math.max(...ys)).toBeGreaterThan(1820); // the south coast
  });

  it('is quick enough to redraw every turn', () => {
    const t = performance.now();
    field((n) => n.owner === 'RU');
    expect(performance.now() - t).toBeLessThan(250);
  });
});
