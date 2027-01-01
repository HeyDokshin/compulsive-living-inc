/** Bag icons (render/IconRenderer.ts): what draws them is linked in the background first, once for each material; a picture on a thing is seen. */
import { BoxGeometry, type Camera, type Color, Group, Mesh, MeshLambertMaterial, type Object3D } from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import { IconRenderer } from '../../../src/engine/render/IconRenderer'
import { TurnView } from '../../../src/engine/render/ItemView'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'

afterEach(() => void vi.unstubAllGlobals())

/** A page to make the picture on. */
const page = () =>
  vi.stubGlobal('document', {
    createElement: () => ({
      getContext: () => ({ createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData: () => {} }),
      toDataURL: () => 'data:icon',
    }),
  })

it('waits for its programs before it draws, asks for them once, and gives the game its target back', async () => {
  page()
  const material = new MeshLambertMaterial()
  const library = {
    pictures: { ready: () => Promise.resolve() },
    drawingsReady: () => Promise.resolve(),
    getModel: () => Promise.resolve({ def: {} }),
    createVoxel: () => new Group().add(new Mesh(new BoxGeometry(), material)) as Object3D,
  }
  const did: string[] = []
  const screen = { name: 'the game’s' }
  let target: unknown = screen
  let linked = () => {}
  const renderer = {
    getRenderTarget: () => target,
    setRenderTarget: (t: unknown) => void (target = t),
    getClearColor: (c: Color) => c,
    getClearAlpha: () => 1,
    setClearColor: () => {},
    clear: () => {},
    info: { render: { calls: 7, triangles: 9 } },
    compileAsync: () => (did.push(target === screen ? 'linked for the screen' : 'link'), new Promise<void>((r) => (linked = r))),
    render: () => (did.push('draw'), (renderer.info.render.calls = 1)),
  }
  const back = { read: () => (did.push('read'), Promise.resolve()) }
  const icons = new IconRenderer(createSceneUniforms(), renderer as never, library as never, back, 8)
  const first = icons.draw('core:apple', undefined, 'iso')
  await new Promise((r) => setTimeout(r, 0))
  expect(did).toEqual(['link'])
  expect(target).toBe(screen)
  linked()
  expect(await first).toBe('data:icon')
  expect(await icons.draw('core:apple', undefined, 'iso')).toBe('data:icon')
  expect(did).toEqual(['link', 'draw', 'read', 'draw', 'read'])
  expect(target).toBe(screen)
  expect(renderer.info.render.calls).toBe(7)
})

it('looks at a thing with a picture on it more from in front', async () => {
  page()
  const sign = { made: { shapes: [{ is: 'panel', face: 'test:sign' }], parts: {} } }
  const library = {
    pictures: { ready: () => Promise.resolve() },
    drawingsReady: () => Promise.resolve(),
    getModel: (id: string) => Promise.resolve({ def: id === 'test:sign' ? sign : {} }),
    createVoxel: () => new Group().add(new Mesh(new BoxGeometry(), new MeshLambertMaterial())) as Object3D,
  }
  const from: number[] = []
  const renderer = {
    getRenderTarget: () => null,
    setRenderTarget: () => {},
    getClearColor: (c: Color) => c,
    getClearAlpha: () => 1,
    setClearColor: () => {},
    clear: () => {},
    info: { render: { calls: 0, triangles: 0 } },
    compileAsync: () => Promise.resolve(),
    render: (_: unknown, { position }: Camera) => void from.push(position.x / position.z),
  }
  const back = { read: () => Promise.resolve() }
  const icons = new IconRenderer(createSceneUniforms(), renderer as never, library as never, back, 8)
  for (const id of ['test:stone', 'test:sign']) await icons.draw(id, undefined, 'iso')
  expect(from[0]).toBeCloseTo(1)
  expect(from[1]).toBeLessThan(0.6)
})

it('turns a thing about: drawn from where it is seen, one picture at a time, the last asked for in the end', async () => {
  page()
  vi.stubGlobal(
    'ImageData',
    class {
      constructor(public data: unknown) {}
    },
  )
  const screen = { name: 'the game’s' }
  let target: unknown = screen
  const seen: number[] = []
  let arrive = () => {}
  const renderer = {
    getRenderTarget: () => target,
    setRenderTarget: (t: unknown) => void (target = t),
    getClearColor: (c: Color) => c,
    getClearAlpha: () => 1,
    setClearColor: () => {},
    clear: () => {},
    info: { render: { calls: 7, triangles: 9 } },
    render: (_: unknown, camera: Camera) => void seen.push(Math.round(Math.atan2(camera.position.x, camera.position.z) * 10) / 10),
  }
  const back = { read: () => new Promise<void>((r) => (arrive = r)) }
  const uniforms = createSceneUniforms()
  uniforms.style.uCurve.value = 0.4
  const put = vi.fn()
  const canvas = { width: 1, height: 1, getContext: () => ({ putImageData: put }) } as unknown as HTMLCanvasElement
  const view = new TurnView(renderer as never, uniforms, back, new Mesh(new BoxGeometry(), new MeshLambertMaterial()), 8)
  view.draw(canvas, 0, 0)
  view.draw(canvas, 0.5, 0) // (never seen: another was asked for before the first came back)
  view.draw(canvas, 1, 0)
  expect(seen).toEqual([0])
  expect(target).toBe(screen)
  expect(uniforms.style.uCurve.value).toBe(0.4)
  arrive()
  await new Promise((r) => setTimeout(r, 0))
  expect(seen).toEqual([0, 1])
  expect(canvas.width).toBe(8)
  expect(put).toHaveBeenCalledTimes(1)
  // closed while a picture is on its way: it is not shown
  view.dispose()
  arrive()
  await new Promise((r) => setTimeout(r, 0))
  expect(put).toHaveBeenCalledTimes(1)
})
