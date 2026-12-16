import { unitsAt } from '../engine/game';
import { GRAPH } from '../engine/graph';
import type { GameState } from '../engine/types';
import { GAME_MAP } from '../data/map';
import { COUNTER_H, COUNTER_W, Counter } from './Counter';
import { MapView } from './MapView';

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

export function Board({ state, selectedNode, selectedUnits, moveTargets, attackTargets, dropTargets, onNodeClick, onHover }: Props) {
  return (
    <MapView map={GAME_MAP} control={state.control} selectedNode={selectedNode} onNodeClick={onNodeClick} onNodeHover={onHover}>
      {GAME_MAP.nodes.map((n) => {
        const hl = attackTargets.has(n.id) ? '#e53935' : moveTargets.has(n.id) ? '#2e7d32' : dropTargets.has(n.id) ? '#ef6c00' : null;
        return hl ? (
          <circle key={`hl-${n.id}`} cx={n.x} cy={n.y} r={22} fill={hl} fillOpacity={0.18} stroke={hl} strokeWidth={3} className="pulse" />
        ) : null;
      })}
      {GAME_MAP.nodes.map((n) => {
        const stack = unitsAt(state, n.id);
        const node = GRAPH.node(n.id);
        return stack.map((u, i) => {
          // Fan the stack up and to the right; the last unit is drawn on top.
          const x = node.x - COUNTER_W / 2 + i * 5;
          const y = node.y - COUNTER_H / 2 - i * 5;
          return (
            <Counter key={u.id} unit={u} x={x} y={y} selected={selectedUnits.includes(u.id)} faded={u.acted && u.side === state.active} />
          );
        });
      })}
    </MapView>
  );
}
