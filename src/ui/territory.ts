import { GEOGRAPHY } from '../data/geography';
import { MAP_HEIGHT, MAP_WIDTH, project } from '../data/projection';
import type { MapNode } from '../engine/types';

// The map is point-to-point, so a region of land (Russian-held, fogged) is
// drawn as a smooth field around the locations in it. Every point of land
// takes a weighted vote of the locations near it, closest counting most, and
// the region's edge is where the vote is even. That edge curves like a front
// line instead of zig-zagging along the straight edges of nearest-location
// cells. The shapes are later clipped to Ukraine's outline.

type Pt = [number, number];

/** Ukraine's and Crimea's land masses in board coordinates. */
const LAND: Pt[][] = [...(GEOGRAPHY.countries.UKR ?? []), ...(GEOGRAPHY.crimea ?? [])].map((ring) =>
  ring.map(([lon, lat]) => {
    const p = project(lon, lat);
    return [p.x, p.y] as Pt;
  }),
);

function inRing(x: number, y: number, ring: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Index of the land mass a point is on (mainland, Crimea, …), or -1 off Ukrainian land. */
const landOf = (x: number, y: number) => LAND.findIndex((r) => inRing(x, y, r));

/** Grid spacing of the field, in board units. */
const STEP = 8;
/** How far a location's vote reaches. Larger rounds the front more. */
const SIGMA = 34;
/** Votes from locations further than this beyond the nearest one are ignored. */
const REACH = SIGMA * 4;

const COLS = Math.ceil(MAP_WIDTH / STEP) + 3;
const ROWS = Math.ceil(MAP_HEIGHT / STEP) + 3;
const gx = (c: number) => (c - 1) * STEP;
const gy = (r: number) => (r - 1) * STEP;

/**
 * Land mass of each grid point, computed once. Filled row by row: each row
 * finds where it crosses each coastline and fills between the crossings, so
 * it costs one pass over the coast per row instead of one per grid point.
 * Uses the same crossing rule as `inRing`, so the answers match it exactly.
 */
let gridLand: Int8Array | null = null;
function landGrid(): Int8Array {
  if (gridLand) return gridLand;
  const g = new Int8Array(COLS * ROWS).fill(-1);
  const xs: number[] = [];
  for (let r = 0; r < ROWS; r++) {
    const y = gy(r);
    // Earlier rings win where rings overlap, like `findIndex` in landOf.
    for (let li = 0; li < LAND.length; li++) {
      const ring = LAND[li];
      xs.length = 0;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i];
        const [xj, yj] = ring[j];
        if (yi > y !== yj > y) xs.push(((xj - xi) * (y - yi)) / (yj - yi) + xi);
      }
      if (xs.length < 2) continue;
      xs.sort((a, b) => a - b);
      // A point is inside when an odd number of crossings lie to its right.
      let k = 0;
      for (let c = 0; c < COLS; c++) {
        const x = gx(c);
        while (k < xs.length && xs[k] <= x) k++;
        if ((xs.length - k) % 2 === 1 && g[r * COLS + c] === -1) g[r * COLS + c] = li;
      }
    }
  }
  gridLand = g;
  return g;
}

export interface TerritoryField {
  /** SVG path (even-odd fill) of the land where the chosen locations hold the vote. */
  (inRegion: (n: MapNode) => boolean): string;
}

/**
 * Prepares the locations on Ukrainian land, then returns a function that draws
 * the smooth region won by the locations matching a test. Locations outside
 * Ukraine (Belarus, Russia) cast no vote, so they don't claim border land.
 * Land only listens to locations on its own land mass, so Crimea is decided by
 * Crimea's locations and not by those across the bay on the mainland.
 */
export function territoryField(nodes: MapNode[]): TerritoryField {
  const land = landGrid();
  const sites = nodes.map((n) => ({ n, land: landOf(n.x, n.y) })).filter((s) => s.land >= 0);
  const masses = new Set(sites.map((s) => s.land));
  const k = 1 / (2 * SIGMA * SIGMA);

  // The locations never move, only change hands, so each grid point's weights
  // are worked out once here. Redrawing a region is then a short weighted sum
  // per point (a few ms) instead of distances and exponentials (~100 ms).
  const n = sites.length;
  // Only land and a two-point margin around it is ever drawn (the shapes are
  // clipped to the coast), so points further out are left outside.
  const near = new Uint8Array(COLS * ROWS);
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      if (land[r * COLS + c] < 0) continue;
      for (let dr = -2; dr <= 2; dr++)
        for (let dc = -2; dc <= 2; dc++) {
          const rr = r + dr;
          const cc = c + dc;
          if (rr >= 0 && cc >= 0 && rr < ROWS && cc < COLS) near[rr * COLS + cc] = 1;
        }
    }
  const sx = Float64Array.from(sites, (s) => s.n.x);
  const sy = Float64Array.from(sites, (s) => s.n.y);
  const sl = Int8Array.from(sites, (s) => s.land);
  const d2 = new Float64Array(n);
  // Stored flat: point i's weights are wIdx/wVal[wStart[i] .. wStart[i + 1]).
  const wStart = new Uint32Array(COLS * ROWS + 1);
  let wIdx = new Uint16Array(1 << 19);
  let wVal = new Float64Array(1 << 19);
  let len = 0;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const i = r * COLS + c;
      wStart[i] = len;
      // The outer ring stays outside (no weights), so every edge closes into a loop.
      if (!near[i] || r === 0 || c === 0 || r === ROWS - 1 || c === COLS - 1) continue;
      const x = gx(c);
      const y = gy(r);
      const m = masses.has(land[i]) ? land[i] : -2;
      let best = Infinity;
      for (let j = 0; j < n; j++) {
        if (m !== -2 && sl[j] !== m) {
          d2[j] = Infinity;
          continue;
        }
        const dx = sx[j] - x;
        const dy = sy[j] - y;
        const d = dx * dx + dy * dy;
        d2[j] = d;
        if (d < best) best = d;
      }
      const cut = (Math.sqrt(best) + REACH) ** 2;
      if (len + n > wIdx.length) {
        const idx = new Uint16Array(wIdx.length * 2);
        const val = new Float64Array(wVal.length * 2);
        idx.set(wIdx);
        val.set(wVal);
        wIdx = idx;
        wVal = val;
      }
      const from = len;
      let wsum = 0;
      for (let j = 0; j < n; j++) {
        const d = d2[j];
        if (d > cut) continue;
        // Weights are relative to the nearest location, so they never underflow.
        const w = Math.exp(-(d - best) * k);
        wIdx[len] = j;
        wVal[len++] = w;
        wsum += w;
      }
      for (let q = from; q < len; q++) wVal[q] /= wsum;
    }
  }
  wStart[COLS * ROWS] = len;

  return (inRegion) => {
    const vote = new Int8Array(sites.length);
    let any = false;
    for (let j = 0; j < sites.length; j++) {
      const v = inRegion(sites[j].n);
      vote[j] = v ? 1 : -1;
      any ||= v;
    }
    if (!any) return '';
    const f = new Float32Array(COLS * ROWS);
    for (let i = 0; i < COLS * ROWS; i++) {
      const a = wStart[i];
      const b = wStart[i + 1];
      if (a === b) {
        f[i] = -1;
        continue;
      }
      let sum = 0;
      for (let q = a; q < b; q++) sum += wVal[q] * vote[wIdx[q]];
      f[i] = sum;
    }
    return contourPath(f);
  };
}

/** Marching squares: the loops where the field crosses zero, as one SVG path. */
function contourPath(f: Float32Array): string {
  // Each crossing point is keyed by the grid edge it lies on, so segments chain into loops.
  const hKey = (r: number, c: number) => (r * COLS + c) * 2; // edge (r,c)–(r,c+1)
  const vKey = (r: number, c: number) => (r * COLS + c) * 2 + 1; // edge (r,c)–(r+1,c)
  const point = (key: number): Pt => {
    const cell = key >> 1;
    const r = Math.floor(cell / COLS);
    const c = cell % COLS;
    const a = f[cell];
    const b = key & 1 ? f[cell + COLS] : f[cell + 1];
    const t = a / (a - b);
    return key & 1 ? [gx(c), gy(r) + t * STEP] : [gx(c) + t * STEP, gy(r)];
  };
  const next = new Map<number, number>();
  for (let r = 0; r < ROWS - 1; r++) {
    for (let c = 0; c < COLS - 1; c++) {
      const tl = f[r * COLS + c] > 0;
      const tr = f[r * COLS + c + 1] > 0;
      const br = f[(r + 1) * COLS + c + 1] > 0;
      const bl = f[(r + 1) * COLS + c] > 0;
      const top = hKey(r, c);
      const bottom = hKey(r + 1, c);
      const left = vKey(r, c);
      const right = vKey(r, c + 1);
      // Segments run with the region on their left-hand side, so each edge key
      // has exactly one successor.
      const seg = (a: number, b: number) => next.set(a, b);
      const idx = (tl ? 8 : 0) | (tr ? 4 : 0) | (br ? 2 : 0) | (bl ? 1 : 0);
      switch (idx) {
        case 1: seg(bottom, left); break;
        case 2: seg(right, bottom); break;
        case 3: seg(right, left); break;
        case 4: seg(top, right); break;
        case 6: seg(top, bottom); break;
        case 7: seg(top, left); break;
        case 8: seg(left, top); break;
        case 9: seg(bottom, top); break;
        case 11: seg(right, top); break;
        case 12: seg(left, right); break;
        case 13: seg(bottom, right); break;
        case 14: seg(left, bottom); break;
        case 5:
        case 10: {
          const centre = f[r * COLS + c] + f[r * COLS + c + 1] + f[(r + 1) * COLS + c] + f[(r + 1) * COLS + c + 1] > 0;
          if (idx === 5) {
            if (centre) { seg(top, left); seg(bottom, right); } else { seg(top, right); seg(bottom, left); }
          } else {
            if (centre) { seg(left, bottom); seg(right, top); } else { seg(left, top); seg(right, bottom); }
          }
          break;
        }
      }
    }
  }
  const parts: string[] = [];
  const done = new Set<number>();
  for (const start of next.keys()) {
    if (done.has(start)) continue;
    const loop: Pt[] = [];
    let k: number | undefined = start;
    while (k !== undefined && !done.has(k)) {
      done.add(k);
      loop.push(point(k));
      k = next.get(k);
    }
    if (loop.length > 2) parts.push(smoothLoop(loop));
  }
  return parts.join(' ');
}

/** A closed loop through the midpoints of its points, curving at each point. */
function smoothLoop(pts: Pt[]): string {
  const n = pts.length;
  const mid = (i: number): Pt => {
    const a = pts[i % n];
    const b = pts[(i + 1) % n];
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  };
  const f = (v: number) => v.toFixed(1);
  const m0 = mid(0);
  let d = `M${f(m0[0])} ${f(m0[1])}`;
  for (let i = 1; i <= n; i++) {
    const p = pts[i % n];
    const m = mid(i);
    d += `Q${f(p[0])} ${f(p[1])} ${f(m[0])} ${f(m[1])}`;
  }
  return d + 'Z';
}
