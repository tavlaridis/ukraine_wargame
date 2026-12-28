import { BoxGeometry, type BufferGeometry, CylinderGeometry, Group } from 'three';
import type { Side } from '../../engine/types';
import { bakeOcclusion } from '../kit/occlusion';
import { camouflage, part, tint } from '../kit/parts';
import {
  BAND,
  bar,
  CAMOUFLAGE_METRES,
  SHOE,
  slab,
  taper,
  type TrackRun,
  trackMesh,
  trackRubber,
  vehicleMaterials,
  wheel,
} from '../kit/vehicle';
import { weather } from '../kit/weather';
import { CANVAS, flag, GUNMETAL, type Livery, LIVERY } from './livery';
import type { BattleModel } from './types';

// Infantry carriers used by both sides: the tracked BMP-2 and the eight-wheeled BTR.
// Dimensions are in metres, x forward, y up, z to the right.

// ---- BMP-2

const BMP_DECK = 1.5;
const BMP_TRACKS: TrackRun = {
  wheels: [1.9, 1.12, 0.34, -0.44, -1.22, -2.0].map((x) => ({ x, y: 0.33 + BAND + SHOE, r: 0.33 })),
  sprocket: { x: 2.72, y: 0.82, r: 0.27 },
  idler: { x: -2.75, y: 0.72, r: 0.24 },
  centre: 1.3,
  width: 0.36,
};
const BMP_BORE: [number, number, number] = [3.0, 0.62, 0];

function bmpHull(paint: Livery): BufferGeometry[] {
  const pieces = [
    ...trackRubber(BMP_TRACKS),
    tint(slab([[-3.1, 0.5], [2.3, 0.45], [3.3, 0.95], [-3.2, 1.05]], 2.15), paint.lower),
    // Sharp wedge nose with a very shallow front plate, sides leaning in.
    tint(
      taper(slab([[-3.3, 1.0], [3.5, 0.98], [3.42, 1.1], [1.15, BMP_DECK], [-3.2, BMP_DECK + 0.06]], 3.0, 0.04), 1.05, BMP_DECK, 0.84),
      paint.hull,
    ),
    // Ribbed engine cover on the front plate.
    ...Array.from({ length: 5 }, (_, i) =>
      tint(new BoxGeometry(0.07, 0.05, 1.05).rotateZ(-0.17).translate(2.55 - i * 0.24, 1.29 + i * 0.041, 0.55), paint.fittings),
    ),
    // Driver's hatch, and the four roof hatches over the troops.
    tint(new CylinderGeometry(0.29, 0.32, 0.12, 12).translate(1.1, BMP_DECK + 0.05, -0.75), paint.fittings),
    ...[-1.55, -2.45].flatMap((x) =>
      [-0.5, 0.5].map((z) => tint(new BoxGeometry(0.78, 0.07, 0.8).translate(x, BMP_DECK + 0.08, z), paint.turret)),
    ),
    // Rear doors, which hold fuel.
    ...[-0.55, 0.55].map((z) => tint(new BoxGeometry(0.22, 0.75, 0.95).translate(-3.32, 1.08, z), paint.fittings)),
  ];
  for (const s of [-1, 1]) {
    pieces.push(
      tint(new BoxGeometry(5.9, 0.1, 0.4).translate(-0.1, 1.16, s * 1.36), paint.hull),
      tint(new BoxGeometry(4.6, 0.2, 0.06).translate(-0.5, 1.04, s * 1.55), paint.fittings),
      ...BMP_TRACKS.wheels.map((circle) => tint(wheel({ ...circle, r: 0.22 }, 0.29, s * BMP_TRACKS.centre, 10), paint.fittings)),
      tint(new CylinderGeometry(0.08, 0.08, 0.1, 8).rotateZ(Math.PI / 2).translate(2.95, 1.24, s * 1.0), 0xd8d2b8),
    );
  }
  pieces.push(tint(bar([-2.6, 1.68, 0.95], [-1.2, 1.68, 0.95], 0.15, 0.15, 8), CANVAS));
  return pieces;
}

function bmpTurret(paint: Livery): BufferGeometry[] {
  const [x, y] = BMP_BORE;
  return [
    tint(new CylinderGeometry(0.72, 1.08, 0.52, 18).scale(1.08, 1, 1).translate(0, 0.27, 0), paint.turret),
    tint(new BoxGeometry(0.5, 0.36, 0.5).translate(0.72, 0.36, 0), paint.turret),
    // Long thin 30 mm cannon.
    tint(bar([0.9, 0.38, 0], [1.6, 0.46, 0], 0.11, 0.08, 8), paint.fittings),
    tint(bar([1.5, 0.45, 0], [x, y, 0], 0.062, 0.055, 7), GUNMETAL),
    tint(bar([x - 0.2, y - 0.015, 0], [x, y, 0], 0.085, 0.085, 7), GUNMETAL),
    // Hatches, sight, and the missile tube on the roof.
    ...[-0.38, 0.38].map((z) => tint(new CylinderGeometry(0.26, 0.28, 0.1, 12).translate(-0.1, 0.57, z), paint.fittings)),
    tint(new BoxGeometry(0.24, 0.2, 0.22).translate(0.4, 0.62, -0.36), paint.fittings),
    tint(bar([-0.25, 0.62, 0], [-0.25, 0.86, 0], 0.05), GUNMETAL),
    tint(bar([-0.85, 0.94, 0], [0.4, 1.0, 0], 0.12, 0.12, 9), paint.lower),
    ...[-1, 1].flatMap((s) =>
      [0, 1, 2].map((i) =>
        tint(bar([0.35 - i * 0.18, 0.4, s * 0.9], [0.55 - i * 0.18, 0.56, s * 1.04], 0.055, 0.055, 6), GUNMETAL),
      ),
    ),
  ];
}

// ---- BTR

const BTR_DECK = 1.95;
const AXLES = [2.45, 1.15, -0.55, -1.85];
const TYRE = { r: 0.56, centre: 1.22 };
const BTR_BORE: [number, number, number] = [2.35, 0.66, 0];

function btrHull(paint: Livery): BufferGeometry[] {
  const pieces = [
    tint(slab([[-3.3, 0.72], [2.7, 0.6], [3.5, 1.05], [-3.5, 1.15]], 1.9), paint.lower),
    // Boat hull: pointed nose, sides leaning in to the roof.
    tint(
      taper(slab([[-3.6, 1.1], [3.45, 1.02], [3.62, 1.2], [2.35, BTR_DECK], [-2.5, BTR_DECK], [-3.65, 1.6]], 2.75, 0.05), 1.2, BTR_DECK, 0.7),
      paint.hull,
    ),
    // Windows with their covers up, engine grilles, roof hatches.
    ...[-0.45, 0.45].flatMap((z) => [
      tint(new BoxGeometry(0.05, 0.24, 0.5).rotateZ(0.93).translate(2.68, 1.79, z), 0x1d2a31),
      tint(new BoxGeometry(0.36, 0.05, 0.56).rotateZ(0.2).translate(2.55, BTR_DECK + 0.08, z), paint.fittings),
      tint(new CylinderGeometry(0.28, 0.3, 0.1, 12).translate(1.75, BTR_DECK + 0.03, z), paint.fittings),
      tint(new BoxGeometry(0.9, 0.06, 0.6).translate(-2.0, BTR_DECK + 0.02, z), paint.fittings),
    ]),
    tint(bar([-1.5, BTR_DECK + 0.14, 0.75], [-0.6, BTR_DECK + 0.14, 0.75], 0.14, 0.14, 8), CANVAS),
  ];
  for (const s of [-1, 1]) {
    pieces.push(
      ...AXLES.flatMap((x) => [
        tint(wheel({ x, y: TYRE.r, r: TYRE.r }, 0.26, s * TYRE.centre, 18), 0x2b2a29),
        tint(wheel({ x, y: TYRE.r, r: TYRE.r - 0.04 }, 0.38, s * TYRE.centre, 18), 0x2b2a29),
        tint(wheel({ x, y: TYRE.r, r: 0.27 }, 0.41, s * TYRE.centre, 10), paint.fittings),
      ]),
      // Shelf over the wheels, side door between the second and third, exhaust.
      tint(new BoxGeometry(5.7, 0.07, 0.42).translate(0.25, 1.18, s * 1.25), paint.fittings),
      tint(new BoxGeometry(0.62, 0.85, 0.1).rotateX(-s * 0.4).translate(0.3, 1.42, s * 1.24), paint.turret),
      tint(bar([-3.3, 1.42, s * 1.18], [-2.2, 1.42, s * 1.22], 0.12, 0.12, 8), GUNMETAL),
      tint(new CylinderGeometry(0.09, 0.09, 0.1, 8).rotateZ(Math.PI / 2).translate(3.35, 1.42, s * 0.85), 0xd8d2b8),
    );
  }
  return pieces;
}

function btrTurret(paint: Livery): BufferGeometry[] {
  const [x, y] = BTR_BORE;
  return [
    tint(new CylinderGeometry(0.52, 0.72, 0.44, 14).translate(0, 0.22, 0), paint.turret),
    tint(new BoxGeometry(0.95, 0.3, 0.34).translate(0.25, 0.52, 0), paint.turret),
    tint(bar([0.6, 0.54, 0], [x, y, 0], 0.075, 0.055, 7), GUNMETAL),
    tint(bar([x - 0.2, y - 0.013, 0], [x, y, 0], 0.085, 0.085, 7), GUNMETAL),
    tint(new BoxGeometry(0.34, 0.26, 0.24).translate(0.12, 0.62, -0.36), paint.fittings),
  ];
}

// ---- both

function carrier(side: Side, kind: 'bmp' | 'btr'): BattleModel {
  const paint = LIVERY[side];
  const tracked = kind === 'bmp';
  const deck = tracked ? BMP_DECK : BTR_DECK;
  return {
    id: `${kind}-${side}`,
    weapon: 'autocannon',
    muzzles: [tracked ? BMP_BORE : BTR_BORE],
    create() {
      const materials = vehicleMaterials(camouflage(paint.hull, paint.patches));
      const model = new Group();
      const top = part('turret', tracked ? bmpTurret(paint) : btrTurret(paint), materials.painted, CAMOUFLAGE_METRES);
      top.position.set(tracked ? 0.05 : 0.95, deck, 0);
      const body = new Group();
      body.name = 'body';
      body.add(part('hull', tracked ? bmpHull(paint) : btrHull(paint), materials.painted, CAMOUFLAGE_METRES), top);
      body.add(flag(side, tracked ? [-2.95, deck, -1.05] : [-2.6, deck, -0.8]));
      model.add(body);
      if (tracked) model.add(trackMesh(BMP_TRACKS, materials.metal));
      weather(model, {
        gun: { ahead: 1.2, above: deck + 0.2 },
        chips: { ahead: 2.6, lowest: 0.9 },
        mudHeight: tracked ? 1.4 : 1.6,
        snowAbove: deck - 0.1,
      });
      bakeOcclusion(model);
      return model;
    },
  };
}

export const bmps: Record<Side, BattleModel> = { RU: carrier('RU', 'bmp'), UA: carrier('UA', 'bmp') };
export const btrs: Record<Side, BattleModel> = { RU: carrier('RU', 'btr'), UA: carrier('UA', 'btr') };
