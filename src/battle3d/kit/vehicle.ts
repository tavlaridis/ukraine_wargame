import {
  BoxGeometry,
  type BufferGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  type Mesh,
  MeshStandardMaterial,
  Path,
  Shape,
  type Texture,
  Vector2,
  Vector3,
} from 'three'
import { mottle, part, tint } from './parts'

// Shapes shared by the vehicles. Dimensions are in metres, x forward, y up, z to the right.

export type Point = [x: number, y: number]
export type Circle = { x: number; y: number; r: number }

/** Thickness of the rubber band the track shoes sit on, and of the shoes. */
export const BAND = 0.06
export const SHOE = 0.05
const SHOE_SPACING = 0.18

const TYRE = 0x2b2a29
const BAND_RUBBER = 0x3a3733
export const WORN_STEEL = 0x77726a
export const DARK_STEEL = 0x66615a

/** A side profile given a width, centred on z = 0, with softened edges. */
export function slab(outline: Point[], width: number, bevel = 0): BufferGeometry {
  const shape = new Shape(outline.map(([x, y]) => new Vector2(x, y)))
  return new ExtrudeGeometry(shape, {
    depth: width - bevel * 2,
    bevelEnabled: bevel > 0,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelThickness: bevel,
    bevelSegments: 1,
  }).translate(0, 0, bevel - width / 2)
}

/** Narrows a shape towards its top, for sloping side armour. `top` is the width left at `to`. */
export function taper(geometry: BufferGeometry, from: number, to: number, top: number): BufferGeometry {
  const sloped = geometry.index ? geometry.toNonIndexed() : geometry
  const { position } = sloped.attributes
  for (let i = 0; i < position.count; i++) {
    const height = Math.min(Math.max((position.getY(i) - from) / (to - from), 0), 1)
    position.setZ(i, position.getZ(i) * (1 + (top - 1) * height))
  }
  sloped.computeVertexNormals()
  return sloped
}

/** A round bar between two points. */
export function bar(
  from: [number, number, number],
  to: [number, number, number],
  radius: number,
  endRadius = radius,
  segments = 6,
): BufferGeometry {
  const a = new Vector3(...from)
  const along = new Vector3(...to).sub(a)
  const length = along.length()
  const geometry = new CylinderGeometry(endRadius, radius, length, segments).translate(0, length / 2, 0)
  const { x, y, z } = along.normalize()
  // Tilt from upright, then turn to face the right way.
  return geometry.rotateZ(-Math.acos(y)).rotateY(-Math.atan2(z, x)).translate(a.x, a.y, a.z)
}

/** A cylinder lying across the tank, like a wheel. */
export function wheel({ x, y, r }: Circle, width: number, z: number, segments = 16): BufferGeometry {
  return new CylinderGeometry(r, r, width, segments).rotateX(Math.PI / 2).translate(x, y, z)
}

/** The outline of a belt pulled tight around some circles, anticlockwise. */
export function belt(circles: Circle[], offset: number): Vector2[] {
  const steps = 24
  const points = circles.flatMap(({ x, y, r }) =>
    Array.from({ length: steps }, (_, i) => {
      const angle = (i / steps) * Math.PI * 2
      return new Vector2(x + Math.cos(angle) * (r + offset), y + Math.sin(angle) * (r + offset))
    }),
  )
  points.sort((a, b) => a.x - b.x || a.y - b.y)
  const half = (sorted: Vector2[]) => {
    const hull: Vector2[] = []
    for (const point of sorted) {
      while (hull.length > 1) {
        const last = hull[hull.length - 1]
        const before = hull[hull.length - 2]
        const turn = last.clone().sub(before).cross(point.clone().sub(before))
        if (turn > 0) break
        hull.pop()
      }
      hull.push(point)
    }
    return hull.slice(0, -1)
  }
  return [...half(points), ...half(points.reverse())]
}

export interface TrackRun {
  /** Road wheels, front to back. */
  wheels: Circle[]
  sprocket: Circle
  idler: Circle
  /** Distance from the middle of the vehicle to the middle of the track. */
  centre: number
  width: number
}

/**
 * Rubber parts of both tracks: the band and the tyres. They go in the hull's mesh, which saves
 * two draw calls. The engine's tremble is too small to show on them.
 */
export function trackRubber(run: TrackRun): BufferGeometry[] {
  const { wheels, sprocket, idler, centre, width } = run
  const circles = [...wheels, sprocket, idler]
  return [-1, 1].flatMap((side) => {
    const z = side * centre
    const band = new Shape(belt(circles, BAND))
    band.holes.push(new Path(belt(circles, 0)))
    return [
      tint(
        new ExtrudeGeometry(band, { depth: width, bevelEnabled: false }).translate(0, 0, z - width / 2),
        BAND_RUBBER,
      ),
      ...wheels.map((circle) => tint(wheel(circle, width * 0.7, z), TYRE)),
    ]
  })
}

/** Steel parts of both tracks: the shoes, drive sprockets and idlers. */
function trackSteel({ wheels, sprocket, idler, centre, width }: TrackRun): BufferGeometry[] {
  // Track shoes spaced evenly round the outside of the band.
  const path = new Path(belt([...wheels, sprocket, idler], BAND + SHOE / 2))
  path.closePath()
  const count = Math.round(path.getLength() / SHOE_SPACING)
  const shoes = Array.from({ length: count }, (_, i) => {
    const { x, y } = path.getPointAt(i / count)
    const along = path.getTangentAt(i / count)
    return { x, y, angle: Math.atan2(along.y, along.x) }
  })

  const teeth = 13
  const gear = new Shape(
    Array.from({ length: teeth * 2 }, (_, i) => {
      const angle = (i / teeth) * Math.PI
      const r = sprocket.r + (i % 2 ? -0.05 : 0.05)
      return new Vector2(sprocket.x + Math.cos(angle) * r, sprocket.y + Math.sin(angle) * r)
    }),
  )

  return [-1, 1].flatMap((side) => {
    const z = side * centre
    return [
      ...shoes.map(({ x, y, angle }) =>
        tint(
          new BoxGeometry(SHOE_SPACING * 0.62, SHOE, width + 0.04).rotateZ(angle).translate(x, y, z),
          WORN_STEEL,
        ),
      ),
      tint(
        new ExtrudeGeometry(gear, { depth: width * 0.8, bevelEnabled: false }).translate(
          0,
          0,
          z - width * 0.4,
        ),
        DARK_STEEL,
      ),
      tint(wheel(idler, width * 0.7, z), DARK_STEEL),
    ]
  })
}

/**
 * The steel of both tracks as one mesh, with any `extra` steel. It casts no shadow: the rubber
 * has nearly the same outline, and every mesh that casts one costs another draw call.
 */
export function trackMesh(run: TrackRun, metal: MeshStandardMaterial, extra: BufferGeometry[] = []): Mesh {
  const steel = part('steel', [...extra, ...trackSteel(run)], metal, 0.6)
  steel.castShadow = false
  return steel
}

/** Size of the camouflage pattern, for `part`. */
export const CAMOUFLAGE_METRES = 4.5

/** The two materials every vehicle uses. Painted parts include the rubber. */
export function vehicleMaterials(paint: Texture = mottle(0.7, 1)) {
  return {
    painted: new MeshStandardMaterial({
      vertexColors: true,
      map: paint,
      roughness: 1,
      roughnessMap: mottle(0.55, 0.95),
    }),
    metal: new MeshStandardMaterial({
      vertexColors: true,
      metalness: 0.55,
      roughness: 0.7,
      roughnessMap: mottle(0.45, 1),
    }),
  }
}
