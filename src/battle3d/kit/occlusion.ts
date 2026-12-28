import {
  Box3,
  BufferAttribute,
  Data3DTexture,
  type Group,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  type MeshStandardMaterial,
  PlaneGeometry,
  RedFormat,
  Triangle,
  Vector3,
} from 'three'

/** How strongly crevices darken, from 0 to 1. */
export const occlusionStrength = { value: 1 }

/** Size of one cell of the baked grid, in metres. */
const CELL = 0.12
/** Empty cells kept around the model, so shade on the ground can fade out. */
const MARGIN = 8
/** How many cells away something can be and still block light. */
const REACH = 9
/** Surfaces look up their light this many cells out, clear of the cells they fill themselves. */
const LIFT = 1.6
/** Height of the ground shade, in metres. Just enough not to flicker against the tile. */
const CONTACT_HEIGHT = 0.015

/** Evenly spread directions over a sphere. */
const DIRECTIONS = Array.from({ length: 32 }, (_, i) => {
  const y = 1 - (2 * i + 1) / 32
  const angle = i * Math.PI * (3 - Math.sqrt(5))
  const r = Math.sqrt(1 - y * y)
  return [Math.cos(angle) * r, y, Math.sin(angle) * r]
})

/** The cells each direction passes through, as x, y, z offsets one step after another. */
const PATHS = DIRECTIONS.map((direction) =>
  Int8Array.from({ length: REACH * 3 }, (_, i) =>
    Math.floor(0.5 + direction[i % 3] * (Math.floor(i / 3) + 1)),
  ),
)

/**
 * Works out how much open sky reaches each part of a model, once, when it is built.
 *
 * The model is turned into a coarse grid that stores how open each cell is. Materials read
 * the grid as a small 3D texture and darken the cool fill light, never the key light.
 * It adds one flat piece under the model for the shade where it meets the ground.
 *
 * Call it on a finished model in metres, before scaling. Moving parts keep the shade of the
 * position they were built in.
 */
export function bakeOcclusion(model: Group): void {
  model.updateMatrixWorld(true)
  const meshes: Mesh[] = []
  model.traverse((object) => {
    if (object instanceof Mesh) meshes.push(object)
  })

  const bounds = new Box3().setFromObject(model)
  const origin = bounds.min.clone().addScalar(-MARGIN * CELL)
  // The ground is y = 0, and the lowest layer of cells sits directly on it.
  origin.y = 0
  const size = bounds.max.clone().addScalar(MARGIN * CELL).sub(origin)
  const [nx, ny, nz] = size.toArray().map((length) => Math.ceil(length / CELL))
  const extent = new Vector3(nx, ny, nz).multiplyScalar(CELL)

  const solid = fillCells(meshes, origin, nx, ny, nz)
  const open = measureOpenness(solid, nx, ny, nz)

  const texture = new Data3DTexture(open, nx, ny, nz)
  texture.format = RedFormat
  texture.minFilter = texture.magFilter = LinearFilter
  texture.unpackAlignment = 1
  texture.needsUpdate = true

  const materials = new Set<MeshStandardMaterial>()
  const point = new Vector3()
  const normal = new Vector3()
  for (const mesh of meshes) {
    const { position, normal: normals } = mesh.geometry.attributes
    const lookup = new Float32Array(position.count * 3)
    for (let i = 0; i < position.count; i++) {
      normal.fromBufferAttribute(normals, i).transformDirection(mesh.matrixWorld)
      point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld)
      point.addScaledVector(normal, LIFT * CELL).sub(origin).divide(extent).toArray(lookup, i * 3)
    }
    mesh.geometry.setAttribute('occlusionAt', new BufferAttribute(lookup, 3))
    materials.add(mesh.material as MeshStandardMaterial)
  }
  for (const material of materials) {
    readOcclusion(material, texture, 'aomap_fragment', 'reflectedLight.indirectDiffuse *= openness;')
  }
  model.add(contactShade(texture, origin, extent))
}

/** Marks every cell that a surface passes through. */
function fillCells(meshes: Mesh[], origin: Vector3, nx: number, ny: number, nz: number): Uint8Array {
  const solid = new Uint8Array(nx * ny * nz)
  const triangle = new Triangle()
  const p = new Vector3()
  for (const mesh of meshes) {
    const { position } = mesh.geometry.attributes
    for (let i = 0; i < position.count; i += 3) {
      triangle.setFromAttributeAndIndices(position, i, i + 1, i + 2)
      const { a, b, c } = triangle
      for (const corner of [a, b, c]) corner.applyMatrix4(mesh.matrixWorld).sub(origin)
      const longest = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a))
      const steps = Math.ceil(longest / (CELL * 0.5))
      for (let u = 0; u <= steps; u++) {
        for (let v = 0; v <= steps - u; v++) {
          p.copy(a).multiplyScalar(steps - u - v).addScaledVector(b, u).addScaledVector(c, v)
          p.divideScalar(steps * CELL).floor()
          if (p.y >= 0) solid[p.x + nx * (p.y + ny * p.z)] = 1
        }
      }
    }
  }
  return solid
}

/** For each cell, how much light reaches it: 0 is shut in, 255 is as open as a flat surface. */
function measureOpenness(
  solid: Uint8Array,
  nx: number,
  ny: number,
  nz: number,
): Uint8Array<ArrayBuffer> {
  // Only cells near a surface or the ground are ever looked up. The rest count as open.
  const open = new Uint8Array(solid.length).fill(255)
  const needed = new Uint8Array(solid.length)
  const near = Math.ceil(LIFT) + 1
  for (let z = 0; z < nz; z++) {
    for (let y = 0; y < ny; y++) {
      for (let x = 0; x < nx; x++) {
        if (y < 2) needed[x + nx * (y + ny * z)] = 1
        if (!solid[x + nx * (y + ny * z)]) continue
        for (let cz = Math.max(z - near, 0); cz <= Math.min(z + near, nz - 1); cz++) {
          for (let cy = Math.max(y - near, 0); cy <= Math.min(y + near, ny - 1); cy++) {
            const row = nx * (cy + ny * cz)
            needed.fill(1, row + Math.max(x - near, 0), row + Math.min(x + near + 1, nx))
          }
        }
      }
    }
  }
  const inside = (x: number, y: number, z: number) =>
    x >= 0 && x < nx && y >= 0 && y < ny && z >= 0 && z < nz
  for (let z = 0; z < nz; z++) {
    for (let y = 0; y < ny; y++) {
      for (let x = 0; x < nx; x++) {
        const cell = x + nx * (y + ny * z)
        if (solid[cell] || !needed[cell]) continue
        let light = 0
        for (const path of PATHS) {
          let reached = 1
          for (let step = 0; step < REACH; step++) {
            const cx = x + path[step * 3]
            const cy = y + path[step * 3 + 1]
            const cz = z + path[step * 3 + 2]
            if (cy >= 0 && !inside(cx, cy, cz)) break
            if (cy < 0 || solid[cx + nx * (cy + ny * cz)]) {
              // Something close blocks more than something far away.
              reached = step / REACH
              break
            }
          }
          light += reached
        }
        // A flat surface already loses the half of the sphere behind it.
        open[cell] = Math.min(255, (light / PATHS.length) * 2 * 255)
      }
    }
  }

  // Filled cells take the average of the open cells beside them, so darkness inside the
  // model does not leak out through its surface.
  const result = open.slice()
  for (let z = 0; z < nz; z++) {
    for (let y = 0; y < ny; y++) {
      for (let x = 0; x < nx; x++) {
        const cell = x + nx * (y + ny * z)
        if (!solid[cell]) continue
        let total = 0
        let count = 0
        for (let i = 0; i < 27; i++) {
          const [cx, cy, cz] = [x + (i % 3) - 1, y + (Math.floor(i / 3) % 3) - 1, z + Math.floor(i / 9) - 1]
          const beside = cx + nx * (cy + ny * cz)
          if (!inside(cx, cy, cz) || solid[beside]) continue
          total += open[beside]
          count++
        }
        result[cell] = count ? total / count : 0
      }
    }
  }
  return result
}

/** Makes `openness` available to a material's shader and runs `use` after the named step. */
function readOcclusion(
  material: MeshStandardMaterial | MeshBasicMaterial,
  texture: Data3DTexture,
  step: string,
  use: string,
): void {
  const earlier = material.onBeforeCompile
  const earlierKey = material.customProgramCacheKey()
  material.onBeforeCompile = (shader, renderer) => {
    earlier.call(material, shader, renderer)
    shader.uniforms.occlusionMap = { value: texture }
    shader.uniforms.occlusionStrength = occlusionStrength
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 occlusionAt;\nvarying vec3 vOcclusionAt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOcclusionAt = occlusionAt;')
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform sampler3D occlusionMap;\nuniform float occlusionStrength;\nvarying vec3 vOcclusionAt;',
      )
      .replace(
        `#include <${step}>`,
        `#include <${step}>
        float openness = mix(1.0, texture(occlusionMap, vOcclusionAt).r, occlusionStrength);
        ${use}`,
      )
  }
  material.customProgramCacheKey = () => `${earlierKey} occlusion:${step}`
}

/** A flat patch that darkens the ground around the base of the model. */
function contactShade(texture: Data3DTexture, origin: Vector3, extent: Vector3): Mesh {
  const geometry = new PlaneGeometry(extent.x, extent.z)
    .rotateX(-Math.PI / 2)
    .translate(origin.x + extent.x / 2, CONTACT_HEIGHT, origin.z + extent.z / 2)
  const { position } = geometry.attributes
  const lookup = new Float32Array(position.count * 3)
  for (let i = 0; i < position.count; i++) {
    lookup.set(
      [
        (position.getX(i) - origin.x) / extent.x,
        (CELL * 0.5) / extent.y,
        (position.getZ(i) - origin.z) / extent.z,
      ],
      i * 3,
    )
  }
  geometry.setAttribute('occlusionAt', new BufferAttribute(lookup, 3))
  const material = new MeshBasicMaterial({ color: 0x0d1118, transparent: true, depthWrite: false })
  readOcclusion(material, texture, 'color_fragment', 'diffuseColor.a = (1.0 - openness) * 0.6;')
  const mesh = new Mesh(geometry, material)
  mesh.name = 'contact'
  return mesh
}
