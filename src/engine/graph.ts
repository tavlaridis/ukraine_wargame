import { TEST_MAP } from '../data/map';
import type { EdgeType, GameMap, MapNode } from './types';

export interface Neighbour {
  id: string;
  type: EdgeType;
}

export class Graph {
  readonly nodes = new Map<string, MapNode>();
  readonly adj = new Map<string, Neighbour[]>();

  constructor(map: GameMap) {
    for (const n of map.nodes) {
      this.nodes.set(n.id, n);
      this.adj.set(n.id, []);
    }
    for (const e of map.edges) {
      if (!this.nodes.has(e.a) || !this.nodes.has(e.b)) {
        throw new Error(`Edge ${e.a}-${e.b} references an unknown node`);
      }
      this.adj.get(e.a)!.push({ id: e.b, type: e.type });
      this.adj.get(e.b)!.push({ id: e.a, type: e.type });
    }
  }

  node(id: string): MapNode {
    const n = this.nodes.get(id);
    if (!n) throw new Error(`Unknown node ${id}`);
    return n;
  }

  neighbours(id: string): Neighbour[] {
    return this.adj.get(id) ?? [];
  }

  edgeType(a: string, b: string): EdgeType | null {
    return this.neighbours(a).find((n) => n.id === b)?.type ?? null;
  }

  has(id: string, tag: MapNode['tags'][number]): boolean {
    return this.node(id).tags.includes(tag);
  }

  isCity(id: string): boolean {
    return this.has(id, 'city') || this.has(id, 'major_city');
  }
}

export const GRAPH = new Graph(TEST_MAP);
