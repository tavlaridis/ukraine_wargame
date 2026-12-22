import { afterEach, describe, expect, it, vi } from 'vitest';
import { GAME_MAP } from '../data/map';
import { draftText, openDraft, readDraft } from './mapDraft';
import { readStored, writeStored } from './storage';

function fakeStorage() {
  const m = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  });
  return m;
}
afterEach(() => vi.unstubAllGlobals());

const edited = () => {
  const map = structuredClone(GAME_MAP);
  map.nodes[0].x += 5;
  return map;
};

describe('browser storage', () => {
  it('never throws, even when the browser blocks it', async () => {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('denied');
      },
    });
    try {
      expect(readStored('x')).toBeNull();
      expect(writeStored('x', '1')).toBe(false);
      // The sound module reads its setting as it loads.
      vi.resetModules();
      expect((await import('./sound')).isMuted()).toBe(false);
    } finally {
      delete (globalThis as Record<string, unknown>).localStorage;
    }
  });
});

describe('map editor draft', () => {
  it('is not kept while the map is unchanged', () => {
    expect(draftText(structuredClone(GAME_MAP))).toBeNull();
    expect(readDraft(JSON.stringify(GAME_MAP))).toEqual({ kind: 'none' });
  });

  it('comes back when it was made from today’s map', () => {
    const m = fakeStorage();
    m.set('ukraine-wargame-map-draft', draftText(edited())!);
    expect(openDraft()).toEqual({ map: edited(), old: null });
  });

  it('is set aside, not opened or lost, when it may come from an older map', () => {
    const m = fakeStorage();
    // How drafts were stored before: a bare map.
    m.set('ukraine-wargame-map-draft', JSON.stringify(edited()));
    expect(openDraft()).toEqual({ map: GAME_MAP, old: edited() });
    expect(openDraft()).toEqual({ map: GAME_MAP, old: edited() });
  });
});
