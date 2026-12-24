import { describe, expect, it } from 'vitest'
import { FrameCost, FRAME_PASSES, meterPasses } from '../../../src/engine/render/FrameCost'

const draw = (c: { calls: number; triangles: number }, calls: number, triangles: number) => {
  c.calls += calls
  c.triangles += triangles
}

describe('the cost of a frame by pass', () => {
  it('gives each pass what was drawn while it was on, and the parts add up to the whole', () => {
    const c = { calls: 0, triangles: 0 }
    const cost = new FrameCost(c)
    cost.begin()
    const outer = cost.enter('scene')
    // the shadows are drawn inside the scene's render call, before the scene
    const was = cost.enter('shadows')
    draw(c, 40, 9000)
    cost.enter(was)
    draw(c, 100, 50000)
    cost.enter(outer)
    cost.enter('post')
    draw(c, 6, 12)
    cost.enter('glass')
    draw(c, 2, 4)
    cost.end()
    const f = cost.read()
    expect(f.passes).toEqual({
      shadows: { calls: 40, triangles: 9000 },
      scene: { calls: 100, triangles: 50000 },
      post: { calls: 6, triangles: 12 },
      glass: { calls: 2, triangles: 4 },
    })
    expect(f.calls).toBe(c.calls)
    expect(f.triangles).toBe(c.triangles)
    expect(Object.keys(f.passes)).toEqual([...FRAME_PASSES])
  })

  it('keeps the last whole frame while the next is drawn, and starts each frame from nothing', () => {
    const c = { calls: 0, triangles: 0 }
    const cost = new FrameCost(c)
    cost.begin()
    draw(c, 10, 100)
    cost.end()
    // the counters are reset by the renderer at a frame's start
    c.calls = c.triangles = 0
    cost.begin()
    draw(c, 3, 30)
    expect(cost.read().calls).toBe(10)
    cost.end()
    expect(cost.read()).toMatchObject({ calls: 3, triangles: 30, passes: { scene: { calls: 3, triangles: 30 } } })
  })

  it('does not count what is drawn between frames (icons, pictures), even if the counters are put back', () => {
    const c = { calls: 0, triangles: 0 }
    const cost = new FrameCost(c)
    cost.begin()
    draw(c, 5, 50)
    cost.end()
    const was = cost.enter('post')
    draw(c, 99, 999)
    cost.enter(was)
    c.calls = 5
    c.triangles = 50
    expect(cost.read()).toMatchObject({ calls: 5, triangles: 50 })
  })

  it('meters a renderer: shadows inside the scene, other scenes as full-screen passes, the glass when told', () => {
    const counters = { calls: 0, triangles: 0 }
    const island = { name: 'island' }
    const quad = { name: 'quad' }
    const renderer = {
      info: { render: counters },
      shadowMap: { render: () => draw(counters, 30, 3000) },
      render(scene: { name: string }, _camera: null) {
        if (scene === island) {
          this.shadowMap.render()
          draw(counters, 200, 90000)
        } else draw(counters, 1, 2)
      },
    }
    const cost = meterPasses(renderer, island)
    cost.begin()
    renderer.render(quad, null)
    renderer.render(island, null)
    renderer.render(quad, null)
    cost.only = 'glass'
    renderer.render(quad, null)
    renderer.render(quad, null)
    cost.only = null
    cost.end()
    expect(cost.read()).toEqual({
      calls: 234,
      triangles: 93008,
      passes: {
        shadows: { calls: 30, triangles: 3000 },
        scene: { calls: 200, triangles: 90000 },
        post: { calls: 2, triangles: 4 },
        glass: { calls: 2, triangles: 4 },
      },
    })
  })

  /** A renderer that draws nothing: the island's render draws its shadows first. */
  const stub = () => {
    const island = { name: 'island' }
    const quad = { name: 'quad' }
    const renderer = {
      info: { render: { calls: 0, triangles: 0 } },
      shadowMap: { render: () => {} },
      bound: [] as (object | null)[],
      setRenderTarget(target: object | null) {
        this.bound.push(target)
      },
      render(scene: { name: string }, _camera: null) {
        if (scene === island) this.shadowMap.render()
      },
    }
    return { island, quad, renderer }
  }

  it('tells the GPU timer which pass is drawn, and not that nothing is between two full-screen passes', () => {
    const { island, quad, renderer } = stub()
    const seen: number[] = []
    const cost = meterPasses(renderer, island, { pass: (i) => void seen.push(i) })
    // between frames (icons, pictures) the timer hears nothing
    renderer.render(quad, null)
    expect(seen).toEqual([])
    cost.begin()
    renderer.render(island, null)
    renderer.render(quad, null)
    renderer.render(quad, null)
    cost.only = 'glass'
    renderer.render(quad, null)
    cost.only = null
    cost.end()
    const [shadows, scene, post, glass] = (['shadows', 'scene', 'post', 'glass'] as const).map((pass) => FRAME_PASSES.indexOf(pass))
    // the scene comes back after its shadows (it is still being drawn); nothing comes back after a whole render
    expect(seen).toEqual([scene, shadows, scene, post, post, glass])
  })

  it('notes what a frame was drawn into, while asked to', () => {
    const { island, quad, renderer } = stub()
    const cost = meterPasses(renderer, island)
    const a = { name: 'a' }
    const b = { name: 'b' }
    const icon = { name: 'icon' }
    cost.begin()
    renderer.setRenderTarget(a)
    cost.end()
    cost.targets = new Set()
    renderer.setRenderTarget(icon) // between frames
    cost.begin()
    renderer.setRenderTarget(b)
    renderer.render(quad, null)
    renderer.setRenderTarget(b)
    renderer.setRenderTarget(null) // the canvas
    cost.end()
    expect([...cost.targets]).toEqual([b])
    // the renderer still got every call
    expect(renderer.bound).toEqual([a, icon, b, b, null])
  })
})
