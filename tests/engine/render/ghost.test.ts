import { BoxGeometry, Mesh, MeshBasicMaterial, Object3D, ShaderLib, type WebGLRenderer } from 'three'
import { describe, expect, it } from 'vitest'
import { coverAhead, disposeGhost, Ghosts } from '../../../src/engine/render/ghost'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'

describe('who counts as hidden', () => {
  // the camera looks from 30° over the ground: a line to it rises half a block a block
  const rise = 0.5
  const cover = 1.2
  /** Is a point `h` over the feet hidden by a thing `tall` standing `off` blocks before it (level ground)? */
  const hidden = (h: number, tall: number, off: number) => {
    const along = off / Math.cos(Math.asin(rise))
    return h + along * rise < tall && along > coverAhead(h, rise, cover)
  }

  it('not by grass, a fern or a bush, wherever it stands', () => {
    for (const tall of [0.3, 0.7, 1.1]) for (let off = 0; off < 4; off += 0.1) for (const h of [0, 0.4, 0.9, 1.3]) expect(hidden(h, tall, off)).toBe(false)
  })

  it('by a house or a cliff', () => {
    for (const h of [0.1, 0.8, 1.4]) expect(hidden(h, 5, 2.5)).toBe(true)
  })
})

describe('ghosts', () => {
  it('give each mesh one see-through copy, and one to what is put on later', () => {
    const ghosts = new Ghosts(createSceneUniforms())
    const view = new Object3D()
    const geometry = new BoxGeometry()
    view.add(new Mesh(geometry, new MeshBasicMaterial()))
    const look = { color: '#ffffff', opacity: 0.5 }
    const copies = () => {
      let n = 0
      view.traverse((o) => void (o.userData.silhouette && n++))
      return n
    }
    ghosts.frame(view, look, 3, false)
    expect(copies()).toBe(1)
    ghosts.frame(view, look, 3, true)
    expect(copies()).toBe(1)
    view.add(new Mesh(geometry, new MeshBasicMaterial()))
    ghosts.frame(view, look, 3, true)
    expect(copies()).toBe(2)
    disposeGhost(view)
    ghosts.dispose()
  })

  it('are on a body from the first frame it is there: drawn without one first, the picture would wait for a pipeline used for nothing else', () => {
    const ghosts = new Ghosts(createSceneUniforms())
    const view = new Object3D()
    const look = { color: '#ffffff', opacity: 0.5 }
    ghosts.frame(view, look, 3, false) // (a character whose file is on its way)
    const skin = new MeshBasicMaterial()
    const body = new Object3D().add(new Mesh(new BoxGeometry(), skin))
    skin.userData.own = true
    view.add(body)
    ghosts.frame(view, look, 3, false)
    expect([skin.stencilWrite, body.children[0]!.children.length]).toEqual([true, 1])
    disposeGhost(view)
    ghosts.dispose()
  })

  it('are on whatever stands before someone: they are drawn after the things and before the land, see-through parts in their own turn', () => {
    const ghosts = new Ghosts(createSceneUniforms())
    const view = new Object3D()
    const body = new Mesh(new BoxGeometry(), new MeshBasicMaterial())
    const glass = new Mesh(new BoxGeometry(), new MeshBasicMaterial({ transparent: true }))
    view.add(body, glass)
    ghosts.frame(view, { color: '#ffffff', opacity: 0.5 }, 3, false)
    expect(body.renderOrder).toBeGreaterThan(0)
    expect(body.renderOrder).toBeLessThan(1)
    expect(glass.renderOrder).toBe(0)
    disposeGhost(view)
    ghosts.dispose()
  })

  it('moves the copy after the world is bent, or it would be drawn elsewhere', () => {
    const ghosts = new Ghosts(createSceneUniforms())
    const view = new Object3D()
    ghosts.frame(view, { color: '#ffffff', opacity: 0.5 }, 3, false)
    const { material } = view.userData.ghost as { material: MeshBasicMaterial }
    const shader = { ...ShaderLib.basic, uniforms: {} } as Parameters<typeof material.onBeforeCompile>[0]
    material.onBeforeCompile(shader, {} as WebGLRenderer)
    expect(shader.vertexShader.indexOf('ghostAhead')).toBeGreaterThan(shader.vertexShader.indexOf('uCurve > 0.0'))
    expect(shader.uniforms.uGhost!.value).toMatchObject({ x: 3, y: ghosts.cover })
    disposeGhost(view)
  })
})
