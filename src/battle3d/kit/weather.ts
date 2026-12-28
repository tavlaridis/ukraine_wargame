import { BufferAttribute, type Group, Mesh, type MeshStandardMaterial, Vector3 } from 'three'

/** How much mud and chipped paint shows, from 0 to 1. */
export const weatherStrength = { value: 1 }
/** How much snow lies on the models, from 0 to 1. Set from the day's weather. */
export const snowStrength = { value: 1 }

/** Where weathering behaves differently on one model. Distances are in metres. */
export interface WeatherOptions {
  /** Snow melts behind this x and below this height: a warm engine deck. */
  engineDeck?: { behind: number; below: number }
  /** Nothing settles or chips in front of this x and above this height: a gun barrel. */
  gun?: { ahead: number; above: number }
  /** Paint chips ahead of this x, and on the hull edge just above "lowest". Leave out for none. */
  chips?: { ahead: number; lowest: number }
  /** How high mud reaches. */
  mudHeight?: number
  /** Snow settles only above this height. */
  snowAbove?: number
}

const NOISE = /* glsl */ `
uniform float weatherStrength;
uniform float snowStrength;
uniform vec2 engineDeckAt;
uniform vec2 gunAt;
uniform vec2 chipsAt;
uniform float mudHeight;
uniform float snowAbove;
varying vec3 vPlacedAt;
varying float vFacingUp;

float weatherHash(vec3 p) {
  p = fract(p * 0.3183 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float weatherNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec4 near = vec4(
    weatherHash(i), weatherHash(i + vec3(1, 0, 0)),
    weatherHash(i + vec3(0, 1, 0)), weatherHash(i + vec3(1, 1, 0)));
  vec4 far = vec4(
    weatherHash(i + vec3(0, 0, 1)), weatherHash(i + vec3(1, 0, 1)),
    weatherHash(i + vec3(0, 1, 1)), weatherHash(i + vec3(1, 1, 1)));
  vec4 a = mix(near, far, f.z);
  vec2 b = mix(a.xy, a.zw, f.y);
  return mix(b.x, b.y, f.x);
}`

// Heights and distances are in metres on the full-size vehicle.
const COLOUR = /* glsl */ `
float gun = smoothstep(gunAt.x, gunAt.x + 0.2, vPlacedAt.x) * smoothstep(gunAt.y, gunAt.y + 0.1, vPlacedAt.y);
float patches = weatherNoise(vPlacedAt * 2.3) * 0.65 + weatherNoise(vPlacedAt * 7.0) * 0.35;

// Paint chips where boots and branches catch it: the front, and the lower edge of the hull.
float chipped = smoothstep(0.7, 0.76, weatherNoise(vPlacedAt * 13.0))
  * max(smoothstep(chipsAt.x, chipsAt.x + 0.6, vPlacedAt.x), 1.0 - smoothstep(chipsAt.y + 0.1, chipsAt.y + 0.35, vPlacedAt.y))
  * step(chipsAt.y, vPlacedAt.y) * (1.0 - gun) * weatherStrength;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.04, 0.036), chipped * 0.6);

// Mud thrown up by the tracks, thinning out with height.
float mud = smoothstep(0.35, 0.75, patches + 0.38 - vPlacedAt.y * 0.8 / mudHeight) * 0.75 * weatherStrength;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.1, 0.078, 0.056), mud);

// Snow settles on flat tops, but melts on the warm engine deck and shakes off the gun.
float engineDeck = (1.0 - smoothstep(engineDeckAt.x - 0.15, engineDeckAt.x + 0.15, vPlacedAt.x))
  * (1.0 - smoothstep(engineDeckAt.y - 0.08, engineDeckAt.y + 0.07, vPlacedAt.y));
float snow = smoothstep(0.88, 0.99, vFacingUp) * smoothstep(0.52, 0.72, patches)
  * smoothstep(snowAbove, snowAbove + 0.15, vPlacedAt.y) * (1.0 - engineDeck) * (1.0 - gun) * snowStrength;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.75, 0.79, 0.84), snow * 0.85);
`

/**
 * Adds mud, snow and chipped paint to a vehicle's materials. It is worked out in the shader
 * from each point's place on the vehicle, so it needs no textures or extra geometry.
 * Call it in metres, before `bakeOcclusion`.
 */
export function weather(model: Group, options: WeatherOptions = {}): void {
  const { engineDeck, gun, chips, mudHeight = 2, snowAbove = 1 } = options
  const NOWHERE = 1000
  const places = {
    engineDeckAt: { value: [engineDeck?.behind ?? -NOWHERE, engineDeck?.below ?? -NOWHERE] },
    gunAt: { value: [gun?.ahead ?? NOWHERE, gun?.above ?? NOWHERE] },
    chipsAt: { value: [chips?.ahead ?? NOWHERE, chips?.lowest ?? NOWHERE] },
    mudHeight: { value: mudHeight },
    snowAbove: { value: snowAbove },
  }
  model.updateMatrixWorld(true)
  const materials = new Set<MeshStandardMaterial>()
  const point = new Vector3()
  model.traverse((object) => {
    if (!(object instanceof Mesh)) return
    const { position } = object.geometry.attributes
    const placed = new Float32Array(position.count * 3)
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(object.matrixWorld).toArray(placed, i * 3)
    }
    object.geometry.setAttribute('placedAt', new BufferAttribute(placed, 3))
    materials.add(object.material)
  })
  for (const material of materials) {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.weatherStrength = weatherStrength
      shader.uniforms.snowStrength = snowStrength
      Object.assign(shader.uniforms, places)
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nattribute vec3 placedAt;\nvarying vec3 vPlacedAt;\nvarying float vFacingUp;',
        )
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvPlacedAt = placedAt;\nvFacingUp = normal.y;',
        )
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${NOISE}`)
        .replace('#include <color_fragment>', `#include <color_fragment>\n${COLOUR}`)
        .replace(
          '#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.95, max(mud, snow));',
        )
        .replace(
          '#include <metalnessmap_fragment>',
          '#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - max(mud, snow);',
        )
    }
    material.customProgramCacheKey = () => 'weather'
  }
}
