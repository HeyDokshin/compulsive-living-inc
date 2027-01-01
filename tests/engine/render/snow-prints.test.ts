/** The prints in the snow: which are kept, how they fill up, the window they are drawn in, who leaves them. */
import { DoubleSide, type InstancedBufferGeometry, type Material, type Mesh } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import { NodeMaterials } from '../../../src/engine/render/nodeMaterials'
import { DRAWN, placeWindow, PrintRing } from '../../../src/engine/render/printRing'
import { VoxelWorld } from '../../../src/engine/world/VoxelWorld'
import { DrawnGround } from '../../../src/engine/render/DrawnGround'
import { SnowPrints } from '../../../src/engine/render/SnowPrints'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { renderConfig } from '../../../src/engine/engineConfig/render'

const press = (r: PrintRing, x: number, z = 0) => r.press(x, z, 0, 0.3, 0.15, 1, 0.08)

describe('the ring of prints', () => {
  it('writes them the older first, turned and sided, and only those that reach the window', () => {
    const r = new PrintRing(8, 2)
    r.press(1, 2, Math.PI / 2, 0.3, 0.15, -1, 0.08)
    press(r, 50)
    press(r, 2)
    const out = new Float32Array(8 * DRAWN)
    expect(r.write(out, 0, 0, 0, 6)).toBe(2)
    expect([...out.slice(0, 8)].map((v) => +v.toFixed(3) + 0)).toEqual([1, 2, 0.3, 0.15, 1, 0, -1, 0.08])
    expect(out[DRAWN]).toBe(2)
    // one whose middle is a little outside still reaches in
    press(r, 6.2)
    expect(r.write(out, 3, 0, 0, 6)).toBe(1)
  })

  it('keeps so many: the oldest fade before they go', () => {
    const r = new PrintRing(10, 4)
    for (let i = 0; i < 10; i++) press(r, i)
    expect(r.crowded).toBe(true)
    expect([0, 1, 2, 3, 4, 9].map((n) => r.left(n))).toEqual([0, 0.25, 0.5, 0.75, 1, 1])
    press(r, 10)
    expect(r.left(0)).toBe(0)
    expect(r.left(1)).toBe(0)
    expect(r.left(10)).toBe(1)
  })

  it('snow fills them all alike, those made since less, and once none is left it is empty', () => {
    const r = new PrintRing(10, 2)
    press(r, 0)
    r.fill(0.4)
    press(r, 1)
    r.fill(0.4)
    expect(r.left(0)).toBeCloseTo(0.2)
    expect(r.left(1)).toBeCloseTo(0.6)
    r.fill(0.7)
    expect(r.write(new Float32Array(10 * DRAWN), 0, 0, 0, 6)).toBe(0)
    expect(r.count).toBe(0)
    // (nothing to fill: the next one is made whole)
    r.fill(5)
    press(r, 2)
    expect(r.left(0)).toBe(1)
  })
})

describe('the window they are drawn in', () => {
  it('moves by whole blocks, and only when the camera has gone on a little', () => {
    const w = { x: 0, z: 0, span: 0 }
    expect(placeWindow(w, 10.3, 20.7, 4, 12)).toBe(true)
    expect(w).toEqual({ x: 4, z: 15, span: 12 })
    expect(placeWindow(w, 10.9, 20.1, 4, 12)).toBe(false)
    expect(placeWindow(w, 11.4, 20.1, 4, 12)).toBe(true)
    expect(Number.isInteger(w.x) && Number.isInteger(w.z)).toBe(true)
  })

  it('holds all that is seen, wherever in it the camera is, up to its largest', () => {
    const w = { x: 0, z: 0, span: 0 }
    for (const reach of [3, 5.4, 6.8, 11, 17.3])
      for (let x = 0; x < 9; x += 0.37) {
        placeWindow(w, x, -x, reach, 12)
        // (whole but for the half a block over which they fade)
        expect(Math.min(x - w.x, w.x + w.span - x, -x - w.z, w.z + w.span + x) - 0.5).toBeGreaterThanOrEqual(reach)
      }
    placeWindow(w, 0, 0, 90, 12)
    expect(w.span).toBe(48)
  })

  it('is no bigger than it need be, and does not flicker between two sizes', () => {
    const w = { x: 0, z: 0, span: 0 }
    const span = (reach: number) => (placeWindow(w, 0, 0, reach, 12), w.span)
    expect([4, 5, 6.8].map(span)).toEqual([12, 14, 18])
    expect(span(6.4)).toBe(18)
    expect(span(5.4)).toBe(14)
  })
})

describe('the map of them', () => {
  const map = () => {
    const uniforms = createSceneUniforms()
    uniforms.snow.uSnow.value = 1
    const seen = { whole: 0, prints: [] as number[] }
    const renderer = {
      autoClear: true,
      getRenderTarget: () => null,
      setRenderTarget: () => {},
      getClearColor: () => {},
      getClearAlpha: () => 1,
      setClearColor: () => {},
      clear: () => void seen.whole++,
      render: (m: { geometry: { instanceCount: number } }) => void seen.prints.push(m.geometry.instanceCount),
    }
    const prints = new SnowPrints(uniforms)
    prints.configure(renderConfig.parse({}).terrain.prints, null)
    const frame = (dt = 1 / 60, x = 0, reach = 5) => prints.update(renderer as never, dt, x, 0, reach)
    return { prints, uniforms, seen, frame, step: (x: number) => prints.press(x, 0, 0, 0.33, 1, 0.3) }
  }

  it('is drawn when a foot comes down, one print at a time, and not in between', () => {
    const { seen, frame, step } = map()
    frame()
    expect(seen).toEqual({ whole: 0, prints: [] })
    step(0)
    step(0.4)
    for (let i = 0; i < 30; i++) frame()
    expect(seen).toEqual({ whole: 1, prints: [2] })
    step(0.8)
    for (let i = 0; i < 30; i++) frame()
    expect(seen).toEqual({ whole: 1, prints: [2, 1] })
    // the camera has gone on: all of them, once
    for (let i = 0; i < 30; i++) frame(1 / 60, 3)
    expect(seen).toEqual({ whole: 2, prints: [2, 1, 3] })
  })

  it('fills up in a snowfall and shows none once they are level, nor where the snow has gone', () => {
    const { prints, uniforms, frame, step } = map()
    const at = uniforms.prints.uPrintsAt.value
    step(0)
    prints.snowfall = 1
    frame()
    expect(at[2]).toBeGreaterThan(0)
    for (let i = 0; i < 300; i++) frame(1)
    expect(at[2]).toBe(0)
    step(0)
    frame()
    expect(at[2]).toBeGreaterThan(0)
    uniforms.snow.uSnow.value = 0
    frame()
    expect(at[2]).toBe(0)
  })
})

describe('the map drawn by nodes', () => {
  const off = EngineConfigSchema.parse({}).render.nodes
  const isNode = (m: Material) => (m as { isNodeMaterial?: boolean }).isNodeMaterial === true
  const map = () => {
    const uniforms = createSceneUniforms()
    uniforms.snow.uSnow.value = 1
    const drawn: { by: Material; prints: number; whole: boolean }[] = []
    let whole = false
    const renderer = {
      autoClear: true,
      compile: () => {},
      setNodesHandler: () => {},
      getContext: () => ({}),
      extensions: {},
      getRenderTarget: () => null,
      setRenderTarget: () => {},
      getClearColor: () => {},
      getClearAlpha: () => 1,
      setClearColor: () => {},
      clear: () => void (whole = true),
      render: (m: Mesh<InstancedBufferGeometry, Material>) => {
        drawn.push({ by: m.material, prints: m.geometry.instanceCount, whole })
        whole = false
      },
    }
    const nodes = new NodeMaterials(renderer as never, uniforms)
    const prints = new SnowPrints(uniforms)
    prints.configure(renderConfig.parse({}).terrain.prints, nodes)
    const frame = () => prints.update(renderer as never, 0, 0, 0, 5)
    return { nodes, prints, drawn, uniforms, frame, step: (x: number) => prints.press(x, 0, 0, 0.33, 1, 0.3) }
  }
  const on = async (nodes: NodeMaterials) => {
    nodes.applyConfig({ ...off, prints: true })
    await vi.waitFor(() => expect(nodes.prints).not.toBeNull())
  }

  it('takes nodes once they are loaded and gives them back, and every print is there each time', async () => {
    const { nodes, prints, drawn, uniforms, frame, step } = map()
    const last = () => drawn.at(-1)!
    step(0)
    step(0.4)
    frame()
    const glsl = last().by
    expect(isNode(glsl)).toBe(false)

    await on(nodes)
    frame()
    const made = last().by
    expect(isNode(made)).toBe(true)
    expect(last(), 'what is pressed is kept').toMatchObject({ prints: 2, whole: true })
    const texture = uniforms.prints.uPrints.value
    step(0.8)
    frame()
    expect(last(), 'the new one over the others').toEqual({ by: made, prints: 1, whole: false })
    frame()
    expect(drawn).toHaveLength(3)

    const gone = vi.fn()
    made.addEventListener('dispose', gone)
    nodes.applyConfig(off)
    frame()
    expect(last()).toEqual({ by: glsl, prints: 3, whole: true })
    expect(gone).toHaveBeenCalledTimes(1)
    expect(uniforms.prints.uPrints.value, 'the map the ground reads is the same').toBe(texture)

    await on(nodes)
    frame()
    for (const m of [last().by, glsl]) m.addEventListener('dispose', gone)
    prints.dispose()
    expect(gone).toHaveBeenCalledTimes(3)
  })

  it('blends as the GLSL one does, and both sides of its quads are drawn', async () => {
    const { nodes, drawn, frame, step } = map()
    step(0)
    frame()
    await on(nodes)
    frame()
    const [glsl, made] = drawn.map((d) => d.by)
    for (const key of [
      'blending',
      'blendEquation',
      'blendSrc',
      'blendDst',
      'blendSrcAlpha',
      'blendDstAlpha',
      'depthTest',
      'depthWrite',
      'transparent',
    ] as const)
      expect(made![key], key).toBe(glsl![key])
    // (WebGPU: the map is drawn turned over there, and its quads show their backs)
    expect(made!.side).toBe(DoubleSide)
    expect(made!.forceSinglePass, 'in one draw, not a side at a time').toBe(true)
  })

  it('switched off while it loads, it stays off', async () => {
    const { nodes } = map()
    nodes.applyConfig({ ...off, prints: true })
    nodes.applyConfig(off)
    await nodes.want()
    await import('../../../src/engine/render/nodes/prints')
    await new Promise((done) => setTimeout(done))
    expect(nodes.prints).toBeNull()
  })
})

describe('feet on the drawn ground', () => {
  const ground = (snow: number) => {
    const pressed: number[][] = []
    const prints = { sink: (d: number) => Math.min(0.05, d * 0.6), press: (...a: number[]) => void pressed.push(a) }
    const land = new VoxelWorld()
    land.reset(8, 1, 16)
    for (let x = 0; x < land.sizeX; x++) for (let z = 0; z < land.sizeZ; z++) land.setId(x, 0, z, 'core:grass')
    const g = new DrawnGround({
      island: { round: {} as never, world: land },
      hills: { dirty: false, version: 0, isFlat: (x) => x > 100, lift: () => 0.25, rise: () => 0 },
      syncHills: () => {},
      cover: { snowDepth: () => snow, puddle: () => 0, prints: prints as never },
      isDeck: () => false,
      isLiquid: () => false,
    })
    return { g, pressed }
  }

  it('stand a little way down in the snow, on the ground elsewhere', () => {
    expect(ground(0.3).g.stand(1, 1)).toBeCloseTo(0.3 + 0.25 - 0.05)
    expect(ground(0.02).g.stand(1, 1)).toBeCloseTo(0.02 + 0.25 - 0.012)
    expect(ground(0).g.stand(1, 1)).toBe(0.25)
    expect(ground(0.3).g.stand(101, 1)).toBe(0)
  })

  it('leave a print in snow alone', () => {
    const { g, pressed } = ground(0.3)
    g.tread(1, 2, 0.5, 0.3, -1)
    g.tread(101, 2, 0.5, 0.3, -1)
    expect(pressed).toEqual([[1, 2, 0.5, 0.3, -1, 0.3]])
    const bare = ground(0)
    bare.g.tread(1, 2, 0.5, 0.3, -1)
    expect(bare.pressed).toEqual([])
  })
})
