import { BoxGeometry, type Mesh, MeshStandardMaterial } from 'three';
import type { Side } from '../../engine/types';
import { part, tint } from '../kit/parts';
import { bar } from '../kit/vehicle';

/** Paint and markings for one side's vehicles. */
export interface Livery {
  hull: number;
  lower: number;
  turret: number;
  fittings: number;
  /** Camouflage sprayed over the hull colour. */
  patches: number[];
  /** Flag stripes, top to bottom. */
  flag: number[];
}

export const LIVERY: Record<Side, Livery> = {
  RU: {
    hull: 0x5b6142,
    lower: 0x3f422f,
    turret: 0x656b49,
    fittings: 0x4a4e37,
    patches: [0x474d33],
    flag: [0xe8e6de, 0x2c4fa0, 0xb5281f],
  },
  UA: {
    hull: 0x87835c,
    lower: 0x57553d,
    turret: 0x918d64,
    fittings: 0x66633f,
    patches: [0x565f3d, 0x3c4030],
    flag: [0x2463b8, 0xf2c91d],
  },
};

export const GUNMETAL = 0x33353a;
export const CANVAS = 0x7d7656;

/**
 * An aerial with the side's flag on it, larger than life so the sides can be told apart.
 * It is a part of its own, because camouflage would dull its colours.
 */
export function flag(side: Side, [x, y, z]: [number, number, number]): Mesh {
  const stripes = LIVERY[side].flag;
  const height = 0.72 / stripes.length;
  return part(
    'flag',
    [
      tint(bar([x, y, z], [x, y + 1.9, z], 0.03, 0.02, 5), GUNMETAL),
      ...stripes.map((colour, i) =>
        tint(new BoxGeometry(1.1, height, 0.04).translate(x - 0.57, y + 1.86 - height * (i + 0.5), z), colour),
      ),
    ],
    new MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }),
  );
}
