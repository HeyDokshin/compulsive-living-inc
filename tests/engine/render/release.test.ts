/** What a plugin's object held on the graphics card is freed with it; what was lent to it stays. */
import { BoxGeometry, CanvasTexture, DataTexture, Group, Mesh, MeshBasicMaterial, Sprite, SpriteMaterial, Texture } from 'three'
import { expect, it } from 'vitest'
import { release, shared } from '../../../src/engine/render/release'

/** Count `dispose` on a geometry, material or texture. */
function watch<T extends { addEventListener(type: 'dispose', fn: () => void): void }>(thing: T, log: string[], name: string): T {
  thing.addEventListener('dispose', () => void log.push(name))
  return thing
}

const canvas = () => ({ width: 1, height: 1 }) as unknown as HTMLCanvasElement

it('frees geometries, materials and the textures drawn for them, all through the object', () => {
  const log: string[] = []
  const root = new Group()
  const glow = watch(new CanvasTexture(canvas()), log, 'canvas')
  root.add(new Sprite(watch(new SpriteMaterial({ map: glow }), log, 'sprite material')))
  const inner = new Group()
  inner.add(
    new Mesh(watch(new BoxGeometry(), log, 'box'), [watch(new MeshBasicMaterial({ alphaMap: watch(new DataTexture(), log, 'data') }), log, 'material')]),
  )
  root.add(inner)
  release(root)
  expect(log.sort()).toEqual(['box', 'canvas', 'data', 'material', 'sprite material'])
})

it('leaves what was lent: shared geometry, materials and textures, and a picture loaded from a file', () => {
  const log: string[] = []
  const lent = shared(watch(new CanvasTexture(canvas()), log, 'lent texture'))
  const file = watch(new Texture(), log, 'file texture')
  const mesh = new Mesh(shared(watch(new BoxGeometry(), log, 'lent box')), watch(new MeshBasicMaterial({ map: lent, alphaMap: file }), log, 'own material'))
  const model = new Mesh(
    watch(new BoxGeometry(), log, 'box'),
    shared(watch(new MeshBasicMaterial({ map: watch(new CanvasTexture(canvas()), log, 'atlas') }), log, 'lent material')),
  )
  const root = new Group().add(mesh, model)
  release(root)
  expect(log.sort()).toEqual(['box', 'own material'])
})

it('a part that frees itself is asked to, once, and is not gone through', () => {
  const log: string[] = []
  const model = new Group()
  model.add(new Mesh(watch(new BoxGeometry(), log, 'inside'), watch(new MeshBasicMaterial(), log, 'inside material')))
  model.userData.dispose = () => void log.push('asked')
  const root = new Group().add(model)
  release(root)
  release(root)
  expect(log).toEqual(['asked'])
})
