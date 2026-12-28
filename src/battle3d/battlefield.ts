import {
  ACESFilmicToneMapping,
  Color,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  Scene,
  SphereGeometry,
  Vector3,
  WebGLRenderer,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Side, UnitType, Weather } from '../engine/types';
import { Effects } from './effects';
import { lookAround, tremble } from './kit/motion';
import { snowStrength } from './kit/weather';
import { allModels, modelsFor } from './models/forUnit';
import type { BattleModel } from './models/types';
import { createTerrain, disposeTerrain, type Place, randomFrom } from './terrain';

export interface FieldUnit {
  id: string;
  type: UnitType;
  side: Side;
  /** Steps when the battle starts. Each one is a model on the field. */
  steps: number;
  dugIn: boolean;
}

export interface FieldSetup {
  /** Drawn on the left. */
  attackers: FieldUnit[];
  /** Drawn on the right. */
  defenders: FieldUnit[];
  /** The left side is pulling out, not attacking. */
  withdrawal: boolean;
  place: Place;
  weather: Weather;
  /** Name of the location, so its scenery is the same each time. */
  seed: string;
}

export interface FieldState {
  units: ReadonlyMap<string, { steps: number; retreated: boolean }>;
  /** Shots are being traded. */
  firing: boolean;
  /** The attackers have taken the position and roll forward. */
  captured: boolean;
}

interface Light {
  sky: number;
  fill: [sky: number, ground: number, strength: number];
  sun: [colour: number, strength: number];
}

// The Ardennes game's low winter sun, and duller versions of it for worse weather.
const LIGHT: Record<Weather, Light> = {
  clear: { sky: 0xb9c9d6, fill: [0xc4d6f0, 0x8f8b80, 2.3], sun: [0xffe3c2, 4] },
  overcast: { sky: 0xaab3b8, fill: [0xdfe8f0, 0xa5a49e, 2.5], sun: [0xf2f0ea, 1.7] },
  rain: { sky: 0x808a90, fill: [0xc3cfd8, 0x7a786f, 2.9], sun: [0xdfe6ee, 1.5] },
  mud: { sky: 0x9a9c98, fill: [0xd3d8da, 0x7d7264, 2.2], sun: [0xf6e6cf, 1.8] },
};

/** Metres between one unit and the next behind it, and between models of one unit. */
const COLUMN = 10;
const ROW = 5.4;
/** From the middle of the field to the first model on each side. */
const NO_MANS_LAND = 9.5;
const PITCH = 0.31;
const FOV = 20;

interface Piece {
  unitId: string;
  model: BattleModel;
  object: Object3D;
  /** 1 on the left, facing right; -1 on the right, facing left. */
  facing: 1 | -1;
  home: Vector3;
  /** How far it rolls forward when the position is taken. */
  advance: number;
  heading: number;
  status: 'fighting' | 'leaving' | 'dead';
  /** Seconds since it was knocked out or began to move. */
  since: number;
  /** When it next fires, and how far the last shot still pushes it back. */
  reload: number;
  recoil: number;
  /** Shots left in the current burst. */
  burst: number;
  stagger: number;
}

const charred = new MeshStandardMaterial({ color: 0x3a342f, vertexColors: true, roughness: 1 });
const sacking = new MeshStandardMaterial({ color: 0x8b7a59, roughness: 1 });
/** A low, slightly curved wall of sandbags, three courses high, in front of a dug-in vehicle or squad. */
const sandbags = mergeGeometries(
  [6, 5, 4].flatMap((count, course) =>
    Array.from({ length: count }, (_, i) => {
      const along = i - (count - 1) / 2;
      return new SphereGeometry(0.5, 8, 5).scale(0.62, 0.36, 0.86).translate(-along * along * 0.09, 0.15 + course * 0.28, along * 0.78);
    }),
  ),
);

const built = new Map<string, Object3D>();
/** A copy of a model. The first copy is built, which takes a moment; the rest share its shapes. */
function copyOf(model: BattleModel): Object3D {
  let original = built.get(model.id);
  if (!original) built.set(model.id, (original = model.create()));
  return original.clone();
}

/** Builds the models one at a time while the game is idle, so the first battle opens at once. */
export function prepareModels(): void {
  const waiting = allModels.filter(({ id }) => !built.has(id));
  const next = () => {
    const model = waiting.shift();
    if (!model) return;
    if (!built.has(model.id)) built.set(model.id, model.create());
    setTimeout(next, 120);
  };
  next();
}

/** The 3D battlefield. One is kept for the whole game, because browsers limit how many may exist. */
class Battlefield {
  readonly canvas: HTMLCanvasElement;
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(FOV, 1, 1, 400);
  private readonly fill = new HemisphereLight();
  private readonly sun = new DirectionalLight();
  private readonly effects = new Effects();
  private readonly army = new Group();
  private readonly target = new Vector3();
  private terrain: Group | null = null;
  private pieces: Piece[] = [];
  private state: FieldState = { units: new Map(), firing: false, captured: false };
  private withdrawal = false;
  private halfWidth = 24;
  private distance = 100;
  private time = 0;
  private smokeDue = 0;
  private still = false;
  private last = 0;
  private readonly watcher = new ResizeObserver(() => this.resize());

  constructor() {
    this.canvas = document.createElement('canvas');
    this.renderer = new WebGLRenderer({ canvas: this.canvas, antialias: true });
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.scene.background = new Color();
    this.scene.fog = new Fog(0, 1, 2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(2048);
    this.sun.shadow.normalBias = 0.06;
    Object.assign(this.sun.shadow.camera, { left: -48, right: 48, bottom: -34, top: 34, near: 1, far: 160 });
    this.scene.add(this.fill, this.sun, this.sun.target, this.army, this.effects);
  }

  get lost(): boolean {
    return this.renderer.getContext().isContextLost();
  }

  /** Lays out a battle and shows it in `host`. `still` draws single frames without any movement. */
  open(host: HTMLElement, setup: FieldSetup, still: boolean): void {
    this.close();
    this.still = still;
    this.withdrawal = setup.withdrawal;
    this.effects.clearAll();
    this.setWeather(setup.weather);
    this.terrain = createTerrain(setup.place, setup.weather, setup.seed);
    this.scene.add(this.terrain);
    this.state = { units: new Map(), firing: false, captured: false };
    this.pieces = [...this.line(setup.attackers, 1, setup.seed), ...this.line(setup.defenders, -1, setup.seed)];

    const depth = (units: FieldUnit[]) => NO_MANS_LAND + Math.max(units.length - 1, 0) * COLUMN + 6;
    const [left, right] = [depth(setup.attackers), depth(setup.defenders)];
    this.halfWidth = Math.max((left + right) / 2, 20);
    this.target.set((right - left) / 2, 2.2, -1);
    this.sun.target.position.copy(this.target);
    this.sun.position.copy(this.target).add(new Vector3(-46, 48, 38));

    host.append(this.canvas);
    this.watcher.observe(host);
    this.resize();
    this.last = performance.now();
    if (!still) this.renderer.setAnimationLoop((now) => this.frame(now));
  }

  close(): void {
    this.renderer.setAnimationLoop(null);
    this.watcher.disconnect();
    this.canvas.remove();
    this.army.clear();
    this.pieces = [];
    if (this.terrain) {
      this.terrain.removeFromParent();
      disposeTerrain(this.terrain);
      this.terrain = null;
    }
  }

  /** Catches the field up with the battle: losses blow up, beaten units drive off. */
  update(state: FieldState): void {
    this.state = state;
    for (const [id, { steps, retreated }] of state.units) {
      const standing = this.pieces.filter((p) => p.unitId === id && p.status !== 'dead');
      // The model that says what the unit is stands first, so losses come from the other end.
      for (const piece of standing.splice(Math.max(steps, 0))) this.knockOut(piece);
      if (retreated) for (const piece of standing) if (piece.status === 'fighting') this.leave(piece);
    }
    if (this.still) this.draw();
  }

  /** Where each unit's label goes, as fractions of the picture's width and height. */
  labels(): { id: string; x: number; y: number }[] {
    const lowest = new Map<string, Piece>();
    for (const p of this.pieces) {
      const known = lowest.get(p.unitId);
      if (!known || p.home.z > known.home.z) lowest.set(p.unitId, p);
    }
    this.aim(0);
    return [...lowest].map(([id, { home }]) => {
      const middle = this.pieces.filter((p) => p.unitId === id).reduce((sum, p, _, all) => sum + p.home.x / all.length, 0);
      const at = new Vector3(middle, 0, home.z + 2.6).project(this.camera);
      return { id, x: (at.x + 1) / 2, y: (1 - at.y) / 2 };
    });
  }

  private setWeather(weather: Weather): void {
    const { sky, fill, sun } = LIGHT[weather];
    (this.scene.background as Color).setHex(sky);
    (this.scene.fog as Fog).color.setHex(sky);
    this.fill.color.setHex(fill[0]);
    this.fill.groundColor.setHex(fill[1]);
    this.fill.intensity = fill[2];
    this.sun.color.setHex(sun[0]);
    this.sun.intensity = sun[1];
    snowStrength.value = weather === 'clear' ? 0.8 : weather === 'overcast' ? 0.6 : 0;
  }

  /** Places one side's units in columns, the first nearest the enemy. */
  private line(units: FieldUnit[], facing: 1 | -1, seed: string): Piece[] {
    const random = randomFrom(`${seed}${facing}`);
    return units.flatMap((unit, column) => {
      // Filled from the middle outwards, so the last to fall stand in the centre.
      const rows = Array.from({ length: unit.steps }, (_, i) => i - (unit.steps - 1) / 2).sort((a, b) => Math.abs(a) - Math.abs(b));
      return modelsFor(unit.type, unit.side, unit.steps).map((model, i): Piece => {
        const jitter = (random() - 0.5) * 2.4;
        const home = new Vector3(
          -facing * (NO_MANS_LAND + column * COLUMN + (column % 2 ? 0.8 : 0) + jitter),
          0,
          rows[i] * ROW + (column % 2 ? 1.6 : 0) + (random() - 0.5) * 0.8,
        );
        const object = copyOf(model);
        const heading = (facing === 1 ? 0 : Math.PI) + (this.withdrawal && facing === 1 ? Math.PI : 0) + (random() - 0.5) * 0.24;
        object.position.copy(home);
        object.rotation.y = heading;
        this.army.add(object);
        if (unit.dugIn) {
          const wall = new Mesh(sandbags, sacking);
          wall.position.set(home.x + facing * (model.weapon === 'rifles' ? 2.9 : 4.4), 0, home.z);
          wall.rotation.y = facing === 1 ? 0 : Math.PI;
          wall.castShadow = wall.receiveShadow = true;
          this.army.add(wall);
        }
        return {
          unitId: unit.id,
          model,
          object,
          facing,
          home,
          // The units behind stop short of the wrecks the leading one may have left.
          advance: column ? 3 : NO_MANS_LAND * 1.1,
          heading,
          status: 'fighting',
          since: 0,
          reload: 0.3 + random() * 1.6,
          recoil: 0,
          burst: 0,
          stagger: random() * 60,
        };
      });
    });
  }

  private knockOut(piece: Piece): void {
    const { object, model } = piece;
    piece.status = 'dead';
    piece.since = 0;
    const at = object.position.clone().setY(1);
    if (model.weapon === 'rifles') {
      // The squad is gone when the smoke clears.
      if (this.still) object.visible = false;
      else this.effects.explosion(at, 0.75);
      return;
    }
    if (!this.still) this.effects.explosion(at, 1.15);
    object.traverse((part) => {
      if (part instanceof Mesh && part.name !== 'contact') part.material = charred;
    });
    const flag = object.getObjectByName('flag');
    if (flag) flag.visible = false;
    const turret = object.getObjectByName('turret');
    if (turret) {
      turret.rotation.set(0.1, 0.7 + (piece.stagger % 1), -0.12);
      turret.position.y -= 0.08;
    }
  }

  private leave(piece: Piece): void {
    piece.status = 'leaving';
    piece.since = 0;
    if (this.still) piece.object.visible = false;
  }

  private frame(now: number): void {
    const seconds = Math.min(Math.max(now - this.last, 0) / 1000, 0.1);
    this.last = now;
    this.step(seconds);
    this.draw();
  }

  private step(seconds: number): void {
    this.time += seconds;
    this.smokeDue -= seconds;
    const puff = this.smokeDue <= 0;
    if (puff) this.smokeDue = 0.13;
    for (const piece of this.pieces) {
      piece.since += seconds;
      if (piece.status === 'dead') this.smoulder(piece, puff);
      else {
        this.move(piece, seconds, puff);
        this.animate(piece, seconds);
        this.fight(piece, seconds);
      }
    }
    this.effects.update(seconds);
  }

  private smoulder({ object, model, since }: Piece, puff: boolean): void {
    if (model.weapon === 'rifles') {
      if (since > 0.12) object.visible = false;
    } else if (puff) {
      this.effects.burn(object.position.clone().setY(1.6), Math.max(0.35, 1 - since / 14));
    }
  }

  private move(piece: Piece, seconds: number, puff: boolean): void {
    const { object, facing, model } = piece;
    const pullingOut = this.withdrawal && facing === 1;
    let speed = 0;
    if (piece.status === 'leaving' || pullingOut) {
      const top = model.weapon === 'rifles' ? 4.5 : 9;
      // A withdrawal under fire crawls until the shooting is over, so it stays in view.
      speed = -facing * top * Math.min(piece.since / 1.5, 1) * (pullingOut && this.state.firing ? 0.06 : 1);
      const turn = facing === 1 ? Math.PI : 0;
      object.rotation.y += (turn - object.rotation.y) * Math.min(1, seconds * 2.5);
    } else if (this.state.captured && facing === 1) {
      const gone = object.position.x - piece.home.x;
      speed = Math.max(0, Math.min(5, (piece.advance - gone) * 0.9));
    }
    object.position.x += speed * seconds;
    if (Math.abs(speed) > 1 && model.weapon !== 'rifles' && puff && Math.abs(object.position.x - this.target.x) < this.halfWidth + 8) {
      this.effects.dust(object.position.clone().add(new Vector3(-Math.sign(speed) * 3, 0, 0)));
    }
    if (model.weapon === 'rifles') object.position.y = Math.abs(speed) > 0.5 ? Math.abs(Math.sin(this.time * 9 + piece.stagger)) * 0.12 : 0;
  }

  private animate(piece: Piece, seconds: number): void {
    const { object, stagger, model } = piece;
    piece.recoil = Math.max(0, piece.recoil - seconds * 3);
    if (model.weapon === 'rifles') {
      for (const [i, name] of ['front', 'rear'].entries()) {
        const pair = object.getObjectByName(name);
        if (pair) pair.rotation.y = Math.sin((this.time + stagger) * 0.7 + i * 2.1) * 0.02;
      }
      return;
    }
    const body = object.getObjectByName('body');
    const turret = object.getObjectByName('turret');
    if (!body || !turret) return;
    tremble(body, this.time + stagger);
    body.rotation.z += piece.recoil * (model.weapon === 'cannon' ? 0.05 : 0.01);
    // The turret stays on the enemy, whichever way the hull points.
    const bearing = (piece.facing === 1 ? 0 : Math.PI) - object.rotation.y;
    turret.rotation.y = bearing + lookAround(this.time + stagger, [0, 0.09, -0.05, 0.04]);
  }

  private fight(piece: Piece, seconds: number): void {
    if (!this.state.firing || piece.status !== 'fighting') return;
    // A unit pulling out does not shoot back.
    if (this.withdrawal && piece.facing === 1) return;
    piece.reload -= seconds;
    if (piece.reload > 0) return;
    const enemies = this.pieces.filter((p) => p.facing !== piece.facing && p.status === 'fighting');
    if (!enemies.length) return;
    const { weapon } = piece.model;
    if (piece.burst <= 0) piece.burst = weapon === 'cannon' ? 1 : 3 + Math.floor(Math.random() * 4);
    piece.burst--;
    piece.reload =
      piece.burst > 0 ? (weapon === 'rifles' ? 0.1 : 0.13) : weapon === 'cannon' ? 1.8 + Math.random() * 2.2 : 0.7 + Math.random() * 1.4;
    this.shoot(piece, enemies[Math.floor(Math.random() * enemies.length)]);
  }

  private shoot(piece: Piece, enemy: Piece): void {
    const { model, object } = piece;
    const big = model.weapon === 'cannon';
    const mount = object.getObjectByName('turret') ?? object;
    mount.updateWorldMatrix(true, false);
    const muzzle = model.muzzles[Math.floor(Math.random() * model.muzzles.length)];
    const from = mount.localToWorld(new Vector3(...muzzle));
    const to = enemy.object.position
      .clone()
      .add(new Vector3((Math.random() - 0.5) * 6, big ? 0.1 : Math.random() * 1.4, (Math.random() - 0.5) * 5));
    piece.recoil = 1;
    this.effects.muzzleFlash(from, to.clone().sub(from).normalize(), big);
    this.effects.tracer(from, to, big, () => {
      if (big || to.y < 0.6) this.effects.dirt(to, big);
      else this.effects.sparks(to);
    });
  }

  private aim(drift: number): void {
    const side = Math.sin(drift * 0.17) * 0.035;
    this.camera.position.set(
      this.target.x + Math.sin(side) * this.distance,
      this.target.y + Math.sin(PITCH) * this.distance,
      this.target.z + Math.cos(PITCH) * this.distance,
    );
    this.camera.lookAt(this.target);
    this.camera.updateMatrixWorld();
  }

  private draw(): void {
    this.aim(this.still ? 0 : this.time);
    this.renderer.render(this.scene, this.camera);
  }

  private resize(): void {
    const { clientWidth: width, clientHeight: height } = this.canvas;
    if (!width || !height) return;
    const ratio = Math.min(devicePixelRatio, 2);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    const half = Math.tan((FOV / 2) * (Math.PI / 180));
    // Far enough back to fit both armies across, and four rows of vehicles up and down.
    this.distance = Math.max(this.halfWidth / (half * this.camera.aspect) + 8, 8.6 / half);
    const fog = this.scene.fog as Fog;
    fog.near = this.distance + 14;
    fog.far = this.distance + 75;
    this.camera.updateProjectionMatrix();
    this.effects.setScale((height * ratio) / (2 * half));
    this.draw();
  }
}

export type { Battlefield };

let field: Battlefield | null = null;

/** The battlefield, or null where the browser cannot draw 3D. */
export function getBattlefield(): Battlefield | null {
  if (field?.lost) field = null;
  try {
    return (field ??= new Battlefield());
  } catch {
    return null;
  }
}
