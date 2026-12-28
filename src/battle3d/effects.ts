import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  MeshBasicMaterial,
  NormalBlending,
  Object3D,
  Points,
  ShaderMaterial,
  Vector3,
} from 'three';

// Smoke, fire, flying dirt and tracers. Everything moves by elapsed time, and each kind draws
// in one call however much there is of it.

interface Particle {
  at: Vector3;
  velocity: Vector3;
  gravity: number;
  age: number;
  life: number;
  from: number;
  to: number;
  colour: Color;
  opacity: number;
}

type Burst = Partial<Omit<Particle, 'age' | 'colour'>> & Pick<Particle, 'at' | 'life'> & { colour: number };

/** Soft round puffs that always face the viewer. */
class Puffs extends Points<BufferGeometry, ShaderMaterial> {
  private live: Particle[] = [];

  constructor(
    private readonly capacity: number,
    glowing: boolean,
  ) {
    const geometry = new BufferGeometry();
    for (const [name, size] of [['position', 3], ['tint', 4], ['size', 1]] as const) {
      geometry.setAttribute(name, new BufferAttribute(new Float32Array(capacity * size), size).setUsage(DynamicDrawUsage));
    }
    geometry.setDrawRange(0, 0);
    super(
      geometry,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: glowing ? AdditiveBlending : NormalBlending,
        uniforms: { pixelsPerUnit: { value: 1 } },
        vertexShader: /* glsl */ `
          attribute vec4 tint;
          attribute float size;
          uniform float pixelsPerUnit;
          varying vec4 vTint;
          void main() {
            vTint = tint;
            vec4 view = modelViewMatrix * vec4(position, 1.0);
            gl_Position = projectionMatrix * view;
            gl_PointSize = size * pixelsPerUnit / -view.z;
          }`,
        fragmentShader: /* glsl */ `
          varying vec4 vTint;
          void main() {
            float d = length(gl_PointCoord - 0.5) * 2.0;
            float edge = 1.0 - smoothstep(0.35, 1.0, d);
            // Lit a little from above, so a puff looks round.
            float shade = mix(1.12, 0.78, gl_PointCoord.y);
            gl_FragColor = vec4(vTint.rgb * shade, vTint.a * edge);
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.frustumCulled = false;
    this.renderOrder = glowing ? 3 : 2;
  }

  puff({ at, colour, ...rest }: Burst): void {
    if (this.live.length >= this.capacity) this.live.shift();
    this.live.push({
      velocity: new Vector3(),
      gravity: 0,
      from: 1,
      to: 1,
      opacity: 1,
      ...rest,
      at: at.clone(),
      age: 0,
      colour: new Color(colour),
    });
  }

  clearAll(): void {
    this.live = [];
    this.geometry.setDrawRange(0, 0);
  }

  update(seconds: number): void {
    const { position, tint, size } = this.geometry.attributes;
    this.live = this.live.filter((p) => (p.age += seconds) < p.life);
    this.live.forEach((p, i) => {
      p.velocity.y -= p.gravity * seconds;
      p.at.addScaledVector(p.velocity, seconds);
      if (p.gravity && p.at.y < 0.05) p.at.y = 0.05;
      const t = p.age / p.life;
      position.setXYZ(i, p.at.x, p.at.y, p.at.z);
      size.setX(i, p.from + (p.to - p.from) * Math.sqrt(t));
      tint.setXYZW(i, p.colour.r, p.colour.g, p.colour.b, p.opacity * Math.min(1, t * 12) * (1 - t));
    });
    this.geometry.setDrawRange(0, this.live.length);
    for (const attribute of [position, tint, size]) attribute.needsUpdate = true;
  }
}

interface Tracer {
  from: Vector3;
  to: Vector3;
  age: number;
  flight: number;
  length: number;
  width: number;
  landed: () => void;
}

const MAX_TRACERS = 48;
const vary = (spread: number) => (Math.random() - 0.5) * 2 * spread;

export class Effects extends Group {
  private readonly smoke = new Puffs(420, false);
  private readonly fire = new Puffs(180, true);
  private readonly streaks = new InstancedMesh(
    new BoxGeometry(1, 1, 1),
    new MeshBasicMaterial({ color: 0xffd9a0, transparent: true, blending: AdditiveBlending, depthWrite: false }),
    MAX_TRACERS,
  );
  private tracers: Tracer[] = [];
  private readonly pose = new Object3D();

  constructor() {
    super();
    this.streaks.count = 0;
    this.streaks.frustumCulled = false;
    this.add(this.smoke, this.fire, this.streaks);
  }

  /** Puffs are sized in pixels, so they need to know how big a metre is on screen. */
  setScale(pixelsPerUnit: number): void {
    for (const puffs of [this.smoke, this.fire]) puffs.material.uniforms.pixelsPerUnit.value = pixelsPerUnit;
  }

  clearAll(): void {
    this.smoke.clearAll();
    this.fire.clearAll();
    this.tracers = [];
    this.streaks.count = 0;
  }

  muzzleFlash(at: Vector3, along: Vector3, big: boolean): void {
    const size = big ? 3 : 0.9;
    this.fire.puff({ at, colour: 0xffb050, life: big ? 0.16 : 0.08, from: size, to: size * 1.5 });
    this.fire.puff({ at, colour: 0xfff0c0, life: 0.07, from: size * 0.5, to: size * 0.6 });
    if (!big) return;
    for (let i = 0; i < 7; i++) {
      this.smoke.puff({
        at,
        colour: 0xc4bfb4,
        opacity: 0.5,
        life: 0.9 + Math.random() * 0.7,
        from: 0.6,
        to: 2.6,
        velocity: along.clone().multiplyScalar(1 + Math.random() * 7).add(new Vector3(vary(0.6), Math.random() * 0.9, vary(0.6))),
      });
    }
  }

  tracer(from: Vector3, to: Vector3, big: boolean, landed: () => void): void {
    if (this.tracers.length >= MAX_TRACERS) return;
    const speed = big ? 190 : 110;
    this.tracers.push({
      from: from.clone(),
      to: to.clone(),
      age: 0,
      flight: from.distanceTo(to) / speed,
      length: big ? 3.5 : 1.8,
      width: big ? 0.13 : 0.06,
      landed,
    });
  }

  /** Earth thrown up by a shot that misses. */
  dirt(at: Vector3, big: boolean): void {
    const count = big ? 12 : 2;
    for (let i = 0; i < count; i++) {
      this.smoke.puff({
        at,
        colour: i % 3 ? 0x5e5140 : 0x8a7f6d,
        opacity: 0.85,
        life: big ? 0.8 + Math.random() * 0.7 : 0.5,
        from: big ? 0.6 : 0.25,
        to: big ? 2 : 0.8,
        gravity: big ? 9 : 4,
        velocity: new Vector3(vary(big ? 2.2 : 0.5), (big ? 4 : 1.2) + Math.random() * (big ? 5 : 1), vary(big ? 2.2 : 0.5)),
      });
    }
  }

  sparks(at: Vector3): void {
    for (let i = 0; i < 3; i++) {
      this.fire.puff({
        at,
        colour: 0xffc060,
        life: 0.25,
        from: 0.35,
        to: 0.1,
        gravity: 9,
        velocity: new Vector3(vary(4), 2 + Math.random() * 3, vary(4)),
      });
    }
  }

  explosion(at: Vector3, size = 1): void {
    this.fire.puff({ at, colour: 0xfff3d0, life: 0.14, from: 5 * size, to: 7 * size });
    for (let i = 0; i < 16; i++) {
      this.fire.puff({
        at,
        colour: i % 2 ? 0xff7a1c : 0xffb23c,
        opacity: 0.9,
        life: 0.35 + Math.random() * 0.45,
        from: 1.1 * size,
        to: 3 * size,
        velocity: new Vector3(vary(3.5), 1 + Math.random() * 5, vary(3.5)).multiplyScalar(size),
      });
    }
    for (let i = 0; i < 18; i++) {
      this.smoke.puff({
        at,
        colour: i % 3 ? 0x2a2724 : 0x57504a,
        opacity: 0.8,
        life: 1.3 + Math.random() * 1.6,
        from: 1.2 * size,
        to: 4.4 * size,
        velocity: new Vector3(vary(2.2), 1.2 + Math.random() * 3.4, vary(2.2)).multiplyScalar(size),
      });
    }
    this.dirt(at, true);
  }

  /** One breath of the smoke and flame over a burning vehicle. */
  burn(at: Vector3, strength: number): void {
    this.smoke.puff({
      at: at.clone().add(new Vector3(vary(0.4), 0.3, vary(0.4))),
      colour: 0x24211f,
      opacity: 0.62 * strength,
      life: 2.6 + Math.random(),
      from: 0.9,
      to: 4,
      velocity: new Vector3(0.9 + vary(0.3), 1.9 + Math.random() * 0.7, vary(0.3)),
    });
    this.fire.puff({
      at: at.clone().add(new Vector3(vary(0.7), 0, vary(0.5))),
      colour: Math.random() < 0.5 ? 0xff7a1c : 0xffa63c,
      opacity: 0.75 * strength,
      life: 0.4 + Math.random() * 0.25,
      from: 1.3,
      to: 0.4,
      velocity: new Vector3(0.3, 2.2, 0),
    });
  }

  /** Exhaust and thrown mud behind a moving vehicle. */
  dust(at: Vector3): void {
    this.smoke.puff({
      at: at.clone().add(new Vector3(0, 0.3, vary(1.2))),
      colour: 0x8d8371,
      opacity: 0.4,
      life: 1.1,
      from: 0.7,
      to: 2.6,
      velocity: new Vector3(vary(0.4), 0.7, vary(0.4)),
    });
  }

  update(seconds: number): void {
    this.smoke.update(seconds);
    this.fire.update(seconds);
    const landed: Tracer[] = [];
    this.tracers = this.tracers.filter((t) => {
      t.age += seconds;
      if (t.age < t.flight) return true;
      landed.push(t);
      return false;
    });
    this.tracers.forEach((t, i) => {
      this.pose.position.lerpVectors(t.from, t.to, t.age / t.flight);
      this.pose.lookAt(t.to);
      this.pose.scale.set(t.width, t.width, t.length);
      this.pose.updateMatrix();
      this.streaks.setMatrixAt(i, this.pose.matrix);
    });
    this.streaks.count = this.tracers.length;
    this.streaks.instanceMatrix.needsUpdate = true;
    for (const t of landed) t.landed();
  }
}
