/** The cheaper kinds of the ground's shader: which one the weather needs, what is taken out of it, which land is plain. */
import { BufferAttribute, BufferGeometry, LessDepth, LessEqualDepth, Mesh, ShaderLib, type MeshLambertMaterial } from 'three'
import { describe, expect, it } from 'vitest'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import { BlockSurfaces } from '../../../src/engine/render/BlockSurfaces'
import { ChunkRenderer } from '../../../src/engine/render/ChunkRenderer'
import { castWhole } from '../../../src/engine/render/depthKinds'
import { draws, forPlain, forSnowAlone, Level, LEVELS, levelNow, plainFirst, withZeros, ZERO } from '../../../src/engine/render/ground/kinds'
import { LandMaterials, type LandStage } from '../../../src/engine/render/LandMaterials'
import { TIGHT } from '../../../src/engine/render/ground/snow'
import { roomLand } from '../../../src/engine/render/look'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { BlockPalette } from '../../../src/engine/world/BlockPalette'
import { VoxelWorld } from '../../../src/engine/world/VoxelWorld'

const codeOf = (m: MeshLambertMaterial) => {
  const shader = { uniforms: {}, vertexShader: ShaderLib.lambert.vertexShader, fragmentShader: ShaderLib.lambert.fragmentShader }
  m.onBeforeCompile(shader as never, null as never)
  return shader
}

/** The island by day: no lamp is on (`LampCells` says so every frame). */
const uniformsByDay = () => {
  const u = createSceneUniforms()
  u.weather.uLampGrid.value.w = 0
  return u
}

describe('the level the weather needs', () => {
  const now = (change: (u: ReturnType<typeof createSceneUniforms>) => void) => {
    const u = uniformsByDay()
    change(u)
    return levelNow(u.terrain, u.weather)
  }
  it('is the clear one on a dry day, the one of snow with snow or ice, the mild one with water or lamps, the full one with both', () => {
    expect(now(() => {})).toBe(Level.Clear)
    for (const key of ['uSnow', 'uIce'] as const) expect(now((u) => (u.terrain[key].value = 0.001))).toBe(Level.Snow)
    for (const key of ['uWetness', 'uWetOpen', 'uWetShade', 'uRain'] as const) expect(now((u) => (u.terrain[key].value = 0.001))).toBe(Level.Mild)
    expect(now((u) => (u.weather.uLampCount.value = 1))).toBe(Level.Mild)
    expect(now((u) => (u.weather.uLampGrid.value.w = 2))).toBe(Level.Mild)
    expect(now((u) => ((u.terrain.uRain.value = 1), (u.terrain.uSnow.value = 0.2)))).toBe(Level.Full)
    expect(now((u) => ((u.weather.uLampCount.value = 1), (u.terrain.uIce.value = 0.2)))).toBe(Level.Full)
  })
  it('is drawn by every level that has no 0 where it needs none', () => {
    for (const level of LEVELS)
      for (const need of LEVELS) expect([level, need, draws(level, need)]).toEqual([level, need, ZERO[level]!.every((name) => ZERO[need]!.includes(name))])
  })
})

describe('the shaders', () => {
  const u = createSceneUniforms()
  it('have every uniform of their level as a 0, and no other', () => {
    for (const level of LEVELS) {
      const { fragmentShader: code } = codeOf(new LandMaterialsOf(u).pair(level)[1]!)
      for (const name of ZERO[Level.Clear]!) {
        const out = ZERO[level]!.includes(name)
        expect([level, name, new RegExp(`const \\w+ ${name} = \\w+\\(0\\);`).test(code)]).toEqual([level, name, out])
        expect([level, name, new RegExp(`uniform \\w+ ${name}\\b`).test(code)]).toEqual([level, name, !out])
      }
    }
  })
  it('place the land alike for plain and other land: no crack between them', () => {
    for (const level of LEVELS) {
      const [plain, any] = new LandMaterialsOf(u).pair(level).map(codeOf)
      expect(plain!.vertexShader).toBe(any!.vertexShader)
      expect(plain!.fragmentShader).toContain('const vec2 vWet')
      expect(plain!.fragmentShader).toContain('const float vBank')
      expect(any!.fragmentShader).not.toContain('#define GROUND_PLAIN')
    }
  })
  it('are programs of their own', () => {
    const land = new LandMaterialsOf(u)
    const keys = [...LEVELS.flatMap((level) => land.pair(level)), ...land.alone()].map((m) => m.customProgramCacheKey())
    expect(new Set(keys).size).toBe(10)
  })
  it('of whole snow alone stand where the land does, and leave out what is not whole snow', () => {
    const land = new LandMaterialsOf(u)
    for (const [i, m] of land.alone().entries()) {
      const [snow, whole] = [codeOf(m), codeOf(land.pair(Level.Snow)[i]!)]
      expect(snow.vertexShader).toBe(whole.vertexShader)
      expect(snow.fragmentShader).toBe(forSnowAlone(whole.fragmentShader))
      expect(snow.fragmentShader).toMatch(/#ifdef SNOW_ALONE\s+if \(!whole\) discard;\s+const bool covered = true;/)
    }
  })
  it('leave alone what only begins alike', () => {
    expect(withZeros('uniform float uSnow;\nuniform float uSnowDepth;\nuniform vec4 uLampGrid;', ['uSnow', 'uLampGrid'])).toBe(
      'const float uSnow = float(0);\nuniform float uSnowDepth;\nconst vec4 uLampGrid = vec4(0);',
    )
    expect(forPlain('x').startsWith('#define GROUND_PLAIN\n')).toBe(true)
  })
})

/** Its pairs, to look at. */
class LandMaterialsOf extends LandMaterials {
  pair(level: Level): MeshLambertMaterial[] {
    return (this as unknown as { pairs: MeshLambertMaterial[][] }).pairs[level]!
  }
  alone(): MeshLambertMaterial[] {
    return (this as unknown as { snow: MeshLambertMaterial[] }).snow
  }
}

describe('plain land', () => {
  /** So many triangles of level dry land, each with corners of its own. */
  const land = (triangles: number) => {
    const n = triangles * 3
    return {
      index: Uint32Array.from({ length: n }, (_, i) => i),
      normal: Float32Array.from({ length: n * 3 }, (_, i) => (i % 3 === 1 ? 1 : 0)),
      // (dry land over water: how high it lies, below 0)
      wetness: Float32Array.from({ length: n * 2 }, (_, i) => (i % 2 ? 0 : -0.7)),
      bank: new Float32Array(n),
    }
  }
  it('comes first, whole triangles, and none is lost', () => {
    const l = land(302)
    l.bank[0] = 1.2
    l.wetness[4 * 2 + 1] = 0.1
    l.wetness[7 * 2] = 0.3
    l.normal.set([0.7, 0.7, 0], 10 * 3)
    expect(plainFirst(l)).toBe(298 * 3)
    expect([...l.index.subarray(298 * 3)]).toEqual(Array.from({ length: 12 }, (_, i) => i))
    expect([...l.index].sort((a, b) => a - b)).toEqual(Array.from({ length: 302 * 3 }, (_, i) => i))
    expect(l.index[0]).toBe(12)
  })
  it('is no steeper than where the shader looks at the materials from the side', () => {
    // (the shares of `triW` in blend.ts)
    const side = (x: number, y: number) => x ** 6 / (x ** 6 + y ** 6) - 0.04
    for (let a = 0; a < 1.5; a += 0.01) {
      const l = land(300)
      for (let i = 0; i < l.normal.length; i += 3) l.normal.set([Math.sin(a), Math.cos(a), 0], i)
      if (plainFirst(l)) expect(side(Math.sin(a), Math.cos(a))).toBeLessThanOrEqual(0)
      else expect(side(Math.sin(a), Math.cos(a))).toBeGreaterThan(-0.005)
    }
  })
  it('of a few triangles is not worth a drawing of its own', () => {
    expect(plainFirst(land(200))).toBe(0)
    expect(plainFirst(land(256))).toBe(256 * 3)
  })
  it('casts its shadow with the rest in one drawing', () => {
    const geo = new BufferGeometry()
    geo.setIndex(new BufferAttribute(new Uint32Array(30), 1))
    geo.addGroup(0, 21, 0)
    geo.addGroup(21, 9, 1)
    const mesh = new Mesh(geo, [])
    castWhole(mesh)
    const counts = () => geo.groups.map((g) => g.count)
    ;(mesh.onBeforeShadow as () => void)()
    expect(counts()).toEqual([30, -1])
    ;(mesh.onAfterShadow as () => void)()
    expect(counts()).toEqual([21, 9])
  })
})

describe('the materials in use', () => {
  /** A renderer whose programs link when told to (`linkAll`). */
  const stage = () => {
    const programs = new Map<object, { isReady(): boolean }>()
    const asked: unknown[] = []
    const s = {
      renderer: { properties: { get: (m: object) => ({ currentProgram: programs.get(m) }) } },
      warmUp: (_: number, only: Mesh) => {
        asked.push(only)
        for (const m of [only.material].flat()) if (!programs.has(m)) programs.set(m, { isReady: () => false })
        return Promise.resolve()
      },
    } as unknown as LandStage
    return { s, asked, programs, draw: (m: object) => void programs.set(m, { isReady: () => true }) }
  }
  const setUp = () => {
    const u = uniformsByDay()
    const land = new LandMaterialsOf(u)
    const island = new Mesh()
    island.add(land.rehearsal)
    const st = stage()
    /** One frame; a held one draws nothing. */
    const frame = (held = false) => {
      land.choose(st.s)
      if (!held && island.visible) for (const speck of land.rehearsal.children) if (speck.visible) (speck.onAfterRender as () => void)()
    }
    return { u, land, island, ...st, frame }
  }
  /** Mark programs linked without making them other programs. */
  const linkAll = (programs: Map<object, { isReady(): boolean }>) => programs.forEach((q) => (q.isReady = () => true))

  it('are the whole ones until cheaper ones are linked and have been drawn with; then at once on all the land', () => {
    const { land, frame, draw, programs } = setUp()
    const worn = land.now
    const is = (level: Level) => land.now[0] === land.pair(level)[0] && land.now[1] === land.pair(level)[1]
    frame()
    expect(is(Level.Full)).toBe(true)
    land.now.forEach(draw)
    for (let i = 0; i < 5; i++) frame()
    expect(is(Level.Full)).toBe(true)
    linkAll(programs)
    frame() // drawn with
    expect(is(Level.Full)).toBe(true)
    frame()
    expect(is(Level.Clear)).toBe(true)
    expect(land.now).toBe(worn)
  })
  it('go up with the rain and the snow in the same frame, by what is ready', () => {
    const { u, land, frame, draw, programs, asked } = setUp()
    land.now.forEach(draw)
    for (let i = 0; i < 16 && asked.length < 4; i++) (linkAll(programs), frame())
    // (the clear one is worn, those of rain and of snow have only been asked for)
    expect(asked).toHaveLength(4)
    expect(land.now[1]).toBe(land.pair(Level.Clear)[1])
    u.terrain.uRain.value = 0.1
    frame()
    expect(land.now[1]).toBe(land.pair(Level.Full)[1])
    for (let i = 0; i < 8; i++) (linkAll(programs), frame())
    expect(land.now[1]).toBe(land.pair(Level.Mild)[1])
    u.terrain.uSnow.value = 0.1
    frame()
    expect(land.now[1]).toBe(land.pair(Level.Full)[1])
    // it stops: a dry day with snow
    u.terrain.uRain.value = 0
    frame()
    expect(land.now[1]).toBe(land.pair(Level.Snow)[1])
    u.terrain.uSnow.value = u.terrain.uRain.value = 0
    frame()
    expect(land.now[1]).toBe(land.pair(Level.Clear)[1])
    expect(asked).toHaveLength(4)
  })
  it('on a winter day are whole snow alone first and the land after it, once there is enough snow to hide it', () => {
    const { u, land, frame, draw, programs } = setUp()
    land.now.forEach(draw)
    for (let i = 0; i < 16; i++) (linkAll(programs), frame())
    const worn = land.now
    const [day, alone] = [land.pair(Level.Snow), land.alone()]
    const at = (snow: number) => {
      u.terrain.uSnow.value = snow
      frame()
      return [...land.now]
    }
    expect(at(TIGHT)).toEqual(day)
    expect(at(TIGHT + 0.1)).toEqual([...day, ...alone])
    // it falls: the whole shader draws it all
    u.terrain.uRain.value = 0.1
    expect(at(0.9)).toEqual(land.pair(Level.Full))
    u.terrain.uRain.value = 0
    expect(at(0.9)).toEqual([...day, ...alone])
    expect(at(0)).toEqual(land.pair(Level.Clear))
    expect(land.now).toBe(worn)
    // drawn in that order (three: what was made first), and the land only where the snow has left something
    for (const first of alone) for (const then of day) expect(first.id).toBeLessThan(then.id)
    for (const m of day) expect(m.depthFunc).toBe(LessDepth)
    for (const m of [...alone, ...land.pair(Level.Full)]) expect(m.depthFunc).toBe(LessEqualDepth)
  })
  it('of whole snow are linked and drawn with before the winter day is', () => {
    const { u, land, frame, draw, programs } = setUp()
    u.terrain.uSnow.value = 0.9
    land.now.forEach(draw)
    for (let i = 0; i < 16; i++) {
      for (const [m, q] of programs) if (!land.alone().includes(m as MeshLambertMaterial)) q.isReady = () => true
      frame()
    }
    expect([...land.now]).toEqual(land.pair(Level.Full))
    for (let i = 0; i < 4; i++) (linkAll(programs), frame())
    expect([...land.now]).toEqual([...land.pair(Level.Snow), ...land.alone()])
  })
  it('are made ready anew when the picture is another one', () => {
    const { land, frame, draw, programs, asked } = setUp()
    land.now.forEach(draw)
    for (let i = 0; i < 12; i++) (frame(), linkAll(programs))
    expect(asked).toHaveLength(4)
    // (soft shadows switched off: three has linked what it draws with again)
    land.now.forEach(draw)
    for (let i = 0; i < 12; i++) (frame(), linkAll(programs))
    expect(asked).toHaveLength(8)
    expect(land.now[1]).toBe(land.pair(Level.Clear)[1])
  })
  it('wait while the island is not shown: nothing is drawn with there', () => {
    const { land, island, frame, draw, programs, asked } = setUp()
    island.visible = false
    land.now.forEach(draw)
    for (let i = 0; i < 6; i++) (frame(), linkAll(programs))
    expect(asked).toHaveLength(0)
    expect(land.now[1]).toBe(land.pair(Level.Full)[1])
  })
  it('are not ready by a frame that was held back', () => {
    const { land, frame, draw, programs } = setUp()
    land.now.forEach(draw)
    for (let i = 0; i < 6; i++) (frame(true), linkAll(programs))
    expect(land.now[1]).toBe(land.pair(Level.Full)[1])
    for (let i = 0; i < 4; i++) frame()
    expect(land.now[1]).toBe(land.pair(Level.Clear)[1])
  })
})

describe('what is drawn with them', () => {
  const atlas = { texture: null, table: { tiles: new Float32Array(64) }, tableVersion: 1 } as never
  /** 300 level triangles, then two of a cliff; or as many of plain blocks. */
  const chunkOf = async (round: boolean) => {
    const n = 302 * 3
    const opaque = {
      index: Uint32Array.from({ length: n }, (_, i) => n - 1 - i),
      position: new Float32Array(n * 3),
      normal: Float32Array.from({ length: n * 3 }, (_, i) => (i % 3 === 1 ? 1 : 0)),
      uv: new Float32Array(0),
      tile: new Float32Array(0),
      color: new Float32Array(n * 3),
      bank: Float32Array.from({ length: n }, (_, i) => (i < n - 6 ? 0 : 1.5)),
    }
    const world = new VoxelWorld()
    world.reset(1, 1, 8)
    const pool = { capacity: 1, stats: () => ({ workers: 1 }), mesh: () => Promise.resolve({ opaque, transparent: { index: new Uint32Array(0) } }) }
    const chunks = new ChunkRenderer(createSceneUniforms(), world, atlas, pool as never)
    if (round) chunks.round = roomLand(EngineConfigSchema.parse({}).interior.mesh)
    chunks.update()
    await new Promise((done) => setTimeout(done, 0))
    return { chunks, mesh: chunks.group.children.find((o): o is Mesh => o instanceof Mesh)! }
  }
  it('a chunk of round land: the plain triangles with the plain material, the rest with the other, one shadow', async () => {
    const { chunks, mesh } = await chunkOf(true)
    expect(mesh.material).toBe(chunks.land.now)
    expect(mesh.geometry.groups).toEqual([
      { start: 0, count: 900, materialIndex: 0 },
      { start: 900, count: 6, materialIndex: 1 },
      // (and the same with whole snow alone, when there is such)
      { start: 0, count: 900, materialIndex: 2 },
      { start: 900, count: 6, materialIndex: 3 },
    ])
    ;(mesh.onBeforeShadow as () => void)()
    expect(mesh.geometry.groups.map((g) => g.count)).toEqual([906, -1, -1, -1])
    expect(mesh.customDepthMaterial).toBeDefined()
    expect(mesh.castShadow).toBe(true)
  })
  it('a chunk of blocks: one material, as it was', async () => {
    const { chunks, mesh } = await chunkOf(false)
    expect(mesh.material).toBe(chunks.opaqueMaterial)
    expect(mesh.geometry.groups).toEqual([])
  })
  it('the flat bed of the sea round the island: all of it, with the material that knows water', () => {
    const cfg = EngineConfigSchema.parse({})
    const world = new VoxelWorld()
    const island = new ChunkRenderer(createSceneUniforms(), world, atlas, { stats: () => ({ workers: 0 }) } as never)
    island.round = roomLand(cfg.interior.mesh)
    const bed = new BlockSurfaces(island, atlas, new BlockPalette(), cfg).create('core:sand', [[0, 0, 8, 4, 2]], 0, false, true, 2)
    expect(bed.material).toBe(island.land.now)
    expect(bed.geometry.groups).toEqual([{ start: 0, count: bed.geometry.index!.count, materialIndex: 1 }])
  })
})
