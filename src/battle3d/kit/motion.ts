import { MathUtils, type Object3D } from 'three'

// Small idle movements shared by the models. Each depends only on the time given.

const LOOK_SECONDS = 7
const TURN_SECONDS = 2.6

/**
 * Holds still, turns slowly to the next bearing in `looks`, then holds again.
 * Bearings are in radians either side of the part's usual direction.
 */
export function lookAround(time: number, looks: number[]): number {
  const look = Math.floor(time / LOOK_SECONDS)
  const from = looks[look % looks.length]
  const to = looks[(look + 1) % looks.length]
  const still = LOOK_SECONDS - TURN_SECONDS
  return MathUtils.lerp(from, to, MathUtils.smootherstep(time % LOOK_SECONDS, still, LOOK_SECONDS))
}

/** The tremble of an idling engine, which swells and fades. `beat` sets how fast it runs. */
export function tremble(body: Object3D, time: number, beat = 1): void {
  const swell = 0.6 + 0.4 * Math.sin(time * 0.9)
  body.position.y = Math.sin(time * 31 * beat) * 0.003 * swell
  body.rotation.z = Math.sin(time * 23 * beat) * 0.0012 * swell
}
