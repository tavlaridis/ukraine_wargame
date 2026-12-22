import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { unitsAt, visibleNodes } from '../engine/game';
import { GRAPH } from '../engine/graph';
import type { GameState, Side, Unit } from '../engine/types';
import { GAME_MAP } from '../data/map';
import { COUNTER_H, COUNTER_W, Counter, SIDE_COLOURS, UnknownCounter } from './Counter';
import { DONBAS_NODES, DonbasDiamond } from './Donbas';
import { MapView, type ScreenPoint } from './MapView';

interface Props {
  state: GameState;
  /** Whose eyes the board is drawn through (fog of war); null shows everything. */
  viewer: Side | null;
  selectedNode: string | null;
  selectedUnits: string[];
  moveTargets: Set<string>;
  /** Movement points each move target costs, shown as a badge under it. */
  moveCosts?: Map<string, number>;
  /** The route to the move target under the pointer, drawn on the map. */
  moveRoute?: string[] | null;
  attackTargets: Set<string>;
  dropTargets: Set<string>;
  onNodeClick: (id: string) => void;
  onHover: (id: string | null) => void;
  /** A location to point out, e.g. a reinforcement arrival point under the mouse in the ticker. */
  highlightNode?: string | null;
  /** A click on open map, away from any location. */
  onBackgroundClick?: () => void;
  overlay?: (toScreen: (x: number, y: number) => ScreenPoint) => ReactNode;
}

interface Flash {
  key: number;
  node: string;
  side: Side;
}

/** The first value seen with the current key: a new object only when its contents change. */
function useStable<T>(value: T, key: (v: T) => string): T {
  const ref = useRef<{ key: string; value: T } | null>(null);
  const k = key(value);
  if (!ref.current || ref.current.key !== k) ref.current = { key: k, value };
  return ref.current.value;
}

/** Locations that changed hands with the last action, so the board can flash them. */
function useCaptureFlashes(state: GameState): Flash[] {
  const prev = useRef(state.control);
  const [flashes, setFlashes] = useState<Flash[]>([]);
  useEffect(() => {
    const before = prev.current;
    prev.current = state.control;
    if (before === state.control) return;
    const changed = Object.keys(state.control).filter((id) => before[id] && before[id] !== state.control[id]);
    // A new game or a loaded save changes everything at once: no fireworks.
    if (changed.length === 0 || changed.length > 6) return;
    const key = state.history.length;
    setFlashes(changed.map((node) => ({ key, node, side: state.control[node] })));
    // Not cancelled by the next action, which would leave the marks on the map for good.
    setTimeout(() => setFlashes((f) => (f[0]?.key === key ? [] : f)), 1600);
  }, [state.control, state.history.length]);
  return flashes;
}

/** The last combat, kept on the board for its animation even after the next action clears it. */
function useCombatBurst(state: GameState) {
  const [burst, setBurst] = useState<{ key: number; c: NonNullable<GameState['lastCombat']> } | null>(null);
  const c = state.lastCombat;
  const key = state.history.length;
  useEffect(() => {
    if (!c) return;
    setBurst({ key, c });
    setTimeout(() => setBurst((b) => (b?.key === key ? null : b)), 2300);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c]);
  return burst;
}

export function Board({
  state,
  viewer,
  selectedNode,
  selectedUnits,
  moveTargets,
  moveCosts,
  moveRoute,
  attackTargets,
  dropTargets,
  onNodeClick,
  onHover,
  highlightNode,
  onBackgroundClick,
  overlay,
}: Props) {
  const seen = useMemo(() => (viewer ? visibleNodes(state, viewer) : null), [state, viewer]);
  // Against the computer, show on the map itself what the human can't see.
  // Kept stable between actions, so the map underneath isn't redrawn on hover.
  const fogKey = seen && state.options.fog && state.options.cpu ? GAME_MAP.nodes.filter((n) => !seen.has(n.id)).map((n) => n.id).join(',') : null;
  const fogged = useMemo(() => (fogKey === null ? undefined : new Set(fogKey ? fogKey.split(',') : [])), [fogKey]);
  // The engine hands out fresh control and bridge objects with every action.
  // Keep the old ones while their contents are the same, so the memoised map
  // underneath (geography, roads, locations, territory) is only rebuilt when a
  // location changes hands or a bridge goes up.
  const control = useStable(state.control, (c) => Object.keys(c).map((k) => `${k}=${c[k]}`).join());
  const blownBridges = useStable(state.blownBridges, (b) => b.join());
  const flashes = useCaptureFlashes(state);
  const burst = useCombatBurst(state);

  // Every counter is drawn from one flat list in the engine's unit order, so
  // React keeps each unit's element as it moves and the move can slide.
  const stackIndex = new Map<string, number>();
  const counters: { unit: Unit; x: number; y: number; dx: number; dy: number }[] = [];
  const fogMarkers: { node: string; side: Side }[] = [];
  for (const n of GAME_MAP.nodes) {
    const stack = unitsAt(state, n.id);
    if (stack.length === 0) continue;
    if (viewer && seen && stack[0].side !== viewer && !seen.has(n.id)) {
      fogMarkers.push({ node: n.id, side: stack[0].side });
      continue;
    }
    stack.forEach((u, i) => stackIndex.set(u.id, i));
  }
  for (const u of state.units) {
    const i = stackIndex.get(u.id);
    if (i === undefined) continue;
    const node = GRAPH.node(u.node);
    // Fan the stack up and to the right; the last unit is drawn on top.
    counters.push({ unit: u, x: node.x, y: node.y, dx: -COUNTER_W / 2 + i * 5, dy: -COUNTER_H / 2 - i * 5 });
  }

  return (
    <MapView
      map={GAME_MAP}
      control={control}
      selectedNode={selectedNode}
      onNodeClick={onNodeClick}
      onNodeHover={onHover}
      blownBridges={blownBridges}
      fogged={fogged}
      onBackgroundClick={onBackgroundClick && (() => onBackgroundClick())}
      overlay={overlay}
      underlay={
        <>
          {GAME_MAP.nodes.map((n) => {
            const hl = attackTargets.has(n.id) ? '#e53935' : moveTargets.has(n.id) ? '#2e7d32' : dropTargets.has(n.id) ? '#ef6c00' : null;
            return hl ? (
              <circle key={`hl-${n.id}`} cx={n.x} cy={n.y} r={22} fill={hl} fillOpacity={0.18} stroke={hl} strokeWidth={3} className="pulse" />
            ) : null;
          })}
          {moveRoute && moveRoute.length > 1 && (
            <polyline
              points={moveRoute.map((id) => `${GRAPH.node(id).x},${GRAPH.node(id).y}`).join(' ')}
              fill="none"
              stroke="#1b5e20"
              strokeWidth={5}
              strokeDasharray="10 7"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={0.8}
              pointerEvents="none"
            />
          )}
          {highlightNode && <ArrivalMarker node={highlightNode} />}
          {flashes.map((f) => {
            const n = GRAPH.node(f.node);
            return (
              <g key={`cap-${f.key}-${f.node}`} className="capture-flash" style={{ transformOrigin: `${n.x}px ${n.y}px` }}>
                <circle cx={n.x} cy={n.y} r={26} fill="none" stroke={SIDE_COLOURS[f.side].fill} strokeWidth={5} />
              </g>
            );
          })}
        </>
      }
    >
      {fogMarkers.map((m) => {
        const node = GRAPH.node(m.node);
        return (
          <g key={`fog-${m.node}`} data-node={m.node} pointerEvents="all" onMouseEnter={() => onHover(m.node)} onMouseLeave={() => onHover(null)}>
            <UnknownCounter side={m.side} x={node.x} y={node.y} />
          </g>
        );
      })}
      {/* Counters answer the pointer like their location: hover for the summary, click to select. */}
      {counters.map(({ unit, x, y, dx, dy }) => (
        <g
          key={unit.id}
          data-node={unit.node}
          pointerEvents="all"
          style={{ cursor: 'pointer' }}
          onMouseEnter={() => onHover(unit.node)}
          onMouseLeave={() => onHover(null)}
        >
          <Counter unit={unit} x={x} y={y} onMap={{ dx, dy }} animate selected={selectedUnits.includes(unit.id)} faded={unit.acted && unit.side === state.active} />
        </g>
      ))}
      {/* Donbas objectives stay marked even under a stack: the diamond moves to the counter's left edge. */}
      {DONBAS_NODES.map((n) => (
        <g key={`donbas-${n.id}`} pointerEvents="none" transform={`translate(${n.x},${n.y})`}>
          <g className="zoom-scaled">
            <g transform={state.units.some((u) => u.node === n.id) ? `translate(${-COUNTER_W / 2 - 4},0)` : undefined}>
              <DonbasDiamond holder={control[n.id]} />
            </g>
          </g>
        </g>
      ))}
      {moveCosts &&
        [...moveCosts].map(([id, cost]) => {
          const n = GRAPH.node(id);
          return (
            <g key={`mp-${id}`} className="mp-badge" pointerEvents="none" transform={`translate(${n.x},${n.y})`}>
              <g className="zoom-scaled">
                <g transform="translate(36,0)">
                  <rect x={-17} y={-9} width={34} height={18} rx={9} fill="#1b5e20" stroke="#fff" strokeWidth={1.5} />
                  <text y={4.5} textAnchor="middle" fill="#fff" fontSize={11} fontWeight="bold" fontFamily="system-ui, sans-serif">
                    {cost} MP
                  </text>
                </g>
              </g>
            </g>
          );
        })}
      {burst && (
        <CombatBurst
          key={`boom-${burst.key}`}
          target={burst.c.target}
          from={burst.c.from}
          heavy={burst.c.defenderLosses + burst.c.attackerLosses > 0}
          side={burst.c.attackerSide}
        />
      )}
    </MapView>
  );
}

/** A bright ring and crosshair on a location, so it can be found at a glance. */
function ArrivalMarker({ node }: { node: string }) {
  const n = GRAPH.node(node);
  return (
    <g className="arrival-marker" pointerEvents="none">
      <circle cx={n.x} cy={n.y} r={34} fill="#ffd54f" fillOpacity={0.25} stroke="#ff8f00" strokeWidth={4} />
      <circle cx={n.x} cy={n.y} r={34} fill="none" stroke="#ff8f00" strokeWidth={3} className="arrival-ping" style={{ transformOrigin: `${n.x}px ${n.y}px` }} />
      {[0, 90, 180, 270].map((a) => {
        const r = (a * Math.PI) / 180;
        return (
          <line key={a} x1={n.x + Math.cos(r) * 38} y1={n.y + Math.sin(r) * 38} x2={n.x + Math.cos(r) * 54} y2={n.y + Math.sin(r) * 54} stroke="#ff8f00" strokeWidth={4} strokeLinecap="round" />
        );
      })}
    </g>
  );
}

/** Shells arcing from the attackers onto the target, then a blast. */
function CombatBurst({ target, from, heavy, side }: { target: string; from: string; heavy: boolean; side: Side }) {
  const t = GRAPH.node(target);
  const f = GRAPH.node(from);
  const colour = SIDE_COLOURS[side].fill;
  return (
    <g className="combat-burst" pointerEvents="none">
      {f.id !== t.id && (
        <line x1={f.x} y1={f.y} x2={t.x} y2={t.y} stroke={colour} strokeWidth={4} strokeLinecap="round" className="salvo" pathLength={1} />
      )}
      <g className="blast" style={{ transformOrigin: `${t.x}px ${t.y}px` }}>
        <circle cx={t.x} cy={t.y} r={heavy ? 30 : 20} fill="#ffb300" opacity={0.75} />
        <circle cx={t.x} cy={t.y} r={heavy ? 18 : 12} fill="#fff3c4" />
        {Array.from({ length: 8 }, (_, i) => {
          const a = (i / 8) * Math.PI * 2;
          const r1 = heavy ? 24 : 16;
          const r2 = heavy ? 42 : 30;
          return (
            <line
              key={i}
              x1={t.x + Math.cos(a) * r1}
              y1={t.y + Math.sin(a) * r1}
              x2={t.x + Math.cos(a) * r2}
              y2={t.y + Math.sin(a) * r2}
              stroke="#e65100"
              strokeWidth={3}
              strokeLinecap="round"
            />
          );
        })}
      </g>
      <circle cx={t.x} cy={t.y} r={14} fill="#5d4037" className="smoke" style={{ transformOrigin: `${t.x}px ${t.y}px` }} />
    </g>
  );
}
