import { CRIMEA_OUTLINE, DNIPRO_RIVER, MAP_HEIGHT, MAP_WIDTH, TEST_MAP, UKRAINE_OUTLINE, project } from '../data/map';
import { unitsAt } from '../engine/game';
import type { GameState, MapNode } from '../engine/types';
import { COUNTER_H, COUNTER_W, Counter, SIDE_COLOURS } from './Counter';

interface Props {
  state: GameState;
  selectedNode: string | null;
  selectedUnits: string[];
  moveTargets: Set<string>;
  attackTargets: Set<string>;
  dropTargets: Set<string>;
  onNodeClick: (id: string) => void;
  onHover: (id: string | null) => void;
}

const toPath = (pts: [number, number][], close = true) =>
  pts.map(([lon, lat], i) => {
    const p = project(lon, lat);
    return `${i ? 'L' : 'M'} ${p.x} ${p.y}`;
  }).join(' ') + (close ? ' Z' : '');

const EDGE_STYLE = {
  highway: { stroke: '#6b5a3a', width: 3.5, dash: undefined },
  road: { stroke: '#8a7a5a', width: 2, dash: undefined },
  minor: { stroke: '#9a8d70', width: 1.5, dash: '5 4' },
  crossing: { stroke: '#8a7a5a', width: 2, dash: undefined },
} as const;

const nodeById = new Map(TEST_MAP.nodes.map((n) => [n.id, n]));

function NodeMarker({ node, owner }: { node: MapNode; owner: 'RU' | 'UA' }) {
  const isMajor = node.tags.includes('major_city');
  const isCity = node.tags.includes('city');
  const r = isMajor ? 13 : isCity ? 10 : 7;
  const foreign = node.tags.includes('foreign');
  return (
    <g>
      <circle cx={node.x} cy={node.y} r={r} fill={foreign ? '#d7cfc0' : '#f2ead8'} stroke={SIDE_COLOURS[owner].fill} strokeWidth={isCity || isMajor ? 4 : 3} />
      {(node.tags.includes('supply_ru') || node.tags.includes('supply_ua')) && (
        <circle cx={node.x} cy={node.y} r={r + 5} fill="none" stroke="#555" strokeDasharray="2 3" />
      )}
    </g>
  );
}

/** Objective icons printed in front of the location name. */
function ObjectiveIcons({ node }: { node: MapNode }) {
  return (
    <>
      {node.tags.includes('kyiv') && <tspan fill="#c62828">★ </tspan>}
      {node.tags.includes('port') && <tspan fill="#1565c0">⚓ </tspan>}
      {node.tags.includes('donbas') && <tspan fill="#6a1b9a">◆ </tspan>}
    </>
  );
}

export function Board({ state, selectedNode, selectedUnits, moveTargets, attackTargets, dropTargets, onNodeClick, onHover }: Props) {
  return (
    <svg className="board" viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`} preserveAspectRatio="xMidYMid meet">
      <defs>
        <pattern id="sea" width="12" height="12" patternUnits="userSpaceOnUse">
          <rect width="12" height="12" fill="#b9d3e0" />
          <path d="M0 6 q3 -3 6 0 t6 0" fill="none" stroke="#a5c3d3" />
        </pattern>
      </defs>
      <rect width={MAP_WIDTH} height={MAP_HEIGHT} fill="#cfc6b1" />
      <rect y={project(0, 46.2).y} width={MAP_WIDTH} height={MAP_HEIGHT} fill="url(#sea)" />
      <path d={toPath(UKRAINE_OUTLINE)} fill="#e6dcc3" stroke="#7a6a4a" strokeWidth={2} />
      <path d={toPath(CRIMEA_OUTLINE)} fill="#d9cdb0" stroke="#7a6a4a" strokeWidth={2} />
      <path d={toPath(DNIPRO_RIVER, false)} fill="none" stroke="#6fa3c4" strokeWidth={7} strokeLinecap="round" opacity={0.8} />
      <text x={20} y={35} className="map-title">FOURTEEN DAYS · UKRAINE 2022</text>

      {TEST_MAP.edges.map((e) => {
        const a = nodeById.get(e.a)!;
        const b = nodeById.get(e.b)!;
        const s = EDGE_STYLE[e.type];
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        return (
          <g key={`${e.a}-${e.b}`}>
            <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={s.stroke} strokeWidth={s.width} strokeDasharray={s.dash} />
            {e.type === 'crossing' && <rect x={mx - 5} y={my - 5} width={10} height={10} fill="#6fa3c4" stroke="#2c5d7c" transform={`rotate(45 ${mx} ${my})`} />}
          </g>
        );
      })}

      {TEST_MAP.nodes.map((n) => (
        <NodeMarker key={n.id} node={n} owner={state.control[n.id]} />
      ))}

      {TEST_MAP.nodes.map((n) => {
        const hl = attackTargets.has(n.id) ? '#e53935' : moveTargets.has(n.id) ? '#2e7d32' : dropTargets.has(n.id) ? '#ef6c00' : null;
        return hl ? (
          <circle key={`hl-${n.id}`} cx={n.x} cy={n.y} r={24} fill={hl} fillOpacity={0.18} stroke={hl} strokeWidth={3} className="pulse" />
        ) : null;
      })}

      {TEST_MAP.nodes.map((n) => (
        <text key={`lbl-${n.id}`} x={n.x} y={n.y + 31} className="node-label" textAnchor="middle">
          <ObjectiveIcons node={n} />
          {n.name}
        </text>
      ))}

      {TEST_MAP.nodes.map((n) => {
        const stack = unitsAt(state, n.id);
        return stack.map((u, i) => {
          // Fan the stack up and to the right, top unit last so it is drawn on top.
          const x = n.x - COUNTER_W / 2 + i * 6;
          const y = n.y - COUNTER_H / 2 - i * 6;
          return (
            <Counter
              key={u.id}
              unit={u}
              x={x}
              y={y}
              selected={selectedUnits.includes(u.id)}
              faded={u.acted && u.side === state.active}
            />
          );
        });
      })}

      {/* Click targets on top of everything */}
      {TEST_MAP.nodes.map((n) => (
        <circle
          key={`hit-${n.id}`}
          cx={n.x}
          cy={n.y}
          r={26}
          fill="transparent"
          stroke={selectedNode === n.id ? '#111' : 'none'}
          strokeWidth={2}
          strokeDasharray="4 3"
          style={{ cursor: 'pointer' }}
          onClick={() => onNodeClick(n.id)}
          onMouseEnter={() => onHover(n.id)}
          onMouseLeave={() => onHover(null)}
          data-node={n.id}
        >
          <title>{n.name}</title>
        </circle>
      ))}
    </svg>
  );
}
