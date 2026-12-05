import { GiBaker, type GiParams, type GiVolume, type GiWorld } from './irradiance'

export type GiRequest = { kind: 'world'; world: GiWorld } | { kind: 'bake'; id: number; sun: [number, number, number]; params: GiParams }
export interface GiResponse {
  id: number
  volume?: GiVolume
  error?: string
}

let baker: GiBaker | null = null

self.onmessage = (e: MessageEvent<GiRequest>) => {
  const m = e.data
  if (m.kind === 'world') {
    baker = new GiBaker(m.world)
    return
  }
  try {
    if (!baker) throw new Error('no world to bake')
    const volume = baker.bake(m.sun, m.params)
    ;(self as unknown as Worker).postMessage({ id: m.id, volume } satisfies GiResponse, [volume.data.buffer])
  } catch (err) {
    ;(self as unknown as Worker).postMessage({ id: m.id, error: String(err) } satisfies GiResponse)
  }
}
