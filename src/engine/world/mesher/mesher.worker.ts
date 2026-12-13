import type { BlockTable, MeshInput, MeshOutput } from './mesher'
import type { LandInput } from '../land/landMesher'
import { runMeshJob, type MeshJob } from './meshJob'

export type MeshJobInput =
  ({ mode?: 'blocks' } & Omit<MeshInput, 'table'> & { table?: BlockTable }) | ({ mode: 'round' } & Omit<LandInput, 'table'> & { table?: BlockTable })

export type MeshRequest = { kind: 'table'; table: BlockTable } | { kind?: 'mesh'; id: number; input: MeshJobInput }

export interface MeshResponse {
  id: number
  output?: MeshOutput
  error?: string
}

let cachedTable: BlockTable | null = null

self.onmessage = (e: MessageEvent<MeshRequest>) => {
  const msg = e.data
  if (msg.kind === 'table') {
    cachedTable = msg.table
    return
  }
  const { id, input } = msg
  try {
    const table = input.table ?? cachedTable
    if (!table) throw new Error('missing block table')
    const output = runMeshJob({ ...input, table } as MeshJob)
    const transfer = new Set<ArrayBuffer>()
    for (const part of [output.opaque, output.transparent]) {
      for (const arr of Object.values(part)) if (arr) transfer.add((arr as Float32Array).buffer as ArrayBuffer)
    }
    ;(self as unknown as Worker).postMessage({ id, output } satisfies MeshResponse, [...transfer])
  } catch (err) {
    ;(self as unknown as Worker).postMessage({ id, error: String(err) } satisfies MeshResponse)
  }
}
