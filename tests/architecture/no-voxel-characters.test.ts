/** Nobody is made of voxels: every person of the content is drawn by a skinned model, and no code or content makes a person of a rig. */
import { readFileSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import JSON5 from 'json5'
import { describe, expect, it } from 'vitest'
import { EFIM_LOOK } from '../../src/plugins/lighthouse/efim'
import { Config as Onboarding } from '../../src/plugins/onboarding/config'
import { Config as Shop } from '../../src/plugins/shop'
import { Config as Visitors } from '../../src/plugins/visitors'
import { ROOT, walk } from './sources'

const texts = (dir: string, name: RegExp) => walk(resolve(ROOT, dir), name).map((path) => ({ path: relative(ROOT, path), text: readFileSync(path, 'utf8') }))
const content = texts('content', /\.json5$/)
const entries = <T>(name: string): T[] =>
  content
    .filter(({ path }) => path.endsWith(`/${name}.json5`))
    .flatMap(({ text }) => {
      const pack = JSON5.parse(text) as T[] | { entries: T[] }
      return Array.isArray(pack) ? pack : pack.entries
    })
const characters = new Set(entries<{ id: string; skinned?: { height?: number } }>('models').flatMap((m) => (m.skinned ? [m.id] : [])))

interface Drawn {
  id: string
  skin?: string
}
interface Prefab {
  id: string
  components: { model?: { shape?: string; ref?: string }; biped?: object }
}

describe('nobody is made of voxels', () => {
  const people: Array<[string, string | undefined]> = [
    ...['villagers.villagers', 'events.guests'].flatMap((name) => entries<Drawn>(name).map((e): [string, string | undefined] => [e.id, e.skin])),
    ...Object.entries({ ...Visitors.parse({}).people, ...Onboarding.parse({}).cast }).map(([id, p]): [string, string] => [id, p.skin]),
    ...entries<Drawn & { kind: string }>('wardrobe.options').flatMap((o): Array<[string, string | undefined]> => (o.kind === 'look' ? [[o.id, o.skin]] : [])),
    ...entries<{ id: string; mentor: string }>('workshops.trades').map((o): [string, string] => [o.id, o.mentor]),
    ['efim', EFIM_LOOK.ref],
    ['tosha', Shop.parse({}).keeperSkin],
  ]

  it.each(people)('%s is drawn by a character model', (_, model) => {
    expect(characters).toContain(model)
  })

  it('and so is whatever of the content walks', () => {
    const walkers = entries<Prefab>('prefabs').filter((p) => p.components.biped)
    expect(walkers.map((p) => p.id)).toContain('player:player')
    for (const { id, components } of walkers) {
      expect(components.model?.shape, id).toBe('skinned')
      expect(characters, id).toContain(components.model?.ref)
    }
  })

  it('no plugin asks for the rig they were put together on', () => {
    const asking = [...texts('src/plugins', /\.tsx?$/), ...texts('src/shared', /\.tsx?$/)].filter(({ text }) => /core:chibi|shop:keeper/.test(text))
    expect(asking.map(({ path }) => path)).toEqual([])
  })
})
