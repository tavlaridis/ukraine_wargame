// Road shapes for the map. Roads between locations are drawn as gently
// winding curves rather than straight lines. The shape of each road comes
// from a hash of its two end points, so it is the same on every load and in
// the editor, and it never changes the rules: a road is still one link.

import type { EdgeType } from '../engine/types';

export interface Point {
  x: number;
  y: number;
}

export interface RoadShape {
  /** SVG path data from one end to the other. */
  d: string;
  /** The point halfway along the road, for bridge markers. */
  mid: Point;
}

/** How much each kind of road winds: bends along it and their size as a share of its length. */
const WINDING: Record<EdgeType, { bends: number; amount: number }> = {
  highway: { bends: 4, amount: 0.035 },
  road: { bends: 4, amount: 0.07 },
  crossing: { bends: 4, amount: 0.06 },
  minor: { bends: 6, amount: 0.09 },
};

/** A small deterministic random source seeded from a string. */
function seeded(key: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    return ((h >>> 0) % 10000) / 10000;
  };
}

const r1 = (v: number) => Math.round(v * 10) / 10;

/**
 * The winding path of a road from a to b. The road leaves and enters each
 * location and wanders in between. Every kind of road has an even number of
 * bends, so there is always a point halfway along it (where a bridge sits).
 */
export function roadShape(a: Point & { id?: string }, b: Point & { id?: string }, type: EdgeType): RoadShape {
  // Order the ends so a->b and b->a give the same road.
  const ka = a.id ?? `${a.x},${a.y}`;
  const kb = b.id ?? `${b.x},${b.y}`;
  const [p, q] = ka <= kb ? [a, b] : [b, a];
  const rnd = seeded(`${ka <= kb ? ka : kb}|${ka <= kb ? kb : ka}`);

  const dx = q.x - p.x;
  const dy = q.y - p.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const { bends, amount } = WINDING[type];
  // Short roads wind less, or they would look like knots.
  const amp = amount * len * Math.min(1, len / 90);

  // Points along the road, pushed sideways, with a slight overall bow.
  const bow = (rnd() * 2 - 1) * amp;
  const pts: Point[] = [];
  for (let i = 0; i <= bends; i++) {
    const t = i / bends;
    const taper = Math.sin(Math.PI * t);
    const off = i === 0 || i === bends ? 0 : (bow + (rnd() * 2 - 1) * amp * 1.4) * taper;
    pts.push({ x: p.x + dx * t + nx * off, y: p.y + dy * t + ny * off });
  }

  // Smooth curve through the points (Catmull-Rom as cubic Béziers).
  let d = `M${r1(pts[0].x)} ${r1(pts[0].y)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
    d += `C${r1(c1.x)} ${r1(c1.y)} ${r1(c2.x)} ${r1(c2.y)} ${r1(p2.x)} ${r1(p2.y)}`;
  }
  return { d, mid: pts[bends / 2] };
}

/**
 * How each kind of road is drawn, like a road atlas: highways are wide red
 * roads with a dark edge, roads are narrower yellow roads, minor roads are
 * thin dashed tracks. MP is the movement cost of one road, shown in the key.
 */
export const ROAD_STYLE: Record<EdgeType, { casing?: string; casingWidth?: number; fill: string; width: number; dash?: string; centre?: string }> = {
  highway: { casing: '#5a2a12', casingWidth: 9, fill: '#d9662b', width: 6, centre: '#f6c27a' },
  road: { casing: '#6b5634', casingWidth: 6, fill: '#f2d27a', width: 3.6 },
  crossing: { casing: '#6b5634', casingWidth: 6, fill: '#f2d27a', width: 3.6 },
  minor: { fill: '#5e4a2c', width: 2.2, dash: '8 4' },
};
