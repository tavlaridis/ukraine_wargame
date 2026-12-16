import type { GameMap, MapEdge, MapNode, NodeTag, Side } from '../engine/types';
import raw from './map.json';

// The full map lives in map.json so it can be edited in the in-game map editor
// (Editor button) and pasted back without touching code.

export const NODE_TAGS: NodeTag[] = [
  'city',
  'major_city',
  'port',
  'kyiv',
  'donbas',
  'supply_ru',
  'supply_ua',
  'foreign',
  'airfield',
];

export const EDGE_TYPES: MapEdge['type'][] = ['highway', 'road', 'minor', 'crossing'];

interface RawNode {
  id: string;
  name: string;
  x: number;
  y: number;
  tags: string[];
  owner?: string;
}

/** Turn parsed JSON into a GameMap, checking it as it goes. Throws on bad data. */
export function parseMap(data: unknown): GameMap {
  const d = data as { nodes?: RawNode[]; edges?: { a: string; b: string; type: string }[] };
  if (!d || !Array.isArray(d.nodes) || !Array.isArray(d.edges)) throw new Error('A map needs "nodes" and "edges" arrays.');
  const nodes: MapNode[] = d.nodes.map((n) => ({
    id: String(n.id),
    name: String(n.name),
    x: Number(n.x),
    y: Number(n.y),
    tags: (n.tags ?? []).filter((t): t is NodeTag => NODE_TAGS.includes(t as NodeTag)),
    owner: (n.owner === 'RU' ? 'RU' : 'UA') as Side,
  }));
  const edges: MapEdge[] = d.edges.map((e) => ({
    a: String(e.a),
    b: String(e.b),
    type: (EDGE_TYPES.includes(e.type as MapEdge['type']) ? e.type : 'road') as MapEdge['type'],
  }));
  const errors = validateMap({ nodes, edges });
  if (errors.length) throw new Error(errors.join(' '));
  return { nodes, edges };
}

/** Problems that would break the game engine. Empty when the map is usable. */
export function validateMap(map: GameMap): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  for (const n of map.nodes) {
    if (!n.id || ids.has(n.id)) errors.push(`Duplicate or empty node id "${n.id}".`);
    ids.add(n.id);
    if (!Number.isFinite(n.x) || !Number.isFinite(n.y)) errors.push(`Node ${n.id} has no position.`);
  }
  const seen = new Set<string>();
  for (const e of map.edges) {
    if (!ids.has(e.a) || !ids.has(e.b)) errors.push(`Link ${e.a}–${e.b} names an unknown location.`);
    if (e.a === e.b) errors.push(`Link ${e.a}–${e.b} joins a location to itself.`);
    const key = [e.a, e.b].sort().join('|');
    if (seen.has(key)) errors.push(`Link ${e.a}–${e.b} appears twice.`);
    seen.add(key);
  }
  return errors;
}

/** Serialise a map one node / edge per line, so diffs of map.json stay readable. */
export function formatMap(map: GameMap): string {
  const node = (n: MapNode) => {
    const o: Record<string, unknown> = { id: n.id, name: n.name, x: Math.round(n.x), y: Math.round(n.y), tags: n.tags };
    if (n.owner === 'RU') o.owner = 'RU';
    return '    ' + JSON.stringify(o).replace(/":/g, '": ').replace(/,"/g, ', "');
  };
  const edge = (e: MapEdge) => `    {"a": "${e.a}", "b": "${e.b}", "type": "${e.type}"}`;
  return `{\n  "nodes": [\n${map.nodes.map(node).join(',\n')}\n  ],\n  "edges": [\n${map.edges.map(edge).join(',\n')}\n  ]\n}\n`;
}

export const GAME_MAP: GameMap = parseMap(raw);
