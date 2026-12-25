import { growCrown, type CrownJob, type GrownCrown } from './crownJob'

export interface CrownRequest {
  id: number
  job: CrownJob
}

export interface CrownResponse {
  id: number
  grown?: GrownCrown
  error?: string
}

self.onmessage = ({ data: { id, job } }: MessageEvent<CrownRequest>) => {
  const reply = (r: CrownResponse, transfer: ArrayBuffer[] = []) => (self as unknown as Worker).postMessage(r, transfer)
  try {
    const grown = growCrown(job)
    const arrays = [grown.crown, grown.lod, ...Object.values(grown.leaves ?? {})] as Array<Uint8Array | undefined>
    reply(
      { id, grown },
      arrays.flatMap((a) => (a ? [a.buffer as ArrayBuffer] : [])),
    )
  } catch (e) {
    reply({ id, error: String(e) })
  }
}
