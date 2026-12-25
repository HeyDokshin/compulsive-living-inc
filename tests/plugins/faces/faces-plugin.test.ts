/** The faces plugin over a canvas that does what the page's does: given a width, it is blank again. */
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import faces, { type Faces } from '../../../src/plugins/faces'
import { fakeGame } from '../../helpers/fakeApi'

class Canvas {
  height = 150
  /** What is painted on it. */
  picture: 'blank' | 'face' = 'blank'
  private w = 300
  get width() {
    return this.w
  }
  set width(v: number) {
    this.w = v
    this.picture = 'blank'
  }
  getContext() {
    const draws: Record<string, unknown> = {
      clearRect: () => void (this.picture = 'blank'),
      drawImage: (from: Canvas) => void (this.picture = from.picture),
      createRadialGradient: () => ({ addColorStop: () => undefined }),
      createLinearGradient: () => ({ addColorStop: () => undefined }),
    }
    for (const paint of ['fill', 'stroke', 'fillRect']) draws[paint] = () => void (this.picture = 'face')
    return new Proxy(draws, { get: (o, k) => o[k as string] ?? (() => undefined), set: () => true })
  }
}

beforeEach(() => void vi.stubGlobal('document', { createElement: () => new Canvas() }))
afterEach(() => void vi.unstubAllGlobals())

function head() {
  const g = fakeGame()
  let paint!: (ctx: { dt: number; time: number }) => void
  const root = new THREE.Object3D()
  const mesh = new THREE.Object3D()
  root.add(mesh)
  /** The picture the face fades from now, and how far it is (null: from nothing, only the current one shows). */
  let from: { picture: string; mix: number } | null = null
  const slot = {
    mesh,
    root,
    model: 'test:head',
    face: { size: [1, 1], center: [0, 0, 0], front: 0, style: {} },
    picture: () => undefined,
    fadeFrom: (t: { image: Canvas } | null, mix: number) => void (from = t && mix < 1 ? { picture: t.image.picture, mix } : null),
  }
  const render = { three: THREE, pixelsPerBlock: 30, models: { eachEyes: () => {}, eachFace: (fn: (s: typeof slot) => void) => fn(slot) } }
  Object.assign(g.api, { render, onDispose: () => undefined, systems: { add: (s: { run: typeof paint }) => void (paint = s.run) } })
  g.load(faces)
  const control = g.services['faces:control'] as Faces
  return { render, show: (e: Parameters<Faces['show']>[1]) => control.show(root, e), frame: () => paint({ dt: 0.016, time: 0 }), from: () => from }
}

describe('a face that changes its expression', () => {
  it('fades from the one before', () => {
    const h = head()
    h.frame()
    h.show('joy')
    h.frame()
    expect(h.from()).toEqual({ picture: 'face', mix: 0 })
  })

  it('and its size in the same frame shows the new one at once, not out of a blank', () => {
    const h = head()
    h.frame()
    h.render.pixelsPerBlock = 100
    h.show('joy')
    h.frame()
    expect(h.from()).toBeNull()
  })

  it('…also when it was still fading from an older one', () => {
    const h = head()
    h.frame()
    h.show('joy')
    h.frame()
    h.render.pixelsPerBlock = 100
    h.show('sad')
    h.frame()
    expect(h.from()).toBeNull()
  })
})
