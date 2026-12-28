import { BoxGeometry, type BufferGeometry, CylinderGeometry, Group, LatheGeometry, Vector2 } from 'three';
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

// The low, round-turreted tanks both armies fought with: the T-72 on the Russian side, the
// T-64 on the Ukrainian. Dimensions are in metres, x forward, y up, z to the right.

const DECK = 1.42;
const TRACKS: TrackRun = {
  wheels: [2.05, 1.22, 0.39, -0.44, -1.27, -2.1].map((x) => ({ x, y: 0.37 + BAND + SHOE, r: 0.37 })),
  sprocket: { x: -2.92, y: 0.76, r: 0.3 },
  idler: { x: 2.88, y: 0.76, r: 0.27 },
  centre: 1.38,
  width: 0.5,
};
const BORE: [number, number, number] = [5.35, 0.66, 0];

function hull(paint: Livery): BufferGeometry[] {
  const pieces = [
    ...trackRubber(TRACKS),
    tint(slab([[-3.1, 0.55], [2.5, 0.45], [3.35, 0.98], [-3.2, 1.05]], 2.2), paint.lower),
    // Long sloping front plate, flat deck, engine at the rear.
    tint(slab([[-3.3, 1.02], [3.42, 0.98], [2.05, DECK], [-3.15, DECK]], 2.25, 0.04), paint.hull),
    tint(new BoxGeometry(1.7, 0.05, 1.9).translate(-2.25, DECK + 0.01, 0), paint.fittings),
    // Splash board on the front plate.
    ...[-1, 1].map((s) =>
      tint(new BoxGeometry(0.05, 0.14, 1).rotateY(s * 0.5).translate(2.45, 1.33, s * 0.45), paint.fittings),
    ),
    // Fuel drums across the back, and the unditching log under them.
    ...[-0.62, 0.62].map((z) => tint(wheel({ x: -3.62, y: 1.34, r: 0.3 }, 1.1, z, 12), paint.hull)),
    tint(bar([-3.42, 0.9, -1.35], [-3.42, 0.9, 1.35], 0.11, 0.11, 7), 0x5b4a33),
  ];
  // Explosive armour bricks on the front plate.
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 6; i++) {
      pieces.push(
        tint(
          new BoxGeometry(0.34, 0.1, 0.3).rotateZ(-0.31).translate(3.08 - row * 0.37, 1.14 + row * 0.118, (i - 2.5) * 0.35),
          i % 2 === row % 2 ? paint.hull : paint.turret,
        ),
      );
    }
  }
  for (const s of [-1, 1]) {
    pieces.push(
      // Track guards with stowage bins, and the skirt hanging from them.
      tint(new BoxGeometry(6.5, 0.05, 0.62).translate(-0.02, 1.2, s * 1.42), paint.fittings),
      tint(new BoxGeometry(3.9, 0.24, 0.5).translate(-0.9, 1.34, s * 1.42), paint.hull),
      ...Array.from({ length: 5 }, (_, i) =>
        tint(new BoxGeometry(0.98, 0.42, 0.05).translate(2.1 - i * 1.02, 0.99, s * 1.74), i % 2 ? paint.hull : paint.turret),
      ),
      ...TRACKS.wheels.map((circle) => tint(wheel({ ...circle, r: 0.27 }, 0.4, s * TRACKS.centre, 12), paint.fittings)),
      tint(new CylinderGeometry(0.09, 0.09, 0.1, 8).rotateZ(Math.PI / 2).translate(2.62, 1.32, s * 0.85), 0xd8d2b8),
    );
  }
  return pieces;
}

function turret(paint: Livery): BufferGeometry[] {
  const dome = new LatheGeometry(
    ([[1.02, 0], [1.16, 0.12], [1.12, 0.36], [0.86, 0.62], [0.5, 0.74], [0, 0.77]] as const).map(([r, y]) => new Vector2(r, y)),
    22,
  );
  const [x, y] = BORE;
  const pieces = [
    tint(dome.scale(1.16, 1.12, 1.12), paint.turret),
    // Gun in its canvas cover, with the fume extractor part way along.
    tint(bar([0.95, 0.44, 0], [1.75, 0.49, 0], 0.27, 0.17, 10), CANVAS),
    tint(bar([1.6, 0.48, 0], [x, y, 0], 0.125, 0.105, 10), paint.turret),
    tint(bar([3.2, 0.555, 0], [3.85, 0.588, 0], 0.18, 0.18, 10), paint.fittings),
    tint(bar([x - 0.14, y, 0], [x + 0.02, y, 0], 0.13, 0.13, 10), GUNMETAL),
    // Stowage bin round the back.
    tint(taper(new BoxGeometry(0.72, 0.46, 1.7).translate(-1.45, 0.44, 0), 0.2, 0.7, 0.9), paint.fittings),
    tint(bar([-1.4, 0.76, -0.7], [-1.4, 0.76, 0.6], 0.13, 0.13, 8), CANVAS),
    // Commander's cupola and heavy machine gun, gunner's sight and hatch.
    tint(new CylinderGeometry(0.34, 0.4, 0.26, 14).translate(-0.2, 0.92, 0.5), paint.fittings),
    tint(new BoxGeometry(0.62, 0.17, 0.15).translate(0.05, 1.22, 0.5), GUNMETAL),
    tint(bar([0.3, 1.24, 0.5], [1.25, 1.3, 0.5], 0.045), GUNMETAL),
    tint(new BoxGeometry(0.42, 0.28, 0.32).translate(0.42, 0.86, -0.46), paint.fittings),
    tint(new BoxGeometry(0.03, 0.17, 0.22).translate(0.64, 0.88, -0.46), 0x18242c),
    tint(new CylinderGeometry(0.27, 0.3, 0.12, 12).translate(-0.28, 0.87, -0.5), paint.fittings),
  ];
  for (const s of [-1, 1]) {
    // Wedges of explosive armour either side of the gun.
    for (let i = 0; i < 4; i++) {
      const angle = 0.36 + i * 0.36;
      pieces.push(
        tint(
          slab([[0, 0], [0.42, 0.08], [0.08, 0.42], [-0.1, 0.42]], 0.46)
            .translate(1.08, 0.14, 0)
            .rotateY(-s * angle),
          i % 2 ? paint.hull : paint.fittings,
        ),
      );
    }
    // Smoke grenade launchers.
    for (let i = 0; i < 4; i++) {
      const at = 1.0 + i * 0.14;
      pieces.push(tint(bar([0.62 - i * 0.17, 0.62, s * at], [0.86 - i * 0.17, 0.78, s * (at + 0.12)], 0.06, 0.06, 6), GUNMETAL));
    }
  }
  return pieces;
}

function tank(side: Side): BattleModel {
  const paint = LIVERY[side];
  return {
    id: `tank-${side}`,
    weapon: 'cannon',
    muzzles: [BORE],
    create() {
      const materials = vehicleMaterials(camouflage(paint.hull, paint.patches));
      const model = new Group();
      const top = part('turret', turret(paint), materials.painted, CAMOUFLAGE_METRES);
      top.position.set(0.25, DECK, 0);
      const body = new Group();
      body.name = 'body';
      body.add(part('hull', hull(paint), materials.painted, CAMOUFLAGE_METRES), top, flag(side, [-2.9, DECK, -1.35]));
      model.add(body, trackMesh(TRACKS, materials.metal));
      weather(model, {
        engineDeck: { behind: -1.4, below: 1.6 },
        gun: { ahead: 1.8, above: 1.7 },
        chips: { ahead: 2.4, lowest: 0.8 },
        mudHeight: 1.5,
        snowAbove: 1.3,
      });
      bakeOcclusion(model);
      return model;
    },
  };
}

export const tanks: Record<Side, BattleModel> = { RU: tank('RU'), UA: tank('UA') };
