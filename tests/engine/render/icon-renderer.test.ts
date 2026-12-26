/** Bag icons (render/IconRenderer.ts): what draws them is linked in the background first, once for each material; a picture on a thing is seen. */
import { BoxGeometry, type Camera, type Color, Group, Mesh, MeshLambertMaterial, type Object3D, type OrthographicCamera } from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import { IconRenderer } from '../../../src/engine/render/IconRenderer'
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
  const library = { getModel: () => Promise.resolve({ def: {} }), createVoxel: () => new Group().add(new Mesh(new BoxGeometry(), material)) as Object3D }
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
    readRenderTargetPixelsAsync: () => (did.push('read'), Promise.resolve()),
  }
  const icons = new IconRenderer(createSceneUniforms(), renderer as never, library as never, 8)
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
    readRenderTargetPixelsAsync: () => Promise.resolve(),
  }
  const icons = new IconRenderer(createSceneUniforms(), renderer as never, library as never, 8)
  for (const id of ['test:stone', 'test:sign']) await icons.draw(id, undefined, 'iso')
  expect(from[0]).toBeCloseTo(1)
  expect(from[1]).toBeLessThan(0.6)
})

it('makes a portrait once somebody’s model is there, of their upper half, and gives them back', async () => {
  page()
  const who = new Group()
  const looked: Array<{ y: number; half: number }> = []
  const renderer = {
    getRenderTarget: () => null,
    setRenderTarget: () => {},
    getClearColor: (c: Color) => c,
    getClearAlpha: () => 1,
    setClearColor: () => {},
    clear: () => {},
    info: { render: { calls: 0, triangles: 0 } },
    compileAsync: () => Promise.resolve(),
    render: (_: unknown, camera: Camera) => void looked.push({ y: camera.position.y, half: (camera as OrthographicCamera).top }),
    readRenderTargetPixelsAsync: () => Promise.resolve(),
  }
  const icons = new IconRenderer(createSceneUniforms(), renderer as never, {} as never, 8)
  const portrait = icons.portrait(who, 16)
  await new Promise((r) => setTimeout(r, 70))
  expect(looked).toEqual([]) // their file is not read yet
  const body = new Mesh(new BoxGeometry(1, 2, 1), new MeshLambertMaterial())
  body.position.y = 1
  who.add(body)
  expect(await portrait).toBe('data:icon')
  expect(looked[0]!.half).toBeLessThan(1) // not the whole of them
  expect(looked[0]!.y).toBeGreaterThan(1)
  expect(who.parent).toBeNull()
  icons.dispose()
  expect(await icons.portrait(new Group(), 16)).toBeNull()
})
