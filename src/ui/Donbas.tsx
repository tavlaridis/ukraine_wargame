import { GAME_MAP } from '../data/map';
import type { GameMap, MapNode, Side } from '../engine/types';
import { SIDE_COLOURS } from './Counter';

// Everything that points out the Donetsk and Luhansk objectives: the outlined
// zone, name plates and diamonds on the map, and the diamonds in the top bar.
// A diamond is always filled with the colour of the side holding the city.

export const DONBAS_NODES = GAME_MAP.nodes.filter((n) => n.tags.includes('donbas'));

const GOLD = '#ffd54a';
const INK = '#1d1a14';

/** The objective diamond, centred on 0,0. */
export function DonbasDiamond({ holder, r = 12 }: { holder: Side; r?: number }) {
  return (
    <g strokeLinejoin="round">
      <polygon points={`0,${-r} ${r},0 0,${r} ${-r},0`} fill={INK} stroke={INK} strokeWidth={r * 0.62} />
      <polygon points={`0,${-r} ${r},0 0,${r} ${-r},0`} fill={SIDE_COLOURS[holder].fill} stroke={GOLD} strokeWidth={r * 0.3} />
    </g>
  );
}

/** Convex outline of a set of points (monotone chain). */
export function hull(points: [number, number][]): [number, number][] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (pts: [number, number][]) => {
    const out: [number, number][] = [];
    for (const c of pts) {
      while (out.length > 1) {
        const [a, b] = out.slice(-2);
        if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0) break;
        out.pop();
      }
      out.push(c);
    }
    return out.slice(0, -1);
  };
  return [...half(p), ...half(p.reverse())];
}

const ZONE_MARGIN = 46;

/** A gold outline round every Donbas objective, drawn under the roads. */
export function DonbasZone({ map }: { map: GameMap }) {
  const cities = map.nodes.filter((n) => n.tags.includes('donbas'));
  if (cities.length < 3) return null;
  const ring = cities.flatMap((n) =>
    Array.from({ length: 16 }, (_, i): [number, number] => {
      const a = (i / 16) * Math.PI * 2;
      return [n.x + Math.cos(a) * ZONE_MARGIN, n.y + Math.sin(a) * ZONE_MARGIN];
    }),
  );
  const outline = hull(ring);
  const d = `M${outline.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}Z`;
  return (
    <g pointerEvents="none" strokeLinejoin="round">
      <path d={d} fill={GOLD} fillOpacity={0.2} stroke={INK} strokeWidth={8} />
      <path d={d} fill="none" stroke={GOLD} strokeWidth={4} />
    </g>
  );
}

/** Where each name plate sits from its city: the cities are close together, so some plates move aside. */
const PLATE_OFFSET: Record<string, [number, number]> = {
  sievierodonetsk: [32, 29],
  lysychansk: [-14, -26],
  popasna: [18, 29],
  bakhmut: [-12, 29],
  kramatorsk: [-18, 29],
  sloviansk: [6, 29],
};

/** A Donbas city's name, on a plate in its holder's colour. */
export function DonbasPlate({ node, holder }: { node: MapNode; holder: Side }) {
  const w = node.name.length * 7.6 + 14;
  const [dx, dy] = PLATE_OFFSET[node.id] ?? [0, 29];
  return (
    <g transform={`translate(${node.x + dx},${node.y + dy})`} pointerEvents="none">
      <rect x={-w / 2} y={-11} width={w} height={19} rx={3} fill={SIDE_COLOURS[holder].fill} stroke={GOLD} strokeWidth={2} />
      <text y={3.5} textAnchor="middle" className="donbas-label">
        {node.name}
      </text>
    </g>
  );
}

/** The eight cities as a row of diamonds for the bar along the top, always in sight. */
export function DonbasStrip({ control, onHoverNode }: { control: Record<string, Side>; onHoverNode: (id: string | null) => void }) {
  const held = DONBAS_NODES.filter((n) => control[n.id] === 'RU').length;
  return (
    <div className="donbas-strip" aria-label={`Donbas objectives: Russia holds ${held} of ${DONBAS_NODES.length}`}>
      <span className="donbas-title">Donbas</span>
      {DONBAS_NODES.map((n) => (
        <span
          key={n.id}
          className="donbas-gem"
          title={`${n.name}: held by ${control[n.id] === 'RU' ? 'Russia' : 'Ukraine'}`}
          onMouseEnter={() => onHoverNode(n.id)}
          onMouseLeave={() => onHoverNode(null)}
        >
          <svg viewBox="-17 -17 34 34" width={20} height={20} aria-hidden="true">
            <DonbasDiamond holder={control[n.id]} />
          </svg>
        </span>
      ))}
      <b>
        {held}/{DONBAS_NODES.length}
      </b>
    </div>
  );
}

/** The cities by name, in the objectives box. */
export function DonbasList({ control, onHoverNode }: { control: Record<string, Side>; onHoverNode: (id: string | null) => void }) {
  return (
    <ul className="donbas-list">
      {DONBAS_NODES.map((n) => (
        <li key={n.id} className={control[n.id]} onMouseEnter={() => onHoverNode(n.id)} onMouseLeave={() => onHoverNode(null)}>
          {n.name}
        </li>
      ))}
    </ul>
  );
}
