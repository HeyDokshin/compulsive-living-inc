/**
 * Is a place there to be seen: the one question behind every loading screen. Whole is a place whose ground is meshed,
 * whose things and people have come, whose walls are painted and whose shaders are linked; for a room also that somebody
 * built it. What goes on loading out of sight holds nobody up.
 */
import { arrived } from '../assets/files'
import type { Game } from '../Game'
import { waitForTerrain } from '../render/ChunkRenderer'
import type { VoxelWorld } from '../world/VoxelWorld'

/** What a place can be without: nobody built it, its ground, its things and people, its painted walls. */
export type Part = 'place' | 'ground' | 'models' | 'walls'

/** `cancelled`: it is not wanted any more; `late`: still without `missing`, and nothing of it has come for a while. */
export type Readiness = { state: 'ready' | 'cancelled' } | { state: 'late'; missing: Part[] }

export interface Wanted {
  /** Nothing new for so many seconds: it is late. */
  maxWait: number
  /** The ground between here and there is there as well (the title glides over it). */
  path?: () => boolean
  /** The player has asked for it once more: what is not to be had now either is done without. */
  again?: boolean
  /** Still wanted? Asked after every wait. */
  wanted?: () => boolean
}

/** Pictures in a row with everything there: what has come is in the scene with the next one. */
const STILL = 2
/** So often what came while the shaders were linked is waited for in its turn. */
const ROUNDS = 4

const CANCELLED: Readiness = { state: 'cancelled' }

/** The next picture; when it is (ms). */
const picture = () => new Promise<number>((done) => requestAnimationFrame(() => done(performance.now())))

/** Has anybody built a place where they stand? (An empty room world has nothing in it to stand on.) */
export function footing(world: Pick<VoxelWorld, 'get'>, at: Readonly<{ x: number; y: number; z: number }> | undefined): boolean {
  if (!at) return true
  for (let y = Math.floor(at.y); y >= 0; y--) if (world.get(Math.floor(at.x), y, Math.floor(at.z))) return true
  return false
}

type Loading = Pick<Game, 'modelLibrary' | 'materialTextures'>

const lacking = (g: Loading): Part[] => [
  ...(g.modelLibrary.loads.pending ? (['models'] as const) : []),
  ...(g.materialTextures.pending ? (['walls'] as const) : []),
]

/** Till all that was asked for has come. False: nothing of it did for `maxWait` seconds. */
async function waitForThings(g: Loading, { maxWait, wanted }: Wanted): Promise<boolean> {
  let since = await picture()
  let last = NaN
  for (let still = 0; still < STILL;) {
    const now = await picture()
    if (wanted && !wanted()) return true
    const { pending, done } = g.modelLibrary.loads
    const left = pending + g.materialTextures.pending
    still = left ? 0 : still + 1
    // (what comes, and what is newly asked for: either way it goes on; a tab out of sight gets no pictures)
    const goes = done * 1000 + left + arrived.bytes
    if (goes !== last || document.hidden) {
      last = goes
      since = now
    } else if (left && now - since > maxWait * 1000) return false
  }
  return true
}

/** Wait till the place the game is in now is whole. */
export async function placeReady(g: Game, want: Wanted): Promise<Readiness> {
  const wanted = want.wanted ?? (() => true)
  const { loads } = g.modelLibrary
  // (what could not be had the last time: whoever stands there without a body asks for it again)
  if (loads.lost) g.renderer.entityRenderer.rebuildAll()
  loads.lost = 0
  const { chunks } = g.renderer
  if (!(await waitForTerrain(chunks, want.maxWait, want.path, wanted))) return wanted() ? { state: 'late', missing: ['ground'] } : CANCELLED
  for (let round = 0; round < ROUNDS; round++) {
    const come = await waitForThings(g, want)
    if (!wanted()) return CANCELLED
    if (!come) return { state: 'late', missing: lacking(g) }
    // (nobody is kept from their island for good by one thing)
    if (loads.lost && !want.again) return { state: 'late', missing: ['models'] }
    const before = g.modelLibrary.loads.done
    // (shaders that are late are no lack: what is drawn first is drawn under the cover, and waits for them there)
    await g.renderer.warmUp(want.maxWait)
    if (!wanted()) return CANCELLED
    if (!lacking(g).length && g.modelLibrary.loads.done === before) break
  }
  return { state: 'ready' }
}
