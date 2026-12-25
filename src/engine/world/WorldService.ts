import type { Registry } from '../registry/Registry'
import type { BlockDef, GameEvents, GameHooks } from '../types'
import type { EventBus } from '../events/EventBus'
import type { Hooks } from '../events/Hooks'
import type { WorldConfig } from '../engineConfig'
import { createLogger } from '../util/log'
import { AIR } from './BlockPalette'
import { LIQUID_INSET } from './mesher/mesher'
import { VoxelWorld } from './VoxelWorld'
import { genContext, generateWorld, type GenerateOptions, type GenerateReport, type WorldGenContext, type WorldGenStep } from './WorldGen'

const log = createLogger('world')

/** How long `regenerateSoon` waits for the next change (ms). */
const REGENERATE_DELAY = 250

/**
 * Owns the voxel worlds: the island (generation, regeneration on changes) and, while someone is in a
 * room, that room's own world. `voxels` and the block API work on the world being played — the
 * room inside one, the island otherwise.
 */
export class WorldService {
  /** The island (generated, saved). */
  readonly island = new VoxelWorld()
  private active: VoxelWorld = this.island
  lastReport?: GenerateReport
  private running: Promise<void> = Promise.resolve()
  /** Flags per palette number (SOLID | FURNITURE | LIQUID, 255 unknown yet); reset when blocks change */
  private flags = new Uint8Array(0)
  private signature = ''
  private regenTimer?: ReturnType<typeof setTimeout>

  constructor(
    private cfg: WorldConfig,
    private blocks: Registry<BlockDef>,
    private steps: Registry<WorldGenStep>,
    private events: EventBus<GameEvents>,
    private hooks: Hooks<GameHooks>,
  ) {
    blocks.onChange(() => (this.flags = new Uint8Array(0)))
  }

  /** The world being played: a room's while inside one, else the island. */
  get voxels(): VoxelWorld {
    return this.active
  }

  /** Play in another world (a room's, sharing the island's palette), or back on the island (null). */
  use(world: VoxelWorld | null): void {
    this.active = world ?? this.island
  }

  /** Is the island the world being played? */
  get onIsland(): boolean {
    return this.active === this.island
  }

  /** Generate now (queued after any running generation). */
  regenerate(seed?: number): Promise<void> {
    if (seed !== undefined) this.cfg.seed = seed
    const next = this.running.then(() => this.run())
    // A failed generation must not block every later one.
    this.running = next.catch((e) => log.error('generation failed:', e))
    return next
  }

  /** Debounced regenerate — for sliders in the debug panel. */
  regenerateSoon(): void {
    clearTimeout(this.regenTimer)
    this.regenTimer = setTimeout(() => void this.regenerate(), REGENERATE_DELAY)
  }

  /** Regenerate only if the set of steps (or their code) changed, e.g. after a plugin hot reload. */
  async regenerateIfStepsChanged(): Promise<boolean> {
    if (this.stepSignature() === this.signature) return false
    await this.regenerate()
    return true
  }

  /** Take the steps as they are now without generating: the island stays (content edited in the game). */
  acceptSteps(): void {
    this.signature = this.stepSignature()
  }

  /** Forget a regeneration that was asked for but has not started. */
  cancelSoon(): void {
    clearTimeout(this.regenTimer)
  }

  /** Y a walker stands at on the lowest land (level 1). */
  get ground(): number {
    return this.cfg.ground
  }

  get levels(): number {
    return this.cfg.levels
  }

  /** Blocks from one land level to the next. */
  get tier(): number {
    return this.cfg.tier
  }

  /** Y of the sea surface (level with the ground on islands made since 0.16). */
  get sea(): number {
    return this.cfg.sea ?? this.cfg.ground
  }

  /** Y one stands at on the top level: blocks go no higher than `topY - 1`. */
  get topY(): number {
    return this.cfg.ground + this.cfg.levels - 1
  }

  getBlock(x: number, y: number, z: number): string {
    return this.voxels.getId(x, y, z)
  }

  /** Plugin-facing edit: goes through the `world:beforeSetBlock` hook and emits `world:blockChanged`. */
  setBlock(x: number, y: number, z: number, id: string): boolean {
    if (!this.voxels.inBounds(x, y, z)) return false
    const from = this.voxels.getId(x, y, z)
    const r = this.hooks.run('world:beforeSetBlock', { id, cancelled: false }, { x, y, z, from })
    if (r.cancelled || r.id === from) return false
    if (r.id !== AIR && !this.blocks.has(r.id)) log.warn(`setBlock: unknown block "${r.id}"`)
    this.voxels.setId(x, y, z, r.id)
    this.events.emit('world:blockChanged', { x, y, z, from, to: r.id })
    return true
  }

  isSolid(x: number, y: number, z: number): boolean {
    return (this.flagsAt(x, y, z) & SOLID) !== 0
  }

  /** A table, a shelf, a counter: things are put on it, nobody walks onto it (see `BlockDef.furniture`). */
  isFurniture(x: number, y: number, z: number): boolean {
    return (this.flagsAt(x, y, z) & FURNITURE) !== 0
  }

  isLiquid(x: number, y: number, z: number): boolean {
    return (this.flagsAt(x, y, z) & LIQUID) !== 0
  }

  /** How high the water of a column is drawn: a little under the top of its block. Null where no water lies on top. */
  waterY(x: number, z: number): number | null {
    const fx = Math.floor(x)
    const fz = Math.floor(z)
    const top = this.voxels.surfaceY(fx, fz)
    return top > 0 && this.isLiquid(fx, top - 1, fz) ? top - LIQUID_INSET : null
  }

  private flagsAt(x: number, y: number, z: number): number {
    const n = this.voxels.get(x, y, z)
    if (n === 0) return 0
    // Hot path (physics, picking, path finding): cache the answer per palette number.
    if (n >= this.flags.length) {
      const grown = new Uint8Array(Math.max(this.voxels.palette.size, n + 1)).fill(255)
      grown.set(this.flags)
      this.flags = grown
    }
    let v = this.flags[n]!
    if (v === 255) {
      const b = this.blocks.get(this.voxels.palette.id(n))
      v = ((b?.solid ?? true) ? SOLID : 0) | (b?.furniture ? FURNITURE : 0) | (b && this.blocks.isTagged(b.id, '#core:liquid') ? LIQUID : 0)
      this.flags[n] = v
    }
    return v
  }

  /** Y of the cell above the highest solid block (where something can stand). */
  surfaceY(x: number, z: number): number {
    const fx = Math.floor(x)
    const fz = Math.floor(z)
    for (let y = this.voxels.height - 1; y >= 0; y--) if (this.isSolid(fx, y, fz)) return y + 1
    return 0
  }

  private stepSignature(): string {
    return this.steps
      .all()
      .map((s) => `${s.id}:${s.order}:${s.enabled !== false}:${fnId(s.run)}`)
      .sort()
      .join('|')
  }

  /**
   * Generator steps as they go for this island, on paper: the same seed and settings, nothing
   * written to it. For what generation knew and the blocks don't tell (a loaded island isn't generated).
   */
  sketch(run: (ctx: WorldGenContext) => void): WorldGenContext {
    const ctx = genContext(new VoxelWorld(), this.options(), (...a) => log.warn(...a))
    run(ctx)
    return ctx
  }

  private options(): GenerateOptions {
    const { seed, chunksX, chunksZ, height, ground, levels, tier } = this.cfg
    return { seed, chunksX, chunksZ, height, ground, levels, tier, sea: this.sea }
  }

  private async run(): Promise<void> {
    this.signature = this.stepSignature()
    const opts = this.options()
    const { seed, height } = opts
    const report = await generateWorld(this.island, this.steps.all(), opts, (...a) => log.warn(...a))
    this.lastReport = report
    log.info(`generated ${this.island.sizeX}×${height}×${this.island.sizeZ} seed=${seed} in ${report.ms.toFixed(0)} ms (${report.steps.length} steps)`)
    if (!report.steps.length) log.warn('no worldgen steps registered — the world is empty')
    this.events.emit('world:generated', { seed, ms: report.ms })
  }
}

const SOLID = 1
const FURNITURE = 2
const LIQUID = 4

const fnIds = new WeakMap<Function, number>()
let nextFnId = 1
/** Identity of a function object: a hot-reloaded step gets a new id even with the same name. */
function fnId(fn: Function): number {
  let id = fnIds.get(fn)
  if (!id) fnIds.set(fn, (id = nextFnId++))
  return id
}
