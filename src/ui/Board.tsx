import { unitsAt, visibleNodes } from '../engine/game';
import { GRAPH } from '../engine/graph';
import type { GameState, Side } from '../engine/types';
import { GAME_MAP } from '../data/map';
import { COUNTER_H, COUNTER_W, Counter, UnknownCounter } from './Counter';
import { MapView } from './MapView';

interface Props {
  state: GameState;
  /** Whose eyes the board is drawn through (fog of war); null shows everything. */
  viewer: Side | null;
  selectedNode: string | null;
  selectedUnits: string[];
  moveTargets: Set<string>;
  attackTargets: Set<string>;
  dropTargets: Set<string>;
  onNodeClick: (id: string) => void;
  onHover: (id: string | null) => void;
}

export function Board({ state, viewer, selectedNode, selectedUnits, moveTargets, attackTargets, dropTargets, onNodeClick, onHover }: Props) {
  const seen = viewer ? visibleNodes(state, viewer) : null;
  return (
    <MapView
      map={GAME_MAP}
      control={state.control}
      selectedNode={selectedNode}
      onNodeClick={onNodeClick}
      onNodeHover={onHover}
      blownBridges={state.blownBridges}
    >
      {GAME_MAP.nodes.map((n) => {
        const hl = attackTargets.has(n.id) ? '#e53935' : moveTargets.has(n.id) ? '#2e7d32' : dropTargets.has(n.id) ? '#ef6c00' : null;
        return hl ? (
          <circle key={`hl-${n.id}`} cx={n.x} cy={n.y} r={22} fill={hl} fillOpacity={0.18} stroke={hl} strokeWidth={3} className="pulse" />
        ) : null;
      })}
      {GAME_MAP.nodes.map((n) => {
        const stack = unitsAt(state, n.id);
        const node = GRAPH.node(n.id);
        if (stack.length === 0) return null;
        const x = node.x - COUNTER_W / 2;
        const y = node.y - COUNTER_H / 2;
        // Fog of war: an enemy stack out of sight shows as a single unknown marker.
        if (viewer && seen && stack[0].side !== viewer && !seen.has(n.id)) {
          return <UnknownCounter key={`fog-${n.id}`} side={stack[0].side} x={x} y={y} />;
        }
        // Fan the stack up and to the right; the last unit is drawn on top.
        return stack.map((u, i) => (
          <Counter
            key={u.id}
            unit={u}
            x={x + i * 5}
            y={y - i * 5}
            selected={selectedUnits.includes(u.id)}
            faded={u.acted && u.side === state.active}
          />
        ));
      })}
    </MapView>
  );
}
