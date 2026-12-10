import { meshChunk, type MeshInput, type MeshOutput } from './mesher'
import { meshLand, type LandInput } from '../land/landMesher'

/** Blocky (greedy) or rounded meshing of a chunk. */
export type MeshJob = ({ mode?: 'blocks' } & MeshInput) | ({ mode: 'round' } & LandInput)

/** Mesh a job on whichever thread runs this. */
export function runMeshJob(input: MeshJob): MeshOutput {
  return input.mode === 'round' ? meshLand(input) : meshChunk(input)
}
