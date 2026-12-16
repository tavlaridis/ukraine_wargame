// Seeded RNG (mulberry32). The state lives in GameState so games replay exactly.

export function nextRandom(state: number): { value: number; state: number } {
  let t = (state + 0x6d2b79f5) | 0;
  const next = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, state: next };
}

export function rollD6(state: number): { value: number; state: number } {
  const r = nextRandom(state);
  return { value: 1 + Math.floor(r.value * 6), state: r.state };
}
