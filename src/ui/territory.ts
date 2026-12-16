import { GEOGRAPHY } from '../data/geography';
import { MAP_HEIGHT, MAP_WIDTH, project } from '../data/projection';
import type { MapNode } from '../engine/types';

// The map is point-to-point, so territory is drawn by giving each location the
// land nearest to it (a Voronoi cell). The cells are later clipped to Ukraine's
// outline, so only Ukrainian land is ever shaded.

type Pt = [number, number];

/** Ukraine and Crimea outlines in board coordinates, for point-in-land tests. */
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

const onLand = (n: MapNode) => LAND.some((r) => inRing(n.x, n.y, r));

/** Keeps the part of a polygon on the near side of the bisector between sites a and b. */
function clipToBisector(poly: Pt[], a: Pt, b: Pt): Pt[] {
  const nx = b[0] - a[0];
  const ny = b[1] - a[1];
  const c = (nx * (a[0] + b[0])) / 2 + (ny * (a[1] + b[1])) / 2;
  const side = (p: Pt) => nx * p[0] + ny * p[1] - c; // <= 0 is a's side
  const out: Pt[] = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    const sp = side(p);
    const sq = side(q);
    if (sp <= 0) out.push(p);
    if ((sp < 0 && sq > 0) || (sp > 0 && sq < 0)) {
      const t = sp / (sp - sq);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  }
  return out;
}

/**
 * Each location's patch of land as an SVG path, keyed by node id. Locations
 * outside Ukraine (Belarus, Russia) get no patch, so they don't claim border
 * land; Crimea's locations do.
 */
export function territoryCells(nodes: MapNode[]): Map<string, string> {
  const sites = nodes.filter(onLand);
  const pad = 400;
  const box: Pt[] = [
    [-pad, -pad],
    [MAP_WIDTH + pad, -pad],
    [MAP_WIDTH + pad, MAP_HEIGHT + pad],
    [-pad, MAP_HEIGHT + pad],
  ];
  const cells = new Map<string, string>();
  for (const s of sites) {
    const a: Pt = [s.x, s.y];
    let poly = box;
    for (const o of sites) {
      if (o === s || (o.x === s.x && o.y === s.y)) continue;
      poly = clipToBisector(poly, a, [o.x, o.y]);
      if (poly.length === 0) break;
    }
    if (poly.length > 2) {
      cells.set(s.id, poly.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('') + 'Z');
    }
  }
  return cells;
}
