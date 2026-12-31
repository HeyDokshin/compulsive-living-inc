/** Someone whose other head could not be read: their own meanwhile, in its own colours, and that head as soon as it can be. */
import { SkinnedMesh, type Object3D } from 'three'
import { afterAll, expect, it, vi } from 'vitest'
import type { SkinnedLibrary } from '../../../src/engine/models/SkinnedLibrary'
import type { Template } from '../../../src/engine/models/skinnedTypes'
import { disposeView } from '../../../src/engine/render/disposeView'
import { cast } from '../../helpers/cast'

afterAll(() => void vi.unstubAllGlobals())

interface Inside {
  load(id: string, light: boolean): Promise<Template | null>
  take(id: string, light: boolean, of: { dye?: { palette?: Record<string, string> } }): unknown
}

/** A library where the file of `lost` cannot be read until `found` is called. */
async function library(lost: string) {
  const { lib } = (await cast(['player:boy'], true))[0]!
  const inside = lib as unknown as Inside
  const load = inside.load.bind(lib)
  const asked: string[] = []
  let there = false
  inside.load = (id, light) => {
    asked.push(id)
    return id === lost && !there ? Promise.resolve(null) : load(id, light)
  }
  const dyes: Array<[string, unknown]> = []
  const take = inside.take.bind(lib)
  inside.take = (id, light, of) => (dyes.push([id, of.dye?.palette]), take(id, light, of))
  return { lib, asked, dyes, found: () => void (there = true) }
}
const shown = (view: Object3D) => vi.waitFor(() => expect(view.children.length).toBe(1), 20_000)
const skins = (view: Object3D) => {
  const out: string[] = []
  view.traverse((o) => void (o instanceof SkinnedMesh && out.push(o.name === 'head' ? 'head' : 'body')))
  return out
}
/** What could not be read is asked for again (when: `keepAsking`). */
const again = async (lib: SkinnedLibrary) => {
  lib.askAgain()
  await new Promise((r) => setTimeout(r, 50))
}

it('has their own head in its own colours, and is made anew once the other can be read', { timeout: 60_000 }, async () => {
  const { lib, asked, dyes, found } = await library('player:curly')
  const anew: Object3D[] = []
  lib.renew = (view) => void anew.push(view)
  const palette = { h: '#8fd3c0' }
  const view = lib.create('player:maggie', { head: 'player:curly', dye: { palette } })
  await shown(view)
  expect(skins(view)).toEqual(['body'])
  // (the hands of a body under another's head are of that one's skin: not on this face)
  expect(dyes.at(-1)).toEqual(['player:maggie', palette])

  await again(lib)
  expect([anew, asked.filter((id) => id === 'player:curly').length]).toEqual([[], 2])
  expect(skins(view)).toEqual(['body'])
  found()
  await vi.waitFor(async () => {
    await again(lib)
    expect(anew).toEqual([view])
  }, 20_000)
  const next = lib.create('player:maggie', { head: 'player:curly', dye: { palette } })
  await shown(next)
  expect(skins(next).sort()).toEqual(['body', 'head'])
})

it('nobody asks for the head of one who has gone', { timeout: 60_000 }, async () => {
  const { lib, asked } = await library('player:curly')
  const view = lib.create('player:maggie', { head: 'player:curly' })
  await shown(view)
  disposeView(view)
  await again(lib)
  expect(asked.filter((id) => id === 'player:curly')).toHaveLength(1)
})
