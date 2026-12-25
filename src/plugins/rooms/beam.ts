/**
 * The light in the air under a window (pure, tested): the window's opening carried down into the room, as sheets
 * one behind another, each faint by itself. One plane of light would end in a line across whoever stands in it;
 * through many thin ones a body cuts them one after another, and the light thins out round it.
 */
export interface BeamSheets {
  position: Float32Array
  uv: Float32Array
  color: Float32Array
  index: number[]
}

export interface BeamShape {
  /** How wide it is, and from where to where over the floor it is at the window. */
  width: number
  from: number
  to: number
  /** How far into the room its middle comes down to the floor. */
  depth: number
  sheets: number
}

/** What is left of the light where it reaches the floor (1: all of it). */
const END = 0.12

/** In the window's own frame: x along the wall, y up from the floor, z into the room; the wall's face at 0. */
export function beamSheets({ width, from, to, depth, sheets }: BeamShape): BeamSheets {
  const n = Math.max(1, Math.round(sheets))
  const position = new Float32Array(n * 12)
  const uv = new Float32Array(n * 8)
  const color = new Float32Array(n * 12)
  const index: number[] = []
  const half = (to - from) / 2
  const middle = (from + to) / 2
  for (let i = 0; i < n; i++) {
    const far = (i + 0.5) / n
    const y = middle * (1 - far)
    // each bears its share of the way through (blocks), so their number doesn't change how bright it is
    const light = ((1 - (1 - END) * far) * depth) / n
    for (let k = 0; k < 4; k++) {
      const right = k === 1 || k === 2
      const up = k > 1
      position.set([(right ? 0.5 : -0.5) * width, y + (up ? half : -half), far * depth], (i * 4 + k) * 3)
      uv.set([right ? 1 : 0, up ? 1 : 0], (i * 4 + k) * 2)
      color.fill(light, (i * 4 + k) * 3, (i * 4 + k) * 3 + 3)
    }
    index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3)
  }
  return { position, uv, color, index }
}
