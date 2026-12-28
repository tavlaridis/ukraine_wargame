import { BoxGeometry, type BufferGeometry, Group, LatheGeometry, MeshStandardMaterial, SphereGeometry, Vector2 } from 'three';
import type { Side } from '../../engine/types';
import { bakeOcclusion } from '../kit/occlusion';
import { mottle, part, tint } from '../kit/parts';
import { bar } from '../kit/vehicle';
import { weather } from '../kit/weather';
import type { BattleModel } from './types';

// Soldiers with the bodies and poses of the Ardennes figures, in modern kit. A standing soldier
// is about 3 units tall, x forward, y up, z to the right. Heads, hands and weapons are larger
// than life, as on tabletop miniatures.
const METRES_PER_UNIT = 0.78;

type Spot = [x: number, y: number, z: number];

interface Kit {
  uniform: number;
  trousers: number;
  vest: number;
  helmet: number;
  pack: number;
  /** Cloth bands on both arms, which tell the sides apart. */
  band: number;
}

const SKIN = 0xb98a6a;
const GUNMETAL = 0x2a2c30;
const BOOTS = 0x3a2e22;

const KITS: Record<Side, Record<'line' | 'light', Kit>> = {
  RU: {
    line: { uniform: 0x5f6b49, trousers: 0x576243, vest: 0x424a32, helmet: 0x55603f, pack: 0x4b5238, band: 0xc23a2c },
    light: { uniform: 0x6d6f58, trousers: 0x5d5f4c, vest: 0x3b3d33, helmet: 0x4a4e3c, pack: 0x55543f, band: 0xc23a2c },
  },
  UA: {
    line: { uniform: 0x8d8a66, trousers: 0x837f5c, vest: 0x5f6244, helmet: 0x74734f, pack: 0x6d6a48, band: 0xf2c91d },
    light: { uniform: 0x77806a, trousers: 0x6a6450, vest: 0x4b4d39, helmet: 0x666a4c, pack: 0x7b6b4a, band: 0xf2c91d },
  },
};

/** Where the joints are. Left is negative z. */
interface Pose {
  hip: Spot;
  neck: Spot;
  /** Each leg from knee to foot, and each arm from elbow to hand: left, then right. */
  legs: [[Spot, Spot], [Spot, Spot]];
  arms: [[Spot, Spot], [Spot, Spot]];
  weapon: () => BufferGeometry[];
}

/** An assault rifle: stock, body with a curved magazine under it, thin barrel. */
function rifle(butt: Spot, muzzle: Spot): BufferGeometry[] {
  const along = (t: number, drop = 0): Spot => [
    butt[0] + (muzzle[0] - butt[0]) * t,
    butt[1] + (muzzle[1] - butt[1]) * t - drop,
    butt[2] + (muzzle[2] - butt[2]) * t,
  ];
  return [
    tint(bar(butt, along(0.25), 0.09, 0.06), GUNMETAL),
    tint(bar(along(0.22), along(0.72), 0.095, 0.08), GUNMETAL),
    tint(bar(along(0.7), muzzle, 0.04), GUNMETAL),
    tint(bar(along(0.45), along(0.55, 0.38), 0.075, 0.065), 0x4b3527),
    tint(bar(along(0.3, 0.02), along(0.24, 0.24), 0.06, 0.05), GUNMETAL),
  ];
}

const advancing: Pose = {
  hip: [0, 1.42, 0],
  neck: [0.22, 2.3, 0],
  legs: [
    [[0.5, 0.88, -0.2], [0.42, 0.14, -0.22]],
    [[-0.12, 0.76, 0.2], [-0.62, 0.16, 0.22]],
  ],
  arms: [
    [[0.32, 1.78, -0.55], [0.86, 1.86, -0.1]],
    [[-0.08, 1.72, 0.58], [0.42, 1.76, 0.3]],
  ],
  weapon: () => rifle([0.12, 1.84, 0.36], [1.6, 1.98, -0.2]),
};

const kneeling: Pose = {
  hip: [-0.05, 0.92, 0],
  neck: [0.2, 1.78, 0],
  legs: [
    [[0.62, 0.86, -0.24], [0.6, 0.14, -0.24]],
    [[0.05, 0.18, 0.24], [-0.7, 0.15, 0.24]],
  ],
  arms: [
    [[0.68, 1.3, -0.3], [1.02, 1.62, 0.04]],
    [[0.32, 1.35, 0.6], [0.6, 1.6, 0.22]],
  ],
  weapon: () => rifle([0.3, 1.68, 0.24], [1.85, 1.78, 0.04]),
};

const standing: Pick<Pose, 'hip' | 'neck' | 'legs'> = {
  hip: [0, 1.45, 0],
  neck: [0.12, 2.36, 0],
  legs: [
    [[0.34, 0.82, -0.22], [0.36, 0.14, -0.26]],
    [[-0.1, 0.78, 0.22], [-0.36, 0.14, 0.3]],
  ],
};

const aiming: Pose = {
  ...standing,
  arms: [
    [[0.6, 1.98, -0.38], [0.98, 2.24, 0.02]],
    [[0.24, 1.94, 0.62], [0.55, 2.2, 0.24]],
  ],
  weapon: () => rifle([0.24, 2.27, 0.24], [1.85, 2.36, 0.02]),
};

/** An anti-tank launcher on the right shoulder. */
const launcher: Pose = {
  ...standing,
  arms: [
    [[0.55, 1.85, -0.35], [0.8, 2.3, 0.2]],
    [[0.2, 1.8, 0.62], [0.42, 2.2, 0.42]],
  ],
  weapon: () => [
    tint(bar([-0.95, 2.46, 0.42], [1.2, 2.6, 0.36], 0.15, 0.15, 9), 0x4c523a),
    tint(bar([1.05, 2.59, 0.365], [1.3, 2.605, 0.36], 0.2, 0.2, 9), GUNMETAL),
    tint(bar([-1.05, 2.455, 0.42], [-0.85, 2.465, 0.42], 0.2, 0.18, 9), GUNMETAL),
    tint(new BoxGeometry(0.32, 0.22, 0.16).translate(0.4, 2.36, 0.24), GUNMETAL),
  ],
};

function soldier(kit: Kit, pose: Pose): BufferGeometry[] {
  const { hip, neck, legs, arms, weapon } = pose;
  const lean = Math.atan2(neck[0] - hip[0], neck[1] - hip[1]);
  const head: Spot = [neck[0] + 0.07, neck[1] + 0.25, neck[2]];
  const onBack = (piece: BufferGeometry) => piece.rotateZ(-lean).translate(...hip);
  const pieces = [
    tint(bar(hip, neck, 0.32, 0.32, 9), kit.uniform),
    tint(bar(hip, [hip[0] - 0.02, hip[1] - 0.24, 0], 0.34, 0.36, 9), kit.uniform),
    tint(bar([neck[0], neck[1] - 0.14, -0.42], [neck[0], neck[1] - 0.14, 0.42], 0.17, 0.17, 8), kit.uniform),
    // Body armour with magazine pouches, and a small pack.
    onBack(tint(new BoxGeometry(0.72, 0.62, 0.74).translate(0, 0.5, 0), kit.vest)),
    ...[-0.24, 0, 0.24].map((z) => onBack(tint(new BoxGeometry(0.14, 0.28, 0.19).translate(0.42, 0.34, z), kit.pack))),
    onBack(tint(new BoxGeometry(0.28, 0.52, 0.5).translate(-0.48, 0.52, 0), kit.pack)),
    tint(new SphereGeometry(0.23, 9, 7).translate(...head), SKIN),
    // High-cut helmet.
    tint(
      new LatheGeometry(
        [[0.33, -0.1], [0.33, 0.03], [0.3, 0.17], [0.2, 0.28], [0, 0.32]].map(([r, y]) => new Vector2(r, y)),
        12,
      ).translate(head[0] - 0.02, head[1] + 0.05, head[2]),
      kit.helmet,
    ),
    tint(new BoxGeometry(0.1, 0.1, 0.16).translate(head[0] + 0.3, head[1] + 0.2, head[2]), GUNMETAL),
    ...weapon(),
  ];
  for (const [index, side] of [-1, 1].entries()) {
    const [knee, foot] = legs[index];
    const [elbow, hand] = arms[index];
    const shoulder: Spot = [neck[0], neck[1] - 0.14, side * 0.42];
    const at = (t: number): Spot => [0, 1, 2].map((i) => shoulder[i] + (elbow[i] - shoulder[i]) * t) as Spot;
    pieces.push(
      tint(bar([hip[0], hip[1] - 0.05, side * 0.17], knee, 0.2, 0.17), kit.trousers),
      tint(bar(knee, foot, 0.17, 0.13), kit.trousers),
      tint(new SphereGeometry(0.18, 7, 5).translate(...knee), kit.vest),
      tint(new BoxGeometry(0.46, 0.2, 0.23).translate(foot[0] + 0.1, Math.max(foot[1] - 0.04, 0.1), foot[2]), BOOTS),
      tint(bar(shoulder, elbow, 0.16, 0.13), kit.uniform),
      tint(bar(at(0.35), at(0.75), 0.18, 0.17), kit.band),
      tint(bar(elbow, hand, 0.13, 0.1), kit.uniform),
      tint(new SphereGeometry(0.125, 7, 5).translate(...hand), BOOTS),
    );
  }
  return pieces;
}

interface Member {
  pose: Pose;
  x: number;
  z: number;
  turn: number;
}

/** Two pairs. Each pair is one part, so the pairs can move separately. */
const SQUADS: Record<'line' | 'light', [Member[], Member[]]> = {
  line: [
    [
      { pose: kneeling, x: 1.2, z: 1.45, turn: 0.05 },
      { pose: advancing, x: 1.35, z: -1.35, turn: 0.1 },
    ],
    [
      { pose: launcher, x: -1.3, z: 1.25, turn: 0.05 },
      { pose: aiming, x: -1.2, z: -1.0, turn: -0.05 },
    ],
  ],
  light: [
    [
      { pose: aiming, x: 1.25, z: 1.3, turn: 0 },
      { pose: kneeling, x: 1.1, z: -1.4, turn: 0.1 },
    ],
    [
      { pose: advancing, x: -1.3, z: 1.2, turn: -0.1 },
      { pose: advancing, x: -1.2, z: -1.15, turn: 0.1 },
    ],
  ],
};

function squad(side: Side, kind: 'line' | 'light'): BattleModel {
  return {
    id: `infantry-${kind}-${side}`,
    weapon: 'rifles',
    muzzles: SQUADS[kind][0].map(({ pose, x, z }) => [
      (x + 1.8) * METRES_PER_UNIT,
      (pose.neck[1] - 0.05) * METRES_PER_UNIT,
      z * METRES_PER_UNIT,
    ]),
    create() {
      const cloth = new MeshStandardMaterial({ vertexColors: true, map: mottle(0.7, 1), roughness: 0.92 });
      const model = new Group();
      SQUADS[kind].forEach((members, index) => {
        const pieces = members.flatMap(({ pose, x, z, turn }) =>
          soldier(KITS[side][kind], pose).map((piece) =>
            piece.rotateY(turn).translate(x, 0, z).scale(METRES_PER_UNIT, METRES_PER_UNIT, METRES_PER_UNIT),
          ),
        );
        model.add(part(index ? 'rear' : 'front', pieces, cloth));
      });
      weather(model, { mudHeight: 0.8, snowAbove: 50 });
      bakeOcclusion(model);
      return model;
    },
  };
}

export const lineInfantry: Record<Side, BattleModel> = { RU: squad('RU', 'line'), UA: squad('UA', 'line') };
export const lightInfantry: Record<Side, BattleModel> = { RU: squad('RU', 'light'), UA: squad('UA', 'light') };
