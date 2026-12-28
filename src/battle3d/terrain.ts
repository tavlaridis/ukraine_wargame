import {
  BoxGeometry,
  BufferAttribute,
  type BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Weather } from '../engine/types';
import { tint } from './kit/parts';

// The ground the battle is fought over: a field with a road through it, and behind it a tree
// line or a town. x runs along the road, z towards the viewer.

export type Place = 'field' | 'town' | 'city';

interface Season {
  field: number;
  stubble: number;
  /** Lies in patches where there is any. */
  cover: number;
  coverAmount: number;
  road: number;
}

const SEASON: Record<Weather, Season> = {
  clear: { field: 0x8a7d5b, stubble: 0x9d8f68, cover: 0xe3e8ec, coverAmount: 0.5, road: 0x6f675a },
  overcast: { field: 0x7d745a, stubble: 0x8c8262, cover: 0xd3d9dd, coverAmount: 0.42, road: 0x625c52 },
  rain: { field: 0x5f5a42, stubble: 0x6e694c, cover: 0x47443a, coverAmount: 0.4, road: 0x4b4740 },
  mud: { field: 0x5b4a35, stubble: 0x6b583e, cover: 0x3d3124, coverAmount: 0.55, road: 0x45392b },
};

/** The same scenery every time a place is fought over. */
export function randomFrom(seed: string): () => number {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

/** Smooth noise between 0 and 1. */
function noise(x: number, y: number): number {
  const at = (i: number, j: number) => {
    const n = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
    return n - Math.floor(n);
  };
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const [u, v] = [smooth(x - i), smooth(y - j)];
  return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
}

const ramp = (from: number, to: number, value: number) => {
  const t = Math.min(Math.max((value - from) / (to - from), 0), 1);
  return t * t * (3 - 2 * t);
};

const ROAD_Z = 0;
/** Beyond this the ground may rise and fall. Vehicles stand on the flat part. */
const FLAT = 13;

function ground(season: Season, random: () => number): Mesh {
  const geometry = new PlaneGeometry(240, 100, 300, 125).rotateX(-Math.PI / 2).translate(0, 0, -22);
  const { position } = geometry.attributes;
  const colours = new Float32Array(position.count * 3);
  const craters = Array.from({ length: 9 }, () => ({ x: (random() - 0.5) * 60, z: -11 + random() * 22, r: 0.9 + random() * 1.3 }));
  const offset = random() * 100;
  const colour = new Color();
  const [field, stubble, cover, road, earth] = [season.field, season.stubble, season.cover, season.road, 0x3f3528].map((c) => new Color(c));
  for (let i = 0; i < position.count; i++) {
    const [x, z] = [position.getX(i), position.getZ(i)];
    const big = noise(x * 0.09 + offset, z * 0.11);
    const small = noise(x * 0.5 + offset, z * 0.55);
    colour.copy(field).lerp(stubble, small * 0.7 + (Math.sin(z * 2.6 + big * 2) > 0.2 ? 0.3 : 0));
    const patch = big * 0.62 + small * 0.38;
    colour.lerp(cover, ramp(1 - season.coverAmount - 0.08, 1 - season.coverAmount + 0.1, patch) * 0.9);
    const fromRoad = Math.abs(z - ROAD_Z - Math.sin(x * 0.03 + offset) * 1.2);
    colour.lerp(road, 1 - ramp(1.7, 2.6, fromRoad + small * 0.5));
    // Wheel ruts.
    if (fromRoad > 0.5 && fromRoad < 1.1) colour.multiplyScalar(0.86);
    for (const crater of craters) {
      const d = Math.hypot(x - crater.x, (z - crater.z) * 1.1) / crater.r;
      if (d < 1.7) colour.lerp(earth, (1 - ramp(0.8, 1.7, d)) * 0.85);
    }
    colour.toArray(colours, i * 3);
    const rise = ramp(FLAT, FLAT + 26, -z);
    position.setY(i, rise * (1.2 + big * 3.4));
  }
  geometry.setAttribute('color', new BufferAttribute(colours, 3));
  geometry.computeVertexNormals();
  const mesh = new Mesh(geometry, new MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
  mesh.receiveShadow = true;
  return mesh;
}

function tree(x: number, z: number, height: number, pine: boolean, snowy: boolean, random: () => number): BufferGeometry[] {
  const trunk = tint(new CylinderGeometry(0.1, 0.2, height * (pine ? 0.3 : 0.6), 5).translate(x, height * (pine ? 0.15 : 0.3), z), 0x4a3d30);
  if (pine) {
    return [
      trunk,
      ...[0, 1, 2].map((i) =>
        tint(
          new ConeGeometry(height * (0.25 - i * 0.055), height * 0.42, 7).rotateY(random() * 3).translate(x, height * (0.4 + i * 0.22), z),
          i === 2 && snowy ? 0x9fb0a8 : [0x33422f, 0x3a4a34, 0x445440][i],
        ),
      ),
    ];
  }
  // Bare in winter: branches climbing the trunk, shorter towards the top.
  return [
    tint(new CylinderGeometry(0.03, 0.16, height, 5).translate(x, height / 2, z), 0x4a3d30),
    ...Array.from({ length: 11 }, (_, i) => {
      const up = 0.32 + (i / 11) * 0.58;
      return tint(
        new CylinderGeometry(0.01, 0.07, height * (1.02 - up) * 0.75, 4)
          .translate(0, height * (1.02 - up) * 0.375, 0)
          .rotateZ(0.55 + random() * 0.45)
          .rotateY(i * 2.4 + random() * 0.6)
          .translate(x, height * up, z),
        0x5d5145,
      );
    }),
  ];
}

/** A farmhouse with a pitched roof. */
function house(x: number, z: number, snowy: boolean, random: () => number): BufferGeometry[] {
  const [w, h, d] = [5 + random() * 3, 2.7, 4.5];
  const turn = (random() - 0.5) * 0.5;
  const wall = [0xc9c0a8, 0xa9b4b0, 0xb9a184, 0x9c8f7a][Math.floor(random() * 4)];
  const place = (piece: BufferGeometry) => piece.rotateY(turn).translate(x, 0.4, z);
  return [
    tint(place(new BoxGeometry(w, h, d).translate(0, h / 2, 0)), wall),
    tint(
      place(new CylinderGeometry(0.02, 1, 1, 4, 1).rotateY(Math.PI / 4).scale((w + 0.8) * 0.72, 2, (d + 0.8) * 0.72).translate(0, h + 1, 0)),
      snowy ? 0xb9bfc4 : [0x6d4437, 0x5a5a5c, 0x74604a][Math.floor(random() * 3)],
    ),
    ...[-0.28, 0.05, 0.3].map((at) => tint(place(new BoxGeometry(0.7, 0.9, 0.1).translate(at * w, 1.5, d / 2 + 0.01)), 0x2b3238)),
    tint(place(new BoxGeometry(0.6, 1.5, 0.6).translate(w * 0.25, h + 1.4, -0.6)), 0x7a5648),
  ];
}

/** A panel-built block of flats, some of its windows burnt out. */
function flats(x: number, z: number, floors: number, random: () => number): BufferGeometry[] {
  const [w, d, floor] = [11 + random() * 9, 7, 2.7];
  const h = floors * floor;
  const wall = [0xb7b2a5, 0xa8a59b, 0xbfae95, 0x9aa0a1][Math.floor(random() * 4)];
  const pieces = [
    tint(new BoxGeometry(w, h, d).translate(x, h / 2, z), wall),
    tint(new BoxGeometry(w + 0.3, 0.5, d + 0.3).translate(x, h + 0.2, z), 0x77746c),
  ];
  const across = Math.floor(w / 2.1);
  for (let row = 0; row < floors; row++) {
    for (let i = 0; i < across; i++) {
      const at = x - w / 2 + (i + 0.5) * (w / across);
      const burnt = random() < 0.12;
      if (burnt) pieces.push(tint(new BoxGeometry(1.7, 2, 0.06).translate(at, row * floor + 1.9, z + d / 2), 0x3a3733));
      pieces.push(tint(new BoxGeometry(1.15, 1.25, 0.14).translate(at, row * floor + 1.55, z + d / 2), burnt ? 0x121212 : 0x3b4952));
    }
  }
  return pieces;
}

/** Builds the whole landscape. Its own geometry and materials are dropped by `disposeTerrain`. */
export function createTerrain(place: Place, weather: Weather, seed: string): Group {
  const random = randomFrom(seed);
  const snowy = weather === 'clear' || weather === 'overcast';
  const pieces: BufferGeometry[] = [];
  const row = (z: number, step: number, add: (x: number, z: number) => void) => {
    for (let x = -80; x < 80; x += step * (0.7 + random() * 0.6)) add(x, z - random() * 4);
  };
  if (place === 'city') {
    row(-24, 22, (x, z) => pieces.push(...flats(x, z, 3 + Math.floor(random() * 3), random)));
    row(-42, 19, (x, z) => pieces.push(...flats(x, z, 5 + Math.floor(random() * 5), random)));
  } else if (place === 'town') {
    row(-18, 13, (x, z) => pieces.push(...house(x, z, snowy, random)));
    row(-34, 26, (x, z) => pieces.push(...flats(x, z, 3 + Math.floor(random() * 3), random)));
  } else {
    // Now and then a farm in front of the wood.
    const farm = (random() - 0.5) * 40;
    pieces.push(...house(farm, -17, snowy, random), ...house(farm + 9, -19, snowy, random));
  }
  const pines = random() < 0.6;
  row(place === 'field' ? -27 : -29, place === 'field' ? 2.2 : 9, (x, z) =>
    pieces.push(...tree(x, z, 5 + random() * 4, pines && random() < 0.8, snowy, random)),
  );
  row(-15, 17, (x, z) => pieces.push(...tree(x, z, 4 + random() * 2.5, false, snowy, random)));

  const scenery = new Mesh(
    mergeGeometries(pieces.map((piece) => piece.deleteAttribute('uv'))),
    new MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true }),
  );
  scenery.castShadow = scenery.receiveShadow = true;
  const terrain = new Group();
  terrain.add(ground(SEASON[weather], random), scenery);
  return terrain;
}

export function disposeTerrain(terrain: Group): void {
  terrain.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    object.geometry.dispose();
    (object.material as MeshStandardMaterial).dispose();
  });
}
