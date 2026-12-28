import {
  BufferAttribute,
  type BufferGeometry,
  Color,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  type MeshStandardMaterial,
  RepeatWrapping,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

/** Gives a piece its own colour within a shared material. */
export function tint(geometry: BufferGeometry, color: number): BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry
  const { r, g, b } = new Color(color)
  const colors = new Float32Array(flat.attributes.position.count * 3)
  for (let i = 0; i < colors.length; i += 3) colors.set([r, g, b], i)
  return flat.setAttribute('color', new BufferAttribute(colors, 3))
}

/** Lays texture coordinates flat on each face, so texture size is even across the model. */
function projectTexture(geometry: BufferGeometry, metresPerTile: number): void {
  const { position, normal, uv } = geometry.attributes
  for (let i = 0; i < position.count; i += 3) {
    // Every corner of a triangle must use the same direction, or the texture tears.
    const facing = [0, 0, 0]
    for (let corner = i; corner < i + 3; corner++) {
      facing[0] += normal.getX(corner)
      facing[1] += normal.getY(corner)
      facing[2] += normal.getZ(corner)
    }
    const [x, y, z] = facing.map(Math.abs)
    for (let corner = i; corner < i + 3; corner++) {
      const p = [position.getX(corner), position.getY(corner), position.getZ(corner)]
      const [u, v] = y >= x && y >= z ? [p[0], p[2]] : x >= z ? [p[2], p[1]] : [p[0], p[1]]
      uv.setXY(corner, u / metresPerTile, v / metresPerTile)
    }
  }
}

/** Joins pieces that share a material into one mesh, so they draw in one call. */
export function part(
  name: string,
  geometries: BufferGeometry[],
  material: MeshStandardMaterial,
  metresPerTile = 2,
): Mesh {
  const geometry = mergeGeometries(geometries)
  projectTexture(geometry, metresPerTile)
  const mesh = new Mesh(geometry, material)
  mesh.name = name
  mesh.castShadow = mesh.receiveShadow = true
  return mesh
}

const TEXTURE_SIZE = 128

/** Smooth repeating noise between 0 and 1. The pattern is fixed, and `cells` sets its scale. */
function noise(x: number, y: number, cells: number, seed = cells): number {
  const lattice = (i: number, j: number) => {
    const n = Math.sin((i % cells) * 127.1 + (j % cells) * 311.7 + seed * 74.7) * 43758.5453
    return n - Math.floor(n)
  }
  const smooth = (t: number) => t * t * (3 - 2 * t)
  const [u, v] = [(x / TEXTURE_SIZE) * cells, (y / TEXTURE_SIZE) * cells]
  const [i, j] = [Math.floor(u), Math.floor(v)]
  const [s, t] = [smooth(u - i), smooth(v - j)]
  const near = lattice(i, j) * (1 - s) + lattice(i + 1, j) * s
  const far = lattice(i, j + 1) * (1 - s) + lattice(i + 1, j + 1) * s
  return near * (1 - t) + far * t
}

/** A small repeating texture. `colour` gives red, green and blue from 0 to 1 for each pixel. */
function paintTexture(colour: (x: number, y: number) => [number, number, number]): DataTexture {
  const data = new Uint8Array(TEXTURE_SIZE * TEXTURE_SIZE * 4)
  for (let y = 0; y < TEXTURE_SIZE; y++) {
    for (let x = 0; x < TEXTURE_SIZE; x++) {
      const rgb = colour(x, y).map((level) => Math.round(level * 255))
      data.set([...rgb, 255], (y * TEXTURE_SIZE + x) * 4)
    }
  }
  const texture = new DataTexture(data, TEXTURE_SIZE, TEXTURE_SIZE)
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.generateMipmaps = true
  texture.minFilter = LinearMipmapLinearFilter
  texture.magFilter = LinearFilter
  texture.needsUpdate = true
  return texture
}

/** Soft blotches between `low` and `high` brightness. */
export function mottle(low: number, high: number): DataTexture {
  return paintTexture((x, y) => {
    const value = noise(x, y, 4) * 0.5 + noise(x, y, 10) * 0.3 + noise(x, y, 32) * 0.2
    const level = low + (high - low) * value
    return [level, level, level]
  })
}

/**
 * Soft-edged patches of other colours over a base colour, as sprayed on vehicles.
 * The base colour itself comes from `tint`, so the texture is white where it shows through.
 */
export function camouflage(base: number, patches: number[]): DataTexture {
  const from = new Color(base)
  const others = patches.map((patch) => {
    const { r, g, b } = new Color(patch)
    return [r / from.r, g / from.g, b / from.b].map((level) => Math.min(level, 1))
  })
  return paintTexture((x, y) => {
    const wear = 0.82 + 0.18 * noise(x, y, 24)
    const rgb: [number, number, number] = [wear, wear, wear]
    others.forEach((other, index) => {
      const value = noise(x, y, 5, 11 + index * 8) * 0.75 + noise(x, y, 14, 3 + index) * 0.25
      const amount = Math.min(Math.max((value - 0.53) / 0.07, 0), 1)
      other.forEach((level, channel) => {
        rgb[channel] += (level * wear - rgb[channel]) * amount
      })
    })
    return rgb
  })
}
