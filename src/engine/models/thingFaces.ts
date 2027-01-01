import type { BufferGeometry } from 'three'
import type { ModelSpec } from '../types'
import type { ModelLibrary } from './ModelLibrary'

/** The faces of a thing: corners (blocks, from where it stands, before it is turned) and which three make each. */
export interface Solid {
  position: Float32Array
  index: Uint32Array
}

/** What a thing is like to touch, whatever it is drawn from: every part of its model as it stands still, in one. */
export async function solidOf(library: ModelLibrary, spec: ModelSpec): Promise<Solid | null> {
  const parts: Array<{ geo: BufferGeometry; scale: number; at: readonly [number, number, number] }> = []
  // (a character moves: it has no faces that stay)
  if (!spec.ref || spec.shape === 'skinned') return null
  if (spec.shape === 'rig')
    library.rigGeometry(
      spec.ref,
      { scale: spec.scale, palette: spec.palette, parts: spec.parts },
      (geo, scale, _key, at) => void parts.push({ geo, scale, at }),
    )
  else library.voxelGeometry(spec.ref, spec.palette, (geo, scale) => void parts.push({ geo, scale: spec.scale ?? scale, at: [0, 0, 0] }))
  await library.settled()
  if (!parts.length) return null
  const count = (get: (g: BufferGeometry) => number) => parts.reduce((n, p) => n + get(p.geo), 0)
  const position = new Float32Array(count((g) => g.getAttribute('position').count) * 3)
  const index = new Uint32Array(count((g) => g.index!.count))
  let [at, from, corner] = [0, 0, 0]
  for (const { geo, scale, at: place } of parts) {
    const p = geo.getAttribute('position')
    for (let i = 0; i < p.count; i++) for (let k = 0; k < 3; k++) position[at++] = p.getComponent(i, k) * scale + place[k]!
    for (let i = 0; i < geo.index!.count; i++) index[corner++] = geo.index!.getX(i) + from
    from += p.count
  }
  return { position, index }
}
