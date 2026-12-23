import { GiBaker, type GiParams, type GiVolume, type GiWorld } from './irradiance'
import { LampBaker, type LampParams } from './lampField'

export type GiRequest =
  | { kind: 'world'; world: GiWorld }
  | { kind: 'bake'; id: number; sun: [number, number, number]; params: GiParams }
  /** The lamps' bounce (see `lampField.ts`): the lamps that shine, and where they changed (null: everywhere). */
  | { kind: 'lamps'; id: number; lamps: Float32Array; count: number; dirty: Float32Array | null; dirtyCount: number; params: LampParams }
export interface GiResponse {
  id: number
  volume?: GiVolume
  error?: string
}

let baker: GiBaker | null = null
const lamps = new LampBaker()

self.onmessage = (e: MessageEvent<GiRequest>) => {
  const m = e.data
  if (m.kind === 'world') {
    baker = new GiBaker(m.world)
    lamps.setWorld(baker)
    return
  }
  try {
    if (!baker) throw new Error('no world to bake')
    const volume = m.kind === 'bake' ? baker.bake(m.sun, m.params) : lamps.bake(m.lamps, m.count, m.dirty, m.dirtyCount, m.params)
    ;(self as unknown as Worker).postMessage({ id: m.id, volume } satisfies GiResponse, [volume.data.buffer])
  } catch (err) {
    ;(self as unknown as Worker).postMessage({ id: m.id, error: String(err) } satisfies GiResponse)
  }
}
